# NoteSlide 5.0 AI 协作评测

在 Windows 仓库根目录使用 Node.js 22、Playwright、Chrome、Edge 和同版网页及桌面构建。默认桌面程序为 `release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe`。可以用环境变量 `NOTESLIDE_EXE` 指定另一个已解包的同版程序。使用同一份构建按顺序运行两条命令，首条成功后再启动第二条。

```powershell
node tools/player-name50.cjs
node tests/ai-benchmark/run.cjs
```

- `fixture.cjs` 生成十页合成波形稿，专门设置不同的坐标轴边距、私有备注和备用页。脚本还动态构造百页稿、锁定卡片、人工样式、溢出文本和脱敏测试文稿。
- 案例 1–7 核验分层读取、实际排版测量、分析叠层与区域裁图。案例 8–14 核验编辑最小差异、换图、绘图区基线、语义定位、批处理与预演。案例 15–22 核验锁定、数值保护、冲突、回滚、溢出修复与百页读取。
- 案例 23–29 实际导出 PDF、PPTX 与放映包，回读 PPTX 并局部修改。对公开 ZIP 逐条解包检查，对放映包扫描哨兵文本，两种格式分别调用独立校验器。另测备用封面镜像到全稿页脚、私有 AI 指令和篡改后的元数据。案例 29 同时确认 CLI 保留显式文件名，读取 `artifacts/v5.0/player_names.json` 核对网页和桌面程序 SHA-256，以及 Chrome、Edge、Electron 各自在已保存和未保存状态下移除备用封面、隐藏首页标题后生成的文件名和正文，共 12 组。
- 案例 30 由 `live.cjs` 启动隔离的 Electron 和本机 MCP，验证未保存内容、选区、分项接受与拒绝、撤销和会话生命周期。所有案例只用本机程序与合成输入，无模型调用。
- 每次运行使用独立的 `output/v5.0/bench/run-*` 目录。保留输入、命令参数、原始回包、PDF、PPTX 和分项结果。单次评测无自动重试，任一失败均以非零状态退出。历史运行的分母、失败编号与完成数在 `previousRuns` 中单列。可选 `--probe` 仅执行前 29 项集成探测，单独记录为 `probe-*`。
- 完整通过后，`artifacts/v5.0/` 更新 `ai_benchmark_report.json`、`debug_overlay_sample.png`、`sanitized_public.noteslide`、`standalone_player.html` 和 `public_audit_report.json`。会话截图与 `live_session.json` 由会话用例生成。审核复跑请在隔离副本中进行，避免覆盖原验收件。

## 保护项与分母

`integrity` 逐项累计实际差异数。每个 `integrityCoverage` 条目用 `checked` 给出比较次数，`taskIds` 与 `samples` 列出范围、依据、差异判定。文件字节和内存稿 JSON 比对另记前后 SHA-256。对象按字段深比较。未执行比较时差异数为 `null`。若有失败或中断，请结合各任务状态检查已覆盖的范围。

- `unrelatedChanges` 在案例 8、9、11、12、16、25 按页比较未涉及的内容。案例 8 仅排除被替换的标题文字，并单独比较资产清单。
- `lockedChanges` 在案例 15 比较修改锁定便签前后的源文件字节。
- `manualChanges` 在案例 16 比较手调表格，在案例 16、30 比较统一字色和粗体是否保留、混合样式无法映射时是否整稿不变。另测显式 `respectManualOverrides:false` 允许重写，不把授权修改计为违规。
- `unauthorizedDataChanges` 覆盖案例 17 的单元格单位改写，以及案例 17、30 在默认与显式锁定两种设置下的 `5 mM → 5 µM`、`4 kWh → 4 MWh` 和未知单位改写。两条路径都先改备注，再检查第二项触发 `DATA_INTEGRITY_VIOLATION` 并回滚。CLI 逐字节比较原文件，实时 MCP 比较完整内存稿，另查版本号和提案状态。
