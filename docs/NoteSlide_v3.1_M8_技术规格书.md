# NoteSlide v3.1（M8）阶段技术规格书（8 项体验精修 + AI 原生接口引擎）

适用版本：v3.1.0（M8）　｜　配套版本：任务书 v3.1
代码基线：`D:\CodexProjects\NoteSlide`（v3.0.1 基线）　｜　日期：2026 年 12 月 22 日

---

## 一、8 项人机交互与工程体验精修规范

### 1.1 独立模板后缀 `.nstpl`
- **文件结构**：与 `.noteslide` 共用同一 ZIP 容器规范，区别在于 `manifest.json` 写入 `"kind": "template"`（普通文稿为 `"deck"`）。
- **应用内交互**：
  - `文件 ▾` 新增 **`另存为模板 (.nstpl)…`** 与 **`从模板新建…`**；
  - 打开或双击 `.nstpl` 文件时，自动基于模板内容创建一份**未命名新文稿**（`filePath = null`、`dirty = false`，标题显示 `未命名 - 来自 <模板名>`），完整继承模板的 `theme`、`typography`、`logo`、`footer`、`progressBar` 与预设页面结构；用户按 `Ctrl+S` 时强制弹出「另存为 `.noteslide`」对话框，**绝不误覆盖原 `.nstpl` 模板**。
- **Windows 关联与图标**：
  - 新增专属文档模板图标 `assets/tpl.ico`（与 `doc.ico` 区分，带右上角蓝色折角/模板标徽）；
  - 安装向导 `NoteSlide-Setup-3.1.0-x64.exe` 同步注册 `.noteslide` 与 `.nstpl` 两种扩展名关联与对应图标。

### 1.2 双轨轻量动画：便签逐卡显现 + 动态 SVG 规范
- **便签逐卡显现（Click-to-Reveal）**：
  - 数据扩展：`SlideNodeV4.revealEnabled?: boolean`（默认 `false`）、`CardV4.revealStep?: number`（`0` 表示初始即显示，`1, 2, 3...` 表示第 N 次点击显现）；
  - 编辑交互：右侧「页面布局」新增紧凑开关 **`逐卡显现`**——开启时自动为当前页便签按阅读顺序赋予 `1, 2, 3…`（底部结论条默认最后一步），编辑态在卡片角标显示极小淡蓝步序徽标（点击可改步序 `0 / 1 / 2 / ...`，导出 PDF 100% 隐藏）；
  - 放映行为：进入该页时先显示页眉与 `step === 0` 的便签；每次翻页（点击/方向键/滚轮）依次以 `260 ms ease-out` 柔和淡入微升（`translateY(6px) → 0`）下一组同 `revealStep` 的便签；全部显现后再按一次进入下一页；按 `←` 优雅回退一步；
  - 导出默认行为：导出正文 PDF、讲义 PDF 与单页 PNG 默认输出**所有便签完全显现的完整终态**。
- **动态 SVG 科研图安全与渲染规范（面向 AI 与教程）**：
  - 明确写入 `src/core/svg-sanitizer.js`：允许纯矢量图形与自包含 `<style>` CSS `@keyframes` 动画，严格剥离 `<script>`、`on*` 事件属性与外链 `http(s)://` 引用；
  - 保留打印与 PNG 静态冻结机制（`@media print` 下 `animation-play-state: paused` 并支持 `data-print-frame` 静态呈现），确保屏幕生动、PDF 锐利无残影。

