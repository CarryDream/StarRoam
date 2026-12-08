import type { EventBusContract } from './events';
import type { LevelEntityCounts, LevelProgressSnapshot } from './level';
import type { RespawnMode, ScoreHudSnapshot } from './scoring';
import type { InputFrame, Phase, Vec3 } from './types';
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
  levelProgress: LevelProgressSnapshot | null;
  scoreHud: ScoreHudSnapshot;
}

export interface SessionDiagnostics {
  phase: Phase;
  stepCount: number;
  elapsedMs: number;
  eventListenerCount: number;
  domListenerCount: number;
  inputListenerCount: number;
  respawnCount: number;
  horizontalSpeed: number;
  input: InputFrame;
  cameraPosition: Vec3;
  ball: BallTelemetry;
  levelProgress: LevelProgressSnapshot | null;
  scoreHud: ScoreHudSnapshot;
  levelEntities: LevelEntityCounts;
  lifecycle: WorldLifecycleCounters;
}

export interface StarRoamSession extends GameSession {
  readonly events: EventBusContract;
  getPhase(): Phase;
  getSnapshot(): GameSessionSnapshot;
  subscribeSnapshot(listener: (snapshot: GameSessionSnapshot) => void): () => void;
  retry(): Promise<void>;
  continueFromCheckpoint(): void;
  setRespawnMode(mode: RespawnMode): void;
  getRespawnMode(): RespawnMode;
  registerLevel(rawConfig: unknown): void;
  listLevelIds(): string[];
  setTouchMove(x: number, z: number): void;
  setTouchJump(pressed: boolean): void;
  clearInput(): void;
  getDiagnostics(): SessionDiagnostics;
}

export interface CanvasHostCallbacks {
  onCanvasReady?: (canvas: HTMLCanvasElement) => (() => void) | void;
}
