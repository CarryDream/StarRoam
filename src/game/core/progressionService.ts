import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import { LocalStorageAdapter } from '@/game/adapters';
import type {
  LevelCatalogItem,
  LevelSettlement,
  SaveDataV2,
  SaveLoadResult,
  SaveWriteResult,
  StorageAdapter,
} from '@/game/contracts';
import {
  AchievementSystem,
  createDefaultSaveData,
  SaveManager,
  type GrowthEvaluationResult,
} from '@/game/systems';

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
    },
  ): GrowthEvaluationResult;
}

export interface CreateProgressionServiceOptions {
  storage?: StorageAdapter;
  catalog?: readonly LevelCatalogItem[];
  nowMs?: () => number;
  storageKey?: string;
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

  return {
    catalog,
    load: () => saveManager.load(),
    save: (data) => saveManager.save(data),
    reset: () => saveManager.reset(),
    createDefault: () => createDefaultSaveData(catalog, nowMs()),
    evaluateProgress: (save, input) => achievementSystem.evaluate({ save, ...input }),
  };
}