### 1.3 电影级顺滑放映红笔 + 停顿智能矫正
彻底解决原红笔「像蛇爬、折线颗粒感、线宽呆板」的问题：
- **变量线宽平滑笔迹算法（纯算法模块 `src/core/ink-stroke.js`）**：
  1. **输入滤波**：对原始 `pointermove` 采样点执行自适应距离去噪（过滤 `< 1.5 px` 微抖）与轻量指数移动平均（EMA）平滑；
  2. **速度感应动态粗细**：根据相邻点速度动态插值笔触半径（起笔、收笔与快速划动略细，慢速转弯略粗，逻辑宽度在 `1.8 pt – 4.2 pt` 间自然过渡，彻底告别死板等粗管子）；
  3. **饱满轮廓生成**：沿平滑脊线计算左右法向偏移轮廓，并用二次/三次贝塞尔曲线闭合输出为抗锯齿实心 SVG `<path>`（或高 DPI Canvas 填充路径），彻底消除任何折线颗粒感与尖刺。
- **仿 iPadOS「末尾停顿智能矫正（Hold-to-Snap）」**：
  - 绘制一笔后，若指针保持按住且在半径 `5 px` 内**静止停顿 `≥ 350 ms`**，算法自动识别笔迹几何意图：
    * **闭合/近闭合圈**（首尾距 `< 周长 22%` 且包围面积达标）→ 立即平滑矫正为标准圆润的**椭圆或正圆**（带轻微柔和回弹视觉反馈）；
    * **直线段**（轨迹点到首尾连线最大偏差 `< 长度 12%`）→ 立即拉直为干净的**标准直线**（若末尾有折返勾画出箭头感，自动矫正为精致矢量箭头）；
  - 若用户快画直接松手（无停顿），则保留经过平滑滤波后的自然动态笔锋；
  - 保持 M7 的「按住 `≥ 200 ms` 且位移 `≥ 10 px` 自动触发画红笔」、右键二态切激光笔、`E` 键擦除与双屏同步。

### 1.4 图片框图注空态自动折叠
- **冲突治理**：对于同时带卡片标题与底部图注的图片便签（如双图对照、标题大图卡），当图注块文本为空（`trim().length === 0`）时，布局引擎**自动将该图注块折叠为 `0 pt` 高度（不占任何垂直空间与块间距）**，把释放出的空间 100% 分配给科研图安全区；
- **按需唤出**：选中图片块或悬停图片底部边缘时，提供极轻的 **`+ 图注`** 快捷入口，点击立即展开图注并落光标输入；删空图注文字失焦后自动重新折叠收起（支持 `Ctrl+Z` 撤回）。

### 1.5 零负担本地后台自动保存（Auto-Save）
- **适用边界**：仅对**已有明确本地文件路径（`filePath !== null`）**的桌面端工程启用；未命名的空白稿与内置教程继续依赖 `recovery/` 崩溃快照，不弹窗打扰用户。
- **零卡顿 ZIP 写入优化**：
  - 修改 ZIP 打包引擎：对已压缩位图格式（`.png` / `.jpg` / `.jpeg` / `.webp`）强制使用 ZIP **`STORE`（方法 0，无二次压缩）**，仅对 `project.json`、`manifest.json` 与 `.svg` 做轻压缩或直存；
  - 编辑后防抖 **`2.5 秒`** 异步触发后台原子写入（`.tmp` → `fsync` → `rename`），目标 10 MB 工程落盘耗时 `< 50 ms` 且渲染线程零掉帧；
  - 写入完成后清除标题栏 `*` 标记并更新右下或顶栏极简状态（「已自动保存」）；
- **与 5 版滚动历史备份的防冲突协调（关键）**：
  - 防止自动保存 15 秒刷光 5 个历史备份：滚动备份仅在以下时刻触发——① 打开文件后**首次**修改落盘前（保住打开前的原始快照）、② 用户显式按下 `Ctrl+S` 时、③ 距上次备份超过 **`10 分钟`** 的自动保存节点；
- **用户可控开关**：`文件 ▾` 提供 **`自动保存`** 勾选开关（默认开启，状态持久化至本地配置）。

