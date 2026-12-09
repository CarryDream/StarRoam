import type { CheckpointSplitSnapshot, EventBusContract } from './events';
import type {
  AudioDiagnostics,
  AudioSettings,
  EmotionDiagnostics,
  FeedbackSettings,
  MusicThemeId,
  RobotMessage,
} from './feedback';
import type { LevelCatalogItem, LevelEntityCounts, LevelProgressSnapshot } from './level';
import type { CameraPresetId } from './physics';
import type { LevelGhostRecord } from './progression';
import type { RespawnMode, ScoreHudSnapshot } from './scoring';
import type { InputFrame, Phase, QualityPreset, Vec3 } from './types';
import type { AssetLoadSummary } from './visual';
import type { BallTelemetry, WorldLifecycleCounters } from './world';

export type { CheckpointSplitSnapshot };

export interface GameSession {
  load(levelId: string): Promise<void>;
  start(): void;
  pause(): void;
  resume(): void;
  restart(): Promise<void>;
  dispose(): void;
}

export interface AbilityHudSnapshot {
  speedMps: number;
  boostActive: boolean;
  dashCooldownRatio: number;
  dashReady: boolean;
  magnetRemainingMs: number;
  shieldActive: boolean;
  cameraPreset: CameraPresetId;
}

export interface GameSessionSnapshot {
  phase: Phase;
  levelId: string | null;
  elapsedMs: number;
  errorMessage: string | null;
  levelProgress: LevelProgressSnapshot | null;
  scoreHud: ScoreHudSnapshot;
  abilityHud?: AbilityHudSnapshot;
  robotMessage?: RobotMessage | null;
  latestSplit?: CheckpointSplitSnapshot | null;
  gamepadConnected?: boolean;
}

export interface PerformanceTelemetrySnapshot {
  sampleCount: number;
  frameTimeAvgMs: number;
  frameTimeP50Ms: number;
  frameTimeP95Ms: number;
  frameTimeMaxMs: number;
  estimatedFps: number;
  lastLoadDurationMs: number;
  initialLoadDurationMs: number | null;
  levelSwitchCount: number;
  jsHeapUsedMb: number | null;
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
  assets: AssetLoadSummary;
  qualityPreset: QualityPreset;
  reducedMotion: boolean;
  skinId: string;
  audio: AudioDiagnostics;
  emotion: EmotionDiagnostics;
  lifecycle: WorldLifecycleCounters;
  performance?: PerformanceTelemetrySnapshot;
  gamepadConnected: boolean;
  ghostActive: boolean;
  guardrailAssist: boolean;
  cameraPreset: CameraPresetId;
  musicTheme: MusicThemeId;
  dashReady: boolean;
  shieldActive: boolean;
  magnetRemainingMs: number;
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
  setQualityPreset(preset: QualityPreset): void;
  setReducedMotion(enabled: boolean): void;
  setBallSkin(skinId: string): void;
  setGuardrailAssist?(enabled: boolean): void;
  setCameraPreset?(preset: CameraPresetId): void;
  unlockAudio?(): void;
  playUiClick?(): void;
  setAudioSettings?(settings: Partial<AudioSettings>): void;
  setFeedbackSettings?(settings: Partial<FeedbackSettings>): void;
  registerLevel(rawConfig: unknown): void;
  listLevelIds(): string[];
  getLevelCatalog?(): LevelCatalogItem[];
  setTouchMove(x: number, z: number): void;
  setTouchJump(pressed: boolean): void;
  setTouchDash?(pressed: boolean): void;
  setTouchSensitivity?(sensitivity: number): void;
  setTitleOrbitMode?(active: boolean): void;
  setGhostPlayback?(ghost: LevelGhostRecord | null): void;
  getLastCompletedGhost?(): LevelGhostRecord | null;
  clearInput(): void;
  getDiagnostics(): SessionDiagnostics;
}

export interface CanvasHostCallbacks {
  onCanvasReady?: (canvas: HTMLCanvasElement) => (() => void) | void;
}
