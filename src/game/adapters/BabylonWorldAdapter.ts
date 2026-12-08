import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMetallicRoughnessMaterial } from '@babylonjs/core/Materials/PBR/pbrMetallicRoughnessMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PhysicsRaycastResult } from '@babylonjs/core/Physics/physicsRaycastResult';
import {
  PhysicsPrestepType,
  PhysicsShapeType,
} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { Scene } from '@babylonjs/core/scene';
import {
  ART_PALETTE,
  CAMERA_DEFAULTS,
  DEFAULT_PLAYER_PHYSICS_CONFIG,
  SCALE_STANDARDS,
  type BallTelemetry,
  type CameraPose,
  type GroundContact,
  type Vec3,
  type WorldAdapter,
  type WorldAdapterOptions,
} from '@/game/contracts';
import {
  trackActiveEngine,
  trackActiveRenderLoop,
  trackActiveSceneListener,
} from '@/game/core/runtimeRegistry';
import { loadHavokRuntime } from './havokLoader';

const GRAVITY_Y = -DEFAULT_PLAYER_PHYSICS_CONFIG.gravity;
const BALL_SPAWN_POSITION: Vec3 = [0, 2.0, -4];
const DEFAULT_FALL_Y = DEFAULT_PLAYER_PHYSICS_CONFIG.fallY;
const PLATFORM_WIDTH = SCALE_STANDARDS.trackWidth;
const PLATFORM_HEIGHT = 0.5;
const GROUND_RAY_MARGIN = 0.08;
const GROUND_NORMAL_MIN_Y = 0.55;
const SOLID_SPHERE_INERTIA_FACTOR = 0.4; // I = 2/5 * m * R^2

const GROUND_SAMPLE_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.18, 0],
  [-0.18, 0],
  [0, 0.18],
  [0, -0.18],
];

/**
 * Babylon.js 9 + Havok Physics V2 世界适配器（P2 操控、物理、防穿模相机与演示轨道）：
 * - 显式关闭 scene.physicsEnabled，由 GameClock 唯一固定 60Hz 驱动步进
 * - 通过质心线性冲量 + 无滑移滚动角冲量控制动态球体，绝不每帧直接写位置
 * - 多点向下物理射线 + 法线判定地面接触，保证轨道边缘稳定起跳与落地
 */
export class BabylonWorldAdapter implements WorldAdapter {
  private readonly canvas: HTMLCanvasElement;
  private readonly loadPhysicsRuntime: () => Promise<unknown>;
  private readonly maxDevicePixelRatio: number;

  private engine: Engine | null = null;
  private scene: Scene | null = null;
  private camera: FreeCamera | null = null;
  private havokPlugin: HavokPlugin | null = null;

  private ballMesh: Mesh | null = null;
  private ballAggregate: PhysicsAggregate | null = null;
  private levelAggregates: PhysicsAggregate[] = [];
  private levelMeshes: Mesh[] = [];
  private levelMaterials: Material[] = [];

  private releaseEngineTracker: (() => void) | null = null;
  private releaseLoopTracker: (() => void) | null = null;
  private sceneCleanups: Array<() => void> = [];

  private readonly rayFrom = new Vector3();
  private readonly rayTo = new Vector3();
  private readonly rayResult = new PhysicsRaycastResult();
  private readonly cameraRayFrom = new Vector3();
  private readonly cameraRayTo = new Vector3();
  private readonly cameraRayResult = new PhysicsRaycastResult();
  private readonly velocityScratch = new Vector3();
  private readonly impulseScratch = new Vector3();
  private readonly angularImpulseScratch = new Vector3();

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
      // 禁用 Scene.render() 自动步进物理，由 GameClock 唯一固定 60Hz 步进
      scene.physicsEnabled = false;

      const havokPlugin = new HavokPlugin(false, havokInstance);
      if (!havokPlugin.isSupported()) {
        throw new Error('Havok 物理插件未就绪，请重试初始化。');
      }

      const enabled = scene.enablePhysics(new Vector3(0, GRAVITY_Y, 0), havokPlugin);
      if (!enabled) {
        throw new Error('Babylon Scene 启用 Physics V2 失败。');
      }

