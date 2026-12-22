# NoteSlide M1a 阶段技术规格书（核心编辑体验升级）

适用里程碑：M1a（核心编辑体验与文档架构升级）　｜　配套版本：任务书 v0.3　｜　日期：2026 年 12 月 20 日

本规格书在已验收的 M0 代码基线（`D:\CodexProjects\NoteSlide`）之上，定义 M1a 的交互行为、数据模型升级（`schemaVersion: 2`）、离线 KaTeX 集成规范与验收标准。**核心目标：在不破坏 CEE + Apple 极简视觉与 16∶9 矢量 PDF 质量的前提下，补齐像 PPT 一样顺手的基础编辑能力。**

---

## 一、功能模块详细规格

### 1.1 幻灯页管理与便签编排
- **左侧幻灯页缩略图栏**：
  - 实时渲染每页按比例缩小的预览缩略图（同步反映换图、改字、公式、改色与页码），点击切换当前编辑页。
  - 顶部/底部提供清晰的 **「+ 新建页面」** 入口，可选择版式（M1a 支持 `cover-minimal`、`three-column-cards`、`two-figure-compare`，并为 M1b 版式列表预留分组扩展口）。
  - 每页支持：**复制页面**、**删除页面**（至少保留 1 页，删除可 `Ctrl+Z` 撤销）、**上移/下移与拖拽调整页序**。
  - 页码与页脚联动：封面页无页码，其余内容页按当前排列顺序自动计算页码，导出 PDF 严格按当前页序输出。
- **中途无损切换版式**：
  - 在当前页属性区支持切换该页版式（例如「双图对照」↔「三栏图文」）。
  - 切换时必须保留已有页标题、副标题、底部结论条及各便签的标题/正文/公式/图片/彩线覆写色：
    - 目标版式便签槽位更多时，自动补充默认空便签；
    - 目标版式便签槽位更少时，在数据中暂存溢出的便签或给用户清晰提示（支持一键 `Ctrl+Z` 恢复原版式与全部内容，不静默丢数据）。
- **页内便签增删、复制与排序**：
  - 在三栏图文 / 双图对照等内容页中，支持对当前选中便签执行：**复制便签**、**删除便签**（支持 1～4 张动态重排，如三栏删 1 张自动重排为两栏均分，双图增 1 张自动重排为三栏均分；删至 0 张时显示「添加便签」占位）、**左移/右移或拖拽交换便签顺序**。
  - 重排时严格维持 `960 × 540 pt` 画布左右 `39.5 pt` 安全边距、列间距 `14.5–15 pt` 与圆角/描边规范。

### 1.2 复制粘贴优先的科研图替换与缩放微调
- **粘贴为第一交互（最高优先级）**：
  - 只要当前选中了某张带图便签或图片槽位，且光标不在纯文本输入态（或用户正在粘贴含图像对象的剪贴板内容——**注意：在文本编辑中粘贴纯文本应照常粘贴文字；若剪贴板包含图片文件/位图数据，则无论焦点在便签还是图片区，直接一键置入当前选中便签的图片槽位**）。
  - 粘贴来源需全面兼容：
    1. 截图工具 / 浏览器复制的图片（`clipboardData.items` 中的 `image/png`、`image/jpeg`、`image/webp`）；
    2. 资源管理器复制的本地图片文件（`clipboardData.files`）；
    3. 剪贴板中的独立 `<svg>...</svg>` 文本。
  - 粘贴替换后立即生效、展示轻提示（如「已粘贴替换图片（1280×720）」），并记入 Undo 栈支持 `Ctrl+Z` 还原原图。
- **保留本地上传与拖放入口**：
  - 鼠标悬停或选中图片槽位时，浮现简洁轻量的半透明操作条（仅编辑态可见）：**「替换图片（本地上传）」「放大/缩放复位」「清空图片」**，并在空图槽给出明确引导文案：「点击上传、拖入图片，或按 Ctrl+V 直接粘贴」。
  - 保留直接拖放本地图片到任意图片槽位的能力。
- **科研图缩放与留白微调（不破坏原图完整度）**：
  - 默认严格 `object-fit: contain`（`zoom = 1.0`），确保坐标轴、图例与标注零裁切、零拉伸。
  - 在右侧属性面板或图片工具条中提供 **图片缩放滑块（`70% – 160%`）** 与 **轻微位置偏移（放大 >100% 时可拖动图片对焦，用于收敛 matplotlib/ROOT 图自带的过大白边）**，以及一键 **「恢复完整原始比例（100%）」** 按钮。
  - 若用户将缩放调至 `> 100%` 可能裁到边缘，编辑态给出温和提示「已放大显示，点此恢复完整图幅」，确保科研图安全默认仍是无损完整展示。
  - 导出 PDF 前必须保留 M0 验证通过的「位图等大无损 PNG 副本」机制，且缩放/裁剪区域在导出 PDF 中与编辑预览逐像素一致。

