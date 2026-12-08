import { describe, expect, it } from 'vitest';
import {
  ART_PALETTE,
  CAMERA_DEFAULTS,
  MASTER_REFERENCE_PATH,
  SCALE_STANDARDS,
  SEMANTIC_LOCKED_COLORS,
  STYLE_VERSION,
} from '@/game/contracts';
import orbitTheme from '@/content/themes/orbit.theme.json';
import manifest from '../../public/assets/manifest.json';

describe('Art style contracts & asset manifest alignment', () => {
  it('matches ART_STYLE_GUIDE v1.0 palette and semantic colors', () => {
    expect(STYLE_VERSION).toBe('1.0.0');
    expect(MASTER_REFERENCE_PATH).toBe('docs/references/hero.png');
    expect(ART_PALETTE.background).toBe('#080D20');
    expect(ART_PALETTE.track).toBe('#25334D');
    expect(ART_PALETTE.edge).toBe('#39DFFF');
    expect(ART_PALETTE.accent).toBe('#9165FF');
    expect(SEMANTIC_LOCKED_COLORS).toEqual({
      reward: '#FFD35A',
      danger: '#FF456C',
      safe: '#45E6A0',
    });
  });

  it('explicitly converts 60 degree camera FOV to radians and aligns scale standards', () => {
    expect(CAMERA_DEFAULTS.fovDegrees).toBe(60);
    expect(CAMERA_DEFAULTS.fovRadians).toBeCloseTo(Math.PI / 3, 6);
    expect(SCALE_STANDARDS.trackWidth).toBe(4);
    expect(SCALE_STANDARDS.moduleLength).toBe(4);
    expect(SCALE_STANDARDS.gridStep).toBe(0.5);
  });

  it('keeps orbit theme locked semantics synchronized with art guide', () => {
    expect(orbitTheme.styleVersion).toBe(STYLE_VERSION);
    expect(orbitTheme.lockedSemantics).toEqual(SEMANTIC_LOCKED_COLORS);
  });

  it('contains unique core procedural placeholder assets matching styleVersion', () => {
    expect(manifest.styleVersion).toBe(STYLE_VERSION);
    expect(manifest.masterReference).toBe(MASTER_REFERENCE_PATH);
    expect(manifest.assets.length).toBeGreaterThanOrEqual(6);

    const ids = manifest.assets.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const asset of manifest.assets) {
      expect(asset.styleVersion).toBe(STYLE_VERSION);
      expect(asset.uri.startsWith('procedural://')).toBe(true);
      expect(asset.status).toBe('draft');
    }
  });
});
