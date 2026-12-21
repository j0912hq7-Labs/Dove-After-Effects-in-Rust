<div align="center">
  <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/"><img width="100%" src="docs/cover.svg" alt="极致丝滑的AE插件-Dove德芙"></a>

  <br><br>

  <p><em>「指针停在哪一帧，力就落在哪一帧。光打下来，车还在跑。手一松，预览、时间线和成片是同一幅画。」</em></p>

  <p>
    <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/Dove-Windows-x64.zip"><img height="42" src="docs/nav-0.svg" alt="Windows 下载"></a>&nbsp;
    <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/Dove-macOS.zip"><img height="42" src="docs/nav-1.svg" alt="macOS 下载"></a>&nbsp;
    <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/"><img height="42" src="docs/nav-2.svg" alt="互动演示官网"></a>&nbsp;
    <a href="source/rust-next"><img height="42" src="docs/nav-3.svg" alt="浏览 Rust 源码"></a>&nbsp;
    <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new?template=zh.yml"><img height="42" src="docs/nav-4.svg" alt="提交问题反馈"></a>
  </p>

  <p>
    <a href="INSTALL.md">安装与版本回退指南</a> ·
    <a href="EFFECTS.md">121 款效果全量参数名录</a> ·
    <a href="ARCHITECTURE.md">Rust 五层深度架构</a> ·
    <a href="NOTICE.md">第三方依赖与许可声明</a> ·
    <a href="SHA256SUMS.txt">SHA-256 校验清单</a>
  </p>
</div>

---

## 为什么我们要用 Rust 重写一个 After Effects 插件？

我剪汽车片和快节奏音乐短片时，最常做的动作只有几步：把车轮掠过画面的那一帧对准鼓点，点一次「闪白」，光在这一帧冲到最亮，车轮继续往前转；再点一次「+ 柔光」，只往上叠一层柔光；选回闪白，把主强度从 `100` 慢慢拉回 `5`，按住看原片，松手回到同一帧；明天重开工程，依然能选中它、换效果、接着调。

听起来理所应当，但用 JavaScript + ExtendScript 堆出来的几代旧实现（2.8.5 → 3.x → 5.0 → 5.1 初稿），放进真实的 4K 竖屏工程（`2160×3840`、`29.97 fps`、47 层、显示起点 `108000`）逐帧挑错时，接连撞上宿主底层的硬墙：

- 面板后台每 5 秒发一次 `evalScript('heartbeat')` 扫合成算切点，每次都强行抢占 AE 主线程，把正在播放的绿色 RAM 预览拦腰打断；
- 旧版「丝滑模式」偷懒抓切点前后 2 张半分辨率静帧插值，以 `68%–100%` 不透明度盖在运动视频上——常速一眼看过去好像挺顺，按单帧推时间线，飞驰的车轮在切口处硬生生定格了 3 帧；
- 第 61 帧「亮部先行」把主强度拉回 `0%`，画面和原片比居然还差 `8,294,386` 个像素；第 59 帧变速倒放镜头，窗外叠出了两条白车顶；
- 刚把主强度从 `0` 推到第一格 `1%`，参数曲线已经跳了满档的十分之一，想只加一点光根本刹不住；
- 在 AE 2027 的 CEP 12 `--mixed-context` 环境下，HTML `<script>` 里的 `__dirname` 指向扩展根目录而非 `js/` 子目录，一行 `require('./png-codec.cjs')` 就能让离线单测全绿的面板在真机里当场卡死在「连接中…」。

所以在 **`极致丝滑的AE插件-Dove德芙`（`v3.4.0-5f5c1dd8`，扩展标识 `com.local.dove.rust`）** 中，我们没有往旧脚本上继续打补丁，而是划清了边界：**After Effects 继续保有原生时间线、可编辑图层和单步撤销栈；其余所有要求绝对确定性的环节——时间网格与切口求解、参数包络与 AE 表达式编译、7 通道内容感知擦除贴图、多尺度稠密光流、音频采样时钟锁拍、预览尺寸量化与九元组回执校验——全部迁入 6 个 Rust Crate，编译为 4 个确定性 WebAssembly 内核与 1 份 Rust 生成的时钟脚本 `rust-clock.jsx`。**

每一张卡片都回到真实 AE 2027 里逐帧重拍核验：满档有重量，首档 `1%` 有分寸，`0%` 归零逐像素回到原片。

---

## 双平台发行版下载与 3 步无损安装

当前正式发布标签为 **`v3.4.0-5f5c1dd8`**（内部兼容号 `3.4.0`，启动表内容指纹 `5f5c1dd8`，支持 **Adobe After Effects 2022–2027**）。所有安装包均内置所需 Node 运行时与推理组件，**无需另装 Node/Python，无需联网下载模型权重，与本机已有的旧版德芙无损并存**。

