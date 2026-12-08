import { describe, expect, it } from 'vitest';
import { BUILTIN_LEVEL_CATALOG } from '@/content/levels';
import {
  ACHIEVEMENT_DEFINITIONS,
  SKIN_UNLOCK_RULES,
  type LevelSettlement,
  type SaveDataV2,
} from '@/game/contracts';
import {
  AchievementSystem,
  createDefaultSaveData,
  evaluateGrowthProgress,
} from '@/game/systems';

function makeSettlement(overrides: Partial<LevelSettlement> = {}): LevelSettlement {
  return {
    levelId: 'orbit-01',
    levelName: '星际起点',
    score: 1200,
    timeMs: 35_000,
    parSeconds: 45,
    collectedCoins: 6,
    totalCoins: 10,
    collectionRate: 0.6,
    deaths: 1,
    maxCombo: 2,
    stars: 1,
    starBreakdown: [
      { id: 'completed', earned: true, label: '抵达终点', detail: '' },
      { id: 'collection', earned: false, label: '金币收集 ≥ 80%', detail: '' },
      { id: 'mastery', earned: false, label: '零死亡且达标', detail: '' },
    ],
    isNewRecord: false,
    previousRecord: null,
    ...overrides,
  };
}

describe('AchievementSystem & evaluateGrowthProgress', () => {
  it('按精确条件解锁全部 10 项成就且边界值以下绝不误触发', () => {
    let save = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1000);

    // 0. 无进度变化时返回 changed: false 且不解锁任何成就或新皮肤
    const idle = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: 1500,
    });
    expect(idle.changed).toBe(false);
    expect(idle.nextSave).toBe(save);
    expect(idle.newlyUnlockedAchievements).toEqual([]);
    expect(idle.newlyUnlockedSkinIds).toEqual([]);

    // 1. first-clear（且 deaths=1、非全金币、非 3 星时仅解锁 first-clear）
    const r1 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({
        levelId: 'orbit-02',
        deaths: 1,
        collectedCoins: 5,
        totalCoins: 10,
        stars: 1,
        timeMs: 50_000,
        parSeconds: 45,
      }),
      nowMs: 2000,
    });
    expect(r1.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['first-clear']);
    expect(r1.nextSave.achievements['first-clear']).toEqual({
      id: 'first-clear',
      unlockedAt: 2000,
    });
    save = r1.nextSave;

    // 2. coin-collector（29 枚不解锁，第 30 枚精确解锁）
    const rCoin29 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      coinsGainedDelta: 29,
      nowMs: 3000,
    });
    expect(rCoin29.newlyUnlockedAchievements).toEqual([]);
    expect(rCoin29.nextSave.stats.totalCoinsCollected).toBe(29);
    save = rCoin29.nextSave;

    const rCoin30 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      coinsGainedDelta: 1,
      nowMs: 3100,
    });
    expect(rCoin30.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['coin-collector']);
    save = rCoin30.nextSave;

    // 3. all-coins-stage（totalCoins=0 或 9/10 不解锁，10/10 精确解锁）
    const rZeroTotalCoins = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({
        levelId: 'orbit-02',
        deaths: 1,
        collectedCoins: 0,
        totalCoins: 0,
        stars: 1,
      }),
      nowMs: 3500,
    });
    expect(rZeroTotalCoins.newlyUnlockedAchievements).toEqual([]);
    save = rZeroTotalCoins.nextSave;

    const rAllCoins = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({
        levelId: 'orbit-02',
        deaths: 1,
        collectedCoins: 10,
        totalCoins: 10,
        stars: 2,
      }),
      nowMs: 4000,
    });
    expect(rAllCoins.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['all-coins-stage']);
    save = rAllCoins.nextSave;

    // 4. zero-death-clear（0 死亡但超过目标时间、仅 2 星，解锁 zero-death-clear 而不解锁 speed-runner）
    const rZeroDeath = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({
        levelId: 'orbit-02',
        deaths: 0,
        collectedCoins: 8,
        totalCoins: 10,
        stars: 2,
        timeMs: 45_001,
        parSeconds: 45,
      }),
      nowMs: 5000,
    });
    expect(rZeroDeath.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['zero-death-clear']);
    save = rZeroDeath.nextSave;

    // 5. speed-runner（timeMs === parSeconds * 1000 且 0 死亡且 3 星精确边界解锁）
    const rSpeedFailOverPar = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({
        levelId: 'orbit-02',
        deaths: 0,
        collectedCoins: 9,
        totalCoins: 10,
        stars: 3,
        timeMs: 45_001,
        parSeconds: 45,
      }),
      nowMs: 5500,
    });
    expect(rSpeedFailOverPar.newlyUnlockedAchievements).toEqual([]);
    save = rSpeedFailOverPar.nextSave;

    const rSpeedPass = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({
        levelId: 'orbit-02',
        deaths: 0,
        collectedCoins: 9,
        totalCoins: 10,
        stars: 3,
        timeMs: 45_000,
        parSeconds: 45,
      }),
      nowMs: 6000,
    });
    expect(rSpeedPass.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['speed-runner']);
    save = rSpeedPass.nextSave;

    // 6 & 7. combo-master-5（4 不解锁，5 解锁）与 combo-legend-10（9 不解锁，10 解锁）
    const rCombo4 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      comboCount: 4,
      nowMs: 6500,
    });
    expect(rCombo4.newlyUnlockedAchievements).toEqual([]);
    save = rCombo4.nextSave;

    const rCombo5 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      comboCount: 5,
      nowMs: 7000,
    });
    expect(rCombo5.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['combo-master-5']);
    expect(rCombo5.newlyUnlockedSkinIds).toContain('flame-red');
    save = rCombo5.nextSave;

    const rCombo9 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      comboCount: 9,
      nowMs: 7500,
    });
    expect(rCombo9.newlyUnlockedAchievements).toEqual([]);
    save = rCombo9.nextSave;

    const rCombo10 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      comboCount: 10,
      nowMs: 8000,
    });
    expect(rCombo10.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['combo-legend-10']);
    save = rCombo10.nextSave;

    // 8. portal-voyager（0 不解锁，1 精确解锁）
    const rPortal0 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      portalUsedDelta: 0,
      nowMs: 8500,
    });
    expect(rPortal0.newlyUnlockedAchievements).toEqual([]);

    const rPortal1 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      portalUsedDelta: 1,
      nowMs: 9000,
    });
    expect(rPortal1.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['portal-voyager']);
    save = rPortal1.nextSave;

    // 9. star-hunter-9（8 星不解锁，9 星精确解锁）
    // 当前 orbit-02 已有 3 星，再给 orbit-01 3 星 + orbit-03 2 星 => 合计 8 星
    save = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: 'orbit-01', stars: 3, deaths: 1 }),
      nowMs: 9500,
    }).nextSave;
    const rStars8 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: 'orbit-03', stars: 2, deaths: 1 }),
      nowMs: 9600,
    });
    expect(rStars8.newlyUnlockedAchievements).toEqual([]);
    save = rStars8.nextSave;

    const rStars9 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: 'orbit-04', stars: 1, deaths: 1 }),
      nowMs: 10_000,
    });
    expect(rStars9.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['star-hunter-9']);
    save = rStars9.nextSave;

    // 10. campaign-conqueror（未通关全部目录关卡时不解锁，最后一关通关后精确解锁）
    const remainingForCampaign = BUILTIN_LEVEL_CATALOG.filter(
      (item) => !save.levelRecords[item.id]?.completed,
    );
    expect(remainingForCampaign.length).toBeGreaterThanOrEqual(1);
    for (const item of remainingForCampaign.slice(0, -1)) {
      const stepRes = evaluateGrowthProgress({
        save,
        catalog: BUILTIN_LEVEL_CATALOG,
        settlement: makeSettlement({ levelId: item.id, stars: 1, deaths: 1 }),
        nowMs: 10_500,
      });
      expect(stepRes.newlyUnlockedAchievements).toEqual([]);
      save = stepRes.nextSave;
    }
    expect(save.achievements['campaign-conqueror']).toBeUndefined();
    const finalCampaignItem = remainingForCampaign[remainingForCampaign.length - 1]!;
    const rCampaign = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: finalCampaignItem.id, stars: 1, deaths: 1 }),
      nowMs: 11_000,
    });
    expect(rCampaign.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['campaign-conqueror']);
    save = rCampaign.nextSave;

    // 全部 10 项成就均已达成
    expect(Object.keys(save.achievements)).toHaveLength(ACHIEVEMENT_DEFINITIONS.length);
    for (const def of ACHIEVEMENT_DEFINITIONS) {
      expect(save.achievements[def.id]?.id).toBe(def.id);
    }
  });

  it('严格防重复：重复通关、连击、金币与传送永不二次派发成就且绝不覆盖原始 unlockedAt', () => {
    const initial = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1000);
    const first = evaluateGrowthProgress({
      save: initial,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({
        levelId: 'orbit-01',
        stars: 3,
        deaths: 0,
        collectedCoins: 10,
        totalCoins: 10,
        timeMs: 25_000,
        parSeconds: 45,
        maxCombo: 10,
      }),
      coinsGainedDelta: 35,
      portalUsedDelta: 2,
      nowMs: 10_000,
    });

    expect(first.newlyUnlockedAchievements.length).toBeGreaterThan(0);
    const originalTimestamps = Object.fromEntries(
      Object.entries(first.nextSave.achievements).map(([k, v]) => [k, v.unlockedAt]),
    );
    expect(originalTimestamps['first-clear']).toBe(10_000);
    expect(originalTimestamps['speed-runner']).toBe(10_000);
    expect(originalTimestamps['combo-master-5']).toBe(10_000);
    expect(originalTimestamps['combo-legend-10']).toBe(10_000);
    expect(originalTimestamps['coin-collector']).toBe(10_000);
    expect(originalTimestamps['portal-voyager']).toBe(10_000);

    // 之后再次触发完全相同的结算、连击、金币与传送
    const repeat = evaluateGrowthProgress({
      save: first.nextSave,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({
        levelId: 'orbit-01',
        stars: 3,
        deaths: 0,
        collectedCoins: 10,
        totalCoins: 10,
        timeMs: 20_000,
        parSeconds: 45,
        maxCombo: 15,
      }),
      coinsGainedDelta: 20,
      comboCount: 15,
      portalUsedDelta: 1,
      nowMs: 99_999,
    });

    expect(repeat.newlyUnlockedAchievements).toEqual([]);
    expect(repeat.newlyUnlockedSkinIds).toEqual([]);
    for (const [id, ts] of Object.entries(originalTimestamps)) {
      expect(repeat.nextSave.achievements[id]?.unlockedAt).toBe(ts);
    }
  });

  it('按精确条件解锁全部 6 款皮肤且绝不重复解锁', () => {
    let save: SaveDataV2 = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1000);
    // 默认已解锁 classic-blue 与 nebula-violet
    expect(save.unlockedSkinIds).toEqual(['classic-blue', 'nebula-violet']);

    // 通关 orbit-02（2 星）不会解锁 energy-gold 或 aurora-green
    const s1 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: 'orbit-02', stars: 2, deaths: 1 }),
      nowMs: 2000,
    });
    expect(s1.newlyUnlockedSkinIds).toEqual([]);
    save = s1.nextSave;

    // 通关 orbit-01（3 星，总计 5 星）解锁 energy-gold，但总星 5 < 6 不解锁 aurora-green
    const s2 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: 'orbit-01', stars: 3, deaths: 1 }),
      nowMs: 3000,
    });
    expect(s2.newlyUnlockedSkinIds).toEqual(['energy-gold']);
    save = s2.nextSave;

    // 再获得 1 星（总计 6 星）解锁 aurora-green
    const s3 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: 'orbit-03', stars: 1, deaths: 1 }),
      nowMs: 4000,
    });
    expect(s3.newlyUnlockedSkinIds).toEqual(['aurora-green']);
    save = s3.nextSave;

    // 达成 5 连击解锁 flame-red
    const s4 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      comboCount: 5,
      nowMs: 5000,
    });
    expect(s4.newlyUnlockedSkinIds).toEqual(['flame-red']);
    save = s4.nextSave;

    // 依次通关除最后一关外的所有剩余关卡均不解锁 ice-white
    const remainingForIceWhite = BUILTIN_LEVEL_CATALOG.filter(
      (item) => !save.levelRecords[item.id]?.completed,
    );
    expect(remainingForIceWhite.length).toBeGreaterThanOrEqual(2);
    for (const item of remainingForIceWhite.slice(0, -1)) {
      const stepRes = evaluateGrowthProgress({
        save,
        catalog: BUILTIN_LEVEL_CATALOG,
        settlement: makeSettlement({ levelId: item.id, stars: 1, deaths: 1 }),
        nowMs: 6000,
      });
      expect(stepRes.newlyUnlockedSkinIds).toEqual([]);
      save = stepRes.nextSave;
    }

    // 通关最后一关（全部目录关卡通关）精确解锁 ice-white
    const lastStage = remainingForIceWhite[remainingForIceWhite.length - 1]!;
    const s6 = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: lastStage.id, stars: 1, deaths: 1 }),
      nowMs: 7000,
    });
    expect(s6.newlyUnlockedSkinIds).toEqual(['ice-white']);
    save = s6.nextSave;

    // 全部 6 款皮肤均在解锁集合且无重复项
    expect(save.unlockedSkinIds).toHaveLength(SKIN_UNLOCK_RULES.length);
    expect(new Set(save.unlockedSkinIds).size).toBe(SKIN_UNLOCK_RULES.length);
    for (const rule of SKIN_UNLOCK_RULES) {
      expect(save.unlockedSkinIds).toContain(rule.skinId);
    }

    // 再次评估绝不重复返回皮肤
    const sRepeat = evaluateGrowthProgress({
      save,
      catalog: BUILTIN_LEVEL_CATALOG,
      settlement: makeSettlement({ levelId: 'orbit-01', stars: 3, deaths: 0 }),
      comboCount: 12,
      nowMs: 8000,
    });
    expect(sRepeat.newlyUnlockedSkinIds).toEqual([]);
    expect(sRepeat.nextSave.unlockedSkinIds).toHaveLength(SKIN_UNLOCK_RULES.length);
  });

  it('AchievementSystem 类封装支持注入目录、时钟与查询辅助方法', () => {
    const system = new AchievementSystem({
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: () => 42_000,
    });
    const base = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1000);
    const res = system.evaluate({
      save: base,
      settlement: makeSettlement({ levelId: 'orbit-01', stars: 3, deaths: 0, timeMs: 20_000 }),
    });

    expect(system.isAchievementUnlocked(res.nextSave, 'first-clear')).toBe(true);
    expect(system.isAchievementUnlocked(res.nextSave, 'speed-runner')).toBe(true);
    expect(system.isSkinUnlocked(res.nextSave, 'energy-gold')).toBe(true);
    expect(system.getTotalEarnedStars(res.nextSave)).toBe(3);
    expect(system.getUnlockedAchievementCount(res.nextSave)).toBe(
      res.newlyUnlockedAchievements.length,
    );
    expect(res.nextSave.achievements['first-clear']?.unlockedAt).toBe(42_000);
  });

  it('兼容已有生涯统计与成就状态：zeroDeathClears、combo-master-5 与基础皮肤兜底解锁', () => {
    const base = createDefaultSaveData(BUILTIN_LEVEL_CATALOG, 1000);
    const customSave: SaveDataV2 = {
      ...base,
      unlockedSkinIds: [],
      achievements: {
        'combo-master-5': { id: 'combo-master-5', unlockedAt: 500 },
      },
      stats: {
        ...base.stats,
        zeroDeathClears: 1,
      },
    };

    const res = evaluateGrowthProgress({
      save: customSave,
      catalog: BUILTIN_LEVEL_CATALOG,
      nowMs: 2000,
    });

    expect(res.changed).toBe(true);
    expect(res.newlyUnlockedAchievements.map((a) => a.id)).toEqual(['zero-death-clear']);
    expect(res.nextSave.achievements['combo-master-5']?.unlockedAt).toBe(500);
    expect(res.newlyUnlockedSkinIds).toEqual(['classic-blue', 'nebula-violet', 'flame-red']);
    expect(res.nextSave.unlockedSkinIds).toEqual(['classic-blue', 'nebula-violet', 'flame-red']);
  });
});
