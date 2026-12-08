import { Constants } from '@babylonjs/core/Engines/constants';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Scene } from '@babylonjs/core/scene';
import { ART_PALETTE } from '@/game/contracts';
import type { InstantiatedAsset } from './CoreAssetLibrary';

export interface PortalAnimatorOptions {
  idPrefix: string;
  primaryHex?: string;
  secondaryHex?: string;
  vortexSpeed?: number;
  enableParticles?: boolean;
}

export interface PortalAnimatorHandle {
  readonly extraMeshes: AbstractMesh[];
  update: (elapsedSec: number, reducedMotion?: boolean) => void;
  dispose: () => void;
}

const PORTAL_CENTER_Y = 1.82;

function createPortalRuneRingTexture(
  scene: Scene,
  name: string,
  primaryHex: string,
  secondaryHex: string,
): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, false);
  const ctx = tex.getContext();
  const half = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const primary = Color3.FromHexString(primaryHex);
  const secondary = Color3.FromHexString(secondaryHex);
  const pr = Math.round(primary.r * 255);
  const pg = Math.round(primary.g * 255);
  const pb = Math.round(primary.b * 255);
  const sr = Math.round(secondary.r * 255);
  const sg = Math.round(secondary.g * 255);
  const sb = Math.round(secondary.b * 255);

  // 柔和逆向星云光晕与中心奇点微芒
  const coreGrad = ctx.createRadialGradient(half, half, 4, half, half, half * 0.94);
  coreGrad.addColorStop(0.0, `rgba(235, 250, 255, 0.52)`);
  coreGrad.addColorStop(0.22, `rgba(${pr}, ${pg}, ${pb}, 0.22)`);
  coreGrad.addColorStop(0.68, `rgba(${sr}, ${sg}, ${sb}, 0.08)`);
  coreGrad.addColorStop(0.9, `rgba(${pr}, ${pg}, ${pb}, 0.34)`);
  coreGrad.addColorStop(1.0, `rgba(${pr}, ${pg}, ${pb}, 0.0)`);
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.94, 0, Math.PI * 2);
  ctx.fill();

  // 分段科幻星门能量刻度弧线（逆向慢转制造虫洞景深错觉）
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = `rgba(${pr}, ${pg}, ${pb}, 0.85)`;
  for (let i = 0; i < 6; i += 1) {
    const start = (i * Math.PI) / 3 + 0.08;
    const end = start + Math.PI / 3 - 0.24;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.84, start, end);
    ctx.stroke();
  }

  // 内环细密光弧 + 对称能量节点
  ctx.lineWidth = 2.0;
  ctx.strokeStyle = `rgba(${sr}, ${sg}, ${sb}, 0.72)`;
  for (let i = 0; i < 12; i += 1) {
    const a = (i * Math.PI) / 6;
    const r0 = half * (i % 2 === 0 ? 0.66 : 0.72);
    const r1 = half * 0.79;
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(a) * r0, half + Math.sin(a) * r0);
    ctx.lineTo(half + Math.cos(a) * r1, half + Math.sin(a) * r1);
    ctx.stroke();
  }

  // 3 条细腻逆旋等离子丝带
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = `rgba(215, 246, 255, 0.55)`;
  for (let arm = 0; arm < 3; arm += 1) {
    const baseAngle = (arm * Math.PI * 2) / 3;
    ctx.beginPath();
    for (let step = 0; step <= 26; step += 1) {
      const t = step / 26;
      const r = half * (0.12 + 0.68 * t);
      const ang = baseAngle - t * 2.4;
      const px = half + Math.cos(ang) * r;
      const py = half + Math.sin(ang) * r;
      if (step === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
  }

  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

function createPortalSparkTexture(scene: Scene, name: string): DynamicTexture {
  const size = 64;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, false);
  const ctx = tex.getContext();
  const half = size * 0.5;
  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.32, 'rgba(130, 238, 255, 0.85)');
  grad.addColorStop(0.72, 'rgba(176, 112, 255, 0.25)');
  grad.addColorStop(1.0, 'rgba(145, 101, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

/**
 * 统一星门传送门多层动效控制器（适用于终点星门、中继跃迁门与资产展台）：
 * 1. 修复 glTF 节点 rotationQuaternion 导致的旋涡静止问题，使银河漩涡真实顺时针旋转并伴随虫洞呼吸脉动
 * 2. 叠加逆向旋转的全息星门符文/等离子丝带层，营造立体虫洞深度
 * 3. 双层交错向外扩散的空间引力波纹环，牵引玩家驶向传送门
 * 4. 内圈青蓝能源环与外脊紫红灯条互补呼吸脉动
 * 5. 轻量化环绕星尘粒子流，并在 reducedMotion 模式下自动降频减动效
 */
export function attachPortalVisualAnimator(
  scene: Scene,
  inst: InstantiatedAsset,
  options: PortalAnimatorOptions,
): PortalAnimatorHandle {
  const primaryHex = options.primaryHex ?? ART_PALETTE.edge;
  const secondaryHex = options.secondaryHex ?? '#D85BFF';
  const vortexSpeed = options.vortexSpeed ?? 1.65;
  const enableParticles = options.enableParticles ?? true;

  const extraMeshes: Mesh[] = [];
  const ownedTextures: DynamicTexture[] = [];
  const ownedMaterials: StandardMaterial[] = [];

  const vortexMesh = inst.meshes.find((m) => m.name.includes('portal_vortex')) ?? null;
  if (vortexMesh) {
    // glTF 加载的网格默认带有 rotationQuaternion，必须清空后 rotation.z 才会生效！
    vortexMesh.rotationQuaternion = null;
    vortexMesh.setPivotPoint(new Vector3(0, PORTAL_CENTER_Y, 0));
  }

  // 收集克隆材质用于内环与外脊呼吸光效
  const cyanMaterials: PBRMaterial[] = [];
  const accentMaterials: PBRMaterial[] = [];
  for (const mat of inst.ownedMaterials) {
    if (!(mat instanceof PBRMaterial)) {
      continue;
    }
    if (mat.name.includes('portal_cyan')) {
      cyanMaterials.push(mat);
    } else if (mat.name.includes('portal_magenta') || mat.name.includes('rib_glow')) {
      accentMaterials.push(mat);
    }
  }

  // 2. 逆向旋转的全息星门能量符文与等离子丝带层
  const runeTex = createPortalRuneRingTexture(
    scene,
    `${options.idPrefix}_rune_tex`,
    primaryHex,
    secondaryHex,
  );
  ownedTextures.push(runeTex);

  const runeMat = new StandardMaterial(`${options.idPrefix}_rune_mat`, scene);
  runeMat.disableLighting = true;
  runeMat.diffuseColor = Color3.Black();
  runeMat.specularColor = Color3.Black();
  runeMat.emissiveColor = Color3.Black();
  runeMat.emissiveTexture = runeTex;
  runeMat.opacityTexture = runeTex;
  runeMat.alpha = 0.72;
  runeMat.alphaMode = Constants.ALPHA_ADD;
  runeMat.backFaceCulling = false;
  runeMat.disableDepthWrite = true;
  ownedMaterials.push(runeMat);

  const counterSwirlDisc = CreateDisc(
    `${options.idPrefix}_counter_swirl`,
    { radius: 1.21, tessellation: 28 },
    scene,
  );
  counterSwirlDisc.parent = inst.root;
  counterSwirlDisc.position.set(0, PORTAL_CENTER_Y, -0.05);
  counterSwirlDisc.material = runeMat;
  counterSwirlDisc.isPickable = false;
  extraMeshes.push(counterSwirlDisc);

  // 3. 双层交错向外扩散的空间引力波纹环（沿门面法向前后微扩）
  const rippleRings: Array<{ mesh: Mesh; mat: StandardMaterial; phaseOffset: number }> = [];
  for (let i = 0; i < 2; i += 1) {
    const rMat = new StandardMaterial(`${options.idPrefix}_ripple_mat_${i}`, scene);
    rMat.disableLighting = true;
    rMat.diffuseColor = Color3.Black();
    rMat.specularColor = Color3.Black();
    rMat.emissiveColor = Color3.FromHexString(i === 0 ? primaryHex : secondaryHex);
    rMat.alpha = 0.48;
    rMat.alphaMode = Constants.ALPHA_ADD;
    rMat.disableDepthWrite = true;
    ownedMaterials.push(rMat);

    const rMesh = CreateTorus(
      `${options.idPrefix}_ripple_ring_${i}`,
      { diameter: 2.38, thickness: 0.042, tessellation: 32 },
      scene,
    );
    rMesh.parent = inst.root;
    rMesh.position.set(0, PORTAL_CENTER_Y, -0.08);
    // Torus 默认躺在 XZ 平面，绕 X 转 90° 后与竖立星门门面平行
    rMesh.rotation.x = Math.PI / 2;
    rMesh.material = rMat;
    rMesh.isPickable = false;
    extraMeshes.push(rMesh);
    rippleRings.push({ mesh: rMesh, mat: rMat, phaseOffset: i * 0.5 });
  }

  // 3.5 双颗沿星门环轨巡航的发光能源光球（180° 对称绕环巡游，强化传送门“充能就绪”动感）
  const orbMat = new StandardMaterial(`${options.idPrefix}_orb_mat`, scene);
  orbMat.disableLighting = true;
  orbMat.diffuseColor = Color3.Black();
  orbMat.specularColor = Color3.Black();
  orbMat.emissiveColor = Color3.FromHexString('#B4F6FF');
  orbMat.alpha = 0.92;
  orbMat.alphaMode = Constants.ALPHA_ADD;
  orbMat.disableDepthWrite = true;
  ownedMaterials.push(orbMat);

  const orbitalNodes: Array<{ mesh: Mesh; phase: number; zOffset: number }> = [];
  for (let i = 0; i < 2; i += 1) {
    const orb = CreateSphere(
      `${options.idPrefix}_orbit_node_${i}`,
      { diameter: 0.16, segments: 10 },
      scene,
    );
    orb.parent = inst.root;
    orb.material = orbMat;
    orb.isPickable = false;
    extraMeshes.push(orb);
    orbitalNodes.push({ mesh: orb, phase: i * Math.PI, zOffset: i === 0 ? -0.22 : 0.22 });
  }

  // 4. 环绕星门洞口的轻量化能量星尘粒子系统
  let particleEmitter: TransformNode | null = null;
  let particleSystem: ParticleSystem | null = null;

  if (enableParticles) {
    const sparkTex = createPortalSparkTexture(scene, `${options.idPrefix}_spark_tex`);
    ownedTextures.push(sparkTex);

    particleEmitter = new TransformNode(`${options.idPrefix}_particle_emitter`, scene);
    particleEmitter.parent = inst.root;
    particleEmitter.position.set(0, PORTAL_CENTER_Y, -0.06);

    const ps = new ParticleSystem(`${options.idPrefix}_particles`, 32, scene);
    ps.particleTexture = sparkTex;
    ps.emitter = particleEmitter as unknown as Vector3;
    ps.minEmitBox = new Vector3(-1.18, -1.18, -0.18);
    ps.maxEmitBox = new Vector3(1.18, 1.18, 0.18);
    ps.minSize = 0.09;
    ps.maxSize = 0.22;
    ps.minLifeTime = 0.85;
    ps.maxLifeTime = 1.65;
    ps.emitRate = 18;
    ps.minEmitPower = 0.25;
    ps.maxEmitPower = 0.72;
    ps.direction1 = new Vector3(-0.35, -0.2, -0.95);
    ps.direction2 = new Vector3(0.35, 0.45, 0.25);
    ps.gravity = new Vector3(0, 0.18, 0);
    ps.color1 = Color4.FromHexString(`${primaryHex}E6`);
    ps.color2 = Color4.FromHexString(`${secondaryHex}D4`);
    ps.colorDead = new Color4(0.35, 0.75, 1, 0);
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.start();
    particleSystem = ps;
  }

  let disposed = false;

  const update = (elapsedSec: number, reducedMotion = false) => {
    if (disposed) {
      return;
    }

    // 1. 主银河旋涡旋转 + 轻微虫洞呼吸伸缩
    if (vortexMesh && !vortexMesh.isDisposed()) {
      vortexMesh.rotation.z = -elapsedSec * (reducedMotion ? 0.38 : vortexSpeed);
      const pulse = reducedMotion ? 1.0 : 1.0 + Math.sin(elapsedSec * 2.6) * 0.032;
      vortexMesh.scaling.set(pulse, pulse, 1);
    }

    // 2. 逆向符文等离子层慢速反转
    if (!counterSwirlDisc.isDisposed()) {
      counterSwirlDisc.rotation.z = elapsedSec * (reducedMotion ? 0.22 : vortexSpeed * 0.64);
      const counterScale = reducedMotion ? 0.99 : 0.98 + Math.cos(elapsedSec * 2.1) * 0.025;
      counterSwirlDisc.scaling.set(counterScale, counterScale, 1);
      runeMat.alpha = reducedMotion ? 0.48 : 0.64 + Math.sin(elapsedSec * 3.1) * 0.14;
    }

    // 3. 双层空间引力波纹向前扩散并柔和淡出
    for (const ripple of rippleRings) {
      if (ripple.mesh.isDisposed()) {
        continue;
      }
      if (reducedMotion) {
        ripple.mesh.setEnabled(false);
        continue;
      }
      ripple.mesh.setEnabled(true);
      const cycle = (elapsedSec * 0.58 + ripple.phaseOffset) % 1;
      const eased = 1 - (1 - cycle) * (1 - cycle);
      const scale = 0.88 + eased * 0.38;
      ripple.mesh.scaling.set(scale, 1, scale);
      ripple.mesh.position.z = -0.08 - eased * 0.68;
      // 柔和出现 -> 渐隐消散
      const fadeIn = Math.min(1, cycle * 4.5);
      const fadeOut = Math.max(0, 1 - cycle);
      ripple.mat.alpha = fadeIn * fadeOut * fadeOut * 0.62;
    }

    // 3.5 双颗能源光球沿星门环形轨道平滑巡游
    for (const node of orbitalNodes) {
      if (node.mesh.isDisposed()) {
        continue;
      }
      if (reducedMotion) {
        node.mesh.setEnabled(false);
        continue;
      }
      node.mesh.setEnabled(true);
      const ang = elapsedSec * 1.9 + node.phase;
      const orbitR = 1.38;
      node.mesh.position.set(
        Math.cos(ang) * orbitR,
        PORTAL_CENTER_Y + Math.sin(ang) * orbitR,
        node.zOffset + Math.sin(elapsedSec * 3.4 + node.phase) * 0.06,
      );
      const s = 0.85 + 0.25 * Math.sin(elapsedSec * 6.0 + node.phase);
      node.mesh.scaling.setAll(s);
    }

    // 4. 门框青蓝内环与外脊紫红指示灯互补呼吸
    const cyanWave = reducedMotion ? 1.32 : 1.18 + Math.sin(elapsedSec * 3.2) * 0.34;
    for (const mat of cyanMaterials) {
      mat.emissiveIntensity = cyanWave;
    }
    const accentWave = reducedMotion ? 1.24 : 1.08 + Math.sin(elapsedSec * 3.2 - 1.15) * 0.4;
    for (const mat of accentMaterials) {
      mat.emissiveIntensity = accentWave;
    }

    // 5. 粒子发射速率响应减动效模式
    if (particleSystem) {
      particleSystem.emitRate = reducedMotion ? 0 : 18;
    }
  };

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    if (particleSystem) {
      particleSystem.stop();
      particleSystem.dispose(false);
      particleSystem = null;
    }
    if (particleEmitter && !particleEmitter.isDisposed()) {
      particleEmitter.dispose(false, false);
      particleEmitter = null;
    }
    for (const mesh of extraMeshes) {
      if (!mesh.isDisposed()) {
        mesh.dispose(false, false);
      }
    }
    for (const mat of ownedMaterials) {
      mat.dispose(false, true);
    }
    for (const tex of ownedTextures) {
      tex.dispose();
    }
  };

  return {
    extraMeshes,
    update,
    dispose,
  };
}
