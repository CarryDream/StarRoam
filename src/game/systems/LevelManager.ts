import {
  parseLevelConfig,
  type CheckpointProgressTick,
  type CollapsingPlatformPhase,
  type LevelCatalogItem,
  type LevelConfig,
  type LevelProgressSnapshot,
  type PowerupKind,
  type SpinnerObstacleConfig,
  type Vec3,
} from '@/game/contracts';
import {
  computeBoostPadVelocity,
  computeBumperBounceVelocity,
  computeJumpPadVelocity,
  createCollapsingPlatformState,
  isBallOnBoostPad,
  isBallOnCollapsingPlatform,
  isBallOnJumpPad,
  isBallTouchingActiveLaser,
  isBallTouchingBumper,
  stepCollapsingPlatformState,
  type CollapsingPlatformState,
} from './mechanismMath';

export const DEFAULT_MAGNET_DURATION_SEC = 5.5;
export const MAGNET_ATTRACT_RADIUS_M = 5.5;
export const SHIELD_HAZARD_GRACE_SEC = 1.2;
const POWERUP_PICKUP_RADIUS_M = 0.72;
const MAGNET_CAPTURE_RADIUS_M = 1.35;

export interface CollectedCoinFact {
  id: string;
  value: number;
  timeMs: number;
}

export interface CollectedPowerupFact {
  id: string;
  type: PowerupKind;
  position: Vec3;
  durationSec: number;
  timeMs: number;
}

export interface PulledCoinVisualFact {
  id: string;
  position: Vec3;
}

export interface LevelShieldAbsorbedFact {
  obstacleId: string;
  obstacleType: 'laser' | 'spinner';
  position: Vec3;
  graceSec: number;
  timeMs: number;
}

export interface LevelCompletionFact {
  timeMs: number;
  coins: number;
  deaths: number;
  score: number;
}

export interface LevelHazardHitFact {
  obstacleId: string;
  type: 'laser' | 'spinner';
  position: Vec3;
}

export interface LevelPortalTriggerFact {
  id: string;
  from: Vec3;
  to: Vec3;
}

export interface LevelBoostPadTriggerFact {
  id: string;
  position: Vec3;
  direction: [number, number];
  boostSpeed: number;
  durationSec: number;
  targetVelocityXZ: [number, number];
}

export interface LevelJumpPadTriggerFact {
  id: string;
  position: Vec3;
  launchVelocityY: number;
  forwardBoost: [number, number];
  targetVelocity: Vec3;
}

export interface LevelBumperHitFact {
  id: string;
  position: Vec3;
  bounceSpeed: number;
  scoreValue: number;
  targetVelocity: Vec3;
  normalXZ: [number, number];
}

export interface CollapsingPlatformSyncFact {
  id: string;
  position: Vec3;
  phase: CollapsingPlatformPhase;
  phaseProgress: number;
  transitionedTo: CollapsingPlatformPhase | null;
}

export interface LevelEvaluationResult {
  collectedCoins: CollectedCoinFact[];
  collectedPowerups: CollectedPowerupFact[];
  pulledCoins: PulledCoinVisualFact[];
  reachedCheckpoints: string[];
  hazardHit: LevelHazardHitFact | null;
  shieldAbsorbed: LevelShieldAbsorbedFact | null;
  portalTrigger: LevelPortalTriggerFact | null;
  boostPadTrigger: LevelBoostPadTriggerFact | null;
  jumpPadTrigger: LevelJumpPadTriggerFact | null;
  bumperHit: LevelBumperHitFact | null;
  collapsingUpdates: CollapsingPlatformSyncFact[];
  completion: LevelCompletionFact | null;
}

/**
 * 纯算法关卡管理器（零引擎/零 React 依赖）：
 * - 负责 Zod 关卡校验与注册表管理
 * - 维护单局金币去重、检查点激活与重生点、死亡次数及幂等通关判定
 */
export class LevelManager {
  private readonly levels = new Map<string, LevelConfig>();

