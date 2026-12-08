import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMetallicRoughnessMaterial } from '@babylonjs/core/Materials/PBR/pbrMetallicRoughnessMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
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
  type BoxPlatformConfig,
  type CheckpointConfig,
  type CoinConfig,
  type GoalConfig,
  type ObstacleConfig,
  type PlatformConfig,
  type SpinnerObstacleConfig,
} from '@/game/contracts';
import { EntityFactoryRegistry } from './EntityRegistry';

export interface LevelSharedMaterials {
  trackDeck: PBRMetallicRoughnessMaterial;
  trackEdge: PBRMetallicRoughnessMaterial;
  trackAccent: PBRMetallicRoughnessMaterial;
  coinGold: PBRMetallicRoughnessMaterial;
  dangerCore: PBRMetallicRoughnessMaterial;
  dangerWarningRing: PBRMetallicRoughnessMaterial;
  hazardHub: PBRMetallicRoughnessMaterial;
  checkpointIdle: PBRMetallicRoughnessMaterial;
  checkpointSafe: PBRMetallicRoughnessMaterial;
  portalOuter: PBRMetallicRoughnessMaterial;
  portalVortex: PBRMetallicRoughnessMaterial;
  all: Material[];
}

export interface BabylonEntityContext {
  scene: Scene;
  havokPlugin: HavokPlugin;
  materials: LevelSharedMaterials;
}

export interface LevelEntityHandle {
  readonly id: string;
  readonly meshes: Mesh[];
  readonly aggregates: PhysicsAggregate[];
  update?: (elapsedSec: number) => void;
  reset?: () => void;
  dispose: () => void;
}

export interface CoinEntityHandle extends LevelEntityHandle {
  setCollected: (collected: boolean) => void;
}

export interface CheckpointEntityHandle extends LevelEntityHandle {
  setReached: (reached: boolean) => void;
}

export function createLevelSharedMaterials(scene: Scene): LevelSharedMaterials {
  const trackDeck = new PBRMetallicRoughnessMaterial('sr-track-deck-mat', scene);
  trackDeck.baseColor = Color3.FromHexString(ART_PALETTE.track);
  trackDeck.metallic = 0.2;
  trackDeck.roughness = 0.74;

  const trackEdge = new PBRMetallicRoughnessMaterial('sr-track-edge-mat', scene);
  trackEdge.baseColor = Color3.FromHexString(ART_PALETTE.edge);
  trackEdge.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(0.65);
  trackEdge.metallic = 0.4;
  trackEdge.roughness = 0.45;

  const trackAccent = new PBRMetallicRoughnessMaterial('sr-track-accent-mat', scene);
  trackAccent.baseColor = Color3.FromHexString(ART_PALETTE.accent);
  trackAccent.emissiveColor = Color3.FromHexString(ART_PALETTE.accent).scale(0.7);
  trackAccent.metallic = 0.4;
  trackAccent.roughness = 0.45;

  const coinGold = new PBRMetallicRoughnessMaterial('sr-coin-gold-mat', scene);
  coinGold.baseColor = Color3.FromHexString(ART_PALETTE.reward);
  coinGold.emissiveColor = Color3.FromHexString(ART_PALETTE.reward).scale(0.55);
  coinGold.metallic = 0.85;
  coinGold.roughness = 0.36;

  const dangerCore = new PBRMetallicRoughnessMaterial('sr-danger-core-mat', scene);
  dangerCore.baseColor = Color3.FromHexString(ART_PALETTE.danger);
  dangerCore.emissiveColor = Color3.FromHexString(ART_PALETTE.danger).scale(0.8);
  dangerCore.metallic = 0.45;
  dangerCore.roughness = 0.42;

  const dangerWarningRing = new PBRMetallicRoughnessMaterial('sr-danger-ring-mat', scene);
  dangerWarningRing.baseColor = Color3.FromHexString(ART_PALETTE.danger);
  dangerWarningRing.emissiveColor = Color3.FromHexString(ART_PALETTE.danger).scale(0.45);
  dangerWarningRing.metallic = 0.2;
  dangerWarningRing.roughness = 0.7;
  dangerWarningRing.alpha = 0.52;

  const hazardHub = new PBRMetallicRoughnessMaterial('sr-hazard-hub-mat', scene);
  hazardHub.baseColor = Color3.FromHexString('#1E2A44');
  hazardHub.metallic = 0.65;
  hazardHub.roughness = 0.48;

  const checkpointIdle = new PBRMetallicRoughnessMaterial('sr-cp-idle-mat', scene);
  checkpointIdle.baseColor = Color3.FromHexString(ART_PALETTE.edge);
  checkpointIdle.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(0.6);
  checkpointIdle.metallic = 0.45;
  checkpointIdle.roughness = 0.42;

  const checkpointSafe = new PBRMetallicRoughnessMaterial('sr-cp-safe-mat', scene);
  checkpointSafe.baseColor = Color3.FromHexString(ART_PALETTE.safe);
  checkpointSafe.emissiveColor = Color3.FromHexString(ART_PALETTE.safe).scale(0.9);
  checkpointSafe.metallic = 0.45;
  checkpointSafe.roughness = 0.38;

  const portalOuter = new PBRMetallicRoughnessMaterial('sr-portal-outer-mat', scene);
  portalOuter.baseColor = Color3.FromHexString(ART_PALETTE.edge);
  portalOuter.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(0.85);
  portalOuter.metallic = 0.55;
  portalOuter.roughness = 0.38;

  const portalVortex = new PBRMetallicRoughnessMaterial('sr-portal-vortex-mat', scene);
  portalVortex.baseColor = Color3.FromHexString(ART_PALETTE.accent);
  portalVortex.emissiveColor = Color3.FromHexString(ART_PALETTE.accent).scale(0.95);
  portalVortex.metallic = 0.15;
  portalVortex.roughness = 0.65;
  portalVortex.alpha = 0.62;
  portalVortex.backFaceCulling = false;

  const all: Material[] = [
    trackDeck,
    trackEdge,
    trackAccent,
    coinGold,
    dangerCore,
    dangerWarningRing,
    hazardHub,
    checkpointIdle,
    checkpointSafe,
    portalOuter,
    portalVortex,
  ];

  return {
    trackDeck,
    trackEdge,
    trackAccent,
    coinGold,
    dangerCore,
    dangerWarningRing,
    hazardHub,
    checkpointIdle,
    checkpointSafe,
    portalOuter,
    portalVortex,
    all,
  };
}

