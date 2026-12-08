import HavokPhysics from '@babylonjs/havok';
import havokWasmUrl from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';

let cachedHavokPromise: Promise<unknown> | null = null;

/**
 * 异步加载 Havok WASM 物理运行时。
 * - 成功加载后复用同一 WASM 模块实例，避免重复下载解析 ~2MB 二进制
 * - 若加载失败则立即清除缓存，允许调用方显式重试而不静默降级
 */
export async function loadHavokRuntime(): Promise<unknown> {
  if (!cachedHavokPromise) {
    cachedHavokPromise = HavokPhysics({
      locateFile: () => havokWasmUrl,
    }).catch((error: unknown) => {
      cachedHavokPromise = null;
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Havok 物理引擎 WASM 初始化失败：${reason}`, { cause: error });
    });
  }
  return cachedHavokPromise;
}

export function resetHavokRuntimeCache(): void {
  cachedHavokPromise = null;
}
