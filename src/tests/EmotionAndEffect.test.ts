import { describe, expect, it, vi } from 'vitest';
import { FEEDBACK_MESSAGES } from '@/content/feedback';
import type {
  AudioBackend,
  AudioPlayOptions,
  EmotionCategory,
  RobotMessage,
  RobotMood,
  SoundEffectId,
} from '@/game/contracts';
import { EventBus } from '@/game/core';
import {
  AudioManager,
  EffectManager,
  EmotionManager,
  HapticsController,
} from '@/game/feedback';

class SpyAudioBackend implements AudioBackend {
  public unlocked = true;
  public suspended = false;
  public playedSfx: Array<{ id: SoundEffectId; options?: AudioPlayOptions }> = [];
  public playedVoices: RobotMood[] = [];

  public unlock(): boolean {
    this.unlocked = true;
    return true;
  }
  public isUnlocked(): boolean {
    return this.unlocked;
  }
  public setSuspended(suspended: boolean): void {
    this.suspended = suspended;
  }
  public isSuspended(): boolean {
    return this.suspended;
  }
  public setChannelGains(): void {}
  public setMusicPlaying(): void {}
  public setMusicDuckFactor(): void {}
  public playSynthSfx(id: SoundEffectId, options?: AudioPlayOptions): number {
    this.playedSfx.push({ id, options });
    return 100;
  }
  public playVoiceChirp(mood: RobotMood): number {
    this.playedVoices.push(mood);
    return 300;
  }
  public dispose(): void {}
}

