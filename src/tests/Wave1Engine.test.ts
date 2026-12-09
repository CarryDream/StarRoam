import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG, BUILTIN_LEVEL_PARSED } from '@/content/levels';
import { MemoryStorageAdapter, WebAudioBackend } from '@/game/adapters';
import { MUSIC_THEME_PROFILES } from '@/game/adapters/WebAudioBackend';
import {
  CAMERA_PRESET_IDS,
  DEFAULT_CAMERA_FOLLOW_CONFIG,
  DEFAULT_CAMERA_PRESET,
  LevelValidationError,
  parseLevelConfig,
  SAVE_SCHEMA_VERSION,
  type AudioBackend,
  type BallTelemetry,
  type CameraPose,
  type GroundContact,
  type LevelConfig,
  type MusicThemeId,
  type PowerupKind,
  type RobotMood,
  type SoundEffectId,
  type Vec3,
  type WorldAdapter,
} from '@/game/contracts';
import {
  createProgressionService,
  GameSessionImpl,
  resolveCameraPreset,
  updateCameraPreset,
} from '@/game/core';
import { AudioManager } from '@/game/feedback';
import { resolveMusicThemeForLevel } from '@/game/feedback/AudioManager';
import {
  CAMERA_FOLLOW_PRESETS,
  CameraFollowController,
  createDefaultSaveData,
  DASH_BURST_SPEED,
  DASH_COOLDOWN_MS,
  DEFAULT_MAGNET_DURATION_SEC,
  InputSystem,
  LevelManager,
  MAGNET_ATTRACT_RADIUS_M,
  PlayerController,
  SaveManager,
  SHIELD_HAZARD_GRACE_SEC,
} from '@/game/systems';

function createFakeAudioContextEnv() {
  const createdOscillators: Array<{ type: OscillatorType; startHz: number }> = [];
  const gainNodes: Array<{ value: number; scheduled: number[] }> = [];

  class FakeAudioParam {
    public value = 1;
    public readonly scheduled: number[] = [];
    public setValueAtTime(v: number) {
      this.value = v;
      this.scheduled.push(v);
    }
    public linearRampToValueAtTime(v: number) {
      this.value = v;
      this.scheduled.push(v);
    }
    public exponentialRampToValueAtTime(v: number) {
      this.value = v;
      this.scheduled.push(v);
    }
    public setTargetAtTime(v: number) {
      this.value = v;
      this.scheduled.push(v);
    }
    public cancelScheduledValues() {}
  }

  class FakeGainNode {
    public readonly gain = new FakeAudioParam();
    public constructor() {
      gainNodes.push({ value: 1, scheduled: this.gain.scheduled });
    }
    public connect() {}
  }

  class FakeFilterNode {
    public type: BiquadFilterType = 'lowpass';
    public readonly frequency = new FakeAudioParam();
    public connect() {}
  }

  class FakeOscillatorNode {
    public type: OscillatorType = 'sine';
    public readonly frequency = new FakeAudioParam();
    public connect() {}
    public start() {
      createdOscillators.push({
        type: this.type,
        startHz: this.frequency.value,
      });
    }
    public stop() {}
  }

  class FakeAudioContext {
    public state: AudioContextState = 'running';
    public currentTime = 0;
    public readonly destination = {};
    public createGain() {
      return new FakeGainNode();
    }
    public createBiquadFilter() {
      return new FakeFilterNode();
    }
    public createOscillator() {
      return new FakeOscillatorNode();
    }
    public async resume() {
      this.state = 'running';
    }
    public async suspend() {
      this.state = 'suspended';
    }
    public async close() {
      this.state = 'closed';
    }
  }

  return { FakeAudioContext, createdOscillators, gainNodes };
}

class SpyAudioBackend implements AudioBackend {
  public unlocked = false;
  public suspended = false;
  public musicPlaying = false;
  public musicTheme: MusicThemeId = 'orbit';
  public musicIntensity = 0;
  public readonly playedSfx: SoundEffectId[] = [];
  public readonly themeHistory: MusicThemeId[] = [];
  public readonly intensityHistory: number[] = [];

