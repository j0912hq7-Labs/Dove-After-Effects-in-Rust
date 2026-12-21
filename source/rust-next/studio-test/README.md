# 德芙面板与卡面复核

这些文件在开发目录内，使用开发版 Dove 的实际 HTML、CSS、JS 和模拟宿主验证输入与布局。没有脚本会在演示模式创建真实 AE 图层。实机驱动放在相邻的 qa 目录，仅由持有 AE 操作权的人单独执行。命令均从 rust-next 目录运行。

## 隔离浏览器复测

当前验证环境使用 Node 26 和本地 Edge。默认路径指向 Windows 上的 Edge，可通过 STUDIO_BROWSER 指定已安装的浏览器。每个用例临时创建一个独立无头配置，静态服务只监听回环地址。测试脚本不会附着到日用浏览器，不需要用户配置或网络。

~~~powershell
$env:DOVE_STUDIO_EVIDENCE = '本机新建的独立证据目录'
$cases = 'workflow','matrix','gestures','camera','window','channels','audio-layout','track','proof','motion','native-sheets','catalog','fixture/test-viewer'
foreach ($case in $cases) {
    node (Join-Path 'studio-test' ($case + '.cjs'))
    if ($LASTEXITCODE -ne 0) { throw ('未通过 ' + $case) }
}
node studio-test/report.cjs
~~~

- matrix 检查转场、运镜和调节等页面在 330 到 900 像素宽度下的横向溢出、命中区、裁切、无障碍名称与页脚。缩放为浏览器模拟的物理像素比。
- workflow 对照五种尺寸下的闪白、独立柔光、选回原实例、精确输入、原片、循环、逐帧操作。统计鼠标按下次数、鼠标键盘切换、定位滚动与反馈状态。另检查失败回滚、重试、重复按键和目标改变。
- gestures、track、window、channels、camera 通过实际鼠标与键盘事件验证轻拖、取消、步进、分组复位、时间线手柄、画中画和通道。撤销回调在模拟宿主中验证，仍要另做 AE 撤销栈确认。
- proof 用带帧号的独立色卡测试同帧原片、暂停、逐帧、回峰、过期响应、取消、内存上限与复用。检查有效的屏上实帧只向来源请求剩余 11 个时间点。源图、时间、参数签名、版本、工程代次、会话或实例失效时读取完整 12 帧。
- catalog 实际找到并点击当前全部卡片，核对回填的目标和参数区，输出缺失控件或别名。演示宿主可验证事件接线，不能证明实机效果成立。
- audio-layout 使用合成拍点，检查锁拍、试听入口、量化差、失效和收纳后的布局。它不进行音频质量鉴定。
- motion 只用测试色块检查 12 格图集切片、只解码可见卡、减少动态效果、键盘焦点与释放。未提供 DOVE_STUDIO_ATLAS 时，native-sheets 也只用合成色卡。生成清单和指标中会标明测试来源。
- 每套用例生成对应的 assets.json 后缀文件，包含该次实际送达浏览器的字节数与 SHA-256。一次测试中同路径复用首个已读取的版本。report.cjs 会重新核对当前源码并报告变化。

## 自制跟拍样片

fixture 下的 Rust 程序使用 CPU 三角形求交、程序材质、车轮转动、两组移动摄像机、薄透镜和亚帧曝光。没有外部模型、音轨、贴图、品牌或工程素材。两条序列各 36 帧，640 × 360，30 fps。重渲染应指定新的输出目录以保留基准。

~~~powershell
node studio-test/fixture/render.cjs '新建的渲染目录'
node studio-test/fixture/verify.cjs '同一渲染目录'
node qa/studio-assets.cjs source
node --test qa/studio-check.cjs
node --test qa/studio-grid-check.cjs
~~~

最后三条只读现有来源或使用临时合成数据，均不加载原生连接。当前归档清单的 SHA-256 是 e5eb44c1b0031ee43d5409adcb4d67bf461348f564d8a3a5737e3a1607a23445。verify 检查每张 PNG、渲染源码、车身投影和红色车漆边界。耐受浮点变动的其他渲染环境须另存新清单后独立复核。

## 由唯一 AE 操作者运行的卡片拍摄

只有在已经核实测试副本、脚本会话、DOVE_LAB、内容号、当前时间和选层后，才运行本节。不要在生产工程运行。原始工程副本位于 DOVE_LAB 下对应试验目录的 fixture.aep。驱动要求原始 comp 2 为 2160 × 3840、1,016 帧、47 层，不能有正在执行的渲染或未知回执。

~~~powershell
node qa/studio-assets.cjs list normal
node qa/studio-assets.cjs stage ae501
node qa/studio-native.cjs ae501 status b1
node qa/studio-native.cjs ae501 run b1 four 1
node qa/studio-native.cjs ae501 run b1 four
node qa/studio-native.cjs ae501 run b1 normal
~~~

- 每个动作先留独占 intent，确认后才写 receipt。断点不允许重放未知结果。先看 status，仅在确认有单个未完成 intent 且同一会话和目标仍在时使用 recover b1 观察。该命令只核验已发生的结果。失败时保留证据，先由操作者检查当前状态。
- 首卡先拍 36 帧未处理原片，所有卡使用同一份已校验的 A、B 源预合成。两层的起始时间均为 0，A 出点和 B 入点都在 18/30 秒。每卡一个带批次、试验号与内容号注释的独立测试合成。普通卡和叠加以 12 帧实测窗口取样，camera、roto、analysis 独立分组。模型和宿主依赖须先另行检查。
- 操作者可在对应批次目录放置 pause.txt，脚本会在下一次操作前停下。脚本不会保存、关闭或重开工程。归还分支由现有 qa/branch.cjs 处理，参数要与活动合成、原始 fixture 哈希和已核实的分支身份一致。
- 批次目录为 pending/studio/内容号/批次。卡片渲染成功后才能生成候选图集。可按具体卡名、four、normal 或 finished 选择。finished 只封装已有完整回执的卡片，审计文件会保留未完成与未选条目。

