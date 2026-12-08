import { BALL_SKIN_PRESETS, type BallSkinPreset } from './artStyle';
import type { QualityPreset } from './types';

export interface QualityPresetProfile {
  readonly preset: QualityPreset;
  readonly maxDpr: number;
  readonly glowEnabled: boolean;
  readonly glowIntensity: number;
  readonly glowBlurKernel: number;
  readonly glowSamples: number;
  readonly trailEnabled: boolean;
  readonly trailLength: number;
  readonly particleBudget: number;
  readonly starCount: number;
  readonly decorAnimated: boolean;
}

export const QUALITY_PROFILES: Record<QualityPreset, QualityPresetProfile> = {
  low: {
    preset: 'low',
    maxDpr: 1.0,
    glowEnabled: false,
    glowIntensity: 0,
    glowBlurKernel: 16,
    glowSamples: 1,
    trailEnabled: false,
    trailLength: 14,
    particleBudget: 18,
    starCount: 280,
    decorAnimated: false,
  },
  medium: {
    preset: 'medium',
    maxDpr: 1.5,
    glowEnabled: true,
    glowIntensity: 0.48,
    glowBlurKernel: 24,
    glowSamples: 2,
    trailEnabled: true,
    trailLength: 26,
    particleBudget: 40,
    starCount: 520,
    decorAnimated: true,
  },
  high: {
    preset: 'high',
    maxDpr: 2.0,
    glowEnabled: true,
    glowIntensity: 0.58,
    glowBlurKernel: 36,
    glowSamples: 4,
    trailEnabled: true,
    trailLength: 36,
    particleBudget: 64,
    starCount: 820,
    decorAnimated: true,
  },
};

export interface VisualRuntimeOptions {
  quality: QualityPreset;
  reducedMotion: boolean;
  skinId: string;
}

export interface AssetLoadSummary {
  loadedIds: string[];
  fallbackIds: string[];
  missingCount: number;
}

export const DEFAULT_BALL_SKIN_ID = BALL_SKIN_PRESETS[0]!.id;

export function resolveBallSkinPreset(skinId: string): BallSkinPreset {
  return BALL_SKIN_PRESETS.find((preset) => preset.id === skinId) ?? BALL_SKIN_PRESETS[0]!;
}
