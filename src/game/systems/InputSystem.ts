import {
  DEFAULT_TOUCH_SENSITIVITY,
  MAX_TOUCH_SENSITIVITY,
  MIN_TOUCH_SENSITIVITY,
  type InputFrame,
} from '@/game/contracts';

const MOVE_KEYS_LEFT = new Set(['KeyA', 'ArrowLeft']);
const MOVE_KEYS_RIGHT = new Set(['KeyD', 'ArrowRight']);
const MOVE_KEYS_FORWARD = new Set(['KeyW', 'ArrowUp']);
const MOVE_KEYS_BACKWARD = new Set(['KeyS', 'ArrowDown']);
const JUMP_KEYS = new Set(['Space']);
const DASH_KEYS = new Set(['ShiftLeft', 'ShiftRight']);

const PREVENT_DEFAULT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

const JOYSTICK_DEADZONE = 0.08;
export const GAMEPAD_STICK_DEADZONE = 0.15;

const GAMEPAD_BUTTON_JUMP = 0;
const GAMEPAD_BUTTON_RESTART_ALT = 1;
const GAMEPAD_BUTTON_DASH = 2;
const GAMEPAD_BUTTON_SELECT = 8;
const GAMEPAD_BUTTON_START = 9;
const GAMEPAD_BUTTON_DPAD_UP = 12;
const GAMEPAD_BUTTON_DPAD_DOWN = 13;
const GAMEPAD_BUTTON_DPAD_LEFT = 14;
const GAMEPAD_BUTTON_DPAD_RIGHT = 15;

export interface GamepadActionCallbacks {
  onTogglePause?: () => void;
  onRestart?: () => void;
}

export interface InputSystemOptions {
  getGamepads?: () => ArrayLike<Gamepad | null> | null | undefined;
  gamepadCallbacks?: GamepadActionCallbacks;
}

export interface PollGamepadOptions {
  triggerActions?: boolean;
  captureJump?: boolean;
  captureDash?: boolean;
}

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

function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_TOUCH_SENSITIVITY;
  }
  const clamped = Math.max(MIN_TOUCH_SENSITIVITY, Math.min(MAX_TOUCH_SENSITIVITY, value));
  return Math.round(clamped * 100) / 100;
}

function isGamepadButtonPressed(pad: Gamepad, index: number): boolean {
  const button = pad.buttons?.[index];
  if (!button) {
    return false;
  }
  return Boolean(button.pressed) || (typeof button.value === 'number' && button.value > 0.5);
}

/**
 * 统一输入抽象系统：
 * - 融合键盘 (WASD/方向键/Space)、触屏摇杆/跳跃键（含灵敏度缩放）与标准 Gamepad 手柄输入
 * - 强制对角线向量归一化（长度 <= 1）
 * - 跳跃与手柄功能键采用上升沿捕获，避免按住连续触发或丢帧漏触发
 * - 失焦 / 切后台 / 暂停时一键清空移动与跳跃脉冲状态，杜绝粘键
 */
export class InputSystem {
  private readonly pressedCodes = new Set<string>();
  private readonly gamepadProvider?: () => ArrayLike<Gamepad | null> | null | undefined;
  private gamepadCallbacks: GamepadActionCallbacks;

  private rawTouchMoveX = 0;
  private rawTouchMoveZ = 0;
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchSensitivity = DEFAULT_TOUCH_SENSITIVITY;
  private touchJumpHeld = false;
  private touchDashHeld = false;

  private gamepadConnected = false;
  private gamepadMoveX = 0;
  private gamepadMoveZ = 0;
  private gamepadJumpHeld = false;
  private gamepadDashHeld = false;
  private gamepadStartHeld = false;
  private gamepadRestartHeld = false;

  private jumpEdgePending = false;
  private dashEdgePending = false;
  private domCleanups: Array<() => void> = [];

  public constructor(options: InputSystemOptions = {}) {
    this.gamepadProvider = options.getGamepads;
    this.gamepadCallbacks = options.gamepadCallbacks ?? {};
  }

