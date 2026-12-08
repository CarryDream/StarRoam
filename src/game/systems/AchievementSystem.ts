import {
  ACHIEVEMENT_DEFINITIONS,
  SKIN_UNLOCK_RULES,
  type AchievementDefinition,
  type AchievementId,
  type AchievementUnlockRecord,
  type GrowthStatsSnapshot,
  type LevelCatalogItem,
  type LevelRecordSummary,
  type LevelSettlement,
  type SaveDataV2,
} from '@/game/contracts';

export interface GrowthEvaluationInput {
  save: SaveDataV2;
  catalog: readonly LevelCatalogItem[];
  settlement?: LevelSettlement | null;
  comboCount?: number;
  coinsGainedDelta?: number;
  portalUsedDelta?: number;
  nowMs?: number;
}

export interface GrowthEvaluationResult {
  nextSave: SaveDataV2;
  newlyUnlockedAchievements: AchievementDefinition[];
  newlyUnlockedSkinIds: string[];
  changed: boolean;
}

export interface AchievementSystemOptions {
  catalog: readonly LevelCatalogItem[];
  nowMs?: () => number;
}

interface EvaluationContext {
  levelRecords: Record<string, LevelRecordSummary>;
  stats: GrowthStatsSnapshot;
  settlement: LevelSettlement | null;
  totalEarnedStars: number;
  anyLevelCompleted: boolean;
  allCatalogLevelsCompleted: boolean;
}

function sanitizeNonNegInt(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.floor(value);
}

function normalizeNowMs(nowMs: number | undefined): number {
  if (nowMs === undefined || !Number.isFinite(nowMs) || nowMs < 0) {
    return Date.now();
  }
  return Math.round(nowMs);
}

export function computeTotalEarnedStars(
  levelRecords: Record<string, LevelRecordSummary>,
  catalog: readonly LevelCatalogItem[],
): number {
  return catalog.reduce((sum, item) => sum + (levelRecords[item.id]?.bestStars ?? 0), 0);
}

function applySettlementIdempotently(
  current: Record<string, LevelRecordSummary>,
  catalog: readonly LevelCatalogItem[],
  settlement: LevelSettlement,
): { records: Record<string, LevelRecordSummary>; changed: boolean } {
  const sorted = [...catalog].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((item) => item.id === settlement.levelId);
  if (idx < 0) {
    return { records: current, changed: false };
  }

  const prev = current[settlement.levelId] ?? {
    unlocked: true,
    completed: false,
    bestStars: 0,
    bestScore: 0,
    bestTimeMs: null,
  };

  const nextBestStars = Math.max(prev.bestStars, settlement.stars);
  const nextBestScore = Math.max(prev.bestScore, settlement.score);
  const nextBestTimeMs =
    prev.bestTimeMs === null ? settlement.timeMs : Math.min(prev.bestTimeMs, settlement.timeMs);

  const nextItem = sorted[idx + 1] ?? null;
  const nextPrev = nextItem ? current[nextItem.id] : undefined;
  const willUnlockNext = Boolean(nextItem && !nextPrev?.unlocked);

  const selfChanged =
    !prev.unlocked ||
    !prev.completed ||
    prev.bestStars !== nextBestStars ||
    prev.bestScore !== nextBestScore ||
    prev.bestTimeMs !== nextBestTimeMs;

  if (!selfChanged && !willUnlockNext) {
    return { records: current, changed: false };
  }

  const updated: Record<string, LevelRecordSummary> = {
    ...current,
    [settlement.levelId]: {
      unlocked: true,
      completed: true,
      bestStars: nextBestStars,
      bestScore: nextBestScore,
      bestTimeMs: nextBestTimeMs,
    },
  };

  if (nextItem) {
    updated[nextItem.id] = {
      ...(nextPrev ?? {
        unlocked: false,
        completed: false,
        bestStars: 0,
        bestScore: 0,
        bestTimeMs: null,
      }),
      unlocked: true,
    };
  }

  return { records: updated, changed: true };
}

