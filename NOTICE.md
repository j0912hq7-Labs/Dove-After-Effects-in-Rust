# 原创部分的许可、第三方声明、模型溯源与组件致谢（NOTICE）

本项目为 **极致丝滑的AE插件-Dove德芙**（CEP 扩展标识：`com.local.dove.rust`，兼容版本号：`3.4.0`，内容冻结号：`f8c76876`，对应发行标签：`v3.4.0-f8c76876`）。仓库里的 `source/` 目录和源码包是上一版 `5f5c1dd8`。

本文件依据冻结构建审计档案（`licensing/profiles/f8c76876/profile.json`、`cargo-evidence.json` 及随包附带的 `Notices/` 目录原文）编写，完整说明第一方自研架构与媒体资产、随各平台安装包分发的第三方运行时、人工智能视觉模型、Rust Crates 依赖以及公开学术语料致谢。

## 原创部分的 MIT 授权范围

j0912hq7-Labs 仅将自己享有版权且可单独授权的原创部分按 [MIT 许可证](LICENSE) 发布。范围包括 Rust / WebAssembly 内核、CEP 面板、宿主脚本、文档、官网和 121 张巧克力演示图中由作者原创的部分。

这项授权不涵盖整个安装包，也不改变第三方代码、运行库、模型及权重、[官网字体](docs/fonts/OFL.txt)或数据集的许可和署名要求。来源或许可尚待核实的组件不在授权范围内，包括 `isnet-general-use.onnx` 权重和 `PeiBaoFlowRoto`。随包的 `Notices/` 和下列核对记录仍然适用。

The [MIT licence](LICENSE) covers only original work owned and separately licensable by j0912hq7-Labs. Third-party materials, components with unresolved rights and the installers as a whole are excluded. Existing terms and notices remain in force.

[MIT 라이선스](LICENSE)는 j0912hq7-Labs가 저작권을 보유하고 별도로 허가할 수 있는 창작물에만 적용됩니다. 제3자 자료, 권리 관계가 확인되지 않은 구성 요소 및 설치 패키지 전체는 제외되며 기존 조건과 고지는 유지됩니다.

---

## 一、分发边界与合规核对状态声明

1. **按平台独立封装载荷**：`Dove-Windows-x64.zip`（本地源包名 `德芙Dove-Windows-x64.zip`）仅携带并运行 Windows x64 原生组件；`Dove-macOS.zip`（本地源包名 `德芙Dove-macOS.zip`）仅携带并运行 macOS（`arm64` 与 `x86_64`）原生组件。两份安装包均完整保留了 `Notices/` 许可证原文汇编与 `Notices/DEPENDENCIES.json` 技术哈希台账；macOS 压缩包内一并留存 Windows 通知文本仅作跨平台统一档案参考，不代表 macOS 环境加载或运行任何 Windows 组件。
2. **溯源与授权核对状态披露**：当前构建的内部许可清查标记为 **部分完成（`releaseClearance: incomplete`）**：
   - 第一方 Rust / WebAssembly 内核、CEP 前端、ExtendScript (ES3) 宿主脚本及 121 张巧克力演示图集均由项目第一方原创构建；
   - Node.js、Rust 标准库、5 个实际链接的 Cargo Crates、ONNX Runtime 核心库以及 `json2.js` 的官方许可证与第三方通知原文均已随包完整保留；
   - 2026-12-24 对照官方来源核对过六样随包二进制，结果见下一节。四样找到了官方来源和许可；**主体分割模型的权重条款、macOS 辅助程序 `PeiBaoFlowRoto` 的来源没有找到依据**。在取得依据前，请只把这两样当作本地研究和测试材料。

### 官方来源核对（2026-12-24）

