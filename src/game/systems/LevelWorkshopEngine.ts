import {
  LevelConfigSchema,
  parseLevelConfig,
  type BoostPadConfig,
  type BoxPlatformConfig,
  type BumperObstacleConfig,
  type CheckpointConfig,
  type CoinConfig,
  type CollapsingPlatformConfig,
  type GuardrailSideMode,
  type JumpPadConfig,
  type LaserObstacleConfig,
  type LevelConfig,
  type MovingPlatformConfig,
  type ObstacleConfig,
  type PadConfig,
  type PlatformConfig,
  type PowerupConfig,
  type RampPlatformConfig,
  type SpinnerObstacleConfig,
  type Vec3,
  type WorkshopBlockType,
  type WorkshopValidationResult,
} from '@/game/contracts';

export const WORKSHOP_SHARE_CODE_PREFIX = 'SR1:' as const;
export const DEFAULT_WORKSHOP_GRID_SIZE = 0.5;
export const MAX_WORKSHOP_HISTORY = 40;

export type WorkshopTemplateId = 'starter-hyperway' | 'pinball-arena';

export interface WorkshopTemplateDescriptor {
  readonly id: WorkshopTemplateId;
  readonly name: string;
  readonly subtitle: string;
  readonly estimatedLengthM: number;
  readonly config: Readonly<LevelConfig>;
}

export interface WorkshopAddElementOptions {
  id?: string;
  gridSize?: number;
}

export interface WorkshopUpdateElementOptions {
  gridSize?: number;
}

export interface WorkshopElementPatch {
  position?: Vec3;
  size?: Vec3 | [number, number];
  rotation?: Vec3;
  yaw?: number;
  travel?: Vec3;
  periodSec?: number;
  phase?: number;
  dwellSharpness?: number;
  delaySec?: number;
  respawnSec?: number;
  friction?: number;
  restitution?: number;
  guardrails?: GuardrailSideMode;
  value?: number;
  radius?: number;
  armLength?: number;
  angularSpeed?: number;
  initialAngle?: number;
  armHeight?: number;
  armThickness?: number;
  hazard?: boolean;
  width?: number;
  height?: number;
  activeSec?: number;
  inactiveSec?: number;
  warningSec?: number;
  phaseOffsetSec?: number;
  bounceSpeed?: number;
  scoreValue?: number;
  cooldownMs?: number;
  direction?: [number, number];
  boostSpeed?: number;
  durationSec?: number;
  launchVelocityY?: number;
  forwardBoost?: [number, number];
  respawnOffset?: Vec3;
}

export interface WorkshopElementSummary {
  id: string;
  blockType: WorkshopBlockType;
  category: 'platform' | 'coin' | 'obstacle' | 'pad' | 'checkpoint' | 'powerup' | 'goal';
  position: Vec3;
  size?: Vec3 | [number, number];
  radius?: number;
}

export interface WorkshopHistory {
  past: LevelConfig[];
  present: LevelConfig;
  future: LevelConfig[];
  maxEntries: number;
}

function cloneLevelConfig(config: LevelConfig): LevelConfig {
  return JSON.parse(JSON.stringify(config)) as LevelConfig;
}

