import { expect, test, type Page } from '@playwright/test';

interface P3DiagnosticsPayload {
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
      spawnPosition: [number, number, number];
    } | null;
    levelEntities: {
      meshes: number;
      bodies: number;
    };
    lifecycle: {
      activeEngines: number;
      activeRenderLoops: number;
      activeSceneListeners: number;
    };
  } | null;
}

async function readDiagnostics(page: Page): Promise<P3DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => P3DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

async function steerToTargetZ(
  page: Page,
  targetZ: number,
  options: { targetX?: number; jumpBeforeZ?: number; maxDurationMs?: number } = {},
): Promise<P3DiagnosticsPayload> {
  const targetX = options.targetX ?? 0;
  const maxDurationMs = options.maxDurationMs ?? 12_000;
  const startTime = Date.now();
  let jumpTriggered = false;
  let holdingLeft = false;
  let holdingRight = false;

  await page.keyboard.down('KeyW');
  try {
    while (Date.now() - startTime < maxDurationMs) {
      const diag = await readDiagnostics(page);
      const session = diag.session;
      if (!session || session.phase === 'completed') {
        return diag;
      }

      const [bx, , bz] = session.ball.position;
      if (bz >= targetZ) {
        return diag;
      }

      // 横向纠偏，确保球沿着期望路线行驶（避开障碍中心或瞄准跳台中心）
      const dx = targetX - bx;
      if (dx > 0.25 && !holdingRight) {
        if (holdingLeft) {
          await page.keyboard.up('KeyA');
          holdingLeft = false;
        }
        await page.keyboard.down('KeyD');
        holdingRight = true;
      } else if (dx < -0.25 && !holdingLeft) {
        if (holdingRight) {
          await page.keyboard.up('KeyD');
          holdingRight = false;
        }
        await page.keyboard.down('KeyA');
        holdingLeft = true;
      } else if (Math.abs(dx) <= 0.18) {
        if (holdingLeft) {
          await page.keyboard.up('KeyA');
          holdingLeft = false;
        }
        if (holdingRight) {
          await page.keyboard.up('KeyD');
          holdingRight = false;
        }
      }

      if (
        options.jumpBeforeZ !== undefined &&
        !jumpTriggered &&
        bz >= options.jumpBeforeZ &&
        session.ball.grounded
      ) {
        jumpTriggered = true;
        await page.keyboard.down('Space');
        await page.waitForTimeout(90);
        await page.keyboard.up('Space');
      } else {
        await page.waitForTimeout(55);
      }
    }
    return readDiagnostics(page);
  } finally {
    await page.keyboard.up('KeyW');
    if (holdingLeft) await page.keyboard.up('KeyA');
    if (holdingRight) await page.keyboard.up('KeyD');
  }
}

test.describe('P3 Config-Driven Level orbit-01 Full Gameplay Loop', () => {
  test('completes orbit-01 via real physics: coin dedup, jump gaps, checkpoint respawn preservation, spinner bypass, goal completion, and restart reset', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 15_000 })
      .toBe(true);

    const initial = await readDiagnostics(page);
    expect(initial.session?.levelProgress?.levelId).toBe('orbit-01');
    expect(initial.session?.levelProgress?.totalCoins).toBe(13);
    expect(initial.session?.levelEntities.meshes).toBeGreaterThan(20);
    expect(initial.session?.levelEntities.bodies).toBeGreaterThanOrEqual(7);

    // 1. 沿起点直道吃下前 4 枚金币，并在 z≈18.8 起跳飞跃 3.0m 第一断口抵达检查点 z=35.5
    await steerToTargetZ(page, 35.4, {
      targetX: 0,
      jumpBeforeZ: 18.6,
      maxDurationMs: 14_000,
    });

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('cp1-midway');
    await expect(page.getByTestId('checkpoint-badge')).toBeVisible();

    const afterCheckpoint = await readDiagnostics(page);
    const coinsBeforeDeath = afterCheckpoint.session!.levelProgress!.collectedCoins;
    expect(coinsBeforeDeath).toBeGreaterThanOrEqual(5);

    // 2. 在检查点右侧故意滚出边缘跌落，验证重生回到检查点且保留已收集金币、死亡次数累加
    await page.keyboard.down('KeyD');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.deaths ?? 0, {
        timeout: 10_000,
      })
      .toBeGreaterThanOrEqual(1);
    await page.keyboard.up('KeyD');

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 6_000 })
      .toBe(true);

    const afterRespawn = await readDiagnostics(page);
    expect(afterRespawn.session!.ball.position[2]).toBeGreaterThan(33);
    expect(afterRespawn.session!.ball.position[2]).toBeLessThan(38);
    expect(afterRespawn.session!.levelProgress!.collectedCoins).toBe(coinsBeforeDeath);
    expect(afterRespawn.session!.levelProgress!.deaths).toBeGreaterThanOrEqual(1);

    // 3. 沿左侧通道 (x≈-2.55) 绕过低速旋转杆广场，并在 z=55.5 起跳跨越 3.2m 第二断口冲入终点传送门
    await steerToTargetZ(page, 53.0, { targetX: -2.55, maxDurationMs: 10_000 });
    await steerToTargetZ(page, 74.5, {
      targetX: 0,
      jumpBeforeZ: 55.6,
      maxDurationMs: 14_000,
    });

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 6_000 })
      .toBe('completed');
    // 确认球体真正抵达星门门洞平面（z ≈ 73.35..74.65）才触发过关，且动效播放期间结算卡片不会提前弹出
    const justCompleted = await readDiagnostics(page);
    expect(justCompleted.session!.ball.position[2]).toBeGreaterThanOrEqual(73.2);
    await expect(page.getByTestId('level-complete-panel')).toBeHidden();
    // 等待球体吸入星门跃迁与星爆庆祝动效播完后再弹出过关结算卡片
    await expect(page.getByTestId('level-complete-panel')).toBeVisible({ timeout: 4_000 });

    // 验证通关态幂等冻结
    const completedSnap = await readDiagnostics(page);
    await page.waitForTimeout(300);
    const completedAfterWait = await readDiagnostics(page);
    expect(completedAfterWait.session?.stepCount).toBe(completedSnap.session?.stepCount);
    expect(completedAfterWait.session?.levelProgress?.completed).toBe(true);

    // 4. 点击“再玩一次”验证金币、检查点、死亡全部清空并复位到起点
    await page.getByRole('button', { name: '再玩一次' }).click();
    await expect(page.getByTestId('level-complete-panel')).toBeHidden();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 5_000 })
      .toBe('playing');

    const restarted = await readDiagnostics(page);
    expect(restarted.session?.levelProgress?.collectedCoins).toBe(0);
    expect(restarted.session?.levelProgress?.activeCheckpointId).toBeNull();
    expect(restarted.session?.levelProgress?.deaths).toBe(0);
    expect(restarted.session?.ball.position[2]).toBeLessThan(2);

    // 5. 退出并重新进入，确认实体计数不累积泄露
    const initialEntities = initial.session!.levelEntities;
    await page.getByTestId('toggle-engine-mount-btn').click();
    await expect(page.getByTestId('engine-exited-panel')).toBeVisible();
    await page.getByTestId('toggle-engine-mount-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
      .toBe('playing');

    const reentered = await readDiagnostics(page);
    expect(reentered.session?.levelEntities).toEqual(initialEntities);
    expect(pageErrors).toEqual([]);
  });
});
