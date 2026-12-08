import type {
  AudioBackend,
  StarRoamSession,
  WorldAdapter,
  WorldAdapterOptions,
} from '@/game/contracts';
import { BabylonWorldAdapter, WebAudioBackend } from '@/game/adapters';
import type { GameClockOptions } from './Clock';
import { GameSessionImpl } from './GameSession';

export interface CreateGameSessionOptions {
  world?: WorldAdapter;
  worldOptions?: WorldAdapterOptions;
  audioBackend?: AudioBackend;
  clockOptions?: GameClockOptions;
  snapshotThrottleMs?: number;
}

/**
 * UI 层创建 StarRoamSession 的唯一工厂入口：
 * 隐藏 Babylon/Havok 与 Web Audio 适配实现细节，保证 UI 层只面向 StarRoamSession 公共契约编程。
 */
export function createGameSession(
  canvas: HTMLCanvasElement,
  options: CreateGameSessionOptions = {},
): StarRoamSession {
  const world = options.world ?? new BabylonWorldAdapter(canvas, options.worldOptions);
  return new GameSessionImpl({
    world,
    audioBackend: options.audioBackend ?? new WebAudioBackend(),
    clockOptions: options.clockOptions,
    snapshotThrottleMs: options.snapshotThrottleMs,
  });
}
