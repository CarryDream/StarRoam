import { describe, expect, it, vi } from 'vitest';
import { EventBus, GameClock } from '@/game/core';
import { ComboManager, ScoreManager } from '@/game/systems';

describe('ComboManager & ScoreManager (Fake Clock Rules)', () => {
  it('applies 3/5/10/20/30 combo thresholds and 1/1.2/1.5/2/3 multipliers immediately on threshold coin', () => {
    const events = new EventBus();
    const comboEvents: Array<{ count: number; multiplier: number }> = [];
    events.on('combo:changed', (e) => comboEvents.push(e));

    const scoreManager = new ScoreManager(events);
    scoreManager.configureLevel({
      levelId: 'combo-test',
      levelName: '连击测试关',
      totalCoins: 35,
      parSeconds: 90,
      comboWindowMs: 2000,
    });

    const awardedByIndex: number[] = [];
    const multiplierByIndex: number[] = [];
    let fakeTimeMs = 0;

    for (let i = 1; i <= 31; i += 1) {
      fakeTimeMs += 300;
      const res = scoreManager.recordCoinCollected(`c-${i}`, 100, fakeTimeMs);
      expect(res.accepted).toBe(true);
      awardedByIndex.push(res.awarded);
      multiplierByIndex.push(res.multiplier);
    }

    // 第 1、2 枚 -> 1.0x
    expect(awardedByIndex[0]).toBe(100);
    expect(awardedByIndex[1]).toBe(100);
    // 第 3 枚立即享受 1.2x
    expect(awardedByIndex[2]).toBe(120);
    expect(multiplierByIndex[2]).toBe(1.2);
    // 第 5 枚立即享受 1.5x
    expect(awardedByIndex[4]).toBe(150);
    expect(multiplierByIndex[4]).toBe(1.5);
    // 第 10 枚立即享受 2.0x
    expect(awardedByIndex[9]).toBe(200);
    expect(multiplierByIndex[9]).toBe(2.0);
    // 第 20 枚立即享受 3.0x 封顶
    expect(awardedByIndex[19]).toBe(300);
    expect(multiplierByIndex[19]).toBe(3.0);
    // 第 30、31 枚保持封顶 3.0x 且达到最高档 tier=5
    expect(awardedByIndex[29]).toBe(300);
    expect(awardedByIndex[30]).toBe(300);
    expect(scoreManager.getHudSnapshot().combo.tier).toBe(5);
    expect(scoreManager.getHudSnapshot().combo.maxCount).toBe(31);
    expect(comboEvents).toHaveLength(31);
  });

  it('expires combo after level-overridden window, freezes during pause, and ignores duplicate coin events', () => {
    const events = new EventBus();
    const comboEvents: Array<{ count: number; multiplier: number }> = [];
    events.on('combo:changed', (e) => comboEvents.push(e));

    const clock = new GameClock({ fixedStepHz: 60 });
    clock.resume();

    const scoreManager = new ScoreManager(events);
    scoreManager.configureLevel({
      levelId: 'window-test',
      levelName: '窗口测试',
      totalCoins: 5,
      parSeconds: 30,
      comboWindowMs: 1500, // 关卡覆盖默认 2000ms
    });

    // 收集 c1 并重复发送相同 ID 事件 -> 严格去重
    const first = scoreManager.recordCoinCollected('c1', 100, clock.getElapsedMs());
    const dup = scoreManager.recordCoinCollected('c1', 100, clock.getElapsedMs() + 50);
    expect(first.accepted).toBe(true);
    expect(dup.accepted).toBe(false);
    expect(dup.awarded).toBe(0);
    expect(scoreManager.getScore()).toBe(100);

    // 暂停游戏时钟：即使外界流逝 5000ms，不推进模拟步，连击窗口完全冻结
    clock.pause();
    for (let i = 0; i < 50; i += 1) {
      clock.advance(100, (dtSec) => {
        scoreManager.tick(dtSec * 1000);
      });
    }
    expect(scoreManager.getHudSnapshot().combo.count).toBe(1);
    expect(scoreManager.getHudSnapshot().combo.remainingMs).toBe(1500);

    // 恢复运行推进 1000ms -> 仍剩余 ~500ms，此时收 c2 连续成功
    clock.resume();
    for (let i = 0; i < 60; i += 1) {
      clock.advance(1000 / 60, (dtSec) => {
        scoreManager.tick(dtSec * 1000);
      });
    }
    expect(scoreManager.getHudSnapshot().combo.count).toBe(1);
    expect(scoreManager.getHudSnapshot().combo.remainingMs).toBeGreaterThan(400);

    scoreManager.recordCoinCollected('c2', 100, clock.getElapsedMs());
    expect(scoreManager.getHudSnapshot().combo.count).toBe(2);
    expect(scoreManager.getHudSnapshot().combo.remainingMs).toBe(1500);

    // 推进超过 1500ms -> 自动超时清零并触发 combo:changed (0, 1)
    for (let i = 0; i < 95; i += 1) {
      clock.advance(1000 / 60, (dtSec) => {
        scoreManager.tick(dtSec * 1000);
      });
    }
    expect(scoreManager.getHudSnapshot().combo.count).toBe(0);
    expect(scoreManager.getHudSnapshot().combo.multiplier).toBe(1);
    expect(comboEvents.at(-1)).toEqual({ count: 0, multiplier: 1 });
  });

  it('clears combo on death while preserving collected coins and score', () => {
    const events = new EventBus();
    const scoreManager = new ScoreManager(events);
    scoreManager.configureLevel({
      levelId: 'death-test',
      levelName: '死亡测试',
      totalCoins: 10,
      parSeconds: 60,
    });

    scoreManager.recordCoinCollected('c1', 100, 100);
    scoreManager.recordCoinCollected('c2', 100, 400);
    scoreManager.recordCoinCollected('c3', 100, 700); // 1.2x -> 120
    expect(scoreManager.getScore()).toBe(320);
    expect(scoreManager.getHudSnapshot().combo.count).toBe(3);

    const summary = scoreManager.recordPlayerFailed({
      reason: 'fall',
      progress: 0.45,
      activeCheckpointId: 'cp1',
    });
    expect(summary).toMatchObject({
      score: 320,
      collectedCoins: 3,
      deaths: 1,
      canContinueFromCheckpoint: true,
    });
    expect(scoreManager.getHudSnapshot().combo.count).toBe(0);
    expect(scoreManager.getHudSnapshot().combo.multiplier).toBe(1);

    // 重生后重复收旧币无效，收新币从 1.0x 重新起算
    expect(scoreManager.recordCoinCollected('c3', 100, 1000).accepted).toBe(false);
    const c4 = scoreManager.recordCoinCollected('c4', 100, 1200);
    expect(c4.awarded).toBe(100);
    expect(scoreManager.getScore()).toBe(420);
  });

  it('evaluates 1/2/3 star rules accurately, enforces idempotent settlement, and emits record:broken only once when beaten', () => {
    const events = new EventBus();
    const recordHandler = vi.fn();
    events.on('record:broken', recordHandler);

    // 案例 A：满分 3 星 + 真实打破旧纪录 (previousRecord = 500)
    const s3 = new ScoreManager(events);
    s3.configureLevel({
      levelId: 'star-3',
      levelName: '三星关',
      totalCoins: 5,
      parSeconds: 60,
      previousRecord: 500,
    });
    for (let i = 1; i <= 4; i += 1) {
      // 4/5 = 80% 刚好达收集星线，3/4 连击得分 100+100+120+120 = 440 -> 不够破 500，再收第 5 枚得 590
      s3.recordCoinCollected(`c${i}`, 100, i * 300);
    }
    s3.recordCoinCollected('c5', 100, 1500); // 150 -> total 590

    const firstSettle = s3.finalizeCompletion(45_000);
    const secondSettle = s3.finalizeCompletion(99_000);
    expect(secondSettle).toBe(firstSettle); // 严格幂等
    expect(firstSettle.stars).toBe(3);
    expect(firstSettle.isNewRecord).toBe(true);
    expect(recordHandler).toHaveBeenCalledTimes(1);
    expect(recordHandler).toHaveBeenCalledWith({ previous: 500, current: 590 });

    // 案例 B：收集率 80% 但死亡 1 次 -> 2 星（无大师星）
    const s2 = new ScoreManager();
    s2.configureLevel({
      levelId: 'star-2',
      levelName: '二星关',
      totalCoins: 5,
      parSeconds: 60,
      previousRecord: null,
    });
    for (let i = 1; i <= 4; i += 1) {
      s2.recordCoinCollected(`c${i}`, 100, i * 200);
    }
    s2.recordPlayerFailed({ reason: 'fall', progress: 0.5, activeCheckpointId: null });
    const settle2 = s2.finalizeCompletion(30_000);
    expect(settle2.stars).toBe(2);
    expect(settle2.starBreakdown[1].earned).toBe(true);
    expect(settle2.starBreakdown[2].earned).toBe(false);
    expect(settle2.isNewRecord).toBe(false);

    // 案例 C：收集率 60% 且超时 1ms -> 1 星
    const s1 = new ScoreManager();
    s1.configureLevel({
      levelId: 'star-1',
      levelName: '一星关',
      totalCoins: 5,
      parSeconds: 60,
    });
    for (let i = 1; i <= 3; i += 1) {
      s1.recordCoinCollected(`c${i}`, 100, i * 200);
    }
    const settle1 = s1.finalizeCompletion(60_001);
    expect(settle1.stars).toBe(1);
    expect(settle1.starBreakdown[1].earned).toBe(false);
    expect(settle1.starBreakdown[2].earned).toBe(false);
  });

  it('supports direct simTimeMs timeout check even without intermediate tick calls', () => {
    const combo = new ComboManager(2000);
    expect(combo.recordCoin('a', 1000).count).toBe(1);
    expect(combo.recordCoin('b', 2500).count).toBe(2);
    // 超过 2000ms 后直接收到新币 -> 重新从 1 起算
    expect(combo.recordCoin('c', 5000).count).toBe(1);
  });
});
