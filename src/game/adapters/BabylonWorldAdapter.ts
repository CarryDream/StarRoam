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
  SCALE_STANDARDS,
  type BallTelemetry,
  type WorldAdapter,
  type WorldAdapterOptions,
} from '@/game/contracts';
import {
  trackActiveEngine,
  trackActiveRenderLoop,
  trackActiveSceneListener,
} from '@/game/core/runtimeRegistry';
import { loadHavokRuntime } from './havokLoader';

const GRAVITY_Y = -9.81;
const BALL_SPAWN_POSITION = new Vector3(0, 3.2, 0);
const PLATFORM_WIDTH = SCALE_STANDARDS.trackWidth;
const PLATFORM_HEIGHT = 0.5;
const PLATFORM_LENGTH = SCALE_STANDARDS.moduleLength * 3;
const GROUND_RAY_MARGIN = 0.08;
const GROUND_NORMAL_MIN_Y = 0.5;

/**
 * Babylon.js 9 + Havok Physics V2 世界适配器（P1 基础场景与生命周期闭环）：
 * - 显式关闭 scene.physicsEnabled，避免 scene.render() 与 GameClock 重复推进物理
 * - 统一登记并销毁所有刚体、网格、监听、渲染循环、场景与引擎实例
 */
export class BabylonWorldAdapter implements WorldAdapter {
  private readonly canvas: HTMLCanvasElement;
  private readonly loadPhysicsRuntime: () => Promise<unknown>;
  private readonly maxDevicePixelRatio: number;

  private engine: Engine | null = null;
  private scene: Scene | null = null;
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
  private readonly velocityScratch = new Vector3();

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
      // 仅清理半成品运行时资源，不标记永久 disposed，确保调用方可以安全重试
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

