# NoteSlide M2b 阶段技术规格书（磁吸自由画布、积木便签与统一 8 方向交互）

适用里程碑：M2b（v2.0 自由画布与体验收官）　｜　配套版本：任务书 v2.1
代码基线：`D:\CodexProjects\NoteSlide`（M2a 当前实机代码基线）　｜　日期：2026 年 12 月 21 日

> **基线核对提示**：开工前请 Codex 先确认 `D:\CodexProjects\NoteSlide` 当前 M2a 代码与构建状态（尤其是图片原位裁切、桌面拆分加载、公式浮层、88 符号字体及 `M2a_交付与自检报告.md` 是否已齐全）。如发现 M2a 有遗留未闭合缺陷，请在 M2b 报告中如实列出并一并修复或标注。

---

## 一、界面清理与显性插入入口

### 1.1 删除左下角无意义静态提示
- 彻底移除左下角常驻文案 **`工程保存在本机。按Ctrl+S 保存可携带的.noteslide 文件。`**（含同义静态常驻提示块与多余占位高度），将释放的垂直空间完整让给左侧幻灯页缩略图列表。
- 保留真正有状态价值的轻量反馈：窗口标题栏 `*` 未保存标记、保存成功/失败时的短暂 Toast 提示、以及异常崩溃恢复提示条。

### 1.2 顶部主工具栏一级显性「插入」入口
在主画布上方工具栏固定提供醒目、带图标的一级插入组（常驻可见，严禁藏进右键或折叠菜单）：

| 按钮 | 行为说明 |
| :--- | :--- |
| **`+ 便签`** | 打开**图形化初始便签库浮层**（3 列或 4 列 SVG 线框预览卡片，10 种 preset，见 1.3 节）。点击即在当前页视觉中心（多次连续插入自动 `18 pt` 阶梯错位防完全重叠）添加一张自由便签并自动选中显示 8 方向手柄 |
| **`+ 文本框`** | 直接在画布上插入一个透明无底纸、无彩线的自由文本框（默认宽 `260 pt`、自动贴合高度，自带 8 方向缩放手柄），立即进入可选中/双击或直接输入状态 |
| **`+ 图片`** | 直接插入独立纯图框并触发「选文件 / 直接粘贴」引导（若直接按 `Ctrl/Cmd+V` 贴图且未选中带图槽位，同样自动在画布新建独立图片框放入剪贴板图片，**彻底打破每页图片数量限制**） |
| **`+ 公式`** | 在画布新建独立公式块并立即锚定打开 M2a 的 KaTeX 图形公式浮层（若光标在文本编辑态，则照常在文本内插入行内/行间公式） |

### 1.3 丰富初始便签库（10 种图形化 SVG 线框预设）
所有初始便签本质上都是 `CardElement` + 一组预设的卡内积木块（`blocks`），放上画布后**没有任何结构锁死**，可随时删块、加块、改大小、移位置、改彩线或切横竖线：

1. **图文竖卡**（横彩线 + 步骤小标 + 标题 + 图片框 + 正文框）
2. **标题图文卡**（横彩线 + 标题 + 大图框 + 居中图注框）
3. **纯图便签**（横彩线 + 标题 + 最大化图片框）
4. **双图对照卡**（横彩线 + 标题 + 左右并排 2 个图片框 + 各自图注）
5. **纯文要点卡**（横彩线 + 标题 + 圆点列表正文框）
6. **大指标卡**（横彩线 + 指标名 + `43 pt` 核心数值框 + 简短说明框）
7. **结论横条**（左侧加粗标签/指标 + 竖彩线 + 右侧要点说明）
8. **公式推导卡**（横彩线 + 标题 + 独立行间 KaTeX 公式框 + 说明/变量定义框）
9. **步骤流程卡**（横彩线 + `01 步骤` 编号 + 粗体标题 + 简图框 + 说明框）
10. **空白便签**（仅纯白圆角底纸 + `0.5 pt #EBEBED` 描边 + 轻投影 + 可选彩线，彻底空白供自由搭积木）

