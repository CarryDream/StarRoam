import { z } from 'zod';
import {
  ACHIEVEMENT_DEFINITIONS,
  BALL_SKIN_PRESETS,
  CAMERA_PRESET_IDS,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_ENDLESS_RECORD,
  DEFAULT_FEEDBACK_SETTINGS,
  DEFAULT_TOUCH_SENSITIVITY,
  LevelConfigSchema,
  MAX_CUSTOM_LEVELS,
  MAX_GHOST_SAMPLES,
  MAX_TOUCH_SENSITIVITY,
  MIN_TOUCH_SENSITIVITY,
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  STARTER_UNLOCKED_SKIN_IDS,
  type AchievementId,
  type AchievementUnlockRecord,
  type CustomLevelEntry,
  type EndlessBestRecord,
  type GrowthStatsSnapshot,
  type LevelCatalogItem,
  type LevelGhostRecord,
  type LevelRecordSummary,
  type PersistedSettings,
  type SaveDataV2,
  type SaveLoadResult,
  type SaveWriteResult,
  type StorageAdapter,
  type Vec3,
} from '@/game/contracts';

export const SAVE_NOTICES = {
  migrated: '已将旧版存档自动迁移至最新版本。',
  corruptedReset: '检测到本地存档已损坏，已自动恢复默认存档。',
  quotaExceeded: '浏览器本地存储空间已满，当前进度暂存于本次会话中。',
  unavailable: '当前浏览器禁止本地存储，进度暂存于本次会话中。',
} as const;

export interface SaveManagerOptions {
  storage: StorageAdapter;
  catalog: readonly LevelCatalogItem[];
  nowMs?: () => number;
  storageKey?: string;
}

interface AvailabilityAwareStorage extends StorageAdapter {
  isAvailable(): boolean;
}

const DEFAULT_SKIN_ID = STARTER_UNLOCKED_SKIN_IDS[0] ?? 'classic-blue';
const VALID_SKIN_ID_SET = new Set<string>(BALL_SKIN_PRESETS.map((preset) => preset.id));

const ACHIEVEMENT_ID_TUPLE = [
  'first-clear',
  'coin-collector',
  'all-coins-stage',
  'zero-death-clear',
  'speed-runner',
  'combo-master-5',
  'combo-legend-10',
  'portal-voyager',
  'star-hunter-9',
  'campaign-conqueror',
] as const satisfies readonly AchievementId[];

const VALID_ACHIEVEMENT_ID_SET = new Set<string>(
  ACHIEVEMENT_DEFINITIONS.map((definition) => definition.id),
);

const VolumeSchema = z.number().finite().min(0).max(1);
const NonNegIntSchema = z.number().int().min(0);
const QualityPresetSchema = z.enum(['low', 'medium', 'high']);
const LocaleSchema = z.enum(['zh-CN', 'en-US']);
const RespawnModeSchema = z.enum(['auto', 'prompt']);
const TouchLayoutModeSchema = z.enum(['right-jump', 'left-jump']);
const CameraPresetIdSchema = z.enum(CAMERA_PRESET_IDS);
const TouchSensitivitySchema = z
  .number()
  .finite()
  .min(MIN_TOUCH_SENSITIVITY)
  .max(MAX_TOUCH_SENSITIVITY);
const Vec3Schema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const LevelGhostRecordSchema = z.object({
  timeMs: z.number().finite().min(0),
  sampleIntervalMs: z.number().finite().positive().optional().default(150),
  samples: z.array(Vec3Schema).max(MAX_GHOST_SAMPLES),
  checkpointSplits: z.record(z.string(), z.number().finite().min(0)).optional().default({}),
});
const AchievementIdSchema = z.enum(ACHIEVEMENT_ID_TUPLE);

const AudioSettingsV2Schema = z.object({
  masterVolume: VolumeSchema,
  musicVolume: VolumeSchema,
  sfxVolume: VolumeSchema,
  voiceVolume: VolumeSchema,
  muted: z.boolean(),
  voiceEnabled: z.boolean(),
});

