import {
  ENDLESS_THEME_CHOICES,
  parseLevelConfig,
  type CheckpointConfig,
  type CoinConfig,
  type DecorationConfig,
  type EndlessGeneratedCourse,
  type EndlessGenerateOptions,
  type EndlessThemeChoice,
  type LevelConfig,
  type ObstacleConfig,
  type PadConfig,
  type PlatformConfig,
  type PortalConfig,
  type PowerupConfig,
} from '@/game/contracts';

export const DEFAULT_ENDLESS_SECTOR_COUNT = 8;
export const MIN_ENDLESS_SECTOR_COUNT = 4;
export const MAX_ENDLESS_SECTOR_COUNT = 16;

type SectorKind =
  | 'boost-straight'
  | 'bumper-plaza'
  | 'jump-chasm'
  | 'collapsing-bridge'
  | 'sweeping-chicane'
  | 'laser-corridor'
  | 'spinner-arena'
  | 'sky-ramp'
  | 'moving-ferry'
  | 'warp-portal';

interface TrackCursor {
  x: number;
  topY: number;
  z: number;
  minTopY: number;
}

interface BuildContext {
  readonly theme: EndlessThemeChoice;
  readonly friction: number | undefined;
  readonly isZeroG: boolean;
  readonly rng: () => number;
  readonly platforms: PlatformConfig[];
  readonly coins: CoinConfig[];
  readonly obstacles: ObstacleConfig[];
  readonly pads: PadConfig[];
  readonly checkpoints: CheckpointConfig[];
  readonly portals: PortalConfig[];
  readonly powerups: PowerupConfig[];
  readonly decorations: DecorationConfig[];
  readonly cursor: TrackCursor;
  seq: number;
}

const THEME_META: Record<
  EndlessThemeChoice,
  {
    readonly title: string;
    readonly subtitle: string;
    readonly gravityY: number;
    readonly friction: number | undefined;
    readonly pool: readonly SectorKind[];
  }
> = {
  orbit: {
    title: '深空巡航',
    subtitle: '均衡机关 · 全速星际公路',
    gravityY: -9.81,
    friction: undefined,
    pool: [
      'boost-straight',
      'bumper-plaza',
      'jump-chasm',
      'collapsing-bridge',
      'sweeping-chicane',
      'laser-corridor',
      'spinner-arena',
      'sky-ramp',
      'moving-ferry',
      'warp-portal',
    ],
  },
  hyperway: {
    title: '霓虹超高速',
    subtitle: '密集加速带 · 极速护轨冲刺',
    gravityY: -9.81,
    friction: undefined,
    pool: [
      'boost-straight',
      'boost-straight',
      'sky-ramp',
      'jump-chasm',
      'bumper-plaza',
      'sweeping-chicane',
      'laser-corridor',
      'warp-portal',
      'collapsing-bridge',
      'spinner-arena',
    ],
  },
  crystal: {
    title: '水晶冰原',
    subtitle: '冰面低阻 · 碎裂步桥与护轨弯道',
    gravityY: -9.81,
    friction: 0.38,
    pool: [
      'collapsing-bridge',
      'collapsing-bridge',
      'sweeping-chicane',
      'sweeping-chicane',
      'boost-straight',
      'bumper-plaza',
      'jump-chasm',
      'laser-corridor',
      'moving-ferry',
      'sky-ramp',
    ],
  },
  zerog: {
    title: '失重星环',
    subtitle: '低重力飞跃 · 跃迁星门与空中浮桥',
    gravityY: -7.2,
    friction: undefined,
    pool: [
      'jump-chasm',
      'jump-chasm',
      'sky-ramp',
      'warp-portal',
      'moving-ferry',
      'boost-straight',
      'bumper-plaza',
      'collapsing-bridge',
      'spinner-arena',
      'laser-corridor',
    ],
  },
};

function r2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

function nextId(ctx: BuildContext, tag: string): string {
  ctx.seq += 1;
  return `el-${tag}-${ctx.seq}`;
}

function addBox(
  ctx: BuildContext,
  x: number,
  topY: number,
  startZ: number,
  width: number,
  length: number,
): void {
  ctx.platforms.push({
    id: nextId(ctx, 'box'),
    type: 'box',
    position: [r2(x), r2(topY - 0.25), r2(startZ + length * 0.5)],
    size: [r2(width), 0.5, r2(length)],
    ...(ctx.friction !== undefined ? { friction: ctx.friction } : {}),
    guardrails: 'both',
  });
  ctx.cursor.minTopY = Math.min(ctx.cursor.minTopY, topY);
}

