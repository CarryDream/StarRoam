// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { Scene } from '@babylonjs/core/scene';
import HavokPhysics from '@babylonjs/havok';
import type { MovingPlatformConfig, SpinnerObstacleConfig, Vec3 } from '@/game/contracts';
import type { CoreAssetLibrary, InstantiatedAsset } from '@/game/entities/CoreAssetLibrary';
import {
  createLevelSharedMaterials,
  createMovingPlatformEntity,
  createSpinnerObstacleEntity,
  type BabylonEntityContext,
} from '@/game/entities/babylonFactories';

function createStubAssetLibrary(scene: Scene): CoreAssetLibrary {
  let seq = 0;
  return {
    instantiate(assetId: string, prefix: string): InstantiatedAsset {
      seq += 1;
      const root = new TransformNode(`${prefix}_${seq}_root`, scene);
      const mesh = CreateBox(`${prefix}_${seq}_spinner_blade_body_l`, { size: 0.4 }, scene);
      mesh.parent = root;
      return {
        assetId: assetId as InstantiatedAsset['assetId'],
        root,
        meshes: [mesh],
        ownedMaterials: [],
        dispose: () => {
          mesh.dispose();
          root.dispose();
        },
      };
    },
  } as unknown as CoreAssetLibrary;
}

describe('Havok Animated Mechanisms (Spinner & Moving Platform) Before and After Reset', () => {
  let havokInstance: Awaited<ReturnType<typeof HavokPhysics>>;

  beforeAll(async () => {
    const wasmFileUrl = new URL(
      '../../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm',
      import.meta.url,
    );
    const fsModuleName = 'node:fs';
    const fsMod = (await import(/* @vite-ignore */ fsModuleName)) as {
      readFileSync: (path: URL) => Uint8Array;
    };
    const raw = fsMod.readFileSync(wasmFileUrl);
    const wasmBinary = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
    havokInstance = await HavokPhysics({ wasmBinary });
  });

  it('keeps spinner rotating smoothly before and after reset() and physically strikes a ball after reset()', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const havokPlugin = new HavokPlugin(true, havokInstance);
    scene.enablePhysics(new Vector3(0, -9.81, 0), havokPlugin);
    const physicsEngine = scene.getPhysicsEngine()!;
    const materials = createLevelSharedMaterials(scene);
    const ctx: BabylonEntityContext = {
      scene,
      havokPlugin,
      assets: createStubAssetLibrary(scene),
      materials,
    };

    const config: SpinnerObstacleConfig = {
      id: 'o1-low-speed-spinner',
      type: 'spinner',
      position: [0, 0.55, 48],
      armLength: 2.1,
      angularSpeed: 0.9,
      initialAngle: 0.4,
      armHeight: 0.45,
      armThickness: 0.35,
      hazard: false,
    };

    const handle = createSpinnerObstacleEntity(config, ctx);
    const armCollider = scene.getMeshByName('spinner-arm-collider-o1-low-speed-spinner')!;
    expect(armCollider).toBeTruthy();

    const stepFor = (frames: number) => {
      for (let i = 1; i <= frames; i += 1) {
        handle.update?.(i / 60, false);
        physicsEngine._step(1 / 60);
      }
    };

    // 1. 首轮运行 60 帧 (1.0s)：角度应从 0.4 顺滑转到 ~1.3 rad
    stepFor(60);
    const yawBeforeReset = armCollider.rotationQuaternion!.toEulerAngles().y;
    expect(yawBeforeReset).toBeCloseTo(1.3, 1);

    // 2. 执行 reset()（对应重新开始 / 再玩一次 / 按 R）：复位至 initialAngle = 0.4
    handle.reset?.();
    const yawAtReset = armCollider.rotationQuaternion!.toEulerAngles().y;
    expect(yawAtReset).toBeCloseTo(0.4, 2);

    // 3. 在旋转扫杆前方放置一颗真实动态球体，再步进 60 帧验证扫杆持续旋转且真实撞开球体
    const floor = CreateBox('test-floor', { width: 10, height: 0.5, depth: 10 }, scene);
    floor.position.set(0, -0.25, 48);
    const floorAgg = new PhysicsAggregate(floor, PhysicsShapeType.BOX, { mass: 0 }, scene);

    const ball = CreateSphere('test-ball', { diameter: 0.9 }, scene);
    ball.position.set(1.2, 0.45, 47.0);
    ball.rotationQuaternion = Quaternion.Identity();
    const ballAgg = new PhysicsAggregate(
      ball,
      PhysicsShapeType.SPHERE,
      { mass: 1, radius: 0.45, friction: 0.4, restitution: 0.2 },
      scene,
    );

    stepFor(60);
    const yawAfterReset = armCollider.rotationQuaternion!.toEulerAngles().y;
    expect(yawAfterReset).toBeCloseTo(1.3, 1);
    const ballDisplacement = Math.hypot(ball.position.x - 1.2, ball.position.z - 47.0);
    expect(ballDisplacement).toBeGreaterThan(0.25);

    ballAgg.dispose();
    floorAgg.dispose();
    handle.dispose();
    for (const m of materials.all) {
      m.dispose(false, true);
    }
    scene.dispose();
    engine.dispose();
  });

  it('keeps moving platform translating smoothly before and after reset()', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const havokPlugin = new HavokPlugin(true, havokInstance);
    scene.enablePhysics(new Vector3(0, -9.81, 0), havokPlugin);
    const physicsEngine = scene.getPhysicsEngine()!;
    const materials = createLevelSharedMaterials(scene);
    const movingVelocities = new Map<PhysicsBody, Vec3>();
    const ctx: BabylonEntityContext = {
      scene,
      havokPlugin,
      assets: createStubAssetLibrary(scene),
      materials,
      movingPlatformVelocities: movingVelocities,
    };

    const config: MovingPlatformConfig = {
      id: 'o4-m1-elevator',
      type: 'moving',
      position: [0, 1.25, 47.4],
      size: [4.2, 0.5, 4.4],
      travel: [0, 1.5, 0],
      periodSec: 4.0,
      phase: -Math.PI / 2,
      dwellSharpness: 1.0,
    };

    const handle = createMovingPlatformEntity(config, ctx);
    const col = scene.getMeshByName('moving-collider-o4-m1-elevator')!;
    expect(col).toBeTruthy();

    const stepFor = (frames: number) => {
      for (let i = 1; i <= frames; i += 1) {
        handle.update?.(i / 60, false);
        physicsEngine._step(1 / 60);
      }
    };

    const startY = col.position.y;
    // 半周期 (2.0s = 120 帧) 应从底端 (-0.25) 抬升至顶端 (+2.75)
    stepFor(120);
    const topBeforeReset = col.position.y;
    expect(topBeforeReset - startY).toBeGreaterThan(2.6);

    // reset() 后再次运行半周期，必须重新抬升而不卡死在底端
    handle.reset?.();
    expect(col.position.y).toBeCloseTo(startY, 2);

    stepFor(120);
    const topAfterReset = col.position.y;
    expect(topAfterReset - startY).toBeGreaterThan(2.6);

    handle.dispose();
    for (const m of materials.all) {
      m.dispose(false, true);
    }
    scene.dispose();
    engine.dispose();
  });
});
