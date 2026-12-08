import type { FailReason } from './types';

export const DEFAULT_COMBO_WINDOW_MS = 2000;
export const MAX_COMBO_MULTIPLIER = 3;
export const STAR_COLLECTION_RATE_THRESHOLD = 0.8;

export const COMBO_THRESHOLDS = [3, 5, 10, 20, 30] as const;

export type ComboTier = 0 | 1 | 2 | 3 | 4 | 5;

export interface ComboTierRule {
  readonly minCount: number;
  readonly multiplier: number;
  readonly tier: ComboTier;
}

/**
 * 连击档位与倍率表：
 * - 3/5/10/20/30 连击触发五档奖励
 * - 倍率初值 1 / 1.2 / 1.5 / 2 / 3（达到阈值后立即应用于当前及后续金币，最高封顶 3）
 */
export const COMBO_TIER_RULES: readonly ComboTierRule[] = [
  { minCount: 0, multiplier: 1.0, tier: 0 },
  { minCount: 3, multiplier: 1.2, tier: 1 },
  { minCount: 5, multiplier: 1.5, tier: 2 },
  { minCount: 10, multiplier: 2.0, tier: 3 },
  { minCount: 20, multiplier: 3.0, tier: 4 },
  { minCount: 30, multiplier: 3.0, tier: 5 },
] as const;

export interface ComboSnapshot {
  count: number;
  multiplier: number;
  tier: ComboTier;
  maxCount: number;
  windowMs: number;
  remainingMs: number;
  remainingRatio: number;
}

export interface StarCriterion {
  id: 'completed' | 'collection' | 'mastery';
  earned: boolean;
  label: string;
  detail: string;
}

export interface LevelSettlement {
  levelId: string;
  levelName: string;
  score: number;
  timeMs: number;
  parSeconds: number;
  collectedCoins: number;
  totalCoins: number;
  collectionRate: number;
  deaths: number;
  maxCombo: number;
  stars: 0 | 1 | 2 | 3;
  starBreakdown: [StarCriterion, StarCriterion, StarCriterion];
  isNewRecord: boolean;
  previousRecord: number | null;
}

export interface FailureSummary {
  reason: FailReason;
  progress: number;
  score: number;
  collectedCoins: number;
  totalCoins: number;
  deaths: number;
  canContinueFromCheckpoint: boolean;
  activeCheckpointId: string | null;
}

export interface ScoreHudSnapshot {
  score: number;
  lastGain: number;
  combo: ComboSnapshot;
  settlement: LevelSettlement | null;
  failureSummary: FailureSummary | null;
}

export type RespawnMode = 'auto' | 'prompt';
