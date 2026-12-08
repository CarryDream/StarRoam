import { motion } from 'motion/react';
import type { LevelSettlement } from '@/game/contracts';
import { formatElapsedTime } from '@/app/utils/formatTime';

export interface SettlementOverlayProps {
  settlement: LevelSettlement;
  reducedMotion: boolean;
  nextLevel?: { id: string; name: string } | null;
  isFinalCampaignLevel?: boolean;
  onNextLevel?: () => void;
  onOpenLevelSelect?: () => void;
  onRestart: () => void;
}

export function SettlementOverlay({
  settlement,
  reducedMotion,
  nextLevel = null,
  isFinalCampaignLevel = false,
  onNextLevel,
  onOpenLevelSelect,
  onRestart,
}: SettlementOverlayProps) {
  return (
    <motion.section
      className="sr-center-card sr-complete-card sr-settlement-card"
      data-testid="level-complete-panel"
      role="dialog"
      aria-modal="true"
      aria-label="关卡通关结算"
      initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' }}
    >
      <div className="sr-settlement-header">
        <div className="sr-card-eyebrow">
          <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
          <span>PORTAL REACHED · LEVEL COMPLETE</span>
        </div>
        {settlement.isNewRecord && (
          <span className="sr-record-badge" data-testid="new-record-badge">
            ★ 新纪录！
          </span>
        )}
      </div>

      <h1 className="sr-card-title">关卡通关 · {settlement.levelName}</h1>

      {isFinalCampaignLevel && (
        <p className="sr-campaign-clear-note" data-testid="campaign-clear-badge">
          ★ 恭喜完成星际启航全部 5 关挑战！可随时重玩刷新三星与纪录。
        </p>
      )}

      <div
        className="sr-stars-row"
        data-testid="settlement-stars"
        aria-label={`获得 ${settlement.stars} 颗星（满分 3 星）`}
      >
        {settlement.starBreakdown.map((criterion, index) => (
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
            <span className="sr-star-label">{criterion.label}</span>
            <span className="sr-star-detail">{criterion.detail}</span>
          </motion.div>
        ))}
      </div>

      <dl className="sr-status-grid">
        <div className="sr-status-item">
          <dt>最终得分</dt>
          <dd className="sr-value-warn sr-tabular" data-testid="settlement-score">
            {settlement.score}
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>通关用时</dt>
          <dd className="sr-tabular">
            {formatElapsedTime(settlement.timeMs)} / {settlement.parSeconds}s
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>最高连击</dt>
          <dd className="sr-tabular">{settlement.maxCombo}x</dd>
        </div>
        <div className="sr-status-item">
          <dt>死亡次数</dt>
          <dd className="sr-tabular">{settlement.deaths}</dd>
        </div>
      </dl>

      <div className="sr-error-actions sr-complete-actions">
        {nextLevel && onNextLevel && (
          <button
            type="button"
            className="sr-btn sr-btn-primary"
            data-testid="next-level-btn"
            onClick={onNextLevel}
          >
            下一关：{nextLevel.name}
          </button>
        )}
        <button
          type="button"
          className={nextLevel && onNextLevel ? 'sr-btn sr-btn-secondary' : 'sr-btn sr-btn-primary'}
          onClick={onRestart}
        >
          再玩一次
        </button>
        {onOpenLevelSelect && (
          <button
            type="button"
            className="sr-btn sr-btn-secondary"
            data-testid="settlement-level-select-btn"
            onClick={onOpenLevelSelect}
          >
            选择关卡
          </button>
        )}
      </div>
    </motion.section>
  );
}
