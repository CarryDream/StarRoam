import {
  DEFAULT_PLAYER_PHYSICS_CONFIG,
  type BallTelemetry,
  type GroundContact,
  type InputFrame,
  type PlayerPhysicsConfig,
  type Vec3,
} from '@/game/contracts';

export const DASH_COOLDOWN_MS = 2500;
export const DASH_BURST_SPEED = 12.4;
export const DASH_DURATION_SEC = 0.42;

export interface PlayerStepResult {
  impulse: Vec3;
  jumped: boolean;
  dashed?: boolean;
  dashDirection?: [number, number];
  fell: boolean;
  horizontalSpeed: number;
}

/**
 * 玩家滚球物理控制器（纯算法，零引擎依赖）：
 * - 基于冲量与速度上限控制动态刚体，不直接改写刚体位置
 * - 地面加速、独立制动、反向急停增强与空中弱控制分离
 * - 内建 120ms 跳跃缓冲与 100ms 离地宽容（Coyote Time）
 */
export class PlayerController {
  public readonly config: Readonly<PlayerPhysicsConfig>;

  private jumpBufferRemainingMs = 0;
  private coyoteRemainingMs = 0;
  private jumpCooldownRemainingMs = 0;
  private dashCooldownRemainingMs = 0;
  private dashActiveRemainingMs = 0;
  private boostSpeedCap = DEFAULT_PLAYER_PHYSICS_CONFIG.maxGroundSpeed;
  private boostRemainingMs = 0;
  private boostTotalDurationMs = 0;

  public constructor(config: Partial<PlayerPhysicsConfig> = {}) {
    this.config = {
      ...DEFAULT_PLAYER_PHYSICS_CONFIG,
      ...config,
    };
    this.boostSpeedCap = this.config.maxGroundSpeed;
  }

  public reset(): void {
    this.jumpBufferRemainingMs = 0;
    this.coyoteRemainingMs = 0;
    this.jumpCooldownRemainingMs = 0;
    this.dashCooldownRemainingMs = 0;
    this.dashActiveRemainingMs = 0;
    this.boostSpeedCap = this.config.maxGroundSpeed;
    this.boostRemainingMs = 0;
    this.boostTotalDurationMs = 0;
  }

  /**
   * 激活临时高速上限窗口（由加速带、弹跳垫前向推进或弹射柱触发），
   * 在前 65% 时长保持完整冲刺极速，后 35% 平滑回落至常规 maxGroundSpeed，避免生硬撞墙感。
   */
  public activateSpeedBoost(maxSpeed: number, durationSec: number): void {
    if (!Number.isFinite(maxSpeed) || !Number.isFinite(durationSec) || durationSec <= 0) {
      return;
    }
    const clampedSpeed = Math.max(this.config.maxGroundSpeed, Math.min(24, maxSpeed));
    if (clampedSpeed <= this.config.maxGroundSpeed) {
      return;
    }
    const durationMs = durationSec * 1000;
    const currentEffective = this.getEffectiveMaxSpeed();
    this.boostSpeedCap = Math.max(currentEffective, clampedSpeed);
    this.boostRemainingMs = Math.max(this.boostRemainingMs, durationMs);
    this.boostTotalDurationMs = Math.max(this.boostRemainingMs, durationMs);
  }

  public getEffectiveMaxSpeed(): number {
    if (this.boostRemainingMs <= 0 || this.boostTotalDurationMs <= 0) {
      return this.config.maxGroundSpeed;
    }
    const ratio = Math.max(0, Math.min(1, this.boostRemainingMs / this.boostTotalDurationMs));
    const holdRatio = ratio >= 0.35 ? 1 : ratio / 0.35;
    const smooth = holdRatio * holdRatio * (3 - 2 * holdRatio);
    return (
      this.config.maxGroundSpeed + (this.boostSpeedCap - this.config.maxGroundSpeed) * smooth
    );
  }

  public getBoostRemainingMs(): number {
    return this.boostRemainingMs;
  }

  public isDashReady(): boolean {
    return this.dashCooldownRemainingMs <= 0;
  }

  public isDashActive(): boolean {
    return this.dashActiveRemainingMs > 0;
  }

  public getDashCooldownRemainingMs(): number {
    return this.dashCooldownRemainingMs;
  }

  public getDashCooldownRatio(): number {
    if (this.dashCooldownRemainingMs <= 0) {
      return 1;
    }
    return Number(
      Math.max(0, Math.min(1, 1 - this.dashCooldownRemainingMs / DASH_COOLDOWN_MS)).toFixed(3),
    );
  }

