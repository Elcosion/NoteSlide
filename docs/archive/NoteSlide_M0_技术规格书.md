# NoteSlide M0 阶段技术规格书（Codex 开发基准）

- **适用阶段**：M0（样式与导出验证）
- **关联文档**：`NoteSlide_项目任务书_v0.2.md`
- **基准坐标系**：逻辑画布 `960 × 540 pt`（`16∶9`）

---

## 1. 视觉与排版设计令牌（Design Tokens）

所有页面按逻辑画布 `960 × 540 pt` 渲染与缩放（工作区视口自适应等比缩放，导出 PDF 时精确映射为 16∶9 页面，建议 `13.333 in × 7.5 in` 即 `960 pt × 540 pt`）。

| 类别 | 参数项 | 精确基准值 | 说明 |
| :--- | :--- | :--- | :--- |
| **画布与工作区** | 逻辑尺寸 / 页边距 | `960 × 540 pt` / 左右 `39.5 pt` | 内容有效宽度固定 `881 pt` |
| **背景与底纸** | 工作区 / 页面 / 便签 | `#F5F5F7` / `#FFFFFF` / `#FFFFFF` | 导出 PDF 仅包含页面区域 |
| **便签轮廓** | 描边 / 投影 | `0.5 pt solid #EBEBED` / `0 2.7pt 9.8pt rgba(32,32,32,0.095)` | 保证高亮投影下纯白卡片轮廓清晰 |
| **圆角规范** | 主卡片 / 底部条 / 图框 / 彩线 | `17 pt` / `13 pt` / `5 pt` / `999 pt`（胶囊） | 严格与 CEE 示例一致 |
| **文字黑灰阶** | 主黑 / 正文 / 副标 / 弱灰 | `#1D1D1F` / `#48484A` / `#626266` / `#717175` | 严禁在正文中使用高饱和彩色 |
| **字体栈** | 中西文无衬线 | `-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", Arial, sans-serif` | 导出 PDF 必须确保离线中文字体不缺字 |
| **页脚（非封面）** | 会议与日期 / 自动页码 | 左 `[39.5, 507, 790, 18]` / 右 `[860, 507, 60, 18]` | `9.5 pt Regular #717175`，封面自动隐藏 |
| **浅色预警** | 白底对比度告警 | `0.21*R + 0.72*G + 0.07*B > 0.82`（归一化 RGB） | 提示「这个颜色在白底上偏浅，投影时可能不易看清」 |

### 内置 6 套主题配色预设（6 槽位 `slot 0–5`）

| 预设名 | 槽位 0 | 槽位 1 | 槽位 2 | 槽位 3 | 槽位 4 | 槽位 5 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **明亮（默认）** | `#007AFF` | `#00B785` | `#FF8A00` | `#9252F5` | `#FF375F` | `#009FCB` |
| **海岸** | `#006EE6` | `#00AD9F` | `#FF7733` | `#5856D6` | `#F14267` | `#00A4DB` |
| **极光** | `#5355EA` | `#00A8CC` | `#19B36B` | `#C23AE4` | `#FF426F` | `#F78400` |
| **日落** | `#FF6337` | `#ED377B` | `#F4A400` | `#8544E0` | `#008DDE` | `#00A783` |
| **投影（高对比）** | `#005DCF` | `#008765` | `#DA6400` | `#7336C9` | `#D82146` | `#007A9E` |
| **单色蓝** | `#007AFF` | `#007AFF` | `#007AFF` | `#007AFF` | `#007AFF` | `#007AFF` |

---

## 2. M0 三页核心版式精确几何规范

所有坐标单位均为 `pt`，格式 `[x, y, w, h]`。

### 版式 A：极简封面 `cover-minimal`（对标 CEE 第 1 页）
- **会议名称与日期**：`[40, 130, 880, 27]`，居中，`13 pt Bold`，`#616165`，支持字母微间距。
- **报告主标题**：`[36, 167, 888, 128]`，居中，`56 pt Bold`，`#1D1D1F`（超长自动换行，最多 2 行，超出触发溢出告警）。
- **报告人**：`[35, 319, 890, 31]`，居中，`16.5 pt Regular`，`#48484A`。
- **单位**：`[40, 355, 880, 27]`，居中，`14 pt Regular`，`#717175`。
- **约束**：无便签卡片、无彩线、无页脚页码。

