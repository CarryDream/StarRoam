import { useCallback, useState } from 'react';
import { CanvasHost } from '@/app/components/CanvasHost';
import { createAssetShowcase, type AssetShowcasePreset } from '@/game/core';

interface ShowcaseStatusWindow extends Window {
  __STARROAM_SHOWCASE_READY__?: {
    preset: AssetShowcasePreset;
    loadedAssets: number;
    meshCount: number;
  };
}

export interface AssetShowcasePageProps {
  preset: AssetShowcasePreset;
  onChangePreset?: (preset: AssetShowcasePreset) => void;
  onExit?: () => void;
}

const PRESET_TITLES: Record<AssetShowcasePreset, string> = {
  ball: '核心资产特写 · 主角能量球（光滑透明玻璃外壳 + 蜂窝结构 + 四芒星核心）',
  skins: '统一小球皮肤变体 · 6 款正式配色（复用同一 ball-core.glb）',
  board: '统一核心资产总览 · 12 项正式 GLB 同台米制比例与统一光照验收',
};

const PRESET_TABS: ReadonlyArray<{ id: AssetShowcasePreset; label: string }> = [
  { id: 'board', label: '12 项总览' },
  { id: 'ball', label: '主角球特写' },
  { id: 'skins', label: '6 款皮肤' },
];

export function AssetShowcasePage({ preset, onChangePreset, onExit }: AssetShowcasePageProps) {
  const [statusText, setStatusText] = useState('正在装载统一 GLB 核心资产与光照预设…');

  const handleCanvasReady = useCallback(
    (canvas: HTMLCanvasElement) => {
      const win = window as ShowcaseStatusWindow;
      delete win.__STARROAM_SHOWCASE_READY__;

      const handle = createAssetShowcase(canvas, preset);
      let cancelled = false;

      void handle.ready
        .then((stats) => {
          if (cancelled) {
            return;
          }
          win.__STARROAM_SHOWCASE_READY__ = {
            preset,
            loadedAssets: stats.loadedAssets,
            meshCount: stats.meshCount,
          };
          setStatusText(`Babylon.js 实机渲染就绪 · ${stats.loadedAssets} 实例 / ${stats.meshCount} 网格`);
        })
        .catch((err: unknown) => {
          if (cancelled) {
            return;
          }
          const msg = err instanceof Error ? err.message : String(err);
          setStatusText(`资产加载失败：${msg}`);
        });

      return () => {
        cancelled = true;
        delete win.__STARROAM_SHOWCASE_READY__;
        handle.dispose();
      };
    },
    [preset],
  );

  return (
    <main className="sr-viewport" data-showcase={preset}>
      <CanvasHost key={preset} onCanvasReady={handleCanvasReady} />
      <div className="sr-hud-layer">
        <header className="sr-topbar">
          <div className="sr-brand">
            <span className="sr-brand-orb" aria-hidden="true" />
            <div className="sr-brand-text">
              <span className="sr-brand-name">STARROAM ASSET VERIFICATION</span>
              <span className="sr-brand-sub">{PRESET_TITLES[preset]}</span>
            </div>
          </div>
          <div className="sr-topbar-controls">
            {onChangePreset &&
              PRESET_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`sr-toggle-btn ${preset === tab.id ? 'sr-toggle-btn-active' : ''}`}
                  data-testid={`showcase-tab-${tab.id}`}
                  aria-pressed={preset === tab.id}
                  onClick={() => {
                    setStatusText('正在切换固定相机验收视图…');
                    onChangePreset(tab.id);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            <span className="sr-meta-chip" data-testid="showcase-status">
              {statusText}
            </span>
            {onExit && (
              <button
                type="button"
                className="sr-btn sr-btn-secondary sr-btn-sm"
                data-testid="exit-showcase-btn"
                onClick={onExit}
              >
                返回关卡
              </button>
            )}
          </div>
        </header>
      </div>
    </main>
  );
}
