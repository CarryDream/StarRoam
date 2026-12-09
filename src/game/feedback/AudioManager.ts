import { FEEDBACK_CONFIG } from '@/content/feedback';
import {
  DEFAULT_AUDIO_SETTINGS,
  type AudioBackend,
  type AudioDiagnostics,
  type AudioPlayOptions,
  type AudioSettings,
  type MusicThemeId,
  type RobotMood,
  type SoundEffectId,
} from '@/game/contracts';

export function resolveMusicThemeForLevel(levelId?: string | null): MusicThemeId {
  switch (levelId) {
    case 'orbit-06':
      return 'hyperway';
    case 'orbit-07':
      return 'crystal';
    case 'orbit-08':
      return 'zerog';
    default:
      return 'orbit';
  }
}

export interface AudioManagerOptions {
  backend: AudioBackend;
  nowMs?: () => number;
  initialSettings?: Partial<AudioSettings>;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function resolveConcurrencyBucket(id: SoundEffectId): keyof typeof FEEDBACK_CONFIG.concurrency {
  switch (id) {
    case 'combo-1':
    case 'combo-2':
    case 'combo-3':
    case 'combo-4':
    case 'combo-5':
      return 'combo';
    default:
      return id;
  }
}

/**
 * 音频总控管理器（P6）：
 * - 管理 master / music / sfx / voice 四路音量、全局静音与独立语音开关
 * - 首次用户交互自动解锁 AudioContext；切后台自动暂停并不持续播放
 * - 金币音高随连击平滑递升并封顶；同类音效限制并发防炸耳；机器人语音播放时自动压低背景音乐
 */
export class AudioManager {
  private readonly backend: AudioBackend;
  private readonly nowMs: () => number;
  private readonly activeSlots = new Map<string, number[]>();

  private settings: AudioSettings;
  private backgroundPaused = false;
  private gameplayActive = false;
  private musicTheme: MusicThemeId = 'orbit';
  private musicIntensity = 0;
  private duckUntilMs = 0;
  private voiceBusyUntilMs = 0;
  private duckRestoreTimer: ReturnType<typeof setTimeout> | null = null;
  private totalPlayedCount = 0;
  private lastSoundId: SoundEffectId | null = null;
  private lastCoinPitchRate = FEEDBACK_CONFIG.coinPitch.baseRate;
  private unlockCleanups: Array<() => void> = [];
  private disposed = false;

  public constructor(options: AudioManagerOptions) {
    this.backend = options.backend;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.settings = {
      ...DEFAULT_AUDIO_SETTINGS,
      ...options.initialSettings,
    };
    this.syncChannelGains();
  }

  public attachUserUnlockListeners(): void {
    if (this.disposed || this.backend.isUnlocked() || this.unlockCleanups.length > 0) {
      return;
    }
    if (typeof window === 'undefined') {
      return;
    }

    const handleFirstGesture = () => {
      this.unlock();
    };

    const events: ReadonlyArray<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    for (const evt of events) {
      window.addEventListener(evt, handleFirstGesture, { capture: true, passive: true });
      this.unlockCleanups.push(() =>
        window.removeEventListener(evt, handleFirstGesture, { capture: true }),
      );
    }
  }

  public detachUserUnlockListeners(): void {
    for (const cleanup of this.unlockCleanups) {
      cleanup();
    }
    this.unlockCleanups = [];
  }

  public unlock(): boolean {
    if (this.disposed) {
      return false;
    }
    const ok = this.backend.unlock();
    if (ok) {
      this.detachUserUnlockListeners();
      this.syncChannelGains();
      this.backend.setMusicTheme?.(this.musicTheme);
      this.backend.setMusicIntensity?.(this.musicIntensity);
      this.syncMusicState();
    }
    return ok;
  }