| 发行资产 | 适用平台与内置运行时 | 精确大小 | 直接下载 |
| :--- | :--- | ---: | :---: |
| **Windows x64 完整安装包**<br>`Dove-Windows-x64.zip` | **Windows 10 / 11 x64**<br>含 `227` 项共享组件 + `38` 项 Windows 运行时（随包 Node、ONNX Runtime DirectML GPU、`dove-headroom.exe`、IS-Net 抠像与 Depth Anything V2 模型）及 `.cmd` 受管安装器 | `411,219,946 B`<br>*(392.17 MiB)* | [**下载 Windows 版 ↓**](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/Dove-Windows-x64.zip) |
| **macOS 双架构完整安装包**<br>`Dove-macOS.zip` | **macOS Apple 芯片 (`arm64`) & Intel (`x64`)**<br>含 `227` 项共享组件 + `7` 项双架构运行时（原生 `arm64`/`x64` Node、`PeiBaoFlowRoto` Apple Vision 与 Core ML 深度模型，Roto/深度需 macOS 14+）及 `0755` `.command` 安装器 | `212,455,045 B`<br>*(202.61 MiB)* | [**下载 macOS 版 ↓**](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/Dove-macOS.zip) |
| **源码及离线验收工具包**<br>`DoveRust-5f5c1dd8-.zip` | **跨平台离线源码与复现套件**<br>含 `1,081` 份完整源码（`rust-next/`）、离线 WASM 重建与 ES3 审计脚本（`qa/`）、构建指纹证据（`proof/`） | `97,335,939 B`<br>*(92.83 MiB)* | [**下载源码套件 ↓**](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip) |

### 3 步无损安装

1. **退出宿主并完整解压**：保存工程，完全退出 After Effects 与 `aerender` 后台进程。Windows 请将压缩包完整解压到本地普通短路径（预留 `600 MB` 空间）；macOS 请使用**访达（Finder）归档实用工具**完整解压（预留 `450 MB` 空间，保留 `.command` 与原生二进制的 `0755` 执行权限）。**请保留整个解压目录以备升级与回退，不要手工把 `DoveRust` 直接拖进 CEP 扩展目录。**
2. **先校验、再安装**：在解压目录中先运行 **`校验文件.cmd`**（macOS 为 **`校验文件.command`**）逐文件核对 SHA-256 清单；通过后运行 **`安装或升级.cmd`**（macOS 为 **`安装或升级.command`**），确认终端打印内容号 `5f5c1dd8` 与 `安装成功`。
3. **打开面板验证**：启动 After Effects，在 `首选项 → 脚本和表达式` 中确认开启「允许脚本写入文件和访问网络」，随后点击顶部菜单 **`窗口 → 扩展 → 德芙 Dove Rust`**。（若未开启过 CEP 未签名扩展加载开关 `PlayerDebugMode=1`，以及需要了解升级、一键回退、停用与恢复流程，请参阅完整 **[INSTALL.md](INSTALL.md)**。）

<details>
<summary><strong>展开查看精确字节数、SHA-256 指纹与 <code>python verify.py</code> 离线核验步骤</strong></summary>

<br>

你可以将本仓库根目录（或 Release 页面同名附带）的 [`SHA256SUMS.txt`](SHA256SUMS.txt) 与零依赖校验脚本 [`verify.py`](verify.py) 放入下载目录，一次核验外部压缩包指纹、包内全部文件哈希清单以及 macOS 可执行权限位（`0755`）：

```text
14f44bf912f884cef7a9d50831c4284b6fe4977c53da9e0a5f76e3648d8adced  Dove-Windows-x64.zip     (411,219,946 B)
22131a7e1d30c72515732a2ce7bbc42369bc582b0fefd31aa56250a0123ca92f  Dove-macOS.zip           (212,455,045 B)
01b600f23695bf0b2b0427c38062d6d7a94f8b6d3b1c8a4d6a8144763fa605dc  DoveRust-5f5c1dd8-.zip   (97,335,939 B)
```

```bash
# 使用 Python 3.8+ 零依赖脚本一键校验（自动检查外部 SHA-256、包内 SHA256SUMS.txt 与 macOS 0755 权限位）
python verify.py --dir .

# 或使用操作系统自带工具单独核对单个压缩包：
# Windows PowerShell / CMD:
certutil -hashfile "Dove-Windows-x64.zip" SHA256

# macOS / Linux:
shasum -a 256 "Dove-macOS.zip"
```

</details>

---

## 在线 WebGL2 实时放映台与 AE 2027 真机界面

`DoveRust (v3.4.0-5f5c1dd8)` 的界面遵循 `DoveRust/css/atelier.css` 的单一克制铁律——***"Only the wordmark, active tool, playhead and the movie carry colour."*** 全界面锁定冷冽的纯钛黑与拉丝石墨色阶（`--well: #101012` → `--back: #17171a` → `--card: #1d1d20` → `--panel: #222225`，发丝分隔线 `--hair: #353538`），冷银白读数（`#f1f0ee / #cfced1`）全部开启等宽数字对齐（`tabular-nums`）；香槟暖金（`--key: #e8bc82`）**仅**赋予原装手写体 `Dove` 字标、时间轴播放头、当前激活开关与剪辑画面本身。整套样式严守 CEP Chromium 99 兼容红线（零 `:has()`、零 `@container`、零 `backdrop-filter`），从 `330 px` 侧边窄停靠到双栏宽屏零溢出、零演示空壳。

