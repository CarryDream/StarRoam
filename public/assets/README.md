# StarRoam 核心美术资产库

本目录存放正式 3D 核心资产（GLB / `.blend` 源文件）与唯一资产清单 `manifest.json`。

## 统一美术基准与生成管线

- **最新优先参考**：`docs/StarRoam_Art_Assets_Recovered/README.md` 指定的已审核设计板（严禁使用 `07_drafts_not_for_production` 与旧版小球方案）。
- **主角小球**：统一以光滑透明玻璃外壳、蜂窝能量结构、抛光金属装甲带与四芒星核心版本 (`ball-core.glb`) 为唯一标准。
- **可重建管线**：
  1. `blender --background --python scripts/blender/build_core_assets.py` 重建全部 `public/assets/models/*.glb` 与 `public/assets/blend/*.blend`。
  2. `node scripts/sync-manifest.mjs`（通过 Babylon.js 截图验收后追加 `--approve`）同步 `manifest.json` 尺寸、面数与 SHA-256 校验和。
  3. `npm run validate:assets` 执行重复 ID、禁止参考拦截、SHA-256 校验、三角面预算与关卡引用检查。
- **复用约束**：所有正式关卡必须通过 `CoreAssetLibrary` 复用 `manifest.json` 中的统一 GLB、材质、光照与特效配置，禁止私自为单关重做核心模型。
