import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Engine } from '@babylonjs/core/Engines/engine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PhysicsRaycastResult } from '@babylonjs/core/Physics/physicsRaycastResult';
import {
  PhysicsPrestepType,
  PhysicsShapeType,
} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { Scene } from '@babylonjs/core/scene';
import {
  ART_PALETTE,
  CAMERA_DEFAULTS,
  CORE_ASSET_IDS,
  DEFAULT_BALL_SKIN_ID,
  DEFAULT_CAMERA_FOLLOW_CONFIG,
  DEFAULT_PLAYER_PHYSICS_CONFIG,
  QUALITY_PROFILES,
  resolveBallSkinPreset,
  SCALE_STANDARDS,
  type AssetLoadSummary,
  type BallTelemetry,
  type CameraPose,
  type CollapsingPlatformPhase,
  type CoreAssetId,
  type GroundContact,
  type LevelConfig,
  type LevelEntityCounts,
  type PlatformConfig,
  type PowerupKind,
  type QualityPreset,
  type Vec3,
  type WorldAdapter,
  type WorldAdapterOptions,
} from '@/game/contracts';
import {
  trackActiveEngine,
  trackActiveRenderLoop,
  trackActiveSceneListener,
} from '@/game/core/runtimeRegistry';
import {
  applyBallSkinPreset,
  CoreAssetLibrary,
  createCheckpointEntity,
  createCoinEntity,
  createDecorationEntity,
  createDefaultObstacleRegistry,
  createDefaultPlatformRegistry,
  createGoalPortalEntity,
  createLevelSharedMaterials,
  createWarpPortalEntity,
  UnifiedEffectsRig,
  type BabylonEntityContext,
  type CheckpointEntityHandle,
  type CoinEntityHandle,
  type InstantiatedAsset,
  type LevelEntityHandle,
  type LevelSharedMaterials,
} from '@/game/entities';
import {
  createAssistGuardrailEntity,
  createDefaultPadRegistry,
  createPowerupEntity,
  type BumperEntityHandle,
  type CollapsingPlatformEntityHandle,
  type PadEntityHandle,
  type PowerupEntityHandle,
} from '@/game/entities/babylonFactories';
import { applyUnifiedSceneEnvironment, type UnifiedEnvironmentHandle } from '@/game/themes';
import { loadHavokRuntime } from './havokLoader';

const DEFAULT_GRAVITY_Y = -DEFAULT_PLAYER_PHYSICS_CONFIG.gravity;
const DEFAULT_SPAWN: Vec3 = [0, 1.5, 0];
const DEFAULT_FALL_Y = DEFAULT_PLAYER_PHYSICS_CONFIG.fallY;
const GROUND_RAY_MARGIN = 0.12;
const GROUND_NORMAL_MIN_Y = 0.55;
const SOLID_SPHERE_INERTIA_FACTOR = 0.4;

/** 远景视距裁剪面（确保 200m+ 长赛道、深空星门与宏大宇宙天体群全程清晰无裁剪） */
export const CAMERA_FAR_CLIP = 750;
export const CAMERA_SPEED_MAX_FOV_BOOST_RAD = (7.5 * Math.PI) / 180;
export const CAMERA_DASH_FOV_KICK_RAD = (3.6 * Math.PI) / 180;
export const CAMERA_SPEED_MAX_PULLBACK_M = 0.9;
export const CAMERA_SPEED_MAX_LOOKAHEAD_LIFT_M = 0.22;
export const CAMERA_SPEED_MAX_LOOKAHEAD_LEAD_M = 1.15;

export interface DynamicSightlineState {
  readonly fovRadians: number;
  readonly pullbackZ: number;
  readonly targetLiftY: number;
  readonly targetLeadZ: number;
}

/**
 * 速度响应型沉浸远视距镜头参数：
 * - 正常模式下随水平速度顺滑展开视野 FOV、轻幅后拉镜头并微抬前瞻视线，增强高速星际巡航沉浸感
 * - 减动效模式（reducedMotion）严格锁定静态基准 FOV 且归零所有动态拉远/抬头偏移
 */
export function computeDynamicSightlineState(
  horizontalSpeed: number,
  reducedMotion: boolean,
): DynamicSightlineState {
  if (reducedMotion || !Number.isFinite(horizontalSpeed) || horizontalSpeed <= 0) {
    return {
      fovRadians: CAMERA_DEFAULTS.fovRadians,
      pullbackZ: 0,
      targetLiftY: 0,
      targetLeadZ: 0,
    };
  }
  const linearRatio = Math.max(
    0,
    Math.min(1, horizontalSpeed / DEFAULT_PLAYER_PHYSICS_CONFIG.maxGroundSpeed),
  );
  const easedRatio = linearRatio * linearRatio * (3 - 2 * linearRatio);
  return {
    fovRadians: CAMERA_DEFAULTS.fovRadians + easedRatio * CAMERA_SPEED_MAX_FOV_BOOST_RAD,
    pullbackZ: easedRatio * CAMERA_SPEED_MAX_PULLBACK_M,
    targetLiftY: easedRatio * CAMERA_SPEED_MAX_LOOKAHEAD_LIFT_M,
    targetLeadZ: easedRatio * CAMERA_SPEED_MAX_LOOKAHEAD_LEAD_M,
  };
}

/**
 * 计算主界面 3D 轨道全景镜头姿态：
 * - 正常模式下绕起点平台后方做舒缓扇形环绕，全程保持星际赛道与宇宙天体群位于黄金构图
 * - 减动效模式（reducedMotion）锁定经典四分之三静止英雄机位
 */
export function computeTitleOrbitCameraPose(
  spawn: Vec3,
  elapsedSec: number,
  reducedMotion: boolean,
): CameraPose {
  const safeElapsed = Number.isFinite(elapsedSec) && elapsedSec >= 0 ? elapsedSec : 0;
  const angle = reducedMotion ? 0.42 : Math.sin(safeElapsed * 0.24) * 0.85;
  const radius = reducedMotion ? 8.6 : 8.4 + Math.cos(safeElapsed * 0.18) * 0.8;
  const height = reducedMotion ? 4.4 : 4.2 + Math.sin(safeElapsed * 0.32) * 0.55;
  const targetOffsetX = reducedMotion ? 0 : Math.sin(angle * 0.35) * 0.6;

  return {
    position: [
      spawn[0] + Math.sin(angle) * radius,
      spawn[1] + height,
      spawn[2] - Math.cos(angle) * radius,
    ],
    target: [spawn[0] + targetOffsetX, spawn[1] + 0.65, spawn[2] + 9.5],
  };
}

const GROUND_SAMPLE_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.18, 0],
  [-0.18, 0],
  [0, 0.18],
  [0, -0.18],
];

/**
 * Babylon.js 9 + Havok Physics V2 统一核心资产世界适配器：
 * - 所有正式关卡严格复用 CoreAssetLibrary 中的统一 GLB 核心模型、统一 PBR 材质、统一光照与特效配置
 * - 物理碰撞代理独立于视觉模型，确保尺寸与操作手感 100% 稳定可控
 * - 切关与销毁时彻底释放实例与刚体，保持零残留、零泄露
 */
export class BabylonWorldAdapter implements WorldAdapter {
  private readonly canvas: HTMLCanvasElement;
  private readonly loadPhysicsRuntime: () => Promise<unknown>;
  private readonly maxDevicePixelRatio: number;
  private readonly platformRegistry = createDefaultPlatformRegistry();
  private readonly obstacleRegistry = createDefaultObstacleRegistry();
  private readonly padRegistry = createDefaultPadRegistry();

  private engine: Engine | null = null;
  private scene: Scene | null = null;
  private camera: FreeCamera | null = null;
  private havokPlugin: HavokPlugin | null = null;
  private environment: UnifiedEnvironmentHandle | null = null;
  private assetLibrary: CoreAssetLibrary | null = null;
  private effectsRig: UnifiedEffectsRig | null = null;

  private ballMesh: Mesh | null = null;
  private ballSquashNode: TransformNode | null = null;
  private ballSpinNode: TransformNode | null = null;
  private ballVisualInstance: InstantiatedAsset | null = null;
  private ballAggregate: PhysicsAggregate | null = null;
  private playerVisualMeshes: AbstractMesh[] = [];

