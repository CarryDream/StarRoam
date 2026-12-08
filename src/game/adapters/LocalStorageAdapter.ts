import type { SaveWriteResult, StorageAdapter } from '@/game/contracts';

export const STORAGE_QUOTA_EXCEEDED_NOTICE =
  '浏览器本地存储空间已满，当前进度暂存于本次会话中。' as const;

export const STORAGE_UNAVAILABLE_NOTICE =
  '当前浏览器禁止本地存储，进度暂存于本次会话中。' as const;

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type StorageProvider = StorageLike | null | (() => StorageLike | null);

export interface MemoryStorageAdapterOptions {
  maxBytes?: number;
  simulateUnavailable?: boolean;
  initialData?: Record<string, string>;
}

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(value: string): number {
  if (textEncoder) {
    return textEncoder.encode(value).byteLength;
  }
  return value.length * 2;
}

/**
 * 识别跨浏览器 QuotaExceededError（Chrome/Safari/Firefox/Edge DOMException）
 */
export function isQuotaExceededError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as { name?: unknown; code?: unknown };
  if (
    candidate.name === 'QuotaExceededError' ||
    candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED'
  ) {
    return true;
  }
  return candidate.code === 22 || candidate.code === 1014;
}

/**
 * 浏览器 LocalStorage 适配器：
 * - 安全应对 SSR/Node 无 window 环境、隐私模式 SecurityError 及容量耗尽 QuotaExceededError
 * - 永不向调用方抛出异常，通过 SaveWriteResult 返回可感知状态与中文提示
 */
export class LocalStorageAdapter implements StorageAdapter {
  public readonly name = 'localStorage';

  private readonly storageOverride?: StorageProvider;
  private lastAccessUnavailable = false;

  public constructor(storageOverride?: StorageProvider) {
    this.storageOverride = storageOverride;
  }

  public isAvailable(): boolean {
    if (this.lastAccessUnavailable) {
      return false;
    }
    return this.resolveStorage() !== null;
  }

  public getItem(key: string): string | null {
    const storage = this.resolveStorage();
    if (!storage) {
      this.lastAccessUnavailable = true;
      return null;
    }
    try {
      const value = storage.getItem(key);
      this.lastAccessUnavailable = false;
      return value;
    } catch {
      this.lastAccessUnavailable = true;
      return null;
    }
  }

  public setItem(key: string, value: string): SaveWriteResult {
    const storage = this.resolveStorage();
    if (!storage) {
      this.lastAccessUnavailable = true;
      return {
        status: 'unavailable',
        notice: STORAGE_UNAVAILABLE_NOTICE,
      };
    }
    try {
      storage.setItem(key, value);
      this.lastAccessUnavailable = false;
      return {
        status: 'ok',
        notice: null,
      };
    } catch (error) {
      if (isQuotaExceededError(error)) {
        return {
          status: 'quota-exceeded',
          notice: STORAGE_QUOTA_EXCEEDED_NOTICE,
        };
      }
      this.lastAccessUnavailable = true;
      return {
        status: 'unavailable',
        notice: STORAGE_UNAVAILABLE_NOTICE,
      };
    }
  }

  public removeItem(key: string): void {
    const storage = this.resolveStorage();
    if (!storage) {
      this.lastAccessUnavailable = true;
      return;
    }
    try {
      storage.removeItem(key);
      this.lastAccessUnavailable = false;
    } catch {
      this.lastAccessUnavailable = true;
    }
  }

  private resolveStorage(): StorageLike | null {
    if (this.storageOverride !== undefined) {
      if (this.storageOverride === null) {
        return null;
      }
      if (typeof this.storageOverride === 'function') {
        try {
          return this.storageOverride() ?? null;
        } catch {
          return null;
        }
      }
      return this.storageOverride;
    }

    try {
      if (typeof window === 'undefined') {
        return null;
      }
      const ls = window.localStorage;
      if (
        !ls ||
        typeof ls.getItem !== 'function' ||
        typeof ls.setItem !== 'function' ||
        typeof ls.removeItem !== 'function'
      ) {
        return null;
      }
      return ls;
    } catch {
      return null;
    }
  }
}

/**
 * 纯内存存储适配器：
 * - 用于确定性单元测试与浏览器禁存储时的会话级降级
 * - 支持 maxBytes 配额上限与 simulateUnavailable 故障注入
 */
export class MemoryStorageAdapter implements StorageAdapter {
  public readonly name = 'memory';

  private readonly store = new Map<string, string>();
  private maxBytes: number | null;
  private simulateUnavailable: boolean;

  public constructor(options: MemoryStorageAdapterOptions = {}) {
    this.maxBytes =
      options.maxBytes !== undefined && Number.isFinite(options.maxBytes)
        ? Math.max(0, Math.floor(options.maxBytes))
        : null;
    this.simulateUnavailable = Boolean(options.simulateUnavailable);
    if (options.initialData) {
      for (const [key, value] of Object.entries(options.initialData)) {
        this.store.set(key, value);
      }
    }
  }

  public isAvailable(): boolean {
    return !this.simulateUnavailable;
  }

  public setUnavailable(unavailable: boolean): void {
    this.simulateUnavailable = unavailable;
  }

  public setMaxBytes(maxBytes: number | null): void {
    this.maxBytes =
      maxBytes !== null && Number.isFinite(maxBytes) ? Math.max(0, Math.floor(maxBytes)) : null;
  }

  public getItem(key: string): string | null {
    if (this.simulateUnavailable) {
      return null;
    }
    return this.store.get(key) ?? null;
  }

  public setItem(key: string, value: string): SaveWriteResult {
    if (this.simulateUnavailable) {
      return {
        status: 'unavailable',
        notice: STORAGE_UNAVAILABLE_NOTICE,
      };
    }

    if (this.maxBytes !== null) {
      let projectedBytes = utf8ByteLength(value);
      for (const [existingKey, existingValue] of this.store.entries()) {
        if (existingKey !== key) {
          projectedBytes += utf8ByteLength(existingValue);
        }
      }
      if (projectedBytes > this.maxBytes) {
        return {
          status: 'quota-exceeded',
          notice: STORAGE_QUOTA_EXCEEDED_NOTICE,
        };
      }
    }

    this.store.set(key, value);
    return {
      status: 'ok',
      notice: null,
    };
  }

  public removeItem(key: string): void {
    if (this.simulateUnavailable) {
      return;
    }
    this.store.delete(key);
  }

  public clear(): void {
    this.store.clear();
  }
}
