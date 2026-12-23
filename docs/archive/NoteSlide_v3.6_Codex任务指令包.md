# Codex（Astra6.3）开发任务指令包：NoteSlide v3.6（AI 深度协作引擎）

## 1. 任务目标与迭代纪律
请在 `D:\CodexProjects\NoteSlide` 当前 `v3.5.0` 基线上完成 **v3.6.0** 开发，打造「安全、高速、可审阅、可逆」的 AI 深度协作引擎。
- **小版本免重度独立审核**：保证 `tsc --noEmit` 0 报错、`node:test` 全绿、常驻 worker 加速实测与核心冒烟全通过、三端构建成功，交付简明 `docs/v3.6_更新摘要.md` 即可直接推进 `v4.0`。

## 2. 输入文档
1. `docs/NoteSlide_项目任务书_v3.6.md`
2. `docs/NoteSlide_v3.6_技术规格书.md`

## 3. v3.6 必做开发清单
1. **永久对象 ID + 乐观并发锁 + AI 编辑锁**：`inspect` 暴露稳定 `slideId / cardId / elementId` 与 `deckRevision`；`patch` 与 MCP 支持 `--slide-id / --card-id / --expected-revision`；实现页面与便签级 `aiLock`（GUI 右键可锁，AI 修改受限区域自动拦截）。
2. **10 个细粒度原子 MCP 工具 + `--dry-run`**：在 `ai/mcp/server.mjs`（与 `NoteSlide.exe --mcp`）补齐 `update_text / update_table / set_cell / add_annotation / set_layout / move_card / change_theme / diff / snapshot / restore`，支持 `dryRun: true` 预演不落盘。
3. **常驻无头渲染工作进程**：实现 `electron/headless-worker.mjs` 复用隐藏 Chromium 实例、字体与缓存（含 5 分钟空闲自动退出与父进程退出清理），在更新摘要中给出 10 次连续调用的冷/热耗时对比。
4. **桌面端外部修改检测 + AI 差异审阅弹窗**：`fs.watch` 监听外部修改，弹出新旧并排可视化差异审阅窗，支持逐项勾选接受/拒绝、全部接受/拒绝，应用合并为 1 步 Undo。
5. **Markdown 双向导出（`export-md`）**：实现纯函数 `src/core/md-deck-exporter.js`，支持 CLI / MCP / 文件导出菜单，并附 `node:test` 往返测试。
6. **视觉体检增强 + 可逆 `--layout-only` 修复**：补齐暗夜低对比度、自由层遮挡、表格过密、字号突变、公式超界与低分辨率检测；实现 `noteslide fix --layout-only`（绝不篡改文字和数字）。
7. **同步升级 `ai/skill/SKILL.md`**：将永久 ID、细粒度工具、`--dry-run`、常驻提速与 `export-md` 写入最新技能规范。

## 4. 轻量交付物
1. `release/NoteSlide-Portable-3.6.0-x64.exe`、`release/NoteSlide-Setup-3.6.0-x64.exe`、`dist/index.html`；
2. 简明 `docs/v3.6_更新摘要.md`（变更清单、常驻 worker 提速实测、`tsc` 与 `node:test` 结果、产物路径）。