function addCoin(ctx: BuildContext, x: number, y: number, z: number, value = 100): void {
  ctx.coins.push({
    id: nextId(ctx, 'coin'),
    position: [r2(x), r2(y), r2(z)],
    value,
    radius: 0.45,
  });
}

function addDecorForSector(ctx: BuildContext, sectorIndex: number, x: number, topY: number, z: number): void {
  const side = sectorIndex % 2 === 0 ? -1 : 1;
  ctx.decorations.push({
    id: nextId(ctx, 'island'),
    assetId: 'decor-floating-island',
    position: [r2(x + side * 14.5), r2(topY + 0.8), r2(z + 18)],
    rotation: [0, r2(side * 0.55), 0],
    scale: r2(1.18 + (sectorIndex % 3) * 0.1),
  });
  ctx.decorations.push({
    id: nextId(ctx, 'crystal'),
    assetId: 'decor-crystal-cluster',
    position: [r2(x - side * 7.2), r2(topY - 0.6), r2(z + 8)],
    rotation: [0, r2(-side * 0.45), 0],
    scale: r2(1.0 + (sectorIndex % 2) * 0.12),
  });
  if (sectorIndex % 2 === 0) {
    ctx.decorations.push({
      id: nextId(ctx, 'arch'),
      assetId: 'decor-star-arch',
      position: [r2(x), r2(topY), r2(z + 4.5)],
      scale: 1.15,
    });
  }
}

/**
 * 返回本地日历日期键（YYYY-MM-DD），作为每日挑战确定性种子
 */
