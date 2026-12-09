import { useCallback, useEffect, useRef, useState } from 'react';
import { CanvasHost } from '@/app/components/CanvasHost';
import {
  createAssetShowcase,
  type AssetShowcaseHandle,
  type AssetShowcasePreset,
  type ShowcaseCameraState,
  type ShowcaseInspectableItem,
} from '@/game/core';

interface ShowcaseStatusWindow extends Window {
  __STARROAM_SHOWCASE_READY__?: {
    preset: AssetShowcasePreset;
    loadedAssets: number;
    meshCount: number;
    itemCount: number;
    getSelectedItemId: () => string | null;
    getCameraState: () => ShowcaseCameraState | null;
    selectItem: (itemId: string | null) => void;
  };
}

export interface AssetShowcasePageProps {
  preset: AssetShowcasePreset;
  onChangePreset?: (preset: AssetShowcasePreset) => void;
  onExit?: () => void;
}

const PRESET_TITLES: Record<AssetShowcasePreset, string> = {
  ball: '核心资产特写 · 主角能量球（点击查看详情，支持拖拽旋转与滚轮缩放）',
  skins: '统一小球皮肤变体 · 6 款正式配色（点击单个皮肤查看参数与特写）',
  board: '统一核心资产总览 · 12 项正式 GLB（点击单资产聚焦检视，支持旋转/平移/缩放）',
};

const PRESET_TABS: ReadonlyArray<{ id: AssetShowcasePreset; label: string }> = [
  { id: 'board', label: '12 项总览' },
  { id: 'ball', label: '主角球特写' },
  { id: 'skins', label: '6 款皮肤' },
];

const STATUS_LABELS: Record<string, string> = {
  approved: '已批准',
  reviewed: '已复核',
  draft: '草稿',
};

const COLLISION_LABELS: Record<string, string> = {
  none: '无碰撞（纯视觉）',
  sphere: '球体 (Sphere)',
  box: '盒体 (Box)',
  cylinder: '圆柱 (Cylinder)',
  'convex-proxy': '凸包代理',
  'trigger-sphere': '触发球体',
  'trigger-box': '触发盒体',
};

