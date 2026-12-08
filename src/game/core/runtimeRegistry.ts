import type { WorldLifecycleCounters } from '@/game/contracts';

const counters: WorldLifecycleCounters = {
  activeEngines: 0,
  activeRenderLoops: 0,
  activeSceneListeners: 0,
};

function createTrackedToken(key: keyof WorldLifecycleCounters): () => void {
  counters[key] += 1;
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    counters[key] = Math.max(0, counters[key] - 1);
  };
}

export function trackActiveEngine(): () => void {
  return createTrackedToken('activeEngines');
}

export function trackActiveRenderLoop(): () => void {
  return createTrackedToken('activeRenderLoops');
}

export function trackActiveSceneListener(): () => void {
  return createTrackedToken('activeSceneListeners');
}

export function getWorldLifecycleCounters(): WorldLifecycleCounters {
  return { ...counters };
}
