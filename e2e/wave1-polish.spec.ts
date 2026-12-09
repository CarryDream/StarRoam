import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface Wave1DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    stepCount: number;
    elapsedMs: number;
    horizontalSpeed: number;
    cameraPreset: 'standard' | 'wide' | 'racer';
    musicTheme: 'orbit' | 'hyperway' | 'crystal' | 'zerog';
    dashReady: boolean;
    shieldActive: boolean;
    magnetRemainingMs: number;
    guardrailAssist: boolean;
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
    } | null;
    levelEntities: {
      meshes: number;
      bodies: number;
    };
  } | null;
}

interface StorageLike {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

const SCREENSHOT_DIR =
  process.env.STARROAM_CAPTURE_DIR || path.resolve('test-results', 'wave1-screenshots');

async function readDiagnostics(page: Page): Promise<Wave1DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as {
        __STARROAM_READONLY_DIAGNOSTICS__?: () => Wave1DiagnosticsPayload;
      }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

test.describe('Wave 1 Polish: Energy Dash, Camera Presets & Chapter 2 Free-Play', () => {
  test('triggers Shift Energy Dash with speed burst + cooldown recovery and cycles/persists KeyC camera presets', async ({
    page,
  }) => {
    test.setTimeout(60_000);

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

    await expect(page.getByTestId('game-canvas')).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(
        async () => {
          const d = await readDiagnostics(page);
          return d.session?.phase === 'playing' && d.session.ball.grounded;
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    // 1. Arcade ability HUD & Dash ready initially
    await expect(page.getByTestId('arcade-ability-hud')).toBeVisible();
    await expect(page.getByTestId('dash-ability-badge')).toHaveAttribute('data-dash-ready', 'true');
    const beforeDash = await readDiagnostics(page);
    expect(beforeDash.session?.dashReady).toBe(true);
    expect(beforeDash.session?.cameraPreset).toBe('standard');

    // 2. Trigger Energy Dash with ShiftLeft while holding KeyW briefly -> assert speed burst & dashReady flips false
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(80);
    await page.keyboard.press('ShiftLeft');

    let peakSpeed = 0;
    let sawCooldownFalse = false;
    for (let i = 0; i < 12; i += 1) {
      const snap = await readDiagnostics(page);
      if (snap.session) {
        peakSpeed = Math.max(peakSpeed, snap.session.horizontalSpeed);
        if (!snap.session.dashReady) {
          sawCooldownFalse = true;
        }
      }
      await page.waitForTimeout(45);
    }
    await page.keyboard.up('KeyW');

    expect(sawCooldownFalse).toBe(true);
    expect(peakSpeed).toBeGreaterThan(8.5);
    await expect(page.getByTestId('dash-ability-badge')).toHaveAttribute('data-dash-ready', 'false');

    // 3. Wait for Dash cooldown (2.5s) to recover cleanly back to ready
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.dashReady, { timeout: 6_000 })
      .toBe(true);
    await expect(page.getByTestId('dash-ability-badge')).toHaveAttribute('data-dash-ready', 'true');

    // 4. Press KeyC to cycle cameraPreset: standard -> wide -> racer -> standard
    await expect(page.getByTestId('cycle-camera-btn')).toContainText('视角：标准');

    await page.keyboard.press('KeyC');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.cameraPreset, { timeout: 4_000 })
      .toBe('wide');
    await expect(page.getByTestId('cycle-camera-btn')).toContainText('视角：广角');

    await page.keyboard.press('KeyC');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.cameraPreset, { timeout: 4_000 })
      .toBe('racer');
    await expect(page.getByTestId('cycle-camera-btn')).toContainText('视角：竞速');

    await page.keyboard.press('KeyC');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.cameraPreset, { timeout: 4_000 })
      .toBe('standard');
    await expect(page.getByTestId('cycle-camera-btn')).toContainText('视角：标准');

    // 5. Switch to wide, reload page, and verify cameraPreset persists across reload
    await page.keyboard.press('KeyC');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.cameraPreset, { timeout: 4_000 })
      .toBe('wide');

    await page.reload();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
      .toBe('playing');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.cameraPreset, { timeout: 5_000 })
      .toBe('wide');
    await expect(page.getByTestId('cycle-camera-btn')).toContainText('视角：广角');

    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });

  test('launches Chapter 2 Neon Hyperway via Free-Play from fresh save without mutating Unlocked 1 / 8 and captures 1280x720 view', async ({
    page,
  }) => {
    test.setTimeout(60_000);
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
    await page.addInitScript(() => {
      const storage = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
      storage?.removeItem('starroam.save');
    });

    await page.goto('/');
    await expect(page.getByTestId('game-canvas')).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
      .toBe('playing');

    // Open Settings -> toggle EN to verify "Unlocked 1 / 8" copy directly, or check fresh save purity
    await page.getByTestId('open-settings-btn').click();
    await page.getByTestId('settings-locale-btn').click();
    await page.getByTestId('close-settings-btn').click();

    // Open Level Select on fresh save -> confirm Unlocked 1 / 8 and locked orbit-06
    await page.getByTestId('open-level-select-btn').click();
    await expect(page.getByTestId('level-select-modal')).toBeVisible();
    await expect(page.getByTestId('level-unlocked-summary')).toHaveText('Unlocked 1 / 8');
    await expect(page.getByTestId('select-level-orbit-06')).toBeDisabled();

    // Click Chapter 2 Free-Play button -> loads orbit-06 directly in playing with hyperway music theme
    const freePlayBtn = page.getByTestId('freeplay-orbit-06-btn');
    await expect(freePlayBtn).toBeVisible();
    await freePlayBtn.click();

    await expect
      .poll(
        async () => {
          const d = await readDiagnostics(page);
          return (
            d.session?.phase === 'playing' &&
            d.session.levelProgress?.levelId === 'orbit-06' &&
            d.session.ball.grounded
          );
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    const orbit06Diag = await readDiagnostics(page);
    expect(orbit06Diag.session?.musicTheme).toBe('hyperway');
    expect(orbit06Diag.session?.levelEntities.meshes).toBeGreaterThan(20);
    expect(orbit06Diag.session?.levelEntities.bodies).toBeGreaterThan(5);

    // Ensure full scene & glowing energy guardrails + powerups have rendered, then capture 1280x720 screenshot
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'wave1-orbit06-hyperway.png'),
    });

    // Verify campaign unlock state stayed pure (Unlocked 1 / 8, orbit-06 still locked in save)
    await page.getByTestId('open-level-select-btn').click();
    await expect(page.getByTestId('level-unlocked-summary')).toHaveText('Unlocked 1 / 8');
    await expect(page.getByTestId('select-level-orbit-06')).toBeDisabled();

    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });
});
