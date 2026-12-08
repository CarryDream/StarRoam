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
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import {
  PhysicsMotionType,
  PhysicsPrestepType,
  PhysicsShapeType,
} from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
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
  type LaserObstacleConfig,
  type MovingPlatformConfig,
  type ObstacleConfig,
  type PlatformConfig,
  type PortalConfig,
  type RampPlatformConfig,
  type SpinnerObstacleConfig,
  type Vec3,
} from '@/game/contracts';
import {
  computeRampColliderSpec,
  evaluateLaserState,
  evaluateMovingPlatformTransform,
} from '@/game/systems';
import type { CoreAssetLibrary, InstantiatedAsset } from './CoreAssetLibrary';
import { EntityFactoryRegistry } from './EntityRegistry';
import { attachPortalVisualAnimator, type PortalAnimatorHandle } from './PortalAnimator';

export interface LevelSharedMaterials {
  dangerWarningRing: PBRMetallicRoughnessMaterial;
  movingGuideRail: PBRMetallicRoughnessMaterial;
  portalPadRing: PBRMetallicRoughnessMaterial;
  all: Material[];
}

export interface BabylonEntityContext {
  scene: Scene;
  havokPlugin: HavokPlugin;
  assets: CoreAssetLibrary;
  materials: LevelSharedMaterials;
  movingPlatformVelocities?: Map<PhysicsBody, Vec3>;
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

  const movingGuideRail = new PBRMetallicRoughnessMaterial('sr-moving-rail-mat', scene);
  movingGuideRail.baseColor = Color3.FromHexString(ART_PALETTE.edge);
  movingGuideRail.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(0.65);
  movingGuideRail.metallic = 0.2;
  movingGuideRail.roughness = 0.55;
  movingGuideRail.alpha = 0.42;

  const portalPadRing = new PBRMetallicRoughnessMaterial('sr-warp-pad-mat', scene);
  portalPadRing.baseColor = Color3.FromHexString('#B56BFF');
  portalPadRing.emissiveColor = Color3.FromHexString('#39DFFF').scale(0.95);
  portalPadRing.metallic = 0.3;
  portalPadRing.roughness = 0.4;
  portalPadRing.alpha = 0.85;

  return {
    dangerWarningRing,
    movingGuideRail,
    portalPadRing,
    all: [dangerWarningRing, movingGuideRail, portalPadRing],
  };
}

/**
 * 冻结纯静态实体层级（静态平台、斜坡与非动画装饰）的世界矩阵与包围盒同步，
 * 消除每帧数百个静止子网格的冗余矩阵求值与内置碰撞检查开销。
 * 严禁用于移动平台、旋转障碍、激光门、金币、检查点、传送门、浮动岛屿或主角球。
 */
export function freezeStaticEntityNodes(
  roots: readonly TransformNode[],
  meshes: readonly AbstractMesh[],
): void {
  const meshSet = new Set<TransformNode>(meshes);

  for (const root of roots) {
    if (root.isDisposed()) {
      continue;
    }
    root.computeWorldMatrix(true);
    for (const childNode of root.getChildTransformNodes(false)) {
      if (!childNode.isDisposed() && !meshSet.has(childNode)) {
        childNode.computeWorldMatrix(true);
      }
    }
  }

  for (const mesh of meshes) {
    if (mesh.isDisposed()) {
      continue;
    }
    mesh.freezeWorldMatrix();
    mesh.getBoundingInfo();
    mesh.doNotSyncBoundingInfo = true;
    mesh.checkCollisions = false;
    mesh.isPickable = false;
  }

  for (const root of roots) {
    if (root.isDisposed()) {
      continue;
    }
    if (!meshSet.has(root)) {
      root.freezeWorldMatrix();
    }
    for (const childNode of root.getChildTransformNodes(false)) {
      if (!childNode.isDisposed() && !meshSet.has(childNode)) {
        childNode.freezeWorldMatrix();
      }
    }
  }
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

  freezeStaticEntityNodes([collider], [collider, ...meshes]);

  return {
    id: config.id,
    meshes,
    aggregates,
    dispose: () => disposeEntityBundle(colliders, aggregates, instances),
  };
}