  public resetEntities(): void {
    if (!this.ballMesh || !this.ballAggregate || !this.havokPlugin || this.disposed) {
      return;
    }

    const body = this.ballAggregate.body;
    body.setPrestepType(PhysicsPrestepType.TELEPORT);
    this.ballMesh.position.copyFrom(BALL_SPAWN_POSITION);
    this.ballMesh.rotationQuaternion = Quaternion.Identity();
    this.ballMesh.computeWorldMatrix(true);
    this.havokPlugin.setPhysicsBodyTransformation(body, this.ballMesh);
    body.setLinearVelocity(Vector3.Zero());
    body.setAngularVelocity(Vector3.Zero());
    body.setPrestepType(PhysicsPrestepType.DISABLED);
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

    const ballRadius = SCALE_STANDARDS.ballPhysicsRadius;
    this.rayFrom.set(pos.x, pos.y, pos.z);
    this.rayTo.set(pos.x, pos.y - (ballRadius + GROUND_RAY_MARGIN), pos.z);
    this.rayResult.reset(this.rayFrom, this.rayTo);

    this.havokPlugin.raycast(this.rayFrom, this.rayTo, this.rayResult, {
      ignoreBody: this.ballAggregate.body,
      shouldHitTriggers: false,
    });

    const grounded =
      this.rayResult.hasHit && this.rayResult.hitNormalWorld.y >= GROUND_NORMAL_MIN_Y;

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
      grounded,
    };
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
      'p1-third-person-camera',
      new Vector3(0, CAMERA_DEFAULTS.height, -CAMERA_DEFAULTS.distance),
      scene,
    );
    camera.fov = CAMERA_DEFAULTS.fovRadians;
    camera.minZ = 0.2;
    camera.maxZ = 200;
    camera.setTarget(new Vector3(0, 0.8, 0));

    const hemiLight = new HemisphericLight('p1-hemi-light', new Vector3(0.2, 1, -0.3), scene);
    hemiLight.intensity = 0.85;
    hemiLight.diffuse = Color3.FromHexString('#BFD9FF');
    hemiLight.groundColor = Color3.FromHexString('#1B1638');

    const keyLight = new DirectionalLight('p1-key-light', new Vector3(-0.45, -1, 0.55), scene);
    keyLight.position = new Vector3(6, 12, -8);
    keyLight.intensity = 1.4;
    keyLight.diffuse = Color3.FromHexString('#E6F7FF');
  }

  private buildSandboxEntities(scene: Scene): void {
    // 模块化演示轨道平台（宽 4m，顶面 y=0）
    const deckMaterial = new PBRMetallicRoughnessMaterial('p1-track-deck-mat', scene);
    deckMaterial.baseColor = Color3.FromHexString(ART_PALETTE.track);
    deckMaterial.metallic = 0.2;
    deckMaterial.roughness = 0.74;

    const ground = CreateBox(
      'p1-ground-platform',
      {
        width: PLATFORM_WIDTH,
        height: PLATFORM_HEIGHT,
        depth: PLATFORM_LENGTH,
      },
      scene,
    );
    ground.position.set(0, -PLATFORM_HEIGHT / 2, 0);
    ground.material = deckMaterial;

    const edgeMaterial = new PBRMetallicRoughnessMaterial('p1-track-edge-mat', scene);
    edgeMaterial.baseColor = Color3.FromHexString(ART_PALETTE.edge);
    edgeMaterial.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(0.65);
    edgeMaterial.metallic = 0.4;
    edgeMaterial.roughness = 0.45;

    for (const side of [-1, 1] as const) {
      const rail = CreateBox(
        `p1-ground-rail-${side > 0 ? 'right' : 'left'}`,
        {
          width: 0.14,
          height: 0.12,
          depth: PLATFORM_LENGTH,
        },
        scene,
      );
      rail.position.set(side * (PLATFORM_WIDTH / 2 - 0.07), 0.02, 0);
      rail.material = edgeMaterial;
      rail.parent = ground;
      this.levelMeshes.push(rail);
    }

    const groundAggregate = new PhysicsAggregate(
      ground,
      PhysicsShapeType.BOX,
      {
        mass: 0,
        friction: 0.75,
        restitution: 0.15,
      },
      scene,
    );

    // 能量球（采用与物理碰撞半径同步的直径 0.9m，确保落地贴合 y=0 无穿模）
    const ballDiameter = SCALE_STANDARDS.ballPhysicsRadius * 2;
    const ballMaterial = new PBRMetallicRoughnessMaterial('p1-ball-core-mat', scene);
    ballMaterial.baseColor = Color3.FromHexString('#3A4F78');
    ballMaterial.metallic = 0.82;
    ballMaterial.roughness = 0.42;
    ballMaterial.emissiveColor = Color3.FromHexString(ART_PALETTE.accent).scale(0.18);

    const ball = CreateSphere(
      'p1-player-ball',
      {
        diameter: ballDiameter,
        segments: 20,
      },
      scene,
    );
    ball.position.copyFrom(BALL_SPAWN_POSITION);
    ball.rotationQuaternion = Quaternion.Identity();
    ball.material = ballMaterial;

    const ringMaterial = new PBRMetallicRoughnessMaterial('p1-ball-ring-mat', scene);
    ringMaterial.baseColor = Color3.FromHexString(ART_PALETTE.edge);
    ringMaterial.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(0.85);
    ringMaterial.metallic = 0.5;
    ringMaterial.roughness = 0.38;

    const ring = CreateTorus(
      'p1-player-ball-ring',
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
        mass: 1,
        radius: SCALE_STANDARDS.ballPhysicsRadius,
        friction: 0.5,
        restitution: 0.25,
      },
      scene,
    );
    ballAggregate.body.disablePreStep = true;

    this.ballMesh = ball;
    this.ballAggregate = ballAggregate;
    this.levelAggregates.push(groundAggregate, ballAggregate);
    this.levelMeshes.push(ground, ball, ring);
    this.levelMaterials.push(deckMaterial, edgeMaterial, ballMaterial, ringMaterial);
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
