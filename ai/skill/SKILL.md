---
name: noteslide
description: 使用本地 NoteSlide 渲染引擎将论文、实验结果、技术报告或汇报大纲生成可编辑的 .noteslide 科研演示，并检查排版、导出矢量 PDF、讲义、PNG 和原生可编辑的 PPTX。用于需要本地离线排版、动态科研图、KaTeX 或现有 .nstpl 模板的任务。
---

# NoteSlide 科研演示

在仓库根目录工作。先确认用户需要演示工程、正文、讲义或图片中的哪些交付物。需要可编辑 PPTX 时先说明格式边界。使用原始实验图，保留坐标轴、单位、误差与出处。示例数据只说明排版，不能替代真实测量。

## 在同一份文稿上持续协作

1. 先用 `noteslide_inspect_deck` 读取 `deckRevision`、slideId、cardId、elementId 和 aiLock。页号仅用于展示。可在源稿声明 slideKey、cardKey 供查找，重名时改用 ID。整页替换会重建内部对象，优先改动单个元素。
2. 每次写入前先带 expectedRevision 和 dryRun 预演，查看 changes、diagnostics、outputs.previews。预演只写临时预览图。正式应用时使用同一份原始版本号，写入成功后才使用新 deckRevision。若返回 CONFLICT_REVISION，重新读取并对比人工改动。遇到 AI_LOCKED 请保留锁定内容。不要通过整稿重建规避保护。
3. MCP 使用 noteslide_update_text 改正文或公式，noteslide_update_table 改表格，noteslide_set_cell 改一格，noteslide_add_annotation 追加标注。blockIndex、row、col 从 1 开始，highlightRows 从 0 开始。用 noteslide_set_layout 调权重，noteslide_move_card 停靠或交换，noteslide_change_theme 调母版。参数以 tools/list 为准。
4. 大改前用 noteslide_snapshot 保存命名快照，noteslide_diff 比较 deck 和 other，noteslide_restore 按 name 恢复。快照在原稿旁的 .noteslide-snapshots 目录，移动文稿时请一并保留。桌面打开中的文稿可逐项审阅外部修改。连续编辑复用同一个 MCP 连接，或用 noteslide --daemon 在标准输入逐行发送 JSON-RPC execute 请求。空闲 5 分钟退出，关闭标准输入即可结束。
5. 先预览 noteslide_fix_layout 的 beforeDiagnostics 和 diagnostics，核对图幅、遮挡、表格密度、字号突变及公式边界。保留原工程，用 noteslide_export_markdown 导回文字、公式、表格、稳定 ID 和独立图片。Markdown 不保存全部手工视觉细节。

~~~powershell
noteslide inspect talk.noteslide
noteslide patch talk.noteslide --slide-id S_ID --card-id C_ID --replace-image plot.png --expected-revision REV --dry-run
noteslide fix talk.noteslide --layout-only -o adjusted.noteslide
noteslide export-md adjusted.noteslide -o adjusted.md --assets-dir figures
~~~

常驻输入示例（每行一条）

~~~json
{"jsonrpc":"2.0","id":1,"method":"execute","params":{"argv":["check","talk.noteslide"]}}
~~~

## 优先用 Markdown 写稿、看一张拼图、局部修正

1. 先读 [完整 Markdown 示例](../examples/decay.md)。普通演示直接写 UTF-8 的 talk.md，保留公式中的单个反斜杠。需要指定自由层坐标、合并单元格或归一化标注时使用 JSON。
2. 可在开头用两行 `---` 包住全局属性 title、meetingAndDate、template、surface、theme、cjkFont、latinFont、hideAllAccents、transition。后续独立行 `---` 换页。页首写 layout、title、subtitle、notes、backup、reveal、citation 等属性。固定页不用便签。普通页按 `### 标题` 或 `###` 分卡，标题后可加 `{tinted} {step=1} {align=middle}`。每卡最多一张图和一个表，可用 `![图注](img.png){trim}`、svg 围栏、管道表格与行尾 `{highlight}`。结论条用 `> 标签 | 结论`。
3. 用下方命令从示例试运行，真实稿换成用户授权的文件。读返回的 JSON 和整幅拼图，逐页核对层级、公式、图注与留白。B 是备用页，红色徽标对应诊断。按 slideIndex、cardIndex 和可选 row、column 定位，均从 1 起算，卡号 0 表示版心外的标题等非普通卡。TEXT_OVERFLOW 的 overflowLines 和 maxCharsEstimate 是估算值，结合 recommendedAction 精简文字或拆页。复查以 check 为准。
4. 修改已有稿先 inspect，优先给 patch 指定新文件 -o，确认目标页和授权后再原地写回。一次只做一项。页号为物理顺序，含备用页。单页文件仅含一页，图相对该文件或 --base 解析。替换整页会重建该页，需要保留页内人工调整时仅改备注或换图。重新检查并查看最终拼图，确认 ok 与实际产物，再交付。