const PersistedSettingsV2Schema = z.object({
  audio: AudioSettingsV2Schema,
  qualityPreset: QualityPresetSchema,
  reducedMotion: z.boolean(),
  screenShakeEnabled: z.boolean(),
  hapticsEnabled: z.boolean(),
  locale: LocaleSchema,
  respawnMode: RespawnModeSchema,
  touchLayout: TouchLayoutModeSchema.optional(),
  touchSensitivity: TouchSensitivitySchema.optional(),
  guardrailAssist: z.boolean().optional(),
  cameraPreset: CameraPresetIdSchema.optional(),
});

const LevelRecordSummaryV2Schema = z.object({
  unlocked: z.boolean(),
  completed: z.boolean(),
  bestStars: z.number().int().min(0).max(3),
  bestScore: z.number().finite().min(0),
  bestTimeMs: z.number().finite().min(0).nullable(),
});

const AchievementUnlockRecordSchema = z.object({
  id: AchievementIdSchema,
  unlockedAt: z.number().finite().min(0),
});

const GrowthStatsV2Schema = z.object({
  totalCoinsCollected: NonNegIntSchema,
  totalClears: NonNegIntSchema,
  highestCombo: NonNegIntSchema,
  portalsUsed: NonNegIntSchema,
  zeroDeathClears: NonNegIntSchema,
});

const EndlessBestRecordSchema = z.object({
  bestDistanceM: z.number().finite().min(0),
  bestScore: z.number().finite().min(0),
  dailyDateKey: z.string().trim().min(1).max(32).nullable(),
  dailyBestDistanceM: z.number().finite().min(0),
  dailyBestScore: z.number().finite().min(0),
  runsPlayed: NonNegIntSchema,
});

const CustomLevelEntrySchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(64),
  updatedAt: z.number().finite().min(0),
  config: LevelConfigSchema,
});

export const SaveDataV2Schema = z.object({
  schemaVersion: z.literal(SAVE_SCHEMA_VERSION),
  updatedAt: z.number().finite().min(0),
  levelRecords: z.record(z.string(), LevelRecordSummaryV2Schema),
  settings: PersistedSettingsV2Schema,
  selectedSkinId: z.string().min(1),
  unlockedSkinIds: z.array(z.string().min(1)),
  achievements: z.record(z.string(), AchievementUnlockRecordSchema),
  stats: GrowthStatsV2Schema,
  ghosts: z.record(z.string(), LevelGhostRecordSchema).optional(),
  endlessRecord: EndlessBestRecordSchema.optional(),
  customLevels: z.array(CustomLevelEntrySchema).optional(),
});

const AudioSettingsV1Schema = z.object({
  masterVolume: VolumeSchema.optional(),
  musicVolume: VolumeSchema.optional(),
  sfxVolume: VolumeSchema.optional(),
  voiceVolume: VolumeSchema.optional(),
  muted: z.boolean().optional(),
  voiceEnabled: z.boolean().optional(),
});

const PersistedSettingsV1Schema = z.object({
  audio: AudioSettingsV1Schema.optional(),
  qualityPreset: QualityPresetSchema.optional(),
  reducedMotion: z.boolean().optional(),
  screenShakeEnabled: z.boolean().optional(),
  hapticsEnabled: z.boolean().optional(),
  locale: LocaleSchema.optional(),
  respawnMode: RespawnModeSchema.optional(),
  touchLayout: TouchLayoutModeSchema.optional(),
  touchSensitivity: TouchSensitivitySchema.optional(),
  guardrailAssist: z.boolean().optional(),
  cameraPreset: CameraPresetIdSchema.optional(),
});

const LevelRecordSummaryV1Schema = z.object({
  unlocked: z.boolean().optional(),
  completed: z.boolean().optional(),
  bestStars: z.number().int().min(0).max(3).optional(),
  bestScore: z.number().finite().min(0).optional(),
  bestTimeMs: z.number().finite().min(0).nullable().optional(),
});

const GrowthStatsV1Schema = z.object({
  totalCoinsCollected: NonNegIntSchema.optional(),
  totalClears: NonNegIntSchema.optional(),
  highestCombo: NonNegIntSchema.optional(),
  portalsUsed: NonNegIntSchema.optional(),
  zeroDeathClears: NonNegIntSchema.optional(),
});

export const SaveDataV1Schema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.number().finite().min(0).optional(),
  levelRecords: z.record(z.string(), LevelRecordSummaryV1Schema).optional(),
  settings: PersistedSettingsV1Schema.optional(),
  selectedSkinId: z.string().min(1).optional(),
  unlockedSkinIds: z.array(z.string().min(1)).optional(),
  achievements: z.record(z.string(), AchievementUnlockRecordSchema).optional(),
  stats: GrowthStatsV1Schema.optional(),
});

