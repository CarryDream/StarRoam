import '@babylonjs/core/Culling/ray';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Engine } from '@babylonjs/core/Engines/engine';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import {
  ART_PALETTE,
  BALL_SKIN_PRESETS,
  CAMERA_DEFAULTS,
  CORE_ASSET_IDS,
  type AssetManifest,
  type AssetManifestEntry,
  type CoreAssetId,
  type Vec3,
} from '@/game/contracts';
import {
  applyBallSkinPreset,
  attachPortalVisualAnimator,
  CoreAssetLibrary,
  type InstantiatedAsset,
  type PortalAnimatorHandle,
} from '@/game/entities';
import { applyUnifiedSceneEnvironment, type UnifiedEnvironmentHandle } from '@/game/themes';

export type AssetShowcasePreset = 'ball' | 'skins' | 'board';

export interface ShowcaseInspectableItem {
  readonly id: string;
  readonly assetId: CoreAssetId;
  readonly displayName: string;
  readonly category: string;
  readonly variantLabel?: string;
  readonly skinSwatchHex?: string;
  readonly meshCount: number;
  readonly materialCount: number;
  readonly liveTriangles: number;
  readonly triangleBudget: number | null;
  readonly dimensions: Vec3;
  readonly collisionProfile: string;
  readonly status: string;
  readonly version: string;
  readonly styleVersion: string;
  readonly uri: string;
  readonly notes: string;
}

export interface ShowcaseCameraState {
  readonly alpha: number;
  readonly beta: number;
  readonly radius: number;
  readonly target: Vec3;
}

export interface AssetShowcaseOptions {
  onSelectItem?: (item: ShowcaseInspectableItem | null) => void;
}

export interface AssetShowcaseReadyStats {
  readonly loadedAssets: number;
  readonly meshCount: number;
  readonly items: readonly ShowcaseInspectableItem[];
}

export interface AssetShowcaseHandle {
  readonly preset: AssetShowcasePreset;
  readonly ready: Promise<AssetShowcaseReadyStats>;
  selectItem: (itemId: string | null) => void;
  zoomBy: (factor: number) => void;
  resetView: () => void;
  getItems: () => readonly ShowcaseInspectableItem[];
  getSelectedItem: () => ShowcaseInspectableItem | null;
  getCameraState: () => ShowcaseCameraState | null;
  dispose: () => void;
}

interface InternalShowcaseRecord {
  item: ShowcaseInspectableItem;
  focusTarget: Vector3;
  focusRadius: number;
  ringCenter: Vector3;
  ringRadius: number;
}

interface CameraTransitionState {
  target: Vector3;
  radius: number;
  alpha: number | null;
  beta: number | null;
}

const ASSET_CATALOG_LABELS: Record<
  CoreAssetId,
  { displayName: string; category: string; fallbackNotes: string }
> = {
  [CORE_ASSET_IDS.ballCore]: {
    displayName: '主角能量球',
    category: '核心主角',
    fallbackNotes: '光滑透明外壳 + 蜂窝结构 + 抛光金属装甲带 + 四芒星核心，所有正式关卡与皮肤统一复用。',
  },
  [CORE_ASSET_IDS.trackStraight4m]: {
    displayName: '标准直轨 4m',
    category: '轨道模块',
    fallbackNotes: '模块化 4m 悬浮科幻直轨，含导向发光箭头与青紫双色边轨。',
  },
  [CORE_ASSET_IDS.platformRamp4m]: {
    displayName: '斜坡跃迁台 4m',
    category: '轨道模块',
    fallbackNotes: '标准斜坡连接模块，表面斜度与物理碰撞箱精准齐平。',
  },
  [CORE_ASSET_IDS.platformMoving4m]: {
    displayName: '动态悬浮平台',
    category: '轨道模块',
    fallbackNotes: '可沿 X/Y/Z 轴往返平稳运行的运动学悬浮平台。',
  },
  [CORE_ASSET_IDS.coinStar]: {
    displayName: '星环能量币',
    category: '收集与信标',
    fallbackNotes: '高对比金色星环硬币，内嵌自发光星球徽章与连击拾取特效。',
  },
  [CORE_ASSET_IDS.obstacleSpinner]: {
    displayName: '旋转机械扫杆',
    category: '机关障碍',
    fallbackNotes: '重型八角底座 + 运动学双刃能量扫杆，高饱和危险红 #FF456C 警示。',
  },
  [CORE_ASSET_IDS.obstacleLaserGate]: {
    displayName: '周期激光栅栏',
    category: '机关障碍',
    fallbackNotes: '双装甲立柱 + 三层周期充能激光光幕，支持安全/预警/危险三态切换。',
  },
  [CORE_ASSET_IDS.checkpointBeacon]: {
    displayName: '检查点信标',
    category: '收集与信标',
    fallbackNotes: '轨道重生信标，未激活呈冷青色，激活后切安全薄荷绿并升起能量光柱。',
  },
  [CORE_ASSET_IDS.portalGoal]: {
    displayName: '终点星门传送门',
    category: '收集与信标',
    fallbackNotes: '星门拱环 + 银河旋涡与星尘动效，作为关卡终点与中继跃迁门核心模型。',
  },
  [CORE_ASSET_IDS.decorCrystalCluster]: {
    displayName: '能量晶族簇',
    category: '场景装饰',
    fallbackNotes: '蓝青/星云紫双色棱柱石英晶簇，边缘高光与悬浮碎晶营造深空层次。',
  },
  [CORE_ASSET_IDS.decorFloatingIsland]: {
    displayName: '浮空晶石岩岛',
    category: '场景装饰',
    fallbackNotes: '赛道外侧悬浮深空岩岛与能量晶簇装饰，配合轻微上下浮沉律动。',
  },
  [CORE_ASSET_IDS.decorStarArch]: {
    displayName: '星环赛道拱门',
    category: '场景装饰',
    fallbackNotes: '双层钛银骨架流线拱门，内嵌青色能量灯带与琥珀遥测光隙。',
  },
};

