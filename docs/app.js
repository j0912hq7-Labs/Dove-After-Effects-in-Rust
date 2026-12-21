/* ==========================================================================
 * 极致丝滑的AE插件-Dove德芙 · 互动官网前端交互与实时图形引擎 (app.js)
 * Zero-dependency pure native ES2020 JavaScript · Retina Canvas · 60fps
 * ========================================================================== */
(() => {
  'use strict';

  const DEG = Math.PI / 180;
  const RAD = 180 / Math.PI;
  const MEDIAN_WINDOW_MS = 133.3;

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

  // ---------- Zero-Specificity (:where) Structural Safety Styles ----------
  // Ensures dynamic elements (121 sprite cards, 12-frame contact sheet, feedback states)
  // render cleanly while allowing any rule in style.css to take full precedence.
  function injectStructuralDefaults() {
    if ($('dove-engine-defaults')) return;
    const style = document.createElement('style');
    style.id = 'dove-engine-defaults';
    style.textContent = `
      :where(.effect-card) {
        position: relative;
        display: flex;
        flex-direction: column;
        background: #141417;
        border: 1px solid rgba(232, 188, 130, 0.14);
        border-radius: 12px;
        overflow: hidden;
        cursor: pointer;
        text-align: left;
        color: #f5f5f7;
        padding: 0;
        transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease;
      }
      :where(.effect-card:hover, .effect-card:focus-visible) {
        transform: translateY(-2px);
        border-color: rgba(232, 188, 130, 0.48);
        outline: none;
      }
      :where(.effect-card-media, .card-media, .card-thumb) {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 9;
        background-color: #0c0c0e;
        background-repeat: no-repeat;
        overflow: hidden;
      }
      :where(.effect-card-media img, .card-media img, .card-thumb img) {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        transition: opacity 120ms ease;
      }
      :where(.scrubber-ticks .is-current) {
        color: #f5f5f7;
        font-weight: 600;
      }
      :where(.card-frame-pill) {
        position: absolute;
        top: 8px;
        right: 8px;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(12, 12, 14, 0.76);
        border: 1px solid rgba(232, 188, 130, 0.28);
        color: #f5d7a8;
        font-size: 11px;
        font-family: "SF Mono", "Cascadia Mono", Consolas, monospace;
        font-variant-numeric: tabular-nums;
        letter-spacing: 0.02em;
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
        height: 2px;
        width: 100%;
        background: linear-gradient(90deg, #b88b58, #f5d7a8);
        transform-origin: left center;
        transform: scaleX(0);
        pointer-events: none;
      }
      :where(.effect-card-body, .card-body) {
        padding: 11px 13px 13px;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      :where(.effect-card-head, .card-head) {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      :where(.effect-card-title, .card-title) {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        color: #f5f5f7;
        line-height: 1.3;
      }
      :where(.effect-card-tag, .card-tag) {
        font-size: 11px;
        padding: 1px 7px;
        border-radius: 999px;
        color: #e8bc82;
        background: rgba(232, 188, 130, 0.11);
        border: 1px solid rgba(232, 188, 130, 0.2);
        white-space: nowrap;
      }
      :where(.effect-card-id, .card-id) {
        font-size: 11.5px;
        color: #787882;
        font-family: "SF Mono", "Cascadia Mono", Consolas, monospace;
      }
      :where(.effect-card-desc, .card-desc) {
        margin: 0;
        font-size: 12.5px;
        color: #b0b0b8;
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
        border-radius: 7px;
        overflow: hidden;
        background-color: #0c0c0e;
        background-repeat: no-repeat;
        border: 1px solid rgba(255, 255, 255, 0.1);
      }
      :where(.filmstrip-cell.is-peak) {
        border-color: #e8bc82;
        box-shadow: 0 0 0 1px rgba(232, 188, 130, 0.45);
      }
      :where(.filmstrip-label) {
        position: absolute;
        left: 5px;
        bottom: 4px;
        padding: 1px 5px;
        border-radius: 4px;
        font-size: 10px;
        font-family: "SF Mono", "Cascadia Mono", Consolas, monospace;
        font-variant-numeric: tabular-nums;
        background: rgba(12, 12, 14, 0.78);
        color: #f5f5f7;
      }
      :where(.filmstrip-cell.is-peak .filmstrip-label) {
        color: #f5d7a8;
        background: rgba(36, 28, 23, 0.9);
      }
      :where(.param-chip) {
        display: inline-flex;
        align-items: center;
        padding: 3px 9px;
        margin: 0 6px 6px 0;
        border-radius: 999px;
        font-size: 12px;
        font-family: "SF Mono", "Cascadia Mono", Consolas, monospace;
        color: #f5d7a8;
        background: rgba(232, 188, 130, 0.1);
        border: 1px solid rgba(232, 188, 130, 0.24);
      }
      :where(.effects-empty) {
        grid-column: 1 / -1;
        padding: 40px 20px;
        text-align: center;
        color: #b0b0b8;
        background: rgba(20, 20, 23, 0.7);
        border: 1px dashed rgba(232, 188, 130, 0.24);
        border-radius: 12px;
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

  function makeSeqPaths(prefix, count = 12) {
    const arr = [];
    for (let i = 1; i <= count; i++) arr.push(`media/hero/${prefix}-${pad2(i)}.webp`);
    return arr;
  }

  function normalizeData(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const meta = (src.meta && typeof src.meta === 'object') ? src.meta : {};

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
      // Normalize 1-based peakFrame (e.g. 6 of 12) vs 0-based (5 of 0..11) cleanly:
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
      { id: 'zero', label: '0% 归零原片', pct: 0, note: '归零后逐像素回原片，零残留色差与重采样损耗', afterSrc: 'media/hero/ab-zero.webp' },
      { id: 'mid', label: '25% 克制微调', pct: 25, note: 'm×r 变速偏移与 r² 几何缩放，首档微调平滑不突跳', afterSrc: 'media/hero/ab-mid.webp' },
      { id: 'peak', label: '100% 峰值发力', pct: 100, note: '光打下来车还在跑，高光通透、运动边缘干净无双影', afterSrc: 'media/hero/ab-peak.webp' }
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
      { id: 'library', label: '转场库', caption: 'Atelier 深石墨暖金主面板：104 款转场/光效/Roto/故障分类检索与悬停实帧预览', src: 'media/ui/ui-library.png' },
      { id: 'camera', label: '3D 运镜库', caption: '17 款真实三维空间摄像机运镜卡片，支持多层运动无损叠加', src: 'media/ui/ui-camera.png' },
      { id: 'adjust', label: '精细调节与三轴球', caption: '参数微调检视器、3D 震动轨迹球、单调 Hermite 包络与音频锁拍一体联动', src: 'media/ui/ui-adjust.png' },
      { id: 'curves', label: 'C² 曲线联动', caption: '分段三次速度曲线编辑器，与 AE 原生关键帧双向同步读写', src: 'media/ui/ui-curves.png' },
      { id: 'settings', label: '内存与诊断', caption: 'WASM 守护进程内存水位实时监测、缓存回收与宿主环境自检', src: 'media/ui/ui-settings.png' },
      { id: 'narrow', label: '330px 窄停靠', caption: '针对剪辑师双屏紧凑工作区优化的 330px 窄栏停靠模式', src: 'media/ui/ui-narrow-330.png' },
      { id: 'gradwipe', label: 'AE 2027 渐变擦除实拍', caption: 'Windows AE 2027 实机合成窗口：Rust SIMD 7 通道渐变贴图实时驱动画面过渡', src: 'media/ui/ui-ae-gradwipe.png' },
      { id: 'roto', label: 'AE 2027 主体抠像实拍', caption: 'DirectML IS-Net + Depth Anything V2 双模型推理守护进程实机主体分离效果', src: 'media/ui/ui-ae-roto.png' }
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
      // Ensure at least 1 interior draggable point exists for interactive deformation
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

    return { meta, heroPresets, abData, uiScreens, curves, effects };
  }

  // ---------- Tab Button Helper (Preserves @web-stage CSS classes) ----------
  const STATE_CLASSES = new Set(['is-active', 'active', 'selected', 'is-selected', 'current']);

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

  // ==========================================================================
  // MODULE 1: 首屏交互式逐帧转场舞台 (#hero-stage)
  // ==========================================================================
  function initHeroStage(data) {
    const stageEl = $('hero-stage');
    const tabsEl = $('hero-preset-tabs');
    const heroImg = $('hero-img');
    const readoutEl = $('hero-frame-readout');
    const playBtn = $('hero-play-btn');
    const prevBtn = $('hero-prev-btn');
    const nextBtn = $('hero-next-btn');
    const scrubber = $('hero-scrubber');
    const holdRawBtn = $('hero-hold-raw-btn');
    const paramsStrip = $('hero-params-strip');

    if (!stageEl && !heroImg) return;
    const presets = data.heroPresets;
    if (!presets.length) return;

    if (stageEl && !stageEl.hasAttribute('tabindex')) {
      stageEl.setAttribute('tabindex', '0');
    }

    let presetIdx = 0;
    let frameIdx = clamp(presets[0].peakFrame ?? 5, 0, presets[0].frames.length - 1);
    let isPlaying = !prefersReducedMotion();
    let isInViewport = true;
    let showingRaw = false;
    let playTimer = 0;

    const scrubberTicks = stageEl
      ? Array.from(stageEl.querySelectorAll('.scrubber-ticks span'))
      : [];
    const playLabelNode = playBtn ? playBtn.querySelector('[data-play-label], .btn-label, span:last-child') : null;
    const hasCustomSvg = playBtn ? Boolean(playBtn.querySelector('svg')) : false;

    const btnBaseClass = captureButtonClass(tabsEl, 'preset-tab');
    const tabButtons = [];

    if (tabsEl) {
      tabsEl.innerHTML = '';
      presets.forEach((preset, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = btnBaseClass;
        btn.dataset.presetId = preset.id;
        btn.textContent = preset.name;
        if (preset.badge) btn.title = `${preset.name} · ${preset.badge}`;
        btn.addEventListener('click', () => selectPreset(idx, true));
        tabsEl.appendChild(btn);
        tabButtons.push(btn);
      });
    }

    function preloadPreset(preset) {
      if (!preset) return;
      preset.frames.forEach(preloadImage);
      preset.rawFrames.forEach(preloadImage);
    }

    function frameIntensityPct(frame, total, peak) {
      if (total <= 1) return 100;
      if (frame === peak) return 100;
      const span = frame < peak ? Math.max(1, peak) : Math.max(1, total - 1 - peak);
      const x = Math.abs(frame - peak) / span;
      const bell = Math.pow(0.5 * (1 + Math.cos(Math.PI * clamp(x, 0, 1))), 1.85);
      return Math.round(bell * 100);
    }

    function updatePlayBtnUI() {
      if (!playBtn) return;
      const active = isPlaying;
      playBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      playBtn.setAttribute('aria-label', active ? '暂停逐帧巡演' : '自动循环播放 12 帧序列');
      playBtn.dataset.playing = active ? 'true' : 'false';
      playBtn.classList.toggle('is-playing', active);
      if (playLabelNode && hasCustomSvg) {
        playLabelNode.textContent = active ? '暂停' : '播放';
      } else if (!hasCustomSvg) {
        playBtn.textContent = active ? '⏸ 暂停' : '▶ 播放';
      }
    }

    function renderFrame() {
      const preset = presets[presetIdx];
      if (!preset) return;
      const total = Math.max(1, preset.frames.length);
      frameIdx = ((frameIdx % total) + total) % total;

      const effectSrc = preset.frames[frameIdx] || preset.frames[0] || '';
      const rawSrc = preset.rawFrames[frameIdx] || preset.rawFrames[0] || effectSrc;
      const targetSrc = showingRaw ? rawSrc : effectSrc;

      if (heroImg && targetSrc) {
        if (heroImg.getAttribute('src') !== targetSrc) {
          heroImg.setAttribute('src', targetSrc);
        }
        heroImg.setAttribute(
          'alt',
          showingRaw
            ? `${preset.name} · 第 ${frameIdx + 1} 帧原片 RAW 对照`
            : `Dove 德芙 AE 2027 实机转场帧 · ${preset.name} F${pad2(frameIdx + 1)}`
        );
      }

      if (scrubber) {
        scrubber.max = String(total - 1);
        if (Number(scrubber.value) !== frameIdx) scrubber.value = String(frameIdx);
        const pct = total > 1 ? (frameIdx / (total - 1)) * 100 : 0;
        const pctStr = `${pct.toFixed(2)}%`;
        scrubber.style.setProperty('--fill', pctStr);
        scrubber.style.setProperty('--progress', pctStr);
        scrubber.style.setProperty('--pos', pctStr);
      }

      if (scrubberTicks.length) {
        scrubberTicks.forEach((span, idx) => {
          const isPeak = idx === preset.peakFrame;
          const isCurrent = idx === frameIdx;
          span.classList.toggle('is-peak', isPeak);
          span.classList.toggle('is-current', isCurrent);
          span.textContent = isPeak ? `◆${pad2(idx + 1)}` : pad2(idx + 1);
        });
      }

      if (readoutEl) {
        const tc = `00:00:02:${pad2(frameIdx + 1)}`;
        const fTag = `F${pad2(frameIdx + 1)} / ${pad2(total)}`;
        const pct = frameIntensityPct(frameIdx, total, preset.peakFrame);
        const phaseLabel = frameIdx === preset.peakFrame
          ? '峰值 100%'
          : `包络 ${pct}%`;
        readoutEl.textContent = showingRaw
          ? `原片对照中 · ${tc} · ${fTag} · RAW 原画`
          : `${tc} · ${fTag} · ${phaseLabel}`;
        readoutEl.classList.toggle('is-raw', showingRaw);
      }

      if (stageEl) {
        stageEl.classList.toggle('is-raw', showingRaw);
        stageEl.dataset.raw = showingRaw ? 'true' : 'false';
      }

      if (holdRawBtn) {
        holdRawBtn.classList.toggle('is-active', showingRaw);
        holdRawBtn.classList.toggle('active', showingRaw);
        holdRawBtn.setAttribute('aria-pressed', showingRaw ? 'true' : 'false');
      }

      if (paramsStrip) {
        const badgePrefix = preset.badge ? `[${preset.badge}] ` : '';
        const text = preset.paramsText || preset.summary || '';
        paramsStrip.textContent = showingRaw
          ? `${badgePrefix}${preset.name} · 正在对比未加插件同帧原片（松开立即切回 Dove 效果帧）`
          : `${badgePrefix}${preset.name} — ${text}`;
      }
    }

    function syncTimer() {
      if (playTimer) {
        window.clearInterval(playTimer);
        playTimer = 0;
      }
      if (isPlaying && isInViewport && !showingRaw) {
        // 13.5 fps (~74ms) lets editors clearly inspect every single frame transition without blur
        playTimer = window.setInterval(() => {
          const total = Math.max(1, presets[presetIdx].frames.length);
          frameIdx = (frameIdx + 1) % total;
          renderFrame();
        }, 74);
      }
      updatePlayBtnUI();
    }

    function setPlaying(nextState) {
      isPlaying = Boolean(nextState);
      syncTimer();
    }

    function setRawHold(active) {
      const next = Boolean(active);
      if (showingRaw === next) return;
      showingRaw = next;
      renderFrame();
      syncTimer();
    }

    function stepFrame(delta, pausePlayback = true) {
      if (pausePlayback && isPlaying) isPlaying = false;
      const total = Math.max(1, presets[presetIdx].frames.length);
      frameIdx = (frameIdx + delta + total) % total;
      renderFrame();
      syncTimer();
    }

    function selectPreset(idx, userInitiated = false) {
      presetIdx = clamp(idx, 0, presets.length - 1);
      const preset = presets[presetIdx];
      tabButtons.forEach((btn, i) => setTabActive(btn, i === presetIdx));
      preloadPreset(preset);
      // Preload neighbor preset quietly for instant tab hopping
      preloadPreset(presets[(presetIdx + 1) % presets.length]);
      if (userInitiated && !isPlaying && !prefersReducedMotion()) {
        // Jump to peak frame if paused, or keep touring smoothly
        frameIdx = clamp(preset.peakFrame ?? 5, 0, preset.frames.length - 1);
      } else if (!isPlaying) {
        frameIdx = clamp(preset.peakFrame ?? 5, 0, preset.frames.length - 1);
      }
      renderFrame();
      syncTimer();
    }

    // Bind controls
    if (playBtn) {
      playBtn.addEventListener('click', () => {
        setPlaying(!isPlaying);
      });
    }
    if (prevBtn) {
      prevBtn.addEventListener('click', () => stepFrame(-1, true));
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => stepFrame(1, true));
    }
    if (scrubber) {
      const onScrub = () => {
        if (isPlaying) isPlaying = false;
        frameIdx = clamp(Number(scrubber.value) || 0, 0, presets[presetIdx].frames.length - 1);
        renderFrame();
        syncTimer();
      };
      scrubber.addEventListener('input', onScrub);
      scrubber.addEventListener('change', onScrub);
    }

    // Hold-to-view-RAW button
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

    // Long-press / press-and-hold directly on main hero image
    if (heroImg) {
      heroImg.addEventListener('dragstart', (ev) => ev.preventDefault());
      heroImg.style.cursor = 'pointer';
      heroImg.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        try { heroImg.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        setRawHold(true);
      });
      const releaseImgRaw = () => setRawHold(false);
      heroImg.addEventListener('pointerup', releaseImgRaw);
      heroImg.addEventListener('pointerleave', releaseImgRaw);
      heroImg.addEventListener('pointercancel', releaseImgRaw);
      heroImg.addEventListener('lostpointercapture', releaseImgRaw);
    }

    // Keyboard stepping (ArrowLeft / ArrowRight) & Spacebar hold-for-RAW inside #hero-stage
    if (stageEl) {
      stageEl.addEventListener('keydown', (ev) => {
        if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          stepFrame(-1, true);
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          stepFrame(1, true);
        } else if (ev.code === 'Space' || ev.key === ' ') {
          const tag = ev.target && ev.target.tagName;
          const isOtherActionBtn = tag === 'BUTTON' && ev.target !== holdRawBtn;
          if (!isOtherActionBtn) {
            ev.preventDefault();
            if (!ev.repeat) setRawHold(true);
          }
        }
      });
      stageEl.addEventListener('keyup', (ev) => {
        if (ev.code === 'Space' || ev.key === ' ') {
          setRawHold(false);
        }
      });
      stageEl.addEventListener('focusout', (ev) => {
        if (!stageEl.contains(ev.relatedTarget)) setRawHold(false);
      });
    }

    window.addEventListener('blur', () => setRawHold(false));

    // Pause timer when hero leaves viewport
    if ('IntersectionObserver' in window && stageEl) {
      const io = new window.IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          isInViewport = entry.isIntersecting;
          syncTimer();
        });
      }, { threshold: 0.05 });
      io.observe(stageEl);
    }

    motionListeners.add((reduced) => {
      if (reduced && isPlaying) setPlaying(false);
    });

    selectPreset(0, false);
  }

  // ==========================================================================
  // MODULE 2: 同帧原片 vs 德芙 A/B 擦除对比器 (#ab-comparator)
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

    // Determine initial active level (default to 100% peak or matching current afterImg src)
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

    // Detect whether style.css uses width-clipping on #ab-after-clip or full-width clip-path
    let clipMode = 'clip-path';
    function detectClipMode() {
      if (!afterClip || !beforeImg) return;
      const frameW = beforeImg.getBoundingClientRect().width;
      const clipW = afterClip.getBoundingClientRect().width;
      if (frameW > 20 && clipW > 0 && clipW < frameW * 0.92) {
        clipMode = 'width-var';
      } else {
        clipMode = 'clip-path';
      }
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

    // Sub-pixel 60fps pointer / touch drag directly across #ab-comparator
    const viewportTarget = compEl || (beforeImg && beforeImg.parentElement);
    if (viewportTarget) {
      let dragging = false;

      const updateFromPointer = (ev) => {
        const refEl = beforeImg || viewportTarget;
        const rect = refEl.getBoundingClientRect();
        if (rect.width <= 1) return;
        const pct = ((ev.clientX - rect.left) / rect.width) * 100;
        scheduleSplit(pct);
      };

      viewportTarget.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        if (ev.target && ev.target.closest('#ab-intensity-tabs, button, a')) return;
        dragging = true;
        try { viewportTarget.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        updateFromPointer(ev);
      });

      viewportTarget.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        updateFromPointer(ev);
      });

      const stopDrag = () => { dragging = false; };
      viewportTarget.addEventListener('pointerup', stopDrag);
      viewportTarget.addEventListener('pointercancel', stopDrag);
      viewportTarget.addEventListener('lostpointercapture', stopDrag);
    }

    if (levels.length) selectLevel(levelIdx);
    // Run initial position & mode check
    if (compEl) compEl.style.setProperty('--pos', `${splitPct}%`);
    detectClipMode();
    applySplitImmediate(splitPct);
  }

  // ==========================================================================
  // MODULE 3: Atelier 面板多视图画廊 & 全屏灯箱 (#ui-tabs, #lightbox-dialog)
  // ==========================================================================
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

      // Preload next & previous screens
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
          showcaseImg.setAttribute('alt', `DoveRust Atelier 实拍 · ${sc.label}`);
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

    function openLightbox(triggerEl) {
      if (!dialog) return;
      lastTriggerEl = triggerEl || document.activeElement;
      updateLightboxView();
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
      // Close when clicking backdrop outside inner controls/image
      dialog.addEventListener('click', (ev) => {
        if (ev.target === dialog) {
          closeLightbox();
        }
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
  // MODULE 4: 121 款实机效果全量互动矩阵 (#effects-grid + #effect-detail-dialog)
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

    // Single active sprite preview controller guarantees locked 60fps & zero memory leak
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

      const state = {
        card,
        atlas,
        progress,
        pill,
        effect,
        frame: 0,
        timer: 0,
        cancelled: false
      };
      activeHoverState = state;

      preloadImage(effect.atlasUrl).then((img) => {
        if (state.cancelled || activeHoverState !== state || !img) return;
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

        // 18 fps (~55ms) sprite playback inside 16-20fps window
        state.timer = window.setInterval(() => {
          if (state.cancelled || activeHoverState !== state) return;
          state.frame = (state.frame + 1) % total;
          paintFrame(state.frame);
        }, 55);
      });
    }

    function openEffectDetail(effect, triggerEl) {
      if (!detailDialog || !effect) return;
      stopActiveHover();
      lastCardTrigger = triggerEl || document.activeElement;

      if (detailTitle) {
        detailTitle.textContent = effect.name;
      }
      if (detailMeta) {
        detailMeta.textContent = `ID: ${effect.id} · ${effect.groupLabel} · ${effect.frames} 帧实拍 @ ${effect.fps}fps · AE 2027`;
      }
      if (detailDesc) {
        detailDesc.textContent = effect.desc;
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

    function closeEffectDetail() {
      if (!detailDialog) return;
      safeDialogClose(detailDialog);
      if (lastCardTrigger && typeof lastCardTrigger.focus === 'function') {
        try { lastCardTrigger.focus(); } catch (_) { /* ignore */ }
      }
    }

    if (detailClose) {
      detailClose.addEventListener('click', () => closeEffectDetail());
    }
    if (detailDialog) {
      detailDialog.addEventListener('click', (ev) => {
        if (ev.target === detailDialog) closeEffectDetail();
      });
      detailDialog.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          closeEffectDetail();
        }
      });
    }

    // Build Filter Tabs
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

      // Hover & touch focus sprite playback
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

      // When user actively types a search query while on default "featured" tab,
      // search across all 121 effects so every single effect ID/name is immediately discoverable.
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
          ? `未在当前筛选下找到匹配“${searchQuery.trim()}”的效果，可切换至「全部 ${totalCount} 款」重试。`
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
  // MODULE 5: 三大真实数学微缩交互实验室 (#labs)
  // ==========================================================================

  // Content-box metrics & idempotent Retina HiDPI Canvas Sizer:
  // 1) Caches immutable HTML intrinsic width/height before any canvas.width/height mutation.
  // 2) Deducts CSS border + padding via getComputedStyle(canvas) for true content-box metrics.
  // 3) Locks content height to cached intrinsic aspect ratio so height:auto + border/padding never self-excites.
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
  // Solves exact tridiagonal C² cubic spline tangents so both P(t) and v(t) = dP/dt
  // are smooth and corner-free across all knots, even under live user dragging.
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

    // Tridiagonal matrix A * m = rhs enforcing P''_-(x_k) = P''_+(x_k)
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

    // Thomas O(N) forward elimination & back substitution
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

      // Deep Atelier instrument backdrop
      ctx.fillStyle = '#101013';
      ctx.fillRect(0, 0, W, H);

      const plotW = Math.max(40, W - PAD.l - PAD.r);
      const plotH = Math.max(40, H - PAD.t - PAD.b);
      const { yMin, yMax } = getBounds();

      const toX = (u) => PAD.l + u * plotW;
      const toY = (y) => PAD.t + (1 - (y - yMin) / (yMax - yMin)) * plotH;

      // Grid lines
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const u = i / 4;
        const x = toX(u);
        ctx.strokeStyle = i === 2 ? 'rgba(232, 188, 130, 0.20)' : 'rgba(255, 255, 255, 0.05)';
        ctx.setLineDash(i === 2 ? [3, 3] : []);
        ctx.beginPath();
        ctx.moveTo(x, PAD.t);
        ctx.lineTo(x, H - PAD.b);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      [0, 0.5, 1].forEach((yv) => {
        const y = toY(yv);
        ctx.strokeStyle = yv === 1 || yv === 0 ? 'rgba(232, 188, 130, 0.22)' : 'rgba(255, 255, 255, 0.05)';
        ctx.setLineDash(yv === 1 ? [4, 4] : []);
        ctx.beginPath();
        ctx.moveTo(PAD.l, y);
        ctx.lineTo(W - PAD.r, y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#787882';
        ctx.font = '10px "SF Mono", "Cascadia Mono", Consolas, monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.round(yv * 100)}%`, PAD.l - 6, y);
      });

      // Bottom time axis ticks (0 ms .. 133.3 ms median window), responsive for narrow viewports
      ctx.fillStyle = '#787882';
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

      // Solve C² spline & sample P(t) + v(t)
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

      // Right axis velocity scale
      ctx.fillStyle = 'rgba(232, 188, 130, 0.58)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${vScaleMax.toFixed(1)}×`, W - PAD.r + 5, toY(1));
      ctx.fillText('v(t)', W - PAD.r + 5, toY(0.5));

      // Draw translucent velocity derivative envelope v(t) = dP/dt
      const grad = ctx.createLinearGradient(0, PAD.t, 0, vZeroY);
      grad.addColorStop(0, 'rgba(232, 188, 130, 0.28)');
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

      ctx.strokeStyle = 'rgba(245, 215, 168, 0.55)';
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

      // Peak velocity indicator dot & tag
      const peakVX = toX(uAtPeak);
      const peakVY = toVY(vPeak);
      ctx.beginPath();
      ctx.arc(peakVX, peakVY, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#e8bc82';
      ctx.fill();

      // Draw main warm-gold C² progress curve P(t)
      ctx.save();
      ctx.shadowColor = 'rgba(232, 188, 130, 0.32)';
      ctx.shadowBlur = 8;
      ctx.strokeStyle = '#f5d7a8';
      ctx.lineWidth = 2.6;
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

      // Draw control knots
      livePts.forEach((pt, idx) => {
        const x = toX(pt[0]);
        const y = toY(pt[1]);
        const isEnd = idx === 0 || idx === livePts.length - 1;
        const isActive = idx === dragKnot || idx === hoverKnot;

        if (!isEnd && isActive) {
          ctx.beginPath();
          ctx.arc(x, y, 11, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(232, 188, 130, 0.22)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(x, y, isEnd ? 4.2 : (isActive ? 6.8 : 5.6), 0, Math.PI * 2);
        ctx.fillStyle = isEnd ? '#8f6b45' : (isActive ? '#ffffff' : '#fff4e4');
        ctx.fill();
        ctx.lineWidth = isEnd ? 1.5 : 2;
        ctx.strokeStyle = isEnd ? '#1b1b1f' : '#e8bc82';
        ctx.stroke();

        if (!isEnd && idx === dragKnot) {
          const coordText = `(${Math.round(pt[0] * 100)}%, ${Math.round(pt[1] * 100)}%)`;
          ctx.font = '10.5px "SF Mono", "Cascadia Mono", Consolas, monospace';
          ctx.fillStyle = '#f5d7a8';
          ctx.textAlign = pt[0] > 0.72 ? 'right' : 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(coordText, x + (pt[0] > 0.72 ? -10 : 10), y - 8);
        }
      });

      // Top header legend inside canvas (adaptive width + measureText guard for zero collision)
      ctx.font = '11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      const lblProg = '━ 进度 P(t)';
      const lblVel = W >= 480 ? '┅ 速度导数 v(t)=dP/dt' : '┅ 导数 v(t)';
      ctx.fillStyle = '#f5d7a8';
      ctx.fillText(lblProg, PAD.l, 7);
      const velX = PAD.l + ctx.measureText(lblProg).width + 12;
      ctx.fillStyle = 'rgba(232, 188, 130, 0.72)';
      ctx.fillText(lblVel, velX, 7);

      const leftLegendEnd = velX + ctx.measureText(lblVel).width;
      const rightHint = W >= 480
        ? (customized ? '双击画布重置预设' : '拖拽白色控制点实时变形')
        : (W >= 340 ? (customized ? '双击重置' : '拖拽控制点') : '');
      if (rightHint && leftLegendEnd + 14 + ctx.measureText(rightHint).width <= W - PAD.r) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#9a9aa4';
        ctx.fillText(rightHint, W - PAD.r, 7);
      }

      // Update live readout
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

      const minU = livePts[dragKnot - 1][0] + 0.04;
      const maxU = livePts[dragKnot + 1][0] - 0.04;
      livePts[dragKnot][0] = clamp(rawU, minU, maxU);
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
  // Implements genuine Dove 3D rotation matrices R = Rz * Ry * Rx, inverse camera pose R^T,
  // sub-frame Motion Tile mirror coverage overscan %, and monotone Fritsch-Carlson Hermite envelope.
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
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    return [[1, 0, 0], [0, c, -s], [0, s, c]];
  }

  function rotYMat(deg) {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
  }

  // AE Orientation matrix R = Rz * Ry * Rx (exact closed form from shake-math.js)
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

  // Euler angles of R^T (camera inverse orientation)
  function inverseEulerAE(R) {
    const sy = clamp(-R[0][2], -1, 1);
    return [
      Math.atan2(R[1][2], R[2][2]) * RAD,
      Math.asin(sy) * RAD,
      Math.atan2(R[0][1], R[0][0]) * RAD
    ];
  }

  // Fritsch-Carlson Monotone Cubic Hermite (exact algorithm from shake-math.js)
  function buildMonotoneHermite(pts) {
    const n = pts.length;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1] / 100);
    const d = [];
    const m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) {
      const dx = Math.max(1e-5, xs[i + 1] - xs[i]);
      d.push((ys[i + 1] - ys[i]) / dx);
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
      {
        id: 'impact',
        name: '撞击推近',
        vec: [4, -10, 22],      // X%, Y%, Z% zoom push
        rot: [-4.6, 1.5, 1.8],  // Rx, Ry, Rz deg
        freq: 8.5,
        cutU: 0.42,
        env: [[0, 0], [0.22, 10], [0.42, 100], [0.68, 24], [1, 0]]
      },
      {
        id: 'orbit',
        name: '偏航公转',
        vec: [-17, 3, 9],
        rot: [1.8, -11.2, -2.5],
        freq: 5.5,
        cutU: 0.46,
        env: [[0, 0], [0.20, 34], [0.46, 100], [0.76, 38], [1, 0]]
      },
      {
        id: 'breathe',
        name: '微滚呼吸',
        vec: [5, 7, 4],
        rot: [2.2, 2.8, 7.6],
        freq: 3.6,
        cutU: 0.50,
        env: [[0, 0], [0.25, 52], [0.50, 88], [0.75, 48], [1, 0]]
      }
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

    // Effective gain with 2-frame smoothstep edge fade (12-frame window -> edge = 2/12)
    function effectiveGain(tb, u) {
      if (u <= 0 || u >= 1) return 0;
      const edge = 2 / 12;
      return clamp(evalMonotoneHermite(tb, u), 0, 1) * smoothstep01(u / edge) * smoothstep01((1 - u) / edge);
    }

    // Phase-aligned oscillation so peak cutU always delivers +1.0 full directional impulse
    function impulseWave(u) {
      const dt = u - cutU;
      return Math.cos(dt * freq * Math.PI * 1.35) * Math.exp(-Math.abs(dt) * 1.15);
    }

    // Sub-frame 4x sampled Motion Tile anti-edge-exposure overscan % (exact 2.8.5 coverage formula)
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
        const cv =
          1 +
          2.15 * Math.max(Math.abs(dx) / W, Math.abs(dy) / H) +
          1.08 * rollRad * (W / H) +
          0.85 * pitchYawRad;
        const zoomPush = Z / Math.max(200, Z + dz);
        const pct = Math.max(100, zoomPush * 100 * cv);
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

      // Normalized preview time u in [0, 1] (steady at cutU if reduced motion is active)
      let u = cutU;
      if (inViewport && !prefersReducedMotion()) {
        const cycle = 2100;
        const activeSpan = 1650;
        const tMod = (nowMs - tStart) % cycle;
        u = tMod <= activeSpan ? tMod / activeSpan : cutU;
      }

      const e = effectiveGain(tb, u);
      const wave = impulseWave(u);
      const instAngles = [liveRot[0] * e * wave, liveRot[1] * e * wave, liveRot[2] * e * wave];
      const R = eulerMatrixAE(instAngles);
      const camInvRot = inverseEulerAE(R);

      // ---- Draw 3D Direction Sphere (#lab-shake-canvas) ----
      const { W, H, dpr } = syncCanvasDPR(ballCanvas, 320, 280);
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, W, H);

      bctx.fillStyle = '#101013';
      bctx.fillRect(0, 0, W, H);

      const cx = W * 0.5;
      const cy = H * 0.52;
      const rad = Math.min(W, H) * 0.34;
      const V = mulMat3(rotXMat(viewPitch), rotYMat(viewYaw));
      const proj = (p3) => {
        const q = applyMat3(V, p3);
        return [cx + q[0] * rad, cy + q[1] * rad, q[2]];
      };

      // Shaded obsidian-espresso sphere body
      const bodyGrad = bctx.createRadialGradient(
        cx - rad * 0.34,
        cy - rad * 0.38,
        rad * 0.08,
        cx,
        cy,
        rad
      );
      bodyGrad.addColorStop(0, '#3a291d');
      bodyGrad.addColorStop(0.65, '#1a1412');
      bodyGrad.addColorStop(1, '#0e0d10');
      bctx.beginPath();
      bctx.arc(cx, cy, rad, 0, Math.PI * 2);
      bctx.fillStyle = bodyGrad;
      bctx.fill();
      bctx.lineWidth = 1;
      bctx.strokeStyle = 'rgba(232, 188, 130, 0.32)';
      bctx.stroke();

      // Wireframe latitude & longitude lines turned by live camera inverse rotation R^T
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
        bctx.strokeStyle = pass === 1 ? 'rgba(232, 188, 130, 0.36)' : 'rgba(232, 188, 130, 0.09)';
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

      // AE XYZ Axis Vectors (X Red, Y Green, Z Blue) depth-sorted
      const axes = [
        { name: 'X', color: '#e05a52', dir: [1.22, 0, 0] },
        { name: 'Y', color: '#6cc04a', dir: [0, 1.22, 0] },
        { name: 'Z', color: '#4f95e8', dir: [0, 0, 1.22] }
      ].map((ax) => {
        const tip = proj(ax.dir);
        const tail = proj([-ax.dir[0] * 0.82, -ax.dir[1] * 0.82, -ax.dir[2] * 0.82]);
        return { ...ax, tip, tail };
      }).sort((a, b) => a.tip[2] - b.tip[2]);

      bctx.font = '600 10.5px "SF Mono", "Cascadia Mono", Consolas, monospace';
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';

      axes.forEach((ax) => {
        bctx.strokeStyle = ax.color;
        bctx.globalAlpha = 0.26;
        bctx.lineWidth = 1;
        bctx.setLineDash([3, 3]);
        bctx.beginPath();
        bctx.moveTo(ax.tail[0], ax.tail[1]);
        bctx.lineTo(cx, cy);
        bctx.stroke();
        bctx.setLineDash([]);

        bctx.globalAlpha = ax.tip[2] >= -0.15 ? 0.95 : 0.45;
        drawArrow2D(bctx, cx, cy, ax.tip[0], ax.tip[1], ax.color, 1.8, 6.5);
        const dx = ax.tip[0] - cx;
        const dy = ax.tip[1] - cy;
        const dl = Math.max(1, Math.hypot(dx, dy));
        bctx.fillStyle = ax.color;
        bctx.fillText(ax.name, ax.tip[0] + (dx / dl) * 11, ax.tip[1] + (dy / dl) * 11);
        bctx.globalAlpha = 1;
      });

      // Warm-gold 3D Impact Vector (normalized to sphere scale: 22% = 1.05 * rad)
      const scaleUnit = 1 / 22;
      const vNorm = [liveVec[0] * scaleUnit, liveVec[1] * scaleUnit, liveVec[2] * scaleUnit];
      const tip2D = proj(vNorm);
      lastTipScreen = { x: tip2D[0], y: tip2D[1], scale: rad * scaleUnit };

      // Live instantaneous camera kick displacement point along vector
      const liveKick = [vNorm[0] * e * wave, vNorm[1] * e * wave, vNorm[2] * e * wave];
      const live2D = proj(liveKick);

      // Subtle projection stem onto X-Z horizontal plane
      const floor2D = proj([vNorm[0], 0, vNorm[2]]);
      bctx.strokeStyle = 'rgba(232, 188, 130, 0.22)';
      bctx.lineWidth = 1;
      bctx.setLineDash([2, 3]);
      bctx.beginPath();
      bctx.moveTo(tip2D[0], tip2D[1]);
      bctx.lineTo(floor2D[0], floor2D[1]);
      bctx.stroke();
      bctx.setLineDash([]);

      // Base Warm-Gold Vector Arrow + Draggable Tip Handle
      drawArrow2D(bctx, cx, cy, tip2D[0], tip2D[1], '#e8bc82', 2.6, 8);
      bctx.beginPath();
      bctx.arc(tip2D[0], tip2D[1], 6, 0, Math.PI * 2);
      bctx.fillStyle = '#fff4e4';
      bctx.fill();
      bctx.lineWidth = 2;
      bctx.strokeStyle = '#e8bc82';
      bctx.stroke();

      // Animated live impulse bead
      bctx.beginPath();
      bctx.arc(live2D[0], live2D[1], 4.2, 0, Math.PI * 2);
      bctx.fillStyle = '#f5d7a8';
      bctx.fill();

      // HUD overlays on 3D ball canvas
      bctx.font = '10.5px "SF Mono", "Cascadia Mono", Consolas, monospace';
      bctx.textBaseline = 'top';
      bctx.textAlign = 'left';
      bctx.fillStyle = '#9a9aa4';
      bctx.fillText('R = Rz·Ry·Rx → Cam Rᵀ', 10, 8);

      bctx.textAlign = 'right';
      bctx.fillStyle = '#f5d7a8';
      bctx.fillText(`防露边倍率 ${overscanPct}%`, W - 10, 8);

      bctx.textAlign = 'left';
      bctx.fillStyle = '#787882';
      bctx.fillText(`视角拖拽旋转 · 向量柄可调`, 10, H - 18);

      // ---- Draw Monotone Hermite Envelope (#lab-shake-env-canvas) ----
      if (envCanvas && ectx) {
        const envDim = syncCanvasDPR(envCanvas, 320, 86);
        const EW = envDim.W;
        const EH = envDim.H;
        ectx.setTransform(envDim.dpr, 0, 0, envDim.dpr, 0, 0);
        ectx.clearRect(0, 0, EW, EH);

        ectx.fillStyle = '#121012';
        ectx.fillRect(0, 0, EW, EH);

        const EP = { l: 12, r: 12, t: 16, b: 10 };
        const ew = Math.max(20, EW - EP.l - EP.r);
        const eh = Math.max(20, EH - EP.t - EP.b);
        const ex = (uu) => EP.l + uu * ew;
        const ey = (vv) => EH - EP.b - clamp(vv, 0, 1) * eh;

        // Horizontal 50% & 100% grid lines
        ectx.strokeStyle = 'rgba(232, 188, 130, 0.10)';
        ectx.lineWidth = 1;
        [0.5, 1].forEach((lv) => {
          ectx.beginPath();
          ectx.moveTo(EP.l, ey(lv));
          ectx.lineTo(EW - EP.r, ey(lv));
          ectx.stroke();
        });

        // Raw Hermite points curve (faint dashed)
        ectx.strokeStyle = 'rgba(232, 188, 130, 0.30)';
        ectx.lineWidth = 1;
        ectx.setLineDash([2, 3]);
        ectx.beginPath();
        for (let i = 0; i <= ew; i++) {
          const uu = i / ew;
          const yy = ey(evalMonotoneHermite(tb, uu));
          if (i === 0) ectx.moveTo(EP.l + i, yy);
          else ectx.lineTo(EP.l + i, yy);
        }
        ectx.stroke();
        ectx.setLineDash([]);

        // Effective 2-frame edge-faded drive envelope (area + solid gold stroke)
        const areaGrad = ectx.createLinearGradient(0, EP.t, 0, EH - EP.b);
        areaGrad.addColorStop(0, 'rgba(232, 188, 130, 0.24)');
        areaGrad.addColorStop(1, 'rgba(232, 188, 130, 0.02)');
        ectx.fillStyle = areaGrad;
        ectx.beginPath();
        ectx.moveTo(ex(0), ey(0));
        for (let i = 0; i <= ew; i++) {
          const uu = i / ew;
          ectx.lineTo(EP.l + i, ey(effectiveGain(tb, uu)));
        }
        ectx.lineTo(ex(1), ey(0));
        ectx.closePath();
        ectx.fill();

        ectx.strokeStyle = '#e8bc82';
        ectx.lineWidth = 2;
        ectx.beginPath();
        for (let i = 0; i <= ew; i++) {
          const uu = i / ew;
          const yy = ey(effectiveGain(tb, uu));
          if (i === 0) ectx.moveTo(EP.l + i, yy);
          else ectx.lineTo(EP.l + i, yy);
        }
        ectx.stroke();

        // Peak-aligned cut vertical line (red/gold split marker)
        const cutX = ex(cutU);
        ectx.strokeStyle = '#e05a52';
        ectx.lineWidth = 1.4;
        ectx.setLineDash([3, 2]);
        ectx.beginPath();
        ectx.moveTo(cutX, EP.t - 3);
        ectx.lineTo(cutX, EH - EP.b + 2);
        ectx.stroke();
        ectx.setLineDash([]);

        ectx.font = '10px "SF Mono", "Cascadia Mono", Consolas, monospace';
        ectx.fillStyle = '#f5d7a8';
        ectx.textAlign = 'center';
        ectx.textBaseline = 'top';
        ectx.fillText('切点 PEAK', cutX, 3);

        // Envelope knots
        liveEnv.forEach((pt, idx) => {
          const kx = ex(pt[0]);
          const ky = ey(pt[1] / 100);
          ectx.beginPath();
          ectx.arc(kx, ky, idx === 2 ? 4 : 3, 0, Math.PI * 2);
          ectx.fillStyle = idx === 2 ? '#fff4e4' : '#e8bc82';
          ectx.fill();
        });

        // Live animated playhead
        const phX = ex(u);
        const phY = ey(e);
        ectx.strokeStyle = 'rgba(245, 215, 168, 0.45)';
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

      // Live readout text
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

    // Interactive 3D dragging on #lab-shake-canvas (orbit 3D sphere OR drag gold vector tip)
    let dragMode = '';
    let lastPtr = { x: 0, y: 0 };

    ballCanvas.style.touchAction = 'none';
    ballCanvas.style.cursor = 'grab';

    ballCanvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      const pos = canvasPointerPos(ballCanvas, ev, 320, 280);
      const distTip = Math.hypot(pos.x - lastTipScreen.x, pos.y - lastTipScreen.y);
      dragMode = distTip <= 16 ? 'tip' : 'orbit';
      lastPtr = { x: ev.clientX, y: ev.clientY };
      ballCanvas.style.cursor = 'grabbing';
      try { ballCanvas.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
    });

    ballCanvas.addEventListener('pointermove', (ev) => {
      if (!dragMode) {
        const pos = canvasPointerPos(ballCanvas, ev, 320, 280);
        const distTip = Math.hypot(pos.x - lastTipScreen.x, pos.y - lastTipScreen.y);
        ballCanvas.style.cursor = distTip <= 16 ? 'pointer' : 'grab';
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
        // Map screen delta back through V^T into 3D ball vector space
        const dScreen = [dx / sc, dy / sc, 0];
        const VT = [
          [V[0][0], V[1][0], V[2][0]],
          [V[0][1], V[1][1], V[2][1]],
          [V[0][2], V[1][2], V[2][2]]
        ];
        const dv = applyMat3(VT, dScreen);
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

    // Interactive envelope knot vertical dragging on #lab-shake-env-canvas
    if (envCanvas) {
      let envDragIdx = -1;
      envCanvas.style.touchAction = 'none';
      envCanvas.style.cursor = 'ns-resize';

      const updateEnvFromEvent = (ev) => {
        if (envDragIdx <= 0 || envDragIdx >= liveEnv.length - 1) return;
        const pos = canvasPointerPos(envCanvas, ev, 320, 86);
        const EP = { l: 12, r: 12, t: 16, b: 10 };
        const eh = Math.max(20, pos.h - EP.t - EP.b);
        const val = ((pos.h - EP.b - pos.y) / eh) * 100;
        liveEnv[envDragIdx][1] = clamp(val, 5, 100);
        if (!rafId) renderOnce();
      };

      envCanvas.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        const pos = canvasPointerPos(envCanvas, ev, 320, 86);
        const EP = { l: 12, r: 12 };
        const uClick = clamp((pos.x - EP.l) / Math.max(20, pos.w - EP.l - EP.r), 0, 1);
        let best = 2;
        let bestD = Infinity;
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

    // IntersectionObserver pauses 3D ball rAF immediately when scrolled out of viewport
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

    // Realistic deterministic audio RMS + transient energy model peaking sharply on F417
    function energyAtFrame(fFloat) {
      if (isMuted) return 0.012;
      const dMain = fFloat - BEAT_FRAME;
      // Sharp percussive kick attack (asymmetric fast attack, exponential decay)
      const mainKick = dMain < 0
        ? Math.exp(-(dMain * dMain) / 0.32)
        : Math.exp(-dMain / 2.35) * (0.82 + 0.18 * Math.cos(dMain * 3.1));
      // Sub-threshold hi-hats at F406 & F422 (confidence < 60%, not falsely locked)
      const hat1 = 0.24 * Math.exp(-Math.pow((fFloat - 406.0) / 0.75, 2));
      const hat2 = 0.28 * Math.exp(-Math.pow((fFloat - 422.2) / 0.85, 2));
      const ripple = 0.07 + 0.04 * Math.abs(Math.sin(fFloat * 2.7 + 0.8));
      return clamp(mainKick * 0.94 + hat1 + hat2 + ripple, 0.03, 1.0);
    }

    function drawPill(x, y, text, bg, border, fg, align = 'center') {
      ctx.font = '600 10.5px "SF Mono", "Cascadia Mono", Consolas, monospace';
      const padX = 7;
      const h = 18;
      const w = ctx.measureText(text).width + padX * 2;
      let left = x - w / 2;
      if (align === 'left') left = x;
      else if (align === 'right') left = x - w;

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

      ctx.fillStyle = '#101013';
      ctx.fillRect(0, 0, W, H);

      const PAD = { l: 22, r: 22, t: 54, b: 32 };
      const plotW = Math.max(60, W - PAD.l - PAD.r);
      const plotH = Math.max(50, H - PAD.t - PAD.b);
      const midY = PAD.t + plotH * 0.54;
      const span = END_FRAME - START_FRAME;

      const fx = (f) => PAD.l + ((f - START_FRAME) / span) * plotW;

      // Frame ruler ticks & labels
      for (let f = START_FRAME; f <= END_FRAME; f++) {
        const x = fx(f);
        const isMajor = f % 5 === 0;
        ctx.strokeStyle = isMajor ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.04)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, isMajor ? PAD.t : H - PAD.b - 6);
        ctx.lineTo(x, H - PAD.b);
        ctx.stroke();

        if (isMajor) {
          ctx.fillStyle = '#787882';
          ctx.font = '10px "SF Mono", "Cascadia Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(`F${f}`, x, H - PAD.b + 7);
        }
      }

      // Baseline
      ctx.strokeStyle = 'rgba(232, 188, 130, 0.15)';
      ctx.beginPath();
      ctx.moveTo(PAD.l, midY);
      ctx.lineTo(W - PAD.r, midY);
      ctx.stroke();

      // Waveform RMS symmetric bars (3 sub-bars per frame for crisp acoustic texture)
      const bars = span * 4;
      const barStep = plotW / bars;
      const barW = Math.max(1.4, barStep * 0.62);
      const maxAmpH = plotH * 0.43;

      for (let i = 0; i <= bars; i++) {
        const fPos = START_FRAME + (i / bars) * span;
        const amp = energyAtFrame(fPos);
        const bh = Math.max(1, amp * maxAmpH);
        const bx = PAD.l + i * barStep - barW / 2;

        const nearBeat = !isMuted && Math.abs(fPos - BEAT_FRAME) < 1.1;
        ctx.fillStyle = isMuted
          ? 'rgba(140, 140, 152, 0.25)'
          : (nearBeat ? 'rgba(232, 188, 130, 0.82)' : 'rgba(184, 139, 88, 0.36)');
        ctx.fillRect(bx, midY - bh, barW, bh * 2);
      }

      // Target force peak frame & overlaid transition force bell curve
      const targetFrame = isMuted ? CUT_FRAME : BEAT_FRAME + beatOffset;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 227, 176, 0.65)';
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

      // 1) Marker Line A: Blue/Silver Picture Cut (画面剪口 F410)
      const cutX = fx(CUT_FRAME);
      ctx.strokeStyle = '#82b4ff';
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
        'rgba(24, 34, 52, 0.92)',
        'rgba(130, 180, 255, 0.55)',
        '#b8d4ff'
      );

      if (!isMuted) {
        // 2) Marker Line B: Warm-Gold Audio Beat Detected (音频重拍 F417)
        const beatX = fx(BEAT_FRAME);
        ctx.strokeStyle = '#d4a166';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(beatX, 24);
        ctx.lineTo(beatX, H - PAD.b);
        ctx.stroke();
        ctx.setLineDash([]);

        // 3) Marker Line C: Bright-Gold Target Peak (目标发力峰 F417 + offset)
        const targetX = fx(targetFrame);
        ctx.save();
        ctx.shadowColor = 'rgba(255, 226, 173, 0.45)';
        ctx.shadowBlur = 8;
        ctx.strokeStyle = '#ffe3b0';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(targetX, 44);
        ctx.lineTo(targetX, H - PAD.b);
        ctx.stroke();
        ctx.restore();

        // Keyframe diamond at target peak
        ctx.fillStyle = '#ffe3b0';
        ctx.beginPath();
        ctx.moveTo(targetX, 44);
        ctx.lineTo(targetX + 5, 49);
        ctx.lineTo(targetX, 54);
        ctx.lineTo(targetX - 5, 49);
        ctx.closePath();
        ctx.fill();

        // Two-tier staggered pills so F417 and F416/F418 NEVER overlap at any screen width
        const beatLabel = W < 380 ? `重拍 F${BEAT_FRAME}` : `重拍检出 F${BEAT_FRAME}`;
        drawPill(
          clamp(beatX, PAD.l + (W < 380 ? 36 : 52), W - PAD.r - (W < 380 ? 36 : 52)),
          6,
          beatLabel,
          'rgba(38, 28, 20, 0.94)',
          'rgba(212, 161, 102, 0.55)',
          '#e8bc82'
        );

        const offLabel = beatOffset === 0 ? '±0帧锁拍' : `${beatOffset > 0 ? '+' : ''}${beatOffset}帧偏移`;
        drawPill(
          clamp(targetX, PAD.l + 66, W - PAD.r - 66),
          27,
          `目标发力峰 F${targetFrame} (${offLabel})`,
          'rgba(54, 40, 24, 0.96)',
          '#f5d7a8',
          '#fff3dc'
        );
      } else {
        // Mute mode: zero fabricated beat markers, target stays cleanly at cut F410
        drawPill(
          clamp(fx(417), PAD.l + 72, W - PAD.r - 72),
          27,
          '静音 -∞ dB · 零虚构拍点',
          'rgba(28, 28, 32, 0.92)',
          'rgba(255, 255, 255, 0.18)',
          '#b0b0b8'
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

    // Allow clicking near F416 / F417 / F418 on the ruler canvas to nudge offset interactively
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
  // MODULE 6: 复制工具 ([data-copy]) 与导航滚动高亮 (aria-current="true")
  // ==========================================================================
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
    const codeParent = btn.closest('pre, .code-block, .cmd-box, .sha-row, details');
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
    // Prefer links inside header nav, falling back to header hash links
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
    initHeroStage(data);
    initABComparator(data);
    initUIShowcaseAndLightbox(data);
    initEffectsMatrix(data);
    initCurveLab(data);
    initShakeLab();
    initBeatLockLab();
    initCopyButtons();
    initScrollSpy();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
