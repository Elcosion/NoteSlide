---
name: noteslide
description: 使用本地 NoteSlide 渲染引擎将论文、实验结果、技术报告或汇报大纲生成可编辑的 .noteslide 科研演示，并检查排版、导出矢量 PDF、讲义和 PNG。用于需要本地离线排版、动态科研图、KaTeX 或现有 .nstpl 模板的任务。
---

# NoteSlide 科研演示

在仓库根目录工作。先确认用户需要演示工程、正文、讲义或图片中的哪些交付物。需要可编辑 PPTX 时先说明格式边界。使用原始实验图，保留坐标轴、单位、误差与出处。示例数据只说明排版，不能替代真实测量。

## 写稿与渲染

1. 调用 `noteslide_get_schema` 或读取 [Schema](../schema/ai-deck.schema.json) 和 [示例](../examples/demo_ai_deck.json)。每页用标题表述一个可验证结论，把推导或对照条件放进 `notes`。先选版式，再写卡片。表格为等宽二维字符串数组。`annotations` 用未裁切原图的 0–1 坐标，方框用 x/y/w/h，箭头用 x1/y1/x2/y2。
2. 用 `noteslide_create_deck` 指定 `input` 对象、`output` 工程路径、可选 `template` 及本地图基准目录 `base`。模板继承配色、字体、页脚、进度条和 Logo，声明字段优先。路径使用绝对路径或以输入 JSON 为基准的相对路径。原稿保留独立备份。读取旧稿先用 `noteslide_inspect_deck`，再通过 `noteslide_upsert_slide`、`noteslide_delete_slides`、`noteslide_reorder_slides`、`noteslide_replace_image` 修改，指定新的 `output` 以保留原文件。页码和普通便签序号从 1 起算。
3. 对生成的文稿调用 `noteslide_check_layout`。检查每个 `diagnostics`，按 slideIndex 和 cardIndex 定位。遇 OVERFLOW 先精简或拆页，遇 FONT_AT_MIN_LIMIT 检查整组的字数，遇 IMAGE_TOO_SMALL 改大图版式或开启 autoTrim，遇 MISSING_IMAGE 补图。重编并复测，不能仅以进程退出码判定成功。
4. 调用 `noteslide_render_slides`，给出 `deck`、`directory` 和 `slides` 页号数组。实际查看 PNG，核对公式、标注、坐标轴、符号字体与阅读顺序。修正后调用 `noteslide_export_pdf`，用 `handout` 和 `includeBackup` 控制讲义或备用页。向用户交付前复核页数、封面、图表页和末页。需要人工精修时调用 `noteslide_open_gui` 打开最终文稿。
5. 无 MCP 时使用以下等价命令。在 Windows 安装目录可将 `node bin/noteslide-cli.mjs` 替换为 `NoteSlide.exe --cli`。只使用授权的本地文件。

~~~powershell
node bin/noteslide-cli.mjs build ai/examples/demo_ai_deck.json --template ai/templates/apple-light.nstpl -o output/talk.noteslide
node bin/noteslide-cli.mjs check output/talk.noteslide
node bin/noteslide-cli.mjs render output/talk.noteslide --slides 2,3 --png-dir output/review --scale 2
node bin/noteslide-cli.mjs render output/talk.noteslide --pdf output/talk.pdf --handout output/notes.pdf
~~~

## 母版与科研细节

先看投影环境和图的底色。明亮会议室或跨团队交流用 [浅色 Bento](../templates/apple-light.nstpl)。黑底波形图和暗光报告厅用 [暗夜 Keynote](../templates/dark-keynote.nstpl)。理论推导、长公式和打印讲义可优先试 [学术纸感](../templates/swiss-paper.nstpl)。透明图若自带黑字，先查看 PNG，必要时给原图加入适合标注的底色。母版不会更改嵌入图片的内部文字。

