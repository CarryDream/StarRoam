import { describe, expect, it } from 'vitest';
import { InputSystem } from '@/game/systems';

describe('InputSystem', () => {
  it('normalizes diagonal keyboard movement so length never exceeds 1', () => {
    const input = new InputSystem();
    input.setKeyState('KeyW', true);
    input.setKeyState('KeyD', true);

    const frame = input.sampleFrame();
    expect(frame.x).toBeCloseTo(Math.SQRT1_2, 4);
    expect(frame.z).toBeCloseTo(Math.SQRT1_2, 4);
    expect(Math.hypot(frame.x, frame.z)).toBeCloseTo(1, 5);
  });

  it('captures jump as a single rising-edge pulse and ignores key repeat', () => {
    const input = new InputSystem();
    input.setKeyState('Space', true, false);

    expect(input.sampleFrame().jumpPressed).toBe(true);
    // 已消费后即使继续按住或收到 repeat 事件也不重复触发
    expect(input.sampleFrame().jumpPressed).toBe(false);
    input.setKeyState('Space', true, true);
    expect(input.sampleFrame().jumpPressed).toBe(false);

    // 松开后再次按下才产生新起跳脉冲
    input.setKeyState('Space', false);
    input.setKeyState('Space', true, false);
    expect(input.sampleFrame().jumpPressed).toBe(true);
  });

  it('applies joystick deadzone, clamps magnitude, and clears state on window blur', () => {
    const input = new InputSystem();
    input.attach(window);
    expect(input.getAttachedListenerCount()).toBe(3);

    input.setTouchMove(0.03, 0.04);
    expect(input.peekFrame()).toEqual({ x: 0, z: 0, jumpPressed: false });

    input.setTouchMove(2, 2);
    const clamped = input.peekFrame();
    expect(Math.hypot(clamped.x, clamped.z)).toBeCloseTo(1, 5);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' }));
    input.setTouchJump(true);
    expect(input.peekFrame().jumpPressed).toBe(true);

    // 失焦立即清空全部键盘与触屏输入
    window.dispatchEvent(new Event('blur'));
    expect(input.sampleFrame()).toEqual({ x: 0, z: 0, jumpPressed: false });

    input.detach();
    expect(input.getAttachedListenerCount()).toBe(0);
  });
});
