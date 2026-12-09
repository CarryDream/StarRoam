import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Locale, TouchLayoutMode } from '@/game/contracts';
import { getUiText } from '@/app/i18n/translations';

export interface JoystickMotionSample {
  /** 实时输入方向（[-1, 1]，世界 X/Z） */
  inputX: number;
  inputZ: number;
  /** 球体实时水平物理线速度（世界 m/s） */
  velX: number;
  velZ: number;
  /** 球体实时竖直物理线速度（世界 m/s） */
  velY?: number;
  /** 当前是否按住跳跃键（空格或触屏） */
  jumpPressed?: boolean;
  /** 球体当前是否触地 */
  grounded?: boolean;
}

export interface TouchControlsProps {
  visible: boolean;
  disabled: boolean;
  reducedMotion?: boolean;
  layout?: TouchLayoutMode;
  locale?: Locale;
  dashReady?: boolean;
  dashCooldownRatio?: number;
  readMotion?: () => JoystickMotionSample | null;
  onMove: (x: number, z: number) => void;
  onJumpChange: (pressed: boolean) => void;
  onDashChange?: (pressed: boolean) => void;
}

const MAX_KNOB_RADIUS_PX = 44;
const MAX_VISUAL_SPEED = 7.0;
const ACTIVE_MAGNITUDE_THRESHOLD = 0.04;

function normalizeAngleDeg(angle: number): number {
  let wrapped = ((angle + 180) % 360 + 360) % 360 - 180;
  if (Object.is(wrapped, -0) || Math.abs(wrapped) < 1e-4) {
    wrapped = 0;
  }
  return wrapped;
}

function lerpAngleDeg(current: number, target: number, factor: number): number {
  const diff = normalizeAngleDeg(target - current);
  return current + diff * factor;
}

/**
 * 触控与方向反馈轮盘（虚拟摇杆 + 实时滚球方向指示 + 独立多指跳跃键）：
 * - 通过 ref 直接更新旋钮位移、外圈方向弧光指针与内圈陀螺环，避免每帧触发 React 重渲染
 * - 拖拽时实时驱动移动并同步指向拖拽角；键盘操控或惯性滚动时自动跟随球体真实水平运动方向
 * - 全区域 touch-action: none + pointer capture，杜绝手机端误滚动与双击缩放
 */
