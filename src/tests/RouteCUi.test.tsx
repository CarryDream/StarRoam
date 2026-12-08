import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import {
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_GUARDRAIL_ASSIST,
  type BallTelemetry,
  type LevelCatalogItem,
  type SaveWriteResult,
  type ScoreHudSnapshot,
  type StorageAdapter,
  type WorldAdapter,
} from '@/game/contracts';
import { GameSessionImpl } from '@/game/core';
import { AudioSettingsPanel } from '@/app/components/AudioSettingsPanel';
import { GameHud } from '@/app/components/GameHud';
import { LevelSelectModal } from '@/app/components/LevelSelectModal';
import { TitleOverlay } from '@/app/components/TitleOverlay';
import { GamePage } from '@/app/pages/GamePage';
import { createInitialLevelRecords } from '@/store/levelProgression';
import { useAppStore } from '@/store/useAppStore';

const SAMPLE_SCORE_HUD: ScoreHudSnapshot = {
  score: 800,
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

const ROUTE_C_STAGE_CATALOG_FALLBACK: readonly LevelCatalogItem[] = [
  {
    id: 'orbit-06',
    order: 6,
    name: '霓虹高速',
    subtitle: '能量护轨 · 加速带 · 弹跳垫 · 弹射柱',
    difficulty: 3,
    parSeconds: 135,
    totalCoins: 24,
    mechanics: ['能量护轨', '加速带', '弹跳垫', '弹射柱'],
  },
  {
    id: 'orbit-07',
    order: 7,
    name: '水晶冰原',
    subtitle: '冰面低阻 · 护轨弯道 · 碎裂踏板 · 弹跳连环',
    difficulty: 4,
    parSeconds: 150,
    totalCoins: 26,
    mechanics: ['冰面低阻', '护轨弯道', '碎裂踏板', '弹跳连环'],
  },
  {
    id: 'orbit-08',
    order: 8,
    name: '失重星环',
    subtitle: '低重力飞跃 · 能量护轨 · 弹射阵 · 全机关终章',
    difficulty: 5,
    parSeconds: 170,
    totalCoins: 30,
    mechanics: ['低重力飞跃', '能量护轨', '弹射阵', '全机关终章'],
  },
];

function buildEightLevelCatalog(): readonly LevelCatalogItem[] {
  const existingIds = new Set(BUILTIN_LEVEL_CATALOG.map((item) => item.id));
  const extras = ROUTE_C_STAGE_CATALOG_FALLBACK.filter((item) => !existingIds.has(item.id));
  return [...BUILTIN_LEVEL_CATALOG, ...extras].sort((a, b) => a.order - b.order);
}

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

class RouteCUiMockWorld implements WorldAdapter {
  public guardrailAssist = false;
  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}
  public resetEntities(): void {}
  public stepPhysics(): void {}
  public renderFrame(): void {}
  public startLoop(): void {}
  public stopLoop(): void {}
  public resize(): void {}
  public setGuardrailAssist(enabled: boolean): void {
    this.guardrailAssist = enabled;
  }
  public getBallTelemetry(): BallTelemetry {
    return { position: [0, 0.45, 0], linearVelocity: [0, 0, 0], grounded: true };
  }
  public dispose(): void {}
}

