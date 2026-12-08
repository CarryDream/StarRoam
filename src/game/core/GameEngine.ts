import { BUILTIN_LEVEL_CONFIGS } from '@/content/levels';
import {
  DEFAULT_PLAYER_PHYSICS_CONFIG,
  type BallTelemetry,
  type GroundContact,
  type InputFrame,
  type LevelEntityCounts,
  type LevelProgressSnapshot,
  type Vec3,
  type WorldAdapter,
} from '@/game/contracts';
import {
  CameraFollowController,
  InputSystem,
  LevelManager,
  PlayerController,
  type LevelCompletionFact,
} from '@/game/systems';
import { GameClock } from './Clock';
import { EventBus } from './EventBus';

export interface GameEngineCallbacks {
  isSimulationActive: () => boolean;
  onTick?: (elapsedMs: number) => void;
  onProgressChanged?: () => void;
  onLevelCompleted?: (fact: LevelCompletionFact) => void;
}

const LANDING_IMPACT_THRESHOLD = 0.6;

/**
 * 引擎核心协调器（P3 集成 LevelManager 与配置驱动关卡闭环）：
 * - 统一管理 WorldAdapter 生命周期、DOM 与输入事件解绑、固定 60Hz 物理驱动
 * - 在固定步内依次执行：输入采样 -> 玩家物理 -> 运动学机关更新 -> Havok 步进 -> 关卡事件判定 -> 跟随相机
 */
export class GameEngine {
  private readonly world: WorldAdapter;
  private readonly clock: GameClock;
  private readonly events: EventBus;
  private readonly callbacks: GameEngineCallbacks;
  private readonly inputSystem: InputSystem;
  private readonly playerController: PlayerController;
  private readonly cameraController: CameraFollowController;
  private readonly levelManager: LevelManager;

  private initialized = false;
  private initializingPromise: Promise<void> | null = null;
  private loopRunning = false;
  private disposed = false;
  private domCleanups: Array<() => void> = [];
  private wasGrounded = false;
  private previousVelocityY = 0;
  private respawnCount = 0;
  private lastHorizontalSpeed = 0;

