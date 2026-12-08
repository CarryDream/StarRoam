import {
  parseLevelConfig,
  type LevelConfig,
  type LevelProgressSnapshot,
  type Vec3,
} from '@/game/contracts';

export interface CollectedCoinFact {
  id: string;
  value: number;
  timeMs: number;
}

export interface LevelCompletionFact {
  timeMs: number;
  coins: number;
  deaths: number;
  score: number;
}

export interface LevelEvaluationResult {
  collectedCoins: CollectedCoinFact[];
  reachedCheckpoints: string[];
  completion: LevelCompletionFact | null;
}

/**
 * 纯算法关卡管理器（零引擎/零 React 依赖）：
 * - 负责 Zod 关卡校验与注册表管理
 * - 维护单局金币去重、检查点激活与重生点、死亡次数及幂等通关判定
 */
export class LevelManager {
  private readonly levels = new Map<string, LevelConfig>();

  private activeLevel: LevelConfig | null = null;
  private readonly collectedCoinIds = new Set<string>();
  private readonly reachedCheckpointIds = new Set<string>();
  private activeCheckpointId: string | null = null;
  private activeRespawnPosition: Vec3 = [0, 1.5, 0];
  private deaths = 0;
  private rawScore = 0;
  private completed = false;
  private currentProgress = 0;

  public constructor(initialConfigs: readonly unknown[] = []) {
    for (const raw of initialConfigs) {
      this.registerLevel(raw);
    }
  }

  public registerLevel(rawConfig: unknown): LevelConfig {
    const parsed = parseLevelConfig(rawConfig);
    this.levels.set(parsed.id, parsed);
    return parsed;
  }

  public hasLevel(levelId: string): boolean {
    return this.levels.has(levelId);
  }

  public getLevel(levelId: string): LevelConfig {
    const level = this.levels.get(levelId);
    if (!level) {
      throw new Error(
        `未知关卡 ID："${levelId}"（已注册关卡：${this.listLevelIds().join(', ') || '无'}）`,
      );
    }
    return level;
  }

  public listLevelIds(): string[] {
    return Array.from(this.levels.keys());
  }

  public activateLevel(levelId: string): LevelConfig {
    const level = this.getLevel(levelId);
    this.activeLevel = level;
    this.resetRunState();
    return level;
  }

  public getActiveLevel(): LevelConfig | null {
    return this.activeLevel;
  }

  public getActiveRespawnPosition(): Vec3 {
    return [...this.activeRespawnPosition];
  }

  public getFallY(): number {
    return this.activeLevel?.fallY ?? -12;
  }

  public isCompleted(): boolean {
    return this.completed;
  }

  public hasCollectedCoin(coinId: string): boolean {
    return this.collectedCoinIds.has(coinId);
  }

  public hasReachedCheckpoint(checkpointId: string): boolean {
    return this.reachedCheckpointIds.has(checkpointId);
  }

  public computeProgress(ballPosition: Vec3): number {
    const level = this.activeLevel;
    if (!level) {
      return 0;
    }
    const sx = level.spawn[0];
    const sz = level.spawn[2];
    const gx = level.goal.position[0];
    const gz = level.goal.position[2];
    const dx = gx - sx;
    const dz = gz - sz;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-6) {
      return 0;
    }
    const proj = ((ballPosition[0] - sx) * dx + (ballPosition[2] - sz) * dz) / lenSq;
    return Number(Math.max(0, Math.min(1, proj)).toFixed(3));
  }

  /**
   * 死亡或跌落重生：累加死亡次数，保留已收集金币、基础分与检查点进度
   */
  public recordFailure(): number {
    this.deaths += 1;
    return this.deaths;
  }

  /**
   * 关卡重开：清空已收集金币、检查点、死亡次数与通关状态，恢复起点出生点
   */
  public resetForRestart(): void {
    this.resetRunState();
  }

  public evaluateStep(
    ballPosition: Vec3,
    ballRadius: number,
    elapsedMs: number,
  ): LevelEvaluationResult {
    const level = this.activeLevel;
    if (!level || this.completed) {
      return {
        collectedCoins: [],
        reachedCheckpoints: [],
        completion: null,
      };
    }

    const collectedCoins: CollectedCoinFact[] = [];
    const reachedCheckpoints: string[] = [];
    const roundedTimeMs = Math.round(elapsedMs);
    this.currentProgress = this.computeProgress(ballPosition);

    // 1. 金币采集（严格按 ID 去重）
    for (const coin of level.coins) {
      if (this.collectedCoinIds.has(coin.id)) {
        continue;
      }
      const dist = distance3D(ballPosition, coin.position);
      if (dist <= coin.radius + ballRadius) {
        this.collectedCoinIds.add(coin.id);
        this.rawScore += coin.value;
        collectedCoins.push({
          id: coin.id,
          value: coin.value,
          timeMs: roundedTimeMs,
        });
      }
    }

    // 2. 检查点激活（去重并更新重生坐标）
    for (const cp of level.checkpoints) {
      if (this.reachedCheckpointIds.has(cp.id)) {
        continue;
      }
      const horizDist = Math.hypot(
        ballPosition[0] - cp.position[0],
        ballPosition[2] - cp.position[2],
      );
      const vertDist = Math.abs(ballPosition[1] - cp.position[1]);
      if (horizDist <= cp.radius && vertDist <= 2.2) {
        this.reachedCheckpointIds.add(cp.id);
        this.activeCheckpointId = cp.id;
        this.activeRespawnPosition = [
          cp.position[0] + cp.respawnOffset[0],
          cp.position[1] + cp.respawnOffset[1],
          cp.position[2] + cp.respawnOffset[2],
        ];
        reachedCheckpoints.push(cp.id);
      }
    }

    // 3. 终点传送门判定（严格幂等，仅触发一次）
    let completion: LevelCompletionFact | null = null;
    const goalDist = distance3D(ballPosition, level.goal.position);
    if (goalDist <= level.goal.radius + ballRadius) {
      this.completed = true;
      this.currentProgress = 1;
      completion = {
        timeMs: roundedTimeMs,
        coins: this.collectedCoinIds.size,
        deaths: this.deaths,
        score: this.rawScore,
      };
    }

    return {
      collectedCoins,
      reachedCheckpoints,
      completion,
    };
  }

  public getProgressSnapshot(): LevelProgressSnapshot | null {
    const level = this.activeLevel;
    if (!level) {
      return null;
    }
    return {
      levelId: level.id,
      levelName: level.name ?? level.id,
      collectedCoins: this.collectedCoinIds.size,
      totalCoins: level.coins.length,
      activeCheckpointId: this.activeCheckpointId,
      deaths: this.deaths,
      rawScore: this.rawScore,
      completed: this.completed,
      spawnPosition: [...this.activeRespawnPosition],
      progress: this.currentProgress,
      checkpointProgresses: level.checkpoints.map((cp) => this.computeProgress(cp.position)),
    };
  }

  private resetRunState(): void {
    this.collectedCoinIds.clear();
    this.reachedCheckpointIds.clear();
    this.activeCheckpointId = null;
    this.activeRespawnPosition = this.activeLevel ? [...this.activeLevel.spawn] : [0, 1.5, 0];
    this.deaths = 0;
    this.rawScore = 0;
    this.completed = false;
    this.currentProgress = 0;
  }
}

function distance3D(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
