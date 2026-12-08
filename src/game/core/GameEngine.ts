import type { BallTelemetry, WorldAdapter } from '@/game/contracts';
import { GameClock } from './Clock';
import { EventBus } from './EventBus';

export interface GameEngineCallbacks {
  isSimulationActive: () => boolean;
  onTick?: (elapsedMs: number) => void;
}

const LANDING_IMPACT_THRESHOLD = 0.6;

/**
 * 引擎核心协调器：
 * - 统一管理 WorldAdapter 生命周期、DOM 事件解绑与固定 60Hz 物理驱动
 * - 确保物理步进仅由此处触发，严禁重复推进
 */
export class GameEngine {
  private readonly world: WorldAdapter;
  private readonly clock: GameClock;
  private readonly events: EventBus;
  private readonly callbacks: GameEngineCallbacks;

  private initialized = false;
  private initializingPromise: Promise<void> | null = null;
  private loopRunning = false;
  private disposed = false;
  private domCleanups: Array<() => void> = [];
  private wasGrounded = false;
  private previousVelocityY = 0;

  public constructor(
    world: WorldAdapter,
    clock: GameClock,
    events: EventBus,
    callbacks: GameEngineCallbacks,
  ) {
    this.world = world;
    this.clock = clock;
    this.events = events;
    this.callbacks = callbacks;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public getDomListenerCount(): number {
    return this.domCleanups.length;
  }

  public async initializeAndLoad(levelId: string): Promise<void> {
    if (this.disposed) {
      return;
    }

    if (!this.initialized) {
      if (!this.initializingPromise) {
        this.initializingPromise = this.world.init().finally(() => {
          this.initializingPromise = null;
        });
      }

      await this.initializingPromise;

      if (this.disposed) {
        this.world.dispose();
        return;
      }

      this.initialized = true;
      this.bindDomListeners();
    }

    await this.world.loadLevel(levelId);
    if (this.disposed) {
      return;
    }

    this.clock.reset();
    this.resetLandingTracker();
    this.ensureRenderLoop();
    this.world.renderFrame();
  }

  public resetLevelEntities(): void {
    if (!this.initialized || this.disposed) {
      return;
    }
    this.world.resetEntities();
    this.clock.reset();
    this.resetLandingTracker();
    this.world.renderFrame();
  }

  public getBallTelemetry(): BallTelemetry {
    if (!this.initialized || this.disposed) {
      return {
        position: [0, 0, 0],
        linearVelocity: [0, 0, 0],
        grounded: false,
      };
    }
    return this.world.getBallTelemetry();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.clock.pause();
    this.unbindDomListeners();

    if (this.loopRunning) {
      this.world.stopLoop();
      this.loopRunning = false;
    }

    this.world.dispose();
    this.initialized = false;
  }

  private resetLandingTracker(): void {
    const telemetry = this.world.getBallTelemetry();
    this.wasGrounded = telemetry.grounded;
    this.previousVelocityY = telemetry.linearVelocity[1];
  }

  private ensureRenderLoop(): void {
    if (this.loopRunning || this.disposed) {
      return;
    }
    this.loopRunning = true;
    this.world.startLoop((rawDeltaMs) => {
      if (this.disposed) {
        return;
      }

      if (this.callbacks.isSimulationActive()) {
        const steps = this.clock.advance(rawDeltaMs, (fixedStepSec) => {
          this.world.stepPhysics(fixedStepSec);
          this.checkLandingTransition();
        });
        if (steps > 0) {
          this.callbacks.onTick?.(this.clock.getElapsedMs());
        }
      }

      if (!this.clock.isHidden()) {
        this.world.renderFrame();
      }
    });
  }

  private checkLandingTransition(): void {
    const current = this.world.getBallTelemetry();
    if (!this.wasGrounded && current.grounded) {
      const impact = Math.abs(this.previousVelocityY);
      if (impact >= LANDING_IMPACT_THRESHOLD) {
        this.events.emit('player:land', {
          impact: Number(impact.toFixed(3)),
        });
      }
    }
    this.wasGrounded = current.grounded;
    this.previousVelocityY = current.linearVelocity[1];
  }

  private bindDomListeners(): void {
    if (this.domCleanups.length > 0) {
      return;
    }

    if (typeof window !== 'undefined') {
      const handleResize = () => {
        if (!this.disposed && this.initialized) {
          this.world.resize();
        }
      };
      window.addEventListener('resize', handleResize);
      this.domCleanups.push(() => window.removeEventListener('resize', handleResize));
    }

    if (typeof document !== 'undefined') {
      const handleVisibilityChange = () => {
        this.clock.setHidden(document.hidden);
      };
      this.clock.setHidden(document.hidden);
      document.addEventListener('visibilitychange', handleVisibilityChange);
      this.domCleanups.push(() =>
        document.removeEventListener('visibilitychange', handleVisibilityChange),
      );
    }
  }

  private unbindDomListeners(): void {
    for (const cleanup of this.domCleanups) {
      cleanup();
    }
    this.domCleanups = [];
  }
}
