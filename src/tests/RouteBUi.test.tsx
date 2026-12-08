import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import {
  ACHIEVEMENT_DEFINITIONS,
  DEFAULT_AUDIO_SETTINGS,
  type BallTelemetry,
  type CheckpointSplitSnapshot,
  type LevelGhostRecord,
  type LevelSettlement,
  type ScoreHudSnapshot,
  type StarRoamSession,
  type WorldAdapter,
} from '@/game/contracts';
import { GameSessionImpl } from '@/game/core';
import { AchievementToast } from '@/app/components/AchievementToast';
import { AudioSettingsPanel } from '@/app/components/AudioSettingsPanel';
import { CompatibilityFallback } from '@/app/components/CompatibilityFallback';
import { FailureOverlay } from '@/app/components/FailureOverlay';
import { GameHud } from '@/app/components/GameHud';
import { GrowthModal } from '@/app/components/GrowthModal';
import { LevelSelectModal } from '@/app/components/LevelSelectModal';
import { PauseOverlay } from '@/app/components/PauseOverlay';
import { SaveNoticeBanner } from '@/app/components/SaveNoticeBanner';
import { SettlementOverlay } from '@/app/components/SettlementOverlay';
import { SplitDeltaToast } from '@/app/components/SplitDeltaToast';
import { TitleOverlay } from '@/app/components/TitleOverlay';
import { TouchControls } from '@/app/components/TouchControls';
import { GamePage } from '@/app/pages/GamePage';
import { createInitialLevelRecords } from '@/store/levelProgression';
import { useAppStore } from '@/store/useAppStore';

const SAMPLE_SCORE_HUD: ScoreHudSnapshot = {
  score: 1200,
  lastGain: 150,
  combo: {
    count: 5,
    multiplier: 1.5,
    tier: 2,
    maxCount: 5,
    windowMs: 2000,
    remainingMs: 1200,
    remainingRatio: 0.6,
  },
  settlement: null,
  failureSummary: null,
};

const SAMPLE_SETTLEMENT: LevelSettlement = {
  levelId: 'orbit-01',
  levelName: '星际起点',
  score: 1900,
  timeMs: 32_500,
  parSeconds: 60,
  collectedCoins: 12,
  totalCoins: 13,
  collectionRate: 12 / 13,
  deaths: 0,
  maxCombo: 6,
  stars: 3,
  starBreakdown: [
    { id: 'completed', earned: true, label: '抵达终点', detail: '成功穿越轨道传送门' },
    { id: 'collection', earned: true, label: '金币收集 ≥ 80%', detail: '12 / 13 (92%)' },
    { id: 'mastery', earned: true, label: '零死亡且 ≤ 60s', detail: '死亡 0 次 · 用时 32.5s' },
  ],
  isNewRecord: true,
  previousRecord: 1500,
};

const SAMPLE_GHOST: LevelGhostRecord = {
  timeMs: 28_500,
  sampleIntervalMs: 150,
  samples: [
    [0, 0.5, 0],
    [0, 0.5, 5],
    [0, 0.5, 10],
  ],
  checkpointSplits: {
    'cp1-midway': 14_000,
  },
};

class RouteBUiMockWorld implements WorldAdapter {
  public titleOrbitActive = false;
  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}
  public resetEntities(): void {}
  public stepPhysics(): void {}
  public renderFrame(): void {}
  public startLoop(): void {}
  public stopLoop(): void {}
  public resize(): void {}
  public setTitleOrbitMode(active: boolean): void {
    this.titleOrbitActive = active;
  }
  public getBallTelemetry(): BallTelemetry {
    return { position: [0, 0.45, 0], linearVelocity: [0, 0, 0], grounded: true };
  }
  public dispose(): void {}
}