  private levelSharedMaterials: LevelSharedMaterials | null = null;
  private levelEntityHandles: LevelEntityHandle[] = [];
  private assistGuardrailHandles: LevelEntityHandle[] = [];
  private currentLevelPlatforms: PlatformConfig[] = [];
  private goalPortalHandle: LevelEntityHandle | null = null;
  private coinHandles = new Map<string, CoinEntityHandle>();
  private powerupHandles = new Map<string, PowerupEntityHandle>();
  private checkpointHandles = new Map<string, CheckpointEntityHandle>();
  private collapsingHandles = new Map<string, CollapsingPlatformEntityHandle>();
  private bumperHandles = new Map<string, BumperEntityHandle>();
  private padHandles = new Map<string, PadEntityHandle>();
  private movingPlatformVelocities = new Map<PhysicsBody, Vec3>();
  private guardrailAssistEnabled = false;

  private currentSpawn: Vec3 = [...DEFAULT_SPAWN];
  private currentGoalCenter: Vec3 = [0, 1.82, 10];
  private currentFallY = DEFAULT_FALL_Y;
  private lastEntityElapsedSec = 0;
  private vistaElapsedSec = 0;
  private qualityPreset: QualityPreset = 'high';
  private reducedMotion = false;
  private ballSkinId: string = DEFAULT_BALL_SKIN_ID;
  private ballSquashAmount = 0;
  private dashFovKickAmount = 0;
  private currentCameraFov = CAMERA_DEFAULTS.fovRadians;
  private smoothedCameraPullbackZ = 0;
  private smoothedCameraTargetLiftY = 0;
  private smoothedCameraTargetLeadZ = 0;
  private hasBaseCameraPose = false;
  private goalWarpState: {
    active: boolean;
    elapsedSec: number;
    startPos: Vector3;
    targetPos: Vector3;
    camTarget: Vector3;
    burstFired: boolean;
  } | null = null;

  private ghostRig: {
    root: TransformNode;
    sphere: Mesh;
    ring: Mesh;
    sphereMat: StandardMaterial;
    ringMat: StandardMaterial;
  } | null = null;
  private ghostVisible = false;

  private titleOrbitActive = false;
  private titleOrbitElapsedSec = 0;
  private titleOrbitExitBlend: {
    elapsedSec: number;
    durationSec: number;
    fromPos: Vector3;
    fromTarget: Vector3;
  } | null = null;

  private releaseEngineTracker: (() => void) | null = null;
  private releaseLoopTracker: (() => void) | null = null;
  private sceneCleanups: Array<() => void> = [];

  private readonly rayFrom = new Vector3();
  private readonly rayTo = new Vector3();
  private readonly rayResult = new PhysicsRaycastResult();
  private readonly shadowRayFrom = new Vector3();
  private readonly shadowRayTo = new Vector3();
  private readonly shadowRayResult = new PhysicsRaycastResult();
  private readonly cameraRayFrom = new Vector3();
  private readonly cameraRayTo = new Vector3();
  private readonly cameraRayResult = new PhysicsRaycastResult();
  private readonly velocityScratch = new Vector3();
  private readonly impulseScratch = new Vector3();
  private readonly angularImpulseScratch = new Vector3();
  private readonly baseCameraPos = new Vector3();
  private readonly baseCameraTarget = new Vector3();
  private readonly cameraTargetScratch = new Vector3();

  private activeRenderCallback: (() => void) | null = null;
  private disposed = false;

  public constructor(canvas: HTMLCanvasElement, options: WorldAdapterOptions = {}) {
    this.canvas = canvas;
    this.loadPhysicsRuntime = options.loadPhysicsRuntime ?? loadHavokRuntime;
    this.maxDevicePixelRatio = options.maxDevicePixelRatio ?? 2;
  }

