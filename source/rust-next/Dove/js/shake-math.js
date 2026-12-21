/* Dove 3D shake maths (dual engine: browser panel, ExtendScript host, and the AE expression text it emits).
   2.8.0 model, in picture terms: at the envelope peak the picture JUMPS ALONG the ball's line (one noise for the
   position vector, sign-normalised so the first kick goes the way the line points) and TURNS ABOUT ITS OWN CENTRE like
   the ball does (one noise for the rotation vector = AE orientation angles). The camera inside OUTPUT gets the inverse
   pose: pos = c + R^T((0,0,-Z) - d), orientation = Euler(R^T). A zero vector, a closed channel or strength 0 is a still picture.
   Everything here is ES3 and ASCII only (a BOM-less file read by ExtendScript is decoded in the system code page):
   no Array.prototype.map/forEach/indexOf, no JSON, every ternary wrapped in parentheses.
   The noise path uses integer hashing and polynomials only, so position-only shakes agree bit for bit across CEF,
   ExtendScript and both AE expression engines; the rotation path (sin/cos/atan2) agrees to the last ulp or so. */
(function (root, factory) {
    var cm = root.DoveCamMath;
    if (!cm && typeof module === "object" && module.exports) cm = require("./cam-math.js");
    var api = factory(cm);
    if (typeof module === "object" && module.exports) module.exports = api;
    root.DoveShake = api;
})(typeof $ !== "undefined" && $.global ? ($.global.__DoveBoot || $.global) : (typeof window !== "undefined" ? window : this), function (CM) {
    if (!CM) throw Error("DoveCamMath must be loaded before DoveShake.");
    var M31 = 2147483647, NORM = 0.33, FOCAL = 40, MAX_ENV = 32, MIN_ENV = 2, MIN_GAP = 0.005, DEG = Math.PI / 180, DG = 180 / Math.PI;

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function num(v, d) { v = Number(v); return (isFinite(v) ? v : d); }
    function isArray(a) { return Object.prototype.toString.call(a) === "[object Array]"; }
    function r6(v) { v = Math.round(v * 1e6) / 1e6; return ((v === 0) ? 0 : v); }   // every constant that reaches an expression is rounded once, here (no -0)
    function str(v) { return String(r6(v)); }
    function r6list(a) { var o = [], i; for (i = 0; i < a.length; i++) o.push(r6(a[i])); return o; }

    /* ---- deterministic noise -------------------------------------------------------------------- */
    function hash(seed, k) {                         // -> [0,1); Lehmer 48271 x3 + one xorshift, mod 2^31-1
        var h = (k * 2654435 + seed * 40503 + 1);
        h = ((h % M31) + M31) % M31;
        h = (h * 48271) % M31;
        h = (h * 48271) % M31;
        h = (h ^ (h >>> 11));
        h = (h * 48271) % M31;
        return h / M31;
    }
    function slope(seed, k) {                        // random sign, magnitude in [0.5, 1]
        var r = hash(seed, k), g = hash(seed + 9, k);
        return ((g < 0.5) ? -1 : 1) * (0.5 + 0.5 * r);
    }
    function gnoise(t, f, seed) {                    // 1D gradient noise: zero at every lattice point, quintic fade (C2)
        var x = t * f, k = Math.floor(x), u = x - k, a = slope(seed, k) * u, b = slope(seed, k + 1) * (u - 1), w = u * u * u * (u * (u * 6 - 15) + 10);
        return a + (b - a) * w;
    }
    // NORM 0.33: the phase-aligned swing at the peak comes out near 1, so an amplitude reads as "the displacement at the impact"
    function noise(t, f, seed) { return (0.7 * gnoise(t, f, seed) + 0.3 * gnoise(t, 2 * f, seed + 101)) / NORM; }
    function sm(u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }

    /* ---- envelope: a list of points -> monotone cubic Hermite (Fritsch-Carlson) ----------------------------
       parsed = {explicit:boolean, pts:[[u, v], ...]}; u 0..1 ascending (first 0, last 1), v 0..100.
       Legacy text "0,0,2,15,3,0,0" (values only, explicit=false): spread evenly with the largest value on the cut.
       Point text "0:0,0.2:0,0.5:15,1:0" (explicit=true): the times are used as given. */
    var SEP = new RegExp("[\\s,;" + String.fromCharCode(0xff0c, 0x3001) + "]+");
    function parseEnv(raw) {
        if (raw && typeof raw === "object" && !isArray(raw) && isArray(raw.pts)) return cleanPts(raw.pts, !!raw.explicit);
        var parts = (isArray(raw) ? raw : String((raw === undefined || raw === null) ? "" : raw).replace(/^\s+|\s+$/g, "").split(SEP));
        var pts = [], explicit = false, plain = false, i, item, pair, v;
        for (i = 0; i < parts.length; i++) {
            item = parts[i];
            if (item === "" || item === null || item === undefined) continue;
            if (isArray(item)) { explicit = true; pts.push([Number(item[0]), Number(item[1])]); continue; }
            pair = String(item).split(":");
            if (pair.length === 2) { explicit = true; pts.push([Number(pair[0]), Number(pair[1])]); }
            else { plain = true; v = Number(item); if (!isFinite(v)) throw Error("Envelope item " + (pts.length + 1) + " is not a number: " + item); pts.push([0, v]); }
        }
        if (explicit && plain) throw Error("Envelope mixes timed points with plain values.");
        if (!explicit) for (i = 0; i < pts.length; i++) pts[i][0] = ((pts.length > 1) ? i / (pts.length - 1) : 0);
        return cleanPts(pts, explicit);
    }
    function cleanPts(src, explicit) {
        var pts = [], i, u, v;
        if (!isArray(src) || src.length < MIN_ENV) throw Error("Envelope needs at least " + MIN_ENV + " values.");
        if (src.length > MAX_ENV) throw Error("Envelope allows at most " + MAX_ENV + " values.");
        for (i = 0; i < src.length; i++) {
            u = Number(src[i][0]); v = Number(src[i][1]);
            if (!isFinite(v) || !isFinite(u)) throw Error("Envelope item " + (i + 1) + " must be numbers.");
            pts.push([clamp(u, 0, 1), clamp(v, 0, 100)]);
        }
        if (explicit) {
            pts.sort(function (a, b) { return a[0] - b[0]; });
            pts[0][0] = 0; pts[pts.length - 1][0] = 1;
            for (i = 1; i < pts.length; i++) if (pts[i][0] < pts[i - 1][0] + MIN_GAP) pts[i][0] = pts[i - 1][0] + MIN_GAP;
            if (pts[pts.length - 1][0] > 1) throw Error("Envelope points are too close together.");
            pts[pts.length - 1][0] = 1;
        } else for (i = 0; i < pts.length; i++) pts[i][0] = i / (pts.length - 1);
        return {explicit: explicit, pts: pts};
    }
    function envString(p) {
        var o = [], i;
        for (i = 0; i < p.pts.length; i++) o.push(p.explicit ? (String(Math.round(p.pts[i][0] * 1000) / 1000) + ":" + String(Math.round(p.pts[i][1] * 10) / 10)) : String(Math.round(p.pts[i][1] * 10) / 10));
        return o.join(",");
    }
    function tangents(xs, ys) {
        var n = xs.length, d = [], m = [], i, a, b, s, tau;
        for (i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
        m[0] = d[0]; m[n - 1] = d[n - 2];
        for (i = 1; i < n - 1; i++) m[i] = ((d[i - 1] * d[i] <= 0) ? 0 : (d[i - 1] + d[i]) / 2);
        for (i = 0; i < n - 1; i++) {
            if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
            a = m[i] / d[i]; b = m[i + 1] / d[i]; s = a * a + b * b;
            if (s > 9) { tau = 3 / Math.sqrt(s); m[i] = tau * a * d[i]; m[i + 1] = tau * b * d[i]; }
        }
        return m;
    }
    // where the points sit on the window: explicit times as given; a legacy list is spread so its largest value lands on peakU
    function envPositions(p, peakU) {
        var n = p.pts.length, xs = [], i, imax = 0;
        if (p.explicit) { for (i = 0; i < n; i++) xs.push(p.pts[i][0]); return xs; }
        for (i = 1; i < n; i++) if (p.pts[i][1] > p.pts[imax][1]) imax = i;
        if (typeof peakU !== "number" || !(peakU > 0 && peakU < 1) || imax === 0 || imax === n - 1) peakU = null;
        for (i = 0; i < n; i++) {
            if (peakU === null) xs.push(i / (n - 1));
            else if (i <= imax) xs.push(peakU * i / imax);
            else xs.push(peakU + (1 - peakU) * (i - imax) / (n - 1 - imax));
        }
        return xs;
    }
    function envTable(p, peakU) {
        var xs = envPositions(p, peakU), ys = [], i;
        for (i = 0; i < p.pts.length; i++) ys.push(p.pts[i][1] / 100);
        return {X: xs, Y: ys, M: tangents(xs, ys)};
    }
    function envAt(tb, u) {
        var X = tb.X, Y = tb.Y, M = tb.M, k = 0, h, t, t2, t3;
        if (u <= 0) return Y[0];
        if (u >= 1) return Y[Y.length - 1];
        while (k < X.length - 2 && u > X[k + 1]) k++;
        h = X[k + 1] - X[k]; t = (u - X[k]) / h; t2 = t * t; t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * Y[k] + (t3 - 2 * t2 + t) * h * M[k] + (-2 * t3 + 3 * t2) * Y[k + 1] + (t3 - t2) * h * M[k + 1];
    }
    // editing (pure; the panel's envelope editor calls these and redraws)
    function envExplicit(p, peakU) { var xs = envPositions(p, peakU), pts = [], i; for (i = 0; i < p.pts.length; i++) pts.push([xs[i], p.pts[i][1]]); return cleanPts(pts, true); }
    function envMove(p, i, u, v, peakU) {           // u === null keeps the time (a vertical drag keeps a legacy envelope legacy)
        var q = ((u === null || u === undefined) ? cleanPts(p.pts, p.explicit) : envExplicit(p, peakU)), n = q.pts.length, lo, hi;
        if (i < 0 || i >= n) throw Error("No such envelope point.");
        q.pts[i][1] = clamp(num(v, q.pts[i][1]), 0, 100);
        if (u !== null && u !== undefined && i > 0 && i < n - 1) {
            lo = q.pts[i - 1][0] + MIN_GAP; hi = q.pts[i + 1][0] - MIN_GAP;
            q.pts[i][0] = clamp(num(u, q.pts[i][0]), lo, hi);
        }
        return cleanPts(q.pts, q.explicit);
    }
    function envAdd(p, u, v, peakU) {
        var q = envExplicit(p, peakU), pts = q.pts.slice(0), i;
        if (pts.length >= MAX_ENV) throw Error("Envelope allows at most " + MAX_ENV + " values.");
        u = clamp(num(u, 0.5), MIN_GAP, 1 - MIN_GAP);
        for (i = 0; i < pts.length; i++) if (Math.abs(pts[i][0] - u) < MIN_GAP) throw Error("Envelope points are too close together.");
        pts.push([u, clamp(num(v, 0), 0, 100)]);
        q = cleanPts(pts, true);
        for (i = 0; i < q.pts.length; i++) if (Math.abs(q.pts[i][0] - u) < 1e-9) q.index = i;
        return q;
    }
    function envRemove(p, i, peakU) {
        var q = envExplicit(p, peakU), pts = q.pts.slice(0);
        if (i <= 0 || i >= pts.length - 1) throw Error("The first and last envelope points stay.");
        pts.splice(i, 1);
        return cleanPts(pts, true);
    }
    // index of the largest value (the impact); interior points first, ties to the earliest
    function envPeakIndex(p) { var i, imax = 0; for (i = 1; i < p.pts.length; i++) if (p.pts[i][1] > p.pts[imax][1]) imax = i; return imax; }
    // one-off command: stretch the times on each side of the peak so the peak lands on peakU (a legacy list already does)
    function envAlignPeak(p, peakU) {
        var q = envExplicit(p, peakU), n = q.pts.length, imax = envPeakIndex(q), old, pts = [], i, u;
        if (!p.explicit) return cleanPts(p.pts, false);
        if (imax === 0 || imax === n - 1) throw Error("The envelope has no interior peak to align.");
        if (!(peakU > 0 && peakU < 1)) throw Error("The cut is not inside the window.");
        old = q.pts[imax][0];
        for (i = 0; i < n; i++) {
            u = q.pts[i][0];
            pts.push([((i <= imax) ? u * peakU / old : peakU + (u - old) * (1 - peakU) / (1 - old)), q.pts[i][1]]);
        }
        return cleanPts(pts, true);
    }

    /* ---- rotation helpers (the ball and the pose maths share these) ----------------------------------------
       Euler angles are AE orientation angles: X, then Y, then Z (R = Rz * Ry * Rx, row major), exactly as cam-math's
       rotation(). rotM() is written out in closed form in the same operation order as the expression text, so the
       browser/host pose and the AE expression agree bit for bit. */
    function rotM(a) {
        var k = Math.PI / 180, cx = Math.cos(a[0] * k), sx = Math.sin(a[0] * k), cy = Math.cos(a[1] * k), sy = Math.sin(a[1] * k), cz = Math.cos(a[2] * k), sz = Math.sin(a[2] * k);
        return [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]];
    }
    function matrixEuler(M) {                       // 3x3 (Rz*Ry*Rx form) -> [rx, ry, rz] degrees
        var sy = -M[2][0];
        if (sy > 1) sy = 1;
        if (sy < -1) sy = -1;
        return [Math.atan2(M[2][1], M[2][2]) * DG, Math.asin(sy) * DG, Math.atan2(M[1][0], M[0][0]) * DG];
    }
    function axisAngleMatrix(r) {                    // r = [rx, ry, rz] degrees (axis * angle) -> 3x3 (row major)
        var a = Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]), x, y, z, c, s, t;
        if (a < 1e-9) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
        x = r[0] / a; y = r[1] / a; z = r[2] / a; c = Math.cos(a * DEG); s = Math.sin(a * DEG); t = 1 - c;
        return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]];
    }
    function matrixAxisAngle(R) {                    // 3x3 -> [rx, ry, rz] degrees (axis * angle)
        var tr = R[0][0] + R[1][1] + R[2][2], a = Math.acos(clamp((tr - 1) / 2, -1, 1)), s = Math.sin(a), x, y, z, d;
        if (a < 1e-9) return [0, 0, 0];
        if (s < 1e-6) {                              // near 180 degrees: take the axis from the diagonal
            x = Math.sqrt(Math.max(0, (R[0][0] + 1) / 2)); y = Math.sqrt(Math.max(0, (R[1][1] + 1) / 2)); z = Math.sqrt(Math.max(0, (R[2][2] + 1) / 2));
            if (R[0][1] < 0) y = -y; if (R[0][2] < 0) z = -z;
        } else { x = (R[2][1] - R[1][2]) / (2 * s); y = (R[0][2] - R[2][0]) / (2 * s); z = (R[1][0] - R[0][1]) / (2 * s); }
        d = a / DEG;
        return [x * d, y * d, z * d];
    }
    function mul3(A, B) { var o = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], i, j, k; for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) o[i][j] += A[i][k] * B[k][j]; return o; }
    function apply3(R, v) { return [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]]; }
    function applyT3(R, v) { return [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]]; }
    // turn an Euler orientation by an incremental axis-angle (degrees, e.g. a trackball step); each angle stays within maxDeg
    function composeEuler(e, delta, maxDeg) {
        var out = matrixEuler(mul3(axisAngleMatrix(delta), rotM(e))), i;
        for (i = 0; i < 3; i++) out[i] = clamp(out[i], -maxDeg, maxDeg);
        return out;
    }
    var rot3 = {eulerMatrix: rotM, matrixEuler: matrixEuler, axisAngleMatrix: axisAngleMatrix, matrixAxisAngle: matrixAxisAngle, mul3: mul3, apply3: apply3, applyT3: applyT3, composeEuler: composeEuler};

    /* ---- parameters ------------------------------------------------------------------------------ */
    // shakeX/Y: % of picture width, shakeZ: % zoom (+ = closer/bigger); together the position vector (direction + amplitude at envelope 100).
    // shakeRx/Ry/Rz: orientation angles in degrees the picture turns through at the peak. shakeAmp: strength % that scales both.
    // shakePos/shakeRot: channel switches (values are kept while a channel is off). All signed: the ball handle can point anywhere.
    function defaults() {
        return {shakeOn: 1, shakePos: 1, shakeRot: 1, shakeAmp: 100, shakeX: 0, shakeY: 10, shakeZ: 3, shakeRx: 0, shakeRy: 0, shakeRz: 0, shakeEnv: "0,0,2,15,3,0,0", shakeFreq: 10, shakeSeed: 1};
    }
    var LIMITS = {shakeAmp: [0, 200], shakeX: [-50, 50], shakeY: [-50, 50], shakeZ: [-50, 50], shakeRx: [-30, 30], shakeRy: [-30, 30], shakeRz: [-30, 30], shakeFreq: [2, 30]};
    function flag(v, d) { return ((num(v, d) > 0) ? 1 : 0); }
    function clean(raw) {
        var d = defaults(), p = {}, k;
        raw = raw || {};
        p.shakeOn = flag(raw.shakeOn, d.shakeOn); p.shakePos = flag(raw.shakePos, d.shakePos); p.shakeRot = flag(raw.shakeRot, d.shakeRot);
        for (k in LIMITS) if (LIMITS.hasOwnProperty(k)) p[k] = clamp(num(raw[k], d[k]), LIMITS[k][0], LIMITS[k][1]);
        p.shakeSeed = clamp(Math.round(num(raw.shakeSeed, d.shakeSeed)), 0, 1000000);
        p.shakeEnv = envString(parseEnv((raw.shakeEnv === undefined || raw.shakeEnv === null || raw.shakeEnv === "") ? d.shakeEnv : raw.shakeEnv));
        return extendMotion(raw, p);
    }
    // Only explicit edits participate. Keep all six controls in their original
    // spaces even when the current output isolates a single pair of axes.
    function motionPlan(p) {
        var loop = p.shakeLoop === 1 ? 1 : 0, axis = p.shakeIso || 0;
        if (!loop && !axis) return null;
        var a = p.shakeAmp / 100, kp = p.shakePos ? a / 100 : 0, kr = p.shakeRot ? a : 0;
        function pick(n, v, gain) { return (!axis || axis === n) ? r6(v * gain) : 0; }
        return [1, loop, axis, pick(1, p.shakeX, kp), pick(2, p.shakeY, kp), pick(3, p.shakeZ, -kp),
            pick(1, p.shakeRx, kr), pick(2, p.shakeRy, kr), pick(3, p.shakeRz, kr)];
    }
    function extendMotion(raw, p) {
        var keys = ["shakeLoop", "shakeIso"], i, v, k, q, plan;
        for (i = 0; i < keys.length; i++) {
            k = keys[i];
            if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
            v = raw[k];
            if (typeof v !== "number" || !isFinite(v) || Math.floor(v) !== v || v < 0 || v > (i ? 3 : 1)) throw Error("Invalid " + k);
            p[k] = v;
        }
        plan = motionPlan(p);
        if (plan) {
            // The receipt is valid only for this exact input. During a drag the
            // controls may already have moved past the previous receipt.
            q = raw.shakeMotion;
            if (isArray(q) && q.length === plan.length) {
                for (i = 0; i < plan.length && q[i] === plan[i]; i++) {}
                if (i === plan.length) plan = q.slice(0);
            }
            p.shakeMotion = plan;
        }
        return p;
    }
    function loopNoise(t, f, seed, period) {
        var x = ((t % period) + period) % period, w = sm(x / period);
        return noise(x, f, seed) * (1 - w) + noise(x - period, f, seed) * w;
    }
    function sample(t, f, seed, period) {
        return period ? loopNoise(t, f, seed, period) : noise(t, f, seed);
    }
    // does this parameter set move the picture at all? (off, strength 0, both channels closed or zero = the 2.7.4 structure)
    function active(p) {
        if (!p.shakeOn || !(p.shakeAmp > 0)) return false;
        if (p.shakeIso) {
            var coeff = motionPlan(p), i;
            for (i = 3; i < coeff.length; i++) if (coeff[i] !== 0) return true;
            return false;
        }
        if (p.shakePos && (p.shakeX !== 0 || p.shakeY !== 0 || p.shakeZ !== 0)) return true;
        if (p.shakeRot && (p.shakeRx !== 0 || p.shakeRy !== 0 || p.shakeRz !== 0)) return true;
        return false;
    }

    /* ---- scene: geometry, window, pose ------------------------------------------------------------ */
    function geometry(W, H) { return CM.geometry({W: W, H: H, focal: FOCAL, parallax: 50, subject: [W / 2, H / 2]}); }
    // Gradient noise is zero at every lattice point, so a peak that lands on one would get no swing. Each noise is
    // therefore shifted by a phase (16 lattice periods searched in 512 steps) that puts its strongest swing on the peak.
    function phase(F, SD, tc, period) {
        var best = 0, bestV = -1, i, ph, v;
        for (i = 0; i < 512; i++) {
            ph = r6(period ? i / 512 * period : i / 32 / F);
            v = Math.abs(sample(tc + ph, F, SD, period));
            if (v > bestV) { bestV = v; best = ph; }
        }
        return best;
    }
    function sign(v) { return ((v < 0) ? -1 : 1); }
    // win = {t0, t1, fps, cut?}: comp-time window of the transition; cut aligns a legacy envelope's peak
    // Every number the pose maths touches is pre-rounded to 6 decimals, so the browser/host evaluation and the
    // expression text (which prints these same numbers) agree bit for bit.
    function scene(g, p, win) {
        var len = Math.max(1e-4, win.t1 - win.t0), frames = Math.max(1, Math.round(len * win.fps));
        var peakU = ((typeof win.cut === "number") ? clamp((win.cut - win.t0) / len, 0.1, 0.9) : null);
        var env = parseEnv(p.shakeEnv), tb = envTable(env, peakU), F = r6(p.shakeFreq), SD = r6(p.shakeSeed), i, imax = 0, tc, PH, PHm;
        var G = p.shakeAmp / 100, kp = (p.shakePos ? G : 0), kr = (p.shakeRot ? G : 0);
        for (i = 1; i < tb.Y.length; i++) if (tb.Y[i] > tb.Y[imax]) imax = i;
        var period = p.shakeLoop ? r6(len) : 0, plan = null;
        if (period || p.shakeIso) plan = extendMotion(p, {shakeAmp:p.shakeAmp, shakePos:p.shakePos, shakeRot:p.shakeRot,
            shakeX:p.shakeX, shakeY:p.shakeY, shakeZ:p.shakeZ, shakeRx:p.shakeRx, shakeRy:p.shakeRy, shakeRz:p.shakeRz}).shakeMotion;
        tc = r6(tb.X[imax] * len); PH = phase(F, SD, tc, period); PHm = phase(F, SD + 51, tc, period);
        var sc = {
            g: {W: r6(g.W), H: r6(g.H), Z: r6(g.Z)}, p: p, on: active(p), t0: r6(win.t0), t1: r6(win.t1), len: r6(len), frames: frames, fps: win.fps,
            edge: r6(Math.max(2 / frames, 1e-3)),
            A: plan ? r6list([plan[3] * g.W, plan[4] * g.W, plan[5] * g.Z]) : r6list([p.shakeX / 100 * g.W * kp, p.shakeY / 100 * g.W * kp, -p.shakeZ / 100 * g.Z * kp]),   // picture-space jump; -Z: closer = bigger
            B: plan ? plan.slice(6, 9) : r6list([p.shakeRx * kr, p.shakeRy * kr, p.shakeRz * kr]),
            env: {X: r6list(tb.X), Y: r6list(tb.Y), M: r6list(tb.M)}, envPoints: env, peakU: peakU,
            F: F, SD: SD, PH: PH, PHm: PHm, SG: sign(sample(tc + PH, F, SD, period)), SGm: sign(sample(tc + PHm, F, SD + 51, period)), peakT: r6(win.t0 + tb.X[imax] * len)
        };
        if (period) sc.period = period;
        return sc;
    }
    function gain(s, time) {                          // envelope x 2-frame edge fade, 0 outside the window
        var u = (time - s.t0) / s.len, e = 0;
        if (u > 0 && u < 1) e = envAt(s.env, u) * sm(u / s.edge) * sm((1 - u) / s.edge);
        return e;
    }
    // absolute camera pose at a comp time; shape matches DoveCamMath.coverageAt / project. Also returns the picture's
    // own motion: d = where its centre jumped to (px, world z), th = the angles it turned through.
    function pose(s, time) {
        var e = gain(s, time), g = s.g, A = s.A, B = s.B, n, m, d, th, R, b;
        if (!s.on) e = 0;
        n = sample(time - s.t0 + s.PH, s.F, s.SD, s.period) * s.SG;
        m = sample(time - s.t0 + s.PHm, s.F, s.SD + 51, s.period) * s.SGm;
        d = [A[0] * e * n, A[1] * e * n, A[2] * e * n]; th = [B[0] * e * m, B[1] * e * m, B[2] * e * m];
        R = rotM(th); b = [-d[0], -d[1], -g.Z - d[2]];
        return {
            pos: [g.W / 2 + R[0][0] * b[0] + R[1][0] * b[1] + R[2][0] * b[2], g.H / 2 + R[0][1] * b[0] + R[1][1] * b[1] + R[2][1] * b[2], R[0][2] * b[0] + R[1][2] * b[1] + R[2][2] * b[2]],
            rot: eulerT(R), zoom: g.Z, g: g, d: d, th: th, e: e
        };
    }
    function eulerT(R) {                              // Euler angles of R^T (the camera's orientation), same text as the expression
        var sy = -R[0][2];
        if (sy > 1) sy = 1;
        if (sy < -1) sy = -1;
        return [Math.atan2(R[1][2], R[2][2]) * DG, Math.asin(sy) * DG, Math.atan2(R[0][1], R[0][0]) * DG];
    }
    // how much the content must extend past the frame (fraction of its size) so no edge shows at any time:
    // sampled four times per frame (the kick peaks between frames; motion blur sees those poses)
    function margin(s) {
        var i, m = 1, c, n = s.frames * 4;
        if (!s.on) return 0;
        for (i = 0; i <= n; i++) { c = CM.coverageAt(pose(s, s.t0 + i / (s.fps * 4)), 0); if (c > m) m = c; }
        return Math.round((m - 1 + 0.01) * 1e4) / 1e4;
    }

    /* ---- expressions: the same arithmetic as pose(), as text for the camera's Position / Orientation ---- */
    function list(a) { var o = [], i; for (i = 0; i < a.length; i++) o.push(str(a[i])); return "[" + o.join(",") + "]"; }
    function head(s) {
        var g = s.g;
        return "var W=" + str(g.W) + ",H=" + str(g.H) + ",Z=" + str(g.Z) + ",T0=" + str(s.t0) + ",LN=" + str(s.len) + ",F=" + str(s.F) + ",SD=" + str(s.SD) + ",ED=" + str(s.edge) + ",PH=" + str(s.PH) + ",PM=" + str(s.PHm) + ",SG=" + str(s.SG) + ",SM=" + str(s.SGm) + ",DG=180/Math.PI;\n" +
            "var A=" + list(s.A) + ",B=" + list(s.B) + ";\n" +
            "var X=" + list(s.env.X) + ",Y=" + list(s.env.Y) + ",MM=" + list(s.env.M) + ";\n" +
            "function HS(s,k){var M=2147483647,h=(k*2654435+s*40503+1);h=((h%M)+M)%M;h=(h*48271)%M;h=(h*48271)%M;h=(h^(h>>>11));h=(h*48271)%M;return h/M;}\n" +
            "function SL(s,k){var r=HS(s,k),g=HS(s+9,k);return ((g<0.5)?-1:1)*(0.5+0.5*r);}\n" +
            "function GN(t,f,s){var x=t*f,k=Math.floor(x),u=x-k,a=SL(s,k)*u,b=SL(s,k+1)*(u-1),w=u*u*u*(u*(u*6-15)+10);return a+(b-a)*w;}\n" +
            "function NZ(t,f,s){return (0.7*GN(t,f,s)+0.3*GN(t,2*f,s+101))/" + str(NORM) + ";}\n" +
            "function SF(u){u=Math.max(0,Math.min(1,u));return u*u*(3-2*u);}\n" +
            "function EN(u){var k=0,h,t,t2,t3;if(u<=0)return Y[0];if(u>=1)return Y[Y.length-1];while(k<X.length-2&&u>X[k+1])k++;h=X[k+1]-X[k];t=(u-X[k])/h;t2=t*t;t3=t2*t;return (2*t3-3*t2+1)*Y[k]+(t3-2*t2+t)*h*MM[k]+(-2*t3+3*t2)*Y[k+1]+(t3-t2)*h*MM[k+1];}\n" +
            "function RM(a){var k=Math.PI/180,cx=Math.cos(a[0]*k),sx=Math.sin(a[0]*k),cy=Math.cos(a[1]*k),sy=Math.sin(a[1]*k),cz=Math.cos(a[2]*k),sz=Math.sin(a[2]*k);return [[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]];}\n" +
            "var u=(time-T0)/LN,e=0;\n" +
            "if(u>0&&u<1){e=EN(u)*SF(u/ED)*SF((1-u)/ED);}\n" +
            (s.period ? "function LZ(t,f,s){var x=((t%LN)+LN)%LN,w=SF(x/LN);return NZ(x,f,s)*(1-w)+NZ(x-LN,f,s)*w;}\n" : "") +
            "var m=" + (s.period ? "LZ" : "NZ") + "(time-T0+PM,F,SD+51)*SM,R=RM([B[0]*e*m,B[1]*e*m,B[2]*e*m]);\n";
    }
    function expressions(s) {
        var h = head(s);
        return {
            position: h + "var n=" + (s.period ? "LZ" : "NZ") + "(time-T0+PH,F,SD)*SG,b=[-(A[0]*e*n),-(A[1]*e*n),-Z-A[2]*e*n];\n[W/2+R[0][0]*b[0]+R[1][0]*b[1]+R[2][0]*b[2],H/2+R[0][1]*b[0]+R[1][1]*b[1]+R[2][1]*b[2],R[0][2]*b[0]+R[1][2]*b[1]+R[2][2]*b[2]]",
            orientation: h + "var sy=-R[0][2];if(sy>1)sy=1;if(sy<-1)sy=-1;\n[Math.atan2(R[1][2],R[2][2])*DG,Math.asin(sy)*DG,Math.atan2(R[0][1],R[0][0])*DG]"
        };
    }

    /* ---- 2D (2.8.3 live engine): the same pose on the composition's own picture ----------------------
       A Transform effect and a Corner Pin on an adjustment layer: position = centre + the jump's x/y, scale = Z/(Z + its
       z) (the picture came closer), rotation = the roll; the corners = the picture turned about its centre by pitch and
       yaw, seen through the camera (only when those angles are not zero). */
    function flat(s) {
        var h = head(s), n = "var n=" + (s.period ? "LZ" : "NZ") + "(time-T0+PH,F,SD)*SG,d=[A[0]*e*n,A[1]*e*n,A[2]*e*n];\n", out, cs, i;
        // scale: the push, times the zoom that keeps the frame edge covered at this very jump (2.8.5: a Motion Tile on the
        // live engine's adjustment layer moved the whole picture under it, measured on a 2160x3840 edit, so the margin
        // is a zoom of exactly 2x the jump, a few per cent at the peak and nothing outside the window; the roll adds its
        // own share: the corner of a frame turned by r radians stands r x half the longer side further out)
        out = {position: h + n + "[W/2+d[0],H/2+d[1]]",
            scale: h + n + "var r=Math.abs(B[2]*e*m)*Math.PI/180,cv=1+2.25*Math.max(Math.abs(d[0])/W,Math.abs(d[1])/H)+1.1*r*Math.max(W,H)/Math.min(W,H);\n" + "Math.max(1,Z/Math.max(1,Z+d[2]))*100*cv",
            rotation: h + "B[2]*e*m", corners: null};
        if (s.B[0] !== 0 || s.B[1] !== 0) {
            cs = [[-1, -1], [1, -1], [-1, 1], [1, 1]]; out.corners = [];
            for (i = 0; i < 4; i++) out.corners.push(h + "var Q=RM([B[0]*e*m,B[1]*e*m,0]),x=" + str(cs[i][0]) + "*W/2,y=" + str(cs[i][1]) + "*H/2,X=Q[0][0]*x+Q[0][1]*y,Y=Q[1][0]*x+Q[1][1]*y,D=Z+Q[2][0]*x+Q[2][1]*y;\n[W/2+Z*X/Math.max(1,D),H/2+Z*Y/Math.max(1,D)]");
        }
        return out;
    }

    return {
        hash: hash, noise: noise, gnoise: gnoise, sm: sm,
        parseEnv: parseEnv, envString: envString, envTable: envTable, envAt: envAt, envPositions: envPositions, tangents: tangents,
        envExplicit: envExplicit, envMove: envMove, envAdd: envAdd, envRemove: envRemove, envPeakIndex: envPeakIndex, envAlignPeak: envAlignPeak,
        rot3: rot3,
        extendMotion: extendMotion, loopNoise: loopNoise, defaults: defaults, clean: clean, active: active, LIMITS: LIMITS, MAX_ENV: MAX_ENV, MIN_ENV: MIN_ENV, MIN_GAP: MIN_GAP,
        geometry: geometry, scene: scene, gain: gain, pose: pose, margin: margin, expressions: expressions, flat: flat,
        NORM: NORM, FOCAL: FOCAL, VERSION: "3.4.0"
    };
});
