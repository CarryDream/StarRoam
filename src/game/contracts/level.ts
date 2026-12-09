import { z } from 'zod';
import { DECOR_ASSET_IDS } from './artStyle';
import type { Vec3 } from './types';

export const SUPPORTED_LEVEL_SCHEMA_VERSION = 1 as const;
export const SUPPORTED_LEVEL_THEMES = ['orbit'] as const;

const finiteNumber = z.number().finite();
const positiveFinite = z.number().finite().positive();
const nonNegativeFinite = z.number().finite().min(0);
const entityIdSchema = z
  .string()
  .trim()
  .min(1, '实体 ID 不能为空')
  .max(64, '实体 ID 过长');

const vec2Schema = z.tuple([finiteNumber, finiteNumber]);
const positiveVec2Schema = z.tuple([positiveFinite, positiveFinite]);
const vec3Schema = z.tuple([finiteNumber, finiteNumber, finiteNumber]);
const positiveVec3Schema = z.tuple([positiveFinite, positiveFinite, positiveFinite]);

export const GUARDRAIL_SIDE_MODES = ['none', 'both', 'left', 'right'] as const;
export const GuardrailSideModeSchema = z.enum(GUARDRAIL_SIDE_MODES);
export type GuardrailSideMode = z.infer<typeof GuardrailSideModeSchema>;

export type CollapsingPlatformPhase = 'solid' | 'shaking' | 'collapsed';

export const BoxPlatformSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('box').default('box'),
  position: vec3Schema,
  size: positiveVec3Schema,
  rotation: vec3Schema.optional(),
  friction: positiveFinite.optional(),
  restitution: nonNegativeFinite.optional(),
  guardrails: GuardrailSideModeSchema.default('none'),
});

export const RampPlatformSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('ramp'),
  /** 斜坡底面水平中心，Y 为入口处平台顶面高度 */
  position: vec3Schema,
  /** [宽度, 抬升高度 rise, 水平长度 depth] */
  size: positiveVec3Schema,
  /** 绕 Y 轴朝向（弧度）：0 沿 +Z 上坡，PI 沿 -Z 上坡，±PI/2 沿 ±X 上坡 */
  yaw: finiteNumber.default(0),
  friction: positiveFinite.optional(),
  restitution: nonNegativeFinite.optional(),
  guardrails: GuardrailSideModeSchema.default('none'),
});

export const MovingPlatformSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('moving'),
  /** 往返运动中心坐标（Y 为平台几何中心，与 box 一致） */
  position: vec3Schema,
  size: positiveVec3Schema,
  /** 相对中心沿 [dx, dy, dz] 的单向振幅（往返全行程为 2 * travel） */
  travel: vec3Schema,
  /** 完整往返周期（秒） */
  periodSec: positiveFinite.default(5),
  /** 初始相位（弧度） */
  phase: finiteNumber.default(0),
  /** 端点平滑停靠系数（0 为纯正弦，默认 1.4 令两端停靠更宽裕） */
  dwellSharpness: nonNegativeFinite.max(4).default(1.4),
  friction: positiveFinite.optional(),
  restitution: nonNegativeFinite.optional(),
  guardrails: GuardrailSideModeSchema.default('none'),
});

export const CollapsingPlatformSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('collapsing'),
  position: vec3Schema,
  size: positiveVec3Schema,
  friction: positiveFinite.optional(),
  restitution: nonNegativeFinite.optional(),
  guardrails: GuardrailSideModeSchema.default('none'),
  /** 球体踏上后持续震动预警的延迟秒数（0.25..3，默认 0.65） */
  delaySec: finiteNumber.min(0.25).max(3).default(0.65),
  /** 坍塌消失后重新凝聚恢复的秒数（1..15，默认 3.5） */
  respawnSec: finiteNumber.min(1).max(15).default(3.5),
});

const RawPlatformUnionSchema = z.discriminatedUnion('type', [
  BoxPlatformSchema,
  RampPlatformSchema,
  MovingPlatformSchema,
  CollapsingPlatformSchema,
]);

export const PlatformConfigSchema = z.preprocess((raw) => {
  if (raw && typeof raw === 'object' && !('type' in raw)) {
    return { ...(raw as Record<string, unknown>), type: 'box' };
  }
  return raw;
}, RawPlatformUnionSchema);

