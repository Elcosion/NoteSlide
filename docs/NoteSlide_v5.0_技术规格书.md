# NoteSlide v5.0 技术规格书（人机实时协同科研演示平台）

适用版本：v5.0.0（第五代正式大版本里程碑）　｜　配套版本：任务书 v5.0
代码基线：`D:\CodexProjects\NoteSlide`（v4.4.0 基线）　｜　日期：2026 年 12 月 23 日

---

## 一、本地实时编辑器会话（Real-Time Editor Session Bridge）

### 1.1 本地授权通信架构
- **安全边界**：桌面端 Electron 主进程启动仅绑定本机回环的轻量本地 IPC/HTTP 会话桥（`127.0.0.1` 随机空闲端口 + 每次启动随机一次性 `sessionToken`，写入受权限保护的 `%LOCALAPPDATA%\NoteSlide\runtime\session.json`，退出自动清理；设置中心可一键开关「允许本地 AI 客户端连接当前会话」，默认开启）。
- **实时上下文感知**：
  - `noteslide-mcp` 与 `noteslide-cli` 优先探测活跃桌面会话；当会话在线时，AI 直接操作当前打开文档的内存态，**彻底消除「用户未按 `Ctrl+S` → AI 读到磁盘旧版 → 覆盖冲突」的时间差**。
  - 新增实时上下文读取接口：
    * `noteslide_get_editor_state`：返回当前活动文档名、路径、未保存状态、`deckRevision`、当前页号与 `slideId`、当前编辑模式、以及 `selectedElements[]`（含对象 ID、类型、标签与位置）；
    * 当桌面端未打开时，优雅降级回传统离线文件模式。
- **实时预览回传**：AI 提交修改后，不直接静默覆盖编辑器画布，而是在当前窗口顶部亮起实时进度/审阅条：`✦ AI 已完成对第 N 页的修改 [查看原稿] [查看修改] [逐项审阅] [全部接受] [拒绝]`，接受后合并为 1 步 `Ctrl+Z` 撤销。

---

## 二、分层按需读取、语义相对定位与 AI 视觉分析叠层

### 2.1 分层按需读取（适配 100+ 页大工程）
- `noteslide_get_outline`：仅返回文档元信息、主题摘要与每页 `{ index, slideId, title, layout, isBackup, cardCount, hasNotes, revision }`（极低 Token 消耗）；
- `noteslide_get_slide`：返回指定单页的完整语义结构与便签/自由元素详情；
- `noteslide_get_element`：仅返回单个对象的完整属性与渲染测量值；
- `noteslide_get_changes_since(sinceRevision)`：返回自上次读取以来发生变化的页 ID 与字段增量。

### 2.2 自由层语义相对定位
扩展 `FreeCanvasElement` 与 AI 编译器支持声明式相对关系（由 NoteSlide 几何引擎精确解算坐标并自动避让越界）：
- `relativeTo`（目标对象 ID）+ `position`: `'left' | 'right' | 'above' | 'below' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center'` + `offset?: [dx, dy]`；
- 支持可选 `matchWidthOf`、`matchHeightOf`、`avoidOverlapWith?: string[]`（自动在指定区域寻找空白位放置标签/公式）。

### 2.3 AI 专用视觉分析叠层与精确几何测量
- **`noteslide_render_debug_overlay`**：渲染指定页的临时分析图（绝不进入正式导出），叠加高对比彩色线框与清晰编号标签（`[C1]` 便签、`[T1]` 文本框、`[I1]` 图片、`[B1]` 表格、`[F1]` 自由元素），可选勾选显示 `plotBox` 绘图区、安全边距、溢出红框与已锁定小锁，让多模态 AI 一眼精准建立「视觉画面 ↔ 对象 ID」映射；
- **`noteslide_render_region`**：仅裁剪渲染指定对象或归一化矩形区域的高清局部图（如检查某张科研图左侧 Y 轴刻度是否被裁断）；
- **`noteslide_measure_element`**：从真实 Chromium 渲染态返回精确占用数据：`{ fontSize, actualFontSize, availableHeight, contentHeight, remainingHeight, overflow, autoShrink, lineCount, effectiveDpi }`。

---

## 三、多操作原子事务（`apply_operations`）与条件选择器

- 新增统一批量事务工具 **`noteslide_apply_operations`**（同步 CLI `noteslide apply <deck> --ops <ops.json>`）：
  - 接受 `{ expectedRevision, dryRun, sandbox, respectManualOverrides: true, operations: [...] }`；
  - 支持条件选择器 `selector`：`all_main_slides`、`all_backup_slides`、`page.title`、`card.accent`、`type:table`、`type:image`、`fontSize<14`、`has_overflow`、`missing_citation`、`linked_images`、`!manual_override`；
  - 原子语义：在事务内存中依次校验 `aiLock`、科研数据保护护栏（`ai-guard`）与布局不变量；全部通过后一次性重排、生成语义差异并落盘/回传预览；若任意一条违反权限或数值保护，整批事务安全回滚并精确报告冲突位置。

