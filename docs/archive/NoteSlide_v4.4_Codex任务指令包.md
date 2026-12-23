# Codex（Astra6.3）开发任务指令包：NoteSlide v4.4（科研数据联动、单文件只读放映包与独立脱敏验证）

## 1. 任务目标与迭代纪律
请在 `D:\CodexProjects\NoteSlide` 当前 `v4.3.0` 基线上完成 **v4.4.0** 开发。
- **小版本快迭代纪律**：跳过独立审核线程、2,000 次切页压测与像素 MAE 审计；保证 `tsc --noEmit` 0 报错、`node:test` 全绿、三端构建与核心冒烟通过，交付简明 `docs/v4.4_更新摘要.md` 后顺接启动大版本 `v5.0`。

## 2. 输入文档
1. `docs/NoteSlide_项目任务书_v4.4.md`
2. `docs/NoteSlide_v4.4_技术规格书.md`

## 3. v4.4 必做开发清单
1. **外部数据联动 + 正文动态数值 + 数据冻结快照**：实现 `src/core/data-binding.js`，支持表格绑定本地 CSV/TSV/JSON/XLSX 与正文 `{{key}}` 动态变量；与本地实验图统一汇总变更差异面板一键刷新（保留格式，变动时提示复核结论）；支持冻结汇报数据快照。
2. **科研图批量分组助手 + 有效 DPI 体检 + 坐标轴标定**：拖入 `≥ 4` 张图按命名自动建议对照/网格排页；图片面板显示有效 DPI 与矢量/位图标识；可选标定 X/Y 轴刻度在放映态悬停显示估算坐标。
3. **单文件离线只读 HTML 放映包**：导出轻量无编辑器 `xxx_present.html`（默认脱敏不含备注与备用页，完整保留逐卡显现、动态 SVG、激光笔、红笔、放大镜、聚光灯与 `G` 总览），同步支持 CLI `--html-player`。
4. **独立脱敏验证器（`audit-public`）+ 白名单加固**：公开导出改用严格字段白名单并清理 SVG 隐藏图层；实现独立校验器 `src/core/public-auditor.js` 与 CLI `noteslide audit-public <file>`。
5. **PDF 书签大纲 + 批量资产提取**：导出 PDF 写入章节/页标题书签；支持一键批量提取工程内所有图片、公式 `.tex`、表格 `.csv` 与大纲。

## 4. 轻量交付物
1. `release/NoteSlide-Portable-4.4.0-x64.exe`、`release/NoteSlide-Setup-4.4.0-x64.exe`、`dist/index.html`；
2. 简明 `docs/v4.4_更新摘要.md`。
