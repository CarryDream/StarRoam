/**
 * 触屏震动控制器（P6）：
 * 严格仅在浏览器支持 navigator.vibrate 且用户主动开启时触发，避免打扰与异常抛出。
 */
export class HapticsController {
  private enabled = false;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  public pulse(pattern: number | readonly number[]): boolean {
    if (!this.enabled || !this.isSupported()) {
      return false;
    }
    try {
      return navigator.vibrate(Array.isArray(pattern) ? [...pattern] : (pattern as number));
    } catch {
      return false;
    }
  }

  public cancel(): void {
    if (!this.isSupported()) {
      return;
    }
    try {
      navigator.vibrate(0);
    } catch {
      // 忽略部分浏览器权限限制
    }
  }
}