function disposeEntityResources(meshes: Mesh[], aggregates: PhysicsAggregate[]): void {
  for (const aggregate of aggregates) {
    aggregate.dispose();
  }
  for (const mesh of meshes) {
    if (!mesh.isDisposed()) {
      mesh.dispose(false, false);
    }
  }
}

export function createBoxPlatformEntity(
  config: BoxPlatformConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, materials } = ctx;
  const [width, height, depth] = config.size;
  const meshes: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];

  const platform = CreateBox(`platform-${config.id}`, { width, height, depth }, scene);
  platform.position.set(config.position[0], config.position[1], config.position[2]);
  if (config.rotation) {
    platform.rotationQuaternion = Quaternion.FromEulerAngles(
      config.rotation[0],
      config.rotation[1],
      config.rotation[2],
    );
  }
  platform.material = materials.trackDeck;
  meshes.push(platform);

  const railHeight = 0.12;
  const railOffsetY = height / 2 - railHeight / 2 + 0.03;
  for (const side of [-1, 1] as const) {
    const rail = CreateBox(
      `platform-rail-${config.id}-${side > 0 ? 'r' : 'l'}`,
      { width: 0.14, height: railHeight, depth },
      scene,
    );
    rail.position.set(side * (width / 2 - 0.07), railOffsetY, 0);
    rail.material = materials.trackEdge;
    rail.parent = platform;
    meshes.push(rail);
  }

  for (const endDir of [-1, 1] as const) {
    const lip = CreateBox(
      `platform-lip-${config.id}-${endDir > 0 ? 'f' : 'b'}`,
      { width: Math.max(0.4, width - 0.3), height: 0.06, depth: 0.22 },
      scene,
    );
    lip.position.set(0, height / 2 - 0.02, endDir * (depth / 2 - 0.14));
    lip.material = materials.trackAccent;
    lip.parent = platform;
    meshes.push(lip);
  }

  const aggregate = new PhysicsAggregate(
    platform,
    PhysicsShapeType.BOX,
    {
      mass: 0,
      friction: config.friction ?? 0.72,
      restitution: config.restitution ?? 0.05,
    },
    scene,
  );
  aggregates.push(aggregate);

  return {
    id: config.id,
    meshes,
    aggregates,
    dispose: () => disposeEntityResources(meshes, aggregates),
  };
}

