import { useEffect, useRef } from 'react';
import type { CanvasHostCallbacks } from '@/game/contracts';
import { useAppStore } from '@/store/useAppStore';

export interface CanvasHostProps extends CanvasHostCallbacks {
  className?: string;
}

/**
 * 单个稳定的游戏画布宿主组件。
 * P0 负责容器挂载、尺寸同步与 StrictMode 安全的清理契约；
 * P1 将通过 onCanvasReady 接入 Babylon Engine 与 Havok 物理循环。
 */
export function CanvasHost({ onCanvasReady, className }: CanvasHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const setCanvasSize = useAppStore((state) => state.setCanvasSize);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }

    const cleanup = onCanvasReady?.(canvas);
    return () => {
      if (typeof cleanup === 'function') {
        cleanup();
      }
    };
  }, [onCanvasReady]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      setCanvasSize({
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(container);
      return () => {
        observer.disconnect();
      };
    }

    window.addEventListener('resize', updateSize);
    return () => {
      window.removeEventListener('resize', updateSize);
    };
  }, [setCanvasSize]);

  return (
    <div
      ref={containerRef}
      className={className ? `sr-canvas-host ${className}` : 'sr-canvas-host'}
      data-testid="canvas-host"
    >
      <canvas
        id="starroam-canvas"
        ref={canvasRef}
        className="sr-canvas-element"
        data-testid="game-canvas"
        aria-label="StarRoam 3D 游戏画布"
        tabIndex={0}
      />
    </div>
  );
}
