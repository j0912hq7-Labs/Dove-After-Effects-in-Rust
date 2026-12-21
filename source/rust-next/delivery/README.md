# 德芙 Dove Rust 双平台交付工具

这些脚本在 Windows 开发机上离线运行。只从封存的 Dove 源目录、R26 对应的两个运行目录和本轮通知目录读取内容。不会签名、安装到真实 CEP、启动 Adobe 进程或改动策略。

在构建前先按 [内容号、通知和离线登记](LICENSING.md) 核对指定的冻结目录。027029e8 与 ad6853e7 已分别登记。新增内容使用独立目录，旧版通知和输入保留可重放。真实卡片图集和新增 WASM 另有专门的审核步骤。

## 构建输入

| 项目 | 要求 |
|---|---|
| 共享源码 | 指向冻结的 Dove 目录，包括 CSXS、页面、CSS、JS、JSX、WASM 和卡片素材。必须有正确的 jsx/bootstrap.jsx 文件表和 8 位内容号，不能混入 bin 目录或调试入口。 |
| 平台身份 | 扩展 com.local.dove.rust，面板 com.local.dove.rust.panel，兼容号 3.4.0。项目代码内容以启动表计算出的内容号区分。 |
| Windows | 本机用户目录下 Dove-20261219/lab/q24-replay/bin，共 133 项。 |
| macOS | 项目根目录下 德芙Dove-3.4.0-macOS/Dove/bin，共 7 项。包含双架构助手、两份 Node 和 Core ML 模型。 |
| 许可与验包 | 本轮原计划 20261219-rust/delivery/licensing，包括运行时基线、按内容号选择的完整 Notices、Rust 工具链和依赖记录、verify-notices.py 与 notice-profiles.py。 |
| Mac 自检 | 本产品的 qa/mac-prepare.py 生成自检文件，qa/mac-audit.py 做静态核验。任何平台的静态核对都不能代替 Mac 实机。 |

已验证构建环境为 Python 3.12.10。本工具使用 Python 标准库。在 rust-next 目录运行以下命令。SOURCE 是已冻结的 Dove 文件夹，ID 是 8 位小写十六进制内容号，OUT 是尚不存在且上级已创建的新目录。所有含空格或中文的路径都应加双引号。

```text
python -B delivery/bundle.py build --source "SOURCE" --content ID --out "OUT"
python -B delivery/verify-release.py "WINDOWS_ZIP" --source "SOURCE" --platform win --content ID
python -B delivery/verify-release.py "MAC_ZIP" --source "SOURCE" --platform mac --content ID
```

打包先复核 CEP 入口、文件表、内容号、WASM 头和固定运行文件，再生成本地化安装器、入口、说明、通知、总清单。Windows 用 x64，Mac 包内同时保留 arm64 与 x64。默认串行生成两包。可在命令后加 `--scratch "TEMP_PARENT"` 指向一个已建好的临时目录，仅用于生成 MacQA，避免在慢速归档盘暂存整个 Mac 载荷。仅生成一个平台可在构建时传入 `--platform win` 或 `--platform mac`。ZIP 固定构建时间字段、排序、权限、压缩级别与文本换行。请用同一 Python 和 zlib 版本复现完整压缩字节。两次输出应比较完整 ZIP 的 SHA-256，而非只比较解压文件。

输出命名为 `德芙DoveRust-ID-Windows-x64.zip`、`德芙DoveRust-ID-macOS.zip`。每个 ZIP 只有一个外层目录。正式名称只在该包通过静态核对后出现。存在 .pending、未生成 inventory.json 或任一验包失败时，不要将此输出目录作为完整交付。inventory.json 保留共享源、生成工具、Python、zlib、时间字段及包指纹。win-archive.json、mac-archive.json 分别列每个载荷文件的 SHA-256。总清单 SHA256SUMS.txt 在解压后校验全包其余文件。交接时应从独立可信渠道核对 ZIP 本身的指纹，清单和内容号均不提供发布者身份认证。

verify-release.py 是只读核对工具，不会解压、写暂存或启动安装脚本。它从源码和本轮通知重新核对包内每项，比较安装器、入口、说明、全部许可、Mac 自检文件与清单。可加 `--full` 输出完整报告。另一个复验方式会重新读取两个原始运行目录、临时搭建 Mac 源目录并向全新目录写报告。

```text
python -B delivery/bundle.py verify --archives "OUT" --source "SOURCE" --content ID --out "REPORTS"
python -B delivery/test-static.py --source "SOURCE" --content ID
```

test-static.py 用小型合成归档、真实源码和平台说明验证一批异常情况。它不表示实际 ZIP、目标平台或 Adobe 宿主通过。

## 安装指南屏幕检查

可选的 `python -B delivery/test-guide.py guide-local-04 ID --source "SOURCE"` 仅在本测试机运行，额外需要 websockets 15、本机 Edge 和一个未占用的专属沙盒名。它使用隔离的本地临时 profile，禁止外部请求并只读生成的两份离线 HTML。在 10 种宽度和缩放组合中检查溢出、条目交叠和导航定位。对比截图时以 result.json 中 HTML 的 SHA-256 与实际包内文件为准。此项只评估说明页面。窗口状态和 AE 面板另行验收。

