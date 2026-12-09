import { motion } from 'motion/react';
import {
  resolveBallSkinPreset,
  type CheckpointProgressTick,
  type LevelProgressSnapshot,
  type Locale,
  type Phase,
  type QualityPreset,
  type ScoreHudSnapshot,
} from '@/game/contracts';
import {
  getLocalizedLevelName,
  getLocalizedSkinLabel,
  getUiText,
} from '@/app/i18n/translations';
import { formatElapsedTime } from '@/app/utils/formatTime';

export interface GameHudProps {
  canvasMounted: boolean;
  phase: Phase;
  elapsedMs: number;
  levelProgress: LevelProgressSnapshot | null;
  scoreHud: ScoreHudSnapshot;
  scoreGainSeq: number;
  qualityPreset: QualityPreset;
  ballSkinId: string;
  reducedMotion: boolean;
  muted: boolean;
  settingsOpen: boolean;
  locale?: Locale;
  gamepadConnected?: boolean;
  unlockedLevelCount?: number;
  totalLevelCount?: number;
  onOpenLevelSelect?: () => void;
  unlockedAchievementCount?: number;
  totalAchievementCount?: number;
  onOpenGrowth?: () => void;
  endlessDistanceM?: number | null;
  endlessBestDistanceM?: number;
  onReturnToWorkshop?: () => void;
  onCycleQuality: () => void;
  onCycleBallSkin: () => void;
  onToggleMute: () => void;
  onToggleSettings: () => void;
}

/**
 * 极简单行游戏顶栏 HUD：
 * - 顶栏仅保留品牌、赛道进度条、得分（含金币弹跳飘字）、计时、金币/检查点与 4 枚高频快捷按钮
 * - 次要调试筹码与低频开关移至底部轻量化工具栏与设置抽屉，最大化 3D 星际视野
 */
