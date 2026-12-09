import { DEFAULT_LEVEL_ID } from '@/content/levels';
import type {
  AudioBackend,
  AudioSettings,
  CameraPresetId,
  FeedbackSettings,
  GameSessionSnapshot,
  LevelCatalogItem,
  LevelGhostRecord,
  Phase,
  QualityPreset,
  RespawnMode,
  SessionDiagnostics,
  StarRoamSession,
  WorldAdapter,
} from '@/game/contracts';
import type { LevelCompletionFact } from '@/game/systems';
import { GameClock, type GameClockOptions } from './Clock';
import { EventBus } from './EventBus';
import { GameEngine } from './GameEngine';
import { getWorldLifecycleCounters } from './runtimeRegistry';

const VALID_TRANSITIONS: Record<Phase, ReadonlySet<Phase>> = {
  loading: new Set<Phase>(['ready', 'failed', 'disposed']),
  ready: new Set<Phase>(['playing', 'loading', 'disposed']),
  playing: new Set<Phase>(['paused', 'failed', 'completed', 'loading', 'disposed']),
  paused: new Set<Phase>(['playing', 'loading', 'disposed']),
  failed: new Set<Phase>(['loading', 'ready', 'disposed']),
  completed: new Set<Phase>(['loading', 'disposed']),
  disposed: new Set<Phase>([]),
};

const SNAPSHOT_THROTTLE_MS = 100;

export interface GameSessionOptions {
  world: WorldAdapter;
  clockOptions?: GameClockOptions;
  snapshotThrottleMs?: number;
  initialLevels?: readonly unknown[];
  audioBackend?: AudioBackend;
  nowMs?: () => number;
}

export class GameSessionImpl implements StarRoamSession {
  public readonly events: EventBus;

  private readonly clock: GameClock;
  private readonly engine: GameEngine;
  private readonly snapshotThrottleMs: number;
  private readonly snapshotListeners = new Set<(snapshot: GameSessionSnapshot) => void>();

  private phase: Phase = 'loading';
  private levelId: string | null = null;
  private errorMessage: string | null = null;
  private loadGeneration = 0;
  private lastSnapshotEmitElapsedMs = -SNAPSHOT_THROTTLE_MS;

  public constructor(options: GameSessionOptions) {
    this.events = new EventBus();
    this.clock = new GameClock(options.clockOptions);
    this.snapshotThrottleMs = options.snapshotThrottleMs ?? SNAPSHOT_THROTTLE_MS;
    this.engine = new GameEngine(
      options.world,
      this.clock,
      this.events,
      {
        isSimulationActive: () => this.phase === 'playing',
        onTick: (elapsedMs) => {
          if (elapsedMs - this.lastSnapshotEmitElapsedMs >= this.snapshotThrottleMs) {
            this.lastSnapshotEmitElapsedMs = elapsedMs;
            this.notifySnapshot();
          }
        },
        onProgressChanged: () => {
          this.notifySnapshot();
        },
        onLevelCompleted: (fact) => {
          this.handleLevelCompleted(fact);
        },
        onGameplayFailurePrompt: () => {
          this.handleGameplayFailurePrompt();
        },
        onGamepadTogglePause: () => {
          if (this.phase === 'playing') {
            this.pause();
          } else if (this.phase === 'paused') {
            this.resume();
          }
        },
        onGamepadRestart: () => {
          if (this.phase === 'playing' || this.phase === 'paused') {
            void this.restart();
          }
        },
      },
      options.initialLevels,
      {
        audioBackend: options.audioBackend,
        nowMs: options.nowMs,
      },
    );
  }

  public getPhase(): Phase {
    return this.phase;
  }

  public getSnapshot(): GameSessionSnapshot {
    return {
      phase: this.phase,
      levelId: this.levelId,
      elapsedMs: Math.round(this.clock.getElapsedMs()),
      errorMessage: this.errorMessage,
      levelProgress: this.engine.getLevelProgressSnapshot(),
      scoreHud: this.engine.getScoreHudSnapshot(),
      abilityHud: this.engine.getAbilityHudSnapshot(),
      robotMessage: this.engine.getRobotMessage(),
      latestSplit: this.engine.getLatestSplit(),
      gamepadConnected: this.engine.isGamepadConnected(),
    };
  }

