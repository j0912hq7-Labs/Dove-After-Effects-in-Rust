# Mac 运行时自检

本工具只在真实 Mac 上检查已安装的 Dove Rust。本包不代替系统签名、发行公证、AE 加载验收或剪辑质量评审。不要从陌生来源运行脚本。

## 运行

1. 核对 ZIP 及发布方提供的独立 SHA-256。在目标机上完整解压，用本包安装 Dove Rust。自检不会安装或更新面板。
2. 在普通用户账户下打开包根目录的 **Verify-Mac.command**。测试读取当前用户的 Library / Application Support / Adobe / CEP / extensions / DoveRust，不读取工程。不要使用管理员提权。
3. 若 macOS 拒绝启动，保留系统提示和失败日志。自检不清除隔离、不改执行权限、不改 CEP 的 PlayerDebugMode，也不变更系统安全设置。请使用来源可验证、满足系统要求的版本。
4. 验证工具核对解压和安装目录的完整文件与 SHA-256，检查两份 Node 及通用助手的权限和系统签名。通过后启动已安装的原生 Node，复测 Rust 核心、反相双声道卡点、视觉模块，并串行调用本机 Apple Vision 主体分割和 Core ML 深度推理。最低系统按随包后端要求为 macOS 14。GPU、神经网络引擎或 CPU 的具体调度不由此结果断言。

## 证据

每次在当前用户 **Library / Logs / DoveRust-MacQA.随机标识** 创建独立目录。优先查看 launch.txt、report.json、signatures.json、mask.json 和 depth.json。模型输出位于 mask/output/amask_0000.png 与 depth/output/depth_0000.png。SHA256SUMS.txt 记录主要证据的摘要，不含日志和运行缓存。日志可能含有当前用户路径，请勿直接公开。自检不上传资料。

- 返回值 0 表示当前这一台 Mac 的运行检查通过。其他返回值需要保留失败现场。若应用被系统提前拦截，可能只有启动记录或系统提示。
- 预设验证图宽 600、高 400。遮罩按 8 位灰度读取，要求像素低端低于 0.15、高端高于 0.85，半强度以上占比 0.5% 至 99.5%。深度为 16 位，投到 8 位后至少 16 个不同值，归一化跨度至少 0.10、标准差至少 0.01。每张都核对 PNG 分块校验、尺寸、位深和非空 JSON。阈值只排除明显空白或退化结果，还需看杯沿和勺子的边界。
- Apple 芯片和 Intel 机器分别运行一次。每次优先本机架构。记录启动器机器类型、翻译环境探针、实际 Node 架构及系统版本。不自动安装或要求 Rosetta。Apple 芯片上的 x64 翻译运行不能充作 Intel 实机验收。AE 本身是否以 Rosetta 运行须在实际 AE 会话中另验。
- 本地 ad-hoc 签名可以有完整代码页，不能据此推断开发者身份或发行公证。系统的签名、隔离与启动判断分别记录。对没有顶层 .app 的命令行助手不套用应用包的评估结果。
- 验证完成后，仍需在真实 AE 里分别验证新装、共存、升级、重复安装、停用、恢复、面板与宿主内容号、实际作用于画面的遮罩和深度、保存重开、撤销与恢复。请只用专门的测试工程。

## 公开测试素材与技术依据

测试原图为 Rachel Michetti 拍摄的 [coffee.png](https://raw.githubusercontent.com/scikit-image/scikit-image/v0.24.0/skimage/data/coffee.png)，依据 [scikit-image 的说明](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.coffee) 采用 [CC0](https://creativecommons.org/publicdomain/zero/1.0/)。文件按 [v0.24.0 注册表](https://raw.githubusercontent.com/scikit-image/scikit-image/v0.24.0/skimage/data/_registry.py) 校验，保留原始 466,706 字节。它仅用于此校验工具，不进入面板或用户工程。

Apple 的 [代码签名与散列](https://developer.apple.com/documentation/technotes/tn3126-inside-code-signing-hashes)、[代码签名验证范围](https://developer.apple.com/library/archive/technotes/tn2206/_index.html)、[Rosetta 翻译环境](https://developer.apple.com/documentation/apple-silicon/about-the-rosetta-translation-environment) 和 [在 Mac 上安全打开应用](https://support.apple.com/en-us/102445) 解释了上述检查的边界。
