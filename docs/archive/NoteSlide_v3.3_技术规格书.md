# NoteSlide v3.3 技术规格书（自由层双轨共存、极简降噪与 PPTX 生态衔接）

适用版本：v3.3.0　｜　配套版本：任务书 v3.3
代码基线：`D:\CodexProjects\NoteSlide`（v3.2.0 基线）　｜　日期：2026 年 12 月 22 日

---

## 一、Bento 底盘 + 局部自由层双轨共存（`schemaVersion: 4` 增量扩展）

### 1.1 数据模型扩展（100% 向后兼容）
在 `SlideNodeV4` 中新增可选数组 `freeElements?: FreeCanvasElement[]`（渲染层级位于 Bento 便签层之上、页脚与全局 Logo 之下，按 `zIndex` 排序）：

```ts
export type FreeCanvasElement = FreeTextBox | FreeImageBox | FreeTableBox;

export interface FreeElementBase {
  id: string;
  rect: { x: number; y: number; w: number; h: number }; // 逻辑坐标 pt（960×540）
  zIndex: number;
  locked?: boolean;
}

export interface FreeTextBox extends FreeElementBase {
  type: 'free-text';
  doc: RichTextDoc;              // 支持单击即编、行内/行间 KaTeX、自动/手动字号、字色
  defaultFontSizePt: number;     // 默认 16 pt
  backgroundColor?: string;      // 默认透明 'transparent'，可选微白底/微灰底
  paddingPt?: number;            // 默认 6 pt
}

export interface FreeImageBox extends FreeElementBase {
  type: 'free-image';
  imageAssetId?: string;
  imageCrop?: CropRect;
  imageTransform?: ImageTransform;
  annotations?: ImageAnnotation[];
  radiusPt?: number;             // 默认 4 pt
  border?: boolean;              // 可选极细描边与轻投影（做画中画特写覆盖在另一张图上时极具层次感）
  shadow?: boolean;
}

export interface FreeTableBox extends FreeElementBase {
  type: 'free-table';
  table: CardTableBlock;         // 复用升级后的科研表格块（表头默认高亮、合并拆分等）
}
```

### 1.2 直观低门槛的插入与交互
- **顶栏居中悬浮岛轻量扩展**：在原有 **`+ 便签`** 右侧紧邻增加 3 枚极简紧凑图标按钮（或带极短标签的轻按钮）：**`T`（纯文本框）**、**`🖼`（独立图片）**、**`⊞`（独立表格）**，让习惯 PowerPoint 的新手第一眼就能直接插入纯文本框、独立图和独立表，完全不用猜。
- **拖拽边角调整大小 + 允许重叠 + 智能磁吸**：
  - 选中任意自由层元素时，显示简洁的蓝色细框 + **8 方向可拖拽控制点**（图片四角默认锁宽高比、`Shift` 解锁；文本/表格四边自由调宽高）；
  - 允许自由拖拽到画布任意位置，**完全允许图片与图片局部重叠、或盖在便签边缘上方**（满足实验图局部放大特写、角标贴图等需求）；
  - 移动/缩放时自动开启轻量磁吸参考线（吸附页面安全边距、画布中心、同页其他便签及自由元素的左/中/右/顶/中/底，按住 `Alt` 临时关闭磁吸）；
  - 自由文本框保持**单击直接落光标打字**（拖拽四边或顶部抓手移动，不退回双击才能编字的旧坑）；
  - 选中自由元素支持右键「置于顶层 / 上移 / 下移 / 置于底层 / 复制 / 删除」，`Delete` 直接删除，全支持 `Ctrl+Z` 撤销。
- **与 Bento 满铺零冲突**：
  - 点击 `+ 便签` 或在空白画布使用智能粘贴时，仍默认按 Bento 满铺优雅排版；若用户明确点击 `🖼` 插入独立图片，或右键将便签内图片/表格选为「转为自由浮动」，则进入自由层自由摆放。
  - 打印 PDF / 导出 PNG / 导出 PPTX 完整按 `zIndex` 顺序精确输出，零编辑框残留。

---

## 二、默认去装饰 & 右侧栏上下文极简重构

### 2.1 默认去装饰（清爽起步）
- **彩线默认隐藏**：新建空白工程、新建标签页及内置默认配置中，`theme.hideAllAccents` 默认设为 **`true`**（保留完整彩线色板与单卡/单页/全稿开关，喜欢彩线时在「全稿设置」一键打开即可）。
- **新建便签去强制标题/编号**：点击 `+ 便签` 列表首推 **「极简空白便签」**（仅纯白/暗灰圆角底纸 + 1 个干净正文框，**无彩线、无 `01` 编号、无强制标题占位**）；其余预设便签（如纯文、纯图、双图、数据表）默认亦不强塞 `01` 步骤标，保持画面纯净克制。

