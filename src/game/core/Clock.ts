export interface GameClockOptions {
  fixedStepHz?: number;
  maxFrameDeltaMs?: number;
  maxSubSteps?: number;
}

export const DEFAULT_FIXED_STEP_HZ = 60;
export const DEFAULT_MAX_FRAME_DELTA_MS = 100;
export const DEFAULT_MAX_SUB_STEPS = 4;

/**
 * 固定步长游戏时钟：
 * - 分离真实帧耗时与模拟游戏时间
 * - 暂停与页面切后台时不累计模拟时间，恢复时不产生追帧跳变
 * - 限制单帧最大追帧步数，防止掉帧螺旋死亡
 */
export class GameClock {
  public readonly fixedStepHz: number;
  public readonly fixedStepSeconds: number;
  public readonly fixedStepMs: number;
  public readonly maxFrameDeltaMs: number;
  public readonly maxSubSteps: number;

  private elapsedMs = 0;
  private accumulatorMs = 0;
  private stepCount = 0;
  private paused = true;
  private hidden = false;

  public constructor(options: GameClockOptions = {}) {
    this.fixedStepHz = options.fixedStepHz ?? DEFAULT_FIXED_STEP_HZ;
    this.fixedStepSeconds = 1 / this.fixedStepHz;
    this.fixedStepMs = 1000 / this.fixedStepHz;
    this.maxFrameDeltaMs = options.maxFrameDeltaMs ?? DEFAULT_MAX_FRAME_DELTA_MS;
    this.maxSubSteps = options.maxSubSteps ?? DEFAULT_MAX_SUB_STEPS;
  }

  public getElapsedMs(): number {
    return this.elapsedMs;
  }

  public getStepCount(): number {
    return this.stepCount;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public isHidden(): boolean {
    return this.hidden;
  }

  public isRunning(): boolean {
    return !this.paused && !this.hidden;
  }

  public pause(): void {
    this.paused = true;
    this.accumulatorMs = 0;
  }

  public resume(): void {
    this.paused = false;
    this.accumulatorMs = 0;
  }

  public setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.accumulatorMs = 0;
    }
  }

  public reset(): void {
    this.elapsedMs = 0;
    this.accumulatorMs = 0;
    this.stepCount = 0;
  }

  public advance(rawDeltaMs: number, onFixedStep: (fixedStepSec: number) => void): number {
    if (!this.isRunning()) {
      return 0;
    }
    if (!Number.isFinite(rawDeltaMs) || rawDeltaMs <= 0) {
      return 0;
    }

    const clampedDeltaMs = Math.min(rawDeltaMs, this.maxFrameDeltaMs);
    this.accumulatorMs += clampedDeltaMs;

    let steps = 0;
    while (this.accumulatorMs >= this.fixedStepMs && steps < this.maxSubSteps) {
      this.accumulatorMs -= this.fixedStepMs;
      this.elapsedMs += this.fixedStepMs;
      this.stepCount += 1;
      steps += 1;
      onFixedStep(this.fixedStepSeconds);
    }

    // 达到追帧上限后直接丢弃剩余超额时间，避免恢复后物理暴走
    if (steps === this.maxSubSteps && this.accumulatorMs >= this.fixedStepMs) {
      this.accumulatorMs = 0;
    }

    return steps;
  }
}