function resolveManifestUrl(): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/manifest.json`;
}

async function fetchManifestEntries(): Promise<Map<string, AssetManifestEntry>> {
  const map = new Map<string, AssetManifestEntry>();
  if (typeof fetch !== 'function') {
    return map;
  }
  try {
    const res = await fetch(resolveManifestUrl());
    if (!res.ok) {
      return map;
    }
    const manifest = (await res.json()) as Partial<AssetManifest>;
    if (Array.isArray(manifest.assets)) {
      for (const entry of manifest.assets) {
        if (entry && typeof entry.id === 'string') {
          map.set(entry.id, entry);
        }
      }
    }
  } catch {
    // 离线或测试环境降级使用实时几何与内置元数据
  }
  return map;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundDim(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * 交互式统一核心资产预览与验收场景（Babylon.js 实机渲染）：
 * - 严格复用与正式关卡完全一致的 UnifiedVisualPreset 光照/IBL/GlowLayer 与 CoreAssetLibrary GLB 资产库
 * - 支持 ArcRotateCamera 360° 拖动旋转、右键/双指平移、滚轮/捏合/按钮缩放、一键重置视角
 * - 支持直接点击 3D 资产选中聚焦并查看单资产实时网格/面数/尺寸/清单元数据
 */
export function mountBabylonAssetShowcase(
  canvas: HTMLCanvasElement,
  preset: AssetShowcasePreset,
  options: AssetShowcaseOptions = {},
): AssetShowcaseHandle {
  let disposed = false;
  let engine: Engine | null = null;
  let scene: Scene | null = null;
  let camera: ArcRotateCamera | null = null;
  let env: UnifiedEnvironmentHandle | null = null;
  let library: CoreAssetLibrary | null = null;
  let portalAnimator: PortalAnimatorHandle | null = null;
  let selectionRing: Mesh | null = null;
  let selectionRingMat: StandardMaterial | null = null;
  let resizeCleanup: (() => void) | null = null;
  let pointerCleanup: (() => void) | null = null;
  let selectedItemId: string | null = null;
  let defaultPose: { alpha: number; beta: number; radius: number; target: Vector3 } | null = null;
  let cameraTransition: CameraTransitionState | null = null;
  let spinnerRotorRef: InstantiatedAsset | null = null;

  const instances: InstantiatedAsset[] = [];
  const records: InternalShowcaseRecord[] = [];
  const recordById = new Map<string, InternalShowcaseRecord>();

  const updateSelectionRing = (record: InternalShowcaseRecord | null) => {
    if (!selectionRing || selectionRing.isDisposed()) {
      return;
    }
    if (!record) {
      selectionRing.setEnabled(false);
      return;
    }
    selectionRing.position.copyFrom(record.ringCenter);
    const scale = Math.max(0.75, record.ringRadius);
    selectionRing.scaling.set(scale, 1, scale);
    selectionRing.setEnabled(true);
  };

  const applySelection = (itemId: string | null, animateCamera = true) => {
    if (disposed) {
      return;
    }
    if (itemId === null) {
      selectedItemId = null;
      updateSelectionRing(null);
      options.onSelectItem?.(null);
      return;
    }
    const rec = recordById.get(itemId);
    if (!rec) {
      return;
    }
    selectedItemId = rec.item.id;
    updateSelectionRing(rec);
    if (animateCamera && camera) {
      cameraTransition = {
        target: rec.focusTarget.clone(),
        radius: clamp(rec.focusRadius, camera.lowerRadiusLimit ?? 1.15, camera.upperRadiusLimit ?? 42),
        alpha: null,
        beta: clamp(camera.beta, 0.35, 1.38),
      };
    }
    options.onSelectItem?.(rec.item);
  };

  const zoomBy = (factor: number) => {
    if (disposed || !camera || !Number.isFinite(factor) || factor <= 0) {
      return;
    }
    const minR = camera.lowerRadiusLimit ?? 1.15;
    const maxR = camera.upperRadiusLimit ?? 42;
    const baseRadius = cameraTransition ? cameraTransition.radius : camera.radius;
    const nextRadius = clamp(baseRadius * factor, minR, maxR);
    cameraTransition = {
      target: cameraTransition ? cameraTransition.target.clone() : camera.target.clone(),
      radius: nextRadius,
      alpha: null,
      beta: null,
    };
  };

  const resetView = () => {
    if (disposed || !camera || !defaultPose) {
      return;
    }
    cameraTransition = {
      target: defaultPose.target.clone(),
      radius: defaultPose.radius,
      alpha: defaultPose.alpha,
      beta: defaultPose.beta,
    };
  };

  const getCameraState = (): ShowcaseCameraState | null => {
    if (disposed || !camera) {
      return null;
    }
    return {
      alpha: Number(camera.alpha.toFixed(4)),
      beta: Number(camera.beta.toFixed(4)),
      radius: Number(camera.radius.toFixed(4)),
      target: [
        Number(camera.target.x.toFixed(4)),
        Number(camera.target.y.toFixed(4)),
        Number(camera.target.z.toFixed(4)),
      ],
    };
  };

  const cleanup = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    cameraTransition = null;
    spinnerRotorRef = null;
    pointerCleanup?.();
    pointerCleanup = null;
    resizeCleanup?.();
    resizeCleanup = null;
    if (camera) {
      camera.detachControl();
      camera = null;
    }
    if (typeof canvas.style !== 'undefined') {
      canvas.style.cursor = '';
    }
    if (selectionRing && !selectionRing.isDisposed()) {
      selectionRing.dispose(false, false);
    }
    selectionRing = null;
    if (selectionRingMat) {
      selectionRingMat.dispose(false, true);
      selectionRingMat = null;
    }
    portalAnimator?.dispose();
    portalAnimator = null;
    for (const inst of instances) {
      inst.dispose();
    }
    instances.length = 0;
    records.length = 0;
    recordById.clear();
    library?.dispose();
    library = null;
    env?.dispose();
    env = null;
    scene?.dispose();
    scene = null;
    engine?.dispose();
    engine = null;
  };

  const ready = (async (): Promise<AssetShowcaseReadyStats> => {
    // 延迟一帧启动 WebGL 与网络请求，避免 React 19 StrictMode 开发期瞬时卸载触发冗余的中止 XHR
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });
    if (disposed) {
      return { loadedAssets: 0, meshCount: 0, items: [] };
    }

    const manifestPromise = fetchManifestEntries();

    engine = new Engine(canvas, true, {
      antialias: true,
      stencil: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    engine.setHardwareScalingLevel(1 / dpr);

    scene = new Scene(engine);
    env = applyUnifiedSceneEnvironment(scene, 'orbit');
    library = new CoreAssetLibrary(scene);

    const activeCamera = new ArcRotateCamera(
      'sr-showcase-camera',
      -Math.PI / 2,
      Math.PI / 3,
      10,
      new Vector3(0, 0.5, 0),
      scene,
    );
    activeCamera.fov = CAMERA_DEFAULTS.fovRadians;
    activeCamera.minZ = 0.1;
    activeCamera.maxZ = 320;
    activeCamera.lowerRadiusLimit = 1.15;
    activeCamera.upperRadiusLimit = 42;
    activeCamera.lowerBetaLimit = 0.08;
    activeCamera.upperBetaLimit = Math.PI - 0.14;
    activeCamera.wheelDeltaPercentage = 0.045;
    activeCamera.pinchDeltaPercentage = 0.012;
    activeCamera.panningSensibility = 180;
    activeCamera.panningInertia = 0.82;
    activeCamera.inertia = 0.82;
    activeCamera.angularSensibilityX = 620;
    activeCamera.angularSensibilityY = 620;
    activeCamera.useNaturalPinchZoom = true;
    activeCamera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
    activeCamera.attachControl(canvas, true);
    camera = activeCamera;

    // 底部青色高亮选中环（点击单资产后出现在目标正下方并轻柔呼吸）
    const ringMat = new StandardMaterial('sr-showcase-select-ring-mat', scene);
    ringMat.disableLighting = true;
    ringMat.emissiveColor = Color3.FromHexString(ART_PALETTE.edge);
    ringMat.alpha = 0.86;
    ringMat.alphaMode = Constants.ALPHA_ADD;
    ringMat.backFaceCulling = false;
    selectionRingMat = ringMat;

    const ring = CreateTorus(
      'sr-showcase-select-ring',
      { diameter: 2.0, thickness: 0.055, tessellation: 40 },
      scene,
    );
    ring.material = ringMat;
    ring.isPickable = false;
    ring.setEnabled(false);
    selectionRing = ring;

    const manifestMap = await manifestPromise;
    if (disposed || !scene || !library) {
      return { loadedAssets: 0, meshCount: 0, items: [] };
    }

    const registerInspectable = (config: {
      id: string;
      assetId: CoreAssetId;
      instancesList: InstantiatedAsset[];
      extraPickMeshes?: AbstractMesh[];
      displayName?: string;
      category?: string;
      variantLabel?: string;
      skinSwatchHex?: string;
      notesOverride?: string;
    }) => {
      const enabledMeshes: AbstractMesh[] = [];
      const materialNames = new Set<string>();
      let liveTriangles = 0;

      for (const inst of config.instancesList) {
        inst.root.computeWorldMatrix(true);
        for (const m of inst.meshes) {
          if (m.isDisposed() || !m.isEnabled()) {
            continue;
          }
          m.computeWorldMatrix(true);
          m.isPickable = true;
          m.metadata = {
            ...(typeof m.metadata === 'object' && m.metadata !== null ? m.metadata : {}),
            showcaseItemId: config.id,
          };
          enabledMeshes.push(m);
          liveTriangles += Math.floor(m.getTotalIndices() / 3);
          if (m.material) {
            materialNames.add(m.material.name || m.material.uniqueId.toString());
          }
        }
      }
      if (config.extraPickMeshes) {
        for (const extra of config.extraPickMeshes) {
          if (!extra.isDisposed() && extra.isEnabled()) {
            extra.isPickable = true;
            extra.metadata = {
              ...(typeof extra.metadata === 'object' && extra.metadata !== null
                ? extra.metadata
                : {}),
              showcaseItemId: config.id,
            };
          }
        }
      }

      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let minZ = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      let maxZ = Number.NEGATIVE_INFINITY;

      for (const m of enabledMeshes) {
        const bb = m.getBoundingInfo().boundingBox;
        minX = Math.min(minX, bb.minimumWorld.x);
        minY = Math.min(minY, bb.minimumWorld.y);
        minZ = Math.min(minZ, bb.minimumWorld.z);
        maxX = Math.max(maxX, bb.maximumWorld.x);
        maxY = Math.max(maxY, bb.maximumWorld.y);
        maxZ = Math.max(maxZ, bb.maximumWorld.z);
      }

      const fallbackRootPos = config.instancesList[0]?.root.position ?? Vector3.Zero();
      const hasValidBounds = Number.isFinite(minX) && Number.isFinite(maxX);
      const center = hasValidBounds
        ? new Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2)
        : fallbackRootPos.clone();
      const sizeX = hasValidBounds ? Math.max(0.2, maxX - minX) : 1;
      const sizeY = hasValidBounds ? Math.max(0.2, maxY - minY) : 1;
      const sizeZ = hasValidBounds ? Math.max(0.2, maxZ - minZ) : 1;
      const diag = Math.hypot(sizeX, sizeY, sizeZ);
      const footprintRadius = Math.max(0.6, Math.hypot(sizeX, sizeZ) * 0.54);

      const entry = manifestMap.get(config.assetId);
      const catalog = ASSET_CATALOG_LABELS[config.assetId];
      const dimensions: Vec3 = entry?.dimensions
        ? [roundDim(entry.dimensions[0]), roundDim(entry.dimensions[1]), roundDim(entry.dimensions[2])]
        : [roundDim(sizeX), roundDim(sizeY), roundDim(sizeZ)];

      const item: ShowcaseInspectableItem = {
        id: config.id,
        assetId: config.assetId,
        displayName: config.displayName ?? catalog.displayName,
        category: config.category ?? catalog.category,
        variantLabel: config.variantLabel,
        skinSwatchHex: config.skinSwatchHex,
        meshCount: enabledMeshes.length,
        materialCount: materialNames.size,
        liveTriangles: liveTriangles > 0 ? liveTriangles : (entry?.triangles ?? 0),
        triangleBudget: entry?.triangleBudget ?? null,
        dimensions,
        collisionProfile: entry?.collisionProfile ?? 'none',
        status: entry?.status ?? 'approved',
        version: entry?.version ?? '1.0.0',
        styleVersion: entry?.styleVersion ?? '1.0.0',
        uri: entry?.uri ?? `/assets/models/${config.assetId}.glb`,
        notes: config.notesOverride ?? entry?.notes ?? catalog.fallbackNotes,
      };

      const record: InternalShowcaseRecord = {
        item,
        focusTarget: center,
        focusRadius: clamp(diag * 1.55, 2.0, 14.5),
        ringCenter: new Vector3(center.x, (hasValidBounds ? minY : center.y - 0.5) + 0.035, center.z),
        ringRadius: footprintRadius,
      };
      records.push(record);
      recordById.set(item.id, record);
    };

    const configurePresetCamera = (fovDeg: number, position: Vector3, target: Vector3) => {
      activeCamera.fov = (fovDeg * Math.PI) / 180;
      activeCamera.setTarget(target.clone());
      activeCamera.setPosition(position.clone());
      defaultPose = {
        alpha: activeCamera.alpha,
        beta: activeCamera.beta,
        radius: activeCamera.radius,
        target: target.clone(),
      };
    };

    if (preset === 'ball') {
      await library.preloadCoreAssets([
        CORE_ASSET_IDS.ballCore,
        CORE_ASSET_IDS.trackStraight4m,
      ]);
      if (disposed) {
        return { loadedAssets: 0, meshCount: 0, items: [] };
      }

      // 标准直轨展示底座
      const base = library.instantiate(CORE_ASSET_IDS.trackStraight4m, 'show_ball_base');
      base.root.position.set(0, -0.25, 0);
      base.root.scaling.set(1.25, 1.0, 1.0);
      instances.push(base);
      registerInspectable({
        id: 'show_ball_base',
        assetId: CORE_ASSET_IDS.trackStraight4m,
        instancesList: [base],
        variantLabel: '展示底座',
      });

      // 主角小球三角度特写：中（3/4 蜂窝+四芒星核）、左（正面四芒星核透镜）、右（背面弧形装甲与蜂窝窗口）
      const angles: Array<[string, string, number, number, number, number]> = [
        ['hero_center', '3/4 蜂窝与四芒星主视角', 0, 0.52, -0.15, Math.PI * 0.28],
        ['hero_star_face', '正面四芒星核透镜视角', -1.45, 0.48, 0.25, Math.PI * 0.5],
        ['hero_honeycomb', '背面弧形装甲与蜂窝窗口', 1.45, 0.48, 0.25, -Math.PI * 0.08],
      ];
      for (const [tag, label, x, y, z, rotY] of angles) {
        const ball = library.instantiate(CORE_ASSET_IDS.ballCore, `show_${tag}`);
        ball.root.position.set(x, y, z);
        ball.root.rotation.y = rotY;
        ball.root.scaling.setAll(tag === 'hero_center' ? 1.15 : 0.96);
        instances.push(ball);
        registerInspectable({
          id: `show_${tag}`,
          assetId: CORE_ASSET_IDS.ballCore,
          instancesList: [ball],
          variantLabel: label,
        });
      }

      configurePresetCamera(42, new Vector3(0, 1.55, -3.55), new Vector3(0, 0.46, 0));
    } else if (preset === 'skins') {
      await library.preloadCoreAssets([
        CORE_ASSET_IDS.ballCore,
        CORE_ASSET_IDS.trackStraight4m,
      ]);
      if (disposed) {
        return { loadedAssets: 0, meshCount: 0, items: [] };
      }

      // 两段无缝直轨展示 6 款官方皮肤（统一复用 ball-core.glb）
      for (const sx of [-2.4, 2.4]) {
        const pad = library.instantiate(CORE_ASSET_IDS.trackStraight4m, `show_skin_pad_${sx}`);
        pad.root.position.set(sx, -0.25, 0);
        pad.root.scaling.set(1.2, 1.0, 0.85);
        instances.push(pad);
      }

      const spacing = 1.42;
      const startX = -((BALL_SKIN_PRESETS.length - 1) * spacing) / 2;
      BALL_SKIN_PRESETS.forEach((skin, idx) => {
        const ball = library!.instantiate(CORE_ASSET_IDS.ballCore, `show_skin_${skin.id}`, {
          cloneMaterials: true,
          doNotInstantiate: true,
        });
        applyBallSkinPreset(ball.ownedMaterials, skin);
        ball.root.position.set(startX + idx * spacing, 0.5, 0);
        ball.root.rotation.y = Math.PI * 0.3;
        instances.push(ball);
        registerInspectable({
          id: `show_skin_${skin.id}`,
          assetId: CORE_ASSET_IDS.ballCore,
          instancesList: [ball],
          displayName: `${skin.label} · 能量球`,
          category: '皮肤变体',
          variantLabel: `${skin.id} · ${skin.energyHex}`,
          skinSwatchHex: skin.energyHex,
          notesOverride: `统一复用 ball-core.glb，实时覆写能量核（${skin.energyHex}）、金属装甲（${skin.armorTintHex}）与玻璃外壳色调（${skin.glassTintHex}），保持光滑透明壳与蜂窝结构完全一致。`,
        });
      });

      configurePresetCamera(42, new Vector3(0, 2.15, -6.4), new Vector3(0, 0.45, 0));
    } else {
      // 全量 12 项核心 GLB 统一资产对照板（真实米制比例同台验收）
      await library.preloadAllAssets();
      if (disposed) {
        return { loadedAssets: 0, meshCount: 0, items: [] };
      }

      // 前排：主角球、金币、检查点（未激活 + 已激活安全绿）、旋转机械障碍、激光栅栏
      const ball = library.instantiate(CORE_ASSET_IDS.ballCore, 'board_ball');
      ball.root.position.set(-7.5, 0.5, -3.2);
      ball.root.rotation.y = Math.PI * 0.28;
      ball.root.scaling.setAll(1.25);
      instances.push(ball);
      registerInspectable({
        id: 'board_ball',
        assetId: CORE_ASSET_IDS.ballCore,
        instancesList: [ball],
        variantLabel: '经典蓝 · 标准态',
      });

      const coin = library.instantiate(CORE_ASSET_IDS.coinStar, 'board_coin');
      coin.root.position.set(-5.2, 0.72, -3.2);
      coin.root.rotation.y = Math.PI * 0.12;
      coin.root.scaling.setAll(1.35);
      instances.push(coin);
      registerInspectable({
        id: 'board_coin',
        assetId: CORE_ASSET_IDS.coinStar,
        instancesList: [coin],
      });

      const cpIdle = library.instantiate(CORE_ASSET_IDS.checkpointBeacon, 'board_cp_idle', {
        cloneMaterials: true,
        doNotInstantiate: true,
      });
      cpIdle.root.position.set(-2.2, 0, -3.2);
      const idleAlbedo = Color3.FromHexString('#26648E');
      const idleEmissive = Color3.FromHexString(ART_PALETTE.edge);
      for (const mat of cpIdle.ownedMaterials) {
        if (
          mat instanceof PBRMaterial &&
          (mat.name.includes('mat_cp_glow') || mat.name.includes('mat_cp_holo'))
        ) {
          mat.albedoColor = idleAlbedo;
          mat.emissiveColor = idleEmissive;
          mat.emissiveIntensity = 0.85;
        }
      }
      instances.push(cpIdle);
      registerInspectable({
        id: 'board_cp_idle',
        assetId: CORE_ASSET_IDS.checkpointBeacon,
        instancesList: [cpIdle],
        variantLabel: '未激活 · 冷青待命',
      });

      const cpSafe = library.instantiate(CORE_ASSET_IDS.checkpointBeacon, 'board_cp_safe', {
        cloneMaterials: true,
        doNotInstantiate: true,
      });
      cpSafe.root.position.set(0.9, 0, -3.2);
      const safeAlbedo = Color3.FromHexString('#12A865');
      const safeEmissive = Color3.FromHexString(ART_PALETTE.safe);
      for (const mat of cpSafe.ownedMaterials) {
        if (
          mat instanceof PBRMaterial &&
          (mat.name.includes('mat_cp_glow') || mat.name.includes('mat_cp_holo'))
        ) {
          mat.albedoColor = safeAlbedo;
          mat.emissiveColor = safeEmissive;
          mat.emissiveIntensity = 1.25;
        }
      }
      instances.push(cpSafe);
      registerInspectable({
        id: 'board_cp_safe',
        assetId: CORE_ASSET_IDS.checkpointBeacon,
        instancesList: [cpSafe],
        variantLabel: '已激活 · 安全薄荷绿',
      });

      const spinnerPed = library.instantiate(CORE_ASSET_IDS.obstacleSpinner, 'board_spinner_ped');
      spinnerPed.root.position.set(4.8, 0, -3.0);
      for (const m of spinnerPed.meshes) {
        if (m.name.includes('rotor') || m.name.includes('blade')) {
          m.setEnabled(false);
        }
      }
      instances.push(spinnerPed);

      const spinnerRotor = library.instantiate(CORE_ASSET_IDS.obstacleSpinner, 'board_spinner_rot');
      spinnerRotor.root.position.set(4.8, 0.55, -3.0);
      spinnerRotor.root.rotation.y = 0.35;
      for (const m of spinnerRotor.meshes) {
        if (m.name.includes('base') || m.name.includes('bearing') || m.name.includes('pedestal')) {
          m.setEnabled(false);
        }
      }
      spinnerRotorRef = spinnerRotor;
      instances.push(spinnerRotor);
      registerInspectable({
        id: 'board_spinner',
        assetId: CORE_ASSET_IDS.obstacleSpinner,
        instancesList: [spinnerPed, spinnerRotor],
        variantLabel: '底座 + 运动学双刃扫杆',
      });

      const laser = library.instantiate(CORE_ASSET_IDS.obstacleLaserGate, 'board_laser');
      laser.root.position.set(9.4, 0, -3.0);
      instances.push(laser);
      registerInspectable({
        id: 'board_laser',
        assetId: CORE_ASSET_IDS.obstacleLaserGate,
        instancesList: [laser],
      });

      // 中排：直轨、斜坡、移动平台、星门传送门
      const track = library.instantiate(CORE_ASSET_IDS.trackStraight4m, 'board_track');
      track.root.position.set(-7.4, 0.25, 2.4);
      instances.push(track);
      registerInspectable({
        id: 'board_track',
        assetId: CORE_ASSET_IDS.trackStraight4m,
        instancesList: [track],
      });

      const ramp = library.instantiate(CORE_ASSET_IDS.platformRamp4m, 'board_ramp');
      ramp.root.position.set(-2.4, 0.0, 2.4);
      instances.push(ramp);
      registerInspectable({
        id: 'board_ramp',
        assetId: CORE_ASSET_IDS.platformRamp4m,
        instancesList: [ramp],
      });

      const moving = library.instantiate(CORE_ASSET_IDS.platformMoving4m, 'board_moving');
      moving.root.position.set(2.8, 0.35, 2.4);
      instances.push(moving);
      registerInspectable({
        id: 'board_moving',
        assetId: CORE_ASSET_IDS.platformMoving4m,
        instancesList: [moving],
      });

      const portal = library.instantiate(CORE_ASSET_IDS.portalGoal, 'board_portal', {
        cloneMaterials: true,
        doNotInstantiate: true,
      });
      portal.root.position.set(8.2, 0, 2.4);
      portalAnimator = attachPortalVisualAnimator(scene, portal, {
        idPrefix: 'board_portal',
        primaryHex: ART_PALETTE.edge,
        secondaryHex: '#D85BFF',
        vortexSpeed: 1.65,
        enableParticles: true,
      });
      instances.push(portal);
      registerInspectable({
        id: 'board_portal',
        assetId: CORE_ASSET_IDS.portalGoal,
        instancesList: [portal],
        extraPickMeshes: portalAnimator.extraMeshes,
        variantLabel: '含 6 层动态星门能量特效',
      });

      // 后排：能量晶族、浮空岩岛、星环拱门
      const crystals = library.instantiate(CORE_ASSET_IDS.decorCrystalCluster, 'board_crystal');
      crystals.root.position.set(-6.8, 0, 8.6);
      crystals.root.scaling.setAll(1.2);
      instances.push(crystals);
      registerInspectable({
        id: 'board_crystal',
        assetId: CORE_ASSET_IDS.decorCrystalCluster,
        instancesList: [crystals],
      });

      const arch = library.instantiate(CORE_ASSET_IDS.decorStarArch, 'board_arch');
      arch.root.position.set(0.5, 0, 9.2);
      instances.push(arch);
      registerInspectable({
        id: 'board_arch',
        assetId: CORE_ASSET_IDS.decorStarArch,
        instancesList: [arch],
      });

      const island = library.instantiate(CORE_ASSET_IDS.decorFloatingIsland, 'board_island');
      island.root.position.set(8.8, 2.4, 9.0);
      island.root.scaling.setAll(0.85);
      instances.push(island);
      registerInspectable({
        id: 'board_island',
        assetId: CORE_ASSET_IDS.decorFloatingIsland,
        instancesList: [island],
      });

      configurePresetCamera(48, new Vector3(0.8, 8.6, -15.2), new Vector3(0.8, 1.4, 2.2));
    }

    // 绑定画布点选与悬停交互：区分点击（位移 < 6px）与拖动旋转，避免拖动结束误触发选中
    const activeScene = scene;
    let pointerDownPos: { x: number; y: number; button: number } | null = null;
    let isPointerDragging = false;

    const extractShowcaseItemId = (mesh: AbstractMesh | null): string | null => {
      let current: AbstractMesh | null = mesh;
      while (current) {
        const meta = current.metadata as { showcaseItemId?: unknown } | null | undefined;
        if (meta && typeof meta.showcaseItemId === 'string') {
          return meta.showcaseItemId;
        }
        current = current.parent && 'metadata' in current.parent ? (current.parent as AbstractMesh) : null;
      }
      return null;
    };

    const pointerObserver = activeScene.onPointerObservable.add((pointerInfo) => {
      if (disposed) {
        return;
      }
      const evt = pointerInfo.event as PointerEvent;
      if (pointerInfo.type === PointerEventTypes.POINTERWHEEL) {
        cameraTransition = null;
        return;
      }
      if (pointerInfo.type === PointerEventTypes.POINTERDOWN) {
        pointerDownPos = { x: activeScene.pointerX, y: activeScene.pointerY, button: evt.button };
        isPointerDragging = false;
        return;
      }
      if (pointerInfo.type === PointerEventTypes.POINTERMOVE) {
        if (pointerDownPos) {
          const moved = Math.hypot(
            activeScene.pointerX - pointerDownPos.x,
            activeScene.pointerY - pointerDownPos.y,
          );
          if (moved >= 5) {
            isPointerDragging = true;
            cameraTransition = null;
            canvas.style.cursor = 'grabbing';
          }
          return;
        }
        const hoverPick = activeScene.pick(
          activeScene.pointerX,
          activeScene.pointerY,
          (m) => m.isPickable && m.isEnabled(),
        );
        const hoveredId = hoverPick?.hit ? extractShowcaseItemId(hoverPick.pickedMesh) : null;
        canvas.style.cursor = hoveredId ? 'pointer' : 'grab';
        return;
      }
      if (pointerInfo.type === PointerEventTypes.POINTERUP) {
        const wasLeftClick = pointerDownPos !== null && pointerDownPos.button === 0 && !isPointerDragging;
        pointerDownPos = null;
        isPointerDragging = false;
        canvas.style.cursor = 'grab';
        if (!wasLeftClick) {
          return;
        }
        const pick = activeScene.pick(
          activeScene.pointerX,
          activeScene.pointerY,
          (m) => m.isPickable && m.isEnabled(),
        );
        const pickedId = pick?.hit ? extractShowcaseItemId(pick.pickedMesh) : null;
        applySelection(pickedId, true);
      }
    });

    pointerCleanup = () => {
      if (pointerObserver && !activeScene.isDisposed) {
        activeScene.onPointerObservable.remove(pointerObserver);
      }
    };

    if (typeof window !== 'undefined') {
      const handleResize = () => {
        if (!disposed && engine) {
          engine.resize();
        }
      };
      window.addEventListener('resize', handleResize);
      resizeCleanup = () => window.removeEventListener('resize', handleResize);
    }

    // 显式等待全部 PBR/IBL/Glow 着色器与贴图就绪并渲染两帧，确保首屏验收画面 100% 完整
    await activeScene.whenReadyAsync();
    if (disposed || !engine) {
      return { loadedAssets: 0, meshCount: 0, items: [] };
    }
    activeScene.render();
    activeScene.render();

    const activeEngine = engine;
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    portalAnimator?.update(0.35, false);
    const renderLoop = () => {
      if (disposed) {
        return;
      }
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsedSec = (nowMs - startMs) / 1000;
      const dtSec = clamp(activeEngine.getDeltaTime() / 1000, 0.004, 0.05);

      portalAnimator?.update(elapsedSec, false);
      env?.update(elapsedSec, false);
      if (spinnerRotorRef && !spinnerRotorRef.root.isDisposed()) {
        spinnerRotorRef.root.rotation.y = 0.35 + elapsedSec * 0.65;
      }

      if (selectionRing && selectionRing.isEnabled() && selectionRingMat) {
        selectionRing.rotation.y = elapsedSec * 0.9;
        selectionRingMat.alpha = 0.68 + 0.22 * Math.sin(elapsedSec * 3.2);
      }

      if (cameraTransition && camera) {
        const blend = 1 - Math.exp(-8.5 * dtSec);
        camera.target.x += (cameraTransition.target.x - camera.target.x) * blend;
        camera.target.y += (cameraTransition.target.y - camera.target.y) * blend;
        camera.target.z += (cameraTransition.target.z - camera.target.z) * blend;
        camera.radius += (cameraTransition.radius - camera.radius) * blend;

        let angleDone = true;
        if (cameraTransition.alpha !== null) {
          camera.alpha += (cameraTransition.alpha - camera.alpha) * blend;
          if (Math.abs(cameraTransition.alpha - camera.alpha) > 0.004) {
            angleDone = false;
          }
        }
        if (cameraTransition.beta !== null) {
          camera.beta += (cameraTransition.beta - camera.beta) * blend;
          if (Math.abs(cameraTransition.beta - camera.beta) > 0.004) {
            angleDone = false;
          }
        }

        const posDone = Vector3.DistanceSquared(camera.target, cameraTransition.target) < 0.0004;
        const radDone = Math.abs(camera.radius - cameraTransition.radius) < 0.012;
        if (posDone && radDone && angleDone) {
          camera.target.copyFrom(cameraTransition.target);
          camera.radius = cameraTransition.radius;
          if (cameraTransition.alpha !== null) {
            camera.alpha = cameraTransition.alpha;
          }
          if (cameraTransition.beta !== null) {
            camera.beta = cameraTransition.beta;
          }
          cameraTransition = null;
        }
      }

      activeScene.render();
    };
    activeEngine.runRenderLoop(renderLoop);

    const meshCount =
      instances.reduce((sum, item) => sum + item.meshes.length, 0) +
      (portalAnimator?.extraMeshes.length ?? 0);
    return {
      loadedAssets: instances.length,
      meshCount,
      items: records.map((r) => r.item),
    };
  })();

  return {
    preset,
    ready,
    selectItem: (itemId) => applySelection(itemId, true),
    zoomBy,
    resetView,
    getItems: () => records.map((r) => r.item),
    getSelectedItem: () => (selectedItemId ? (recordById.get(selectedItemId)?.item ?? null) : null),
    getCameraState,
    dispose: cleanup,
  };
}
