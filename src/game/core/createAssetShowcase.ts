import {
  mountBabylonAssetShowcase,
  type AssetShowcaseHandle,
  type AssetShowcaseOptions,
  type AssetShowcasePreset,
  type AssetShowcaseReadyStats,
  type ShowcaseCameraState,
  type ShowcaseInspectableItem,
} from '@/game/adapters';

export type {
  AssetShowcaseHandle,
  AssetShowcaseOptions,
  AssetShowcasePreset,
  AssetShowcaseReadyStats,
  ShowcaseCameraState,
  ShowcaseInspectableItem,
};

export function createAssetShowcase(
  canvas: HTMLCanvasElement,
  preset: AssetShowcasePreset,
  options?: AssetShowcaseOptions,
): AssetShowcaseHandle {
  return mountBabylonAssetShowcase(canvas, preset, options);
}