type SaveDataV1 = z.infer<typeof SaveDataV1Schema>;

function isAvailabilityAware(storage: StorageAdapter): storage is AvailabilityAwareStorage {
  return (
    'isAvailable' in storage &&
    typeof (storage as Partial<AvailabilityAwareStorage>).isAvailable === 'function'
  );
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as { name?: unknown; code?: unknown };
  return (
    candidate.name === 'QuotaExceededError' ||
    candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    candidate.code === 22 ||
    candidate.code === 1014
  );
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function normalizeTimestamp(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.round(value);
}

export function clampTouchSensitivity(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_TOUCH_SENSITIVITY;
  }
  const clamped = Math.max(MIN_TOUCH_SENSITIVITY, Math.min(MAX_TOUCH_SENSITIVITY, value));
  return Math.round(clamped * 100) / 100;
}

function normalizeNonNegativeDistance(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.round(value * 10) / 10;
}

function normalizeNonNegativeScore(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.round(value);
}

export function normalizeEndlessRecord(
  record?: Partial<EndlessBestRecord> | null,
): EndlessBestRecord {
  if (!record) {
    return { ...DEFAULT_ENDLESS_RECORD };
  }
  const trimmedKey =
    typeof record.dailyDateKey === 'string' && record.dailyDateKey.trim().length > 0
      ? record.dailyDateKey.trim().slice(0, 32)
      : null;
  const dailyBestDistanceM = trimmedKey
    ? normalizeNonNegativeDistance(record.dailyBestDistanceM)
    : 0;
  const dailyBestScore = trimmedKey ? normalizeNonNegativeScore(record.dailyBestScore) : 0;

  return {
    bestDistanceM: Math.max(
      normalizeNonNegativeDistance(record.bestDistanceM),
      dailyBestDistanceM,
    ),
    bestScore: Math.max(normalizeNonNegativeScore(record.bestScore), dailyBestScore),
    dailyDateKey: trimmedKey,
    dailyBestDistanceM,
    dailyBestScore,
    runsPlayed:
      typeof record.runsPlayed === 'number' && Number.isFinite(record.runsPlayed)
        ? Math.max(0, Math.floor(record.runsPlayed))
        : 0,
  };
}

export function normalizeCustomLevelEntries(
  entries?: readonly CustomLevelEntry[] | null,
): CustomLevelEntry[] {
  if (!entries || entries.length === 0) {
    return [];
  }

  const deduped = new Map<string, CustomLevelEntry>();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const id = typeof entry.id === 'string' ? entry.id.trim().slice(0, 64) : '';
    if (!id) {
      continue;
    }
    const parsedConfig = LevelConfigSchema.safeParse(entry.config);
    if (!parsedConfig.success) {
      continue;
    }
    const rawName = typeof entry.name === 'string' ? entry.name.trim() : '';
    const name = (rawName || parsedConfig.data.name || id).slice(0, 64);
    const updatedAt = normalizeTimestamp(entry.updatedAt);
    const normalized: CustomLevelEntry = {
      id,
      name,
      updatedAt,
      config: parsedConfig.data,
    };

    const existing = deduped.get(id);
    if (!existing || normalized.updatedAt >= existing.updatedAt) {
      deduped.set(id, normalized);
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_CUSTOM_LEVELS);
}

export function normalizeGhostRecord(record: LevelGhostRecord): LevelGhostRecord {
  const safeSamples: Vec3[] = [];
  const limit = Math.min(record.samples.length, MAX_GHOST_SAMPLES);
  for (let i = 0; i < limit; i += 1) {
    const sample = record.samples[i];
    if (
      sample &&
      Number.isFinite(sample[0]) &&
      Number.isFinite(sample[1]) &&
      Number.isFinite(sample[2])
    ) {
      safeSamples.push([
        Math.round(sample[0] * 1000) / 1000,
        Math.round(sample[1] * 1000) / 1000,
        Math.round(sample[2] * 1000) / 1000,
      ]);
    }
  }

  const safeSplits: Record<string, number> = {};
  if (record.checkpointSplits) {
    for (const [checkpointId, splitMs] of Object.entries(record.checkpointSplits)) {
      if (checkpointId && Number.isFinite(splitMs) && splitMs >= 0) {
        safeSplits[checkpointId] = Math.round(splitMs);
      }
    }
  }

  return {
    timeMs: Number.isFinite(record.timeMs) && record.timeMs >= 0 ? Math.round(record.timeMs) : 0,
    sampleIntervalMs:
      Number.isFinite(record.sampleIntervalMs) && record.sampleIntervalMs > 0
        ? Math.round(record.sampleIntervalMs)
        : 150,
    samples: safeSamples,
    checkpointSplits: safeSplits,
  };
}