  private activeLevel: LevelConfig | null = null;
  private readonly collectedCoinIds = new Set<string>();
  private readonly collectedPowerupIds = new Set<string>();
  private readonly attractedCoinIds = new Set<string>();
  private readonly coinVisualPositions = new Map<string, Vec3>();
  private readonly reachedCheckpointIds = new Set<string>();
  private readonly portalCooldownUntilMs = new Map<string, number>();
  private readonly boostPadCooldownUntilMs = new Map<string, number>();
  private readonly jumpPadCooldownUntilMs = new Map<string, number>();
  private readonly bumperCooldownUntilMs = new Map<string, number>();
  private readonly collapsingStates = new Map<string, CollapsingPlatformState>();
  private lastEvaluateElapsedMs: number | null = null;
  private magnetRemainingMs = 0;
  private shieldActive = false;
  private hazardGraceRemainingMs = 0;
  private activeCheckpointId: string | null = null;
  private activeRespawnPosition: Vec3 = [0, 1.5, 0];
  private deaths = 0;
  private rawScore = 0;
  private completed = false;
  private currentProgress = 0;

  public constructor(initialConfigs: readonly unknown[] = []) {
    for (const raw of initialConfigs) {
      this.registerLevel(raw);
    }
  }

  public registerLevel(rawConfig: unknown): LevelConfig {
    const parsed = parseLevelConfig(rawConfig);
    this.levels.set(parsed.id, parsed);
    return parsed;
  }

  public hasLevel(levelId: string): boolean {
    return this.levels.has(levelId);
  }

  public getLevel(levelId: string): LevelConfig {
    const level = this.levels.get(levelId);
    if (!level) {
      throw new Error(
        `未知关卡 ID："${levelId}"（已注册关卡：${this.listLevelIds().join(', ') || '无'}）`,
      );
    }
    return level;
  }

  public listLevelIds(): string[] {
    return Array.from(this.levels.keys());
  }

  public getLevelCatalog(): LevelCatalogItem[] {
    const entries = Array.from(this.levels.values()).map((level, index) => {
      const mechanicSet = new Set<string>();
      for (const platform of level.platforms) {
        if (platform.guardrails && platform.guardrails !== 'none') {
          mechanicSet.add('能量护轨');
        }
        if (platform.type === 'ramp') {
          mechanicSet.add('斜坡');
        } else if (platform.type === 'moving') {
          if (Math.abs(platform.travel[1]) > 0.35) {
            mechanicSet.add('升降台');
          } else {
            mechanicSet.add('移动平台');
          }
        } else if (platform.type === 'collapsing') {
          mechanicSet.add('碎裂踏板');
        }
      }
      for (const obstacle of level.obstacles) {
        if (obstacle.type === 'spinner') {
          mechanicSet.add('旋转扫杆');
        } else if (obstacle.type === 'laser') {
          mechanicSet.add('周期激光');
        } else if (obstacle.type === 'bumper') {
          mechanicSet.add('弹射柱');
        }
      }
      for (const pad of level.pads) {
        if (pad.type === 'boost') {
          mechanicSet.add('加速带');
        } else if (pad.type === 'jump') {
          mechanicSet.add('弹跳垫');
        }
      }
      if (Math.abs(level.gravity[1]) < 8.5) {
        mechanicSet.add('低重力');
      }
      if (level.portals.length > 0) {
        mechanicSet.add('传送门');
      }
      if (mechanicSet.size === 0) {
        mechanicSet.add('基础跳跃');
      }

      return {
        id: level.id,
        order: level.order ?? index + 1,
        name: level.name ?? level.id,
        subtitle: level.subtitle ?? Array.from(mechanicSet).join(' · '),
        difficulty: level.difficulty ?? Math.min(5, index + 1),
        parSeconds: level.parSeconds,
        totalCoins: level.coins.length,
        mechanics: Array.from(mechanicSet),
      };
    });

    return entries.sort((a, b) => a.order - b.order);
  }

  public activateLevel(levelId: string): LevelConfig {
    const level = this.getLevel(levelId);
    this.activeLevel = level;
    this.resetRunState();
    return level;
  }

  public getActiveLevel(): LevelConfig | null {
    return this.activeLevel;
  }

  public getActiveRespawnPosition(): Vec3 {
    return [...this.activeRespawnPosition];
  }

  public getFallY(): number {
    return this.activeLevel?.fallY ?? -12;
  }

  public isCompleted(): boolean {
    return this.completed;
  }

  public hasCollectedCoin(coinId: string): boolean {
    return this.collectedCoinIds.has(coinId);
  }

