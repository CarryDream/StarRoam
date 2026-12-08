import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface RouteBDiagnosticsPayload {
  mounted: boolean;
  lifecycle: {
    activeEngines: number;
    activeRenderLoops: number;
    activeSceneListeners: number;
  };
  session: {
    phase: string;
    elapsedMs: number;
    gamepadConnected?: boolean;
    ghostActive?: boolean;
    ball: {
      position: [number, number, number];
      grounded: boolean;
    };
    audio: {
      unlocked: boolean;
      musicPlaying: boolean;
    };
    emotion: {
      locale: string;
    };
    levelProgress: {
      levelId: string;
      activeCheckpointId: string | null;
    } | null;
  } | null;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SCREENSHOT_DIR =
  process.env.STARROAM_CAPTURE_DIR || path.resolve('test-results', 'route-b-screenshots');

async function readDiagnostics(page: Page): Promise<RouteBDiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => RouteBDiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

function buildSaveV2WithOrbit01Ghost(): Record<string, unknown> {
  const samples: Array<[number, number, number]> = [];
  for (let i = 0; i <= 100; i += 1) {
    samples.push([0, 0.5, i * 0.72]);
  }
  return {
    schemaVersion: 2,
    updatedAt: Date.now(),
    levelRecords: {
      'orbit-01': {
        unlocked: true,
        completed: true,
        bestStars: 3,
        bestScore: 1950,
        bestTimeMs: 30_000,
      },
      'orbit-02': {
        unlocked: true,
        completed: false,
        bestStars: 0,
        bestScore: 0,
        bestTimeMs: null,
      },
    },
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
      touchLayout: 'right-jump',
      touchSensitivity: 1.0,
    },
    selectedSkinId: 'classic-blue',
    unlockedSkinIds: ['classic-blue', 'nebula-violet', 'energy-gold'],
    achievements: {
      'first-clear': { id: 'first-clear', unlockedAt: 1700000000000 },
    },
    stats: {
      totalCoinsCollected: 13,
      totalClears: 1,
      highestCombo: 5,
      portalsUsed: 0,
      zeroDeathClears: 1,
    },
    ghosts: {
      'orbit-01': {
        timeMs: 30_000,
        sampleIntervalMs: 150,
        samples,
        checkpointSplits: {
          'cp1-midway': 15_000,
        },
      },
    },
  };
}

