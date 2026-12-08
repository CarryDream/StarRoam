import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@/game/core';

describe('EventBus', () => {
  it('subscribes, emits typed payloads, and unsubscribes idempotently', () => {
    const bus = new EventBus();
    const handler = vi.fn();

    const off = bus.on('player:land', handler);
    expect(bus.getListenerCount()).toBe(1);

    bus.emit('player:land', { impact: 4.2 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ impact: 4.2 });

    off();
    off();
    expect(bus.getListenerCount()).toBe(0);

    bus.emit('player:land', { impact: 2.0 });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('supports once listeners and safe unsubscription during emit', () => {
    const bus = new EventBus();
    const first = vi.fn();
    const second = vi.fn();

    bus.once('checkpoint:reached', (payload) => {
      first(payload);
    });
    const offSecond = bus.on('checkpoint:reached', (payload) => {
      second(payload);
      offSecond();
    });

    bus.emit('checkpoint:reached', { id: 'cp-1' });
    bus.emit('checkpoint:reached', { id: 'cp-2' });

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(bus.getListenerCount()).toBe(0);
  });

  it('clears all registered listeners cleanly', () => {
    const bus = new EventBus();
    bus.on('player:jump', vi.fn());
    bus.on('coin:collected', vi.fn());
    expect(bus.getListenerCount()).toBe(2);

    bus.clear();
    expect(bus.getListenerCount()).toBe(0);
  });
});