  public hasCollectedPowerup(powerupId: string): boolean {
    return this.collectedPowerupIds.has(powerupId);
  }

  public getMagnetRemainingMs(): number {
    return Math.max(0, Math.round(this.magnetRemainingMs));
  }

  public isShieldActive(): boolean {
    return this.shieldActive;
  }

  public getHazardGraceRemainingMs(): number {
    return Math.max(0, Math.round(this.hazardGraceRemainingMs));
  }

  public getCoinVisualPosition(coinId: string): Vec3 | null {
    const pos = this.coinVisualPositions.get(coinId);
    return pos ? [...pos] : null;
  }

  /**
   * 重生后清除激活中的道具增益、无敌保护与被磁铁半途拉动但未拾取的金币偏移，
   * 返回需归位视觉坐标的未拾取金币列表。
   */
  public resetPowerupsForRespawn(): PulledCoinVisualFact[] {
    this.magnetRemainingMs = 0;
    this.shieldActive = false;
    this.hazardGraceRemainingMs = 0;
    this.collectedPowerupIds.clear();
    const restored: PulledCoinVisualFact[] = [];
    const level = this.activeLevel;
    if (level) {
      for (const coin of level.coins) {
        if (!this.collectedCoinIds.has(coin.id) && this.attractedCoinIds.has(coin.id)) {
          const home: Vec3 = [...coin.position];
          this.coinVisualPositions.set(coin.id, home);
          restored.push({ id: coin.id, position: home });
        }
      }
    }
    this.attractedCoinIds.clear();
    return restored;
  }

  public hasReachedCheckpoint(checkpointId: string): boolean {
    return this.reachedCheckpointIds.has(checkpointId);
  }

