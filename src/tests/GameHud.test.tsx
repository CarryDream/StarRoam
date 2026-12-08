import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  BallTelemetry,
  GameSessionSnapshot,
  LevelProgressSnapshot,
  ScoreHudSnapshot,
  WorldAdapter,
} from '@/game/contracts';
import { GameSessionImpl } from '@/game/core';
import { GameHud } from '@/app/components/GameHud';
import { GamePage } from '@/app/pages/GamePage';
import { useAppStore } from '@/store/useAppStore';

const BASE_SCORE_HUD: ScoreHudSnapshot = {
  score: 200,
  lastGain: 0,
  combo: {
    count: 0,
    multiplier: 1,
    tier: 0,
    maxCount: 0,
    windowMs: 2000,
    remainingMs: 0,
    remainingRatio: 0,
  },
  settlement: null,
  failureSummary: null,
};

class HudUxMockWorld implements WorldAdapter {
  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}
  public resetEntities(): void {}
  public stepPhysics(): void {}
  public renderFrame(): void {}
  public startLoop(): void {}
  public stopLoop(): void {}
  public resize(): void {}
  public getBallTelemetry(): BallTelemetry {
    return { position: [0, 0.45, 0], linearVelocity: [0, 0, 0], grounded: true };
  }
  public dispose(): void {}
}

