export const STYLE_VERSION = '1.0.0' as const;

/**
 * 最新优先主视觉参考（来自 docs/StarRoam_Art_Assets_Recovered/README.md）：
 * 最新约定优先于旧文档中的视觉参考；严禁使用 07_drafts_not_for_production 或旧球体方案。
 */
export const MASTER_REFERENCE_PATH =
  'docs/StarRoam_Art_Assets_Recovered/02_asset_boards/星球漫游_蓝紫科幻素材总览.png' as const;

export const APPROVED_ASSET_REFERENCES = {
  overview:
    'docs/StarRoam_Art_Assets_Recovered/02_asset_boards/星球漫游_蓝紫科幻素材总览.png',
  ballFinal:
    'docs/StarRoam_Art_Assets_Recovered/03_ball/未来球形机器人界面设计板.png',
  trackStraight:
    'docs/StarRoam_Art_Assets_Recovered/04_individual_assets/科幻直线轨道模块设计图.png',
  coinPlanet:
    'docs/StarRoam_Art_Assets_Recovered/04_individual_assets/未来霓虹星球金币展示图.png',
  spinnerObstacle:
    'docs/StarRoam_Art_Assets_Recovered/04_individual_assets/科幻旋转机械障碍设计方案.png',
  goalPortal:
    'docs/StarRoam_Art_Assets_Recovered/04_individual_assets/科幻能量传送门模型展示板.png',
  gameplayMechanics:
    'docs/StarRoam_Art_Assets_Recovered/06_environment_mechanics/科幻星际玩法资产设计图.png',
} as const;

export const FORBIDDEN_REFERENCE_PATTERNS = [
  '07_drafts_not_for_production',
  '03_ball/霓虹科幻能量球概念设计.png',
  '03_ball/霓虹能量球科幻资产展示板.png',
  '03_ball/未来能量球_材质与变体图鉴.png',
  '03_ball/未来霓虹科幻球体展示图.png',
] as const;

export const CORE_ASSET_IDS = {
  ballCore: 'ball-core',
  trackStraight4m: 'track-straight-4m',
  platformRamp4m: 'platform-ramp-4m',
  platformMoving4m: 'platform-moving-4m',
  coinStar: 'coin-star',
  obstacleSpinner: 'obstacle-spinner',
  obstacleLaserGate: 'obstacle-laser-gate',
  checkpointBeacon: 'checkpoint-beacon',
  portalGoal: 'portal-goal',
  decorCrystalCluster: 'decor-crystal-cluster',
  decorFloatingIsland: 'decor-floating-island',
  decorStarArch: 'decor-star-arch',
} as const;

export type CoreAssetId = (typeof CORE_ASSET_IDS)[keyof typeof CORE_ASSET_IDS];

export const DECOR_ASSET_IDS = [
  CORE_ASSET_IDS.decorCrystalCluster,
  CORE_ASSET_IDS.decorFloatingIsland,
  CORE_ASSET_IDS.decorStarArch,
] as const;

export type DecorAssetId = (typeof DECOR_ASSET_IDS)[number];

export interface BallSkinPreset {
  id: string;
  label: string;
  energyHex: string;
  armorTintHex: string;
  glassTintHex: string;
}

/**
 * 6 款正式小球皮肤（来自 03_ball/未来球形机器人界面设计板.png）：
 * 统一复用 ball-core.glb 光滑透明外壳 + 蜂窝结构 + 四芒星核心，仅切换配色令牌。
 */
export const BALL_SKIN_PRESETS: readonly BallSkinPreset[] = [
  {
    id: 'classic-blue',
    label: '经典蓝',
    energyHex: '#39DFFF',
    armorTintHex: '#C8D8F5',
    glassTintHex: '#C8ECFF',
  },
  {
    id: 'nebula-violet',
    label: '星云紫',
    energyHex: '#B56BFF',
    armorTintHex: '#D4C8F5',
    glassTintHex: '#DFC8FF',
  },
  {
    id: 'energy-gold',
    label: '能量金',
    energyHex: '#FFD35A',
    armorTintHex: '#F0DEC0',
    glassTintHex: '#FFF0C8',
  },
  {
    id: 'aurora-green',
    label: '极光绿',
    energyHex: '#45E6A0',
    armorTintHex: '#C4EBD9',
    glassTintHex: '#C8FFE8',
  },
  {
    id: 'flame-red',
    label: '火焰红',
    energyHex: '#FF4E78',
    armorTintHex: '#E8C5D0',
    glassTintHex: '#FFD0DC',
  },
  {
    id: 'ice-white',
    label: '冰晶白',
    energyHex: '#B8F4FF',
    armorTintHex: '#E8F2FF',
    glassTintHex: '#EDF9FF',
  },
] as const;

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
  ballVisualDiameter: 0.9,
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