> **免装 AE，浏览器即刻实操 60/120fps 实时着色器与 1:1 Atelier 面板**：打开 **[互动演示官网 ↗](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/)**，首屏直接搭载 **60/120fps WebGL2 GLSL 实时 GPU 放映台**（还原 `亮部先行`、`通透闪白`、`双 LIGHTEN 空间色散`、`7 通道渐变擦除 + EdgeFront 暖金前缘`、`时间切片`、`旋度液态流动`、`3D 冲击推镜`、`希区柯克深度视差变焦` 8 套物理着色器与 Motion-Tile 镜像补边）与 **1:1 可交互在线 Atelier 停靠面板**——拨动三轴震动 / C² 丝滑曲线 / 零帧锁拍真开关，拖动遵循 `m×r` 与 `r²` 首档微调定律的参数滑轨，按住瞬切纯净原片，同屏联动动态 SVG 物理机制解剖台、**AE 2027 同帧 `0% / 25% / 100%` 像素 A/B 擦除对比器**与 **121 款效果 1,452 帧实拍预览墙**。

<p align="center">
  <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#compare">
    <img width="100%" src="docs/media/ui/ae2027-live-workspace.png" alt="Adobe After Effects 2027 实机工作区与已连接态德芙 Dove Rust (5f5c1dd8) 停靠面板">
  </a>
</p>

| AE 2027 实机时间轴与受管单步事务图层 | Atelier 转场主库（104 款实时检索 · `AE 2027 · 已连接`） |
| :---: | :---: |
| <img width="100%" src="docs/media/ui/ae2027-live-timeline.png" alt="AE 2027 实机时间轴与德芙图层结构"> | <img width="100%" src="docs/media/ui/ui-library.png" alt="德芙 Dove Rust (5f5c1dd8) 已连接态转场主库"> |
| **精细参数调节台、三轴立体方向球与锁拍尺** | **3D 摄像机空间运镜库（17 款景深与逆矩阵姿态运镜）** |
| <img width="100%" src="docs/media/ui/ui-adjust.png" alt="德芙 Dove Rust 参数精调与三轴震动方向球"> | <img width="100%" src="docs/media/ui/ui-camera.png" alt="德芙 Dove Rust 3D 摄像机空间运镜库"> |
| **C² 分段单调三次曲线与 AE 原生关键帧双向读写** | **宿主连接诊断与 `dove-headroom` 内存水位守卫** |
| <img width="100%" src="docs/media/ui/ui-curves.png" alt="德芙 Dove Rust C² 速度曲线与原生关键帧联动"> | <img width="100%" src="docs/media/ui/ui-settings.png" alt="德芙 Dove Rust 宿主连接与内存守护设置页"> |

<details>
<summary><strong>展开查看 <code>330 px</code> AE 侧边窄停靠实机自适应布局（<code>ui-narrow-330.png</code>）</strong></summary>

<br>

<p align="center">
  <img width="360" src="docs/media/ui/ui-narrow-330.png" alt="德芙 Dove Rust 330px 侧边窄停靠连接态面板">
</p>

</details>

---

## 从行业标杆借鉴，到用 Rust 彻底重写的硬核突破

### 我们向谁学习，又拆解了什么真实样本？

好工具不是凭空关门造出来的。德芙在设计之初就明确对标了行业里最值得尊敬的四类标杆，并用实拍帧数据校准手感：

- **时间线直觉致敬 JerryFlow**：播放头停在哪里，发力峰值就落在哪里，省去翻找预设文件夹、手拉调整层与对齐关键帧的繁琐步骤；
- **电影光学精度对标 Boris FX Sapphire / Continuum (BCC)**：高光阈值辉光、宽银幕横向拉丝耀斑、边缘光学色散与柔和曝光呼吸，拒绝一刀切的全屏炸白；
- **节奏操控看齐 Flow**：直观的贝塞尔速度曲线编辑，并进一步打通自由多点包络（≤128 点、支持负值与超调回弹）以及 AE `timeRemap` 时间重映射曲线互读；
- **程序化置换吸收 gl-transitions**：借鉴多通道归一化进度场思想，将其升级为由 Rust SIMD 离线生成的 7 通道内容感知梯度贴图；
- **14 支顶级汽车与 MV 样片逐帧物理拆解**：我们对 14 支高完成度汽车与音乐剪辑参考片做了单次顺序解码，逐帧分析 **`8,894` 帧**、定位 **`157` 个真实切点**，输出了 157 张 ±10 帧接触表与三轨速度导数图。数据揭示了一个反常识的事实：**顶级丝滑剪辑的中位转场窗口只有 `133.3 ms`（60 fps 下约 8 帧），切点前后对称占比 `0.50`**——高手几乎不用重度湍流和鱼眼畸变，真正的丝滑感来自 **C² 连续速度导数 + 方向/径向动态模糊 + 柔和曝光呼吸 + 克制的高光边缘红青分离**。

<p align="center">
  <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#physics">
    <img width="100%" src="docs/motion-principles.svg" alt="德芙四大动态物理机制：亮部先行高光波前 · 双 LIGHTEN 空间色彩分离 · C² 133.3ms 连续速度曲线与 m×r 首档微调 · 零帧偏差音频重拍锁拍">
  </a>
</p>

### 用 Rust 从底层重写并攻克的 8 大 AE 插件业界顽疾

在把上述物理规律落进 After Effects 时，我们用 Rust 核心与 30 余轮 4K 逐帧回归测试，把长期困扰 AE 脚本插件的 8 个底层顽疾逐一连根拔除：

