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

const vec3Schema = z.tuple([finiteNumber, finiteNumber, finiteNumber]);
const positiveVec3Schema = z.tuple([positiveFinite, positiveFinite, positiveFinite]);

export const BoxPlatformSchema = z.strictObject({
  id: entityIdSchema,
  type: z.literal('box').default('box'),
  position: vec3Schema,
  size: positiveVec3Schema,
  rotation: vec3Schema.optional(),
  friction: positiveFinite.optional(),
  restitution: nonNegativeFinite.optional(),
});

// 后续 P7 扩展 ramp / moving / collapsing 时只需在此联合中追加独立 schema
export const PlatformConfigSchema = BoxPlatformSchema;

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

// 后续 P7 扩展 sweeper / laser / bumper 时通过 discriminatedUnion 注册
export const ObstacleConfigSchema = z.discriminatedUnion('type', [SpinnerObstacleSchema]);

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
    name: z.string().trim().min(1).max(64).optional(),
    theme: z.enum(SUPPORTED_LEVEL_THEMES),
    spawn: vec3Schema,
    gravity: vec3Schema,
    fallY: finiteNumber,
    parSeconds: positiveFinite,
    comboWindowMs: positiveFinite.optional(),
    platforms: z.array(PlatformConfigSchema).min(1, '关卡至少需要包含 1 个平台'),
    coins: z.array(CoinConfigSchema).default([]),
    obstacles: z.array(ObstacleConfigSchema).default([]),
    checkpoints: z.array(CheckpointConfigSchema).default([]),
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
      const halfY = platform.size[1] / 2;
      const halfZ = platform.size[2] / 2;
      const topY = platform.position[1] + halfY;
      const withinXZ =
        Math.abs(level.spawn[0] - platform.position[0]) <= halfX &&
        Math.abs(level.spawn[2] - platform.position[2]) <= halfZ;
      return withinXZ && level.spawn[1] >= topY && level.spawn[1] - topY <= 8;
    });
    if (!hasSupportUnderSpawn) {
      ctx.addIssue({
        code: 'custom',
        path: ['spawn'],
        message: '出生点下方未找到支撑平台，请确认 spawn 坐标落在平台区域之上',
      });
    }

    // 5. 全局实体 ID 唯一性校验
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
    level.decorations.forEach((decor, idx) => {
      checkUnique(decor.id, ['decorations', idx, 'id']);
    });
  });

export type BoxPlatformConfig = z.infer<typeof BoxPlatformSchema>;
export type PlatformConfig = z.infer<typeof PlatformConfigSchema>;
export type CoinConfig = z.infer<typeof CoinConfigSchema>;
export type SpinnerObstacleConfig = z.infer<typeof SpinnerObstacleSchema>;
export type ObstacleConfig = z.infer<typeof ObstacleConfigSchema>;
export type CheckpointConfig = z.infer<typeof CheckpointConfigSchema>;
export type GoalConfig = z.infer<typeof GoalConfigSchema>;
export type DecorationConfig = z.infer<typeof DecorationConfigSchema>;
export type LevelConfig = z.infer<typeof LevelConfigSchema>;

export interface LevelEntityCounts {
  meshes: number;
  bodies: number;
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
