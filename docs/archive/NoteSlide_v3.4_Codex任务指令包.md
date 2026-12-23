# Codex（Astra6.3）开发任务指令包：NoteSlide v3.4（顶栏设置重构、AI 零配置引擎与高标杆自主精修）

## 1. 使命与高标杆目标（给 Astra6.3 的特别授权）
负责人明确要求：**为你设定一个非常高的目标，不仅要把 v3.4 的核心功能做到位，还要持续从各个维度主动想办法优化 NoteSlide**。

请以 **Apple Keynote 的克制美学 + Linear 的极速手感 + 顶级开发者工具的 AI 友好度** 为标杆，在 `D:\CodexProjects\NoteSlide`（v3.3.0 基线）上完成以下两大块工作：
1. **落地 v3.4 全部既定规格**（顶栏 `文件 ▾` 归位瘦身 + 独立 `设置` 中心 + 零配置 AI 接入 + NoteSlide Markdown 写稿 + 拼图自审 + 单页 `patch` + 可执行体检）；
2. **自主深度巡检与全维度优化**：在开发过程中主动审查现有 UI、交互、排版边界、暗夜/纸感细节、性能瓶颈与代码结构，发现任何不够优雅、不够顺手或存在隐患的地方，直接一并高标准修好，并在 `docs/v3.4_更新摘要.md` 中单列「Astra6.3 自主优化清单」说明你的改进与收益。

> **小版本快迭代纪律**：本轮继续跳过耗时的独立审核线程、2,000 次长压测与逐页像素 MAE 审计；保证 **`tsc --noEmit` 0 报错、`node:test` 全绿、三端构建与核心冒烟全通过**，产出简明 `docs/v3.4_更新摘要.md` 即可直接交付。

## 2. 本阶段输入文档
1. `docs/NoteSlide_项目任务书_v3.4.md`
2. `docs/NoteSlide_v3.4_技术规格书.md`

## 3. v3.4 必做开发清单

### 3.1 顶栏 `文件 ▾` 归位瘦身 + 独立 Apple 风格 `设置` 中心
- 将 `文件 ▾` 移出左侧栏，放到顶部 38 px 融合标签栏最左侧（NoteSlide 图标旁），菜单彻底瘦身为 4 组纯粹文件/导入导出项（导出折叠为子菜单，去掉自动保存/外观默认/去白边/关于等杂项）。
- 左侧栏顶行收拢为 `[ 保存 | ↶ | ↷ | 📌 ]`，与右侧栏顶行视觉严格对称。
- 顶部 38 px 栏右侧新增 `⚙`（`Ctrl+,`），弹出 Apple 风格左右分栏 **「设置」** 弹窗，含 4 个分区：**通用与外观**、**AI 接入**、**数据与备份**、**关于 NoteSlide**。

### 3.2 零配置「一键接入 AI」
- 实现 `NoteSlide.exe --cli <subcommand>` 与 `NoteSlide.exe --mcp` 原生无头入口（免外部 Node.js 依赖）。
- 打包 `bin/noteslide.cmd` 并在安装向导默认勾选注册到用户级 `PATH`（广播生效）。
- 在「设置 → AI 接入」实现：实时检测 `noteslide` PATH 状态 + **一键注册全局命令** + **一键安装到 Codex 技能**（自动写入 `%USERPROFILE%\.codex\skills\noteslide\SKILL.md` 并填好本机真实路径）+ **一键复制 MCP 配置与 AI 示例提示词**。

### 3.3 NoteSlide Markdown 写稿 + 拼图自审 + 单页 Patch + 可执行体检
1. **NoteSlide Markdown 解析器（`src/core/md-deck-parser.js`）**：`noteslide build` 与 MCP 同步支持 `.md` 输入（`---` 分页、YAML 头部、`###` 建卡、`![](fig.png){trim}`、动态 SVG 代码块、原生 `$...$`/`$$...$$` LaTeX、管道表高亮行、`> 结论 | 正文`），附完整 `node:test` 单测。
2. **全稿拼图总览（`--contact-sheet`）**：CLI 与 MCP 支持将全稿渲染为 1 张带大号页码徽标的 3×N / 4×N 高清总览大图，极大节省多模态 AI 视觉自审 Token。
3. **单页原子补丁（`noteslide patch` & MCP `noteslide_patch_slide`）**：支持按页号替换单页 Markdown/JSON、单卡换图、更新备注与末尾追加备用页，100% 保留其他页的人工微调。
4. **可执行 `check` 体检**：`diagnostics` 新增 `overflowLines`、`currentChars`、`maxCharsEstimate`、`recommendedAction` 字段。
5. 同步升级内置 `ai/skill/SKILL.md`（优先推荐 AI 使用 Markdown 写稿 + `--contact-sheet` 1 图自审 + `patch` 局部修正的黄金闭环）。

### 3.4 Astra6.3 自主高标杆优化（开放发挥）
- 在不破坏核心架构红线（离线零外链、`.noteslide`/`.nstpl`、向后兼容 v4、克制 Apple 风格）的前提下，自主挖掘并落地 3–6 项真正提升日用幸福感或 AI 协同效率的深层优化。

## 4. 轻量交付物
1. 最新三件套：`release/NoteSlide-Portable-3.4.0-x64.exe`、`release/NoteSlide-Setup-3.4.0-x64.exe`、`dist/index.html`；
2. 1 份由 NoteSlide Markdown 编译生成的实测产物（放于 `artifacts/v3.4/`：`.md` 源文件 + `.noteslide` + `.pdf` + `contact_sheet.png`）；
3. 简明 `docs/v3.4_更新摘要.md`（改动清单、Astra6.3 自主优化清单、`tsc` 与 `node:test` 结果、产物路径）。
