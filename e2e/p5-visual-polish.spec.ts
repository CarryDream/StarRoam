import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface P5DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    qualityPreset: string;
    reducedMotion: boolean;
    skinId: string;
    ball: {
      position: [number, number, number];
      grounded: boolean;
    };
    assets: {
      loadedIds: string[];
      fallbackIds: string[];
      missingCount: number;
    };
    levelProgress: {
      collectedCoins: number;
      totalCoins: number;
    } | null;
  } | null;
}

interface ShowcaseReadyPayload {
  preset: 'ball' | 'skins' | 'board';
  loadedAssets: number;
  meshCount: number;
}

const SCREENSHOT_DIR =
  process.env.STARROAM_CAPTURE_DIR || path.resolve('test-results', 'p5-screenshots');

async function readDiagnostics(page: Page): Promise<P5DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => P5DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

async function readShowcaseReady(page: Page): Promise<ShowcaseReadyPayload | null> {
  return page.evaluate(() => {
    return (
      (globalThis as unknown as { __STARROAM_SHOWCASE_READY__?: ShowcaseReadyPayload })
        .__STARROAM_SHOWCASE_READY__ ?? null
    );
  });
}

test.describe('P5 Visual Polish, GLB Asset Integrity & Fixed-Camera Asset Showcase', () => {
  test('renders orbit-01 with all 9 core GLBs, zero failed network requests, and live skin/quality/reducedMotion switching', async ({
    page,
  }) => {
    test.setTimeout(45_000);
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

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 15_000 })
      .toBe(true);

    // 1. 校验 9 项首关核心 GLB 全部成功加载，零缺失、零降级、零 404 请求
    const initial = await readDiagnostics(page);
    expect(initial.session?.phase).toBe('playing');
    expect(initial.session?.assets.missingCount).toBe(0);
    expect(initial.session?.assets.fallbackIds).toEqual([]);
    for (const requiredId of [
      'ball-core',
      'track-straight-4m',
      'coin-star',
      'obstacle-spinner',
      'checkpoint-beacon',
      'portal-goal',
      'decor-crystal-cluster',
      'decor-floating-island',
      'decor-star-arch',
    ]) {
      expect(initial.session?.assets.loadedIds).toContain(requiredId);
    }

    // 截取首关起点实机画面
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p5-orbit01-start.png') });

    // 2. 实时切换皮肤、画质预设与减少动态效果
    expect(initial.session?.skinId).toBe('classic-blue');
    await page.getByTestId('cycle-skin-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.skinId)
      .toBe('nebula-violet');

    expect(initial.session?.qualityPreset).toBe('medium');
    await page.getByTestId('cycle-quality-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.qualityPreset)
      .toBe('low');
    await page.getByTestId('cycle-quality-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.qualityPreset)
      .toBe('high');
    await page.getByTestId('cycle-quality-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.qualityPreset)
      .toBe('medium');

    await page.getByTestId('toggle-reduced-motion-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.reducedMotion)
      .toBe(true);
    await expect(page.locator('main.sr-viewport')).toHaveAttribute('data-reduced-motion', 'true');
    await page.getByTestId('toggle-reduced-motion-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.reducedMotion)
      .toBe(false);

    // 3. 向前滚动收集金币并穿过星环拱门，截取实机动态与能量拖尾画面
    await page.keyboard.down('KeyW');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.position[2] ?? 0, {
        timeout: 8_000,
      })
      .toBeGreaterThan(10.5);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p5-orbit01-action.png') });
    await page.keyboard.up('KeyW');

    const afterRoll = await readDiagnostics(page);
    expect(afterRoll.session?.levelProgress?.collectedCoins ?? 0).toBeGreaterThanOrEqual(2);
    expect(failedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders fixed-camera Asset Showcase (board/ball/skins) with all 12 GLBs and zero failed requests, then returns cleanly to orbit-01', async ({
    page,
  }) => {
    test.setTimeout(45_000);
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
    await page.goto('/?showcase=board');

    await expect
      .poll(async () => (await readShowcaseReady(page))?.preset ?? null, { timeout: 15_000 })
      .toBe('board');
    const boardStats = await readShowcaseReady(page);
    expect(boardStats?.loadedAssets).toBeGreaterThanOrEqual(12);
    expect(boardStats?.meshCount).toBeGreaterThan(40);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p5-showcase-board.png') });

    // 切换至主角球特写视图
    await page.getByTestId('showcase-tab-ball').click();
    await expect
      .poll(async () => (await readShowcaseReady(page))?.preset ?? null, { timeout: 15_000 })
      .toBe('ball');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p5-showcase-ball.png') });

    // 切换至 6 款正式皮肤对照视图
    await page.getByTestId('showcase-tab-skins').click();
    await expect
      .poll(async () => (await readShowcaseReady(page))?.preset ?? null, { timeout: 15_000 })
      .toBe('skins');
    const skinsStats = await readShowcaseReady(page);
    expect(skinsStats?.loadedAssets).toBeGreaterThanOrEqual(8);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p5-showcase-skins.png') });

    // 点击“返回关卡”无缝切回 orbit-01 实机关卡
    await page.getByTestId('exit-showcase-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase ?? null, { timeout: 15_000 })
      .toBe('playing');

    expect(failedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
