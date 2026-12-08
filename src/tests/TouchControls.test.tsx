import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TouchControls } from '@/app/components/TouchControls';

describe('TouchControls', () => {
  it('converts joystick drag into normalized (x, z) axes and resets on release', () => {
    const onMove = vi.fn();
    const onJumpChange = vi.fn();

    render(
      <TouchControls
        visible
        disabled={false}
        onMove={onMove}
        onJumpChange={onJumpChange}
      />,
    );

    const joystick = screen.getByTestId('touch-joystick');
    vi.spyOn(joystick, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 100,
      width: 120,
      height: 120,
      right: 220,
      bottom: 220,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });

    // 中心为 (160, 160)，向上拖 44px -> 向前 z = +1，方向角 0°
    fireEvent.pointerDown(joystick, { pointerId: 1, clientX: 160, clientY: 116 });
    expect(onMove).toHaveBeenLastCalledWith(0, 1);
    expect(joystick.dataset.moving).toBe('true');
    expect(joystick.dataset.directionAngle).toBe('0');

    // 向右拖 44px -> 向右 x = +1，方向角 90°
    fireEvent.pointerMove(joystick, { pointerId: 1, clientX: 204, clientY: 160 });
    expect(onMove).toHaveBeenLastCalledWith(1, 0);
    expect(joystick.dataset.directionAngle).toBe('90');

    fireEvent.pointerUp(joystick, { pointerId: 1, clientX: 204, clientY: 160 });
    expect(onMove).toHaveBeenLastCalledWith(0, 0);
    expect(joystick.dataset.moving).toBe('false');
  });

  it('automatically tracks ball rolling direction on knob and directional arc when not dragging', () => {
    const onMove = vi.fn();
    const onJumpChange = vi.fn();
    let sample = { inputX: 0, inputZ: 0, velX: 0, velZ: 6.5 };

    const rafQueue: FrameRequestCallback[] = [];
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    try {
      const { unmount } = render(
        <TouchControls
          visible
          disabled={false}
          reducedMotion
          readMotion={() => sample}
          onMove={onMove}
          onJumpChange={onJumpChange}
        />,
      );

      const joystick = screen.getByTestId('touch-joystick');
      const knob = screen.getByTestId('touch-joystick-knob');
      const direction = screen.getByTestId('touch-joystick-direction');

      const stepFrame = (timeMs: number) => {
        const cb = rafQueue.shift();
        cb?.(timeMs);
      };

      // 1. 向前 (+Z) 滚动：旋钮向上偏移 (-Y)，外圈方向指针指向 0°
      stepFrame(16);
      expect(joystick.dataset.moving).toBe('true');
      expect(joystick.dataset.directionAngle).toBe('0');
      expect(knob.style.transform).toMatch(/translate3d\(0(?:\.0)?px, -/);
      expect(Number(direction.style.opacity)).toBeGreaterThan(0.5);

      // 2. 向右前方 (+X, +Z) 斜向滚动：方向指针同步偏转至 45°
      sample = { inputX: 0.7, inputZ: 0.7, velX: 5, velZ: 5 };
      stepFrame(32);
      expect(joystick.dataset.directionAngle).toBe('45');
      expect(direction.style.transform).toMatch(/rotate\(45(?:\.0)?deg\)/);

      // 3. 向左 (-X) 滚动：方向指针同步偏转至 -90°
      sample = { inputX: -1, inputZ: 0, velX: -6, velZ: 0 };
      stepFrame(48);
      expect(joystick.dataset.directionAngle).toBe('-90');
      expect(direction.style.transform).toMatch(/rotate\(-90(?:\.0)?deg\)/);

      // 4. 球体停稳后自动回中并隐去方向弧光
      sample = { inputX: 0, inputZ: 0, velX: 0, velZ: 0 };
      stepFrame(64);
      expect(joystick.dataset.moving).toBe('false');
      expect(knob.style.transform).toBe('translate3d(0px, 0px, 0px)');
      expect(direction.style.opacity).toBe('0');

      unmount();
      expect(cancelSpy).toHaveBeenCalled();
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });

  it('bounces the right-side JUMP button upward in sync with Space jump and airborne arc', () => {
    const onMove = vi.fn();
    const onJumpChange = vi.fn();
    let sample = {
      inputX: 0,
      inputZ: 0,
      velX: 0,
      velZ: 0,
      velY: 0,
      jumpPressed: false,
      grounded: true,
    };

    const rafQueue: FrameRequestCallback[] = [];
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    try {
      const { unmount } = render(
        <TouchControls
          visible
          disabled={false}
          reducedMotion={false}
          readMotion={() => sample}
          onMove={onMove}
          onJumpChange={onJumpChange}
        />,
      );

      const jumpBtn = screen.getByTestId('touch-jump-btn');
      const stepFrame = (timeMs: number) => {
        const cb = rafQueue.shift();
        cb?.(timeMs);
      };

      // 静止触地态
      stepFrame(16);
      expect(jumpBtn.dataset.jumping).toBe('false');
      expect(Number(jumpBtn.dataset.jumpLift)).toBe(0);

      // 按下空格并起跳升空：右侧 JUMP 键向上弹起并点亮
      sample = {
        inputX: 0,
        inputZ: 1,
        velX: 0,
        velZ: 5,
        velY: 4.8,
        jumpPressed: true,
        grounded: false,
      };
      stepFrame(32);
      stepFrame(48);
      expect(jumpBtn.dataset.jumping).toBe('true');
      expect(Number(jumpBtn.dataset.jumpLift)).toBeGreaterThanOrEqual(10);
      expect(jumpBtn.style.transform).toMatch(/translate3d\(0px, -\d/);

      // 落地后回落复位
      sample = {
        inputX: 0,
        inputZ: 0,
        velX: 0,
        velZ: 0,
        velY: 0,
        jumpPressed: false,
        grounded: true,
      };
      for (let i = 0; i < 20; i += 1) {
        stepFrame(80 + i * 24);
      }
      expect(jumpBtn.dataset.jumping).toBe('false');
      expect(Number(jumpBtn.dataset.jumpLift)).toBe(0);

      unmount();
      expect(cancelSpy).toHaveBeenCalled();
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });

  it('triggers jump press and release independently and resets when disabled', () => {
    const onMove = vi.fn();
    const onJumpChange = vi.fn();

    const { rerender } = render(
      <TouchControls
        visible
        disabled={false}
        onMove={onMove}
        onJumpChange={onJumpChange}
      />,
    );

    const jumpBtn = screen.getByTestId('touch-jump-btn');
    fireEvent.pointerDown(jumpBtn, { pointerId: 2 });
    expect(onJumpChange).toHaveBeenLastCalledWith(true);

    // 暂停禁用时强制释放按住的跳跃状态
    rerender(
      <TouchControls visible disabled onMove={onMove} onJumpChange={onJumpChange} />,
    );
    expect(onJumpChange).toHaveBeenLastCalledWith(false);
  });
});
