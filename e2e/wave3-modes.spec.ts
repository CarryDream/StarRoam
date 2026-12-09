import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface Wave3DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    stepCount: number;
    elapsedMs: number;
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
  process.env.STARROAM_CAPTURE_DIR || path.resolve('test-results', 'wave3-screenshots');

async function readDiagnostics(page: Page): Promise<Wave3DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as {
        __STARROAM_READONLY_DIAGNOSTICS__?: () => Wave3DiagnosticsPayload;
      }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

test.describe('Wave 3 Modes: Endless Cosmic Highway & P10 Interactive Level Workshop', () => {
  test('launches Daily Seeded Endless Run from Title Screen, drives down guarded highway, updates live distance badge, and captures screenshot', async ({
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

    await page.goto('/?title=1');
    await expect(page.getByTestId('title-overlay')).toBeVisible({ timeout: 15_000 });

    // Open Endless Hub modal from Title Screen
    await page.getByTestId('title-endless-btn').click();
    await expect(page.getByTestId('endless-modal')).toBeVisible();
    await expect(page.getByTestId('endless-daily-seed')).toContainText(/^\d{4}-\d{2}-\d{2}$/);

    // Launch Daily Seeded Endless Run
    await page.getByTestId('start-daily-endless-btn').click();
    await expect(page.getByTestId('endless-modal')).toBeHidden();
    await expect(page.getByTestId('title-overlay')).toBeHidden();

    // Verify live 3D Endless level loads & enters playing state
    await expect
      .poll(
        async () => {
          const d = await readDiagnostics(page);
          return (
            d.session?.phase === 'playing' &&
            Boolean(d.session.levelProgress?.levelId.startsWith('endless-')) &&
            d.session.ball.grounded
          );
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    const distanceBadge = page.getByTestId('endless-distance-badge');
    await expect(distanceBadge).toBeVisible();

    // Drive forward down the procedural guarded cosmic highway
    await page.keyboard.down('KeyW');
    await expect
      .poll(
        async () => {
          const d = await readDiagnostics(page);
          return d.session?.ball.position[2] ?? 0;
        },
        { timeout: 12_000 },
      )
      .toBeGreaterThan(6);
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyW');

    // Verify distance badge updated to reflect forward distance (> 0m)
    await expect(distanceBadge).toContainText(/[1-9]\d*m/);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'wave3-endless.png'),
    });

    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });

  test('builds a custom level in Level Workshop, tests Undo/Redo & SR1 share code import/export, playtests live in 3D Havok, and returns cleanly', async ({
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

    await page.goto('/?title=1');
    await expect(page.getByTestId('title-overlay')).toBeVisible({ timeout: 15_000 });

    // Open Level Workshop Studio
    await page.getByTestId('title-workshop-btn').click();
    await expect(page.getByTestId('workshop-modal')).toBeVisible();
    await expect(page.getByTestId('workshop-canvas')).toBeVisible();
    await expect(page.getByTestId('workshop-validation-badge')).toHaveAttribute(
      'data-valid',
      'true',
    );

    const canvas = page.getByTestId('workshop-canvas');
    const initialPads = await canvas.locator('[data-testid^="workshop-item-pad-"]').count();
    const initialCoins = await canvas.locator('[data-testid^="workshop-item-coin-"]').count();

    // Add a Boost Pad and a Coin
    await page.getByTestId('workshop-add-boost').click();
    await expect(canvas.locator('[data-testid^="workshop-item-pad-"]')).toHaveCount(
      initialPads + 1,
    );

    await page.getByTestId('workshop-add-coin').click();
    await expect(canvas.locator('[data-testid^="workshop-item-coin-"]')).toHaveCount(
      initialCoins + 1,
    );

    // Test Undo & Redo
    await page.getByTestId('workshop-undo-btn').click();
    await expect(canvas.locator('[data-testid^="workshop-item-coin-"]')).toHaveCount(initialCoins);

    await page.getByTestId('workshop-redo-btn').click();
    await expect(canvas.locator('[data-testid^="workshop-item-coin-"]')).toHaveCount(
      initialCoins + 1,
    );

    // Open Share Code / JSON Panel, verify SR1: code generated & re-import succeeds
    await page.getByTestId('workshop-share-btn').click();
    await expect(page.getByTestId('workshop-share-panel')).toBeVisible();
    const generatedCode = await page.getByTestId('workshop-share-output').inputValue();
    expect(generatedCode.startsWith('SR1:')).toBe(true);

    await page.getByTestId('workshop-import-input').fill(generatedCode);
    await page.getByTestId('workshop-import-btn').click();
    await expect(page.getByTestId('workshop-import-feedback')).toHaveAttribute('data-status', 'ok');

    // Capture Blueprint Studio screenshot
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'wave3-workshop-studio.png'),
    });

    // Click One-Click Live 3D Playtest
    await page.getByTestId('workshop-playtest-btn').click();
    await expect(page.getByTestId('workshop-modal')).toBeHidden();
    await expect(page.getByTestId('title-overlay')).toBeHidden();

    // Verify custom level runs live in 3D Havok
    await expect
      .poll(
        async () => {
          const d = await readDiagnostics(page);
          return d.session?.phase === 'playing' && d.session.ball.grounded;
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    const returnBtn = page.getByTestId('return-to-workshop-btn');
    await expect(returnBtn).toBeVisible();

    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'wave3-workshop-playtest.png'),
    });

    // Click Back to Workshop pill -> verify Workshop modal reopens cleanly
    await returnBtn.click();
    await expect(page.getByTestId('workshop-modal')).toBeVisible();
    await expect(page.getByTestId('workshop-canvas')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });
});
