# Codex（Astra6.3）开发任务指令包：NoteSlide v3.5（科研图工作流 + 苹果美学收口）

## 1. 任务目标与迭代纪律
请在 `D:\CodexProjects\NoteSlide` 当前 `v3.4.0` 基线上完成 **v3.5.0** 开发。
- 本轮结合负责人最新反馈与你提出的 Top 科研图/视觉建议，聚焦「科研图工作流 + 苹果美学收口」。
- **小版本免重度独立审核**：保证 `tsc --noEmit` 0 报错、`node:test` 全绿、三端（安装版/单文件便携版/单文件网页版）构建成功并完成核心冒烟，交付简明 `docs/v3.5_更新摘要.md` 即可直接回传，**无需启动独立审核线程或 2,000 次压测**。

## 2. 输入文档
1. `docs/NoteSlide_项目任务书_v3.5.md`
2. `docs/NoteSlide_v3.5_技术规格书.md`

## 3. v3.5 必做开发清单
1. **右侧栏归位 + 全稿逐卡显现**：将「风格母版」与「彩线配色」移入「全稿设置」；在「全稿设置」新增「全稿默认逐卡显现」开关（单页可覆盖）。
2. **上下文智能格式栏 + 统一 SVG 线性图标**：居中悬浮岛随选区动态切换操作组；彻底将界面残留 Emoji/杂乱符号替换为统一 `1.6 px` 描边的本地 SVG 线性图标。
3. **Apple 风格科研表格重构**：启用 `tabular-nums` 等宽数字、加大留白、柔和微圆角表头底纹、去生硬外框线、仅留 `0.5 pt` 细水平线（可选柔和斑马纹），并新增数字列小数点 / `±` 对齐。
4. **`Pure White` 无边界母版**：新增 `pure-white` 材质预设（纯白、无框无阴影、Bento 底层不变），附 `ai/templates/pure-white.nstpl` 并同步至 AI Schema。
5. **换图保留裁切、缩放与标注**：修复 `images.js` 与 `ai-compiler.js`，换图默认保留裁切/缩放/标注，宽高比偏差 `> 8%` 时给出柔和提醒。
6. **本地实验图链接与一键刷新**：记录 `imageSource`（`localPath / fileHash / mtimeMs`）同时保留嵌入副本；启动/聚焦/手动检查自动发现更新并支持一键刷新（1 步 Undo，保留标注与裁切）。
7. **直接导入 PDF 科研图**：支持本地单页/多页选页导入 `.pdf` 科研图（高 DPI 清晰渲染 + 自动去白边 + 支持本地链接刷新）。
8. **科研图局部放大镜**：支持圆形/矩形 ROI 采样框 + 细连接线 + 高清局部放大特写框，完整支持 PDF/PNG/PPTX 导出。
9. **修复便携版 Skill 稳定路径**：在 `%LOCALAPPDATA%\NoteSlide\bin\noteslide.cmd` 维护稳定转发入口，每次新版启动自动刷新指向并在检测到旧 `SKILL.md` 路径失效时自动修复。

## 4. 轻量交付物
1. `release/NoteSlide-Portable-3.5.0-x64.exe`、`release/NoteSlide-Setup-3.5.0-x64.exe`、`dist/index.html`、`ai/templates/pure-white.nstpl`；
2. 简明 `docs/v3.5_更新摘要.md`（变更清单、`tsc` 与 `node:test` 结果、核心冒烟记录与产物路径）。
