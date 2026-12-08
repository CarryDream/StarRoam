import { create } from 'zustand';
import type { GameSessionSnapshot, Locale, Phase, QualityPreset } from '@/game/contracts';

export interface RuntimeCapabilities {
  webgl2: boolean;
  wasm: boolean;
}

export interface CanvasSize {
  width: number;
  height: number;
}

interface AppState {
  phase: Phase;
  levelId: string | null;
  elapsedMs: number;
  errorMessage: string | null;
  landingCount: number;
  lastLandingImpact: number;
  jumpCount: number;
  respawnCount: number;
  locale: Locale;
  qualityPreset: QualityPreset;
  reducedMotion: boolean;
  capabilities: RuntimeCapabilities;
  canvasSize: CanvasSize;
  applySessionSnapshot: (snapshot: GameSessionSnapshot) => void;
  recordLanding: (impact: number) => void;
  recordJump: () => void;
  recordRespawn: (respawnCount: number) => void;
  resetTelemetryMetrics: () => void;
  setPhase: (phase: Phase) => void;
  setLocale: (locale: Locale) => void;
  setQualityPreset: (preset: QualityPreset) => void;
  setReducedMotion: (enabled: boolean) => void;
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
  landingCount: 0,
  lastLandingImpact: 0,
  jumpCount: 0,
  respawnCount: 0,
  locale: 'zh-CN',
  qualityPreset: 'medium',
  reducedMotion: detectInitialReducedMotion(),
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
      if (
        state.phase === snapshot.phase &&
        state.levelId === snapshot.levelId &&
        state.elapsedMs === snapshot.elapsedMs &&
        state.errorMessage === snapshot.errorMessage
      ) {
        return state;
      }
      return {
        phase: snapshot.phase,
        levelId: snapshot.levelId,
        elapsedMs: snapshot.elapsedMs,
        errorMessage: snapshot.errorMessage,
      };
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
  setPhase: (phase) => set({ phase }),
  setLocale: (locale) => set({ locale }),
  setQualityPreset: (qualityPreset) => set({ qualityPreset }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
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
