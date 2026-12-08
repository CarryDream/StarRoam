import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface RouteCDiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    stepCount: number;
    elapsedMs: number;
    respawnCount: number;
    horizontalSpeed: number;
    guardrailAssist?: boolean;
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
    audio?: {
      unlocked: boolean;
      lastSoundId: string | null;
    };
  } | null;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface DriveMetrics {
  lastDiag: RouteCDiagnosticsPayload;
  peakSpeed: number;
  peakY: number;
  maxAbsX: number;
  bumperScoreIncreaseDetected: boolean;
  observedSounds: Set<string>;
}

const SCREENSHOT_DIR =
  process.env.STARROAM_CAPTURE_DIR || path.resolve('test-results', 'route-c-screenshots');

const ALL_EIGHT_LEVEL_IDS = [
  'orbit-01',
  'orbit-02',
  'orbit-03',
  'orbit-04',
  'orbit-05',
  'orbit-06',
  'orbit-07',
  'orbit-08',
] as const;

function buildAllEightLevelsUnlockedSaveV2(): Record<string, unknown> {
  const levelRecords: Record<string, unknown> = {};
  for (const levelId of ALL_EIGHT_LEVEL_IDS) {
    levelRecords[levelId] = {
      unlocked: true,
      completed: levelId <= 'orbit-05',
      bestStars: levelId <= 'orbit-05' ? 3 : 0,
      bestScore: levelId <= 'orbit-05' ? 2000 : 0,
      bestTimeMs: levelId <= 'orbit-05' ? 45_000 : null,
    };
  }

  return {
    schemaVersion: 2,
    updatedAt: Date.now(),
    levelRecords,
    settings: {
      audio: {
        masterVolume: 0.75,
        musicVolume: 0.45,
        sfxVolume: 0.85,
        voiceVolume: 0.8,
        muted: false,
        voiceEnabled: true,
      },
      qualityPreset: 'medium',
      reducedMotion: false,
      screenShakeEnabled: true,
      hapticsEnabled: true,
      locale: 'zh-CN',
      respawnMode: 'auto',
      guardrailAssist: false,
    },
    selectedSkinId: 'classic-blue',
    unlockedSkinIds: ['classic-blue', 'nebula-violet', 'energy-gold'],
    achievements: {},
    stats: {
      totalCoinsCollected: 60,
      totalClears: 5,
      highestCombo: 8,
      portalsUsed: 2,
      zeroDeathClears: 5,
    },
  };
}

async function readDiagnostics(page: Page): Promise<RouteCDiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as {
        __STARROAM_READONLY_DIAGNOSTICS__?: () => RouteCDiagnosticsPayload;
      }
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

async function waitForLaserWindow(
  page: Page,
  laser: {
    activeSec: number;
    inactiveSec: number;
    warningSec: number;
    phaseOffsetSec: number;
  },
  minSafeSec = 1.0,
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
      { timeout: 10_000, intervals: [50] },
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
      { timeout: timeoutMs, intervals: [50] },
    )
    .toBe(true);
}

/**
 * 纯真实键盘航点驾驶辅助（仅模拟真实 WASD/Space 键盘事件，严禁改写任何物理位置或速度）
 */