### 2.2 右侧属性栏上下文渐进披露（彻底治乱）
将原先一长串平铺的右侧栏重构为 **「顶部双 Tab / 抽屉切换 + 上下文极简面板」**（总长缩短 60% 以上，新手零压迫感）：
- **顶行导出区保持不变**：`[ (+备用) 导出 PDF | 2× 3× | 📌 ]`（在导出区旁或 `文件 ▾` 接入 `导出 PPTX`）。
- **轻量双视图分段开关**：**`[ 当前选中 | 全稿设置 ]`**
  1. **「当前选中」视图（默认，随画布焦点自动切换内容）**：
     - **未选中具体元素（页面态）**：仅显示 **「页面版式」**（版式切换 + 页标题/副标题/结论条/备用页开关 + 页眉排布分段胶囊）与 **「风格与配色」**（3 套风格母版 + iOS 滚轮配色）；
     - **选中便签**：显示该便签的「卡内添加（+文本/+图/+表）」「微底色强调」「显示彩线 & 6 色点」「同步组开关」；
     - **选中图片（卡内或自由图）**：仅显示「标注（主高亮）/ 裁切 / 去白边 / 重置裁切」「替换 / 粘贴 / 清空」「缩放滑块」（自由图额外附「置顶/置底」「边框/阴影」）；
     - **选中表格**：仅显示「表头行（默认开）」「高亮此行」「增删行列」「合并/拆分单元格」「行高（标准 | 紧凑）」「列对齐（左 | 中 | 右）」；
     - **选中自由文本框**：仅显示「垂直对齐（自动 | 顶 | 中 | 底）」「底色（透明 | 浅灰 | 白卡）」「置顶/置底」。
  2. **「全稿设置」视图（低频配置集中收纳，平时完全不打扰）**：
     - 统一收纳：**全稿彩线开关（默认隐藏）**、**全稿字体**、**全稿 Logo**、**全稿页脚与页码**、**全稿进度条**、**放映翻页动效**。

---

## 三、表格深度升级 & 放映红笔 `Ctrl+Z / Ctrl+Y`

### 3.1 表格表头默认高亮与编辑增强
- **表头默认高亮**：新建表格（含 `+ 表格`、自由表格、智能粘贴建表、AI 建表）默认 `hasHeaderRow: true`，第 1 行自动呈现清晰的**主题微底纹高亮**（浅色/纸感母版用当前主题主色 `8%` 极淡底色 + 深色粗体 + 底部 `1 pt` 清晰分隔线；暗夜母版用主题主色 `18%` 柔和提亮底色 + 亮白粗体），视觉上立刻与普通数据行拉开层次。
- **补齐实用表格编辑能力**：
  - **单元格合并与拆分**：在 `CardTableBlock` 中新增可选 `merges?: Array<{ row: number; col: number; rowSpan: number; colSpan: number }>`；支持鼠标拖选多个相邻单元格后，在表格浮条/右键/右侧栏一键 **「合并单元格」**，选中已合并单元格一键 **「拆分单元格」**（支持 `Ctrl+Z` 撤销，PDF / PNG / PPTX 同步正确渲染 `rowspan/colspan`）；
  - **右键与浮条快捷操作**：在上方/下方插行、左侧/右侧插列、删除当前行/列、高亮此行、切换紧凑/标准行高、设置当前列左/中/右对齐。

### 3.2 放映态临时红笔 `Ctrl+Z / Ctrl+Y`
- 为放映模式的临时笔迹层（每页独立）维护 `undoStack` 与 `redoStack`：
  - 每完成一笔自由曲线或停顿矫正图形（圆/椭圆/矩形/直线/箭头），压入当前页 `undoStack` 并清空 `redoStack`；
  - 放映态按 **`Ctrl/Cmd + Z`**：撤回当前页最后一笔（若当前页无笔迹则静默无动作，绝不干扰编辑器 Undo 栈）；
  - 放映态按 **`Ctrl/Cmd + Y`** 或 **`Ctrl/Cmd + Shift + Z`**：重做刚刚撤回的笔迹；
  - 按 `E` 清空当前页所有笔迹同样作为 1 步入栈（按 `Ctrl+Z` 甚至能把误按 `E` 清空的笔记瞬间救回！）；
  - Electron 双屏放映时，撤回与重做实时同步至观众副屏；退出放映依然自动销毁全部临时笔迹不标脏原稿。

---

## 四、单向导出 `.pptx` & 从 `.pptx` 学习提取 `.nstpl` 模板

