import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  BallTelemetry,
  CustomLevelEntry,
  LevelConfig,
  SaveWriteResult,
  StorageAdapter,
  WorldAdapter,
} from '@/game/contracts';
import {
  GameSessionImpl,
  createWorkshopDraft,
  encodeLevelShareCode,
  getDailyEndlessDateKey,
} from '@/game/core';
import { EndlessModal } from '@/app/components/EndlessModal';
import { LevelWorkshopModal } from '@/app/components/LevelWorkshopModal';
import { GamePage } from '@/app/pages/GamePage';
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

class Wave3MockWorld implements WorldAdapter {
  public ballPosition: [number, number, number] = [0, 0.45, 0];
  public loadedLevelIds: string[] = [];
  public async init(): Promise<void> {}
  public async loadLevel(levelId: string): Promise<void> {
    this.loadedLevelIds.push(levelId);
  }
  public resetEntities(): void {
    this.ballPosition = [0, 0.45, 0];
  }
  public stepPhysics(): void {}
  public renderFrame(): void {}
  public startLoop(): void {}
  public stopLoop(): void {}
  public resize(): void {}
  public getBallTelemetry(): BallTelemetry {
    return {
      position: [...this.ballPosition],
      linearVelocity: [0, 0, 0],
      grounded: true,
    };
  }
  public dispose(): void {}
}