### 1.3 拖动调节比例 + PPT 基础文字排版工具
- **受约束的交互式比例拖动（告别死板固定尺寸）**：
  - **便签内图文比例**：在图文便签的图片安全区与说明文字区之间，编辑态悬停显示柔和分隔手柄，支持上下拖动调整图片区高度占比（合理约束范围如 `28% – 72%`），同页其他同类便签可选择「仅调当前卡」或同步联动（默认同页多栏图文卡片同步保持图片基线水平对齐，避免参差不齐，同时允许右侧面板一键复位默认比例）。
  - **栏宽比例**：在多栏版式（如双图对照、三栏图文）的卡片间隙中，悬停显示竖向分隔手柄，支持左右拖动调整相邻两栏宽度比例（如 `50:50` 调为 `62:38` 以适配超宽实验图，最小单栏宽度不低于 `180 pt` 防止排版崩坏）；**双击分隔手柄一键恢复均分**。
  - **硬性隔离**：所有分隔手柄仅在编辑态可见，打印/导出 PDF 态 100% 隐藏。
- **PPT 基础文字排版工具栏（画布上方固定精简工具栏）**：
  - 当选中任意文本字段或选中部分文字时激活，提供科研高频基础能力：
    1. **字号调节**：`A-` / `A+` 步进（`±0.5 pt` 或 `±1 pt`）+ 数值下拉/输入（范围 `10 pt – 72 pt`，低于 `11 pt` 时给出投影可读性提示）+ 一键「恢复默认字号」；
    2. **基础样式**：加粗（`Ctrl/Cmd+B`）、斜体（`Ctrl/Cmd+I`）、下划线（`Ctrl/Cmd+U`）、上标（`x²`）、下标（`x₂`）；
    3. **强调色**：支持切换「默认黑灰」或「当前便签彩线色」高亮关键数值/结论词（克制用色，不开放杂乱彩虹文字）；
    4. **段落排版**：左对齐 / 居中 / 右对齐；项目符号列表（`•`）/ 编号列表（`1.`）；行距三档切换（紧凑 `1.25` / 标准 `1.45` / 宽松 `1.65`）；
    5. **符号与公式入口**：常用物理符号快捷面板（`°`、`μ`、`χ`、`π`、`±`、`→`、`×`、`–`、`≥`、`≤`、`σ`、`Δ`、`α`、`β`、`γ`）+ **「插入公式（LaTeX）」**按钮。

### 1.4 离线科研公式编辑器（KaTeX）
- **完全离线集成**：
  - 引入 **KaTeX** 作为离线构建依赖，构建脚本必须将 KaTeX 的 JS、CSS 及必要 `.woff2` 字体文件打包进 `dist/`（零外链 CDN，断网双击 `dist/index.html` 仍可 100% 正常渲染公式与矢量导出 PDF）。
  - 若 `dist/index.html` 仍维持单文件自包含或本地目录产物，需确保在 `file://` 协议下字体加载无 CORS 报错（推荐将 KaTeX 核心 `.woff2` 字体以 base64 data URI 内联进 CSS，或经实测确认 Chrome/Edge 在 `file://` 下离线渲染与打印均零缺失）。
- **编辑交互**：
  - **快捷插入**：点击工具栏 `fx 公式` 按钮，或在文本中按快捷键（如 `Ctrl/Cmd+M`）/ 输入 `$...$` 后一键转换，弹出轻量公式编辑浮层（上方源码输入框 + 实时 KaTeX 预览 + 「行内公式 / 独立行间公式」切换）。
  - **高频科研模板**：浮层内提供 12–16 个物理科研一键模板按钮：分数 `\frac{a}{b}`、上标 `x^{2}`、下标 `x_{i}`、根号 `\sqrt{x}`、正负误差 `\pm`、求和 `\sum_{i=1}^{n}`、积分 `\int_{a}^{b}`、偏导 `\frac{\partial y}{\partial x}`、矢量 `\vec{p}`、约等 `\approx`、卡方 `\chi^{2}/\text{ndf}`、带单位数值 `73.6\,\text{ps}` 等。
  - **原地二次编辑与删除**：文档中已插入的公式以原子节点呈现（不可被半途打断光标），单击即可重新唤起浮层修改 LaTeX 源码，退格键可直接删除并支持 `Ctrl+Z` 撤销。
  - **错误容错**：用户输入未闭合或语法错误 LaTeX 时，浮层内友好标红提示，不导致页面白屏或崩溃。

### 1.5 全局撤销/重做与全套彩线配色联动
- **全局 Undo / Redo 历史栈**：
  - 覆盖全部文档操作：文字修改（按输入停顿防抖合并，避免每打一个字占一条记录）、公式插入/修改、字号与样式调整、粘贴/上传/缩放图片、拖动比例条、增删复制排序页面与便签、切换版式、单卡换色与整稿换色。
  - 历史深度至少 80 步，支持工具栏按钮与 `Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z` / `Ctrl+Y`。
- **完整承接 6 槽位配色状态机（对标 `CEE_便签选色器.html`）**：
  - **整套配色**：一键切换 6 套预设（明亮、海岸、极光、日落、投影、单色蓝），同步更新全稿槽位色（可一键撤销）。
  - **全稿同色**：切换作用域为「全稿同色」后修改色值，全稿所有绑定该槽位（`slot`）且未独立锁定的便签短线实时联动，并在提示区显示受影响的便签总数。
  - **只改这张 & 跟随主题**：保留 M0 单卡覆写、HEX 校验、白底相对亮度 `> 0.82` 投影对比度预警与「跟随主题」一键复位。

