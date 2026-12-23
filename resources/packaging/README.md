# 离线 Windows 分发工具

在项目根目录执行 `node package.mjs` 打包，`node tools/pe-check.mjs` 解析最终 PE 及原始 Electron 的资源表，并用 Windows PrivateExtractIcons 读取索引 0。通过后执行 `node installer.mjs`，生成单文件 `release/NoteSlide-Portable-4.0.0-x64.exe` 与两步向导 `release/NoteSlide-Setup-4.0.0-x64.exe`，并在 `output/v4.0/package/` 保存文件摘要。执行 `node tools/pe-check.mjs --all` 核验应用与两个外层 EXE 的图标、版本资源。构建阶段无需安装任何系统工具。

## 依赖来源

- [resedit 3.1.1](https://registry.npmjs.org/resedit/-/resedit-3.1.1.tgz) 和 [pe-library 2.0.3](https://registry.npmjs.org/pe-library/-/pe-library-2.0.3.tgz) 采用 MIT 许可，许可原文见本目录两个 LICENSE 文件。resedit.mjs 为 esbuild 0.25.12 离线 ESM 包，只导出 NtExecutable、NtExecutableResource、VersionInfo、IconGroupEntry 和 IconFile。
- [NSIS 3.11 官方便携 ZIP](https://downloads.sourceforge.net/project/nsis/NSIS%203/3.11/nsis-3.11.zip) 以原始压缩包形式保存。SHA-256 为 c7d27f780ddb6cffb4730138cd1591e841f4b7edb155856901cdf5f214394fa1。构建器验证摘要再释放工具，原版许可在压缩包内 nsis-3.11/COPYING。本项目选用 LZMA 固实压缩，NSIS 的 LZMA 模块采用 Common Public License 1.0，详见 [NSIS 3.11 源码包](https://downloads.sourceforge.net/project/nsis/NSIS%203/3.11/nsis-3.11-src.tar.bz2)。

## 运行与隔离验证

便携版首次解压到 `%LOCALAPPDATA%\NoteSlide-Portable\4.0.0\<构建摘要>\`，之后直接复用该版本缓存。换构建时使用新子目录，避免覆盖正在运行的版本。启动器等待首次解压完成后再转发命令行，保留带空格的路径。

向导默认勾选把安装目录的 bin 加入用户 PATH。注册时保留既有环境变量和注册表值类型，卸载仅撤回程序添加的路径。新开终端可使用 noteslide 命令。

正式安装程序按当前用户安装，可选择可写的空目录、创建桌面快捷方式或注册两种文件关联（.noteslide 与 .nstpl）。第二步展示安装进度，勾选“立即运行 NoteSlide”后关闭向导会启动应用。卸载按随包清单移除程序文件，保留用户文稿和设置。用户自行改选过的 Windows 默认应用优先级高于 ProgID，在这种情况下可通过“打开方式”重新选择。安装前请关闭已打开的程序。安装包未经商业证书签名。

`node installer.mjs --test` 构建另一份同源安装程序，专用文件路径与 HKCU 子键包含随机 UUID。测试在项目测试目录验证安装、全部文件摘要、快捷方式路径与图标、带空格的打开命令、修复安装、分别恢复两种扩展名的原关联以及卸载后样例文稿完整性。脚本结束后移除临时测试安装目录与专用注册表子键，不修改真实快捷方式和系统默认应用。隔离运行验证使用 `output/v4.0/package/isolated.json`、`tested.json` 留档。`node installer.mjs --verify` 一次编译正式版与隔离版，验证后运行 `node tools/pe-check.mjs --all` 、`node tools/portable.cjs` 和 `node tools/delivery.mjs`，逐项比对展开目录、隔离安装和便携缓存的发布载荷并归档向导截图。


## 3.3 复核

安装器对 .noteslide 和 .nstpl 使用不同的 ProgID、图标和原关联记录。卸载时，仅当当前默认值仍属于本应用，才恢复原值。模板蓝色加号与文稿彩条图标由 tools/icon.mjs 分别生成 16 至 256 px 七档资源，随桌面应用放入 resources/app/assets 目录。

隔离测试通过后，可运行 node tools/portable.cjs 复核正式便携包。测试需要本地 Playwright 和 Python，通过独立用户目录调用原生保存对话框，保留测试材料于 output/v4.0/portable-*。它检查首次启动到缓存复用、编辑与导出 PDF、另存为模板，再从模板生成独立文稿，核对源模板摘要。完整隔离安装验证后运行 node tools/delivery.mjs 生成并复核 artifacts/v4.0/SHA256SUMS.txt，清单以仓库根目录为基准。
轻量验收可使用 node installer.mjs、node tools/pe-check.mjs --all、node tools/portable.cjs 和 node tools/delivery.mjs --smoke。该模式核对分发包摘要、图标、源载荷与实际解压内容，不执行安装、卸载或真实注册表写入，交付记录中 installerRoundTrip 为 false。
