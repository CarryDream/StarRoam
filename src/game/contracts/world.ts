import type {
  CollapsingPlatformPhase,
  LevelConfig,
  LevelEntityCounts,
  PowerupKind,
} from './level';
import type { CameraPose, GroundContact } from './physics';
import type { QualityPreset, Vec3 } from './types';
import type { AssetLoadSummary, VisualRuntimeOptions } from './visual';

export interface BallTelemetry {
  position: Vec3;
  linearVelocity: Vec3;
  grounded: boolean;
}

export interface WorldLifecycleCounters {
  activeEngines: number;
  activeRenderLoops: number;
  activeSceneListeners: number;
}

export interface WorldAdapter {
  init(): Promise<void>;
  loadLevel(levelId: string): Promise<void>;
  loadLevelConfig?(level: LevelConfig): Promise<void>;
  updateLevelEntities?(elapsedSec: number): void;
  markCoinCollected?(coinId: string): void;
  setCoinVisualPosition?(coinId: string, position: Vec3): void;
  markPowerupCollected?(powerupId: string): void;
  resetPowerups?(): void;
  markCheckpointReached?(checkpointId: string): void;
  getLevelEntityCounts?(): LevelEntityCounts;
  setVisualSettings?(options: Partial<VisualRuntimeOptions>): void;
  triggerCoinEffect?(position: Vec3, comboCount: number): void;
  triggerJumpEffect?(position: Vec3): void;
  triggerLandEffect?(position: Vec3, impact: number): void;
  triggerCollisionSparks?(position: Vec3, impact: number): void;
  triggerHazardEffect?(position: Vec3): void;
  triggerPortalEffect?(from: Vec3, to: Vec3): void;
  triggerCheckpointEffect?(position: Vec3): void;
  triggerComboVisual?(count: number, multiplier: number): void;
  triggerGoalCelebration?(position: Vec3): void;
  triggerBoostPadEffect?(padId: string, position: Vec3, direction: [number, number]): void;
  triggerJumpPadEffect?(padId: string, position: Vec3): void;
  triggerBumperEffect?(bumperId: string, position: Vec3): void;
  triggerDashEffect?(position: Vec3, direction: [number, number]): void;
  triggerPowerupEffect?(type: PowerupKind, position: Vec3): void;
  triggerShieldBreakEffect?(position: Vec3): void;
  syncBallPowerupAuras?(magnetActive: boolean, shieldActive: boolean): void;
  syncCollapsingPlatform?(
    platformId: string,
    phase: CollapsingPlatformPhase,
    phaseProgress: number,
  ): void;
  updateCameraSpeedFov?(horizontalSpeed: number, dashBoostActive?: boolean): void;
  getAssetLoadSummary?(): AssetLoadSummary;
  resetEntities(): void;
  stepPhysics(fixedStepSec: number): void;
  renderFrame(): void;
  startLoop(onFrame: (rawDeltaMs: number) => void): void;
  stopLoop(): void;
  resize(): void;
  getBallTelemetry(): BallTelemetry;
  applyBallImpulse?(impulse: Vec3): void;
  teleportBall?(position: Vec3): void;
  getGroundContact?(): GroundContact;
  getSpawnPosition?(): Vec3;
  getFallY?(): number;
  castCameraRay?(from: Vec3, to: Vec3): Vec3 | null;
  setCameraPose?(pose: CameraPose): void;
  setQualityPreset?(preset: QualityPreset): void;
  setReducedMotion?(reduced: boolean): void;
  setBallSkin?(skinId: string): void;
  setGuardrailAssist?(enabled: boolean): void;
  setTitleOrbitMode?(active: boolean): void;
  setGhostPose?(position: Vec3 | null): void;
  dispose(): void;
}

export type PhysicsRuntimeLoader = () => Promise<unknown>;

export interface WorldAdapterOptions {
  loadPhysicsRuntime?: PhysicsRuntimeLoader;
  maxDevicePixelRatio?: number;
}