const STARTER_HYPERWAY_CONFIG: LevelConfig = parseLevelConfig({
  schemaVersion: 1,
  id: 'custom-starter-hyperway',
  name: '霓虹工坊起点',
  subtitle: '75m 护轨加速体验赛道',
  difficulty: 2,
  theme: 'orbit',
  spawn: [0, 1.5, 0],
  gravity: [0, -9.81, 0],
  fallY: -12,
  parSeconds: 45,
  comboWindowMs: 2600,
  platforms: [
    {
      id: 'ws-p1-launch',
      type: 'box',
      position: [0, -0.25, 12],
      size: [5.6, 0.5, 32],
      guardrails: 'both',
    },
    {
      id: 'ws-r1-climb',
      type: 'ramp',
      position: [0, 0, 33],
      size: [5.6, 2.0, 10],
      yaw: 0,
      guardrails: 'both',
    },
    {
      id: 'ws-p2-upper',
      type: 'box',
      position: [0, 1.75, 58],
      size: [6.0, 0.5, 40],
      guardrails: 'both',
    },
  ],
  pads: [
    {
      id: 'ws-pad-boost-1',
      type: 'boost',
      position: [0, 0, 10],
      size: [3.2, 4.5],
      direction: [0, 1],
      boostSpeed: 14.0,
      durationSec: 1.0,
      cooldownMs: 320,
    },
    {
      id: 'ws-pad-boost-2',
      type: 'boost',
      position: [0, 2.0, 52],
      size: [3.2, 4.5],
      direction: [0, 1],
      boostSpeed: 14.5,
      durationSec: 1.0,
      cooldownMs: 320,
    },
  ],
  obstacles: [],
  coins: [
    { id: 'ws-c1', position: [0, 0.75, 6], value: 100 },
    { id: 'ws-c2', position: [0, 0.75, 16], value: 100 },
    { id: 'ws-c3', position: [0, 0.75, 23], value: 100 },
    { id: 'ws-c4', position: [0, 1.75, 33], value: 120 },
    { id: 'ws-c5', position: [0, 2.75, 44], value: 100 },
    { id: 'ws-c6', position: [0, 2.75, 58], value: 120 },
    { id: 'ws-c7', position: [0, 2.75, 65], value: 150 },
    { id: 'ws-c8', position: [0, 2.75, 70], value: 150 },
  ],
  checkpoints: [
    {
      id: 'ws-cp1',
      position: [0, 2.5, 42],
      radius: 1.8,
      respawnOffset: [0, 1.0, 0],
    },
  ],
  portals: [],
  powerups: [
    {
      id: 'ws-pw-magnet-1',
      type: 'magnet',
      position: [0, 0.95, 8],
      durationSec: 5.5,
    },
  ],
  decorations: [
    {
      id: 'ws-d-arch-1',
      assetId: 'decor-star-arch',
      position: [0, 0, 18],
      scale: 1.15,
    },
    {
      id: 'ws-d-arch-2',
      assetId: 'decor-star-arch',
      position: [0, 2.0, 62],
      scale: 1.2,
    },
    {
      id: 'ws-d-island-1',
      assetId: 'decor-floating-island',
      position: [-13, 1.5, 35],
      rotation: [0, 0.5, 0],
      scale: 1.25,
    },
    {
      id: 'ws-d-crystal-1',
      assetId: 'decor-crystal-cluster',
      position: [6.5, 1.4, 72],
      rotation: [0, -0.4, 0],
      scale: 1.1,
    },
  ],
  goal: {
    position: [0, 3.1, 75],
    radius: 1.5,
  },
});

