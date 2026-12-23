# NoteSlide v3.4 技术规格书（顶栏与设置中心重构、AI 零配置引擎与高标杆精修）

适用版本：v3.4.0　｜　配套版本：任务书 v3.4
代码基线：`D:\CodexProjects\NoteSlide`（v3.3.0 基线）　｜　日期：2026 年 12 月 23 日

---

## 一、顶栏 `文件 ▾` 归位瘦身 & 独立 `设置` 中心

### 1.1 顶栏与左侧栏空间再平衡
- **顶部 38 px 融合标签栏布局升级**：
  - **最左侧**：`[ NoteSlide 蓝底图标 ] [ 文件 ▾ ]` + 轻竖分隔线 + `[ 多标签页列表（弹性宽度 + 横向滚槽） ] [ + ]`；
  - **最右侧**：`[ 🔍 ] [ 放映 ▾ ] [ 大画布 ] [ ⚙ ]` + 16 px 安全距 + `[ — □ × ]`；
  - 所有按钮与标签严格设置 `-webkit-app-region: no-drag`，空白区保持 `drag`。
- **左侧栏顶行更加对称清爽**：
  - 移走 `文件 ▾` 后，左侧 `18 px` 圆角白卡顶行仅保留高频编辑控制：`[ 保存 | ↶ | ↷ | 📌 ]`，与右侧白卡顶行 `[ (+备用) 导出 PDF | 2× 3× | 📌 ]` 视觉严格对称。

### 1.2 `文件 ▾` 菜单彻底瘦身（只做纯粹文件与导入导出）
将原先 20+ 项杂乱长菜单收敛为 4 组清爽结构（高不超过屏幕一半）：
1. **新建与打开**：`新建空白工程 (Ctrl+T)`、`从模板新建 ▸`（含「官方母版：浅色/暗夜/纸感」与「本地 `.nstpl` 模板…」）、`打开工程… (Ctrl+O)`、`最近打开 ▸`；
2. **保存与版本**：`保存 (Ctrl+S)`、`另存为… (Ctrl+Shift+S)`、`另存为模板 (.nstpl)…`、`恢复此前保存的版本…`；
3. **导入与导出**：`导入其他工程页面…`、`从 PPTX 提取模板 (.nstpl)…`、`导出 ▸`（`导出正文 PDF`、`导出讲义 PDF（含备注）`、`导出 PowerPoint (.pptx)`、`导出全部页为 PNG (2×/3×)`）；
4. **帮助**：`快速上手教程`。
- 原先塞在文件菜单里的「自动保存」「将当前外观设为新建默认」「恢复出厂默认外观」「全稿图片一键自动去白边」「关于 NoteSlide」全部移入独立 **「设置」**（其中「全稿图片一键自动去白边」同时保留在 `Ctrl+K` 指令面板与「全稿设置」中）。

### 1.3 Apple 风格独立「设置」中心（`Ctrl+,` 或顶栏 `⚙`）
弹出居中圆角设置窗（`680 × 480 px`，圆角 `18 px`，左窄导航 + 右内容区，毛玻璃/纯白 Apple 系统设置质感）：
1. **通用与外观**：
   - 开关：`本地文件后台自动保存（防抖 2.5 s）`；
   - 默认外观模板：`将当前工程外观设为新建默认` / `恢复出厂默认外观`；
   - 快捷工具：`全稿图片一键自动去白边`。
2. **AI 接入（重度 AI 用户核心入口）**：
   - **全局命令状态**：实时检测 `noteslide` 是否已在用户级 `PATH` 中，显示状态徽标（已就绪 / 未注册），提供 **`一键注册全局命令`** 按钮；
   - **Codex 技能一键安装**：提供醒目按钮 **`安装到 Codex 技能`**——点击后自动将内置最新版 `SKILL.md` 写入 `%USERPROFILE%\.codex\skills\noteslide\SKILL.md`（若目录不存在自动创建），并自动把文档内的调用示例绑定为本机真实可用的 `noteslide` 命令（或当前 `NoteSlide.exe --cli` 绝对路径），安装后显示成功状态与「打开技能目录」按钮；
   - **MCP 一键复制**：提供 **`复制 MCP 配置 JSON`**（默认指向 `NoteSlide.exe --mcp` 零外部 Node 依赖），附「复制给 AI 的示例提示词」按钮，朋友装完直接粘贴给 Codex/Claude 就能跑；
   - **AI 写稿速查**：展示 10 行精简 NoteSlide Markdown 示例。
3. **数据与备份**：
   - 显示本地备份目录路径、当前缓存占用大小，提供 `打开备份与数据目录`、`清理临时缓存` 按钮。
4. **关于 NoteSlide**：
   - 蓝底图标、版本号 `v3.4.0`、开源字体与依赖许可说明。

---

## 二、AI 零配置分发与三大 AI 原生能力升级

### 2.1 免外部 Node.js 的全局 `noteslide` 命令与原生 `--mcp`
- **桌面程序双无头入口**：
  - `NoteSlide.exe --cli <subcommand> [...]`：无需用户本机安装 Node.js，直接复用 Electron 内置 Node/Chromium 引擎静默运行全部 CLI 命令；
  - `NoteSlide.exe --mcp`：直接以标准 stdio 模式启动内置 MCP Server，零外部依赖。
