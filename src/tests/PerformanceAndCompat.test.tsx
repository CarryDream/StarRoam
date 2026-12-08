import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CAMERA_DEFAULTS,
  DEFAULT_CAMERA_FOLLOW_CONFIG,
  DEFAULT_PLAYER_PHYSICS_CONFIG,
  type BallTelemetry,
  type WorldAdapter,
} from '@/game/contracts';
import {
  CAMERA_FAR_CLIP,
  CAMERA_SPEED_MAX_FOV_BOOST_RAD,
  CAMERA_SPEED_MAX_LOOKAHEAD_LEAD_M,
  CAMERA_SPEED_MAX_LOOKAHEAD_LIFT_M,
  CAMERA_SPEED_MAX_PULLBACK_M,
  computeDynamicSightlineState,
} from '@/game/adapters/BabylonWorldAdapter';
import { GameSessionImpl, PerformanceMonitor } from '@/game/core';
import { CompatibilityFallback } from '@/app/components/CompatibilityFallback';
import { GamePage } from '@/app/pages/GamePage';

class TelemetryTestWorldAdapter implements WorldAdapter {
  private frameCallback: ((deltaMs: number) => void) | null = null;

  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}
  public resetEntities(): void {}
  public stepPhysics(): void {}
  public renderFrame(): void {}

  public startLoop(onFrame: (deltaMs: number) => void): void {
    this.frameCallback = onFrame;
  }

  public stopLoop(): void {
    this.frameCallback = null;
  }

  public resize(): void {}

  public getBallTelemetry(): BallTelemetry {
    return { position: [0, 0.5, 0], linearVelocity: [0, 0, 0], grounded: true };
  }

  public dispose(): void {
    this.stopLoop();
  }

  public emitFrame(deltaMs: number): void {
    this.frameCallback?.(deltaMs);
  }
}

