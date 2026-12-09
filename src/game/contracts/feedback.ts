import type { Locale } from './types';

export const MUSIC_THEME_IDS = ['orbit', 'hyperway', 'crystal', 'zerog'] as const;
export type MusicThemeId = (typeof MUSIC_THEME_IDS)[number];

export type SoundEffectId =
  | 'coin'
  | 'jump'
  | 'land'
  | 'collision'
  | 'fail'
  | 'respawn'
  | 'checkpoint'
  | 'portal'
  | 'laser-warn'
  | 'boost'
  | 'jump-pad'
  | 'bumper'
  | 'collapse-warn'
  | 'rail-graze'
  | 'dash'
  | 'pickup-magnet'
  | 'pickup-shield'
  | 'shield-break'
  | 'button'
  | 'combo-1'
  | 'combo-2'
  | 'combo-3'
  | 'combo-4'
  | 'combo-5'
  | 'record'
  | 'complete';

export type AudioChannel = 'music' | 'sfx' | 'voice';

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  muted: boolean;
  voiceEnabled: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: Readonly<AudioSettings> = {
  masterVolume: 0.8,
  musicVolume: 0.45,
  sfxVolume: 0.85,
  voiceVolume: 0.8,
  muted: false,
  voiceEnabled: true,
};

export interface FeedbackSettings {
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  locale: Locale;
}

export const DEFAULT_FEEDBACK_SETTINGS: Readonly<FeedbackSettings> = {
  screenShakeEnabled: true,
  hapticsEnabled: false,
  locale: 'zh-CN',
};

export type EmotionCategory =
  | 'welcome'
  | 'combo'
  | 'retry'
  | 'progress'
  | 'record'
  | 'complete';

export type RobotMood =
  | 'happy'
  | 'excited'
  | 'wink'
  | 'surprised'
  | 'encouraging'
  | 'sleepy';

/** 情绪调度优先级：通关/失败(4) > 破纪录(3) > 连击(2) > 普通提示(1) */
export type EmotionPriority = 1 | 2 | 3 | 4;

export interface EmotionMessageEntry {
  id: string;
  category: EmotionCategory;
  mood: RobotMood;
  comboTier?: 1 | 2 | 3 | 4 | 5;
  retryStreak?: 2 | 4;
  text: Record<Locale, string>;
}

export interface RobotMessage {
  id: string;
  category: EmotionCategory;
  priority: EmotionPriority;
  mood: RobotMood;
  text: string;
  locale: Locale;
  createdAtMs: number;
  expiresAtMs: number;
  voiceCue: boolean;
}

export interface AudioPlayOptions {
  pitchRate?: number;
  volumeScale?: number;
}

export interface AudioDiagnostics {
  unlocked: boolean;
  suspended: boolean;
  muted: boolean;
  voiceEnabled: boolean;
  musicPlaying: boolean;
  duckingActive: boolean;
  activeSfxCount: number;
  totalPlayedCount: number;
  lastSoundId: SoundEffectId | null;
  lastCoinPitchRate: number;
  volumes: {
    master: number;
    music: number;
    sfx: number;
    voice: number;
  };
}

export interface EmotionDiagnostics {
  activeMessage: RobotMessage | null;
  consecutiveFailures: number;
  bestProgress: number;
  totalShownCount: number;
  voiceEnabled: boolean;
  locale: Locale;
}

/**
 * 底层音频输出适配器契约：
 * 生产环境由 WebAudioBackend 实现原创合成音与环境音乐，单测可注入无副作用模拟后端。
 */
export interface AudioBackend {
  unlock(): boolean;
  isUnlocked(): boolean;
  setSuspended(suspended: boolean): void;
  isSuspended(): boolean;
  setChannelGains(gains: { master: number; music: number; sfx: number; voice: number }): void;
  setMusicPlaying(playing: boolean): void;
  setMusicDuckFactor(factor: number): void;
  setMusicTheme?(theme: MusicThemeId): void;
  setMusicIntensity?(intensity: number): void;
  setRollingSpeed?(speedRatio: number, grounded: boolean): void;
  playSynthSfx(id: SoundEffectId, options?: AudioPlayOptions): number;
  playVoiceChirp(mood: RobotMood, durationMs?: number): number;
  dispose(): void;
}
