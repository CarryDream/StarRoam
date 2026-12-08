import type { Locale } from '@/game/contracts';
import { getUiText } from '@/app/i18n/translations';

export interface CompatibilityFallbackProps {
  capabilities: {
    webgl2: boolean;
    wasm: boolean;
  };
  locale?: Locale;
  onRecheck: () => void;
}

export function CompatibilityFallback({
  capabilities,
  locale = 'zh-CN',
  onRecheck,
}: CompatibilityFallbackProps) {
  const t = getUiText(locale);

  return (
    <section
      className="sr-compat-panel"
      role="alert"
      aria-live="assertive"
      data-testid="compat-fallback-panel"
    >
      <div className="sr-compat-badge">
        <svg
          className="sr-compat-badge-icon"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <span>{t.compat.badge}</span>
      </div>

      <h1 className="sr-compat-title">{t.compat.title}</h1>
      <p className="sr-compat-subtitle">{t.compat.subtitle}</p>

      <div className="sr-compat-status-list" aria-label={t.compat.statusListAria}>
        <div
          className={`sr-compat-chip ${
            capabilities.webgl2 ? 'sr-compat-chip-supported' : 'sr-compat-chip-unsupported'
          }`}
          data-testid="compat-webgl2-status"
        >
          <span className="sr-compat-chip-indicator" aria-hidden="true">
            {capabilities.webgl2 ? '✓' : '✕'}
          </span>
          <span className="sr-compat-chip-text">
            {t.compat.webgl2Label}
            {capabilities.webgl2 ? t.compat.supported : t.compat.unsupported}
          </span>
        </div>

        <div
          className={`sr-compat-chip ${
            capabilities.wasm ? 'sr-compat-chip-supported' : 'sr-compat-chip-unsupported'
          }`}
          data-testid="compat-wasm-status"
        >
          <span className="sr-compat-chip-indicator" aria-hidden="true">
            {capabilities.wasm ? '✓' : '✕'}
          </span>
          <span className="sr-compat-chip-text">
            {t.compat.wasmLabel}
            {capabilities.wasm ? t.compat.supported : t.compat.unsupported}
          </span>
        </div>
      </div>

      <div className="sr-compat-tips">
        <h2 className="sr-compat-tips-title">{t.compat.tipsTitle}</h2>
        <ul className="sr-compat-tips-list">
          {t.compat.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </div>

      <div className="sr-compat-actions">
        <button
          type="button"
          className="sr-btn sr-btn-primary sr-compat-recheck-btn"
          data-testid="compat-recheck-btn"
          onClick={onRecheck}
        >
          {t.compat.recheckBtn}
        </button>
      </div>
    </section>
  );
}
