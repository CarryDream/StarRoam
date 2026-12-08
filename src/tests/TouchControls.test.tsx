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

    // 中心为 (160, 160)，向上拖 44px -> 向前 z = +1
    fireEvent.pointerDown(joystick, { pointerId: 1, clientX: 160, clientY: 116 });
    expect(onMove).toHaveBeenLastCalledWith(0, 1);

    // 向右拖 44px -> 向右 x = +1
    fireEvent.pointerMove(joystick, { pointerId: 1, clientX: 204, clientY: 160 });
    expect(onMove).toHaveBeenLastCalledWith(1, 0);

    fireEvent.pointerUp(joystick, { pointerId: 1, clientX: 204, clientY: 160 });
    expect(onMove).toHaveBeenLastCalledWith(0, 0);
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
