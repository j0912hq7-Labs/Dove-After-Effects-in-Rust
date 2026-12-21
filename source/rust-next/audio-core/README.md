# Dove 音频内核

本目录是独立的 Rust 工程。发布侧只需要插件下的 `wasm/audio.wasm`、音频脚本和包内 Node。原生 `audio-replay` 仅用于差分回放。此包没有第三方 crate。

## 从按钮到帧

1. 面板的卡片操作或“分析当前指针附近音频”调用 `DoveGenerate.beat`。关闭卡点时不会触发导出。独立的“分窗扫整曲”复用同一任务和取消状态。
2. `jsx/audio.jsx` 在真实合成时间上读取混音、独奏、音量、效果、层偏移、伸缩和时间重映射。普通视图约 8 秒。非零显示起点使用零起点临时视图。整曲扫描只改变读取范围，任何一次音源、真实指针或签名校验失败都停止后续导出。
3. `js/audio-runner.js` 预留独占目录。回执的路径、普通文件属性、单一硬链接、卷号、文件号、创建时间、大小和最后写入状态决定能否读取与回收。Windows 的部分 Node 版本会把路径查询的 dev 报作零，跨进程身份统一由打开的文件句柄给出。未确认归属的文件留在原处。
4. `js/audio-worker.js` 在包内 Node 子进程装载无导入的 Wasm。CEP 主线程不编译模块。每次任务有独立随机请求号，连续使用时复用一个进程，空闲约 15 秒后释放。取消只作用于当前任务的子进程。
5. `src/pcm.rs` 处理 8–96 kHz、1–8 声道、16/24/32 位有符号整数与 32 位浮点。多声道独立执行实数 FFT 并汇合谱能量。反相信号不会被相加抵消。`src/precision.rs` 对已检出的事件用局部残差协方差和渐起拟合细化采样位置，不接收帧率。`src/echo.rs` 与 `src/accents.rs` 分离回声和可手选弱拍。
6. `src/timing.rs` 在合成秒数中选拍，再在整数帧中排效果窗。默认在指针前后 0.2 秒内选择可信度至少 0.60 的最近拍，同距比较可信度。“最强可靠拍”先比较强度。显式锁拍只接受本次核实过的候选或弱拍。自动时长允许有限延长，手动时长固定在 4–120 帧。真实剪口、指针与目标峰都要留在窗口内部。无音频、静音、无可靠拍交回面板按原手动或预设长度生成。确有拍点但放不下窗口会提示改长度、改偏移或取消。
7. `js/audio-ui.js` 展示采样时刻、量化误差、候选、锁定和目标帧。点击波形或下拉框可先试听，再点“锁拍”写入本次选择。前、中、后三个按钮从相邻帧起播放最长 420 毫秒的原始声道音频。只有用户手势才会播放。默认偏移 0，“默认”复位偏移，另点“解锁”回到规则。换源、移动指针或切换工程使旧选择失效。图中金线是计划目标，画面亮度、位移或缩放峰需另行实测。

## 范围和资源

- 单次 PCM 输入限 32 MiB、10 秒，AE 正常视图不超过 8 秒。Wasm 内存上限 96 MiB，子进程 JS 老年代上限 64 MiB。进程总内存还包括运行时、原始数据、Wasm 等。
- `analyzeFile` 对长音频分块随机读取，支持至 1 小时、2 GiB 以下。面板整曲扫描串行读取 AE 视图，约 6 秒前进一次，首尾和分数帧率按实际合成帧数计算。邻窗复用上下文并在采样时钟去重。整曲概览显示已分析的起音，点击只读帧号和时间，不自行移动合成指针。
- 面板特征缓存仅驻内存，最多 8 项，每项 5 分钟。切换目标或刷新时清空。试听只保留指针附近约 2.5 秒的内存片段，释放时会断开旧结果与原始 PCM 的关联。R26 独立脚本接口仍可指定磁盘缓存目录，排他写入，不覆盖或回收同名外来文件。
- `audio_abi()` 返回 10004。Rust 拥有输入和结果缓冲，JS 只在调用边界用偏移访问，内存增长后重新建立视图。接口变化需同时升级 `src/lib.rs` 和 `js/audio-analysis.js` 并重新验证。

