import { motion } from 'motion/react';
import type { EmotionCategory, Locale, RobotMessage, RobotMood } from '@/game/contracts';

export interface RobotGuideToastProps {
  message: RobotMessage | null;
  reducedMotion: boolean;
}

const CATEGORY_LABELS: Record<EmotionCategory, Record<Locale, string>> = {
  welcome: { 'zh-CN': '星际向导', 'en-US': 'STAR GUIDE' },
  combo: { 'zh-CN': '连击激励', 'en-US': 'COMBO BOOST' },
  retry: { 'zh-CN': '暖心鼓励', 'en-US': 'KEEP GOING' },
  progress: { 'zh-CN': '进度突破', 'en-US': 'NEW FARTHEST' },
  record: { 'zh-CN': '金色新纪录', 'en-US': 'NEW RECORD' },
  complete: { 'zh-CN': '通关祝贺', 'en-US': 'VICTORY' },
};

function RobotAvatar({ mood }: { mood: RobotMood }) {
  return (
    <svg
      className="sr-robot-svg"
      viewBox="0 0 64 64"
      width="46"
      height="46"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="srRobotShell" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#EFF6FF" />
          <stop offset="55%" stopColor="#BFD2F2" />
          <stop offset="100%" stopColor="#7C8FC4" />
        </linearGradient>
        <linearGradient id="srRobotEar" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#39DFFF" />
          <stop offset="100%" stopColor="#9165FF" />
        </linearGradient>
      </defs>
      {/* 悬浮底光 */}
      <ellipse cx="32" cy="59" rx="14" ry="3.2" fill="#39DFFF" opacity="0.45" />
      {/* 兔耳状蓝紫天线 */}
      <path d="M16 19 C11 10 12 4 17 6 C21 8 22 14 21 18 Z" fill="url(#srRobotShell)" stroke="url(#srRobotEar)" strokeWidth="1.6" />
      <path d="M48 19 C53 10 52 4 47 6 C43 8 42 14 43 18 Z" fill="url(#srRobotShell)" stroke="url(#srRobotEar)" strokeWidth="1.6" />
      {/* 两侧发光耳环 */}
      <circle cx="9" cy="34" r="5" fill="#18233A" stroke="#39DFFF" strokeWidth="2" />
      <circle cx="9" cy="34" r="2" fill="#9165FF" />
      <circle cx="55" cy="34" r="5" fill="#18233A" stroke="#39DFFF" strokeWidth="2" />
      <circle cx="55" cy="34" r="2" fill="#9165FF" />
      {/* 银白球形头盔外壳 */}
      <rect x="11" y="13" width="42" height="39" rx="18" fill="url(#srRobotShell)" stroke="#8BA8DE" strokeWidth="1.4" />
      {/* 黑色曲面护目面罩 */}
      <rect x="16" y="19" width="32" height="26" rx="11" fill="#0B1126" stroke="#39DFFF" strokeWidth="1.2" />

      {/* 6 种 LED 表情状态（严格对齐可爱悬浮机器人设定图） */}
      {mood === 'happy' && (
        <g stroke="#B899FF" strokeWidth="2.4" fill="none" strokeLinecap="round">
          <path d="M22 32 Q25.5 27.5 29 32" />
          <path d="M35 32 Q38.5 27.5 42 32" />
          <path d="M29 36.5 Q32 39.2 35 36.5" stroke="#39DFFF" strokeWidth="1.8" />
        </g>
      )}
      {mood === 'excited' && (
        <g fill="#39DFFF">
          <path d="M25 25 L26.6 29.6 L31 31 L26.6 32.4 L25 37 L23.4 32.4 L19 31 L23.4 29.6 Z" />
          <path d="M39 25 L40.6 29.6 L45 31 L40.6 32.4 L39 37 L37.4 32.4 L33 31 L37.4 29.6 Z" fill="#FFD35A" />
          <path d="M29 37.5 Q32 40.5 35 37.5" stroke="#39DFFF" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </g>
      )}
      {mood === 'wink' && (
        <g fill="none" strokeLinecap="round">
          <circle cx="25" cy="31" r="3.4" stroke="#39DFFF" strokeWidth="2.2" />
          <circle cx="25" cy="31" r="1.2" fill="#EFF6FF" />
          <path d="M35 31 L41 29.5 M35 31 L41 33.5" stroke="#B899FF" strokeWidth="2.2" />
          <path d="M29 37 Q32 39.5 35 37" stroke="#39DFFF" strokeWidth="1.8" />
        </g>
      )}
      {mood === 'surprised' && (
        <g fill="none">
          <circle cx="25" cy="31" r="3.8" stroke="#39DFFF" strokeWidth="2.2" />
          <circle cx="39" cy="31" r="3.8" stroke="#39DFFF" strokeWidth="2.2" />
          <circle cx="32" cy="38" r="1.8" stroke="#FFD35A" strokeWidth="1.6" />
        </g>
      )}
      {mood === 'encouraging' && (
        <g fill="none" strokeLinecap="round">
          <path d="M21 29 L29 31.5 L21.5 33.5" stroke="#39DFFF" strokeWidth="2.2" />
          <path d="M43 29 L35 31.5 L42.5 33.5" stroke="#39DFFF" strokeWidth="2.2" />
          <path d="M28.5 37.5 Q32 39.5 35.5 37.5" stroke="#45E6A0" strokeWidth="1.8" />
        </g>
      )}
      {mood === 'sleepy' && (
        <g stroke="#9165FF" strokeWidth="2.2" fill="none" strokeLinecap="round">
          <path d="M21.5 32 Q25 34.5 28.5 32" />
          <path d="M35.5 32 Q39 34.5 42.5 32" />
          <line x1="29.5" y1="37.5" x2="34.5" y2="37.5" stroke="#39DFFF" strokeWidth="1.6" />
        </g>
      )}
    </svg>
  );
}

/**
 * 机器人向导轻量情绪气泡（左上侧定位，pointer-events: none，绝不遮挡中心轨道）
 */
export function RobotGuideToast({ message, reducedMotion }: RobotGuideToastProps) {
  if (!message) {
    return null;
  }

  const label = CATEGORY_LABELS[message.category][message.locale];
  const toneClass =
    message.category === 'record'
      ? 'sr-robot-tone-reward'
      : message.category === 'complete' || message.category === 'progress'
        ? 'sr-robot-tone-safe'
        : message.category === 'combo'
          ? 'sr-robot-tone-accent'
          : 'sr-robot-tone-cyan';

  return (
    <motion.aside
      key={`${message.id}-${message.createdAtMs}`}
      className={`sr-robot-toast ${toneClass}`}
      data-testid="robot-guide-toast"
      data-category={message.category}
      data-mood={message.mood}
      aria-live="polite"
      initial={reducedMotion ? false : { opacity: 0, x: -16, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
    >
      <div className="sr-robot-avatar-wrap">
        <RobotAvatar mood={message.mood} />
      </div>
      <div className="sr-robot-copy">
        <div className="sr-robot-header">
          <span className="sr-robot-tag">{label}</span>
          <span className="sr-robot-voice-state" title={message.voiceCue ? '语音提示已开启' : '仅文字提示'}>
            {message.voiceCue ? '♪' : 'TXT'}
          </span>
        </div>
        <p className="sr-robot-text" data-testid="robot-guide-text">
          {message.text}
        </p>
      </div>
    </motion.aside>
  );
}
