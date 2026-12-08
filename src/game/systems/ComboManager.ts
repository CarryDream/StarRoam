import {
  COMBO_TIER_RULES,
  DEFAULT_COMBO_WINDOW_MS,
  MAX_COMBO_MULTIPLIER,
  type ComboSnapshot,
  type ComboTier,
  type ComboTierRule,
} from '@/game/contracts';

export interface ComboRecordResult {
  accepted: boolean;
  changed: boolean;
  count: number;
  multiplier: number;
  tier: ComboTier;
}

export function resolveComboRule(count: number): ComboTierRule {
  let matched = COMBO_TIER_RULES[0]!;
  for (const rule of COMBO_TIER_RULES) {
    if (count >= rule.minCount) {
      matched = rule;
    } else {
      break;
    }
  }
  return {
    ...matched,
    multiplier: Math.min(MAX_COMBO_MULTIPLIER, matched.multiplier),
  };
}

/**
 * 纯算法连击管理器（零引擎/零 React 依赖，完全基于游戏模拟时钟）：
 * - 连续收集窗口初值 2000ms，支持按关卡覆盖
 * - 3/5/10/20/30 触发五档奖励，倍率 1/1.2/1.5/2/3（达到阈值立即应用于当前及后续金币，最高 3）
 * - 暂停冻结窗口（不调用 tick 即可冻结），死亡清零，同金币 ID 严格去重
 */
export class ComboManager {
  private windowMs: number;
  private count = 0;
  private maxCount = 0;
  private remainingMs = 0;
  private lastCollectSimTimeMs: number | null = null;
  private readonly processedCoinIds = new Set<string>();

  public constructor(windowMs: number = DEFAULT_COMBO_WINDOW_MS) {
    this.windowMs = normalizeWindowMs(windowMs);
  }

  public getWindowMs(): number {
    return this.windowMs;
  }

  public reset(windowMs?: number): void {
    if (windowMs !== undefined) {
      this.windowMs = normalizeWindowMs(windowMs);
    }
    this.count = 0;
    this.maxCount = 0;
    this.remainingMs = 0;
    this.lastCollectSimTimeMs = null;
    this.processedCoinIds.clear();
  }

  public recordCoin(coinId: string, simTimeMs: number): ComboRecordResult {
    if (this.processedCoinIds.has(coinId)) {
      const rule = resolveComboRule(this.count);
      return {
        accepted: false,
        changed: false,
        count: this.count,
        multiplier: rule.multiplier,
        tier: rule.tier,
      };
    }

    // 同时支持“显式 tick 推进”与“假时钟直接传 simTimeMs 增量”两种超时判定
    if (
      this.count > 0 &&
      (this.remainingMs <= 0 ||
        (this.lastCollectSimTimeMs !== null && simTimeMs - this.lastCollectSimTimeMs > this.windowMs))
    ) {
      this.count = 0;
      this.remainingMs = 0;
    }

    this.processedCoinIds.add(coinId);
    this.lastCollectSimTimeMs = simTimeMs;
    this.count += 1;
    if (this.count > this.maxCount) {
      this.maxCount = this.count;
    }
    this.remainingMs = this.windowMs;

    const rule = resolveComboRule(this.count);
    return {
      accepted: true,
      changed: true,
      count: this.count,
      multiplier: rule.multiplier,
      tier: rule.tier,
    };
  }

  /**
   * 仅在游戏运行态（未暂停、未切后台）按固定步长推进；
   * 返回 true 表示连击因窗口超时刚刚归零。
   */
  public tick(dtMs: number): boolean {
    if (this.count <= 0 || !Number.isFinite(dtMs) || dtMs <= 0) {
      return false;
    }
    this.remainingMs = Math.max(0, this.remainingMs - dtMs);
    if (this.remainingMs === 0) {
      this.count = 0;
      this.lastCollectSimTimeMs = null;
      return true;
    }
    return false;
  }

  /**
   * 死亡或跌落时连击清零，但保留已处理金币集合（检查点重生后已吃金币不重复计分）。
   * 返回 true 表示此前有连击且刚刚被清零。
   */
  public onPlayerFailed(): boolean {
    if (this.count <= 0) {
      return false;
    }
    this.count = 0;
    this.remainingMs = 0;
    this.lastCollectSimTimeMs = null;
    return true;
  }

  public getSnapshot(): ComboSnapshot {
    const rule = resolveComboRule(this.count);
    const ratio =
      this.count > 0 && this.windowMs > 0
        ? Math.max(0, Math.min(1, this.remainingMs / this.windowMs))
        : 0;
    return {
      count: this.count,
      multiplier: rule.multiplier,
      tier: rule.tier,
      maxCount: this.maxCount,
      windowMs: this.windowMs,
      remainingMs: Math.round(this.remainingMs),
      remainingRatio: Number(ratio.toFixed(3)),
    };
  }
}

function normalizeWindowMs(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return DEFAULT_COMBO_WINDOW_MS;
  }
  return value;
}
