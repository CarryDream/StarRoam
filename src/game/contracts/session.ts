import type { EventBusContract } from './events';
import type { Phase } from './types';
import type { BallTelemetry, WorldLifecycleCounters } from './world';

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

export interface SessionDiagnostics {
  phase: Phase;
  stepCount: number;
  elapsedMs: number;
  eventListenerCount: number;
  domListenerCount: number;
  ball: BallTelemetry;
  lifecycle: WorldLifecycleCounters;
}

export interface StarRoamSession extends GameSession {
  readonly events: EventBusContract;
  getPhase(): Phase;
  getSnapshot(): GameSessionSnapshot;
  subscribeSnapshot(listener: (snapshot: GameSessionSnapshot) => void): () => void;
  retry(): Promise<void>;
  getDiagnostics(): SessionDiagnostics;
}

export interface CanvasHostCallbacks {
  onCanvasReady?: (canvas: HTMLCanvasElement) => (() => void) | void;
}
