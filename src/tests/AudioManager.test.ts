import { describe, expect, it } from 'vitest';
import { WebAudioBackend } from '@/game/adapters';
import type {
  AudioBackend,
  AudioPlayOptions,
  RobotMood,
  SoundEffectId,
} from '@/game/contracts';
import { AudioManager } from '@/game/feedback';

class MockAudioBackend implements AudioBackend {
  public unlocked = false;
  public suspended = false;
  public musicPlaying = false;
  public duckFactor = 1.0;
  public gains = { master: 0, music: 0, sfx: 0, voice: 0 };
  public playedSfx: Array<{ id: SoundEffectId; options?: AudioPlayOptions }> = [];
  public playedVoices: RobotMood[] = [];
  public rollingCalls: Array<{ ratio: number; grounded: boolean }> = [];
  public disposed = false;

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
  public setChannelGains(gains: {
    master: number;
    music: number;
    sfx: number;
    voice: number;
  }): void {
    this.gains = { ...gains };
  }
  public setMusicPlaying(playing: boolean): void {
    this.musicPlaying = playing;
  }
  public setMusicDuckFactor(factor: number): void {
    this.duckFactor = factor;
  }
  public setRollingSpeed(speedRatio: number, grounded: boolean): void {
    this.rollingCalls.push({ ratio: speedRatio, grounded });
  }
  public playSynthSfx(id: SoundEffectId, options?: AudioPlayOptions): number {
    this.playedSfx.push({ id, options });
    return 180;
  }
  public playVoiceChirp(mood: RobotMood, durationMs = 450): number {
    this.playedVoices.push(mood);
    return durationMs;
  }
  public dispose(): void {
    this.disposed = true;
    this.musicPlaying = false;
  }
}

