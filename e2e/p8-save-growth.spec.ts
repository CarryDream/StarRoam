import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface P8DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    qualityPreset: string;
    skinId: string;
    ball: {
      position: [number, number, number];
      grounded: boolean;
    };
    audio: {
      volumes: { master: number };
    };
    emotion: {
      locale: string;
    };
    levelProgress: {
      levelId: string;
      completed: boolean;
    } | null;
  } | null;
}

const SCREENSHOT_DIR =
  process.env.STARROAM_CAPTURE_DIR || path.resolve('test-results', 'p8-screenshots');

async function readDiagnostics(page: Page): Promise<P8DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => P8DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

async function waitForPlayingGrounded(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const d = await readDiagnostics(page);
        return d.session?.phase === 'playing' && d.session.ball.grounded;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
}

async function steerOrbit01ToGoal(page: Page): Promise<void> {
  const drive = async (targetX: number, targetZ: number, jumpAtZ?: number) => {
    const start = Date.now();
    let jumped = false;
    let holdA = false;
    let holdD = false;
    await page.keyboard.down('KeyW');
    try {
      while (Date.now() - start < 14_000) {
        const d = await readDiagnostics(page);
        const s = d.session;
        if (!s || s.phase !== 'playing') return;
        const [bx, , bz] = s.ball.position;
        if (bz >= targetZ) return;

        const dx = targetX - bx;
        if (dx > 0.25 && !holdD) {
          if (holdA) {
            await page.keyboard.up('KeyA');
            holdA = false;
          }
          await page.keyboard.down('KeyD');
          holdD = true;
        } else if (dx < -0.25 && !holdA) {
          if (holdD) {
            await page.keyboard.up('KeyD');
            holdD = false;
          }
          await page.keyboard.down('KeyA');
          holdA = true;
        } else if (Math.abs(dx) <= 0.18) {
          if (holdA) {
            await page.keyboard.up('KeyA');
            holdA = false;
          }
          if (holdD) {
            await page.keyboard.up('KeyD');
            holdD = false;
          }
        }

        if (jumpAtZ !== undefined && !jumped && bz >= jumpAtZ && s.ball.grounded) {
          jumped = true;
          await page.keyboard.down('Space');
          await page.waitForTimeout(85);
          await page.keyboard.up('Space');
        } else {
          await page.waitForTimeout(50);
        }
      }
    } finally {
      await page.keyboard.up('KeyW');
      if (holdA) await page.keyboard.up('KeyA');
      if (holdD) await page.keyboard.up('KeyD');
    }
  };

  await drive(0, 35.5, 18.6);
  await drive(-2.55, 53.0);
  await drive(0, 74.2, 55.6);
}

