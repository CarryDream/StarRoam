import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { STYLE_VERSION } from '@/game/contracts';

describe('App (P0 Shell)', () => {
  it('renders brand header, canvas host, and style version badge', () => {
    render(<App />);

    expect(screen.getByText('STARROAM')).toBeInTheDocument();
    expect(screen.getByTestId('game-canvas')).toBeInTheDocument();
    expect(screen.getByText(`Style v${STYLE_VERSION}`)).toBeInTheDocument();
    expect(screen.getByText('轨道宿主容器已初始化')).toBeInTheDocument();
  });

  it('allows toggling reduced motion and panel visibility', () => {
    render(<App />);

    const motionBtn = screen.getByRole('button', { name: /动态效果：/ });
    const initialPressed = motionBtn.getAttribute('aria-pressed');
    fireEvent.click(motionBtn);
    expect(motionBtn.getAttribute('aria-pressed')).not.toBe(initialPressed);

    const hidePanelBtn = screen.getByRole('button', { name: '隐藏面板' });
    fireEvent.click(hidePanelBtn);
    expect(screen.queryByText('轨道宿主容器已初始化')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '显示面板' }));
    expect(screen.getByText('轨道宿主容器已初始化')).toBeInTheDocument();
  });
});
