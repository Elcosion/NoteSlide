# Codex 开发任务指令包：NoteSlide v3.1（M8 体验终极精修 + AI 原生接口引擎）

## 1. 任务目标
在 `D:\CodexProjects\NoteSlide` 当前 `v3.0.1` 基线上，一次性完成 **v3.1.0（M8）** 两大核心模块交付：
1. **8 项人机交互与工程体验精修**：`.nstpl` 独立模板格式与关联、便签逐卡显现 + 动态 SVG 规范、电影级平滑变量线宽红笔 + 停顿自动拉直/成圆、图片图注空态自动折叠、本地路径零卡顿后台自动保存（ZIP 图片 `STORE` 直存 + 防冲刷 5 版备份）、修复 `?`/`？` 快捷键并补右下角图标、左侧多选批量设备用页与整组拖拽移动、移除菜单中的 CEE 示例与多余箭头；
2. **AI 原生接口引擎**：交付 `noteslide-cli`（无头编译/自检/读取/渲染）、`noteslide-mcp`（标准本地 stdio MCP Server）及开箱即用的 `ai/skill/SKILL.md`，让 AI 智能体能够默认调用 NoteSlide 自动生成、自我体检修正并导出高质量科研 PPT。

## 2. 本阶段输入文档
1. `docs/NoteSlide_项目任务书_v3.1.md`
2. `docs/NoteSlide_v3.1_M8_技术规格书.md`
3. 现有 `v3.0.1` 源码、构建/打包/安装脚本与测试套件

## 3. v3.1（M8）必须完成的开发清单

### 3.1 8 项体验精修（全部必做）
1. **独立模板后缀 `.nstpl`**：
   - `manifest.json` 支持 `kind: 'deck' | 'template'`；`文件 ▾` 新增「另存为模板 (.nstpl)…」与「从模板新建…」；
   - 打开/双击 `.nstpl` 自动创建未命名新稿（`Ctrl+S` 弹另存为 `.noteslide`，绝不覆盖原模板）；
   - 制作 `assets/tpl.ico`，安装包同时注册 `.noteslide`（`doc.ico`）与 `.nstpl`（`tpl.ico`）关联。
2. **便签逐卡显现 + 动态 SVG 规范**：
   - 实现 `SlideNodeV4.revealEnabled` 与 `CardV4.revealStep`：右侧开关一键开启逐卡显现并标步序角标（PDF 隐藏），放映态翻页柔和淡入、回退优雅收起，导出 PDF/PNG 默认输出完整终态；
   - 在 `src/core/svg-sanitizer.js` 固化动态 SVG 安全规则（支持自包含 CSS `@keyframes`、剥离脚本与外链、打印态自动冻结清晰静帧）。
3. **平滑变量线宽红笔 + 停顿智能矫正（`src/core/ink-stroke.js`）**：
   - 引入低通滤波平滑 + 速度感应动态线宽 + 贝塞尔饱满闭合轮廓，彻底消除图 1 折线颗粒感与蛇爬感；
   - 实现「末尾静止停顿 `≥ 350 ms`」自动识别闭合圈→标准椭圆/圆、直线→标准直线/箭头；快画保留自然笔锋；保留长按+位移自动触发、`E` 擦除与双屏同步。
4. **图片框图注空态自动折叠**：
   - 图片便签图注为空时自动折叠占高 `0 pt`，释放 100% 高度给实验图；悬停/选中提供极轻 `+ 图注` 入口按需展开。
5. **零卡顿本地自动保存**：
   - ZIP 打包对 PNG/JPG/WebP 采用 `STORE`（不重压缩）；对已有 `filePath` 的工程启用 `2.5 s` 防抖后台原子自动保存（`文件 ▾` 可开关，默认开）；
   - 滚动 5 版备份仅在「打开后首存」「手动 `Ctrl+S`」「距上次备份 `≥ 10 分钟`」时记点，严防自动保存刷掉历史备份。
6. **修复 `?` 快捷键 + 右下浮标入口**：
   - 兼容英文 `?`、中文全角 `？` 与 `Shift + Slash`（非输入态）；在右下浮标补充 `?` 图标按钮。
7. **左侧多选批量操作与整体拖拽**：
   - 左侧缩略图支持 `Ctrl / Shift` 多选；右键支持批量设为/取消备用页、批量复制与删除；拖动任意选中页可将整组选中页保持相对顺序整体重排（显示 `移动 N 页` 徽标，1 步 Undo）。
