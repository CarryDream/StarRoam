import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_LEVEL_ID } from '@/content/levels';
import {
  STYLE_VERSION,
  type Phase,
  type SessionDiagnostics,
  type StarRoamSession,
  type WorldLifecycleCounters,
} from '@/game/contracts';
import { createGameSession, getWorldLifecycleCounters } from '@/game/core';
import { CanvasHost } from '@/app/components/CanvasHost';
import { TouchControls } from '@/app/components/TouchControls';
import { detectRuntimeCapabilities } from '@/app/utils/runtimeCapabilities';
import { useAppStore } from '@/store/useAppStore';

export type SessionFactory = (canvas: HTMLCanvasElement) => StarRoamSession;

export interface GamePageProps {
  sessionFactory?: SessionFactory;
  defaultLevelId?: string;
  autoStart?: boolean;
}

interface ReadonlyDiagnosticsWindow extends Window {
  __STARROAM_READONLY_DIAGNOSTICS__?: () => {
    mounted: boolean;
    session: SessionDiagnostics | null;
    lifecycle: WorldLifecycleCounters;
  };
}

const PHASE_LABELS: Record<Phase, string> = {
  loading: '正在初始化引擎与物理…',
  ready: '已就绪',
  playing: '物理模拟运行中',
  paused: '已暂停',
  failed: '初始化失败',
  completed: '已完成',
  disposed: '引擎已销毁',
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchPoints = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  return coarsePointer || touchPoints || 'ontouchstart' in window;
}

