import { useState } from 'react';
import { motion } from 'motion/react';
import { MUSIC_THEME_IDS, type Locale, type MusicThemeId } from '@/game/contracts';
import { getUiText } from '@/app/i18n/translations';

export interface EndlessModalProps {
  open: boolean;
  locale?: Locale;
  reducedMotion: boolean;
  dailySeed: string;
  bestDistanceM: number;
  bestScore: number;
  dailyBestDistanceM: number;
  dailyBestScore: number;
  totalRuns?: number;
  onStartDaily: () => void;
  onStartFree: (options: { theme: MusicThemeId; seed: string }) => void;
  onClose: () => void;
}

function generateRandomSeedPhrase(): string {
  const prefixes = ['NOVA', 'PULSAR', 'QUASAR', 'COMET', 'ORION', 'VEGA', 'LYRA', 'DRACO'];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)] ?? 'NOVA';
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${suffix}`;
}

export function EndlessModal({
  open,
  locale = 'zh-CN',
  reducedMotion,
  dailySeed,
  bestDistanceM,
  bestScore,
  dailyBestDistanceM,
  dailyBestScore,
  totalRuns = 0,
  onStartDaily,
  onStartFree,
  onClose,
}: EndlessModalProps) {
  const [selectedTheme, setSelectedTheme] = useState<MusicThemeId>('hyperway');
  const [customSeed, setCustomSeed] = useState('');

  if (!open) {
    return null;
  }

  const t = getUiText(locale);

  const handleLaunchFree = () => {
    const trimmed = customSeed.trim();
    const resolvedSeed = trimmed.length > 0 ? trimmed : generateRandomSeedPhrase();
    onStartFree({ theme: selectedTheme, seed: resolvedSeed });
  };

  return (
    <div
      className="sr-modal-backdrop"
      data-testid="endless-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <motion.section
        className="sr-endless-modal"
        data-testid="endless-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t.endless.ariaLabel}
        initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
      >
        <header className="sr-level-modal-header">
          <div>
            <div className="sr-card-eyebrow sr-eyebrow-cyan">
              <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
              <span>{t.endless.eyebrow}</span>
            </div>
            <h1 className="sr-card-title sr-level-modal-title">{t.endless.title}</h1>
          </div>
          <div className="sr-level-modal-summary">
            <span className="sr-meta-chip sr-tabular" data-testid="endless-total-runs">
              {t.endless.totalRunsLabel}: {totalRuns}
            </span>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm"
              data-testid="close-endless-modal-btn"
              onClick={onClose}
            >
              {t.common.back}
            </button>
          </div>
        </header>

        <p className="sr-endless-subtitle">{t.endless.subtitle}</p>

        <div className="sr-endless-grid">
          <article
            className="sr-endless-card sr-endless-card-daily"
            data-testid="endless-daily-card"
          >
            <div>
              <div className="sr-endless-card-head">
                <span className="sr-endless-mode-tag sr-endless-mode-tag-daily">
                  {t.endless.dailyBadge}
                </span>
                <span
                  className="sr-endless-date-chip sr-tabular"
                  data-testid="endless-daily-seed"
                  title={t.endless.dailySeedLabel}
                >
                  {dailySeed}
                </span>
              </div>
              <h2 className="sr-endless-card-title">{t.endless.dailyTitle}</h2>
              <p className="sr-endless-card-desc">{t.endless.dailyDesc}</p>
            </div>

            <dl className="sr-endless-stats-row">
              <div className="sr-endless-stat-box">
                <dt>{t.endless.dailyBestDistance}</dt>
                <dd className="sr-tabular sr-value-safe" data-testid="endless-daily-best-distance">
                  {dailyBestDistanceM}m
                </dd>
              </div>
              <div className="sr-endless-stat-box">
                <dt>{t.endless.dailyBestScore}</dt>
                <dd className="sr-tabular sr-value-warn" data-testid="endless-daily-best-score">
                  {dailyBestScore}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              className="sr-btn sr-endless-cta sr-endless-cta-daily"
              data-testid="start-daily-endless-btn"
              onClick={onStartDaily}
            >
              {t.endless.startDailyBtn}
            </button>
          </article>

          <article className="sr-endless-card sr-endless-card-free" data-testid="endless-free-card">
            <div>
              <div className="sr-endless-card-head">
                <span className="sr-endless-mode-tag sr-endless-mode-tag-free">
                  {t.endless.freeBadge}
                </span>
              </div>
              <h2 className="sr-endless-card-title">{t.endless.freeTitle}</h2>
              <p className="sr-endless-card-desc">{t.endless.freeDesc}</p>
            </div>

            <div>
              <span className="sr-endless-field-label">{t.endless.themeLabel}</span>
              <div
                className="sr-endless-theme-pills"
                role="group"
                aria-label={t.endless.themeLabel}
              >
                {MUSIC_THEME_IDS.map((themeId) => {
                  const active = selectedTheme === themeId;
                  return (
                    <button
                      key={themeId}
                      type="button"
                      className={`sr-endless-theme-pill ${active ? 'sr-endless-theme-pill-active' : ''}`}
                      data-testid={`endless-theme-${themeId}`}
                      aria-pressed={active}
                      onClick={() => setSelectedTheme(themeId)}
                    >
                      {t.endless.themes[themeId]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="sr-endless-field-label" htmlFor="sr-endless-seed-input">
                {t.endless.seedLabel}
              </label>
              <div className="sr-endless-seed-row">
                <input
                  id="sr-endless-seed-input"
                  type="text"
                  className="sr-input"
                  data-testid="endless-seed-input"
                  value={customSeed}
                  maxLength={40}
                  placeholder={t.endless.seedPlaceholder}
                  onChange={(event) => setCustomSeed(event.target.value)}
                />
                <button
                  type="button"
                  className="sr-workshop-tool-btn"
                  data-testid="endless-random-seed-btn"
                  onClick={() => setCustomSeed(generateRandomSeedPhrase())}
                >
                  {t.endless.randomSeedBtn}
                </button>
              </div>
            </div>

            <dl className="sr-endless-stats-row">
              <div className="sr-endless-stat-box">
                <dt>{t.endless.allTimeBestDistance}</dt>
                <dd className="sr-tabular sr-value-safe" data-testid="endless-best-distance">
                  {bestDistanceM}m
                </dd>
              </div>
              <div className="sr-endless-stat-box">
                <dt>{t.endless.allTimeBestScore}</dt>
                <dd className="sr-tabular sr-value-warn" data-testid="endless-best-score">
                  {bestScore}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              className="sr-btn sr-btn-primary sr-endless-cta"
              data-testid="start-free-endless-btn"
              onClick={handleLaunchFree}
            >
              {t.endless.startFreeBtn}
            </button>
          </article>
        </div>

        <footer className="sr-endless-footer">
          <span>{t.endless.footerNote}</span>
        </footer>
      </motion.section>
    </div>
  );
}
