# 德芙现场验收包

独立随行工具，安装包、安装脚本和插件目录保持原样。现场包只含两个双击入口、中文 ReadMe、绑定清单、Node 脚本、AE 脚本模板和 CC0 测试图。它使用安装后的同版 Node 22.14.0。剪辑师无需安装 Python、Node、另找脚本位置或手改路径。

## 剪辑师只需打开 ReadMe.html

1. 确认同批正式 ZIP 的内容号和 SHA-256。完整解压本工具至本机可写的短路径。先运行 01-Start。未通过的记录也要保留。
2. 在全新的未保存空项目中，打开实际「德芙 Dove Rust」。从设置复制诊断。通过 AE 的「文件 → 脚本 → 运行脚本文件」运行本轮 01-Panel，手动粘贴诊断。只读比对安装路径、内容号、兼容版、注册表中的面板实例、AE 版本和会话，不记录诊断原文。
3. 只在本轮新建目录另存这个新工程为 DoveCheck.aep。02-Before 需要相同宿主会话、空项目、零队列、无活动项、未编辑的已保存状态和本人确认。脚本仅向这个专用工程创建两个运动色块预合成和主合成。第三步 03-After 识别同一主合成、原双侧图层、普通闪白和 12 帧窗。两个取帧步骤只标记已提交。图片完整性由整理和复核步骤分别验证。
4. 运行 02-Collect，选择本轮，按实际经历填写人工项。确认干净后可附上测试色块原生 PNG 的去附加信息副本。仅带回 Reports 内对应轮次的整个子目录，并单独记下屏幕所示摘要。每轮只归档一次。
5. 不带回 Runs、AEP、临时素材、缓存、诊断、个人截图或任何日志。不上传。若不能执行脚本，保留失败代码，无需更改系统设置。任何已经开始的步骤都不能静默重发。

完整指引在 guide.html.in 中，打包时自动填入平台、内容号和正式 ZIP 的摘要。

## 发布机绑定

在 rust-next 目录运行。以下为发布维护者命令。source 指向冻结的 Dove 目录，不含 bin。archive 必须是已完成的同批正式安装 ZIP。out 使用产品源码之外尚不存在的新目录，其父目录已存在。两个平台分别使用不同输出目录。

~~~powershell
python -B delivery/field-kit/prepare.py --source "$source" --content "$id" --platform win --archive "$winZip" --out "$winOut"
python -B delivery/field-kit/prepare.py --source "$source" --content "$id" --platform mac --archive "$macZip" --out "$macOut"
~~~

原核验链先执行 delivery/verify-release.py 中的 verify。核对冻结源码、运行时、已审许可、安装脚本和平台专有项目后才会生成独立 ZIP 及 field-index.json。相同输入得到相同字节。ZIP 使用不压缩存储、固定时间戳和 Mac 双击入口的 Unix 执行位。各平台按完整安装目录的逐文件 SHA-256 比对，兼容历史三 WASM 与含提示模块的四 WASM。不要把现场包或 field-index.json 放入原安装 ZIP。

- 只读查看预期摘要可用 --audit-only 替代 --out 和目录。
- 复算已有验收包可用 --check "$fieldZip" 替代 --out 和目录。
- 正式内容号、冻结文件、第三方依赖、安装模板、验证程序或现场工具有一项变化，都应重新核验。保留该轮完整原 ZIP、现场 ZIP、field-index.json、冻结源码、对应验收工具源码和许可配置。晚于冻结的开发目录不能作为原证据。
- Windows 运行时和 Mac 运行时分别从对应的审批记录取值。安装目录须为当前账户的 DoveRust，兼容版本 3.4.0，扩展 com.local.dove.rust，CEP 清单最低版本 11.0。版本号本身不足以判定批次。
- 本工具不处理正式分发的签名或公证。下载、解压、运行受系统策略限制时，记录为受阻。Windows 使用系统 Windows PowerShell 和 .NET SHA256，不设执行策略。macOS 双击入口先验已装原生 Node 的签名与摘要。两份 Node 和通用助手再检查执行位、代码签名及隔离标记。只记录布尔状态，不移除标记。

## 回到 E 盘复核

使用发布时留存的可信现场 ZIP 与当时的 field-index.json。不要执行带回的程序或使用对方临时生成的新清单替代可信基线。报告目录保留原名和原始字节。清单 SHA-256 应通过独立记录复核。

~~~powershell
$trusted = Get-Content -Raw -Encoding UTF8 -LiteralPath "$fieldIndex" | ConvertFrom-Json
python -B delivery/field-kit/review.py --kit "$fieldZip" --kit-sha256 $trusted.sha256 --report "$report" --receipt-sha256 "$receipt"
~~~

如没有另记清单摘要，可省略 --receipt-sha256。输出 independentlyNoted 会保持 false。review.py 仅使用 Python 标准库，不调用 Node、AE、模型或网络。推荐 Python 3.11 以上。退出码含义如下。

| 退出码 | 含义 |
| --- | --- |
| 0 | 本工具限定范围的资料一致、自动项通过且 14 项人工均自报通过。仍需完整验收矩阵。 |
| 1 | 证据、来源、清单、图片、字段或数值不一致，不能采信。 |
| 2 | 资料结构一致，存在未验、受阻、缺图、自报失败或自动检查未通过。查看 runtime、steps、native 和 manualFollowUp。 |

保留每轮完整输出。按 content、releaseSHA256、kitBindingSHA256、platform、run 区分记录。Apple 芯片实际运行时、Intel Mac 和 Windows x64 单列。Apple 芯片上由 Rosetta 启动终端，但最终使用原生 arm64 Node 时仍归 Apple 芯片。Node 架构不证明 AE 进程架构，AE 架构需人工在活动监视器或任务管理器确认。

