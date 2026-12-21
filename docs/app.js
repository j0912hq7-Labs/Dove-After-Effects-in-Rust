/* ==========================================================================
 * 极致丝滑的AE插件-Dove德芙 · 官网前端交互、Atelier 面板与实时图形引擎 (app.js)
 * Pure Native ES2020 · Zero Dependencies · DoveRust 5f5c1dd8 Titanium-Graphite
 * "Only the wordmark, active tool, playhead and the movie carry colour."
 * ========================================================================== */
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const DEG = Math.PI / 180;
  const RAD = 180 / Math.PI;
  const MEDIAN_WINDOW_MS = 133.3;

  // Pure DoveRust 5f5c1dd8 Atelier Titanium-Graphite Palette (Zero Warm-Brown)
  const PALETTE = Object.freeze({
    well: '#101012',
    wellAlt: '#121214',
    back: '#17171a',
    card: '#1d1d20',
    panel: '#222225',
    hair: '#353538',
    lift: '#454548',
    ink: '#f1f0ee',
    soft: '#cfced1',
    dim: '#a6a6ad',
    key: '#e8bc82',
    gold1: '#f2d3a4',
    gold3: '#b88b58',
    axisX: '#e05a52',
    axisY: '#6cc04a',
    axisZ: '#5b9cf0',
    cutBlue: '#8ab8ff',
    ok: '#8dcbac'
  });

  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const pad2 = (n) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

  // ---------- Reduced Motion Watcher ----------
  const reducedMotionMQ = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const prefersReducedMotion = () => Boolean(reducedMotionMQ && reducedMotionMQ.matches);
  const motionListeners = new Set();
  if (reducedMotionMQ) {
    const notifyMotion = () => motionListeners.forEach((fn) => {
      try { fn(prefersReducedMotion()); } catch (_) { /* no-op */ }
    });
    if (typeof reducedMotionMQ.addEventListener === 'function') {
      reducedMotionMQ.addEventListener('change', notifyMotion);
    } else if (typeof reducedMotionMQ.addListener === 'function') {
      reducedMotionMQ.addListener(notifyMotion);
    }
  }

  // ---------- Image Preload Cache ----------
  const imageCache = new Map();
  function preloadImage(url) {
    if (!url || typeof url !== 'string') return Promise.resolve(null);
    const hit = imageCache.get(url);
    if (hit) return hit.promise;
    let resolveRef;
    const img = new Image();
    img.decoding = 'async';
    const promise = new Promise((resolve) => { resolveRef = resolve; });
    img.onload = () => resolveRef(img);
    img.onerror = () => resolveRef(null);
    img.src = url;
    if (img.complete && img.naturalWidth > 0) resolveRef(img);
    imageCache.set(url, { img, promise });
    return promise;
  }

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  // ---------- Zero-Specificity (:where) Titanium-Graphite Structural Defaults ----------
  function injectStructuralDefaults() {
    if ($('dove-engine-defaults')) return;
    const style = document.createElement('style');
    style.id = 'dove-engine-defaults';
    style.textContent = `
      :where(.effect-card) {
        position: relative;
        display: flex;
        flex-direction: column;
        background: #1d1d20;
        border: 1px solid #353538;
        border-radius: 10px;
        overflow: hidden;
        cursor: pointer;
        text-align: left;
        color: #f1f0ee;
        padding: 0;
        transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms ease;
      }
      :where(.effect-card:hover, .effect-card:focus-visible) {
        transform: translateY(-2px);
        border-color: #e8bc82;
        outline: none;
      }
      :where(.card-media) {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 9;
        background-color: #101012;
        background-repeat: no-repeat;
        overflow: hidden;
      }
      :where(.card-media img) {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      :where(.card-atlas) {
        position: absolute;
        inset: 0;
        background-repeat: no-repeat;
        background-size: 600% 200%;
        pointer-events: none;
      }
      :where(.card-frame-pill) {
        position: absolute;
        top: 8px;
        right: 8px;
        z-index: 3;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(16, 16, 18, 0.84);
        border: 1px solid #454548;
        color: #f2d3a4;
        font-size: 11px;
        font-family: "SF Mono", "Cascadia Mono", Consolas, monospace;
        font-variant-numeric: tabular-nums;
        pointer-events: none;
        opacity: 0;
        transition: opacity 140ms ease;
      }
      :where(.effect-card.is-playing .card-frame-pill, .effect-card:hover .card-frame-pill) {
        opacity: 1;
      }
      :where(.card-progress) {
        position: absolute;
        left: 0;
        bottom: 0;
        z-index: 4;
        height: 2px;
        width: 100%;
        background: linear-gradient(90deg, #b88b58, #e8bc82, #f2d3a4);
        transform-origin: left center;
        transform: scaleX(0);
        pointer-events: none;
      }
      :where(.card-body) {
        padding: 11px 13px 13px;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      :where(.card-title-row) {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      :where(.card-title) {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        color: #f1f0ee;
        line-height: 1.3;
      }
      :where(.card-group) {
        font-size: 11px;
        padding: 1px 7px;
        border-radius: 5px;
        color: #cfced1;
        background: #222225;
        border: 1px solid #353538;
        white-space: nowrap;
      }
      :where(.card-meta) {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11.5px;
        color: #a6a6ad;
        font-family: "SF Mono", "Cascadia Mono", Consolas, monospace;
      }
      :where(.card-desc) {
        margin: 0;
        font-size: 12.5px;
        color: #cfced1;
        line-height: 1.45;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      :where(#detail-filmstrip) {
        display: grid;
        grid-template-columns: repeat(6, minmax(0, 1fr));
        gap: 8px;
      }
      @media (max-width: 900px) {
        :where(#detail-filmstrip) {
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
      }
      @media (max-width: 560px) {
        :where(#detail-filmstrip) {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
      }
      :where(.filmstrip-cell) {
        position: relative;
        aspect-ratio: 16 / 9;
        border-radius: 6px;
        overflow: hidden;
        background-color: #101012;
        background-repeat: no-repeat;
        background-size: 600% 200%;
        border: 1px solid #353538;
      }
      :where(.filmstrip-cell.is-peak) {
        border-color: #e8bc82;
        box-shadow: 0 0 0 1px rgba(232, 188, 130, 0.4);
      }
      :where(.filmstrip-label) {
        position: absolute;
        left: 5px;
        bottom: 4px;
        padding: 1px 6px;
        border-radius: 4px;
        font-size: 10px;
        font-family: "SF Mono", "Cascadia Mono", Consolas, monospace;
        font-variant-numeric: tabular-nums;
        background: rgba(16, 16, 18, 0.86);
        color: #f1f0ee;
      }
      :where(.filmstrip-cell.is-peak .filmstrip-label) {
        color: #f2d3a4;
        border: 1px solid rgba(232, 188, 130, 0.36);
      }
      :where(.param-chip) {
        display: inline-flex;
        align-items: center;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 12px;
        font-family: "SF Mono", "Cascadia Mono", Consolas, monospace;
        color: #f2d3a4;
        background: #222225;
        border: 1px solid #353538;
      }
      :where(.effects-empty) {
        grid-column: 1 / -1;
        padding: 40px 20px;
        text-align: center;
        color: #cfced1;
        background: #17171a;
        border: 1px dashed #353538;
        border-radius: 10px;
      }
      :where(.dove-reveal-ready) {
        opacity: 0;
        transform: translate3d(0, 14px, 0);
        transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1), transform 420ms cubic-bezier(0.22, 1, 0.36, 1);
        will-change: opacity, transform;
      }
      :where(.dove-reveal-ready.is-visible) {
        opacity: 1;
        transform: translate3d(0, 0, 0);
      }
    `;
    document.head.appendChild(style);
  }

  // ---------- Defensive Data Normalization ----------
  const GROUP_LABELS = {
    blend: '内容衔接',
    light: '电影光效与叠加',
    texture: '流体光学与变形',
    roto: 'AI 主体 Roto',
    glitch: '故障与时间切片',
    camera: '3D 摄像机运镜'
  };

  const DEFAULT_CURVES = [
    { id: 'silk', name: '丝滑', desc: '14 支实拍样片中位节奏，慢入急推柔收', pts: [[0, 0], [0.32, 0.07], [0.68, 0.93], [1, 1]] },
    { id: 'gentle', name: '柔和', desc: '低加速度柔和过渡，适合叙事镜头自然呼吸', pts: [[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]] },
    { id: 'snap', name: '果断', desc: '切点瞬时爆发主冲量，后段长尾稳态收敛', pts: [[0, 0], [0.12, 0.55], [0.40, 0.92], [1, 1]] },
    { id: 'easeIn', name: '渐入', desc: '前段蓄力克制，能量向切点末端持续聚拢', pts: [[0, 0], [0.50, 0.20], [0.85, 0.65], [1, 1]] },
    { id: 'easeOut', name: '渐出', desc: '切点即刻起势释放，阻尼平滑归零不突停', pts: [[0, 0], [0.15, 0.35], [0.50, 0.80], [1, 1]] },
    { id: 'overshoot', name: '超调回弹', desc: '冲过 100% 后弹性回落，还原机械云台惯性', pts: [[0, 0], [0.26, 0.72], [0.56, 1.12], [0.82, 1.02], [1, 1]] }
  ];

  // 8 Real-Time WebGL2 Flagship Shader Presets (syncs #atelier-dock <-> window.DoveWebGLCinema)
  const WEBGL_PRESETS = Object.freeze([
    {
      id: 'bright',
      name: '亮部先行',
      cat: 'transition',
      badge: 'Luma-First',
      defaults: { intensity: 100, softness: 32, edgeGlow: 36, chroma: 28 },
      formula: 'lumaB 0.20..0.80 迎光渗入 · 暖白柔晕 [1.0,0.98,0.96] · 原片连续运动'
    },
    {
      id: 'flash',
      name: '通透闪白',
      cat: 'transition',
      badge: 'Filmic HDR',
      defaults: { intensity: 100, softness: 46, edgeGlow: 58, chroma: 6 },
      formula: '多采样高斯泛晕 · Filmic 高光压缩曲线 · 32-bit 浮点保层次不死白'
    },
    {
      id: 'rgb',
      name: '色彩分离',
      cat: 'transition',
      badge: 'Dual LIGHTEN',
      defaults: { intensity: 100, softness: 22, edgeGlow: 30, chroma: 78 },
      formula: '双 LIGHTEN 兄弟层反向空间位移 · 边缘径向光学色散 · 中心锐利'
    },
    {
      id: 'gradwipe',
      name: '渐变擦除',
      cat: 'transition',
      badge: '7-Ch SIMD',
      defaults: { intensity: 100, softness: 32, edgeGlow: 64, chroma: 16 },
      formula: '亮度 + 颜色相似度 + Sobel 梯度 + 域扭曲 · EdgeLead×Trail 香槟金前缘'
    },
    {
      id: 'timeslice',
      name: '时间切片',
      cat: 'transition',
      badge: 'Time-Remap',
      defaults: { intensity: 100, softness: 18, edgeGlow: 28, chroma: 24 },
      formula: '斜角多带错峰相位推进 · 单基底源时间求值 · 根治倒放双影'
    },
    {
      id: 'liquid',
      name: '液态流动',
      cat: 'transition',
      badge: 'Curl Noise',
      defaults: { intensity: 100, softness: 54, edgeGlow: 34, chroma: 22 },
      formula: '2D 无散度 Curl Noise 旋度矢量场 · 双镜头流体平流与折射高光'
    },
    {
      id: 'impact',
      name: '冲击推镜',
      cat: 'camera',
      badge: '3D Cam Rᵀ',
      defaults: { intensity: 100, softness: 24, edgeGlow: 32, chroma: 20 },
      formula: '16 采样径向动态模糊 · C² 瞬推回弹缩放 · UV 镜像补边零黑边'
    },
    {
      id: 'dollyZoom',
      name: '希区柯克',
      cat: 'camera',
      badge: 'Depth FOV',
      defaults: { intensity: 100, softness: 38, edgeGlow: 22, chroma: 14 },
      formula: 'Depth Anything V2 深度锁定主体 · 中远景反向 FOV 透视拉伸与浅景深'
    }
  ]);

  function findWebGLPreset(rawId) {
    const norm = String(rawId || '').trim().toLowerCase();
    for (const p of WEBGL_PRESETS) {
      if (p.id.toLowerCase() === norm) return p;
    }
    if (norm === 'gradientwipe' || norm === 'wipe') return WEBGL_PRESETS[3];
    if (norm === 'dolly-zoom' || norm === 'vertigo') return WEBGL_PRESETS[7];
    return WEBGL_PRESETS[0];
  }

  // Maps any of the 121 AE effects to the closest real-time WebGL2 shader + parameter recipe
  function mapEffectToWebGLRecipe(effect) {
    const id = String((effect && effect.id) || '').toLowerCase();
    const group = String((effect && effect.group) || 'blend').toLowerCase();

    if (id.includes('dolly') || id.includes('depth') || group === 'roto') {
      return { shaderId: 'dollyZoom', overrides: { intensity: 100, softness: 40, edgeGlow: 26, chroma: 16, shake: false } };
    }
    if (id === 'impact' || id.includes('push') || id.includes('zoom') || id.includes('whip') || id.includes('orbit') || group === 'camera') {
      const hasImpact = id.includes('impact') || id.includes('whip') || id.includes('handheld');
      return { shaderId: 'impact', overrides: { intensity: 100, softness: 26, edgeGlow: 32, chroma: 22, shake: hasImpact } };
    }
    if (id.includes('flash') || id.includes('burn') || id.includes('leak') || id.includes('glow') || id.includes('halation')) {
      return { shaderId: 'flash', overrides: { intensity: 100, softness: 50, edgeGlow: 66, chroma: 12 } };
    }
    if (id.includes('rgb') || id.includes('chroma') || id.includes('prism') || id.includes('lens') || id.includes('lumasplit')) {
      return { shaderId: 'rgb', overrides: { intensity: 100, softness: 24, edgeGlow: 34, chroma: 84 } };
    }
    if (id.includes('slice') || id.includes('mosh') || id.includes('glitch') || id.includes('crt') || id.includes('vhs') || group === 'glitch') {
      return { shaderId: 'timeslice', overrides: { intensity: 100, softness: 16, edgeGlow: 30, chroma: 42 } };
    }
    if (id.includes('liquid') || id.includes('wriggle') || id.includes('melt') || id.includes('ripple') || id.includes('ink') || group === 'texture') {
      return { shaderId: 'liquid', overrides: { intensity: 100, softness: 56, edgeGlow: 36, chroma: 24 } };
    }
    if (id.includes('wipe') || id.includes('edge') || id.includes('voronoi') || id.includes('shatter') || id.includes('fracture')) {
      return { shaderId: 'gradwipe', overrides: { intensity: 100, softness: 30, edgeGlow: 68, chroma: 18 } };
    }
    if (group === 'light') {
      return { shaderId: 'flash', overrides: { intensity: 100, softness: 46, edgeGlow: 58, chroma: 10 } };
    }
    return { shaderId: 'bright', overrides: { intensity: 100, softness: 28, edgeGlow: 28, chroma: 12 } };
  }

  function makeSeqPaths(prefix, count = 12) {
    const arr = [];
    for (let i = 1; i <= count; i++) arr.push(`media/hero/${prefix}-${pad2(i)}.webp`);
    return arr;
  }

  function normalizeData(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const meta = (src.meta && typeof src.meta === 'object') ? src.meta : {};

    const platesSrc = (src.webglPlates && typeof src.webglPlates === 'object') ? src.webglPlates : {};
    const webglPlates = {
      plateA: String(platesSrc.plateA || 'media/hero/plate-a.webp'),
      plateB: String(platesSrc.plateB || 'media/hero/plate-b.webp'),
      depthMap: String(platesSrc.depthMap || 'media/hero/plate-depth.webp')
    };

    const fallbackHero = [
      { id: 'bright', name: '亮部先行', badge: '内容衔接', summary: '高光区域率先破界融合，运动主体保持连续速度', peakFrame: 5, paramsText: 'mapLuma 84 · softness 24 · edgeGlow 20 · curve: 丝滑 C²', frames: makeSeqPaths('hero-bright'), rawFrames: makeSeqPaths('raw') },
      { id: 'flash', name: '闪白', badge: '电影光效', summary: '32-bit HDR 柔光冲顶不死白，切点峰值精准落帧', peakFrame: 5, paramsText: 'flash 55 · bloom 30 · mapLuma 50 · HDR Safe < 2.4e-7', frames: makeSeqPaths('hero-flash'), rawFrames: makeSeqPaths('raw') },
      { id: 'rgb', name: '色彩分离', badge: '光学色散', summary: '双 LIGHTEN 兄弟层镜像空间色散，边缘零黑边污染', peakFrame: 5, paramsText: 'rgb 75 · lensCA 30 · flow 20 · 32-bit Linear Light', frames: makeSeqPaths('hero-rgb'), rawFrames: makeSeqPaths('raw') },
      { id: 'timeslice', name: '时间切片', badge: '时间重映射', summary: '先求剪裁域真实源时间再多轨采样，彻底根治双影', peakFrame: 5, paramsText: 'count 8 · frames 3 · m×r 变速微调 1.01 色差', frames: makeSeqPaths('hero-timeslice'), rawFrames: makeSeqPaths('raw') },
      { id: 'impact', name: '冲击推镜', badge: '3D 运镜', summary: 'Rᵀ 摄像机逆运动学瞬推回弹，子帧防露边零裁切', peakFrame: 5, paramsText: 'amount 60 · bounce 40 · focal 40mm · Motion Tile 108%', frames: makeSeqPaths('hero-impact'), rawFrames: makeSeqPaths('raw') }
    ];

    const rawHero = Array.isArray(src.heroPresets) && src.heroPresets.length ? src.heroPresets : fallbackHero;
    const heroPresets = rawHero.map((item, idx) => {
      const fb = fallbackHero[idx % fallbackHero.length];
      const p = (item && typeof item === 'object') ? item : {};
      const frames = Array.isArray(p.frames) && p.frames.length ? p.frames.map(String) : fb.frames;
      const rawFrames = Array.isArray(p.rawFrames) && p.rawFrames.length ? p.rawFrames.map(String) : fb.rawFrames;
      let peakFrame = isNum(p.peakFrame) ? Math.round(p.peakFrame) : 5;
      if (peakFrame >= frames.length) peakFrame = Math.floor((frames.length - 1) / 2);
      peakFrame = clamp(peakFrame, 0, Math.max(0, frames.length - 1));
      return {
        id: String(p.id || fb.id),
        name: String(p.name || p.label || fb.name),
        badge: String(p.badge || p.groupLabel || fb.badge || ''),
        summary: String(p.summary || p.desc || fb.summary || ''),
        peakFrame,
        paramsText: String(p.paramsText || p.params || p.summary || fb.paramsText || ''),
        frames,
        rawFrames
      };
    });

    const fallbackAbLevels = [
      { id: 'zero', label: '0% 归零原片', pct: 0, note: '归零后逐像素回原片（MAE = 0.0000），零残留色差与重采样损耗', afterSrc: 'media/hero/ab-zero.webp' },
      { id: 'mid', label: '25% 克制微调', pct: 25, note: 'm×r 变速偏移与 r² 几何缩放，首档微调平滑不突跳', afterSrc: 'media/hero/ab-mid.webp' },
      { id: 'peak', label: '100% 峰值发力', pct: 100, note: '光打下来主体连续运动，高光通透、运动边缘干净无双影', afterSrc: 'media/hero/ab-peak.webp' }
    ];
    const abSrc = (src.abData && typeof src.abData === 'object') ? src.abData : {};
    const abLevels = (Array.isArray(abSrc.levels) && abSrc.levels.length ? abSrc.levels : fallbackAbLevels).map((lv, i) => {
      const fb = fallbackAbLevels[i % fallbackAbLevels.length];
      const o = (lv && typeof lv === 'object') ? lv : {};
      return {
        id: String(o.id || fb.id),
        label: String(o.label || o.name || fb.label),
        pct: isNum(o.pct) ? o.pct : fb.pct,
        note: String(o.note || o.desc || fb.note),
        afterSrc: String(o.afterSrc || o.src || fb.afterSrc)
      };
    });
    const abData = {
      rawSrc: String(abSrc.rawSrc || abSrc.beforeSrc || 'media/hero/ab-zero.webp'),
      levels: abLevels
    };

    const fallbackScreens = [
      { id: 'ae-workspace', label: 'AE 2027 实机工作区', caption: 'After Effects 2027 真机完整合成工作区与已连接态 德芙 Dove Rust (5f5c1dd8) 停靠面板', src: 'media/ui/ae2027-live-workspace.png' },
      { id: 'ae-timeline', label: 'AE 2027 时间轴实拍', caption: '原生时间轴图层与关键帧结构：单步原生撤销、零静态截图遮挡', src: 'media/ui/ae2027-live-timeline.png' },
      { id: 'library', label: '转场库（已连接）', caption: 'Atelier 钛黑石墨主面板：顶栏实时同步当前合成、作用范围、帧号与丝滑状态', src: 'media/ui/ui-library.png' },
      { id: 'camera', label: '3D 运镜库', caption: '17 款三维空间摄像机运镜卡片，支持多层运动无损叠加', src: 'media/ui/ui-camera.png' },
      { id: 'adjust', label: '精细调节与三轴球', caption: '参数微调检视器、3D 震动轨迹球、单调 Hermite 包络与音频锁拍一体联动', src: 'media/ui/ui-adjust.png' },
      { id: 'curves', label: 'C² 曲线联动', caption: '分段三次速度曲线编辑器，与 AE 原生关键帧双向同步读写', src: 'media/ui/ui-curves.png' },
      { id: 'settings', label: '内存与诊断', caption: 'WASM 守护进程内存水位实时监测、缓存回收与宿主连接诊断', src: 'media/ui/ui-settings.png' },
      { id: 'narrow', label: '330px 窄停靠', caption: '针对双屏紧凑剪辑工作区优化的 330px 窄栏自适应停靠模式', src: 'media/ui/ui-narrow-330.png' }
    ];
    const uiScreens = (Array.isArray(src.uiScreens) && src.uiScreens.length ? src.uiScreens : fallbackScreens).map((sc, i) => {
      const fb = fallbackScreens[i % fallbackScreens.length];
      const o = (sc && typeof sc === 'object') ? sc : {};
      return {
        id: String(o.id || fb.id),
        label: String(o.label || o.name || o.title || fb.label),
        caption: String(o.caption || o.desc || fb.caption),
        src: String(o.src || fb.src),
        width: isNum(o.width) ? o.width : 0,
        height: isNum(o.height) ? o.height : 0
      };
    });

    const rawCurves = Array.isArray(src.curves) && src.curves.length ? src.curves : DEFAULT_CURVES;
    const curves = rawCurves.map((c, i) => {
      const fb = DEFAULT_CURVES[i % DEFAULT_CURVES.length];
      const o = (c && typeof c === 'object') ? c : {};
      let pts = Array.isArray(o.pts) ? o.pts : (Array.isArray(o.points) ? o.points : fb.pts);
      pts = pts
        .filter((pt) => Array.isArray(pt) && pt.length >= 2 && isNum(Number(pt[0])) && isNum(Number(pt[1])))
        .map((pt) => [clamp(Number(pt[0]), 0, 1), clamp(Number(pt[1]), -1.5, 2.5)]);
      if (pts.length < 2) pts = fb.pts.map((p) => [p[0], p[1]]);
      pts[0] = [0, 0];
      pts[pts.length - 1] = [1, 1];
      if (pts.length === 2) {
        pts = [[0, 0], [0.33, 0.33], [0.67, 0.67], [1, 1]];
      }
      return {
        id: String(o.id || fb.id),
        name: String(o.name || o.label || fb.name),
        desc: String(o.desc || fb.desc || ''),
        pts
      };
    });

    const rawEffects = Array.isArray(src.effects) ? src.effects : [];
    const effects = rawEffects.map((ef, idx) => {
      const o = (ef && typeof ef === 'object') ? ef : {};
      const id = String(o.id || `effect-${idx + 1}`);
      const group = GROUP_LABELS[o.group] ? o.group : (GROUP_LABELS[o.cat] ? o.cat : 'blend');
      const frames = isNum(o.frames) && o.frames > 0 ? Math.round(o.frames) : 12;
      const columns = isNum(o.columns) && o.columns > 0 ? Math.round(o.columns) : 6;
      const rawPoster = isNum(o.posterIndex) ? Math.round(o.posterIndex) : (isNum(o.poster) ? Math.round(o.poster) - 1 : 5);
      const posterIndex = clamp(rawPoster, 0, Math.max(0, frames - 1));
      let keyParams = [];
      if (Array.isArray(o.keyParams)) {
        keyParams = o.keyParams.map(String).filter(Boolean);
      } else if (typeof o.keyParams === 'string' && o.keyParams.trim()) {
        keyParams = o.keyParams.split(/[·,;，；|]+/).map((s) => s.trim()).filter(Boolean);
      } else if (o.params && typeof o.params === 'object') {
        keyParams = Object.entries(o.params).slice(0, 6).map(([k, v]) => `${k}: ${v}`);
      }
      return {
        id,
        name: String(o.name || id),
        group,
        groupLabel: String(o.groupLabel || GROUP_LABELS[group] || '实机效果'),
        featured: Boolean(o.featured),
        frames,
        fps: isNum(o.fps) && o.fps > 0 ? o.fps : 30,
        posterIndex,
        columns,
        cellW: isNum(o.cellW) ? o.cellW : 288,
        cellH: isNum(o.cellH) ? o.cellH : 162,
        posterUrl: String(o.posterUrl || o.posterSrc || `media/posters/${id}.webp`),
        atlasUrl: String(o.atlasUrl || o.atlasSrc || `media/atlas/${id}.webp`),
        desc: String(o.desc || o.summary || `${GROUP_LABELS[group]} · AE 2027 实机 12 帧逐帧采样`),
        keyParams
      };
    });

    return { meta, webglPlates, heroPresets, abData, uiScreens, curves, effects };
  }

  // ---------- UI Helpers ----------
  const STATE_CLASSES = new Set(['is-active', 'active', 'selected', 'is-selected', 'current', 'is-on']);

  function captureButtonClass(container, fallback = 'tab-btn') {
    if (!container) return fallback;
    const sample = container.querySelector('button');
    if (!sample || !sample.className) return fallback;
    const kept = sample.className
      .split(/\s+/)
      .filter((c) => c && !STATE_CLASSES.has(c));
    return kept.length ? kept.join(' ') : fallback;
  }

  function setTabActive(btn, active) {
    if (!btn) return;
    btn.classList.toggle('is-active', active);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (btn.getAttribute('role') === 'radio') {
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
    }
    if (active) btn.dataset.active = 'true';
    else delete btn.dataset.active;
  }

  function safeDialogOpen(dialog) {
    if (!dialog) return;
    try {
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } catch (_) {
      dialog.setAttribute('open', '');
    }
  }

  function safeDialogClose(dialog) {
    if (!dialog) return;
    try {
      if (typeof dialog.close === 'function' && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    } catch (_) {
      dialog.removeAttribute('open');
    }
  }

  // ---------- Shared C² Spline Math ----------
  function solveC2Spline(pts) {
    const n = pts.length;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const h = new Array(n - 1);
    const d = new Array(n - 1);
    for (let k = 0; k < n - 1; k++) {
      h[k] = Math.max(1e-5, xs[k + 1] - xs[k]);
      d[k] = (ys[k + 1] - ys[k]) / h[k];
    }
    if (n === 2) return { xs, ys, h, m: [d[0], d[0]] };

    const lower = new Array(n).fill(0);
    const diag = new Array(n).fill(0);
    const upper = new Array(n).fill(0);
    const rhs = new Array(n).fill(0);

    diag[0] = 2;
    upper[0] = 1;
    rhs[0] = 3 * d[0];

    for (let k = 1; k < n - 1; k++) {
      lower[k] = h[k];
      diag[k] = 2 * (h[k - 1] + h[k]);
      upper[k] = h[k - 1];
      rhs[k] = 3 * (h[k] * d[k - 1] + h[k - 1] * d[k]);
    }

    lower[n - 1] = 1;
    diag[n - 1] = 2;
    rhs[n - 1] = 3 * d[n - 2];

    for (let i = 1; i < n; i++) {
      const w = lower[i] / diag[i - 1];
      diag[i] -= w * upper[i - 1];
      rhs[i] -= w * rhs[i - 1];
    }
    const m = new Array(n);
    m[n - 1] = rhs[n - 1] / diag[n - 1];
    for (let i = n - 2; i >= 0; i--) {
      m[i] = (rhs[i] - upper[i] * m[i + 1]) / diag[i];
    }
    return { xs, ys, h, m };
  }

  function evalHermiteSpline(sp, uRaw) {
    const u = clamp(uRaw, 0, 1);
    const { xs, ys, h, m } = sp;
    let k = 0;
    while (k < xs.length - 2 && u > xs[k + 1]) k++;
    const hk = h[k];
    const t = (u - xs[k]) / hk;
    const t2 = t * t;
    const t3 = t2 * t;
    const p =
      (2 * t3 - 3 * t2 + 1) * ys[k] +
      (t3 - 2 * t2 + t) * hk * m[k] +
      (-2 * t3 + 3 * t2) * ys[k + 1] +
      (t3 - t2) * hk * m[k + 1];
    const v =
      ((6 * t2 - 6 * t) * ys[k] +
        (3 * t2 - 4 * t + 1) * hk * m[k] +
        (-6 * t2 + 6 * t) * ys[k + 1] +
        (3 * t2 - 2 * t) * hk * m[k + 1]) /
      hk;
    return { p, v };
  }

  const SILK_SPLINE = solveC2Spline([[0, 0], [0.32, 0.07], [0.68, 0.93], [1, 1]]);
  const GENTLE_SPLINE = solveC2Spline([[0, 0], [0.25, 0.16], [0.75, 0.84], [1, 1]]);

  // ==========================================================================
  // MODULE 1: 一体化 Atelier 停靠面板 (#atelier-dock) ↔ WebGL2 实时放映台 (#stage)
  // ==========================================================================
  let stageController = null;

  function initAtelierCinemaStage(data) {
    const stageSection = $('stage');
    const heroStage = $('hero-stage') || stageSection;
    const dockEl = $('atelier-dock');
    const railEl = $('atelier-rail');
    const scopeEl = $('atelier-scope');
    const presetsEl = $('atelier-presets') || $('hero-preset-tabs');
    const cinemaCanvas = $('webgl-cinema-canvas');
    const heroImgFallback = $('hero-img');
    const cinemaStatus = $('cinema-status');
    const hudSvg = $('cinema-hud-svg');

    const swShake = $('sw-shake');
    const swSilk = $('sw-silk');
    const swBeat = $('sw-beat');

    const ctrlIntensity = $('ctrl-intensity');
    const ctrlSoftness = $('ctrl-softness');
    const ctrlEdge = $('ctrl-edge');
    const ctrlChroma = $('ctrl-chroma');

    const playBtn = $('hero-play-btn');
    const prevBtn = $('hero-prev-btn');
    const nextBtn = $('hero-next-btn');
    const scrubber = $('hero-scrubber');
    const holdRawBtn = $('hero-hold-raw-btn');
    const readoutEl = $('hero-frame-readout');
    const paramsStrip = $('hero-params-strip');

    // If neither WebGL canvas nor legacy hero image exists, skip cleanly
    if (!cinemaCanvas && !heroImgFallback && !dockEl) return null;

    // Read initial switch states from DOM if pre-marked, otherwise use canonical defaults
    const readSwitchDOM = (el, defVal) => {
      if (!el) return defVal;
      if (el.tagName === 'INPUT' && el.type === 'checkbox') return Boolean(el.checked);
      const ac = el.getAttribute('aria-checked') || el.getAttribute('aria-pressed');
      if (ac === 'true') return true;
      if (ac === 'false') return false;
      if (el.classList.contains('is-on') || el.classList.contains('is-active')) return true;
      return defVal;
    };

    const state = {
      effectId: 'bright',
      progress: 0.45,
      playing: !prefersReducedMotion(),
      backend: 'webgl2',
      fps: 60,
      scope: 'cut',
      rail: 'transition',
      params: {
        intensity: ctrlIntensity && isNum(Number(ctrlIntensity.value)) ? Number(ctrlIntensity.value) : 100,
        softness: ctrlSoftness && isNum(Number(ctrlSoftness.value)) ? Number(ctrlSoftness.value) : 28,
        edgeGlow: ctrlEdge && isNum(Number(ctrlEdge.value)) ? Number(ctrlEdge.value) : 26,
        chroma: ctrlChroma && isNum(Number(ctrlChroma.value)) ? Number(ctrlChroma.value) : 10,
        shake: readSwitchDOM(swShake, false),
        silkC2: readSwitchDOM(swSilk, true),
        beatSnap: readSwitchDOM(swBeat, false),
        holdRaw: false
      }
    };

    let cinema = null;
    let fallbackRaf = 0;
    let inViewport = true;

    // ---- Build or Bind #cinema-hud-svg (Dynamic Timeline & C² Velocity HUD) ----
    let hudNodes = null;
    function ensureHudSvg() {
      if (!hudSvg) return null;
      if (hudNodes) return hudNodes;

      // Check if @web-stage pre-authored specific SVG IDs inside #cinema-hud-svg
      const existingVel = hudSvg.querySelector('#hud-velocity-path, #hud-vel-path, [data-hud="velocity"]');
      const existingArea = hudSvg.querySelector('#hud-velocity-area, #hud-vel-area, [data-hud="velocity-area"]');
      const existingProg = hudSvg.querySelector('#hud-progress-path, #hud-prog-path, [data-hud="progress"]');
      const existingPlayhead = hudSvg.querySelector('#hud-playhead, [data-hud="playhead"]');
      const existingBeat = hudSvg.querySelector('#hud-beat-marker, [data-hud="beat"]');
      const existingCut = hudSvg.querySelector('#hud-cut-line');
      const existingDot = hudSvg.querySelector('#hud-playhead-dot, #hud-vel-dot, [data-hud="dot"]');

      const vb = hudSvg.getAttribute('viewBox');
      let W = 640, H = 76;
      if (vb) {
        const parts = vb.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 20 && parts[3] > 20) {
          W = parts[2];
          H = parts[3];
        }
      } else {
        hudSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      }

      if (existingVel || existingPlayhead) {
        hudSvg.style.cursor = 'ew-resize';
        hudSvg.style.touchAction = 'none';
        const dotInsidePlayhead = Boolean(existingDot && existingPlayhead && existingPlayhead.contains(existingDot));
        hudNodes = {
          W,
          H,
          padL: 0,
          padR: 0,
          padT: 12,
          padB: Math.max(12, H - 62),
          velArea: existingArea,
          velPath: existingVel,
          progPath: existingProg,
          beatGroup: existingBeat,
          cutLine: existingCut,
          playheadGroup: existingPlayhead,
          velDot: existingDot,
          dotInsidePlayhead,
          custom: true
        };
        return hudNodes;
      }

      // Populate full pure-Atelier Titanium-Graphite timeline & velocity HUD
      hudSvg.innerHTML = '';
      const defs = svgEl('defs');
      const grad = svgEl('linearGradient', { id: 'doveHudVelGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
      grad.append(
        svgEl('stop', { offset: '0%', 'stop-color': PALETTE.key, 'stop-opacity': '0.32' }),
        svgEl('stop', { offset: '100%', 'stop-color': PALETTE.key, 'stop-opacity': '0.02' })
      );
      defs.appendChild(grad);
      hudSvg.appendChild(defs);

      const padL = 28, padR = 28, padT = 15, padB = 18;
      const plotW = W - padL - padR;
      const baseLineY = H - padB;

      // Subtle frame ruler ticks F01..F12
      const gridG = svgEl('g', { 'aria-hidden': 'true' });
      for (let i = 0; i <= 11; i++) {
        const u = i / 11;
        const x = (padL + u * plotW).toFixed(1);
        const isMid = i === 5;
        gridG.appendChild(svgEl('line', {
          x1: x,
          y1: isMid ? padT - 2 : baseLineY - 6,
          x2: x,
          y2: baseLineY,
          stroke: isMid ? 'rgba(232,188,130,0.26)' : '#353538',
          'stroke-width': '1',
          'stroke-dasharray': isMid ? '2 2' : ''
        }));
        if (i === 0 || i === 5 || i === 11) {
          const lbl = svgEl('text', {
            x,
            y: H - 4,
            fill: isMid ? PALETTE.gold1 : PALETTE.dim,
            'font-size': '9.5',
            'font-family': '"SF Mono", "Cascadia Mono", Consolas, monospace',
            'text-anchor': i === 0 ? 'start' : (i === 11 ? 'end' : 'middle')
          });
          lbl.textContent = isMid ? 'F06 · PEAK (66.7ms)' : (i === 0 ? 'F01 (0ms)' : 'F12 (133.3ms)');
          gridG.appendChild(lbl);
        }
      }
      gridG.appendChild(svgEl('line', {
        x1: padL,
        y1: baseLineY,
        x2: W - padR,
        y2: baseLineY,
        stroke: '#353538',
        'stroke-width': '1'
      }));
      hudSvg.appendChild(gridG);

      const velArea = svgEl('path', { fill: 'url(#doveHudVelGrad)' });
      const progPath = svgEl('path', {
        fill: 'none',
        stroke: 'rgba(207, 206, 209, 0.36)',
        'stroke-width': '1.3',
        'stroke-dasharray': '3 3'
      });
      const velPath = svgEl('path', {
        fill: 'none',
        stroke: PALETTE.key,
        'stroke-width': '2',
        'stroke-linecap': 'round'
      });

      const beatGroup = svgEl('g', { opacity: '0' });
      const midX = (padL + 0.5 * plotW).toFixed(1);
      beatGroup.append(
        svgEl('line', {
          x1: midX,
          y1: padT - 4,
          x2: midX,
          y2: baseLineY,
          stroke: PALETTE.gold1,
          'stroke-width': '1.4',
          'stroke-dasharray': '2 2'
        }),
        svgEl('polygon', {
          points: `${midX},${padT - 5} ${Number(midX) + 4},${padT - 1} ${midX},${padT + 3} ${Number(midX) - 4},${padT - 1}`,
          fill: PALETTE.gold1
        })
      );

      const playheadGroup = svgEl('g');
      const phLine = svgEl('line', {
        x1: '0',
        y1: padT - 4,
        x2: '0',
        y2: baseLineY,
        stroke: PALETTE.gold1,
        'stroke-width': '1.6'
      });
      // Authentic AE playhead crown matching atelier.css .studio-frame::before
      const phCrown = svgEl('polygon', {
        points: '-4.5,4 4.5,4 4.5,8 1,11.5 -1,11.5 -4.5,8',
        fill: PALETTE.key
      });
      playheadGroup.append(phLine, phCrown);

      const velDot = svgEl('circle', {
        cx: midX,
        cy: baseLineY,
        r: '3.6',
        fill: '#ffffff',
        stroke: PALETTE.key,
        'stroke-width': '1.8'
      });

      const hudReadout = svgEl('text', {
        x: W - padR,
        y: 11,
        fill: PALETTE.soft,
        'font-size': '9.5',
        'font-family': '"SF Mono", "Cascadia Mono", Consolas, monospace',
        'text-anchor': 'end'
      });

      hudSvg.append(velArea, progPath, velPath, beatGroup, playheadGroup, velDot, hudReadout);
      hudSvg.style.cursor = 'ew-resize';
      hudSvg.style.touchAction = 'none';

      hudNodes = {
        W,
        H,
        padL,
        padR,
        padT,
        padB,
        velArea,
        velPath,
        progPath,
        beatGroup,
        playheadGroup,
        velDot,
        hudReadout,
        custom: false
      };
      return hudNodes;
    }

    function evalActiveProgressAndVelocity(tRaw) {
      const t = clamp(tRaw, 0, 1);
      const sp = state.params.silkC2 ? SILK_SPLINE : GENTLE_SPLINE;
      const { p, v } = evalHermiteSpline(sp, t);
      const m = clamp(state.params.intensity / 100, 0, 1);
      const mr = m * m; // m * r micro-tuning law (r = max(m, 0))
      const beatBoost = state.params.beatSnap ? 0.22 * Math.exp(-Math.pow((t - 0.5) / 0.075, 2)) : 0;
      return {
        progressVal: p,
        velocityVal: (v + beatBoost * 2.2) * (state.params.holdRaw ? 0 : (0.15 * m + 0.85 * mr)),
        mr
      };
    }

    function renderHudSvg(liveTick = null) {
      const h = ensureHudSvg();
      if (!h) return;
      const { W, H, padL, padR, padT, padB } = h;
      const plotW = Math.max(40, W - padL - padR);
      const plotH = Math.max(18, H - padT - padB);
      const baseY = H - padB;

      const STEPS = 72;
      const vMaxRef = 2.85;
      let dVel = '';
      let dArea = `M ${padL.toFixed(1)} ${baseY.toFixed(1)}`;
      let dProg = '';

      for (let i = 0; i <= STEPS; i++) {
        const u = i / STEPS;
        const x = padL + u * plotW;
        const ev = evalActiveProgressAndVelocity(u);
        const vy = baseY - clamp(ev.velocityVal / vMaxRef, 0, 1.04) * plotH;
        const py = baseY - clamp(ev.progressVal, 0, 1) * plotH;
        dVel += `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${vy.toFixed(1)} `;
        dArea += ` L ${x.toFixed(1)} ${vy.toFixed(1)}`;
        dProg += `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${py.toFixed(1)} `;
      }
      dArea += ` L ${(padL + plotW).toFixed(1)} ${baseY.toFixed(1)} Z`;

      if (h.velPath) h.velPath.setAttribute('d', dVel.trim());
      if (h.velArea) h.velArea.setAttribute('d', dArea);
      if (h.progPath) h.progPath.setAttribute('d', dProg.trim());
      if (h.beatGroup) {
        h.beatGroup.setAttribute('opacity', state.params.beatSnap ? '1' : '0.28');
      }
      if (h.cutLine) {
        h.cutLine.setAttribute('stroke', state.params.beatSnap ? PALETTE.key : '#525258');
      }

      const curT = clamp(state.progress, 0, 1);
      const phX = padL + curT * plotW;
      const curEv = evalActiveProgressAndVelocity(curT);
      const phVY = baseY - clamp(curEv.velocityVal / vMaxRef, 0, 1.04) * plotH;

      if (h.playheadGroup) {
        if (h.playheadGroup.tagName.toLowerCase() === 'line') {
          h.playheadGroup.setAttribute('x1', phX.toFixed(1));
          h.playheadGroup.setAttribute('x2', phX.toFixed(1));
        } else {
          h.playheadGroup.setAttribute('transform', `translate(${phX.toFixed(2)}, 0)`);
        }
      }
      if (h.velDot) {
        h.velDot.setAttribute('cx', h.dotInsidePlayhead ? '0' : phX.toFixed(2));
        h.velDot.setAttribute('cy', phVY.toFixed(2));
      }
      if (h.hudReadout) {
        const vShow = liveTick && isNum(liveTick.velocity) ? liveTick.velocity : curEv.velocityVal;
        const curveTag = state.params.silkC2 ? 'C² 丝滑' : '标准柔和';
        h.hudReadout.textContent = state.params.holdRaw
          ? 'RAW 原片直通 · v(t) = 0.00×'
          : `${curveTag} · v(t) ${vShow.toFixed(2)}× · m×r ${curEv.mr.toFixed(3)}`;
      }
    }

    // Allow scrubbing directly on #cinema-hud-svg
    if (hudSvg) {
      let hudDragging = false;
      const scrubFromHud = (ev) => {
        const h = ensureHudSvg();
        if (!h) return;
        const r = hudSvg.getBoundingClientRect();
        if (r.width <= 4) return;
        const relX = ((ev.clientX - r.left) / r.width) * h.W;
        const nextT = clamp((relX - h.padL) / Math.max(20, h.W - h.padL - h.padR), 0, 1);
        setProgress(nextT, true);
      };
      hudSvg.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        hudDragging = true;
        ev.preventDefault();
        try { hudSvg.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        scrubFromHud(ev);
      });
      hudSvg.addEventListener('pointermove', (ev) => {
        if (hudDragging) scrubFromHud(ev);
      });
      const endHudDrag = () => { hudDragging = false; };
      hudSvg.addEventListener('pointerup', endHudDrag);
      hudSvg.addEventListener('pointercancel', endHudDrag);
      hudSvg.addEventListener('lostpointercapture', endHudDrag);
    }

    // ---- Transport & Readout UI Sync ----
    const playLabelNode = playBtn ? playBtn.querySelector('[data-play-label], .btn-label, span:last-child') : null;
    const hasCustomSvg = playBtn ? Boolean(playBtn.querySelector('svg')) : false;

    function updatePlayBtnUI() {
      if (!playBtn) return;
      const active = state.playing;
      playBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      playBtn.setAttribute('aria-label', active ? '暂停实时着色器巡演' : '播放 60fps WebGL2 实时转场');
      playBtn.dataset.playing = active ? 'true' : 'false';
      playBtn.classList.toggle('is-playing', active);
      if (playLabelNode && hasCustomSvg) {
        playLabelNode.textContent = active ? '暂停' : '播放';
      } else if (!hasCustomSvg) {
        playBtn.textContent = active ? '⏸ 暂停' : '▶ 播放';
      }
    }

    function updateScrubberUI() {
      if (!scrubber) return;
      const min = isNum(Number(scrubber.min)) ? Number(scrubber.min) : 0;
      const max = isNum(Number(scrubber.max)) && Number(scrubber.max) > min ? Number(scrubber.max) : 100;
      const targetVal = min + state.progress * (max - min);
      const step = Number(scrubber.step);
      const formatted = step >= 1 ? String(Math.round(targetVal)) : targetVal.toFixed(1);
      if (document.activeElement !== scrubber || !scrubber._isDragging) {
        scrubber.value = formatted;
      }
      const pctStr = `${(clamp(state.progress, 0, 1) * 100).toFixed(2)}%`;
      scrubber.style.setProperty('--fill', pctStr);
      scrubber.style.setProperty('--progress', pctStr);
      scrubber.style.setProperty('--pos', pctStr);
    }

    function updateReadouts(liveTick = null) {
      const preset = findWebGLPreset(state.effectId);
      const frame12 = clamp(Math.round(state.progress * 11) + 1, 1, 12);
      const tc = `00:00:02:${pad2(frame12)}`;
      const m = clamp(state.params.intensity / 100, 0, 1);
      const mr = (liveTick && isNum(liveTick.effectiveM)) ? liveTick.effectiveM : m * m;

      if (readoutEl) {
        if (state.params.holdRaw) {
          readoutEl.textContent = `原片对照中 · ${tc} · F${pad2(frame12)} / 12 · RAW 0% 残留`;
        } else {
          const pct = Math.round(state.params.intensity);
          const peakTag = Math.abs(state.progress - 0.5) < 0.06 ? 'PEAK 发力' : `进度 ${Math.round(state.progress * 100)}%`;
          readoutEl.textContent = `${tc} · F${pad2(frame12)} / 12 · ${preset.name} ${pct}% (${peakTag})`;
        }
        readoutEl.classList.toggle('is-raw', state.params.holdRaw);
      }

      if (cinemaStatus) {
        const backendLabel = state.backend === 'webgl2' ? 'WebGL2 GLSL' : 'Canvas 2D';
        const fpsVal = (liveTick && isNum(liveTick.fps) && liveTick.fps > 0) ? Math.round(liveTick.fps) : state.fps;
        cinemaStatus.textContent = state.params.holdRaw
          ? `${backendLabel} · RAW 原片直通 (0% 介入)`
          : `${backendLabel} · ${fpsVal} FPS · ${preset.name} · m×r ${mr.toFixed(3)}`;
      }

      const dockModeReadout = $('dock-mode-readout');
      if (dockModeReadout) {
        const modeTags = [
          state.params.silkC2 ? '丝滑 C²' : '柔和',
          state.params.shake ? '震动' : null,
          state.params.beatSnap ? '锁拍' : null
        ].filter(Boolean);
        dockModeReadout.textContent = modeTags.join(' · ');
      }

      if (paramsStrip) {
        const mr2 = m * m;
        const flags = [
          state.params.silkC2 ? 'C² 丝滑' : '标准柔和',
          state.params.shake ? '3D Rᵀ 震动' : null,
          state.params.beatSnap ? 't=0.500 锁拍' : null,
          'UV 镜像补边零黑边'
        ].filter(Boolean).join(' · ');
        paramsStrip.textContent = state.params.holdRaw
          ? `[原片直通] ${preset.name} — 松开按钮或空格立即恢复 GPU 实时着色器渲染`
          : `${preset.name} · m×r = ${mr.toFixed(3)} · r² = ${mr2.toFixed(3)} · 柔和度 ${Math.round(state.params.softness)} · 边缘辉光 ${Math.round(state.params.edgeGlow)} · 空间色散 ${Math.round(state.params.chroma)} · ${flags}`;
      }

      if (heroStage) {
        heroStage.classList.toggle('is-raw', state.params.holdRaw);
        heroStage.dataset.raw = state.params.holdRaw ? 'true' : 'false';
      }
      if (holdRawBtn) {
        holdRawBtn.classList.toggle('is-active', state.params.holdRaw);
        holdRawBtn.classList.toggle('active', state.params.holdRaw);
        holdRawBtn.setAttribute('aria-pressed', state.params.holdRaw ? 'true' : 'false');
      }

      // Legacy 12-frame image fallback if #webgl-cinema-canvas is absent
      if (!cinemaCanvas && heroImgFallback) {
        const hp = data.heroPresets.find((p) => p.id === state.effectId) || data.heroPresets[0];
        if (hp) {
          const idx = clamp(frame12 - 1, 0, hp.frames.length - 1);
          const targetSrc = state.params.holdRaw ? (hp.rawFrames[idx] || hp.frames[idx]) : hp.frames[idx];
          if (targetSrc && heroImgFallback.getAttribute('src') !== targetSrc) {
            heroImgFallback.setAttribute('src', targetSrc);
          }
        }
      }
    }

    function pushParamsToCinema() {
      if (cinema && typeof cinema.setParams === 'function') {
        cinema.setParams({ ...state.params });
      }
      renderHudSvg();
      updateReadouts();
    }

    function setProgress(nextT, pauseOnManual = false) {
      if (pauseOnManual && state.playing) {
        setPlaying(false);
      }
      state.progress = clamp(nextT, 0, 1);
      if (cinema && typeof cinema.setProgress === 'function') {
        cinema.setProgress(state.progress);
      }
      updateScrubberUI();
      renderHudSvg();
      updateReadouts();
    }

    function setPlaying(nextBool) {
      state.playing = Boolean(nextBool);
      if (cinema && typeof cinema.setPlaying === 'function') {
        cinema.setPlaying(state.playing && inViewport && !state.params.holdRaw);
      } else {
        syncFallbackLoop();
      }
      updatePlayBtnUI();
    }

    function setRawHold(active) {
      const next = Boolean(active);
      if (state.params.holdRaw === next) return;
      state.params.holdRaw = next;
      if (cinema && typeof cinema.setParams === 'function') {
        cinema.setParams({ holdRaw: next });
      }
      renderHudSvg();
      updateReadouts();
    }

    // ---- Fallback Internal Clock if DoveWebGLCinema is unavailable ----
    let lastFallbackTs = 0;
    function syncFallbackLoop() {
      if (cinema) return;
      if (fallbackRaf) {
        window.cancelAnimationFrame(fallbackRaf);
        fallbackRaf = 0;
      }
      if (state.playing && inViewport && !state.params.holdRaw) {
        lastFallbackTs = performance.now();
        const step = (now) => {
          const dt = Math.min(0.1, (now - lastFallbackTs) / 1000);
          lastFallbackTs = now;
          state.progress = (state.progress + dt * 0.42) % 1;
          updateScrubberUI();
          renderHudSvg();
          updateReadouts();
          if (state.playing && inViewport && !state.params.holdRaw) {
            fallbackRaf = window.requestAnimationFrame(step);
          }
        };
        fallbackRaf = window.requestAnimationFrame(step);
      }
    }

    // ---- Connect window.DoveWebGLCinema ----
    if (cinemaCanvas && window.DoveWebGLCinema && typeof window.DoveWebGLCinema.create === 'function') {
      try {
        cinema = window.DoveWebGLCinema.create(cinemaCanvas, {
          plateA: data.webglPlates.plateA,
          plateB: data.webglPlates.plateB,
          depthMap: data.webglPlates.depthMap,
          onReady: (info) => {
            if (info && info.backend) state.backend = info.backend;
            updateReadouts();
          },
          onTick: (tickState) => {
            if (!tickState) return;
            if (isNum(tickState.progress)) state.progress = clamp(tickState.progress, 0, 1);
            if (isNum(tickState.fps) && tickState.fps > 0) state.fps = tickState.fps;
            if (tickState.mode) state.backend = tickState.mode;
            updateScrubberUI();
            renderHudSvg(tickState);
            updateReadouts(tickState);
          }
        });
      } catch (_) {
        cinema = null;
      }
    }

    // ---- Bind #atelier-presets (8 Flagship Shader Buttons) ----
    const presetButtons = new Map();
    if (presetsEl) {
      const existingBtns = Array.from(presetsEl.querySelectorAll('button, [data-effect], [data-preset]'));
      const matchesAllEight = existingBtns.length >= 6 && existingBtns.some((b) => {
        const key = b.dataset.effect || b.dataset.preset || b.dataset.id || '';
        return Boolean(key);
      });

      if (matchesAllEight) {
        existingBtns.forEach((btn) => {
          const rawKey = btn.dataset.effect || btn.dataset.preset || btn.dataset.id || btn.textContent;
          const pr = findWebGLPreset(rawKey);
          btn.dataset.effect = pr.id;
          btn.dataset.cat = pr.cat;
          btn.addEventListener('click', () => selectEffect(pr.id, null, true));
          presetButtons.set(pr.id, btn);
        });
      } else {
        const baseCls = captureButtonClass(presetsEl, 'atelier-preset-btn');
        presetsEl.innerHTML = '';
        WEBGL_PRESETS.forEach((pr) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = baseCls;
          btn.dataset.effect = pr.id;
          btn.dataset.cat = pr.cat;
          btn.textContent = pr.name;
          btn.title = `${pr.name} (${pr.badge}) — ${pr.formula}`;
          btn.addEventListener('click', () => selectEffect(pr.id, null, true));
          presetsEl.appendChild(btn);
          presetButtons.set(pr.id, btn);
        });
      }
    }

    // ---- Bind 4 Sliders (#ctrl-intensity, #ctrl-softness, #ctrl-edge, #ctrl-chroma) ----
    // Includes live CSS fill sync, numeric output sync, double-click reset, & Shift 0.2x fine scrubbing!
    const SLIDER_DEFS = [
      { key: 'intensity', el: ctrlIntensity, valIds: ['val-intensity', 'out-intensity', 'ctrl-intensity-val'] },
      { key: 'softness', el: ctrlSoftness, valIds: ['val-softness', 'out-softness', 'ctrl-softness-val'] },
      { key: 'edgeGlow', el: ctrlEdge, valIds: ['val-edge', 'out-edge', 'ctrl-edge-val', 'val-edgeGlow'] },
      { key: 'chroma', el: ctrlChroma, valIds: ['val-chroma', 'out-chroma', 'ctrl-chroma-val'] }
    ];

    function findSliderReadout(def) {
      for (const id of def.valIds) {
        const found = $(id);
        if (found) return found;
      }
      if (!def.el) return null;
      const id = def.el.id;
      if (id) {
        const byAttr = document.querySelector(`[data-for="${id}"], output[for="${id}"]`);
        if (byAttr) return byAttr;
      }
      const row = def.el.closest('.ctrl-row, .slider-row, .param-row, .atelier-ctrl, label, div');
      return row ? row.querySelector('output, .ctrl-val, .slider-val, .param-val, .val') : null;
    }

    function syncSliderUI(def, rawVal) {
      const el = def.el;
      if (!el) return;
      const min = isNum(Number(el.min)) ? Number(el.min) : 0;
      const max = isNum(Number(el.max)) && Number(el.max) > min ? Number(el.max) : 100;
      const v = clamp(rawVal, min, max);
      const isFine = Math.abs(v - Math.round(v)) >= 0.05;
      el.value = isFine ? v.toFixed(1) : String(Math.round(v));
      const pct = ((v - min) / (max - min)) * 100;
      const pctStr = `${pct.toFixed(2)}%`;
      el.style.setProperty('--fill', pctStr);
      el.style.setProperty('--progress', pctStr);
      el.style.setProperty('--pos', pctStr);

      const outNode = findSliderReadout(def);
      if (outNode) {
        const suffix = outNode.dataset.unit ?? (def.key === 'intensity' ? '%' : '');
        const hasPercentInInitial = /%/.test(outNode.textContent || '');
        const unit = suffix || (hasPercentInInitial ? '%' : '');
        outNode.textContent = `${isFine ? v.toFixed(1) : Math.round(v)}${unit}`;
      }
    }

    function syncAllSlidersFromState() {
      SLIDER_DEFS.forEach((def) => syncSliderUI(def, state.params[def.key]));
    }

    SLIDER_DEFS.forEach((def) => {
      const el = def.el;
      if (!el) return;
      el.step = '0.1';

      let fineDrag = null;

      el.addEventListener('pointerdown', (ev) => {
        if (!ev.shiftKey) {
          fineDrag = null;
          return;
        }
        // Shift + Drag: 0.2x fine precision micro-scrubbing
        ev.preventDefault();
        const rect = el.getBoundingClientRect();
        fineDrag = {
          startX: ev.clientX,
          startVal: Number(state.params[def.key]) || 0,
          width: Math.max(40, rect.width),
          min: isNum(Number(el.min)) ? Number(el.min) : 0,
          max: isNum(Number(el.max)) && Number(el.max) > 0 ? Number(el.max) : 100
        };
        if (dockEl) dockEl.classList.add('is-shift');
        try { el.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
      });

      el.addEventListener('pointermove', (ev) => {
        if (!fineDrag) return;
        const deltaPct = (ev.clientX - fineDrag.startX) / fineDrag.width;
        const nextVal = clamp(
          fineDrag.startVal + deltaPct * (fineDrag.max - fineDrag.min) * 0.2,
          fineDrag.min,
          fineDrag.max
        );
        state.params[def.key] = Math.round(nextVal * 10) / 10;
        syncSliderUI(def, state.params[def.key]);
        pushParamsToCinema();
      });

      const stopFine = () => {
        if (fineDrag) {
          fineDrag = null;
          if (dockEl) dockEl.classList.remove('is-shift');
        }
      };
      el.addEventListener('pointerup', stopFine);
      el.addEventListener('pointercancel', stopFine);
      el.addEventListener('lostpointercapture', stopFine);

      el.addEventListener('input', () => {
        if (fineDrag) return;
        state.params[def.key] = clamp(Number(el.value) || 0, 0, 100);
        syncSliderUI(def, state.params[def.key]);
        pushParamsToCinema();
      });

      const resetToDefault = () => {
        const pr = findWebGLPreset(state.effectId);
        const defVal = pr.defaults[def.key] ?? 50;
        state.params[def.key] = defVal;
        syncSliderUI(def, defVal);
        pushParamsToCinema();
      };
      el.addEventListener('dblclick', resetToDefault);
      const outNode = findSliderReadout(def);
      if (outNode) outNode.addEventListener('dblclick', resetToDefault);
    });

    // Track global Shift indicator on #atelier-dock
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Shift' && dockEl) dockEl.classList.add('is-shift');
    });
    window.addEventListener('keyup', (ev) => {
      if (ev.key === 'Shift' && dockEl) dockEl.classList.remove('is-shift');
    });

    // ---- Bind 3 True Switches (#sw-shake, #sw-silk, #sw-beat) ----
    const switchSyncers = {};
    function bindSwitch(el, paramKey) {
      if (!el) return;
      const syncUI = (val) => {
        const on = Boolean(val);
        if (el.tagName === 'INPUT' && el.type === 'checkbox') {
          el.checked = on;
        } else {
          if (!el.hasAttribute('role')) el.setAttribute('role', 'switch');
          el.setAttribute('aria-checked', on ? 'true' : 'false');
          el.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        el.classList.toggle('is-on', on);
        el.classList.toggle('is-active', on);
      };
      switchSyncers[paramKey] = syncUI;
      syncUI(state.params[paramKey]);

      if (el.tagName === 'INPUT' && el.type === 'checkbox') {
        el.addEventListener('change', () => {
          state.params[paramKey] = Boolean(el.checked);
          syncUI(state.params[paramKey]);
          pushParamsToCinema();
        });
      } else {
        el.addEventListener('click', (ev) => {
          ev.preventDefault();
          state.params[paramKey] = !state.params[paramKey];
          syncUI(state.params[paramKey]);
          pushParamsToCinema();
        });
      }
    }

    bindSwitch(swShake, 'shake');
    bindSwitch(swSilk, 'silkC2');
    bindSwitch(swBeat, 'beatSnap');

    // ---- Bind Left Icon Rail (#atelier-rail: 转场 / 运镜 / 调节 / 曲线) ----
    if (railEl) {
      const railBtns = Array.from(railEl.querySelectorAll('button, [role="tab"]'));
      const dockPresetCount = $('dock-preset-count');
      const dockPanes = dockEl ? Array.from(dockEl.querySelectorAll('[data-dock-pane]')) : [];

      const resolveRailKey = (btn, idx) => {
        const raw = (btn.dataset.rail || btn.dataset.tab || btn.dataset.pane || btn.dataset.page || btn.getAttribute('aria-label') || btn.textContent || '').toLowerCase();
        if (raw.includes('cam') || raw.includes('运镜')) return 'camera';
        if (raw.includes('adj') || raw.includes('调节')) return 'adjust';
        if (raw.includes('curv') || raw.includes('曲线')) return 'curves';
        if (raw.includes('trans') || raw.includes('转场') || raw.includes('lib')) return 'transition';
        return ['transition', 'camera', 'adjust', 'curves'][idx % 4];
      };

      const activateRail = (targetBtn, idx, userClicked) => {
        const key = resolveRailKey(targetBtn, idx);
        state.rail = key;
        railBtns.forEach((b) => setTabActive(b, b === targetBtn));
        if (dockEl) {
          dockEl.dataset.rail = key;
          dockEl.dataset.activeTab = key;
        }
        // Keep unified dock blocks visible while marking the focused section
        dockPanes.forEach((pane) => {
          pane.hidden = false;
          const pk = (pane.dataset.dockPane || '').toLowerCase();
          const focused =
            (key === 'adjust' && pk === 'adjust') ||
            (key === 'curves' && pk === 'setup') ||
            ((key === 'transition' || key === 'camera') && pk === 'presets');
          pane.classList.toggle('is-focused', focused);
        });

        presetButtons.forEach((pBtn, effId) => {
          const pr = findWebGLPreset(effId);
          const matchCat = key === 'camera' ? pr.cat === 'camera' : (key === 'transition' ? pr.cat === 'transition' : true);
          pBtn.style.opacity = (!matchCat && (key === 'camera' || key === 'transition')) ? '0.52' : '1';
        });

        if (dockPresetCount) {
          dockPresetCount.textContent = key === 'camera'
            ? '2 款 3D 运镜聚焦'
            : (key === 'transition' ? '6 转场 + 2 运镜 GLSL' : '8 款实时 GLSL');
        }

        if (userClicked) {
          const curPr = findWebGLPreset(state.effectId);
          if (key === 'camera' && curPr.cat !== 'camera') {
            selectEffect('impact', null, true);
          } else if (key === 'transition' && curPr.cat !== 'transition') {
            selectEffect('bright', null, true);
          } else if (key === 'adjust' && ctrlIntensity) {
            try { ctrlIntensity.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
          } else if (key === 'curves' && swSilk) {
            try { swSilk.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
          }
        }
      };

      railBtns.forEach((btn, idx) => {
        btn.addEventListener('click', () => activateRail(btn, idx, true));
      });
      if (railBtns.length) {
        const initIdx = Math.max(0, railBtns.findIndex((b) => b.classList.contains('is-active') || b.getAttribute('aria-selected') === 'true'));
        activateRail(railBtns[initIdx], initIdx, false);
      }
    }

    // ---- Bind Recessed Scope Segment (#atelier-scope) ----
    if (scopeEl) {
      const scopeBtns = Array.from(scopeEl.querySelectorAll('button'));
      scopeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          scopeBtns.forEach((b) => setTabActive(b, b === btn));
          state.scope = btn.dataset.scope || btn.textContent.trim();
          updateReadouts();
        });
      });
    }

    // ---- Select Active WebGL2 Preset ----
    function selectEffect(effectId, paramOverrides = null, userAction = false) {
      const pr = findWebGLPreset(effectId);
      state.effectId = pr.id;

      presetButtons.forEach((btn, id) => setTabActive(btn, id === pr.id));

      state.params.intensity = pr.defaults.intensity;
      state.params.softness = pr.defaults.softness;
      state.params.edgeGlow = pr.defaults.edgeGlow;
      state.params.chroma = pr.defaults.chroma;

      if (paramOverrides && typeof paramOverrides === 'object') {
        for (const k of ['intensity', 'softness', 'edgeGlow', 'chroma']) {
          if (isNum(paramOverrides[k])) state.params[k] = clamp(paramOverrides[k], 0, 100);
        }
        for (const bk of ['shake', 'silkC2', 'beatSnap']) {
          if (typeof paramOverrides[bk] === 'boolean') {
            state.params[bk] = paramOverrides[bk];
            if (switchSyncers[bk]) switchSyncers[bk](state.params[bk]);
          }
        }
      }

      syncAllSlidersFromState();

      if (cinema && typeof cinema.setEffect === 'function') {
        cinema.setEffect(pr.id);
      }
      if (userAction && !state.playing && !prefersReducedMotion()) {
        setProgress(0.5, false);
      }
      pushParamsToCinema();
    }

    // ---- Transport Controls & Keyboard / Hold-for-RAW ----
    if (playBtn) {
      playBtn.addEventListener('click', () => setPlaying(!state.playing));
    }
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        const step = 1 / 11;
        setProgress(state.progress <= 0.02 ? 1 : state.progress - step, true);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const step = 1 / 11;
        setProgress(state.progress >= 0.98 ? 0 : state.progress + step, true);
      });
    }
    if (scrubber) {
      scrubber.addEventListener('pointerdown', () => { scrubber._isDragging = true; });
      window.addEventListener('pointerup', () => { scrubber._isDragging = false; });
      const onScrub = () => {
        const min = isNum(Number(scrubber.min)) ? Number(scrubber.min) : 0;
        const max = isNum(Number(scrubber.max)) && Number(scrubber.max) > min ? Number(scrubber.max) : 100;
        const t = (Number(scrubber.value) - min) / (max - min);
        setProgress(t, true);
      };
      scrubber.addEventListener('input', onScrub);
      scrubber.addEventListener('change', onScrub);
    }

    if (holdRawBtn) {
      holdRawBtn.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        ev.preventDefault();
        try { holdRawBtn.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        setRawHold(true);
      });
      const releaseBtnRaw = () => setRawHold(false);
      holdRawBtn.addEventListener('pointerup', releaseBtnRaw);
      holdRawBtn.addEventListener('pointerleave', releaseBtnRaw);
      holdRawBtn.addEventListener('pointercancel', releaseBtnRaw);
      holdRawBtn.addEventListener('lostpointercapture', releaseBtnRaw);
      holdRawBtn.addEventListener('blur', releaseBtnRaw);
    }

    const pictureSurface = cinemaCanvas || heroImgFallback;
    if (pictureSurface) {
      pictureSurface.addEventListener('dragstart', (ev) => ev.preventDefault());
      pictureSurface.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        try { pictureSurface.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        setRawHold(true);
      });
      const releaseSurfaceRaw = () => setRawHold(false);
      pictureSurface.addEventListener('pointerup', releaseSurfaceRaw);
      pictureSurface.addEventListener('pointerleave', releaseSurfaceRaw);
      pictureSurface.addEventListener('pointercancel', releaseSurfaceRaw);
      pictureSurface.addEventListener('lostpointercapture', releaseSurfaceRaw);
    }

    if (heroStage && !heroStage.hasAttribute('tabindex') && heroStage.id === 'hero-stage') {
      heroStage.setAttribute('tabindex', '0');
    }

    if (stageSection) {
      stageSection.addEventListener('keydown', (ev) => {
        if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
        const tag = ev.target && ev.target.tagName;
        const isSlider = tag === 'INPUT' && ev.target !== scrubber;
        if (isSlider) return;

        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          setProgress(clamp(state.progress - 1 / 11, 0, 1), true);
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          setProgress(clamp(state.progress + 1 / 11, 0, 1), true);
        } else if (ev.code === 'Space' || ev.key === ' ') {
          const isOtherActionBtn = tag === 'BUTTON' && ev.target !== holdRawBtn;
          if (!isOtherActionBtn && tag !== 'INPUT') {
            ev.preventDefault();
            if (!ev.repeat) setRawHold(true);
          }
        }
      });
      stageSection.addEventListener('keyup', (ev) => {
        if (ev.code === 'Space' || ev.key === ' ') {
          setRawHold(false);
        }
      });
    }
    window.addEventListener('blur', () => setRawHold(false));

    if ('IntersectionObserver' in window && stageSection) {
      const io = new window.IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          inViewport = entry.isIntersecting;
          if (cinema && typeof cinema.setPlaying === 'function') {
            cinema.setPlaying(state.playing && inViewport && !state.params.holdRaw);
          } else {
            syncFallbackLoop();
          }
        });
      }, { threshold: 0.05 });
      io.observe(stageSection);
    }

    motionListeners.add((reduced) => {
      if (reduced && state.playing) setPlaying(false);
    });

    // Boot initial preset & playback state
    selectEffect(state.effectId, null, false);
    setPlaying(state.playing);

    return {
      projectEffect(effect) {
        const recipe = mapEffectToWebGLRecipe(effect);
        selectEffect(recipe.shaderId, recipe.overrides, true);
        if (!prefersReducedMotion()) {
          setPlaying(true);
        } else {
          setProgress(0.5, false);
        }
        if (cinemaStatus && effect && effect.name) {
          cinemaStatus.textContent = `WebGL2 实时映射 · ${effect.name} (${effect.id}) → ${findWebGLPreset(recipe.shaderId).name} 着色器`;
        }
        if (stageSection && typeof stageSection.scrollIntoView === 'function') {
          stageSection.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        }
      }
    };
  }

  // ==========================================================================
  // MODULE 2: 网页原生 HTML + 动态 SVG 物理机制解剖 Bento (#physics)
  // ==========================================================================
  function initPhysicsBento() {
    const c2Svg = $('bento-c2-svg');
    const mrSvg = $('bento-mr-svg');
    const mrSlider = $('bento-mr-slider');
    const clockSvg = $('bento-clock-svg');
    const rustSvg = $('bento-rust-svg');

    // ---- Card 2: m×r & r² First-Step 1% Micro-Tuning Interactive SVG (#bento-mr-svg + #bento-mr-slider) ----
    if (mrSvg || mrSlider) {
      let mrLiveNodes = null;

      const getSvgBox = (svg, defW = 420, defH = 180) => {
        if (!svg) return { W: defW, H: defH };
        const vb = svg.getAttribute('viewBox');
        if (vb) {
          const p = vb.trim().split(/[\s,]+/).map(Number);
          if (p.length === 4 && p[2] > 20 && p[3] > 20) return { W: p[2], H: p[3] };
        }
        svg.setAttribute('viewBox', `0 0 ${defW} ${defH}`);
        return { W: defW, H: defH };
      };

      const ensureMrSvg = () => {
        if (!mrSvg) return null;
        if (mrLiveNodes) return mrLiveNodes;

        const { W, H } = getSvgBox(mrSvg, 420, 180);
        const hasAuthorArtwork = mrSvg.children.length > 0;

        // Check for explicit hook IDs from @web-stage (#bento-mr-cursor, #bento-mr-dove-dot, #bento-mr-legacy-dot)
        const cursorGroup = mrSvg.querySelector('#bento-mr-cursor');
        const doveDot = mrSvg.querySelector('#bento-mr-dove-dot');
        const legacyDot = mrSvg.querySelector('#bento-mr-legacy-dot');
        if (cursorGroup && doveDot) {
          mrLiveNodes = {
            W,
            H,
            padL: 44,
            padR: Math.max(20, W - 444),
            padT: 22,
            padB: Math.max(16, H - 136),
            cursorGroup,
            doveDot,
            legacyDot,
            bezierMode: true
          };
          return mrLiveNodes;
        }

        let padL = 36, padR = 22, padT = 22, padB = 26;

        if (!hasAuthorArtwork) {
          // Populate complete Titanium-Graphite m×r / r² vs Legacy 1% jump diagram
          mrSvg.appendChild(svgEl('rect', { width: W, height: H, rx: '8', fill: '#101012' }));
          const plotW = W - padL - padR;
          const plotH = H - padT - padB;
          const toX = (r) => padL + r * plotW;
          const toY = (y) => padT + (1 - clamp(y, 0, 1)) * plotH;

          // Grid & Axes
          const gGrid = svgEl('g');
          [0, 0.5, 1].forEach((yv) => {
            const yy = toY(yv).toFixed(1);
            gGrid.appendChild(svgEl('line', { x1: padL, y1: yy, x2: W - padR, y2: yy, stroke: '#353538', 'stroke-width': '1' }));
          });

          // Legacy jump curve (abrupt leap at 1%: r^0.28)
          let dLegacy = '';
          let dMr = '';
          let dR2 = '';
          const N = 80;
          for (let i = 0; i <= N; i++) {
            const r = i / N;
            const x = toX(r).toFixed(1);
            const yLeg = r === 0 ? 0 : Math.min(1, 0.34 + 0.66 * Math.pow(r, 0.45));
            const yMr = Math.pow(r, 1.35); // smooth m*r response
            const yR2 = r * r;              // r^2 geometric window scale
            dLegacy += `${i === 0 ? 'M' : 'L'} ${x} ${toY(yLeg).toFixed(1)} `;
            dMr += `${i === 0 ? 'M' : 'L'} ${x} ${toY(yMr).toFixed(1)} `;
            dR2 += `${i === 0 ? 'M' : 'L'} ${x} ${toY(yR2).toFixed(1)} `;
          }

          const pLeg = svgEl('path', { d: dLegacy.trim(), fill: 'none', stroke: '#e05a52', 'stroke-width': '1.5', 'stroke-dasharray': '4 3', opacity: '0.78' });
          const pR2 = svgEl('path', { d: dR2.trim(), fill: 'none', stroke: PALETTE.soft, 'stroke-width': '1.7' });
          const pMr = svgEl('path', { d: dMr.trim(), fill: 'none', stroke: PALETTE.key, 'stroke-width': '2.3' });

          const legTxt = svgEl('text', { x: padL + 4, y: 14, fill: PALETTE.soft, 'font-size': '10', 'font-family': '"SF Mono", Consolas, monospace' });
          legTxt.textContent = '━ m×r 变速  ━ r² 开窗  ┅ 旧版首档突跳 (ΔE 48.56→1.01)';

          mrSvg.append(gGrid, pLeg, pR2, pMr, legTxt);
        }

        // Append non-destructive live interactive cursor overlay group
        const cursorG = svgEl('g', { class: 'dove-mr-live-cursor' });
        const line = svgEl('line', { x1: padL, y1: padT, x2: padL, y2: H - padB, stroke: PALETTE.gold1, 'stroke-width': '1.4', 'stroke-dasharray': '2 2' });
        const dotLegacy = svgEl('circle', { cx: padL, cy: H - padB, r: '3.4', fill: '#e05a52' });
        const dotR2 = svgEl('circle', { cx: padL, cy: H - padB, r: '3.6', fill: PALETTE.soft });
        const dotMr = svgEl('circle', { cx: padL, cy: H - padB, r: '4.4', fill: PALETTE.key, stroke: '#101012', 'stroke-width': '1.4' });
        const label = svgEl('text', { x: padL + 6, y: padT + 12, fill: PALETTE.gold1, 'font-size': '10', 'font-family': '"SF Mono", Consolas, monospace' });
        cursorG.append(line, dotLegacy, dotR2, dotMr, label);
        mrSvg.appendChild(cursorG);

        mrLiveNodes = {
          W,
          H,
          padL,
          padR,
          padT,
          padB,
          hookLine: line,
          hookDotMr: dotMr,
          hookDotR2: dotR2,
          hookDotLegacy: dotLegacy,
          hookLabel: label
        };
        return mrLiveNodes;
      };

      const updateMrInteractive = () => {
        const min = mrSlider && isNum(Number(mrSlider.min)) ? Number(mrSlider.min) : 0;
        const max = mrSlider && isNum(Number(mrSlider.max)) && Number(mrSlider.max) > min ? Number(mrSlider.max) : 100;
        const rawVal = mrSlider && isNum(Number(mrSlider.value)) ? Number(mrSlider.value) : 1;
        const pct = clamp(rawVal, min, max);
        const normU = (pct - min) / (max - min); // 0..1 across slider span
        const r = clamp(pct / 100, 0, 1);         // true intensity ratio 0..1

        if (mrSlider) {
          const fillStr = `${(normU * 100).toFixed(2)}%`;
          mrSlider.style.setProperty('--fill', fillStr);
          mrSlider.style.setProperty('--progress', fillStr);
          mrSlider.style.setProperty('--pos', fillStr);
        }

        const mrVal = r * r;
        const pipDeltaE = r === 0 ? 0 : (0.45 * (r / 0.01) / (1 + 0.85 * (r / 0.01)) * (1 + 18 * r));
        const tsDeltaE = r === 0 ? 0 : (1.01 * (r / 0.01) / (1 + 0.72 * (r / 0.01)) * (1 + 22 * r));

        // Update any DOM readout bound to #bento-mr-slider
        const mrReadout =
          $('bento-mr-readout') ||
          $('bento-mr-val') ||
          document.querySelector('[data-for="bento-mr-slider"], output[for="bento-mr-slider"], [data-mr-readout]');
        if (mrReadout) {
          if (Math.round(pct) === 0) {
            mrReadout.textContent = '0% · m×r = 0.00% (MAE=0)';
          } else if (Math.round(pct) === 1) {
            mrReadout.textContent = '1% · m×r = 0.01% (ΔE 0.45)';
          } else {
            mrReadout.textContent = `${Math.round(pct)}% · m×r = ${(mrVal * 100).toFixed(2)}%`;
          }
        }

        const nodes = ensureMrSvg();
        if (!nodes) return;

        if (nodes.bezierMode) {
          const cx = 44 + 400 * normU;
          const yDove = 136 - 114 * normU * normU;
          const s = clamp((-76 + Math.sqrt(5776 + 518400 * normU)) / 648, 0, 1);
          const oms = 1 - s;
          const yLeg = oms * oms * 136 + 2 * oms * s * 46 + s * s * 22;

          nodes.cursorGroup.setAttribute('transform', `translate(${cx.toFixed(2)}, 0)`);
          nodes.doveDot.setAttribute('cx', '0');
          nodes.doveDot.setAttribute('cy', yDove.toFixed(2));
          if (nodes.legacyDot) {
            nodes.legacyDot.setAttribute('cx', '0');
            nodes.legacyDot.setAttribute('cy', yLeg.toFixed(2));
          }
          return;
        }
        const plotW = Math.max(40, nodes.W - nodes.padL - nodes.padR);
        const plotH = Math.max(30, nodes.H - nodes.padT - nodes.padB);
        const cx = nodes.padL + normU * plotW;
        const yMr = nodes.padT + (1 - Math.pow(normU, 1.35)) * plotH;
        const yR2 = nodes.padT + (1 - normU * normU) * plotH;
        const yLeg = nodes.padT + (1 - (normU === 0 ? 0 : Math.min(1, 0.34 + 0.66 * Math.pow(normU, 0.45)))) * plotH;

        if (nodes.hookLine) {
          nodes.hookLine.setAttribute('x1', cx.toFixed(1));
          nodes.hookLine.setAttribute('x2', cx.toFixed(1));
        }
        if (nodes.hookDotMr) {
          nodes.hookDotMr.setAttribute('cx', cx.toFixed(1));
          nodes.hookDotMr.setAttribute('cy', yMr.toFixed(1));
        }
        if (nodes.hookDotR2) {
          nodes.hookDotR2.setAttribute('cx', cx.toFixed(1));
          nodes.hookDotR2.setAttribute('cy', yR2.toFixed(1));
        }
        if (nodes.hookDotLegacy) {
          nodes.hookDotLegacy.setAttribute('cx', cx.toFixed(1));
          nodes.hookDotLegacy.setAttribute('cy', yLeg.toFixed(1));
        }
        if (nodes.hookLabel) {
          const anchorEnd = normU > 0.62;
          nodes.hookLabel.setAttribute('x', (cx + (anchorEnd ? -7 : 7)).toFixed(1));
          nodes.hookLabel.setAttribute('text-anchor', anchorEnd ? 'end' : 'start');
          nodes.hookLabel.textContent = Math.round(pct) === 1
            ? '1% 首档 ΔE 1.01 (旧 48.56)'
            : `${Math.round(pct)}% · r²=${(r * r).toFixed(4)} (ΔE ${tsDeltaE.toFixed(2)})`;
        }
      };

      if (mrSlider) {
        mrSlider.addEventListener('input', updateMrInteractive);
        mrSlider.addEventListener('change', updateMrInteractive);
      }
      if (mrSvg) {
        mrSvg.style.cursor = 'ew-resize';
        mrSvg.addEventListener('pointerdown', (ev) => {
          if (!mrSlider) return;
          const rect = mrSvg.getBoundingClientRect();
          if (rect.width <= 4) return;
          const u = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
          const min = isNum(Number(mrSlider.min)) ? Number(mrSlider.min) : 0;
          const max = isNum(Number(mrSlider.max)) && Number(mrSlider.max) > min ? Number(mrSlider.max) : 100;
          mrSlider.value = String(Math.round(min + u * (max - min)));
          updateMrInteractive();
        });
      }
      updateMrInteractive();
    }

    // ---- Populate fallback dynamic SVGs if any of #bento-c2-svg / #bento-clock-svg / #bento-rust-svg are empty shells ----
    if (c2Svg && c2Svg.children.length === 0) {
      c2Svg.setAttribute('viewBox', '0 0 420 170');
      const dC2 = [];
      for (let i = 0; i <= 60; i++) {
        const u = i / 60;
        const { p } = evalHermiteSpline(SILK_SPLINE, u);
        dC2.push(`${i === 0 ? 'M' : 'L'} ${(30 + u * 360).toFixed(1)} ${(142 - p * 110).toFixed(1)}`);
      }
      c2Svg.append(
        svgEl('path', { d: 'M 30 142 L 180 88 L 240 88 L 390 32', fill: 'none', stroke: '#e05a52', 'stroke-width': '1.5', 'stroke-dasharray': '4 3', opacity: '0.75' }),
        svgEl('path', { d: dC2.join(' '), fill: 'none', stroke: PALETTE.key, 'stroke-width': '2.4' })
      );
    }

    if (clockSvg && clockSvg.children.length === 0) {
      clockSvg.setAttribute('viewBox', '0 0 420 170');
      clockSvg.append(
        svgEl('line', { x1: '32', y1: '136', x2: '388', y2: '36', stroke: PALETTE.key, 'stroke-width': '2.2' }),
        svgEl('line', { x1: '32', y1: '116', x2: '388', y2: '16', stroke: '#e05a52', 'stroke-width': '1.4', 'stroke-dasharray': '4 3', opacity: '0.65' })
      );
    }

    if (rustSvg && rustSvg.children.length === 0) {
      rustSvg.setAttribute('viewBox', '0 0 420 170');
      rustSvg.append(
        svgEl('rect', { x: '24', y: '48', width: '110', height: '74', rx: '8', fill: '#1d1d20', stroke: '#353538' }),
        svgEl('rect', { x: '158', y: '48', width: '104', height: '74', rx: '8', fill: '#1d1d20', stroke: PALETTE.key }),
        svgEl('rect', { x: '286', y: '48', width: '110', height: '74', rx: '8', fill: '#1d1d20', stroke: '#353538' })
      );
    }

    // Subtle interactive pointer hover highlight on all 4 Bento SVGs
    [c2Svg, clockSvg, rustSvg].forEach((svg) => {
      if (!svg) return;
      const playhead = svg.querySelector('[data-bento-scrub], .bento-playhead');
      if (!playhead) return;
      svg.addEventListener('pointermove', (ev) => {
        const r = svg.getBoundingClientRect();
        if (r.width <= 4) return;
        const vb = svg.getAttribute('viewBox');
        const vw = vb ? (Number(vb.trim().split(/[\s,]+/)[2]) || 420) : 420;
        const x = clamp(((ev.clientX - r.left) / r.width) * vw, 24, vw - 24);
        playhead.setAttribute('transform', `translate(${x.toFixed(1)}, 0)`);
      });
    });
  }

  // ==========================================================================
  // MODULE 3: 同帧原片 vs 德芙 A/B 擦除对比器 (#ab-comparator) & AE 2027 实拍画廊
  // ==========================================================================
  function initABComparator(data) {
    const compEl = $('ab-comparator');
    const tabsEl = $('ab-intensity-tabs');
    const noteEl = $('ab-note');
    const beforeImg = $('ab-before-img');
    const afterClip = $('ab-after-clip');
    const afterImg = $('ab-after-img');
    const handleEl = $('ab-handle');
    const sliderEl = $('ab-slider');

    if (!compEl && !afterClip && !sliderEl) return;

    const abData = data.abData;
    const levels = abData.levels;

    if (beforeImg && abData.rawSrc) {
      preloadImage(abData.rawSrc);
      if (!beforeImg.getAttribute('src')) beforeImg.setAttribute('src', abData.rawSrc);
    }
    levels.forEach((lv) => preloadImage(lv.afterSrc));

    let levelIdx = levels.findIndex((lv) => lv.id === 'peak' || lv.pct === 100);
    if (levelIdx < 0) levelIdx = levels.length - 1;

    const btnBaseClass = captureButtonClass(tabsEl, 'intensity-tab');
    const tabButtons = [];

    if (tabsEl && levels.length) {
      tabsEl.innerHTML = '';
      levels.forEach((lv, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = btnBaseClass;
        btn.dataset.levelId = lv.id;
        btn.textContent = lv.label;
        btn.addEventListener('click', () => selectLevel(idx));
        tabsEl.appendChild(btn);
        tabButtons.push(btn);
      });
    }

    function selectLevel(idx) {
      levelIdx = clamp(idx, 0, levels.length - 1);
      const lv = levels[levelIdx];
      tabButtons.forEach((btn, i) => setTabActive(btn, i === levelIdx));
      if (afterImg && lv.afterSrc) {
        afterImg.setAttribute('src', lv.afterSrc);
        afterImg.setAttribute('alt', `Dove 德芙同帧实拍 · ${lv.label}`);
      }
      if (noteEl) {
        noteEl.textContent = lv.note;
      }
    }

    let clipMode = 'clip-path';
    function detectClipMode() {
      if (!afterClip || !beforeImg) return;
      const frameW = beforeImg.getBoundingClientRect().width;
      const clipW = afterClip.getBoundingClientRect().width;
      clipMode = (frameW > 20 && clipW > 0 && clipW < frameW * 0.92) ? 'width-var' : 'clip-path';
    }

    let splitPct = sliderEl && isNum(Number(sliderEl.value)) ? clamp(Number(sliderEl.value), 0, 100) : 52;
    let rafPending = false;

    function applySplitImmediate(pct) {
      const p = clamp(pct, 0, 100);
      const posStr = `${p.toFixed(3)}%`;
      const rightInset = `${(100 - p).toFixed(3)}%`;

      if (compEl) {
        compEl.style.setProperty('--pos', posStr);
        compEl.style.setProperty('--ab-pos', posStr);
      }
      if (afterClip) {
        afterClip.style.setProperty('--pos', posStr);
        if (clipMode === 'clip-path') {
          const cp = `inset(0 ${rightInset} 0 0)`;
          afterClip.style.clipPath = cp;
          afterClip.style.webkitClipPath = cp;
        }
      }
      if (handleEl) {
        handleEl.style.setProperty('--pos', posStr);
        handleEl.style.left = posStr;
      }
      if (sliderEl && Math.abs(Number(sliderEl.value) - p) > 0.05) {
        sliderEl.value = String(Math.round(p * 10) / 10);
      }
    }

    function scheduleSplit(pct) {
      splitPct = clamp(pct, 0, 100);
      if (rafPending) return;
      rafPending = true;
      window.requestAnimationFrame(() => {
        rafPending = false;
        applySplitImmediate(splitPct);
      });
    }

    if (sliderEl) {
      sliderEl.step = '0.1';
      const onSlider = () => scheduleSplit(Number(sliderEl.value));
      sliderEl.addEventListener('input', onSlider);
      sliderEl.addEventListener('change', onSlider);
    }

    const viewportTarget = compEl || (beforeImg && beforeImg.parentElement);
    if (viewportTarget) {
      let dragging = false;
      const updateFromPointer = (ev) => {
        const refEl = beforeImg || viewportTarget;
        const rect = refEl.getBoundingClientRect();
        if (rect.width <= 1) return;
        scheduleSplit(((ev.clientX - rect.left) / rect.width) * 100);
      };

      viewportTarget.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        if (ev.target && ev.target.closest('#ab-intensity-tabs, button, a')) return;
        dragging = true;
        try { viewportTarget.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        updateFromPointer(ev);
      });
      viewportTarget.addEventListener('pointermove', (ev) => {
        if (dragging) updateFromPointer(ev);
      });
      const stopDrag = () => { dragging = false; };
      viewportTarget.addEventListener('pointerup', stopDrag);
      viewportTarget.addEventListener('pointercancel', stopDrag);
      viewportTarget.addEventListener('lostpointercapture', stopDrag);
    }

    if (levels.length) selectLevel(levelIdx);
    if (compEl) compEl.style.setProperty('--pos', `${splitPct}%`);
    detectClipMode();
    applySplitImmediate(splitPct);
  }

  function initUIShowcaseAndLightbox(data) {
    const tabsEl = $('ui-tabs');
    const showcaseImg = $('ui-showcase-img');
    const captionEl = $('ui-showcase-caption');
    const zoomBtn = $('ui-zoom-btn');

    const dialog = $('lightbox-dialog');
    const lbImg = $('lightbox-img');
    const lbCaption = $('lightbox-caption');
    const lbPrev = $('lightbox-prev');
    const lbNext = $('lightbox-next');
    const lbClose = $('lightbox-close');

    const screens = data.uiScreens;
    if (!screens.length) return;

    let currentIdx = 0;
    let fadeToken = 0;
    let lastTriggerEl = null;

    const btnBaseClass = captureButtonClass(tabsEl, 'ui-tab');
    const tabButtons = [];

    if (tabsEl) {
      tabsEl.innerHTML = '';
      screens.forEach((sc, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = btnBaseClass;
        btn.dataset.screenId = sc.id;
        btn.textContent = sc.label;
        btn.addEventListener('click', () => selectScreen(idx, true));
        tabsEl.appendChild(btn);
        tabButtons.push(btn);
      });
    }

    function updateLightboxView() {
      const sc = screens[currentIdx];
      if (!sc) return;
      if (lbImg) {
        lbImg.setAttribute('src', sc.src);
        lbImg.setAttribute('alt', `${sc.label} — ${sc.caption}`);
      }
      if (lbCaption) {
        lbCaption.textContent = `${currentIdx + 1} / ${screens.length} · ${sc.label} — ${sc.caption}`;
      }
    }

    function selectScreen(idx, animate = true) {
      currentIdx = ((idx % screens.length) + screens.length) % screens.length;
      const sc = screens[currentIdx];
      tabButtons.forEach((btn, i) => setTabActive(btn, i === currentIdx));

      preloadImage(sc.src);
      preloadImage(screens[(currentIdx + 1) % screens.length].src);

      if (captionEl) {
        captionEl.textContent = sc.caption;
      }

      if (showcaseImg) {
        const token = ++fadeToken;
        const swap = () => {
          if (token !== fadeToken) return;
          showcaseImg.setAttribute('src', sc.src);
          showcaseImg.setAttribute('alt', `DoveRust Atelier 实机证据 · ${sc.label}`);
          if (animate && !prefersReducedMotion()) {
            showcaseImg.style.transition = 'opacity 180ms ease';
            showcaseImg.style.opacity = '0.28';
            window.requestAnimationFrame(() => {
              window.requestAnimationFrame(() => {
                if (token === fadeToken) showcaseImg.style.opacity = '1';
              });
            });
          } else {
            showcaseImg.style.transition = 'none';
            showcaseImg.style.opacity = '1';
          }
        };
        if (animate && !prefersReducedMotion()) {
          preloadImage(sc.src).then(swap);
        } else {
          swap();
        }
      }

      if (dialog && dialog.open) {
        updateLightboxView();
      }
    }

    function openLightbox(triggerEl, overrideSrc = null, overrideCaption = null) {
      if (!dialog) return;
      lastTriggerEl = triggerEl || document.activeElement;
      if (overrideSrc && lbImg) {
        lbImg.setAttribute('src', overrideSrc);
        if (lbCaption) lbCaption.textContent = overrideCaption || '';
      } else {
        updateLightboxView();
      }
      safeDialogOpen(dialog);
    }

    function closeLightbox() {
      if (!dialog) return;
      safeDialogClose(dialog);
      if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
        try { lastTriggerEl.focus(); } catch (_) { /* ignore */ }
      }
    }

    if (zoomBtn) {
      zoomBtn.addEventListener('click', () => openLightbox(zoomBtn));
    }
    if (showcaseImg) {
      showcaseImg.style.cursor = 'zoom-in';
      showcaseImg.addEventListener('click', () => openLightbox(showcaseImg));
    }

    // Also allow clicking any full-width AE 2027 workspace hero proof image in #compare to zoom
    document.querySelectorAll('[data-lightbox-src]').forEach((imgEl) => {
      imgEl.style.cursor = 'zoom-in';
      imgEl.addEventListener('click', () => {
        openLightbox(
          imgEl,
          imgEl.getAttribute('data-lightbox-src') || imgEl.getAttribute('src'),
          imgEl.getAttribute('alt') || 'Adobe After Effects 2027 实机工作区'
        );
      });
    });

    if (lbPrev) {
      lbPrev.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectScreen(currentIdx - 1, false);
      });
    }
    if (lbNext) {
      lbNext.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectScreen(currentIdx + 1, false);
      });
    }
    if (lbClose) {
      lbClose.addEventListener('click', () => closeLightbox());
    }

    if (dialog) {
      dialog.addEventListener('click', (ev) => {
        if (ev.target === dialog) closeLightbox();
      });
      dialog.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          selectScreen(currentIdx - 1, false);
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          selectScreen(currentIdx + 1, false);
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          closeLightbox();
        }
      });
    }

    selectScreen(0, false);
  }

  // ==========================================================================
  // MODULE 4: 121 款实机效果全量互动矩阵 (#effects-grid + #detail-project-btn)
  // ==========================================================================
  function initEffectsMatrix(data) {
    const filterTabsEl = $('effects-filter-tabs');
    const searchInput = $('effects-search');
    const countEl = $('effects-count');
    const gridEl = $('effects-grid');

    const detailDialog = $('effect-detail-dialog');
    const detailTitle = $('detail-title');
    const detailMeta = $('detail-meta');
    const detailDesc = $('detail-desc');
    const detailParams = $('detail-params');
    const detailFilmstrip = $('detail-filmstrip');
    const detailProjectBtn = $('detail-project-btn');
    const detailClose = $('detail-close');

    if (!gridEl) return;
    const effects = data.effects;
    const totalCount = effects.length || (data.meta && data.meta.totalEffects) || 121;
    const featuredCount = effects.filter((e) => e.featured).length || 24;

    const FILTERS = [
      { id: 'featured', label: `精选 ${featuredCount} 款` },
      { id: 'all', label: `全部 ${totalCount} 款` },
      { id: 'blend', label: '内容衔接' },
      { id: 'light', label: '电影光效与叠加' },
      { id: 'texture', label: '流体光学与变形' },
      { id: 'roto', label: 'AI 主体 Roto' },
      { id: 'glitch', label: '故障与时间切片' },
      { id: 'camera', label: '3D 摄像机运镜' }
    ];

    let activeFilter = 'featured';
    let searchQuery = '';
    let lastCardTrigger = null;
    let currentDetailEffect = null;
    let activeHoverState = null;

    function stopActiveHover() {
      if (!activeHoverState) return;
      const st = activeHoverState;
      activeHoverState = null;
      st.cancelled = true;
      if (st.timer) window.clearInterval(st.timer);
      st.card.classList.remove('is-playing');
      st.atlas.style.backgroundImage = '';
      st.atlas.style.backgroundPosition = '';
      st.atlas.style.backgroundSize = '';
      st.atlas.hidden = true;
      st.progress.style.transform = 'scaleX(0)';
      st.pill.textContent = `${st.effect.frames}F`;
    }

    function computeSpritePos(frame, columns, totalFrames) {
      const cols = Math.max(1, columns || 6);
      const rows = Math.max(1, Math.ceil(totalFrames / cols));
      const col = frame % cols;
      const row = Math.floor(frame / cols);
      const posX = cols > 1 ? (col / (cols - 1)) * 100 : 0;
      const posY = rows > 1 ? (row / (rows - 1)) * 100 : 0;
      return {
        size: `${cols * 100}% ${rows * 100}%`,
        pos: `${posX.toFixed(4)}% ${posY.toFixed(4)}%`
      };
    }

    function startCardHover(card, atlas, progress, pill, effect) {
      if (prefersReducedMotion()) return;
      if (activeHoverState && activeHoverState.card === card) return;
      stopActiveHover();

      const st = { card, atlas, progress, pill, effect, frame: 0, timer: 0, cancelled: false };
      activeHoverState = st;

      preloadImage(effect.atlasUrl).then((img) => {
        if (st.cancelled || activeHoverState !== st || !img) return;
        const total = Math.max(1, effect.frames || 12);
        const cols = Math.max(1, effect.columns || 6);
        const safeUrl = effect.atlasUrl.replace(/"/g, '\\"');
        atlas.style.backgroundImage = `url("${safeUrl}")`;
        atlas.hidden = false;

        const paintFrame = (f) => {
          const sp = computeSpritePos(f, cols, total);
          atlas.style.backgroundSize = sp.size;
          atlas.style.backgroundPosition = sp.pos;
          progress.style.transform = `scaleX(${((f + 1) / total).toFixed(4)})`;
          pill.textContent = `F${pad2(f + 1)}/${pad2(total)}`;
        };

        card.classList.add('is-playing');
        paintFrame(0);

        st.timer = window.setInterval(() => {
          if (st.cancelled || activeHoverState !== st) return;
          st.frame = (st.frame + 1) % total;
          paintFrame(st.frame);
        }, 55);
      });
    }

    function openEffectDetail(effect, triggerEl) {
      if (!detailDialog || !effect) return;
      stopActiveHover();
      currentDetailEffect = effect;
      lastCardTrigger = triggerEl || document.activeElement;

      if (detailTitle) detailTitle.textContent = effect.name;
      if (detailMeta) {
        detailMeta.textContent = `ID: ${effect.id} · ${effect.groupLabel} · ${effect.frames} 帧实拍 @ ${effect.fps}fps · AE 2027`;
      }
      if (detailDesc) detailDesc.textContent = effect.desc;

      if (detailProjectBtn) {
        const mapped = findWebGLPreset(mapEffectToWebGLRecipe(effect).shaderId);
        detailProjectBtn.dataset.targetShader = mapped.id;
        if (!detailProjectBtn.textContent.trim()) {
          detailProjectBtn.textContent = `送入顶部 WebGL 放映机体验（${mapped.name}着色器）↗`;
        }
      }

      if (detailParams) {
        detailParams.innerHTML = '';
        const params = effect.keyParams && effect.keyParams.length
          ? effect.keyParams
          : [`group: ${effect.group}`, `frames: ${effect.frames}`, 'C² 曲线联动', '32-bit float HDR'];
        params.forEach((pText) => {
          const chip = document.createElement('span');
          chip.className = 'param-chip';
          chip.textContent = pText;
          detailParams.appendChild(chip);
        });
      }

      if (detailFilmstrip) {
        detailFilmstrip.innerHTML = '';
        const total = Math.max(1, effect.frames || 12);
        const cols = Math.max(1, effect.columns || 6);
        const safeUrl = effect.atlasUrl.replace(/"/g, '\\"');
        preloadImage(effect.atlasUrl);

        const frag = document.createDocumentFragment();
        for (let f = 0; f < total; f++) {
          const cell = document.createElement('div');
          const isPeak = f === effect.posterIndex;
          cell.className = `filmstrip-cell${isPeak ? ' is-peak' : ''}`;
          const sp = computeSpritePos(f, cols, total);
          cell.style.backgroundImage = `url("${safeUrl}")`;
          cell.style.backgroundSize = sp.size;
          cell.style.backgroundPosition = sp.pos;
          cell.setAttribute('role', 'img');
          cell.setAttribute('aria-label', `${effect.name} 第 ${f + 1} 帧${isPeak ? '（封面峰值帧）' : ''}`);

          const lbl = document.createElement('span');
          lbl.className = 'filmstrip-label';
          lbl.textContent = isPeak ? `F${pad2(f + 1)} · 峰值` : `F${pad2(f + 1)}`;
          cell.appendChild(lbl);
          frag.appendChild(cell);
        }
        detailFilmstrip.appendChild(frag);
      }

      safeDialogOpen(detailDialog);
    }

    function closeEffectDetail(restoreFocus = true) {
      if (!detailDialog) return;
      safeDialogClose(detailDialog);
      if (restoreFocus && lastCardTrigger && typeof lastCardTrigger.focus === 'function') {
        try { lastCardTrigger.focus(); } catch (_) { /* ignore */ }
      }
    }

    if (detailProjectBtn) {
      detailProjectBtn.addEventListener('click', () => {
        const eff = currentDetailEffect;
        closeEffectDetail(false);
        if (stageController && eff) {
          stageController.projectEffect(eff);
        } else {
          const stageEl = $('stage');
          if (stageEl && typeof stageEl.scrollIntoView === 'function') {
            stageEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
          }
        }
      });
    }

    if (detailClose) {
      detailClose.addEventListener('click', () => closeEffectDetail(true));
    }
    if (detailDialog) {
      detailDialog.addEventListener('click', (ev) => {
        if (ev.target === detailDialog) closeEffectDetail(true);
      });
      detailDialog.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          closeEffectDetail(true);
        }
      });
    }

    const btnBaseClass = captureButtonClass(filterTabsEl, 'filter-tab');
    const filterButtons = new Map();

    if (filterTabsEl) {
      filterTabsEl.innerHTML = '';
      FILTERS.forEach((f) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = btnBaseClass;
        btn.dataset.filter = f.id;
        btn.textContent = f.label;
        btn.addEventListener('click', () => {
          activeFilter = f.id;
          updateFilterTabUI();
          renderGrid();
        });
        filterTabsEl.appendChild(btn);
        filterButtons.set(f.id, btn);
      });
    }

    function updateFilterTabUI() {
      filterButtons.forEach((btn, id) => setTabActive(btn, id === activeFilter));
    }

    function matchesQuery(effect, tokens) {
      if (!tokens.length) return true;
      const hay = `${effect.name} ${effect.id} ${effect.group} ${effect.groupLabel} ${effect.desc} ${(effect.keyParams || []).join(' ')}`.toLowerCase();
      return tokens.every((tk) => hay.includes(tk));
    }

    function createCardElement(effect) {
      const card = document.createElement('article');
      card.className = 'effect-card';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `${effect.name} (${effect.id}) · ${effect.groupLabel} · 点击查看全部 12 帧接触表`);
      card.dataset.effectId = effect.id;
      card.dataset.group = effect.group;

      const media = document.createElement('div');
      media.className = 'card-media';

      const img = document.createElement('img');
      img.className = 'card-poster';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = effect.posterUrl;
      img.alt = `${effect.name} (${effect.id}) AE 2027 实拍帧`;

      const atlas = document.createElement('div');
      atlas.className = 'card-atlas';
      atlas.hidden = true;

      const pill = document.createElement('span');
      pill.className = 'card-frame-pill';
      pill.textContent = `${effect.frames}F`;

      const progress = document.createElement('div');
      progress.className = 'card-progress';

      media.append(img, atlas, pill, progress);

      const body = document.createElement('div');
      body.className = 'card-body';

      const head = document.createElement('div');
      head.className = 'card-title-row';

      const title = document.createElement('h3');
      title.className = 'card-title';
      title.textContent = effect.name;

      const tag = document.createElement('span');
      tag.className = 'card-group';
      tag.textContent = effect.groupLabel;

      head.append(title, tag);

      const metaRow = document.createElement('div');
      metaRow.className = 'card-meta';

      const idCode = document.createElement('code');
      idCode.className = 'card-id';
      idCode.textContent = effect.id;

      const specSpan = document.createElement('span');
      specSpan.textContent = `${effect.frames} 帧 · ${effect.fps}fps`;

      metaRow.append(idCode, specSpan);

      const desc = document.createElement('p');
      desc.className = 'card-desc';
      desc.textContent = effect.desc;

      body.append(head, metaRow, desc);
      card.append(media, body);

      card.addEventListener('mouseenter', () => startCardHover(card, atlas, progress, pill, effect));
      card.addEventListener('mouseleave', () => {
        if (activeHoverState && activeHoverState.card === card) stopActiveHover();
      });
      card.addEventListener('focusin', () => startCardHover(card, atlas, progress, pill, effect));
      card.addEventListener('focusout', () => {
        if (activeHoverState && activeHoverState.card === card) stopActiveHover();
      });

      card.addEventListener('click', () => openEffectDetail(effect, card));
      card.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          openEffectDetail(effect, card);
        }
      });

      return card;
    }

    function renderGrid() {
      stopActiveHover();
      const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const effectiveFilter = (activeFilter === 'featured' && tokens.length > 0) ? 'all' : activeFilter;

      const filtered = effects.filter((ef) => {
        if (effectiveFilter === 'featured' && !ef.featured) return false;
        if (effectiveFilter !== 'all' && effectiveFilter !== 'featured' && ef.group !== effectiveFilter) {
          return false;
        }
        return matchesQuery(ef, tokens);
      });

      if (countEl) {
        const scopeNote = (activeFilter === 'featured' && tokens.length > 0)
          ? '全库检索 · 全部来自 AE 2027 实拍'
          : '全部来自 AE 2027 实拍';
        countEl.textContent = `显示 ${filtered.length} / ${totalCount} 款 · ${scopeNote}`;
      }

      gridEl.innerHTML = '';
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.className = 'effects-empty';
        empty.textContent = tokens.length
          ? `未在当前筛选下找到匹配“${searchQuery.trim()}”的效果。`
          : '正在加载 AE 2027 实机效果数据…';
        if (activeFilter !== 'all' && tokens.length) {
          const resetBtn = document.createElement('button');
          resetBtn.type = 'button';
          resetBtn.className = btnBaseClass;
          resetBtn.style.marginLeft = '10px';
          resetBtn.textContent = `在全部 ${totalCount} 款中搜索`;
          resetBtn.addEventListener('click', () => {
            activeFilter = 'all';
            updateFilterTabUI();
            renderGrid();
          });
          empty.appendChild(resetBtn);
        }
        gridEl.appendChild(empty);
        return;
      }

      const frag = document.createDocumentFragment();
      filtered.forEach((ef) => frag.appendChild(createCardElement(ef)));
      gridEl.appendChild(frag);
    }

    if (searchInput) {
      const onSearch = () => {
        searchQuery = searchInput.value || '';
        renderGrid();
      };
      searchInput.addEventListener('input', onSearch);
      searchInput.addEventListener('search', onSearch);
    }

    updateFilterTabUI();
    renderGrid();
  }

  // ==========================================================================
  // MODULE 5: 三大真实数学微缩交互实验室 (#labs · Pure Titanium-Graphite Palette)
  // ==========================================================================

  // Idempotent Content-Box Retina HiDPI Canvas Sizer (0.00px drift under border-box)
  function getCanvasMetrics(canvas, fallbackW = 320, fallbackH = 180) {
    if (!canvas._doveBaseDim) {
      const attrW = Number(canvas.getAttribute('width')) || fallbackW;
      const attrH = Number(canvas.getAttribute('height')) || fallbackH;
      canvas._doveBaseDim = { w: Math.max(1, attrW), h: Math.max(1, attrH) };
    }
    const { w: baseW, h: baseH } = canvas._doveBaseDim;
    const rect = canvas.getBoundingClientRect();
    let padL = 0, padR = 0, padT = 0, padB = 0;
    let bdrL = 0, bdrR = 0, bdrT = 0, bdrB = 0;
    if (typeof window.getComputedStyle === 'function') {
      const cs = window.getComputedStyle(canvas);
      if (cs) {
        padL = parseFloat(cs.paddingLeft) || 0;
        padR = parseFloat(cs.paddingRight) || 0;
        padT = parseFloat(cs.paddingTop) || 0;
        padB = parseFloat(cs.paddingBottom) || 0;
        bdrL = parseFloat(cs.borderLeftWidth) || 0;
        bdrR = parseFloat(cs.borderRightWidth) || 0;
        bdrT = parseFloat(cs.borderTopWidth) || 0;
        bdrB = parseFloat(cs.borderBottomWidth) || 0;
      }
    }
    const contentW = rect.width - padL - padR - bdrL - bdrR;
    const contentH = rect.height - padT - padB - bdrT - bdrB;
    const W = contentW > 4 ? contentW : baseW;
    const H = contentW > 4 ? (contentW * baseH) / baseW : (contentH > 4 ? contentH : baseH);
    return {
      W,
      H,
      left: rect.left + bdrL + padL,
      top: rect.top + bdrT + padT
    };
  }

  function syncCanvasDPR(canvas, fallbackW, fallbackH) {
    const { W, H } = getCanvasMetrics(canvas, fallbackW, fallbackH);
    const dpr = clamp(window.devicePixelRatio || 1, 1, 3);
    const targetW = Math.max(1, Math.round(W * dpr));
    const targetH = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    return { W: targetW / dpr, H: targetH / dpr, dpr };
  }

  function canvasPointerPos(canvas, ev, fallbackW, fallbackH) {
    const m = getCanvasMetrics(canvas, fallbackW, fallbackH);
    return { x: ev.clientX - m.left, y: ev.clientY - m.top, w: m.W, h: m.H };
  }

  // ---------- Lab 1: C² Continuous Velocity Curve (#lab-curve-canvas) ----------
  function initCurveLab(data) {
    const canvas = $('lab-curve-canvas');
    const tabsEl = $('lab-curve-tabs');
    const readoutEl = $('lab-curve-readout');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const presets = data.curves;
    let activeIdx = 0;
    let livePts = presets[0].pts.map((p) => [p[0], p[1]]);
    let customized = false;
    let hoverKnot = -1;
    let dragKnot = -1;

    const btnBaseClass = captureButtonClass(tabsEl, 'lab-tab');
    const tabButtons = [];

    if (tabsEl) {
      tabsEl.innerHTML = '';
      presets.forEach((cv, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = btnBaseClass;
        btn.textContent = cv.name;
        btn.title = cv.desc || cv.name;
        btn.addEventListener('click', () => selectCurve(idx));
        tabsEl.appendChild(btn);
        tabButtons.push(btn);
      });
    }

    const PAD = { l: 42, r: 42, t: 28, b: 30 };

    function getBounds() {
      let yMin = -0.08;
      let yMax = 1.18;
      livePts.forEach((p) => {
        yMin = Math.min(yMin, p[1] - 0.08);
        yMax = Math.max(yMax, p[1] + 0.1);
      });
      return { yMin, yMax };
    }

    function selectCurve(idx) {
      activeIdx = clamp(idx, 0, presets.length - 1);
      livePts = presets[activeIdx].pts.map((p) => [p[0], p[1]]);
      customized = false;
      hoverKnot = -1;
      dragKnot = -1;
      tabButtons.forEach((b, i) => setTabActive(b, i === activeIdx));
      draw();
    }

    function draw() {
      const { W, H, dpr } = syncCanvasDPR(canvas, 520, 280);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      ctx.fillStyle = PALETTE.well;
      ctx.fillRect(0, 0, W, H);

      const plotW = Math.max(40, W - PAD.l - PAD.r);
      const plotH = Math.max(40, H - PAD.t - PAD.b);
      const { yMin, yMax } = getBounds();

      const toX = (u) => PAD.l + u * plotW;
      const toY = (y) => PAD.t + (1 - (y - yMin) / (yMax - yMin)) * plotH;

      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const x = toX(i / 4);
        ctx.strokeStyle = i === 2 ? 'rgba(232, 188, 130, 0.22)' : '#26262a';
        ctx.setLineDash(i === 2 ? [3, 3] : []);
        ctx.beginPath();
        ctx.moveTo(x, PAD.t);
        ctx.lineTo(x, H - PAD.b);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      [0, 0.5, 1].forEach((yv) => {
        const y = toY(yv);
        ctx.strokeStyle = yv === 1 || yv === 0 ? '#353538' : '#242428';
        ctx.setLineDash(yv === 1 ? [4, 4] : []);
        ctx.beginPath();
        ctx.moveTo(PAD.l, y);
        ctx.lineTo(W - PAD.r, y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = PALETTE.dim;
        ctx.font = '10px "SF Mono", "Cascadia Mono", Consolas, monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.round(yv * 100)}%`, PAD.l - 6, y);
      });

      ctx.fillStyle = PALETTE.dim;
      ctx.font = '10px "SF Mono", "Cascadia Mono", Consolas, monospace';
      ctx.textBaseline = 'top';
      const midTickLabel = W < 360 ? '66.7ms 切点' : '66.7ms · 切点';
      const endTickLabel = W < 420 ? `${MEDIAN_WINDOW_MS}ms` : `${MEDIAN_WINDOW_MS}ms (中位窗)`;
      [
        { u: 0, text: '0ms', align: 'left' },
        { u: 0.5, text: midTickLabel, align: 'center' },
        { u: 1, text: endTickLabel, align: 'right' }
      ].forEach((tk) => {
        ctx.textAlign = tk.align;
        ctx.fillText(tk.text, toX(tk.u), H - PAD.b + 8);
      });

      const sp = solveC2Spline(livePts);
      const SAMPLES = 220;
      const pArr = new Array(SAMPLES + 1);
      const vArr = new Array(SAMPLES + 1);
      let vPeak = 0;
      let uAtPeak = 0.5;

      for (let i = 0; i <= SAMPLES; i++) {
        const u = i / SAMPLES;
        const { p, v } = evalHermiteSpline(sp, u);
        pArr[i] = p;
        vArr[i] = v;
        if (Math.abs(v) > vPeak) {
          vPeak = Math.abs(v);
          uAtPeak = u;
        }
      }

      const vScaleMax = Math.max(2.6, vPeak * 1.18);
      const toVY = (v) => toY(clamp(v / vScaleMax, yMin, yMax));
      const vZeroY = toY(0);

      ctx.fillStyle = PALETTE.dim;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${vScaleMax.toFixed(1)}×`, W - PAD.r + 5, toY(1));
      ctx.fillText('v(t)', W - PAD.r + 5, toY(0.5));

      const grad = ctx.createLinearGradient(0, PAD.t, 0, vZeroY);
      grad.addColorStop(0, 'rgba(232, 188, 130, 0.26)');
      grad.addColorStop(1, 'rgba(232, 188, 130, 0.02)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(toX(0), vZeroY);
      for (let i = 0; i <= SAMPLES; i++) {
        ctx.lineTo(toX(i / SAMPLES), toVY(Math.max(0, vArr[i])));
      }
      ctx.lineTo(toX(1), vZeroY);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(242, 211, 164, 0.52)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (let i = 0; i <= SAMPLES; i++) {
        const x = toX(i / SAMPLES);
        const y = toVY(vArr[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(toX(uAtPeak), toVY(vPeak), 3, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.key;
      ctx.fill();

      ctx.save();
      ctx.shadowColor = 'rgba(232, 188, 130, 0.28)';
      ctx.shadowBlur = 7;
      ctx.strokeStyle = PALETTE.gold1;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= SAMPLES; i++) {
        const x = toX(i / SAMPLES);
        const y = toY(pArr[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      livePts.forEach((pt, idx) => {
        const x = toX(pt[0]);
        const y = toY(pt[1]);
        const isEnd = idx === 0 || idx === livePts.length - 1;
        const isActive = idx === dragKnot || idx === hoverKnot;

        if (!isEnd && isActive) {
          ctx.beginPath();
          ctx.arc(x, y, 11, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(232, 188, 130, 0.20)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(x, y, isEnd ? 4.2 : (isActive ? 6.8 : 5.6), 0, Math.PI * 2);
        ctx.fillStyle = isEnd ? '#6e6e76' : (isActive ? '#ffffff' : PALETTE.ink);
        ctx.fill();
        ctx.lineWidth = isEnd ? 1.5 : 2;
        ctx.strokeStyle = isEnd ? PALETTE.well : PALETTE.key;
        ctx.stroke();

        if (!isEnd && idx === dragKnot) {
          const coordText = `(${Math.round(pt[0] * 100)}%, ${Math.round(pt[1] * 100)}%)`;
          ctx.font = '10.5px "SF Mono", "Cascadia Mono", Consolas, monospace';
          ctx.fillStyle = PALETTE.gold1;
          ctx.textAlign = pt[0] > 0.72 ? 'right' : 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(coordText, x + (pt[0] > 0.72 ? -10 : 10), y - 8);
        }
      });

      // Responsive collision-proof top legend
      ctx.font = '11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      const lblProg = '━ 进度 P(t)';
      const lblVel = W >= 480 ? '┅ 速度导数 v(t)=dP/dt' : '┅ 导数 v(t)';
      ctx.fillStyle = PALETTE.gold1;
      ctx.fillText(lblProg, PAD.l, 7);
      const velX = PAD.l + ctx.measureText(lblProg).width + 12;
      ctx.fillStyle = PALETTE.soft;
      ctx.fillText(lblVel, velX, 7);

      const leftLegendEnd = velX + ctx.measureText(lblVel).width;
      const rightHint = W >= 480
        ? (customized ? '双击画布重置预设' : '拖拽白色控制点实时变形')
        : (W >= 340 ? (customized ? '双击重置' : '拖拽控制点') : '');
      if (rightHint && leftLegendEnd + 14 + ctx.measureText(rightHint).width <= W - PAD.r) {
        ctx.textAlign = 'right';
        ctx.fillStyle = PALETTE.dim;
        ctx.fillText(rightHint, W - PAD.r, 7);
      }

      if (readoutEl) {
        const cv = presets[activeIdx];
        const peakMs = (uAtPeak * MEDIAN_WINDOW_MS).toFixed(1);
        const tag = customized ? `${cv.name} · 自定义微调` : `${cv.name} (C² 连续)`;
        readoutEl.textContent = `${tag} · 峰值速度 ${vPeak.toFixed(2)}× @ ${peakMs} ms · 中位窗口 ${MEDIAN_WINDOW_MS} ms (14 支样片 / 8,894 帧)`;
      }
    }

    function pointerPos(ev) {
      return canvasPointerPos(canvas, ev, 520, 280);
    }

    function hitTestKnot(pos) {
      const plotW = Math.max(40, pos.w - PAD.l - PAD.r);
      const plotH = Math.max(40, pos.h - PAD.t - PAD.b);
      const { yMin, yMax } = getBounds();
      let best = -1;
      let bestDist = 18;
      for (let i = 1; i < livePts.length - 1; i++) {
        const kx = PAD.l + livePts[i][0] * plotW;
        const ky = PAD.t + (1 - (livePts[i][1] - yMin) / (yMax - yMin)) * plotH;
        const dist = Math.hypot(pos.x - kx, pos.y - ky);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      }
      return best;
    }

    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      const pos = pointerPos(ev);
      const hit = hitTestKnot(pos);
      if (hit < 1) return;
      ev.preventDefault();
      dragKnot = hit;
      hoverKnot = hit;
      canvas.style.cursor = 'grabbing';
      try { canvas.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
      draw();
    });

    canvas.addEventListener('pointermove', (ev) => {
      const pos = pointerPos(ev);
      if (dragKnot < 1) {
        const hit = hitTestKnot(pos);
        if (hit !== hoverKnot) {
          hoverKnot = hit;
          canvas.style.cursor = hit >= 1 ? 'grab' : 'default';
          draw();
        }
        return;
      }
      const plotW = Math.max(40, pos.w - PAD.l - PAD.r);
      const plotH = Math.max(40, pos.h - PAD.t - PAD.b);
      const { yMin, yMax } = getBounds();
      const rawU = (pos.x - PAD.l) / plotW;
      const rawY = yMin + (1 - (pos.y - PAD.t) / plotH) * (yMax - yMin);

      livePts[dragKnot][0] = clamp(rawU, livePts[dragKnot - 1][0] + 0.04, livePts[dragKnot + 1][0] - 0.04);
      livePts[dragKnot][1] = clamp(rawY, -0.25, 1.35);
      customized = true;
      draw();
    });

    const endDrag = () => {
      if (dragKnot >= 1) {
        dragKnot = -1;
        canvas.style.cursor = hoverKnot >= 1 ? 'grab' : 'default';
        draw();
      }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('lostpointercapture', endDrag);
    canvas.addEventListener('pointerleave', () => {
      if (dragKnot < 1 && hoverKnot !== -1) {
        hoverKnot = -1;
        canvas.style.cursor = 'default';
        draw();
      }
    });
    canvas.addEventListener('dblclick', () => selectCurve(activeIdx));

    if ('ResizeObserver' in window) {
      new window.ResizeObserver(() => draw()).observe(canvas);
    }

    selectCurve(0);
  }

  // ---------- Lab 2: 3D Camera 3-Axis Shake Ball & Hermite Envelope ----------
  function mulMat3(A, B) {
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
      }
    }
    return C;
  }

  function applyMat3(M, v) {
    return [
      M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
      M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
      M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]
    ];
  }

  function rotXMat(deg) {
    const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
    return [[1, 0, 0], [0, c, -s], [0, s, c]];
  }

  function rotYMat(deg) {
    const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
    return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
  }

  function eulerMatrixAE(angles) {
    const cx = Math.cos(angles[0] * DEG), sx = Math.sin(angles[0] * DEG);
    const cy = Math.cos(angles[1] * DEG), sy = Math.sin(angles[1] * DEG);
    const cz = Math.cos(angles[2] * DEG), sz = Math.sin(angles[2] * DEG);
    return [
      [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
      [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
      [-sy, cy * sx, cy * cx]
    ];
  }

  function inverseEulerAE(R) {
    const sy = clamp(-R[0][2], -1, 1);
    return [
      Math.atan2(R[1][2], R[2][2]) * RAD,
      Math.asin(sy) * RAD,
      Math.atan2(R[0][1], R[0][0]) * RAD
    ];
  }

  function buildMonotoneHermite(pts) {
    const n = pts.length;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1] / 100);
    const d = [];
    const m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) {
      d.push((ys[i + 1] - ys[i]) / Math.max(1e-5, xs[i + 1] - xs[i]));
    }
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      m[i] = d[i - 1] * d[i] <= 0 ? 0 : 0.5 * (d[i - 1] + d[i]);
    }
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) {
        m[i] = 0;
        m[i + 1] = 0;
        continue;
      }
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        m[i] = tau * a * d[i];
        m[i + 1] = tau * b * d[i];
      }
    }
    return { xs, ys, m };
  }

  function evalMonotoneHermite(tb, u) {
    const { xs, ys, m } = tb;
    if (u <= 0) return ys[0];
    if (u >= 1) return ys[ys.length - 1];
    let k = 0;
    while (k < xs.length - 2 && u > xs[k + 1]) k++;
    const h = Math.max(1e-5, xs[k + 1] - xs[k]);
    const t = (u - xs[k]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[k] +
      (t3 - 2 * t2 + t) * h * m[k] +
      (-2 * t3 + 3 * t2) * ys[k + 1] +
      (t3 - t2) * h * m[k + 1]
    );
  }

  function smoothstep01(u) {
    const x = clamp(u, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function initShakeLab() {
    const ballCanvas = $('lab-shake-canvas');
    const envCanvas = $('lab-shake-env-canvas');
    const tabsEl = $('lab-shake-preset-tabs');
    const readoutEl = $('lab-shake-readout');
    if (!ballCanvas) return;

    const bctx = ballCanvas.getContext('2d');
    const ectx = envCanvas ? envCanvas.getContext('2d') : null;
    if (!bctx) return;

    const SHAKE_PRESETS = [
      { id: 'impact', name: '撞击推近', vec: [4, -10, 22], rot: [-4.6, 1.5, 1.8], freq: 8.5, cutU: 0.42, env: [[0, 0], [0.22, 10], [0.42, 100], [0.68, 24], [1, 0]] },
      { id: 'orbit', name: '偏航公转', vec: [-17, 3, 9], rot: [1.8, -11.2, -2.5], freq: 5.5, cutU: 0.46, env: [[0, 0], [0.20, 34], [0.46, 100], [0.76, 38], [1, 0]] },
      { id: 'breathe', name: '微滚呼吸', vec: [5, 7, 4], rot: [2.2, 2.8, 7.6], freq: 3.6, cutU: 0.50, env: [[0, 0], [0.25, 52], [0.50, 88], [0.75, 48], [1, 0]] }
    ];

    let presetIdx = 0;
    let viewPitch = -23;
    let viewYaw = -34;
    let liveVec = SHAKE_PRESETS[0].vec.slice();
    let liveRot = SHAKE_PRESETS[0].rot.slice();
    let liveEnv = SHAKE_PRESETS[0].env.map((p) => [p[0], p[1]]);
    let cutU = SHAKE_PRESETS[0].cutU;
    let freq = SHAKE_PRESETS[0].freq;

    let inViewport = false;
    let rafId = 0;
    const tStart = performance.now();

    const btnBaseClass = captureButtonClass(tabsEl, 'lab-tab');
    const tabButtons = [];

    if (tabsEl) {
      tabsEl.innerHTML = '';
      SHAKE_PRESETS.forEach((pr, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = btnBaseClass;
        btn.textContent = pr.name;
        btn.addEventListener('click', () => selectPreset(idx));
        tabsEl.appendChild(btn);
        tabButtons.push(btn);
      });
    }

    function selectPreset(idx) {
      presetIdx = clamp(idx, 0, SHAKE_PRESETS.length - 1);
      const pr = SHAKE_PRESETS[presetIdx];
      liveVec = pr.vec.slice();
      liveRot = pr.rot.slice();
      liveEnv = pr.env.map((p) => [p[0], p[1]]);
      cutU = pr.cutU;
      freq = pr.freq;
      tabButtons.forEach((b, i) => setTabActive(b, i === presetIdx));
      renderOnce();
    }

    function effectiveGain(tb, u) {
      if (u <= 0 || u >= 1) return 0;
      const edge = 2 / 12;
      return clamp(evalMonotoneHermite(tb, u), 0, 1) * smoothstep01(u / edge) * smoothstep01((1 - u) / edge);
    }

    function impulseWave(u) {
      const dt = u - cutU;
      return Math.cos(dt * freq * Math.PI * 1.35) * Math.exp(-Math.abs(dt) * 1.15);
    }

    function computeOverscanPct(tb) {
      const W = 1920, H = 1080, Z = 2045;
      let maxScale = 100;
      const subSteps = 12 * 4;
      for (let i = 0; i <= subSteps; i++) {
        const u = i / subSteps;
        const e = effectiveGain(tb, u);
        const w = impulseWave(u);
        const dx = (liveVec[0] / 100) * W * e * w;
        const dy = (liveVec[1] / 100) * W * e * w;
        const dz = -(liveVec[2] / 100) * Z * e * w;
        const rollRad = Math.abs(liveRot[2] * e * w) * DEG;
        const pitchYawRad = Math.hypot(liveRot[0], liveRot[1]) * e * Math.abs(w) * DEG;
        const cv = 1 + 2.15 * Math.max(Math.abs(dx) / W, Math.abs(dy) / H) + 1.08 * rollRad * (W / H) + 0.85 * pitchYawRad;
        const pct = Math.max(100, (Z / Math.max(200, Z + dz)) * 100 * cv);
        if (pct > maxScale) maxScale = pct;
      }
      return Math.min(165, Math.ceil(maxScale));
    }

    function drawArrow2D(ctx, x1, y1, x2, y2, color, width = 2, headLen = 7) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (len < 4) return;
      const ang = Math.atan2(dy, dx);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(ang - 0.44), y2 - headLen * Math.sin(ang - 0.44));
      ctx.lineTo(x2 - headLen * Math.cos(ang + 0.44), y2 - headLen * Math.sin(ang + 0.44));
      ctx.closePath();
      ctx.fill();
    }

    let lastTipScreen = { x: 0, y: 0, scale: 1 };

    function renderFrame(nowMs) {
      const tb = buildMonotoneHermite(liveEnv);
      const overscanPct = computeOverscanPct(tb);

      let u = cutU;
      if (inViewport && !prefersReducedMotion()) {
        const cycle = 2100;
        const activeSpan = 1650;
        const tMod = (nowMs - tStart) % cycle;
        u = tMod <= activeSpan ? tMod / activeSpan : cutU;
      }

      const e = effectiveGain(tb, u);
      const wave = impulseWave(u);
      const R = eulerMatrixAE([liveRot[0] * e * wave, liveRot[1] * e * wave, liveRot[2] * e * wave]);
      const camInvRot = inverseEulerAE(R);

      const { W, H, dpr } = syncCanvasDPR(ballCanvas, 320, 280);
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, W, H);

      bctx.fillStyle = PALETTE.well;
      bctx.fillRect(0, 0, W, H);

      const cx = W * 0.5;
      const cy = H * 0.52;
      const rad = Math.min(W, H) * 0.34;
      const V = mulMat3(rotXMat(viewPitch), rotYMat(viewYaw));
      const proj = (p3) => {
        const q = applyMat3(V, p3);
        return [cx + q[0] * rad, cy + q[1] * rad, q[2]];
      };

      // Pure Brushed Titanium-Graphite 3D Sphere Body (Zero Warm-Brown)
      const bodyGrad = bctx.createRadialGradient(cx - rad * 0.34, cy - rad * 0.38, rad * 0.08, cx, cy, rad);
      bodyGrad.addColorStop(0, '#2e2e34');
      bodyGrad.addColorStop(0.65, '#19191d');
      bodyGrad.addColorStop(1, '#101012');
      bctx.beginPath();
      bctx.arc(cx, cy, rad, 0, Math.PI * 2);
      bctx.fillStyle = bodyGrad;
      bctx.fill();
      bctx.lineWidth = 1;
      bctx.strokeStyle = PALETTE.lift;
      bctx.stroke();

      const Rinv = [
        [R[0][0], R[1][0], R[2][0]],
        [R[0][1], R[1][1], R[2][1]],
        [R[0][2], R[1][2], R[2][2]]
      ];
      const rings = [];
      for (let i = -2; i <= 2; i++) {
        const lat = i * 0.34;
        const pts = [];
        for (let j = 0; j <= 44; j++) {
          const lon = (j / 44) * Math.PI * 2;
          pts.push([Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)]);
        }
        rings.push(pts);
      }
      for (let i = 0; i < 6; i++) {
        const lon = (i / 6) * Math.PI;
        const pts = [];
        for (let j = 0; j <= 44; j++) {
          const t = (j / 44) * Math.PI * 2;
          pts.push([Math.cos(lon) * Math.cos(t), Math.sin(t), Math.sin(lon) * Math.cos(t)]);
        }
        rings.push(pts);
      }

      for (let pass = 0; pass < 2; pass++) {
        bctx.strokeStyle = pass === 1 ? 'rgba(207, 206, 209, 0.26)' : 'rgba(166, 166, 173, 0.08)';
        bctx.lineWidth = 1;
        rings.forEach((ring) => {
          let prev = null;
          for (let j = 0; j < ring.length; j++) {
            const q = applyMat3(V, applyMat3(Rinv, ring[j]));
            const front = q[2] >= 0 ? 1 : 0;
            if (prev && front === pass && (prev[2] >= 0 ? 1 : 0) === pass) {
              bctx.beginPath();
              bctx.moveTo(cx + prev[0] * rad, cy + prev[1] * rad);
              bctx.lineTo(cx + q[0] * rad, cy + q[1] * rad);
              bctx.stroke();
            }
            prev = q;
          }
        });
      }

      const axes = [
        { name: 'X', color: PALETTE.axisX, dir: [1.22, 0, 0] },
        { name: 'Y', color: PALETTE.axisY, dir: [0, 1.22, 0] },
        { name: 'Z', color: PALETTE.axisZ, dir: [0, 0, 1.22] }
      ].map((ax) => ({
        ...ax,
        tip: proj(ax.dir),
        tail: proj([-ax.dir[0] * 0.82, -ax.dir[1] * 0.82, -ax.dir[2] * 0.82])
      })).sort((a, b) => a.tip[2] - b.tip[2]);

      bctx.font = '600 10.5px "SF Mono", "Cascadia Mono", Consolas, monospace';
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';

      axes.forEach((ax) => {
        bctx.strokeStyle = ax.color;
        bctx.globalAlpha = 0.24;
        bctx.lineWidth = 1;
        bctx.setLineDash([3, 3]);
        bctx.beginPath();
        bctx.moveTo(ax.tail[0], ax.tail[1]);
        bctx.lineTo(cx, cy);
        bctx.stroke();
        bctx.setLineDash([]);

        bctx.globalAlpha = ax.tip[2] >= -0.15 ? 0.92 : 0.44;
        drawArrow2D(bctx, cx, cy, ax.tip[0], ax.tip[1], ax.color, 1.8, 6.5);
        const dx = ax.tip[0] - cx;
        const dy = ax.tip[1] - cy;
        const dl = Math.max(1, Math.hypot(dx, dy));
        bctx.fillStyle = ax.color;
        bctx.fillText(ax.name, ax.tip[0] + (dx / dl) * 11, ax.tip[1] + (dy / dl) * 11);
        bctx.globalAlpha = 1;
      });

      const scaleUnit = 1 / 22;
      const vNorm = [liveVec[0] * scaleUnit, liveVec[1] * scaleUnit, liveVec[2] * scaleUnit];
      const tip2D = proj(vNorm);
      lastTipScreen = { x: tip2D[0], y: tip2D[1], scale: rad * scaleUnit };

      const live2D = proj([vNorm[0] * e * wave, vNorm[1] * e * wave, vNorm[2] * e * wave]);
      const floor2D = proj([vNorm[0], 0, vNorm[2]]);

      bctx.strokeStyle = 'rgba(232, 188, 130, 0.22)';
      bctx.lineWidth = 1;
      bctx.setLineDash([2, 3]);
      bctx.beginPath();
      bctx.moveTo(tip2D[0], tip2D[1]);
      bctx.lineTo(floor2D[0], floor2D[1]);
      bctx.stroke();
      bctx.setLineDash([]);

      drawArrow2D(bctx, cx, cy, tip2D[0], tip2D[1], PALETTE.key, 2.5, 8);
      bctx.beginPath();
      bctx.arc(tip2D[0], tip2D[1], 6, 0, Math.PI * 2);
      bctx.fillStyle = PALETTE.ink;
      bctx.fill();
      bctx.lineWidth = 2;
      bctx.strokeStyle = PALETTE.key;
      bctx.stroke();

      bctx.beginPath();
      bctx.arc(live2D[0], live2D[1], 4.2, 0, Math.PI * 2);
      bctx.fillStyle = PALETTE.gold1;
      bctx.fill();

      bctx.font = '10.5px "SF Mono", "Cascadia Mono", Consolas, monospace';
      bctx.textBaseline = 'top';
      bctx.textAlign = 'left';
      bctx.fillStyle = PALETTE.dim;
      bctx.fillText(W < 270 ? 'Cam Rᵀ' : 'R = Rz·Ry·Rx → Cam Rᵀ', 10, 8);

      bctx.textAlign = 'right';
      bctx.fillStyle = PALETTE.gold1;
      bctx.fillText(`防露边 ${overscanPct}%`, W - 10, 8);

      bctx.textAlign = 'left';
      bctx.fillStyle = PALETTE.dim;
      bctx.fillText('拖拽球旋转 · 向量柄可调', 10, H - 18);

      // ---- Monotone Hermite Envelope (#lab-shake-env-canvas) ----
      if (envCanvas && ectx) {
        const envDim = syncCanvasDPR(envCanvas, 320, 86);
        const EW = envDim.W;
        const EH = envDim.H;
        ectx.setTransform(envDim.dpr, 0, 0, envDim.dpr, 0, 0);
        ectx.clearRect(0, 0, EW, EH);

        ectx.fillStyle = PALETTE.wellAlt;
        ectx.fillRect(0, 0, EW, EH);

        const EP = { l: 12, r: 12, t: 16, b: 10 };
        const ew = Math.max(20, EW - EP.l - EP.r);
        const eh = Math.max(20, EH - EP.t - EP.b);
        const ex = (uu) => EP.l + uu * ew;
        const ey = (vv) => EH - EP.b - clamp(vv, 0, 1) * eh;

        ectx.strokeStyle = '#28282c';
        ectx.lineWidth = 1;
        [0.5, 1].forEach((lv) => {
          ectx.beginPath();
          ectx.moveTo(EP.l, ey(lv));
          ectx.lineTo(EW - EP.r, ey(lv));
          ectx.stroke();
        });

        ectx.strokeStyle = 'rgba(207, 206, 209, 0.28)';
        ectx.lineWidth = 1;
        ectx.setLineDash([2, 3]);
        ectx.beginPath();
        for (let i = 0; i <= ew; i++) {
          const yy = ey(evalMonotoneHermite(tb, i / ew));
          if (i === 0) ectx.moveTo(EP.l + i, yy);
          else ectx.lineTo(EP.l + i, yy);
        }
        ectx.stroke();
        ectx.setLineDash([]);

        const areaGrad = ectx.createLinearGradient(0, EP.t, 0, EH - EP.b);
        areaGrad.addColorStop(0, 'rgba(232, 188, 130, 0.24)');
        areaGrad.addColorStop(1, 'rgba(232, 188, 130, 0.02)');
        ectx.fillStyle = areaGrad;
        ectx.beginPath();
        ectx.moveTo(ex(0), ey(0));
        for (let i = 0; i <= ew; i++) {
          ectx.lineTo(EP.l + i, ey(effectiveGain(tb, i / ew)));
        }
        ectx.lineTo(ex(1), ey(0));
        ectx.closePath();
        ectx.fill();

        ectx.strokeStyle = PALETTE.key;
        ectx.lineWidth = 2;
        ectx.beginPath();
        for (let i = 0; i <= ew; i++) {
          const yy = ey(effectiveGain(tb, i / ew));
          if (i === 0) ectx.moveTo(EP.l + i, yy);
          else ectx.lineTo(EP.l + i, yy);
        }
        ectx.stroke();

        const cutX = ex(cutU);
        ectx.strokeStyle = PALETTE.axisX;
        ectx.lineWidth = 1.4;
        ectx.setLineDash([3, 2]);
        ectx.beginPath();
        ectx.moveTo(cutX, EP.t - 3);
        ectx.lineTo(cutX, EH - EP.b + 2);
        ectx.stroke();
        ectx.setLineDash([]);

        ectx.font = '10px "SF Mono", "Cascadia Mono", Consolas, monospace';
        ectx.fillStyle = PALETTE.gold1;
        ectx.textAlign = 'center';
        ectx.textBaseline = 'top';
        ectx.fillText('切点 PEAK', cutX, 3);

        liveEnv.forEach((pt, idx) => {
          ectx.beginPath();
          ectx.arc(ex(pt[0]), ey(pt[1] / 100), idx === 2 ? 4 : 3, 0, Math.PI * 2);
          ectx.fillStyle = idx === 2 ? PALETTE.ink : PALETTE.key;
          ectx.fill();
        });

        const phX = ex(u);
        const phY = ey(e);
        ectx.strokeStyle = 'rgba(242, 211, 164, 0.48)';
        ectx.lineWidth = 1;
        ectx.beginPath();
        ectx.moveTo(phX, EP.t);
        ectx.lineTo(phX, EH - EP.b);
        ectx.stroke();

        ectx.beginPath();
        ectx.arc(phX, phY, 3.6, 0, Math.PI * 2);
        ectx.fillStyle = '#ffffff';
        ectx.fill();
      }

      if (readoutEl) {
        const pr = SHAKE_PRESETS[presetIdx];
        const fmtS = (n) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}`;
        readoutEl.textContent =
          `${pr.name} · 向量 (${fmtS(liveVec[0])}%, ${fmtS(liveVec[1])}%, Z${fmtS(liveVec[2])}%) · ` +
          `Cam Rᵀ (${fmtS(camInvRot[0])}°, ${fmtS(camInvRot[1])}°, ${fmtS(camInvRot[2])}°) · ` +
          `子帧 Motion Tile 镜像防露边 ${overscanPct}%`;
      }
    }

    function renderOnce() {
      renderFrame(performance.now());
    }

    function tick(now) {
      rafId = 0;
      renderFrame(now);
      if (inViewport && !prefersReducedMotion()) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function syncLoop() {
      if (inViewport && !prefersReducedMotion()) {
        if (!rafId) rafId = window.requestAnimationFrame(tick);
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    let dragMode = '';
    let lastPtr = { x: 0, y: 0 };

    ballCanvas.style.touchAction = 'none';
    ballCanvas.style.cursor = 'grab';

    ballCanvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      const pos = canvasPointerPos(ballCanvas, ev, 320, 280);
      dragMode = Math.hypot(pos.x - lastTipScreen.x, pos.y - lastTipScreen.y) <= 16 ? 'tip' : 'orbit';
      lastPtr = { x: ev.clientX, y: ev.clientY };
      ballCanvas.style.cursor = 'grabbing';
      try { ballCanvas.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
    });

    ballCanvas.addEventListener('pointermove', (ev) => {
      if (!dragMode) {
        const pos = canvasPointerPos(ballCanvas, ev, 320, 280);
        ballCanvas.style.cursor = Math.hypot(pos.x - lastTipScreen.x, pos.y - lastTipScreen.y) <= 16 ? 'pointer' : 'grab';
        return;
      }
      const dx = ev.clientX - lastPtr.x;
      const dy = ev.clientY - lastPtr.y;
      lastPtr = { x: ev.clientX, y: ev.clientY };

      if (dragMode === 'orbit') {
        viewYaw += dx * 0.65;
        viewPitch = clamp(viewPitch - dy * 0.65, -82, 82);
      } else if (dragMode === 'tip') {
        const V = mulMat3(rotXMat(viewPitch), rotYMat(viewYaw));
        const sc = Math.max(0.5, lastTipScreen.scale);
        const VT = [
          [V[0][0], V[1][0], V[2][0]],
          [V[0][1], V[1][1], V[2][1]],
          [V[0][2], V[1][2], V[2][2]]
        ];
        const dv = applyMat3(VT, [dx / sc, dy / sc, 0]);
        liveVec[0] = clamp(liveVec[0] + dv[0], -35, 35);
        liveVec[1] = clamp(liveVec[1] + dv[1], -35, 35);
        liveVec[2] = clamp(liveVec[2] + dv[2], -35, 35);
      }
      if (!rafId) renderOnce();
    });

    const stopBallDrag = () => {
      dragMode = '';
      ballCanvas.style.cursor = 'grab';
    };
    ballCanvas.addEventListener('pointerup', stopBallDrag);
    ballCanvas.addEventListener('pointercancel', stopBallDrag);
    ballCanvas.addEventListener('lostpointercapture', stopBallDrag);
    ballCanvas.addEventListener('dblclick', () => {
      viewPitch = -23;
      viewYaw = -34;
      selectPreset(presetIdx);
    });

    if (envCanvas) {
      let envDragIdx = -1;
      envCanvas.style.touchAction = 'none';
      envCanvas.style.cursor = 'ns-resize';

      const updateEnvFromEvent = (ev) => {
        if (envDragIdx <= 0 || envDragIdx >= liveEnv.length - 1) return;
        const pos = canvasPointerPos(envCanvas, ev, 320, 86);
        const EP = { l: 12, r: 12, t: 16, b: 10 };
        const eh = Math.max(20, pos.h - EP.t - EP.b);
        liveEnv[envDragIdx][1] = clamp(((pos.h - EP.b - pos.y) / eh) * 100, 5, 100);
        if (!rafId) renderOnce();
      };

      envCanvas.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        const pos = canvasPointerPos(envCanvas, ev, 320, 86);
        const EP = { l: 12, r: 12 };
        const uClick = clamp((pos.x - EP.l) / Math.max(20, pos.w - EP.l - EP.r), 0, 1);
        let best = 2, bestD = Infinity;
        for (let i = 1; i < liveEnv.length - 1; i++) {
          const d = Math.abs(liveEnv[i][0] - uClick);
          if (d < bestD) { bestD = d; best = i; }
        }
        envDragIdx = best;
        ev.preventDefault();
        try { envCanvas.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        updateEnvFromEvent(ev);
      });
      envCanvas.addEventListener('pointermove', (ev) => {
        if (envDragIdx > 0) updateEnvFromEvent(ev);
      });
      const stopEnvDrag = () => { envDragIdx = -1; };
      envCanvas.addEventListener('pointerup', stopEnvDrag);
      envCanvas.addEventListener('pointercancel', stopEnvDrag);
      envCanvas.addEventListener('lostpointercapture', stopEnvDrag);
    }

    if ('IntersectionObserver' in window) {
      const io = new window.IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          inViewport = entry.isIntersecting;
          syncLoop();
        });
      }, { threshold: 0.05 });
      io.observe(ballCanvas);
    } else {
      inViewport = true;
      syncLoop();
    }

    motionListeners.add(() => {
      syncLoop();
      renderOnce();
    });

    if ('ResizeObserver' in window) {
      const ro = new window.ResizeObserver(() => { if (!rafId) renderOnce(); });
      ro.observe(ballCanvas);
      if (envCanvas) ro.observe(envCanvas);
    }

    selectPreset(0);
  }

  // ---------- Lab 3: Zero-Frame-Bias Audio Beat Lock Ruler (#lab-beat-canvas) ----------
  function initBeatLockLab() {
    const canvas = $('lab-beat-canvas');
    const offsetEl = $('lab-beat-offset');
    const readoutEl = $('lab-beat-readout');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const START_FRAME = 403;
    const END_FRAME = 425;
    const CUT_FRAME = 410;
    const BEAT_FRAME = 417;

    const OPTIONS = [
      { id: 'minus1', label: '-1 帧', offset: -1, muted: false },
      { id: 'zero', label: '0 帧', offset: 0, muted: false },
      { id: 'plus1', label: '+1 帧', offset: 1, muted: false },
      { id: 'mute', label: '静音对照', offset: 0, muted: true }
    ];

    let activeOptId = 'zero';
    let beatOffset = 0;
    let isMuted = false;

    const btnBaseClass = captureButtonClass(offsetEl, 'lab-tab');
    const optButtons = new Map();

    if (offsetEl) {
      offsetEl.innerHTML = '';
      OPTIONS.forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = btnBaseClass;
        btn.dataset.optId = opt.id;
        btn.textContent = opt.label;
        btn.addEventListener('click', () => applyOption(opt.id));
        offsetEl.appendChild(btn);
        optButtons.set(opt.id, btn);
      });
    }

    function applyOption(id) {
      const found = OPTIONS.find((o) => o.id === id) || OPTIONS[1];
      activeOptId = found.id;
      beatOffset = found.offset;
      isMuted = found.muted;
      optButtons.forEach((btn, key) => setTabActive(btn, key === activeOptId));
      draw();
    }

    function energyAtFrame(fFloat) {
      if (isMuted) return 0.012;
      const dMain = fFloat - BEAT_FRAME;
      const mainKick = dMain < 0
        ? Math.exp(-(dMain * dMain) / 0.32)
        : Math.exp(-dMain / 2.35) * (0.82 + 0.18 * Math.cos(dMain * 3.1));
      const hat1 = 0.24 * Math.exp(-Math.pow((fFloat - 406.0) / 0.75, 2));
      const hat2 = 0.28 * Math.exp(-Math.pow((fFloat - 422.2) / 0.85, 2));
      const ripple = 0.07 + 0.04 * Math.abs(Math.sin(fFloat * 2.7 + 0.8));
      return clamp(mainKick * 0.94 + hat1 + hat2 + ripple, 0.03, 1.0);
    }

    function drawPill(x, y, text, bg, border, fg) {
      ctx.font = '600 10.5px "SF Mono", "Cascadia Mono", Consolas, monospace';
      const padX = 7;
      const h = 18;
      const w = ctx.measureText(text).width + padX * 2;
      const left = x - w / 2;

      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(left, y, w, h, 5);
      } else {
        ctx.rect(left, y, w, h);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, left + w / 2, y + h / 2 + 0.5);
    }

    function draw() {
      const { W, H, dpr } = syncCanvasDPR(canvas, 520, 240);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      ctx.fillStyle = PALETTE.well;
      ctx.fillRect(0, 0, W, H);

      const PAD = { l: 22, r: 22, t: 54, b: 32 };
      const plotW = Math.max(60, W - PAD.l - PAD.r);
      const plotH = Math.max(50, H - PAD.t - PAD.b);
      const midY = PAD.t + plotH * 0.54;
      const span = END_FRAME - START_FRAME;
      const fx = (f) => PAD.l + ((f - START_FRAME) / span) * plotW;

      for (let f = START_FRAME; f <= END_FRAME; f++) {
        const x = fx(f);
        const isMajor = f % 5 === 0;
        ctx.strokeStyle = isMajor ? '#353538' : '#222225';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, isMajor ? PAD.t : H - PAD.b - 6);
        ctx.lineTo(x, H - PAD.b);
        ctx.stroke();

        if (isMajor) {
          ctx.fillStyle = PALETTE.dim;
          ctx.font = '10px "SF Mono", "Cascadia Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(`F${f}`, x, H - PAD.b + 7);
        }
      }

      ctx.strokeStyle = '#353538';
      ctx.beginPath();
      ctx.moveTo(PAD.l, midY);
      ctx.lineTo(W - PAD.r, midY);
      ctx.stroke();

      const bars = span * 4;
      const barStep = plotW / bars;
      const barW = Math.max(1.4, barStep * 0.62);
      const maxAmpH = plotH * 0.43;

      for (let i = 0; i <= bars; i++) {
        const fPos = START_FRAME + (i / bars) * span;
        const bh = Math.max(1, energyAtFrame(fPos) * maxAmpH);
        const bx = PAD.l + i * barStep - barW / 2;
        const nearBeat = !isMuted && Math.abs(fPos - BEAT_FRAME) < 1.1;
        ctx.fillStyle = isMuted
          ? 'rgba(166, 166, 173, 0.24)'
          : (nearBeat ? 'rgba(232, 188, 130, 0.85)' : 'rgba(166, 166, 173, 0.34)');
        ctx.fillRect(bx, midY - bh, barW, bh * 2);
      }

      const targetFrame = isMuted ? CUT_FRAME : BEAT_FRAME + beatOffset;
      ctx.save();
      ctx.strokeStyle = 'rgba(242, 211, 164, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i <= 140; i++) {
        const fPos = START_FRAME + (i / 140) * span;
        const dist = Math.abs(fPos - targetFrame) / 5.5;
        const bell = dist >= 1 ? 0 : Math.pow(0.5 * (1 + Math.cos(Math.PI * dist)), 1.85);
        const by = (H - PAD.b - 2) - bell * (plotH * 0.86);
        const bx = fx(fPos);
        if (i === 0) ctx.moveTo(bx, by);
        else ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.restore();

      const cutX = fx(CUT_FRAME);
      ctx.strokeStyle = PALETTE.cutBlue;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cutX, 24);
      ctx.lineTo(cutX, H - PAD.b);
      ctx.stroke();

      const cutLabel = W < 380 ? `剪口 F${CUT_FRAME}` : `画面剪口 F${CUT_FRAME}`;
      drawPill(
        clamp(cutX, PAD.l + (W < 380 ? 34 : 44), W - PAD.r - (W < 380 ? 34 : 44)),
        6,
        cutLabel,
        '#1a2230',
        'rgba(138, 184, 255, 0.52)',
        '#c2dbff'
      );

      if (!isMuted) {
        const beatX = fx(BEAT_FRAME);
        ctx.strokeStyle = PALETTE.key;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(beatX, 24);
        ctx.lineTo(beatX, H - PAD.b);
        ctx.stroke();
        ctx.setLineDash([]);

        const targetX = fx(targetFrame);
        ctx.save();
        ctx.shadowColor = 'rgba(242, 211, 164, 0.42)';
        ctx.shadowBlur = 7;
        ctx.strokeStyle = PALETTE.gold1;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(targetX, 44);
        ctx.lineTo(targetX, H - PAD.b);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = PALETTE.gold1;
        ctx.beginPath();
        ctx.moveTo(targetX, 44);
        ctx.lineTo(targetX + 5, 49);
        ctx.lineTo(targetX, 54);
        ctx.lineTo(targetX - 5, 49);
        ctx.closePath();
        ctx.fill();

        const beatLabel = W < 380 ? `重拍 F${BEAT_FRAME}` : `重拍检出 F${BEAT_FRAME}`;
        drawPill(
          clamp(beatX, PAD.l + (W < 380 ? 36 : 52), W - PAD.r - (W < 380 ? 36 : 52)),
          6,
          beatLabel,
          '#222225',
          'rgba(232, 188, 130, 0.5)',
          PALETTE.key
        );

        const offLabel = beatOffset === 0 ? '±0帧锁拍' : `${beatOffset > 0 ? '+' : ''}${beatOffset}帧偏移`;
        drawPill(
          clamp(targetX, PAD.l + 66, W - PAD.r - 66),
          27,
          `目标发力峰 F${targetFrame} (${offLabel})`,
          '#28272b',
          PALETTE.gold1,
          PALETTE.ink
        );
      } else {
        drawPill(
          clamp(fx(417), PAD.l + 72, W - PAD.r - 72),
          27,
          '静音 -∞ dB · 零虚构拍点',
          '#1d1d20',
          '#454548',
          PALETTE.soft
        );
      }

      if (readoutEl) {
        if (isMuted) {
          readoutEl.textContent =
            `静音对照 (-∞ dB) · 检出重拍 0 个（零虚构拍点）· 画面剪口 F${CUT_FRAME} 原位保留，发力峰维持 F${CUT_FRAME}`;
        } else {
          const signOff = beatOffset > 0 ? `+${beatOffset}` : String(beatOffset);
          readoutEl.textContent =
            `画面剪口 F${CUT_FRAME} (原位保留不强跳) · 音频重拍 F${BEAT_FRAME} (置信度 96%) · ` +
            `目标发力峰 F${targetFrame} (偏移 ${signOff} 帧 · 帧网格误差 0.00 ms)`;
        }
      }
    }

    canvas.style.cursor = 'pointer';
    canvas.addEventListener('click', (ev) => {
      const pos = canvasPointerPos(canvas, ev, 520, 240);
      const PAD_L = 22, PAD_R = 22;
      const plotW = Math.max(60, pos.w - PAD_L - PAD_R);
      const fClick = Math.round(START_FRAME + ((pos.x - PAD_L) / plotW) * (END_FRAME - START_FRAME));
      if (fClick === BEAT_FRAME - 1) applyOption('minus1');
      else if (fClick === BEAT_FRAME) applyOption('zero');
      else if (fClick === BEAT_FRAME + 1) applyOption('plus1');
    });

    if ('ResizeObserver' in window) {
      new window.ResizeObserver(() => draw()).observe(canvas);
    }

    applyOption('zero');
  }

  // ==========================================================================
  // MODULE 6: 60fps 滚动入场动效、[data-copy] 复制与导航高亮
  // ==========================================================================
  function initScrollReveal() {
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) return;
    const targets = document.querySelectorAll(
      '[data-reveal], .bento-card, .physics-card, .lab-card, .dl-card, .lineage-card, .repro-card, .honesty-card'
    );
    if (!targets.length) return;

    const io = new window.IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -32px 0px' });

    targets.forEach((el) => {
      // Do not hide elements already visible above the fold on initial paint
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92 && rect.bottom > 0) return;
      el.classList.add('dove-reveal-ready');
      io.observe(el);
    });
  }

  function copyTextFallback(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  async function writeClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        return copyTextFallback(text);
      }
    }
    return copyTextFallback(text);
  }

  function resolveCopyPayload(btn) {
    const attr = btn.getAttribute('data-copy') || '';
    if (attr.startsWith('#') && attr.length > 1 && attr.length < 64 && !/\s/.test(attr)) {
      const target = document.querySelector(attr);
      if (target) return (target.textContent || '').trim();
    }
    if (attr.trim()) return attr.trim();
    const codeParent = btn.closest('pre, .code-block, .code-panel, .cmd-box, .sha-row, details');
    const codeNode = codeParent ? codeParent.querySelector('code, pre') : null;
    return codeNode ? (codeNode.textContent || '').trim() : '';
  }

  function initCopyButtons() {
    const timers = new WeakMap();
    document.addEventListener('click', async (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-copy]') : null;
      if (!btn) return;
      ev.preventDefault();

      const payload = resolveCopyPayload(btn);
      if (!payload) return;

      const ok = await writeClipboard(payload);
      if (!ok) return;

      if (!btn.dataset.origText) {
        btn.dataset.origText = btn.textContent || '复制';
      }
      const prevTimer = timers.get(btn);
      if (prevTimer) window.clearTimeout(prevTimer);

      btn.textContent = '已复制 ✓';
      btn.classList.add('is-copied');
      btn.dataset.copied = 'true';

      const tid = window.setTimeout(() => {
        btn.textContent = btn.dataset.origText || '复制';
        btn.classList.remove('is-copied');
        delete btn.dataset.copied;
        timers.delete(btn);
      }, 1800);
      timers.set(btn, tid);
    });
  }

  function initScrollSpy() {
    let navLinks = Array.from(document.querySelectorAll('header nav a[href^="#"]'));
    if (!navLinks.length) {
      navLinks = Array.from(document.querySelectorAll('header a[href^="#"]'));
    }
    const items = [];
    const seenIds = new Set();

    navLinks.forEach((link) => {
      const hash = link.getAttribute('href') || '';
      if (hash.length <= 1) return;
      const id = hash.slice(1);
      const section = $(id);
      if (!section) return;
      items.push({ id, link, section });
      seenIds.add(id);
    });

    if (!items.length || !seenIds.size) return;
    const uniqueSections = Array.from(seenIds).map((id) => $(id)).filter(Boolean);

    let activeId = '';
    function setActiveSection(id) {
      if (!id || id === activeId) return;
      activeId = id;
      items.forEach((item) => {
        const match = item.id === id;
        item.link.classList.toggle('is-active', match);
        item.link.classList.toggle('active', match);
        if (match) {
          item.link.setAttribute('aria-current', 'true');
        } else {
          item.link.removeAttribute('aria-current');
        }
      });
    }

    function updateOnScroll() {
      const offset = 136;
      const scrollBottom = window.innerHeight + window.scrollY;
      const docHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body ? document.body.scrollHeight : 0
      );

      if (docHeight - scrollBottom <= 24 && uniqueSections.length) {
        setActiveSection(uniqueSections[uniqueSections.length - 1].id);
        return;
      }

      let current = uniqueSections[0].id;
      for (const sec of uniqueSections) {
        const rect = sec.getBoundingClientRect();
        if (rect.top <= offset) {
          current = sec.id;
        } else {
          break;
        }
      }
      setActiveSection(current);
    }

    let ticking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(() => {
          ticking = false;
          updateOnScroll();
        });
      },
      { passive: true }
    );
    window.addEventListener('resize', updateOnScroll, { passive: true });

    updateOnScroll();
  }

  // ==========================================================================
  // BOOTSTRAP
  // ==========================================================================
  function boot() {
    injectStructuralDefaults();
    const data = normalizeData(window.DOVE_DATA);
    stageController = initAtelierCinemaStage(data);
    initPhysicsBento();
    initABComparator(data);
    initUIShowcaseAndLightbox(data);
    initEffectsMatrix(data);
    initCurveLab(data);
    initShakeLab();
    initBeatLockLab();
    initCopyButtons();
    initScrollSpy();
    initScrollReveal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