export function createSpinnerObstacleEntity(
  config: SpinnerObstacleConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, havokPlugin, materials } = ctx;
  const meshes: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];

  const [px, py, pz] = config.position;
  const armSpan = config.armLength * 2;
  const baseY = Math.max(0.02, py - config.armHeight / 2);

  // 1. 地面扫掠范围预警环（形状 + 危险色双重提示，不只靠颜色）
  const warningRing = CreateTorus(
    `spinner-warning-${config.id}`,
    {
      diameter: armSpan,
      thickness: 0.08,
      tessellation: 32,
    },
    scene,
  );
  warningRing.position.set(px, Math.max(0.04, py - config.armHeight * 0.85), pz);
  warningRing.material = materials.dangerWarningRing;
  meshes.push(warningRing);

  // 2. 中心机械基座（静态刚体）
  const hub = CreateCylinder(
    `spinner-hub-${config.id}`,
    {
      diameter: 0.6,
      height: Math.max(0.7, config.armHeight + 0.3),
      tessellation: 12,
    },
    scene,
  );
  hub.position.set(px, baseY + 0.25, pz);
  hub.material = materials.hazardHub;
  meshes.push(hub);

  const hubAggregate = new PhysicsAggregate(
    hub,
    PhysicsShapeType.CYLINDER,
    { mass: 0, friction: 0.5, restitution: 0.2 },
    scene,
  );
  aggregates.push(hubAggregate);

  // 3. 旋转扫臂（Havok 运动学刚体 PhysicsMotionType.ANIMATED + ACTION 同步）
  const arm = CreateBox(
    `spinner-arm-${config.id}`,
    {
      width: armSpan,
      height: config.armHeight,
      depth: config.armThickness,
    },
    scene,
  );
  arm.position.set(px, py, pz);
  arm.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), config.initialAngle);
  arm.material = materials.dangerCore;
  meshes.push(arm);

  // 两端棱角尖刺切面块：进一步强化危险轮廓识别
  for (const dir of [-1, 1] as const) {
    const cap = CreateBox(
      `spinner-cap-${config.id}-${dir > 0 ? 'r' : 'l'}`,
      {
        width: 0.26,
        height: config.armHeight * 1.25,
        depth: config.armThickness * 1.25,
      },
      scene,
    );
    cap.position.set(dir * (config.armLength - 0.12), 0, 0);
    cap.material = materials.trackAccent;
    cap.parent = arm;
    meshes.push(cap);
  }

  const armAggregate = new PhysicsAggregate(
    arm,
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
    armAggregate.body.setTargetTransform(arm.position, targetQuat);
  };

  const reset = () => {
    const body = armAggregate.body;
    body.setPrestepType(PhysicsPrestepType.TELEPORT);
    arm.position.set(px, py, pz);
    arm.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), config.initialAngle);
    arm.computeWorldMatrix(true);
    havokPlugin.setPhysicsBodyTransformation(body, arm);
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
    dispose: () => disposeEntityResources(meshes, aggregates),
  };
}

export function createCoinEntity(
  config: CoinConfig,
  ctx: BabylonEntityContext,
): CoinEntityHandle {
  const { scene, materials } = ctx;
  const meshes: Mesh[] = [];
  const baseY = config.position[1];

  const disc = CreateCylinder(
    `coin-${config.id}`,
    {
      diameter: config.radius * 1.55,
      height: 0.16,
      tessellation: 14,
    },
    scene,
  );
  disc.position.set(config.position[0], baseY, config.position[2]);
  disc.rotation.z = Math.PI / 2;
  disc.material = materials.coinGold;
  meshes.push(disc);

  let collected = false;

  const setCollected = (nextCollected: boolean) => {
    collected = nextCollected;
    disc.setEnabled(!collected);
  };

  const update = (elapsedSec: number) => {
    if (collected || disc.isDisposed()) {
      return;
    }
    disc.rotation.y = elapsedSec * 2.2 + config.position[2] * 0.25;
    disc.position.y = baseY + Math.sin(elapsedSec * 3.1 + config.position[2] * 0.5) * 0.08;
  };

  const reset = () => {
    setCollected(false);
    disc.position.set(config.position[0], baseY, config.position[2]);
    disc.rotation.y = 0;
  };

  return {
    id: config.id,
    meshes,
    aggregates: [],
    update,
    reset,
    setCollected,
    dispose: () => disposeEntityResources(meshes, []),
  };
}

