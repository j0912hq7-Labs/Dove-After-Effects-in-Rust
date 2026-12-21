/* 德芙 Dove 2.8.0 — the shake ball. One state object (the transition's params), two-way bound.
   Ball space: x right, y down, z TOWARD the viewer (closer = bigger); AE's own z points away, so AE rotation matrices
   are conjugated by a z flip before they turn the sphere (toBall) and trackball deltas are flipped back (aeDelta).
   位移 mode: the line from the centre is the BASE vector (shakeX/Y/Z = % of width, % of width, % zoom); the sphere is
   "10%". The view shrinks progressively once the farthest tip (base, or base × strength) would leave the canvas, so the
   handle is always visible. Drag the handle for the two axes of the current view, Shift+drag / wheel / the depth strip
   for the hidden one, double-click to reset.
   旋转 mode: the sphere is a trackball turned to the BASE orientation (shakeRx/Ry/Rz = AE orientation angles, ±30°);
   drag its surface to turn it, wheel or Alt+drag to roll, double-click to reset.
   Readouts go to a DOM element (opts.readout), never into the canvas; opts.frame is an optional second canvas showing
   the picture (real comp aspect) at the live pose. Mouse events only (CEP). Animation runs only while opts.animate(). */
(function (w) {
    'use strict';
    var MODES = {
        pos: {keys: ['shakeX', 'shakeY', 'shakeZ'], max: 50, suffix: '%'},
        rot: {keys: ['shakeRx', 'shakeRy', 'shakeRz'], max: 30, suffix: '°'}
    };
    var AXIS = {x: '#d9534f', y: '#6cc04a', z: '#4a90e2'}, GOLD = '#e2b27b', DEG = Math.PI / 180, STRIP = 32;
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function r1(v) { return Math.round(v * 10) / 10; }
    function hyp(a, b) { return Math.sqrt(a * a + b * b); }
    function mul(A, B) { var o = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], i, j, k; for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) o[i][j] += A[i][k] * B[k][j]; return o; }
    function app(M, v) { return [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]]; }
    function appT(M, v) { return [M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2], M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2], M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2]]; }
    function rotX(a) { var c = Math.cos(a * DEG), s = Math.sin(a * DEG); return [[1, 0, 0], [0, c, -s], [0, s, c]]; }
    function rotY(a) { var c = Math.cos(a * DEG), s = Math.sin(a * DEG); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; }
    // screen = V · ball-space point; the third component is "toward the viewer" (front/back shading)
    var VIEWS = {
        '3d': mul(rotX(-25), rotY(-35)),                    // oblique: x right (a little down), y down, z lower-left
        xy: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],              // 正面: z hidden
        xz: [[1, 0, 0], [0, 0, 1], [0, -1, 0]],             // 俯视: closer is lower
        yz: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]              // 侧视: closer is right
    };
    var EDIT = {'3d': [0, 1, 2], xy: [0, 1, 2], xz: [0, 2, 1], yz: [2, 1, 0]};   // [screen-x axis, screen-y axis, hidden axis]
    var NAMES = ['X', 'Y', 'Z'], COLS = [AXIS.x, AXIS.y, AXIS.z];
    function toBall(M) { return [[M[0][0], M[0][1], -M[0][2]], [M[1][0], M[1][1], -M[1][2]], [-M[2][0], -M[2][1], M[2][2]]]; }
    function aeDelta(d) { return [-d[0], -d[1], d[2]]; }   // a ball-space axis-angle step as the AE-space step it stands for
    function flipZ(v) { return [v[0], v[1], -v[2]]; }
    function dirArrow(x, y) { var a = Math.atan2(y, x) / DEG, k = Math.round(((a % 360) + 360) % 360 / 45) % 8; return ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][k]; }

    function create(canvas, opts) {
        var S = w.DoveShake, R3 = S.rot3, CM = w.DoveCamMath, ctx = canvas.getContext('2d');
        var dpr = Math.max(1, w.devicePixelRatio || 1), size = opts.size || 236, height = Math.round(size * 0.82);
        var cx = (size - STRIP) / 2, cy = height / 2, unit0 = size * 0.027, R = 10 * unit0;   // the sphere is "10%" / "10°"
        canvas.width = Math.round(size * dpr); canvas.height = Math.round(height * dpr); canvas.style.width = size + 'px'; canvas.style.height = height + 'px';
        var state = opts.state, mode = (opts.mode === 'rot') ? 'rot' : 'pos', view = '3d', V = VIEWS[view];
        var onChange = opts.onChange || function () {}, win = opts.window || null, frame = opts.frame || null, fctx = frame ? frame.getContext('2d') : null;
        var drag = null, raf = 0, t0 = Date.now(), scene = null, hover = '', dead = false, zoom = 1, armed = false;   // armed: clicked since the pointer came in, so the wheel is meant for the ball (not for scrolling the page)
        var strip = {x: size - 16, top: 24, bottom: height - 24};

        function on() { return !!state.shakeOn; }
        function amp() { var a = Number(state.shakeAmp); return isFinite(a) ? a / 100 : 1; }
        function chanOn() { return mode === 'pos' ? !(Number(state.shakePos) === 0) : !(Number(state.shakeRot) === 0); }
        function vec() { var k = MODES[mode].keys; return [Number(state[k[0]]) || 0, Number(state[k[1]]) || 0, Number(state[k[2]]) || 0]; }
        function setVec(v) {
            var m = MODES[mode], k = m.keys, i;
            for (i = 0; i < 3; i++) state[k[i]] = clamp(r1(v[i]), -m.max, m.max);
            after();
        }
        function after() { onChange(state); rebuildScene(); readout(); draw(); }
        function release() { if (opts.onRelease) opts.onRelease(state); }
        function compSize() { return {W: (win && win.W) || 1080, H: (win && win.H) || 1920, fps: (win && win.fps) || 60, len: (win && win.len) || 0.8, cutU: (win && typeof win.cutU === 'number') ? win.cutU : 0.4}; }
        function rebuildScene() {
            try { var c = compSize(); scene = opts.scene ? opts.scene(state) : S.scene(S.geometry(c.W, c.H), S.clean(state), {t0: 0, t1: c.len, fps: c.fps, cut: c.cutU * c.len}); }
            catch (e) { scene = null; }
        }
        var reduced = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)');
        function animating() {
            var app = document.documentElement;
            return !dead && canvas.isConnected !== false && !(reduced && reduced.matches) &&
                !(app && app.classList && app.classList.contains('reduce-motion')) &&
                (typeof opts.animate === 'function' ? opts.animate() : opts.animate !== false);
        }
        function preferenceChanged() {
            if (raf) { w.cancelAnimationFrame(raf); raf = 0; }
            if (!dead && canvas.isConnected !== false) draw();
        }
        if (reduced && reduced.addEventListener) reduced.addEventListener('change', preferenceChanged);
        else if (reduced && reduced.addListener) reduced.addListener(preferenceChanged);
        function live() {   // the pose at this instant of the preview loop (null in the rest gap or when nothing shakes)
            if (!scene || !scene.on || !animating()) return null;
            var period = scene.len + 0.6, tt = ((Date.now() - t0) / 1000) % period;
            if (tt > scene.len) return null;
            return S.pose(scene, scene.t0 + tt);
        }

        // ---- projection ----
        function scr(v) { var q = app(V, v), s = unit0 * zoom; return [cx + q[0] * s, cy + q[1] * s, q[2]]; }
        // distance from the centre to the safe edge of the canvas along a screen direction, less the handle
        function boundary(dx, dy) {
            var best = 1e9;
            if (dx > 1e-9) best = Math.min(best, (size - STRIP - 6 - cx) / dx);
            if (dx < -1e-9) best = Math.min(best, (6 - cx) / dx);
            if (dy > 1e-9) best = Math.min(best, (height - 6 - cy) / dy);
            if (dy < -1e-9) best = Math.min(best, (6 - cy) / dy);
            return Math.max(20, best - 10);
        }
        function knee(lmax) { return Math.min(Math.max(R * 1.05, 0.6 * lmax), 0.9 * lmax); }
        // screen length shown for an unzoomed tip distance r: itself up to the knee, then eased toward the edge
        function reach(r, dx, dy) {
            var lmax = boundary(dx, dy), r0 = knee(lmax), k = 0.6 * size;
            if (r <= r0) return r;
            return r0 + (lmax - r0) * (1 - Math.exp(-(r - r0) / k));
        }
        function unreach(L, dx, dy) {   // inverse of reach(); null when L lies beyond what this direction can show
            var lmax = boundary(dx, dy), r0 = knee(lmax), k = 0.6 * size, f;
            if (L <= r0) return L;
            f = (L - r0) / (lmax - r0);
            if (f >= 0.999) return null;
            return r0 - k * Math.log(1 - f);
        }
        function fit() {   // the zoom that keeps the farthest tip (base, or base × strength) inside the canvas
            var v, g, q, r, l;
            zoom = 1;
            if (mode !== 'pos') return;
            v = vec(); g = Math.max(1, amp()); q = app(V, v); l = hyp(q[0], q[1]); r = unit0 * l * g;
            if (r < 1e-6) return;
            zoom = reach(r, q[0] / l, q[1] / l) / r;
        }
        // canvas point -> the two editable axes of the base vector (the hidden one is kept); exact inverse of the fit
        function solve(tx, ty) {
            var e = EDIT[view], i = e[0], j = e[1], k = e[2], v = vec(), g = Math.max(1, amp()), dx = tx - cx, dy = ty - cy, L = hyp(dx, dy);
            var ux = 0, uy = 0, r = 0, px, py, a, b, c, d, det, r0, r1v, vi, vj, mx;
            if (L > 1e-9) { ux = dx / L; uy = dy / L; r = unreach(L * g, ux, uy); r = (r === null) ? 1e4 : r / g; }
            px = ux * r / unit0; py = uy * r / unit0;
            a = V[0][i]; b = V[0][j]; c = V[1][i]; d = V[1][j]; det = a * d - b * c;
            if (Math.abs(det) < 1e-6) return v;
            r0 = px - V[0][k] * v[k]; r1v = py - V[1][k] * v[k];
            vi = (r0 * d - b * r1v) / det; vj = (a * r1v - c * r0) / det;
            mx = Math.max(Math.abs(vi), Math.abs(vj));
            if (mx > 50) { vi *= 50 / mx; vj *= 50 / mx; }   // beyond the limits: keep the direction, shorten the vector
            v[i] = clamp(r1(vi), -50, 50); v[j] = clamp(r1(vj), -50, 50);
            return v;
        }
        function stripY(val) { var m = MODES[mode].max; return strip.bottom - (val + m) / (2 * m) * (strip.bottom - strip.top); }
        function stripVal(y) { var m = MODES[mode].max; return clamp(r1((strip.bottom - y) / (strip.bottom - strip.top) * 2 * m - m), -m, m); }

        // ---- readout ----
        function readout() {
            if (!opts.readout) return;
            var v = vec(), g = amp(), len, t, aa, ax;
            if (mode === 'pos') {
                len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
                if (len < 0.05) t = '没有位移';
                else {
                    t = '方向 ' + dirArrow(v[0], v[1]) + ' ' + Math.round(Math.atan2(v[1], v[0]) / DEG) + '° · 幅度 ' + r1(len) + '% · 深度 ' + (v[2] >= 0 ? '+' : '') + r1(v[2]) + '%';
                    if (Math.abs(g - 1) > 1e-9) t += ' × 强度 ' + Math.round(g * 100) + '% = ' + r1(len * g) + '%';
                }
            } else {
                aa = R3.matrixAxisAngle(R3.eulerMatrix(v)); len = Math.sqrt(aa[0] * aa[0] + aa[1] * aa[1] + aa[2] * aa[2]);
                if (len < 0.05) t = '没有旋转';
                else {
                    ax = [aa[0] / len, aa[1] / len, aa[2] / len];
                    t = '转 ' + r1(len) + '° · 轴 (' + r1(ax[0]) + ', ' + r1(ax[1]) + ', ' + r1(ax[2]) + ')';
                    if (Math.abs(g - 1) > 1e-9) t += ' × 强度 ' + Math.round(g * 100) + '% = ' + r1(len * g) + '°';
                }
            }
            if (!chanOn()) t = '（通道已关）' + t;
            opts.readout.textContent = t;
        }

        // ---- drawing ----
        function line(a, b, color, width, dash) {
            ctx.strokeStyle = color; ctx.lineWidth = width || 1; ctx.setLineDash(dash || []);
            ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
        }
        function dot(p, r, fill, stroke, width) {
            ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
            if (fill) { ctx.fillStyle = fill; ctx.fill(); }
            if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width || 1; ctx.stroke(); }
        }
        function axes() {
            var lax = Math.min(cx, cy) - 8, i, e, q, l, d, a, b;
            ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            for (i = 0; i < 3; i++) {
                e = [0, 0, 0]; e[i] = 1; q = app(V, e); l = hyp(q[0], q[1]);
                if (l < 0.3) continue;   // this axis points at the viewer in this view
                d = [q[0] / l, q[1] / l]; a = [cx - d[0] * lax, cy - d[1] * lax]; b = [cx + d[0] * lax, cy + d[1] * lax];
                line(a, b, COLS[i], 1, [3, 4]);
                ctx.globalAlpha = 0.85; ctx.fillStyle = COLS[i];
                ctx.fillText(NAMES[i] + (i === 2 ? ' 近' : ''), b[0] + d[0] * 9, b[1] + d[1] * 9);
                if (i === 2) ctx.fillText('远', a[0] - d[0] * 9, a[1] - d[1] * 9);
                ctx.globalAlpha = 1;
            }
            ctx.textBaseline = 'alphabetic';
        }
        function sphereBody(rad) {
            var g = ctx.createRadialGradient(cx - rad * 0.35, cy - rad * 0.4, rad * 0.1, cx, cy, rad);
            g.addColorStop(0, on() ? '#5a3b25' : '#3a3330'); g.addColorStop(1, on() ? '#23160e' : '#1c1816');
            dot([cx, cy], rad, g, 'rgba(226,178,123,0.4)', 1);
        }
        // the grid: unit-sphere lines turned by M (ball space), seen through V; back half faint, front half solid
        function grid(M, rad) {
            var lines = [], i, j, a, b, pts, pass, prev, q, f;
            for (i = -2; i <= 2; i++) { a = i * 0.32; pts = []; for (j = 0; j <= 48; j++) { b = j / 48 * Math.PI * 2; pts.push([Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)]); } lines.push(pts); }
            for (i = 0; i < 6; i++) { a = i / 6 * Math.PI; pts = []; for (j = 0; j <= 48; j++) { b = j / 48 * Math.PI * 2; pts.push([Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]); } lines.push(pts); }
            ctx.lineWidth = 1;
            for (pass = 0; pass < 2; pass++) {
                ctx.strokeStyle = pass ? 'rgba(226,178,123,0.42)' : 'rgba(226,178,123,0.1)';
                for (i = 0; i < lines.length; i++) {
                    prev = null;
                    for (j = 0; j < lines[i].length; j++) {
                        q = app(V, app(M, lines[i][j]));
                        if (prev && ((q[2] >= 0) ? 1 : 0) === pass && ((prev[2] >= 0) ? 1 : 0) === pass) { ctx.beginPath(); ctx.moveTo(cx + prev[0] * rad, cy + prev[1] * rad); ctx.lineTo(cx + q[0] * rad, cy + q[1] * rad); ctx.stroke(); }
                        prev = q;
                    }
                }
            }
            f = app(V, app(M, [0, 0, 1]));   // the "face": where the front pole went
            if (f[2] >= 0) {
                dot([cx + f[0] * rad, cy + f[1] * rad], 3.5, 'rgba(255,217,168,0.9)');
                var u = app(V, app(M, [0, -0.18, 0.98])), rr = app(V, app(M, [0.18, 0, 0.98]));
                ctx.strokeStyle = 'rgba(255,217,168,0.7)'; ctx.lineWidth = 1; ctx.beginPath();
                ctx.moveTo(cx + f[0] * rad, cy + f[1] * rad); ctx.lineTo(cx + u[0] * rad, cy + u[1] * rad);
                ctx.moveTo(cx + f[0] * rad, cy + f[1] * rad); ctx.lineTo(cx + rr[0] * rad, cy + rr[1] * rad); ctx.stroke();
            }
        }
        function depthStrip() {
            var v = vec(), col = mode === 'pos' ? AXIS.z : GOLD, y = stripY(v[2]);
            ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.globalAlpha = 0.9;
            ctx.fillText(mode === 'pos' ? '深度' : '滚转', strip.x, strip.top - 10); ctx.globalAlpha = 1;
            line([strip.x, strip.top], [strip.x, strip.bottom], 'rgba(226,178,123,0.25)', 2);
            line([strip.x - 4, (strip.top + strip.bottom) / 2], [strip.x + 4, (strip.top + strip.bottom) / 2], 'rgba(226,178,123,0.35)', 1);
            dot([strip.x, y], (hover === 'strip' || (drag && drag.kind === 'strip')) ? 6 : 5, on() ? col : '#6a5a4a', '#2a1a0f', 1.5);
            ctx.fillStyle = 'rgba(226,178,123,0.7)'; ctx.font = '9px system-ui, sans-serif';
            ctx.fillText((v[2] >= 0 ? '+' : '') + r1(v[2]), strip.x, strip.bottom + 12);
        }
        function draw() {
            if (dead) return;
            var q = live(), m = MODES[mode], v = vec(), g = amp(), rad, k, atLimit = false;
            fit(); rad = R * zoom;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, size, height);
            axes();
            for (k = 0; k < 3; k++) if (Math.abs(v[k]) >= m.max - 1e-9) atLimit = true;
            if (mode === 'pos') {
                sphereBody(rad);
                ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.clip(); grid([[1, 0, 0], [0, 1, 0], [0, 0, 1]], rad); ctx.restore();
                var len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), tip = scr(v), te = scr([v[0] * g, v[1] * g, v[2] * g]), col = on() ? GOLD : '#7a6a5a';
                if (view === '3d' && Math.abs(v[1]) > 0.05) line(tip, scr([v[0], 0, v[2]]), 'rgba(226,178,123,0.22)', 1);   // the stem down to the x-z plane
                if (len > 10) {   // solid inside the sphere, dashed beyond it
                    var ex = scr([v[0] * 10 / len, v[1] * 10 / len, v[2] * 10 / len]);
                    line([cx, cy], ex, col, 2.5); line(ex, tip, on() ? 'rgba(226,178,123,0.7)' : 'rgba(122,106,90,0.7)', 1.5, [4, 3]);
                } else line([cx, cy], tip, col, 2.5);
                if (Math.abs(g - 1) > 1e-9 && len > 0.05) {   // the effective tip (base × strength)
                    if (g > 1) line(tip, te, 'rgba(226,178,123,0.35)', 1, [2, 3]);
                    dot(te, 4, null, 'rgba(255,217,168,0.8)', 1.5);
                }
                dot([cx, cy], 3, GOLD);
                var hr = 7 + (view === 'xy' ? clamp(v[2], -50, 50) * 0.06 : 0);
                dot(tip, Math.max(4, hr), ((drag && drag.kind === 'pos') || hover === 'tip') ? '#ffd9a8' : (on() ? GOLD : '#8a7a6a'), atLimit ? '#d4222e' : '#2a1a0f', atLimit ? 2 : 1.5);
                if (q && scene) dot(scr([q.d[0] / scene.g.W * 100, q.d[1] / scene.g.W * 100, -q.d[2] / scene.g.Z * 100]), 3.2, 'rgba(255,255,255,0.9)');   // the picture's real jump, in % units
            } else {
                sphereBody(rad);
                var M = toBall(R3.eulerMatrix(q ? q.th : v));   // live: the actual turn at this instant; else the base orientation
                ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.clip(); grid(M, rad); ctx.restore();
                var aa = R3.matrixAxisAngle(R3.eulerMatrix(v)), al = Math.sqrt(aa[0] * aa[0] + aa[1] * aa[1] + aa[2] * aa[2]);
                if (al > 0.05) {   // the axis the picture turns about, through the centre
                    var ax = flipZ([aa[0] / al, aa[1] / al, aa[2] / al]);
                    line(scr([-ax[0] * 12.5, -ax[1] * 12.5, -ax[2] * 12.5]), scr([ax[0] * 12.5, ax[1] * 12.5, ax[2] * 12.5]), 'rgba(255,217,168,0.8)', 1.5, [2, 3]);
                }
                if (atLimit) dot([cx, cy], rad + 2, null, '#d4222e', 2);
                if (hover === 'ball' || (drag && drag.kind === 'rot')) dot([cx, cy], rad + 1, null, 'rgba(255,217,168,0.5)', 1);
            }
            depthStrip();
            drawFrame(q, !!q || !animating());
            if (animating() && !raf) raf = w.requestAnimationFrame(function () { raf = 0; draw(); });
        }
        // the picture (comp aspect) at rest and at the pose: faint outline + cross, then the projected live quad
        function drawFrame(q, showPose) {
            if (!fctx || !frame.clientWidth) return;
            var cw = frame.clientWidth, ch = frame.clientHeight || 64, c = compSize(), W = c.W, H = c.H, k, ox, oy, pose = null, i, s, pts = [], corners = [[0, 0], [W, 0], [W, H], [0, H]], ctr;
            if (frame.width !== Math.round(cw * dpr) || frame.height !== Math.round(ch * dpr)) { frame.width = Math.round(cw * dpr); frame.height = Math.round(ch * dpr); }
            fctx.setTransform(dpr, 0, 0, dpr, 0, 0); fctx.clearRect(0, 0, cw, ch);
            fctx.fillStyle = '#1c1310'; fctx.fillRect(0, 0, cw, ch);
            k = Math.min(0.6 * cw / W, 0.8 * ch / H); ox = cw / 2; oy = ch / 2;
            if (scene && scene.on) pose = q || (showPose ? S.pose(scene, scene.peakT) : null);
            if (pose) { for (i = 0; i < 4; i++) { s = CM.project(pose, [corners[i][0], corners[i][1], 0]); if (!s) { pose = null; break; } pts.push([ox + (s[0] - W / 2) * k, oy + (s[1] - H / 2) * k]); } }
            fctx.strokeStyle = pose ? 'rgba(226,178,123,0.3)' : (on() ? GOLD : '#7a6a5a'); fctx.lineWidth = pose ? 1 : 1.5; fctx.setLineDash(pose ? [3, 3] : []);
            fctx.strokeRect(ox - W * k / 2, oy - H * k / 2, W * k, H * k); fctx.setLineDash([]);
            fctx.strokeStyle = 'rgba(226,178,123,0.3)'; fctx.lineWidth = 1; fctx.beginPath();
            fctx.moveTo(ox - 5, oy); fctx.lineTo(ox + 5, oy); fctx.moveTo(ox, oy - 5); fctx.lineTo(ox, oy + 5); fctx.stroke();
            if (!pose) return;
            fctx.strokeStyle = GOLD; fctx.lineWidth = 1.5; fctx.beginPath();
            for (i = 0; i < 4; i++) fctx[i ? 'lineTo' : 'moveTo'](pts[i][0], pts[i][1]);
            fctx.closePath(); fctx.stroke();
            ctr = CM.project(pose, [W / 2, H / 2, 0]);
            if (ctr) { fctx.beginPath(); fctx.arc(ox + (ctr[0] - W / 2) * k, oy + (ctr[1] - H / 2) * k, 2.5, 0, Math.PI * 2); fctx.fillStyle = '#ffd9a8'; fctx.fill(); }
        }

        // ---- mouse ----
        function pointer(ev) { var r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
        function onStrip(pt) { return Math.abs(pt[0] - strip.x) <= 10 && pt[1] >= strip.top - 10 && pt[1] <= strip.bottom + 10; }
        function onSphere(pt) {   // arcball: a screen point -> a unit vector on the virtual sphere (outside: the rim)
            var x = (pt[0] - cx) / R, y = (pt[1] - cy) / R, d = x * x + y * y;
            if (d > 1) { var s = 1 / Math.sqrt(d); return [x * s, y * s, 0]; }
            return [x, y, Math.sqrt(1 - d)];
        }
        function arc(p0, p1) {   // the rotation (axis-angle degrees, screen space) taking p0 to p1
            var ax = p0[1] * p1[2] - p0[2] * p1[1], ay = p0[2] * p1[0] - p0[0] * p1[2], az = p0[0] * p1[1] - p0[1] * p1[0];
            var n = Math.sqrt(ax * ax + ay * ay + az * az), d = clamp(p0[0] * p1[0] + p0[1] * p1[1] + p0[2] * p1[2], -1, 1), ang = Math.acos(d) / DEG;
            if (n < 1e-9 || ang < 1e-6) return [0, 0, 0];
            return [ax / n * ang, ay / n * ang, az / n * ang];
        }
        function turn(r0, deltaScreen) { return R3.composeEuler(r0, aeDelta(appT(V, deltaScreen)), MODES.rot.max); }
        function setHover(h) { if (h !== hover) { hover = h; canvas.style.cursor = h ? 'grab' : 'crosshair'; draw(); } }
        function move(ev) {
            var pt = pointer(ev), v, e, k, tip;
            if (!drag) {
                if (!on()) { setHover(''); return; }
                if (onStrip(pt)) setHover('strip');
                else if (mode === 'pos') { tip = scr(vec()); setHover(hyp(pt[0] - tip[0], pt[1] - tip[1]) < 14 ? 'tip' : ''); }
                else setHover(hyp(pt[0] - cx, pt[1] - cy) <= R + 4 ? 'ball' : '');
                return;
            }
            if (drag.owner !== owner()) { abort(); return; }
            if (pt[0] === drag.start[0] && pt[1] === drag.start[1]) { original(drag); return; }
            if (drag.kind === 'strip') { v = vec(); v[2] = stripVal(pt[1]); setVec(v); return; }
            if (drag.kind === 'hidden') {   // Shift+drag: the axis this view cannot show (X: sideways, Y: down, Z: up = closer)
                e = EDIT[view]; k = e[2]; v = vec();
                v[k] = drag.v0[k] + ((k === 0) ? (pt[0] - drag.start[0]) : ((k === 1) ? (pt[1] - drag.start[1]) : (drag.start[1] - pt[1]))) / unit0;
                setVec(v); return;
            }
            if (drag.kind === 'pos') { setVec(solve(pt[0] + drag.off[0], pt[1] + drag.off[1])); return; }
            if (drag.kind === 'roll') { setVec(R3.composeEuler(drag.r0, [0, 0, (pt[0] - drag.start[0]) * 0.4], MODES.rot.max)); return; }
            setVec(turn(drag.r0, arc(drag.p0, onSphere(pt))));
        }
        function owner() { return !dead && (!opts.owner || opts.owner()); }
        function original(edit) {
            var i, keys = MODES[edit.mode].keys;
            for (i = 0; i < 3; i++) state[keys[i]] = edit.original[i];
            if (!dead && edit.owner === owner()) after();
        }
        function closeEdit(edit, cancel) {
            if (!edit || edit.state !== state || edit.mode !== mode) return;
            if (edit.owner !== owner()) return;
            if (cancel) original(edit);
            else if (edit.original.join() !== vec().join()) release();
            draw();
        }
        function endDrag(cancel) {
            if (!drag) return;
            var last = drag; drag = null;
            w.removeEventListener('mousemove', move); w.removeEventListener('mouseup', up);
            w.removeEventListener('blur', abort); document.body.classList.remove('is-dragging');
            closeEdit(last, cancel);
        }
        function endWheel(cancel) {
            clearTimeout(wheelIdle); wheelIdle = 0; wheelSum = 0;
            if (!wheelEdit) return;
            var last = wheelEdit; wheelEdit = null;
            w.removeEventListener('blur', abort); closeEdit(last, cancel);
        }
        function abort() { endDrag(true); endWheel(true); }
        function up() { endDrag(false); }
        canvas.tabIndex = -1;
        canvas.addEventListener('keydown', function (ev) {
            if (ev.key !== 'Escape' || ev.isComposing || ev.keyCode === 229 || (!drag && !wheelEdit)) return;
            ev.preventDefault(); abort();
        });
        canvas.addEventListener('blur', function () { endDrag(true); endWheel(false); });
        canvas.addEventListener('mousedown', function (ev) {
            if (!on() || ev.button !== 0 || !owner() || drag) return;
            endWheel(false); armed = true;
            canvas.focus({preventScroll:true});
            if (!owner()) return;
            var pt = pointer(ev), v = vec(), before = v.slice(), tip;
            if (onStrip(pt)) { drag = {kind: 'strip'}; v[2] = stripVal(pt[1]); setVec(v); }
            else if (mode === 'pos') {
                if (ev.shiftKey) drag = {kind: 'hidden', start: pt, v0: v};
                else {
                    tip = scr(v); drag = {kind: 'pos', off: [0, 0]};
                    if (hyp(pt[0] - tip[0], pt[1] - tip[1]) < 14) drag.off = [tip[0] - pt[0], tip[1] - pt[1]];
                    else setVec(solve(pt[0], pt[1]));
                }
            } else {
                if (ev.altKey) drag = {kind: 'roll', start: pt, r0: v};
                else if (hyp(pt[0] - cx, pt[1] - cy) <= R * 1.3) drag = {kind: 'rot', p0: onSphere(pt), r0: v};
                else return;
            }
            drag.owner = owner(); drag.state = state; drag.mode = mode; drag.original = before; drag.start = pt;
            w.addEventListener('mousemove', move); w.addEventListener('mouseup', up); w.addEventListener('blur', abort);
            document.body.classList.add('is-dragging'); ev.preventDefault(); draw();
        });
        canvas.addEventListener('mousemove', function (ev) { if (!drag && !dead) move(ev); });
        canvas.addEventListener('mouseleave', function () { armed = false; if (!drag) setHover(''); });
        // 2.8.5 (macOS review): a trackpad or Magic Mouse sends dozens of small wheel events per swipe (momentum included) and
        // sideways ones with deltaY 0. One step per notch of a mouse wheel (or about 100 px of swipe), sideways swipes ignored,
        // and the change goes to AE once the wheel has been still for a moment, not on every event.
        var wheelSum = 0, wheelIdle = 0, wheelEdit = null;
        canvas.addEventListener('wheel', function (ev) {
            if (!on() || !armed || drag || !owner()) return;   // an un-clicked ball lets the page scroll past it
            ev.preventDefault();
            if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;
            var dy = ev.deltaY * (ev.deltaMode === 1 ? 33 : (ev.deltaMode === 2 ? 400 : 1)), steps, v = vec();
            // a wheel notch (100 px on Windows) is one step as before; small deltas (a swipe) add up to 100 px a step
            if (Math.abs(dy) >= 50) { wheelSum = 0; steps = dy > 0 ? 1 : -1; }
            else { wheelSum += dy; steps = wheelSum > 0 ? Math.floor(wheelSum / 100) : -Math.floor(-wheelSum / 100); }
            if (!steps) return;
            wheelSum -= steps * 100;
            if (Math.abs(dy) >= 50) wheelSum = 0;
            if (wheelEdit && wheelEdit.owner !== owner()) { endWheel(true); return; }
            if (!wheelEdit) { wheelEdit = {owner:owner(), state:state, mode:mode, original:v.slice()}; w.addEventListener('blur', abort); }
            if (mode === 'pos') { v[2] -= steps; setVec(v); }
            else setVec(R3.composeEuler(v, [0, 0, -steps], MODES.rot.max));
            clearTimeout(wheelIdle);
            wheelIdle = setTimeout(function () { endWheel(false); }, 250);
        }, {passive: false});
        canvas.addEventListener('dblclick', function () {
            if (!on() || !owner()) return;
            setVec([0, 0, 0]); release();
        });
        rebuildScene(); readout(); draw();
        return {
            set: function (s, newWin) { if (s) state = s; if (newWin) win = newWin; rebuildScene(); readout(); draw(); },
            mode: function (m) { if (m && MODES[m] && m !== mode) { endDrag(true); endWheel(false); mode = m; hover = ''; readout(); draw(); } return mode; },
            view: function (v) { if (v && VIEWS[v] && v !== view) { endDrag(true); endWheel(false); view = v; V = VIEWS[v]; hover = ''; draw(); } return view; },
            redraw: draw,
            destroy: function () {
                dead = true;
                if (reduced && reduced.removeEventListener) reduced.removeEventListener('change', preferenceChanged);
                else if (reduced && reduced.removeListener) reduced.removeListener(preferenceChanged);
                if (raf) { w.cancelAnimationFrame(raf); raf = 0; }
                abort();
            },
            modes: MODES
        };
    }
    w.DoveShakeBall = {create: create, MODES: MODES, VIEWS: VIEWS};
})(window);
