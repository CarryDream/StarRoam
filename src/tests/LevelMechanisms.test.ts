import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG, BUILTIN_LEVEL_CONFIGS, BUILTIN_LEVEL_PARSED } from '@/content/levels';
import {
  LevelValidationError,
  parseLevelConfig,
  type AudioBackend,
  type BallTelemetry,
  type LaserObstacleConfig,
  type LevelConfig,
  type MovingPlatformConfig,
  type RampPlatformConfig,
  type Vec3,
  type WorldAdapter,
} from '@/game/contracts';
import { GameSessionImpl } from '@/game/core';
import {
  computeRampColliderSpec,
  evaluateLaserState,
  evaluateMovingPlatformTransform,
  isBallTouchingActiveLaser,
  LevelManager,
  PlayerController,
} from '@/game/systems';

function createMockAudioBackend(): AudioBackend & { playedSfx: string[] } {
  const playedSfx: string[] = [];
  return {
    playedSfx,
    unlock: () => true,
    isUnlocked: () => true,
    isSuspended: () => false,
    setSuspended: () => {},
    setChannelGains: () => {},
    setMusicPlaying: () => {},
    setMusicDuckFactor: () => {},
    setRollingSpeed: () => {},
    playSynthSfx: (id) => {
      playedSfx.push(id);
      return 120;
    },
    playVoiceChirp: () => 220,
    dispose: () => {},
  };
}

class MechanismTestWorld implements WorldAdapter {
  public ballPos: Vec3 = [0, 1.5, 0];
  public teleportCalls: Vec3[] = [];
  public hazardEffects: Vec3[] = [];
  public portalEffects: Array<{ from: Vec3; to: Vec3 }> = [];
  private onFrameCb: ((deltaMs: number) => void) | null = null;

  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}
  public async loadLevelConfig(level: LevelConfig): Promise<void> {
    this.ballPos = [...level.spawn];
  }
  public resetEntities(): void {
    this.ballPos = [0, 1.5, 0];
  }
  public teleportBall(pos: Vec3): void {
    this.teleportCalls.push([...pos]);
    this.ballPos = [...pos];
  }
  public triggerHazardEffect(pos: Vec3): void {
    this.hazardEffects.push([...pos]);
  }
  public triggerPortalEffect(from: Vec3, to: Vec3): void {
    this.portalEffects.push({ from: [...from], to: [...to] });
  }
  public stepPhysics(): void {}
  public renderFrame(): void {}
  public startLoop(onFrame: (rawDeltaMs: number) => void): void {
    this.onFrameCb = onFrame;
  }
  public stopLoop(): void {
    this.onFrameCb = null;
  }
  public tick(deltaMs: number): void {
    this.onFrameCb?.(deltaMs);
  }
  public resize(): void {}
  public getBallTelemetry(): BallTelemetry {
    return {
      position: [...this.ballPos],
      linearVelocity: [0, 0, 0],
      grounded: true,
    };
  }
  public dispose(): void {
    this.stopLoop();
  }
}