---

## 二、数据结构升级规范（`NoteSlideProject` v2）

在 M0 的 v1 Schema 基础上向后兼容升级为 `schemaVersion: 2`（启动时若加载 v1 数据自动无损迁移为 v2），并为 M1b 的 IndexedDB 与 `.noteslide` ZIP 持久化做好准备：

```ts
export interface NoteSlideProjectV2 {
  schemaVersion: 2;
  meta: {
    title: string;
    meetingAndDate: string;
    updatedAt: string;
  };
  theme: {
    presetId: 'bright' | 'coast' | 'aurora' | 'sunset' | 'projector' | 'mono-blue' | 'custom';
    palette: [string, string, string, string, string, string];
  };
  assets: Record<string, ImageAsset>;
  slides: SlideNodeV2[];
}

export interface ImageAsset {
  id: string;
  filename: string;
  mimeType: string;
  width: number;
  height: number;
  // M1a 使用 dataUrl / ObjectURL；M1b 导出 .noteslide 时统一写为 assets/{id}.{ext}
  src: string;
}

export interface SlideNodeV2 {
  id: string;
  layout:
    | 'cover-minimal'
    | 'three-column-cards'
    | 'two-figure-compare'
    // M1b 预留
    | 'single-figure-conclusion'
    | 'four-grid'
    | 'six-grid'
    | 'wide-figure-two-notes'
    | 'left-figure-right-notes'
    | 'summary-split';
  layoutConfig?: {
    columnWeights?: number[]; // 如 [1, 1] 或 [1.24, 0.76]，拖动栏宽分隔条更新
    mediaRatio?: number;      // 图文便签图片区高度占比，如 0.35～0.65，拖动上下分隔条更新
  };
  header: {
    title: RichTextDoc;
    subtitle?: RichTextDoc;
    showSubtitle: boolean;
  };
  coverFields?: {
    eyebrow: RichTextDoc;
    title: RichTextDoc;
    authors: RichTextDoc;
    affiliation: RichTextDoc;
  };
  cards: CardNodeV2[];
  footerNote?: CardNodeV2 & { visible: boolean };
}

export interface CardNodeV2 {
  id: string;
  slot: 0 | 1 | 2 | 3 | 4 | 5;
  customColor?: string;
  stepLabel?: RichTextDoc;
  title?: RichTextDoc;
  metric?: RichTextDoc;
  body?: RichTextDoc;
  caption?: RichTextDoc;
  imageAssetId?: string;
  imageTransform?: {
    zoom: number;    // 默认 1.0 (范围 0.7 ~ 1.6)
    offsetX: number; // 默认 0（百分比，仅 zoom > 1 时可微调）
    offsetY: number; // 默认 0
  };
}

// 升级后的富文本段落结构：支持字号、对齐、列表、高亮与离线 LaTeX 公式
export interface RichTextDoc {
  fontSizePt?: number; // 未设置则继承版式默认字号
  lineHeight?: number; // 1.25 | 1.45 | 1.65
  align?: 'left' | 'center' | 'right';
  listType?: 'none' | 'bullet' | 'number';
  blocks: Array<{
    runs: RichTextRun[];
  }>;
}

export type RichTextRun =
  | {
      type: 'text';
      text: string;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      sup?: boolean;
      sub?: boolean;
      accent?: boolean; // true 时采用当前便签有效彩线色高亮
    }
  | {
      type: 'math';
      latex: string;
      displayMode?: boolean;
    };
```

---

## 三、M1a 架构与质量硬约束

1. **保持本地离线与零外链**：
   - `dist/index.html`（或构建产物）在完全断网环境下双击打开可用，**外部网络请求数必须为 0**（特别检查 KaTeX 字体不得请求 CDN）。
2. **打印/PDF 矢量保真回归**：
   - 继承 M0 的 Chromium `@page { size: 960pt 540pt; margin: 0 }` 矢量打印与位图无损 PNG 副本机制。
   - 新增专项验证：
     - 多页（如新建至 4～5 页并重排顺序）导出 PDF 页数、页序与页脚页码完全准确；
     - 含 KaTeX 行内/行间公式的页面在导出 PDF 中字体完整嵌入、矢量清晰无乱码无方框；
     - 拖动调整栏宽比例、图文高度比例、修改文字字号/对齐/列表、缩放图片后，PDF 与编辑预览逐页严格一致，且零残留任何分隔手柄、浮层操作条、选框与告警角标。
3. **代码模块化要求**：
   - 随着 M1a 功能显著增加，Codex 可自行评估是否保留原生模块拆分或引入轻量构建工具，但必须保证**源码按模块解耦**（数据模型与迁移、命令/Undo 栈、排版几何计算、富文本与 KaTeX 编辑、图片剪贴板与缩放、配色面板、打印导出）以支撑 M1b 快速接入其余版式与 `.noteslide` ZIP 持久化。