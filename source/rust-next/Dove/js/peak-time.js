/* Visual peak timing, shared by CEP, ExtendScript and emitted expressions. ES3/ASCII. */
(function (root, factory) {
    var curve = root.DoveCurve, shake = root.DoveShake;
    if ((!curve || !shake) && typeof module === 'object' && module.exports) { curve = curve || require('./curve-model.js'); shake = shake || require('./shake-math.js'); }
    var api = factory(curve, shake);
    if (typeof module === 'object' && module.exports) module.exports = api;
    root.DovePeakTime = api;
})(typeof $ !== 'undefined' && $.global ? ($.global.__DoveBoot || $.global) : (typeof window !== 'undefined' ? window : this), function (Curve, Shake) {
    function fail(message) { var e = Error(message); e.code = 'TIMING_INVALID'; e.beforeMutation = true; return e; }
    function clamp(v) { return Math.max(0, Math.min(1, v)); }
    // Signed/reversing curves can cross half-progress more than once. Keep every
    // segment; use the crossing nearest the original curve midpoint as its impact.
    function crossing(points) {
        var p = Curve.clean(points), tangents = Curve.tangents(p), best = null, i, lo, hi, mid, y, ascending, n, found;
        for (i = 0; i < p.length - 1; i++) {
            if ((p[i][1] - 0.5) * (p[i + 1][1] - 0.5) > 0) continue;
            lo = p[i][0]; hi = p[i + 1][0]; ascending = p[i + 1][1] >= p[i][1];
            if (p[i][1] === 0.5 && p[i + 1][1] === 0.5) found = Math.max(lo, Math.min(hi, 0.5));
            else {
                for (n = 0; n < 44; n++) { mid = (lo + hi) / 2; var h = p[i + 1][0] - p[i][0], u = (mid - p[i][0]) / h, u2 = u*u, u3 = u2*u; y = (2*u3-3*u2+1)*p[i][1]+(u3-2*u2+u)*h*tangents[i]+(-2*u3+3*u2)*p[i+1][1]+(u3-u2)*h*tangents[i+1]; if ((ascending && y < 0.5) || (!ascending && y > 0.5)) lo = mid; else hi = mid; }
                found = (lo + hi) / 2;
            }
            if (best === null || Math.abs(found - 0.5) < Math.abs(best - 0.5)) best = found;
        }
        if (best === null || best <= 0 || best >= 1) throw fail('Curve has no interior half-progress crossing.');
        return best;
    }
    function mapping(peakU, cross) {
        if (!(peakU > 0 && peakU < 1) || !(cross > 0 && cross < 1)) throw fail('Visual peak must lie inside its window.');
        var d0 = cross / peakU, d1 = (1-cross)/(1-peakU), w1 = 2-peakU, w2 = 1+peakU;
        var middle = (w1+w2)/(w1/d0+w2/d1);
        // Secant endpoint slopes and a shared harmonic midpoint, limited by the
        // Fritsch-Carlson monotonicity circle on both segments. No velocity jump.
        middle = Math.min(middle, Math.sqrt(8)*Math.min(d0,d1));
        return [d0,middle,d1];
    }
    function hermite(x, y, h, left, right, u) { var u2=u*u,u3=u2*u; return (2*u3-3*u2+1)*x+(u3-2*u2+u)*h*left+(-2*u3+3*u2)*y+(u3-u2)*h*right; }
    function phase(u, peakU, cross) {
        var m = mapping(peakU,cross); u = clamp(u);
        return u <= peakU ? hermite(0,cross,peakU,m[0],m[1],u/peakU) : hermite(cross,1,1-peakU,m[1],m[2],(u-peakU)/(1-peakU));
    }
    function progress(curve, u, peakU) { return Curve.evaluate(curve, phase(u, peakU, crossing(curve))); }
    function code(curve, timing) {
        var a = timing.t0, b = timing.t1, peak = timing.peak, cross = crossing(curve), k = (peak-a)/(b-a), m = mapping(k,cross);
        return Curve.code(curve) + 'var a='+String(a)+',b='+String(b)+',k='+String(k)+',z='+String(cross)+',M=['+m.join(',')+'];' +
            'function H(x,y,h,l,r,u){var u2=u*u,u3=u2*u;return (2*u3-3*u2+1)*x+(u3-2*u2+u)*h*l+(-2*u3+3*u2)*y+(u3-u2)*h*r;}' +
            'var u=Math.max(0,Math.min(1,(time-a)/(b-a)));var v=(u<=k)?H(0,z,k,M[0],M[1],u/k):H(z,1,1-k,M[1],M[2],(u-k)/(1-k));var P=C(v);\n';
    }
    function resize(timing, context, frames, presetPeak) {
        var fd=context.frameDuration,cut=timing.cut/fd,peak=Math.round(timing.peak/fd),n=frames-1;
        if (frames!==Math.round(frames)||frames<4||frames>120||!(presetPeak>=20&&presetPeak<=80)) throw fail('Invalid manual timing length or peak percentage.');
        var low=Math.ceil(Math.max(context.firstFrame,Math.max(cut,peak)-n+1,peak-.8*n)-1e-7);
        var high=Math.floor(Math.min(context.lastFrame-frames,Math.min(cut,peak)-1,peak-.2*n)+1e-7);
        if(low>high){var e=fail('The requested manual window cannot contain the cut and visual peak.');e.code='TIMING_CONFLICT';throw e;}
        var start=Math.max(low,Math.min(high,peak-Math.round(n*presetPeak/100))),out={},key;
        for(key in timing)if(Object.prototype.hasOwnProperty.call(timing,key))out[key]=timing[key];
        out.t0=start*fd;out.t1=(start+n)*fd;out.frames=frames;out.pre=peak-start;out.post=n-out.pre;out.peakPercent=100*out.pre/n;out.basis='manual';
        return out;
    }
    function shakeScene(geometry, p, window) {
        var k = (window.peak - window.t0) / (window.t1 - window.t0), env = Shake.parseEnv(p.shakeEnv), q = {}, key;
        if (!(k > 0 && k < 1)) throw fail('Shake peak must lie inside its window.');
        for (key in p) if (Object.prototype.hasOwnProperty.call(p, key)) q[key] = p[key];
        if (Shake.active(p)) {
            var ix = Shake.envPeakIndex(env);
            if (env.pts[ix][1] > 0 && (ix === 0 || ix === env.pts.length - 1)) throw fail('Shake envelope needs an interior maximum for audio alignment.');
            try { q.shakeEnv = Shake.envString(Shake.envAlignPeak(env, k)); } catch (e) { throw fail(e.message || String(e)); }
        }
        return Shake.scene(geometry, q, {t0:window.t0,t1:window.t1,fps:window.fps,cut:window.peak});
    }
    return {version:1,resize:resize,mapping:mapping,crossing:crossing,phase:phase,progress:progress,code:code,shakeScene:shakeScene};
});
