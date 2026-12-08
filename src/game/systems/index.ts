export { InputSystem } from './InputSystem';
export { PlayerController, type PlayerStepResult } from './PlayerController';
export {
  CameraFollowController,
  type CameraOcclusionRaycast,
} from './CameraFollowController';
export {
  LevelManager,
  type CollectedCoinFact,
  type LevelCompletionFact,
  type LevelEvaluationResult,
  type LevelHazardHitFact,
  type LevelPortalTriggerFact,
} from './LevelManager';
export {
  computeRampColliderSpec,
  evaluateLaserState,
  evaluateMovingPlatformTransform,
  isBallTouchingActiveLaser,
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
  createDefaultSaveData,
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
