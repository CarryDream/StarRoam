import { FEEDBACK_CONFIG, FEEDBACK_MESSAGES } from '@/content/feedback';
import type {
  EmotionCategory,
  EmotionDiagnostics,
  EmotionMessageEntry,
  EmotionPriority,
  EventBusContract,
  Locale,
  RobotMessage,
  RobotMood,
} from '@/game/contracts';

export interface EmotionManagerOptions {
  events: EventBusContract;
  nowMs?: () => number;
  messages?: readonly EmotionMessageEntry[];
  locale?: Locale;
  voiceEnabled?: boolean;
  onMessageChanged?: (message: RobotMessage | null) => void;
  onVoiceCue?: (mood: RobotMood, message: RobotMessage) => void;
}

const PRIORITY_BY_CATEGORY: Record<EmotionCategory, EmotionPriority> = {
  complete: 4,
  retry: 4,
  record: 3,
  combo: 2,
  welcome: 1,
  progress: 1,
};

const COMBO_TIERS: ReadonlyArray<{ threshold: number; tier: 1 | 2 | 3 | 4 | 5 }> = [
  { threshold: 30, tier: 5 },
  { threshold: 20, tier: 4 },
  { threshold: 10, tier: 3 },
  { threshold: 5, tier: 2 },
  { threshold: 3, tier: 1 },
];

function resolveComboTier(count: number): 0 | 1 | 2 | 3 | 4 | 5 {
  for (const item of COMBO_TIERS) {
    if (count >= item.threshold) {
      return item.tier;
    }
  }
  return 0;
}

/**
 * 情绪反馈与机器人向导调度器（P6）：
 * - 按优先级（通关/失败 4 > 新纪录 3 > 连击 2 > 普通提示 1）调度，语音绝不重叠
 * - 普通提示遵守 8 秒冷却，同分类避免连续重复文案
 * - 失败鼓励仅在连续第 2 / 4 次失误时触发，绝不刷屏；进度夸奖仅在真实突破历史最远进度时触发
 * - 完整支持中英双语切换与独立关闭语音，高连击绝不暂停或阻挡游戏进程
 */
export class EmotionManager {
  private readonly events: EventBusContract;
  private readonly nowMs: () => number;
  private readonly messages: readonly EmotionMessageEntry[];
  private readonly onMessageChanged?: (message: RobotMessage | null) => void;
  private readonly onVoiceCue?: (mood: RobotMood, message: RobotMessage) => void;
  private readonly lastMessageIdByCategory = new Map<string, string>();
  private readonly unsubscribers: Array<() => void> = [];

  private locale: Locale;
  private voiceEnabled: boolean;
  private activeMessage: RobotMessage | null = null;
  private lastNormalAtMs = Number.NEGATIVE_INFINITY;
  private consecutiveFailures = 0;
  private bestProgress = 0;
  private hasPriorAttempt = false;
  private lastComboTier: 0 | 1 | 2 | 3 | 4 | 5 = 0;
  private totalShownCount = 0;
  private pickCursor = 0;
  private disposed = false;

  public constructor(options: EmotionManagerOptions) {
    this.events = options.events;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.messages = options.messages ?? FEEDBACK_MESSAGES;
    this.locale = options.locale ?? 'zh-CN';
    this.voiceEnabled = options.voiceEnabled ?? true;
    this.onMessageChanged = options.onMessageChanged;
    this.onVoiceCue = options.onVoiceCue;

    this.bindEvents();
  }

  public setLocale(locale: Locale): void {
    if (this.locale === locale) {
      return;
    }
    this.locale = locale;
    if (this.activeMessage) {
      const entry = this.messages.find((item) => item.id === this.activeMessage!.id);
      if (entry) {
        this.activeMessage = {
          ...this.activeMessage,
          locale,
          text: entry.text[locale],
        };
        this.onMessageChanged?.(this.activeMessage);
      }
    }
  }

