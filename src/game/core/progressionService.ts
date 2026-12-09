import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import { LocalStorageAdapter } from '@/game/adapters';
import {
  CAMERA_PRESET_IDS,
  DEFAULT_CAMERA_PRESET,
  DEFAULT_GUARDRAIL_ASSIST,
  DEFAULT_TOUCH_LAYOUT,
  DEFAULT_TOUCH_SENSITIVITY,
  type CameraPresetId,
  type LevelCatalogItem,
  type LevelGhostRecord,
  type LevelSettlement,
  type PersistedSettings,
  type SaveDataV2,
  type SaveLoadResult,
  type SaveWriteResult,
  type StorageAdapter,
  type TouchLayoutMode,
} from '@/game/contracts';
import {
  AchievementSystem,
  clampTouchSensitivity,
  createDefaultSaveData,
  evaluateGrowthProgress,
  normalizeGhostRecord,
  SaveManager,
  type GrowthEvaluationResult,
} from '@/game/systems';

export interface TouchSettingsPatch {
  touchLayout?: TouchLayoutMode;
  touchSensitivity?: number;
}

export interface ResolvedTouchSettings {
  touchLayout: TouchLayoutMode;
  touchSensitivity: number;
}

export interface LevelGhostMergeResult {
  nextSave: SaveDataV2;
  updated: boolean;
}

export interface ProgressionService {
  readonly catalog: readonly LevelCatalogItem[];
  load(): SaveLoadResult;
  save(data: SaveDataV2): SaveWriteResult;
  reset(): SaveDataV2;
  createDefault(): SaveDataV2;
  evaluateProgress(
    save: SaveDataV2,
    input: {
      settlement?: LevelSettlement | null;
      comboCount?: number;
      coinsGainedDelta?: number;
      portalUsedDelta?: number;
      ghost?: LevelGhostRecord | null;
    },
  ): GrowthEvaluationResult;
  recordLevelCompletion(
    save: SaveDataV2,
    settlement: LevelSettlement,
    ghost?: LevelGhostRecord | null,
  ): GrowthEvaluationResult;
  updateGuardrailAssist(save: SaveDataV2, enabled: boolean): SaveDataV2;
  updateCameraPreset(save: SaveDataV2, preset: CameraPresetId): SaveDataV2;
}

export interface CreateProgressionServiceOptions {
  storage?: StorageAdapter;
  catalog?: readonly LevelCatalogItem[];
  nowMs?: () => number;
  storageKey?: string;
}

export function resolveGuardrailAssist(settings?: PersistedSettings | null): boolean {
  return settings?.guardrailAssist !== undefined
    ? Boolean(settings.guardrailAssist)
    : DEFAULT_GUARDRAIL_ASSIST;
}

/**
 * 更新边缘能量护轨辅助开关（默认 false，不影响原有关卡物理与落边判定）
 */
export function updateGuardrailAssist(
  save: SaveDataV2,
  enabled: boolean,
  nowMs: number = Date.now(),
): SaveDataV2 {
  const nextEnabled = Boolean(enabled);
  if (save.settings.guardrailAssist === nextEnabled) {
    return save;
  }

  return {
    ...save,
    updatedAt: Math.max(0, Math.round(nowMs)),
    settings: {
      ...save.settings,
      guardrailAssist: nextEnabled,
    },
  };
}

export function resolveCameraPreset(settings?: PersistedSettings | null): CameraPresetId {
  const candidate = settings?.cameraPreset;
  if (candidate && (CAMERA_PRESET_IDS as readonly string[]).includes(candidate)) {
    return candidate;
  }
  return DEFAULT_CAMERA_PRESET;
}

/**
 * 更新第三人称相机视角预设（standard / wide / racer）
 */
export function updateCameraPreset(
  save: SaveDataV2,
  preset: CameraPresetId,
  nowMs: number = Date.now(),
): SaveDataV2 {
  if (!(CAMERA_PRESET_IDS as readonly string[]).includes(preset)) {
    return save;
  }
  if (save.settings.cameraPreset === preset) {
    return save;
  }

  return {
    ...save,
    updatedAt: Math.max(0, Math.round(nowMs)),
    settings: {
      ...save.settings,
      cameraPreset: preset,
    },
  };
}

export function resolveTouchSettings(
  settings?: PersistedSettings | null,
): ResolvedTouchSettings {
  const touchLayout: TouchLayoutMode =
    settings?.touchLayout === 'left-jump' || settings?.touchLayout === 'right-jump'
      ? settings.touchLayout
      : DEFAULT_TOUCH_LAYOUT;
  const touchSensitivity =
    settings?.touchSensitivity !== undefined
      ? clampTouchSensitivity(settings.touchSensitivity)
      : DEFAULT_TOUCH_SENSITIVITY;
  return { touchLayout, touchSensitivity };
}

/**
 * 更新移动端触控自定义设置（左右手布局镜像 + 摇杆灵敏度 0.6..1.6）
 */
