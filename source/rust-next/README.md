# 德芙 Dove Rust 开发入口

项目工作目录为 `德芙Dove-3.3-开发中-请勿安装/next/rust-next`。双平台试用包使用扩展标识 `com.local.dove.rust`，内部兼容号为 3.4.0。认具体构建请使用八位内容号，并同时校验 SHA-256。源代码包的上层 `proof/` 保存完整清单和对应两份安装包的身份。发布条件请查当轮实测记录。

## 从哪里开始

- 界面入口在 `Dove/index.html` 和 `Dove/camera.html`。三方运行时不在这里。安装用独立 ZIP，不能把开发目录直接拷进用户的 CEP 目录。
- `Dove/js/rust-client.cjs` 管理面板内的新请求、工作进程及身份。入口 `rust-worker.cjs`、`rust-dispatch.js` 和 `rust-kernel.cjs` 连接 `wasm/engine.wasm`。宿主的项目、合成、实际取帧、生成、关键帧、撤销和资源均由 AE 线程操作，入口在 `Dove/jsx/bootstrap.jsx`、`host.jsx`、`rust-host.jsx`。
- `core/` 负责镜头、时间、参数、配方、图像和压力计算。`crates/shot-clock/`、`crates/preview-size/` 及 `heritage-core/` 以本地依赖编入。历史故障与光效、运动布局、关键帧与排序等见 `heritage-core/src`。时钟表达式由 `core` 中的 `emit-clock` 导出，修改 Rust 生成器后一起重建。
- `audio-core/` 和 `audio-core/hints/` 分别生成 `audio.wasm`、`audio-hints.wasm`。`Dove/js/audio-worker.js` 安排分析。`vision-core/` 生成 `vision.wasm`，主体、运动、景深、轮心与缓存见相应模块。视觉推理由当前平台的模型与运行时完成，资源复用和异步任务仍有 JavaScript 协调。
- AE 图层配方在 `Dove/jsx/live.jsx`、`adapter33.jsx`、`stack.jsx`、`finish51.jsx`、`camera.jsx` 等。旧版内容的源码模板在 `inventory/`，使用 `node inventory/generate-heritage.cjs --check` 检查生成结果。需要更新时在工作副本运行同命令去掉 `--check`。保留旧工程已有的表达式版本，避免自动刷新。
- `native-preview/` 是独立的 AEGP 取帧实验，未随面板加载。它有自己的依赖、验证记录和风险。禁止把实验成绩并入交付版性能。
- `qa/` 区分离线复核与带宿主写操作的实验驱动。后者绑定了这台测试机、本次专用目录、校验过的工程和内容号。不要向用户项目直接运行其中的脚本。

## 离线重建和回归

本轮编译器为 rustc 1.100.1 和 Cargo 1.100.1，宿主 x86_64-pc-windows-gnu，WebAssembly 目标 wasm32-unknown-unknown。使用 Node 26.13.0 与 Python 3.12。先按 Cargo.lock 准备依赖。离线重建只使用本机已有缓存，新机器需要预先安装相同工具链、目标和依赖。请在已解压的 `rust-next` 目录执行。两条命令的输出目录都须为新目录，位于源码之外，Windows GNU 下用纯英文短路径。

```powershell
python -B qa/check-rust.py --out D:\DoveVerify\tests-01
python -B qa/rebuild.py --out D:\DoveVerify\rebuild-01
```

`check-rust.py` 执行六个包的格式、单元测试、Clippy 和三个 Wasm 目标检查，并独立运行音乐辅助测试。读 `results.json`。重建过程对照三个 Cargo Wasm、一个独立 rustc Wasm 和 AE 时钟脚本，读 `result.json` 的逐项 SHA-256 与 `same`。主动修改代码时可用 `--stage` 导出候选到 `rebuilt/`，逐项审核与工作副本的差异后再更新，不改冻结快照。

```powershell
node --expose-internals qa/es3.cjs
$cases = Get-ChildItem -LiteralPath tests -File -Filter '*.test.cjs' | ForEach-Object FullName
node --max-old-space-size=768 --expose-internals --test --test-concurrency=3 @cases
```

全量历史测试、录制样本、许可与安装器测试另需原工作区的只读基线、宿主档案、测试素材及第三方运行库。源码包只包含本轮开发树和清单，无用户工程、音乐、密钥或旧版的运行目录。离开本机应先执行不依赖外部档案的重建，随后按实际缺少的夹具补齐。不要因找不到样本而以空数据或跳过检查判定通过。

## 验证资源和交付

1. 保留本轮最初采集的源码、实际帧、`create/apply/frame` 每步回执和原片。每份有写入意图但没有结果的操作须先只读检查宿主。不得凭超时再点一次。
2. 新建图集在未挂图的拍摄版本执行。每张取 12 帧，核对全部 UID、帧窗、真实变化和透明度。只把同一内容号、同一图层配方且经过审片的图集与生成的目录脚本接入两个入口。变更产品或重拍需新批次。既有图集可直接复核，不能跨产品版本套用。
3. 在开发副本运行 `node qa/seal.cjs` 重新生成入口校验表。源包内完整文件摘要在 `../proof/source-sha256.json`，面板文件在 `../proof/frozen.json`，两个 ZIP 的名称与哈希在 `../proof/inventory.json`。冻结副本以只读方式使用。
4. [安装器](delivery/README.md) 与 [许可核验](delivery/LICENSING.md) 说明每个平台所需的本地外部输入。双包构建后分别复核内容表和安装器，用 `delivery/source-archive.py` 封装源码。第三方原始许可、组件来源及仍缺的授权单列，未经补齐只用于本地试验。
5. 正式验收要从最终 ZIP 在每台目标机独立安装和加载，使用可回退的测试工程核对画面、交互、移除与重开，归档实际版本和故障。主记录在工作区 `3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust/` 的实测日志、验收矩阵和交付报告。

## dc35a8da 复核入口

本轮面板共 228 个文件。83c4ab2a 的 b4 批次贡献 124 张 12 帧 AE 样片，集成标签 final1。主脚本、四个 WASM 与样片拍摄时字节相同。独立源码压缩包中不含两套第三方 bin、开发者机器的 Adobe 软件、测试 AEP 或个人素材。重新封包时需要主记录中的许可核验程序及对应运行时基线，具体见 delivery/README.md。需要在其他机器上开发核心时可先按上面的 Rust 重建步骤复现。

- 重建与测试报告包含编译进程序的 heritage-core/registry.json。改动这份数据后，先运行 python -B qa/test-rebuild.py 和 node inventory/generate-heritage.cjs --check --registry-only。分块边界的慢测见 heritage-core/tests/geometry.rs。
- 现场试验使用 delivery/field-kit 的 r2 工具，校验方式在对应目录的 README。不要把旧工具直接拷进面板。
- qa/gallery-walk.cjs 只用于本项目的专用验证机。它核对 CEF 实际画布，滚动和悬停为合成事件，记录后台只读选择请求的连续序号。对于后台自发同步、手工点击以及导出渲染，必须分别取证。
