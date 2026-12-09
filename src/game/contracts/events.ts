import type { CollapsingPlatformPhase, PowerupKind } from './level';
import type { FailReason, Phase, Vec3 } from './types';

export interface CheckpointSplitSnapshot {
  checkpointId: string;
  elapsedMs: number;
  pbElapsedMs: number | null;
  deltaMs: number | null;
  seq: number;
}

export interface GameEvents {
  'coin:collected': { id: string; value: number; timeMs: number };
  'combo:changed': { count: number; multiplier: number };
  'player:jump': { timeMs: number };
  'player:dash': {
    position: Vec3;
    direction: [number, number];
    speed: number;
    timeMs: number;
  };
  'player:land': { impact: number };
  'player:collision': { impact: number; position: Vec3 };
  'player:teleported': { id: string; from: Vec3; to: Vec3 };
  'powerup:collected': {
    id: string;
    type: PowerupKind;
    position: Vec3;
    durationSec: number;
    timeMs: number;
  };
  'shield:absorbed': {
    obstacleId: string;
    position: Vec3;
    graceSec: number;
    timeMs: number;
  };
  'pad:boost': {
    id: string;
    position: Vec3;
    direction: [number, number];
    boostSpeed: number;
    durationSec: number;
  };
  'pad:jump': {
    id: string;
    position: Vec3;
    launchVelocityY: number;
    forwardBoost: [number, number];
  };
  'bumper:hit': {
    id: string;
    position: Vec3;
    bounceSpeed: number;
    scoreValue: number;
  };
  'platform:collapsing': {
    id: string;
    phase: CollapsingPlatformPhase;
    position: Vec3;
  };
  'player:failed': { reason: FailReason; progress: number };
  'player:respawned': { position: [number, number, number]; respawnCount: number };
  'checkpoint:reached': { id: string };
  'checkpoint:split': CheckpointSplitSnapshot;
  'level:completed': { timeMs: number; coins: number; deaths: number; score: number };
  'record:broken': { previous: number; current: number };
  'session:phase-changed': { previous: Phase; current: Phase; error?: string };
  'session:error': { message: string; recoverable: boolean };
}

export type GameEventKey = keyof GameEvents;

export type GameEventHandler<K extends GameEventKey> = (payload: GameEvents[K]) => void;

export interface EventBusContract {
  on<K extends GameEventKey>(event: K, handler: GameEventHandler<K>): () => void;
  once<K extends GameEventKey>(event: K, handler: GameEventHandler<K>): () => void;
  off<K extends GameEventKey>(event: K, handler: GameEventHandler<K>): void;
  emit<K extends GameEventKey>(event: K, payload: GameEvents[K]): void;
  clear(): void;
}
