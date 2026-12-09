import { Constants } from '@babylonjs/core/Engines/constants';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { PBRMetallicRoughnessMaterial } from '@babylonjs/core/Materials/PBR/pbrMetallicRoughnessMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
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
  type BoostPadConfig,
  type BoxPlatformConfig,
  type BumperObstacleConfig,
  type CheckpointConfig,
  type CoinConfig,
  type CollapsingPlatformConfig,
  type CollapsingPlatformPhase,
  type DecorationConfig,
  type GoalConfig,
  type GuardrailSideMode,
  type JumpPadConfig,
  type LaserObstacleConfig,
  type MovingPlatformConfig,
  type ObstacleConfig,
  type PadConfig,
  type PlatformConfig,
  type PortalConfig,
  type PowerupConfig,
  type PowerupKind,
  type RampPlatformConfig,
  type SpinnerObstacleConfig,
  type Vec3,
} from '@/game/contracts';
import {
  computeRampColliderSpec,
  evaluateLaserState,
  evaluateMovingPlatformTransform,
  normalizeDirection2D,
} from '@/game/systems';
import type { CoreAssetLibrary, InstantiatedAsset } from './CoreAssetLibrary';
import { EntityFactoryRegistry } from './EntityRegistry';
import { attachPortalVisualAnimator, type PortalAnimatorHandle } from './PortalAnimator';

export interface LevelSharedMaterials {
  dangerWarningRing: PBRMetallicRoughnessMaterial;
  movingGuideRail: PBRMetallicRoughnessMaterial;
  portalPadRing: PBRMetallicRoughnessMaterial;
  guardrailRibbon: StandardMaterial;
  guardrailTopRail: PBRMetallicRoughnessMaterial;
  guardrailPost: PBRMetallicRoughnessMaterial;
  padDeckFrame: PBRMetallicRoughnessMaterial;
  jumpPadOuterRing: PBRMetallicRoughnessMaterial;
  jumpPadInnerRing: PBRMetallicRoughnessMaterial;
  bumperCore: PBRMetallicRoughnessMaterial;
  bumperRingGold: PBRMetallicRoughnessMaterial;
  collapsingFrame: PBRMetallicRoughnessMaterial;
  powerupMagnetGold: PBRMetallicRoughnessMaterial;
  powerupMagnetField: StandardMaterial;
  powerupShieldCyan: PBRMetallicRoughnessMaterial;
  powerupShieldCore: StandardMaterial;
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
  setVisualPosition?: (position: Vec3) => void;
  getVisualPosition?: () => Vec3;
}

export interface PowerupEntityHandle extends LevelEntityHandle {
  readonly type: PowerupKind;
  readonly position: Vec3;
  setCollected: (collected: boolean) => void;
}

export interface CheckpointEntityHandle extends LevelEntityHandle {
  readonly position: Vec3;
  setReached: (reached: boolean) => void;
}

export interface CollapsingPlatformEntityHandle extends LevelEntityHandle {
  syncPhase: (
    phase: CollapsingPlatformPhase,
    phaseProgress: number,
    reducedMotion?: boolean,
  ) => void;
  setAssistGuardrails: (enabled: boolean) => void;
}

export interface BumperEntityHandle extends LevelEntityHandle {
  readonly position: Vec3;
  triggerPulse: () => void;
}

export interface PadEntityHandle extends LevelEntityHandle {
  readonly position: Vec3;
  triggerFeedback: () => void;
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

  const guardrailRibbon = new StandardMaterial('sr-guardrail-ribbon-mat', scene);
  guardrailRibbon.disableLighting = true;
  guardrailRibbon.diffuseColor = Color3.Black();
  guardrailRibbon.specularColor = Color3.Black();
  guardrailRibbon.emissiveColor = Color3.FromHexString('#39DFFF');
  guardrailRibbon.alpha = 0.28;
  guardrailRibbon.alphaMode = Constants.ALPHA_ADD;
  guardrailRibbon.backFaceCulling = false;
  guardrailRibbon.disableDepthWrite = true;

  const guardrailTopRail = new PBRMetallicRoughnessMaterial('sr-guardrail-top-mat', scene);
  guardrailTopRail.baseColor = Color3.FromHexString('#6CF0FF');
  guardrailTopRail.emissiveColor = Color3.FromHexString('#39DFFF').scale(1.3);
  guardrailTopRail.metallic = 0.25;
  guardrailTopRail.roughness = 0.28;

  const guardrailPost = new PBRMetallicRoughnessMaterial('sr-guardrail-post-mat', scene);
  guardrailPost.baseColor = Color3.FromHexString('#1D2B4C');
  guardrailPost.emissiveColor = Color3.FromHexString('#39DFFF').scale(0.18);
  guardrailPost.metallic = 0.85;
  guardrailPost.roughness = 0.28;

  const padDeckFrame = new PBRMetallicRoughnessMaterial('sr-pad-frame-mat', scene);
  padDeckFrame.baseColor = Color3.FromHexString('#111C38');
  padDeckFrame.emissiveColor = Color3.FromHexString('#1E3468').scale(0.35);
  padDeckFrame.metallic = 0.82;
  padDeckFrame.roughness = 0.34;

  const jumpPadOuterRing = new PBRMetallicRoughnessMaterial('sr-jump-pad-outer-mat', scene);
  jumpPadOuterRing.baseColor = Color3.FromHexString(ART_PALETTE.safe);
  jumpPadOuterRing.emissiveColor = Color3.FromHexString(ART_PALETTE.safe).scale(1.25);
  jumpPadOuterRing.metallic = 0.25;
  jumpPadOuterRing.roughness = 0.3;

  const jumpPadInnerRing = new PBRMetallicRoughnessMaterial('sr-jump-pad-inner-mat', scene);
  jumpPadInnerRing.baseColor = Color3.FromHexString(ART_PALETTE.edge);
  jumpPadInnerRing.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(1.35);
  jumpPadInnerRing.metallic = 0.2;
  jumpPadInnerRing.roughness = 0.25;

  const bumperCore = new PBRMetallicRoughnessMaterial('sr-bumper-core-mat', scene);
  bumperCore.baseColor = Color3.FromHexString('#FF4FD8');
  bumperCore.emissiveColor = Color3.FromHexString('#FF4FD8').scale(1.35);
  bumperCore.metallic = 0.28;
  bumperCore.roughness = 0.24;

  const bumperRingGold = new PBRMetallicRoughnessMaterial('sr-bumper-ring-gold-mat', scene);
  bumperRingGold.baseColor = Color3.FromHexString(ART_PALETTE.reward);
  bumperRingGold.emissiveColor = Color3.FromHexString(ART_PALETTE.reward).scale(1.25);
  bumperRingGold.metallic = 0.55;
  bumperRingGold.roughness = 0.22;

  const collapsingFrame = new PBRMetallicRoughnessMaterial('sr-collapsing-frame-mat', scene);
  collapsingFrame.baseColor = Color3.FromHexString('#6CF0FF');
  collapsingFrame.emissiveColor = Color3.FromHexString('#4BE4FF').scale(1.05);
  collapsingFrame.metallic = 0.3;
  collapsingFrame.roughness = 0.32;