export const CoinConfigSchema = z.strictObject({
  id: entityIdSchema,
  position: vec3Schema,
  value: positiveFinite.default(100),
  radius: positiveFinite.default(0.45),
});

export const SpinnerObstacleSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('spinner'),
  position: vec3Schema,
  armLength: positiveFinite,
  angularSpeed: finiteNumber,
  initialAngle: finiteNumber.default(0),
  armHeight: positiveFinite.default(0.45),
  armThickness: positiveFinite.default(0.35),
  hazard: z.boolean().default(false),
});

export const LaserObstacleSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('laser'),
  /** 激光闸门地面中心坐标（Y 为底座甲板顶面高度） */
  position: vec3Schema,
  /** 闸门通行净宽（默认 3.7m，与 obstacle-laser-gate.glb 对齐） */
  width: positiveFinite.default(3.7),
  /** 激光高度包络（默认 1.7m） */
  height: positiveFinite.default(1.7),
  /** 绕 Y 轴朝向（弧度，默认 0 横跨 X 轴阻挡 Z 方向） */
  yaw: finiteNumber.default(0),
  /** 激光危险激活时长（秒） */
  activeSec: positiveFinite.default(1.8),
  /** 激光关闭安全总时长（秒，末尾包含 warningSec 预警期） */
  inactiveSec: positiveFinite.default(2.4),
  /** 激活前琥珀色预警时长（秒，须小于 inactiveSec） */
  warningSec: nonNegativeFinite.default(0.7),
  /** 周期相位偏移（秒，便于构造交错节奏窗口） */
  phaseOffsetSec: nonNegativeFinite.default(0),
});

export const BumperObstacleSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('bumper'),
  /** 弹射柱底面中心坐标（Y 为所在平台甲板顶面高度） */
  position: vec3Schema,
  radius: finiteNumber.min(0.4).max(1.8).default(0.85),
  bounceSpeed: finiteNumber.min(5).max(18).default(10.5),
  scoreValue: finiteNumber.min(0).max(500).default(50),
  cooldownMs: finiteNumber.min(100).max(2000).default(260),
});

export const ObstacleConfigSchema = z.discriminatedUnion('type', [
  SpinnerObstacleSchema,
  LaserObstacleSchema,
  BumperObstacleSchema,
]);

export const BoostPadSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('boost'),
  /** 加速带中心坐标（Y 为所在平台甲板顶面高度） */
  position: vec3Schema,
  /** [宽度, 长度 depth] */
  size: positiveVec2Schema,
  /** 水平加速方向 [dx, dz]（非零向量，运行时归一化） */
  direction: vec2Schema,
  boostSpeed: finiteNumber.min(8).max(20).default(14.5),
  durationSec: finiteNumber.min(0.2).max(2.5).default(0.85),
  cooldownMs: finiteNumber.min(100).max(2000).default(320),
});

export const JumpPadSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('jump'),
  /** 弹跳垫中心坐标（Y 为所在平台甲板顶面高度） */
  position: vec3Schema,
  radius: finiteNumber.min(0.6).max(2.5).default(1.25),
  launchVelocityY: finiteNumber.min(6).max(16).default(10.2),
  forwardBoost: vec2Schema.default([0, 0]),
  cooldownMs: finiteNumber.min(100).max(2000).default(380),
});

export const PadConfigSchema = z.discriminatedUnion('type', [
  BoostPadSchema,
  JumpPadSchema,
]);

export const PortalConfigSchema = z.strictObject({
  id: entityIdSchema,
  /** 入口传送门中心坐标（通常位于甲板上方 1.1m） */
  position: vec3Schema,
  /** 传送落点球心坐标（通常位于目标甲板上方 0.9m） */
  target: vec3Schema,
  /** 触发半径（默认 1.25m） */
  radius: positiveFinite.default(1.25),
  /** 传送冷却（毫秒，防止重复或双向瞬间回弹） */
  cooldownMs: positiveFinite.default(1200),
  /** 是否双向可往返（默认单向） */
  bidirectional: z.boolean().default(false),
  /** 入口门框朝向（绕 Y 轴弧度） */
  yaw: finiteNumber.default(0),
  /** 出口门框/接收环朝向（绕 Y 轴弧度） */
  targetYaw: finiteNumber.default(0),
  /** 可选场景提示标签 */
  label: z.string().trim().min(1).max(24).optional(),
});

