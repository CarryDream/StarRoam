export interface CompatibilityFallbackProps {
  capabilities: {
    webgl2: boolean;
    wasm: boolean;
  };
  onRecheck: () => void;
}

export function CompatibilityFallback({
  capabilities,
  onRecheck,
}: CompatibilityFallbackProps) {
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
        <span>运行环境兼容性检测未通过</span>
      </div>

      <h1 className="sr-compat-title">当前浏览器环境不支持 3D 物理运行</h1>
      <p className="sr-compat-subtitle">
        StarRoam 星球漫游需要同时具备 WebGL2 图形上下文与 WebAssembly（Havok 物理引擎）支持，已阻止不完整初始化以避免画布崩溃。
      </p>

      <div className="sr-compat-status-list" aria-label="运行环境能力状态">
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
            WebGL2：{capabilities.webgl2 ? '支持' : '不支持'}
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
            WebAssembly：{capabilities.wasm ? '支持' : '不支持'}
          </span>
        </div>
      </div>

      <div className="sr-compat-tips">
        <h2 className="sr-compat-tips-title">排查建议</h2>
        <ul className="sr-compat-tips-list">
          <li>开启硬件加速：在浏览器设置 → 系统设置中启用“使用图形加速 / 硬件加速”并重启浏览器。</li>
          <li>更新至最新版 Chrome / Edge / Safari 浏览器，确保显卡驱动处于可用状态。</li>
          <li>关闭禁用 WebGL 或拦截 WebAssembly 的浏览器扩展与隐私防护策略后重试。</li>
        </ul>
      </div>

      <div className="sr-compat-actions">
        <button
          type="button"
          className="sr-btn sr-btn-primary sr-compat-recheck-btn"
          data-testid="compat-recheck-btn"
          onClick={onRecheck}
        >
          重新检测环境
        </button>
      </div>
    </section>
  );
}