const EMPTY_ITEMS: readonly ShowcaseInspectableItem[] = [];

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function AssetShowcasePage({ preset, onChangePreset, onExit }: AssetShowcasePageProps) {
  const [statusText, setStatusText] = useState('正在装载统一 GLB 核心资产与光照预设…');
  const [loadedItemsState, setLoadedItemsState] = useState<{
    preset: AssetShowcasePreset;
    items: readonly ShowcaseInspectableItem[];
  }>({ preset, items: [] });
  const [selectionState, setSelectionState] = useState<{
    preset: AssetShowcasePreset;
    item: ShowcaseInspectableItem | null;
  }>({ preset, item: null });
  const [catalogOpen, setCatalogOpen] = useState(false);

  const handleRef = useRef<AssetShowcaseHandle | null>(null);

  const items = loadedItemsState.preset === preset ? loadedItemsState.items : EMPTY_ITEMS;
  const selectedItem = selectionState.preset === preset ? selectionState.item : null;

  const handleCanvasReady = useCallback(
    (canvas: HTMLCanvasElement) => {
      const win = window as ShowcaseStatusWindow;
      delete win.__STARROAM_SHOWCASE_READY__;

      const handle = createAssetShowcase(canvas, preset, {
        onSelectItem: (item) => {
          setSelectionState({ preset, item });
        },
      });
      handleRef.current = handle;
      let cancelled = false;

      void handle.ready
        .then((stats) => {
          if (cancelled) {
            return;
          }
          setLoadedItemsState({ preset, items: stats.items });
          win.__STARROAM_SHOWCASE_READY__ = {
            preset,
            loadedAssets: stats.loadedAssets,
            meshCount: stats.meshCount,
            itemCount: stats.items.length,
            getSelectedItemId: () => handle.getSelectedItem()?.id ?? null,
            getCameraState: () => handle.getCameraState(),
            selectItem: (itemId) => handle.selectItem(itemId),
          };
          setStatusText(
            `实机渲染就绪 · ${stats.loadedAssets} 实例 / ${stats.meshCount} 网格 · 可点击检视`,
          );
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
        if (handleRef.current === handle) {
          handleRef.current = null;
        }
        delete win.__STARROAM_SHOWCASE_READY__;
        handle.dispose();
      };
    },
    [preset],
  );

  const handleSelectItemById = useCallback((itemId: string | null) => {
    handleRef.current?.selectItem(itemId);
  }, []);

  const handleZoomIn = useCallback(() => {
    handleRef.current?.zoomBy(0.76);
  }, []);

  const handleZoomOut = useCallback(() => {
    handleRef.current?.zoomBy(1.3);
  }, []);

  const handleResetView = useCallback(() => {
    handleRef.current?.resetView();
  }, []);

  const handleBackToOverview = useCallback(() => {
    handleRef.current?.selectItem(null);
    handleRef.current?.resetView();
  }, []);

  const handleStepItem = useCallback(
    (delta: number) => {
      if (items.length === 0) {
        return;
      }
      const currentIdx = selectedItem ? items.findIndex((i) => i.id === selectedItem.id) : -1;
      const nextIdx =
        currentIdx < 0
          ? delta > 0
            ? 0
            : items.length - 1
          : (currentIdx + delta + items.length) % items.length;
      const nextItem = items[nextIdx];
      if (nextItem) {
        handleRef.current?.selectItem(nextItem.id);
      }
    },
    [items, selectedItem],
  );

  // 资产展台交互快捷键：+/- 缩放、R 重置视角、Esc 取消选中、左右方向键切换资产
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || isEditableElement(event.target)) {
        return;
      }
      if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd') {
        event.preventDefault();
        handleZoomIn();
      } else if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract') {
        event.preventDefault();
        handleZoomOut();
      } else if (event.code === 'KeyR' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        handleResetView();
      } else if (event.code === 'Escape') {
        if (selectedItem) {
          event.preventDefault();
          handleBackToOverview();
        } else if (catalogOpen) {
          event.preventDefault();
          setCatalogOpen(false);
        }
      } else if (selectedItem && event.code === 'ArrowRight') {
        event.preventDefault();
        handleStepItem(1);
      } else if (selectedItem && event.code === 'ArrowLeft') {
        event.preventDefault();
        handleStepItem(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    catalogOpen,
    handleBackToOverview,
    handleResetView,
    handleStepItem,
    handleZoomIn,
    handleZoomOut,
    selectedItem,
  ]);

  const selectedIndex = selectedItem ? items.findIndex((i) => i.id === selectedItem.id) : -1;

  return (
    <main className="sr-viewport" data-showcase={preset}>
      <CanvasHost key={preset} onCanvasReady={handleCanvasReady} />
      <div className="sr-hud-layer sr-showcase-hud">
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
                    setStatusText('正在切换交互式资产视图…');
                    setSelectionState({ preset: tab.id, item: null });
                    setCatalogOpen(false);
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

        <div className="sr-showcase-middle">
          {catalogOpen && items.length > 0 && (
            <aside
              className="sr-showcase-catalog"
              aria-label="可检视资产目录"
              data-testid="showcase-catalog-panel"
            >
              <div className="sr-showcase-catalog-header">
                <span>资产清单 ({items.length})</span>
                <button
                  type="button"
                  className="sr-showcase-icon-btn"
                  aria-label="关闭资产目录"
                  onClick={() => setCatalogOpen(false)}
                >
                  ×
                </button>
              </div>
              <ul className="sr-showcase-catalog-list">
                {items.map((item) => {
                  const isActive = selectedItem?.id === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`sr-showcase-catalog-item ${isActive ? 'sr-showcase-catalog-item-active' : ''}`}
                        data-testid={`showcase-item-${item.id}`}
                        aria-pressed={isActive}
                        onClick={() => handleSelectItemById(item.id)}
                      >
                        <span className="sr-showcase-catalog-item-main">
                          {item.skinSwatchHex && (
                            <span
                              className="sr-skin-swatch"
                              style={{ backgroundColor: item.skinSwatchHex }}
                              aria-hidden="true"
                            />
                          )}
                          <span>{item.displayName}</span>
                        </span>
                        <span className="sr-showcase-catalog-item-sub">
                          {item.variantLabel ?? item.category}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>
          )}

          {selectedItem && (
            <aside
              className="sr-showcase-inspector"
              aria-label="单个资产详细信息"
              data-testid="showcase-inspector-card"
            >
              <div className="sr-showcase-inspector-header">
                <div className="sr-showcase-inspector-badges">
                  <span className="sr-showcase-cat-pill">{selectedItem.category}</span>
                  <span className="sr-showcase-status-pill">
                    {STATUS_LABELS[selectedItem.status] ?? selectedItem.status}
                  </span>
                </div>
                <button
                  type="button"
                  className="sr-showcase-icon-btn"
                  data-testid="showcase-inspector-close-btn"
                  aria-label="关闭资产详情"
                  onClick={() => handleSelectItemById(null)}
                >
                  ×
                </button>
              </div>

              <div className="sr-showcase-inspector-title-row">
                {selectedItem.skinSwatchHex && (
                  <span
                    className="sr-showcase-swatch-lg"
                    style={{ backgroundColor: selectedItem.skinSwatchHex }}
                    aria-hidden="true"
                  />
                )}
                <div>
                  <h2 className="sr-showcase-inspector-title" data-testid="showcase-inspector-title">
                    {selectedItem.displayName}
                  </h2>
                  <div className="sr-showcase-inspector-id-row">
                    <code className="sr-showcase-asset-id" data-testid="showcase-inspector-asset-id">
                      {selectedItem.assetId}
                    </code>
                    {selectedIndex >= 0 && items.length > 0 && (
                      <span className="sr-showcase-index-chip sr-tabular">
                        {selectedIndex + 1} / {items.length}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {selectedItem.variantLabel && (
                <div className="sr-showcase-variant-pill">{selectedItem.variantLabel}</div>
              )}

              <dl className="sr-showcase-spec-grid">
                <div className="sr-showcase-spec-item">
                  <dt>米制尺寸 (W×H×D)</dt>
                  <dd className="sr-tabular">
                    {selectedItem.dimensions[0]} × {selectedItem.dimensions[1]} ×{' '}
                    {selectedItem.dimensions[2]} m
                  </dd>
                </div>
                <div className="sr-showcase-spec-item">
                  <dt>实时三角面 / 预算</dt>
                  <dd className="sr-tabular">
                    {selectedItem.liveTriangles.toLocaleString()}
                    {selectedItem.triangleBudget
                      ? ` / ${selectedItem.triangleBudget.toLocaleString()} △`
                      : ' △'}
                  </dd>
                </div>
                <div className="sr-showcase-spec-item">
                  <dt>网格 / 材质</dt>
                  <dd className="sr-tabular">
                    {selectedItem.meshCount} 网格 · {selectedItem.materialCount} 材质
                  </dd>
                </div>
                <div className="sr-showcase-spec-item">
                  <dt>碰撞形态 / 版本</dt>
                  <dd>
                    {COLLISION_LABELS[selectedItem.collisionProfile] ??
                      selectedItem.collisionProfile}{' '}
                    · v{selectedItem.version}
                  </dd>
                </div>
              </dl>

              <div className="sr-showcase-uri-row" title={selectedItem.uri}>
                <span className="sr-showcase-uri-label">GLB 路径</span>
                <code className="sr-showcase-uri-code">{selectedItem.uri}</code>
              </div>

              <p className="sr-showcase-notes">{selectedItem.notes}</p>

              <div className="sr-showcase-inspector-actions">
                <button
                  type="button"
                  className="sr-toggle-btn sr-btn-compact"
                  data-testid="showcase-prev-item-btn"
                  disabled={items.length <= 1}
                  onClick={() => handleStepItem(-1)}
                >
                  ← 上一项
                </button>
                <button
                  type="button"
                  className="sr-toggle-btn sr-btn-compact"
                  data-testid="showcase-next-item-btn"
                  disabled={items.length <= 1}
                  onClick={() => handleStepItem(1)}
                >
                  下一项 →
                </button>
                <button
                  type="button"
                  className="sr-toggle-btn sr-btn-compact"
                  data-testid="showcase-refocus-btn"
                  onClick={() => handleSelectItemById(selectedItem.id)}
                >
                  聚焦居中
                </button>
                <button
                  type="button"
                  className="sr-toggle-btn sr-btn-compact"
                  data-testid="showcase-overview-btn"
                  onClick={handleBackToOverview}
                >
                  返回总览
                </button>
              </div>
            </aside>
          )}
        </div>

        <footer className="sr-showcase-footer" aria-label="资产展台视角控制">
          <div className="sr-showcase-toolbar" data-testid="showcase-toolbar">
            <span className="sr-showcase-hint">
              点击资产查看详情 · 左键拖动旋转 · 右键拖动平移 · 滚轮缩放
            </span>
            <span className="sr-control-divider" aria-hidden="true" />
            <div className="sr-showcase-toolbar-btns">
              <button
                type="button"
                className={`sr-toggle-btn sr-btn-compact ${catalogOpen ? 'sr-toggle-btn-active' : ''}`}
                data-testid="showcase-catalog-toggle-btn"
                aria-expanded={catalogOpen}
                disabled={items.length === 0}
                onClick={() => setCatalogOpen((prev) => !prev)}
              >
                资产清单{items.length > 0 ? ` (${items.length})` : ''}
              </button>
              <button
                type="button"
                className="sr-toggle-btn sr-btn-compact"
                data-testid="showcase-zoom-in-btn"
                title="放大视角 (+)"
                onClick={handleZoomIn}
              >
                ＋ 放大
              </button>
              <button
                type="button"
                className="sr-toggle-btn sr-btn-compact"
                data-testid="showcase-zoom-out-btn"
                title="缩小视角 (-)"
                onClick={handleZoomOut}
              >
                － 缩小
              </button>
              <button
                type="button"
                className="sr-toggle-btn sr-btn-compact"
                data-testid="showcase-reset-view-btn"
                title="重置相机到默认视角 (R)"
                onClick={handleResetView}
              >
                重置视角
              </button>
            </div>
          </div>
        </footer>
      </div>
    </main>
  );
}