  public async init(): Promise<void> {
    if (this.disposed) {
      return;
    }

    try {
      const havokInstance = await this.loadPhysicsRuntime();
      if (this.disposed) {
        return;
      }

      let engine: Engine;
      try {
        engine = new Engine(this.canvas, true, {
          antialias: true,
          stencil: true,
          preserveDrawingBuffer: false,
          powerPreference: 'high-performance',
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`WebGL 渲染引擎初始化失败：${reason}`, { cause: error });
      }

      this.engine = engine;
      this.releaseEngineTracker = trackActiveEngine();

      const dpr =
        typeof window !== 'undefined'
          ? Math.min(window.devicePixelRatio || 1, this.maxDevicePixelRatio)
          : 1;
      engine.setHardwareScalingLevel(1 / dpr);

      const scene = new Scene(engine);
      this.scene = scene;
      scene.clearColor = Color4.FromHexString(`${ART_PALETTE.background}FF`);
      // 禁用 Scene.render() 自动步进物理（由 GameClock 唯一固定 60Hz 步进），并关闭未使用的逐帧指针拾取与内置旧碰撞系统
      scene.physicsEnabled = false;
      scene.skipPointerMovePicking = true;
      scene.constantlyUpdateMeshUnderPointer = false;
      scene.collisionsEnabled = false;

      const havokPlugin = new HavokPlugin(false, havokInstance);
      if (!havokPlugin.isSupported()) {
        throw new Error('Havok 物理插件未就绪，请重试初始化。');
      }

      const enabled = scene.enablePhysics(new Vector3(0, DEFAULT_GRAVITY_Y, 0), havokPlugin);
      if (!enabled) {
        throw new Error('Babylon Scene 启用 Physics V2 失败。');
      }

      const physicsEngine = scene.getPhysicsEngine();
      if (!physicsEngine) {
        throw new Error('无法获取 PhysicsEngine V2 实例。');
      }
      physicsEngine.setTimeStep(1 / 60);
      this.havokPlugin = havokPlugin;

      this.setupCamera(scene);
      this.environment = applyUnifiedSceneEnvironment(scene, 'orbit');

      this.effectsRig = new UnifiedEffectsRig(scene, this.qualityPreset);
      this.effectsRig.setBallSkin(this.ballSkinId);
      this.applyQualityAndMotionSettings();

      this.assetLibrary = new CoreAssetLibrary(scene);
      await this.assetLibrary.preloadCoreAssets();
      if (this.disposed) {
        return;
      }

      this.registerContextListeners();
    } catch (error) {
      this.releaseRuntimeResources();
      throw error;
    }
  }

  public async loadLevel(_levelId: string): Promise<void> {
    await this.loadLevelConfig({
      schemaVersion: 1,
      id: _levelId,
      theme: 'orbit',
      spawn: [...DEFAULT_SPAWN],
      gravity: [0, DEFAULT_GRAVITY_Y, 0],
      fallY: DEFAULT_FALL_Y,
      parSeconds: 60,
      platforms: [
        {
          id: 'fallback-platform',
          type: 'box',
          position: [0, -0.25, 4],
          size: [SCALE_STANDARDS.trackWidth, 0.5, 16],
        },
      ],
      coins: [],
      obstacles: [],
      pads: [],
      checkpoints: [],
      portals: [],
      powerups: [],
      decorations: [],
      goal: { position: [0, 1.1, 10], radius: 1.4 },
    });
  }

  public async loadLevelConfig(level: LevelConfig): Promise<void> {
    if (!this.scene || !this.havokPlugin || !this.assetLibrary || this.disposed) {
      return;
    }

    // 切关前 100% 释放旧关卡所有实体实例、刚体、特效与材质，保持统一 AssetContainer 缓存复用
    this.clearLevelEntities();

    const physicsEngine = this.scene.getPhysicsEngine();
    physicsEngine?.setGravity(new Vector3(level.gravity[0], level.gravity[1], level.gravity[2]));

    this.currentSpawn = [...level.spawn];
    const goalScale = level.goal.radius / 1.5;
    this.currentGoalCenter = [
      level.goal.position[0],
      level.goal.position[1] - 1.1 + 1.82 * goalScale,
      level.goal.position[2],
    ];
    this.currentFallY = level.fallY;
    this.lastEntityElapsedSec = 0;
    this.vistaElapsedSec = 0;
    this.goalWarpState = null;
    this.resetDynamicSightlineState();

    this.environment?.applyLevelAtmosphere(level.id);
    this.environment?.update(0, this.reducedMotion);

    // 按本关实际引用的平台/机关/装饰按需补全核心 GLB（保持 orbit-01 首屏仅加载 9 项核心资产）
    const requiredExtraAssets = new Set<CoreAssetId>();
    for (const platformCfg of level.platforms) {
      if (platformCfg.type === 'ramp') {
        requiredExtraAssets.add(CORE_ASSET_IDS.platformRamp4m);
      } else if (platformCfg.type === 'moving') {
        requiredExtraAssets.add(CORE_ASSET_IDS.platformMoving4m);
      }
    }
    for (const obstacleCfg of level.obstacles) {
      if (obstacleCfg.type === 'laser') {
        requiredExtraAssets.add(CORE_ASSET_IDS.obstacleLaserGate);
      }
    }
    for (const item of level.decorations) {
      requiredExtraAssets.add(item.assetId);
    }
    const missingAssets = Array.from(requiredExtraAssets).filter(
      (id) => !this.assetLibrary!.hasAsset(id),
    );
    if (missingAssets.length > 0) {
      await this.assetLibrary.preloadCoreAssets(missingAssets);
      if (this.disposed) {
        return;
      }
    }

    const sharedMaterials = createLevelSharedMaterials(this.scene);
    this.levelSharedMaterials = sharedMaterials;

    const entityContext: BabylonEntityContext = {
      scene: this.scene,
      havokPlugin: this.havokPlugin,
      assets: this.assetLibrary,
      materials: sharedMaterials,
      movingPlatformVelocities: this.movingPlatformVelocities,
    };

    this.currentLevelPlatforms = [...level.platforms];

    for (const platformCfg of level.platforms) {
      const handle = this.platformRegistry.create(platformCfg.type, platformCfg, entityContext);
      if (platformCfg.type === 'collapsing') {
        this.collapsingHandles.set(platformCfg.id, handle as CollapsingPlatformEntityHandle);
      }
      this.levelEntityHandles.push(handle);
    }

    for (const obstacleCfg of level.obstacles) {
      const handle = this.obstacleRegistry.create(obstacleCfg.type, obstacleCfg, entityContext);
      if (obstacleCfg.type === 'bumper') {
        this.bumperHandles.set(obstacleCfg.id, handle as BumperEntityHandle);
      }
      this.levelEntityHandles.push(handle);
    }

    for (const padCfg of level.pads) {
      const padHandle = this.padRegistry.create(padCfg.type, padCfg, entityContext);
      this.padHandles.set(padCfg.id, padHandle);
      this.levelEntityHandles.push(padHandle);
    }

    for (const coinCfg of level.coins) {
      const coinHandle = createCoinEntity(coinCfg, entityContext);
      this.coinHandles.set(coinCfg.id, coinHandle);
      this.levelEntityHandles.push(coinHandle);
    }

    for (const cpCfg of level.checkpoints) {
      const cpHandle = createCheckpointEntity(cpCfg, entityContext);
      this.checkpointHandles.set(cpCfg.id, cpHandle);
      this.levelEntityHandles.push(cpHandle);
    }

    for (const portalCfg of level.portals) {
      const portalHandle = createWarpPortalEntity(portalCfg, entityContext);
      this.levelEntityHandles.push(portalHandle);
    }

    for (const powerupCfg of level.powerups) {
      const powerupHandle = createPowerupEntity(powerupCfg, entityContext);
      this.powerupHandles.set(powerupCfg.id, powerupHandle);
      this.levelEntityHandles.push(powerupHandle);
    }

    for (const decorCfg of level.decorations) {
      const decorHandle = createDecorationEntity(decorCfg, entityContext);
      this.levelEntityHandles.push(decorHandle);
    }

    const goalHandle = createGoalPortalEntity(level.goal, entityContext);
    this.goalPortalHandle = goalHandle;
    this.levelEntityHandles.push(goalHandle);

    if (this.guardrailAssistEnabled) {
      this.syncAssistGuardrails();
    }

    this.buildPlayerBall(this.scene, level.spawn);

    // 预编译关卡内全部 PBR/Glow 着色器，避免首帧开跑或 SwiftShader 环境下出现着色器编译卡顿
    await this.scene.whenReadyAsync();
  }

  public updateLevelEntities(elapsedSec: number): void {
    if (this.disposed) {
      return;
    }
    const dt = Math.max(0, elapsedSec - this.lastEntityElapsedSec);
    const clampedDt = dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
    this.lastEntityElapsedSec = elapsedSec;
    this.vistaElapsedSec = elapsedSec;

    this.environment?.update(this.vistaElapsedSec, this.reducedMotion);

    for (const handle of this.levelEntityHandles) {
      handle.update?.(elapsedSec, this.reducedMotion);
    }

    if (this.ballMesh && this.ballAggregate && !this.ballMesh.isDisposed()) {
      this.syncBallVisualTransform();
      this.ballAggregate.body.getLinearVelocityToRef(this.velocityScratch);
      const speed = Math.hypot(this.velocityScratch.x, this.velocityScratch.z);
      const pos = this.ballMesh.position;
      const ballPos: Vec3 = [pos.x, pos.y, pos.z];
      this.effectsRig?.syncBallPosition(ballPos, speed, clampedDt);

      // 向下投射实时落点圆晕与接触阴影（含斜坡表面法向），辅助跳跃判断落点是否在平台上
      const shadowHit = this.castGroundShadowRay(pos);
      this.effectsRig?.updateGroundShadow(
        ballPos,
        shadowHit.surfaceY,
        shadowHit.grounded,
        shadowHit.surfaceNormal,
      );

      // 纯视觉世界竖直轴球体弹性微形变弹簧（绝不影响物理球体半径）
      this.stepBallSquashVisual(clampedDt);
    }

    this.effectsRig?.update(clampedDt);
  }

  public markCoinCollected(coinId: string): void {
    const coin = this.coinHandles.get(coinId);
    if (!coin) {
      return;
    }
    const burstPos = coin.getVisualPosition ? coin.getVisualPosition() : coin.position;
    coin.setCollected(true);
    this.effectsRig?.spawnCoinBurst(burstPos);
  }

  public setCoinVisualPosition(coinId: string, position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.coinHandles.get(coinId)?.setVisualPosition?.(position);
  }

  public markPowerupCollected(powerupId: string): void {
    const powerup = this.powerupHandles.get(powerupId);
    if (!powerup) {
      return;
    }
    powerup.setCollected(true);
  }

  public resetPowerups(): void {
    if (this.disposed) {
      return;
    }
    for (const powerup of this.powerupHandles.values()) {
      powerup.reset?.();
    }
  }

  public markCheckpointReached(checkpointId: string): void {
    const cp = this.checkpointHandles.get(checkpointId);
    if (!cp) {
      return;
    }
    cp.setReached(true);
    this.effectsRig?.spawnCheckpointPillar(cp.position);
  }

  public triggerLandEffect(position: Vec3, impact: number): void {
    if (this.disposed || impact < 1.0) {
      return;
    }
    if (!this.reducedMotion) {
      this.ballSquashAmount = -Math.min(0.16, impact * 0.024);
    }
    const endScale = Math.min(2.05, 1.15 + impact * 0.12);
    this.effectsRig?.spawnPulseRing(
      [position[0], position[1] - SCALE_STANDARDS.ballPhysicsRadius + 0.04, position[2]],
      ART_PALETTE.edge,
      endScale,
    );
  }

  public triggerCollisionSparks(position: Vec3, impact: number): void {
    if (this.disposed) {
      return;
    }
    if (!this.reducedMotion) {
      this.ballSquashAmount = -Math.min(0.14, impact * 0.02);
    }
    this.effectsRig?.spawnCollisionSparks(position, impact);
  }

  public triggerHazardEffect(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.effectsRig?.spawnHazardBurst(position);
  }

  public triggerPortalEffect(from: Vec3, to: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.effectsRig?.spawnPortalFlash(from, to);
  }

  public triggerBoostPadEffect(
    padId: string,
    position: Vec3,
    direction: [number, number],
  ): void {
    if (this.disposed) {
      return;
    }
    this.padHandles.get(padId)?.triggerFeedback();
    if (!this.reducedMotion) {
      this.ballSquashAmount = -0.1;
    }
    this.effectsRig?.spawnBoostBurst(position, direction);
  }

  public triggerJumpPadEffect(padId: string, position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.padHandles.get(padId)?.triggerFeedback();
    if (!this.reducedMotion) {
      this.ballSquashAmount = 0.2;
    }
    this.effectsRig?.spawnJumpPadBurst(position);
  }

  public triggerBumperEffect(bumperId: string, position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.bumperHandles.get(bumperId)?.triggerPulse();
    if (!this.reducedMotion) {
      this.ballSquashAmount = -0.15;
    }
    this.effectsRig?.spawnBumperShockwave(position);
  }

  public triggerDashEffect(position: Vec3, direction: [number, number]): void {
    if (this.disposed) {
      return;
    }
    if (!this.reducedMotion) {
      this.ballSquashAmount = -0.11;
      this.dashFovKickAmount = 1.0;
    }
    this.effectsRig?.spawnDashBurst(position, direction);
  }

  public triggerPowerupEffect(type: PowerupKind, position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.effectsRig?.spawnPowerupPickupBurst(type, position);
  }

  public triggerShieldBreakEffect(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    if (!this.reducedMotion) {
      this.ballSquashAmount = -0.16;
    }
    this.effectsRig?.spawnShieldBreakBurst(position);
  }

  public syncBallPowerupAuras(magnetActive: boolean, shieldActive: boolean): void {
    if (this.disposed) {
      return;
    }
    this.effectsRig?.setPowerupAuras(magnetActive, shieldActive);
  }

  public syncCollapsingPlatform(
    platformId: string,
    phase: CollapsingPlatformPhase,
    phaseProgress: number,
  ): void {
    if (this.disposed) {
      return;
    }
    this.collapsingHandles
      .get(platformId)
      ?.syncPhase(phase, phaseProgress, this.reducedMotion);
  }

  public setGuardrailAssist(enabled: boolean): void {
    if (this.disposed) {
      return;
    }
    const next = Boolean(enabled);
    if (this.guardrailAssistEnabled === next) {
      return;
    }
    this.guardrailAssistEnabled = next;
    this.syncAssistGuardrails();
  }

  public updateCameraSpeedFov(horizontalSpeed: number, dashBoostActive = false): void {
    if (!this.camera || this.disposed) {
      return;
    }
    if (this.reducedMotion) {
      this.resetDynamicSightlineState();
      this.applyCameraPoseWithSightline();
      return;
    }
    const target = computeDynamicSightlineState(horizontalSpeed, false);
    if (dashBoostActive) {
      this.dashFovKickAmount = Math.max(this.dashFovKickAmount, 0.85);
    } else {
      this.dashFovKickAmount *= 0.88;
      if (this.dashFovKickAmount < 0.01) {
        this.dashFovKickAmount = 0;
      }
    }
    const targetFov = target.fovRadians + this.dashFovKickAmount * CAMERA_DASH_FOV_KICK_RAD;
    const blend = 0.12;
    this.currentCameraFov += (targetFov - this.currentCameraFov) * blend;
    this.smoothedCameraPullbackZ += (target.pullbackZ - this.smoothedCameraPullbackZ) * blend;
    this.smoothedCameraTargetLiftY += (target.targetLiftY - this.smoothedCameraTargetLiftY) * blend;
    this.smoothedCameraTargetLeadZ += (target.targetLeadZ - this.smoothedCameraTargetLeadZ) * blend;
    this.camera.fov = this.currentCameraFov;
    this.applyCameraPoseWithSightline();
  }

  public triggerComboVisual(count: number, _multiplier: number): void {
    if (this.disposed) {
      return;
    }
    this.effectsRig?.setComboState(count);
  }

  public triggerGoalCelebration(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    const targetPos = new Vector3(
      this.currentGoalCenter[0],
      this.currentGoalCenter[1],
      this.currentGoalCenter[2],
    );
    const startPos =
      this.ballMesh && !this.ballMesh.isDisposed()
        ? this.ballMesh.position.clone()
        : new Vector3(position[0], position[1], position[2]);

    // 重置形变节点并将球体视觉节点解绑至世界坐标，在不改动 Havok 物理步数的前提下演绎平滑吸入星门跃迁动画
    this.ballSquashAmount = 0;
    if (this.ballSquashNode && !this.ballSquashNode.isDisposed()) {
      this.ballSquashNode.position.copyFrom(startPos);
      this.ballSquashNode.scaling.set(1, 1, 1);
    }
    if (this.ballVisualInstance && !this.ballVisualInstance.root.isDisposed()) {
      const root = this.ballVisualInstance.root;
      root.parent = null;
      root.position.copyFrom(startPos);
      root.rotationQuaternion = null;
      root.rotation.set(0, Math.PI * 0.25, 0);
      root.scaling.set(1, 1, 1);
      root.setEnabled(true);
    }
    this.effectsRig?.updateGroundShadow(position, null, false);
    this.effectsRig?.spawnPortalEntryFlash(this.currentGoalCenter);

    const camTarget = this.camera
      ? this.camera.getTarget().clone()
      : targetPos.clone();

    this.goalWarpState = {
      active: true,
      elapsedSec: 0,
      startPos,
      targetPos,
      camTarget,
      burstFired: false,
    };
  }

  public setQualityPreset(preset: QualityPreset): void {
    this.qualityPreset = preset;
    this.applyQualityAndMotionSettings();
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.titleOrbitExitBlend = null;
      this.resetDynamicSightlineState();
      if (this.titleOrbitActive) {
        this.applyTitleOrbitCameraPose();
      } else {
        this.applyCameraPoseWithSightline();
      }
    }
    this.applyQualityAndMotionSettings();
  }