const PINBALL_ARENA_CONFIG: LevelConfig = parseLevelConfig({
  schemaVersion: 1,
  id: 'custom-pinball-arena',
  name: '霓虹弹球竞技场',
  subtitle: '65m 弹射柱与强化道具游乐场',
  difficulty: 3,
  theme: 'orbit',
  spawn: [0, 1.5, 0],
  gravity: [0, -9.81, 0],
  fallY: -12,
  parSeconds: 42,
  comboWindowMs: 2800,
  platforms: [
    {
      id: 'pa-p1-entry',
      type: 'box',
      position: [0, -0.25, 6],
      size: [5.6, 0.5, 20],
      guardrails: 'both',
    },
    {
      id: 'pa-p2-arena',
      type: 'box',
      position: [0, -0.25, 33],
      size: [10.4, 0.5, 34],
      guardrails: 'both',
    },
    {
      id: 'pa-p3-finish',
      type: 'box',
      position: [0, -0.25, 59],
      size: [6.0, 0.5, 18],
      guardrails: 'both',
    },
  ],
  pads: [
    {
      id: 'pa-pad-boost-1',
      type: 'boost',
      position: [0, 0, 10],
      size: [3.2, 4.2],
      direction: [0, 1],
      boostSpeed: 13.8,
      durationSec: 0.95,
      cooldownMs: 320,
    },
    {
      id: 'pa-pad-jump-1',
      type: 'jump',
      position: [0, 0, 46.5],
      radius: 1.4,
      launchVelocityY: 9.2,
      forwardBoost: [0, 3.2],
      cooldownMs: 380,
    },
  ],
  obstacles: [
    {
      id: 'pa-b1',
      type: 'bumper',
      position: [-2.5, 0, 24],
      radius: 0.9,
      bounceSpeed: 9.5,
      scoreValue: 120,
      cooldownMs: 260,
    },
    {
      id: 'pa-b2',
      type: 'bumper',
      position: [2.5, 0, 24],
      radius: 0.9,
      bounceSpeed: 9.5,
      scoreValue: 120,
      cooldownMs: 260,
    },
    {
      id: 'pa-b3',
      type: 'bumper',
      position: [0, 0, 32],
      radius: 1.0,
      bounceSpeed: 10.2,
      scoreValue: 150,
      cooldownMs: 260,
    },
    {
      id: 'pa-b4',
      type: 'bumper',
      position: [-2.6, 0, 40],
      radius: 0.9,
      bounceSpeed: 9.5,
      scoreValue: 120,
      cooldownMs: 260,
    },
    {
      id: 'pa-b5',
      type: 'bumper',
      position: [2.6, 0, 40],
      radius: 0.9,
      bounceSpeed: 9.5,
      scoreValue: 120,
      cooldownMs: 260,
    },
  ],
  coins: [
    { id: 'pa-c1', position: [0, 0.75, 6], value: 100 },
    { id: 'pa-c2', position: [-3.8, 0.75, 24], value: 120 },
    { id: 'pa-c3', position: [3.8, 0.75, 24], value: 120 },
    { id: 'pa-c4', position: [0, 0.75, 27.5], value: 150 },
    { id: 'pa-c5', position: [-3.5, 0.75, 32], value: 150 },
    { id: 'pa-c6', position: [3.5, 0.75, 32], value: 150 },
    { id: 'pa-c7', position: [-3.8, 0.75, 40], value: 120 },
    { id: 'pa-c8', position: [3.8, 0.75, 40], value: 120 },
    { id: 'pa-c9', position: [0, 0.75, 56], value: 150 },
    { id: 'pa-c10', position: [0, 0.75, 61], value: 150 },
  ],
  checkpoints: [
    {
      id: 'pa-cp1',
      position: [0, 0.5, 52],
      radius: 1.8,
      respawnOffset: [0, 1.0, 0],
    },
  ],
  portals: [],
  powerups: [
    {
      id: 'pa-pw-magnet-1',
      type: 'magnet',
      position: [0, 0.95, 18.5],
      durationSec: 5.5,
    },
    {
      id: 'pa-pw-shield-1',
      type: 'shield',
      position: [0, 0.95, 36.5],
      durationSec: 0,
    },
  ],
  decorations: [
    {
      id: 'pa-d-arch-1',
      assetId: 'decor-star-arch',
      position: [0, 0, 16.5],
      scale: 1.2,
    },
    {
      id: 'pa-d-island-1',
      assetId: 'decor-floating-island',
      position: [15.0, 1.2, 33],
      rotation: [0, -0.5, 0],
      scale: 1.3,
    },
    {
      id: 'pa-d-crystal-l',
      assetId: 'decor-crystal-cluster',
      position: [-6.8, -0.6, 63],
      rotation: [0, 0.35, 0],
      scale: 1.15,
    },
    {
      id: 'pa-d-crystal-r',
      assetId: 'decor-crystal-cluster',
      position: [6.8, -0.6, 63],
      rotation: [0, -0.35, 0],
      scale: 1.15,
    },
  ],
  goal: {
    position: [0, 1.1, 65],
    radius: 1.5,
  },
});

export const WORKSHOP_TEMPLATES: readonly WorkshopTemplateDescriptor[] = [
  {
    id: 'starter-hyperway',
    name: '霓虹工坊起点',
    subtitle: '75m 护轨加速体验赛道',
    estimatedLengthM: 75,
    config: STARTER_HYPERWAY_CONFIG,
  },
  {
    id: 'pinball-arena',
    name: '霓虹弹球竞技场',
    subtitle: '65m 弹射柱与强化道具游乐场',
    estimatedLengthM: 65,
    config: PINBALL_ARENA_CONFIG,
  },
] as const;

export function createWorkshopDraft(templateId: WorkshopTemplateId | string = 'starter-hyperway'): LevelConfig {
  const found =
    WORKSHOP_TEMPLATES.find((tpl) => tpl.id === templateId) ?? WORKSHOP_TEMPLATES[0]!;
  return cloneLevelConfig(found.config as LevelConfig);
}

export function snapToWorkshopGrid(
  value: number,
  gridSize: number = DEFAULT_WORKSHOP_GRID_SIZE,
): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const safeGrid =
    Number.isFinite(gridSize) && gridSize > 0 ? gridSize : DEFAULT_WORKSHOP_GRID_SIZE;
  const snapped = Math.round(value / safeGrid) * safeGrid;
  const rounded = Number(snapped.toFixed(4));
  return rounded === 0 ? 0 : rounded;
}

export function snapVec3ToWorkshopGrid(
  vec: Vec3,
  gridSize: number = DEFAULT_WORKSHOP_GRID_SIZE,
): Vec3 {
  return [
    snapToWorkshopGrid(vec[0], gridSize),
    snapToWorkshopGrid(vec[1], gridSize),
    snapToWorkshopGrid(vec[2], gridSize),
  ];
}