| 随包文件 | 官方来源 | 核对结果 | 许可 |
|---|---|---|---|
| `DirectML.dll` | NuGet `Microsoft.AI.DirectML` 1.15.4，`bin/x64-win` | 去掉数字签名后逐字节相同，只有签名不同 | 微软 DirectML 许可条款：第 1(a) 条允许随自己开发的应用分发，仅限 Windows 和 Xbox |
| `dxcompiler.dll`、`dxil.dll` | NuGet `Microsoft.Direct3D.DXC` 1.8.2502.8，`bin/x64` | 去掉数字签名后逐字节相同，只有签名不同 | 微软 DirectX Shader Compiler 许可条款（`LICENSE-MS.txt`，另附 LLVM 和 MIT 文本）：可分发代码须随自己的应用提供，并要求使用者接受同等保护条款 |
| `depth-anything-v2-small.onnx` | Hugging Face `onnx-community/depth-anything-v2-small`，`onnx/model.onnx` | SHA-256 相同 | Apache-2.0 |
| `DepthAnythingV2SmallF16.mlpackage` | Hugging Face `apple/coreml-depth-anything-v2-small` | 模型和权重的 SHA-256 都相同 | Apache-2.0 |
| `isnet-general-use.onnx` | GitHub `danielgatis/rembg`，Release `v0.0.0` | 与 rembg 源码里登记的 MD5 相同 | **待验**：DIS 仓库写明 Apache-2.0 覆盖代码和评测，没有单独写权重；训练数据 DIS5K 另有使用条款 |
| `PeiBaoFlowRoto` | 没有找到 | 没有公开来源可以对照 | **待验** |

DirectML 与 DirectX Shader Compiler 的条款适用于使用本安装包的每个人，原文在各自 NuGet 包的 `LICENSE.txt` 和 `LICENSE-MS.txt`。

---

## 二、第一方自研组件架构与自制媒体资产

构建内容号 `f8c76876` 的核心交互、曲线几何、时间重映射采样、音画对齐与宿主合成编排均由第一方代码实现：

### 1. Rust + WebAssembly 确定性计算内核（`rustc 1.100.1`，提交 `20ddd01716a87c0fcf06ae4752d85a4abc15bcdf`）

面向 `wasm32-unknown-unknown` 目标编译，由 6 个核心 Rust Crate 与 1 个独立直编模块产出 4 份随包 `.wasm` 二进制及 1 份 Windows 内存探针：

| 交付产物 / 模块路径 | 源码 Crate 名称与目录 | 字节大小 | SHA-256 摘要 | 职责说明 |
|---|---|---:|---|---|
| `DoveRust/wasm/engine.wasm` | `dove-engine` (`core/`) | `401,407 B` | `5c3b0819d43ea435292d6158cc3493382f3441846e7e5ab1e5fd880697d3327d` | 镜头时间网格、C² 速度曲线、参数微调映射、图层配方生成、票据与压力计算主内核 |
| ↳ 静态编入 `engine.wasm` | `dove-heritage` (`heritage-core/`) | — | 清单哈希 `d40c0541…` | 历史光效/故障配方规划与逐通道控制生成 |
| ↳ 静态编入 `engine.wasm` | `dove-shot-clock` (`crates/shot-clock/`) | — | 清单哈希 `9c03844f…` | 独立剪裁域源时间采样与倒放/变速防重影核验（`#![forbid(unsafe_code)]`） |
| ↳ 静态编入 `engine.wasm` | `dove-preview-size` (`crates/preview-size/`) | — | 清单哈希 `27fea829…` | 降采样预览帧几何边界与内存上限校验（`#![forbid(unsafe_code)]`） |
| `DoveRust/wasm/vision.wasm` | `dove-vision` (`vision-core/`) | `135,835 B` | `2276f858304c2766c2756898fdf8e0ec26d5ecc8ab2294f1273440dc6a4d9b94` | 主体掩膜形态学、运动场、逆深度归一化、分块采样与有界推理缓存（零第三方 Crate） |
| `DoveRust/wasm/audio.wasm` | `dove-audio` (`audio-core/`) | `86,908 B` | `bfef953f12b32998f081ac91c51b333f0d67227b7a0293ab209b4f2daaf5de59` | PCM 音频能量包络、起音重拍检测与采样时钟分析（零第三方 Crate） |
| `DoveRust/wasm/audio-hints.wasm` | `dove_audio_hints` (`audio-core/hints/`) | `36,727 B` | `1faa5f15a717b2a3589f1fdf473021dc5023960d87e51c02476522a41a59210a` | 由 `rustc` 直接编译的可选节拍提示线性分类权重模块（零 Cargo 依赖） |
| `DoveRust/bin/win/dove-headroom.exe` | 第一方 Windows 探针 | `871,936 B` | `7bdd4f08db44344b52e300e2fc68c0ffe46c47983635a8ca7347fbf6fb0a5525` | Windows 本地物理与可用内存余量探针（仅随 Windows 包提供） |

