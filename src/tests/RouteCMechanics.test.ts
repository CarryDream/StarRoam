import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import { MemoryStorageAdapter } from '@/game/adapters';
import {
  DEFAULT_GUARDRAIL_ASSIST,
  LevelValidationError,
  parseLevelConfig,
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  type AudioBackend,
  type BallTelemetry,
  type BoostPadConfig,
  type BumperObstacleConfig,
  type CollapsingPlatformConfig,
  type CollapsingPlatformPhase,
  type JumpPadConfig,
  type LevelConfig,
  type Vec3,
  type WorldAdapter,
} from '@/game/contracts';
import {
  createProgressionService,
  GameSessionImpl,
  resolveGuardrailAssist,
  updateGuardrailAssist,
} from '@/game/core';
import {
  computeBoostPadVelocity,
  computeBumperBounceVelocity,
  computeJumpPadVelocity,
  createCollapsingPlatformState,
  createDefaultSaveData,
  isBallOnBoostPad,
  isBallOnCollapsingPlatform,
  isBallOnJumpPad,
  isBallTouchingBumper,
  LevelManager,
  PlayerController,
  resolveEffectiveGuardrails,
  SaveManager,
  stepCollapsingPlatformState,
} from '@/game/systems';
import { resolveLevelAtmospherePreset } from '@/game/themes/UnifiedVisualPreset';

function createBaseRawLevel() {
  return {
    schemaVersion: 1 as const,
    id: 'route-c-test-lvl',
    theme: 'orbit' as const,
    spawn: [0, 1.5, 0] as Vec3,
    gravity: [0, -9.81, 0] as Vec3,
    fallY: -12,
    parSeconds: 90,
    platforms: [
      { id: 'p-start', type: 'box' as const, position: [0, -0.25, 10] as Vec3, size: [5, 0.5, 24] as Vec3 },
    ],
    goal: { position: [0, 1.1, 20] as Vec3, radius: 1.5 },
  };
}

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

class RouteCTestWorld implements WorldAdapter {
  public ballPos: Vec3 = [0, 0.45, 0];
  public ballVel: Vec3 = [0, 0, 0];
  public grounded = true;
  public guardrailAssistCalls: boolean[] = [];
  public boostEffects: Array<{ id: string; position: Vec3; direction: [number, number] }> = [];
  public jumpEffects: Array<{ id: string; position: Vec3 }> = [];
  public bumperEffects: Array<{ id: string; position: Vec3 }> = [];
  public collapsingSyncs: Array<{ id: string; phase: CollapsingPlatformPhase; progress: number }> = [];
  public appliedImpulses: Vec3[] = [];
  private onFrameCb: ((deltaMs: number) => void) | null = null;

  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}
  public async loadLevelConfig(level: LevelConfig): Promise<void> {
    this.ballPos = [...level.spawn];
    this.ballVel = [0, 0, 0];
  }
  public resetEntities(): void {
    this.ballPos = [0, 1.5, 0];
    this.ballVel = [0, 0, 0];
  }
  public setGuardrailAssist(enabled: boolean): void {
    this.guardrailAssistCalls.push(enabled);
  }
  public triggerBoostPadEffect(padId: string, position: Vec3, direction: [number, number]): void {
    this.boostEffects.push({ id: padId, position: [...position], direction: [...direction] });
  }
  public triggerJumpPadEffect(padId: string, position: Vec3): void {
    this.jumpEffects.push({ id: padId, position: [...position] });
  }
  public triggerBumperEffect(bumperId: string, position: Vec3): void {
    this.bumperEffects.push({ id: bumperId, position: [...position] });
  }
  public syncCollapsingPlatform(
    platformId: string,
    phase: CollapsingPlatformPhase,
    phaseProgress: number,
  ): void {
    this.collapsingSyncs.push({ id: platformId, phase, progress: phaseProgress });
  }
  public applyBallImpulse(impulse: Vec3): void {
    this.appliedImpulses.push([...impulse]);
    this.ballVel = [
      this.ballVel[0] + impulse[0],
      this.ballVel[1] + impulse[1],
      this.ballVel[2] + impulse[2],
    ];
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
      linearVelocity: [...this.ballVel],
      grounded: this.grounded,
    };
  }
  public dispose(): void {
    this.stopLoop();
  }
}

