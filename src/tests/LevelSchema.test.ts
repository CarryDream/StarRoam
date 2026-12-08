import { describe, expect, it } from 'vitest';
import orbit01Raw from '@/content/levels/orbit-01.json';
import { LevelValidationError, parseLevelConfig } from '@/game/contracts';
import { EntityFactoryRegistry } from '@/game/entities';

function cloneOrbit01(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(orbit01Raw)) as Record<string, unknown>;
}

describe('LevelConfig Zod Schema Validation', () => {
  it('accepts builtin orbit-01.json and minimal schema example without explicit platform type', () => {
    const parsedOrbit01 = parseLevelConfig(orbit01Raw);
    expect(parsedOrbit01.id).toBe('orbit-01');
    expect(parsedOrbit01.platforms.length).toBe(4);
    expect(parsedOrbit01.coins.length).toBe(13);
    expect(parsedOrbit01.obstacles[0]?.type).toBe('spinner');

    const minimal = parseLevelConfig({
      schemaVersion: 1,
      id: 'minimal-01',
      theme: 'orbit',
      spawn: [0, 1, 0],
      gravity: [0, -9.81, 0],
      fallY: -12,
      parSeconds: 90,
      platforms: [{ id: 'p1', position: [0, -0.25, 8], size: [5, 0.5, 20] }],
      coins: [{ id: 'c1', position: [0, 0.7, 3], value: 100 }],
      obstacles: [{ id: 'o1', type: 'spinner', position: [0, 0.5, 10], armLength: 2, angularSpeed: 1.2 }],
      checkpoints: [{ id: 'cp1', position: [0, 0.6, 12] }],
      goal: { position: [0, 0.6, 16], radius: 1.2 },
    });
    expect(minimal.platforms[0]?.type).toBe('box');
  });

  it('rejects missing or unsupported schemaVersion', () => {
    const missingVersion = cloneOrbit01();
    delete missingVersion.schemaVersion;
    expect(() => parseLevelConfig(missingVersion)).toThrow(LevelValidationError);

    const wrongVersion = cloneOrbit01();
    wrongVersion.schemaVersion = 2;
    expect(() => parseLevelConfig(wrongVersion)).toThrow(LevelValidationError);
  });

  it('rejects duplicate IDs across platforms, coins, obstacles, and checkpoints', () => {
    const dup = cloneOrbit01();
    (dup.coins as Array<{ id: string }>)[0]!.id = 'p1-start-runway';
    expect(() => parseLevelConfig(dup)).toThrow(/重复的实体 ID/);
  });

  it('rejects non-finite values, non-positive sizes, and unknown obstacle/theme types', () => {
    const badNumber = cloneOrbit01();
    badNumber.fallY = Number.NaN;
    expect(() => parseLevelConfig(badNumber)).toThrow(LevelValidationError);

    const badSize = cloneOrbit01();
    (badSize.platforms as Array<{ size: number[] }>)[0]!.size = [5, -1, 20];
    expect(() => parseLevelConfig(badSize)).toThrow(LevelValidationError);

    const badObstacle = cloneOrbit01();
    (badObstacle.obstacles as Array<Record<string, unknown>>)[0] = {
      id: 'o-unknown',
      type: 'blackhole',
      position: [0, 1, 10],
    };
    expect(() => parseLevelConfig(badObstacle)).toThrow(LevelValidationError);

    const badTheme = cloneOrbit01();
    badTheme.theme = 'unknown-galaxy';
    expect(() => parseLevelConfig(badTheme)).toThrow(LevelValidationError);
  });

  it('rejects unsafe spawn without platform support or goal overlapping spawn', () => {
    const unsupportedSpawn = cloneOrbit01();
    unsupportedSpawn.spawn = [50, 2, 0];
    expect(() => parseLevelConfig(unsupportedSpawn)).toThrow(/未找到支撑平台/);

    const overlappingGoal = cloneOrbit01();
    overlappingGoal.goal = { position: [0, 1.5, 0.2], radius: 1.2 };
    expect(() => parseLevelConfig(overlappingGoal)).toThrow(/终点与出生点过近/);
  });
});

describe('EntityFactoryRegistry', () => {
  it('registers factories, creates typed entities, and throws clearly on duplicate or unknown types', () => {
    const registry = new EntityFactoryRegistry<{ id: string }, { tag: string }, string>('test');
    registry.register('box', (cfg, ctx) => `${ctx.tag}:${cfg.id}`);

    expect(registry.has('box')).toBe(true);
    expect(registry.create('box', { id: 'p1' }, { tag: 'lvl' })).toBe('lvl:p1');
    expect(() => registry.register('box', () => '')).toThrow(/重复注册/);
    expect(() => registry.create('laser', { id: 'o1' }, { tag: 'lvl' })).toThrow(/未知实体类型/);
  });
});
