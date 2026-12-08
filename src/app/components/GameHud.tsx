import { motion } from 'motion/react';
import {
  resolveBallSkinPreset,
  type CheckpointProgressTick,
  type ComboTier,
  type LevelProgressSnapshot,
  type Phase,
  type QualityPreset,
  type ScoreHudSnapshot,
} from '@/game/contracts';
import { formatElapsedTime } from '@/app/utils/formatTime';

export interface GameHudProps {
  canvasMounted: boolean;
  phase: Phase;
  elapsedMs: number;
  levelProgress: LevelProgressSnapshot | null;
  scoreHud: ScoreHudSnapshot;
  scoreGainSeq: number;
  qualityPreset: QualityPreset;
  ballSkinId: string;
  reducedMotion: boolean;
  muted: boolean;
  settingsOpen: boolean;
  unlockedLevelCount?: number;
  totalLevelCount?: number;
  onOpenLevelSelect?: () => void;
  unlockedAchievementCount?: number;
  totalAchievementCount?: number;
  onOpenGrowth?: () => void;
  onCycleQuality: () => void;
  onCycleBallSkin: () => void;
  onToggleMute: () => void;
  onToggleSettings: () => void;
}

const PHASE_LABELS: Record<Phase, string> = {
  loading: '装载中…',
  ready: '已就绪',
  playing: '挑战中',
  paused: '已暂停',
  failed: '挑战中断',
  completed: '已通关',
  disposed: '已退出',
};

const QUALITY_LABELS: Record<QualityPreset, string> = {
  low: '低',
  medium: '中',
  high: '高',
};

const COMBO_TIER_LABELS: Record<ComboTier, string> = {
  0: '连击蓄势',
  1: 'Nice!',
  2: '太棒了!',
  3: '势不可挡!',
  4: '超神连击!',
  5: '传奇时刻!',
};

/**
 * 极简单行游戏顶栏 HUD：
 * - 顶栏仅保留品牌、赛道进度条、得分（含金币弹跳飘字）、计时、金币/检查点与 4 枚高频快捷按钮
 * - 次要调试筹码与低频开关移至底部轻量化工具栏与设置抽屉，最大化 3D 星际视野
 */