  public unlock(): boolean {
    this.unlocked = true;
    return true;
  }
  public isUnlocked(): boolean {
    return this.unlocked;
  }
  public setSuspended(suspended: boolean): void {
    this.suspended = suspended;
  }
  public isSuspended(): boolean {
    return this.suspended;
  }
  public setChannelGains(): void {}
  public setMusicPlaying(playing: boolean): void {
    this.musicPlaying = playing;
  }
  public setMusicDuckFactor(): void {}
  public setMusicTheme(theme: MusicThemeId): void {
    this.musicTheme = theme;
    this.themeHistory.push(theme);
  }
  public setMusicIntensity(intensity: number): void {
    this.musicIntensity = intensity;
    this.intensityHistory.push(intensity);
  }
  public playSynthSfx(id: SoundEffectId): number {
    this.playedSfx.push(id);
    return 60;
  }
  public playVoiceChirp(_mood: RobotMood): number {
    return 120;
  }
  public dispose(): void {
    this.musicPlaying = false;
  }
}

class Wave1SimWorld implements WorldAdapter {
  public position: Vec3 = [0, 0.45, 0];
  public velocity: Vec3 = [0, 0, 0];
  public grounded = true;
  public spawn: Vec3 = [0, 0.45, 0];
  public fallY = -12;
  public lastCameraPose: CameraPose | null = null;
  public lastFovSpeed = 0;
  public lastDashFovBoost = false;
  public readonly dashEffects: Array<{ position: Vec3; direction: [number, number] }> = [];
  public readonly powerupEffects: Array<{ type: PowerupKind; position: Vec3 }> = [];
  public readonly shieldBreakEffects: Vec3[] = [];
  public readonly collectedCoins: string[] = [];
  public readonly collectedPowerups: string[] = [];
  public readonly pulledCoinUpdates: Array<{ id: string; position: Vec3 }> = [];
  public lastAuraState: { magnet: boolean; shield: boolean } = { magnet: false, shield: false };
  public resetPowerupsCount = 0;
  private loopCallback: ((rawDeltaMs: number) => void) | null = null;

  public async init(): Promise<void> {}
  public async loadLevel(): Promise<void> {}
  public async loadLevelConfig(level: LevelConfig): Promise<void> {
    this.spawn = [...level.spawn];
    this.fallY = level.fallY;
    this.position = [...level.spawn];
    this.velocity = [0, 0, 0];
    this.grounded = true;
  }
  public resetEntities(): void {
    this.position = [...this.spawn];
    this.velocity = [0, 0, 0];
    this.grounded = true;
  }
  public stepPhysics(fixedStepSec: number): void {
    this.position = [
      this.position[0] + this.velocity[0] * fixedStepSec,
      this.position[1] + this.velocity[1] * fixedStepSec,
      this.position[2] + this.velocity[2] * fixedStepSec,
    ];
  }
  public renderFrame(): void {}
  public startLoop(onFrame: (rawDeltaMs: number) => void): void {
    this.loopCallback = onFrame;
  }
  public stopLoop(): void {
    this.loopCallback = null;
  }
  public tickFrame(rawDeltaMs = 16.6667): void {
    this.loopCallback?.(rawDeltaMs);
  }
  public resize(): void {}
  public getBallTelemetry(): BallTelemetry {
    return {
      position: [...this.position],
      linearVelocity: [...this.velocity],
      grounded: this.grounded,
    };
  }
  public getGroundContact(): GroundContact {
    return {
      grounded: this.grounded,
      normal: [0, 1, 0],
      distance: this.grounded ? 0.45 : Number.POSITIVE_INFINITY,
    };
  }
  public applyBallImpulse(impulse: Vec3): void {
    this.velocity = [
      this.velocity[0] + impulse[0],
      this.velocity[1] + impulse[1],
      this.velocity[2] + impulse[2],
    ];
  }
  public teleportBall(position: Vec3): void {
    this.position = [...position];
    this.velocity = [0, 0, 0];
  }
  public getSpawnPosition(): Vec3 {
    return [...this.spawn];
  }
  public getFallY(): number {
    return this.fallY;
  }
  public setCameraPose(pose: CameraPose): void {
    this.lastCameraPose = pose;
  }
  public updateCameraSpeedFov(horizontalSpeed: number, dashBoostActive = false): void {
    this.lastFovSpeed = horizontalSpeed;
    this.lastDashFovBoost = dashBoostActive;
  }
  public markCoinCollected(coinId: string): void {
    this.collectedCoins.push(coinId);
  }
  public setCoinVisualPosition(coinId: string, position: Vec3): void {
    this.pulledCoinUpdates.push({ id: coinId, position: [...position] });
  }
  public markPowerupCollected(powerupId: string): void {
    this.collectedPowerups.push(powerupId);
  }
  public resetPowerups(): void {
    this.resetPowerupsCount += 1;
  }
  public triggerDashEffect(position: Vec3, direction: [number, number]): void {
    this.dashEffects.push({ position: [...position], direction: [...direction] });
  }
  public triggerPowerupEffect(type: PowerupKind, position: Vec3): void {
    this.powerupEffects.push({ type, position: [...position] });
  }
  public triggerShieldBreakEffect(position: Vec3): void {
    this.shieldBreakEffects.push([...position]);
  }
  public syncBallPowerupAuras(magnetActive: boolean, shieldActive: boolean): void {
    this.lastAuraState = { magnet: magnetActive, shield: shieldActive };
  }
  public dispose(): void {
    this.loopCallback = null;
  }
}