~~~powershell
node qa/studio-atlas.cjs ae501 b1 finished
$env:DOVE_STUDIO_ATLAS = '上条命令打印的候选摘要目录'
node studio-test/native-sheets.cjs
~~~

封装命令只处理本地文件。对照原始序列确认镜头切换点，每张原片的亮度相关系数须高于相邻时刻。核对图层、参数、窗口、真实文件与像素差异。候选仅在 pending/studio-atlas/内容号/批次/摘要 内生成，默认按线性光 Lanczos-3 缩至 192 × 108，逐帧独立合成 6 列 2 行的 RGB PNG。透明像素以黑底显示且列入复核。重复画面、不同卡整段相同、透明边缘等需在 audit.json 中逐项检查。

只有经核验的 img/studio 目录与 js/card-previews.js 可考虑纳入面板。原片、references、复核网页、脚本、未完成的证据和临时工程均不能打包。原生入口需在两个页面的 studio.js 之前加载清单，或在清单到位后派发 dove-card-previews。清单按卡 ID 索引，字段为 file、frames、fps、poster、columns 和 source，实拍 source 为 ae。缺失、错名、越界、尺寸不符或解码失败时显示动画示意。

唯一特殊背景为 roto-cutout。实际捕获包含透明像素时，其清单另带 background 值 checker，面板以「透明背景」短标签显示。棋盘格只合成在该卡的预览图内，从源 640 × 360 的 28 像素方格按线性光缩小，使用灰阶 88 和 121。原始 PNG、帧级 Alpha 位深、上下界、全透明及非满覆盖数单独保留。任何其他 ID 声明该背景都会被面板拒绝，透明异常仍需回到原生输入和效果检查。

## 补拍与离线核查

由同一操作者归还原分支，核实独立副本及目标内容号后，按新批次补拍需要的卡。示例中的 b2、内容号、ID 和路径按本次实际试验确定。只允许使用同一试验号、内容号和原始序列，不把修复前后的样本混入同一验收。

~~~powershell
node qa/studio-native.cjs ae501 run b2 pip,fx-ov-slice-band
node qa/studio-atlas.cjs ae501 b1,b2 normal cef97d98 pip=b2,fx-ov-slice-band=b2
~~~

合并始终以整张卡为单位。覆盖指令显式指定每张重复卡的批次。无指定、重复指定、未知 ID、找不到该批回执和选中批次的 36 帧原始 RGB 不同都会拒绝。每批原始回执、同帧原图、内容号、会话和指纹独立记录。图集审计中的 picks 和每条卡的 tag 可追溯来源。

另有只读核查入口，用于拍摄进行时检查已经齐备的 12 帧记录。结果写到项目核验目录 studio/atlas-review 并标明 reviewOnly，保留未选中的卡。下面第二个命令的摘要采用第一个命令打印的末级目录。DOVE_LAB 保持为原始试验根目录。

~~~powershell
node qa/studio-review.cjs ae501 cef97d98 b1 normal
node qa/studio-evaluate.cjs ae501 cef97d98 b1 bb313dfe51b158a9
~~~

evaluate 按审计记录回读同一批次的真实 PNG，验证图集格和初始文件指纹。分别统计 Alpha 覆盖缺失、外缘和内部像素、峰帧亮度、同帧原片差和卡间相似度。核查报告中的差值用于定位复看对象，不直接判定效果、观感或交付资格。

## 真实 4K 与 15 个预览光栅

历史数据复核只读取 AE407 的 1,260 张图和 AE501 采集内容号 71519ccc 的 87 张已完成图片。复核没有写回旧证据，输出为数值、输入文件指纹和本机 WASM 求值记录。移动归档后需显式核对原始位置。

~~~powershell
node qa/studio-grid.cjs
node qa/studio-grid-report.cjs
~~~

另有实拍驱动，使用与 qa/matrix.cjs 相同的实际面板入口，必须由唯一 AE 操作者在独立试验分支调用。要求第 61 帧、原版 8 bpc 测试副本、未绑定、全画面、普通、开启叠加、关闭震动和卡点、手动 12 帧。每卡复制独立合成。取图会临时设置副本倍率，finally 恢复并回读，指针不移动。未知结果与卡片拍摄一样先 status，必要时 recover。可在试验目录放置 pause-批次.txt 暂停。

~~~powershell
node qa/studio-grid-live.cjs ae501 status q1
node qa/studio-grid-live.cjs ae501 run q1 pip pilot
node qa/studio-grid-files.cjs ae501 q1
node qa/studio-grid-results.cjs ae501 q1
~~~

pilot 包含 18、16、1 倍三个档位，共 37 张图。先审核试拍、核实并归还该分支，再在新分支以 run q2 all full 启动完整矩阵。正式每卡 181 张，含 180 份矩阵原始数据与一张初始满档恢复对照。files 命令核对 PNG 分块 CRC、尺寸、哈希、回执和归零、恢复像素。results 命令只做数学复算，输出到 pending/studio-grid/内容号/批次/results/摘要。脚本强制指定采集倍率，另需确认用户界面最终在 AE 里实际显示的预览像素尺寸。
