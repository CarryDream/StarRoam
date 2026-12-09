import type { AbilityHudSnapshot, Locale } from '@/game/contracts';
import { getUiText } from '@/app/i18n/translations';

export interface SpeedOverlayProps {
  visible: boolean;
  abilityHud: AbilityHudSnapshot | null;
  reducedMotion: boolean;
  locale?: Locale;
  touchOffset?: boolean;
}

const SPEED_LINE_THRESHOLD_MPS = 10.2;

interface SpeedStreakSpec {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly stroke: string;
  readonly width: number;
  readonly opacity: number;
}

const RADIAL_SPEED_STREAKS: readonly SpeedStreakSpec[] = Array.from({ length: 28 }, (_, idx) => {
  const angle = (idx / 28) * Math.PI * 2 + (idx % 2 === 0 ? 0.02 : -0.02);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const innerRx = idx % 3 === 0 ? 450 : 495;
  const innerRy = idx % 3 === 0 ? 255 : 282;
  const outerRx = 720;
  const outerRy = 420;
  const isViolet = idx % 3 === 1;
  return {
    x1: Math.round(640 + cos * innerRx),
    y1: Math.round(360 + sin * innerRy),
    x2: Math.round(640 + cos * outerRx),
    y2: Math.round(360 + sin * outerRy),
    stroke: isViolet ? '#9165FF' : '#39DFFF',
    width: idx % 4 === 0 ? 2.6 : 1.6,
    opacity: idx % 2 === 0 ? 0.62 : 0.42,
  };
});

/**
 * 氮气边缘速度线与右下极简能力浮标：
 * - 仅在游玩态（无标题屏/模态弹窗）渲染
 * - 速度线严格遵守 reducedMotion（开启减弱动态时完全不渲染）
 * - 能力浮标展示实时速度、Shift 能量冲刺充能条，以及磁铁 / 护盾道具激活徽章
 */
export function SpeedOverlay({
  visible,
  abilityHud,
  reducedMotion,
  locale = 'zh-CN',
  touchOffset = false,
}: SpeedOverlayProps) {
  if (!visible || !abilityHud) {
    return null;
  }

  const t = getUiText(locale);
  const safeSpeed = Number.isFinite(abilityHud.speedMps) ? Math.max(0, abilityHud.speedMps) : 0;
  const isBoosted = abilityHud.boostActive || safeSpeed >= SPEED_LINE_THRESHOLD_MPS;
  const showSpeedLines = !reducedMotion && isBoosted;

  const speedIntensity = Math.max(
    0.35,
    Math.min(1, abilityHud.boostActive ? 0.88 : (safeSpeed - SPEED_LINE_THRESHOLD_MPS) / 6 + 0.4),
  );
  const dashFillRatio = abilityHud.dashReady
    ? 1
    : Math.max(0, Math.min(1, Number.isFinite(abilityHud.dashCooldownRatio) ? abilityHud.dashCooldownRatio : 0));
  const magnetSec = Math.max(0, abilityHud.magnetRemainingMs / 1000);
  const showMagnet = abilityHud.magnetRemainingMs > 0;
  const showShield = abilityHud.shieldActive;

  return (
    <>
      {showSpeedLines && (
        <div
          className="sr-speed-lines-layer"
          data-testid="speed-lines-overlay"
          data-active="true"
          style={{ opacity: Number(speedIntensity.toFixed(2)) }}
          aria-hidden="true"
        >
          <div className="sr-speed-lines-vignette" />
          <svg
            className="sr-speed-lines-svg"
            viewBox="0 0 1280 720"
            preserveAspectRatio="none"
          >
            {RADIAL_SPEED_STREAKS.map((streak, idx) => (
              <line
                key={idx}
                x1={streak.x1}
                y1={streak.y1}
                x2={streak.x2}
                y2={streak.y2}
                stroke={streak.stroke}
                strokeWidth={streak.width}
                strokeOpacity={streak.opacity}
                strokeLinecap="round"
              />
            ))}
          </svg>
        </div>
      )}

      <aside
        className={`sr-ability-hud ${touchOffset ? 'sr-ability-hud-touch-offset' : ''}`}
        data-testid="arcade-ability-hud"
        aria-label={t.ability.hudAria}
      >
        {(showMagnet || showShield) && (
          <div className="sr-ability-powerups-row">
            {showMagnet && (
              <span
                className="sr-ability-badge sr-ability-magnet sr-tabular"
                data-testid="magnet-active-badge"
              >
                <span aria-hidden="true">🧲</span>
                <span>{t.ability.magnetBadge(magnetSec.toFixed(1))}</span>
              </span>
            )}
            {showShield && (
              <span
                className="sr-ability-badge sr-ability-shield"
                data-testid="shield-active-badge"
              >
                <span aria-hidden="true">🛡</span>
                <span>{t.ability.shieldBadge}</span>
              </span>
            )}
          </div>
        )}

        <div className="sr-ability-main-pill">
          <span
            className={`sr-ability-speed sr-tabular ${isBoosted ? 'sr-ability-speed-boosted' : ''}`}
            data-testid="speed-readout-badge"
            data-boosted={isBoosted ? 'true' : 'false'}
          >
            <strong className="sr-ability-speed-value">{safeSpeed.toFixed(1)}</strong>
            <span className="sr-ability-speed-unit">{t.ability.speedUnit}</span>
          </span>

          <div
            className={`sr-ability-dash ${abilityHud.dashReady ? 'sr-ability-dash-ready' : 'sr-ability-dash-recharging'}`}
            data-testid="dash-ability-badge"
            data-dash-ready={abilityHud.dashReady ? 'true' : 'false'}
          >
            <div className="sr-ability-dash-top">
              <span className="sr-ability-dash-label">
                ⚡ {abilityHud.dashReady ? t.ability.dashReady : t.ability.dashRecharging}
              </span>
              <kbd className="sr-ability-dash-kbd">{t.ability.dashKeyHint}</kbd>
            </div>
            <div className="sr-ability-dash-bar-track" aria-hidden="true">
              <div
                className="sr-ability-dash-bar-fill"
                style={{ transform: `scaleX(${dashFillRatio})` }}
              />
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