function createPowerupTestLevel(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    id: 'wave1-test-stage',
    theme: 'orbit',
    spawn: [0, 0.45, 0],
    gravity: [0, -9.81, 0],
    fallY: -12,
    parSeconds: 40,
    platforms: [
      {
        id: 'p-main',
        type: 'box',
        position: [0, -0.25, 20],
        size: [14, 0.5, 50],
      },
    ],
    coins: [
      { id: 'c-near', position: [3.8, 0.45, 4], value: 100 },
      { id: 'c-far', position: [0, 0.45, 28], value: 100 },
    ],
    obstacles: [
      {
        id: 'laser-1',
        type: 'laser',
        position: [0, 0, 12],
        width: 4.5,
        height: 1.7,
        yaw: 0,
        activeSec: 4.0,
        inactiveSec: 0.5,
        warningSec: 0.2,
        phaseOffsetSec: 0.6,
      },
      {
        id: 'spinner-hazard-1',
        type: 'spinner',
        position: [0, 0.45, 20],
        armLength: 2.5,
        angularSpeed: 0,
        initialAngle: 0,
        armHeight: 0.6,
        armThickness: 0.4,
        hazard: true,
      },
    ],
    pads: [],
    checkpoints: [],
    portals: [],
    powerups: [
      { id: 'pw-magnet', type: 'magnet', position: [0, 0.45, 4] },
      { id: 'pw-shield', type: 'shield', position: [0, 0.45, 8] },
    ],
    decorations: [],
    goal: { position: [0, 1.1, 40], radius: 1.5 },
    ...overrides,
  };
}

