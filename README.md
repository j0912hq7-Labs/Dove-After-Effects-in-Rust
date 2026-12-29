<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/hero-still.webp"><img width="100%" src="docs/readme/hero.webp" alt="一条香槟色丝带扫过一板巧克力，露出 121 个效果的画面"></picture></a></p>

<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/title-zh-dark.svg"><img width="846" src="docs/readme/title-zh-light.svg" alt="切点，化开了"></picture></h1>

<p align="center">给 After Effects 用的转场和运镜插件，121 个效果，计算核心用 Rust 写。<br>点一张卡，效果就落在切点上，前后两个镜头一直在动。</p>

<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip"><img width="49%" src="docs/readme/get-win-zh.svg" alt="下载 Windows 版, 392 MB"></a> <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip"><img width="49%" src="docs/readme/get-mac-zh.svg" alt="下载 macOS 版, 202 MB"></a></p>

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#effects"><b>打开网站，掰一块看看</b></a> &nbsp;·&nbsp; <b>中文</b> · <a href="README.en.md">English</a> · <a href="README.ko.md">한국어</a></p>

<p align="center"><sub><a href="LICENSE">MIT（仅限作者原创部分）</a> · <a href="NOTICE.md">许可范围与第三方声明</a></sub></p>


## 更新了什么


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#new"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/panel-still.webp"><img width="100%" src="docs/readme/panel.webp" alt="旧面板被一条金线推开，露出巧克力色的新面板，然后依次演示调节、曲线和抖动"></picture></a></p>

- **面板**　金属灰换成可可色。常用滑块放最前，其余按节奏、显露、光效、质感分组
- **图标**　一块巧克力，一条丝带 <img height="22" align="top" src="docs/media/ui/icon-old.svg" alt=""> → <img height="22" align="top" src="docs/favicon.svg" alt="">
- **速度**　点一张卡到能调，中位 5.2 秒缩到 1.2 秒
- **画面**　27 张卡不再漏出半透明像素
- **切点**　智能衔接、墨染晕开、渐变擦除，不再往回跳一帧
- **预览**　121 张全部在 AE 2027 里重拍


## 有多快


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#speed"><img width="100%" src="docs/readme/race-zh.svg" alt="同一张卡，新版 1.2 秒可以调，旧版 5.2 秒，速度是旧版的 4.3 倍"></a></p>

- **75 毫秒**　改一个参数到画面稳定，中位数。旧版 102 毫秒。
- **50 毫秒以内**　连着拖 30 秒滑块，每一帧都是。
- **1 次**　拖多久都只在松手时写一次 AE。

**快在哪**

1. 取 600 个颜色点，以前每个点算三遍，现在一遍，1.61 秒缩到 0.56 秒。
2. 检查内存不再挡在前面，和取画面同时跑。
3. 同一个切点换一张卡，上次的分析接着用。

<sub>测试条件：4K 竖屏，8 位，占位素材，AE 2027，我的电脑，5 张卡，每版点 20 次。新版的数字是在发布前的一个构建上测的。发布版 f8c76876 在真素材上点了 21 次，中位 1.1 秒，最慢 2.1 秒。</sub>


## 有多丝滑


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#physics"><img width="100%" src="docs/readme/silk-zh.svg" alt="丝滑曲线：起步慢，切点快，收尾稳。8 帧里每一帧变化多少"></a></p>

起步慢，切点快，收尾稳。一条曲线最多 128 个点，也能读 AE 的时间重映射。

