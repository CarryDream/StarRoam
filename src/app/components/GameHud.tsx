import { motion } from 'motion/react';
import {
  BALL_SKIN_PRESETS,
  resolveBallSkinPreset,
  STYLE_VERSION,
  type ComboTier,
  type LevelProgressSnapshot,
  type Phase,
  type QualityPreset,
  type RespawnMode,
  type ScoreHudSnapshot,
} from '@/game/contracts';
import { formatElapsedTime } from '@/app/utils/formatTime';

export interface GameHudProps {
  canvasMounted: boolean;
  phase: Phase;
  elapsedMs: number;
  levelProgress: LevelProgressSnapshot | null;
  scoreHud: ScoreHudSnapshot;
  landingCount: number;
  jumpCount: number;
  respawnCount: number;
  touchVisible: boolean;
  qualityPreset: QualityPreset;
  ballSkinId: string;
  reducedMotion: boolean;
  muted: boolean;
  settingsOpen: boolean;
  respawnMode: RespawnMode;
  onToggleTouch: () => void;
  onCycleQuality: () => void;
  onCycleBallSkin: () => void;
  onToggleReducedMotion: () => void;
  onToggleMute: () => void;
  onToggleSettings: () => void;
  onToggleRespawnMode: () => void;
  onOpenShowcase?: () => void;
}

const PHASE_LABELS: Record<Phase, string> = {
  loading: '正在初始化引擎与物理…',
  ready: '已就绪',
  playing: '物理模拟运行中',
  paused: '已暂停',
  failed: '挑战中断',
  completed: '已完成',
  disposed: '引擎已销毁',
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

export function GameHud({
  canvasMounted,
  phase,
  elapsedMs,
  levelProgress,
  scoreHud,
  landingCount,
  jumpCount,
  respawnCount,
  touchVisible,
  qualityPreset,
  ballSkinId,
  reducedMotion,
  muted,
  settingsOpen,
  respawnMode,
  onToggleTouch,
  onCycleQuality,
  onCycleBallSkin,
  onToggleReducedMotion,
  onToggleMute,
  onToggleSettings,
  onToggleRespawnMode,
  onOpenShowcase,
}: GameHudProps) {
  const activeSkin = resolveBallSkinPreset(ballSkinId);
  const skinIndex = BALL_SKIN_PRESETS.findIndex((item) => item.id === activeSkin.id);
  const statusToneClass =
    phase === 'playing' || phase === 'ready' || phase === 'completed'
      ? 'sr-status-pill-safe'
      : phase === 'failed'
        ? 'sr-status-pill-danger'
        : 'sr-status-pill-neutral';

  const { combo } = scoreHud;
  const showComboBadge = canvasMounted && combo.count > 0 && phase !== 'completed';

  return (
    <>
      <header className="sr-topbar">
        <div className="sr-brand">
          <span className="sr-brand-orb" aria-hidden="true" />
          <div className="sr-brand-text">
            <span className="sr-brand-name">STARROAM</span>
            <span className="sr-brand-sub">
              星球漫游 · {levelProgress ? levelProgress.levelName : '星际启航'}
            </span>
          </div>
          <span className={`sr-stage-pill ${statusToneClass}`} data-testid="session-phase-badge">
            P6 · {canvasMounted ? PHASE_LABELS[phase] : PHASE_LABELS.disposed}
          </span>
        </div>

        <div className="sr-hud-metrics" aria-label="实时战况">
          <span className="sr-metric-score" data-testid="hud-score" title="当前总得分">
            <span className="sr-metric-label">SCORE</span>
            <strong className="sr-metric-value">{scoreHud.score}</strong>
          </span>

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
          <span className="sr-meta-chip sr-meta-subtle" data-testid="landing-counter" title="着陆碰撞事件计数">
            着陆 {landingCount}
          </span>
          <span className="sr-meta-chip sr-meta-subtle" data-testid="jump-counter" title="跳跃事件计数">
            跳跃 {jumpCount}
          </span>
          <span className="sr-meta-chip sr-meta-subtle" data-testid="respawn-counter" title="跌落重生计数">
            重生 {respawnCount}
          </span>
          <span className="sr-meta-chip sr-meta-subtle" title="视觉风格基准版本">
            Style v{STYLE_VERSION}
          </span>
          <button
            type="button"
            className="sr-toggle-btn"
            data-testid="cycle-skin-btn"
            title={`切换主角球皮肤（共 ${BALL_SKIN_PRESETS.length} 款统一 GLB 配色）`}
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
            皮肤 {skinIndex + 1}/{BALL_SKIN_PRESETS.length} · {activeSkin.label}
          </button>
          <button
            type="button"
            className="sr-toggle-btn"
            data-testid="cycle-quality-btn"
            title="切换画质预设（调整 DPR、克制发光层、能量拖尾与粒子预算）"
            onClick={(event) => {
              event.currentTarget.blur();
              onCycleQuality();
            }}
          >
            画质：{QUALITY_LABELS[qualityPreset]}
          </button>
          <button
            type="button"
            className="sr-toggle-btn"
            data-testid="toggle-respawn-mode-btn"
            title="切换跌落处理模式：无缝重生或弹出失败结算"
            aria-pressed={respawnMode === 'prompt'}
            onClick={(event) => {
              event.currentTarget.blur();
              onToggleRespawnMode();
            }}
          >
            {respawnMode === 'prompt' ? '失败模式：结算弹窗' : '失败模式：无缝重生'}
          </button>
          <button
            type="button"
            className="sr-toggle-btn"
            data-testid="toggle-touch-btn"
            aria-pressed={touchVisible}
            onClick={(event) => {
              event.currentTarget.blur();
              onToggleTouch();
            }}
          >
            {touchVisible ? '触控：显示' : '触控：隐藏'}
          </button>
          <button
            type="button"
            className="sr-toggle-btn"
            data-testid="toggle-reduced-motion-btn"
            aria-pressed={reducedMotion}
            onClick={(event) => {
              event.currentTarget.blur();
              onToggleReducedMotion();
            }}
          >
            {reducedMotion ? '动态效果：已减弱' : '动态效果：标准'}
          </button>
          <button
            type="button"
            className={`sr-toggle-btn ${muted ? 'sr-toggle-btn-active' : ''}`}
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
            className={`sr-toggle-btn ${settingsOpen ? 'sr-toggle-btn-active' : ''}`}
            data-testid="open-settings-btn"
            aria-expanded={settingsOpen}
            onClick={(event) => {
              event.currentTarget.blur();
              onToggleSettings();
            }}
          >
            音画设置
          </button>
          {onOpenShowcase && (
            <button
              type="button"
              className="sr-toggle-btn"
              data-testid="open-showcase-btn"
              title="打开固定相机核心资产验收展台"
              onClick={(event) => {
                event.currentTarget.blur();
                onOpenShowcase();
              }}
            >
              资产展台
            </button>
          )}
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
