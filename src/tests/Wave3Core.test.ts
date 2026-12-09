import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import { MemoryStorageAdapter } from '@/game/adapters';
import {
  DEFAULT_ENDLESS_RECORD,
  ENDLESS_THEME_CHOICES,
  MAX_CUSTOM_LEVELS,
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  parseLevelConfig,
  type BallTelemetry,
  type EndlessThemeChoice,
  type LevelConfig,
  type LevelEntityCounts,
  type Vec3,
  type WorldAdapter,
} from '@/game/contracts';
import {
  GameSessionImpl,
  MAX_WORKSHOP_HISTORY,
  WORKSHOP_SHARE_CODE_PREFIX,
  WORKSHOP_TEMPLATES,
  addWorkshopElement,
  createProgressionService,
  createWorkshopDraft,
  createWorkshopElementId,
  createWorkshopHistory,
  decodeLevelShareCode,
  deleteCustomLevelEntry,
  deleteWorkshopElement,
  encodeLevelShareCode,
  generateEndlessLevel,
  getDailyEndlessDateKey,
  listWorkshopElements,
  pushWorkshopDraft,
  recordEndlessRun,
  redoWorkshop,
  resolveCustomLevels,
  resolveEndlessRecord,
  saveCustomLevelEntry,
  snapToWorkshopGrid,
  undoWorkshop,
  updateWorkshopElement,
  validateWorkshopDraft,
} from '@/game/core';
import { SaveManager, createDefaultSaveData } from '@/game/systems';

function createStubWorld(): WorldAdapter & { loadedConfigs: LevelConfig[] } {
  const loadedConfigs: LevelConfig[] = [];
  let spawn: Vec3 = [0, 1.5, 0];
  let ballPos: Vec3 = [0, 1.5, 0];

  return {
    loadedConfigs,
    init: vi.fn(async () => undefined),
    loadLevel: vi.fn(async () => undefined),
    loadLevelConfig: vi.fn(async (config: LevelConfig) => {
      loadedConfigs.push(config);
      spawn = [...config.spawn];
      ballPos = [...config.spawn];
    }),
    stepPhysics: vi.fn(),
    renderFrame: vi.fn(),
    startLoop: vi.fn(),
    stopLoop: vi.fn(),
    resize: vi.fn(),
    resetEntities: vi.fn(() => {
      ballPos = [...spawn];
    }),
    getBallTelemetry: vi.fn(
      (): BallTelemetry => ({
        position: [...ballPos],
        linearVelocity: [0, 0, 0],
        grounded: true,
      }),
    ),
    getLevelEntityCounts: vi.fn(
      (): LevelEntityCounts => ({
        meshes: 12,
        bodies: 8,
      }),
    ),
    getSpawnPosition: vi.fn((): Vec3 => [...spawn]),
    dispose: vi.fn(),
  };
}