  public constructor(
    world: WorldAdapter,
    clock: GameClock,
    events: EventBus,
    callbacks: GameEngineCallbacks,
    initialLevels: readonly unknown[] = BUILTIN_LEVEL_CONFIGS,
  ) {
    this.world = world;
    this.clock = clock;
    this.events = events;
    this.callbacks = callbacks;
    this.inputSystem = new InputSystem();
    this.playerController = new PlayerController();
    this.cameraController = new CameraFollowController();
    this.levelManager = new LevelManager(initialLevels);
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

  public getInputListenerCount(): number {
    return this.inputSystem.getAttachedListenerCount();
  }

  public getRespawnCount(): number {
    return this.respawnCount;
  }

  public getLastHorizontalSpeed(): number {
    return Number(this.lastHorizontalSpeed.toFixed(3));
  }

  public getInputSnapshot(): InputFrame {
    return this.inputSystem.peekFrame();
  }

  public getCameraPosition(): Vec3 {
    const pos = this.cameraController.getCurrentPose().position;
    return [
      Number(pos[0].toFixed(3)),
      Number(pos[1].toFixed(3)),
      Number(pos[2].toFixed(3)),
    ];
  }

  public registerLevel(rawConfig: unknown): void {
    this.levelManager.registerLevel(rawConfig);
  }

  public listLevelIds(): string[] {
    return this.levelManager.listLevelIds();
  }

  public getLevelProgressSnapshot(): LevelProgressSnapshot | null {
    return this.levelManager.getProgressSnapshot();
  }

  public getLevelEntityCounts(): LevelEntityCounts {
    if (!this.initialized || this.disposed || !this.world.getLevelEntityCounts) {
      return { meshes: 0, bodies: 0 };
    }
    return this.world.getLevelEntityCounts();
  }

  public setTouchMove(x: number, z: number): void {
    if (this.disposed) {
      return;
    }
    this.inputSystem.setTouchMove(x, z);
  }

  public setTouchJump(pressed: boolean): void {
    if (this.disposed) {
      return;
    }
    this.inputSystem.setTouchJump(pressed);
  }

  public clearInput(): void {
    this.inputSystem.clear();
  }

  public async initializeAndLoad(levelId: string): Promise<void> {
    if (this.disposed) {
      return;
    }

    // 在初始化世界之前优先校验关卡存在性（针对配置驱动适配器）
    const hasConfiguredLevel = this.levelManager.hasLevel(levelId);
    if (!hasConfiguredLevel && this.world.loadLevelConfig) {
      // 触发明确未知关卡报错
      this.levelManager.getLevel(levelId);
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
      this.inputSystem.attach();
    }

    if (hasConfiguredLevel) {
      const level = this.levelManager.activateLevel(levelId);
      if (this.world.loadLevelConfig) {
        await this.world.loadLevelConfig(level);
      } else {
        await this.world.loadLevel(levelId);
      }
    } else {
      await this.world.loadLevel(levelId);
    }

    if (this.disposed) {
      return;
    }

    this.clock.reset();
    this.respawnCount = 0;
    this.lastHorizontalSpeed = 0;
    this.playerController.reset();
    this.inputSystem.clear();
    this.resetLandingTracker();
    this.snapCameraToBall();
    this.ensureRenderLoop();
    this.world.renderFrame();
  }

  public resetLevelEntities(): void {
    if (!this.initialized || this.disposed) {
      return;
    }
    this.levelManager.resetForRestart();
    this.world.resetEntities();
    this.clock.reset();
    this.respawnCount = 0;
    this.lastHorizontalSpeed = 0;
    this.playerController.reset();
    this.inputSystem.clear();
    this.resetLandingTracker();
    this.snapCameraToBall();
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
    this.inputSystem.detach();
    this.unbindDomListeners();

    if (this.loopRunning) {
      this.world.stopLoop();
      this.loopRunning = false;
    }

    this.world.dispose();
    this.initialized = false;
  }

  private respawnPlayer(): void {
    const spawn = this.levelManager.getActiveLevel()
      ? this.levelManager.getActiveRespawnPosition()
      : (this.world.getSpawnPosition?.() ?? [0, 1.5, 0]);

    if (this.world.teleportBall) {
      this.world.teleportBall(spawn);
    } else {
      this.world.resetEntities();
    }

    this.respawnCount += 1;
    this.lastHorizontalSpeed = 0;
    this.playerController.reset();
    this.inputSystem.clear();
    this.resetLandingTracker();
    this.snapCameraToBall();

    this.events.emit('player:respawned', {
      position: [...spawn],
      respawnCount: this.respawnCount,
    });
    this.callbacks.onProgressChanged?.();
  }

  private snapCameraToBall(): void {
    const telemetry = this.world.getBallTelemetry();
    const pose = this.cameraController.snapTo(
      telemetry.position,
      this.world.castCameraRay ? (from, to) => this.world.castCameraRay!(from, to) : undefined,
    );
    this.world.setCameraPose?.(pose);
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
          this.stepSimulation(fixedStepSec);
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

  private stepSimulation(fixedStepSec: number): void {
    if (!this.callbacks.isSimulationActive()) {
      return;
    }

    const input = this.inputSystem.sampleFrame();
    const ballBefore = this.world.getBallTelemetry();
    const ground: GroundContact = this.world.getGroundContact
      ? this.world.getGroundContact()
      : {
          grounded: ballBefore.grounded,
          normal: [0, 1, 0],
          distance: ballBefore.grounded
            ? DEFAULT_PLAYER_PHYSICS_CONFIG.ballRadius
            : Number.POSITIVE_INFINITY,
        };
    const fallY = this.levelManager.getActiveLevel()
      ? this.levelManager.getFallY()
      : (this.world.getFallY?.() ?? DEFAULT_PLAYER_PHYSICS_CONFIG.fallY);

    const stepResult = this.playerController.step(ballBefore, ground, input, fixedStepSec, fallY);
    this.lastHorizontalSpeed = stepResult.horizontalSpeed;

    if (stepResult.fell) {
      this.levelManager.recordFailure();
      const progress = this.levelManager.getActiveLevel()
        ? this.levelManager.computeProgress(ballBefore.position)
        : Math.max(0, Math.min(1, (ballBefore.position[2] + 6) / 36));
      this.events.emit('player:failed', {
        reason: 'fall',
        progress: Number(progress.toFixed(3)),
      });
      this.respawnPlayer();
      return;
    }

    if (this.world.applyBallImpulse) {
      this.world.applyBallImpulse(stepResult.impulse);
    }

    if (stepResult.jumped) {
      this.events.emit('player:jump', {
        timeMs: Math.round(this.clock.getElapsedMs()),
      });
    }

    // 物理步进前更新运动学机关目标姿态（如 spinner 旋转杆）
    this.world.updateLevelEntities?.(this.clock.getElapsedMs() / 1000);

    this.world.stepPhysics(fixedStepSec);
    this.checkLandingTransition();

    const ballAfter = this.world.getBallTelemetry();
    this.lastHorizontalSpeed = Math.hypot(
      ballAfter.linearVelocity[0],
      ballAfter.linearVelocity[2],
    );

    // 评估金币去重采集、检查点激活与终点幂等通关
    const evalResult = this.levelManager.evaluateStep(
      ballAfter.position,
      this.playerController.config.ballRadius,
      this.clock.getElapsedMs(),
    );

    let progressDirty = false;
    for (const coin of evalResult.collectedCoins) {
      progressDirty = true;
      this.world.markCoinCollected?.(coin.id);
      this.events.emit('coin:collected', coin);
    }
    for (const cpId of evalResult.reachedCheckpoints) {
      progressDirty = true;
      this.world.markCheckpointReached?.(cpId);
      this.events.emit('checkpoint:reached', { id: cpId });
    }
    if (progressDirty) {
      this.callbacks.onProgressChanged?.();
    }

    if (evalResult.completion) {
      this.callbacks.onLevelCompleted?.(evalResult.completion);
    }

    const cameraPose = this.cameraController.update(
      ballAfter.position,
      ballAfter.linearVelocity,
      fixedStepSec,
      this.world.castCameraRay ? (from, to) => this.world.castCameraRay!(from, to) : undefined,
    );
    this.world.setCameraPose?.(cameraPose);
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
        const hidden = document.hidden;
        this.clock.setHidden(hidden);
        if (hidden) {
          this.inputSystem.clear();
        }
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
