# 深度工程架构与数学机制说明（`ARCHITECTURE.md`）

> 本文写的是仓库 `source/` 里的源码，版本是 `5f5c1dd8`。现在发布的安装包是 `f8c76876`，源码还没有换成这一版。

本文档面向系统工程师、Rust 开发者与 Adobe After Effects 插件研发人员，详述 **`极致丝滑的AE插件-Dove德芙`**（`v3.4.0-5f5c1dd8`，内部构建空间 `com.local.dove.rust/3.4.0`）的源码目录拓扑、6 个核心 Rust Crate、4 个 WebAssembly 内核、DirectML / Core ML 双端 AI 推理管线、20 个严格 ES3 ExtendScript 宿主模块、14 支实拍样片（8,894 帧）运动学结论，以及确定性离线重建与像素级差分回归体系。

---

## 目录

1. [总体设计边界与五层架构](#1-总体设计边界与五层架构)
2. [源码目录拓扑与 6 个核心 Rust Crates](#2-源码目录拓扑与-6-个核心-rust-crates)
3. [4 个 WebAssembly 内核与私有管道工作进程分工](#3-4-个-webassembly-内核与私有管道工作进程分工)
4. [DirectML 与 Core ML 双平台原生 AI 推理管线](#4-directml-与-core-ml-双平台原生-ai-推理管线)
5. [20 个 ExtendScript ES3 宿主模块与事务防串改边界](#5-20-个-extendscript-es3-宿主模块与事务防串改边界)
6. [14 支参考片（8,894 帧）C² 曲线结论与核心数学模型](#6-14-支参考片8894-帧c²-曲线结论与核心数学模型)
7. [确定性离线重建与 4K 像素差分回归方法](#7-确定性离线重建与-4k-像素差分回归方法)

---

## 1. 总体设计边界与五层架构

<p align="center">
  <img width="100%" src="docs/architecture.svg" alt="Dove 德芙五层技术架构图">
</p>

After Effects 插件研发最大的架构陷阱，是把计算逻辑、异步状态机与宿主图层操作混写在 CEP 前端 JavaScript 和 ExtendScript 里：CEP 面板运行在 Chromium 99 + Node 混合上下文（`--mixed-context`）中，而 ExtendScript 运行在单线程、无类型、甚至条件三元运算符都存在左结合怪癖的 1999 年 ES3 引擎里。

`v3.4.0-5f5c1dd8` 确立了三条不可逾越的架构边界：

1. **Rust 独占确定性计算与不变量裁决**：凡是涉及时间网格合法性、源时间重映射、参数插值公式、AE 表达式代码发射、7 通道梯度贴图、泰森晶格几何裁剪、稠密光流、主体距离场、音频起音检测与采样格补偿的逻辑，全部收敛到 Rust 并通过 `clippy -D warnings`（禁止 `unwrap_used` 与 `expect_used`）静态门禁。
2. **CEP 面板零后台轮询、零外网、强票据**：前端仅负责 Atelier 界面渲染、手势聚合（按住连续拖动只走 WASM 实时草图，松手才提交一次宿主事务）与工作进程调度；HTML CSP 锁定 `connect-src 'none'`，彻底废除每 5 秒打断 AE RAM 预览的 `heartbeat` 定时轮询。
3. **ExtendScript 退居纯粹的宿主 DOM 事务薄桥**：`Dove/jsx/` 只做它无可替代的事——读取活动合成与图层属性、导出 PNG/AIFF 采样帧、挂载 AE 原生 GPU 加速滤镜、管理单步 `beginUndoGroup` 并在异常时按快照逆序回滚整个图层图谱。

---

## 2. 源码目录拓扑与 6 个核心 Rust Crates

完整开发树位于 [`source/rust-next`](source/rust-next)（对应 Release 源码及离线验收工具包 `DoveRust-5f5c1dd8-.zip` 中的 `1,081` 份冻结文件；上层 `proof/` 存放 `source-sha256.json`、`frozen.json` 与双平台发布包身份表 `inventory.json`）：

```text
source/
├── proof/
│   ├── frozen.json             # 227 个跨平台共享插件文件精确 SHA-256
│   ├── inventory.json          # 双平台构建环境（Python 3.12.10 / zlib 1.3.1）与载荷摘要
│   └── source-sha256.json      # 全源码树逐文件哈希清单
└── rust-next/
    ├── core/                   # [Crate 1] dove-engine      -> wasm/engine.wasm + jsx/rust-clock.jsx
    ├── heritage-core/          # [Crate 2] dove-heritage    -> 7通道擦除、晶格几何、8通道故障与内嵌注册表
    ├── crates/
    │   ├── shot-clock/         # [Crate 3] dove-shot-clock  -> #![forbid(unsafe_code)] 时间网格与采样时钟核验
    │   └── preview-size/       # [Crate 4] dove-preview-size-> #![forbid(unsafe_code)] 预览降采样量化与内存预算
    ├── vision-core/            # [Crate 5] dove-vision      -> wasm/vision.wasm（光流/主体/逆深度/轮心/NCC/96MB缓存）
    ├── audio-core/             # [Crate 6] dove-audio       -> wasm/audio.wasm (+simd128)
    │   └── hints/              #           dove_audio_hints -> wasm/audio-hints.wasm（弱拍与跨窗候选评分）
    ├── Dove/                   # 跨平台 CEP 扩展主体（CSXS / HTML / CSS / 55个JS模块 / 20个JSX模块 / 4个WASM / 121张图集）
    ├── inventory/              # 121 项效果 Schema 生成器、4,361 条参数作用域与历史迁移台账
    ├── delivery/               # 双平台确定性离线打包器 bundle.py、受管安装器模板 install.cjs.in 与许可核验
    ├── qa/                     # 离线重建 rebuild.py、check-rust.py、es3.cjs 与 pixel-proof 4K 像素差分工具
    └── native-preview/         # [独立实验，未随面板加载] AEGP C++ SDK 取帧实验模块（不计入交付版性能）
```

### 6 个核心生产 Rust Crates 职责明细

`qa/check-rust.py` 对以下 6 个核心生产包统一执行 `cargo fmt --check`、`cargo test --frozen`、原生与 `wasm32-unknown-unknown` 双目标 `cargo clippy -- -D warnings`：

| Crate 名称与路径 | Rust 版本 / 安全约束 | 规模 | 核心模块与算法职责 |
| :--- | :--- | ---: | :--- |
| **`dove-engine`**<br>`rust-next/core/` | Edition 2024<br>`unwrap_used = "deny"`<br>`expect_used = "deny"` | `11` 文件<br>`1,806` 行 | `clock.rs`（时间窗口与重映射求解）、`recipe.rs`（主强度与通道配方归一）、`draft.rs`（闪白与高光分通道零扩展双卷积草图快览）、`motion.rs`、`pressure.rs`（`2s` 采样有效期与 `45s` 缓存清理冷却控制）、`proof.rs`、`wasm.rs`（ABI 导出）、`bin/emit-clock.rs`（直接编译发射 AE 宿主 `Dove/jsx/rust-clock.jsx`）。 |
| **`dove-heritage`**<br>`rust-next/heritage-core/` | Edition 2021<br>编译期嵌入 `registry.json` | `10` 文件<br>`2,212` 行 | `gradient.rs`（7 通道内容感知 `grad_wipe_map`：相似/明暗/选色/Sobel 轮廓/深度/主体/多带切片 + 3 遍可分离高斯平滑 + 4× 域扭曲有机蠕动 + 色阶拉伸 + Interleaved Gradient Noise 抗色带抖动）、`layout.rs` + `tests/geometry.rs`（Sutherland-Hodgman 半平面裁剪泰森多边形与四叉树递归分割，遍历 `1..99,999` 全部种子零空多边形，最小块占比 `0.4041%`，面积误差 `< 1.34e-15`）、`sort_map.rs`（逐帧亮度排序位移增量表）、`overlay.rs` / `finish51.rs` / `lens51.rs`（8 通道故障互斥与总权重 `2.4` 自动限幅）、`keyframes.rs`、`emblem.rs`。 |
| **`dove-shot-clock`**<br>`rust-next/crates/shot-clock/` | Edition 2024<br>**`unsafe_code = "forbid"`**<br>零第三方依赖 | `4` 文件<br>`401` 行 | 独立的时间线窗口与源素材采样不变量裁决器。`tests/frame_grid.rs` 覆盖 `30,000` 组跨 8 种帧率（`23.976–60 fps`）与非零显示起点（`108000`）的单帧合法边界与越界拒绝（将历史实现的 `3,515` 组边界误判清零）；`tests/sampled.rs` 对齐 `1,108` 组真实 AE 宿主重映射轨迹。 |
| **`dove-preview-size`**<br>`rust-next/crates/preview-size/` | Edition 2024<br>**`unsafe_code = "forbid"`**<br>零第三方依赖 | `3` 文件<br>`248` 行 | 实帧降采样尺寸与 4K 分块内存预算求解器。量化实验证明：相同 `1%` 首档变化在 `120×214` 缩略分辨率下会因像素网格量化放大至 `7.86%`（造成肉眼假突跳），而在优选网格 `135×240` 下为 `0.44%`，与真 4K（`0.51%`）高度一致。该模块同时严禁低清量化值回写宿主工程。 |
| **`dove-vision`**<br>`rust-next/vision-core/` | Edition 2024<br>`unwrap_used = "deny"`<br>`expect_used = "deny"` | `9` 文件<br>`2,280` 行 | `flow.rs`（由粗到精多尺度稠密光流，较 JS 基线快 `5.94×`）、`subject.rs`（多帧主体遮罩 3 帧时域中值去抖、软边桥接保护与欧氏距离场，快 `2.27×`）、`depth.rs`（逆深度 P2–P98 分位数鲁棒归一化与 4 字节对齐时域滤波）、`hub.rs`（轮毂圆心梯度检测器，经 `128 + 160 + 144` 三批封存盲测，P95 定位误差 `1.874–1.99 px`，强拒绝样本 `84/84` 零误触）、`pick.rs`（多尺度归一化互相关 NCC 跨镜头物体锚点匹配，含纹理不足/近画边/多相似目标/尺度超界 5 类明确拒识码）、`opaque.rs`（不透明底片 Alpha 漏底审计）、`cache.rs`（`96 MiB` 硬上限 SHA-256 帧与推理缓存）。 |
| **`dove-audio`**<br>`rust-next/audio-core/` | Edition 2024<br>`unwrap_used = "deny"`<br>`expect_used = "deny"` | `14` 文件<br>`2,847` 行 | `pcm.rs`（零弹窗 WAV / AIFF 16-bit & 浮点立体声解析，支持反相立体声防抵消）、`simd.rs` + `onsets.rs`（WASM `simd128` 加速频谱通量起音检测）、`echo.rs`（混响尾音与真双击鉴别）、`timing.rs` + `precision.rs`（AE `1/30720 s` 渲染队列时基量化补偿、裁剪窗口首个完整采样对齐、静音零虚构拍点保护），以及子模块 `hints/`（独立编译为 `audio-hints.wasm`，负责跨 52+ 连续窗口去重与弱拍候选打分）。 |

*附注：源码树中另含两个不随用户 CEP 面板加载的辅助包——`qa/pixel-proof`（`134` 行，用于离线批量解码比对数千张 4K RGBA PNG 的 SHA-256 差分核验工具）与 `native-preview`（`2,818` 行，基于 `after-effects-sys` 的独立菜单驱动 AEGP 取帧实验模块，其数据绝不混入正式交付版成绩）。*

---

## 3. 4 个 WebAssembly 内核与私有管道工作进程分工

### 真实踩坑记录：为什么不在 CEP 页面里直接 `WebAssembly.instantiate`？

在 `11d4c8f0` 与 `bdbff255` 两轮真机实验中，我们直接撞上了 Adobe CEP 12（CEF 99）的两道限制：
1. CEF 主渲染线程对大体积 WASM 模块的同步编译存在字节上限拦截；
2. 面板 `index.html` 为了杜绝脚本注入与外网泄漏，启用了严格的 Content Security Policy（`default-src 'self'; script-src 'self'; connect-src 'none'`），在不放开高风险 `'wasm-unsafe-eval'` 的前提下，渲染进程页内编译 WASM 会被 CSP 直接拒绝。

在 `53b0ac94` 及最终 `5f5c1dd8` 架构中，我们**没有削弱一行 CSP**，而是利用随包内置的独立纯净 Node 进程（`DoveRust/bin/win/node/node.exe` 或 `DoveRust/bin/mac/node/<arch>/node`），由 `js/rust-client.cjs` 与 `js/vision-client.cjs` 拉起常驻子进程（`rust-worker.cjs`、`vision-worker.cjs`），通过本地私有标准流管道执行全部 WASM 内核。实测同盘 IPC 冷启动至首包中位耗时仅 **`49.0 ms`**，热态 11 包往返中位仅 **`14.8 ms`**。

### 4 个 WASM 内核与编译生成物精确指纹表（`5f5c1dd8`）

| 产物路径 | 来源 Crate | 精确字节数 | 编译配置与内存上限 | SHA-256 指纹 |
| :--- | :--- | ---: | :--- | :--- |
| `Dove/wasm/engine.wasm` | `core` + `heritage-core` + `shot-clock` + `preview-size` | `401,407 B` | `opt-level=3`, `lto="thin"`, `panic="abort"`, `strip="symbols"` | `5c3b0819d43ea435292d6158cc3493382f3441846e7e5ab1e5fd880697d3327d` |
| `Dove/wasm/vision.wasm` | `vision-core`（ABI `10004`） | `107,957 B` | `opt-level=3`, `lto="thin"`, `panic="abort"`, 内部推理缓存上限 `96 MiB` | `01ba79ced272f6b5b388e317814dae55c265256da0d5a8dbc90e127b4a67cdea` |
| `Dove/wasm/audio.wasm` | `audio-core` | `86,908 B` | `+simd128`, `--max-memory=100663296` (`96 MiB`), `lto="thin"`, `strip="symbols"` | `bfef953f12b32998f081ac91c51b333f0d67227b7a0293ab209b4f2daaf5de59` |
| `Dove/wasm/audio-hints.wasm` | `audio-core/hints` (`dove_audio_hints`) | `36,727 B` | 独立 `rustc -O`, `codegen-units=1`, `--max-memory=4194304` (`4 MiB`) | `1faa5f15a717b2a3589f1fdf473021dc5023960d87e51c02476522a41a59210a` |
| `Dove/jsx/rust-clock.jsx` | `core/src/bin/emit-clock.rs` 自动生成 | `12,848 B` | ES3 纯 ASCII 时钟与 `m×r` / `r²` 表达式模板库（`DoveClock.version === 1`） | `e3ec6a9f842b49f2adab6c1aabc5cf171811232e04d88f57a778a2dfdca344d8` |

---

## 4. DirectML 与 Core ML 双平台原生 AI 推理管线

德芙默认以**普通模式**运行（初装关闭丝滑开关，单镜光效或简单转场绝不隐式预热 AI 模型，零显存占用）。只有当用户主动点选 Roto 主体卡片，或为具体实例开启**丝滑模式**时，才按需唤醒平台原生推理守护进程：

```mermaid
flowchart LR
    AE["AE 宿主 capture.jsx<br/>saveFrameToPng + IEND 双稳态核验<br/>黑底预乘 & 32bpc ×10 线性补偿"] -->|"按请求独立临时目录"| VClient["vision-client.cjs<br/>会话/工程代次/取消令牌绑定"]
    VClient --> Cache{"vision.wasm<br/>96 MiB 内容哈希缓存"}
    Cache -->|"同源帧命中 (14.30s → 0.328s)"| Post["vision.wasm 后处理<br/>3帧时域中值去抖 / 软边扩展<br/>欧氏距离场 / P2-P98 逆深度"]
    Cache -->|"未命中新帧"| WinOrMac{"当前操作系统"}
    WinOrMac -->|"Windows x64"| DML["onnxruntime-node (DirectML GPU / CPU)<br/>isnet-general-use.onnx<br/>depth-anything-v2-small.onnx<br/>+ dove-headroom.exe 内存守卫"]
    WinOrMac -->|"macOS 14+ (arm64 / x64)"| CoreML["PeiBaoFlowRoto 原生二进制<br/>Apple Vision 主体分割<br/>Core ML DepthAnythingV2SmallF16"]
    DML --> Post
    CoreML --> Post
    Post -->|"原子重命名发布 PNG 序列"| HostImport["AE 宿主只读校验归属后导入<br/>FootageItem.replace / Track Matte"]
```

### 关键工程细节

1. **按内容去重推理，但绝不折叠时间轴槽位**：在变速或带定格的 24 帧测试序列（含 12 张重复内容帧）中，`vision-core` 按 PNG 字节 SHA-256 对相同画面仅执行 1 次独立神经网络推理（DirectML 命中 `12/24`，主体总耗时 `4,913 → 2,707 ms`，深度 `3,536 → 2,644 ms`），但后续 3 帧时域中值滤波依然严格保留全部 24 个时间位置，绝不漏帧或错移相位。一旦互换中间两帧或跨工程，缓存键立即拒绝复用。
2. **DirectML GPU 与 CPU 后端数值一致性**：当显存吃紧或用户在设置页勾选 CPU 推理时，实测 `144` 张双车序列共 `33,177,600` 个像素点，CPU 与 DirectML 的主体二值阈值跨越差异为 **`0`**（仅 `31` 个边缘过渡点存在 `1` 级 8 位灰阶舍入差），16 位深度图最大差异不超过 **`2 / 65535`**。
3. **339 ms 快速取消与零脏文件覆盖**：推理中途点击面板「取消」，子进程在约 `339 ms` 内安全退出，绝不将半成品 `.tmp` 发布为正式引导图，也不会同名覆盖既有 `analysis` 目录。

---

## 5. 20 个 ExtendScript ES3 宿主模块与事务防串改边界

### 5.1 为什么 CEP 12 `--mixed-context` 曾让离线测试全绿的面板当场死机？

这是我们在 `Dove 5.1` 交接复盘时记录并写入永久回归套件的头号工程教训：
- 当 `CSXS/manifest.xml` 同时开启 `--enable-nodejs` 与 `--mixed-context` 时，页面通过 `<script src="js/bridge.js">` 加载的脚本运行在 `index.html` 所在的扩展根目录 `DoveRust/` 下，此时 Node 全局变量 `__dirname` 指向 `.../CEP/extensions/DoveRust`，而非 `.../DoveRust/js`！
- 离线 Node 单测用 `require('./Dove/js/bridge.js')` 加载时 `__dirname` 恰好在 `js/` 下（单测全绿）；普通浏览器 CDP UI 测试中 `hasNode === false` 跳过了 `require`（UI 测试全绿）；AE `-r` 命令行直接 `$.evalFile('jsx/bootstrap.jsx')` 绕过了 HTML（宿主测试全绿）——唯独真实用户在 AE 窗口点开面板时当场抛 `Cannot find module` 卡死。
- 因此在 `DoveRust` 中，扩展根目录解析统一通过 `cep-env.js` 校验 `window.__adobe_cep__.getSystemPath('extension')`、`location.href` 与目录特征文件，跨进程 Node `Buffer` 显式拷贝至渲染域 `Uint8Array`，并建立了真实 AE 2027 面板全流程上机门禁。

### 5.2 `Dove/jsx/` 20 个宿主模块职责总表（外加 7 个双端共享 ES3 数学模块）

`bootstrap.jsx` 启动时首先用 FNV-1a 校验除缩略图外全部运行时文件的字节完整性（计算出内容指纹 `5f5c1dd8`，缩略图另由封存读取器按 SHA-256 独立校验，防止单张损坏封面拖垮剪辑功能），随后将 **20 个 `Dove/jsx/*` 模块 + 7 个 `Dove/js/*` 零 DOM 共享模块（合计 27 份严格 ES3 脚本）** 注册进隔离命名空间 `$.global.__DoveBuilds["com.local.dove.rust/3.4.0"]`。只要任一模块注册失败，`bootstrap.jsx` 立即从内存快照恢复上一次可用模块集并返回明确行号报错。

| 序号 | 模块路径 | 行数 | 注册槽位 | 核心职责与宿主边界 |
| ---: | :--- | ---: | :--- | :--- |
| 1 | `jsx/bootstrap.jsx` | `104` | `DoveCEPBootstrap` | FNV-1a 运行时文件完整性校验（生成 `5f5c1dd8`）、命名空间隔离与原子快照回滚加载。 |
| 2 | `jsx/vendor/json2.js` | `509` | `DoveJSON` | 针对无原生 `JSON` 对象的 ExtendScript ES3 环境提供安全序列化与反序列化。 |
| 3 | `jsx/cuts.jsx` | `397` | `DoveCuts` | 单/双镜头可见层序、入出点、倒放（`stretch < 0`）可用余量、`scope`（全画面 / 选层及下方）与安全帧窗求解。 |
| 4 | `jsx/capture.jsx` | `584` | `DoveCapture` | `saveFrameToPng` 实帧抓取、PNG `IEND` 块与文件长度双稳态核验、新导入黑底预乘 Alpha 解释与 32 bpc 线性比例标记。 |
| 5 | `jsx/bridge.jsx` | `1,885` | `DoveBridge` | 核心 67 项转场与震动参数 Schema 定义、图层注释元数据（UID / 世代号 / 输入摘要）读写、过期检测与无损清理。 |
| 6 | `jsx/finish51.jsx` | `524` | `DoveFinish51` | 闪光曝光（`±3 EV`）、钟摆微滚（`±25°`）、仅高光色散隔离遮罩与跨镜头物体锚点建议回写保护。 |
| 7 | `jsx/heritage.jsx` | `1,657` | `DoveHeritageWriter` | 5.x 连续运动/光学特效、泰森晶格/四叉树多边形 Mask 图层、8 通道 Classic 混音故障与 Signal 纯 GPU 互斥故障宿主构建器。 |
| 8 | `jsx/stack.jsx` | `798` | `DoveStack` | 独立叠加调整层引擎（`+ 闪白` / `+ 漏光` / `+ 柔光` / `+ 切片` / `+ 柔焦` 及 5.0 曲线切换与 8 款电影氛围叠层）。 |
| 9 | `jsx/rust-clock.jsx` | `84` | `DoveClock` | **由 Rust `emit-clock` 编译生成**。提供显式 `if/else` 保护的主强度时钟、`m×r` 源时间采样与 `r²` 几何开窗表达式模板。 |
| 10 | `jsx/live.jsx` | `3,230` | `DoveLive` | 主力双源/单源连续画面转场引擎：唯一运动基底采样、原片反光保留运动、四层快速闪白、双 `LIGHTEN` 镜像色散、32-bit 浮点原色直通与 `G2(G1(source))` 前驱链式复合。 |
| 11 | `jsx/roto.jsx` | `705` | `DoveRoto` | 双重叠镜头 AI 主体 Roto 转场（`主体先行` / `剪影穿越` / `主体留存` / `遮挡擦除`），支持换主体、改帧长重取图与失败保留旧遮罩。 |
| 12 | `jsx/audio.jsx` | `379` | `DoveAudio` | 合成混音与指定音轨局部窗口零弹窗 AIFF 导出（严格先设实际时长、最后绑目标文件，修复 24 fps 半格舍入）、音源存在性校验与清理。 |
| 13 | `jsx/camera.jsx` | `905` | `DoveCamera` | 17 款 3D 摄像机运镜与景深/深度雾构建器，内置 `buildTransaction` 与 `transaction` 属性级全状态回滚（含空间/时间切线与 `motionBlur`）。 |
| 14 | `jsx/keyframes.jsx` | `651` | `DoveKeyframes` | AE 原生选中关键帧曲线读取、应用、烘焙与移除（兼容多层多属性、分离维度、时间重映射，保护锁层与禁用表达式）。 |
| 15 | `jsx/native-extra33.jsx` | `45` | `DoveNativeExtra33` | 连续源时间分区引擎：`时间切片`（各带取不同真实时刻）、`数据错帧`、`亮度分裂`、`像素拉伸` 与双面透视 `卡片翻转`。 |
| 16 | `jsx/native-style32.jsx` | `379` | `DoveNativeStyle32` | 渐变擦除原生层与色彩深度适配逻辑。 |
| 17 | `jsx/native-particles.jsx` | `201` | `DoveNativeParticles` | 连续源色彩几何碎片与风化微粒适配器（`碎裂飞散`、`风化消散`、`细胞融合` 原型）。 |
| 18 | `jsx/adapter33.jsx` | `758` | `DoveAdapter` | 3.x 连续特效与 Rust 7 通道 `grad_wipe_map` 扁平 GPU `ADBE Gradient Wipe` + `EdgeFront` 发光前缘 + `Dove_` 前缀护栏挂载器。 |
| 19 | `jsx/rust-host.jsx` | `78` | `DoveRustHost` | 宿主侧对 Rust 编译计划、会话令牌与版本契约的校验桥。 |
| 20 | `jsx/host.jsx` | `2,150` | `DoveCEP21` | 顶层 JSON-RPC 事务分发器、单步 `beginUndoGroup`、工程代次与 UID 归属校验、内存缓存分级清理（仅显式二次确认才允许 `ALL_MEMORY_CACHES`）。 |

*同源加载进 ExtendScript 的 7 个 `Dove/js/` 纯 ES3 数学与 Schema 模块：`js/curve-model.js`、`js/heritage.js`、`js/cam-math.js`、`js/shake-math.js`、`js/peak-time.js`、`js/envelope-math.js`、`js/particle-layout32.js`（`20 + 7 = 27` 份脚本全部通过 `node --expose-internals qa/es3.cjs` 零错误验证）。*

---

## 6. 14 支参考片（8,894 帧）C² 曲线结论与核心数学模型

### 6.1 14 支参考视频逐帧运动学统计结论

我们对 14 支汽车与快节奏实拍样片（含 60 fps 兰博基尼 `116.0 BPM`、GR86 `86.9 BPM` 等）全部 **`8,894` 帧**做了顺序解码与切点邻域光流/亮度/高频能量三轨测量，在 **`157` 个真实切点**上得到三条直接决定德芙默认配方的物理参数：

1. **短促对称的发力窗**：中位有效过渡时长仅 **`133.3 ms`**（60 fps 下约 8 帧，30 fps 下约 4–6 帧核心冲顶区，外加柔和起止余韵共 12–16 帧），切点前后能量对称比 **`0.50`**（辅以 `45/55` 缓出惯性拖尾）；
2. **C² 连续速度导数**：进度函数 $P(u)$（$u \in [0, 1]$）在起点 $u=0$ 与终点 $u=1$ 不仅位置连续，一阶速度 $v(u) = P'(u)$ 与二阶加速度均平滑归零，蓄力有方向、冲顶有重量、收尾不撞墙；
3. **光学克制原则**：真实大片几乎不用廉价全屏噪声扭曲，而是靠**沿运动切线方向的快门模糊 + 峰值帧 `0.3–0.6 EV` 柔和曝光呼吸 + 仅作用于高光边缘的红青色散**完成视觉缝合。

### 6.2 首档 `1%` 微调的 $m \times r$ 与 $r^2$ 参数求值模型

设当前主强度滑块值为 $M \in [0, 200]$（支持千分位 `0.001` 精度），实例记录的参考峰值强度为 $M_{\text{peak}}$。在采样与几何限幅域内定义：

$$m = \operatorname{clamp}\left(\frac{M}{100},\, 0,\, 1\right), \qquad r = \operatorname{clamp}\left(\frac{\max(M, M_{\text{peak}})}{100},\, 0,\, 1\right)$$

- **源时间变速插值**：设原片匀速采样时刻为 $t_{\text{linear}}$，完整变速曲线目标采样时刻为 $t_{\text{warped}}$，则实际取帧时刻为：
  $$t_{\text{sample}} = t_{\text{linear}} + (t_{\text{warped}} - t_{\text{linear}}) \cdot (m \cdot r)$$
- **空间开窗与几何位移缩放**：几何尺度偏移量乘 $r^2$，消除低档位（`1%–5%`）在 4K 大画幅下的像素级阶跃突跳；
- **遮罩与瞬时透明度**：保持线性权重单次作用，**严禁重复平方**，确保 $M = 0$ 时逐像素恒等于原片，且 `3% → 6%` 增益严格成比例、`3% → 0% → 3%` 往返无损。

### 6.3 3D 摄像机逆运动学（$R^T$）与希区柯克纵深补偿

在 `cam-math.js`、`shake-math.js` 与 `camera.jsx` 中：
- 摄像机与三轴立体震动球的姿态旋转采用欧拉复合矩阵 $R = R_z(\psi) R_y(\theta) R_x(\phi)$。当把摄像机空间冲击向量投影回图层空间或单平面 2.5D 视差空间时，严格按正交逆矩阵 $R^T$ 解算位移与视角偏转（`sk01–sm52` 六组实机核验 `2,268` 个时刻、`13,176` 个标量，与 AE 原生 3D 变换最大误差仅 `5.68e-13`，画面位移误差 `≤ 0.048 px`）。
- **希区柯克变焦（Dolly Zoom）**：保持主体所在基准焦平面画面占比恒定，同步反向联立摄像机物距 $Z(t)$ 与焦距 $f(t)$（满足 $Z(t) / f(t) = Z_0 / f_0$），使主体稳立不动而远近背景产生真实的透视拉伸（对未开启主体/深度分层的纯平面图层，面板会明确提示需开启分层或选择「仅本次分层」，杜绝旧版拉滑块无画面变化的假成功）。
- **子帧防露边倍率**：对任意位移、滚转与俯仰组合，在包含子帧快门积分（Motion Blur）的全周期内解析求取四角外接包络，自动驱动 `ADBE Tile` 镜像补边倍率，确保开关震动或高速甩镜全程 `0` 黑边残留。

### 6.4 音频 `1/30720 秒` 队列时钟与零帧偏差锁拍

在 `08bc943c` 跨八种帧率的音频导出探针（`film-clock-01..05`）中，我们定位到了 AE 渲染队列的一个底层时基细节：**AE 内部音频队列使用 `1/30720 秒` 作为时间栅格**；如果先为 `RenderQueueItem` 指定输出 AIFF 文件路径、再修改时间起点与时长，`24 fps` 下 `245768 / 30720` 秒的片段会被宿主静默截成 `245767.5 / 30720`，导致跨窗口首采样偏移 1 格（`96` 组测试仅命中 `55/96`）。

`jsx/audio.jsx` 与 Rust `audio-core/src/timing.rs` 联合采用两步修正：
1. 宿主队列严格**先写入精确时间起点与实际时长，最后一步再绑定目标输出文件**，八种帧率 `96` 组窗口采样对齐率从 `55/96` 提升至 **`96/96`**（8 窗 48 kHz 16-bit AIFF 有效 PCM 逐样本一致）；
2. 时间尺将**当前指针、画面物理剪口（如 `F410`）、音频检出候选拍（如 `F417`）、手动偏移（`-1 / 0 / +1` 帧）与视觉发力峰**完全解耦呈现——剪口与鼓点冲突时保留两者，只平移转场发力节奏而不偷挪用户的素材剪口；静音片段返回零候选并留在指针处，绝不虚构节拍。

---

## 7. 确定性离线重建与 4K 像素差分回归方法

### 7.1 无宿主离线 WASM 与时钟脚本重建

`qa/rebuild.py` 设计为纯离线验证器（强制 `CARGO_NET_OFFLINE=true`、`CARGO_INCREMENTAL=0`）：
1. **剥离一切开发者本机路径**：自动向编译器注入 `--remap-path-prefix={dev}=dove`、`--remap-path-prefix={cargo}=cargo` 与 `--remap-path-prefix={target}=target`；
2. **二进制隐私字节扫描（`require_portable`）**：对编译产出的每一份 `.wasm` 做原始字节扫描，一旦检出 `\Users\`、`/Users/`、`/home/`、盘符路径 `X:\*.rs` 或 `.cargo/registry/src` 立即判定构建失败（历史 `ecb82ae2` 曾借此抓出并清除了 `engine.wasm` 内残留的 `512 B` 本机路径字符串）；
3. **五件套逐字节一致性证明**：在全新空目录重编 `wasm/engine.wasm`、`wasm/vision.wasm`、`wasm/audio.wasm`、`wasm/audio-hints.wasm` 与 `jsx/rust-clock.jsx`，并与 `Dove/` 目录内已封存产物逐字节比对 SHA-256（无论源码放在纯英文目录还是含中文路径的目录，五件套输出哈希 100% 相同）。

### 7.2 确定性双平台发布打包（`delivery/bundle.py`）

构建双平台安装包（Release 资产文件名 `Dove-Windows-x64.zip` 与 `Dove-macOS.zip`）时，`bundle.py` 固定全部非确定性元数据：
- 统一 ZIP 条目时间戳 `(2026, 12, 19, 0, 0, 0)`、字典序路径排列、`ZIP_DEFLATED` 压缩级别 `5`；
- 显式写入 Unix `create_system = 3` 与 `external_attr`（macOS `.command`、`PeiBaoFlowRoto`、双架构 `node` 固定 `0o755`，其余文件固定 `0o644`）；
- 连续构建两次直接比对整包 `.zip` 的 SHA-256，要求压缩包本身逐字节全等。

### 7.3 `dove-pixel-proof` 4K 像素差分回归准则

所有画面改动均不靠肉眼主观猜测放行，而是由 `qa/pixel-proof` 与 `qa/film-inspect.cjs` 解码真实 AE 导出的 4K（`2160×3840`）无损 PNG 序列做四项硬断言：
1. **归零恒等断言**：主强度设为 `0%` 以及移除实例后，导出的 4K RGBA 像素摘要必须与未加效果的同源原片 **逐字节相等（误差 = `0`）**；
2. **窗外零污染断言**：在《过弯》（`1,016` 帧，4 处效果共 `48` 帧）与《夜行》（`1,000` 帧，10 处效果共 `120` 帧）整片回归中，效果窗口外的 `968` 帧与 `880` 帧必须与原片 `100%` 同哈希，且不得新增相邻整帧重复、全黑帧或 Alpha 缺口；
3. **单调无死档断言**：在 `0..100%` 全 101 档扫描与 11 次乱序复位测试中，相邻档位无死档、乱序回到同一数值必须产出完全相同的 SHA-256 图像；
4. **不透明底片满 Alpha 断言**：除明确设计为抠除背景的 `主体抠像`（`roto-cutout`）外，其余 120 款效果在标准不透明底片上的输出 Alpha 必须全幅保持满值（`255 / 65535 / 1.0`），绝不允许因滤镜裁边或通道枚举错误漏出透明黑洞。
