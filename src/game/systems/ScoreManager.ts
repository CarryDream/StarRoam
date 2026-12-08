import {
  DEFAULT_COMBO_WINDOW_MS,
  STAR_COLLECTION_RATE_THRESHOLD,
  type EventBusContract,
  type FailReason,
  type FailureSummary,
  type LevelSettlement,
  type ScoreHudSnapshot,
  type StarCriterion,
} from '@/game/contracts';
import { ComboManager } from './ComboManager';

export interface ScoreLevelContext {
  levelId: string;
  levelName: string;
  totalCoins: number;
  parSeconds: number;
  comboWindowMs?: number;
  previousRecord?: number | null;
}

export interface CoinScoreAwardResult {
  accepted: boolean;
  awarded: number;
  totalScore: number;
  multiplier: number;
  comboCount: number;
}

/**
 * 纯算法计分与结算管理器（零引擎/零 React 依赖）：
 * - 消费金币采集、死亡失败与关卡完成事实，计算实时连击倍率得分、三星与新纪录
 * - 金币按 ID 双重去重；关卡结算严格幂等（多次触发仅执行一次）
 */
export class ScoreManager {
  private readonly comboManager: ComboManager;
  private readonly events?: EventBusContract;
  private readonly processedCoinIds = new Set<string>();

  private levelId = '';
  private levelName = '';
  private totalCoins = 0;
  private parSeconds = 60;
  private previousRecord: number | null = null;

  private score = 0;
  private lastGain = 0;
  private collectedCoins = 0;
  private deaths = 0;
  private settlement: LevelSettlement | null = null;
  private failureSummary: FailureSummary | null = null;

  public constructor(events?: EventBusContract) {
    this.events = events;
    this.comboManager = new ComboManager(DEFAULT_COMBO_WINDOW_MS);
  }

  public configureLevel(context: ScoreLevelContext): void {
    this.levelId = context.levelId;
    this.levelName = context.levelName;
    this.totalCoins = Math.max(0, context.totalCoins);
    this.parSeconds = Math.max(1, context.parSeconds);
    this.previousRecord =
      context.previousRecord !== undefined && context.previousRecord !== null
        ? context.previousRecord
        : null;
    this.resetRunState(context.comboWindowMs ?? DEFAULT_COMBO_WINDOW_MS);
  }

  public resetForRestart(previousRecord?: number | null): void {
    if (previousRecord !== undefined) {
      this.previousRecord = previousRecord;
    }
    this.resetRunState(this.comboManager.getWindowMs());
  }

  public getScore(): number {
    return this.score;
  }

  public getSettlement(): LevelSettlement | null {
    return this.settlement;
  }

  public getFailureSummary(): FailureSummary | null {
    return this.failureSummary;
  }

  public recordCoinCollected(
    coinId: string,
    baseValue: number,
    simTimeMs: number,
  ): CoinScoreAwardResult {
    if (
      this.settlement !== null ||
      this.processedCoinIds.has(coinId) ||
      !Number.isFinite(baseValue) ||
      baseValue <= 0
    ) {
      const snap = this.comboManager.getSnapshot();
      return {
        accepted: false,
        awarded: 0,
        totalScore: this.score,
        multiplier: snap.multiplier,
        comboCount: snap.count,
      };
    }

    const comboRes = this.comboManager.recordCoin(coinId, simTimeMs);
    if (!comboRes.accepted) {
      return {
        accepted: false,
        awarded: 0,
        totalScore: this.score,
        multiplier: comboRes.multiplier,
        comboCount: comboRes.count,
      };
    }

    const awarded = Math.round(baseValue * comboRes.multiplier);
    this.processedCoinIds.add(coinId);
    this.collectedCoins += 1;
    this.score += awarded;
    this.lastGain = awarded;

    if (comboRes.changed) {
      this.events?.emit('combo:changed', {
        count: comboRes.count,
        multiplier: comboRes.multiplier,
      });
    }

    return {
      accepted: true,
      awarded,
      totalScore: this.score,
      multiplier: comboRes.multiplier,
      comboCount: comboRes.count,
    };
  }

  /**
   * 在游戏运行态（未暂停）按模拟步长推进连击窗口计时；
   * 若超时归零则返回 true 并广播 combo:changed。
   */
  public tick(dtMs: number): boolean {
    if (this.settlement !== null) {
      return false;
    }
    const expired = this.comboManager.tick(dtMs);
    if (expired) {
      this.events?.emit('combo:changed', { count: 0, multiplier: 1 });
    }
    return expired;
  }