function collectAllEntityIds(draft: LevelConfig): Set<string> {
  const ids = new Set<string>(['goal']);
  for (const p of draft.platforms) ids.add(p.id);
  for (const c of draft.coins) ids.add(c.id);
  for (const o of draft.obstacles) ids.add(o.id);
  for (const pad of draft.pads) ids.add(pad.id);
  for (const cp of draft.checkpoints) ids.add(cp.id);
  for (const portal of draft.portals) ids.add(portal.id);
  for (const pw of draft.powerups) ids.add(pw.id);
  for (const decor of draft.decorations) ids.add(decor.id);
  return ids;
}

export function createWorkshopElementId(draft: LevelConfig, blockType: WorkshopBlockType): string {
  if (blockType === 'goal') {
    return 'goal';
  }
  const existing = collectAllEntityIds(draft);
  let index = 1;
  while (existing.has(`ws-${blockType}-${index}`)) {
    index += 1;
  }
  return `ws-${blockType}-${index}`;
}

export function addWorkshopElement(
  draft: LevelConfig,
  blockType: WorkshopBlockType,
  rawPosition: Vec3,
  options: WorkshopAddElementOptions = {},
): LevelConfig {
  const gridSize = options.gridSize ?? DEFAULT_WORKSHOP_GRID_SIZE;
  const position = snapVec3ToWorkshopGrid(rawPosition, gridSize);
  const next = cloneLevelConfig(draft);

  if (blockType === 'goal') {
    next.goal = {
      ...next.goal,
      position,
    };
    return next;
  }

  const existingIds = collectAllEntityIds(next);
  const requestedId = options.id?.trim().slice(0, 64);
  const id =
    requestedId && !existingIds.has(requestedId)
      ? requestedId
      : createWorkshopElementId(next, blockType);

  switch (blockType) {
    case 'box': {
      const box: BoxPlatformConfig = {
        id,
        type: 'box',
        position,
        size: [5.6, 0.5, 10],
        guardrails: 'both',
      };
      next.platforms.push(box);
      break;
    }
    case 'ramp': {
      const ramp: RampPlatformConfig = {
        id,
        type: 'ramp',
        position,
        size: [5.6, 2.0, 10],
        yaw: 0,
        guardrails: 'both',
      };
      next.platforms.push(ramp);
      break;
    }
    case 'moving': {
      const moving: MovingPlatformConfig = {
        id,
        type: 'moving',
        position,
        size: [4.8, 0.5, 5.0],
        travel: [0, 0, 4.0],
        periodSec: 5.6,
        phase: 0,
        dwellSharpness: 1.6,
        guardrails: 'both',
      };
      next.platforms.push(moving);
      break;
    }
    case 'collapsing': {
      const collapsing: CollapsingPlatformConfig = {
        id,
        type: 'collapsing',
        position,
        size: [5.0, 0.5, 4.2],
        guardrails: 'both',
        delaySec: 0.85,
        respawnSec: 3.2,
      };
      next.platforms.push(collapsing);
      break;
    }
    case 'coin': {
      const coin: CoinConfig = {
        id,
        position,
        value: 100,
        radius: 0.45,
      };
      next.coins.push(coin);
      break;
    }
    case 'spinner': {
      const spinner: SpinnerObstacleConfig = {
        id,
        type: 'spinner',
        position,
        armLength: 3.6,
        angularSpeed: 1.4,
        initialAngle: 0,
        armHeight: 0.45,
        armThickness: 0.35,
        hazard: false,
      };
      next.obstacles.push(spinner);
      break;
    }
    case 'laser': {
      const laser: LaserObstacleConfig = {
        id,
        type: 'laser',
        position,
        width: 4.4,
        height: 1.7,
        yaw: 0,
        activeSec: 1.6,
        inactiveSec: 2.6,
        warningSec: 0.7,
        phaseOffsetSec: 0,
      };
      next.obstacles.push(laser);
      break;
    }
    case 'bumper': {
      const bumper: BumperObstacleConfig = {
        id,
        type: 'bumper',
        position,
        radius: 0.9,
        bounceSpeed: 9.5,
        scoreValue: 100,
        cooldownMs: 260,
      };
      next.obstacles.push(bumper);
      break;
    }
    case 'boost': {
      const boost: BoostPadConfig = {
        id,
        type: 'boost',
        position,
        size: [3.2, 4.5],
        direction: [0, 1],
        boostSpeed: 14.0,
        durationSec: 1.0,
        cooldownMs: 320,
      };
      next.pads.push(boost);
      break;
    }
    case 'jump': {
      const jump: JumpPadConfig = {
        id,
        type: 'jump',
        position,
        radius: 1.4,
        launchVelocityY: 10.0,
        forwardBoost: [0, 4.0],
        cooldownMs: 380,
      };
      next.pads.push(jump);
      break;
    }
    case 'checkpoint': {
      const cp: CheckpointConfig = {
        id,
        position,
        radius: 1.7,
        respawnOffset: [0, 1.0, 0],
      };
      next.checkpoints.push(cp);
      break;
    }
    case 'magnet': {
      const magnet: PowerupConfig = {
        id,
        type: 'magnet',
        position,
        durationSec: 5.5,
      };
      next.powerups.push(magnet);
      break;
    }
    case 'shield': {
      const shield: PowerupConfig = {
        id,
        type: 'shield',
        position,
        durationSec: 0,
      };
      next.powerups.push(shield);
      break;
    }
  }

  return next;
}