  public computeProgress(ballPosition: Vec3): number {
    const level = this.activeLevel;
    if (!level) {
      return 0;
    }
    const sx = level.spawn[0];
    const sz = level.spawn[2];
    const gx = level.goal.position[0];
    const gz = level.goal.position[2];
    const dx = gx - sx;
    const dz = gz - sz;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-6) {
      return 0;
    }
    const proj = ((ballPosition[0] - sx) * dx + (ballPosition[2] - sz) * dz) / lenSq;
    return Number(Math.max(0, Math.min(1, proj)).toFixed(3));
  }

  /**
   * 死亡或跌落重生：累加死亡次数，保留已收集金币、基础分与检查点进度
   */
  public recordFailure(): number {
    this.deaths += 1;
    return this.deaths;
  }

  /**
   * 关卡重开：清空已收集金币、检查点、死亡次数与通关状态，恢复起点出生点
   */
  public resetForRestart(): void {
    this.resetRunState();
  }

  /**
   * 仅重置所有碎裂踏板回 solid 状态（例如重生后避免玩家出生在已坍塌的桥面上），
   * 返回需要同步回 solid 态的平台 ID 列表。
   */
  public resetCollapsingPlatforms(): string[] {
    const resetIds: string[] = [];
    const level = this.activeLevel;
    if (!level) {
      return resetIds;
    }
    for (const platform of level.platforms) {
      if (platform.type === 'collapsing') {
        const prev = this.collapsingStates.get(platform.id);
        if (!prev || prev.phase !== 'solid') {
          resetIds.push(platform.id);
        }
        this.collapsingStates.set(platform.id, createCollapsingPlatformState());
      }
    }
    return resetIds;
  }

  public getCollapsingPlatformState(platformId: string): CollapsingPlatformState | null {
    const state = this.collapsingStates.get(platformId);
    return state ? { ...state } : null;
  }

  public evaluateStep(
    ballPosition: Vec3,
    ballRadius: number,
    elapsedMs: number,
    ballVelocity: Vec3 = [0, 0, 0],
    dtSec?: number,
  ): LevelEvaluationResult {
    const level = this.activeLevel;
    if (!level || this.completed) {
      return {
        collectedCoins: [],
        collectedPowerups: [],
        pulledCoins: [],
        reachedCheckpoints: [],
        hazardHit: null,
        shieldAbsorbed: null,
        portalTrigger: null,
        boostPadTrigger: null,
        jumpPadTrigger: null,
        bumperHit: null,
        collapsingUpdates: [],
        completion: null,
      };
    }

    const stepDtSec =
      dtSec !== undefined && Number.isFinite(dtSec) && dtSec >= 0
        ? dtSec
        : this.lastEvaluateElapsedMs === null
          ? 0
          : Math.max(0, (elapsedMs - this.lastEvaluateElapsedMs) / 1000);
    this.lastEvaluateElapsedMs = elapsedMs;

    const stepDtMs = stepDtSec * 1000;
    if (stepDtMs > 0) {
      this.magnetRemainingMs = Math.max(0, this.magnetRemainingMs - stepDtMs);
      this.hazardGraceRemainingMs = Math.max(0, this.hazardGraceRemainingMs - stepDtMs);
    }

    const collectedCoins: CollectedCoinFact[] = [];
    const collectedPowerups: CollectedPowerupFact[] = [];
    const pulledCoins: PulledCoinVisualFact[] = [];
    const reachedCheckpoints: string[] = [];
    const collapsingUpdates: CollapsingPlatformSyncFact[] = [];
    let shieldAbsorbed: LevelShieldAbsorbedFact | null = null;
    const roundedTimeMs = Math.round(elapsedMs);
    const elapsedSec = elapsedMs / 1000;
    this.currentProgress = this.computeProgress(ballPosition);

    // 0. 强化道具拾取（磁铁 / 能量护盾）：优先于危害判定，确保边缘拾取护盾立即生效
    for (const powerup of level.powerups) {
      if (this.collectedPowerupIds.has(powerup.id)) {
        continue;
      }
      const dist = distance3D(ballPosition, powerup.position);
      if (dist <= POWERUP_PICKUP_RADIUS_M + ballRadius) {
        this.collectedPowerupIds.add(powerup.id);
        const durationSec =
          powerup.type === 'magnet'
            ? (powerup.durationSec ?? DEFAULT_MAGNET_DURATION_SEC)
            : (powerup.durationSec ?? 0);
        if (powerup.type === 'magnet') {
          this.magnetRemainingMs = Math.max(this.magnetRemainingMs, durationSec * 1000);
        } else {
          this.shieldActive = true;
        }
        collectedPowerups.push({
          id: powerup.id,
          type: powerup.type,
          position: [...powerup.position],
          durationSec,
          timeMs: roundedTimeMs,
        });
      }
    }

    // 0.2 周期激光与危害旋转扫杆检测（能量护盾激活时吸收一次伤害并赋予 1.2s 危害无敌窗口）
    if (this.hazardGraceRemainingMs <= 0) {
      for (const obstacle of level.obstacles) {
        let hitType: 'laser' | 'spinner' | null = null;
        if (
          obstacle.type === 'laser' &&
          isBallTouchingActiveLaser(ballPosition, ballRadius, obstacle, elapsedSec)
        ) {
          hitType = 'laser';
        } else if (
          obstacle.type === 'spinner' &&
          obstacle.hazard &&
          isBallTouchingHazardSpinner(ballPosition, ballRadius, obstacle, elapsedSec)
        ) {
          hitType = 'spinner';
        }

        if (hitType) {
          if (this.shieldActive) {
            this.shieldActive = false;
            this.hazardGraceRemainingMs = SHIELD_HAZARD_GRACE_SEC * 1000;
            shieldAbsorbed = {
              obstacleId: obstacle.id,
              obstacleType: hitType,
              position: [...ballPosition],
              graceSec: SHIELD_HAZARD_GRACE_SEC,
              timeMs: roundedTimeMs,
            };
            break;
          }
          return {
            collectedCoins,
            collectedPowerups,
            pulledCoins,
            reachedCheckpoints,
            hazardHit: {
              obstacleId: obstacle.id,
              type: hitType,
              position: [...ballPosition],
            },
            shieldAbsorbed: null,
            portalTrigger: null,
            boostPadTrigger: null,
            jumpPadTrigger: null,
            bumperHit: null,
            collapsingUpdates,
            completion: null,
          };
        }
      }
    }

    // 0.5 碎裂踏板状态机更新（solid -> shaking -> collapsed -> solid）
    for (const platform of level.platforms) {
      if (platform.type !== 'collapsing') {
        continue;
      }
      const prevState = this.collapsingStates.get(platform.id) ?? createCollapsingPlatformState();
      const ballOn =
        prevState.phase === 'solid' && isBallOnCollapsingPlatform(ballPosition, ballRadius, platform);
      const stepRes = stepCollapsingPlatformState(prevState, platform, ballOn, stepDtSec);
      this.collapsingStates.set(platform.id, stepRes.state);
      if (stepRes.state.phase !== 'solid' || stepRes.transitionedTo !== null) {
        collapsingUpdates.push({
          id: platform.id,
          position: [...platform.position],
          phase: stepRes.state.phase,
          phaseProgress: stepRes.state.phaseProgress,
          transitionedTo: stepRes.transitionedTo,
        });
      }
    }

    // 0.6 加速带与弹跳垫判定（独立防抖冷却）
    let boostPadTrigger: LevelBoostPadTriggerFact | null = null;
    let jumpPadTrigger: LevelJumpPadTriggerFact | null = null;
    for (const pad of level.pads) {
      if (pad.type === 'boost' && !boostPadTrigger) {
        const cooldownUntil = this.boostPadCooldownUntilMs.get(pad.id) ?? -Infinity;
        if (elapsedMs >= cooldownUntil && isBallOnBoostPad(ballPosition, ballRadius, pad)) {
          this.boostPadCooldownUntilMs.set(pad.id, elapsedMs + pad.cooldownMs);
          const velResult = computeBoostPadVelocity(ballVelocity, pad);
          boostPadTrigger = {
            id: pad.id,
            position: [...pad.position],
            direction: velResult.direction,
            boostSpeed: pad.boostSpeed,
            durationSec: pad.durationSec,
            targetVelocityXZ: velResult.targetVelocityXZ,
          };
        }
      } else if (pad.type === 'jump' && !jumpPadTrigger) {
        const cooldownUntil = this.jumpPadCooldownUntilMs.get(pad.id) ?? -Infinity;
        if (elapsedMs >= cooldownUntil && isBallOnJumpPad(ballPosition, ballRadius, pad)) {
          this.jumpPadCooldownUntilMs.set(pad.id, elapsedMs + pad.cooldownMs);
          jumpPadTrigger = {
            id: pad.id,
            position: [...pad.position],
            launchVelocityY: pad.launchVelocityY,
            forwardBoost: [...pad.forwardBoost],
            targetVelocity: computeJumpPadVelocity(ballVelocity, pad),
          };
        }
      }
    }

    // 0.7 霓虹弹射柱判定（非致死径向反弹 + 奖励加分 + 独立冷却）
    let bumperHit: LevelBumperHitFact | null = null;
    for (const obstacle of level.obstacles) {
      if (obstacle.type !== 'bumper') {
        continue;
      }
      const cooldownUntil = this.bumperCooldownUntilMs.get(obstacle.id) ?? -Infinity;
      if (elapsedMs < cooldownUntil) {
        continue;
      }
      if (isBallTouchingBumper(ballPosition, ballRadius, obstacle)) {
        this.bumperCooldownUntilMs.set(obstacle.id, elapsedMs + obstacle.cooldownMs);
        this.rawScore += obstacle.scoreValue;
        const bounce = computeBumperBounceVelocity(ballPosition, ballVelocity, obstacle);
        bumperHit = {
          id: obstacle.id,
          position: [...obstacle.position],
          bounceSpeed: obstacle.bounceSpeed,
          scoreValue: obstacle.scoreValue,
          targetVelocity: bounce.velocity,
          normalXZ: bounce.normalXZ,
        };
        break;
      }
    }

    // 1. 金币采集（严格按 ID 去重；磁铁激活时 5.5m 范围内吸附平滑飞向球心并扩大拾取半径）
    const magnetActive = this.magnetRemainingMs > 0;
    for (const coin of level.coins) {
      if (this.collectedCoinIds.has(coin.id)) {
        continue;
      }
      let currentPos = this.coinVisualPositions.get(coin.id) ?? coin.position;
      let dist = distance3D(ballPosition, currentPos);

      if (magnetActive && (dist <= MAGNET_ATTRACT_RADIUS_M || this.attractedCoinIds.has(coin.id))) {
        this.attractedCoinIds.add(coin.id);
        if (stepDtSec > 0 && dist > 1e-4) {
          const pullStep = Math.min(
            dist,
            Math.max(16.0 * stepDtSec, dist * Math.min(0.45, stepDtSec * 14)),
          );
          const ratio = pullStep / dist;
          const nextPos: Vec3 = [
            currentPos[0] + (ballPosition[0] - currentPos[0]) * ratio,
            currentPos[1] + (ballPosition[1] - currentPos[1]) * ratio,
            currentPos[2] + (ballPosition[2] - currentPos[2]) * ratio,
          ];
          this.coinVisualPositions.set(coin.id, nextPos);
          pulledCoins.push({ id: coin.id, position: [...nextPos] });
          currentPos = nextPos;
          dist = distance3D(ballPosition, currentPos);
        }
      }

      const captureRadius = magnetActive
        ? Math.max(coin.radius + ballRadius, MAGNET_CAPTURE_RADIUS_M)
        : coin.radius + ballRadius;
      if (dist <= captureRadius) {
        this.collectedCoinIds.add(coin.id);
        this.attractedCoinIds.delete(coin.id);
        this.rawScore += coin.value;
        collectedCoins.push({
          id: coin.id,
          value: coin.value,
          timeMs: roundedTimeMs,
        });
      }
    }

    // 2. 检查点激活（去重并更新重生坐标）
    for (const cp of level.checkpoints) {
      if (this.reachedCheckpointIds.has(cp.id)) {
        continue;
      }
      const horizDist = Math.hypot(
        ballPosition[0] - cp.position[0],
        ballPosition[2] - cp.position[2],
      );
      const vertDist = Math.abs(ballPosition[1] - cp.position[1]);
      if (horizDist <= cp.radius && vertDist <= 2.2) {
        this.reachedCheckpointIds.add(cp.id);
        this.activeCheckpointId = cp.id;
        this.activeRespawnPosition = [
          cp.position[0] + cp.respawnOffset[0],
          cp.position[1] + cp.respawnOffset[1],
          cp.position[2] + cp.respawnOffset[2],
        ];
        reachedCheckpoints.push(cp.id);
      }
    }

    // 3. 关卡传送门判定（精确贴合带朝向 yaw 的竖立门洞平面，避免提前触发，并遵守独立防回弹冷却）
    let portalTrigger: LevelPortalTriggerFact | null = null;
    for (const portal of level.portals) {
      const cooldownUntil = this.portalCooldownUntilMs.get(portal.id) ?? -Infinity;
      if (elapsedMs < cooldownUntil) {
        continue;
      }
      if (
        isBallInPortalAperture(
          ballPosition,
          ballRadius,
          portal.position,
          portal.radius,
          portal.yaw,
        )
      ) {
        this.portalCooldownUntilMs.set(portal.id, elapsedMs + portal.cooldownMs);
        portalTrigger = {
          id: portal.id,
          from: [...portal.position],
          to: [...portal.target],
        };
        break;
      }
      if (
        portal.bidirectional &&
        isBallInPortalAperture(
          ballPosition,
          ballRadius,
          portal.target,
          portal.radius,
          portal.targetYaw,
        )
      ) {
        this.portalCooldownUntilMs.set(portal.id, elapsedMs + portal.cooldownMs);
        portalTrigger = {
          id: portal.id,
          from: [...portal.target],
          to: [...portal.position],
        };
        break;
      }
    }

    // 4. 终点传送门判定（精确贴合竖立星门门洞平面，避免在门前近 2m 处过早触发结算；严格幂等仅触发一次）
    let completion: LevelCompletionFact | null = null;
    const inPortalAperture = isBallInPortalAperture(
      ballPosition,
      ballRadius,
      level.goal.position,
      level.goal.radius,
      0,
    );
    if (inPortalAperture) {
      this.completed = true;
      this.currentProgress = 1;
      completion = {
        timeMs: roundedTimeMs,
        coins: this.collectedCoinIds.size,
        deaths: this.deaths,
        score: this.rawScore,
      };
    }

    return {
      collectedCoins,
      collectedPowerups,
      pulledCoins,
      reachedCheckpoints,
      hazardHit: null,
      shieldAbsorbed,
      portalTrigger,
      boostPadTrigger,
      jumpPadTrigger,
      bumperHit,
      collapsingUpdates,
      completion,
    };
  }

  public getProgressSnapshot(): LevelProgressSnapshot | null {
    const level = this.activeLevel;
    if (!level) {
      return null;
    }
    const checkpointTicks: CheckpointProgressTick[] = level.checkpoints.map((cp) => ({
      id: cp.id,
      progress: this.computeProgress(cp.position),
      reached: this.reachedCheckpointIds.has(cp.id),
    }));
    return {
      levelId: level.id,
      levelName: level.name ?? level.id,
      collectedCoins: this.collectedCoinIds.size,
      totalCoins: level.coins.length,
      activeCheckpointId: this.activeCheckpointId,
      deaths: this.deaths,
      rawScore: this.rawScore,
      completed: this.completed,
      spawnPosition: [...this.activeRespawnPosition],
      progress: this.currentProgress,
      checkpointProgresses: checkpointTicks.map((tick) => tick.progress),
      checkpointTicks,
    };
  }

  private resetRunState(): void {
    this.collectedCoinIds.clear();
    this.collectedPowerupIds.clear();
    this.attractedCoinIds.clear();
    this.coinVisualPositions.clear();
    this.reachedCheckpointIds.clear();
    this.portalCooldownUntilMs.clear();
    this.boostPadCooldownUntilMs.clear();
    this.jumpPadCooldownUntilMs.clear();
    this.bumperCooldownUntilMs.clear();
    this.collapsingStates.clear();
    this.lastEvaluateElapsedMs = null;
    this.magnetRemainingMs = 0;
    this.shieldActive = false;
    this.hazardGraceRemainingMs = 0;
    if (this.activeLevel) {
      for (const coin of this.activeLevel.coins) {
        this.coinVisualPositions.set(coin.id, [...coin.position]);
      }
      for (const platform of this.activeLevel.platforms) {
        if (platform.type === 'collapsing') {
          this.collapsingStates.set(platform.id, createCollapsingPlatformState());
        }
      }
    }
    this.activeCheckpointId = null;
    this.activeRespawnPosition = this.activeLevel ? [...this.activeLevel.spawn] : [0, 1.5, 0];
    this.deaths = 0;
    this.rawScore = 0;
    this.completed = false;
    this.currentProgress = 0;
  }
}