  public setTitleOrbitMode(active: boolean): void {
    if (this.disposed) {
      return;
    }
    const next = Boolean(active);
    if (this.titleOrbitActive === next) {
      return;
    }
    if (next) {
      this.titleOrbitActive = true;
      this.titleOrbitElapsedSec = 0;
      this.titleOrbitExitBlend = null;
      this.applyTitleOrbitCameraPose();
    } else {
      this.titleOrbitActive = false;
      if (!this.reducedMotion && this.camera && !this.disposed) {
        this.titleOrbitExitBlend = {
          elapsedSec: 0,
          durationSec: 0.45,
          fromPos: this.camera.position.clone(),
          fromTarget: this.camera.getTarget().clone(),
        };
      } else {
        this.titleOrbitExitBlend = null;
      }
      this.applyCameraPoseWithSightline();
    }
  }

  public setGhostPose(position: Vec3 | null): void {
    if (this.disposed) {
      return;
    }
    if (!position) {
      this.ghostVisible = false;
      if (this.ghostRig && !this.ghostRig.root.isDisposed()) {
        this.ghostRig.root.setEnabled(false);
      }
      return;
    }
    const rig = this.ensureGhostRig();
    if (!rig) {
      return;
    }
    rig.root.position.set(position[0], position[1], position[2]);
    if (!this.ghostVisible) {
      rig.root.setEnabled(true);
      this.ghostVisible = true;
    }
    if (!this.reducedMotion) {
      rig.sphereMat.alpha = 0.3 + 0.08 * Math.sin(this.vistaElapsedSec * 5.2);
      rig.ring.rotation.y = this.vistaElapsedSec * 2.4;
    } else {
      rig.sphereMat.alpha = 0.34;
      rig.ring.rotation.y = 0;
    }
  }

  public setBallSkin(skinId: string): void {
    const skin = resolveBallSkinPreset(skinId);
    this.ballSkinId = skin.id;
    if (this.ballVisualInstance && this.ballVisualInstance.ownedMaterials.length > 0) {
      applyBallSkinPreset(this.ballVisualInstance.ownedMaterials, skin);
    }
    this.effectsRig?.setBallSkin(skin.id);
  }

  public getAssetLoadSummary(): AssetLoadSummary {
    return (
      this.assetLibrary?.getLoadSummary() ?? {
        loadedIds: [],
        fallbackIds: [],
        missingCount: 0,
      }
    );
  }

  public getLevelEntityCounts(): LevelEntityCounts {
    if (!this.scene || this.disposed) {
      return { meshes: 0, bodies: 0 };
    }
    let meshes = this.playerVisualMeshes.filter((m) => !m.isDisposed()).length;
    let bodies = this.ballAggregate ? 1 : 0;

    for (const handle of this.levelEntityHandles) {
      meshes += handle.meshes.filter((m) => !m.isDisposed()).length;
      bodies += handle.aggregates.length;
    }
    for (const handle of this.assistGuardrailHandles) {
      meshes += handle.meshes.filter((m) => !m.isDisposed()).length;
      bodies += handle.aggregates.length;
    }
    return { meshes, bodies };
  }

  public getSpawnPosition(): Vec3 {
    return [...this.currentSpawn];
  }

  public getFallY(): number {
    return this.currentFallY;
  }

  public resetEntities(): void {
    this.lastEntityElapsedSec = 0;
    this.vistaElapsedSec = 0;
    this.goalWarpState = null;
    this.titleOrbitExitBlend = null;
    this.setGhostPose(null);
    this.resetDynamicSightlineState();
    this.restoreBallVisualAttachment();
    this.effectsRig?.clearLevelEffects();
    this.teleportBall(this.currentSpawn);
    if (this.ballMesh) {
      this.effectsRig?.attachBallEffects(this.currentSpawn);
    }
    for (const handle of this.levelEntityHandles) {
      handle.reset?.();
    }
    this.environment?.update(0, this.reducedMotion);
  }

