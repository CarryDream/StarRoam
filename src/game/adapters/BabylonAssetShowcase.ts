import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import {
  ART_PALETTE,
  BALL_SKIN_PRESETS,
  CAMERA_DEFAULTS,
  CORE_ASSET_IDS,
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

export interface AssetShowcaseHandle {
  readonly preset: AssetShowcasePreset;
  readonly ready: Promise<{ loadedAssets: number; meshCount: number }>;
  dispose: () => void;
}

/**
 * 固定相机统一核心资产审核场景（Babylon.js 实机渲染验证）：
 * 严格复用与正式关卡完全一致的 UnifiedVisualPreset 光照/IBL/GlowLayer 与 CoreAssetLibrary GLB 资产库。
 */
export function mountBabylonAssetShowcase(
  canvas: HTMLCanvasElement,
  preset: AssetShowcasePreset,
): AssetShowcaseHandle {
  let disposed = false;
  let engine: Engine | null = null;
  let scene: Scene | null = null;
  let env: UnifiedEnvironmentHandle | null = null;
  let library: CoreAssetLibrary | null = null;
  let portalAnimator: PortalAnimatorHandle | null = null;
  const instances: InstantiatedAsset[] = [];

  const cleanup = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    portalAnimator?.dispose();
    portalAnimator = null;
    for (const inst of instances) {
      inst.dispose();
    }
    instances.length = 0;
    library?.dispose();
    library = null;
    env?.dispose();
    env = null;
    scene?.dispose();
    scene = null;
    engine?.dispose();
    engine = null;
  };

  const ready = (async () => {
    // 延迟一帧启动 WebGL 与网络请求，避免 React 19 StrictMode 开发期瞬时卸载触发冗余的中止 XHR
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });
    if (disposed) {
      return { loadedAssets: 0, meshCount: 0 };
    }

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

    const camera = new FreeCamera('sr-showcase-camera', new Vector3(0, 4, -10), scene);
    camera.fov = CAMERA_DEFAULTS.fovRadians;
    camera.minZ = 0.1;
    camera.maxZ = 320;

    if (preset === 'ball') {
      await library.preloadCoreAssets([
        CORE_ASSET_IDS.ballCore,
        CORE_ASSET_IDS.trackStraight4m,
      ]);
      if (disposed) {
        return { loadedAssets: 0, meshCount: 0 };
      }

      // 标准直轨展示底座
      const base = library.instantiate(CORE_ASSET_IDS.trackStraight4m, 'show_ball_base');
      base.root.position.set(0, -0.25, 0);
      base.root.scaling.set(1.25, 1.0, 1.0);
      instances.push(base);

      // 主角小球三角度特写：中（3/4 蜂窝+四芒星核）、左（正面四芒星核透镜）、右（背面弧形装甲与蜂窝窗口）
      const angles: Array<[string, number, number, number, number]> = [
        ['hero_center', 0, 0.52, -0.15, Math.PI * 0.28],
        ['hero_star_face', -1.45, 0.48, 0.25, Math.PI * 0.5],
        ['hero_honeycomb', 1.45, 0.48, 0.25, -Math.PI * 0.08],
      ];
      for (const [tag, x, y, z, rotY] of angles) {
        const ball = library.instantiate(CORE_ASSET_IDS.ballCore, `show_${tag}`);
        ball.root.position.set(x, y, z);
        ball.root.rotation.y = rotY;
        ball.root.scaling.setAll(tag === 'hero_center' ? 1.15 : 0.96);
        instances.push(ball);
      }

      camera.fov = (42 * Math.PI) / 180;
      camera.position.set(0, 1.55, -3.55);
      camera.setTarget(new Vector3(0, 0.46, 0));
    } else if (preset === 'skins') {
      await library.preloadCoreAssets([
        CORE_ASSET_IDS.ballCore,
        CORE_ASSET_IDS.trackStraight4m,
      ]);
      if (disposed) {
        return { loadedAssets: 0, meshCount: 0 };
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
      });

      camera.fov = (42 * Math.PI) / 180;
      camera.position.set(0, 2.15, -6.4);
      camera.setTarget(new Vector3(0, 0.45, 0));
    } else {
      // 全量 12 项核心 GLB 统一资产对照板（真实米制比例同台验收）
      await library.preloadAllAssets();
      if (disposed) {
        return { loadedAssets: 0, meshCount: 0 };
      }

      // 前排：主角球、金币、检查点（未激活 + 已激活安全绿）、旋转机械障碍、激光栅栏
      const ball = library.instantiate(CORE_ASSET_IDS.ballCore, 'board_ball');
      ball.root.position.set(-7.5, 0.5, -3.2);
      ball.root.rotation.y = Math.PI * 0.28;
      ball.root.scaling.setAll(1.25);
      instances.push(ball);

      const coin = library.instantiate(CORE_ASSET_IDS.coinStar, 'board_coin');
      coin.root.position.set(-5.2, 0.72, -3.2);
      coin.root.rotation.y = Math.PI * 0.12;
      coin.root.scaling.setAll(1.35);
      instances.push(coin);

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
      instances.push(spinnerRotor);

      const laser = library.instantiate(CORE_ASSET_IDS.obstacleLaserGate, 'board_laser');
      laser.root.position.set(9.4, 0, -3.0);
      instances.push(laser);

      // 中排：直轨、斜坡、移动平台、星门传送门
      const track = library.instantiate(CORE_ASSET_IDS.trackStraight4m, 'board_track');
      track.root.position.set(-7.4, 0.25, 2.4);
      instances.push(track);

      const ramp = library.instantiate(CORE_ASSET_IDS.platformRamp4m, 'board_ramp');
      ramp.root.position.set(-2.4, 0.0, 2.4);
      instances.push(ramp);

      const moving = library.instantiate(CORE_ASSET_IDS.platformMoving4m, 'board_moving');
      moving.root.position.set(2.8, 0.35, 2.4);
      instances.push(moving);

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

      // 后排：能量晶族、浮空岩岛、星环拱门
      const crystals = library.instantiate(CORE_ASSET_IDS.decorCrystalCluster, 'board_crystal');
      crystals.root.position.set(-6.8, 0, 8.6);
      crystals.root.scaling.setAll(1.2);
      instances.push(crystals);

      const arch = library.instantiate(CORE_ASSET_IDS.decorStarArch, 'board_arch');
      arch.root.position.set(0.5, 0, 9.2);
      instances.push(arch);

      const island = library.instantiate(CORE_ASSET_IDS.decorFloatingIsland, 'board_island');
      island.root.position.set(8.8, 2.4, 9.0);
      island.root.scaling.setAll(0.85);
      instances.push(island);

      camera.fov = (48 * Math.PI) / 180;
      camera.position.set(0.8, 8.6, -15.2);
      camera.setTarget(new Vector3(0.8, 1.4, 2.2));
    }

    // 显式等待全部 PBR/IBL/Glow 着色器与贴图就绪并渲染两帧，确保固定相机验收画面 100% 完整
    await scene.whenReadyAsync();
    if (disposed || !scene || !engine) {
      return { loadedAssets: 0, meshCount: 0 };
    }
    scene.render();
    scene.render();

    const activeScene = scene;
    const activeEngine = engine;
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    portalAnimator?.update(0.35, false);
    const renderLoop = () => {
      if (disposed) {
        return;
      }
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      portalAnimator?.update((nowMs - startMs) / 1000, false);
      activeScene.render();
    };
    activeEngine.runRenderLoop(renderLoop);

    const meshCount =
      instances.reduce((sum, item) => sum + item.meshes.length, 0) +
      (portalAnimator?.extraMeshes.length ?? 0);
    return {
      loadedAssets: instances.length,
      meshCount,
    };
  })();

  return {
    preset,
    ready,
    dispose: cleanup,
  };
}