  public isUnlocked(): boolean {
    return this.backend.isUnlocked();
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public updateSettings(partial: Partial<AudioSettings>): void {
    if (this.disposed) {
      return;
    }
    this.settings = {
      masterVolume:
        partial.masterVolume !== undefined
          ? clampUnit(partial.masterVolume)
          : this.settings.masterVolume,
      musicVolume:
        partial.musicVolume !== undefined
          ? clampUnit(partial.musicVolume)
          : this.settings.musicVolume,
      sfxVolume:
        partial.sfxVolume !== undefined ? clampUnit(partial.sfxVolume) : this.settings.sfxVolume,
      voiceVolume:
        partial.voiceVolume !== undefined
          ? clampUnit(partial.voiceVolume)
          : this.settings.voiceVolume,
      muted: partial.muted !== undefined ? partial.muted : this.settings.muted,
      voiceEnabled:
        partial.voiceEnabled !== undefined ? partial.voiceEnabled : this.settings.voiceEnabled,
    };
    this.syncChannelGains();
    if (this.settings.muted) {
      this.backend.setRollingSpeed?.(0, false);
    }
    this.syncMusicState();
  }

  public setBackgroundPaused(hidden: boolean): void {
    if (this.disposed) {
      return;
    }
    this.backgroundPaused = hidden;
    this.backend.setSuspended(hidden);
    if (hidden) {
      this.backend.setRollingSpeed?.(0, false);
    }
    this.syncMusicState();
  }

  public setGameplayActive(active: boolean): void {
    if (this.disposed) {
      return;
    }
    this.gameplayActive = active;
    if (!active) {
      this.backend.setRollingSpeed?.(0, false);
    }
    this.syncMusicState();
  }

  public setMusicTheme(theme: MusicThemeId): void {
    if (this.disposed) {
      return;
    }
    this.musicTheme = theme;
    this.backend.setMusicTheme?.(theme);
  }

  public getMusicTheme(): MusicThemeId {
    return this.musicTheme;
  }

  public setMusicIntensity(intensity: number): void {
    if (this.disposed) {
      return;
    }
    const clamped = clampUnit(intensity);
    if (Math.abs(clamped - this.musicIntensity) < 1e-4) {
      return;
    }
    this.musicIntensity = clamped;
    this.backend.setMusicIntensity?.(clamped);
  }

  public getMusicIntensity(): number {
    return this.musicIntensity;
  }

  public setRollingState(horizontalSpeed: number, grounded: boolean): void {
    if (
      this.disposed ||
      !this.backend.isUnlocked() ||
      this.backgroundPaused ||
      !this.gameplayActive ||
      this.settings.muted
    ) {
      this.backend.setRollingSpeed?.(0, false);
      return;
    }
    const ratio = Math.max(0, Math.min(1, horizontalSpeed / 7));
    this.backend.setRollingSpeed?.(ratio, grounded);
  }

  public computeCoinPitchRate(comboCount: number): number {
    const { baseRate, stepPerCombo, maxRate } = FEEDBACK_CONFIG.coinPitch;
    const steps = Math.max(0, comboCount - 1);
    return Number(Math.min(maxRate, baseRate + steps * stepPerCombo).toFixed(4));
  }

  public playCoin(comboCount: number): boolean {
    const pitchRate = this.computeCoinPitchRate(comboCount);
    this.lastCoinPitchRate = pitchRate;
    return this.playSfx('coin', { pitchRate });
  }

  public playComboTier(tier: 1 | 2 | 3 | 4 | 5): boolean {
    return this.playSfx(`combo-${tier}`);
  }

  public playSfx(id: SoundEffectId, options?: AudioPlayOptions): boolean {
    if (this.disposed || this.backgroundPaused || !this.backend.isUnlocked()) {
      return false;
    }
    if (this.settings.muted || this.settings.masterVolume <= 0.001 || this.settings.sfxVolume <= 0.001) {
      return false;
    }

    const now = this.nowMs();
    const bucket = resolveConcurrencyBucket(id);
    const limit = FEEDBACK_CONFIG.concurrency[bucket] ?? 2;
    const active = this.pruneBucket(bucket, now);
    if (active.length >= limit) {
      return false;
    }

    const durationMs = this.backend.playSynthSfx(id, options);
    if (durationMs <= 0) {
      return false;
    }

    active.push(now + durationMs);
    this.activeSlots.set(bucket, active);
    this.totalPlayedCount += 1;
    this.lastSoundId = id;
    return true;
  }

  /**
   * 播放机器人轻量语音提示音：
   * - 遵守静音、voiceEnabled 与后台暂停
   * - 严格单并发不重叠，并自动触发背景音乐压低与恢复
   */
  public playVoiceCue(mood: RobotMood): boolean {
    if (this.disposed || this.backgroundPaused || !this.backend.isUnlocked()) {
      return false;
    }
    if (
      this.settings.muted ||
      !this.settings.voiceEnabled ||
      this.settings.masterVolume <= 0.001 ||
      this.settings.voiceVolume <= 0.001
    ) {
      return false;
    }

    const now = this.nowMs();
    if (now < this.voiceBusyUntilMs) {
      return false;
    }

    const durationMs = this.backend.playVoiceChirp(mood);
    if (durationMs <= 0) {
      return false;
    }

    const holdMs = Math.max(durationMs, FEEDBACK_CONFIG.ducking.holdMs);
    this.voiceBusyUntilMs = now + durationMs;
    this.duckUntilMs = now + holdMs;
    this.backend.setMusicDuckFactor(FEEDBACK_CONFIG.ducking.musicFactor);
    this.scheduleDuckRestore(holdMs);
    this.totalPlayedCount += 1;
    return true;
  }

  public tick(): void {
    if (this.disposed) {
      return;
    }
    const now = this.nowMs();
    if (this.duckUntilMs > 0 && now >= this.duckUntilMs) {
      this.duckUntilMs = 0;
      this.clearDuckRestoreTimer();
      this.backend.setMusicDuckFactor(1.0);
    }
  }

  public getDiagnostics(): AudioDiagnostics {
    const now = this.nowMs();
    let activeSfxCount = 0;
    for (const key of this.activeSlots.keys()) {
      activeSfxCount += this.pruneBucket(key, now).length;
    }
    const duckingActive = this.duckUntilMs > 0 && now < this.duckUntilMs;
    const musicPlaying =
      !this.disposed &&
      this.backend.isUnlocked() &&
      !this.backgroundPaused &&
      this.gameplayActive &&
      !this.settings.muted &&
      this.settings.masterVolume > 0.001 &&
      this.settings.musicVolume > 0.001;

    return {
      unlocked: this.backend.isUnlocked(),
      suspended: this.backend.isSuspended(),
      muted: this.settings.muted,
      voiceEnabled: this.settings.voiceEnabled,
      musicPlaying,
      duckingActive,
      activeSfxCount,
      totalPlayedCount: this.totalPlayedCount,
      lastSoundId: this.lastSoundId,
      lastCoinPitchRate: this.lastCoinPitchRate,
      volumes: {
        master: this.settings.masterVolume,
        music: this.settings.musicVolume,
        sfx: this.settings.sfxVolume,
        voice: this.settings.voiceVolume,
      },
    };
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.detachUserUnlockListeners();
    this.clearDuckRestoreTimer();
    this.activeSlots.clear();
    this.backend.setMusicPlaying(false);
    this.backend.dispose();
  }

  private pruneBucket(bucket: string, now: number): number[] {
    const list = this.activeSlots.get(bucket);
    if (!list || list.length === 0) {
      return [];
    }
    const remaining = list.filter((endMs) => endMs > now);
    this.activeSlots.set(bucket, remaining);
    return remaining;
  }

  private syncChannelGains(): void {
    const effectiveMaster = this.settings.muted ? 0 : this.settings.masterVolume;
    this.backend.setChannelGains({
      master: effectiveMaster,
      music: this.settings.musicVolume,
      sfx: this.settings.sfxVolume,
      voice: this.settings.voiceEnabled ? this.settings.voiceVolume : 0,
    });
  }

  private syncMusicState(): void {
    const shouldPlay =
      !this.disposed &&
      this.backend.isUnlocked() &&
      !this.backgroundPaused &&
      this.gameplayActive &&
      !this.settings.muted &&
      this.settings.masterVolume > 0.001 &&
      this.settings.musicVolume > 0.001;
    this.backend.setMusicPlaying(shouldPlay);
  }

  private scheduleDuckRestore(delayMs: number): void {
    this.clearDuckRestoreTimer();
    this.duckRestoreTimer = setTimeout(() => {
      this.duckRestoreTimer = null;
      if (!this.disposed && this.nowMs() >= this.duckUntilMs) {
        this.duckUntilMs = 0;
        this.backend.setMusicDuckFactor(1.0);
      }
    }, delayMs + 20);
  }

  private clearDuckRestoreTimer(): void {
    if (this.duckRestoreTimer !== null) {
      clearTimeout(this.duckRestoreTimer);
      this.duckRestoreTimer = null;
    }
  }
}
