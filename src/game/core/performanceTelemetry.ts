import type { PerformanceTelemetrySnapshot } from '@/game/contracts';

export const DEFAULT_PERFORMANCE_SAMPLE_CAPACITY = 240;
export const MAX_VALID_FRAME_DELTA_MS = 500;

interface PerformanceMemoryLike {
  usedJSHeapSize?: number;
}

interface PerformanceWithMemory {
  memory?: PerformanceMemoryLike;
}

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

function readJsHeapUsedMb(): number | null {
  if (typeof performance === 'undefined') {
    return null;
  }
  const usedBytes = (performance as PerformanceWithMemory).memory?.usedJSHeapSize;
  if (typeof usedBytes !== 'number' || !Number.isFinite(usedBytes) || usedBytes < 0) {
    return null;
  }
  return roundMetric(usedBytes / (1024 * 1024));
}

function nearestRankPercentile(sorted: Float64Array, count: number, ratio: number): number {
  if (count <= 0) {
    return 0;
  }
  const idx = Math.min(count - 1, Math.max(0, Math.ceil(count * ratio) - 1));
  return sorted[idx] ?? 0;
}

/**
 * 零分配环形缓冲区性能监控器：
 * - 预热后在渲染循环 `recordFrame` 期间零堆分配
 * - 自动过滤非有限值、<= 0ms 或 > 500ms 的后台切换尖峰，防止污染 P95
 * - 同步追踪首关加载时长、最近关卡加载耗时、关卡切换次数及可选 JS 堆内存
 */
export class PerformanceMonitor {
  private readonly capacity: number;
  private readonly samples: Float64Array;
  private readonly sortedScratch: Float64Array;

  private writeIndex = 0;
  private count = 0;
  private lastLoadDurationMs = 0;
  private initialLoadDurationMs: number | null = null;
  private levelSwitchCount = 0;

  public constructor(capacity: number = DEFAULT_PERFORMANCE_SAMPLE_CAPACITY) {
    const normalizedCapacity = Number.isFinite(capacity)
      ? Math.max(1, Math.floor(capacity))
      : DEFAULT_PERFORMANCE_SAMPLE_CAPACITY;
    this.capacity = normalizedCapacity;
    this.samples = new Float64Array(normalizedCapacity);
    this.sortedScratch = new Float64Array(normalizedCapacity);
  }

  public recordFrame(rawDeltaMs: number): void {
    if (
      !Number.isFinite(rawDeltaMs) ||
      rawDeltaMs <= 0 ||
      rawDeltaMs > MAX_VALID_FRAME_DELTA_MS
    ) {
      return;
    }

    this.samples[this.writeIndex] = rawDeltaMs;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count += 1;
    }
  }

  public recordLoadDuration(durationMs: number, isSwitch: boolean): void {
    if (!Number.isFinite(durationMs) || durationMs < 0) {
      return;
    }

    const normalized = roundMetric(durationMs);
    this.lastLoadDurationMs = normalized;
    if (this.initialLoadDurationMs === null) {
      this.initialLoadDurationMs = normalized;
    }
    if (isSwitch) {
      this.levelSwitchCount += 1;
    }
  }

  public reset(): void {
    this.writeIndex = 0;
    this.count = 0;
    this.samples.fill(0);
  }

  public getSnapshot(): PerformanceTelemetrySnapshot {
    if (this.count === 0) {
      return {
        sampleCount: 0,
        frameTimeAvgMs: 0,
        frameTimeP50Ms: 0,
        frameTimeP95Ms: 0,
        frameTimeMaxMs: 0,
        estimatedFps: 0,
        lastLoadDurationMs: this.lastLoadDurationMs,
        initialLoadDurationMs: this.initialLoadDurationMs,
        levelSwitchCount: this.levelSwitchCount,
        jsHeapUsedMb: readJsHeapUsedMb(),
      };
    }

    let sum = 0;
    for (let i = 0; i < this.count; i += 1) {
      const sample = this.samples[i] ?? 0;
      this.sortedScratch[i] = sample;
      sum += sample;
    }

    const sorted = this.sortedScratch.subarray(0, this.count);
    sorted.sort();

    const frameTimeAvgMs = roundMetric(sum / this.count);
    const frameTimeP50Ms = roundMetric(nearestRankPercentile(sorted, this.count, 0.5));
    const frameTimeP95Ms = roundMetric(nearestRankPercentile(sorted, this.count, 0.95));
    const frameTimeMaxMs = roundMetric(sorted[this.count - 1] ?? 0);
    const estimatedFps = frameTimeAvgMs > 0 ? Math.round(1000 / frameTimeAvgMs) : 0;

    return {
      sampleCount: this.count,
      frameTimeAvgMs,
      frameTimeP50Ms,
      frameTimeP95Ms,
      frameTimeMaxMs,
      estimatedFps,
      lastLoadDurationMs: this.lastLoadDurationMs,
      initialLoadDurationMs: this.initialLoadDurationMs,
      levelSwitchCount: this.levelSwitchCount,
      jsHeapUsedMb: readJsHeapUsedMb(),
    };
  }
}
