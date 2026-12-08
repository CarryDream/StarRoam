import { describe, expect, it } from 'vitest';
import {
  APPROVED_ASSET_REFERENCES,
  ART_PALETTE,
  BALL_SKIN_PRESETS,
  CAMERA_DEFAULTS,
  CORE_ASSET_IDS,
  FORBIDDEN_REFERENCE_PATTERNS,
  MASTER_REFERENCE_PATH,
  SCALE_STANDARDS,
  SEMANTIC_LOCKED_COLORS,
  STYLE_VERSION,
} from '@/game/contracts';
import orbitTheme from '@/content/themes/orbit.theme.json';
import orbitLevel01 from '@/content/levels/orbit-01.json';
import manifest from '../../public/assets/manifest.json';

describe('Art style contracts & unified GLB asset manifest alignment', () => {
  it('matches ART_STYLE_GUIDE v1.0 palette, semantic colors, and latest approved master reference', () => {
    expect(STYLE_VERSION).toBe('1.0.0');
    expect(MASTER_REFERENCE_PATH).toBe(APPROVED_ASSET_REFERENCES.overview);
    expect(ART_PALETTE.background).toBe('#080D20');
    expect(ART_PALETTE.track).toBe('#25334D');
    expect(ART_PALETTE.edge).toBe('#39DFFF');
    expect(ART_PALETTE.accent).toBe('#9165FF');
    expect(SEMANTIC_LOCKED_COLORS).toEqual({
      reward: '#FFD35A',
      danger: '#FF456C',
      safe: '#45E6A0',
    });
    expect(BALL_SKIN_PRESETS).toHaveLength(6);
  });

  it('explicitly converts 60 degree camera FOV to radians and aligns scale standards', () => {
    expect(CAMERA_DEFAULTS.fovDegrees).toBe(60);
    expect(CAMERA_DEFAULTS.fovRadians).toBeCloseTo(Math.PI / 3, 6);
    expect(SCALE_STANDARDS.ballVisualDiameter).toBeCloseTo(SCALE_STANDARDS.ballPhysicsRadius * 2, 6);
    expect(SCALE_STANDARDS.trackWidth).toBe(4);
    expect(SCALE_STANDARDS.moduleLength).toBe(4);
    expect(SCALE_STANDARDS.gridStep).toBe(0.5);
  });

  it('keeps orbit theme locked semantics synchronized with art guide', () => {
    expect(orbitTheme.styleVersion).toBe(STYLE_VERSION);
    expect(orbitTheme.masterReference).toBe(MASTER_REFERENCE_PATH);
    expect(orbitTheme.lockedSemantics).toEqual(SEMANTIC_LOCKED_COLORS);
  });

  it('registers all unified core GLB assets with valid checksums and zero forbidden draft/deprecated references', () => {
    expect(manifest.styleVersion).toBe(STYLE_VERSION);
    expect(manifest.masterReference).toBe(MASTER_REFERENCE_PATH);

    const expectedIds = Object.values(CORE_ASSET_IDS);
    const ids = manifest.assets.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const coreId of expectedIds) {
      expect(ids).toContain(coreId);
    }

    const ballAsset = manifest.assets.find((item) => item.id === CORE_ASSET_IDS.ballCore);
    expect(ballAsset).toBeDefined();
    expect(ballAsset?.generation.reference).toBe(APPROVED_ASSET_REFERENCES.ballFinal);

    for (const asset of manifest.assets) {
      expect(asset.styleVersion).toBe(STYLE_VERSION);
      expect(asset.uri.startsWith('/assets/models/')).toBe(true);
      expect(asset.uri.endsWith('.glb')).toBe(true);
      expect(asset.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(['reviewed', 'approved']).toContain(asset.status);
      if (asset.triangleBudget !== undefined && 'triangles' in asset) {
        expect(asset.triangles).toBeLessThanOrEqual(asset.triangleBudget);
      }

      const ref = asset.generation.reference ?? '';
      for (const forbidden of FORBIDDEN_REFERENCE_PATTERNS) {
        expect(ref.includes(forbidden)).toBe(false);
      }
    }
  });

  it('ensures orbit-01 decorations reference only registered non-colliding manifest assets', () => {
    const manifestById = new Map(manifest.assets.map((item) => [item.id, item]));
    for (const decor of orbitLevel01.decorations) {
      const entry = manifestById.get(decor.assetId);
      expect(entry).toBeDefined();
      expect(entry?.collisionProfile).toBe('none');
    }
  });
});
