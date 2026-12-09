import { motion } from 'motion/react';
import type { Locale } from '@/game/contracts';
import { getUiText } from '@/app/i18n/translations';

export interface TitleOverlayProps {
  open: boolean;
  locale?: Locale;
  reducedMotion: boolean;
  unlockedLevelCount: number;
  totalLevelCount: number;
  totalEarnedStars: number;
  maxStars: number;
  unlockedAchievementCount: number;
  totalAchievementCount: number;
  hasStartedProgress?: boolean;
  isLoading?: boolean;
  onLaunch: () => void;
  onOpenLevelSelect: () => void;
  onOpenGrowth: () => void;
  onOpenSettings: () => void;
  onToggleLocale: () => void;
  onOpenShowcase?: () => void;
  onFreePlayChapter2?: () => void;
  onOpenEndless?: () => void;
  onOpenWorkshop?: () => void;
}

/**
 * 沉浸式 3D 实时轨道环绕主启动界面：
 * - 透明玻璃拟态 Sci-Fi 覆盖层浮于 3D 实时环绕赛道画布上方
 * - 主 CTA 按钮点击时同步解锁 Web Audio、关闭环绕镜头并启动物理对局
 */
export function TitleOverlay({
  open,
  locale = 'zh-CN',
  reducedMotion,
  unlockedLevelCount,
  totalLevelCount,
  totalEarnedStars,
  maxStars,
  unlockedAchievementCount,
  totalAchievementCount,
  hasStartedProgress = false,
  isLoading = false,
  onLaunch,
  onOpenLevelSelect,
  onOpenGrowth,
  onOpenSettings,
  onToggleLocale,
  onOpenShowcase,
  onFreePlayChapter2,
  onOpenEndless,
  onOpenWorkshop,
}: TitleOverlayProps) {
  if (!open) {
    return null;
  }

  const t = getUiText(locale);
  const ctaLabel = hasStartedProgress ? t.title.launchContinue : t.title.launchFresh;

  return (
    <div className="sr-title-overlay" data-testid="title-overlay" role="region" aria-label={t.title.ariaLabel}>
      <motion.section
        className="sr-title-card"
        initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.28, ease: 'easeOut' }}
      >
        <div className="sr-title-top-row">
          <div className="sr-card-eyebrow sr-eyebrow-cyan">
            <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
            <span>{t.title.eyebrow}</span>
          </div>
          <button
            type="button"
            className="sr-title-locale-btn"
            data-testid="title-locale-btn"
            aria-label={t.title.localeToggleAria}
            onClick={onToggleLocale}
          >
            <span className={locale === 'zh-CN' ? 'sr-locale-active' : 'sr-locale-inactive'}>
              中文
            </span>
            <span className="sr-locale-sep" aria-hidden="true">
              /
            </span>
            <span className={locale === 'en-US' ? 'sr-locale-active' : 'sr-locale-inactive'}>
              EN
            </span>
          </button>
        </div>

        <div className="sr-title-hero">
          <span className="sr-title-emblem" aria-hidden="true">
            <span className="sr-title-emblem-ring" />
            <span className="sr-title-emblem-core" />
          </span>
          <div className="sr-title-brand-copy">
            <h1 className="sr-title-logo">{t.common.starroam}</h1>
            <p className="sr-title-subtitle">{t.title.subtitle}</p>
          </div>
        </div>

        <p className="sr-title-tagline">{t.title.tagline}</p>

        <div className="sr-title-progress-strip" data-testid="title-progress-strip">
          <span className="sr-meta-chip sr-tabular" data-testid="title-stages-badge">
            {t.title.stagesBadge(unlockedLevelCount, totalLevelCount)}
          </span>
          <span className="sr-meta-chip sr-chip-reward sr-tabular" data-testid="title-stars-badge">
            {t.title.starsBadge(totalEarnedStars, maxStars)}
          </span>
          <span className="sr-meta-chip sr-tabular" data-testid="title-achievements-badge">
            {t.title.achievementsBadge(unlockedAchievementCount, totalAchievementCount)}
          </span>
        </div>

        <div className="sr-title-cta-wrap">
          <button
            type="button"
            className="sr-btn sr-btn-primary sr-title-launch-btn"
            data-testid="title-launch-btn"
            disabled={isLoading}
            onClick={onLaunch}
          >
            <span className="sr-title-launch-icon" aria-hidden="true">
              ▶
            </span>
            <span>{ctaLabel}</span>
          </button>
        </div>

        <div className="sr-title-secondary-row">
          {onOpenEndless && (
            <button
              type="button"
              className="sr-toggle-btn sr-title-pill-btn sr-title-endless-btn"
              data-testid="title-endless-btn"
              title={t.title.endlessTitle}
              disabled={isLoading}
              onClick={onOpenEndless}
            >
              {t.title.endlessBtn}
            </button>
          )}
          {onOpenWorkshop && (
            <button
              type="button"
              className="sr-toggle-btn sr-title-pill-btn sr-title-workshop-btn"
              data-testid="title-workshop-btn"
              title={t.title.workshopTitle}
              disabled={isLoading}
              onClick={onOpenWorkshop}
            >
              {t.title.workshopBtn}
            </button>
          )}
          {onFreePlayChapter2 && (
            <button
              type="button"
              className="sr-toggle-btn sr-title-pill-btn sr-title-freeplay-btn"
              data-testid="title-try-ch2-btn"
              title={t.title.tryChapter2Title}
              disabled={isLoading}
              onClick={onFreePlayChapter2}
            >
              {t.title.tryChapter2Btn}
            </button>
          )}
          <button
            type="button"
            className="sr-toggle-btn sr-title-pill-btn"
            data-testid="title-level-select-btn"
            onClick={onOpenLevelSelect}
          >
            {t.title.levelSelectBtn}
          </button>
          <button
            type="button"
            className="sr-toggle-btn sr-title-pill-btn"
            data-testid="title-growth-btn"
            onClick={onOpenGrowth}
          >
            {t.title.growthBtn}
          </button>
          <button
            type="button"
            className="sr-toggle-btn sr-title-pill-btn"
            data-testid="title-settings-btn"
            onClick={onOpenSettings}
          >
            {t.title.settingsBtn}
          </button>
          {onOpenShowcase && (
            <button
              type="button"
              className="sr-toggle-btn sr-title-pill-btn"
              data-testid="title-showcase-btn"
              onClick={onOpenShowcase}
            >
              {t.title.showcaseBtn}
            </button>
          )}
        </div>

        <p className="sr-title-controls-note">{t.title.controlsFooter}</p>
      </motion.section>
    </div>
  );
}
