import { create } from 'zustand';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import {
  DEFAULT_CAMERA_PRESET,
  DEFAULT_COMBO_WINDOW_MS,
  DEFAULT_TOUCH_LAYOUT,
  DEFAULT_TOUCH_SENSITIVITY,
  MAX_TOUCH_SENSITIVITY,
  MIN_TOUCH_SENSITIVITY,
  SAVE_SCHEMA_VERSION,
  type AbilityHudSnapshot,
  type AchievementDefinition,
  type AchievementUnlockRecord,
  type AudioSettings,
  type CameraPresetId,
  type CheckpointProgressTick,
  type CheckpointSplitSnapshot,
  type CustomLevelEntry,
  type EndlessBestRecord,
  type GameSessionSnapshot,
  type GrowthStatsSnapshot,
  type LevelGhostRecord,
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
  type TouchLayoutMode,
} from '@/game/contracts';
import {
  createProgressionService,
  deleteCustomLevelEntry as removeCustomLevelFromSave,
  recordEndlessRun as mergeEndlessRunIntoSave,
  recordLevelGhost as mergeLevelGhostIntoSave,
  resolveCameraPreset,
  resolveCustomLevels,
  resolveEndlessRecord,
  resolveGuardrailAssist,
  resolveTouchSettings,
  saveCustomLevelEntry as upsertCustomLevelInSave,
  updateTouchSettings as mergeTouchSettingsIntoSave,
  type CustomLevelSaveInput,
  type EndlessRunRecordInput,
  type ProgressionService,
} from '@/game/core';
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

function areAbilityHudsEqual(
  prev: AbilityHudSnapshot | null,
  next: AbilityHudSnapshot | null,
): boolean {
  if (prev === next) {
    return true;
  }
  if (!prev || !next) {
    return false;
  }
  return (
    prev.speedMps === next.speedMps &&
    prev.boostActive === next.boostActive &&
    prev.dashCooldownRatio === next.dashCooldownRatio &&
    prev.dashReady === next.dashReady &&
    prev.magnetRemainingMs === next.magnetRemainingMs &&
    prev.shieldActive === next.shieldActive &&
    prev.cameraPreset === next.cameraPreset
  );
}

function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_TOUCH_SENSITIVITY;
  }
  const clamped = Math.max(MIN_TOUCH_SENSITIVITY, Math.min(MAX_TOUCH_SENSITIVITY, value));
  return Math.round(clamped * 100) / 100;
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
  abilityHud: AbilityHudSnapshot | null;
  robotMessage: RobotMessage | null;
  latestSplit: CheckpointSplitSnapshot | null;
  gamepadConnected: boolean;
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
  ghosts: Record<string, LevelGhostRecord>;
  endlessRecord: EndlessBestRecord;
  customLevels: CustomLevelEntry[];
  achievementQueue: AchievementDefinition[];
  activeAchievementToast: AchievementDefinition | null;
  saveNotice: string | null;
  saveNoticeTone: 'warning' | 'info';
  reducedMotion: boolean;
  audioSettings: AudioSettings;
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  touchLayout: TouchLayoutMode;
  touchSensitivity: number;
  guardrailAssist: boolean;
  cameraPreset: CameraPresetId;
  capabilities: RuntimeCapabilities;
  canvasSize: CanvasSize;
  applySessionSnapshot: (
    snapshot: GameSessionSnapshot,
    completedGhost?: LevelGhostRecord | null,
  ) => void;
  setLatestSplit: (split: CheckpointSplitSnapshot | null) => void;
  recordLevelGhost: (levelId: string, ghost: LevelGhostRecord | null) => void;
  recordEndlessRun: (input: EndlessRunRecordInput) => void;
  saveCustomLevel: (entry: CustomLevelSaveInput) => void;
  deleteCustomLevel: (id: string) => void;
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
  setTouchLayout: (layout: TouchLayoutMode) => void;
  setTouchSensitivity: (sensitivity: number) => void;
  setGuardrailAssist: (enabled: boolean) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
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
      touchLayout: state.touchLayout,
      touchSensitivity: state.touchSensitivity,
      guardrailAssist: state.guardrailAssist,
      cameraPreset: state.cameraPreset,
    },
    selectedSkinId: state.ballSkinId,
    unlockedSkinIds: state.unlockedSkinIds,
    achievements: state.achievements,
    stats: state.stats,
    ghosts: state.ghosts,
    endlessRecord: state.endlessRecord,
    customLevels: state.customLevels,
  };
}

