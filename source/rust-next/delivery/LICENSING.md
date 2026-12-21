# 内容号、通知和离线登记

每个平台各用一份冻结的 Dove 目录。不包含 bin、.debug、原始工程、录音、标注或测试脚本。核对器只读开发记录和明确指定的本地输入。安装和 AE 不参加本流程。下文从 rust-next 执行，使用 Python 3.11 或更新版本。

## 已登记的内容

| 内容号 | 共享输入 | WASM 数 | 随包通知数 | 记录 SHA-256 |
| --- | ---: | ---: | ---: | --- |
| 027029e8 | 92 | 3 | 31 | f89442972c2d7842b4f896b075e3d84a6f45a419e868b0406565703d5b31bc5b |
| ad6853e7 | 96 | 4 | 35 | 3430a21da2f5afedac0e073a7603fcafd87355dab85c2d6a64fed7157a2489bf |

ecb82ae2 另登记为内部验证版。102 个共享输入、4 份 WASM、35 个通知，摘要 `4c31a486e3f3232ede8e90d0839a2afea34e176e26da6d0f7b6b29508be37ae2`。原提示加载器与新版独立工作进程分别以三份代码的整体 SHA-256 核对，混装会被拒绝。没有改动原模型和公开录音的署名。此版本的 engine.wasm 含构建机路径，只允许本地试验。

登记资料在本轮开发记录的 delivery/licensing/profiles/内容号 目录。027029e8 仍引用原始 licensing/Notices。ad6853e7 及此后版本引用各自目录下的 Notices。两个平台均保留对应运行时的 Node 原文和共同的第三方通知。Mac 自检图片只跟随 Mac 工具。专用审核资料、原始依赖包、Rust 源码、录音及参考标注均在交付目录之外。

1. 确认冻结目录以 Dove 结尾，并与 bootstrap 的八位内容号一致。用下列只读命令复验。第一条只比对冻结输入和登记档案，第二条还使用当前已复核的开发依赖及测试工具，第三条检查原有静态反例。第二条在内存重建安装器清单，不会启动安装器或生成 ZIP。
2. 打包入口 bundle.py、整包校验器 verify-release.py、归属校验器 verify-notices.py 都比对同一份登记数据。验证原冻结快照时无需把开发目录改回旧版。验包时以对应版本的安装器模板和 Mac 自检工具为准。
3. 发现任何额外文件、遗漏、未知 WASM、旧新通知混用、运行库或编译证据不符时先保留失败结果，再查明来源。不要删掉校验或将当前开发目录当成缺失快照的替代品。

~~~powershell
$id = 'ad6853e7'
$src = "C:\DoveLab\RN20261219\backup\$id\Dove"
python -B delivery/review-notices.py --source "$src" --content $id --verify
python -B delivery/test-notices.py --source "$src" --content $id --historical-atlas
python -B delivery/test-static.py --source "$src" --content $id
~~~

本机的 --historical-atlas 可选测试读取已保留的 hist1 目录，确认识别旧图集而不允许它发版。没有该记录时可省略。运行 `python -B delivery/test-notices.py --atlas-only` 可仅使用开发目录内的校验代码和内存样本，检查完整图集及异常输入。此命令不登记、不打包、不安装。旧版 124 张的历史核验使用当时冻结的工具。新图集需另行核实 AE 原始回执和实拍画面。

## 下一份冻结输入

登记只用于相同工具链、相同第三方依赖、相同提示模型和明确核对过的可分发文件。组件权属结论仍为 incomplete。首次执行只打印拟登记 SHA-256、完整模块指纹、内容号和与历史快照的变化。检查每个新增和变更文件的来源后，将输出中的 reviewSHA256 原样填入第二条命令。不能用脚本将未知变化自动送入登记。现有档案不覆盖，出现中断时保留 .review- 开头的待核对目录。

