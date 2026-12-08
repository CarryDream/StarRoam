import {
  DEFAULT_PLAYER_PHYSICS_CONFIG,
  type BallTelemetry,
  type GroundContact,
  type InputFrame,
  type PlayerPhysicsConfig,
  type Vec3,
} from '@/game/contracts';

export interface PlayerStepResult {
  impulse: Vec3;
  jumped: boolean;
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

  public constructor(config: Partial<PlayerPhysicsConfig> = {}) {
    this.config = {
      ...DEFAULT_PLAYER_PHYSICS_CONFIG,
      ...config,
    };
  }

  public reset(): void {
    this.jumpBufferRemainingMs = 0;
    this.coyoteRemainingMs = 0;
    this.jumpCooldownRemainingMs = 0;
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

    let nextVx: number;
    let nextVz: number;

    if (ground.grounded) {
      // 在移动平台上以相对甲板速度解算加速与制动，静止松键时自然随车平稳前行不打滑
      const relVx = vx - svx;
      const relVz = vz - svz;
      let nextRelVx: number;
      let nextRelVz: number;

      if (inputMag > 1e-4) {
        const targetVx = normX * this.config.maxGroundSpeed;
        const targetVz = normZ * this.config.maxGroundSpeed;
        const dot = relVx * normX + relVz * normZ;
        const accel =
          dot < -0.2
            ? this.config.groundAcceleration * this.config.groundTurnBoost
            : this.config.groundAcceleration;
        const moved = moveTowards2D(relVx, relVz, targetVx, targetVz, accel * fixedStepSec);
        nextRelVx = moved[0];
        nextRelVz = moved[1];
      } else {
        const stopped = moveTowards2D(relVx, relVz, 0, 0, this.config.groundBraking * fixedStepSec);
        nextRelVx = stopped[0];
        nextRelVz = stopped[1];
      }

      const nextRelSpeed = Math.hypot(nextRelVx, nextRelVz);
      if (nextRelSpeed > this.config.maxGroundSpeed) {
        const scale = this.config.maxGroundSpeed / nextRelSpeed;
        nextRelVx *= scale;
        nextRelVz *= scale;
      }

      nextVx = svx + nextRelVx;
      nextVz = svz + nextRelVz;
    } else if (inputMag > 1e-4) {
      const targetVx = normX * this.config.maxGroundSpeed;
      const targetVz = normZ * this.config.maxGroundSpeed;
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
      if (nextAirSpeed > this.config.maxGroundSpeed) {
        const scale = this.config.maxGroundSpeed / nextAirSpeed;
        nextVx *= scale;
        nextVz *= scale;
      }
    } else {
      const dragFactor = Math.max(0, 1 - this.config.airDrag * fixedStepSec);
      nextVx = vx * dragFactor;
      nextVz = vz * dragFactor;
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
