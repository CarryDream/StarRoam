import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectRuntimeCapabilities } from '@/app/utils/runtimeCapabilities';

describe('detectRuntimeCapabilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports webgl2 as false when canvas context is unavailable', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const caps = detectRuntimeCapabilities();
    expect(caps.webgl2).toBe(false);
    expect(caps.wasm).toBe(true);
  });

  it('reports webgl2 as true when webgl2 context is returned', () => {
    const fakeContext = {} as WebGL2RenderingContext;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((contextId) =>
      contextId === 'webgl2' ? fakeContext : null,
    );
    const caps = detectRuntimeCapabilities();
    expect(caps.webgl2).toBe(true);
    expect(caps.wasm).toBe(true);
  });
});
