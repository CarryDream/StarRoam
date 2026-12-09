import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import {
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_CAMERA_PRESET,
  type AbilityHudSnapshot,
  type BallTelemetry,
  type CameraPresetId,
  type SaveWriteResult,
  type StorageAdapter,
  type WorldAdapter,
} from '@/game/contracts';
import { GameSessionImpl } from '@/game/core';
import { AudioSettingsPanel } from '@/app/components/AudioSettingsPanel';
import { LevelSelectModal } from '@/app/components/LevelSelectModal';
import { SpeedOverlay } from '@/app/components/SpeedOverlay';
import { TitleOverlay } from '@/app/components/TitleOverlay';
import { TouchControls } from '@/app/components/TouchControls';
import { GamePage } from '@/app/pages/GamePage';
import { createInitialLevelRecords, getUnlockedLevelCount } from '@/store/levelProgression';
import { useAppStore } from '@/store/useAppStore';

class MemoryStorageAdapter implements StorageAdapter {
  public readonly name = 'memory';
  private readonly store = new Map<string, string>();
  public getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  public setItem(key: string, value: string): SaveWriteResult {
    this.store.set(key, value);
    return { status: 'ok', notice: null };
  }
  public removeItem(key: string): void {
    this.store.delete(key);
  }
}

class Wave1MockWorld implements WorldAdapter {
  public cameraPreset: CameraPresetId = 'standard';
  public loadedLevelIds: string[] = [];
  public async init(): Promise<void> {}
  public async loadLevel(levelId: string): Promise<void> {
    this.loadedLevelIds.push(levelId);
  }
  public resetEntities(): void {}
  public stepPhysics(): void {}
  public renderFrame(): void {}
  public startLoop(): void {}
  public stopLoop(): void {}
  public resize(): void {}
  public setCameraPreset(preset: CameraPresetId): void {
    this.cameraPreset = preset;
  }
  public getBallTelemetry(): BallTelemetry {
    return { position: [0, 0.45, 0], linearVelocity: [0, 0, 0], grounded: true };
  }
  public dispose(): void {}
}