### 1.6 修复 `?` 快捷键 + 补齐显性入口
- 全局快捷键监听同时兼容：英文 `?`、中文全角 `？`（`e.key === '?' || e.key === '？'`）以及物理按键 `e.code === 'Slash' && e.shiftKey`（仅非文本输入态触发）。
- 在画布右下角极简胶囊浮标中补齐小巧的 **`?`** 图标按钮（`[ ⊞ | ‹ 3/9 › | 100% ▾ | 备注 | ? ]`），点击即可弹出快捷键速查卡，不再让用户到处找。

### 1.7 左侧缩略图栏多选批量操作与整体拖拽移动
- **多选交互**：左侧缩略图栏支持 `Click` 单选、`Ctrl/Cmd + Click` 增减选、`Shift + Click` 区间连选（所有选中缩略图高亮蓝色外框与右上顺序微标）。
- **右键批量菜单**：选中 `N ≥ 2` 页右键时，弹出批量菜单：**`设为备用页 (N)` / `恢复为正文页 (N)`、`批量复制 (N)`、`批量删除 (N)`**（至少保留 1 页）。
- **整组整体拖拽重排**：按住任意已选中页上下拖动时，整组选中页作为一个逻辑块整体移动（光标旁显示圆角蓝标如 `移动 3 页`），页面间显示清晰蓝色插入线，松手后按原相对顺序整体落位，合并为 **1 步 Undo**。

### 1.8 菜单彻底去除 CEE 示例与多余箭头
- 从终端用户界面（`文件 ▾` 菜单及 `Ctrl+K` 指令面板）彻底移除 `CEE 科研汇报示例`（保留 `CEE` 测试样例仅在开发测试夹具目录供迁移回归脚本使用，不打包进面向大众的菜单）；
- 将 `载入示例 ▾` 二级菜单直接扁平化为一级菜单项 **`快速上手教程`**，彻底去除多余二级展开与向右/向下箭头。

---

## 二、AI 原生接口引擎规范（`noteslide-cli` + `noteslide-mcp` + `SKILL.md`）

### 2.1 AI 极简声明式输入格式（`ai-deck.schema.json`，Version 1）
面向 LLM 设计的零冗余语义 JSON，AI 无需关心内部 UUID、绝对坐标或 Bento 切分树：

```json
{
  "$schema": "./ai-deck.schema.json",
  "meta": {
    "title": "重离子探测器时间分辨研究进展",
    "meetingAndDate": "合作组周会 · 2026 年 12 月"
  },
  "template": "./group_template.nstpl",
  "theme": { "presetId": "bright", "hideAllAccents": false },
  "typography": { "cjkFont": "sans", "latinFont": "serif" },
  "slides": [
    {
      "layout": "cover-minimal",
      "title": "重离子探测器时间分辨研究进展",
      "eyebrow": "GROUP MEETING · DECEMBER 2026",
      "authors": "Zhang Shihao",
      "affiliation": "Tsinghua University"
    },
    {
      "layout": "two-figure-compare",
      "title": "时间游走修正前后对比",
      "subtitle": "采用多项式迭代校准后，系统时间分辨提升至 73.6 ps。",
      "revealEnabled": true,
      "notes": "先介绍左图原始相关性，再点击显示右图修正后的残差分布。",
      "cards": [
        {
          "title": "修正前：幅度-时间相关性",
          "image": "./figs/before_walk.png",
          "autoTrim": true,
          "caption": "存在明显低幅拖尾",
          "step": 1,
          "annotations": [
            { "type": "rect", "x": 0.18, "y": 0.42, "w": 0.25, "h": 0.20, "color": "#FF3B30" },
            { "type": "label", "x": 0.45, "y": 0.40, "text": "Time-walk tail", "color": "#FF3B30" }
          ]
        },
        {
          "title": "修正后：高斯拟合残差",
          "image": "./figs/after_walk.svg",
          "body": "拟合得到 $\\sigma_t = 73.6 \\pm 1.2\\,\\text{ps}$，尾部显著抑制。",
          "step": 2
        }
      ],
      "footerNote": {
        "label": "核心结论",
        "body": "时间分辨优于设计指标 **80 ps**，具备高计数率鲁棒性。",
        "step": 3
      }
    },
    {
      "layout": "single-figure-conclusion",
      "title": "关键性能参数汇总",
      "cards": [
        {
          "title": "不同高压条件测试对比",
          "table": [
            ["高压 (kV)", "效率 (%)", "时间分辨 (ps)", "簇尺寸"],
            ["±6.8", "96.2", "$78.4 \\pm 1.5$", "1.42"],
            ["±7.0", "98.5", "$73.6 \\pm 1.2$", "1.55"]
          ]
        }
      ],
      "isBackup": false
    }
  ]
}
```

