<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/title-zh-dark.svg"><img width="846" src="docs/readme/title-zh-light.svg" alt="镜头换了，画面没停"></picture></h3>

<p align="center">德芙 Dove 是给 After Effects 用的转场和运镜插件，有 121 个效果，计算核心用 Rust 重写。指针停在哪一帧，变化就在那一帧最强；切点前后，车还在往前跑。</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip"><b>下载 Windows 版</b></a> &nbsp;·&nbsp; <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip"><b>下载 macOS 版</b></a> &nbsp;·&nbsp; <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#compare">在浏览器里试</a> &nbsp;·&nbsp; <a href="source/rust-next">看源码</a></p>

<p align="center"><b>中文</b> · <a href="README.en.md">English</a> · <a href="README.ko.md">한국어</a></p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#compare"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/pan-still.webp"><img width="100%" src="docs/readme/pan.webp" alt="液态金属扫过屏幕上的汽车画面，扫过之后已经是另一个镜头"></picture></a></p>

<p align="center"><sub>这段液态金属是为页面做的三维动画，不是插件里的效果。真实效果从这里往下，都能动手试。</sub></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/wall-zh-dark.svg"><img width="846" src="docs/readme/wall-zh-light.svg" alt="121 个效果，都在这面墙上"></picture></h3>

<p align="center">每一格都是 AE 2027 渲染的真实画面，一格 12 帧，一共 1,452 帧。点开这面墙，在网站上逐个看名字和做法。</p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#effects"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/wall-still.webp"><img width="100%" src="docs/readme/wall.webp" alt="121 个效果，都在这面墙上"></picture></a></p>

<div align="center">

| 内容衔接 | 电影光效 | 流体光学 | AI 主体 | 故障与时间 | 3D 运镜 |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 19 | 20 | 28 | 10 | 27 | 17 |

</div>

<p align="center"><a href="EFFECTS.md"><b>完整参数表</b></a></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/curve-zh-dark.svg"><img width="846" src="docs/readme/curve-zh-light.svg" alt="切点附近，快得刚好"></picture></h3>

<p align="center">我把 14 支汽车片和 MV 逐帧拆开量过，8,894 帧里有 157 个切点。转场的中位时长只有 133.3 毫秒，60 帧的片子里大约 8 帧。默认的“丝滑”曲线就照着这个来：起步慢，切点快，收尾稳。</p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/silk-zh-dark.svg"><img width="846" src="docs/readme/silk-zh-light.svg" alt="丝滑: 画面进度 / 变化速度"></picture></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/panel-zh-dark.svg"><img width="846" src="docs/readme/panel-zh-light.svg" alt="就在 After Effects 里用"></picture></h3>

<p align="center">面板停靠在时间线旁边，点一个效果，它会在切点上建好调整层。图层都能继续改，不想要就在面板里删除。待机和预览的时候，它不去打扰 AE。</p>

<p align="center"><img width="100%" src="docs/media/ui/ae2027-live-workspace.webp" alt="After Effects 2027 工作区，右侧停靠着德芙 Dove 面板"></p>

| <img src="docs/media/ui/ui-library.webp" alt="转场库，104 个效果"> | <img src="docs/media/ui/ui-curves.webp" alt="速度曲线，和 AE 的关键帧互通"> | <img src="docs/media/ui/ui-camera.webp" alt="17 种 3D 运镜"> |
| :---: | :---: | :---: |
| 转场库，104 个效果 | 速度曲线，和 AE 的关键帧互通 | 17 种 3D 运镜 |

<br>

<p align="center">镜头时间、速度曲线、画面分析和节拍检测，都由 Rust 编译出的 4 个 WebAssembly 模块来算。这一版 f8c76876 主要修了画面。</p>