  public recordPlayerFailed(params: {
    reason: FailReason;
    progress: number;
    activeCheckpointId: string | null;
  }): FailureSummary | null {
    if (this.settlement !== null) {
      return null;
    }

    this.deaths += 1;
    const comboCleared = this.comboManager.onPlayerFailed();
    if (comboCleared) {
      this.events?.emit('combo:changed', { count: 0, multiplier: 1 });
    }

    const summary: FailureSummary = {
      reason: params.reason,
      progress: Math.max(0, Math.min(1, params.progress)),
      score: this.score,
      collectedCoins: this.collectedCoins,
      totalCoins: this.totalCoins,
      deaths: this.deaths,
      canContinueFromCheckpoint: params.activeCheckpointId !== null,
      activeCheckpointId: params.activeCheckpointId,
    };
    this.failureSummary = summary;
    return summary;
  }

  public clearFailureSummary(): void {
    this.failureSummary = null;
  }

  /**
   * 关卡通关幂等结算：
   * - 三星规则：通关 +1 星；收集率 >= 80% +1 星；零死亡且用时 <= parSeconds +1 星
   * - 仅在真实超过已有 previousRecord 时发射一次 record:broken
   */
  public finalizeCompletion(timeMs: number): LevelSettlement {
    if (this.settlement !== null) {
      return this.settlement;
    }

    const safeTimeMs = Math.max(0, Math.round(timeMs));
    const collectionRate =
      this.totalCoins > 0 ? this.collectedCoins / this.totalCoins : 1;
    const parMs = this.parSeconds * 1000;

    const completedStar: StarCriterion = {
      id: 'completed',
      earned: true,
      label: '抵达终点',
      detail: '成功穿越轨道传送门',
    };

    const collectionEarned = collectionRate >= STAR_COLLECTION_RATE_THRESHOLD;
    const collectionPercent = Math.round(collectionRate * 100);
    const collectionStar: StarCriterion = {
      id: 'collection',
      earned: collectionEarned,
      label: '金币收集 ≥ 80%',
      detail: `${this.collectedCoins} / ${this.totalCoins} (${collectionPercent}%)`,
    };

    const masteryEarned = this.deaths === 0 && safeTimeMs <= parMs;
    const masteryStar: StarCriterion = {
      id: 'mastery',
      earned: masteryEarned,
      label: `零死亡且 ≤ ${this.parSeconds}s`,
      detail: `死亡 ${this.deaths} 次 · 用时 ${(safeTimeMs / 1000).toFixed(1)}s`,
    };

    const stars = (1 + (collectionEarned ? 1 : 0) + (masteryEarned ? 1 : 0)) as 0 | 1 | 2 | 3;
    const isNewRecord = this.previousRecord !== null && this.score > this.previousRecord;

    const settlement: LevelSettlement = {
      levelId: this.levelId,
      levelName: this.levelName,
      score: this.score,
      timeMs: safeTimeMs,
      parSeconds: this.parSeconds,
      collectedCoins: this.collectedCoins,
      totalCoins: this.totalCoins,
      collectionRate: Number(collectionRate.toFixed(4)),
      deaths: this.deaths,
      maxCombo: this.comboManager.getSnapshot().maxCount,
      stars,
      starBreakdown: [completedStar, collectionStar, masteryStar],
      isNewRecord,
      previousRecord: this.previousRecord,
    };

    this.settlement = settlement;
    this.failureSummary = null;

    if (isNewRecord && this.previousRecord !== null) {
      this.events?.emit('record:broken', {
        previous: this.previousRecord,
        current: this.score,
      });
    }

    return settlement;
  }

  public getHudSnapshot(): ScoreHudSnapshot {
    return {
      score: this.score,
      lastGain: this.lastGain,
      combo: this.comboManager.getSnapshot(),
      settlement: this.settlement,
      failureSummary: this.failureSummary,
    };
  }

  private resetRunState(windowMs: number): void {
    this.comboManager.reset(windowMs);
    this.processedCoinIds.clear();
    this.score = 0;
    this.lastGain = 0;
    this.collectedCoins = 0;
    this.deaths = 0;
    this.settlement = null;
    this.failureSummary = null;
  }
}
