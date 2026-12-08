# 关卡配置目录 (`src/content/levels`)

- 单位：米、秒；Y 轴向上；X 横向、Z 前进；旋转角使用弧度。
- 首关 `orbit-01.json` 将在 **P3 阶段** 随 Zod schema 校验器一并建立；其余四关在 **P7 阶段** 依次加入。
- 所有关卡均需包含 `schemaVersion` 并通过动态试玩验收。