#### ① 彻底消灭「2 帧静态图盖视频」造成的伪丝滑定格卡屏
早期版本（如 5.0 的 `Silk 16x`）为了省算力，只抓取切点前后 2 张半分辨率静态 PNG 做插值，再以 `68%–100%` 不透明度盖在运动视频上方。结果一旦镜头里有高速转动的车轮或横移街景，切点处画面直接定格卡死。重写后我们**彻底废除静态图盖层**：普通模式 100% 跑在连续运动的原视频轨道上；开启丝滑模式时，`vision.wasm` 与原生推理进程对完整帧窗口逐帧计算动态光流、主体距离场与深度视差来引导过渡。35 张普通卡 4K 归零对照从旧版的 `16/80` 提升至满额全通过，连续两帧绝不出现原片在动而成片静止的假帧。

#### ② 解决倒放与变速素材下「车顶双影」重影
在 `ae405` 第 59 帧变速倒放镜头实测中，即便 2,184 个合成时间读数看似正确，画面窗外仍叠出了两条错位的白车顶。根因是旧表达式先读取了原层 `timeRemap` 再叠加转场时间偏移，且一侧残留了两份不同步的运动基底。我们在独立无 `unsafe` 的 Rust Crate `dove-shot-clock` 与生成的 `rust-clock.jsx` 中重构了采样次序：**先在每侧真实有效剪裁域内解算目标取帧时刻，再经单调有界映射求原层 `timeRemap` 值，每侧严格只保留唯一一份运动基底，生成的画面副本强制静音（`audioEnabled = false`）**。经真实宿主 `1,108 × 2` 组输入（默认 `2,016` 个与调节 `6,340` 个源时刻）交叉回读，最大绝对时间误差 **`< 3.01e-12 s`**；即使倒放首键恰好等于素材总时长，前后与子帧亦零越界、零双影。

#### ③ 首档 `1%` 精细微调数学重构（`m×r` 变速偏移与 `r²` 几何缩放）
很多插件主强度从 `0` 推到 `1%` 的第一格就猛跳一截，35 张核心卡在旧版中有 14 张首档变化超过满档的十分之一。我们在 Rust 时钟编译器 `emit-clock` 中引入双归一化变量：记当前归一化强度为 $m \in [0, 1]$，当前强度与目标峰值的较大者为 $r = \max(m, m_{\text{peak}}) \in [0, 1]$。**正常到变速取帧按 $m \times r$ 插值，开窗与空间几何形变乘 $r^2$，而线性窗口遮罩与瞬时透明度严格单次作用、绝不重复平方。** 在 4K（`2160×3840`）全部 `0..100%` 共 101 档逐帧实拍核验中：
- **画中画**第 61 帧首档 `1%` 全幅 RGB 平均绝对差从 **`9.91` 降至 `0.45`**（`0.4458`，满档 `73.6900`）；
- **时间切片**第 61 帧首档 `1%` 全幅 RGB 平均绝对差从 **`48.56` 降至 `1.01`**（`1.0133`，满档 `57.2441`）；
- 首档超过满档 10% 的突跳卡从 **`14 张清零为 0 张`**，乱序调回同值 100% 出同一幅像素。

#### ④ 攻克 ExtendScript 左结合三元运算符陷阱与 4K `setValue` 越界崩盘
Adobe ExtendScript 基于 1999 年的 ES3 方言实现，藏着一个极易踩中的解析器陷阱：**嵌套条件三元运算符呈反直觉的左结合**。在 `03b9e0b5` 真机探针（`window20/native.jsonl`）中，一条真分支本应返回 `-100` 的未加括号条件式直接算出了 `+100`，导致 `wa04` 第 59 帧底层覆盖率从 `100%` 跌至 `47.537687%`。与此同时，4K 画幅下在 `ADBE Tile(240, 240)` 膨胀层（像素面积放大 `5.76×`）上堆叠重度模糊或越界 `setValue`，会直接触发 AE `PF_Cmd_SMART_PRE_RENDER`（`max_result_rect 25::237`）报错退出。我们用两条硬规则封死这类故障：
1. 所有核心时钟与通道表达式改由 Rust `emit-clock` 编译输出显式 `if / else` 与全括号算式，并用 Node 内置 Acorn `ecmaVersion: 3` 静态门禁（`qa/es3.cjs`）强制拦截保留字、未分组连续三元及 20 种慢速 CPU 特效；
2. 模糊与光学畸变统一移至 `1×` 合成画幅控制层，`spin-vortex` 单帧渲染耗时从 `933 ms → 158 ms`（`5.9×`），`zoom-pull` 从 `558 ms → 119 ms`（`4.7×`）。

#### ⑤ 32-bit float HDR 原色与负色域保护（最大 RGB 误差 `< 2.38e-7`）
在 32 bpc 线性浮点工程中，AE 的 `saveFrameToPng` 会将线性白 `1.0` 按约 `0.1` 比例压入 16 位 PNG，并直接截断超白高光（如 `[3.0, 2.48, 1.84]`）与负色域（`[-0.25, -0.205, -0.15]`）。旧版走静态过渡合成时会把 HDR 高光全部削平在 `1.0`。我们建立了原色浮点直通预合成与单次黑底预乘 Alpha 交接管线：在 `03b9e0b5` 真机 32 bpc 实测（`gwc01` / `gwa02`，共 `109` 份回执、`40` 组超白与负值浮点采样点）中，越界截断通道 **`0` 个**，**RGB 最大浮点偏离仅 `2.384e-7`（`< 2.38e-7`），Alpha 最大偏离 `2.98e-8`**，归零与移除后逐比特完全恢复。