describe('Route C UI: Guardrail Assist Controls, Persistence & 8-Level Bilingual Chapter Select', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.removeItem('starroam.save');
    }
    useAppStore.getState().reloadSaveFromStorage();
    useAppStore.getState().dismissSaveNotice();
  });

  it('toggles Guardrail Assist from dock and settings, calls session.setGuardrailAssist, translates zh-CN/en-US, and persists across store reload', async () => {
    const memoryStorage = new MemoryStorageAdapter();
    useAppStore.getState().reloadSaveFromStorage(memoryStorage);
    expect(useAppStore.getState().guardrailAssist).toBe(DEFAULT_GUARDRAIL_ASSIST);

    const world = new RouteCUiMockWorld();
    const session = new GameSessionImpl({ world });
    const setGuardrailAssistSpy = vi.spyOn(session, 'setGuardrailAssist');

    const { unmount } = render(<GamePage sessionFactory={() => session} />);

    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    });

    const dockBtn = screen.getByTestId('toggle-guardrail-assist-btn');
    expect(dockBtn).toHaveTextContent('护轨：关');
    expect(dockBtn).toHaveAttribute('aria-pressed', 'false');
    expect(setGuardrailAssistSpy).toHaveBeenCalledWith(false);
    expect(world.guardrailAssist).toBe(false);

    // 1-click toggle ON from bottom arcade dock
    fireEvent.click(dockBtn);
    expect(useAppStore.getState().guardrailAssist).toBe(true);
    expect(dockBtn).toHaveTextContent('护轨：开');
    expect(dockBtn).toHaveAttribute('aria-pressed', 'true');
    expect(setGuardrailAssistSpy).toHaveBeenLastCalledWith(true);
    expect(world.guardrailAssist).toBe(true);

    // Open Settings drawer -> guardrail toggle is synced ON with clear Chinese copy
    fireEvent.click(screen.getByTestId('open-settings-btn'));
    const settingsBtn = screen.getByTestId('toggle-guardrail-assist-settings-btn');
    expect(settingsBtn).toHaveAttribute('aria-pressed', 'true');
    expect(settingsBtn).toHaveTextContent('边缘护轨辅助');
    expect(settingsBtn).toHaveTextContent('已开启');
    expect(settingsBtn).toHaveTextContent('全息能量护轨');

    // Switch to English -> both dock chip & settings card translate cleanly
    fireEvent.click(screen.getByTestId('settings-locale-btn'));
    expect(dockBtn).toHaveTextContent('Rails: On');
    expect(settingsBtn).toHaveTextContent('Side Guardrail Assist');
    expect(settingsBtn).toHaveTextContent('ON');
    expect(settingsBtn).toHaveTextContent('holographic energy side guardrails');

    // Toggle OFF from Settings drawer -> dock chip & session sync immediately
    fireEvent.click(settingsBtn);
    expect(useAppStore.getState().guardrailAssist).toBe(false);
    expect(settingsBtn).toHaveAttribute('aria-pressed', 'false');
    expect(settingsBtn).toHaveTextContent('OFF');
    expect(dockBtn).toHaveTextContent('Rails: Off');
    expect(dockBtn).toHaveAttribute('aria-pressed', 'false');
    expect(setGuardrailAssistSpy).toHaveBeenLastCalledWith(false);
    expect(world.guardrailAssist).toBe(false);

    // Toggle back ON and verify persistence across store reload
    fireEvent.click(dockBtn);
    expect(useAppStore.getState().guardrailAssist).toBe(true);
    expect(setGuardrailAssistSpy).toHaveBeenLastCalledWith(true);

    unmount();

    // Simulate reload from the same storage adapter
    useAppStore.setState({ guardrailAssist: false });
    useAppStore.getState().reloadSaveFromStorage(memoryStorage);
    expect(useAppStore.getState().guardrailAssist).toBe(true);

    // Reset save returns guardrailAssist to default false
    useAppStore.getState().resetSaveData();
    expect(useAppStore.getState().guardrailAssist).toBe(false);
  });

  it('syncs active Guardrail Assist state to session when switching levels via LevelSelectModal', async () => {
    const memoryStorage = new MemoryStorageAdapter();
    useAppStore.getState().reloadSaveFromStorage(memoryStorage);
    useAppStore.getState().setGuardrailAssist(true);

    // Unlock orbit-02 so we can switch to it via LevelSelectModal
    useAppStore.setState((state) => ({
      levelRecords: {
        ...state.levelRecords,
        'orbit-02': {
          unlocked: true,
          completed: false,
          bestStars: 0,
          bestScore: 0,
          bestTimeMs: null,
        },
      },
    }));

    const world = new RouteCUiMockWorld();
    const session = new GameSessionImpl({ world });
    const setGuardrailAssistSpy = vi.spyOn(session, 'setGuardrailAssist');

    const { unmount } = render(<GamePage sessionFactory={() => session} />);
    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('挑战中');
    });

    setGuardrailAssistSpy.mockClear();
    fireEvent.click(screen.getByTestId('open-level-select-btn'));
    fireEvent.click(screen.getByTestId('select-level-orbit-02'));

    await waitFor(() => {
      expect(setGuardrailAssistSpy).toHaveBeenCalledWith(true);
    });
    expect(world.guardrailAssist).toBe(true);

    unmount();
  });

  it('renders 8-level LevelSelectModal grouped into Chapter 1 (1–5) & Chapter 2 (6–8) in both zh-CN and en-US', () => {
    const catalog = buildEightLevelCatalog();
    expect(catalog).toHaveLength(8);

    const records = createInitialLevelRecords(catalog);
    for (const id of ['orbit-01', 'orbit-02', 'orbit-03', 'orbit-04', 'orbit-05']) {
      records[id] = {
        unlocked: true,
        completed: true,
        bestStars: 3,
        bestScore: 2400,
        bestTimeMs: 42_000,
      };
    }
    records['orbit-06'] = {
      unlocked: true,
      completed: false,
      bestStars: 0,
      bestScore: 0,
      bestTimeMs: null,
    };

    const onSelectLevel = vi.fn();
    const { rerender } = render(
      <LevelSelectModal
        open
        catalog={catalog}
        records={records}
        currentLevelId="orbit-06"
        reducedMotion
        locale="zh-CN"
        onSelectLevel={onSelectLevel}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId('level-select-eyebrow')).toHaveTextContent('ORBIT CAMPAIGN · 8 STAGES');
    expect(screen.getByTestId('level-unlocked-summary')).toHaveTextContent('已解锁 6 / 8');
    expect(screen.getByTestId('level-stars-summary')).toHaveTextContent('★ 15 / 24');

    const ch1 = screen.getByTestId('level-chapter-1');
    const ch2 = screen.getByTestId('level-chapter-2');
    expect(screen.getByTestId('level-chapter-title-1')).toHaveTextContent('第一章 · 星际启航 (1–5)');
    expect(screen.getByTestId('level-chapter-title-2')).toHaveTextContent('第二章 · 深空进阶 (6–8)');

    expect(within(ch1).getAllByRole('listitem')).toHaveLength(5);
    expect(within(ch2).getAllByRole('listitem')).toHaveLength(3);

    expect(within(ch2).getByTestId('level-card-orbit-06')).toHaveTextContent('霓虹高速');
    expect(within(ch2).getByTestId('level-card-orbit-06')).toHaveTextContent(
      '能量护轨 · 加速带 · 弹跳垫 · 弹射柱',
    );
    expect(within(ch2).getByTestId('level-card-orbit-07')).toHaveTextContent('水晶冰原');
    expect(within(ch2).getByTestId('level-card-orbit-07')).toHaveTextContent(
      '冰面低阻 · 护轨弯道 · 碎裂踏板 · 弹跳连环',
    );
    expect(within(ch2).getByTestId('level-card-orbit-08')).toHaveTextContent('失重星环');
    expect(within(ch2).getByTestId('level-card-orbit-08')).toHaveTextContent(
      '低重力飞跃 · 能量护轨 · 弹射阵 · 全机关终章',
    );

    // Unlocked stage 6 dispatches select; locked stages 7 & 8 stay disabled
    fireEvent.click(screen.getByTestId('select-level-orbit-06'));
    expect(onSelectLevel).toHaveBeenCalledWith('orbit-06');
    expect(screen.getByTestId('select-level-orbit-07')).toBeDisabled();
    expect(screen.getByTestId('select-level-orbit-08')).toBeDisabled();

    // Switch to English -> chapter titles, stage names, subtitles & mechanic tags translate
    rerender(
      <LevelSelectModal
        open
        catalog={catalog}
        records={records}
        currentLevelId="orbit-06"
        reducedMotion
        locale="en-US"
        onSelectLevel={onSelectLevel}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId('level-unlocked-summary')).toHaveTextContent('Unlocked 6 / 8');
    expect(screen.getByTestId('level-stars-summary')).toHaveTextContent('★ 15 / 24');
    expect(screen.getByTestId('level-chapter-title-1')).toHaveTextContent('Chapter 1 · Starlight Launch');
    expect(screen.getByTestId('level-chapter-title-2')).toHaveTextContent('Chapter 2 · Deep Space Frontier');

    const ch2En = screen.getByTestId('level-chapter-2');
    expect(within(ch2En).getByTestId('level-card-orbit-06')).toHaveTextContent('Neon Hyperway');
    expect(within(ch2En).getByTestId('level-card-orbit-06')).toHaveTextContent(
      'Guardrails · Boost Pads · Jump Pads · Bumpers',
    );
    expect(within(ch2En).getByTestId('level-card-orbit-06')).toHaveTextContent('Boost Pads');
    expect(within(ch2En).getByTestId('level-card-orbit-07')).toHaveTextContent('Crystal Glaciers');
    expect(within(ch2En).getByTestId('level-card-orbit-07')).toHaveTextContent(
      'Ice Glide · Guarded Curves · Collapsing Tiles · Vaults',
    );
    expect(within(ch2En).getByTestId('level-card-orbit-08')).toHaveTextContent('Zero-G Ringway');
    expect(within(ch2En).getByTestId('level-card-orbit-08')).toHaveTextContent(
      'Low Gravity · Guardrails · Pinball Arena · Grand Finale',
    );
  });

  it('dynamically displays total levels & max stars in TitleOverlay, GameHud, and standalone AudioSettingsPanel', () => {
    const onToggleGuardrailAssist = vi.fn();

    const { rerender } = render(
      <>
        <TitleOverlay
          open
          locale="zh-CN"
          reducedMotion
          unlockedLevelCount={6}
          totalLevelCount={8}
          totalEarnedStars={15}
          maxStars={24}
          unlockedAchievementCount={5}
          totalAchievementCount={10}
          hasStartedProgress
          onLaunch={vi.fn()}
          onOpenLevelSelect={vi.fn()}
          onOpenGrowth={vi.fn()}
          onOpenSettings={vi.fn()}
          onToggleLocale={vi.fn()}
        />
        <GameHud
          canvasMounted
          phase="playing"
          elapsedMs={12_000}
          levelProgress={null}
          scoreHud={SAMPLE_SCORE_HUD}
          scoreGainSeq={0}
          qualityPreset="high"
          ballSkinId="classic-blue"
          reducedMotion
          muted={false}
          settingsOpen
          locale="zh-CN"
          unlockedLevelCount={6}
          totalLevelCount={8}
          onOpenLevelSelect={vi.fn()}
          onCycleQuality={vi.fn()}
          onCycleBallSkin={vi.fn()}
          onToggleMute={vi.fn()}
          onToggleSettings={vi.fn()}
        />
        <AudioSettingsPanel
          open
          audioSettings={DEFAULT_AUDIO_SETTINGS}
          qualityPreset="high"
          ballSkinId="classic-blue"
          screenShakeEnabled
          hapticsEnabled={false}
          hapticsSupported={false}
          locale="zh-CN"
          guardrailAssist={false}
          onUpdateAudio={vi.fn()}
          onSelectQuality={vi.fn()}
          onSelectBallSkin={vi.fn()}
          onToggleGuardrailAssist={onToggleGuardrailAssist}
          onToggleScreenShake={vi.fn()}
          onToggleHaptics={vi.fn()}
          onToggleLocale={vi.fn()}
          onClose={vi.fn()}
          onInteraction={vi.fn()}
        />
      </>,
    );

    expect(screen.getByTestId('title-stages-badge')).toHaveTextContent('航图 6/8');
    expect(screen.getByTestId('title-stars-badge')).toHaveTextContent('★ 15/24');
    expect(screen.getByTestId('open-level-select-btn')).toHaveTextContent('选关 6/8');

    fireEvent.click(screen.getByTestId('toggle-guardrail-assist-settings-btn'));
    expect(onToggleGuardrailAssist).toHaveBeenCalledTimes(1);

    rerender(
      <>
        <TitleOverlay
          open
          locale="en-US"
          reducedMotion
          unlockedLevelCount={6}
          totalLevelCount={8}
          totalEarnedStars={15}
          maxStars={24}
          unlockedAchievementCount={5}
          totalAchievementCount={10}
          hasStartedProgress
          onLaunch={vi.fn()}
          onOpenLevelSelect={vi.fn()}
          onOpenGrowth={vi.fn()}
          onOpenSettings={vi.fn()}
          onToggleLocale={vi.fn()}
        />
        <GameHud
          canvasMounted
          phase="playing"
          elapsedMs={12_000}
          levelProgress={null}
          scoreHud={SAMPLE_SCORE_HUD}
          scoreGainSeq={0}
          qualityPreset="high"
          ballSkinId="classic-blue"
          reducedMotion
          muted={false}
          settingsOpen
          locale="en-US"
          unlockedLevelCount={6}
          totalLevelCount={8}
          onOpenLevelSelect={vi.fn()}
          onCycleQuality={vi.fn()}
          onCycleBallSkin={vi.fn()}
          onToggleMute={vi.fn()}
          onToggleSettings={vi.fn()}
        />
        <AudioSettingsPanel
          open
          audioSettings={DEFAULT_AUDIO_SETTINGS}
          qualityPreset="high"
          ballSkinId="classic-blue"
          screenShakeEnabled
          hapticsEnabled={false}
          hapticsSupported={false}
          locale="en-US"
          guardrailAssist
          onUpdateAudio={vi.fn()}
          onSelectQuality={vi.fn()}
          onSelectBallSkin={vi.fn()}
          onToggleGuardrailAssist={onToggleGuardrailAssist}
          onToggleScreenShake={vi.fn()}
          onToggleHaptics={vi.fn()}
          onToggleLocale={vi.fn()}
          onClose={vi.fn()}
          onInteraction={vi.fn()}
        />
      </>,
    );

    expect(screen.getByTestId('title-stages-badge')).toHaveTextContent('Stages 6/8');
    expect(screen.getByTestId('title-stars-badge')).toHaveTextContent('★ 15/24');
    expect(screen.getByTestId('open-level-select-btn')).toHaveTextContent('Stages 6/8');
    expect(screen.getByTestId('toggle-guardrail-assist-settings-btn')).toHaveTextContent(
      'Side Guardrail Assist',
    );
    expect(screen.getByTestId('toggle-guardrail-assist-settings-btn')).toHaveTextContent('ON');
  });
});