describe('Wave 1 Engine: Multi-Theme Dynamic Synth BGM & SFX', () => {
  it('resolves music theme accurately from levelId and exposes 4 distinct theme profiles', () => {
    expect(resolveMusicThemeForLevel('orbit-01')).toBe('orbit');
    expect(resolveMusicThemeForLevel('orbit-05')).toBe('orbit');
    expect(resolveMusicThemeForLevel('orbit-06')).toBe('hyperway');
    expect(resolveMusicThemeForLevel('orbit-07')).toBe('crystal');
    expect(resolveMusicThemeForLevel('orbit-08')).toBe('zerog');
    expect(resolveMusicThemeForLevel('custom-stage')).toBe('orbit');
    expect(resolveMusicThemeForLevel(null)).toBe('orbit');

    const stepMsValues = new Set([
      MUSIC_THEME_PROFILES.orbit.stepMs,
      MUSIC_THEME_PROFILES.hyperway.stepMs,
      MUSIC_THEME_PROFILES.crystal.stepMs,
      MUSIC_THEME_PROFILES.zerog.stepMs,
    ]);
    expect(stepMsValues.size).toBe(4);
    expect(MUSIC_THEME_PROFILES.hyperway.chords[0]).not.toEqual(MUSIC_THEME_PROFILES.orbit.chords[0]);
    expect(MUSIC_THEME_PROFILES.crystal.chords[0]).not.toEqual(MUSIC_THEME_PROFILES.zerog.chords[0]);
  });

  it('synthesizes all 4 music themes, intensity accents, and Wave 1 SFX in WebAudioBackend', () => {
    vi.useFakeTimers();
    const { FakeAudioContext, createdOscillators } = createFakeAudioContextEnv();
    const origAudioCtx = (window as unknown as { AudioContext?: unknown }).AudioContext;
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;

    try {
      const backend = new WebAudioBackend();
      expect(backend.unlock()).toBe(true);
      backend.setChannelGains({ master: 0.8, music: 0.5, sfx: 0.9, voice: 0.7 });
      backend.setMusicPlaying(true);

      const themes: MusicThemeId[] = ['orbit', 'hyperway', 'crystal', 'zerog'];
      for (const theme of themes) {
        const beforeCount = createdOscillators.length;
        backend.setMusicTheme(theme);
        expect(backend.getMusicTheme()).toBe(theme);
        vi.advanceTimersByTime(MUSIC_THEME_PROFILES[theme].stepMs + 10);
        expect(createdOscillators.length).toBeGreaterThan(beforeCount);
      }

      // Dynamic intensity >= 0.35 adds synthesized pulse accent notes
      backend.setMusicTheme('orbit');
      const calmStart = createdOscillators.length;
      backend.setMusicIntensity(0);
      vi.advanceTimersByTime(MUSIC_THEME_PROFILES.orbit.stepMs);
      const calmAdded = createdOscillators.length - calmStart;

      const intenseStart = createdOscillators.length;
      backend.setMusicIntensity(0.75);
      expect(backend.getMusicIntensity()).toBe(0.75);
      vi.advanceTimersByTime(MUSIC_THEME_PROFILES.orbit.stepMs);
      const intenseAdded = createdOscillators.length - intenseStart;
      expect(intenseAdded).toBeGreaterThan(calmAdded);

      // Obeys pause/suspend/mute: no new music oscillators while suspended
      backend.setSuspended(true);
      const suspendedCount = createdOscillators.length;
      vi.advanceTimersByTime(4000);
      expect(createdOscillators.length).toBe(suspendedCount);
      backend.setSuspended(false);

      // All 4 Wave 1 SFX synthesize cleanly with positive durations
      expect(backend.playSynthSfx('dash')).toBeGreaterThan(0);
      expect(backend.playSynthSfx('pickup-magnet')).toBeGreaterThan(0);
      expect(backend.playSynthSfx('pickup-shield')).toBeGreaterThan(0);
      expect(backend.playSynthSfx('shield-break')).toBeGreaterThan(0);

      backend.dispose();
    } finally {
      (window as unknown as { AudioContext?: unknown }).AudioContext = origAudioCtx;
      vi.useRealTimers();
    }
  });

  it('forwards music theme and intensity through AudioManager and GameSessionImpl', async () => {
    const spyBackend = new SpyAudioBackend();
    const audioManager = new AudioManager({ backend: spyBackend });
    audioManager.setMusicTheme('crystal');
    audioManager.setMusicIntensity(0.6);
    expect(audioManager.getMusicTheme()).toBe('crystal');
    expect(audioManager.getMusicIntensity()).toBe(0.6);
    audioManager.unlock();
    expect(spyBackend.musicTheme).toBe('crystal');
    expect(spyBackend.musicIntensity).toBe(0.6);
    audioManager.dispose();

    const world = new Wave1SimWorld();
    const sessionBackend = new SpyAudioBackend();
    const session = new GameSessionImpl({
      world,
      audioBackend: sessionBackend,
    });
    session.unlockAudio();

    await session.load('orbit-06');
    expect(session.getDiagnostics().musicTheme).toBe('hyperway');
    expect(sessionBackend.musicTheme).toBe('hyperway');

    await session.load('orbit-07');
    expect(session.getDiagnostics().musicTheme).toBe('crystal');

    await session.load('orbit-08');
    expect(session.getDiagnostics().musicTheme).toBe('zerog');

    await session.load('orbit-01');
    expect(session.getDiagnostics().musicTheme).toBe('orbit');

    session.dispose();
  });
});