describe('PerformanceMonitor (P9 Frame & Load Telemetry)', () => {
  it('returns zeroed snapshot when empty', () => {
    const monitor = new PerformanceMonitor();
    expect(monitor.getSnapshot()).toEqual({
      sampleCount: 0,
      frameTimeAvgMs: 0,
      frameTimeP50Ms: 0,
      frameTimeP95Ms: 0,
      frameTimeMaxMs: 0,
      estimatedFps: 0,
      lastLoadDurationMs: 0,
      initialLoadDurationMs: null,
      levelSwitchCount: 0,
      jsHeapUsedMb: null,
    });
  });

  it('computes exact Avg, P50, P95, Max and estimatedFps', () => {
    const monitor = new PerformanceMonitor();
    for (let i = 1; i <= 100; i += 1) {
      monitor.recordFrame(i);
    }

    const snap = monitor.getSnapshot();
    expect(snap.sampleCount).toBe(100);
    expect(snap.frameTimeAvgMs).toBe(50.5);
    expect(snap.frameTimeP50Ms).toBe(50);
    expect(snap.frameTimeP95Ms).toBe(95);
    expect(snap.frameTimeMaxMs).toBe(100);
    expect(snap.estimatedFps).toBe(Math.round(1000 / 50.5));
  });

  it('overwrites oldest entries in fixed-size ring buffer beyond 240 samples', () => {
    const monitor = new PerformanceMonitor();
    for (let i = 0; i < 240; i += 1) {
      monitor.recordFrame(40);
    }
    expect(monitor.getSnapshot().frameTimeAvgMs).toBe(40);
    expect(monitor.getSnapshot().sampleCount).toBe(240);

    for (let i = 0; i < 240; i += 1) {
      monitor.recordFrame(16);
    }
    const overwritten = monitor.getSnapshot();
    expect(overwritten.sampleCount).toBe(240);
    expect(overwritten.frameTimeAvgMs).toBe(16);
    expect(overwritten.frameTimeP50Ms).toBe(16);
    expect(overwritten.frameTimeP95Ms).toBe(16);
    expect(overwritten.frameTimeMaxMs).toBe(16);
    expect(overwritten.estimatedFps).toBe(63);
  });

  it('ignores non-finite, <= 0, and > 500ms background stall spikes', () => {
    const monitor = new PerformanceMonitor();
    monitor.recordFrame(Number.NaN);
    monitor.recordFrame(Number.POSITIVE_INFINITY);
    monitor.recordFrame(Number.NEGATIVE_INFINITY);
    monitor.recordFrame(0);
    monitor.recordFrame(-16);
    monitor.recordFrame(500.01);
    monitor.recordFrame(2400);

    expect(monitor.getSnapshot().sampleCount).toBe(0);

    monitor.recordFrame(16);
    monitor.recordFrame(20);
    monitor.recordFrame(500);
    monitor.recordFrame(999);

    const snap = monitor.getSnapshot();
    expect(snap.sampleCount).toBe(3);
    expect(snap.frameTimeP50Ms).toBe(20);
    expect(snap.frameTimeP95Ms).toBe(500);
    expect(snap.frameTimeMaxMs).toBe(500);
  });

  it('tracks initial load latency, last load latency, switch count, and resets frame samples cleanly', () => {
    const monitor = new PerformanceMonitor();
    monitor.recordLoadDuration(145.678, false);
    monitor.recordLoadDuration(62.4, true);
    monitor.recordLoadDuration(51.2, false);
    monitor.recordLoadDuration(73.1, true);

    monitor.recordFrame(16.67);
    monitor.recordFrame(16.67);

    let snap = monitor.getSnapshot();
    expect(snap.initialLoadDurationMs).toBe(145.68);
    expect(snap.lastLoadDurationMs).toBe(73.1);
    expect(snap.levelSwitchCount).toBe(2);
    expect(snap.sampleCount).toBe(2);

    monitor.reset();
    snap = monitor.getSnapshot();
    expect(snap.sampleCount).toBe(0);
    expect(snap.frameTimeAvgMs).toBe(0);
    expect(snap.estimatedFps).toBe(0);
    expect(snap.initialLoadDurationMs).toBe(145.68);
    expect(snap.levelSwitchCount).toBe(2);
  });

  it('exposes performance telemetry through GameSessionImpl.getDiagnostics()', async () => {
    const world = new TelemetryTestWorldAdapter();
    const session = new GameSessionImpl({ world });

    await session.load('orbit-01');
    session.start();

    world.emitFrame(16);
    world.emitFrame(16);
    world.emitFrame(20);
    world.emitFrame(1200); // ignored background spike

    await session.load('orbit-02');
    const diagnostics = session.getDiagnostics();

    expect(diagnostics.performance).toBeDefined();
    expect(diagnostics.performance?.sampleCount).toBe(3);
    expect(diagnostics.performance?.frameTimeP50Ms).toBe(16);
    expect(diagnostics.performance?.frameTimeMaxMs).toBe(20);
    expect(diagnostics.performance?.initialLoadDurationMs).not.toBeNull();
    expect(diagnostics.performance?.lastLoadDurationMs).toBeGreaterThanOrEqual(0);
    expect(diagnostics.performance?.levelSwitchCount).toBe(1);

    session.dispose();
  });
});

describe('CompatibilityFallback & GamePage Compatibility Gate (P9)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders missing WebGL2 status, warning heading, tips, and triggers recheck callback', () => {
    const onRecheck = vi.fn();
    render(
      <CompatibilityFallback
        capabilities={{ webgl2: false, wasm: true }}
        onRecheck={onRecheck}
      />,
    );

    const panel = screen.getByTestId('compat-fallback-panel');
    expect(panel).toBeInTheDocument();
    expect(panel).toHaveAttribute('role', 'alert');
    expect(screen.getByText('当前浏览器环境不支持 3D 物理运行')).toBeInTheDocument();
    expect(screen.getByTestId('compat-webgl2-status')).toHaveTextContent('WebGL2：不支持');
    expect(screen.getByTestId('compat-wasm-status')).toHaveTextContent('WebAssembly：支持');
    expect(screen.getByText(/硬件加速/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('compat-recheck-btn'));
    expect(onRecheck).toHaveBeenCalledTimes(1);
  });

  it('renders missing WebAssembly status accurately', () => {
    const onRecheck = vi.fn();
    render(
      <CompatibilityFallback
        capabilities={{ webgl2: true, wasm: false }}
        onRecheck={onRecheck}
      />,
    );

    expect(screen.getByTestId('compat-webgl2-status')).toHaveTextContent('WebGL2：支持');
    expect(screen.getByTestId('compat-wasm-status')).toHaveTextContent('WebAssembly：不支持');
  });

  it('renders compat-fallback-panel without mounting game-canvas when enforceCapabilitiesCheck is enabled in jsdom', async () => {
    const sessionFactory = vi.fn(
      () => new GameSessionImpl({ world: new TelemetryTestWorldAdapter() }),
    );

    const { unmount } = render(
      <GamePage enforceCapabilitiesCheck sessionFactory={sessionFactory} />,
    );

    expect(screen.getByTestId('compat-fallback-panel')).toBeInTheDocument();
    expect(screen.getByTestId('compat-webgl2-status')).toHaveTextContent('WebGL2：不支持');
    expect(screen.queryByTestId('game-canvas')).not.toBeInTheDocument();
    expect(sessionFactory).not.toHaveBeenCalled();

    // 模拟用户开启硬件加速并点击“重新检测环境”后恢复进入游戏画布
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(((contextId: string) => {
        if (contextId === 'webgl2') {
          return {} as WebGL2RenderingContext;
        }
        return null;
      }) as typeof HTMLCanvasElement.prototype.getContext);

    fireEvent.click(screen.getByTestId('compat-recheck-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('compat-fallback-panel')).not.toBeInTheDocument();
      expect(screen.getByTestId('game-canvas')).toBeInTheDocument();
    });
    expect(sessionFactory).toHaveBeenCalledTimes(1);
    expect(getContextSpy).toHaveBeenCalledWith('webgl2');

    unmount();
  });
});

