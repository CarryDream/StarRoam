export const STYLE_VERSION = '1.0.0' as const;

export const MASTER_REFERENCE_PATH = 'docs/references/hero.png' as const;

export const ART_PALETTE = {
  background: '#080D20',
  track: '#25334D',
  edge: '#39DFFF',
  accent: '#9165FF',
  reward: '#FFD35A',
  danger: '#FF456C',
  safe: '#45E6A0',
} as const;

export const SEMANTIC_LOCKED_COLORS = {
  reward: ART_PALETTE.reward,
  danger: ART_PALETTE.danger,
  safe: ART_PALETTE.safe,
} as const;

export const SCALE_STANDARDS = {
  unitMeters: 1,
  ballVisualDiameter: 1,
  ballPhysicsRadius: 0.45,
  trackWidth: 4,
  moduleLength: 4,
  gridStep: 0.5,
} as const;

export const CAMERA_DEFAULTS = {
  fovDegrees: 60,
  fovRadians: (60 * Math.PI) / 180,
  distance: 8,
  height: 4,
} as const;

export const MATERIAL_BOUNDS = {
  metallicRoughnessMin: 0.35,
  metallicRoughnessMax: 0.65,
  nonMetallicRoughnessMin: 0.6,
  nonMetallicRoughnessMax: 0.9,
} as const;

export const TRIANGLE_BUDGET = {
  ballMax: 2000,
  moduleMax: 1000,
  decorMax: 5000,
} as const;

export const THEME_WHITELIST_FIELDS = [
  'skyColors',
  'nebulaTint',
  'fogColor',
  'fogDensity',
  'decorAccents',
  'surfaceTint',
] as const;

export type ThemeWhitelistField = (typeof THEME_WHITELIST_FIELDS)[number];
