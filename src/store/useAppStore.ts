import { create } from 'zustand';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import {
  DEFAULT_COMBO_WINDOW_MS,
  SAVE_SCHEMA_VERSION,
  type AchievementDefinition,
  type AchievementUnlockRecord,
  type AudioSettings,
  type CheckpointProgressTick,
  type GameSessionSnapshot,
  type GrowthStatsSnapshot,
  type LevelProgressSnapshot,
  type LevelRecordSummary,
  type LevelSettlement,
  type Locale,
  type Phase,
  type QualityPreset,
  type RespawnMode,
  type RobotMessage,
  type SaveDataV2,
  type ScoreHudSnapshot,
  type StorageAdapter,
} from '@/game/contracts';
import { createProgressionService, type ProgressionService } from '@/game/core';
import { createInitialLevelRecords } from './levelProgression';

function areCheckpointTicksEqual(
  prev: readonly CheckpointProgressTick[] | undefined,
  next: readonly CheckpointProgressTick[] | undefined,
): boolean {
  if (prev === next) {
    return true;
  }
  if (!prev || !next || prev.length !== next.length) {
    return false;
  }
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (!a || !b || a.id !== b.id || a.reached !== b.reached || a.progress !== b.progress) {
      return false;
    }
  }
  return true;
}

export interface RuntimeCapabilities {
  webgl2: boolean;
  wasm: boolean;
}

export interface CanvasSize {
  width: number;
  height: number;
}

export interface GrowthDeltaInput {
  comboCount?: number;
  coinsGainedDelta?: number;
  portalUsedDelta?: number;
}

const INITIAL_SCORE_HUD: ScoreHudSnapshot = {
  score: 0,
  lastGain: 0,
  combo: {
    count: 0,
    multiplier: 1,
    tier: 0,
    maxCount: 0,
    windowMs: DEFAULT_COMBO_WINDOW_MS,
    remainingMs: 0,
    remainingRatio: 0,
  },
  settlement: null,
  failureSummary: null,
};

interface AppState {
  phase: Phase;
  levelId: string | null;
  elapsedMs: number;
  errorMessage: string | null;
  levelProgress: LevelProgressSnapshot | null;
  levelRecords: Record<string, LevelRecordSummary>;
  scoreHud: ScoreHudSnapshot;
  scoreGainSeq: number;
  robotMessage: RobotMessage | null;
  respawnMode: RespawnMode;
  landingCount: number;
  lastLandingImpact: number;
  jumpCount: number;
  respawnCount: number;
  locale: Locale;
  qualityPreset: QualityPreset;
  ballSkinId: string;
  unlockedSkinIds: string[];
  achievements: Record<string, AchievementUnlockRecord>;
  stats: GrowthStatsSnapshot;
  achievementQueue: AchievementDefinition[];
  activeAchievementToast: AchievementDefinition | null;
  saveNotice: string | null;
  saveNoticeTone: 'warning' | 'info';
  reducedMotion: boolean;
  audioSettings: AudioSettings;
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  capabilities: RuntimeCapabilities;
  canvasSize: CanvasSize;
  applySessionSnapshot: (snapshot: GameSessionSnapshot) => void;
  recordGrowthDelta: (delta: GrowthDeltaInput) => void;
  dismissAchievementToast: () => void;
  dismissSaveNotice: () => void;
  resetSaveData: () => void;
  reloadSaveFromStorage: (storage?: StorageAdapter) => void;
  setRespawnMode: (mode: RespawnMode) => void;
  recordLanding: (impact: number) => void;
  recordJump: () => void;
  recordRespawn: (respawnCount: number) => void;
  resetTelemetryMetrics: () => void;
  resetLevelProgression: () => void;
  setPhase: (phase: Phase) => void;
  setLocale: (locale: Locale) => void;
  setQualityPreset: (preset: QualityPreset) => void;
  setBallSkinId: (skinId: string) => void;
  setReducedMotion: (enabled: boolean) => void;
  updateAudioSettings: (partial: Partial<AudioSettings>) => void;
  setScreenShakeEnabled: (enabled: boolean) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setCapabilities: (capabilities: RuntimeCapabilities) => void;
  setCanvasSize: (size: CanvasSize) => void;
}

function detectInitialReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let activeProgressionService: ProgressionService = createProgressionService();
let lastProcessedSettlement: LevelSettlement | null = null;

