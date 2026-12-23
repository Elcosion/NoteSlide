# Codex（Astra6.3）开发任务指令包：NoteSlide v4.0（完整科研演示平台大版本里程碑）

## 1. 任务目标与大版本验收纪律
请在 `D:\CodexProjects\NoteSlide` 当前 `v3.6.0` 基线上完成 **v4.0.0 正式大版本** 开发。
- **【重要：本轮为大版本里程碑，恢复完整验收与独立审核】**：
  - 除高质量落地 6 大旗舰能力与性能优化外，必须补齐完整的自动化回归、性能基准（切页 P95 `< 7 ms`）、脱敏安全验证、PE 图标断言、空白目录单文件便携版实测与详尽的 `docs/v4.0_交付与自检报告.md`，以供独立审核线程终审放行！

## 2. 输入文档
1. `docs/NoteSlide_项目任务书_v4.0.md`
2. `docs/NoteSlide_v4.0_技术规格书.md`

## 3. v4.0 必做开发清单
1. **PPTX 智能导入**：实现纯 JS 离线 `src/core/pptx-importer.js`，支持「智能 Bento 重排」与「原生转换」双模式，接入文件菜单、CLI (`import-pptx`) 与 MCP (`noteslide_import_pptx`)。
2. **全屏放映现场答疑套件**：实现 `Q` 键演讲者搜页（观众屏不动）、`Backspace` 跳页一键返回原页与原逐卡步序、`L` 键聚光灯（滚轮调光圈、双屏同步）及「放映前一键检查」弹窗。
3. **公开分享一键脱敏检查**：实现全面审计与一键生成干净脱敏副本（清备注、去备用页、物理裁剪 `imageCrop` 外隐藏像素、清 `localPath`、剥离 EXIF、清孤儿资产），绝不改动原工程；同步提供 CLI `sanitize`。
4. **编辑器独立深色模式**：设置中心新增 `[ 浅色 | 深色 | 跟随系统 ]`，与幻灯片母版完全解耦，全界面 tokens 精调无低对比度瑕疵。
5. **跨工程个人科研素材库**：本地 `userData/library/` 持久化，支持收藏/搜索/拖入图片、公式、表格、便签与整页。
6. **多图坐标轴绘图区自动对齐**：实现 `src/core/plotbox-detector.js` 自动探测 + 手动微调 `plotBox`，支持多图页一键对齐内绘图区（1 步 Undo，不裁断外围坐标轴）。
7. **大版本性能收口**：按需延迟加载 PPTX 读写重模块，优化大工程自动保存，压稳切页 P95 `< 7 ms`。

## 4. v4.0 大版本完整交付物（供独立审核）
1. 最终三件套：`release/NoteSlide-Portable-4.0.0-x64.exe`（空白目录隔离实测）、`release/NoteSlide-Setup-4.0.0-x64.exe`（可选路径 + `.noteslide`/`.nstpl` 双关联 + PATH）、`dist/index.html`、`artifacts/v4.0/SHA256SUMS.txt`；
2. 实测产物（放于 `artifacts/v4.0/`）：
   - `imported_from_pptx.noteslide` & `imported_from_pptx.pdf`（合成测试 `.pptx` 经智能导入的实测产物）；
   - `sanitized_public.noteslide` & `sanitize_audit.json`（脱敏前后对比，铁证确认备注/备用页/本地路径/EXIF/裁外像素均已清零）；
   - `plotbox_aligned_showcase.pdf`（多图绘图区对齐效果）；
   - `exe_icon_extracted.png`（PE 蓝底图标断言）；
   - 关键截图（编辑器深色模式配浅色幻灯片、放映 `Q` 答疑搜页与聚光灯、个人素材库、公开分享脱敏弹窗）。
3. 完整自检报告 `docs/v4.0_交付与自检报告.md`（含 `tsc --noEmit` 0 错、`node:test` 全绿、Electron/Chrome/Edge 0 外链 0 报错、2,000 次切页 P95 `< 7 ms`、空白目录隔离实测与已知边界）。
