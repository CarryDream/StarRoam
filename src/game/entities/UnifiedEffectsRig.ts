import { Constants } from '@babylonjs/core/Engines/constants';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TrailMesh } from '@babylonjs/core/Meshes/trailMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Scene } from '@babylonjs/core/scene';
import {
  ART_PALETTE,
  DEFAULT_BALL_SKIN_ID,
  QUALITY_PROFILES,
  resolveBallSkinPreset,
  type PowerupKind,
  type QualityPreset,
  type Vec3,
} from '@/game/contracts';

interface TransientRingEffect {
  mesh: Mesh;
  material: StandardMaterial;
  active: boolean;
  ageSec: number;
  durationSec: number;
  startScale: number;
  endScale: number;
  baseAlpha: number;
}

interface CheckpointPillarEffect {
  mesh: Mesh;
  ageSec: number;
}

const TRAIL_DIAMETER_BASE = 0.2;
const TRAIL_DIAMETER_COMBO_3 = 0.24;
const TRAIL_DIAMETER_COMBO_10 = 0.28;
const CONTACT_SHADOW_LIFT = 0.03;

/**
 * Babylon TrailMesh 的 diameter 实际是管截面半径（0.20 = 0.40m 宽），
 * 随连击阶梯克制增宽，保持锐利流线彗尾而不膨胀成粗带。
 */
export function resolveTrailDiameter(comboCount: number): number {
  if (comboCount >= 10) {
    return TRAIL_DIAMETER_COMBO_10;
  }
  if (comboCount >= 3) {
    return TRAIL_DIAMETER_COMBO_3;
  }
  return TRAIL_DIAMETER_BASE;
}

function createSoftSparkTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const tex = new DynamicTexture('sr-vfx-spark-tex', { width: size, height: size }, scene, false);
  const ctx = tex.getContext();
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.35, 'rgba(255, 245, 210, 0.88)');
  grad.addColorStop(0.75, 'rgba(255, 211, 90, 0.28)');
  grad.addColorStop(1.0, 'rgba(255, 211, 90, 0.0)');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

function createContactShadowTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const tex = new DynamicTexture('sr-vfx-shadow-tex', { width: size, height: size }, scene, false);
  const ctx = tex.getContext();
  const half = size / 2;
  ctx.clearRect(0, 0, size, size);

  // 柔和深空接触暗影核心
  const shadowGrad = ctx.createRadialGradient(half, half, 6, half, half, half * 0.82);
  shadowGrad.addColorStop(0.0, 'rgba(4, 8, 22, 0.72)');
  shadowGrad.addColorStop(0.55, 'rgba(8, 13, 32, 0.36)');
  shadowGrad.addColorStop(1.0, 'rgba(8, 13, 32, 0.0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.82, 0, Math.PI * 2);
  ctx.fill();

  // 外缘克制青蓝落点定位环（跳跃滞空时清晰指示球体正下方落点）
  ctx.strokeStyle = 'rgba(57, 223, 255, 0.58)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

/**
 * 统一核心视觉特效配置（参考 05_effects_robot/霓虹科幻特效素材图鉴.png）：
 * - 非旋转独立锚点驱动 TrailMesh，避免球体滚动时能量拖尾螺旋扭曲，并随皮肤色与连击倍率实时呼应
 * - 池化金币与通关粒子爆发 + 池化起跳/落地/检查点脉冲波纹，运行时零额外分配
 * - 完整响应画质预设（low / medium / high）与减少动态效果（reducedMotion），特效绝不遮挡轨道前景
 */
export class UnifiedEffectsRig {
  private readonly scene: Scene;
  private readonly trailTexture: DynamicTexture;
  private readonly trailMaterial: PBRMaterial;
  private readonly pillarTexture: DynamicTexture;
  private readonly pillarMaterial: PBRMaterial;
  private readonly sparkTexture: DynamicTexture;
  private readonly shadowTexture: DynamicTexture;
  private readonly shadowMaterial: PBRMaterial;
  private readonly ringPool: TransientRingEffect[] = [];
  private readonly activePillars: CheckpointPillarEffect[] = [];

  private trailAnchor: TransformNode | null = null;
  private trailMesh: TrailMesh | null = null;
  private contactShadowMesh: Mesh | null = null;
  private comboHaloMesh: Mesh | null = null;
  private comboHaloMaterial: StandardMaterial | null = null;
  private magnetAuraMesh: Mesh | null = null;
  private magnetAuraMaterial: StandardMaterial | null = null;
  private shieldDomeMesh: Mesh | null = null;
  private shieldDomeMaterial: StandardMaterial | null = null;
  private shieldRingMesh: Mesh | null = null;
  private shieldRingMaterial: StandardMaterial | null = null;
  private coinBurstEmitter: TransformNode | null = null;
  private coinBurstSystem: ParticleSystem | null = null;
  private collisionEmitter: TransformNode | null = null;
  private collisionSystem: ParticleSystem | null = null;
  private celebrationEmitter: TransformNode | null = null;
  private celebrationSystem: ParticleSystem | null = null;
  private ambientDustEmitter: TransformNode | null = null;
  private ambientDustSystem: ParticleSystem | null = null;

  private qualityPreset: QualityPreset = 'high';
  private reducedMotion = false;
  private skinId: string = DEFAULT_BALL_SKIN_ID;
  private comboCount = 0;
  private magnetAuraActive = false;
  private shieldAuraActive = false;
  private auraPulseSec = 0;
  private disposed = false;

  private readonly shadowDiscLocalNormal = new Vector3(0, 0, -1);
  private readonly shadowNormalScratch = new Vector3(0, 1, 0);
  private readonly shadowQuatScratch = new Quaternion();

  public constructor(scene: Scene, quality: QualityPreset = 'high') {
    this.scene = scene;
    this.qualityPreset = quality;

    // 1. 纵深能量彗尾纹理：Babylon TrailMesh 的 V 轴沿拖尾长度（y=0/v=1 贴近球尾，y=128/v=0 末端羽化消散）
    this.trailTexture = new DynamicTexture('sr-vfx-trail-tex', { width: 64, height: 128 }, scene, false);
    const tctx = this.trailTexture.getContext();
    tctx.clearRect(0, 0, 64, 128);
    const grad = tctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, 'rgba(235, 248, 255, 0.78)');
    grad.addColorStop(0.18, 'rgba(165, 224, 255, 0.52)');
    grad.addColorStop(0.55, 'rgba(145, 130, 255, 0.20)');
    grad.addColorStop(1.0, 'rgba(145, 101, 255, 0.0)');
    tctx.fillStyle = grad;
    tctx.fillRect(0, 0, 64, 128);
    // 叠加细腻纵向光丝增强能量流质感
    for (const sx of [10, 24, 38, 54]) {
      const sGrad = tctx.createLinearGradient(0, 0, 0, 110);
      sGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.45)');
      sGrad.addColorStop(0.5, 'rgba(190, 240, 255, 0.14)');
      sGrad.addColorStop(1.0, 'rgba(145, 101, 255, 0.0)');
      tctx.fillStyle = sGrad;
      tctx.fillRect(sx, 0, 3, 110);
    }
    this.trailTexture.hasAlpha = true;
    this.trailTexture.update(false);

    this.trailMaterial = new PBRMaterial('sr-vfx-trail-mat', scene);
    this.trailMaterial.unlit = true;
    this.trailMaterial.albedoTexture = this.trailTexture;
    this.trailMaterial.opacityTexture = this.trailTexture;
    this.trailMaterial.albedoColor = Color3.FromHexString(resolveBallSkinPreset(this.skinId).energyHex);
    this.trailMaterial.alpha = 0.48;
    this.trailMaterial.alphaMode = Constants.ALPHA_ADD;
    this.trailMaterial.backFaceCulling = false;
    this.trailMaterial.disableDepthWrite = true;

    // 2. 检查点激活光柱竖向渐变纹理（安全薄荷绿 #45E6A0）
    this.pillarTexture = new DynamicTexture('sr-vfx-pillar-tex', { width: 32, height: 128 }, scene, false);
    const pctx = this.pillarTexture.getContext();
    const pgrad = pctx.createLinearGradient(0, 128, 0, 0);
    pgrad.addColorStop(0.0, 'rgba(69, 230, 160, 0.72)');
    pgrad.addColorStop(0.55, 'rgba(57, 223, 255, 0.30)');
    pgrad.addColorStop(1.0, 'rgba(69, 230, 160, 0.0)');
    pctx.clearRect(0, 0, 32, 128);
    pctx.fillStyle = pgrad;
    pctx.fillRect(0, 0, 32, 128);
    this.pillarTexture.hasAlpha = true;
    this.pillarTexture.update(false);

    this.pillarMaterial = new PBRMaterial('sr-vfx-pillar-mat', scene);
    this.pillarMaterial.unlit = true;
    this.pillarMaterial.albedoTexture = this.pillarTexture;
    this.pillarMaterial.opacityTexture = this.pillarTexture;
    this.pillarMaterial.albedoColor = Color3.FromHexString(ART_PALETTE.safe);
    this.pillarMaterial.alpha = 0.58;
    this.pillarMaterial.alphaMode = Constants.ALPHA_ADD;
    this.pillarMaterial.backFaceCulling = false;
    this.pillarMaterial.disableDepthWrite = true;

    // 3. 池化波纹/收集/传送门爆发光环（固定 10 个对象，运行时零分配）
    for (let i = 0; i < 10; i += 1) {
      const mat = new StandardMaterial(`sr-vfx-ring-mat-${i}`, scene);
      mat.disableLighting = true;
      mat.emissiveColor = Color3.FromHexString(ART_PALETTE.edge);
      mat.alpha = 0;
      mat.alphaMode = Constants.ALPHA_ADD;
      mat.backFaceCulling = false;

      const mesh = CreateTorus(
        `sr-vfx-ring-${i}`,
        { diameter: 1.0, thickness: 0.085, tessellation: 24 },
        scene,
      );
      mesh.material = mat;
      mesh.isPickable = false;
      mesh.setEnabled(false);

      this.ringPool.push({
        mesh,
        material: mat,
        active: false,
        ageSec: 0,
        durationSec: 0.4,
        startScale: 0.5,
        endScale: 2.2,
        baseAlpha: 0.85,
      });
    }

    // 4. 池化金币、撞击火花、通关与环境星尘粒子系统（纯程序化纹理，0 外部网络请求）
    this.sparkTexture = createSoftSparkTexture(scene);
    this.shadowTexture = createContactShadowTexture(scene);
    this.shadowMaterial = new PBRMaterial('sr-vfx-shadow-mat', scene);
    this.shadowMaterial.unlit = true;
    this.shadowMaterial.albedoTexture = this.shadowTexture;
    this.shadowMaterial.opacityTexture = this.shadowTexture;
    this.shadowMaterial.albedoColor = Color3.White();
    this.shadowMaterial.alpha = 0.86;
    this.shadowMaterial.backFaceCulling = false;
    this.shadowMaterial.disableDepthWrite = true;

    this.buildPooledParticles();
  }

  public attachBallEffects(initialPosition: Vec3): void {
    this.detachBallEffects();
    if (this.disposed) {
      return;
    }

    // 使用非旋转独立锚点跟踪球心位置，确保球体高速滚动时拖尾丝滑不扭曲
    const anchor = new TransformNode('sr-ball-vfx-anchor', this.scene);
    anchor.position.set(initialPosition[0], initialPosition[1], initialPosition[2]);
    this.trailAnchor = anchor;

    const profile = QUALITY_PROFILES[this.qualityPreset];
    const trailEnabled = profile.trailEnabled && !this.reducedMotion;
    const trail = new TrailMesh('sr-ball-energy-trail', anchor, this.scene, {
      diameter: resolveTrailDiameter(this.comboCount),
      length: profile.trailLength,
      segments: profile.trailLength,
      sections: 6,
      doNotTaper: false,
      autoStart: trailEnabled,
    });
    trail.material = this.trailMaterial;
    trail.isPickable = false;
    trail.setEnabled(trailEnabled);
    this.trailMesh = trail;

    // 3+ 连击轻量赤道光环（贴近球体下方，绝不遮挡前方赛道视野）
    const haloMat = new StandardMaterial('sr-vfx-combo-halo-mat', this.scene);
    haloMat.disableLighting = true;
    haloMat.emissiveColor = Color3.FromHexString(ART_PALETTE.reward);
    haloMat.alpha = 0;
    haloMat.alphaMode = Constants.ALPHA_ADD;
    this.comboHaloMaterial = haloMat;

    const halo = CreateTorus(
      'sr-vfx-combo-halo',
      { diameter: 1.24, thickness: 0.045, tessellation: 24 },
      this.scene,
    );
    halo.material = haloMat;
    halo.isPickable = false;
    halo.parent = anchor;
    halo.position.set(0, -0.26, 0);
    halo.setEnabled(false);
    this.comboHaloMesh = halo;

    // 磁铁激活光环（金色琥珀双环，围绕能量球顺滑旋转）
    const magnetMat = new StandardMaterial('sr-vfx-magnet-aura-mat', this.scene);
    magnetMat.disableLighting = true;
    magnetMat.emissiveColor = Color3.FromHexString(ART_PALETTE.reward);
    magnetMat.alpha = 0.62;
    magnetMat.alphaMode = Constants.ALPHA_ADD;
    magnetMat.backFaceCulling = false;
    this.magnetAuraMaterial = magnetMat;

    const magnetAura = CreateTorus(
      'sr-vfx-magnet-aura',
      { diameter: 1.56, thickness: 0.055, tessellation: 28 },
      this.scene,
    );
    magnetAura.material = magnetMat;
    magnetAura.isPickable = false;
    magnetAura.parent = anchor;
    magnetAura.rotation.x = 0.32;
    magnetAura.setEnabled(this.magnetAuraActive);
    this.magnetAuraMesh = magnetAura;

    // 能量护盾穹顶与六边形能量环（青蓝半透明防护罩，不遮挡前方赛道）
    const shieldDomeMat = new StandardMaterial('sr-vfx-shield-dome-mat', this.scene);
    shieldDomeMat.disableLighting = true;
    shieldDomeMat.emissiveColor = Color3.FromHexString(ART_PALETTE.edge);
    shieldDomeMat.alpha = 0.24;
    shieldDomeMat.alphaMode = Constants.ALPHA_ADD;
    shieldDomeMat.backFaceCulling = false;
    shieldDomeMat.disableDepthWrite = true;
    this.shieldDomeMaterial = shieldDomeMat;

    const shieldDome = CreateSphere(
      'sr-vfx-shield-dome',
      { diameter: 1.32, segments: 18 },
      this.scene,
    );
    shieldDome.material = shieldDomeMat;
    shieldDome.isPickable = false;
    shieldDome.parent = anchor;
    shieldDome.setEnabled(this.shieldAuraActive);
    this.shieldDomeMesh = shieldDome;

    const shieldRingMat = new StandardMaterial('sr-vfx-shield-ring-mat', this.scene);
    shieldRingMat.disableLighting = true;
    shieldRingMat.emissiveColor = Color3.FromHexString('#7EF2FF');
    shieldRingMat.alpha = 0.68;
    shieldRingMat.alphaMode = Constants.ALPHA_ADD;
    shieldRingMat.backFaceCulling = false;
    this.shieldRingMaterial = shieldRingMat;

    const shieldRing = CreateTorus(
      'sr-vfx-shield-ring',
      { diameter: 1.38, thickness: 0.042, tessellation: 6 },
      this.scene,
    );
    shieldRing.material = shieldRingMat;
    shieldRing.isPickable = false;
    shieldRing.parent = anchor;
    shieldRing.rotation.x = 0.22;
    shieldRing.setEnabled(this.shieldAuraActive);
    this.shieldRingMesh = shieldRing;

    // 球体正下方实时接触投影圆晕与跳跃落点定位环（按法向四元数贴合斜坡/平台）
    const shadow = CreateDisc('sr-ball-contact-shadow', { radius: 0.62, tessellation: 24 }, this.scene);
    shadow.rotationQuaternion = Quaternion.FromUnitVectorsToRef(
      this.shadowDiscLocalNormal,
      Vector3.Up(),
      new Quaternion(),
    );
    shadow.position.set(initialPosition[0], Math.max(0.03, initialPosition[1] - 0.44), initialPosition[2]);
    shadow.material = this.shadowMaterial;
    shadow.isPickable = false;
    this.contactShadowMesh = shadow;
  }

  public updateGroundShadow(
    ballPos: Vec3,
    surfaceY: number | null,
    grounded: boolean,
    surfaceNormal: Vec3 | null = null,
  ): void {
    if (this.disposed || !this.contactShadowMesh || this.contactShadowMesh.isDisposed()) {
      return;
    }
    if (surfaceY === null) {
      this.contactShadowMesh.setEnabled(false);
      return;
    }
    const heightAbove = Math.max(0, ballPos[1] - 0.45 - surfaceY);
    if (heightAbove > 10) {
      this.contactShadowMesh.setEnabled(false);
      return;
    }

    if (surfaceNormal) {
      this.shadowNormalScratch.set(surfaceNormal[0], surfaceNormal[1], surfaceNormal[2]);
      if (this.shadowNormalScratch.lengthSquared() > 1e-6) {
        this.shadowNormalScratch.normalize();
      } else {
        this.shadowNormalScratch.set(0, 1, 0);
      }
    } else {
      this.shadowNormalScratch.set(0, 1, 0);
    }

    Quaternion.FromUnitVectorsToRef(
      this.shadowDiscLocalNormal,
      this.shadowNormalScratch,
      this.shadowQuatScratch,
    );
    if (!this.contactShadowMesh.rotationQuaternion) {
      this.contactShadowMesh.rotationQuaternion = this.shadowQuatScratch.clone();
    } else {
      this.contactShadowMesh.rotationQuaternion.copyFrom(this.shadowQuatScratch);
    }

    this.contactShadowMesh.setEnabled(true);
    this.contactShadowMesh.position.set(
      ballPos[0] + this.shadowNormalScratch.x * CONTACT_SHADOW_LIFT,
      surfaceY + this.shadowNormalScratch.y * CONTACT_SHADOW_LIFT,
      ballPos[2] + this.shadowNormalScratch.z * CONTACT_SHADOW_LIFT,
    );
    const scale = grounded ? 0.92 : Math.max(0.52, 1.05 - heightAbove * 0.09);
    this.contactShadowMesh.scaling.set(scale, scale, scale);
    this.shadowMaterial.alpha = grounded
      ? 0.72
      : Math.max(0.28, 0.88 - heightAbove * 0.09);
  }

  public syncBallPosition(position: Vec3, horizontalSpeed: number, dtSec: number): void {
    if (this.disposed) {
      return;
    }
    if (this.trailAnchor && !this.trailAnchor.isDisposed()) {
      this.trailAnchor.position.set(position[0], position[1], position[2]);
    }
    if (this.ambientDustEmitter && !this.ambientDustEmitter.isDisposed()) {
      this.ambientDustEmitter.position.set(position[0], position[1] + 2.2, position[2] + 8.5);
    }
    const speedRatio = Math.max(0.18, Math.min(1, horizontalSpeed / 6.5));
    const comboBoost = this.comboCount >= 10 ? 1.15 : this.comboCount >= 3 ? 1.07 : 1.0;
    this.trailMaterial.alpha = this.reducedMotion
      ? 0.16 * speedRatio
      : Math.min(0.58, 0.48 * speedRatio * comboBoost);

    if (this.comboHaloMesh && this.comboHaloMaterial && this.comboCount >= 3) {
      this.comboHaloMesh.setEnabled(true);
      if (!this.reducedMotion) {
        this.comboHaloMesh.rotation.y += dtSec * (1.8 + Math.min(3, this.comboCount * 0.1));
      }
      this.comboHaloMaterial.alpha = this.reducedMotion ? 0.42 : 0.62;
      const haloColor =
        this.comboCount >= 20
          ? ART_PALETTE.reward
          : this.comboCount >= 10
            ? ART_PALETTE.accent
            : ART_PALETTE.reward;
      this.comboHaloMaterial.emissiveColor = Color3.FromHexString(haloColor);
    } else if (this.comboHaloMesh) {
      this.comboHaloMesh.setEnabled(false);
    }

    this.auraPulseSec += Math.max(0, dtSec);
    if (this.magnetAuraMesh && this.magnetAuraMaterial) {
      this.magnetAuraMesh.setEnabled(this.magnetAuraActive);
      if (this.magnetAuraActive) {
        const pulse = this.reducedMotion ? 1 : 0.94 + Math.sin(this.auraPulseSec * 6.5) * 0.08;
        this.magnetAuraMesh.scaling.set(pulse, pulse, pulse);
        if (!this.reducedMotion) {
          this.magnetAuraMesh.rotation.y += dtSec * 3.2;
          this.magnetAuraMesh.rotation.z = Math.sin(this.auraPulseSec * 2.8) * 0.35;
        }
        this.magnetAuraMaterial.alpha = this.reducedMotion ? 0.5 : 0.65;
      }
    }

    if (this.shieldDomeMesh && this.shieldDomeMaterial && this.shieldRingMesh && this.shieldRingMaterial) {
      this.shieldDomeMesh.setEnabled(this.shieldAuraActive);
      this.shieldRingMesh.setEnabled(this.shieldAuraActive);
      if (this.shieldAuraActive) {
        const breathe = this.reducedMotion ? 1 : 1 + Math.sin(this.auraPulseSec * 4.2) * 0.035;
        this.shieldDomeMesh.scaling.set(breathe, breathe, breathe);
        this.shieldDomeMaterial.alpha = this.reducedMotion
          ? 0.22
          : 0.22 + Math.sin(this.auraPulseSec * 5.0) * 0.05;
        if (!this.reducedMotion) {
          this.shieldRingMesh.rotation.y -= dtSec * 2.4;
          this.shieldRingMesh.rotation.z = Math.cos(this.auraPulseSec * 2.2) * 0.26;
        }
        this.shieldRingMaterial.alpha = this.reducedMotion ? 0.52 : 0.7;
      }
    }
  }

  public resetBallTrail(position?: Vec3): void {
    if (position && this.trailAnchor && !this.trailAnchor.isDisposed()) {
      this.trailAnchor.position.set(position[0], position[1], position[2]);
    }
    if (this.trailMesh && !this.trailMesh.isDisposed()) {
      this.trailMesh.reset();
    }
  }

  public detachBallEffects(): void {
    if (this.trailMesh) {
      if (!this.trailMesh.isDisposed()) {
        this.trailMesh.stop();
        this.trailMesh.dispose(false, false);
      }
      this.trailMesh = null;
    }
    if (this.comboHaloMesh) {
      if (!this.comboHaloMesh.isDisposed()) {
        this.comboHaloMesh.dispose(false, false);
      }
      this.comboHaloMesh = null;
    }
    if (this.comboHaloMaterial) {
      this.comboHaloMaterial.dispose(false, true);
      this.comboHaloMaterial = null;
    }
    if (this.magnetAuraMesh) {
      if (!this.magnetAuraMesh.isDisposed()) {
        this.magnetAuraMesh.dispose(false, false);
      }
      this.magnetAuraMesh = null;
    }
    if (this.magnetAuraMaterial) {
      this.magnetAuraMaterial.dispose(false, true);
      this.magnetAuraMaterial = null;
    }
    if (this.shieldDomeMesh) {
      if (!this.shieldDomeMesh.isDisposed()) {
        this.shieldDomeMesh.dispose(false, false);
      }
      this.shieldDomeMesh = null;
    }
    if (this.shieldDomeMaterial) {
      this.shieldDomeMaterial.dispose(false, true);
      this.shieldDomeMaterial = null;
    }
    if (this.shieldRingMesh) {
      if (!this.shieldRingMesh.isDisposed()) {
        this.shieldRingMesh.dispose(false, false);
      }
      this.shieldRingMesh = null;
    }
    if (this.shieldRingMaterial) {
      this.shieldRingMaterial.dispose(false, true);
      this.shieldRingMaterial = null;
    }
    if (this.contactShadowMesh) {
      if (!this.contactShadowMesh.isDisposed()) {
        this.contactShadowMesh.dispose(false, false);
      }
      this.contactShadowMesh = null;
    }
    if (this.trailAnchor) {
      if (!this.trailAnchor.isDisposed()) {
        this.trailAnchor.dispose(false, false);
      }
      this.trailAnchor = null;
    }
  }

  public setBallSkin(skinId: string): void {
    const skin = resolveBallSkinPreset(skinId);
    this.skinId = skin.id;
    this.trailMaterial.albedoColor = Color3.FromHexString(skin.energyHex);
  }

  public setComboState(count: number): void {
    this.comboCount = Math.max(0, count);
    if (this.trailMesh && !this.trailMesh.isDisposed()) {
      this.trailMesh.diameter = resolveTrailDiameter(this.comboCount);
    }
  }

  public setPowerupAuras(magnetActive: boolean, shieldActive: boolean): void {
    this.magnetAuraActive = Boolean(magnetActive);
    this.shieldAuraActive = Boolean(shieldActive);
    if (this.magnetAuraMesh && !this.magnetAuraMesh.isDisposed()) {
      this.magnetAuraMesh.setEnabled(this.magnetAuraActive);
    }
    if (this.shieldDomeMesh && !this.shieldDomeMesh.isDisposed()) {
      this.shieldDomeMesh.setEnabled(this.shieldAuraActive);
    }
    if (this.shieldRingMesh && !this.shieldRingMesh.isDisposed()) {
      this.shieldRingMesh.setEnabled(this.shieldAuraActive);
    }
  }

  public setQualityPreset(preset: QualityPreset): void {
    if (this.disposed) {
      return;
    }
    const changed = this.qualityPreset !== preset;
    this.qualityPreset = preset;
    this.syncTrailState();
    if (changed) {
      this.disposePooledParticles();
      this.buildPooledParticles();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.syncTrailState();
    this.syncAmbientDustState();
  }

  public spawnCollisionSparks(position: Vec3, impact = 3.5): void {
    if (this.disposed) {
      return;
    }
    if (!this.reducedMotion) {
      const endScale = Math.min(2.4, 1.2 + impact * 0.14);
      this.triggerRing(position, ART_PALETTE.danger, 0.42, endScale, 0.28, 0.88);
    }
    if (this.collisionEmitter && this.collisionSystem) {
      this.collisionEmitter.position.set(position[0], position[1], position[2]);
      this.collisionSystem.color1 = Color4.FromHexString(`${ART_PALETTE.danger}FF`);
      this.collisionSystem.color2 = Color4.FromHexString(`${ART_PALETTE.reward}FF`);
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.collisionSystem.manualEmitCount = this.reducedMotion
        ? Math.min(6, budget)
        : Math.min(budget, Math.round(12 + impact * 2));
      this.collisionSystem.start();
    }
  }

  public spawnHazardBurst(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.triggerRing(position, ART_PALETTE.danger, 0.55, 2.8, this.reducedMotion ? 0.24 : 0.42, 0.92);
    this.spawnCollisionSparks(position, 6.0);
  }

  public spawnPortalFlash(from: Vec3, to: Vec3): void {
    if (this.disposed) {
      return;
    }
    // 门洞竖向青紫跃迁环（与终点星门保持同一视觉语言）+ 落点柔和扩散脉冲
    this.triggerRing(
      from,
      ART_PALETTE.edge,
      0.58,
      2.75,
      this.reducedMotion ? 0.22 : 0.4,
      0.9,
      true,
    );
    this.triggerRing(
      to,
      '#B56BFF',
      0.52,
      2.9,
      this.reducedMotion ? 0.24 : 0.44,
      0.92,
      true,
    );
    if (!this.reducedMotion) {
      this.triggerRing(from, '#B56BFF', 0.36, 1.95, 0.32, 0.74, true);
      this.triggerRing(to, ART_PALETTE.edge, 0.36, 2.05, 0.36, 0.78, true);
      this.triggerRing(
        [to[0], Math.max(0.06, to[1] - 0.82), to[2]],
        ART_PALETTE.edge,
        0.55,
        2.3,
        0.44,
        0.58,
        false,
      );
    }
  }

  public spawnBoostBurst(position: Vec3, direction: readonly [number, number]): void {
    if (this.disposed) {
      return;
    }
    const burstPos: Vec3 = [position[0], position[1] + 0.18, position[2]];
    this.triggerRing(
      burstPos,
      ART_PALETTE.edge,
      0.62,
      2.85,
      this.reducedMotion ? 0.2 : 0.34,
      0.92,
    );
    if (!this.reducedMotion) {
      this.triggerRing(
        [position[0], position[1] + 0.32, position[2]],
        ART_PALETTE.reward,
        0.44,
        2.15,
        0.26,
        0.82,
      );
    }
    if (this.coinBurstEmitter && this.coinBurstSystem) {
      this.coinBurstEmitter.position.set(
        position[0] - direction[0] * 0.2,
        position[1] + 0.35,
        position[2] - direction[1] * 0.2,
      );
      this.coinBurstSystem.color1 = Color4.FromHexString(`${ART_PALETTE.edge}FF`);
      this.coinBurstSystem.color2 = Color4.FromHexString(`${ART_PALETTE.reward}FF`);
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.coinBurstSystem.manualEmitCount = this.reducedMotion
        ? Math.min(8, budget)
        : Math.min(budget, 22);
      this.coinBurstSystem.start();
    }
  }

  public spawnJumpPadBurst(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.triggerRing(
      [position[0], position[1] + 0.12, position[2]],
      ART_PALETTE.safe,
      0.7,
      3.05,
      this.reducedMotion ? 0.22 : 0.42,
      0.94,
    );
    if (!this.reducedMotion) {
      this.triggerRing(
        [position[0], position[1] + 0.46, position[2]],
        ART_PALETTE.edge,
        0.48,
        2.35,
        0.34,
        0.84,
      );
    }
    if (this.coinBurstEmitter && this.coinBurstSystem) {
      this.coinBurstEmitter.position.set(position[0], position[1] + 0.25, position[2]);
      this.coinBurstSystem.color1 = Color4.FromHexString(`${ART_PALETTE.safe}FF`);
      this.coinBurstSystem.color2 = Color4.FromHexString(`${ART_PALETTE.edge}FF`);
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.coinBurstSystem.manualEmitCount = this.reducedMotion
        ? Math.min(8, budget)
        : Math.min(budget, 20);
      this.coinBurstSystem.start();
    }
  }

  public spawnBumperShockwave(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    const shockPos: Vec3 = [position[0], position[1] + 0.62, position[2]];
    this.triggerRing(
      shockPos,
      '#FF4FD8',
      0.78,
      3.35,
      this.reducedMotion ? 0.22 : 0.36,
      0.95,
    );
    if (!this.reducedMotion) {
      this.triggerRing(
        [position[0], position[1] + 0.45, position[2]],
        ART_PALETTE.reward,
        0.62,
        2.55,
        0.28,
        0.86,
      );
    }
    if (this.collisionEmitter && this.collisionSystem) {
      this.collisionEmitter.position.set(shockPos[0], shockPos[1], shockPos[2]);
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.collisionSystem.manualEmitCount = this.reducedMotion
        ? Math.min(6, budget)
        : Math.min(budget, 18);
      this.collisionSystem.start();
    }
  }

  public spawnDashBurst(position: Vec3, direction: readonly [number, number]): void {
    if (this.disposed) {
      return;
    }
    const burstPos: Vec3 = [
      position[0] - direction[0] * 0.28,
      position[1],
      position[2] - direction[1] * 0.28,
    ];
    this.triggerRing(
      burstPos,
      ART_PALETTE.edge,
      0.48,
      2.65,
      this.reducedMotion ? 0.18 : 0.32,
      0.92,
      true,
    );
    if (!this.reducedMotion) {
      this.triggerRing(
        [position[0], position[1] - 0.12, position[2]],
        ART_PALETTE.accent,
        0.55,
        2.35,
        0.28,
        0.84,
      );
    }
    if (this.coinBurstEmitter && this.coinBurstSystem) {
      this.coinBurstEmitter.position.set(burstPos[0], burstPos[1], burstPos[2]);
      this.coinBurstSystem.color1 = Color4.FromHexString(`${ART_PALETTE.edge}FF`);
      this.coinBurstSystem.color2 = Color4.FromHexString(`${ART_PALETTE.accent}FF`);
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.coinBurstSystem.manualEmitCount = this.reducedMotion
        ? Math.min(6, budget)
        : Math.min(budget, 22);
      this.coinBurstSystem.start();
    }
  }

  public spawnPowerupPickupBurst(type: PowerupKind, position: Vec3): void {
    if (this.disposed) {
      return;
    }
    const primaryColor = type === 'magnet' ? ART_PALETTE.reward : ART_PALETTE.edge;
    const secondaryColor = type === 'magnet' ? '#FFB833' : '#9165FF';
    this.triggerRing(
      position,
      primaryColor,
      0.5,
      2.65,
      this.reducedMotion ? 0.2 : 0.38,
      0.92,
    );
    if (!this.reducedMotion) {
      this.triggerRing(position, secondaryColor, 0.38, 2.05, 0.32, 0.82, true);
    }
    if (this.coinBurstEmitter && this.coinBurstSystem) {
      this.coinBurstEmitter.position.set(position[0], position[1], position[2]);
      this.coinBurstSystem.color1 = Color4.FromHexString(`${primaryColor}FF`);
      this.coinBurstSystem.color2 = Color4.FromHexString(`${secondaryColor}FF`);
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.coinBurstSystem.manualEmitCount = this.reducedMotion
        ? Math.min(8, budget)
        : Math.min(budget, 20);
      this.coinBurstSystem.start();
    }
  }

  public spawnShieldBreakBurst(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.triggerRing(
      position,
      ART_PALETTE.edge,
      0.7,
      3.45,
      this.reducedMotion ? 0.22 : 0.42,
      0.96,
    );
    if (!this.reducedMotion) {
      this.triggerRing(position, '#E8FCFF', 0.55, 2.85, 0.34, 0.9, true);
      this.triggerRing(position, ART_PALETTE.accent, 0.48, 2.55, 0.38, 0.8);
    }
    if (this.collisionEmitter && this.collisionSystem) {
      this.collisionEmitter.position.set(position[0], position[1], position[2]);
      this.collisionSystem.color1 = Color4.FromHexString(`${ART_PALETTE.edge}FF`);
      this.collisionSystem.color2 = Color4.FromHexString('#E8FCFFFF');
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.collisionSystem.manualEmitCount = this.reducedMotion
        ? Math.min(8, budget)
        : Math.min(budget, 26);
      this.collisionSystem.start();
    }
  }

  public spawnCoinBurst(position: Vec3, comboCount = this.comboCount): void {
    if (this.disposed) {
      return;
    }
    if (!this.reducedMotion) {
      this.triggerRing(position, ART_PALETTE.reward, 0.45, 2.15, 0.34, 0.88);
      this.triggerRing(
        [position[0], position[1] + 0.12, position[2]],
        comboCount >= 10 ? ART_PALETTE.accent : ART_PALETTE.edge,
        0.3,
        1.55,
        0.26,
        0.72,
      );
    }

    if (this.coinBurstEmitter && this.coinBurstSystem) {
      this.coinBurstEmitter.position.set(position[0], position[1], position[2]);
      const isHighCombo = comboCount >= 10;
      this.coinBurstSystem.color1 = Color4.FromHexString(`${ART_PALETTE.reward}FF`);
      this.coinBurstSystem.color2 = isHighCombo
        ? Color4.FromHexString(`${ART_PALETTE.accent}FF`)
        : Color4.FromHexString(`${ART_PALETTE.edge}FF`);
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.coinBurstSystem.manualEmitCount = this.reducedMotion
        ? Math.min(6, budget)
        : Math.min(budget, isHighCombo ? 24 : 14);
      this.coinBurstSystem.start();
    }
  }

  public spawnPulseRing(
    position: Vec3,
    colorHex: string = ART_PALETTE.edge,
    endScale = 1.85,
  ): void {
    if (this.disposed || this.reducedMotion) {
      return;
    }
    this.triggerRing(position, colorHex, 0.45, endScale, 0.32, 0.65);
  }

  public spawnCheckpointPillar(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.triggerRing(
      [position[0], position[1] + 0.1, position[2]],
      ART_PALETTE.safe,
      0.9,
      3.0,
      this.reducedMotion ? 0.25 : 0.52,
      0.88,
    );

    const pillar = CreateCylinder(
      `sr-vfx-cp-pillar-${this.activePillars.length}`,
      {
        diameterTop: 1.4,
        diameterBottom: 1.7,
        height: 4.0,
        tessellation: 18,
        hasRings: false,
      },
      this.scene,
    );
    pillar.position.set(position[0], position[1] + 2.0, position[2]);
    pillar.material = this.pillarMaterial;
    pillar.isPickable = false;
    this.activePillars.push({ mesh: pillar, ageSec: 0 });
  }

  public spawnPortalEntryFlash(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    this.triggerRing(
      position,
      ART_PALETTE.edge,
      0.55,
      2.65,
      this.reducedMotion ? 0.22 : 0.42,
      0.92,
      true,
    );
    if (!this.reducedMotion) {
      this.triggerRing(position, ART_PALETTE.accent, 0.35, 1.95, 0.34, 0.8, true);
    }
  }

  public spawnGoalCelebration(position: Vec3): void {
    if (this.disposed) {
      return;
    }
    // 门洞竖向维度爆裂双环 + 地面金色扩散庆贺环
    this.triggerRing(
      position,
      ART_PALETTE.reward,
      0.6,
      3.6,
      this.reducedMotion ? 0.28 : 0.62,
      0.95,
      true,
    );
    if (!this.reducedMotion) {
      this.triggerRing(position, ART_PALETTE.edge, 0.45, 2.95, 0.5, 0.88, true);
      this.triggerRing(
        [position[0], Math.max(0.08, position[1] - 1.65), position[2]],
        ART_PALETTE.reward,
        0.95,
        3.9,
        0.64,
        0.85,
        false,
      );
    }
    if (this.celebrationEmitter && this.celebrationSystem) {
      this.celebrationEmitter.position.set(position[0], position[1], position[2]);
      const budget = QUALITY_PROFILES[this.qualityPreset].particleBudget;
      this.celebrationSystem.manualEmitCount = this.reducedMotion ? Math.min(14, budget) : budget;
      this.celebrationSystem.start();
    }
  }

  public clearLevelEffects(): void {
    this.comboCount = 0;
    this.magnetAuraActive = false;
    this.shieldAuraActive = false;
    this.detachBallEffects();
    for (const item of this.ringPool) {
      item.active = false;
      item.mesh.setEnabled(false);
    }
    for (const pillar of this.activePillars) {
      if (!pillar.mesh.isDisposed()) {
        pillar.mesh.dispose(false, false);
      }
    }
    this.activePillars.length = 0;
  }

  public update(dtSec: number): void {
    if (this.disposed || dtSec <= 0) {
      return;
    }

    for (const ring of this.ringPool) {
      if (!ring.active) {
        continue;
      }
      ring.ageSec += dtSec;
      const t = ring.ageSec / ring.durationSec;
      if (t >= 1) {
        ring.active = false;
        ring.mesh.setEnabled(false);
        continue;
      }
      const easeOut = 1 - (1 - t) * (1 - t);
      const s = ring.startScale + (ring.endScale - ring.startScale) * easeOut;
      ring.mesh.scaling.set(s, 1, s);
      ring.material.alpha = ring.baseAlpha * (1 - t);
    }

    for (const pillar of this.activePillars) {
      pillar.ageSec += dtSec;
      if (!pillar.mesh.isDisposed() && !this.reducedMotion) {
        pillar.mesh.rotation.y = pillar.ageSec * 0.9;
        const pulse = 0.92 + Math.sin(pillar.ageSec * 3.0) * 0.08;
        pillar.mesh.scaling.set(pulse, 1, pulse);
      }
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.clearLevelEffects();
    this.disposePooledParticles();
    for (const ring of this.ringPool) {
      if (!ring.mesh.isDisposed()) {
        ring.mesh.dispose(false, false);
      }
      ring.material.dispose(false, true);
    }
    this.ringPool.length = 0;
    this.trailMaterial.dispose(false, true);
    this.trailTexture.dispose();
    this.pillarMaterial.dispose(false, true);
    this.pillarTexture.dispose();
    this.shadowMaterial.dispose(false, true);
    this.shadowTexture.dispose();
    this.sparkTexture.dispose();
  }

  private syncAmbientDustState(): void {
    if (!this.ambientDustSystem) {
      return;
    }
    const shouldEmit = !this.disposed && !this.reducedMotion && this.qualityPreset !== 'low';
    if (shouldEmit) {
      this.ambientDustSystem.emitRate = this.qualityPreset === 'high' ? 14 : 8;
      if (!this.ambientDustSystem.isStarted()) {
        this.ambientDustSystem.start();
      }
    } else {
      this.ambientDustSystem.emitRate = 0;
    }
  }

  private syncTrailState(): void {
    const profile = QUALITY_PROFILES[this.qualityPreset];
    const shouldShow = profile.trailEnabled && !this.reducedMotion;
    if (this.trailMesh && !this.trailMesh.isDisposed()) {
      if (shouldShow) {
        this.trailMesh.reset();
        this.trailMesh.start();
        this.trailMesh.setEnabled(true);
      } else {
        this.trailMesh.stop();
        this.trailMesh.setEnabled(false);
      }
    }
  }

  private buildPooledParticles(): void {
    const capacity = QUALITY_PROFILES[this.qualityPreset].particleBudget;

    const coinEmitter = new TransformNode('sr-vfx-coin-emitter', this.scene);
    const coinSys = new ParticleSystem('sr-vfx-coin-burst', capacity, this.scene);
    coinSys.particleTexture = this.sparkTexture;
    coinSys.emitter = coinEmitter as unknown as Vector3;
    coinSys.minSize = 0.08;
    coinSys.maxSize = 0.22;
    coinSys.minLifeTime = 0.18;
    coinSys.maxLifeTime = 0.36;
    coinSys.minEmitPower = 1.8;
    coinSys.maxEmitPower = 4.2;
    coinSys.direction1 = new Vector3(-1, 0.5, -1);
    coinSys.direction2 = new Vector3(1, 2.2, 1);
    coinSys.gravity = new Vector3(0, -6.5, 0);
    coinSys.colorDead = new Color4(1, 0.83, 0.35, 0);
    coinSys.emitRate = 0;
    coinSys.blendMode = ParticleSystem.BLENDMODE_ADD;

    const collisionEmitter = new TransformNode('sr-vfx-collision-emitter', this.scene);
    const collisionSys = new ParticleSystem('sr-vfx-collision-sparks', capacity, this.scene);
    collisionSys.particleTexture = this.sparkTexture;
    collisionSys.emitter = collisionEmitter as unknown as Vector3;
    collisionSys.minSize = 0.08;
    collisionSys.maxSize = 0.2;
    collisionSys.minLifeTime = 0.16;
    collisionSys.maxLifeTime = 0.34;
    collisionSys.minEmitPower = 2.6;
    collisionSys.maxEmitPower = 5.4;
    collisionSys.direction1 = new Vector3(-1.4, 0.4, -1.4);
    collisionSys.direction2 = new Vector3(1.4, 2.0, 1.4);
    collisionSys.gravity = new Vector3(0, -8.5, 0);
    collisionSys.color1 = Color4.FromHexString(`${ART_PALETTE.danger}FF`);
    collisionSys.color2 = Color4.FromHexString(`${ART_PALETTE.reward}FF`);
    collisionSys.colorDead = new Color4(1, 0.27, 0.42, 0);
    collisionSys.emitRate = 0;
    collisionSys.blendMode = ParticleSystem.BLENDMODE_ADD;

    const celebEmitter = new TransformNode('sr-vfx-goal-emitter', this.scene);
    const celebSys = new ParticleSystem('sr-vfx-goal-celebration', capacity, this.scene);
    celebSys.particleTexture = this.sparkTexture;
    celebSys.emitter = celebEmitter as unknown as Vector3;
    celebSys.minSize = 0.14;
    celebSys.maxSize = 0.34;
    celebSys.minLifeTime = 0.45;
    celebSys.maxLifeTime = 0.95;
    celebSys.minEmitPower = 2.8;
    celebSys.maxEmitPower = 6.5;
    celebSys.direction1 = new Vector3(-1.4, 1.2, -1.4);
    celebSys.direction2 = new Vector3(1.4, 3.2, 1.4);
    celebSys.gravity = new Vector3(0, -5.2, 0);
    celebSys.color1 = Color4.FromHexString(`${ART_PALETTE.reward}FF`);
    celebSys.color2 = Color4.FromHexString(`${ART_PALETTE.edge}FF`);
    celebSys.colorDead = new Color4(0.57, 0.4, 1.0, 0);
    celebSys.emitRate = 0;
    celebSys.blendMode = ParticleSystem.BLENDMODE_ADD;

    const dustCapacity = this.qualityPreset === 'high' ? 48 : this.qualityPreset === 'medium' ? 28 : 8;
    const dustEmitter = new TransformNode('sr-vfx-dust-emitter', this.scene);
    dustEmitter.position.set(0, 3, 12);
    const dustSys = new ParticleSystem('sr-vfx-ambient-dust', dustCapacity, this.scene);
    dustSys.particleTexture = this.sparkTexture;
    dustSys.emitter = dustEmitter as unknown as Vector3;
    dustSys.minEmitBox = new Vector3(-14, -2.5, -14);
    dustSys.maxEmitBox = new Vector3(14, 6.5, 22);
    dustSys.minSize = 0.07;
    dustSys.maxSize = 0.16;
    dustSys.minLifeTime = 2.8;
    dustSys.maxLifeTime = 4.6;
    dustSys.minEmitPower = 0.15;
    dustSys.maxEmitPower = 0.45;
    dustSys.direction1 = new Vector3(-0.3, 0.15, -0.3);
    dustSys.direction2 = new Vector3(0.3, 0.55, 0.3);
    dustSys.gravity = new Vector3(0, 0, 0);
    dustSys.color1 = Color4.FromHexString('#39DFFF70');
    dustSys.color2 = Color4.FromHexString('#9165FF70');
    dustSys.colorDead = new Color4(0.22, 0.87, 1, 0);
    dustSys.blendMode = ParticleSystem.BLENDMODE_ADD;

    this.coinBurstEmitter = coinEmitter;
    this.coinBurstSystem = coinSys;
    this.collisionEmitter = collisionEmitter;
    this.collisionSystem = collisionSys;
    this.celebrationEmitter = celebEmitter;
    this.celebrationSystem = celebSys;
    this.ambientDustEmitter = dustEmitter;
    this.ambientDustSystem = dustSys;
    this.syncAmbientDustState();
  }

  private disposePooledParticles(): void {
    this.coinBurstSystem?.dispose(false);
    this.coinBurstSystem = null;
    if (this.coinBurstEmitter && !this.coinBurstEmitter.isDisposed()) {
      this.coinBurstEmitter.dispose(false, false);
    }
    this.coinBurstEmitter = null;

    this.collisionSystem?.dispose(false);
    this.collisionSystem = null;
    if (this.collisionEmitter && !this.collisionEmitter.isDisposed()) {
      this.collisionEmitter.dispose(false, false);
    }
    this.collisionEmitter = null;

    this.celebrationSystem?.dispose(false);
    this.celebrationSystem = null;
    if (this.celebrationEmitter && !this.celebrationEmitter.isDisposed()) {
      this.celebrationEmitter.dispose(false, false);
    }
    this.celebrationEmitter = null;

    this.ambientDustSystem?.dispose(false);
    this.ambientDustSystem = null;
    if (this.ambientDustEmitter && !this.ambientDustEmitter.isDisposed()) {
      this.ambientDustEmitter.dispose(false, false);
    }
    this.ambientDustEmitter = null;
  }

  private triggerRing(
    position: Vec3,
    colorHex: string,
    startScale: number,
    endScale: number,
    durationSec: number,
    baseAlpha: number,
    vertical = false,
  ): void {
    const slot = this.ringPool.find((item) => !item.active) ?? this.ringPool[0];
    if (!slot || slot.mesh.isDisposed()) {
      return;
    }
    slot.active = true;
    slot.ageSec = 0;
    slot.durationSec = durationSec;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.baseAlpha = baseAlpha;
    slot.material.emissiveColor = Color3.FromHexString(colorHex);
    slot.material.alpha = baseAlpha;
    slot.mesh.rotation.x = vertical ? Math.PI / 2 : 0;
    slot.mesh.position.set(position[0], position[1], position[2]);
    slot.mesh.scaling.set(startScale, 1, startScale);
    slot.mesh.setEnabled(true);
  }
}