function formatElapsedTime(elapsedMs: number): string {
  const safeMs = Math.max(0, elapsedMs);
  const totalTenths = Math.floor(safeMs / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function GamePage({
  sessionFactory = createGameSession,
  defaultLevelId = DEFAULT_LEVEL_ID,
  autoStart = true,
}: GamePageProps) {
  const [canvasMounted, setCanvasMounted] = useState(true);
  const [touchVisible, setTouchVisible] = useState<boolean>(() => detectTouchDevice());
  const sessionRef = useRef<StarRoamSession | null>(null);

  const phase = useAppStore((state) => state.phase);
  const elapsedMs = useAppStore((state) => state.elapsedMs);
  const errorMessage = useAppStore((state) => state.errorMessage);
  const levelProgress = useAppStore((state) => state.levelProgress);
  const landingCount = useAppStore((state) => state.landingCount);
  const jumpCount = useAppStore((state) => state.jumpCount);
  const respawnCount = useAppStore((state) => state.respawnCount);
  const reducedMotion = useAppStore((state) => state.reducedMotion);
  const setCapabilities = useAppStore((state) => state.setCapabilities);
  const setReducedMotion = useAppStore((state) => state.setReducedMotion);
  const applySessionSnapshot = useAppStore((state) => state.applySessionSnapshot);
  const recordLanding = useAppStore((state) => state.recordLanding);
  const recordJump = useAppStore((state) => state.recordJump);
  const recordRespawn = useAppStore((state) => state.recordRespawn);
  const resetTelemetryMetrics = useAppStore((state) => state.resetTelemetryMetrics);

  useEffect(() => {
    setCapabilities(detectRuntimeCapabilities());
  }, [setCapabilities]);

  useEffect(() => {
    const diagWindow = window as ReadonlyDiagnosticsWindow;
    diagWindow.__STARROAM_READONLY_DIAGNOSTICS__ = () => ({
      mounted: sessionRef.current !== null,
      session: sessionRef.current ? sessionRef.current.getDiagnostics() : null,
      lifecycle: getWorldLifecycleCounters(),
    });
    return () => {
      delete diagWindow.__STARROAM_READONLY_DIAGNOSTICS__;
    };
  }, []);

  const handleCanvasReady = useCallback(
    (canvas: HTMLCanvasElement) => {
      const session = sessionFactory(canvas);
      sessionRef.current = session;
      resetTelemetryMetrics();

      const unsubscribeSnapshot = session.subscribeSnapshot((snapshot) => {
        applySessionSnapshot(snapshot);
      });
      const unsubscribeLanding = session.events.on('player:land', ({ impact }) => {
        recordLanding(impact);
      });
      const unsubscribeJump = session.events.on('player:jump', () => {
        recordJump();
      });
      const unsubscribeRespawn = session.events.on('player:respawned', ({ respawnCount: count }) => {
        recordRespawn(count);
      });

      let cancelled = false;
      void session.load(defaultLevelId).then(() => {
        if (!cancelled && autoStart && session.getPhase() === 'ready') {
          session.start();
        }
      });

      return () => {
        cancelled = true;
        unsubscribeRespawn();
        unsubscribeJump();
        unsubscribeLanding();
        session.dispose();
        unsubscribeSnapshot();
        if (sessionRef.current === session) {
          sessionRef.current = null;
        }
      };
    },
    [
      applySessionSnapshot,
      autoStart,
      defaultLevelId,
      recordJump,
      recordLanding,
      recordRespawn,
      resetTelemetryMetrics,
      sessionFactory,
    ],
  );

  const handleTouchMove = useCallback((x: number, z: number) => {
    sessionRef.current?.setTouchMove(x, z);
  }, []);

  const handleTouchJump = useCallback((pressed: boolean) => {
    sessionRef.current?.setTouchJump(pressed);
  }, []);

  const handleTogglePause = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur();
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    if (phase === 'playing') {
      session.pause();
    } else if (phase === 'paused') {
      session.resume();
    } else if (phase === 'ready') {
      session.start();
    }
  };

  const handleRestart = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur();
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    resetTelemetryMetrics();
    void session.restart();
  };

  const handleRetry = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur();
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    resetTelemetryMetrics();
    void session.retry().then(() => {
      if (autoStart && session.getPhase() === 'ready') {
        session.start();
      }
    });
  };

  const handleToggleEngineMount = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur();
    setCanvasMounted((prev) => {
      const next = !prev;
      if (!next) {
        resetTelemetryMetrics();
      }
      return next;
    });
  };

  const statusToneClass =
    phase === 'playing' || phase === 'ready' || phase === 'completed'
      ? 'sr-status-pill-safe'
      : phase === 'failed'
        ? 'sr-status-pill-danger'
        : 'sr-status-pill-neutral';

  const touchDisabled = !canvasMounted || phase !== 'playing';

  return (
    <main
      className="sr-viewport"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-phase={canvasMounted ? phase : 'disposed'}
    >
      {canvasMounted ? (
        <CanvasHost onCanvasReady={handleCanvasReady} />
      ) : (
        <div className="sr-canvas-unmounted" data-testid="canvas-unmounted" />
      )}

      <div className="sr-hud-layer">
        <header className="sr-topbar">
          <div className="sr-brand">
            <span className="sr-brand-orb" aria-hidden="true" />
            <div className="sr-brand-text">
              <span className="sr-brand-name">STARROAM</span>
              <span className="sr-brand-sub">
                星球漫游 · {levelProgress ? levelProgress.levelName : '星际启航'}
              </span>
            </div>
            <span className={`sr-stage-pill ${statusToneClass}`} data-testid="session-phase-badge">
              P3 · {canvasMounted ? PHASE_LABELS[phase] : PHASE_LABELS.disposed}
            </span>
          </div>

          <div className="sr-topbar-controls">
            <span className="sr-meta-chip" data-testid="session-timer" title="游戏模拟时钟 (10Hz)">
              {formatElapsedTime(elapsedMs)}
            </span>
            {levelProgress && (
              <span className="sr-meta-chip sr-chip-reward" data-testid="coin-counter" title="已收集金币">
                ★ {levelProgress.collectedCoins} / {levelProgress.totalCoins}
              </span>
            )}
            {levelProgress?.activeCheckpointId && (
              <span className="sr-meta-chip sr-chip-safe" data-testid="checkpoint-badge" title="已激活检查点">
                ✓ 检查点
              </span>
            )}
            <span className="sr-meta-chip" data-testid="landing-counter" title="着陆碰撞事件计数">
              着陆 {landingCount}
            </span>
            <span className="sr-meta-chip" data-testid="jump-counter" title="跳跃事件计数">
              跳跃 {jumpCount}
            </span>
            <span className="sr-meta-chip" data-testid="respawn-counter" title="跌落重生计数">
              重生 {respawnCount}
            </span>
            <span className="sr-meta-chip" title="视觉风格基准版本">
              Style v{STYLE_VERSION}
            </span>
            <button
              type="button"
              className="sr-toggle-btn"
              data-testid="toggle-touch-btn"
              aria-pressed={touchVisible}
              onClick={(event) => {
                event.currentTarget.blur();
                setTouchVisible((prev) => !prev);
              }}
            >
              {touchVisible ? '触控：显示' : '触控：隐藏'}
            </button>
            <button
              type="button"
              className="sr-toggle-btn"
              aria-pressed={reducedMotion}
              onClick={(event) => {
                event.currentTarget.blur();
                setReducedMotion(!reducedMotion);
              }}
            >
              {reducedMotion ? '动态效果：已减弱' : '动态效果：标准'}
            </button>
          </div>
        </header>

        {canvasMounted && phase === 'loading' && (
          <section className="sr-center-card sr-compact-card" aria-live="polite">
            <div className="sr-card-eyebrow">
              <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
              <span>INITIALIZING BABYLON + HAVOK</span>
            </div>
            <h1 className="sr-card-title">正在装载物理与轨道场景</h1>
            <p className="sr-card-desc">
              正在初始化 WebGL 引擎与 Havok Physics V2 WASM 模块，完成后可使用 WASD/方向键与空格或触屏操控能量球。
            </p>
          </section>
        )}

        {canvasMounted && phase === 'failed' && (
          <section
            className="sr-error-card sr-center-overlay-error"
            role="alert"
            aria-live="assertive"
            data-testid="engine-error-panel"
          >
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
              <span>物理 / 渲染初始化失败 · 未降级</span>
            </div>
            <h1 className="sr-error-title">无法启动 3D 物理引擎</h1>
            <p className="sr-error-message">
              StarRoam 需要 WebGL2 与 Havok WASM 物理运行时才能正常游玩，系统不会静默降级为无物理模式。
            </p>
            <pre className="sr-error-detail" data-testid="engine-error-message">
              {errorMessage ?? '未知初始化错误'}
            </pre>
            <div className="sr-error-actions">
              <button
                type="button"
                className="sr-btn sr-btn-primary"
                onClick={handleRetry}
              >
                重试初始化
              </button>
              <button
                type="button"
                className="sr-btn sr-btn-secondary"
                onClick={handleToggleEngineMount}
              >
                退出画布
              </button>
            </div>
          </section>
        )}

        {canvasMounted && phase === 'completed' && levelProgress && (
          <section
            className="sr-center-card sr-compact-card sr-complete-card"
            data-testid="level-complete-panel"
            aria-live="polite"
          >
            <div className="sr-card-eyebrow">
              <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
              <span>PORTAL REACHED · LEVEL COMPLETE</span>
            </div>
            <h1 className="sr-card-title">关卡通关 · {levelProgress.levelName}</h1>
            <dl className="sr-status-grid">
              <div className="sr-status-item">
                <dt>用时</dt>
                <dd>{formatElapsedTime(elapsedMs)}</dd>
              </div>
              <div className="sr-status-item">
                <dt>金币收集</dt>
                <dd className="sr-value-warn">
                  ★ {levelProgress.collectedCoins} / {levelProgress.totalCoins}
                </dd>
              </div>
              <div className="sr-status-item">
                <dt>基础得分</dt>
                <dd>{levelProgress.rawScore}</dd>
              </div>
              <div className="sr-status-item">
                <dt>死亡次数</dt>
                <dd>{levelProgress.deaths}</dd>
              </div>
            </dl>
            <div className="sr-error-actions sr-complete-actions">
              <button
                type="button"
                className="sr-btn sr-btn-primary"
                onClick={handleRestart}
              >
                再玩一次
              </button>
            </div>
          </section>
        )}

        {!canvasMounted && (
          <section className="sr-center-card sr-compact-card" data-testid="engine-exited-panel">
            <div className="sr-card-eyebrow">
              <span className="sr-status-dot sr-status-dot-neutral" aria-hidden="true" />
              <span>SESSION DISPOSED</span>
            </div>
            <h1 className="sr-card-title">引擎会话已完整销毁</h1>
            <p className="sr-card-desc">
              Canvas 宿主、渲染循环、物理刚体与输入监听器已全部释放。点击下方按钮重新进入 3D 轨道场景。
            </p>
            <div className="sr-error-actions">
              <button
                type="button"
                className="sr-btn sr-btn-primary"
                onClick={handleToggleEngineMount}
              >
                进入轨道场景
              </button>
            </div>
          </section>
        )}

        <TouchControls
          visible={touchVisible && canvasMounted && phase !== 'failed'}
          disabled={touchDisabled}
          onMove={handleTouchMove}
          onJumpChange={handleTouchJump}
        />

        <footer className="sr-bottombar" aria-label="游戏控制栏">
          <div className="sr-control-bar">
            <button
              type="button"
              className="sr-btn sr-btn-primary sr-btn-sm"
              disabled={!canvasMounted || (phase !== 'playing' && phase !== 'paused' && phase !== 'ready')}
              onClick={handleTogglePause}
            >
              {phase === 'playing' ? '暂停' : phase === 'paused' ? '继续' : '开始'}
            </button>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm"
              disabled={!canvasMounted || phase === 'loading' || phase === 'disposed'}
              onClick={handleRestart}
            >
              重新下落
            </button>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm"
              data-testid="toggle-engine-mount-btn"
              onClick={handleToggleEngineMount}
            >
              {canvasMounted ? '退出引擎' : '进入引擎'}
            </button>
            <span className="sr-control-hint" aria-label="键位提示">
              WASD / 方向键移动 · Space 跳跃
            </span>
          </div>
        </footer>
      </div>
    </main>
  );
}
