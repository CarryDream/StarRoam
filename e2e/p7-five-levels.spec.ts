import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface P7DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    stepCount: number;
    elapsedMs: number;
    respawnCount: number;
    horizontalSpeed: number;
    ball: {
      position: [number, number, number];
      linearVelocity: [number, number, number];
      grounded: boolean;
    };
    levelProgress: {
      levelId: string;
      levelName: string;
      collectedCoins: number;
      totalCoins: number;
      activeCheckpointId: string | null;
      deaths: number;
      rawScore: number;
      completed: boolean;
      progress?: number;
    } | null;
    scoreHud: {
      score: number;
      settlement: {
        levelId: string;
        levelName: string;
        score: number;
        timeMs: number;
        collectedCoins: number;
        totalCoins: number;
        deaths: number;
        stars: number;
      } | null;
    };
    levelEntities: {
      meshes: number;
      bodies: number;
    };
    assets: {
      loadedIds: string[];
      missingCount: number;
    };
  } | null;
}

const SCREENSHOT_DIR =
  process.env.STARROAM_CAPTURE_DIR || path.resolve('test-results', 'p7-screenshots');

async function readDiagnostics(page: Page): Promise<P7DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => P7DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

function evalMovingFactor(
  elapsedSec: number,
  periodSec: number,
  phase: number,
  dwellSharpness: number,
): number {
  const theta = ((2 * Math.PI) / periodSec) * Math.max(0, elapsedSec) + phase;
  const sinT = Math.sin(theta);
  if (dwellSharpness <= 0.01) {
    return sinT;
  }
  return Math.tanh(dwellSharpness * sinT) / Math.tanh(dwellSharpness);
}

function evalLaserSafeRemainingSec(
  elapsedSec: number,
  activeSec: number,
  inactiveSec: number,
  warningSec: number,
  phaseOffsetSec: number,
): number {
  const cycleSec = activeSec + inactiveSec;
  const safeOffSec = Math.max(0, inactiveSec - warningSec);
  const shifted = Math.max(0, elapsedSec) + phaseOffsetSec;
  const cycleTime = ((shifted % cycleSec) + cycleSec) % cycleSec;
  if (cycleTime < safeOffSec) {
    return safeOffSec - cycleTime;
  }
  return 0;
}

/**
 * 纯真实键盘 2D 航点驾驶辅助器（仅按下 WASD / Space，绝不写入任何物理状态）
 */
