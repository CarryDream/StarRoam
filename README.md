# StarRoam · 星球漫游

浏览器端第三人称 3D 太空滚球闯关游戏。玩家控制能量球在悬浮模块化霓虹轨道上收集金币、飞跃加速带与弹跳垫、穿越旋转扫杆与跃迁星门、追逐个人最佳全息幽灵并冲刺三星纪录。

> 当前进度：**P0–P9 MVP 与 Routes A–C 全面升级已完成并验收**——涵盖 **8 套分章递进关卡**（第一章·星际启航 1–5 + 第二章·深空进阶 6–8：霓虹高速、水晶冰原、失重星环，最长 `215.5m` 多主题深空赛道）、**赛道边缘全息能量护轨 + 一键「边缘护轨辅助」防掉落开关**、**九大特色物理机关**（斜坡、升降/移动平台、旋转扫杆、周期激光、传送门、加速带、弹跳垫、霓虹弹射柱、碎裂踏板）、**3D 实时环绕主启动界面**、**全界面中英双语（中文 / English）**、**个人最佳全息幽灵与检查点分段差值**、**原生 Gamepad 手柄与左右手镜像触控**、12 项统一核心 GLB 美术资产与 6 款皮肤、原创 Web Audio 合成音频与 36 条双语机器人情绪反馈、版本化 `LocalStorage` 存档与 10 项成就，以及按需 glTF 瘦身（加载器 `-96.1%`）、WebGL2/WASM 友好降级与子路径静态部署校验。详见 [docs/PROGRESS.md](docs/PROGRESS.md)、[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) 与 [docs/PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md)。

## 核心规范与设计入口

- 实施入口：[docs/START_HERE.md](docs/START_HERE.md)
- 开发手册：[docs/StarRoam_Development.md](docs/StarRoam_Development.md)
- 美术规范（唯一视觉基准）：[docs/ART_STYLE_GUIDE.md](docs/ART_STYLE_GUIDE.md)
- 架构决策记录：[docs/ADR.md](docs/ADR.md)
- 阶段开发进度：[docs/PROGRESS.md](docs/PROGRESS.md)
- 生产部署指南：[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- 性能与兼容基准报告：[docs/PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md)
- 主视觉参考图：[docs/StarRoam_Art_Assets_Recovered/README.md](docs/StarRoam_Art_Assets_Recovered/README.md)（最新优先参考总览：`02_asset_boards/星球漫游_蓝紫科幻素材总览.png` 与 `03_ball/未来球形机器人界面设计板.png`；概念图仅供审核对照，不可冒充运行截图或直接作为 3D 模型加载）

## 技术栈

- **前端与构建**：React 19 + TypeScript 6 + Vite 8
- **3D 渲染与物理**：Babylon.js 9 (`@babylonjs/core`, `@babylonjs/loaders`) + `@babylonjs/havok` (Physics V2)
- **状态与动效**：Zustand 5（仅管理低频 UI 状态）、Motion 15
- **音频与校验**：原生 Web Audio API 合成音频、Zod 4
- **测试与质量门禁**：Vitest 5 + Testing Library、Playwright、ESLint 10（含架构依赖方向检查）

## 目录结构

```text
src/
  app/                 # React 页面、Canvas 宿主、ErrorBoundary、HUD 与样式
  game/
    core/              # GameEngine, GameSession, EventBus, Clock (P1)
    contracts/         # 领域类型、事件映射、Session 契约、美术与 Manifest 定义
    systems/           # Input, Physics, Player, Camera, Level, Combo, Score (P2-P4)
    feedback/          # Audio, Effects, Emotion, Haptics (P6)
    entities/          # 球、金币、机关工厂 (P3/P5/P7)
    themes/            # 星球主题与材质工厂 (P5)
    adapters/          # Babylon/Havok、存储、音频适配层 (P1/P6/P8)
  content/
    levels/            # 8 套分章 JSON 关卡配置 (orbit-01..08)
    themes/            # 主题配置（首版：星际启航 orbit.theme.json）
    feedback/          # 文案与音效映射 (P6)
  store/               # Zustand 低频 UI 状态
  tests/               # 单元测试
  public/assets/       # 资产清单 manifest.json、12 项统一核心 GLB 模型与 Blender 源工程
scripts/               # Blender 核心资产生成脚本、manifest 同步与资产一致性校验脚本
```

## 常用命令

```bash
# 安装依赖
npm install

# 启动本地开发服务器 (默认 http://localhost:5173)
npm run dev

# 校验资产清单与美术风格约束
npm run validate:assets

# 代码规范与架构依赖方向检查
npm run lint

# TypeScript 类型检查
npm run typecheck

# 运行单元测试
npm run test

# 生产构建（支持子路径环境变量 VITE_BASE_PATH=/starroam/）
npm run build

# 自动化静态子路径部署验收（验证 /starroam/ 路径重写、WASM/GLB MIME、缓存头与文件魔数）
npm run verify:deploy

# 运行 Playwright 端到端测试（真实 Chromium WebGL2 + Havok WASM 全套回归与 Route B/C 验收）
npm run test:e2e

# 固定相机核心资产验收展台（运行 npm run dev 后浏览器访问）
# http://localhost:5173/?showcase=board  （12 项核心 GLB 同台比例验收）
# http://localhost:5173/?showcase=ball   （主角球五层结构三角度特写）
# http://localhost:5173/?showcase=skins  （6 款正式皮肤实时配色对照）
```
