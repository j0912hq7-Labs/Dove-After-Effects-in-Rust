/* 德芙 Dove 2.4 — live transition previews on two procedurally painted chocolate shots.
   The transition map is computed from the two pictures like in AE (similarity, brightness,
   a lead colour, contours → smoothed → stretched); a WebGL shader reveals B through it and
   moves the textures one way: A drifts on, B drifts in from behind. */
(function (w) {
    'use strict';
    var FPS = 30;

    // ---------- chocolate shots ----------
    function rng(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
    function roundRect(g, x, y, wd, ht, r) {
        g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + wd - r, y); g.quadraticCurveTo(x + wd, y, x + wd, y + r);
        g.lineTo(x + wd, y + ht - r); g.quadraticCurveTo(x + wd, y + ht, x + wd - r, y + ht); g.lineTo(x + r, y + ht);
        g.quadraticCurveTo(x, y + ht, x, y + ht - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
    }
    // Shot A: a bar of milk chocolate on cream linen, with a strawberry for a colour accent.
    function paintBar(g, W, H, layer) {
        var r = rng(7), i, j, x, y, bg = g.createLinearGradient(0, 0, W * 0.3, H);
        if (layer !== 'subject') {
        bg.addColorStop(0, '#fbefdd'); bg.addColorStop(0.55, '#f0d9b9'); bg.addColorStop(1, '#ddb98e');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        var light = g.createRadialGradient(W * 0.25, H * 0.15, 10, W * 0.25, H * 0.15, W * 0.7);
        light.addColorStop(0, 'rgba(255,255,255,0.55)'); light.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = light; g.fillRect(0, 0, W, H);
        for (i = 0; i < 260; i++) { g.fillStyle = 'rgba(92,52,30,' + (0.05 + r() * 0.12) + ')'; g.beginPath(); g.arc(r() * W, r() * H, 0.6 + r() * 1.8, 0, 6.283); g.fill(); }
        for (i = 0; i < 40; i++) { g.strokeStyle = 'rgba(160,120,80,0.06)'; g.lineWidth = 1; g.beginPath(); y = r() * H; g.moveTo(0, y); g.lineTo(W, y + (r() - 0.5) * 20); g.stroke(); }
        }
        // the bar
        if (layer !== 'background') {
        var bw = W * 0.58, bh = H * 0.5, cx = W * 0.42, cy = H * 0.55;
        g.save(); g.translate(cx, cy); g.rotate(-0.2);
        g.fillStyle = 'rgba(70,35,15,0.35)'; g.filter = 'blur(14px)'; roundRect(g, -bw / 2 + 18, -bh / 2 + 26, bw, bh, 18); g.fill(); g.filter = 'none';
        g.fillStyle = '#2b150b'; roundRect(g, -bw / 2 + 5, -bh / 2 + 9, bw, bh, 16); g.fill();
        var base = g.createLinearGradient(-bw / 2, -bh / 2, bw / 2, bh / 2);
        base.addColorStop(0, '#7a4528'); base.addColorStop(1, '#4a2614');
        g.fillStyle = base; roundRect(g, -bw / 2, -bh / 2, bw, bh, 16); g.fill();
        var cols = 4, rows = 3, pad = bw * 0.035, cw = (bw - pad * (cols + 1)) / cols, ch = (bh - pad * (rows + 1)) / rows;
        for (j = 0; j < rows; j++) for (i = 0; i < cols; i++) {
            x = -bw / 2 + pad + i * (cw + pad); y = -bh / 2 + pad + j * (ch + pad);
            g.fillStyle = '#9a5d37'; roundRect(g, x - 1.5, y - 1.5, cw, ch, 9); g.fill();       // lit bevel
            g.fillStyle = '#2f170b'; roundRect(g, x + 1.5, y + 1.5, cw, ch, 9); g.fill();       // shadow bevel
            var face = g.createLinearGradient(x, y, x + cw, y + ch);
            face.addColorStop(0, '#80492a'); face.addColorStop(0.6, '#5f331b'); face.addColorStop(1, '#4b2714');
            g.fillStyle = face; roundRect(g, x, y, cw, ch, 9); g.fill();
            g.strokeStyle = 'rgba(255,214,170,0.22)'; g.lineWidth = 2; g.beginPath(); g.arc(x + cw / 2, y + ch / 2, Math.min(cw, ch) * 0.22, 3.6, 5.6); g.stroke();
            var gloss = g.createLinearGradient(x, y, x + cw * 0.6, y + ch * 0.6);
            gloss.addColorStop(0, 'rgba(255,236,210,0.28)'); gloss.addColorStop(0.45, 'rgba(255,236,210,0)');
            g.fillStyle = gloss; roundRect(g, x, y, cw, ch, 9); g.fill();
        }
        g.restore();
        }
        if (layer === 'subject') return;
        // strawberry
        g.save(); g.translate(W * 0.83, H * 0.3); g.rotate(0.35);
        g.fillStyle = 'rgba(90,20,10,0.25)'; g.filter = 'blur(8px)'; g.beginPath(); g.ellipse(10, 34, 34, 14, 0, 0, 6.283); g.fill(); g.filter = 'none';
        var berry = g.createRadialGradient(-10, -8, 4, 0, 4, 46);
        berry.addColorStop(0, '#ff6b5e'); berry.addColorStop(0.55, '#d4222e'); berry.addColorStop(1, '#7c0f1c');
        g.fillStyle = berry; g.beginPath(); g.moveTo(0, 44); g.bezierCurveTo(-46, 20, -40, -30, 0, -26); g.bezierCurveTo(40, -30, 46, 20, 0, 44); g.fill();
        g.fillStyle = '#ffe7a8';
        for (i = 0; i < 26; i++) { var a = r() * 6.283, d = r() * 26; g.beginPath(); g.ellipse(Math.cos(a) * d * 0.9, Math.sin(a) * d + 6, 1.4, 2.2, a, 0, 6.283); g.fill(); }
        g.fillStyle = '#3f8f3a';
        for (i = 0; i < 5; i++) { g.save(); g.translate(0, -26); g.rotate(-1.2 + i * 0.6); g.beginPath(); g.ellipse(0, -9, 5, 12, 0, 0, 6.283); g.fill(); g.restore(); }
        g.restore();
        // broken chunks and crumbs
        for (i = 0; i < 6; i++) {
            x = W * (0.66 + r() * 0.28); y = H * (0.7 + r() * 0.22);
            var sz = 9 + r() * 12, rotA = r() * 6.283, pts = [], k;
            for (k = 0; k < 5; k++) { var aa = rotA + k * 1.2566 + (r() - 0.5) * 0.7, rr = sz * (0.65 + r() * 0.45); pts.push([x + Math.cos(aa) * rr, y + Math.sin(aa) * rr * 0.8]); }
            g.fillStyle = 'rgba(60,30,14,0.3)'; g.beginPath(); g.moveTo(pts[0][0] + 3, pts[0][1] + 4);
            for (k = 1; k < 5; k++) g.lineTo(pts[k][0] + 3, pts[k][1] + 4); g.closePath(); g.fill();
            var chunk = g.createLinearGradient(x - sz, y - sz, x + sz, y + sz);
            chunk.addColorStop(0, '#8a5130'); chunk.addColorStop(1, '#43220f');
            g.fillStyle = chunk; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
            for (k = 1; k < 5; k++) g.lineTo(pts[k][0], pts[k][1]); g.closePath(); g.fill();
            g.strokeStyle = 'rgba(255,220,180,0.25)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); g.stroke();
        }
        for (i = 0; i < 30; i++) { g.fillStyle = 'rgba(74,38,20,' + (0.5 + r() * 0.4) + ')'; g.beginPath(); g.arc(W * (0.62 + r() * 0.34), H * (0.62 + r() * 0.34), 1 + r() * 2.2, 0, 6.283); g.fill(); }
    }
    // Shot B: a silk ribbon of melted chocolate over dark cocoa, gold bokeh and a heart truffle.
    function paintSilk(g, W, H, layer) {
        var r = rng(11), i, s, bg = g.createRadialGradient(W * 0.55, H * 0.45, 20, W * 0.5, H * 0.5, W * 0.75);
        if (layer !== 'subject') {
        bg.addColorStop(0, '#6e3d22'); bg.addColorStop(0.5, '#351b0e'); bg.addColorStop(1, '#130905');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        for (i = 0; i < 26; i++) {
            var bx = r() * W, by = r() * H, br = 6 + r() * 26, bo = g.createRadialGradient(bx, by, 0, bx, by, br);
            bo.addColorStop(0, 'rgba(243,210,160,' + (0.08 + r() * 0.18) + ')'); bo.addColorStop(1, 'rgba(243,210,160,0)');
            g.fillStyle = bo; g.beginPath(); g.arc(bx, by, br, 0, 6.283); g.fill();
        }
        function ribbon(yBase, amp, freq, phase, width, twist, light, dark, alpha) {
            var N = 220, k, prev = null;
            for (k = 0; k <= N; k++) {
                s = k / N;
                var x = -0.12 * W + s * 1.24 * W;
                var y = H * (yBase + amp * Math.sin(6.283 * freq * s + phase));
                var dyds = H * amp * 6.283 * freq * Math.cos(6.283 * freq * s + phase) / (1.24 * W);
                var nx = -dyds, ny = 1, nl = Math.sqrt(nx * nx + ny * ny); nx /= nl; ny /= nl;
                var th = 6.283 * twist * s + phase * 0.7, cw = Math.cos(th), hw = H * width * (0.75 + 0.25 * Math.sin(3.14 * s));
                var e1 = [x + nx * hw * cw, y + ny * hw * cw], e2 = [x - nx * hw * cw, y - ny * hw * cw];
                if (prev) {
                    var shade = Math.abs(cw), front = cw > 0, t = 0.25 + 0.75 * Math.pow(shade, 1.4);
                    var c0 = front ? light : dark, rr = Math.round(c0[0] * t), gg = Math.round(c0[1] * t), bb = Math.round(c0[2] * t);
                    var spec = Math.pow(Math.max(0, Math.sin(th * 2 + 0.6)), 18) * (front ? 0.55 : 0.15);
                    rr = Math.min(255, rr + spec * 255); gg = Math.min(255, gg + spec * 220); bb = Math.min(255, bb + spec * 170);
                    g.fillStyle = 'rgba(' + (rr | 0) + ',' + (gg | 0) + ',' + (bb | 0) + ',' + alpha + ')';
                    g.beginPath(); g.moveTo(prev[0][0], prev[0][1]); g.lineTo(e1[0], e1[1]); g.lineTo(e2[0], e2[1]); g.lineTo(prev[1][0], prev[1][1]); g.closePath(); g.fill();
                }
                prev = [e1, e2];
            }
        }
        ribbon(0.6, 0.12, 0.9, 0.4, 0.23, 1.1, [222, 156, 102], [124, 70, 40], 1);
        ribbon(0.36, 0.08, 1.3, 2.1, 0.06, 1.6, [246, 214, 162], [170, 120, 70], 0.9);
        }
        // heart truffle
        if (layer !== 'background') {
        g.save(); g.translate(W * 0.8, H * 0.74); g.rotate(-0.15);
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.filter = 'blur(10px)'; g.beginPath(); g.ellipse(4, 40, 52, 14, 0, 0, 6.283); g.fill(); g.filter = 'none';
        var hg = g.createRadialGradient(-16, -18, 4, 0, 0, 70);
        hg.addColorStop(0, '#a8643a'); hg.addColorStop(0.45, '#5e3019'); hg.addColorStop(1, '#221006');
        g.fillStyle = hg; g.beginPath(); g.moveTo(0, 42);
        g.bezierCurveTo(-62, 4, -44, -46, 0, -20); g.bezierCurveTo(44, -46, 62, 4, 0, 42); g.fill();
        g.fillStyle = 'rgba(255,230,200,0.5)'; g.beginPath(); g.ellipse(-20, -16, 12, 5, -0.6, 0, 6.283); g.fill();
        g.strokeStyle = 'rgba(243,210,160,0.85)'; g.lineWidth = 2.2; g.beginPath();
        for (i = 0; i < 5; i++) { g.moveTo(-24 + i * 12, -4 + (i % 2) * 6); g.quadraticCurveTo(-18 + i * 12, -14, -12 + i * 12, -4 + ((i + 1) % 2) * 6); }
        g.stroke();
        g.restore();
        }
        if (layer === 'subject') return;
        for (i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,236,200,' + (0.25 + r() * 0.6) + ')'; g.beginPath(); g.arc(r() * W, r() * H * 0.9, 0.5 + r() * 1.3, 0, 6.283); g.fill(); }
    }
    var shotCache = null;
    function shots() {
        if (shotCache) return shotCache;
        var W = 640, H = 360, a = document.createElement('canvas'), b = document.createElement('canvas');
        a.width = b.width = W; a.height = b.height = H;
        paintBar(a.getContext('2d'), W, H); paintSilk(b.getContext('2d'), W, H);
        shotCache = {a:a, b:b, width:W, height:H};
        return shotCache;
    }
    // The three workspaces share these exact subjects and backdrops. Separate cards preserve
    // real camera parallax and let element previews pass behind the chocolate foreground.
    var layerCache = {};
    function layers(which) {
        which = which === 'b' ? 'b' : 'a';
        if (layerCache[which]) return layerCache[which];
        var W = 640, H = 360, scene = document.createElement('canvas'), subject = document.createElement('canvas');
        scene.width = subject.width = W; scene.height = subject.height = H;
        var paint = which === 'a' ? paintBar : paintSilk;
        paint(scene.getContext('2d'), W, H, 'background'); paint(subject.getContext('2d'), W, H, 'subject');
        layerCache[which] = {scene:scene, subject:subject, width:W, height:H,
            anchor:which === 'a' ? [W * 0.42, H * 0.55] : [W * 0.8, H * 0.74]};
        return layerCache[which];
    }
    w.DoveArt = {shots:shots, layers:layers};

    // ---------- shared signed progress curve ----------
    function curveFn(pts) {
        var points = w.DoveCurve.clean(pts);
        return function (u) { return w.DoveCurve.evaluate(points, u); };
    }

    // ---------- transition map (CPU, like the MAP comp) ----------
    var MW = 160, MH = 90, pixCache = null, mapCache = {};
    function pixels() {
        if (pixCache) return pixCache;
        var s = shots(), c = document.createElement('canvas'), g = c.getContext('2d'), out = {};
        c.width = MW; c.height = MH;
        [['a', s.a], ['b', s.b]].forEach(function (e) { g.drawImage(e[1], 0, 0, MW, MH); out[e[0]] = g.getImageData(0, 0, MW, MH).data; });
        pixCache = out; return out;
    }
    function boxBlur(src, r) {
        if (r < 1) return src;
        var tmp = new Float32Array(src.length), out = new Float32Array(src.length), x, y, k, acc, n;
        for (y = 0; y < MH; y++) for (x = 0; x < MW; x++) { acc = 0; n = 0; for (k = -r; k <= r; k++) { var xx = Math.min(MW - 1, Math.max(0, x + k)); acc += src[y * MW + xx]; n++; } tmp[y * MW + x] = acc / n; }
        for (y = 0; y < MH; y++) for (x = 0; x < MW; x++) { acc = 0; n = 0; for (k = -r; k <= r; k++) { var yy = Math.min(MH - 1, Math.max(0, y + k)); acc += tmp[yy * MW + x]; n++; } out[y * MW + x] = acc / n; }
        return out;
    }
    function stripe(i) { var s = (i * 2654435761 + 1013904223) >>> 0; s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    function buildMap(p, swap) {
        var key = [swap, !!p.doveSolo, p.mapSimilar, p.mapLuma, p.lumaBright, p.mapColor, p.colorRange, p.mapEdges, p.mapSlices, p.sliceCount, p.smooth, p.bridgeColor.join(',')].join('|');
        if (mapCache[key]) return mapCache[key];
        var px = pixels(), A = swap ? px.b : px.a, B = swap ? px.a : px.b, n = MW * MH, la = new Float32Array(n), lb = new Float32Array(n), i;
        for (i = 0; i < n; i++) { la[i] = (0.2126 * A[i * 4] + 0.7152 * A[i * 4 + 1] + 0.0722 * A[i * 4 + 2]) / 255; lb[i] = (0.2126 * B[i * 4] + 0.7152 * B[i * 4 + 1] + 0.0722 * B[i * 4 + 2]) / 255; }
        var w = {s:p.mapSimilar, l:p.mapLuma, c:p.mapColor, e:p.mapEdges, sl:p.mapSlices || 0}, sum = w.s + w.l + w.c + w.e + w.sl;
        var single = p.doveSolo && sum === w.s;
        if (single) { w.s = 1; sum = 1; }
        if (sum <= 0) { w.l = 1; sum = 1; }
        var m = new Float32Array(n), bc = p.bridgeColor, tol = p.colorRange * 0.006, soft = 0.1 + p.colorRange * 0.004, N = Math.max(3, p.sliceCount || 12);
        for (i = 0; i < n; i++) {
            var x = i % MW, y = (i / MW) | 0, v = 0;
            if (w.s) v += w.s * Math.abs(la[i] - lb[i]);
            if (w.l) v += w.l * (p.lumaBright ? 1 - lb[i] : lb[i]);
            if (w.c) {
                var dr = B[i * 4] / 255 - bc[0], dg = B[i * 4 + 1] / 255 - bc[1], db = B[i * 4 + 2] / 255 - bc[2], dist = Math.sqrt(dr * dr + dg * dg + db * db) / 1.732;
                var match = 1 - Math.min(1, Math.max(0, (dist - tol) / soft));
                v += w.c * (1 - match);
            }
            if (w.e) {
                var xm = Math.max(0, x - 1), xp = Math.min(MW - 1, x + 1), ym = Math.max(0, y - 1), yp = Math.min(MH - 1, y + 1);
                var gx = lb[y * MW + xp] - lb[y * MW + xm], gy = lb[yp * MW + x] - lb[ym * MW + x];
                v += w.e * (1 - Math.min(1, Math.sqrt(gx * gx + gy * gy) * 4));
            }
            if (w.sl) v += w.sl * stripe(Math.floor(y / MH * N));
            m[i] = v / sum;
        }
        // slices keep their hard edges: blur only the rest
        m = boxBlur(m, Math.round(MW * 0.07 * p.smooth / 100 * (1 - 0.8 * w.sl / sum)));
        var sorted = Array.prototype.slice.call(m).sort(function (a, b) { return a - b; }), lo = sorted[Math.floor(n * 0.04)], hi = sorted[Math.floor(n * 0.96)];
        if (!(hi > lo + 0.02)) { lo = 0; hi = 1; }
        var bytes = new Uint8Array(n);
        var contrast = single ? Math.min(1,Math.max(0,p.mapSimilar / 100)) : 1;
        for (i = 0; i < n; i++) bytes[i] = Math.round(255 * (0.5 + contrast * (Math.min(1, Math.max(0, (m[i] - lo) / (hi - lo))) - 0.5)));
        mapCache[key] = bytes;
        var keys = Object.keys(mapCache); if (keys.length > 32) delete mapCache[keys[0]];
        return bytes;
    }

    // ---------- Roto: the demo shots' subjects (the bar in A, the heart truffle in B) as distance fields ----------
    // Same fields as the Roto helper writes: signed around A's subject (0 inside … EDGE on the outline … 1 far),
    // and distance from B's subject. Packed as RGBA: bar signed, bar outside, heart signed, heart outside.
    var EDGE = 0.25, rotoCache = null;
    function edt(on, w, h) {
        var BIG = 1e20, f = new Float64Array(w * h), n = Math.max(w, h), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), i;
        for (i = 0; i < w * h; i++) f[i] = on[i] ? 0 : BIG;
        function pass(off, len, stride) {
            var k = 0, q, s;
            v[0] = 0; z[0] = -BIG; z[1] = BIG;
            for (q = 1; q < len; q++) {
                s = ((f[off + q * stride] + q * q) - (f[off + v[k] * stride] + v[k] * v[k])) / (2 * q - 2 * v[k]);
                while (s <= z[k]) { k--; s = ((f[off + q * stride] + q * q) - (f[off + v[k] * stride] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
                k++; v[k] = q; z[k] = s; z[k + 1] = BIG;
            }
            k = 0;
            for (q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[off + v[k] * stride]; }
            for (q = 0; q < len; q++) f[off + q * stride] = d[q];
        }
        for (i = 0; i < w; i++) pass(i, h, w);
        for (i = 0; i < h; i++) pass(i * w, w, 1);
        for (i = 0; i < w * h; i++) f[i] = f[i] >= BIG / 2 ? n * 2 : Math.sqrt(f[i]);
        return f;
    }
    function fields(m) {
        var n = MW * MH, on = new Uint8Array(n), off = new Uint8Array(n), i, maxIn = 1, maxOut = 1;
        for (i = 0; i < n; i++) { on[i] = m[i] >= 0.5 ? 1 : 0; off[i] = 1 - on[i]; }
        var dIn = edt(off, MW, MH), dOut = edt(on, MW, MH), signed = new Float32Array(n), outside = new Float32Array(n);
        for (i = 0; i < n; i++) { if (on[i]) maxIn = Math.max(maxIn, dIn[i]); maxOut = Math.max(maxOut, dOut[i]); }
        for (i = 0; i < n; i++) {
            signed[i] = on[i] ? EDGE * (1 - Math.min(1, dIn[i] / maxIn)) : EDGE + (1 - EDGE) * Math.min(1, dOut[i] / maxOut);
            outside[i] = 0.12 * (1 - m[i]) + 0.88 * Math.min(1, dOut[i] / maxOut);
        }
        return {signed:boxBlur(signed, 1), outside:boxBlur(outside, 1)};
    }
    function rotoFields() {
        if (rotoCache) return rotoCache;
        var W = 640, H = 360, k = MW / W;
        function mask(draw) {
            var c = document.createElement('canvas'), g = c.getContext('2d'), m = new Float32Array(MW * MH), d, i;
            c.width = MW; c.height = MH; g.fillStyle = '#000'; g.fillRect(0, 0, MW, MH); g.scale(k, k); g.fillStyle = '#fff'; draw(g);
            d = g.getImageData(0, 0, MW, MH).data;
            for (i = 0; i < m.length; i++) m[i] = d[i * 4] / 255;
            return m;
        }
        var bar = fields(mask(function (g) { var bw = W * 0.58, bh = H * 0.5; g.translate(W * 0.42, H * 0.55); g.rotate(-0.2); roundRect(g, -bw / 2, -bh / 2, bw, bh, 16); g.fill(); }));
        var heart = fields(mask(function (g) {
            g.translate(W * 0.8, H * 0.74); g.rotate(-0.15); g.beginPath(); g.moveTo(0, 42);
            g.bezierCurveTo(-62, 4, -44, -46, 0, -20); g.bezierCurveTo(44, -46, 62, 4, 0, 42); g.fill();
        }));
        var bytes = new Uint8Array(MW * MH * 4), i, x, y;
        for (i = 0; i < MW * MH; i++) {
            bytes[i * 4] = Math.round(255 * bar.signed[i]); bytes[i * 4 + 1] = Math.round(255 * bar.outside[i]);
            bytes[i * 4 + 2] = Math.round(255 * heart.signed[i]); bytes[i * 4 + 3] = Math.round(255 * heart.outside[i]);
        }
        // trails for 遮挡擦除: as if the subject swept from left to right (its left edge first), the rest after
        var trail = new Uint8Array(MW * MH * 2), subj = [bar, heart], k, t;
        for (k = 0; k < 2; k++) for (y = 0; y < MH; y++) for (x = 0; x < MW; x++) {
            i = y * MW + x;
            t = subj[k].signed[i] < EDGE ? 0.75 * Math.max(0, Math.min(1, (x / MW - 0.1) / 0.75)) : 0.75 + 0.25 * Math.min(1, (subj[k].signed[i] - EDGE) / (1 - EDGE));
            trail[i * 2 + k] = Math.round(255 * t);
        }
        rotoCache = bytes; rotoTrail = trail;
        return bytes;
    }
    var rotoTrail = null;

    // ---------- WebGL (mirrors the AE layer stack) ----------
    var VS = 'attribute vec2 aP;varying vec2 vUv;void main(){vUv=vec2(aP.x*0.5+0.5,0.5-aP.y*0.5);gl_Position=vec4(aP,0.0,1.0);}';
    var FS = [
        'precision highp float;',
        'varying vec2 vUv;',
        'uniform sampler2D uA,uB,uMap,uRotoF,uRotoT;',
        'uniform float uRoto,uRotoBack,uRotoHold,uRotoSoft,uRotoTurb,uRotoDefocus,uRotoW,uRotoGlow;',
        'uniform float uP,uSoft,uOrganic,uTime,uFlow,uFlowScale,uWig,uBlur,uCA,uGlow,uAspect;',
        'uniform vec3 uReflect;',
        'uniform float uReveal,uE,uG,uHub,uCoverFloor,uCoverMix,uShape,uSliceN,uSliceShift,uSil,uEdge,uEdgeW,uFlash,uSafe,uLeak,uLens,uBloom,uMatch,uMatchR,uZoom,uS0;',
        'uniform vec2 uDir,uTravel,uWinC,uWin0,uWinF,uMatchA,uMatchB;',
        'uniform vec3 uLight,uLeakC;',
        'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
        'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}',
        'vec2 field(vec2 p){return vec2(noise(p),noise(p+vec2(19.1,7.3)))*2.0-1.0;}',
        'vec2 mirror(vec2 uv){return 1.0-abs(mod(uv,2.0)-1.0);}',
        'float ss1(float x){x=clamp(x,0.0,1.0);return x*x*(3.0-2.0*x);}',
        'float nz(float x){return abs(x)<0.0001?(x<0.0?-0.0001:0.0001):x;}',
        'float mapAt(vec2 uv){vec2 o=field(uv*vec2(uAspect,1.0)*2.2+uTime*0.35)*0.035*uOrganic;return texture2D(uMap,clamp(uv+o,0.0,1.0)).r;}',
        'float vis(float c,float m,float s){return smoothstep(c*(1.0+s)-s,c*(1.0+s),m);}',
        // One shot: flow (field drifting along uDir), content wriggle (map-driven), slices sliding one way, soft blur, radial RGB split.
        'vec3 shot(sampler2D tex,vec2 uv,float amp,float phase,float blurK,float ca){',
        ' vec2 q=uv*vec2(uAspect,1.0)*uFlowScale+uTravel*phase;',
        ' vec2 d=field(q)*amp+field(q*1.9+3.1)*amp*0.35;',
        ' d+=(mapAt(uv)-0.5)*2.0*uWig*phase*vec2(uDir.x,uDir.y+0.3);',
        ' float sv=hash(vec2(floor(uv.y*uSliceN),7.0))*0.5+0.5;d.x+=uSliceShift*sv*phase*(uDir.x<-0.2?-1.0:1.0)*uAspect;',
        ' vec2 p=uv+d/vec2(uAspect,1.0);vec3 acc=vec3(0.0);',
        ' for(int i=0;i<5;i++){float a=float(i)*2.39996;vec2 j=vec2(cos(a),sin(a))*blurK*sqrt(float(i)/4.0);',
        '  vec2 s=p+j/vec2(uAspect,1.0),c=s-0.5;',
        '  acc+=vec3(texture2D(tex,mirror(0.5+c*(1.0-ca))).r,texture2D(tex,mirror(s)).g,texture2D(tex,mirror(0.5+c*(1.0+ca))).b);}',
        ' return acc/5.0;}',
        'void main(){',
        // Keep P signed for motion; completion and light envelopes have bounded physical domains.
        ' float P=uP,B=clamp(P,0.0,1.0),EC=clamp(uE,0.0,1.0),bell=max(0.0,sin(3.14159*B)),lens=uLens*pow(bell,0.9);',
        // object match: A's subject travels to B's, B arrives from A's
        // AE runs 物体匹配 then 穿越 on A: the zoom is undone first, then the match
        ' vec2 zv=vUv;if(uReveal>0.5)zv=uWinC+(vUv-uWinC)/(1.0+uZoom*EC*EC);',
        ' vec2 uvA=zv,uvB=vUv;',
        ' if(uMatch>0.0){float ta=uMatch*P,tb=uMatch*(1.0-P);',
        '  uvA=uMatchA+(zv-mix(uMatchA,uMatchB,ta))/nz(mix(1.0,uMatchR,ta));',
        '  uvB=uMatchB+(vUv-mix(uMatchB,uMatchA,tb))/nz(mix(1.0,1.0/uMatchR,tb));}',
        ' vec3 a=shot(uA,uvA,uFlow*sin(1.5708*B),P,uBlur*pow(B,1.5),-uCA*P+lens);',
        ' vec3 b=shot(uB,uvB,uFlow*sin(1.5708*(1.0-B)),P-1.0,uBlur*pow(1.0-B,1.5),uCA*(1.0-P)+lens);',
        ' vec3 c;',
        // Roto (like the AE comp): B shows where the field is below the front F; 主体留存 keeps A where it is below K.
        // The edge dissolves: the field is read through turbulence, feathered, B is defocused along it, and a fog light sits on it.
        ' if(uRoto>0.5){',
        '  vec2 tq=vUv*vec2(uAspect,1.0)*2.6+uTime*0.5;vec2 ruv=clamp(vUv+(field(tq)*0.7+field(tq*2.1+5.0)*0.3)*0.04*uRotoTurb,0.0,1.0);',
        '  vec4 R=texture2D(uRotoF,ruv);float sA=uRotoBack>0.5?R.b:R.r,oB=uRotoBack>0.5?R.g:R.a;',
        '  vec2 TT=texture2D(uRotoT,ruv).ra;float tr=uRotoBack>0.5?TT.y:TT.x;',
        '  float f=uRoto<1.5?oB:(uRoto>3.5?tr:sA),F,K=0.0,op=1.0,hs=0.35+0.5*uRotoHold,kf=sA;',
        '  if(uRoto<1.5){F=P<uRotoHold?0.13:0.13+0.95*ss1((P-uRotoHold)/(1.0-uRotoHold));op=ss1(P/uRotoHold);}',
        '  else if(uRoto<2.5){F=-0.03+1.1*P;op=ss1(P/0.06);}',
        '  else if(uRoto<3.5){F=0.23+0.85*ss1(P/(hs+0.05));K=0.25*(1.0-ss1((P-hs)/(1.0-hs)));op=ss1(P/0.06);}',
        '  else{F=-0.02+1.1*P;K=0.25*(1.0-ss1((P-0.7)/0.3));op=ss1(P/0.06);}',
        '  float s=max(0.006,uRotoSoft),show=1.0-smoothstep(F-s,F+0.0001,f),keep=uRoto>2.5?smoothstep(K-s,K+0.0001,kf):1.0;',
        '  float m=show*keep*op,edge=4.0*m*(1.0-m);',
        '  vec3 bd=shot(uB,uvB,0.0,0.0,uRotoDefocus*edge,lens);',
        '  c=mix(a,mix(b,bd,edge),m);',
        '  float fogb=smoothstep(F-uRotoW*2.0,F-uRotoW*0.5,f)*(1.0-smoothstep(F,F+uRotoW,f));',
        '  c=1.0-(1.0-c)*(1.0-uLight*fogb*uRotoGlow*pow(bell,1.1));',
        ' }else if(uReveal>0.5){',
        '  vec2 cen=mix(uWinC,vec2(0.5),uHub>=0.0?uHub:EC),q=(vUv-cen)*vec2(uAspect,1.0);',
        '  vec2 hs=vec2(mix(uWin0.x,uWinF.x,EC)*(uShape>0.5&&uShape<1.5?1.0:uG),mix(uWin0.y,uWinF.y,uHub>=0.0?EC:pow(EC,1.1))*uG)*0.5;',
        '  float sd;',
        '  if(uShape<0.5)sd=length(q)-hs.y;',
        '  else{float rr=uShape>1.5?min(hs.x,hs.y)*0.24*(1.0-EC):0.0;vec2 dq=abs(q)-hs+rr;sd=length(max(dq,0.0))+min(max(dq.x,dq.y),0.0)-rr;}',
        '  float mask=1.0-smoothstep(-0.006,0.006,sd);',
        '  float eb=clamp(uE*1.12,0.0,1.0),sb=mix(uS0,1.0,eb)*(1.0+0.05*(1.0-eb)*uG);',
        '  sb+=uCoverMix*max(0.0,uCoverFloor-sb);',
        '  vec3 bw=shot(uB,0.5+(vUv-mix(uWinC,vec2(0.5),uHub>=0.0?uHub:eb))/nz(sb),0.0,0.0,0.0,lens);',
        '  c=mix(a,bw,mask);',
        '  c+=uLight*uEdge*1.2*(1.0-EC)*uG*(1.0-smoothstep(0.0,0.012,abs(sd)));',
        ' }else{',
        '  if(uSil>0.0){float L=dot(b,vec3(0.2126,0.7152,0.0722)),k=smoothstep(0.42,0.64,L),x=smoothstep(0.06,0.7,P);b=1.0-(1.0-b)*(1.0-uLight*k*uSil*(1.0-x));}',
        // A's region in A's space, as AE wipes A's still and the B mattes (物体匹配 moves it)
        '  float m=mapAt(mirror(uvA)),s=max(0.001,uSoft);',
        '  float va=vis(B,m,s);',
        '  c=mix(b,a,va);',
        '  if(uReflect.z<0.0)c=a+(1.0-a)*b*(1.0-va)*uReflect.x;',
        '  if(uReflect.z>0.0)c=b+(1.0-b)*a*va*uReflect.y;',
        '  float band=max(0.0,vis(clamp(P-uEdgeW,0.0,1.0),m,s)-vis(B,m,s));',
        '  c+=uLight*band*uEdge*1.2*min(1.0,bell*3.0);',
        ' }',
        ' vec3 lamp=uLight*uFlash*0.75*pow(bell,3.0);',
        ' c+=mix(lamp,lamp*(vec3(1.0)-clamp(c,0.0,1.0)),uSafe);',
        ' vec2 lp=vec2(0.5)+uDir*(P*1.6-0.8);float lk=1.0-smoothstep(0.0,0.85*max(uAspect,1.0),length((vUv-lp)*vec2(uAspect,1.0)));',
        ' c=1.0-(1.0-c)*(1.0-uLeakC*lk*uLeak*0.95*pow(bell,1.4));',
        ' c+=max(c-0.63,0.0)*uBloom*1.2*pow(bell,0.9);',
        ' float g=uGlow*bell*bell;c+=max(c-0.55,0.0)*g*1.6;',
        ' gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);}'
    ].join('\n');

    function Renderer(width, height) {
        var canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        var gl = canvas.getContext('webgl', {preserveDrawingBuffer:true, antialias:false});
        if (!gl) throw new Error('WebGL unavailable');
        function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
        var prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        gl.useProgram(prog);
        var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        var loc = gl.getAttribLocation(prog, 'aP'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        function texture(unit) {
            var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            return t;
        }
        var s = shots();
        this.texA = texture(0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.a);
        this.texB = texture(1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.b);
        this.texMap = texture(2);
        this.texRoto = texture(3); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MW, MH, 0, gl.RGBA, gl.UNSIGNED_BYTE, rotoFields());
        this.texTrail = texture(4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, MW, MH, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, rotoTrail);
        var U = {}; this.u = function (name) { if (!(name in U)) U[name] = gl.getUniformLocation(prog, name); return U[name]; };
        this.canvas = canvas; this.gl = gl; this.lastMap = null;
    }
    var HOLD = 0.4;
    function spanOf(p) { return Math.max(4, Math.round(p.durationFrames)) / FPS; }
    function v(p, k, d) { return typeof p[k] === 'number' ? p[k] : d; }
    function col(p, k, d) { var c = p[k] || d; return [c[0], c[1], c[2]]; }
    // Window sizes in "frame height" units, like windowGeometry() in AE.
    // B's start size as jsx/live.jsx windowCover() makes it: raised until a 160 % mirror covers the part of the window
    // inside the frame (frame height = 1)
    function coverS0(p, aspect, g, wx, wy) {
        var W = aspect, H = 1, cx = Math.max(0, Math.min(1, wx)) * W, cy = Math.max(0, Math.min(1, wy)) * H, pad = W * (0.05 * v(p, 'organic', 35) / 100 + 0.008 + 0.06 * v(p, 'softness', 45) / 100), s0 = g.s0;
        function needFor(s) {
            var worst = 1, i, e, e1, sc, ww, wh, cxw, cyw, bx, by, x0, x1, y0, y1, kx;
            for (i = 0; i <= 40; i++) {
                e = i / 40; e1 = Math.min(1, e * 1.12); sc = s + (1 - s) * e1;
                ww = g.w0 + (g.wF - g.w0) * e + pad; wh = g.h0 + (g.hF - g.h0) * Math.pow(e, 1.1) + pad;
                cxw = cx + (W / 2 - cx) * e; cyw = cy + (H / 2 - cy) * e; bx = cx + (W / 2 - cx) * e1; by = cy + (H / 2 - cy) * e1;
                x0 = Math.max(0, cxw - ww / 2); x1 = Math.min(W, cxw + ww / 2); y0 = Math.max(0, cyw - wh / 2); y1 = Math.min(H, cyw + wh / 2);
                if (x1 <= x0 || y1 <= y0) continue;
                kx = Math.max(Math.max(bx - x0, x1 - bx) / (sc * W / 2), Math.max(by - y0, y1 - by) / (sc * H / 2));
                if(p.doveHub && g.kind===0)kx=Math.max(Math.min(ww,W+2*Math.abs(cx-W/2))/(sc*W),Math.min(ww,H+2*Math.abs(cy-H/2))/(sc*H));
                if (kx > worst) worst = kx;
            }
            return worst;
        }
        while (needFor(s0) * 100 > 160 && s0 < 1) s0 = Math.min(1, s0 + 0.02);
        return s0;
    }
    function windowShape(p, aspect) {
        var z = v(p, 'winSize', 22) / 100, minWH = Math.min(aspect, 1), diag = Math.sqrt(aspect * aspect + 1), kind = v(p, 'winShape', 0), g = {kind:kind};
        if (kind === 0) { g.w0 = g.h0 = z * minWH * 1.2; g.wF = g.hF = diag * 1.08; g.s0 = Math.min(0.95, Math.max(0.15, g.w0 * 1.35 / minWH)); }
        else if (kind === 1) { g.w0 = aspect * 1.15; g.h0 = z * 0.5; g.wF = aspect * 1.15; g.hF = 1.15; g.s0 = Math.min(0.9, Math.max(0.3, g.h0 * 2.6)); }
        else { g.w0 = z * aspect * 1.3; g.h0 = z * 1.3; g.wF = aspect * 1.15; g.hF = 1.15; g.s0 = Math.min(0.95, Math.max(0.12, z * 1.3)); }
        return g;
    }
    // Draws params p at loop time t: A→B, hold, then B→A (a fresh transition, never a rewind).
    Renderer.prototype.frame = function (p, t) {
        var gl = this.gl, u = this.u, span = spanOf(p), half = HOLD + span + HOLD, lt = ((t % (half * 2)) + half * 2) % (half * 2);
        var back = lt >= half, local = Math.floor(((back ? lt - half : lt) - HOLD) * FPS + 1e-6) / FPS;
        var curve = curveFn(p.curve), uu = Math.max(0, Math.min(1, local / span)), P = curve(uu);
        var hold = v(p, 'winHold', 35) / 100, E = curve(Math.max(0, Math.min(1, (uu - hold) / Math.max(0.0001, 1 - hold)))), G0 = Math.min(1, uu / 0.12), G = G0 * G0 * (3 - 2 * G0);
        if (local < 0) { P = 0; E = 0; G = 0; }
        var map = buildMap(p, back);
        if (this.lastMap !== map) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.texMap); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, MW, MH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, map); this.lastMap = map; }
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.uniform1i(u('uA'), back ? 1 : 0); gl.uniform1i(u('uB'), back ? 0 : 1); gl.uniform1i(u('uMap'), 2);
        var aspect = this.canvas.width / this.canvas.height, rad = (p.flowAngle || 0) * Math.PI / 180, dir = [Math.cos(rad), Math.sin(rad)];
        var travel = 0.9 * (p.flowSize / 100 + 0.3);
        gl.uniform1f(u('uP'), P); gl.uniform1f(u('uSoft'), Math.max(0.02, p.softness / 100)); gl.uniform1f(u('uOrganic'), p.organic / 100);
        gl.uniform1f(u('uTime'), local); gl.uniform1f(u('uAspect'), aspect);
        gl.uniform1f(u('uFlow'), 0.06 * p.flow / 100); gl.uniform1f(u('uFlowScale'), 1 / (0.12 + 0.5 * p.flowSize / 100));
        gl.uniform2f(u('uDir'), dir[0], dir[1]); gl.uniform2f(u('uTravel'), dir[0] * travel, dir[1] * travel);
        gl.uniform1f(u('uWig'), 0.03 * p.wriggle / 100); gl.uniform1f(u('uBlur'), 0.02 * p.blur / 100);
        gl.uniform1f(u('uCA'), 0.012 * p.rgb / 100); gl.uniform1f(u('uGlow'), p.glow / 100);
        // 2.2: window, slices, silhouette, light, lens, match (the outgoing shot's subject hosts the window)
        var ax = v(p, 'matchAX', 50) / 100, ay = v(p, 'matchAY', 50) / 100, bx = v(p, 'matchBX', 50) / 100, by = v(p, 'matchBY', 50) / 100, r = v(p, 'matchScale', 100) / 100;
        var wx = v(p, 'winX', 50) / 100, wy = v(p, 'winY', 50) / 100;
        if (back) { var tx = ax, ty = ay; ax = bx; ay = by; bx = tx; by = ty; r = 1 / r; wx = ax; wy = ay; }
        var win = windowShape(p, aspect), hub=-1;
        if(p.doveHub && win.kind===0) {
            var release=Math.min(1-1/Math.max(2,v(p,'durationFrames',12)-1),Math.max(hold,v(p,'peak',50)/100));
            var ht=Math.min(1,Math.max(0,(uu-release)/(1-release)));
            var level=Math.max(0,Math.min(1,v(p,'master',100)/100));
            hub=1-level*level*(1-ht*ht*ht*(10+ht*(-15+6*ht)));
        }
        gl.uniform1f(u('uHub'),hub);
        var minScale=0, coverMix=1, dx=Math.abs(2*wx-1), dy=Math.abs(2*wy-1);
        if (hub>=0 && p.doveEdgeCover===2 && !(p._edgeMode && !p._edgeMode[2])) {
            var reach=Math.max(dx,dy), blend=Math.max(0,Math.min(1,(reach-0.46)/0.32));
            coverMix=blend*blend*(3-2*blend);
            minScale=1+reach*(1-hub);
        }
        if (hub>=0 && p.doveEdgeCover===1 && Math.max(dx,dy)>0.56 && !(p._edgeMode && !p._edgeMode[2])) {
            var pad=aspect*(0.05*v(p,'organic',35)/100+0.008+0.06*v(p,'softness',45)/100);
            var dia=win.w0+pad+(win.wF-win.w0)*Math.min(1,Math.max(0,E));
            minScale=Math.max(Math.min(dia/aspect,1+dx*(1-hub)),Math.min(dia,1+dy*(1-hub)))/1.58;
        }
        gl.uniform1f(u('uCoverFloor'),minScale); gl.uniform1f(u('uCoverMix'),coverMix);
        gl.uniform1f(u('uReveal'), v(p, 'reveal', 0)); gl.uniform1f(u('uE'), E); gl.uniform1f(u('uG'), G); gl.uniform1f(u('uShape'), win.kind);
        gl.uniform2f(u('uWinC'), wx, wy); gl.uniform2f(u('uWin0'), win.w0, win.h0); gl.uniform2f(u('uWinF'), win.wF, win.hF);
        gl.uniform1f(u('uS0'), coverS0(p, aspect, win, wx, wy)); gl.uniform1f(u('uZoom'), v(p, 'winZoom', 0) / 100 * 2);
        gl.uniform1f(u('uSliceN'), Math.max(3, v(p, 'sliceCount', 12))); gl.uniform1f(u('uSliceShift'), 0.35 * v(p, 'sliceShift', 0) / 100);
        gl.uniform1f(u('uSil'), v(p, 'silhouette', 0) / 100);
        gl.uniform1f(u('uEdge'), v(p, 'edgeGlow', 0) / 100); gl.uniform1f(u('uEdgeW'), 0.02 + 0.006 * v(p, 'edgeWidth', 12));
        gl.uniform1f(u('uFlash'), v(p, 'flash', 0) / 100); gl.uniform1f(u('uLeak'), v(p, 'leak', 0) / 100);
        gl.uniform1f(u('uSafe'), v(p, 'highlightSafe', 0) === 1 ? 1 : 0);
        gl.uniform3f(u('uReflect'), v(p, 'inLight', 65) / 100, v(p, 'outLight', 0) / 100,
            v(p, 'reflection', 0) === 1 ? (uu < 0.5 ? -1 : 1) : 0);
        gl.uniform1f(u('uLens'), 0.012 * v(p, 'lensCA', 0) / 100); gl.uniform1f(u('uBloom'), v(p, 'bloom', 0) / 100);
        gl.uniform1f(u('uMatch'), v(p, 'match', 0) / 100); gl.uniform1f(u('uMatchR'), r);
        gl.uniform2f(u('uMatchA'), ax, ay); gl.uniform2f(u('uMatchB'), bx, by);
        var roto = v(p, 'roto', 0);
        gl.uniform1f(u('uRoto'), roto); gl.uniform1i(u('uRotoF'), 3); gl.uniform1i(u('uRotoT'), 4); gl.uniform1f(u('uRotoBack'), back ? 1 : 0);
        if (roto) {
            gl.uniform1f(u('uRotoHold'), v(p, 'hold', 35) / 100); gl.uniform1f(u('uRotoSoft'), 0.01 + 0.1 * v(p, 'feather', 45) / 100);
            gl.uniform1f(u('uRotoTurb'), v(p, 'turbulence', 40) / 100); gl.uniform1f(u('uRotoDefocus'), 0.03 * v(p, 'defocus', 50) / 100);
            gl.uniform1f(u('uRotoW'), 0.02 + 0.006 * v(p, 'glowWidth', 14)); gl.uniform1f(u('uRotoGlow'), 0.8 * v(p, 'rotoGlow', 25) / 100);
        }
        var lc = col(p, 'lightColor', [1, 0.95, 0.88]), kc = col(p, 'leakColor', [1, 0.52, 0.22]);
        gl.uniform3f(u('uLight'), lc[0], lc[1], lc[2]); gl.uniform3f(u('uLeakC'), kc[0], kc[1], kc[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return this.canvas;
    };
    function loopLength(p) { return (HOLD * 2 + spanOf(p)) * 2; }
    // Still for cards: the first transition about half-way through.
    function stillTime(p) { return HOLD + spanOf(p) * (v(p, 'reveal', 0) ? 0.55 : 0.48); }

    w.DovePreview = {
        Renderer:Renderer, shots:shots, loopLength:loopLength, stillTime:stillTime, fps:FPS, curve:curveFn,
        supported:function () { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl')); } catch (e) { return false; } }
    };
})(window);
