import '@babylonjs/core/Layers/effectLayerSceneComponent';
import { Constants } from '@babylonjs/core/Engines/constants';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import type { Light } from '@babylonjs/core/Lights/light';
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer';
import { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import orbitThemeRaw from '@/content/themes/orbit.theme.json';
import { ART_PALETTE, SEMANTIC_LOCKED_COLORS } from '@/game/contracts';

export interface UnifiedThemeWhitelistOverrides {
  skyColors: [string, string, string];
  nebulaTint: string;
  fogColor: string;
  fogDensity: number;
  decorAccents: [string, string];
  surfaceTint: string;
}

export interface UnifiedThemePreset {
  id: string;
  styleVersion: string;
  lightingPreset: string;
  whitelistOverrides: UnifiedThemeWhitelistOverrides;
  lockedSemantics: typeof SEMANTIC_LOCKED_COLORS;
}

export interface LevelAtmospherePreset {
  readonly levelId: string;
  readonly skyClearHex: string;
  readonly fogColorHex: string;
  readonly fogDensity: number;
  readonly skyNebulaLift: readonly [number, number, number];
  readonly skyYawOffset: number;
  readonly hemiDiffuseHex: string;
  readonly hemiGroundHex: string;
  readonly hemiIntensity: number;
  readonly rimDiffuseHex: string;
  readonly rimIntensity: number;
  readonly vistaRimDiffuseHex: string;
  readonly vistaRimIntensity: number;
  readonly planetFresnelHex: string;
  readonly coronaAlpha: number;
}

export interface UnifiedEnvironmentHandle {
  readonly theme: UnifiedThemePreset;
  readonly glowLayer: GlowLayer;
  readonly environmentTexture: RawCubeTexture;
  readonly skyboxMesh: Mesh;
  readonly lights: Light[];
  setReducedMotion: (reduced: boolean) => void;
  update: (elapsedSec: number, reducedMotion?: boolean) => void;
  applyLevelAtmosphere: (levelId: string) => void;
  dispose: () => void;
}

const DEFAULT_ORBIT_THEME: UnifiedThemePreset = {
  id: orbitThemeRaw.id,
  styleVersion: orbitThemeRaw.styleVersion,
  lightingPreset: orbitThemeRaw.lightingPreset,
  whitelistOverrides: {
    skyColors: [
      orbitThemeRaw.whitelistOverrides.skyColors[0] ?? ART_PALETTE.background,
      orbitThemeRaw.whitelistOverrides.skyColors[1] ?? '#131C3E',
      orbitThemeRaw.whitelistOverrides.skyColors[2] ?? '#23194D',
    ],
    nebulaTint: orbitThemeRaw.whitelistOverrides.nebulaTint,
    fogColor: orbitThemeRaw.whitelistOverrides.fogColor,
    fogDensity: orbitThemeRaw.whitelistOverrides.fogDensity,
    decorAccents: [
      orbitThemeRaw.whitelistOverrides.decorAccents[0] ?? ART_PALETTE.edge,
      orbitThemeRaw.whitelistOverrides.decorAccents[1] ?? ART_PALETTE.accent,
    ],
    surfaceTint: orbitThemeRaw.whitelistOverrides.surfaceTint,
  },
  lockedSemantics: SEMANTIC_LOCKED_COLORS,
};

const DEFAULT_LEVEL_ATMOSPHERE: LevelAtmospherePreset = {
  levelId: 'orbit-01',
  skyClearHex: '#080D20',
  fogColorHex: '#080D20',
  fogDensity: 0.0024,
  skyNebulaLift: [0, 0, 0],
  skyYawOffset: 0,
  hemiDiffuseHex: '#D4EAFF',
  hemiGroundHex: '#2E2B5C',
  hemiIntensity: 0.92,
  rimDiffuseHex: '#B595FF',
  rimIntensity: 0.78,
  vistaRimDiffuseHex: '#8A6BFF',
  vistaRimIntensity: 0.28,
  planetFresnelHex: '#368CE8',
  coronaAlpha: 0.72,
};

/**
 * 5 关渐进宇宙氛围预设（严格限定在审定蓝-紫-青霓虹科幻色谱内，绝不破坏赛道可读性或三大锁定语义色）：
 * - 雾浓度统一收轻至 0.0020–0.0027 远视距区间，确保 150m–220m 外的星门、浮岛、拱门与远端轨道清晰可辨并保有纵深层次
 * - orbit-01 星际起点：基准深空蓝宝石
 * - orbit-02 悬空之路：高空电青地平线，拉清晰度凸显斜坡与双分支
 * - orbit-03 旋转危机：深靛星云紫张力，凸显猩红激光与旋转扫杆
 * - orbit-04 极限跳跃：高空钴蓝星域，最轻雾度保障远距移动台落点可读
 * - orbit-05 星际穿越：星穹紫青虫洞共鸣，强化终章星门跃迁史诗感
 */
export const LEVEL_ATMOSPHERE_PRESETS: Readonly<Record<string, LevelAtmospherePreset>> = {
  'orbit-01': DEFAULT_LEVEL_ATMOSPHERE,
  'orbit-02': {
    levelId: 'orbit-02',
    skyClearHex: '#071026',
    fogColorHex: '#0A1630',
    fogDensity: 0.0022,
    skyNebulaLift: [0, 0.012, 0.024],
    skyYawOffset: 0.38,
    hemiDiffuseHex: '#D6F3FF',
    hemiGroundHex: '#24335E',
    hemiIntensity: 0.95,
    rimDiffuseHex: '#6BD8FF',
    rimIntensity: 0.82,
    vistaRimDiffuseHex: '#4AC4FF',
    vistaRimIntensity: 0.32,
    planetFresnelHex: '#39DFFF',
    coronaAlpha: 0.76,
  },
  'orbit-03': {
    levelId: 'orbit-03',
    skyClearHex: '#0B0A24',
    fogColorHex: '#110E2E',
    fogDensity: 0.0027,
    skyNebulaLift: [0.018, 0.004, 0.032],
    skyYawOffset: 0.95,
    hemiDiffuseHex: '#D2E4FF',
    hemiGroundHex: '#33255E',
    hemiIntensity: 0.9,
    rimDiffuseHex: '#9E78FF',
    rimIntensity: 0.86,
    vistaRimDiffuseHex: '#9165FF',
    vistaRimIntensity: 0.34,
    planetFresnelHex: '#7C6BFF',
    coronaAlpha: 0.78,
  },
  'orbit-04': {
    levelId: 'orbit-04',
    skyClearHex: '#060E24',
    fogColorHex: '#08142C',
    fogDensity: 0.002,
    skyNebulaLift: [0.004, 0.016, 0.028],
    skyYawOffset: 1.62,
    hemiDiffuseHex: '#CEF0FF',
    hemiGroundHex: '#1E3158',
    hemiIntensity: 0.94,
    rimDiffuseHex: '#52D1FF',
    rimIntensity: 0.84,
    vistaRimDiffuseHex: '#3EB8FF',
    vistaRimIntensity: 0.33,
    planetFresnelHex: '#38B6FF',
    coronaAlpha: 0.74,
  },
  'orbit-05': {
    levelId: 'orbit-05',
    skyClearHex: '#0D0A28',
    fogColorHex: '#131034',
    fogDensity: 0.0026,
    skyNebulaLift: [0.022, 0.008, 0.038],
    skyYawOffset: 2.28,
    hemiDiffuseHex: '#DCE8FF',
    hemiGroundHex: '#382866',
    hemiIntensity: 0.94,
    rimDiffuseHex: '#B07DFF',
    rimIntensity: 0.9,
    vistaRimDiffuseHex: '#A46EFF',
    vistaRimIntensity: 0.38,
    planetFresnelHex: '#6E8CFF',
    coronaAlpha: 0.82,
  },
  'orbit-06': {
    levelId: 'orbit-06',
    skyClearHex: '#060C28',
    fogColorHex: '#0A133A',
    fogDensity: 0.0019,
    skyNebulaLift: [0.024, 0.006, 0.036],
    skyYawOffset: 2.95,
    hemiDiffuseHex: '#D8ECFF',
    hemiGroundHex: '#2B1E5E',
    hemiIntensity: 0.95,
    rimDiffuseHex: '#FF5CE1',
    rimIntensity: 0.92,
    vistaRimDiffuseHex: '#39DFFF',
    vistaRimIntensity: 0.4,
    planetFresnelHex: '#FF6AE8',
    coronaAlpha: 0.84,
  },
  'orbit-07': {
    levelId: 'orbit-07',
    skyClearHex: '#051324',
    fogColorHex: '#081D34',
    fogDensity: 0.0018,
    skyNebulaLift: [0.002, 0.024, 0.034],
    skyYawOffset: 3.72,
    hemiDiffuseHex: '#E0F7FF',
    hemiGroundHex: '#1F3A60',
    hemiIntensity: 0.98,
    rimDiffuseHex: '#7EF3FF',
    rimIntensity: 0.88,
    vistaRimDiffuseHex: '#A68BFF',
    vistaRimIntensity: 0.36,
    planetFresnelHex: '#7AF6FF',
    coronaAlpha: 0.8,
  },
  'orbit-08': {
    levelId: 'orbit-08',
    skyClearHex: '#0D0826',
    fogColorHex: '#150F38',
    fogDensity: 0.0021,
    skyNebulaLift: [0.028, 0.012, 0.042],
    skyYawOffset: 4.55,
    hemiDiffuseHex: '#EFEAFF',
    hemiGroundHex: '#34245C',
    hemiIntensity: 0.94,
    rimDiffuseHex: '#FFD57A',
    rimIntensity: 0.9,
    vistaRimDiffuseHex: '#B680FF',
    vistaRimIntensity: 0.42,
    planetFresnelHex: '#FFC966',
    coronaAlpha: 0.86,
  },
};

export function resolveLevelAtmospherePreset(levelId: string): LevelAtmospherePreset {
  return LEVEL_ATMOSPHERE_PRESETS[levelId] ?? DEFAULT_LEVEL_ATMOSPHERE;
}

export function resolveUnifiedThemePreset(themeId = 'orbit'): UnifiedThemePreset {
  if (themeId !== 'orbit') {
    return DEFAULT_ORBIT_THEME;
  }
  return DEFAULT_ORBIT_THEME;
}

/**
 * 确定性程序化深空工作室反射立方体贴图（IBL）：
 * 为金属装甲斜面、星环拱门钛银肋壳、晶簇刻面、金色星球币与主角球光滑玻璃外壳提供高对比冷青/银紫反射。
 */
function createSpaceReflectionCubemap(scene: Scene, theme: UnifiedThemePreset): RawCubeTexture {
  const size = 64;
  const cyan = Color3.FromHexString(theme.whitelistOverrides.decorAccents[0]);
  const violet = Color3.FromHexString(theme.whitelistOverrides.nebulaTint);
  const deep = Color3.FromHexString(theme.whitelistOverrides.skyColors[0]);

  const faces: Uint8Array[] = [];

  const faceDir = (face: number, u: number, v: number): [number, number, number] => {
    switch (face) {
      case 0:
        return [1, -v, -u];
      case 1:
        return [-1, -v, u];
      case 2:
        return [u, 1, v];
      case 3:
        return [u, -1, -v];
      case 4:
        return [u, -v, 1];
      default:
        return [-u, -v, -1];
    }
  };

  for (let f = 0; f < 6; f += 1) {
    const buf = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      const v = (2 * (y + 0.5)) / size - 1;
      for (let x = 0; x < size; x += 1) {
        const u = (2 * (x + 0.5)) / size - 1;
        const [dx, dy, dz] = faceDir(f, u, v);
        const len = Math.hypot(dx, dy, dz) || 1;
        const nx = dx / len;
        const ny = dy / len;
        const nz = dz / len;

        const horizonBand = Math.exp(-((ny - 0.12) ** 2) / (2 * 0.28 * 0.28));
        const keyBroad = Math.max(0, nx * -0.35 + ny * 0.82 + nz * -0.45) ** 3;
        const keySpec = Math.max(0, nx * -0.35 + ny * 0.82 + nz * -0.45) ** 16;
        const rimViolet = Math.max(0, nx * 0.72 + ny * 0.3 + nz * 0.62) ** 4;
        const rimCyan = Math.max(0, nx * -0.72 + ny * 0.24 + nz * 0.65) ** 4;
        const topSky = Math.max(0, ny);
        const underBounce = Math.max(0, -ny) * 0.18;

        const r = Math.min(
          1,
          Math.max(
            0,
            0.11 +
              deep.r * 1.65 +
              violet.r * (0.48 * horizonBand + 0.62 * rimViolet) +
              cyan.r * (0.3 * horizonBand + 0.68 * rimCyan) +
              0.52 * keyBroad +
              0.85 * keySpec +
              0.24 * topSky +
              0.1 * underBounce,
          ),
        );
        const g = Math.min(
          1,
          Math.max(
            0,
            0.16 +
              deep.g * 1.75 +
              violet.g * (0.4 * horizonBand + 0.5 * rimViolet) +
              cyan.g * (0.5 * horizonBand + 0.86 * rimCyan) +
              0.58 * keyBroad +
              0.92 * keySpec +
              0.3 * topSky +
              0.15 * underBounce,
          ),
        );
        const b = Math.min(
          1,
          Math.max(
            0,
            0.28 +
              deep.b * 1.95 +
              violet.b * (0.62 * horizonBand + 0.78 * rimViolet) +
              cyan.b * (0.58 * horizonBand + 0.96 * rimCyan) +
              0.66 * keyBroad +
              1.0 * keySpec +
              0.44 * topSky +
              0.28 * underBounce,
          ),
        );

        const idx = (y * size + x) * 4;
        buf[idx] = Math.round(r * 255);
        buf[idx + 1] = Math.round(g * 255);
        buf[idx + 2] = Math.round(b * 255);
        buf[idx + 3] = 255;
      }
    }
    faces.push(buf);
  }

  const cubeTex = new RawCubeTexture(
    scene,
    faces,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_UNSIGNED_BYTE,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  cubeTex.name = 'sr-unified-space-ibl';
  return cubeTex;
}

/**
 * 电影级深空蓝紫银河星云穹顶（参考 01/霓虹浮岛星际竞速冒险.png 与 06/科幻核心资产概念图 远景参考）：
 * - 深邃天顶与斜向蓝紫-品红银河星尘云带 + 暗尘埃裂隙层次
 * - 1,900 颗多色温锐利微点繁星与银河星团，不含粗糙扁平 2D 行星与大十字星
 */
function createUnifiedSpaceSkybox(
  scene: Scene,
  theme: UnifiedThemePreset,
): { mesh: Mesh; material: StandardMaterial; texture: DynamicTexture } {
  const w = 2048;
  const h = 1024;
  const tex = new DynamicTexture('sr-space-sky-tex', { width: w, height: h }, scene, false);
  const ctx = tex.getContext();

  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0.0, '#030614');
  bgGrad.addColorStop(0.28, theme.whitelistOverrides.skyColors[0]);
  bgGrad.addColorStop(0.52, '#101B44');
  bgGrad.addColorStop(0.72, '#1A1446');
  bgGrad.addColorStop(1.0, '#030614');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  let seed = 202609;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 斜向银河主星云云带（蓝宝石/星云紫/电青/暗品红 60 层有机丝缕叠绘）
  const nebulaPalette = [
    [28, 78, 188],
    [104, 52, 206],
    [152, 68, 232],
    [34, 174, 234],
    [72, 40, 156],
    [186, 74, 214],
  ] as const;

  for (let i = 0; i < 60; i += 1) {
    const t = i / 60;
    const cx = (t * 1.04 + (nextRand() - 0.5) * 0.09) * w;
    const bandY = h * (0.46 + 0.16 * Math.sin(t * Math.PI * 2 + 0.55));
    const cy = bandY + (nextRand() - 0.5) * h * 0.24;
    const rx = 120 + nextRand() * 290;
    const ry = rx * (0.34 + nextRand() * 0.36);
    const col = nebulaPalette[i % nebulaPalette.length]!;
    const alpha = 0.055 + nextRand() * 0.105;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.32 + (nextRand() - 0.5) * 0.42);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.04, 0, 0, rx);
    g.addColorStop(0, `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${alpha.toFixed(3)})`);
    g.addColorStop(0.5, `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${(alpha * 0.34).toFixed(3)})`);
    g.addColorStop(1, 'rgba(4, 8, 24, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 银河中心暗宇宙尘埃裂隙（增强蓝紫星云明暗对比）
  for (let i = 0; i < 16; i += 1) {
    const t = i / 16;
    const cx = (t + (nextRand() - 0.5) * 0.06) * w;
    const cy = h * (0.46 + 0.16 * Math.sin(t * Math.PI * 2 + 0.55)) + (nextRand() - 0.5) * 32;
    const rx = 90 + nextRand() * 140;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.28 + (nextRand() - 0.5) * 0.25);
    ctx.scale(1, 0.26);
    const dg = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
    dg.addColorStop(0, 'rgba(3, 6, 20, 0.34)');
    dg.addColorStop(1, 'rgba(3, 6, 20, 0)');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 1,900 颗多色温锐利微点繁星 + 细腻星团光斑
  for (let i = 0; i < 1900; i += 1) {
    const sx = nextRand() * w;
    const alongBand = nextRand() < 0.52;
    const sy = alongBand
      ? Math.max(
          8,
          Math.min(
            h - 8,
            h * (0.46 + 0.16 * Math.sin((sx / w) * Math.PI * 2 + 0.55)) +
              (nextRand() + nextRand() - 1) * h * 0.21,
          ),
        )
      : nextRand() * h;

    const sizeRoll = nextRand();
    const radius = sizeRoll > 0.985 ? 1.5 : sizeRoll > 0.89 ? 0.95 : 0.55;
    const alpha = 0.28 + nextRand() * 0.7;
    const tintRoll = nextRand();

    if (sizeRoll > 0.982) {
      const halo = ctx.createRadialGradient(sx, sy, 0.4, sx, sy, 6.2);
      halo.addColorStop(
        0,
        tintRoll > 0.55
          ? `rgba(162, 234, 255, ${(alpha * 0.46).toFixed(2)})`
          : `rgba(218, 190, 255, ${(alpha * 0.42).toFixed(2)})`,
      );
      halo.addColorStop(1, 'rgba(8, 14, 42, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, 6.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle =
      tintRoll > 0.78
        ? `rgba(128, 234, 255, ${alpha.toFixed(2)})`
        : tintRoll > 0.58
          ? `rgba(208, 180, 255, ${alpha.toFixed(2)})`
          : tintRoll > 0.45
            ? `rgba(255, 240, 215, ${alpha.toFixed(2)})`
            : `rgba(240, 247, 255, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  tex.update(false);

  const skyMat = new StandardMaterial('sr-space-sky-mat', scene);
  skyMat.disableLighting = true;
  skyMat.diffuseColor = Color3.Black();
  skyMat.specularColor = Color3.Black();
  // StandardMaterial 中 emissiveColor 会与 emissiveTexture 相加而非相乘，必须设为 Black 防止天空盒洗白
  skyMat.emissiveColor = Color3.Black();
  skyMat.emissiveTexture = tex;
  skyMat.backFaceCulling = false;
  skyMat.disableDepthWrite = true;
  skyMat.fogEnabled = false;

  const skySphere = CreateSphere(
    'sr-space-skybox',
    { diameter: 560, segments: 24, sideOrientation: Mesh.BACKSIDE },
    scene,
  );
  skySphere.material = skyMat;
  skySphere.infiniteDistance = true;
  skySphere.isPickable = false;
  skySphere.checkCollisions = false;
  skySphere.applyFog = false;
  skySphere.rotation.y = Math.PI * 0.55;

  return { mesh: skySphere, material: skyMat, texture: tex };
}

/**
 * 电影级深空远景天体群（参考 06/科幻核心资产概念图 场景远景）：
 * - 独立恒星主光 + 紫微边缘背光（脱离场景半球光冲淡），呈现极具戏剧张力的昼夜弯月明暗交界线
 * - 1024x512 深海蓝紫星云气态冰巨星 + 双层体积大气散射光晕（边缘壳层 + 柔和外辉光盘）
 * - 1024x1024 多带冰尘星环（C/B/卡西尼暗缝/A/恩克缝/F环 + 真实行星本影暗区 + 冰晶微闪）
 * - 右上受光冰蓝陨坑伴星 + 5 颗远景逆光深空陨石带剪影，全面拉升宇宙景深与高级感
 */
interface CosmicVistaAsteroidRef {
  mesh: Mesh;
  baseRot: readonly [number, number, number];
  basePos: readonly [number, number, number];
  speed: number;
}

interface CosmicVistaBundle {
  meshes: Mesh[];
  litMeshes: Mesh[];
  materials: StandardMaterial[];
  textures: DynamicTexture[];
  planet: Mesh;
  planetMat: StandardMaterial;
  ring: Mesh;
  ringMat: StandardMaterial;
  coronaMat: StandardMaterial;
  moon: Mesh;
  moonCorona: Mesh;
  asteroids: CosmicVistaAsteroidRef[];
  meteor: Mesh;
  meteorMat: StandardMaterial;
}

const PLANET_BASE_ROT: readonly [number, number, number] = [0.22, 0.48, -0.28];
const RING_BASE_ROT: readonly [number, number, number] = [Math.PI * 0.375, 0.14, -0.28];
const RING_BASE_ALPHA = 0.9;
const MOON_BASE_POS: readonly [number, number, number] = [92, -13, 202];
const SKY_BASE_YAW = Math.PI * 0.55;

const METEOR_TRACKS: ReadonlyArray<{
  start: readonly [number, number, number];
  end: readonly [number, number, number];
}> = [
  { start: [-73, 75, 212], end: [39, 36, 212] },
  { start: [86, 81, 215], end: [-22, 42, 215] },
  { start: [-25, 88, 218], end: [95, 50, 218] },
];

function createCosmicVistaPlanets(scene: Scene): CosmicVistaBundle {
  // 1. 英雄星环气态巨行星等距柱状云带贴图（1024x512，深蓝宝石-紫罗兰-银青流云 + 细腻风暴涡旋）
  const pw = 1024;
  const ph = 512;
  const pTex = new DynamicTexture('sr-vista-planet-tex', { width: pw, height: ph }, scene, false);
  const pctx = pTex.getContext();
  const pImg = pctx.getImageData(0, 0, pw, ph);
  const pData = pImg.data;

  for (let y = 0; y < ph; y += 1) {
    const v = y / (ph - 1);
    const lat = (v - 0.5) * Math.PI;
    const polarHood = 0.48 + 0.52 * Math.cos(lat) ** 0.65;

    for (let x = 0; x < pw; x += 1) {
      const u = x / pw;
      const lon = u * Math.PI * 2;

      // 多频柔和气流扰动（平滑大气急流而非生硬波浪条）
      const shear =
        0.014 * Math.sin(lon * 2 + v * 9.5) +
        0.008 * Math.cos(lon * 5 - v * 16.0) +
        0.004 * Math.sin(lon * 9 + v * 28.0);
      const bCoord = (v + shear) * Math.PI;

      const bandMain = 0.5 + 0.5 * Math.sin(bCoord * 5.5 + 0.3);
      const bandMid = 0.5 + 0.5 * Math.cos(bCoord * 12.5 - 0.8);
      const bandFine = 0.5 + 0.5 * Math.sin(bCoord * 26.0 + Math.cos(lon * 3) * 0.55);
      const wisp = Math.max(0, Math.sin(bCoord * 18.0 + Math.sin(lon * 4 + v * 8) * 1.2)) ** 3.2;

      // 细腻冷白/浅青高层冰云丝缕
      const cloudMix = bandMain * 0.52 + bandMid * 0.32 + bandFine * 0.16;
      const brightCloud = Math.max(0, cloudMix - 0.56) * 2.1 + wisp * 0.42;

      // 椭圆反气旋风暴眼微细节
      const sd1 = Math.hypot((u - 0.36) * 4.4, (v - 0.56) * 8.6);
      const sd2 = Math.hypot((u - 0.68) * 5.8, (v - 0.42) * 10.2);
      const storm = Math.exp(-(sd1 * sd1) * 2.6) * 0.28 + Math.exp(-(sd2 * sd2) * 3.0) * 0.2;

      // 深蓝宝石基底 + 星云紫中层带 + 克制银青云纹（避免迎光面过曝，突出深邃宇宙行星质感）
      const violetBelt = Math.exp(-(((v - 0.52) / 0.24) ** 2)) * (0.45 + 0.55 * bandMid);
      const r = Math.min(
        255,
        Math.round((20 + cloudMix * 54 + violetBelt * 56 + brightCloud * 42 + storm * 48) * polarHood),
      );
      const g = Math.min(
        255,
        Math.round((36 + cloudMix * 74 + violetBelt * 24 + brightCloud * 64 + storm * 62) * polarHood),
      );
      const b = Math.min(
        255,
        Math.round((96 + cloudMix * 96 + violetBelt * 54 + brightCloud * 56 + storm * 60) * (0.56 + 0.44 * polarHood)),
      );

      const idx = (y * pw + x) * 4;
      pData[idx] = r;
      pData[idx + 1] = g;
      pData[idx + 2] = b;
      pData[idx + 3] = 255;
    }
  }
  pctx.putImageData(pImg, 0, 0);
  pTex.update(false);

  const planetMat = new StandardMaterial('sr-vista-planet-mat', scene);
  planetMat.diffuseTexture = pTex;
  planetMat.specularColor = new Color3(0.03, 0.05, 0.09);
  planetMat.specularPower = 28;
  planetMat.ambientColor = new Color3(0.02, 0.03, 0.08);
  // 极低暗面宇宙星光底色 + 克制深海蓝边缘大气散射，绝不把暗面染成霓虹青环
  planetMat.emissiveColor = new Color3(0.015, 0.022, 0.06);
  planetMat.emissiveFresnelParameters = new FresnelParameters();
  planetMat.emissiveFresnelParameters.bias = 0.04;
  planetMat.emissiveFresnelParameters.power = 5.2;
  planetMat.emissiveFresnelParameters.leftColor = Color3.FromHexString('#368CE8');
  planetMat.emissiveFresnelParameters.rightColor = Color3.Black();
  planetMat.fogEnabled = false;
  planetMat.disableDepthWrite = false;

  const planetPos = new Vector3(-92, -9, 202);
  const planet = CreateSphere('sr-vista-ringed-planet', { diameter: 37.5, segments: 36 }, scene);
  planet.position.copyFrom(planetPos);
  planet.rotation.set(0.22, 0.48, -0.28);
  planet.material = planetMat;
  planet.infiniteDistance = true;
  planet.isPickable = false;
  planet.checkCollisions = false;
  planet.applyFog = false;

  // 2. 无硬边高斯径向大气外辉光盘（严格位于行星背面球壳之后，仅在外缘向外散射柔和蓝紫星辉）
  const coronaSize = 256;
  const coronaTex = new DynamicTexture(
    'sr-vista-corona-tex',
    { width: coronaSize, height: coronaSize },
    scene,
    false,
  );
  const cctx = coronaTex.getContext();
  cctx.clearRect(0, 0, coronaSize, coronaSize);
  const cg = cctx.createRadialGradient(
    coronaSize * 0.54,
    coronaSize * 0.46,
    coronaSize * 0.24,
    coronaSize * 0.5,
    coronaSize * 0.5,
    coronaSize * 0.5,
  );
  cg.addColorStop(0.0, 'rgba(72, 182, 255, 0.36)');
  cg.addColorStop(0.42, 'rgba(68, 124, 240, 0.22)');
  cg.addColorStop(0.72, 'rgba(126, 82, 255, 0.09)');
  cg.addColorStop(1.0, 'rgba(16, 24, 68, 0.0)');
  cctx.fillStyle = cg;
  cctx.fillRect(0, 0, coronaSize, coronaSize);
  coronaTex.hasAlpha = true;
  coronaTex.update(false);

  const coronaMat = new StandardMaterial('sr-vista-corona-mat', scene);
  coronaMat.disableLighting = true;
  coronaMat.diffuseColor = Color3.Black();
  coronaMat.specularColor = Color3.Black();
  coronaMat.emissiveColor = Color3.Black();
  coronaMat.emissiveTexture = coronaTex;
  coronaMat.opacityTexture = coronaTex;
  coronaMat.alpha = 0.72;
  coronaMat.alphaMode = Constants.ALPHA_ADD;
  coronaMat.backFaceCulling = false;
  coronaMat.disableDepthWrite = true;
  coronaMat.fogEnabled = false;

  const corona = CreateDisc('sr-vista-planet-corona', { radius: 33.5, tessellation: 36 }, scene);
  // 严格置于行星背面球壳之后（1.10 倍视距，退后 >22m > 18.75m 半径），绝不切入行星正面
  corona.position.set(planetPos.x * 1.1, planetPos.y * 1.1, planetPos.z * 1.1);
  corona.billboardMode = Mesh.BILLBOARDMODE_ALL;
  corona.material = coronaMat;
  corona.infiniteDistance = true;
  corona.isPickable = false;
  corona.checkCollisions = false;
  corona.applyFog = false;

  // 3. 高精度 1024x1024 多带行星冰尘星环（C/B/卡西尼暗缝/A/恩克缝/F环 + 行星本影遮蔽 + 冰晶微闪）
  const rSize = 1024;
  const rTex = new DynamicTexture('sr-vista-ring-tex', { width: rSize, height: rSize }, scene, false);
  const rctx = rTex.getContext();
  const rImg = rctx.getImageData(0, 0, rSize, rSize);
  const rData = rImg.data;
  const half = rSize * 0.5;

  for (let y = 0; y < rSize; y += 1) {
    const dy = (y - half) / half;
    for (let x = 0; x < rSize; x += 1) {
      const dx = (x - half) / half;
      const dist = Math.hypot(dx, dy);
      const idx = (y * rSize + x) * 4;

      if (dist < 0.50 || dist > 0.985) {
        rData[idx] = 0;
        rData[idx + 1] = 0;
        rData[idx + 2] = 0;
        rData[idx + 3] = 0;
        continue;
      }

      const t = (dist - 0.50) / (0.985 - 0.50);
      const innerFade = Math.min(1, t / 0.1);
      const outerFade = Math.min(1, (1 - t) / 0.08);

      // 多层真实星环区带：薄透 C 环 -> 璀璨冰晶 B 环 -> 卡西尼暗缝 -> 紫青 A 环 -> 恩克细缝 -> 外缘 F 丝环
      const cRing = t < 0.22 ? 0.34 + 0.66 * (t / 0.22) : 1.0;
      const cassiniGap = 1.0 - 0.92 * Math.exp(-(((t - 0.60) / 0.036) ** 2));
      const enckeGap = 1.0 - 0.72 * Math.exp(-(((t - 0.84) / 0.014) ** 2));
      const fRingBoost = Math.exp(-(((t - 0.945) / 0.011) ** 2)) * 0.45;
      const ringlets =
        0.54 +
        0.22 * Math.sin(t * 92.0) +
        0.14 * Math.cos(t * 210.0) +
        0.08 * Math.sin(t * 420.0);

      // 行星本影投射在背向左下方的环面上，形成清晰震撼的明暗切割
      const angle = Math.atan2(dy, dx);
      const shadowAngleDiff = Math.atan2(Math.sin(angle - 2.38), Math.cos(angle - 2.38));
      const umbra = 1.0 - 0.80 * Math.exp(-((shadowAngleDiff / 0.38) ** 4));
      // 迎光右侧弧段略微增强冰晶散射高光
      const sunAngleDiff = Math.atan2(Math.sin(angle + 0.78), Math.cos(angle + 0.78));
      const sunlitBoost = 1.0 + 0.32 * Math.exp(-((sunAngleDiff / 0.95) ** 2));

      // 细微冰尘星点微闪
      const sparkleHash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const sparkleFrac = sparkleHash - Math.floor(sparkleHash);
      const sparkle = sparkleFrac > 0.9965 ? 0.42 : 0.0;

      const density = Math.max(
        0,
        Math.min(1, (innerFade * outerFade * cRing * cassiniGap * enckeGap * ringlets + fRingBoost) * 0.80),
      );
      const shade = umbra * sunlitBoost * (0.76 + 0.24 * ringlets);
      const cyanMix = 1.0 - t * 0.58;

      rData[idx] = Math.min(255, Math.round((130 + 62 * (1 - cyanMix) + sparkle * 120) * shade));
      rData[idx + 1] = Math.min(255, Math.round((168 + 64 * cyanMix + sparkle * 120) * shade));
      rData[idx + 2] = Math.min(255, Math.round((244 + 10 * cyanMix + sparkle * 90) * shade));
      rData[idx + 3] = Math.min(255, Math.round(Math.min(1, density * (0.45 + 0.55 * umbra)) * 255));
    }
  }
  rctx.putImageData(rImg, 0, 0);
  rTex.hasAlpha = true;
  rTex.update(false);

  const ringMat = new StandardMaterial('sr-vista-ring-mat', scene);
  ringMat.disableLighting = true;
  ringMat.diffuseColor = Color3.Black();
  ringMat.specularColor = Color3.Black();
  ringMat.emissiveColor = Color3.Black();
  ringMat.emissiveTexture = rTex;
  ringMat.opacityTexture = rTex;
  ringMat.alpha = 0.9;
  ringMat.backFaceCulling = false;
  ringMat.fogEnabled = false;
  ringMat.disableDepthWrite = true;

  const ring = CreateDisc('sr-vista-planet-ring', { radius: 43.5, tessellation: 60 }, scene);
  ring.position.copyFrom(planetPos);
  ring.rotation.set(Math.PI * 0.375, 0.14, -0.28);
  ring.material = ringMat;
  ring.infiniteDistance = true;
  ring.isPickable = false;
  ring.checkCollisions = false;
  ring.applyFog = false;

  // 4. 右上远景真实 3D 受光冰蓝伴星（柔和月海与环形山肌理 + 弯月阴影 + 冷青大气微晕）
  const mw = 256;
  const mh = 128;
  const mTex = new DynamicTexture('sr-vista-moon-tex', { width: mw, height: mh }, scene, false);
  const mctx = mTex.getContext();
  const mImg = mctx.getImageData(0, 0, mw, mh);
  const mData = mImg.data;
  const craters: Array<[number, number, number, number]> = [
    [0.24, 0.42, 0.12, -0.24],
    [0.52, 0.56, 0.16, -0.2],
    [0.68, 0.36, 0.1, -0.22],
    [0.36, 0.66, 0.09, -0.16],
    [0.78, 0.62, 0.13, -0.18],
    [0.14, 0.58, 0.08, 0.15],
    [0.44, 0.3, 0.11, 0.14],
  ];
  for (let y = 0; y < mh; y += 1) {
    const v = y / (mh - 1);
    const lat = (v - 0.5) * Math.PI;
    const polarCap = 0.72 + 0.28 * Math.cos(lat);
    for (let x = 0; x < mw; x += 1) {
      const u = x / mw;
      let maria =
        0.54 +
        0.11 * Math.sin(u * Math.PI * 2 + 0.7) * Math.cos(v * Math.PI * 3) +
        0.07 * Math.cos(u * Math.PI * 4 - 1.2) * Math.sin(v * Math.PI * 5);
      for (const [cu, cv, cr, delta] of craters) {
        const du = Math.min(Math.abs(u - cu), 1 - Math.abs(u - cu));
        const d = Math.hypot(du * 1.4, v - cv) / cr;
        if (d < 1.35) {
          maria += delta * Math.exp(-(d * d) * 2.4);
        }
      }
      const n = Math.max(0.16, Math.min(0.92, maria * polarCap));
      const idx = (y * mw + x) * 4;
      mData[idx] = Math.round(48 + n * 86);
      mData[idx + 1] = Math.round(98 + n * 116);
      mData[idx + 2] = Math.round(166 + n * 84);
      mData[idx + 3] = 255;
    }
  }
  mctx.putImageData(mImg, 0, 0);
  mTex.update(false);

  const moonMat = new StandardMaterial('sr-vista-moon-mat', scene);
  moonMat.diffuseTexture = mTex;
  moonMat.specularColor = new Color3(0.08, 0.14, 0.2);
  moonMat.ambientColor = new Color3(0.02, 0.04, 0.1);
  moonMat.emissiveColor = new Color3(0.02, 0.05, 0.12);
  moonMat.emissiveFresnelParameters = new FresnelParameters();
  moonMat.emissiveFresnelParameters.bias = 0.2;
  moonMat.emissiveFresnelParameters.power = 3.2;
  moonMat.emissiveFresnelParameters.leftColor = Color3.FromHexString('#5CE6FF');
  moonMat.emissiveFresnelParameters.rightColor = Color3.Black();
  moonMat.fogEnabled = false;
  moonMat.disableDepthWrite = false;

  const moon = CreateSphere('sr-vista-cyan-moon', { diameter: 16.2, segments: 28 }, scene);
  moon.position.set(MOON_BASE_POS[0], MOON_BASE_POS[1], MOON_BASE_POS[2]);
  moon.material = moonMat;
  moon.infiniteDistance = true;
  moon.isPickable = false;
  moon.checkCollisions = false;
  moon.applyFog = false;

  // 伴星柔和青蓝外辉光（严格置于伴星背面球壳之后）
  const moonCorona = CreateDisc('sr-vista-moon-corona', { radius: 14.8, tessellation: 28 }, scene);
  moonCorona.position.set(
    MOON_BASE_POS[0] * 1.09,
    MOON_BASE_POS[1] * 1.09,
    MOON_BASE_POS[2] * 1.09,
  );
  moonCorona.billboardMode = Mesh.BILLBOARDMODE_ALL;
  moonCorona.material = coronaMat;
  moonCorona.infiniteDistance = true;
  moonCorona.isPickable = false;
  moonCorona.checkCollisions = false;
  moonCorona.applyFog = false;

  // 5. 5 颗远景深空陨石带逆光剪影（点缀行星天际线，营造深邃宇宙尺度）
  const asteroidMat = new StandardMaterial('sr-vista-asteroid-mat', scene);
  asteroidMat.diffuseColor = Color3.FromHexString('#39467A');
  asteroidMat.specularColor = new Color3(0.06, 0.09, 0.16);
  asteroidMat.emissiveColor = new Color3(0.03, 0.04, 0.09);
  asteroidMat.emissiveFresnelParameters = new FresnelParameters();
  asteroidMat.emissiveFresnelParameters.bias = 0.24;
  asteroidMat.emissiveFresnelParameters.power = 2.8;
  asteroidMat.emissiveFresnelParameters.leftColor = Color3.FromHexString('#6BC8FF');
  asteroidMat.emissiveFresnelParameters.rightColor = Color3.Black();
  asteroidMat.fogEnabled = false;
  asteroidMat.disableDepthWrite = false;

  const asteroidSpecs: Array<[string, [number, number, number], [number, number, number], [number, number, number]]> = [
    ['sr-vista-ast-1', [-118, -30, 182], [3.4, 2.4, 2.8], [0.4, 0.8, 0.2]],
    ['sr-vista-ast-2', [-62, -36, 185], [2.3, 1.7, 2.0], [1.1, 0.3, 0.7]],
    ['sr-vista-ast-3', [-106, 20, 188], [2.1, 1.55, 1.85], [0.2, 1.5, 0.9]],
    ['sr-vista-ast-4', [73, -33, 185], [2.55, 1.85, 2.15], [0.6, 0.5, 1.2]],
    ['sr-vista-ast-5', [112, 9, 188], [2.0, 1.45, 1.7], [1.4, 0.9, 0.3]],
  ];

  const asteroidMeshes: Mesh[] = [];
  const asteroidRefs: CosmicVistaAsteroidRef[] = [];
  for (let i = 0; i < asteroidSpecs.length; i += 1) {
    const [name, pos, rad, rot] = asteroidSpecs[i]!;
    const ast = CreateIcoSphere(
      name,
      { radiusX: rad[0], radiusY: rad[1], radiusZ: rad[2], flat: true, subdivisions: 1 },
      scene,
    );
    ast.position.set(pos[0], pos[1], pos[2]);
    ast.rotation.set(rot[0], rot[1], rot[2]);
    ast.material = asteroidMat;
    ast.infiniteDistance = true;
    ast.isPickable = false;
    ast.checkCollisions = false;
    ast.applyFog = false;
    asteroidMeshes.push(ast);
    asteroidRefs.push({
      mesh: ast,
      baseRot: [rot[0], rot[1], rot[2]],
      basePos: [pos[0], pos[1], pos[2]],
      speed: 0.032 + i * 0.009,
    });
  }

  // 6. 远空偶发克制深空流星拖迹（仅在高空划过，绝不抢戏或干扰赛道视觉）
  const meteorTex = new DynamicTexture('sr-vista-meteor-tex', { width: 128, height: 16 }, scene, false);
  const mtrCtx = meteorTex.getContext();
  mtrCtx.clearRect(0, 0, 128, 16);
  const mtrGrad = mtrCtx.createLinearGradient(0, 8, 128, 8);
  mtrGrad.addColorStop(0.0, 'rgba(145, 101, 255, 0.0)');
  mtrGrad.addColorStop(0.45, 'rgba(122, 138, 255, 0.16)');
  mtrGrad.addColorStop(0.82, 'rgba(92, 224, 255, 0.56)');
  mtrGrad.addColorStop(0.96, 'rgba(225, 250, 255, 0.94)');
  mtrGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  mtrCtx.fillStyle = mtrGrad;
  mtrCtx.fillRect(0, 5, 128, 6);
  // 细亮芯线增强远空星光锐利度
  const coreGrad = mtrCtx.createLinearGradient(42, 8, 126, 8);
  coreGrad.addColorStop(0.0, 'rgba(200, 245, 255, 0.0)');
  coreGrad.addColorStop(0.75, 'rgba(225, 250, 255, 0.65)');
  coreGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.98)');
  mtrCtx.fillStyle = coreGrad;
  mtrCtx.fillRect(42, 7, 84, 2);
  meteorTex.hasAlpha = true;
  meteorTex.update(false);

  const meteorMat = new StandardMaterial('sr-vista-meteor-mat', scene);
  meteorMat.disableLighting = true;
  meteorMat.diffuseColor = Color3.Black();
  meteorMat.specularColor = Color3.Black();
  meteorMat.emissiveColor = Color3.Black();
  meteorMat.emissiveTexture = meteorTex;
  meteorMat.opacityTexture = meteorTex;
  meteorMat.alpha = 0;
  meteorMat.alphaMode = Constants.ALPHA_ADD;
  meteorMat.backFaceCulling = false;
  meteorMat.disableDepthWrite = true;
  meteorMat.fogEnabled = false;

  const meteor = CreatePlane('sr-vista-meteor-streak', { width: 17.5, height: 0.48 }, scene);
  meteor.material = meteorMat;
  meteor.infiniteDistance = true;
  meteor.isPickable = false;
  meteor.checkCollisions = false;
  meteor.applyFog = false;
  meteor.setEnabled(false);

  return {
    meshes: [planet, corona, ring, moon, moonCorona, ...asteroidMeshes, meteor],
    litMeshes: [planet, moon, ...asteroidMeshes],
    materials: [planetMat, coronaMat, ringMat, moonMat, asteroidMat, meteorMat],
    textures: [pTex, coronaTex, rTex, mTex, meteorTex],
    planet,
    planetMat,
    ring,
    ringMat,
    coronaMat,
    moon,
    moonCorona,
    asteroids: asteroidRefs,
    meteor,
    meteorMat,
  };
}

export function applyUnifiedSceneEnvironment(
  scene: Scene,
  themeId = 'orbit',
): UnifiedEnvironmentHandle {
  const theme = resolveUnifiedThemePreset(themeId);

  scene.clearColor = Color4.FromHexString(`${theme.whitelistOverrides.skyColors[0]}FF`);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.12;
  scene.imageProcessingConfiguration.contrast = 1.07;

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogColor = Color3.FromHexString(theme.whitelistOverrides.fogColor);
  scene.fogDensity = DEFAULT_LEVEL_ATMOSPHERE.fogDensity;

  const environmentTexture = createSpaceReflectionCubemap(scene, theme);
  scene.environmentTexture = environmentTexture;
  scene.environmentIntensity = 1.46;

  const hemiLight = new HemisphericLight('sr-hemi-light', new Vector3(0.2, 1, -0.25), scene);
  hemiLight.intensity = 0.92;
  hemiLight.diffuse = Color3.FromHexString('#D4EAFF');
  hemiLight.groundColor = Color3.FromHexString('#2E2B5C');

  const keyLight = new DirectionalLight('sr-key-light', new Vector3(-0.42, -1, 0.52), scene);
  keyLight.position = new Vector3(8, 18, -10);
  keyLight.intensity = 1.56;
  keyLight.diffuse = Color3.FromHexString('#F2FAFF');

  const rimLight = new DirectionalLight('sr-rim-light', new Vector3(0.62, -0.32, -0.72), scene);
  rimLight.position = new Vector3(-10, 10, 14);
  rimLight.intensity = 0.78;
  rimLight.diffuse = Color3.FromHexString('#B595FF');

  const glowLayer = new GlowLayer('sr-unified-glow', scene, {
    mainTextureFixedSize: 512,
    blurKernelSize: 28,
  });
  glowLayer.intensity = 0.45;

  const sky = createUnifiedSpaceSkybox(scene, theme);
  glowLayer.addExcludedMesh(sky.mesh);

  const vista = createCosmicVistaPlanets(scene);
  for (const vistaMesh of vista.meshes) {
    glowLayer.addExcludedMesh(vistaMesh);
  }

  // 将远景天体与场景半球光隔离，改由专属星光主光与微弱紫背光塑形，呈现锐利电影感昼夜弯月明暗交界线
  hemiLight.excludedMeshes.push(...vista.litMeshes);
  keyLight.excludedMeshes.push(...vista.litMeshes);
  rimLight.excludedMeshes.push(...vista.litMeshes);

  const vistaSunLight = new DirectionalLight(
    'sr-vista-sun-light',
    new Vector3(-0.62, -0.40, 0.24),
    scene,
  );
  vistaSunLight.intensity = 1.48;
  vistaSunLight.diffuse = Color3.FromHexString('#E4F4FF');
  vistaSunLight.includedOnlyMeshes = [...vista.litMeshes];

  const vistaRimLight = new DirectionalLight(
    'sr-vista-rim-light',
    new Vector3(0.76, 0.24, -0.6),
    scene,
  );
  vistaRimLight.intensity = 0.28;
  vistaRimLight.diffuse = Color3.FromHexString('#8A6BFF');
  vistaRimLight.includedOnlyMeshes = [...vista.litMeshes];

  const lights: Light[] = [hemiLight, keyLight, rimLight, vistaSunLight, vistaRimLight];

  let reducedMotionEnabled = false;
  let baseCoronaAlpha = DEFAULT_LEVEL_ATMOSPHERE.coronaAlpha;
  let disposed = false;

  const applyLevelAtmosphere = (levelId: string) => {
    if (disposed) {
      return;
    }
    const preset = resolveLevelAtmospherePreset(levelId);
    scene.clearColor = Color4.FromHexString(`${preset.skyClearHex}FF`);
    scene.fogColor = Color3.FromHexString(preset.fogColorHex);
    scene.fogDensity = preset.fogDensity;

    // 极微弱星云色温微抬（<= 0.04），在不洗白深空星幕的前提下赋予每关可辨识的宇宙纵深层次
    sky.material.emissiveColor.set(
      preset.skyNebulaLift[0],
      preset.skyNebulaLift[1],
      preset.skyNebulaLift[2],
    );
    if (!sky.mesh.isDisposed()) {
      sky.mesh.rotation.y = SKY_BASE_YAW + preset.skyYawOffset;
    }

    hemiLight.diffuse = Color3.FromHexString(preset.hemiDiffuseHex);
    hemiLight.groundColor = Color3.FromHexString(preset.hemiGroundHex);
    hemiLight.intensity = preset.hemiIntensity;

    rimLight.diffuse = Color3.FromHexString(preset.rimDiffuseHex);
    rimLight.intensity = preset.rimIntensity;

    vistaRimLight.diffuse = Color3.FromHexString(preset.vistaRimDiffuseHex);
    vistaRimLight.intensity = preset.vistaRimIntensity;

    if (vista.planetMat.emissiveFresnelParameters) {
      vista.planetMat.emissiveFresnelParameters.leftColor = Color3.FromHexString(
        preset.planetFresnelHex,
      );
    }
    baseCoronaAlpha = preset.coronaAlpha;
    vista.coronaMat.alpha = baseCoronaAlpha;
  };

  const update = (elapsedSec: number, reducedMotion?: boolean) => {
    if (disposed) {
      return;
    }
    const isReduced = reducedMotion ?? reducedMotionEnabled;
    const t = Math.max(0, elapsedSec);

    if (isReduced) {
      if (!vista.planet.isDisposed()) {
        vista.planet.rotation.set(PLANET_BASE_ROT[0], PLANET_BASE_ROT[1], PLANET_BASE_ROT[2]);
      }
      if (!vista.ring.isDisposed()) {
        vista.ring.rotation.set(RING_BASE_ROT[0], RING_BASE_ROT[1], RING_BASE_ROT[2]);
      }
      vista.ringMat.alpha = RING_BASE_ALPHA;
      vista.coronaMat.alpha = baseCoronaAlpha;
      if (!vista.moon.isDisposed()) {
        vista.moon.position.set(MOON_BASE_POS[0], MOON_BASE_POS[1], MOON_BASE_POS[2]);
        vista.moon.rotation.y = 0;
      }
      if (!vista.moonCorona.isDisposed()) {
        vista.moonCorona.position.set(
          MOON_BASE_POS[0] * 1.09,
          MOON_BASE_POS[1] * 1.09,
          MOON_BASE_POS[2] * 1.09,
        );
      }
      for (const ast of vista.asteroids) {
        if (!ast.mesh.isDisposed()) {
          ast.mesh.position.set(ast.basePos[0], ast.basePos[1], ast.basePos[2]);
          ast.mesh.rotation.set(ast.baseRot[0], ast.baseRot[1], ast.baseRot[2]);
        }
      }
      if (!vista.meteor.isDisposed()) {
        vista.meteor.setEnabled(false);
        vista.meteorMat.alpha = 0;
      }
      return;
    }

    // 1. 巨行星极缓自转
    if (!vista.planet.isDisposed()) {
      vista.planet.rotation.set(
        PLANET_BASE_ROT[0],
        PLANET_BASE_ROT[1] + t * 0.012,
        PLANET_BASE_ROT[2],
      );
    }

    // 2. 星环微幅倾角摇曳 + 冰尘光晕呼吸微闪
    if (!vista.ring.isDisposed()) {
      vista.ring.rotation.set(
        RING_BASE_ROT[0] + Math.sin(t * 0.24) * 0.018,
        RING_BASE_ROT[1],
        RING_BASE_ROT[2] + Math.cos(t * 0.19) * 0.014,
      );
    }
    vista.ringMat.alpha = RING_BASE_ALPHA + Math.sin(t * 0.85) * 0.045;
    vista.coronaMat.alpha = baseCoronaAlpha + Math.sin(t * 0.55) * 0.04;

    // 3. 伴星缓慢公转漂移 + 缓转，背面大气光晕同步跟随
    const moonDriftX = Math.sin(t * 0.09) * 2.2;
    const moonDriftY = Math.cos(t * 0.075) * 1.5;
    const mx = MOON_BASE_POS[0] + moonDriftX;
    const my = MOON_BASE_POS[1] + moonDriftY;
    const mz = MOON_BASE_POS[2];
    if (!vista.moon.isDisposed()) {
      vista.moon.position.set(mx, my, mz);
      vista.moon.rotation.y = t * 0.022;
    }
    if (!vista.moonCorona.isDisposed()) {
      vista.moonCorona.position.set(mx * 1.09, my * 1.09, mz * 1.09);
    }

    // 4. 远景小行星带极缓翻滚漂浮
    for (let i = 0; i < vista.asteroids.length; i += 1) {
      const ast = vista.asteroids[i]!;
      if (ast.mesh.isDisposed()) {
        continue;
      }
      ast.mesh.rotation.set(
        ast.baseRot[0] + t * ast.speed * 0.45,
        ast.baseRot[1] + t * ast.speed,
        ast.baseRot[2],
      );
      ast.mesh.position.set(
        ast.basePos[0],
        ast.basePos[1] + Math.sin(t * 0.22 + i * 1.3) * 0.62,
        ast.basePos[2],
      );
    }

    // 5. 深空偶发流星拖迹（每 13.5 秒在高空柔和掠过 1.15 秒）
    if (!vista.meteor.isDisposed()) {
      const meteorPeriod = 13.5;
      const meteorStart = 3.2;
      const meteorDuration = 1.15;
      const phase = t % meteorPeriod;
      if (phase >= meteorStart && phase <= meteorStart + meteorDuration) {
        const u = (phase - meteorStart) / meteorDuration;
        const cycleIdx = Math.floor(t / meteorPeriod);
        const track = METEOR_TRACKS[cycleIdx % METEOR_TRACKS.length]!;
        const dx = track.end[0] - track.start[0];
        const dy = track.end[1] - track.start[1];
        const eased = 1 - (1 - u) * (1 - u);
        vista.meteor.position.set(
          track.start[0] + dx * eased,
          track.start[1] + dy * eased,
          track.start[2],
        );
        vista.meteor.rotation.set(0, 0, Math.atan2(dy, dx));
        const envelope = Math.sin(u * Math.PI);
        vista.meteor.scaling.set(0.65 + envelope * 0.55, 1, 1);
        vista.meteorMat.alpha = envelope * 0.62;
        vista.meteor.setEnabled(true);
      } else {
        vista.meteor.setEnabled(false);
        vista.meteorMat.alpha = 0;
      }
    }
  };

  const setReducedMotion = (reduced: boolean) => {
    reducedMotionEnabled = reduced;
    glowLayer.intensity = reduced ? 0.2 : 0.45;
    if (reduced && !disposed && !vista.meteor.isDisposed()) {
      vista.meteor.setEnabled(false);
      vista.meteorMat.alpha = 0;
    }
  };

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    glowLayer.dispose();
    for (const vistaMesh of vista.meshes) {
      if (!vistaMesh.isDisposed()) {
        vistaMesh.dispose(false, false);
      }
    }
    for (const vistaMat of vista.materials) {
      vistaMat.dispose(false, true);
    }
    for (const vistaTex of vista.textures) {
      vistaTex.dispose();
    }
    if (!sky.mesh.isDisposed()) {
      sky.mesh.dispose(false, false);
    }
    sky.material.dispose(false, true);
    sky.texture.dispose();
    for (const light of lights) {
      light.dispose();
    }
    scene.environmentTexture = null;
    environmentTexture.dispose();
  };

  return {
    theme,
    glowLayer,
    environmentTexture,
    skyboxMesh: sky.mesh,
    lights,
    setReducedMotion,
    update,
    applyLevelAtmosphere,
    dispose,
  };
}