async function driveToPoint(
  page: Page,
  targetX: number,
  targetZ: number,
  options: {
    tolerance?: number;
    stopAtTarget?: boolean;
    maxDurationMs?: number;
    abortIfZExceeds?: number;
    minSpeedFloor?: boolean;
  } = {},
): Promise<DriveMetrics> {
  const tolerance = options.tolerance ?? 1.0;
  const stopAtTarget = options.stopAtTarget ?? false;
  const maxDurationMs = options.maxDurationMs ?? 20_000;
  const startTime = Date.now();

  let holdingW = false;
  let holdingS = false;
  let holdingA = false;
  let holdingD = false;

  let peakSpeed = 0;
  let peakY = -Infinity;
  let maxAbsX = 0;
  let prevScore = -1;
  let prevCoins = -1;
  let bumperScoreIncreaseDetected = false;
  const observedSounds = new Set<string>();
  let lastDiag = await readDiagnostics(page);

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
      lastDiag = diag;
      const session = diag.session;
      if (!session || session.phase !== 'playing') {
        break;
      }

      const [bx, by, bz] = session.ball.position;
      const [vx, , vz] = session.ball.linearVelocity;
      const speed = Math.max(session.horizontalSpeed, Math.hypot(vx, vz));
      if (speed > peakSpeed) peakSpeed = speed;
      if (by > peakY) peakY = by;
      if (Math.abs(bx) > maxAbsX) maxAbsX = Math.abs(bx);

      const curScore = session.scoreHud.score;
      const curCoins = session.levelProgress?.collectedCoins ?? 0;
      if (session.audio?.lastSoundId) {
        observedSounds.add(session.audio.lastSoundId);
      }
      if (prevScore >= 0 && curScore > prevScore && curCoins === prevCoins) {
        bumperScoreIncreaseDetected = true;
      }
      prevScore = curScore;
      prevCoins = curCoins;

      if (options.abortIfZExceeds !== undefined && bz >= options.abortIfZExceeds) {
        break;
      }

      const dx = targetX - bx;
      const dz = targetZ - bz;
      const dist = Math.hypot(dx, dz);

      if (dist <= tolerance) {
        if (!stopAtTarget || Math.hypot(vx, vz) < 1.2) {
          break;
        }
        await setKey('KeyW', false);
        await setKey('KeyS', false);
        await setKey('KeyA', false);
        await setKey('KeyD', false);
        await page.waitForTimeout(50);
        continue;
      }

      const leadSec = stopAtTarget ? 0.3 : 0.08;
      const errX = targetX - (bx + vx * leadSec);
      const errZ = targetZ - (bz + vz * leadSec);
      const deadband = stopAtTarget ? 0.28 : 0.25;

      await setKey('KeyD', errX > deadband);
      await setKey('KeyA', errX < -deadband);
      await setKey('KeyW', errZ > deadband);
      await setKey('KeyS', errZ < -deadband);

      await page.waitForTimeout(45);
    }
    return {
      lastDiag,
      peakSpeed,
      peakY,
      maxAbsX,
      bumperScoreIncreaseDetected,
      observedSounds,
    };
  } finally {
    await setKey('KeyW', false);
    await setKey('KeyS', false);
    await setKey('KeyA', false);
    await setKey('KeyD', false);
  }
}