### 版式 B：三栏图文 `three-column-cards`（对标 CEE 第 6 页）
- **页标题**：`[39.5, 20, 879, 51]`，左对齐，`31 pt Bold`，`#1D1D1F`。
- **副标题/导语**（可选开关，默认开启）：`[40, 70, 878, 30]`，左对齐，`15.5 pt Regular`，`#626266`。
- **上方 3 张等宽便签**（圆角 `17 pt`，列间距 `14.5 pt`，默认槽位 `0 / 1 / 2`）：
  - 默认位置：`x = 39.5 / 338.0 / 636.5`，`y = 123`，`w = 284`，`h = 291`。
  - 内部元素（相对卡片左上角）：
    - 水平彩线：`[20, 25, 32, 4.5]`
    - 步骤标签：`[62, 16, 204, 22]`（`12.5 pt Bold #616165`）
    - 卡片标题：`[20, 44, 244, 32]`（`19 pt Bold #1D1D1F`）
    - 图片安全区：`[15, 90, 254, 91]`（圆角 `5 pt`，内图强制 `object-fit: contain` 居中）
    - 说明文字：`[20, 195, 244, 84]`（`15 pt Regular #48484A`）
- **底部通栏结论条**（可选开关，默认开启；圆角 `13 pt`，默认槽位 `3`）：
  - 位置：`[39.5, 428, 881, 64]`。
  - 内部元素（相对结论条左上角）：
    - 左侧核心指标/标签：`[22.5, 4, 135, 55]`（`31 pt Bold #1D1D1F` 垂直居中）
    - 竖向彩线：`[165.5, 17, 3.5, 30]`
    - 右侧结论说明：`[185.5, 5, 678, 54]`（`16 pt Regular #48484A` 垂直居中）
- **自动重排规则**：
  - 关闭副标题时，上方三栏上移至 `y = 98` 且高度自动增补 `+25 pt`。
  - 关闭底部结论条时，上方三栏底部自动延展至 `y = 492`，新增空间按比例优先分配给图片安全区。

### 版式 C：双图对照 `two-figure-compare`（对标 CEE 第 7 页）
- **页标题**：`[39.5, 20, 879, 51]`，左对齐，`31 pt Bold`，`#1D1D1F`。
- **副标题**（可选开关，默认关闭；开启时下方双卡自 `y = 123` 起排）。
- **上方 2 张等宽图文便签**（圆角 `17 pt`，列间距 `15 pt`，默认槽位 `0 / 2`）：
  - 默认位置：`x = 39.5 / 487.5`，`y = 98`，`w = 433`，`h = 316`。
  - 内部元素（相对卡片左上角）：
    - 水平彩线：`[21, 30, 34, 4.5]`
    - 图片标题：`[66, 16, 350, 32]`（`18.5 pt Bold #1D1D1F`）
    - 科研图安全区：`[14, 58, 405, 211]`（`object-fit: contain` 居中，零裁切零拉伸）
    - 图注：`[13, 272, 407, 32]`（居中，`14.5 pt Regular #48484A`）
- **底部通栏结论条**（可选开关，默认开启；圆角 `13 pt`，默认槽位 `3`）：
  - 位置：`[39.5, 429, 881, 59]`。
  - 内部元素（相对结论条左上角）：
    - 左侧标签：`[16.5, 3, 123, 53]`（居中，`17 pt Bold #1D1D1F`）
    - 竖向彩线：`[154.5, 14, 3.5, 31]`
    - 右侧要点：`[175.5, 3, 685, 53]`（`15.5 pt Regular #48484A` 垂直居中）
- **自动重排规则**：
  - 关闭底部结论条时，上方双图便签自动延展至 `y = 488`，图片安全区高度相应增加至 `285 pt`。