describe('Wave 3 Core Engines — Endless Cosmic Highway Generator', () => {
  it('formats daily date keys cleanly in YYYY-MM-DD', () => {
    expect(getDailyEndlessDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(getDailyEndlessDateKey(new Date(2026, 11, 9))).toBe('2026-12-09');
  });

  it('fuzzes 50 distinct seeds across all 4 themes and daily/free modes with 100% schema validity and determinism', () => {
    const modes = ['daily', 'free'] as const;

    for (let i = 0; i < 50; i += 1) {
      const theme: EndlessThemeChoice = ENDLESS_THEME_CHOICES[i % ENDLESS_THEME_CHOICES.length]!;
      const mode = modes[i % 2]!;
      const seed =
        mode === 'daily'
          ? `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`
          : `NOVA-SEED-${i * 37 + 11}`;

      const first = generateEndlessLevel({ seed, mode, theme });
      const second = generateEndlessLevel({ seed, mode, theme });

      // 1. Strict deterministic repeatability
      expect(second).toEqual(first);

      // 2. Passes parseLevelConfig cleanly
      const reparsed = parseLevelConfig(first.level);
      expect(reparsed.id).toBe(first.level.id);
      expect(first.level.id.startsWith(`endless-${theme}-`)).toBe(true);
      expect(first.theme).toBe(theme);

      // 3. Length >= 250m, positive coins and checkpoints, safe fallY
      expect(first.estimatedLengthM).toBeGreaterThanOrEqual(250);
      expect(first.level.goal.position[2]).toBeGreaterThanOrEqual(250);
      expect(first.level.coins.length).toBeGreaterThan(10);
      expect(first.level.checkpoints.length).toBeGreaterThanOrEqual(2);
      expect(first.level.fallY).toBeLessThan(first.level.spawn[1] - 10);

      // 4. Theme physics tuning verification
      if (theme === 'crystal') {
        const boxOrRamp = first.level.platforms.filter(
          (p) => p.type === 'box' || p.type === 'ramp' || p.type === 'collapsing',
        );
        expect(boxOrRamp.length).toBeGreaterThan(0);
        expect(boxOrRamp.every((p) => p.friction === 0.38)).toBe(true);
      } else if (theme === 'zerog') {
        expect(first.level.gravity).toEqual([0, -7.2, 0]);
      } else {
        expect(first.level.gravity).toEqual([0, -9.81, 0]);
      }
    }
  });

  it('produces distinct tracks for distinct seeds and resolves auto theme deterministically', () => {
    const a = generateEndlessLevel({ seed: '2026-12-09', mode: 'daily' });
    const b = generateEndlessLevel({ seed: '2026-12-09', mode: 'daily' });
    const c = generateEndlessLevel({ seed: '2026-12-10', mode: 'daily' });

    expect(a).toEqual(b);
    expect(a.level.id).not.toBe(c.level.id);
    expect(ENDLESS_THEME_CHOICES).toContain(a.theme);
    expect(a.seedLabel).toBe('DAILY-2026-12-09');
  });
});

describe('Wave 3 Core Engines — P10 Level Workshop Engine', () => {
  it('provides valid playable starter templates (~75m starter-hyperway and ~65m pinball-arena)', () => {
    expect(WORKSHOP_TEMPLATES.map((t) => t.id)).toEqual(['starter-hyperway', 'pinball-arena']);

    const hyperway = createWorkshopDraft('starter-hyperway');
    const pinball = createWorkshopDraft('pinball-arena');

    expect(validateWorkshopDraft(hyperway).valid).toBe(true);
    expect(validateWorkshopDraft(pinball).valid).toBe(true);
    expect(hyperway.goal.position[2]).toBe(75);
    expect(pinball.goal.position[2]).toBe(65);

    // Mutating returned draft does not pollute template source
    hyperway.name = 'Mutated';
    expect(createWorkshopDraft('starter-hyperway').name).not.toBe('Mutated');
  });

  it('snaps coordinates cleanly to 0.5m and 1.0m grids', () => {
    expect(snapToWorkshopGrid(1.24, 0.5)).toBe(1.0);
    expect(snapToWorkshopGrid(1.26, 0.5)).toBe(1.5);
    expect(snapToWorkshopGrid(-0.1, 0.5)).toBe(0);
    expect(snapToWorkshopGrid(3.49, 1.0)).toBe(3);
    expect(snapToWorkshopGrid(3.51, 1.0)).toBe(4);
    expect(snapToWorkshopGrid(Number.NaN, 0.5)).toBe(0);
  });

  it('supports immutable add, update/move, delete, and element listing across all block types', () => {
    const initial = createWorkshopDraft('starter-hyperway');
    const bumperId = createWorkshopElementId(initial, 'bumper');
    const withBumper = addWorkshopElement(initial, 'bumper', [1.26, 2.01, 48.24], {
      id: bumperId,
      gridSize: 0.5,
    });

    // Immutability check
    expect(initial.obstacles.length).toBe(0);
    expect(withBumper.obstacles.length).toBe(1);
    expect(withBumper.obstacles[0]).toMatchObject({
      id: bumperId,
      type: 'bumper',
      position: [1.5, 2, 48],
    });

    const moved = updateWorkshopElement(
      withBumper,
      bumperId,
      { position: [2.74, 2.0, 50.26], bounceSpeed: 11.5 },
      { gridSize: 0.5 },
    );
    expect(moved.obstacles[0]).toMatchObject({
      id: bumperId,
      position: [2.5, 2, 50.5],
      bounceSpeed: 11.5,
    });

    const withAllExtras = addWorkshopElement(
      addWorkshopElement(
        addWorkshopElement(moved, 'shield', [0, 3, 55]),
        'jump',
        [0, 2, 46],
      ),
      'goal',
      [0, 3.1, 76.4],
      { gridSize: 0.5 },
    );
    expect(withAllExtras.goal.position).toEqual([0, 3, 76.5]);
    expect(validateWorkshopDraft(withAllExtras).valid).toBe(true);

    const listed = listWorkshopElements(withAllExtras);
    expect(listed.some((item) => item.id === bumperId && item.blockType === 'bumper')).toBe(true);
    expect(listed.some((item) => item.id === 'goal' && item.blockType === 'goal')).toBe(true);

    const deleted = deleteWorkshopElement(withAllExtras, bumperId);
    expect(deleted.obstacles.length).toBe(0);
    // Goal cannot be deleted
    expect(deleteWorkshopElement(deleted, 'goal')).toBe(deleted);
  });

  it('maintains undo/redo stack up to cap 40 and clears redo branch on new push', () => {
    const base = createWorkshopDraft('starter-hyperway');
    let history = createWorkshopHistory(base);

    const step1 = addWorkshopElement(history.present, 'coin', [0, 3, 50], { id: 'c-undo-1' });
    history = pushWorkshopDraft(history, step1);
    const step2 = addWorkshopElement(history.present, 'coin', [1, 3, 52], { id: 'c-undo-2' });
    history = pushWorkshopDraft(history, step2);

    expect(history.past).toHaveLength(2);
    expect(history.present.coins.some((c) => c.id === 'c-undo-2')).toBe(true);

    history = undoWorkshop(history);
    expect(history.present.coins.some((c) => c.id === 'c-undo-2')).toBe(false);
    expect(history.present.coins.some((c) => c.id === 'c-undo-1')).toBe(true);
    expect(history.future).toHaveLength(1);

    history = redoWorkshop(history);
    expect(history.present.coins.some((c) => c.id === 'c-undo-2')).toBe(true);
    expect(history.future).toHaveLength(0);

    // Undo once then push new edit -> clears future
    history = undoWorkshop(history);
    const branchEdit = addWorkshopElement(history.present, 'coin', [-1, 3, 54], { id: 'c-branch' });
    history = pushWorkshopDraft(history, branchEdit);
    expect(history.future).toHaveLength(0);
    expect(history.present.coins.some((c) => c.id === 'c-branch')).toBe(true);

    // Push 55 edits -> past capped at MAX_WORKSHOP_HISTORY (40)
    for (let i = 0; i < 55; i += 1) {
      const next = updateWorkshopElement(history.present, 'goal', {
        position: [0, 3, 75 + i],
      });
      history = pushWorkshopDraft(history, next);
    }
    expect(history.past).toHaveLength(MAX_WORKSHOP_HISTORY);
  });

  it('returns clear human-readable Zod diagnostics for invalid drafts', () => {
    const draft = createWorkshopDraft('starter-hyperway');
    const broken: LevelConfig = {
      ...draft,
      gravity: [0, 5, 0], // positive gravity invalid
      platforms: [], // no platforms + no spawn support
      goal: { position: [0, 1.5, 0.2], radius: 1.5 }, // overlaps spawn
    };

    const result = validateWorkshopDraft(broken);
    expect(result.valid).toBe(false);
    expect(result.config).toBeNull();
    expect(result.errors.length).toBeGreaterThanOrEqual(2);
    expect(result.errors.some((msg) => msg.includes('gravity'))).toBe(true);
    expect(result.errors.some((msg) => msg.includes('platforms'))).toBe(true);
  });

  it('encodes/decodes SR1: share-codes with UTF-8 Chinese metadata, accepts raw JSON, and rejects malformed inputs', () => {
    const draft = addWorkshopElement(createWorkshopDraft('pinball-arena'), 'laser', [0, 0, 48], {
      id: 'ws-laser-share',
    });
    draft.name = '星河工坊测试赛道 ✨';

    const code = encodeLevelShareCode(draft);
    expect(code.startsWith(WORKSHOP_SHARE_CODE_PREFIX)).toBe(true);
    expect(code).not.toMatch(/[+/=]/);

    const decoded = decodeLevelShareCode(code);
    expect(decoded.valid).toBe(true);
    expect(decoded.errors).toEqual([]);
    expect(decoded.config).toEqual(parseLevelConfig(draft));

    // Accepts raw JSON as well
    const fromRawJson = decodeLevelShareCode(JSON.stringify(draft));
    expect(fromRawJson.valid).toBe(true);
    expect(fromRawJson.config?.name).toBe('星河工坊测试赛道 ✨');

    // Rejects malformed share codes & bad JSON cleanly
    expect(decodeLevelShareCode('').valid).toBe(false);
    expect(decodeLevelShareCode('SR1:!!!not-base64!!!').valid).toBe(false);
    expect(decodeLevelShareCode('SR1:a').valid).toBe(false);
    expect(decodeLevelShareCode('{not-json').valid).toBe(false);
    expect(decodeLevelShareCode(JSON.stringify({ schemaVersion: 1, id: 'bad' })).valid).toBe(false);
  });
});

describe('Wave 3 Core Engines — Session registerLevel, Music Theme & Save V2 Persistence', () => {
  it('registers and loads custom Workshop and Endless levels via GameSessionImpl with theme-matched musicTheme', async () => {
    const world = createStubWorld();
    const session = new GameSessionImpl({ world });

    const customLevel = createWorkshopDraft('pinball-arena');
    customLevel.id = 'custom-workshop-demo';
    session.registerLevel(customLevel);
    expect(session.listLevelIds()).toContain('custom-workshop-demo');

    await session.load('custom-workshop-demo');
    expect(session.getPhase()).toBe('ready');
    expect(session.getSnapshot().levelId).toBe('custom-workshop-demo');
    expect(world.loadedConfigs.at(-1)?.id).toBe('custom-workshop-demo');
    expect(session.getDiagnostics().musicTheme).toBe('orbit');

    // Verify Endless music theme resolution for hyperway, crystal, zerog
    for (const theme of ['hyperway', 'crystal', 'zerog'] as const) {
      const course = generateEndlessLevel({ seed: `THEME-${theme}`, mode: 'free', theme });
      session.registerLevel(course.level);
      await session.load(course.level.id);
      expect(session.getPhase()).toBe('ready');
      expect(session.getDiagnostics().musicTheme).toBe(theme);
    }

    session.dispose();
  });

  it('persists endlessRecord and customLevels (max 12) on SaveDataV2 while preserving V1/V2 backward compatibility', () => {
    let clock = 1_700_100_000_000;
    const storage = new MemoryStorageAdapter();
    const service = createProgressionService({
      storage,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: () => clock,
    });

    // 1. Default save resolves clean defaults without breaking legacy shape
    const initial = service.createDefault();
    expect(initial.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(resolveEndlessRecord(initial)).toEqual(DEFAULT_ENDLESS_RECORD);
    expect(resolveCustomLevels(initial)).toEqual([]);

    // 2. Record free endless run, daily run, higher daily run, and next-day daily rollover
    let save = recordEndlessRun(initial, { distanceM: 310.4, score: 4200 }, (clock += 1000));
    expect(resolveEndlessRecord(save)).toEqual({
      bestDistanceM: 310.4,
      bestScore: 4200,
      dailyDateKey: null,
      dailyBestDistanceM: 0,
      dailyBestScore: 0,
      runsPlayed: 1,
    });

    save = service.recordEndlessRun(save, {
      distanceM: 280,
      score: 5100,
      dailyDateKey: '2026-12-09',
    });
    expect(service.resolveEndlessRecord(save)).toEqual({
      bestDistanceM: 310.4,
      bestScore: 5100,
      dailyDateKey: '2026-12-09',
      dailyBestDistanceM: 280,
      dailyBestScore: 5100,
      runsPlayed: 2,
    });

    // Next day resets dailyBest* while keeping global best*
    clock += 1000;
    save = service.recordEndlessRun(save, {
      distanceM: 195,
      score: 2600,
      dailyDateKey: '2026-12-10',
    });
    expect(service.resolveEndlessRecord(save)).toEqual({
      bestDistanceM: 310.4,
      bestScore: 5100,
      dailyDateKey: '2026-12-10',
      dailyBestDistanceM: 195,
      dailyBestScore: 2600,
      runsPlayed: 3,
    });

    // 3. Save 14 custom levels -> capped strictly at MAX_CUSTOM_LEVELS (12), newest kept
    const baseDraft = createWorkshopDraft('starter-hyperway');
    for (let i = 1; i <= 14; i += 1) {
      clock += 1000;
      const cfg: LevelConfig = {
        ...baseDraft,
        id: `custom-slot-${i}`,
        name: `自定义赛道 ${i}`,
      };
      save = saveCustomLevelEntry(
        save,
        { id: cfg.id, name: cfg.name ?? cfg.id, config: cfg },
        clock,
      );
    }
    expect(resolveCustomLevels(save)).toHaveLength(MAX_CUSTOM_LEVELS);
    expect(resolveCustomLevels(save)[0]?.id).toBe('custom-slot-14');
    expect(resolveCustomLevels(save).some((e) => e.id === 'custom-slot-1')).toBe(false);
    expect(resolveCustomLevels(save).some((e) => e.id === 'custom-slot-2')).toBe(false);

    // Delete one entry
    save = deleteCustomLevelEntry(save, 'custom-slot-14', (clock += 1000));
    expect(resolveCustomLevels(save)).toHaveLength(MAX_CUSTOM_LEVELS - 1);
    expect(resolveCustomLevels(save).some((e) => e.id === 'custom-slot-14')).toBe(false);

    // 4. Round-trip persist via SaveManager
    expect(service.save(save).status).toBe('ok');
    const reloaded = service.load();
    expect(reloaded.status).toBe('ok');
    expect(reloaded.data.schemaVersion).toBe(2);
    expect(reloaded.data.endlessRecord).toEqual(save.endlessRecord);
    expect(reloaded.data.customLevels).toHaveLength(MAX_CUSTOM_LEVELS - 1);
    expect(reloaded.data.customLevels?.[0]?.id).toBe('custom-slot-13');

    // 5. Legacy V2 save (without endlessRecord / customLevels) and V1 migration stay 100% intact
    const legacyV2 = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1000);
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(legacyV2));
    const legacyManager = new SaveManager({ storage, catalog: BUILTIN_LEVEL_CATALOG });
    const legacyLoad = legacyManager.load();
    expect(legacyLoad.status).toBe('ok');
    expect(legacyLoad.data.endlessRecord).toBeUndefined();
    expect(legacyLoad.data.customLevels).toBeUndefined();
  });
});
