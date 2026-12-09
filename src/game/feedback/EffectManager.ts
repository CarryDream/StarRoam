import { FEEDBACK_CONFIG } from '@/content/feedback';
import type { EventBusContract, Vec3 } from '@/game/contracts';
import type { AudioManager } from './AudioManager';
import type { HapticsController } from './HapticsController';

export interface EffectManagerOptions {
  events: EventBusContract;
  audio: AudioManager;
  haptics: HapticsController;
  onComboVisual?: (count: number, multiplier: number) => void;
}

const COMBO_TIER_THRESHOLDS: ReadonlyArray<{ count: number; tier: 1 | 2 | 3 | 4 | 5 }> = [
  { count: 30, tier: 5 },
  { count: 20, tier: 4 },
  { count: 10, tier: 3 },
  { count: 5, tier: 2 },
  { count: 3, tier: 1 },
];

const COMPLETE_FANFARE_DELAY_MS = 400;
const COMPLETE_FANFARE_REDUCED_DELAY_MS = 160;

function resolveComboTier(count: number): 0 | 1 | 2 | 3 | 4 | 5 {
  for (const item of COMBO_TIER_THRESHOLDS) {
    if (count >= item.count) {
      return item.tier;
    }
  }
  return 0;
}

/**
 * 多通道视听与震动反馈编排器（P6）：
 * - 纯粹订阅 EventBus 离散事实事件，绝不反向修改物理或关卡状态
 * - 统一驱动音效（含金币连击升调与五档连击和弦）、可关闭轻量镜头震动与可选触屏震动
 */
export class EffectManager {
  private readonly events: EventBusContract;
  private readonly audio: AudioManager;
  private readonly haptics: HapticsController;
  private readonly onComboVisual?: (count: number, multiplier: number) => void;
  private readonly unsubscribers: Array<() => void> = [];

  private screenShakeEnabled = true;
  private reducedMotion = false;
  private currentComboCount = 0;
  private lastComboTier: 0 | 1 | 2 | 3 | 4 | 5 = 0;

  private shakeRemainingSec = 0;
  private shakeDurationSec = 0.001;
  private shakeAmplitude = 0;
  private shakePhaseSec = 0;
  private completeFanfareTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  public constructor(options: EffectManagerOptions) {
    this.events = options.events;
    this.audio = options.audio;
    this.haptics = options.haptics;
    this.onComboVisual = options.onComboVisual;
    this.bindEvents();
  }

  public setScreenShakeEnabled(enabled: boolean): void {
    this.screenShakeEnabled = enabled;
    if (!enabled) {
      this.clearShake();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.clearShake();
    }
  }

  public resetComboState(): void {
    this.currentComboCount = 0;
    this.lastComboTier = 0;
    this.clearShake();
    this.clearCompleteFanfareTimer();
  }

  public stepShake(dtSec: number): Vec3 {
    if (
      this.disposed ||
      !this.screenShakeEnabled ||
      this.reducedMotion ||
      this.shakeRemainingSec <= 0
    ) {
      return [0, 0, 0];
    }

    this.shakeRemainingSec = Math.max(0, this.shakeRemainingSec - Math.max(0, dtSec));
    this.shakePhaseSec += Math.max(0, dtSec);
    if (this.shakeRemainingSec <= 0) {
      return [0, 0, 0];
    }

    const decay = this.shakeRemainingSec / this.shakeDurationSec;
    const amp = this.shakeAmplitude * decay * decay;
    const ox = Math.sin(this.shakePhaseSec * 62) * amp;
    const oy = Math.cos(this.shakePhaseSec * 78) * amp * 0.65;
    return [ox, oy, 0];
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.clearShake();
    this.clearCompleteFanfareTimer();
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
  }