---

## 3. M1 兼容型工程数据模型（`project.json` v1 基准）

```ts
export interface NoteSlideProject {
  schemaVersion: 1;
  meta: {
    title: string;
    meetingAndDate: string; // 用于封面与非封面页左下角页脚
    updatedAt: string;
  };
  theme: {
    presetId: 'bright' | 'coast' | 'aurora' | 'sunset' | 'projector' | 'mono-blue' | 'custom';
    palette: [string, string, string, string, string, string]; // 6 个 #RRGGBB 主题槽位
  };
  assets: Record<string, {
    id: string;
    filename: string;
    mimeType: string;
    width: number;
    height: number;
    // M0 可用 dataUrl / ObjectURL；M1 导出 .noteslide 时统一写为 assets/{id}.{ext}
    src: string;
  }>;
  slides: SlideNode[];
}

export type LayoutType =
  | 'cover-minimal'
  | 'three-column-cards'
  | 'two-figure-compare'
  // M1 预留扩展
  | 'single-figure-conclusion'
  | 'four-grid'
  | 'six-grid'
  | 'summary-split';

export interface SlideNode {
  id: string;
  layout: LayoutType;
  header: {
    title: RichTextInline;
    subtitle?: RichTextInline;
    showSubtitle: boolean;
  };
  coverFields?: {
    eyebrow: RichTextInline;
    title: RichTextInline;
    authors: RichTextInline;
    affiliation: RichTextInline;
  };
  cards: CardNode[];
  footerNote?: CardNode & { visible: boolean }; // 底部通栏结论条
}

export interface CardNode {
  id: string;
  slot: 0 | 1 | 2 | 3 | 4 | 5;
  customColor?: string; // 存在时覆盖 theme.palette[slot]；清除即「跟随主题」
  stepLabel?: RichTextInline;
  title?: RichTextInline;
  metric?: RichTextInline;
  body?: RichTextInline;
  caption?: RichTextInline;
  imageAssetId?: string;
}

// 轻量科研富文本（仅允许安全内联子集：纯文本、bold、sup、sub）
export type RichTextInline = Array<{
  text: string;
  bold?: boolean;
  sup?: boolean;
  sub?: boolean;
}>;
```

---

## 4. 核心工程约束

### 科研图自适应与可读性检测
- 图片容器必须使用 `object-fit: contain`（或等价等比居中绘制算法），禁止任何裁切与变形；支持 `PNG / JPG / WebP / SVG`。
- 替换异形宽高比图（如 `4∶1` 超宽波形图或 `1∶2` 细长图）时，根据真实渲染尺寸检测可读性：若图片渲染后的短边小于 `56 pt`（逻辑单位），在编辑态给出非阻塞提示「当前图幅偏窄/偏矮，建议换用更大图幅版式」。

### 文字溢出检测
- 严禁静默 `overflow: hidden` 吞字，也严禁将正文无下限缩放（设定投影最小字号下限：`11 pt`）。
- 当任意文本框内容高度超过安全区（`scrollHeight > clientHeight + 1`），在该便签右上角展示编辑态告警徽标，悬停/点击说明超出原因（如「说明文字超出 1 行，建议精简」）。

### PDF 导出方案要求（M0 核心技术验证项）
- **硬标准**：导出为精确 `16∶9`（`960 × 540 pt`）的多页 PDF；无页边距白边、无浏览器页眉页脚、无任何编辑控件/选框/告警徽标残留；文字尽可能保持矢量清晰且中文零缺字；科研图保持原始高分辨率无模糊。
- **路线要求**：允许 Codex 评估并选定最稳妥的离线 PDF 导出方案（例如：方案 1「精准 `@page { size: 960pt 540pt; margin: 0; }` 矢量打印样式 + 引导/一键打印导出」，或方案 2「内置离线中文字体的客户端直接生成 PDF」）。须在技术说明中明确对比优劣并给出零失误保障措施，并提交实测生成的 3 页 PDF 供逐页验收。