import { motion } from 'motion/react';
import type { AchievementDefinition } from '@/game/contracts';

export interface AchievementToastProps {
  achievement: AchievementDefinition | null;
  reducedMotion: boolean;
  onDismiss?: () => void;
}

/**
 * 成就解锁轻浮提示条：位于单行顶栏下方居中，外层 pointer-events: none，
 * 绝不遮挡顶栏操作或中心 3D 赛道视野。
 */
export function AchievementToast({
  achievement,
  reducedMotion,
  onDismiss,
}: AchievementToastProps) {
  if (!achievement) {
    return null;
  }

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
            <span>成就解锁 · {achievement.title}</span>
          </div>
          <p className="sr-achievement-toast-desc">{achievement.description}</p>
        </div>
        {onDismiss && (
          <button
            type="button"
            className="sr-achievement-toast-close"
            data-testid="dismiss-achievement-toast-btn"
            aria-label="关闭成就提示"
            onClick={onDismiss}
          >
            ×
          </button>
        )}
      </motion.aside>
    </div>
  );
}
