import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import type { LevelSettlement } from '@/game/contracts';
import { LevelSelectModal } from '@/app/components/LevelSelectModal';
import { SettlementOverlay } from '@/app/components/SettlementOverlay';
import {
  applySettlementToRecords,
  createInitialLevelRecords,
  getTotalEarnedStars,
  getUnlockedLevelCount,
} from '@/store/levelProgression';

afterEach(() => {
  cleanup();
});

function makeSettlement(
  levelId: string,
  levelName: string,
  stars: 1 | 2 | 3,
  score: number,
  timeMs: number,
): LevelSettlement {
  return {
    levelId,
    levelName,
    score,
    timeMs,
    parSeconds: 60,
    collectedCoins: 12,
    totalCoins: 13,
    collectionRate: 12 / 13,
    deaths: 0,
    maxCombo: 5,
    stars,
    starBreakdown: [
      { id: 'completed', label: '抵达终点', earned: true, detail: '已完成' },
      { id: 'collection', label: '金币收集', earned: stars >= 2, detail: '92% / 80%' },
      { id: 'mastery', label: '完美竞速', earned: stars >= 3, detail: '0 死亡' },
    ],
    isNewRecord: true,
    previousRecord: null,
  };
}

describe('P7 Level Progression & Unlock UI', () => {
  it('unlocks levels sequentially on completion and retains best stars, score, and fastest time', () => {
    let records = createInitialLevelRecords(BUILTIN_LEVEL_CATALOG);
    expect(getUnlockedLevelCount(records, BUILTIN_LEVEL_CATALOG)).toBe(1);
    expect(records['orbit-01']?.unlocked).toBe(true);
    expect(records['orbit-02']?.unlocked).toBe(false);
    expect(records['orbit-08']?.unlocked).toBe(false);

    // 通关第 1 关 -> 解锁第 2 关，第 3–5 关保持锁定
    const r1 = applySettlementToRecords(
      records,
      BUILTIN_LEVEL_CATALOG,
      makeSettlement('orbit-01', '星际起点', 2, 1400, 42_000),
    );
    records = r1.records;
    expect(r1.changed).toBe(true);
    expect(r1.unlockedNextId).toBe('orbit-02');
    expect(getUnlockedLevelCount(records, BUILTIN_LEVEL_CATALOG)).toBe(2);
    expect(records['orbit-02']?.unlocked).toBe(true);
    expect(records['orbit-03']?.unlocked).toBe(false);

    // 更低星级与更慢时间重玩第 1 关不会覆盖历史最佳
    const r1Worse = applySettlementToRecords(
      records,
      BUILTIN_LEVEL_CATALOG,
      makeSettlement('orbit-01', '星际起点', 1, 900, 55_000),
    );
    expect(r1Worse.changed).toBe(false);
    expect(r1Worse.records['orbit-01']?.bestStars).toBe(2);
    expect(r1Worse.records['orbit-01']?.bestScore).toBe(1400);
    expect(r1Worse.records['orbit-01']?.bestTimeMs).toBe(42_000);

    // 更高星级与更快时间刷新最佳纪录
    const r1Better = applySettlementToRecords(
      records,
      BUILTIN_LEVEL_CATALOG,
      makeSettlement('orbit-01', '星际起点', 3, 2100, 31_000),
    );
    records = r1Better.records;
    expect(records['orbit-01']?.bestStars).toBe(3);
    expect(records['orbit-01']?.bestScore).toBe(2100);
    expect(records['orbit-01']?.bestTimeMs).toBe(31_000);
    expect(getTotalEarnedStars(records, BUILTIN_LEVEL_CATALOG)).toBe(3);

    // 依次通关其余全部内置关卡直至全解锁
    for (const item of BUILTIN_LEVEL_CATALOG.slice(1)) {
      records = applySettlementToRecords(
        records,
        BUILTIN_LEVEL_CATALOG,
        makeSettlement(item.id, item.name, 3, 2500, 50_000),
      ).records;
    }
    expect(getUnlockedLevelCount(records, BUILTIN_LEVEL_CATALOG)).toBe(
      BUILTIN_LEVEL_CATALOG.length,
    );
    expect(getTotalEarnedStars(records, BUILTIN_LEVEL_CATALOG)).toBe(
      BUILTIN_LEVEL_CATALOG.length * 3,
    );
  });

  it('renders LevelSelectModal with locked/unlocked cards and dispatches selection only for unlocked levels', () => {
    const onSelectLevel = vi.fn();
    const onClose = vi.fn();
    let records = createInitialLevelRecords(BUILTIN_LEVEL_CATALOG);
    records = applySettlementToRecords(
      records,
      BUILTIN_LEVEL_CATALOG,
      makeSettlement('orbit-01', '星际起点', 3, 1800, 36_000),
    ).records;

    render(
      <LevelSelectModal
        open
        catalog={BUILTIN_LEVEL_CATALOG}
        records={records}
        currentLevelId="orbit-01"
        reducedMotion
        onSelectLevel={onSelectLevel}
        onClose={onClose}
      />,
    );

    expect(screen.getByTestId('level-unlocked-summary')).toHaveTextContent(
      `已解锁 2 / ${BUILTIN_LEVEL_CATALOG.length}`,
    );
    expect(screen.getByTestId('level-stars-summary')).toHaveTextContent(
      `★ 3 / ${BUILTIN_LEVEL_CATALOG.length * 3}`,
    );

    // 第 2 关已解锁可点击
    const level2Btn = screen.getByTestId('select-level-orbit-02');
    expect(level2Btn).not.toBeDisabled();
    fireEvent.click(level2Btn);
    expect(onSelectLevel).toHaveBeenCalledWith('orbit-02');

    // 第 3–5 关仍处于锁定不可点击状态
    const level3Btn = screen.getByTestId('select-level-orbit-03');
    expect(level3Btn).toBeDisabled();
    expect(level3Btn).toHaveTextContent('通关上一关解锁');
  });

  it('shows next-level button on non-final stages and campaign clear badge on final stage 8', () => {
    const onNextLevel = vi.fn();
    const onRestart = vi.fn();
    const onOpenLevelSelect = vi.fn();

    const { rerender } = render(
      <SettlementOverlay
        settlement={makeSettlement('orbit-01', '星际起点', 3, 1900, 35_000)}
        reducedMotion
        nextLevel={{ id: 'orbit-02', name: '悬空之路' }}
        isFinalCampaignLevel={false}
        onNextLevel={onNextLevel}
        onOpenLevelSelect={onOpenLevelSelect}
        onRestart={onRestart}
      />,
    );

    fireEvent.click(screen.getByTestId('next-level-btn'));
    expect(onNextLevel).toHaveBeenCalledTimes(1);

    rerender(
      <SettlementOverlay
        settlement={makeSettlement('orbit-08', '失重星环', 3, 3200, 88_000)}
        reducedMotion
        nextLevel={null}
        isFinalCampaignLevel
        onOpenLevelSelect={onOpenLevelSelect}
        onRestart={onRestart}
      />,
    );

    expect(screen.queryByTestId('next-level-btn')).toBeNull();
    expect(screen.getByTestId('campaign-clear-badge')).toHaveTextContent(/全部 \d+ 关挑战/);
  });
});
