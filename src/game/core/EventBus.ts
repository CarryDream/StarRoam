import type { EventBusContract, GameEventHandler, GameEventKey, GameEvents } from '@/game/contracts';

type AnyHandler = (payload: unknown) => void;

export class EventBus implements EventBusContract {
  private readonly listeners = new Map<GameEventKey, Set<AnyHandler>>();

  public on<K extends GameEventKey>(event: K, handler: GameEventHandler<K>): () => void {
    let bucket = this.listeners.get(event);
    if (!bucket) {
      bucket = new Set<AnyHandler>();
      this.listeners.set(event, bucket);
    }
    const wrapped = handler as AnyHandler;
    bucket.add(wrapped);

    let active = true;
    return () => {
      if (!active) {
        return;
      }
      active = false;
      this.off(event, handler);
    };
  }

  public once<K extends GameEventKey>(event: K, handler: GameEventHandler<K>): () => void {
    let unsub: (() => void) | null = null;
    const onceHandler: GameEventHandler<K> = (payload) => {
      unsub?.();
      handler(payload);
    };
    unsub = this.on(event, onceHandler);
    return unsub;
  }

  public off<K extends GameEventKey>(event: K, handler: GameEventHandler<K>): void {
    const bucket = this.listeners.get(event);
    if (!bucket) {
      return;
    }
    bucket.delete(handler as AnyHandler);
    if (bucket.size === 0) {
      this.listeners.delete(event);
    }
  }

  public emit<K extends GameEventKey>(event: K, payload: GameEvents[K]): void {
    const bucket = this.listeners.get(event);
    if (!bucket || bucket.size === 0) {
      return;
    }
    const snapshot = Array.from(bucket);
    for (const handler of snapshot) {
      (handler as GameEventHandler<K>)(payload);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }

  public getListenerCount(event?: GameEventKey): number {
    if (event) {
      return this.listeners.get(event)?.size ?? 0;
    }
    let total = 0;
    for (const bucket of this.listeners.values()) {
      total += bucket.size;
    }
    return total;
  }
}
