(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on));

  // Monotone cubic through the plugin's own control points.
  const CURVES = {
    silk: [[0,0],[.32,.07],[.68,.93],[1,1]], gentle: [[0,0],[.25,.12],[.75,.88],[1,1]], snap: [[0,0],[.12,.55],[.4,.92],[1,1]],
    easeIn: [[0,0],[.5,.2],[.85,.65],[1,1]], easeOut: [[0,0],[.15,.35],[.5,.8],[1,1]], overshoot: [[0,0],[.22,.68],[.48,1.14],[.76,.96],[1,1]]
  };
  const make = p => {
    const n = p.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (!d[i]) { m[i] = m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return x => {
      let i = 0; while (i < n - 2 && x > p[i + 1][0]) i++;
      const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
    };
  };
  // Silk is the plugin's own C2 curve: a quintic smoothstep eased a second time.
  const S5 = t => t * t * t * (t * (6 * t - 15) + 10), SILK = t => { const s = S5(t); return .84 * S5(s) + .16 * s; };
  const curve = id => id === 'silk' ? SILK : make(CURVES[id]);
  const speed = (f, x) => Math.abs(f(Math.min(1, x + .008)) - f(Math.max(0, x - .008))) / .016;

  // Player
  (() => {
    const box = $('.player'), canvas = $('canvas', box), toggle = $('.toggle', box), line = $('.line', box), bar = $('input', line), head = $('i', line), done = $('.done', line), amt = $('.amt input', box), out = $('.amt output', box);
    const silk = SILK, H = 90, pts = [];
    for (let i = 0; i <= 200; i++) pts.push([i * 5, H - 4 - speed(silk, i / 200) / 3.7 * 66]);
    const area = to => 'M0 ' + H + pts.filter(p => p[0] <= to).map(p => 'L' + p[0] + ' ' + p[1].toFixed(1)).join('') + 'L' + to + ' ' + H + 'Z';
    $('.area', line).setAttribute('d', area(1000));
    let eng = null, held = calm.matches, drag = false;
    const mark = p => { bar.value = Math.round(p * 1000); head.style.left = (p * 100).toFixed(2) + '%'; done.setAttribute('d', area(Math.round(p * 200) * 5)); };
    const setHeld = v => { held = v; toggle.setAttribute('aria-pressed', v); toggle.setAttribute('aria-label', v ? toggle.dataset.play : toggle.dataset.pause); if (eng) eng.setPlaying(!v); };
    const seek = p => { p = Math.max(0, Math.min(1, p)); if (!held) setHeld(true); mark(p); if (eng) eng.setProgress(p); };
    const boot = () => {
      if (eng || !window.DoveWebGLCinema) return;
      eng = window.DoveWebGLCinema.create(canvas, {
        effect: 'bright', progress: .5, playing: !held, params: { intensity: 100 },
        plateA: 'media/hero/plate-a.webp', plateB: 'media/hero/plate-b.webp', depthMap: 'media/hero/plate-depth.webp',
        onTick: s => { if (!held) mark(s.progress); }
      });
      setHeld(held); mark(.5);
    };
    new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); boot(); } }, { rootMargin: '500px' }).observe(box);
    mark(.5);
    toggle.onclick = () => setHeld(!held);
    bar.oninput = () => seek(bar.value / 1000);
    const at = e => { const r = canvas.getBoundingClientRect(); seek((e.clientX - r.left) / r.width); };
    canvas.addEventListener('pointerdown', e => { drag = true; canvas.setPointerCapture(e.pointerId); at(e); });
    canvas.addEventListener('pointermove', e => { if (drag) at(e); });
    ['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, () => { drag = false; }));
    const fx = $$('[data-fx]', box);
    fx.forEach(b => b.onclick = () => { press(fx, b); boot(); if (eng) { eng.setEffect(b.dataset.fx); if (!calm.matches) { eng.setProgress(0); setHeld(false); } } });
    amt.oninput = () => { out.textContent = amt.value; if (eng) eng.setParams({ intensity: +amt.value }); };
  })();

  // Wall
  (() => {
    const W = window.WALL || [], wall = $('.wall'), tiles = $$('.tiles button'), big = $('.big'), name = $('.what b'), text = $('.what p'), tabs = $$('[data-g]');
    let timer = 0;
    const say = i => { name.textContent = W[i][1]; text.textContent = W[i][3]; };
    const hide = () => { clearInterval(timer); big.hidden = true; };
    const show = i => {
      clearInterval(timer); say(i);
      const c = i % 11, r = Math.floor(i / 11), w = wall.clientWidth / 11, h = wall.clientHeight / 11, bw = wall.clientWidth * (innerWidth > 820 ? .22 : .26), bh = bw * 9 / 16;
      const x = Math.max(8, Math.min(wall.clientWidth - bw - 8, (c + .5) * w - bw / 2)), y = Math.max(8, Math.min(wall.clientHeight - bh - 8, (r + .5) * h - bh / 2));
      big.hidden = true; big.style.left = x + 'px'; big.style.top = y + 'px';
      big.style.transformOrigin = ((c + .5) * w - x) + 'px ' + ((r + .5) * h - y) + 'px';
      big.style.backgroundImage = 'url(' + W[i][4] + ')';
      let f = calm.matches ? 5 : 0;
      const draw = () => { const k = Math.min(11, f); big.style.backgroundPosition = (k % 6 * 20) + '% ' + (Math.floor(k / 6) * 100) + '%'; f = (f + 1) % 18; };
      draw(); void big.offsetWidth; big.hidden = false;
      if (!calm.matches) timer = setInterval(draw, 85);
    };
    tiles.forEach((b, i) => {
      b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show(i); });
      b.addEventListener('focus', () => show(i));
      b.addEventListener('click', () => show(i));
    });
    wall.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
    wall.addEventListener('focusout', e => { if (!wall.contains(e.relatedTarget)) hide(); });
    tabs.forEach(t => t.onclick = () => {
      press(tabs, t); hide();
      tiles.forEach((b, i) => b.classList.toggle('off', !!t.dataset.g && W[i][2] !== t.dataset.g));
      const k = W.findIndex(e => !t.dataset.g || e[2] === t.dataset.g); if (k >= 0) say(k);
    });
    if (W.length) say(0);
  })();

  // Curve
  (() => {
    const svg = $('.curve svg'), ps = $('.ps', svg), sp = $('.sp', svg), ph = $('.ph', svg), dot = $('.dot', svg), tabs = $$('[data-cv]');
    const Y = v => 420 - v * 316, N = 160;
    const sample = id => { const f = curve(id); return Float32Array.from({ length: N + 1 }, (_, i) => f(i / N)); };
    let cur = sample('silk'), goal = cur, seen = false, raf = 0, t0 = 0;
    const val = x => { const k = x * N, i = Math.min(N - 1, Math.floor(k)); return cur[i] + (cur[i + 1] - cur[i]) * (k - i); };
    const draw = () => {
      let a = '', b = 'M0 420';
      for (let i = 0; i <= N; i++) {
        const x = i / N * 1200, j = Math.max(1, Math.min(N - 1, i));
        a += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + Y(cur[i]).toFixed(1);
        let v = 0, w = 0;
        for (let q = -7; q <= 7; q++) { const c = Math.max(1, Math.min(N - 1, j + q)), g = Math.exp(-q * q / 18); v += g * Math.abs(cur[c + 1] - cur[c - 1]); w += g; }
        b += 'L' + x.toFixed(1) + ' ' + (420 - Math.min(360, v / w * N / 2 * 86)).toFixed(1);
      }
      ps.setAttribute('d', a); sp.setAttribute('d', b + 'L1200 420Z');
    };
    const put = x => { ph.setAttribute('transform', 'translate(' + x * 1200 + ')'); dot.setAttribute('cx', x * 1200); dot.setAttribute('cy', Y(val(x))); };
    const tick = t => {
      raf = 0; if (!seen) return;
      let move = false;
      for (let i = 0; i <= N; i++) { const d = goal[i] - cur[i]; if (Math.abs(d) > .0005) { cur[i] += d * .16; move = true; } }
      if (move) draw();
      put(Math.min(1, Math.max(0, (t - t0) % 3200) / 2600));
      raf = requestAnimationFrame(tick);
    };
    draw(); put(.5);
    tabs.forEach(b => b.onclick = () => {
      press(tabs, b); goal = sample(b.dataset.cv);
      if (calm.matches) { cur = goal.slice(); draw(); put(.5); } else { cur = cur.slice(); t0 = performance.now(); }
    });
    if (!calm.matches) new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen && !raf) raf = requestAnimationFrame(tick); }).observe(svg);
  })();
})();
