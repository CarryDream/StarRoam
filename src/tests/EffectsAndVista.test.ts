import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { InternalTexture, InternalTextureSource } from '@babylonjs/core/Materials/Textures/internalTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { ART_PALETTE, CORE_ASSET_IDS, type Vec3 } from '@/game/contracts';
import type { CoreAssetLibrary, InstantiatedAsset } from '@/game/entities/CoreAssetLibrary';
import {
  createCheckpointEntity,
  createCoinEntity,
  createDecorationEntity,
  createLevelSharedMaterials,
  freezeStaticEntityNodes,
  type BabylonEntityContext,
} from '@/game/entities/babylonFactories';
import { resolveTrailDiameter, UnifiedEffectsRig } from '@/game/entities/UnifiedEffectsRig';
import {
  applyUnifiedSceneEnvironment,
  LEVEL_ATMOSPHERE_PRESETS,
  resolveLevelAtmospherePreset,
} from '@/game/themes/UnifiedVisualPreset';

function createMockCanvas2dContext() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  return {
    clearRect: noop,
    fillRect: noop,
    beginPath: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    moveTo: noop,
    lineTo: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    putImageData: noop,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
  };
}

describe('3D VFX Rig, Ramp Shadow, Cosmic Vista & Checkpoint Micro-Polish', () => {
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;
  let engine: NullEngine;
  let scene: Scene;

  beforeEach(() => {
    originalGetContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      writable: true,
      value: vi.fn((type: string) => (type === '2d' ? createMockCanvas2dContext() : null)),
    });
    engine = new NullEngine();
    // NullEngine overrides createRawTexture but not createRawCubeTexture in Babylon 9
    engine.createRawCubeTexture = (
      _data,
      size,
      format,
      type,
      generateMipMaps,
      invertY,
      samplingMode,
    ) => {
      const texture = new InternalTexture(engine, InternalTextureSource.CubeRaw);
      texture.isCube = true;
      texture.baseWidth = size;
      texture.baseHeight = size;
      texture.width = size;
      texture.height = size;
      texture.format = format;
      texture.type = type;
      texture.generateMipMaps = generateMipMaps;
      texture.invertY = invertY;
      texture.samplingMode = samplingMode;
      texture.isReady = true;
      return texture;
    };
    scene = new Scene(engine);
  });

  afterEach(() => {
    scene.dispose();
    engine.dispose();
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      writable: true,
      value: originalGetContext,
    });
  });

  it('keeps trail sleek across combo tiers (0.20 / 0.24 / 0.28) and caps additive alpha', () => {
    expect(resolveTrailDiameter(0)).toBe(0.2);
    expect(resolveTrailDiameter(2)).toBe(0.2);
    expect(resolveTrailDiameter(3)).toBe(0.24);
    expect(resolveTrailDiameter(9)).toBe(0.24);
    expect(resolveTrailDiameter(10)).toBe(0.28);
    expect(resolveTrailDiameter(25)).toBe(0.28);

    const rig = new UnifiedEffectsRig(scene, 'high');
    rig.attachBallEffects([0, 1.5, 0]);

    const trail = scene.getMeshByName('sr-ball-energy-trail') as unknown as { diameter: number };
    expect(trail).toBeTruthy();
    expect(trail.diameter).toBeCloseTo(0.2, 5);

    rig.setComboState(3);
    expect(trail.diameter).toBeCloseTo(0.24, 5);

    rig.setComboState(10);
    expect(trail.diameter).toBeCloseTo(0.28, 5);

    rig.syncBallPosition([0, 1.5, 4], 12, 1 / 60);
    const trailMat = scene.getMaterialByName('sr-vfx-trail-mat');
    expect(trailMat).toBeTruthy();
    expect(trailMat!.alpha).toBeLessThanOrEqual(0.58);
    expect(trailMat!.alpha).toBeGreaterThan(0.45);

    rig.setComboState(0);
    expect(trail.diameter).toBeCloseTo(0.2, 5);

    rig.setReducedMotion(true);
    rig.syncBallPosition([0, 1.5, 5], 12, 1 / 60);
    expect(trailMat!.alpha).toBeLessThanOrEqual(0.2);

    rig.dispose();
    expect(scene.getMeshByName('sr-ball-energy-trail')).toBeNull();
  });

  it('aligns contactShadowMesh flat against flat and sloped ramp surface normals', () => {
    const rig = new UnifiedEffectsRig(scene, 'high');
    rig.attachBallEffects([0, 1.5, 0]);

    const shadow = scene.getMeshByName('sr-ball-contact-shadow');
    expect(shadow).toBeTruthy();

    const cases: Array<{ label: string; normal: Vec3; pos: Vec3; surfaceY: number }> = [
      { label: 'flat', normal: [0, 1, 0], pos: [0, 0.45, 0], surfaceY: 0 },
      {
        label: 'forward-ramp',
        normal: [0, Math.cos(0.26), -Math.sin(0.26)],
        pos: [0, 1.45, 18],
        surfaceY: 0.98,
      },
      {
        label: 'yawed-ramp',
        normal: [-Math.sin(0.3), Math.cos(0.3), 0],
        pos: [2, 2.2, 32],
        surfaceY: 1.72,
      },
    ];

    const localDiscNormal = new Vector3(0, 0, -1);
    const rotMat = new Matrix();

    for (const c of cases) {
      rig.updateGroundShadow(c.pos, c.surfaceY, true, c.normal);
      expect(shadow!.isEnabled()).toBe(true);
      expect(shadow!.rotationQuaternion).not.toBeNull();

      Matrix.FromQuaternionToRef(shadow!.rotationQuaternion!, rotMat);
      const worldNormal = Vector3.TransformNormal(localDiscNormal, rotMat).normalize();
      const expectedNormal = new Vector3(c.normal[0], c.normal[1], c.normal[2]).normalize();

      expect(worldNormal.x).toBeCloseTo(expectedNormal.x, 4);
      expect(worldNormal.y).toBeCloseTo(expectedNormal.y, 4);
      expect(worldNormal.z).toBeCloseTo(expectedNormal.z, 4);

      // Offset strictly along surface normal by 0.03m so disc hugs ramp cleanly
      expect(shadow!.position.x).toBeCloseTo(c.pos[0] + expectedNormal.x * 0.03, 4);
      expect(shadow!.position.y).toBeCloseTo(c.surfaceY + expectedNormal.y * 0.03, 4);
      expect(shadow!.position.z).toBeCloseTo(c.pos[2] + expectedNormal.z * 0.03, 4);
    }

    rig.updateGroundShadow([0, 1.5, 0], null, false, null);
    expect(shadow!.isEnabled()).toBe(false);

    rig.dispose();
    expect(scene.getMeshByName('sr-ball-contact-shadow')).toBeNull();
  });

  it('emits vertical cyan/violet portal rings plus arrival pulse in spawnPortalFlash', () => {
    const rig = new UnifiedEffectsRig(scene, 'high');
    const from: Vec3 = [0, 2.6, 28];
    const to: Vec3 = [0, 4.9, 44];

    rig.spawnPortalFlash(from, to);

    const activeRings = scene.meshes.filter(
      (m) => m.name.startsWith('sr-vfx-ring-') && m.isEnabled(),
    );
    const verticalFrom = activeRings.filter(
      (m) => Math.abs(m.rotation.x - Math.PI / 2) < 1e-4 && Math.abs(m.position.z - from[2]) < 1e-4,
    );
    const verticalTo = activeRings.filter(
      (m) => Math.abs(m.rotation.x - Math.PI / 2) < 1e-4 && Math.abs(m.position.z - to[2]) < 1e-4,
    );
    const horizontalArrivalPulse = activeRings.filter(
      (m) => Math.abs(m.rotation.x) < 1e-4 && Math.abs(m.position.z - to[2]) < 1e-4,
    );

    expect(verticalFrom.length).toBeGreaterThanOrEqual(1);
    expect(verticalTo.length).toBeGreaterThanOrEqual(1);
    expect(horizontalArrivalPulse.length).toBe(1);

    // Reduced motion keeps portal flash crisp (2 vertical rings, no extra secondary rings)
    rig.clearLevelEffects();
    rig.setReducedMotion(true);
    rig.spawnPortalFlash(from, to);
    const reducedRings = scene.meshes.filter(
      (m) => m.name.startsWith('sr-vfx-ring-') && m.isEnabled(),
    );
    expect(reducedRings).toHaveLength(2);
    expect(reducedRings.every((m) => Math.abs(m.rotation.x - Math.PI / 2) < 1e-4)).toBe(true);

    rig.dispose();
  });

  it('applies world-vertical squash independent of ballSpinNode tumble quaternion', () => {
    const squashNode = new TransformNode('test-ball-squash', scene);
    squashNode.position.set(1, 2, 3);
    squashNode.rotationQuaternion = null;
    squashNode.rotation.set(0, 0, 0);
    squashNode.scaling.set(1.08, 0.84, 1.08);

    const spinNode = new TransformNode('test-ball-spin', scene);
    spinNode.parent = squashNode;
    spinNode.rotationQuaternion = Quaternion.FromEulerAngles(1.3, 0.7, -0.95);

    const visualRoot = new TransformNode('test-ball-visual', scene);
    visualRoot.parent = spinNode;
    visualRoot.rotationQuaternion = null;
    visualRoot.rotation.set(0, Math.PI * 0.25, 0);

    const worldMatrix = visualRoot.computeWorldMatrix(true);
    // Transform 6 axis extremes on a unit sphere; after spin + world-vertical squash,
    // max world Y offset from center MUST equal 0.84 (pure world-vertical squash)
    let maxWorldDy = 0;
    let maxWorldDx = 0;
    const samples = 24;
    for (let i = 0; i < samples; i += 1) {
      const phi = (i / samples) * Math.PI;
      for (let j = 0; j < samples; j += 1) {
        const theta = (j / samples) * Math.PI * 2;
        const p = new Vector3(
          Math.sin(phi) * Math.cos(theta),
          Math.cos(phi),
          Math.sin(phi) * Math.sin(theta),
        );
        const wp = Vector3.TransformCoordinates(p, worldMatrix);
        maxWorldDy = Math.max(maxWorldDy, Math.abs(wp.y - 2));
        maxWorldDx = Math.max(maxWorldDx, Math.abs(wp.x - 1));
      }
    }

    expect(maxWorldDy).toBeCloseTo(0.84, 2);
    expect(maxWorldDx).toBeCloseTo(1.08, 2);

    visualRoot.dispose();
    spinNode.dispose();
    squashNode.dispose();
  });

  it('animates living cosmic vista, respects reducedMotion, and progresses atmosphere across orbit-01..orbit-05', () => {
    const levelIds = ['orbit-01', 'orbit-02', 'orbit-03', 'orbit-04', 'orbit-05'] as const;
    const fogColors = new Set<string>();
    for (const id of levelIds) {
      const preset = resolveLevelAtmospherePreset(id);
      expect(preset.levelId).toBe(id);
      expect(LEVEL_ATMOSPHERE_PRESETS[id]).toBeDefined();
      expect(preset.fogDensity).toBeGreaterThanOrEqual(0.002);
      expect(preset.fogDensity).toBeLessThanOrEqual(0.0028);
      // Keep sky nebula lift subtle so skybox never washes out
      expect(Math.max(...preset.skyNebulaLift)).toBeLessThanOrEqual(0.04);
      fogColors.add(preset.fogColorHex);
    }
    expect(fogColors.size).toBe(5);
    expect(resolveLevelAtmospherePreset('unknown-level').levelId).toBe('orbit-01');

    const env = applyUnifiedSceneEnvironment(scene, 'orbit');
    const planet = scene.getMeshByName('sr-vista-ringed-planet')!;
    const ring = scene.getMeshByName('sr-vista-planet-ring')!;
    const moon = scene.getMeshByName('sr-vista-cyan-moon')!;
    const meteor = scene.getMeshByName('sr-vista-meteor-streak')!;

    expect(planet).toBeTruthy();
    expect(ring).toBeTruthy();
    expect(moon).toBeTruthy();
    expect(meteor).toBeTruthy();
    // Extended cosmic sightline: vista celestials sit well past 180m tracks while skybox stays inside showcase maxZ=320
    expect(planet.position.z).toBeGreaterThanOrEqual(190);
    expect(moon.position.z).toBeGreaterThanOrEqual(190);
    const skyRadius = env.skyboxMesh.getBoundingInfo().boundingBox.extendSize.x;
    expect(skyRadius).toBeGreaterThanOrEqual(260);
    expect(skyRadius).toBeLessThanOrEqual(300);

    // Level atmosphere progression updates sky yaw and fog cleanly
    env.applyLevelAtmosphere('orbit-01');
    const yaw01 = env.skyboxMesh.rotation.y;
    const fog01 = scene.fogDensity;

    env.applyLevelAtmosphere('orbit-05');
    expect(env.skyboxMesh.rotation.y).not.toBeCloseTo(yaw01, 2);
    expect(scene.fogDensity).not.toBeCloseTo(fog01, 5);

    // Living vista animation: planet rotates, ring sways, moon drifts, meteor streaks inside window
    const initPlanetY = planet.rotation.y;
    const initMoonX = moon.position.x;
    env.update(0.5, false);
    expect(meteor.isEnabled()).toBe(false);

    env.update(3.75, false);
    expect(planet.rotation.y).toBeGreaterThan(initPlanetY);
    expect(moon.position.x).not.toBeCloseTo(initMoonX, 3);
    expect(meteor.isEnabled()).toBe(true);

    // Reduced motion pauses meteor and settles vista calmly
    env.update(3.75, true);
    expect(meteor.isEnabled()).toBe(false);

    env.dispose();
    expect(scene.getMeshByName('sr-vista-ringed-planet')).toBeNull();
    expect(scene.getMeshByName('sr-vista-meteor-streak')).toBeNull();
    expect(scene.getMeshByName('sr-space-skybox')).toBeNull();
  });

  it('rotates checkpoint_holo_emblem around Y (clearing glTF rotationQuaternion), speeds up and scale-pulses on activation', () => {
    const root = new TransformNode('cp_mock_root', scene);
    const holoMesh = CreateBox('checkpoint_cp1_checkpoint_holo_emblem', { size: 0.5 }, scene);
    holoMesh.parent = root;
    // Simulate glTF loader setting a non-null rotationQuaternion
    holoMesh.rotationQuaternion = Quaternion.Identity();

    const holoMat = new PBRMaterial('cp_mat_cp_holo', scene);
    holoMesh.material = holoMat;

    const mockAsset: InstantiatedAsset = {
      assetId: CORE_ASSET_IDS.checkpointBeacon,
      root,
      meshes: [holoMesh],
      ownedMaterials: [holoMat],
      dispose: () => {
        holoMesh.dispose(false, false);
        root.dispose(false, false);
        holoMat.dispose(false, false);
      },
    };

    const mockLibrary = {
      instantiate: vi.fn(() => mockAsset),
    } as unknown as CoreAssetLibrary;

    const sharedMaterials = createLevelSharedMaterials(scene);
    const ctx: BabylonEntityContext = {
      scene,
      havokPlugin: {} as BabylonEntityContext['havokPlugin'],
      assets: mockLibrary,
      materials: sharedMaterials,
    };

    const cp = createCheckpointEntity(
      { id: 'cp1', position: [0, 0.5, 20], radius: 1.5, respawnOffset: [0, 1, 0] },
      ctx,
    );

    // glTF rotationQuaternion MUST be cleared so Euler rotation.y works!
    expect(holoMesh.rotationQuaternion).toBeNull();

    // Idle rotation advances smoothly
    cp.update?.(0, false);
    const angle0 = holoMesh.rotation.y;
    cp.update?.(0.05, false);
    const angle1 = holoMesh.rotation.y;
    const idleDelta = angle1 - angle0;
    expect(idleDelta).toBeGreaterThan(0.02);
    expect(holoMesh.scaling.x).toBeCloseTo(1, 3);

    // Activation triggers smooth scale pulse + gentle speedup
    cp.setReached(true);
    expect(holoMat.emissiveColor.toHexString().toUpperCase()).toBe(ART_PALETTE.safe);

    let peakScale = 1;
    let prevAngle = holoMesh.rotation.y;
    let lastDelta = 0;
    for (let i = 1; i <= 15; i += 1) {
      cp.update?.(0.05 + i * 0.04, false);
      peakScale = Math.max(peakScale, holoMesh.scaling.x);
      lastDelta = holoMesh.rotation.y - prevAngle;
      prevAngle = holoMesh.rotation.y;
    }

    expect(peakScale).toBeGreaterThan(1.12);
    // Speed after ramping up should exceed idle rate (scaled to 0.04s step vs 0.05s step)
    expect(lastDelta / 0.04).toBeGreaterThan(idleDelta / 0.05);

    // Reset restores clean initial transform
    cp.reset?.();
    expect(holoMesh.rotation.y).toBe(0);
    expect(holoMesh.scaling.x).toBe(1);
    expect(holoMesh.scaling.y).toBe(1);
    expect(holoMesh.scaling.z).toBe(1);

    // Dispose leaves zero leaked meshes
    cp.dispose();
    for (const m of sharedMaterials.all) {
      m.dispose(false, true);
    }
    expect(holoMesh.isDisposed()).toBe(true);
  });

  it('freezes static entity world matrices and disables bounding sync while keeping animated decorations and coins unfrozen', () => {
    const initialMeshCount = scene.meshes.length;
    const makeMockAsset = (assetId: (typeof CORE_ASSET_IDS)[keyof typeof CORE_ASSET_IDS], tag: string): InstantiatedAsset => {
      const root = new TransformNode(`${tag}_root`, scene);
      const glbNode = new TransformNode(`${tag}_glb`, scene);
      glbNode.parent = root;
      const mesh = CreateBox(`${tag}_mesh`, { size: 2 }, scene);
      mesh.parent = glbNode;
      mesh.position.set(0, 1, 0);
      mesh.checkCollisions = true;
      mesh.isPickable = true;
      return {
        assetId,
        root,
        meshes: [mesh],
        ownedMaterials: [],
        dispose: () => {
          mesh.dispose(false, false);
          glbNode.dispose(false, false);
          root.dispose(false, false);
        },
      };
    };

    const sharedMaterials = createLevelSharedMaterials(scene);
    const createdAssets: InstantiatedAsset[] = [];
    const mockLibrary = {
      instantiate: vi.fn((assetId, prefix) => {
        const asset = makeMockAsset(assetId, prefix);
        createdAssets.push(asset);
        return asset;
      }),
    } as unknown as CoreAssetLibrary;

    const ctx: BabylonEntityContext = {
      scene,
      havokPlugin: {} as BabylonEntityContext['havokPlugin'],
      assets: mockLibrary,
      materials: sharedMaterials,
    };

    // 1. Direct helper test: computes final world matrix & bounding info before freezing
    const manualAnchor = new TransformNode('manual_static_anchor', scene);
    manualAnchor.position.set(12, 3, 45);
    const manualMesh = CreateBox('manual_static_mesh', { size: 2 }, scene);
    manualMesh.parent = manualAnchor;
    manualMesh.position.set(0, 1, 0);
    freezeStaticEntityNodes([manualAnchor], [manualMesh]);

    expect(manualAnchor.isWorldMatrixFrozen).toBe(true);
    expect(manualMesh.isWorldMatrixFrozen).toBe(true);
    expect(manualMesh.doNotSyncBoundingInfo).toBe(true);
    expect(manualMesh.checkCollisions).toBe(false);
    expect(manualMesh.isPickable).toBe(false);
    const worldCenter = manualMesh.getBoundingInfo().boundingBox.centerWorld;
    expect(worldCenter.x).toBeCloseTo(12, 4);
    expect(worldCenter.y).toBeCloseTo(4, 4);
    expect(worldCenter.z).toBeCloseTo(45, 4);
    manualMesh.dispose(false, false);
    manualAnchor.dispose(false, false);

    // 2. Static star-arch decoration MUST be frozen; floating island & coin MUST stay unfrozen
    const archHandle = createDecorationEntity(
      {
        id: 'arch-static',
        assetId: CORE_ASSET_IDS.decorStarArch,
        position: [0, 0, 24],
        scale: 1.2,
      },
      ctx,
    );
    const archMesh = archHandle.meshes[0]!;
    expect(archMesh.isWorldMatrixFrozen).toBe(true);
    expect(archMesh.doNotSyncBoundingInfo).toBe(true);
    expect(archMesh.checkCollisions).toBe(false);
    expect(archHandle.update).toBeUndefined();

    const islandHandle = createDecorationEntity(
      {
        id: 'island-floating',
        assetId: CORE_ASSET_IDS.decorFloatingIsland,
        position: [12, 2, 40],
        scale: 1.1,
      },
      ctx,
    );
    const islandMesh = islandHandle.meshes[0]!;
    expect(islandMesh.isWorldMatrixFrozen).toBe(false);
    expect(islandMesh.doNotSyncBoundingInfo).toBe(false);
    expect(islandMesh.checkCollisions).toBe(false);
    expect(islandHandle.update).toBeDefined();
    const islandInitialY = islandMesh.getAbsolutePosition().y;
    islandHandle.update?.(1.5, false);
    islandMesh.computeWorldMatrix(true);
    expect(islandMesh.getAbsolutePosition().y).not.toBeCloseTo(islandInitialY, 3);

    const coinHandle = createCoinEntity(
      { id: 'c-dyn', position: [0, 0.75, 10], radius: 0.45, value: 100 },
      ctx,
    );
    const coinMesh = coinHandle.meshes[0]!;
    expect(coinMesh.isWorldMatrixFrozen).toBe(false);
    expect(coinMesh.doNotSyncBoundingInfo).toBe(false);

    // 3. Disposing frozen & unfrozen handles leaves exact initial mesh count (zero leak)
    archHandle.dispose();
    islandHandle.dispose();
    coinHandle.dispose();
    for (const m of sharedMaterials.all) {
      m.dispose(false, true);
    }
    expect(archMesh.isDisposed()).toBe(true);
    expect(islandMesh.isDisposed()).toBe(true);
    expect(coinMesh.isDisposed()).toBe(true);
    expect(scene.meshes.length).toBe(initialMeshCount);
  });
});