## 单个最终 ZIP 的隔离试装

仅限当前开发机。专属根目录为 `C:\DoveLab\RN20261219\installer-test`。每次使用一个从未用过的测试名，例如 win-local-08。下例的上一版是开发快照 027029e8；如果当前 ID 本身是 027029e8，可改为 1684170f。支持用 `--prior-source "OLD_DOVE"` 替代默认的本机备份目录。OLD_DOVE 只能指向不带 bin 的已验证旧快照。

```text
python -B delivery/test-release.py "WINDOWS_ZIP" --source "SOURCE" --platform win --content ID --prior 027029e8 --case win-local-08 --sha256 WINDOWS_SHA256
python -B delivery/test-release.py "MAC_ZIP" --source "SOURCE" --platform mac --content ID --prior 027029e8 --case mac-local-08 --sha256 MAC_SHA256
```

输入值应替换为本轮实际文件与独立指纹。不要并行运行。脚本先对实际 ZIP 做只读校验，再将同一份字节解压到隔离目录。历史升级输入按旧启动表、同一运行时及本轮安装模板制作，属于受控测试夹具。它不能代替证明市场上某个历史安装包真实升级过。

- Windows 用包内 CMD 与系统 Windows PowerShell 实跑“校验文件”和“查看状态”。脚本直接调用本包安装模块执行真实文件复制、切换、停用、恢复和回退。占用判断与突然中断采用可控模拟。既不查询正在使用的 Adobe 宿主，也不对其进行操作。
- Mac 包在 Windows 上只验证安装模块与文件状态机。没有执行 .command、Mac ditto、xattr、Core ML、Apple Vision、Gatekeeper 或 AE。请在两种 Mac 硬件上另做原包验收，记录系统版本、是否经 Rosetta、运行权限、隔离标记、签名、两种推理、CEP 与 AE 结果。
- 临时空间只为此开发机设限。制作试装前扣除预计全部副本，默认保留 8 GiB。明确使用 --offline-small-lab 的独立本地试装仍须保留 4.25 GiB。测试根上限通常为 1.4 GiB，Windows 的 121 张高清巧克力图集（104 张库卡和 17 张运镜卡，合计 1452 帧）改用 1664 MiB，包含解压、升级、回退和旧版副本。检查旧版、当前版、备份及外部哨兵后，脚本先保存证据，再逐文件释放本次已核对的重复内容。不会递归清空用户文件夹或重用旧案例。若出现未知文件、指纹变化、异常占用或中断，脚本停止并保留现场。
- 结果进入本轮 delivery/installer-dev 下对应案例目录。verification.json 对应原 ZIP，events.jsonl 对应实际步骤，readback.json 是受管副本回读，proof.json 绑定三套文件的独立核验，runner.json 标明模拟范围。早期实验仅能按各自回执解释。

## 实际安装器与手动恢复

解压后阅读使用说明.html。从解压目录选择“校验文件”“查看状态”“安装或升级”“停用”“恢复”“回退”。Windows 使用 .cmd，Mac 使用 .command。安装到当前用户的 Adobe/CEP/extensions/DoveRust。受管记录和历史版本位于同一用户应用支持目录下的 DoveRust-Packages，处于 CEP 扫描路径之外。

启动器先检查本平台的 Node 和安装脚本。Windows 使用旧式 .NET SHA-256 接口，不依赖 Get-FileHash。Mac 会依据启动器的当前架构选择 Node，安装时使用系统复制工具保留扩展属性，并在目标程序上核对执行权限。安装器不设置 PlayerDebugMode，不删除系统隔离标记，也不改已有面板、偏好和工程。未经签名或被策略阻止时，文件就位不表示宿主能加载。

每次写入前检查程序确实退出，核对受管索引、已启用版本、保留版本及全部运行文件。未登记的现有目录只有与本包逐文件一致时才可显式纳管。升级保留上一版，停用移动到受管备份，恢复按记录取回，回退在当前版和上次启用版之间切换。再次运行同内容安装时只复核已有文件。当前版本管理器只接受本轮已核对的运行时系列。以后更换运行库时应重新构建许可和迁移验证，不能直接修改索引。

Pending 目录是一次待完成切换的标记。普通异常尽量恢复原版。若进程意外结束，请保留使用过的原包并手动点击“查看状态”。这个入口只读。确认上次任务及 AE 已退出后，若状态可核实，手动点击“恢复”。已提交的事务只做收尾，未提交的事务回到上次操作前。恢复本身不自动重试原操作。原进程仍在、PID 无法确认、暂存被改动、缺少完整记录或恢复又被打断时，保留版本目录与现场供人工核查，不能凭目录名猜测内容后覆盖。

## 限制

本地安装器与核验工具不提供签名认证，也不能替代公开分发授权。继承模型、部分运行时和原生助手的来源仍有缺口。第三方说明随包保留，详情见本轮 licensing 的报告。Windows 隔离试装、Windows 实际用户安装、AE 宿主测试、Mac 静态检查、Mac 模拟和两种 Mac 实机验收应分开记录。
