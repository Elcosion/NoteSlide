# Codex 开发任务指令包：NoteSlide v3.2（多风格母版体系、科研排版精修与视觉升级）

## 1. 任务目标
在 `D:\CodexProjects\NoteSlide` 当前 `v3.1.0（M8）` 基线上，一次性完成 **v3.2.0** 的 4 项核心精修 + 5 项高频科研演示增强，并将新增视觉属性同步扩展至 AI 接口引擎（CLI / MCP / Skill）。

## 2. 本阶段输入文档
1. `docs/NoteSlide_项目任务书_v3.2.md`
2. `docs/NoteSlide_v3.2_技术规格书.md`
3. 现有 `v3.1.0` 源码、测试套件、AI 接口与打包脚本

## 3. v3.2 必须完成的开发任务

### 3.1 多风格母版体系（3 套官方差异化视觉母版）
- 按《v3.2 技术规格书》1.1–1.3 节扩展 `NoteSlideProjectV4.theme.surface`（向后兼容历史工程，缺省回退 `apple-light`），实现三套官方预设：**`apple-light`（Apple 浅色 Bento）**、**`dark-keynote`（暗夜 Keynote，深炭黑底 `#111113` + 暗灰卡 `#1C1C1E`）**、**`swiss-paper`（学术纸感，暖白 `#FAF9F6` + `6 pt` 细线无阴影）**。
- 确保暗夜模式下 KaTeX 公式、页眉/页脚/文献角标、科研表格、高亮行、微底色卡片与 PDF/PNG 导出全部高对比清晰、零黑字贴黑底、零白边漏底。
- 右侧面板提供 3 格图文「风格母版」一步切换；在 `ai/templates/` 预置三套官方 `.nstpl` 母版文件，并支持 `文件 ▾ → 从官方母版新建`。

### 3.2 4 项实机体验精修
1. **消除「上重下轻」留白失衡**：为文本块与表格块实现 `verticalAlign: 'auto' | 'top' | 'middle' | 'bottom'`；`auto` 模式下填充率 `< 0.72` 时自动光学偏上居中（45%/55%），`>= 0.72` 平滑切回顶对齐；同步组按全组最大填充率统一对齐；右侧面板补齐 Apple 分段胶囊手动接管开关。
2. **表格列宽小药丸 Y 轴平滑跟随**：移除固定第 2 行的定位，鼠标靠近表格列缝时小药丸沿 Y 轴平滑跟随指针（钳制在表格上下安全范围内），离开淡隐、双击复位均分。
3. **放映画笔停顿矫正扩充**：在 `src/core/ink-stroke.js` 中补齐末尾停顿 `≥ 350 ms` 自动识别 **矩形/圆角高亮框** 与 **标准矢量箭头**（保留椭圆/正圆与直线），并补齐对应 `node:test` 几何识别单元测试。

### 3.3 5 项科研演示增强
1. **表格「高亮重点行」**：支持 `CardTableBlock.highlightRows`，表格浮条与右侧面板提供一键「高亮此行」（浅色 9% / 暗夜 18% 主题/彩线透明底纹 + 微加粗，换配色联动，支持 Undo）。
2. **单页「参考文献 / 来源角标」**：支持 `SlideNodeV4.citation`（空时占高 `0 pt` 零留白，填写后以 `9.5 pt` 浅灰字紧贴便签区底沿显示，支持斜体/上标，不与页脚/进度条冲突，画布与右侧面板双入口编辑）。
3. **便签「微底色强调」**：支持 `CardV4.tinted`，右侧与右键菜单一键开关（浅色 5% / 暗夜 12% 柔和混色强调，换配色联动）。
4. **放映态「克制过场动效」**：支持 `NoteSlideProjectV4.transition`（`[ 无 | 淡入 | 轻推 ]`，`≤ 200 ms`，双屏同步，不干扰逐卡显现，尊重 `prefers-reduced-motion`）。
5. **全稿「一键批量去白边」**：`文件 ▾` 与 `Ctrl+K` 新增入口，一键对全稿未裁切实验图执行非破坏性去白边，合并为 1 步 `Ctrl+Z` 撤销并弹出统计轻提示。

### 3.4 AI 接口同步升级与质量门禁
- 同步升级 `ai/schema/ai-deck.schema.json`、`src/core/ai-compiler.js`、`ai/mcp/server.mjs` 与 `ai/skill/SKILL.md`，支持新母版与全部新增视觉字段。
- 保持五层清晰架构、`tsc --noEmit` 0 报错、`node:test` 全绿、切页 P95 `< 7 ms`、双端断网 0 外链 0 报错、PE 蓝底图标断言通过。
- 产出 `release/NoteSlide-Portable-3.2.0-x64.exe`（空白目录隔离实测通过）、`release/NoteSlide-Setup-3.2.0-x64.exe`（可选路径 + `.noteslide`/`.nstpl` 双关联）与 `dist/index.html`。

## 4. v3.2 必须交付的验收铁证
请通过 agy 回传：
1. **分发产物**：单文件便携版 `NoteSlide-Portable-3.2.0-x64.exe`、安装版 `NoteSlide-Setup-3.2.0-x64.exe`、网页版 `dist/index.html`、`README.md` 及 `ai/templates/` 三套官方 `.nstpl`。
2. **实测产物（放于 `artifacts/v3.2/`）**：
   - `dark_keynote_showcase.noteslide` & `dark_keynote_showcase.pdf`（暗夜 Keynote 母版实测：含黑底图、KaTeX 公式、微底色强调卡、高亮重点行科研表、单页文献来源角标、稀疏表格视觉居中）；
   - `swiss_paper_showcase.pdf`（学术纸感母版实测）；
   - `ai_dark_build.pdf`（由 `noteslide-cli build --template ai/templates/dark-keynote.nstpl` 实测生成的暗夜风 AI 讲稿）。
3. **关键截图与自检报告（`docs/v3.2_交付与自检报告.md`）**：
   - 截图展示：三套官方母版（浅色 Bento / 暗夜 Keynote / 学术纸感）视觉对比、稀疏文本/表格视觉居中前后对比、表格列宽药丸随 Y 轴移动位置、放映画笔停顿矫正的圆角框与箭头、表格高亮行 + 微底色强调卡 + 单页文献来源角标；
   - `tsc --noEmit` 0 报错、`node:test` 全绿（含新形状矫正、视觉居中与 AI 新字段测试）、全稿一键批量去白边实测、单文件便携版空白目录实测、PE 图标断言与切页 P95 `< 7 ms`。
