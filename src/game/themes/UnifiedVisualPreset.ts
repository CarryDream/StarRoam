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

export interface UnifiedEnvironmentHandle {
  readonly theme: UnifiedThemePreset;
  readonly glowLayer: GlowLayer;
  readonly environmentTexture: RawCubeTexture;
  readonly skyboxMesh: Mesh;
  readonly lights: Light[];
  setReducedMotion: (reduced: boolean) => void;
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

export function resolveUnifiedThemePreset(themeId = 'orbit'): UnifiedThemePreset {
  if (themeId !== 'orbit') {
    return DEFAULT_ORBIT_THEME;
  }
  return DEFAULT_ORBIT_THEME;
}

/**
 * 确定性程序化深空工作室反射立方体贴图（IBL）：
 * 提升金属装甲斜面、轨道钢甲、金色星球币与球体光滑透明玻璃外壳的环境反射亮度，避免金属表面陷入纯黑。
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
        const rimViolet = Math.max(0, nx * 0.72 + ny * 0.30 + nz * 0.62) ** 4;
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
              cyan.r * (0.30 * horizonBand + 0.68 * rimCyan) +
              0.52 * keyBroad +
              0.85 * keySpec +
              0.24 * topSky +
              0.10 * underBounce,
          ),
        );
        const g = Math.min(
          1,
          Math.max(
            0,
            0.16 +
              deep.g * 1.75 +
              violet.g * (0.40 * horizonBand + 0.50 * rimViolet) +
              cyan.g * (0.50 * horizonBand + 0.86 * rimCyan) +
              0.58 * keyBroad +
              0.92 * keySpec +
              0.30 * topSky +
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
 * 统一深空蓝紫银河星云穹顶（层次化星尘云带 + 锐利微点星海，不含粗糙 2D 扁平行星与巨大十字星）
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
  bgGrad.addColorStop(0.0, '#040818');
  bgGrad.addColorStop(0.32, theme.whitelistOverrides.skyColors[0]);
  bgGrad.addColorStop(0.54, '#131D46');
  bgGrad.addColorStop(0.72, '#1C1747');
  bgGrad.addColorStop(1.0, '#040818');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  let seed = 202607;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 斜向银河主星云带（多层低不透明度有机星尘叠绘，营造深邃宇宙层次）
  const nebulaPalette = [
    [34, 86, 186],
    [98, 56, 198],
    [136, 74, 232],
    [38, 168, 224],
    [68, 44, 152],
  ] as const;

  for (let i = 0; i < 42; i += 1) {
    const t = i / 42;
    const cx = (t * 1.04 + (nextRand() - 0.5) * 0.08) * w;
    const bandY = h * (0.48 + 0.14 * Math.sin(t * Math.PI * 2 + 0.6));
    const cy = bandY + (nextRand() - 0.5) * h * 0.28;
    const rx = 140 + nextRand() * 300;
    const ry = rx * (0.42 + nextRand() * 0.34);
    const col = nebulaPalette[i % nebulaPalette.length]!;
    const alpha = 0.055 + nextRand() * 0.095;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.28 + (nextRand() - 0.5) * 0.45);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
    g.addColorStop(0, `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${alpha.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${(alpha * 0.35).toFixed(3)})`);
    g.addColorStop(1, 'rgba(6, 10, 28, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 1,450 颗锐利精细微点繁星（沿银河带自然聚密，避免巨大模糊 + 字星）
  for (let i = 0; i < 1450; i += 1) {
    const sx = nextRand() * w;
    const alongBand = nextRand() < 0.45;
    const sy = alongBand
      ? Math.max(
          8,
          Math.min(
            h - 8,
            h * (0.48 + 0.14 * Math.sin((sx / w) * Math.PI * 2 + 0.6)) +
              (nextRand() + nextRand() - 1) * h * 0.22,
          ),
        )
      : nextRand() * h;

    const sizeRoll = nextRand();
    const radius = sizeRoll > 0.982 ? 1.45 : sizeRoll > 0.88 ? 0.95 : 0.58;
    const alpha = 0.32 + nextRand() * 0.66;
    const tintRoll = nextRand();

    if (sizeRoll > 0.982) {
      const halo = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, 5.2);
      halo.addColorStop(
        0,
        tintRoll > 0.5
          ? `rgba(170, 236, 255, ${(alpha * 0.42).toFixed(2)})`
          : `rgba(218, 198, 255, ${(alpha * 0.38).toFixed(2)})`,
      );
      halo.addColorStop(1, 'rgba(10, 18, 48, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle =
      tintRoll > 0.8
        ? `rgba(130, 234, 255, ${alpha.toFixed(2)})`
        : tintRoll > 0.62
          ? `rgba(202, 178, 255, ${alpha.toFixed(2)})`
          : `rgba(240, 246, 255, ${alpha.toFixed(2)})`;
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
    { diameter: 420, segments: 24, sideOrientation: Mesh.BACKSIDE },
    scene,
  );
  skySphere.material = skyMat;
  skySphere.infiniteDistance = true;
  skySphere.isPickable = false;
  skySphere.applyFog = false;
  skySphere.rotation.y = Math.PI * 0.55;

  return { mesh: skySphere, material: skyMat, texture: tex };
}

/**
 * 远景真实 3D 受光巨型星环气态行星与冰蓝伴星：
 * - 开启真实 3D 光照（disableLighting = false）+ Fresnel 大气边缘辉光，呈现自然昼夜弯月明暗
 * - 开启行星球体深度写入（disableDepthWrite = false），使半透明精细多环带自动被行星背面遮挡、自然穿行于正面
 */
function createCosmicVistaPlanets(scene: Scene): {
  meshes: Mesh[];
  materials: StandardMaterial[];
  textures: DynamicTexture[];
} {
  // 1. 气态巨行星等距柱状大气云带贴图（512x256，细腻柔和云纹 + 极冠加深，无粗糙色条）
  const pw = 512;
  const ph = 256;
  const pTex = new DynamicTexture('sr-vista-planet-tex', { width: pw, height: ph }, scene, false);
  const pctx = pTex.getContext();
  const pImg = pctx.getImageData(0, 0, pw, ph);
  const pData = pImg.data;

  for (let y = 0; y < ph; y += 1) {
    const v = y / (ph - 1);
    const lat = (v - 0.5) * Math.PI;
    const polarDark = Math.cos(lat) ** 0.55;

    for (let x = 0; x < pw; x += 1) {
      const u = x / pw;
      const lon = u * Math.PI * 2;
      const turb =
        0.018 * Math.sin(lon * 2 + v * 10.5) +
        0.011 * Math.cos(lon * 4 - v * 17.0) +
        0.006 * Math.sin(lon * 6 + v * 28.0);
      const bandCoord = (v + turb) * Math.PI;

      const belt1 = 0.5 + 0.5 * Math.sin(bandCoord * 6.0);
      const belt2 = 0.5 + 0.5 * Math.cos(bandCoord * 13.0 + 1.1);
      const fine = 0.5 + 0.5 * Math.sin(bandCoord * 25.0 + Math.cos(lon * 2) * 0.7);
      const mix = belt1 * 0.56 + belt2 * 0.29 + fine * 0.15;

      // 柔和风暴涡眼微点缀
      const stormD = Math.hypot((u - 0.38) * 3.8, (v - 0.58) * 7.2);
      const storm = Math.exp(-(stormD * stormD) * 2.2) * 0.18;

      const r = Math.min(255, Math.round((46 + mix * 108 + storm * 90) * (0.45 + 0.55 * polarDark)));
      const g = Math.min(255, Math.round((48 + mix * 94 + storm * 120) * (0.45 + 0.55 * polarDark)));
      const b = Math.min(255, Math.round((118 + mix * 116 + storm * 85) * (0.52 + 0.48 * polarDark)));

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
  planetMat.specularColor = new Color3(0.05, 0.07, 0.12);
  planetMat.specularPower = 24;
  planetMat.ambientColor = new Color3(0.08, 0.1, 0.2);
  planetMat.emissiveColor = new Color3(0.06, 0.06, 0.15);
  planetMat.emissiveFresnelParameters = new FresnelParameters();
  planetMat.emissiveFresnelParameters.bias = 0.22;
  planetMat.emissiveFresnelParameters.power = 3.2;
  planetMat.emissiveFresnelParameters.leftColor = Color3.FromHexString('#7AD6FF');
  planetMat.emissiveFresnelParameters.rightColor = Color3.Black();
  planetMat.fogEnabled = false;
  planetMat.disableDepthWrite = false;

  const planetPos = new Vector3(-68, -6, 142);
  const planet = CreateSphere('sr-vista-ringed-planet', { diameter: 25, segments: 32 }, scene);
  planet.position.copyFrom(planetPos);
  planet.rotation.set(0.18, 0.65, -0.26);
  planet.material = planetMat;
  planet.infiniteDistance = true;
  planet.isPickable = false;
  planet.applyFog = false;

  // 2. 高精度多环带星环纹理（512x512，细腻冰尘同心细纹 + 清晰卡西尼暗缝 + 行星本影遮蔽）
  const rSize = 512;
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

      if (dist < 0.52 || dist > 0.985) {
        rData[idx] = 0;
        rData[idx + 1] = 0;
        rData[idx + 2] = 0;
        rData[idx + 3] = 0;
        continue;
      }

      const t = (dist - 0.52) / (0.985 - 0.52);
      const innerFade = Math.min(1, t / 0.12);
      const outerFade = Math.min(1, (1 - t) / 0.14);
      const cassiniGap = 1.0 - 0.88 * Math.exp(-(((t - 0.58) / 0.042) ** 2));
      const innerGap = 1.0 - 0.45 * Math.exp(-(((t - 0.24) / 0.022) ** 2));
      const ringlets =
        0.58 +
        0.24 * Math.sin(t * 78.0) +
        0.14 * Math.cos(t * 165.0) +
        0.08 * Math.sin(t * 310.0);

      const angle = Math.atan2(dy, dx);
      const eclipseShade = 1.0 - 0.58 * Math.exp(-(((angle + 2.35) / 0.55) ** 2));

      const density = Math.max(
        0,
        Math.min(1, innerFade * outerFade * cassiniGap * innerGap * ringlets * 0.72),
      );
      const shade = eclipseShade * (0.78 + 0.22 * ringlets);
      const cyanMix = 1.0 - t * 0.65;

      rData[idx] = Math.min(255, Math.round((135 + 45 * (1 - cyanMix)) * shade));
      rData[idx + 1] = Math.min(255, Math.round((152 + 65 * cyanMix) * shade));
      rData[idx + 2] = Math.min(255, Math.round((238 + 16 * cyanMix) * shade));
      rData[idx + 3] = Math.min(255, Math.round(density * 255));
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
  ringMat.alpha = 0.88;
  ringMat.backFaceCulling = false;
  ringMat.fogEnabled = false;
  ringMat.disableDepthWrite = true;

  const ring = CreateDisc('sr-vista-planet-ring', { radius: 27, tessellation: 48 }, scene);
  ring.position.copyFrom(planetPos);
  ring.rotation.set(Math.PI * 0.38, 0.14, -0.28);
  ring.material = ringMat;
  ring.infiniteDistance = true;
  ring.isPickable = false;
  ring.applyFog = false;

  // 3. 右上远景真实 3D 受光冰蓝伴星（柔和冰月海与陨坑斑驳纹理 + 冷青大气边缘辉光）
  const mw = 256;
  const mh = 128;
  const mTex = new DynamicTexture('sr-vista-moon-tex', { width: mw, height: mh }, scene, false);
  const mctx = mTex.getContext();
  const mImg = mctx.getImageData(0, 0, mw, mh);
  const mData = mImg.data;
  const craters: Array<[number, number, number, number]> = [
    [0.24, 0.42, 0.12, -0.22],
    [0.52, 0.56, 0.16, -0.18],
    [0.68, 0.36, 0.10, -0.20],
    [0.36, 0.66, 0.09, -0.15],
    [0.78, 0.62, 0.13, -0.16],
    [0.14, 0.58, 0.08, 0.14],
    [0.44, 0.30, 0.11, 0.12],
  ];
  for (let y = 0; y < mh; y += 1) {
    const v = y / (mh - 1);
    const lat = (v - 0.5) * Math.PI;
    const polarCap = 0.72 + 0.28 * Math.cos(lat);
    for (let x = 0; x < mw; x += 1) {
      const u = x / mw;
      let maria =
        0.52 +
        0.10 * Math.sin(u * Math.PI * 2 + 0.7) * Math.cos(v * Math.PI * 3) +
        0.07 * Math.cos(u * Math.PI * 4 - 1.2) * Math.sin(v * Math.PI * 5);
      for (const [cu, cv, cr, delta] of craters) {
        const du = Math.min(Math.abs(u - cu), 1 - Math.abs(u - cu));
        const d = Math.hypot(du * 1.4, v - cv) / cr;
        if (d < 1.35) {
          maria += delta * Math.exp(-(d * d) * 2.4);
        }
      }
      const n = Math.max(0.18, Math.min(0.92, maria * polarCap));
      const idx = (y * mw + x) * 4;
      mData[idx] = Math.round(54 + n * 76);
      mData[idx + 1] = Math.round(104 + n * 102);
      mData[idx + 2] = Math.round(166 + n * 82);
      mData[idx + 3] = 255;
    }
  }
  mctx.putImageData(mImg, 0, 0);
  mTex.update(false);

  const moonMat = new StandardMaterial('sr-vista-moon-mat', scene);
  moonMat.diffuseTexture = mTex;
  moonMat.specularColor = new Color3(0.08, 0.14, 0.2);
  moonMat.emissiveColor = new Color3(0.04, 0.09, 0.18);
  moonMat.emissiveFresnelParameters = new FresnelParameters();
  moonMat.emissiveFresnelParameters.bias = 0.25;
  moonMat.emissiveFresnelParameters.power = 3.0;
  moonMat.emissiveFresnelParameters.leftColor = Color3.FromHexString('#5CE4FF');
  moonMat.emissiveFresnelParameters.rightColor = Color3.Black();
  moonMat.fogEnabled = false;
  moonMat.disableDepthWrite = false;

  const moon = CreateSphere('sr-vista-cyan-moon', { diameter: 10.5, segments: 24 }, scene);
  moon.position.set(66, -12, 142);
  moon.material = moonMat;
  moon.infiniteDistance = true;
  moon.isPickable = false;
  moon.applyFog = false;

  return {
    meshes: [planet, ring, moon],
    materials: [planetMat, ringMat, moonMat],
    textures: [pTex, rTex, mTex],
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
  scene.imageProcessingConfiguration.contrast = 1.06;

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogColor = Color3.FromHexString(theme.whitelistOverrides.fogColor);
  scene.fogDensity = theme.whitelistOverrides.fogDensity;

  const environmentTexture = createSpaceReflectionCubemap(scene, theme);
  scene.environmentTexture = environmentTexture;
  scene.environmentIntensity = 1.45;

  const hemiLight = new HemisphericLight('sr-hemi-light', new Vector3(0.2, 1, -0.25), scene);
  hemiLight.intensity = 0.92;
  hemiLight.diffuse = Color3.FromHexString('#D4EAFF');
  hemiLight.groundColor = Color3.FromHexString('#2E2B5C');

  const keyLight = new DirectionalLight('sr-key-light', new Vector3(-0.42, -1, 0.52), scene);
  keyLight.position = new Vector3(8, 18, -10);
  keyLight.intensity = 1.55;
  keyLight.diffuse = Color3.FromHexString('#F2FAFF');

  const rimLight = new DirectionalLight('sr-rim-light', new Vector3(0.62, -0.32, -0.72), scene);
  rimLight.position = new Vector3(-10, 10, 14);
  rimLight.intensity = 0.76;
  rimLight.diffuse = Color3.FromHexString('#B595FF');

  const lights: Light[] = [hemiLight, keyLight, rimLight];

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

  const setReducedMotion = (reduced: boolean) => {
    glowLayer.intensity = reduced ? 0.2 : 0.45;
  };

  const dispose = () => {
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
    dispose,
  };
}
