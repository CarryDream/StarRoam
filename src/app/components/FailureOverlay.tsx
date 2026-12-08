import { motion } from 'motion/react';
import type { FailureSummary, Locale } from '@/game/contracts';
import { getUiText } from '@/app/i18n/translations';

export interface FailureOverlayProps {
  summary: FailureSummary;
  reducedMotion: boolean;
  locale?: Locale;
  onContinue: () => void;
  onRestart: () => void;
}

export function FailureOverlay({
  summary,
  reducedMotion,
  locale = 'zh-CN',
  onContinue,
  onRestart,
}: FailureOverlayProps) {
  const t = getUiText(locale);
  const progressPercent = Math.round(summary.progress * 100);
  const reasonLabel = t.failure.reasons[summary.reason];

  return (
    <motion.section
      className="sr-error-card sr-center-overlay-error"
      data-testid="level-failure-panel"
      role="dialog"
      aria-modal="true"
      aria-label={t.failure.ariaLabel}
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
    >
      <div className="sr-error-badge">
        <svg
          className="sr-icon-danger"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <span>
          {reasonLabel}
          {t.failure.infiniteRetrySuffix}
        </span>
      </div>

      <h1 className="sr-error-title">{t.failure.title}</h1>
      <p className="sr-error-message">
        {summary.canContinueFromCheckpoint ? t.failure.descWithCheckpoint : t.failure.descFresh}
      </p>

      <dl className="sr-status-grid">
        <div className="sr-status-item">
          <dt>{t.failure.statProgress}</dt>
          <dd className="sr-tabular" data-testid="failure-progress">
            {progressPercent}%
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.failure.statScore}</dt>
          <dd className="sr-value-warn sr-tabular">{summary.score}</dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.failure.statCoins}</dt>
          <dd className="sr-tabular">
            ★ {summary.collectedCoins} / {summary.totalCoins}
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.failure.statDeaths}</dt>
          <dd className="sr-tabular">{summary.deaths}</dd>
        </div>
      </dl>

      <div className="sr-error-actions sr-complete-actions">
        <button type="button" className="sr-btn sr-btn-primary" onClick={onContinue}>
          {summary.canContinueFromCheckpoint
            ? t.failure.continueCheckpointBtn
            : t.failure.retryNowBtn}
        </button>
        <button type="button" className="sr-btn sr-btn-secondary" onClick={onRestart}>
          {t.failure.restartLevelBtn}
        </button>
      </div>
    </motion.section>
  );
}
