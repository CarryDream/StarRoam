import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { BallTelemetry, WorldAdapter } from '@/game/contracts';
import {
  GameSessionImpl,
  getWorldLifecycleCounters,
  trackActiveEngine,
  trackActiveRenderLoop,
  trackActiveSceneListener,
} from '@/game/core';
import { STYLE_VERSION } from '@/game/contracts';
import { App } from '@/app/App';

class MockPageWorldAdapter implements WorldAdapter {
  private shouldFail: boolean;
  private releaseEngine: (() => void) | null = null;
  private releaseLoop: (() => void) | null = null;
  private releaseSceneListener: (() => void) | null = null;

  public constructor(shouldFail = false) {
    this.shouldFail = shouldFail;
  }

  public async init(): Promise<void> {
    if (this.shouldFail) {
      this.shouldFail = false;
      throw new Error('Simulated Havok WASM load error');
    }
    this.releaseEngine = trackActiveEngine();
    this.releaseSceneListener = trackActiveSceneListener();
  }

  public async loadLevel(): Promise<void> {}
  public resetEntities(): void {}
  public stepPhysics(): void {}
  public renderFrame(): void {}

  public startLoop(): void {
    if (!this.releaseLoop) {
      this.releaseLoop = trackActiveRenderLoop();
    }
  }

  public stopLoop(): void {
    this.releaseLoop?.();
    this.releaseLoop = null;
  }

  public resize(): void {}

  public getBallTelemetry(): BallTelemetry {
    return { position: [0, 0.45, 0], linearVelocity: [0, 0, 0], grounded: true };
  }

  public dispose(): void {
    this.stopLoop();
    this.releaseSceneListener?.();
    this.releaseSceneListener = null;
    this.releaseEngine?.();
    this.releaseEngine = null;
  }
}

describe('App (P1 Engine Host & Lifecycle UI)', () => {
  it('mounts canvas, transitions to playing, supports pause/resume and reduced motion toggle', async () => {
    const { unmount } = render(
      <App sessionFactory={() => new GameSessionImpl({ world: new MockPageWorldAdapter() })} />,
    );

    expect(screen.getByText('STARROAM')).toBeInTheDocument();
    expect(screen.getByTestId('game-canvas')).toBeInTheDocument();
    expect(screen.getByText(`Style v${STYLE_VERSION}`)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('物理模拟运行中');
    });

    fireEvent.click(screen.getByRole('button', { name: '暂停' }));
    expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('已暂停');

    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('物理模拟运行中');

    const motionBtn = screen.getByRole('button', { name: /动态效果：/ });
    const initialPressed = motionBtn.getAttribute('aria-pressed');
    fireEvent.click(motionBtn);
    expect(motionBtn.getAttribute('aria-pressed')).not.toBe(initialPressed);

    unmount();
    expect(getWorldLifecycleCounters()).toEqual({
      activeEngines: 0,
      activeRenderLoops: 0,
      activeSceneListeners: 0,
    });
  });

  it('displays recoverable error panel when physics init fails and recovers on retry', async () => {
    const world = new MockPageWorldAdapter(true);
    const { unmount } = render(<App sessionFactory={() => new GameSessionImpl({ world })} />);

    await waitFor(() => {
      expect(screen.getByTestId('engine-error-panel')).toBeInTheDocument();
    });
    expect(screen.getByTestId('engine-error-message')).toHaveTextContent(
      'Simulated Havok WASM load error',
    );

    fireEvent.click(screen.getByRole('button', { name: '重试初始化' }));

    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('物理模拟运行中');
    });
    expect(screen.queryByTestId('engine-error-panel')).not.toBeInTheDocument();

    unmount();
    expect(getWorldLifecycleCounters().activeEngines).toBe(0);
  });

  it('supports 10 enter/exit engine cycles without leaking active engines or loops', async () => {
    const { unmount } = render(
      <App sessionFactory={() => new GameSessionImpl({ world: new MockPageWorldAdapter() })} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('物理模拟运行中');
    });

    for (let i = 0; i < 10; i += 1) {
      fireEvent.click(screen.getByTestId('toggle-engine-mount-btn'));
      expect(screen.getByTestId('engine-exited-panel')).toBeInTheDocument();
      expect(getWorldLifecycleCounters()).toEqual({
        activeEngines: 0,
        activeRenderLoops: 0,
        activeSceneListeners: 0,
      });

      fireEvent.click(screen.getByTestId('toggle-engine-mount-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('session-phase-badge')).toHaveTextContent('物理模拟运行中');
      });
      expect(getWorldLifecycleCounters()).toEqual({
        activeEngines: 1,
        activeRenderLoops: 1,
        activeSceneListeners: 1,
      });
    }

    unmount();
    expect(getWorldLifecycleCounters()).toEqual({
      activeEngines: 0,
      activeRenderLoops: 0,
      activeSceneListeners: 0,
    });
  });
});