## 验收判据

| 项目 | 证据与限制 |
| --- | --- |
| 文件 | 调用安装代码前、推理后、归档前三次检查。未知项、缺失、内容变化、符号链接、重解析链接和多硬链接文件拒绝。只校验已安装文件的内容一致性。 |
| 面板 | 同版脚本注册对象、诊断、安装目录、内容号、AE 会话和版本需一致。空白预检只写本地最小回执。若 AE 手动脚本无法见到该面板的注册对象，记录 PANEL，停止建层。 |
| AE 现场 | 8/16 bpc，640×360，30 fps，4 秒，60 帧剪切。普通、全画面、手动 12 帧闪白，关闭节拍、震动和丝滑。两侧预合成保留独立运动块。32 bpc 的 PNG 亮度缩放不同，此处不评分。 |
| 图片 | 48、58、59、60、61、62、72 帧的前后 14 张。SENT 仅表示已请求保存。03 检查前置 PNG 的完整 IEND。整理与回收端均验证 PNG 头、位深、块 CRC、解压长度、色块方向与轨迹。保留 IHDR、IDAT、IEND，剔除附加块。 |
| 闪白 | 未做伽马变换的归一化 RGB 加权均值。第 60 帧亮度增量至少 0.05，与 58–62 帧中最大增量相差至多 0.005。48、72 帧增量绝对值均不超过 0.005。还需人工按常速判断。 |
| 声音 | 内置反相脉冲与静音。30 fps 下 37→39、153→155、±1 偏移、手动 12 帧。若含可选提示模块，同时验证分析结果未被改写。真实歌曲、听感及 AE 音频渲染另验。 |
| 推理 | 600×400 CC0 图实际通过随插件提供的 runner 分别推理。抠图 8 位、有高低响应、覆盖 0.5%–99.5%。深度 16 位、范围至少 0.1、标准差至少 0.01、至少 16 档。只确认本次输出有效。实际硬件加速分派、主体质量、时序稳定性另验。 |
| 人工项 | 8 项编辑与宿主观察加 6 项可跳过的安装经历，默认均未测。人工结论、脚本回执和像素证据各自保留。任何一类都不能替代完整产品验收。 |

请从正式安装 ZIP 另做首次安装、旧版共存、同内容复装、受管升级、停用、恢复和回退。按平台分别保存无隐私的状态证据。需专用受权账户，不能为制造证据移除原有安装。Mac 另运行原包 Verify-Mac.command，检查安装原件、两种架构和签名。安装状态脚本、模型、AE 图像、人体主观观感和正式发行资质各有不同边界。

## 本地回归

~~~powershell
python -B delivery/field-kit/test-offline.py --node "$trustedNode"
python -B delivery/field-kit/test-windows.py --source "$source" --content "$id" --archive "$winZip" --missing
python -B delivery/field-kit/test-windows.py --source "$source" --content "$id" --archive "$winZip"
~~~

第一项使用完全合成的测试数据，含 ExtendScript 内存模拟、两平台封装、架构及签名受阻、回传、反例、隐私过滤和图像独立复算。后两项仅供开发机，在本目录新建并回收隔离用户树，--archive 严格验明原 ZIP 后按清单逐件读取。仅在开发态可将其换为 --reference "$ad6853e7Dove"，借用原先已核准的 133 项 Windows 运行时来验证后来的冻结副本。后一方式不能据此发布。--missing 测试故意只放可信 Node。完整模式读取已有已审运行时和指定冻结插件副本，真实调用两个模型，测试重复归档与摘要异常。两种都没有正式 ZIP 的交付效力。检查进程使用伪造的独立 APPDATA 和用户路径，不安装到真实 CEP，不调用 AE。测试使用单独的 Windows Job 观测本程序及后代的私有提交峰值，默认不加人为限制。仅重放受限反例时才指定 --cap-mib 1350。实测情况见 RESULTS.md。

## 保留边界

回执未签名。可信套件摘要、独立清单摘要和图片复算可发现版本错配、一般损坏和不一致，不能证明设备身份，也无法排除整组伪造。提取工作必须在可信、可写、无第三方并发修改的本地路径完成。AE 脚本使用专属目录、存在性检查与一次性开始标记，ExtendScript 不提供系统级排他写锁。禁止在同轮并发运行、挪动目录或强行重试。任何已经写入开始标记而缺少结束回执的步骤都视为中断。

本地测试用 coffee.png 来自 scikit-image v0.24.0，Rachel Michetti 摄，CC0 1.0。来源、许可和版本在 ReadMe.html 中列出。照片仅附在验收包，公开资料、私人音乐、标注和用户素材均不写入插件。

## dc35a8da 的现场工具 r2

Windows 现场用随安装包运行的 Node 22.14.0。当前测试机的 NTFS 路径元数据有时把卷号报告为零，文件句柄却能读出卷序列号。r1 在启动前误报 FILE_CHANGED。r2 使用 BigInt 保留全部文件号，比较两次独立打开的句柄、时间、大小、链接数及内容摘要。仅从 Windows 路径向句柄比较时允许路径缺失卷序列号。真实目录库存和测试图的抠图、深度结果已分别从 C 盘及 D 盘的 01-Start 复查。测试见 tests/field-file-id.test.cjs 和本目录 test-offline.py。后续步骤仍要求在真实目标机上完成。

重新生成时以安装 ZIP 指纹、field-index.json 和现场 ZIP 指纹三者为准。相同内容号的旧工具与 r2 名字相同，请勿混用。Windows 工具 r2 的 SHA-256 为 d0b192877e923ed25942bd72b10c6e3e5a7b85d2123c7901147000f6f21297de，Mac 为 f289c82c46ea64a2b1d3330c9fc1fad37365690c5e4e4e88a673307eee56dc5c。