function persistSaveAndCaptureNotice(
  save: SaveDataV2,
): { saveNotice?: string; saveNoticeTone?: 'warning' | 'info' } {
  const writeResult = activeProgressionService.save(save);
  if (writeResult.status !== 'ok' && writeResult.notice) {
    return {
      saveNotice: writeResult.notice,
      saveNoticeTone: 'warning',
    };
  }
  return {};
}

function persistStateAndCaptureNotice(
  nextState: AppState,
): { saveNotice?: string; saveNoticeTone?: 'warning' | 'info' } {
  return persistSaveAndCaptureNotice(buildSaveDataFromState(nextState));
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
  const touchSettings = resolveTouchSettings(data.settings);

  return {
    levelRecords: data.levelRecords,
    respawnMode: data.settings.respawnMode,
    locale: data.settings.locale,
    qualityPreset: data.settings.qualityPreset,
    ballSkinId: data.selectedSkinId,
    unlockedSkinIds: [...data.unlockedSkinIds],
    achievements: { ...data.achievements },
    stats: { ...data.stats },
    ghosts: { ...(data.ghosts ?? {}) },
    endlessRecord: resolveEndlessRecord(data),
    customLevels: resolveCustomLevels(data),
    reducedMotion,
    audioSettings: { ...data.settings.audio },
    screenShakeEnabled: data.settings.screenShakeEnabled,
    hapticsEnabled: data.settings.hapticsEnabled,
    touchLayout: touchSettings.touchLayout,
    touchSensitivity: touchSettings.touchSensitivity,
    guardrailAssist: resolveGuardrailAssist(data.settings),
    cameraPreset: resolveCameraPreset(data.settings),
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
  abilityHud: null,
  robotMessage: null,
  latestSplit: null,
  gamepadConnected: false,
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
  applySessionSnapshot: (snapshot, completedGhost = null) =>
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

      const nextSplit =
        snapshot.latestSplit !== undefined ? snapshot.latestSplit : state.latestSplit;
      const sameSplit =
        state.latestSplit?.seq === nextSplit?.seq &&
        state.latestSplit?.checkpointId === nextSplit?.checkpointId &&
        state.latestSplit?.elapsedMs === nextSplit?.elapsedMs &&
        state.latestSplit?.deltaMs === nextSplit?.deltaMs;

      const nextGamepad =
        snapshot.gamepadConnected !== undefined
          ? snapshot.gamepadConnected
          : state.gamepadConnected;
      const sameGamepad = state.gamepadConnected === nextGamepad;

      const nextAbilityHud =
        snapshot.abilityHud !== undefined ? snapshot.abilityHud : state.abilityHud;
      const sameAbilityHud = areAbilityHudsEqual(state.abilityHud, nextAbilityHud);

      let growthPatch: Partial<AppState> = {};
      let growthChanged = false;
      const settlement = snapshot.phase === 'completed' ? snapshot.scoreHud.settlement : null;
      if (settlement && settlement !== lastProcessedSettlement) {
        lastProcessedSettlement = settlement;
        const currentSave = buildSaveDataFromState(state);
        const evalResult = activeProgressionService.evaluateProgress(currentSave, {
          settlement,
          ghost: completedGhost,
        });
        if (evalResult.changed) {
          growthChanged = true;
          const nextQueue = [
            ...state.achievementQueue,
            ...evalResult.newlyUnlockedAchievements,
          ];
          const nextActiveToast = state.activeAchievementToast ?? nextQueue.shift() ?? null;
          const nextGhosts = { ...(evalResult.nextSave.ghosts ?? state.ghosts) };
          const mergedState: AppState = {
            ...state,
            levelRecords: evalResult.nextSave.levelRecords,
            unlockedSkinIds: evalResult.nextSave.unlockedSkinIds,
            achievements: evalResult.nextSave.achievements,
            stats: evalResult.nextSave.stats,
            ghosts: nextGhosts,
          };
          const writePatch = persistStateAndCaptureNotice(mergedState);
          growthPatch = {
            levelRecords: evalResult.nextSave.levelRecords,
            unlockedSkinIds: evalResult.nextSave.unlockedSkinIds,
            achievements: evalResult.nextSave.achievements,
            stats: evalResult.nextSave.stats,
            ghosts: nextGhosts,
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
        sameSplit &&
        sameGamepad &&
        sameAbilityHud &&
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
        abilityHud: nextAbilityHud,
        robotMessage: nextRobot,
        latestSplit: nextSplit,
        gamepadConnected: nextGamepad,
        ...growthPatch,
      };
    }),
  setLatestSplit: (latestSplit) => set({ latestSplit }),
  recordLevelGhost: (levelId, ghost) =>
    set((state) => {
      if (!levelId || !ghost) {
        return state;
      }
      const currentSave = buildSaveDataFromState(state);
      const mergeResult = mergeLevelGhostIntoSave(currentSave, levelId, ghost);
      if (!mergeResult.updated) {
        return state;
      }
      const nextGhosts = { ...(mergeResult.nextSave.ghosts ?? {}) };
      const writePatch = persistSaveAndCaptureNotice(mergeResult.nextSave);
      return {
        ghosts: nextGhosts,
        ...writePatch,
      };
    }),
  recordEndlessRun: (input) =>
    set((state) => {
      const currentSave = buildSaveDataFromState(state);
      const nextSave = mergeEndlessRunIntoSave(currentSave, input);
      const nextEndlessRecord = resolveEndlessRecord(nextSave);
      const writePatch = persistSaveAndCaptureNotice(nextSave);
      return {
        endlessRecord: nextEndlessRecord,
        ...writePatch,
      };
    }),
  saveCustomLevel: (entry) =>
    set((state) => {
      const currentSave = buildSaveDataFromState(state);
      const nextSave = upsertCustomLevelInSave(currentSave, entry);
      const nextCustomLevels = resolveCustomLevels(nextSave);
      const writePatch = persistSaveAndCaptureNotice(nextSave);
      return {
        customLevels: nextCustomLevels,
        ...writePatch,
      };
    }),
  deleteCustomLevel: (id) =>
    set((state) => {
      const currentSave = buildSaveDataFromState(state);
      const nextSave = removeCustomLevelFromSave(currentSave, id);
      const nextCustomLevels = resolveCustomLevels(nextSave);
      const writePatch = persistSaveAndCaptureNotice(nextSave);
      return {
        customLevels: nextCustomLevels,
        ...writePatch,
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
      const touchSettings = resolveTouchSettings(fresh.settings);
      return {
        levelRecords: fresh.levelRecords,
        respawnMode: fresh.settings.respawnMode,
        locale: fresh.settings.locale,
        qualityPreset: fresh.settings.qualityPreset,
        ballSkinId: fresh.selectedSkinId,
        unlockedSkinIds: [...fresh.unlockedSkinIds],
        achievements: { ...fresh.achievements },
        stats: { ...fresh.stats },
        ghosts: { ...(fresh.ghosts ?? {}) },
        endlessRecord: resolveEndlessRecord(fresh),
        customLevels: resolveCustomLevels(fresh),
        reducedMotion: fresh.settings.reducedMotion,
        audioSettings: { ...fresh.settings.audio },
        screenShakeEnabled: fresh.settings.screenShakeEnabled,
        hapticsEnabled: fresh.settings.hapticsEnabled,
        touchLayout: touchSettings.touchLayout ?? DEFAULT_TOUCH_LAYOUT,
        touchSensitivity: touchSettings.touchSensitivity ?? DEFAULT_TOUCH_SENSITIVITY,
        guardrailAssist: resolveGuardrailAssist(fresh.settings),
        cameraPreset: resolveCameraPreset(fresh.settings) ?? DEFAULT_CAMERA_PRESET,
        abilityHud: null,
        latestSplit: null,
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
        abilityHud: null,
        latestSplit: null,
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
  setTouchLayout: (touchLayout) =>
    set((state) => {
      const nextSave = mergeTouchSettingsIntoSave(buildSaveDataFromState(state), { touchLayout });
      const resolved = resolveTouchSettings(nextSave.settings);
      return {
        touchLayout: resolved.touchLayout,
        ...persistSaveAndCaptureNotice(nextSave),
      };
    }),
  setTouchSensitivity: (sensitivity) =>
    set((state) => {
      const clamped = clampSensitivity(sensitivity);
      const nextSave = mergeTouchSettingsIntoSave(buildSaveDataFromState(state), {
        touchSensitivity: clamped,
      });
      const resolved = resolveTouchSettings(nextSave.settings);
      return {
        touchSensitivity: resolved.touchSensitivity,
        ...persistSaveAndCaptureNotice(nextSave),
      };
    }),
  setGuardrailAssist: (enabled) =>
    set((state) => {
      const nextSave = activeProgressionService.updateGuardrailAssist(
        buildSaveDataFromState(state),
        enabled,
      );
      const resolved = resolveGuardrailAssist(nextSave.settings);
      return {
        guardrailAssist: resolved,
        ...persistSaveAndCaptureNotice(nextSave),
      };
    }),
  setCameraPreset: (preset) =>
    set((state) => {
      const nextSave = activeProgressionService.updateCameraPreset(
        buildSaveDataFromState(state),
        preset,
      );
      const resolved = resolveCameraPreset(nextSave.settings);
      return {
        cameraPreset: resolved,
        ...persistSaveAndCaptureNotice(nextSave),
      };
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
