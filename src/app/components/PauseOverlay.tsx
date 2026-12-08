import { motion } from 'motion/react';
import type { LevelProgressSnapshot, Locale, ScoreHudSnapshot } from '@/game/contracts';
import { getLocalizedLevelName, getUiText } from '@/app/i18n/translations';
import { formatElapsedTime } from '@/app/utils/formatTime';

export interface PauseOverlayProps {
  elapsedMs: number;
  levelProgress: LevelProgressSnapshot | null;
  scoreHud: ScoreHudSnapshot;
  reducedMotion: boolean;
  locale?: Locale;
  onResume: () => void;
  onRestart: () => void;
  onOpenLevelSelect?: () => void;
  onReturnToTitle?: () => void;
  onExit: () => void;
}

export function PauseOverlay({
  elapsedMs,
  levelProgress,
  scoreHud,
  reducedMotion,
  locale = 'zh-CN',
  onResume,
  onRestart,
  onOpenLevelSelect,
  onReturnToTitle,
  onExit,
}: PauseOverlayProps) {
  const t = getUiText(locale);
  const levelName = levelProgress
    ? getLocalizedLevelName(levelProgress.levelId, levelProgress.levelName, locale)
    : getLocalizedLevelName('orbit-01', '星际起点', locale);

  return (
    <motion.section
      className="sr-center-card sr-compact-card sr-pause-card"
      data-testid="pause-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t.pause.ariaLabel}
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.16 }}
    >
      <div className="sr-card-eyebrow sr-eyebrow-cyan">
        <span className="sr-status-dot sr-status-dot-neutral" aria-hidden="true" />
        <span>{t.pause.eyebrow}</span>
      </div>
      <h1 className="sr-card-title">{t.pause.title(levelName)}</h1>
      <p className="sr-card-desc">{t.pause.desc}</p>

      <dl className="sr-status-grid">
        <div className="sr-status-item">
          <dt>{t.pause.statScore}</dt>
          <dd className="sr-tabular">{scoreHud.score}</dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.pause.statElapsed}</dt>
          <dd className="sr-tabular">{formatElapsedTime(elapsedMs)}</dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.pause.statCoins}</dt>
          <dd className="sr-value-warn sr-tabular">
            ★ {levelProgress?.collectedCoins ?? 0} / {levelProgress?.totalCoins ?? 0}
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.pause.statCombo}</dt>
          <dd className="sr-tabular">
            {scoreHud.combo.count}x ({scoreHud.combo.multiplier.toFixed(1)}×)
          </dd>
        </div>
      </dl>

      <div className="sr-error-actions sr-complete-actions">
        <button type="button" className="sr-btn sr-btn-primary" onClick={onResume}>
          {t.pause.resumeBtn}
        </button>
        <button type="button" className="sr-btn sr-btn-secondary" onClick={onRestart}>
          {t.pause.restartBtn}
        </button>
        {onOpenLevelSelect && (
          <button
            type="button"
            className="sr-btn sr-btn-secondary"
            data-testid="pause-level-select-btn"
            onClick={onOpenLevelSelect}
          >
            {t.pause.levelSelectBtn}
          </button>
        )}
        {onReturnToTitle && (
          <button
            type="button"
            className="sr-btn sr-btn-secondary"
            data-testid="pause-title-screen-btn"
            onClick={onReturnToTitle}
          >
            {t.pause.titleScreenBtn}
          </button>
        )}
        <button type="button" className="sr-btn sr-btn-secondary" onClick={onExit}>
          {t.pause.exitBtn}
        </button>
      </div>
    </motion.section>
  );
}
