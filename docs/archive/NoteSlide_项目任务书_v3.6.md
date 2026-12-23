# NoteSlide 科研演示编辑器项目任务书

项目暂名：NoteSlide　｜　版本：v3.6（AI 深度协作引擎版）　｜　日期：2026 年 12 月 23 日

让 NoteSlide 从「AI 能生成初稿」跃迁为「AI 能与研究者长期共同维护同一份科研汇报」：引入稳定永久 ID、细粒度原子 MCP 工具、常驻无头渲染引擎（大幅提速连续 AI 编辑）、桌面端 AI 修改差异可视化审阅、Markdown 双向导出，以及更全面的视觉体检与可逆自动排版修复。

---

## 一、v3.6 核心定位与迭代规则

- **版本定位**：专为重度 AI 用户（Codex / Claude / Cursor 等）打造的深度协作引擎升级，实现「安全、高速、可审阅、可逆」的人机共编闭环。
- **小版本快迭代纪律**：继续**跳过独立审核线程、2,000 次长压测与逐页像素 MAE 审计**；Codex 保证 `tsc --noEmit` 0 报错、`node:test` 全绿、常驻渲染进程冷/热耗时实测通过、三端构建成功与核心冒烟通过，交付简明 `docs/v3.6_更新摘要.md` 即可推进 `v4.0`。

---

## 二、v3.6 完整交付范围（6 大核心模块）

| 编号 | 模块 | 核心交付内容 |
| :---: | :--- | :--- |
| **1** | **永久对象 ID 与并发版本锁** | 公开稳定 `slideId / cardId / elementId` 与工程 `revision` 摘要，`patch` 与 MCP 支持按 ID 精准定位（无惧页面重排），防过期版本误覆盖；支持便签/页面级 **AI 编辑锁（`aiLock`）** |
| **2** | **细粒度原子 MCP 工具 + 预演模式** | 新增 `noteslide_update_text`、`noteslide_update_table`、`noteslide_set_cell`、`noteslide_add_annotation`、`noteslide_set_layout`、`noteslide_move_card`、`noteslide_change_theme`、`noteslide_diff`、`noteslide_snapshot`、`noteslide_restore`；CLI 与 MCP 均支持 `--dry-run` 预演 |
| **3** | **常驻无头渲染工作进程** | 为 MCP 与批量 CLI 增加常驻隔离渲染 worker，复用 Chromium 实例、已加载字体、模板与未变页缓存，大幅压缩 AI 连续十几次修改的总等待时间 |
| **4** | **桌面端 AI 修改差异审阅与外部变更检测** | 当外部 CLI / MCP 修改了桌面端已打开的工程，自动检测并弹出 **「AI 修改差异审阅」** 面板：列出改动页清单、支持新旧并排对比与 `[逐项接受] [全部接受] [全部拒绝]` |
| **5** | **Markdown 双向同步（`export-md`）** | 新增 `noteslide export-md <deck.noteslide> -o <out.md>`（同步接入 MCP 与文件导出菜单），将 GUI 手调后的工程无损导回干净可读的 NoteSlide Markdown（保留布局、稳定 ID、公式、表格与图片引用） |
| **6** | **全稿视觉体检增强 + 可逆自动修排版** | `check` 新增标题/正文重叠、自由元素遮挡、暗夜模式低对比度、表格文字过密、相邻页字号突变、公式超界检测；新增 `noteslide fix <deck> --layout-only`（仅调空间、间距与图框比例，严禁篡改科研文字与数字） |

---

## 三、v3.6 轻量验收底线

1. `tsc --noEmit` 0 报错、`node:test` 全绿（覆盖永久 ID 定位、乐观锁防覆盖、`aiLock` 拦截、`export-md` 往返一致性、diff 引擎与 `--layout-only` 修复测试）；
2. MCP 常驻渲染 worker 实测 10 次连续调用热启动显著快于冷启，且退出后无僵尸进程残留；
3. 交付最新三端安装包/便携版/网页版、升级后的 `ai/skill/SKILL.md` 及简明 `docs/v3.6_更新摘要.md`。
