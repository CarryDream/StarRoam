import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

interface P6DiagnosticsPayload {
  mounted: boolean;
  session: {
    phase: string;
    audio: {
      unlocked: boolean;
      suspended: boolean;
      muted: boolean;
      voiceEnabled: boolean;
      musicPlaying: boolean;
      duckingActive: boolean;
      totalPlayedCount: number;
      lastSoundId: string | null;
      lastCoinPitchRate: number;
      volumes: {
        master: number;
        music: number;
        sfx: number;
        voice: number;
      };
    };
    emotion: {
      activeMessage: {
        id: string;
        category: string;
        mood: string;
        text: string;
        locale: string;
        voiceCue: boolean;
      } | null;
      consecutiveFailures: number;
      bestProgress: number;
      totalShownCount: number;
      voiceEnabled: boolean;
      locale: string;
    };
    scoreHud: {
      combo: {
        count: number;
      };
    };
  } | null;
}

const SCREENSHOT_DIR =
  process.env.STARROAM_CAPTURE_DIR || path.resolve('test-results', 'p6-screenshots');

async function readDiagnostics(page: Page): Promise<P6DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => P6DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

test.describe('P6 Audio Synthesis, Volume Settings, Robot Guide & Background Pause', () => {
  test('unlocks audio on first interaction, enforces mute/voice/volume/locale settings, escalates coin pitch on combo, and pauses audio in background', async ({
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
      .poll(async () => (await readDiagnostics(page)).session?.phase, {
        timeout: 15_000,
        intervals: [100, 150, 200],
      })
      .toBe('playing');

    // 1. 首次交互前 AudioContext 保持未解锁，机器人欢迎提示已轻量呈现
    const beforeGesture = await readDiagnostics(page);
    expect(beforeGesture.session?.audio.unlocked).toBe(false);
    expect(beforeGesture.session?.emotion.totalShownCount).toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId('robot-guide-toast')).toBeVisible();

    // 2. 点击“音画设置”作为首次交互 -> 立即解锁音频并开启背景合成音乐
    await page.getByTestId('open-settings-btn').click();
    await expect(page.getByTestId('audio-settings-panel')).toBeVisible();

    const afterUnlock = await readDiagnostics(page);
    expect(afterUnlock.session?.audio.unlocked).toBe(true);
    expect(afterUnlock.session?.audio.musicPlaying).toBe(true);

    // 截取机器人向导气泡 + 音画设置抽屉实机画面
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p6-robot-and-settings.png') });

    // 3. 校验四路音量滑块、静音、语音开关、镜头震动开关与中英文切换
    await page.getByTestId('slider-master').fill('60');
    await page.getByTestId('slider-music').fill('30');
    await page.getByTestId('slider-sfx').fill('90');
    await page.getByTestId('slider-voice').fill('70');

    const afterSliders = await readDiagnostics(page);
    expect(afterSliders.session?.audio.volumes.master).toBeCloseTo(0.6, 2);
    expect(afterSliders.session?.audio.volumes.music).toBeCloseTo(0.3, 2);
    expect(afterSliders.session?.audio.volumes.sfx).toBeCloseTo(0.9, 2);
    expect(afterSliders.session?.audio.volumes.voice).toBeCloseTo(0.7, 2);

    // 静音有效：立刻停止背景音乐
    await page.getByTestId('toggle-mute-btn').click();
    const afterMute = await readDiagnostics(page);
    expect(afterMute.session?.audio.muted).toBe(true);
    expect(afterMute.session?.audio.musicPlaying).toBe(false);

    // 取消静音恢复
    await page.getByTestId('toggle-mute-btn').click();
    const afterUnmute = await readDiagnostics(page);
    expect(afterUnmute.session?.audio.muted).toBe(false);
    expect(afterUnmute.session?.audio.musicPlaying).toBe(true);

    // 切换语音开关与英文提示
    await page.getByTestId('settings-voice-btn').click();
    await page.getByTestId('settings-locale-btn').click();
    const afterLocale = await readDiagnostics(page);
    expect(afterLocale.session?.audio.voiceEnabled).toBe(false);
    expect(afterLocale.session?.emotion.voiceEnabled).toBe(false);
    expect(afterLocale.session?.emotion.locale).toBe('en-US');

    // 重新开启语音并收起设置面板
    await page.getByTestId('settings-voice-btn').click();
    await page.getByTestId('close-settings-btn').click();
    await expect(page.getByTestId('audio-settings-panel')).toBeHidden();

    // 4. 沿直道连吃 3 枚金币 -> 验证金币连击升调与机器人连击气泡触发
    await page.keyboard.down('KeyW');
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.scoreHud.combo.count ?? 0, {
        timeout: 8_000,
      })
      .toBeGreaterThanOrEqual(3);
    await page.keyboard.up('KeyW');

    const afterCombo = await readDiagnostics(page);
    expect(afterCombo.session?.audio.lastCoinPitchRate).toBeGreaterThan(1.04);
    expect(afterCombo.session?.audio.totalPlayedCount).toBeGreaterThanOrEqual(4);
    expect(afterCombo.session?.emotion.activeMessage?.category).toBe('combo');
    expect(afterCombo.session?.emotion.activeMessage?.locale).toBe('en-US');
    await expect(page.getByTestId('robot-guide-toast')).toHaveAttribute('data-category', 'combo');

    // 5. 模拟标签页切后台 -> 验证音频挂起且背景音乐停止，切回前台自动恢复
    await page.evaluate(() => {
      const doc = (globalThis as unknown as { document: EventTarget & { hidden: boolean } })
        .document;
      Object.defineProperty(doc, 'hidden', { configurable: true, get: () => true });
      doc.dispatchEvent(new Event('visibilitychange'));
    });
    const whileHidden = await readDiagnostics(page);
    expect(whileHidden.session?.audio.suspended).toBe(true);
    expect(whileHidden.session?.audio.musicPlaying).toBe(false);

    await page.evaluate(() => {
      const doc = (globalThis as unknown as { document: EventTarget & { hidden: boolean } })
        .document;
      Object.defineProperty(doc, 'hidden', { configurable: true, get: () => false });
      doc.dispatchEvent(new Event('visibilitychange'));
    });
    const afterVisible = await readDiagnostics(page);
    expect(afterVisible.session?.audio.suspended).toBe(false);
    expect(afterVisible.session?.audio.musicPlaying).toBe(true);

    expect(failedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
