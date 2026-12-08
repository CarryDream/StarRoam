export type EntityFactory<TConfig, TContext, THandle> = (
  config: TConfig,
  context: TContext,
) => THandle;

/**
 * 泛型可扩展实体工厂注册表：
 * - 按实体 type 注册工厂，后续新增 ramp / moving / laser / portal 等无需改写关卡加载器
 * - 遇到未注册的未知类型立即抛出明确错误，绝不静默跳过
 */
export class EntityFactoryRegistry<TConfig, TContext, THandle> {
  private readonly factories = new Map<string, EntityFactory<TConfig, TContext, THandle>>();
  private readonly category: string;

  public constructor(category: string) {
    this.category = category;
  }

  public register<TSpecific extends TConfig>(
    type: string,
    factory: EntityFactory<TSpecific, TContext, THandle>,
  ): void {
    const normalizedType = type.trim();
    if (!normalizedType) {
      throw new Error(`[EntityFactoryRegistry:${this.category}] 实体类型不能为空`);
    }
    if (this.factories.has(normalizedType)) {
      throw new Error(
        `[EntityFactoryRegistry:${this.category}] 重复注册实体类型："${normalizedType}"`,
      );
    }
    this.factories.set(normalizedType, factory as EntityFactory<TConfig, TContext, THandle>);
  }

  public has(type: string): boolean {
    return this.factories.has(type);
  }

  public create(type: string, config: TConfig, context: TContext): THandle {
    const factory = this.factories.get(type);
    if (!factory) {
      throw new Error(
        `[EntityFactoryRegistry:${this.category}] 未知实体类型："${type}"（已注册：${this.getRegisteredTypes().join(', ') || '无'}）`,
      );
    }
    return factory(config, context);
  }

  public getRegisteredTypes(): string[] {
    return Array.from(this.factories.keys());
  }
}