function createInitialCatalogRecords(
  catalog: readonly LevelCatalogItem[],
): Record<string, LevelRecordSummary> {
  const records: Record<string, LevelRecordSummary> = {};
  const sorted = [...catalog].sort((a, b) => a.order - b.order);
  sorted.forEach((item, index) => {
    records[item.id] = {
      unlocked: index === 0,
      completed: false,
      bestStars: 0,
      bestScore: 0,
      bestTimeMs: null,
    };
  });
  return records;
}

function createDefaultSettings(): PersistedSettings {
  return {
    audio: { ...DEFAULT_AUDIO_SETTINGS },
    qualityPreset: 'medium',
    reducedMotion: false,
    screenShakeEnabled: DEFAULT_FEEDBACK_SETTINGS.screenShakeEnabled,
    hapticsEnabled: DEFAULT_FEEDBACK_SETTINGS.hapticsEnabled,
    locale: DEFAULT_FEEDBACK_SETTINGS.locale,
    respawnMode: 'auto',
  };
}

function createDefaultStats(): GrowthStatsSnapshot {
  return {
    totalCoinsCollected: 0,
    totalClears: 0,
    highestCombo: 0,
    portalsUsed: 0,
    zeroDeathClears: 0,
  };
}

/**
 * 构造干净的 V2 默认存档：仅首关解锁，默认两款基础皮肤，清零成就与生涯统计
 */
export function createDefaultSaveData(
  catalog: readonly LevelCatalogItem[],
  nowMs: number = Date.now(),
): SaveDataV2 {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAt: normalizeTimestamp(nowMs),
    levelRecords: createInitialCatalogRecords(catalog),
    settings: createDefaultSettings(),
    selectedSkinId: DEFAULT_SKIN_ID,
    unlockedSkinIds: [...STARTER_UNLOCKED_SKIN_IDS],
    achievements: {},
    stats: createDefaultStats(),
    ghosts: {},
  };
}

/**
 * 完整性归一化：
 * - 确保默认皮肤（classic-blue、nebula-violet）始终处于解锁集合
 * - 已选皮肤若不在解锁集合则回退至 classic-blue
 * - 确保 catalog 中每个关卡均有记录且首关始终 unlocked: true
 */
