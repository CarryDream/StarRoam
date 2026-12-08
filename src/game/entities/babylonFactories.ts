import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { PBRMetallicRoughnessMaterial } from '@babylonjs/core/Materials/PBR/pbrMetallicRoughnessMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import {
  PhysicsMotionType,
  PhysicsPrestepType,
  PhysicsShapeType,
} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import type { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { Scene } from '@babylonjs/core/scene';
import {
  ART_PALETTE,
  CORE_ASSET_IDS,
  SCALE_STANDARDS,
  type BoxPlatformConfig,
  type CheckpointConfig,
  type CoinConfig,
  type DecorationConfig,
  type GoalConfig,
  type ObstacleConfig,
  type PlatformConfig,
  type SpinnerObstacleConfig,
  type Vec3,
} from '@/game/contracts';
import type { CoreAssetLibrary, InstantiatedAsset } from './CoreAssetLibrary';
import { EntityFactoryRegistry } from './EntityRegistry';

export interface LevelSharedMaterials {
  dangerWarningRing: PBRMetallicRoughnessMaterial;
  all: Material[];
}

export interface BabylonEntityContext {
  scene: Scene;
  havokPlugin: HavokPlugin;
  assets: CoreAssetLibrary;
  materials: LevelSharedMaterials;
}

export interface LevelEntityHandle {
  readonly id: string;
  readonly meshes: AbstractMesh[];
  readonly aggregates: PhysicsAggregate[];
  update?: (elapsedSec: number, reducedMotion?: boolean) => void;
  reset?: () => void;
  dispose: () => void;
}

export interface CoinEntityHandle extends LevelEntityHandle {
  readonly position: Vec3;
  setCollected: (collected: boolean) => void;
}

export interface CheckpointEntityHandle extends LevelEntityHandle {
  readonly position: Vec3;
  setReached: (reached: boolean) => void;
}

export function createLevelSharedMaterials(scene: Scene): LevelSharedMaterials {
  const dangerWarningRing = new PBRMetallicRoughnessMaterial('sr-danger-ring-mat', scene);
  dangerWarningRing.baseColor = Color3.FromHexString(ART_PALETTE.danger);
  dangerWarningRing.emissiveColor = Color3.FromHexString(ART_PALETTE.danger).scale(0.85);
  dangerWarningRing.metallic = 0.25;
  dangerWarningRing.roughness = 0.65;
  dangerWarningRing.alpha = 0.62;

  return {
    dangerWarningRing,
    all: [dangerWarningRing],
  };
}

function disposeEntityBundle(
  colliders: Mesh[],
  aggregates: PhysicsAggregate[],
  instances: InstantiatedAsset[],
  extraNodes: TransformNode[] = [],
): void {
  for (const aggregate of aggregates) {
    aggregate.dispose();
  }
  for (const instance of instances) {
    instance.dispose();
  }
  for (const node of extraNodes) {
    if (!node.isDisposed()) {
      node.dispose(false, false);
    }
  }
  for (const mesh of colliders) {
    if (!mesh.isDisposed()) {
      mesh.dispose(false, false);
    }
  }
}

export function createBoxPlatformEntity(
  config: BoxPlatformConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, assets } = ctx;
  const [width, height, depth] = config.size;
  const colliders: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const instances: InstantiatedAsset[] = [];
  const meshes: AbstractMesh[] = [];

  const collider = CreateBox(`platform-collider-${config.id}`, { width, height, depth }, scene);
  collider.position.set(config.position[0], config.position[1], config.position[2]);
  if (config.rotation) {
    collider.rotationQuaternion = Quaternion.FromEulerAngles(
      config.rotation[0],
      config.rotation[1],
      config.rotation[2],
    );
  }
  collider.isVisible = false;
  collider.isPickable = false;
  colliders.push(collider);

  const aggregate = new PhysicsAggregate(
    collider,
    PhysicsShapeType.BOX,
    {
      mass: 0,
      friction: config.friction ?? 0.72,
      restitution: config.restitution ?? 0.05,
    },
    scene,
  );
  aggregates.push(aggregate);

  const moduleLen = SCALE_STANDARDS.moduleLength;
  const segmentCount = Math.max(1, Math.round(depth / moduleLen));
  const segDepth = depth / segmentCount;
  const scaleX = width / SCALE_STANDARDS.trackWidth;
  const scaleY = height / 0.5;
  const scaleZ = segDepth / moduleLen;

  for (let i = 0; i < segmentCount; i += 1) {
    const inst = assets.instantiate(CORE_ASSET_IDS.trackStraight4m, `track_${config.id}_${i}`);
    const localZ = -depth / 2 + segDepth * (i + 0.5);
    inst.root.parent = collider;
    inst.root.position.set(0, 0, localZ);
    inst.root.scaling.set(scaleX, scaleY, scaleZ);
    instances.push(inst);
    meshes.push(...inst.meshes);
  }

  return {
    id: config.id,
    meshes,
    aggregates,
    dispose: () => disposeEntityBundle(colliders, aggregates, instances),
  };
}