describe('P7 Individual Mechanisms: Ramp, Moving Platform, Laser Gate & Warp Portal', () => {
  it('computes flush ramp collider geometry at arbitrary yaw orientations', () => {
    const ramp: RampPlatformConfig = {
      id: 'r-test',
      type: 'ramp',
      position: [0, 1.5, 17],
      size: [4.4, 1.5, 6],
      yaw: 0,
    };
    const spec = computeRampColliderSpec(ramp, 0.36);
    expect(spec.entryTopY).toBeCloseTo(1.5, 5);
    expect(spec.exitTopY).toBeCloseTo(3.0, 5);
    expect(spec.slopeLength).toBeCloseTo(Math.hypot(6, 1.5), 5);
    expect(spec.slopeAngle).toBeCloseTo(Math.atan2(1.5, 6), 5);
    // 斜坡表面中心 Y=2.25 向下偏移半厚*cos(angle)
    expect(spec.colliderCenter[1]).toBeLessThan(2.25);

    const reversed = computeRampColliderSpec({ ...ramp, yaw: Math.PI }, 0.36);
    expect(reversed.colliderCenter[2]).toBeLessThan(ramp.position[2]);
  });

  it('evaluates smooth moving platform kinematics with exact analytical velocity and zero-slip ball riding', () => {
    const moving: MovingPlatformConfig = {
      id: 'm-test',
      type: 'moving',
      position: [0, 2.75, 68.5],
      size: [4.4, 0.5, 4.4],
      travel: [0, 0, 4.0],
      periodSec: 5.0,
      phase: -Math.PI / 2,
      dwellSharpness: 1.4,
    };

    // t = 0 -> phase = -PI/2 -> sin = -1 -> 位于近端停靠点，速度严格归零
    const start = evaluateMovingPlatformTransform(moving, 0);
    expect(start.position[2]).toBeCloseTo(64.5, 4);
    expect(Math.abs(start.velocity[2])).toBeLessThan(1e-4);

    // t = 2.5 -> 半周期 -> 位于远端停靠点，速度严格归零
    const far = evaluateMovingPlatformTransform(moving, 2.5);
    expect(far.position[2]).toBeCloseTo(72.5, 4);
    expect(Math.abs(far.velocity[2])).toBeLessThan(1e-4);

    // 数值差分验证解析速度导数精度
    const tMid = 1.1;
    const eps = 1e-4;
    const pA = evaluateMovingPlatformTransform(moving, tMid - eps);
    const pB = evaluateMovingPlatformTransform(moving, tMid + eps);
    const mid = evaluateMovingPlatformTransform(moving, tMid);
    const numericVz = (pB.position[2] - pA.position[2]) / (2 * eps);
    expect(mid.velocity[2]).toBeCloseTo(numericVz, 3);

    // PlayerController 在移动平台上松开方向键应随平台速度同步而不被刹停到世界 0
    const controller = new PlayerController();
    const step = controller.step(
      { position: [0, 3.45, 68.5], linearVelocity: [0, 0, mid.velocity[2]], grounded: true },
      { grounded: true, normal: [0, 1, 0], distance: 0.45, surfaceVelocity: mid.velocity },
      { x: 0, z: 0, jumpPressed: false },
      1 / 60,
    );
    expect(Math.abs(step.impulse[2])).toBeLessThan(1e-5);

    // 在上升电梯上起跳应叠加向上电梯速度，防止低跳卡边
    const jumpOnLift = controller.step(
      { position: [0, 2.0, 47.4], linearVelocity: [0, 1.5, 0], grounded: true },
      { grounded: true, normal: [0, 1, 0], distance: 0.45, surfaceVelocity: [0, 1.5, 0] },
      { x: 0, z: 0, jumpPressed: true },
      1 / 60,
    );
    expect(jumpOnLift.jumped).toBe(true);
    expect(jumpOnLift.impulse[1]).toBeCloseTo(5.0, 3);
  });

  it('cycles laser gate predictably through off -> warning -> active and triggers hazard failure on touch', async () => {
    const laser: LaserObstacleConfig = {
      id: 'l-test',
      type: 'laser',
      position: [0, 0, 10],
      width: 4.0,
      height: 1.7,
      yaw: 0,
      activeSec: 1.5,
      inactiveSec: 2.5,
      warningSec: 0.7,
      phaseOffsetSec: 0,
    };

    // 0.0..1.8s: 安全关闭期（不触发伤害）
    expect(evaluateLaserState(laser, 0.5).phase).toBe('off');
    expect(isBallTouchingActiveLaser([0, 0.5, 10], 0.45, laser, 0.5)).toBe(false);

    // 1.8..2.5s: 琥珀色预警期（清晰提示但仍不致死）
    expect(evaluateLaserState(laser, 2.1).phase).toBe('warning');
    expect(isBallTouchingActiveLaser([0, 0.5, 10], 0.45, laser, 2.1)).toBe(false);

    // 2.5..4.0s: 猩红激活危险期（撞入光幕命中，偏离光幕不命中）
    expect(evaluateLaserState(laser, 3.0).phase).toBe('active');
    expect(isBallTouchingActiveLaser([0, 0.6, 10], 0.45, laser, 3.0)).toBe(true);
    expect(isBallTouchingActiveLaser([0, 0.6, 12.5], 0.45, laser, 3.0)).toBe(false);

    // 旋转 90° 的激光门（沿 Z 轴展开、阻挡 X 方向）
    const rotatedLaser: LaserObstacleConfig = { ...laser, yaw: Math.PI / 2 };
    expect(isBallTouchingActiveLaser([0, 0.6, 11.2], 0.45, rotatedLaser, 3.0)).toBe(true);
    expect(isBallTouchingActiveLaser([2.5, 0.6, 10], 0.45, rotatedLaser, 3.0)).toBe(false);

    // 集成 GameSession 验证激光激活时触碰发射 player:failed(hazard) 并重生
    const laserLevel = {
      schemaVersion: 1,
      id: 'laser-unit-lvl',
      theme: 'orbit',
      spawn: [0, 1.5, 0],
      gravity: [0, -9.81, 0],
      fallY: -12,
      parSeconds: 40,
      platforms: [{ id: 'p1', type: 'box', position: [0, -0.25, 8], size: [5, 0.5, 22] }],
      obstacles: [{ ...laser, phaseOffsetSec: 2.6 }], // 开局即处于 active 态便于确定性验证
      goal: { position: [0, 1.1, 17], radius: 1.4 },
    };

    const world = new MechanismTestWorld();
    const audio = createMockAudioBackend();
    const session = new GameSessionImpl({
      world,
      initialLevels: [laserLevel],
      audioBackend: audio,
    });
    const failedHandler = vi.fn();
    session.events.on('player:failed', failedHandler);

    await session.load('laser-unit-lvl');
    session.start();

    world.ballPos = [0, 0.55, 10];
    world.tick(17);

    expect(failedHandler).toHaveBeenCalledTimes(1);
    expect(failedHandler).toHaveBeenCalledWith(expect.objectContaining({ reason: 'hazard' }));
    expect(world.hazardEffects).toHaveLength(1);
    expect(world.teleportCalls[0]).toEqual([0, 1.5, 0]);
    expect(audio.playedSfx).toContain('collision');
    session.dispose();
  });

  it('triggers warp portals with cooldown protection, bidirectional support, and portal audio feedback', async () => {
    const portalLevel = {
      schemaVersion: 1,
      id: 'portal-unit-lvl',
      theme: 'orbit',
      spawn: [0, 1.5, 0],
      gravity: [0, -9.81, 0],
      fallY: -12,
      parSeconds: 40,
      platforms: [
        { id: 'p1', type: 'box', position: [0, -0.25, 4], size: [5, 0.5, 12] },
        { id: 'p2', type: 'box', position: [0, 2.75, 28], size: [5, 0.5, 12] },
      ],
      portals: [
        {
          id: 'warp-1',
          position: [0, 1.1, 8],
          target: [0, 3.9, 24],
          radius: 1.25,
          cooldownMs: 1200,
          bidirectional: true,
        },
      ],
      goal: { position: [0, 4.1, 32], radius: 1.4 },
    };

    // 纯算法 LevelManager 校验单/双向冷却防回弹
    const lm = new LevelManager([portalLevel]);
    lm.activateLevel('portal-unit-lvl');
    const firstWarp = lm.evaluateStep([0, 1.0, 8], 0.45, 500);
    expect(firstWarp.portalTrigger).toEqual({
      id: 'warp-1',
      from: [0, 1.1, 8],
      to: [0, 3.9, 24],
    });
    // 冷却期内停在出口不会立刻被双向传回
    const blockedReturn = lm.evaluateStep([0, 3.9, 24], 0.45, 900);
    expect(blockedReturn.portalTrigger).toBeNull();
    // 冷却结束后双向传送生效
    const allowedReturn = lm.evaluateStep([0, 3.9, 24], 0.45, 1800);
    expect(allowedReturn.portalTrigger?.to).toEqual([0, 1.1, 8]);

    // GameSession 集成验证事件、传送与音效
    const world = new MechanismTestWorld();
    const audio = createMockAudioBackend();
    const session = new GameSessionImpl({
      world,
      initialLevels: [portalLevel],
      audioBackend: audio,
    });
    const teleportedHandler = vi.fn();
    session.events.on('player:teleported', teleportedHandler);

    await session.load('portal-unit-lvl');
    session.start();

    world.ballPos = [0, 1.0, 8];
    world.tick(17);

    expect(teleportedHandler).toHaveBeenCalledTimes(1);
    expect(world.ballPos).toEqual([0, 3.9, 24]);
    expect(world.portalEffects).toHaveLength(1);
    expect(audio.playedSfx).toContain('portal');
    session.dispose();
  });

  it('rejects invalid moving travel, invalid laser warningSec, and invalid portal geometry', () => {
    const base = {
      schemaVersion: 1,
      id: 'bad-mech',
      theme: 'orbit',
      spawn: [0, 1.5, 0],
      gravity: [0, -9.81, 0],
      fallY: -12,
      parSeconds: 60,
      platforms: [{ id: 'p1', type: 'box', position: [0, -0.25, 4], size: [5, 0.5, 12] }],
      goal: { position: [0, 1.1, 9], radius: 1.4 },
    };

    expect(() =>
      parseLevelConfig({
        ...base,
        platforms: [
          ...base.platforms,
          { id: 'm-zero', type: 'moving', position: [0, 0, 14], size: [4, 0.5, 4], travel: [0, 0, 0] },
        ],
      }),
    ).toThrow(LevelValidationError);

    expect(() =>
      parseLevelConfig({
        ...base,
        obstacles: [
          {
            id: 'l-bad',
            type: 'laser',
            position: [0, 0, 6],
            activeSec: 1.5,
            inactiveSec: 1.0,
            warningSec: 1.2,
          },
        ],
      }),
    ).toThrow(/warningSec/);

    expect(() =>
      parseLevelConfig({
        ...base,
        portals: [{ id: 'pt-bad', position: [0, 1.1, 6], target: [0, 1.1, 6.5], radius: 1.2 }],
      }),
    ).toThrow(/出入口过近/);
  });

  it('validates all 8 builtin levels with chapter-progressive difficulty, par time, and complete mechanism coverage', () => {
    expect(BUILTIN_LEVEL_CONFIGS).toHaveLength(8);
    expect(BUILTIN_LEVEL_PARSED).toHaveLength(8);
    expect(BUILTIN_LEVEL_CATALOG.map((c) => c.id)).toEqual([
      'orbit-01',
      'orbit-02',
      'orbit-03',
      'orbit-04',
      'orbit-05',
      'orbit-06',
      'orbit-07',
      'orbit-08',
    ]);

    // 校验第一章（1..5）与第二章（6..8）各自难度与目标时间逐级递进
    const chapter1 = BUILTIN_LEVEL_CATALOG.slice(0, 5);
    const chapter2 = BUILTIN_LEVEL_CATALOG.slice(5, 8);
    for (const chapter of [chapter1, chapter2]) {
      for (let i = 1; i < chapter.length; i += 1) {
        expect(chapter[i]!.difficulty).toBeGreaterThanOrEqual(chapter[i - 1]!.difficulty);
        expect(chapter[i]!.parSeconds).toBeGreaterThanOrEqual(chapter[i - 1]!.parSeconds);
      }
    }
    expect(chapter2.map((c) => c.difficulty)).toEqual([3, 4, 5]);

    // 校验八关覆盖全部核心机关（含 Route C 护轨、加速/弹跳垫、弹射柱、碎裂踏板与低重力）
    const [l1, l2, l3, l4, l5, l6, l7, l8] = BUILTIN_LEVEL_PARSED;
    expect(l1!.obstacles.some((o) => o.type === 'spinner')).toBe(true);
    expect(l2!.platforms.some((p) => p.type === 'ramp')).toBe(true);
    expect(l3!.obstacles.some((o) => o.type === 'laser')).toBe(true);
    expect(l3!.obstacles.filter((o) => o.type === 'spinner').length).toBeGreaterThanOrEqual(2);
    expect(
      l4!.platforms.some((p) => p.type === 'moving' && Math.abs(p.travel[1]) >= 1),
    ).toBe(true);
    expect(
      l4!.platforms.some((p) => p.type === 'moving' && Math.hypot(p.travel[0], p.travel[2]) >= 2),
    ).toBe(true);
    expect(l5!.portals.length).toBeGreaterThanOrEqual(2);
    expect(l5!.platforms.some((p) => p.type === 'ramp')).toBe(true);
    expect(l5!.platforms.some((p) => p.type === 'moving')).toBe(true);
    expect(l5!.obstacles.some((o) => o.type === 'laser')).toBe(true);
    expect(l5!.obstacles.some((o) => o.type === 'spinner')).toBe(true);

    // Chapter 2 (orbit-06..08): 170m-215m 扩展机关关卡校验
    expect(l6!.goal.position[2]).toBeGreaterThanOrEqual(170);
    expect(l6!.platforms.some((p) => p.guardrails === 'both')).toBe(true);
    expect(l6!.pads.some((p) => p.type === 'boost')).toBe(true);
    expect(l6!.pads.some((p) => p.type === 'jump')).toBe(true);
    expect(l6!.obstacles.some((o) => o.type === 'bumper')).toBe(true);

    expect(l7!.goal.position[2]).toBeGreaterThanOrEqual(185);
    expect(l7!.platforms.some((p) => p.type === 'collapsing')).toBe(true);
    expect(l7!.platforms.some((p) => (p.friction ?? 1) <= 0.4)).toBe(true);
    expect(l7!.pads.some((p) => p.type === 'boost')).toBe(true);
    expect(l7!.pads.some((p) => p.type === 'jump')).toBe(true);
    expect(l7!.obstacles.some((o) => o.type === 'bumper')).toBe(true);

    expect(l8!.goal.position[2]).toBeGreaterThanOrEqual(210);
    expect(l8!.gravity[1]).toBeCloseTo(-6.8, 2);
    expect(l8!.platforms.some((p) => p.type === 'ramp')).toBe(true);
    expect(l8!.platforms.some((p) => p.type === 'moving')).toBe(true);
    expect(l8!.platforms.some((p) => p.type === 'collapsing')).toBe(true);
    expect(l8!.pads.some((p) => p.type === 'boost')).toBe(true);
    expect(l8!.pads.some((p) => p.type === 'jump')).toBe(true);
    expect(l8!.obstacles.some((o) => o.type === 'bumper')).toBe(true);
    expect(l8!.obstacles.some((o) => o.type === 'laser')).toBe(true);
    expect(l8!.portals.length).toBeGreaterThanOrEqual(1);
  });
});
