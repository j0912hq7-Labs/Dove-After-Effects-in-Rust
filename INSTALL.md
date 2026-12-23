# 安装、升级、回退和排障

适用于德芙 Dove **`v3.4.0-f8c76876`**。安装只影响当前用户，不要管理员权限，不联网，也不动你已有的旧版德芙。

[装之前](#装之前) · [Windows](#windows) · [macOS](#macos) · [菜单里没有面板](#菜单里没有面板) · [升级、回退、停用](#升级回退停用) · [中途断电了](#中途断电了) · [报错对照](#报错对照)

## 装之前

| | Windows | macOS |
| :--- | :--- | :--- |
| 系统 | Windows 10 / 11，64 位 | Apple 芯片和 Intel。抠像、景深要 macOS 14 或更新 |
| After Effects | 2022 到 2027，测试用的是 2027 | 2022 到 2027 |
| 空间 | 1.5 GB | 1 GB |
| 识别用什么跑 | DirectML，不行就用 CPU | Apple Vision 和 Core ML |

第一次用，请先复制一份 `.aep` 工程。导出、保存重开和撤销在这一版里还没有单独测过。

**下载**

| 文件 | 字节 | SHA-256 |
| :--- | ---: | :--- |
| [Dove-Windows-x64.zip](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip) | 410,779,937 | `1608d07f4036a8d4f4d65a55248623d14a4df64b0d6abb11c0a97bc60129e918` |
| [Dove-macOS.zip](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip) | 212,014,991 | `623a10e5e287d92e9286f7fcfbfd66308c9dab9e07b75cbd479dade8103e7f24` |
| [源码和验收工具，上一版 5f5c1dd8](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip) | 97,335,939 | `01b600f23695bf0b2b0427c38062d6d7a94f8b6d3b1c8a4d6a8144763fa605dc` |

**核对下载**。装了 Python 3.8 以上的，把 [verify.py](verify.py) 和 [SHA256SUMS.txt](SHA256SUMS.txt) 放到同一个文件夹，运行 `python verify.py --dir .`，它会连压缩包里的每个文件一起核对。没装也可以用系统自带的命令：

```powershell
Get-FileHash ".\Dove-Windows-x64.zip" -Algorithm SHA256
```

```bash
shasum -a 256 "Dove-macOS.zip"
```

## Windows

1. 保存工程，退出 After Effects，也等后台渲染 `aerender` 结束。
2. 右键压缩包，全部解压到本地的普通文件夹，例如 `D:\Dove\`。不要放在 OneDrive、网络盘或符号链接里。
3. 双击 `校验文件.cmd`，看到“安装包完整，未改动系统。”
4. 双击 `安装或升级.cmd`，看到 `f8c76876` 和“安装成功。”
5. 打开 AE，窗口 → 扩展 → 德芙 Dove Rust。
6. 编辑 → 首选项 → 脚本和表达式，勾上“允许脚本写入文件和访问网络”。面板要在本地写预览图和贴图，它自己不联网。

解压出来的文件夹请留着，升级、回退、停用都从这里运行。不要手动把 `DoveRust` 拷进扩展目录，那样以后升不了级。

装到哪里：面板在 `%APPDATA%\Adobe\CEP\extensions\DoveRust`，旧版本的备份在 `%APPDATA%\DoveRust-Packages`。

## macOS

1. 保存工程，退出 After Effects（`⌘Q`）。
2. 在访达里双击压缩包，用系统自带的归档实用工具解压。别的解压软件可能丢掉执行权限。
3. 双击 `校验文件.command`，看到“安装包完整，未改动系统。”
4. 双击 `安装或升级.command`，看到 `f8c76876` 和“安装成功。”
5. 打开 AE，窗口 → 扩展 → 德芙 Dove Rust。
6. After Effects → 设置 → 脚本和表达式，勾上“允许脚本写入文件和访问网络”。

**提示缺少执行权限**：删掉解压出来的文件夹，用访达重新解压。还不行，先核对压缩包的 SHA-256，再在终端里补上：

```bash
cd ~/Downloads/DoveRust-f8c76876-macOS
chmod 0755 *.command \
  DoveRust/bin/mac/PeiBaoFlowRoto \
  DoveRust/bin/mac/node/arm64/node \
  DoveRust/bin/mac/node/x64/node
```

**系统拦下来了**：这个包没有 Apple 的开发者签名和公证。先核对 SHA-256，再到系统设置 → 隐私与安全性里单独放行。不需要关闭 SIP，也不要关掉系统防护。

装到哪里：面板在 `~/Library/Application Support/Adobe/CEP/extensions/DoveRust`，备份在 `~/Library/Application Support/DoveRust-Packages`。

## 菜单里没有面板

面板没有 Adobe 的商业签名，AE 默认不加载这类扩展。安装器不会替你改这个设置，需要你自己打开一次，只对当前用户有效。

Windows，在命令提示符或 PowerShell 里：

```bat
reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d 1 /f
reg add "HKCU\Software\Adobe\CSXS.12" /v PlayerDebugMode /t REG_SZ /d 1 /f
```

macOS，在终端里：

```bash
defaults write com.adobe.CSXS.11 PlayerDebugMode 1
defaults write com.adobe.CSXS.12 PlayerDebugMode 1
killall cfprefsd 2>/dev/null || true
```

然后重启 AE。打开以后，AE 也会加载别的未签名扩展，所以只装你信得过的。不用了就把 `1` 改回 `0`。

## 升级、回退、停用

解压出来的文件夹里有 6 个脚本，Windows 是 `.cmd`，macOS 是 `.command`。运行前都要先退出 AE。

| 脚本 | 做什么 |
| :--- | :--- |
| 校验文件 | 只读。核对解压出来的每个文件 |
| 查看状态 | 只读。看现在用的是哪一版，能退回哪一版 |
| 安装或升级 | 装上这一版。原来的版本自动备份 |
| 回退 | 换回上一版。再运行一次，又换回来 |
| 停用 | 把面板移出 AE。工程里做好的图层和关键帧都还在 |
| 恢复 | 把停用的面板放回来，或者收拾中断的安装 |

旧版德芙（2.8 到 5.1）用的是另外的目录和菜单名，可以同时装着。这一版在菜单里叫“德芙 Dove Rust”。

不要手动改 `DoveRust-Packages` 里的东西，也不要同时开两个脚本。

## 中途断电了

1. 先别重复点安装。确认 AE 已经退出。
2. 用当时那份解压文件夹，运行 `查看状态`。
3. 提示可以恢复，就运行一次 `恢复`。切换已经写完的，它只核对和收尾；没写完的，退回切换之前的版本。
4. 提示“暂时无法确认中断状态”，请不要删任何文件，把终端里的文字发到 [Issues](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new?template=zh.yml)。

## 报错对照

| 看到什么 | 退出码 | 怎么办 |
| :--- | :---: | :--- |
| 请将整个压缩包解压到本地短路径，再从解压目录运行。 | 2 | 没有解压就双击了脚本。先完整解压 |
| 无法核对安装组件。 | 3、21、22 | 解压不完整、放在了符号链接或同步盘里，或者 PowerShell 被公司策略禁用。核对 SHA-256，换个普通文件夹重新解压 |
| 暂存目录、Pending | 4 | 上次安装被打断。见[中途断电了](#中途断电了) |
| 请保存工程并完全退出 After Effects 和后台渲染，再重试。 | 1 | 看看任务管理器或活动监视器里还有没有 `AfterFX`、`aerender` |
| 存在未知文件，未继续。 | 1 | 扩展目录里有手动拷进去的 `DoveRust`。把它移到别处，再安装 |
| 菜单里没有面板，或者打开是空白 | | 见[菜单里没有面板](#菜单里没有面板) |
| 面板没跟上当前合成 | | 在时间线或预览窗口里点一下 |
| 提示写不了临时文件 | | 勾上“允许脚本写入文件和访问网络”，看看系统盘还有没有空间 |
| Mac 上普通转场正常，抠像或景深不可用 | | 确认系统是 macOS 14 或更新，再运行 `查看状态.command` 核对文件和权限 |

还是不行，把报错文字发到 [Issues](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new?template=zh.yml)。不要上传没公开的工程和素材。
