/* 德芙 — the panel toolkit used by the 运镜 panel (the transitions panel keeps its own, older copy).
   DoveUI.create(opts) returns DOM helpers, settings, toast / veil / progress, page navigation, the frames row,
   the widgets (sliders, segments, switches, groups), the speed-curve editor with its grid, and the
   attention-aware animation loop. Everything that talks to After Effects goes through ui.request(). */
(function (w) {
  'use strict';
  function create(o) {
    var embedded = !!w.DoveEmbedded, moduleId = document.body.dataset.doveModule;
    var PREVIEW = /[?&]preview=1(?:&|$)/.test(location.search);
    var $ = function (id) { return document.getElementById(id); };
    var timers = {}, listeners = {frame:[]}, MAX_POINTS = w.DoveCurve.MAX_POINTS;
    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
    function svg(paths) { var t = el('span'); t.innerHTML = '<svg viewBox="0 0 24 24">' + paths + '</svg>'; return t.firstChild; }
    function clone(x) { return JSON.parse(JSON.stringify(x)); }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function round(v, d) { var s = Math.pow(10, d || 0); return Math.round(v * s) / s; }
    function timecode(t, fps) { fps = fps || 30; var f = Math.round(t * fps), s = Math.floor(f / fps), fr = f - s * fps; return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60) + '.' + (fr < 10 ? '0' : '') + fr; }
    function own(x, k) { return Object.prototype.hasOwnProperty.call(x, k); }

    // ---------- settings (per panel, in this machine's browser storage) ----------
    var settings = (function () {
      var base = clone(o.settingsDefaults || {}), k;
      try { var saved = JSON.parse(localStorage.getItem(o.settingsKey) || 'null'); if (saved && typeof saved === 'object') for (k in saved) if (own(saved, k)) base[k] = saved[k]; } catch (ignore) {}
      if (!Array.isArray(base.curves)) base.curves = [];
      // a user who had set a frame count of their own keeps it; only the module's old default becomes automatic
      if (o.framesAuto && typeof o.framesDefault === 'number' && saved && typeof saved === 'object' && !own(saved, 'framesAuto') && typeof saved.frames === 'number' && saved.frames !== o.framesDefault) base.framesAuto = false;
      return base;
    })();
    function saveSettings() { try { localStorage.setItem(o.settingsKey, JSON.stringify(settings)); } catch (ignore) {} }

    // ---------- small things ----------
    function toast(text, tone, ms) {
      // a long one wraps (review r2: the 画面快到头了 hint of the first move was cut off by the ellipsis at the default 400 px panel; js/panel.js does the same)
      var t = $('toast'); t.textContent = text; t.className = 'toast is-on is-' + (tone || 'ok') + (String(text).length > 30 ? ' is-long' : '');
      clearTimeout(timers.toast); timers.toast = setTimeout(function () { t.className = 'toast'; }, ms || (tone === 'err' ? 4200 : 2400));
    }
    function setConn(kind, text) { $('conn').className = 'conn is-' + kind; $('conn').title = text; }
    function veil(title, text, button) { $('veilTitle').textContent = title; $('veilText').textContent = text; $('veilBtn').hidden = !button; $('veil').hidden = false; }
    function hideVeil() { $('veil').hidden = true; }
    function progress(text, f) {
      var p = $('progress'); if (!p) return;
      if (text === null) { p.hidden = true; return; }
      p.hidden = false; $('progressText').textContent = text; $('progressBar').style.width = Math.round(clamp(f, 0, 1) * 100) + '%';
    }
    function drag(target, onDown, onMove, onUp) {
      target.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        if (onDown(e) === false) return;
        target.setPointerCapture(e.pointerId);
        function move(ev) { onMove(ev); }
        function up(ev) { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up); try { target.releasePointerCapture(ev.pointerId); } catch (ignore) {} onUp(ev); }
        target.addEventListener('pointermove', move); target.addEventListener('pointerup', up); target.addEventListener('pointercancel', up);
        e.preventDefault();
      });
    }
    function request(action, payload) { return (PREVIEW ? w.DoveDemoHost : w.DoveTransport).request(action, payload, undefined, 'module'); }
    function transportConnect() { return PREVIEW ? Promise.resolve() : w.DoveTransport.connect(); }
    function shortName(name) { return String(name || '').replace(o.namePrefix || /^德芙 [^·]*· /, ''); }

    // ---------- pages ----------
    var ui = {page: 'library'};
    function go(page) {
      ui.page = page;
      document.querySelectorAll('.nav').forEach(function (n) { n.classList.toggle('is-active', n.dataset.page === page); });
      document.querySelectorAll('.page').forEach(function (p) { p.classList.toggle('is-active', p.id === 'page-' + page); });
      $('pageTitle').textContent = o.pages[page] || page;
      if (page === 'curves') { curves.draw(); curves.grid(); }
      if (o.onPage) o.onPage(page);
      if (embedded) w.parent.DoveShell.modulePage(moduleId, page);
      kick();
    }

    // ---------- frame count, chosen before a card is clicked ----------
    // A module that passes framesAuto starts automatic (2.7.3): get() is then null and the engine picks the length from
    // the frame rate (one second for a camera move). 0, an empty field or 自动 returns to automatic; − / + leave it.
    var frames = {
      auto:function () { return !!(o.framesAuto && settings.framesAuto !== false); },
      get:function () { return frames.auto() ? null : settings.frames; },
      set:function (n, quiet) {
        var v = Math.round(Number(n));
        if (o.framesAuto && (!isFinite(v) || v <= 0)) { settings.framesAuto = true; saveSettings(); frames.render(); if (!quiet) toast(o.framesAutoToast || '新加的按帧率自动定长', 'ok', 1600); return; }
        if (o.framesAuto) settings.framesAuto = false;
        settings.frames = clamp(v > 0 ? v : settings.frames, o.framesMin || 4, o.framesMax || 600); saveSettings(); frames.render();
        if (!quiet) toast('新加的按 ' + settings.frames + ' 帧', 'ok', 1400);
      },
      fps:0,
      render:function () {
        var f = $('frames'); if (!f) return;
        if (document.activeElement !== f) f.value = frames.auto() ? '自动' : settings.frames;
        $('framesHint').textContent = frames.auto() ? (o.framesAutoHint || '按帧率自动 · 用 − / + 改为固定帧数')
          : (frames.fps ? round(settings.frames / frames.fps, 2) + ' 秒 · ' : '') + (o.framesHint || '新加的每一段都按这个长度') + (o.framesAuto ? ' · 输入 0 回到自动' : '');
      }
    };
    function initFrames() {
      if (!$('frames')) return;
      function current() { return frames.auto() ? Math.round((frames.fps || 30) * (o.framesAutoSeconds || 1)) : settings.frames; }
      $('fMinus').addEventListener('click', function () { frames.set(current() - 2); });
      $('fPlus').addEventListener('click', function () { frames.set(current() + 2); });
      var f = $('frames');
      f.addEventListener('focus', function () { f.select(); });
      f.addEventListener('keydown', function (e) { if (e.key === 'Enter') f.blur(); if (e.key === 'Escape') { frames.render(); f.blur(); } });
      f.addEventListener('blur', function () {
        var text = String(f.value || '').trim(), n = parseInt(text, 10);
        if (o.framesAuto && (text === '' || text === '自动' || text.toLowerCase() === 'auto' || n === 0)) { if (!frames.auto()) frames.set(0); else frames.render(); }
        else if (isFinite(n) && n > 0 && (frames.auto() || n !== settings.frames)) frames.set(n); else frames.render();
      });
      frames.render();
    }

    // ---------- widgets ----------
    // d: {key, label, min, max, def, digits, unit}; get() reads the live value; set(v, commitNow) stores it
    function slider(d, get, set) {
      var row = el('div', 'row'), lab = el('label', '', d.label), val = el('input', 'val'), range = el('input');
      range.type = 'range'; range.min = d.min; range.max = d.max; range.step = Math.pow(10, -(d.digits || 0));
      function paint() {
        var v = get();
        range.value = v; val.value = round(v, d.digits || 0) + (d.unit ? ' ' + d.unit : '');
        if (marker) marker(v);
        range.style.setProperty('--fill', ((v - d.min) / (d.max - d.min) * 100) + '%');
      }
      function put(v, commitNow) { set(clamp(round(Number(v), d.digits || 0), d.min, d.max), commitNow); paint(); }
      range.addEventListener('input', function () { put(range.value, false); });
      range.addEventListener('change', function () { set(get(), true); if (row.after) row.after(); });
      var marker = w.DoveParameter.attach({spec:d,field:val,range:range,row:row,label:lab,get:get,set:put,paint:paint});
      row.appendChild(lab); row.appendChild(val); row.appendChild(range); paint();
      row.paint = paint;
      return row;
    }
    function seg(options, value, onPick, small) {
      var s = el('div', 'seg' + (small === false ? '' : ' small'));
      options.forEach(function (opt) {
        var b = el('button', opt[0] === value ? 'is-active' : '');
        if (opt[2]) b.appendChild(svg(opt[2]));
        b.appendChild(el('span', '', opt[1])); b.title = opt[3] || opt[1];
        b.addEventListener('click', function () { onPick(opt[0]); });
        s.appendChild(b);
      });
      return s;
    }
    function group(parent, title, hint) {
      var g = el('div', 'group'), h = el('h2', '', title), body = el('div', 'body');
      if (hint) h.appendChild(el('small', '', hint));
      g.appendChild(h); g.appendChild(body); parent.appendChild(g);
      return body;
    }
    function switchRow(parent, label, value, onToggle, hint) {
      var row = el('div', 'setting'), sw = el('button', 'switch');
      row.appendChild(el('span', 'label', label));
      sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', value ? 'true' : 'false'); if (hint) sw.title = hint;
      sw.addEventListener('click', function () { onToggle(!value); });
      row.appendChild(sw); parent.appendChild(row);
      return row;
    }
    function note(parent, text) { var p = el('p', 'note', text); parent.appendChild(p); return p; }
    function chips(parent, items) {
      var box = el('div', 'chips');
      items.forEach(function (it) {
        var b = el('button', 'chip-btn' + (it.active ? ' is-active' : '') + (it.link ? ' is-link' : ''), it.label);
        if (it.title) b.title = it.title;
        b.addEventListener('click', it.onClick);
        box.appendChild(b);
      });
      parent.appendChild(box);
      return box;
    }
    var DIRS = [[0, '→'], [45, '↘'], [90, '↓'], [135, '↙'], [180, '←'], [-135, '↖'], [-90, '↑'], [-45, '↗']];
    function dirs(value, onPick) {
      var box = el('div', 'dirs');
      DIRS.forEach(function (d) {
        var b = el('button', Math.abs(((d[0] - value) % 360 + 540) % 360 - 180) < 1 ? 'is-active' : '', d[1]);
        b.addEventListener('click', function () { onPick(d[0]); });
        box.appendChild(b);
      });
      return box;
    }

    // ---------- speed curves: signed progression, ends fixed at 0 and 1 ----------
    var curves = {point:-1, hooks:null, library:[]};
    function hasCurve() { return !!(curves.hooks && curves.hooks.get()); }
    function curveOf() { return hasCurve() ? curves.hooks.get() : curves.library[0].pts; }
    curves.same = function (pts) {
      if (!hasCurve() || !pts) return false;
      var a = curves.hooks.get();
      if (a.length !== pts.length) return false;
      for (var i = 0; i < a.length; i++) if (Math.abs(a[i][0] - pts[i][0]) > 0.005 || Math.abs(a[i][1] - pts[i][1]) > 0.005) return false;
      return true;
    };
    curves.apply = function (pts) {
      if (!hasCurve()) { toast(curves.hooks ? curves.hooks.missing : '', 'warn'); return false; }
      curves.hooks.set(clone(pts)); curves.point = -1;
      curves.hooks.onChange(true); curves.draw(); curves.grid();
      return true;
    };
    function curveFn(pts) { return function (u) { return w.DoveCamMath ? w.DoveCamMath.evalCurve(pts, u) : u; }; }
    curves.drawOn = function(g, W, H, pts, opts) {
      opts.selected = curves.point;
      if (opts.grid) opts.range = $('curveCanvas')._doveDragRange;
      w.DoveCurveView.draw(g, W, H, pts, opts);
    };
    function editor() { var cv = $('curveCanvas'), r = cv.getBoundingClientRect(); return {cv:cv, r:r, pad:16}; }
    curves.draw = function () {
      var cv = $('curveCanvas'); if (!cv) return;
      var dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
      if (!W || !H) return;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      var pts = curveOf();
      curves.drawOn(g, W, H, pts, {pad:16, grid:true, points:hasCurve(), line:2.6});
      var sel = hasCurve() && curves.point > 0 && curves.point < pts.length - 1 ? pts[curves.point] : null;
      $('curveNums').textContent = sel ? '时间 ' + Math.round(sel[0] * 100) + '% · 进度 ' + Math.round(sel[1] * 100) + '%' : pts.length + ' 个点';
      $('curveDel').disabled = !sel;
    };
    function toCurve(e) { return w.DoveCurveView.fromEvent(e, $('curveCanvas'), curves.hooks.get()); }
    function hitPoint(e) { return hasCurve() ? w.DoveCurveView.hit(e, $('curveCanvas'), curves.hooks.get()) : -1; }
    function place(i, p) {
      var pts = curves.hooks.get();
      pts[i] = [round(clamp(p[0], pts[i - 1][0] + 0.001, pts[i + 1][0] - 0.001), 4), round(clamp(p[1], w.DoveCurve.minY, w.DoveCurve.maxY), 4)];
    }
    function removePoint(i) {
      var pts = hasCurve() ? curves.hooks.get() : null;
      if (!pts || i <= 0 || i >= pts.length - 1) return;
      pts.splice(i, 1); curves.point = -1; curves.hooks.onChange(true); curves.draw(); curves.grid();
    }
    curves.init = function (hooks) {
      curves.hooks = hooks; curves.library = hooks.library || [];
      var cv = $('curveCanvas'); if (!cv) return;
      var moving = -1, moved = false, added = {i:-1, at:0};
      drag(cv, function (e) {
        if (!hasCurve()) { toast(hooks.missing, 'warn'); return false; }
        var pts = hooks.get(), hit = hitPoint(e), p = toCurve(e), i;
        moved = false;
        if (hit < 0) {
          if (p[0] <= 0.001 || p[0] >= 0.999) return false;
          if (pts.length >= MAX_POINTS) { toast('最多 ' + MAX_POINTS + ' 个点', 'warn'); return false; }
          for (i = 0; i < pts.length - 1 && pts[i + 1][0] < p[0]; i++);
          if (p[0] - pts[i][0] < 0.002 || pts[i + 1][0] - p[0] < 0.002) return false;
          pts.splice(i + 1, 0, [0, 0]); hit = i + 1; place(hit, p); moved = true; added = {i:hit, at:performance.now()};
          moving = hit; curves.point = hit; hooks.onChange(false); curves.draw();
        } else { moving = hit; curves.point = hit; curves.draw(); }
        w.DoveCurveView.freeze(cv, pts);
      cv.classList.add('is-grabbing');
      }, function (e) {
        if (moving < 0) return;
        place(moving, toCurve(e)); moved = true; hooks.onChange(false); curves.draw();
      }, function () {
        w.DoveCurveView.release(cv);
      cv.classList.remove('is-grabbing');
        if (moving >= 0 && moved) { hooks.onChange(true); curves.grid(); }
        moving = -1; curves.draw();
      });
      cv.addEventListener('dblclick', function (e) { var hit = hitPoint(e); if (hit > 0 && !(hit === added.i && performance.now() - added.at < 700)) removePoint(hit); });
      cv.addEventListener('contextmenu', function (e) { e.preventDefault(); var hit = hitPoint(e); if (hit > 0) removePoint(hit); });
      cv.addEventListener('mousemove', function (e) { if (moving < 0) cv.classList.toggle('is-over', hitPoint(e) > 0); });
      document.addEventListener('keydown', function (e) {
      if (window.DoveKeyframePanel && window.DoveKeyframePanel.info().aeMode) return;
        if (ui.page !== 'curves' || !hasCurve() || curves.point <= 0) return;
        var tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if ((e.key === 'Delete' || e.key === 'Backspace') && ui.keysClaimed) { e.preventDefault(); removePoint(curves.point); }
        if (e.key === 'Escape') { curves.point = -1; curves.draw(); }
      });
      $('curveDel').addEventListener('click', function () { removePoint(curves.point); });
      $('curveReset').addEventListener('click', function () { curves.apply(curves.library[0].pts); });
      if (hooks.extraButton && $(hooks.extraButton.id)) $(hooks.extraButton.id).addEventListener('click', hooks.extraButton.onClick);
    };
    function addCustom(prefix, pts) {
      if (settings.curves.length >= 12) settings.curves.shift();
      var n = 1, names = settings.curves.map(function (c) { return c.name; });
      while (names.indexOf(prefix + ' ' + n) >= 0) n++;
      settings.curves.push({name:prefix + ' ' + n, pts:clone(pts)}); saveSettings(); curves.grid();
      return prefix + ' ' + n;
    }
    curves.addCustom = addCustom;
    curves.grid = function () {
      var grid = $('curveGrid'); if (!grid) return;
      grid.textContent = '';
      function tile(name, pts, onDelete) {
        var t = el('div', 'curve-tile' + (curves.same(pts) ? ' is-active' : '')), cv = el('canvas');
        t.title = name + ' · ' + pts.length + ' 个点';
        cv.width = 168; cv.height = 126; t.appendChild(cv); t.appendChild(el('span', '', name));
        curves.drawOn(cv.getContext('2d'), 168, 126, pts, {pad:12, grid:false, points:false, line:3});
        t.addEventListener('click', function () { curves.apply(pts); });
        if (onDelete) {
          var x = el('button', 'tile-x'); x.title = '删除这条曲线'; x.setAttribute('aria-label', '删除 ' + name);
          x.appendChild(svg('<path d="M7 7l10 10M17 7L7 17"/>'));
          x.addEventListener('click', function (e) { e.stopPropagation(); onDelete(); });
          t.appendChild(x);
        }
        grid.appendChild(t);
      }
      curves.library.forEach(function (c) { tile(c.name, c.pts); });
      settings.curves.forEach(function (c, i) {
        tile(c.name, c.pts, function () { settings.curves.splice(i, 1); saveSettings(); curves.grid(); toast('已删除「' + c.name + '」', 'ok'); });
      });
      var add = el('button', 'curve-tile is-empty'); add.title = '保存当前曲线';
      add.appendChild(svg('<path d="M12 6v12M6 12h12"/>'));
      add.addEventListener('click', function () {
        if (!hasCurve()) { toast(curves.hooks.missing, 'warn'); return; }
        toast('已保存为「' + addCustom('我的', curves.hooks.get()) + '」', 'ok');
      });
      grid.appendChild(add);
    };

    // ---------- animation: only while the panel has the user's attention ----------
    var raf = 0, lastDraw = 0;
    var systemMotion=window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if(systemMotion) {
      if(systemMotion.addEventListener)systemMotion.addEventListener('change',kick);
      else if(systemMotion.addListener)systemMotion.addListener(kick);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(loop); }
    function loop(now) {
      var quietFrame=settings.motion===false || !!(systemMotion && systemMotion.matches);
      raf = 0;
      var active = ui.active !== false && document.visibilityState === 'visible' && (ui.attention || ui.hover), again = false, i;
      if (active && (quietFrame || now - lastDraw >= 1000 / 30)) { lastDraw = now; for (i = 0; i < listeners.frame.length; i++) if (listeners.frame[i](now,quietFrame)) again = true; }
      else if (active) again = listeners.frame.length > 0 && (ui.hover || ui.wantsFrames);
      if (again && active && !quietFrame) kick();
    }
    function onFrame(cb) { listeners.frame.push(cb); }

    // AE forwards keys typed in a panel to the comp unless the panel claims them: a Delete meant for a curve
    // point would also delete the selected layers. Claim Delete, Backspace and Esc while the panel has focus.
    function claimKeys() {
      try {
        var cep = window.__adobe_cep__;
        if (!cep || typeof cep.registerKeyEventsInterest !== 'function') return false;
        var mac = /Mac/i.test(navigator.platform);
        cep.registerKeyEventsInterest(JSON.stringify(mac ? [{keyCode:51}, {keyCode:117}, {keyCode:53}] : [{keyCode:8}, {keyCode:46}, {keyCode:27}]));
        return true;
      } catch (e) { return false; }
    }

    function init(hooks) {
      ui.keysClaimed = PREVIEW ? true : claimKeys();
      document.documentElement.classList.toggle('reduce-motion', settings.motion === false);
      document.querySelectorAll('.nav').forEach(function (n) { n.addEventListener('click', function () { go(n.dataset.page); }); });
      document.querySelectorAll('[data-goto]').forEach(function (b) { b.addEventListener('click', function () { go(b.dataset.goto); }); });
      if ($('veilBtn')) $('veilBtn').addEventListener('click', hooks.connect);
      initFrames();
      var lastStatus = 0;
      function poke() { if (ui.active === false) return; if (Date.now() - lastStatus > 700) { lastStatus = Date.now(); if (hooks.status) hooks.status(); } kick(); }
      window.addEventListener('focus', function () { ui.attention = true; poke(); });
      window.addEventListener('blur', function () { ui.attention = false; });
      document.addEventListener('mouseenter', function () { ui.attention = true; poke(); });
      document.addEventListener('mouseleave', function () { if (!document.hasFocus()) ui.attention = false; });
      document.addEventListener('visibilitychange', kick);
      window.addEventListener('resize', function () { curves.draw(); if (hooks.resize) hooks.resize(); });
      if (embedded) w.parent.DoveShell.register(moduleId, {go:go, activate:function (active) { ui.active = active; if (!active) ui.hover = null; else { if (hooks.status) hooks.status(); curves.draw(); kick(); } }});
      if (PREVIEW && w.DoveDemoHost) hooks.connect();
      else if (PREVIEW) { var s = document.createElement('script'); s.src = 'js/demo-host.js'; s.onload = hooks.connect; document.head.appendChild(s); }
      else hooks.connect();
    }

    ui.PREVIEW = PREVIEW; ui.embedded = embedded; ui.active = true; ui.$ = $; ui.el = el; ui.svg = svg; ui.clone = clone; ui.clamp = clamp; ui.round = round; ui.timecode = timecode; ui.own = own;
    ui.settings = settings; ui.saveSettings = saveSettings; ui.toast = toast; ui.setConn = setConn; ui.veil = veil; ui.hideVeil = hideVeil; ui.progress = progress;
    ui.drag = drag; ui.request = request; ui.transportConnect = transportConnect; ui.shortName = shortName; ui.go = go; ui.frames = frames;
    ui.slider = slider; ui.seg = seg; ui.group = group; ui.switchRow = switchRow; ui.note = note; ui.chips = chips; ui.dirs = dirs;
    ui.curves = curves; ui.kick = kick; ui.onFrame = onFrame; ui.init = init; ui.attention = false; ui.hover = null; ui.wantsFrames = false;
    return ui;
  }
  w.DoveUI = {create:create};
})(window);