export function updateTouchSettings(
  save: SaveDataV2,
  patch: TouchSettingsPatch,
  nowMs: number = Date.now(),
): SaveDataV2 {
  const nextSettings: PersistedSettings = {
    ...save.settings,
  };
  let changed = false;

  if (patch.touchLayout === 'right-jump' || patch.touchLayout === 'left-jump') {
    if (nextSettings.touchLayout !== patch.touchLayout) {
      nextSettings.touchLayout = patch.touchLayout;
      changed = true;
    }
  }

  if (patch.touchSensitivity !== undefined) {
    const clamped = clampTouchSensitivity(patch.touchSensitivity);
    if (nextSettings.touchSensitivity !== clamped) {
      nextSettings.touchSensitivity = clamped;
      changed = true;
    }
  }

  if (!changed) {
    return save;
  }

  return {
    ...save,
    updatedAt: Math.max(0, Math.round(nowMs)),
    settings: nextSettings,
  };
}

/**
 * 将单关完赛幽灵轨迹写入存档（仅在尚无 PB 幽灵或本次用时更短时更新）
 */
export function recordLevelGhost(
  save: SaveDataV2,
  levelId: string,
  ghost?: LevelGhostRecord | null,
  nowMs: number = Date.now(),
): LevelGhostMergeResult {
  if (!levelId || !ghost || !Number.isFinite(ghost.timeMs) || ghost.timeMs < 0) {
    return { nextSave: save, updated: false };
  }

  const normalized = normalizeGhostRecord(ghost);
  if (normalized.samples.length === 0) {
    return { nextSave: save, updated: false };
  }

  const existing = save.ghosts?.[levelId];
  if (existing && normalized.timeMs >= existing.timeMs) {
    return { nextSave: save, updated: false };
  }

  return {
    nextSave: {
      ...save,
      updatedAt: Math.max(0, Math.round(nowMs)),
      ghosts: {
        ...(save.ghosts ?? {}),
        [levelId]: normalized,
      },
    },
    updated: true,
  };
}

/**
 * 记录关卡通关结算与可选 PB 幽灵轨迹，统一计算解锁关卡、成就与皮肤成长结果
 */
export function recordLevelCompletion(
  save: SaveDataV2,
  settlement: LevelSettlement,
  ghost?: LevelGhostRecord | null,
  options: {
    catalog?: readonly LevelCatalogItem[];
    nowMs?: number;
  } = {},
): GrowthEvaluationResult {
  const catalog = options.catalog ?? BUILTIN_LEVEL_CATALOG;
  const nowMs = options.nowMs ?? Date.now();
  const baseEval = evaluateGrowthProgress({
    save,
    catalog,
    settlement,
    nowMs,
  });

  const ghostMerge = recordLevelGhost(baseEval.nextSave, settlement.levelId, ghost, nowMs);
  if (!ghostMerge.updated) {
    return baseEval;
  }

  return {
    ...baseEval,
    nextSave: ghostMerge.nextSave,
    changed: true,
  };
}

/**
 * 存档与成长公共门面（位于 core 层，使 UI / Store 无需直接依赖 systems 或 adapters）：
 * - 默认使用 LocalStorageAdapter，后续可无缝替换为 IndexedDB 或远程服务端适配器
 */
export function createProgressionService(
  options: CreateProgressionServiceOptions = {},
): ProgressionService {
  const catalog = options.catalog ?? BUILTIN_LEVEL_CATALOG;
  const nowMs = options.nowMs ?? (() => Date.now());
  const storage = options.storage ?? new LocalStorageAdapter();
  const saveManager = new SaveManager({
    storage,
    catalog,
    nowMs,
    storageKey: options.storageKey,
  });
  const achievementSystem = new AchievementSystem({ catalog, nowMs });

  const evaluateProgress: ProgressionService['evaluateProgress'] = (save, input) => {
    const evalNow = nowMs();
    const baseEval = achievementSystem.evaluate({
      save,
      settlement: input.settlement,
      comboCount: input.comboCount,
      coinsGainedDelta: input.coinsGainedDelta,
      portalUsedDelta: input.portalUsedDelta,
      nowMs: evalNow,
    });

    if (input.settlement && input.ghost) {
      const ghostMerge = recordLevelGhost(
        baseEval.nextSave,
        input.settlement.levelId,
        input.ghost,
        evalNow,
      );
      if (ghostMerge.updated) {
        return {
          ...baseEval,
          nextSave: ghostMerge.nextSave,
          changed: true,
        };
      }
    }

    return baseEval;
  };

  return {
    catalog,
    load: () => saveManager.load(),
    save: (data) => saveManager.save(data),
    reset: () => saveManager.reset(),
    createDefault: () => createDefaultSaveData(catalog, nowMs()),
    evaluateProgress,
    recordLevelCompletion: (save, settlement, ghost) =>
      evaluateProgress(save, { settlement, ghost }),
    updateGuardrailAssist: (save, enabled) => updateGuardrailAssist(save, enabled, nowMs()),
    updateCameraPreset: (save, preset) => updateCameraPreset(save, preset, nowMs()),
  };
}