  public setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
  }

  public resetForLevel(resetProgressHistory = false): void {
    this.consecutiveFailures = 0;
    this.lastComboTier = 0;
    if (resetProgressHistory) {
      this.bestProgress = 0;
      this.hasPriorAttempt = false;
    }
    this.clearActiveMessage();
  }

  public tick(): void {
    if (this.disposed || !this.activeMessage) {
      return;
    }
    if (this.nowMs() >= this.activeMessage.expiresAtMs) {
      this.clearActiveMessage();
    }
  }

  public getActiveMessage(): RobotMessage | null {
    this.tick();
    return this.activeMessage ? { ...this.activeMessage } : null;
  }

  public getDiagnostics(): EmotionDiagnostics {
    this.tick();
    return {
      activeMessage: this.activeMessage ? { ...this.activeMessage } : null,
      consecutiveFailures: this.consecutiveFailures,
      bestProgress: Number(this.bestProgress.toFixed(3)),
      totalShownCount: this.totalShownCount,
      voiceEnabled: this.voiceEnabled,
      locale: this.locale,
    };
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
    this.activeMessage = null;
  }

  private bindEvents(): void {
    this.unsubscribers.push(
      this.events.on('session:phase-changed', ({ previous, current }) => {
        if (previous === 'ready' && current === 'playing') {
          this.dispatch('welcome');
        }
      }),
    );

    this.unsubscribers.push(
      this.events.on('combo:changed', ({ count }) => {
        const tier = resolveComboTier(count);
        if (tier === 0) {
          this.lastComboTier = 0;
          return;
        }
        if (tier > this.lastComboTier) {
          this.lastComboTier = tier;
          this.dispatch('combo', { comboTier: tier });
        }
      }),
    );

    this.unsubscribers.push(
      this.events.on('checkpoint:reached', () => {
        // 抵达新检查点视为阶段成功，重置连续失败计数
        this.consecutiveFailures = 0;
      }),
    );

    this.unsubscribers.push(
      this.events.on('player:failed', ({ progress }) => {
        this.consecutiveFailures += 1;
        this.lastComboTier = 0;

        const minDelta = FEEDBACK_CONFIG.emotion.minProgressDelta;
        const improved = this.hasPriorAttempt && progress > this.bestProgress + minDelta;
        if (progress > this.bestProgress) {
          this.bestProgress = progress;
        }
        this.hasPriorAttempt = true;

        const streaks = FEEDBACK_CONFIG.emotion.retryTriggerStreaks;
        if (streaks.includes(this.consecutiveFailures)) {
          const retryStreak: 2 | 4 = this.consecutiveFailures >= 4 ? 4 : 2;
          this.dispatch('retry', { retryStreak });
          return;
        }

        // 仅当本轮真实推进距离高于此前最佳进度时才触发“比上次更远”鼓励
        if (improved) {
          this.dispatch('progress');
        }
      }),
    );

    this.unsubscribers.push(
      this.events.on('record:broken', () => {
        this.dispatch('record');
      }),
    );

    this.unsubscribers.push(
      this.events.on('level:completed', () => {
        this.consecutiveFailures = 0;
        this.lastComboTier = 0;
        this.bestProgress = 1;
        this.hasPriorAttempt = true;

        // 若同一帧刚刚触发“新纪录”，保留高价值的新纪录庆祝文案，避免瞬间被普通通关文案覆盖
        const now = this.nowMs();
        if (
          this.activeMessage &&
          this.activeMessage.category === 'record' &&
          now - this.activeMessage.createdAtMs < 50
        ) {
          return;
        }
        this.dispatch('complete');
      }),
    );
  }

  private dispatch(
    category: EmotionCategory,
    filter: { comboTier?: 1 | 2 | 3 | 4 | 5; retryStreak?: 2 | 4 } = {},
  ): boolean {
    if (this.disposed) {
      return false;
    }

    const now = this.nowMs();
    const priority = PRIORITY_BY_CATEGORY[category];
    const isNormal = priority === 1;

    // 1. 普通提示遵守 8 秒冷却
    if (isNormal && now - this.lastNormalAtMs < FEEDBACK_CONFIG.emotion.normalCooldownMs) {
      return false;
    }

    // 2. 防止语音与弹窗重叠：仅允许更高优先级打断当前未过期提示
    if (this.activeMessage && now < this.activeMessage.expiresAtMs) {
      if (priority <= this.activeMessage.priority) {
        return false;
      }
    }

    const entry = this.selectEntry(category, filter);
    if (!entry) {
      return false;
    }

    const durationMs = FEEDBACK_CONFIG.emotion.messageDurationMs;
    const message: RobotMessage = {
      id: entry.id,
      category,
      priority,
      mood: entry.mood,
      text: entry.text[this.locale],
      locale: this.locale,
      createdAtMs: now,
      expiresAtMs: now + durationMs,
      voiceCue: this.voiceEnabled,
    };

    const repeatKey = this.buildRepeatKey(category, filter);
    this.lastMessageIdByCategory.set(repeatKey, entry.id);
    if (isNormal) {
      this.lastNormalAtMs = now;
    }

    this.activeMessage = message;
    this.totalShownCount += 1;
    this.onMessageChanged?.({ ...message });

    if (this.voiceEnabled) {
      this.onVoiceCue?.(message.mood, message);
    }

    return true;
  }

  private selectEntry(
    category: EmotionCategory,
    filter: { comboTier?: 1 | 2 | 3 | 4 | 5; retryStreak?: 2 | 4 },
  ): EmotionMessageEntry | null {
    let candidates = this.messages.filter((item) => item.category === category);
    if (filter.comboTier !== undefined) {
      const exact = candidates.filter((item) => item.comboTier === filter.comboTier);
      if (exact.length > 0) {
        candidates = exact;
      }
    }
    if (filter.retryStreak !== undefined) {
      const exact = candidates.filter((item) => item.retryStreak === filter.retryStreak);
      if (exact.length > 0) {
        candidates = exact;
      }
    }
    if (candidates.length === 0) {
      return null;
    }

    const repeatKey = this.buildRepeatKey(category, filter);
    const lastId = this.lastMessageIdByCategory.get(repeatKey);
    const pool =
      candidates.length > 1 && lastId
        ? candidates.filter((item) => item.id !== lastId)
        : candidates;

    const chosen = pool[this.pickCursor % pool.length] ?? pool[0]!;
    this.pickCursor += 1;
    return chosen;
  }

  private buildRepeatKey(
    category: EmotionCategory,
    filter: { comboTier?: 1 | 2 | 3 | 4 | 5; retryStreak?: 2 | 4 },
  ): string {
    if (filter.comboTier !== undefined) {
      return `${category}:t${filter.comboTier}`;
    }
    if (filter.retryStreak !== undefined) {
      return `${category}:s${filter.retryStreak}`;
    }
    return category;
  }

  private clearActiveMessage(): void {
    if (!this.activeMessage) {
      return;
    }
    this.activeMessage = null;
    this.onMessageChanged?.(null);
  }
}