export function normalizeSaveData(
  data: SaveDataV2,
  catalog: readonly LevelCatalogItem[],
): SaveDataV2 {
  const unlockedSkinSet = new Set<string>(STARTER_UNLOCKED_SKIN_IDS);
  for (const skinId of data.unlockedSkinIds) {
    if (VALID_SKIN_ID_SET.has(skinId)) {
      unlockedSkinSet.add(skinId);
    }
  }
  const unlockedSkinIds = Array.from(unlockedSkinSet);
  const selectedSkinId = unlockedSkinSet.has(data.selectedSkinId)
    ? data.selectedSkinId
    : DEFAULT_SKIN_ID;

  const sortedCatalog = [...catalog].sort((a, b) => a.order - b.order);
  const normalizedRecords: Record<string, LevelRecordSummary> = {};

  for (const [levelId, record] of Object.entries(data.levelRecords)) {
    const completed = Boolean(record.completed);
    normalizedRecords[levelId] = {
      unlocked: Boolean(record.unlocked) || completed,
      completed,
      bestStars: Math.max(0, Math.min(3, Math.floor(record.bestStars))),
      bestScore: Math.max(0, Math.round(record.bestScore)),
      bestTimeMs: record.bestTimeMs === null ? null : Math.max(0, Math.round(record.bestTimeMs)),
    };
  }

  sortedCatalog.forEach((item, index) => {
    const existing = normalizedRecords[item.id];
    if (existing) {
      normalizedRecords[item.id] = {
        ...existing,
        unlocked: index === 0 ? true : existing.unlocked || existing.completed,
      };
    } else {
      normalizedRecords[item.id] = {
        unlocked: index === 0,
        completed: false,
        bestStars: 0,
        bestScore: 0,
        bestTimeMs: null,
      };
    }
  });

  const normalizedAchievements: Record<string, AchievementUnlockRecord> = {};
  for (const record of Object.values(data.achievements)) {
    if (!VALID_ACHIEVEMENT_ID_SET.has(record.id)) {
      continue;
    }
    const existing = normalizedAchievements[record.id];
    const unlockedAt = normalizeTimestamp(record.unlockedAt);
    normalizedAchievements[record.id] = existing
      ? { id: record.id, unlockedAt: Math.min(existing.unlockedAt, unlockedAt) }
      : { id: record.id, unlockedAt };
  }

  const normalizedSettings: PersistedSettings = {
    audio: {
      masterVolume: clampUnit(data.settings.audio.masterVolume),
      musicVolume: clampUnit(data.settings.audio.musicVolume),
      sfxVolume: clampUnit(data.settings.audio.sfxVolume),
      voiceVolume: clampUnit(data.settings.audio.voiceVolume),
      muted: Boolean(data.settings.audio.muted),
      voiceEnabled: Boolean(data.settings.audio.voiceEnabled),
    },
    qualityPreset: data.settings.qualityPreset,
    reducedMotion: Boolean(data.settings.reducedMotion),
    screenShakeEnabled: Boolean(data.settings.screenShakeEnabled),
    hapticsEnabled: Boolean(data.settings.hapticsEnabled),
    locale: data.settings.locale,
    respawnMode: data.settings.respawnMode,
    ...(data.settings.touchLayout === 'right-jump' || data.settings.touchLayout === 'left-jump'
      ? { touchLayout: data.settings.touchLayout }
      : {}),
    ...(data.settings.touchSensitivity !== undefined
      ? { touchSensitivity: clampTouchSensitivity(data.settings.touchSensitivity) }
      : {}),
    ...(data.settings.guardrailAssist !== undefined
      ? { guardrailAssist: Boolean(data.settings.guardrailAssist) }
      : {}),
    ...(data.settings.cameraPreset === 'standard' ||
    data.settings.cameraPreset === 'wide' ||
    data.settings.cameraPreset === 'racer'
      ? { cameraPreset: data.settings.cameraPreset }
      : {}),
  };

  const normalizedStats: GrowthStatsSnapshot = {
    totalCoinsCollected: Math.max(0, Math.floor(data.stats.totalCoinsCollected)),
    totalClears: Math.max(0, Math.floor(data.stats.totalClears)),
    highestCombo: Math.max(0, Math.floor(data.stats.highestCombo)),
    portalsUsed: Math.max(0, Math.floor(data.stats.portalsUsed)),
    zeroDeathClears: Math.max(0, Math.floor(data.stats.zeroDeathClears)),
  };

  const normalizedGhosts: Record<string, LevelGhostRecord> = {};
  if (data.ghosts) {
    for (const [levelId, ghost] of Object.entries(data.ghosts)) {
      if (levelId && ghost) {
        normalizedGhosts[levelId] = normalizeGhostRecord(ghost);
      }
    }
  }

  const normalizedEndlessRecord =
    data.endlessRecord !== undefined ? normalizeEndlessRecord(data.endlessRecord) : undefined;
  const normalizedCustomLevels =
    data.customLevels !== undefined ? normalizeCustomLevelEntries(data.customLevels) : undefined;

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAt: normalizeTimestamp(data.updatedAt),
    levelRecords: normalizedRecords,
    settings: normalizedSettings,
    selectedSkinId,
    unlockedSkinIds,
    achievements: normalizedAchievements,
    stats: normalizedStats,
    ghosts: normalizedGhosts,
    ...(normalizedEndlessRecord !== undefined ? { endlessRecord: normalizedEndlessRecord } : {}),
    ...(normalizedCustomLevels !== undefined ? { customLevels: normalizedCustomLevels } : {}),
  };
}

