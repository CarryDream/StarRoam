import {
  DEFAULT_CAMERA_FOLLOW_CONFIG,
  type CameraFollowConfig,
  type CameraPose,
  type Vec3,
} from '@/game/contracts';

export type CameraOcclusionRaycast = (from: Vec3, to: Vec3) => Vec3 | null;

/**
 * 第三人称平滑跟随相机控制器（纯数学解算，零引擎依赖）：
 * - 基于指数阻尼平滑，不同刷新率下跟随节奏一致
 * - 限制穿模（支持静态障碍射线前拉 + 最低俯视高度保护）
 * - 镜头震动仅叠加于输出渲染姿态，绝不影响玩家控制方向
 */
export class CameraFollowController {
  public readonly config: Readonly<CameraFollowConfig>;

  private currentPosition: Vec3;
  private currentTarget: Vec3;
  private shakeOffset: Vec3 = [0, 0, 0];
  private initialized = false;

  public constructor(config: Partial<CameraFollowConfig> = {}) {
    this.config = {
      ...DEFAULT_CAMERA_FOLLOW_CONFIG,
      ...config,
    };
    this.currentPosition = [0, this.config.height, -this.config.distance];
    this.currentTarget = [0, this.config.targetHeightOffset, 0];
  }

  public setShakeOffset(offset: Vec3): void {
    this.shakeOffset = [offset[0], offset[1], offset[2]];
  }

  public getCurrentPose(): CameraPose {
    return {
      position: [
        this.currentPosition[0] + this.shakeOffset[0],
        this.currentPosition[1] + this.shakeOffset[1],
        this.currentPosition[2] + this.shakeOffset[2],
      ],
      target: [
        this.currentTarget[0] + this.shakeOffset[0] * 0.35,
        this.currentTarget[1] + this.shakeOffset[1] * 0.35,
        this.currentTarget[2] + this.shakeOffset[2] * 0.35,
      ],
    };
  }

  public snapTo(ballPosition: Vec3, occlusionCast?: CameraOcclusionRaycast): CameraPose {
    const desiredTarget: Vec3 = [
      ballPosition[0],
      ballPosition[1] + this.config.targetHeightOffset,
      ballPosition[2] + 0.4,
    ];
    const desiredPos = this.resolveOccludedPosition(
      desiredTarget,
      [
        ballPosition[0],
        Math.max(
          ballPosition[1] + this.config.height,
          desiredTarget[1] + this.config.minHeightAboveTarget,
        ),
        ballPosition[2] - this.config.distance,
      ],
      occlusionCast,
    );

    this.currentPosition = desiredPos;
    this.currentTarget = desiredTarget;
    this.initialized = true;
    return this.getCurrentPose();
  }

  public update(
    ballPosition: Vec3,
    ballVelocity: Vec3,
    deltaSec: number,
    occlusionCast?: CameraOcclusionRaycast,
  ): CameraPose {
    if (!this.initialized || deltaSec <= 0) {
      return this.snapTo(ballPosition, occlusionCast);
    }

    const lookAheadX = clamp(
      ballVelocity[0] * 0.18,
      -this.config.lookAheadDistance * 0.6,
      this.config.lookAheadDistance * 0.6,
    );
    const lookAheadZ = clamp(
      ballVelocity[2] * 0.24 + 0.45,
      -this.config.lookAheadDistance * 0.4,
      this.config.lookAheadDistance,
    );

    const desiredTarget: Vec3 = [
      ballPosition[0] + lookAheadX,
      ballPosition[1] + this.config.targetHeightOffset,
      ballPosition[2] + lookAheadZ,
    ];

    const idealPosition: Vec3 = [
      ballPosition[0] + lookAheadX * 0.35,
      Math.max(
        ballPosition[1] + this.config.height,
        desiredTarget[1] + this.config.minHeightAboveTarget,
      ),
      ballPosition[2] - this.config.distance,
    ];

    const resolvedPosition = this.resolveOccludedPosition(
      desiredTarget,
      idealPosition,
      occlusionCast,
    );

    const posAlpha = 1 - Math.exp(-this.config.positionStiffness * deltaSec);
    const targetAlpha = 1 - Math.exp(-this.config.targetStiffness * deltaSec);

    this.currentPosition = lerpVec3(this.currentPosition, resolvedPosition, posAlpha);
    this.currentTarget = lerpVec3(this.currentTarget, desiredTarget, targetAlpha);

    return this.getCurrentPose();
  }

  private resolveOccludedPosition(
    target: Vec3,
    idealPosition: Vec3,
    occlusionCast?: CameraOcclusionRaycast,
  ): Vec3 {
    if (!occlusionCast) {
      return idealPosition;
    }

    const hit = occlusionCast(target, idealPosition);
    if (!hit) {
      return idealPosition;
    }

    const dx = idealPosition[0] - target[0];
    const dy = idealPosition[1] - target[1];
    const dz = idealPosition[2] - target[2];
    const totalDist = Math.hypot(dx, dy, dz);
    if (totalDist < 1e-4) {
      return idealPosition;
    }

    const hitDist = Math.hypot(hit[0] - target[0], hit[1] - target[1], hit[2] - target[2]);
    const safeDist = Math.max(
      this.config.minDistance,
      Math.min(totalDist, hitDist - this.config.collisionPadding),
    );
    const ratio = safeDist / totalDist;

    return [
      target[0] + dx * ratio,
      Math.max(target[1] + this.config.minHeightAboveTarget, target[1] + dy * ratio),
      target[2] + dz * ratio,
    ];
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}
