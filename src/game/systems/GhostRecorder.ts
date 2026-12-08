import {
  MAX_GHOST_SAMPLES,
  type CheckpointSplitSnapshot,
  type LevelGhostRecord,
  type Vec3,
} from '@/game/contracts';

export const DEFAULT_GHOST_SAMPLE_INTERVAL_MS = 150;
export const GHOST_END_GRACE_MS = 400;

function roundCoord(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function sanitizeVec3(pos: Vec3): Vec3 {
  return [
    Number.isFinite(pos[0]) ? roundCoord(pos[0]) : 0,
    Number.isFinite(pos[1]) ? roundCoord(pos[1]) : 0,
    Number.isFinite(pos[2]) ? roundCoord(pos[2]) : 0,
  ];
}

function cloneGhostRecord(ghost: LevelGhostRecord): LevelGhostRecord {
  const samples = ghost.samples.slice(0, MAX_GHOST_SAMPLES).map(sanitizeVec3);
  const checkpointSplits: Record<string, number> = {};
  for (const [id, ms] of Object.entries(ghost.checkpointSplits ?? {})) {
    if (id && Number.isFinite(ms) && ms >= 0) {
      checkpointSplits[id] = Math.round(ms);
    }
  }
  return {
    timeMs: Number.isFinite(ghost.timeMs) && ghost.timeMs >= 0 ? Math.round(ghost.timeMs) : 0,
    sampleIntervalMs:
      Number.isFinite(ghost.sampleIntervalMs) && ghost.sampleIntervalMs > 0
        ? Math.round(ghost.sampleIntervalMs)
        : DEFAULT_GHOST_SAMPLE_INTERVAL_MS,
    samples,
    checkpointSplits,
  };
}

/**
 * 线性插值计算 PB 幽灵在任意仿真时刻的三维坐标：
 * - 无 PB 幽灵、样本为空或超过 `ghost.timeMs + 400ms` 尾缓冲时返回 null
 */
export function interpolateGhostPosition(
  ghost: LevelGhostRecord | null,
  elapsedMs: number,
): Vec3 | null {
  if (
    !ghost ||
    ghost.samples.length === 0 ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    elapsedMs > ghost.timeMs + GHOST_END_GRACE_MS
  ) {
    return null;
  }

  if (ghost.samples.length === 1) {
    const only = ghost.samples[0]!;
    return [only[0], only[1], only[2]];
  }

  const interval =
    Number.isFinite(ghost.sampleIntervalMs) && ghost.sampleIntervalMs > 0
      ? ghost.sampleIntervalMs
      : DEFAULT_GHOST_SAMPLE_INTERVAL_MS;
  const rawIndex = elapsedMs / interval;
  const idx0 = Math.floor(rawIndex);

  if (idx0 >= ghost.samples.length - 1) {
    const last = ghost.samples[ghost.samples.length - 1]!;
    return [last[0], last[1], last[2]];
  }

  const idx1 = idx0 + 1;
  const t = rawIndex - idx0;
  const a = ghost.samples[idx0]!;
  const b = ghost.samples[idx1]!;
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export interface GhostRecorderOptions {
  sampleIntervalMs?: number;
  maxSamples?: number;
}

/**
 * PB 幽灵轨迹采样器、线性回放插值器与检查点分段差值计算器（纯算法层，零 Babylon/React 依赖）：
 * - 每 150ms 记录一次 [x, y, z] 轨迹点，严格上限 2400 点防止存档膨胀
 * - 记录每个检查点的首次到达时刻并与 PB 分段对比输出 CheckpointSplitSnapshot
 */
export class GhostRecorder {
  private readonly sampleIntervalMs: number;
  private readonly maxSamples: number;

  private playbackGhost: LevelGhostRecord | null = null;
  private recordedSamples: Vec3[] = [];
  private recordedSplits: Record<string, number> = {};
  private latestSplit: CheckpointSplitSnapshot | null = null;
  private lastCompletedGhost: LevelGhostRecord | null = null;
  private splitSeq = 0;

  public constructor(options: GhostRecorderOptions = {}) {
    this.sampleIntervalMs =
      options.sampleIntervalMs && options.sampleIntervalMs > 0
        ? Math.round(options.sampleIntervalMs)
        : DEFAULT_GHOST_SAMPLE_INTERVAL_MS;
    this.maxSamples =
      options.maxSamples && options.maxSamples > 0
        ? Math.min(Math.floor(options.maxSamples), MAX_GHOST_SAMPLES)
        : MAX_GHOST_SAMPLES;
  }

  public setPlaybackGhost(ghost: LevelGhostRecord | null): void {
    this.playbackGhost = ghost && ghost.samples.length > 0 ? cloneGhostRecord(ghost) : null;
  }

  public getPlaybackGhost(): LevelGhostRecord | null {
    return this.playbackGhost ? cloneGhostRecord(this.playbackGhost) : null;
  }

  public hasPlaybackGhost(): boolean {
    return this.playbackGhost !== null && this.playbackGhost.samples.length > 0;
  }

  public resetRun(): void {
    this.recordedSamples = [];
    this.recordedSplits = {};
    this.latestSplit = null;
    this.lastCompletedGhost = null;
  }

  public recordSample(elapsedMs: number, position: Vec3): boolean {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
      return false;
    }
    if (this.recordedSamples.length >= this.maxSamples) {
      return false;
    }
    const nextThresholdMs = this.recordedSamples.length * this.sampleIntervalMs;
    if (this.recordedSamples.length > 0 && elapsedMs < nextThresholdMs) {
      return false;
    }
    this.recordedSamples.push(sanitizeVec3(position));
    return true;
  }

  public recordCheckpoint(checkpointId: string, elapsedMs: number): CheckpointSplitSnapshot {
    const roundedElapsed = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? Math.round(elapsedMs) : 0;

    if (!Object.prototype.hasOwnProperty.call(this.recordedSplits, checkpointId)) {
      this.recordedSplits[checkpointId] = roundedElapsed;
    }

    const firstElapsed = this.recordedSplits[checkpointId] ?? roundedElapsed;
    const rawPb = this.playbackGhost?.checkpointSplits?.[checkpointId];
    const pbElapsedMs =
      typeof rawPb === 'number' && Number.isFinite(rawPb) && rawPb >= 0 ? Math.round(rawPb) : null;
    const deltaMs = pbElapsedMs !== null ? firstElapsed - pbElapsedMs : null;

    this.splitSeq += 1;
    this.latestSplit = {
      checkpointId,
      elapsedMs: firstElapsed,
      pbElapsedMs,
      deltaMs,
      seq: this.splitSeq,
    };
    return { ...this.latestSplit };
  }

  public samplePlaybackPosition(elapsedMs: number): Vec3 | null {
    return interpolateGhostPosition(this.playbackGhost, elapsedMs);
  }

  public finalizeRun(timeMs: number, fallbackPosition?: Vec3): LevelGhostRecord {
    if (this.recordedSamples.length === 0 && fallbackPosition) {
      this.recordedSamples.push(sanitizeVec3(fallbackPosition));
    }

    const record: LevelGhostRecord = {
      timeMs: Number.isFinite(timeMs) && timeMs >= 0 ? Math.round(timeMs) : 0,
      sampleIntervalMs: this.sampleIntervalMs,
      samples: this.recordedSamples.map((sample) => [sample[0], sample[1], sample[2]]),
      checkpointSplits: { ...this.recordedSplits },
    };
    this.lastCompletedGhost = record;
    return cloneGhostRecord(record);
  }

  public getLastCompletedGhost(): LevelGhostRecord | null {
    return this.lastCompletedGhost ? cloneGhostRecord(this.lastCompletedGhost) : null;
  }

  public getLatestSplit(): CheckpointSplitSnapshot | null {
    return this.latestSplit ? { ...this.latestSplit } : null;
  }

  public getRecordedSampleCount(): number {
    return this.recordedSamples.length;
  }
}