~~~powershell
python -B delivery/review-notices.py --source "$src" --content $id
python -B delivery/review-notices.py --source "$src" --content $id --approve "已复核的64位摘要"
python -B delivery/review-notices.py --source "$src" --content $id --verify
python -B delivery/test-notices.py --source "$src" --content $id
~~~

这里使用新内容号和对应快照替换上例的 $id 与 $src。--approve 仅确认所登记的本地文件集合。它不会证明模型来源、法律权属、公开发布授权、二进制从源码构建成功或操作系统签名。登记默认核对同一 rust-next 的 6 份 Cargo.toml、3 份 Cargo.lock、音频构建入口和提示模型源码。若使用另外保存的开发证据，可增加 --dev 指向其 rust-next 根目录。同一内容号的资料只能创建一次。

### 真实卡片图集

先通过 qa/chocolate-qa.cjs 的图集导入流程完成审核。拟登记和登记时都要加 `--atlas-tag TAG`。TAG 为 cocoa 后跟非零开头的批号，指向 `studio/rig/gallery-release-32/atlas-review/imports/ae501/TAG`，不能传任意路径。已登记后的 --verify 从原记录重放，亦可带上同一标签核对。

- 必须是 eligible 为 true、review 为 false 的单次同源导入。只允许经核验的自制巧克力镜头，A 为 640 × 360，B 为 960 × 540，合成为 640 × 360。审核记录的来源、导入工具、渲染核心、双页脚本位置、图集索引和批次原始摘要必须同时匹配。
- 顺序和类别固定为 104 张库卡、17 张运镜卡，共 121 张不同 PNG、1452 帧。删除的画中画、狭缝和轮毂开窗不得以同数替换、改名图片或单独海报混入。封面只取本卡 12 帧内的一个位置，单独核对封面偏移和原始峰值。
- 每张图集只允许 1728 × 324 的 RGB8 sRGB PNG，含 12 帧，每帧 288 × 162，6 列、30 fps。检查 PNG 块、校验码、Paeth 扫描行及尾部，核对每张完整图片和原导入凭据。逐格像素核验仍由原导入工具负责。
- 任何只供对照的历史图集、多内容混合、残缺图集、脚本未同步或渲染实现后改的输入都需要重新取得同源证明。不得把 trace.json、原始截帧、参考图、工程和附加元数据放进插件目录。

### 新增 WASM 或新依赖

先对冻结目录中的新文件做只读初检。用实际名称替换下例中的 example.wasm。命令只接受文件名，报告字节数、SHA-256、可见编译器标记和其他未登记模块。它不会批准这个模块。

~~~powershell
python -B delivery/review-notices.py --source "$src" --content $id --inspect-module "example.wasm"
~~~

新模块必须单独核对源文件和实际构建命令。Cargo 构建要保留锁文件、目标依赖树、编译器版本和所选包的原始许可。直接 rustc 构建要保留输入哈希、完整参数、所用标准库通知及独立构建比对结果。有模型或数据来源时另核对归属、许可、处理过程和可随包提供的范围。完成后再按内容代际扩展 notice-profiles.py、双平台通知清单、构建输入校验、负例和实机验收，保留旧版本规则。禁止用改名、空锁文件或临时放宽文件范围的方式接入。

## 成包后复验

~~~powershell
python -B delivery/verify-release.py "$winZip" --source "$src" --platform win --content $id
python -B delivery/verify-release.py "$macZip" --source "$src" --platform mac --content $id
python -B "$lic\verify-notices.py" "$winZip" --source "$src" --content $id
python -B "$lic\verify-notices.py" "$macZip" --source "$src" --content $id
~~~

$lic 是本轮记录的 delivery/licensing 绝对路径。第一组核对完整模板、安装器、压缩包条目、Mac 检查工具及通知，第二组专门核对内容指纹、平台、运行时、通知与总清单。两组都是离线只读。清单摘要用于本地一致性复核。独立保存审核摘要并核对可信来源，不能将同一目录中的摘要视作签名。