> 注：源码及验收工具包（上一版 `5f5c1dd8`，`DoveRust-5f5c1dd8-.zip`，本地源包名 `德芙DoveRust-5f5c1dd8-源码及验收工具.zip`）内另含不随 CEP 插件安装的离线像素校验器 `dove-pixel-proof`（`qa/pixel-proof/`）与独立菜单驱动的 AEGP 取帧实验工程 `dove-native-preview`（`native-preview/`）。

### 2. CEP Atelier 交互界面与 ExtendScript (ES3) 宿主薄桥

- **跨平台共享面板资产**：含 `CSXS/manifest.xml`、`index.html`、`camera.html`、6 份 `css/*.css` 样式表、69 份 `js/*.{js,cjs}` 面板与本地 Worker 调度代码、4 份矢量徽标以及 121 张预览雪碧图。
- **20 个第一方严格 ES3 宿主脚本（`DoveRust/jsx/*.jsx`）**：运行于 After Effects 主线程，负责时间线切点探测、单操作人独占锁、32-bit float HDR 原色保护、$R^T$ 3D 摄像机逆运动学关键帧落层、工程世代号防串改与单步原生撤销（Undo Group）。

### 3. 第一方自制巧克力预览图集（`DoveRust/img/studio/*.png`）

- 包含 104 张效果库预览图集与 17 张 3D 摄像机运镜预览图集，合计 **121 张静音 RGB PNG 雪碧图**（单张尺寸 `1728×324`，按 `6 列 × 2 行` 排列每张卡在 After Effects 中的 `12` 帧 `288×162` 输出，总计 `1,452` 帧，批次号 `cocoa5`）。
- 原始三维巧克力流体与块面测试镜头由项目团队自行建模、布光与渲染，不包含任何第三方影视片段、音频或用户工程。

---

## 三、随包第三方运行时、图形库与内嵌脚本

### 1. Node.js 22.14.0 独立运行时（Windows x64 / macOS arm64 & x64）

用于插件本地 Worker 进程通信、WASM 高吞吐调度、AI 推理守护与安装自检：

- **Windows x64**：`DoveRust/bin/win/node/node.exe`（`83,344,536 B`，SHA-256：`33b1bc1a8aca11fd5a4f2699e51019c63c0af30cf437701d07af69be7706771b`）
- **macOS Apple Silicon (`arm64`)**：`DoveRust/bin/mac/node/arm64/node`（`108,619,024 B`，SHA-256：`e2d4915d03eda6a2f00a09920e7eeb7a04ad123f9aaad61b1481179fe1bf50e0`）
- **macOS Intel (`x86_64`)**：`DoveRust/bin/mac/node/x64/node`（`111,619,232 B`，SHA-256：`96df1150d8a9e72a34e7337f5032169aa7ff500c934d67bd2abcc40683fe006c`）
- **许可证与第三方条款**：MIT License（Copyright Node.js contributors）及 Node.js 内置依赖（V8、libuv、OpenSSL、zlib、ICU、nghttp2、brotli 等）各自的开源许可。完整原文随附于各包 `DoveRust/bin/<win|mac>/node/LICENSE` 与 `Notices/node-22.14.0/LICENSE`（SHA-256：`1474fea5eff88dc92763acca3ca1f54b51fa153be1529eae74ace35957aea9ce`）。

### 2. ONNX Runtime 1.30.0 与 DirectML 图形推理组件（仅 Windows x64 包携带）

用于 Windows 端本地主体分割与单目深度估计加速：

