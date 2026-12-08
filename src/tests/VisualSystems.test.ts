import { describe, expect, it, vi } from 'vitest';
import {
  BALL_SKIN_PRESETS,
  DEFAULT_BALL_SKIN_ID,
  QUALITY_PROFILES,
  resolveBallSkinPreset,
  type AssetLoadSummary,
  type BallTelemetry,
  type QualityPreset,
  type Vec3,
  type WorldAdapter,
} from '@/game/contracts';
import { GameSessionImpl } from '@/game/core';

class VisualSpyWorldAdapter implements WorldAdapter {
  public readonly qualityCalls: QualityPreset[] = [];
  public readonly reducedMotionCalls: boolean[] = [];
  public readonly skinCalls: string[] = [];
  public readonly landCalls: Array<{ position: Vec3; impact: number }> = [];
  public readonly comboCalls: Array<{ count: number; multiplier: number }> = [];
  public readonly goalCelebrationCalls: Vec3[] = [];

  private telemetry: BallTelemetry = {
    position: [0, 1.5, 0],
    linearVelocity: [0, 0, 0],
    grounded: true,
  };
  private frameCallback: ((rawDeltaMs: number) => void) | null = null;
  private summary: AssetLoadSummary = {
    loadedIds: ['ball-core', 'track-straight-4m', 'coin-star', 'portal-goal'],
    fallbackIds: [],
    missingCount: 0,
  };

  public setTelemetry(next: Partial<BallTelemetry>): void {
    this.telemetry = { ...this.telemetry, ...next };
  }

  public advanceFrame(rawDeltaMs: number): void {
    this.frameCallback?.(rawDeltaMs);
  }

  public async init(): Promise<void> {}
  public async loadLevel(_levelId: string): Promise<void> {}
  public async loadLevelConfig(): Promise<void> {}
  public resetEntities(): void {}
  public stepPhysics(_fixedStepSec: number): void {}
  public renderFrame(): void {}
  public startLoop(onFrame: (rawDeltaMs: number) => void): void {
    this.frameCallback = onFrame;
  }
  public stopLoop(): void {
    this.frameCallback = null;
  }
  public resize(): void {}
  public getBallTelemetry(): BallTelemetry {
    return this.telemetry;
  }
  public setQualityPreset(preset: QualityPreset): void {
    this.qualityCalls.push(preset);
  }
  public setReducedMotion(reduced: boolean): void {
    this.reducedMotionCalls.push(reduced);
  }
  public setBallSkin(skinId: string): void {
    this.skinCalls.push(skinId);
  }
  public triggerLandEffect(position: Vec3, impact: number): void {
    this.landCalls.push({ position, impact });
  }
  public triggerComboVisual(count: number, multiplier: number): void {
    this.comboCalls.push({ count, multiplier });
  }
  public triggerGoalCelebration(position: Vec3): void {
    this.goalCelebrationCalls.push(position);
  }
  public getAssetLoadSummary(): AssetLoadSummary {
    return this.summary;
  }
  public dispose(): void {
    this.frameCallback = null;
  }
}