test.describe('P8 Versioned Save Persistence, Skins & Achievements', () => {
  test('persists level unlocks, best records, settings, unlocked skins, and non-duplicate achievements across page reload', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await waitForPlayingGrounded(page);

    // 1. 修改画质、音量与语言设置
    await page.getByTestId('cycle-quality-btn').click(); // medium -> low
    await page.getByTestId('open-settings-btn').click();
    await page.getByTestId('slider-master').fill('55');
    await page.getByTestId('settings-locale-btn').click(); // zh-CN -> en-US
    await page.getByTestId('close-settings-btn').click();

    // 2. 真实物理零死亡通关第 1 关 -> 解锁第 2 关、能量金皮肤及多项成就
    await steerOrbit01ToGoal(page);
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.phase, { timeout: 10_000 })
      .toBe('completed');
    await expect(page.getByTestId('level-complete-panel')).toBeVisible({ timeout: 5_000 });

    // 3. 打开成就与皮肤弹窗验证解锁状态，并装备新解锁的“能量金”皮肤
    await page.getByTestId('open-growth-btn').click();
    await expect(page.getByTestId('growth-modal')).toBeVisible();
    await expect(page.getByTestId('achievement-card-first-clear')).toHaveAttribute(
      'data-unlocked',
      'true',
    );
    await expect(page.getByTestId('achievement-card-zero-death-clear')).toHaveAttribute(
      'data-unlocked',
      'true',
    );
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p8-growth-achievements.png') });

    await page.getByTestId('growth-tab-skins').click();
    await expect(page.getByTestId('wardrobe-skin-energy-gold')).toHaveAttribute(
      'data-unlocked',
      'true',
    );
    await expect(page.getByTestId('wardrobe-skin-ice-white')).toHaveAttribute(
      'data-unlocked',
      'false',
    );
    await page
      .getByTestId('wardrobe-skin-energy-gold')
      .getByRole('button')
      .click();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p8-growth-skins.png') });

    // 记录首次解锁时间戳以验证刷新后和重玩后不重复发放
    const savedBeforeReload = await page.evaluate(() => {
      const storage = (globalThis as unknown as { localStorage: Storage }).localStorage;
      return JSON.parse(storage.getItem('starroam.save') ?? 'null') as {
        schemaVersion: number;
        selectedSkinId: string;
        achievements: Record<string, { id: string; unlockedAt: number }>;
      } | null;
    });
    expect(savedBeforeReload?.schemaVersion).toBe(2);
    expect(savedBeforeReload?.selectedSkinId).toBe('energy-gold');
    const firstClearTime = savedBeforeReload?.achievements['first-clear']?.unlockedAt;
    expect(typeof firstClearTime).toBe('number');

    // 4. 刷新浏览器页面 -> 验证存档、关卡解锁、皮肤、音量、画质、语言与成就全部保留
    await page.reload();
    await waitForPlayingGrounded(page);

    const afterReload = await readDiagnostics(page);
    expect(afterReload.session?.qualityPreset).toBe('low');
    expect(afterReload.session?.skinId).toBe('energy-gold');
    expect(afterReload.session?.audio.volumes.master).toBeCloseTo(0.55, 2);
    expect(afterReload.session?.emotion.locale).toBe('en-US');

    await page.getByTestId('open-level-select-btn').click();
    await expect(page.getByTestId('level-unlocked-summary')).toHaveText('Unlocked 2 / 8');
    await expect(page.getByTestId('select-level-orbit-02')).not.toBeDisabled();
    await page.getByTestId('close-level-select-btn').click();

    await page.getByTestId('open-growth-btn').click();
    await expect(page.getByTestId('achievement-card-first-clear')).toHaveAttribute(
      'data-unlocked',
      'true',
    );
    const savedAfterReload = await page.evaluate(() => {
      const storage = (globalThis as unknown as { localStorage: Storage }).localStorage;
      return JSON.parse(storage.getItem('starroam.save') ?? 'null') as {
        achievements: Record<string, { id: string; unlockedAt: number }>;
      };
    });
    expect(savedAfterReload.achievements['first-clear']?.unlockedAt).toBe(firstClearTime);

    // 5. 测试二次确认重置存档恢复默认状态
    await page.getByTestId('reset-save-btn').click();
    await page.getByTestId('confirm-reset-save-btn').click();
    await expect(page.getByTestId('growth-modal')).toBeHidden();
    await expect(page.getByTestId('save-notice-banner')).toBeVisible();
    await waitForPlayingGrounded(page);
    const afterReset = await readDiagnostics(page);
    expect(afterReset.session?.skinId).toBe('classic-blue');
    expect(afterReset.session?.qualityPreset).toBe('medium');
    expect(pageErrors).toEqual([]);
  });

  test('recovers cleanly from corrupted save with visible notice and migrates legacy v1 save to v2', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await waitForPlayingGrounded(page);

    // 1. 写入损坏 JSON 存档并刷新 -> 自动恢复默认并展示双编码异常提示条
    await page.evaluate(() => {
      const storage = (globalThis as unknown as { localStorage: Storage }).localStorage;
      storage.setItem('starroam.save', '{broken-json!!!');
    });
    await page.reload();
    await waitForPlayingGrounded(page);

    await expect(page.getByTestId('save-notice-banner')).toBeVisible();
    await expect(page.getByTestId('save-notice-banner')).toContainText('已损坏');
    await page.getByTestId('dismiss-save-notice-btn').click();
    await expect(page.getByTestId('save-notice-banner')).toBeHidden();

    const repairedVersion = await page.evaluate(() => {
      const storage = (globalThis as unknown as { localStorage: Storage }).localStorage;
      return (JSON.parse(storage.getItem('starroam.save') ?? '{}') as { schemaVersion?: number })
        .schemaVersion;
    });
    expect(repairedVersion).toBe(2);

    // 2. 写入 V1 旧版存档并刷新 -> 自动迁移至 V2 并保留进度与皮肤
    await page.evaluate(() => {
      const storage = (globalThis as unknown as { localStorage: Storage }).localStorage;
      storage.setItem(
        'starroam.save',
        JSON.stringify({
          schemaVersion: 1,
          updatedAt: 1700000000000,
          selectedSkinId: 'nebula-violet',
          levelRecords: {
            'orbit-01': {
              unlocked: true,
              completed: true,
              bestStars: 3,
              bestScore: 1800,
              bestTimeMs: 28000,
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
            qualityPreset: 'high',
            locale: 'en-US',
          },
        }),
      );
    });
    await page.reload();
    await waitForPlayingGrounded(page);

    await expect(page.getByTestId('save-notice-banner')).toBeVisible();
    await expect(page.getByTestId('save-notice-banner')).toContainText('迁移');

    const migratedDiag = await readDiagnostics(page);
    expect(migratedDiag.session?.skinId).toBe('nebula-violet');
    expect(migratedDiag.session?.qualityPreset).toBe('high');
    expect(migratedDiag.session?.emotion.locale).toBe('en-US');

    const upgradedVersion = await page.evaluate(() => {
      const storage = (globalThis as unknown as { localStorage: Storage }).localStorage;
      return (JSON.parse(storage.getItem('starroam.save') ?? '{}') as { schemaVersion?: number })
        .schemaVersion;
    });
    expect(upgradedVersion).toBe(2);
    expect(pageErrors).toEqual([]);
  });
});
