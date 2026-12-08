# StarRoam · 星球漫游

浏览器端第三人称 3D 太空滚球闯关游戏。玩家控制能量球在悬浮模块化轨道上收集金币、避开机关、跨越平台并抵达传送门。

> 当前进度：**P6 音效与情绪**（已实现原创 Web Audio API 合成音频后端 `WebAudioBackend` 与 `AudioManager`、四路音量 `master/music/sfx/voice` 与全局静音、首次用户交互解锁 `AudioContext`、切后台暂停、金币连击升调并封顶、同类并发限制与语音压低背景音乐；实现优先级调度与冷却防刷屏的 `EmotionManager`、36 条中英双语情绪文案池、视听/可关闭镜头微震/可选触屏震动编排器 `EffectManager` 与 `HapticsController`，以及机器人向导轻量气泡 `RobotGuideToast` 与音画设置抽屉 `AudioSettingsPanel`；通过 63 项单元测试与 11 项真实 Chromium E2E 验收；扩充五关与新机关将于 P7 实施）。详见 [docs/PROGRESS.md](docs/PROGRESS.md)。

## 核心规范与设计入口

- 实施入口：[docs/START_HERE.md](docs/START_HERE.md)
- 开发手册：[docs/StarRoam_Development.md](docs/StarRoam_Development.md)
- 美术规范（唯一视觉基准）：[docs/ART_STYLE_GUIDE.md](docs/ART_STYLE_GUIDE.md)
- 架构决策记录：[docs/ADR.md](docs/ADR.md)
- 阶段开发进度：[docs/PROGRESS.md](docs/PROGRESS.md)
- 主视觉参考图：[docs/StarRoam_Art_Assets_Recovered/README.md](docs/StarRoam_Art_Assets_Recovered/README.md)（最新优先参考总览：`02_asset_boards/星球漫游_蓝紫科幻素材总览.png` 与 `03_ball/未来球形机器人界面设计板.png`；概念图仅供审核对照，不可冒充运行截图或直接作为 3D 模型加载）

## 技术栈

- **前端与构建**：React 19 + TypeScript 6 + Vite 8
- **3D 渲染与物理**：Babylon.js 9 (`@babylonjs/core`, `@babylonjs/loaders`) + `@babylonjs/havok` (Physics V2)
- **状态与动效**：Zustand 5（仅管理低频 UI 状态）、Motion 15
- **音频与校验**：Howler.js + Web Audio API、Zod 4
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
    levels/            # JSON 关卡配置 (P3/P7)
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

# 生产构建
npm run build

# 运行 Playwright 端到端测试（真实 Chromium WebGL2 + Havok WASM 验收）
npm run test:e2e

# 固定相机核心资产验收展台（运行 npm run dev 后浏览器访问）
# http://localhost:5173/?showcase=board  （12 项核心 GLB 同台比例验收）
# http://localhost:5173/?showcase=ball   （主角球五层结构三角度特写）
# http://localhost:5173/?showcase=skins  （6 款正式皮肤实时配色对照）
```
