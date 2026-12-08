import { useEffect, useState } from 'react';
import { STYLE_VERSION } from '@/game/contracts';
import { CanvasHost } from '@/app/components/CanvasHost';
import { detectRuntimeCapabilities } from '@/app/utils/runtimeCapabilities';
import { useAppStore } from '@/store/useAppStore';

const ROADMAP_STAGES = [
  { id: 'P0', label: '工程初始化', active: true },
  { id: 'P1', label: '引擎与物理', active: false },
  { id: 'P2', label: '操作与手感', active: false },
  { id: 'P3', label: '首关配置', active: false },
  { id: 'P4', label: '计分与HUD', active: false },
  { id: 'P5', label: '视觉打磨', active: false },
] as const;

export function GamePage() {
  const [overlayVisible, setOverlayVisible] = useState(true);
  const capabilities = useAppStore((state) => state.capabilities);
  const canvasSize = useAppStore((state) => state.canvasSize);
  const reducedMotion = useAppStore((state) => state.reducedMotion);
  const setCapabilities = useAppStore((state) => state.setCapabilities);
  const setReducedMotion = useAppStore((state) => state.setReducedMotion);

  useEffect(() => {
    setCapabilities(detectRuntimeCapabilities());
  }, [setCapabilities]);

  return (
    <main
      className="sr-viewport"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <CanvasHost />

      <div className="sr-hud-layer">
        <header className="sr-topbar">
          <div className="sr-brand">
            <span className="sr-brand-orb" aria-hidden="true" />
            <div className="sr-brand-text">
              <span className="sr-brand-name">STARROAM</span>
              <span className="sr-brand-sub">星球漫游 · 星际启航</span>
            </div>
            <span className="sr-stage-pill">P0 · 基础设施就绪</span>
          </div>

          <div className="sr-topbar-controls">
            <span className="sr-meta-chip" title="视觉风格基准版本">
              Style v{STYLE_VERSION}
            </span>
            <button
              type="button"
              className="sr-toggle-btn"
              aria-pressed={reducedMotion}
              onClick={() => setReducedMotion(!reducedMotion)}
            >
              {reducedMotion ? '动态效果：已减弱' : '动态效果：标准'}
            </button>
            <button
              type="button"
              className="sr-toggle-btn"
              aria-pressed={!overlayVisible}
              onClick={() => setOverlayVisible((prev) => !prev)}
            >
              {overlayVisible ? '隐藏面板' : '显示面板'}
            </button>
          </div>
        </header>

        {overlayVisible && (
          <section className="sr-center-card" aria-label="P0 运行状态说明">
            <div className="sr-card-eyebrow">
              <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
              <span>CANVAS HOST ONLINE</span>
            </div>

            <h1 className="sr-card-title">轨道宿主容器已初始化</h1>
            <p className="sr-card-desc">
              当前处于 P0 工程初始化阶段：React 宿主、单 Canvas 生命周期容器、ErrorBoundary、
              架构依赖门禁与美术资产清单已就绪。Babylon.js 渲染与 Havok 物理引擎将在 P1 阶段接入。
            </p>

            <dl className="sr-status-grid">
              <div className="sr-status-item">
                <dt>WebGL2 支持</dt>
                <dd
                  className={
                    capabilities.webgl2 ? 'sr-value-safe' : 'sr-value-warn'
                  }
                >
                  {capabilities.webgl2 ? '✓ 可用' : '⚠ 未检测到上下文'}
                </dd>
              </div>
              <div className="sr-status-item">
                <dt>WebAssembly</dt>
                <dd
                  className={
                    capabilities.wasm ? 'sr-value-safe' : 'sr-value-danger'
                  }
                >
                  {capabilities.wasm ? '✓ 可用' : '✕ 不支持'}
                </dd>
              </div>
              <div className="sr-status-item">
                <dt>画布容器尺寸</dt>
                <dd>
                  {canvasSize.width > 0 && canvasSize.height > 0
                    ? `${canvasSize.width} × ${canvasSize.height} px`
                    : '自适应视口'}
                </dd>
              </div>
              <div className="sr-status-item">
                <dt>主视觉基准</dt>
                <dd>星际启航 · Style v{STYLE_VERSION}</dd>
              </div>
            </dl>
          </section>
        )}

        <footer className="sr-bottombar" aria-label="阶段进度概览">
          <ol className="sr-stage-track">
            {ROADMAP_STAGES.map((stage) => (
              <li
                key={stage.id}
                className={
                  stage.active
                    ? 'sr-stage-step sr-stage-step-active'
                    : 'sr-stage-step'
                }
              >
                <span className="sr-stage-id">{stage.id}</span>
                <span className="sr-stage-label">{stage.label}</span>
              </li>
            ))}
          </ol>
        </footer>
      </div>
    </main>
  );
}