describe('Route C Mechanics, Guardrails & Multi-Theme Atmospheres', () => {
  describe('Zod Schema Validation for Guardrails, Collapsing Platforms, Bumpers & Pads', () => {
    it('defaults guardrails to "none" and pads to [] for backward compatibility', () => {
      const parsed = parseLevelConfig(createBaseRawLevel());
      expect(parsed.platforms[0]?.guardrails).toBe('none');
      expect(parsed.pads).toEqual([]);
    });

    it('parses guardrails modes, collapsing platforms, bumpers, boost pads, and jump pads with defaults', () => {
      const parsed = parseLevelConfig({
        ...createBaseRawLevel(),
        platforms: [
          {
            id: 'p-start',
            type: 'box',
            position: [0, -0.25, 10],
            size: [5, 0.5, 24],
            guardrails: 'both',
          },
          {
            id: 'r-launch',
            type: 'ramp',
            position: [0, 0, 25],
            size: [4.4, 1.5, 6],
            guardrails: 'left',
          },
          {
            id: 'c-tile-1',
            type: 'collapsing',
            position: [0, 1.25, 32],
            size: [4, 0.5, 4],
            guardrails: 'right',
          },
        ],
        obstacles: [
          {
            id: 'b-pinball-1',
            type: 'bumper',
            position: [1.2, 0, 12],
          },
        ],
        pads: [
          {
            id: 'pad-boost-1',
            type: 'boost',
            position: [0, 0, 8],
            size: [2.8, 5.2],
            direction: [0, 1],
          },
          {
            id: 'pad-jump-1',
            type: 'jump',
            position: [0, 0, 16],
          },
        ],
      });

      const collapsing = parsed.platforms[2] as CollapsingPlatformConfig;
      expect(collapsing.type).toBe('collapsing');
      expect(collapsing.guardrails).toBe('right');
      expect(collapsing.delaySec).toBe(0.65);
      expect(collapsing.respawnSec).toBe(3.5);

      const bumper = parsed.obstacles[0] as BumperObstacleConfig;
      expect(bumper.type).toBe('bumper');
      expect(bumper.radius).toBe(0.85);
      expect(bumper.bounceSpeed).toBe(10.5);
      expect(bumper.scoreValue).toBe(50);
      expect(bumper.cooldownMs).toBe(260);

      const boostPad = parsed.pads[0] as BoostPadConfig;
      expect(boostPad.type).toBe('boost');
      expect(boostPad.boostSpeed).toBe(14.5);
      expect(boostPad.durationSec).toBe(0.85);
      expect(boostPad.cooldownMs).toBe(320);

      const jumpPad = parsed.pads[1] as JumpPadConfig;
      expect(jumpPad.type).toBe('jump');
      expect(jumpPad.radius).toBe(1.25);
      expect(jumpPad.launchVelocityY).toBe(10.2);
      expect(jumpPad.forwardBoost).toEqual([0, 0]);
      expect(jumpPad.cooldownMs).toBe(380);
    });

    it('rejects out-of-range collapsing/bumper/pad fields, zero boost direction, and duplicate pad IDs', () => {
      const base = createBaseRawLevel();

      expect(() =>
        parseLevelConfig({
          ...base,
          platforms: [
            ...base.platforms,
            { id: 'c-bad', type: 'collapsing', position: [0, 0, 26], size: [4, 0.5, 4], delaySec: 0.1 },
          ],
        }),
      ).toThrow(LevelValidationError);

      expect(() =>
        parseLevelConfig({
          ...base,
          obstacles: [{ id: 'b-bad', type: 'bumper', position: [0, 0, 8], bounceSpeed: 25 }],
        }),
      ).toThrow(LevelValidationError);

      expect(() =>
        parseLevelConfig({
          ...base,
          pads: [
            {
              id: 'pad-zero-dir',
              type: 'boost',
              position: [0, 0, 8],
              size: [2.5, 4],
              direction: [0, 0],
            },
          ],
        }),
      ).toThrow(/非零水平方向向量/);

      expect(() =>
        parseLevelConfig({
          ...base,
          pads: [
            {
              id: 'p-start', // 与平台 ID 重复
              type: 'jump',
              position: [0, 0, 12],
            },
          ],
        }),
      ).toThrow(/重复的实体 ID/);
    });
  });

  describe('Guardrail Effective Side Resolution', () => {
    it('upgrades "none" to "both" on box/ramp/collapsing when assist is enabled while preserving explicit openings', () => {
      const boxNone = { id: 'p1', type: 'box' as const, position: [0, 0, 0] as Vec3, size: [5, 0.5, 10] as Vec3, guardrails: 'none' as const };
      const boxLeft = { ...boxNone, id: 'p2', guardrails: 'left' as const };
      const rampNone = { id: 'r1', type: 'ramp' as const, position: [0, 0, 0] as Vec3, size: [4, 1.5, 6] as Vec3, yaw: 0, guardrails: 'none' as const };
      const collapsingNone = { id: 'c1', type: 'collapsing' as const, position: [0, 0, 0] as Vec3, size: [4, 0.5, 4] as Vec3, delaySec: 0.65, respawnSec: 3.5, guardrails: 'none' as const };
      const movingNone = { id: 'm1', type: 'moving' as const, position: [0, 0, 0] as Vec3, size: [4, 0.5, 4] as Vec3, travel: [0, 0, 4] as Vec3, periodSec: 5, phase: 0, dwellSharpness: 1.4, guardrails: 'none' as const };

      expect(resolveEffectiveGuardrails(boxNone, false)).toBe('none');
      expect(resolveEffectiveGuardrails(boxNone, true)).toBe('both');
      expect(resolveEffectiveGuardrails(boxLeft, true)).toBe('left');
      expect(resolveEffectiveGuardrails(rampNone, true)).toBe('both');
      expect(resolveEffectiveGuardrails(collapsingNone, true)).toBe('both');
      expect(resolveEffectiveGuardrails(movingNone, true)).toBe('none');
    });
  });

  describe('Collapsing Platform Pure State Machine', () => {
    const tile: CollapsingPlatformConfig = {
      id: 'collapse-1',
      type: 'collapsing',
      position: [0, -0.25, 12],
      size: [4, 0.5, 4],
      delaySec: 0.65,
      respawnSec: 3.5,
      guardrails: 'none',
    };

    it('cycles solid -> shaking -> collapsed -> solid accurately', () => {
      expect(isBallOnCollapsingPlatform([0, 0.45, 12], 0.45, tile)).toBe(true);
      expect(isBallOnCollapsingPlatform([0, 2.2, 12], 0.45, tile)).toBe(false);
      expect(isBallOnCollapsingPlatform([4.5, 0.45, 12], 0.45, tile)).toBe(false);

      let state = createCollapsingPlatformState();
      expect(state.phase).toBe('solid');

      // 未踏上保持 solid
      const idle = stepCollapsingPlatformState(state, tile, false, 0.1);
      expect(idle.state.phase).toBe('solid');
      expect(idle.transitionedTo).toBeNull();

      // 踏上瞬间切换 shaking
      const trigger = stepCollapsingPlatformState(state, tile, true, 0.016);
      expect(trigger.state.phase).toBe('shaking');
      expect(trigger.transitionedTo).toBe('shaking');
      state = trigger.state;

      // 震动 0.35s 仍在 shaking
      const midShake = stepCollapsingPlatformState(state, tile, false, 0.35);
      expect(midShake.state.phase).toBe('shaking');
      expect(midShake.state.phaseProgress).toBeCloseTo(0.35 / 0.65, 3);
      state = midShake.state;

      // 再经 0.35s（总 0.70s >= 0.65s）切换 collapsed
      const collapsed = stepCollapsingPlatformState(state, tile, false, 0.35);
      expect(collapsed.state.phase).toBe('collapsed');
      expect(collapsed.transitionedTo).toBe('collapsed');
      state = collapsed.state;

      // 坍塌中 2.0s 保持 collapsed
      const midCollapse = stepCollapsingPlatformState(state, tile, false, 2.0);
      expect(midCollapse.state.phase).toBe('collapsed');
      expect(midCollapse.state.phaseProgress).toBeCloseTo(2.0 / 3.5, 3);
      state = midCollapse.state;

      // 再经 1.6s（总 3.6s >= 3.5s）恢复 solid
      const respawned = stepCollapsingPlatformState(state, tile, false, 1.6);
      expect(respawned.state.phase).toBe('solid');
      expect(respawned.transitionedTo).toBe('solid');
    });
  });

  describe('PlayerController Boost Speed-Cap Window & Pad/Bumper Velocity Math', () => {
    it('allows PlayerController to exceed 7 m/s during boost window and smoothly taper back down', () => {
      const controller = new PlayerController();
      const dt = 1 / 60;
      controller.activateSpeedBoost(14.5, 0.85);
      expect(controller.getEffectiveMaxSpeed()).toBeCloseTo(14.5, 3);

      // 以 14.5 m/s 前推期间不会立即被截断回 7 m/s
      let vz = 14.5;
      for (let i = 0; i < 20; i += 1) {
        const step = controller.step(
          { position: [0, 0.45, i * 0.2], linearVelocity: [0, 0, vz], grounded: true },
          { grounded: true, normal: [0, 1, 0], distance: 0.45 },
          { x: 0, z: 1, jumpPressed: false },
          dt,
        );
        vz += step.impulse[2];
      }
      expect(vz).toBeGreaterThan(13.5);

      // 窗口结束后平滑回归 7 m/s 上限
      for (let i = 0; i < 60; i += 1) {
        const step = controller.step(
          { position: [0, 0.45, 5], linearVelocity: [0, 0, vz], grounded: true },
          { grounded: true, normal: [0, 1, 0], distance: 0.45 },
          { x: 0, z: 1, jumpPressed: false },
          dt,
        );
        vz += step.impulse[2];
      }
      expect(controller.getEffectiveMaxSpeed()).toBeCloseTo(7, 3);
      expect(vz).toBeCloseTo(7, 2);
    });

    it('computes accurate boost pad, jump pad, and pinball bumper triggers & velocities', () => {
      const boostPad: BoostPadConfig = {
        id: 'bp-1',
        type: 'boost',
        position: [0, 0, 10],
        size: [3, 5],
        direction: [0, 2], // 未归一化，应自动归一化为 [0, 1]
        boostSpeed: 15,
        durationSec: 0.9,
        cooldownMs: 320,
      };
      expect(isBallOnBoostPad([0, 0.45, 10], 0.45, boostPad)).toBe(true);
      expect(isBallOnBoostPad([3.5, 0.45, 10], 0.45, boostPad)).toBe(false);
      const boostRes = computeBoostPadVelocity([2, 0, 5], boostPad);
      expect(boostRes.direction).toEqual([0, 1]);
      expect(boostRes.targetVelocityXZ[1]).toBeGreaterThanOrEqual(14.8);
      expect(Math.abs(boostRes.targetVelocityXZ[0])).toBeLessThan(1.1);

      const jumpPad: JumpPadConfig = {
        id: 'jp-1',
        type: 'jump',
        position: [0, 0, 14],
        radius: 1.25,
        launchVelocityY: 11.4,
        forwardBoost: [0, 3.2],
        cooldownMs: 380,
      };
      expect(isBallOnJumpPad([0.4, 0.45, 14.3], 0.45, jumpPad)).toBe(true);
      expect(isBallOnJumpPad([3.2, 0.45, 14], 0.45, jumpPad)).toBe(false);
      const jumpVel = computeJumpPadVelocity([0.5, 0, 4.0], jumpPad);
      expect(jumpVel[0]).toBeCloseTo(0.5, 4);
      expect(jumpVel[1]).toBeCloseTo(11.4, 4);
      expect(jumpVel[2]).toBeCloseTo(7.2, 4);

      const bumper: BumperObstacleConfig = {
        id: 'bmp-1',
        type: 'bumper',
        position: [0, 0, 18],
        radius: 0.9,
        bounceSpeed: 11.5,
        scoreValue: 75,
        cooldownMs: 260,
      };
      expect(isBallTouchingBumper([1.3, 0.45, 18], 0.45, bumper)).toBe(true);
      expect(isBallTouchingBumper([2.8, 0.45, 18], 0.45, bumper)).toBe(false);
      const bounce = computeBumperBounceVelocity([1.2, 0.45, 18], [-4, 0, 0], bumper);
      expect(bounce.normalXZ[0]).toBeCloseTo(1, 4);
      expect(bounce.normalXZ[1]).toBeCloseTo(0, 4);
      expect(bounce.velocity[0]).toBeCloseTo(11.5, 4);
      expect(bounce.velocity[1]).toBeGreaterThanOrEqual(1.8);
    });

    it('enforces independent cooldowns for boost pads, jump pads, and bumpers in LevelManager', () => {
      const lm = new LevelManager([
        {
          ...createBaseRawLevel(),
          obstacles: [{ id: 'bmp-cd', type: 'bumper', position: [0, 0, 15], cooldownMs: 300, scoreValue: 60 }],
          pads: [
            { id: 'bp-cd', type: 'boost', position: [0, 0, 6], size: [3, 4], direction: [0, 1], cooldownMs: 400 },
            { id: 'jp-cd', type: 'jump', position: [0, 0, 11], radius: 1.25, cooldownMs: 500 },
          ],
        },
      ]);
      lm.activateLevel('route-c-test-lvl');

      // Boost pad 冷却验证
      expect(lm.evaluateStep([0, 0.45, 6], 0.45, 100).boostPadTrigger?.id).toBe('bp-cd');
      expect(lm.evaluateStep([0, 0.45, 6], 0.45, 300).boostPadTrigger).toBeNull();
      expect(lm.evaluateStep([0, 0.45, 6], 0.45, 520).boostPadTrigger?.id).toBe('bp-cd');

      // Jump pad 冷却验证
      expect(lm.evaluateStep([0, 0.45, 11], 0.45, 600).jumpPadTrigger?.id).toBe('jp-cd');
      expect(lm.evaluateStep([0, 0.45, 11], 0.45, 900).jumpPadTrigger).toBeNull();
      expect(lm.evaluateStep([0, 0.45, 11], 0.45, 1150).jumpPadTrigger?.id).toBe('jp-cd');

      // Bumper 冷却与非致死加分验证
      const hit1 = lm.evaluateStep([1.1, 0.45, 15], 0.45, 1200);
      expect(hit1.bumperHit?.id).toBe('bmp-cd');
      expect(hit1.bumperHit?.scoreValue).toBe(60);
      expect(hit1.hazardHit).toBeNull();
      expect(lm.evaluateStep([1.1, 0.45, 15], 0.45, 1350).bumperHit).toBeNull();
      expect(lm.evaluateStep([1.1, 0.45, 15], 0.45, 1550).bumperHit?.id).toBe('bmp-cd');
      expect(lm.getProgressSnapshot()?.rawScore).toBe(120);
    });
  });

  describe('GameSession End-to-End Integration for Route C Events, SFX, Bonus Score & Guardrail Assist', () => {
    it('dispatches pad/bumper/collapsing events, SFX, bonus score, and guardrailAssist toggle', async () => {
      const level = {
        ...createBaseRawLevel(),
        platforms: [
          { id: 'p-start', type: 'box', position: [0, -0.25, 6], size: [5, 0.5, 16] },
          {
            id: 'c-bridge',
            type: 'collapsing',
            position: [0, -0.25, 18],
            size: [4, 0.5, 4],
            delaySec: 0.3,
            respawnSec: 1.5,
          },
          { id: 'p-end', type: 'box', position: [0, -0.25, 28], size: [5, 0.5, 14] },
        ],
        obstacles: [
          { id: 'bmp-1', type: 'bumper', position: [0, 0, 24], radius: 0.9, bounceSpeed: 10.5, scoreValue: 80 },
        ],
        pads: [
          { id: 'bp-1', type: 'boost', position: [0, 0, 5], size: [3, 4], direction: [0, 1], boostSpeed: 14.5 },
          { id: 'jp-1', type: 'jump', position: [0, 0, 11], radius: 1.3, launchVelocityY: 10.8 },
        ],
        goal: { position: [0, 1.1, 32], radius: 1.5 },
      };

      const world = new RouteCTestWorld();
      const audio = createMockAudioBackend();
      const session = new GameSessionImpl({
        world,
        initialLevels: [level],
        audioBackend: audio,
      });

      const boostSpy = vi.fn();
      const jumpSpy = vi.fn();
      const bumperSpy = vi.fn();
      const collapsingSpy = vi.fn();
      session.events.on('pad:boost', boostSpy);
      session.events.on('pad:jump', jumpSpy);
      session.events.on('bumper:hit', bumperSpy);
      session.events.on('platform:collapsing', collapsingSpy);

      await session.load('route-c-test-lvl');
      expect(session.getDiagnostics().guardrailAssist).toBe(false);

      session.setGuardrailAssist(true);
      expect(session.getDiagnostics().guardrailAssist).toBe(true);
      expect(world.guardrailAssistCalls).toEqual([false, true]);

      session.setGuardrailAssist(false);
      expect(session.getDiagnostics().guardrailAssist).toBe(false);
      expect(world.guardrailAssistCalls).toEqual([false, true, false]);

      session.setGuardrailAssist(true);
      expect(session.getDiagnostics().guardrailAssist).toBe(true);

      session.start();

      // 1. 触发加速带
      world.ballPos = [0, 0.45, 5];
      world.tick(17);
      expect(boostSpy).toHaveBeenCalledTimes(1);
      expect(world.boostEffects).toHaveLength(1);
      expect(audio.playedSfx).toContain('boost');

      // 2. 触发弹跳垫
      world.ballPos = [0, 0.45, 11];
      world.tick(17);
      expect(jumpSpy).toHaveBeenCalledTimes(1);
      expect(world.jumpEffects).toHaveLength(1);
      expect(audio.playedSfx).toContain('jump-pad');

      // 3. 触发碎裂踏板 shaking -> collapsed
      world.ballPos = [0, 0.45, 18];
      world.tick(17);
      expect(collapsingSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'c-bridge', phase: 'shaking' }),
      );
      expect(audio.playedSfx).toContain('collapse-warn');

      // 推进 > 300ms 使踏板坍塌
      for (let i = 0; i < 20; i += 1) {
        world.tick(17);
      }
      expect(collapsingSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'c-bridge', phase: 'collapsed' }),
      );

      // 4. 触发霓虹弹射柱（非致死加分 + 音效 + 视觉反馈）
      world.ballPos = [1.1, 0.45, 24];
      world.tick(17);
      expect(bumperSpy).toHaveBeenCalledTimes(1);
      expect(world.bumperEffects).toHaveLength(1);
      expect(audio.playedSfx).toContain('bumper');
      expect(session.getSnapshot().scoreHud.score).toBe(80);
      expect(session.getSnapshot().levelProgress?.collectedCoins).toBe(0);
      expect(session.getPhase()).toBe('playing');

      session.dispose();
    });
  });

  describe('Guardrail Assist Persistence & Multi-Theme Atmospheres', () => {
    it('persists guardrailAssist in SaveManager V2 & progressionService while keeping default false', () => {
      const storage = new MemoryStorageAdapter();
      const saveManager = new SaveManager({
        storage,
        catalog: BUILTIN_LEVEL_CATALOG,
        nowMs: () => 20_000,
      });

      const initial = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 10_000);
      expect(DEFAULT_GUARDRAIL_ASSIST).toBe(false);
      expect(resolveGuardrailAssist(initial.settings)).toBe(false);

      const enabledSave = updateGuardrailAssist(initial, true, 15_000);
      expect(enabledSave.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
      expect(enabledSave.settings.guardrailAssist).toBe(true);
      expect(resolveGuardrailAssist(enabledSave.settings)).toBe(true);

      // 幂等检查
      expect(updateGuardrailAssist(enabledSave, true, 16_000)).toBe(enabledSave);

      expect(saveManager.save(enabledSave).status).toBe('ok');
      const reloaded = saveManager.load();
      expect(reloaded.status).toBe('ok');
      expect(reloaded.data.settings.guardrailAssist).toBe(true);

      // 通过 ProgressionService 门面关闭并持久化
      const service = createProgressionService({
        storage,
        catalog: BUILTIN_LEVEL_CATALOG,
        nowMs: () => 25_000,
      });
      const disabledSave = service.updateGuardrailAssist(reloaded.data, false);
      expect(disabledSave.settings.guardrailAssist).toBe(false);
      service.save(disabledSave);
      expect(service.load().data.settings.guardrailAssist).toBe(false);

      // 兼容旧版无 guardrailAssist 字段的 V2 存档
      const legacyV2 = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 5_000);
      delete legacyV2.settings.guardrailAssist;
      storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(legacyV2));
      const legacyLoad = saveManager.load();
      expect(legacyLoad.status).toBe('ok');
      expect(resolveGuardrailAssist(legacyLoad.data.settings)).toBe(false);
    });

    it('provides 3 distinct dark-cosmic atmosphere presets for orbit-06, orbit-07, and orbit-08', () => {
      const a6 = resolveLevelAtmospherePreset('orbit-06');
      const a7 = resolveLevelAtmospherePreset('orbit-07');
      const a8 = resolveLevelAtmospherePreset('orbit-08');

      expect(a6.levelId).toBe('orbit-06');
      expect(a6.fogDensity).toBeCloseTo(0.0019, 4);
      expect(a7.levelId).toBe('orbit-07');
      expect(a7.fogDensity).toBeCloseTo(0.0018, 4);
      expect(a8.levelId).toBe('orbit-08');
      expect(a8.fogDensity).toBeCloseTo(0.0021, 4);

      expect(new Set([a6.skyClearHex, a7.skyClearHex, a8.skyClearHex]).size).toBe(3);
      expect(new Set([a6.rimDiffuseHex, a7.rimDiffuseHex, a8.rimDiffuseHex]).size).toBe(3);
    });
  });
});
