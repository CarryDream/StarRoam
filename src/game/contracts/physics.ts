import { CAMERA_DEFAULTS, SCALE_STANDARDS } from './artStyle';
import type { Vec3 } from './types';

export interface PlayerPhysicsConfig {
  ballRadius: number;
  mass: number;
  gravity: number;
  maxGroundSpeed: number;
  groundAcceleration: number;
  groundBraking: number;
  groundTurnBoost: number;
  airAcceleration: number;
  airDrag: number;
  jumpVelocity: number;
  jumpBufferMs: number;
  coyoteTimeMs: number;
  jumpCooldownMs: number;
  maxFallSpeed: number;
  fallY: number;
}

export const DEFAULT_PLAYER_PHYSICS_CONFIG: Readonly<PlayerPhysicsConfig> = {
  ballRadius: SCALE_STANDARDS.ballPhysicsRadius,
  mass: 1,
  gravity: 9.81,
  maxGroundSpeed: 7,
  groundAcceleration: 26,
  groundBraking: 22,
  groundTurnBoost: 1.45,
  airAcceleration: 11,
  airDrag: 0.8,
  jumpVelocity: 5,
  jumpBufferMs: 120,
  coyoteTimeMs: 100,
  jumpCooldownMs: 140,
  maxFallSpeed: 28,
  fallY: -12,
};

export interface GroundContact {
  grounded: boolean;
  normal: Vec3;
  distance: number;
  /** 脚下动态/移动平台的世界线速度（静态地面为 [0,0,0]），用于无打滑随车运动 */
  surfaceVelocity?: Vec3;
}

export const CAMERA_PRESET_IDS = ['standard', 'wide', 'racer'] as const;
export type CameraPresetId = (typeof CAMERA_PRESET_IDS)[number];
export const DEFAULT_CAMERA_PRESET: CameraPresetId = 'standard';

export interface CameraPose {
  position: Vec3;
  target: Vec3;
}

export interface CameraFollowConfig {
  distance: number;
  height: number;
  lookAheadDistance: number;
  targetHeightOffset: number;
  positionStiffness: number;
  targetStiffness: number;
  minHeightAboveTarget: number;
  collisionPadding: number;
  minDistance: number;
}

export const DEFAULT_CAMERA_FOLLOW_CONFIG: Readonly<CameraFollowConfig> = {
  distance: CAMERA_DEFAULTS.distance + 1.2,
  height: CAMERA_DEFAULTS.height + 0.35,
  lookAheadDistance: 2.35,
  targetHeightOffset: 0.78,
  positionStiffness: 9,
  targetStiffness: 12,
  minHeightAboveTarget: 1.0,
  collisionPadding: 0.35,
  minDistance: 2.2,
};