test.describe('Route B: 3D Title Launch Screen, Full Bilingual i18n, Touch Customization & PB Ghost', () => {
  test('renders 3D live-orbit Title Screen on /?title=1, switches full bilingual UI, unlocks audio on Launch, and returns via Pause', async ({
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
    await page.goto('/?title=1');

    // 1. Live 3D canvas running behind the glassmorphic Title Overlay in 'ready' phase
    await expect(page.getByTestId('game-canvas')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('title-overlay')).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
      .toBe('ready');

    const titleDiag = await readDiagnostics(page);
    expect(titleDiag.lifecycle.activeRenderLoops).toBe(1);
    expect(titleDiag.session?.audio.unlocked).toBe(false);

    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'route-b-title-zh.png') });

    // 2. Toggle EN on Title Screen -> verify full English UI
    await expect(page.getByTestId('title-launch-btn')).toContainText('立即启航');
    await page.getByTestId('title-locale-btn').click();
    await expect(page.getByTestId('title-launch-btn')).toContainText('Launch Voyage');
    await expect(page.getByTestId('title-level-select-btn')).toHaveText('Star Chart');
    await expect(page.getByTestId('title-growth-btn')).toHaveText('Archive & Skins');
    await expect(page.getByTestId('title-settings-btn')).toHaveText('Settings');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'route-b-title-en.png') });

    // Toggle back to 中文 -> verify Chinese UI restored
    await page.getByTestId('title-locale-btn').click();
    await expect(page.getByTestId('title-launch-btn')).toContainText('立即启航');
    await expect(page.getByTestId('title-level-select-btn')).toHaveText('星际航图');

    // 3. Click Launch CTA -> unlocks Web Audio AND transitions into 'playing'
    await page.getByTestId('title-launch-btn').click();
    await expect(page.getByTestId('title-overlay')).toBeHidden();
    await expect
      .poll(async () => {
        const d = await readDiagnostics(page);
        return d.session?.phase === 'playing' && d.session.audio.unlocked === true;
      }, { timeout: 15_000 })
      .toBe(true);

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 15_000 })
      .toBe(true);

    // 4. Pause -> return to Title Screen via PauseOverlay button -> relaunch
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-overlay')).toBeVisible();
    await page.getByTestId('pause-title-screen-btn').click();
    await expect(page.getByTestId('title-overlay')).toBeVisible();

    await page.getByTestId('title-launch-btn').click();
    await expect(page.getByTestId('title-overlay')).toBeHidden();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 10_000 })
      .toBe('playing');

    expect(failedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('mirrors mobile touch controls layout and persists touch layout + sensitivity across reload', async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });

    try {
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.goto('/?play=1');
      await expect
        .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
        .toBe('playing');
      await expect(page.getByTestId('touch-controls')).toBeVisible();

      // Default right-jump layout: joystick is on the left, jump button is on the right
      await expect(page.getByTestId('touch-controls')).toHaveAttribute(
        'data-touch-layout',
        'right-jump',
      );
      const initialJoyBox = await page.getByTestId('touch-joystick').boundingBox();
      const initialJumpBox = await page.getByTestId('touch-jump-btn').boundingBox();
      expect(initialJoyBox).not.toBeNull();
      expect(initialJumpBox).not.toBeNull();
      expect(initialJoyBox!.x).toBeLessThan(initialJumpBox!.x);

      // Open Settings -> switch to left-jump mirror and set sensitivity to 1.35x
      await page.getByTestId('open-settings-btn').click();
      await expect(page.getByTestId('settings-touch-section')).toBeVisible();
      await page.getByTestId('touch-layout-left-btn').click();
      await page.getByTestId('slider-touch-sensitivity').fill('135');
      await expect(page.getByTestId('touch-sensitivity-value')).toHaveText('1.35x');
      await page.getByTestId('close-settings-btn').click();

      // Verify layout physically mirrored: jump button is now on the left, joystick on the right
      await expect(page.getByTestId('touch-controls')).toHaveAttribute(
        'data-touch-layout',
        'left-jump',
      );
      const mirroredJoyBox = await page.getByTestId('touch-joystick').boundingBox();
      const mirroredJumpBox = await page.getByTestId('touch-jump-btn').boundingBox();
      expect(mirroredJoyBox).not.toBeNull();
      expect(mirroredJumpBox).not.toBeNull();
      expect(mirroredJumpBox!.x).toBeLessThan(mirroredJoyBox!.x);

      // Reload page -> assert touchLayout & touchSensitivity persisted in save and UI
      await page.reload();
      await expect
        .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
        .toBe('playing');

      await expect(page.getByTestId('touch-controls')).toHaveAttribute(
        'data-touch-layout',
        'left-jump',
      );
      const reloadedJoyBox = await page.getByTestId('touch-joystick').boundingBox();
      const reloadedJumpBox = await page.getByTestId('touch-jump-btn').boundingBox();
      expect(reloadedJumpBox!.x).toBeLessThan(reloadedJoyBox!.x);

      const persistedTouch = await page.evaluate(() => {
        const storage = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
        const parsed = JSON.parse(storage?.getItem('starroam.save') ?? '{}') as {
          settings?: { touchLayout?: string; touchSensitivity?: number };
        };
        return {
          touchLayout: parsed.settings?.touchLayout ?? null,
          touchSensitivity: parsed.settings?.touchSensitivity ?? null,
        };
      });
      expect(persistedTouch.touchLayout).toBe('left-jump');
      expect(persistedTouch.touchSensitivity).toBeCloseTo(1.35, 2);

      await page.getByTestId('open-settings-btn').click();
      await expect(page.getByTestId('touch-layout-left-btn')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('touch-sensitivity-value')).toHaveText('1.35x');
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('activates PB ghost playback when valid V2 save contains ghosts[orbit-01]', async ({
    page,
  }) => {
    test.setTimeout(60_000);

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const saveJson = JSON.stringify(buildSaveV2WithOrbit01Ghost());
    await page.addInitScript((serialized: string) => {
      const storage = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
      storage?.setItem('starroam.save', serialized);
    }, saveJson);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');

    await expect
      .poll(
        async () => {
          const d = await readDiagnostics(page);
          return d.session?.phase === 'playing' && d.session.ball.grounded;
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    // Wait a moment for physics clock to advance and verify PB ghost is actively playing back
    await page.waitForTimeout(300);
    const diag = await readDiagnostics(page);
    expect(diag.session?.ghostActive).toBe(true);
    expect(pageErrors).toEqual([]);
  });
});