      const physicsEngine = scene.getPhysicsEngine();
      if (!physicsEngine) {
        throw new Error('无法获取 PhysicsEngine V2 实例。');
      }
      physicsEngine.setTimeStep(1 / 60);
      this.havokPlugin = havokPlugin;

      this.setupCameraAndLights(scene);
      this.registerContextListeners();
    } catch (error) {
      this.releaseRuntimeResources();
      throw error;
    }
  }

  public async loadLevel(_levelId: string): Promise<void> {
    if (!this.scene || this.disposed) {
      return;
    }
    this.clearLevelEntities();
    this.buildSandboxEntities(this.scene);
  }

  public getSpawnPosition(): Vec3 {
    return [...BALL_SPAWN_POSITION];
  }

  public getFallY(): number {
    return DEFAULT_FALL_Y;
  }

  public resetEntities(): void {
    this.teleportBall(BALL_SPAWN_POSITION);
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

    // 在 Babylon 左手系中为水平冲量匹配纯滚动角冲量（减少接触面打滑损耗并保持真实滚转视觉）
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
      }
    }

    return {
      grounded: hitFound,
      normal: bestNormal,
      distance: bestDistance,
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
    this.camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    this.camera.setTarget(new Vector3(pose.target[0], pose.target[1], pose.target[2]));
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

  private setupCameraAndLights(scene: Scene): void {
    const camera = new FreeCamera(
      'p2-follow-camera',
      new Vector3(
        BALL_SPAWN_POSITION[0],
        BALL_SPAWN_POSITION[1] + CAMERA_DEFAULTS.height,
        BALL_SPAWN_POSITION[2] - CAMERA_DEFAULTS.distance,
      ),
      scene,
    );
    camera.fov = CAMERA_DEFAULTS.fovRadians;
    camera.minZ = 0.2;
    camera.maxZ = 240;
    camera.setTarget(new Vector3(BALL_SPAWN_POSITION[0], BALL_SPAWN_POSITION[1], BALL_SPAWN_POSITION[2]));
    this.camera = camera;

    const hemiLight = new HemisphericLight('p2-hemi-light', new Vector3(0.2, 1, -0.3), scene);
    hemiLight.intensity = 0.85;
    hemiLight.diffuse = Color3.FromHexString('#BFD9FF');
    hemiLight.groundColor = Color3.FromHexString('#1B1638');

    const keyLight = new DirectionalLight('p2-key-light', new Vector3(-0.45, -1, 0.55), scene);
    keyLight.position = new Vector3(6, 14, -8);
    keyLight.intensity = 1.4;
    keyLight.diffuse = Color3.FromHexString('#E6F7FF');
  }

  private buildSandboxEntities(scene: Scene): void {
    const deckMaterial = new PBRMetallicRoughnessMaterial('p2-track-deck-mat', scene);
    deckMaterial.baseColor = Color3.FromHexString(ART_PALETTE.track);
    deckMaterial.metallic = 0.2;
    deckMaterial.roughness = 0.74;

    const edgeMaterial = new PBRMetallicRoughnessMaterial('p2-track-edge-mat', scene);
    edgeMaterial.baseColor = Color3.FromHexString(ART_PALETTE.edge);
    edgeMaterial.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(0.65);
    edgeMaterial.metallic = 0.4;
    edgeMaterial.roughness = 0.45;

    const accentMaterial = new PBRMetallicRoughnessMaterial('p2-track-accent-mat', scene);
    accentMaterial.baseColor = Color3.FromHexString(ART_PALETTE.accent);
    accentMaterial.emissiveColor = Color3.FromHexString(ART_PALETTE.accent).scale(0.7);
    accentMaterial.metallic = 0.4;
    accentMaterial.roughness = 0.45;

    // 起始助跑平台 (z: -6 -> +10) 与跳跃落点平台 (z: +13.2 -> +29.2)，中间留出 3.2m 标准跳距断口
    const segments = [
      { id: 'start-runway', centerZ: 2, length: 16 },
      { id: 'landing-runway', centerZ: 21.2, length: 16 },
    ];

    for (const segment of segments) {
      const platform = CreateBox(
        `p2-platform-${segment.id}`,
        {
          width: PLATFORM_WIDTH,
          height: PLATFORM_HEIGHT,
          depth: segment.length,
        },
        scene,
      );
      platform.position.set(0, -PLATFORM_HEIGHT / 2, segment.centerZ);
      platform.material = deckMaterial;

      for (const side of [-1, 1] as const) {
        const rail = CreateBox(
          `p2-rail-${segment.id}-${side > 0 ? 'r' : 'l'}`,
          {
            width: 0.14,
            height: 0.12,
            depth: segment.length,
          },
          scene,
        );
        rail.position.set(side * (PLATFORM_WIDTH / 2 - 0.07), 0.22, 0);
        rail.material = edgeMaterial;
        rail.parent = platform;
        this.levelMeshes.push(rail);
      }

      // 断口端面紫罗兰视觉引导条，辅助玩家精准判读起跳点与落点边界
      for (const endDir of [-1, 1] as const) {
        const lip = CreateBox(
          `p2-lip-${segment.id}-${endDir > 0 ? 'front' : 'back'}`,
          {
            width: PLATFORM_WIDTH - 0.3,
            height: 0.06,
            depth: 0.22,
          },
          scene,
        );
        lip.position.set(0, 0.23, endDir * (segment.length / 2 - 0.14));
        lip.material = accentMaterial;
        lip.parent = platform;
        this.levelMeshes.push(lip);
      }

      const aggregate = new PhysicsAggregate(
        platform,
        PhysicsShapeType.BOX,
        {
          mass: 0,
          friction: 0.72,
          restitution: 0.05,
        },
        scene,
      );
      this.levelAggregates.push(aggregate);
      this.levelMeshes.push(platform);
    }

    // 能量球（直径 0.9m 对齐物理半径 0.45m，克制弹性确保落地稳定）
    const ballDiameter = SCALE_STANDARDS.ballPhysicsRadius * 2;
    const ballMaterial = new PBRMetallicRoughnessMaterial('p2-ball-core-mat', scene);
    ballMaterial.baseColor = Color3.FromHexString('#3A4F78');
    ballMaterial.metallic = 0.82;
    ballMaterial.roughness = 0.42;
    ballMaterial.emissiveColor = Color3.FromHexString(ART_PALETTE.accent).scale(0.18);

    const ball = CreateSphere(
      'p2-player-ball',
      {
        diameter: ballDiameter,
        segments: 20,
      },
      scene,
    );
    ball.position.set(BALL_SPAWN_POSITION[0], BALL_SPAWN_POSITION[1], BALL_SPAWN_POSITION[2]);
    ball.rotationQuaternion = Quaternion.Identity();
    ball.material = ballMaterial;

    const ringMaterial = new PBRMetallicRoughnessMaterial('p2-ball-ring-mat', scene);
    ringMaterial.baseColor = Color3.FromHexString(ART_PALETTE.edge);
    ringMaterial.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(0.85);
    ringMaterial.metallic = 0.5;
    ringMaterial.roughness = 0.38;

    const ring = CreateTorus(
      'p2-player-ball-ring',
      {
        diameter: ballDiameter * 1.02,
        thickness: 0.055,
        tessellation: 24,
      },
      scene,
    );
    ring.material = ringMaterial;
    ring.parent = ball;

    const ballAggregate = new PhysicsAggregate(
      ball,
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

    this.ballMesh = ball;
    this.ballAggregate = ballAggregate;
    this.levelAggregates.push(ballAggregate);
    this.levelMeshes.push(ball, ring);
    this.levelMaterials.push(deckMaterial, edgeMaterial, accentMaterial, ballMaterial, ringMaterial);
  }

  private clearLevelEntities(): void {
    for (const aggregate of this.levelAggregates) {
      aggregate.dispose();
    }
    this.levelAggregates = [];

    for (const mesh of this.levelMeshes) {
      if (!mesh.isDisposed()) {
        mesh.dispose(false, false);
      }
    }
    this.levelMeshes = [];

    for (const material of this.levelMaterials) {
      material.dispose(false, true);
    }
    this.levelMaterials = [];
    this.ballMesh = null;
    this.ballAggregate = null;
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