async function driveToPoint(
  page: Page,
  targetX: number,
  targetZ: number,
  options: {
    tolerance?: number;
    stopAtTarget?: boolean;
    jumpWhenZAtLeast?: number;
    maxDurationMs?: number;
    abortIfZExceeds?: number;
  } = {},
): Promise<P7DiagnosticsPayload> {
  const tolerance = options.tolerance ?? 0.75;
  const stopAtTarget = options.stopAtTarget ?? false;
  const maxDurationMs = options.maxDurationMs ?? 15_000;
  const startTime = Date.now();

  let holdingW = false;
  let holdingS = false;
  let holdingA = false;
  let holdingD = false;
  let jumped = false;

  const setKey = async (code: 'KeyW' | 'KeyS' | 'KeyA' | 'KeyD', down: boolean) => {
    if (code === 'KeyW') {
      if (down !== holdingW) {
        if (down) await page.keyboard.down('KeyW');
        else await page.keyboard.up('KeyW');
        holdingW = down;
      }
    } else if (code === 'KeyS') {
      if (down !== holdingS) {
        if (down) await page.keyboard.down('KeyS');
        else await page.keyboard.up('KeyS');
        holdingS = down;
      }
    } else if (code === 'KeyA') {
      if (down !== holdingA) {
        if (down) await page.keyboard.down('KeyA');
        else await page.keyboard.up('KeyA');
        holdingA = down;
      }
    } else if (code === 'KeyD') {
      if (down !== holdingD) {
        if (down) await page.keyboard.down('KeyD');
        else await page.keyboard.up('KeyD');
        holdingD = down;
      }
    }
  };

  try {
    while (Date.now() - startTime < maxDurationMs) {
      const diag = await readDiagnostics(page);
      const session = diag.session;
      if (!session || session.phase !== 'playing') {
        return diag;
      }

      const [bx, , bz] = session.ball.position;
      const [vx, , vz] = session.ball.linearVelocity;

      if (options.abortIfZExceeds !== undefined && bz >= options.abortIfZExceeds) {
        return diag;
      }

      const dx = targetX - bx;
      const dz = targetZ - bz;
      const dist = Math.hypot(dx, dz);

      if (dist <= tolerance) {
        if (!stopAtTarget || Math.hypot(vx, vz) < 1.1) {
          return diag;
        }
        await setKey('KeyW', false);
        await setKey('KeyS', false);
        await setKey('KeyA', false);
        await setKey('KeyD', false);
        await page.waitForTimeout(55);
        continue;
      }

      // 若要求精确停稳，采用前瞻预测位置提前松键/轻微反刹，防止惯性冲出平台
      const leadSec = stopAtTarget ? 0.28 : 0.08;
      const errX = targetX - (bx + vx * leadSec);
      const errZ = targetZ - (bz + vz * leadSec);
      const deadband = stopAtTarget ? 0.25 : 0.22;

      await setKey('KeyD', errX > deadband);
      await setKey('KeyA', errX < -deadband);
      await setKey('KeyW', errZ > deadband);
      await setKey('KeyS', errZ < -deadband);

      if (
        options.jumpWhenZAtLeast !== undefined &&
        jumped &&
        bz < options.jumpWhenZAtLeast - 1.5 &&
        session.ball.grounded
      ) {
        // 若意外重生回跳台前，允许重新触发起跳
        jumped = false;
      }

      if (
        options.jumpWhenZAtLeast !== undefined &&
        !jumped &&
        bz >= options.jumpWhenZAtLeast &&
        (session.ball.grounded || bz <= options.jumpWhenZAtLeast + 1.2)
      ) {
        jumped = true;
        await page.keyboard.down('Space');
        await page.waitForTimeout(85);
        await page.keyboard.up('Space');
      } else {
        const approachingJump =
          options.jumpWhenZAtLeast !== undefined &&
          !jumped &&
          bz >= options.jumpWhenZAtLeast - 3.5;
        await page.waitForTimeout(approachingJump ? 25 : 50);
      }
    }
    return readDiagnostics(page);
  } finally {
    await setKey('KeyW', false);
    await setKey('KeyS', false);
    await setKey('KeyA', false);
    await setKey('KeyD', false);
  }
}

async function waitForLaserWindow(
  page: Page,
  laser: {
    activeSec: number;
    inactiveSec: number;
    warningSec: number;
    phaseOffsetSec: number;
  },
  minSafeSec = 0.9,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const diag = await readDiagnostics(page);
        const sec = (diag.session?.elapsedMs ?? 0) / 1000;
        return evalLaserSafeRemainingSec(
          sec,
          laser.activeSec,
          laser.inactiveSec,
          laser.warningSec,
          laser.phaseOffsetSec,
        );
      },
      { timeout: 10_000, intervals: [60] },
    )
    .toBeGreaterThanOrEqual(minSafeSec);
}

async function waitForMovingCondition(
  page: Page,
  predicate: (elapsedSec: number) => boolean,
  timeoutMs = 12_000,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const diag = await readDiagnostics(page);
        return predicate((diag.session?.elapsedMs ?? 0) / 1000);
      },
      { timeout: timeoutMs, intervals: [60] },
    )
    .toBe(true);
}

async function waitForLevelReady(page: Page, expectedLevelId: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const diag = await readDiagnostics(page);
        return (
          diag.session?.phase === 'playing' &&
          diag.session.levelProgress?.levelId === expectedLevelId &&
          diag.session.ball.grounded
        );
      },
      { timeout: 20_000 },
    )
    .toBe(true);
}