  public teleportBall(position: Vec3): void {
    if (!this.ballMesh || !this.ballAggregate || !this.havokPlugin || this.disposed) {
      return;
    }

    const body = this.ballAggregate.body;
    body.setPrestepType(PhysicsPrestepType.TELEPORT);
    this.ballMesh.position.set(position[0], position[1], position[2]);
    this.ballMesh.rotationQuaternion = Quaternion.Identity();
    this.ballMesh.computeWorldMatrix(true);
    this.havokPlugin.setPhysicsBodyTransformation(body, this.ballMesh);
    body.setLinearVelocity(Vector3.Zero());
    body.setAngularVelocity(Vector3.Zero());
    body.setPrestepType(PhysicsPrestepType.DISABLED);

    this.ballSquashAmount = 0;
    this.resetDynamicSightlineState();
    if (this.ballSquashNode && !this.ballSquashNode.isDisposed()) {
      this.ballSquashNode.position.set(position[0], position[1], position[2]);
      this.ballSquashNode.rotationQuaternion = null;
      this.ballSquashNode.rotation.set(0, 0, 0);
      this.ballSquashNode.scaling.set(1, 1, 1);
    }
    if (this.ballSpinNode && !this.ballSpinNode.isDisposed()) {
      if (!this.ballSpinNode.rotationQuaternion) {
        this.ballSpinNode.rotationQuaternion = Quaternion.Identity();
      } else {
        this.ballSpinNode.rotationQuaternion.set(0, 0, 0, 1);
      }
    }

    this.effectsRig?.resetBallTrail(position);
  }

  public applyBallImpulse(impulse: Vec3): void {
    if (!this.ballMesh || !this.ballAggregate || this.disposed) {
      return;
    }

    const [jx, jy, jz] = impulse;
    if (Math.abs(jx) < 1e-6 && Math.abs(jy) < 1e-6 && Math.abs(jz) < 1e-6) {
      return;
    }

    const body = this.ballAggregate.body;
    this.impulseScratch.set(jx, jy, jz);
    body.applyImpulse(this.impulseScratch, this.ballMesh.position);

    if (jy > 2.5) {
      if (!this.reducedMotion) {
        this.ballSquashAmount = 0.13;
      }
      this.effectsRig?.spawnPulseRing(
        [
          this.ballMesh.position.x,
          this.ballMesh.position.y - SCALE_STANDARDS.ballPhysicsRadius + 0.04,
          this.ballMesh.position.z,
        ],
        ART_PALETTE.edge,
      );
    }

    if (Math.abs(jx) > 1e-6 || Math.abs(jz) > 1e-6) {
      const r = SCALE_STANDARDS.ballPhysicsRadius;
      const scale = SOLID_SPHERE_INERTIA_FACTOR * r;
      this.angularImpulseScratch.set(jz * scale, 0, -jx * scale);
      body.applyAngularImpulse(this.angularImpulseScratch);
    }
  }

  public stepPhysics(fixedStepSec: number): void {
    if (!this.scene || this.disposed) {
      return;
    }
    const physicsEngine = this.scene.getPhysicsEngine();
    if (!physicsEngine) {
      return;
    }

    this.scene.onBeforePhysicsObservable.notifyObservers(this.scene);
    physicsEngine._step(fixedStepSec);
    this.scene.onAfterPhysicsObservable.notifyObservers(this.scene);
  }

  public renderFrame(): void {
    if (!this.scene || this.disposed) {
      return;
    }
    if (this.goalWarpState?.active) {
      const dtSec = Math.min(0.05, Math.max(0.004, (this.engine?.getDeltaTime() ?? 16.67) / 1000));
      this.vistaElapsedSec += dtSec;
      this.environment?.update(this.vistaElapsedSec, this.reducedMotion);
      this.stepGoalWarpVisual(dtSec);
    } else if (this.titleOrbitActive) {
      const dtSec = Math.min(0.05, Math.max(0.004, (this.engine?.getDeltaTime() ?? 16.67) / 1000));
      this.vistaElapsedSec += dtSec;
      if (!this.reducedMotion) {
        this.titleOrbitElapsedSec += dtSec;
      }
      this.environment?.update(this.vistaElapsedSec, this.reducedMotion);
      this.syncBallVisualTransform();
      this.applyTitleOrbitCameraPose();
    } else {
      if (this.titleOrbitExitBlend) {
        const dtSec = Math.min(0.05, Math.max(0.004, (this.engine?.getDeltaTime() ?? 16.67) / 1000));
        this.titleOrbitExitBlend.elapsedSec += dtSec;
        if (this.titleOrbitExitBlend.elapsedSec >= this.titleOrbitExitBlend.durationSec) {
          this.titleOrbitExitBlend = null;
        }
        this.applyCameraPoseWithSightline();
      }
      this.syncBallVisualTransform();
    }
    this.scene.render();
  }

  public startLoop(onFrame: (rawDeltaMs: number) => void): void {
    if (!this.engine || this.disposed || this.activeRenderCallback) {
      return;
    }

    const engine = this.engine;
    const renderCallback = () => {
      if (this.disposed) {
        return;
      }
      onFrame(engine.getDeltaTime());
    };

    this.activeRenderCallback = renderCallback;
    this.releaseLoopTracker = trackActiveRenderLoop();
    engine.runRenderLoop(renderCallback);
  }

  public stopLoop(): void {
    if (this.engine && this.activeRenderCallback) {
      this.engine.stopRenderLoop(this.activeRenderCallback);
    }
    this.activeRenderCallback = null;
    this.releaseLoopTracker?.();
    this.releaseLoopTracker = null;
  }

  public resize(): void {
    if (this.engine && !this.disposed) {
      this.engine.resize();
    }
  }

  public getGroundContact(): GroundContact {
    if (!this.ballMesh || !this.ballAggregate || !this.havokPlugin || this.disposed) {
      return {
        grounded: false,
        normal: [0, 1, 0],
        distance: Number.POSITIVE_INFINITY,
      };
    }

    const pos = this.ballMesh.position;
    const ballRadius = SCALE_STANDARDS.ballPhysicsRadius;
    const rayLength = ballRadius + GROUND_RAY_MARGIN;

    let bestDistance = Number.POSITIVE_INFINITY;
    let bestNormal: Vec3 = [0, 1, 0];
    let bestSurfaceVelocity: Vec3 = [0, 0, 0];
    let hitFound = false;

    for (const [ox, oz] of GROUND_SAMPLE_OFFSETS) {
      this.rayFrom.set(pos.x + ox, pos.y, pos.z + oz);
      this.rayTo.set(pos.x + ox, pos.y - rayLength, pos.z + oz);
      this.rayResult.reset(this.rayFrom, this.rayTo);

      this.havokPlugin.raycast(this.rayFrom, this.rayTo, this.rayResult, {
        ignoreBody: this.ballAggregate.body,
        shouldHitTriggers: false,
      });

      if (
        this.rayResult.hasHit &&
        this.rayResult.hitNormalWorld.y >= GROUND_NORMAL_MIN_Y &&
        this.rayResult.hitDistance < bestDistance
      ) {
        hitFound = true;
        bestDistance = this.rayResult.hitDistance;
        bestNormal = [
          this.rayResult.hitNormalWorld.x,
          this.rayResult.hitNormalWorld.y,
          this.rayResult.hitNormalWorld.z,
        ];
        const hitBody = this.rayResult.body;
        const movingVel = hitBody ? this.movingPlatformVelocities.get(hitBody) : undefined;
        bestSurfaceVelocity = movingVel ? [movingVel[0], movingVel[1], movingVel[2]] : [0, 0, 0];
      }
    }

    return {
      grounded: hitFound,
      normal: bestNormal,
      distance: bestDistance,
      surfaceVelocity: bestSurfaceVelocity,
    };
  }

  public getBallTelemetry(): BallTelemetry {
    if (!this.ballMesh || !this.ballAggregate || !this.havokPlugin || this.disposed) {
      return {
        position: [0, 0, 0],
        linearVelocity: [0, 0, 0],
        grounded: false,
      };
    }

    const pos = this.ballMesh.position;
    this.ballAggregate.body.getLinearVelocityToRef(this.velocityScratch);
    const contact = this.getGroundContact();

    return {
      position: [
        Number(pos.x.toFixed(4)),
        Number(pos.y.toFixed(4)),
        Number(pos.z.toFixed(4)),
      ],
      linearVelocity: [
        Number(this.velocityScratch.x.toFixed(4)),
        Number(this.velocityScratch.y.toFixed(4)),
        Number(this.velocityScratch.z.toFixed(4)),
      ],
      grounded: contact.grounded,
    };
  }