export const CheckpointConfigSchema = z.strictObject({
  id: entityIdSchema,
  position: vec3Schema,
  radius: positiveFinite.default(1.5),
  respawnOffset: vec3Schema.default([0, 0.9, 0]),
});

export const GoalConfigSchema = z.strictObject({
  position: vec3Schema,
  radius: positiveFinite,
});

export const POWERUP_KINDS = ['magnet', 'shield'] as const;
export type PowerupKind = (typeof POWERUP_KINDS)[number];

export const PowerupConfigSchema = z
  .strictObject({
    id: entityIdSchema,
    type: z.enum(POWERUP_KINDS),
    position: vec3Schema,
    durationSec: nonNegativeFinite.max(30).optional(),
  })
  .transform((raw) => ({
    id: raw.id,
    type: raw.type,
    position: raw.position,
    durationSec: raw.durationSec ?? (raw.type === 'magnet' ? 5.5 : 0),
  }));

export const DecorationConfigSchema = z.strictObject({
  id: entityIdSchema,
  assetId: z.enum(DECOR_ASSET_IDS),
  position: vec3Schema,
  rotation: vec3Schema.optional(),
  scale: z.union([positiveFinite, positiveVec3Schema]).default(1),
});

export const LevelConfigSchema = z
  .strictObject({
    schemaVersion: z.literal(SUPPORTED_LEVEL_SCHEMA_VERSION),
    id: entityIdSchema,
    order: z.number().int().positive().max(99).optional(),
    name: z.string().trim().min(1).max(64).optional(),
    subtitle: z.string().trim().min(1).max(96).optional(),
    difficulty: z.number().int().min(1).max(5).optional(),
    theme: z.enum(SUPPORTED_LEVEL_THEMES),
    spawn: vec3Schema,
    gravity: vec3Schema,
    fallY: finiteNumber,
    parSeconds: positiveFinite,
    comboWindowMs: positiveFinite.optional(),
    platforms: z.array(PlatformConfigSchema).min(1, '关卡至少需要包含 1 个平台'),
    coins: z.array(CoinConfigSchema).default([]),
    obstacles: z.array(ObstacleConfigSchema).default([]),
    pads: z.array(PadConfigSchema).default([]),
    checkpoints: z.array(CheckpointConfigSchema).default([]),
    portals: z.array(PortalConfigSchema).default([]),
    powerups: z.array(PowerupConfigSchema).default([]),
    decorations: z.array(DecorationConfigSchema).default([]),
    goal: GoalConfigSchema,
  })
  .superRefine((level, ctx) => {
    // 1. 重力必须向下（Y < 0）
    if (level.gravity[1] >= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['gravity', 1],
        message: '重力 Y 分量必须小于 0',
      });
    }

    // 2. 出生点必须位于 fallY 之上至少 1 米
    if (level.spawn[1] <= level.fallY + 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['spawn', 1],
        message: `出生点高度 (${level.spawn[1]}) 必须高于 fallY + 1 (${level.fallY + 1})`,
      });
    }

    // 3. 终点必须位于 fallY 之上，且不能开局与出生点重叠
    if (level.goal.position[1] <= level.fallY) {
      ctx.addIssue({
        code: 'custom',
        path: ['goal', 'position', 1],
        message: `终点高度 (${level.goal.position[1]}) 必须高于 fallY (${level.fallY})`,
      });
    }

    const spawnToGoalDist = Math.hypot(
      level.goal.position[0] - level.spawn[0],
      level.goal.position[1] - level.spawn[1],
      level.goal.position[2] - level.spawn[2],
    );
    if (spawnToGoalDist <= level.goal.radius + 0.5) {
      ctx.addIssue({
        code: 'custom',
        path: ['goal', 'position'],
        message: '终点与出生点过近，会导致开局即触发通关',
      });
    }

    // 4. 静态防呆：出生点下方必须存在支撑平台
    const hasSupportUnderSpawn = level.platforms.some((platform) => {
      const halfX = platform.size[0] / 2;
      const halfZ = platform.size[2] / 2;
      const topY =
        platform.type === 'ramp'
          ? platform.position[1] + platform.size[1]
          : platform.position[1] + platform.size[1] / 2;
      const withinXZ =
        Math.abs(level.spawn[0] - platform.position[0]) <= halfX &&
        Math.abs(level.spawn[2] - platform.position[2]) <= halfZ;
      return withinXZ && level.spawn[1] >= topY - 0.5 && level.spawn[1] - topY <= 8;
    });
    if (!hasSupportUnderSpawn) {
      ctx.addIssue({
        code: 'custom',
        path: ['spawn'],
        message: '出生点下方未找到支撑平台，请确认 spawn 坐标落在平台区域之上',
      });
    }

    // 5. 移动平台振幅、激光周期与传送门安全校验
    level.platforms.forEach((platform, idx) => {
      if (platform.type === 'moving') {
        const travelLen = Math.hypot(platform.travel[0], platform.travel[1], platform.travel[2]);
        if (travelLen <= 0.05) {
          ctx.addIssue({
            code: 'custom',
            path: ['platforms', idx, 'travel'],
            message: `移动平台 "${platform.id}" 的 travel 行程必须大于 0.05m`,
          });
        }
      }
    });

    level.obstacles.forEach((obstacle, idx) => {
      if (obstacle.type === 'laser' && obstacle.warningSec >= obstacle.inactiveSec) {
        ctx.addIssue({
          code: 'custom',
          path: ['obstacles', idx, 'warningSec'],
          message: `激光机关 "${obstacle.id}" 的 warningSec (${obstacle.warningSec}) 必须小于 inactiveSec (${obstacle.inactiveSec})`,
        });
      }
      if (obstacle.type === 'bumper' && obstacle.position[1] <= level.fallY) {
        ctx.addIssue({
          code: 'custom',
          path: ['obstacles', idx, 'position', 1],
          message: `弹射柱 "${obstacle.id}" 高度必须高于 fallY (${level.fallY})`,
        });
      }
    });

    level.pads.forEach((pad, idx) => {
      if (pad.position[1] <= level.fallY) {
        ctx.addIssue({
          code: 'custom',
          path: ['pads', idx, 'position', 1],
          message: `交互踏板 "${pad.id}" 高度必须高于 fallY (${level.fallY})`,
        });
      }
      if (pad.type === 'boost') {
        const dirLen = Math.hypot(pad.direction[0], pad.direction[1]);
        if (dirLen <= 1e-3) {
          ctx.addIssue({
            code: 'custom',
            path: ['pads', idx, 'direction'],
            message: `加速带 "${pad.id}" 的 direction 必须为非零水平方向向量`,
          });
        }
      }
    });

    // 6. 全局实体 ID 唯一性校验
    const seenIds = new Set<string>();
    const checkUnique = (id: string, path: (string | number)[]) => {
      if (seenIds.has(id)) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: `存在重复的实体 ID："${id}"`,
        });
      } else {
        seenIds.add(id);
      }
    };

    level.platforms.forEach((p, idx) => checkUnique(p.id, ['platforms', idx, 'id']));
    level.coins.forEach((c, idx) => checkUnique(c.id, ['coins', idx, 'id']));
    level.obstacles.forEach((o, idx) => checkUnique(o.id, ['obstacles', idx, 'id']));
    level.pads.forEach((pad, idx) => checkUnique(pad.id, ['pads', idx, 'id']));
    level.checkpoints.forEach((cp, idx) => {
      checkUnique(cp.id, ['checkpoints', idx, 'id']);
      if (cp.position[1] <= level.fallY) {
        ctx.addIssue({
          code: 'custom',
          path: ['checkpoints', idx, 'position', 1],
          message: `检查点 "${cp.id}" 高度必须高于 fallY (${level.fallY})`,
        });
      }
    });
    level.portals.forEach((portal, idx) => {
      checkUnique(portal.id, ['portals', idx, 'id']);
      if (portal.position[1] <= level.fallY) {
        ctx.addIssue({
          code: 'custom',
          path: ['portals', idx, 'position', 1],
          message: `传送门 "${portal.id}" 入口高度必须高于 fallY (${level.fallY})`,
        });
      }
      if (portal.target[1] <= level.fallY) {
        ctx.addIssue({
          code: 'custom',
          path: ['portals', idx, 'target', 1],
          message: `传送门 "${portal.id}" 目标高度必须高于 fallY (${level.fallY})`,
        });
      }
      const portalDist = Math.hypot(
        portal.target[0] - portal.position[0],
        portal.target[1] - portal.position[1],
        portal.target[2] - portal.position[2],
      );
      if (portalDist <= portal.radius * 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['portals', idx, 'target'],
          message: `传送门 "${portal.id}" 出入口过近，易触发无限回弹`,
        });
      }
    });
    level.powerups.forEach((powerup, idx) => {
      checkUnique(powerup.id, ['powerups', idx, 'id']);
      if (powerup.position[1] <= level.fallY) {
        ctx.addIssue({
          code: 'custom',
          path: ['powerups', idx, 'position', 1],
          message: `强化道具 "${powerup.id}" 高度必须高于 fallY (${level.fallY})`,
        });
      }
    });
    level.decorations.forEach((decor, idx) => {
      checkUnique(decor.id, ['decorations', idx, 'id']);
    });
  });