describe('Wave 1 UI: SpeedOverlay, Camera Presets, Touch Dash, Dock Declutter & Ch2 Free-Play', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.removeItem('starroam.save');
    }
    useAppStore.getState().reloadSaveFromStorage();
    useAppStore.getState().dismissSaveNotice();
  });

  it('renders SpeedOverlay radial speed lines above 10.2 m/s or boosted, strictly hides them under reducedMotion, and shows Dash/Magnet/Shield badges in zh-CN & en-US', () => {
    const lowSpeedIdle: AbilityHudSnapshot = {
      speedMps: 6.4,
      boostActive: false,
      dashCooldownRatio: 1,
      dashReady: true,
      magnetRemainingMs: 0,
      shieldActive: false,
      cameraPreset: 'standard',
    };

    const { rerender } = render(
      <SpeedOverlay
        visible
        abilityHud={lowSpeedIdle}
        reducedMotion={false}
        locale="zh-CN"
      />,
    );

    expect(screen.getByTestId('arcade-ability-hud')).toBeInTheDocument();
    expect(screen.queryByTestId('speed-lines-overlay')).toBeNull();
    expect(screen.getByTestId('speed-readout-badge')).toHaveTextContent('6.4');
    expect(screen.getByTestId('speed-readout-badge')).toHaveAttribute('data-boosted', 'false');
    expect(screen.getByTestId('dash-ability-badge')).toHaveAttribute('data-dash-ready', 'true');
    expect(screen.getByTestId('dash-ability-badge')).toHaveTextContent('冲刺就绪');
    expect(screen.queryByTestId('magnet-active-badge')).toBeNull();
    expect(screen.queryByTestId('shield-active-badge')).toBeNull();

    // High speed + recharging dash + active magnet & shield -> speed lines + badges visible
    const highSpeedBoosted: AbilityHudSnapshot = {
      speedMps: 14.2,
      boostActive: true,
      dashCooldownRatio: 0.45,
      dashReady: false,
      magnetRemainingMs: 4200,
      shieldActive: true,
      cameraPreset: 'racer',
    };

    rerender(
      <SpeedOverlay
        visible
        abilityHud={highSpeedBoosted}
        reducedMotion={false}
        locale="zh-CN"
      />,
    );

    expect(screen.getByTestId('speed-lines-overlay')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('speed-readout-badge')).toHaveTextContent('14.2');
    expect(screen.getByTestId('speed-readout-badge')).toHaveAttribute('data-boosted', 'true');
    expect(screen.getByTestId('dash-ability-badge')).toHaveAttribute('data-dash-ready', 'false');
    expect(screen.getByTestId('dash-ability-badge')).toHaveTextContent('充能中');
    expect(screen.getByTestId('magnet-active-badge')).toHaveTextContent('磁铁 4.2s');
    expect(screen.getByTestId('shield-active-badge')).toHaveTextContent('护盾就绪');

    // Switch to reducedMotion + en-US -> speed lines strictly hidden, badges translated cleanly
    rerender(
      <SpeedOverlay
        visible
        abilityHud={{
          ...highSpeedBoosted,
          dashReady: true,
          dashCooldownRatio: 1,
        }}
        reducedMotion
        locale="en-US"
      />,
    );

    expect(screen.queryByTestId('speed-lines-overlay')).toBeNull();
    expect(screen.getByTestId('dash-ability-badge')).toHaveTextContent('DASH READY');
    expect(screen.getByTestId('magnet-active-badge')).toHaveTextContent('Magnet 4.2s');
    expect(screen.getByTestId('shield-active-badge')).toHaveTextContent('Shield Ready');

    // Hidden when visible=false (title / modal overlay)
    rerender(
      <SpeedOverlay
        visible={false}
        abilityHud={highSpeedBoosted}
        reducedMotion={false}
        locale="en-US"
      />,
    );
    expect(screen.queryByTestId('speed-lines-overlay')).toBeNull();
    expect(screen.queryByTestId('arcade-ability-hud')).toBeNull();
  });

  it('cycles camera presets via KeyC, dock chip, and Settings segmented buttons, ignores modals/inputs/modifiers, and persists across reload', async () => {
    const memoryStorage = new MemoryStorageAdapter();
    useAppStore.getState().reloadSaveFromStorage(memoryStorage);
    expect(useAppStore.getState().cameraPreset).toBe(DEFAULT_CAMERA_PRESET);

    const world = new Wave1MockWorld();
    const session = new GameSessionImpl({ world });
    const setCameraPresetSpy = vi.spyOn(session, 'setCameraPreset');

    const { unmount } = render(<GamePage sessionFactory={() => session} />);

    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    });

    const dockCamBtn = screen.getByTestId('cycle-camera-btn');
    expect(dockCamBtn).toHaveTextContent('视角：标准');
    expect(setCameraPresetSpy).toHaveBeenCalledWith('standard');

    // KeyC cycles standard -> wide -> racer -> standard
    fireEvent.keyDown(window, { code: 'KeyC' });
    expect(useAppStore.getState().cameraPreset).toBe('wide');
    expect(dockCamBtn).toHaveTextContent('视角：广角');
    expect(setCameraPresetSpy).toHaveBeenLastCalledWith('wide');

    fireEvent.keyDown(window, { code: 'KeyC' });
    expect(useAppStore.getState().cameraPreset).toBe('racer');
    expect(dockCamBtn).toHaveTextContent('视角：竞速');
    expect(setCameraPresetSpy).toHaveBeenLastCalledWith('racer');

    // Repeat, modifier keys, and editable inputs must be ignored
    fireEvent.keyDown(window, { code: 'KeyC', repeat: true });
    fireEvent.keyDown(window, { code: 'KeyC', ctrlKey: true });
    fireEvent.keyDown(window, { code: 'KeyC', metaKey: true });
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { code: 'KeyC', bubbles: true });
    document.body.removeChild(input);
    expect(useAppStore.getState().cameraPreset).toBe('racer');

    fireEvent.keyDown(window, { code: 'KeyC' });
    expect(useAppStore.getState().cameraPreset).toBe('standard');
    expect(dockCamBtn).toHaveTextContent('视角：标准');

    // Click dock chip -> switches to wide
    fireEvent.click(dockCamBtn);
    expect(useAppStore.getState().cameraPreset).toBe('wide');

    // Open Settings -> segmented buttons select racer, and KeyC is ignored while settings open
    fireEvent.click(screen.getByTestId('open-settings-btn'));
    expect(screen.getByTestId('camera-preset-wide')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { code: 'KeyC' });
    expect(useAppStore.getState().cameraPreset).toBe('wide');

    fireEvent.click(screen.getByTestId('camera-preset-racer'));
    expect(useAppStore.getState().cameraPreset).toBe('racer');
    expect(screen.getByTestId('camera-preset-racer')).toHaveAttribute('aria-pressed', 'true');
    expect(setCameraPresetSpy).toHaveBeenLastCalledWith('racer');

    // Bilingual translation in Settings & Dock
    fireEvent.click(screen.getByTestId('settings-locale-btn'));
    expect(screen.getByTestId('camera-preset-standard')).toHaveTextContent('Standard');
    expect(screen.getByTestId('camera-preset-wide')).toHaveTextContent('Wide');
    expect(screen.getByTestId('camera-preset-racer')).toHaveTextContent('Racer');
    expect(dockCamBtn).toHaveTextContent('Cam: Racer');

    unmount();

    // Persistence across storage reload
    useAppStore.setState({ cameraPreset: 'standard' });
    useAppStore.getState().reloadSaveFromStorage(memoryStorage);
    expect(useAppStore.getState().cameraPreset).toBe('racer');

    // Reset restores default standard
    useAppStore.getState().resetSaveData();
    expect(useAppStore.getState().cameraPreset).toBe('standard');
  });

  it('supports standalone AudioSettingsPanel camera preset selection callback', () => {
    const onSelectCameraPreset = vi.fn();
    render(
      <AudioSettingsPanel
        open
        audioSettings={DEFAULT_AUDIO_SETTINGS}
        qualityPreset="medium"
        ballSkinId="classic-blue"
        cameraPreset="standard"
        screenShakeEnabled
        hapticsEnabled={false}
        hapticsSupported={false}
        locale="en-US"
        onUpdateAudio={vi.fn()}
        onSelectQuality={vi.fn()}
        onSelectBallSkin={vi.fn()}
        onSelectCameraPreset={onSelectCameraPreset}
        onToggleScreenShake={vi.fn()}
        onToggleHaptics={vi.fn()}
        onToggleLocale={vi.fn()}
        onClose={vi.fn()}
        onInteraction={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('camera-preset-wide'));
    expect(onSelectCameraPreset).toHaveBeenCalledWith('wide');
  });

  it('triggers TouchControls Dash button independently, resets on disable, and wires to session.setTouchDash in GamePage', async () => {
    const onDashChange = vi.fn();
    const { rerender, unmount } = render(
      <TouchControls
        visible
        disabled={false}
        dashReady
        dashCooldownRatio={1}
        onMove={vi.fn()}
        onJumpChange={vi.fn()}
        onDashChange={onDashChange}
      />,
    );

    const dashBtn = screen.getByTestId('touch-dash-btn');
    expect(dashBtn).toHaveAttribute('data-dash-ready', 'true');
    fireEvent.pointerDown(dashBtn, { pointerId: 11 });
    expect(onDashChange).toHaveBeenLastCalledWith(true);

    // Disabling touch forces dash release
    rerender(
      <TouchControls
        visible
        disabled
        dashReady={false}
        dashCooldownRatio={0.4}
        onMove={vi.fn()}
        onJumpChange={vi.fn()}
        onDashChange={onDashChange}
      />,
    );
    expect(onDashChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByTestId('touch-dash-btn')).toHaveAttribute('data-dash-ready', 'false');
    unmount();

    // Verify GamePage wires touch-dash-btn -> session.setTouchDash
    const world = new Wave1MockWorld();
    const session = new GameSessionImpl({ world });
    const setTouchDashSpy = vi.spyOn(session, 'setTouchDash');

    const { unmount: unmountPage } = render(<GamePage sessionFactory={() => session} />);
    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    });

    if (!screen.queryByTestId('touch-dash-btn')) {
      fireEvent.click(screen.getByTestId('toggle-touch-btn'));
    }
    const pageDashBtn = screen.getByTestId('touch-dash-btn');
    fireEvent.pointerDown(pageDashBtn, { pointerId: 15 });
    expect(setTouchDashSpy).toHaveBeenCalledWith(true);
    fireEvent.pointerUp(pageDashBtn, { pointerId: 15 });
    expect(setTouchDashSpy).toHaveBeenLastCalledWith(false);
    unmountPage();
  });

  it('launches orbit-06 via Chapter 2 Free-Play button in LevelSelectModal & TitleOverlay without mutating Unlocked 1 / 8 progression', async () => {
    const memoryStorage = new MemoryStorageAdapter();
    useAppStore.getState().reloadSaveFromStorage(memoryStorage);

    // Verify standalone LevelSelectModal shows freeplay-orbit-06-btn when orbit-06 is locked
    const freshRecords = createInitialLevelRecords(BUILTIN_LEVEL_CATALOG);
    expect(getUnlockedLevelCount(freshRecords, BUILTIN_LEVEL_CATALOG)).toBe(1);
    const onFreePlayLevel = vi.fn();

    const { unmount: unmountModal } = render(
      <LevelSelectModal
        open
        catalog={BUILTIN_LEVEL_CATALOG}
        records={freshRecords}
        currentLevelId="orbit-01"
        reducedMotion
        locale="en-US"
        onSelectLevel={vi.fn()}
        onFreePlayLevel={onFreePlayLevel}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId('level-unlocked-summary')).toHaveTextContent('Unlocked 1 / 8');
    expect(screen.getByTestId('select-level-orbit-06')).toBeDisabled();
    fireEvent.click(screen.getByTestId('freeplay-orbit-06-btn'));
    expect(onFreePlayLevel).toHaveBeenCalledWith('orbit-06');
    unmountModal();

    // Verify standalone TitleOverlay renders title-try-ch2-btn
    const onFreePlayChapter2 = vi.fn();
    const { unmount: unmountTitle } = render(
      <TitleOverlay
        open
        locale="en-US"
        reducedMotion
        unlockedLevelCount={1}
        totalLevelCount={8}
        totalEarnedStars={0}
        maxStars={24}
        unlockedAchievementCount={0}
        totalAchievementCount={10}
        onLaunch={vi.fn()}
        onOpenLevelSelect={vi.fn()}
        onOpenGrowth={vi.fn()}
        onOpenSettings={vi.fn()}
        onToggleLocale={vi.fn()}
        onFreePlayChapter2={onFreePlayChapter2}
      />,
    );
    fireEvent.click(screen.getByTestId('title-try-ch2-btn'));
    expect(onFreePlayChapter2).toHaveBeenCalledTimes(1);
    unmountTitle();

    // End-to-end store + GamePage check: Free-Play loads orbit-06 directly without unlocking it in save
    const world = new Wave1MockWorld();
    const session = new GameSessionImpl({ world });
    const loadSpy = vi.spyOn(session, 'load');

    const { unmount: unmountPage } = render(<GamePage sessionFactory={() => session} />);
    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    });

    fireEvent.click(screen.getByTestId('open-level-select-btn'));
    expect(screen.getByTestId('level-unlocked-summary')).toHaveTextContent('已解锁 1 / 8');

    fireEvent.click(screen.getByTestId('freeplay-orbit-06-btn'));
    await waitFor(() => {
      expect(loadSpy).toHaveBeenCalledWith('orbit-06');
      expect(screen.getByTestId('hud-level-name')).toHaveTextContent('霓虹高速');
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    });

    // Sequential campaign unlock state stays 100% pure: orbit-06 is STILL locked in records!
    const afterRecords = useAppStore.getState().levelRecords;
    expect(afterRecords['orbit-06']?.unlocked).toBe(false);
    expect(getUnlockedLevelCount(afterRecords, BUILTIN_LEVEL_CATALOG)).toBe(1);

    // Re-opening Level Select still reports 1 / 8 unlocked
    fireEvent.click(screen.getByTestId('open-level-select-btn'));
    expect(screen.getByTestId('level-unlocked-summary')).toHaveTextContent('已解锁 1 / 8');

    // Existing dock testids all remain intact in DOM
    expect(screen.getByTestId('toggle-engine-mount-btn')).toBeInTheDocument();
    expect(screen.getByTestId('toggle-respawn-mode-btn')).toBeInTheDocument();
    expect(screen.getByTestId('toggle-reduced-motion-btn')).toBeInTheDocument();
    expect(screen.getByTestId('toggle-telemetry-btn')).toBeInTheDocument();
    expect(screen.getByTestId('dock-telemetry-readout')).toBeInTheDocument();
    expect(screen.getByTestId('toggle-guardrail-assist-btn')).toBeInTheDocument();
    expect(screen.getByTestId('restart-level-btn')).toBeInTheDocument();

    unmountPage();
  });
});