  public castCameraRay(from: Vec3, to: Vec3): Vec3 | null {
    if (!this.havokPlugin || !this.ballAggregate || this.disposed) {
      return null;
    }

    this.cameraRayFrom.set(from[0], from[1], from[2]);
    this.cameraRayTo.set(to[0], to[1], to[2]);
    this.cameraRayResult.reset(this.cameraRayFrom, this.cameraRayTo);

    this.havokPlugin.raycast(this.cameraRayFrom, this.cameraRayTo, this.cameraRayResult, {
      ignoreBody: this.ballAggregate.body,
      shouldHitTriggers: false,
    });

    if (!this.cameraRayResult.hasHit) {
      return null;
    }

    const hit = this.cameraRayResult.hitPointWorld;
    return [hit.x, hit.y, hit.z];
  }

  public setCameraPose(pose: CameraPose): void {
    if (!this.camera || this.disposed) {
      return;
    }
    this.baseCameraPos.set(pose.position[0], pose.position[1], pose.position[2]);
    this.baseCameraTarget.set(pose.target[0], pose.target[1], pose.target[2]);
    this.hasBaseCameraPose = true;
    this.applyCameraPoseWithSightline();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.releaseRuntimeResources();
  }

  private releaseRuntimeResources(): void {
    this.stopLoop();
    this.clearSceneListeners();
    this.clearLevelEntities();

    if (this.effectsRig) {
      this.effectsRig.dispose();
      this.effectsRig = null;
    }
    if (this.assetLibrary) {
      this.assetLibrary.dispose();
      this.assetLibrary = null;
    }
    if (this.environment) {
      this.environment.dispose();
      this.environment = null;
    }

    if (this.scene) {
      this.scene.dispose();
      this.scene = null;
    }
    this.camera = null;
    this.havokPlugin = null;

    if (this.engine) {
      this.engine.dispose();
      this.engine = null;
    }

    this.releaseEngineTracker?.();
    this.releaseEngineTracker = null;
  }

  private setupCamera(scene: Scene): void {
    const camera = new FreeCamera(
      'sr-follow-camera',
      new Vector3(
        DEFAULT_SPAWN[0],
        DEFAULT_SPAWN[1] + DEFAULT_CAMERA_FOLLOW_CONFIG.height,
        DEFAULT_SPAWN[2] - DEFAULT_CAMERA_FOLLOW_CONFIG.distance,
      ),
      scene,
    );
    camera.fov = CAMERA_DEFAULTS.fovRadians;
    camera.minZ = 0.2;
    camera.maxZ = CAMERA_FAR_CLIP;
    camera.setTarget(
      new Vector3(
        DEFAULT_SPAWN[0],
        DEFAULT_SPAWN[1] + DEFAULT_CAMERA_FOLLOW_CONFIG.targetHeightOffset,
        DEFAULT_SPAWN[2],
      ),
    );
    this.camera = camera;
  }

  private resetDynamicSightlineState(): void {
    this.dashFovKickAmount = 0;
    this.currentCameraFov = CAMERA_DEFAULTS.fovRadians;
    this.smoothedCameraPullbackZ = 0;
    this.smoothedCameraTargetLiftY = 0;
    this.smoothedCameraTargetLeadZ = 0;
    if (this.camera && !this.disposed) {
      this.camera.fov = CAMERA_DEFAULTS.fovRadians;
    }
  }

  private applyCameraPoseWithSightline(): void {
    if (!this.camera || this.disposed || !this.hasBaseCameraPose || this.titleOrbitActive) {
      return;
    }
    const baseForwardDist = this.baseCameraTarget.z - this.baseCameraPos.z;
    const unobstructed = baseForwardDist >= 4.2;
    const pullbackZ = unobstructed ? this.smoothedCameraPullbackZ : 0;
    const pullbackLiftY = unobstructed ? pullbackZ * 0.16 : 0;

    const desiredPosX = this.baseCameraPos.x;
    const desiredPosY = this.baseCameraPos.y + pullbackLiftY;
    const desiredPosZ = this.baseCameraPos.z - pullbackZ;
    const desiredTargetX = this.baseCameraTarget.x;
    const desiredTargetY = this.baseCameraTarget.y + this.smoothedCameraTargetLiftY;
    const desiredTargetZ = this.baseCameraTarget.z + this.smoothedCameraTargetLeadZ;

    if (this.titleOrbitExitBlend && !this.reducedMotion) {
      const u = Math.min(1, this.titleOrbitExitBlend.elapsedSec / this.titleOrbitExitBlend.durationSec);
      const ease = u * u * (3 - 2 * u);
      const { fromPos, fromTarget } = this.titleOrbitExitBlend;
      this.camera.position.set(
        fromPos.x + (desiredPosX - fromPos.x) * ease,
        fromPos.y + (desiredPosY - fromPos.y) * ease,
        fromPos.z + (desiredPosZ - fromPos.z) * ease,
      );
      this.cameraTargetScratch.set(
        fromTarget.x + (desiredTargetX - fromTarget.x) * ease,
        fromTarget.y + (desiredTargetY - fromTarget.y) * ease,
        fromTarget.z + (desiredTargetZ - fromTarget.z) * ease,
      );
      this.camera.setTarget(this.cameraTargetScratch);
      return;
    }

    this.camera.position.set(desiredPosX, desiredPosY, desiredPosZ);
    this.cameraTargetScratch.set(desiredTargetX, desiredTargetY, desiredTargetZ);
    this.camera.setTarget(this.cameraTargetScratch);
  }

  private applyTitleOrbitCameraPose(): void {
    if (!this.camera || this.disposed) {
      return;
    }
    const pose = computeTitleOrbitCameraPose(
      this.currentSpawn,
      this.titleOrbitElapsedSec,
      this.reducedMotion,
    );
    this.camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    this.cameraTargetScratch.set(pose.target[0], pose.target[1], pose.target[2]);
    this.camera.setTarget(this.cameraTargetScratch);
  }

  private ensureGhostRig() {
    if (this.ghostRig && !this.ghostRig.root.isDisposed()) {
      return this.ghostRig;
    }
    if (!this.scene || this.disposed) {
      return null;
    }
    const root = new TransformNode('sr-pb-ghost-root', this.scene);
    const sphere = CreateSphere(
      'sr-pb-ghost-sphere',
      {
        diameter: SCALE_STANDARDS.ballPhysicsRadius * 1.92,
        segments: 18,
      },
      this.scene,
    );
    sphere.parent = root;
    sphere.isPickable = false;
    sphere.checkCollisions = false;

    const sphereMat = new StandardMaterial('sr-pb-ghost-sphere-mat', this.scene);
    sphereMat.disableLighting = true;
    sphereMat.emissiveColor = Color3.FromHexString(ART_PALETTE.edge);
    sphereMat.diffuseColor = Color3.FromHexString(ART_PALETTE.accent);
    sphereMat.alpha = 0.34;
    sphereMat.backFaceCulling = true;
    sphere.material = sphereMat;

    const ring = CreateTorus(
      'sr-pb-ghost-ring',
      {
        diameter: SCALE_STANDARDS.ballPhysicsRadius * 2.55,
        thickness: 0.055,
        tessellation: 28,
      },
      this.scene,
    );
    ring.parent = root;
    ring.isPickable = false;
    ring.checkCollisions = false;
    ring.rotation.x = 0.28;

    const ringMat = new StandardMaterial('sr-pb-ghost-ring-mat', this.scene);
    ringMat.disableLighting = true;
    ringMat.emissiveColor = Color3.FromHexString(ART_PALETTE.accent);
    ringMat.alpha = 0.62;
    ringMat.alphaMode = Constants.ALPHA_ADD;
    ring.material = ringMat;

    this.ghostRig = { root, sphere, ring, sphereMat, ringMat };
    return this.ghostRig;
  }

  private disposeGhostRig(): void {
    if (!this.ghostRig) {
      return;
    }
    const { ring, sphere, root, ringMat, sphereMat } = this.ghostRig;
    if (!ring.isDisposed()) {
      ring.dispose(false, false);
    }
    if (!sphere.isDisposed()) {
      sphere.dispose(false, false);
    }
    if (!root.isDisposed()) {
      root.dispose(false, false);
    }
    ringMat.dispose(false, false);
    sphereMat.dispose(false, false);
    this.ghostRig = null;
    this.ghostVisible = false;
  }

