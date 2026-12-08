import { describe, expect, it, vi } from 'vitest';
import orbit01Raw from '@/content/levels/orbit-01.json';
import type { BallTelemetry, LevelConfig, LevelEntityCounts, Vec3, WorldAdapter } from '@/game/contracts';
import { GameSessionImpl } from '@/game/core';
import { LevelManager } from '@/game/systems';

const SECOND_LEVEL_FIXTURE = {
  schemaVersion: 1,
  id: 'orbit-switch-fixture',
  name: '切关验证轨道',
  theme: 'orbit',
  spawn: [0, 1.5, 0],
  gravity: [0, -9.81, 0],
  fallY: -12,
  parSeconds: 30,
  platforms: [{ id: 'sp1', position: [0, -0.25, 6], size: [5, 0.5, 16] }],
  coins: [
    { id: 'sc1', position: [0, 0.75, 4], value: 100 },
    { id: 'sc2', position: [0, 0.75, 8], value: 150 },
  ],
  obstacles: [],
  checkpoints: [{ id: 'scp1', position: [0, 0.5, 7], radius: 1.5, respawnOffset: [0, 1.0, 0] }],
  goal: { position: [0, 0.9, 12], radius: 1.4 },
};

describe('LevelManager', () => {
  it('deduplicates coins, preserves collected coins across checkpoint death, and completes idempotently', () => {
    const manager = new LevelManager([SECOND_LEVEL_FIXTURE]);
    manager.activateLevel('orbit-switch-fixture');

    // 首次接触 sc1 -> 收集成功；重复接触同一坐标 -> 严格去重不重复得分
    const firstTouch = manager.evaluateStep([0, 0.75, 4], 0.45, 1000);
    expect(firstTouch.collectedCoins).toHaveLength(1);
    expect(firstTouch.collectedCoins[0]).toEqual({ id: 'sc1', value: 100, timeMs: 1000 });

    const secondTouch = manager.evaluateStep([0, 0.75, 4], 0.45, 1050);
    expect(secondTouch.collectedCoins).toHaveLength(0);

    // 触碰检查点 scp1 -> 激活并更新重生点；重复停留不重复发射
    const cpHit = manager.evaluateStep([0, 0.6, 7], 0.45, 2000);
    expect(cpHit.reachedCheckpoints).toEqual(['scp1']);
    expect(manager.getActiveRespawnPosition()).toEqual([0, 1.5, 7]);

    const cpAgain = manager.evaluateStep([0, 0.6, 7], 0.45, 2100);
    expect(cpAgain.reachedCheckpoints).toEqual([]);

    // 死亡一次：累加死亡，保留已收集金币与检查点重生坐标
    manager.recordFailure();
    const afterDeathSnap = manager.getProgressSnapshot()!;
    expect(afterDeathSnap.deaths).toBe(1);
    expect(afterDeathSnap.collectedCoins).toBe(1);
    expect(afterDeathSnap.rawScore).toBe(100);
    expect(afterDeathSnap.activeCheckpointId).toBe('scp1');
    expect(manager.getActiveRespawnPosition()).toEqual([0, 1.5, 7]);

    // 门前约 1.8m 处尚在传送门前方跑道上 -> 不应过早触发过关
    const tooEarly = manager.evaluateStep([0, 0.45, 10.2], 0.45, 4800);
    expect(tooEarly.completion).toBeNull();
    expect(manager.getProgressSnapshot()?.completed).toBe(false);

    // 真正滚入/跃入星门门洞平面 -> 触发通关且严格幂等
    const goalHit = manager.evaluateStep([0, 0.9, 12], 0.45, 5000);
    expect(goalHit.completion).toEqual({
      timeMs: 5000,
      coins: 1,
      deaths: 1,
      score: 100,
    });
    const goalAgain = manager.evaluateStep([0, 0.9, 12], 0.45, 5200);
    expect(goalAgain.completion).toBeNull();

    // 重开后彻底清空金币、检查点、死亡与通关状态
    manager.resetForRestart();
    const restartedSnap = manager.getProgressSnapshot()!;
    expect(restartedSnap.collectedCoins).toBe(0);
    expect(restartedSnap.deaths).toBe(0);
    expect(restartedSnap.rawScore).toBe(0);
    expect(restartedSnap.activeCheckpointId).toBeNull();
    expect(restartedSnap.completed).toBe(false);
    expect(manager.getActiveRespawnPosition()).toEqual([0, 1.5, 0]);
  });
});

class LevelTrackingMockWorld implements WorldAdapter {
  public loadedLevelIds: string[] = [];
  public disposedLevelBatches = 0;
  public collectedCoinMarks: string[] = [];
  public checkpointMarks: string[] = [];
  public updatedEntityTimes: number[] = [];