function buildSaveDataFromState(state: AppState): SaveDataV2 {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAt: Date.now(),
    levelRecords: state.levelRecords,
    settings: {
      audio: state.audioSettings,
      qualityPreset: state.qualityPreset,
      reducedMotion: state.reducedMotion,
      screenShakeEnabled: state.screenShakeEnabled,
      hapticsEnabled: state.hapticsEnabled,
      locale: state.locale,
      respawnMode: state.respawnMode,
    },
    selectedSkinId: state.ballSkinId,
    unlockedSkinIds: state.unlockedSkinIds,
    achievements: state.achievements,
    stats: state.stats,
  };
}

function persistStateAndCaptureNotice(
  nextState: AppState,
): { saveNotice?: string; saveNoticeTone?: 'warning' | 'info' } {
  const writeResult = activeProgressionService.save(buildSaveDataFromState(nextState));
  if (writeResult.status !== 'ok' && writeResult.notice) {
    return {
      saveNotice: writeResult.notice,
      saveNoticeTone: 'warning',
    };
  }
  return {};
}

function hydrateInitialSaveState(service: ProgressionService) {
  const loaded = service.load();
  const data = loaded.data;
  const reducedMotion =
    loaded.status === 'ok' || loaded.status === 'migrated'
      ? data.settings.reducedMotion
      : detectInitialReducedMotion();
  const saveNoticeTone: 'warning' | 'info' =
    loaded.status === 'migrated' ? 'info' : 'warning';

  return {
    levelRecords: data.levelRecords,
    respawnMode: data.settings.respawnMode,
    locale: data.settings.locale,
    qualityPreset: data.settings.qualityPreset,
    ballSkinId: data.selectedSkinId,
    unlockedSkinIds: [...data.unlockedSkinIds],
    achievements: { ...data.achievements },
    stats: { ...data.stats },
    reducedMotion,
    audioSettings: { ...data.settings.audio },
    screenShakeEnabled: data.settings.screenShakeEnabled,
    hapticsEnabled: data.settings.hapticsEnabled,
    saveNotice: loaded.notice,
    saveNoticeTone,
  };
}

const initialHydrated = hydrateInitialSaveState(activeProgressionService);