  public subscribeSnapshot(listener: (snapshot: GameSessionSnapshot) => void): () => void {
    if (this.phase === 'disposed') {
      return () => {};
    }
    this.snapshotListeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.snapshotListeners.delete(listener);
    };
  }

  public async load(levelId: string): Promise<void> {
    if (this.phase === 'disposed') {
      return;
    }

    const generation = ++this.loadGeneration;
    this.levelId = levelId;
    this.errorMessage = null;
    this.clock.pause();
    this.clock.reset();
    this.lastSnapshotEmitElapsedMs = -this.snapshotThrottleMs;

    if (this.phase !== 'loading') {
      this.transitionTo('loading');
    } else {
      this.notifySnapshot();
    }

    try {
      await this.engine.initializeAndLoad(levelId);
    } catch (err) {
      if (this.isDisposed() || generation !== this.loadGeneration) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : '3D 渲染或 Havok 物理初始化失败，请检查 WebGL2/WASM 支持后重试。';
      this.errorMessage = message;
      this.transitionTo('failed', message);
      this.events.emit('session:error', { message, recoverable: true });
      return;
    }

    if (this.isDisposed() || generation !== this.loadGeneration) {
      return;
    }

    this.transitionTo('ready');
  }

  public start(): void {
    if (this.phase !== 'ready') {
      return;
    }
    this.engine.setTitleOrbitMode(false);
    this.clock.resume();
    this.transitionTo('playing');
  }

  public pause(): void {
    if (this.phase !== 'playing') {
      return;
    }
    this.clock.pause();
    this.engine.clearInput();
    this.transitionTo('paused');
  }

  public resume(): void {
    if (this.phase !== 'paused') {
      return;
    }
    this.engine.clearInput();
    this.clock.resume();
    this.transitionTo('playing');
  }

  public async restart(): Promise<void> {
    if (this.phase === 'disposed') {
      return;
    }
    if (!this.levelId) {
      return;
    }

    if (!this.engine.isInitialized() || (this.phase === 'failed' && this.errorMessage !== null)) {
      await this.load(this.levelId);
      if (this.phase === 'ready') {
        this.start();
      }
      return;
    }

    this.clock.pause();
    this.engine.resetLevelEntities();
    this.lastSnapshotEmitElapsedMs = -this.snapshotThrottleMs;
    this.errorMessage = null;

    if (this.phase !== 'ready') {
      if (
        this.phase === 'playing' ||
        this.phase === 'paused' ||
        this.phase === 'completed' ||
        this.phase === 'failed'
      ) {
        this.transitionTo('loading');
        this.transitionTo('ready');
      }
    }
    this.start();
  }

  public continueFromCheckpoint(): void {
    if (this.phase !== 'failed' || this.errorMessage !== null) {
      return;
    }
    if (!this.engine.continueAfterFailure()) {
      return;
    }
    this.transitionTo('ready');
    this.start();
  }

  public setRespawnMode(mode: RespawnMode): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setRespawnMode(mode);
  }

  public getRespawnMode(): RespawnMode {
    return this.engine.getRespawnMode();
  }

  public async retry(): Promise<void> {
    if (this.phase === 'disposed') {
      return;
    }
    const targetLevel = this.levelId ?? DEFAULT_LEVEL_ID;
    await this.load(targetLevel);
  }

  public dispose(): void {
    if (this.phase === 'disposed') {
      return;
    }

    this.loadGeneration += 1;
    const previous = this.phase;
    this.phase = 'disposed';
    this.clock.pause();
    this.engine.dispose();

    this.events.emit('session:phase-changed', {
      previous,
      current: 'disposed',
    });
    this.notifySnapshot();
    this.snapshotListeners.clear();
    this.events.clear();
  }

  public registerLevel(rawConfig: unknown): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.registerLevel(rawConfig);
  }

  public listLevelIds(): string[] {
    return this.engine.listLevelIds();
  }

  public getLevelCatalog(): LevelCatalogItem[] {
    return this.engine.getLevelCatalog();
  }

  public setTouchMove(x: number, z: number): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setTouchMove(x, z);
  }

  public setTouchJump(pressed: boolean): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setTouchJump(pressed);
  }

  public setTouchDash(pressed: boolean): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setTouchDash(pressed);
  }

  public setCameraPreset(preset: CameraPresetId): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setCameraPreset(preset);
  }

  public setTouchSensitivity(sensitivity: number): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setTouchSensitivity(sensitivity);
  }

  public setTitleOrbitMode(active: boolean): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setTitleOrbitMode(active);
  }

  public setGhostPlayback(ghost: LevelGhostRecord | null): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setGhostPlayback(ghost);
  }

  public getLastCompletedGhost(): LevelGhostRecord | null {
    return this.engine.getLastCompletedGhost();
  }

  public clearInput(): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.clearInput();
  }

  public setQualityPreset(preset: QualityPreset): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setQualityPreset(preset);
  }

  public setReducedMotion(reduced: boolean): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setReducedMotion(reduced);
  }

  public setBallSkin(skinId: string): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setBallSkin(skinId);
  }

  public setGuardrailAssist(enabled: boolean): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setGuardrailAssist(enabled);
  }

  public unlockAudio(): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.unlockAudio();
  }

  public playUiClick(): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.playUiClick();
  }

  public setAudioSettings(settings: Partial<AudioSettings>): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setAudioSettings(settings);
  }

  public setFeedbackSettings(settings: Partial<FeedbackSettings>): void {
    if (this.isDisposed()) {
      return;
    }
    this.engine.setFeedbackSettings(settings);
  }

  public getDiagnostics(): SessionDiagnostics {
    return {
      phase: this.phase,
      stepCount: this.clock.getStepCount(),
      elapsedMs: Math.round(this.clock.getElapsedMs()),
      eventListenerCount: this.events.getListenerCount(),
      domListenerCount: this.engine.getDomListenerCount(),
      inputListenerCount: this.engine.getInputListenerCount(),
      respawnCount: this.engine.getRespawnCount(),
      horizontalSpeed: this.engine.getLastHorizontalSpeed(),
      input: this.engine.getInputSnapshot(),
      cameraPosition: this.engine.getCameraPosition(),
      ball: this.engine.getBallTelemetry(),
      levelProgress: this.engine.getLevelProgressSnapshot(),
      scoreHud: this.engine.getScoreHudSnapshot(),
      levelEntities: this.engine.getLevelEntityCounts(),
      assets: this.engine.getAssetLoadSummary(),
      qualityPreset: this.engine.getQualityPreset(),
      reducedMotion: this.engine.getReducedMotion(),
      skinId: this.engine.getBallSkinId(),
      audio: this.engine.getAudioDiagnostics(),
      emotion: this.engine.getEmotionDiagnostics(),
      lifecycle: getWorldLifecycleCounters(),
      performance: this.engine.getPerformanceSnapshot(),
      gamepadConnected: this.engine.isGamepadConnected(),
      ghostActive: this.engine.isGhostActive(),
      guardrailAssist: this.engine.getGuardrailAssist(),
      cameraPreset: this.engine.getCameraPreset(),
      musicTheme: this.engine.getMusicTheme(),
      dashReady: this.engine.isDashReady(),
      shieldActive: this.engine.isShieldActive(),
      magnetRemainingMs: this.engine.getMagnetRemainingMs(),
    };
  }

  private handleGameplayFailurePrompt(): void {
    if (this.phase !== 'playing') {
      return;
    }
    this.clock.pause();
    this.engine.clearInput();
    this.errorMessage = null;
    this.transitionTo('failed');
  }

  private handleLevelCompleted(fact: LevelCompletionFact): void {
    if (this.phase !== 'playing') {
      return;
    }
    this.clock.pause();
    this.engine.clearInput();
    this.transitionTo('completed');
    this.events.emit('level:completed', fact);
  }

  private isDisposed(): boolean {
    return this.phase === 'disposed';
  }

  private transitionTo(next: Phase, error?: string): void {
    const previous = this.phase;
    if (previous === next) {
      return;
    }
    if (!VALID_TRANSITIONS[previous].has(next)) {
      throw new Error(`Invalid GameSession phase transition: ${previous} -> ${next}`);
    }
    this.phase = next;
    this.engine.setGameplayAudioActive(next === 'playing');
    this.events.emit('session:phase-changed', {
      previous,
      current: next,
      ...(error ? { error } : {}),
    });
    this.notifySnapshot();
  }

  private notifySnapshot(): void {
    const snapshot = this.getSnapshot();
    for (const listener of Array.from(this.snapshotListeners)) {
      listener(snapshot);
    }
  }
}
