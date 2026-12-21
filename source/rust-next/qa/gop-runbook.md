# 长 GOP 倒放与屏幕复核

供本轮唯一 AE 操作者使用。脚本在 next/rust-next/qa，测试片和记录在原计划 continuation/20261219-rust/gop-audit。工程、私人媒体、用户路径和原始诊断均不进入测试素材或公开包。

## 离线先验

在 rust-next 目录运行。开发机使用 Python 3.11+、NumPy、本机已有 FFmpeg、ffprobe 和已核对的 Node 22.14.0。视频编解码采用单线程软件路径。

~~~powershell
python -B qa/gop-fixture.py verify
node qa/gop-test.cjs
python -B qa/gop-display.py selftest
python -B qa/gop-display-test.py
node qa/gop-boundary.cjs 3cba135b
~~~

gop-fixture.py original 只读取本轮已知散列的独立工程副本、两个已知文件名和已固定散列的源片元数据。脱敏结果已保留，普通复核无需再运行。make --tag <新目录名> 可另生成测试片，不能覆盖已锁定的 labels-v1。

## 限定的实机入口

1. 唯一操作者先确认没有并发脚本或未配对写入。使用本轮 ae501 独立副本，原始 fixture.aep 冷开，活动合成 #2、47 层、85 项、8 bpc、未编辑。保留验证面板，不碰实际用户工程。C 盘可用空间高于 7 GiB（这批为小尺寸受控画面，已另行核对 C 盘动态余量），物理内存余量高于 8 GiB。条件不符先暂停。
2. 核实本轮 DOVE_LAB 为 C:\DoveLab\RN20261219、DOVE_WRITE_LOCAL 为 1。用 status 核对内容号、验证扩展、文件散列、根合成签名、会话和活动合成。tag 每轮唯一，以下示例为 gop1。
3. run 在初始条件通过后仅新建专用对照合成、倒放合成和一个媒体，完成后停在局部 61 帧、显示 108061。它不会替你启动 AE、打开、保存、关闭工程、删除项目项、修改原始合成层或更改安全设置。

~~~powershell
node qa/gop-live.cjs ae501 gop1 status
node qa/gop-live.cjs ae501 gop1 run
~~~

输出位于 C:\DoveLab\RN20261219\ae501\pending\gop\<内容号>\gop1。每个请求先写 intent，收到宿主回执再写 reply，PNG 末块完整并解析后写 done。75 张基准图包括首张请求、10 次跳入、12 张 GOP 边界、8 张切点整数样本、17 个分数样本、3 组 15 次 CTI 穿梭及 3 张延后急停图、20 个正放对照和 1 张返回图。

中断后先查 status。存在 intent 没有 reply 时停止，不得重发。已知回执齐全且只剩磁盘等待或后处理时，在原会话、原代码、原活动合成中使用 resume，零强度阶段使用 resume-zero。它们只接续未发出的步骤。出现错版、旧文件、状态不明时保留现场交由操作者判断。不复用失败 tag。本次 gop1 目录出现 pause.txt 时，下一次提交前会停止。

## 实例归零

run 测独立合成和解码。验证插件时，主操作者在该合成局部 61 帧选普通、全画面、手动 12 帧，关闭节拍、丝滑和叠加，点一次转场「闪白」。等实机绑定，先常速看效果，再将本实例主强度调成 0 并等回执。

~~~powershell
node qa/gop-live.cjs ae501 gop1 zero
node qa/gop-review.cjs "$caseRoot" base
node qa/gop-review.cjs "$caseRoot" zero
node qa/gop-live.cjs ae501 gop1 back
~~~

zero 不改实例，核对 13 张图、双侧 ID、切口、全画面模式和唯一绑定。back 切回 #2，不自动保存或删除。剩余操作由唯一操作者判断。视觉指标失败时保留原结果，脚本返回 2。独立复核时保留内容号及 tag 两级目录原名。

## 屏幕可见帧

复核器只读取操作者另行取得的、允许留存的测试画面。它不截图、不读取鼠标、不访问桌面。保留完整上下两行码和中部运动方框，不要拍到个人画面。录制尽量高于 30 fps。只在局部 61 帧以后的倒放段评估显示轨迹，避免与前段同源帧号混淆。

将一份名为 viewport.mp4 或同主名 MKV、MOV、AVI 的视频放在当前待归档目录，保留同轮 base-start.json。扩展名使用小写，源文件小于 1 GiB、不超过 180 秒和 30,000 帧。默认只读，--emit 新建 viewport-trace.json。更换 --case 主名可留多轮。下列区域只作示例。

~~~powershell
python -B qa/gop-display.py inspect --content $id --tag gop1 --case viewport --roi 84,118,320,180 --emit
~~~

无编辑界面或黑边的完整画面可用 --roi full。否则在文件原生像素中依次输入左、上、宽、高，起点 0,0。ROI 只含预览内容，允许录屏或预览拉伸为非 16:9。建议先不加 --emit 检查裁切。错位、遮挡、低对比度和无法解码都保留失败状态，不猜测失败帧。

需区分操作时段时，在同目录另放 viewport.events.json。首个视频 PTS 为 0 毫秒，结束点不含在窗口内。target 取局部合成帧 61–1020。play 表示沿时间轴正向播放倒放段，backwards 表示反向穿越。

~~~json
[
  {"kind":"cold","begin":0,"end":850,"target":61},
  {"kind":"play","begin":1000,"end":4600},
  {"kind":"jump","begin":4800,"end":5900,"target":541,"input":4900,"clock":"estimate"},
  {"kind":"stop","begin":6100,"end":6800,"target":301,"input":6180,"clock":"same-pts"}
]
~~~

只有真实输入与录屏共享可核对的时间基准时才用 same-pts。普通手记只用 estimate 或省略 input、clock。输入前已经显示目标时，不报告新的响应耗时。急停需连续出现目标至少 150 毫秒且不少于三张有效录制帧。首个目标、回跳、最终停稳分别记账。间隔大于中位数 1.8 倍列为录制缺口。移动段报告可见 ID 跳跃、逆向变化与超过 100 毫秒的长停留下界。低采样率、AE、操作系统和录屏端均可影响观察。

## 验收边界

- 首次请求指本次导入后第一张，未清空 AE、系统或驱动缓存。
- 一次脚本调用内的连续 CTI 赋值只核对急停前后状态，实际鼠标穿梭、连续拖动和可见停顿仍需单独录屏。
- 子帧的源时间读值与 PNG 帧码分开。60.75、61、61.25、61.5、61.75 位置的预期源帧依次为 60、959、959、959、958。
- 每轮保留源帧码、对照帧、亮度网格、色块位置、Alpha、PNG 摘要和等待时间。出现异常时先区分源片、重映射、解码、转场、预览和录屏。
- 受控片与原片的分辨率、编码、GOP、帧率和重映射不同，需分别验收。