function distance3D(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isBallTouchingHazardSpinner(
  ballPosition: Vec3,
  ballRadius: number,
  config: SpinnerObstacleConfig,
  elapsedSec: number,
): boolean {
  const angle = config.initialAngle + config.angularSpeed * Math.max(0, elapsedSec);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const dx = ballPosition[0] - config.position[0];
  const dy = ballPosition[1] - config.position[1];
  const dz = ballPosition[2] - config.position[2];

  // Babylon 左手系绕 +Y 轴正向旋转的逆变换
  const localX = dx * cosA - dz * sinA;
  const localZ = dx * sinA + dz * cosA;

  const halfX = config.armLength;
  const halfY = config.armHeight * 0.5;
  const halfZ = config.armThickness * 0.5;

  const cx = clampValue(localX, -halfX, halfX);
  const cy = clampValue(dy, -halfY, halfY);
  const cz = clampValue(localZ, -halfZ, halfZ);

  const distSq = (localX - cx) ** 2 + (dy - cy) ** 2 + (localZ - cz) ** 2;
  const hitRadius = ballRadius + 0.08;
  return distSq <= hitRadius * hitRadius;
}

function isBallInPortalAperture(
  ballPosition: Vec3,
  ballRadius: number,
  portalPosition: Vec3,
  portalRadius: number,
  yaw: number,
): boolean {
  const dx = ballPosition[0] - portalPosition[0];
  const dz = ballPosition[2] - portalPosition[2];
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  // Babylon 左手系绕 +Y 轴正向旋转的逆变换：localX 沿门框横向，localZ 沿门洞法线方向
  const localX = dx * cosY - dz * sinY;
  const localZ = dx * sinY + dz * cosY;

  const lateralLimit = portalRadius * 0.92 + ballRadius * 0.35;
  const planeDepthLimit = Math.max(0.55, ballRadius * 1.45);
  const minY = portalPosition[1] - 1.25;
  const maxY = portalPosition[1] + portalRadius * 1.55;

  return (
    Math.abs(localX) <= lateralLimit &&
    Math.abs(localZ) <= planeDepthLimit &&
    ballPosition[1] >= minY &&
    ballPosition[1] <= maxY
  );
}