describe('P6 AudioManager: unlock, 4-channel mix, coin combo pitch, concurrency, ducking & background pause', () => {
  it('blocks audio before first user interaction unlock, then unlocks music and SFX cleanly', () => {
    let now = 1000;
    const backend = new MockAudioBackend();
    const audio = new AudioManager({ backend, nowMs: () => now });

    audio.setGameplayActive(true);
    expect(audio.isUnlocked()).toBe(false);
    expect(audio.playSfx('jump')).toBe(false);
    expect(backend.musicPlaying).toBe(false);
    expect(backend.playedSfx).toHaveLength(0);

    expect(audio.unlock()).toBe(true);
    expect(audio.isUnlocked()).toBe(true);
    expect(backend.musicPlaying).toBe(true);
    expect(audio.playSfx('jump')).toBe(true);
    expect(backend.playedSfx).toHaveLength(1);

    now += 500;
    audio.dispose();
    expect(backend.disposed).toBe(true);
  });

  it('escalates coin pitch monotonically with combo count and caps at 1.6x', () => {
    let now = 0;
    const backend = new MockAudioBackend();
    const audio = new AudioManager({ backend, nowMs: () => now });
    audio.unlock();

    const p1 = audio.computeCoinPitchRate(1);
    const p3 = audio.computeCoinPitchRate(3);
    const p10 = audio.computeCoinPitchRate(10);
    const p30 = audio.computeCoinPitchRate(30);
    const p50 = audio.computeCoinPitchRate(50);

    expect(p1).toBe(1.0);
    expect(p3).toBeGreaterThan(p1);
    expect(p10).toBeGreaterThan(p3);
    expect(p30).toBe(1.6);
    expect(p50).toBe(1.6);

    audio.playCoin(5);
    expect(backend.playedSfx[0]!.id).toBe('coin');
    expect(backend.playedSfx[0]!.options?.pitchRate).toBe(audio.computeCoinPitchRate(5));

    now += 200;
    audio.dispose();
  });

  it('enforces per-sound concurrency cap and recovers slots after sound duration elapses', () => {
    let now = 2000;
    const backend = new MockAudioBackend();
    const audio = new AudioManager({ backend, nowMs: () => now });
    audio.unlock();

    // 同类金币音效上限为 3 个并发
    expect(audio.playCoin(1)).toBe(true);
    expect(audio.playCoin(2)).toBe(true);
    expect(audio.playCoin(3)).toBe(true);
    expect(audio.playCoin(4)).toBe(false);
    expect(audio.playCoin(5)).toBe(false);
    expect(backend.playedSfx).toHaveLength(3);

    // 200ms 后前 3 个音效自然结束，槽位恢复
    now += 200;
    expect(audio.playCoin(6)).toBe(true);
    expect(backend.playedSfx).toHaveLength(4);

    audio.dispose();
  });

  it('enforces mute, four-channel gains, voice non-overlap, music ducking, and background suspend', () => {
    let now = 5000;
    const backend = new MockAudioBackend();
    const audio = new AudioManager({ backend, nowMs: () => now });
    audio.unlock();
    audio.setGameplayActive(true);

    // 语音播报不重叠 + 压低背景音乐 + 超时恢复
    expect(audio.playVoiceCue('excited')).toBe(true);
    expect(audio.playVoiceCue('happy')).toBe(false);
    expect(backend.playedVoices).toEqual(['excited']);
    expect(backend.duckFactor).toBeLessThan(0.5);
    expect(audio.getDiagnostics().duckingActive).toBe(true);

    now += 700;
    audio.tick();
    expect(backend.duckFactor).toBe(1.0);
    expect(audio.getDiagnostics().duckingActive).toBe(false);

    // 关闭语音开关后不再触发语音与压低
    audio.updateSettings({ voiceEnabled: false });
    expect(backend.gains.voice).toBe(0);
    expect(audio.playVoiceCue('happy')).toBe(false);
    expect(backend.duckFactor).toBe(1.0);

    // 全局静音生效：阻断音乐与音效
    audio.updateSettings({ muted: true, voiceEnabled: true });
    expect(backend.gains.master).toBe(0);
    expect(backend.musicPlaying).toBe(false);
    expect(audio.playSfx('checkpoint')).toBe(false);
    expect(audio.playVoiceCue('happy')).toBe(false);

    // 取消静音恢复音乐，再切后台验证暂停不持续播放
    audio.updateSettings({ muted: false, masterVolume: 0.9, musicVolume: 0.5, sfxVolume: 0.7 });
    expect(backend.gains.master).toBe(0.9);
    expect(backend.gains.music).toBe(0.5);
    expect(backend.gains.sfx).toBe(0.7);
    expect(backend.musicPlaying).toBe(true);

    audio.setBackgroundPaused(true);
    expect(backend.suspended).toBe(true);
    expect(backend.musicPlaying).toBe(false);
    expect(audio.playSfx('jump')).toBe(false);

    audio.setBackgroundPaused(false);
    expect(backend.suspended).toBe(false);
    expect(backend.musicPlaying).toBe(true);

    // 地面滚动速度共鸣音：在地面快速滚动时开启，腾空或静音时自动静音
    audio.setRollingState(7.0, true);
    expect(backend.rollingCalls.at(-1)).toEqual({ ratio: 1, grounded: true });
    audio.setRollingState(7.0, false);
    expect(backend.rollingCalls.at(-1)).toEqual({ ratio: 1, grounded: false });
    audio.updateSettings({ muted: true });
    expect(backend.rollingCalls.at(-1)).toEqual({ ratio: 0, grounded: false });

    audio.dispose();
  });

  it('supports laser-warn cue with single concurrency, mute/background pause enforcement, and slot recovery', () => {
    let now = 3000;
    const backend = new MockAudioBackend();
    const audio = new AudioManager({ backend, nowMs: () => now });
    audio.unlock();

    // laser-warn 严格单并发，避免多道激光预警叠音刺耳
    expect(audio.playSfx('laser-warn', { volumeScale: 0.6 })).toBe(true);
    expect(audio.playSfx('laser-warn', { volumeScale: 0.6 })).toBe(false);
    expect(backend.playedSfx).toEqual([{ id: 'laser-warn', options: { volumeScale: 0.6 } }]);

    // 时长结束后槽位恢复
    now += 200;
    expect(audio.playSfx('laser-warn', { volumeScale: 0.5 })).toBe(true);
    expect(backend.playedSfx).toHaveLength(2);

    // 静音或切后台时静默拦截
    now += 200;
    audio.updateSettings({ muted: true });
    expect(audio.playSfx('laser-warn')).toBe(false);

    audio.updateSettings({ muted: false });
    audio.setBackgroundPaused(true);
    expect(audio.playSfx('laser-warn')).toBe(false);

    audio.dispose();
  });

  it('synthesizes laser-warn cue cleanly in WebAudioBackend without throwing', () => {
    const startedOscillators: Array<{ type: OscillatorType }> = [];
    class StubAudioContext {
      public state: AudioContextState = 'running';
      public currentTime = 1.0;
      public destination = {};
      public createGain() {
        return {
          gain: {
            setValueAtTime: () => {},
            setTargetAtTime: () => {},
            linearRampToValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {},
            cancelScheduledValues: () => {},
          },
          connect: () => {},
        };
      }
      public createOscillator() {
        const osc = {
          type: 'sine' as OscillatorType,
          frequency: {
            setValueAtTime: () => {},
            setTargetAtTime: () => {},
            exponentialRampToValueAtTime: () => {},
          },
          connect: () => {},
          start: () => {
            startedOscillators.push({ type: osc.type });
          },
          stop: () => {},
        };
        return osc;
      }
      public createBiquadFilter() {
        return {
          type: 'lowpass' as BiquadFilterType,
          frequency: {
            setValueAtTime: () => {},
            setTargetAtTime: () => {},
          },
          connect: () => {},
        };
      }
      public resume() {
        return Promise.resolve();
      }
      public suspend() {
        return Promise.resolve();
      }
      public close() {
        return Promise.resolve();
      }
    }

    const originalCtor = window.AudioContext;
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: StubAudioContext,
    });
    try {
      const backend = new WebAudioBackend();
      expect(backend.unlock()).toBe(true);
      startedOscillators.length = 0; // 忽略初始化时的滚动共鸣振荡器
      const durationMs = backend.playSynthSfx('laser-warn', { volumeScale: 0.7 });
      expect(durationMs).toBe(130);
      expect(startedOscillators.map((o) => o.type)).toEqual(['triangle', 'sine']);
      backend.dispose();
    } finally {
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        writable: true,
        value: originalCtor,
      });
    }
  });
});