- **`onnxruntime-node` 1.30.0 与 `onnxruntime-common` 1.30.0**：
  - 核心二进制：`onnxruntime.dll`（文件版本 `1.30.0.20260909.4.f2c39fe`，`28,754,232 B`，SHA-256：`508c362f5673483dd3a086379c392795b2e42d10d5e6f3f90ebd7ac21c97af67`）及 `onnxruntime_binding.node`（`298,848 B`）。
  - 声明许可证：**MIT License**（Copyright (c) Microsoft Corporation），对应上游源码提交 `f2c39fe2f838cf35ce7da92824f5a5e3ee6e88a7`。完整许可证与依赖通知随附于 `Notices/onnxruntime-1.30.0/LICENSE.txt` 与 `Notices/onnxruntime-1.30.0/ThirdPartyNotices.txt`（原始预编译二进制发行包来源仍在补充核实记录中）。
- **Microsoft DirectML 与 DirectX 着色器编译器动态库**：
  - `DirectML.dll`（版本 `1.15.4+241025-1615.1.dml-1.15.fac7597`，`18,527,584 B`，SHA-256：`234e8898778cdec88d3cb0539508273494082812c968699f3de665a018971625`）
  - `dxcompiler.dll`（版本 `1.8.2502.8`，`17,986,360 B`，SHA-256：`593d42df78c7f9cbd97c1374af107cfe20985759f98b77afc1448fe41ee3cc76`）
  - `dxil.dll`（版本 `1.8.2502.8`，`1,508,664 B`，SHA-256：`cf9a3981263f8ec30c9905d136eeaf4b4573209c602198671b958ec86905dea8`）
  - 合规说明：三份 DLL 与微软官方 NuGet 包里的同版本文件只差数字签名，分发条款见上面的“官方来源核对”。ONNX Runtime 的 MIT 许可不覆盖这三份文件。

### 3. macOS 视觉与 Core ML 辅助程序 `PeiBaoFlowRoto`（仅 macOS 包携带）

- **文件位置**：`DoveRust/bin/mac/PeiBaoFlowRoto`（`415,664 B`，SHA-256：`e9a9dad7324e9625598b86af52717ecbd82f8a6d83ab4e8761f03125ed0ff327`）
- **架构与系统依赖**：Mach-O `arm64 + x86_64` 双架构可执行文件（最低系统版本要求 `macOS 14.0`），在运行时调用 macOS 系统提供的 Apple Vision 与 Core ML 框架（Apple 系统框架由宿主操作系统提供，不随安装包分发）。该辅助程序系历史版本继承产物，其原生构建源码与重分发记录仍在核实中。

### 4. `json2.js`（ExtendScript ES3 JSON 兼容层）

- **文件位置**：`DoveRust/jsx/vendor/json2.js`（SHA-256：`e5ecd8f0380679bba37d995461b4e411db7817e9fa1c9259a661374363bc0495`）
- **作者与声明**：Douglas Crockford（`2016-10-28` 版），原件声明为 **Public Domain（公有领域）** 并附无担保条款。插件为避免污染 AE 全局命名空间增加了局部作用域封装，原始头部声明保存在 `Notices/json2/HEADER.txt`。

---

## 四、人工智能视觉模型与公开学术语料致谢

### 1. IS-Net 通用主体分割模型（Windows 端 Roto 抠像）

- **随包文件**：`DoveRust/bin/win/model/isnet-general-use.onnx`（`178,648,008 B`，SHA-256：`60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a`，ONNX IR v7，导出记录 `pytorch 1.13.1` / `opset 13`）。
- **上游算法与论文致谢**：Xuebin Qin, Hang Dai, Xiaobin Hu, Deng-Ping Fan, Ling Shao, Luc Van Gool, *"Highly Accurate Dichotomous Image Segmentation"* (ECCV 2022)，上游代码仓库：<https://github.com/xuebinqin/DIS>（代码仓库声明 Apache-2.0）。
- **权重溯源说明**：文件与 `danielgatis/rembg` Release `v0.0.0` 登记的 MD5（`fc16ebd8b0c10d971d3513d564d01e29`）相同。上游没有单独写明权重的再分发条款，仍是待验；源码许可不能单独证明权重可以再分发。

### 2. Depth Anything V2 Small 单目深度估计模型（Windows & macOS 端景深与空间视差）

