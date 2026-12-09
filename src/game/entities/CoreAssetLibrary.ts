// 仅注册 glTF 2.0 核心加载器及 12 个 GLB 实际用到的 3 个扩展（clearcoat / emissive_strength / EXT_texture_webp），避免引入 glTF 1.0 与 40+ 未使用扩展
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_clearcoat';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_emissive_strength';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import {
  BALL_SKIN_PRESETS,
  CORE_ASSET_IDS,
  type AssetLoadSummary,
  type BallSkinPreset,
  type CoreAssetId,
} from '@/game/contracts';

export interface InstantiatedAsset {
  readonly assetId: CoreAssetId;
  readonly root: TransformNode;
  readonly meshes: AbstractMesh[];
  readonly ownedMaterials: Material[];
  dispose: () => void;
}

export interface InstantiateAssetOptions {
  cloneMaterials?: boolean;
  doNotInstantiate?: boolean;
}

const CORE_ASSET_PATH_MAP: Record<CoreAssetId, string> = {
  [CORE_ASSET_IDS.ballCore]: 'assets/models/ball-core.glb',
  [CORE_ASSET_IDS.trackStraight4m]: 'assets/models/track-straight-4m.glb',
  [CORE_ASSET_IDS.platformRamp4m]: 'assets/models/platform-ramp-4m.glb',
  [CORE_ASSET_IDS.platformMoving4m]: 'assets/models/platform-moving-4m.glb',
  [CORE_ASSET_IDS.coinStar]: 'assets/models/coin-star.glb',
  [CORE_ASSET_IDS.obstacleSpinner]: 'assets/models/obstacle-spinner.glb',
  [CORE_ASSET_IDS.obstacleLaserGate]: 'assets/models/obstacle-laser-gate.glb',
  [CORE_ASSET_IDS.checkpointBeacon]: 'assets/models/checkpoint-beacon.glb',
  [CORE_ASSET_IDS.portalGoal]: 'assets/models/portal-goal.glb',
  [CORE_ASSET_IDS.decorCrystalCluster]: 'assets/models/decor-crystal-cluster.glb',
  [CORE_ASSET_IDS.decorFloatingIsland]: 'assets/models/decor-floating-island.glb',
  [CORE_ASSET_IDS.decorStarArch]: 'assets/models/decor-star-arch.glb',
};

const LEVEL_REQUIRED_ASSET_IDS: readonly CoreAssetId[] = [
  CORE_ASSET_IDS.ballCore,
  CORE_ASSET_IDS.trackStraight4m,
  CORE_ASSET_IDS.coinStar,
  CORE_ASSET_IDS.obstacleSpinner,
  CORE_ASSET_IDS.checkpointBeacon,
  CORE_ASSET_IDS.portalGoal,
  CORE_ASSET_IDS.decorCrystalCluster,
  CORE_ASSET_IDS.decorFloatingIsland,
  CORE_ASSET_IDS.decorStarArch,
];

export const ALL_CORE_ASSET_IDS: readonly CoreAssetId[] = Object.values(CORE_ASSET_IDS);

/**
 * 仅对运行期材质参数完全不可变的静态赛道与环境装饰资产冻结 PBRMaterial，
 * 以跳过每帧 isReadyForSubMesh 脏检查与 UBO 重复上传（兼容 GlowLayer 与 IBL）。
 * 动态/可变材质资产（ball-core、portal-goal、checkpoint-beacon、obstacle-laser-gate、
 * coin-star、obstacle-spinner、platform-moving-4m）严格排除在外，保持实时可变。
 */
const FREEZABLE_STATIC_MATERIAL_ASSETS: ReadonlySet<CoreAssetId> = new Set([
  CORE_ASSET_IDS.trackStraight4m,
  CORE_ASSET_IDS.platformRamp4m,
  CORE_ASSET_IDS.decorCrystalCluster,
  CORE_ASSET_IDS.decorFloatingIsland,
  CORE_ASSET_IDS.decorStarArch,
]);

