# NoteSlide 科研演示编辑器项目任务书

项目暂名：NoteSlide　｜　版本：v5.1（AI 制稿基础设施：模块化规范、正反范例库、最终渲染测量与分级 Linter 版）　｜　日期：2026 年 12 月 23 日

在 v5.0 实现人机实时协同底座之后，v5.1 聚焦「让任何 AI 客户端都能稳定产出高审美、零硬伤的科研演示稿」：不增加编辑器界面负担，而是通过**模块化规范体系与正反范例库**、**落笔前空间查询与 `preview-fit` 试排（含 SVG 最终渲染字号测量）**、**本地实验素材雷达（`scan-assets`）**与**分级审美 Linter（`check --profile`）**四件套，把 AI 制稿的下限锁死、把上限拉高。

---

## 一、v5.1 定位与迭代纪律

- **核心理念**：对人保留自由度，对 AI 提供结构、工具、正反范例与确定性反馈，对科研内容保证准确、可追溯、可验证。
- **克制边界**：本轮**不做** 15 种内置可编辑科研画图组件、草图转示意图、结论证据图谱或自动修改偏好学习，防止编辑器臃肿。
- **小版本快迭代纪律**：继续**跳过独立审核线程、2,000 次切页压测与逐页像素 MAE 审计**；Codex 确保 `tsc --noEmit` 0 报错、`node:test` 全绿、三端构建成功与核心 CLI/MCP 冒烟通过，交付简明 `docs/v5.1_更新摘要.md` 即可直接实机使用。

---

## 二、v5.1 完整交付范围（4 大核心基础设施）

| 编号 | 模块 | 核心交付内容 |
| :---: | :--- | :--- |
| **1** | **模块化规范体系 + 正反案例库** | 保持 `ai/skill/SKILL.md` 精简（仅讲工具调用与工作流）；按需拆分 `ai/guidelines/`（`academic-writing.md`、`visual-design.md`、`svg-design.md`、`scientific-figures.md`、`review.md` 含盲读 4 问）；在 `ai/examples/` 落地 `golden/` 与 `anti-patterns/` 正反对照案例库及 `explanation.md`；升级 `ai/profiles/`（`academic.json`、`conference.json`、`defense.json`） |
| **2** | **最终渲染测量 + `preview-fit` 试排接口** | 新增空间预算查询与内存试排 `noteslide preview-fit`（同步 MCP `noteslide_preview_fit`）：AI 落笔前可查目标卡槽可用宽高、推荐长宽比与相邻字号；提交文字/表格/SVG 后，软件在内存试排并返回**缩放与裁边后的实际最终显示字号（含 SVG 内部 `<text>` 最小等效 pt）**、溢出量与剩余空间 |
| **3** | **素材雷达（`scan-assets`）** | 新增 `noteslide scan-assets <dir>`（同步 MCP `noteslide_scan_assets`）：离线扫描本地科研图目录（PDF / PNG / SVG / JPG），提取尺寸、宽高比、估算分辨率与文件分组线索，输出结构化索引 JSON + 带文件名的缩略拼图总览，让 AI 选图配版式不再盲猜 |
| **4** | **分级审美与学术 Linter（`check --profile`）** | 升级 `noteslide check` 支持 `--profile academic \| conference \| defense \| minimal \| custom`；将诊断明确分为 **`error`（阻断）/ `warning`（建议修）/ `info`（参考）** 三级；新增 SVG 最终字号过小、过密/留白失衡、连续页版式单调与学术格式白名单校验；锁死反作弊纪律（禁止 AI 为过检而删除有效内容或无限缩字） |

---

## 三、v5.1 轻量验收底线（跳过独立审核）

1. `tsc --noEmit` 0 报错、`node:test` 全绿（覆盖 SVG 实际渲染字号换算、`preview-fit` 内存试排、`scan-assets` 目录扫描与拼图生成、`check --profile` 三级诊断与白名单单测）；
2. `ai/guidelines/`、`ai/examples/`、`ai/profiles/` 目录结构完整，正反案例均采用纯合成科研素材且零外链；
3. 交付最新三端产物 `release/NoteSlide-Portable-5.1.0-x64.exe`、`release/NoteSlide-Setup-5.1.0-x64.exe`、`dist/index.html` 与简明 `docs/v5.1_更新摘要.md`。
