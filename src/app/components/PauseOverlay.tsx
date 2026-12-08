import { motion } from 'motion/react';
import type { LevelProgressSnapshot, ScoreHudSnapshot } from '@/game/contracts';
import { formatElapsedTime } from '@/app/utils/formatTime';

export interface PauseOverlayProps {
  elapsedMs: number;
  levelProgress: LevelProgressSnapshot | null;
  scoreHud: ScoreHudSnapshot;
  reducedMotion: boolean;
  onResume: () => void;
  onRestart: () => void;
  onOpenLevelSelect?: () => void;
  onExit: () => void;
}

export function PauseOverlay({
  elapsedMs,
  levelProgress,
  scoreHud,
  reducedMotion,
  onResume,
  onRestart,
  onOpenLevelSelect,
  onExit,
}: PauseOverlayProps) {
  return (
    <motion.section
      className="sr-center-card sr-compact-card sr-pause-card"
      data-testid="pause-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="游戏已暂停"
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.16 }}
    >
      <div className="sr-card-eyebrow sr-eyebrow-cyan">
        <span className="sr-status-dot sr-status-dot-neutral" aria-hidden="true" />
        <span>PAUSED · CLOCK &amp; COMBO FROZEN</span>
      </div>
      <h1 className="sr-card-title">
        暂停中 · {levelProgress?.levelName ?? '星际起点'}
      </h1>
      <p className="sr-card-desc">
        物理模拟、游戏时钟与连击倒计时已冻结。按 Esc / P 或点击下方按钮可继续挑战。
      </p>

      <dl className="sr-status-grid">
        <div className="sr-status-item">
          <dt>当前得分</dt>
          <dd className="sr-tabular">{scoreHud.score}</dd>
        </div>
        <div className="sr-status-item">
          <dt>已用时间</dt>
          <dd className="sr-tabular">{formatElapsedTime(elapsedMs)}</dd>
        </div>
        <div className="sr-status-item">
          <dt>金币收集</dt>
          <dd className="sr-value-warn sr-tabular">
            ★ {levelProgress?.collectedCoins ?? 0} / {levelProgress?.totalCoins ?? 0}
          </dd>
        </div>
        <div className="sr-status-item">
          <dt>当前连击</dt>
          <dd className="sr-tabular">
            {scoreHud.combo.count}x ({scoreHud.combo.multiplier.toFixed(1)}×)
          </dd>
        </div>
      </dl>

      <div className="sr-error-actions sr-complete-actions">
        <button type="button" className="sr-btn sr-btn-primary" onClick={onResume}>
          恢复挑战
        </button>
        <button type="button" className="sr-btn sr-btn-secondary" onClick={onRestart}>
          重新开始
        </button>
        {onOpenLevelSelect && (
          <button
            type="button"
            className="sr-btn sr-btn-secondary"
            data-testid="pause-level-select-btn"
            onClick={onOpenLevelSelect}
          >
            选择关卡
          </button>
        )}
        <button type="button" className="sr-btn sr-btn-secondary" onClick={onExit}>
          退出画布
        </button>
      </div>
    </motion.section>
  );
}