export function createCheckpointEntity(
  config: CheckpointConfig,
  ctx: BabylonEntityContext,
): CheckpointEntityHandle {
  const { scene, materials } = ctx;
  const meshes: Mesh[] = [];
  const [px, py, pz] = config.position;

  const padRing = CreateTorus(
    `checkpoint-ring-${config.id}`,
    {
      diameter: config.radius * 1.45,
      thickness: 0.14,
      tessellation: 24,
    },
    scene,
  );
  padRing.position.set(px, Math.max(0.06, py - 0.4), pz);
  padRing.material = materials.checkpointIdle;
  meshes.push(padRing);

  const beacon = CreateCylinder(
    `checkpoint-beacon-${config.id}`,
    {
      diameterTop: 0.04,
      diameterBottom: 0.52,
      height: 0.85,
      tessellation: 4,
    },
    scene,
  );
  beacon.position.set(px, py + 0.55, pz);
  beacon.material = materials.checkpointIdle;
  meshes.push(beacon);

  let reached = false;

  const setReached = (nextReached: boolean) => {
    reached = nextReached;
    const mat = reached ? materials.checkpointSafe : materials.checkpointIdle;
    padRing.material = mat;
    beacon.material = mat;
  };

  const update = (elapsedSec: number) => {
    if (beacon.isDisposed()) {
      return;
    }
    const speed = reached ? 2.6 : 1.0;
    const lift = reached ? 0.85 : 0.55;
    beacon.rotation.y = elapsedSec * speed;
    beacon.position.y = py + lift + Math.sin(elapsedSec * 2.5) * 0.07;
  };

  const reset = () => {
    setReached(false);
    beacon.position.set(px, py + 0.55, pz);
    beacon.rotation.y = 0;
  };

  return {
    id: config.id,
    meshes,
    aggregates: [],
    update,
    reset,
    setReached,
    dispose: () => disposeEntityResources(meshes, []),
  };
}

export function createGoalPortalEntity(
  config: GoalConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, materials } = ctx;
  const meshes: Mesh[] = [];
  const [px, py, pz] = config.position;

  const outerArch = CreateTorus(
    'goal-portal-outer',
    {
      diameter: config.radius * 2.1,
      thickness: 0.24,
      tessellation: 28,
    },
    scene,
  );
  outerArch.position.set(px, py + 0.4, pz);
  outerArch.rotation.x = Math.PI / 2;
  outerArch.material = materials.portalOuter;
  meshes.push(outerArch);

  const innerArch = CreateTorus(
    'goal-portal-inner',
    {
      diameter: config.radius * 1.65,
      thickness: 0.14,
      tessellation: 24,
    },
    scene,
  );
  innerArch.position.set(px, py + 0.4, pz);
  innerArch.rotation.x = Math.PI / 2;
  innerArch.material = materials.trackAccent;
  meshes.push(innerArch);

  const vortex = CreateDisc(
    'goal-portal-vortex',
    {
      radius: config.radius * 0.82,
      tessellation: 24,
    },
    scene,
  );
  vortex.position.set(px, py + 0.4, pz);
  vortex.material = materials.portalVortex;
  meshes.push(vortex);

  const update = (elapsedSec: number) => {
    if (vortex.isDisposed()) {
      return;
    }
    vortex.rotation.z = elapsedSec * 1.6;
    innerArch.rotation.z = -elapsedSec * 0.6;
  };

  return {
    id: 'goal-portal',
    meshes,
    aggregates: [],
    update,
    dispose: () => disposeEntityResources(meshes, []),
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