export function createRampPlatformEntity(
  config: RampPlatformConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, assets } = ctx;
  const [width, rise, depth] = config.size;
  const colliders: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const instances: InstantiatedAsset[] = [];
  const meshes: AbstractMesh[] = [];

  const spec = computeRampColliderSpec(config);
  const collider = CreateBox(
    `ramp-collider-${config.id}`,
    { width, height: spec.slabThickness, depth: spec.slopeLength },
    scene,
  );
  collider.position.set(
    spec.colliderCenter[0],
    spec.colliderCenter[1],
    spec.colliderCenter[2],
  );
  // 先绕本地 X 轴抬升（-slopeAngle 令 +Z 端升高），再绕世界 Y 轴旋转至 yaw 方向
  const yawQuat = Quaternion.RotationAxis(Vector3.Up(), config.yaw);
  const pitchQuat = Quaternion.RotationAxis(Vector3.Right(), -spec.slopeAngle);
  collider.rotationQuaternion = yawQuat.multiply(pitchQuat);
  collider.isVisible = false;
  collider.isPickable = false;
  colliders.push(collider);

  const aggregate = new PhysicsAggregate(
    collider,
    PhysicsShapeType.BOX,
    {
      mass: 0,
      friction: config.friction ?? 0.72,
      restitution: config.restitution ?? 0.04,
    },
    scene,
  );
  aggregates.push(aggregate);

  // 视觉 GLB 锚点严格对齐入口顶面高度 config.position[1] 与出口高度 config.position[1] + rise
  const visualAnchor = new TransformNode(`ramp-visual-anchor-${config.id}`, scene);
  visualAnchor.position.set(config.position[0], config.position[1], config.position[2]);
  visualAnchor.rotationQuaternion = yawQuat.clone();

  const scaleX = width / SCALE_STANDARDS.trackWidth;
  const scaleY = rise / 1.25;
  const scaleZ = depth / SCALE_STANDARDS.moduleLength;

  const inst = assets.instantiate(CORE_ASSET_IDS.platformRamp4m, `ramp_${config.id}`);
  inst.root.parent = visualAnchor;
  // platform-ramp-4m.glb 入口顶面位于本地 Y=0.25，故下移 -0.25 * scaleY 使其与平直甲板零台阶齐平
  inst.root.position.set(0, -0.25 * scaleY, 0);
  inst.root.scaling.set(scaleX, scaleY, scaleZ);
  instances.push(inst);
  meshes.push(...inst.meshes);

  freezeStaticEntityNodes([collider, visualAnchor], [collider, ...meshes]);

  return {
    id: config.id,
    meshes,
    aggregates,
    dispose: () => disposeEntityBundle(colliders, aggregates, instances, [visualAnchor]),
  };
}

