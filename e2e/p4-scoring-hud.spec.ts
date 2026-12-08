import { expect, test, type Page } from '@playwright/test';

interface P4DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    stepCount: number;
    elapsedMs: number;
    ball: {
      position: [number, number, number];
      grounded: boolean;
    };
    scoreHud: {
      score: number;
      combo: {
        count: number;
        multiplier: number;
        remainingMs: number;
      };
      settlement: {
        stars: number;
        score: number;
        deaths: number;
      } | null;
      failureSummary: {
        score: number;
        deaths: number;
      } | null;
    };
  } | null;
}

async function readDiagnostics(page: Page): Promise<P4DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => P4DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

test.describe('P4 Scoring, Combo HUD, Pause & Failure Settlement', () => {
  test('awards 1.2x combo score on 3rd coin, freezes combo & clock on Esc pause overlay, and shows retryable failure overlay in prompt mode', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.ball.grounded, { timeout: 15_000 })
      .toBe(true);

    // 切换为失败结算弹窗模式
    await page.getByTestId('toggle-respawn-mode-btn').click();
    await expect(page.getByTestId('toggle-respawn-mode-btn')).toContainText('结算弹窗');

    // 沿直线前进连续吃下前 3 枚金币（z=5, 8.5, 12），验证 3x COMBO -> 1.2× -> 得分 320
    await page.keyboard.down('KeyW');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.scoreHud.combo.count ?? 0, {
        timeout: 8_000,
      })
      .toBeGreaterThanOrEqual(3);
    await page.keyboard.up('KeyW');

    await expect(page.getByTestId('combo-badge')).toBeVisible();
    await expect(page.getByTestId('combo-multiplier')).toHaveText('1.2×');
    const scoreAt3 = (await readDiagnostics(page)).session!.scoreHud.score;
    expect(scoreAt3).toBeGreaterThanOrEqual(320);
    await expect(page.getByTestId('hud-score')).toContainText(String(scoreAt3));

    // 按 Escape 触发暂停弹窗，确认时钟与连击窗口完全冻结
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-overlay')).toBeVisible();

    const pausedDiag = await readDiagnostics(page);
    const frozenElapsed = pausedDiag.session!.elapsedMs;
    const frozenRemaining = pausedDiag.session!.scoreHud.combo.remainingMs;
    expect(frozenRemaining).toBeGreaterThan(0);

    await page.waitForTimeout(450);
    const afterWaitDiag = await readDiagnostics(page);
    expect(afterWaitDiag.session!.elapsedMs).toBe(frozenElapsed);
    expect(afterWaitDiag.session!.scoreHud.combo.remainingMs).toBe(frozenRemaining);

    // 点击暂停弹窗中的“恢复挑战”恢复
    await page.getByRole('button', { name: '恢复挑战' }).click();
    await expect(page.getByTestId('pause-overlay')).toBeHidden();

    // 向右滚落边缘触发失败结算弹窗（验证连击清零、保留得分、无限零等待重试）
    await page.keyboard.down('KeyD');
    await expect(page.getByTestId('level-failure-panel')).toBeVisible({ timeout: 10_000 });
    await page.keyboard.up('KeyD');

    const failDiag = await readDiagnostics(page);
    expect(failDiag.session!.phase).toBe('failed');
    expect(failDiag.session!.scoreHud.combo.count).toBe(0);
    expect(failDiag.session!.scoreHud.failureSummary?.score).toBe(scoreAt3);
    expect(failDiag.session!.scoreHud.failureSummary?.deaths).toBe(1);

    // 点击立即重试无等待恢复运行且保留得分
    await page.getByRole('button', { name: '立即重试' }).click();
    await expect(page.getByTestId('level-failure-panel')).toBeHidden();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 5_000 })
      .toBe('playing');
    expect((await readDiagnostics(page)).session!.scoreHud.score).toBe(scoreAt3);

    expect(pageErrors).toEqual([]);
  });
});
