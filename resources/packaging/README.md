# 离线 Windows 分发工具

在项目根目录执行 `node package.mjs` 打包，`node tools/pe-check.mjs` 解析最终 PE 及原始 Electron 的资源表，并用 Windows PrivateExtractIcons 读取索引 0。通过后执行 `node installer.mjs`，生成 `release/NoteSlide-Setup-3.0.0-x64.exe` 及 `output/m7/package/release.json` 文件摘要。构建阶段无需安装任何系统工具。

## 依赖来源

- [resedit 3.1.1](https://registry.npmjs.org/resedit/-/resedit-3.1.1.tgz) 和 [pe-library 2.0.3](https://registry.npmjs.org/pe-library/-/pe-library-2.0.3.tgz) 采用 MIT 许可，许可原文见本目录两个 LICENSE 文件。resedit.mjs 为 esbuild 0.25.12 离线 ESM 包，只导出 NtExecutable、NtExecutableResource、VersionInfo、IconGroupEntry 和 IconFile。
- [NSIS 3.11 官方便携 ZIP](https://downloads.sourceforge.net/project/nsis/NSIS%203/3.11/nsis-3.11.zip) 以原始压缩包形式保存。SHA-256 为 c7d27f780ddb6cffb4730138cd1591e841f4b7edb155856901cdf5f214394fa1。构建器验证摘要再释放工具，原版许可在压缩包内 nsis-3.11/COPYING。本项目选用 zlib 压缩。

## 运行与隔离验证

正式安装程序按当前用户写入本地 Programs 目录、桌面、开始菜单及 HKCU 文件类型关联，使用专属文档图标。卸载按随包清单移除程序文件，保留用户文稿和设置。用户自行改选过的 Windows 默认应用优先级高于 ProgID，在这种情况下可通过“打开方式”重新选择。安装前请关闭已打开的程序。安装包未经商业证书签名。

`node installer.mjs --test` 构建另一份同源安装程序，专用文件路径与 HKCU 子键包含随机 UUID。测试在项目测试目录验证安装、全部文件摘要、快捷方式路径与图标、带空格的打开命令、修复安装、恢复旧关联以及卸载后样例文稿完整性。脚本结束后移除临时测试安装目录与专用注册表子键，不修改真实快捷方式和系统默认应用。隔离运行验证使用 `output/m7/package/isolated.json`、`tested.json` 留档。