---

## 四、人工修改痕迹自动追踪 & 个人设计规范持久化

### 4.1 `manualOverrides` 自动追踪
- 在便签、图片、表格与自由元素上维护轻量标记 `manualOverrides?: { position?: boolean; size?: boolean; crop?: boolean; annotations?: boolean; style?: boolean }`：
  - 仅当用户在 GUI 通过鼠标/键盘显式调整某项属性时打上标记（AI 创建时不打标）；
  - 当 AI 收到「优化整份报告」指令时，默认读取 `manualOverrides` 并自动跳过保护用户亲手调好的位置、裁切与标注（除非用户显式授权覆盖）；
  - 右键对象支持查看/重置「人工修改保护」，并可细化单对象 AI 权限（允许润色文字 / 禁止移动尺寸 / 禁止改数据）。

### 4.2 个人设计风格与三层 AI 制稿偏好
- 在「设置 → AI 接入」新增：
  1. **个人设计规范（`stylePreference`）**：持久化用户偏好的默认母版、是否显示彩线/编号、编号同行、表格样式（如三线表）、图片圆角 `0 pt`、正文最小字号等，AI 建稿自动读取；
  2. **三层制稿指令**：支持编写纯文本「全局个人 AI 制稿偏好」（如「默认中文、以结论作页标题、严禁改单位与数字」），工程级与单页级可附加局部指令，通过 `noteslide_get_design_preferences` 暴露给任意 AI 客户端。

---

## 五、右侧独立 `✦ AI 工作面板` & 框选区域交给 AI

1. **独立 `✦ AI 工作面板`**：
   - 点击右上角 `✦ AI` 展开右侧可收起 AI 工作抽屉：
     * 显示当前工程名、本地会话连接状态、数据保护与人工修改保护状态徽标；
     * 操作范围分段胶囊：`[ 选中对象 | 当前页 | 全稿 ]`；
     * 一键科研快捷任务：优化当前页排版、精简当前页文字、统一全稿样式、检查图表与公式、生成演讲备注、生成答辩备用页建议、翻译为英文；
     * 底部自由需求输入框 + **`[复制完整上下文任务]`**（零 API 依赖，自动把当前文档路径、页 ID、选中元素 ID、数据保护规则、版本号与可用 CLI/MCP 指令打包成高质量提示词供用户一键粘贴给 Codex/Claude/ChatGPT）+ **`[发送给已连接 AI]`**（检测到本地桥接客户端时可用）。
2. **框选区域交给 AI（Region-to-AI）**：
   - 快捷键（默认 `Ctrl + Shift + A`，可自定义）或 AI 面板内点击「框选区域」，光标变十字；
   - 在画布任意位置拖出矩形框，松手弹出极简浮窗：`✦ 让 AI 修改此区域  [优化排版] [精简文字] [描述需求]`；
   - 自动采集：框选逻辑坐标、命中元素 ID 列表、区域高清截图与框外「禁止修改的相邻元素 ID」，一键复制或发给已连接 AI。

---

## 六、30 项 AI 实际任务自动化评测集 & 大版本独立审核门禁

1. **自动化 AI 任务评测套件（`tests/ai-benchmark/`）**：
   - 构造覆盖 30 项典型人机协作任务的端到端确定性测试脚本（从零建 10 页科研稿、读取大纲、改单标题零无关变更、换图保标注、四图绘图区对齐、自由层相对定位加字、批量 `apply_operations` 改全稿三线表、修复溢出、PPTX 导入后局部改页、尊重 `manualOverrides`、拦截未授权单位篡改 `ps→ns`、乐观锁冲突重读、百页工程分层读取、实时未保存会话编辑、公开脱敏与 `audit-public` 验证、导出 PDF/PPTX/HTML 放映包等）；
   - 输出量化评测报告 `artifacts/v5.0/ai_benchmark_report.json`（要求常规任务首次通过率 `100%`、无关对象变更 `0`、未授权科研数据篡改 `0`、已锁/人工保护对象意外变更 `0`）。
2. **v5.0 大版本完整独立审核门禁**：
   - 全量 `npx tsc --noEmit`（0 错）+ 全量 `node:test` 全绿；
   - Electron + Chrome + Edge 断网回归（0 外链、0 报错）+ 2,000 次切页性能基准（P95 `< 7 ms`）；
   - `noteslide audit-public` 独立脱敏校验通过 + PE 蓝底 7 档图标断言 + 单文件便携版空白目录隔离实测；
   - 由独立审核线程核验全部代码、评测集、PDF/HTML 产物与 `docs/v5.0_交付与自检报告.md` 并给出最终放行结论。
