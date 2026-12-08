import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import { MemoryStorageAdapter } from '@/game/adapters';
import { computeTitleOrbitCameraPose } from '@/game/adapters/BabylonWorldAdapter';
import {
  DEFAULT_TOUCH_LAYOUT,
  DEFAULT_TOUCH_SENSITIVITY,
  MAX_GHOST_SAMPLES,
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  type BallTelemetry,
  type CheckpointSplitSnapshot,
  type LevelGhostRecord,
  type LevelSettlement,
  type Vec3,
  type WorldAdapter,
} from '@/game/contracts';
import {
  GameSessionImpl,
  createProgressionService,
  recordLevelCompletion,
  recordLevelGhost,
  resolveTouchSettings,
  updateTouchSettings,
} from '@/game/core';
import {
  DEFAULT_GHOST_SAMPLE_INTERVAL_MS,
  GHOST_END_GRACE_MS,
  GhostRecorder,
  InputSystem,
  SaveManager,
  createDefaultSaveData,
  interpolateGhostPosition,
} from '@/game/systems';

function createMockGamepad(options: {
  connected?: boolean;
  axes?: number[];
  pressedButtons?: number[];
}): Gamepad {
  const pressedSet = new Set(options.pressedButtons ?? []);
  const buttons: GamepadButton[] = Array.from({ length: 16 }, (_, idx) => ({
    pressed: pressedSet.has(idx),
    touched: pressedSet.has(idx),
    value: pressedSet.has(idx) ? 1 : 0,
  }));
  return {
    id: 'Mock Standard Gamepad',
    index: 0,
    connected: options.connected ?? true,
    timestamp: 0,
    mapping: 'standard',
    axes: options.axes ?? [0, 0, 0, 0],
    buttons,
    hapticActuators: [],
    vibrationActuator: null,
  } as unknown as Gamepad;
}

class RouteBSpyWorldAdapter implements WorldAdapter {
  public readonly ghostPoseCalls: Array<Vec3 | null> = [];
  public readonly titleOrbitCalls: boolean[] = [];

  private telemetry: BallTelemetry = {
    position: [0, 1.5, 0],
    linearVelocity: [0, 0, 0],
    grounded: true,
  };
  private frameCallback: ((rawDeltaMs: number) => void) | null = null;

  public setTelemetry(next: Partial<BallTelemetry>): void {
    this.telemetry = { ...this.telemetry, ...next };
  }

  public advanceFrame(rawDeltaMs: number): void {
    this.frameCallback?.(rawDeltaMs);
  }

  public async init(): Promise<void> {}
  public async loadLevel(_levelId: string): Promise<void> {}
  public async loadLevelConfig(): Promise<void> {}
  public resetEntities(): void {
    this.telemetry = {
      position: [0, 1.5, 0],
      linearVelocity: [0, 0, 0],
      grounded: true,
    };
  }
  public stepPhysics(_fixedStepSec: number): void {}
  public renderFrame(): void {}
  public startLoop(onFrame: (rawDeltaMs: number) => void): void {
    this.frameCallback = onFrame;
  }
  public stopLoop(): void {
    this.frameCallback = null;
  }
  public resize(): void {}
  public getBallTelemetry(): BallTelemetry {
    return this.telemetry;
  }
  public setTitleOrbitMode(active: boolean): void {
    this.titleOrbitCalls.push(active);
  }
  public setGhostPose(position: Vec3 | null): void {
    this.ghostPoseCalls.push(position ? [...position] : null);
  }
  public dispose(): void {
    this.frameCallback = null;
  }
}

function makeSettlement(overrides: Partial<LevelSettlement> = {}): LevelSettlement {
  return {
    levelId: 'orbit-01',
    levelName: '星际起点',
    score: 2100,
    timeMs: 18_500,
    parSeconds: 45,
    collectedCoins: 8,
    totalCoins: 10,
    collectionRate: 0.8,
    deaths: 0,
    maxCombo: 4,
    stars: 3,
    starBreakdown: [
      { id: 'completed', earned: true, label: '抵达终点', detail: '' },
      { id: 'collection', earned: true, label: '金币收集 ≥ 80%', detail: '' },
      { id: 'mastery', earned: true, label: '零死亡且达标', detail: '' },
    ],
    isNewRecord: true,
    previousRecord: null,
    ...overrides,
  };
}

