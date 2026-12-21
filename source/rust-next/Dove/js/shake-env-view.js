/* 德芙 Dove 2.8.0 — the shake envelope editor. Points you can drag: up/down = how much (0–100), left/right = when
   (0..1 of the transition window); click empty space to add a point, double-click or right-click a point to remove it;
   the first and last points stay on the window edges. A legacy value list keeps its "largest value on the cut" layout
   until a point is moved sideways or added, then it becomes a timed point list (DoveShake.envMove/envAdd/envRemove).
   The solid curve is what actually drives the shake (the points' curve times the 2-frame edge fade); the points' own
   curve shows faintly where it differs. Mouse events only (CEP).
   opts: get() -> parsed envelope, set(parsed, commit), peakU() -> number, scene() -> DoveShake scene (optional, for the
   effective curve), readout element, onSelect(index) (optional). Returns {redraw, select, selected, destroy}. */
(function (w) {
  'use strict';
  var PAD = {l: 10, r: 10, t: 12, b: 8}, HIT = 9, SNAP = 0.02;
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function create(canvas, opts) {
    var S = w.DoveShake, ctx = canvas.getContext('2d'), W = 320, H = 100, dpr = 1, sel = -1, drag = null, hoverI = -1, dead = false;
    function size() {
      W = canvas.clientWidth || 320; H = canvas.clientHeight || 100; dpr = Math.max(1, w.devicePixelRatio || 1);
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    }
    function toX(u) { return PAD.l + u * (W - PAD.l - PAD.r); }
    function toY(v) { return H - PAD.b - v / 100 * (H - PAD.t - PAD.b); }
    function fromX(x) { return clamp((x - PAD.l) / (W - PAD.l - PAD.r), 0, 1); }
    function fromY(y) { return clamp((H - PAD.b - y) / (H - PAD.t - PAD.b) * 100, 0, 100); }
    function points() { var p = opts.get(), xs = S.envPositions(p, opts.peakU()), out = [], i; for (i = 0; i < p.pts.length; i++) out.push({u: xs[i], v: p.pts[i][1]}); return out; }
    function pick(i) { if (i !== sel) { sel = i; if (opts.onSelect) opts.onSelect(sel); } }
    function curve(fn, color, width, dash) {
      var i, u;
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath();
      for (i = 0; i <= W; i++) { u = i / W; ctx[i ? 'lineTo' : 'moveTo'](toX(u), toY(fn(u) * 100)); }
      ctx.stroke(); ctx.setLineDash([]);
    }
    function draw() {
      if (dead || !canvas.clientWidth) return;
      size();
      var p, pts, tb, sc = null, peakU = opts.peakU(), i, x, y;
      try { p = opts.get(); pts = points(); tb = S.envTable(p, peakU); if (opts.scene) sc = opts.scene(); } catch (e) { return; }
      if (sel >= pts.length) pick(-1);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#1c1310'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(226,178,123,0.12)'; ctx.lineWidth = 1;
      for (i = 1; i <= 3; i++) { y = toY(i * 25); ctx.beginPath(); ctx.moveTo(PAD.l, y); ctx.lineTo(W - PAD.r, y); ctx.stroke(); }
      ctx.fillStyle = 'rgba(226,178,123,0.35)'; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('100', PAD.l + 2, toY(100) + 9); ctx.fillText('50', PAD.l + 2, toY(50) - 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(toX(peakU), PAD.t - 4); ctx.lineTo(toX(peakU), H - PAD.b + 4); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.textAlign = 'center'; ctx.fillText(opts.markerLabel ? opts.markerLabel() : '切点', toX(peakU), PAD.t - 3);
      if (sc) {   // the points' curve, faint, then what really drives the shake (with the edge fade)
        curve(function (u) { return S.envAt(tb, u); }, 'rgba(226,178,123,0.35)', 1, [2, 3]);
        curve(function (u) { return S.gain(sc, sc.t0 + u * sc.len); }, '#e2b27b', 2);
      } else curve(function (u) { return S.envAt(tb, u); }, '#e2b27b', 2);
      for (i = 0; i < pts.length; i++) {
        x = toX(pts[i].u); y = toY(pts[i].v);
        ctx.beginPath(); ctx.arc(x, y, (i === sel || i === hoverI) ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = (i === sel) ? '#ffd9a8' : '#e2b27b'; ctx.fill();
        if (i === 0 || i === pts.length - 1) { ctx.strokeStyle = '#2a1a0f'; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
      if (sel >= 0 && sel < pts.length) {
        ctx.fillStyle = 'rgba(255,217,168,0.9)'; ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'right';
        ctx.fillText(Math.round(pts[sel].u * 100) + '% · ' + Math.round(pts[sel].v * 10) / 10, W - PAD.r - 2, PAD.t - 1);
      }
    }
    function pointer(ev) { var r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
    function hit(pt) { var pts = points(), i, d, best = -1, bd = HIT; for (i = 0; i < pts.length; i++) { d = Math.hypot(toX(pts[i].u) - pt[0], toY(pts[i].v) - pt[1]); if (d < bd) { bd = d; best = i; } } return best; }
    var keyboard = null;
    function owner() { return !dead && (!opts.owner || opts.owner()); }
    function apply(parsed, commit) {
      if (!owner()) return;
      opts.set(parsed, commit);
      if (parsed && typeof parsed.index === 'number') pick(parsed.index);
      draw();
    }
    function complain(e) { if (opts.readout) opts.readout.textContent = e.message; }
    function finish(cancel) {
      var edit = drag || keyboard;
      if (!edit) return;
      if (drag) {
        w.removeEventListener('mousemove', move); w.removeEventListener('mouseup', up);
        document.body.classList.remove('is-dragging');
      }
      w.removeEventListener('blur', abort);
      drag = keyboard = null;
      if (dead) return;
      if (cancel || !edit.owner || edit.owner !== owner() || S.envString(opts.get()) === S.envString(edit.original)) {
        if (opts.cancel) opts.cancel();
        else if (edit.owner === owner()) opts.set(edit.original, false);
        if (edit.added) pick(-1);
        draw(); return;
      }
      apply(opts.get(), true);
    }
    function abort() { finish(true); }
    function up() { if (drag) finish(false); }
    function snap(u) { var peak = opts.peakU(); return Math.abs(u - peak) < SNAP ? peak : u; }
    function move(ev) {
      var pt = pointer(ev);
      if (!drag) { var h = hit(pt); if (h !== hoverI) { hoverI = h; canvas.style.cursor = h >= 0 ? 'grab' : 'crosshair'; draw(); } return; }
      if (drag.owner !== owner()) { abort(); return; }
      // Always measure against the original point. The first hit may be several
      // pixels from its center. Returning there must preserve even implicit times.
      var p = drag.base, n = p.pts.length, u = null, v = pt[1] === drag.startY ? p.pts[drag.i][1] : fromY(pt[1]);
      if ((drag.added || Math.abs(pt[0] - drag.startX) > 3) && drag.i > 0 && drag.i < n - 1) u = snap(fromX(pt[0]));
      try { apply(S.envMove(p, drag.i, u, v, opts.peakU()), false); } catch (e) { complain(e); }
    }
    canvas.addEventListener('mousedown', function (ev) {
      if (ev.button !== 0 || !owner() || drag) return;
      ev.preventDefault(); canvas.focus(); finish(false);
      var pt = pointer(ev), i = hit(pt), p = opts.get(), base = p, added = i < 0;
      if (added) {
        try { base = S.envAdd(p, snap(fromX(pt[0])), fromY(pt[1]), opts.peakU()); apply(base, false); i = base.index; }
        catch (e) { complain(e); return; }
      } else pick(i);
      drag = {owner:owner(), original:p, base:base, added:added, i:i, startX:pt[0], startY:pt[1]};
      w.addEventListener('mousemove', move); w.addEventListener('mouseup', up); w.addEventListener('blur', abort);
      document.body.classList.add('is-dragging'); draw();
    });
    canvas.addEventListener('mousemove', function (ev) { if (!dead && !drag) move(ev); });
    canvas.addEventListener('mouseleave', function () { if (!drag && hoverI !== -1) { hoverI = -1; draw(); } });
    function remove(i) {
      if (!owner() || drag) return;
      finish(false);
      try { var q = S.envRemove(opts.get(), i, opts.peakU()); pick(-1); apply(q, true); } catch (e) { complain(e); }
    }
    canvas.addEventListener('dblclick', function (ev) { var i = hit(pointer(ev)); if (i > 0) remove(i); });
    canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); var i = hit(pointer(ev)); if (i > 0) remove(i); });
    canvas.addEventListener('keydown', function (ev) {
      if (ev.isComposing || ev.keyCode === 229 || dead) return;
      if (ev.key === 'Escape' && (drag || keyboard)) { ev.preventDefault(); abort(); return; }
      if (drag || sel < 0 || !owner()) return;
      if (keyboard && keyboard.owner !== owner()) { abort(); return; }
      var p = opts.get(), pts = points(), n = pts.length, step = ev.shiftKey ? 5 : 1, du = ev.shiftKey ? 0.05 : 0.01, u = null;
      if (sel >= n) { pick(-1); return; }
      var v = pts[sel].v;
      if (ev.key === 'ArrowUp') v += step; else if (ev.key === 'ArrowDown') v -= step;
      else if (ev.key === 'ArrowLeft' && sel > 0 && sel < n - 1) u = pts[sel].u - du;
      else if (ev.key === 'ArrowRight' && sel > 0 && sel < n - 1) u = pts[sel].u + du;
      else if (ev.key === 'Delete' || ev.key === 'Backspace') { if (sel > 0 && sel < n - 1) remove(sel); ev.preventDefault(); return; }
      else return;
      ev.preventDefault();
      if (!keyboard) { keyboard = {owner:owner(), original:p, keys:{}}; w.addEventListener('blur', abort); }
      keyboard.keys[ev.key] = true;
      try { apply(S.envMove(p, sel, u, v, opts.peakU()), false); } catch (e) { complain(e); }
    });
    canvas.addEventListener('keyup', function (ev) {
      if (!keyboard || !keyboard.keys[ev.key]) return;
      delete keyboard.keys[ev.key]; if (!Object.keys(keyboard.keys).length) finish(false);
    });
    canvas.addEventListener('blur', function () { finish(!!drag); });
    // the group may be built while its page is hidden (clientWidth 0): redraw whenever the canvas gets its real size
    var ro = null;
    if (typeof w.ResizeObserver === 'function') { ro = new w.ResizeObserver(function () { draw(); }); ro.observe(canvas); }
    else canvas.addEventListener('mouseenter', draw);
    draw();
    return {
      redraw: draw,
      select: function (i) { pick(i); draw(); },
      selected: function () { return sel; },
      destroy: function () { dead = true; if (ro) ro.disconnect(); abort(); }
    };
  }
  w.DoveShakeEnv = {create: create};
})(window);
