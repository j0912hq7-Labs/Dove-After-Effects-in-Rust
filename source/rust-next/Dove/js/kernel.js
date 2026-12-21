/* 德芙 Dove 2.3 — signature core. The signature is vector outline data drawn on canvas, not text
   or an image; requests to AE are signed only while it is intact and visibly on screen.
   2.7.2 draws the author's PeiBaoFlow signature in the policed footer again, as 2.6.0 did. */
(function (w) {
    'use strict';
    var DATA = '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';
    var KEY = [2682861983, 683461985];
    var payload = null, sealHex = '', state = {ok:false, checkedAt:0, strikes:0, locked:false, graceUntil:0}, listeners = [];
    var MIN_W = 120, MIN_H = 15;

    function fnv(s) { var h = 0x811c9dc5, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0; } return h >>> 0; }
    function hex(n) { var s = (n >>> 0).toString(16); while (s.length < 8) s = '0' + s; return s; }
    function decode() {
        if (payload) return payload;
        var bin = atob(DATA), out = '', s = KEY[0] >>> 0, i;
        for (i = 0; i < bin.length; i++) {
            s = (Math.imul(s, 1103515245) + (KEY[1] >>> 0)) >>> 0;
            out += String.fromCharCode(bin.charCodeAt(i) ^ ((s >>> 16) & 255));
        }
        sealHex = hex(fnv(out));
        payload = JSON.parse(out);
        payload.paths = payload.p.map(function (d) { return new Path2D(d); });
        return payload;
    }

    // ---------- drawing ----------
    var mounts = [];
    function ease(t) { t = Math.max(0, Math.min(1, t)); return 1 - Math.pow(1 - t, 3); }
    function paint(m, now) {
        var d = decode(), c = m.canvas, g = c.getContext('2d'), dpr = w.devicePixelRatio || 1;
        var cw = c.clientWidth, ch = c.clientHeight;
        if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); }
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
        var pad = m.pad, scale = Math.min((c.width - pad * 2 * dpr) / d.w, (c.height - pad * 2 * dpr) / d.h);
        var ox = (c.width - d.w * scale) / 2, oy = (c.height - d.h * scale) / 2;
        var t = (now - m.born) / 1000, reveal = ease(t / 1.15);
        g.save();
        if (reveal < 1) { g.beginPath(); g.rect(0, 0, ox + d.w * scale * reveal + 8 * dpr, c.height); g.clip(); }
        g.translate(ox, oy); g.scale(scale, scale);
        var gold = g.createLinearGradient(d.g, 0, d.w, d.h), i;
        gold.addColorStop(0, '#f7e3c2'); gold.addColorStop(0.5, '#e4b57e'); gold.addColorStop(1, '#bf8550');
        g.fillStyle = gold;
        for (i = 0; i < d.paths.length; i++) g.fill(d.paths[i]);
        // silk sheen sweeping across the name every few seconds
        var cycle = (t % 5.5) / 1.4, name = d.paths[d.paths.length - 1];
        if (cycle < 1 && reveal >= 1) {
            g.save(); g.clip(name);
            var x = d.g + (d.w - d.g + 60) * cycle - 30, sheen = g.createLinearGradient(x - 26, 0, x + 26, d.h);
            sheen.addColorStop(0, 'rgba(255,248,236,0)'); sheen.addColorStop(0.5, 'rgba(255,248,236,0.75)'); sheen.addColorStop(1, 'rgba(255,248,236,0)');
            g.fillStyle = sheen; g.fillRect(d.g - 40, -10, d.w, d.h + 20); g.restore();
        }
        g.restore();
        if (reveal >= 1) m.painted = now;
    }
    function tick(now) {
        for (var i = 0; i < mounts.length; i++) if (mounts[i].canvas.isConnected) paint(mounts[i], now);
        w.requestAnimationFrame(tick);
    }

    // ---------- integrity ----------
    function scaleOf(tf) {
        if (!tf || tf === 'none') return 1;
        var m = tf.match(/matrix\(([^)]+)\)/); if (!m) return 0;
        var v = m[1].split(',').map(Number); return Math.abs(v[0] * v[3] - v[1] * v[2]);
    }
    function visible(el) {
        if (!el || !el.isConnected || el.tagName !== 'CANVAS') return false;
        var r = el.getBoundingClientRect();
        if (r.width < MIN_W || r.height < MIN_H) return false;
        if (r.left < -1 || r.top < -1 || r.right > w.innerWidth + 1 || r.bottom > w.innerHeight + 1) return false;
        var opacity = 1, n;
        for (n = el; n && n.nodeType === 1; n = n.parentNode) {
            var cs = w.getComputedStyle(n);
            if (cs.display === 'none' || cs.visibility !== 'visible' || cs.contentVisibility === 'hidden') return false;
            if (cs.filter !== 'none' || (cs.clipPath && cs.clipPath !== 'none') || cs.mixBlendMode !== 'normal') return false;
            if (scaleOf(cs.transform) < 0.6) return false;
            opacity *= parseFloat(cs.opacity);
        }
        if (opacity < 0.85) return false;
        var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (hit !== el) return false;
        try {
            var g = el.getContext('2d'), img = g.getImageData(0, 0, el.width, el.height).data, inked = 0, total = 0, i;
            for (i = 3; i < img.length; i += 16) { total++; if (img[i] > 40) inked++; }
            var cover = inked / Math.max(1, total);
            if (cover < 0.04 || cover > 0.7) return false;
        } catch (e) { return false; }
        return true;
    }
    // A panel hidden behind another AE tab (or too small to lay out) stops painting; nothing can be judged
    // then, so the last verdict stands: no new trust and no strike.
    function measurable(m) {
        if (document.visibilityState === 'hidden' || w.innerWidth < 240 || w.innerHeight < 160) return false;
        return !!m.painted && performance.now() - m.painted < 1200;
    }
    function check() {
        var main = null, i, good;
        for (i = 0; i < mounts.length; i++) if (mounts[i].guard) main = mounts[i];
        state.checkedAt = Date.now();
        // During the 1.6 s signing intro the ink is still appearing; after that it must be fully visible.
        if (!main || !decodeOk()) good = false;
        else if (performance.now() < state.graceUntil) good = true;
        else if (!measurable(main)) return state.ok && !state.locked;
        else good = visible(main.canvas);
        if (good) { state.strikes = 0; state.ok = true; }
        else if (++state.strikes >= 2) lock();
        return state.ok && !state.locked;
    }
    function decodeOk() { try { decode(); return sealHex.length === 8; } catch (e) { return false; } }
    function lock() {
        if (state.locked) return;
        state.locked = true; state.ok = false;
        for (var i = 0; i < listeners.length; i++) try { listeners[i](); } catch (ignore) {}
    }

    w.DoveKernel = {
        // Mounts the signature into a canvas. The footer mount (guard:true) is the one that is policed.
        mount:function (canvas, options) {
            options = options || {};
            mounts.push({canvas:canvas, guard:!!options.guard, pad:options.pad || 2, born:performance.now()});
            if (mounts.length === 1) w.requestAnimationFrame(tick);
            if (options.guard) { state.graceUntil = performance.now() + 1600; w.setInterval(check, 1500); }
        },
        token:function (id) {
            if (Date.now() - state.checkedAt > 400) check();
            if (!state.ok || state.locked) return hex(fnv(String(Math.random())));
            return hex(fnv(sealHex + ':' + id + ':silk'));
        },
        onLock:function (fn) { listeners.push(fn); if (state.locked) fn(); },
        locked:function () { return state.locked; }
    };
})(window);