export const useAppStore = create<AppState>((set) => ({
  phase: 'loading',
  levelId: null,
  elapsedMs: 0,
  errorMessage: null,
  levelProgress: null,
  scoreHud: INITIAL_SCORE_HUD,
  scoreGainSeq: 0,
  robotMessage: null,
  landingCount: 0,
  lastLandingImpact: 0,
  jumpCount: 0,
  respawnCount: 0,
  achievementQueue: [],
  activeAchievementToast: null,
  ...initialHydrated,
  capabilities: {
    webgl2: false,
    wasm: typeof WebAssembly === 'object',
  },
  canvasSize: {
    width: 0,
    height: 0,
  },
  applySessionSnapshot: (snapshot) =>
    set((state) => {
      const prevProgress = state.levelProgress;
      const nextProgress = snapshot.levelProgress;
      const sameProgress =
        prevProgress?.levelId === nextProgress?.levelId &&
        prevProgress?.collectedCoins === nextProgress?.collectedCoins &&
        prevProgress?.totalCoins === nextProgress?.totalCoins &&
        prevProgress?.activeCheckpointId === nextProgress?.activeCheckpointId &&
        prevProgress?.deaths === nextProgress?.deaths &&
        prevProgress?.rawScore === nextProgress?.rawScore &&
        prevProgress?.completed === nextProgress?.completed &&
        prevProgress?.progress === nextProgress?.progress &&
        areCheckpointTicksEqual(prevProgress?.checkpointTicks, nextProgress?.checkpointTicks);

      const sameScore =
        state.scoreHud.score === snapshot.scoreHud.score &&
        state.scoreHud.lastGain === snapshot.scoreHud.lastGain &&
        state.scoreHud.combo.count === snapshot.scoreHud.combo.count &&
        state.scoreHud.combo.multiplier === snapshot.scoreHud.combo.multiplier &&
        state.scoreHud.combo.remainingMs === snapshot.scoreHud.combo.remainingMs &&
        state.scoreHud.settlement === snapshot.scoreHud.settlement &&
        state.scoreHud.failureSummary === snapshot.scoreHud.failureSummary;

      const nextRobot = snapshot.robotMessage ?? null;
      const sameRobot =
        state.robotMessage?.id === nextRobot?.id &&
        state.robotMessage?.text === nextRobot?.text &&
        state.robotMessage?.createdAtMs === nextRobot?.createdAtMs &&
        state.robotMessage?.voiceCue === nextRobot?.voiceCue;

      let growthPatch: Partial<AppState> = {};
      let growthChanged = false;
      const settlement = snapshot.phase === 'completed' ? snapshot.scoreHud.settlement : null;
      if (settlement && settlement !== lastProcessedSettlement) {
        lastProcessedSettlement = settlement;
        const currentSave = buildSaveDataFromState(state);
        const evalResult = activeProgressionService.evaluateProgress(currentSave, { settlement });
        if (evalResult.changed) {
          growthChanged = true;
          const nextQueue = [
            ...state.achievementQueue,
            ...evalResult.newlyUnlockedAchievements,
          ];
          const nextActiveToast = state.activeAchievementToast ?? nextQueue.shift() ?? null;
          const mergedState: AppState = {
            ...state,
            levelRecords: evalResult.nextSave.levelRecords,
            unlockedSkinIds: evalResult.nextSave.unlockedSkinIds,
            achievements: evalResult.nextSave.achievements,
            stats: evalResult.nextSave.stats,
          };
          const writePatch = persistStateAndCaptureNotice(mergedState);
          growthPatch = {
            levelRecords: evalResult.nextSave.levelRecords,
            unlockedSkinIds: evalResult.nextSave.unlockedSkinIds,
            achievements: evalResult.nextSave.achievements,
            stats: evalResult.nextSave.stats,
            achievementQueue: nextQueue,
            activeAchievementToast: nextActiveToast,
            ...writePatch,
          };
        }
      }

      if (
        state.phase === snapshot.phase &&
        state.levelId === snapshot.levelId &&
        state.elapsedMs === snapshot.elapsedMs &&
        state.errorMessage === snapshot.errorMessage &&
        sameProgress &&
        sameScore &&
        sameRobot &&
        !growthChanged
      ) {
        return state;
      }

      const gained = snapshot.scoreHud.score > state.scoreHud.score && snapshot.scoreHud.lastGain > 0;
      const resetScore = snapshot.scoreHud.score === 0 && state.scoreHud.score > 0;

      return {
        phase: snapshot.phase,
        levelId: snapshot.levelId,
        elapsedMs: snapshot.elapsedMs,
        errorMessage: snapshot.errorMessage,
        levelProgress: snapshot.levelProgress,
        scoreHud: snapshot.scoreHud,
        scoreGainSeq: resetScore ? 0 : gained ? state.scoreGainSeq + 1 : state.scoreGainSeq,
        robotMessage: nextRobot,
        ...growthPatch,
      };
    }),
  recordGrowthDelta: (delta) =>
    set((state) => {
      const currentSave = buildSaveDataFromState(state);
      const evalResult = activeProgressionService.evaluateProgress(currentSave, delta);
      if (!evalResult.changed) {
        return state;
      }
      const nextQueue = [...state.achievementQueue, ...evalResult.newlyUnlockedAchievements];
      const nextActiveToast = state.activeAchievementToast ?? nextQueue.shift() ?? null;
      const mergedState: AppState = {
        ...state,
        levelRecords: evalResult.nextSave.levelRecords,
        unlockedSkinIds: evalResult.nextSave.unlockedSkinIds,
        achievements: evalResult.nextSave.achievements,
        stats: evalResult.nextSave.stats,
      };
      const writePatch = persistStateAndCaptureNotice(mergedState);
      return {
        levelRecords: evalResult.nextSave.levelRecords,
        unlockedSkinIds: evalResult.nextSave.unlockedSkinIds,
        achievements: evalResult.nextSave.achievements,
        stats: evalResult.nextSave.stats,
        achievementQueue: nextQueue,
        activeAchievementToast: nextActiveToast,
        ...writePatch,
      };
    }),
  dismissAchievementToast: () =>
    set((state) => {
      if (state.achievementQueue.length === 0) {
        return { activeAchievementToast: null };
      }
      const [nextToast, ...rest] = state.achievementQueue;
      return {
        activeAchievementToast: nextToast ?? null,
        achievementQueue: rest,
      };
    }),
  dismissSaveNotice: () => set({ saveNotice: null }),
  resetSaveData: () =>
    set(() => {
      lastProcessedSettlement = null;
      const fresh = activeProgressionService.reset();
      return {
        levelRecords: fresh.levelRecords,
        respawnMode: fresh.settings.respawnMode,
        locale: fresh.settings.locale,
        qualityPreset: fresh.settings.qualityPreset,
        ballSkinId: fresh.selectedSkinId,
        unlockedSkinIds: [...fresh.unlockedSkinIds],
        achievements: { ...fresh.achievements },
        stats: { ...fresh.stats },
        reducedMotion: fresh.settings.reducedMotion,
        audioSettings: { ...fresh.settings.audio },
        screenShakeEnabled: fresh.settings.screenShakeEnabled,
        hapticsEnabled: fresh.settings.hapticsEnabled,
        achievementQueue: [],
        activeAchievementToast: null,
        saveNotice: '已重置本地存档并恢复默认进度。',
        saveNoticeTone: 'info',
      };
    }),
  reloadSaveFromStorage: (storage) =>
    set(() => {
      lastProcessedSettlement = null;
      if (storage) {
        activeProgressionService = createProgressionService({ storage });
      }
      return {
        ...hydrateInitialSaveState(activeProgressionService),
        achievementQueue: [],
        activeAchievementToast: null,
      };
    }),
  setRespawnMode: (respawnMode) =>
    set((state) => {
      const next = { ...state, respawnMode };
      return { respawnMode, ...persistStateAndCaptureNotice(next) };
    }),
  recordLanding: (impact) =>
    set((state) => ({
      landingCount: state.landingCount + 1,
      lastLandingImpact: impact,
    })),
  recordJump: () =>
    set((state) => ({
      jumpCount: state.jumpCount + 1,
    })),
  recordRespawn: (respawnCount) => set({ respawnCount }),
  resetTelemetryMetrics: () =>
    set({ landingCount: 0, lastLandingImpact: 0, jumpCount: 0, respawnCount: 0 }),
  resetLevelProgression: () =>
    set((state) => {
      lastProcessedSettlement = null;
      const levelRecords = createInitialLevelRecords(BUILTIN_LEVEL_CATALOG);
      const next = { ...state, levelRecords };
      return { levelRecords, ...persistStateAndCaptureNotice(next) };
    }),
  setPhase: (phase) => set({ phase }),
  setLocale: (locale) =>
    set((state) => {
      const next = { ...state, locale };
      return { locale, ...persistStateAndCaptureNotice(next) };
    }),
  setQualityPreset: (qualityPreset) =>
    set((state) => {
      const next = { ...state, qualityPreset };
      return { qualityPreset, ...persistStateAndCaptureNotice(next) };
    }),
  setBallSkinId: (ballSkinId) =>
    set((state) => {
      if (!state.unlockedSkinIds.includes(ballSkinId)) {
        return state;
      }
      const next = { ...state, ballSkinId };
      return { ballSkinId, ...persistStateAndCaptureNotice(next) };
    }),
  setReducedMotion: (reducedMotion) =>
    set((state) => {
      const next = { ...state, reducedMotion };
      return { reducedMotion, ...persistStateAndCaptureNotice(next) };
    }),
  updateAudioSettings: (partial) =>
    set((state) => {
      const audioSettings = {
        ...state.audioSettings,
        ...partial,
      };
      const next = { ...state, audioSettings };
      return { audioSettings, ...persistStateAndCaptureNotice(next) };
    }),
  setScreenShakeEnabled: (screenShakeEnabled) =>
    set((state) => {
      const next = { ...state, screenShakeEnabled };
      return { screenShakeEnabled, ...persistStateAndCaptureNotice(next) };
    }),
  setHapticsEnabled: (hapticsEnabled) =>
    set((state) => {
      const next = { ...state, hapticsEnabled };
      return { hapticsEnabled, ...persistStateAndCaptureNotice(next) };
    }),
  setCapabilities: (capabilities) => set({ capabilities }),
  setCanvasSize: (canvasSize) =>
    set((state) => {
      if (
        state.canvasSize.width === canvasSize.width &&
        state.canvasSize.height === canvasSize.height
      ) {
        return state;
      }
      return { canvasSize };
    }),
}));
