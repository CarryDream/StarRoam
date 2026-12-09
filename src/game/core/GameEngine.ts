import { BUILTIN_LEVEL_CONFIGS } from '@/content/levels';
import { WebAudioBackend } from '@/game/adapters';
import {
  DEFAULT_BALL_SKIN_ID,
  DEFAULT_CAMERA_PRESET,
  DEFAULT_PLAYER_PHYSICS_CONFIG,
  resolveBallSkinPreset,
  type AbilityHudSnapshot,
  type AssetLoadSummary,
  type AudioBackend,
  type AudioDiagnostics,
  type AudioSettings,
  type BallTelemetry,
  type CameraPresetId,
  type CheckpointSplitSnapshot,
  type EmotionDiagnostics,
  type FailureSummary,
  type FeedbackSettings,
  type GroundContact,
  type InputFrame,
  type LevelCatalogItem,
  type LevelEntityCounts,
  type LevelGhostRecord,
  type LevelProgressSnapshot,
  type MusicThemeId,
  type PerformanceTelemetrySnapshot,
  type QualityPreset,
  type RespawnMode,
  type RobotMessage,
  type ScoreHudSnapshot,
  type Vec3,
  type WorldAdapter,
} from '@/game/contracts';
import {
  AudioManager,
  EffectManager,
  EmotionManager,
  HapticsController,
} from '@/game/feedback';
import { resolveMusicThemeForLevel } from '@/game/feedback/AudioManager';
import {
  CameraFollowController,
  GhostRecorder,
  InputSystem,
  LevelManager,
  PlayerController,
  ScoreManager,
  evaluateLaserState,
  type LaserPhase,
  type LevelCompletionFact,
} from '@/game/systems';
import { GameClock } from './Clock';
import { EventBus } from './EventBus';
import { PerformanceMonitor } from './performanceTelemetry';

export interface GameEngineCallbacks {
  isSimulationActive: () => boolean;
  onTick?: (elapsedMs: number) => void;
  onProgressChanged?: () => void;
  onLevelCompleted?: (fact: LevelCompletionFact) => void;
  onGameplayFailurePrompt?: (summary: FailureSummary) => void;
  onGamepadTogglePause?: () => void;
  onGamepadRestart?: () => void;
}

export interface GameEngineFeedbackOptions {
  audioBackend?: AudioBackend;
  nowMs?: () => number;
}

const LANDING_IMPACT_THRESHOLD = 0.6;
const LASER_WARN_AUDIBLE_RADIUS_M = 18;
const LASER_WARN_COOLDOWN_MS = 250;

function readMonotonicNowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function resolveEngineMusicTheme(levelId: string): MusicThemeId {
  const normalized = levelId.trim().toLowerCase();
  if (normalized.startsWith('endless-hyperway')) {
    return 'hyperway';
  }
  if (normalized.startsWith('endless-crystal')) {
    return 'crystal';
  }
  if (normalized.startsWith('endless-zerog')) {
    return 'zerog';
  }
  if (normalized.startsWith('endless-orbit')) {
    return 'orbit';
  }
  return resolveMusicThemeForLevel(levelId);
}

/**
 * 引擎核心协调器（P4 接入事件驱动 ComboManager / ScoreManager 与失败/通关结算）：
 * - 统一管理 WorldAdapter 生命周期、DOM 与输入解绑、固定 60Hz 物理驱动
 * - 暂停/后台自动冻结游戏时钟与连击窗口，死亡清零连击并保留已收集金币与得分
 */
export class GameEngine {
  private readonly world: WorldAdapter;
  private readonly clock: GameClock;
  private readonly events: EventBus;
  private readonly callbacks: GameEngineCallbacks;
  private readonly inputSystem: InputSystem;
  private readonly playerController: PlayerController;
  private readonly cameraController: CameraFollowController;
  private readonly levelManager: LevelManager;
  private readonly scoreManager: ScoreManager;
  private readonly audioManager: AudioManager;
  private readonly haptics: HapticsController;
  private readonly emotionManager: EmotionManager;
  private readonly effectManager: EffectManager;
  private readonly ghostRecorder = new GhostRecorder();
  private readonly performanceMonitor = new PerformanceMonitor();
  private readonly sessionBestScores = new Map<string, number>();
  private readonly laserPhases = new Map<string, LaserPhase>();

  private initialized = false;
  private initializingPromise: Promise<void> | null = null;
  private loopRunning = false;
  private disposed = false;
  private domCleanups: Array<() => void> = [];
  private wasGrounded = false;
  private previousVelocityY = 0;
  private respawnCount = 0;
  private lastHorizontalSpeed = 0;
  private lastCollisionEventMs = -1000;
  private lastRailGrazeEventMs = -1000;
  private lastLaserWarnEventMs = -LASER_WARN_COOLDOWN_MS;
  private bumperBonusScore = 0;
  private lastBumperBonusGain = 0;
  private lastGainWasBonus = false;
  private respawnMode: RespawnMode = 'auto';
  private qualityPreset: QualityPreset = 'high';
  private reducedMotion = false;
  private skinId: string = DEFAULT_BALL_SKIN_ID;
  private guardrailAssist = false;
  private cameraPreset: CameraPresetId = DEFAULT_CAMERA_PRESET;
  private musicTheme: MusicThemeId = 'orbit';
  private activeLevelId: string | null = null;
  private titleOrbitMode = false;
  private lastReportedGamepadConnected = false;