#### ⑥ 双 `LIGHTEN` 兄弟层镜像空间色彩分离
传统脚本常用 `ADBE Channel Blur` 做原地通道模糊（画面发灰发糊），或在单层上错误设置 `ADBE Shift Channels` 枚举（旧版误填枚举 `5` 导致高光异常发白，正确关闭通道应为 `Full Off = 10`）。德芙改用 `chroma_r` 与 `chroma_b` **双 `BlendingMode.LIGHTEN` 兄弟调整层**：每层先经 `ADBE Tile` 镜像扩边防黑边，再施加反向亚像素 `ADBE Geometry2` 位移与可选 `ADBE Optics Compensation` 高光边缘色散，最后用 `Shift Channels (Full Off = 10)` 严格隔离纯红与纯蓝分量——中心主体保持锐利原色，高光边缘析出干净的电影棱镜色散。

#### ⑦ 零 5 秒后台心跳轮询，绝不打断 AE RAM 预览
彻底删除后台定时 `evalScript` 轮询。面板仅在冷启动尚未连接宿主时执行最多三次轻量退避握手（`1.2s / 2.5s / 4.5s`），一旦连上或收到 `inspect` 回执立刻停表，日常待机与 RAM 预览期间宿主脚本通信为 **`0`**。同时，针对实测 `u01` 发现「临时修改 `comp.resolutionFactor` 取预览帧再改回原值，仍会污染并吞掉 AE 一步 Undo 历史」的宿主机制，我们严禁在观察与快览路径中偷改合成倍率。

#### ⑧ 单操作人独占锁 + 工程世代号与实例 UID 防串改
AE 所有扩展共享同一个单线程 ExtendScript 引擎。过去连点三个同名「闪白」或快速拖滑块切图层时，迟到的旧回执会把新卡片的强度 `27` 错写成旧卡片的 `84`。现在每一次跨桥请求都携带**九元组身份票据**（`构建内容号`、`会话 ID`、`工程代次 epoch`、`合成 ID`、`源层签名`、`实例唯一 UID`、`参数序号`、`目标帧`、`输入 SHA-256`）：
- `inFlight` 单操作者互斥锁保证同一时刻绝不并发写宿主；
- 按住滑块连续拖动 30 秒（`972` 次输入），面板走 WASM 实时草图（中位 `12.2 ms`），宿主 **`0` 次中间提交**，松手精确落 **`1` 次提交**与 **`1` 步原生 Undo**，按 `Esc` 或拖回起点 **`0` 历史残留**；
- 遇到 `UNKNOWN_RECEIPT` 超时**严禁自动重发写入**，必须先只读回查宿主图层、UID 与属性状态，确认未执行或仅续接未完成只读步骤，杜绝重复建层与误删共享素材。

---

## 五层技术架构

<p align="center">
  <a href="ARCHITECTURE.md">
    <img width="100%" src="docs/architecture.svg" alt="极致丝滑的AE插件-Dove德芙 五层动态脉冲技术架构图">
  </a>
</p>

整套系统自上而下分为职责严格隔离的五层（详见 **[ARCHITECTURE.md](ARCHITECTURE.md)**）：

1. **L1 · Atelier 专业交互面板（CEP 11/12 · Chromium 99 安全 UI）**
   `Dove/index.html` 与 `camera.html` 提供转场库、3D 运镜库、精细调节台、C² 曲线编辑器与系统诊断页。面板 CSP 锁定 `connect-src 'none'`，全程零外网请求；通过随包独立 Node 工作进程经私有管道驱动 Rust/WASM，绕开 CEF 页内同步编译大模块限制而不降低安全策略。
2. **L2 · Rust 确定性计算内核（6 个核心 Crate → 4 个 WASM 内核 + `rust-clock.jsx`）**
   核心编译开启 `lto = "thin"`、`codegen-units = 1`、`strip = "symbols"`，并通过 `clippy::unwrap_used = "deny"` 与 `expect_used = "deny"` 门禁：
   - **`dove-engine` (`core/`, 1,806 行)** → 编译为 **`wasm/engine.wasm`**（`401,407 B`）及独立生成器导出的 **`jsx/rust-clock.jsx`**（`12,848 B`）：统一调度时间计划、配方求值、闪白分通道草图快览与压力保护；
   - **`dove-heritage` (`heritage-core/`, 2,212 行 + 内嵌 `registry.json`)** → 编入 `engine.wasm`：提供 7 通道内容感知渐变贴图（`gradient.rs`）、泰森多边形/四叉树几何分割（`layout.rs`，遍历 `99,999` 个随机种子验证零空多边形）、逐帧亮度排序位移表（`sort_map.rs`）与 8 通道故障互斥求解器；
   - **`dove-shot-clock` (`crates/shot-clock/`, `#![forbid(unsafe_code)]`, 401 行)** → 编入 `engine.wasm`：单帧时间网格合法性裁决与 `m×r` / `r²` 采样曲线核验；
   - **`dove-preview-size` (`crates/preview-size/`, `#![forbid(unsafe_code)]`, 248 行)** → 编入 `engine.wasm`：低清实帧预览尺寸量化误差控制（消除 `120×214` 下 `7.86%` 的首档假跳变，锁定与 4K `0.51%` 对齐的安全网格）与 4K 分块内存预算校验；
   - **`dove-vision` (`vision-core/`, 2,280 行)** → 编译为 **`wasm/vision.wasm`**（`107,957 B`）：多尺度稠密光流、主体遮罩 3 帧时域中值去抖与距离变换、逆深度 P2–P98 归一化、轮毂轴心检测（盲测 P95 `1.87–1.99 px`）、多尺度 NCC 物体锚点匹配与 `96 MiB` 上限内容寻址缓存；
   - **`dove-audio` (`audio-core/`, 2,847 行)** → 编译为 **`wasm/audio.wasm`**（`86,908 B`，启用 `+simd128`）与 **`wasm/audio-hints.wasm`**（`36,727 B`）：WAV/AIFF 解码、SIMD 频谱通量起音检测、回声抑制、AE `1/30720 秒` 队列采样格补偿与多窗口弱拍候选评分。
