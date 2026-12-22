# Codex 开发任务指令包：NoteSlide 科研演示编辑器（M1b 桌面客户端、完整版式库与持久化收官）

## 1. 背景与决策
- **M1a 已验收结项**：现有 `D:\CodexProjects\NoteSlide` 基线的模块化架构、编辑交互、离线 KaTeX 与无损 PDF 打印底座全部保留。
- **M1b 核心战略升级**：在复用 `src/` 共享内核的前提下，采用 **「一套 `src/`，双端构建」** 架构：
  1. 新增 **Electron 桌面客户端**（主形态），解决网页端打印弹窗、无法 `Ctrl+S` 原地存盘、剪贴板权限与跨机中文字体差异问题；
  2. 保留单文件离线网页版 `dist/index.html`（副产物），并补齐 IndexedDB 自动暂存与 `.noteslide` 文件导入导出；
  3. 补全全部科研版式库（共 10 个清晰版式入口，完整覆盖 CEE 示例全部 9 页 + 选色器 12/13/14 号版式），完成首版收官验收。

## 2. 输入文档与素材
1. `docs/NoteSlide_项目任务书_v0.4.md`
2. `docs/NoteSlide_M1b_技术规格书.md`
3. `docs/references/CEE_彩线便签示例.pptx`（提取全部 9 页真实图文与无损实验图）
4. `docs/references/CEE_便签选色器.html`（参考 12/13/14 号版式坐标）

## 3. M1b 必须完成的五大交付内容

### 3.1 Electron 桌面客户端与 Host Adapter 解耦
- 在 `src/` 中抽象 `host.js` 适配层，严禁把 Electron IPC 代码散落耦合进核心编辑器模块。
- `electron/` 主进程与 `preload.js` 严格开启 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`，并强制屏蔽一切外网请求。
- **一键静默直出 16∶9 矢量 PDF**：点击「导出 PDF」→ 渲染端执行字体/图片解码、文本预检与位图等大无损 PNG 准备 → 主进程弹出保存路径框并调用 `webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } })` 直接写盘，无任何系统打印弹窗与边距误选风险。
- **原生文件体验**：支持 `Ctrl/Cmd+S` 原地原子保存（先写临时文件再替换）、`Ctrl/Cmd+Shift+S` 另存为、`Ctrl/Cmd+O` 打开、窗口标题栏显示文件名与 `*` 未保存星号、未保存关闭提醒、最近打开文件列表，以及命令行传参打开 `.noteslide`（便于系统双击关联）。
- **原生剪贴板接图**：通过 `preload` 桥接 Electron `clipboard` API 与 DOM `paste` 互补，保证 Windows 截图工具、文件复制与实验画图窗口复制的图片可直接 `Ctrl+V` 置入便签。
- **离线内置中文字体**：桌面端打包开源无衬线中文字体（如 Noto Sans SC / 思源黑体 Regular & Bold，SIL OFL，附上开源许可文件），使跨机预览与导出 PDF 中文效果 100% 稳定一致。
- 提供桌面端本地启动命令与 Windows 离线可运行打包产物（如绿色解压即运行目录或便携 `.exe`，并写清 `README.md`）。

### 3.2 `.noteslide` 便携工程包与双层持久化
- 实现标准 ZIP 容器 `.noteslide`（含 `manifest.json`、`project.json` v2 及 `assets/<id>.<ext>` 无损原图），导出时对未引用资产执行清理并对重复内容去重。
- 桌面端与网页端 `.noteslide` 100% 双向互通：桌面端保存的工程可在网页版打开，网页版导出的工程也可在桌面端打开。
- 自动防丢：网页版接入 **IndexedDB** 自动暂存（支持高清大图无 5MB 限制），刷新/重开自动恢复；桌面端接入本地恢复快照，异常退出重启后提示恢复。
- 提供「新建空白工程」「打开 `.noteslide`」「保存 / 另存为」「重新载入 CEE 完整示例」入口。

### 3.3 完整版式库（10 个版式入口）与内置 9 页 CEE 完整示例
- 在 M1a 已有 3 种版式（`cover-minimal`、`three-column-cards`、`two-figure-compare`）基础上，严格按《M1b 技术规格书》坐标新增实现：
  1. `single-figure-conclusion`（单图与结论，P12）
  2. `four-metrics`（四格指标，CEE P3）
  3. `four-grid`（四图对照，P13）
  4. `six-grid`（六图对照，P14）
  5. `wide-figure-two-notes`（通栏大图与两条结论，CEE P8）
  6. `side-figure-notes`（主图与侧栏便签，支持一键「左右镜像」与可选底部结论条，同时覆盖 CEE P5 与 CEE P2）
  7. `summary-split`（总结与展望，含右侧可选致谢语，CEE P9）
- 所有新版式均须支持：无损切换版式（支持撤销）、便签增删复制排序、受约束的栏宽/图高比例拖动、PPT 文本工具栏、离线 KaTeX 公式、剪贴板换图与缩放、6 槽位全稿与单卡配色联动、文本溢出与小图告警。
- 提取 `CEE_彩线便签示例.pptx` 全部 9 页图文与无损原图，升级为内置默认完整示例工程，同时提供一份预先保存好的 `artifacts/m1b/cee_demo.noteslide` 示例工程包。

### 3.4 离线网页版持续保活
- `node build.mjs` 继续输出零外链可断网双击运行的 `dist/index.html`，同步拥有全部 10 种版式、KaTeX 离线公式、IndexedDB 自动恢复与 `.noteslide` 导入/导出能力。

### 3.5 M1b 交付件与全面验收要求
请通过 agy 回传以下完整交付件：
1. **双端可运行产物**：
   - Electron 桌面端可运行目录/便携包 + 启动/打包脚本；
   - 同源离线网页版 `dist/index.html` + 更新后的 `README.md`（含桌面端与网页端操作说明及开源字体许可说明）。
2. **示例工程与两份实测 PDF**：
   - `artifacts/m1b/cee_demo.noteslide`（完整 9 页 CEE 工程包）；
   - `artifacts/m1b/m1b_cee_full.pdf`（**由 Electron 桌面端一键静默直出**的完整 9 页 `960 × 540 pt` 矢量 PDF）；
   - `artifacts/m1b/m1b_e2e_edited.pdf`（在桌面端演练全流程后的实测 PDF：覆盖新增四图/六图/单图结论页、剪贴板贴异形图与缩放、拖动栏宽/图高比例、KaTeX 行内/行间公式、整稿与单卡改色、保存 `.noteslide` 后彻底重启应用重新打开再直出 PDF）。
3. **双端回归与自检报告（`docs/M1b_交付与自检报告.md`）**：
   - Electron 桌面端端到端测试结果（验证静默直出 PDF、原子 `Ctrl+S` 保存与重启重开 100% 还原、原生剪贴板接图、断网外部请求为 0、内置中文字体嵌入核验）；
   - 离线网页版 Chrome / Edge 断网回归结果（验证全部 10 种版式、IndexedDB 刷新恢复、与桌面端 `.noteslide` 互导、外部请求与异常均为 0）；
   - PDF 逐页核验报告（页数、页序、媒体框、嵌入字体含中文字体与 KaTeX、位图原画质、零编辑控件/手柄/告警残留）及桌面端工作区截图、已知问题清单。

## 4. 上报规则
- 若在 Windows 离线打包 Electron、获取开源中文字体许可/文件或 `webContents.printToPDF` 兼容性上遇到环境阻塞，整理「问题描述 + 2 个备选方案 + 推荐理由」经 agy 上报裁决；其余工程细节由 Codex 自主落地。