### 1.4 便签内自由增删积木（卡内快捷添加条）
当画布上选中某张便签（或选中便签内某个积木块）时，在选中便签外缘上方/下方浮现轻量操作条（仅编辑态可见，绝不进 PDF）：
- **`+ 标题`**、**`+ 正文`**、**`+ 列表`**、**`+ 图片`**、**`+ 公式`**、**`+ 指标`**
- 辅助排版操作：**「自动整理」**（将卡内现有积木按干净垂直间距重新排齐并自动适配卡片高度）、**「贴合内容」**（收缩/撑开卡片底边贴合最底层积木 + 安全内边距）、**「复制」**、**「删除便签」**。
- 新插入卡内积木默认落位在当前卡内已有内容最下方（若卡片高度不足，自动平滑撑开卡片底边容纳新积木，避免重叠看不见）。

---

## 二、分层选中模型与 `Delete` 键全场景语义

### 2.1 五层清晰选中态（让用户一眼看懂 `Delete` 会删什么）

| 层级 | 状态定义 | 视觉反馈（仅编辑态） | `Delete` / `Backspace` 行为 | `Esc` 行为 |
| :--- | :--- | :--- | :--- | :--- |
| **L1 缩略图页** | 左侧缩略图栏处于活动焦点，选中 1 页或多页（支持 `Click` / `Ctrl+Click` / `Shift+Click`） | 缩略图外框高亮 `#007AFF` | **直接删除选中的幻灯页**（至少保留 1 页；仅剩 1 页时轻提示不可删；多选删除合为 1 步 Undo） | 取消多选回到当前页 |
| **L2 画布顶层元素** | 选中 1 个或多个画布元素（便签、独立文本框、独立图片、独立公式、页标题/副标题） | `#007AFF` `1.5 pt` 实线选中框 + **8 方向白色/蓝边缩放手柄** + 移动光标 | **删除所有选中的整张便签或独立元素**（多选删除合为 1 步 Undo） | 退出至无选中 `L0` |
| **L3 便签内积木块** | 单击已选中便签内部的某个标题/正文/图片/公式/指标/彩线块 | 积木块显示清晰 `#005DCF` 框 + **8 方向缩放手柄**；父便签退为淡蓝色虚线轮廓提示隶属关系 | **仅删除该选中的积木块**（如删图块、删单个文本框、删公式块或隐藏彩线），绝不误删整张便签；若删空全部积木，便签保留为空白底纸并显示极轻「+ 添加内容」提示 | 退回选中父便签 `L2` |
| **L4 文本/公式编辑态** | 光标正在 `contenteditable` / `input` / `textarea` 或公式编辑浮层内输入 | 插入光标闪烁，框体呈现柔和编辑高亮 | **仅执行正常字符/公式原子节点删除**，严禁误删块、便签或幻灯页 | 提交并退回 `L3` 或 `L2` |
| **L5 图片裁切态** | 图片处于 8 方向无损裁切模式 | 原图半透明暗色遮罩 + L 形粗角/边裁切框 | **不删除图片**（避免调裁切时误按删图），给出轻提示「按 Enter 完成裁切，按 Esc 取消」 | 取消/退出裁切退回 `L3`/`L2` |

- **关键焦点衔接防坑**：
  - 点击左侧缩略图切换页面后，焦点必须停留在缩略图栏（`L1`），用户顺手按 `Delete` 就能直接删掉刚点中的那页（再按 `Ctrl+Z` 立刻救回）；
  - 点击画布空白处或画布元素后，焦点立即切回画布（`L2`/`L3`），此时按 `Delete` 只针对画布元素，绝不误删左侧幻灯页；
  - 对「已锁定（`locked: true`）」的元素，按 `Delete` 跳过并轻提示「元素已锁定」。

---

## 三、统一 8 方向原位缩放、移动与智能磁吸系统