  private bindEvents(): void {
    this.unsubscribers.push(
      this.events.on('combo:changed', ({ count, multiplier }) => {
        this.currentComboCount = count;
        this.onComboVisual?.(count, multiplier);

        const tier = resolveComboTier(count);
        if (tier === 0) {
          this.lastComboTier = 0;
          return;
        }
        if (tier > this.lastComboTier) {
          this.lastComboTier = tier;
          this.audio.playComboTier(tier);
        }
      }),
    );

    this.unsubscribers.push(
      this.events.on('coin:collected', () => {
        this.audio.playCoin(Math.max(1, this.currentComboCount));
        this.haptics.pulse(FEEDBACK_CONFIG.haptics.coinMs);
      }),
    );

    this.unsubscribers.push(
      this.events.on('player:jump', () => {
        this.audio.playSfx('jump');
        this.haptics.pulse(FEEDBACK_CONFIG.haptics.jumpMs);
      }),
    );

    this.unsubscribers.push(
      this.events.on('player:dash', () => {
        this.audio.playSfx('dash');
        this.triggerShake(0.055, 100);
        this.haptics.pulse(16);
      }),
    );

    this.unsubscribers.push(
      this.events.on('powerup:collected', ({ type }) => {
        this.audio.playSfx(type === 'magnet' ? 'pickup-magnet' : 'pickup-shield');
        this.haptics.pulse(18);
      }),
    );

    this.unsubscribers.push(
      this.events.on('shield:absorbed', () => {
        this.audio.playSfx('shield-break');
        this.triggerShake(0.14, 170);
        this.haptics.pulse(28);
      }),
    );

    this.unsubscribers.push(
      this.events.on('player:land', ({ impact }) => {
        const volumeScale = Math.max(0.35, Math.min(1.0, impact / 6.0));
        this.audio.playSfx('land', { volumeScale });
        if (impact >= FEEDBACK_CONFIG.shake.heavyLandImpactThreshold) {
          this.triggerShake(
            FEEDBACK_CONFIG.shake.heavyLandAmplitude,
            FEEDBACK_CONFIG.shake.heavyLandDurationMs,
          );
        }
      }),
    );

    this.unsubscribers.push(
      this.events.on('player:collision', ({ impact }) => {
        const volumeScale = Math.max(0.45, Math.min(1.0, impact / 6.0));
        this.audio.playSfx('collision', { volumeScale });
        this.triggerShake(
          Math.min(0.2, 0.09 + impact * 0.015),
          160,
        );
        this.haptics.pulse(Math.min(35, Math.round(14 + impact * 2.5)));
      }),
    );

    this.unsubscribers.push(
      this.events.on('player:teleported', () => {
        this.audio.playSfx('portal');
        this.haptics.pulse(FEEDBACK_CONFIG.haptics.checkpointMs);
      }),
    );

    this.unsubscribers.push(
      this.events.on('pad:boost', () => {
        this.audio.playSfx('boost');
        this.triggerShake(0.06, 110);
        this.haptics.pulse(18);
      }),
    );

    this.unsubscribers.push(
      this.events.on('pad:jump', () => {
        this.audio.playSfx('jump-pad');
        this.triggerShake(0.055, 100);
        this.haptics.pulse(16);
      }),
    );

    this.unsubscribers.push(
      this.events.on('bumper:hit', () => {
        this.audio.playSfx('bumper');
        this.triggerShake(0.11, 135);
        this.haptics.pulse(22);
      }),
    );

    this.unsubscribers.push(
      this.events.on('platform:collapsing', ({ phase }) => {
        if (phase === 'shaking') {
          this.audio.playSfx('collapse-warn');
          this.haptics.pulse(12);
        }
      }),
    );

    this.unsubscribers.push(
      this.events.on('player:failed', ({ reason }) => {
        this.audio.playSfx(reason === 'hazard' ? 'collision' : 'fail');
        this.triggerShake(
          FEEDBACK_CONFIG.shake.failAmplitude,
          FEEDBACK_CONFIG.shake.failDurationMs,
        );
        this.haptics.pulse(FEEDBACK_CONFIG.haptics.failMs);
      }),
    );

    this.unsubscribers.push(
      this.events.on('player:respawned', () => {
        this.audio.playSfx('respawn');
      }),
    );

    this.unsubscribers.push(
      this.events.on('checkpoint:reached', () => {
        this.audio.playSfx('checkpoint');
        this.triggerShake(
          FEEDBACK_CONFIG.shake.checkpointAmplitude,
          FEEDBACK_CONFIG.shake.checkpointDurationMs,
        );
        this.haptics.pulse(FEEDBACK_CONFIG.haptics.checkpointMs);
      }),
    );

    this.unsubscribers.push(
      this.events.on('record:broken', () => {
        this.audio.playSfx('record');
      }),
    );

    this.unsubscribers.push(
      this.events.on('level:completed', () => {
        this.audio.playSfx('portal');
        this.haptics.pulse(FEEDBACK_CONFIG.haptics.completePattern);
        this.clearCompleteFanfareTimer();
        const delayMs = this.reducedMotion
          ? COMPLETE_FANFARE_REDUCED_DELAY_MS
          : COMPLETE_FANFARE_DELAY_MS;
        this.completeFanfareTimer = setTimeout(() => {
          this.completeFanfareTimer = null;
          if (!this.disposed) {
            this.audio.playSfx('complete');
          }
        }, delayMs);
      }),
    );
  }

  private triggerShake(amplitude: number, durationMs: number): void {
    if (!this.screenShakeEnabled || this.reducedMotion || amplitude <= 0 || durationMs <= 0) {
      return;
    }
    if (amplitude >= this.shakeAmplitude || this.shakeRemainingSec <= 0) {
      this.shakeAmplitude = amplitude;
      this.shakeDurationSec = durationMs / 1000;
      this.shakeRemainingSec = this.shakeDurationSec;
      this.shakePhaseSec = 0;
    }
  }

  private clearShake(): void {
    this.shakeRemainingSec = 0;
    this.shakeAmplitude = 0;
  }

  private clearCompleteFanfareTimer(): void {
    if (this.completeFanfareTimer !== null) {
      clearTimeout(this.completeFanfareTimer);
      this.completeFanfareTimer = null;
    }
  }
}
