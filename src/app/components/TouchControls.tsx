import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

export interface TouchControlsProps {
  visible: boolean;
  disabled: boolean;
  onMove: (x: number, z: number) => void;
  onJumpChange: (pressed: boolean) => void;
}

const MAX_KNOB_RADIUS_PX = 44;

/**
 * 移动端触控层（虚拟摇杆 + 独立多指跳跃键）：
 * - 通过 ref 直接更新摇杆旋钮位移，避免拖拽期间触发每帧 React setState
 * - 全区域 touch-action: none + pointer capture，杜绝手机端误滚动与双击缩放
 */
export function TouchControls({
  visible,
  disabled,
  onMove,
  onJumpChange,
}: TouchControlsProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const jumpPointerIdRef = useRef<number | null>(null);

  const resetStick = () => {
    stickPointerIdRef.current = null;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
    onMove(0, 0);
  };

  const resetJump = () => {
    if (jumpPointerIdRef.current !== null) {
      jumpPointerIdRef.current = null;
      onJumpChange(false);
    }
  };

  useEffect(() => {
    if (disabled || !visible) {
      stickPointerIdRef.current = null;
      if (knobRef.current) {
        knobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      }
      onMove(0, 0);
      if (jumpPointerIdRef.current !== null) {
        jumpPointerIdRef.current = null;
        onJumpChange(false);
      }
    }
  }, [disabled, visible, onMove, onJumpChange]);

  if (!visible) {
    return null;
  }

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) {
      return;
    }
    const rect = base.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const rawDx = clientX - centerX;
    const rawDy = clientY - centerY;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, MAX_KNOB_RADIUS_PX);
    const ratio = dist > 1e-4 ? clampedDist / dist : 0;
    const dx = rawDx * ratio;
    const dy = rawDy * ratio;

    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px)`;
    }

    const axisX = dx / MAX_KNOB_RADIUS_PX || 0;
    // 屏幕向上拖动 (-dy) 对应世界前进 (+Z)，同时规范化 -0 为 0
    const axisZ = -dy / MAX_KNOB_RADIUS_PX || 0;
    onMove(axisX, axisZ);
  };

  const handleStickDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || stickPointerIdRef.current !== null) {
      return;
    }
    event.preventDefault();
    stickPointerIdRef.current = event.pointerId;
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    updateStickFromClient(event.clientX, event.clientY);
  };

  const handleStickMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || stickPointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    updateStickFromClient(event.clientX, event.clientY);
  };

  const handleStickEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    resetStick();
  };

  const handleJumpDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || jumpPointerIdRef.current !== null) {
      return;
    }
    event.preventDefault();
    jumpPointerIdRef.current = event.pointerId;
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    onJumpChange(true);
  };

  const handleJumpEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (jumpPointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    resetJump();
  };

  return (
    <div
      className="sr-touch-layer"
      data-testid="touch-controls"
      aria-label="触屏操控区"
    >
      <div
        ref={baseRef}
        className="sr-joystick-base"
        data-testid="touch-joystick"
        role="slider"
        aria-label="方向摇杆"
        aria-valuetext="方向控制"
        aria-disabled={disabled}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickEnd}
        onPointerCancel={handleStickEnd}
        onLostPointerCapture={resetStick}
      >
        <div className="sr-joystick-ring" aria-hidden="true" />
        <div ref={knobRef} className="sr-joystick-knob" aria-hidden="true" />
      </div>

      <button
        type="button"
        className="sr-jump-pad"
        data-testid="touch-jump-btn"
        aria-label="跳跃"
        disabled={disabled}
        onPointerDown={handleJumpDown}
        onPointerUp={handleJumpEnd}
        onPointerCancel={handleJumpEnd}
        onLostPointerCapture={resetJump}
      >
        <span className="sr-jump-pad-icon" aria-hidden="true">
          ▲
        </span>
        <span className="sr-jump-pad-label">JUMP</span>
      </button>
    </div>
  );
}
