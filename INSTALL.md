# 安装、升级、版本回退与排障指南（`INSTALL.md`）

本文档适用于 **`极致丝滑的AE插件-Dove德芙`** 正式候选发行版 **`v3.4.0-f8c76876`**（扩展标识 `com.local.dove.rust`，内部兼容号 `3.4.0`，内容指纹 `f8c76876`）。源码目录和源码包仍是上一版 `5f5c1dd8`。

双平台安装包均采用**按当前用户隔离的受管事务安装器（`Installer/setup.cjs`）**：随包附带所需 Node.js 运行时与本地 AI 模型，**无需管理员（Root）权限，无需联网下载任何依赖，不触碰本机已有的旧版德芙插件，也不暗中篡改操作系统或 Adobe 安全首选项**。

---

## 目录

1. [环境要求与平台实测状态](#1-环境要求与平台实测状态)
2. [下载与离线 SHA-256 完整性校验](#2-下载与离线-sha-256-完整性校验)
3. [Windows x64 安装步骤](#3-windows-x64-安装步骤)
4. [macOS（Apple 芯片 & Intel）安装与 `0755` 权限指南](#4-macosapple-芯片--intel安装与-0755-权限指南)
5. [CEP 未签名扩展加载配置（`PlayerDebugMode`）与 AE 首选项](#5-cep-未签名扩展加载配置playerdebugmode与-ae-首选项)
6. [多版本并存、升级、一键回退、停用与中断恢复](#6-多版本并存升级一键回退停用与中断恢复)
7. [首次上机 4 步自检清单](#7-首次上机-4-步自检清单)
8. [常见故障与退出码速查表](#8-常见故障与退出码速查表)

---

## 1. 环境要求与平台实测状态

| 项目 | Windows x64 要求 | macOS（Apple Silicon `arm64` & Intel `x64`）要求 |
| :--- | :--- | :--- |
| **Adobe 宿主版本** | 清单允许 After Effects 2022–2027（`AEFT [22.0, 99.9]`，CEP `CSXS 11.0+`），**实际测过的只有 AE 2027** | 清单允许范围相同，**还没有在真的 Mac 上测过** |
| **操作系统版本** | Windows 10 / Windows 11（64 位） | 普通模式支持主流 macOS；**Roto 抠像与单目深度要求 macOS 14（Sonoma）及以上** |
| **磁盘预留空间** | 至少 **`1.5 GB`** 可用空间（用于解压包、启用扩展及受管版本备份） | 至少 **`1 GB`** 可用空间（用于解压包、启用扩展及受管版本备份） |
| **内置 AI 加速后端** | ONNX Runtime **DirectML GPU**（IS-Net + Depth Anything V2，支持回退 CPU） | 原生 **`PeiBaoFlowRoto`**（调用系统 Apple Vision + Core ML `DepthAnythingV2SmallF16`） |
| **外部依赖需求** | **零外部依赖**（随包内置 `DoveRust/bin/win/node/node.exe`） | **零外部依赖**（随包内置 `arm64` 与 `x64` 双架构原生 `node`） |

> [!WARNING]
> **平台验收状态说明（`f8c76876`）**：Windows 包已装进 AE 2027（`27.0x78`），装好的 `268` 个文件与安装包逐一相同；在真素材上点过 5 张转场和 1 条运镜，删除后图层数和项目数都回到原样。升级、停用、恢复和回退在隔离的用户目录里跑过，都通过。**待验**：导出、保存重开、撤销，以及 AE 2027 以外的版本。macOS 包核对过 `273` 个包内文件的哈希和 `0755` 权限位，`54` 项安装流程在 Windows 上离线模拟通过，**还没有在 Apple 芯片或 Intel 的真 Mac 上装过、跑过**。第一次用，请先复制一份 `.aep` 工程副本。

---

## 2. 下载与离线 SHA-256 完整性校验

请从官方 Release [`v3.4.0-f8c76876`](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/tag/v3.4.0-f8c76876) 下载对应系统的压缩包，并在解压前核对精确字节数与 SHA-256 指纹：

| 发行资产与文件名 | 精确大小（字节） | SHA-256 校验值 | 直接下载 |
| :--- | ---: | :--- | :---: |
| **Windows x64 完整安装包**<br>`Dove-Windows-x64.zip` | `410,779,937` | `1608d07f4036a8d4f4d65a55248623d14a4df64b0d6abb11c0a97bc60129e918` | [下载 ↓](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-Windows-x64.zip) |
| **macOS 双架构完整安装包**<br>`Dove-macOS.zip` | `212,014,991` | `623a10e5e287d92e9286f7fcfbfd66308c9dab9e07b75cbd479dade8103e7f24` | [下载 ↓](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-f8c76876/Dove-macOS.zip) |
| **源码及离线验收工具包（上一版 `5f5c1dd8`）**<br>`DoveRust-5f5c1dd8-.zip` | `97,335,939` | `01b600f23695bf0b2b0427c38062d6d7a94f8b6d3b1c8a4d6a8144763fa605dc` | [下载 ↓](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/releases/download/v3.4.0-5f5c1dd8/DoveRust-5f5c1dd8-.zip) |

### 方式一：使用仓库自带 `verify.py` 一键深度核验（推荐）

如果本机装有 Python 3.8+，将仓库中的 [`verify.py`](verify.py) 与 [`SHA256SUMS.txt`](SHA256SUMS.txt) 放到下载目录运行：

```bash
python verify.py --dir .
```

该脚本无需解压落盘即可在内存中同时完成三件事：① 核对已下载 ZIP 的外部 SHA-256；② 解析 ZIP 内部的 `SHA256SUMS.txt` 并逐文件复算每个载荷文件的哈希；③ 校验 macOS 包内所有 `.command` 脚本与原生可执行文件的 Unix `0755` 权限位。

### 方式二：使用系统自带命令行校验

```powershell
# Windows PowerShell：
Get-FileHash ".\Dove-Windows-x64.zip" -Algorithm SHA256

# Windows CMD（兼容旧版 Windows）：
certutil -hashfile "Dove-Windows-x64.zip" SHA256
```

```bash
# macOS 终端：
shasum -a 256 "Dove-macOS.zip"
```

---

## 3. Windows x64 安装步骤

> [!IMPORTANT]
> **操作前必做**：先在 After Effects 中保存当前工程，**完全退出 After Effects 主程序以及所有后台 `aerender.exe` / `aerendercore.exe` 进程**。安装器在写入前会调用系统 `tasklist.exe` 检查宿主状态；若检测到 AE 仍在运行会立即中止退出，请正常关闭 AE 后重试，切勿在任务管理器中强杀正在写盘的 AE。

1. **完整解压到本地普通短路径**
   右键 `Dove-Windows-x64.zip` 选择「全部解压缩」，解压到普通本地磁盘短路径（例如 `D:\DovePackages\DoveRust-f8c76876-Windows-x64\`）。
   - **严禁**不解压直接在压缩软件预览窗口里双击 `.cmd`；
   - **严禁**将解压目录放在符号链接（Symlink）、NTFS 目录联接点（Junction / `ReparsePoint`）、OneDrive 虚拟占位目录或网络映射盘上（启动器会逐级检查父目录 `ReparsePoint` 属性并拒绝运行）；
   - **严禁**手工将里面的 `DoveRust` 文件夹直接复制进 CEP `extensions` 目录——直接拷贝无法建立受管版本索引，后续升级与回退会因为「未登记目录」而触发保护拦截；
   - **请保留解压后的整个文件夹**，日后查看状态、停用、恢复和版本回退都从这里运行。

2. **运行 `校验文件.cmd`（只读自检，不写系统）**
   双击解压目录下的 **`校验文件.cmd`**。
   - 启动器会先清空环境变量中的 `NODE_OPTIONS` / `NODE_PATH` 等外部注入项，调用 Windows PowerShell 的 `.NET` `System.Security.Cryptography.SHA256` 接口核对随包 `node.exe` 与 `Installer\setup.cjs` 自身的哈希；
   - 随后逐文件校验包内全部 **`227` 个共享文件、`38` 个 Windows 运行时文件**及许可清单（共 `303` 项），输出 `安装包完整，未改动系统。`

3. **运行 `安装或升级.cmd`**
   双击 **`安装或升级.cmd`**，确认终端显示：
   - 构建内容号：`f8c76876`
   - 状态输出：`安装成功。`（若为旧版受管 Rust 插件升级，则显示 `已升级，原版保留在备份目录。`）
   - 实际写入路径如下：
     - **CEP 启用扩展目录**：`%APPDATA%\Adobe\CEP\extensions\DoveRust`
     - **受管版本备份与事务仓库**（位于 CEP 扫描路径之外）：`%APPDATA%\DoveRust-Packages`

4. **启动 After Effects 打开面板**
   启动 AE，确认脚本写入权限已开启（见第 5 节），在顶部菜单点击 **`窗口 → 扩展 → 德芙 Dove Rust`**。

---

## 4. macOS（Apple 芯片 & Intel）安装与 `0755` 权限指南

1. **保存并完全退出 After Effects**
   完全退出 After Effects（`⌘Q`）以及后台 `aerender` 进程（安装器会通过 `/bin/ps -axco comm=` 核查）。

2. **使用访达「归档实用工具」完整解压**
   在访达（Finder）中直接双击 `Dove-macOS.zip`，使用 macOS 系统内置的**归档实用工具（Archive Utility）**完整解压到本地普通目录（例如 `~/Downloads/DoveRust-f8c76876-macOS/`）。
   - 访达内置解压会自动保留 ZIP `external_attr` 中封装的 **`0755`（`rwxr-xr-x`）可执行权限位**；
   - 请勿在符号链接路径或云盘同步虚拟目录下运行脚本（启动器会比对 `pwd -L` 与 `pwd -P`）。

3. **核对包内 `0755` 可执行权限清单**
   `Dove-macOS.zip` 内含 `227` 个跨平台共享文件与 `7` 个 macOS 专属运行文件（整包共 `271` 项）。其中以下 **9 个文件必须具备 `0755` 执行权限**：
   - 解压根目录 6 个管理脚本：
     - `校验文件.command`
     - `查看状态.command`
     - `安装或升级.command`
     - `停用.command`
     - `恢复.command`
     - `回退.command`
   - `DoveRust/bin/mac/` 下 3 个原生二进制文件：
     - `DoveRust/bin/mac/PeiBaoFlowRoto`（Apple Vision 主体分割 + Core ML 深度推理原生助手）
     - `DoveRust/bin/mac/node/arm64/node`（Apple M1/M2/M3/M4 原生 Node 运行时）
     - `DoveRust/bin/mac/node/x64/node`（Intel x86_64 原生 Node 运行时）

   *注：每个 `.command` 启动时会自动通过 `/usr/bin/uname -m` 识别芯片架构（`arm64` 或 `x86_64`），并在调用前先用 `/usr/bin/shasum -a 256` 校验 `Installer/setup.cjs` 与对应架构 `node` 二进制的精确哈希。*

   如果因使用第三方解压软件导致权限位丢失（报错 `缺少执行权限，请使用访达的归档实用工具重新解压`），优先删掉解压目录并用访达重新解压；或在核对完 ZIP 的 SHA-256 无误后，在终端执行：

   ```bash
   cd ~/Downloads/DoveRust-f8c76876-macOS
   chmod 0755 *.command \
     DoveRust/bin/mac/PeiBaoFlowRoto \
     DoveRust/bin/mac/node/arm64/node \
     DoveRust/bin/mac/node/x64/node
   ```

4. **依次运行 `校验文件.command` 与 `安装或升级.command`**
   - 双击 **`校验文件.command`**，确认输出 `安装包完整，未改动系统。`
   - 双击 **`安装或升级.command`**，确认内容号为 `f8c76876` 且安装完成。安装器在 macOS 下会保留扩展属性并在落盘后再次校验全部可执行文件的 `0111` 执行位。
   - 实际写入路径如下：
     - **CEP 启用扩展目录**：`~/Library/Application Support/Adobe/CEP/extensions/DoveRust`
     - **受管版本备份与事务仓库**：`~/Library/Application Support/DoveRust-Packages`

5. **关于 macOS 系统版本与 Gatekeeper 安全提示**
   - **macOS 14+ 要求**：`PeiBaoFlowRoto` 与 `DepthAnythingV2SmallF16.mlpackage` 依赖 macOS 14（Sonoma）及以上版本的 Apple Vision 与 Core ML 接口。在低于 macOS 14 的系统上，Roto 主体抠像、单目深度及依赖它们的丝滑增强不可用，普通模式转场、光效、故障、曲线与平面 3D 运镜不受影响。
   - **系统安全原则**：本候选包未附带 Apple Developer ID 公证签名。若访达或 Gatekeeper 拦截未签名二进制，请在核实您下载的 ZIP SHA-256 与官方一致后，按企业管理员或 macOS「系统设置 → 隐私与安全性」的标准流程放行特定项。**安装器绝不会自动执行 `xattr -cr` 删除系统隔离标记，也请勿关闭 macOS SIP 或全局系统防护。**

---

## 5. CEP 未签名扩展加载配置（`PlayerDebugMode`）与 AE 首选项

### 5.1 开启 Adobe CEP 未签名扩展加载开关（`PlayerDebugMode`）

本开源项目使用本地扩展包标识 `com.local.dove.rust`，未嵌入商业 ZXPSign 证书。为了严守不暗改用户系统的原则，**安装器不会后台修改您的注册表或 `plist` 配置**。

如果您安装成功后打开 After Effects，在 `窗口 → 扩展` 菜单下看不到「德芙 Dove Rust」，或者点开面板一片空白，说明当前系统账户尚未开启 Adobe CEP 的本地开发扩展加载开关 `PlayerDebugMode`。请按对应平台执行一次（仅作用于当前用户，覆盖 AE 2022–2027 使用的 `CSXS.11` 与 `CSXS.12`）：

**Windows（在 CMD 或 PowerShell 中运行，无需管理员权限）：**

```bat
reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d 1 /f
reg add "HKCU\Software\Adobe\CSXS.12" /v PlayerDebugMode /t REG_SZ /d 1 /f
```

**macOS（在终端 Terminal 中运行）：**

```bash
defaults write com.adobe.CSXS.11 PlayerDebugMode 1
defaults write com.adobe.CSXS.12 PlayerDebugMode 1
killall cfprefsd 2>/dev/null || true
```

设置完成后**重启 After Effects** 即可正常加载面板。（若日后不再使用任何本地未签名 CEP 扩展，将上述命令末尾的 `1` 改为 `0` 或删除该键值即可恢复默认签名强制校验。）

### 5.2 开启 AE「允许脚本写入文件和访问网络」

首次进入 After Effects 后，请确认开启脚本文件读写权限：

- **Windows**：顶部菜单 `编辑 → 首选项 → 脚本和表达式...`
- **macOS**：顶部菜单 `After Effects → 设置（或首选项）→ 脚本和表达式...`
- 勾选 **「允许脚本写入文件和访问网络（Allow Scripts to Write Files and Access Network）」**。

> **为什么需要这个开关？** AE 面板在抓取当前合成实帧预览（`saveFrameToPng`）、生成 Rust 7 通道渐变擦除 PNG 贴图、导出局部 8 秒音频混音片段做起音锁拍分析时，必须向本地临时目录读写文件。面板本身的 HTML CSP 锁定为 `connect-src 'none'`，**全程不会发起任何互联网请求**。

---

## 6. 多版本并存、升级、一键回退、停用与中断恢复

### 6.1 与旧版德芙 100% 隔离并存

您可以放心保留电脑里正在交片使用的旧版插件，无需卸载：

| 版本系列 | 扩展目录名 | CEP Bundle ID | AE 菜单名称 | ExtendScript 全局命名空间 |
| :--- | :--- | :--- | :--- | :--- |
| 旧版德芙（2.8.5 / 3.3 / 5.0 / 5.1） | `Dove` | `com.local.dove` | `德芙 Dove` / `德芙 Dove 5.1` | `$.global.__DoveBuilds["com.local.dove/..."]` |
| R26 过渡试验版 | `DoveNext` | `com.local.dove.next` | `德芙 Dove Next` | `$.global.__DoveBuilds["com.local.dove.next/..."]` |
| **本版 Rust 重构版** | **`DoveRust`** | **`com.local.dove.rust`** | **`德芙 Dove Rust`** | **`$.global.__DoveBuilds["com.local.dove.rust/3.4.0"]`** |

虽然 After Effects 所有 CEP 面板共用同一个 ExtendScript 虚拟机，但 `DoveRust` 将全部 27 份宿主脚本严格挂载在自有注册表槽位 `com.local.dove.rust/3.4.0` 下，绝不会与旧版德芙发生函数覆写或回执串台。打开面板时请认准菜单名 **「德芙 Dove Rust」** 及界面底部 `Rust` 标识。

### 6.2 六大受管操作入口全解

在解压目录中，Windows 提供 6 个 `.cmd` 脚本，macOS 提供对应的 6 个 `.command` 脚本（内部统一调用受管事务引擎 `Installer/setup.cjs`）：

| 脚本名称 | 底层动作 | 作用与工程影响 |
| :--- | :---: | :--- |
| **`校验文件`** | `check` | **纯只读**。校验当前解压包内 `SHA256SUMS.txt`、全部共享文件、平台二进制及安装器自身完整性，绝不触碰 CEP 目录。 |
| **`查看状态`** | `status` | **纯只读**。输出当前「使用中」「已停用」「可回退」的内容号，检查启用目录与 `DoveRust-Packages` 受管备份的哈希一致性，并检测是否存在未决 `Pending` 事务。 |
| **`安装或升级`** | `install` | 全新安装当前版本；若已安装旧版 `DoveRust`，自动将旧版完整移入 `DoveRust-Packages/versions/<旧内容号>` 备份后再原子切换至新版；若当前已启用同内容号 `f8c76876`，仅做全文件哈希复核，不重复拷贝；若遇到逐文件哈希与本包 100% 相同的未登记目录，将其安全纳管。 |
| **`回退`** | `rollback` | 在「当前启用版本」与「上一个受管版本」之间原子交换。**再运行一次 `回退` 即可撤销刚才的回退**。若需跳回更早的历史版本，直接运行对应旧版解压包里的 `安装或升级` 即可。回退插件不会修改您的 `.aep` 项目文件。 |
| **`停用`** | `disable` | 将当前启用的 `DoveRust` 完整移出 `Adobe/CEP/extensions/` 扫描目录，暂存于 `DoveRust-Packages` 受管备份中。已保存工程里的效果图层与关键帧仍然保留，适合排查纯净 AE 环境。 |
| **`恢复`** | `restore` | ① 正常状态下：将上次通过 `停用` 移走的版本原样移回 CEP 扩展目录并复核全部文件哈希；<br>② 异常中断后：核查并收尾或回滚未决的 `Pending` 切换事务（见 6.3 节）。*提示：若已停用且准备换装另一版本，请先运行 `恢复`，再运行目标版本包的 `安装或升级`。* |

> [!CAUTION]
> **受管目录操作禁令**：请勿手工编辑 `DoveRust-Packages/index.json`，请勿手工删除 `DoveRust-Packages/versions/` 下的备份子目录，也不要同时双击运行两个管理脚本。

### 6.3 断电或意外中断后的 `Pending` 事务安全恢复

`setup.cjs` 采用严格的两阶段原子目录切换与文件句柄级防篡改校验（打开文件前后双重比对 `dev / ino / size / mtimeNs / ctimeNs / nlink === 1`）。如果在升级或回退中途遭遇断电、系统重启或窗口被强行关闭，`DoveRust-Packages` 内会保留事务锁目录（`Pending`），防止半截文件损坏扩展：

1. **先停止重复点击安装**，确认没有其他安装窗口且 After Effects 已完全退出；
2. 打开**当时运行的那份解压包**，双击 **`查看状态`**（只读，退出码为 `4` 时会提示 `Pending` 状态）：
   - 若提示 `版本切换已写入。等待核实并完成清理`（`pending-confirm`）或 `上次切换尚未完成。可核实并恢复到切换前的版本`（`pending-revert`）：确认 AE 已退出后，手动双击一次 **`恢复`**。
   - **恢复器的幂等原则**：已提交管理索引的切换只做完整性复核与锁清理；未提交管理索引的切换会自动退回操作前的受管版本——**绝不会擅自重发或重做被打断的操作**。
3. 若提示 `暂时无法确认中断状态`（`blocked`，例如暂存文件被外部杀毒软件隔离或手工改动过）：**请不要删除 `Pending` 目录**，保留安装目录、版本目录与终端提示文本，提交 [Issue](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new?template=zh.yml) 交由维护者协助核实。

---

## 7. 首次上机 4 步自检清单

安装完成并打开 **`窗口 → 扩展 → 德芙 Dove Rust`** 后，建议用 1 分钟走完以下无损验证：

1. **复制一份测试工程副本**：在您的某个测试 `.aep` 副本中打开一个有运动画面的合成（确认面板底部连接状态圆点变绿，顶部跟随显示当前合成与帧号）；
2. **点一次普通模式「闪白」**：将时间线指针对准任意画面动作点，保持「普通」模式，点击转场库中的 **`闪白`**，观察点击瞬间是否有进度反馈、播放时底层画面运动是否依然连续无停帧；
3. **测试 `1%` 微调、`0%` 归零与按住看原片**：在调节页将主强度拉到 `1%` 看微弱增量，再拉到 `0%`（104 张转场里有 100 张在 AE 2027 的 8 位测试画面上和原片逐字节相同；另外 4 张主体卡在测试的那个位置会拒绝执行），调回 `55%` 后长按预览窗「看原片」对照，按 `Ctrl+Z` / `⌘Z` 试一次撤销（这一版还没有专门测过撤销，建议在工程副本里试）；
4. **验证丝滑模式（可选）**：若需使用 Roto 主体抠像或景深/光流丝滑增强（macOS 需 14+），开启「丝滑」开关测试一张 **`主体描边发光`** 或 **`亮部先行`**，确认本机 DirectML / Core ML 推理正常返回。

---

## 8. 常见故障与退出码速查表

| 现象或报错文本 | 退出码 | 根因说明 | 标准解决步骤 |
| :--- | :---: | :--- | :--- |
| `请将整个压缩包解压到本地短路径，再从解压目录运行。` | `2` | 未解压直接在压缩包预览器中双击了 `.cmd`，或移动了 `.cmd` 导致找不到同级 `DoveRust\bin\win\node\node.exe` / `Installer\setup.cjs`。 | 将整个 ZIP 完整解压到本地普通英文或短中文文件夹（如 `D:\DoveRust\`），进入解压后的目录再双击运行。 |
| `无法核对安装组件。请检查系统策略和压缩包来源，重新解压后再试。` | `3` / `21` / `22` | 解压不完整、解压路径中存在符号链接/目录联接点（`ReparsePoint`）、PowerShell 被企业组策略禁用，或随包 `node.exe`（`21`）/ `setup.cjs`（`22`）哈希被外部程序篡改。 | 先用 `verify.py` 或 `certutil` 校验原始 ZIP 的 SHA-256；换到本地非同步盘普通目录重新完整解压；企业受控机请联系 IT 放行系统自带 PowerShell SHA-256 校验。 |
| 终端提示发现 `暂存目录` / `Pending` | `4` | 上一次安装、升级或回退进程在完成前被意外中断。 | 确认 After Effects 及其他安装窗口均已退出，用当时的原解压包先运行 `查看状态`，确认提示可恢复后再运行一次 `恢复`。 |
| `请保存工程并完全退出 After Effects 和后台渲染，再重试。` | `1` | `AfterFX`、`Adobe After Effects`、`aerender` 或 `aerendercore` 仍在后台驻留。 | 正常保存并退出 AE；打开任务管理器（Windows）或活动监视器（macOS）确认后台无残留 `AfterFX` / `aerender` 进程后再安装。 |
| `存在未知文件，未继续。` 或 `目录内容与安装包不同` | `1` | `%APPDATA%\Adobe\CEP\extensions\DoveRust`（或 macOS 对应路径）中存在手工拷贝的测试版、`.debug` 残留文件或未知插件文件，安装器拒绝盲目覆盖。 | 先备份现有的 `DoveRust` 目录并将其移出 `CEP/extensions/`（不要把它改名塞进 `DoveRust-Packages` 冒充受管版），然后重新运行 `安装或升级`。 |
| AE `窗口 → 扩展` 中没有「德芙 Dove Rust」，或打开后面板空白 | — | 未重启 AE，或当前系统账户未设置 `PlayerDebugMode=1`。 | 按本文档 [第 5.1 节](#51-开启-adobe-cep-未签名扩展加载开关playerdebugmode) 写入 `CSXS.11` 与 `CSXS.12` 的 `PlayerDebugMode=1`，完全退出并重新启动 AE。 |
| 先打开了德芙面板、后打开 `.aep` 工程时顶部未立即显示合成信息 | — | AE 打开工程期间焦点仍在项目窗口，尚未激活时间线合成。 | 在 AE 时间线或合成预览窗口内单击一次激活目标合成，面板会自动以只读方式同步当前合成与相对帧号（无需重开面板）。 |
| 点卡或开启音频卡点时提示无法写入临时文件 | — | AE 首选项未开启脚本文件写入权限，或系统临时盘空间耗尽。 | 在 AE `首选项 → 脚本和表达式` 中勾选「允许脚本写入文件和访问网络」，并确认系统盘至少留有数 GB 可用缓存空间。 |
| macOS 上普通转场正常，但 Roto 或深度视差提示不可用 | — | 系统版本低于 macOS 14，或 `PeiBaoFlowRoto` 被 Gatekeeper 拦截 / 缺少 `0755` 执行位。 | 确认系统为 macOS 14（Sonoma）及以上；在解压包运行 `查看状态.command` 核对文件与权限；若仍异常请附报错信息提交 [Issue](https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust/issues/new?template=zh.yml)。 |