describe('Extended Far-Distance Sightline & Speed-Reactive Camera FOV (Route A)', () => {
  it('configures camera far clip >= 600m and expanded follow/lookahead sightline framing', () => {
    expect(CAMERA_FAR_CLIP).toBeGreaterThanOrEqual(600);
    expect(DEFAULT_CAMERA_FOLLOW_CONFIG.distance).toBeGreaterThan(CAMERA_DEFAULTS.distance);
    expect(DEFAULT_CAMERA_FOLLOW_CONFIG.lookAheadDistance).toBeGreaterThanOrEqual(2.0);
    expect(DEFAULT_CAMERA_FOLLOW_CONFIG.targetHeightOffset).toBeGreaterThan(0.6);
  });

  it('scales speed-reactive FOV, pullback, and lookahead lift smoothly while locking static FOV under reducedMotion', () => {
    const idle = computeDynamicSightlineState(0, false);
    expect(idle).toEqual({
      fovRadians: CAMERA_DEFAULTS.fovRadians,
      pullbackZ: 0,
      targetLiftY: 0,
      targetLeadZ: 0,
    });

    const cruise = computeDynamicSightlineState(
      DEFAULT_PLAYER_PHYSICS_CONFIG.maxGroundSpeed * 0.5,
      false,
    );
    expect(cruise.fovRadians).toBeGreaterThan(CAMERA_DEFAULTS.fovRadians);
    expect(cruise.fovRadians).toBeLessThan(
      CAMERA_DEFAULTS.fovRadians + CAMERA_SPEED_MAX_FOV_BOOST_RAD,
    );
    expect(cruise.pullbackZ).toBeGreaterThan(0);
    expect(cruise.targetLiftY).toBeGreaterThan(0);
    expect(cruise.targetLeadZ).toBeGreaterThan(0);

    const topSpeed = computeDynamicSightlineState(
      DEFAULT_PLAYER_PHYSICS_CONFIG.maxGroundSpeed * 1.4,
      false,
    );
    expect(topSpeed.fovRadians).toBeCloseTo(
      CAMERA_DEFAULTS.fovRadians + CAMERA_SPEED_MAX_FOV_BOOST_RAD,
      6,
    );
    expect(topSpeed.pullbackZ).toBeCloseTo(CAMERA_SPEED_MAX_PULLBACK_M, 6);
    expect(topSpeed.targetLiftY).toBeCloseTo(CAMERA_SPEED_MAX_LOOKAHEAD_LIFT_M, 6);
    expect(topSpeed.targetLeadZ).toBeCloseTo(CAMERA_SPEED_MAX_LOOKAHEAD_LEAD_M, 6);

    // reducedMotion MUST strictly lock static FOV and disable pullback/horizon shifts at any speed
    const reduced = computeDynamicSightlineState(
      DEFAULT_PLAYER_PHYSICS_CONFIG.maxGroundSpeed,
      true,
    );
    expect(reduced).toEqual({
      fovRadians: CAMERA_DEFAULTS.fovRadians,
      pullbackZ: 0,
      targetLiftY: 0,
      targetLeadZ: 0,
    });
  });
});
