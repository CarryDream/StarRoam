import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AssetShowcaseHandle,
  AssetShowcaseOptions,
  AssetShowcasePreset,
  ShowcaseInspectableItem,
} from '@/game/core';

const MOCK_ITEMS: ShowcaseInspectableItem[] = [
  {
    id: 'board_ball',
    assetId: 'ball-core',
    displayName: '主角能量球',
    category: '核心主角',
    variantLabel: '经典蓝 · 标准态',
    meshCount: 6,
    materialCount: 4,
    liveTriangles: 1940,
    triangleBudget: 2000,
    dimensions: [0.9, 0.9, 0.9],
    collisionProfile: 'sphere',
    status: 'approved',
    version: '1.0.0',
    styleVersion: '1.0.0',
    uri: '/assets/models/ball-core.glb',
    notes: '正式确认版主角能量球。',
  },
  {
    id: 'board_portal',
    assetId: 'portal-goal',
    displayName: '终点星门传送门',
    category: '收集与信标',
    variantLabel: '含 6 层动态星门能量特效',
    meshCount: 14,
    materialCount: 7,
    liveTriangles: 1420,
    triangleBudget: 1600,
    dimensions: [3.4, 3.6, 0.9],
    collisionProfile: 'trigger-sphere',
    status: 'approved',
    version: '1.0.0',
    styleVersion: '1.0.0',
    uri: '/assets/models/portal-goal.glb',
    notes: '星门传送门。',
  },
];

const mockSelectItem = vi.fn();
const mockZoomBy = vi.fn();
const mockResetView = vi.fn();
const mockDispose = vi.fn();
let capturedOnSelect: ((item: ShowcaseInspectableItem | null) => void) | undefined;

vi.mock('@/game/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/game/core')>();
  return {
    ...actual,
    createAssetShowcase: (
      _canvas: HTMLCanvasElement,
      preset: AssetShowcasePreset,
      options?: AssetShowcaseOptions,
    ): AssetShowcaseHandle => {
      capturedOnSelect = options?.onSelectItem;
      let selected: ShowcaseInspectableItem | null = null;
      mockSelectItem.mockImplementation((itemId: string | null) => {
        selected = itemId ? (MOCK_ITEMS.find((i) => i.id === itemId) ?? null) : null;
        capturedOnSelect?.(selected);
      });
      return {
        preset,
        ready: Promise.resolve({
          loadedAssets: 13,
          meshCount: 84,
          items: MOCK_ITEMS,
        }),
        selectItem: mockSelectItem,
        zoomBy: mockZoomBy,
        resetView: mockResetView,
        getItems: () => MOCK_ITEMS,
        getSelectedItem: () => selected,
        getCameraState: () => ({ alpha: -1.57, beta: 1.05, radius: 18.2, target: [0.8, 1.4, 2.2] }),
        dispose: mockDispose,
      };
    },
  };
});

import { AssetShowcasePage } from '@/app/pages/AssetShowcasePage';

describe('AssetShowcasePage Interactive Inspector & Camera Controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnSelect = undefined;
  });

  it('opens single-asset inspector from catalog or 3D pick, supports next/prev, zoom, reset and Esc shortcuts', async () => {
    render(<AssetShowcasePage preset="board" />);

    await waitFor(() => {
      expect(screen.getByTestId('showcase-catalog-toggle-btn')).toHaveTextContent('资产清单 (2)');
    });

    // 1. 打开资产清单并点击单个资产 -> 显示详细参数卡片
    fireEvent.click(screen.getByTestId('showcase-catalog-toggle-btn'));
    expect(screen.getByTestId('showcase-catalog-panel')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('showcase-item-board_ball'));
    expect(mockSelectItem).toHaveBeenCalledWith('board_ball');

    expect(screen.getByTestId('showcase-inspector-card')).toBeInTheDocument();
    expect(screen.getByTestId('showcase-inspector-title')).toHaveTextContent('主角能量球');
    expect(screen.getByTestId('showcase-inspector-asset-id')).toHaveTextContent('ball-core');
    expect(screen.getByText('0.9 × 0.9 × 0.9 m')).toBeInTheDocument();
    expect(screen.getByText('1,940 / 2,000 △')).toBeInTheDocument();

    // 2. 点击下一项切换至星门传送门
    fireEvent.click(screen.getByTestId('showcase-next-item-btn'));
    expect(mockSelectItem).toHaveBeenLastCalledWith('board_portal');
    expect(screen.getByTestId('showcase-inspector-title')).toHaveTextContent('终点星门传送门');

    // 3. 按钮与快捷键触发放大、缩小、重置视角
    fireEvent.click(screen.getByTestId('showcase-zoom-in-btn'));
    expect(mockZoomBy).toHaveBeenCalledWith(0.76);

    fireEvent.click(screen.getByTestId('showcase-zoom-out-btn'));
    expect(mockZoomBy).toHaveBeenCalledWith(1.3);

    fireEvent.click(screen.getByTestId('showcase-reset-view-btn'));
    expect(mockResetView).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: '+', code: 'Equal' });
    expect(mockZoomBy).toHaveBeenLastCalledWith(0.76);

    fireEvent.keyDown(window, { key: '-', code: 'Minus' });
    expect(mockZoomBy).toHaveBeenLastCalledWith(1.3);

    // 4. Esc 退出单个资产检视并恢复总览视角
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(mockSelectItem).toHaveBeenLastCalledWith(null);
    expect(mockResetView).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('showcase-inspector-card')).not.toBeInTheDocument();
  });
});