### 3.1 统一控制框组件（`TransformBox`）
用户明确要求：**便签、文本框与图片的大小调整必须像 M2a 的图片裁切一样直接、跟手、直观。**
因此全编辑器必须复用一套**统一的 8 方向原位拖拽引擎**：
- **8 个手柄**：四角（`nw`, `ne`, `sw`, `se`）+ 四边中点（`n`, `s`, `e`, `w`）。视觉参考 M2a 图片裁切框的高辨识度质感（清晰线条 + 易抓握的圆角方/角手柄），并保证无论画布缩放比例如何，**屏幕空间实际命中热区不小于 `12 × 12 px`**。
- **实时读数**：移动或缩放期间，在框体近旁显示轻量化坐标/尺寸角标（如 `433 × 192 pt` / `X 39.5, Y 123`），松手即隐。
- **键盘微调**：选中 `L2`/`L3` 元素时，方向键微移 `1 pt`，`Shift + 方向键` 微移 `10 pt`（记入 Undo 栈，连续按键合并为 1 步）。
- **直接拖拽移动**：
  - 画布元素（便签、自由文本框、独立图片、独立公式）：按住框体边线或非文本编辑区直接拖到画布任意位置；
  - 便签内积木块：按住积木块边框或移动手柄即可在便签内自由移动位置（默认带卡内智能磁吸，也可随时点便签「自动整理」恢复规整排版）。
- **图片「调框大小」与「裁切」清晰双态分离**：
  - **常规选中态（蓝色实线框 + 8 手柄 = 调整大小与位置）**：
    * 拖 **四角手柄**：默认**按当前裁切后宽高比等比缩放图片框**（绝不变形），按住 `Shift` 可自由解锁框体比例；
    * 拖 **四边手柄**：单向改变图片框宽高，框内图片继续保持 `object-fit: contain` 等比完整居中不裁切；
    * 仍保留 M2a 的缩放滑块与「恢复 100% 完整比例」。
  - **裁切态（点击「裁切」或双击图片 = 原图暗色遮罩 + L 形粗角裁切手柄）**：
    * 沿用用户已经满意的 M2a 8 方向非破坏性裁切体验，裁切完成后自动退出并回显调整后的蓝色大小框。
- **文本框 8 方向缩放行为**：
  - 拖左右边/四角调整文本框宽度（文字即时重排换行）与高度；
  - 双击下边中点手柄（`s`）：**一键自动贴合当前文本真实高度**；
  - 严禁静默 `overflow: hidden` 吞字：内容超出当前框高度时显示编辑态底部柔和警示线与角标提示。
- **便签（卡片）8 方向缩放行为**：
  - 默认策略（**智能适配**）：当用户拖动便签四边/四角时，卡片内宽度贴合卡片左右内边距（容差 `±4 pt`）的积木块自动随卡片宽度同步伸缩；其余积木保持原逻辑尺寸或按比例平滑适应并避免超出底纸（同时在右侧面板提供切换：**「适配内容宽度（默认） / 仅调底纸 / 等比缩放」**）。
  - 最小尺寸限制：便签 ≥ `80 × 44 pt`，文本框 ≥ `40 × 18 pt`，图片框 ≥ `32 × 24 pt`。

### 3.2 智能磁吸对齐与等距分布线
- **激活与禁用**：拖拽移动或 8 方向缩放时默认开启（磁吸阈值 **`5 pt`**）；按住 **`Alt`** 键临时关闭磁吸便于像素级微调。
- **画布级磁吸参考目标**：
  1. 页面安全边距：`x = 39.5 pt`、`x = 920.5 pt`、`y = 20 pt`、`y = 492 pt`（及页脚上方基准线）；
  2. 页面中心线：`x = 480 pt`、`y = 270 pt`；
  3. 同页其他元素（便签/自由文本框/图片/标题）的左、中、右与顶、中、底边；
  4. **等距参考线**：水平或垂直方向出现 3 个以上同排/同列元素时，智能提示相等间距（如 `15 pt`）。
- **卡内级磁吸参考目标**：
  1. 卡片内安全边距（`14–21 pt`）与卡片水平/垂直中心线；
  2. 同卡内其他积木块的边缘与中心线。
- **视觉与隔离**：磁吸参考线采用细腻的 `1 px` 品红/蓝色引导线（配间距数值标签），**仅编辑态可见，导出 PDF 100% 隐藏**。