- **Windows 随包文件**：`DoveRust/bin/win/model/depth-anything-v2-small.onnx`（`99,060,839 B`，SHA-256：`afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c`，ONNX IR v9，导出记录 `pytorch 2.3.0` / `opset 14`）。
- **macOS 随包文件**：`DoveRust/bin/mac/depth/DepthAnythingV2SmallF16.mlpackage`：
  - `Manifest.json`（`617 B`，SHA-256：`2883ae290c48fe916dc5ececac03a7d847fa277165a49ef5652fa1d2b9cb55f7`）
  - `Data/com.apple.CoreML/model.mlmodel`（`399,433 B`，SHA-256：`44ac97a3efcfd52113183fb2862ff59cd0368e9ec2e30a90a54980dd11407042`）
  - `Data/com.apple.CoreML/weights/weight.bin`（`49,419,072 B`，SHA-256：`fa60d9b6a155734f59029ebb882fd54e549bfaee3539c1a9cbd2cbbab64a0fed`）
  - Core ML 模型内嵌元数据记录：版本 `2.0`（`2024-06`），署名 `Original Paper: Lihe Yang et al. (Depth Anything V2)`，许可证字段 `Apache 2`（包内随附 `Notices/models/Apache-2.0.txt`）。
- **上游算法与论文致谢**：Lihe Yang, Bingyi Kang, Zilong Huang, Zhen Zhao, Xiaogang Xu, Jiashi Feng, Hengshuang Zhao, *"Depth Anything V2"* (NeurIPS 2024)，上游项目：<https://github.com/DepthAnything/Depth-Anything-V2>（Depth-Anything-V2-Small 上游声明 Apache-2.0）。
- **权重溯源说明**：Windows 的 ONNX 与 `onnx-community/depth-anything-v2-small` 的 `onnx/model.onnx` SHA-256 相同；macOS 的模型和权重与 `apple/coreml-depth-anything-v2-small` 的 SHA-256 相同。两个来源都标明 Apache-2.0。

### 3. 可选节拍提示统计权重与 CC BY 4.0 公开语料署名（`wasm/audio-hints.wasm`）

面板中的“查看节拍提示”为可选辅助标记功能，默认不替换原音轨与起音顺序。`wasm/audio-hints.wasm` 仅内置第一方拟合脚本从下列两项公开学术语料（各取 12 段演奏录音及原始拍点标注，共 24 段）离线提取出的 **32 项声学特征归一化常量与线性权重（共 97 个数值参数）**。**所有安装包与源码包均不包含任何训练录音、验证音频或原始标注文件**。

遵循 **Creative Commons Attribution 4.0 International (CC BY 4.0)**（<https://creativecommons.org/licenses/by/4.0/>）协议，特向以下公开数据集原作者致谢（原数据集作者未参与本插件的开发、评测或背书，完整记录见 `Notices/HINTS-CREDITS.txt`）：

1. **Brazilian Rhythmic Instruments Dataset (BRID)**
   - 作者：Lucas S. Maia, Pedro D. de Tomaz Júnior, Magdalena Fuentes, Martín Rocamora, Luiz W. P. Biscainho, Maurício V. M. da Costa, Sara Cohen
   - DOI 与记录：<https://doi.org/10.5281/zenodo.14051323> · <https://zenodo.org/records/14051323>（CC BY 4.0）
2. **GuitarSet (v1.1.0)**
   - 作者：Qingyang Xi, Rachel M. Bittner, Johan Pauwels, Xuzhou Ye, Juan P. Bello (*"GuitarSet: A Dataset for Guitar Transcription"*, ISMIR 2018)
   - DOI 与记录：<https://doi.org/10.5281/zenodo.3371780> · <https://zenodo.org/records/3371780>（CC BY 4.0）

### 4. macOS 离线自检样本图像（仅位于 macOS ZIP `Installer/MacQA/coffee.png`）

- 仅用于 macOS 安装包离线视觉管线自检，**不安装至用户 CEP 插件目录**；
- 摄影作者：Rachel Michetti，取自 `scikit-image v0.24.0`（`skimage/data/coffee.png`，`466,706 B`，SHA-256：`cc02f8ca188b167c775a7101b5d767d1e71792cf762c33d6fa15a4599b5a8de7`），依据 **CC0 1.0** 公有领域协议（<https://creativecommons.org/publicdomain/zero/1.0/>）使用，不随包附带 `scikit-image` 软件库。