8. **清理菜单中的 CEE 示例与箭头**：
   - 从用户菜单与 `Ctrl+K` 移出 CEE 科研示例，将 `载入示例 ▾` 直接改为一级菜单项 **`快速上手教程`**（无二级展开箭头）。

### 3.2 AI 原生接口引擎（核心交付）
1. **声明式 AI Schema 与编译器**：
   - 交付 `ai/schema/ai-deck.schema.json` 与纯函数编译器 `src/core/ai-compiler.js`（支持 `.nstpl` 模板继承、Markdown/KaTeX 文本解析、本地图与动态 SVG 嵌入、`autoTrim`、归一化标注、二维数组科研表格、逐卡显现与备用页）。
2. **无头命令行 `noteslide-cli`（`bin/noteslide-cli.mjs` & `NoteSlide.exe --cli`）**：
   - 实现 `build`（支持 `--template` / `-o` / `--pdf` / `--handout` / `--png-dir` / `--scale` / `--include-backup` / `--open`）、`check`、`inspect`、`render`、`schema` 五个子命令；
   - `build` 与 `check` 必须经由真实无头 Electron/Chromium 渲染测算，输出结构化 JSON 诊断报告（精确上报溢出、字号压至下限、小图告警与产物路径）。
3. **本地 MCP Server（`ai/mcp/server.mjs`）**：
   - 实现标准 MCP stdio 协议（零联网依赖），暴露《技术规格书》2.3 节全部 10 个原子工具，附 `ai/mcp/mcp-config.example.json`。
4. **开箱即用 Agent Skill（`ai/skill/SKILL.md`）**：
   - 交付完整技能说明书、13 版式速查、动态科研 SVG 指南、AI 排版自检闭环流程及 `ai/examples/demo_ai_deck.json` 可运行示例。

### 3.3 极致工程质量与分发要求
- 保持五层清晰架构（`src/core/` 零 DOM）、`tsc --noEmit` 0 报错、`node:test` 新增单测覆盖 `ink-stroke`、`svg-sanitizer`、`ai-compiler`、`.nstpl` 与自动保存备份节流；
- 产出 `release/NoteSlide-Portable-3.1.0-x64.exe`（空白目录隔离实测通过）、`release/NoteSlide-Setup-3.1.0-x64.exe`（可选路径 + `.noteslide`/`.nstpl` 双关联）、`dist/index.html`（零外链单文件网页版）。

## 4. v3.1（M8）必须交付的验收铁证
请通过 agy 回传：
1. **分发产物**：单文件便携版 `NoteSlide-Portable-3.1.0-x64.exe`、安装版 `NoteSlide-Setup-3.1.0-x64.exe`、网页版 `dist/index.html`、`README.md`。
2. **AI 引擎端到端实测产物（放于 `artifacts/v3.1/`）**：
   - `ai_template.nstpl`（自定义科研模板）；
   - `ai_generated.noteslide`、`ai_generated.pdf`、`ai_generated_pngs/`（由 `noteslide-cli build --template ai_template.nstpl` 真实编译生成，含动态科研 SVG、逐卡显现、表格、KaTeX 公式与自动去白边）；
   - `ai_check_overflow.json`（故意制造超长文案触发真实 Chromium 溢出诊断的 JSON 输出）与 `ai_check_clean.json`（修正后零警告 JSON 输出）；
   - `mcp_e2e_transcript.json`（通过真实 stdio MCP 客户端调用工具链完成建稿→体检→渲染单页 PNG→导出 PDF 的自动化实测记录）。
3. **关键截图与自检报告（`docs/v3.1_交付与自检报告.md`）**：
   - 截图展示：平滑变量线宽红笔 + 停顿矫正后的标准圆/直线对比、空图注自动折叠释放图高对比、左侧多选整体拖拽与批量设备用页、扁平化后的「快速上手教程」菜单与右下角 `?` 图标、AI 生成讲稿渲染图；
   - 自动保存耗时实测（10 MB 级文稿 `STORE` 落盘耗时）与 5 版滚动备份防冲刷测试、`tsc --noEmit` 0 报错、`node:test` 全绿、PE 图标断言、空白目录单文件便携版实测、双端断网 0 外链 0 报错与切页 P95 `< 7 ms`。
