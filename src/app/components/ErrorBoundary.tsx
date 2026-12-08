import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
  fallback?: (error: Error, reset: () => void) => ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[StarRoam ErrorBoundary]', error, errorInfo.componentStack);
  }

  private readonly handleReset = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  private readonly handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public override render(): ReactNode {
    if (!this.state.hasError || !this.state.error) {
      return this.props.children;
    }

    if (this.props.fallback) {
      return this.props.fallback(this.state.error, this.handleReset);
    }

    return (
      <div className="sr-error-screen" role="alert" aria-live="assertive">
        <div className="sr-error-card">
          <div className="sr-error-badge">
            <svg
              className="sr-icon-danger"
              viewBox="0 0 24 24"
              width="20"
              height="20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span>运行时异常 · 已安全隔离</span>
          </div>

          <h1 className="sr-error-title">轨道渲染视图发生中断</h1>
          <p className="sr-error-message">
            StarRoam 捕获到一个意外错误。你可以尝试重置当前画布容器，或刷新页面重新进入。
          </p>

          <pre className="sr-error-detail" data-testid="error-boundary-message">
            {this.state.error.message || '未知运行时错误'}
          </pre>

          <div className="sr-error-actions">
            <button
              type="button"
              className="sr-btn sr-btn-primary"
              onClick={this.handleReset}
            >
              重试恢复
            </button>
            <button
              type="button"
              className="sr-btn sr-btn-secondary"
              onClick={this.handleReload}
            >
              刷新页面
            </button>
          </div>
        </div>
      </div>
    );
  }
}