export function createSpinnerObstacleEntity(
  config: SpinnerObstacleConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, havokPlugin, assets, materials } = ctx;
  const colliders: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const instances: InstantiatedAsset[] = [];
  const meshes: AbstractMesh[] = [];

  const [px, py, pz] = config.position;
  const armSpan = config.armLength * 2;
  const deckFloorY = Math.max(0, py - 0.55);

  const warningRing = CreateTorus(
    `spinner-warning-${config.id}`,
    {
      diameter: armSpan,
      thickness: 0.085,
      tessellation: 32,
    },
    scene,
  );
  warningRing.position.set(px, deckFloorY + 0.04, pz);
  warningRing.material = materials.dangerWarningRing;
  warningRing.isPickable = false;
  colliders.push(warningRing);
  meshes.push(warningRing);

  const hubCollider = CreateCylinder(
    `spinner-hub-collider-${config.id}`,
    {
      diameter: 0.72,
      height: Math.max(0.75, config.armHeight + 0.35),
      tessellation: 10,
    },
    scene,
  );
  hubCollider.position.set(px, deckFloorY + 0.38, pz);
  hubCollider.isVisible = false;
  hubCollider.isPickable = false;
  colliders.push(hubCollider);

  const hubAggregate = new PhysicsAggregate(
    hubCollider,
    PhysicsShapeType.CYLINDER,
    { mass: 0, friction: 0.5, restitution: 0.2 },
    scene,
  );
  aggregates.push(hubAggregate);

  const pedestalInst = assets.instantiate(
    CORE_ASSET_IDS.obstacleSpinner,
    `spinner_pedestal_${config.id}`,
  );
  pedestalInst.root.position.set(px, deckFloorY, pz);
  for (const m of pedestalInst.meshes) {
    if (m.name.includes('rotor') || m.name.includes('blade')) {
      m.setEnabled(false);
    } else {
      meshes.push(m);
    }
  }
  instances.push(pedestalInst);

  const armCollider = CreateBox(
    `spinner-arm-collider-${config.id}`,
    {
      width: armSpan,
      height: config.armHeight,
      depth: config.armThickness,
    },
    scene,
  );
  armCollider.position.set(px, py, pz);
  armCollider.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), config.initialAngle);
  armCollider.isVisible = false;
  armCollider.isPickable = false;
  colliders.push(armCollider);

  const rotorInst = assets.instantiate(
    CORE_ASSET_IDS.obstacleSpinner,
    `spinner_rotor_${config.id}`,
  );
  rotorInst.root.parent = armCollider;
  rotorInst.root.position.set(0, 0, 0);
  rotorInst.root.scaling.set(
    config.armLength / 2.0,
    config.armHeight / 0.38,
    config.armThickness / 0.34,
  );
  for (const m of rotorInst.meshes) {
    if (m.name.includes('base') || m.name.includes('bearing') || m.name.includes('pedestal')) {
      m.setEnabled(false);
    } else {
      meshes.push(m);
    }
  }
  instances.push(rotorInst);

  const armAggregate = new PhysicsAggregate(
    armCollider,
    PhysicsShapeType.BOX,
    { mass: 0, friction: 0.35, restitution: 0.45 },
    scene,
  );
  armAggregate.body.setMotionType(PhysicsMotionType.ANIMATED);
  armAggregate.body.setPrestepType(PhysicsPrestepType.ACTION);
  armAggregate.body.disablePreStep = false;
  aggregates.push(armAggregate);

  const targetQuat = new Quaternion();

  const update = (elapsedSec: number) => {
    const angle = config.initialAngle + config.angularSpeed * elapsedSec;
    Quaternion.RotationAxisToRef(Vector3.Up(), angle, targetQuat);
    armAggregate.body.setTargetTransform(armCollider.position, targetQuat);
  };

  const reset = () => {
    const body = armAggregate.body;
    body.setPrestepType(PhysicsPrestepType.TELEPORT);
    armCollider.position.set(px, py, pz);
    armCollider.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), config.initialAngle);
    armCollider.computeWorldMatrix(true);
    havokPlugin.setPhysicsBodyTransformation(body, armCollider);
    body.setLinearVelocity(Vector3.Zero());
    body.setAngularVelocity(Vector3.Zero());
    body.setPrestepType(PhysicsPrestepType.ACTION);
  };

  return {
    id: config.id,
    meshes,
    aggregates,
    update,
    reset,
    dispose: () => disposeEntityBundle(colliders, aggregates, instances),
  };
}