function isVec3(value: unknown): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    typeof value[2] === 'number'
  );
}

function isVec2(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  );
}

function patchPlatform(
  platform: PlatformConfig,
  patch: WorkshopElementPatch,
  snappedPos?: Vec3,
): PlatformConfig {
  const basePatch: {
    position?: Vec3;
    size?: Vec3;
    friction?: number;
    restitution?: number;
    guardrails?: GuardrailSideMode;
  } = {
    ...(snappedPos ? { position: snappedPos } : {}),
    ...(isVec3(patch.size) ? { size: [...patch.size] as Vec3 } : {}),
    ...(patch.friction !== undefined ? { friction: patch.friction } : {}),
    ...(patch.restitution !== undefined ? { restitution: patch.restitution } : {}),
    ...(patch.guardrails !== undefined ? { guardrails: patch.guardrails } : {}),
  };

  if (platform.type === 'box') {
    return {
      ...platform,
      ...basePatch,
      ...(patch.rotation ? { rotation: [...patch.rotation] as Vec3 } : {}),
    };
  }
  if (platform.type === 'ramp') {
    return {
      ...platform,
      ...basePatch,
      ...(patch.yaw !== undefined ? { yaw: patch.yaw } : {}),
    };
  }
  if (platform.type === 'moving') {
    return {
      ...platform,
      ...basePatch,
      ...(patch.travel ? { travel: [...patch.travel] as Vec3 } : {}),
      ...(patch.periodSec !== undefined ? { periodSec: patch.periodSec } : {}),
      ...(patch.phase !== undefined ? { phase: patch.phase } : {}),
      ...(patch.dwellSharpness !== undefined ? { dwellSharpness: patch.dwellSharpness } : {}),
    };
  }
  return {
    ...platform,
    ...basePatch,
    ...(patch.delaySec !== undefined ? { delaySec: patch.delaySec } : {}),
    ...(patch.respawnSec !== undefined ? { respawnSec: patch.respawnSec } : {}),
  };
}

function patchObstacle(
  obstacle: ObstacleConfig,
  patch: WorkshopElementPatch,
  snappedPos?: Vec3,
): ObstacleConfig {
  if (obstacle.type === 'spinner') {
    return {
      ...obstacle,
      ...(snappedPos ? { position: snappedPos } : {}),
      ...(patch.armLength !== undefined ? { armLength: patch.armLength } : {}),
      ...(patch.angularSpeed !== undefined ? { angularSpeed: patch.angularSpeed } : {}),
      ...(patch.initialAngle !== undefined ? { initialAngle: patch.initialAngle } : {}),
      ...(patch.armHeight !== undefined ? { armHeight: patch.armHeight } : {}),
      ...(patch.armThickness !== undefined ? { armThickness: patch.armThickness } : {}),
      ...(patch.hazard !== undefined ? { hazard: patch.hazard } : {}),
    };
  }
  if (obstacle.type === 'laser') {
    return {
      ...obstacle,
      ...(snappedPos ? { position: snappedPos } : {}),
      ...(patch.width !== undefined ? { width: patch.width } : {}),
      ...(patch.height !== undefined ? { height: patch.height } : {}),
      ...(patch.yaw !== undefined ? { yaw: patch.yaw } : {}),
      ...(patch.activeSec !== undefined ? { activeSec: patch.activeSec } : {}),
      ...(patch.inactiveSec !== undefined ? { inactiveSec: patch.inactiveSec } : {}),
      ...(patch.warningSec !== undefined ? { warningSec: patch.warningSec } : {}),
      ...(patch.phaseOffsetSec !== undefined ? { phaseOffsetSec: patch.phaseOffsetSec } : {}),
    };
  }
  return {
    ...obstacle,
    ...(snappedPos ? { position: snappedPos } : {}),
    ...(patch.radius !== undefined ? { radius: patch.radius } : {}),
    ...(patch.bounceSpeed !== undefined ? { bounceSpeed: patch.bounceSpeed } : {}),
    ...(patch.scoreValue !== undefined ? { scoreValue: patch.scoreValue } : {}),
    ...(patch.cooldownMs !== undefined ? { cooldownMs: patch.cooldownMs } : {}),
  };
}