  public constructor(
    world: WorldAdapter,
    clock: GameClock,
    events: EventBus,
    callbacks: GameEngineCallbacks,
    initialLevels: readonly unknown[] = BUILTIN_LEVEL_CONFIGS,
    feedbackOptions: GameEngineFeedbackOptions = {},
  ) {
    this.world = world;
    this.clock = clock;
    this.events = events;
    this.callbacks = callbacks;
    this.inputSystem = new InputSystem({
      gamepadCallbacks: {
        onTogglePause: () => {
          this.callbacks.onGamepadTogglePause?.();
        },
        onRestart: () => {
          this.callbacks.onGamepadRestart?.();
        },
      },
    });
    this.playerController = new PlayerController();
    this.cameraController = new CameraFollowController();
    this.levelManager = new LevelManager(initialLevels);
    this.scoreManager = new ScoreManager(events);

    this.audioManager = new AudioManager({
      backend: feedbackOptions.audioBackend ?? new WebAudioBackend(),
      nowMs: feedbackOptions.nowMs,
    });
    this.haptics = new HapticsController();
    this.emotionManager = new EmotionManager({
      events,
      nowMs: feedbackOptions.nowMs,
      onMessageChanged: () => {
        this.callbacks.onProgressChanged?.();
      },
      onVoiceCue: (mood) => {
        this.audioManager.playVoiceCue(mood);
      },
    });
    this.effectManager = new EffectManager({
      events,
      audio: this.audioManager,
      haptics: this.haptics,
      onComboVisual: (count, multiplier) => {
        this.world.triggerComboVisual?.(count, multiplier);
      },
    });
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public getDomListenerCount(): number {
    return this.domCleanups.length;
  }

  public getInputListenerCount(): number {
    return this.inputSystem.getAttachedListenerCount();
  }

  public getRespawnCount(): number {
    return this.respawnCount;
  }

  public getLastHorizontalSpeed(): number {
    return Number(this.lastHorizontalSpeed.toFixed(3));
  }

  public getInputSnapshot(): InputFrame {
    return this.inputSystem.peekFrame();
  }

  public getCameraPosition(): Vec3 {
    const pos = this.cameraController.getCurrentPose().position;
    return [
      Number(pos[0].toFixed(3)),
      Number(pos[1].toFixed(3)),
      Number(pos[2].toFixed(3)),
    ];
  }

  public setRespawnMode(mode: RespawnMode): void {
    this.respawnMode = mode;
  }

  public getRespawnMode(): RespawnMode {
    return this.respawnMode;
  }

  public registerLevel(rawConfig: unknown): void {
    this.levelManager.registerLevel(rawConfig);
  }

  public listLevelIds(): string[] {
    return this.levelManager.listLevelIds();
  }

  public getLevelCatalog(): LevelCatalogItem[] {
    return this.levelManager.getLevelCatalog();
  }

  public getLevelProgressSnapshot(): LevelProgressSnapshot | null {
    return this.levelManager.getProgressSnapshot();
  }

  public getScoreHudSnapshot(): ScoreHudSnapshot {
    const base = this.scoreManager.getHudSnapshot();
    if (this.bumperBonusScore <= 0) {
      return base;
    }
    const totalScore = base.score + this.bumperBonusScore;
    return {
      ...base,
      score: totalScore,
      lastGain: this.lastGainWasBonus ? this.lastBumperBonusGain : base.lastGain,
      settlement: base.settlement
        ? {
            ...base.settlement,
            score: base.settlement.score + this.bumperBonusScore,
            isNewRecord:
              base.settlement.previousRecord !== null &&
              base.settlement.score + this.bumperBonusScore > base.settlement.previousRecord,
          }
        : null,
      failureSummary: base.failureSummary
        ? {
            ...base.failureSummary,
            score: base.failureSummary.score + this.bumperBonusScore,
          }
        : null,
    };
  }

  public getLevelEntityCounts(): LevelEntityCounts {
    if (!this.initialized || this.disposed || !this.world.getLevelEntityCounts) {
      return { meshes: 0, bodies: 0 };
    }
    return this.world.getLevelEntityCounts();
  }

  public setTouchMove(x: number, z: number): void {
    if (this.disposed) {
      return;
    }
    this.inputSystem.setTouchMove(x, z);
  }

  public setTouchJump(pressed: boolean): void {
    if (this.disposed) {
      return;
    }
    this.inputSystem.setTouchJump(pressed);
  }

  public setTouchDash(pressed: boolean): void {
    if (this.disposed) {
      return;
    }
    this.inputSystem.setTouchDash(pressed);
  }

  public setCameraPreset(preset: CameraPresetId): void {
    if (this.disposed) {
      return;
    }
    this.cameraPreset = preset;
    this.cameraController.setPreset(preset);
    if (this.initialized && !this.callbacks.isSimulationActive()) {
      this.snapCameraToBall();
      this.world.renderFrame();
    }
    this.callbacks.onProgressChanged?.();
  }

  public getCameraPreset(): CameraPresetId {
    return this.cameraPreset;
  }

  public getMusicTheme(): MusicThemeId {
    return this.musicTheme;
  }

  public isDashReady(): boolean {
    return this.playerController.isDashReady();
  }

  public isShieldActive(): boolean {
    return this.levelManager.isShieldActive();
  }

  public getMagnetRemainingMs(): number {
    return this.levelManager.getMagnetRemainingMs();
  }

  public getAbilityHudSnapshot(): AbilityHudSnapshot {
    return {
      speedMps: Number(this.lastHorizontalSpeed.toFixed(1)),
      boostActive:
        this.playerController.getBoostRemainingMs() > 0 || this.playerController.isDashActive(),
      dashCooldownRatio: this.playerController.getDashCooldownRatio(),
      dashReady: this.playerController.isDashReady(),
      magnetRemainingMs: this.levelManager.getMagnetRemainingMs(),
      shieldActive: this.levelManager.isShieldActive(),
      cameraPreset: this.cameraPreset,
    };
  }

  public setTouchSensitivity(sensitivity: number): void {
    if (this.disposed) {
      return;
    }
    this.inputSystem.setTouchSensitivity(sensitivity);
  }

  public isGamepadConnected(): boolean {
    if (this.disposed) {
      return false;
    }
    return this.inputSystem.isGamepadConnected();
  }

  public setTitleOrbitMode(active: boolean): void {
    if (this.disposed) {
      return;
    }
    const next = Boolean(active);
    if (this.titleOrbitMode === next) {
      return;
    }
    this.titleOrbitMode = next;
    this.world.setTitleOrbitMode?.(next);
  }

  public setGhostPlayback(ghost: LevelGhostRecord | null): void {
    if (this.disposed) {
      return;
    }
    this.ghostRecorder.setPlaybackGhost(ghost);
    if (!this.ghostRecorder.hasPlaybackGhost()) {
      this.world.setGhostPose?.(null);
    } else if (this.initialized && this.callbacks.isSimulationActive()) {
      this.world.setGhostPose?.(
        this.ghostRecorder.samplePlaybackPosition(this.clock.getElapsedMs()),
      );
    }
  }

  public isGhostActive(): boolean {
    return this.ghostRecorder.hasPlaybackGhost();
  }

  public getLatestSplit(): CheckpointSplitSnapshot | null {
    return this.ghostRecorder.getLatestSplit();
  }

  public getLastCompletedGhost(): LevelGhostRecord | null {
    return this.ghostRecorder.getLastCompletedGhost();
  }

  public clearInput(): void {
    this.inputSystem.clear();
  }

  public setQualityPreset(preset: QualityPreset): void {
    if (this.disposed) {
      return;
    }
    this.qualityPreset = preset;
    this.world.setQualityPreset?.(preset);
  }

  public getQualityPreset(): QualityPreset {
    return this.qualityPreset;
  }

  public setReducedMotion(reduced: boolean): void {
    if (this.disposed) {
      return;
    }
    this.reducedMotion = reduced;
    this.effectManager.setReducedMotion(reduced);
    this.world.setReducedMotion?.(reduced);
  }

  public getReducedMotion(): boolean {
    return this.reducedMotion;
  }

  public unlockAudio(): void {
    if (this.disposed) {
      return;
    }
    this.audioManager.unlock();
  }

  public playUiClick(): void {
    if (this.disposed) {
      return;
    }
    this.audioManager.unlock();
    this.audioManager.playSfx('button');
  }

  public setAudioSettings(partial: Partial<AudioSettings>): void {
    if (this.disposed) {
      return;
    }
    this.audioManager.updateSettings(partial);
    if (partial.voiceEnabled !== undefined) {
      this.emotionManager.setVoiceEnabled(partial.voiceEnabled);
    }
  }

  public setFeedbackSettings(partial: Partial<FeedbackSettings>): void {
    if (this.disposed) {
      return;
    }
    if (partial.screenShakeEnabled !== undefined) {
      this.effectManager.setScreenShakeEnabled(partial.screenShakeEnabled);
    }
    if (partial.hapticsEnabled !== undefined) {
      this.haptics.setEnabled(partial.hapticsEnabled);
    }
    if (partial.locale !== undefined) {
      this.emotionManager.setLocale(partial.locale);
    }
  }

  public setGameplayAudioActive(active: boolean): void {
    if (this.disposed) {
      return;
    }
    this.audioManager.setGameplayActive(active);
  }

  public getRobotMessage(): RobotMessage | null {
    return this.emotionManager.getActiveMessage();
  }

  public getAudioDiagnostics(): AudioDiagnostics {
    return this.audioManager.getDiagnostics();
  }

  public getEmotionDiagnostics(): EmotionDiagnostics {
    return this.emotionManager.getDiagnostics();
  }

  public getPerformanceSnapshot(): PerformanceTelemetrySnapshot {
    return this.performanceMonitor.getSnapshot();
  }

  public setBallSkin(skinId: string): void {
    if (this.disposed) {
      return;
    }
    const resolved = resolveBallSkinPreset(skinId);
    this.skinId = resolved.id;
    this.world.setBallSkin?.(resolved.id);
  }

  public getBallSkinId(): string {
    return this.skinId;
  }

  public setGuardrailAssist(enabled: boolean): void {
    if (this.disposed) {
      return;
    }
    const next = Boolean(enabled);
    if (this.guardrailAssist === next) {
      return;
    }
    this.guardrailAssist = next;
    this.world.setGuardrailAssist?.(next);
  }

  public getGuardrailAssist(): boolean {
    return this.guardrailAssist;
  }

  public getAssetLoadSummary(): AssetLoadSummary {
    if (!this.initialized || this.disposed || !this.world.getAssetLoadSummary) {
      return { loadedIds: [], fallbackIds: [], missingCount: 0 };
    }
    return this.world.getAssetLoadSummary();
  }

  public async initializeAndLoad(levelId: string): Promise<void> {
    if (this.disposed) {
      return;
    }

    const loadStartMs = readMonotonicNowMs();

    const hasConfiguredLevel = this.levelManager.hasLevel(levelId);
    if (!hasConfiguredLevel && this.world.loadLevelConfig) {
      this.levelManager.getLevel(levelId);
    }

    if (!this.initialized) {
      if (!this.initializingPromise) {
        this.initializingPromise = this.world.init().finally(() => {
          this.initializingPromise = null;
        });
      }

      await this.initializingPromise;

      if (this.disposed) {
        this.world.dispose();
        return;
      }

      this.initialized = true;
      this.world.setQualityPreset?.(this.qualityPreset);
      this.world.setReducedMotion?.(this.reducedMotion);
      this.world.setBallSkin?.(this.skinId);
      this.world.setGuardrailAssist?.(this.guardrailAssist);
      this.bindDomListeners();
      this.inputSystem.attach();
      this.audioManager.attachUserUnlockListeners();
    }

    const levelSwitched = this.activeLevelId !== null && this.activeLevelId !== levelId;
    this.activeLevelId = levelId;
    this.musicTheme = resolveEngineMusicTheme(levelId);
    this.audioManager.setMusicTheme(this.musicTheme);
    this.audioManager.setMusicIntensity(0);
    this.effectManager.resetComboState();
    this.emotionManager.resetForLevel(levelSwitched);

    if (hasConfiguredLevel) {
      const level = this.levelManager.activateLevel(levelId);
      this.scoreManager.configureLevel({
        levelId: level.id,
        levelName: level.name ?? level.id,
        totalCoins: level.coins.length,
        parSeconds: level.parSeconds,
        comboWindowMs: level.comboWindowMs,
        previousRecord: this.sessionBestScores.get(level.id) ?? null,
      });
      if (this.world.loadLevelConfig) {
        await this.world.loadLevelConfig(level);
      } else {
        await this.world.loadLevel(levelId);
      }
    } else {
      this.scoreManager.configureLevel({
        levelId,
        levelName: levelId,
        totalCoins: 0,
        parSeconds: 60,
        previousRecord: this.sessionBestScores.get(levelId) ?? null,
      });
      await this.world.loadLevel(levelId);
    }

    if (this.disposed) {
      return;
    }

    this.clock.reset();
    this.ghostRecorder.resetRun();
    this.world.setGhostPose?.(null);
    this.respawnCount = 0;
    this.lastHorizontalSpeed = 0;
    this.lastCollisionEventMs = -1000;
    this.lastRailGrazeEventMs = -1000;
    this.bumperBonusScore = 0;
    this.lastBumperBonusGain = 0;
    this.lastGainWasBonus = false;
    this.resetLaserPhaseTracker();
    this.playerController.reset();
    this.inputSystem.clear();
    this.world.syncBallPowerupAuras?.(false, false);
    this.resetLandingTracker();
    this.snapCameraToBall();
    this.world.setTitleOrbitMode?.(this.titleOrbitMode);
    this.ensureRenderLoop();
    this.world.renderFrame();

    const loadElapsedMs = Math.max(0, readMonotonicNowMs() - loadStartMs);
    this.performanceMonitor.recordLoadDuration(loadElapsedMs, levelSwitched);
  }

  public resetLevelEntities(): void {
    if (!this.initialized || this.disposed) {
      return;
    }
    const activeId = this.levelManager.getActiveLevel()?.id;
    this.levelManager.resetForRestart();
    this.scoreManager.resetForRestart(
      activeId ? (this.sessionBestScores.get(activeId) ?? null) : null,
    );
    this.effectManager.resetComboState();
    this.emotionManager.resetForLevel(false);
    this.audioManager.setRollingState(0, false);
    this.audioManager.setMusicIntensity(0);
    this.cameraController.setShakeOffset([0, 0, 0]);
    this.world.resetEntities();
    this.world.syncBallPowerupAuras?.(false, false);
    this.clock.reset();
    this.ghostRecorder.resetRun();
    this.world.setGhostPose?.(null);
    this.respawnCount = 0;
    this.lastHorizontalSpeed = 0;
    this.lastCollisionEventMs = -1000;
    this.lastRailGrazeEventMs = -1000;
    this.bumperBonusScore = 0;
    this.lastBumperBonusGain = 0;
    this.lastGainWasBonus = false;
    this.resetLaserPhaseTracker();
    this.playerController.reset();
    this.inputSystem.clear();
    this.world.syncBallPowerupAuras?.(false, false);
    this.resetLandingTracker();
    this.snapCameraToBall();
    this.world.renderFrame();
  }

  public continueAfterFailure(): boolean {
    if (!this.initialized || this.disposed || !this.scoreManager.getFailureSummary()) {
      return false;
    }
    this.scoreManager.clearFailureSummary();
    this.respawnPlayer();
    this.world.renderFrame();
    return true;
  }

  public getBallTelemetry(): BallTelemetry {
    if (!this.initialized || this.disposed) {
      return {
        position: [0, 0, 0],
        linearVelocity: [0, 0, 0],
        grounded: false,
      };
    }
    return this.world.getBallTelemetry();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.clock.pause();
    this.inputSystem.detach();
    this.unbindDomListeners();
    this.effectManager.dispose();
    this.emotionManager.dispose();
    this.audioManager.dispose();
    this.haptics.cancel();
    this.laserPhases.clear();

    if (this.loopRunning) {
      this.world.stopLoop();
      this.loopRunning = false;
    }

    this.world.dispose();
    this.initialized = false;
  }

  private handlePlayerFailure(reason: 'fall' | 'hazard', position: Vec3): void {
    this.levelManager.recordFailure();
    const progress = this.levelManager.getActiveLevel()
      ? this.levelManager.computeProgress(position)
      : Math.max(0, Math.min(1, (position[2] + 6) / 36));
    const activeCheckpointId =
      this.levelManager.getProgressSnapshot()?.activeCheckpointId ?? null;

    const summary = this.scoreManager.recordPlayerFailed({
      reason,
      progress,
      activeCheckpointId,
    });

    this.audioManager.setRollingState(0, false);
    this.events.emit('player:failed', {
      reason,
      progress: Number(progress.toFixed(3)),
    });

    if (this.respawnMode === 'prompt' && summary) {
      this.callbacks.onGameplayFailurePrompt?.(summary);
    } else {
      this.scoreManager.clearFailureSummary();
      this.respawnPlayer();
    }
  }

  private respawnPlayer(): void {
    const spawn = this.levelManager.getActiveLevel()
      ? this.levelManager.getActiveRespawnPosition()
      : (this.world.getSpawnPosition?.() ?? [0, 1.5, 0]);

    if (this.world.teleportBall) {
      this.world.teleportBall(spawn);
    } else {
      this.world.resetEntities();
    }

    this.respawnCount += 1;
    this.lastHorizontalSpeed = 0;
    this.playerController.reset();
    this.inputSystem.clear();
    const restoredCoins = this.levelManager.resetPowerupsForRespawn();
    for (const coin of restoredCoins) {
      this.world.setCoinVisualPosition?.(coin.id, coin.position);
    }
    this.world.resetPowerups?.();
    this.world.syncBallPowerupAuras?.(false, false);
    this.audioManager.setMusicIntensity(0);
    for (const platformId of this.levelManager.resetCollapsingPlatforms()) {
      this.world.syncCollapsingPlatform?.(platformId, 'solid', 0);
    }
    this.resetLandingTracker();
    this.snapCameraToBall();

    this.events.emit('player:respawned', {
      position: [...spawn],
      respawnCount: this.respawnCount,
    });
    this.callbacks.onProgressChanged?.();
  }

  private snapCameraToBall(): void {
    const telemetry = this.world.getBallTelemetry();
    const pose = this.cameraController.snapTo(
      telemetry.position,
      this.world.castCameraRay ? (from, to) => this.world.castCameraRay!(from, to) : undefined,
    );
    this.world.setCameraPose?.(pose);
  }

  private resetLandingTracker(): void {
    const telemetry = this.world.getBallTelemetry();
    this.wasGrounded = telemetry.grounded;
    this.previousVelocityY = telemetry.linearVelocity[1];
  }

  private resetLaserPhaseTracker(): void {
    this.laserPhases.clear();
    this.lastLaserWarnEventMs = -LASER_WARN_COOLDOWN_MS;
    const level = this.levelManager.getActiveLevel();
    if (!level) {
      return;
    }
    for (const obstacle of level.obstacles) {
      if (obstacle.type === 'laser') {
        this.laserPhases.set(obstacle.id, evaluateLaserState(obstacle, 0).phase);
      }
    }
  }

  private updateLaserWarningAudio(ballPosition: Vec3, elapsedMs: number): void {
    const level = this.levelManager.getActiveLevel();
    if (!level || level.obstacles.length === 0) {
      return;
    }

    const elapsedSec = elapsedMs / 1000;
    let closestWarningDist = Number.POSITIVE_INFINITY;

    for (const obstacle of level.obstacles) {
      if (obstacle.type !== 'laser') {
        continue;
      }
      const nextPhase = evaluateLaserState(obstacle, elapsedSec).phase;
      const prevPhase = this.laserPhases.get(obstacle.id);
      this.laserPhases.set(obstacle.id, nextPhase);

      if (prevPhase === 'off' && nextPhase === 'warning') {
        const dist = Math.hypot(
          ballPosition[0] - obstacle.position[0],
          ballPosition[1] - obstacle.position[1],
          ballPosition[2] - obstacle.position[2],
        );
        if (dist <= LASER_WARN_AUDIBLE_RADIUS_M && dist < closestWarningDist) {
          closestWarningDist = dist;
        }
      }
    }

    if (
      closestWarningDist <= LASER_WARN_AUDIBLE_RADIUS_M &&
      elapsedMs - this.lastLaserWarnEventMs >= LASER_WARN_COOLDOWN_MS
    ) {
      const proximity = 1 - closestWarningDist / LASER_WARN_AUDIBLE_RADIUS_M;
      const volumeScale = Number((0.35 + proximity * 0.55).toFixed(3));
      if (this.audioManager.playSfx('laser-warn', { volumeScale })) {
        this.lastLaserWarnEventMs = elapsedMs;
      }
    }
  }

  private ensureRenderLoop(): void {
    if (this.loopRunning || this.disposed) {
      return;
    }
    this.loopRunning = true;
    this.world.startLoop((rawDeltaMs) => {
      if (this.disposed) {
        return;
      }

      const simActiveBeforePoll = this.callbacks.isSimulationActive();
      const gamepadNowConnected = this.inputSystem.pollGamepad({
        triggerActions: true,
        captureJump: simActiveBeforePoll,
        captureDash: simActiveBeforePoll,
      });
      if (gamepadNowConnected !== this.lastReportedGamepadConnected) {
        this.lastReportedGamepadConnected = gamepadNowConnected;
        this.callbacks.onProgressChanged?.();
      }

      if (simActiveBeforePoll && this.callbacks.isSimulationActive()) {
        const steps = this.clock.advance(rawDeltaMs, (fixedStepSec) => {
          this.stepSimulation(fixedStepSec);
        });
        if (steps > 0) {
          this.callbacks.onTick?.(this.clock.getElapsedMs());
        }
      }

      if (!this.clock.isHidden()) {
        this.performanceMonitor.recordFrame(rawDeltaMs);
        this.world.renderFrame();
      }
    });
  }

  private stepSimulation(fixedStepSec: number): void {
    if (!this.callbacks.isSimulationActive()) {
      return;
    }

    // 1. 仅在游戏模拟推进时消耗连击窗口并更新音频压低/机器人提示生命周期
    this.audioManager.tick();
    this.emotionManager.tick();
    const comboExpired = this.scoreManager.tick(fixedStepSec * 1000);
    if (comboExpired) {
      this.callbacks.onProgressChanged?.();
    }

    const input = this.inputSystem.sampleFrame();
    const ballBefore = this.world.getBallTelemetry();
    const ground: GroundContact = this.world.getGroundContact
      ? this.world.getGroundContact()
      : {
          grounded: ballBefore.grounded,
          normal: [0, 1, 0],
          distance: ballBefore.grounded
            ? DEFAULT_PLAYER_PHYSICS_CONFIG.ballRadius
            : Number.POSITIVE_INFINITY,
        };
    const fallY = this.levelManager.getActiveLevel()
      ? this.levelManager.getFallY()
      : (this.world.getFallY?.() ?? DEFAULT_PLAYER_PHYSICS_CONFIG.fallY);

    const stepResult = this.playerController.step(ballBefore, ground, input, fixedStepSec, fallY);
    this.lastHorizontalSpeed = stepResult.horizontalSpeed;

    if (stepResult.fell) {
      this.handlePlayerFailure('fall', ballBefore.position);
      return;
    }

    if (this.world.applyBallImpulse) {
      this.world.applyBallImpulse(stepResult.impulse);
    }

    let progressDirty = false;

    if (stepResult.jumped) {
      this.events.emit('player:jump', {
        timeMs: Math.round(this.clock.getElapsedMs()),
      });
    }

    if (stepResult.dashed) {
      const dashDir = stepResult.dashDirection ?? [0, 1];
      this.world.triggerDashEffect?.(ballBefore.position, dashDir);
      this.events.emit('player:dash', {
        position: [...ballBefore.position],
        direction: [...dashDir],
        speed: Number(stepResult.horizontalSpeed.toFixed(3)),
        timeMs: Math.round(this.clock.getElapsedMs()),
      });
      progressDirty = true;
    }

    this.world.updateLevelEntities?.(this.clock.getElapsedMs() / 1000);

    const expectedVx =
      ballBefore.linearVelocity[0] + stepResult.impulse[0] / this.playerController.config.mass;
    const expectedVz =
      ballBefore.linearVelocity[2] + stepResult.impulse[2] / this.playerController.config.mass;

    this.world.stepPhysics(fixedStepSec);
    this.checkLandingTransition();

    const ballAfter = this.world.getBallTelemetry();
    this.lastHorizontalSpeed = Math.hypot(
      ballAfter.linearVelocity[0],
      ballAfter.linearVelocity[2],
    );

    // 真实旋转障碍/硬碰壁速度突变检测（在 evaluateStep 后排除弹射柱本身触发，避免重复撞击音）
    const shockDelta = Math.hypot(
      ballAfter.linearVelocity[0] - expectedVx,
      ballAfter.linearVelocity[2] - expectedVz,
    );
    const nowElapsedMs = this.clock.getElapsedMs();
    this.ghostRecorder.recordSample(nowElapsedMs, ballAfter.position);
    this.world.setGhostPose?.(this.ghostRecorder.samplePlaybackPosition(nowElapsedMs));

    const evalResult = this.levelManager.evaluateStep(
      ballAfter.position,
      this.playerController.config.ballRadius,
      nowElapsedMs,
      ballAfter.linearVelocity,
      fixedStepSec,
    );

    if (evalResult.hazardHit) {
      this.world.triggerHazardEffect?.(evalResult.hazardHit.position);
      this.handlePlayerFailure('hazard', ballAfter.position);
      return;
    }

    for (const powerup of evalResult.collectedPowerups) {
      progressDirty = true;
      this.world.markPowerupCollected?.(powerup.id);
      this.world.triggerPowerupEffect?.(powerup.type, powerup.position);
      this.events.emit('powerup:collected', powerup);
    }

    for (const pulled of evalResult.pulledCoins) {
      this.world.setCoinVisualPosition?.(pulled.id, pulled.position);
    }

    if (evalResult.shieldAbsorbed) {
      progressDirty = true;
      this.world.triggerShieldBreakEffect?.(evalResult.shieldAbsorbed.position);
      this.events.emit('shield:absorbed', {
        obstacleId: evalResult.shieldAbsorbed.obstacleId,
        position: evalResult.shieldAbsorbed.position,
        graceSec: evalResult.shieldAbsorbed.graceSec,
        timeMs: evalResult.shieldAbsorbed.timeMs,
      });
    }

    this.world.syncBallPowerupAuras?.(
      this.levelManager.getMagnetRemainingMs() > 0,
      this.levelManager.isShieldActive(),
    );

    for (const upd of evalResult.collapsingUpdates) {
      this.world.syncCollapsingPlatform?.(upd.id, upd.phase, upd.phaseProgress);
      if (upd.transitionedTo) {
        this.events.emit('platform:collapsing', {
          id: upd.id,
          phase: upd.transitionedTo,
          position: upd.position,
        });
      }
    }

    if (evalResult.boostPadTrigger) {
      const boost = evalResult.boostPadTrigger;
      const mass = this.playerController.config.mass;
      const dvx = boost.targetVelocityXZ[0] - ballAfter.linearVelocity[0];
      const dvz = boost.targetVelocityXZ[1] - ballAfter.linearVelocity[2];
      this.world.applyBallImpulse?.([dvx * mass, 0, dvz * mass]);
      const boostedSpeed = Math.max(
        boost.boostSpeed,
        Math.hypot(boost.targetVelocityXZ[0], boost.targetVelocityXZ[1]),
      );
      this.playerController.activateSpeedBoost(boostedSpeed, boost.durationSec);
      this.lastHorizontalSpeed = boostedSpeed;
      this.world.triggerBoostPadEffect?.(boost.id, boost.position, boost.direction);
      this.events.emit('pad:boost', {
        id: boost.id,
        position: boost.position,
        direction: boost.direction,
        boostSpeed: boost.boostSpeed,
        durationSec: boost.durationSec,
      });
    }

    if (evalResult.jumpPadTrigger) {
      const jump = evalResult.jumpPadTrigger;
      const mass = this.playerController.config.mass;
      const dvx = jump.targetVelocity[0] - ballAfter.linearVelocity[0];
      const dvy = jump.targetVelocity[1] - ballAfter.linearVelocity[1];
      const dvz = jump.targetVelocity[2] - ballAfter.linearVelocity[2];
      this.world.applyBallImpulse?.([dvx * mass, dvy * mass, dvz * mass]);
      const launchHorizSpeed = Math.hypot(jump.targetVelocity[0], jump.targetVelocity[2]);
      if (launchHorizSpeed > this.playerController.config.maxGroundSpeed) {
        this.playerController.activateSpeedBoost(launchHorizSpeed, 0.95);
      }
      this.lastHorizontalSpeed = launchHorizSpeed;
      this.world.triggerJumpPadEffect?.(jump.id, jump.position);
      this.events.emit('pad:jump', {
        id: jump.id,
        position: jump.position,
        launchVelocityY: jump.launchVelocityY,
        forwardBoost: jump.forwardBoost,
      });
    }

    if (evalResult.bumperHit) {
      const bumper = evalResult.bumperHit;
      const mass = this.playerController.config.mass;
      const dvx = bumper.targetVelocity[0] - ballAfter.linearVelocity[0];
      const dvy = bumper.targetVelocity[1] - ballAfter.linearVelocity[1];
      const dvz = bumper.targetVelocity[2] - ballAfter.linearVelocity[2];
      this.world.applyBallImpulse?.([dvx * mass, dvy * mass, dvz * mass]);
      const bounceHorizSpeed = Math.hypot(bumper.targetVelocity[0], bumper.targetVelocity[2]);
      if (bounceHorizSpeed > this.playerController.config.maxGroundSpeed) {
        this.playerController.activateSpeedBoost(bounceHorizSpeed, 0.45);
      }
      this.lastHorizontalSpeed = bounceHorizSpeed;
      if (bumper.scoreValue > 0) {
        this.bumperBonusScore += bumper.scoreValue;
        this.lastBumperBonusGain = bumper.scoreValue;
        this.lastGainWasBonus = true;
        progressDirty = true;
      }
      this.lastCollisionEventMs = nowElapsedMs;
      this.world.triggerBumperEffect?.(bumper.id, bumper.position);
      this.events.emit('bumper:hit', {
        id: bumper.id,
        position: bumper.position,
        bounceSpeed: bumper.bounceSpeed,
        scoreValue: bumper.scoreValue,
      });
    } else if (shockDelta >= 2.8 && nowElapsedMs - this.lastCollisionEventMs >= 280) {
      this.lastCollisionEventMs = nowElapsedMs;
      const impact = Number(shockDelta.toFixed(3));
      this.world.triggerCollisionSparks?.(ballAfter.position, impact);
      this.events.emit('player:collision', {
        impact,
        position: [...ballAfter.position],
      });
    } else if (
      Math.abs(ballAfter.linearVelocity[0] - expectedVx) >= 1.35 &&
      nowElapsedMs - this.lastRailGrazeEventMs >= 320 &&
      this.isNearActiveGuardrail(ballAfter.position)
    ) {
      this.lastRailGrazeEventMs = nowElapsedMs;
      const volumeScale = Math.max(
        0.35,
        Math.min(0.9, Math.abs(ballAfter.linearVelocity[0] - expectedVx) / 4.5),
      );
      this.audioManager.playSfx('rail-graze', { volumeScale });
    }

    for (const coin of evalResult.collectedCoins) {
      progressDirty = true;
      this.lastGainWasBonus = false;
      this.world.markCoinCollected?.(coin.id);
      this.scoreManager.recordCoinCollected(coin.id, coin.value, coin.timeMs);
      this.events.emit('coin:collected', coin);
    }
    for (const cpId of evalResult.reachedCheckpoints) {
      progressDirty = true;
      this.world.markCheckpointReached?.(cpId);
      this.events.emit('checkpoint:reached', { id: cpId });
      const split = this.ghostRecorder.recordCheckpoint(cpId, nowElapsedMs);
      this.events.emit('checkpoint:split', split);
    }
    if (progressDirty) {
      this.callbacks.onProgressChanged?.();
    }

    if (evalResult.portalTrigger) {
      const { id, from, to } = evalResult.portalTrigger;
      this.world.teleportBall?.(to);
      this.world.triggerPortalEffect?.(from, to);
      this.lastHorizontalSpeed = 0;
      this.playerController.reset();
      this.resetLandingTracker();
      this.snapCameraToBall();
      this.events.emit('player:teleported', { id, from, to });
      this.callbacks.onProgressChanged?.();
      return;
    }

    if (evalResult.completion) {
      this.ghostRecorder.finalizeRun(evalResult.completion.timeMs, ballAfter.position);
      this.world.setGhostPose?.(null);
      this.world.triggerGoalCelebration?.(ballAfter.position);
      const settlement = this.scoreManager.finalizeCompletion(evalResult.completion.timeMs);
      const totalScore = settlement.score + this.bumperBonusScore;
      if (
        this.bumperBonusScore > 0 &&
        settlement.previousRecord !== null &&
        settlement.score <= settlement.previousRecord &&
        totalScore > settlement.previousRecord
      ) {
        this.events.emit('record:broken', {
          previous: settlement.previousRecord,
          current: totalScore,
        });
      }
      const prevBest = this.sessionBestScores.get(settlement.levelId);
      if (prevBest === undefined || totalScore > prevBest) {
        this.sessionBestScores.set(settlement.levelId, totalScore);
      }
      this.callbacks.onLevelCompleted?.({
        timeMs: settlement.timeMs,
        coins: settlement.collectedCoins,
        deaths: settlement.deaths,
        score: totalScore,
      });
    } else {
      this.updateLaserWarningAudio(ballAfter.position, nowElapsedMs);
    }

    this.cameraController.setShakeOffset(this.effectManager.stepShake(fixedStepSec));
    const cameraPose = this.cameraController.update(
      ballAfter.position,
      ballAfter.linearVelocity,
      fixedStepSec,
      this.world.castCameraRay ? (from, to) => this.world.castCameraRay!(from, to) : undefined,
    );
    this.world.setCameraPose?.(cameraPose);
    this.world.updateCameraSpeedFov?.(
      this.lastHorizontalSpeed,
      this.playerController.isDashActive(),
    );
    this.audioManager.setRollingState(this.lastHorizontalSpeed, ballAfter.grounded);
    this.updateDynamicMusicIntensity();
  }

  private updateDynamicMusicIntensity(): void {
    const comboCount = this.scoreManager.getHudSnapshot().combo.count;
    const boostOrDash =
      this.playerController.getBoostRemainingMs() > 0 || this.playerController.isDashActive();
    const comboIntensity = comboCount >= 5 ? Math.min(0.65, 0.4 + (comboCount - 5) * 0.04) : 0;
    const speedIntensity = boostOrDash ? 0.55 : this.lastHorizontalSpeed >= 9.5 ? 0.38 : 0;
    this.audioManager.setMusicIntensity(Math.max(comboIntensity, speedIntensity));
  }

  private isNearActiveGuardrail(ballPosition: Vec3): boolean {
    const level = this.levelManager.getActiveLevel();
    if (!level) {
      return false;
    }
    const ballRadius = this.playerController.config.ballRadius;
    for (const platform of level.platforms) {
      const mode =
        platform.guardrails && platform.guardrails !== 'none'
          ? platform.guardrails
          : this.guardrailAssist &&
              (platform.type === 'box' ||
                platform.type === 'ramp' ||
                platform.type === 'collapsing')
            ? 'both'
            : 'none';
      if (mode === 'none') {
        continue;
      }
      const halfX = platform.size[0] * 0.5;
      const halfZ = platform.size[2] * 0.5 + 0.5;
      const dz = Math.abs(ballPosition[2] - platform.position[2]);
      if (dz > halfZ) {
        continue;
      }
      const relX = ballPosition[0] - platform.position[0];
      const nearLeft =
        (mode === 'both' || mode === 'left') && Math.abs(relX + halfX) <= ballRadius + 0.45;
      const nearRight =
        (mode === 'both' || mode === 'right') && Math.abs(relX - halfX) <= ballRadius + 0.45;
      if (nearLeft || nearRight) {
        return true;
      }
    }
    return false;
  }

  private checkLandingTransition(): void {
    const current = this.world.getBallTelemetry();
    if (!this.wasGrounded && current.grounded) {
      const impact = Math.abs(this.previousVelocityY);
      if (impact >= LANDING_IMPACT_THRESHOLD) {
        this.world.triggerLandEffect?.(current.position, impact);
        this.events.emit('player:land', {
          impact: Number(impact.toFixed(3)),
        });
      }
    }
    this.wasGrounded = current.grounded;
    this.previousVelocityY = current.linearVelocity[1];
  }

  private bindDomListeners(): void {
    if (this.domCleanups.length > 0) {
      return;
    }

    if (typeof window !== 'undefined') {
      const handleResize = () => {
        if (!this.disposed && this.initialized) {
          this.world.resize();
        }
      };
      window.addEventListener('resize', handleResize);
      this.domCleanups.push(() => window.removeEventListener('resize', handleResize));
    }

    if (typeof document !== 'undefined') {
      const handleVisibilityChange = () => {
        const hidden = document.hidden;
        this.clock.setHidden(hidden);
        this.audioManager.setBackgroundPaused(hidden);
        if (hidden) {
          this.inputSystem.clear();
        }
      };
      this.clock.setHidden(document.hidden);
      this.audioManager.setBackgroundPaused(document.hidden);
      document.addEventListener('visibilitychange', handleVisibilityChange);
      this.domCleanups.push(() =>
        document.removeEventListener('visibilitychange', handleVisibilityChange),
      );
    }
  }

  private unbindDomListeners(): void {
    for (const cleanup of this.domCleanups) {
      cleanup();
    }
    this.domCleanups = [];
  }
}
