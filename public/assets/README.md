# 公共资产目录 (`public/assets`)

- `manifest.json`：唯一资产清单，记录 `id / type / uri / version / styleVersion / theme / dimensions / pivot / collisionProfile / license / source / generation / status / checksum`。
- 禁止引用不存在的本地文件路径；未生成的模型或音频必须使用 `procedural://` 明确标注为程序化占位。
- 后续外部资产分目录存放：`models/`（GLB/glTF 2.0）、`textures/`（512/1024）、`audio/`（授权音频与原创导出）。
- 通过 `npm run validate:assets` 校验清单完整性。