function migrateV1ToV2(
  v1: SaveDataV1,
  catalog: readonly LevelCatalogItem[],
  nowMs: number,
): SaveDataV2 {
  const defaults = createDefaultSaveData(catalog, nowMs);

  const mergedRecords: Record<string, LevelRecordSummary> = { ...defaults.levelRecords };
  if (v1.levelRecords) {
    for (const [levelId, rec] of Object.entries(v1.levelRecords)) {
      const base = mergedRecords[levelId] ?? {
        unlocked: false,
        completed: false,
        bestStars: 0,
        bestScore: 0,
        bestTimeMs: null,
      };
      const completed = rec.completed ?? base.completed;
      mergedRecords[levelId] = {
        unlocked: (rec.unlocked ?? base.unlocked) || completed,
        completed,
        bestStars: rec.bestStars ?? base.bestStars,
        bestScore: rec.bestScore ?? base.bestScore,
        bestTimeMs: rec.bestTimeMs !== undefined ? rec.bestTimeMs : base.bestTimeMs,
      };
    }
  }

  const completedCount = Object.values(mergedRecords).filter((rec) => rec.completed).length;

  const mergedSettings: PersistedSettings = {
    audio: {
      masterVolume: v1.settings?.audio?.masterVolume ?? defaults.settings.audio.masterVolume,
      musicVolume: v1.settings?.audio?.musicVolume ?? defaults.settings.audio.musicVolume,
      sfxVolume: v1.settings?.audio?.sfxVolume ?? defaults.settings.audio.sfxVolume,
      voiceVolume: v1.settings?.audio?.voiceVolume ?? defaults.settings.audio.voiceVolume,
      muted: v1.settings?.audio?.muted ?? defaults.settings.audio.muted,
      voiceEnabled: v1.settings?.audio?.voiceEnabled ?? defaults.settings.audio.voiceEnabled,
    },
    qualityPreset: v1.settings?.qualityPreset ?? defaults.settings.qualityPreset,
    reducedMotion: v1.settings?.reducedMotion ?? defaults.settings.reducedMotion,
    screenShakeEnabled: v1.settings?.screenShakeEnabled ?? defaults.settings.screenShakeEnabled,
    hapticsEnabled: v1.settings?.hapticsEnabled ?? defaults.settings.hapticsEnabled,
    locale: v1.settings?.locale ?? defaults.settings.locale,
    respawnMode: v1.settings?.respawnMode ?? defaults.settings.respawnMode,
    ...(v1.settings?.touchLayout ? { touchLayout: v1.settings.touchLayout } : {}),
    ...(v1.settings?.touchSensitivity !== undefined
      ? { touchSensitivity: clampTouchSensitivity(v1.settings.touchSensitivity) }
      : {}),
    ...(v1.settings?.guardrailAssist !== undefined
      ? { guardrailAssist: Boolean(v1.settings.guardrailAssist) }
      : {}),
    ...(v1.settings?.cameraPreset ? { cameraPreset: v1.settings.cameraPreset } : {}),
  };

  const mergedStats: GrowthStatsSnapshot = {
    totalCoinsCollected: v1.stats?.totalCoinsCollected ?? defaults.stats.totalCoinsCollected,
    totalClears: v1.stats?.totalClears ?? completedCount,
    highestCombo: v1.stats?.highestCombo ?? defaults.stats.highestCombo,
    portalsUsed: v1.stats?.portalsUsed ?? defaults.stats.portalsUsed,
    zeroDeathClears: v1.stats?.zeroDeathClears ?? defaults.stats.zeroDeathClears,
  };

  const migrated: SaveDataV2 = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAt: normalizeTimestamp(nowMs),
    levelRecords: mergedRecords,
    settings: mergedSettings,
    selectedSkinId: v1.selectedSkinId ?? defaults.selectedSkinId,
    unlockedSkinIds: v1.unlockedSkinIds ?? [...STARTER_UNLOCKED_SKIN_IDS],
    achievements: v1.achievements ?? {},
    stats: mergedStats,
    ghosts: {},
  };

  return normalizeSaveData(migrated, catalog);
}

/**
 * 版本化纯算法存档管理器（零 React / Store / Babylon 依赖）：
 * - 通过注入的 StorageAdapter 完成读写与异常容错
 * - 使用 Zod v4 校验 V2 存档并支持 V1 -> V2 自动迁移与回写
 * - 对损坏 JSON、未知未来版本或非法结构自动恢复干净默认值并给出用户提示
 */
export class SaveManager {
  private readonly storage: StorageAdapter;
  private readonly catalog: readonly LevelCatalogItem[];
  private readonly nowMs: () => number;
  private readonly storageKey: string;

