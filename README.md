# NoteSlide 5.1.0

[官网展示站](https://elcosion.github.io/NoteSlide/) · [免安装在线试用](https://elcosion.github.io/NoteSlide/app/) · [已发布版本](https://github.com/Elcosion/NoteSlide/releases)

离线编辑科研汇报，保存为可携带的 `.noteslide` 工程，放映或导出 16∶9 矢量 PDF、A4 讲义、高清 PNG 和可编辑 PPTX。首次无参数启动打开五页「快速上手教程」。

## 5.1 制稿与检查

用 `scan-assets` 浏览本地素材，用 `slot-budget` 和 `preview-fit` 在写稿前查看卡槽尺寸、试排内容。用 `check --profile academic` 检查排版和 SVG 最终字号。`human-feedback` 列出上次 AI 交付后的修改，重复偏好需在设置中确认。此版本还改进了可编辑 PPTX 的换行处理。

[5.1 更新摘要](docs/v5.1_更新摘要.md) · [检查配置](ai/profiles) · [合成示例](ai/examples/golden)

## 实时协作

打开右上角 **AI**，选择对象、当前页或全稿。按 **Ctrl+Shift+A** 框选区域，复制含对象 ID、保护范围与任务要求的上下文。桌面端在「设置 → AI 接入」连接可信的本地 MCP 客户端，客户端通过 `noteslide_get_task` 领取主动发送的任务。浏览器版支持复制任务。

本地桥仅监听 127.0.0.1 的随机端口，按会话鉴权，默认开启。可在设置中关闭。同一 Windows 账户下能读取会话凭据的程序也能读取未保存内容。外部 AI 服务如何处理数据取决于所选客户端，分享前请核对路径、截图和数据范围。

~~~powershell
noteslide get_editor_state
noteslide get_outline @active
noteslide render_debug_overlay @active --slide 2 -o debug.png
noteslide apply @active --ops ops.json --dry-run
noteslide apply @active --ops ops.json
~~~

从大纲取得 deckRevision，填入下方 ops.json 的 expectedRevision。先预演，再提交。在线提案需人工确认，可逐项接受或拒绝，一次 Ctrl+Z 撤销整批。离线时把 @active 换成文件路径并指定 -o 新副本。具体工具与选择器见 [Agent Skill](ai/skill/SKILL.md)。

~~~json
{"expectedRevision":"替换为当前版本","operations":[{"action":"set_table_style","selector":["type:table","!manual_override"],"tableStyle":"three-line"}]}
~~~

## 快速上手

1. 打开「文件 → 快速上手教程」，或在「文件 → 导入 PowerPoint」选择 PPTX。智能 Bento 模式按内容分栏，原生模式保留对象位置参考。复杂图表、SmartArt、旋转和母版细节请对照原件复核。 需要 AI 接续编辑时，从文件菜单导出 Markdown 结构与图片。
2. 点「+ 便签」自动铺满，用旁边的文字、图片和表格工具叠加自由元素。导入 PDF 实验图后可选页、标注、添加局部放大镜。多图页点「对齐多图绘图区」，检查红色虚线框，必要时手调。图像比例不同时请优先核对刻度和标签。
3. 右键收藏图片、公式、表格、便签或整页。打开底部「素材库」搜索、点击或拖入，Ctrl+Z 撤销。桌面素材保存在用户数据目录 library，网页版使用当前浏览器的 IndexedDB。请另存重要原件。
4. Ctrl+, 打开设置，独立切换编辑器深浅色或跟随系统。桌面版在「AI 接入」复制 MCP 配置，连接后可用 Markdown 建稿、按对象 ID 预演修改、审阅差异。
5. 放映前检查缺图、溢出和屏幕状态。Q 搜索正文和备用页，回车跳转，Backspace 返回原页原步序。L 开关聚光灯，滚轮调光圈。使用双屏时搜索面板仅在演讲者屏上显示。
6. 公开前用「文件 → 公开分享脱敏导出」生成新副本。默认清除备注、备用页、隐藏块、路径、元数据和未引用图片，物理裁掉 imageCrop 外区域。再检查正文、图像、Logo 和其他位置引用的完整原图。请从副本导出 PDF 或 PPTX。

~~~powershell
noteslide import-pptx talk.pptx --mode bento -o arranged.noteslide
noteslide import-pptx talk.pptx --mode native -o positioned.noteslide
noteslide sanitize arranged.noteslide -o public.noteslide
~~~

[便携版下载](https://github.com/Elcosion/NoteSlide/releases/download/v5.1.0/NoteSlide-Portable-5.1.0-x64.exe) · [安装版下载](https://github.com/Elcosion/NoteSlide/releases/download/v5.1.0/NoteSlide-Setup-5.1.0-x64.exe) · [校验清单](artifacts/v5.1/SHA256SUMS.txt)

## 直接使用

- **单文件便携版**　只需复制「release/NoteSlide-Portable-5.1.0-x64.exe」。首次运行会解压到 %LOCALAPPDATA%\NoteSlide-Portable\5.1.0\ 下的独立构建目录，再次启动复用缓存。不会主动注册文件关联。不要单独发送解压目录里的 NoteSlide.exe。
- **安装版**　关闭已打开的 NoteSlide，运行「release/NoteSlide-Setup-5.1.0-x64.exe」。选择当前用户可写的安装目录，安装向导默认勾选将 noteslide 命令加入当前用户 PATH，可取消。按需勾选桌面快捷方式和 .noteslide、.nstpl 双文件关联。Windows 已有默认应用时可用“打开方式”切换。通过“已安装的应用”卸载，个人文稿和设置保留。两个分发包均未签名。
- **文件关联**　双击 `.noteslide` 打开文稿，双击 `.nstpl` 派生未命名新稿。Windows 桌面版可通过「设置 → 通用与外观 → Windows 文件关联」检测并确认修复。便携版请先将 EXE 放在固定位置。若 Windows 已指定其他应用，请在默认应用设置中手动选择 NoteSlide。
- **单文件网页版**　在 Chrome 或 Edge 打开「dist/index.html」，无需联网。浏览器会尝试恢复上次暂存的文稿。网页使用本机字体，备份轮换和打开本地目录仅桌面端提供。
- **打开工程**　按 Ctrl+O 选择 .noteslide 或历史工程 JSON。也可将 .noteslide 拖到便携版图标上，或通过命令行传入带引号的路径。

~~~powershell
.\release\NoteSlide-Portable-5.1.0-x64.exe ".\artifacts\v3.4\decay.noteslide"
~~~

## 3.6 AI 协作

在桌面右键锁定页面或便签后，AI 修改会遵守只读限制。外部改动可在审阅面板并排比较，勾选应用后可一次撤销。点击「忽略」后请核对磁盘版本再手动保存。文件菜单支持导出 Markdown，网页含图时下载 ZIP。请保留原始工程以便继续编辑精确版式。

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

## 3.5 科研图与排版

- 右栏「全稿设置」集中管理母版、配色与默认逐卡显现。单页可独立开关或恢复跟随。选择文本、图片、表格、便签或多选自由元素时，顶部工具会跟着变化。
- 桌面版用文件选择框或拖放插入本地图片时，工程同时保留嵌入副本与原图链接。重新打开、切回窗口或点击「检查实验图更新」后，可查看列表并一次刷新。Ctrl+Z 撤销整批操作。找不到文件会继续使用副本。新来源可能需要确认读取。
- 手动换图可分别选择保留裁切、缩放和标注。粘贴覆盖、链接刷新和 AI 换图默认保留，比例偏差超过 8% 会提示复核。更新前后坐标轴有变化时，仍需自行核对标注。
- 本地 PDF 单页直接置入，多页显示选页窗口。PDF.js 从 450 DPI 起按图幅及演示页尺寸自适应渲染为无损 PNG，并尝试裁去白边。实际有效 DPI 受画布上限、裁切和放大影响。Markdown 用 `![](figure.pdf#page=2)`，JSON 用 `"image": "figure.pdf", "pdfPage": 2`，省略页号使用第 1 页。网页版保留嵌入图，不能监听本地路径。
- 选择图片后点「放大镜」，在图上拖出采样区。可选矩形或圆形，拖动两框调整位置，拖动控制点调大小。可开关连线、按 Delete 移除、Ctrl+Z 撤销。放大清晰度受原图像素限制。
- 表格可开柔和斑马纹、紧凑行高与小数点或 ± 对齐。AI 用 `striped: true` 和 `colAligns` 中的 `decimal`。全稿逐卡显现字段为 `defaultRevealEnabled`，单页 `revealEnabled` 优先。
- 工程和模板可能保存本地绝对路径及未裁切的原图。暂停链接仍会保留路径。公开分享时建议使用检查过的 PDF 或 PNG。
- 稳定命令位于 `%LOCALAPPDATA%\NoteSlide\bin\noteslide.cmd`。升级后启动一次桌面程序以更新转发入口。若终端找不到命令，在「设置 → AI 接入」注册并重开终端。修复失效旧技能时会备份旧文件。

## 3.4 本地 AI 接入与 Markdown 写稿

按 Ctrl+, 打开设置，进入「AI 接入」。桌面版可检查全局命令、注册当前用户的 PATH、安装或更新 Codex 技能、复制 MCP 配置和提示词。注册后请新开终端。技能写入当前用户的 `.codex/skills/noteslide/SKILL.md`，调用路径绑定到本机主程序。安装后新开 Codex 会话即可使用。网页版提供语法速查。

本地命令与 MCP 服务都可使用桌面版内置的运行环境，无需另外安装 Node.js。未注册命令时，在安装目录用 `.\NoteSlide.exe --cli` 代替下方的 `noteslide`。MCP 客户端直接启动 `NoteSlide.exe --mcp`。以下示例在仓库根目录运行。

~~~powershell
noteslide build ai/examples/decay.md -o output/demo.noteslide --contact-sheet output/review.png
noteslide check output/demo.noteslide
noteslide patch output/demo.noteslide --slide 2 --set-notes "比较两条曲线的斜率" -o output/revised.noteslide
noteslide render output/revised.noteslide --contact-sheet output/final.png --cols 3 --thumb-width 480 --pdf output/talk.pdf --include-backup
~~~

- [Markdown 样稿](ai/examples/decay.md) 用独立的 `---` 换页、`###` 分卡。支持 SVG、表格、高亮行、公式与备注。图片路径相对稿件目录，也可指定 --base。
- 拼图默认包含所有备用页。红色页码对应体检告警。检查 diagnostics 中的页号、卡号、溢出行数和建议字数，精简后重新运行 check。严重溢出会暂停正式导出，仍能查看拼图。
- patch 一次只做一件事。可选 `--slide 2 --file page.md` 换页、`--slide 2 --card 1 --replace-image figure.png --auto-trim` 换图、`--slide 2 --set-notes "备注"` 或 `--append-file extra.md` 追加页。页号按文件顺序从 1 开始。省略 -o 会原地修改，先保存并关闭正在编辑的文稿。
- MCP 用 noteslide_create_deck 的 source、markdown 或 input 建稿，再用 noteslide_render_contact_sheet 查看全稿、noteslide_patch_slide 局部调整。详见 [技能说明](ai/skill/SKILL.md)。

查看[可编辑工程](artifacts/v3.4/decay.noteslide)、[六页 PDF](artifacts/v3.4/decay.pdf) 与[拼图](artifacts/v3.4/contact_sheet.png)。

## 3.3 自由图层与 PowerPoint

- 顶栏「＋ 便签」旁的三个图标分别插入自由文本、图片和表格。自由元素可以互相叠放，也可以盖在便签上。拖动边框移动，拖控制点缩放，按 Alt 暂停磁吸。图片默认等比缩放，按 Shift 拖角点解除。右键可调图层顺序、复制或删除。
- 新稿默认隐藏彩线，首张预设是只有正文的空白便签。右栏「当前选中」跟随选区，「全稿设置」集中管理彩线、字体、Logo、页脚、进度条与过场。历史文稿保留原有设置。
- 表格首行默认加底色。拖选相邻单元格后可合并，再拆分可恢复各格原文。右键可调整行列、行高和列对齐。卡内图片与表格也能从右键菜单转成自由元素。
- 放映时 Ctrl+Z 可撤回本页笔迹或 E 清空操作，Ctrl+Y 或 Ctrl+Shift+Z 重做。退出放映即清空笔迹。
- 「文件 → 导出 → 导出为 PowerPoint」生成可编辑的宽屏演示文稿，保留表格、文本、图片、层次与演讲者备注。公式输出为高清透明图片，裁切和标注合成到图片。跨机字体替换可能改变换行。保留 .noteslide 源稿便于继续编辑公式和标注。
- 「文件 → 从 PPTX 提取模板」生成 .nstpl 并打开三页新预览。可识别主题色、背景、近似字体、统一页脚及母版或版式边角的小 Logo。复杂母版、渐变和非标准占位符可能需要手动调整。两个命令也可用 Ctrl+K 搜索。

查看[合成光谱演示](artifacts/v3.3/optics.pptx)、[提取的模板](artifacts/v3.3/optics.nstpl)与[3.3 更新摘要](docs/archive/v3.3_更新摘要.md)。

## 母版与演示工具

「文件 → 从模板新建 → 官方母版」会打开独立的新稿。也可在右栏「全稿设置 → 风格母版」切换现有文稿，Ctrl+Z 恢复。切换会使用对应的推荐字体，仍可在「全稿字体」改动。

| 母版 | 使用场景 | 模板 |
|---|---|---|
| Apple 浅色 Bento | 新建空白工程默认，白底圆角便签卡片 | [apple-light](ai/templates/apple-light.nstpl) |
| 暗夜 Keynote | 暗光报告厅、黑底波形图 | [dark-keynote](ai/templates/dark-keynote.nstpl) |
| Pure White | 无边框、无底色、无投影 | [pure-white](ai/templates/pure-white.nstpl) |
| 学术纸感 | 暖白细线框和衬线字体，适合理论推导 | [swiss-paper](ai/templates/swiss-paper.nstpl) |

试用[模拟光谱工程](artifacts/v3.2/dark_keynote_showcase.noteslide)，对照[暗夜 PDF](artifacts/v3.2/dark_keynote_showcase.pdf) 与[纸感 PDF](artifacts/v3.2/swiss_paper_showcase.pdf)。

- **文字和表格**　选中内容块，按需要选择自动、顶、中或底。自动模式让稀疏内容略偏上居中，填充率达到 72% 时顶齐，同步组统一对齐。指针靠近表格列缝即可拖宽，双击恢复均分。
- **强调与引用**　单击单元格后，在表格浮条或右栏点「高亮此行」。右键便签可切换「微底色强调」。在右栏填写「本页文献来源」，再单击画布上的来源文字设置斜体、上标。清空后收回来源占位。
- **放映**　右栏「翻页动效」可选无、淡入、轻推。画框或箭头后保持按下约 350 ms，笔迹可矫正为圆角框或对称箭头。画箭头时在笔尖向后斜拉一小段。
- **批量去白边**　在设置、全稿设置或 Ctrl+K 搜索「全稿图片一键自动去白边」。处理正文和备用页的可编辑未裁切位图，跳过已有裁切、锁定图和 SVG，保留原件，Ctrl+Z 一步还原。

## 从示例试用

单击「文件 → 快速上手教程」随时打开一份新练习稿。第 2 页可拖动同步分隔条，第 3 页可编辑表格和公式。按 Ctrl+S 另存练习稿。菜单与指令面板均已移除旧科研示例。

- **模板**　「文件 → 另存为模板」写入 .nstpl。「从模板新建」或打开模板会生成独立的未命名稿，保留结构与外观，第一次保存需选择文稿路径。[官方母版目录](ai/templates/)
- **逐卡显现**　右侧页面布局开启后，点蓝色角标改步序。0 表示初始显示，相同步序同时出现。放映翻页先展示下一组，向左回退。PDF、讲义和 PNG 输出完整内容。
- **批量操作**　左栏 Ctrl 或 Cmd 增减选择，Shift 连选。右键批量设备用、复制或删除，拖动任意选中页可整组移动。Ctrl+Z 一步撤销。右下角问号、英文 ?、全角 ？或 Shift+/ 可打开快捷键表。
- **画笔与图注**　红笔根据速度自动调整粗细，画完保持按住约 350 ms 可将近似圈、线和箭头矫正。图注清空失焦后收起，悬停图底或选中图片再点「＋ 图注」。

## 本地 AI 接口

[示例稿](artifacts/v3.1/ai_generated.noteslide)使用模拟数据，附 [正文](artifacts/v3.1/ai_generated.pdf)、[讲义](artifacts/v3.1/ai_handout.pdf) 和 [逐页 PNG](artifacts/v3.1/ai_generated_pngs/)。内容由调用者提供，排版和诊断由本地 Chromium 完成，无需账号或 API 密钥。

下列源码调用方式使用 Node.js 22，在项目根目录运行。先执行 node package.mjs 或将 NOTESLIDE_EXE 指向安装后的 NoteSlide.exe。直接调用时使用 NoteSlide.exe --cli 加相同子命令。外层便携包用于交互启动，脚本需使用安装后或拆分目录内的主程序。

~~~powershell
node bin/noteslide-cli.mjs schema
node bin/noteslide-cli.mjs build ai/examples/demo_ai_deck.json --template ai/templates/apple-light.nstpl -o output/talk.noteslide --pdf output/talk.pdf --handout output/talk-notes.pdf --png-dir output/review --scale 2
node bin/noteslide-cli.mjs inspect output/talk.noteslide
node bin/noteslide-cli.mjs check output/talk.noteslide
node bin/noteslide-cli.mjs render output/talk.noteslide --slides 2,3 --png-dir output/selected --scale 3
node bin/noteslide-cli.mjs build ai/examples/layers.json -o output/layers.noteslide
node bin/noteslide-cli.mjs render output/layers.noteslide --pptx output/layers.pptx
node bin/noteslide-cli.mjs extract-template output/layers.pptx -o output/layers.nstpl
~~~

- build 可加 --open 启动编辑器。默认导出正文，--include-backup 包含备用页，--slides 从 1 起指定页号。--template 相对当前工作目录，JSON 内图片和模板相对 JSON 文件目录。仅使用已授权的本地路径。导出到新目录可避免覆盖同名文件。
- 读取 stdout 的 JSON，检查 ok、diagnostics 和 outputs。溢出时仍保留工程以便修改，并暂停超界页面所在范围的导出。缩短文字或拆页，复查后再分享。check 和 inspect 使用可携带的工程包，早期相对路径 JSON 请在桌面打开并另存工程。
- MCP 客户端按 [配置示例](ai/mcp/mcp-config.example.json) 修改本地绝对路径，启动 NoteSlide.exe --mcp。也可使用 node ai/mcp/server.mjs。两种入口提供相同的 28 个工具，包括 noteslide_export_pptx 和 noteslide_extract_template。编辑类工具默认写回文稿，保留原稿时请指定新的 output。并发修改请携带 expectedRevision。见 [AI 技能](ai/skill/SKILL.md)、[输入规范](ai/schema/ai-deck.schema.json) 和 [可运行示例](ai/examples/demo_ai_deck.json)。

**兼容性提醒**　v1–v3 工程打开时迁移至 v4。Ctrl+S 会以 v4 写回，需要保留旧稿时请先 Ctrl+Shift+S。PPTX 支持双向转换和独立提取外观。提取模板不会导入原文件的整页正文。

## 工作区与排版

- 顶端左侧为文件菜单，左栏顶行负责保存、撤销与重做，右栏顶行负责导出。顶端标签栏右侧可搜索、放映或切换大画布。画布上方常驻插入组，其余工具随选区切换。大画布按钮收起两侧栏，两侧图钉独立固定或自动隐藏。鼠标移至最左或最右 12 px 打开抽屉，适应窗口时画布同步缩小并居中。回画布约 280 ms 后收回。非输入状态按 `\` 切换专注模式，按 `?` 显示快捷键。
- 适配状态在画布上滚轮翻页，非输入状态也可按 PageUp / PageDown。放大后滚轮上下平移。Ctrl+滚轮或底部百分比控件在 50%–250% 间缩放，放大后按住空格拖动平移，Ctrl+0 回正。
- 右侧「全稿字体」选择中英搭配。格式栏「字体」可更改选区或当前段落，支持恢复默认。
- 新模板自动测量文字与公式高度，纯文字块均分余量，图文混排优先留给图片或表格。同组按各槽位最大需求分配。手动拖药丸锁定比例，Alt 只改一张，双击恢复自动。旧稿打开时保留原几何。
- 自动字号按 0.5 pt 逐级寻找合适大小，正文下限 11 pt。同步组按同一位置最小的可用字号排版。删除文字或放大空间后会回弹。直接指定字号会锁定，用字号旁的 ↺ 恢复自动。
- 右下角可切换总览、翻页、缩放和展开备注。蓝点表示此页有备注，Ctrl+Shift+N 切换编辑区。
- 「文件 → 将当前外观设为新建默认」保存全稿配色、字体、Logo、页脚与进度条。Ctrl+T 试用，新建文稿不复制原稿内容。「恢复出厂默认」只影响之后新建的文稿。
- 行首 `- `、`* `、`1. ` 转列表，输入 `**重点**` 加粗，`$\chi^2$` 后加空格插入公式。Ctrl+Z 恢复原字符，底部提示撤销或重做动作。
- 拖入 .noteslide 新开标签，拖图片到左栏新建单图页。右键便签可改色、管理同步、复制 2× PNG。右键图片可导出未裁切原图。浏览器剪贴板可能需要许可。

## 管理多份文稿

- Ctrl+T 新建空白标签，Ctrl+O 打开工程，Ctrl+Tab 和 Ctrl+Shift+Tab 顺序切换，Ctrl+W 或中键关闭。蓝点表示尚未保存。左右拖动可排序。
- 桌面版有至少两个标签时，下拉超过 36 px 并松手可拆出窗口，也可右键移至新窗口。拖到另一窗口标签栏松手可并回，右键可合并所有窗口。再次打开同一文件会聚焦已打开的标签。窗口空白标题区可拖动窗口。
- 左栏「导入页」可多选外部工程的页面，选择沿用源彩线或适配本稿主题。也可在缩略图上按 Ctrl+C，切换标签或桌面窗口后选中目标缩略图按 Ctrl+V。复制页使用目标工程的全稿页脚与 Logo，图像按内容去重。桌面端的整页剪贴板在本机用户数据目录中暂存，30 分钟内有效。网页版可在同一工作区的工程标签间复制。
- 最近 100 步操作可按 Ctrl+Z 撤销，Ctrl+Y 或 Ctrl+Shift+Z 重做。各标签的历史独立。桌面拆分保留历史，关闭再从工程文件打开会重建历史。

## 编辑一页

1. 新建页有 13 套版式。可从「空白满铺页」开始，点击页眉改标题，用「＋ 便签」选 11 种预设之一。封面、章节与致谢页使用固定字段。右侧可切换版式，未放入的内容可在空间充足时用「恢复暂存元素」找回。
2. 从便签顶边、彩线或留白拖动。对准另一张卡的边缘切分，对准中央互换，移到整页内容区的最外侧可形成跨行或跨列的通栏。拖动缝隙中的小药丸调比例，双击复位，Esc 取消。放不下最小尺寸的排列会被拒绝。
3. 单击文字即可输入。用格式栏改字号、段落、列表、行距或上下标。点 A 可给选区或当前段落改色，包括跟随便签彩线和自定义 HEX。右栏可单独隐藏一张卡、一页或全稿的彩线，恢复时保留原配色。隐藏结论条竖线后，在原位置悬停仍能拖动灰色分隔条。整套主题会清除独立彩线覆盖。
4. 在卡片快捷条上追加文本、图片和表格，拖动块左上角的点阵手柄重排。单击空图槽、拖入文件或 Ctrl+V 贴图，支持 PNG、JPEG、WebP、SVG。选中图片时粘贴会替换它，在便签内编辑文字时粘贴纯图片会替换本卡图片或补入图片块。可用 `src/assets/wave.svg` 试 5∶1 异形图。缩放范围 70%–160%，放大后在图框内直接拖动或按 Alt 拖动对焦，双击缩放滑块圆点复位。空格加拖动专用于画布平移。
5. 选中图片后点「标注」添加箭头或标签，点「去白边」自动裁掉透明或近白边缘，保留约 4 像素安全边距。双击图像或点「裁切」，拖动四角或四边，Enter 确认，Esc 取消。「重置裁切」恢复全图。工程包含原始文件，裁切不能用于工程脱敏。
6. 在文字内按 Alt+=、Ctrl+M 或点 ƒx，在行内和行间模式间切换。单击公式再次编辑。输入 `r_i/\sigma_i`、`x^(n+1)`、`\sg`、`\fr` 后按空格可展开，Ctrl+Z 撤回展开，Ctrl+Enter 确认。保留 `\in`、`\inf` 本义请用 `\in{}`、`\inf{}`。Ω 支持搜索和最近 10 项。
7. 右侧展开「全稿 Logo」，上传 PNG、SVG 或 WebP。拖动定位，四角等比缩放，按页类或本页控制显示。示例里的 `src/assets/tracks.svg` 是演示图标。
8. 点击画布页脚改全稿文字。右侧可同步封面会议日期、设置左中右位置、页码和单页隐藏。右对齐自动为页码留空。下方可添加演讲者备注。预览和正文 PDF 不显示备注。

| 当前焦点 | Delete 或 Backspace |
| --- | --- |
| 左侧缩略图 | 删选中页，至少留一页 |
| 便签顶边或空白处 | 删整张卡，同页其余卡自动回填 |
| 图片或文本块的点阵手柄 | 只删块，卡内其余内容回填 |
| 正在输入文字或公式 | 编辑文字或公式。Esc 退出卡内文字编辑并选中整张卡 |
| 暗色裁切 | 不删除图片，Enter 完成或 Esc 取消 |

## 快速编辑与整理

- 右侧点击六个色点可切换主题槽位。上下拖动「彩线配色」滚轮实时预览，松手吸附，Ctrl+Z 一步还原。也可悬停滚动或点击上下相邻方案。应用整套会清除单独覆写色。
- 新建页或切换版式会自动同步结构相同的便签。按住 Alt 拖动卡内小药丸可临时单独调节。已有工程保留原分组。
- 选中文字或整张便签，单击格式刷后点目标，双击锁定连续刷，Esc 退出。也可用 Ctrl+Shift+C 和 Ctrl+Shift+V 复制和粘贴样式。
- Ctrl+F 查找，Ctrl+H 替换。Enter 和 Shift+Enter 跳转，支持区分大小写和搜索备注。公式节点受保护，全部替换可一步撤销。
- Ctrl+G 打开看片台，滑块调整每行 3–6 张。用 Ctrl 点选、Shift 连选或从空白处框选，跨行拖排、复制、删除或切换备用页。双击页面返回编辑。
- 右键左栏缩略图、右侧开关或 Ctrl+K 均可设置备用页。正文编号跳过备用页，备用页用 B1、B2 标识。含备用页时进度按正文页数计算，封面与致谢页可以隐藏进度条。

## 多选、表格与标注

- Ctrl 或 Cmd 单击卡片多选。可批量改彩线、删除或设为同步。只有卡片类型、标题结构、分栏层次及内容块类型和角色一致时才可同步。初始比例取首张选中卡，增删块后该卡退出组。点击链环取消同步，Ctrl+Z 可还原。
- 先按 Esc 退出文字编辑并取消图片选择，在内容页按 Ctrl+V。单张或多张图片、HTML 表格、CSV、TSV、Markdown 表格、独立 LaTeX 公式、列表与普通文本会自动建卡。整批只占一步撤销。网页版可读取的图像和文件格式由浏览器决定。
- 在便签上点「＋ 表格」，也可直接选「数据表格卡」。从 Excel 复制多行，或粘贴 TSV、CSV、Markdown 管道表。点到表内会从当前格填入。Tab、Shift+Tab 和方向键移动，Alt+= 插行内公式。悬停表格操作行列，拖列间药丸调列宽。单次粘贴区域上限 10,000 格，实际显示仍受版面空间限制。
- 标注模式下拖出框、箭头或单击放置短标签。可选颜色、线宽、底色，拖端点微调。选中标注后按 Delete 只删标注，完成后保存。替换原图会清除旧标注及裁切，可撤销。

## 放映与快捷操作

- Ctrl+K 或顶栏搜索，输入标题、页码、中文、英文或拼音首字母。例如「zjgd」新建章节页、「table」插入表格卡。用 ↑ ↓、Enter、Esc 选择、执行、关闭。先在文字中放置光标，再搜索 sigma 等符号。
- F5 从首张正文放映，Shift+F5 从当前页开始。滚轮、方向键、空格或 PageUp/PageDown 翻页，Home/End 跳首尾，页码加 Enter 直跳。正常翻页跳过备用页，末页停驻。用左下角控制条或演讲者视图进入备用页。
- 右键在普通指针和激光笔之间切换。两种模式下，左键按住至少 200 ms 且移动达到 10 px 就开始画临时红笔，松手即停，原地长按不会翻页。L 切换聚光灯，P 可手动切换红笔，E 清除本页笔迹，B/W 黑白屏。笔迹按页临时保留，退出即清除。
- 普通指针单击、激光笔双击可放大实验图。大图下滚轮可在 100%–300% 间缩放，画笔按下期间不翻页。再点或 Esc 缩回，继续按 Esc 退出放映。
- 点放映旁的下拉箭头，选排练视图查看当前页、下一页、备注、时钟与正倒计时。Windows 扩展显示器接通后可选双屏放映并互换主副屏。网页版在单屏排练，浏览器拒绝全屏时会在窗口内放映。
- 右栏顶行的 2× 和 3× 直接导出当前页 PNG。也可右键缩略图导出指定页。右键便签可单独复制高清卡片。「文件 → 导出 → 导出全部页为 PNG」可选择倍率和是否包含备用页，桌面版输出到文件夹并避开同名文件，网页版下载 ZIP。

## 存盘与 PDF

Ctrl+S 在桌面端原子保存。桌面端默认在编辑停止 2.5 秒后自动保存有路径的 .noteslide，可在设置的「通用与外观」中关闭。未命名稿不会自动覆盖磁盘。按工程路径在 backups 下保留最近五版，打开后首次覆盖、手动保存或距上次备份满 10 分钟时记点。「文件 → 恢复此前保存的版本」在新标签页打开副本，可对照后另存。备份包含原图，分享或迁移电脑时请留意本地副本。「设置 → 数据与备份」可打开备份目录或清理 Chromium 临时缓存。清理缓存保留项目、备份和设置。

异常恢复副本放在 Electron 用户数据目录的 `recovery`，通常是 `%APPDATA%\NoteSlide\recovery`。正常启动可选择恢复，再另存。正常保存或关闭时释放快照。启动时异步清理超过七天且进程已退出的快照与符合专用命名的过期临时文件。带文件参数启动时优先打开该文件。网页版通过下载保存工程，IndexedDB 尝试自动恢复多标签工作区。清除浏览器数据、移动 HTML 或隐私模式可能导致暂存失效，请保留正式工程副本。

点击「放映」检查分页。若提示文字超界，请先拖条分配空间或精简内容。Ctrl+P 或「导出 PDF」默认输出正文。有备用页时点亮「+备用」可导出全部，关闭后只导出正文。桌面端只需选位置。网页版选择另存为 PDF、缩放 100%、无边距，关闭页眉页脚并启用背景图形。

「文件 → 导出 → 导出讲义 PDF（含备注）…」按文稿顺序包含备用页，A4 竖排，每张纸最多两页幻灯片，长备注可续页。分享前请检查备注内容。若需要从讲义中精确复制中文，建议使用桌面版，浏览器系统字体可能将个别汉字映射为外形相同的部首字符。

## 离线重建

使用 Windows x64 与 Node.js 22。应用、PE 资源编辑和 NSIS 安装器的离线依赖已在项目中。执行类型检查需本地 TypeScript、Electron 声明与 Node 类型，首次准备开发环境可用 `npm ci --ignore-scripts`。

```powershell
node build.mjs
node package.mjs
node tools/pe-check.mjs
node installer.mjs
node tools/pe-check.mjs --all
.\start.cmd
```

- `build.mjs` 生成单文件离线网页，内嵌脚本、样式、示例与 KaTeX 字体。只需网页时运行第一条命令。
- `package.mjs` 自动执行构建，校验 `resources/runtime/electron.zip` 的 SHA-256 后装配应用。`resources/app/` 内有独立的 `index.html`、`app.css`、`app.js`、`fonts/` 与 `assets/`，请勿单独移动入口文件。关闭桌面应用再用 `node package.mjs --refresh` 可重新展开所有运行库文件。
- 打包直接更新 PE 图标组和版本资源。`tools/pe-check.mjs` 对最终 EXE 提取图标并核对像素。离线工具来源、许可与 `node installer.mjs --test` 的隔离安装范围见 [分发说明](resources/packaging/README.md)。
- 发行包不再内置历史实验图。导入旧文件请优先使用包含原图的 .noteslide 包。只有相对路径的早期 JSON 如缺图，需重新置入。
### 5.0 历史验证流程

- 测试使用可解析 Playwright 的 Node、Chrome、Edge 和装有 pypdf、pypdfium2、Pillow 的 Python。在项目根目录运行。脚本会更新 artifacts/v5.0 和 output 下的同名测试结果。测试使用桌面窗口，请串行运行。便携版测试使用独立配置与空目录，自动化仅操作该测试进程的保存框。本轮只检查向导并取消。请在独立测试配置中运行，设置临时 USERPROFILE、APPDATA、LOCALAPPDATA、TEMP 和 TMP，避免读到日常桌面会话。便携脚本自行隔离配置与数据目录。

~~~powershell
node tools/controls.mjs
npx tsc --noEmit
node --require ./tools/synthetic-only.cjs --test tests/*.test.cjs
node package.mjs
node tools/player-name50.cjs
node tests/ai-benchmark/run.cjs
node tools/panel50.cjs chrome
node tools/panel50.cjs msedge
node tools/perf50.cjs
node installer.mjs
node tools/pe-check.mjs --all
node --require ./tools/synthetic-only.cjs tools/portable.cjs
python tools/verify-wizard.py
node tools/release50.mjs
node tools/pages.mjs output/v5.0/_site
node tools/pages50.cjs
~~~

另见 [5.0 自检报告](docs/archive/v5.0_交付与自检报告.md)、[4.0 验收报告](docs/archive/v4.0_交付与自检报告.md)、[3.6 更新摘要](docs/archive/v3.6_更新摘要.md)、[3.5 更新摘要](docs/archive/v3.5_更新摘要.md)、[3.4 更新摘要](docs/archive/v3.4_更新摘要.md)、[3.3 更新摘要](docs/archive/v3.3_更新摘要.md) 和 [3.2 历史报告](docs/archive/v3.2_交付与自检报告.md)。

- PDF 图导入内置 PDF.js 4.10.38，使用同包 Worker，按需初始化。见 [Apache 2.0 许可](src/vendor/pdfjs-LICENSE.txt)。
- PowerPoint 导出内置 PptxGenJS 4.0.1 和 JSZip 3.10.1，采用 MIT 许可。见 [许可文本](src/vendor/pptxgen-LICENSE.txt)。

## 依赖与许可

- Electron 45.8.2 Windows x64，随便携目录提供 `LICENSE` 与 `LICENSES.chromium.html`。
- 桌面版使用 Noto Sans SC 400/700（@fontsource/noto-sans-sc 5.3.2），并为普通希腊字母补充 Noto Sans 400/700（@fontsource/noto-sans 5.3.1）。M2a 补充 Noto Sans Math（@fontsource/noto-sans-math 5.3.1）和 Noto Sans 上标负号子集。WOFF2 按 SIL OFL 1.1 分发，见 `resources/fonts/OFL.txt`、`resources/fonts/Greek-OFL.txt`、`resources/fonts/Math-OFL.txt` 与便携目录的三份 OFL。网页使用本机中文无衬线字体。
- 桌面新增 @fontsource/noto-serif-sc 5.3.2、noto-serif 5.3.1、inter 5.3.2、jetbrains-mono 5.3.1，均附 400/700 WOFF2 和 SIL OFL 许可。见 `resources/fonts/` 和便携目录的 `NotoSerifSC-OFL.txt`、`NotoSerif-OFL.txt`、`Inter-OFL.txt`、`JetBrainsMono-OFL.txt`。楷体、仿宋、圆体、Calibri、Georgia 优先使用本机字体，缺失时按字体栈回退。网页使用本机中英文字体。
- KaTeX 0.19.1 和 fflate 0.8.4 使用 MIT 许可，详见 `src/vendor/LICENSE` 与 `src/vendor/fflate-LICENSE.txt`。两端均随附 20 个 KaTeX 字体，无 CDN 依赖。