  public attach(
    targetWindow: Window | undefined = typeof window !== 'undefined' ? window : undefined,
  ): void {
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
    this.gamepadConnected = false;
    this.gamepadJumpHeld = false;
    this.gamepadDashHeld = false;
    this.gamepadStartHeld = false;
    this.gamepadRestartHeld = false;
  }

  public getAttachedListenerCount(): number {
    return this.domCleanups.length;
  }

  public setGamepadCallbacks(callbacks: GamepadActionCallbacks): void {
    this.gamepadCallbacks = callbacks;
  }

  public setTouchSensitivity(sensitivity: number): void {
    this.touchSensitivity = clampSensitivity(sensitivity);
    this.recomputeTouchMove();
  }

  public getTouchSensitivity(): number {
    return this.touchSensitivity;
  }

  public isGamepadConnected(): boolean {
    const pads = this.readGamepads();
    this.gamepadConnected = pads.some((pad) => pad !== null && pad.connected !== false);
    return this.gamepadConnected;
  }

  public pollGamepad(options: PollGamepadOptions = {}): boolean {
    const triggerActions = options.triggerActions ?? true;
    const captureJump = options.captureJump ?? true;
    const captureDash = options.captureDash ?? captureJump;

    const pads = this.readGamepads();
    const activePad = pads.find((pad): pad is Gamepad => pad !== null && pad.connected !== false) ?? null;

    if (!activePad) {
      this.gamepadConnected = false;
      this.gamepadMoveX = 0;
      this.gamepadMoveZ = 0;
      this.gamepadJumpHeld = false;
      this.gamepadDashHeld = false;
      this.gamepadStartHeld = false;
      this.gamepadRestartHeld = false;
      return false;
    }

    this.gamepadConnected = true;

    // 左摇杆 (axes[0], -axes[1]) + 0.15 径向死区 + 线性重映射
    const rawStickX =
      typeof activePad.axes?.[0] === 'number' && Number.isFinite(activePad.axes[0])
        ? sanitizeAxis(activePad.axes[0])
        : 0;
    const rawStickZ =
      typeof activePad.axes?.[1] === 'number' && Number.isFinite(activePad.axes[1])
        ? sanitizeAxis(-activePad.axes[1])
        : 0;
    const stickMag = Math.hypot(rawStickX, rawStickZ);
    let moveX = 0;
    let moveZ = 0;
    if (stickMag >= GAMEPAD_STICK_DEADZONE) {
      const scaledMag = Math.min(
        1,
        (stickMag - GAMEPAD_STICK_DEADZONE) / (1 - GAMEPAD_STICK_DEADZONE),
      );
      moveX = (rawStickX / stickMag) * scaledMag;
      moveZ = (rawStickZ / stickMag) * scaledMag;
    }

    // 十字键 D-pad (12: Up, 13: Down, 14: Left, 15: Right)
    if (isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_DPAD_UP)) moveZ += 1;
    if (isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_DPAD_DOWN)) moveZ -= 1;
    if (isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_DPAD_LEFT)) moveX -= 1;
    if (isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_DPAD_RIGHT)) moveX += 1;

    const combinedLen = Math.hypot(moveX, moveZ);
    if (combinedLen > 1) {
      moveX /= combinedLen;
      moveZ /= combinedLen;
    }
    this.gamepadMoveX = Math.abs(moveX) < 1e-4 ? 0 : moveX;
    this.gamepadMoveZ = Math.abs(moveZ) < 1e-4 ? 0 : moveZ;

    // A / Cross (0) 上升沿跳跃
    const jumpNow = isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_JUMP);
    if (captureJump && jumpNow && !this.gamepadJumpHeld) {
      this.jumpEdgePending = true;
    }
    this.gamepadJumpHeld = jumpNow;

    // X / Square (2) 上升沿能量冲刺
    const dashNow = isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_DASH);
    if (captureDash && dashNow && !this.gamepadDashHeld) {
      this.dashEdgePending = true;
    }
    this.gamepadDashHeld = dashNow;

    // Start (9) 上升沿暂停/恢复，B/Select (1/8) 上升沿快捷重开
    const startNow = isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_START);
    const startTriggered = startNow && !this.gamepadStartHeld;
    this.gamepadStartHeld = startNow;

    const restartNow =
      isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_RESTART_ALT) ||
      isGamepadButtonPressed(activePad, GAMEPAD_BUTTON_SELECT);
    const restartTriggered = restartNow && !this.gamepadRestartHeld;
    this.gamepadRestartHeld = restartNow;

    if (triggerActions) {
      if (startTriggered) {
        this.gamepadCallbacks.onTogglePause?.();
      } else if (restartTriggered) {
        this.gamepadCallbacks.onRestart?.();
      }
    }

    return true;
  }

  public setKeyState(code: string, pressed: boolean, isRepeat = false): void {
    if (pressed) {
      const wasDown = this.pressedCodes.has(code);
      this.pressedCodes.add(code);
      if (JUMP_KEYS.has(code) && !wasDown && !isRepeat) {
        this.jumpEdgePending = true;
      }
      if (DASH_KEYS.has(code) && !wasDown && !isRepeat) {
        this.dashEdgePending = true;
      }
    } else {
      this.pressedCodes.delete(code);
    }
  }

  public setTouchMove(x: number, z: number): void {
    this.rawTouchMoveX = sanitizeAxis(x);
    this.rawTouchMoveZ = sanitizeAxis(z);
    this.recomputeTouchMove();
  }

  public setTouchJump(pressed: boolean): void {
    if (pressed && !this.touchJumpHeld) {
      this.jumpEdgePending = true;
    }
    this.touchJumpHeld = pressed;
  }

  public setTouchDash(pressed: boolean): void {
    if (pressed && !this.touchDashHeld) {
      this.dashEdgePending = true;
    }
    this.touchDashHeld = pressed;
  }

  public clear(): void {
    this.pressedCodes.clear();
    this.rawTouchMoveX = 0;
    this.rawTouchMoveZ = 0;
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchJumpHeld = false;
    this.touchDashHeld = false;
    this.gamepadMoveX = 0;
    this.gamepadMoveZ = 0;
    this.jumpEdgePending = false;
    this.dashEdgePending = false;
  }

  public peekFrame(): InputFrame {
    const { x, z } = this.computeNormalizedAxes();
    return this.dashEdgePending
      ? {
          x,
          z,
          jumpPressed: this.jumpEdgePending,
          dashPressed: true,
        }
      : {
          x,
          z,
          jumpPressed: this.jumpEdgePending,
        };
  }

  public sampleFrame(): InputFrame {
    this.pollGamepad({ triggerActions: true, captureJump: true, captureDash: true });
    const { x, z } = this.computeNormalizedAxes();
    const jumpPressed = this.jumpEdgePending;
    const dashPressed = this.dashEdgePending;
    this.jumpEdgePending = false;
    this.dashEdgePending = false;
    return dashPressed ? { x, z, jumpPressed, dashPressed: true } : { x, z, jumpPressed };
  }

  private recomputeTouchMove(): void {
    const rawMag = Math.hypot(this.rawTouchMoveX, this.rawTouchMoveZ);
    if (rawMag < JOYSTICK_DEADZONE) {
      this.touchMoveX = 0;
      this.touchMoveZ = 0;
      return;
    }

    const scaledX = this.rawTouchMoveX * this.touchSensitivity;
    const scaledZ = this.rawTouchMoveZ * this.touchSensitivity;
    const scaledMag = Math.hypot(scaledX, scaledZ);
    if (scaledMag > 1) {
      this.touchMoveX = scaledX / scaledMag;
      this.touchMoveZ = scaledZ / scaledMag;
      return;
    }
    this.touchMoveX = scaledX;
    this.touchMoveZ = scaledZ;
  }

  private readGamepads(): ReadonlyArray<Gamepad | null> {
    try {
      const list = this.gamepadProvider
        ? this.gamepadProvider()
        : typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
          ? navigator.getGamepads()
          : null;
      if (!list || typeof list.length !== 'number') {
        return [];
      }
      const pads: Array<Gamepad | null> = [];
      for (let i = 0; i < list.length; i += 1) {
        pads.push(list[i] ?? null);
      }
      return pads;
    } catch {
      return [];
    }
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

    let x = keyX + this.touchMoveX + this.gamepadMoveX;
    let z = keyZ + this.touchMoveZ + this.gamepadMoveZ;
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