function isAchievementConditionMet(id: AchievementId, ctx: EvaluationContext): boolean {
  switch (id) {
    case 'first-clear':
      return ctx.anyLevelCompleted;
    case 'coin-collector':
      return ctx.stats.totalCoinsCollected >= 30;
    case 'all-coins-stage':
      return Boolean(
        ctx.settlement &&
          ctx.settlement.totalCoins > 0 &&
          ctx.settlement.collectedCoins >= ctx.settlement.totalCoins,
      );
    case 'zero-death-clear':
      return Boolean(
        (ctx.settlement && ctx.settlement.deaths === 0) || ctx.stats.zeroDeathClears >= 1,
      );
    case 'speed-runner':
      return Boolean(
        ctx.settlement &&
          ctx.settlement.stars >= 3 &&
          ctx.settlement.deaths === 0 &&
          ctx.settlement.timeMs <= ctx.settlement.parSeconds * 1000,
      );
    case 'combo-master-5':
      return ctx.stats.highestCombo >= 5;
    case 'combo-legend-10':
      return ctx.stats.highestCombo >= 10;
    case 'portal-voyager':
      return ctx.stats.portalsUsed >= 1;
    case 'star-hunter-9':
      return ctx.totalEarnedStars >= 9;
    case 'campaign-conqueror':
      return ctx.allCatalogLevelsCompleted;
  }
}

function isSkinConditionMet(
  skinId: string,
  defaultUnlocked: boolean,
  ctx: EvaluationContext,
  achievements: Record<string, AchievementUnlockRecord>,
): boolean {
  if (defaultUnlocked) {
    return true;
  }
  switch (skinId) {
    case 'classic-blue':
    case 'nebula-violet':
      return true;
    case 'energy-gold':
      return ctx.levelRecords['orbit-01']?.completed === true;
    case 'aurora-green':
      return ctx.totalEarnedStars >= 6;
    case 'flame-red':
      return (
        ctx.stats.highestCombo >= 5 ||
        Object.prototype.hasOwnProperty.call(achievements, 'combo-master-5')
      );
    case 'ice-white':
      return ctx.allCatalogLevelsCompleted;
    default:
      return false;
  }
}

/**
 * 纯函数成长进度评估器（零 React / Store / Babylon 依赖）：
 * - 累加金币、连击、传送门与通关统计，并幂等同步结算关卡记录
 * - 统一评估 10 项成就与 6 款能量球皮肤解锁条件
 * - 严格防重复：已解锁成就不二次派发、不覆盖原始 unlockedAt；已解锁皮肤不重复返回
 */