在 JSON 的 `theme.surfacePreset` 写入 `apple-light`、`dark-keynote` 或 `swiss-paper`。显式指定会覆盖模板母版，指定 `typography` 可接管中英文字体。也可以直接传 `--template` 继承母版。`transition` 取 `none`、`fade` 或 `push`，默认无动效。逐条推导时优先用便签显现，避免每次切页都使用轻推。

- 来源放在 `slides[].citation`，可传一行字符串或含 `blocks[].runs` 的富文本，期刊名用 `italic: true`，脚注序号用 `sup: true`。没有真实来源时留空，不编造引文。若为模拟结果请标明。角标出现后下边界会收回 16 pt，须复检。
- 表格卡用 `highlightRows: [2]` 突出第三行。行下标从 0 开始，含表头。一次强调一条关键对照，`tinted: true` 可用于相邻解释卡。不要仅以色彩表达结论。
- `verticalAlign` 默认 `auto`。内容填充率低于 72% 时上方留白为余量的 45%，同组取最大填充率。对照条件需要顶齐时指定 `top`，还可选 `middle` 或 `bottom`。图片去白边可设 `autoTrim: true`。

[光谱示例 JSON](../examples/spectrum.json) 含一张合成黑底图、公式、来源、强调行与解释卡。用本地 Node 调用时在仓库根目录执行以下命令。

~~~powershell
node bin/noteslide-cli.mjs build ai/examples/spectrum.json --template ai/templates/dark-keynote.nstpl -o output/spectrum.noteslide --pdf output/spectrum.pdf
node bin/noteslide-cli.mjs check output/spectrum.noteslide
~~~

## 版式速查

| layout | 适用场景 |
| --- | --- |
| cover-minimal | 封面，eyebrow、title、authors、affiliation |
| section-divider | 章节转场，number、title、lead |
| three-column-cards | 三步方法、流程或并行实验 |
| two-figure-compare | 处理前后对照，保持两图坐标一致 |
| single-figure-conclusion | 一张主图或数据表加结论条 |
| four-metrics | 四组关键指标，每卡写 metric 和解释 |
| four-grid | 2×2 同尺度图 |
| six-grid | 3×2 条件扫描 |
| wide-figure-two-notes | 波形、时序等宽图与两条观察 |
| side-figure-notes | 主图加三条侧注 |
| summary-split | 结论与待验证问题 |
| thank-you-minimal | 致谢和联系信息 |
| blank | 声明 cards 自动铺满 |

在同一文本内使用 `**重点**`、行首 `- ` 或 `1. ` 列表、`$x_i$` 与 `$$E=mc^2$$`。JSON 中反斜杠写两次。`revealEnabled: true` 时 step=0 初始可见，同步序成组出现，footerNote 可设最后一步。`isBackup: true` 只用于答疑页。

## 动态 SVG

为自包含矢量科研图设置明确的 width、height 与同比例 viewBox，给刻度留边。使用 CSS @keyframes 和普通几何图形。脚本、事件、外链、外部字体、嵌套网页及位图引用会被剥离或拒绝。使用完整基础几何，导出时禁用动画。若轨迹与静帧不同，按下例安排两层。图像放在卡片的 `svg` 字符串，或由 `image` 指向本地文件。示例见 [拟合曲线](../examples/residual.svg)。

~~~xml
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" viewBox="0 0 400 200">
  <style>@keyframes trace{from{stroke-dashoffset:400}to{stroke-dashoffset:0}}
  .moving{stroke-dasharray:400;animation:trace 3s ease-out infinite}</style>
  <path d="M20 16V180H380" fill="none" stroke="#475469"/>
  <g stroke="#086BC2" stroke-width="3" fill="none">
    <path data-print-frame="false" class="moving" d="M24 158Q90 44 370 40"/>
    <path data-print-frame="true" display="none" d="M24 158Q90 44 370 40"/>
  </g>
</svg>
~~~