  public constructor(options: SaveManagerOptions);
  public constructor(
    storage: StorageAdapter,
    catalog: readonly LevelCatalogItem[],
    options?: { nowMs?: () => number; storageKey?: string },
  );
  public constructor(
    storageOrOptions: StorageAdapter | SaveManagerOptions,
    catalog?: readonly LevelCatalogItem[],
    extraOptions?: { nowMs?: () => number; storageKey?: string },
  ) {
    if ('storage' in storageOrOptions && 'catalog' in storageOrOptions) {
      this.storage = storageOrOptions.storage;
      this.catalog = storageOrOptions.catalog;
      this.nowMs = storageOrOptions.nowMs ?? (() => Date.now());
      this.storageKey = storageOrOptions.storageKey ?? SAVE_STORAGE_KEY;
    } else {
      this.storage = storageOrOptions;
      this.catalog = catalog ?? [];
      this.nowMs = extraOptions?.nowMs ?? (() => Date.now());
      this.storageKey = extraOptions?.storageKey ?? SAVE_STORAGE_KEY;
    }
  }

  public getStorageKey(): string {
    return this.storageKey;
  }

  public load(): SaveLoadResult {
    const defaults = createDefaultSaveData(this.catalog, this.nowMs());

    let raw: string | null;
    try {
      raw = this.storage.getItem(this.storageKey);
    } catch {
      return {
        status: 'unavailable',
        data: defaults,
        notice: SAVE_NOTICES.unavailable,
      };
    }

    if (raw === null || raw === undefined) {
      if (isAvailabilityAware(this.storage) && !this.storage.isAvailable()) {
        return {
          status: 'unavailable',
          data: defaults,
          notice: SAVE_NOTICES.unavailable,
        };
      }
      return {
        status: 'empty',
        data: defaults,
        notice: null,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return this.recoverCorrupted(defaults);
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return this.recoverCorrupted(defaults);
    }

    const version = (parsed as { schemaVersion?: unknown }).schemaVersion;

    if (version === SAVE_SCHEMA_VERSION) {
      const validated = SaveDataV2Schema.safeParse(parsed);
      if (!validated.success) {
        return this.recoverCorrupted(defaults);
      }
      return {
        status: 'ok',
        data: normalizeSaveData(validated.data, this.catalog),
        notice: null,
      };
    }

    if (version === 1) {
      const validatedV1 = SaveDataV1Schema.safeParse(parsed);
      if (!validatedV1.success) {
        return this.recoverCorrupted(defaults);
      }
      const migrated = migrateV1ToV2(validatedV1.data, this.catalog, this.nowMs());
      this.writeNormalizedSafely(migrated);
      return {
        status: 'migrated',
        data: migrated,
        notice: SAVE_NOTICES.migrated,
        migratedFromVersion: 1,
      };
    }

    return this.recoverCorrupted(defaults);
  }

  public save(data: SaveDataV2): SaveWriteResult {
    const normalized = normalizeSaveData(
      {
        ...data,
        schemaVersion: SAVE_SCHEMA_VERSION,
        updatedAt: this.nowMs(),
      },
      this.catalog,
    );
    return this.writeNormalizedSafely(normalized);
  }

  public reset(): SaveDataV2 {
    const defaults = createDefaultSaveData(this.catalog, this.nowMs());
    try {
      this.storage.removeItem(this.storageKey);
    } catch {
      // 存储不可用时仍安全返回默认存档
    }
    this.writeNormalizedSafely(defaults);
    return defaults;
  }

  private recoverCorrupted(defaults: SaveDataV2): SaveLoadResult {
    this.writeNormalizedSafely(defaults);
    return {
      status: 'corrupted-reset',
      data: defaults,
      notice: SAVE_NOTICES.corruptedReset,
    };
  }

  private writeNormalizedSafely(data: SaveDataV2): SaveWriteResult {
    try {
      return this.storage.setItem(this.storageKey, JSON.stringify(data));
    } catch (error) {
      if (isQuotaError(error)) {
        return {
          status: 'quota-exceeded',
          notice: SAVE_NOTICES.quotaExceeded,
        };
      }
      return {
        status: 'unavailable',
        notice: SAVE_NOTICES.unavailable,
      };
    }
  }
}
