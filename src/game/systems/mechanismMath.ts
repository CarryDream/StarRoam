import type {
  LaserObstacleConfig,
  MovingPlatformConfig,
  RampPlatformConfig,
  Vec3,
} from '@/game/contracts';

export interface MovingPlatformKinematics {
  position: Vec3;
  velocity: Vec3;
  /** 归一化往返相位偏移 [-1, +1] */
  factor: number;
}

export type LaserPhase = 'off' | 'warning' | 'active';

export interface LaserCycleState {
  phase: LaserPhase;
  /** 当前子阶段进度 [0, 1] */
  phaseProgress: number;
  /** 距离下一次状态切换剩余秒数 */
  timeToNextPhaseSec: number;
}

export interface RampColliderSpec {
  slopeAngle: number;
  slopeLength: number;
  slabThickness: number;
  colliderCenter: Vec3;
  entryTopY: number;
  exitTopY: number;
}

/**
 * 纯函数计算移动平台在 elapsedSec 时刻的精确位置与解析线速度（零引擎依赖）：
 * - 采用平滑端点停靠函数 tanh(k * sin(θ)) / tanh(k)，保证端点速度平滑归零、上车窗口充裕
 * - 同时输出精确解析导数速度，供 PlayerController 实现无打滑随车运动
 */
export function evaluateMovingPlatformTransform(
  config: MovingPlatformConfig,
  elapsedSec: number,
): MovingPlatformKinematics {
  const omega = (2 * Math.PI) / config.periodSec;
  const theta = omega * Math.max(0, elapsedSec) + config.phase;
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const k = config.dwellSharpness;

  let factor: number;
  let dFactorDt: number;

  if (k <= 0.01) {
    factor = sinT;
    dFactorDt = omega * cosT;
  } else {
    const norm = Math.tanh(k);
    const th = Math.tanh(k * sinT);
    factor = th / norm;
    dFactorDt = ((1 - th * th) * k * cosT * omega) / norm;
  }

  return {
    position: [
      config.position[0] + config.travel[0] * factor,
      config.position[1] + config.travel[1] * factor,
      config.position[2] + config.travel[2] * factor,
    ],
    velocity: [
      config.travel[0] * dFactorDt,
      config.travel[1] * dFactorDt,
      config.travel[2] * dFactorDt,
    ],
    factor,
  };
}

/**
 * 纯函数计算周期性激光闸门的当前状态（off -> warning -> active 循环）：
 * - 视觉闸门渲染与物理危害判定共享同一函数，保证 100% 帧级同步与可预判节奏窗口
 */
export function evaluateLaserState(
  config: LaserObstacleConfig,
  elapsedSec: number,
): LaserCycleState {
  const cycleSec = config.activeSec + config.inactiveSec;
  const safeOffSec = Math.max(0, config.inactiveSec - config.warningSec);
  const shifted = Math.max(0, elapsedSec) + config.phaseOffsetSec;
  const cycleTime = ((shifted % cycleSec) + cycleSec) % cycleSec;

  if (cycleTime < safeOffSec) {
    return {
      phase: 'off',
      phaseProgress: safeOffSec > 0 ? cycleTime / safeOffSec : 1,
      timeToNextPhaseSec: safeOffSec - cycleTime,
    };
  }

  if (cycleTime < config.inactiveSec) {
    const warnElapsed = cycleTime - safeOffSec;
    return {
      phase: 'warning',
      phaseProgress: config.warningSec > 0 ? warnElapsed / config.warningSec : 1,
      timeToNextPhaseSec: config.inactiveSec - cycleTime,
    };
  }

  const activeElapsed = cycleTime - config.inactiveSec;
  return {
    phase: 'active',
    phaseProgress: activeElapsed / config.activeSec,
    timeToNextPhaseSec: cycleSec - cycleTime,
  };
}

/**
 * 判定能量球（球心 point + 半径 ballRadius）是否触碰到激活态激光光幕：
 * - 将球心变换至闸门本地坐标系（绕 Y 轴反向旋转 -yaw）进行精确 OBB 检测
 */
export function isBallTouchingActiveLaser(
  point: Vec3,
  ballRadius: number,
  config: LaserObstacleConfig,
  elapsedSec: number,
): boolean {
  const state = evaluateLaserState(config, elapsedSec);
  if (state.phase !== 'active') {
    return false;
  }

  const dx = point[0] - config.position[0];
  const dy = point[1] - config.position[1];
  const dz = point[2] - config.position[2];

  const cosY = Math.cos(config.yaw);
  const sinY = Math.sin(config.yaw);
  // Babylon 左手系绕 +Y 轴正向旋转的逆变换：localX = dx*cos - dz*sin, localZ = dx*sin + dz*cos
  const localX = dx * cosY - dz * sinY;
  const localZ = dx * sinY + dz * cosY;

  const halfBeamSpan = Math.max(0.2, config.width * 0.5 - 0.14);
  const beamHalfThickness = 0.14 + ballRadius * 0.78;
  const minY = 0.08 - ballRadius * 0.25;
  const maxY = config.height + ballRadius * 0.35;

  return (
    Math.abs(localX) <= halfBeamSpan &&
    Math.abs(localZ) <= beamHalfThickness &&
    dy >= minY &&
    dy <= maxY
  );
}

/**
 * 计算斜坡平台精确贴合入口与出口高度的倾斜碰撞体参数：
 * - 确保入口边缘严格齐平 position[1]，出口边缘严格齐平 position[1] + rise，无台阶卡球
 */
export function computeRampColliderSpec(
  config: RampPlatformConfig,
  slabThickness = 0.36,
): RampColliderSpec {
  const rise = config.size[1];
  const depth = config.size[2];
  const slopeAngle = Math.atan2(rise, depth);
  const slopeLength = Math.hypot(depth, rise);

  // 本地坐标下斜坡顶面中点为 (0, rise/2, 0)，沿法线反方向偏移 slabThickness/2 得到实体板中心
  const localCenterY = rise * 0.5 - slabThickness * 0.5 * Math.cos(slopeAngle);
  const localCenterZ = slabThickness * 0.5 * Math.sin(slopeAngle);

  const cosY = Math.cos(config.yaw);
  const sinY = Math.sin(config.yaw);
  // Babylon 左手系绕 +Y 轴旋转 (0, y, z): x' = z * sin(yaw), z' = z * cos(yaw)
  const worldOffsetX = localCenterZ * sinY;
  const worldOffsetZ = localCenterZ * cosY;

  return {
    slopeAngle,
    slopeLength,
    slabThickness,
    colliderCenter: [
      config.position[0] + worldOffsetX,
      config.position[1] + localCenterY,
      config.position[2] + worldOffsetZ,
    ],
    entryTopY: config.position[1],
    exitTopY: config.position[1] + rise,
  };
}