- **支持的声明式特性**：
  - `template`：可选 `.nstpl` 路径，加载其配色、字体、Logo、页脚、进度条作为默认底盘（JSON 中显式字段可覆盖模板默认值）；
  - 文本内原生支持轻量 Markdown（`**粗体**`、`- 列表`、`1. 列表`）与 `$行内公式$` / `$$行间公式$$` 自动转为 `RichTextDoc`；
  - `image` 支持本地相对/绝对路径（PNG/JPG/WebP/SVG）或直接内联 `svg` 字符串（自动经 `svg-sanitizer` 消毒，支持 AI 编写动态 `@keyframes` 科研示意图）；
  - `autoTrim: true` 自动调用无损去白边算法；`annotations` 直接接受归一化坐标标注；
  - `table` 直接接受二维字符串数组自动构建苹果风科研表格；
  - `revealEnabled` 与卡片 `step` 直接生成放映逐卡显现步序；
  - `isBackup: true` 直接标记为答疑备用页。

### 2.2 无头命令行工具 `noteslide-cli`
提供独立入口（`bin/noteslide-cli.mjs` 及随桌面程序提供的命令行调用方式 `NoteSlide.exe --cli <subcommand>`，零外链本地执行）：

| 子命令 | 用法与功能 | 输出格式（stdout JSON） |
| :--- | :--- | :--- |
| **`build`** | `noteslide build <input.json> [--template <t.nstpl>] -o <out.noteslide> [--pdf <out.pdf>] [--handout <h.pdf>] [--png-dir <dir> --scale 2] [--include-backup] [--open]` | 编译声明式 JSON → `.noteslide`，调用无头 Electron/Chromium 执行真实排版测算、自动字号与导出，返回产物路径 + **真实排版自检诊断报告** |
| **`check`** | `noteslide check <deck.noteslide>` | 在无头 Chromium 中真实渲染全部页面并检测：哪些页面/便签发生溢出、哪些文本块字号被压至下限 `minPt`、哪些图片短边过小（`< 56 pt`）、是否存在缺图 |
| **`inspect`** | `noteslide inspect <deck.noteslide>` | 读取已有 `.noteslide` / `.nstpl`，输出洁净的页面大纲、版式、文本、公式、表格摘要、图片尺寸、备注与备用页状态（供 AI 修改老文稿） |
| **`render`** | `noteslide render <deck.noteslide> [--pdf <out.pdf>] [--handout <h.pdf>] [--png-dir <dir> --slides 1,3 --scale 2] [--include-backup]` | 对任意 `.noteslide` 执行无头静默导出 |
| **`schema`** | `noteslide schema` | 打印 `ai-deck.schema.json` 完整定义供 AI 快速读取 |

- **结构化排版自检 JSON 示例（AI 自愈核心）**：
  ```json
  {
    "ok": true,
    "slideCount": 8,
    "mainSlideCount": 7,
    "backupSlideCount": 1,
    "diagnostics": [
      {
        "slideIndex": 3,
        "slideTitle": "时间游走修正",
        "cardIndex": 1,
        "severity": "warning",
        "code": "FONT_AT_MIN_LIMIT",
        "detail": "正文已自动缩小至下限 11 pt，建议精简文案约 25% 或拆分为两页"
      }
    ],
    "outputs": {
      "noteslide": "D:/work/talk.noteslide",
      "pdf": "D:/work/talk.pdf",
      "pngs": ["D:/work/png/01.png", "..."]
    }
  }
  ```

