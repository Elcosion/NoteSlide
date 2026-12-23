# Codex（Astra6.3）开发任务指令包：NoteSlide v5.0（人机实时协同科研演示平台大版本里程碑）

## 1. 任务目标与大版本验收纪律
请在 `D:\CodexProjects\NoteSlide` 当前 `v4.4.0` 基线上完成 **v5.0.0 旗舰大版本** 开发。
- **【重要：本轮为 v5.0 正式大版本里程碑，恢复完整验收与独立审核】**：
  - 除高质量落地全部人机实时协同能力外，必须跑通 30 项 AI 任务评测集、2,000 次切页 P95 `< 7 ms` 基准、三端断网 0 外链 0 报错回归、`audit-public` 脱敏校验、PE 图标断言与空白目录单文件便携版实测，交付详尽的 `docs/v5.0_交付与自检报告.md` 供独立审核线程终审放行！

## 2. 输入文档
1. `docs/NoteSlide_项目任务书_v5.0.md`
2. `docs/NoteSlide_v5.0_技术规格书.md`

## 3. v5.0 必做开发清单
1. **本地实时编辑器会话桥**：主进程启动 `127.0.0.1` + 随机 `sessionToken` 会话桥，MCP/CLI 优先连活跃会话直接读取当前活动文档、当前页、选区与未保存内存态，修改结果实时回传窗口供预览接受/拒绝（1 步 `Ctrl+Z` 撤销）。
2. **分层按需读取 + 语义相对定位 + AI 调试叠层**：实现 `get_outline / get_slide / get_element / get_changes_since`；自由层支持 `relativeTo + position + offset + avoidOverlapWith`；实现 `render_debug_overlay`（带 `[C1]/[I1]/[T1]` 临时 ID 叠层）、`render_region` 与 `measure_element`。
3. **多操作原子事务（`apply_operations`）+ 条件选择器**：单次调用原子执行批量修改，集成 `aiLock` 与 `ai-guard` 数值保护，支持全套条件选择器与整体回滚。
4. **`manualOverrides` 自动追踪 + 个人风格与三层 AI 偏好**：自动记录用户手动调整过的位置/尺寸/裁切/标注，AI 优化整稿默认保护；持久化个人风格规范与三层制稿指令。
5. **右侧独立 `✦ AI 工作面板` + 框选区域交给 AI**：实现独立右侧 AI 抽屉（选中/当前页/全稿切换、科研快捷任务、一键打包完整上下文任务复制/发送）与 `Ctrl+Shift+A` 框选区域打包截图+元素 ID 交给 AI。
6. **MCP 工具精炼整合 & `SKILL.md` 全面升级**：精炼工具集避免模型选错，更新 `ai/skill/SKILL.md` 完整覆盖 v5.0 实时协同与事务工作流。
7. **30 项 AI 任务评测集 + 大版本全套铁证**：落地 `tests/ai-benchmark/` 30 项自动化任务评测并产出 `artifacts/v5.0/ai_benchmark_report.json`。

## 4. v5.0 大版本完整交付物（供独立审核）
1. 最终三件套：`release/NoteSlide-Portable-5.0.0-x64.exe`、`release/NoteSlide-Setup-5.0.0-x64.exe`、`dist/index.html`、`artifacts/v5.0/SHA256SUMS.txt`；
2. 实测铁证（`artifacts/v5.0/`）：`ai_benchmark_report.json`（30/30 通过）、`debug_overlay_sample.png`、`standalone_player.html`、`public_audit_report.json`、`exe_icon_extracted.png` 及核心 UI 截图（AI 工作面板、框选改图、实时差异预览）；
3. 完整自检报告 `docs/v5.0_交付与自检报告.md`。
