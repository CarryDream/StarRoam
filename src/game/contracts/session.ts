import type { Phase } from './types';

export interface GameSession {
  load(levelId: string): Promise<void>;
  start(): void;
  pause(): void;
  resume(): void;
  restart(): Promise<void>;
  dispose(): void;
}

export interface GameSessionSnapshot {
  phase: Phase;
  levelId: string | null;
  elapsedMs: number;
  errorMessage: string | null;
}

export interface CanvasHostCallbacks {
  onCanvasReady?: (canvas: HTMLCanvasElement) => (() => void) | void;
}