### 2.3 本地 MCP Server（`noteslide-mcp`）
在 `ai/mcp/server.mjs` 实现标准 **MCP（Model Context Protocol）stdio 协议**本地服务端（零联网依赖，不引入重型外网服务，可在任意 MCP 客户端通过 `node ai/mcp/server.mjs` 启动），暴露以下原子工具：
1. `noteslide_get_schema`：获取 AI 声明式 JSON Schema、可用版式列表与动态 SVG 规范；
2. `noteslide_create_deck`：从声明式 JSON（+ 可选 `.nstpl` 模板）生成 `.noteslide` 并自动返回排版自检诊断；
3. `noteslide_inspect_deck`：读取现有 `.noteslide` 的语义结构与大纲；
4. `noteslide_upsert_slide`：新增或按页号更新指定页内容（保留工程其他页与资产无损）；
5. `noteslide_delete_slides` / `noteslide_reorder_slides`：删除或重排页面；
6. `noteslide_replace_image`：替换指定卡片图片（支持 `autoTrim` 与 `annotations`）；
7. `noteslide_check_layout`：执行真实 Chromium 渲染排版体检并返回溢出/压字/小图诊断；
8. `noteslide_render_slides`：导出指定页为高清 PNG（返回文件路径，供多模态 AI 直接看图评审视觉美感）；
9. `noteslide_export_pdf`：静默导出 16∶9 正文 PDF（可选含备用页）或 A4 带备注讲义 PDF；
10. `noteslide_open_gui`：直接拉起桌面端 NoteSlide 打开目标 `.noteslide` 供用户人工精修。

### 2.4 开箱即用 Agent Skill（`ai/skill/SKILL.md`）
随仓库交付一份规范的 `ai/skill/SKILL.md`（以及 `ai/examples/demo_ai_deck.json` + MCP 客户端接入配置片段 `ai/mcp/mcp-config.example.json`），内容涵盖：
- 何时默认调用 NoteSlide 生成科研/技术演示文稿；
- 13 种版式与适用科研场景映射表（封面、章节、双图对照、三栏步骤、四格指标、四图/六图网格、单图结论、左图侧栏、总结、致谢）；
- 科研动态 SVG 编写规范（viewBox 比例、无外链、CSS `@keyframes`、打印静帧）；
- **AI 标准自检闭环工作流**：`create_deck` → 检查 `diagnostics` → 若有溢出则精简/拆页重试 → `render_slides` 视觉核查 → `export_pdf` → `open_gui`。

---

## 三、质量与验收硬标准

1. **代码架构延续极致标准**：AI 编译器（`src/core/ai-compiler.js`）、平滑笔迹引擎（`src/core/ink-stroke.js`）、SVG 消毒器（`src/core/svg-sanitizer.js`）均落入纯净无 DOM 的 `src/core/`，纳入 `tsc --noEmit`（0 报错）与 `node:test` 高覆盖单元测试。
2. **双分发产物持续达标**：同步产出瘦身后的 `NoteSlide-Portable-3.1.0-x64.exe`（空白目录实测可用）、可选路径 `NoteSlide-Setup-3.1.0-x64.exe`（同时注册 `.noteslide` 与 `.nstpl` 关联及各自图标）与离线单文件网页版 `dist/index.html`。
3. **AI 接口端到端实测铁证**：实际通过 `noteslide-cli` 与 `noteslide-mcp` 协议客户端跑通完整流程（含套用 `.nstpl` 模板、生成动态 SVG 与逐卡显现、故意制造一页超长文案验证 `diagnostics` 准确报溢出、修正后重编产出零警告 PDF 与 PNG）。