### 3.3 多选、层级与对齐工具
- 支持画布空白处 **框选（Marquee）** 与 `Shift+Click` 多选多个元素，支持整体拖拽移动、批量 `Delete` 删除与批量修改主题槽位/彩线色。
- 右侧属性面板（及右键菜单）提供：
  - **层级控制**：置于顶层 / 上移一层 / 下移一层 / 置于底层（修改 `zIndex`）；
  - **对齐与分布**（选中 ≥ 2 个元素时激活）：左对齐、水平居中、右对齐、顶对齐、垂直居中、底对齐、水平等距分布、垂直等距分布；
  - **单元素锁定/解锁**（`locked`）：锁定背景大图或标题防止误拖误删；
  - **便签装饰控制**：显示/隐藏彩线、横线/竖线切换、彩线长度/粗细与 6 槽位主题色/单卡覆写。

---

## 四、数据模型升级（`NoteSlideProjectV3`，`schemaVersion: 3`）

```ts
export interface RectPt {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NoteSlideProjectV3 {
  schemaVersion: 3;
  meta: {
    title: string;
    meetingAndDate: string;
    updatedAt: string;
  };
  theme: {
    presetId: 'bright' | 'coast' | 'aurora' | 'sunset' | 'projector' | 'mono-blue' | 'custom';
    palette: [string, string, string, string, string, string];
  };
  footer: FooterConfig; // 完整继承 M2a 统一页脚与页码配置
  assets: Record<string, ImageAsset>; // 原始无损图片资产（不限数量）
  slides: SlideNodeV3[];
}

export interface SlideNodeV3 {
  id: string;
  sourceTemplate?: string; // 仅记录初始来源版式（供缩略图兜底名或切版式参考），不锁死编辑
  backgroundColor?: string; // 默认 '#FFFFFF'
  hideFooter?: boolean;
  notes?: string;           // 演讲者备注（导出正文 PDF 100% 隐藏）
  elements: SlideElement[]; // 自由画布顶层元素（按 zIndex 渲染）
}

export type SlideElement = CardElement | FreeTextElement | FreeImageElement | FreeMathElement;

export interface ElementBase {
  id: string;
  rect: RectPt;
  zIndex: number;
  locked?: boolean;
  role?: 'page-title' | 'page-subtitle' | 'cover-eyebrow' | 'cover-title' | 'cover-authors' | 'cover-affiliation' | 'ack' | 'footer-note';
}

export interface CardElement extends ElementBase {
  type: 'card';
  style: {
    fill: string;           // 默认 '#FFFFFF'
    borderColor: string;    // 默认 '#EBEBED'
    borderWidthPt: number;  // 默认 0.5
    radiusPt: number;       // 默认 17（结论条 13）
    shadow: boolean;        // 默认 true
  };
  accent?: {
    visible: boolean;
    orientation: 'h' | 'v';
    slot: 0 | 1 | 2 | 3 | 4 | 5;
    customColor?: string;   // 存在时覆写 theme.palette[slot]
    rect: RectPt;           // 相对卡片左上角坐标，也可选中微调或由「自动整理」管理
  };
  resizeMode?: 'adapt' | 'frame-only' | 'scale'; // 默认 'adapt'
  blocks: CardBlock[];
}

export type CardBlock = CardTextBlock | CardImageBlock | CardMathBlock;

export interface CardTextBlock {
  id: string;
  type: 'text';
  kind?: 'step' | 'title' | 'body' | 'metric' | 'caption' | 'label';
  rect: RectPt;             // 相对卡片左上角坐标（pt）
  doc: RichTextDoc;         // 复用 M1a/M2a 富文本（含行内/行间 KaTeX、字号、对齐、列表、高亮）
  defaultFontSizePt: number;
  verticalAlign?: 'top' | 'middle' | 'bottom';
  overflowPolicy?: 'warn';
}

export interface CardImageBlock {
  id: string;
  type: 'image';
  rect: RectPt;             // 相对卡片左上角坐标（pt）
  radiusPt?: number;        // 默认 5
  imageAssetId?: string;
  imageCrop?: { top: number; right: number; bottom: number; left: number };
  imageTransform?: { zoom: number; offsetX: number; offsetY: number };
}

export interface CardMathBlock {
  id: string;
  type: 'math';
  rect: RectPt;             // 相对卡片左上角坐标（pt）
  latex: string;
  displayMode: boolean;     // 默认 true
  fontSizePt?: number;
  colorMode?: 'ink' | 'accent';
}

export interface FreeTextElement extends ElementBase {
  type: 'text';
  doc: RichTextDoc;
  defaultFontSizePt: number;
  verticalAlign?: 'top' | 'middle' | 'bottom';
  accentSlot?: 0 | 1 | 2 | 3 | 4 | 5; // 可选关联槽位以支持文字局部彩线色高亮
}

export interface FreeImageElement extends ElementBase {
  type: 'image';
  radiusPt?: number;
  imageAssetId?: string;
  imageCrop?: { top: number; right: number; bottom: number; left: number };
  imageTransform?: { zoom: number; offsetX: number; offsetY: number };
}

export interface FreeMathElement extends ElementBase {
  type: 'math';
  latex: string;
  displayMode: boolean;
  fontSizePt?: number;
}
```