describe('Wave 1 Engine: Active Energy Dash Skill', () => {
  it('captures rising-edge Dash on ShiftLeft, ShiftRight, Gamepad button 2 (X), and Touch Dash without extra window listeners', () => {
    let gamepadXPressed = false;
    const mockPad = {
      connected: true,
      axes: [0, 0],
      buttons: Array.from({ length: 16 }, (_, idx) => ({
        get pressed() {
          return idx === 2 ? gamepadXPressed : false;
        },
        get value() {
          return idx === 2 && gamepadXPressed ? 1 : 0;
        },
      })),
    } as unknown as Gamepad;

    const input = new InputSystem({ getGamepads: () => [mockPad] });
    input.attach(window);
    expect(input.getAttachedListenerCount()).toBe(3);

    // Baseline frame keeps exact { x, z, jumpPressed } shape
    expect(input.sampleFrame()).toEqual({ x: 0, z: 0, jumpPressed: false });

    // ShiftLeft rising edge (held repeat must NOT re-trigger)
    input.setKeyState('ShiftLeft', true, false);
    expect(input.sampleFrame().dashPressed).toBe(true);
    input.setKeyState('ShiftLeft', true, true);
    expect(input.sampleFrame().dashPressed).toBeUndefined();
    input.setKeyState('ShiftLeft', false, false);

    // ShiftRight rising edge
    input.setKeyState('ShiftRight', true, false);
    expect(input.sampleFrame().dashPressed).toBe(true);
    input.setKeyState('ShiftRight', false, false);

    // Gamepad button 2 (X / Square) rising edge
    gamepadXPressed = true;
    expect(input.sampleFrame().dashPressed).toBe(true);
    expect(input.sampleFrame().dashPressed).toBeUndefined();
    gamepadXPressed = false;
    input.sampleFrame();

    // Touch Dash rising edge
    input.setTouchDash(true);
    expect(input.sampleFrame().dashPressed).toBe(true);
    input.setTouchDash(true);
    expect(input.sampleFrame().dashPressed).toBeUndefined();
    input.setTouchDash(false);

    input.detach();
    expect(input.getAttachedListenerCount()).toBe(0);
  });

  it('bursts to 12.4 m/s with 2.5s cooldown, directional fallback (+Z when stationary), and clean reset', () => {
    const controller = new PlayerController();
    const dt = 1 / 60;
    const ground: GroundContact = { grounded: true, normal: [0, 1, 0], distance: 0.45 };

    // 1. Stationary dash defaults to +Z at 12.4 m/s
    expect(controller.isDashReady()).toBe(true);
    expect(controller.getDashCooldownRatio()).toBe(1);
    const stationaryDash = controller.step(
      { position: [0, 0.45, 0], linearVelocity: [0, 0, 0], grounded: true },
      ground,
      { x: 0, z: 0, jumpPressed: false, dashPressed: true },
      dt,
    );
    expect(stationaryDash.dashed).toBe(true);
    expect(stationaryDash.dashDirection).toEqual([0, 1]);
    expect(stationaryDash.impulse[2]).toBeCloseTo(DASH_BURST_SPEED, 3);
    expect(stationaryDash.horizontalSpeed).toBeCloseTo(DASH_BURST_SPEED, 3);
    expect(controller.isDashReady()).toBe(false);
    expect(controller.getDashCooldownRemainingMs()).toBe(DASH_COOLDOWN_MS);
    expect(controller.getDashCooldownRatio()).toBe(0);
    expect(controller.getBoostRemainingMs()).toBeGreaterThan(350);

    // 2. Second dash during cooldown is rejected
    const blockedDash = controller.step(
      { position: [0, 0.45, 1], linearVelocity: [0, 0, 7], grounded: true },
      ground,
      { x: 1, z: 0, jumpPressed: false, dashPressed: true },
      dt,
    );
    expect(blockedDash.dashed).toBe(false);

    // 3. After 2.5s of fixed steps, dash recovers and follows directional input (+X)
    for (let i = 0; i < 152; i += 1) {
      controller.step(
        { position: [0, 0.45, 1], linearVelocity: [0, 0, 5], grounded: true },
        ground,
        { x: 0, z: 0, jumpPressed: false },
        dt,
      );
    }
    expect(controller.isDashReady()).toBe(true);
    expect(controller.getDashCooldownRatio()).toBe(1);

    const lateralDash = controller.step(
      { position: [0, 0.45, 1], linearVelocity: [0, 0, 2], grounded: true },
      ground,
      { x: 1, z: 0, jumpPressed: false, dashPressed: true },
      dt,
    );
    expect(lateralDash.dashed).toBe(true);
    expect(lateralDash.dashDirection).toEqual([1, 0]);
    expect(lateralDash.impulse[0]).toBeCloseTo(DASH_BURST_SPEED, 3);

    // 4. Reset restores immediate readiness
    controller.reset();
    expect(controller.isDashReady()).toBe(true);
    expect(controller.getDashCooldownRatio()).toBe(1);
    expect(controller.getBoostRemainingMs()).toBe(0);
  });

  it('emits player:dash, plays dash SFX, triggers VFX, and raises dynamic music intensity in GameSessionImpl', async () => {
    const world = new Wave1SimWorld();
    const audio = new SpyAudioBackend();
    const session = new GameSessionImpl({
      world,
      audioBackend: audio,
      initialLevels: [createPowerupTestLevel()],
    });
    session.unlockAudio();

    const dashEvents: Array<{ speed: number }> = [];
    session.events.on('player:dash', (payload) => dashEvents.push({ speed: payload.speed }));

    await session.load('wave1-test-stage');
    session.start();

    session.setTouchDash(true);
    world.tickFrame(16.6667);
    session.setTouchDash(false);

    expect(dashEvents).toHaveLength(1);
    expect(dashEvents[0]!.speed).toBeCloseTo(DASH_BURST_SPEED, 1);
    expect(audio.playedSfx).toContain('dash');
    expect(audio.musicIntensity).toBeGreaterThanOrEqual(0.35);
    expect(world.dashEffects).toHaveLength(1);
    expect(world.lastDashFovBoost).toBe(true);
    expect(session.getDiagnostics().dashReady).toBe(false);
    expect(session.getSnapshot().abilityHud?.dashReady).toBe(false);
    expect(session.getSnapshot().abilityHud?.boostActive).toBe(true);

    await session.restart();
    expect(session.getDiagnostics().dashReady).toBe(true);
    session.dispose();
  });
});