describe('Route B UI: Full Bilingual i18n, TitleOverlay, SplitDeltaToast & Touch Layout', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.removeItem('starroam.save');
    }
    useAppStore.getState().reloadSaveFromStorage();
    useAppStore.getState().setLatestSplit(null);
    useAppStore.getState().dismissSaveNotice();
  });

  it('translates GameHud, AudioSettingsPanel, and Gamepad badge between zh-CN and en-US', () => {
    const onSelectTouchLayout = vi.fn();
    const onChangeTouchSensitivity = vi.fn();

    const { rerender } = render(
      <>
        <GameHud
          canvasMounted
          phase="playing"
          elapsedMs={10_500}
          levelProgress={{
            levelId: 'orbit-01',
            levelName: '星际起点',
            collectedCoins: 3,
            totalCoins: 13,
            activeCheckpointId: 'cp1-midway',
            deaths: 0,
            rawScore: 300,
            completed: false,
            spawnPosition: [0, 1.5, 0],
            progress: 0.4,
          }}
          scoreHud={SAMPLE_SCORE_HUD}
          scoreGainSeq={1}
          qualityPreset="medium"
          ballSkinId="classic-blue"
          reducedMotion
          muted={false}
          settingsOpen
          locale="zh-CN"
          gamepadConnected
          unlockedLevelCount={2}
          totalLevelCount={5}
          unlockedAchievementCount={3}
          totalAchievementCount={10}
          onOpenLevelSelect={vi.fn()}
          onOpenGrowth={vi.fn()}
          onCycleQuality={vi.fn()}
          onCycleBallSkin={vi.fn()}
          onToggleMute={vi.fn()}
          onToggleSettings={vi.fn()}
        />
        <AudioSettingsPanel
          open
          audioSettings={DEFAULT_AUDIO_SETTINGS}
          qualityPreset="medium"
          ballSkinId="classic-blue"
          unlockedSkinIds={['classic-blue', 'nebula-violet']}
          screenShakeEnabled
          hapticsEnabled
          hapticsSupported
          locale="zh-CN"
          touchLayout="right-jump"
          touchSensitivity={1.0}
          onUpdateAudio={vi.fn()}
          onSelectQuality={vi.fn()}
          onSelectBallSkin={vi.fn()}
          onSelectTouchLayout={onSelectTouchLayout}
          onChangeTouchSensitivity={onChangeTouchSensitivity}
          onToggleScreenShake={vi.fn()}
          onToggleHaptics={vi.fn()}
          onToggleLocale={vi.fn()}
          onClose={vi.fn()}
          onInteraction={vi.fn()}
        />
      </>,
    );

    expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    expect(screen.getByTestId('hud-level-name')).toHaveTextContent('星际起点');
    expect(screen.getByTestId('gamepad-connected-badge')).toHaveTextContent('🎮 手柄');
    expect(screen.getByTestId('cycle-skin-btn')).toHaveTextContent('经典蓝');
    expect(screen.getByTestId('cycle-quality-btn')).toHaveTextContent('画质：中');
    expect(screen.getByTestId('open-settings-btn')).toHaveTextContent('音画设置');
    expect(screen.getByTestId('touch-layout-left-btn')).toHaveTextContent('左手跳跃（镜像）');
    expect(screen.getByTestId('touch-sensitivity-value')).toHaveTextContent('1.00x');

    fireEvent.click(screen.getByTestId('touch-layout-left-btn'));
    expect(onSelectTouchLayout).toHaveBeenCalledWith('left-jump');
    fireEvent.change(screen.getByTestId('slider-touch-sensitivity'), { target: { value: '140' } });
    expect(onChangeTouchSensitivity).toHaveBeenCalledWith(1.4);

    // Switch locale to en-US -> entire HUD & Settings translate immediately
    rerender(
      <>
        <GameHud
          canvasMounted
          phase="playing"
          elapsedMs={10_500}
          levelProgress={{
            levelId: 'orbit-01',
            levelName: '星际起点',
            collectedCoins: 3,
            totalCoins: 13,
            activeCheckpointId: 'cp1-midway',
            deaths: 0,
            rawScore: 300,
            completed: false,
            spawnPosition: [0, 1.5, 0],
            progress: 0.4,
          }}
          scoreHud={SAMPLE_SCORE_HUD}
          scoreGainSeq={1}
          qualityPreset="medium"
          ballSkinId="classic-blue"
          reducedMotion
          muted={false}
          settingsOpen
          locale="en-US"
          gamepadConnected
          unlockedLevelCount={2}
          totalLevelCount={5}
          unlockedAchievementCount={3}
          totalAchievementCount={10}
          onOpenLevelSelect={vi.fn()}
          onOpenGrowth={vi.fn()}
          onCycleQuality={vi.fn()}
          onCycleBallSkin={vi.fn()}
          onToggleMute={vi.fn()}
          onToggleSettings={vi.fn()}
        />
        <AudioSettingsPanel
          open
          audioSettings={DEFAULT_AUDIO_SETTINGS}
          qualityPreset="medium"
          ballSkinId="classic-blue"
          unlockedSkinIds={['classic-blue', 'nebula-violet']}
          screenShakeEnabled
          hapticsEnabled
          hapticsSupported
          locale="en-US"
          touchLayout="left-jump"
          touchSensitivity={1.4}
          onUpdateAudio={vi.fn()}
          onSelectQuality={vi.fn()}
          onSelectBallSkin={vi.fn()}
          onSelectTouchLayout={onSelectTouchLayout}
          onChangeTouchSensitivity={onChangeTouchSensitivity}
          onToggleScreenShake={vi.fn()}
          onToggleHaptics={vi.fn()}
          onToggleLocale={vi.fn()}
          onClose={vi.fn()}
          onInteraction={vi.fn()}
        />
      </>,
    );

    expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('Playing');
    expect(screen.getByTestId('hud-level-name')).toHaveTextContent('Starlight Launch');
    expect(screen.getByTestId('gamepad-connected-badge')).toHaveTextContent('🎮 GAMEPAD');
    expect(screen.getByTestId('cycle-skin-btn')).toHaveTextContent('Classic Blue');
    expect(screen.getByTestId('cycle-quality-btn')).toHaveTextContent('Quality: Med');
    expect(screen.getByTestId('open-settings-btn')).toHaveTextContent('Settings');
    expect(screen.getByTestId('settings-locale-btn')).toHaveTextContent('Language: EN');
    expect(screen.getByTestId('touch-layout-left-btn')).toHaveTextContent('Left Jump (Mirror)');
    expect(screen.getByTestId('touch-sensitivity-value')).toHaveTextContent('1.40x');
  });

  it('translates LevelSelectModal, GrowthModal, Overlays, CompatibilityFallback, and Toasts to en-US', () => {
    const records = createInitialLevelRecords(BUILTIN_LEVEL_CATALOG);
    const onReturnToTitle = vi.fn();

    render(
      <>
        <LevelSelectModal
          open
          catalog={BUILTIN_LEVEL_CATALOG}
          records={records}
          currentLevelId="orbit-01"
          reducedMotion
          locale="en-US"
          onSelectLevel={vi.fn()}
          onClose={vi.fn()}
        />
        <GrowthModal
          open
          achievements={{ 'first-clear': { id: 'first-clear', unlockedAt: 1700000000000 } }}
          unlockedSkinIds={['classic-blue', 'nebula-violet']}
          selectedSkinId="classic-blue"
          stats={{
            totalCoinsCollected: 12,
            totalClears: 1,
            highestCombo: 5,
            portalsUsed: 1,
            zeroDeathClears: 1,
          }}
          totalStars={3}
          reducedMotion
          locale="en-US"
          onSelectSkin={vi.fn()}
          onClose={vi.fn()}
        />
        <PauseOverlay
          elapsedMs={15_000}
          levelProgress={null}
          scoreHud={SAMPLE_SCORE_HUD}
          reducedMotion
          locale="en-US"
          onResume={vi.fn()}
          onRestart={vi.fn()}
          onReturnToTitle={onReturnToTitle}
          onExit={vi.fn()}
        />
        <FailureOverlay
          summary={{
            reason: 'fall',
            progress: 0.5,
            score: 400,
            collectedCoins: 4,
            totalCoins: 13,
            deaths: 1,
            canContinueFromCheckpoint: true,
            activeCheckpointId: 'cp1',
          }}
          reducedMotion
          locale="en-US"
          onContinue={vi.fn()}
          onRestart={vi.fn()}
        />
        <SettlementOverlay
          settlement={SAMPLE_SETTLEMENT}
          reducedMotion
          locale="en-US"
          nextLevel={{ id: 'orbit-02', name: '悬空之路' }}
          onNextLevel={vi.fn()}
          onOpenLevelSelect={vi.fn()}
          onRestart={vi.fn()}
        />
        <CompatibilityFallback
          capabilities={{ webgl2: false, wasm: true }}
          locale="en-US"
          onRecheck={vi.fn()}
        />
        <SaveNoticeBanner notice="Test notice" tone="info" locale="en-US" onDismiss={vi.fn()} />
        <AchievementToast
          achievement={ACHIEVEMENT_DEFINITIONS[0]!}
          reducedMotion
          locale="en-US"
          onDismiss={vi.fn()}
        />
      </>,
    );

    expect(screen.getByTestId('level-unlocked-summary')).toHaveTextContent(
      `Unlocked 1 / ${BUILTIN_LEVEL_CATALOG.length}`,
    );
    expect(screen.getByTestId('level-card-orbit-01')).toHaveTextContent('Starlight Launch');
    expect(screen.getByTestId('level-card-orbit-05')).toHaveTextContent('Interstellar Warp');
    expect(screen.getByTestId('growth-achievement-summary')).toHaveTextContent('Unlocked 1 / 10');
    expect(screen.getByTestId('achievement-card-first-clear')).toHaveTextContent('First Orbit');
    expect(screen.getByTestId('pause-title-screen-btn')).toHaveTextContent('Title Screen');
    fireEvent.click(screen.getByTestId('pause-title-screen-btn'));
    expect(onReturnToTitle).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('level-failure-panel')).toHaveTextContent('Continue from Checkpoint');
    expect(screen.getByTestId('next-level-btn')).toHaveTextContent('Next: Skyway Drift');
    expect(screen.getByTestId('settlement-star-completed')).toHaveTextContent('Goal Reached');
    expect(screen.getByTestId('compat-webgl2-status')).toHaveTextContent('WebGL2: Unsupported');
    expect(screen.getByTestId('compat-recheck-btn')).toHaveTextContent('Re-check Environment');
    expect(screen.getByTestId('dismiss-save-notice-btn')).toHaveTextContent('Got it');
    expect(screen.getByTestId('achievement-toast')).toHaveTextContent('Achievement · First Orbit');
  });

  it('renders TitleOverlay progress badges, bilingual CTA, and callbacks', () => {
    const onLaunch = vi.fn();
    const onToggleLocale = vi.fn();

    const { rerender } = render(
      <TitleOverlay
        open
        locale="zh-CN"
        reducedMotion
        unlockedLevelCount={3}
        totalLevelCount={5}
        totalEarnedStars={7}
        maxStars={15}
        unlockedAchievementCount={4}
        totalAchievementCount={10}
        hasStartedProgress={false}
        onLaunch={onLaunch}
        onOpenLevelSelect={vi.fn()}
        onOpenGrowth={vi.fn()}
        onOpenSettings={vi.fn()}
        onToggleLocale={onToggleLocale}
      />,
    );

    expect(screen.getByTestId('title-stages-badge')).toHaveTextContent('航图 3/5');
    expect(screen.getByTestId('title-stars-badge')).toHaveTextContent('★ 7/15');
    expect(screen.getByTestId('title-achievements-badge')).toHaveTextContent('成就 4/10');
    expect(screen.getByTestId('title-launch-btn')).toHaveTextContent('立即启航');

    fireEvent.click(screen.getByTestId('title-launch-btn'));
    expect(onLaunch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('title-locale-btn'));
    expect(onToggleLocale).toHaveBeenCalledTimes(1);

    rerender(
      <TitleOverlay
        open
        locale="en-US"
        reducedMotion
        unlockedLevelCount={3}
        totalLevelCount={5}
        totalEarnedStars={7}
        maxStars={15}
        unlockedAchievementCount={4}
        totalAchievementCount={10}
        hasStartedProgress
        onLaunch={onLaunch}
        onOpenLevelSelect={vi.fn()}
        onOpenGrowth={vi.fn()}
        onOpenSettings={vi.fn()}
        onToggleLocale={onToggleLocale}
      />,
    );

    expect(screen.getByTestId('title-launch-btn')).toHaveTextContent('Continue Voyage');
    expect(screen.getByTestId('title-stages-badge')).toHaveTextContent('Stages 3/5');
  });

  it('renders SplitDeltaToast for ahead (emerald), behind (crimson), first-run (cyan), and auto-dismisses', () => {
    vi.useFakeTimers();

    const aheadSplit: CheckpointSplitSnapshot = {
      checkpointId: 'cp1-midway',
      elapsedMs: 12_360,
      pbElapsedMs: 13_000,
      deltaMs: -640,
      seq: 1,
    };

    const { rerender } = render(
      <SplitDeltaToast split={aheadSplit} locale="en-US" reducedMotion autoHideMs={2400} />,
    );

    const aheadToast = screen.getByTestId('split-delta-toast');
    expect(aheadToast).toHaveAttribute('data-split-tone', 'ahead');
    expect(screen.getByTestId('split-delta-value')).toHaveTextContent('-0.64s');

    rerender(
      <SplitDeltaToast
        split={{
          checkpointId: 'cp1-midway',
          elapsedMs: 13_380,
          pbElapsedMs: 13_000,
          deltaMs: 380,
          seq: 2,
        }}
        locale="zh-CN"
        reducedMotion
        autoHideMs={2400}
      />,
    );

    expect(screen.getByTestId('split-delta-toast')).toHaveAttribute('data-split-tone', 'behind');
    expect(screen.getByTestId('split-delta-value')).toHaveTextContent('+0.38s');

    rerender(
      <SplitDeltaToast
        split={{
          checkpointId: 'cp1-midway',
          elapsedMs: 13_000,
          pbElapsedMs: null,
          deltaMs: null,
          seq: 3,
        }}
        locale="zh-CN"
        reducedMotion
        autoHideMs={2400}
      />,
    );

    expect(screen.getByTestId('split-delta-toast')).toHaveAttribute('data-split-tone', 'first');
    expect(screen.getByTestId('split-delta-value')).toHaveTextContent('首次分段');

    act(() => {
      vi.advanceTimersByTime(2400);
    });
    expect(screen.queryByTestId('split-delta-toast')).toBeNull();
  });

  it('mirrors TouchControls class and data-touch-layout between right-jump and left-jump', () => {
    const { rerender } = render(
      <TouchControls
        visible
        disabled={false}
        layout="right-jump"
        locale="zh-CN"
        onMove={vi.fn()}
        onJumpChange={vi.fn()}
      />,
    );

    const controls = screen.getByTestId('touch-controls');
    expect(controls).toHaveAttribute('data-touch-layout', 'right-jump');
    expect(controls).not.toHaveClass('sr-touch-layer-left-jump');

    rerender(
      <TouchControls
        visible
        disabled={false}
        layout="left-jump"
        locale="en-US"
        onMove={vi.fn()}
        onJumpChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId('touch-controls')).toHaveAttribute('data-touch-layout', 'left-jump');
    expect(screen.getByTestId('touch-controls')).toHaveClass('sr-touch-layer-left-jump');
    expect(screen.getByTestId('touch-joystick')).toHaveAttribute(
      'aria-label',
      'Directional joystick',
    );
  });

  it('drives Title Screen launch flow in GamePage: holds ready + orbit mode, unlocks audio on Launch, wires PB ghost & split toast, and returns via Pause', async () => {
    const world = new RouteBUiMockWorld();
    const baseSession = new GameSessionImpl({ world });
    const unlockAudioSpy = vi.fn();
    const setTitleOrbitModeSpy = vi.fn((active: boolean) => {
      world.setTitleOrbitMode(active);
    });
    const setGhostPlaybackSpy = vi.fn();
    const setTouchSensitivitySpy = vi.fn();
    const startSpy = vi.spyOn(baseSession, 'start');

    const instrumentedSession: StarRoamSession = Object.assign(baseSession, {
      unlockAudio: unlockAudioSpy,
      setTitleOrbitMode: setTitleOrbitModeSpy,
      setGhostPlayback: setGhostPlaybackSpy,
      setTouchSensitivity: setTouchSensitivitySpy,
      getLastCompletedGhost: () => SAMPLE_GHOST,
    });

    const { unmount } = render(
      <GamePage sessionFactory={() => instrumentedSession} showTitleScreen />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('title-overlay')).toBeInTheDocument();
    });
    expect(baseSession.getPhase()).toBe('ready');
    expect(setTitleOrbitModeSpy).toHaveBeenCalledWith(true);
    expect(startSpy).not.toHaveBeenCalled();

    // Toggle language right on Title Screen -> translates immediately
    fireEvent.click(screen.getByTestId('title-locale-btn'));
    expect(screen.getByTestId('title-launch-btn')).toHaveTextContent('Launch Voyage');

    // Click Launch CTA -> unlocks audio, turns off title orbit, starts session
    fireEvent.click(screen.getByTestId('title-launch-btn'));
    expect(unlockAudioSpy).toHaveBeenCalledTimes(1);
    expect(setTitleOrbitModeSpy).toHaveBeenLastCalledWith(false);
    expect(startSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.queryByTestId('title-overlay')).not.toBeInTheDocument();
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('Playing');
    });

    // Emit checkpoint:split -> SplitDeltaToast renders with English ahead label
    act(() => {
      baseSession.events.emit('checkpoint:split', {
        checkpointId: 'cp1-midway',
        elapsedMs: 11_500,
        pbElapsedMs: 12_140,
        deltaMs: -640,
        seq: 7,
      });
    });
    expect(screen.getByTestId('split-delta-toast')).toHaveAttribute('data-split-tone', 'ahead');
    expect(screen.getByTestId('split-delta-value')).toHaveTextContent('-0.64s');

    // Pause -> click Title Screen button -> re-opens TitleOverlay & re-enables orbit mode
    fireEvent.keyDown(window, { code: 'Escape' });
    await waitFor(() => {
      expect(screen.getByTestId('pause-overlay')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('pause-title-screen-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('title-overlay')).toBeInTheDocument();
    });
    expect(setTitleOrbitModeSpy).toHaveBeenLastCalledWith(true);

    // Clicking Launch again resumes from paused cleanly
    fireEvent.click(screen.getByTestId('title-launch-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('title-overlay')).not.toBeInTheDocument();
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('Playing');
    });

    // Emit level:completed -> saves PB ghost into store
    act(() => {
      baseSession.events.emit('level:completed', {
        timeMs: 28_500,
        coins: 12,
        deaths: 0,
        score: 1850,
      });
    });
    expect(useAppStore.getState().ghosts['orbit-01']?.timeMs).toBe(28_500);

    unmount();
  });
});
