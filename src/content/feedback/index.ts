import type { EmotionMessageEntry } from '@/game/contracts';
import feedbackMapRaw from './feedbackMap.json';
import messagesRaw from './messages.json';

export const FEEDBACK_MESSAGES: readonly EmotionMessageEntry[] =
  messagesRaw as EmotionMessageEntry[];

export const FEEDBACK_CONFIG = feedbackMapRaw;
