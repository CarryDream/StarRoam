import type { RuntimeCapabilities } from '@/store/useAppStore';

export function detectRuntimeCapabilities(): RuntimeCapabilities {
  const wasm =
    typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';

  let webgl2 = false;
  if (typeof document !== 'undefined') {
    try {
      const probeCanvas = document.createElement('canvas');
      const context = probeCanvas.getContext('webgl2');
      webgl2 = Boolean(context);
    } catch {
      webgl2 = false;
    }
  }

  return { webgl2, wasm };
}