## 离线构建与复跑

在 `rust-next` 下运行。Windows GNU 链接器若遇中文路径，应把构建目标放在 ASCII 路径的 NTFS 临时目录。构建机需预装 Rust、Clippy、rustfmt、`wasm32-unknown-unknown` 标准库。测试运行时可指定包内 Node 22。

```powershell
$env:CARGO_TARGET_DIR = Join-Path ([IO.Path]::GetTempPath()) 'DoveAudioRust'
$env:DOVE_AUDIO_EVIDENCE = $env:CARGO_TARGET_DIR
& .\audio-core\qa\build.ps1 -Target $env:CARGO_TARGET_DIR
node --test --test-concurrency=1 .\audio-core\qa\audio.test.cjs .\tests\audio-analysis.test.cjs .\tests\audio-host.test.cjs .\tests\audio-timing.test.cjs .\tests\temp-location.test.cjs
node --test .\qa\audio-fixture-test.cjs
```

`qa/build.ps1` 运行 fmt、Clippy、原生单元测试与文档测试，生成回放器并构建开启 SIMD128 的 Wasm。若输出哈希变化才更新插件文件。构建后由主工程重新封存插件表。

以下命令的 `$proof` 指向新证据目录，`$historical` 指向 20261218-rewrite 证据目录，`$r26` 指向旧版 Dove 源码目录。测试程序拒绝覆盖已存在的正式报告文件。

```powershell
node .\audio-core\qa\score.cjs $historical "$proof\score.json" "$env:CARGO_TARGET_DIR\release\audio-replay.exe"
node .\audio-core\qa\window-diff.cjs $r26 "$proof\diff.json"
node .\audio-core\qa\benchmark.cjs $r26 "$historical\rust\bipolar.wav" "$proof\performance.json"
node .\audio-core\qa\browser.cjs "$proof\audition.json"
node .\audio-core\qa\limits.cjs "$proof\limits.json"
node .\qa\audio-assets.cjs $proof
```

浏览器测试可通过 `DOVE_PLAYWRIGHT` 与 `DOVE_CHROMIUM` 指定 Playwright Core 和浏览器。它使用临时匿名配置、阻止外部 HTTP 请求、静音播放合成音频并观察 Web Audio 实际起始时间。

## 公开录音复核