~~~powershell
noteslide build ai/examples/decay.md -o output/demo.noteslide --contact-sheet output/overview.png
noteslide inspect output/demo.noteslide
noteslide patch output/demo.noteslide --slide 2 --set-notes "比较第 2 秒的读数" -o output/final.noteslide
noteslide check output/final.noteslide
noteslide render output/final.noteslide --contact-sheet output/final.png --cols 3 --thumb-width 480 --pdf output/final.pdf
~~~

其他补丁任选一条，先准备对应的文件。

~~~powershell
noteslide patch talk.noteslide --slide 2 --file page.md -o revised.noteslide
noteslide patch talk.noteslide --slide 2 --card 1 --replace-image fig.png --auto-trim -o revised.noteslide
noteslide patch talk.noteslide --append-file backup.md -o revised.noteslide
~~~

桌面程序可直接以 `--mcp` 启动本地 stdio 服务。用 noteslide_create_deck 的 source 路径、markdown 原文或 input 对象三选一，指定 output 与可选 contactSheet。noteslide_render_contact_sheet 接受 deck、output、cols、thumbWidth 和可选 slides。noteslide_patch_slide 接受 deck、output 与 slide 加 file、markdown、setNotes 或 card + replaceImage，也可省略 slide 用 appendFile 追加。检查用 noteslide_check_layout。

## 实验图与科研表格

