import type {
  LevelCatalogItem,
  LevelRecordSummary,
  LevelSettlement,
} from '@/game/contracts';

/**
 * 纯函数关卡解锁与进度统计模块（P7）：
 * - 默认仅解锁第 1 关（order 最小项），其余关卡需顺序通关解锁
 * - 数据结构直接对齐 P8 SaveManager，届时无痛接入版本化持久化
 */
export function createInitialLevelRecords(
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

export function applySettlementToRecords(
  current: Record<string, LevelRecordSummary>,
  catalog: readonly LevelCatalogItem[],
  settlement: LevelSettlement,
): { records: Record<string, LevelRecordSummary>; changed: boolean; unlockedNextId: string | null } {
  const sorted = [...catalog].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((item) => item.id === settlement.levelId);
  if (idx < 0) {
    return { records: current, changed: false, unlockedNextId: null };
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
    return { records: current, changed: false, unlockedNextId: null };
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

  return {
    records: updated,
    changed: true,
    unlockedNextId: willUnlockNext && nextItem ? nextItem.id : null,
  };
}

export function getUnlockedLevelCount(
  records: Record<string, LevelRecordSummary>,
  catalog: readonly LevelCatalogItem[],
): number {
  return catalog.filter((item) => records[item.id]?.unlocked).length;
}

export function getTotalEarnedStars(
  records: Record<string, LevelRecordSummary>,
  catalog: readonly LevelCatalogItem[],
): number {
  return catalog.reduce((sum, item) => sum + (records[item.id]?.bestStars ?? 0), 0);
}
