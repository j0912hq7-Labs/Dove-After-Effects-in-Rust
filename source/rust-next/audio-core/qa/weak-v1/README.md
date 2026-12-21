# 弱起识别实验 weak-v1

本目录独立于发布插件。Rust 单文件 `extra.rs` 只由离线验证程序调用，产品内核和 Wasm 均不链接此文件。任何附加候选都只能来自测得的采样变化。周期相似度不产生新的拍点，原有的“最近可靠拍”规则、手选和锁拍全部保留。没有把新实验设为任何用户选项。

## 数据与方法

开发数据由 `train.cjs` 合成，固定 24 个片段，包含持续三音和弦、衰减瞬态、弱起、切分、反相、噪声和不同采样率。另检查持续音和全静音。既有回放数据、ARTBeaT 及 Schubert Winterreise Dataset 的录音和标注均不参与此次实验调参。

选择清单见证据 `weak-v1/split.json`。在打开测试录音之前固定 `weak-v1/lock.json`，核对分析代码、评分器、输入获取脚本、产品检测模块和运行二进制。测试集包括 [BRID v1](https://zenodo.org/records/14051323) 的 12 段巴西打击乐合奏，以及 [GuitarSet v1.1.0](https://zenodo.org/records/3371780) 的 12 段真实吉他录音。许可均为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。BRID 由 Lucas S. Maia、Pedro D. de Tomaz Júnior、Magdalena Fuentes、Martín Rocamora、Luiz W. P. Biscainho、Maurício V. M. da Costa 和 Sara Cohen 发布。GuitarSet 由 Qingyang Xi、Rachel M. Bittner、Johan Pauwels、Xuzhou Ye 和 Juan P. Bello 发布。作者的[已知标注问题](https://github.com/marl/GuitarSet) 可能影响部分条目。程序按原标注如实统计，不根据结果删除条目。原始录音只用于本地测试，不随插件发布。

按时间顺序一对一匹配，先最大化 50 毫秒内的匹配数量，再最小化绝对误差。报告所有标注、全部未指派候选和 30、30000/1001、24 fps 下匹配对的同帧数量。GuitarSet 的节拍和音符起点分开计算，音符只合并时间完全一致的弦。弱起候选按手动提示评估，不能当作自动选拍命中。

| 名称 | 方法 |
|---|---|
| release | 产品音频 ABI 10004 原始主候选 |
| optional | 保留原候选，补充有持续预测残差的短促起音，得分至少 8.0 |
| supported | 额外要求弱起附近存在可复核的重复间隔，局部一致度至少 1.4 |
| focused | 仅保留置信度不低于 0.60 且强度够高或有重复间隔支持的主候选，再加有支持的弱起 |

## 离线复跑

在 `rust-next` 目录下，以新的输出名复核。指定独立 NTFS 构建目录和本轮已有的 `audio/weak-v1` 证据目录。若测试输入已齐全，直接跳过数据获取命令。新机器的本地分析二进制指纹可能受工具链或路径影响，报告会明确标注是否相同。锁定的源程序、发布 Wasm 和输入文件必须吻合。

```powershell
$env:CARGO_TARGET_DIR = Join-Path ([IO.Path]::GetTempPath()) 'DoveAudioStudy'
& .\audio-core\qa\weak-v1\build.ps1 -Target $env:CARGO_TARGET_DIR
node .\audio-core\qa\weak-v1\train.cjs $study synthetic-repeat.json
python -B .\audio-core\qa\weak-v1\fetch.py $study
node .\audio-core\qa\weak-v1\report.cjs $study replay
```

数据程序只对 Zenodo 发布的四个归档按范围读取选中项，检查源记录、许可、归档大小、内容长度、ZIP CRC 和在本地保存的每份文件的 SHA256。未经证实的请求不会写入插件目录。重复测试会排他创建输出，不覆盖现有报告。

`study.cjs seal` 仅用于首次锁定。已有试验数据不能重复作为新规则的独立验证。后续若更改算法，需明确新版本并启用另一组未参与调参的留出录音。