### 无损迁移与跨工程兼容规则
1. **自动迁移 v1 / v2 → v3**：
   - 复用现有 10 种版式几何计算函数，在打开任意 v1 `project.json` 或 v2 `.noteslide`（含 M1b 9 页 CEE 示例与 M2a 工程）时，**一次性精确展开为 `SlideNodeV3.elements`**，保持原有每一页的每一张卡片、彩线位置与槽位/覆写色、文字、字号、公式、`imageCrop`、`imageTransform`、演讲者备注 `notes` 及统一页脚 `footer` **视觉 1∶1 无损保留**。
   - 左侧缩略图标题读取优先级：`role === 'cover-title'` → `role === 'page-title'` → 第一段非空文本 → `sourceTemplate` 中文名 → `"未命名页面"`。
2. **「新建页面 / 应用模板」行为升级**：
   - 图形化 SVG 线框新建页弹窗继续展示全部 10 种高审美布局 + **新增「空白画布」第 11 个入口**；新建后生成的是一页普通自由画布页，可随意改造。
   - 「套用页面模板」切换既有页面版式时，自动提取当前页已有标题、副标题、便签内图文/公式/图片与彩线色映射填入目标模板，并支持 `Ctrl+Z` 一键撤回。
3. **`.noteslide` 导入旧版与跨工程导出**：
   - 「从其他 `.noteslide` 导入页面」与跨窗口复制粘贴整页同时兼容导入 v1/v2/v3 工程，导入前先在内存中迁移为 v3 节点再按内容哈希合并资产。
   - 新保存的 `.noteslide` 在 `manifest.json` 写入 `schemaVersion: 3`（保持 `formatVersion: 1` ZIP 结构不变）。

---

## 五、性能与 PDF 零回归硬约束

1. **拖拽 60 fps 流畅度保障**：
   - 移动、8 方向缩放与磁吸计算期间，使用轻量 transform/临时变量配合 `requestAnimationFrame` 更新画面，**手势结束（`pointerup`）才提交一次 Undo 历史快照并防抖更新左侧该页缩略图**，严禁拖动每像素全量序列化快照或重绘缩略图栏！
2. **PDF 矢量导出与零控件残留**：
   - `elements` 与 `blocks` 均以精确绝对逻辑坐标（`pt`）输出至 `960 × 540 pt` 打印 DOM，继续沿用无损 PNG 裁切副本、KaTeX 内联矢量字体与 Noto Sans SC / Symbols 字体（88/88 符号零缺字）。
   - 严禁将蓝色选中框、虚线父卡轮廓、8 方向缩放手柄、尺寸 tooltip、磁吸参考线、卡内快捷添加条、溢出提示、空槽提示或演讲者备注输出到 PDF。
3. **离线网页版与桌面版严格同源**：
   - `node build.mjs` 生成的 `dist/index.html` 与 `node package.mjs` 生成的 Electron 便携目录共用完全一致的自由画布引擎与 v3 数据格式，双向打开 `.noteslide` 无损失。
