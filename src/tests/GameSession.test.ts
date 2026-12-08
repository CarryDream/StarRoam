import { describe, expect, it, vi } from 'vitest';
import type { BallTelemetry, WorldAdapter } from '@/game/contracts';
import {
  GameSessionImpl,
  getWorldLifecycleCounters,
  trackActiveEngine,
  trackActiveRenderLoop,
  trackActiveSceneListener,
} from '@/game/core';

class SimulatedBallWorldAdapter implements WorldAdapter {
  public initCalls = 0;
  public stepCalls = 0;
  public renderCalls = 0;
  public disposeCalls = 0;
  public failInitRemaining: number;
  public initGate: { promise: Promise<void>; resolve: () => void } | null = null;
  public teleportBall?: (position: [number, number, number]) => void;

  private ballY = 3.2;
  private velY = 0;
  private grounded = false;
  private frameCallback: ((deltaMs: number) => void) | null = null;
  private releaseEngine: (() => void) | null = null;
  private releaseLoop: (() => void) | null = null;
  private releaseSceneListener: (() => void) | null = null;

  public constructor(options: { failInitCount?: number; holdInit?: boolean } = {}) {
    this.failInitRemaining = options.failInitCount ?? 0;
    if (options.holdInit) {
      let resolveFn = () => {};
      const promise = new Promise<void>((resolve) => {
        resolveFn = resolve;
      });
      this.initGate = { promise, resolve: resolveFn };
    }
  }

  public async init(): Promise<void> {
    this.initCalls += 1;
    if (this.initGate) {
      await this.initGate.promise;
    }
    if (this.failInitRemaining > 0) {
      this.failInitRemaining -= 1;
      throw new Error('Mock Havok WASM bootstrap failure');
    }
    this.releaseEngine = trackActiveEngine();
    this.releaseSceneListener = trackActiveSceneListener();
  }

  public async loadLevel(_levelId: string): Promise<void> {
    this.resetEntities();
  }

  public resetEntities(): void {
    this.ballY = 3.2;
    this.velY = 0;
    this.grounded = false;
  }

  public stepPhysics(fixedStepSec: number): void {
    this.stepCalls += 1;
    if (this.grounded) {
      return;
    }
    this.velY += -9.81 * fixedStepSec;
    this.ballY += this.velY * fixedStepSec;
    if (this.ballY <= 0.45) {
      this.ballY = 0.45;
      this.velY = 0;
      this.grounded = true;
    }
  }

  public renderFrame(): void {
    this.renderCalls += 1;
  }

  public startLoop(onFrame: (rawDeltaMs: number) => void): void {
    if (this.frameCallback) {
      return;
    }
    this.frameCallback = onFrame;
    this.releaseLoop = trackActiveRenderLoop();
  }

  public stopLoop(): void {
    this.frameCallback = null;
    this.releaseLoop?.();
    this.releaseLoop = null;
  }

  public tickHostFrame(rawDeltaMs: number): void {
    this.frameCallback?.(rawDeltaMs);
  }

  public resize(): void {}

  public getBallTelemetry(): BallTelemetry {
    return {
      position: [0, this.ballY, 0],
      linearVelocity: [0, this.velY, 0],
      grounded: this.grounded,
    };
  }

  public dispose(): void {
    this.disposeCalls += 1;
    this.stopLoop();
    this.releaseSceneListener?.();
    this.releaseSceneListener = null;
    this.releaseEngine?.();
    this.releaseEngine = null;
  }
}

