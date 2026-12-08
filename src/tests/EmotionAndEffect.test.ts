import { describe, expect, it, vi } from 'vitest';
import { FEEDBACK_MESSAGES } from '@/content/feedback';
import type {
  AudioBackend,
  AudioPlayOptions,
  BallTelemetry,
  EmotionCategory,
  LevelConfig,
  RobotMessage,
  RobotMood,
  SoundEffectId,
  Vec3,
  WorldAdapter,
} from '@/game/contracts';
import { EventBus, GameSessionImpl } from '@/game/core';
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

    // 检查点与通关事件触发对应音效（此时 reducedMotion=true，portal 立即触发、complete 延迟 160ms）
    vi.useFakeTimers();
    try {
      now += 200;
      events.emit('checkpoint:reached', { id: 'cp1' });
      events.emit('record:broken', { previous: 100, current: 500 });
      events.emit('level:completed', { timeMs: 25_000, coins: 12, deaths: 0, score: 1500 });
      expect(backend.playedSfx.some((s) => s.id === 'checkpoint')).toBe(true);
      expect(backend.playedSfx.some((s) => s.id === 'record')).toBe(true);
      expect(backend.playedSfx.some((s) => s.id === 'portal')).toBe(true);
      expect(backend.playedSfx.some((s) => s.id === 'complete')).toBe(false);

      vi.advanceTimersByTime(160);
      expect(backend.playedSfx.some((s) => s.id === 'complete')).toBe(true);
    } finally {
      vi.useRealTimers();
    }

    effect.dispose();
    audio.dispose();
    expect(events.getListenerCount()).toBe(0);
  });

  it('staggers goal completion fanfare (400ms normal / 160ms reducedMotion) and cancels pending timer on reset or dispose', () => {
    vi.useFakeTimers();
    try {
      let now = 5000;
      const events = new EventBus();
      const backend = new SpyAudioBackend();
      const audio = new AudioManager({ backend, nowMs: () => now });
      const haptics = new HapticsController();
      const effect = new EffectManager({ events, audio, haptics });

      // 1. 正常模式：portal 第 0 帧即响，complete 在 400ms 后响起
      events.emit('level:completed', { timeMs: 12_000, coins: 5, deaths: 0, score: 800 });
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal']);

      vi.advanceTimersByTime(399);
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal']);

      now += 400;
      vi.advanceTimersByTime(1);
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal', 'complete']);

      // 2. 减少动态效果模式：complete 在 160ms 后响起
      backend.playedSfx.length = 0;
      now += 500;
      effect.setReducedMotion(true);
      events.emit('level:completed', { timeMs: 12_500, coins: 5, deaths: 0, score: 800 });
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal']);

      vi.advanceTimersByTime(159);
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal']);

      now += 160;
      vi.advanceTimersByTime(1);
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal', 'complete']);

      // 3. resetComboState（重开/切关）必须取消尚未触发的 complete 定时器
      backend.playedSfx.length = 0;
      now += 500;
      effect.setReducedMotion(false);
      events.emit('level:completed', { timeMs: 13_000, coins: 5, deaths: 0, score: 800 });
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal']);
      effect.resetComboState();
      now += 1000;
      vi.advanceTimersByTime(1000);
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal']);

      // 4. dispose 必须取消尚未触发的 complete 定时器
      backend.playedSfx.length = 0;
      now += 500;
      events.emit('level:completed', { timeMs: 14_000, coins: 5, deaths: 0, score: 800 });
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal']);
      effect.dispose();
      now += 1000;
      vi.advanceTimersByTime(1000);
      expect(backend.playedSfx.map((s) => s.id)).toEqual(['portal']);

      audio.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('plays laser-warn once per off->warning cycle within 18m, ignores distant lasers, respects mute, and resets on restart', async () => {
    class LaserAudioTestWorld implements WorldAdapter {
      public ballPos: Vec3 = [0, 1.5, 0];
      private frameCb: ((deltaMs: number) => void) | null = null;
      public async init(): Promise<void> {}
      public async loadLevel(): Promise<void> {}
      public async loadLevelConfig(level: LevelConfig): Promise<void> {
        this.ballPos = [...level.spawn];
      }
      public resetEntities(): void {
        this.ballPos = [0, 1.5, 0];
      }
      public stepPhysics(): void {}
      public renderFrame(): void {}
      public startLoop(onFrame: (rawDeltaMs: number) => void): void {
        this.frameCb = onFrame;
      }
      public stopLoop(): void {
        this.frameCb = null;
      }
      public tickSteps(steps: number): void {
        for (let i = 0; i < steps; i += 1) {
          this.frameCb?.(1000 / 60);
        }
      }
      public resize(): void {}
      public getBallTelemetry(): BallTelemetry {
        return {
          position: [...this.ballPos],
          linearVelocity: [0, 0, 0],
          grounded: true,
        };
      }
      public dispose(): void {
        this.stopLoop();
      }
    }

    const laserLevel = {
      schemaVersion: 1,
      id: 'laser-warn-audio-lvl',
      theme: 'orbit',
      spawn: [0, 1.5, 0],
      gravity: [0, -9.81, 0],
      fallY: -12,
      parSeconds: 60,
      platforms: [{ id: 'p1', type: 'box', position: [0, -0.25, 16], size: [5, 0.5, 40] }],
      obstacles: [
        {
          id: 'near-laser',
          type: 'laser',
          position: [0, 0, 10], // 距离起点约 10.1m（<= 18m）
          width: 4.0,
          height: 1.7,
          yaw: 0,
          activeSec: 1.0,
          inactiveSec: 2.0,
          warningSec: 0.5, // safeOffSec = 1.5s -> 在 1.5s 进入 warning
          phaseOffsetSec: 0,
        },
        {
          id: 'far-laser',
          type: 'laser',
          position: [0, 0, 30], // 距离起点约 30m（> 18m）
          width: 4.0,
          height: 1.7,
          yaw: 0,
          activeSec: 1.0,
          inactiveSec: 1.0,
          warningSec: 0.4, // safeOffSec = 0.6s -> 远端先进入 warning，但超出 18m 听距
          phaseOffsetSec: 0,
        },
      ],
      goal: { position: [0, 1.1, 34], radius: 1.4 },
    };

    let now = 10_000;
    const world = new LaserAudioTestWorld();
    const backend = new SpyAudioBackend();
    const session = new GameSessionImpl({
      world,
      initialLevels: [laserLevel],
      audioBackend: backend,
      nowMs: () => {
        now += 20;
        return now;
      },
    });

    await session.load('laser-warn-audio-lvl');
    session.start();

    // 推进 1.2s（72 步）：far-laser 在 0.6s 进入 warning 但距离 30m > 18m，不应发声
    world.tickSteps(72);
    expect(backend.playedSfx.filter((s) => s.id === 'laser-warn')).toHaveLength(0);

    // 再推进 0.8s（总计 2.0s）：near-laser 在 1.5s 从 off -> warning，且仅发声 1 次
    world.tickSteps(48);
    const firstCycleWarns = backend.playedSfx.filter((s) => s.id === 'laser-warn');
    expect(firstCycleWarns).toHaveLength(1);
    expect(firstCycleWarns[0]!.options?.volumeScale).toBeGreaterThan(0.35);
    expect(firstCycleWarns[0]!.options?.volumeScale).toBeLessThanOrEqual(0.9);

    // 静音后进入下一周期（总计 5.0s，下一轮 warning 在 4.5s）-> 静音拦截不得发声
    session.setAudioSettings({ muted: true });
    world.tickSteps(180);
    expect(backend.playedSfx.filter((s) => s.id === 'laser-warn')).toHaveLength(1);

    // 取消静音并重开：跟踪相位清零，重新在 1.5s 触发一次 laser-warn
    session.setAudioSettings({ muted: false });
    await session.restart();
    world.tickSteps(120);
    expect(backend.playedSfx.filter((s) => s.id === 'laser-warn')).toHaveLength(2);

    session.dispose();
  });
});
