import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAYER_PHYSICS_CONFIG,
  type BallTelemetry,
  type GroundContact,
} from '@/game/contracts';
import { GameClock } from '@/game/core';
import { PlayerController } from '@/game/systems';

function simulateRunAndJumpAtFps(fps: number) {
  const clock = new GameClock({ fixedStepHz: 60, maxFrameDeltaMs: 100, maxSubSteps: 4 });
  clock.resume();
  const controller = new PlayerController();

  let x = 0;
  let y = DEFAULT_PLAYER_PHYSICS_CONFIG.ballRadius;
  let z = 0;
  let vx = 0;
  let vy = 0;
  let vz = 0;

  let peakHeight = y;
  let takeoffZ = 0;
  let landingZ = 0;
  let hasTakenOff = false;
  let hasLanded = false;
  let speedBeforeJump = 0;

  const frameMs = 1000 / fps;
  const totalFrames = Math.round(2500 / frameMs);
  let jumpQueued = false;

  for (let frame = 0; frame < totalFrames; frame += 1) {
    const simBefore = clock.getElapsedMs();
    if (simBefore >= 800 && !jumpQueued) {
      jumpQueued = true;
    }

    let emitJumpThisFrame = jumpQueued && !hasTakenOff && simBefore >= 800 && simBefore < 850;
    clock.advance(frameMs, (dt) => {
      const grounded = y <= DEFAULT_PLAYER_PHYSICS_CONFIG.ballRadius + 1e-4 && vy <= 0.01;
      const ball: BallTelemetry = {
        position: [x, y, z],
        linearVelocity: [vx, vy, vz],
        grounded,
      };
      const ground: GroundContact = {
        grounded,
        normal: [0, 1, 0],
        distance: grounded ? DEFAULT_PLAYER_PHYSICS_CONFIG.ballRadius : Number.POSITIVE_INFINITY,
      };

      const res = controller.step(
        ball,
        ground,
        { x: 0, z: 1, jumpPressed: emitJumpThisFrame },
        dt,
      );
      emitJumpThisFrame = false;

      vx += res.impulse[0] / controller.config.mass;
      vy += res.impulse[1] / controller.config.mass;
      vz += res.impulse[2] / controller.config.mass;

      if (res.jumped) {
        hasTakenOff = true;
        takeoffZ = z;
        speedBeforeJump = vz;
      }

      // 显式欧拉步进验证固定步长下的运动学一致性
      vy -= controller.config.gravity * dt;
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;

      if (y <= DEFAULT_PLAYER_PHYSICS_CONFIG.ballRadius) {
        y = DEFAULT_PLAYER_PHYSICS_CONFIG.ballRadius;
        if (hasTakenOff && !hasLanded && vy < -0.5) {
          hasLanded = true;
          landingZ = z;
        }
        vy = 0;
      }

      if (y > peakHeight) {
        peakHeight = y;
      }
    });
  }

  return {
    speedBeforeJump,
    peakHeight,
    jumpDistance: landingZ - takeoffZ,
    hasTakenOff,
    hasLanded,
  };
}

