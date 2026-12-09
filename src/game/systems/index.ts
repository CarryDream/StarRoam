export {
  GAMEPAD_STICK_DEADZONE,
  InputSystem,
  type GamepadActionCallbacks,
  type InputSystemOptions,
  type PollGamepadOptions,
} from './InputSystem';
export {
  DEFAULT_GHOST_SAMPLE_INTERVAL_MS,
  GHOST_END_GRACE_MS,
  GhostRecorder,
  interpolateGhostPosition,
  type GhostRecorderOptions,
} from './GhostRecorder';
export {
  DASH_BURST_SPEED,
  DASH_COOLDOWN_MS,
  DASH_DURATION_SEC,
  PlayerController,
  type PlayerStepResult,
} from './PlayerController';
export {
  CAMERA_FOLLOW_PRESETS,
  CameraFollowController,
  type CameraOcclusionRaycast,
} from './CameraFollowController';
export {
  DEFAULT_MAGNET_DURATION_SEC,
  LevelManager,
  MAGNET_ATTRACT_RADIUS_M,
  SHIELD_HAZARD_GRACE_SEC,
  type CollapsingPlatformSyncFact,
  type CollectedCoinFact,
  type CollectedPowerupFact,
  type LevelBoostPadTriggerFact,
  type LevelBumperHitFact,
  type LevelCompletionFact,
  type LevelEvaluationResult,
  type LevelHazardHitFact,
  type LevelJumpPadTriggerFact,
  type LevelPortalTriggerFact,
  type LevelShieldAbsorbedFact,
  type PulledCoinVisualFact,
} from './LevelManager';
export {
  computeBoostPadVelocity,
  computeBumperBounceVelocity,
  computeJumpPadVelocity,
  computeRampColliderSpec,
  createCollapsingPlatformState,
  evaluateLaserState,
  evaluateMovingPlatformTransform,
  isBallOnBoostPad,
  isBallOnCollapsingPlatform,
  isBallOnJumpPad,
  isBallTouchingActiveLaser,
  isBallTouchingBumper,
  normalizeDirection2D,
  resolveEffectiveGuardrails,
  stepCollapsingPlatformState,
  type BoostPadVelocityResult,
  type BumperBounceResult,
  type CollapsingPlatformState,
  type CollapsingPlatformStepResult,
  type LaserCycleState,
  type LaserPhase,
  type MovingPlatformKinematics,
  type RampColliderSpec,
} from './mechanismMath';
export {
  ComboManager,
  resolveComboRule,
  type ComboRecordResult,
} from './ComboManager';
export {
  ScoreManager,
  type CoinScoreAwardResult,
  type ScoreLevelContext,
} from './ScoreManager';
export {
  SAVE_NOTICES,
  SaveDataV1Schema,
  SaveDataV2Schema,
  SaveManager,
  clampTouchSensitivity,
  createDefaultSaveData,
  normalizeGhostRecord,
  normalizeSaveData,
  type SaveManagerOptions,
} from './SaveManager';
export {
  AchievementSystem,
  computeTotalEarnedStars,
  evaluateGrowthProgress,
  type AchievementSystemOptions,
  type GrowthEvaluationInput,
  type GrowthEvaluationResult,
} from './AchievementSystem';