type WithOptionalGuardrails<T extends { guardrails: GuardrailSideMode }> = Omit<
  T,
  'guardrails'
> & {
  guardrails?: GuardrailSideMode;
};

export type BoxPlatformConfig = WithOptionalGuardrails<z.infer<typeof BoxPlatformSchema>>;
export type RampPlatformConfig = WithOptionalGuardrails<z.infer<typeof RampPlatformSchema>>;
export type MovingPlatformConfig = WithOptionalGuardrails<z.infer<typeof MovingPlatformSchema>>;
export type CollapsingPlatformConfig = WithOptionalGuardrails<
  z.infer<typeof CollapsingPlatformSchema>
>;
export type PlatformConfig =
  | BoxPlatformConfig
  | RampPlatformConfig
  | MovingPlatformConfig
  | CollapsingPlatformConfig;
export type CoinConfig = z.infer<typeof CoinConfigSchema>;
export type SpinnerObstacleConfig = z.infer<typeof SpinnerObstacleSchema>;
export type LaserObstacleConfig = z.infer<typeof LaserObstacleSchema>;
export type BumperObstacleConfig = z.infer<typeof BumperObstacleSchema>;
export type ObstacleConfig = z.infer<typeof ObstacleConfigSchema>;
export type BoostPadConfig = z.infer<typeof BoostPadSchema>;
export type JumpPadConfig = z.infer<typeof JumpPadSchema>;
export type PadConfig = z.infer<typeof PadConfigSchema>;
export type CheckpointConfig = z.infer<typeof CheckpointConfigSchema>;
export type PortalConfig = z.infer<typeof PortalConfigSchema>;
export type PowerupConfig = Omit<z.infer<typeof PowerupConfigSchema>, 'durationSec'> & {
  durationSec?: number;
};
export type GoalConfig = z.infer<typeof GoalConfigSchema>;
export type DecorationConfig = z.infer<typeof DecorationConfigSchema>;
export type LevelConfig = Omit<z.infer<typeof LevelConfigSchema>, 'platforms' | 'powerups'> & {
  platforms: PlatformConfig[];
  powerups: PowerupConfig[];
};

