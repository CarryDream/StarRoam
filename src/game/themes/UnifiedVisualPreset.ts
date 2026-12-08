import '@babylonjs/core/Layers/effectLayerSceneComponent';
import { Constants } from '@babylonjs/core/Engines/constants';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import type { Light } from '@babylonjs/core/Lights/light';
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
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
 * 为球体光滑透明玻璃外壳、抛光金属装甲带与金色收集币提供真实星光/蓝紫高光反射，零外链依赖。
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

        const horizonBand = Math.exp(-((ny - 0.14) ** 2) / (2 * 0.24 * 0.24));
        const keySoftbox = Math.max(0, nx * -0.4 + ny * 0.8 + nz * -0.45) ** 6;
        const rimSoftbox = Math.max(0, nx * 0.72 + ny * 0.35 + nz * 0.58) ** 5;
        const cyanSide = Math.max(0, nx * -0.7 + ny * 0.25 + nz * 0.65) ** 4;
        const topSky = Math.max(0, ny);

        const r = Math.min(
          1,
          Math.max(
            0,
            deep.r * 1.45 +
              violet.r * (0.42 * horizonBand + 0.55 * rimSoftbox) +
              cyan.r * (0.28 * horizonBand + 0.75 * cyanSide) +
              0.95 * keySoftbox +
              0.16 * topSky,
          ),
        );
        const g = Math.min(
          1,
          Math.max(
            0,
            deep.g * 1.5 +
              violet.g * (0.36 * horizonBand + 0.45 * rimSoftbox) +
              cyan.g * (0.45 * horizonBand + 0.85 * cyanSide) +
              0.98 * keySoftbox +
              0.22 * topSky,
          ),
        );
        const b = Math.min(
          1,
          Math.max(
            0,
            deep.b * 1.7 +
              violet.b * (0.55 * horizonBand + 0.7 * rimSoftbox) +
              cyan.b * (0.52 * horizonBand + 0.92 * cyanSide) +
              1.05 * keySoftbox +
              0.34 * topSky,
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
 * 统一深空蓝紫星云穹顶与远景星环行星（呼应星球漫游蓝紫科幻素材总览）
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
  bgGrad.addColorStop(0.0, theme.whitelistOverrides.skyColors[0]);
  bgGrad.addColorStop(0.42, theme.whitelistOverrides.skyColors[1]);
  bgGrad.addColorStop(0.66, theme.whitelistOverrides.skyColors[2]);
  bgGrad.addColorStop(1.0, theme.whitelistOverrides.skyColors[0]);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const nebulaBlobs: Array<[number, number, number, string]> = [
    [w * 0.25, h * 0.34, 480, 'rgba(145, 101, 255, 0.30)'],
    [w * 0.44, h * 0.28, 440, 'rgba(57, 223, 255, 0.22)'],
    [w * 0.62, h * 0.40, 520, 'rgba(165, 92, 255, 0.26)'],
    [w * 0.78, h * 0.32, 400, 'rgba(57, 223, 255, 0.20)'],
    [w * 0.14, h * 0.50, 420, 'rgba(110, 74, 224, 0.22)'],
    [w * 0.52, h * 0.52, 460, 'rgba(38, 92, 188, 0.24)'],
  ];
  for (const [cx, cy, rad, col] of nebulaBlobs) {
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, rad);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(8, 13, 32, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // 远景巨型紫色星环行星（对准第三人称俯视视野前方左上方天际）
  const px = w * 0.21;
  const py = h * 0.52;
  const pr = 92;
  const planetGrad = ctx.createRadialGradient(px - 36, py - 36, 12, px, py, pr);
  planetGrad.addColorStop(0, '#9E85E6');
  planetGrad.addColorStop(0.55, '#4A3984');
  planetGrad.addColorStop(1, '#141534');
  ctx.fillStyle = planetGrad;
  ctx.beginPath();
  ctx.arc(px, py, pr, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-0.26);
  ctx.save();
  ctx.scale(1.9, 0.42);
  ctx.strokeStyle = 'rgba(168, 216, 255, 0.52)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(0, 0, pr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.scale(2.15, 0.48);
  ctx.strokeStyle = 'rgba(145, 101, 255, 0.38)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, pr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // 右上远景青蓝小星球
  const p2x = w * 0.68;
  const p2y = h * 0.53;
  const p2r = 44;
  const p2Grad = ctx.createRadialGradient(p2x - 16, p2y - 16, 6, p2x, p2y, p2r);
  p2Grad.addColorStop(0, '#72E6FF');
  p2Grad.addColorStop(0.6, '#284C8F');
  p2Grad.addColorStop(1, '#0F1836');
  ctx.fillStyle = p2Grad;
  ctx.beginPath();
  ctx.arc(p2x, p2y, p2r, 0, Math.PI * 2);
  ctx.fill();

  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 780; i += 1) {
    const sx = nextRand() * w;
    const sy = nextRand() * h;
    const radius = nextRand() > 0.94 ? 2.0 : nextRand() > 0.72 ? 1.2 : 0.8;
    const alpha = 0.38 + nextRand() * 0.62;
    const tintRoll = nextRand();
    ctx.fillStyle =
      tintRoll > 0.78
        ? `rgba(110, 232, 255, ${alpha.toFixed(2)})`
        : tintRoll > 0.58
          ? `rgba(195, 165, 255, ${alpha.toFixed(2)})`
          : `rgba(235, 245, 255, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();

    if (radius > 1.7 && nextRand() > 0.5) {
      ctx.strokeStyle = `rgba(190, 240, 255, ${(alpha * 0.55).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sx - 8, sy);
      ctx.lineTo(sx + 8, sy);
      ctx.moveTo(sx, sy - 8);
      ctx.lineTo(sx, sy + 8);
      ctx.stroke();
    }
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
    { diameter: 240, segments: 24, sideOrientation: Mesh.BACKSIDE },
    scene,
  );
  skySphere.material = skyMat;
  skySphere.infiniteDistance = true;
  skySphere.isPickable = false;
  skySphere.applyFog = false;
  skySphere.rotation.y = Math.PI * 0.55;

  return { mesh: skySphere, material: skyMat, texture: tex };
}

export function applyUnifiedSceneEnvironment(
  scene: Scene,
  themeId = 'orbit',
): UnifiedEnvironmentHandle {
  const theme = resolveUnifiedThemePreset(themeId);

  scene.clearColor = Color4.FromHexString(`${theme.whitelistOverrides.skyColors[0]}FF`);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.15;
  scene.imageProcessingConfiguration.contrast = 1.08;

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogColor = Color3.FromHexString(theme.whitelistOverrides.fogColor);
  scene.fogDensity = theme.whitelistOverrides.fogDensity;

  const environmentTexture = createSpaceReflectionCubemap(scene, theme);
  scene.environmentTexture = environmentTexture;
  scene.environmentIntensity = 1.15;

  const hemiLight = new HemisphericLight('sr-hemi-light', new Vector3(0.2, 1, -0.25), scene);
  hemiLight.intensity = 0.85;
  hemiLight.diffuse = Color3.FromHexString('#C8E2FF');
  hemiLight.groundColor = Color3.FromHexString('#1E1740');

  const keyLight = new DirectionalLight('sr-key-light', new Vector3(-0.42, -1, 0.52), scene);
  keyLight.position = new Vector3(8, 18, -10);
  keyLight.intensity = 1.45;
  keyLight.diffuse = Color3.FromHexString('#EDF8FF');

  const rimLight = new DirectionalLight('sr-rim-light', new Vector3(0.62, -0.32, -0.72), scene);
  rimLight.position = new Vector3(-10, 10, 14);
  rimLight.intensity = 0.62;
  rimLight.diffuse = Color3.FromHexString('#9A7BFF');

  const lights: Light[] = [hemiLight, keyLight, rimLight];

  const glowLayer = new GlowLayer('sr-unified-glow', scene, {
    mainTextureFixedSize: 512,
    blurKernelSize: 32,
  });
  glowLayer.intensity = 0.55;

  const sky = createUnifiedSpaceSkybox(scene, theme);
  glowLayer.addExcludedMesh(sky.mesh);

  const setReducedMotion = (reduced: boolean) => {
    glowLayer.intensity = reduced ? 0.25 : 0.55;
  };

  const dispose = () => {
    glowLayer.dispose();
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