export function GameHud({
  canvasMounted,
  phase,
  elapsedMs,
  levelProgress,
  scoreHud,
  scoreGainSeq,
  qualityPreset,
  ballSkinId,
  reducedMotion,
  muted,
  settingsOpen,
  unlockedLevelCount,
  totalLevelCount,
  onOpenLevelSelect,
  unlockedAchievementCount,
  totalAchievementCount,
  onOpenGrowth,
  onCycleQuality,
  onCycleBallSkin,
  onToggleMute,
  onToggleSettings,
}: GameHudProps) {
  const activeSkin = resolveBallSkinPreset(ballSkinId);
  const statusToneClass =
    phase === 'playing' || phase === 'ready' || phase === 'completed'
      ? 'sr-status-pill-safe'
      : phase === 'failed'
        ? 'sr-status-pill-danger'
        : 'sr-status-pill-neutral';

  const { combo } = scoreHud;
  const showComboBadge = canvasMounted && combo.count > 0 && phase !== 'completed';
  const progressRatio = Math.max(0, Math.min(1, levelProgress?.progress ?? 0));
  const resolvedCheckpointTicks: CheckpointProgressTick[] = levelProgress?.checkpointTicks
    ? levelProgress.checkpointTicks.map((tick) => ({
        id: tick.id,
        progress: Math.max(0, Math.min(1, tick.progress)),
        reached: tick.reached,
      }))
    : (levelProgress?.checkpointProgresses ?? []).map((cpRatio, idx) => ({
        id: `cp-${idx}`,
        progress: Math.max(0, Math.min(1, cpRatio)),
        reached: Boolean(levelProgress?.activeCheckpointId),
      }));

  return (
    <>
      <header className="sr-topbar sr-topbar-sleek">
        <div className="sr-brand">
          <span className="sr-brand-orb" aria-hidden="true" />
          <div className="sr-brand-text">
            <span className="sr-brand-name">STARROAM</span>
            <span className="sr-brand-sub">
              {levelProgress ? levelProgress.levelName : '星际启航'}
            </span>
          </div>
          <span className={`sr-stage-pill ${statusToneClass}`} data-testid="session-phase-badge">
            {canvasMounted ? PHASE_LABELS[phase] : PHASE_LABELS.disposed}
          </span>
          {onOpenLevelSelect && (
            <button
              type="button"
              className="sr-toggle-btn sr-btn-compact sr-level-select-pill"
              data-testid="open-level-select-btn"
              title="打开 5 关星际航图与进度解锁"
              onClick={(event) => {
                event.currentTarget.blur();
                onOpenLevelSelect();
              }}
            >
              选关
              {unlockedLevelCount !== undefined && totalLevelCount !== undefined
                ? ` ${unlockedLevelCount}/${totalLevelCount}`
                : ''}
            </button>
          )}
          {onOpenGrowth && (
            <button
              type="button"
              className="sr-toggle-btn sr-btn-compact sr-growth-pill"
              data-testid="open-growth-btn"
              title="打开成长档案：查看 10 项成就与 6 款能量球皮肤"
              onClick={(event) => {
                event.currentTarget.blur();
                onOpenGrowth();
              }}
            >
              成就
              {unlockedAchievementCount !== undefined && totalAchievementCount !== undefined
                ? ` ${unlockedAchievementCount}/${totalAchievementCount}`
                : ''}
            </button>
          )}
        </div>

        <div className="sr-hud-metrics" aria-label="实时战况">
          {levelProgress && (
            <div
              className="sr-course-progress"
              data-testid="course-progress-bar"
              title={`当前赛道进度 ${Math.round(progressRatio * 100)}%`}
              aria-label={`赛道进度 ${Math.round(progressRatio * 100)}%`}
            >
              <div className="sr-course-rail">
                <div
                  className="sr-course-fill"
                  style={{ transform: `scaleX(${progressRatio})` }}
                />
                {resolvedCheckpointTicks.map((tick) => (
                  <span
                    key={tick.id}
                    className={`sr-course-cp-tick ${tick.reached ? 'sr-course-cp-active' : ''}`}
                    data-testid={`course-cp-tick-${tick.id}`}
                    data-reached={tick.reached ? 'true' : 'false'}
                    style={{ left: `${Math.round(tick.progress * 100)}%` }}
                    aria-hidden="true"
                  />
                ))}
                <span
                  className="sr-course-orb"
                  style={{ left: `${Math.round(progressRatio * 100)}%` }}
                  aria-hidden="true"
                />
              </div>
              <span className="sr-course-pct sr-tabular">{Math.round(progressRatio * 100)}%</span>
            </div>
          )}

          <div className="sr-score-anchor">
            <span className="sr-metric-score" data-testid="hud-score" title="当前总得分">
              <span className="sr-metric-label">SCORE</span>
              <strong className="sr-metric-value">{scoreHud.score}</strong>
            </span>
            {scoreGainSeq > 0 && scoreHud.lastGain > 0 && (
              <motion.span
                key={scoreGainSeq}
                className={`sr-score-float ${combo.tier >= 2 ? 'sr-score-float-combo' : ''}`}
                data-testid="score-float-popup"
                initial={reducedMotion ? { opacity: 1, y: 0 } : { opacity: 1, y: 0, scale: 0.94 }}
                animate={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 1.08 }}
                transition={{ duration: reducedMotion ? 0.35 : 0.72, ease: 'easeOut' }}
                aria-hidden="true"
              >
                +{scoreHud.lastGain}
              </motion.span>
            )}
          </div>

          <span className="sr-meta-chip sr-tabular" data-testid="session-timer" title="游戏模拟时钟 (10Hz)">
            {formatElapsedTime(elapsedMs)}
          </span>

          {levelProgress && (
            <span className="sr-meta-chip sr-chip-reward sr-tabular" data-testid="coin-counter" title="已收集金币">
              ★ {levelProgress.collectedCoins} / {levelProgress.totalCoins}
            </span>
          )}

          {levelProgress?.activeCheckpointId && (
            <span className="sr-meta-chip sr-chip-safe" data-testid="checkpoint-badge" title="已激活检查点">
              ✓ 检查点
            </span>
          )}
        </div>

        <div className="sr-topbar-controls">
          <button
            type="button"
            className="sr-toggle-btn sr-btn-compact"
            data-testid="cycle-skin-btn"
            title={`切换主角球皮肤：${activeSkin.label}`}
            onClick={(event) => {
              event.currentTarget.blur();
              onCycleBallSkin();
            }}
          >
            <span
              className="sr-skin-swatch"
              style={{ backgroundColor: activeSkin.energyHex }}
              aria-hidden="true"
            />
            {activeSkin.label}
          </button>
          <button
            type="button"
            className="sr-toggle-btn sr-btn-compact"
            data-testid="cycle-quality-btn"
            title="切换画质预设（低 / 中 / 高）"
            onClick={(event) => {
              event.currentTarget.blur();
              onCycleQuality();
            }}
          >
            画质：{QUALITY_LABELS[qualityPreset]}
          </button>
          <button
            type="button"
            className={`sr-toggle-btn sr-btn-compact ${muted ? 'sr-toggle-btn-active' : ''}`}
            data-testid="toggle-mute-btn"
            aria-pressed={muted}
            onClick={(event) => {
              event.currentTarget.blur();
              onToggleMute();
            }}
          >
            {muted ? '静音中' : '音效：开'}
          </button>
          <button
            type="button"
            className={`sr-toggle-btn sr-btn-compact ${settingsOpen ? 'sr-toggle-btn-active' : ''}`}
            data-testid="open-settings-btn"
            aria-expanded={settingsOpen}
            onClick={(event) => {
              event.currentTarget.blur();
              onToggleSettings();
            }}
          >
            音画设置
          </button>
        </div>
      </header>

      {showComboBadge && (
        <motion.aside
          key={combo.count}
          className={`sr-combo-badge sr-combo-tier-${combo.tier}`}
          data-testid="combo-badge"
          aria-live="polite"
          initial={reducedMotion ? false : { opacity: 0.75, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
        >
          <div className="sr-combo-top">
            <span className="sr-combo-count" data-testid="combo-count">
              {combo.count}x COMBO
            </span>
            <span className="sr-combo-mult" data-testid="combo-multiplier">
              {combo.multiplier.toFixed(1)}×
            </span>
          </div>
          <div className="sr-combo-sub">
            <span>{COMBO_TIER_LABELS[combo.tier]}</span>
            <span className="sr-combo-gain">
              {phase === 'paused' ? '已冻结' : `+${scoreHud.lastGain}`}
            </span>
          </div>
          <div className="sr-combo-bar-track" aria-hidden="true">
            <div
              className="sr-combo-bar-fill"
              style={{
                transform: `scaleX(${combo.remainingRatio})`,
              }}
            />
          </div>
        </motion.aside>
      )}
    </>
  );
}
