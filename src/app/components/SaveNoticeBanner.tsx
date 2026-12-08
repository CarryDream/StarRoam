import type { Locale } from '@/game/contracts';
import { getUiText } from '@/app/i18n/translations';

export interface SaveNoticeBannerProps {
  notice: string | null;
  tone?: 'warning' | 'info';
  locale?: Locale;
  onDismiss: () => void;
}

/**
 * 存档异常 / 存储配额双编码提示条（色彩 + SVG 图标 + 明确说明 + 关闭按钮）
 */
export function SaveNoticeBanner({
  notice,
  tone = 'warning',
  locale = 'zh-CN',
  onDismiss,
}: SaveNoticeBannerProps) {
  if (!notice) {
    return null;
  }

  const t = getUiText(locale);
  const isWarning = tone === 'warning';

  return (
    <div className="sr-save-notice-wrap">
      <aside
        className={`sr-save-notice ${isWarning ? 'sr-save-notice-warning' : 'sr-save-notice-info'}`}
        data-testid="save-notice-banner"
        data-tone={tone}
        role="status"
        aria-live="polite"
      >
        <span className="sr-save-notice-icon" aria-hidden="true">
          {isWarning ? (
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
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
          ) : (
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          )}
        </span>
        <div className="sr-save-notice-body">
          <span className="sr-save-notice-tag">
            {isWarning ? t.saveNotice.warningTag : t.saveNotice.infoTag}
          </span>
          <p className="sr-save-notice-text">{notice}</p>
        </div>
        <button
          type="button"
          className="sr-toggle-btn sr-btn-compact sr-save-notice-close"
          data-testid="dismiss-save-notice-btn"
          aria-label={t.saveNotice.closeAria}
          onClick={onDismiss}
        >
          {t.saveNotice.dismissBtn}
        </button>
      </aside>
    </div>
  );
}