test.describe('P7 Five-Level Campaign, New Mechanisms & Unlock Progression', () => {
  test('plays through all 5 levels sequentially on desktop via real physics, unlocks each stage cleanly, and verifies ramp/laser/moving/portal mechanics', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const pageErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('requestfailed', (req) => failedRequests.push(`FAILED ${req.url()}`));
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await waitForLevelReady(page, 'orbit-01');

    // 0. 校验初始仅第 1 关解锁，其余关卡锁定
    await page.getByTestId('open-level-select-btn').click();
    await expect(page.getByTestId('level-select-modal')).toBeVisible();
    await expect(page.getByTestId('level-unlocked-summary')).toHaveText('已解锁 1 / 8');
    await expect(page.getByTestId('select-level-orbit-02')).toBeDisabled();
    await expect(page.getByTestId('select-level-orbit-05')).toBeDisabled();
    await page.getByTestId('close-level-select-btn').click();
    await expect(page.getByTestId('level-select-modal')).toBeHidden();

    const playtestReport: Array<{
      id: string;
      name: string;
      timeMs: number;
      coins: string;
      deaths: number;
      score: number;
      stars: number;
    }> = [];

    const recordSettlement = async (expectedId: string) => {
      await expect
        .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 10_000 })
        .toBe('completed');
      await expect(page.getByTestId('level-complete-panel')).toBeVisible();
      const snap = await readDiagnostics(page);
      const s = snap.session!.scoreHud.settlement!;
      expect(s.levelId).toBe(expectedId);
      playtestReport.push({
        id: s.levelId,
        name: s.levelName,
        timeMs: s.timeMs,
        coins: `${s.collectedCoins}/${s.totalCoins}`,
        deaths: s.deaths,
        score: s.score,
        stars: s.stars,
      });
    };

    // ==================== LEVEL 1: orbit-01 星际起点 ====================
    await driveToPoint(page, 0, 35.5, { jumpWhenZAtLeast: 18.6, tolerance: 1.2 });
    await driveToPoint(page, -2.55, 53.0, { tolerance: 1.1 });
    await driveToPoint(page, 0, 74.2, { jumpWhenZAtLeast: 55.6, tolerance: 1.2 });
    await recordSettlement('orbit-01');
    await expect(page.getByTestId('next-level-btn')).toContainText('悬空之路');
    await page.getByTestId('next-level-btn').click();

    // ==================== LEVEL 2: orbit-02 悬空之路（斜坡 + S 弯 + 高奖励分支） ====================
    await waitForLevelReady(page, 'orbit-02');
    const l2Init = await readDiagnostics(page);
    expect(l2Init.session?.assets.loadedIds).toContain('platform-ramp-4m');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p7-orbit02-ramp.png') });

    // 爬升首座教学斜坡（Y=0 -> Y=1.5）并验证高度真实抬升
    await driveToPoint(page, 0, 23.0, { tolerance: 1.0, stopAtTarget: true });
    const afterRamp1 = await readDiagnostics(page);
    expect(afterRamp1.session!.ball.position[1]).toBeGreaterThan(1.75);

    // 通过悬空 S 弯窄路
    await driveToPoint(page, 0, 29.5, { tolerance: 0.7, stopAtTarget: true });
    await driveToPoint(page, -5.2, 29.5, { tolerance: 0.7, stopAtTarget: true });
    await driveToPoint(page, -5.2, 40.5, { tolerance: 0.7, stopAtTarget: true });
    await driveToPoint(page, 3.4, 40.5, { tolerance: 0.7, stopAtTarget: true });
    await driveToPoint(page, 3.4, 52.0, { tolerance: 0.9 });
    await driveToPoint(page, 0, 55.0, { tolerance: 1.0, stopAtTarget: true });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o2-cp1-split');

    // 选择右侧高奖励斜坡高空桥分支（Y=1.5 -> Y=3.0 -> 3.0m 飞跃 -> 下坡回 Y=1.5）
    await driveToPoint(page, 4.2, 57.0, { tolerance: 0.6, stopAtTarget: true });
    await driveToPoint(page, 4.2, 81.0, { jumpWhenZAtLeast: 71.2, tolerance: 1.2, maxDurationMs: 16_000 });
    await driveToPoint(page, 4.2, 91.5, { tolerance: 1.0 });
    await driveToPoint(page, 0, 96.5, { tolerance: 1.2 });
    await recordSettlement('orbit-02');
    await expect(page.getByTestId('next-level-btn')).toContainText('旋转危机');
    await page.getByTestId('next-level-btn').click();

    // ==================== LEVEL 3: orbit-03 旋转危机（周期激光 + 交错扫杆） ====================
    await waitForLevelReady(page, 'orbit-03');
    const l3Init = await readDiagnostics(page);
    expect(l3Init.session?.assets.loadedIds).toContain('obstacle-laser-gate');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p7-orbit03-lasers.png') });

    // 等待第 1 道教学激光安全窗口通过并跳越第 1 断口 (Z=18.0..20.6)
    await driveToPoint(page, 0, 9.8, { tolerance: 0.8, stopAtTarget: true });
    await waitForLaserWindow(page, { activeSec: 1.6, inactiveSec: 2.8, warningSec: 0.7, phaseOffsetSec: 0 }, 1.1);
    await driveToPoint(page, 0, 23.0, { jumpWhenZAtLeast: 17.3, tolerance: 1.2 });

    // 蛇形绕过交错反旋双扫杆到达检查点 (Z=43.2)
    await driveToPoint(page, 2.35, 29.0, { tolerance: 1.0 });
    await driveToPoint(page, -2.35, 39.0, { tolerance: 1.0 });
    await driveToPoint(page, 0, 43.2, { tolerance: 1.0, stopAtTarget: true });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o3-cp1-midway');

    // 跳越第 2 断口 (Z=48.6..51.4) 进入双道交错激光廊（廊道宽 4.6m，先沿中线驶出至 Z=76.5 宽广场再绕杆）
    await driveToPoint(page, 0, 54.5, { jumpWhenZAtLeast: 47.9, tolerance: 1.0, stopAtTarget: true });
    await waitForLaserWindow(page, { activeSec: 1.7, inactiveSec: 2.5, warningSec: 0.7, phaseOffsetSec: 0 }, 1.0);
    await driveToPoint(page, 0, 64.2, { tolerance: 0.8, stopAtTarget: true });
    await waitForLaserWindow(page, { activeSec: 1.7, inactiveSec: 2.5, warningSec: 0.7, phaseOffsetSec: 2.1 }, 1.0);
    await driveToPoint(page, 0, 76.5, { tolerance: 1.0 });
    await driveToPoint(page, -2.6, 83.5, { tolerance: 1.0 });
    await driveToPoint(page, 0, 89.8, { tolerance: 0.8, stopAtTarget: true });
    await waitForLaserWindow(page, { activeSec: 1.6, inactiveSec: 2.6, warningSec: 0.7, phaseOffsetSec: 1.0 }, 1.0);
    await driveToPoint(page, 0, 100.0, { tolerance: 1.2 });
    await recordSettlement('orbit-03');
    await expect(page.getByTestId('next-level-btn')).toContainText('极限跳跃');
    await page.getByTestId('next-level-btn').click();

    // ==================== LEVEL 4: orbit-04 极限跳跃（断桥 + 升降台 + 水平移动平台） ====================
    await waitForLevelReady(page, 'orbit-04');
    const l4Init = await readDiagnostics(page);
    expect(l4Init.session?.assets.loadedIds).toContain('platform-moving-4m');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p7-orbit04-moving.png') });

    // 连续断桥三连跳抵达升降台码头 (edges at 14.0, 23.6, 33.2，保持连贯跑跳节奏并留足 1.2m 起跳窗口)
    await driveToPoint(page, 0, 20.1, { jumpWhenZAtLeast: 12.8, tolerance: 1.2 });
    await driveToPoint(page, 1.2, 29.7, { jumpWhenZAtLeast: 22.4, tolerance: 1.2 });
    await driveToPoint(page, 0, 43.2, { jumpWhenZAtLeast: 32.0, tolerance: 0.9, stopAtTarget: true });

    // 等待竖直升降台到达低位且留足 >= 0.9s 停靠裕度 -> 上车 -> 松开所有按键静待电梯将球托升至高空 Y=+3.0
    await waitForMovingCondition(
      page,
      (sec) =>
        evalMovingFactor(sec, 5.5, -Math.PI / 2, 1.6) <= -0.82 &&
        evalMovingFactor(sec + 0.9, 5.5, -Math.PI / 2, 1.6) <= -0.75,
    );
    await driveToPoint(page, 0, 47.4, { tolerance: 0.65, stopAtTarget: true });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.position[1] ?? 0, {
        timeout: 12_000,
      })
      .toBeGreaterThan(3.15);

    // 驶离升降台激活空中检查点并停靠在 Z 向摆渡码头
    await driveToPoint(page, 0, 55.5, { tolerance: 1.0 });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o4-cp1-sky-dock');
    await driveToPoint(page, 0, 60.4, { tolerance: 0.7, stopAtTarget: true });

    // 等待 Z 向水平摆渡平台靠岸且留足 >= 0.9s 停靠裕度 -> 上车 -> 放手验证无打滑随车摆渡至 Z>=71.2
    await waitForMovingCondition(
      page,
      (sec) =>
        evalMovingFactor(sec, 5.6, -Math.PI / 2, 1.5) <= -0.82 &&
        evalMovingFactor(sec + 0.9, 5.6, -Math.PI / 2, 1.5) <= -0.75,
    );
    await driveToPoint(page, 0, 65.0, { tolerance: 0.8, stopAtTarget: true });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.position[2] ?? 0, {
        timeout: 12_000,
      })
      .toBeGreaterThan(71.2);
    await driveToPoint(page, 0, 80.2, { tolerance: 0.8, stopAtTarget: true });

    // 等待横向移动平台经过中线 -> 跳上平台并保持连贯跑跳通过终段降落跳台冲刺终点
    await waitForMovingCondition(
      page,
      (sec) => Math.abs(evalMovingFactor(sec, 6.2, 0, 1.0)) <= 0.25,
    );
    await driveToPoint(page, 0, 87.5, { jumpWhenZAtLeast: 82.4, tolerance: 1.2, stopAtTarget: true });
    await expect
      .poll(
        async () => {
          const b = (await readDiagnostics(page)).session?.ball;
          return b ? b.grounded && Math.abs(b.position[0]) <= 1.1 : false;
        },
        { timeout: 8_000, intervals: [55] },
      )
      .toBe(true);
    await driveToPoint(page, 0, 95.0, { jumpWhenZAtLeast: 88.7, tolerance: 1.3 });
    await driveToPoint(page, 0, 104.2, { jumpWhenZAtLeast: 97.0, tolerance: 1.3 });
    await driveToPoint(page, 0, 121.0, { jumpWhenZAtLeast: 106.2, tolerance: 1.2 });
    await recordSettlement('orbit-04');
    await expect(page.getByTestId('next-level-btn')).toContainText('星际穿越');
    await page.getByTestId('next-level-btn').click();

    // ==================== LEVEL 5: orbit-05 星际穿越（斜坡 + 双传送门 + 激光 + 扫杆 + 移动台） ====================
    await waitForLevelReady(page, 'orbit-05');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p7-orbit05-portal.png') });

    // 爬上启航斜坡冲入首座跃迁传送门 -> 验证瞬间跃迁至 Z>=42、Y>=4.2 高空平台
    await driveToPoint(page, 0, 28.5, { tolerance: 1.0, abortIfZExceeds: 40 });
    await expect
      .poll(async () => {
        const b = (await readDiagnostics(page)).session?.ball;
        return b && b.position[2] >= 42 && b.position[1] >= 4.1 && b.grounded;
      }, { timeout: 6_000 })
      .toBe(true);

    // 绕过高空旋转扫杆 + 等待高空激光安全窗 -> 激活第 1 检查点
    await driveToPoint(page, -2.55, 51.0, { tolerance: 1.0 });
    await driveToPoint(page, 0, 55.8, { tolerance: 0.8, stopAtTarget: true });
    await waitForLaserWindow(page, { activeSec: 1.6, inactiveSec: 2.6, warningSec: 0.7, phaseOffsetSec: 0.4 }, 1.0);
    await driveToPoint(page, 0, 63.0, { tolerance: 1.0 });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o5-cp1-nexus');

    // 选择右侧高风险高奖励激光 + 传送门捷径分支
    await driveToPoint(page, 4.0, 69.0, { tolerance: 0.8, stopAtTarget: true });
    await driveToPoint(page, 4.0, 77.8, { tolerance: 0.8, stopAtTarget: true });
    await waitForLaserWindow(page, { activeSec: 1.6, inactiveSec: 2.5, warningSec: 0.7, phaseOffsetSec: 1.1 }, 1.0);
    await driveToPoint(page, 4.0, 88.5, { tolerance: 1.0, abortIfZExceeds: 98 });
    await expect
      .poll(async () => {
        const b = (await readDiagnostics(page)).session?.ball;
        return b && b.position[2] >= 100 && b.grounded;
      }, { timeout: 6_000 })
      .toBe(true);

    // 激活终段检查点 (Z=103.8) -> 跨越终极横向移动桥 (edge at 109.0 -> 111.4..115.8 -> 118.2) -> 绕过终极扫杆与激光抵达最终星门
    await driveToPoint(page, 0, 106.4, { tolerance: 0.8, stopAtTarget: true });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o5-cp2-final-gate');
    await waitForMovingCondition(
      page,
      (sec) => Math.abs(evalMovingFactor(sec, 6.2, 0, 1.0)) <= 0.25,
    );
    await driveToPoint(page, 0, 113.6, { jumpWhenZAtLeast: 107.9, tolerance: 1.2, stopAtTarget: true });
    await expect
      .poll(
        async () => {
          const b = (await readDiagnostics(page)).session?.ball;
          return b ? b.grounded && Math.abs(b.position[0]) <= 1.1 : false;
        },
        { timeout: 8_000, intervals: [55] },
      )
      .toBe(true);
    await driveToPoint(page, 0, 120.2, { jumpWhenZAtLeast: 115.0, tolerance: 1.2 });
    await driveToPoint(page, -2.5, 124.5, { tolerance: 1.0 });
    await driveToPoint(page, 0, 128.0, { tolerance: 0.8, stopAtTarget: true });
    await waitForLaserWindow(page, { activeSec: 1.5, inactiveSec: 2.6, warningSec: 0.7, phaseOffsetSec: 0.2 }, 1.0);
    await driveToPoint(page, 0, 135.5, { tolerance: 1.2 });
    await recordSettlement('orbit-05');
    await expect(page.getByTestId('next-level-btn')).toContainText('霓虹高速');

    // 验证选关面板已解锁至第 6 关并记录前 5 关通关战绩
    await page.getByTestId('settlement-level-select-btn').click();
    await expect(page.getByTestId('level-select-modal')).toBeVisible();
    await expect(page.getByTestId('level-unlocked-summary')).toHaveText('已解锁 6 / 8');
    for (const id of ['orbit-01', 'orbit-02', 'orbit-03', 'orbit-04', 'orbit-05']) {
      await expect(page.getByTestId(`level-card-${id}`)).toHaveAttribute('data-completed', 'true');
    }
    await expect(page.getByTestId('select-level-orbit-06')).not.toBeDisabled();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p7-level-select-cleared.png') });

    console.log('[P7 Playtest Report]', JSON.stringify(playtestReport));

    expect(failedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('verifies mobile touch viewport completes orbit-01, unlocks orbit-02, and climbs ramp via virtual joystick without page scroll', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await waitForLevelReady(page, 'orbit-01');
    await expect(page.getByTestId('touch-joystick')).toBeVisible();
    await expect(page.getByTestId('touch-jump-btn')).toBeVisible();

    const joyBox = await page.getByTestId('touch-joystick').boundingBox();
    const jumpBox = await page.getByTestId('touch-jump-btn').boundingBox();
    expect(joyBox).not.toBeNull();
    expect(jumpBox).not.toBeNull();
    const joyCx = joyBox!.x + joyBox!.width / 2;
    const joyCy = joyBox!.y + joyBox!.height / 2;

    // 虚拟摇杆真实触控操控驾驶辅助（支持任意方向向量与跳跃键并行点按）
    const touchDriveToZ = async (
      targetZ: number,
      targetX: number,
      jumpAtZ?: number,
      maxMs = 18_000,
    ) => {
      const t0 = Date.now();
      let jumped = false;
      await page.mouse.move(joyCx, joyCy);
      await page.mouse.down();
      try {
        while (Date.now() - t0 < maxMs) {
          const diag = await readDiagnostics(page);
          const session = diag.session;
          if (!session || session.phase !== 'playing') break;
          const [bx, , bz] = session.ball.position;
          if (bz >= targetZ) break;

          const steerX = Math.max(-1, Math.min(1, (targetX - bx) * 0.65));
          const mag = Math.hypot(steerX, 1);
          const nx = steerX / mag;
          const nz = 1 / mag;
          await page.mouse.move(joyCx + nx * 36, joyCy - nz * 36);

          if (jumpAtZ !== undefined && jumped && bz < jumpAtZ - 1.5 && session.ball.grounded) {
            jumped = false;
          }

          if (
            jumpAtZ !== undefined &&
            !jumped &&
            bz >= jumpAtZ &&
            bz <= jumpAtZ + 2.2
          ) {
            jumped = true;
            await page.evaluate(() => {
              const g = globalThis as unknown as {
                document: { querySelector: (s: string) => { dispatchEvent: (e: Event) => boolean } | null };
                PointerEvent: new (type: string, init?: Record<string, unknown>) => Event;
              };
              const btn = g.document.querySelector('[data-testid="touch-jump-btn"]');
              btn?.dispatchEvent(
                new g.PointerEvent('pointerdown', {
                  pointerId: 9,
                  pointerType: 'touch',
                  bubbles: true,
                  cancelable: true,
                  isPrimary: false,
                }),
              );
            });
            await page.waitForTimeout(90);
            await page.evaluate(() => {
              const g = globalThis as unknown as {
                document: { querySelector: (s: string) => { dispatchEvent: (e: Event) => boolean } | null };
                PointerEvent: new (type: string, init?: Record<string, unknown>) => Event;
              };
              const btn = g.document.querySelector('[data-testid="touch-jump-btn"]');
              btn?.dispatchEvent(
                new g.PointerEvent('pointerup', {
                  pointerId: 9,
                  pointerType: 'touch',
                  bubbles: true,
                  cancelable: true,
                  isPrimary: false,
                }),
              );
            });
          } else {
            await page.waitForTimeout(45);
          }
        }
      } finally {
        await page.mouse.up();
      }
    };

    // 触屏完整通关第 1 关 orbit-01
    await touchDriveToZ(35.5, 0, 18.0);
    await touchDriveToZ(52.5, -2.55);
    await touchDriveToZ(74.2, 0, 55.2);

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 8_000 })
      .toBe('completed');
    await expect(page.getByTestId('next-level-btn')).toBeVisible();

    // 在移动视口中切换至已解锁的第 2 关并验证纯触屏顺利爬升斜坡
    await page.getByTestId('next-level-btn').click();
    await waitForLevelReady(page, 'orbit-02');
    await touchDriveToZ(23.0, 0);

    const onUpperDeck = await readDiagnostics(page);
    expect(onUpperDeck.session!.ball.position[1]).toBeGreaterThan(1.75);

    const scrollPos = await page.evaluate(() => {
      const win = globalThis as unknown as { scrollX: number; scrollY: number };
      return { x: win.scrollX, y: win.scrollY };
    });
    expect(scrollPos).toEqual({ x: 0, y: 0 });
    expect(pageErrors).toEqual([]);

    await context.close();
  });
});