- **安装向导自动配置 `PATH`**：
  - `NoteSlide-Setup-3.4.0-x64.exe` 安装目录内置轻量化 `bin/noteslide.cmd`（透传参数给 `NoteSlide.exe --cli`），安装向导新增默认勾选框 **`将 noteslide 命令添加到 PATH（供 Codex / AI 终端直接调用）`**，写入用户级 `HKCU\Environment\Path` 并广播 `WM_SETTINGCHANGE`；
  - 单文件便携版运行后，亦可通过「设置 → AI 接入 → 一键注册全局命令」完成相同配置。

### 2.2 NoteSlide Markdown 声明式写稿（`src/core/md-deck-parser.js`）
除继续支持 JSON 输入外，`noteslide build` 与 `noteslide_create_deck` 原生支持 **`.md`（NoteSlide Markdown）** 输入，彻底消除 AI 写 JSON 时的引号与 LaTeX 反斜杠转义错误：

- **语法规范（极简、人类可读、AI 零出错）**：
  - 文档顶部可选全局 YAML Frontmatter（`title`, `meetingAndDate`, `template`, `surface`, `theme`, `cjkFont`, `latinFont`, `hideAllAccents`, `transition`）；
  - 使用独立行 `---` 分隔每一页幻灯片；
  - 每页开头可选轻量页级属性块（如 `layout: two-figure-compare`、`title: ...`、`subtitle: ...`、`reveal: true`、`backup: true`、`citation: ...`、`notes: ...`）；
  - 每页内使用 `### 卡片标题`（或 `###` 无标题空卡）分隔便签，可选行内属性如 `{tinted}` `{step=2}` `{align=middle}`；
  - 卡片内直接支持：
    * 图片：`![](path/to/fig.png){trim}` 或内联 ` ```svg ... ``` ` 代码块（支持 AI 动态科研 SVG）；
    * 表格：标准 Markdown 管道表 `| a | b |`（行尾带 `{highlight}` 自动标记重点高亮行）；
    * 公式：原生 `$行内公式$` 与 `$$行间公式$$`（**无需双反斜杠转义**）；
    * 底部结论条：使用 `> 结论标签 | 结论正文` 语法自动生成底部 `banner` 结论条。
- 纯函数解析器 `src/core/md-deck-parser.js` 编译为与 JSON 完全等价的中间结构，接入同一套 `ai-compiler.js`，并配备高覆盖 `node:test` 单元测试。

### 2.3 全稿拼图总览（`--contact-sheet`）
- 在 `noteslide build`、`noteslide render` 及 MCP 工具 `noteslide_render_contact_sheet` 中新增 **`--contact-sheet <out.png>`** 参数（可选 `--cols 4`、`--thumb-width 480`）：
  - 无头 Chromium 渲染完所有页面后，在内存中将全部页面自动拼合为 **1 张高清总览大图**（柔和浅灰底 `#F2F2F5`、每页带轻阴影与左上角清晰大号页码徽标 `01` / `02` / `B1`）；
  - 多模态 AI 只需读取这 **1 张图**，即可一次性审查全稿视觉节奏、图文权重与留白平衡，视觉 Token 消耗降低 80%+。

### 2.4 单页原子打补丁（`noteslide patch`）
- 新增 CLI 子命令 **`noteslide patch <deck.noteslide>`**（同步暴露于 MCP `noteslide_patch_slide`）：
  - 支持按页号精准热更新单页，**100% 保留其他页面的手调小药丸比例、自由层元素、图片裁切与矢量标注**：
    * `--slide <N> --file <slide.md|slide.json>`：用单页 Markdown 或 JSON 替换第 N 页内容；
    * `--slide <N> --card <M> --replace-image <fig.png> [--auto-trim]`：仅替换指定卡片图片；
    * `--slide <N> --set-notes "<text>"`：仅更新演讲者备注；
    * `--append-file <slides.md>`：向文稿末尾追加新页（如 AI 自动生成的答辩备用页）。

### 2.5 `check` 体检报告升级为「AI 可执行修复建议」
升级 `noteslide check` 与 `build` 返回的 `diagnostics[]` 结构，每条告警新增精确量化与动作建议字段：
```json
{
  "slideIndex": 4,
  "cardIndex": 2,
  "severity": "warning",
  "code": "TEXT_OVERFLOW",
  "overflowLines": 2,
  "currentChars": 148,
  "maxCharsEstimate": 105,
  "recommendedAction": "trim_text_or_split_slide",
  "detail": "正文已压至下限 11 pt 仍溢出约 2 行，建议精简至约 105 字以内或拆分为两页"
}
```

---

## 三、Astra6.3 高标杆自主优化授权准则

在高质量完成上述 v3.4 全部规格的基础上，授权 Codex（Astra6.3）以 **Apple Keynote + Linear + Figma** 为综合品质标杆，主动扫描整个代码库与运行态，自主识别并落地高价值优化（包括但不限于）：
1. **视觉与微交互精修**：消除任何细微的对齐偏差、焦点环闪烁、暗夜模式下边缘反差不足、弹窗进出动效生硬、长标签/窄屏挤压等问题；
2. **排版与渲染边界加固**：检查自由层与 Bento 满铺混排、表格合并单元格、空图注折叠、光学居中与自动字号协同的极端边界场景；
3. **性能与工程极致化**：持续压低冷启动、切页与自动保存延迟，确保 `src/core/` 纯净零 DOM 依赖、零死代码、零内存泄漏；
4. **AI 开发者体验（DX）极致化**：打磨 `SKILL.md` 与 CLI 报错信息（任何参数错误或 Markdown 语法小错都给出清晰可自愈的提示），让重度 AI 用户开箱即叹服。
