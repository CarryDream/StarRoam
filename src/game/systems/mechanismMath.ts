import type {
  BoostPadConfig,
  BumperObstacleConfig,
  CollapsingPlatformConfig,
  CollapsingPlatformPhase,
  GuardrailSideMode,
  JumpPadConfig,
  LaserObstacleConfig,
  MovingPlatformConfig,
  PlatformConfig,
  RampPlatformConfig,
  Vec3,
} from '@/game/contracts';

export interface CollapsingPlatformState {
  phase: CollapsingPlatformPhase;
  /** 当前阶段已流逝秒数 */
  phaseElapsedSec: number;
  /** 当前阶段归一化进度 [0, 1]（solid 态为 0） */
  phaseProgress: number;
}

export interface CollapsingPlatformStepResult {
  state: CollapsingPlatformState;
  /** 若发生阶段跃迁则返回新阶段，否则 null */
  transitionedTo: CollapsingPlatformPhase | null;
}

export interface BoostPadVelocityResult {
  direction: [number, number];
  targetVelocityXZ: [number, number];
}

export interface BumperBounceResult {
  velocity: Vec3;
  normalXZ: [number, number];
}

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

/**
 * 解析平台实际应启用的边缘护轨模式：
 * - 辅助模式关闭时严格遵循关卡 JSON 配置（缺省为 'none'）
 * - 辅助模式开启时自动将 'box' / 'ramp' / 'collapsing' 的 'none' 升级为 'both'，
 *   保留关卡显式指定的单侧开口（'left' / 'right'）与移动平台开放上车面
 */
export function resolveEffectiveGuardrails(
  platform: PlatformConfig,
  guardrailAssist: boolean,
): GuardrailSideMode {
  const configured: GuardrailSideMode = platform.guardrails ?? 'none';
  if (!guardrailAssist) {
    return configured;
  }
  if (configured !== 'none') {
    return configured;
  }
  if (
    platform.type === 'box' ||
    platform.type === 'ramp' ||
    platform.type === 'collapsing'
  ) {
    return 'both';
  }
  return 'none';
}

export function createCollapsingPlatformState(): CollapsingPlatformState {
  return {
    phase: 'solid',
    phaseElapsedSec: 0,
    phaseProgress: 0,
  };
}

/**
 * 判定球体是否踏上碎裂踏板顶部接触包络
 */
export function isBallOnCollapsingPlatform(
  ballPosition: Vec3,
  ballRadius: number,
  config: CollapsingPlatformConfig,
): boolean {
  const topY = config.position[1] + config.size[1] * 0.5;
  const ballBottomY = ballPosition[1] - ballRadius;
  const halfX = config.size[0] * 0.5 + ballRadius * 0.35;
  const halfZ = config.size[2] * 0.5 + ballRadius * 0.35;

  return (
    Math.abs(ballPosition[0] - config.position[0]) <= halfX &&
    Math.abs(ballPosition[2] - config.position[2]) <= halfZ &&
    ballBottomY >= topY - 0.35 &&
    ballBottomY <= topY + 0.32
  );
}

/**
 * 碎裂踏板纯状态机（solid -> shaking -> collapsed -> solid）
 */
export function stepCollapsingPlatformState(
  current: CollapsingPlatformState,
  config: CollapsingPlatformConfig,
  ballOnPlatform: boolean,
  dtSec: number,
): CollapsingPlatformStepResult {
  const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;

  if (current.phase === 'solid') {
    if (ballOnPlatform) {
      return {
        state: {
          phase: 'shaking',
          phaseElapsedSec: 0,
          phaseProgress: 0,
        },
        transitionedTo: 'shaking',
      };
    }
    return {
      state: current,
      transitionedTo: null,
    };
  }

  if (current.phase === 'shaking') {
    const nextElapsed = current.phaseElapsedSec + safeDt;
    if (nextElapsed >= config.delaySec) {
      return {
        state: {
          phase: 'collapsed',
          phaseElapsedSec: 0,
          phaseProgress: 0,
        },
        transitionedTo: 'collapsed',
      };
    }
    return {
      state: {
        phase: 'shaking',
        phaseElapsedSec: nextElapsed,
        phaseProgress: Math.min(1, nextElapsed / config.delaySec),
      },
      transitionedTo: null,
    };
  }

  // phase === 'collapsed'
  const nextElapsed = current.phaseElapsedSec + safeDt;
  if (nextElapsed >= config.respawnSec) {
    return {
      state: {
        phase: 'solid',
        phaseElapsedSec: 0,
        phaseProgress: 0,
      },
      transitionedTo: 'solid',
    };
  }
  return {
    state: {
      phase: 'collapsed',
      phaseElapsedSec: nextElapsed,
      phaseProgress: Math.min(1, nextElapsed / config.respawnSec),
    },
    transitionedTo: null,
  };
}

export function normalizeDirection2D(direction: readonly [number, number]): [number, number] {
  const len = Math.hypot(direction[0], direction[1]);
  if (!Number.isFinite(len) || len <= 1e-6) {
    return [0, 1];
  }
  return [direction[0] / len, direction[1] / len];
}

/**
 * 判定能量球是否触碰到方向性加速带（支持任意水平朝向 direction）
 */