  public getTimers(): { jumpBufferMs: number; coyoteMs: number; cooldownMs: number } {
    return {
      jumpBufferMs: this.jumpBufferRemainingMs,
      coyoteMs: this.coyoteRemainingMs,
      cooldownMs: this.jumpCooldownRemainingMs,
    };
  }

  public step(
    ball: BallTelemetry,
    ground: GroundContact,
    input: InputFrame,
    fixedStepSec: number,
    fallY: number = this.config.fallY,
  ): PlayerStepResult {
    const dtMs = fixedStepSec * 1000;

    if (ball.position[1] < fallY) {
      return {
        impulse: [0, 0, 0],
        jumped: false,
        fell: true,
        horizontalSpeed: Math.hypot(ball.linearVelocity[0], ball.linearVelocity[2]),
      };
    }

    this.jumpCooldownRemainingMs = Math.max(0, this.jumpCooldownRemainingMs - dtMs);
    this.dashCooldownRemainingMs = Math.max(0, this.dashCooldownRemainingMs - dtMs);
    this.dashActiveRemainingMs = Math.max(0, this.dashActiveRemainingMs - dtMs);
    this.boostRemainingMs = Math.max(0, this.boostRemainingMs - dtMs);
    if (this.boostRemainingMs <= 0) {
      this.boostSpeedCap = this.config.maxGroundSpeed;
      this.boostTotalDurationMs = 0;
    }

    if (input.jumpPressed) {
      this.jumpBufferRemainingMs = this.config.jumpBufferMs;
    } else {
      this.jumpBufferRemainingMs = Math.max(0, this.jumpBufferRemainingMs - dtMs);
    }

    if (ground.grounded && this.jumpCooldownRemainingMs <= 0) {
      this.coyoteRemainingMs = this.config.coyoteTimeMs;
    } else {
      this.coyoteRemainingMs = Math.max(0, this.coyoteRemainingMs - dtMs);
    }

    const vx = ball.linearVelocity[0];
    const vy = ball.linearVelocity[1];
    const vz = ball.linearVelocity[2];
    const svx = ground.grounded ? (ground.surfaceVelocity?.[0] ?? 0) : 0;
    const svy = ground.grounded ? (ground.surfaceVelocity?.[1] ?? 0) : 0;
    const svz = ground.grounded ? (ground.surfaceVelocity?.[2] ?? 0) : 0;

    const inputMag = Math.min(1, Math.hypot(input.x, input.z));
    const normX = inputMag > 1e-4 ? input.x / Math.max(1, Math.hypot(input.x, input.z)) : 0;
    const normZ = inputMag > 1e-4 ? input.z / Math.max(1, Math.hypot(input.x, input.z)) : 0;

    let dashed = false;
    let dashDirection: [number, number] | undefined;
    let nextVx: number;
    let nextVz: number;

    if (input.dashPressed && this.dashCooldownRemainingMs <= 0) {
      let dirX = 0;
      let dirZ = 1;
      if (inputMag > 1e-4) {
        const invLen = 1 / Math.hypot(input.x, input.z);
        dirX = input.x * invLen;
        dirZ = input.z * invLen;
      } else {
        const horizSpeed = Math.hypot(vx - svx, vz - svz);
        if (horizSpeed > 0.35) {
          dirX = (vx - svx) / horizSpeed;
          dirZ = (vz - svz) / horizSpeed;
        }
      }

      const burstSpeed = Math.max(DASH_BURST_SPEED, Math.min(20, Math.hypot(vx - svx, vz - svz)));
      this.activateSpeedBoost(burstSpeed, DASH_DURATION_SEC);
      this.dashCooldownRemainingMs = DASH_COOLDOWN_MS;
      this.dashActiveRemainingMs = DASH_DURATION_SEC * 1000;
      nextVx = svx + dirX * burstSpeed;
      nextVz = svz + dirZ * burstSpeed;
      dashed = true;
      dashDirection = [Number(dirX.toFixed(4)), Number(dirZ.toFixed(4))];
    } else {
      const effectiveMaxSpeed = this.getEffectiveMaxSpeed();
      const isBoostActive = effectiveMaxSpeed > this.config.maxGroundSpeed + 1e-4;

      if (ground.grounded) {
        // 在移动平台上以相对甲板速度解算加速与制动，静止松键时自然随车平稳前行不打滑
        const relVx = vx - svx;
        const relVz = vz - svz;
        const currentRelSpeed = Math.hypot(relVx, relVz);
        let nextRelVx: number;
        let nextRelVz: number;

        if (inputMag > 1e-4) {
          const dot = relVx * normX + relVz * normZ;
          const desiredSpeed =
            isBoostActive && dot > 0.2
              ? Math.max(this.config.maxGroundSpeed, Math.min(effectiveMaxSpeed, currentRelSpeed))
              : this.config.maxGroundSpeed;
          const targetVx = normX * desiredSpeed;
          const targetVz = normZ * desiredSpeed;
          const accel =
            dot < -0.2
              ? this.config.groundAcceleration * this.config.groundTurnBoost
              : this.config.groundAcceleration;
          const moved = moveTowards2D(relVx, relVz, targetVx, targetVz, accel * fixedStepSec);
          nextRelVx = moved[0];
          nextRelVz = moved[1];
        } else {
          const brakingRate = isBoostActive
            ? this.config.groundBraking * 0.28
            : this.config.groundBraking;
          const stopped = moveTowards2D(relVx, relVz, 0, 0, brakingRate * fixedStepSec);
          nextRelVx = stopped[0];
          nextRelVz = stopped[1];
        }

        const nextRelSpeed = Math.hypot(nextRelVx, nextRelVz);
        if (nextRelSpeed > effectiveMaxSpeed) {
          const scale = effectiveMaxSpeed / nextRelSpeed;
          nextRelVx *= scale;
          nextRelVz *= scale;
        }

        nextVx = svx + nextRelVx;
        nextVz = svz + nextRelVz;
      } else if (inputMag > 1e-4) {
        const currentAirSpeed = Math.hypot(vx, vz);
        const airDot = vx * normX + vz * normZ;
        const desiredAirSpeed =
          isBoostActive && airDot > 0.2
            ? Math.max(this.config.maxGroundSpeed, Math.min(effectiveMaxSpeed, currentAirSpeed))
            : this.config.maxGroundSpeed;
        const targetVx = normX * desiredAirSpeed;
        const targetVz = normZ * desiredAirSpeed;
        const moved = moveTowards2D(
          vx,
          vz,
          targetVx,
          targetVz,
          this.config.airAcceleration * fixedStepSec,
        );
        nextVx = moved[0];
        nextVz = moved[1];
        const nextAirSpeed = Math.hypot(nextVx, nextVz);
        if (nextAirSpeed > effectiveMaxSpeed) {
          const scale = effectiveMaxSpeed / nextAirSpeed;
          nextVx *= scale;
          nextVz *= scale;
        }
      } else {
        const dragFactor = Math.max(0, 1 - this.config.airDrag * fixedStepSec);
        nextVx = vx * dragFactor;
        nextVz = vz * dragFactor;
      }
    }

    let impulseY = 0;
    let jumped = false;

    if (
      this.jumpBufferRemainingMs > 0 &&
      this.coyoteRemainingMs > 0 &&
      this.jumpCooldownRemainingMs <= 0
    ) {
      const targetJumpVy = this.config.jumpVelocity + Math.max(0, svy);
      impulseY = (targetJumpVy - vy) * this.config.mass;
      this.jumpBufferRemainingMs = 0;
      this.coyoteRemainingMs = 0;
      this.jumpCooldownRemainingMs = this.config.jumpCooldownMs;
      jumped = true;
    } else if (vy < -this.config.maxFallSpeed) {
      impulseY = (-this.config.maxFallSpeed - vy) * this.config.mass;
    } else if (!ground.grounded && vy < -0.15) {
      // 下落阶段轻度重力增强（约 1.19x），减少空中发飘并保持起跳高度与跨距稳定
      const nextVy = Math.max(-this.config.maxFallSpeed, vy - 1.85 * fixedStepSec);
      impulseY = (nextVy - vy) * this.config.mass;
    }

    const impulseX = (nextVx - vx) * this.config.mass;
    const impulseZ = (nextVz - vz) * this.config.mass;

    return {
      impulse: [impulseX, impulseY, impulseZ],
      jumped,
      ...(dashed ? { dashed: true, dashDirection } : { dashed: false }),
      fell: false,
      horizontalSpeed: Math.hypot(nextVx, nextVz),
    };
  }
}

function moveTowards2D(
  currentX: number,
  currentZ: number,
  targetX: number,
  targetZ: number,
  maxDelta: number,
): [number, number] {
  const dx = targetX - currentX;
  const dz = targetZ - currentZ;
  const dist = Math.hypot(dx, dz);
  if (dist <= maxDelta || dist < 1e-6) {
    return [targetX, targetZ];
  }
  const ratio = maxDelta / dist;
  return [currentX + dx * ratio, currentZ + dz * ratio];
}
