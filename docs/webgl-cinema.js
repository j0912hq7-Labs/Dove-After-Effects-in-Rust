/* ==========================================================================
 * 极致丝滑的AE插件-Dove德芙 · 60/120fps WebGL2 GPU 实时着色器放映引擎 (webgl-cinema.js)
 * Build: v3.4.0-5f5c1dd8 · Zero-Dependency Pure Native JS · WebGL2 GLSL ES 3.00 + Canvas2D Fallback
 * ========================================================================== */
(function (root) {
  'use strict';

  var EFFECT_IDS = [
    'bright',
    'flash',
    'rgb',
    'gradwipe',
    'timeslice',
    'liquid',
    'impact',
    'dollyZoom'
  ];

  var DEFAULT_PARAMS = {
    intensity: 100,   // 0..100 (Dove R26/5f5c1dd8 real m*r & r^2 micro-tuning law)
    softness: 32,     // 0..100
    edgeGlow: 36,     // 0..100
    chroma: 28,       // 0..100
    shake: false,     // 3-axis 3D camera cut-point impact shake (Rz*Ry*Rx + mirror tile)
    silkC2: true,     // true: C^2 monotone curve (133.3ms median window); false: standard gentle cubic
    beatSnap: false,  // true: lock cut-point impulse peak dead-on t = 0.500 beat grid
    holdRaw: false    // true: bypass 100% of shader intervention, output continuous raw source cut
  };

  var MAX_DPR = 2.0;
  var TOTAL_FRAMES = 12;
  var BASE_COMP_FRAME = 54; // F54 .. F65 (cut peak at F60/F61)

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  /* ------------------------------------------------------------------------
   * Smart Effect ID Resolver (Canonical 8 Shaders + 121-Effect Family Mapping)
   * ------------------------------------------------------------------------ */
  var EFFECT_LOOKUP = Object.create(null);
  for (var ei = 0; ei < EFFECT_IDS.length; ei++) {
    EFFECT_LOOKUP[EFFECT_IDS[ei]] = EFFECT_IDS[ei];
    EFFECT_LOOKUP[EFFECT_IDS[ei].toLowerCase()] = EFFECT_IDS[ei];
  }

  function resolveEffectId(rawId) {
    if (!rawId || typeof rawId !== 'string') return 'bright';
    var trimmed = rawId.trim();
    if (EFFECT_LOOKUP[trimmed]) return EFFECT_LOOKUP[trimmed];
    var low = trimmed.toLowerCase();
    if (EFFECT_LOOKUP[low]) return EFFECT_LOOKUP[low];

    if (/dolly|vertigo|depth|parallax|bokeh|roto|3d-cam|focus/.test(low)) return 'dollyZoom';
    if (/impact|punch|whip|shake|snap|elastic|bounce|zoom|push/.test(low)) return 'impact';
    if (/liquid|silk|curl|flow|ripple|melt|fluid|ribbon|cells|wave/.test(low)) return 'liquid';
    if (/slice|band|strip|cardflip|shutter|split|stair|interlace/.test(low)) return 'timeslice';
    if (/grad|wipe|edge|burn|contour|fracture|crystal|voronoi|feather/.test(low)) return 'gradwipe';
    if (/rgb|chroma|prism|glitch|anaglyph|dispers|color|crt|vhs|cyber|datamosh/.test(low)) return 'rgb';
    if (/flash|bloom|halation|glow|leak|strobe|flare|light|breathe/.test(low)) return 'flash';
    return 'bright';
  }

  /* ------------------------------------------------------------------------
   * Dove R26 / 5f5c1dd8 Kinematics: C^2 Monotone Curve, Velocity & m*r / r^2 Law
   * ------------------------------------------------------------------------ */
  function quinticS5(x) {
    var t = clamp(x, 0, 1);
    return t * t * t * (10 + t * (-15 + 6 * t));
  }

  function quinticS5Deriv(x) {
    var t = clamp(x, 0, 1);
    var omt = 1 - t;
    return 30 * t * t * omt * omt;
  }

  function cubicS3(x) {
    var t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
  }

  function cubicS3Deriv(x) {
    var t = clamp(x, 0, 1);
    return 6 * t * (1 - t);
  }

  /**
   * Evaluates shaped progress P(t) in [0, 1], instantaneous normalized derivative P'(t),
   * and symmetric energy bell sin(PI * P(t))^2.
   * - silkC2 = true: convex C^2 composition 0.84*S5(S5(t)) + 0.16*S5(t) matching [[0,0],[0.32,0.07],[0.68,0.93],[1,1]]
   *   with exact P'(0)=P'(1)=0 and P''(0)=P''(1)=0.
   * - silkC2 = false: standard gentle cubic Hermite S3(t) with P'(0)=P'(1)=0.
   * - beatSnap = true: locks impulse symmetry dead-on t = 0.500 with zero inertial skew.
   */
  function evaluateKinematics(rawProgress, params) {
    var t = clamp(isFiniteNum(rawProgress) ? rawProgress : 0, 0, 1);
    var holdRaw = Boolean(params.holdRaw);
    var intensity = clamp(isFiniteNum(params.intensity) ? params.intensity : 100, 0, 100);

    var m = holdRaw ? 0 : clamp(intensity / 100, 0, 1);
    var r = Math.max(m, 0);
    var mr = m * r;
    var r2 = r * r;

    // Subtle 48/52 natural ease-out tail when beatSnap is off; exact 0.500 beat lock when beatSnap is on
    var tDomain = t;
    var dtDomain = 1;
    if (!params.beatSnap && t > 0 && t < 1) {
      var skew = 0.035 * Math.sin(Math.PI * t);
      tDomain = clamp(t + skew * (1 - 2 * t), 0, 1);
      dtDomain = 1 + 0.035 * (Math.PI * Math.cos(Math.PI * t) * (1 - 2 * t) - 2 * Math.sin(Math.PI * t));
    }

    var shaped;
    var deriv;
    if (params.silkC2) {
      var s1 = quinticS5(tDomain);
      var ds1 = quinticS5Deriv(tDomain);
      var s2 = quinticS5(s1);
      var ds2 = quinticS5Deriv(s1) * ds1;
      shaped = 0.84 * s2 + 0.16 * s1;
      deriv = (0.84 * ds2 + 0.16 * ds1) * dtDomain;
    } else {
      shaped = cubicS3(tDomain);
      deriv = cubicS3Deriv(tDomain) * dtDomain;
    }

    if (params.beatSnap && t > 0 && t < 1) {
      // Tighten beat-locked impulse around t = 0.500 while preserving endpoints & monotonicity
      var dBeat = t - 0.5;
      var beatPulse = Math.exp(-(dBeat * dBeat) / 0.018);
      deriv *= (1 + 0.22 * beatPulse);
    }

    shaped = clamp(shaped, 0, 1);
    var sBell = Math.sin(Math.PI * shaped);
    var bell = sBell * sBell;

    // Effective velocity reflects m*r source-time intervention (1.0 baseline when raw)
    var velocity = holdRaw ? 1.0 : (1.0 + (deriv - 1.0) * mr);

    return {
      t: t,
      shaped: shaped,
      bell: bell,
      velocity: Math.max(0, velocity),
      rawDeriv: Math.max(0, deriv),
      m: m,
      r: r,
      mr: mr,
      r2: r2
    };
  }

  function sanitizeParams(target, patch) {
    if (!patch || typeof patch !== 'object') return target;
    if (patch.intensity !== undefined && isFiniteNum(Number(patch.intensity))) {
      target.intensity = clamp(Number(patch.intensity), 0, 100);
    }
    if (patch.softness !== undefined && isFiniteNum(Number(patch.softness))) {
      target.softness = clamp(Number(patch.softness), 0, 100);
    }
    if (patch.edgeGlow !== undefined && isFiniteNum(Number(patch.edgeGlow))) {
      target.edgeGlow = clamp(Number(patch.edgeGlow), 0, 100);
    }
    if (patch.chroma !== undefined && isFiniteNum(Number(patch.chroma))) {
      target.chroma = clamp(Number(patch.chroma), 0, 100);
    }
    if (patch.shake !== undefined) target.shake = Boolean(patch.shake);
    if (patch.silkC2 !== undefined) target.silkC2 = Boolean(patch.silkC2);
    if (patch.beatSnap !== undefined) target.beatSnap = Boolean(patch.beatSnap);
    if (patch.holdRaw !== undefined) target.holdRaw = Boolean(patch.holdRaw);
    return target;
  }

  /* ------------------------------------------------------------------------
   * Procedural High-Craft Atelier Cinema Plates (Zero Blank Millisecond)
   * Pure Atelier Palette: #101012 / #17171a / #222225 + Cool Silver #f1f0ee + Champagne #e8bc82 / #f2d3a4
   * ------------------------------------------------------------------------ */
  function createProceduralPlates() {
    var W = 960;
    var H = 540;

    function makeCanvas() {
      var c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return c;
    }

    // 1. Plate A: Deep Titanium Night Architecture & Anamorphic Light Trails
    var cA = makeCanvas();
    var gA = cA.getContext('2d');

    var skyA = gA.createLinearGradient(0, 0, 0, H);
    skyA.addColorStop(0.0, '#0b0c10');
    skyA.addColorStop(0.52, '#14161d');
    skyA.addColorStop(0.76, '#1c1f28');
    skyA.addColorStop(1.0, '#0e0f13');
    gA.fillStyle = skyA;
    gA.fillRect(0, 0, W, H);

    // Distant atmospheric horizon glow (cool titanium silver + restrained champagne)
    var hzA = gA.createRadialGradient(W * 0.62, H * 0.62, 12, W * 0.62, H * 0.62, W * 0.56);
    hzA.addColorStop(0.0, 'rgba(232, 188, 130, 0.24)');
    hzA.addColorStop(0.38, 'rgba(196, 204, 222, 0.11)');
    hzA.addColorStop(1.0, 'rgba(16, 16, 18, 0.0)');
    gA.fillStyle = hzA;
    gA.fillRect(0, 0, W, H);

    // Monolithic architectural towers with crisp glass mullions
    var towersA = [
      { x: 64, y: 118, w: 92, h: 270, c: '#121318', lit: 0.16 },
      { x: 172, y: 84, w: 114, h: 304, c: '#15171e', lit: 0.24 },
      { x: 306, y: 146, w: 86, h: 242, c: '#13151b', lit: 0.14 },
      { x: 416, y: 68, w: 128, h: 320, c: '#171922', lit: 0.28 },
      { x: 564, y: 112, w: 98, h: 276, c: '#14161d', lit: 0.20 },
      { x: 684, y: 92, w: 118, h: 296, c: '#161820', lit: 0.22 },
      { x: 820, y: 132, w: 108, h: 256, c: '#12141a', lit: 0.15 }
    ];
    for (var ti = 0; ti < towersA.length; ti++) {
      var tw = towersA[ti];
      gA.fillStyle = tw.c;
      gA.fillRect(tw.x, tw.y, tw.w, tw.h);
      // Specular silver-gold edge rim
      gA.fillStyle = 'rgba(241, 240, 238, ' + (tw.lit * 0.7).toFixed(3) + ')';
      gA.fillRect(tw.x, tw.y, 1.5, tw.h);
      gA.fillStyle = 'rgba(232, 188, 130, ' + (tw.lit * 0.55).toFixed(3) + ')';
      gA.fillRect(tw.x + tw.w - 1.5, tw.y + 12, 1.5, tw.h - 12);

      // Horizontal architectural light slits
      for (var row = tw.y + 16; row < tw.y + tw.h - 18; row += 14) {
        if (((row * 7 + ti * 13) % 5) < 2) {
          var warm = ((row + ti) % 3 === 0);
          gA.fillStyle = warm ? 'rgba(242, 211, 164, 0.26)' : 'rgba(220, 226, 238, 0.18)';
          gA.fillRect(tw.x + 8, row, tw.w - 16, 2);
        }
      }
    }

    // Wet obsidian highway deck
    var roadA = gA.createLinearGradient(0, H * 0.66, 0, H);
    roadA.addColorStop(0.0, '#14161c');
    roadA.addColorStop(0.4, '#101116');
    roadA.addColorStop(1.0, '#090a0d');
    gA.fillStyle = roadA;
    gA.beginPath();
    gA.moveTo(0, H * 0.68);
    gA.lineTo(W, H * 0.65);
    gA.lineTo(W, H);
    gA.lineTo(0, H);
    gA.closePath();
    gA.fill();

    // Sweeping anamorphic highway light trails converging toward vanishing point (0.62, 0.64)
    var vx = W * 0.62;
    var vy = H * 0.64;
    var trails = [
      { sx: -40, sy: H * 0.98, w: 4.2, col0: 'rgba(242, 211, 164, 0.92)', col1: 'rgba(232, 188, 130, 0.0)' },
      { sx: 90, sy: H * 1.02, w: 3.0, col0: 'rgba(241, 240, 238, 0.88)', col1: 'rgba(241, 240, 238, 0.0)' },
      { sx: 245, sy: H * 1.02, w: 5.0, col0: 'rgba(232, 188, 130, 0.95)', col1: 'rgba(232, 188, 130, 0.0)' },
      { sx: 460, sy: H * 1.02, w: 2.6, col0: 'rgba(207, 206, 209, 0.80)', col1: 'rgba(207, 206, 209, 0.0)' },
      { sx: 760, sy: H * 1.02, w: 4.4, col0: 'rgba(242, 211, 164, 0.88)', col1: 'rgba(232, 188, 130, 0.0)' },
      { sx: W + 30, sy: H * 0.90, w: 3.4, col0: 'rgba(241, 240, 238, 0.82)', col1: 'rgba(241, 240, 238, 0.0)' }
    ];
    gA.save();
    gA.globalCompositeOperation = 'lighter';
    for (var li = 0; li < trails.length; li++) {
      var tr = trails[li];
      var lg = gA.createLinearGradient(tr.sx, tr.sy, vx, vy);
      lg.addColorStop(0.0, tr.col0);
      lg.addColorStop(0.75, tr.col0.replace(/0\.\d+\)/, '0.28)'));
      lg.addColorStop(1.0, tr.col1);
      gA.strokeStyle = lg;
      gA.lineWidth = tr.w;
      gA.beginPath();
      gA.moveTo(tr.sx, tr.sy);
      gA.quadraticCurveTo((tr.sx + vx) * 0.52, tr.sy * 0.78 + vy * 0.22, vx, vy);
      gA.stroke();
    }
    gA.restore();

    // Sleek foreground architectural portal & coupe silhouette (anchors foreground depth plane)
    gA.fillStyle = '#0d0e12';
    gA.fillRect(42, 0, 58, H);
    gA.fillStyle = 'rgba(232, 188, 130, 0.42)';
    gA.fillRect(99, 0, 1.5, H);

    // Foreground sculpted GT fastback silhouette at center-left
    gA.save();
    gA.beginPath();
    gA.moveTo(210, 430);
    gA.quadraticCurveTo(255, 382, 355, 372);
    gA.quadraticCurveTo(448, 366, 515, 398);
    gA.quadraticCurveTo(556, 412, 566, 434);
    gA.lineTo(204, 438);
    gA.closePath();
    var carGrad = gA.createLinearGradient(204, 366, 566, 440);
    carGrad.addColorStop(0.0, '#181a20');
    carGrad.addColorStop(0.5, '#252830');
    carGrad.addColorStop(1.0, '#111217');
    gA.fillStyle = carGrad;
    gA.fill();
    // Crisp roofline champagne-silver highlight + LED tail blade
    gA.strokeStyle = 'rgba(241, 240, 238, 0.72)';
    gA.lineWidth = 2.0;
    gA.beginPath();
    gA.moveTo(232, 414);
    gA.quadraticCurveTo(340, 369, 502, 397);
    gA.stroke();
    gA.strokeStyle = '#f2d3a4';
    gA.lineWidth = 3.2;
    gA.beginPath();
    gA.moveTo(218, 418);
    gA.lineTo(286, 414);
    gA.stroke();
    gA.restore();

    // 2. Plate B: Dawn Liquid-Gold Architectural Atrium & Rim-Lit Horizon
    var cB = makeCanvas();
    var gB = cB.getContext('2d');

    var skyB = gB.createLinearGradient(0, 0, 0, H);
    skyB.addColorStop(0.0, '#12141a');
    skyB.addColorStop(0.36, '#1f222b');
    skyB.addColorStop(0.64, '#5a4a38');
    skyB.addColorStop(0.78, '#e8bc82');
    skyB.addColorStop(1.0, '#18171a');
    gB.fillStyle = skyB;
    gB.fillRect(0, 0, W, H);

    // Radiant dawn sun core (creates rich 0.20..0.98 lumaB structure for 'bright' & 'gradwipe')
    var sunB = gB.createRadialGradient(W * 0.68, H * 0.56, 8, W * 0.68, H * 0.56, W * 0.52);
    sunB.addColorStop(0.0, 'rgba(255, 250, 240, 0.98)');
    sunB.addColorStop(0.16, 'rgba(242, 211, 164, 0.88)');
    sunB.addColorStop(0.45, 'rgba(232, 188, 130, 0.34)');
    sunB.addColorStop(1.0, 'rgba(23, 23, 26, 0.0)');
    gB.fillStyle = sunB;
    gB.fillRect(0, 0, W, H);

    // Volumetric diagonal architectural light shafts
    gB.save();
    gB.globalCompositeOperation = 'lighter';
    for (var si = 0; si < 5; si++) {
      var sx0 = W * (0.56 + si * 0.06);
      var beamG = gB.createLinearGradient(sx0, H * 0.36, sx0 - 260, H);
      beamG.addColorStop(0.0, 'rgba(242, 211, 164, 0.20)');
      beamG.addColorStop(1.0, 'rgba(242, 211, 164, 0.0)');
      gB.fillStyle = beamG;
      gB.beginPath();
      gB.moveTo(sx0, H * 0.30);
      gB.lineTo(sx0 + 46, H * 0.30);
      gB.lineTo(sx0 - 210, H);
      gB.lineTo(sx0 - 290, H);
      gB.closePath();
      gB.fill();
    }
    gB.restore();

    // Rim-lit geometric atrium colonnade & cantilevered roof
    gB.fillStyle = '#15161a';
    gB.beginPath();
    gB.moveTo(0, 0);
    gB.lineTo(W, 0);
    gB.lineTo(W, 92);
    gB.lineTo(0, 148);
    gB.closePath();
    gB.fill();
    gB.strokeStyle = 'rgba(242, 211, 164, 0.75)';
    gB.lineWidth = 2;
    gB.beginPath();
    gB.moveTo(0, 148);
    gB.lineTo(W, 92);
    gB.stroke();

    var pillarsB = [
      { x: 44, w: 60 },
      { x: 256, w: 46 },
      { x: 486, w: 38 },
      { x: 792, w: 54 }
    ];
    for (var pi = 0; pi < pillarsB.length; pi++) {
      var pl = pillarsB[pi];
      gB.fillStyle = '#16171b';
      gB.fillRect(pl.x, 80, pl.w, H - 150);
      gB.fillStyle = '#f2d3a4';
      gB.fillRect(pl.x + pl.w - 2.2, 80, 2.2, H - 150);
    }

    // Polished dark titanium reflection pool at bottom
    var floorB = gB.createLinearGradient(0, H * 0.72, 0, H);
    floorB.addColorStop(0.0, 'rgba(34, 34, 38, 0.92)');
    floorB.addColorStop(0.35, 'rgba(232, 188, 130, 0.28)');
    floorB.addColorStop(1.0, '#101013');
    gB.fillStyle = floorB;
    gB.fillRect(0, H * 0.72, W, H * 0.28);

    // Specular horizon reflection streak
    var reflB = gB.createRadialGradient(W * 0.68, H * 0.74, 4, W * 0.68, H * 0.82, W * 0.36);
    reflB.addColorStop(0.0, 'rgba(255, 246, 228, 0.76)');
    reflB.addColorStop(0.4, 'rgba(232, 188, 130, 0.26)');
    reflB.addColorStop(1.0, 'rgba(16, 16, 18, 0.0)');
    gB.fillStyle = reflB;
    gB.fillRect(0, H * 0.72, W, H * 0.28);

    // 3. Depth Map: Smooth Multi-Plane Z-Buffer (White = Near Foreground, Dark = Far Horizon)
    var cD = makeCanvas();
    var gD = cD.getContext('2d');

    // Background sky -> ground perspective depth ramp
    var bgD = gD.createLinearGradient(0, 0, 0, H);
    bgD.addColorStop(0.0, 'rgb(34, 34, 34)');
    bgD.addColorStop(0.58, 'rgb(22, 22, 22)');
    bgD.addColorStop(0.72, 'rgb(96, 96, 96)');
    bgD.addColorStop(1.0, 'rgb(196, 196, 196)');
    gD.fillStyle = bgD;
    gD.fillRect(0, 0, W, H);

    // Midground skyline blocks
    gD.fillStyle = 'rgb(78, 78, 78)';
    gD.fillRect(160, 88, 130, 300);
    gD.fillRect(410, 70, 140, 318);
    gD.fillRect(680, 92, 126, 296);

    // Foreground subject focal zone (z ~ 0.86..0.95) with soft falloff
    gD.save();
    gD.filter = 'blur(10px)';
    gD.fillStyle = 'rgb(236, 236, 236)';
    gD.fillRect(36, 0, 74, H);
    gD.fillStyle = 'rgb(218, 218, 218)';
    gD.fillRect(248, 80, 60, H - 140);
    gD.beginPath();
    gD.ellipse(386, 406, 186, 46, 0, 0, Math.PI * 2);
    gD.fillStyle = 'rgb(232, 232, 232)';
    gD.fill();
    gD.restore();

    return { plateA: cA, plateB: cB, depthMap: cD };
  }

  /* ------------------------------------------------------------------------
   * WebGL2 GLSL ES 3.00 Shaders (Shared Physics Header + 8 Dedicated Programs)
   * ------------------------------------------------------------------------ */
  var VERT_SRC = [
    '#version 300 es',
    'in vec2 a_pos;',
    'out vec2 v_uv;',
    'void main() {',
    '  v_uv = vec2(0.5 * (a_pos.x + 1.0), 0.5 * (1.0 - a_pos.y));',
    '  gl_Position = vec4(a_pos, 0.0, 1.0);',
    '}'
  ].join('\n');

  var COMMON_FRAG_HEADER = [
    '#version 300 es',
    'precision highp float;',
    'precision highp int;',
    '',
    'in vec2 v_uv;',
    'out vec4 fragColor;',
    '',
    'uniform sampler2D u_texA;',
    'uniform sampler2D u_texB;',
    'uniform sampler2D u_texDepth;',
    'uniform vec2 u_res;',
    'uniform vec2 u_texSizeA;',
    'uniform vec2 u_texSizeB;',
    'uniform float u_progress;',
    'uniform float u_shaped;',
    'uniform float u_bell;',
    'uniform float u_m;',
    'uniform float u_r;',
    'uniform float u_mr;',
    'uniform float u_r2;',
    'uniform float u_softness;',
    'uniform float u_edgeGlow;',
    'uniform float u_chroma;',
    'uniform float u_shake;',
    'uniform float u_beatSnap;',
    'uniform float u_holdRaw;',
    '',
    'const float PI = 3.141592653589793;',
    'const vec3 LUMA_W = vec3(0.2126, 0.7152, 0.0722);',
    '',
    '// Motion-Tile seamless mirror UV (ADBE Tile mirror edges: 0% black border guarantee)',
    'vec2 mirrorUV(vec2 uv) {',
    '  vec2 m = mod(uv, 2.0);',
    '  return clamp(1.0 - abs(1.0 - m), vec2(0.0006), vec2(0.9994));',
    '}',
    '',
    'vec2 coverUV(vec2 uv, vec2 texSize) {',
    '  float cAsp = max(u_res.x, 1.0) / max(u_res.y, 1.0);',
    '  float tAsp = max(texSize.x, 1.0) / max(texSize.y, 1.0);',
    '  vec2 s = cAsp > tAsp ? vec2(1.0, tAsp / cAsp) : vec2(cAsp / tAsp, 1.0);',
    '  return (uv - 0.5) * s + 0.5;',
    '}',
    '',
    'float luma709(vec3 c) {',
    '  return dot(c, LUMA_W);',
    '}',
    '',
    'float ign(vec2 px) {',
    '  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));',
    '}',
    '',
    'float hash12(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    '',
    'vec2 grad2(vec2 i) {',
    '  float a = hash12(i) * 6.28318530718;',
    '  return vec2(cos(a), sin(a));',
    '}',
    '',
    '// Quintic C2 gradient noise with analytic partial derivatives: (val, d/dx, d/dy)',
    'vec3 noiseD(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);',
    '  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);',
    '  vec2 ga = grad2(i);',
    '  vec2 gb = grad2(i + vec2(1.0, 0.0));',
    '  vec2 gc = grad2(i + vec2(0.0, 1.0));',
    '  vec2 gd = grad2(i + vec2(1.0, 1.0));',
    '  float va = dot(ga, f);',
    '  float vb = dot(gb, f - vec2(1.0, 0.0));',
    '  float vc = dot(gc, f - vec2(0.0, 1.0));',
    '  float vd = dot(gd, f - vec2(1.0, 1.0));',
    '  float k4 = va - vb - vc + vd;',
    '  float val = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k4;',
    '  vec2 d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k4 + vec2(vb, vc) - va);',
    '  return vec3(val, d);',
    '}',
    '',
    'float fbm2(vec2 p) {',
    '  float s = noiseD(p).x;',
    '  p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(11.3, 7.1);',
    '  s += 0.5 * noiseD(p).x;',
    '  p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(5.7, 13.9);',
    '  s += 0.25 * noiseD(p).x;',
    '  return s * 0.68;',
    '}',
    '',
    '// Continuous moving base footage coordinates (Shot A & Shot B keep moving smoothly, never frozen!)',
    'vec2 rawMotionA(vec2 uv, float t) {',
    '  vec2 c = coverUV(uv, u_texSizeA) - 0.5;',
    '  float zoom = 1.0 / (1.0 + 0.052 * t);',
    '  vec2 pan = vec2(-0.012 + 0.024 * t, 0.004 - 0.008 * t);',
    '  return mirrorUV(c * zoom + pan + 0.5);',
    '}',
    '',
    'vec2 rawMotionB(vec2 uv, float t) {',
    '  vec2 c = coverUV(uv, u_texSizeB) - 0.5;',
    '  float zoom = 1.0 / (1.048 - 0.048 * t);',
    '  vec2 pan = vec2(-0.014 + 0.014 * t, -0.005 + 0.005 * t);',
    '  return mirrorUV(c * zoom + pan + 0.5);',
    '}',
    '',
    'vec3 fetchRawA(vec2 uv, float t) {',
    '  return texture(u_texA, rawMotionA(uv, t)).rgb;',
    '}',
    '',
    'vec3 fetchRawB(vec2 uv, float t) {',
    '  return texture(u_texB, rawMotionB(uv, t)).rgb;',
    '}',
    '',
    '// Unprocessed continuous raw cut (0% residue reference for holdRaw=true AND intensity=0)',
    'vec3 fetchRawCut(vec2 uv, float t) {',
    '  return (t < 0.5) ? fetchRawA(uv, t) : fetchRawB(uv, t);',
    '}',
    '',
    '// Dove R26 m*r source-time warped sampling time',
    'float sampleTime() {',
    '  return mix(u_progress, u_shaped, u_mr);',
    '}',
    '',
    '// 3-Axis 3D Camera Cut-Point Impact Shake (R = Rz * Ry * Rx inverse R^T projection + overscan mirror)',
    'vec2 applyCameraShake(vec2 uv) {',
    '  if (u_shake < 0.5 || u_r2 <= 1e-6) return uv;',
    '  float cutCenter = 0.5;',
    '  float dt = u_progress - cutCenter;',
    '  float wave = cos(dt * 18.5) * exp(-abs(dt) * 4.8);',
    '  float env = u_bell * u_r2;',
    '  float imp = env * wave;',
    '  float rx = 0.038 * imp;',
    '  float ry = -0.052 * env * sin(dt * 23.0) * exp(-abs(dt) * 4.2);',
    '  float rz = 0.044 * imp;',
    '  float asp = max(u_res.x, 1.0) / max(u_res.y, 1.0);',
    '  vec2 p = (uv - 0.5) * vec2(asp, 1.0);',
    '  float focal = 1.65;',
    '  vec3 ray = vec3(p, focal);',
    '  // Inverse Euler R^T = Rx(-rx) * Ry(-ry) * Rz(-rz)',
    '  float cz = cos(-rz), sz = sin(-rz);',
    '  ray.xy = vec2(cz * ray.x - sz * ray.y, sz * ray.x + cz * ray.y);',
    '  float cy = cos(-ry), sy = sin(-ry);',
    '  ray.xz = vec2(cy * ray.x + sy * ray.z, -sy * ray.x + cy * ray.z);',
    '  float cx = cos(-rx), sx = sin(-rx);',
    '  ray.yz = vec2(cx * ray.y - sx * ray.z, sx * ray.y + cx * ray.z);',
    '  vec2 proj = ray.xy * (focal / max(ray.z, 0.25));',
    '  proj += vec2(0.026 * imp, -0.019 * env * cos(dt * 22.0) * exp(-abs(dt) * 4.5));',
    '  float overscan = 1.0 + 0.095 * env;',
    '  vec2 outUV = (proj / overscan) / vec2(asp, 1.0) + 0.5;',
    '  return mirrorUV(outUV);',
    '}',
    ''
  ].join('\n');

  var SHADER_BODIES = {
    // 1. bright: Luma-First Reflection (levelsLow 0.20..0.80, continuous Shot A motion, warm white [1.0, 0.98, 0.96] halation)
    bright: [
      'void main() {',
      '  if (u_holdRaw > 0.5 || u_m <= 1e-5) {',
      '    fragColor = vec4(fetchRawCut(v_uv, u_progress), 1.0);',
      '    return;',
      '  }',
      '  vec2 uv = applyCameraShake(v_uv);',
      '  float ts = sampleTime();',
      '  float soft = mix(0.08, 0.42, u_softness / 100.0);',
      '  float glowK = (u_edgeGlow / 100.0) * u_mr;',
      '  float ca = (u_chroma / 100.0) * 0.014 * u_r2 * u_bell;',
      '',
      '  // Shot A maintains continuous forward glide right through incoming reflections',
      '  vec2 uvPushA = (uv - 0.5) / (1.0 + 0.034 * u_r2 * u_shaped) + 0.5;',
      '  vec2 uvGlideB = (uv - 0.5) * (1.0 + 0.028 * u_r2 * (1.0 - u_shaped)) + 0.5;',
      '  vec3 colA = fetchRawA(uvPushA, ts);',
      '',
      '  // Highlight-weighted subtle chromatic dispersion on incoming reflection',
      '  vec2 radDir = (uv - 0.5);',
      '  vec3 colB;',
      '  colB.r = fetchRawB(mirrorUV(uvGlideB + radDir * ca), ts).r;',
      '  colB.g = fetchRawB(uvGlideB, ts).g;',
      '  colB.b = fetchRawB(mirrorUV(uvGlideB - radDir * ca), ts).b;',
      '',
      '  // Multi-tap optical soft luma halo of Shot B',
      '  vec2 px = (1.5 + 5.5 * (u_softness / 100.0)) / max(u_res, vec2(1.0));',
      '  vec3 haloB = 0.28 * colB',
      '    + 0.18 * fetchRawB(mirrorUV(uvGlideB + vec2(px.x, 0.0)), ts)',
      '    + 0.18 * fetchRawB(mirrorUV(uvGlideB - vec2(px.x, 0.0)), ts)',
      '    + 0.18 * fetchRawB(mirrorUV(uvGlideB + vec2(0.0, px.y)), ts)',
      '    + 0.18 * fetchRawB(mirrorUV(uvGlideB - vec2(0.0, px.y)), ts);',
      '  float lumaB = mix(luma709(colB), luma709(haloB), 0.45);',
      '',
      '  // Luma-first infiltration window sweeping levelsLow across 0.80 -> 0.20 and completing to 1.0',
      '  float levelsLow = mix(0.80, 0.20, clamp(u_shaped * 1.25, 0.0, 1.0));',
      '  float sweep = mix(-soft, 1.0 + soft, u_shaped);',
      '  float lumaDrive = mix(lumaB, smoothstep(levelsLow - 0.18, min(0.98, levelsLow + 0.28), lumaB), 0.58 * (1.0 - u_shaped));',
      '  float mask = smoothstep(sweep - soft, sweep + soft, 1.0 - lumaDrive);',
      '  float infilt = 1.0 - mask;',
      '  infilt = mix(infilt, u_shaped, smoothstep(0.76, 1.0, u_shaped));',
      '',
      '  // Early specular screen infiltration + seamless full body takeover',
      '  vec3 screened = 1.0 - (1.0 - colA) * (1.0 - colB * infilt);',
      '  vec3 trans = mix(screened, mix(colA, colB, infilt), smoothstep(0.18, 0.78, infilt));',
      '',
      '  // Warm white [1.0, 0.98, 0.96] optical soft halation along active highlight front',
      '  float front = 4.0 * infilt * (1.0 - infilt);',
      '  vec3 warmHalo = vec3(1.0, 0.98, 0.96) * max(haloB, vec3(lumaB)) * front * (0.55 + 0.95 * glowK) * u_bell;',
      '  trans = 1.0 - (1.0 - clamp(trans, 0.0, 1.0)) * (1.0 - clamp(warmHalo, 0.0, 0.92));',
      '',
      '  vec3 rawRef = fetchRawCut(v_uv, u_progress);',
      '  fragColor = vec4(mix(rawRef, clamp(trans, 0.0, 1.0), u_m), 1.0);',
      '}'
    ].join('\n'),

    // 2. flash: Transparent Bloom Flash + Soft-Light + Filmic Highlight Compression (never flat dead-white)
    flash: [
      'void main() {',
      '  if (u_holdRaw > 0.5 || u_m <= 1e-5) {',
      '    fragColor = vec4(fetchRawCut(v_uv, u_progress), 1.0);',
      '    return;',
      '  }',
      '  vec2 uv = applyCameraShake(v_uv);',
      '  float ts = sampleTime();',
      '  float peak = u_bell;',
      '  float flood = peak * peak;',
      '',
      '  // Gentle peripheral lens breathing at flash peak',
      '  vec2 centered = uv - 0.5;',
      '  float r2rad = dot(centered, centered);',
      '  float breath = 1.0 - (0.045 + 0.03 * (u_edgeGlow / 100.0)) * u_r2 * peak * (0.35 + r2rad);',
      '  vec2 uvBreathe = mirrorUV(centered * breath + 0.5);',
      '',
      '  float sw = smoothstep(0.42, 0.58, u_shaped);',
      '  float ca = (u_chroma / 100.0) * 0.015 * u_r2 * peak;',
      '  vec3 baseA = fetchRawA(uvBreathe, ts);',
      '  vec3 baseB = fetchRawB(uvBreathe, ts);',
      '  vec3 base = mix(baseA, baseB, sw);',
      '',
      '  // 8 opposite golden-angle spiral pairs (16 taps) multi-scale Gaussian soft-light bloom',
      '  float spread = (0.045 + 0.16 * (u_softness / 100.0)) * peak * (0.35 + 0.65 * u_r);',
      '  float asp = max(u_res.x, 1.0) / max(u_res.y, 1.0);',
      '  float spin = 6.2831853 * ign(gl_FragCoord.xy);',
      '  vec3 bloom = vec3(0.0);',
      '  vec3 softBase = vec3(0.0);',
      '  float wSum = 0.0;',
      '  float knee = mix(0.52, 0.12, flood);',
      '  for (int i = 0; i < 8; i++) {',
      '    float s = (float(i) + 0.5) / 8.0;',
      '    float rad = spread * s * s;',
      '    float ang = float(i) * 2.3999632 + spin;',
      '    vec2 off = rad * vec2(cos(ang) / asp, sin(ang));',
      '    vec2 p0 = mirrorUV(uvBreathe + off);',
      '    vec2 p1 = mirrorUV(uvBreathe - off);',
      '    vec3 c0 = mix(fetchRawA(p0, ts), fetchRawB(p0, ts), sw);',
      '    vec3 c1 = mix(fetchRawA(p1, ts), fetchRawB(p1, ts), sw);',
      '    if (ca > 1e-5) {',
      '      c0.r = mix(fetchRawA(mirrorUV(p0 + off * 0.22), ts).r, fetchRawB(mirrorUV(p0 + off * 0.22), ts).r, sw);',
      '      c1.b = mix(fetchRawA(mirrorUV(p1 - off * 0.22), ts).b, fetchRawB(mirrorUV(p1 - off * 0.22), ts).b, sw);',
      '    }',
      '    float g0 = smoothstep(knee, 0.98, luma709(c0));',
      '    float g1 = smoothstep(knee, 0.98, luma709(c1));',
      '    float w = exp(-2.2 * s * s);',
      '    vec3 tint = mix(vec3(1.0, 0.99, 0.97), vec3(0.98, 0.90, 0.78), s * 0.65);',
      '    bloom += w * tint * (c0 * (0.35 + 0.85 * g0) + c1 * (0.35 + 0.85 * g1));',
      '    softBase += w * (c0 + c1);',
      '    wSum += 2.0 * w;',
      '  }',
      '  bloom /= max(wSum, 1e-4);',
      '  softBase /= max(wSum, 1e-4);',
      '',
      '  // Blend softened optical mist at peak + HDR exposure lift',
      '  vec3 mistBase = mix(base, softBase, 0.52 * flood * u_mr);',
      '  float flashGain = (1.15 + 1.85 * (u_edgeGlow / 100.0)) * peak * (1.0 + 1.45 * flood) * u_mr;',
      '  vec3 hdr = mistBase * (1.0 + 0.55 * flashGain) + bloom * (1.45 * flashGain);',
      '',
      '  // Filmic exponential + ACES-inspired highlight shoulder compression (preserves highlight texture!)',
      '  vec3 filmicExp = 1.0 - exp(-hdr * 1.08);',
      '  vec3 aces = (hdr * (2.51 * hdr + 0.03)) / (hdr * (2.43 * hdr + 0.59) + 0.14);',
      '  vec3 filmic = mix(filmicExp, clamp(aces, 0.0, 1.0), 0.42);',
      '  vec3 trans = mix(base, filmic, clamp(peak * 1.25, 0.0, 1.0));',
      '',
      '  vec3 rawRef = fetchRawCut(v_uv, u_progress);',
      '  fragColor = vec4(mix(rawRef, clamp(trans, 0.0, 1.0), u_m), 1.0);',
      '}'
    ].join('\n'),

    // 3. rgb: Dual-LIGHTEN Sibling Spatial Chromatic Separation + Optics Compensation Barrel Edge Dispersion
    rgb: [
      'vec2 opticsBarrel(vec2 uv, float k) {',
      '  vec2 d = uv - 0.5;',
      '  float r2 = dot(d, d);',
      '  return mirrorUV(0.5 + d * (1.0 + k * r2));',
      '}',
      '',
      'vec3 fetchBlendedAB(vec2 uv, float ts, float mixT) {',
      '  return mix(fetchRawA(uv, ts), fetchRawB(uv, ts), mixT);',
      '}',
      '',
      'void main() {',
      '  if (u_holdRaw > 0.5 || u_m <= 1e-5) {',
      '    fragColor = vec4(fetchRawCut(v_uv, u_progress), 1.0);',
      '    return;',
      '  }',
      '  vec2 uv = applyCameraShake(v_uv);',
      '  float ts = sampleTime();',
      '  float env = u_bell * u_r2;',
      '  float chromaK = 0.25 + 1.15 * (u_chroma / 100.0);',
      '  float softK = 0.25 + 0.95 * (u_softness / 100.0);',
      '',
      '  // Center stays sharp; periphery develops rich film-lens radial tension',
      '  vec2 centered = uv - 0.5;',
      '  float rad = length(centered * vec2(max(u_res.x / max(u_res.y, 1.0), 1.0), 1.0));',
      '  float edgeTension = smoothstep(0.08, 0.88, rad);',
      '  float barrelK = -0.18 * env * chromaK;',
      '  vec2 uvBase = opticsBarrel(uv, barrelK * 0.45);',
      '',
      '  // Staggered red-leads / cyan-trails timing across the cut',
      '  float mixCenter = smoothstep(0.32, 0.68, u_shaped);',
      '  float mixRed = smoothstep(0.24, 0.62, u_shaped);',
      '  float mixBlue = smoothstep(0.38, 0.76, u_shaped);',
      '',
      '  // Motion tangent vector + radial lens dispersion vector (mirrored opposite on R and B siblings)',
      '  vec2 motionVec = vec2(0.036, -0.011) * env * chromaK;',
      '  vec2 radialVec = centered * (0.085 * edgeTension * env * chromaK);',
      '  vec2 shift = motionVec + radialVec;',
      '',
      '  vec3 centerCol = fetchBlendedAB(uvBase, ts, mixCenter);',
      '',
      '  // 5-tap directional shutter filter along sibling displacement vectors (zero black borders via mirrorUV)',
      '  vec3 sibWarm = vec3(0.0);',
      '  vec3 sibCool = vec3(0.0);',
      '  for (int i = -2; i <= 2; i++) {',
      '    float fi = float(i) * 0.24 * softK;',
      '    vec2 uvR = opticsBarrel(mirrorUV(uv + shift * (1.0 + fi)), barrelK * 0.85);',
      '    vec2 uvB = opticsBarrel(mirrorUV(uv - shift * (1.0 + fi)), barrelK * 0.12);',
      '    sibWarm += fetchBlendedAB(uvR, ts, mixRed) * 0.2;',
      '    sibCool += fetchBlendedAB(uvB, ts, mixBlue) * 0.2;',
      '  }',
      '',
      '  // Exact Dove Dual-Sibling LIGHTEN (max in linear space) preserving crisp core contrast',
      '  vec3 linCenter = pow(max(centerCol, vec3(1e-6)), vec3(2.2));',
      '  vec3 linWarm = pow(max(sibWarm, vec3(1e-6)), vec3(2.2)) * vec3(1.06, 0.28, 0.04);',
      '  vec3 linCool = pow(max(sibCool, vec3(1e-6)), vec3(2.2)) * vec3(0.03, 0.78, 1.08);',
      '',
      '  vec3 dualLighten;',
      '  dualLighten.r = max(linCenter.r, linWarm.r);',
      '  dualLighten.g = max(linCenter.g * (1.0 - 0.14 * u_bell * u_mr), linWarm.g + linCool.g * 0.78);',
      '  dualLighten.b = max(linCenter.b, linCool.b);',
      '',
      '  // Prism edge glow highlight boost',
      '  float glowBoost = (u_edgeGlow / 100.0) * u_bell * u_mr * edgeTension;',
      '  dualLighten += (linWarm + linCool) * (0.32 * glowBoost);',
      '  vec3 outSrgb = pow(clamp(dualLighten, 1e-6, 1.0), vec3(1.0 / 2.2));',
      '  vec3 trans = mix(centerCol, outSrgb, clamp(u_bell * (0.55 + 0.75 * chromaK), 0.0, 1.0));',
      '',
      '  vec3 rawRef = fetchRawCut(v_uv, u_progress);',
      '  fragColor = vec4(mix(rawRef, clamp(trans, 0.0, 1.0), u_m), 1.0);',
      '}'
    ].join('\n'),

    // 4. gradwipe: 7-Channel Content-Aware Organic Gradient Wipe + Champagne Gold #f2d3a4 EdgeFront
    gradwipe: [
      'float sobelEdge(vec2 uv, float ts) {',
      '  vec2 d = 1.6 / max(u_res, vec2(1.0));',
      '  float tl = 0.5 * (luma709(fetchRawA(mirrorUV(uv + vec2(-d.x, -d.y)), ts)) + luma709(fetchRawB(mirrorUV(uv + vec2(-d.x, -d.y)), ts)));',
      '  float tc = 0.5 * (luma709(fetchRawA(mirrorUV(uv + vec2( 0.0, -d.y)), ts)) + luma709(fetchRawB(mirrorUV(uv + vec2( 0.0, -d.y)), ts)));',
      '  float tr = 0.5 * (luma709(fetchRawA(mirrorUV(uv + vec2( d.x, -d.y)), ts)) + luma709(fetchRawB(mirrorUV(uv + vec2( d.x, -d.y)), ts)));',
      '  float ml = 0.5 * (luma709(fetchRawA(mirrorUV(uv + vec2(-d.x,  0.0)), ts)) + luma709(fetchRawB(mirrorUV(uv + vec2(-d.x,  0.0)), ts)));',
      '  float mr = 0.5 * (luma709(fetchRawA(mirrorUV(uv + vec2( d.x,  0.0)), ts)) + luma709(fetchRawB(mirrorUV(uv + vec2( d.x,  0.0)), ts)));',
      '  float bl = 0.5 * (luma709(fetchRawA(mirrorUV(uv + vec2(-d.x,  d.y)), ts)) + luma709(fetchRawB(mirrorUV(uv + vec2(-d.x,  d.y)), ts)));',
      '  float bc = 0.5 * (luma709(fetchRawA(mirrorUV(uv + vec2( 0.0,  d.y)), ts)) + luma709(fetchRawB(mirrorUV(uv + vec2( 0.0,  d.y)), ts)));',
      '  float br = 0.5 * (luma709(fetchRawA(mirrorUV(uv + vec2( d.x,  d.y)), ts)) + luma709(fetchRawB(mirrorUV(uv + vec2( d.x,  d.y)), ts)));',
      '  float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);',
      '  float gy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);',
      '  return clamp(length(vec2(gx, gy)) * 1.45, 0.0, 1.0);',
      '}',
      '',
      'void main() {',
      '  if (u_holdRaw > 0.5 || u_m <= 1e-5) {',
      '    fragColor = vec4(fetchRawCut(v_uv, u_progress), 1.0);',
      '    return;',
      '  }',
      '  vec2 uv = applyCameraShake(v_uv);',
      '  float ts = sampleTime();',
      '  vec3 colA = fetchRawA(uv, ts);',
      '  vec3 colB = fetchRawB(uv, ts);',
      '',
      '  // 7-Channel Content-Aware Organic Gradient Map synthesis',
      '  float ch1_lumaB = 1.0 - luma709(colB);',
      '  float ch2_darkA = luma709(colA);',
      '  float ch3_sim = clamp(length(colA - colB) * 0.82, 0.0, 1.0);',
      '  float ch4_sobel = sobelEdge(uv, ts);',
      '  float ch5_sweep = clamp(0.62 * uv.x + 0.38 * (1.0 - uv.y), 0.0, 1.0);',
      '  float asp = max(u_res.x, 1.0) / max(u_res.y, 1.0);',
      '  vec2 np = (uv - 0.5) * vec2(asp, 1.0) * 3.2;',
      '  vec2 warp = vec2(fbm2(np + vec2(2.3, 5.1)), fbm2(np + vec2(8.7, 1.9)));',
      '  float ch6_warp1 = 0.5 + 0.5 * fbm2(np * 1.35 + warp * 1.15);',
      '  float ch7_warp2 = 0.5 + 0.5 * noiseD(np * 3.1 - warp * 1.6).x;',
      '',
      '  float G = clamp(',
      '    0.24 * ch1_lumaB +',
      '    0.10 * ch2_darkA +',
      '    0.12 * ch3_sim +',
      '    0.16 * (1.0 - ch4_sobel * 0.72) +',
      '    0.18 * ch5_sweep +',
      '    0.13 * ch6_warp1 +',
      '    0.07 * ch7_warp2,',
      '    0.0, 1.0',
      '  );',
      '',
      '  // Dual intersecting wipe bands: EdgeLead * EdgeTrail -> Champagne Warm Gold #f2d3a4 EdgeFront',
      '  float softW = mix(0.032, 0.24, u_softness / 100.0);',
      '  float sweep = mix(-softW * 1.45, 1.0 + softW * 1.45, u_shaped);',
      '  float edgeLead = smoothstep(G - softW * 1.35, G + softW * 0.12, sweep);',
      '  float edgeTrail = 1.0 - smoothstep(G - softW * 0.12, G + softW * 1.35, sweep);',
      '  float wipeMask = smoothstep(G - softW, G + softW, sweep);',
      '',
      '  float edgeFront = clamp(4.0 * edgeLead * edgeTrail, 0.0, 1.0);',
      '  float contourFlame = edgeFront * (0.62 + 0.88 * ch4_sobel);',
      '',
      '  // Subtle refractive chromatic split right across the burning contour front',
      '  float ca = (u_chroma / 100.0) * 0.014 * u_r2 * edgeFront;',
      '  if (ca > 1e-5) {',
      '    colB.r = fetchRawB(mirrorUV(uv + vec2(ca, -ca * 0.5)), ts).r;',
      '    colB.b = fetchRawB(mirrorUV(uv - vec2(ca, -ca * 0.5)), ts).b;',
      '  }',
      '',
      '  vec3 base = mix(colA, colB, wipeMask);',
      '  float glowStrength = (0.35 + 1.35 * (u_edgeGlow / 100.0)) * u_mr * u_bell;',
      '  vec3 champagneGold = vec3(0.949, 0.827, 0.643); // #f2d3a4',
      '  vec3 hotCore = vec3(1.0, 0.965, 0.895);',
      '  vec3 ember = champagneGold * contourFlame * glowStrength + hotCore * pow(max(contourFlame, 1e-6), 2.4) * (0.55 * glowStrength);',
      '  vec3 trans = 1.0 - (1.0 - clamp(base, 0.0, 1.0)) * (1.0 - clamp(ember, 0.0, 0.96));',
      '',
      '  vec3 rawRef = fetchRawCut(v_uv, u_progress);',
      '  fragColor = vec4(mix(rawRef, clamp(trans, 0.0, 1.0), u_m), 1.0);',
      '}'
    ].join('\n'),

    // 5. timeslice: Multi-Band Angled Time-Slice (8 staggered bands, true ±3 frame temporal offset & micro-momentum)
    timeslice: [
      'void main() {',
      '  if (u_holdRaw > 0.5 || u_m <= 1e-5) {',
      '    fragColor = vec4(fetchRawCut(v_uv, u_progress), 1.0);',
      '    return;',
      '  }',
      '  vec2 uv = applyCameraShake(v_uv);',
      '  float ts = sampleTime();',
      '  float asp = max(u_res.x, 1.0) / max(u_res.y, 1.0);',
      '',
      '  // Angled 8-band cinema frame (-19 deg)',
      '  float ang = -0.3316125;',
      '  vec2 dir = vec2(cos(ang), sin(ang));',
      '  vec2 tang = vec2(-dir.y, dir.x);',
      '  vec2 p = (uv - 0.5) * vec2(asp, 1.0);',
      '  float across = dot(p, dir) / (0.5 * (abs(dir.x) * asp + abs(dir.y))) * 0.5 + 0.5;',
      '  float along = dot(p, tang) / 0.85 + 0.5;',
      '',
      '  float numBands = 8.0;',
      '  float bandCoord = clamp(across, 0.0, 0.9999) * numBands;',
      '  float bandIdx = floor(bandCoord);',
      '  float bandFract = fract(bandCoord);',
      '',
      '  // Staggered phase schedule across the 8 slices + alternating direction parity',
      '  float normIdx = bandIdx / (numBands - 1.0);',
      '  float parity = mod(bandIdx, 2.0) * 2.0 - 1.0;',
      '  float stagger = 0.26 * normIdx + 0.07 * (0.5 - 0.5 * parity);',
      '  float localP = clamp((u_shaped * 1.38 - stagger) / 1.05, 0.0, 1.0);',
      '  float sliceBell = sin(PI * localP);',
      '  sliceBell *= sliceBell;',
      '',
      '  // True source-time offset (±3 frames ~ ±0.25 normalized timeline) scaled by Dove m*r law',
      '  float timeOffset = ((normIdx - 0.5) * 0.34 + 0.09 * parity) * u_mr * u_bell;',
      '  float tBandA = clamp(ts + timeOffset, 0.0, 1.0);',
      '  float tBandB = clamp(ts - timeOffset * 0.85, 0.0, 1.0);',
      '',
      '  // Independent per-band tangential micro-momentum slide',
      '  vec2 slideVec = (tang / vec2(asp, 1.0)) * (parity * 0.068 * u_r2 * sliceBell);',
      '  vec2 uvA = mirrorUV(uv + slideVec * localP);',
      '  vec2 uvB = mirrorUV(uv - slideVec * (1.0 - localP));',
      '',
      '  float edgeSoft = mix(0.012, 0.16, u_softness / 100.0);',
      '  float sweepPos = mix(-edgeSoft - 0.04, 1.0 + edgeSoft + 0.04, localP);',
      '  float travelCoord = parity > 0.0 ? along : (1.0 - along);',
      '  float sliceMask = smoothstep(travelCoord - edgeSoft, travelCoord + edgeSoft, sweepPos);',
      '',
      '  float ca = (u_chroma / 100.0) * 0.012 * u_r2 * sliceBell;',
      '  vec3 colA = fetchRawA(uvA, tBandA);',
      '  vec3 colB;',
      '  colB.r = fetchRawB(mirrorUV(uvB + slideVec * (0.28 + ca * 12.0)), tBandB).r;',
      '  colB.g = fetchRawB(uvB, tBandB).g;',
      '  colB.b = fetchRawB(mirrorUV(uvB - slideVec * (0.28 + ca * 12.0)), tBandB).b;',
      '',
      '  vec3 trans = mix(colA, colB, sliceMask);',
      '',
      '  // Crisp optical seam specular glint along slice borders & advancing cut head',
      '  float seamDist = min(bandFract, 1.0 - bandFract);',
      '  float seamLine = (1.0 - smoothstep(0.0, 0.032, seamDist)) * sliceBell;',
      '  float headFront = 4.0 * sliceMask * (1.0 - sliceMask);',
      '  float glint = (seamLine * 0.42 + headFront * 0.68) * (u_edgeGlow / 100.0) * u_mr;',
      '  trans += vec3(0.95, 0.85, 0.68) * glint * 0.62;',
      '',
      '  vec3 rawRef = fetchRawCut(v_uv, u_progress);',
      '  fragColor = vec4(mix(rawRef, clamp(trans, 0.0, 1.0), u_m), 1.0);',
      '}'
    ].join('\n'),

    // 6. liquid: 2D Divergence-Free Curl Noise Fluid Advection & Anisotropic Refractive Specular Sheen
    liquid: [
      '// Analytic 2-octave divergence-free curl field + streamfunction gradient for surface normals',
      'vec4 curlField(vec2 p, float phase) {',
      '  vec3 n1 = noiseD(p * 2.15 + vec2(phase * 0.65, -phase * 0.42));',
      '  mat2 rot = mat2(1.6, 1.2, -1.2, 1.6);',
      '  vec3 n2 = noiseD(rot * p * 2.15 + vec2(-phase * 0.85 + 7.3, phase * 0.55 + 3.1));',
      '  vec2 d2 = transpose(rot) * n2.yz;',
      '  vec2 gradPsi = n1.yz + 0.48 * d2;',
      '  vec2 curl = vec2(gradPsi.y, -gradPsi.x);',
      '  float psi = n1.x + 0.48 * n2.x;',
      '  return vec4(curl, gradPsi * (0.8 + 0.2 * psi));',
      '}',
      '',
      'void main() {',
      '  if (u_holdRaw > 0.5 || u_m <= 1e-5) {',
      '    fragColor = vec4(fetchRawCut(v_uv, u_progress), 1.0);',
      '    return;',
      '  }',
      '  vec2 uv = applyCameraShake(v_uv);',
      '  float ts = sampleTime();',
      '  float asp = max(u_res.x, 1.0) / max(u_res.y, 1.0);',
      '  float scale = mix(1.45, 0.78, u_softness / 100.0);',
      '  vec2 p = (uv - 0.5) * vec2(asp, 1.0) * scale;',
      '',
      '  vec4 cf = curlField(p, u_shaped * 1.4);',
      '  vec2 vel = cf.xy / vec2(asp, 1.0);',
      '  float amp = (0.095 + 0.065 * (u_softness / 100.0)) * u_r2 * u_bell;',
      '',
      '  // Semi-Lagrangian forward/backward fluid advection',
      '  vec2 advA = vel * (amp * (0.45 + 1.15 * u_shaped));',
      '  vec2 advB = -vel * (amp * (0.45 + 1.15 * (1.0 - u_shaped)));',
      '  float refrCA = (u_chroma / 100.0) * 0.22;',
      '',
      '  vec3 colA;',
      '  colA.r = fetchRawA(mirrorUV(uv + advA * (1.0 + refrCA)), ts).r;',
      '  colA.g = fetchRawA(mirrorUV(uv + advA), ts).g;',
      '  colA.b = fetchRawA(mirrorUV(uv + advA * (1.0 - refrCA)), ts).b;',
      '',
      '  vec3 colB;',
      '  colB.r = fetchRawB(mirrorUV(uv + advB * (1.0 + refrCA)), ts).r;',
      '  colB.g = fetchRawB(mirrorUV(uv + advB), ts).g;',
      '  colB.b = fetchRawB(mirrorUV(uv + advB * (1.0 - refrCA)), ts).b;',
      '',
      '  // Fluid organic phase blend modulated by curl stream crest',
      '  float streamBias = clamp(0.5 + 0.28 * cf.z, 0.1, 0.9);',
      '  float softMix = mix(0.14, 0.36, u_softness / 100.0);',
      '  float fluidMix = smoothstep(streamBias - softMix, streamBias + softMix, u_shaped);',
      '  vec3 base = mix(colA, colB, fluidMix);',
      '',
      '  // Satin liquid surface normal & Fresnel refractive specular highlight',
      '  vec3 N = normalize(vec3(-cf.zw * (0.55 * u_bell * u_mr), 1.0));',
      '  vec3 L = normalize(vec3(-0.42, 0.58, 0.70));',
      '  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));',
      '  float spec = pow(max(dot(N, H), 1e-6), 26.0);',
      '  float sheen = pow(max(dot(N, H), 1e-6), 6.0) * 0.22;',
      '  float glowK = (u_edgeGlow / 100.0) * u_mr * u_bell;',
      '  vec3 specTint = mix(vec3(0.96, 0.95, 0.94), vec3(0.949, 0.827, 0.643), 0.55);',
      '  vec3 trans = base + specTint * (spec * 0.85 + sheen) * glowK;',
      '',
      '  vec3 rawRef = fetchRawCut(v_uv, u_progress);',
      '  fragColor = vec4(mix(rawRef, clamp(trans, 0.0, 1.0), u_m), 1.0);',
      '}'
    ].join('\n'),

    // 7. impact: 3D Camera Punch-Zoom + Elastic Spring-Back + Cut Micro-Roll + 16-Tap Radial Motion Blur
    impact: [
      'vec2 rot2D(vec2 p, float a) {',
      '  float c = cos(a), s = sin(a);',
      '  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);',
      '}',
      '',
      'vec3 fetchImpactFrame(vec2 uv, float ts) {',
      '  float asp = max(u_res.x, 1.0) / max(u_res.y, 1.0);',
      '  float dt = u_shaped - 0.5;',
      '  // Pendulum micro-roll + cut-point kinetic thump',
      '  float roll = 0.068 * u_r2 * u_bell * sin(dt * 9.0);',
      '  vec2 thump = vec2(0.014, -0.010) * u_r2 * u_bell * cos(dt * 16.0) * exp(-abs(dt) * 3.5);',
      '',
      '  vec2 p = (uv - 0.5) * vec2(asp, 1.0);',
      '  p = rot2D(p, roll) + thump;',
      '  vec2 baseUV = p / vec2(asp, 1.0) + 0.5;',
      '',
      '  // C2 punch-in on Shot A + elastic spring-back landing on Shot B',
      '  float zoomA = 1.0 + 0.62 * u_r2 * pow(max(u_shaped, 1e-6), 1.65);',
      '  float rem = 1.0 - u_shaped;',
      '  float springB = 1.0 - 0.30 * u_r2 * rem * cos((1.0 - rem) * 4.4);',
      '  vec2 uvA = mirrorUV((baseUV - 0.5) / zoomA + 0.5);',
      '  vec2 uvB = mirrorUV((baseUV - 0.5) / max(springB, 0.45) + 0.5);',
      '',
      '  float cutMix = smoothstep(0.41, 0.59, u_shaped);',
      '  return mix(fetchRawA(uvA, ts), fetchRawB(uvB, ts), cutMix);',
      '}',
      '',
      'void main() {',
      '  if (u_holdRaw > 0.5 || u_m <= 1e-5) {',
      '    fragColor = vec4(fetchRawCut(v_uv, u_progress), 1.0);',
      '    return;',
      '  }',
      '  vec2 uv = applyCameraShake(v_uv);',
      '  float ts = sampleTime();',
      '',
      '  // 16-tap IGN-jittered high-quality radial shutter motion blur',
      '  vec2 center = vec2(0.5, 0.5);',
      '  vec2 toCenter = center - uv;',
      '  float blurAmt = (0.14 + 0.24 * (u_softness / 100.0)) * u_bell * u_r2;',
      '  float ca = (u_chroma / 100.0) * 0.024 * u_bell * u_r2;',
      '  float jitter = ign(gl_FragCoord.xy);',
      '',
      '  vec3 acc = vec3(0.0);',
      '  float wTotal = 0.0;',
      '  for (int i = 0; i < 16; i++) {',
      '    float pct = (float(i) + jitter) / 16.0;',
      '    float w = 1.0 - 0.55 * pct;',
      '    vec2 sampleUV = mirrorUV(uv + toCenter * (pct * blurAmt));',
      '    vec3 tap = fetchImpactFrame(sampleUV, ts);',
      '    if (ca > 1e-5 && (i == 2 || i == 7 || i == 12)) {',
      '      tap.r = fetchImpactFrame(mirrorUV(sampleUV + toCenter * ca), ts).r;',
      '      tap.b = fetchImpactFrame(mirrorUV(sampleUV - toCenter * ca), ts).b;',
      '    }',
      '    acc += tap * w;',
      '    wTotal += w;',
      '  }',
      '  vec3 trans = acc / max(wTotal, 1e-4);',
      '',
      '  // Subtle kinetic exposure punch at impact apex',
      '  float punchGlow = (u_edgeGlow / 100.0) * u_bell * u_bell * u_mr;',
      '  vec3 hi = max(trans - vec3(0.45), vec3(0.0));',
      '  trans = clamp(trans * (1.0 + 0.16 * punchGlow) + hi * (0.55 * punchGlow), 0.0, 1.0);',
      '',
      '  vec3 rawRef = fetchRawCut(v_uv, u_progress);',
      '  fragColor = vec4(mix(rawRef, trans, u_m), 1.0);',
      '}'
    ].join('\n'),

    // 8. dollyZoom: Hitchcock Vertigo Depth-Parallax Zoom (Z(t)/f(t) = Z0/f0 foreground lock + shallow DoF bokeh)
    dollyZoom: [
      'float readSmoothDepth(vec2 uv) {',
      '  vec2 cuv = mirrorUV(coverUV(uv, u_texSizeA));',
      '  vec2 px = 2.0 / max(u_res, vec2(1.0));',
      '  float d = 0.40 * texture(u_texDepth, cuv).r',
      '          + 0.15 * texture(u_texDepth, mirrorUV(cuv + vec2(px.x, 0.0))).r',
      '          + 0.15 * texture(u_texDepth, mirrorUV(cuv - vec2(px.x, 0.0))).r',
      '          + 0.15 * texture(u_texDepth, mirrorUV(cuv + vec2(0.0, px.y))).r',
      '          + 0.15 * texture(u_texDepth, mirrorUV(cuv - vec2(0.0, px.y))).r;',
      '  return clamp(d, 0.0, 1.0);',
      '}',
      '',
      '// Iterative depth-parallax ray refinement so foreground subject plane zLock stays locked & tear-free',
      'vec2 vertigoUV(vec2 uv, float vertigoAmt, out float outDepth) {',
      '  float zLock = 0.82;',
      '  vec2 center = vec2(0.46, 0.52);',
      '  vec2 delta = uv - center;',
      '  float d = readSmoothDepth(uv);',
      '  for (int k = 0; k < 3; k++) {',
      '    float fovScale = clamp(1.0 + vertigoAmt * (zLock - d), 0.52, 1.85);',
      '    vec2 testUV = mirrorUV(center + delta * fovScale);',
      '    d = max(d * 0.35, readSmoothDepth(testUV));',
      '  }',
      '  outDepth = d;',
      '  float finalScale = clamp(1.0 + vertigoAmt * (zLock - d), 0.52, 1.85);',
      '  return mirrorUV(center + delta * finalScale);',
      '}',
      '',
      'void main() {',
      '  if (u_holdRaw > 0.5 || u_m <= 1e-5) {',
      '    fragColor = vec4(fetchRawCut(v_uv, u_progress), 1.0);',
      '    return;',
      '  }',
      '  vec2 uv = applyCameraShake(v_uv);',
      '  float ts = sampleTime();',
      '  float zLock = 0.82;',
      '',
      '  // Reverse FOV perspective stretch: background expands/compresses dramatically while zLock subject holds size',
      '  float vertigoA = -0.62 * u_r2 * u_shaped;',
      '  float vertigoB =  0.62 * u_r2 * (1.0 - u_shaped);',
      '  float depthA = 0.5;',
      '  float depthB = 0.5;',
      '  vec2 uvA = vertigoUV(uv, vertigoA, depthA);',
      '  vec2 uvB = vertigoUV(uv, vertigoB, depthB);',
      '',
      '  float mixAB = smoothstep(0.30, 0.70, u_shaped);',
      '  float depth = mix(depthA, depthB, mixAB);',
      '  float defocus = clamp(abs(zLock - depth) * 1.35, 0.0, 1.0);',
      '',
      '  // 8-tap golden-angle shallow Depth-of-Field bokeh disc blur on far planes',
      '  float coc = defocus * (0.004 + 0.020 * (u_softness / 100.0)) * (0.35 + 0.65 * u_bell) * u_r;',
      '  float asp = max(u_res.x, 1.0) / max(u_res.y, 1.0);',
      '  float ca = (u_chroma / 100.0) * 0.011 * defocus * u_r2 * u_bell;',
      '  float spin = 6.2831853 * ign(gl_FragCoord.xy);',
      '',
      '  vec3 sumA = fetchRawA(uvA, ts);',
      '  vec3 sumB = fetchRawB(uvB, ts);',
      '  float wSum = 1.0;',
      '  for (int i = 0; i < 8; i++) {',
      '    float rad = coc * sqrt((float(i) + 0.5) / 8.0);',
      '    float ang = float(i) * 2.3999632 + spin;',
      '    vec2 off = rad * vec2(cos(ang) / asp, sin(ang));',
      '    sumA += fetchRawA(mirrorUV(uvA + off), ts);',
      '    sumB += fetchRawB(mirrorUV(uvB + off), ts);',
      '    wSum += 1.0;',
      '  }',
      '  vec3 colA = sumA / wSum;',
      '  vec3 colB = sumB / wSum;',
      '',
      '  // Axial longitudinal chromatic fringe on out-of-focus background highlights',
      '  if (ca > 1e-5) {',
      '    vec2 radDir = uv - vec2(0.46, 0.52);',
      '    colA.r = mix(colA.r, fetchRawA(mirrorUV(uvA + radDir * ca), ts).r, 0.65);',
      '    colB.b = mix(colB.b, fetchRawB(mirrorUV(uvB - radDir * ca), ts).b, 0.65);',
      '  }',
      '',
      '  vec3 trans = mix(colA, colB, mixAB);',
      '',
      '  // Subtle depth-separation rim atmosphere between locked foreground & stretching background',
      '  float fgRim = smoothstep(0.55, 0.85, depth) * (1.0 - smoothstep(0.85, 0.98, depth));',
      '  float rimGlow = fgRim * (u_edgeGlow / 100.0) * u_bell * u_mr;',
      '  trans += vec3(0.95, 0.86, 0.72) * rimGlow * 0.24;',
      '',
      '  vec3 rawRef = fetchRawCut(v_uv, u_progress);',
      '  fragColor = vec4(mix(rawRef, clamp(trans, 0.0, 1.0), u_m), 1.0);',
      '}'
    ].join('\n')
  };

  var UNIFORM_NAMES = [
    'u_texA',
    'u_texB',
    'u_texDepth',
    'u_res',
    'u_texSizeA',
    'u_texSizeB',
    'u_progress',
    'u_shaped',
    'u_bell',
    'u_m',
    'u_r',
    'u_mr',
    'u_r2',
    'u_softness',
    'u_edgeGlow',
    'u_chroma',
    'u_shake',
    'u_beatSnap',
    'u_holdRaw'
  ];

  function compileGLShader(gl, type, source, label) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      var info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
      gl.deleteShader(shader);
      throw new Error('[DoveWebGLCinema] ' + label + ' compile error: ' + info);
    }
    return shader;
  }

  function createGLTexture(gl, sourceEl) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceEl);
    return tex;
  }

  function updateGLTexture(gl, tex, sourceEl) {
    if (!gl || !tex || gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceEl);
  }

  /* ------------------------------------------------------------------------
   * High-FPS Canvas 2D Real-Time Transition Fallback Renderer
   * Guarantees 100% non-empty rendering & 0 errors if WebGL2 is unavailable
   * ------------------------------------------------------------------------ */
  function createCanvas2DBackend(canvas, mediaStore) {
    var ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;

    function drawCover(img, W, H, scale, dx, dy, rotRad) {
      var iw = img.naturalWidth || img.width || 960;
      var ih = img.naturalHeight || img.height || 540;
      var baseScale = Math.max(W / iw, H / ih) * scale;
      var dw = iw * baseScale;
      var dh = ih * baseScale;
      ctx.save();
      ctx.translate(W * 0.5 + dx, H * 0.5 + dy);
      if (rotRad) ctx.rotate(rotRad);
      ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
      ctx.restore();
    }

    function render(effectId, kin, params) {
      var W = canvas.width || 1280;
      var H = canvas.height || 720;
      var imgA = mediaStore.plateA;
      var imgB = mediaStore.plateB;
      var t = kin.t;
      var u = kin.shaped;
      var bell = kin.bell;
      var m = kin.m;
      var r2 = kin.r2;

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1.0;

      // Exact raw cut when holdRaw or intensity === 0
      if (params.holdRaw || m <= 1e-5) {
        if (t < 0.5) {
          drawCover(imgA, W, H, 1.0 + 0.052 * t, W * (0.012 - 0.024 * t), 0, 0);
        } else {
          drawCover(imgB, W, H, 1.048 - 0.048 * t, W * (0.014 - 0.014 * t), 0, 0);
        }
        return;
      }

      var ts = t + (u - t) * kin.mr;
      var shakeDx = 0;
      var shakeDy = 0;
      var shakeRot = 0;
      var overscan = 1.0;
      if (params.shake && r2 > 0) {
        var dt = t - 0.5;
        var wave = Math.cos(dt * 18.5) * Math.exp(-Math.abs(dt) * 4.8);
        var env = bell * r2;
        shakeDx = W * 0.024 * env * wave;
        shakeDy = -H * 0.018 * env * Math.cos(dt * 22.0) * Math.exp(-Math.abs(dt) * 4.5);
        shakeRot = 0.04 * env * wave;
        overscan = 1.09 * env + (1.0 - env);
      }

      var scA = (1.0 + 0.052 * ts) * overscan;
      var scB = (1.048 - 0.048 * ts) * overscan;

      if (effectId === 'timeslice') {
        var bands = 8;
        var bh = H / bands;
        for (var bi = 0; bi < bands; bi++) {
          var stagger = 0.28 * (bi / (bands - 1));
          var lp = clamp((u * 1.35 - stagger), 0, 1);
          var parity = (bi % 2 === 0) ? 1 : -1;
          var slide = parity * W * 0.045 * r2 * Math.sin(Math.PI * lp);
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, bi * bh - 0.5, W, bh + 1);
          ctx.clip();
          drawCover(imgA, W, H, scA, shakeDx + slide * lp, shakeDy, shakeRot);
          ctx.globalAlpha = lp * m + (t >= 0.5 ? 1 - m : 0);
          drawCover(imgB, W, H, scB, shakeDx - slide * (1 - lp), shakeDy, shakeRot);
          ctx.restore();
        }
      } else if (effectId === 'impact') {
        var zoomA = scA * (1.0 + 0.45 * r2 * u * u);
        var zoomB = scB * (1.0 + 0.25 * r2 * (1 - u));
        var roll = shakeRot + 0.05 * r2 * bell * Math.sin((u - 0.5) * 8);
        drawCover(imgA, W, H, zoomA, shakeDx, shakeDy, roll);
        ctx.globalAlpha = clamp(u, 0, 1);
        drawCover(imgB, W, H, zoomB, shakeDx, shakeDy, roll);
        ctx.globalAlpha = 1.0;
      } else if (effectId === 'dollyZoom') {
        // Background stretches widely while central foreground window stays anchored
        var bgStretchA = scA * (1.0 + 0.34 * r2 * u);
        var bgStretchB = scB * (1.0 + 0.34 * r2 * (1 - u));
        drawCover(imgA, W, H, bgStretchA, shakeDx, shakeDy, shakeRot);
        ctx.globalAlpha = u;
        drawCover(imgB, W, H, bgStretchB, shakeDx, shakeDy, shakeRot);
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(W * 0.42, H * 0.62, W * 0.26, H * 0.34, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalAlpha = 1 - u;
        drawCover(imgA, W, H, scA, shakeDx, shakeDy, shakeRot);
        ctx.globalAlpha = u;
        drawCover(imgB, W, H, scB, shakeDx, shakeDy, shakeRot);
        ctx.restore();
        ctx.globalAlpha = 1.0;
      } else {
        drawCover(imgA, W, H, scA * (1 + 0.025 * r2 * bell), shakeDx, shakeDy, shakeRot);
        ctx.globalAlpha = u;
        drawCover(imgB, W, H, scB, shakeDx, shakeDy, shakeRot);
        ctx.globalAlpha = 1.0;
      }

      if (effectId === 'rgb') {
        var shift = W * 0.022 * (0.3 + params.chroma / 100) * bell * r2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighten';
        ctx.globalAlpha = clamp(0.65 * bell * m, 0, 0.85);
        drawCover(imgB, W, H, scB * 1.02, shakeDx + shift, shakeDy, shakeRot);
        drawCover(imgA, W, H, scA * 1.02, shakeDx - shift, shakeDy, shakeRot);
        ctx.restore();
      } else if (effectId === 'flash' || effectId === 'bright') {
        var glowAlpha = clamp((effectId === 'flash' ? 0.72 : 0.36) * bell * kin.mr * (0.5 + params.edgeGlow / 100), 0, 0.88);
        if (glowAlpha > 0.005) {
          var fg = ctx.createRadialGradient(W * 0.56, H * 0.48, W * 0.04, W * 0.52, H * 0.5, W * 0.75);
          fg.addColorStop(0.0, 'rgba(255, 250, 242, ' + glowAlpha.toFixed(3) + ')');
          fg.addColorStop(0.55, 'rgba(242, 211, 164, ' + (glowAlpha * 0.45).toFixed(3) + ')');
          fg.addColorStop(1.0, 'rgba(232, 188, 130, 0)');
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          ctx.fillStyle = fg;
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }
      } else if (effectId === 'gradwipe' || effectId === 'liquid') {
        var bandX = W * u;
        var bw = Math.max(24, W * (0.08 + 0.16 * (params.softness / 100)));
        var wg = ctx.createLinearGradient(bandX - bw, 0, bandX + bw, H * 0.25);
        var ga = clamp(0.62 * bell * kin.mr * (0.4 + params.edgeGlow / 100), 0, 0.85);
        wg.addColorStop(0.0, 'rgba(242, 211, 164, 0)');
        wg.addColorStop(0.5, 'rgba(242, 211, 164, ' + ga.toFixed(3) + ')');
        wg.addColorStop(1.0, 'rgba(242, 211, 164, 0)');
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = wg;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    return {
      render: render,
      destroy: function () {}
    };
  }

  /* ------------------------------------------------------------------------
   * Main Cinema Engine Factory: DoveWebGLCinema.create(canvasEl, options)
   * ------------------------------------------------------------------------ */
  function createCinema(canvasArg, options) {
    var opts = (options && typeof options === 'object') ? options : {};
    var canvas = (typeof canvasArg === 'string')
      ? document.querySelector(canvasArg)
      : canvasArg;

    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new Error('[DoveWebGLCinema] Valid HTMLCanvasElement is required.');
    }

    var currentEffect = resolveEffectId(opts.effect || 'bright');
    var progress = isFiniteNum(opts.progress) ? clamp(opts.progress, 0, 1) : 0.0;
    var params = sanitizeParams({
      intensity: DEFAULT_PARAMS.intensity,
      softness: DEFAULT_PARAMS.softness,
      edgeGlow: DEFAULT_PARAMS.edgeGlow,
      chroma: DEFAULT_PARAMS.chroma,
      shake: DEFAULT_PARAMS.shake,
      silkC2: DEFAULT_PARAMS.silkC2,
      beatSnap: DEFAULT_PARAMS.beatSnap,
      holdRaw: DEFAULT_PARAMS.holdRaw
    }, opts.params || opts);

    var onTick = typeof opts.onTick === 'function' ? opts.onTick : null;
    var onReady = typeof opts.onReady === 'function' ? opts.onReady : null;

    var reducedMQ = (typeof window !== 'undefined' && window.matchMedia)
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    var isReducedMotion = function () {
      return Boolean(reducedMQ && reducedMQ.matches);
    };

    var wantsPlaying = opts.playing !== undefined ? Boolean(opts.playing) : !isReducedMotion();
    if (isReducedMotion() && opts.progress === undefined) {
      progress = 0.5; // Showcase peak frame when reduced-motion disables auto-play
    }

    var inView = true;
    var docVisible = typeof document !== 'undefined' ? !document.hidden : true;
    var destroyed = false;

    // 1. Immediate Procedural Cinema Plates (Zero Blank Frame Guarantee)
    var proc = createProceduralPlates();
    var mediaStore = {
      plateA: proc.plateA,
      plateB: proc.plateB,
      depthMap: proc.depthMap,
      sizeA: [proc.plateA.width, proc.plateA.height],
      sizeB: [proc.plateB.width, proc.plateB.height],
      ready: { plateA: false, plateB: false, depthMap: false }
    };

    // 2. Initialize WebGL2 Backend (with seamless fallback to Canvas 2D)
    var backendName = 'webgl2';
    var gl = null;
    var vao = null;
    var vbo = null;
    var texA = null;
    var texB = null;
    var texDepth = null;
    var programs = Object.create(null);
    var fallback2D = null;

    function initWebGL2() {
      if (opts.forceCanvas2D) return false;
      var contextAttrs = {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      };
      var ctx2 = null;
      try {
        ctx2 = canvas.getContext('webgl2', contextAttrs);
      } catch (_) {
        ctx2 = null;
      }
      if (!ctx2) return false;
      gl = ctx2;

      var vertShader = null;
      try {
        vertShader = compileGLShader(gl, gl.VERTEX_SHADER, VERT_SRC, 'vertex');
        for (var i = 0; i < EFFECT_IDS.length; i++) {
          var id = EFFECT_IDS[i];
          var fragSrc = COMMON_FRAG_HEADER + '\n' + SHADER_BODIES[id];
          var fragShader = compileGLShader(gl, gl.FRAGMENT_SHADER, fragSrc, 'fragment:' + id);
          var prog = gl.createProgram();
          gl.attachShader(prog, vertShader);
          gl.attachShader(prog, fragShader);
          gl.bindAttribLocation(prog, 0, 'a_pos');
          gl.linkProgram(prog);
          gl.deleteShader(fragShader);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
            var linkErr = gl.getProgramInfoLog(prog) || 'Unknown link error';
            gl.deleteProgram(prog);
            throw new Error('[DoveWebGLCinema] link:' + id + ' failed: ' + linkErr);
          }
          var locs = Object.create(null);
          for (var ui = 0; ui < UNIFORM_NAMES.length; ui++) {
            var uName = UNIFORM_NAMES[ui];
            locs[uName] = gl.getUniformLocation(prog, uName);
          }
          programs[id] = { program: prog, locs: locs };
        }
        gl.deleteShader(vertShader);
        vertShader = null;

        vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        // Full-screen oversized triangle: zero diagonal quad seam
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        texA = createGLTexture(gl, mediaStore.plateA);
        texB = createGLTexture(gl, mediaStore.plateB);
        texDepth = createGLTexture(gl, mediaStore.depthMap);
        return true;
      } catch (err) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[DoveWebGLCinema] WebGL2 init fallback to Canvas2D:', err && err.message ? err.message : err);
        }
        if (vertShader) {
          try { gl.deleteShader(vertShader); } catch (_) {}
        }
        cleanupGL();
        return false;
      }
    }

    function cleanupGL() {
      if (!gl) return;
      try {
        var ids = Object.keys(programs);
        for (var i = 0; i < ids.length; i++) {
          if (programs[ids[i]] && programs[ids[i]].program) {
            gl.deleteProgram(programs[ids[i]].program);
          }
        }
        if (texA) gl.deleteTexture(texA);
        if (texB) gl.deleteTexture(texB);
        if (texDepth) gl.deleteTexture(texDepth);
        if (vbo) gl.deleteBuffer(vbo);
        if (vao) gl.deleteVertexArray(vao);
      } catch (_) {}
      programs = Object.create(null);
      texA = texB = texDepth = vbo = vao = null;
      gl = null;
    }

    if (!initWebGL2()) {
      backendName = 'canvas2d';
      fallback2D = createCanvas2DBackend(canvas, mediaStore);
    }

    // 3. Idempotent DPR & ResizeObserver Sizing (Never mutates CSS styles, 0.75px hysteresis prevents feedback loops)
    var lastCssW = 0;
    var lastCssH = 0;
    var lastDpr = 0;

    function syncSize(forceRedraw) {
      if (destroyed) return false;
      var rect = canvas.getBoundingClientRect();
      var cssW = rect.width;
      var cssH = rect.height;
      var dpr = clamp((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 1, MAX_DPR);

      if (cssW < 2 || cssH < 2) {
        // Element is hidden or not laid out yet: keep valid default buffer without oscillating
        if (!canvas.width || !canvas.height) {
          canvas.width = 1280;
          canvas.height = 720;
        }
        return false;
      }

      if (
        Math.abs(cssW - lastCssW) < 0.75 &&
        Math.abs(cssH - lastCssH) < 0.75 &&
        Math.abs(dpr - lastDpr) < 0.01
      ) {
        return false;
      }

      lastCssW = cssW;
      lastCssH = cssH;
      lastDpr = dpr;

      var targetW = clamp(Math.round(cssW * dpr), 2, 3840);
      var targetH = clamp(Math.round(cssH * dpr), 2, 2160);

      var changed = false;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        changed = true;
      }
      if (changed && forceRedraw !== false) {
        renderFrame(false);
      }
      return changed;
    }

    // 4. FPS Telemetry & Rendering Core
    var currentFps = 60;
    var fpsAccumDt = 0;
    var fpsAccumFrames = 0;

    function buildState(kin) {
      var k = kin || evaluateKinematics(progress, params);
      var fIdx = clamp(Math.round(progress * (TOTAL_FRAMES - 1)), 0, TOTAL_FRAMES - 1);
      var compFrame = BASE_COMP_FRAME + fIdx;
      var activePlaying = Boolean(wantsPlaying && !isReducedMotion() && inView && docVisible && !destroyed);

      return {
        effect: currentEffect,
        progress: k.t,
        shapedProgress: k.shaped,
        bell: k.bell,
        velocity: +k.velocity.toFixed(4),
        effectiveM: +k.mr.toFixed(6),
        effectiveR: +k.r2.toFixed(6),
        m: +k.m.toFixed(6),
        r: +k.r.toFixed(6),
        mr: +k.mr.toFixed(6),
        r2: +k.r2.toFixed(6),
        frameIndex: fIdx,
        compFrame: compFrame,
        frameLabel: 'F' + compFrame,
        fps: Math.round(currentFps),
        mode: params.holdRaw ? 'raw' : backendName,
        backend: backendName,
        width: canvas.width || 1280,
        height: canvas.height || 720,
        playing: activePlaying,
        wantsPlaying: wantsPlaying,
        inView: inView,
        reducedMotion: isReducedMotion(),
        texturesReady: {
          plateA: mediaStore.ready.plateA,
          plateB: mediaStore.ready.plateB,
          depthMap: mediaStore.ready.depthMap
        },
        params: {
          intensity: params.intensity,
          softness: params.softness,
          edgeGlow: params.edgeGlow,
          chroma: params.chroma,
          shake: params.shake,
          silkC2: params.silkC2,
          beatSnap: params.beatSnap,
          holdRaw: params.holdRaw
        }
      };
    }

    function emitTick(kin) {
      if (!onTick || destroyed) return;
      try {
        onTick(buildState(kin));
      } catch (_) {}
    }

    function renderFrame(notifyTick) {
      if (destroyed) return;
      var kin = evaluateKinematics(progress, params);

      if (backendName === 'webgl2' && gl && !gl.isContextLost()) {
        var entry = programs[currentEffect] || programs.bright;
        if (entry) {
          var W = canvas.width || 1280;
          var H = canvas.height || 720;
          gl.viewport(0, 0, W, H);
          gl.useProgram(entry.program);

          var L = entry.locs;
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texA);
          if (L.u_texA) gl.uniform1i(L.u_texA, 0);

          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, texB);
          if (L.u_texB) gl.uniform1i(L.u_texB, 1);

          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, texDepth);
          if (L.u_texDepth) gl.uniform1i(L.u_texDepth, 2);

          if (L.u_res) gl.uniform2f(L.u_res, W, H);
          if (L.u_texSizeA) gl.uniform2f(L.u_texSizeA, mediaStore.sizeA[0], mediaStore.sizeA[1]);
          if (L.u_texSizeB) gl.uniform2f(L.u_texSizeB, mediaStore.sizeB[0], mediaStore.sizeB[1]);
          if (L.u_progress) gl.uniform1f(L.u_progress, kin.t);
          if (L.u_shaped) gl.uniform1f(L.u_shaped, kin.shaped);
          if (L.u_bell) gl.uniform1f(L.u_bell, kin.bell);
          if (L.u_m) gl.uniform1f(L.u_m, kin.m);
          if (L.u_r) gl.uniform1f(L.u_r, kin.r);
          if (L.u_mr) gl.uniform1f(L.u_mr, kin.mr);
          if (L.u_r2) gl.uniform1f(L.u_r2, kin.r2);
          if (L.u_softness) gl.uniform1f(L.u_softness, params.softness);
          if (L.u_edgeGlow) gl.uniform1f(L.u_edgeGlow, params.edgeGlow);
          if (L.u_chroma) gl.uniform1f(L.u_chroma, params.chroma);
          if (L.u_shake) gl.uniform1f(L.u_shake, params.shake ? 1.0 : 0.0);
          if (L.u_beatSnap) gl.uniform1f(L.u_beatSnap, params.beatSnap ? 1.0 : 0.0);
          if (L.u_holdRaw) gl.uniform1f(L.u_holdRaw, params.holdRaw ? 1.0 : 0.0);

          gl.bindVertexArray(vao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.bindVertexArray(null);
        }
      } else if (fallback2D) {
        fallback2D.render(currentEffect, kin, params);
      }

      if (notifyTick !== false) {
        emitTick(kin);
      }
    }

    // 5. Async Hot-Swappable Texture Loader (Zero Error on Missing / Slow Network)
    var loadGeneration = 0;

    function loadPlateTexture(slot, url) {
      if (!url || typeof url !== 'string') return;
      var gen = loadGeneration;
      var img = new Image();
      img.decoding = 'async';
      if (/^https?:\/\//i.test(url) && typeof location !== 'undefined' && url.indexOf(location.origin) !== 0) {
        img.crossOrigin = 'anonymous';
      }

      var applyImage = function () {
        if (destroyed || gen !== loadGeneration) return;
        if (!img.naturalWidth || !img.naturalHeight) return;
        mediaStore[slot] = img;
        mediaStore.ready[slot] = true;
        if (slot === 'plateA') {
          mediaStore.sizeA = [img.naturalWidth, img.naturalHeight];
          if (backendName === 'webgl2' && gl) updateGLTexture(gl, texA, img);
        } else if (slot === 'plateB') {
          mediaStore.sizeB = [img.naturalWidth, img.naturalHeight];
          if (backendName === 'webgl2' && gl) updateGLTexture(gl, texB, img);
        } else if (slot === 'depthMap') {
          if (backendName === 'webgl2' && gl) updateGLTexture(gl, texDepth, img);
        }
        renderFrame(true);
      };

      img.onload = function () {
        if (typeof img.decode === 'function') {
          img.decode().then(applyImage, applyImage);
        } else {
          applyImage();
        }
      };
      img.onerror = function () {
        // Silently retain procedural Atelier plate with zero console noise
      };
      img.src = url;
    }

    function setPlates(plateOpts) {
      if (destroyed || !plateOpts || typeof plateOpts !== 'object') return;
      loadGeneration++;
      if (plateOpts.plateA) loadPlateTexture('plateA', plateOpts.plateA);
      if (plateOpts.plateB) loadPlateTexture('plateB', plateOpts.plateB);
      if (plateOpts.depthMap) loadPlateTexture('depthMap', plateOpts.depthMap);
    }

    // 6. 60/120fps Adaptive Playback Clock (Ping-Pong or Seamless Cycle + Offscreen Auto-Sleep)
    var rafId = 0;
    var lastTs = 0;
    var loopMode = opts.loopMode === 'pingpong' ? 'pingpong' : 'loop';
    var direction = 1;
    var holdTimer = 0;
    var SWEEP_DURATION_SEC = isFiniteNum(opts.duration) && opts.duration > 0.4 ? opts.duration : 2.35;
    var END_HOLD_SEC = 0.22;

    function shouldAnimate() {
      return Boolean(!destroyed && wantsPlaying && !isReducedMotion() && inView && docVisible);
    }

    function tickLoop(ts) {
      rafId = 0;
      if (!shouldAnimate()) return;

      var dt = lastTs > 0 ? Math.min((ts - lastTs) / 1000, 0.085) : (1 / 60);
      lastTs = ts;

      if (dt > 0.001 && dt < 0.08) {
        fpsAccumDt += dt;
        fpsAccumFrames++;
        if (fpsAccumDt >= 0.28) {
          var instFps = fpsAccumFrames / fpsAccumDt;
          currentFps = clamp(currentFps * 0.35 + instFps * 0.65, 24, 240);
          fpsAccumDt = 0;
          fpsAccumFrames = 0;
        }
      }

      if (holdTimer > 0) {
        holdTimer -= dt;
        if (holdTimer <= 0) {
          holdTimer = 0;
          if (loopMode === 'pingpong') {
            direction = progress >= 0.5 ? -1 : 1;
          } else if (progress >= 0.999) {
            progress = 0.0;
          }
        }
      } else {
        var nextP = progress + (direction * dt) / SWEEP_DURATION_SEC;
        if (nextP >= 1.0) {
          progress = 1.0;
          holdTimer = END_HOLD_SEC;
        } else if (nextP <= 0.0) {
          progress = 0.0;
          direction = 1;
          holdTimer = END_HOLD_SEC * 0.65;
        } else {
          progress = nextP;
        }
      }

      renderFrame(true);
      rafId = requestAnimationFrame(tickLoop);
    }

    function syncPlayback() {
      if (destroyed) return;
      if (shouldAnimate()) {
        if (!rafId) {
          lastTs = 0;
          rafId = requestAnimationFrame(tickLoop);
        }
      } else {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }
    }

    // 7. Observers & Lifecycle Listeners (IntersectionObserver, ResizeObserver, Visibility, WebGL Context Restore)
    var resizeObs = null;
    if (typeof ResizeObserver === 'function') {
      resizeObs = new ResizeObserver(function () {
        syncSize(true);
      });
      resizeObs.observe(canvas);
    }

    var onWinResize = function () {
      syncSize(true);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', onWinResize, { passive: true });
    }

    var intersectObs = null;
    if (typeof IntersectionObserver === 'function') {
      intersectObs = new IntersectionObserver(function (entries) {
        var entry = entries[entries.length - 1];
        if (!entry) return;
        var wasInView = inView;
        inView = Boolean(entry.isIntersecting || entry.intersectionRatio > 0);
        if (inView && !wasInView) {
          syncSize(false);
          renderFrame(true);
        }
        syncPlayback();
      }, { rootMargin: '100px 0px' });
      intersectObs.observe(canvas);
    }

    var onVisChange = function () {
      docVisible = !document.hidden;
      if (docVisible && inView) renderFrame(true);
      syncPlayback();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisChange);
    }

    var onMotionChange = function () {
      if (isReducedMotion()) {
        syncPlayback();
        renderFrame(true);
      } else {
        syncPlayback();
      }
    };
    if (reducedMQ) {
      if (typeof reducedMQ.addEventListener === 'function') {
        reducedMQ.addEventListener('change', onMotionChange);
      } else if (typeof reducedMQ.addListener === 'function') {
        reducedMQ.addListener(onMotionChange);
      }
    }

    var onContextLost = function (e) {
      e.preventDefault();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    var onContextRestored = function () {
      if (destroyed) return;
      cleanupGL();
      if (initWebGL2()) {
        backendName = 'webgl2';
        if (mediaStore.ready.plateA) updateGLTexture(gl, texA, mediaStore.plateA);
        if (mediaStore.ready.plateB) updateGLTexture(gl, texB, mediaStore.plateB);
        if (mediaStore.ready.depthMap) updateGLTexture(gl, texDepth, mediaStore.depthMap);
      } else {
        backendName = 'canvas2d';
        fallback2D = fallback2D || createCanvas2DBackend(canvas, mediaStore);
      }
      renderFrame(true);
      syncPlayback();
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);
    canvas.addEventListener('webglcontextrestored', onContextRestored, false);

    // 8. Synchronous Initial Size + First Frame Paint (0ms Blank Screen) + Kick Off Async Plate Loads
    syncSize(false);
    renderFrame(false);

    setPlates({
      plateA: opts.plateA || 'media/hero/plate-a.webp',
      plateB: opts.plateB || 'media/hero/plate-b.webp',
      depthMap: opts.depthMap || 'media/hero/plate-depth.webp'
    });

    var scheduleMicro = typeof queueMicrotask === 'function'
      ? queueMicrotask
      : function (fn) { Promise.resolve().then(fn); };

    // Fire onReady & initial onTick synchronously so DOM HUDs populate at 0ms,
    // with automatic microtask replay if caller references const cinema inside callback (TDZ).
    var readyPayload = {
      backend: backendName,
      width: canvas.width || 1280,
      height: canvas.height || 720
    };
    if (onReady) {
      try {
        onReady(readyPayload);
      } catch (err) {
        if (err instanceof ReferenceError) {
          scheduleMicro(function () {
            if (!destroyed) {
              try { onReady(readyPayload); } catch (_) {}
            }
          });
        }
      }
    }
    if (onTick) {
      var initState = buildState();
      try {
        onTick(initState);
      } catch (err2) {
        if (err2 instanceof ReferenceError) {
          scheduleMicro(function () {
            if (!destroyed) emitTick();
          });
        }
      }
    }
    syncPlayback();

    // 9. Public Cinema Controller API
    var api = {
      setEffect: function (id) {
        if (destroyed) return currentEffect;
        currentEffect = resolveEffectId(id);
        renderFrame(true);
        return currentEffect;
      },

      setProgress: function (t) {
        if (destroyed) return progress;
        if (isFiniteNum(Number(t))) {
          progress = clamp(Number(t), 0, 1);
          holdTimer = 0;
          renderFrame(true);
        }
        return progress;
      },

      setParams: function (nextParams) {
        if (destroyed) return buildState().params;
        sanitizeParams(params, nextParams);
        renderFrame(true);
        return buildState().params;
      },

      setPlaying: function (flag) {
        if (destroyed) return false;
        wantsPlaying = Boolean(flag);
        if (wantsPlaying && isReducedMotion()) {
          // Respect prefers-reduced-motion: render clean static frame without forced continuous loop
          syncPlayback();
          renderFrame(true);
          return false;
        }
        syncPlayback();
        emitTick();
        return shouldAnimate();
      },

      isPlaying: function () {
        return shouldAnimate();
      },

      stepFrame: function (deltaFrames) {
        if (destroyed) return progress;
        var step = (isFiniteNum(Number(deltaFrames)) ? Number(deltaFrames) : 1) / (TOTAL_FRAMES - 1);
        var next = progress + step;
        if (next > 1.0001) next = 0.0;
        if (next < -0.0001) next = 1.0;
        progress = clamp(next, 0, 1);
        holdTimer = 0;
        renderFrame(true);
        return progress;
      },

      resetParams: function () {
        if (destroyed) return buildState().params;
        sanitizeParams(params, DEFAULT_PARAMS);
        renderFrame(true);
        return buildState().params;
      },

      setPlates: function (plateOpts) {
        setPlates(plateOpts);
      },

      render: function () {
        if (!destroyed) renderFrame(true);
      },

      redraw: function () {
        if (!destroyed) renderFrame(true);
      },

      getState: function () {
        return buildState();
      },

      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        loadGeneration++;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (resizeObs) {
          resizeObs.disconnect();
          resizeObs = null;
        }
        if (intersectObs) {
          intersectObs.disconnect();
          intersectObs = null;
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('resize', onWinResize);
        }
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', onVisChange);
        }
        if (reducedMQ) {
          if (typeof reducedMQ.removeEventListener === 'function') {
            reducedMQ.removeEventListener('change', onMotionChange);
          } else if (typeof reducedMQ.removeListener === 'function') {
            reducedMQ.removeListener(onMotionChange);
          }
        }
        canvas.removeEventListener('webglcontextlost', onContextLost, false);
        canvas.removeEventListener('webglcontextrestored', onContextRestored, false);
        cleanupGL();
        if (fallback2D) {
          fallback2D.destroy();
          fallback2D = null;
        }
      }
    };

    return api;
  }

  var DoveWebGLCinema = {
    version: '3.4.0-5f5c1dd8',
    EFFECT_IDS: EFFECT_IDS.slice(),
    DEFAULTS: Object.assign({}, DEFAULT_PARAMS),
    resolveEffectId: resolveEffectId,
    evaluateKinematics: evaluateKinematics,
    create: createCinema
  };

  root.DoveWebGLCinema = DoveWebGLCinema;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