### 4.1 离线单向导出可编辑 `.pptx`
- **技术选型**：引入纯 JS 离线库 **`pptxgenjs`**（打包进本地桌面端与网页版，零外链、零 Python/LibreOffice 依赖）。
- **入口**：`文件 ▾ → 导出为 PowerPoint (.pptx)…`（以及 `Ctrl+K` 指令与 `noteslide-cli render --pptx <out.pptx>`）。
- **高保真映射规则**（基于 `13.333 × 7.5 in` 宽屏 16∶9，与 `960 × 540 pt` 精确 `1 pt = 1/72 in` 换算）：
  1. **背景与母版元素**：完整写入 `surface.canvasBg`、全稿页脚、页码、进度条、单页文献来源角标与全局 Logo；
  2. **便签底纸与彩线**：按计算后的精确坐标绘制圆角矩形底纸（含微底色强调、描边、可选轻投影）与可见彩线；
  3. **富文本与公式**：普通文本（含字体、字号、加粗/斜体/下划线、文字颜色、对齐与列表）映射为**原生可编辑 PPTX 文本框**；若段落含 KaTeX 数学公式，将公式渲染为高清透明 PNG/SVG 嵌入或保留可读文本，避免跨电脑打开 PPTX 公式乱码；
  4. **图片与矢量标注**：无损裁切后的图片直接嵌入原图比例（绝不拉伸变形）；若图片带有归一化坐标矢量标注，一并合成为带标注的高清图或对应矢量形状叠加；
  5. **表格**：直接调用 `slide.addTable(...)` 生成原生可编辑 PowerPoint 表格，保留表头高亮、重点行高亮、列宽比例、列对齐与 `colspan / rowspan` 合并单元格；
  6. **自由层元素与演讲者备注**：自由文本框、自由图片（保持叠放顺序 `zIndex`）、自由表格全部原生映射；每页 `slide.notes` 写入 PPTX 原生 Speaker Notes（`slide.addNotes(...)`）。

### 4.2 从 `.pptx` 学习提取 `.nstpl` 模板（离线风格仿制）
- **入口**：`文件 ▾ → 从 PPTX 提取模板 (.nstpl)…`（及 `noteslide-cli extract-template <source.pptx> -o <out.nstpl>`）。
- **离线解析管线（纯 JS ZIP + XML 解析，零外部依赖）**：
  1. 解压用户选中的 `.pptx` 文件，读取 `ppt/theme/theme1.xml`、`ppt/slideMasters/slideMaster1.xml` 及前几页典型 `slide*.xml`；
  2. **提取视觉基因**：
     - **主题色板（6 槽位）**：提取 `a:clrScheme` 中的 `accent1`–`accent6` 映射为 NoteSlide 6 槽位彩线色；
     - **明暗底色与材质**：读取母版 `p:bg` 背景色与主文字色 `dk1/lt1`——自动判断其属于浅色 Bento、暗夜 Keynote 还是暖色纸感，并生成对应的 `surface` 令牌（画布底色、卡片底色、主副弱字阶、细线色）；
     - **中英文字体**：读取 `a:fontScheme` 中的 `ea`（东亚字体）与 `latin`（拉丁字体），自动匹配映射到 NoteSlide 支持的 5 中文 + 5 英文最优近似字栈；
     - **母版 Logo 探测**：扫描 `slideMaster1.xml` / `slideLayout1.xml` 中位于页眉/四角的小尺寸图片（面积占比 `< 8%`），自动提取其原图字节与归一化坐标设为 NoteSlide 全局 `logo`；
     - **页脚特征**：若母版或页面含统一页脚文字，自动填入 `footer.text`。
  3. **结果交付**：直接生成一个立即可用的 `.nstpl` 模板工程并在新标签页打开预览（含 3 页示例：封面 + 图文内容页 + 数据表页），并弹出简短提取摘要 Toast（如「已提取主题 6 色、深色背景与右上角 Logo，可另存为 .nstpl 模板」）。

---

## 五、AI 接口同步更新与轻量验收标准

- **AI 接口同步**：更新 `ai/schema/ai-deck.schema.json`、`src/core/ai-compiler.js`、`bin/noteslide-cli.mjs`（新增 `render --pptx` 与 `extract-template`）、`ai/mcp/server.mjs`（新增 `noteslide_export_pptx` 与 `noteslide_extract_template`）及 `ai/skill/SKILL.md`。
- **小版本轻量验收原则（跳过重度审核）**：
  - 必跑：`npx tsc --noEmit`（0 错误）、`node --test`（含新增自由层、表格合并、放映笔迹 Undo/Redo、PPTX 导出与模板提取单测全绿）、双端构建 + 便携版/安装版打包冒烟；
  - **免除**：不跑独立审核线程、不跑 2,000 次切页长压测、不做逐页 PDFium 像素 MAE 审计表，仅交付一份简明 `docs/v3.3_更新摘要.md`。
