# Codex 开发任务指令包：NoteSlide v3.3（自由层双轨共存、极简降噪、PPTX 导出与模板学习）

## 1. 任务目标与轻量交付要求（重要）
请在 `D:\CodexProjects\NoteSlide` 当前 `v3.2.0` 基线上完成 **v3.3.0** 开发。
- **本轮为小版本快迭代，明确取消重度独立审核**：
  - 完成开发后只需确保：**`tsc --noEmit` 0 错误、`node:test` 全绿、Electron 便携版/安装版与单文件网页版构建成功、新功能基础冒烟通过**即可直接交付；
  - **不要**花费时间做 2,000 次切页压测、**不要**做逐页 2× PDFium 像素 MAE 审计、**不要**写长篇大论的自检报告——只需输出一份简洁明了的 `docs/v3.3_更新摘要.md`（改动清单 + 测试结果 + 产物路径）供负责人实机试用！

## 2. 输入文档
1. `docs/NoteSlide_项目任务书_v3.3.md`
2. `docs/NoteSlide_v3.3_技术规格书.md`

## 3. v3.3 必须完成的七大开发任务

### 3.1 Bento 底盘 + 自由层双轨共存
- 扩展 `SlideNodeV4.freeElements`（`free-text`、`free-image`、`free-table`），渲染于 Bento 便签层之上、页脚与 Logo 之下，支持 `zIndex` 置顶/上移/下移/置底。
- 在顶栏居中悬浮岛 `+ 便签` 旁新增 3 枚极简紧凑图标按钮：`T`（纯文本框）、`🖼`（独立图片）、`⊞`（独立表格）。
- 自由元素支持直接拖 8 方向边角调大小（图片四角锁比例、`Shift` 解锁）、自由移动、**允许图片间及图片与便签局部重叠**、带轻量磁吸对齐线（`Alt` 暂禁），自由文本框保持**单击即打字**；全支持 `Delete` 与 `Ctrl+Z`，导出 PDF/PNG/PPTX 零编辑框残留。

### 3.2 默认去装饰 + 右侧栏上下文极简重构
- **默认去装饰**：全稿默认 `theme.hideAllAccents = true`（彩线默认隐藏）；新建便签首选极简空白卡，不再默认塞 `01` 步骤标与强制标题。
- **右侧栏瘦身重构**：改为顶部双视图分段切换 **`[ 当前选中 | 全稿设置 ]`**：
  - `当前选中` 严格按上下文仅显示当前对象最高频的 3–5 项（未选元素仅看版式与风格配色；选图只看标注/裁切/去白边/缩放；选表只看表头高亮/高亮行/增删行列/合并拆分/对齐）；
  - `全稿设置` 集中收纳低频项（隐藏全稿彩线、全稿字体、Logo、页脚页码、进度条、翻页动效）。

### 3.3 表格编辑升级（表头默认高亮 + 合并拆分）
- 表头行（第 1 行，`hasHeaderRow: true`）**默认自动应用柔和主题高亮底纹 + 粗体**（浅色 8% / 暗夜 18% 主题主色透明底纹，三套母版均协调）。
- 支持多选相邻单元格 **合并单元格 / 拆分单元格（`merges`）**，以及右键/浮条增删行列、紧凑/标准行高切换、列对齐快捷按钮。

### 3.4 放映态红笔 `Ctrl+Z` 撤销 / `Ctrl+Y` 重做
- 为放映态每页临时笔迹维护独立 `undoStack` / `redoStack`，支持 `Ctrl/Cmd+Z` 撤回上一笔（含误按 `E` 清空可撤回）与 `Ctrl/Cmd+Y` / `Ctrl+Shift+Z` 重做，双屏实时同步，退出自动清空不标脏原稿。

### 3.5 离线单向导出 `.pptx`
- 离线集成纯 JS `pptxgenjs`（零外链），在 `文件 ▾` 与 `Ctrl+K` 新增「导出为 PowerPoint (.pptx)…」。
- 将 16∶9 页面（`13.333×7.5 in`）中的背景、便签、可见彩线、原生可编辑文本框、原生可编辑表格（含表头高亮与合并单元格）、无损裁切图（含标注）、自由层元素（保 `zIndex`）、KaTeX 公式（高分透明图防乱码）与演讲者备注准确导出为 `.pptx`。

### 3.6 从 `.pptx` 学习提取 `.nstpl` 模板
- 在 `文件 ▾` 新增「从 PPTX 提取模板 (.nstpl)…」，纯 JS 离线解析外部 `.pptx` 的 `theme1.xml`、母版背景、6 槽位色板、字体与页眉/四角小尺寸母版 Logo，自动映射生成 NoteSlide `.nstpl` 模板并在新标签页打开预览（含封面/内容/表格 3 页示例）。

### 3.7 AI 接口同步更新
- 同步更新 `ai/schema/ai-deck.schema.json`、`src/core/ai-compiler.js`、`bin/noteslide-cli.mjs`（补 `render --pptx` 与 `extract-template`）、`ai/mcp/server.mjs`（补 `noteslide_export_pptx` 与 `noteslide_extract_template`）及 `ai/skill/SKILL.md`。

## 4. 轻量交付物（快速交付，不做重度审核）
1. 最新构建产物：`release/NoteSlide-Portable-3.3.0-x64.exe`、`release/NoteSlide-Setup-3.3.0-x64.exe`、`dist/index.html`；
2. 1 份实测导出 `.pptx` 与 1 份从 `.pptx` 提取生成的 `.nstpl`（放于 `artifacts/v3.3/`）；
3. 简明 `docs/v3.3_更新摘要.md`（15–30 行：变更要点、`tsc --noEmit` 与 `node:test` 结果、产物路径）。