  const powerupMagnetGold = new PBRMetallicRoughnessMaterial('sr-powerup-magnet-gold-mat', scene);
  powerupMagnetGold.baseColor = Color3.FromHexString(ART_PALETTE.reward);
  powerupMagnetGold.emissiveColor = Color3.FromHexString('#FFB833').scale(1.35);
  powerupMagnetGold.metallic = 0.6;
  powerupMagnetGold.roughness = 0.2;

  const powerupMagnetField = new StandardMaterial('sr-powerup-magnet-field-mat', scene);
  powerupMagnetField.disableLighting = true;
  powerupMagnetField.emissiveColor = Color3.FromHexString(ART_PALETTE.reward);
  powerupMagnetField.alpha = 0.68;
  powerupMagnetField.alphaMode = Constants.ALPHA_ADD;
  powerupMagnetField.backFaceCulling = false;

  const powerupShieldCyan = new PBRMetallicRoughnessMaterial('sr-powerup-shield-cyan-mat', scene);
  powerupShieldCyan.baseColor = Color3.FromHexString(ART_PALETTE.edge);
  powerupShieldCyan.emissiveColor = Color3.FromHexString(ART_PALETTE.edge).scale(1.4);
  powerupShieldCyan.metallic = 0.35;
  powerupShieldCyan.roughness = 0.22;

  const powerupShieldCore = new StandardMaterial('sr-powerup-shield-core-mat', scene);
  powerupShieldCore.disableLighting = true;
  powerupShieldCore.emissiveColor = Color3.FromHexString('#7EF2FF');
  powerupShieldCore.alpha = 0.42;
  powerupShieldCore.alphaMode = Constants.ALPHA_ADD;
  powerupShieldCore.backFaceCulling = false;