  private buildPlayerBall(scene: Scene, spawn: Vec3): void {
    if (!this.assetLibrary) {
      return;
    }

    const ballDiameter = SCALE_STANDARDS.ballPhysicsRadius * 2;
    // 独立不可见球体碰撞代理（严格对齐物理半径 0.45m）
    const ballCollider = CreateSphere(
      'sr-player-ball',
      { diameter: ballDiameter, segments: 8 },
      scene,
    );
    ballCollider.position.set(spawn[0], spawn[1], spawn[2]);
    ballCollider.rotationQuaternion = Quaternion.Identity();
    ballCollider.isVisible = false;
    ballCollider.isPickable = false;

    // 世界空间未旋转形变节点（保证着陆/起跳压扁与拉伸始终沿世界竖直 Y 轴，不随球体滚动倾斜）
    const ballSquashNode = new TransformNode('sr-player-ball-squash', scene);
    ballSquashNode.position.set(spawn[0], spawn[1], spawn[2]);
    ballSquashNode.rotationQuaternion = null;
    ballSquashNode.rotation.set(0, 0, 0);
    ballSquashNode.scaling.set(1, 1, 1);

    // 独立自旋子节点（每帧复制物理碰撞体 rotationQuaternion，承载球体滚动旋转）
    const ballSpinNode = new TransformNode('sr-player-ball-spin', scene);
    ballSpinNode.parent = ballSquashNode;
    ballSpinNode.position.set(0, 0, 0);
    ballSpinNode.rotationQuaternion = Quaternion.Identity();
    ballSpinNode.scaling.set(1, 1, 1);

    // 挂载统一确认版核心小球 GLB（光滑透明外壳 + 蜂窝结构 + 抛光金属装甲带 + 四芒星核心，克隆材质以支持实时 6 款皮肤切换）
    const visual = this.assetLibrary.instantiate(CORE_ASSET_IDS.ballCore, 'player_ball', {
      cloneMaterials: true,
      doNotInstantiate: true,
    });
    if (this.ballSkinId !== DEFAULT_BALL_SKIN_ID) {
      applyBallSkinPreset(visual.ownedMaterials, resolveBallSkinPreset(this.ballSkinId));
    }
    visual.root.parent = ballSpinNode;
    visual.root.position.set(0, 0, 0);
    visual.root.rotationQuaternion = null;
    // 旋转使侧面四芒星核与蜂窝波浪窗口在初始第三人称视角下层次分明
    visual.root.rotation.set(0, Math.PI * 0.25, 0);
    visual.root.scaling.set(1, 1, 1);

    const ballAggregate = new PhysicsAggregate(
      ballCollider,
      PhysicsShapeType.SPHERE,
      {
        mass: DEFAULT_PLAYER_PHYSICS_CONFIG.mass,
        radius: SCALE_STANDARDS.ballPhysicsRadius,
        friction: 0.65,
        restitution: 0.06,
      },
      scene,
    );
    ballAggregate.body.disablePreStep = true;
    ballAggregate.body.setLinearDamping(0.04);
    ballAggregate.body.setAngularDamping(0.35);

    this.ballMesh = ballCollider;
    this.ballSquashNode = ballSquashNode;
    this.ballSpinNode = ballSpinNode;
    this.ballVisualInstance = visual;
    this.ballAggregate = ballAggregate;
    this.ballSquashAmount = 0;
    this.playerVisualMeshes = [...visual.meshes];

    this.effectsRig?.setBallSkin(this.ballSkinId);
    this.effectsRig?.attachBallEffects(spawn);
  }

  private castGroundShadowRay(pos: Vector3): {
    surfaceY: number | null;
    grounded: boolean;
    surfaceNormal: Vec3 | null;
  } {
    if (!this.havokPlugin || !this.ballAggregate || this.disposed) {
      return { surfaceY: null, grounded: false, surfaceNormal: null };
    }
    this.shadowRayFrom.set(pos.x, pos.y, pos.z);
    this.shadowRayTo.set(pos.x, pos.y - 12.0, pos.z);
    this.shadowRayResult.reset(this.shadowRayFrom, this.shadowRayTo);
    this.havokPlugin.raycast(this.shadowRayFrom, this.shadowRayTo, this.shadowRayResult, {
      ignoreBody: this.ballAggregate.body,
      shouldHitTriggers: false,
    });
    if (!this.shadowRayResult.hasHit || this.shadowRayResult.hitNormalWorld.y < GROUND_NORMAL_MIN_Y) {
      return { surfaceY: null, grounded: false, surfaceNormal: null };
    }
    const dist = this.shadowRayResult.hitDistance;
    const normal = this.shadowRayResult.hitNormalWorld;
    return {
      surfaceY: this.shadowRayResult.hitPointWorld.y,
      grounded: dist <= SCALE_STANDARDS.ballPhysicsRadius + GROUND_RAY_MARGIN,
      surfaceNormal: [normal.x, normal.y, normal.z],
    };
  }

  private syncBallVisualTransform(): void {
    if (
      this.goalWarpState?.active ||
      !this.ballMesh ||
      this.ballMesh.isDisposed() ||
      !this.ballSquashNode ||
      this.ballSquashNode.isDisposed() ||
      !this.ballSpinNode ||
      this.ballSpinNode.isDisposed()
    ) {
      return;
    }
    this.ballSquashNode.position.copyFrom(this.ballMesh.position);
    if (this.ballMesh.rotationQuaternion) {
      if (!this.ballSpinNode.rotationQuaternion) {
        this.ballSpinNode.rotationQuaternion = this.ballMesh.rotationQuaternion.clone();
      } else {
        this.ballSpinNode.rotationQuaternion.copyFrom(this.ballMesh.rotationQuaternion);
      }
    } else if (!this.ballSpinNode.rotationQuaternion) {
      this.ballSpinNode.rotationQuaternion = Quaternion.Identity();
    } else {
      this.ballSpinNode.rotationQuaternion.set(0, 0, 0, 1);
    }
  }

  private stepBallSquashVisual(dtSec: number): void {
    if (!this.ballSquashNode || this.ballSquashNode.isDisposed()) {
      return;
    }
    if (this.reducedMotion || Math.abs(this.ballSquashAmount) < 0.002) {
      this.ballSquashAmount = 0;
      this.ballSquashNode.scaling.set(1, 1, 1);
      return;
    }
    const decay = Math.exp(-14 * dtSec);
    this.ballSquashAmount *= decay;
    const sy = 1 + this.ballSquashAmount;
    const sxz = 1 - this.ballSquashAmount * 0.5;
    this.ballSquashNode.scaling.set(sxz, sy, sxz);
  }

  private restoreBallVisualAttachment(): void {
    this.ballSquashAmount = 0;
    if (this.ballSquashNode && !this.ballSquashNode.isDisposed()) {
      this.ballSquashNode.parent = null;
      if (this.ballMesh && !this.ballMesh.isDisposed()) {
        this.ballSquashNode.position.copyFrom(this.ballMesh.position);
      }
      this.ballSquashNode.rotationQuaternion = null;
      this.ballSquashNode.rotation.set(0, 0, 0);
      this.ballSquashNode.scaling.set(1, 1, 1);
    }
    if (this.ballSpinNode && !this.ballSpinNode.isDisposed()) {
      if (this.ballSquashNode && !this.ballSquashNode.isDisposed()) {
        this.ballSpinNode.parent = this.ballSquashNode;
      }
      this.ballSpinNode.position.set(0, 0, 0);
      if (this.ballMesh && !this.ballMesh.isDisposed() && this.ballMesh.rotationQuaternion) {
        if (!this.ballSpinNode.rotationQuaternion) {
          this.ballSpinNode.rotationQuaternion = this.ballMesh.rotationQuaternion.clone();
        } else {
          this.ballSpinNode.rotationQuaternion.copyFrom(this.ballMesh.rotationQuaternion);
        }
      } else {
        this.ballSpinNode.rotationQuaternion = Quaternion.Identity();
      }
      this.ballSpinNode.scaling.set(1, 1, 1);
    }
    if (!this.ballVisualInstance || this.ballVisualInstance.root.isDisposed()) {
      return;
    }
    const root = this.ballVisualInstance.root;
    if (this.ballSpinNode && !this.ballSpinNode.isDisposed()) {
      root.parent = this.ballSpinNode;
    } else if (this.ballMesh && !this.ballMesh.isDisposed()) {
      root.parent = this.ballMesh;
    }
    root.position.set(0, 0, 0);
    root.rotationQuaternion = null;
    root.rotation.set(0, Math.PI * 0.25, 0);
    root.scaling.set(1, 1, 1);
    root.setEnabled(true);
  }