function patchPad(pad: PadConfig, patch: WorkshopElementPatch, snappedPos?: Vec3): PadConfig {
  if (pad.type === 'boost') {
    return {
      ...pad,
      ...(snappedPos ? { position: snappedPos } : {}),
      ...(isVec2(patch.size) ? { size: [...patch.size] as [number, number] } : {}),
      ...(patch.direction ? { direction: [...patch.direction] as [number, number] } : {}),
      ...(patch.boostSpeed !== undefined ? { boostSpeed: patch.boostSpeed } : {}),
      ...(patch.durationSec !== undefined ? { durationSec: patch.durationSec } : {}),
      ...(patch.cooldownMs !== undefined ? { cooldownMs: patch.cooldownMs } : {}),
    };
  }
  return {
    ...pad,
    ...(snappedPos ? { position: snappedPos } : {}),
    ...(patch.radius !== undefined ? { radius: patch.radius } : {}),
    ...(patch.launchVelocityY !== undefined ? { launchVelocityY: patch.launchVelocityY } : {}),
    ...(patch.forwardBoost ? { forwardBoost: [...patch.forwardBoost] as [number, number] } : {}),
    ...(patch.cooldownMs !== undefined ? { cooldownMs: patch.cooldownMs } : {}),
  };
}

export function updateWorkshopElement(
  draft: LevelConfig,
  elementId: string,
  patch: WorkshopElementPatch,
  options: WorkshopUpdateElementOptions = {},
): LevelConfig {
  const snappedPos = patch.position
    ? options.gridSize !== undefined
      ? snapVec3ToWorkshopGrid(patch.position, options.gridSize)
      : ([...patch.position] as Vec3)
    : undefined;

  if (elementId === 'goal') {
    const next = cloneLevelConfig(draft);
    next.goal = {
      ...next.goal,
      ...(snappedPos ? { position: snappedPos } : {}),
      ...(patch.radius !== undefined ? { radius: patch.radius } : {}),
    };
    return next;
  }

  const next = cloneLevelConfig(draft);

  const platformIdx = next.platforms.findIndex((item) => item.id === elementId);
  if (platformIdx >= 0) {
    next.platforms[platformIdx] = patchPlatform(next.platforms[platformIdx]!, patch, snappedPos);
    return next;
  }

  const coinIdx = next.coins.findIndex((item) => item.id === elementId);
  if (coinIdx >= 0) {
    const coin = next.coins[coinIdx]!;
    next.coins[coinIdx] = {
      ...coin,
      ...(snappedPos ? { position: snappedPos } : {}),
      ...(patch.value !== undefined ? { value: patch.value } : {}),
      ...(patch.radius !== undefined ? { radius: patch.radius } : {}),
    };
    return next;
  }

  const obstacleIdx = next.obstacles.findIndex((item) => item.id === elementId);
  if (obstacleIdx >= 0) {
    next.obstacles[obstacleIdx] = patchObstacle(next.obstacles[obstacleIdx]!, patch, snappedPos);
    return next;
  }

  const padIdx = next.pads.findIndex((item) => item.id === elementId);
  if (padIdx >= 0) {
    next.pads[padIdx] = patchPad(next.pads[padIdx]!, patch, snappedPos);
    return next;
  }

  const cpIdx = next.checkpoints.findIndex((item) => item.id === elementId);
  if (cpIdx >= 0) {
    const cp = next.checkpoints[cpIdx]!;
    next.checkpoints[cpIdx] = {
      ...cp,
      ...(snappedPos ? { position: snappedPos } : {}),
      ...(patch.radius !== undefined ? { radius: patch.radius } : {}),
      ...(patch.respawnOffset ? { respawnOffset: [...patch.respawnOffset] as Vec3 } : {}),
    };
    return next;
  }

  const pwIdx = next.powerups.findIndex((item) => item.id === elementId);
  if (pwIdx >= 0) {
    const pw = next.powerups[pwIdx]!;
    next.powerups[pwIdx] = {
      ...pw,
      ...(snappedPos ? { position: snappedPos } : {}),
      ...(patch.durationSec !== undefined ? { durationSec: patch.durationSec } : {}),
    };
    return next;
  }

  return draft;
}

