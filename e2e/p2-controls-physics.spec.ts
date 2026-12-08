import { expect, test, type Page } from '@playwright/test';

interface P2DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    stepCount: number;
    elapsedMs: number;
    eventListenerCount: number;
    domListenerCount: number;
    inputListenerCount: number;
    respawnCount: number;
    horizontalSpeed: number;
    input: { x: number; z: number; jumpPressed: boolean };
    cameraPosition: [number, number, number];
    ball: {
      position: [number, number, number];
      linearVelocity: [number, number, number];
      grounded: boolean;
    };
  } | null;
}

async function readDiagnostics(page: Page): Promise<P2DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => P2DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

test.describe('P2 Controls, Physics & Follow Camera', () => {
  test('keyboard WASD moves ball smoothly within speed cap, space jumps stably, blur clears input, and pause halts movement', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 15_000 })
      .toBe(true);

    const startDiag = await readDiagnostics(page);
    const startZ = startDiag.session!.ball.position[2];
    const startCamZ = startDiag.session!.cameraPosition[2];
    expect(startDiag.session!.inputListenerCount).toBe(3);

    // 按住 W 加速向前滚动，验证速度上限（<= 7.5 m/s）与跟随相机联动
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(750);
    const movingDiag = await readDiagnostics(page);
    expect(movingDiag.session!.ball.position[2]).toBeGreaterThan(startZ + 2.5);
    expect(movingDiag.session!.horizontalSpeed).toBeGreaterThan(4.0);
    expect(movingDiag.session!.horizontalSpeed).toBeLessThanOrEqual(7.6);
    expect(movingDiag.session!.cameraPosition[2]).toBeGreaterThan(startCamZ + 1.5);

    // 空格起跳并验证离地升空与稳定回落
    await page.keyboard.down('Space');
    await page.waitForTimeout(220);
    await page.keyboard.up('Space');
    const airborneDiag = await readDiagnostics(page);
    expect(airborneDiag.session!.ball.position[1]).toBeGreaterThan(0.95);
    await expect(page.getByTestId('jump-counter')).not.toHaveText('跳跃 0');

    // 失焦立即清空输入，防止粘键继续前进
    await page.evaluate(() => {
      (globalThis as unknown as { dispatchEvent: (ev: Event) => boolean }).dispatchEvent(
        new Event('blur'),
      );
    });
    const afterBlurDiag = await readDiagnostics(page);
    expect(afterBlurDiag.session!.input).toEqual({ x: 0, z: 0, jumpPressed: false });
    await page.keyboard.up('KeyW');

    // 等待稳稳落地
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 5_000 })
      .toBe(true);

    // 暂停状态下按下方向键与空格，球体与步数严格静止
    await page.getByRole('button', { name: '暂停' }).click();
    const pausedBefore = await readDiagnostics(page);
    await page.keyboard.down('KeyW');
    await page.keyboard.down('Space');
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('Space');
    const pausedAfter = await readDiagnostics(page);

    expect(pausedAfter.session!.stepCount).toBe(pausedBefore.session!.stepCount);
    expect(pausedAfter.session!.ball.position).toEqual(pausedBefore.session!.ball.position);
    expect(pageErrors).toEqual([]);
  });

  test('detects fall off track edge and respawns cleanly back on spawn platform', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 15_000 })
      .toBe(true);

    // 向右侧滚动滚落平台边缘直至触发 y < -12 跌落重生
    await page.keyboard.down('KeyD');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.respawnCount ?? 0, {
        timeout: 10_000,
      })
      .toBeGreaterThanOrEqual(1);
    await page.keyboard.up('KeyD');

    await expect(page.getByTestId('respawn-counter')).not.toHaveText('重生 0');

    // 重生后应稳定落回出生平台附近 (x ≈ 0, z ≈ -4)
    await expect
      .poll(
        async () => {
          const d = await readDiagnostics(page);
          return d.session?.ball.grounded ? d.session.ball.position[1] : null;
        },
        { timeout: 8_000 },
      )
      .toBeGreaterThan(0.35);

    const respawnedDiag = await readDiagnostics(page);
    expect(Math.abs(respawnedDiag.session!.ball.position[0])).toBeLessThan(1.5);
    expect(pageErrors).toEqual([]);
  });

  test('touch joystick and jump button work on mobile viewport without accidental page scroll', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('touch-controls')).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 15_000 })
      .toBe(true);

    const startZ = (await readDiagnostics(page)).session!.ball.position[2];

    const joystick = page.getByTestId('touch-joystick');
    const box = await joystick.boundingBox();
    expect(box).not.toBeNull();

    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;

    // 模拟触摸推动摇杆向上拖动（前进）并点击跳跃键
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 42, { steps: 6 });
    await page.waitForTimeout(550);
    await page.mouse.up();

    const movedDiag = await readDiagnostics(page);
    expect(movedDiag.session!.ball.position[2]).toBeGreaterThan(startZ + 1.2);

    const jumpBtn = page.getByTestId('touch-jump-btn');
    const jBox = await jumpBtn.boundingBox();
    expect(jBox).not.toBeNull();
    await page.mouse.move(jBox!.x + jBox!.width / 2, jBox!.y + jBox!.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(160);
    await page.mouse.up();

    await expect(page.getByTestId('jump-counter')).not.toHaveText('跳跃 0');

    // 验证移动端全程无页面误滚动
    const scrollPos = await page.evaluate(() => {
      const win = globalThis as unknown as { scrollX: number; scrollY: number };
      return { x: win.scrollX, y: win.scrollY };
    });
    expect(scrollPos).toEqual({ x: 0, y: 0 });
    expect(pageErrors).toEqual([]);

    await context.close();
  });
});
