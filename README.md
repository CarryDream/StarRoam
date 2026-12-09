# StarRoam · 星球漫游

浏览器端第三人称 3D 太空滚球闯关游戏。驾驶能量球在深空悬浮霓虹轨道上疾驰跳跃、收集星环能量币、穿越多元物理机关与跃迁星门，追逐个人最佳全息幽灵并冲刺三星纪录。

![StarRoam 实机赛道起点画面](screenshots/gameplay-start.png)

## 实机效果预览

| 连击冲刺与霓虹星拱 | 12 项统一核心 3D 资产总览 |
| :---: | :---: |
| ![连击冲刺与机器人向导](screenshots/gameplay-combo.png) | ![12 项核心 3D 资产总览](screenshots/showcase-board.png) |

| 交互式单资产检视器（旋转 / 缩放 / 参数） | 6 款能量球官方皮肤配色 |
| :---: | :---: |
| ![单资产检视器聚焦星门](screenshots/showcase-inspect-portal.png) | ![6 款能量球官方皮肤](screenshots/showcase-skins.png) |

## 核心特色

- **多章深空赛道与丰富机关**：内置 8 套递进关卡（涵盖星际启航、霓虹高速、水晶冰原、失重星环等风格，支持第二章自由试玩入口），融合斜坡、升降/移动平台、旋转机械扫杆、周期激光栅栏、星门传送门、加速带、弹跳垫、霓虹弹射柱与碎裂踏板等九大物理机关。
- **无尽星海高速模式（Endless Cosmic Highway）**：基于确定性 Mulberry32 种子算法程序化拼接护轨直道、加速带、弹跳峡谷、碎裂步桥与弹射广场，支持**每日星海挑战**（按 UTC 日期生成全球统一种子赛道）与**自由无尽航线**（星际 / 霓虹高速 / 水晶冰原 / 失重星环 4 主题 + 自定义/随机种子），配备实时航程 HUD 与本地最佳纪录存档。
- **P10 浏览器端交互式关卡工坊（Level Workshop）**：三栏深空蓝图工作室，内置交互式 2D 俯视 SVG 蓝图画布（1m 网格吸附直接拖拽定位、青色能量护轨实时预览）、13 类平台/道具/机关组件库、起步模板、撤销/重做历史栈、Zod 实时合法性校验、`SR1:` Base64URL 分享码与 JSON 导入导出、本地关卡库管理，以及**一键 3D Havok 实机试玩**与悬浮返回工坊按钮。
- **扎实物理手感与能量技能**：基于 Havok Physics V2 的冲量滚球操控，内置跳跃缓冲与土狼时间、**能量冲刺（Energy Dash）**、**金币磁铁（Magnet）**与**能量护盾（Shield）**强化道具、全屏动态速度线、一键「边缘护轨辅助」以及**标准 / 广角 / 竞速**三档实时视角预设。
- **高性能资产管线、PWA 与自动化发布**：12 项低多边形霓虹科幻 GLB 模型全面启用 WebP 纹理压缩（体积缩减 **-79.3%**）与按材质静态网格合批（渲染负载显著降低），内置 6 款能量球皮肤与交互式 3D 资产预览展台；配备原生 SVG Favicon、PWA 离线缓存（`manifest.webmanifest` + `sw.js`）以及 GitHub Actions CI / GitHub Pages 自动化构建部署流水线。
- **多主题合成音画反馈与多端适配**：Web Audio API 实时合成 **4 主题动态配乐**（星际 / 霓虹高速 / 水晶冰原 / 失重星环）与连击升调音效、双语星际向导机器人提示、全界面中英双语（中文 / English）、个人最佳幽灵球回放、版本化本地 V2 存档与 10 项成就；支持键盘、移动端虚拟摇杆/冲刺/镜像触控与原生 Gamepad 手柄。

## 操作方式

| 操作 | 键盘 | 触屏 / 手柄 |
| :--- | :--- | :--- |
| 滚动移动 | `W A S D` / 方向键 | 左下角虚拟摇杆 / 左摇杆 |
| 跳跃 | `Space` | 右侧 `JUMP` 键 / `A` |
| 能量冲刺 | `Shift` | 右侧 `DASH` 键 / `X` |
| 切换视角 | `C` | 底部视角切换按钮 / `Y` |
| 快捷重开 / 暂停 | `R` / `Esc` | 底部工具栏 / `Start` |

## 技术栈

- **前端与构建**：React 19 + TypeScript 6 + Vite 8
- **3D 渲染与物理**：Babylon.js 9 (`@babylonjs/core`, `@babylonjs/loaders`) + `@babylonjs/havok` (Physics V2)
- **状态与动效**：Zustand 5（低频 UI 状态）、Motion 15
- **音频与校验**：原生 Web Audio API 实时合成、Zod 4
- **测试与质量门禁**：Vitest 5 + Testing Library、Playwright、ESLint 10

## 目录结构

```text
src/
  app/                 # React 页面、Canvas 宿主、HUD、弹窗、双语词条与样式
  game/
    core/              # GameEngine、GameSession、EventBus、固定步长时钟与性能遥测
    contracts/         # 领域类型、事件映射、Session 契约与资产清单定义
    systems/           # 输入、滚球物理控制、跟随相机、关卡机制、无尽生成器、工坊引擎、连击计分与成就存档
    feedback/          # 动态音频总控、视听反馈编排、情绪向导与触觉震动
    entities/          # 球体、金币、机关、星门动效、特效池与统一资产库
    themes/            # 深空星云穹顶、远景天体与统一光照材质预设
    adapters/          # Babylon/Havok 渲染物理适配、Web Audio 后端与本地存储适配
  content/
    levels/            # JSON 关卡配置 (orbit-01..08)
    themes/            # 主题视觉配置
    feedback/          # 双语情绪文案与音效映射
  store/               # Zustand UI 状态存储
  tests/               # 单元测试与物理回归测试
public/assets/         # 统一 3D 核心 GLB 模型与资产清单 manifest.json
screenshots/           # README 实机展示截图
```

## 快速开始

```bash
# 安装依赖
npm install

# 启动本地开发服务器 (默认 http://localhost:5173)
npm run dev

# 代码规范与架构依赖方向检查
npm run lint

# TypeScript 类型检查
npm run typecheck

# 运行单元测试
npm run test

# GLB 模型内嵌纹理 WebP 压缩优化与资产校验
npm run optimize:assets

# 生产构建（支持子路径环境变量 VITE_BASE_PATH=/starroam/）
npm run build

# 运行 Playwright Chromium WebGL2 端到端测试
npm run test:e2e
```

### 交互式 3D 资产展台

运行 `npm run dev` 后，可直接访问以下地址体验 360° 拖拽旋转、滚轮缩放与点击单资产参数检视：

- `http://localhost:5173/?showcase=board` — 12 项核心 GLB 资产同台总览
- `http://localhost:5173/?showcase=ball` — 主角能量球多角度特写
- `http://localhost:5173/?showcase=skins` — 6 款正式能量球皮肤实时对照