export function getDailyEndlessDateKey(date: Date = new Date()): string {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const year = safeDate.getFullYear();
  const month = String(safeDate.getMonth() + 1).padStart(2, '0');
  const day = String(safeDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * FNV-1a + Murmur 混合哈希：将任意种子字符串或数字稳定映射为无符号 32 位整数
 */
export function hashSeedString(seed: string | number): number {
  const text = String(seed).trim() || 'STARROAM';
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/**
 * 确定性 Mulberry32 PRNG，返回 [0, 1) 均匀分布浮点数
 */
export function createMulberry32(seedUint32: number): () => number {
  let state = seedUint32 >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBoostStraightSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  const length = 44;
  addBox(ctx, x, topY, z, 5.6, length);

  const boostSpeed = ctx.theme === 'hyperway' ? 15.2 : 14.0;
  ctx.pads.push({
    id: nextId(ctx, 'boost'),
    type: 'boost',
    position: [r2(x), r2(topY), r2(z + 10)],
    size: [3.2, 4.5],
    direction: [0, 1],
    boostSpeed,
    durationSec: 1.05,
    cooldownMs: 320,
  });
  ctx.pads.push({
    id: nextId(ctx, 'boost'),
    type: 'boost',
    position: [r2(x), r2(topY), r2(z + 28)],
    size: [3.2, 4.5],
    direction: [0, 1],
    boostSpeed: r2(boostSpeed + 0.6),
    durationSec: 1.0,
    cooldownMs: 320,
  });

  if (ctx.rng() > 0.35) {
    ctx.powerups.push({
      id: nextId(ctx, 'magnet'),
      type: 'magnet',
      position: [r2(x), r2(topY + 0.95), r2(z + 6.5)],
      durationSec: 5.5,
    });
  }

  for (let i = 0; i < 5; i += 1) {
    addCoin(ctx, x, topY + 0.75, z + 14 + i * 6, i === 4 ? 150 : 100);
  }

  ctx.cursor.z = r2(z + length);
}

function buildBumperPlazaSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  addBox(ctx, x, topY, z, 5.8, 10);
  addBox(ctx, x, topY, z + 10, 9.8, 22);
  addBox(ctx, x, topY, z + 32, 5.8, 8);

  const bumperRows: Array<[number, number, number]> = [
    [-2.3, z + 15.5, 110],
    [2.3, z + 15.5, 110],
    [0, z + 21.0, 150],
    [-2.3, z + 26.5, 110],
    [2.3, z + 26.5, 110],
  ];
  for (const [dx, bz, scoreValue] of bumperRows) {
    ctx.obstacles.push({
      id: nextId(ctx, 'bumper'),
      type: 'bumper',
      position: [r2(x + dx), r2(topY), r2(bz)],
      radius: dx === 0 ? 0.95 : 0.88,
      bounceSpeed: 9.5,
      scoreValue,
      cooldownMs: 260,
    });
  }

  ctx.powerups.push({
    id: nextId(ctx, 'magnet'),
    type: 'magnet',
    position: [r2(x), r2(topY + 0.95), r2(z + 8)],
    durationSec: 5.5,
  });

  if (ctx.theme === 'hyperway') {
    ctx.pads.push({
      id: nextId(ctx, 'boost'),
      type: 'boost',
      position: [r2(x), r2(topY), r2(z + 35)],
      size: [3.2, 4.0],
      direction: [0, 1],
      boostSpeed: 14.0,
      durationSec: 0.95,
      cooldownMs: 320,
    });
  }

  addCoin(ctx, x - 3.6, topY + 0.75, z + 16, 120);
  addCoin(ctx, x + 3.6, topY + 0.75, z + 16, 120);
  addCoin(ctx, x - 3.2, topY + 0.75, z + 21, 150);
  addCoin(ctx, x + 3.2, topY + 0.75, z + 21, 150);
  addCoin(ctx, x, topY + 0.75, z + 28.5, 120);
  addCoin(ctx, x, topY + 0.75, z + 36, 100);

  ctx.cursor.z = r2(z + 40);
}

function buildJumpChasmSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  addBox(ctx, x, topY, z, 5.6, 14);

  const deltaY = topY < 7.5 ? 1.0 : -0.5;
  const nextTopY = r2(topY + deltaY);
  const launchVelocityY = ctx.isZeroG ? 8.4 : 10.0;
  const forwardBoostZ = ctx.isZeroG ? 3.6 : 4.2;

  ctx.pads.push({
    id: nextId(ctx, 'jump'),
    type: 'jump',
    position: [r2(x), r2(topY), r2(z + 11.5)],
    radius: 1.55,
    launchVelocityY,
    forwardBoost: [0, forwardBoostZ],
    cooldownMs: 380,
  });

  // 7.5m clear chasm with generous 23m guarded landing runway covering slow & fast jump arcs
  addBox(ctx, x, nextTopY, z + 21.5, 6.4, 23);

  addCoin(ctx, x, topY + 0.75, z + 7, 100);
  addCoin(ctx, x, topY + 3.4, z + 15.5, 150);
  addCoin(ctx, x, topY + 4.5, z + 18.5, 150);
  addCoin(ctx, x, nextTopY + 2.8, z + 21.5, 150);
  addCoin(ctx, x, nextTopY + 0.75, z + 30, 100);
  addCoin(ctx, x, nextTopY + 0.75, z + 38, 100);

  ctx.cursor.topY = nextTopY;
  ctx.cursor.z = r2(z + 44.5);
}

function buildCollapsingBridgeSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  addBox(ctx, x, topY, z, 5.6, 10);

  if (ctx.theme === 'hyperway' || ctx.rng() > 0.5) {
    ctx.pads.push({
      id: nextId(ctx, 'boost'),
      type: 'boost',
      position: [r2(x), r2(topY), r2(z + 7.2)],
      size: [3.0, 3.8],
      direction: [0, 1],
      boostSpeed: 12.6,
      durationSec: 0.75,
      cooldownMs: 320,
    });
  }

  for (let i = 0; i < 4; i += 1) {
    const tileCenterZ = z + 12.3 + i * 4.6;
    ctx.platforms.push({
      id: nextId(ctx, 'collapse'),
      type: 'collapsing',
      position: [r2(x), r2(topY - 0.25), r2(tileCenterZ)],
      size: [5.2, 0.5, 4.4],
      ...(ctx.friction !== undefined ? { friction: ctx.friction } : {}),
      guardrails: 'both',
      delaySec: 0.9,
      respawnSec: 3.2,
    });
    addCoin(ctx, x, topY + 0.75, tileCenterZ, 120);
  }

  addBox(ctx, x, topY, z + 28.4, 5.8, 11.6);
  addCoin(ctx, x, topY + 0.75, z + 34, 100);

  ctx.cursor.z = r2(z + 40);
}

function buildSweepingChicaneSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  const preferRight = x <= 0 ? ctx.rng() > 0.25 : ctx.rng() > 0.75;
  const shiftX = preferRight ? 4.0 : -4.0;
  const midX = x + shiftX * 0.5;
  const shiftedX = x + shiftX;

  addBox(ctx, x, topY, z, 5.6, 8);
  addBox(ctx, midX, topY, z + 8, 10.2, 12);
  addBox(ctx, shiftedX, topY, z + 20, 5.6, 12);
  addBox(ctx, midX, topY, z + 32, 10.2, 12);

  if (ctx.theme === 'hyperway' || ctx.theme === 'crystal') {
    ctx.pads.push({
      id: nextId(ctx, 'boost'),
      type: 'boost',
      position: [r2(shiftedX), r2(topY), r2(z + 25.5)],
      size: [3.0, 4.0],
      direction: [0, 1],
      boostSpeed: 13.6,
      durationSec: 0.85,
      cooldownMs: 320,
    });
  }

  addCoin(ctx, x, topY + 0.75, z + 6, 100);
  addCoin(ctx, midX, topY + 0.75, z + 14, 120);
  addCoin(ctx, shiftedX, topY + 0.75, z + 22, 120);
  addCoin(ctx, shiftedX, topY + 0.75, z + 29, 120);
  addCoin(ctx, midX, topY + 0.75, z + 36, 120);
  addCoin(ctx, x, topY + 0.75, z + 41.5, 100);

  ctx.cursor.z = r2(z + 44);
}

function buildLaserCorridorSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  addBox(ctx, x, topY, z, 5.8, 42);

  ctx.powerups.push({
    id: nextId(ctx, 'shield'),
    type: 'shield',
    position: [r2(x), r2(topY + 0.95), r2(z + 7.5)],
    durationSec: 0,
  });

  const gateOffsets = [15, 25, 34];
  gateOffsets.forEach((offset, idx) => {
    ctx.obstacles.push({
      id: nextId(ctx, 'laser'),
      type: 'laser',
      position: [r2(x), r2(topY), r2(z + offset)],
      width: 5.2,
      height: 1.7,
      yaw: 0,
      activeSec: 1.5,
      inactiveSec: 2.8,
      warningSec: 0.7,
      phaseOffsetSec: r2(idx * 1.45),
    });
  });

  addCoin(ctx, x, topY + 0.75, z + 11, 100);
  addCoin(ctx, x, topY + 0.75, z + 20, 150);
  addCoin(ctx, x, topY + 0.75, z + 29.5, 150);
  addCoin(ctx, x, topY + 0.75, z + 38.5, 150);

  ctx.cursor.z = r2(z + 42);
}

function buildSpinnerArenaSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  addBox(ctx, x, topY, z, 5.6, 8);
  addBox(ctx, x, topY, z + 8, 9.4, 24);
  addBox(ctx, x, topY, z + 32, 5.6, 8);

  const dir = ctx.rng() > 0.5 ? 1 : -1;
  ctx.obstacles.push({
    id: nextId(ctx, 'spinner'),
    type: 'spinner',
    position: [r2(x), r2(topY + 0.5), r2(z + 15.5)],
    armLength: 3.6,
    angularSpeed: r2(1.4 * dir),
    initialAngle: 0,
    armHeight: 0.45,
    armThickness: 0.35,
    hazard: false,
  });
  ctx.obstacles.push({
    id: nextId(ctx, 'spinner'),
    type: 'spinner',
    position: [r2(x), r2(topY + 0.5), r2(z + 25.0)],
    armLength: 3.6,
    angularSpeed: r2(-1.45 * dir),
    initialAngle: 1.2,
    armHeight: 0.45,
    armThickness: 0.35,
    hazard: false,
  });

  if (ctx.rng() > 0.4) {
    ctx.powerups.push({
      id: nextId(ctx, 'shield'),
      type: 'shield',
      position: [r2(x), r2(topY + 0.95), r2(z + 6)],
      durationSec: 0,
    });
  }

  addCoin(ctx, x - 3.4, topY + 0.75, z + 15.5, 120);
  addCoin(ctx, x + 3.4, topY + 0.75, z + 15.5, 120);
  addCoin(ctx, x, topY + 0.75, z + 20.2, 150);
  addCoin(ctx, x - 3.4, topY + 0.75, z + 25.0, 120);
  addCoin(ctx, x + 3.4, topY + 0.75, z + 25.0, 120);
  addCoin(ctx, x, topY + 0.75, z + 35.5, 100);

  ctx.cursor.z = r2(z + 40);
}

function buildSkyRampSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  addBox(ctx, x, topY, z, 5.6, 10);

  ctx.pads.push({
    id: nextId(ctx, 'boost'),
    type: 'boost',
    position: [r2(x), r2(topY), r2(z + 6.5)],
    size: [3.2, 4.2],
    direction: [0, 1],
    boostSpeed: 13.8,
    durationSec: 1.0,
    cooldownMs: 320,
  });

  const rise = topY < 8 ? 2.0 : 1.2;
  const rampDepth = 12;
  ctx.platforms.push({
    id: nextId(ctx, 'ramp'),
    type: 'ramp',
    position: [r2(x), r2(topY), r2(z + 10 + rampDepth * 0.5)],
    size: [5.6, r2(rise), rampDepth],
    yaw: 0,
    ...(ctx.friction !== undefined ? { friction: ctx.friction } : {}),
    guardrails: 'both',
  });

  const nextTopY = r2(topY + rise);
  addBox(ctx, x, nextTopY, z + 22, 5.8, 20);

  addCoin(ctx, x, topY + rise * 0.3 + 0.75, z + 13.5, 120);
  addCoin(ctx, x, topY + rise * 0.75 + 0.75, z + 19, 120);
  addCoin(ctx, x, nextTopY + 0.75, z + 27, 120);
  addCoin(ctx, x, nextTopY + 0.75, z + 33, 120);
  addCoin(ctx, x, nextTopY + 0.75, z + 38.5, 150);

  ctx.cursor.topY = nextTopY;
  ctx.cursor.z = r2(z + 42);
}

function buildMovingFerrySector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  addBox(ctx, x, topY, z, 5.8, 11);

  ctx.platforms.push({
    id: nextId(ctx, 'ferry'),
    type: 'moving',
    position: [r2(x), r2(topY - 0.25), r2(z + 18.5)],
    size: [5.4, 0.5, 6.0],
    travel: [0, 0, 4.3],
    periodSec: 5.8,
    phase: -1.5707963,
    dwellSharpness: 1.8,
    guardrails: 'both',
  });

  addBox(ctx, x, topY, z + 26, 5.8, 14);

  addCoin(ctx, x, topY + 0.75, z + 7.5, 100);
  addCoin(ctx, x, topY + 0.75, z + 18.5, 150);
  addCoin(ctx, x, topY + 0.75, z + 31, 100);
  addCoin(ctx, x, topY + 0.75, z + 36, 120);

  ctx.cursor.z = r2(z + 40);
}

function buildWarpPortalSector(ctx: BuildContext): void {
  const { x, topY, z } = ctx.cursor;
  addBox(ctx, x, topY, z, 5.8, 14);

  const deltaY = topY < 7 ? 1.5 : -1.5;
  const targetTopY = r2(topY + deltaY);
  const portalEntryZ = z + 11.0;
  const portalTargetZ = z + 29.0;

  ctx.portals.push({
    id: nextId(ctx, 'portal'),
    position: [r2(x), r2(topY + 1.1), r2(portalEntryZ)],
    target: [r2(x), r2(targetTopY + 0.9), r2(portalTargetZ)],
    radius: 1.4,
    cooldownMs: 1200,
    bidirectional: false,
    yaw: 0,
    targetYaw: 0,
    label: '星际跃迁',
  });

  addBox(ctx, x, targetTopY, z + 25, 6.0, 19);

  addCoin(ctx, x, topY + 0.75, z + 7.5, 100);
  addCoin(ctx, x, targetTopY + 0.75, z + 33.5, 150);
  addCoin(ctx, x, targetTopY + 0.75, z + 39.5, 150);

  ctx.cursor.topY = targetTopY;
  ctx.cursor.z = r2(z + 44);
}

function appendSector(ctx: BuildContext, kind: SectorKind): void {
  switch (kind) {
    case 'boost-straight':
      buildBoostStraightSector(ctx);
      break;
    case 'bumper-plaza':
      buildBumperPlazaSector(ctx);
      break;
    case 'jump-chasm':
      buildJumpChasmSector(ctx);
      break;
    case 'collapsing-bridge':
      buildCollapsingBridgeSector(ctx);
      break;
    case 'sweeping-chicane':
      buildSweepingChicaneSector(ctx);
      break;
    case 'laser-corridor':
      buildLaserCorridorSector(ctx);
      break;
    case 'spinner-arena':
      buildSpinnerArenaSector(ctx);
      break;
    case 'sky-ramp':
      buildSkyRampSector(ctx);
      break;
    case 'moving-ferry':
      buildMovingFerrySector(ctx);
      break;
    case 'warp-portal':
      buildWarpPortalSector(ctx);
      break;
  }
}