describe('GameHud & HUD UX polish', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders individual checkpoint ticks using checkpointTicks and falls back to checkpointProgresses', () => {
    const multiCheckpointProgress: LevelProgressSnapshot = {
      levelId: 'orbit-05',
      levelName: '星际穿越',
      collectedCoins: 4,
      totalCoins: 18,
      activeCheckpointId: 'o5-cp1-nexus',
      deaths: 0,
      rawScore: 400,
      completed: false,
      spawnPosition: [0, 1.5, 0],
      progress: 0.55,
      checkpointProgresses: [0.46, 0.77],
      checkpointTicks: [
        { id: 'o5-cp1-nexus', progress: 0.46, reached: true },
        { id: 'o5-cp2-final-gate', progress: 0.77, reached: false },
      ],
    };

    const { rerender } = render(
      <GameHud
        canvasMounted
        phase="playing"
        elapsedMs={14_200}
        levelProgress={multiCheckpointProgress}
        scoreHud={BASE_SCORE_HUD}
        scoreGainSeq={0}
        qualityPreset="medium"
        ballSkinId="classic-blue"
        reducedMotion
        muted={false}
        settingsOpen={false}
        onCycleQuality={vi.fn()}
        onCycleBallSkin={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleSettings={vi.fn()}
      />,
    );

    expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');

    const cp1 = screen.getByTestId('course-cp-tick-o5-cp1-nexus');
    const cp2 = screen.getByTestId('course-cp-tick-o5-cp2-final-gate');
    expect(cp1).toHaveAttribute('data-reached', 'true');
    expect(cp1).toHaveClass('sr-course-cp-active');
    expect(cp2).toHaveAttribute('data-reached', 'false');
    expect(cp2).not.toHaveClass('sr-course-cp-active');

    // 当 checkpointTicks 未提供时优雅回退至 checkpointProgresses，并在销毁态展示“已退出”
    rerender(
      <GameHud
        canvasMounted={false}
        phase="disposed"
        elapsedMs={14_200}
        levelProgress={{
          ...multiCheckpointProgress,
          checkpointTicks: undefined,
          activeCheckpointId: null,
        }}
        scoreHud={BASE_SCORE_HUD}
        scoreGainSeq={0}
        qualityPreset="medium"
        ballSkinId="classic-blue"
        reducedMotion
        muted={false}
        settingsOpen={false}
        onCycleQuality={vi.fn()}
        onCycleBallSkin={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleSettings={vi.fn()}
      />,
    );

    expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('已退出');
    const fallbackTick0 = screen.getByTestId('course-cp-tick-cp-0');
    const fallbackTick1 = screen.getByTestId('course-cp-tick-cp-1');
    expect(fallbackTick0).toHaveAttribute('data-reached', 'false');
    expect(fallbackTick1).toHaveAttribute('data-reached', 'false');
  });

  it('updates store immediately when checkpointTicks reached state changes in applySessionSnapshot', () => {
    const baseSnapshot: GameSessionSnapshot = {
      phase: 'playing',
      levelId: 'orbit-05',
      elapsedMs: 12_000,
      errorMessage: null,
      levelProgress: {
        levelId: 'orbit-05',
        levelName: '星际穿越',
        collectedCoins: 4,
        totalCoins: 18,
        activeCheckpointId: 'o5-cp1-nexus',
        deaths: 0,
        rawScore: 400,
        completed: false,
        spawnPosition: [0, 1.5, 0],
        progress: 0.5,
        checkpointProgresses: [0.46, 0.77],
        checkpointTicks: [
          { id: 'o5-cp1-nexus', progress: 0.46, reached: true },
          { id: 'o5-cp2-final-gate', progress: 0.77, reached: false },
        ],
      },
      scoreHud: BASE_SCORE_HUD,
      robotMessage: null,
    };

    useAppStore.getState().applySessionSnapshot(baseSnapshot);
    expect(useAppStore.getState().levelProgress?.checkpointTicks?.[1]?.reached).toBe(false);

    // 仅 checkpointTicks[1].reached 变更，其余字段完全相同，也应立即刷新 store
    const updatedSnapshot: GameSessionSnapshot = {
      ...baseSnapshot,
      levelProgress: {
        ...baseSnapshot.levelProgress!,
        checkpointTicks: [
          { id: 'o5-cp1-nexus', progress: 0.46, reached: true },
          { id: 'o5-cp2-final-gate', progress: 0.77, reached: true },
        ],
      },
    };
    useAppStore.getState().applySessionSnapshot(updatedSnapshot);
    expect(useAppStore.getState().levelProgress?.checkpointTicks?.[1]?.reached).toBe(true);
  });

  it('supports KeyR quick restart across playing/paused, ignores modals/modifiers/editable inputs, and toggles dock telemetry', async () => {
    const session = new GameSessionImpl({ world: new HudUxMockWorld() });
    const restartSpy = vi.spyOn(session, 'restart');

    const { unmount } = render(<GamePage sessionFactory={() => session} />);

    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    });

    // 重开按钮展示“重新开始”并保留向后兼容可访问名称
    const restartBtn = screen.getByTestId('restart-level-btn');
    expect(restartBtn).toHaveTextContent('重新开始');
    expect(restartBtn).toHaveAttribute('aria-label', expect.stringContaining('重新下落'));

    // 遥测默认折叠但保留于 DOM，可按需展开，且设置面板底部也有遥测摘要
    const telemetryReadout = screen.getByTestId('dock-telemetry-readout');
    expect(telemetryReadout).toHaveAttribute('data-expanded', 'false');
    expect(screen.getByTestId('landing-counter')).toHaveTextContent('着陆 0');

    fireEvent.click(screen.getByTestId('toggle-telemetry-btn'));
    expect(telemetryReadout).toHaveAttribute('data-expanded', 'true');
    fireEvent.click(screen.getByTestId('toggle-telemetry-btn'));
    expect(telemetryReadout).toHaveAttribute('data-expanded', 'false');

    // 1. playing 状态下按 R 立即触发快速重开
    fireEvent.keyDown(window, { code: 'KeyR' });
    expect(restartSpy).toHaveBeenCalledTimes(1);

    // 2. 长按 repeat 或携带 Ctrl/Meta 修饰键不触发重开
    fireEvent.keyDown(window, { code: 'KeyR', repeat: true });
    fireEvent.keyDown(window, { code: 'KeyR', ctrlKey: true });
    fireEvent.keyDown(window, { code: 'KeyR', metaKey: true });
    expect(restartSpy).toHaveBeenCalledTimes(1);

    // 3. 焦点在可编辑输入元素内时不触发重开
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { code: 'KeyR', bubbles: true });
    document.body.removeChild(input);
    expect(restartSpy).toHaveBeenCalledTimes(1);

    // 4. 打开选关弹窗或设置面板时不触发重开
    fireEvent.click(screen.getByTestId('open-level-select-btn'));
    fireEvent.keyDown(window, { code: 'KeyR' });
    expect(restartSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('close-level-select-btn'));

    fireEvent.click(screen.getByTestId('open-settings-btn'));
    expect(screen.getByTestId('settings-telemetry-footer')).toBeInTheDocument();
    fireEvent.keyDown(window, { code: 'KeyR' });
    expect(restartSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('close-settings-btn'));

    // 5. paused 状态下按 R 同样支持快速重开
    fireEvent.keyDown(window, { code: 'Escape' });
    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('已暂停');
    });
    fireEvent.keyDown(window, { code: 'KeyR' });
    expect(restartSpy).toHaveBeenCalledTimes(2);

    // 6. completed 状态下按 R 同样支持速通一键重开
    vi.spyOn(session, 'getPhase').mockReturnValue('completed');
    fireEvent.keyDown(window, { code: 'KeyR' });
    expect(restartSpy).toHaveBeenCalledTimes(3);

    unmount();
  });

  it('shows first-launch controls hint on playing and dismisses on movement key or after 4s timeout', async () => {
    const session1 = new GameSessionImpl({ world: new HudUxMockWorld() });
    const { unmount: unmount1 } = render(<GamePage sessionFactory={() => session1} />);

    await waitFor(() => {
      expect(screen.getByTestId('controls-hint-pill')).toHaveAttribute('data-visible', 'true');
    });
    expect(screen.getByTestId('controls-hint-pill')).toHaveTextContent(
      'WASD / 方向键移动 · 空格跳跃 · R 重开 · Esc 暂停',
    );

    // 玩家按下移动键后立即淡出
    fireEvent.keyDown(window, { code: 'KeyW' });
    expect(screen.getByTestId('controls-hint-pill')).toHaveAttribute('data-visible', 'false');
    unmount1();

    // 验证 4 秒无操作自动淡出
    vi.useFakeTimers();
    const session2 = new GameSessionImpl({ world: new HudUxMockWorld() });
    const { unmount: unmount2 } = render(<GamePage sessionFactory={() => session2} />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const hintPill = screen.getByTestId('controls-hint-pill');
    expect(hintPill).toHaveAttribute('data-visible', 'true');

    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByTestId('controls-hint-pill')).toHaveAttribute('data-visible', 'false');

    unmount2();
  });
});