describe('P5 Visual Contracts, Quality Profiles & Event-Driven VFX Wiring', () => {
  it('defines monotonically scaled quality profiles and disables heavy effects on low preset', () => {
    const low = QUALITY_PROFILES.low;
    const med = QUALITY_PROFILES.medium;
    const high = QUALITY_PROFILES.high;

    expect(low.glowEnabled).toBe(false);
    expect(low.trailEnabled).toBe(false);
    expect(med.glowEnabled).toBe(true);
    expect(high.glowEnabled).toBe(true);

    expect(low.maxDpr).toBeLessThan(med.maxDpr);
    expect(med.maxDpr).toBeLessThan(high.maxDpr);
    expect(low.particleBudget).toBeLessThan(med.particleBudget);
    expect(med.particleBudget).toBeLessThan(high.particleBudget);
    expect(low.trailLength).toBeLessThan(med.trailLength);
    expect(med.trailLength).toBeLessThan(high.trailLength);
  });

  it('resolves all 6 official ball skin presets and safely falls back for unknown IDs', () => {
    expect(BALL_SKIN_PRESETS).toHaveLength(6);
    for (const skin of BALL_SKIN_PRESETS) {
      expect(resolveBallSkinPreset(skin.id)).toEqual(skin);
    }
    expect(resolveBallSkinPreset('non-existent-skin').id).toBe(DEFAULT_BALL_SKIN_ID);
  });

  it('forwards visual settings, landing/combo/goal visual triggers, and asset diagnostics through GameSession', async () => {
    const world = new VisualSpyWorldAdapter();
    const miniLevel = {
      schemaVersion: 1,
      id: 'visual-test-level',
      name: '视觉验证轨道',
      theme: 'orbit',
      spawn: [0, 1.5, 0],
      gravity: [0, -9.81, 0],
      fallY: -12,
      parSeconds: 30,
      comboWindowMs: 2000,
      platforms: [{ id: 'p1', type: 'box', position: [0, -0.25, 4], size: [5, 0.5, 16] }],
      coins: [
        { id: 'vc1', position: [0, 1.5, 2], value: 100 },
        { id: 'vc2', position: [0, 1.5, 4], value: 100 },
        { id: 'vc3', position: [0, 1.5, 6], value: 100 },
      ],
      obstacles: [],
      checkpoints: [],
      decorations: [],
      goal: { position: [0, 1.5, 10], radius: 1.5 },
    };

    const session = new GameSessionImpl({
      world,
      initialLevels: [miniLevel],
    });

    // 初始化前先设置视觉偏好，确认 init 后会被自动同步到底层世界
    session.setQualityPreset('medium');
    session.setReducedMotion(true);
    session.setBallSkin('nebula-violet');

    await session.load('visual-test-level');
    session.start();

    expect(world.qualityCalls.at(-1)).toBe('medium');
    expect(world.reducedMotionCalls.at(-1)).toBe(true);
    expect(world.skinCalls.at(-1)).toBe('nebula-violet');

    const diag = session.getDiagnostics();
    expect(diag.qualityPreset).toBe('medium');
    expect(diag.reducedMotion).toBe(true);
    expect(diag.skinId).toBe('nebula-violet');
    expect(diag.assets.missingCount).toBe(0);
    expect(diag.assets.loadedIds).toContain('ball-core');

    // 模拟空中下落着陆 -> 应触发 triggerLandEffect
    world.setTelemetry({ position: [0, 2.2, 0], linearVelocity: [0, -4.5, 0], grounded: false });
    world.advanceFrame(17);
    world.setTelemetry({ position: [0, 0.45, 0], linearVelocity: [0, 0, 0], grounded: true });
    world.advanceFrame(17);
    expect(world.landCalls.length).toBeGreaterThanOrEqual(1);
    expect(world.landCalls[0]!.impact).toBeGreaterThanOrEqual(4);

    // 连续吃下 3 枚金币 -> 触发 combo:changed -> 触发 triggerComboVisual
    world.setTelemetry({ position: [0, 1.5, 2], linearVelocity: [0, 0, 5], grounded: true });
    world.advanceFrame(17);
    world.setTelemetry({ position: [0, 1.5, 4], linearVelocity: [0, 0, 5], grounded: true });
    world.advanceFrame(17);
    world.setTelemetry({ position: [0, 1.5, 6], linearVelocity: [0, 0, 5], grounded: true });
    world.advanceFrame(17);

    expect(world.comboCalls.some((item) => item.count === 3 && item.multiplier === 1.2)).toBe(true);

    // 进入终点传送门 -> 触发 triggerGoalCelebration
    const onComplete = vi.fn();
    session.events.on('level:completed', onComplete);
    world.setTelemetry({ position: [0, 1.5, 10], linearVelocity: [0, 0, 5], grounded: true });
    world.advanceFrame(17);

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(world.goalCelebrationCalls).toHaveLength(1);

    session.dispose();
    expect(session.getDiagnostics().eventListenerCount).toBe(0);
  });
});