export interface LevelCatalogItem {
  id: string;
  order: number;
  name: string;
  subtitle: string;
  difficulty: number;
  parSeconds: number;
  totalCoins: number;
  mechanics: string[];
}

export interface LevelRecordSummary {
  unlocked: boolean;
  completed: boolean;
  bestStars: number;
  bestScore: number;
  bestTimeMs: number | null;
}

export interface LevelEntityCounts {
  meshes: number;
  bodies: number;
}

export interface CheckpointProgressTick {
  readonly id: string;
  readonly progress: number;
  readonly reached: boolean;
}

export interface LevelProgressSnapshot {
  levelId: string;
  levelName: string;
  collectedCoins: number;
  totalCoins: number;
  activeCheckpointId: string | null;
  deaths: number;
  rawScore: number;
  completed: boolean;
  spawnPosition: Vec3;
  progress?: number;
  checkpointProgresses?: number[];
  readonly checkpointTicks?: CheckpointProgressTick[];
}

export class LevelValidationError extends Error {
  public readonly issues: string[];

  public constructor(issues: string[]) {
    super(`关卡配置校验失败：${issues.join('；')}`);
    this.name = 'LevelValidationError';
    this.issues = issues;
  }
}

export function parseLevelConfig(raw: unknown): LevelConfig {
  const result = LevelConfigSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const pathStr = issue.path.length > 0 ? issue.path.join('.') : 'root';
      return `[${pathStr}] ${issue.message}`;
    });
    throw new LevelValidationError(issues);
  }
  return result.data;
}