export function TouchControls({
  visible,
  disabled,
  reducedMotion = false,
  layout = 'right-jump',
  locale = 'zh-CN',
  dashReady = true,
  dashCooldownRatio = 1,
  readMotion,
  onMove,
  onJumpChange,
  onDashChange,
}: TouchControlsProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const dirIndicatorRef = useRef<SVGSVGElement | null>(null);
  const gyroRingRef = useRef<HTMLDivElement | null>(null);
  const jumpBtnRef = useRef<HTMLButtonElement | null>(null);
  const jumpIconRef = useRef<HTMLSpanElement | null>(null);
  const dashBtnRef = useRef<HTMLButtonElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const jumpPointerIdRef = useRef<number | null>(null);
  const dashPointerIdRef = useRef<number | null>(null);

  const visualStateRef = useRef({
    dx: 0,
    dy: 0,
    angleDeg: 0,
    hasAngle: false,
    gyroDeg: 0,
    jumpLiftPx: 0,
    kickRemainingSec: 0,
    landSquashSec: 0,
    wasGrounded: true,
    wasJumpPressed: false,
  });

  const applyJumpVisualState = useCallback(
    (jumping: boolean, liftPx: number, squashRatio: number) => {
      const btn = jumpBtnRef.current;
      if (btn) {
        btn.dataset.jumping = jumping ? 'true' : 'false';
        btn.dataset.jumpLift = String(Math.round(liftPx));
        if (reducedMotion) {
          btn.style.transform = '';
        } else if (liftPx > 0.35) {
          const liftScale = 1 + Math.min(0.08, (liftPx / 20) * 0.08);
          btn.style.transform = `translate3d(0px, -${liftPx.toFixed(1)}px, 0px) scale(${liftScale.toFixed(3)})`;
        } else if (squashRatio > 0.01) {
          const sx = 1 + squashRatio * 0.07;
          const sy = 1 - squashRatio * 0.08;
          btn.style.transform = `translate3d(0px, 1.5px, 0px) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
        } else {
          btn.style.transform = 'translate3d(0px, 0px, 0px)';
        }
      }
      const icon = jumpIconRef.current;
      if (icon) {
        if (reducedMotion || liftPx <= 0.35) {
          icon.style.transform = '';
        } else {
          const iconLift = Math.min(5, liftPx * 0.25);
          icon.style.transform = `translate3d(0px, -${iconLift.toFixed(1)}px, 0px) scale(1.14)`;
        }
      }
    },
    [reducedMotion],
  );

  const applyVisualState = useCallback(
    (dx: number, dy: number, instantAngle: boolean) => {
      const state = visualStateRef.current;
      state.dx = dx;
      state.dy = dy;

      const dist = Math.hypot(dx, dy);
      const mag = Math.min(1, dist / MAX_KNOB_RADIUS_PX);
      const isMoving = mag > ACTIVE_MAGNITUDE_THRESHOLD;

      if (knobRef.current) {
        const tx = isMoving ? dx : 0;
        const ty = isMoving ? dy : 0;
        knobRef.current.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0px)`;
        knobRef.current.style.boxShadow = isMoving
          ? `0 4px ${(14 + mag * 10).toFixed(1)}px rgba(57, 223, 255, ${(0.45 + mag * 0.38).toFixed(2)})`
          : '';
      }

      if (isMoving) {
        const targetAngle = Math.atan2(dx, -dy) * (180 / Math.PI);
        if (!state.hasAngle || instantAngle || reducedMotion) {
          state.angleDeg = targetAngle;
          state.hasAngle = true;
        } else {
          state.angleDeg = lerpAngleDeg(state.angleDeg, targetAngle, 0.32);
        }
        const displayAngle = normalizeAngleDeg(state.angleDeg);
        if (dirIndicatorRef.current) {
          dirIndicatorRef.current.style.transform = `rotate(${displayAngle.toFixed(1)}deg)`;
          dirIndicatorRef.current.style.opacity = Math.min(1, 0.3 + mag * 0.78).toFixed(2);
        }
        if (baseRef.current) {
          baseRef.current.dataset.moving = 'true';
          baseRef.current.dataset.directionAngle = String(Math.round(displayAngle));
        }
      } else {
        state.hasAngle = false;
        if (dirIndicatorRef.current) {
          dirIndicatorRef.current.style.opacity = '0';
        }
        if (baseRef.current) {
          baseRef.current.dataset.moving = 'false';
          baseRef.current.dataset.directionAngle = '';
        }
      }

      if (gyroRingRef.current) {
        gyroRingRef.current.style.transform = `rotate(${state.gyroDeg.toFixed(1)}deg)`;
      }
    },
    [reducedMotion],
  );

  const resetStick = useCallback(() => {
    stickPointerIdRef.current = null;
    applyVisualState(0, 0, true);
    onMove(0, 0);
  }, [applyVisualState, onMove]);

  const resetJump = useCallback(() => {
    if (jumpPointerIdRef.current !== null) {
      jumpPointerIdRef.current = null;
      if (!readMotion) {
        visualStateRef.current.jumpLiftPx = 0;
        applyJumpVisualState(false, 0, 0);
      }
      onJumpChange(false);
    }
  }, [applyJumpVisualState, onJumpChange, readMotion]);

  const resetDash = useCallback(() => {
    if (dashPointerIdRef.current !== null) {
      dashPointerIdRef.current = null;
      if (dashBtnRef.current) {
        dashBtnRef.current.dataset.dashing = 'false';
      }
      onDashChange?.(false);
    }
  }, [onDashChange]);

  useEffect(() => {
    if (disabled || !visible) {
      stickPointerIdRef.current = null;
      const state = visualStateRef.current;
      state.gyroDeg = 0;
      state.jumpLiftPx = 0;
      state.kickRemainingSec = 0;
      state.landSquashSec = 0;
      state.wasGrounded = true;
      state.wasJumpPressed = false;
      applyVisualState(0, 0, true);
      applyJumpVisualState(false, 0, 0);
      onMove(0, 0);
      if (jumpPointerIdRef.current !== null) {
        jumpPointerIdRef.current = null;
        onJumpChange(false);
      }
      if (dashPointerIdRef.current !== null) {
        dashPointerIdRef.current = null;
        if (dashBtnRef.current) {
          dashBtnRef.current.dataset.dashing = 'false';
        }
        onDashChange?.(false);
      }
    }
  }, [disabled, visible, applyVisualState, applyJumpVisualState, onMove, onJumpChange, onDashChange]);

  // 球体滚动方向与跳跃弹起实时联动：同步驱动左下方向轮盘与右侧 JUMP 键，零 React 重渲染
  useEffect(() => {
    if (!visible || disabled || !readMotion) {
      return;
    }

    let rafId = 0;
    let lastTimeMs = typeof performance !== 'undefined' ? performance.now() : 0;

    const tick = (nowMs: number) => {
      const dtSec = Math.min(0.05, Math.max(0.008, (nowMs - lastTimeMs) / 1000 || 1 / 60));
      lastTimeMs = nowMs;
      const sample = readMotion();
      const state = visualStateRef.current;

      if (stickPointerIdRef.current === null) {
        let targetX = 0;
        let targetZ = 0;
        let speed = 0;
        let velX = 0;

        if (sample) {
          velX = sample.velX;
          speed = Math.hypot(sample.velX, sample.velZ);
          const speedRatio = Math.min(1, speed / MAX_VISUAL_SPEED);
          const velDirX = speed > 0.14 ? (sample.velX / speed) * speedRatio : 0;
          const velDirZ = speed > 0.14 ? (sample.velZ / speed) * speedRatio : 0;

          const inputMag = Math.hypot(sample.inputX, sample.inputZ);
          if (inputMag > 0.05) {
            const normScale = inputMag > 1 ? 1 / inputMag : 1;
            const inX = sample.inputX * normScale;
            const inZ = sample.inputZ * normScale;
            targetX = velDirX * 0.62 + inX * 0.48;
            targetZ = velDirZ * 0.62 + inZ * 0.48;
          } else {
            targetX = velDirX;
            targetZ = velDirZ;
          }

          const targetMag = Math.hypot(targetX, targetZ);
          if (targetMag > 1) {
            targetX /= targetMag;
            targetZ /= targetMag;
          }
        }

        const desiredDx = targetX * MAX_KNOB_RADIUS_PX;
        // 世界 +Z（前进）对应轮盘向上 (-dy)
        const desiredDy = -targetZ * MAX_KNOB_RADIUS_PX;
        const smooth = reducedMotion ? 1 : 0.24;
        let nextDx = state.dx + (desiredDx - state.dx) * smooth;
        let nextDy = state.dy + (desiredDy - state.dy) * smooth;

        if (Math.hypot(nextDx, nextDy) < 0.35 && Math.hypot(desiredDx, desiredDy) < 0.1) {
          nextDx = 0;
          nextDy = 0;
        }

        if (!reducedMotion && speed > 0.14) {
          state.gyroDeg = (state.gyroDeg + (velX * 26 + speed * 14) * dtSec) % 360;
        }

        applyVisualState(nextDx, nextDy, false);
      }

      // 右侧 JUMP 按钮随空格起跳与空中弧线同步弹起、落地轻压回弹
      const grounded = sample?.grounded ?? true;
      const isAirborne = sample?.grounded === false;
      const velY = sample?.velY ?? 0;
      const isJumpPressed = Boolean(sample?.jumpPressed) || jumpPointerIdRef.current !== null;

      if (
        (state.wasGrounded && isAirborne && velY > 0.35) ||
        (!state.wasJumpPressed && isJumpPressed)
      ) {
        state.kickRemainingSec = 0.22;
        state.landSquashSec = 0;
      } else if (!state.wasGrounded && grounded && state.jumpLiftPx > 2.5) {
        state.landSquashSec = 0.11;
        state.kickRemainingSec = 0;
      }
      state.wasGrounded = grounded;
      state.wasJumpPressed = isJumpPressed;

      if (state.kickRemainingSec > 0) {
        state.kickRemainingSec = Math.max(0, state.kickRemainingSec - dtSec);
      }
      if (state.landSquashSec > 0) {
        state.landSquashSec = Math.max(0, state.landSquashSec - dtSec);
      }

      const isJumpingVisual = isJumpPressed || state.kickRemainingSec > 0 || (isAirborne && velY > -4.5);
      let desiredLiftPx = 0;
      if (state.kickRemainingSec > 0) {
        desiredLiftPx = 19;
      } else if (isAirborne) {
        desiredLiftPx = Math.max(6, Math.min(20, 12 + velY * 1.6));
      } else if (isJumpPressed) {
        desiredLiftPx = 14;
      }

      if (reducedMotion) {
        state.jumpLiftPx = desiredLiftPx;
      } else {
        const liftFactor = desiredLiftPx > state.jumpLiftPx ? 0.44 : 0.28;
        state.jumpLiftPx += (desiredLiftPx - state.jumpLiftPx) * liftFactor;
        if (state.jumpLiftPx < 0.35 && desiredLiftPx < 0.1) {
          state.jumpLiftPx = 0;
        }
      }

      const squashRatio = state.landSquashSec > 0 ? state.landSquashSec / 0.11 : 0;
      applyJumpVisualState(isJumpingVisual, state.jumpLiftPx, squashRatio);

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [visible, disabled, reducedMotion, readMotion, applyVisualState, applyJumpVisualState]);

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

    applyVisualState(dx, dy, true);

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
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // 合成或已取消指针不支持 pointer capture 时安全降级，不阻断摇杆操控
      }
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
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // 合成或已取消指针不支持 pointer capture 时安全降级，确保跳跃立即生效
      }
    }
    if (!readMotion) {
      visualStateRef.current.jumpLiftPx = 16;
      applyJumpVisualState(true, 16, 0);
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

  const handleDashDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || dashPointerIdRef.current !== null) {
      return;
    }
    event.preventDefault();
    dashPointerIdRef.current = event.pointerId;
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // 合成指针不支持 pointer capture 时安全降级
      }
    }
    if (dashBtnRef.current) {
      dashBtnRef.current.dataset.dashing = 'true';
    }
    onDashChange?.(true);
  };

  const handleDashEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dashPointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    resetDash();
  };

  const t = getUiText(locale);
  const isLeftJump = layout === 'left-jump';
  const clampedDashRatio = Math.max(0, Math.min(1, dashCooldownRatio));

  return (
    <div
      className={`sr-touch-layer ${isLeftJump ? 'sr-touch-layer-left-jump' : ''}`}
      data-testid="touch-controls"
      data-touch-layout={layout}
      aria-label={t.touch.controlsAria}
    >
      <div
        ref={baseRef}
        className="sr-joystick-base"
        data-testid="touch-joystick"
        data-moving="false"
        data-direction-angle=""
        role="slider"
        aria-label={t.touch.joystickAria}
        aria-valuetext={t.touch.joystickValueText}
        aria-disabled={disabled}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickEnd}
        onPointerCancel={handleStickEnd}
        onLostPointerCapture={resetStick}
      >
        <div className="sr-joystick-ticks" aria-hidden="true">
          <span className="sr-joystick-tick sr-joystick-tick-n" />
          <span className="sr-joystick-tick sr-joystick-tick-e" />
          <span className="sr-joystick-tick sr-joystick-tick-s" />
          <span className="sr-joystick-tick sr-joystick-tick-w" />
        </div>

        <svg
          ref={dirIndicatorRef}
          className="sr-joystick-direction"
          data-testid="touch-joystick-direction"
          viewBox="0 0 126 126"
          aria-hidden="true"
        >
          <path
            className="sr-joystick-dir-arc"
            d="M 35 15 A 56 56 0 0 1 91 15"
            fill="none"
            stroke="#39DFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <polygon
            className="sr-joystick-dir-arrow"
            points="63,2 56.5,13 63,10 69.5,13"
            fill="#9CF5FF"
          />
        </svg>

        <div ref={gyroRingRef} className="sr-joystick-ring" aria-hidden="true" />
        <div
          ref={knobRef}
          className="sr-joystick-knob"
          data-testid="touch-joystick-knob"
          aria-hidden="true"
        >
          <span className="sr-joystick-knob-core" />
        </div>
      </div>

      <div className="sr-touch-action-cluster">
        <button
          ref={dashBtnRef}
          type="button"
          className={`sr-dash-pad ${dashReady ? 'sr-dash-pad-ready' : 'sr-dash-pad-recharging'}`}
          data-testid="touch-dash-btn"
          data-dash-ready={dashReady ? 'true' : 'false'}
          data-dashing="false"
          aria-label={t.touch.dashAria}
          disabled={disabled}
          onPointerDown={handleDashDown}
          onPointerUp={handleDashEnd}
          onPointerCancel={handleDashEnd}
          onLostPointerCapture={resetDash}
        >
          <span
            className="sr-dash-pad-charge"
            style={{ transform: `scaleY(${clampedDashRatio})` }}
            aria-hidden="true"
          />
          <span className="sr-dash-pad-icon" aria-hidden="true">
            ⚡
          </span>
          <span className="sr-dash-pad-label">{t.touch.dashLabel}</span>
        </button>

        <button
          ref={jumpBtnRef}
          type="button"
          className="sr-jump-pad"
          data-testid="touch-jump-btn"
          data-jumping="false"
          data-jump-lift="0"
          aria-label={t.touch.jumpAria}
          disabled={disabled}
          onPointerDown={handleJumpDown}
          onPointerUp={handleJumpEnd}
          onPointerCancel={handleJumpEnd}
          onLostPointerCapture={resetJump}
        >
          <span className="sr-jump-pad-pulse" aria-hidden="true" />
          <span ref={jumpIconRef} className="sr-jump-pad-icon" aria-hidden="true">
            ▲
          </span>
          <span className="sr-jump-pad-label">{t.touch.jumpLabel}</span>
        </button>
      </div>
    </div>
  );
}
