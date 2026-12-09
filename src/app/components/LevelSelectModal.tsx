import { motion } from 'motion/react';
import type { LevelCatalogItem, LevelRecordSummary, Locale } from '@/game/contracts';
import {
  getLocalizedLevelName,
  getLocalizedLevelSubtitle,
  getLocalizedMechanicTag,
  getUiText,
} from '@/app/i18n/translations';
import { formatElapsedTime } from '@/app/utils/formatTime';
import { getTotalEarnedStars, getUnlockedLevelCount } from '@/store/levelProgression';

export interface LevelSelectModalProps {
  open: boolean;
  catalog: readonly LevelCatalogItem[];
  records: Record<string, LevelRecordSummary>;
  currentLevelId: string | null;
  reducedMotion: boolean;
  locale?: Locale;
  onSelectLevel: (levelId: string) => void;
  onFreePlayLevel?: (levelId: string) => void;
  onOpenEndless?: () => void;
  onOpenWorkshop?: () => void;
  onClose: () => void;
}

export function LevelSelectModal({
  open,
  catalog,
  records,
  currentLevelId,
  reducedMotion,
  locale = 'zh-CN',
  onSelectLevel,
  onFreePlayLevel,
  onOpenEndless,
  onOpenWorkshop,
  onClose,
}: LevelSelectModalProps) {
  if (!open) {
    return null;
  }

  const t = getUiText(locale);
  const unlockedCount = getUnlockedLevelCount(records, catalog);
  const totalStars = getTotalEarnedStars(records, catalog);
  const maxStars = catalog.length * 3;

  const chapters = [
    {
      id: 1,
      accent: 'cyan' as const,
      title: t.levelSelect.chapter1Title,
      subtitle: t.levelSelect.chapter1Subtitle,
      items: catalog.filter((item) => item.order <= 5),
    },
    {
      id: 2,
      accent: 'violet' as const,
      title: t.levelSelect.chapter2Title,
      subtitle: t.levelSelect.chapter2Subtitle,
      items: catalog.filter((item) => item.order >= 6),
    },
  ].filter((chapter) => chapter.items.length > 0);

  return (
    <div
      className="sr-modal-backdrop"
      data-testid="level-select-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <motion.section
        className="sr-level-modal"
        data-testid="level-select-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t.levelSelect.ariaLabel}
        initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
      >
        <header className="sr-level-modal-header">
          <div>
            <div className="sr-card-eyebrow sr-eyebrow-cyan">
              <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
              <span data-testid="level-select-eyebrow">{t.levelSelect.eyebrow(catalog.length)}</span>
            </div>
            <h1 className="sr-card-title sr-level-modal-title">{t.levelSelect.title}</h1>
          </div>
          <div className="sr-level-modal-summary">
            <span className="sr-meta-chip sr-tabular" data-testid="level-unlocked-summary">
              {t.levelSelect.unlockedSummary(unlockedCount, catalog.length)}
            </span>
            <span className="sr-meta-chip sr-chip-reward sr-tabular" data-testid="level-stars-summary">
              ★ {totalStars} / {maxStars}
            </span>
            {onOpenEndless && (
              <button
                type="button"
                className="sr-btn sr-btn-sm sr-header-mode-btn sr-header-endless-btn"
                data-testid="open-endless-from-levels-btn"
                onClick={onOpenEndless}
              >
                {t.levelSelect.endlessBtn}
              </button>
            )}
            {onOpenWorkshop && (
              <button
                type="button"
                className="sr-btn sr-btn-sm sr-header-mode-btn sr-header-workshop-btn"
                data-testid="open-workshop-from-levels-btn"
                onClick={onOpenWorkshop}
              >
                {t.levelSelect.workshopBtn}
              </button>
            )}
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm"
              data-testid="close-level-select-btn"
              onClick={onClose}
            >
              {t.common.back}
            </button>
          </div>
        </header>

        <div className="sr-level-chapters-scroll" data-testid="level-chapters-scroll">
          {chapters.map((chapter) => {
            const chapterUnlocked = getUnlockedLevelCount(records, chapter.items);
            const chapterStars = getTotalEarnedStars(records, chapter.items);
            const chapterMaxStars = chapter.items.length * 3;
            return (
              <section
                key={chapter.id}
                className="sr-level-chapter"
                data-testid={`level-chapter-${chapter.id}`}
                aria-labelledby={`sr-chapter-heading-${chapter.id}`}
              >
                <div className={`sr-level-chapter-header sr-level-chapter-header-${chapter.accent}`}>
                  <div className="sr-level-chapter-copy">
                    <h2
                      id={`sr-chapter-heading-${chapter.id}`}
                      className="sr-level-chapter-title"
                      data-testid={`level-chapter-title-${chapter.id}`}
                    >
                      <span
                        className={`sr-level-chapter-dot sr-level-chapter-dot-${chapter.accent}`}
                        aria-hidden="true"
                      />
                      <span>{chapter.title}</span>
                    </h2>
                    <p className="sr-level-chapter-subtitle">{chapter.subtitle}</p>
                  </div>
                  <div className="sr-level-chapter-stats">
                    {chapter.id === 2 &&
                      onFreePlayLevel &&
                      !records['orbit-06']?.unlocked && (
                        <button
                          type="button"
                          className="sr-btn sr-btn-sm sr-freeplay-ch2-btn"
                          data-testid="freeplay-orbit-06-btn"
                          title={t.levelSelect.freePlayOrbit06Title}
                          onClick={() => onFreePlayLevel('orbit-06')}
                        >
                          {t.levelSelect.freePlayOrbit06Btn}
                        </button>
                      )}
                    <span className="sr-chapter-chip sr-tabular">
                      {t.levelSelect.chapterSummary(chapterUnlocked, chapter.items.length)}
                    </span>
                    <span className="sr-chapter-chip sr-chapter-chip-stars sr-tabular">
                      ★ {chapterStars}/{chapterMaxStars}
                    </span>
                  </div>
                </div>

                <div className="sr-level-grid" role="list">
                  {chapter.items.map((item) => {
                    const record = records[item.id] ?? {
                      unlocked: item.order === 1,
                      completed: false,
                      bestStars: 0,
                      bestScore: 0,
                      bestTimeMs: null,
                    };
                    const isCurrent = item.id === currentLevelId;
                    const isLocked = !record.unlocked;
                    const localizedName = getLocalizedLevelName(item.id, item.name, locale);
                    const localizedSubtitle = getLocalizedLevelSubtitle(item.id, item.subtitle, locale);

                    return (
                      <article
                        key={item.id}
                        role="listitem"
                        data-testid={`level-card-${item.id}`}
                        data-unlocked={isLocked ? 'false' : 'true'}
                        data-completed={record.completed ? 'true' : 'false'}
                        className={`sr-level-card ${isCurrent ? 'sr-level-card-active' : ''} ${isLocked ? 'sr-level-card-locked' : ''}`}
                      >
                        <div className="sr-level-card-top">
                          <span className="sr-level-index sr-tabular">
                            {String(item.order).padStart(2, '0')}
                          </span>
                          <div className="sr-level-heading">
                            <h3 className="sr-level-name">{localizedName}</h3>
                            <p className="sr-level-subtitle">{localizedSubtitle}</p>
                          </div>
                          <div className="sr-level-stars" aria-label={t.levelSelect.starsAria(record.bestStars)}>
                            {[1, 2, 3].map((starIdx) => (
                              <span
                                key={starIdx}
                                className={
                                  starIdx <= record.bestStars
                                    ? 'sr-level-star sr-level-star-earned'
                                    : 'sr-level-star'
                                }
                                aria-hidden="true"
                              >
                                {starIdx <= record.bestStars ? '★' : '☆'}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="sr-level-meta-row">
                          <span>{t.levelSelect.parTime(item.parSeconds)}</span>
                          <span>{t.levelSelect.coinsCount(item.totalCoins)}</span>
                          <span>
                            {t.levelSelect.difficulty} {'●'.repeat(item.difficulty)}
                            {'○'.repeat(Math.max(0, 5 - item.difficulty))}
                          </span>
                          {record.completed && record.bestTimeMs !== null && (
                            <span className="sr-level-best sr-tabular">
                              {t.levelSelect.bestRecord(record.bestScore, formatElapsedTime(record.bestTimeMs))}
                            </span>
                          )}
                        </div>

                        <div className="sr-level-card-footer">
                          <div className="sr-level-tags">
                            {item.mechanics.map((tag) => (
                              <span key={tag} className="sr-level-tag">
                                {getLocalizedMechanicTag(tag, locale)}
                              </span>
                            ))}
                          </div>

                          {isLocked ? (
                            <button
                              type="button"
                              className="sr-btn sr-btn-secondary sr-btn-sm sr-level-lock-btn"
                              data-testid={`select-level-${item.id}`}
                              disabled
                            >
                              <svg
                                viewBox="0 0 24 24"
                                width="13"
                                height="13"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                aria-hidden="true"
                              >
                                <rect x="5" y="11" width="14" height="10" rx="2" />
                                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                              </svg>
                              {t.levelSelect.lockedBtn}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`sr-btn sr-btn-sm ${isCurrent ? 'sr-btn-secondary' : 'sr-btn-primary'}`}
                              data-testid={`select-level-${item.id}`}
                              onClick={() => onSelectLevel(item.id)}
                            >
                              {isCurrent
                                ? t.levelSelect.currentBtn
                                : record.completed
                                  ? t.levelSelect.replayBtn
                                  : t.levelSelect.playBtn}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </motion.section>
    </div>
  );
}