export function deleteWorkshopElement(draft: LevelConfig, elementId: string): LevelConfig {
  if (!elementId || elementId === 'goal') {
    return draft;
  }

  const next = cloneLevelConfig(draft);
  const beforeCount =
    next.platforms.length +
    next.coins.length +
    next.obstacles.length +
    next.pads.length +
    next.checkpoints.length +
    next.powerups.length +
    next.portals.length +
    next.decorations.length;

  next.platforms = next.platforms.filter((item) => item.id !== elementId);
  next.coins = next.coins.filter((item) => item.id !== elementId);
  next.obstacles = next.obstacles.filter((item) => item.id !== elementId);
  next.pads = next.pads.filter((item) => item.id !== elementId);
  next.checkpoints = next.checkpoints.filter((item) => item.id !== elementId);
  next.powerups = next.powerups.filter((item) => item.id !== elementId);
  next.portals = next.portals.filter((item) => item.id !== elementId);
  next.decorations = next.decorations.filter((item) => item.id !== elementId);

  const afterCount =
    next.platforms.length +
    next.coins.length +
    next.obstacles.length +
    next.pads.length +
    next.checkpoints.length +
    next.powerups.length +
    next.portals.length +
    next.decorations.length;

  return afterCount === beforeCount ? draft : next;
}

export function listWorkshopElements(draft: LevelConfig): WorkshopElementSummary[] {
  const items: WorkshopElementSummary[] = [];

  for (const p of draft.platforms) {
    items.push({
      id: p.id,
      blockType: p.type,
      category: 'platform',
      position: [...p.position] as Vec3,
      size: [...p.size] as Vec3,
    });
  }
  for (const pad of draft.pads) {
    items.push({
      id: pad.id,
      blockType: pad.type,
      category: 'pad',
      position: [...pad.position] as Vec3,
      ...(pad.type === 'boost'
        ? { size: [...pad.size] as [number, number] }
        : { radius: pad.radius }),
    });
  }
  for (const o of draft.obstacles) {
    items.push({
      id: o.id,
      blockType: o.type,
      category: 'obstacle',
      position: [...o.position] as Vec3,
      ...(o.type === 'bumper' ? { radius: o.radius } : {}),
    });
  }
  for (const cp of draft.checkpoints) {
    items.push({
      id: cp.id,
      blockType: 'checkpoint',
      category: 'checkpoint',
      position: [...cp.position] as Vec3,
      radius: cp.radius,
    });
  }
  for (const pw of draft.powerups) {
    items.push({
      id: pw.id,
      blockType: pw.type,
      category: 'powerup',
      position: [...pw.position] as Vec3,
    });
  }
  for (const coin of draft.coins) {
    items.push({
      id: coin.id,
      blockType: 'coin',
      category: 'coin',
      position: [...coin.position] as Vec3,
      radius: coin.radius,
    });
  }
  items.push({
    id: 'goal',
    blockType: 'goal',
    category: 'goal',
    position: [...draft.goal.position] as Vec3,
    radius: draft.goal.radius,
  });

  return items;
}

export function validateWorkshopDraft(config: unknown): WorkshopValidationResult {
  const result = LevelConfigSchema.safeParse(config);
  if (!result.success) {
    const errors = result.error.issues.map((issue) => {
      const pathStr = issue.path.length > 0 ? issue.path.join('.') : 'root';
      return `[${pathStr}] ${issue.message}`;
    });
    return {
      valid: false,
      errors,
      config: null,
    };
  }
  return {
    valid: true,
    errors: [],
    config: result.data,
  };
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_DECODE_TABLE: ReadonlyMap<string, number> = new Map(
  Array.from(BASE64_ALPHABET).map((ch, idx) => [ch, idx]),
);

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1]! : 0;
    const b2 = hasB2 ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;

    out += BASE64_ALPHABET[(triple >>> 18) & 63];
    out += BASE64_ALPHABET[(triple >>> 12) & 63];
    if (hasB1) {
      out += BASE64_ALPHABET[(triple >>> 6) & 63];
    }
    if (hasB2) {
      out += BASE64_ALPHABET[triple & 63];
    }
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  if (!encoded || !/^[A-Za-z0-9\-_]+$/.test(encoded)) {
    return null;
  }
  const mod = encoded.length % 4;
  if (mod === 1) {
    return null;
  }
  const standard = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const outLength = Math.floor((standard.length * 3) / 4);
  const bytes = new Uint8Array(outLength);
  let byteIndex = 0;

  for (let i = 0; i < standard.length; i += 4) {
    const c0 = BASE64_DECODE_TABLE.get(standard[i]!);
    const c1 = BASE64_DECODE_TABLE.get(standard[i + 1]!);
    const c2 = i + 2 < standard.length ? BASE64_DECODE_TABLE.get(standard[i + 2]!) : 0;
    const c3 = i + 3 < standard.length ? BASE64_DECODE_TABLE.get(standard[i + 3]!) : 0;
    if (c0 === undefined || c1 === undefined || c2 === undefined || c3 === undefined) {
      return null;
    }
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes[byteIndex++] = (triple >>> 16) & 0xff;
    if (byteIndex < outLength) {
      bytes[byteIndex++] = (triple >>> 8) & 0xff;
    }
    if (byteIndex < outLength) {
      bytes[byteIndex++] = triple & 0xff;
    }
  }

  return bytes;
}

