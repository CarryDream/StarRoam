import { describe, expect, it, vi } from 'vitest';
import { GameClock } from '@/game/core';

describe('GameClock', () => {
  it('steps consistently across 30Hz, 60Hz, and 120Hz frame intervals', () => {
    const runAtFps = (fps: number, durationMs: number) => {
      const clock = new GameClock();
      clock.resume();
      const frameDelta = 1000 / fps;
      const frameCount = Math.round(durationMs / frameDelta);
      let totalSimSec = 0;

      for (let i = 0; i < frameCount; i += 1) {
        clock.advance(frameDelta, (stepSec) => {
          totalSimSec += stepSec;
        });
      }
      return { steps: clock.getStepCount(), totalSimSec, elapsedMs: clock.getElapsedMs() };
    };

    const at30 = runAtFps(30, 1000);
    const at60 = runAtFps(60, 1000);
    const at120 = runAtFps(120, 1000);

    expect(Math.abs(at30.steps - at60.steps)).toBeLessThanOrEqual(1);
    expect(Math.abs(at120.steps - at60.steps)).toBeLessThanOrEqual(1);
    expect(at60.totalSimSec).toBeCloseTo(1.0, 1);
  });

  it('caps catch-up sub-steps to avoid spiral of death after a frame stall', () => {
    const clock = new GameClock({ fixedStepHz: 60, maxFrameDeltaMs: 100, maxSubSteps: 4 });
    clock.resume();
    const stepFn = vi.fn();

    const steps = clock.advance(500, stepFn);
    expect(steps).toBe(4);
    expect(stepFn).toHaveBeenCalledTimes(4);

    // 残差已被丢弃，下一小帧不应触发额外补帧
    const nextSteps = clock.advance(8, stepFn);
    expect(nextSteps).toBe(0);
  });

  it('freezes elapsed time when paused or hidden in background', () => {
    const clock = new GameClock();
    const stepFn = vi.fn();

    // 初始为 paused
    expect(clock.advance(50, stepFn)).toBe(0);

    clock.resume();
    expect(clock.advance(34, stepFn)).toBe(2);
    const elapsedBeforePause = clock.getElapsedMs();

    clock.pause();
    expect(clock.advance(100, stepFn)).toBe(0);
    expect(clock.getElapsedMs()).toBe(elapsedBeforePause);

    clock.resume();
    clock.setHidden(true);
    expect(clock.advance(100, stepFn)).toBe(0);
    expect(clock.getElapsedMs()).toBe(elapsedBeforePause);

    clock.setHidden(false);
    expect(clock.advance(17, stepFn)).toBe(1);
    expect(clock.getElapsedMs()).toBeGreaterThan(elapsedBeforePause);
  });
});