- 先运行 noteslide --help 检查命令。若不可用，请在桌面版「设置 → AI 接入」注册全局命令后重启终端。不要依赖临时解压目录。
- Markdown 可写 ![](fig.pdf#page=2)，JSON 用 image 与从 1 开始的 pdfPage。默认导入第一页，按 300 DPI 渲染为 PNG。输入图保持本地链接和嵌入副本，公开分享前注意工程中包含源路径。
- 自动换图保留裁切、缩放、放大镜和未显式替换的标注。遇 ASPECT_CHANGED 时复查图框与标注。全稿逐卡显现用 defaultRevealEnabled，单页 revealEnabled 可覆盖。
- 表格数字列设置 colAligns 中的 decimal 按小数点或 ± 对齐，striped 为柔和斑马纹开关。无边界排版用 [Pure White](../templates/pure-white.nstpl)。

## 自由图层与 PowerPoint

新稿默认隐藏彩线。需要显示时设 theme.hideAllAccents 为 false。以 [合并表格与插图示例](../examples/layers.json) 为准，在 slides[].freeElements 中声明浮动元素。rect 的 x、y、w、h 使用 960 × 540 pt 画布坐标，zIndex 从小到大叠放，locked 可选。自由层不参与 Bento 分区，需目检覆盖位置。
- free-text 用 text 写 Markdown 或 KaTeX，支持 defaultFontSizePt、paddingPt、backgroundColor 和 verticalAlign。
- free-image 用 image 指定本地图片或用 svg 内嵌，二选一。可设置 autoTrim、annotations、radiusPt、border、shadow。
- free-table 与普通表格卡都使用 table 二维字符串数组。hasHeaderRow 默认开启。merges 中 row、col 从 0 开始，rowSpan、colSpan 是覆盖格数。合并区域不能重叠或越界。colAligns 和 colWeights 的长度等于列数。
- 用 noteslide_import_pptx 导入授权的本地 PPTX，提供 source、output、mode（bento 智能重排或 native 原位转换）和可选 autoTrim。先检查统计和降级提示，再对照原稿复核图表、字体与备注。
- 仅在用户要求公开分享时生成单独的脱敏副本。检查可见正文与图中信息、其他位置出现的原图，切勿自动发布。
- 调用 noteslide_export_pptx，提供 deck 和 output，可选 slides 或 includeBackup。文字和表格可编辑，公式、标注与裁切结果以图片呈现。源稿用 .noteslide 留存。
- 调用 noteslide_extract_template，提供本地 source 和 output，生成含三个示例页的 .nstpl，供 create_deck 继承。只提取外观和统一页脚，不会复刻原稿全文。分享模板前核对页脚与 Logo 是否适合公开。

~~~powershell
noteslide build ai/examples/layers.json -o output/layers.noteslide
noteslide render output/layers.noteslide --pptx output/layers.pptx
noteslide extract-template output/layers.pptx -o output/layers.nstpl
noteslide import-pptx output/layers.pptx --mode native -o output/imported.noteslide
noteslide sanitize output/imported.noteslide -o output/public.noteslide
~~~

## 写稿与渲染

1. 调用 `noteslide_get_schema` 或读取 [Schema](../schema/ai-deck.schema.json) 和 [示例](../examples/demo_ai_deck.json)。每页用标题表述一个可验证结论，把推导或对照条件放进 `notes`。先选版式，再写卡片。表格为等宽二维字符串数组。`annotations` 用未裁切原图的 0–1 坐标，方框用 x/y/w/h，箭头用 x1/y1/x2/y2。
2. 用 `noteslide_create_deck` 指定 `input` 对象、`output` 工程路径、可选 `template` 及本地图基准目录 `base`。模板继承配色、字体、页脚、进度条和 Logo，声明字段优先。路径使用绝对路径或以输入 JSON 为基准的相对路径。原稿保留独立备份。读取旧稿先用 `noteslide_inspect_deck`，再通过 `noteslide_upsert_slide`、`noteslide_delete_slides`、`noteslide_reorder_slides`、`noteslide_replace_image` 修改，指定新的 `output` 以保留原文件。页码和普通便签序号从 1 起算。
3. 对生成的文稿调用 `noteslide_check_layout`。检查每个 `diagnostics`，按 slideIndex 和 cardIndex 定位。遇 OVERFLOW 先精简或拆页，遇 FONT_AT_MIN_LIMIT 检查整组的字数，遇 IMAGE_TOO_SMALL 改大图版式或开启 autoTrim，遇 MISSING_IMAGE 补图。重编并复测，不能仅以进程退出码判定成功。
4. 调用 `noteslide_render_slides`，给出 `deck`、`directory` 和 `slides` 页号数组。实际查看 PNG，核对公式、标注、坐标轴、符号字体与阅读顺序。修正后调用 `noteslide_export_pdf`，用 `handout` 和 `includeBackup` 控制讲义或备用页。向用户交付前复核页数、封面、图表页和末页。需要人工精修时调用 `noteslide_open_gui` 打开最终文稿。
5. 无 MCP 时使用以下等价命令。终端未识别命令时，在安装目录可将 `noteslide` 替换为 `NoteSlide.exe --cli`。只使用授权的本地文件。

~~~powershell
noteslide build ai/examples/demo_ai_deck.json --template ai/templates/apple-light.nstpl -o output/talk.noteslide
noteslide check output/talk.noteslide
noteslide render output/talk.noteslide --slides 2,3 --png-dir output/review --scale 2
noteslide render output/talk.noteslide --pdf output/talk.pdf --handout output/notes.pdf
~~~

## 母版与科研细节

先看投影环境和图的底色。明亮会议室或跨团队交流用 [浅色 Bento](../templates/apple-light.nstpl)。黑底波形图和暗光报告厅用 [暗夜 Keynote](../templates/dark-keynote.nstpl)。理论推导、长公式和打印讲义可优先试 [学术纸感](../templates/swiss-paper.nstpl)。透明图若自带黑字，先查看 PNG，必要时给原图加入适合标注的底色。母版不会更改嵌入图片的内部文字。

在 JSON 的 `theme.surfacePreset` 写入 `apple-light`、`dark-keynote`、`swiss-paper` 或 `pure-white`。显式指定会覆盖模板母版，指定 `typography` 可接管中英文字体。也可以直接传 `--template` 继承母版。`transition` 取 `none`、`fade` 或 `push`，默认无动效。逐条推导时优先用便签显现，避免每次切页都使用轻推。

- 来源放在 `slides[].citation`，可传一行字符串或含 `blocks[].runs` 的富文本，期刊名用 `italic: true`，脚注序号用 `sup: true`。没有真实来源时留空，不编造引文。若为模拟结果请标明。角标出现后下边界会收回 16 pt，须复检。
- 表格卡用 `highlightRows: [2]` 突出第三行。行下标从 0 开始，含表头。一次强调一条关键对照，`tinted: true` 可用于相邻解释卡。不要仅以色彩表达结论。
- `verticalAlign` 默认 `auto`。内容填充率低于 72% 时上方留白为余量的 45%，同组取最大填充率。对照条件需要顶齐时指定 `top`，还可选 `middle` 或 `bottom`。图片去白边可设 `autoTrim: true`。

[光谱示例 JSON](../examples/spectrum.json) 含一张合成黑底图、公式、来源、强调行与解释卡。可用以下命令检查成稿。

~~~powershell
noteslide build ai/examples/spectrum.json --template ai/templates/dark-keynote.nstpl -o output/spectrum.noteslide --pdf output/spectrum.pdf
noteslide check output/spectrum.noteslide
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
