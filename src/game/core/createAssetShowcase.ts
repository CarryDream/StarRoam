import {
  mountBabylonAssetShowcase,
  type AssetShowcaseHandle,
  type AssetShowcasePreset,
} from '@/game/adapters';

export type { AssetShowcaseHandle, AssetShowcasePreset };

export function createAssetShowcase(
  canvas: HTMLCanvasElement,
  preset: AssetShowcasePreset,
): AssetShowcaseHandle {
  return mountBabylonAssetShowcase(canvas, preset);
}
