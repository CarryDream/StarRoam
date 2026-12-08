import { create } from 'zustand';
import type { Locale, Phase, QualityPreset } from '@/game/contracts';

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
  locale: Locale;
  qualityPreset: QualityPreset;
  reducedMotion: boolean;
  capabilities: RuntimeCapabilities;
  canvasSize: CanvasSize;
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
  phase: 'ready',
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