---

## 五、Rust 标准库与第三方 Cargo Crates 许可声明

### 1. Rust 编译器标准库与核心库（`rustc 1.100.1`）

4 个 `.wasm` 模块及 Windows `dove-headroom.exe` 静态链接了 Rust `1.100.1`（提交 `20ddd01716a87c0fcf06ae4752d85a4abc15bcdf`）标准库与核心内建支持。其主体采用 **MIT OR Apache-2.0**（含 LLVM-exception、Unicode-3.0 等逐子模块条款），完整版权汇编与许可证文本随附于各包 `Notices/rust-1.100.1/COPYRIGHT-library.html` 与 `Notices/rust-1.100.1/licenses/`。

### 2. 交付 WASM 产物实际编译链接的第三方 Rust Crates

在 `wasm32-unknown-unknown` 默认特性构建图中，`audio.wasm`、`vision.wasm` 与 `audio-hints.wasm` 均为 **零第三方 Cargo 依赖**；仅 `engine.wasm`（`core` + `heritage-core`）实际编译并链接了以下 **5 个开源 Rust Crates**（各包许可证原文完整保存在 `Notices/crates/` 下）：

| Crate 名称 | 版本 | SPDX 许可证声明 | Crate 源码包 SHA-256 | 上游开源仓库与致谢 |
|---|---|---|---|---|
| `itoa` | `1.0.19` | `MIT OR Apache-2.0` | `3bd1574e617a9a6c1f8f8181bd7e841e1f20e4277607ef28945765188d6284d4` | David Tolnay — <https://github.com/dtolnay/itoa> |
| `memchr` | `2.8.4` | `Unlicense OR MIT` | `4566d79b1fa17cb1520b5ec00f8d8865b2121b8e2e27a6ebbac504f45d86eb36` | Andrew Gallant (BurntSushi) — <https://github.com/BurntSushi/memchr> |
| `serde_core` | `1.0.230` | `MIT OR Apache-2.0` | `10d1b8f4d9b0d838d1d99669695e4f1624eee663c864b8082bf19e9ee97d9d28` | Erick Tryzelaar & David Tolnay — <https://github.com/serde-rs/serde> |
| `serde_json` | `1.0.157` | `MIT OR Apache-2.0` | `debc07d7854b58dfc9e9b75c1ed833dbc8fa7e5a1458fc0c7e33d217567eb9cc` | Erick Tryzelaar & David Tolnay — <https://github.com/serde-rs/json> |
| `zmij` | `1.0.23` | `MIT` | `29666d0abbfad1e3dc4dcf6144730dd3a3ab225bbbdac83319345b1b44ccfc1b` | David Tolnay — <https://github.com/dtolnay/zmij> |

> 补充说明：
> 1. `core/Cargo.lock` 锁文件中记录但未在 `wasm32-unknown-unknown` 构建目标中启用的宏辅助包（`proc-macro2 1.0.107`、`quote 1.0.47`、`serde 1.0.230`、`serde_derive 1.0.230`、`syn 3.0.10`、`unicode-ident 1.0.27`）未进入任何交付二进制。
> 2. 源码包内不随插件安装的离线校验工具与独立实验模块另在各自 `Cargo.toml` 中引用 `png 0.18.1`、`sha2 0.10.9`、`tempfile 3.27`、`after-effects-sys 0.4.0` 与 `pipl 0.1.1`（仅用于离线源码构建实验，不随安装包分发）。

---

## 六、宿主软件与外部环境边界

Adobe®、After Effects® 为 Adobe Inc. 在美国及其他国家/地区的注册商标或商标。本项目为独立开发的第三方扩展插件，与 Adobe Inc. 无隶属、赞助或官方背书关系。Adobe After Effects 宿主程序、CEP 扩展运行时及操作系统图形/视觉框架须由用户自行合法获取与配置；FFmpeg、Rust 工具链、Cargo 等开发与评测工具均不随本安装包分发。