  private stepGoalWarpVisual(dtSec: number): void {
    const state = this.goalWarpState;
    if (!state || !state.active) {
      return;
    }
    state.elapsedSec += dtSec;

    const suctionDuration = this.reducedMotion ? 0.18 : 0.42;
    const u = Math.min(1, state.elapsedSec / suctionDuration);
    const ease = u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2;

    // 吸入期间星门旋涡超频加速旋转，跃迁爆裂后保持顺滑自转
    const portalSpeedMult = u < 1 ? (this.reducedMotion ? 1.5 : 3.4) : 1.35;
    this.lastEntityElapsedSec += dtSec * portalSpeedMult;
    this.goalPortalHandle?.update?.(this.lastEntityElapsedSec, this.reducedMotion);

    // 球体螺旋吸入星门涡心并伴随超空间拉伸坍缩
    if (this.ballVisualInstance && !this.ballVisualInstance.root.isDisposed() && !state.burstFired) {
      const root = this.ballVisualInstance.root;
      const basePos = Vector3.Lerp(state.startPos, state.targetPos, ease);
      const swirlR = this.reducedMotion ? 0 : (1 - ease) * Math.sin(u * Math.PI) * 0.34;
      const swirlAng = u * Math.PI * 3.0;
      const wx = basePos.x + Math.cos(swirlAng) * swirlR;
      const wy =
        basePos.y +
        Math.sin(swirlAng) * swirlR * 0.7 +
        (this.reducedMotion ? 0 : Math.sin(u * Math.PI) * 0.22);
      const wz = basePos.z;
      root.position.set(wx, wy, wz);
      root.rotation.y += dtSec * (this.reducedMotion ? 2 : 9 + u * 20);
      root.rotation.z += dtSec * (this.reducedMotion ? 0 : 6 + u * 16);

      if (this.reducedMotion) {
        const s = Math.max(0.05, 1 - ease * 0.95);
        root.scaling.set(s, s, s);
      } else if (u < 0.55) {
        const t1 = u / 0.55;
        const sxy = 1 - t1 * 0.22;
        const sz = 1 + t1 * 0.46;
        root.scaling.set(sxy, sxy, sz);
      } else {
        const t2 = (u - 0.55) / 0.45;
        const s = Math.max(0.04, 1 - t2 * t2);
        root.scaling.set(0.78 * s, 0.78 * s, 1.46 * s);
      }

      this.effectsRig?.syncBallPosition([wx, wy, wz], 7.0 * (1 - u * 0.4), dtSec);
    }

    // 球体彻底没入虫洞核心瞬间引爆三层星门冲击波与星尘庆祝礼花
    if (u >= 0.92 && !state.burstFired) {
      state.burstFired = true;
      if (this.ballVisualInstance && !this.ballVisualInstance.root.isDisposed()) {
        this.ballVisualInstance.root.setEnabled(false);
      }
      this.effectsRig?.spawnGoalCelebration([
        state.targetPos.x,
        state.targetPos.y,
        state.targetPos.z,
      ]);
    }

    // 相机柔顺轻推进并居中对焦星门，让玩家完整欣赏球体跃入与星爆瞬间
    if (this.camera && !this.reducedMotion && state.elapsedSec < 1.2) {
      const camGoalX = state.targetPos.x;
      const camGoalY = state.targetPos.y + 1.25;
      const camGoalZ = state.targetPos.z - 5.8;
      const camLerp = Math.min(1, dtSec * 3.4);
      this.camera.position.x += (camGoalX - this.camera.position.x) * camLerp;
      this.camera.position.y += (camGoalY - this.camera.position.y) * camLerp;
      this.camera.position.z += (camGoalZ - this.camera.position.z) * camLerp;
      state.camTarget.x += (state.targetPos.x - state.camTarget.x) * camLerp;
      state.camTarget.y += (state.targetPos.y - state.camTarget.y) * camLerp;
      state.camTarget.z += (state.targetPos.z - state.camTarget.z) * camLerp;
      this.camera.setTarget(state.camTarget);
    }

    this.effectsRig?.update(dtSec);
  }

  private applyQualityAndMotionSettings(): void {
    const profile = QUALITY_PROFILES[this.qualityPreset];
    if (this.engine && !this.disposed) {
      const dpr =
        typeof window !== 'undefined'
          ? Math.min(window.devicePixelRatio || 1, profile.maxDpr, this.maxDevicePixelRatio)
          : 1;
      this.engine.setHardwareScalingLevel(1 / dpr);
    }
    if (this.environment) {
      this.environment.setReducedMotion(this.reducedMotion);
      this.environment.glowLayer.intensity = !profile.glowEnabled
        ? 0
        : this.reducedMotion
          ? Math.min(0.25, profile.glowIntensity)
          : profile.glowIntensity;
      this.environment.glowLayer.blurKernelSize = profile.glowBlurKernel;
      this.environment.update(this.vistaElapsedSec, this.reducedMotion);
    }
    this.effectsRig?.setQualityPreset(this.qualityPreset);
    this.effectsRig?.setReducedMotion(this.reducedMotion);
  }

  private syncAssistGuardrails(): void {
    this.disposeAssistGuardrails();
    for (const collapsing of this.collapsingHandles.values()) {
      collapsing.setAssistGuardrails(this.guardrailAssistEnabled);
    }

    if (
      !this.guardrailAssistEnabled ||
      !this.scene ||
      !this.havokPlugin ||
      !this.assetLibrary ||
      !this.levelSharedMaterials ||
      this.disposed
    ) {
      return;
    }

    const entityContext: BabylonEntityContext = {
      scene: this.scene,
      havokPlugin: this.havokPlugin,
      assets: this.assetLibrary,
      materials: this.levelSharedMaterials,
      movingPlatformVelocities: this.movingPlatformVelocities,
    };

    for (const platformCfg of this.currentLevelPlatforms) {
      if (platformCfg.type !== 'box' && platformCfg.type !== 'ramp') {
        continue;
      }
      const handle = createAssistGuardrailEntity(platformCfg, entityContext);
      if (handle) {
        this.assistGuardrailHandles.push(handle);
      }
    }
  }

  private disposeAssistGuardrails(): void {
    for (const handle of this.assistGuardrailHandles) {
      handle.dispose();
    }
    this.assistGuardrailHandles = [];
  }

  private clearLevelEntities(): void {
    this.goalWarpState = null;
    this.goalPortalHandle = null;
    this.ballSquashAmount = 0;
    this.hasBaseCameraPose = false;
    this.titleOrbitExitBlend = null;
    this.disposeGhostRig();
    this.disposeAssistGuardrails();
    this.effectsRig?.clearLevelEffects();

    if (this.ballAggregate) {
      this.ballAggregate.dispose();
      this.ballAggregate = null;
    }
    if (this.ballVisualInstance) {
      this.ballVisualInstance.dispose();
      this.ballVisualInstance = null;
    }
    if (this.ballSpinNode && !this.ballSpinNode.isDisposed()) {
      this.ballSpinNode.dispose(false, false);
    }
    this.ballSpinNode = null;
    if (this.ballSquashNode && !this.ballSquashNode.isDisposed()) {
      this.ballSquashNode.dispose(false, false);
    }
    this.ballSquashNode = null;
    if (this.ballMesh && !this.ballMesh.isDisposed()) {
      this.ballMesh.dispose(false, false);
    }
    this.ballMesh = null;
    this.playerVisualMeshes = [];

    for (const handle of this.levelEntityHandles) {
      handle.dispose();
    }
    this.levelEntityHandles = [];
    this.currentLevelPlatforms = [];
    this.coinHandles.clear();
    this.powerupHandles.clear();
    this.checkpointHandles.clear();
    this.collapsingHandles.clear();
    this.bumperHandles.clear();
    this.padHandles.clear();
    this.movingPlatformVelocities.clear();

    if (this.levelSharedMaterials) {
      for (const mat of this.levelSharedMaterials.all) {
        mat.dispose(false, true);
      }
      this.levelSharedMaterials = null;
    }
  }

  private registerContextListeners(): void {
    const releaseTracker = trackActiveSceneListener();
    const handleContextLost = (event: Event) => {
      event.preventDefault();
    };
    this.canvas.addEventListener('webglcontextlost', handleContextLost);
    this.sceneCleanups.push(() => {
      this.canvas.removeEventListener('webglcontextlost', handleContextLost);
      releaseTracker();
    });
  }

  private clearSceneListeners(): void {
    for (const cleanup of this.sceneCleanups) {
      cleanup();
    }
    this.sceneCleanups = [];
  }
}