describe('P6 EmotionManager, Bilingual Message Pool & EffectManager', () => {
  it('provides at least 30 categorized bilingual messages covering all 6 required categories', () => {
    expect(FEEDBACK_MESSAGES.length).toBeGreaterThanOrEqual(30);
    const categories: EmotionCategory[] = [
      'welcome',
      'combo',
      'retry',
      'progress',
      'record',
      'complete',
    ];
    for (const cat of categories) {
      const subset = FEEDBACK_MESSAGES.filter((item) => item.category === cat);
      expect(subset.length).toBeGreaterThanOrEqual(5);
      for (const entry of subset) {
        expect(entry.text['zh-CN'].trim().length).toBeGreaterThan(2);
        expect(entry.text['en-US'].trim().length).toBeGreaterThan(2);
        expect(entry.text['zh-CN']).not.toBe(entry.text['en-US']);
      }
    }
  });

  it('schedules messages by strict priority (complete/retry > record > combo > normal) with non-overlapping voice and 8s normal cooldown', () => {
    let now = 10_000;
    const events = new EventBus();
    const shown: Array<RobotMessage | null> = [];
    const voiceCues: RobotMood[] = [];

    const emotion = new EmotionManager({
      events,
      nowMs: () => now,
      onMessageChanged: (msg) => shown.push(msg),
      onVoiceCue: (mood) => voiceCues.push(mood),
    });

    // 1. welcome (priority 1) 触发
    events.emit('session:phase-changed', { previous: 'ready', current: 'playing' });
    const firstWelcome = emotion.getActiveMessage();
    expect(firstWelcome?.category).toBe('welcome');
    expect(voiceCues).toHaveLength(1);

    // 2. 4 秒后再次触发 welcome 应受 8 秒冷却拦截
    now += 4000;
    expect(emotion.getActiveMessage()).toBeNull();
    events.emit('session:phase-changed', { previous: 'ready', current: 'playing' });
    expect(emotion.getActiveMessage()).toBeNull();

    // 3. 满 8 秒后再次触发 welcome，且避免重复同一文案 ID
    now += 4500;
    events.emit('session:phase-changed', { previous: 'ready', current: 'playing' });
    const secondWelcome = emotion.getActiveMessage();
    expect(secondWelcome?.category).toBe('welcome');
    expect(secondWelcome?.id).not.toBe(firstWelcome?.id);

    // 4. 优先级抢占：welcome(1) -> combo(2) -> record(3) -> complete(4)
    now += 200;
    events.emit('combo:changed', { count: 3, multiplier: 1.2 });
    expect(emotion.getActiveMessage()?.category).toBe('combo');

    // 同优先级 combo(2) 不可打断未过期的 combo(2)（防语音重叠）
    const activeComboId = emotion.getActiveMessage()?.id;
    now += 200;
    events.emit('combo:changed', { count: 5, multiplier: 1.5 });
    expect(emotion.getActiveMessage()?.id).toBe(activeComboId);

    // 更高优先级 record(3) 可打断 combo(2)
    now += 200;
    events.emit('record:broken', { previous: 500, current: 900 });
    expect(emotion.getActiveMessage()?.category).toBe('record');

    // 更高优先级 complete(4) 在不同时间戳可打断 record(3)
    now += 300;
    events.emit('level:completed', { timeMs: 30_000, coins: 10, deaths: 0, score: 1200 });
    expect(emotion.getActiveMessage()?.category).toBe('complete');

    // 语言切换实时翻译当前提示
    emotion.setLocale('en-US');
    expect(emotion.getActiveMessage()?.locale).toBe('en-US');
    expect(emotion.getActiveMessage()?.text).toMatch(/[A-Za-z]/);

    // 关闭语音后仅保留文字气泡，不再触发 onVoiceCue
    now += 4000;
    const prevCueCount = voiceCues.length;
    emotion.setVoiceEnabled(false);
    events.emit('combo:changed', { count: 10, multiplier: 2.0 });
    expect(emotion.getActiveMessage()?.category).toBe('combo');
    expect(emotion.getActiveMessage()?.voiceCue).toBe(false);
    expect(voiceCues).toHaveLength(prevCueCount);

    expect(shown.length).toBeGreaterThan(4);
    emotion.dispose();
    expect(events.getListenerCount()).toBe(0);
  });

  it('triggers retry encouragement only on 2nd and 4th consecutive failures and praises progress only on real improvement', () => {
    let now = 20_000;
    const events = new EventBus();
    const emotion = new EmotionManager({ events, nowMs: () => now });

    // 第 1 次跌落（进度 0.25）：不触发失败刷屏，也不虚假夸奖“比上次更远”
    events.emit('player:failed', { reason: 'fall', progress: 0.25 });
    expect(emotion.getActiveMessage()).toBeNull();

    // 第 2 次连续跌落（进度仅微增 0.28 < 0.25 + 0.08）：触发连续第 2 次鼓励
    now += 4000;
    events.emit('player:failed', { reason: 'fall', progress: 0.28 });
    expect(emotion.getActiveMessage()?.category).toBe('retry');
    const retry2Id = emotion.getActiveMessage()?.id;

    // 第 3 次连续跌落（进度未提升 0.26）：不刷屏
    now += 4000;
    events.emit('player:failed', { reason: 'fall', progress: 0.26 });
    expect(emotion.getActiveMessage()).toBeNull();

    // 第 4 次连续跌落：触发连续第 4 次鼓励
    now += 4000;
    events.emit('player:failed', { reason: 'fall', progress: 0.24 });
    expect(emotion.getActiveMessage()?.category).toBe('retry');
    expect(emotion.getActiveMessage()?.id).not.toBe(retry2Id);

    // 抵达检查点清零连续失败计数
    now += 5000;
    events.emit('checkpoint:reached', { id: 'cp1' });
    expect(emotion.getDiagnostics().consecutiveFailures).toBe(0);

    // 第 1 次在新段跌落且真实大幅推进（0.62 > 0.28 + 0.08）：触发真实进步夸奖
    now += 5000;
    events.emit('player:failed', { reason: 'fall', progress: 0.62 });
    expect(emotion.getActiveMessage()?.category).toBe('progress');

    emotion.dispose();
  });

  it('orchestrates SFX, 5-tier combo chords, toggleable camera shake, and opt-in haptics via EffectManager', () => {
    let now = 1000;
    const events = new EventBus();
    const backend = new SpyAudioBackend();
    const audio = new AudioManager({ backend, nowMs: () => now });
    const haptics = new HapticsController();
    const onComboVisual = vi.fn();

    const effect = new EffectManager({
      events,
      audio,
      haptics,
      onComboVisual,
    });

    // 收集 3 枚金币触发 combo-1 + 递升音高 coin
    for (let i = 1; i <= 3; i += 1) {
      now += 200;
      events.emit('combo:changed', { count: i, multiplier: i === 3 ? 1.2 : 1 });
      events.emit('coin:collected', { id: `c${i}`, value: 100, timeMs: now });
    }
    expect(onComboVisual).toHaveBeenLastCalledWith(3, 1.2);
    expect(backend.playedSfx.some((s) => s.id === 'combo-1')).toBe(true);
    const coinPitches = backend.playedSfx
      .filter((s) => s.id === 'coin')
      .map((s) => s.options?.pitchRate ?? 1);
    expect(coinPitches[2]).toBeGreaterThan(coinPitches[0]!);

    // 重着陆与障碍撞击触发镜头微震与碰撞金属音
    events.emit('player:land', { impact: 5.2 });
    const shakeOffset = effect.stepShake(0.016);
    expect(Math.hypot(shakeOffset[0], shakeOffset[1])).toBeGreaterThan(0);

    events.emit('player:collision', { impact: 4.5, position: [0, 0.5, 48] });
    expect(backend.playedSfx.some((s) => s.id === 'collision')).toBe(true);
    const collisionShake = effect.stepShake(0.016);
    expect(Math.hypot(collisionShake[0], collisionShake[1])).toBeGreaterThan(0);

    // 关闭震屏或开启减少动态效果后震动立刻归零
    effect.setScreenShakeEnabled(false);
    expect(effect.stepShake(0.016)).toEqual([0, 0, 0]);

    effect.setScreenShakeEnabled(true);
    effect.setReducedMotion(true);
    events.emit('player:failed', { reason: 'hazard', progress: 0.4 });
    expect(effect.stepShake(0.016)).toEqual([0, 0, 0]);
    expect(backend.playedSfx.some((s) => s.id === 'collision')).toBe(true);

    // 检查点与通关事件触发对应音效
    now += 200;
    events.emit('checkpoint:reached', { id: 'cp1' });
    events.emit('record:broken', { previous: 100, current: 500 });
    events.emit('level:completed', { timeMs: 25_000, coins: 12, deaths: 0, score: 1500 });
    expect(backend.playedSfx.some((s) => s.id === 'checkpoint')).toBe(true);
    expect(backend.playedSfx.some((s) => s.id === 'record')).toBe(true);
    expect(backend.playedSfx.some((s) => s.id === 'portal')).toBe(true);
    expect(backend.playedSfx.some((s) => s.id === 'complete')).toBe(true);

    effect.dispose();
    audio.dispose();
    expect(events.getListenerCount()).toBe(0);
  });
});
