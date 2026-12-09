import type { AudioSettings } from './feedback';
import type { LevelConfig, LevelRecordSummary } from './level';
import type { CameraPresetId } from './physics';
import type { RespawnMode } from './scoring';
import type { Locale, QualityPreset, Vec3 } from './types';

export const SAVE_STORAGE_KEY = 'starroam.save' as const;
export const SAVE_SCHEMA_VERSION = 2 as const;
export const MAX_CUSTOM_LEVELS = 12;

export type TouchLayoutMode = 'right-jump' | 'left-jump';

export const DEFAULT_TOUCH_LAYOUT: TouchLayoutMode = 'right-jump';
export const DEFAULT_TOUCH_SENSITIVITY = 1.0;
export const MIN_TOUCH_SENSITIVITY = 0.6;
export const MAX_TOUCH_SENSITIVITY = 1.6;
export const DEFAULT_GUARDRAIL_ASSIST = false;
export const MAX_GHOST_SAMPLES = 2400;

export interface LevelGhostRecord {
  timeMs: number;
  sampleIntervalMs: number;
  samples: Vec3[];
  checkpointSplits: Record<string, number>;
}

export type AchievementId =
  | 'first-clear'
  | 'coin-collector'
  | 'all-coins-stage'
  | 'zero-death-clear'
  | 'speed-runner'
  | 'combo-master-5'
  | 'combo-legend-10'
  | 'portal-voyager'
  | 'star-hunter-9'
  | 'campaign-conqueror';

export interface AchievementDefinition {
  readonly id: AchievementId;
  readonly title: string;
  readonly description: string;
  readonly category: 'milestone' | 'collection' | 'skill' | 'campaign';
  readonly icon: string;
}

export interface AchievementUnlockRecord {
  id: AchievementId;
  unlockedAt: number;
}

export interface SkinUnlockRule {
  readonly skinId: string;
  readonly label: string;
  readonly defaultUnlocked: boolean;
  readonly requirementText: string;
}

export interface PersistedSettings {
  audio: AudioSettings;
  qualityPreset: QualityPreset;
  reducedMotion: boolean;
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  locale: Locale;
  respawnMode: RespawnMode;
  touchLayout?: TouchLayoutMode;
  touchSensitivity?: number;
  guardrailAssist?: boolean;
  cameraPreset?: CameraPresetId;
}

export type SavedSettings = PersistedSettings;

export interface GrowthStatsSnapshot {
  totalCoinsCollected: number;
  totalClears: number;
  highestCombo: number;
  portalsUsed: number;
  zeroDeathClears: number;
}

export interface EndlessBestRecord {
  bestDistanceM: number;
  bestScore: number;
  dailyDateKey: string | null;
  dailyBestDistanceM: number;
  dailyBestScore: number;
  runsPlayed: number;
}

export const DEFAULT_ENDLESS_RECORD: Readonly<EndlessBestRecord> = {
  bestDistanceM: 0,
  bestScore: 0,
  dailyDateKey: null,
  dailyBestDistanceM: 0,
  dailyBestScore: 0,
  runsPlayed: 0,
};

export interface CustomLevelEntry {
  id: string;
  name: string;
  updatedAt: number;
  config: LevelConfig;
}

export const ENDLESS_THEME_CHOICES = ['orbit', 'hyperway', 'crystal', 'zerog'] as const;
export type EndlessThemeChoice = (typeof ENDLESS_THEME_CHOICES)[number];

export interface EndlessGenerateOptions {
  seed: string | number;
  mode: 'daily' | 'free';
  theme?: EndlessThemeChoice;
  sectorCount?: number;
}

export interface EndlessGeneratedCourse {
  level: LevelConfig;
  seedLabel: string;
  estimatedLengthM: number;
  theme: EndlessThemeChoice;
}

export const WORKSHOP_BLOCK_TYPES = [
  'box',
  'ramp',
  'moving',
  'collapsing',
  'coin',
  'spinner',
  'laser',
  'bumper',
  'boost',
  'jump',
  'checkpoint',
  'magnet',
  'shield',
  'goal',
] as const;

export type WorkshopBlockType = (typeof WORKSHOP_BLOCK_TYPES)[number];

export interface WorkshopValidationResult {
  valid: boolean;
  errors: string[];
  config: LevelConfig | null;
}

