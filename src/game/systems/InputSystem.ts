import type { InputFrame } from '@/game/contracts';

const MOVE_KEYS_LEFT = new Set(['KeyA', 'ArrowLeft']);
const MOVE_KEYS_RIGHT = new Set(['KeyD', 'ArrowRight']);
const MOVE_KEYS_FORWARD = new Set(['KeyW', 'ArrowUp']);
const MOVE_KEYS_BACKWARD = new Set(['KeyS', 'ArrowDown']);
const JUMP_KEYS = new Set(['Space']);

const PREVENT_DEFAULT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

const JOYSTICK_DEADZONE = 0.08;

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') {
    return false;
  }
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function sanitizeAxis(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-1, Math.min(1, value));
}

/**
 * 统一输入抽象系统：
 * - 融合键盘 (WASD/方向键/Space) 与触屏摇杆/跳跃键
 * - 强制对角线向量归一化（长度 <= 1）
 * - 跳跃采用上升沿捕获，避免按住连续连跳或丢帧漏跳
 * - 失焦 / 切后台 / 暂停时一键清空全部状态，杜绝粘键
 */
export class InputSystem {
  private readonly pressedCodes = new Set<string>();
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchJumpHeld = false;
  private jumpEdgePending = false;
  private domCleanups: Array<() => void> = [];

  public attach(targetWindow: Window | undefined = typeof window !== 'undefined' ? window : undefined): void {
    if (!targetWindow || this.domCleanups.length > 0) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) {
        return;
      }
      if (PREVENT_DEFAULT_KEYS.has(event.code)) {
        event.preventDefault();
      }
      this.setKeyState(event.code, true, event.repeat);
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      this.setKeyState(event.code, false, false);
    };

    const handleBlur = () => {
      this.clear();
    };

    targetWindow.addEventListener('keydown', handleKeyDown, { passive: false });
    targetWindow.addEventListener('keyup', handleKeyUp);
    targetWindow.addEventListener('blur', handleBlur);

    this.domCleanups.push(
      () => targetWindow.removeEventListener('keydown', handleKeyDown),
      () => targetWindow.removeEventListener('keyup', handleKeyUp),
      () => targetWindow.removeEventListener('blur', handleBlur),
    );
  }

  public detach(): void {
    for (const cleanup of this.domCleanups) {
      cleanup();
    }
    this.domCleanups = [];
    this.clear();
  }

  public getAttachedListenerCount(): number {
    return this.domCleanups.length;
  }

  public setKeyState(code: string, pressed: boolean, isRepeat = false): void {
    if (pressed) {
      const wasDown = this.pressedCodes.has(code);
      this.pressedCodes.add(code);
      if (JUMP_KEYS.has(code) && !wasDown && !isRepeat) {
        this.jumpEdgePending = true;
      }
    } else {
      this.pressedCodes.delete(code);
    }
  }

  public setTouchMove(x: number, z: number): void {
    const sx = sanitizeAxis(x);
    const sz = sanitizeAxis(z);
    const mag = Math.hypot(sx, sz);
    if (mag < JOYSTICK_DEADZONE) {
      this.touchMoveX = 0;
      this.touchMoveZ = 0;
      return;
    }
    if (mag > 1) {
      this.touchMoveX = sx / mag;
      this.touchMoveZ = sz / mag;
      return;
    }
    this.touchMoveX = sx;
    this.touchMoveZ = sz;
  }

  public setTouchJump(pressed: boolean): void {
    if (pressed && !this.touchJumpHeld) {
      this.jumpEdgePending = true;
    }
    this.touchJumpHeld = pressed;
  }

  public clear(): void {
    this.pressedCodes.clear();
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchJumpHeld = false;
    this.jumpEdgePending = false;
  }

  public peekFrame(): InputFrame {
    const { x, z } = this.computeNormalizedAxes();
    return {
      x,
      z,
      jumpPressed: this.jumpEdgePending,
    };
  }

  public sampleFrame(): InputFrame {
    const { x, z } = this.computeNormalizedAxes();
    const jumpPressed = this.jumpEdgePending;
    this.jumpEdgePending = false;
    return { x, z, jumpPressed };
  }

  private computeNormalizedAxes(): { x: number; z: number } {
    let keyX = 0;
    let keyZ = 0;

    for (const code of this.pressedCodes) {
      if (MOVE_KEYS_LEFT.has(code)) keyX -= 1;
      if (MOVE_KEYS_RIGHT.has(code)) keyX += 1;
      if (MOVE_KEYS_FORWARD.has(code)) keyZ += 1;
      if (MOVE_KEYS_BACKWARD.has(code)) keyZ -= 1;
    }

    let x = keyX + this.touchMoveX;
    let z = keyZ + this.touchMoveZ;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }

    return {
      x: Math.abs(x) < 1e-4 ? 0 : x,
      z: Math.abs(z) < 1e-4 ? 0 : z,
    };
  }
}
