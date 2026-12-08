import { create } from 'zustand';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import {
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_BALL_SKIN_ID,
  DEFAULT_COMBO_WINDOW_MS,
  DEFAULT_FEEDBACK_SETTINGS,
  type AudioSettings,
  type GameSessionSnapshot,
  type LevelProgressSnapshot,
  type LevelRecordSummary,
  type Locale,
  type Phase,
  type QualityPreset,
  type RespawnMode,
  type RobotMessage,
  type ScoreHudSnapshot,
} from '@/game/contracts';
import { applySettlementToRecords, createInitialLevelRecords } from './levelProgression';

export interface RuntimeCapabilities {
  webgl2: boolean;
  wasm: boolean;
}

export interface CanvasSize {
  width: number;
  height: number;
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
  reducedMotion: boolean;
  audioSettings: AudioSettings;
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  capabilities: RuntimeCapabilities;
  canvasSize: CanvasSize;
  applySessionSnapshot: (snapshot: GameSessionSnapshot) => void;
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

export const useAppStore = create<AppState>((set) => ({
  phase: 'loading',
  levelId: null,
  elapsedMs: 0,
  errorMessage: null,
  levelProgress: null,
  levelRecords: createInitialLevelRecords(BUILTIN_LEVEL_CATALOG),
  scoreHud: INITIAL_SCORE_HUD,
  scoreGainSeq: 0,
  robotMessage: null,
  respawnMode: 'auto',
  landingCount: 0,
  lastLandingImpact: 0,
  jumpCount: 0,
  respawnCount: 0,
  locale: DEFAULT_FEEDBACK_SETTINGS.locale,
  qualityPreset: 'medium',
  ballSkinId: DEFAULT_BALL_SKIN_ID,
  reducedMotion: detectInitialReducedMotion(),
  audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
  screenShakeEnabled: DEFAULT_FEEDBACK_SETTINGS.screenShakeEnabled,
  hapticsEnabled: DEFAULT_FEEDBACK_SETTINGS.hapticsEnabled,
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
      const sameProgress =
        state.levelProgress?.levelId === snapshot.levelProgress?.levelId &&
        state.levelProgress?.collectedCoins === snapshot.levelProgress?.collectedCoins &&
        state.levelProgress?.totalCoins === snapshot.levelProgress?.totalCoins &&
        state.levelProgress?.activeCheckpointId === snapshot.levelProgress?.activeCheckpointId &&
        state.levelProgress?.deaths === snapshot.levelProgress?.deaths &&
        state.levelProgress?.rawScore === snapshot.levelProgress?.rawScore &&
        state.levelProgress?.completed === snapshot.levelProgress?.completed &&
        state.levelProgress?.progress === snapshot.levelProgress?.progress;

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

      let nextLevelRecords = state.levelRecords;
      let recordsChanged = false;
      if (snapshot.phase === 'completed' && snapshot.scoreHud.settlement) {
        const applied = applySettlementToRecords(
          state.levelRecords,
          BUILTIN_LEVEL_CATALOG,
          snapshot.scoreHud.settlement,
        );
        if (applied.changed) {
          nextLevelRecords = applied.records;
          recordsChanged = true;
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
        !recordsChanged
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
        levelRecords: nextLevelRecords,
        scoreHud: snapshot.scoreHud,
        scoreGainSeq: resetScore ? 0 : gained ? state.scoreGainSeq + 1 : state.scoreGainSeq,
        robotMessage: nextRobot,
      };
    }),
  setRespawnMode: (respawnMode) => set({ respawnMode }),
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
    set({ levelRecords: createInitialLevelRecords(BUILTIN_LEVEL_CATALOG) }),
  setPhase: (phase) => set({ phase }),
  setLocale: (locale) => set({ locale }),
  setQualityPreset: (qualityPreset) => set({ qualityPreset }),
  setBallSkinId: (ballSkinId) => set({ ballSkinId }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  updateAudioSettings: (partial) =>
    set((state) => ({
      audioSettings: {
        ...state.audioSettings,
        ...partial,
      },
    })),
  setScreenShakeEnabled: (screenShakeEnabled) => set({ screenShakeEnabled }),
  setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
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
