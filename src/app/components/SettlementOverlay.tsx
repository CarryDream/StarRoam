import { motion } from 'motion/react';
import type { LevelSettlement, Locale, StarCriterion } from '@/game/contracts';
import { getLocalizedLevelName, getUiText } from '@/app/i18n/translations';
import { formatElapsedTime } from '@/app/utils/formatTime';

export interface SettlementOverlayProps {
  settlement: LevelSettlement;
  reducedMotion: boolean;
  locale?: Locale;
  nextLevel?: { id: string; name: string } | null;
  isFinalCampaignLevel?: boolean;
  onNextLevel?: () => void;
  onOpenLevelSelect?: () => void;
  onRestart: () => void;
}

function getLocalizedStarCopy(
  criterion: StarCriterion,
  settlement: LevelSettlement,
  locale: Locale,
): { label: string; detail: string } {
  if (locale === 'zh-CN') {
    return { label: criterion.label, detail: criterion.detail };
  }
  const t = getUiText(locale);
  if (criterion.id === 'completed') {
    return {
      label: t.settlement.starCompletedLabel,
      detail: t.settlement.starCompletedDetail,
    };
  }
  if (criterion.id === 'collection') {
    const pct = Math.round(settlement.collectionRate * 100);
    return {
      label: t.settlement.starCollectionLabel,
      detail: `${settlement.collectedCoins} / ${settlement.totalCoins} (${pct}%)`,
    };
  }
  return {
    label: t.settlement.starMasteryLabel(settlement.parSeconds),
    detail: t.settlement.starMasteryDetail(
      settlement.deaths,
      (settlement.timeMs / 1000).toFixed(1),
    ),
  };
}

export function SettlementOverlay({
  settlement,
  reducedMotion,
  locale = 'zh-CN',
  nextLevel = null,
  isFinalCampaignLevel = false,
  onNextLevel,
  onOpenLevelSelect,
  onRestart,
}: SettlementOverlayProps) {
  const t = getUiText(locale);
  const localizedLevelName = getLocalizedLevelName(
    settlement.levelId,
    settlement.levelName,
    locale,
  );
  const localizedNextLevelName = nextLevel
    ? getLocalizedLevelName(nextLevel.id, nextLevel.name, locale)
    : null;

  return (
    <motion.section
      className="sr-center-card sr-complete-card sr-settlement-card"
      data-testid="level-complete-panel"
      role="dialog"
      aria-modal="true"
      aria-label={t.settlement.ariaLabel}
      initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' }}
    >
      <div className="sr-settlement-header">
        <div className="sr-card-eyebrow">
          <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
          <span>{t.settlement.eyebrow}</span>
        </div>
        {settlement.isNewRecord && (
          <span className="sr-record-badge" data-testid="new-record-badge">
            {t.settlement.newRecordBadge}
          </span>
        )}
      </div>

      <h1 className="sr-card-title">{t.settlement.title(localizedLevelName)}</h1>

      {isFinalCampaignLevel && (
        <p className="sr-campaign-clear-note" data-testid="campaign-clear-badge">
          {t.settlement.campaignClearNote}
        </p>
      )}

      <div
        className="sr-stars-row"
        data-testid="settlement-stars"
        aria-label={t.settlement.starsAria(settlement.stars)}
      >
        {settlement.starBreakdown.map((criterion, index) => {
          const copy = getLocalizedStarCopy(criterion, settlement, locale);
          return (
            <motion.div
              key={criterion.id}
              className={criterion.earned ? 'sr-star-slot sr-star-earned' : 'sr-star-slot'}
              data-testid={`settlement-star-${criterion.id}`}
              data-earned={criterion.earned ? 'true' : 'false'}
              initial={reducedMotion ? false : { opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { delay: 0.08 * (index + 1), duration: 0.22, ease: 'easeOut' }
              }
            >
              <span className="sr-star-glyph" aria-hidden="true">
                {criterion.earned ? '★' : '☆'}
              </span>
              <span className="sr-star-label">{copy.label}</span>
              <span className="sr-star-detail">{copy.detail}</span>
            </motion.div>
          );
        })}
      </div>

      <dl className="sr-status-grid">
        <div className="sr-status-item">
          <dt>{t.settlement.statScore}</dt>
          <dd className="sr-value-warn sr-tabular" data-testid="settlement-score">
            {settlement.score}
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.settlement.statTime}</dt>
          <dd className="sr-tabular">
            {formatElapsedTime(settlement.timeMs)} / {settlement.parSeconds}s
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.settlement.statMaxCombo}</dt>
          <dd className="sr-tabular">{settlement.maxCombo}x</dd>
        </div>
        <div className="sr-status-item">
          <dt>{t.settlement.statDeaths}</dt>
          <dd className="sr-tabular">{settlement.deaths}</dd>
        </div>
      </dl>

      <div className="sr-error-actions sr-complete-actions">
        {nextLevel && localizedNextLevelName && onNextLevel && (
          <button
            type="button"
            className="sr-btn sr-btn-primary"
            data-testid="next-level-btn"
            onClick={onNextLevel}
          >
            {t.settlement.nextLevelBtn(localizedNextLevelName)}
          </button>
        )}
        <button
          type="button"
          className={nextLevel && onNextLevel ? 'sr-btn sr-btn-secondary' : 'sr-btn sr-btn-primary'}
          onClick={onRestart}
        >
          {t.settlement.playAgainBtn}
        </button>
        {onOpenLevelSelect && (
          <button
            type="button"
            className="sr-btn sr-btn-secondary"
            data-testid="settlement-level-select-btn"
            onClick={onOpenLevelSelect}
          >
            {t.settlement.levelSelectBtn}
          </button>
        )}
      </div>
    </motion.section>
  );
}