describe('GameSessionImpl (P1 Lifecycle & State Machine)', () => {
  it('transitions phases, simulates ball drop to ground, pauses cleanly, and throttles snapshots', async () => {
    const world = new SimulatedBallWorldAdapter();
    const session = new GameSessionImpl({ world, snapshotThrottleMs: 100 });
    const snapshots: Array<{ phase: string; elapsedMs: number }> = [];
    const landEvents: number[] = [];

    session.subscribeSnapshot((snap) => {
      snapshots.push({ phase: snap.phase, elapsedMs: snap.elapsedMs });
    });
    session.events.on('player:land', ({ impact }) => landEvents.push(impact));

    expect(session.getPhase()).toBe('loading');
    await session.load('p1-sandbox');
    expect(session.getPhase()).toBe('ready');

    session.start();
    expect(session.getPhase()).toBe('playing');

    const snapshotCountBeforeRun = snapshots.length;

    // 推进 60 帧 (1000ms)，球应从 3.2m 自然落到 0.45m 地面
    for (let i = 0; i < 60; i += 1) {
      world.tickHostFrame(1000 / 60);
    }

    const telemetry = session.getDiagnostics().ball;
    expect(telemetry.grounded).toBe(true);
    expect(telemetry.position[1]).toBeCloseTo(0.45, 2);
    expect(landEvents.length).toBe(1);
    expect(landEvents[0]).toBeGreaterThan(5);

    // 验证 10Hz 快照节流（远低于 60Hz 每帧 setState）
    const snapshotUpdatesDuring1Sec = snapshots.length - snapshotCountBeforeRun;
    expect(snapshotUpdatesDuring1Sec).toBeGreaterThanOrEqual(8);
    expect(snapshotUpdatesDuring1Sec).toBeLessThanOrEqual(12);

    // 暂停后模拟步数与时钟绝对冻结
    session.pause();
    expect(session.getPhase()).toBe('paused');
    const stepCountAtPause = world.stepCalls;
    const elapsedAtPause = session.getSnapshot().elapsedMs;

    for (let i = 0; i < 20; i += 1) {
      world.tickHostFrame(16.67);
    }
    expect(world.stepCalls).toBe(stepCountAtPause);
    expect(session.getSnapshot().elapsedMs).toBe(elapsedAtPause);

    // 恢复后继续推进
    session.resume();
    expect(session.getPhase()).toBe('playing');
    world.tickHostFrame(17);
    expect(world.stepCalls).toBeGreaterThan(stepCountAtPause);

    session.dispose();
    expect(session.getPhase()).toBe('disposed');
    expect(getWorldLifecycleCounters()).toEqual({
      activeEngines: 0,
      activeRenderLoops: 0,
      activeSceneListeners: 0,
    });
  });

  it('surfaces initialization errors without silent fallback and recovers via retry()', async () => {
    const world = new SimulatedBallWorldAdapter({ failInitCount: 1 });
    const session = new GameSessionImpl({ world });
    const errorHandler = vi.fn();
    session.events.on('session:error', errorHandler);

    await session.load('p1-sandbox');
    expect(session.getPhase()).toBe('failed');
    expect(session.getSnapshot().errorMessage).toContain('Mock Havok WASM bootstrap failure');
    expect(errorHandler).toHaveBeenCalledTimes(1);
    expect(getWorldLifecycleCounters().activeEngines).toBe(0);

    await session.retry();
    expect(session.getPhase()).toBe('ready');
    expect(session.getSnapshot().errorMessage).toBeNull();
    expect(getWorldLifecycleCounters().activeEngines).toBe(1);
    expect(getWorldLifecycleCounters().activeRenderLoops).toBe(1);

    session.dispose();
    expect(getWorldLifecycleCounters().activeEngines).toBe(0);
    expect(getWorldLifecycleCounters().activeRenderLoops).toBe(0);
  });

  it('aborts cleanly if disposed while async physics initialization is still pending', async () => {
    const world = new SimulatedBallWorldAdapter({ holdInit: true });
    const session = new GameSessionImpl({ world });

    const loadPromise = session.load('p1-sandbox');
    session.dispose();
    world.initGate?.resolve();
    await loadPromise;

    expect(session.getPhase()).toBe('disposed');
    expect(getWorldLifecycleCounters()).toEqual({
      activeEngines: 0,
      activeRenderLoops: 0,
      activeSceneListeners: 0,
    });
  });

  it('repeats enter/run/dispose 10 times with zero leaked engines, loops, or listeners', async () => {
    for (let cycle = 0; cycle < 10; cycle += 1) {
      const world = new SimulatedBallWorldAdapter();
      const session = new GameSessionImpl({ world });
      const unsub = session.events.on('player:land', () => {});

      await session.load('p1-sandbox');
      session.start();
      world.tickHostFrame(17);

      const runningDiag = session.getDiagnostics();
      expect(runningDiag.lifecycle.activeEngines).toBe(1);
      expect(runningDiag.lifecycle.activeRenderLoops).toBe(1);
      expect(runningDiag.lifecycle.activeSceneListeners).toBe(1);
      expect(runningDiag.domListenerCount).toBe(2);
      expect(runningDiag.inputListenerCount).toBe(3);

      unsub();
      session.dispose();

      const disposedDiag = session.getDiagnostics();
      expect(disposedDiag.phase).toBe('disposed');
      expect(disposedDiag.eventListenerCount).toBe(0);
      expect(disposedDiag.domListenerCount).toBe(0);
      expect(disposedDiag.inputListenerCount).toBe(0);
      expect(disposedDiag.lifecycle).toEqual({
        activeEngines: 0,
        activeRenderLoops: 0,
        activeSceneListeners: 0,
      });
    }
  });

  it('clears input on pause and triggers fall detection + automatic respawn', async () => {
    const world = new SimulatedBallWorldAdapter();
    let forcedY: number | null = null;
    const origGetTelemetry = world.getBallTelemetry.bind(world);
    world.getBallTelemetry = () => {
      const base = origGetTelemetry();
      if (forcedY !== null) {
        return { ...base, position: [0, forcedY, 12], grounded: false };
      }
      return base;
    };
    world.teleportBall = () => {
      forcedY = null;
      world.resetEntities();
    };

    const session = new GameSessionImpl({ world });
    const failedEvents: Array<{ reason: string }> = [];
    const respawnEvents: Array<{ respawnCount: number }> = [];
    session.events.on('player:failed', (e) => failedEvents.push(e));
    session.events.on('player:respawned', (e) => respawnEvents.push(e));

    await session.load('p2-sandbox');
    session.start();

    session.setTouchMove(0, 1);
    expect(session.getDiagnostics().input.z).toBe(1);

    session.pause();
    expect(session.getDiagnostics().input).toEqual({ x: 0, z: 0, jumpPressed: false });

    session.resume();
    forcedY = -13;
    world.tickHostFrame(17);

    expect(failedEvents).toHaveLength(1);
    expect(failedEvents[0]?.reason).toBe('fall');
    expect(respawnEvents).toHaveLength(1);
    expect(respawnEvents[0]?.respawnCount).toBe(1);
    expect(session.getDiagnostics().respawnCount).toBe(1);

    session.dispose();
  });
});
