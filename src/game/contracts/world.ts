import type { CameraPose, GroundContact } from './physics';
import type { Vec3 } from './types';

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
  dispose(): void;
}

export type PhysicsRuntimeLoader = () => Promise<unknown>;

export interface WorldAdapterOptions {
  loadPhysicsRuntime?: PhysicsRuntimeLoader;
  maxDevicePixelRatio?: number;
}