[**在网页里拖一拖：调强度、拉曲线、一帧一帧看**](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#physics)


## 有多强


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#effects"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/wall-still.webp"><img width="100%" src="docs/readme/wall.webp" alt="36 个效果同时播放，每格都是 AE 2027 渲染的真实画面"></picture></a></p>

<sub>上面 36 个，挑自 121 个。每格都是 AE 2027 渲染的画面。</sub>

内容衔接 **19** · 电影光效 **20** · 流体光学 **28** · AI 主体 **10** · 故障与时间 **27** · 3D 运镜 **17**

- **104 + 17**　104 个转场，17 种 3D 运镜，可以叠着用。
- **100 / 104**　强度归零，和原片逐字节相同。8 位，占位素材，发布前的构建。另外 4 张是主体卡，在测试的位置跟不住主体，会说明原因，原片不动。
- **32 位**　104 个转场都保住了亮度 3.0 的高光。

[**121 个效果和全部参数**](EFFECTS.md)


## 怎么更新的


<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#how"><img width="100%" src="docs/readme/seal-zh.svg" alt="121 张卡里有 27 张漏出半透明像素，丝带扫过以后全部堵上"></a></p>

素材明明不透明，切点附近却有像素变成半透明。主要原因是擦除跟着扭曲一起被放大，和后镜头的遮罩错开了。我在出画之前加了一道关：素材原来不透明，出来也必须不透明。再把 121 张重拍一遍，逐个像素查。

<p align="center"><a href="https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#how"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/leak-still.webp"><img width="100%" src="docs/readme/leak.webp" alt="同一帧，左边修复前有灰格子一样的漏洞，右边修复后完整"></picture></a></p>

<sub>最重的一帧，切片错位第 8 帧：修复前漏了 53,721 个像素，修复后 0 个。</sub>

镜头时间、曲线、画面分析和重音，由 6 个 Rust 库编译成的 4 个 WebAssembly 模块来算，全在你的电脑上跑。

[它是怎么写出来的](ENGINEERING.md) · [架构](ARCHITECTURE.md)


<a id="install"></a>
## 装上它


<p align="center"><a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip"><img width="49%" src="docs/readme/get-win-zh.svg" alt="下载 Windows 版, 392 MB"></a> <a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip"><img width="49%" src="docs/readme/get-mac-zh.svg" alt="下载 macOS 版, 202 MB"></a></p>

1. **退出 AE，完整解压**\
   放在本地普通文件夹，Windows 留 1.5 GB，macOS 留 1 GB。别删，升级和回退都用它。Mac 请用访达解压。
2. **先校验，再安装**\
   运行“校验文件”，通过后运行“安装或升级”。看到 f8c76876 和“安装成功”就好了。
3. **打开面板**\
   窗口 → 扩展 → 德芙 Dove Rust。首选项的“脚本和表达式”里，允许脚本写入文件和访问网络。AE 把两件事放在一个开关里，面板只用它写预览图，自己不联网。

待验：导出、保存重开、撤销，还有新旧两版在真素材上的速度对比。第一次用，先复制一份工程。

不用另装 Node 或 Python，也不用下载模型。旧版可以留着。Mac 上抠像和景深要 macOS 14 以上。安装包支持 AE 2022 到 2027，上面的数字都量自 Windows 上的 AE 2027。

<details>
<summary>校验值 SHA-256</summary>

`Dove-Windows-x64.zip`

```text
1608d07f4036a8d4f4d65a55248623d14a4df64b0d6abb11c0a97bc60129e918
```

`Dove-macOS.zip`

```text
623a10e5e287d92e9286f7fcfbfd66308c9dab9e07b75cbd479dade8103e7f24
```

</details>

源码还是上一版 5f5c1dd8：<a href="source/rust-next">源码目录</a>，<a href="https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip">源码包</a>（93 MB）

[装不上，或者想退回旧版](INSTALL.md) · [校验清单](SHA256SUMS.txt)


## 剪片时卡住了，找我


微信上聊，或者去 Issues 留言。

[**去 Issues 留言**](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new/choose) · [WeChat · IXX7oqIZ](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#contact)

## 版权与许可

[MIT 许可证](LICENSE) 仅适用于 j0912hq7-Labs 享有版权且可单独授权的原创部分，包括自研代码、文档、网站和演示图中的原创内容。第三方运行库、脚本、模型、字体和数据集沿用各自条款。安装包整体以及来源或许可尚待核实的组件均不在本次授权范围内。详见 [许可范围与第三方声明](NOTICE.md)。

---

<sub>独立开发的第三方插件，与 Adobe 没有隶属或合作关系。 <a href="NOTICE.md">版权与许可</a></sub>
