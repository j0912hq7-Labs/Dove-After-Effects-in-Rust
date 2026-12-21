/* Dove progress curves. ES3, shared by CEP, ExtendScript and generated AE expressions.
   X is normalized time. Y is signed progress: a falling segment reverses the move.
   Only consumers with a physical bound (for example opacity) may clamp progress. */
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    root.DoveCurve = api;
})(typeof $ !== 'undefined' && $.global ? ($.global.__DoveBoot || $.global) : (typeof window !== 'undefined' ? window : this), function () {
    var MIN_Y = -10, MAX_Y = 10, MAX_POINTS = 128, MIN_X_GAP = 0.000001;
    function array(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
    function clean(points) {
        if (!array(points) || points.length < 2 || points.length > MAX_POINTS) throw Error('Curve requires 2 to ' + MAX_POINTS + ' points.');
        var out = [], i, x, y;
        for (i = 0; i < points.length; i++) {
            if (!array(points[i]) || points[i].length !== 2) throw Error('Each curve point requires X and Y.');
            x = Number(points[i][0]); y = Number(points[i][1]);
            if (!isFinite(x) || !isFinite(y)) throw Error('Curve X and Y must be finite numbers.');
            // The two endpoint anchors are fixed by the normalized-progress contract.
            if (i === 0) { x = 0; y = 0; }
            else if (i === points.length - 1) { x = 1; y = 1; }
            if (x < 0 || x > 1) throw Error('Curve X must be within 0 to 1.');
            if (y < MIN_Y || y > MAX_Y) throw Error('Curve Y must be within ' + MIN_Y + ' to ' + MAX_Y + '.');
            if (i && x - out[i - 1][0] < MIN_X_GAP) throw Error('Curve X must increase by at least ' + MIN_X_GAP + '; points were not removed.');
            out.push([x, y]);
        }
        return out;
    }
    // Fritsch-Carlson limiting is applied per segment, including negative slopes.
    // Zero tangents at each sign change preserve local extrema. This retains the
    // legacy Dove interpolation for old monotone curves without altering their data.
    function slopes(points) {
        var n = points.length, d = [], m = [], k, a, b, s, t;
        for (k = 0; k < n - 1; k++) d.push((points[k + 1][1] - points[k][1]) / (points[k + 1][0] - points[k][0]));
        m[0] = d[0]; m[n - 1] = d[n - 2];
        for (k = 1; k < n - 1; k++) m[k] = d[k - 1] * d[k] <= 0 ? 0 : (d[k - 1] + d[k]) / 2;
        for (k = 0; k < n - 1; k++) {
            if (d[k] === 0) { m[k] = 0; m[k + 1] = 0; continue; }
            a = m[k] / d[k]; b = m[k + 1] / d[k]; s = a * a + b * b;
            if (s > 9) { t = 3 / Math.sqrt(s); m[k] = t * a * d[k]; m[k + 1] = t * b * d[k]; }
        }
        return m;
    }
    function tangents(points) { return slopes(clean(points)); }
    function evaluate(points, u) {
        points = clean(points); u = Number(u);
        if (!isFinite(u)) throw Error('Curve time must be finite.');
        u = Math.max(0, Math.min(1, u));
        var m = slopes(points), k = 0, h, t, t2, t3;
        while (k < points.length - 2 && u > points[k + 1][0]) k++;
        h = points[k + 1][0] - points[k][0]; t = (u - points[k][0]) / h; t2 = t * t; t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * points[k][1] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * points[k + 1][1] + (t3 - t2) * h * m[k + 1];
    }
    function code(points, functionName) {
        points = clean(points);
        var name = typeof functionName === 'undefined' ? 'C' : functionName;
        var reserved = '|break|case|catch|continue|debugger|default|delete|do|else|false|finally|for|function|if|in|instanceof|new|null|return|switch|this|throw|true|try|typeof|var|void|while|with|class|const|enum|export|extends|import|super|implements|interface|let|package|private|protected|public|static|yield|abstract|boolean|byte|char|double|final|float|goto|int|long|native|short|synchronized|throws|transient|volatile|';
        if (typeof name !== 'string' || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) || reserved.indexOf('|' + name + '|') >= 0) throw Error('Invalid curve function name.');
        var m = slopes(points), X = [], Y = [], M = [], i;
        // Full numeric precision keeps browser and expression results identical.
        for (i = 0; i < points.length; i++) { X.push(String(points[i][0])); Y.push(String(points[i][1])); M.push(String(m[i])); }
        return 'function ' + name + '(u){var X=[' + X.join(',') + '],Y=[' + Y.join(',') + '],M=[' + M.join(',') + '];' +
            'u=Number(u);if(!isFinite(u))throw Error("Curve time must be finite.");u=Math.max(0,Math.min(1,u));var k=0;while(k<X.length-2&&u>X[k+1])k++;' +
            'var h=X[k+1]-X[k],t=(u-X[k])/h,t2=t*t,t3=t2*t;return (2*t3-3*t2+1)*Y[k]+(t3-2*t2+t)*h*M[k]+(-2*t3+3*t2)*Y[k+1]+(t3-t2)*h*M[k+1];}\n';
    }
    return {clean:clean, evaluate:evaluate, tangents:tangents, code:code, minY:MIN_Y, maxY:MAX_Y, MAX_POINTS:MAX_POINTS, MIN_X_GAP:MIN_X_GAP};
});
