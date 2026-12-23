# Codex（Astra6.3）开发任务指令包：NoteSlide v5.1（AI 制稿基础设施升级）

## 1. 任务目标与迭代纪律
请在 `D:\CodexProjects\NoteSlide` 当前 `v5.0.0` 基线上完成 **v5.1.0** 开发。
- 本轮聚焦 4 项高杠杆 AI 制稿基础设施：模块化规范与正反范例库、最终渲染字号测量与 `preview-fit` 试排、素材雷达 `scan-assets`、以及分级审美/学术 Linter（`check --profile`）。
- **小版本快迭代纪律**：继续跳过独立审核线程、2,000 次切页压测与逐页像素 MAE 审计；确保 `tsc --noEmit` 0 报错、`node:test` 全绿、三端构建与核心 CLI/MCP 冒烟通过，交付简明 `docs/v5.1_更新摘要.md` 即可直接回传。

## 2. 输入文档
1. `docs/NoteSlide_项目任务书_v5.1.md`
2. `docs/NoteSlide_v5.1_技术规格书.md`

## 3. v5.1 必做开发清单
1. **模块化规范体系 + 正反案例库**：
   - 保持 `ai/skill/SKILL.md` 精简，新建 `ai/guidelines/`（`academic-writing.md`、`visual-design.md`、`svg-design.md`、`scientific-figures.md`、`review.md` 含盲读 4 问）；
   - 新建 `ai/examples/golden/`（6 组高质量合成科研页）与 `ai/examples/anti-patterns/`（4 组常见 AI 坏案例 + `explanation.md`）；
   - 新建 `ai/profiles/`（`academic.json`、`conference.json`、`defense.json`），确保全部随安装版与便携版正确打包。
2. **最终渲染测量 + `preview-fit` 内存试排**：
   - 实现 `src/core/svg-metrics.js`：结合 `viewBox`、`autoTrim` 有效区域与目标卡槽渲染尺寸，精确计算 SVG 内部所有 `<text>` 的真实最终显示字号 `minEffectiveFontSizePt` 与 `scaleFactor`；
   - 新增 `noteslide slot-budget` / `noteslide preview-fit`（同步 MCP `noteslide_get_slot_budget` 与 `noteslide_preview_fit`），支持 AI 落笔前查可用空间并内存试排文字/表格/SVG。
3. **素材雷达（`noteslide scan-assets`）**：
   - 实现 `src/core/asset-scanner.js`、CLI `noteslide scan-assets <dir>` 与 MCP `noteslide_scan_assets`：扫描目录内 PDF/PNG/SVG/JPG 的尺寸、宽高比、分组配对线索，并支持生成带文件名与比例徽标的缩略拼图 PNG。
4. **分级审美与学术 Linter（`noteslide check --profile`）**：
   - 升级 `noteslide check` 支持 `--profile academic|conference|defense|minimal|<custom.json>` 与 `error / warning / info` 三级诊断；
   - 接入 SVG 真实渲染字号告警、连续页单调提示、学术格式检查（含标准算法名/公式/单位/子图编号白名单）与反作弊护栏提示。

## 4. 轻量交付物
1. `release/NoteSlide-Portable-5.1.0-x64.exe`、`release/NoteSlide-Setup-5.1.0-x64.exe`、`dist/index.html`；
2. 1 份 `scan-assets` 实测拼图样本与 `check --profile academic` 实测 JSON（放于 `artifacts/v5.1/`）；
3. 简明 `docs/v5.1_更新摘要.md`（变更清单、`tsc` 与 `node:test` 结果、核心冒烟记录与产物路径）。