export function createCoinEntity(
  config: CoinConfig,
  ctx: BabylonEntityContext,
): CoinEntityHandle {
  const { assets } = ctx;
  const baseY = config.position[1];
  const inst = assets.instantiate(CORE_ASSET_IDS.coinStar, `coin_${config.id}`);
  const scale = (config.radius * 1.6) / 0.75;

  inst.root.position.set(config.position[0], baseY, config.position[2]);
  inst.root.scaling.set(scale, scale, scale);

  let collected = false;

  const setCollected = (nextCollected: boolean) => {
    collected = nextCollected;
    inst.root.setEnabled(!collected);
  };

  const update = (elapsedSec: number, reducedMotion = false) => {
    if (collected || inst.root.isDisposed()) {
      return;
    }
    const spinSpeed = reducedMotion ? 0.65 : 2.2;
    const bobAmp = reducedMotion ? 0 : 0.08;
    inst.root.rotation.y = elapsedSec * spinSpeed + config.position[2] * 0.25;
    inst.root.position.y = baseY + Math.sin(elapsedSec * 3.1 + config.position[2] * 0.5) * bobAmp;
  };

  const reset = () => {
    setCollected(false);
    inst.root.position.set(config.position[0], baseY, config.position[2]);
    inst.root.rotation.y = 0;
  };

  return {
    id: config.id,
    position: [...config.position],
    meshes: [...inst.meshes],
    aggregates: [],
    update,
    reset,
    setCollected,
    dispose: () => inst.dispose(),
  };
}

export function createCheckpointEntity(
  config: CheckpointConfig,
  ctx: BabylonEntityContext,
): CheckpointEntityHandle {
  const { assets } = ctx;
  const [px, py, pz] = config.position;
  const floorY = Math.max(0, py - 0.5);

  const inst = assets.instantiate(CORE_ASSET_IDS.checkpointBeacon, `checkpoint_${config.id}`, {
    cloneMaterials: true,
    doNotInstantiate: true,
  });
  inst.root.position.set(px, floorY, pz);

  const holoMesh = inst.meshes.find((m) => m.name.includes('checkpoint_holo_emblem')) ?? null;
  const holoBaseY = holoMesh ? holoMesh.position.y : 1.02;

  const idleAlbedo = Color3.FromHexString('#26648E');
  const idleEmissive = Color3.FromHexString(ART_PALETTE.edge);
  const safeAlbedo = Color3.FromHexString('#12A865');
  const safeEmissive = Color3.FromHexString(ART_PALETTE.safe);

  let reached = false;

  const applyVisualState = (isReached: boolean) => {
    const albedo = isReached ? safeAlbedo : idleAlbedo;
    const emissive = isReached ? safeEmissive : idleEmissive;
    for (const mat of inst.ownedMaterials) {
      if (!(mat instanceof PBRMaterial)) {
        continue;
      }
      if (mat.name.includes('mat_cp_glow')) {
        mat.albedoColor = albedo;
        mat.emissiveColor = emissive;
        mat.emissiveIntensity = isReached ? 1.25 : 0.82;
      } else if (mat.name.includes('mat_cp_holo')) {
        mat.albedoColor = albedo;
        mat.emissiveColor = emissive;
        mat.emissiveIntensity = isReached ? 1.35 : 0.9;
      }
    }
  };

  applyVisualState(false);

  const setReached = (nextReached: boolean) => {
    reached = nextReached;
    applyVisualState(reached);
  };

  const update = (elapsedSec: number, reducedMotion = false) => {
    if (!holoMesh || holoMesh.isDisposed()) {
      return;
    }
    if (!reducedMotion) {
      const bobSpeed = reached ? 3.4 : 2.1;
      holoMesh.position.y = holoBaseY + Math.sin(elapsedSec * bobSpeed) * 0.07;
    }
  };

  const reset = () => {
    setReached(false);
    if (holoMesh && !holoMesh.isDisposed()) {
      holoMesh.position.y = holoBaseY;
    }
  };

  return {
    id: config.id,
    position: [px, floorY, pz],
    meshes: [...inst.meshes],
    aggregates: [],
    update,
    reset,
    setReached,
    dispose: () => inst.dispose(),
  };
}