3. **L3 · 双平台常驻原生 AI 推理守护进程**
   - **Windows x64**：随包 `node.exe` + `onnxruntime-node` **DirectML GPU** 后端常驻加载 `isnet-general-use.onnx`（主体分割）与 `depth-anything-v2-small.onnx`（单目深度），配合 `dove-headroom.exe` 实时探测系统物理内存与提交余量；显存受限时可一键切回 CPU 后端（与 DirectML 二值主体跨阈值差异为 `0`，16 位深度最大差异仅 `2 / 65535`）。
   - **macOS (`arm64` & `x64`)**：随包双架构 Node 调度原生可执行助手 `PeiBaoFlowRoto`，调用 macOS 14+ **Apple Vision** 框架与 **Core ML**（`DepthAnythingV2SmallF16.mlpackage`）完成硬件加速推理。
4. **L4 · 双端共享数学与九元组事务票据层**
   `curve-model.js`、`cam-math.js`、`shake-math.js`、`peak-time.js`、`envelope-math.js` 等 7 个零 DOM 纯数学模块由 CEP 前端与 ExtendScript 宿主双端同源加载，保证面板 Canvas 交互球/示波器与 AE 最终渲染帧遵循同一套 $R = R_z R_y R_x$ 摄像机逆矩阵 $R^T$ 与单调 Hermite 包络。
5. **L5 · After Effects 2022–2027 严格 ES3 薄桥宿主（`Dove/jsx/` 20 个模块）**
   启动时由 `bootstrap.jsx` 逐文件校验 FNV-1a 内容签名表（得出 `5f5c1dd8`），挂载至私有命名空间 `$.global.__DoveBuilds["com.local.dove.rust/3.4.0"]`。所有内置特效统一使用 `matchName` 跨语言寻址（中/英/日版 AE 通用），自带 `Dove_` 效果命名前缀护栏（严禁触碰用户图层原有的 `渐变擦除` 或手写关键帧），并在建层失败时由 `buildTransaction` 逆序回滚至原始图层拓扑。

---

## 121 款实机效果全景

当前正式版共交付 **121 款经 AE 2027 实机逐帧采样的效果（104 款转场 / 光效 / 质感 / Roto / 故障 + 17 款 3D 摄像机运镜）**，每一款均配有 `12` 帧实拍雪碧图（合计 **`1,452` 帧**真实渲染画面）。