export function isBallOnBoostPad(
  ballPosition: Vec3,
  ballRadius: number,
  config: BoostPadConfig,
): boolean {
  const [dirX, dirZ] = normalizeDirection2D(config.direction);
  const dx = ballPosition[0] - config.position[0];
  const dz = ballPosition[2] - config.position[2];
  // 投影到加速带本地坐标系（localZ 沿 direction，localX 垂直于 direction）
  const localZ = dx * dirX + dz * dirZ;
  const localX = dx * dirZ - dz * dirX;

  const halfW = config.size[0] * 0.5 + ballRadius * 0.45;
  const halfD = config.size[1] * 0.5 + ballRadius * 0.45;
  const ballBottomY = ballPosition[1] - ballRadius;

  return (
    Math.abs(localX) <= halfW &&
    Math.abs(localZ) <= halfD &&
    ballBottomY >= config.position[1] - 0.45 &&
    ballBottomY <= config.position[1] + 0.65
  );
}

/**
 * 计算加速带注入后的目标水平速度：沿 direction 提升至 boostSpeed，并温和收敛横向漂移
 */
export function computeBoostPadVelocity(
  currentVelocity: Vec3,
  config: BoostPadConfig,
): BoostPadVelocityResult {
  const direction = normalizeDirection2D(config.direction);
  const [dirX, dirZ] = direction;
  const forward = currentVelocity[0] * dirX + currentVelocity[2] * dirZ;
  const lateral = currentVelocity[0] * dirZ - currentVelocity[2] * dirX;

  const nextForward = Math.max(forward, config.boostSpeed);
  const nextLateral = lateral * 0.45;

  let vx = dirX * nextForward + dirZ * nextLateral;
  let vz = dirZ * nextForward - dirX * nextLateral;
  const speedCap = Math.max(config.boostSpeed, Math.hypot(currentVelocity[0], currentVelocity[2]));
  const mag = Math.hypot(vx, vz);
  if (mag > speedCap && mag > 1e-6) {
    const scale = speedCap / mag;
    vx *= scale;
    vz *= scale;
  }

  return {
    direction,
    targetVelocityXZ: [vx, vz],
  };
}

/**
 * 判定能量球是否触碰到圆形弹跳垫
 */
export function isBallOnJumpPad(
  ballPosition: Vec3,
  ballRadius: number,
  config: JumpPadConfig,
): boolean {
  const horizDist = Math.hypot(
    ballPosition[0] - config.position[0],
    ballPosition[2] - config.position[2],
  );
  const ballBottomY = ballPosition[1] - ballRadius;
  return (
    horizDist <= config.radius + ballRadius * 0.4 &&
    ballBottomY >= config.position[1] - 0.45 &&
    ballBottomY <= config.position[1] + 0.72
  );
}

/**
 * 计算弹跳垫起跳速度（应用竖直 launchVelocityY 并叠加可选 forwardBoost）
 */
export function computeJumpPadVelocity(
  currentVelocity: Vec3,
  config: JumpPadConfig,
): Vec3 {
  let vx = currentVelocity[0] + config.forwardBoost[0];
  let vz = currentVelocity[2] + config.forwardBoost[1];
  const horizSpeed = Math.hypot(vx, vz);
  if (horizSpeed > 20) {
    const scale = 20 / horizSpeed;
    vx *= scale;
    vz *= scale;
  }
  const vy = Math.max(currentVelocity[1], config.launchVelocityY);
  return [vx, vy, vz];
}

/**
 * 判定能量球是否撞击霓虹弹射柱（略大于静态圆柱半径 0.14m 保证高速碰触零漏检）
 */
export function isBallTouchingBumper(
  ballPosition: Vec3,
  ballRadius: number,
  config: BumperObstacleConfig,
): boolean {
  const horizDist = Math.hypot(
    ballPosition[0] - config.position[0],
    ballPosition[2] - config.position[2],
  );
  const triggerRadius = config.radius + ballRadius + 0.14;
  return (
    horizDist <= triggerRadius &&
    ballPosition[1] >= config.position[1] - 0.1 &&
    ballPosition[1] <= config.position[1] + 1.45 + ballRadius * 0.5
  );
}

/**
 * 计算弹射柱径向反弹速度（纯非致死弹球反弹 + 轻微上抬弹性）
 */
export function computeBumperBounceVelocity(
  ballPosition: Vec3,
  currentVelocity: Vec3,
  config: BumperObstacleConfig,
): BumperBounceResult {
  const dx = ballPosition[0] - config.position[0];
  const dz = ballPosition[2] - config.position[2];
  const dist = Math.hypot(dx, dz);

  let nx: number;
  let nz: number;
  if (dist > 1e-4) {
    nx = dx / dist;
    nz = dz / dist;
  } else {
    const vLen = Math.hypot(currentVelocity[0], currentVelocity[2]);
    if (vLen > 1e-4) {
      nx = -currentVelocity[0] / vLen;
      nz = -currentVelocity[2] / vLen;
    } else {
      nx = 0;
      nz = -1;
    }
  }

  return {
    normalXZ: [nx, nz],
    velocity: [
      nx * config.bounceSpeed,
      Math.max(currentVelocity[1], 1.8),
      nz * config.bounceSpeed,
    ],
  };
}