export function createMovingPlatformEntity(
  config: MovingPlatformConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, havokPlugin, assets, materials, movingPlatformVelocities } = ctx;
  const [width, height, depth] = config.size;
  const colliders: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const instances: InstantiatedAsset[] = [];
  const meshes: AbstractMesh[] = [];

  const initialKin = evaluateMovingPlatformTransform(config, 0);

  const collider = CreateBox(
    `moving-collider-${config.id}`,
    { width, height, depth },
    scene,
  );
  collider.position.set(
    initialKin.position[0],
    initialKin.position[1],
    initialKin.position[2],
  );
  collider.rotationQuaternion = Quaternion.Identity();
  collider.isVisible = false;
  collider.isPickable = false;
  colliders.push(collider);

  const inst = assets.instantiate(CORE_ASSET_IDS.platformMoving4m, `moving_${config.id}`);
  inst.root.parent = collider;
  inst.root.position.set(0, 0, 0);
  inst.root.scaling.set(
    width / SCALE_STANDARDS.trackWidth,
    height / 0.5,
    depth / SCALE_STANDARDS.moduleLength,
  );
  instances.push(inst);
  meshes.push(...inst.meshes);

  // 可视化轨迹导轨：清晰提示移动平台往返方向与端点位置，降低盲跳风险
  const travelLen = Math.hypot(config.travel[0], config.travel[1], config.travel[2]);
  if (travelLen > 0.1) {
    const rail = CreateCylinder(
      `moving-guide-${config.id}`,
      { diameter: 0.11, height: travelLen * 2, tessellation: 8 },
      scene,
    );
    rail.position.set(config.position[0], config.position[1] - height * 0.65, config.position[2]);
    const dir = new Vector3(config.travel[0], config.travel[1], config.travel[2]).normalize();
    const up = Vector3.Up();
    const dot = Vector3.Dot(up, dir);
    if (dot < -0.999) {
      rail.rotationQuaternion = Quaternion.RotationAxis(Vector3.Right(), Math.PI);
    } else if (dot < 0.999) {
      const axis = Vector3.Cross(up, dir).normalize();
      rail.rotationQuaternion = Quaternion.RotationAxis(axis, Math.acos(Math.max(-1, Math.min(1, dot))));
    }
    rail.material = materials.movingGuideRail;
    rail.isPickable = false;
    colliders.push(rail);
    meshes.push(rail);
  }

  const aggregate = new PhysicsAggregate(
    collider,
    PhysicsShapeType.BOX,
    {
      mass: 0,
      friction: config.friction ?? 0.82,
      restitution: config.restitution ?? 0.04,
    },
    scene,
  );
  aggregate.body.setMotionType(PhysicsMotionType.ANIMATED);
  // 运动学平台由 update() 显式调用 setTargetTransform 驱动，必须禁用 pre-step，
  // 避免 executeStep() 用未更新的网格旧变换覆盖目标位姿（尤其在 reset() 之后导致卡死）
  aggregate.body.setPrestepType(PhysicsPrestepType.DISABLED);
  aggregates.push(aggregate);

  movingPlatformVelocities?.set(aggregate.body, [...initialKin.velocity]);

  const targetPos = new Vector3();
  const identityQuat = Quaternion.Identity();

  const update = (elapsedSec: number) => {
    const kin = evaluateMovingPlatformTransform(config, elapsedSec);
    targetPos.set(kin.position[0], kin.position[1], kin.position[2]);
    aggregate.body.setTargetTransform(targetPos, identityQuat);
    movingPlatformVelocities?.set(aggregate.body, kin.velocity);
  };

  const reset = () => {
    const body = aggregate.body;
    const kin0 = evaluateMovingPlatformTransform(config, 0);
    body.setPrestepType(PhysicsPrestepType.TELEPORT);
    collider.position.set(kin0.position[0], kin0.position[1], kin0.position[2]);
    collider.rotationQuaternion = Quaternion.Identity();
    collider.computeWorldMatrix(true);
    havokPlugin.setPhysicsBodyTransformation(body, collider);
    body.setLinearVelocity(Vector3.Zero());
    body.setAngularVelocity(Vector3.Zero());
    body.setPrestepType(PhysicsPrestepType.DISABLED);
    movingPlatformVelocities?.set(body, [...kin0.velocity]);
  };

  return {
    id: config.id,
    meshes,
    aggregates,
    update,
    reset,
    dispose: () => {
      movingPlatformVelocities?.delete(aggregate.body);
      disposeEntityBundle(colliders, aggregates, instances);
    },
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
  const deckFloorY = py - 0.55;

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
  // 旋转扫杆由 update() 显式调用 setTargetTransform 驱动，必须禁用 pre-step，
  // 否则 executeStep() 的 ACTION pre-step 会每帧用网格旧角度覆写目标角，导致重开后彻底停转
  armAggregate.body.setPrestepType(PhysicsPrestepType.DISABLED);
  aggregates.push(armAggregate);

  const pivotPos = new Vector3(px, py, pz);
  const targetQuat = new Quaternion();

  const update = (elapsedSec: number) => {
    const angle = config.initialAngle + config.angularSpeed * elapsedSec;
    Quaternion.RotationAxisToRef(Vector3.Up(), angle, targetQuat);
    armAggregate.body.setTargetTransform(pivotPos, targetQuat);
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
    body.setPrestepType(PhysicsPrestepType.DISABLED);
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

export function createLaserObstacleEntity(
  config: LaserObstacleConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, assets } = ctx;
  const colliders: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const instances: InstantiatedAsset[] = [];
  const meshes: AbstractMesh[] = [];

  const [px, py, pz] = config.position;
  const scaleX = config.width / 3.7;
  const scaleY = config.height / 1.7;
  const yawQuat = Quaternion.RotationAxis(Vector3.Up(), config.yaw);

  const rootAnchor = new TransformNode(`laser-anchor-${config.id}`, scene);
  rootAnchor.position.set(px, py, pz);
  rootAnchor.rotationQuaternion = yawQuat.clone();

  // 独立克隆材质，确保多道交错激光门各自独立切换安全/预警/激活状态
  const inst = assets.instantiate(CORE_ASSET_IDS.obstacleLaserGate, `laser_${config.id}`, {
    cloneMaterials: true,
    doNotInstantiate: true,
  });
  inst.root.parent = rootAnchor;
  inst.root.position.set(0, 0, 0);
  inst.root.scaling.set(scaleX, scaleY, 1);
  instances.push(inst);
  meshes.push(...inst.meshes);

  // 左右金属立柱静态碰撞体，防止能量球穿墙绕过
  const pylonOffsetX = 1.85 * scaleX;
  const cosY = Math.cos(config.yaw);
  const sinY = Math.sin(config.yaw);
  for (const side of [-1, 1] as const) {
    const lx = side * pylonOffsetX;
    // Babylon 左手系绕 +Y 旋转 (lx, 0, 0) -> (lx*cos, 0, -lx*sin)
    const wx = px + lx * cosY;
    const wz = pz - lx * sinY;
    const pylonCol = CreateBox(
      `laser-pylon-collider-${config.id}-${side < 0 ? 'l' : 'r'}`,
      { width: 0.52 * scaleX, height: config.height, depth: 0.6 },
      scene,
    );
    pylonCol.position.set(wx, py + config.height * 0.5, wz);
    pylonCol.rotationQuaternion = yawQuat.clone();
    pylonCol.isVisible = false;
    pylonCol.isPickable = false;
    colliders.push(pylonCol);
    aggregates.push(
      new PhysicsAggregate(
        pylonCol,
        PhysicsShapeType.BOX,
        { mass: 0, friction: 0.5, restitution: 0.25 },
        scene,
      ),
    );
  }

  const beamMeshes = inst.meshes.filter((m) => m.name.includes('laser_beam'));
  const beamMaterials = inst.ownedMaterials.filter(
    (m): m is PBRMaterial => m instanceof PBRMaterial && m.name.includes('laser_beam'),
  );
  const warnMaterials = inst.ownedMaterials.filter(
    (m): m is PBRMaterial => m instanceof PBRMaterial && m.name.includes('laser_warning'),
  );

  const dangerColor = Color3.FromHexString(ART_PALETTE.danger);
  const warningColor = Color3.FromHexString('#FFB84D');
  const safeBeaconColor = Color3.FromHexString('#2E4A66');

  const applyLaserVisual = (elapsedSec: number, reducedMotion = false) => {
    const state = evaluateLaserState(config, elapsedSec);

    if (state.phase === 'off') {
      for (const beam of beamMeshes) {
        beam.setEnabled(false);
      }
      for (const mat of beamMaterials) {
        mat.albedoColor = safeBeaconColor;
        mat.emissiveColor = safeBeaconColor;
        mat.emissiveIntensity = 0.25;
      }
      for (const mat of warnMaterials) {
        mat.emissiveIntensity = 0.45;
      }
      return;
    }

    if (state.phase === 'warning') {
      // 琥珀色细光束提前预警（减动效模式下平稳渐变，无高对比频闪）
      const pulse = reducedMotion
        ? 0.85
        : 0.72 + 0.28 * Math.sin(state.phaseProgress * Math.PI * 4);
      for (const beam of beamMeshes) {
        beam.setEnabled(true);
        beam.scaling.set(1, 0.36, 0.36);
      }
      for (const mat of beamMaterials) {
        mat.albedoColor = warningColor;
        mat.emissiveColor = warningColor;
        mat.emissiveIntensity = 1.15 * pulse;
      }
      for (const mat of warnMaterials) {
        mat.emissiveIntensity = 1.65;
      }
      return;
    }

    // ACTIVE 危险态：全粗度高饱和猩红光幕
    for (const beam of beamMeshes) {
      beam.setEnabled(true);
      beam.scaling.set(1, 1, 1);
    }
    for (const mat of beamMaterials) {
      mat.albedoColor = dangerColor;
      mat.emissiveColor = dangerColor;
      mat.emissiveIntensity = 1.75;
    }
    for (const mat of warnMaterials) {
      mat.emissiveIntensity = 1.35;
    }
  };

  applyLaserVisual(0, false);

  return {
    id: config.id,
    meshes,
    aggregates,
    update: (elapsedSec, reducedMotion) => applyLaserVisual(elapsedSec, reducedMotion),
    reset: () => applyLaserVisual(0, false),
    dispose: () => disposeEntityBundle(colliders, aggregates, instances, [rootAnchor]),
  };
}

export function createWarpPortalEntity(
  config: PortalConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle {
  const { scene, assets, materials } = ctx;
  const colliders: Mesh[] = [];
  const instances: InstantiatedAsset[] = [];
  const meshes: AbstractMesh[] = [];
  const animators: PortalAnimatorHandle[] = [];

  const scale = config.radius / 1.5;
  const warpCyan = Color3.FromHexString(ART_PALETTE.edge);
  const warpViolet = Color3.FromHexString('#B56BFF');

  const mountPortalFrame = (pos: Vec3, yaw: number, tag: string, isEntry: boolean) => {
    const inst = assets.instantiate(CORE_ASSET_IDS.portalGoal, `warp_${config.id}_${tag}`, {
      cloneMaterials: true,
      doNotInstantiate: true,
    });
    inst.root.position.set(pos[0], pos[1] - 1.1, pos[2]);
    inst.root.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), yaw);
    inst.root.scaling.set(scale, scale, scale);

    // 将中继传送门着色为青紫跃迁色，与金色/星蓝终点星门在视觉上明确区分
    for (const mat of inst.ownedMaterials) {
      if (!(mat instanceof PBRMaterial)) {
        continue;
      }
      if (mat.name.includes('portal_vortex')) {
        mat.emissiveColor = isEntry ? warpCyan : warpViolet;
        mat.emissiveIntensity = 1.35;
      } else if (mat.name.includes('glow') || mat.name.includes('ring') || mat.name.includes('cyan')) {
        mat.emissiveColor = isEntry ? warpCyan : warpViolet;
        mat.emissiveIntensity = 1.3;
      }
    }

    const animator = attachPortalVisualAnimator(scene, inst, {
      idPrefix: `warp_${config.id}_${tag}`,
      primaryHex: isEntry ? ART_PALETTE.edge : '#B56BFF',
      secondaryHex: isEntry ? '#8CEBFF' : ART_PALETTE.edge,
      vortexSpeed: isEntry ? 2.1 : -2.1,
      enableParticles: true,
    });
    animators.push(animator);
    instances.push(inst);
    meshes.push(...inst.meshes, ...animator.extraMeshes);
  };

  mountPortalFrame(config.position, config.yaw, 'in', true);

  let targetPadRing: Mesh | null = null;
  if (config.bidirectional) {
    mountPortalFrame(config.target, config.targetYaw, 'out', false);
  } else {
    // 单向传送落点显示清晰的发光接收光环，避免误以为是入口
    const padRing = CreateTorus(
      `warp-target-pad-${config.id}`,
      { diameter: config.radius * 1.9, thickness: 0.1, tessellation: 28 },
      scene,
    );
    padRing.position.set(config.target[0], config.target[1] - 0.85, config.target[2]);
    padRing.material = materials.portalPadRing;
    padRing.isPickable = false;
    colliders.push(padRing);
    meshes.push(padRing);
    targetPadRing = padRing;
  }

  return {
    id: config.id,
    meshes,
    aggregates: [],
    update: (elapsedSec, reducedMotion = false) => {
      for (const animator of animators) {
        animator.update(elapsedSec, reducedMotion);
      }
      if (targetPadRing && !targetPadRing.isDisposed()) {
        if (reducedMotion) {
          targetPadRing.scaling.set(1, 1, 1);
        } else {
          const padPulse = 1 + Math.sin(elapsedSec * 2.8) * 0.045;
          targetPadRing.scaling.set(padPulse, 1, padPulse);
        }
      }
    },
    reset: () => {
      if (targetPadRing && !targetPadRing.isDisposed()) {
        targetPadRing.scaling.set(1, 1, 1);
      }
    },
    dispose: () => {
      for (const animator of animators) {
        animator.dispose();
      }
      disposeEntityBundle(colliders, [], instances);
    },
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
  const floorY = py - 0.5;

  const inst = assets.instantiate(CORE_ASSET_IDS.checkpointBeacon, `checkpoint_${config.id}`, {
    cloneMaterials: true,
    doNotInstantiate: true,
  });
  inst.root.position.set(px, floorY, pz);

  const CHECKPOINT_HOLO_PIVOT_Y = 0.96;
  const holoMesh = inst.meshes.find((m) => m.name.includes('checkpoint_holo_emblem')) ?? null;
  const holoBaseY = holoMesh ? holoMesh.position.y : 0;
  if (holoMesh) {
    // glTF 网格默认带有非空 rotationQuaternion，必须清空后 rotation.y 才会生效
    holoMesh.rotationQuaternion = null;
    holoMesh.setPivotPoint(new Vector3(0, CHECKPOINT_HOLO_PIVOT_Y, 0));
  }

  const idleAlbedo = Color3.FromHexString('#26648E');
  const idleEmissive = Color3.FromHexString(ART_PALETTE.edge);
  const safeAlbedo = Color3.FromHexString('#12A865');
  const safeEmissive = Color3.FromHexString(ART_PALETTE.safe);

  let reached = false;
  let lastElapsedSec: number | null = null;
  let holoAngle = 0;
  let currentSpinSpeed = 0.85;
  let activationPulseAge = -1;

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
    const justActivated = !reached && nextReached;
    reached = nextReached;
    if (justActivated) {
      activationPulseAge = 0;
    } else if (!nextReached) {
      activationPulseAge = -1;
    }
    applyVisualState(reached);
  };

  const update = (elapsedSec: number, reducedMotion = false) => {
    if (!holoMesh || holoMesh.isDisposed()) {
      return;
    }
    const dt =
      lastElapsedSec === null ? 1 / 60 : Math.max(0, Math.min(0.1, elapsedSec - lastElapsedSec));
    lastElapsedSec = elapsedSec;

    const targetSpinSpeed = reducedMotion
      ? reached
        ? 0.45
        : 0.22
      : reached
        ? 1.75
        : 0.85;
    // 平滑插值转速并积分角度，激活加速时绝无角度跳变
    const speedBlend = 1 - Math.exp(-5.5 * dt);
    currentSpinSpeed += (targetSpinSpeed - currentSpinSpeed) * speedBlend;
    holoAngle = (holoAngle + currentSpinSpeed * dt) % (Math.PI * 2);
    holoMesh.rotation.y = holoAngle;

    if (reducedMotion) {
      holoMesh.position.y = holoBaseY;
    } else {
      const bobSpeed = reached ? 3.2 : 2.1;
      holoMesh.position.y = holoBaseY + Math.sin(elapsedSec * bobSpeed) * 0.07;
    }

    let scale = reached ? 1.04 : 1.0;
    if (activationPulseAge >= 0) {
      const pulseDuration = reducedMotion ? 0.35 : 0.65;
      activationPulseAge += dt;
      if (activationPulseAge >= pulseDuration) {
        activationPulseAge = -1;
      } else {
        const u = activationPulseAge / pulseDuration;
        const amp = reducedMotion ? 0.08 : 0.22;
        scale += Math.sin(u * Math.PI) * amp * (1 - u * 0.3);
      }
    } else if (reached && !reducedMotion) {
      scale += Math.sin(elapsedSec * 3.2) * 0.025;
    }
    holoMesh.scaling.set(scale, scale, scale);
  };

  const reset = () => {
    setReached(false);
    lastElapsedSec = null;
    holoAngle = 0;
    currentSpinSpeed = 0.85;
    activationPulseAge = -1;
    if (holoMesh && !holoMesh.isDisposed()) {
      holoMesh.position.y = holoBaseY;
      holoMesh.rotation.y = 0;
      holoMesh.scaling.set(1, 1, 1);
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
  const { scene, assets } = ctx;
  const [px, py, pz] = config.position;
  const floorY = py - 1.1;
  const scale = config.radius / 1.5;

  const inst = assets.instantiate(CORE_ASSET_IDS.portalGoal, 'goal_portal', {
    cloneMaterials: true,
    doNotInstantiate: true,
  });
  inst.root.position.set(px, floorY, pz);
  inst.root.scaling.set(scale, scale, scale);

  const animator = attachPortalVisualAnimator(scene, inst, {
    idPrefix: 'goal_portal',
    primaryHex: ART_PALETTE.edge,
    secondaryHex: '#D85BFF',
    vortexSpeed: 1.65,
    enableParticles: true,
  });

  return {
    id: 'goal-portal',
    meshes: [...inst.meshes, ...animator.extraMeshes],
    aggregates: [],
    update: (elapsedSec, reducedMotion = false) => {
      animator.update(elapsedSec, reducedMotion);
    },
    dispose: () => {
      animator.dispose();
      inst.dispose();
    },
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
    for (const mesh of inst.meshes) {
      mesh.checkCollisions = false;
    }
    update = (elapsedSec: number, reducedMotion = false) => {
      if (reducedMotion || inst.root.isDisposed()) {
        return;
      }
      inst.root.position.y = baseY + Math.sin(elapsedSec * 0.75 + phase) * 0.32;
    };
  } else {
    freezeStaticEntityNodes([inst.root], inst.meshes);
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
  registry.register('box', (cfg, ctx) =>
    createBoxPlatformEntity(cfg as BoxPlatformConfig, ctx),
  );
  registry.register('ramp', (cfg, ctx) =>
    createRampPlatformEntity(cfg as RampPlatformConfig, ctx),
  );
  registry.register('moving', (cfg, ctx) =>
    createMovingPlatformEntity(cfg as MovingPlatformConfig, ctx),
  );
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
  registry.register('spinner', (cfg, ctx) =>
    createSpinnerObstacleEntity(cfg as SpinnerObstacleConfig, ctx),
  );
  registry.register('laser', (cfg, ctx) =>
    createLaserObstacleEntity(cfg as LaserObstacleConfig, ctx),
  );
  return registry;
}
