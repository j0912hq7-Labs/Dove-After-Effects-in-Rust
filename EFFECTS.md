# 121 个效果和参数

> 参数表取自 `5f5c1dd8` 的源码。现在发布的安装包是 `f8c76876`，效果仍是这 121 个；它的源码还没有放进仓库。

这里收录现在能新建的全部 **121 个效果**：104 个转场、光效、质感、抠像和故障，17 种 3D 运镜。参数从面板和脚本的源码里核对过。

每个效果都在 Windows 的 AE 2027（`27.0x78`）里渲染了 12 帧，一共 **1,452 帧**。想看会动的，去 **[网站上的巧克力墙](https://j0912hq7-labs.github.io/Dove-After-Effects-in-Rust/#effects)**，点一块掰下来看。

---

## 总览与分类统计

| 分类章节 | 分类标识 | 款数 | 宿主执行引擎 | 输入拓扑要求 |
| :--- | :---: | ---: | :--- | :--- |
| [一、内容衔接](#一内容衔接19-款) | `blend` | **19 款** | `DoveLive` / `DoveAdapter` / `DoveHeritageWriter` | 双镜头切点为主（`雾化渐显`/`墨染晕开` 单双镜通用） |
| [二、电影光效与叠加](#二电影光效与叠加20-款) | `light` | **20 款** | `DoveLive` / `DoveHeritageWriter` / `DoveStack` | 任意时间指针位置（其中 13 款 `+` 叠层每点新增一层） |
| [三、流体光学与变形](#三流体光学与变形28-款) | `texture` | **28 款** | `DoveLive` / `DoveAdapter` / `DoveHeritageWriter` | 单镜头指针居中或双镜头切点连续速度场 |
| [四、AI 主体 Roto](#四ai-主体-roto10-款) | `roto` | **10 款** | `DoveRoto` / `DoveHeritageWriter` + `vision.wasm` | 4 款双镜头重叠 Roto + 1 款逐帧深度视差 + 5 款动态主体特效 |
| [五、故障与时间切片](#五故障与时间切片27-款) | `glitch` | **27 款** | `DoveAdapter` / `DoveStack` + `DoveHeritageWriter` | 3 款连续时域/拉丝转场 + 24 款独立可叠加故障层 |
| [六、3D 摄像机运镜](#六3d-摄像机运镜17-款) | `camera` | **17 款** | `DoveCamera` (`camera.jsx` + `cam-math.js`) | 单镜头或选定范围三维空间机位与光学焦距驱动 |
| **合计** | — | **121 款** | **104 款主库效果 + 17 款 3D 摄像机运镜** | **1,452 帧 AE 2027 实拍图集 100% 对应** |

### 全局通用控制维度（所有卡片共享）

- **主强度包络（`master` / `amount`）**：主库转场支持 `0–200%` 千分位（`0.001`）精度与 `m×r` / `r²` 首档 `1%` 微调曲线；设为 `0%` 时，在 AE 2027、8 位、占位画面上量过（`f8c76876` 加最后一处修复之前的构建）：104 张里 100 张和原片逐字节相同，另外 4 张主体卡在那个位置拒绝执行。
- **时间窗口与音频锁拍**：支持自动或手动帧长（`durationFrames`）、切点峰值偏移（`peak`）、C² 进度曲线编辑（预设曲线 + ≤128 点自由多点 + 读取 AE 时间重映射）及零帧偏差重音锁拍（`-1 / 0 / +1` 帧微调）。
- **作用范围与三轴立体震动**：支持 `全画面` 与 `选层及下方`（局部范围严格保护上方字幕与 UI 图层）；可独立叠加 `DoveShake` 六自由度（X/Y/Z 位移 + 俯仰/偏航/滚转）立体震动球与多点包络。
- **历史旧工程兼容说明**：早期版本中的 3 款开窗效果（`portal` 轮毂开窗、`slit` 横缝展开、`pip` 画中画）已按产品收口决议从新建面板与 `121` 项图集中移除，但其完整参数定义、时钟表达式以及 100 余个 2.8.5 / 3.x / 5.0 / 5.1 历史别名仍保留在宿主兼容层中，打开已有旧 `.aep` 工程可原样读取、调参与无损移除。

---

## 一、内容衔接（19 款）

与官网 `blend` 筛选组 1:1 对应：涵盖 2.8.5 传承的 8 款多通道内容感知溶融、2 款跨镜头多尺度 NCC 物体几何锚点匹配，以及由 Rust SIMD 7 通道 `grad_wipe_map`、泰森半平面晶格、四叉树分割、可可浇注/液态玻璃折射、3D 折页与百叶快门驱动的 9 款双源空间过渡。

| # | 中文名称 | 唯一 ID（及常用搜索别名） | 引擎与拓扑 | 核心机制说明 | 代表可调参数（含范围与默认值） |
| ---: | :--- | :--- | :--- | :--- | :--- |
| 001 | **智能衔接** | `smart`<br><sub>别名: `smart-silk` `智能丝滑`</sub> | Live · 双镜头切点 | 综合 A/B 两侧色彩相似度、亮度分布与主体权重（默认 `40%`）自动解算衔接次序；丝滑模式下接入 `vision.wasm` 逐帧主体距离场、光流与深度引导。 | `主强度 master` (0–200%, 默认 100%) · `主体先行 mapSubject` (40%) · `相似先融 mapSimilar` (55%) · `灰度图引导 mapLuma` (30%) · `柔和度 softness` (45%) |
| 002 | **相似先融** | `similar`<br><sub>别名: `similar-dissolve`</sub> | Live · 双镜头切点 | 纯色彩/亮度相似域优先溶融（`mapSimilar=100%`），彻底剥离扭曲、色散与发光（全部置 `0`），配高柔和度（`88%`）与 `丝滑` C² 曲线，专用于安静叙事切点。 | `相似先融 mapSimilar` (100%) · `柔和度 softness` (88%) · `平滑 smooth` (85%) · `进度曲线` (丝滑 `[0.32,0.07 → 0.68,0.93]`) |
| 003 | **亮部先行** | `bright`<br><sub>别名: `luma-hi` `luma-reveal`</sub> | Live · 双镜头切点 | 高光区域率先显露后一镜头（`mapLuma=84%, lumaBright=1`），支持切入「原片反光」配方（保留原时间线连续运动，迎光仅改交界前、余光仅改交界后，8 bpc 低档采用 Rust 单调有界增益防死档）。 | `灰度图引导 mapLuma` (84%, 亮部先行) · `迎光 inLight` (65% / 原片反光 20%) · `余光 outLight` (0%) · `衔接起止 levelsLow/High` (20%–80%) · `边缘发光 edgeGlow` (20%, 宽 7px) |
| 004 | **暗部先行** | `dark`<br><sub>别名: `luma-lo` `luma-reveal`</sub> | Live · 双镜头切点 | 暗部阴影率先渗透（`mapLuma=70%, lumaBright=0`），辅以 `40%` 有机边界蠕动与轻度柔焦（`28%`），配合 `渐出` 曲线在夜景与暗调车戏中自然交接。 | `灰度图引导 mapLuma` (70%, 暗部先行) · `相似先融 mapSimilar` (30%) · `自然蠕动 organic` (40%) · `柔焦 blur` (28%) · `主体先行 mapSubject` (40%) |
| 005 | **颜色先行** | `color`<br><sub>别名: `color-first` `色彩先融`</sub> | Live · 双镜头切点 | 拾取目标主色相按容差范围优先过渡（`mapColor=70%, colorRange=36%`），叠加双 `LIGHTEN` 空间色彩分离（`34%`）与边缘色散（`24%`），反相下保持满 Alpha 不黑屏。 | `颜色先行 mapColor` (70%) · `颜色范围 colorRange` (36%) · `引导色 bridgeColor` · `色彩分离 rgb` (34%) · `柔光 bloom` (30%) · `边缘色散 lensCA` (24%) |
| 006 | **轮廓先行** | `edges`<br><sub>别名: `edge-neon` `霓虹轮廓`</sub> | Live · 双镜头切点 | Sobel 梯度边缘轮廓先行显影（`mapEdges=60%`），真实轮廓线附着暖色发光前缘（`edgeGlow=30%, edgeWidth=6px`），辅以有机扭动（`42%`）。 | `轮廓先行 mapEdges` (60%) · `相似先融 mapSimilar` (40%) · `边缘发光 edgeGlow` (30%) · `发光宽度 edgeWidth` (6px) · `画面扭动 wriggle` (42%) |
| 007 | **雾化渐显** | `mist`<br><sub>别名: `mist-dissolve`</sub> | Live · 单/双镜通用 | 高平滑（`90%`）大尺度液态雾化扩散（`flowSize=90%, blur=45%, bloom=40%`），零色散零扭动，像水汽漫过镜头完成柔和过渡。 | `平滑 smooth` (90%) · `柔和度 softness` (80%) · `柔焦 blur` (45%) · `液态流动 flow` (45%, 尺度 90%) · `柔光 bloom` (40%) |
| 008 | **墨染晕开** | `ink`<br><sub>别名: `ink-bloom` `水墨晕染`</sub> | Live · 单/双镜通用 | 高强度域扭曲有机蠕动（`organic=85%, wriggle=55%`）模拟浓墨在宣纸/可可浆中的不规则晕染前缘，配 `渐出` 曲线收尾。 | `自然蠕动 organic` (85%) · `画面扭动 wriggle` (55%) · `相似先融 mapSimilar` (45%) · `液态流动 flow` (38%, 尺度 30%) · `柔和度 softness` (40%) |
| 009 | **物体匹配** | `match`<br><sub>别名: `object-match` `主体对位`</sub> | Live · 双镜头切点 | 跨镜头几何对位过渡（`match=85%`）：支持手动标定或由 `vision.wasm` 多尺度 NCC 搜索前镜头细节在后镜头中的坐标（`X/Y`）、缩放比与旋转角（`±45°`），校验原图 SHA-256 确认后才落盘。 | `物体匹配 match` (85%) · `A/B 匹配点 matchAX/AY/BX/BY` (0–100%) · `大小比例 matchScale` (40–250%) · `匹配旋转 matchRot` (-45°..45°) · `补边 edgeMode` (镜像/平铺/关) |
| 010 | **匹配漏光** | `matchleak`<br><sub>别名: `object-match` `智能物体匹配`</sub> | Live · 双镜头切点 | 在跨镜头物体几何锚点对齐（`match=80%`）的同时，沿交接切点注入暖调胶片漏光（`leak=60%`）与轻闪白（`10%`），掩蔽大角度透视跳变。 | `物体匹配 match` (80%) · `漏光 leak` (60%) · `闪白 flash` (10%) · `A/B 匹配点与比例` · `匹配旋转 matchRot` (-45°..45°) |
| 011 | **渐变擦除** | `gradientwipe`<br><sub>别名: `gradient-wipe` `极致渐变擦除`</sub> | Adapter33 · 双镜头切点 | Rust SIMD `grad_wipe_map` 7 通道内容感知渐变擦除旗舰（`540×960` 仅 `7.36–13.50 ms`）：内置经典模式与模式 `0–9`（七通道融合/方向/明暗/轮廓/选色/景深/主体/切片/细胞/风化），扁平 GPU `ADBE Gradient Wipe` + `EdgeFront` 发光前缘 + `Dove_` 前缀护栏（绝不篡改用户自带渐变擦除）。 | `引导模式 gwMode` (-1..9, 11种) · `擦除方向 wipeAngle` (-180°..180°) · `柔和度 softness` (0–100%, 默认 12%) · `七通道权重 gwSimilar/Luma/Edges/Color/Depth/Subject/Slices` · `衔接起止 gwLow/gwHigh` (间隔≥2%) |
| 012 | **卡片翻转** | `cardflip`<br><sub>别名: `card-flip-3d` `立体翻卡`</sub> | Adapter33 · 双镜头切点 | 双面连续动态视频 3D 透视翻转：正面实时播放前镜头连续帧，翻过 `90°` 切面无缝交接后镜头连续帧（要求双侧均为完整连续色彩输入，支持 8/16/32 bpc）。 | `主强度 amount` (0–100%, 默认 60%) · `翻转角度 turn` (30°–360°, 默认 180°) · `时长 durationFrames` · `进度曲线 curve` |
| 013 | **细胞融合** | `cells`<br><sub>别名: `细胞融合（机制原型）` `cell-fusion`</sub> | Adapter33 · 双镜头切点（机制原型） | 基于连续几何密度场的两团有机细胞接触、形变与互补 Alpha 融合过渡（标注为机制原型 `prototype`）。 | `主强度 amount` (0–100%, 默认 60%) · `形态种子 seed` (0–1000, 默认 7) · `融合柔和度 radius` (1–100, 默认 35) |
| 014 | **熔岩可可浇注** | `molten-cocoa-pour`<br><sub>别名: `熔融可可倾泻`</sub> | Heritage Live · 双镜头切点 | 模拟浓稠热可可浆自上而下倾泻覆盖前镜头：双三次贝塞尔流束前缘随浓稠度与流束数量动态起伏，边缘带暖金高光晕与轻微棱镜色散。 | `主强度 master` (默认 72%) · `浓稠度 viscosity` (10–100%, 默认 55%) · `流束数 drips` (2–18, 默认 7) · `色散 moveChroma` (0–200%, 默认 22%) · `光晕 moveHalo` (38%) |
| 015 | **液态玻璃折射** | `liquid-glass`<br><sub>别名: `液态玻璃`</sub> | Heritage Live · 双镜头切点 | 高折射率液态玻璃波前推进镜头交接：独立解算折射率（`IOR 1.10–2.20`）引起的法向扭曲与红蓝棱镜色散分离。 | `主强度 master` (默认 72%) · `折射率 moveIor` (1.10–2.20, 默认 1.50) · `色散 moveChroma` (0–200%, 默认 35%) · `流动幅度 meltDepth` (36%) · `运动方向 moveAngle` (36°) |
| 016 | **泰森棱面碎裂** | `voronoi-shatter`<br><sub>别名: `晶格碎裂`</sub> | Heritage Layout · 双镜头切点 | 由 Rust `heritage-core/src/layout.rs` 半平面裁剪生成严格闭合无空块的泰森（Voronoi）多边形晶格（`99,999` 种子零空多边形证明），前镜头晶块按径向速度与旋散角飞出并显露后镜头。 | `主强度 master` (默认 74%) · `分块数 facetCount` (2–100, 默认 18) · `形态种子 facetSeed` (1–99999, 默认 41) · `碎片行程 facetTravel` (58%) · `旋散角度 facetRoll` (-90°..90°, 默认 24°) |
| 017 | **巧克力块拼切** | `quadtree-mosaic`<br><sub>别名: `mosaic-dissolve`</sub> | Heritage Layout · 双镜头切点 | 基于面积加权伪随机四叉树（Quadtree）将画面递归细分为不对称巧克力几何方块，按空间横坐标与种子相位差依次平滑翻转至下一镜头。 | `主强度 master` (默认 100%) · `分块数 facetCount` (4–32, 默认 12) · `形态种子 facetSeed` (1–99999, 默认 41) · `分区时差 facetDelay` (0–100%, 默认 62%) |
| 018 | **立体折页翻屏** | `paper-fold-3d`<br><sub>别名: `3D 折页翻屏`</sub> | Heritage Live · 双镜头切点 | 沿任意角度折痕掀开当前镜头，独立渲染折页背面漫反射高光带与折痕曲率半径，修复了早期实现中 `32%` 进度处的透视黑洞。 | `主强度 master` (默认 72%) · `折线方向 foldAngle` (-180°..180°, 默认 -34°) · `折痕半径 foldRadius` (4–360px, 默认 80px) · `纸背浓度 foldBack` (0–100%, 默认 72%) |
| 019 | **百叶光栅快门** | `louver-shutter`<br><sub>别名: `louver-fold` `百叶折切`</sub> | Heritage Live · 双镜头切点 | 多组倾斜光学百叶光栅按统一相位收窄开启，顺滑显露底层后镜头；采用满覆盖几何模板，彻底消除百叶接缝处的 Alpha 漏底。 | `主强度 master` (默认 72%) · `折线方向 foldAngle` (-180°..180°, 默认 16°) · `叶片宽度 moveWidth` (4–420px, 默认 74px) · `边缘羽化 foldFeather` (0–80px, 默认 6px) |

## 二、电影光效与叠加（20 款）

与官网 `light` 筛选组 1:1 对应：包含 7 款主轨电影光效、暖金柔扫与 EV 级宽银幕光晕转场，以及 13 款每点一次独立新增一层调整层的光学与光栅叠层（5 款经典光效/柔焦/切片叠加支持切换 5.0 扩展响应曲线 + 8 款法芙娜散景/拉丝耀斑/暗角/微粒/柔焦/光栅叠层）。

| # | 中文名称 | 唯一 ID（及常用搜索别名） | 引擎与拓扑 | 核心机制说明 | 代表可调参数（含范围与默认值） |
| ---: | :--- | :--- | :--- | :--- | :--- |
| 020 | **超跑剪辑** | `supercar`<br><sub>别名: `supercar-whip` `超跑瞬切`</sub> | Live · 单/双镜通用 | 针对汽车与金属反光调校的复合光影切点：暗部基底托底（`mapLuma=55%, lumaBright=0`），在峰值叠加锐利边缘发光（`35%`）、瞬时闪白（`30%`）、镜头边缘色散（`35%`）与柔光（`30%`）。 | `边缘发光 edgeGlow` (35%) · `闪白 flash` (30%) · `边缘色散 lensCA` (35%) · `柔光 bloom` (30%) · `液态流动 flow` (20%) · `画面扭动 wriggle` (12%) |
| 021 | **边缘发光** | `burn`<br><sub>别名: `edge-glow-burn` `炽焰边缘发光`</sub> | Live · 单/双镜通用 | 高光引导的胶片灼烧发光前缘（`edgeGlow=70%, mapLuma=60%`），配合 `30%` 柔光扩散，能量集中于画面明暗交界线而非全屏铺白。 | `边缘发光 edgeGlow` (70%) · `发光宽度 edgeWidth` (2–40px, 默认 12px) · `灰度图引导 mapLuma` (60%) · `柔光 bloom` (30%) · `光色 lightColor` |
| 022 | **剪影先行** | `silhouette`<br><sub>别名: `silhouette-first`</sub> | Live · 单/双镜通用 | 先抽离高对比亮部剪影（`silhouette=80%, mapLuma=70%`）并勾勒 `25%` 边缘辉光，再在峰值后还原完整色彩层次。 | `剪影先行 silhouette` (80%) · `灰度图引导 mapLuma` (70%, 亮部) · `边缘发光 edgeGlow` (25%) · `光色 lightColor` |
| 023 | **闪白** | `flash`<br><sub>别名: `flash-burn` `白光过曝柔闪`</sub> | Live · 单/双镜通用 | 最常用的鼓点卡点白闪：默认仅含纯净闪白（`55%`）与柔光（`30%`），零多余色散与扭曲；单镜头无前驱时走四层原生可编辑光效快路径，支持切换「保留高光」模式与 Rust 分通道零扩展双卷积实时拖动草图。 | `主强度 master` (0–200%) · `闪白 flash` (55%) · `柔光 bloom` (30%) · `保留高光 highlightSafe` (0/1 切换) · `光色 lightColor` |
| 024 | **漏光** | `leak`<br><sub>别名: `velvet-leak` `丝绒漏光`</sub> | Live · 单/双镜通用 | 模拟电影摄影机暗盒边缘透入的暖琥珀有机漏光（`leak=70%`），伴随轻度流动感（`30%`）与柔光（`25%`），可自定义漏光色温。 | `漏光 leak` (70%) · `漏光色 leakColor` (默认暖琥珀 `[1,0.55,0.25]`) · `柔光 bloom` (25%) · `液态流动 flow` (30%) · `闪白 flash` (15%) |
| 025 | **焦糖金光柔扫** | `golden-caramel-flare` | Heritage Live · 单/双镜通用 | 斜向（`-28°`）丝绸质感的焦糖金光带横掠画面，光带像素宽度、镜内功率、柔和光晕与轻快门拖尾四项彼此解耦可调。 | `主强度 master` (默认 68%) · `运动方向 moveAngle` (-28°) · `光带宽度 moveWidth` (2–360px, 默认 96px) · `镜内效果 movePower` (100%) · `光晕 moveHalo` (52%) |
| 026 | **电影光晕闪切** | `anamorphic-halation`<br><sub>别名: `halation-flash` `光晕闪白`</sub> | Heritage Live · 单/双镜通用 | 模拟变形宽银幕电影镜头的水平琥珀色拉丝光晕与胶片乳剂红橙反光（Halation），峰值曝光增量支持以 `EV` 为单位精确控制。 | `主强度 master` (默认 100%) · `运动模糊 moveBlur` (70%) · `拖影长度 moveShutter` (60%) · `光晕 moveHalo` (56%) · `曝光增量 moveExposure` (0–2.00 EV, 默认 0.55 EV) |
| 027 | **+ 闪白** | `fx-flash`<br><sub>别名: `+闪白`</sub> | Stack · 独立叠加层 | 每点一次在当前指针处独立新建一层可自由叠放的闪白调整层（不替换底层已有转场）；保留 `0.5` 连续峰值中点，支持一键切换经典响应与 `5.0 曲线`（`0–200%` 扩展强度）。 | `强度 amount` (0–100%, 默认 65%) · `白色覆盖 veil` (40%) · `锐度 sharp` (45%) · `持续 sustain` (0–100%) · `光色 color` · 可选 `5.0 强度 intensity50` |
| 028 | **+ 漏光** | `fx-leak`<br><sub>别名: `+漏光`</sub> | Stack · 独立叠加层 | 独立叠加一层方向与光斑半径可控的暖色有机漏光调整层，可叠在任意运镜或硬切上方营造呼吸感。 | `强度 amount` (默认 70%) · `大小 size` (10–100%, 默认 60%) · `方向 angle` (-180°..180°, 默认 -20°) · `漏光色 color` · 可选 `5.0 曲线` |
| 029 | **+ 柔光** | `fx-glow`<br><sub>别名: `native-glow` `+柔光`</sub> | Stack · 独立叠加层 | 独立叠加一层阈值辉光（柔光）调整层；内部读取 `thisProject.bitsPerChannel` 自动分离 8/16 位整数与 32 bpc 浮点处理，彻底消除跨位深切换时的黑位抬升与半透明溢边。 | `强度 amount` (默认 60%) · `阈值 threshold` (0–100%, 默认 55%) · `半径 radius` (1–100, 默认 35) · `持续 sustain` (0–100%) |
| 030 | **+ 柔焦** | `fx-blur`<br><sub>别名: `native-blur` `+柔焦`</sub> | Stack · 独立叠加层 | 独立叠加一层补边保护的镜头柔焦调整层，支持在「全向柔焦 / 横向拉丝 / 纵向拉丝」三种散焦形态间切换，不漏透明黑边。 | `强度 amount` (默认 60%) · `方式 style` (0 柔焦 / 1 横向 / 2 纵向) · `时长 durationFrames` · 可选 `5.0 模糊倍率 blur50` (0–300%) |
| 031 | **+ 切片** | `fx-slices`<br><sub>别名: `+切片`</sub> | Stack · 独立叠加层 | 独立叠加一层可控条带数与随机种子的几何切片错位调整层，适合在副歌重拍处给单镜头增添瞬时切分节奏。 | `强度 amount` (默认 75%) · `错位距离 shift` (0–100%, 默认 45%) · `切片数量 count` (2–30, 默认 9) · `随机种子 seed` (1–99, 默认 7) |
| 032 | **+ 可可金光斑** | `fx-ov-cocoa-gold-bokeh`<br><sub>别名: `ov-cocoa-gold-bokeh`</sub> | Stack · 电影氛围叠层 | 程序化生成多枚暖金焦外散景光斑（Bokeh Orbs），随时间微幅上浮漂移并柔和明灭，零静态视频素材依赖。 | `强度 amount` (默认 65%) · `光斑大小 orbSize` (5–100%, 默认 42%) · `焦外柔度 orbSoft` (48%) · `漂移 drift` (35%) · `随机种子 signalSeed` (7) · `光色 color` |
| 033 | **+ 棱镜漏光** | `fx-ov-prism-leak`<br><sub>别名: `ov-prism-leak`</sub> | Stack · 电影氛围叠层 | 双色光学棱镜溢光叠层：主光斑（琥珀橙）与次级折射光斑（深紫罗兰）按指定光向掠过画幅边缘。 | `强度 amount` (默认 68%) · `光幅 lightSpan` (5–100%, 默认 74%) · `光向 lightAngle` (-180°..180°, 默认 35°) · `棱镜泛光 prismGlow` (58%) · `主色/渐变尾色` |
| 034 | **+ 电影拉丝扫光** | `fx-ov-anamorphic-sweep`<br><sub>别名: `ov-anamorphic-sweep` `anamorphic-streak`</sub> | Stack · 电影氛围叠层 | 宽银幕变形镜头水平拉丝耀斑横扫叠层（已校准为纯正水平拉丝扫掠方向），可精确设定光心高度与扫光行程。 | `强度 amount` (默认 70%) · `光带宽度 sweepWidth` (1–100%, 默认 32%) · `扫光行程 sweepTravel` (-100%..100%, 默认 44%) · `光心高度 sweepHeight` (50%) · `光色` |
| 035 | **+ 丝绒暗角呼吸** | `fx-ov-velvet-vignette`<br><sub>别名: `ov-velvet-vignette`</sub> | Stack · 电影氛围叠层 | 法芙娜深咖丝绒质感暗角呼吸叠层：暗角半径随余弦包络轻柔收缩再舒张，把观众视线收拢至自定义焦点坐标。 | `强度 amount` (默认 60%) · `暗角半径 vignetteSpan` (10–150%, 默认 86%) · `呼吸幅度 breath` (32%) · `中心 focusX / focusY` (50%, 50%) · `暗角底色` |
| 036 | **+ 胶片微粒光晕** | `fx-ov-film-halftone`<br><sub>别名: `ov-film-halftone`</sub> | Stack · 电影氛围叠层 | 模拟胶片银盐微粒跳动与暖色乳剂柔光漫射（Halftone & Film Grain Bloom），颗粒尺度与刷新帧率可调。 | `强度 amount` (默认 58%) · `微粒尺寸 grainSize` (1–100%, 默认 14%) · `颗粒密度 grainNoise` (28%) · `光晕 filmBloom` (55%) · `变化频率 signalRate` (24 Hz) |
| 037 | **+ 暖调闪白脉冲** | `fx-ov-flash-pulse`<br><sub>别名: `ov-flash-pulse` `闪白叠加`</sub> | Stack · 电影氛围叠层 | 暖奶油色泽（`[1, 0.94, 0.84]`）径向柔光脉冲叠层，中心柔和过曝并伴随全画幅柔光泛起，比冷白直闪更温润耐看。 | `强度 amount` (默认 66%) · `脉冲半径 pulseRadius` (5–150%, 默认 75%) · `泛光 pulseGlow` (0–100%, 默认 60%) · `光色 color` |
| 038 | **+ 高光柔焦** | `fx-ov-soft-focus`<br><sub>别名: `ov-soft-focus` `柔焦叠加`</sub> | Stack · 电影氛围叠层 | 模拟古典柔焦滤镜（Pro-Mist / Soft-FX）：在保持画面主体结构清晰的前提下，让高光区向外晕开一层细腻朦胧雾光，已通过 8/16/32 bpc 跨位深回归核验。 | `强度 amount` (默认 64%) · `失焦半径 softRadius` (0–80px, 默认 18px) · `柔光阈值 softThreshold` (0–100%, 默认 70%) · `柔光 softGlow` (52%) |
| 039 | **+ 光栅切片横移** | `fx-ov-slice-band`<br><sub>别名: `ov-slice-band` `切片叠加`</sub> | Stack · 电影氛围叠层 | 等间距水平光栅切片镜像横移叠层：奇偶条带沿切点反向滑移并附带可控动态模糊拖尾，边缘自动镜像补齐。 | `强度 amount` (默认 68%) · `条带宽度 bandWidth` (2–200px, 默认 52px) · `条带横移 bandShift` (-100%..100%, 默认 42%) · `拖尾 bandTrail` (24%) |

## 三、流体光学与变形（28 款）

与官网 `texture` 筛选组 1:1 对应：将模糊与光学畸变收敛至 `1×` 合成画幅控制层，结合双 `LIGHTEN` 兄弟层镜像空间色散、光感溶解与焦外光斑对焦、C² 同向连续推拉旋涡、体积守恒弹性回弹、亮度分裂/像素拉伸及慢门采样，高速变形下底层运动依旧清晰连续。

| # | 中文名称 | 唯一 ID（及常用搜索别名） | 引擎与拓扑 | 核心机制说明 | 代表可调参数（含范围与默认值） |
| ---: | :--- | :--- | :--- | :--- | :--- |
| 040 | **光感溶解** | `glow`<br><sub>别名: `glow-dissolve` `style-glow`</sub> | Live · 单/双镜通用 | 高光区率先化作柔和光雾相互渗透溶解（`glow=60%, softness=65%`），光感包络平滑包裹切点前后两段镜头。 | `光感 glow` (60%) · `灰度图引导 mapLuma` (50%, 亮部) · `柔和度 softness` (65%) · `柔焦 blur` (20%) |
| 041 | **液态流动** | `liquid`<br><sub>别名: `meltflow-curl` `旋度熔流`</sub> | Live · 单/双镜通用 | 大尺度层流矢量场驱动画面如丝绸般顺滑流动（`flow=70%, flowSize=70%`），默认清空多余光效干扰，突出纯粹流体动势。 | `液态流动 flow` (70%) · `流动尺度 flowSize` (70%) · `流动方向 flowAngle` (-180°..180°) · `画面扭动 wriggle` (30%) · `柔焦 blur` (14%) |
| 042 | **画面扭动** | `wriggle`<br><sub>别名: `wriggle-silk` `丝绸波动`</sub> | Live · 单/双镜通用 | 多频有机波纹扭动（`wriggle=75%, organic=60%`），在峰值帧产生富有弹性的空间波浪形变并在首尾精准归零。 | `画面扭动 wriggle` (75%) · `自然蠕动 organic` (60%) · `液态流动 flow` (20%) · `色彩分离 rgb` (12%) |
| 043 | **色彩分离** | `rgb`<br><sub>别名: `chromabba-prism` `棱镜色散`</sub> | Live · 单/双镜通用 | 采用 `chroma_r` 与 `chroma_b` 双 `BlendingMode.LIGHTEN` 兄弟调整层 + `ADBE Tile` 镜像扩边 + `Shift Channels (Full Off = 10)` 纯红蓝反向空间位移，中心锐利不发灰，边缘棱镜感强烈。 | `色彩分离 rgb` (75%) · `边缘色散 lensCA` (30%) · `液态流动 flow` (20%) · `仅高光色散 finishHighlights` (0/1 可选) |
| 044 | **镜头质感** | `lens`<br><sub>别名: `cinema-lens-look` `电影镜头质感`</sub> | Live · 单/双镜通用 | 模拟大光圈电影镜头边缘光学色散（`lensCA=60%`）与高光柔光漫射（`bloom=45%`），赋予数码素材温润的光学玻璃呼吸感。 | `边缘色散 lensCA` (60%) · `柔光 bloom` (45%) · `色彩分离 rgb` (20%) · `柔焦 blur` (12%) |
| 045 | **快门甩镜** | `whip`<br><sub>别名: `native-whip` `连续甩镜`</sub> | Adapter33 · 单/双镜通用 | 整幅连续视频沿任意设定角度（`-180°..180°`）高速甩过切点，自动联动方向性快门拖影与镜像补边，开着效果仍能看清帧内真实运动。 | `主强度 master` (0–200%) · `甩动幅度 shift` (0–100%, 默认 60%) · `甩动方向 angle` (-180°..180°, 默认 0°) · `时长 durationFrames` |
| 046 | **指数穿越** | `zoom`<br><sub>别名: `native-zoom` `hyper-zoom-in`</sub> | Adapter33 · 单/双镜通用 | 指数级纵深推进穿过切点再从放大态顺滑退回标准画幅（同向连续缩放不折返，幅度直接跟随主强度包络）。 | `主强度 master` (0–200%) · `穿越深度 zoom` (0–200%, 默认 50%) · `时长 durationFrames` |
| 047 | **切片错位** | `slices`<br><sub>别名: `slice-shift` `条带错位`</sub> | Live · 单/双镜通用 | 将画幅切分为平行几何条带（默认 `14` 条）施加强度受控的反向错位滑移（`sliceShift=55%`）与红蓝通道分离（`28%`），新建实例默认种子可复现。 | `切片先行 mapSlices` (60%) · `切片错位 sliceShift` (55%) · `切片数量 sliceCount` (3–40, 默认 14) · `色彩分离 rgb` (28%) |
| 048 | **碎裂飞散** | `fracture`<br><sub>别名: `碎裂飞散（实验）`</sub> | Adapter33 · 单镜连续几何（实验） | 将连续运动画面爆裂为多块源色彩几何碎片并按物理惯性顺序飞散收尾（8 bpc 连续采样，标注为实验特性 `experimental`；丝滑模式支持接入主体遮罩引导）。 | `主强度 amount` (默认 60%) · `碎片数量 count` (4–64, 默认 24) · `散开力度 shift` (0–100%, 默认 35%) · `变化种子 seed` (0–1000, 默认 7) |
| 049 | **风化消散** | `weather`<br><sub>别名: `dust` `风化消散（实验）`</sub> | Adapter33 · 单镜连续几何（实验） | 画面按分批释放周期化作细密微粒随风向漂移、缩小消散（支持 8/16 bpc，标注为实验特性 `experimental`；丝滑模式可读取主体遮罩优先风化前景或背景）。 | `主强度 amount` (默认 60%) · `颗粒密度 size` (1–100%, 默认 60%) · `风速 shift` (35%) · `风向 angle` (-180°..180°, 默认 0°) · `变化种子 seed` (7) |
| 050 | **亮度分裂** | `lumasplit`<br><sub>别名: `luma-split`</sub> | Adapter33 · 单/双镜通用 | 按实时画面亮度阈值将高光层与暗部层剥离，在峰值处沿设定角度朝相反方向错开滑移再精准咬合归位（8/16/32 bpc 连续采样）。 | `主强度 amount` (默认 60%) · `分离幅度 distance` (0–100%, 默认 45%) · `方向 angle` (-180°..180°) · `亮度分界 threshold` (1–99%, 默认 50%) · `分界柔和 softness` (15%) |
| 051 | **像素拉伸** | `pixelstretch`<br><sub>别名: `pixel-stretch`</sub> | Adapter33 · 单/双镜通用 | 在指定坐标处截取一条精细像素采样带（`0.2–50%` 宽度）沿水平或垂直轴向弹性拉伸延展，形成极具速度感的条纹拖尾。 | `主强度 amount` (默认 60%) · `中心 centerX / centerY` (50%, 50%) · `方向 axis` (0 横 / 1 纵) · `取样条宽 band` (0.2–50%, 默认 3%) · `拉伸幅度 stretch` (60%) |
| 052 | **丝滑滑行** | `dove-silk-glide`<br><sub>别名: `德芙零卡顿丝滑`</sub> | Heritage Live · 单/双镜通用 | 14 支实拍参考片提炼的招牌丝滑滑行配方：克制的微幅推进（`26%`）、微透镜边缘弯曲与径向快门拖影在 `1×` 控制层一次合成；开启丝滑模式时自动读取 `vision.wasm` 稠密光流场增强顺滑度。 | `主强度 master` (默认 68%) · `镜头幅度 moveZoom` (0–160%, 默认 26%) · `运动模糊 moveBlur` (0–300%, 默认 42%) · `透镜弯曲 moveBend` (38%) · `柔焦 moveSoft` (12px) |
| 053 | **德芙丝带** | `dove-silk-ribbon` | Heritage Live · 单/双镜通用 | 标志性德芙金棕丝带波动转场：沿斜向（`30°`）正弦流场带动画面丝滑起伏，同时掠过一层柔度与光晕独立可控的暖金丝带高光。 | `主强度 master` (默认 75%) · `运动方向 moveAngle` (30°) · `运动模糊 moveBlur` (48%) · `流动幅度 meltDepth` (42%) · `丝带柔度 moveSoft` (40%) · `光晕 moveHalo` (48%) |
| 054 | **焦糖回弹** | `elastic-chocolate-snap`<br><sub>别名: `弹力丝滑回弹` `elastic-slide`</sub> | Heritage Live · 单/双镜通用 | 遵循面积近似守恒的挤压—伸展（Squash & Stretch）弹性形变：水平与垂直轴向反向缩放回弹，收尾精准恢复 `1:1` 原始纵横比。 | `主强度 master` (默认 70%) · `运动方向 moveAngle` (0°) · `回弹 moveBounce` (0–100%, 默认 40%) · `镜头幅度 moveZoom` (32%) · `运动模糊 moveBlur` (38%) |
| 055 | **弹性滑入** | `elastic-slide` | Heritage Live · 单/双镜通用 | 带二阶阻尼超调回弹的线性高速滑入过渡，单次变换唯一运动画面基底（绝不叠出静态底图重影），镜像无缝补齐滑移边界。 | `主强度 master` (默认 70%) · `运动方向 moveAngle` (-180°..180°, 默认 0°) · `行程 moveTravel` (0–100%, 默认 70%) · `回弹 moveBounce` (0–100%, 默认 42%) |
| 056 | **融流模糊** | `meltflow-blur` | Heritage Live · 单/双镜通用 | 沿任意设定角度（默认 `120°`）施加流变位移场，并将流体形变深度与方向性动态模糊完全解耦，可调出「微流重拖影」或「深流清脆切」两种质感。 | `主强度 master` (默认 70%) · `运动方向 moveAngle` (-180°..180°, 默认 120°) · `流动幅度 meltDepth` (0–100%, 默认 55%) · `运动模糊 moveBlur` (0–300%, 默认 55%) |
| 057 | **极速左甩** | `whip-pan-l`<br><sub>别名: `甩镜 · 左` `极速甩镜·左`</sub> | Heritage Live · 单/双镜通用 | 1× 控制层纯 GPU 极速向左水平甩镜（`180°`），修复了历史双重负号反向 Bug，配 `70%` 方向拉丝模糊与 `35%` 边缘红青色散。 | `主强度 master` (默认 75%) · `运动方向 moveAngle` (180°) · `行程 moveTravel` (74%) · `运动模糊 moveBlur` (70%) · `色散 moveChroma` (35%) |
| 058 | **极速上甩** | `whip-tilt-u`<br><sub>别名: `甩镜 · 上` `冲刺上甩`</sub> | Heritage Live · 单/双镜通用 | 垂直向上（`-90°`）极速仰甩冲刺，切点峰值帧伴随轻微曝光提亮与纵向拉丝动态模糊。 | `主强度 master` (默认 75%) · `运动方向 moveAngle` (-90°) · `行程 moveTravel` (74%) · `运动模糊 moveBlur` (70%) · `色散 moveChroma` (35%) |
| 059 | **极速下坠** | `whip-tilt-d`<br><sub>别名: `手持冲入 · 下`</sub> | Heritage Live · 单/双镜通用 | 垂直向下（`+90°`）重力加速坠落转场，落地后衔接高频（默认 `9 Hz`）阻尼微震动收尾，极具物理砸地重量感。 | `主强度 master` (默认 100%) · `运动方向 moveAngle` (90°) · `行程 moveTravel` (74%) · `运动模糊 moveBlur` (70%) · `色散 moveChroma` (35%) · `收尾频率 moveHz` (1–20 Hz, 默认 9 Hz) |
| 060 | **极速拉远** | `zoom-pull`<br><sub>别名: `hyper-zoom-out` `指数拉远`</sub> | Heritage Live · 单/双镜通用 | 由近至远指数级极速拉远穿过切点（1× 控制层纯 GPU 优化后单帧渲染从 `558 ms` 降至 `119 ms`，提速 `4.7×`），四周由 `ADBE Tile` 镜像无缝补边，焦点坐标可自由偏移。 | `主强度 master` (默认 72%) · `镜头幅度 moveZoom` (0–160%, 默认 54%) · `运动模糊 moveBlur` (58%) · `焦点 lensX / lensY` (50%, 50%) |
| 061 | **焦点深潜** | `superzoom-dive` | Heritage Live · 单/双镜通用 | 向指定焦点坐标（`lensX/lensY`）做 `120%` 大倍率深潜俯冲，同步叠加微滚转角（默认 `8°`）与径向动态模糊，12 帧短促爆发。 | `主强度 master` (默认 75%) · `镜头幅度 moveZoom` (0–160%, 默认 120%) · `滚转 moveRoll` (-45°..45°, 默认 8°) · `运动模糊 moveBlur` (50%) · `焦点 lensX / lensY` |
| 062 | **旋涡飞转** | `spin-vortex`<br><sub>别名: `spin-warp` `旋转甩切`</sub> | Heritage Live · 单/双镜通用 | 沿同一旋向连续旋转越过切点（彻底消除切点处 `+peak` 跳 `-peak` 的折返反号 Bug；1× 控制层优化后单帧渲染从 `933 ms` 降至 `158 ms`，提速 `5.9×`），正负角度一键切换顺/逆时针。 | `主强度 master` (默认 70%) · `旋切总角度 spinTurn` (-180°..180°, 默认 180°) · `运动模糊 moveBlur` (70%) · `涡旋弯曲 moveBend` (24%) |
| 063 | **鱼眼广角脉冲** | `optics-fisheye`<br><sub>别名: `鱼眼广角弹射`</sub> | Heritage Live · 单/双镜通用 | 超广角桶形畸变与中心凸透镜放大相互光学补偿，切点处产生富有张力的球面脉冲弹射，畸变中心可随画面主体自由移动。 | `主强度 master` (默认 68%) · `广角畸变 moveBend` (0–100%, 默认 74%) · `运动模糊 moveBlur` (32%) · `色散 moveChroma` (35%) · `焦点 lensX / lensY` (50%, 50%) |
| 064 | **水波涟漪** | `ripple-wave` | Heritage Live · 单/双镜通用 | 以自定义焦点为圆心向外辐射同心正弦水波折射场，独立控制波频（`Hz`）、空间波长（`px`）与径向折射振幅。 | `主强度 master` (默认 100%) · `频率 moveHz` (1–20 Hz, 默认 7 Hz) · `波长 waveLength` (2–100px, 默认 30px) · `流动幅度 meltDepth` (55%) · `圆心 lensX / lensY` (50%, 50%) |
| 065 | **焦外光斑切换** | `bokeh-rack`<br><sub>别名: `焦外虚化呼吸` `lens-breathe`</sub> | Heritage Live · 单/双镜通用 | 模拟摄影师快速拧动对焦环（Rack Focus）：画面先化作圆润焦外光圈散景，越过切点后迅速重新合焦；开启丝滑模式时结合 Depth Anything V2 逐帧深度图呈现远近分层失焦。 | `主强度 master` (默认 66%) · `模糊半径 lensSize` (0–80px, 默认 24px) · `光圈圆度 lensRound` (62%) · `光晕 moveHalo` (40%) · `焦点深度 lensDistance` (54%) · `微呼吸缩放 moveZoom` (7%) |
| 066 | **慢门拖影** | `shutter-drag` | Heritage Live · 单/双镜通用 | 模拟王家卫式抽帧慢门（Step-Printing / Shutter Drag）：从真实相邻时间帧取样，沿运动角度叠加多阶 `Screen` 柔光残影轨迹。 | `主强度 master` (默认 100%) · `拖影长度 moveShutter` (0–100%, 默认 65%) · `运动模糊 moveBlur` (70%) · `运动方向 moveAngle` (-180°..180°, 默认 28°) · `余像混合 echoMix` (44%) |
| 067 | **晶面折射** | `crystal-facet` | Heritage Layout · 单/双镜通用 | 利用 Rust 确定性泰森晶格将画面切分为多块不规则宝石切面（默认 `28` 块），每个晶面按各自法向独立偏折采样并在晶界处勾勒棱镜色散高光。 | `主强度 master` (默认 100%) · `分块数 facetCount` (6–80, 默认 28) · `形态种子 facetSeed` (1–99999, 默认 41) · `折射位移 facetTravel` (28%) · `色散 moveChroma` (35%) |

## 四、AI 主体 Roto（10 款）

与官网 `roto` 筛选组 1:1 对应：由 Windows DirectML（`IS-Net` + `Depth Anything V2 Small`）与 macOS 14+ 原生 `PeiBaoFlowRoto`（Apple Vision + Core ML F16）驱动，经 `vision.wasm` 3 帧时域中值去抖、软边桥接保护、P2–P98 逆深度归一化与 `96 MiB` 内容哈希缓存加速。包含 4 款双镜头重叠 Roto 转场、1 款逐帧深度视差穿越与 5 款动态主体显影/抠像/描边发光/虚化/分身特效。

| # | 中文名称 | 唯一 ID（及常用搜索别名） | 引擎与拓扑 | 核心机制说明 | 代表可调参数（含范围与默认值） |
| ---: | :--- | :--- | :--- | :--- | :--- |
| 068 | **主体先行** | `roto-0`<br><sub>别名: `roto-subject-first`</sub> | Roto · 双重叠镜头主体转场 | 自动抠取后一镜头核心主体（Windows DirectML IS-Net / macOS 14+ Apple Vision，支持点选左/右多候选主体与重算），让后镜主体率先跃入前镜头背景上方，停留蓄力后再带出完整后镜场景。 | `主体停留 hold` (10–70%, 默认 35%) · `羽化 feather` (45%) · `湍流 turbulence` (40%) · `背景虚化 defocus` (50%) · `雾光 glow` (25%, 宽 14px) · `动势延续 momentum` (0–100%) |
| 069 | **剪影穿越** | `roto-1`<br><sub>别名: `roto-silhouette-pass`</sub> | Roto · 双重叠镜头主体转场 | 将前景主体化作发光流体剪影窗口，新镜头画面从主体剪影内部率先浮现并向外扩张穿透完成场景切换。 | `过渡方式 style` (1 剪影穿越) · `主体停留 hold` (35%) · `羽化 feather` (45%) · `湍流 turbulence` (40%) · `雾光 glow` (25%) · `边缘宽度 glowWidth` (14px) |
| 070 | **主体留存** | `roto-2`<br><sub>别名: `roto-subject-hold` `roto-subject-stay`</sub> | Roto · 双重叠镜头主体转场 | 锁定并挽留前一镜头的主体（如飞驰的车身或人物），先把其身后的旧背景平滑切换为下一镜头的新环境，最后主体再自然融入或退场（双车盲测 `rp05–16` 自动保右车与手选切换 100% 稳定）。 | `过渡方式 style` (2 主体留存) · `主体停留 hold` (35%) · `羽化 feather` (45%) · `虚化 defocus` (50%) · `动势延续 momentum` (0–100%) · `时长 durationFrames` (6–120帧) |
| 071 | **遮挡擦除** | `roto-3`<br><sub>别名: `roto-occlusion-wipe` `AI 主体遮挡切`</sub> | Roto · 双重叠镜头主体转场 | 以画面中横移经过的前景主体轮廓作为天然物理遮挡擦除线（Wipe Mask），主体掠过之处无缝揭开下一镜头画面。 | `过渡方式 style` (3 遮挡擦除) · `羽化 feather` (45%) · `边缘宽度 glowWidth` (14px) · `动势延续 momentum` (0–100%) · `切点位置 peak` (20–80%) |
| 072 | **深度视差穿越** | `depth-parallax-dive`<br><sub>别名: `AI 深度视差穿越` `subject-zoom-lock`</sub> | Heritage AI · 单/双镜深度特效 | 调用 Depth Anything V2 逐帧单目深度图（经 `vision.wasm` P2–P98 逆深度归一化与时域稳定），驱动近景主体与远景环境按不同三维视差速率分离推进。 | `主强度 master` (默认 70%) · `深度视差 depthTravel` (0–100%, 默认 64%) · `镜头幅度 moveZoom` (0–160%, 默认 28%) · `运动方向 moveAngle` (0°) · `运动模糊 moveBlur` (24%) |
| 073 | **主体液态玻璃显影** | `roto-glass-cloak` | Heritage AI · 双镜头切点 | 逐帧动态主体分割 + 液态玻璃折射显影：后一镜头的主体先以晶莹透明的液态玻璃折射轮廓浮现在前镜头中，随后褪去折射披风显露清晰全貌。 | `主强度 master` (默认 78%) · `收边 maskContract` (-15..15px, 默认 1.5px) · `羽化 maskSoft` (2.5px) · `流动幅度 meltDepth` (48%) · `光晕 moveHalo` (38%) · `反选主体 maskInvert` (0/1) |
| 074 | **主体抠像** | `roto-cutout`<br><sub>别名: `AI 主体抠像`</sub> | Heritage AI · 单镜主体特效 | 在选定时间窗口内基于动态主体遮罩（3 帧时域中值去抖 + `Easy Levels2` 零半透收边）精确挖除背景输出真实透明 Alpha（专门跳过 `Dove Preserve Coverage` 强制不透明守卫，且不关闭/不破坏原始底片图层，删除实例即刻无损恢复）。 | `主强度 master` (默认 100%) · `背景移除 maskRemove` (0–100%, 默认 100%) · `收边 maskContract` (-15..15px, 默认 1.5px) · `羽化 maskSoft` (0–40px, 默认 2.5px) · `反选主体 maskInvert` (0/1) |
| 075 | **主体描边发光** | `roto-glow-edge`<br><sub>别名: `AI 主体描边发光`</sub> | Heritage AI · 单镜主体特效 | 沿动态追踪的主体精确轮廓外缘生成未受 Track Matte 裁切截断的温暖描边霓虹/流金轮廓光，主体内部画质与肤色/车漆保持原样。 | `主强度 master` (默认 70%) · `描边宽度 maskWidth` (1–80px, 默认 6px) · `光晕 moveHalo` (0–100%, 默认 65%) · `收边 maskContract` (1.5px) · `羽化 maskSoft` (2.5px) |
| 076 | **主体背景虚化** | `roto-bg-blur`<br><sub>别名: `AI 背景虚化景深`</sub> | Heritage AI · 单镜主体特效 | 将动态主体与背景无损分离：前景主体保持 4K 原始锐度，仅对背景层施加光圈圆度可调的大光圈景深柔化虚化。 | `主强度 master` (默认 70%) · `背景虚化 lensSize` (0–80px, 默认 24px) · `光圈圆度 lensRound` (0–100%, 默认 70%) · `收边 maskContract` (1.5px) · `羽化 maskSoft` (2.5px) |
| 077 | **主体分身残影** | `roto-clone-echo`<br><sub>别名: `AI 主体分身残影`</sub> | Heritage AI · 单镜主体特效 | 抽离动态主体生成多具独立同步遮罩的时空分身残影（修复了分身被主遮罩误裁切的缺陷），残影沿真实帧运动轨迹与侧向偏移延展追随。 | `主强度 master` (默认 70%) · `间隔帧 echoFrames` (1–5帧, 默认 1帧) · `分身强度 echoMix` (0–100%, 默认 54%) · `侧向偏移 facetTravel` (18%) · `收边/羽化` |

## 五、故障与时间切片（27 款）

与官网 `glitch` 筛选组 1:1 对应：包含 3 款连续时域切片/互素错帧/拉丝流逝转场、12 款 Classic 8 通道混音台故障叠层（限 5 路并发、`2.4` 总权重自动限幅，其中 2 款支持丝滑模式逐帧亮度排序与稠密光流拖曳），以及 12 款 Signal 100% 纯 GPU 三组硬互斥故障叠层。

| # | 中文名称 | 唯一 ID（及常用搜索别名） | 引擎与拓扑 | 核心机制说明 | 代表可调参数（含范围与默认值） |
| ---: | :--- | :--- | :--- | :--- | :--- |
| 078 | **时间切片** | `timeslice`<br><sub>别名: `time-slice`</sub> | Adapter33 · 单/双镜连续时域 | 将画面空间划分为 `2–24` 条水平或垂直切片带，每条带在连续源视频真实时间轴上向前或向后偏移不同帧数（如第 61 帧 8 条带分别采样 `60.26–61.74` 帧的真实不同时刻），支持切片节奏幂次弯曲与主体保护遮罩；`0%` 强度严格隐藏零残差。 | `主强度 amount` (0–100%) · `分区数 count` (2–24, 默认 8) · `时间偏移帧 frames` (1–24帧, 默认 3帧) · `分区方向 axis` (0 横 / 1 纵) · `切片节奏 bandPace` (-100..100) · `主体保护 bandProtect` (85%) |
| 079 | **数据错帧** | `datamosh`<br><sub>别名: `datamosh-melt` `数据错帧溶融`</sub> | Adapter33 · 单/双镜连续时域 | 按 Rust 编译的互素步长（`scatterVersion=1`）与可复现随机种子，将画面各区块映射到窗口内错开的真实连续源帧时刻并按指定频率跳变重组，各区块发力时刻彼此错开不雷同。 | `主强度 amount` (0–100%) · `区块数 count` (2–24, 默认 8) · `重组偏移帧 frames` (1–24帧, 默认 3帧) · `可复现随机 seed` (0–100000, 默认 7) · `重组节奏 rate` (1–8, 默认 3) · `方向 axis` |
| 080 | **像素拉丝流逝** | `pixel-sort-melt` | Heritage Live · 单/双镜通用 | 按明暗门限触发纵向像素拉丝流淌与动态模糊拖影；开启丝滑模式时可叠加真实镜头光流运动位移。 | `主强度 master` (默认 70%) · `拉丝长度 flowStreak` (0–100%, 默认 56%) · `明暗分界 flowGate` (0–100%, 默认 47%) · `运动模糊 moveBlur` (54%) |
| 081 | **+ 棱镜色差撕裂** | `fx-rgb_prism_tear`<br><sub>别名: `rgb_prism_tear`</sub> | Stack · Classic 8通道故障 | Classic 8 通道混音台故障预设（支持单通道独立锁定、十六进制种子 `#0000–#1869F`、5 档 Hz 步进、双预设 55% 混合及面板内 32 步通道级撤销重做）：主打高强度通道色散（`90%`）配横向切片错位（`35%`）。 | `强度 amount` (80%) · `通道色散 rgb_split` (90%) · `横向切片 slice_displace` (35%) · `变化频率 signalRate` (15 Hz) · `随机种子 signalSeed` (0–99999) |
| 082 | **+ 复古磁带丢帧** | `fx-vhs_tape_drop`<br><sub>别名: `vhs_tape_drop` `VHS 磁带丢帧`</sub> | Stack · Classic 8通道故障 | 模拟老式 VHS 录像带磁头脏污失步：同时混入横向切片（`50%`）、错时残影（`50%`）、隔行扫描线（`45%`）、磁带雪花噪点（`35%`）与色散（`30%`），由 Rust 混音器按 `2.4` 总权重上限自动平衡五路增益。 | `横向切片 slice_displace` (50%) · `错时残影 time_stutter` (50%) · `隔行扫描 scanline_crt` (45%) · `磁带雪花 signal_noise` (35%) · `通道色散 rgb_split` (30%) · `频率` (12 Hz) |
| 083 | **+ 复古荧光屏** | `fx-crt_phosphor_burn`<br><sub>别名: `crt_phosphor_burn` `CRT 荧光显像管`</sub> | Stack · Classic 8通道故障 | 纯正球面显像管隔行荧光栅格（`scanline_crt=100%`）叠加微弱模拟底噪雪花（`20%`），以 `24 Hz` 电影帧频呼吸闪烁。 | `强度 amount` (80%) · `隔行扫描 scanline_crt` (100%) · `磁带雪花 signal_noise` (20%) · `变化频率 signalRate` (24 Hz) |
| 084 | **+ 压缩块崩坏** | `fx-jpeg_dct_melt`<br><sub>别名: `jpeg_dct_melt` `JPEG DCT 量化崩坏`</sub> | Stack · Classic 8通道故障 | 模拟高压缩比视频流 I 帧损坏：大尺度宏块量化崩坏（`block_corrupt=90%`）伴随 `50%` 色阶反相脉冲跳变。 | `强度 amount` (80%) · `压缩块 block_corrupt` (90%) · `反相脉冲 color_invert` (50%) · `变化频率 signalRate` (12 Hz) |
| 085 | **+ 隔行梳状抖动** | `fx-interlace_comb`<br><sub>别名: `interlace_comb`</sub> | Stack · Classic 8通道故障 | 模拟隔行扫描电视信号场序错乱：奇偶扫描线梳状抖动（`40%`）结合错时残影（`60%`）与红蓝通道分离（`40%`）。 | `错时残影 time_stutter` (60%) · `通道色散 rgb_split` (40%) · `隔行扫描 scanline_crt` (40%) · `变化频率 signalRate` (24 Hz) |
| 086 | **+ 像素拉丝瀑布** | `fx-pixel_sort_drip`<br><sub>别名: `pixel_sort_drip`</sub> | Stack · Classic 8通道故障（支持丝滑排序） | 双模像素排序瀑布：普通模式沿明部快速拉长像素条纹（`pixel_sort=100%`）；**开启丝滑模式时由 Rust `heritage-core/src/sort_map.rs` 逐帧按真实亮度区间做精确行列排序**，保留暗部轮廓边界，横向与纵向排序比例可独立正负双向控制。 | `像素拉丝 pixel_sort` (100%) · `变化频率` (15 Hz) · 丝滑增强专属：`横向排序 rankX` (-100%..100%) · `纵向排序 rankY` (-100%..100%, 默认 100%) · `拉丝长度 rankStreak` (0–200px) |
| 087 | **+ 动态数据融化** | `fx-motion_datamosh`<br><sub>别名: `motion_datamosh` `光流数据融化`</sub> | Stack · Classic 8通道故障（支持丝滑光流） | 双模动态数据融化：普通模式生成宏块（`40%`）与错时拖影（`90%`）；**开启丝滑模式时接入 `vision.wasm` 相邻真帧稠密光流矢量场引导局部宏块拖曳**，低置信度静态背景自动衰减，错时严格钳制在当前窗口内不越界。 | `错时残影 time_stutter` (90%) · `压缩块 block_corrupt` (40%) · 丝滑增强专属：`运动拖曳 motionPull` (-200%..200%, 默认 100%) · `错时上限 motionDelay` (0–8帧, 默认 2帧) · `错时色移 motionTint` (40%) |
| 088 | **+ 高速切片瞬移** | `fx-scan_slice_snap`<br><sub>别名: `scan_slice_snap`</sub> | Stack · Classic 8通道故障 | 零噪点、零色散的干净几何切片瞬移（`slice_displace=100%`），以 `15 Hz` 节奏做干脆利落的水平断层错位。 | `强度 amount` (80%) · `横向切片 slice_displace` (100%) · `变化频率 signalRate` (15 Hz) · `随机种子 signalSeed` |
| 089 | **+ 色阶脉冲反相** | `fx-bitcrush_poster`<br><sub>别名: `bitcrush_poster` `比特深度坍缩`</sub> | Stack · Classic 8通道故障 | 低比特率色阶断层坍缩与全幅反相脉冲（`color_invert=100%`）叠合轻度宏块（`30%`）与噪点（`20%`），以 `8 Hz` 慢速重拍跳变。 | `反相脉冲 color_invert` (100%) · `压缩块 block_corrupt` (30%) · `磁带雪花 signal_noise` (20%) · `变化频率 signalRate` (8 Hz) |
| 090 | **+ 信号丢失雪花** | `fx-signal_loss_static`<br><sub>别名: `signal_loss_static`</sub> | Stack · Classic 8通道故障 | 模拟无线图传或射频天线断讯瞬间：满幅高频白噪雪花（`signal_noise=100%`）伴随 `40%` 横向同步撕裂。 | `磁带雪花 signal_noise` (100%) · `横向切片 slice_displace` (40%) · `变化频率 signalRate` (24 Hz) |
| 091 | **+ 霓虹色度反馈** | `fx-chroma_feedback`<br><sub>别名: `chroma_feedback`</sub> | Stack · Classic 8通道故障 | 通道色散（`50%`）与色相反相脉冲（`70%`）冲突共鸣（由 Rust Classic 混音器对较弱一路施加 `0.55×` 柔性衰减防止过曝炸白），呈现赛博霓虹视频反馈质感。 | `反相脉冲 color_invert` (70%) · `通道色散 rgb_split` (50%) · `变化频率 signalRate` (12 Hz) |
| 092 | **+ 赛博晶格崩碎** | `fx-cyber_shatter_glitch`<br><sub>别名: `cyber_shatter_glitch`</sub> | Stack · Classic 8通道故障 | 红蓝通道色散（`50%`）、宏块崩碎（`50%`）与横向切片（`40%`）三路等权齐发，在 `8 Hz` 顿挫节拍下打出硬朗的数码碎块感。 | `通道色散 rgb_split` (50%) · `压缩块 block_corrupt` (50%) · `横向切片 slice_displace` (40%) · `变化频率 signalRate` (8 Hz) |
| 093 | **+ 赛博撕裂** | `fx-gl-cyber-tear`<br><sub>别名: `gl-cyber-tear`</sub> | Stack · Signal 纯GPU互斥故障 | Signal 系列 100% 纯 GPU 故障叠层（宿主强制执行 3 组互斥保护：`色阶分层 互斥 负片脉冲`、`扫描线 互斥 像素撕裂`、`频闪 互斥 数据溶融`，彻底杜绝 GPU 滤镜叠加灰泥与过曝）：高强度红蓝分离（`78%`）+ 像素块撕裂（`72%`）+ 波形错位（`64%`）。 | `红蓝分离 rgbSplit` (78%) · `像素撕裂 blockTear` (72%) · `波形错位 displacement` (64%) · `变化频率 signalRate` (4–60 Hz, 默认 24 Hz) · `种子` (51) |
| 094 | **+ VHS 磁带抖动** | `fx-gl-vhs-tracking`<br><sub>别名: `gl-vhs-tracking`</sub> | Stack · Signal 纯GPU互斥故障 | 纯 GPU 加速 VHS 磁迹失锁抖动：高密度扫描线（`75%`）搭配红蓝通道分离（`62%`）与正弦波形水平漂移（`48%`）。 | `扫描线 scanlines` (75%) · `红蓝分离 rgbSplit` (62%) · `波形错位 displacement` (48%) · `变化频率 signalRate` (24 Hz) |
| 095 | **+ 动态数据溶融** | `fx-gl-datamosh-gpu`<br><sub>别名: `gl-datamosh-gpu`</sub> | Stack · Signal 纯GPU互斥故障 | 纯 GPU 实时帧内数据溶融位移（`datamoshGpu=82%`），叠加像素撕裂块（`55%`）与边缘红蓝分离（`44%`），4K 预览零 CPU 阻塞。 | `数据溶融 datamoshGpu` (82%) · `像素撕裂 blockTear` (55%) · `红蓝分离 rgbSplit` (44%) · `变化频率 signalRate` (24 Hz) |
| 096 | **+ 复古显像管** | `fx-gl-crt-phosphor`<br><sub>别名: `gl-crt-phosphor`</sub> | Stack · Signal 纯GPU互斥故障 | 纯 GPU 复古显像管滤镜：重度扫描线暗栅（`85%`）+ 荫罩红蓝分离（`54%`）+ 16 位兼容色阶分层（`35%`，已通过 8/16/32 bpc 透明度容差核验）。 | `扫描线 scanlines` (85%) · `红蓝分离 rgbSplit` (54%) · `色阶分层 posterize` (35%) · `变化频率 signalRate` (24 Hz) |
| 097 | **+ 频闪冲击** | `fx-gl-strobe-flash`<br><sub>别名: `gl-strobe-flash`</sub> | Stack · Signal 纯GPU互斥故障 | 以峰值帧为严格相位原点的纯 GPU 高频明暗爆闪冲击（`strobe=80%`）配红蓝分离（`60%`），经 `pd01` 实拍校准确保峰值帧正中增亮最高（`+52.42` 级）。 | `频闪 strobe` (80%) · `红蓝分离 rgbSplit` (60%) · `变化频率 signalRate` (24 Hz) · `随机种子 signalSeed` (51) |
| 098 | **+ 负片反相脉冲** | `fx-gl-negative-pulse`<br><sub>别名: `gl-negative-pulse`</sub> | Stack · Signal 纯GPU互斥故障 | 纯 GPU 线性 `1 - RGB` 负片反相脉冲（`lumaInvert=78%`，修复了 50% 混合态变成灰泥的缺陷，峰值帧亮度拟合斜率达 `-0.958`）配 `50%` 红蓝分离。 | `负片脉冲 lumaInvert` (78%) · `红蓝分离 rgbSplit` (50%) · `变化频率 signalRate` (24 Hz) |
| 099 | **+ 像素块损坏** | `fx-gl-pixel-corrupt`<br><sub>别名: `gl-pixel-corrupt`</sub> | Stack · Signal 纯GPU互斥故障 | 高强度矩形像素块撕裂采样（`blockTear=86%`）与色阶量化分层（`posterize=52%`）组合，不含色散，呈现硬核数字解码花屏。 | `像素撕裂 blockTear` (86%) · `色阶分层 posterize` (52%) · `变化频率 signalRate` (24 Hz) |
| 100 | **+ 信号丢帧** | `fx-gl-signal-drop`<br><sub>别名: `gl-signal-drop`</sub> | Stack · Signal 纯GPU互斥故障 | 剧烈行同步波形错位（`displacement=78%`）+ 扫描线（`58%`）+ 断续频闪跳帧（`strobe=40%`），模拟传输链路瞬时掉包。 | `波形错位 displacement` (78%) · `扫描线 scanlines` (58%) · `频闪 strobe` (40%) · `变化频率 signalRate` (24 Hz) |
| 101 | **+ 棱镜故障** | `fx-gl-prism-glitch`<br><sub>别名: `gl-prism-glitch`</sub> | Stack · Signal 纯GPU互斥故障 | 满负荷光学红蓝分离（`rgbSplit=90%`）耦合平滑正弦波形错位（`displacement=52%`），高彩色棱镜撕裂且不破坏画面明暗阶调。 | `红蓝分离 rgbSplit` (90%) · `波形错位 displacement` (52%) · `变化频率 signalRate` (24 Hz) |
| 102 | **+ 可可熔断** | `fx-gl-cocoa-corrupt`<br><sub>别名: `gl-cocoa-corrupt`</sub> | Stack · Signal 纯GPU互斥故障 | 法芙娜主题定制故障：流畅低频数据溶融波（`datamoshGpu=70%`）结合波形错位（`66%`）与柔和红蓝分离（`48%`），呈现丝滑黏稠的数字熔断感。 | `数据溶融 datamoshGpu` (70%) · `波形错位 displacement` (66%) · `红蓝分离 rgbSplit` (48%) · `变化频率 signalRate` (24 Hz) |
| 103 | **+ 8-Bit 街机** | `fx-gl-arcade-8bit`<br><sub>别名: `gl-arcade-8bit`</sub> | Stack · Signal 纯GPU互斥故障 | 8-Bit 复古街机像素化滤镜：高强度色阶坍缩（`posterize=80%`）与等宽正方形马赛克块采样（`blockTear=62%`），一键把实拍镜头变成复古像素游戏画面。 | `色阶分层 posterize` (80%) · `像素撕裂 blockTear` (62%) · `变化频率 signalRate` (24 Hz) |
| 104 | **+ 微故障抖动** | `fx-gl-micro-jitter`<br><sub>别名: `gl-micro-jitter`</sub> | Stack · Signal 纯GPU互斥故障 | 克制型高频微故障：轻度红蓝分离（`42%`）、微波形抖动（`36%`）与浅扫描线（`34%`），适合铺在字幕或人声切分音上作细腻点缀而不抢戏。 | `红蓝分离 rgbSplit` (42%) · `波形错位 displacement` (36%) · `扫描线 scanlines` (34%) · `变化频率 signalRate` (24 Hz) |

## 六、3D 摄像机运镜（17 款）

与官网 `camera` 筛选组 1:1 对应：独立 `camera.html` / `jsx/camera.jsx` 三维运镜引擎，构建真实 AE 3D 摄像机 Rig，采用 $R = R_z R_y R_x$ 正交逆矩阵 $R^T$ 投影姿态、希区柯克 $Z(t)/f(t)$ 焦平面恒定补偿与子帧 `ADBE Tile` 防露边计算；支持多运镜叠加、主体与深度分层、深度雾、后期景深及单事务无损还原 3D 图层状态。

| # | 中文名称 | 唯一 ID（及常用搜索别名） | 引擎与拓扑 | 核心机制说明 | 代表可调参数（含范围与默认值） |
| ---: | :--- | :--- | :--- | :--- | :--- |
| 105 | **推近** | `push`<br><sub>别名: `pushIn` `推镜前进`</sub> | Camera · 3D 推拉运镜 | 真实 AE 3D 摄像机沿光轴向主体平稳推进；开启主体/深度分层时前景主体率先放大逼近，远景产生自然纵深视差，支持运镜结束后保持终点机位（`hold=1`）。 | `幅度 amount` (默认 50%) · `时长 durationFrames` (4–120帧, 默认 24帧) · `之后保持 hold` (0/1) · `焦距 focal` (18–120mm, 默认 40mm) · `视差 parallax` (50%) |
| 106 | **拉远** | `pull`<br><sub>别名: `pullOut` `拉镜后退`</sub> | Camera · 3D 推拉运镜 | 3D 摄像机沿光轴从主体平稳后撤拉远；在 `960×540` 宽画门底片上优先利用真实画外余量，无余量素材自动由子帧 `ADBE Tile` 镜像/缩放补齐四边零黑框。 | `幅度 amount` (默认 50%) · `时长 durationFrames` (默认 24帧) · `之后保持 hold` (0/1) · `补边 edge` (0 镜像 / 1 推近 / 2 原片优先) · `运动模糊 blur` (0/1) |
| 107 | **冲击推镜** | `impact`<br><sub>别名: `crashPush` `重拳冲击`</sub> | Camera · 3D 推拉运镜（快卡点） | 专为重鼓点设计的瞬时高速撞击推镜：配合 `果断` 陡峭前冲曲线（`curve=4`）与二阶阻尼超调回弹（`bounce=40%`），一拳砸到主体脸上再稳稳刹住。 | `幅度 amount` (默认 60%) · `回弹 bounce` (0–100%, 默认 40%) · `曲线` (果断 `[0.12,0.55 → 0.4,0.92]`) · `运动模糊 blur` (默认开启) |
| 108 | **旋转推进** | `rotatePush`<br><sub>别名: `旋转推镜`</sub> | Camera · 3D 推拉运镜 | 3D 摄像机沿 Z 轴推进的同时叠加光轴滚转（默认 `roll=6°`），打破平直构图，制造悬浮穿梭感。 | `幅度 amount` (默认 50%) · `旋转 roll` (0°–30°, 默认 6°) · `时长 durationFrames` (24帧) · `焦距 focal` (40mm) · `视差 parallax` (50%) |
| 109 | **希区柯克** | `dollyZoom`<br><sub>别名: `希区柯克变焦`</sub> | Camera · 3D 光学变焦运镜 | 经典希区柯克眩晕变焦（Vertigo / Dolly Zoom）：严格联立摄像机 Z 轴位移与镜头焦距（$Z(t)/f(t) = Z_0/f_0$），锁死前景主体在画幅中的大小不动，让远景空间发生戏剧性压缩或拉伸（平面未分层图层会主动提示一键开启分层，拒绝无变化的假操作）。 | `幅度 amount` (默认 50%) · `主体分层 split` / `深度分层 layers` · `深度雾 fog` (0–100%) · `后期景深 lensBlur` (0–100%) · `光圈 aperture` (40%) |
| 110 | **变焦推近** | `zoomIn`<br><sub>别名: `推近变焦`</sub> | Camera · 3D 光学变焦运镜 | 机位空间坐标保持静止不动，纯粹拉长 3D 摄像机光学焦距放大取景（无远近透视视差改变，还原真实变焦镜头拧环推近感）。 | `幅度 amount` (默认 50%) · `侧向 side` (0 推近) · `焦距 focal` (18–120mm) · `景深 dof` (0/1) · `运动模糊 blur` (0/1) |
| 111 | **变焦拉远** | `zoomOut`<br><sub>别名: `拉远变焦`</sub> | Camera · 3D 光学变焦运镜 | 机位空间坐标保持静止不动，纯粹缩短 3D 摄像机光学焦距拓宽视野，配合防露边保护平稳退回广角画面。 | `幅度 amount` (默认 50%) · `侧向 side` (1 拉远) · `焦距 focal` (18–120mm) · `补边 edge` (0–2) · `之后保持 hold` (0/1) |
| 112 | **左移** | `panL`<br><sub>别名: `panLeft` `左移横摇`</sub> | Camera · 3D 平移运镜 | 3D 摄像机沿水平导轨向左（`angle=180°`）横移滑轨（Truck Left），在分层场景下前景与远景产生真实横向遮挡视差。 | `幅度 amount` (默认 50%) · `方向 angle` (180°) · `视差 parallax` (0–100%, 默认 50%) · `补边 edge` (0–2) · `时长` (24帧) |
| 113 | **右移** | `panR`<br><sub>别名: `panRight` `右移横摇`</sub> | Camera · 3D 平移运镜 | 3D 摄像机沿水平导轨向右（`angle=0°`）横移滑轨（Truck Right），支持多段运镜在同一 Rig 上无损叠加复合。 | `幅度 amount` (默认 50%) · `方向 angle` (0°) · `视差 parallax` (50%) · `补边 edge` (0–2) · `之后保持 hold` (0/1) |
| 114 | **上升** | `riseUp`<br><sub>别名: `tiltUp` `升镜上移`</sub> | Camera · 3D 升降运镜 | 3D 摄像机摇臂垂直上升（Pedestal / Crane Up）并同步注入微俯视俯仰角（Pitch），从高机位俯瞰主体。 | `幅度 amount` (默认 50%) · `侧向 side` (0 上升) · `视差 parallax` (50%) · `焦距 focal` (40mm) · `深度雾 fog` (0–100%) |
| 115 | **下降** | `riseDown`<br><sub>别名: `tiltDown` `降镜下沉`</sub> | Camera · 3D 升降运镜 | 3D 摄像机摇臂垂直下沉（Crane Down）并同步注入微仰视俯仰角，贴近地面仰拍凸显汽车底盘或人物气势。 | `幅度 amount` (默认 50%) · `侧向 side` (1 下降) · `视差 parallax` (50%) · `焦距 focal` (40mm) · `运动模糊 blur` (0/1) |
| 116 | **环绕 · 左** | `orbitL`<br><sub>别名: `orbitLeft` `环绕·左`</sub> | Camera · 3D 环绕运镜 | 以画面主体三维坐标为圆心锚点，摄像机向左沿圆弧轨道公转环绕并实时反向修正偏航角（Yaw）始终锁定主体中心。 | `幅度 amount` (默认 50%) · `侧向 side` (0 左环绕) · `视差 parallax` (50%) · `主体分层 split` (默认开启) · `景深 dof` / `光圈 aperture` |
| 117 | **环绕 · 右** | `orbitR`<br><sub>别名: `orbitRight` `环绕·右`</sub> | Camera · 3D 环绕运镜 | 以画面主体三维坐标为圆心锚点，摄像机向右沿圆弧轨道公转环绕，背景相对主体大幅横向滑移形成强烈立体包围感。 | `幅度 amount` (默认 50%) · `侧向 side` (1 右环绕) · `视差 parallax` (50%) · `主体分层 split` (默认开启) · `补边 edge` (0–2) |
| 118 | **呼吸漂移** | `breathe`<br><sub>别名: `呼吸感微动`</sub> | Camera · 3D 手持与漂移 | 超低频连续平滑三维悬浮呼吸漂移，为静态海报、定格特写或慢镜头注入微妙的空气流动生命感，首尾无缝衔接。 | `幅度 amount` (默认 50%) · `时长 durationFrames` (24帧+) · `频率 freq` (0.2–6.0 Hz) · `随机种子 seed` (1–99) |
| 119 | **3D 手持** | `handheld`<br><sub>别名: `手持纪实晃动`</sub> | Camera · 3D 手持与漂移 | 基于双端同源 `shake-math.js` 三轴姿态模型生成带真实三维透视偏航/俯仰/微滚的纪实肩扛手持晃动（区别于普通 2D 平面上下硬抖），清理实例时自动还原图层原始 3D 开关状态。 | `幅度 amount` (默认 40%) · `频率 freq` (0.2–6.0 Hz, 默认 1.6 Hz) · `随机种子 seed` (1–99, 默认 1) · `运动模糊 blur` (默认开启) |
| 120 | **甩镜 · 左** | `whipL`<br><sub>别名: `whipLeft` `甩镜·左`</sub> | Camera · 3D 极速甩镜（快卡点） | 3D 摄像机以 `果断` 速度曲线（`curve=4`）向左急速偏航甩头，自动开启合成快门运动模糊与子帧镜像补边，专用于跨镜头衔接起手或落幅。 | `幅度 amount` (默认 60%) · `侧向 side` (0 左甩) · `曲线` (果断) · `回弹 bounce` (0–100%) · `运动模糊 blur` (开启) |
| 121 | **甩镜 · 右** | `whipR`<br><sub>别名: `whipRight` `甩镜·右`</sub> | Camera · 3D 极速甩镜（快卡点） | 3D 摄像机以 `果断` 速度曲线（`curve=4`）向右急速偏航甩头，属性写入全程受 `camera.jsx` `transaction` 保护，异常零残留回滚。 | `幅度 amount` (默认 60%) · `侧向 side` (1 右甩) · `曲线` (果断) · `回弹 bounce` (0–100%) · `运动模糊 blur` (开启) |

---

## 核验与溯源说明

- **目录与实拍图集一致性**：上表 `#001` 至 `#121` 的唯一 ID 与中文名称同 `Dove/js/card-previews.js`（共 `121` 个键）及 `Dove/img/studio/*.png`（共 `121` 张 12 帧雪碧图）逐项 1:1 对齐，零缺项、零未实拍占位项。
- **Schema 自动校验命令**：在 [`source/rust-next`](source/rust-next) 目录运行 `node inventory/generate-heritage.cjs --check` 与 `python -B qa/test-rebuild.py`，可离线复核 `heritage-core/registry.json`（含通道权重、互斥对与参数边界）同前端及 ExtendScript 宿主注册表的一致性。