describe('Wave 3 UI Modes: Endless Cosmic Highway Hub & P10 Interactive Level Workshop Studio', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.removeItem('starroam.save');
    }
    useAppStore.getState().reloadSaveFromStorage();
    useAppStore.getState().dismissSaveNotice();
  });

  it('renders EndlessModal in zh-CN & en-US, switches themes & custom seed, and dispatches Daily/Free callbacks', () => {
    const onStartDaily = vi.fn();
    const onStartFree = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <EndlessModal
        open
        locale="zh-CN"
        reducedMotion
        dailySeed="2026-12-09"
        bestDistanceM={280}
        bestScore={4200}
        dailyBestDistanceM={145}
        dailyBestScore={1950}
        totalRuns={6}
        onStartDaily={onStartDaily}
        onStartFree={onStartFree}
        onClose={onClose}
      />,
    );

    expect(screen.getByTestId('endless-modal')).toBeInTheDocument();
    expect(screen.getByTestId('endless-daily-seed')).toHaveTextContent('2026-12-09');
    expect(screen.getByTestId('endless-daily-best-distance')).toHaveTextContent('145m');
    expect(screen.getByTestId('endless-daily-best-score')).toHaveTextContent('1950');
    expect(screen.getByTestId('endless-best-distance')).toHaveTextContent('280m');
    expect(screen.getByTestId('endless-best-score')).toHaveTextContent('4200');

    expect(screen.getByTestId('endless-theme-orbit')).toHaveTextContent('星际');
    expect(screen.getByTestId('endless-theme-hyperway')).toHaveTextContent('霓虹高速');
    expect(screen.getByTestId('endless-theme-crystal')).toHaveTextContent('水晶冰原');
    expect(screen.getByTestId('endless-theme-zerog')).toHaveTextContent('失重星环');

    fireEvent.click(screen.getByTestId('start-daily-endless-btn'));
    expect(onStartDaily).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('endless-theme-crystal'));
    expect(screen.getByTestId('endless-theme-crystal')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByTestId('endless-seed-input'), {
      target: { value: 'GALAXY-77' },
    });
    fireEvent.click(screen.getByTestId('start-free-endless-btn'));
    expect(onStartFree).toHaveBeenCalledWith({
      theme: 'crystal',
      seed: 'GALAXY-77',
    });

    // Random seed button populates seed input
    fireEvent.click(screen.getByTestId('endless-random-seed-btn'));
    expect((screen.getByTestId('endless-seed-input') as HTMLInputElement).value).not.toBe(
      'GALAXY-77',
    );

    // Switch to English copy cleanly
    rerender(
      <EndlessModal
        open
        locale="en-US"
        reducedMotion
        dailySeed="2026-12-09"
        bestDistanceM={280}
        bestScore={4200}
        dailyBestDistanceM={145}
        dailyBestScore={1950}
        totalRuns={6}
        onStartDaily={onStartDaily}
        onStartFree={onStartFree}
        onClose={onClose}
      />,
    );

    expect(screen.getByTestId('endless-theme-orbit')).toHaveTextContent('Orbit');
    expect(screen.getByTestId('endless-theme-hyperway')).toHaveTextContent('Neon Hyperway');
    expect(screen.getByTestId('endless-theme-crystal')).toHaveTextContent('Crystal Glaciers');
    expect(screen.getByTestId('endless-theme-zerog')).toHaveTextContent('Zero-G Ringway');
    expect(screen.getByTestId('start-daily-endless-btn')).toHaveTextContent('Launch Daily Run');
    expect(screen.getByTestId('start-free-endless-btn')).toHaveTextContent('Launch Free Run');

    fireEvent.click(screen.getByTestId('close-endless-modal-btn'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports adding elements, Undo/Redo, guardrail toggling, live Zod validation, SR1 share-code import/export, and saved level CRUD in LevelWorkshopModal', () => {
    const onSaveLevel = vi.fn();
    const onDeleteSavedLevel = vi.fn();
    const onPlaytest = vi.fn();

    const savedTemplate = createWorkshopDraft('pinball-arena');
    savedTemplate.id = 'custom-saved-demo';
    savedTemplate.name = '已存弹球图';
    const savedLevels: CustomLevelEntry[] = [
      {
        id: savedTemplate.id,
        name: savedTemplate.name,
        updatedAt: 1700000000000,
        config: savedTemplate,
      },
    ];

    render(
      <LevelWorkshopModal
        open
        locale="zh-CN"
        reducedMotion
        savedLevels={savedLevels}
        onSaveLevel={onSaveLevel}
        onDeleteSavedLevel={onDeleteSavedLevel}
        onPlaytest={onPlaytest}
        onClose={vi.fn()}
      />,
    );

    const canvas = screen.getByTestId('workshop-canvas');
    expect(screen.getByTestId('workshop-validation-badge')).toHaveAttribute('data-valid', 'true');
    expect(screen.getByTestId('workshop-undo-btn')).toBeDisabled();

    // 1. Add Boost Pad & Coin -> verify canvas counts increment
    const beforePads = canvas.querySelectorAll('[data-testid^="workshop-item-pad-"]').length;
    const beforeCoins = canvas.querySelectorAll('[data-testid^="workshop-item-coin-"]').length;

    fireEvent.click(screen.getByTestId('workshop-add-boost'));
    expect(canvas.querySelectorAll('[data-testid^="workshop-item-pad-"]').length).toBe(
      beforePads + 1,
    );

    fireEvent.click(screen.getByTestId('workshop-add-coin'));
    expect(canvas.querySelectorAll('[data-testid^="workshop-item-coin-"]').length).toBe(
      beforeCoins + 1,
    );

    // 2. Undo & Redo
    fireEvent.click(screen.getByTestId('workshop-undo-btn'));
    expect(canvas.querySelectorAll('[data-testid^="workshop-item-coin-"]').length).toBe(
      beforeCoins,
    );
    expect(screen.getByTestId('workshop-redo-btn')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('workshop-redo-btn'));
    expect(canvas.querySelectorAll('[data-testid^="workshop-item-coin-"]').length).toBe(
      beforeCoins + 1,
    );

    // 3. Select first platform & toggle guardrails -> SVG cyan rail lines update live
    const firstPlatform = canvas.querySelector('[data-testid^="workshop-item-platform-"]')!;
    const platformId = firstPlatform.getAttribute('data-testid')!.replace('workshop-item-platform-', '');
    fireEvent.pointerDown(firstPlatform);
    expect(firstPlatform).toHaveAttribute('data-guardrails', 'both');
    expect(within(canvas).getByTestId(`workshop-rail-left-${platformId}`)).toBeInTheDocument();
    expect(within(canvas).getByTestId(`workshop-rail-right-${platformId}`)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('workshop-guardrail-left'));
    expect(firstPlatform).toHaveAttribute('data-guardrails', 'left');
    expect(within(canvas).getByTestId(`workshop-rail-left-${platformId}`)).toBeInTheDocument();
    expect(within(canvas).queryByTestId(`workshop-rail-right-${platformId}`)).toBeNull();

    fireEvent.click(screen.getByTestId('workshop-guardrail-none'));
    expect(firstPlatform).toHaveAttribute('data-guardrails', 'none');
    expect(within(canvas).queryByTestId(`workshop-rail-left-${platformId}`)).toBeNull();

    fireEvent.click(screen.getByTestId('workshop-guardrail-both'));
    expect(firstPlatform).toHaveAttribute('data-guardrails', 'both');

    // 4. Share Code panel: valid SR1: export & import + invalid code error rejection
    fireEvent.click(screen.getByTestId('workshop-share-btn'));
    expect(screen.getByTestId('workshop-share-panel')).toBeInTheDocument();

    const shareOutput = screen.getByTestId('workshop-share-output') as HTMLInputElement;
    expect(shareOutput.value.startsWith('SR1:')).toBe(true);

    // Invalid code produces clear error feedback
    fireEvent.change(screen.getByTestId('workshop-import-input'), {
      target: { value: 'SR1:!!!invalid-payload!!!' },
    });
    fireEvent.click(screen.getByTestId('workshop-import-btn'));
    expect(screen.getByTestId('workshop-import-feedback')).toHaveAttribute('data-status', 'error');

    // Valid SR1: code imports cleanly and updates draft name
    const customPayload = createWorkshopDraft('pinball-arena');
    customPayload.name = '分享导入赛道';
    const validShareCode = encodeLevelShareCode(customPayload);
    fireEvent.change(screen.getByTestId('workshop-import-input'), {
      target: { value: validShareCode },
    });
    fireEvent.click(screen.getByTestId('workshop-import-btn'));
    expect(screen.getByTestId('workshop-import-feedback')).toHaveAttribute('data-status', 'ok');
    expect((screen.getByTestId('workshop-name-input') as HTMLInputElement).value).toBe('分享导入赛道');

    // 5. Save locally, load & delete saved level, and Playtest callback
    fireEvent.click(screen.getByTestId('workshop-save-btn'));
    expect(onSaveLevel).toHaveBeenCalledTimes(1);
    const savedArg = onSaveLevel.mock.calls[0]?.[0] as LevelConfig;
    expect(savedArg.name).toBe('分享导入赛道');

    fireEvent.click(screen.getByTestId('workshop-load-saved-custom-saved-demo'));
    expect((screen.getByTestId('workshop-name-input') as HTMLInputElement).value).toBe('已存弹球图');

    fireEvent.click(screen.getByTestId('workshop-delete-saved-custom-saved-demo'));
    expect(onDeleteSavedLevel).toHaveBeenCalledWith('custom-saved-demo');

    // Live Zod validation flags deleting support platform and disables Playtest until undone
    const spawnPlatform = canvas.querySelector('[data-testid^="workshop-item-platform-"]')!;
    fireEvent.pointerDown(spawnPlatform);
    fireEvent.click(screen.getByTestId('workshop-delete-item-btn'));
    expect(screen.getByTestId('workshop-validation-badge')).toHaveAttribute('data-valid', 'false');
    expect(screen.getByTestId('workshop-validation-errors')).toBeInTheDocument();
    expect(screen.getByTestId('workshop-playtest-btn')).toBeDisabled();

    fireEvent.click(screen.getByTestId('workshop-undo-btn'));
    expect(screen.getByTestId('workshop-validation-badge')).toHaveAttribute('data-valid', 'true');
    expect(screen.getByTestId('workshop-playtest-btn')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('workshop-playtest-btn'));
    expect(onPlaytest).toHaveBeenCalledTimes(1);
  });

  it('integrates Endless Daily Run & Level Workshop Playtest in GamePage with live distance HUD, Escape modal pause/resume, and Save V2 persistence', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const memoryStorage = new MemoryStorageAdapter();
    useAppStore.getState().reloadSaveFromStorage(memoryStorage);

    const world = new Wave3MockWorld();
    const session = new GameSessionImpl({ world });
    const registerSpy = vi.spyOn(session, 'registerLevel');
    const loadSpy = vi.spyOn(session, 'load');
    const pauseSpy = vi.spyOn(session, 'pause');
    const resumeSpy = vi.spyOn(session, 'resume');

    const { unmount } = render(<GamePage sessionFactory={() => session} showTitleScreen />);

    await waitFor(() => {
      expect(screen.getByTestId('title-overlay')).toBeInTheDocument();
    });

    // 1. Launch Daily Seeded Endless Run from Title Screen
    fireEvent.click(screen.getByTestId('title-endless-btn'));
    expect(screen.getByTestId('endless-modal')).toBeInTheDocument();
    expect(screen.getByTestId('endless-daily-seed')).toHaveTextContent(getDailyEndlessDateKey());

    fireEvent.click(screen.getByTestId('start-daily-endless-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('endless-modal')).toBeNull();
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
      expect(screen.getByTestId('endless-distance-badge')).toBeInTheDocument();
    });

    const registeredEndless = registerSpy.mock.calls[0]?.[0] as LevelConfig;
    expect(registeredEndless.id.startsWith('endless-')).toBe(true);
    expect(loadSpy).toHaveBeenLastCalledWith(registeredEndless.id);

    // Advance ball along +Z and trigger snapshot -> live distance badge updates
    world.ballPosition = [0, 0.45, 84.6];
    act(() => {
      session.pause();
      session.resume();
    });

    await waitFor(() => {
      expect(screen.getByTestId('endless-distance-badge')).toHaveTextContent('航程 84m');
    });

    // Opening LevelSelect -> Endless/Workshop buttons pause gameplay and Escape resumes cleanly
    fireEvent.click(screen.getByTestId('open-level-select-btn'));
    expect(screen.getByTestId('level-select-modal')).toBeInTheDocument();
    expect(pauseSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('open-workshop-from-levels-btn'));
    expect(screen.queryByTestId('level-select-modal')).toBeNull();
    expect(screen.getByTestId('workshop-modal')).toBeInTheDocument();

    // Pressing Escape closes Workshop and resumes paused session cleanly
    fireEvent.keyDown(window, { code: 'Escape' });
    expect(screen.queryByTestId('workshop-modal')).toBeNull();
    expect(resumeSpy).toHaveBeenCalled();

    // 2. Reopen Workshop, edit/undo/redo, save a custom level locally, and click Playtest
    fireEvent.click(screen.getByTestId('open-level-select-btn'));
    fireEvent.click(screen.getByTestId('open-workshop-from-levels-btn'));
    fireEvent.click(screen.getByTestId('workshop-add-coin'));
    fireEvent.click(screen.getByTestId('workshop-undo-btn'));
    fireEvent.click(screen.getByTestId('workshop-redo-btn'));
    fireEvent.change(screen.getByTestId('workshop-name-input'), {
      target: { value: '我的星海试玩关' },
    });
    fireEvent.click(screen.getByTestId('workshop-save-btn'));
    expect(useAppStore.getState().customLevels).toHaveLength(1);
    expect(useAppStore.getState().customLevels[0]?.name).toBe('我的星海试玩关');

    // Click Playtest -> commits previous Endless 84m record, registers custom level, loads & starts it, shows return pill
    fireEvent.click(screen.getByTestId('workshop-playtest-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('workshop-modal')).toBeNull();
      expect(screen.getByTestId('return-to-workshop-btn')).toBeInTheDocument();
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    });

    const registeredCustom = registerSpy.mock.calls[registerSpy.mock.calls.length - 1]?.[0] as LevelConfig;
    expect(registeredCustom.name).toBe('我的星海试玩关');
    expect(loadSpy).toHaveBeenLastCalledWith(registeredCustom.id);

    // Previous Endless run distance was automatically persisted
    expect(useAppStore.getState().endlessRecord.bestDistanceM).toBe(84);
    expect(useAppStore.getState().endlessRecord.dailyBestDistanceM).toBe(84);

    // Click Return to Workshop pill -> pauses and reopens Workshop modal with our custom level name preserved
    fireEvent.click(screen.getByTestId('return-to-workshop-btn'));
    expect(screen.getByTestId('workshop-modal')).toBeInTheDocument();
    expect((screen.getByTestId('workshop-name-input') as HTMLInputElement).value).toBe('我的星海试玩关');

    unmount();

    // 3. Verify persistence across full storage reload
    useAppStore.getState().reloadSaveFromStorage(memoryStorage);
    expect(useAppStore.getState().endlessRecord.bestDistanceM).toBe(84);
    expect(useAppStore.getState().endlessRecord.dailyBestDistanceM).toBe(84);
    expect(useAppStore.getState().customLevels).toHaveLength(1);
    expect(useAppStore.getState().customLevels[0]?.name).toBe('我的星海试玩关');
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});
