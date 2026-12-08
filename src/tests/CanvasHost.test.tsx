import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CanvasHost } from '@/app/components/CanvasHost';

describe('CanvasHost', () => {
  it('mounts a single accessible canvas element inside the host container', () => {
    render(<CanvasHost />);

    const canvas = screen.getByTestId('game-canvas');
    expect(canvas.tagName).toBe('CANVAS');
    expect(canvas).toHaveAttribute('id', 'starroam-canvas');
    expect(canvas).toHaveAttribute('aria-label', 'StarRoam 3D 游戏画布');
  });

  it('pairs mount and cleanup callbacks cleanly under React StrictMode', () => {
    const cleanup = vi.fn();
    const onCanvasReady = vi.fn(() => cleanup);

    const { unmount } = render(
      <StrictMode>
        <CanvasHost onCanvasReady={onCanvasReady} />
      </StrictMode>,
    );

    // React StrictMode 会在开发态触发双次挂载并执行首次清理，确保不会遗留未清理监听
    expect(onCanvasReady).toHaveBeenCalled();
    expect(cleanup.mock.calls.length).toBe(onCanvasReady.mock.calls.length - 1);

    unmount();
    expect(cleanup.mock.calls.length).toBe(onCanvasReady.mock.calls.length);
  });
});
