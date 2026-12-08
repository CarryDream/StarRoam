import { motion } from 'motion/react';
import type { AchievementDefinition, Locale } from '@/game/contracts';
import { getLocalizedAchievement, getUiText } from '@/app/i18n/translations';

export interface AchievementToastProps {
  achievement: AchievementDefinition | null;
  reducedMotion: boolean;
  locale?: Locale;
  onDismiss?: () => void;
}

/**
 * 成就解锁轻浮提示条：位于单行顶栏下方居中，外层 pointer-events: none，
 * 绝不遮挡顶栏操作或中心 3D 赛道视野。
 */
export function AchievementToast({
  achievement,
  reducedMotion,
  locale = 'zh-CN',
  onDismiss,
}: AchievementToastProps) {
  if (!achievement) {
    return null;
  }

  const t = getUiText(locale);
  const localized = getLocalizedAchievement(achievement, locale);

  return (
    <div className="sr-achievement-toast-wrap" aria-live="polite">
      <motion.aside
        key={achievement.id}
        className="sr-achievement-toast"
        data-testid="achievement-toast"
        data-achievement-id={achievement.id}
        role="status"
        initial={reducedMotion ? false : { opacity: 0, y: -12, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
      >
        <span className="sr-achievement-toast-icon" aria-hidden="true">
          {achievement.icon}
        </span>
        <div className="sr-achievement-toast-copy">
          <div className="sr-achievement-toast-title">
            <span className="sr-achievement-toast-star" aria-hidden="true">
              ★
            </span>
            <span>
              {t.achievementToast.unlockedPrefix}
              {localized.title}
            </span>
          </div>
          <p className="sr-achievement-toast-desc">{localized.description}</p>
        </div>
        {onDismiss && (
          <button
            type="button"
            className="sr-achievement-toast-close"
            data-testid="dismiss-achievement-toast-btn"
            aria-label={t.achievementToast.closeAria}
            onClick={onDismiss}
          >
            ×
          </button>
        )}
      </motion.aside>
    </div>
  );
}
