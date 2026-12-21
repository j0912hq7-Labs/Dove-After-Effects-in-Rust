/* 德芙 运镜 — the camera model, shared by the panel (previews, coverage) and the AE engine (expressions).
   Plain ES3: it is evaluated inside After Effects as well as in the browser.

   World: After Effects' comp space (x right, y down, z into the screen, pixels). At rest the camera sits at
   [W/2, H/2, -Z] looking down +z with zoom Z (pixels), so a card at z = 0 renders 1:1. The subject card sits
   at z = 0 (pixel-exact at rest), the background behind it (z = +db), scaled by (Z + db) / Z so the rest
   frame equals the original picture. Every move is a delta from rest driven by its own progress P(t): deltas simply add,
   so any number of moves stack in any order. */
(function (root, factory) {
    var curve = root.DoveCurve;
    if (!curve && typeof module === 'object' && module.exports) curve = require('./curve-model.js');
    var api = factory(curve);
    if (typeof module === 'object' && module.exports) module.exports = api;
    root.DoveCamMath = api;
})(typeof $ !== 'undefined' && $.global ? ($.global.__DoveBoot || $.global) : (typeof window !== 'undefined' ? window : this), function (Curve) {
    if (!Curve) throw Error('DoveCurve must be loaded before DoveCamMath.');
    var DEG = Math.PI / 180, FILM = 43.266;   // full-frame diagonal (mm): the equivalent focal length is diagonal-based

    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function num(v) { return String(Math.round(v * 1000000) / 1000000); }
    function smooth(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }

    // ---------- shared signed progress curve ----------
    function evalCurve(pts, u) { return Curve.evaluate(pts, u); }
    // the same curve as expression text, under the given function name
    function curveCode(name, pts) {
        return Curve.code(pts, name);
    }

    // ---------- the rig's geometry ----------
    // rig: {W, H, focal (mm), parallax (0..100), subject:[sx, sy] (px, where the subject is)}
    function geometry(rig) {
        var diag = Math.sqrt(rig.W * rig.W + rig.H * rig.H), Z = diag * rig.focal / FILM, k = rig.parallax / 100;
        var s = rig.subject || [rig.W / 2, rig.H / 2];
        return {W:rig.W, H:rig.H, Z:Z, ds:0, db:Z * 0.52 * k, S:[s[0], s[1], 0], rest:[rig.W / 2, rig.H / 2, -Z]};
    }
    // Progress of a move at time t: 0 before its window, its curve inside, 1 (or 0) after.
    // Move-local extensions. The separate camRoll offset never replaces the
    // roll already carried by a rotatePush. Keep old instances truly sparse.
    function motionPlan(mv) {
        if (!mv.camRev && !mv.camLoop && !mv.camPitch && !mv.camYaw && !mv.camRoll) return null;
        var rev = mv.camRev || 0, hz = mv.freq || 1.6, strength = (typeof mv.amount === 'number' ? mv.amount : 50) / 100;
        var plan = [1, rev, 1 - 2 * rev, mv.camLoop || 0, mv.camPitch || 0, mv.camYaw || 0, mv.camRoll || 0,
            Number(num(0.012 * strength)), Number(num(1.2 * strength)), Number(num(0.6 * strength)),
            hz, Number(num(0.7 * hz)), mv.seed || 1], cached = mv.camMotion, i;
        if (Object.prototype.toString.call(cached) === '[object Array]' && cached.length === plan.length) {
            for (i = 0; i < plan.length && cached[i] === plan[i]; i++) {}
            if (i === plan.length) return cached;
        }
        return plan;
    }
    function extendMotion(raw, mv, type) {
        if (!raw) return mv;
        var fields = ['camRev', 'camLoop', 'camPitch', 'camYaw', 'camRoll'], i, key, v, plan;
        for (i = 0; i < fields.length; i++) {
            key = fields[i];
            if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
            v = raw[key];
            if (typeof v !== 'number' || !isFinite(v) || (i < 2 ? v !== 0 && v !== 1 : Math.abs(v) > 45)) throw Error('Invalid ' + key);
            mv[key] = i < 2 ? v : Math.round(v * 10) / 10;
        }
        if (mv.camLoop && (type || mv.type) && (type || mv.type) !== 'handheld') throw Error('只有手持运镜可以循环。');
        if (raw.camMotion) mv.camMotion = raw.camMotion;
        plan = motionPlan(mv);
        if (plan) mv.camMotion = plan.slice(0);
        else if (mv.camMotion) delete mv.camMotion;
        return mv;
    }
    function loopNoise(t, hz, seed, span) {
        var x = ((t % span) + span) % span, w = smooth(x / span);
        return noise(x * hz, seed) * (1 - w) + noise((x - span) * hz, seed) * w;
    }
    function poseGain(mv, t) {
        var u = (t - mv.window[0]) / Math.max(0.0001, mv.window[1] - mv.window[0]);
        return u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0;
    }
    function progressAt(mv, t) {
        var a = mv.window[0], b = mv.window[1];
        if (t < a) return 0;
        if (t > b) return mv.hold && !mv.camRev ? 1 : 0;
        var u = b > a ? (t - a) / (b - a) : 1;
        return evalCurve(mv.curve, mv.camRev ? 1 - u : u);
    }
    // Envelope for the moves that oscillate instead of travelling (breathing, handheld): in, full, out.
    function envelopeAt(mv, t) {
        var a = mv.window[0], b = mv.window[1], len = Math.max(0.0001, b - a), ramp = Math.min(0.5, 0.2 * (1 + 0.0 * len)), u = (t - a) / len;
        if (u < 0 || u > 1) return 0;
        return smooth(u / ramp) * smooth((1 - u) / ramp);
    }
    // Direction helpers: pan angle (degrees, 0 = →, 90 = ↓), side (0 = left/up, 1 = right/down).
    function sideSign(mv) { return mv.side === 1 ? 1 : -1; }

    // What each move contributes, as numbers (preview, coverage) — mirrors expressionTerms() below.
    function deltas(g, mv, t) {
        var a = mv.amount / 100, P = progressAt(mv, t), E = envelopeAt(mv, t), d = {pos:[0, 0, 0], rot:[0, 0, 0], zoom:1}, f, th, ox, oz, s, k;
        var toS = [g.S[0] - g.rest[0], g.S[1] - g.rest[1], g.S[2] - g.rest[2]];
        var plan = motionPlan(mv), span = Math.max(0.0001, mv.window[1] - mv.window[0]), bell;
        if (plan && plan[1]) t = mv.window[0] + mv.window[1] - t;
        switch (mv.type) {
        case 'push': case 'pull': case 'rotatePush':
            f = (mv.type === 'pull' ? -0.45 : 0.35) * a * P;
            d.pos = [toS[0] * f, toS[1] * f, toS[2] * f];
            if (mv.type === 'rotatePush') d.rot[2] = (mv.roll === 0 ? 0 : (mv.roll || 6)) * a * P;
            break;
        case 'impact':
            // a hard push with a bounce back: beyond the curve, a damped overshoot
            k = P; s = Math.sin(Math.PI * k) * (1 - k) * (mv.bounce === 0 ? 0 : (mv.bounce || 40)) / 100 * 0.6;
            f = 0.3 * a * (k + s);
            d.pos = [toS[0] * f, toS[1] * f, toS[2] * f]; d.zoom = 1 + 0.08 * a * s;
            break;
        case 'pan':
            th = (mv.angle || 0) * DEG; f = 0.18 * a * P;
            d.pos = [Math.cos(th) * f * g.W, Math.sin(th) * f * g.H, 0];
            break;
        case 'rise':
            s = sideSign(mv); f = 0.16 * a * P;
            d.pos = [0, s * f * g.H, 0]; d.rot[0] = -s * 3 * a * P;
            break;
        case 'orbit':
            s = sideSign(mv); th = -s * 14 * a * P * DEG;   // side 0: the camera travels left (−x) and looks right
            ox = g.rest[0] - g.S[0]; oz = g.rest[2] - g.S[2];
            d.pos = [ox * Math.cos(th) + oz * Math.sin(th) - ox, 0, -ox * Math.sin(th) + oz * Math.cos(th) - oz];
            d.rot[1] = th / DEG;
            break;
        case 'dollyZoom':
            // the camera backs away while the lens zooms in: the subject keeps its size, the world stretches
            f = 0.6 * a * P; d.pos = [0, 0, -f * g.Z];
            d.zoom = (g.Z + f * g.Z - g.ds) / (g.Z - g.ds);
            break;
        case 'zoom':
            d.zoom = 1 + (mv.side === 1 ? -0.3 : 0.5) * a * P;
            break;
        case 'breathe':
            k = (t - mv.window[0]) * 2 * Math.PI / 5.2;
            d.pos = [Math.sin(k) * 0.012 * g.W * a * E, Math.cos(k * 0.8) * 0.009 * g.H * a * E, 0];
            d.zoom = 1 + 0.025 * a * E * Math.sin(k * 0.6 + 1);
            break;
        case 'handheld':
            if (plan && plan[3]) {
                var lt = t - mv.window[0], sd = plan[12], hz = plan[10];
                d.pos = [loopNoise(lt, hz, sd, span) * plan[7] * E * g.W,
                    loopNoise(lt, hz, sd + 7, span) * plan[7] * E * g.H, 0];
                d.rot = [loopNoise(lt, hz, sd + 13, span) * plan[8] * E,
                    loopNoise(lt, hz, sd + 19, span) * plan[8] * E,
                    loopNoise(lt, plan[11], sd + 23, span) * plan[9] * E];
                break;
            }
            // deterministic noise for the preview; AE uses wiggle() with the same envelope
            d.pos = [noise(t * (mv.freq || 1.6), mv.seed || 1) * 0.012 * g.W * a * E, noise(t * (mv.freq || 1.6), (mv.seed || 1) + 7) * 0.012 * g.H * a * E, 0];
            d.rot = [noise(t * (mv.freq || 1.6), (mv.seed || 1) + 13) * 1.2 * a * E, noise(t * (mv.freq || 1.6), (mv.seed || 1) + 19) * 1.2 * a * E, noise(t * (mv.freq || 1.6) * 0.7, (mv.seed || 1) + 23) * 0.6 * a * E];
            break;
        case 'whip':
            s = sideSign(mv); d.rot[1] = s * 15 * a * P;
            break;
        }
        if (plan && (plan[4] || plan[5] || plan[6])) {
            bell = poseGain(mv, t);
            d.rot[0] += plan[4] * bell; d.rot[1] += plan[5] * bell; d.rot[2] += plan[6] * bell;
        }
        return d;
    }
    // smooth pseudo-random in [-1, 1] (sum of sines), good enough for a thumbnail
    function noise(x, seed) {
        var s = seed * 12.9898;
        return (Math.sin(x * 1.7 + s) * 0.5 + Math.sin(x * 3.1 + s * 1.3) * 0.3 + Math.sin(x * 5.3 + s * 0.7) * 0.2);
    }
    // Camera pose at time t: rest plus every enabled move.
    function pose(rig, moves, t) {
        var g = geometry(rig), p = [g.rest[0], g.rest[1], g.rest[2]], r = [0, 0, 0], z = 1, i, d;
        for (i = 0; i < moves.length; i++) {
            if (moves[i].enabled === false) continue;
            d = deltas(g, moves[i], t);
            p[0] += d.pos[0]; p[1] += d.pos[1]; p[2] += d.pos[2];
            r[0] += d.rot[0]; r[1] += d.rot[1]; r[2] += d.rot[2];
            z *= d.zoom;
        }
        // Focal zoom is positive in AE; signed progress still drives pose and rotation.
        return {pos:p, rot:r, zoom:Math.max(1, g.Z * z), g:g};
    }

    // ---------- projection (AE's orientation: X, then Y, then Z) ----------
    function rotation(rot) {
        var cx = Math.cos(rot[0] * DEG), sx = Math.sin(rot[0] * DEG), cy = Math.cos(rot[1] * DEG), sy = Math.sin(rot[1] * DEG), cz = Math.cos(rot[2] * DEG), sz = Math.sin(rot[2] * DEG);
        // R = Rz * Ry * Rx (row-major 3x3)
        var rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]], ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
        return mul(rz, mul(ry, rx));
    }
    function mul(A, B) { var C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], i, j, k; for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) C[i][j] += A[i][k] * B[k][j]; return C; }
    function apply(R, v) { return [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]]; }
    function applyT(R, v) { return [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]]; }
    // world point in the camera's own space (x right, y down, z forward)
    function toCamera(cam, p) { return applyT(rotation(cam.rot), [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]]); }
    // world point → screen pixels for a camera pose (null when behind the camera)
    function project(cam, p) {
        var R = rotation(cam.rot), q = applyT(R, [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]]);
        if (q[2] < 1) return null;
        return [cam.g.W / 2 + cam.zoom * q[0] / q[2], cam.g.H / 2 + cam.zoom * q[1] / q[2]];
    }
    // Where a screen point lands on the plane z = z0, in units of that plane's unscaled card (0..1 inside)
    function unproject(cam, xs, ys, z0) {
        var R = rotation(cam.rot), d = apply(R, [(xs - cam.g.W / 2) / cam.zoom, (ys - cam.g.H / 2) / cam.zoom, 1]);
        if (Math.abs(d[2]) < 1e-6) return null;
        var t = (z0 - cam.pos[2]) / d[2];
        if (t <= 0) return null;
        return [cam.pos[0] + t * d[0], cam.pos[1] + t * d[1]];
    }
    // How much a card at depth z0 has to be enlarged (beyond its rest scale) to fill the frame at this pose.
    function coverageAt(cam, z0, reject) {
        var g = cam.g, s0 = (g.Z + z0) / g.Z, need = 1, pts = [[0, 0], [g.W, 0], [0, g.H], [g.W, g.H], [g.W / 2, 0], [g.W / 2, g.H], [0, g.H / 2], [g.W, g.H / 2]], i, h, u, v;
        for (i = 0; i < pts.length; i++) {
            h = unproject(cam, pts[i][0], pts[i][1], z0);
            if (!h) { if (reject) reject(); return 4; }
            u = Math.abs(h[0] - g.W / 2) / (g.W / 2 * s0); v = Math.abs(h[1] - g.H / 2) / (g.H / 2 * s0);
            need = Math.max(need, u, v);
        }
        return need;
    }
    // Symmetric usable pixels on a flat source. Padding is always a whole
    // number of COMP pixels on each side; the lens and scene stay unchanged.
    function plateBounds(w, h, sw, sh, anchor, position, scale) {
        if (!anchor || !position || !scale) return null;
        var v = [w, h, sw, sh, anchor[0], anchor[1], position[0], position[1], scale[0], scale[1]], i;
        for (i = 0; i < v.length; i++) if (typeof v[i] !== 'number' || !isFinite(v[i])) return null;
        if (w < 1 || h < 1 || sw < 1 || sh < 1 || !(scale[0] > 0 && scale[1] > 0)) return null;
        function axis(size, src, d) {
            var k = scale[d] / 100, start = position[d] - anchor[d] * k;
            var end = start + src * k;
            // A smaller extension is preferable to a single uncovered sample.
            return Math.floor(Math.min(-start, end - size, size * 0.25, (8192 - size) / 2) + 0.0000001);
        }
        var x = axis(w, sw, 0), y = axis(h, sh, 1);
        if (x < 0 || y < 0 || (x < 2 && y < 2)) return null;
        return {width:w + 2*x, height:h + 2*y, dx:x, dy:y};
    }
    // Overscan needed per frame over [t0, t1] for the background card (the subject card is transparent beyond its edges).
    function coverage(rig, moves, t0, t1, fps, bgDepth, reject) {
        var out = [], n = Math.max(1, Math.round((t1 - t0) * fps)) + 1, i, cam, g = geometry(rig), z0 = typeof bgDepth === 'number' ? bgDepth : g.db;
        var guarded = false, j, mv;
        if (typeof reject === 'function') {
            for (j = 0; j < moves.length; j++) {
                mv = moves[j];
                if (mv.enabled !== false && (mv.camYaw || mv.camPitch || mv.camRoll)) { guarded = true; break; }
            }
        }
        for (i = 0; i < n; i++) { cam = pose(rig, moves, t0 + i / fps); out.push(coverageAt(cam, z0, guarded ? reject : null)); }
        return out;
    }

    // ---------- the same model as After Effects expression text ----------
    // Returns {position, orientation, zoom} expression bodies for the scene camera (comp time == move time).
    function periodicTerms(head, pos, rot, n, a, time, span, E, plan) {
        // Deterministic, identical to the thumbnail and coverage sampler.
        var name = 'LP' + n, phase = '(' + time + '-' + a + ')';
        head.push('function ' + name + '(t,f,sd){var L=' + span + ',x=((t%L)+L)%L,w=sm(x/L),s=sd*12.9898;' +
            'function nn(y){return Math.sin(y*1.7+s)*0.5+Math.sin(y*3.1+s*1.3)*0.3+Math.sin(y*5.3+s*0.7)*0.2;}' +
            'return nn(x*f)*(1-w)+nn((x-L)*f)*w;}');
        function component(seed, hz, amount) {
            return name + '(' + phase + ',' + num(hz) + ',' + num(seed) + ')*' + num(amount) + '*' + E;
        }
        var sd = plan[12], hz = plan[10];
        pos.push('p=[p[0]+' + component(sd, hz, plan[7]) + '*W,p[1]+' + component(sd + 7, hz, plan[7]) + '*H,p[2]];');
        rot.push('r=[r[0]+' + component(sd + 13, hz, plan[8]) + ',r[1]+' + component(sd + 19, hz, plan[8]) +
            ',r[2]+' + component(sd + 23, plan[11], plan[9]) + '];');
    }
    function expressions(rig, moves) {
        var g = geometry(rig), head = [], pos = [], rot = [], zoom = [], i, mv, n = 0, a, b, A, P, E, s, f, th, name;
        head.push('var W=' + num(g.W) + ',H=' + num(g.H) + ',Z=' + num(g.Z) + ',S=[' + num(g.S[0]) + ',' + num(g.S[1]) + ',' + num(g.S[2]) + '],R0=[' + num(g.rest[0]) + ',' + num(g.rest[1]) + ',' + num(g.rest[2]) + '];');
        head.push('var T=[S[0]-R0[0],S[1]-R0[1],S[2]-R0[2]];function sm(u){u=Math.max(0,Math.min(1,u));return u*u*(3-2*u);}');
        pos.push('var p=[R0[0],R0[1],R0[2]];'); rot.push('var r=[0,0,0];'); zoom.push('var z=1;');
        for (i = 0; i < moves.length; i++) {
            mv = moves[i]; if (mv.enabled === false) continue;
            n++; name = 'C' + n; a = num(mv.window[0]); b = num(mv.window[1]); A = num(mv.amount / 100);
            head.push(curveCode(name, mv.curve));
            // progress and envelope of this move
            P = 'P' + n; E = 'E' + n;
            var plan = motionPlan(mv), span = num(Math.max(0.0001, mv.window[1] - mv.window[0]));
            var reverse = plan && plan[1], sampleTime = reverse ? '(' + a + '+' + b + '-time)' : 'time';
            var phase = '(time-' + a + ')/' + span;
            if (reverse) phase = num(plan[1]) + '+(' + num(plan[2]) + ')*' + phase;
            head.push('var ' + P + '=(time<' + a + ')?0:(time>' + b + '?' + (mv.hold && !reverse ? '1' : '0') + ':' + name + '(' + phase + '));');
            head.push('var ' + E + '=(function(){var u=(time-' + a + ')/' + span + ';if(u<0||u>1)return 0;return sm(u/0.2)*sm((1-u)/0.2);})();');
            if (plan && (plan[4] || plan[5] || plan[6])) {
                var bell = 'B' + n;
                head.push('var ' + bell + '=(time<=' + a + '||time>=' + b + ')?0:Math.sin(Math.PI*(time-' + a + ')/' + span + ');');
                rot.push('r=[r[0]+(' + num(plan[4]) + ')*' + bell + ',r[1]+(' + num(plan[5]) + ')*' + bell + ',r[2]+(' + num(plan[6]) + ')*' + bell + '];');
            }
            switch (mv.type) {
            case 'push': case 'pull': case 'rotatePush':
                f = num(mv.type === 'pull' ? -0.45 : 0.35);
                pos.push('f=(' + f + ')*' + A + '*' + P + ';p=[p[0]+T[0]*f,p[1]+T[1]*f,p[2]+T[2]*f];');
                if (mv.type === 'rotatePush') rot.push('r[2]+=' + num(mv.roll === 0 ? 0 : (mv.roll || 6)) + '*' + A + '*' + P + ';');
                break;
            case 'impact':
                pos.push('k=' + P + ';s=Math.sin(Math.PI*k)*(1-k)*' + num((mv.bounce === 0 ? 0 : (mv.bounce || 40)) / 100 * 0.6) + ';f=0.3*' + A + '*(k+s);p=[p[0]+T[0]*f,p[1]+T[1]*f,p[2]+T[2]*f];');
                zoom.push('k=' + P + ';s=Math.sin(Math.PI*k)*(1-k)*' + num((mv.bounce === 0 ? 0 : (mv.bounce || 40)) / 100 * 0.6) + ';z*=1+0.08*' + A + '*s;');
                break;
            case 'pan':
                th = (mv.angle || 0) * DEG;
                pos.push('f=0.18*' + A + '*' + P + ';p=[p[0]+(' + num(Math.cos(th)) + ')*f*W,p[1]+(' + num(Math.sin(th)) + ')*f*H,p[2]];');
                break;
            case 'rise':
                s = sideSign(mv);
                pos.push('f=0.16*' + A + '*' + P + ';p=[p[0],p[1]+(' + num(s) + ')*f*H,p[2]];');
                rot.push('r[0]+=(' + num(-s * 3) + ')*' + A + '*' + P + ';');
                break;
            case 'orbit':
                s = -sideSign(mv);
                pos.push('th=(' + num(s * 14) + ')*' + A + '*' + P + '*Math.PI/180;ox=R0[0]-S[0];oz=R0[2]-S[2];p=[p[0]+ox*Math.cos(th)+oz*Math.sin(th)-ox,p[1],p[2]-ox*Math.sin(th)+oz*Math.cos(th)-oz];');
                rot.push('r[1]+=(' + num(s * 14) + ')*' + A + '*' + P + ';');
                break;
            case 'dollyZoom':
                pos.push('f=0.6*' + A + '*' + P + ';p=[p[0],p[1],p[2]-f*Z];');
                zoom.push('f=0.6*' + A + '*' + P + ';z*=(Z+f*Z-' + num(g.ds) + ')/(Z-' + num(g.ds) + ');');
                break;
            case 'zoom':
                zoom.push('z*=1+(' + num(mv.side === 1 ? -0.3 : 0.5) + ')*' + A + '*' + P + ';');
                break;
            case 'breathe':
                pos.push('k=(' + sampleTime + '-' + a + ')*2*Math.PI/5.2;p=[p[0]+Math.sin(k)*0.012*W*' + A + '*' + E + ',p[1]+Math.cos(k*0.8)*0.009*H*' + A + '*' + E + ',p[2]];');
                zoom.push('k=(' + sampleTime + '-' + a + ')*2*Math.PI/5.2;z*=1+0.025*' + A + '*' + E + '*Math.sin(k*0.6+1);');
                break;
            case 'handheld':
                if (plan && plan[3]) { periodicTerms(head, pos, rot, n, a, sampleTime, span, E, plan); break; }
                var args = reverse ? ',1,0.5,' + sampleTime : '';
                // wiggle() adds its noise to the property's own (static) value; the envelope scales the noise only
                f = num(mv.freq || 1.6);
                pos.push('seedRandom(' + num(mv.seed || 1) + ',true);w=wiggle(' + f + ',' + num(0.012 * mv.amount / 100) + '*W' + args + ');p=[p[0]+(w[0]-value[0])*' + E + ',p[1]+(w[1]-value[1])*' + E + '*H/W,p[2]];');
                rot.push('seedRandom(' + num((mv.seed || 1) + 13) + ',true);w=wiggle(' + f + ',' + num(1.2 * mv.amount / 100) + args + ');r=[r[0]+(w[0]-value[0])*' + E + ',r[1]+(w[1]-value[1])*' + E + ',r[2]+(w[2]-value[2])*0.5*' + E + '];');
                break;
            case 'whip':
                s = sideSign(mv);
                rot.push('r[1]+=(' + num(s * 15) + ')*' + A + '*' + P + ';');
                break;
            }
        }
        var pre = head.join('\n') + '\nvar f,k,s,th,ox,oz,w;\n';
        return {
            position:pre + pos.join('\n') + '\np',
            orientation:pre + rot.join('\n') + '\nr',
            zoom:pre + zoom.join('\n') + '\nMath.max(1,Z*z)',
            moves:n, g:g
        };
    }
    // Scale expression for a card at depth z0: rest compensation times the sampled overscan.
    function scaleExpression(g, z0, samples, t0, fps) {
        var base = num((g.Z + z0) / g.Z * 100), S = [], i;
        for (i = 0; i < samples.length; i++) S.push(num(samples[i]));
        return 'var s=[' + S.join(',') + '],x=(time-' + num(t0) + ')*' + num(fps) + ',i=Math.floor(x),o=1;' +
            'if(i<0)o=s[0];else if(i>=s.length-1)o=s[s.length-1];else o=s[i]+(s[i+1]-s[i])*(x-i);' +
            'var b=' + base + '*o;[b,b,b]';
    }

    return {plateBounds:plateBounds, motionPlan:motionPlan, extendMotion:extendMotion, loopNoise:loopNoise, geometry:geometry, pose:pose, deltas:deltas, project:project, toCamera:toCamera, unproject:unproject, coverage:coverage, coverageAt:coverageAt,
        expressions:expressions, scaleExpression:scaleExpression, evalCurve:evalCurve, curveCode:curveCode, progressAt:progressAt, envelopeAt:envelopeAt, FILM:FILM};
});
