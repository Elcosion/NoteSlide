# NoteSlide v3.6 技术规格书（AI 深度协作引擎）

适用版本：v3.6.0　｜　配套版本：任务书 v3.6
代码基线：`D:\CodexProjects\NoteSlide`（v3.5.0 基线）　｜　日期：2026 年 12 月 23 日

---

## 一、永久对象 ID、并发版本摘要与 AI 编辑锁

### 1.1 稳定 ID 与乐观并发控制
- **稳定语义 ID**：`SlideNodeV4.id`、`CardV4.id`、`FreeCanvasElement.id` 在 `noteslide inspect` 与 MCP `noteslide_inspect_deck` 中完整暴露（同时支持用户或 AI 赋予可读别名如 `slideKey: "resolution-summary"`、`cardKey: "main-figure"`）。
- **工程版本摘要（`deckRevision`）**：基于序列化核心内容计算的短 SHA-256 哈希；CLI `patch` 与 MCP 写工具支持可选参数 `--expected-revision <hash>`，若文件已被桌面端手动修改导致哈希不匹配，直接返回 `CONFLICT_REVISION` 结构化错误，杜绝静默覆盖人工心血。
- **AI 编辑锁（`aiLock`）**：
  - 在 `SlideNodeV4` 与 `CardV4` 增量支持可选 `aiLock?: { locked?: boolean; lockLayout?: boolean; lockText?: boolean; lockImage?: boolean; lockAnnotations?: boolean }`；
  - 桌面端右键便签/页面可一键勾选「AI 只读锁定」（角标显示极轻小锁图标，导出 PDF 隐藏）；AI 试图修改被锁区域时，编译器拦截并返回清晰拒绝理由。

---

## 二、细粒度原子 MCP 工具与 `--dry-run` 预演

在 `ai/mcp/server.mjs`（同步 `NoteSlide.exe --mcp`）扩展 10 个细粒度原子工具，实现改一个字或一个单元格无需重写整页：
1. `noteslide_update_text`：按 `slideId + cardId/elementId + blockIndex` 更新文本/公式；
2. `noteslide_update_table`：更新整张表格数据、表头、高亮行与列对齐；
3. `noteslide_set_cell`：精准修改指定 `(row, col)` 单元格内容；
4. `noteslide_add_annotation`：向指定图片追加或更新归一化坐标矢量标注（支持 `rect / arrow / label / magnifier`）；
5. `noteslide_set_layout`：调整卡片比例权重、切换版式或重置 `autoLayout`；
6. `noteslide_move_card`：移动或交换两张便签位置；
7. `noteslide_change_theme`：切换母版材质（`apple-light / dark-keynote / swiss-paper / pure-white`）、配色或字体；
8. `noteslide_diff`：语义级对比两个 `.noteslide` 工程，返回逐页/逐卡变更摘要 JSON；
9. `noteslide_snapshot` / `noteslide_restore`：在本地备份区创建命名快照并随时一键回滚。
- **预演模式（`--dry-run`）**：CLI `patch` 与 MCP 写工具均支持 `dryRun: true`——不修改磁盘原文件，仅在内存中试算并返回受影响页的变更摘要、排版体检结果与临时预览 PNG 路径。

---

## 三、常驻无头渲染工作进程（MCP & CLI 加速）

- **问题**：此前每次调用 MCP 渲染或体检工具都会冷启一次完整 Electron/Chromium 子进程（耗时数秒），连续执行 10 次修改体验拖沓。
- **架构设计（`electron/headless-worker.mjs`）**：
  - 当 `noteslide-mcp` 启动（或 CLI 传入 `--daemon`）时，拉起 1 个后台隐藏的无头 Electron/Chromium 隔离工作进程，通过本地 stdio / 命名管道 JSON-RPC 通信；
  - 进程内常驻复用：已初始化的隐藏 `BrowserWindow`、已加载的 Noto Sans/Serif & KaTeX 字体、已编译样式表与按页哈希缓存的诊断结果；
  - **资源与生命周期纪律**：设置空闲超时（默认 `5 分钟` 无调用自动退出释放内存），父进程断开时立即优雅退出，零僵尸进程残留；单页重渲染目标从数秒降至数百毫秒级。

---

## 四、桌面端 AI 修改差异预览 & 外部变更检测

- **外部文件变更监听**：桌面端对已打开且存在本地路径的 `.noteslide` 文件启用轻量 `fs.watch`（防抖 `500 ms`，严格忽略本进程自身保存引发的事件）。
- **差异审阅弹窗（Apple 风格）**：
  - 当 Codex / CLI 在外部更新了当前打开的工程时，画布顶部弹出柔和提示条：`文件已在外部更新（AI 修改了 N 处） [审阅差异] [直接载入] [忽略]`；
  - 点击「审阅差异」打开居中审阅面板：
    * 左侧列出语义变更清单（如 `第 3 页 · 替换实验图`、`第 5 页 · 精简正文 32 字`、`第 12 页 · 新增备用页`）；
    * 右侧展示该页 **旧版 vs 新版并排可视化缩略预览** 及具体改动字段；
    * 每项变更支持勾选接受/拒绝，底部提供 **`[应用已选更改]` `[全部接受]` `[全部拒绝]`**，应用后合并为 1 步 Undo，随时可 `Ctrl+Z` 撤回！

---

## 五、Markdown 双向导出（`export-md`）与视觉体检增强

### 5.1 Markdown 双向导出（`src/core/md-deck-exporter.js`）
- 新增 `noteslide export-md <deck.noteslide> -o <out.md> [--assets-dir <dir>]`（及 MCP `noteslide_export_markdown`、文件导出子菜单 `导出为 Markdown (.md)`）：
  - 将 `.noteslide` 工程准确还原为干净可读的 NoteSlide Markdown：保留 YAML 全局配置、每页 `layout / id / title / subtitle / reveal / backup / citation / notes`、每张卡的 `id / tinted / step / align`、原生 `$...$`/`$$...$$` LaTeX、Markdown 管道表（含 `{highlight}`）、底部 `> 结论 | 正文` 以及抽出的图片路径引用；
  - 纯函数实现，经 `node:test` 验证 `md → .noteslide → md` 核心语义往返无损。

### 5.2 全稿视觉体检增强 + 可逆自动修排版（`noteslide fix --layout-only`）
- 扩展 `check` 体检项（每项返回 `slideIndex / slideId / cardId / severity / code / recommendedAction / detail`）：
  1. 标题与正文重叠 / 自由层元素严重遮挡正文；
  2. 暗夜模式下透明图片深色坐标轴/文字低对比度告警（采样像素亮度对比）；
  3. 表格文字过密（行高受挤压或列宽失衡）；
  4. 相邻同类型页面正文有效字号突变（差值 `≥ 3 pt`）；
  5. KaTeX 行间公式横向超界；
  6. 图片有效分辨率低于放映清晰度阈值（`有效 DPI 偏低`）。
- 新增 **`noteslide fix <deck.noteslide> --layout-only [-o <out.noteslide>]`**：
  - **绝对红线**：严禁修改任何科研文字、公式与数据表数字；
  - 仅执行可逆排版修复：重置失衡的手动分割比例回 `autoLayout`、对未裁切白边图执行无损 `autoTrim`、修正稀疏块光学居中与同步组基线对齐，并返回修复前后体检对比报告。