test.describe('Route C: Guardrail Assist & Extended Immersive Levels (orbit-06..08)', () => {
  test('Guardrail Assist prevents side fall off orbit-01 when holding left (KeyA)', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await waitForLevelReady(page, 'orbit-01');

    // Enable Guardrail Assist via HUD bottom arcade dock toggle
    const guardrailBtn = page.getByTestId('toggle-guardrail-assist-btn');
    await expect(guardrailBtn).toBeVisible();
    await guardrailBtn.click();

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.guardrailAssist, {
        timeout: 5_000,
      })
      .toBe(true);

    // Hold KeyA (left) continuously for 1.5s against the left guardrail on orbit-01
    await page.keyboard.down('KeyA');
    await page.waitForTimeout(1_550);
    await page.keyboard.up('KeyA');
    await page.waitForTimeout(150);

    const afterPush = await readDiagnostics(page);
    const s = afterPush.session!;
    expect(s.phase).toBe('playing');
    expect(s.ball.position[1]).toBeGreaterThanOrEqual(0.3);
    expect(s.ball.position[0]).toBeGreaterThan(-3.0);
    expect(s.levelProgress?.deaths).toBe(0);
    expect(s.respawnCount).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  test('plays through orbit-06, orbit-07, and orbit-08 via real keyboard physics with 0 deaths and verifies all Route C mechanics', async ({
    page,
  }) => {
    test.setTimeout(300_000);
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

    // Pre-seed valid V2 save unlocking all 8 stages
    const unlockedSaveJson = JSON.stringify(buildAllEightLevelsUnlockedSaveV2());
    await page.addInitScript((serialized: string) => {
      const storage = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
      storage?.setItem('starroam.save', serialized);
    }, unlockedSaveJson);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await waitForLevelReady(page, 'orbit-01');

    // Select Chapter 2 Stage 6 (orbit-06) via Star Chart modal
    await page.getByTestId('open-level-select-btn').click();
    await expect(page.getByTestId('level-select-modal')).toBeVisible();
    await expect(page.getByTestId('level-unlocked-summary')).toHaveText('已解锁 8 / 8');
    await page.getByTestId('select-level-orbit-06').click();
    await expect(page.getByTestId('level-select-modal')).toBeHidden();

    const playtestReport: Array<{
      id: string;
      name: string;
      timeMs: number;
      coins: string;
      deaths: number;
      score: number;
      stars: number;
      peakSpeed: number;
      peakY: number;
    }> = [];

    const recordSettlement = async (
      expectedId: string,
      metrics: { peakSpeed: number; peakY: number },
    ) => {
      await expect
        .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 12_000 })
        .toBe('completed');
      await expect(page.getByTestId('level-complete-panel')).toBeVisible();
      const snap = await readDiagnostics(page);
      const s = snap.session!.scoreHud.settlement!;
      expect(s.levelId).toBe(expectedId);
      expect(s.deaths).toBe(0);
      playtestReport.push({
        id: s.levelId,
        name: s.levelName,
        timeMs: s.timeMs,
        coins: `${s.collectedCoins}/${s.totalCoins}`,
        deaths: s.deaths,
        score: s.score,
        stars: s.stars,
        peakSpeed: Number(metrics.peakSpeed.toFixed(2)),
        peakY: Number(metrics.peakY.toFixed(2)),
      });
    };

    // ==================== LEVEL 6: orbit-06 霓虹高速 ====================
    await waitForLevelReady(page, 'orbit-06');
    const l6Init = await readDiagnostics(page);
    expect(l6Init.session?.assets.missingCount).toBe(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'route-c-orbit06-hyperway.png') });

    // Built-in side guardrail safety test on orbit-06 (guardrailAssist is OFF)
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(850);
    await page.keyboard.up('KeyD');
    const l6RailCheck = await readDiagnostics(page);
    expect(l6RailCheck.session!.ball.position[1]).toBeGreaterThanOrEqual(0.3);
    expect(l6RailCheck.session!.ball.position[0]).toBeLessThan(2.9);
    expect(l6RailCheck.session!.levelProgress?.deaths).toBe(0);

    // Boost Pad Chain + Jump Pad 1 Chasm Vault -> Elevated Overpass + Checkpoint 1
    let o6PeakSpeed = 0;
    let o6PeakY = 0;
    let o6BumperBonus = false;
    const absorbO6 = (m: DriveMetrics) => {
      if (m.peakSpeed > o6PeakSpeed) o6PeakSpeed = m.peakSpeed;
      if (m.peakY > o6PeakY) o6PeakY = m.peakY;
      if (m.bumperScoreIncreaseDetected) o6BumperBonus = true;
    };

    absorbO6(await driveToPoint(page, 0, 69.5, { tolerance: 1.5, maxDurationMs: 25_000 }));
    expect(o6PeakSpeed).toBeGreaterThan(9.5);
    expect(o6PeakY).toBeGreaterThan(3.5);
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o6-cp1-overpass');

    // Neon Pinball Bumper Plaza: stop cleanly in front of center bumper [0, 1.5, 90.0], then roll into it to verify radial bounce + bonus score
    absorbO6(await driveToPoint(page, 0, 86.2, { tolerance: 0.7, stopAtTarget: true, maxDurationMs: 12_000 }));
    const preBumpDiag = await readDiagnostics(page);
    const scoreBeforeBump = preBumpDiag.session!.scoreHud.score;
    const coinsBeforeBump = preBumpDiag.session!.levelProgress!.collectedCoins;
    let o6BumperBounced = false;
    await page.keyboard.down('KeyW');
    const bumpStart = Date.now();
    while (Date.now() - bumpStart < 2_500) {
      const d = await readDiagnostics(page);
      const s = d.session;
      if (s) {
        if (
          s.scoreHud.score > scoreBeforeBump &&
          (s.levelProgress?.collectedCoins ?? 0) === coinsBeforeBump
        ) {
          o6BumperBonus = true;
        }
        if (s.ball.linearVelocity[2] < -1.0 || s.audio?.lastSoundId === 'bumper') {
          o6BumperBounced = true;
        }
        if (o6BumperBonus && o6BumperBounced) {
          break;
        }
      }
      await page.waitForTimeout(35);
    }
    await page.keyboard.up('KeyW');
    expect(o6BumperBonus).toBe(true);
    expect(o6BumperBounced).toBe(true);

    // Steer around center bumper via left lane to exit boost pad & sky ramp -> Checkpoint 2
    absorbO6(await driveToPoint(page, -3.1, 90.5, { tolerance: 1.2, maxDurationMs: 10_000 }));
    absorbO6(await driveToPoint(page, 0, 100.5, { tolerance: 1.3, maxDurationMs: 10_000 }));
    absorbO6(await driveToPoint(page, 0, 119.5, { tolerance: 1.5, maxDurationMs: 15_000 }));
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o6-cp2-skyway');

    // Jump Pad 2 -> Final Nitro Sprint -> Stargate
    absorbO6(await driveToPoint(page, 0, 175.0, { tolerance: 1.4, maxDurationMs: 25_000 }));
    await recordSettlement('orbit-06', { peakSpeed: o6PeakSpeed, peakY: o6PeakY });
    await expect(page.getByTestId('next-level-btn')).toContainText('水晶冰原');
    await page.getByTestId('next-level-btn').click();

    // ==================== LEVEL 7: orbit-07 水晶冰原 ====================
    await waitForLevelReady(page, 'orbit-07');
    const l7Init = await readDiagnostics(page);
    expect(l7Init.session?.assets.missingCount).toBe(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'route-c-orbit07-glacier.png') });

    let o7PeakSpeed = 0;
    let o7PeakY = 0;
    const o7Sounds = new Set<string>();
    const absorbO7 = (m: DriveMetrics) => {
      if (m.peakSpeed > o7PeakSpeed) o7PeakSpeed = m.peakSpeed;
      if (m.peakY > o7PeakY) o7PeakY = m.peakY;
      for (const sfx of m.observedSounds) o7Sounds.add(sfx);
    };

    // Ice glide entry + guarded sweeping west curve -> Checkpoint 1
    absorbO7(await driveToPoint(page, 0, 27.5, { tolerance: 1.3, maxDurationMs: 12_000 }));
    absorbO7(await driveToPoint(page, -4.8, 36.0, { tolerance: 1.3, maxDurationMs: 12_000 }));
    absorbO7(await driveToPoint(page, -4.8, 55.5, { tolerance: 1.3, maxDurationMs: 12_000 }));
    absorbO7(await driveToPoint(page, 0, 70.0, { tolerance: 1.3, maxDurationMs: 12_000 }));
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o7-cp1-glacier-gate');

    // Boost onto 5-tile Collapsing Crystal Stepping Bridge -> Boost-to-Jump Glacial Vault -> Checkpoint 2
    absorbO7(await driveToPoint(page, 0, 149.5, { tolerance: 1.6, maxDurationMs: 28_000 }));
    expect(o7PeakSpeed).toBeGreaterThan(9.5);
    expect(o7PeakY).toBeGreaterThan(4.0);
    expect(o7Sounds.has('collapse-warn')).toBe(true);
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o7-cp2-aurora');

    // Crystal Bumper Basin -> Final Collapsing Span -> Goal Sanctuary
    absorbO7(await driveToPoint(page, 0, 162.5, { tolerance: 1.1, maxDurationMs: 10_000 }));
    absorbO7(await driveToPoint(page, -3.1, 169.5, { tolerance: 1.2, maxDurationMs: 10_000 }));
    absorbO7(await driveToPoint(page, 0, 174.5, { tolerance: 1.2, maxDurationMs: 10_000 }));
    absorbO7(await driveToPoint(page, 0, 191.0, { tolerance: 1.4, maxDurationMs: 16_000 }));
    await recordSettlement('orbit-07', { peakSpeed: o7PeakSpeed, peakY: o7PeakY });
    await expect(page.getByTestId('next-level-btn')).toContainText('失重星环');
    await page.getByTestId('next-level-btn').click();

    // ==================== LEVEL 8: orbit-08 失重星环 ====================
    await waitForLevelReady(page, 'orbit-08');
    const l8Init = await readDiagnostics(page);
    expect(l8Init.session?.assets.missingCount).toBe(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'route-c-orbit08-ringway.png') });

    let o8PeakSpeed = 0;
    let o8PeakY = 0;
    const absorbO8 = (m: DriveMetrics) => {
      if (m.peakSpeed > o8PeakSpeed) o8PeakSpeed = m.peakSpeed;
      if (m.peakY > o8PeakY) o8PeakY = m.peakY;
    };

    // Low-G Boost + Mega Ramp + Dual Jump-Pad Floating Island Hops -> Checkpoint 1
    absorbO8(await driveToPoint(page, 0, 96.5, { tolerance: 1.6, maxDurationMs: 28_000 }));
    expect(o8PeakSpeed).toBeGreaterThan(9.5);
    expect(o8PeakY).toBeGreaterThan(6.0);
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o8-cp1-ring-station');
    expect((await readDiagnostics(page)).session?.levelProgress?.deaths).toBe(0);

    // Collapsing Ring Bridge + Zero-G Pinball Arena -> Checkpoint 2
    absorbO8(await driveToPoint(page, 0, 121.0, { tolerance: 1.3, maxDurationMs: 14_000 }));
    absorbO8(await driveToPoint(page, -3.2, 128.0, { tolerance: 1.3, maxDurationMs: 12_000 }));
    absorbO8(await driveToPoint(page, 0, 142.6, { tolerance: 0.6, stopAtTarget: true, maxDurationMs: 14_000 }));
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.levelProgress?.activeCheckpointId, {
        timeout: 4_000,
      })
      .toBe('o8-cp2-ferry-dock');
    expect((await readDiagnostics(page)).session?.levelProgress?.deaths).toBe(0);

    // Wait for Orbital Moving Ferry at near dock -> ride to portal bay -> enter Warp Portal
    await waitForMovingCondition(
      page,
      (sec) =>
        evalMovingFactor(sec, 6.0, -Math.PI / 2, 1.8) <= -0.92 &&
        evalMovingFactor(sec + 1.0, 6.0, -Math.PI / 2, 1.8) <= -0.88,
    );
    absorbO8(await driveToPoint(page, 0, 147.2, { tolerance: 0.7, stopAtTarget: true, maxDurationMs: 8_000 }));
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.position[2] ?? 0, {
        timeout: 12_000,
      })
      .toBeGreaterThan(154.3);

    absorbO8(await driveToPoint(page, 0, 166.8, { tolerance: 1.1, abortIfZExceeds: 178, maxDurationMs: 12_000 }));
    await expect
      .poll(
        async () => {
          const b = (await readDiagnostics(page)).session?.ball;
          return Boolean(b && b.position[2] >= 180 && b.position[1] >= 6.0 && b.grounded);
        },
        { timeout: 6_000 },
      )
      .toBe(true);
    expect((await readDiagnostics(page)).session?.levelProgress?.deaths).toBe(0);

    // Grand Finale: Two Timed Laser Gates -> Final Nitro Boost -> Final Stargate
    absorbO8(await driveToPoint(page, 0, 186.5, { tolerance: 0.9, stopAtTarget: true, maxDurationMs: 10_000 }));
    await waitForLaserWindow(
      page,
      { activeSec: 1.5, inactiveSec: 2.8, warningSec: 0.7, phaseOffsetSec: 0 },
      1.1,
    );
    absorbO8(await driveToPoint(page, 0, 196.2, { tolerance: 0.9, stopAtTarget: true, maxDurationMs: 10_000 }));
    await waitForLaserWindow(
      page,
      { activeSec: 1.5, inactiveSec: 2.8, warningSec: 0.7, phaseOffsetSec: 1.9 },
      1.1,
    );
    absorbO8(await driveToPoint(page, 0, 215.5, { tolerance: 1.5, maxDurationMs: 14_000 }));

    await recordSettlement('orbit-08', { peakSpeed: o8PeakSpeed, peakY: o8PeakY });
    await expect(page.getByTestId('campaign-clear-badge')).toBeVisible();

    console.log('[Route C Playtest Report]', JSON.stringify(playtestReport));

    expect(failedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
