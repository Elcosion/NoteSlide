# NoteSlide v5.1 技术规格书（AI 制稿基础设施：规范范例库、最终渲染测量、素材雷达与分级 Linter）

适用版本：v5.1.0　｜　配套版本：任务书 v5.1
代码基线：`D:\CodexProjects\NoteSlide`（v5.0.0 基线）　｜　日期：2026 年 12 月 23 日

---

## 一、模块化 AI 规范体系与正反案例库

### 1.1 目录结构规范（随安装版与便携版完整打包至 `resources/app/ai/`）
```text
ai/
├── skill/
│   └── SKILL.md                  # 保持精简：仅含工具调用、工作流与按需加载指南索引
├── guidelines/
│   ├── academic-writing.md       # 学术语态、页面节奏、去代码代号、合理白名单（放行 L-BFGS-B 等标准算法名）
│   ├── visual-design.md          # 页面节奏变化表（背景/方法/结果/发现/总结）、留白与信息密度
│   ├── svg-design.md             # 科学表达优先（去色去框自检）、viewBox 与最终渲染字号换算、合理渐变例外
│   ├── scientific-figures.md     # 实验图保真、绘图区对齐、组图留白保留原则
│   └── review.md                 # 独立上下文盲读 4 问审稿流程
├── examples/
│   ├── golden/                   # 6–8 组高质量合成科研页（封面/双图对照/三线表/原理波形 SVG/单结论页等）
│   └── anti-patterns/            # 4–5 组典型 AI 坏案例（框图套娃/绘图区不齐/满页文字/蚂蚁字 SVG）+ explanation.md
└── profiles/
    ├── academic.json             # 组会/日常学术汇报检查配置
    ├── conference.json           # 国际会议/报告厅高字号检查配置
    └── defense.json              # 学位答辩高严谨度检查配置
```

### 1.2 核心规范修订要点
- **打破“新型 AI 味”**：在 `visual-design.md` 中加入页面节奏建议表（研究背景大图引入、方法页原理示意图、实验结果数据主图、关键发现单数字/单结论、总结回扣问题），允许方法/定义页使用描述性标题，鼓励在叙事转折处主动变换构图。
- **SVG 科学表达优先**：在 `svg-design.md` 置顶灵魂自检——*“如果去掉所有颜色、圆角、阴影和装饰，这张图还能否直观解释研究原理？”*；明确区分离散流程框图与科学机理图（波形对照、残差汇合、分布演变、几何对应）；放行科学场分布/连续变量的克制渐变。
- **区分 Markdown 语法**：在 `SKILL.md` 与 `academic-writing.md` 明确区分 NoteSlide Markdown 用于分卡的 `###` 与卡内正文小标题（统一使用 `**粗体**`）。
- **独立盲读审稿**：在 `review.md` 固化盲读 4 问（这页想告诉我什么 / 第一眼看到什么 / 哪张图或数据支持结论 / 哪没看懂），拿盲读结果与原始意图对照定位视觉重心偏差。

---

## 二、最终渲染测量 + `preview-fit` 内存试排接口

### 2.1 目标空间预算查询（`noteslide_get_slot_budget` / CLI `slot-budget`）
AI 在编写正文、表格或生成 SVG 前，可按 `slideId + cardId`（或目标版式名称）查询可用空间预算：
```json
{
  "availableWidthPt": 426,
  "availableHeightPt": 268,
  "recommendedAspectRatio": 1.59,
  "recommendedMinFontSizePt": 14,
  "adjacentBodyFontSizePt": 16,
  "canvasBg": "#FFFFFF",
  "surface": "pure-white"
}
```