describe('PlayerController', () => {
  it('caps ground speed at 7 m/s, brakes independently, and weakens air control', () => {
    const controller = new PlayerController();
    const dt = 1 / 60;
    let vz = 0;

    // 加速 1 秒应达到最大速度 7 m/s 且不超限
    for (let i = 0; i < 60; i += 1) {
      const res = controller.step(
        { position: [0, 0.45, 0], linearVelocity: [0, 0, vz], grounded: true },
        { grounded: true, normal: [0, 1, 0], distance: 0.45 },
        { x: 0, z: 1, jumpPressed: false },
        dt,
      );
      vz += res.impulse[2];
    }
    expect(vz).toBeCloseTo(7, 3);

    // 无输入地面制动应在 ~0.35 秒内停稳
    for (let i = 0; i < 24; i += 1) {
      const res = controller.step(
        { position: [0, 0.45, 0], linearVelocity: [0, 0, vz], grounded: true },
        { grounded: true, normal: [0, 1, 0], distance: 0.45 },
        { x: 0, z: 0, jumpPressed: false },
        dt,
      );
      vz += res.impulse[2];
    }
    expect(vz).toBeCloseTo(0, 3);

    // 同等单步输入下空中加速明显弱于地面加速
    const groundImpulse = controller.step(
      { position: [0, 0.45, 0], linearVelocity: [0, 0, 0], grounded: true },
      { grounded: true, normal: [0, 1, 0], distance: 0.45 },
      { x: 1, z: 0, jumpPressed: false },
      dt,
    ).impulse[0];
    const airImpulse = controller.step(
      { position: [0, 1.5, 0], linearVelocity: [0, 0, 0], grounded: false },
      { grounded: false, normal: [0, 1, 0], distance: Infinity },
      { x: 1, z: 0, jumpPressed: false },
      dt,
    ).impulse[0];
    expect(airImpulse).toBeLessThan(groundImpulse * 0.6);
  });

  it('triggers buffered jump within 120ms before landing and respects 100ms coyote time', () => {
    const controller = new PlayerController();
    const dt = 1 / 60;

    // 1. 空中按下跳跃，等待 90ms (5 步) 后触地 -> 自动起跳
    controller.step(
      { position: [0, 1.2, 0], linearVelocity: [0, -2, 0], grounded: false },
      { grounded: false, normal: [0, 1, 0], distance: Infinity },
      { x: 0, z: 0, jumpPressed: true },
      dt,
    );
    for (let i = 0; i < 4; i += 1) {
      const mid = controller.step(
        { position: [0, 0.9, 0], linearVelocity: [0, -2, 0], grounded: false },
        { grounded: false, normal: [0, 1, 0], distance: Infinity },
        { x: 0, z: 0, jumpPressed: false },
        dt,
      );
      expect(mid.jumped).toBe(false);
    }
    const onLanding = controller.step(
      { position: [0, 0.45, 0], linearVelocity: [0, -1.5, 0], grounded: true },
      { grounded: true, normal: [0, 1, 0], distance: 0.45 },
      { x: 0, z: 0, jumpPressed: false },
      dt,
    );
    expect(onLanding.jumped).toBe(true);
    expect(-1.5 + onLanding.impulse[1]).toBeCloseTo(DEFAULT_PLAYER_PHYSICS_CONFIG.jumpVelocity, 3);

    // 2. 离地宽容（Coyote Time）：先在地面稳定刷新宽容计时，离地 67ms (4步) 内按跳仍成功起跳
    controller.reset();
    controller.step(
      { position: [0, 0.45, 0], linearVelocity: [0, 0, 5], grounded: true },
      { grounded: true, normal: [0, 1, 0], distance: 0.45 },
      { x: 0, z: 1, jumpPressed: false },
      dt,
    );
    for (let i = 0; i < 4; i += 1) {
      controller.step(
        { position: [0, 0.4, 1], linearVelocity: [0, -0.5, 5], grounded: false },
        { grounded: false, normal: [0, 1, 0], distance: Infinity },
        { x: 0, z: 1, jumpPressed: false },
        dt,
      );
    }
    const coyoteJump = controller.step(
      { position: [0, 0.35, 1.3], linearVelocity: [0, -0.8, 5], grounded: false },
      { grounded: false, normal: [0, 1, 0], distance: Infinity },
      { x: 0, z: 1, jumpPressed: true },
      dt,
    );
    expect(coyoteJump.jumped).toBe(true);

    // 3. 离地超过 100ms 后不再允许起跳
    controller.reset();
    for (let i = 0; i < 8; i += 1) {
      controller.step(
        { position: [0, 0.1, 2], linearVelocity: [0, -2, 5], grounded: false },
        { grounded: false, normal: [0, 1, 0], distance: Infinity },
        { x: 0, z: 1, jumpPressed: false },
        dt,
      );
    }
    const expiredJump = controller.step(
      { position: [0, -0.2, 2.3], linearVelocity: [0, -3, 5], grounded: false },
      { grounded: false, normal: [0, 1, 0], distance: Infinity },
      { x: 0, z: 1, jumpPressed: true },
      dt,
    );
    expect(expiredJump.jumped).toBe(false);
  });

  it('produces nearly identical speed, peak height, and jump distance across 30Hz, 60Hz, and 120Hz', () => {
    const r30 = simulateRunAndJumpAtFps(30);
    const r60 = simulateRunAndJumpAtFps(60);
    const r120 = simulateRunAndJumpAtFps(120);

    expect(r30.hasTakenOff && r30.hasLanded).toBe(true);
    expect(r60.hasTakenOff && r60.hasLanded).toBe(true);
    expect(r120.hasTakenOff && r120.hasLanded).toBe(true);

    expect(Math.abs(r30.speedBeforeJump - r60.speedBeforeJump)).toBeLessThan(0.05);
    expect(Math.abs(r120.speedBeforeJump - r60.speedBeforeJump)).toBeLessThan(0.05);

    expect(Math.abs(r30.peakHeight - r60.peakHeight)).toBeLessThan(0.05);
    expect(Math.abs(r120.peakHeight - r60.peakHeight)).toBeLessThan(0.05);

    expect(Math.abs(r30.jumpDistance - r60.jumpDistance)).toBeLessThan(0.15);
    expect(Math.abs(r120.jumpDistance - r60.jumpDistance)).toBeLessThan(0.15);

    // 理论满速 7m/s + 起跳 5m/s 平地跳距约为 7.1m
    expect(r60.jumpDistance).toBeGreaterThan(6.5);
    expect(r60.jumpDistance).toBeLessThan(7.8);
  });

  it('detects fall below fallY threshold', () => {
    const controller = new PlayerController();
    const res = controller.step(
      { position: [0, -12.5, 10], linearVelocity: [0, -14, 0], grounded: false },
      { grounded: false, normal: [0, 1, 0], distance: Infinity },
      { x: 0, z: 0, jumpPressed: false },
      1 / 60,
    );
    expect(res.fell).toBe(true);
    expect(res.impulse).toEqual([0, 0, 0]);
  });
});