`qa/public-evaluation.py` 从已核对 SHA256 的 [ARTBeaT 2024 归档](https://audiolabs-erlangen.de/resources/MIR/2024-ARTBeaT) 提取 WAV 与 CSV，并从 [Schubert Winterreise v1.1](https://zenodo.org/records/4122060) 按字节范围仅读取 D911-01 的 HU33、SC06 及对应小节位置 CSV。输入归档放在证据目录，文件名为 `ARTBeaT_Dataset.zip`。不读取或上传本地工程。

`qa/evaluate.cjs` 先核对证据目录内 `holdout-before-labels.json` 的音频检测模块与适配器指纹。应在查看测试标注前固定算法和评估方法。后续若根据评估结果调整模型，应使用新的独立数据验收。当前留出集结果记录在原计划本轮的 `audio/音频核验说明.md`。

```powershell
python .\audio-core\qa\public-evaluation.py $proof
node .\audio-core\qa\evaluate.cjs $proof public-results.json
```

## 真机工具

`../qa/audio-native.cjs` 是由唯一 AE 操作者在隔离出的 `fixture.aep` 上显式启动的测试入口。只有名称符合 `ae5xx` 的验证会话可用。它核实当前工程、原合成 ID、分辨率、时长、插件内容版本和任务状态，在新的测试合成使用两段预合成、不同侧往返运动的金色和青色标记与 PCM。不会替换主合成或保存工程。无论是否设置 `DOVE_WRITE_LOCAL`，测试结果统一保存到本次隔离会话目录 `pending/audio/<内容标识>`。由唯一操作人用现有 `qa/archive-proof.cjs` 归档至本轮 `<会话>/audio/<内容标识>`。每个阶段发送前保留 intent，确认后保留 receipt。未知回执只读核查，不重复写入。若原始凭据丢失或与已归档文件不符，写入命令将拒绝运行。

| 命令 | 含义 |
|---|---|
| `node qa/audio-native.cjs $id inspect` | 只读检查原合成各窗口音轨可用性 |
| `node qa/audio-native.cjs $id exercise v2-anti-exact` | 独立建合成、分析、点击闪白、核对元数据 |
| `node qa/audio-native.cjs $id measure v2-mix-exact` | 同时导出目标峰前后五帧的原片与效果，存在主工程像素工具时比较亮度 |
| `node qa/audio-native.cjs $id status v2-anti-exact` | 只读查询当前状态 |
| `node qa/audio-native.cjs $id recover v2-anti-exact analyze` | 只读复核分析回执，可将阶段改为 create、aim 或 apply |

首轮纯色层在 AE 中被 `DoveCuts.isShot` 正确排除，原凭据及失败保留，禁止重发。所有新命令的案例名均带 `v2-` 前缀。案例 `v2-anti-early / v2-anti-exact / v2-anti-late` 验证指针 37、拍点 39、非零显示时间与反相立体声。`v2-mix-early / v2-mix-exact / v2-mix-late` 验证指针 153、拍点 155、图层偏移与混音。另有 `v2-silent`、`v2-empty`、`v2-off`、`v2-shake`、`v2-off-shake`、`v2-stretch`、`v2-sweep`、`v2-select`。这些工具的存在不能替代实际宿主结果。

## 组件复核

使用 `node .\audio-core\qa\verify-audio.cjs $proof` 只读检查源码、原始录音、标注和评估报告。`$proof` 是本轮已有的音频证据目录。独立[弱起实验](qa/weak-v1/README.md) 仅在离线验证目录，未接入产品。

## 快速试听与复核

`Dove/js/audio-ui.js`、`Dove/css/audio-near.css` 从原候选中按离指针的距离显示至多三拍，点击从实测起音前 60 ms 试听最多 420 ms，显式锁拍才会提交。旧锁存在时显示「改锁」，试听行内按 Esc 返回。弱拍可手选，同帧候选按样本号区分，完整下拉选拍、前一帧、后一帧和偏移操作均保留。窗口或音源失效时清空候选。

`$proof` 指向已有本轮音频证据目录时，运行以下命令。取一个未使用的结果前缀，已有凭据不会覆盖。固定指针程序先只读 WAV 和指纹，不读时间标注。评分脚本再对照 `choice-retrospective.json`。浏览器检查使用 Edge 和 Playwright Core，允许通过 `DOVE_CHROMIUM` 与 `DOVE_PLAYWRIGHT` 指定本地路径。运行 `audio-near-music.cjs` 前令 `DOVE_AUDIO_EVIDENCE` 指向本机允许临时写入的 NTFS 测试目录。所有试听检查均在本地静音隔离浏览器运行，不向 AE 发送命令。

```powershell
$prefix = 'recheck' + (Get-Date -Format 'yyyyMMddHHmmss')
node .\qa\audio-cursor.cjs $proof $prefix
node .\qa\audio-cursor-score.cjs $proof $prefix
node .\qa\audio-near-test.cjs $proof $prefix
node .\qa\audio-near-music.cjs $proof "$prefix-music.json"
node .\qa\audio-point.cjs $proof "$prefix-adjacent"
node .\audio-core\qa\verify-audio.cjs $proof
```

评估结论和限制见证据目录的 `临近三拍.md`。固定指针测试与目标附近的回顾测试分开报告。事后知答案可达到的结果不可当成实际手选成功率。验证程序优先读取 `audio-manifest-near.json`，保留 `audio-manifest.json` 作为早期快照。若需要重算早期的 AE 图像数据，可用 `node .\qa\audio-audit.cjs <归档中的ae501目录>` 只读重验，前提是包含原始图像、两轮音频回执及会话补充记录。
