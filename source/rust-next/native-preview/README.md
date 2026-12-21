# Dove 只读取帧实验

此目录是独立 Cargo 工作区。主产品未依赖它，程序没有 CEP、ExtendScript、网络服务或自动安装入口。桌面端没有加载过本实验的二进制。请先看 [当前验证记录](验证记录.md) 了解已证实的范围。

## 试验目的

在临时 `AEGP_RenderOptionsH` 上选定时间和等比下采样，验证能否取得同一 CTI 的原尺寸帧和代理帧，并检查工程状态与撤销栈。入口只注册一个合成菜单命令 `Dove Preview Test - Active Frame`。没有闲置轮询、输入脚本、路径参数、请求目录或自定输出文件名。对照对象是当前合成在该时刻的完整输出，含现有效果。原尺寸输出也不能代表已绕过效果的原素材。

主线程约束与菜单钩子依据 [AEGP 实现指南](https://ae-plugins.docsforadobe.dev/aegps/implementation/)。主线程旧版同步接口可能占用 AE，实验特意保留这个限制来测量持续时间。每份结果分别记录宿主 checkout、逐行整理写出及完成前复核的耗时。

## 运行约定

1. 在后续已获授权的隔离测试会话中，操作者选择活动合成和 CTI，点击一次菜单。该命令拒绝重复进入和异线程操作。合成时间、帧长、显示起点分别记录为有理数。显示起点不参与采样时间加减。
2. 必须只有一个工程。先记录工程句柄、活动项与合成句柄、项编号、工程位深、尺寸、像素比例、当前时间、帧长、显示起点、工程脏状态和合成视图倍率。每次归还帧后重新查询，检查句柄、数值和渲染时间戳。输出不含句柄、工程名、素材名或 ICC 文件内容。这些只读检查可以发现部分改动，无法证明 AE 撤销栈未受影响。
3. 临时 options 请求最佳质量、无场、无引导图层、ARGB 和目标 matte。所有设定都须回读一致。降采样系数取 2 至 16 中能整除双轴、短边至少 120 的最大整数，两个轴始终等比。能整除时依次读代理直通、同尺寸黑底预乘代理和原尺寸直通。没有合适系数时只读原尺寸并标记需要复核。2160 × 3840 的选择为 135 × 240，实际可用性和精度取决于宿主。
4. 按 [AEGP Suites 参考](https://ae-plugins.docsforadobe.dev/aegps/aegp-suites/) 对 receipt、借用的 world、已渲染矩形及 options 分别处理。只有完整矩形、世界精度与尺寸完全符合才读像素。先归还 receipt，再释放 options 与各套件。借来的世界由 AE 管理。任何宿主错误、资源释放失败、取消或写入失败均不能产生可用结果。
5. 限制为每轴最多 16,384 像素、每张连续像素最多 128 MiB、单次总输出最多 192 MiB 像素、每行可见数据最多 256 KiB，宿主行距最多再加 4 KiB。宿主地址覆盖范围受 192 MiB 限制。按行处理，不另复制整帧。AE 自身缓存、效果器内存与文件系统缓存不在这些数值内。
6. 每次使用系统临时目录下新建的 `DoveFrame-v1-<随机串>` 子目录。macOS 子目录权限为 0700，文件为 0600。Windows 使用本地盘符临时路径、独占文件、创建新文件和防改名目录句柄，继承当前用户临时目录 ACL。目录可见后，在其中新建空 `CANCEL` 即请求取消。60 秒为协作超时，AE 未轮询时无法中断正在执行的调用。输出目录只供本机同用户测试。应用不会遍历或删除历史结果，完成后应按当前会话的精确路径回收。

## 输出和判读

- `original.rgba` 为原尺寸直通。`proxy.rgba` 与 `proxy-black.rgba` 为同一时刻、同比例直通和黑底预乘。逐行从 ARGB 排为 RGBA，小端、行首到行尾连续紧排，不带宿主行尾填充。8 位白点 255，AE 16 位白点 32768。浮点留存原始位模式，包含负值、负零和 HDR，遇到 NaN 或无穷大终止。
- `report.json` 的版本为 `dove-frame/v1`。包含 source、color、frames、matte 以及 `checkout_us`、`stream_us`、`verify_us` 和 `elapsed_ms`。总时间截止到报告生成前，包含帧释放和文件复读。每张图记录 SHA-256、宿主行距、连续行距、位深、白点、实际区域、归一化 RGBA 最小与最大值及透明、半透明、负 RGB 和 HDR 像素数。
- 整数通道的预乘误差限为两级码值，Alpha 误差限为一级。浮点 Alpha 误差限为 2 × 10⁻⁶，RGB 每通道为 2 × 10⁻⁵ × max(1, |直通色 × Alpha|)。任一通道超限计入失配。这里只比较两次同档原生代理，不以二次缩图代替宿主代理。
- 若有部分透明像素，且预乘校验、范围检查均通过，最后写 `READY`。原生代理不可得、缺部分透明像素、预乘偏差或 Alpha 越界则写 `REVIEW`，分别对应 `no-exact-proxy`、`no-partial-alpha`、`matte-mismatch`、`alpha-out-of-range`。标记内容均为报告原始字节的 SHA-256 加 LF。读取前须核对恰有一个完整标记、报告摘要、固定文件名、文件长度和每帧摘要。校验只用于发现截断与漂移，不能认证调用者身份。
- `READY` 的含义仅限上述传输与 Alpha 检查。若启用 OCIO，仅记录该状态。使用 ICC 时只保存工作空间属性、头部检查和摘要。若没有配置则据实记录。即使有视图变换，实验也不擅自转换到显示空间，不承诺 PNG、AE 监视器或不同配置间色彩相同。32 位工程必须收到原生 float 选项和实际 float 世界，拒绝静默回落。旧版参考文档只明确列出 8/16 位显式设置。三类世界地址参见 [WorldSuite3 绑定](https://docs.rs/after-effects-sys/0.4.0/after_effects_sys/struct.AEGP_WorldSuite3.html)。

## 复跑边界

依赖按 Cargo.lock 固定。使用 [after-effects-sys 0.4.0](https://docs.rs/crate/after-effects-sys/0.4.0/source/) 预生成声明，`AESDK_ROOT` 保持未设置，使用 [pipl 0.1.1](https://docs.rs/crate/pipl/0.1.1/source/src/lib.rs) 生成资源。系统和构建宿主须一致。Windows 仅 x86_64，macOS 为 x86_64 或 aarch64。Windows 构建脚本直接产生资源 COFF 对象，资源布局按 [Microsoft PE 格式](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format) 核对。macOS 生成单架构 dylib 和 OUT_DIR 下双入口描述的 `DovePreviewTest.rsrc`。尚未将它们装配、签名、公证或安装。

以下命令要求已备好各自系统的 Rust 工具链、锁定依赖与独立临时目录。把 `CARGO_HOME`、`CARGO_TARGET_DIR`、`TMP` 和 `TEMP` 指向本次隔离工作区。条件不满足时先停止，避免向主产品目录写入构建物。

```text
cargo fmt --all --check
cargo clippy --frozen --jobs 1 --all-targets -- -D warnings
cargo test --frozen --jobs 1 -- --test-threads=1
cargo test --release --frozen --jobs 1 -- --test-threads=1
cargo build --release --lib --frozen --jobs 1
cargo run --release --example inspect --frozen --jobs 1
```

`inspect` 读取同目录层级已有的本机构建文件，仅解析字节。在 Windows 检查唯一导出、PE 资源目录、PiPL 完整内容、AEgp 类型和 8664 标识，并拒绝显式网络库导入。macOS 的静态检查只覆盖薄 Mach-O 头、入口字符串和资源内容。另可在私有缓存中运行 `qa/mac-signatures.ps1`，用宿主 Rust 标准库对 macOS SDK 类型做交叉核对，不进行 Apple 目标代码生成。

## 实机准入前的待验项

1. 只在授权的全新隔离测试工程做菜单加载、禁用、重复点击、取消、关闭再打开和卸载验证。全程只允许一个 AE 操作者。
2. 先做一笔容易辨认且能撤销的编辑，记录菜单名称、dirty、选中状态、CTI、时间戳和合成倍率。取帧前后逐项复核，再撤销一次并检查恰好退回原编辑。中途失败、取消也各测一次。
3. 以带可读帧号、透明渐变、棋盘边界、超白和负值色块的自制序列，验证原帧、代理、直通和黑底预乘的时间与色彩。分别覆盖 8/16/32 bpc、ICC、OCIO、无工作空间、视图变换与输出色彩管理。记录与 AE 可信导出逐像素差值。
4. 交叉验证 24、30、30000/1001、60 fps，横竖、超宽、非方形像素、非零显示起点、末帧、奇数尺寸及大于资源限额的合成。观察冷启动、缓存命中、重复取帧、取消延迟和内存回落。
5. Windows x64、Apple 芯片与 Intel Mac 各自核对主机 ABI、菜单行为、实际有效矩形、宿主位深、文件访问权限、撤销和色彩。无跨平台实验证据前保持试验与成品分离。