### 2.2 SVG 内部最终渲染字号测量（`src/core/svg-metrics.js` + 无头渲染核验）
- **痛点根治**：仅检查 SVG 源码中的 `font-size="13.5"` 会产生严重误判（如 `960 px` 宽的 SVG 放进 `432 pt` 半页卡槽后，实际显示字号缩水至 `6.1 pt`）。
- **精确换算算法**：
  1. 解析 SVG 的 `viewBox`、实际非空白内容包围盒（考虑 `autoTrim` 裁边后的有效宽/高）以及最终放入目标卡槽的渲染尺寸 `(renderW_pt, renderH_pt)`；
  2. 计算最终缩放因子 `scale = min(renderW_pt / effectiveViewW, renderH_pt / effectiveViewH)`；
  3. 遍历 SVG 内所有可见 `<text>` / `<tspan>` 元素（含继承字号与局部 `transform` 缩放），计算每个文本节点在 16∶9 幻灯片上的**真实等效显示字号 `effectiveFontSizePt`**；
  4. 返回 `{ minEffectiveFontSizePt, minTextSnippet, scaleFactor, whitespaceRatioBeforeTrim, hasSmallTextWarning }`，并在 `noteslide_measure_element` 与 `noteslide check` 中同步暴露。

### 2.3 内存试排接口（`noteslide preview-fit` & MCP `noteslide_preview_fit`）
- 接受目标卡槽尺寸（或 `deck + slideId + cardId`）及待试排负载（`text` / `table` / `svg` / `image`）；
- 在隔离内存/常驻无头渲染器中执行试排（不改动磁盘工程），返回：
  - `fits: boolean`、`overflowLines`、`actualFontSizePt`、`remainingHeightPt`；
  - 若为 SVG，额外返回 `minEffectiveFontSizePt` 与 `scaleFactor`；
  - 给出具体可执行建议（如「当前 SVG 缩小至原宽 48%，最小字号仅 7.2 pt，建议将 viewBox 缩至 540×320 或改用全宽版式」）。

---

## 三、素材雷达（`noteslide scan-assets`）

- **入口**：CLI `noteslide scan-assets <dir> [--recursive] [--contact-sheet <out.png>] [--json <out.json>]` 与 MCP `noteslide_scan_assets`。
- **离线扫描能力（`src/core/asset-scanner.js`）**：
  1. 遍历目录内所有 `.pdf`、`.png`、`.svg`、`.jpg`、`.jpeg`、`.webp` 文件；
  2. 提取每个文件的：`relativePath`、`filename`、`format`、`width`、`height`、`aspectRatio`、`orientation`（`wide / square / tall`）、`fileSizeBytes`、`mtimeMs`（PDF 读取首页尺寸）；
  3. 自动启发式聚类提示：识别同名前缀/配对线索（如 `before/after`、`run01/run02`、同名 `.pdf` 与 `.png` 不同格式副本）与推荐单页承载数；
  4. 可选生成 1 张带清晰文件名的 **素材缩略拼图总览 PNG**（每格底部印文件名 + 宽高比徽标，如 `fig02.pdf · 1.72`），让多模态 AI 动笔前一次看清所有可用素材。

---

## 四、分级审美与学术 Linter（`noteslide check --profile`）

### 4.1 三级严重度体系与可配置 Profile
升级 `noteslide check <deck.noteslide> [--profile academic|conference|defense|minimal|custom.json]`：
- **🔴 `error`（阻断通过，`ok: false`）**：
  - 文本/表格实际溢出安全区、图片资源缺失、公式语法错误、未授权科研数据篡改、关键文字被裁切；
- **🟠 `warning`（强烈建议修复）**：
  - 正文或 SVG 最终等效显示字号低于当前 Profile 下限（如 `academic: 13 pt`、`conference: 15 pt`、`defense: 14 pt`）；
  - 图片有效分辨率过低（`< 150 DPI`）、对象重叠遮挡、暗夜模式低对比度、单页信息过密；
  - 学术文本红线违规（如正文分号、配置清单中的内部工程代号；内置白名单自动放行数学公式、子图编号 `(a)-(f)`、表头单位、`L-BFGS-B` 等标准算法名）；
- **🔵 `info`（审美参考建议，不阻断）**：
  - 连续 `≥ 3` 页版式完全相同导致视觉单调、单页留白占比异常偏高、SVG 含非科学必要的厚重投影或过多色相。

### 4.2 反作弊与防退化护栏
- 在 `check` 报告、Profile 配置与 `SKILL.md` 中明确写入并辅助检测反作弊底线：
  - 当检测到前后版本对比中「为消除溢出告警而删除超过 25% 有效信息」或「强行将字号压低至 Profile 下限以下」时，主动标出 `ANTI_CHEAT_WARNING` 提示人工复核。
