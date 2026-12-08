import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BallTelemetry, LevelConfig, Vec3, WorldAdapter } from '@/game/contracts';
import { GameSessionImpl } from '@/game/core';
import { FailureOverlay } from '@/app/components/FailureOverlay';
import { PauseOverlay } from '@/app/components/PauseOverlay';
import { SettlementOverlay } from '@/app/components/SettlementOverlay';

const FAILURE_PROMPT_LEVEL = {
  schemaVersion: 1,
  id: 'failure-prompt-fixture',
  name: '失败重试测试关',
  theme: 'orbit',
  spawn: [0, 1.5, 0],
  gravity: [0, -9.81, 0],
  fallY: -12,
  parSeconds: 45,
  platforms: [{ id: 'p1', position: [0, -0.25, 6], size: [5, 0.5, 16] }],
  coins: [
    { id: 'c1', position: [0, 0.75, 3], value: 100 },
    { id: 'c2', position: [0, 0.75, 5], value: 100 },
    { id: 'c3', position: [0, 0.75, 7], value: 100 },
  ],
  obstacles: [],
  checkpoints: [{ id: 'cp1', position: [0, 0.5, 8], radius: 1.5, respawnOffset: [0, 1, 0] }],
  goal: { position: [0, 1, 13], radius: 1.4 },
};

class PromptFailureMockWorld implements WorldAdapter {
  public pos: Vec3 = [0, 1.5, 0];
  private frameCb: ((dt: number) => void) | null = null;

  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}
  public async loadLevelConfig(level: LevelConfig): Promise<void> {
    this.pos = [...level.spawn];
  }
  public resetEntities(): void {
    this.pos = [0, 1.5, 0];
  }
  public teleportBall(position: Vec3): void {
    this.pos = [...position];
  }
  public stepPhysics(): void {}
  public renderFrame(): void {}
  public startLoop(onFrame: (rawDeltaMs: number) => void): void {
    this.frameCb = onFrame;
  }
  public stopLoop(): void {
    this.frameCb = null;
  }
  public tick(ms: number): void {
    this.frameCb?.(ms);
  }
  public resize(): void {}
  public getBallTelemetry(): BallTelemetry {
    return { position: [...this.pos], linearVelocity: [0, 0, 0], grounded: true };
  }
  public dispose(): void {
    this.stopLoop();
  }
}

describe('P4 Overlays & Infinite Retry Failure Settlement', () => {
  it('renders PauseOverlay, SettlementOverlay (3-star & new record), and FailureOverlay accurately', () => {
    const onResume = vi.fn();
    const onRestart = vi.fn();
    const onExit = vi.fn();
    const onContinue = vi.fn();

    const { unmount: unmountPause } = render(
      <PauseOverlay
        elapsedMs={12_300}
        levelProgress={{
          levelId: 'orbit-01',
          levelName: '星际起点',
          collectedCoins: 4,
          totalCoins: 13,
          activeCheckpointId: null,
          deaths: 0,
          rawScore: 400,
          completed: false,
          spawnPosition: [0, 1.5, 0],
        }}
        scoreHud={{
          score: 440,
          lastGain: 120,
          combo: {
            count: 4,
            multiplier: 1.2,
            tier: 1,
            maxCount: 4,
            windowMs: 2000,
            remainingMs: 1400,
            remainingRatio: 0.7,
          },
          settlement: null,
          failureSummary: null,
        }}
        reducedMotion
        onResume={onResume}
        onRestart={onRestart}
        onExit={onExit}
      />,
    );

    expect(screen.getByTestId('pause-overlay')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '恢复挑战' }));
    expect(onResume).toHaveBeenCalledTimes(1);
    unmountPause();

    const { unmount: unmountSettle } = render(
      <SettlementOverlay
        settlement={{
          levelId: 'orbit-01',
          levelName: '星际起点',
          score: 1680,
          timeMs: 32_500,
          parSeconds: 60,
          collectedCoins: 11,
          totalCoins: 13,
          collectionRate: 11 / 13,
          deaths: 0,
          maxCombo: 7,
          stars: 3,
          starBreakdown: [
            { id: 'completed', earned: true, label: '抵达终点', detail: '成功穿越轨道传送门' },
            { id: 'collection', earned: true, label: '金币收集 ≥ 80%', detail: '11 / 13 (85%)' },
            { id: 'mastery', earned: true, label: '零死亡且 ≤ 60s', detail: '死亡 0 次 · 用时 32.5s' },
          ],
          isNewRecord: true,
          previousRecord: 1200,
        }}
        reducedMotion
        onRestart={onRestart}
      />,
    );

    expect(screen.getByTestId('new-record-badge')).toBeInTheDocument();
    expect(screen.getByTestId('settlement-star-completed')).toHaveAttribute('data-earned', 'true');
    expect(screen.getByTestId('settlement-star-collection')).toHaveAttribute('data-earned', 'true');
    expect(screen.getByTestId('settlement-star-mastery')).toHaveAttribute('data-earned', 'true');
    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }));
    expect(onRestart).toHaveBeenCalledTimes(1);
    unmountSettle();

    render(
      <FailureOverlay
        summary={{
          reason: 'fall',
          progress: 0.62,
          score: 320,
          collectedCoins: 3,
          totalCoins: 13,
          deaths: 2,
          canContinueFromCheckpoint: true,
          activeCheckpointId: 'cp1',
        }}
        reducedMotion
        onContinue={onContinue}
        onRestart={onRestart}
      />,
    );

    expect(screen.getByTestId('failure-progress')).toHaveTextContent('62%');
    fireEvent.click(screen.getByRole('button', { name: '从检查点继续' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('supports prompt respawn mode with failure summary and unlimited zero-wait checkpoint continues', async () => {
    const world = new PromptFailureMockWorld();
    const session = new GameSessionImpl({
      world,
      initialLevels: [FAILURE_PROMPT_LEVEL],
    });
    session.setRespawnMode('prompt');

    await session.load('failure-prompt-fixture');
    session.start();

    // 连续收集 3 枚金币触发 1.2x -> 总分 320，激活检查点 cp1
    world.pos = [0, 0.75, 3];
    world.tick(17);
    world.pos = [0, 0.75, 5];
    world.tick(17);
    world.pos = [0, 0.75, 7];
    world.tick(17);
    world.pos = [0, 0.5, 8];
    world.tick(17);

    expect(session.getSnapshot().scoreHud.score).toBe(320);
    expect(session.getSnapshot().scoreHud.combo.count).toBe(3);

    // 触发两次失败并用无限重试从检查点恢复
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      world.pos = [0, -14, 9];
      world.tick(17);

      expect(session.getPhase()).toBe('failed');
      const snap = session.getSnapshot();
      expect(snap.errorMessage).toBeNull();
      expect(snap.scoreHud.failureSummary).toMatchObject({
        reason: 'fall',
        score: 320,
        collectedCoins: 3,
        deaths: attempt,
        canContinueFromCheckpoint: true,
      });
      expect(snap.scoreHud.combo.count).toBe(0);

      session.continueFromCheckpoint();
      expect(session.getPhase()).toBe('playing');
      expect(world.pos).toEqual([0, 1.5, 8]);
      expect(session.getSnapshot().scoreHud.score).toBe(320);
    }

    session.dispose();
  });
});