export function isFreezableStaticMaterialAsset(assetId: CoreAssetId): boolean {
  return FREEZABLE_STATIC_MATERIAL_ASSETS.has(assetId);
}

function resolveAssetUrl(relativePath: string): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${relativePath.replace(/^\/+/, '')}`;
}

function tuneUnifiedContainerMaterials(assetId: CoreAssetId, container: AssetContainer): void {
  for (const mat of container.materials) {
    if (!(mat instanceof PBRMaterial)) {
      continue;
    }

    const name = mat.name;

    if (assetId === CORE_ASSET_IDS.ballCore) {
      if (name.includes('mat_ball_glass_shell')) {
        mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
        mat.alpha = 0.2;
        mat.metallic = 0.04;
        mat.roughness = 0.04;
        mat.indexOfRefraction = 1.48;
        mat.backFaceCulling = true;
        mat.needDepthPrePass = false;
        mat.separateCullingPass = false;
        mat.emissiveColor = Color3.FromHexString('#58B6FF');
        mat.emissiveIntensity = 0.14;
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = 1.0;
        mat.clearCoat.roughness = 0.03;
        mat.clearCoat.indexOfRefraction = 1.52;
      } else if (name.includes('mat_ball_armor')) {
        // 显式使用 ALPHATEST 镂空装甲窗，避免与外层透明玻璃球发生同心半透明深度排序冲突
        mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        mat.alphaCutOff = 0.48;
        mat.useAlphaFromAlbedoTexture = true;
        mat.backFaceCulling = false;
        mat.metallic = 0.88;
        mat.roughness = 0.3;
        mat.emissiveIntensity = 1.18;
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = 0.65;
        mat.clearCoat.roughness = 0.1;
      } else if (name.includes('mat_ball_honeycomb')) {
        mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        mat.alphaCutOff = 0.42;
        mat.useAlphaFromAlbedoTexture = true;
        mat.backFaceCulling = false;
        mat.metallic = 0.44;
        mat.roughness = 0.38;
        mat.emissiveIntensity = 1.15;
      } else if (name.includes('mat_ball_core')) {
        mat.transparencyMode = PBRMaterial.PBRMATERIAL_OPAQUE;
        mat.emissiveIntensity = 1.45;
      } else if (name.includes('mat_ball_bezel_glow')) {
        mat.emissiveIntensity = 1.35;
      }
      continue;
    }

    if (name.includes('portal_vortex')) {
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.backFaceCulling = false;
      mat.needDepthPrePass = false;
      mat.emissiveIntensity = 1.18;
    } else if (name.includes('cp_holo')) {
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.backFaceCulling = false;
      mat.needDepthPrePass = false;
      mat.emissiveIntensity = 1.35;
    } else if (name.includes('coin_planet_emblem')) {
      mat.backFaceCulling = false;
      mat.emissiveIntensity = 1.28;
    } else if (name.includes('danger') || name.includes('beam')) {
      mat.emissiveIntensity = 1.55;
    } else if (name.includes('coin_gold')) {
      mat.metallic = 0.88;
      mat.roughness = 0.28;
      mat.emissiveIntensity = 0.44;
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.55;
      mat.clearCoat.roughness = 0.1;
    } else if (name.includes('crystal') || name.includes('energy_vein')) {
      mat.metallic = 0.16;
      mat.roughness = 0.16;
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 1.0;
      mat.clearCoat.roughness = 0.05;
      mat.clearCoat.indexOfRefraction = 1.54;
      mat.sheen.isEnabled = true;
      mat.sheen.intensity = 0.68;
      mat.sheen.roughness = 0.24;
      mat.sheen.color =
        name.includes('violet') || name.includes('vein')
          ? Color3.FromHexString('#D896FF')
          : Color3.FromHexString('#88F0FF');
      mat.emissiveIntensity = name.includes('socket') ? 1.18 : 0.96;
    } else if (name.includes('decor_rock') || name.includes('island_rock')) {
      mat.emissiveIntensity = 0.24;
    } else if (name.includes('arch_trim')) {
      mat.metallic = 0.84;
      mat.roughness = 0.28;
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.45;
      mat.clearCoat.roughness = 0.14;
    } else if (name.includes('arch_amber') || name.includes('cp_amber')) {
      mat.emissiveIntensity = 1.28;
    }
  }

  // 主角球默认应用第 1 款“经典蓝”正式配色，确保中性亮度自发光贴图呈现高对比蓝青能源感
  if (assetId === CORE_ASSET_IDS.ballCore && BALL_SKIN_PRESETS[0]) {
    applyBallSkinPreset(container.materials, BALL_SKIN_PRESETS[0]);
  }

  // 所有 PBR 参数调优完成后，仅冻结纯静态赛道/装饰资产的共享材质以降低每帧渲染开销
  if (FREEZABLE_STATIC_MATERIAL_ASSETS.has(assetId)) {
    for (const mat of container.materials) {
      if (mat instanceof PBRMaterial && !mat.isFrozen) {
        mat.freeze();
      }
    }
  }
}

export function applyBallSkinPreset(
  materials: readonly Material[],
  skin: BallSkinPreset,
): void {
  const energy = Color3.FromHexString(skin.energyHex);
  const armorTint = Color3.FromHexString(skin.armorTintHex);
  const glassTint = Color3.FromHexString(skin.glassTintHex);

  for (const mat of materials) {
    if (!(mat instanceof PBRMaterial)) {
      continue;
    }
    if (mat.name.includes('mat_ball_glass_shell')) {
      mat.albedoColor = glassTint;
      mat.emissiveColor = energy.scale(0.38);
    } else if (mat.name.includes('mat_ball_armor')) {
      mat.albedoColor = armorTint;
      mat.emissiveColor = energy;
    } else if (mat.name.includes('mat_ball_honeycomb')) {
      mat.albedoColor = energy.scale(0.85);
      mat.emissiveColor = energy;
    } else if (mat.name.includes('mat_ball_core')) {
      mat.albedoColor = energy.scale(0.95);
      mat.emissiveColor = energy;
    } else if (mat.name.includes('mat_ball_bezel_glow')) {
      mat.albedoColor = energy;
      mat.emissiveColor = energy;
    }
  }
}

export function findBallSkinPreset(skinId: string): BallSkinPreset {
  return BALL_SKIN_PRESETS.find((item) => item.id === skinId) ?? BALL_SKIN_PRESETS[0]!;
}

export class CoreAssetLibrary {
  private readonly scene: Scene;
  private readonly containers = new Map<CoreAssetId, AssetContainer>();
  private readonly loadingPromises = new Map<CoreAssetId, Promise<AssetContainer>>();
  private instanceSeq = 0;
  private disposed = false;

  public constructor(scene: Scene) {
    this.scene = scene;
  }

  public async preloadCoreAssets(
    assetIds: readonly CoreAssetId[] = LEVEL_REQUIRED_ASSET_IDS,
  ): Promise<void> {
    if (this.disposed) {
      return;
    }
    await Promise.all(assetIds.map((id) => this.loadAssetContainer(id)));
  }

  public async preloadAllAssets(): Promise<void> {
    await this.preloadCoreAssets(ALL_CORE_ASSET_IDS);
  }

  public hasAsset(assetId: CoreAssetId): boolean {
    return this.containers.has(assetId);
  }

  public getLoadSummary(): AssetLoadSummary {
    return {
      loadedIds: Array.from(this.containers.keys()),
      fallbackIds: [],
      missingCount: 0,
    };
  }

  public instantiate(
    assetId: CoreAssetId,
    instancePrefix: string,
    options: InstantiateAssetOptions = {},
  ): InstantiatedAsset {
    if (this.disposed) {
      throw new Error(`[CoreAssetLibrary] 资产库已销毁，无法实例化 "${assetId}"`);
    }
    const container = this.containers.get(assetId);
    if (!container) {
      throw new Error(
        `[CoreAssetLibrary] 核心资产 "${assetId}" 尚未预加载，请先调用 preloadCoreAssets()`,
      );
    }

    const seq = ++this.instanceSeq;
    const prefix = `${instancePrefix}_${seq}`;
    const cloneMaterials = options.cloneMaterials ?? false;
    const doNotInstantiate = options.doNotInstantiate ?? cloneMaterials;

    const instantiated = container.instantiateModelsToScene(
      (sourceName) => `${prefix}_${sourceName}`,
      cloneMaterials,
      { doNotInstantiate },
    );

    const root = new TransformNode(`${prefix}_root`, this.scene);
    const meshes: AbstractMesh[] = [];
    const ownedMaterialSet = new Set<Material>();

    for (const rootNode of instantiated.rootNodes) {
      rootNode.parent = root;
      const childMeshes = rootNode.getChildMeshes(false);
      for (const mesh of childMeshes) {
        mesh.isPickable = false;
        meshes.push(mesh);
        if (cloneMaterials && mesh.material) {
          ownedMaterialSet.add(mesh.material);
        }
      }
      if ('isPickable' in rootNode && 'getTotalVertices' in rootNode) {
        const asMesh = rootNode as AbstractMesh;
        asMesh.isPickable = false;
        if (asMesh.getTotalVertices() > 0) {
          meshes.push(asMesh);
          if (cloneMaterials && asMesh.material) {
            ownedMaterialSet.add(asMesh.material);
          }
        }
      }
    }

    const ownedMaterials = Array.from(ownedMaterialSet);
    if (cloneMaterials) {
      for (const mat of ownedMaterials) {
        if (mat.isFrozen) {
          mat.unfreeze();
        }
      }
    }

    const dispose = () => {
      for (const node of instantiated.rootNodes) {
        if (!node.isDisposed()) {
          node.dispose(false, false);
        }
      }
      for (const mesh of meshes) {
        if (!mesh.isDisposed()) {
          mesh.dispose(false, false);
        }
      }
      if (!root.isDisposed()) {
        root.dispose(false, false);
      }
      for (const mat of ownedMaterials) {
        mat.dispose(false, false);
      }
    };

    return {
      assetId,
      root,
      meshes,
      ownedMaterials,
      dispose,
    };
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const container of this.containers.values()) {
      container.dispose();
    }
    this.containers.clear();
    this.loadingPromises.clear();
  }

  private async loadAssetContainer(assetId: CoreAssetId): Promise<AssetContainer> {
    const existing = this.containers.get(assetId);
    if (existing) {
      return existing;
    }

    const pending = this.loadingPromises.get(assetId);
    if (pending) {
      return pending;
    }

    const uri = resolveAssetUrl(CORE_ASSET_PATH_MAP[assetId]);
    const loadPromise = LoadAssetContainerAsync(uri, this.scene, {
      pluginExtension: '.glb',
    })
      .then((container) => {
        if (this.disposed) {
          container.dispose();
          throw new Error(`[CoreAssetLibrary] 加载 "${assetId}" 完成时场景已销毁`);
        }
        tuneUnifiedContainerMaterials(assetId, container);
        this.containers.set(assetId, container);
        this.loadingPromises.delete(assetId);
        return container;
      })
      .catch((error: unknown) => {
        this.loadingPromises.delete(assetId);
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`核心 GLB 资产 "${assetId}" (${uri}) 加载失败：${reason}`, {
          cause: error,
        });
      });

    this.loadingPromises.set(assetId, loadPromise);
    return loadPromise;
  }
}