describe('Route B Engine: GhostRecorder, Gamepad & Touch Input, Save Extensions & Session Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('GhostRecorder', () => {
    it('records position samples every 150ms and linearly interpolates playback pose with 400ms end grace', () => {
      const recorder = new GhostRecorder();
      expect(recorder.recordSample(0, [0, 1.5, 0])).toBe(true);
      expect(recorder.recordSample(50, [0, 1.5, 1])).toBe(false);
      expect(recorder.recordSample(149, [0, 1.5, 2.9])).toBe(false);
      expect(recorder.recordSample(150, [0, 1.5, 3])).toBe(true);
      expect(recorder.recordSample(300, [2, 2.5, 6])).toBe(true);
      expect(recorder.getRecordedSampleCount()).toBe(3);

      const finalized = recorder.finalizeRun(300);
      expect(finalized.sampleIntervalMs).toBe(DEFAULT_GHOST_SAMPLE_INTERVAL_MS);
      expect(finalized.timeMs).toBe(300);
      expect(finalized.samples).toEqual([
        [0, 1.5, 0],
        [0, 1.5, 3],
        [2, 2.5, 6],
      ]);

      // Midpoint interpolation between sample 0 (0ms) and sample 1 (150ms)
      const mid01 = interpolateGhostPosition(finalized, 75);
      expect(mid01).toEqual([0, 1.5, 1.5]);

      // 25% between sample 1 (150ms) and sample 2 (300ms)
      const quarter12 = interpolateGhostPosition(finalized, 187.5);
      expect(quarter12?.[0]).toBeCloseTo(0.5, 4);
      expect(quarter12?.[1]).toBeCloseTo(1.75, 4);
      expect(quarter12?.[2]).toBeCloseTo(3.75, 4);

      // Holds final pose during 400ms grace window, then returns null past timeMs + 400
      expect(interpolateGhostPosition(finalized, 300 + GHOST_END_GRACE_MS)).toEqual([2, 2.5, 6]);
      expect(interpolateGhostPosition(finalized, 300 + GHOST_END_GRACE_MS + 1)).toBeNull();
      expect(interpolateGhostPosition(null, 100)).toBeNull();
    });

    it('computes checkpoint split deltas for first-run, ahead of PB, and behind PB without overwriting first-reached time', () => {
      const recorder = new GhostRecorder();

      // First run (no PB loaded) -> pbElapsedMs & deltaMs are null
      const firstRunSplit = recorder.recordCheckpoint('cp-1', 4200);
      expect(firstRunSplit).toEqual({
        checkpointId: 'cp-1',
        elapsedMs: 4200,
        pbElapsedMs: null,
        deltaMs: null,
        seq: 1,
      });

      // Re-reaching same checkpoint in same run preserves original first-reached elapsedMs
      const duplicateReach = recorder.recordCheckpoint('cp-1', 9999);
      expect(duplicateReach.elapsedMs).toBe(4200);

      // Load PB ghost with cp-1 at 5000ms and cp-2 at 11000ms
      const pbGhost: LevelGhostRecord = {
        timeMs: 18_000,
        sampleIntervalMs: 150,
        samples: [
          [0, 1.5, 0],
          [0, 1.5, 10],
        ],
        checkpointSplits: {
          'cp-1': 5000,
          'cp-2': 11_000,
        },
      };
      recorder.setPlaybackGhost(pbGhost);
      recorder.resetRun();

      // Ahead of PB by 640ms
      const ahead = recorder.recordCheckpoint('cp-1', 4360);
      expect(ahead.pbElapsedMs).toBe(5000);
      expect(ahead.deltaMs).toBe(-640);

      // Behind PB by 380ms
      const behind = recorder.recordCheckpoint('cp-2', 11_380);
      expect(behind.pbElapsedMs).toBe(11_000);
      expect(behind.deltaMs).toBe(380);

      // Checkpoint not present in PB splits -> first-run split
      const unseenCp = recorder.recordCheckpoint('cp-3', 14_000);
      expect(unseenCp.pbElapsedMs).toBeNull();
      expect(unseenCp.deltaMs).toBeNull();
    });

    it('caps recorded samples strictly at MAX_GHOST_SAMPLES (2400)', () => {
      const recorder = new GhostRecorder();
      for (let i = 0; i < MAX_GHOST_SAMPLES + 150; i += 1) {
        recorder.recordSample(i * DEFAULT_GHOST_SAMPLE_INTERVAL_MS, [0, 1.5, i * 0.25]);
      }
      expect(recorder.getRecordedSampleCount()).toBe(MAX_GHOST_SAMPLES);
      const completed = recorder.finalizeRun((MAX_GHOST_SAMPLES + 150) * 150);
      expect(completed.samples).toHaveLength(MAX_GHOST_SAMPLES);
    });
  });

  describe('InputSystem (Gamepad API & Touch Sensitivity)', () => {
    it('maps analog left stick with 0.15 deadzone, D-pad buttons, rising-edge jump, and Start/B callbacks', () => {
      let currentPad: Gamepad | null = null;
      const onTogglePause = vi.fn();
      const onRestart = vi.fn();

      const input = new InputSystem({
        getGamepads: () => [currentPad],
        gamepadCallbacks: { onTogglePause, onRestart },
      });

      expect(input.isGamepadConnected()).toBe(false);

      // Stick inside 0.15 radial deadzone is ignored
      currentPad = createMockGamepad({ axes: [0.1, -0.1] });
      expect(input.isGamepadConnected()).toBe(true);
      expect(input.sampleFrame()).toEqual({ x: 0, z: 0, jumpPressed: false });

      // Stick forward (-axes[1]) and right (axes[0]) normalized cleanly
      currentPad = createMockGamepad({ axes: [1, -1] });
      const diag = input.sampleFrame();
      expect(diag.x).toBeCloseTo(Math.SQRT1_2, 4);
      expect(diag.z).toBeCloseTo(Math.SQRT1_2, 4);
      expect(Math.hypot(diag.x, diag.z)).toBeCloseTo(1, 5);

      // D-pad buttons (12=Up, 14=Left) + button 0 (A/Cross) rising-edge jump
      currentPad = createMockGamepad({ pressedButtons: [12, 14, 0] });
      const dpadJump = input.sampleFrame();
      expect(dpadJump.x).toBeCloseTo(-Math.SQRT1_2, 4);
      expect(dpadJump.z).toBeCloseTo(Math.SQRT1_2, 4);
      expect(dpadJump.jumpPressed).toBe(true);

      // Holding A button on next frame does NOT re-trigger jump
      expect(input.sampleFrame().jumpPressed).toBe(false);

      // Start (button 9) triggers pause callback on rising edge only
      currentPad = createMockGamepad({ pressedButtons: [9] });
      input.pollGamepad();
      input.pollGamepad();
      expect(onTogglePause).toHaveBeenCalledTimes(1);

      // Clear input while Start is still held must not cause immediate double-toggle
      input.clear();
      input.pollGamepad();
      expect(onTogglePause).toHaveBeenCalledTimes(1);

      // Release Start, then press Start again -> triggers resume
      currentPad = createMockGamepad({ pressedButtons: [] });
      input.pollGamepad();
      currentPad = createMockGamepad({ pressedButtons: [9] });
      input.pollGamepad();
      expect(onTogglePause).toHaveBeenCalledTimes(2);

      // Button 1 (B) or 8 (Select) triggers restart callback on rising edge
      currentPad = createMockGamepad({ pressedButtons: [1] });
      input.pollGamepad();
      input.pollGamepad();
      expect(onRestart).toHaveBeenCalledTimes(1);

      currentPad = createMockGamepad({ pressedButtons: [] });
      input.pollGamepad();
      currentPad = createMockGamepad({ pressedButtons: [8] });
      input.pollGamepad();
      expect(onRestart).toHaveBeenCalledTimes(2);
    });

    it('handles throwing or missing navigator.getGamepads safely without crashing', () => {
      const input = new InputSystem({
        getGamepads: () => {
          throw new Error('Blocked by Permissions-Policy');
        },
      });
      expect(input.isGamepadConnected()).toBe(false);
      expect(input.sampleFrame()).toEqual({ x: 0, z: 0, jumpPressed: false });
    });

    it('scales touch joystick input by touchSensitivity (0.6..1.6) and clamps to unit circle', () => {
      const input = new InputSystem();
      expect(input.getTouchSensitivity()).toBe(DEFAULT_TOUCH_SENSITIVITY);

      // Low sensitivity (0.6x)
      input.setTouchSensitivity(0.6);
      input.setTouchMove(0.5, 0);
      expect(input.peekFrame().x).toBeCloseTo(0.3, 4);

      // High sensitivity (1.6x) scales proportionally and clamps to unit circle
      input.setTouchSensitivity(1.6);
      expect(input.peekFrame().x).toBeCloseTo(0.8, 4);
      input.setTouchMove(0.8, 0.4);
      const clamped = input.peekFrame();
      expect(Math.hypot(clamped.x, clamped.z)).toBeCloseTo(1, 5);

      // Clamps out-of-range sensitivity values cleanly
      input.setTouchSensitivity(3.5);
      expect(input.getTouchSensitivity()).toBe(1.6);
      input.setTouchSensitivity(0.1);
      expect(input.getTouchSensitivity()).toBe(0.6);
    });
  });

  describe('SaveManager & ProgressionService Backward Compatibility & Extensions', () => {
    it('loads legacy V2 and V1 saves missing ghosts, touchLayout, and touchSensitivity cleanly', () => {
      const storage = new MemoryStorageAdapter();
      const base = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 10_000);
      const legacyV2WithoutNewFields = {
        schemaVersion: SAVE_SCHEMA_VERSION,
        updatedAt: base.updatedAt,
        levelRecords: base.levelRecords,
        settings: {
          audio: base.settings.audio,
          qualityPreset: base.settings.qualityPreset,
          reducedMotion: base.settings.reducedMotion,
          screenShakeEnabled: base.settings.screenShakeEnabled,
          hapticsEnabled: base.settings.hapticsEnabled,
          locale: base.settings.locale,
          respawnMode: base.settings.respawnMode,
        },
        selectedSkinId: base.selectedSkinId,
        unlockedSkinIds: base.unlockedSkinIds,
        achievements: base.achievements,
        stats: base.stats,
      };
      storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(legacyV2WithoutNewFields));

      const manager = new SaveManager({ storage, catalog: BUILTIN_LEVEL_CATALOG });
      const loadedV2 = manager.load();
      expect(loadedV2.status).toBe('ok');
      expect(loadedV2.data.ghosts).toEqual({});
      expect(resolveTouchSettings(loadedV2.data.settings)).toEqual({
        touchLayout: DEFAULT_TOUCH_LAYOUT,
        touchSensitivity: DEFAULT_TOUCH_SENSITIVITY,
      });

      // V1 save missing new fields migrates cleanly to V2 with empty ghosts & default touch fallback
      storage.setItem(
        SAVE_STORAGE_KEY,
        JSON.stringify({
          schemaVersion: 1,
          selectedSkinId: 'nebula-violet',
          settings: { qualityPreset: 'low' },
        }),
      );
      const migrated = manager.load();
      expect(migrated.status).toBe('migrated');
      expect(migrated.data.schemaVersion).toBe(2);
      expect(migrated.data.ghosts).toEqual({});
      expect(resolveTouchSettings(migrated.data.settings)).toEqual({
        touchLayout: 'right-jump',
        touchSensitivity: 1.0,
      });
    });

    it('persists PB ghosts and touch customization settings and only overwrites ghosts when faster', () => {
      const storage = new MemoryStorageAdapter();
      const service = createProgressionService({
        storage,
        catalog: BUILTIN_LEVEL_CATALOG,
        nowMs: () => 50_000,
      });

      let save = service.createDefault();
      save = updateTouchSettings(
        save,
        { touchLayout: 'left-jump', touchSensitivity: 1.35 },
        50_000,
      );
      expect(resolveTouchSettings(save.settings)).toEqual({
        touchLayout: 'left-jump',
        touchSensitivity: 1.35,
      });

      const firstGhost: LevelGhostRecord = {
        timeMs: 22_000,
        sampleIntervalMs: 150,
        samples: [
          [0, 1.5, 0],
          [0, 1.5, 10],
          [0, 1.5, 25],
        ],
        checkpointSplits: { 'cp-1': 8400 },
      };

      const r1 = recordLevelCompletion(save, makeSettlement({ timeMs: 22_000 }), firstGhost, {
        catalog: BUILTIN_LEVEL_CATALOG,
        nowMs: 51_000,
      });
      expect(r1.changed).toBe(true);
      expect(r1.nextSave.ghosts?.['orbit-01']).toEqual(firstGhost);
      save = r1.nextSave;

      // Slower run does NOT overwrite PB ghost
      const slowerGhost: LevelGhostRecord = {
        timeMs: 24_500,
        sampleIntervalMs: 150,
        samples: [[0, 1.5, 0]],
        checkpointSplits: { 'cp-1': 9200 },
      };
      const slowerMerge = recordLevelGhost(save, 'orbit-01', slowerGhost, 52_000);
      expect(slowerMerge.updated).toBe(false);
      expect(slowerMerge.nextSave.ghosts?.['orbit-01']?.timeMs).toBe(22_000);

      // Faster run DOES overwrite PB ghost
      const fasterGhost: LevelGhostRecord = {
        timeMs: 19_200,
        sampleIntervalMs: 150,
        samples: [
          [0, 1.5, 0],
          [0.5, 1.5, 14],
          [0, 1.5, 25],
        ],
        checkpointSplits: { 'cp-1': 7650 },
      };
      const r2 = service.recordLevelCompletion(save, makeSettlement({ timeMs: 19_200 }), fasterGhost);
      expect(r2.changed).toBe(true);
      expect(r2.nextSave.ghosts?.['orbit-01']?.timeMs).toBe(19_200);

      // Save and reload via SaveManager
      const write = service.save(r2.nextSave);
      expect(write).toEqual({ status: 'ok', notice: null });
      const reloaded = service.load();
      expect(reloaded.status).toBe('ok');
      expect(reloaded.data.settings.touchLayout).toBe('left-jump');
      expect(reloaded.data.settings.touchSensitivity).toBe(1.35);
      expect(reloaded.data.ghosts?.['orbit-01']).toEqual(fasterGhost);
    });
  });

  describe('GameSessionImpl & Title Orbit Camera Integration', () => {
    it('drives PB ghost playback, emits checkpoint:split deltas, captures completed ghost, and toggles title orbit mode', async () => {
      const world = new RouteBSpyWorldAdapter();
      const miniLevel = {
        schemaVersion: 1,
        id: 'route-b-track',
        name: '幽灵测试轨道',
        theme: 'orbit',
        spawn: [0, 1.5, 0],
        gravity: [0, -9.81, 0],
        fallY: -12,
        parSeconds: 30,
        comboWindowMs: 2000,
        platforms: [{ id: 'p1', type: 'box', position: [0, -0.25, 8], size: [5, 0.5, 24] }],
        coins: [],
        obstacles: [],
        checkpoints: [{ id: 'cp-mid', position: [0, 1.5, 6], radius: 1.5, respawnOffset: [0, 1, 0] }],
        decorations: [],
        goal: { position: [0, 1.5, 14], radius: 1.5 },
      };

      const session = new GameSessionImpl({
        world,
        initialLevels: [miniLevel],
      });

      const splitEvents: CheckpointSplitSnapshot[] = [];
      session.events.on('checkpoint:split', (split) => splitEvents.push(split));

      const pbGhost: LevelGhostRecord = {
        timeMs: 3000,
        sampleIntervalMs: 150,
        samples: [
          [0, 1.5, 0],
          [0, 1.5, 3],
          [0, 1.5, 6],
        ],
        checkpointSplits: { 'cp-mid': 500 },
      };

      session.setTitleOrbitMode(true);
      await session.load('route-b-track');
      expect(world.titleOrbitCalls.at(-1)).toBe(true);

      session.setGhostPlayback(pbGhost);
      expect(session.getDiagnostics().ghostActive).toBe(true);

      session.start();
      // Starting gameplay disables title orbit mode automatically
      expect(world.titleOrbitCalls.at(-1)).toBe(false);

      // Advance ~100ms (6 steps of 16.67ms) so elapsedMs ≈ 100ms, then reach checkpoint (ahead of 500ms PB!)
      for (let i = 0; i < 5; i += 1) {
        world.advanceFrame(1000 / 60);
      }
      world.setTelemetry({ position: [0, 1.5, 6], grounded: true });
      world.advanceFrame(1000 / 60);

      expect(splitEvents).toHaveLength(1);
      expect(splitEvents[0]!.checkpointId).toBe('cp-mid');
      expect(splitEvents[0]!.pbElapsedMs).toBe(500);
      expect(splitEvents[0]!.deltaMs!).toBeLessThan(0);
      expect(session.getSnapshot().latestSplit?.checkpointId).toBe('cp-mid');
      expect(world.ghostPoseCalls.some((pose) => pose !== null)).toBe(true);

      // Cross goal -> captures completed ghost and hides active PB ghost
      world.setTelemetry({ position: [0, 1.5, 14], grounded: true });
      world.advanceFrame(1000 / 60);

      expect(session.getPhase()).toBe('completed');
      const completedGhost = session.getLastCompletedGhost();
      expect(completedGhost).not.toBeNull();
      expect(completedGhost!.samples.length).toBeGreaterThanOrEqual(1);
      expect(completedGhost!.checkpointSplits['cp-mid']).toBe(splitEvents[0]!.elapsedMs);
      expect(world.ghostPoseCalls.at(-1)).toBeNull();

      session.dispose();
    });

    it('computes sweeping 3D title orbit poses normally and locks static hero angle under reducedMotion', () => {
      const spawn: Vec3 = [0, 1.5, 0];
      const pose0 = computeTitleOrbitCameraPose(spawn, 0, false);
      const pose5 = computeTitleOrbitCameraPose(spawn, 5, false);
      expect(pose0.position[0]).not.toBeCloseTo(pose5.position[0], 2);
      expect(pose0.target[2]).toBeGreaterThan(spawn[2]);

      const reduced0 = computeTitleOrbitCameraPose(spawn, 0, true);
      const reduced10 = computeTitleOrbitCameraPose(spawn, 10, true);
      expect(reduced0).toEqual(reduced10);
      expect(reduced0.position[2]).toBeLessThan(spawn[2]);
      expect(reduced0.target[2]).toBeGreaterThan(spawn[2]);
    });

    it('routes gamepad Start pause/resume, connection status, and touch sensitivity through GameSessionImpl', async () => {
      let currentPad: Gamepad | null = null;
      const originalGetGamepads = navigator.getGamepads;
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => [currentPad],
      });

      try {
        const world = new RouteBSpyWorldAdapter();
        const session = new GameSessionImpl({ world });
        await session.load('orbit-01');
        session.start();

        expect(session.getSnapshot().gamepadConnected).toBe(false);
        expect(session.getDiagnostics().gamepadConnected).toBe(false);

        // Touch sensitivity forwarding
        session.setTouchSensitivity(1.5);
        session.setTouchMove(0.5, 0);
        expect(session.getDiagnostics().input.x).toBeCloseTo(0.75, 4);
        session.clearInput();

        // Connect gamepad and press Start (9) -> pauses session
        currentPad = createMockGamepad({ pressedButtons: [9] });
        world.advanceFrame(17);
        expect(session.getPhase()).toBe('paused');
        expect(session.getSnapshot().gamepadConnected).toBe(true);
        expect(session.getDiagnostics().gamepadConnected).toBe(true);

        // Release Start and press Start again while paused -> resumes session
        currentPad = createMockGamepad({ pressedButtons: [] });
        world.advanceFrame(17);
        currentPad = createMockGamepad({ pressedButtons: [9] });
        world.advanceFrame(17);
        expect(session.getPhase()).toBe('playing');

        session.dispose();
      } finally {
        Object.defineProperty(navigator, 'getGamepads', {
          configurable: true,
          value: originalGetGamepads,
        });
      }
    });
  });
});