export function GameHud({
  canvasMounted,
  phase,
  elapsedMs,
  levelProgress,
  scoreHud,
  scoreGainSeq,
  qualityPreset,
  ballSkinId,
  reducedMotion,
  muted,
  settingsOpen,
  locale = 'zh-CN',
  gamepadConnected = false,
  unlockedLevelCount,
  totalLevelCount,
  onOpenLevelSelect,
  unlockedAchievementCount,
  totalAchievementCount,
  onOpenGrowth,
  endlessDistanceM = null,
  endlessBestDistanceM = 0,
  onReturnToWorkshop,
  onCycleQuality,
  onCycleBallSkin,
  onToggleMute,
  onToggleSettings,
}: GameHudProps) {
  const t = getUiText(locale);
  const activeSkin = resolveBallSkinPreset(ballSkinId);
  const activeSkinLabel = getLocalizedSkinLabel(activeSkin.id, activeSkin.label, locale);
  const statusToneClass =
    phase === 'playing' || phase === 'ready' || phase === 'completed'
      ? 'sr-status-pill-safe'
      : phase === 'failed'
        ? 'sr-status-pill-danger'
        : 'sr-status-pill-neutral';

  const { combo } = scoreHud;
  const showComboBadge = canvasMounted && combo.count > 0 && phase !== 'completed';
  const progressRatio = Math.max(0, Math.min(1, levelProgress?.progress ?? 0));
  const progressPct = Math.round(progressRatio * 100);
  const levelSubtitle = levelProgress
    ? getLocalizedLevelName(levelProgress.levelId, levelProgress.levelName, locale)
    : t.hud.defaultSubtitle;

  const resolvedCheckpointTicks: CheckpointProgressTick[] = levelProgress?.checkpointTicks
    ? levelProgress.checkpointTicks.map((tick) => ({
        id: tick.id,
        progress: Math.max(0, Math.min(1, tick.progress)),
        reached: tick.reached,
      }))
    : (levelProgress?.checkpointProgresses ?? []).map((cpRatio, idx) => ({
        id: `cp-${idx}`,
        progress: Math.max(0, Math.min(1, cpRatio)),
        reached: Boolean(levelProgress?.activeCheckpointId),
      }));

  return (
    <>
      <header className="sr-topbar sr-topbar-sleek">
        <div className="sr-brand">
          <span className="sr-brand-orb" aria-hidden="true" />
          <div className="sr-brand-text">
            <span className="sr-brand-name">{t.common.starroam}</span>
            <span className="sr-brand-sub" data-testid="hud-level-name">
              {levelSubtitle}
            </span>
          </div>
          <span className={`sr-stage-pill ${statusToneClass}`} data-testid="session-phase-badge">
            {canvasMounted ? t.hud.phaseLabels[phase] : t.hud.phaseLabels.disposed}
          </span>
          {gamepadConnected && (
            <span
              className="sr-meta-chip sr-gamepad-pill"
              data-testid="gamepad-connected-badge"
              title={t.hud.gamepadTitle}
            >
              {t.hud.gamepadBadge}
            </span>
          )}
          {onOpenLevelSelect && (
            <button
              type="button"
              className="sr-toggle-btn sr-btn-compact sr-level-select-pill"
              data-testid="open-level-select-btn"
              title={t.hud.levelSelectTitle}
              onClick={(event) => {
                event.currentTarget.blur();
                onOpenLevelSelect();
              }}
            >
              {t.hud.levelSelectBtn}
              {unlockedLevelCount !== undefined && totalLevelCount !== undefined
                ? ` ${unlockedLevelCount}/${totalLevelCount}`
                : ''}
            </button>
          )}
          {onOpenGrowth && (
            <button
              type="button"
              className="sr-toggle-btn sr-btn-compact sr-growth-pill"
              data-testid="open-growth-btn"
              title={t.hud.growthTitle}
              onClick={(event) => {
                event.currentTarget.blur();
                onOpenGrowth();
              }}
            >
              {t.hud.growthBtn}
              {unlockedAchievementCount !== undefined && totalAchievementCount !== undefined
                ? ` ${unlockedAchievementCount}/${totalAchievementCount}`
                : ''}
            </button>
          )}
        </div>

        <div className="sr-hud-metrics" aria-label={t.hud.metricsAria}>
          {endlessDistanceM !== null && (
            <span
              className="sr-meta-chip sr-endless-distance-pill sr-tabular"
              data-testid="endless-distance-badge"
              title={t.hud.endlessDistanceTitle}
            >
              <span className="sr-endless-distance-icon" aria-hidden="true">
                ∞
              </span>
              <span>
                {t.hud.endlessDistance(
                  endlessDistanceM,
                  Math.max(endlessDistanceM, endlessBestDistanceM),
                )}
              </span>
            </span>
          )}
          {levelProgress && endlessDistanceM === null && (
            <div
              className="sr-course-progress"
              data-testid="course-progress-bar"
              title={t.hud.progressTitle(progressPct)}
              aria-label={t.hud.progressAria(progressPct)}
            >
              <div className="sr-course-rail">
                <div
                  className="sr-course-fill"
                  style={{ transform: `scaleX(${progressRatio})` }}
                />
                {resolvedCheckpointTicks.map((tick) => (
                  <span
                    key={tick.id}
                    className={`sr-course-cp-tick ${tick.reached ? 'sr-course-cp-active' : ''}`}
                    data-testid={`course-cp-tick-${tick.id}`}
                    data-reached={tick.reached ? 'true' : 'false'}
                    style={{ left: `${Math.round(tick.progress * 100)}%` }}
                    aria-hidden="true"
                  />
                ))}
                <span
                  className="sr-course-orb"
                  style={{ left: `${progressPct}%` }}
                  aria-hidden="true"
                />
              </div>
              <span className="sr-course-pct sr-tabular">{progressPct}%</span>
            </div>
          )}

          <div className="sr-score-anchor">
            <span className="sr-metric-score" data-testid="hud-score" title={t.hud.scoreTitle}>
              <span className="sr-metric-label">{t.hud.scoreLabel}</span>
              <strong className="sr-metric-value">{scoreHud.score}</strong>
            </span>
            {scoreGainSeq > 0 && scoreHud.lastGain > 0 && (
              <motion.span
                key={scoreGainSeq}
                className={`sr-score-float ${combo.tier >= 2 ? 'sr-score-float-combo' : ''}`}
                data-testid="score-float-popup"
                initial={reducedMotion ? { opacity: 1, y: 0 } : { opacity: 1, y: 0, scale: 0.94 }}
                animate={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 1.08 }}
                transition={{ duration: reducedMotion ? 0.35 : 0.72, ease: 'easeOut' }}
                aria-hidden="true"
              >
                +{scoreHud.lastGain}
              </motion.span>
            )}
          </div>

          <span className="sr-meta-chip sr-tabular" data-testid="session-timer" title={t.hud.timerTitle}>
            {formatElapsedTime(elapsedMs)}
          </span>

          {levelProgress && (
            <span
              className="sr-meta-chip sr-chip-reward sr-tabular"
              data-testid="coin-counter"
              title={t.hud.coinsTitle}
            >
              ★ {levelProgress.collectedCoins} / {levelProgress.totalCoins}
            </span>
          )}

          {levelProgress?.activeCheckpointId && (
            <span
              className="sr-meta-chip sr-chip-safe"
              data-testid="checkpoint-badge"
              title={t.hud.checkpointTitle}
            >
              {t.hud.checkpointBadge}
            </span>
          )}
        </div>

        <div className="sr-topbar-controls">
          <button
            type="button"
            className="sr-toggle-btn sr-btn-compact"
            data-testid="cycle-skin-btn"
            title={t.hud.cycleSkinTitle(activeSkinLabel)}
            onClick={(event) => {
              event.currentTarget.blur();
              onCycleBallSkin();
            }}
          >
            <span
              className="sr-skin-swatch"
              style={{ backgroundColor: activeSkin.energyHex }}
              aria-hidden="true"
            />
            {activeSkinLabel}
          </button>
          <button
            type="button"
            className="sr-toggle-btn sr-btn-compact"
            data-testid="cycle-quality-btn"
            title={t.hud.cycleQualityTitle}
            onClick={(event) => {
              event.currentTarget.blur();
              onCycleQuality();
            }}
          >
            {t.hud.qualityBtn(t.hud.qualityLabels[qualityPreset])}
          </button>
          <button
            type="button"
            className={`sr-toggle-btn sr-btn-compact ${muted ? 'sr-toggle-btn-active' : ''}`}
            data-testid="toggle-mute-btn"
            aria-pressed={muted}
            onClick={(event) => {
              event.currentTarget.blur();
              onToggleMute();
            }}
          >
            {muted ? t.hud.mutedBtn : t.hud.audioOnBtn}
          </button>
          <button
            type="button"
            className={`sr-toggle-btn sr-btn-compact ${settingsOpen ? 'sr-toggle-btn-active' : ''}`}
            data-testid="open-settings-btn"
            aria-expanded={settingsOpen}
            onClick={(event) => {
              event.currentTarget.blur();
              onToggleSettings();
            }}
          >
            {t.hud.settingsBtn}
          </button>
        </div>
      </header>

      {canvasMounted && onReturnToWorkshop && (
        <div className="sr-workshop-return-wrap">
          <button
            type="button"
            className="sr-workshop-return-pill"
            data-testid="return-to-workshop-btn"
            title={t.hud.returnToWorkshopTitle}
            onClick={(event) => {
              event.currentTarget.blur();
              onReturnToWorkshop();
            }}
          >
            {t.hud.returnToWorkshopBtn}
          </button>
        </div>
      )}

      {showComboBadge && (
        <motion.aside
          key={combo.count}
          className={`sr-combo-badge sr-combo-tier-${combo.tier}`}
          data-testid="combo-badge"
          aria-live="polite"
          initial={reducedMotion ? false : { opacity: 0.75, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
        >
          <div className="sr-combo-top">
            <span className="sr-combo-count" data-testid="combo-count">
              {combo.count}x COMBO
            </span>
            <span className="sr-combo-mult" data-testid="combo-multiplier">
              {combo.multiplier.toFixed(1)}×
            </span>
          </div>
          <div className="sr-combo-sub">
            <span>{t.hud.comboTierLabels[combo.tier]}</span>
            <span className="sr-combo-gain">
              {phase === 'paused' ? t.hud.comboFrozen : `+${scoreHud.lastGain}`}
            </span>
          </div>
          <div className="sr-combo-bar-track" aria-hidden="true">
            <div
              className="sr-combo-bar-fill"
              style={{
                transform: `scaleX(${combo.remainingRatio})`,
              }}
            />
          </div>
        </motion.aside>
      )}
    </>
  );
}