| 1.1 秒 | 100 / 104 | 27 | 121 |
| :---: | :---: | :---: | :---: |
| 点一张卡，到调节滑块出现<br><sub>真素材，AE 2027，我的电脑，5 张卡点了 21 次的中位数</sub> | 强度归零，和原片逐字节相同<br><sub>AE 2027，8 位，占位画面，加最后一处修复之前量的。另外 4 张是主体卡，在测试的那个位置会拒绝执行</sub> | 张卡不再把不透明素材变透明<br><sub>闪白、切片错位、液态这些。除了本来就要透明的主体抠像，新预览里半透明像素为 0</sub> | 张预览全部重新拍过<br><sub>每张 12 帧，都是这一版在 AE 2027 里的画面</sub> |

<p align="center">智能衔接、水墨、渐变擦除的切口，不再往回跳一帧。</p>

<br>

<a id="install"></a>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/install-zh-dark.svg"><img width="846" src="docs/readme/install-zh-light.svg" alt="装好它，三步"></picture></h3>

1. **退出 AE，完整解压**\
   先保存工程，把 After Effects 和 aerender 都退掉。解压到本地普通文件夹，Windows 留 1.5 GB，macOS 留 1 GB，Mac 请用访达解压。这个文件夹别删，升级和回退都要用。
2. **先校验，再安装**\
   运行“校验文件”，通过后运行“安装或升级”。Windows 是 .cmd，macOS 是 .command。看到 f8c76876 和“安装成功”就好了。
3. **在 AE 里打开**\
   首选项 → 脚本和表达式，允许脚本写入文件和访问网络。然后点 窗口 → 扩展 → 德芙 Dove Rust。

不用另装 Node 或 Python，也不用联网下载模型。旧版德芙可以留着，两个互不影响。\
源码目录和源码包还是上一版 5f5c1dd8，没有换成 f8c76876。

| | | SHA-256 |
| :--- | ---: | :--- |
| **[Windows 10 / 11](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip)**<br><sub>Dove-Windows-x64.zip</sub> | 392 MB | <sub><code>1608d07f4036a8d4f4d65a55248623d1<br>4a4df64b0d6abb11c0a97bc60129e918</code></sub> |
| **[macOS，Apple 芯片和 Intel](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip)**<br><sub>Dove-macOS.zip</sub> | 202 MB | <sub><code>623a10e5e287d92e9286f7fcfbfd6630<br>8c9dab9e07b75cbd479dade8103e7f24</code></sub> |
| **[源码和验证工具，5f5c1dd8 版](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip)**<br><sub>DoveRust-5f5c1dd8-.zip</sub> | 93 MB | <sub><code>01b600f23695bf0b2b0427c38062d6d7<br>a94f8b6d3b1c8a4d6a8144763fa605dc</code></sub> |

> [!IMPORTANT]
> **macOS 版还没有在真的 Mac 上测过**\
> 安装包通过了离线检查，但没有在 Apple 芯片或 Intel Mac 的 AE 里跑过。抠像和深度效果需要 macOS 14 以上。愿意帮忙试的话，来 Issues 告诉我结果。\
> 这一版还没测：导出、保存重开、撤销，还有新旧两版在真素材上的速度对比。安装包允许装进 After Effects 2022 到 2027，实际测过的只有 AE 2027。

<p align="center"><a href="INSTALL.md">面板打不开，或者想退回旧版</a> &nbsp;·&nbsp; <a href="ENGINEERING.md">它是怎么写出来的</a> &nbsp;·&nbsp; <a href="ARCHITECTURE.md">架构</a> &nbsp;·&nbsp; <a href="SHA256SUMS.txt">校验清单</a></p>

<br>

<h3 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/chat-zh-dark.svg"><img width="846" src="docs/readme/chat-zh-light.svg" alt="剪片时遇到问题，找我"></picture></h3>

<p align="center">微信上聊，或者去 Issues 留言。中文、英文、韩文都行。</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new/choose"><b>去 Issues 留言</b></a> &nbsp;·&nbsp; <a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#contact">WeChat · IXX7oqIZ</a></p>

---

<sub>独立开发的第三方插件，与 Adobe 没有隶属或合作关系。 <a href="NOTICE.md">版权与许可</a></sub>
