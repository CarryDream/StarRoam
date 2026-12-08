import { expect, test, type Page } from '@playwright/test';

interface DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    stepCount: number;
    elapsedMs: number;
    eventListenerCount: number;
    domListenerCount: number;
    ball: {
      position: [number, number, number];
      linearVelocity: [number, number, number];
      grounded: boolean;
    };
    lifecycle: {
      activeEngines: number;
      activeRenderLoops: number;
      activeSceneListeners: number;
    };
  } | null;
  lifecycle: {
    activeEngines: number;
    activeRenderLoops: number;
    activeSceneListeners: number;
  };
}

async function readDiagnostics(page: Page): Promise<DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

test.describe('P1 Engine & Havok Physics Lifecycle', () => {
  test('ball drops under Havok gravity onto ground, pauses cleanly, and restarts', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('game-canvas')).toBeVisible();

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
      .toBe('playing');

    // 等待能量球受真实 Havok 重力自然落地并稳定在地面上 (y ≈ 0.45m)
    await expect
      .poll(
        async () => {
          const diag = await readDiagnostics(page);
          return diag.session?.ball.grounded ? diag.session.ball.position[1] : null;
        },
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0.35);

    const landedDiag = await readDiagnostics(page);
    expect(landedDiag.session?.ball.position[1]).toBeLessThan(0.65);
    expect(landedDiag.session?.stepCount).toBeGreaterThan(20);
    await expect(page.getByTestId('landing-counter')).not.toHaveText('着陆 0');

    // 暂停并确认物理步数与时钟严格静止
    await page.getByRole('button', { name: '暂停' }).click();
    await expect(page.getByTestId('session-phase-badge')).toContainText('已暂停');

    const pausedSnap = await readDiagnostics(page);
    await page.waitForTimeout(350);
    const pausedAfterWait = await readDiagnostics(page);
    expect(pausedAfterWait.session?.stepCount).toBe(pausedSnap.session?.stepCount);
    expect(pausedAfterWait.session?.elapsedMs).toBe(pausedSnap.session?.elapsedMs);

    // 恢复运行
    await page.getByRole('button', { name: '继续' }).click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.stepCount ?? 0)
      .toBeGreaterThan(pausedSnap.session?.stepCount ?? 0);

    // 重新下落并再次着陆
    await page.getByRole('button', { name: '重新下落' }).click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 10_000 })
      .toBe(true);

    expect(pageErrors).toEqual([]);
  });

  test('repeats exit and enter engine 10 times with no duplicate loops or listener leaks', async ({
    page,
  }) => {
    // 10 次完整 WebGL + PBR GLB + Havok 重建在 CPU SwiftShader 下需预留充裕预算
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
      .toBe('playing');

    const toggleBtn = page.getByTestId('toggle-engine-mount-btn');

    for (let i = 0; i < 10; i += 1) {
      await toggleBtn.click();
      await expect(page.getByTestId('engine-exited-panel')).toBeVisible();

      const exited = await readDiagnostics(page);
      expect(exited.mounted).toBe(false);
      expect(exited.lifecycle).toEqual({
        activeEngines: 0,
        activeRenderLoops: 0,
        activeSceneListeners: 0,
      });

      await toggleBtn.click();
      await expect
        .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
        .toBe('playing');

      const reentered = await readDiagnostics(page);
      expect(reentered.mounted).toBe(true);
      expect(reentered.lifecycle).toEqual({
        activeEngines: 1,
        activeRenderLoops: 1,
        activeSceneListeners: 1,
      });
      expect(reentered.session?.domListenerCount).toBe(2);
    }

    expect(pageErrors).toEqual([]);
  });

  test('shows retryable error on Havok WASM load failure and recovers after retry', async ({
    page,
  }) => {
    let shouldBlockWasm = true;
    await page.route('**/*HavokPhysics.wasm*', (route) => {
      const req = route.request();
      const url = new URL(req.url());
      // 放行 Vite 开发态 `?url` ES 模块导入，仅拦截真实 WASM 二进制下载请求
      if (shouldBlockWasm && !url.searchParams.has('url')) {
        return route.abort('failed');
      }
      return route.continue();
    });

    await page.goto('/');
    await expect(page.getByTestId('engine-error-panel')).toBeVisible({ timeout: 15_000 });

    const failedDiag = await readDiagnostics(page);
    expect(failedDiag.session?.phase).toBe('failed');
    expect(failedDiag.lifecycle.activeEngines).toBe(0);

    // 解除 WASM 拦截后点击重试，验证完整恢复并落地
    shouldBlockWasm = false;
    await page.getByRole('button', { name: '重试初始化' }).click();

    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 15_000 })
      .toBe('playing');
    await expect(page.getByTestId('engine-error-panel')).toBeHidden();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 10_000 })
      .toBe(true);
  });
});