export interface SaveDataV2 {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  updatedAt: number;
  levelRecords: Record<string, LevelRecordSummary>;
  settings: PersistedSettings;
  selectedSkinId: string;
  unlockedSkinIds: string[];
  achievements: Record<string, AchievementUnlockRecord>;
  stats: GrowthStatsSnapshot;
  ghosts?: Record<string, LevelGhostRecord>;
  endlessRecord?: EndlessBestRecord;
  customLevels?: CustomLevelEntry[];
}

export type SaveLoadStatus = 'ok' | 'empty' | 'migrated' | 'corrupted-reset' | 'unavailable';

export interface SaveLoadResult {
  status: SaveLoadStatus;
  data: SaveDataV2;
  notice: string | null;
  migratedFromVersion?: number;
}

export type SaveWriteStatus = 'ok' | 'quota-exceeded' | 'unavailable';

export interface SaveWriteResult {
  status: SaveWriteStatus;
  notice: string | null;
}

/**
 * 可替换存储适配器契约（P8 LocalStorage -> 未来可无痛替换为 IndexedDB 或服务端）
 */
export interface StorageAdapter {
  readonly name: string;
  getItem(key: string): string | null;
  setItem(key: string, value: string): SaveWriteResult;
  removeItem(key: string): void;
}

export const STARTER_UNLOCKED_SKIN_IDS: readonly string[] = [
  'classic-blue',
  'nebula-violet',
] as const;

export const SKIN_UNLOCK_RULES: readonly SkinUnlockRule[] = [
  {
    skinId: 'classic-blue',
    label: '经典蓝',
    defaultUnlocked: true,
    requirementText: '默认解锁',
  },
  {
    skinId: 'nebula-violet',
    label: '星云紫',
    defaultUnlocked: true,
    requirementText: '默认解锁',
  },
  {
    skinId: 'energy-gold',
    label: '能量金',
    defaultUnlocked: false,
    requirementText: '通关第 1 关「星际起点」解锁',
  },
  {
    skinId: 'aurora-green',
    label: '极光绿',
    defaultUnlocked: false,
    requirementText: '累计获得 6 颗星解锁',
  },
  {
    skinId: 'flame-red',
    label: '火焰红',
    defaultUnlocked: false,
    requirementText: '单局达成 5 连击解锁',
  },
  {
    skinId: 'ice-white',
    label: '冰晶白',
    defaultUnlocked: false,
    requirementText: '通关全部 8 关解锁',
  },
] as const;

export const ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] = [
  {
    id: 'first-clear',
    title: '初入星海',
    description: '首次通关任意星际关卡',
    category: 'milestone',
    icon: '🚀',
  },
  {
    id: 'coin-collector',
    title: '星币猎手',
    description: '累计收集满 30 枚星际金币',
    category: 'collection',
    icon: '🪙',
  },
  {
    id: 'all-coins-stage',
    title: '颗粒归仓',
    description: '在任意关卡中实现 100% 全金币收集通关',
    category: 'collection',
    icon: '✨',
  },
  {
    id: 'zero-death-clear',
    title: '零失误航行',
    description: '以 0 死亡通关任意关卡',
    category: 'skill',
    icon: '🛡️',
  },
  {
    id: 'speed-runner',
    title: '光速巡航',
    description: '在目标时间内 0 死亡通关并达成 3 星评价',
    category: 'skill',
    icon: '⚡',
  },
  {
    id: 'combo-master-5',
    title: '节奏大师',
    description: '单局达成 5 连击以上',
    category: 'skill',
    icon: '🔥',
  },
  {
    id: 'combo-legend-10',
    title: '势不可挡',
    description: '单局达成 10 连击以上',
    category: 'skill',
    icon: '💫',
  },
  {
    id: 'portal-voyager',
    title: '星门旅者',
    description: '成功穿越一次星际跃迁传送门',
    category: 'milestone',
    icon: '🌀',
  },
  {
    id: 'star-hunter-9',
    title: '星辰收集者',
    description: '在星际航图中累计获得 9 颗星',
    category: 'campaign',
    icon: '⭐',
  },
  {
    id: 'campaign-conqueror',
    title: '银河征服者',
    description: '通关全部 8 座星际关卡',
    category: 'campaign',
    icon: '👑',
  },
] as const;
