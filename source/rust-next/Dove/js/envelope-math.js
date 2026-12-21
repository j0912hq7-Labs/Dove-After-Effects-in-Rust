/* Dove 3.2: shared, ES3/ASCII-only TimePlan and amplitude envelope.
   This is distinct from the existing one-way Progress curve. No AE writes. */
(function (root, factory) {
    var api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    root.DoveEnvelope = api;
})(typeof $ !== "undefined" && $.global ? ($.global.__DoveBoot || $.global) : (typeof window !== "undefined" ? window : this), function () {
    var POWER = Math.log(1 / 6) / Math.log(0.5);
    function finite(v) { return typeof v === "number" && isFinite(v); }
    function literal(v) { return v.toPrecision(17); }
    function integer(v, label) {
        if (!finite(v) || Math.floor(v) !== v || Math.abs(v) > 9007199254740991) throw Error("INVALID_INTEGER: " + label);
    }
    function timePlan(peakFrame, requestedFrames, totalFrames, frameDuration) {
        integer(peakFrame, "peakFrame"); integer(requestedFrames, "requestedFrames"); integer(totalFrames, "totalFrames");
        if (!finite(frameDuration) || frameDuration <= 0) throw Error("INVALID_FRAME_DURATION");
        if (requestedFrames < 3 || totalFrames < 3 || peakFrame < 0 || peakFrame >= totalFrames) throw Error("INVALID_WINDOW");
        var left = Math.floor((requestedFrames - 1) / 2), right = requestedFrames - 1 - left;
        var first = Math.max(0, peakFrame - left), last = Math.min(totalFrames - 1, peakFrame + right);
        if (first === peakFrame || last === peakFrame) throw Error("NO_TWO_SIDED_ROOM");
        var start = first * frameDuration, peak = peakFrame * frameDuration, end = last * frameDuration, out = (last + 1) * frameDuration;
        if (!finite(out) || !(start < peak && peak < end && end < out)) throw Error("NON_FINITE_TIME");
        var candidates = [first, first + Math.floor((peakFrame - first) / 2), peakFrame, peakFrame + Math.ceil((last - peakFrame) / 2), last];
        var knots = [], i;
        for (i = 0; i < candidates.length; i++) if (!i || candidates[i] > candidates[i - 1]) knots.push(candidates[i]);
        return {schema:1, frameDuration:frameDuration, firstFrame:first, peakFrame:peakFrame, lastFrame:last,
            requestedFrames:requestedFrames, effectiveFrames:last - first + 1, start:start, peak:peak, end:end, outPoint:out,
            boundaryPolicy:"clip-preserve-peak-reject-one-sided", knots:knots};
    }
    function checkPlan(plan) {
        if (!plan || !finite(plan.start) || !finite(plan.peak) || !finite(plan.end) || !(plan.start < plan.peak && plan.peak < plan.end)) throw Error("INVALID_PLAN");
    }
    // This exact kernel is also serialized into the AE expression; no frame rounding.
    function normalized(time, start, peak, end, power) {
        if (time <= start || time >= end) return 0;
        if (time === peak) return 1;
        var x = (time < peak ? (time - peak) / (peak - start) : (time - peak) / (end - peak));
        return Math.pow(Math.max(0, (1 + Math.cos(Math.PI * x)) / 2), power);
    }
    function envelope(time, plan) {
        if (!finite(time)) throw Error("NON_FINITE_TIME");
        checkPlan(plan);
        return normalized(time, plan.start, plan.peak, plan.end, POWER);
    }
    function valueAt(time, plan, neutral, amplitude) {
        if (!finite(neutral) || !finite(amplitude)) throw Error("NON_FINITE");
        var result = neutral + amplitude * envelope(time, plan);
        if (!finite(result)) throw Error("NON_FINITE_OUTPUT");
        return result;
    }
    function keyframes(plan, amplitude) {
        checkPlan(plan);
        var result = [], i, f, t;
        for (i = 0; i < plan.knots.length; i++) {
            f = plan.knots[i]; t = f * plan.frameDuration;
            result.push({frame:f, time:t, value:valueAt(t, plan, 0, amplitude), role:(f === plan.peakFrame ? "peak" : "mirror")});
        }
        return result;
    }
    function compile(plan, managedKeys, modifierCode) {
        checkPlan(plan);
        if (!managedKeys || !plan.knots || managedKeys.length !== plan.knots.length) throw Error("INVALID_MANAGED_KEYS");
        var times = [], values = [], peakIndex = -1, i, k, isPeak, mirror, mirrorLiteral, binary;
        for (i = 0; i < managedKeys.length; i++) {
            k = managedKeys[i]; isPeak = plan.knots[i] === plan.peakFrame;
            if (!k || !finite(k.time) || k.time !== plan.knots[i] * plan.frameDuration) throw Error("INVALID_MANAGED_KEYS");
            mirror = 0; mirrorLiteral = "0";
            if (!isPeak) {
                if (k.rawBinary !== undefined) {
                    binary = k.rawBinary;
                    if (!binary || !finite(binary.mantissa) || Math.floor(binary.mantissa) !== binary.mantissa || Math.abs(binary.mantissa) > 33554432 ||
                        !finite(binary.exponent) || Math.floor(binary.exponent) !== binary.exponent || binary.exponent < -149 || binary.exponent > 104) throw Error("INVALID_MANAGED_KEYS");
                    mirror = binary.mantissa * Math.pow(2, binary.exponent);
                    // Small integer text is exact even on AE hosts with broken decimal formatting.
                    mirrorLiteral = "(" + binary.mantissa + "*Math.pow(2," + binary.exponent + "))";
                } else if (k.valueText !== undefined) {
                    if (typeof k.valueText !== "string" || !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(k.valueText)) throw Error("INVALID_MANAGED_KEYS");
                    mirror = Number(k.valueText);
                } else mirror = k.value;
                if (!finite(mirror)) throw Error("INVALID_MANAGED_KEYS");
                if (k.rawBinary === undefined) mirrorLiteral = literal(mirror);
            }
            if (isPeak) peakIndex = i;
            times.push(literal(k.time)); values.push(mirrorLiteral);
        }
        if (peakIndex < 0) throw Error("INVALID_MANAGED_KEYS");
        // Peak metadata has no amplitude; only key(peakIndex+1).value owns it.
        // Mirrors are the host's actual readback, not ideal double-precision values.
        // Binary mirrors are authoritative; decimal fields support older records only.
        // An absolute tolerance floor would hide real tiny edits.
        return "// DoveEnvelope/1; native tangents require explicit custom mode.\n(function(){\n" +
            String(normalized) + "\nvar ts=[" + times.join(",") + "],vs=[" + values.join(",") + "],pi=" + peakIndex + ";\n" +
            "var fallback=(typeof value==='number'&&isFinite(value)?value:0),i,k,a,r;\n" +
            "try {\nif(numKeys!==ts.length)return fallback;\n" +
            "for(i=0;i<ts.length;i++){k=key(i+1);if(!isFinite(k.value))return 0;" +
            "if(Math.abs(k.time-ts[i])>" + literal(Math.max(1e-10, plan.frameDuration * 1e-7)) + ")return fallback;" +
            "if(i!==pi&&Math.abs(k.value-vs[i])>1e-12*Math.max(Math.abs(k.value),Math.abs(vs[i])))return fallback;}\n" +
            "a=key(pi+1).value;r=a*normalized(time," + literal(plan.start) + "," + literal(plan.peak) + "," + literal(plan.end) + "," + literal(POWER) + ");\n" +
            (modifierCode ? "r*=(" + modifierCode + ");\n" : "") +
            "return (isFinite(r)?r:0);\n}catch(e){return 0;}\n})()";
    }
    /* Adaptive LINEAR bake. On each half, f(x)=cos(pi*x/2)^(2*POWER), x in [0,1].
       The interval bound below bounds |f''|; linear interpolation error <= M*h*h/8.
       We split at the peak because its two time scales can differ. The caller must
       actually write LINEAR keys before disabling the linked expression. */
    function bake(plan, amplitude, tolerance) {
        checkPlan(plan);
        if (!finite(amplitude)) throw Error("NON_FINITE");
        if (!finite(tolerance) || tolerance <= 0) throw Error("INVALID_TOLERANCE");
        var keys = [{time:plan.start, value:0}], maximum = 0, count = 0, q = 2 * POWER;
        function bound(a, b, duration) {
            var x1 = Math.min(1, Math.abs((a - plan.peak) / duration));
            var x2 = Math.min(1, Math.abs((b - plan.peak) / duration));
            var c = Math.cos(Math.PI * Math.min(x1, x2) / 2), s = Math.sin(Math.PI * Math.max(x1, x2) / 2);
            var h = (b - a) / duration;
            return Math.abs(amplitude) * q * Math.PI * Math.PI / 32 *
                ((q - 1) * Math.pow(c, q - 2) * s * s + Math.pow(c, q)) * h * h;
        }
        function segment(a, b, duration, depth) {
            var error = bound(a, b, duration), middle;
            if (++count > 16380) throw Error("BAKE_BUDGET");
            if (!finite(error)) throw Error("BAKE_NON_FINITE");
            if (error <= tolerance) {
                if (keys.length >= 8192) throw Error("BAKE_BUDGET");
                keys.push({time:b, value:valueAt(b, plan, 0, amplitude)});
                maximum = Math.max(maximum, error);
                return;
            }
            middle = a + (b - a) / 2;
            if (depth >= 40 || middle === a || middle === b) throw Error("BAKE_RESOLUTION");
            segment(a, middle, duration, depth + 1);
            segment(middle, b, duration, depth + 1);
        }
        segment(plan.start, plan.peak, plan.peak - plan.start, 0);
        segment(plan.peak, plan.end, plan.end - plan.peak, 0);
        return {keys:keys, interpolation:"LINEAR", tolerance:tolerance, maxErrorBound:maximum};
    }
    return {POWER:POWER, timePlan:timePlan, envelope:envelope, valueAt:valueAt, keyframes:keyframes, compile:compile, bake:bake};
});