/**
 * 将已校验关卡配置编码为 UTF-8 Base64URL 分享码（前缀 `SR1:`）
 */
export function encodeLevelShareCode(config: LevelConfig): string {
  const validated = parseLevelConfig(config);
  const json = JSON.stringify(validated);
  const bytes = new TextEncoder().encode(json);
  return `${WORKSHOP_SHARE_CODE_PREFIX}${bytesToBase64Url(bytes)}`;
}

/**
 * 解码关卡分享码（兼容 `SR1:...` 与原始 JSON）并执行完整 Zod 校验
 */
export function decodeLevelShareCode(input: string): WorkshopValidationResult {
  const trimmed = typeof input === 'string' ? input.trim() : '';
  if (!trimmed) {
    return {
      valid: false,
      errors: ['分享码或关卡 JSON 不能为空'],
      config: null,
    };
  }

  let jsonText = trimmed;
  if (trimmed.startsWith(WORKSHOP_SHARE_CODE_PREFIX)) {
    const payload = trimmed.slice(WORKSHOP_SHARE_CODE_PREFIX.length).trim();
    const bytes = base64UrlToBytes(payload);
    if (!bytes) {
      return {
        valid: false,
        errors: ['分享码格式损坏：Base64URL 负载非法'],
        config: null,
      };
    }
    try {
      jsonText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return {
        valid: false,
        errors: ['分享码解码失败：UTF-8 字符序列损坏'],
        config: null,
      };
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      valid: false,
      errors: ['无法解析分享码或 JSON：请检查是否粘贴完整（支持 SR1: 分享码或合法关卡 JSON）'],
      config: null,
    };
  }

  return validateWorkshopDraft(parsed);
}

export function createWorkshopHistory(
  initialDraft: LevelConfig,
  maxEntries: number = MAX_WORKSHOP_HISTORY,
): WorkshopHistory {
  const safeMax = Number.isFinite(maxEntries) && maxEntries >= 1 ? Math.floor(maxEntries) : MAX_WORKSHOP_HISTORY;
  return {
    past: [],
    present: cloneLevelConfig(initialDraft),
    future: [],
    maxEntries: safeMax,
  };
}

export function pushWorkshopDraft(
  history: WorkshopHistory,
  nextDraft: LevelConfig,
): WorkshopHistory {
  const nextPast = [...history.past, cloneLevelConfig(history.present)];
  if (nextPast.length > history.maxEntries) {
    nextPast.splice(0, nextPast.length - history.maxEntries);
  }
  return {
    past: nextPast,
    present: cloneLevelConfig(nextDraft),
    future: [],
    maxEntries: history.maxEntries,
  };
}

export function undoWorkshop(history: WorkshopHistory): WorkshopHistory {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1]!;
  const nextPast = history.past.slice(0, -1);
  const nextFuture = [cloneLevelConfig(history.present), ...history.future].slice(
    0,
    history.maxEntries,
  );
  return {
    past: nextPast,
    present: cloneLevelConfig(previous),
    future: nextFuture,
    maxEntries: history.maxEntries,
  };
}

export function redoWorkshop(history: WorkshopHistory): WorkshopHistory {
  if (history.future.length === 0) {
    return history;
  }
  const nextPresent = history.future[0]!;
  const nextFuture = history.future.slice(1);
  const nextPast = [...history.past, cloneLevelConfig(history.present)];
  if (nextPast.length > history.maxEntries) {
    nextPast.splice(0, nextPast.length - history.maxEntries);
  }
  return {
    past: nextPast,
    present: cloneLevelConfig(nextPresent),
    future: nextFuture,
    maxEntries: history.maxEntries,
  };
}