> 完整 121 款效果的中文名、唯一 ID、兼容别名、宿主机制与全部可调参数范围，请查阅 **[EFFECTS.md](EFFECTS.md)**，或打开 **[互动演示官网 121 效果墙 ↗](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#effects)** 悬停逐帧预览。

| 分类（与官网筛选组 1:1 对齐） | 数量 | 核心宿主机制 | 代表旗舰卡片 |
| :--- | ---: | :--- | :--- |
| **一、内容衔接**<br>(`blend`) | **19 款** | Rust SIMD 7 通道梯度贴图 + 纯 GPU `ADBE Gradient Wipe` + `EdgeFront` 双擦除相交发光前缘；多尺度 NCC 跨镜头物体锚点匹配；泰森半平面晶格、四叉树拼切、可可浇注/液态玻璃折射、立体折页与百叶光栅双源空间过渡 | `智能衔接` · `亮部先行` · `暗部先行` · `颜色先行` · `轮廓先行` · `渐变擦除` · `物体匹配` · `熔岩可可浇注` · `泰森棱面碎裂` · `立体折页翻屏` |
| **二、电影光效与叠加**<br>(`light`) | **20 款** | 原片反光保留基底运动、高光安全四层可编辑闪白、暖金柔扫与宽银幕光晕，以及 13 款每点一次独立新增一层调整层的电影光学与光栅叠层（支持 5.0 响应曲线记忆与双色棱镜溢光） | `闪白` · `超跑剪辑` · `边缘发光` · `剪影光蚀` · `焦糖金光柔扫` · `电影光晕闪切` · `+ 柔光` · `+ 可可金光斑` · `+ 电影拉丝扫光` · `+ 高光柔焦` · `+ 切片光栅叠加` |
| **三、流体光学与变形**<br>(`texture`) | **28 款** | 1× 控制层纯 GPU 连续速度场、光感溶解与焦外光斑对焦、同向连续推拉旋涡、双 `LIGHTEN` 镜像空间色散、体积守恒回弹、亮度分裂/像素拉伸及慢门采样 | `色彩分离` · `光感溶解` · `液态流动` · `快门甩镜` · `指数穿越` · `德芙丝带` · `丝滑滑行` · `焦糖回弹` · `极速左甩` · `旋涡飞转` · `焦外光斑切换` · `像素拉伸` |
| **四、AI 主体 Roto**<br>(`roto`) | **10 款** | 双镜头重叠主体先行/穿越/留存/遮挡擦除、Depth Anything V2 逐帧深度视差穿越，以及基于 IS-Net / Apple Vision + 3 帧时域中值去抖的液态玻璃显影、无损背景抠除、未裁切外发光、大光圈背景虚化与真帧分身残影 | `主体先行` · `剪影穿越` · `主体留存` · `遮挡擦除` · `深度视差穿越` · `主体液态玻璃显影` · `主体抠像` · `主体描边发光` · `主体背景虚化` · `主体分身残影` |
| **五、故障与时间切片**<br>(`glitch`) | **27 款** | 多分区连续 `timeRemap` 时间切片、互素错帧与拉丝流逝；12 款 Classic 8 通道混音台故障（总权重 `2.4` 自动限幅、支持光流/亮度排序丝滑增强）+ 12 款 Signal 纯 GPU 硬互斥故障 | `时间切片` · `数据错帧` · `拉丝流逝` · `+ 棱镜色差撕裂` · `+ 像素拉丝瀑布` · `+ 动态数据融化` · `+ 赛博撕裂` · `+ VHS 磁带抖动` · `+ 复古显像管` · `+ 8位街机故障` |
| **六、3D 摄像机运镜**<br>(`camera`) | **17 款** | 真实 AE 3D 摄像机 + $R^T$ 逆运动学姿态注入 + `希区柯克` 焦距/物距纵深不变量补偿 + 子帧 `ADBE Tile` 镜像防露边 + 可选主体/深度分层、深度雾与后期景深 | `推近` · `拉远` · `冲击推镜` · `旋转推进` · `希区柯克` · `变焦推近` · `环绕 · 左/右` · `甩镜 · 左/右` · `呼吸漂移` · `3D 手持` |

*注：历史版本中的 3 款开窗卡（`portal` 轮毂开窗、`slit` 横缝展开、`pip` 画中画）及 100 余个 2.8.5 / 3.x / 5.0 / 5.1 旧版 ID 别名均保留在宿主兼容注册表中，打开含上述实例的旧 `.aep` 工程仍可完整读取、调参与还原，仅不再作为新建入口展示。*

---

## 实测性能与质量门禁台账

我们拒绝用降分辨率、删参数或拿缓存命中冒充「全链路提速 100 倍」。下表每一项数据均在同机、同位深、同帧窗条件下实测，并明确标注测量口径与当前剩余瓶颈：

| 测量项目 | 旧基线 → Rust `v3.4.0-5f5c1dd8` | 实测结果 / 倍率 | 明确测量口径与边界说明 |
| :--- | :---: | :---: | :--- |
| **AE 原生关键帧曲线写入** | `217.0 ms` → **`2.2 ms`** | **`98.6×`** | 废除每层 64–360 子帧关键帧循环，改写 AE 原生 2/3 键三次贝塞尔曲线的宿主写键耗时。 |
| **12 帧序列特征缓存复用** | `14.30 s` → **`0.328 s`** | **`43.6×`** | 同镜头窗口内修改主强度、曲线或光效参数时，命中 `vision-core` 96 MiB 内容哈希缓存，跳过重复取帧与模型推理。 |
| **热连接点击到面板绑定** | `2,550.5 ms` → **`196.0 ms`** | **`13.0×`** | 宿主已连接热态下轻量单镜路径从点击到参数面板绑定就绪的中位耗时（注：首次冷建含 72 个滤镜的复杂双源转场在 AE `addProperty` 建层段仍需 `4.54–16.39 s`）。 |
| **Rust SIMD 7 通道擦除贴图** | 5 层重型预合成 → **`7.36–13.50 ms`** | **4K GPU 渲染 `3 ms/帧`** | `540×960` 7 通道内容感知融合 + 3 遍高斯平滑 + 4× 域扭曲 + IGN 抗色带抖动生成耗时；WASM 与原生 CLI 输出 `SAD = 0`。 |
| **点击首帧反馈与 30s 连续快拖** | 拖动卡顿合并 → **`5.8–8.7 ms`** 首反馈 | **拖动中位 `12.2 ms`** | 点击后首次面板 rAF 进度反馈中位 `5.8–8.7 ms`；连续 30 秒 `971–973` 次拖动输入按住 `0` 提交、松手 `1` 提交，草图与 AE 成图 RGB MAE `0.0069`。 |
| **`frame_grid.rs` 单帧边界核验** | 误拒 `3,515` 组 → **`0` 误判** | **`30,000 / 30,000`** | 覆盖 `23.976` 至 `60 fps` 八种帧率、`3–18` 帧窗口及 `displayStartFrame = 108000` 的合法边界与越界拒绝压测。 |
| **源时间重映射与时钟回放误差** | 车顶双影 / 晚一帧 → **`< 3.01e-12 s`** | **`1,108 × 2` 组对齐** | 真实 AE 宿主回读默认 `2,016` 个与调节 `6,340` 个源采样时刻最大误差 `3.01e-12 s`；离线表达式回放最大误差 `2.03e-10 s`。 |
| **32-bit float HDR 原色保护** | `76` 处截断 (`0.25`) → **`0` 越界** | **RGB 误差 `< 2.38e-7`** | 真机 32 bpc 浮点探针（超白 `3.0`、负红 `-0.25`、`109` 份回执、`40` 组测点），最大 RGB 偏离 `2.384e-7`，Alpha 偏离 `2.98e-8`。 |
| **4K 归零还原与整片长测** | 归零残差百万像素 → **`350 / 350` 全等** | **窗外 `1,848` 帧零污染** | 35 张核心卡 `350` 张 4K 归零图逐像素等于原片；《过弯》`1,016` 对 4K 帧（窗外 `968` 帧无变化）、《夜行》`1,000` 对 4K 帧（10 处重拍零帧偏差，窗外 `880` 帧无变化）。 |
| **8 份历史旧工程跨代回归** | 手改键易被覆盖 → **`600` 帧 + `150` 回读通过** | **`50` 个旧实例兼容** | 真实 AE 打开 `ae350–357` 共 8 份 2.8.5 旧工程（含转场/Roto/叠加/运镜），原样读取、调参、还原并保护用户手写关键帧与禁用表达式。 |
| **自动化回归与静态门禁** | — | **`1,003` Node + `116` Rust + `27` ES3** | `1,003` 项产品测试、`116` 项 Rust 单元与 `99,999` 种子几何不变量、`27` 份脚本 Acorn ES3 零错误、`clippy -D warnings` 原生与 `wasm32` 双目标零警告。 |

> [!IMPORTANT]
> **双平台验收边界如实声明**
> - **Windows x64（已实机闭环签收）**：已在真实 Windows Adobe After Effects 2027（`27.0x78`，CEP 12 / CEF 99）上从最终发布的 `Dove-Windows-x64.zip` 完成全新安装、与旧版并存、升级、回退、停用、恢复、DirectML GPU 抠像与深度推理、121 卡 × 12 帧实拍采集及 4K 工程重开验收。
> - **macOS `arm64` & `x64`（离线审计通过 · 待物理 Mac 实机签收）**：`Dove-macOS.zip` 已完成确定性双构建核对、`271` 项文件 SHA-256 校验、`.command` 与 `PeiBaoFlowRoto` / 双架构 `node` 的 `0755` 权限位审计以及 `54` 项安装状态机离线模拟测试；**但尚未在物理 Apple Silicon 与 Intel Mac 的真实 After Effects 宿主上完成 Gatekeeper 加载、Apple Vision / Core ML（需 macOS 14+）推理及画面签收**。我们绝不把模拟测试冒充真机通过，欢迎拥有 Mac 设备的剪辑师与工程师协助实测并通过 [Issue](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new?template=zh.yml) 反馈。

---

## 从源码离线重建与测试命令

仓库中的 [`source/rust-next`](source/rust-next) 目录（对应 Release 源码及离线验收工具包 `DoveRust-5f5c1dd8-.zip`）提供了不依赖网络、不依赖 Adobe 宿主的确定性离线重建与门禁脚本。

基准工具链：`rustc 1.100.1` / `cargo 1.100.1`（含 `wasm32-unknown-unknown` 目标）、`Node.js 20+`（实测 `26.13.0`）、`Python 3.11+`（实测 `3.12.10`）。在 Windows GNU 工具链下，请将 `--out` 指向源码目录之外的**全新纯英文短路径**：

```powershell
cd source/rust-next

# 1. 运行全部 6 个核心 Rust Crate 的 fmt、单元测试、原生与 wasm32 clippy (-D warnings) 及音频辅助测试
python -B qa/check-rust.py --out D:\DoveVerify\tests-01

# 2. 在隔离空目录离线重编 4 个 WASM 内核与 jsx/rust-clock.jsx
#    自动启用 --remap-path-prefix 剥离本机路径，扫描二进制零绝对路径残留，并逐字节比对 SHA-256
python -B qa/rebuild.py --out D:\DoveVerify\rebuild-01

# 3. 使用 Node 内置 Acorn 解析器对 bootstrap.jsx 及全部加载的 27 份宿主脚本做严格 ES3 (ecmaVersion: 3) 语法审计
node --expose-internals qa/es3.cjs

# 4. 校验编译内嵌的 heritage-core/registry.json 与前端/宿主 schema 一致性
node inventory/generate-heritage.cjs --check
```

`qa/rebuild.py` 完成后会在输出目录生成 `result.json`，逐项核对 `wasm/engine.wasm`、`wasm/vision.wasm`、`wasm/audio.wasm`、`wasm/audio-hints.wasm` 与 `jsx/rust-clock.jsx` 的字节数和 SHA-256 是否与发行包内嵌产物 `identical: true`。

---

## 社区交流与作者直连

如果你在剪片、调参、macOS 实机补验或阅读 Rust / ExtendScript 源码时遇到任何问题，欢迎提交 [中文问题反馈 Issue](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new?template=zh.yml)，或直接微信扫码与作者交流：

<div align="center">
  <a href="docs/media/wechat.jpg"><img width="100%" src="docs/community.svg" alt="微信扫码联系作者"></a>
</div>