/**
 * 确定性无尽星际高速赛道生成器：
 * - 基于 Mulberry32 PRNG，相同 seed + mode + theme + sectorCount 严格生成 100% 相同赛道
 * - 逐段拼接 10 类物理调优模块，并通过 parseLevelConfig 校验确保零非法配置
 */
export function generateEndlessLevel(options: EndlessGenerateOptions): EndlessGeneratedCourse {
  const rawSeedText = String(options.seed ?? '').trim() || getDailyEndlessDateKey();
  const normalizedSeedLabel =
    options.mode === 'daily'
      ? `DAILY-${rawSeedText.toUpperCase()}`
      : rawSeedText.toUpperCase();

  const sectorCount = Math.max(
    MIN_ENDLESS_SECTOR_COUNT,
    Math.min(MAX_ENDLESS_SECTOR_COUNT, Math.round(options.sectorCount ?? DEFAULT_ENDLESS_SECTOR_COUNT)),
  );

  const seedInput = `${options.mode}:${rawSeedText}:${options.theme ?? 'auto'}:${sectorCount}`;
  const seedUint32 = hashSeedString(seedInput);
  const rng = createMulberry32(seedUint32);

  const resolvedTheme: EndlessThemeChoice =
    options.theme && ENDLESS_THEME_CHOICES.includes(options.theme)
      ? options.theme
      : ENDLESS_THEME_CHOICES[Math.floor(rng() * ENDLESS_THEME_CHOICES.length)]!;

  const meta = THEME_META[resolvedTheme];

  const ctx: BuildContext = {
    theme: resolvedTheme,
    friction: meta.friction,
    isZeroG: resolvedTheme === 'zerog',
    rng,
    platforms: [],
    coins: [],
    obstacles: [],
    pads: [],
    checkpoints: [],
    portals: [],
    powerups: [],
    decorations: [],
    cursor: {
      x: 0,
      topY: 0,
      z: 26,
      minTopY: 0,
    },
    seq: 0,
  };

  // 1. 起步发射高速段（全护轨保障开局顺滑）
  addBox(ctx, 0, 0, -4, 5.6, 30);
  ctx.pads.push({
    id: nextId(ctx, 'boost'),
    type: 'boost',
    position: [0, 0, 13.5],
    size: [3.2, 4.5],
    direction: [0, 1],
    boostSpeed: resolvedTheme === 'hyperway' ? 14.5 : 13.2,
    durationSec: 1.0,
    cooldownMs: 320,
  });
  ctx.powerups.push({
    id: nextId(ctx, 'magnet'),
    type: 'magnet',
    position: [0, 0.95, 8.5],
    durationSec: 5.5,
  });
  addCoin(ctx, 0, 0.75, 5.5, 100);
  addCoin(ctx, 0, 0.75, 18.0, 100);
  addCoin(ctx, 0, 0.75, 22.5, 100);
  ctx.decorations.push({
    id: nextId(ctx, 'arch'),
    assetId: 'decor-star-arch',
    position: [0, 0, 16.0],
    scale: 1.15,
  });
  ctx.decorations.push({
    id: nextId(ctx, 'island'),
    assetId: 'decor-floating-island',
    position: [-14.0, 1.0, 14.0],
    rotation: [0, 0.45, 0],
    scale: 1.25,
  });

  // 2. 渐进拼接 modular sectors（禁止相邻重复，每 2 个区段自动布设检查点）
  let previousKind: SectorKind | null = null;
  for (let s = 0; s < sectorCount; s += 1) {
    if (s > 0 && s % 2 === 0) {
      ctx.checkpoints.push({
        id: nextId(ctx, 'cp'),
        position: [r2(ctx.cursor.x), r2(ctx.cursor.topY + 0.5), r2(ctx.cursor.z + 3.5)],
        radius: 1.8,
        respawnOffset: [0, 1.0, 0],
      });
    }

    let picked: SectorKind = meta.pool[Math.floor(rng() * meta.pool.length)]!;
    if (picked === previousKind) {
      const alternatives = meta.pool.filter((item) => item !== previousKind);
      picked = alternatives[Math.floor(rng() * alternatives.length)] ?? picked;
    }
    previousKind = picked;

    const sectorStartX = ctx.cursor.x;
    const sectorStartTopY = ctx.cursor.topY;
    const sectorStartZ = ctx.cursor.z;
    appendSector(ctx, picked);
    addDecorForSector(ctx, s, sectorStartX, sectorStartTopY, sectorStartZ);
  }

  // 3. 宏大终章冲刺段
  const { x: finX, topY: finTopY, z: finZ } = ctx.cursor;
  addBox(ctx, finX, finTopY, finZ, 6.4, 32);
  ctx.pads.push({
    id: nextId(ctx, 'boost'),
    type: 'boost',
    position: [r2(finX), r2(finTopY), r2(finZ + 9.0)],
    size: [3.4, 4.8],
    direction: [0, 1],
    boostSpeed: 15.0,
    durationSec: 1.1,
    cooldownMs: 320,
  });
  addCoin(ctx, finX, finTopY + 0.75, finZ + 5.0, 120);
  addCoin(ctx, finX, finTopY + 0.75, finZ + 14.0, 150);
  addCoin(ctx, finX, finTopY + 0.75, finZ + 18.5, 150);
  addCoin(ctx, finX, finTopY + 0.75, finZ + 23.0, 200);
  ctx.decorations.push(
    {
      id: nextId(ctx, 'arch'),
      assetId: 'decor-star-arch',
      position: [r2(finX), r2(finTopY), r2(finZ + 20.5)],
      scale: 1.28,
    },
    {
      id: nextId(ctx, 'crystal'),
      assetId: 'decor-crystal-cluster',
      position: [r2(finX - 6.8), r2(finTopY - 0.5), r2(finZ + 28.5)],
      rotation: [0, 0.35, 0],
      scale: 1.2,
    },
    {
      id: nextId(ctx, 'crystal'),
      assetId: 'decor-crystal-cluster',
      position: [r2(finX + 6.8), r2(finTopY - 0.5), r2(finZ + 28.5)],
      rotation: [0, -0.35, 0],
      scale: 1.2,
    },
    {
      id: nextId(ctx, 'island'),
      assetId: 'decor-floating-island',
      position: [r2(finX), r2(finTopY - 1.5), r2(finZ + 43.0)],
      rotation: [0, 0.35, 0],
      scale: 1.45,
    },
  );

  const goalZ = r2(finZ + 27.5);
  const estimatedLengthM = Math.max(1, Math.round(goalZ));
  const slug = normalizedSeedLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  const hashHex = seedUint32.toString(16).padStart(8, '0');
  const levelId = `endless-${resolvedTheme}-${options.mode}-${slug || 'seed'}-${hashHex}`.slice(
    0,
    64,
  );
  const fallY = Math.floor(ctx.cursor.minTopY - 14);
  const modeLabel = options.mode === 'daily' ? '每日无尽' : '自由无尽';

  const rawLevel: LevelConfig = {
    schemaVersion: 1,
    id: levelId,
    name: `${modeLabel} · ${meta.title}`,
    subtitle: `${meta.subtitle} · 种子 ${normalizedSeedLabel}`,
    difficulty: resolvedTheme === 'zerog' ? 5 : resolvedTheme === 'crystal' ? 4 : 3,
    theme: 'orbit',
    spawn: [0, 1.5, 0],
    gravity: [0, meta.gravityY, 0],
    fallY,
    parSeconds: Math.max(60, Math.round(estimatedLengthM / 2.2)),
    comboWindowMs: 2800,
    platforms: ctx.platforms,
    coins: ctx.coins,
    obstacles: ctx.obstacles,
    pads: ctx.pads,
    checkpoints: ctx.checkpoints,
    portals: ctx.portals,
    powerups: ctx.powerups,
    decorations: ctx.decorations,
    goal: {
      position: [r2(finX), r2(finTopY + 1.1), goalZ],
      radius: 1.5,
    },
  };

  const validatedLevel = parseLevelConfig(rawLevel);
  return {
    level: validatedLevel,
    seedLabel: normalizedSeedLabel,
    estimatedLengthM,
    theme: resolvedTheme,
  };
}
