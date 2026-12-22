# 给 agy 的 M2b 调度命令

【NoteSlide 项目指令：启动 v2.0 收官阶段 M2b（界面净化 + Delete 强化 + 统一 8 方向缩放 + 磁吸自由画布）】

1. **前置核对与文档归档**：
   - 请先核查 `D:\CodexProjects\NoteSlide\docs\` 下 M2a 的交付报告状态，并将本压缩包内 `docs/` 下的三份新文档复制到 `D:\CodexProjects\NoteSlide\docs\`（保留全部历史文档）：
     - `NoteSlide_项目任务书_v2.1.md`
     - `NoteSlide_M2b_技术规格书.md`
     - `NoteSlide_M2b_Codex任务指令包.md`
   - 更新 `codex-registry.md` 中 NoteSlide 状态为「v2.0 M2b（磁吸自由画布 + 积木便签 + 8 方向统一交互）进行中」。

2. **向 Codex 派发 M2b 开发任务（`noteslide-m2b-dev`）**：
   - 复用原线程 `codex://threads/01a29131-d1e5-7661-8f6e-a7828f4982ee`，严格以 `docs/NoteSlide_M2b_技术规格书.md` 与 `docs/NoteSlide_M2b_Codex任务指令包.md` 为唯一执行基准派单，强调以下 5 项硬要求：
     1. 彻底删除左下角静态提示文字「`工程保存在本机。按Ctrl+S 保存可携带的.noteslide 文件。`」；
     2. 强化 `Delete`/`Backspace` 键为五层上下文精确删除（左侧删幻灯页、画布删便签/自由文本框/图片、卡内删单个积木块，文字编辑与裁切态严防误删，`Esc` 逐级退选，全支持 `Ctrl+Z`）；
     3. 便签、文本框（含标题/副标题）、图片框、公式块全部统一为像当前图片裁切一样跟手的 **8 方向原位缩放手柄 + 移动 + 智能磁吸对齐与等距参考线**（图片「蓝框调大小」与「暗色裁切」双态分离）；
     4. 顶部主工具栏常驻显性 **`+ 便签`（10 种图形化初始便签库）、`+ 文本框`、`+ 图片`、`+ 公式`**，选中便签浮现「卡内添加」积木条，解除每页/每卡图片数量限制；
     5. 升级 `schemaVersion: 3` 并保证 v1/v2 旧版 `.noteslide`（含 9 页 CEE 示例）无损迁移零漂移，交付 `cee_v3_migrated.pdf`、`m2b_free_demo.noteslide`、`m2b_free_demo.pdf`、关键交互截图及 `docs/M2b_交付与自检报告.md`（若 M2a 有遗留未闭合项一并如实列出）。

3. **中介边界提醒**：
   - 全部研发、迁移测试、性能压测、双端回归与 PDF 核验均交由 Codex 执行；你仅负责归档、更新台账、派单、静默等待回执，遇阻塞按「问题 + 2 方案 + 推荐理由」上报，完成后第一时间核验产物并回传报告、截图与 PDF 供统筹复核。
