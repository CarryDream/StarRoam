import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '@/app/components/ErrorBoundary';

function FaultyComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Simulated WebGL host failure');
  }
  return <div data-testid="healthy-child">Canvas Ready</div>;
}

describe('ErrorBoundary', () => {
  it('renders children normally when no error is thrown', () => {
    render(
      <ErrorBoundary>
        <FaultyComponent shouldThrow={false} />
      </ErrorBoundary>,
    );

    expect(screen.getByTestId('healthy-child')).toHaveTextContent('Canvas Ready');
  });

  it('catches render errors and recovers after reset', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onReset = vi.fn();

    let shouldThrow = true;
    function ToggleableFault() {
      return <FaultyComponent shouldThrow={shouldThrow} />;
    }

    const { rerender } = render(
      <ErrorBoundary onReset={onReset}>
        <ToggleableFault />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('error-boundary-message')).toHaveTextContent(
      'Simulated WebGL host failure',
    );

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: '重试恢复' }));
    rerender(
      <ErrorBoundary onReset={onReset}>
        <ToggleableFault />
      </ErrorBoundary>,
    );

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('healthy-child')).toHaveTextContent('Canvas Ready');

    consoleErrorSpy.mockRestore();
  });
});