  return {
    dangerWarningRing,
    movingGuideRail,
    portalPadRing,
    guardrailRibbon,
    guardrailTopRail,
    guardrailPost,
    padDeckFrame,
    jumpPadOuterRing,
    jumpPadInnerRing,
    bumperCore,
    bumperRingGold,
    collapsingFrame,
    powerupMagnetGold,
    powerupMagnetField,
    powerupShieldCyan,
    powerupShieldCore,
    all: [
      dangerWarningRing,
      movingGuideRail,
      portalPadRing,
      guardrailRibbon,
      guardrailTopRail,
      guardrailPost,
      padDeckFrame,
      jumpPadOuterRing,
      jumpPadInnerRing,
      bumperCore,
      bumperRingGold,
      collapsingFrame,
      powerupMagnetGold,
      powerupMagnetField,
      powerupShieldCyan,
      powerupShieldCore,
    ],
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

const GUARDRAIL_WALL_THICKNESS = 0.22;
const GUARDRAIL_WALL_HEIGHT = 0.78;
const GUARDRAIL_RIBBON_HEIGHT = 0.44;
const GUARDRAIL_TOP_RAIL_Y = 0.53;
const GUARDRAIL_EDGE_INSET = 0.04;
const COLLAPSED_HIDE_OFFSET_Y = -500;

interface GuardrailColliderEntry {
  mesh: Mesh;
  aggregate: PhysicsAggregate;
  localOffset: Vector3;
  baseWorldPos: Vector3;
  baseWorldQuat: Quaternion;
}

interface GuardrailBundle {
  readonly visualRoot: TransformNode;
  readonly visualMeshes: AbstractMesh[];
  readonly colliderEntries: GuardrailColliderEntry[];
  readonly aggregates: PhysicsAggregate[];
  setCollapsed: (collapsed: boolean, havokPlugin: HavokPlugin) => void;
  updateDynamicTransform: (centerPos: Vec3, orientation: Quaternion) => void;
  resetDynamicTransform: (centerPos: Vec3, orientation: Quaternion, havokPlugin: HavokPlugin) => void;
  dispose: () => void;
}

function resolveGuardrailSides(mode: GuardrailSideMode): ReadonlyArray<-1 | 1> {
  if (mode === 'both') {
    return [-1, 1];
  }
  if (mode === 'left') {
    return [-1];
  }
  if (mode === 'right') {
    return [1];
  }
  return [];
}

/**
 * 可复用赛道边缘全息能量护轨构建器：
 * - 视觉层：低矮半透明电青能量光带（~0.55m）+ 发光顶轨 + 发光护沿底带 + 金属起止/中段立柱
 * - 物理层：紧贴平台外沿的真实 Havok BOX 侧墙碰撞体（厚 0.22m、高 0.78m、弹性 0.32、低摩擦 0.06）
 */
function createGuardrailBundle(params: {
  idPrefix: string;
  centerPosition: Vec3;
  orientation: Quaternion;
  width: number;
  length: number;
  deckTopOffsetY: number;
  sideMode: GuardrailSideMode;
  ctx: BabylonEntityContext;
  freezeStatic: boolean;
  animated?: boolean;
}): GuardrailBundle | null {
  const sides = resolveGuardrailSides(params.sideMode);
  if (sides.length === 0) {
    return null;
  }

  const { scene, materials } = params.ctx;
  const visualRoot = new TransformNode(`guardrail-root-${params.idPrefix}`, scene);
  visualRoot.position.set(
    params.centerPosition[0],
    params.centerPosition[1],
    params.centerPosition[2],
  );
  visualRoot.rotationQuaternion = params.orientation.clone();

  const visualMeshes: AbstractMesh[] = [];
  const colliderEntries: GuardrailColliderEntry[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const centerVec = new Vector3(
    params.centerPosition[0],
    params.centerPosition[1],
    params.centerPosition[2],
  );

  const postCount = Math.max(2, Math.min(9, Math.round(params.length / 4.5) + 1));
  const postHalfSpan = Math.max(0.05, params.length * 0.5 - 0.14);

  for (const side of sides) {
    const tag = side < 0 ? 'l' : 'r';
    const localX = side * Math.max(0.25, params.width * 0.5 - GUARDRAIL_EDGE_INSET);

    // 1. 物理侧墙碰撞体（置于世界坐标，确保静态/动态/斜坡 Havok 刚体 100% 精准对齐）
    const localColliderOffset = new Vector3(
      localX,
      params.deckTopOffsetY + GUARDRAIL_WALL_HEIGHT * 0.5,
      0,
    );
    const rotatedOffset = new Vector3();
    localColliderOffset.rotateByQuaternionToRef(params.orientation, rotatedOffset);
    const worldColliderPos = centerVec.add(rotatedOffset);

    const colMesh = CreateBox(
      `guardrail-collider-${params.idPrefix}-${tag}`,
      {
        width: GUARDRAIL_WALL_THICKNESS,
        height: GUARDRAIL_WALL_HEIGHT,
        depth: params.length,
      },
      scene,
    );
    colMesh.position.copyFrom(worldColliderPos);
    colMesh.rotationQuaternion = params.orientation.clone();
    colMesh.isVisible = false;
    colMesh.isPickable = false;

    const aggregate = new PhysicsAggregate(
      colMesh,
      PhysicsShapeType.BOX,
      {
        mass: 0,
        restitution: 0.32,
        friction: 0.06,
      },
      scene,
    );
    if (params.animated) {
      aggregate.body.setMotionType(PhysicsMotionType.ANIMATED);
      aggregate.body.setPrestepType(PhysicsPrestepType.DISABLED);
    }
    aggregates.push(aggregate);
    colliderEntries.push({
      mesh: colMesh,
      aggregate,
      localOffset: localColliderOffset,
      baseWorldPos: worldColliderPos.clone(),
      baseWorldQuat: params.orientation.clone(),
    });

    // 2. 全息半透明能量护栏带
    const ribbon = CreateBox(
      `guardrail-ribbon-${params.idPrefix}-${tag}`,
      {
        width: 0.04,
        height: GUARDRAIL_RIBBON_HEIGHT,
        depth: Math.max(0.2, params.length - 0.12),
      },
      scene,
    );
    ribbon.parent = visualRoot;
    ribbon.position.set(localX, params.deckTopOffsetY + 0.28, 0);
    ribbon.material = materials.guardrailRibbon;
    ribbon.isPickable = false;
    visualMeshes.push(ribbon);

    // 3. 高亮电青顶部能量导轨
    const topRail = CreateBox(
      `guardrail-top-${params.idPrefix}-${tag}`,
      {
        width: 0.085,
        height: 0.065,
        depth: params.length,
      },
      scene,
    );
    topRail.parent = visualRoot;
    topRail.position.set(localX, params.deckTopOffsetY + GUARDRAIL_TOP_RAIL_Y, 0);
    topRail.material = materials.guardrailTopRail;
    topRail.isPickable = false;
    visualMeshes.push(topRail);

    // 4. 护沿发光底座灯带
    const baseRail = CreateBox(
      `guardrail-base-${params.idPrefix}-${tag}`,
      {
        width: 0.11,
        height: 0.055,
        depth: params.length,
      },
      scene,
    );
    baseRail.parent = visualRoot;
    baseRail.position.set(localX, params.deckTopOffsetY + 0.03, 0);
    baseRail.material = materials.guardrailTopRail;
    baseRail.isPickable = false;
    visualMeshes.push(baseRail);

    // 5. 金属起止与中段立柱
    for (let i = 0; i < postCount; i += 1) {
      const ratio = postCount === 1 ? 0.5 : i / (postCount - 1);
      const localZ = -postHalfSpan + ratio * postHalfSpan * 2;
      const post = CreateBox(
        `guardrail-post-${params.idPrefix}-${tag}-${i}`,
        {
          width: 0.14,
          height: 0.57,
          depth: 0.16,
        },
        scene,
      );
      post.parent = visualRoot;
      post.position.set(localX, params.deckTopOffsetY + 0.285, localZ);
      post.material = materials.guardrailPost;
      post.isPickable = false;
      visualMeshes.push(post);
    }
  }

  if (params.freezeStatic) {
    freezeStaticEntityNodes(
      [visualRoot],
      [...visualMeshes, ...colliderEntries.map((entry) => entry.mesh)],
    );
  }

  const rotatedScratch = new Vector3();
  const targetScratch = new Vector3();

  const setCollapsed = (collapsed: boolean, havokPlugin: HavokPlugin) => {
    visualRoot.setEnabled(!collapsed);
    for (const entry of colliderEntries) {
      const body = entry.aggregate.body;
      body.setPrestepType(PhysicsPrestepType.TELEPORT);
      entry.mesh.position.set(
        entry.baseWorldPos.x,
        collapsed ? entry.baseWorldPos.y + COLLAPSED_HIDE_OFFSET_Y : entry.baseWorldPos.y,
        entry.baseWorldPos.z,
      );
      entry.mesh.rotationQuaternion = entry.baseWorldQuat.clone();
      entry.mesh.computeWorldMatrix(true);
      havokPlugin.setPhysicsBodyTransformation(body, entry.mesh);
      body.setLinearVelocity(Vector3.Zero());
      body.setAngularVelocity(Vector3.Zero());
      body.setPrestepType(PhysicsPrestepType.DISABLED);
    }
  };

  const updateDynamicTransform = (centerPos: Vec3, orientation: Quaternion) => {
    visualRoot.position.set(centerPos[0], centerPos[1], centerPos[2]);
    visualRoot.rotationQuaternion = orientation.clone();
    for (const entry of colliderEntries) {
      entry.localOffset.rotateByQuaternionToRef(orientation, rotatedScratch);
      targetScratch.set(
        centerPos[0] + rotatedScratch.x,
        centerPos[1] + rotatedScratch.y,
        centerPos[2] + rotatedScratch.z,
      );
      entry.aggregate.body.setTargetTransform(targetScratch, orientation);
    }
  };

  const resetDynamicTransform = (
    centerPos: Vec3,
    orientation: Quaternion,
    havokPlugin: HavokPlugin,
  ) => {
    visualRoot.position.set(centerPos[0], centerPos[1], centerPos[2]);
    visualRoot.rotationQuaternion = orientation.clone();
    for (const entry of colliderEntries) {
      entry.localOffset.rotateByQuaternionToRef(orientation, rotatedScratch);
      const body = entry.aggregate.body;
      body.setPrestepType(PhysicsPrestepType.TELEPORT);
      entry.mesh.position.set(
        centerPos[0] + rotatedScratch.x,
        centerPos[1] + rotatedScratch.y,
        centerPos[2] + rotatedScratch.z,
      );
      entry.mesh.rotationQuaternion = orientation.clone();
      entry.mesh.computeWorldMatrix(true);
      havokPlugin.setPhysicsBodyTransformation(body, entry.mesh);
      body.setLinearVelocity(Vector3.Zero());
      body.setAngularVelocity(Vector3.Zero());
      body.setPrestepType(PhysicsPrestepType.DISABLED);
    }
  };

  const dispose = () => {
    for (const agg of aggregates) {
      agg.dispose();
    }
    for (const mesh of visualMeshes) {
      if (!mesh.isDisposed()) {
        mesh.dispose(false, false);
      }
    }
    if (!visualRoot.isDisposed()) {
      visualRoot.dispose(false, false);
    }
    for (const entry of colliderEntries) {
      if (!entry.mesh.isDisposed()) {
        entry.mesh.dispose(false, false);
      }
    }
  };

  return {
    visualRoot,
    visualMeshes,
    colliderEntries,
    aggregates,
    setCollapsed,
    updateDynamicTransform,
    resetDynamicTransform,
    dispose,
  };
}

/**
 * 为辅助护轨开关动态创建独立叠加层（用于 box / ramp 平台 mid-run 无状态重置热切换）
 */
export function createAssistGuardrailEntity(
  config: BoxPlatformConfig | RampPlatformConfig,
  ctx: BabylonEntityContext,
): LevelEntityHandle | null {
  if ((config.guardrails ?? 'none') !== 'none') {
    return null;
  }

  let bundle: GuardrailBundle | null = null;
  if (config.type === 'box') {
    const orientation = config.rotation
      ? Quaternion.FromEulerAngles(config.rotation[0], config.rotation[1], config.rotation[2])
      : Quaternion.Identity();
    bundle = createGuardrailBundle({
      idPrefix: `assist-${config.id}`,
      centerPosition: config.position,
      orientation,
      width: config.size[0],
      length: config.size[2],
      deckTopOffsetY: config.size[1] * 0.5,
      sideMode: 'both',
      ctx,
      freezeStatic: true,
    });
  } else {
    const spec = computeRampColliderSpec(config);
    const yawQuat = Quaternion.RotationAxis(Vector3.Up(), config.yaw);
    const pitchQuat = Quaternion.RotationAxis(Vector3.Right(), -spec.slopeAngle);
    const orientation = yawQuat.multiply(pitchQuat);
    bundle = createGuardrailBundle({
      idPrefix: `assist-${config.id}`,
      centerPosition: spec.colliderCenter,
      orientation,
      width: config.size[0],
      length: spec.slopeLength,
      deckTopOffsetY: spec.slabThickness * 0.5,
      sideMode: 'both',
      ctx,
      freezeStatic: true,
    });
  }

  if (!bundle) {
    return null;
  }

  return {
    id: `assist-guardrail-${config.id}`,
    meshes: [...bundle.visualMeshes],
    aggregates: [...bundle.aggregates],
    dispose: () => bundle.dispose(),
  };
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

  const orientation = config.rotation
    ? Quaternion.FromEulerAngles(config.rotation[0], config.rotation[1], config.rotation[2])
    : Quaternion.Identity();

  const collider = CreateBox(`platform-collider-${config.id}`, { width, height, depth }, scene);
  collider.position.set(config.position[0], config.position[1], config.position[2]);
  if (config.rotation) {
    collider.rotationQuaternion = orientation.clone();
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

  const guardrailBundle = createGuardrailBundle({
    idPrefix: config.id,
    centerPosition: config.position,
    orientation,
    width,
    length: depth,
    deckTopOffsetY: height * 0.5,
    sideMode: config.guardrails ?? 'none',
    ctx,
    freezeStatic: true,
  });
  if (guardrailBundle) {
    meshes.push(...guardrailBundle.visualMeshes);
    aggregates.push(...guardrailBundle.aggregates);
  }

  return {
    id: config.id,
    meshes,
    aggregates,
    dispose: () => {
      guardrailBundle?.dispose();
      disposeEntityBundle(colliders, [aggregate], instances);
    },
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
  const rampOrientation = yawQuat.multiply(pitchQuat);
  collider.rotationQuaternion = rampOrientation.clone();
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

  const guardrailBundle = createGuardrailBundle({
    idPrefix: config.id,
    centerPosition: spec.colliderCenter,
    orientation: rampOrientation,
    width,
    length: spec.slopeLength,
    deckTopOffsetY: spec.slabThickness * 0.5,
    sideMode: config.guardrails ?? 'none',
    ctx,
    freezeStatic: true,
  });
  if (guardrailBundle) {
    meshes.push(...guardrailBundle.visualMeshes);
    aggregates.push(...guardrailBundle.aggregates);
  }

  return {
    id: config.id,
    meshes,
    aggregates,
    dispose: () => {
      guardrailBundle?.dispose();
      disposeEntityBundle(colliders, [aggregate], instances, [visualAnchor]);
    },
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

  const guardrailBundle = createGuardrailBundle({
    idPrefix: config.id,
    centerPosition: initialKin.position,
    orientation: identityQuat,
    width,
    length: depth,
    deckTopOffsetY: height * 0.5,
    sideMode: config.guardrails ?? 'none',
    ctx,
    freezeStatic: false,
    animated: true,
  });
  if (guardrailBundle) {
    meshes.push(...guardrailBundle.visualMeshes);
    aggregates.push(...guardrailBundle.aggregates);
  }

  const update = (elapsedSec: number) => {
    const kin = evaluateMovingPlatformTransform(config, elapsedSec);
    targetPos.set(kin.position[0], kin.position[1], kin.position[2]);
    aggregate.body.setTargetTransform(targetPos, identityQuat);
    movingPlatformVelocities?.set(aggregate.body, kin.velocity);
    guardrailBundle?.updateDynamicTransform(kin.position, identityQuat);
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
    guardrailBundle?.resetDynamicTransform(kin0.position, identityQuat, havokPlugin);
  };

  return {
    id: config.id,
    meshes,
    aggregates,
    update,
    reset,
    dispose: () => {
      movingPlatformVelocities?.delete(aggregate.body);
      guardrailBundle?.dispose();
      disposeEntityBundle(colliders, [aggregate], instances);
    },
  };
}

/**
 * 碎裂踏板实体（solid 冰蓝晶甲 -> shaking 琥珀预警微振 -> collapsed 隐身撤除碰撞 -> solid 恢复）
 */
export function createCollapsingPlatformEntity(
  config: CollapsingPlatformConfig,
  ctx: BabylonEntityContext,
): CollapsingPlatformEntityHandle {
  const { scene, havokPlugin, assets } = ctx;
  const [width, height, depth] = config.size;
  const colliders: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const instances: InstantiatedAsset[] = [];
  const meshes: AbstractMesh[] = [];
  const ownedMaterials: Material[] = [];

  const [px, py, pz] = config.position;
  const identityQuat = Quaternion.Identity();

  const collider = CreateBox(`collapsing-collider-${config.id}`, { width, height, depth }, scene);
  collider.position.set(px, py, pz);
  collider.rotationQuaternion = identityQuat.clone();
  collider.isVisible = false;
  collider.isPickable = false;
  colliders.push(collider);

  const aggregate = new PhysicsAggregate(
    collider,
    PhysicsShapeType.BOX,
    {
      mass: 0,
      friction: config.friction ?? 0.68,
      restitution: config.restitution ?? 0.05,
    },
    scene,
  );
  aggregate.body.setMotionType(PhysicsMotionType.ANIMATED);
  aggregate.body.setPrestepType(PhysicsPrestepType.DISABLED);
  aggregates.push(aggregate);

  const visualRoot = new TransformNode(`collapsing-visual-${config.id}`, scene);
  visualRoot.position.set(px, py, pz);

  const moduleLen = SCALE_STANDARDS.moduleLength;
  const segmentCount = Math.max(1, Math.round(depth / moduleLen));
  const segDepth = depth / segmentCount;
  const scaleX = width / SCALE_STANDARDS.trackWidth;
  const scaleY = height / 0.5;
  const scaleZ = segDepth / moduleLen;

  for (let i = 0; i < segmentCount; i += 1) {
    const inst = assets.instantiate(
      CORE_ASSET_IDS.trackStraight4m,
      `collapsing_${config.id}_${i}`,
      {
        cloneMaterials: true,
        doNotInstantiate: true,
      },
    );
    const localZ = -depth / 2 + segDepth * (i + 0.5);
    inst.root.parent = visualRoot;
    inst.root.position.set(0, 0, localZ);
    inst.root.scaling.set(scaleX, scaleY, scaleZ);
    instances.push(inst);
    meshes.push(...inst.meshes);
  }

  // 独立发光碎裂边框，让玩家远距离即可辨识可坍塌晶板，并在预警期整体转琥珀脉冲
  const borderMat = new PBRMetallicRoughnessMaterial(`sr-collapsing-border-${config.id}`, scene);
  borderMat.baseColor = Color3.FromHexString('#7CF4FF');
  borderMat.emissiveColor = Color3.FromHexString('#58ECFF').scale(1.1);
  borderMat.metallic = 0.25;
  borderMat.roughness = 0.3;
  ownedMaterials.push(borderMat);

  const borderHeight = 0.055;
  const borderY = height * 0.5 + 0.025;
  const borderSpecs: ReadonlyArray<{ w: number; d: number; x: number; z: number; tag: string }> = [
    { w: width, d: 0.09, x: 0, z: -depth * 0.5 + 0.045, tag: 'f' },
    { w: width, d: 0.09, x: 0, z: depth * 0.5 - 0.045, tag: 'b' },
    { w: 0.09, d: depth, x: -width * 0.5 + 0.045, z: 0, tag: 'l' },
    { w: 0.09, d: depth, x: width * 0.5 - 0.045, z: 0, tag: 'r' },
  ];
  for (const spec of borderSpecs) {
    const bar = CreateBox(
      `collapsing-border-${config.id}-${spec.tag}`,
      { width: spec.w, height: borderHeight, depth: spec.d },
      scene,
    );
    bar.parent = visualRoot;
    bar.position.set(spec.x, borderY, spec.z);
    bar.material = borderMat;
    bar.isPickable = false;
    meshes.push(bar);
  }

  const solidTint = Color3.FromHexString('#5BEAFF');
  const warnAmber = Color3.FromHexString('#FFB84D');
  const warnHot = Color3.FromHexString('#FF6E3A');

  const explicitGuardrail = createGuardrailBundle({
    idPrefix: config.id,
    centerPosition: config.position,
    orientation: identityQuat,
    width,
    length: depth,
    deckTopOffsetY: height * 0.5,
    sideMode: config.guardrails ?? 'none',
    ctx,
    freezeStatic: false,
    animated: true,
  });
  if (explicitGuardrail) {
    meshes.push(...explicitGuardrail.visualMeshes);
    aggregates.push(...explicitGuardrail.aggregates);
  }

  let assistGuardrail: GuardrailBundle | null = null;
  let currentPhase: CollapsingPlatformPhase = 'solid';
  let colliderHidden = false;

  const setDeckColor = (color: Color3, intensity: number) => {
    borderMat.baseColor = color;
    borderMat.emissiveColor = color.scale(intensity);
    for (const inst of instances) {
      for (const mat of inst.ownedMaterials) {
        if (mat instanceof PBRMaterial) {
          mat.emissiveColor = color;
          mat.emissiveIntensity = intensity * 0.65;
        }
      }
    }
  };

  const setColliderCollapsed = (collapsed: boolean) => {
    if (colliderHidden === collapsed) {
      return;
    }
    colliderHidden = collapsed;
    const body = aggregate.body;
    body.setPrestepType(PhysicsPrestepType.TELEPORT);
    collider.position.set(px, collapsed ? py + COLLAPSED_HIDE_OFFSET_Y : py, pz);
    collider.rotationQuaternion = identityQuat.clone();
    collider.computeWorldMatrix(true);
    havokPlugin.setPhysicsBodyTransformation(body, collider);
    body.setLinearVelocity(Vector3.Zero());
    body.setAngularVelocity(Vector3.Zero());
    body.setPrestepType(PhysicsPrestepType.DISABLED);
    explicitGuardrail?.setCollapsed(collapsed, havokPlugin);
    assistGuardrail?.setCollapsed(collapsed, havokPlugin);
  };

  const syncPhase = (
    phase: CollapsingPlatformPhase,
    phaseProgress: number,
    reducedMotion = false,
  ) => {
    currentPhase = phase;
    if (phase === 'solid') {
      visualRoot.setEnabled(true);
      visualRoot.position.set(px, py, pz);
      visualRoot.scaling.set(1, 1, 1);
      setDeckColor(solidTint, 1.05);
      setColliderCollapsed(false);
      return;
    }

    if (phase === 'shaking') {
      visualRoot.setEnabled(true);
      setColliderCollapsed(false);
      const jitterX = reducedMotion ? 0 : Math.sin(phaseProgress * Math.PI * 16) * 0.085;
      const jitterZ = reducedMotion ? 0 : Math.cos(phaseProgress * Math.PI * 12) * 0.035;
      visualRoot.position.set(px + jitterX, py, pz + jitterZ);
      visualRoot.scaling.set(1, 1, 1);
      const warnColor = Color3.Lerp(warnAmber, warnHot, Math.min(1, phaseProgress));
      const pulse = reducedMotion ? 1.25 : 1.1 + 0.5 * Math.abs(Math.sin(phaseProgress * Math.PI * 6));
      setDeckColor(warnColor, pulse);
      return;
    }

    // phase === 'collapsed'
    setColliderCollapsed(true);
    // 重生前最后 15% 闪烁微缩全息投影，提示玩家平台即将重新凝聚
    if (phaseProgress >= 0.85) {
      const reform = (phaseProgress - 0.85) / 0.15;
      visualRoot.setEnabled(true);
      visualRoot.position.set(px, py, pz);
      const s = 0.65 + reform * 0.35;
      visualRoot.scaling.set(s, 0.45 + reform * 0.55, s);
      setDeckColor(solidTint, 0.75 + reform * 0.6);
    } else {
      visualRoot.setEnabled(false);
      visualRoot.position.set(px, py, pz);
      visualRoot.scaling.set(1, 1, 1);
    }
  };

  const setAssistGuardrails = (enabled: boolean) => {
    if ((config.guardrails ?? 'none') !== 'none') {
      return;
    }
    if (!enabled) {
      if (assistGuardrail) {
        assistGuardrail.dispose();
        assistGuardrail = null;
      }
      return;
    }
    if (assistGuardrail) {
      return;
    }
    assistGuardrail = createGuardrailBundle({
      idPrefix: `assist-${config.id}`,
      centerPosition: config.position,
      orientation: identityQuat,
      width,
      length: depth,
      deckTopOffsetY: height * 0.5,
      sideMode: 'both',
      ctx,
      freezeStatic: false,
      animated: true,
    });
    if (assistGuardrail && currentPhase === 'collapsed') {
      assistGuardrail.setCollapsed(true, havokPlugin);
    }
  };

  syncPhase('solid', 0, false);

  return {
    id: config.id,
    meshes,
    aggregates,
    syncPhase,
    setAssistGuardrails,
    reset: () => syncPhase('solid', 0, false),
    dispose: () => {
      assistGuardrail?.dispose();
      assistGuardrail = null;
      explicitGuardrail?.dispose();
      disposeEntityBundle(colliders, [aggregate], instances, [visualRoot]);
      for (const mat of ownedMaterials) {
        mat.dispose(false, true);
      }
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
  let overridePosition: Vec3 | null = null;

  const setCollected = (nextCollected: boolean) => {
    collected = nextCollected;
    inst.root.setEnabled(!collected);
  };

  const setVisualPosition = (position: Vec3) => {
    overridePosition = [position[0], position[1], position[2]];
    if (!inst.root.isDisposed()) {
      inst.root.position.set(position[0], position[1], position[2]);
    }
  };

  const getVisualPosition = (): Vec3 => {
    if (overridePosition) {
      return [...overridePosition];
    }
    return [...config.position];
  };

  const update = (elapsedSec: number, reducedMotion = false) => {
    if (collected || inst.root.isDisposed()) {
      return;
    }
    const spinSpeed = reducedMotion ? 0.65 : 2.2;
    const bobAmp = reducedMotion ? 0 : 0.08;
    inst.root.rotation.y = elapsedSec * spinSpeed + config.position[2] * 0.25;
    if (overridePosition) {
      inst.root.position.set(overridePosition[0], overridePosition[1], overridePosition[2]);
    } else {
      inst.root.position.set(
        config.position[0],
        baseY + Math.sin(elapsedSec * 3.1 + config.position[2] * 0.5) * bobAmp,
        config.position[2],
      );
    }
  };

  const reset = () => {
    overridePosition = null;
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
    setVisualPosition,
    getVisualPosition,
    dispose: () => inst.dispose(),
  };
}

export function createPowerupEntity(
  config: PowerupConfig,
  ctx: BabylonEntityContext,
): PowerupEntityHandle {
  const { scene, materials } = ctx;
  const [px, py, pz] = config.position;
  const root = new TransformNode(`powerup_root_${config.id}`, scene);
  root.position.set(px, py, pz);

  const createdMeshes: Mesh[] = [];
  let primaryRing: Mesh;
  let secondaryRing: Mesh;

  if (config.type === 'magnet') {
    const coreOrb = CreateSphere(
      `powerup_magnet_orb_${config.id}`,
      { diameter: 0.46, segments: 14 },
      scene,
    );
    coreOrb.parent = root;
    coreOrb.material = materials.powerupMagnetGold;
    coreOrb.isPickable = false;

    primaryRing = CreateTorus(
      `powerup_magnet_ring_a_${config.id}`,
      { diameter: 1.02, thickness: 0.075, tessellation: 26 },
      scene,
    );
    primaryRing.parent = root;
    primaryRing.material = materials.powerupMagnetField;
    primaryRing.rotation.x = Math.PI * 0.34;
    primaryRing.isPickable = false;

    secondaryRing = CreateTorus(
      `powerup_magnet_ring_b_${config.id}`,
      { diameter: 0.78, thickness: 0.055, tessellation: 22 },
      scene,
    );
    secondaryRing.parent = root;
    secondaryRing.material = materials.powerupMagnetGold;
    secondaryRing.rotation.z = Math.PI * 0.42;
    secondaryRing.isPickable = false;

    createdMeshes.push(coreOrb, primaryRing, secondaryRing);
  } else {
    const coreOrb = CreateSphere(
      `powerup_shield_core_${config.id}`,
      { diameter: 0.48, segments: 14 },
      scene,
    );
    coreOrb.parent = root;
    coreOrb.material = materials.powerupShieldCore;
    coreOrb.isPickable = false;

    primaryRing = CreateTorus(
      `powerup_shield_hex_outer_${config.id}`,
      { diameter: 1.12, thickness: 0.08, tessellation: 6 },
      scene,
    );
    primaryRing.parent = root;
    primaryRing.material = materials.powerupShieldCyan;
    primaryRing.rotation.x = Math.PI * 0.5;
    primaryRing.isPickable = false;

    secondaryRing = CreateTorus(
      `powerup_shield_hex_inner_${config.id}`,
      { diameter: 0.78, thickness: 0.055, tessellation: 6 },
      scene,
    );
    secondaryRing.parent = root;
    secondaryRing.material = materials.powerupShieldCyan;
    secondaryRing.rotation.x = Math.PI * 0.25;
    secondaryRing.rotation.z = Math.PI * 0.3;
    secondaryRing.isPickable = false;

    createdMeshes.push(coreOrb, primaryRing, secondaryRing);
  }

  let collected = false;

  const setCollected = (nextCollected: boolean) => {
    collected = nextCollected;
    root.setEnabled(!collected);
  };

  const update = (elapsedSec: number, reducedMotion = false) => {
    if (collected || root.isDisposed()) {
      return;
    }
    const bobAmp = reducedMotion ? 0 : 0.12;
    root.position.y = py + Math.sin(elapsedSec * 2.8 + pz * 0.35) * bobAmp;
    if (!reducedMotion) {
      root.rotation.y = elapsedSec * (config.type === 'magnet' ? 1.85 : 1.45);
      primaryRing.rotation.z = elapsedSec * (config.type === 'magnet' ? 1.4 : -1.25);
      secondaryRing.rotation.y = -elapsedSec * 2.1;
    }
  };

  const reset = () => {
    setCollected(false);
    root.position.set(px, py, pz);
    root.rotation.set(0, 0, 0);
  };

  const dispose = () => {
    for (const mesh of createdMeshes) {
      if (!mesh.isDisposed()) {
        mesh.dispose(false, false);
      }
    }
    if (!root.isDisposed()) {
      root.dispose(false, false);
    }
  };

  return {
    id: config.id,
    type: config.type,
    position: [...config.position],
    meshes: [...createdMeshes],
    aggregates: [],
    update,
    reset,
    setCollected,
    dispose,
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

/**
 * 霓虹弹球弹射柱实体（品红能量柱 + 双金环 + 物理静态圆柱碰撞体 + 撞击回弹脉冲）
 */
export function createBumperObstacleEntity(
  config: BumperObstacleConfig,
  ctx: BabylonEntityContext,
): BumperEntityHandle {
  const { scene, materials } = ctx;
  const colliders: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const meshes: AbstractMesh[] = [];

  const [px, py, pz] = config.position;
  const r = config.radius;
  const towerHeight = 1.25;

  const collider = CreateCylinder(
    `bumper-collider-${config.id}`,
    { diameter: r * 2, height: towerHeight, tessellation: 16 },
    scene,
  );
  collider.position.set(px, py + towerHeight * 0.5, pz);
  collider.isVisible = false;
  collider.isPickable = false;
  colliders.push(collider);

  const aggregate = new PhysicsAggregate(
    collider,
    PhysicsShapeType.CYLINDER,
    {
      mass: 0,
      friction: 0.1,
      restitution: 0.7,
    },
    scene,
  );
  aggregates.push(aggregate);

  const visualRoot = new TransformNode(`bumper-visual-${config.id}`, scene);
  visualRoot.position.set(px, py, pz);

  const pedestal = CreateCylinder(
    `bumper-base-${config.id}`,
    { diameterTop: r * 1.9, diameterBottom: r * 2.16, height: 0.22, tessellation: 20 },
    scene,
  );
  pedestal.parent = visualRoot;
  pedestal.position.set(0, 0.11, 0);
  pedestal.material = materials.padDeckFrame;
  pedestal.isPickable = false;
  meshes.push(pedestal);

  const core = CreateCylinder(
    `bumper-core-${config.id}`,
    { diameterTop: r * 1.54, diameterBottom: r * 1.66, height: 0.92, tessellation: 20 },
    scene,
  );
  core.parent = visualRoot;
  core.position.set(0, 0.62, 0);
  core.material = materials.bumperCore;
  core.isPickable = false;
  meshes.push(core);

  const lowerRing = CreateTorus(
    `bumper-ring-low-${config.id}`,
    { diameter: r * 1.96, thickness: 0.14, tessellation: 28 },
    scene,
  );
  lowerRing.parent = visualRoot;
  lowerRing.position.set(0, 0.42, 0);
  lowerRing.material = materials.bumperRingGold;
  lowerRing.isPickable = false;
  meshes.push(lowerRing);

  const upperRing = CreateTorus(
    `bumper-ring-high-${config.id}`,
    { diameter: r * 1.92, thickness: 0.13, tessellation: 28 },
    scene,
  );
  upperRing.parent = visualRoot;
  upperRing.position.set(0, 0.86, 0);
  upperRing.material = materials.bumperRingGold;
  upperRing.isPickable = false;
  meshes.push(upperRing);

  const crown = CreateCylinder(
    `bumper-crown-${config.id}`,
    { diameterTop: r * 1.12, diameterBottom: r * 1.56, height: 0.18, tessellation: 20 },
    scene,
  );
  crown.parent = visualRoot;
  crown.position.set(0, 1.16, 0);
  crown.material = materials.bumperRingGold;
  crown.isPickable = false;
  meshes.push(crown);

  let pulseAgeSec = -1;
  let lastElapsedSec: number | null = null;

  const triggerPulse = () => {
    pulseAgeSec = 0;
  };

  const update = (elapsedSec: number, reducedMotion = false) => {
    const dt =
      lastElapsedSec === null ? 1 / 60 : Math.max(0, Math.min(0.1, elapsedSec - lastElapsedSec));
    lastElapsedSec = elapsedSec;

    if (visualRoot.isDisposed()) {
      return;
    }
    if (reducedMotion) {
      visualRoot.scaling.set(1, 1, 1);
      pulseAgeSec = -1;
      return;
    }

    if (pulseAgeSec >= 0) {
      pulseAgeSec += dt;
      const dur = 0.28;
      if (pulseAgeSec >= dur) {
        pulseAgeSec = -1;
        visualRoot.scaling.set(1, 1, 1);
      } else {
        const u = pulseAgeSec / dur;
        const pop = Math.sin(u * Math.PI * 1.5) * Math.exp(-u * 2.8) * 0.28;
        const sxz = 1 + pop;
        const sy = 1 - pop * 0.45;
        visualRoot.scaling.set(sxz, sy, sxz);
      }
    } else {
      const idle = 1 + Math.sin(elapsedSec * 3.4 + px * 0.4 + pz * 0.2) * 0.02;
      visualRoot.scaling.set(idle, 1, idle);
    }
  };

  const reset = () => {
    pulseAgeSec = -1;
    lastElapsedSec = null;
    if (!visualRoot.isDisposed()) {
      visualRoot.scaling.set(1, 1, 1);
    }
  };

  return {
    id: config.id,
    position: [px, py, pz],
    meshes,
    aggregates,
    triggerPulse,
    update,
    reset,
    dispose: () => {
      for (const mesh of meshes) {
        if (!mesh.isDisposed()) {
          mesh.dispose(false, false);
        }
      }
      disposeEntityBundle(colliders, aggregates, [], [visualRoot]);
    },
  };
}

function createBoostChevronTexture(scene: Scene, name: string): DynamicTexture {
  const w = 256;
  const h = 512;
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, false);
  const ctx = tex.getContext();

  ctx.fillStyle = '#0B1633';
  ctx.fillRect(0, 0, w, h);

  // 霓虹青-金流光箭头条纹（向 +V / +Z 方向推进）
  const chevronCount = 4;
  const stepH = h / chevronCount;
  for (let i = 0; i < chevronCount; i += 1) {
    const baseY = i * stepH;
    const grad = ctx.createLinearGradient(0, baseY + stepH, 0, baseY);
    grad.addColorStop(0.0, '#19A7FF');
    grad.addColorStop(0.5, '#39DFFF');
    grad.addColorStop(1.0, '#FFD35A');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, baseY + stepH * 0.14);
    ctx.lineTo(w * 0.9, baseY + stepH * 0.62);
    ctx.lineTo(w * 0.9, baseY + stepH * 0.86);
    ctx.lineTo(w * 0.5, baseY + stepH * 0.42);
    ctx.lineTo(w * 0.1, baseY + stepH * 0.86);
    ctx.lineTo(w * 0.1, baseY + stepH * 0.62);
    ctx.closePath();
    ctx.fill();
  }

  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.update(false);
  return tex;
}

/**
 * 霓虹加速带实体（青金动态箭头跑道 + 两侧高能灯条 + 触发瞬闪反馈）
 */
export function createBoostPadEntity(
  config: BoostPadConfig,
  ctx: BabylonEntityContext,
): PadEntityHandle {
  const { scene, materials } = ctx;
  const [px, py, pz] = config.position;
  const [width, depth] = config.size;
  const [dirX, dirZ] = normalizeDirection2D(config.direction);
  const yaw = Math.atan2(dirX, dirZ);

  const root = new TransformNode(`boost-pad-root-${config.id}`, scene);
  root.position.set(px, py, pz);
  root.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), yaw);

  const meshes: AbstractMesh[] = [];

  const frame = CreateBox(
    `boost-pad-frame-${config.id}`,
    { width: width + 0.24, height: 0.05, depth: depth + 0.2 },
    scene,
  );
  frame.parent = root;
  frame.position.set(0, 0.025, 0);
  frame.material = materials.padDeckFrame;
  frame.isPickable = false;
  meshes.push(frame);

  const chevronTex = createBoostChevronTexture(scene, `sr-boost-tex-${config.id}`);
  chevronTex.vScale = Math.max(1, Math.round(depth / 3.5));

  const stripMat = new StandardMaterial(`sr-boost-strip-mat-${config.id}`, scene);
  stripMat.disableLighting = true;
  stripMat.diffuseColor = Color3.Black();
  stripMat.specularColor = Color3.Black();
  stripMat.emissiveColor = Color3.White();
  stripMat.emissiveTexture = chevronTex;

  const strip = CreateBox(
    `boost-pad-strip-${config.id}`,
    { width, height: 0.024, depth },
    scene,
  );
  strip.parent = root;
  strip.position.set(0, 0.058, 0);
  strip.material = stripMat;
  strip.isPickable = false;
  meshes.push(strip);

  for (const side of [-1, 1] as const) {
    const edgeLight = CreateBox(
      `boost-pad-edge-${config.id}-${side < 0 ? 'l' : 'r'}`,
      { width: 0.09, height: 0.075, depth: depth + 0.08 },
      scene,
    );
    edgeLight.parent = root;
    edgeLight.position.set(side * (width * 0.5 + 0.06), 0.05, 0);
    edgeLight.material = materials.guardrailTopRail;
    edgeLight.isPickable = false;
    meshes.push(edgeLight);
  }

  let flashRemainingSec = 0;
  let lastElapsedSec: number | null = null;
  const idleEmissive = Color3.White();
  const flashEmissive = Color3.FromHexString('#FFF2B2');

  const triggerFeedback = () => {
    flashRemainingSec = 0.28;
  };

  const update = (elapsedSec: number, reducedMotion = false) => {
    const dt =
      lastElapsedSec === null ? 1 / 60 : Math.max(0, Math.min(0.1, elapsedSec - lastElapsedSec));
    lastElapsedSec = elapsedSec;

    if (!reducedMotion) {
      chevronTex.vOffset = (chevronTex.vOffset - dt * 1.9) % 1;
    }
    if (flashRemainingSec > 0) {
      flashRemainingSec = Math.max(0, flashRemainingSec - dt);
      const t = flashRemainingSec / 0.28;
      stripMat.emissiveColor = Color3.Lerp(idleEmissive, flashEmissive, t);
    } else {
      stripMat.emissiveColor = idleEmissive;
    }
  };

  const reset = () => {
    flashRemainingSec = 0;
    lastElapsedSec = null;
    chevronTex.vOffset = 0;
    stripMat.emissiveColor = idleEmissive;
  };

  return {
    id: config.id,
    position: [px, py, pz],
    meshes,
    aggregates: [],
    triggerFeedback,
    update,
    reset,
    dispose: () => {
      for (const mesh of meshes) {
        if (!mesh.isDisposed()) {
          mesh.dispose(false, false);
        }
      }
      if (!root.isDisposed()) {
        root.dispose(false, false);
      }
      stripMat.dispose(false, false);
      chevronTex.dispose();
    },
  };
}

/**
 * 翡翠青同心环弹跳垫实体（外环 + 悬浮弹性内环 + 触发弹射回弹动画）
 */
export function createJumpPadEntity(
  config: JumpPadConfig,
  ctx: BabylonEntityContext,
): PadEntityHandle {
  const { scene, materials } = ctx;
  const [px, py, pz] = config.position;
  const r = config.radius;

  const root = new TransformNode(`jump-pad-root-${config.id}`, scene);
  root.position.set(px, py, pz);

  const meshes: AbstractMesh[] = [];

  const base = CreateCylinder(
    `jump-pad-base-${config.id}`,
    { diameterTop: r * 1.94, diameterBottom: r * 2.12, height: 0.08, tessellation: 24 },
    scene,
  );
  base.parent = root;
  base.position.set(0, 0.04, 0);
  base.material = materials.padDeckFrame;
  base.isPickable = false;
  meshes.push(base);

  const outerRing = CreateTorus(
    `jump-pad-outer-${config.id}`,
    { diameter: r * 1.84, thickness: 0.11, tessellation: 28 },
    scene,
  );
  outerRing.parent = root;
  outerRing.position.set(0, 0.1, 0);
  outerRing.material = materials.jumpPadOuterRing;
  outerRing.isPickable = false;
  meshes.push(outerRing);

  const innerRing = CreateTorus(
    `jump-pad-inner-${config.id}`,
    { diameter: r * 1.18, thickness: 0.095, tessellation: 24 },
    scene,
  );
  innerRing.parent = root;
  innerRing.position.set(0, 0.16, 0);
  innerRing.material = materials.jumpPadInnerRing;
  innerRing.isPickable = false;
  meshes.push(innerRing);

  const coreDisc = CreateCylinder(
    `jump-pad-core-${config.id}`,
    { diameter: r * 0.72, height: 0.04, tessellation: 20 },
    scene,
  );
  coreDisc.parent = root;
  coreDisc.position.set(0, 0.11, 0);
  coreDisc.material = materials.jumpPadOuterRing;
  coreDisc.isPickable = false;
  meshes.push(coreDisc);

  let springAgeSec = -1;
  let lastElapsedSec: number | null = null;

  const triggerFeedback = () => {
    springAgeSec = 0;
  };

  const update = (elapsedSec: number, reducedMotion = false) => {
    const dt =
      lastElapsedSec === null ? 1 / 60 : Math.max(0, Math.min(0.1, elapsedSec - lastElapsedSec));
    lastElapsedSec = elapsedSec;

    if (innerRing.isDisposed() || coreDisc.isDisposed()) {
      return;
    }
    if (reducedMotion) {
      innerRing.position.y = 0.16;
      innerRing.scaling.set(1, 1, 1);
      coreDisc.position.y = 0.11;
      springAgeSec = -1;
      return;
    }

    if (springAgeSec >= 0) {
      springAgeSec += dt;
      const dur = 0.36;
      if (springAgeSec >= dur) {
        springAgeSec = -1;
      } else {
        const u = springAgeSec / dur;
        const lift = Math.sin(u * Math.PI) * Math.exp(-u * 1.8) * 0.48;
        innerRing.position.y = 0.16 + lift;
        const expand = 1 + lift * 0.38;
        innerRing.scaling.set(expand, 1, expand);
        coreDisc.position.y = 0.11 + lift * 0.6;
        return;
      }
    }

    const bob = Math.sin(elapsedSec * 3.2 + pz * 0.3) * 0.035;
    innerRing.position.y = 0.16 + bob;
    innerRing.scaling.set(1, 1, 1);
    coreDisc.position.y = 0.11 + bob * 0.5;
  };

  const reset = () => {
    springAgeSec = -1;
    lastElapsedSec = null;
    if (!innerRing.isDisposed()) {
      innerRing.position.y = 0.16;
      innerRing.scaling.set(1, 1, 1);
    }
    if (!coreDisc.isDisposed()) {
      coreDisc.position.y = 0.11;
    }
  };

  return {
    id: config.id,
    position: [px, py, pz],
    meshes,
    aggregates: [],
    triggerFeedback,
    update,
    reset,
    dispose: () => {
      for (const mesh of meshes) {
        if (!mesh.isDisposed()) {
          mesh.dispose(false, false);
        }
      }
      if (!root.isDisposed()) {
        root.dispose(false, false);
      }
    },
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
  registry.register('collapsing', (cfg, ctx) =>
    createCollapsingPlatformEntity(cfg as CollapsingPlatformConfig, ctx),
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
  registry.register('bumper', (cfg, ctx) =>
    createBumperObstacleEntity(cfg as BumperObstacleConfig, ctx),
  );
  return registry;
}

export function createDefaultPadRegistry(): EntityFactoryRegistry<
  PadConfig,
  BabylonEntityContext,
  PadEntityHandle
> {
  const registry = new EntityFactoryRegistry<
    PadConfig,
    BabylonEntityContext,
    PadEntityHandle
  >('pad');
  registry.register('boost', (cfg, ctx) =>
    createBoostPadEntity(cfg as BoostPadConfig, ctx),
  );
  registry.register('jump', (cfg, ctx) =>
    createJumpPadEntity(cfg as JumpPadConfig, ctx),
  );
  return registry;
}