  private activeEntityIds = new Set<string>();
  private activeBodies = 0;
  private ballPos: Vec3 = [0, 1.5, 0];
  private frameCallback: ((deltaMs: number) => void) | null = null;

  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}

  public async loadLevelConfig(level: LevelConfig): Promise<void> {
    if (this.activeEntityIds.size > 0) {
      this.activeEntityIds.clear();
      this.activeBodies = 0;
      this.disposedLevelBatches += 1;
    }

    this.loadedLevelIds.push(level.id);
    this.ballPos = [...level.spawn];

    for (const p of level.platforms) {
      this.activeEntityIds.add(`${level.id}:platform:${p.id}`);
      this.activeBodies += 1;
    }
    for (const o of level.obstacles) {
      this.activeEntityIds.add(`${level.id}:obstacle:${o.id}`);
      this.activeBodies += 2;
    }
    for (const c of level.coins) {
      this.activeEntityIds.add(`${level.id}:coin:${c.id}`);
    }
    for (const cp of level.checkpoints) {
      this.activeEntityIds.add(`${level.id}:cp:${cp.id}`);
    }
    this.activeEntityIds.add(`${level.id}:goal`);
    this.activeBodies += 1; // ball
  }

  public getActiveEntityIds(): string[] {
    return Array.from(this.activeEntityIds);
  }

  public getLevelEntityCounts(): LevelEntityCounts {
    return {
      meshes: this.activeEntityIds.size,
      bodies: this.activeBodies,
    };
  }

  public updateLevelEntities(elapsedSec: number): void {
    this.updatedEntityTimes.push(elapsedSec);
  }

  public markCoinCollected(coinId: string): void {
    this.collectedCoinMarks.push(coinId);
  }

  public markCheckpointReached(checkpointId: string): void {
    this.checkpointMarks.push(checkpointId);
  }

  public setBallPositionForTest(pos: Vec3): void {
    this.ballPos = [...pos];
  }

  public teleportBall(pos: Vec3): void {
    this.ballPos = [...pos];
  }

  public resetEntities(): void {
    this.ballPos = [0, 1.5, 0];
  }

  public stepPhysics(): void {}
  public renderFrame(): void {}

  public startLoop(onFrame: (deltaMs: number) => void): void {
    this.frameCallback = onFrame;
  }

  public stopLoop(): void {
    this.frameCallback = null;
  }

  public tick(deltaMs: number): void {
    this.frameCallback?.(deltaMs);
  }

  public resize(): void {}

  public getBallTelemetry(): BallTelemetry {
    return {
      position: [...this.ballPos],
      linearVelocity: [0, 0, 0],
      grounded: true,
    };
  }

  public dispose(): void {
    this.activeEntityIds.clear();
    this.activeBodies = 0;
    this.stopLoop();
  }
}

describe('GameSession Level Switching & Completion Integration', () => {
  it('clears all old level entities on level switch, completes once, and rejects unknown levels', async () => {
    const world = new LevelTrackingMockWorld();
    const session = new GameSessionImpl({
      world,
      initialLevels: [orbit01Raw, SECOND_LEVEL_FIXTURE],
    });

    const coinHandler = vi.fn();
    const cpHandler = vi.fn();
    const completeHandler = vi.fn();
    session.events.on('coin:collected', coinHandler);
    session.events.on('checkpoint:reached', cpHandler);
    session.events.on('level:completed', completeHandler);

    // 1. 加载首关 orbit-01
    await session.load('orbit-01');
    session.start();
    const orbit01Entities = world.getActiveEntityIds();
    expect(orbit01Entities.every((id) => id.startsWith('orbit-01:'))).toBe(true);

    // 2. 切换至第二关，验证旧关卡实体 100% 释放无残留
    await session.load('orbit-switch-fixture');
    session.start();
    expect(world.disposedLevelBatches).toBe(1);
    const secondEntities = world.getActiveEntityIds();
    expect(secondEntities.some((id) => id.startsWith('orbit-01:'))).toBe(false);
    expect(secondEntities.every((id) => id.startsWith('orbit-switch-fixture:'))).toBe(true);

    // 3. 收集金币 -> 激活检查点 -> 跌落验证重生到检查点并保留金币 -> 通关仅触发一次
    world.setBallPositionForTest([0, 0.75, 4]);
    world.tick(17);
    world.tick(17); // 重复帧留在同一金币位置不得重复得分
    expect(coinHandler).toHaveBeenCalledTimes(1);
    expect(world.collectedCoinMarks).toEqual(['sc1']);

    world.setBallPositionForTest([0, 0.6, 7]);
    world.tick(17);
    expect(cpHandler).toHaveBeenCalledTimes(1);
    expect(world.checkpointMarks).toEqual(['scp1']);

    // 模拟跌落至 fallY 下方 -> 自动重生在检查点 [0, 1.5, 7]
    world.setBallPositionForTest([0, -13, 8]);
    world.tick(17);
    expect(world.getBallTelemetry().position).toEqual([0, 1.5, 7]);
    expect(session.getSnapshot().levelProgress?.collectedCoins).toBe(1);
    expect(session.getSnapshot().levelProgress?.deaths).toBe(1);

    // 到达终点 -> 进入 completed 且后续帧不再重复触发
    world.setBallPositionForTest([0, 0.9, 12]);
    world.tick(17);
    world.tick(17);
    expect(session.getPhase()).toBe('completed');
    expect(completeHandler).toHaveBeenCalledTimes(1);
    expect(completeHandler).toHaveBeenCalledWith(
      expect.objectContaining({ coins: 1, deaths: 1, score: 100 }),
    );

    // 4. 加载不存在的关卡应明确转入 failed 并暴露错误信息
    await session.load('non-existent-level');
    expect(session.getPhase()).toBe('failed');
    expect(session.getSnapshot().errorMessage).toContain('未知关卡 ID');

    session.dispose();
    expect(world.getLevelEntityCounts()).toEqual({ meshes: 0, bodies: 0 });
  });
});
