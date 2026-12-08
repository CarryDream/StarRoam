import { motion } from 'motion/react';
import type { FailureSummary } from '@/game/contracts';

export interface FailureOverlayProps {
  summary: FailureSummary;
  reducedMotion: boolean;
  onContinue: () => void;
  onRestart: () => void;
}

export function FailureOverlay({
  summary,
  reducedMotion,
  onContinue,
  onRestart,
}: FailureOverlayProps) {
  const progressPercent = Math.round(summary.progress * 100);
  const reasonLabel = summary.reason === 'hazard' ? '触碰危险机关' : '跌落星际轨道';

  return (
    <motion.section
      className="sr-error-card sr-center-overlay-error"
      data-testid="level-failure-panel"
      role="dialog"
      aria-modal="true"
      aria-label="挑战失败结算"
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
        <span>{reasonLabel} · 无限重试</span>
      </div>

      <h1 className="sr-error-title">能量球脱离轨道</h1>
      <p className="sr-error-message">
        {summary.canContinueFromCheckpoint
          ? '已激活中途检查点：继续挑战将保留已收集金币与当前得分，连击已重置。'
          : '再试一次，你可以的！立即重试可无等待重新出发，或重开清空计数。'}
      </p>

      <dl className="sr-status-grid">
        <div className="sr-status-item">
          <dt>赛道进度</dt>
          <dd className="sr-tabular" data-testid="failure-progress">
            {progressPercent}%
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>当前得分</dt>
          <dd className="sr-value-warn sr-tabular">{summary.score}</dd>
        </div>
        <div className="sr-status-item">
          <dt>已收金币</dt>
          <dd className="sr-tabular">
            ★ {summary.collectedCoins} / {summary.totalCoins}
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>累计死亡</dt>
          <dd className="sr-tabular">{summary.deaths}</dd>
        </div>
      </dl>

      <div className="sr-error-actions sr-complete-actions">
        <button type="button" className="sr-btn sr-btn-primary" onClick={onContinue}>
          {summary.canContinueFromCheckpoint ? '从检查点继续' : '立即重试'}
        </button>
        <button type="button" className="sr-btn sr-btn-secondary" onClick={onRestart}>
          重开本关
        </button>
      </div>
    </motion.section>
  );
}