describe('Wave 1 Engine: Magnet & Shield Powerups', () => {
  it('validates PowerupConfigSchema defaults, rejects duplicates/below-fallY, and verifies Chapter 2 powerups', () => {
    const parsed = parseLevelConfig(createPowerupTestLevel());
    expect(parsed.powerups).toHaveLength(2);
    expect(parsed.powerups[0]?.durationSec).toBe(DEFAULT_MAGNET_DURATION_SEC);
    expect(parsed.powerups[1]?.durationSec).toBe(0);

    // Reject duplicate ID
    expect(() =>
      parseLevelConfig(
        createPowerupTestLevel({
          powerups: [{ id: 'c-near', type: 'magnet', position: [0, 1, 2] }],
        }),
      ),
    ).toThrow(LevelValidationError);

    // Reject below fallY
    expect(() =>
      parseLevelConfig(
        createPowerupTestLevel({
          powerups: [{ id: 'pw-low', type: 'shield', position: [0, -14, 2] }],
        }),
      ),
    ).toThrow(LevelValidationError);

    // Built-in orbit-01..05 untouched (0 powerups), orbit-06..08 have 3 powerups each
    const byId = new Map(BUILTIN_LEVEL_PARSED.map((lvl) => [lvl.id, lvl]));
    for (const id of ['orbit-01', 'orbit-02', 'orbit-03', 'orbit-04', 'orbit-05']) {
      expect(byId.get(id)?.powerups).toEqual([]);
    }
    for (const id of ['orbit-06', 'orbit-07', 'orbit-08']) {
      expect(byId.get(id)?.powerups.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('activates 5.5s Coin Magnet pulling coins within 5.5m and collecting them smoothly', () => {
    const lm = new LevelManager([createPowerupTestLevel()]);
    lm.activateLevel('wave1-test-stage');

    // Collect magnet pickup at [0, 0.45, 4]; coin 'c-near' is 3.8m away (< 5.5m), 'c-far' is 24m away
    const pickup = lm.evaluateStep([0, 0.45, 4], 0.45, 100, [0, 0, 0], 1 / 60);
    expect(pickup.collectedPowerups).toHaveLength(1);
    expect(pickup.collectedPowerups[0]?.type).toBe('magnet');
    expect(lm.getMagnetRemainingMs()).toBeCloseTo(DEFAULT_MAGNET_DURATION_SEC * 1000, -1);
    expect(pickup.pulledCoins.some((c) => c.id === 'c-near')).toBe(true);
    expect(pickup.pulledCoins.some((c) => c.id === 'c-far')).toBe(false);

    // Advance frames at z=4; coin at 3.8m (< MAGNET_ATTRACT_RADIUS_M) pulls in and gets collected
    let collectedNear = pickup.collectedCoins.some((c) => c.id === 'c-near');
    let elapsed = 100;
    for (let i = 0; i < 20 && !collectedNear; i += 1) {
      elapsed += 16.6667;
      const step = lm.evaluateStep([0, 0.45, 4], 0.45, elapsed, [0, 0, 0], 1 / 60);
      if (step.collectedCoins.some((c) => c.id === 'c-near')) {
        collectedNear = true;
      }
    }
    expect(MAGNET_ATTRACT_RADIUS_M).toBe(5.5);
    expect(collectedNear).toBe(true);
    expect(lm.hasCollectedCoin('c-near')).toBe(true);
    expect(lm.hasCollectedCoin('c-far')).toBe(false);

    // Magnet expires after 5.5s
    lm.evaluateStep([0, 0.45, 4], 0.45, elapsed + 6000, [0, 0, 0], 6.0);
    expect(lm.getMagnetRemainingMs()).toBe(0);
  });

  it('absorbs active laser and hazard spinner hits with Energy Shield + 1.2s invulnerability grace', async () => {
    const world = new Wave1SimWorld();
    const audio = new SpyAudioBackend();
    const session = new GameSessionImpl({
      world,
      audioBackend: audio,
      initialLevels: [createPowerupTestLevel()],
    });
    session.unlockAudio();

    const powerupEvents: Array<{ type: PowerupKind }> = [];
    const shieldAbsorbedEvents: Array<{ obstacleId: string; graceSec: number }> = [];
    const failedEvents: Array<{ reason: string }> = [];
    session.events.on('powerup:collected', (p) => powerupEvents.push({ type: p.type }));
    session.events.on('shield:absorbed', (e) =>
      shieldAbsorbedEvents.push({ obstacleId: e.obstacleId, graceSec: e.graceSec }),
    );
    session.events.on('player:failed', (e) => failedEvents.push({ reason: e.reason }));

    await session.load('wave1-test-stage');
    session.start();

    // 1. Move to shield pickup [0, 0.45, 8]
    world.position = [0, 0.45, 8];
    world.tickFrame(16.6667);
    expect(powerupEvents).toEqual([{ type: 'shield' }]);
    expect(audio.playedSfx).toContain('pickup-shield');
    expect(session.getDiagnostics().shieldActive).toBe(true);
    expect(world.lastAuraState.shield).toBe(true);

    // 2. Touch active laser at [0, 0, 12] -> shield absorbs hit instead of dying!
    world.position = [0, 0.45, 12];
    world.tickFrame(16.6667);
    expect(shieldAbsorbedEvents).toHaveLength(1);
    expect(shieldAbsorbedEvents[0]).toEqual({
      obstacleId: 'laser-1',
      graceSec: SHIELD_HAZARD_GRACE_SEC,
    });
    expect(audio.playedSfx).toContain('shield-break');
    expect(world.shieldBreakEffects).toHaveLength(1);
    expect(session.getDiagnostics().shieldActive).toBe(false);
    expect(failedEvents).toHaveLength(0);

    // 3. Remain inside active laser during 1.2s grace window -> still safe!
    for (let i = 0; i < 30; i += 1) {
      world.position = [0, 0.45, 12];
      world.tickFrame(16.6667);
    }
    expect(failedEvents).toHaveLength(0);

    // 4. After 1.2s grace expires -> active laser now triggers hazard failure & respawn
    for (let i = 0; i < 55; i += 1) {
      world.position = [0, 0.45, 12];
      world.tickFrame(16.6667);
      if (failedEvents.length > 0) break;
    }
    expect(failedEvents).toHaveLength(1);
    expect(failedEvents[0]?.reason).toBe('hazard');
    expect(world.resetPowerupsCount).toBeGreaterThanOrEqual(1);

    // 5. Verify hazard spinner is also absorbed by Shield in LevelManager
    const lm = new LevelManager([createPowerupTestLevel()]);
    lm.activateLevel('wave1-test-stage');
    lm.evaluateStep([0, 0.45, 8], 0.45, 100, [0, 0, 0], 1 / 60);
    expect(lm.isShieldActive()).toBe(true);
    const spinnerHit = lm.evaluateStep([1.0, 0.45, 20], 0.45, 150, [0, 0, 0], 1 / 60);
    expect(spinnerHit.hazardHit).toBeNull();
    expect(spinnerHit.shieldAbsorbed?.obstacleId).toBe('spinner-hazard-1');
    expect(spinnerHit.shieldAbsorbed?.obstacleType).toBe('spinner');
    expect(lm.isShieldActive()).toBe(false);
    expect(lm.getHazardGraceRemainingMs()).toBe(SHIELD_HAZARD_GRACE_SEC * 1000);

    session.dispose();
  });
});

describe('Wave 1 Engine: 3 Camera Presets & Save Persistence', () => {
  it('transitions smoothly between standard, wide, and racer presets without snapping', () => {
    expect(CAMERA_PRESET_IDS).toEqual(['standard', 'wide', 'racer']);
    expect(CAMERA_FOLLOW_PRESETS.standard.distance).toBe(DEFAULT_CAMERA_FOLLOW_CONFIG.distance);
    expect(CAMERA_FOLLOW_PRESETS.wide.distance).toBe(12.2);
    expect(CAMERA_FOLLOW_PRESETS.wide.height).toBe(6.1);
    expect(CAMERA_FOLLOW_PRESETS.racer.distance).toBe(7.4);
    expect(CAMERA_FOLLOW_PRESETS.racer.height).toBe(3.1);

    const cam = new CameraFollowController();
    const ballPos: Vec3 = [0, 0.45, 10];
    const zeroVel: Vec3 = [0, 0, 0];
    const startPose = cam.snapTo(ballPos);
    expect(startPose.position[2]).toBeCloseTo(10 - DEFAULT_CAMERA_FOLLOW_CONFIG.distance, 3);

    // Switch mid-run to 'wide': single frame moves smoothly, NOT an instant teleport
    cam.setPreset('wide');
    expect(cam.getPreset()).toBe('wide');
    const firstWideStep = cam.update(ballPos, zeroVel, 1 / 60);
    const fullWideZ = 10 - 12.2;
    expect(firstWideStep.position[2]).toBeLessThan(startPose.position[2]);
    expect(firstWideStep.position[2]).toBeGreaterThan(fullWideZ + 1.5);

    // Converges to 'wide' over ~1.5s
    let settledWide = firstWideStep;
    for (let i = 0; i < 120; i += 1) {
      settledWide = cam.update(ballPos, zeroVel, 1 / 60);
    }
    expect(settledWide.position[2]).toBeCloseTo(fullWideZ, 1);
    expect(settledWide.position[1]).toBeCloseTo(0.45 + 6.1, 1);

    // Switch mid-run to 'racer': converges closer & lower
    cam.setPreset('racer');
    let settledRacer = settledWide;
    for (let i = 0; i < 120; i += 1) {
      settledRacer = cam.update(ballPos, zeroVel, 1 / 60);
    }
    expect(settledRacer.position[2]).toBeCloseTo(10 - 7.4, 1);
    expect(settledRacer.position[1]).toBeCloseTo(0.45 + 3.1, 1);
  });

  it('persists cameraPreset in SaveDataV2 while preserving SAVE_SCHEMA_VERSION = 2 and session sync', async () => {
    const storage = new MemoryStorageAdapter();
    const progression = createProgressionService({
      storage,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: () => 1_750_000_000_000,
    });
    const saveManager = new SaveManager({
      storage,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: () => 1_750_000_000_000,
    });

    const initial = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1_750_000_000_000);
    expect(initial.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(SAVE_SCHEMA_VERSION).toBe(2);
    expect(resolveCameraPreset(initial.settings)).toBe(DEFAULT_CAMERA_PRESET);

    const wideSave = updateCameraPreset(initial, 'wide', 1_750_000_001_000);
    expect(wideSave.settings.cameraPreset).toBe('wide');
    expect(saveManager.save(wideSave).status).toBe('ok');

    const loadedWide = saveManager.load();
    expect(loadedWide.status).toBe('ok');
    expect(resolveCameraPreset(loadedWide.data.settings)).toBe('wide');

    const racerSave = progression.updateCameraPreset(loadedWide.data, 'racer');
    expect(racerSave.settings.cameraPreset).toBe('racer');
    progression.save(racerSave);
    expect(resolveCameraPreset(progression.load().data.settings)).toBe('racer');

    // GameSessionImpl sync
    const world = new Wave1SimWorld();
    const session = new GameSessionImpl({
      world,
      audioBackend: new SpyAudioBackend(),
      initialLevels: [createPowerupTestLevel()],
    });
    await session.load('wave1-test-stage');
    expect(session.getDiagnostics().cameraPreset).toBe('standard');
    session.setCameraPreset('wide');
    expect(session.getDiagnostics().cameraPreset).toBe('wide');
    expect(session.getSnapshot().abilityHud?.cameraPreset).toBe('wide');
    session.setCameraPreset('racer');
    expect(session.getDiagnostics().cameraPreset).toBe('racer');
    session.dispose();
  });
});
