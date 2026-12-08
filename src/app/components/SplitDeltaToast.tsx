import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import type { CheckpointSplitSnapshot, Locale } from '@/game/contracts';
import { getUiText } from '@/app/i18n/translations';
import { formatElapsedTime } from '@/app/utils/formatTime';

export interface SplitDeltaToastProps {
  split: CheckpointSplitSnapshot | null;
  locale?: Locale;
  reducedMotion: boolean;
  autoHideMs?: number;
}

function formatDeltaSeconds(deltaMs: number): string {
  const sign = deltaMs < 0 ? '-' : '+';
  const absSec = Math.abs(deltaMs) / 1000;
  return `${sign}${absSec.toFixed(2)}s`;
}

/**
 * 检查点竞速分段差值轻浮提示条：
 * - 位于顶栏下方居中、pointer-events: none，不阻塞任何视线或交互
 * - 领先 PB 呈翠绿 (-0.64s)、落后 PB 呈绯红 (+0.38s)、首次分段呈青色 (NEW SPLIT / 首次分段)
 * - 默认约 2.4s 后自动收起
 */
export function SplitDeltaToast({
  split,
  locale = 'zh-CN',
  reducedMotion,
  autoHideMs = 2400,
}: SplitDeltaToastProps) {
  const [dismissedSeq, setDismissedSeq] = useState<number | null>(null);

  useEffect(() => {
    if (!split) {
      return;
    }
    const currentSeq = split.seq;
    const timerId = window.setTimeout(() => {
      setDismissedSeq(currentSeq);
    }, autoHideMs);
    return () => {
      window.clearTimeout(timerId);
    };
  }, [split, autoHideMs]);

  if (!split || dismissedSeq === split.seq) {
    return null;
  }

  const t = getUiText(locale);
  const tone: 'ahead' | 'behind' | 'first' =
    split.deltaMs === null ? 'first' : split.deltaMs <= 0 ? 'ahead' : 'behind';

  const deltaText =
    split.deltaMs === null ? t.splitDelta.firstSplitBadge : formatDeltaSeconds(split.deltaMs);
  const statusText =
    split.deltaMs === null
      ? t.splitDelta.checkpointLabel
      : split.deltaMs < 0
        ? t.splitDelta.aheadLabel
        : split.deltaMs > 0
          ? t.splitDelta.behindLabel
          : t.splitDelta.evenLabel;

  return (
    <div className="sr-split-toast-wrap" aria-live="polite">
      <motion.aside
        key={`${split.checkpointId}-${split.seq}`}
        className={`sr-split-toast sr-split-toast-${tone}`}
        data-testid="split-delta-toast"
        data-split-tone={tone}
        data-checkpoint-id={split.checkpointId}
        role="status"
        aria-label={t.splitDelta.ariaLabel}
        initial={reducedMotion ? false : { opacity: 0, y: -10, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
      >
        <span className="sr-split-toast-label">{statusText}</span>
        <strong className="sr-split-toast-delta sr-tabular" data-testid="split-delta-value">
          {deltaText}
        </strong>
        <span className="sr-split-toast-time sr-tabular" data-testid="split-elapsed-time">
          {formatElapsedTime(split.elapsedMs)}
        </span>
      </motion.aside>
    </div>
  );
}