export function evaluateGrowthProgress(input: GrowthEvaluationInput): GrowthEvaluationResult {
  const { save, catalog } = input;
  const settlement = input.settlement ?? null;
  const nowMs = normalizeNowMs(input.nowMs);

  const coinsDelta = sanitizeNonNegInt(input.coinsGainedDelta);
  const portalsDelta = sanitizeNonNegInt(input.portalUsedDelta);
  const comboFromInput = sanitizeNonNegInt(input.comboCount);
  const comboFromSettlement = settlement ? sanitizeNonNegInt(settlement.maxCombo) : 0;

  const { records: nextLevelRecords, changed: recordsChanged } = settlement
    ? applySettlementIdempotently(save.levelRecords, catalog, settlement)
    : { records: save.levelRecords, changed: false };

  const nextStats: GrowthStatsSnapshot = {
    totalCoinsCollected: save.stats.totalCoinsCollected + coinsDelta,
    totalClears: save.stats.totalClears + (settlement ? 1 : 0),
    highestCombo: Math.max(save.stats.highestCombo, comboFromInput, comboFromSettlement),
    portalsUsed: save.stats.portalsUsed + portalsDelta,
    zeroDeathClears:
      save.stats.zeroDeathClears + (settlement && settlement.deaths === 0 ? 1 : 0),
  };

  const statsChanged =
    nextStats.totalCoinsCollected !== save.stats.totalCoinsCollected ||
    nextStats.totalClears !== save.stats.totalClears ||
    nextStats.highestCombo !== save.stats.highestCombo ||
    nextStats.portalsUsed !== save.stats.portalsUsed ||
    nextStats.zeroDeathClears !== save.stats.zeroDeathClears;

  const totalEarnedStars = computeTotalEarnedStars(nextLevelRecords, catalog);
  const anyLevelCompleted =
    nextStats.totalClears >= 1 ||
    Object.values(nextLevelRecords).some((record) => record.completed);
  const allCatalogLevelsCompleted =
    catalog.length > 0 && catalog.every((item) => nextLevelRecords[item.id]?.completed === true);

  const ctx: EvaluationContext = {
    levelRecords: nextLevelRecords,
    stats: nextStats,
    settlement,
    totalEarnedStars,
    anyLevelCompleted,
    allCatalogLevelsCompleted,
  };

  const nextAchievements: Record<string, AchievementUnlockRecord> = { ...save.achievements };
  const newlyUnlockedAchievements: AchievementDefinition[] = [];

  for (const definition of ACHIEVEMENT_DEFINITIONS) {
    if (Object.prototype.hasOwnProperty.call(save.achievements, definition.id)) {
      continue;
    }
    if (isAchievementConditionMet(definition.id, ctx)) {
      nextAchievements[definition.id] = {
        id: definition.id,
        unlockedAt: nowMs,
      };
      newlyUnlockedAchievements.push(definition);
    }
  }

  const existingSkinSet = new Set<string>(save.unlockedSkinIds);
  const nextUnlockedSkinIds = [...save.unlockedSkinIds];
  const newlyUnlockedSkinIds: string[] = [];

  for (const rule of SKIN_UNLOCK_RULES) {
    if (existingSkinSet.has(rule.skinId)) {
      continue;
    }
    if (isSkinConditionMet(rule.skinId, rule.defaultUnlocked, ctx, nextAchievements)) {
      existingSkinSet.add(rule.skinId);
      nextUnlockedSkinIds.push(rule.skinId);
      newlyUnlockedSkinIds.push(rule.skinId);
    }
  }

  const changed =
    recordsChanged ||
    statsChanged ||
    newlyUnlockedAchievements.length > 0 ||
    newlyUnlockedSkinIds.length > 0;

  if (!changed) {
    return {
      nextSave: save,
      newlyUnlockedAchievements: [],
      newlyUnlockedSkinIds: [],
      changed: false,
    };
  }

  const nextSave: SaveDataV2 = {
    ...save,
    updatedAt: nowMs,
    levelRecords: nextLevelRecords,
    unlockedSkinIds: nextUnlockedSkinIds,
    achievements: nextAchievements,
    stats: nextStats,
  };

  return {
    nextSave,
    newlyUnlockedAchievements,
    newlyUnlockedSkinIds,
    changed: true,
  };
}

/**
 * 成就与皮肤成长系统封装：持有固定关卡目录与时钟提供器，委托纯函数 evaluateGrowthProgress 执行评估
 */
export class AchievementSystem {
  private readonly catalog: readonly LevelCatalogItem[];
  private readonly nowMs: () => number;

  public constructor(options: AchievementSystemOptions);
  public constructor(catalog: readonly LevelCatalogItem[], nowMs?: () => number);
  public constructor(
    catalogOrOptions: readonly LevelCatalogItem[] | AchievementSystemOptions,
    nowMs?: () => number,
  ) {
    if (Array.isArray(catalogOrOptions)) {
      this.catalog = catalogOrOptions;
      this.nowMs = nowMs ?? (() => Date.now());
    } else {
      const options = catalogOrOptions as AchievementSystemOptions;
      this.catalog = options.catalog;
      this.nowMs = options.nowMs ?? (() => Date.now());
    }
  }

  public evaluate(
    input: Omit<GrowthEvaluationInput, 'catalog' | 'nowMs'> & { nowMs?: number },
  ): GrowthEvaluationResult {
    return evaluateGrowthProgress({
      ...input,
      catalog: this.catalog,
      nowMs: input.nowMs ?? this.nowMs(),
    });
  }

  public getTotalEarnedStars(save: SaveDataV2): number {
    return computeTotalEarnedStars(save.levelRecords, this.catalog);
  }

  public getUnlockedAchievementCount(save: SaveDataV2): number {
    return Object.keys(save.achievements).length;
  }

  public isAchievementUnlocked(save: SaveDataV2, id: AchievementId): boolean {
    return Object.prototype.hasOwnProperty.call(save.achievements, id);
  }

  public isSkinUnlocked(save: SaveDataV2, skinId: string): boolean {
    return save.unlockedSkinIds.includes(skinId);
  }
}