export function createGoalPortalEntity(
  config: GoalConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { assets } = ctx;
  const [px, py, pz] = config.position;
  const floorY = Math.max(0, py - 1.1);
  const scale = config.radius / 1.5;

  const inst = assets.instantiate(CORE_ASSET_IDS.portalGoal, 'goal_portal', {
    doNotInstantiate: true,
  });
  inst.root.position.set(px, floorY, pz);
  inst.root.scaling.set(scale, scale, scale);

  const vortexMesh = inst.meshes.find((m) => m.name.includes('portal_vortex')) ?? null;
  if (vortexMesh) {
    // portal_vortex 几何中心位于本地 Y=1.82m，显式设置枢轴以确保能量旋涡原地旋转不偏摆
    vortexMesh.setPivotPoint(new Vector3(0, 1.82, 0));
  }

  const update = (elapsedSec: number, reducedMotion = false) => {
    if (!vortexMesh || vortexMesh.isDisposed()) {
      return;
    }
    vortexMesh.rotation.z = elapsedSec * (reducedMotion ? 0.35 : 1.45);
  };

  return {
    id: 'goal-portal',
    meshes: [...inst.meshes],
    aggregates: [],
    update,
    dispose: () => inst.dispose(),
  };
}

export function createDecorationEntity(
  config: DecorationConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { assets } = ctx;
  const inst = assets.instantiate(config.assetId, `decor_${config.id}`);
  inst.root.position.set(config.position[0], config.position[1], config.position[2]);

  if (config.rotation) {
    inst.root.rotationQuaternion = Quaternion.FromEulerAngles(
      config.rotation[0],
      config.rotation[1],
      config.rotation[2],
    );
  }

  if (typeof config.scale === 'number') {
    inst.root.scaling.set(config.scale, config.scale, config.scale);
  } else {
    inst.root.scaling.set(config.scale[0], config.scale[1], config.scale[2]);
  }

  let update: ((elapsedSec: number, reducedMotion?: boolean) => void) | undefined;
  if (config.assetId === CORE_ASSET_IDS.decorFloatingIsland) {
    const baseY = config.position[1];
    const phase = config.position[2] * 0.13 + config.position[0] * 0.07;
    update = (elapsedSec: number, reducedMotion = false) => {
      if (reducedMotion || inst.root.isDisposed()) {
        return;
      }
      inst.root.position.y = baseY + Math.sin(elapsedSec * 0.75 + phase) * 0.32;
    };
  }

  return {
    id: config.id,
    meshes: [...inst.meshes],
    aggregates: [],
    update,
    dispose: () => inst.dispose(),
  };
}

export function createDefaultPlatformRegistry(): EntityFactoryRegistry<
  PlatformConfig,
  BabylonEntityContext,
  LevelEntityHandle
> {
  const registry = new EntityFactoryRegistry<
    PlatformConfig,
    BabylonEntityContext,
    LevelEntityHandle
  >('platform');
  registry.register('box', createBoxPlatformEntity);
  return registry;
}

export function createDefaultObstacleRegistry(): EntityFactoryRegistry<
  ObstacleConfig,
  BabylonEntityContext,
  LevelEntityHandle
> {
  const registry = new EntityFactoryRegistry<
    ObstacleConfig,
    BabylonEntityContext,
    LevelEntityHandle
  >('obstacle');
  registry.register('spinner', createSpinnerObstacleEntity);
  return registry;
}
