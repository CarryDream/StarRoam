import { describe, expect, it } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import {
  LocalStorageAdapter,
  MemoryStorageAdapter,
  STORAGE_QUOTA_EXCEEDED_NOTICE,
  STORAGE_UNAVAILABLE_NOTICE,
  type StorageLike,
} from '@/game/adapters';
import {
  DEFAULT_AUDIO_SETTINGS,
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  STARTER_UNLOCKED_SKIN_IDS,
  type SaveDataV2,
} from '@/game/contracts';
import { SAVE_NOTICES, SaveManager, createDefaultSaveData } from '@/game/systems';

describe('SaveManager & StorageAdapters', () => {
  it('空存储加载返回 empty 状态与干净的 V2 默认存档（仅首关解锁）', () => {
    const storage = new MemoryStorageAdapter();
    const manager = new SaveManager({
      storage,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: () => 1_700_000_000_000,
    });

    const result = manager.load();
    expect(result.status).toBe('empty');
    expect(result.notice).toBeNull();
    expect(result.data.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(result.data.updatedAt).toBe(1_700_000_000_000);
    expect(result.data.selectedSkinId).toBe('classic-blue');
    expect(result.data.unlockedSkinIds).toEqual([...STARTER_UNLOCKED_SKIN_IDS]);
    expect(result.data.achievements).toEqual({});
    expect(result.data.stats).toEqual({
      totalCoinsCollected: 0,
      totalClears: 0,
      highestCombo: 0,
      portalsUsed: 0,
      zeroDeathClears: 0,
    });
    expect(result.data.settings).toEqual({
      audio: { ...DEFAULT_AUDIO_SETTINGS },
      qualityPreset: 'medium',
      reducedMotion: false,
      screenShakeEnabled: true,
      hapticsEnabled: false,
      locale: 'zh-CN',
      respawnMode: 'auto',
    });

    expect(result.data.levelRecords['orbit-01']?.unlocked).toBe(true);
    expect(result.data.levelRecords['orbit-01']?.completed).toBe(false);
    expect(result.data.levelRecords['orbit-02']?.unlocked).toBe(false);
    expect(result.data.levelRecords['orbit-03']?.unlocked).toBe(false);
    expect(result.data.levelRecords['orbit-04']?.unlocked).toBe(false);
    expect(result.data.levelRecords['orbit-05']?.unlocked).toBe(false);
  });

  it('支持完整 V2 存档往返读写（关卡进度、最佳分/用时、设置、皮肤、成就与统计）', () => {
    let clock = 1_700_000_001_000;
    const storage = new MemoryStorageAdapter();
    const manager = new SaveManager(storage, BUILTIN_LEVEL_CATALOG, {
      nowMs: () => clock,
    });

    const base = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, clock);
    const updated: SaveDataV2 = {
      ...base,
      levelRecords: {
        ...base.levelRecords,
        'orbit-01': {
          unlocked: true,
          completed: true,
          bestStars: 3,
          bestScore: 2450,
          bestTimeMs: 21450,
        },
        'orbit-02': {
          unlocked: true,
          completed: false,
          bestStars: 0,
          bestScore: 0,
          bestTimeMs: null,
        },
      },
      settings: {
        audio: {
          masterVolume: 0.65,
          musicVolume: 0.3,
          sfxVolume: 0.9,
          voiceVolume: 0.5,
          muted: true,
          voiceEnabled: false,
        },
        qualityPreset: 'high',
        reducedMotion: true,
        screenShakeEnabled: false,
        hapticsEnabled: true,
        locale: 'en-US',
        respawnMode: 'prompt',
      },
      selectedSkinId: 'energy-gold',
      unlockedSkinIds: ['classic-blue', 'nebula-violet', 'energy-gold'],
      achievements: {
        'first-clear': { id: 'first-clear', unlockedAt: 1_700_000_000_500 },
        'speed-runner': { id: 'speed-runner', unlockedAt: 1_700_000_000_500 },
      },
      stats: {
        totalCoinsCollected: 18,
        totalClears: 2,
        highestCombo: 6,
        portalsUsed: 3,
        zeroDeathClears: 1,
      },
    };

    clock = 1_700_000_002_000;
    const writeResult = manager.save(updated);
    expect(writeResult).toEqual({ status: 'ok', notice: null });

    const reloaded = manager.load();
    expect(reloaded.status).toBe('ok');
    expect(reloaded.notice).toBeNull();
    expect(reloaded.data).toEqual({
      ...updated,
      updatedAt: 1_700_000_002_000,
    });
  });

  it('完整性归一化：自动补齐基础皮肤、回退未解锁皮肤并确保首关解锁与目录完整', () => {
    const storage = new MemoryStorageAdapter();
    const malformedV2: SaveDataV2 = {
      ...createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1000),
      levelRecords: {
        'orbit-01': {
          unlocked: false,
          completed: false,
          bestStars: 0,
          bestScore: 0,
          bestTimeMs: null,
        },
      },
      selectedSkinId: 'ice-white',
      unlockedSkinIds: ['energy-gold'],
    };
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(malformedV2));

    const manager = new SaveManager({ storage, catalog: BUILTIN_LEVEL_CATALOG });
    const loaded = manager.load();
    expect(loaded.status).toBe('ok');
    expect(loaded.data.unlockedSkinIds).toContain('classic-blue');
    expect(loaded.data.unlockedSkinIds).toContain('nebula-violet');
    expect(loaded.data.unlockedSkinIds).toContain('energy-gold');
    expect(loaded.data.selectedSkinId).toBe('classic-blue');
    expect(loaded.data.levelRecords['orbit-01']?.unlocked).toBe(true);
    for (const item of BUILTIN_LEVEL_CATALOG) {
      expect(loaded.data.levelRecords[item.id]).toBeDefined();
    }
  });

  it('自动将 V1 旧版存档迁移至 V2 并立即写回存储', () => {
    const storage = new MemoryStorageAdapter();
    const legacyV1 = {
      schemaVersion: 1,
      updatedAt: 1_690_000_000_000,
      levelRecords: {
        'orbit-01': {
          unlocked: true,
          completed: true,
          bestStars: 2,
          bestScore: 1300,
          bestTimeMs: 31200,
        },
        'orbit-02': {
          unlocked: true,
          completed: false,
          bestStars: 0,
          bestScore: 0,
          bestTimeMs: null,
        },
      },
      settings: {
        audio: {
          masterVolume: 0.5,
          muted: false,
        },
        qualityPreset: 'low',
        locale: 'en-US',
      },
      selectedSkinId: 'nebula-violet',
    };
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(legacyV1));

    const manager = new SaveManager({
      storage,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: () => 1_700_000_123_000,
    });

    const migrated = manager.load();
    expect(migrated.status).toBe('migrated');
    expect(migrated.migratedFromVersion).toBe(1);
    expect(migrated.notice).toBe(SAVE_NOTICES.migrated);
    expect(migrated.data.schemaVersion).toBe(2);
    expect(migrated.data.updatedAt).toBe(1_700_000_123_000);
    expect(migrated.data.levelRecords['orbit-01']?.bestScore).toBe(1300);
    expect(migrated.data.levelRecords['orbit-02']?.unlocked).toBe(true);
    expect(migrated.data.levelRecords['orbit-05']?.unlocked).toBe(false);
    expect(migrated.data.settings.qualityPreset).toBe('low');
    expect(migrated.data.settings.locale).toBe('en-US');
    expect(migrated.data.settings.respawnMode).toBe('auto');
    expect(migrated.data.settings.audio.masterVolume).toBe(0.5);
    expect(migrated.data.settings.audio.sfxVolume).toBe(DEFAULT_AUDIO_SETTINGS.sfxVolume);
    expect(migrated.data.selectedSkinId).toBe('nebula-violet');
    expect(migrated.data.unlockedSkinIds).toEqual(['classic-blue', 'nebula-violet']);
    expect(migrated.data.stats.totalClears).toBe(1);

    // 验证已立即以 V2 格式回写至存储，再次加载为 ok 且无迁移提示
    const persistedRaw = storage.getItem(SAVE_STORAGE_KEY);
    expect(persistedRaw).not.toBeNull();
    expect(JSON.parse(persistedRaw!).schemaVersion).toBe(2);

    const secondLoad = manager.load();
    expect(secondLoad.status).toBe('ok');
    expect(secondLoad.notice).toBeNull();
  });

  it('损坏 JSON 字符串时恢复干净默认值并覆写存储且返回提示', () => {
    const storage = new MemoryStorageAdapter({
      initialData: { [SAVE_STORAGE_KEY]: '{broken-json:::' },
    });
    const manager = new SaveManager({
      storage,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: () => 1_700_000_555_000,
    });

    const result = manager.load();
    expect(result.status).toBe('corrupted-reset');
    expect(result.notice).toBe(SAVE_NOTICES.corruptedReset);
    expect(result.data).toEqual(createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1_700_000_555_000));

    // 存储已被干净默认值覆盖
    const reload = manager.load();
    expect(reload.status).toBe('ok');
    expect(reload.notice).toBeNull();
  });

  it('不支持的未来版本号或非法 Zod 结构时安全重置为默认存档并返回提示', () => {
    const invalidPayloads = [
      JSON.stringify({ schemaVersion: 99, updatedAt: 1000 }),
      JSON.stringify({ schemaVersion: 2, updatedAt: 1000 }), // 缺少必填字段
      JSON.stringify({
        ...createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1000),
        levelRecords: {
          'orbit-01': {
            unlocked: true,
            completed: true,
            bestStars: 5, // 超出 0..3
            bestScore: 100,
            bestTimeMs: 1000,
          },
        },
      }),
      JSON.stringify(['unexpected-array']),
    ];

    for (const payload of invalidPayloads) {
      const storage = new MemoryStorageAdapter({
        initialData: { [SAVE_STORAGE_KEY]: payload },
      });
      const manager = new SaveManager({
        storage,
        catalog: BUILTIN_LEVEL_CATALOG,
        nowMs: () => 2000,
      });

      const result = manager.load();
      expect(result.status).toBe('corrupted-reset');
      expect(result.notice).toBe(SAVE_NOTICES.corruptedReset);
      expect(result.data.schemaVersion).toBe(2);
      expect(result.data.levelRecords['orbit-01']?.unlocked).toBe(true);
    }
  });

  it('存储配额耗尽（MemoryStorageAdapter maxBytes 与 LocalStorageAdapter QuotaExceededError）均不抛异常', () => {
    // 1. MemoryStorageAdapter maxBytes 确定性配额测试
    const tightMemory = new MemoryStorageAdapter({ maxBytes: 48 });
    const memoryManager = new SaveManager({
      storage: tightMemory,
      catalog: BUILTIN_LEVEL_CATALOG,
    });
    const saveData = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 5000);
    const memWrite = memoryManager.save(saveData);
    expect(memWrite).toEqual({
      status: 'quota-exceeded',
      notice: STORAGE_QUOTA_EXCEEDED_NOTICE,
    });

    // 2. LocalStorageAdapter 跨浏览器 DOMException / 错误码配额识别
    const quotaErrors: unknown[] = [
      Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' }),
      Object.assign(new Error('Firefox quota'), { name: 'NS_ERROR_DOM_QUOTA_REACHED' }),
      { code: 22 },
      { code: 1014 },
    ];

    for (const quotaErr of quotaErrors) {
      const fakeStorage: StorageLike = {
        getItem: () => null,
        setItem: () => {
          throw quotaErr;
        },
        removeItem: () => undefined,
      };
      const adapter = new LocalStorageAdapter(fakeStorage);
      const manager = new SaveManager({ storage: adapter, catalog: BUILTIN_LEVEL_CATALOG });
      const res = manager.save(saveData);
      expect(res).toEqual({
        status: 'quota-exceeded',
        notice: STORAGE_QUOTA_EXCEEDED_NOTICE,
      });
    }
  });

  it('LocalStorageAdapter 与 MemoryStorageAdapter 在不可用或 SecurityError 时安全降级不抛异常', () => {
    // 1. 缺失 storage（模拟 SSR / 禁用 localStorage）
    const nullAdapter = new LocalStorageAdapter(null);
    expect(nullAdapter.isAvailable()).toBe(false);
    expect(nullAdapter.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(nullAdapter.setItem(SAVE_STORAGE_KEY, '{}')).toEqual({
      status: 'unavailable',
      notice: STORAGE_UNAVAILABLE_NOTICE,
    });
    expect(() => nullAdapter.removeItem(SAVE_STORAGE_KEY)).not.toThrow();

    const nullManager = new SaveManager({ storage: nullAdapter, catalog: BUILTIN_LEVEL_CATALOG });
    const nullLoad = nullManager.load();
    expect(nullLoad.status).toBe('unavailable');
    expect(nullLoad.notice).toBe(STORAGE_UNAVAILABLE_NOTICE);

    // 2. 访问存储抛出 SecurityError
    const securityError = Object.assign(new Error('Blocked by browser'), {
      name: 'SecurityError',
    });
    const throwingProvider = new LocalStorageAdapter(() => {
      throw securityError;
    });
    expect(throwingProvider.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(throwingProvider.setItem(SAVE_STORAGE_KEY, '{}')).toEqual({
      status: 'unavailable',
      notice: STORAGE_UNAVAILABLE_NOTICE,
    });

    const throwingMethods = new LocalStorageAdapter({
      getItem: () => {
        throw securityError;
      },
      setItem: () => {
        throw securityError;
      },
      removeItem: () => {
        throw securityError;
      },
    });
    const secManager = new SaveManager({
      storage: throwingMethods,
      catalog: BUILTIN_LEVEL_CATALOG,
    });
    expect(secManager.load().status).toBe('unavailable');
    expect(secManager.save(createDefaultSaveData(BUILTIN_LEVEL_CATALOG)).status).toBe(
      'unavailable',
    );

    // 3. MemoryStorageAdapter simulateUnavailable
    const unavailableMem = new MemoryStorageAdapter({ simulateUnavailable: true });
    const memManager = new SaveManager({
      storage: unavailableMem,
      catalog: BUILTIN_LEVEL_CATALOG,
    });
    expect(memManager.load().status).toBe('unavailable');
    expect(memManager.save(createDefaultSaveData(BUILTIN_LEVEL_CATALOG))).toEqual({
      status: 'unavailable',
      notice: STORAGE_UNAVAILABLE_NOTICE,
    });
  });

  it('LocalStorageAdapter 默认对接 window.localStorage 正常持久化读写与清理', () => {
    const key = 'starroam.save.test.browser';
    const adapter = new LocalStorageAdapter();
    adapter.removeItem(key);

    const manager = new SaveManager({
      storage: adapter,
      catalog: BUILTIN_LEVEL_CATALOG,
      storageKey: key,
      nowMs: () => 55_000,
    });

    expect(manager.load().status).toBe('empty');
    const data = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 55_000);
    data.selectedSkinId = 'nebula-violet';
    expect(manager.save(data)).toEqual({ status: 'ok', notice: null });

    const loaded = manager.load();
    expect(loaded.status).toBe('ok');
    expect(loaded.data.selectedSkinId).toBe('nebula-violet');

    adapter.removeItem(key);
    expect(manager.load().status).toBe('empty');
  });

  it('reset() 清除已有进度并将干净默认存档写回存储', () => {
    let clock = 1000;
    const storage = new MemoryStorageAdapter();
    const manager = new SaveManager({
      storage,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: () => clock,
    });

    const progressed = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, clock);
    progressed.selectedSkinId = 'energy-gold';
    progressed.unlockedSkinIds = ['classic-blue', 'nebula-violet', 'energy-gold'];
    progressed.achievements['first-clear'] = { id: 'first-clear', unlockedAt: 900 };
    progressed.stats.totalCoinsCollected = 42;
    progressed.levelRecords['orbit-01'] = {
      unlocked: true,
      completed: true,
      bestStars: 3,
      bestScore: 3000,
      bestTimeMs: 18000,
    };
    manager.save(progressed);

    clock = 9000;
    const resetData = manager.reset();
    expect(resetData).toEqual(createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 9000));

    const reloaded = manager.load();
    expect(reloaded.status).toBe('ok');
    expect(reloaded.notice).toBeNull();
    expect(reloaded.data).toEqual(resetData);
    expect(reloaded.data.achievements).toEqual({});
    expect(reloaded.data.stats.totalCoinsCollected).toBe(0);
    expect(reloaded.data.selectedSkinId).toBe('classic-blue');
  });
});
