/* Dove 2.8.2: the picture of the window is a PNG sequence (jsx/capture.jsx renders it once, with the layers above the
   transition switched off for \u4ec5 B \u53ca\u4e0b\u65b9), no longer a duplicate of the whole composition (2.8.1 and earlier rendered
   every heavy layer twice and froze complex edits). The transition itself is built exactly as before on that picture.
   Dove 2.7.4 \u2014 content-adaptive bridge between two complete composition pictures. ES3.
   A transition map is computed live from the shots themselves (similarity of A and B,
   B's brightness, a shared colour, B's contours, horizontal slices), shaped soft and organic,
   and drives a Gradient Wipe from A to B, so B emerges region by region. Alternatively B
   first sits in a small window on A's subject and the window opens while A pushes through it.
   Light (a glowing front along the map, flash, light leak), lens texture (edge colour split,
   soft bloom) and object matching sit on top. Textures move one way: A drifts out, B drifts in
   from behind. Original layers are never modified: the window's frames, rendered once from the composition, supply
   both sides.
   Since 2.7.2 the cut is the selected shot B's in-point alone; the preceding shot A is named for
   display and window bounds only and may be absent (aId null): the picture before the cut is
   simply the composition's own frame there. */
(function (g) {
    var VERSION = '3.4.0', MARK = 'DOVE_BRIDGE_V1|', CONTROL = 'Dove Control', STRUCT = 4, LEGACY = 3, LIVE = 5, BEFORE = '\u5207\u70b9\u524d\u753b\u9762';
    // AE runs every panel in one ExtendScript engine: keep our own modules even if another
    // (older) Dove panel later reloads its globals under the same names.
    var CUTS = g.DoveCuts, JSONX = g.DoveJSON, CURVE = g.DoveCurve, CAP = g.DoveCapture;
    if (!CUTS || CUTS.version !== VERSION || !JSONX || !CURVE || !CAP || CAP.version !== VERSION) throw Error('\u5fb7\u8299\u5f15\u64ce\u5c1a\u672a\u521d\u59cb\u5316\u3002');

    // key, label, min, max, default, decimals, group, kind
    var D = [
        ['durationFrames','\u65f6\u957f',4,120,18,0,'time'],
        ['peak','\u5207\u70b9\u4f4d\u7f6e',20,80,50,0,'time'],
        ['reveal','\u663e\u9732\u65b9\u5f0f',0,1,0,0,'reveal','toggle'],
        ['mapSimilar','\u76f8\u4f3c\u5148\u878d',0,100,55,0,'map'],
        ['mapLuma','\u7070\u5ea6\u56fe\u5f15\u5bfc',0,100,30,0,'map'],
        ['lumaBright','\u4eae\u90e8\u5148\u884c',0,1,1,0,'map','toggle'],
        ['mapColor','\u989c\u8272\u5148\u884c',0,100,0,0,'map'],
        ['colorRange','\u989c\u8272\u8303\u56f4',1,100,24,0,'map'],
        ['mapEdges','\u8f6e\u5ed3\u5148\u884c',0,100,0,0,'map'],
        // 2.8.3 (the live engine): B's depth from the bundled Depth Anything model, made by the panel when this is above 0
        ['mapDepth','\u6df1\u5ea6\u56fe\u5f15\u5bfc',0,100,0,0,'map'],
        ['depthNear','\u8fd1\u5904\u5148\u884c',0,1,1,0,'map','toggle'],
        // 3.3 (S4c, \u4e1d\u6ed1\u6a21\u5f0f): the analysis pictures' subject mask as a part of the map (and which side of it crosses first),
        // and the light kept off the subject; a transition without the pictures ignores them (jsx/live.jsx)
        ['mapSubject','\u4e3b\u4f53\u5148\u884c',0,100,0,0,'map'],
        ['subjectFirst','\u4e3b\u4f53\u5148\u8fc7',0,1,1,0,'map','toggle'],
        ['protectSubject','\u4fdd\u62a4\u4e3b\u4f53',0,1,1,0,'light','toggle'],
        ['useMotion','\u8fd0\u52a8\u5f15\u5bfc',0,1,1,0,'texture','toggle'],   // (R2b, S4c review 2.5) the motion field's displacement on its own switch: the flow with and without it
        ['mapSlices','\u5207\u7247\u5148\u884c',0,100,0,0,'map'],
        ['sliceCount','\u5207\u7247\u6570\u91cf',3,40,12,0,'map'],
        ['silhouette','\u526a\u5f71\u5148\u884c',0,100,0,0,'map'],
        ['organic','\u81ea\u7136\u8815\u52a8',0,100,35,0,'map'],
        ['softness','\u67d4\u548c\u5ea6',0,100,45,0,'map'],
        ['smooth','\u5e73\u6ed1',0,100,45,0,'map'],
        ['levelsLow','\u8854\u63a5\u8d77\u70b9',0,100,0,1,'map','auto'],
        ['levelsHigh','\u8854\u63a5\u7ec8\u70b9',0,100,100,1,'map','auto'],
        ['winShape','\u7a97\u53e3\u5f62\u72b6',0,2,0,0,'window','choice'],
        ['winX','\u7a97\u53e3\u4f4d\u7f6e X',0,100,50,1,'window','auto'],
        ['winY','\u7a97\u53e3\u4f4d\u7f6e Y',0,100,50,1,'window','auto'],
        ['winSize','\u7a97\u53e3\u5927\u5c0f',5,60,22,0,'window'],
        ['winHold','\u505c\u7559',0,70,35,0,'window'],
        ['winZoom','\u7a7f\u8d8a',0,100,45,0,'window'],
        ['edgeGlow','\u8fb9\u7f18\u53d1\u5149',0,100,0,0,'light'],
        ['edgeWidth','\u53d1\u5149\u5bbd\u5ea6',2,40,12,0,'light'],
        ['flash','\u95ea\u767d',0,100,0,0,'light'],
        ['highlightSafe','\u4fdd\u7559\u9ad8\u5149',0,1,0,0,'light','toggle'],
        ['reflection','\u53cd\u5149\u5148\u884c',0,1,0,0,'light','toggle'],
        ['keepMotion','\u4fdd\u7559\u539f\u8fd0\u52a8',0,1,0,0,'light','toggle'],
        ['inLight','\u8fce\u5149',0,100,65,0,'light'],
        ['outLight','\u4f59\u5149',0,100,0,0,'light'],
        ['leak','\u6f0f\u5149',0,100,0,0,'light'],
        ['flow','\u6db2\u6001\u6d41\u52a8',0,100,25,0,'texture'],
        ['flowAngle','\u6d41\u52a8\u65b9\u5411',-180,180,0,0,'texture'],
        ['flowSize','\u6d41\u52a8\u5c3a\u5ea6',10,100,55,0,'texture'],
        ['wriggle','\u753b\u9762\u626d\u52a8',0,100,18,0,'texture'],
        ['rgb','\u8272\u5f69\u5206\u79bb',0,100,18,0,'texture'],
        ['sliceShift','\u5207\u7247\u9519\u4f4d',0,100,0,0,'texture'],
        ['blur','\u67d4\u7126',0,100,12,0,'texture'],
        ['lensCA','\u8fb9\u7f18\u8272\u6563',0,100,0,0,'texture'],
        ['bloom','\u67d4\u5149',0,100,0,0,'texture'],
        ['glow','\u5149\u611f',0,100,0,0,'texture'],
        ['match','\u7269\u4f53\u5339\u914d',0,100,0,0,'match'],
        ['matchAX','A \u5339\u914d\u70b9 X',0,100,50,1,'match','auto'],
        ['matchAY','A \u5339\u914d\u70b9 Y',0,100,50,1,'match','auto'],
        ['matchBX','B \u5339\u914d\u70b9 X',0,100,50,1,'match','auto'],
        ['matchBY','B \u5339\u914d\u70b9 Y',0,100,50,1,'match','auto'],
        ['matchScale','\u5927\u5c0f\u6bd4\u4f8b',40,250,100,0,'match'],
        // 2.8.0 three-axis shake (shake-math.js): X/Y/Z is the jump the picture makes at the peak (direction and amplitude),
        // Rx/Ry/Rz the angles it turns through about its own centre; shakeAmp scales both, shakePos/shakeRot switch each channel
        ['shakeOn','\u6296\u52a8',0,1,1,0,'shake','toggle'],
        ['shakePos','\u4f4d\u79fb\u901a\u9053',0,1,1,0,'shake','toggle'],
        ['shakeRot','\u65cb\u8f6c\u901a\u9053',0,1,1,0,'shake','toggle'],
        ['shakeAmp','\u5f3a\u5ea6',0,200,100,0,'shake'],
        ['shakeX','\u6296\u52a8 X',-50,50,0,1,'shake'],
        ['shakeY','\u6296\u52a8 Y',-50,50,10,1,'shake'],
        ['shakeZ','\u6296\u52a8\u6df1\u5ea6',-50,50,3,1,'shake'],
        ['shakeRx','\u4ff0\u4ef0',-30,30,0,1,'shake'],
        ['shakeRy','\u504f\u822a',-30,30,0,1,'shake'],
        ['shakeRz','\u6eda\u8f6c',-30,30,0,1,'shake'],
        ['shakeFreq','\u5feb\u6162',2,30,10,0,'shake'],
        ['shakeSeed','\u968f\u673a',0,1000000,1,0,'shake'],
        // 3.3 (S3): \u4e3b\u5f3a\u5ea6, the value of M's peak key on a live transition's control (jsx/live.jsx): the intensities' amplitude
        ['master','\u4e3b\u5f3a\u5ea6',0,200,100,3,'envelope']
    ];
    var COLORS = {bridgeColor:[0.85, 0.62, 0.4, 1], lightColor:[1, 0.95, 0.88, 1], leakColor:[1, 0.52, 0.22, 1]};
    var DEFAULT_CURVE = [[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]];
    // 2.8.0 shake: the envelope is a string of 2..32 values (0..100) spread over the window, peak on the cut, or timed points
    var SHAKE_ENV = '0,0,2,15,3,0,0', SHAKE_CAM = '\u5fb7\u8299 \u00b7 \u6296\u52a8\u6444\u50cf\u673a', SHAKE_TILE = 'Dove \u6296\u52a8\u8865\u8fb9';

    function json() { return JSONX; }
    function clone(o) { return json().parse(json().stringify(o)); }
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
    function round(v, d) { var s = Math.pow(10, d); return Math.round(v * s) / s; }
    function num(v) { return String(Math.round(v * 1000000000) / 1000000000); }
    function same(a, b) { return Math.abs(a - b) < 0.00001; }
    function isColor(k) { return own(COLORS, k); }

    // ---------- parameters ----------
    function defaults(over) {
        var p = {}, i, k;
        for (i = 0; i < D.length; i++) p[D[i][0]] = D[i][4];
        for (k in COLORS) if (own(COLORS, k)) p[k] = COLORS[k].slice(0);
        p.curve = [];
        for (i = 0; i < DEFAULT_CURVE.length; i++) p.curve[i] = DEFAULT_CURVE[i].slice(0);
        p.shakeEnv = SHAKE_ENV;
        if (over) for (k in over) if (own(over, k)) p[k] = (k === 'curve' || isColor(k)) ? clone(over[k]) : over[k];
        return p;
    }
    function cleanCurve(c) {
        return CURVE.clean(c);
    }
    function cleanColor(c, label) {
        if (!(c instanceof Array) || c.length < 3) throw Error('\u989c\u8272\u683c\u5f0f\u4e0d\u6b63\u786e\uff1a' + label);
        var out = [], j, v;
        for (j = 0; j < 4; j++) { v = j === 3 ? 1 : Number(c[j]); if (!isFinite(v)) throw Error('\u989c\u8272\u5fc5\u987b\u4e3a\u6709\u6548\u6570\u503c\u3002'); out[j] = clamp(v, 0, 1); }
        return out;
    }
    function clean(p) {
        if (!p || typeof p !== 'object' || p instanceof Array) throw Error('\u7f3a\u5c11\u5b8c\u6574\u53c2\u6570\u3002');
        var q = defaults(), i, k, v;
        for (i = 0; i < D.length; i++) {
            k = D[i][0]; v = own(p, k) ? Number(p[k]) : q[k];
            if (typeof v !== 'number' || !isFinite(v)) throw Error('\u65e0\u6548\u53c2\u6570\uff1a' + D[i][1]);
            // The editable M peak lives in AE. Human input precision is not
            // a storage format for a floating point key read from the project.
            q[k] = k === 'master' ? clamp(v, D[i][2], D[i][3]) : round(clamp(v, D[i][2], D[i][3]), D[i][5]);
        }
        if (q.levelsHigh < q.levelsLow + 2) q.levelsHigh = Math.min(100, q.levelsLow + 2);
        for (k in COLORS) if (own(COLORS, k)) q[k] = cleanColor(own(p, k) ? p[k] : q[k], k);
        q.curve = cleanCurve(own(p, 'curve') ? p.curve : q.curve);
        // a transition made before 2.7.5 has no shake keys: it stays still until the user turns the shake on
        if (!own(p, 'shakeOn')) q.shakeOn = 0;
        q.shakeEnv = shake().envString(shake().parseEnv((own(p, 'shakeEnv') && p.shakeEnv !== null && p.shakeEnv !== '') ? p.shakeEnv : q.shakeEnv));
        if (shake().extendMotion) shake().extendMotion(p, q);
        if (g.DoveFinish51) g.DoveFinish51.clean(p,q);
        return q;
    }

    // ---------- shared signed progress curve ----------
    function tangents(pts) { return CURVE.tangents(pts); }
    function evalCurve(pts, u) { return CURVE.evaluate(pts, u); }
    function curveCode(pts) { return CURVE.code(pts); }

    // ---------- metadata ----------
    function parseMark(l) {
        if (!l || typeof l.comment !== 'string' || l.comment.indexOf(MARK) !== 0) return null;
        try { return json().parse(l.comment.substring(MARK.length)); } catch (e) { return null; }
    }
    function metadata(l) { var m = parseMark(l); return m && m.version === 1 && m.kind === 'bridge' && m.params ? m : null; }
    // The host may inspect a transition many times in a single synchronous
    // call. Cache at most one *read-only* view and only for that call. Compare
    // the exact comment on every access. Writers keep using metadata(), so a
    // partial change never leaks through the snapshot before save/rollback.
    var viewScope = null;
    function withViews(work) {
        var last = viewScope;
        viewScope = {};
        try { return work(); } finally { viewScope = last; }
    }
    function view(l) {
        if (!viewScope) return metadata(l);
        var text = l && l.comment, m;
        if (typeof text !== 'string' || text.indexOf(MARK) !== 0) return null;
        if (text === viewScope.text) return viewScope.value;
        try { m = json().parse(text.substring(MARK.length)); } catch (invalid) { return null; }
        if (!m || m.version !== 1 || m.kind !== 'bridge' || !m.params) return null;
        if (text.length <= 65536) { viewScope.text = text; viewScope.value = m; }
        return m;
    }
    function isBridge(l) { try { return !!view(l); } catch (e) { return false; } }
    // 2.8.5 (F04, Codex's review): an UndoGroup is not a rollback. While a journal is open (a change being made), the
    // shared write helpers below remember the value each write replaces; rollback() puts them back newest first. A mark
    // lets an optional step (auto levels) be undone alone.
    var journal = null;
    function note(undo) { if (journal) journal.push(undo); }
    var J = {
        begin:function () { journal = []; },
        end:function () { journal = null; },
        open:function () { return !!journal; },
        mark:function () { return journal ? journal.length : 0; },
        note:note,
        // {steps, failed}: how many writes were undone, and how many of those could not be
        rollback:function (to) {
            var list = journal || [], from = to || 0, failed = 0, i, n = list.length - from;
            for (i = list.length - 1; i >= from; i--) { try { list[i](); } catch (e) { failed++; } }
            if (journal) journal.length = from;
            if (!to) journal = null;
            return {steps:n, failed:failed};
        }
    };
    function save(l, m) { var text = MARK + json().stringify(m), was; if (l.comment !== text) { was = l.comment; l.comment = text; note(function () { l.comment = was; }); } }
    function params(l) { var m = view(l); if (!m) throw Error('\u8bf7\u9009\u62e9\u4e00\u4e2a\u5fb7\u8299\u8f6c\u573a\u3002'); return clean(m.params); }
    function findLayer(c, id) { for (var i = 1; i <= c.numLayers; i++) if (c.layer(i).id === id) return c.layer(i); return null; }
    function item(id) { try { return app.project.itemByID(id); } catch (e) { return null; } }
    // 2.8.1: a rebuild hands the user's selection on from the layer it removes to the one it made (host.jsx restores it)
    function replaced(from, to) { var r = g.DoveReplaced; if (r) r['$' + from] = to; }

    // ---------- timing ----------
    // A and B bound the window when known. A is informational since 2.7.2: a missing A, or one that
    // starts within the frame before the cut, only narrows the window and never fails the cut.
    function windowAt(c, p, cut, A, B) {
        var fd = c.frameDuration, total = Math.floor(c.duration / fd + 0.0001), first = 0, last = total, cutF = Math.round(cut / fd);
        if (A) first = Math.max(0, Math.min(cutF - 1, Math.ceil(A.inPoint / fd - 0.0001)));
        if (B) last = Math.min(total, Math.max(cutF + 1, Math.floor(B.outPoint / fd + 0.0001)));
        var n = Math.min(p.durationFrames, last - first);
        if (n < 4) { var tooShort = Error('\u5408\u6210\u81f3\u5c11\u9700\u8981 4 \u5e27\u3002'); tooShort.code = 'TOO_SHORT'; throw tooShort; }
        var pre = clamp(Math.round((n - 1) * p.peak / 100), 1, n - 2);
        if (cutF <= first || cutF >= last) { var noFrames = Error('\u6240\u9009\u5207\u70b9\u524d\u540e\u6ca1\u6709\u53ef\u7528\u753b\u9762\u3002'); noFrames.code = 'NO_FRAMES'; throw noFrames; }
        var start = clamp(cutF - pre, first, last - n);
        return {t0:start * fd, t1:(start + n - 1) * fd, cut:cutF * fd, frames:n};
    }
    // 3.3 (deep): the window around an anchor (the frozen time indicator: the peak), p.peak deciding how much of it lies
    // before the anchor. A cut, when there is one, must fall strictly inside it (null when it does not: the caller decides);
    // the bounds are the shots' as in windowAt, or shot B alone for an in-shot freeze, which never reaches into the shot before.
    function anchorWindow(c, p, anchor, cut, A, B) {
        var fd = c.frameDuration, total = Math.floor(c.duration / fd + 0.0001), first = 0, last = total, anchorF = Math.round(anchor / fd), cutF = Math.round(cut / fd), hasCut = cutF !== anchorF;
        if (A) first = Math.max(0, Math.min(cutF - 1, Math.ceil(A.inPoint / fd - 0.0001)));
        if (B) {
            last = Math.min(total, Math.max(cutF + 1, Math.floor(B.outPoint / fd + 0.0001)));
            if (!A && !hasCut) first = Math.max(first, Math.min(anchorF - 1, Math.ceil(B.inPoint / fd - 0.0001)));
        }
        var n = Math.min(p.durationFrames, last - first);
        if (n < 4) { var tooShort = Error('\u5408\u6210\u81f3\u5c11\u9700\u8981 4 \u5e27\u3002'); tooShort.code = 'TOO_SHORT'; throw tooShort; }
        var pre = clamp(Math.round((n - 1) * p.peak / 100), 1, n - 2);
        if (anchorF <= first || anchorF >= last) { var noFrames = Error('\u65f6\u95f4\u6307\u793a\u5668\u524d\u540e\u6ca1\u6709\u53ef\u7528\u753b\u9762\u3002'); noFrames.code = 'NO_FRAMES'; throw noFrames; }
        var start = clamp(anchorF - pre, first, last - n), end = start + n - 1;
        if (hasCut && !(start < cutF && cutF < end)) return null;
        return {t0:start * fd, t1:end * fd, cut:cutF * fd, frames:n, peak:hasCut ? anchorF * fd : null, anchor:anchorF * fd};
    }
    // Progress from time, for comps that cannot read the control layer.
    // With \u4e1d\u6ed1\u5361\u70b9 (w.peak) the curve's half-way point is moved onto the beat (js/peak-time.js: a smooth monotone warp of
    // time, so the hit lands on the music and the motion has no jolt); a curve without a half-way crossing plays plainly.
    function timeP(w, p) {
        if (typeof w.peak === 'number' && g.DovePeakTime && w.peak > w.t0 && w.peak < w.t1) { try { return g.DovePeakTime.code(p.curve, {t0:w.t0, t1:w.t1, peak:w.peak}); } catch (ignorePeak) {} }
        return curveCode(p.curve) + 'var a=' + num(w.t0) + ',b=' + num(w.t1) + ';var P=C((time-a)/(b-a));\n';
    }
    function synced(m) { return !!(m && m.timing && m.timing.synced && typeof m.peak === 'number'); }
    var P = 'thisComp.layer("' + CONTROL + '").effect("P")(1)';
    var E = 'thisComp.layer("' + CONTROL + '").effect("E")(1)';
    // Bound matte dimensions/roundness/opacity, while its center may travel backwards.
    var EC = 'Math.max(0,Math.min(1,' + E + '))';
    var G = 'thisComp.layer("' + CONTROL + '").effect("G")(1)';     // window appearing at the start, 0..1

    // ---------- shot copies ----------
    function copyShot(layer, dest, w, holds) {
        var fd = layer.containingComp.frameDuration, end = w.t1 + fd;
        layer.copyToComp(dest);
        var q = dest.layer(1);
        q.enabled = true; q.audioEnabled = false; q.comment = '';
        try { if (q.solo) q.solo = false; } catch (ignoreSolo) {}
        try { q.inPoint = Math.min(q.inPoint, w.t0); } catch (e1) {}
        try { q.outPoint = Math.max(q.outPoint, end); } catch (e2) {}
        if ((q.inPoint > w.t0 + 0.00001 || q.outPoint < end - 0.00001) && q.canSetTimeRemapEnabled) {
            if (!q.timeRemapEnabled) q.timeRemapEnabled = true;          // freezes the first/last frame beyond the source
            try { q.inPoint = Math.min(q.inPoint, w.t0); } catch (e3) {}
            try { q.outPoint = Math.max(q.outPoint, end); } catch (e4) {}
            if (holds) { for (var hi = 0; hi < holds.length && holds[hi] !== layer.name; hi++); if (hi === holds.length) holds.push(layer.name); }
        }
        return q;
    }
    // Time remapping is part of the shot's identity: the copies must follow a new speed ramp.
    function remapSignature(l) {
        if (!l.timeRemapEnabled) return 0;
        var tr = l.property('ADBE Time Remapping'), h = tr.numKeys, i;
        for (i = 1; i <= tr.numKeys; i++) h = (h * 31 + Math.round(tr.keyTime(i) * 1000) * 7 + Math.round(tr.keyValue(i) * 1000)) % 1000000007;
        return h + 1;
    }
    function snapshot(l) { return {id:l.id, sourceId:l.source ? l.source.id : null, startTime:l.startTime, inPoint:l.inPoint, outPoint:l.outPoint, stretch:l.stretch, enabled:!!l.enabled, remap:remapSignature(l)}; }
    function snapshotMatches(l, s) { return !!(l && l.source && l.id === s.id && l.source.id === s.sourceId && same(l.startTime, s.startTime) && same(l.inPoint, s.inPoint) && same(l.outPoint, s.outPoint) && same(l.stretch, s.stretch) && l.enabled === s.enabled && remapSignature(l) === (s.remap || 0)); }

    // ---------- effects helpers ----------
    function fx(layer, match, name) { var f = layer.property('ADBE Effect Parade').addProperty(match); f.name = name; return f; }
    // \u8272\u5f69\u5206\u79bb is VR Chromatic Aberrations, which renders on the GPU only: on the software renderer, or on a machine whose
    // GPU After Effects cannot use, it paints the whole frame red. Off the GPU (and in \u517c\u5bb9\u6a21\u5f0f) the split is made in the
    // LENS comp instead, from its red and blue copies of the picture (2.7.3; the Channel Blur stand-in of 2.6\u20132.7.2 only
    // blurred two channels and was practically invisible).
    var gpu = {avoid:false};
    function gpuOff() { if (gpu.avoid) return true; try { return app.project.gpuAccelType === GpuAccelType.SOFTWARE; } catch (e) { return true; } }
    function engineName() { return gpuOff() ? 'cpu' : 'gpu'; }
    // Mirrored margin on a LENS colour copy, so sliding or shrinking it never uncovers the frame edge.
    function ensureLensTile(L) {
        var t = named(L, 'Dove \u955c\u50cf');
        if (t) return t;
        if (!L.property('ADBE Effect Parade').canAddProperty('ADBE Tile')) return null;
        t = fx(L, 'ADBE Tile', 'Dove \u955c\u50cf'); t.property('ADBE Tile-0004').setValue(112); t.property('ADBE Tile-0005').setValue(112); t.property('ADBE Tile-0006').setValue(1);
        try { t.moveTo(1); } catch (ignore) {}
        return t;
    }
    function named(layer, name) { var parade = layer.property('ADBE Effect Parade'); for (var i = 1; i <= parade.numProperties; i++) if (parade.property(i).name === name) return parade.property(i); return null; }
    // A scalar outside the property's own range is refused by AE (2.7.4FIX: Turbulent Displace Size tops out at 1000 px; a 2160-wide
    // picture with \u96fe\u5316\u6e10\u663e asked for 2160 \u00d7 0.57 = 1231 and no transition was made). Sizes scale with the picture, so
    // the nearest legal value is used instead; above the cap the effect simply stops growing with the width.
    function clampToRange(prop, v) { if (typeof v !== 'number') return v; try { if (prop.hasMin && v < prop.minValue) v = prop.minValue; if (prop.hasMax && v > prop.maxValue) v = prop.maxValue; } catch (e) {} return v; }
    function setV(prop, v) {
        v = clampToRange(prop, v);
        var code = prop.expression, cur;
        // (with the expression off, value is the property's own value: what goes back under it)
        if (code) { prop.expression = ''; note(function () { prop.expression = code; }); }
        cur = prop.value;
        if (cur instanceof Array ? !arrayEq(cur, v) : !same(cur, v)) { prop.setValue(v); note(function () { prop.setValue(cur); }); }
    }
    function arrayEq(a, b) { if (!(b instanceof Array) || a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false; return true; }
    function setE(prop, code) { var was; if (prop.expression !== code) { was = prop.expression; prop.expression = code; note(function () { prop.expression = was; }); } if (prop.expressionError) throw Error('\u5fb7\u8299\u8868\u8fbe\u5f0f\u9519\u8bef\uff1a' + prop.expressionError); }
    function on(thing, flag) { var was; if (thing && thing.enabled !== flag) { was = thing.enabled; thing.enabled = flag; note(function () { thing.enabled = was; }); } }
    function tr(layer, match) { return layer.property('ADBE Transform Group').property(match); }
    function opacity(layer) { return tr(layer, 'ADBE Opacity'); }
    function layerNamed(comp, name) { for (var i = 1; i <= comp.numLayers; i++) if (comp.layer(i).name === name) return comp.layer(i); return null; }
    function indexOf(comp, layer) { for (var i = 1; i <= comp.numLayers; i++) if (comp.layer(i).id === layer.id) return i; return 0; }
    function nest(dest, source, name) { var l = dest.layers.add(source); l.startTime = 0; l.inPoint = 0; l.outPoint = dest.duration; if (name) l.name = name; return l; }
    // Solids (and nulls) keep their footage in Dove's own folder, so removing a transition leaves nothing behind.
    function markAsset(src, folder) { src.comment = 'DOVE_ASSET_V1|' + json().stringify({version:1, id:src.id, folder:folder.id}); }
    function assetOwned(src, folder) {
        try { var prefix = 'DOVE_ASSET_V1|', text = src.comment, m;
            if (typeof text !== 'string' || text.indexOf(prefix) !== 0) return false;
            m = json().parse(text.substring(prefix.length));
            return m.version === 1 && m.id === src.id && m.folder === folder.id;
        } catch (ignore) { return false; }
    }
    function adopt(layer, folder) { if (folder) { layer.source.parentFolder = folder; markAsset(layer.source, folder); } return layer; }
    function solid(comp, color, name, folder) { return adopt(comp.layers.addSolid(color, name, comp.width, comp.height, comp.pixelAspect, comp.duration), folder); }
    // AE 23+ takes any layer as matte (and may hide it); older versions use the layer directly above.
    function setMatte(layer, matte, type) {
        var was = null, on0;
        try { was = {has:!!layer.hasTrackMatte, matte:layer.trackMatteLayer || null, type:layer.trackMatteType}; } catch (e) { was = null; }
        if (typeof layer.setTrackMatte === 'function') {
            if (was && was.has && was.matte && was.matte.id === matte.id && was.type === type && matte.enabled === false) return;   // as it is
            on0 = matte.enabled;
            layer.setTrackMatte(matte, type); matte.enabled = false;
            note(function () { if (was && was.has && was.matte) layer.setTrackMatte(was.matte, was.type); else if (typeof layer.removeTrackMatte === 'function') layer.removeTrackMatte(); else layer.trackMatteType = TrackMatteType.NO_TRACK_MATTE; matte.enabled = on0; });
        } else {
            matte.moveBefore(layer); layer.trackMatteType = type;
            note(function () { if (was) layer.trackMatteType = was.type; });
        }
    }
    function shapeGroup(layer, name, kind, paint) {
        var grp = layer.property('ADBE Root Vectors Group').addProperty('ADBE Vector Group'); grp.name = name;
        var body = grp.property('ADBE Vectors Group');
        body.addProperty(kind === 'ellipse' ? 'ADBE Vector Shape - Ellipse' : 'ADBE Vector Shape - Rect');
        body.addProperty(paint === 'stroke' ? 'ADBE Vector Graphic - Stroke' : 'ADBE Vector Graphic - Fill');
        return grp;
    }
    function groupNamed(layer, name) { var root = layer.property('ADBE Root Vectors Group'); for (var i = 1; i <= root.numProperties; i++) if (root.property(i).name === name) return root.property(i); return null; }
    function vec(grp, match) { return grp.property('ADBE Vectors Group').property(match); }

    // Components of the map; 0 means "this region crosses over first".
    var PARTS = [
        {key:'similar', weight:'mapSimilar'},
        {key:'luma', weight:'mapLuma'},
        {key:'color', weight:'mapColor'},
        {key:'edges', weight:'mapEdges'},
        {key:'slices', weight:'mapSlices'}
    ];
    function weights(p) {
        var w = {}, sum = 0, i, k;
        for (i = 0; i < PARTS.length; i++) { w[PARTS[i].key] = p[PARTS[i].weight]; sum += p[PARTS[i].weight]; }
        if (sum <= 0) { w.luma = 100; sum = 100; }
        for (k in w) if (own(w, k)) w[k] = w[k] / sum * 100;
        return w;
    }
    function grayscale(layer) { fx(layer, 'ADBE Tint', 'Dove \u7070\u5ea6').property('ADBE Tint-0003').setValue(100); return layer; }
    function comps(m) {
        var a = m.assets, out = {map:item(a.map), mix:item(a.mix), band:item(a.band), lens:item(a.lens), shotA:item(a.shotA), shotB:item(a.shotB), output:item(a.output), folder:item(a.folder)};
        out.slices = a.slices ? item(a.slices.comp) : null; out.shift = a.slices ? item(a.slices.shift) : null;
        return out;
    }
    function newComp(folder, like, name) {
        var q = app.project.items.addComp(name, like.width, like.height, like.pixelAspect, like.duration, like.frameRate);
        // Work in the source composition's render settings. The picture is the window's PNG frames: 8-bit at 8 bpc, 16-bit
        // at 16 and 32 bpc (at 32 bpc written a tenth as bright and restored on import, over-white up to 10: capture.gain).
        var keys = ['bgColor', 'resolutionFactor', 'motionBlur', 'shutterAngle', 'shutterPhase', 'motionBlurSamplesPerFrame', 'motionBlurAdaptiveSampleLimit', 'preserveNestedFrameRate', 'preserveNestedResolution'], i;
        for (i = 0; i < keys.length; i++) try { q[keys[i]] = like[keys[i]]; } catch (ignoreSetting) {}
        q.parentFolder = folder; return q;
    }
    // What a 2.8.2 transition's frames depend on, cheaply (no property values): the composition's size and shutter (the
    // frames have the motion blur a render gives the layers, whatever the composition's own switch), and
    // the layers below the transition that can be seen in its window, with their source, timing, switches, the names and
    // switches of their effects, their masks and how many keyframes their transform and time remapping have.
    // It is kept with the transition and compared by \u68c0\u67e5\u5168\u90e8 only (status never reads layers' properties); a change of
    // a value (a colour tweak) is not seen, which is why \u68c0\u67e5\u5168\u90e8 also offers \u5237\u65b0.
    function fingerprint(c, window, fromIndex, skipIds) {
        var skip = {}, out = [[c.width, c.height, c.pixelAspect, c.shutterAngle, c.shutterPhase].join(':')], fd = c.frameDuration, i, j, l, parade, masks, s, tr, keys;
        for (i = 0; i < (skipIds || []).length; i++) skip['$' + skipIds[i]] = true;
        for (i = Math.max(1, fromIndex); i <= c.numLayers; i++) {
            // a picture-replacement helper changes nothing a frame shows by itself (its output's state is in the print)
            l = c.layer(i); if (skip['$' + l.id] || isClearHelper(l)) continue;
            if (l.outPoint <= window[0] - fd + 0.000001 || l.inPoint >= window[1] + 2 * fd - 0.000001) continue;
            try {
                s = [l.id, l.source ? l.source.id : 0, Math.round(l.inPoint * 1000), Math.round(l.outPoint * 1000), Math.round(l.startTime * 1000), Math.round((l.stretch || 100) * 10), l.enabled ? 1 : 0, l.solo ? 1 : 0, l.adjustmentLayer ? 1 : 0, l.threeDLayer ? 1 : 0, String(l.blendingMode),
                    l.effectsActive === false ? 0 : 1, l.motionBlur ? 1 : 0, l.collapseTransformation ? 1 : 0, l.guideLayer ? 1 : 0, String(l.frameBlendingType)].join(':');
                tr = l.property('ADBE Transform Group'); keys = [];
                if (tr) for (j = 1; j <= tr.numProperties; j++) try { keys.push(tr.property(j).numKeys || 0); } catch (ignoreKey) { keys.push('?'); }
                s += '|k' + keys.join(',');
                parade = l.property('ADBE Effect Parade');
                if (parade) for (j = 1; j <= parade.numProperties; j++) s += '|' + parade.property(j).matchName + (parade.property(j).enabled ? '+' : '-');
                masks = l.property('ADBE Mask Parade'); if (masks) s += '|m' + masks.numProperties;
                if (l.timeRemapEnabled) s += '|r' + l.property('ADBE Time Remapping').numKeys;
            } catch (ignore) {}
            out.push(s);
        }
        return out.join(';');
    }
    // 2.8.2: one of the two shot pictures from the window's sequence. The footage starts at the window's first frame, so
    // comp time t is footage time t - t0. A goes on before the cut and holds the frame before it; B holds the cut frame
    // before the cut and goes on after it (the same remap compositeInput gave the copy of the composition).
    function sequenceInput(pic, dest, w, side) {
        var l = dest.layers.add(pic.footage), fd = dest.frameDuration, edge = side === 'A' ? w.cut - fd : w.cut, dur = (pic.last - pic.first + 1) * fd;
        l.name = side === 'A' ? 'A' : 'B'; l.startTime = 0; l.audioEnabled = false;
        CAP.gain(l, pic.gain);   // frames written at 32 bpc come back a tenth as bright
        try { l.property('ADBE Transform Group').property('ADBE Position').setValue([dest.width / 2, dest.height / 2]); } catch (ePos) {}
        try { if (pic.footage.width !== dest.width || pic.footage.height !== dest.height) l.property('ADBE Transform Group').property('ADBE Scale').setValue([dest.width / pic.footage.width * 100, dest.height / pic.footage.height * 100]); } catch (eScale) {}
        l.timeRemapEnabled = true;
        try { l.inPoint = 0; l.outPoint = dest.duration; } catch (eSpan) {}
        // a quarter frame into the frame it shows: at 23.976 or 29.97 fps a time a hair before a frame's start shows the one
        // before it
        setE(l.property('ADBE Time Remapping'), 'Math.max(0,Math.min(' + num(dur - fd) + ',' + (side === 'A' ? 'Math.min(time,' : 'Math.max(time,') + num(edge) + ')-' + num(pic.t0) + '))+' + num(fd / 4) + ';');
        return l;
    }
    function isSnapshot(c) {
        try {
            var prefix = 'DOVE_SCENE_V1|', text = c.comment;
            if (typeof text !== 'string' || text.indexOf(prefix) !== 0) return false;
            var m = json().parse(text.substring(prefix.length));
            // A user duplication inherits the comment but receives a different id.
            return m.version === 1 && m.id === c.id;
        } catch (ignore) { return false; }
    }
    function isClearHelper(l) { return typeof l.comment === 'string' && l.comment.indexOf('DOVE_CLEAR_V1|') === 0; }
    function clearExpression() {
        return 'var v=0;try{var L=effect("Dove Output")(1);if(L&&L.active&&L.index<thisLayer.index)v=L.transform.opacity;}catch(e){v=0;}v;';
    }
    function createClear(host, uid, folder) {
        var c = host.containingComp, l = null, src = null;
        try {
            l = solid(c, [1, 1, 1], 'Dove \u00b7 \u753b\u9762\u66ff\u6362\u8f85\u52a9', folder); src = l.source;
            l.comment = 'DOVE_CLEAR_V1|' + uid; l.audioEnabled = false; l.shy = true; l.label = 12;
            l.blendingMode = BlendingMode.SILHOUETE_ALPHA;
            l.moveAfter(host); l.solo = host.solo;
            fx(l, 'ADBE Layer Control', 'Dove Output').property(1).setValue(host.index);
            setE(opacity(l), clearExpression());
            fitClear(l, host);
            return l;
        } catch (e) { if (l) try { l.remove(); } catch (ignoreLayer) {} if (src) try { if (!src.usedIn.length) src.remove(); } catch (ignoreSource) {} throw e; }
    }
    // The helper lives exactly as long as its output and sits directly below it (2.7.3; until 2.7.2 it spanned the
    // whole composition and was gated by its opacity expression alone). Widen before narrowing so AE rejects no point.
    function fitClear(clear, host) {
        var changed = false;
        if (!same(clear.inPoint, host.inPoint) || !same(clear.outPoint, host.outPoint)) {
            try { if (host.inPoint < clear.startTime) clear.startTime = host.inPoint; } catch (e0) {}   // an output dragged before 0
            try { clear.inPoint = Math.min(clear.inPoint, host.inPoint); } catch (e1) {}
            try { clear.outPoint = Math.max(clear.outPoint, host.outPoint); } catch (e2) {}
            try { clear.inPoint = host.inPoint; } catch (e3) {}
            try { clear.outPoint = host.outPoint; } catch (e4) {}
            changed = true;
        }
        // only a helper that ended up above its output is moved (its expression needs the output above it); a layer the
        // user slid in between stays where it is
        if (clear.index <= host.index) { try { clear.moveAfter(host); changed = true; } catch (e5) {} }
        return changed;
    }
    function clearFits(clear, host) { return same(clear.inPoint, host.inPoint) && same(clear.outPoint, host.outPoint) && clear.index > host.index; }
    // This output's helper: the layer its metadata names, as long as that layer's control still points at the output
    // (a pasted copy of the output shares the id but is not the helper's output).
    function clearOf(host, m) {
        var clear = m && m.assets && m.assets.clear ? findLayer(host.containingComp, m.assets.clear) : null, control = clear ? named(clear, 'Dove Output') : null;
        try { return control && control.property(1).value === host.index ? clear : null; } catch (e) { return null; }
    }
    function buildPart(key, m, k) {
        var map = k.map, layer;
        if (key === 'similar') {
            var diff = newComp(k.folder, map, m.assets.stamp + '_SIMILAR'); m.assets.extra.push(diff.id);
            grayscale(nest(diff, k.shotB));
            var a = grayscale(nest(diff, k.shotA)); a.blendingMode = BlendingMode.DIFFERENCE;
            layer = nest(map, diff);
        } else if (key === 'slices') {
            layer = nest(map, ensureSlices(m, k).comp);
        } else {
            layer = nest(map, k.shotB);
            if (key === 'luma') { grayscale(layer); fx(layer, 'ADBE Invert', 'Dove \u4eae\u90e8\u5148\u884c'); }
            else if (key === 'color') {
                var ck = fx(layer, 'ADBE Linear Color Key2', 'Dove \u5148\u884c\u989c\u8272');
                ck.property('ADBE Linear Color Key2-0002').setValue(3);   // matte only
                ck.property('ADBE Linear Color Key2-0007').setValue(2);   // keep colours
                fx(layer, 'ADBE Invert', 'Dove \u53cd\u76f8');
            } else if (key === 'edges') { fx(layer, 'ADBE Find Edges', 'Dove \u8f6e\u5ed3'); grayscale(layer); }
        }
        layer.name = 'Dove \u00b7 ' + key; layer.blendingMode = BlendingMode.ADD;
        return layer;
    }

    // ---------- horizontal slices: random grey strips (map timing) and the same strips lifted to 0.5..1 (one-way shift) ----------
    function stripeValues(seed, n) {
        var s = seed >>> 0, out = [], i;
        for (i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; out.push(s / 4294967296); }
        return out;
    }
    function drawStripes(comp, n, seed) {
        var old = layerNamed(comp, 'Dove \u00b7 \u6761\u7eb9'); if (old) old.remove();
        var layer = comp.layers.addShape(); layer.name = 'Dove \u00b7 \u6761\u7eb9';
        var W = comp.width, H = comp.height, values = stripeValues(seed, n), i, grp;
        tr(layer, 'ADBE Position').setValue([W / 2, H / 2]); tr(layer, 'ADBE Anchor Point').setValue([0, 0]);
        for (i = 0; i < n; i++) {
            grp = shapeGroup(layer, 'strip ' + (i + 1), 'rect', 'fill');
            vec(grp, 'ADBE Vector Shape - Rect').property('ADBE Vector Rect Size').setValue([W * 1.2, H / n + 2]);
            vec(grp, 'ADBE Vector Shape - Rect').property('ADBE Vector Rect Position').setValue([0, (i + 0.5) * H / n - H / 2]);
            vec(grp, 'ADBE Vector Graphic - Fill').property('ADBE Vector Fill Color').setValue([values[i], values[i], values[i], 1]);
        }
    }
    function ensureSlices(m, k) {
        var info = m.assets.slices, n = clamp(Math.round(m.params.sliceCount || 12), 3, 40), made = null;
        var sc = info ? item(info.comp) : null, sh = info ? item(info.shift) : null;
        if (!(sc instanceof CompItem)) {
            sc = newComp(k.folder, k.mix, m.assets.stamp + '_SLICES');
            info = m.assets.slices = {comp:sc.id, shift:null, n:0, seed:(new Date()).getTime() % 100000};
            made = true;
        }
        if (!(sh instanceof CompItem)) {
            sh = newComp(k.folder, k.mix, m.assets.stamp + '_SLICESHIFT');
            var lifted = nest(sh, sc, 'Dove \u00b7 \u6761\u7eb9');
            var lv = fx(lifted, 'ADBE Easy Levels2', 'Dove \u5355\u5411'); lv.property('ADBE Easy Levels2-0006').setValue(0.5);
            info.shift = sh.id; made = true;
        }
        if (info.n !== n) { drawStripes(sc, n, info.seed); info.n = n; }
        k.slices = sc; k.shift = sh;
        if (!layerNamed(k.mix, 'Dove \u00b7 \u5207\u7247')) { var l = nest(k.mix, sh, 'Dove \u00b7 \u5207\u7247'); l.enabled = false; l.moveToEnd(); }
        return {comp:sc, shift:sh, made:made};
    }

    // ---------- build ----------
    // Layer order in MIX (top \u2192 bottom): light leak, flash, glowing front, window ring, window matte,
    // B in the window, A (wiped), B silhouette, B, then hidden sources (map, slices) and the control null.
    // A Dove layer's copies live inside the A precomps of transitions built on top of it (named with \u21b3); they go when it goes.
    function uidOf(l) { var m = /"uid":"([A-Za-z0-9_]+)"/.exec(l.comment || ''); return m ? m[1] : null; }
    function purgeReplicas(uid) {
        if (!uid) return;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i); if (!(it instanceof CompItem)) continue;
            for (var j = it.numLayers; j >= 1; j--) { var l = it.layer(j); if (l.name.indexOf('\u21b3 ') === 0 && uidOf(l) === uid) try { l.remove(); } catch (ignore) {} }
        }
    }
    // cap: {job: the capture job (DoveCapture), skip: ids switched off for its picture}. The transition goes where the
    // capture's rule puts it now (the composition may have changed a little since the frames were asked for).
    function build(c, A, B, w, p, presetName, skipId, cap) {
        if (!cap || !cap.job) throw Error('\u7f3a\u5c11\u8f6c\u573a\u753b\u9762\uff082.8.2 \u5148\u6e32\u67d3\u8fd9\u4e00\u6bb5\u7684\u753b\u9762\u518d\u642d\u5efa\uff09\u3002');
        var stamp = cap.job.id, holds = [], made = [], folder = null, host = null, clearLayer = null, i;
        try {
            folder = app.project.items.addFolder('\u5fb7\u8299 \u00b7 ' + (A ? A.name : BEFORE) + ' \u2192 ' + B.name); made.push(folder);
            var make = function (suffix) { var q = newComp(folder, c, stamp + '_' + suffix); made.push(q); return q; };
            // cap.picture: the sequence the host already imported (to analyse the frames before building)
            var pic = cap.picture || CAP.importSequence(cap.job, folder, stamp + '_PICTURE'); made.push(pic.footage);
            if (cap.picture) { pic.footage.parentFolder = folder; pic.footage.name = stamp + '_PICTURE'; markAsset(pic.footage, folder); }
            if (w.t0 < pic.t0 - 0.0001 || w.t1 > pic.t1 + 0.0001) throw Error('\u8f6c\u573a\u7a97\u53e3\u8d85\u51fa\u4e86\u6e32\u67d3\u597d\u7684\u753b\u9762\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002');
            var shotA = make('A'), shotB = make('B');
            sequenceInput(pic, shotA, w, 'A'); sequenceInput(pic, shotB, w, 'B');
            var map = make('MAP'), band = make('BAND'), mix = make('MIX'), lens = make('LENS');
            var m = {version:1, struct:STRUCT, kind:'bridge', uid:stamp, params:p, preset:null, cut:w.cut, window:[w.t0, w.t1], pictureMode:'sequence', created:VERSION, peak:typeof w.peak === 'number' ? w.peak : null,
                scope:{mode:cap.job.mode, baseId:cap.job.baseId, boundaryId:cap.job.mode === 'layer' ? B.id : null}, sequence:{dir:pic.dir, first:pic.first, last:pic.last, fps:cap.job.fps, gain:pic.gain || 1},
                aId:A ? A.id : null, bId:B.id, aName:A ? A.name : BEFORE, bName:B.name, sources:cap.job.sources || [A ? snapshot(A) : null, snapshot(B)],
                assets:{stamp:stamp, folder:folder.id, scene:null, sequence:pic.footage.id, map:map.id, band:band.id, mix:mix.id, lens:lens.id, shotA:shotA.id, shotB:shotB.id, extra:[], slices:null},
                holds:holds, analysis:null, explicit:!!w.explicit, look:null, timing:cap.timing || null};
            var k = {map:map, mix:mix, band:band, lens:lens, shotA:shotA, shotB:shotB, folder:folder};
            // MAP: weighted parts over black, then shaping (soft, normalised, organic).
            solid(map, [0, 0, 0], 'Dove \u00b7 \u9ed1\u5e95', folder).moveToEnd();
            var ws = weights(p);
            for (i = 0; i < PARTS.length; i++) if (ws[PARTS[i].key] > 0) buildPart(PARTS[i].key, m, k);
            var shape = solid(map, [1, 1, 1], 'Dove \u00b7 \u5851\u5f62', folder); shape.adjustmentLayer = true; shape.moveToBeginning();
            fx(shape, 'ADBE Gaussian Blur 2', 'Dove \u5e73\u6ed1').property('ADBE Gaussian Blur 2-0003').setValue(1);
            fx(shape, 'ADBE Easy Levels2', 'Dove \u62c9\u4f38');
            var td = fx(shape, 'ADBE Turbulent Displace', 'Dove \u8815\u52a8'); td.property('ADBE Turbulent Displace-0001').setValue(4);
            td.property('ADBE Turbulent Displace-0005').setValue(1);
            // BAND: the strip of the map that is crossing over right now (white), for the glowing front.
            var bandMap = nest(band, map, 'Dove \u00b7 \u8854\u63a5\u56fe'); bandMap.enabled = false;
            var front = solid(band, [1, 1, 1], 'Dove \u00b7 \u524d\u6cbf', folder); fx(front, 'ADBE Gradient Wipe', 'Dove \u524d\u6cbf').property('ADBE Gradient Wipe-0004').setValue(3);
            var lead = solid(band, [1, 1, 1], 'Dove \u00b7 \u524d\u6cbf\u906e\u7f69', folder); fx(lead, 'ADBE Gradient Wipe', 'Dove \u524d\u6cbf').property('ADBE Gradient Wipe-0004').setValue(3);
            setMatte(front, lead, TrackMatteType.ALPHA_INVERTED);
            // MIX, built bottom-up.
            var ctl = adopt(mix.layers.addNull(c.duration), folder); ctl.name = CONTROL;
            fx(ctl, 'ADBE Slider Control', 'P'); fx(ctl, 'ADBE Slider Control', 'E'); fx(ctl, 'ADBE Slider Control', 'G');
            var mapLayer = nest(mix, map, 'Dove \u00b7 \u8854\u63a5\u56fe'); mapLayer.enabled = false;
            var bb = nest(mix, shotB, 'B \u00b7 \u6e10\u5165'), bs = nest(mix, shotB, 'B \u00b7 \u526a\u5f71'), aa = nest(mix, shotA, 'A \u00b7 \u6e10\u51fa');
            var sides = [aa, bb];
            for (i = 0; i < sides.length; i++) {
                var L = sides[i];
                var f1 = fx(L, 'ADBE Turbulent Displace', 'Dove \u6d41\u52a8'); f1.property('ADBE Turbulent Displace-0001').setValue(4); f1.property('ADBE Turbulent Displace-0005').setValue(1);
                var f2 = fx(L, 'ADBE Displacement Map', 'Dove \u626d\u52a8');
                f2.property('ADBE Displacement Map-0002').setValue(5); f2.property('ADBE Displacement Map-0004').setValue(5);
                f2.property('ADBE Displacement Map-0006').setValue(2); f2.property('ADBE Displacement Map-0007').setValue(1);
                var f3 = fx(L, 'ADBE Displacement Map', 'Dove \u5207\u7247\u9519\u4f4d');
                f3.property('ADBE Displacement Map-0002').setValue(5); f3.property('ADBE Displacement Map-0004').setValue(5);
                f3.property('ADBE Displacement Map-0005').setValue(0); f3.property('ADBE Displacement Map-0006').setValue(2); f3.property('ADBE Displacement Map-0007').setValue(1);
                fx(L, 'ADBE Gaussian Blur 2', 'Dove \u67d4\u7126').property('ADBE Gaussian Blur 2-0003').setValue(1);
                var ca = L.property('ADBE Effect Parade').canAddProperty('Mettle SkyBox Chromatic Aberrat') ? fx(L, 'Mettle SkyBox Chromatic Aberrat', 'Dove \u8272\u5f69\u5206\u79bb') : null;
                if (ca) { ca.property('Mettle SkyBox Chromatic Aberrat-0009').setValue(0); ca.property('Mettle SkyBox Chromatic Aberrat-0002').setValue(1); ca.property('Mettle SkyBox Chromatic Aberrat-0005').setValue(0); }
                if (L === aa) fx(aa, 'ADBE Gradient Wipe', 'Dove \u8854\u63a5').property('ADBE Gradient Wipe-0004').setValue(3);
            }
            fx(bs, 'ADBE Tint', 'Dove \u7070\u5ea6').property('ADBE Tint-0003').setValue(100);
            fx(bs, 'ADBE Easy Levels2', 'Dove \u526a\u5f71');
            var tint = fx(bs, 'ADBE Tint', 'Dove \u7740\u8272'); tint.property('ADBE Tint-0001').setValue([0, 0, 0, 1]); tint.property('ADBE Tint-0003').setValue(100);
            bs.blendingMode = BlendingMode.SCREEN;
            // mirrored edges + matching move on A and both B layers; A also pushes through the window
            var movers = [aa, bb, bs];
            for (i = 0; i < movers.length; i++) {
                var mt = fx(movers[i], 'ADBE Tile', 'Dove \u955c\u50cf'); mt.property('ADBE Tile-0004').setValue(300); mt.property('ADBE Tile-0005').setValue(300); mt.property('ADBE Tile-0006').setValue(1);
                transformFx(movers[i], 'Dove \u5339\u914d');
            }
            transformFx(aa, 'Dove \u7a7f\u8d8a');
            var bw = nest(mix, shotB, 'B \u00b7 \u5f00\u7a97');
            var bwTile = fx(bw, 'ADBE Tile', 'Dove \u955c\u50cf'); bwTile.property('ADBE Tile-0004').setValue(300); bwTile.property('ADBE Tile-0005').setValue(300); bwTile.property('ADBE Tile-0006').setValue(1);
            transformFx(bw, 'Dove \u5f00\u7a97');
            var win = mix.layers.addShape(); win.name = 'Dove \u00b7 \u7a97\u53e3';
            shapeGroup(win, '\u5706\u5f62', 'ellipse', 'fill'); shapeGroup(win, '\u77e9\u5f62', 'rect', 'fill');
            softEdge(win);
            setMatte(bw, win, TrackMatteType.ALPHA);
            var ring = mix.layers.addShape(); ring.name = 'Dove \u00b7 \u7a97\u53e3\u5149\u5708'; ring.blendingMode = BlendingMode.ADD;
            shapeGroup(ring, '\u5706\u5f62', 'ellipse', 'stroke'); shapeGroup(ring, '\u77e9\u5f62', 'rect', 'stroke');
            softEdge(ring);
            var glowLayer = nest(mix, band, 'Dove \u00b7 \u53d1\u5149'); glowLayer.blendingMode = BlendingMode.ADD;
            fx(glowLayer, 'ADBE Fill', 'Dove \u7740\u8272'); fx(glowLayer, 'ADBE Gaussian Blur 2', 'Dove \u67d4\u5316').property('ADBE Gaussian Blur 2-0003').setValue(1);
            var flash = solid(mix, [1, 1, 1], 'Dove \u00b7 \u95ea\u767d', folder); flash.blendingMode = BlendingMode.ADD;
            var leak = solid(mix, [0, 0, 0], 'Dove \u00b7 \u6f0f\u5149', folder); leak.blendingMode = BlendingMode.SCREEN;
            var ramp = fx(leak, 'ADBE Ramp', 'Dove \u6f0f\u5149'); ramp.property('ADBE Ramp-0004').setValue([0, 0, 0, 1]); ramp.property('ADBE Ramp-0005').setValue(2);
            // LENS: three colour channels of MIX, red and green scaled out a little \u2192 clean centre, colour fringes at the edges.
            var chans = [['R', 3, 4], ['G', 2, 4], ['B', 2, 3]];
            for (i = 0; i < chans.length; i++) {
                var ch = nest(lens, mix, 'Dove \u00b7 ' + chans[i][0]);
                if (i !== 1) ensureLensTile(ch);
                var sc = fx(ch, 'ADBE Shift Channels', 'Dove \u901a\u9053');
                sc.property(chans[i][1] === 2 ? 'ADBE Shift Channels-0002' : 'ADBE Shift Channels-0003').setValue(10);   // 10 = full off
                sc.property(chans[i][2] === 3 ? 'ADBE Shift Channels-0003' : 'ADBE Shift Channels-0004').setValue(10);
                if (i > 0) ch.blendingMode = BlendingMode.ADD;
            }
            // Exact first/last frames bypass the artistic mix. This also prevents a
            // transparent A from revealing B underneath on the first frame.
            var output = make('OUTPUT'); m.assets.output = output.id;
            var middle = nest(output, lens, 'Dove \u00b7 \u8f6c\u573a\u753b\u9762');
            var firstFrame = nest(output, shotA, 'Dove \u00b7 \u539f\u753b\u9996\u5e27');
            var lastFrame = nest(output, shotB, 'Dove \u00b7 \u539f\u753b\u672b\u5e27');
            middle.inPoint = w.t0 + c.frameDuration; middle.outPoint = w.t1;
            firstFrame.inPoint = w.t0; firstFrame.outPoint = w.t0 + c.frameDuration;
            lastFrame.inPoint = w.t1; lastFrame.outPoint = w.t1 + c.frameDuration;
            host = c.layers.add(output); host.name = '\u5fb7\u8299 \u00b7 ' + (presetName || '\u81ea\u7136\u8854\u63a5'); host.label = 12;
            host.startTime = 0; host.inPoint = w.t0; host.outPoint = w.t1 + c.frameDuration; host.audioEnabled = false;
            var place = CAP.placement(c, w.cut, A, B, cap.job.mode, (cap.skip || []).concat([host.id]), cap.job.anchor || null);   // (the new layer itself is not a place)
            if (place.above) host.moveBefore(place.above); else host.moveToBeginning();
            host.blendingMode = BlendingMode.NORMAL; host.collapseTransformation = false;
            for (i = 1; i <= c.numLayers; i++) if (c.layer(i).id !== host.id && c.layer(i).solo) { host.solo = true; break; }
            clearLayer = createClear(host, stamp, folder); m.assets.clear = clearLayer.id;
            m.sceneSignature = null; m.look = null;   // 2.8.2: the picture is its frames; checkAll compares a light fingerprint
            // what the frames show as it was when AE took them (a change made while it wrote them is a change), without the
            // layers this one replaces
            m.printWindow = [w.t0, w.t1];
            m.fingerprint = typeof cap.job.print === 'string' ? cap.job.print : fingerprint(c, m.printWindow, host.index + 1, cap.skip || []);
            fx(host, 'ADBE Glo2', 'Dove \u5149\u611f').property('ADBE Glo2-0002').setValue(160);
            fx(host, 'ADBE Glo2', 'Dove \u67d4\u5149');
            if (A) fx(host, 'ADBE Layer Control', 'Dove A').property(1).setValue(A.index);
            fx(host, 'ADBE Layer Control', 'Dove B').property(1).setValue(B.index);
            write(host, m, p);
            // 2.8.1: the user's selection is left alone (selecting the new output made the next card land on this cut)
            watched['$' + host.id] = {kind:'bridge', state:'ready'};   // the panel's watch need not check what was just made
            return {layer:host, meta:m, holds:holds};
        } catch (e) {
            if (clearLayer) try { var clearSource = clearLayer.source; clearLayer.remove(); if (!clearSource.usedIn.length) clearSource.remove(); } catch (ignoreClear) {}
            if (host) try { host.remove(); } catch (ignoreHost) {}
            for (var j = made.length - 1; j >= 0; j--) try { made[j].remove(); } catch (ignoreItem) {}
            throw e;
        }
    }
    // The window's edge: mirrored margin, turbulence, then feather \u2014 a dissolving rim rather than a cut-out.
    function softEdge(layer) {
        var t = fx(layer, 'ADBE Tile', 'Dove \u955c\u50cf'); t.property('ADBE Tile-0004').setValue(130); t.property('ADBE Tile-0005').setValue(130); t.property('ADBE Tile-0006').setValue(1);
        var td = fx(layer, 'ADBE Turbulent Displace', 'Dove \u8815\u52a8'); td.property('ADBE Turbulent Displace-0001').setValue(4); td.property('ADBE Turbulent Displace-0005').setValue(1.5);
        td.property('ADBE Turbulent Displace-0010').setValue(7); td.property('ADBE Turbulent Displace-0013').setValue(1);
        fx(layer, 'ADBE Gaussian Blur 2', 'Dove \u7fbd\u5316').property('ADBE Gaussian Blur 2-0003').setValue(1);
    }
    function transformFx(layer, name) {
        var t = fx(layer, 'ADBE Geometry2', name);
        t.property('ADBE Geometry2-0011').setValue(1);      // uniform scale
        t.property('ADBE Geometry2-0009').setValue(0);      // own shutter angle \u2192 motion blur on the move
        t.property('ADBE Geometry2-0010').setValue(180);
        return t;
    }

    // ---------- write (values + expressions; structural parts added on demand) ----------
    function write(host, m, p) {
        var c = host.containingComp, k = comps(m), i;
        var need = ['map', 'mix', 'band', 'lens', 'shotA', 'shotB'];
        for (i = 0; i < need.length; i++) if (!(k[need[i]] instanceof CompItem)) throw Error('\u8f6c\u573a\u7684\u9884\u5408\u6210\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u91cd\u65b0\u6dfb\u52a0\u3002');
        var W = c.width, H = c.height, w = {t0:m.window[0], t1:m.window[1], cut:m.cut, peak:synced(m) ? m.peak : null};
        m.params = p; m.engine = engineName();
        if (p.mapSlices > 0 || p.sliceShift > 0 || m.assets.slices) ensureSlices(m, k);
        writeMap(m, k, p, W);
        writeBand(m, k, p, w);
        var mix = k.mix, ctl = layerNamed(mix, CONTROL), span = num(w.t0) + ',b=' + num(w.t1);
        setE(named(ctl, 'P').property(1), timeP(w, p) + 'P;');
        setE(named(ctl, 'E').property(1), curveCode(p.curve) + 'var a=' + span + ',u=(time-a)/(b-a),h=' + num(p.winHold / 100) + ';C(Math.max(0,Math.min(1,(u-h)/Math.max(0.0001,1-h))));');
        setE(named(ctl, 'G').property(1), 'var a=' + span + ',g=Math.max(0,Math.min(1,(time-a)/(b-a)/0.12));g*g*(3-2*g);');
        writeTextures(m, k, p, W, H);
        writeMatch(k, p, W, H);
        writeWindow(k, p, W, H);
        writeLight(k, p, W, H);
        writeLens(k, p, w, W, H);
        writeHost(host, m, p, w, W);
        writeShake(m, k, p, w, W, H);
        m.holds = m.holds || [];
        save(host, m);
    }
    function writeMap(m, k, p, W) {
        var map = k.map, ws = weights(p), i;
        for (i = 0; i < PARTS.length; i++) {
            var key = PARTS[i].key, layer = layerNamed(map, 'Dove \u00b7 ' + key);
            if (!layer && ws[key] > 0) { layer = buildPart(key, m, k); layer.moveBefore(layerNamed(map, 'Dove \u00b7 \u9ed1\u5e95')); }
            if (!layer) continue;
            on(layer, ws[key] > 0);
            setV(opacity(layer), ws[key]);
            if (key === 'luma') on(named(layer, 'Dove \u4eae\u90e8\u5148\u884c'), p.lumaBright === 1);
            if (key === 'color') {
                var ck = named(layer, 'Dove \u5148\u884c\u989c\u8272');
                setV(ck.property('ADBE Linear Color Key2-0003'), p.bridgeColor);
                setV(ck.property('ADBE Linear Color Key2-0005'), p.colorRange * 0.6);
                setV(ck.property('ADBE Linear Color Key2-0006'), 10 + p.colorRange * 0.4);
            }
        }
        var shape = layerNamed(map, 'Dove \u00b7 \u5851\u5f62');
        setV(named(shape, 'Dove \u5e73\u6ed1').property('ADBE Gaussian Blur 2-0001'), W * 0.07 * p.smooth / 100 + 2);
        var lv = named(shape, 'Dove \u62c9\u4f38');
        setV(lv.property('ADBE Easy Levels2-0003'), p.levelsLow / 100); setV(lv.property('ADBE Easy Levels2-0004'), p.levelsHigh / 100);
        var org = named(shape, 'Dove \u8815\u52a8');
        setE(org.property('ADBE Turbulent Displace-0002'), num(W * 0.035 * p.organic / 100) + ';');
        setV(org.property('ADBE Turbulent Displace-0003'), W * 0.22);
        setE(org.property('ADBE Turbulent Displace-0006'), '(time-' + num(m.window[0]) + ')*70;');
    }
    function writeBand(m, k, p, w) {
        var band = k.band, mapL = layerNamed(band, 'Dove \u00b7 \u8854\u63a5\u56fe'), idx = indexOf(band, mapL), soft = clamp(p.softness / 100, 0, 1);
        var width = num(0.02 + 0.006 * p.edgeWidth), names = [['Dove \u00b7 \u524d\u6cbf', 'Math.max(0,Math.min(1,P-' + width + '))*100;'], ['Dove \u00b7 \u524d\u6cbf\u906e\u7f69', 'Math.max(0,Math.min(1,P))*100;']], i;
        for (i = 0; i < names.length; i++) {
            var gw = named(layerNamed(band, names[i][0]), 'Dove \u524d\u6cbf');
            setV(gw.property('ADBE Gradient Wipe-0003'), idx);
            setV(gw.property('ADBE Gradient Wipe-0002'), soft);
            setE(gw.property('ADBE Gradient Wipe-0001'), timeP(w, p) + names[i][1]);
        }
    }
    // Textures move one way: A moves on (0 \u2192 full), B arrives from behind (\u2212full \u2192 0).
    function writeTextures(m, k, p, W, H) {
        var mix = k.mix, rad = p.flowAngle * Math.PI / 180, dir = [Math.cos(rad), Math.sin(rad)], travel = W * 0.18 * (p.flowSize / 100 + 0.3);
        var flowAmt = W * 0.03 * p.flow / 100, wig = W * 0.012 * p.wriggle / 100, blurAmt = W * 0.012 * p.blur / 100, ca = 22 * p.rgb / 100;
        var shift = W * 0.35 * p.sliceShift / 100 * (dir[0] < -0.2 ? -1 : 1), mapIdx = indexOf(mix, layerNamed(mix, 'Dove \u00b7 \u8854\u63a5\u56fe'));
        var sliceLayer = layerNamed(mix, 'Dove \u00b7 \u5207\u7247'), sliceIdx = sliceLayer ? indexOf(mix, sliceLayer) : 0;
        var sides = [['A \u00b7 \u6e10\u51fa', P, P], ['B \u00b7 \u6e10\u5165', '(1-' + P + ')', '(' + P + '-1)']], i;
        for (i = 0; i < sides.length; i++) {
            var L = layerNamed(mix, sides[i][0]), grow = sides[i][1], phase = sides[i][2];
            var f1 = named(L, 'Dove \u6d41\u52a8');
            on(f1, p.flow > 0);
            setE(f1.property('ADBE Turbulent Displace-0002'), num(flowAmt) + '*Math.sin(Math.PI*Math.min(1,Math.max(0,' + grow + '))/2);');
            setV(f1.property('ADBE Turbulent Displace-0003'), W * (0.12 + 0.5 * p.flowSize / 100));
            setE(f1.property('ADBE Turbulent Displace-0004'), '[' + num(W / 2) + '+' + num(dir[0] * travel) + '*' + phase + ',' + num(H / 2) + '+' + num(dir[1] * travel) + '*' + phase + '];');
            setE(f1.property('ADBE Turbulent Displace-0006'), '(time-' + num(m.window[0]) + ')*40;');
            var f2 = named(L, 'Dove \u626d\u52a8');
            on(f2, p.wriggle > 0);
            setV(f2.property('ADBE Displacement Map-0001'), mapIdx);
            setE(f2.property('ADBE Displacement Map-0003'), num(wig * dir[0] * 2) + '*' + phase + ';');
            setE(f2.property('ADBE Displacement Map-0005'), num(wig * dir[1] * 2 + wig * 0.6) + '*' + phase + ';');
            var f3 = named(L, 'Dove \u5207\u7247\u9519\u4f4d');
            on(f3, p.sliceShift > 0 && sliceIdx > 0);
            setV(f3.property('ADBE Displacement Map-0001'), sliceIdx);
            setE(f3.property('ADBE Displacement Map-0003'), num(shift) + '*' + phase + ';');
            var f4 = named(L, 'Dove \u67d4\u7126');
            on(f4, p.blur > 0);
            setE(f4.property('ADBE Gaussian Blur 2-0001'), num(blurAmt) + '*Math.pow(Math.min(1,Math.max(0,' + grow + ')),1.5);');
            var f5 = named(L, 'Dove \u8272\u5f69\u5206\u79bb'), f6 = named(L, 'Dove \u8272\u5f69\u5206\u79bb (CPU)'), vr = !!f5 && !gpuOff();
            if (f5) {
                on(f5, vr && p.rgb > 0);
                if (vr) {
                    setV(f5.property('Mettle SkyBox Chromatic Aberrat-0003'), [W / 2, H / 2]);
                    setE(f5.property('Mettle SkyBox Chromatic Aberrat-0004'), num(-ca) + '*' + (i === 0 ? P : '(' + P + '-1)') + ';');
                    setE(f5.property('Mettle SkyBox Chromatic Aberrat-0006'), num(ca) + '*' + (i === 0 ? P : '(' + P + '-1)') + ';');
                    setV(f5.property('Mettle SkyBox Chromatic Aberrat-0007'), 60);
                }
            }
            if (f6) try { on(f6, false); } catch (ignore6) {}   // 2.6\u20132.7.2 stand-in on older transitions: the split is made in LENS now
        }
        var gw = named(layerNamed(mix, 'A \u00b7 \u6e10\u51fa'), 'Dove \u8854\u63a5');
        setV(gw.property('ADBE Gradient Wipe-0003'), mapIdx);
        setV(gw.property('ADBE Gradient Wipe-0002'), clamp(p.softness / 100, 0, 1));
        // In window mode the map does not reveal anything: B only appears through the window.
        setE(gw.property('ADBE Gradient Wipe-0001'), p.reveal === 1 ? '0;' : 'Math.max(0,Math.min(1,' + P + '))*100;');
        // silhouette: B's bright parts appear first as glowing white shapes, then fade into B
        var bs = layerNamed(mix, 'B \u00b7 \u526a\u5f71'), sil = p.reveal === 0 && p.silhouette > 0;
        on(bs, sil);
        var lv = named(bs, 'Dove \u526a\u5f71');
        setV(lv.property('ADBE Easy Levels2-0003'), 0.42); setV(lv.property('ADBE Easy Levels2-0004'), 0.64);
        setV(named(bs, 'Dove \u7740\u8272').property('ADBE Tint-0002'), p.lightColor);
        setE(opacity(bs), 'var x=Math.max(0,Math.min(1,(' + P + '-0.06)/0.64));x=x*x*(3-2*x);' + num(p.silhouette) + '*(1-x);');
    }
    // A's subject travels to where B's subject is (and its size); B arrives from A's subject.
    function writeMatch(k, p, W, H) {
        var mix = k.mix, kk = num(p.match / 100), r = p.matchScale / 100, act = p.match > 0;
        var ax = p.matchAX / 100 * W, ay = p.matchAY / 100 * H, bx = p.matchBX / 100 * W, by = p.matchBY / 100 * H;
        var list = [['A \u00b7 \u6e10\u51fa', ax, ay, bx, by, r, 'var t=' + kk + '*' + P + ';'], ['B \u00b7 \u6e10\u5165', bx, by, ax, ay, 1 / r, 'var t=' + kk + '*(1-' + P + ');'], ['B \u00b7 \u526a\u5f71', bx, by, ax, ay, 1 / r, 'var t=' + kk + '*(1-' + P + ');']], i;
        for (i = 0; i < list.length; i++) {
            var L = layerNamed(k.mix, list[i][0]), e = list[i], t = named(L, 'Dove \u5339\u914d');
            on(named(L, 'Dove \u955c\u50cf'), act); on(t, act);
            setV(t.property('ADBE Geometry2-0001'), [e[1], e[2]]);
            setE(t.property('ADBE Geometry2-0002'), e[6] + '[' + num(e[1]) + '+' + num(e[3] - e[1]) + '*t,' + num(e[2]) + '+' + num(e[4] - e[2]) + '*t];');
            setE(t.property('ADBE Geometry2-0003'), e[6] + '(1+' + num(e[5] - 1) + '*t)*100;');
        }
    }
    // Window: a shape matte on A's subject; B sits small inside, then the window opens to the full frame while A pushes through.
    function windowGeometry(p, W, H) {
        var z = p.winSize / 100, minWH = Math.min(W, H), diag = Math.sqrt(W * W + H * H), g = {kind:p.winShape};
        g.cx = clamp(p.winX, 0, 100) / 100 * W; g.cy = clamp(p.winY, 0, 100) / 100 * H;
        if (g.kind === 0) { g.w0 = g.h0 = z * minWH * 1.2; g.wF = g.hF = diag * 1.08; g.s0 = clamp(g.w0 * 1.35 / minWH, 0.15, 0.95); g.r0 = 0; }
        else if (g.kind === 1) { g.w0 = W * 1.15; g.h0 = z * H * 0.5; g.wF = W * 1.15; g.hF = H * 1.15; g.s0 = clamp(g.h0 * 2.6 / H, 0.3, 0.9); g.r0 = 0; }
        else { g.w0 = z * W * 1.3; g.h0 = g.w0 * H / W; g.wF = W * 1.15; g.hF = H * 1.15; g.s0 = clamp(g.w0 / W, 0.12, 0.95); g.r0 = Math.min(g.w0, g.h0) * 0.12; }
        return g;
    }
    function writeWindow(k, p, W, H) {
        var mix = k.mix, act = p.reveal === 1, geo = windowGeometry(p, W, H), shapes = ['Dove \u00b7 \u7a97\u53e3', 'Dove \u00b7 \u7a97\u53e3\u5149\u5708'], i;
        var center = 'var e=' + E + ';[' + num(geo.cx - W / 2) + '+' + num(W / 2 - geo.cx) + '*e,' + num(geo.cy - H / 2) + '+' + num(H / 2 - geo.cy) + '*e];';
        var size = 'var e=' + EC + ',g=' + G + ';[(' + num(geo.w0) + '+' + num(geo.wF - geo.w0) + '*e)*' + (geo.kind === 1 ? '1' : 'g') + ',(' + num(geo.h0) + '+' + num(geo.hF - geo.h0) + '*Math.pow(e,1.1))*g];';
        for (i = 0; i < shapes.length; i++) {
            var L = layerNamed(mix, shapes[i]), ell = groupNamed(L, '\u5706\u5f62'), rect = groupNamed(L, '\u77e9\u5f62');
            setV(tr(L, 'ADBE Position'), [W / 2, H / 2]); setV(tr(L, 'ADBE Anchor Point'), [0, 0]);
            on(ell, geo.kind === 0); on(rect, geo.kind !== 0);
            setE(vec(ell, 'ADBE Vector Shape - Ellipse').property('ADBE Vector Ellipse Size'), size);
            setE(vec(ell, 'ADBE Vector Shape - Ellipse').property('ADBE Vector Ellipse Position'), center);
            setE(vec(rect, 'ADBE Vector Shape - Rect').property('ADBE Vector Rect Size'), size);
            setE(vec(rect, 'ADBE Vector Shape - Rect').property('ADBE Vector Rect Position'), center);
            setE(vec(rect, 'ADBE Vector Shape - Rect').property('ADBE Vector Rect Roundness'), num(geo.r0) + '*(1-' + EC + ');');
            // feather from \u67d4\u548c\u5ea6, turbulence from \u81ea\u7136\u8815\u52a8, both fading as the window opens past the frame
            var td = named(L, 'Dove \u8815\u52a8');
            on(td, p.organic > 0);
            setV(td.property('ADBE Turbulent Displace-0002'), W * 0.025 * p.organic / 100);
            setV(td.property('ADBE Turbulent Displace-0003'), W * 0.12);
            setE(td.property('ADBE Turbulent Displace-0006'), 'time*120;');
            setV(named(L, 'Dove \u7fbd\u5316').property('ADBE Gaussian Blur 2-0001'), W * (0.004 + 0.03 * p.softness / 100));
            if (i === 1) {
                // a wide, blurred stroke in the light's colour: a halo along the rim, not an outline
                var paint = ['ADBE Vector Graphic - Stroke'], j;
                for (j = 0; j < 2; j++) {
                    var st = vec(j === 0 ? ell : rect, paint[0]);
                    setV(st.property('ADBE Vector Stroke Color'), p.lightColor); setV(st.property('ADBE Vector Stroke Width'), W * (0.02 + 0.0015 * p.edgeWidth));
                }
                setV(named(L, 'Dove \u7fbd\u5316').property('ADBE Gaussian Blur 2-0001'), W * 0.035);
                on(L, act && p.edgeGlow > 0);
                setE(opacity(L), num(p.edgeGlow * 0.7) + '*(1-' + EC + ')*' + G + ';');
            }
        }
        // B reaches full size a little before the window does, so no edge ever shows; mirrored edges fill wide windows.
        var bw = layerNamed(mix, 'B \u00b7 \u5f00\u7a97'), t = named(bw, 'Dove \u5f00\u7a97'), eb = 'var e=Math.min(1,' + E + '*1.12);';
        on(bw, act); on(named(bw, 'Dove \u955c\u50cf'), act);
        setV(t.property('ADBE Geometry2-0001'), [W / 2, H / 2]);
        setE(t.property('ADBE Geometry2-0002'), eb + '[' + num(geo.cx) + '+' + num(W / 2 - geo.cx) + '*e,' + num(geo.cy) + '+' + num(H / 2 - geo.cy) + '*e];');
        setE(t.property('ADBE Geometry2-0003'), eb + '(' + num(geo.s0) + '+' + num(1 - geo.s0) + '*e)*(1+0.05*(1-e)*' + G + ')*100;');
        var through = named(layerNamed(mix, 'A \u00b7 \u6e10\u51fa'), 'Dove \u7a7f\u8d8a');
        on(through, act && p.winZoom > 0);
        setV(through.property('ADBE Geometry2-0001'), [geo.cx, geo.cy]); setV(through.property('ADBE Geometry2-0002'), [geo.cx, geo.cy]);
        setE(through.property('ADBE Geometry2-0003'), 'var e=' + E + ';(1+' + num(p.winZoom / 100 * 2) + '*e*e)*100;');
    }
    // Light: glowing front along the map, flash and a warm leak sweeping in the flow direction.
    function writeLight(k, p, W, H) {
        var mix = k.mix, front = layerNamed(mix, 'Dove \u00b7 \u53d1\u5149');
        on(front, p.reveal === 0 && p.edgeGlow > 0);
        setV(named(front, 'Dove \u7740\u8272').property('ADBE Fill-0002'), p.lightColor);
        setV(named(front, 'Dove \u67d4\u5316').property('ADBE Gaussian Blur 2-0001'), W * 0.005);
        setE(opacity(front), num(Math.min(100, p.edgeGlow * 1.2)) + '*Math.min(1,Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + '))))*3);');
        var flash = layerNamed(mix, 'Dove \u00b7 \u95ea\u767d');
        on(flash, p.flash > 0);
        var fc = flash.source.mainSource.color, want = [p.lightColor[0], p.lightColor[1], p.lightColor[2]];
        if (!arrayEq(fc, want)) flash.source.mainSource.color = want;
        setE(opacity(flash), num(p.flash * 0.75) + '*Math.pow(Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + ')))),3);');
        var leak = layerNamed(mix, 'Dove \u00b7 \u6f0f\u5149'), ramp = named(leak, 'Dove \u6f0f\u5149'), rad = p.flowAngle * Math.PI / 180;
        var dx = Math.cos(rad), dy = Math.sin(rad);
        if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) { dx = 0.7; dy = -0.7; }
        on(leak, p.leak > 0);
        setV(ramp.property('ADBE Ramp-0002'), p.leakColor);
        var pos = 'var t=' + P + '*1.6-0.8;[' + num(W / 2) + '+' + num(dx * W) + '*t,' + num(H / 2) + '+' + num(dy * H) + '*t]';
        setE(ramp.property('ADBE Ramp-0001'), pos + ';');
        setE(ramp.property('ADBE Ramp-0003'), pos + '+[' + num(Math.max(W, H) * 0.85) + ',0];');
        setE(opacity(leak), num(p.leak * 0.95) + '*Math.pow(Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + ')))),1.4);');
    }
    // Lens: red scaled out most, green half, blue untouched \u2014 the centre stays clean, the edges fringe.
    // Off the GPU the \u8272\u5f69\u5206\u79bb split is made here as well: the red copy slides against the flow direction (as the GPU effect does) and grows, the
    // blue copy slides the other way and shrinks, both with the window's bell (zero at both ends, like the GPU effect).
    function writeLens(k, p, w, W, H) {
        var lens = k.lens, ca = p.lensCA > 0, split = p.rgb > 0 && gpuOff(), act = ca || split, names = ['Dove \u00b7 R', 'Dove \u00b7 G', 'Dove \u00b7 B'], i;
        var amount = num(p.lensCA / 100 * 1.2), rad = p.flowAngle * Math.PI / 180, dir = [Math.cos(rad), Math.sin(rad)];
        var shift = num(W * 0.006 * p.rgb / 100), grow = num(2.0 * p.rgb / 100);   // px / percent at the top of the bell (2.7.4: the GPU effect measured 8 px against the flow where 2.7.3 slid 22 px along it)
        var bell = timeP(w, p) + 'var q=Math.pow(Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,P)))),0.9);';
        for (i = 0; i < names.length; i++) {
            var L = layerNamed(lens, names[i]), scale = tr(L, 'ADBE Scale'), pos = tr(L, 'ADBE Position'), tile = i === 1 ? null : ensureLensTile(L), s = '0';
            on(named(L, 'Dove \u901a\u9053'), act);
            if (i > 0) on(L, act);
            if (tile) on(tile, split);
            if (i === 0) s = (ca ? amount + '*q' : '0') + (split ? '+' + grow + '*q' : '');
            else if (i === 1) s = ca ? amount + '*q/2' : '0';
            else s = split ? '-' + grow + '*q' : '0';
            if (s === '0') setV(scale, [100, 100]); else setE(scale, bell + 'var s=' + s + ';[100+s,100+s];');
            if (split && i !== 1) setE(pos, bell + 'var d=' + (i === 0 ? '-' : '') + shift + '*q;[' + num(W / 2) + '+' + num(dir[0]) + '*d,' + num(H / 2) + '+' + num(dir[1]) + '*d];');
            else setV(pos, [W / 2, H / 2]);
        }
    }
    function writeHost(host, m, p, w, W) {
        var bell = timeP(w, p) + 'var bell=Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,P)))),q=bell*bell;';
        var glow = named(host, 'Dove \u5149\u611f');
        on(glow, p.glow > 0);
        setV(glow.property('ADBE Glo2-0003'), W * 0.04);
        setE(glow.property('ADBE Glo2-0004'), bell + num(1.6 * p.glow / 100) + '*q;');
        var bloom = named(host, 'Dove \u67d4\u5149');
        on(bloom, p.bloom > 0);
        setV(bloom.property('ADBE Glo2-0002'), 160); setV(bloom.property('ADBE Glo2-0003'), W * 0.035);
        setE(bloom.property('ADBE Glo2-0004'), bell + num(0.08 + 0.55 * p.bloom / 100) + '*Math.pow(bell,0.9);');
        setE(opacity(host), gate(m, host.containingComp.frameDuration));
    }
    // ---------- 2.8.0 three-axis shake: a camera inside OUTPUT shakes the 3D picture layer (js/shake-math.js) ----------
    // Everything lives in Dove's own OUTPUT comp, so a camera in the user's composition never sees it and the host layer
    // stays 2D. The mirrored margin (Motion Tile) covers what the shake uncovers at the frame edge without scaling the
    // picture. Off (or strength 0, or nothing to move) means the 2.7.4 structure exactly: no camera, a 2D layer, no margin effect.
    function shake() { var s = g.DoveShake; if (!s) throw Error('\u5fb7\u8299\u6296\u52a8\u6a21\u5757\u672a\u52a0\u8f7d\u3002'); return s; }
    function writeShake(m, k, p, w, W, H) {
        var out = k.output; if (!(out instanceof CompItem)) return;
        var mid = layerNamed(out, 'Dove \u00b7 \u8f6c\u573a\u753b\u9762'); if (!mid) return;
        var cam = layerNamed(out, SHAKE_CAM), t = named(mid, SHAKE_TILE);
        if (!shake().active(p)) {
            if (cam) cam.remove();
            if (t) t.remove();
            if (mid.threeDLayer) mid.threeDLayer = false;
            return;
        }
        var S = shake(), sc = null;
        // \u4e1d\u6ed1\u5361\u70b9: the strongest shake lands on the beat too
        if (typeof w.peak === 'number' && g.DovePeakTime) try { sc = g.DovePeakTime.shakeScene(S.geometry(W, H), p, {t0:w.t0, t1:w.t1, fps:1 / out.frameDuration, peak:w.peak}); } catch (ignorePeak) { sc = null; }
        if (!sc) sc = S.scene(S.geometry(W, H), p, {t0:w.t0, t1:w.t1, fps:1 / out.frameDuration, cut:w.cut});
        var ex = S.expressions(sc), mg = S.margin(sc);
        if (!cam) { cam = out.layers.addCamera(SHAKE_CAM, [W / 2, H / 2]); try { cam.autoOrient = AutoOrientType.NO_AUTO_ORIENT; } catch (ignoreOrient) {} }
        setV(tr(cam, 'ADBE Position'), [W / 2, H / 2, -sc.g.Z]); setV(tr(cam, 'ADBE Orientation'), [0, 0, 0]);
        setE(tr(cam, 'ADBE Position'), ex.position);
        setE(tr(cam, 'ADBE Orientation'), ex.orientation);
        setV(cam.property('ADBE Camera Options Group').property('ADBE Camera Zoom'), sc.g.Z);
        if (!mid.threeDLayer) mid.threeDLayer = true;
        try { mid.motionBlur = true; } catch (ignoreBlur) {}
        var fresh = !t;
        if (fresh) t = fx(mid, 'ADBE Tile', SHAKE_TILE);
        setV(t.property('ADBE Tile-0004'), 100 + 200 * mg); setV(t.property('ADBE Tile-0005'), 100 + 200 * mg); setV(t.property('ADBE Tile-0006'), 1);
        // moveTo invalidates the script object (AE: "object is invalid"), so it is the last thing done to a new tile
        if (fresh) try { t.moveTo(1); } catch (ignoreMove) {}
    }
    // Shows the picture while the layer spans its cut, and only over the window it was made for (an output the user
    // stretched shows the edit as it is beyond it). Since 2.7.3 a changed or missing shot no longer hides the picture
    // (until 2.7.2 the expression compared A's and B's timing and the output vanished after any re-timing, which the
    // user saw as "Dove stopped working"): the transition stays visible, the panel reports it stale, and a refresh
    // rebuilds it.
    function gate(m, fd) {
        return 'var v=0;if(thisLayer.inPoint<=' + num(m.cut + 0.0001) + '&&' + num(m.cut) + '<thisLayer.outPoint&&time>=' + num(m.window[0] - 0.0001) + '&&time<' + num(m.window[1] + fd - 0.0001) + ')v=100;v;';
    }

    // ---------- status / lifecycle ----------
    // 2.8.2: read-only and cheap (the panel asks whenever the mouse enters it): whether the frames are there, the shots
    // have kept their place and timing, and the transition its place. What the frames show is compared by \u68c0\u67e5\u5168\u90e8 only.
    function status(host,quick) {
        var m = view(host); if (!m) return {state:'missing'};
        if (m.struct === LIVE && g.DoveLive) return g.DoveLive.status(host,quick);   // 2.8.3: the live engine
        var c = host.containingComp, fd = c.frameDuration, A = findLayer(c, m.aId), B = findLayer(c, m.bId), k, f;
        if (m.struct === LEGACY) return {state:'stale', reason:'2.8.1 \u53ca\u4ee5\u524d\u7684\u8f6c\u573a\uff08\u590d\u5236\u4e86\u6574\u4e2a\u5408\u6210\uff0c\u91cd\u5de5\u7a0b\u4f1a\u5361\uff09\uff1a\u70b9\u300c\u5237\u65b0\u300d\u5347\u7ea7\u5230 2.8.2', code:'LEGACY'};
        if (m.struct !== STRUCT) return {state:'stale', reason:'\u65e7\u7248\u8f6c\u573a\uff0c\u70b9\u300c\u5237\u65b0\u300d\u6309 2.8.2 \u91cd\u505a', code:'LEGACY'};
        k = comps(m);
        if (!(k.map instanceof CompItem) || !(k.mix instanceof CompItem) || !(k.lens instanceof CompItem) || !(k.output instanceof CompItem)) return {state:'broken', reason:'\u8f6c\u573a\u7684\u9884\u5408\u6210\u88ab\u5220\u9664\u4e86\uff0c\u8bf7\u5220\u9664\u540e\u91cd\u65b0\u6dfb\u52a0'};
        if (!(k.shotA instanceof CompItem) || !(k.shotB instanceof CompItem)) return {state:'stale', reason:'\u8f6c\u573a\u7684\u955c\u5934\u753b\u9762\u5408\u6210\u88ab\u5220\u9664\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a', code:'PARTS_GONE'};
        f = item(m.assets.sequence);
        if (!(f instanceof FootageItem)) return {state:'stale', reason:'\u8f6c\u573a\u753b\u9762\u7684\u7d20\u6750\u88ab\u5220\u9664\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u65b0\u6e32\u67d3', code:'FRAMES_GONE'};
        try { if (f.footageMissing) return {state:'stale', reason:'\u8f6c\u573a\u753b\u9762\u7684\u6587\u4ef6\u627e\u4e0d\u5230\u4e86\uff08\u5de5\u7a0b\u632a\u4e86\u4f4d\u7f6e\uff1f\uff09\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u65b0\u6e32\u67d3', code:'FRAMES_GONE'}; } catch (ignoreMissing) {}
        if (!findLayer(c, m.assets.clear)) return {state:'stale', reason:'\u753b\u9762\u66ff\u6362\u8f85\u52a9\u5c42\u88ab\u5220\u9664\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d', code:'HELPER_GONE'};
        if (!onCut(host, m)) return {state:'stale', reason:'\u8f6c\u573a\u88ab\u79fb\u5230\u4e86\u522b\u5904', code:'MOVED'};
        if (shared(c, host.source)) return {state:'stale', reason:'\u590d\u5236\u51fa\u6765\u7684\u8f6c\u573a\u548c\u539f\u6765\u90a3\u4e2a\u5171\u7528\u753b\u9762\uff1a\u70b9\u300c\u5237\u65b0\u300d\u8ba9\u5b83\u72ec\u7acb', code:'SHARED'};
        if (!B) return {state:'stale', reason:'\u955c\u5934\u5df2\u5220\u9664', code:'SHOT_GONE'};
        if (!m.explicit && Math.abs(B.inPoint - m.cut) > fd / 2) return {state:'stale', reason:'\u955c\u5934 B \u7684\u5165\u70b9\u79fb\u52a8\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u6309\u65b0\u7684\u5207\u70b9\u91cd\u505a', code:'CUT_MOVED'};
        if (!snapshotMatches(B, m.sources[1])) return {state:'stale', reason:'\u955c\u5934\u5df2\u53d8\u52a8', code:'SHOT_CHANGED'};
        if (m.sources[0] && (!A || !snapshotMatches(A, m.sources[0]))) return {state:'stale', reason:'\u5207\u70b9\u524d\u7684\u955c\u5934\u5df2\u53d8\u52a8', code:'SHOT_CHANGED'};
        if (m.scope && m.scope.mode === 'layer' && m.scope.baseId) {
            var base = findLayer(c, m.scope.baseId);
            if (base && base.index < host.index) return {state:'stale', reason:'\u6240\u9009\u5c42\u7ea7\u4e0b\u65b9\uff1a\u8f6c\u573a\u5df2\u4e0d\u5728\u539f\u6765\u7684\u56fe\u5c42\u4e0a\u65b9\uff0c\u70b9\u300c\u5237\u65b0\u300d\u653e\u56de\u539f\u5904', code:'PLACE'};
        }
        if (m.pictureStale) return {state:'stale', reason:'\u4e0b\u9762\u7684\u56fe\u5c42\u6216\u6548\u679c\u6539\u8fc7\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u6309\u73b0\u5728\u7684\u753b\u9762\u91cd\u65b0\u6e32\u67d3', code:'PICTURE'};
        return {state:'ready'};
    }
    // The layer still spans its cut (a pasted copy or a dragged layer may not).
    function onCut(host, m) { var fd = host.containingComp.frameDuration; return host.inPoint <= m.cut + fd / 2 && m.cut < host.outPoint - fd / 2; }
    // A duplicated transition layer (\u2318D / copy-paste) still renders the original's precomps: editing one would change both.
    function shared(c, lens) {
        if (!lens) return false;
        var uses = lens.usedIn;
        for (var j = 0; j < uses.length; j++) if (uses[j].id !== c.id && !isSnapshot(uses[j])) return true;
        for (var i = 1, n = 0; i <= c.numLayers; i++) if (c.layer(i).source && c.layer(i).source.id === lens.id && ++n > 1) return true;
        return false;
    }
    // Snapshot references are read-only consumers, not user copies. Before editing
    // their source, fork this output's owned comp graph and mutable solids. The
    // snapshot retains the previous graph; ordinary footage and masks stay shared.
    function forkSnapshotAssets(host, m) {
        var uses = host.source ? host.source.usedIn : [], captured = false, i, j, k, old, q, l, src, temp;
        for (i = 0; i < uses.length; i++) if (isSnapshot(uses[i])) captured = true;
        if (!captured) return false;
        var a = m.assets, next = clone(a), keys = m.kind === 'roto' ?
            ['output','scene','shotA','shotB','mix','matte','band','inner','fieldBComp'] :
            ['output','lens','mix','band','map','shotA','shotB'],
            ids = [], byId = {}, made = [], solids = {}, oldSource = host.source,
            ownerFolder = item(a.folder), oldRegistry = ownerFolder ? (ownerFolder.comment || '') : '', registered = false;
        // Bridge's scene is immutable input, so it can stay shared. Roto's scene
        // is also read-only: do not turn a snapshot copy into a new edit context.
        function add(id) { if (id && !byId['$' + id] && item(id) instanceof CompItem) { ids.push(id); byId['$' + id] = true; } }
        for (i = 0; i < keys.length; i++) if (keys[i] !== 'scene') add(a[keys[i]]);
        for (i = 0; i < (a.extra || []).length; i++) add(a.extra[i]);
        if (a.slices) { add(a.slices.shift); add(a.slices.comp); }
        try {
            for (i = 0; i < ids.length; i++) {
                old = item(ids[i]); q = old.duplicate(); q.parentFolder = old.parentFolder;
                made.push(q); byId['$' + ids[i]] = q;
            }
            for (i = 0; i < ids.length; i++) {
                q = byId['$' + ids[i]];
                for (j = q.numLayers; j >= 1; j--) {
                    l = q.layer(j); src = l.source;
                    if (!src) continue;
                    if (byId['$' + src.id] instanceof CompItem) l.replaceSource(byId['$' + src.id], false);
                    else if (src instanceof FootageItem && src.mainSource instanceof SolidSource && src.parentFolder && src.parentFolder.id === a.folder) {
                        if (!solids['$' + src.id]) {
                            temp = q.layers.addSolid(src.mainSource.color, src.name, src.width, src.height, src.pixelAspect, q.duration);
                            solids['$' + src.id] = temp.source; temp.source.parentFolder = src.parentFolder;
                            markAsset(temp.source, src.parentFolder);
                            made.push(temp.source); temp.remove();
                        }
                        l.replaceSource(solids['$' + src.id], false);
                    }
                }
            }
            for (i = 0; i < keys.length; i++) if (byId['$' + a[keys[i]]] instanceof CompItem) next[keys[i]] = byId['$' + a[keys[i]]].id;
            for (i = 0; i < (a.extra || []).length; i++) if (byId['$' + a.extra[i]] instanceof CompItem) next.extra[i] = byId['$' + a.extra[i]].id;
            if (a.slices) for (k in a.slices) if (own(a.slices, k) && byId['$' + a.slices[k]] instanceof CompItem) next.slices[k] = byId['$' + a.slices[k]].id;
            var replacement = byId['$' + oldSource.id];
            if (!(replacement instanceof CompItem)) throw Error('\u8f6c\u573a\u8f93\u51fa\u7f3a\u5931\uff0c\u65e0\u6cd5\u4fdd\u62a4\u5df2\u6709\u753b\u9762\u5feb\u7167\u3002');
            registered = retireGraph(m, host);
            host.replaceSource(replacement, false); m.assets = next;
            return true;
        } catch (e) {
            if (host.source !== oldSource) try { host.replaceSource(oldSource, false); } catch (ignoreRestore) {}
            if (registered && ownerFolder) try { ownerFolder.comment = oldRegistry; } catch (ignoreRegistryRestore) {}
            for (i = made.length - 1; i >= 0; i--) try { made[i].remove(); } catch (ignoreForkCleanup) {}
            throw e;
        }
    }
    // Dove's own solids and control null in the given comps (collected before the comps go away). Shot copies
    // are never collected, so a solid the user cut with stays in the project.
    function solidsIn(ids) {
        var out = [], i, j, it, l, src;
        for (i = 0; i < ids.length; i++) {
            it = ids[i] ? item(ids[i]) : null;
            if (it instanceof CompItem) for (j = 1; j <= it.numLayers; j++) {
                l = it.layer(j); src = l.source;
                if (src instanceof FootageItem && src.mainSource instanceof SolidSource && (src.name.indexOf('Dove \u00b7 ') === 0 || (l.nullLayer && l.name === CONTROL))) out.push(src.id);
            }
        }
        return out;
    }
    // AE makes a "\u7eaf\u8272" (Solids) folder whenever a solid is added; Dove keeps its solids elsewhere, so an empty one can go.
    function tidySolidsFolder() {
        for (var i = app.project.numItems; i >= 1; i--) {
            var it = app.project.item(i);
            try { if (it instanceof FolderItem && it.numItems === 0 && (it.name === '\u7eaf\u8272' || it.name === 'Solids') && it.parentFolder === app.project.rootFolder) it.remove(); } catch (ignore) {}
        }
    }
    function removeUnused(ids, type, keep) {
        for (var i = 0; i < ids.length; i++) { var it = ids[i] ? item(ids[i]) : null; try { if ((!keep || !keep['#' + ids[i]]) && it instanceof type && it.usedIn.length === 0) it.remove(); } catch (ignore) {} }
    }
    // Persist exact retired ids on their owning folder, so the last consumer can
    // release them after this host's metadata has changed or disappeared. Never
    // sweep all items in a folder: a user may have put unrelated assets there.
    var RETIRED = 'DOVE_RETIRED_V1|', collectingRetired = false;
    function retiredRegistry(folder) {
        var text = folder.comment || '', at = text.lastIndexOf(RETIRED), data, i, entry;
        if (at < 0) return {prefix:text, data:{version:1, folder:folder.id, items:[], caches:[]}};
        if (at > 0 && text.charAt(at - 1) !== '\n') return null;
        try { data = json().parse(text.substring(at + RETIRED.length)); } catch (ignore) { return null; }
        if (!data || data.version !== 1 || data.folder !== folder.id || !(data.items instanceof Array) || !(data.caches instanceof Array)) return null;
        for (i = 0; i < data.items.length; i++) {
            entry = data.items[i];
            if (!entry || typeof entry.id !== 'number' || !isFinite(entry.id) || entry.id <= 0 || Math.floor(entry.id) !== entry.id || (entry.type !== 'comp' && entry.type !== 'footage')) return null;
        }
        for (i = 0; i < data.caches.length; i++) if (typeof data.caches[i] !== 'string') return null;
        return {prefix:at > 0 ? text.substring(0, at - 1) : '', data:data};
    }
    function saveRetired(folder, registry) {
        var before = folder.comment || '', expected = registry.prefix + (registry.prefix ? '\n' : '') + RETIRED + json().stringify(registry.data);
        try {
            folder.comment = expected;
            if (folder.comment !== expected || !retiredRegistry(folder)) throw Error('\u65e0\u6cd5\u5b8c\u6574\u4fdd\u5b58\u8f6c\u573a\u8d44\u6e90\u8bb0\u5f55\uff0c\u8bf7\u64a4\u9500\u672c\u6b21\u64cd\u4f5c\u540e\u91cd\u8bd5\u3002');
        } catch (e) {
            try { folder.comment = before; } catch (ignoreRestore) {}
            throw e;
        }
    }
    function retireGraph(m, host) {
        var a = m.assets, folder = item(a.folder), registry, seen = {}, i, ids, fields, it, clear, control;
        if (!(folder instanceof FolderItem)) return false;
        registry = retiredRegistry(folder); if (!registry) return false;
        for (i = 0; i < registry.data.items.length; i++) seen['$' + registry.data.items[i].id] = true;
        function add(id, type) {
            var x = id ? item(id) : null;
            if (!x || seen['$' + id] || !x.parentFolder || x.parentFolder.id !== folder.id) return;
            if (!(type === 'comp' ? x instanceof CompItem : x instanceof FootageItem)) return;
            seen['$' + id] = true; registry.data.items.push({id:id, type:type});
        }
        ids = m.kind === 'roto' ? [a.output,a.mix,a.band,a.inner,a.matte,a.fieldBComp,a.shotA,a.shotB] :
            [a.output,a.lens,a.mix,a.band,a.map,a.shotA,a.shotB].concat(a.extra || []);
        if (a.slices) ids.push(a.slices.shift, a.slices.comp);
        for (i = 0; i < ids.length; i++) add(ids[i], 'comp');
        var solidIds = solidsIn(ids);
        for (i = 0; i < solidIds.length; i++) { it = item(solidIds[i]); if (it && assetOwned(it, folder)) add(it.id, 'footage'); }
        // The scene holds user sources; its own comp is ours, its contents are not. 2.8.2: the window's sequence.
        add(a.scene, 'comp');
        add(a.sequence, 'footage');
        fields = m.kind === 'roto' ? [a.fieldA,a.fieldB,a.fieldT,a.maskA] : [];
        for (i = 0; i < fields.length; i++) add(fields[i], 'footage');
        if (host && a.clear) {
            clear = findLayer(host.containingComp, a.clear); control = clear ? named(clear, 'Dove Output') : null;
            if (control && control.property(1).value === host.index && clear.source && assetOwned(clear.source, folder)) add(clear.source.id, 'footage');
        }
        if (m.kind === 'roto' && m.dir) {
            var hasCache = false;
            for (i = 0; i < registry.data.caches.length; i++) if (registry.data.caches[i] === m.dir) hasCache = true;
            if (!hasCache) registry.data.caches.push(m.dir);
        }
        saveRetired(folder, registry); return true;
    }
    function collectRetired() {
        if (collectingRetired) return;
        collectingRetired = true;
        try {
            var changed = true, budget = app.project.numItems + 1, i, j, folder, registry, records, keep, pendingCaches, entry, it;
            while (changed && budget-- > 0) {
                changed = false;
                for (i = app.project.numItems; i >= 1; i--) {
                    folder = app.project.item(i);
                    if (!(folder instanceof FolderItem) || typeof folder.comment !== 'string' || folder.comment.indexOf(RETIRED) < 0) continue;
                    registry = retiredRegistry(folder); if (!registry) continue;
                    records = registry.data.items; keep = [];
                    for (j = 0; j < records.length; j++) {
                        entry = records[j]; it = item(entry.id); if (!it) continue;
                        // Moving an item out of the owner folder retains it, even
                        // after its last layer reference has been removed.
                        if (it.parentFolder && it.parentFolder.id === folder.id &&
                            (entry.type === 'comp' ? it instanceof CompItem : entry.type === 'footage' && it instanceof FootageItem)) {
                            try { if (it.usedIn.length === 0) { it.remove(); changed = true; continue; } } catch (ignoreRemove) {}
                        }
                        keep.push(entry);
                    }
                    registry.data.items = keep;
                    if (keep.length) saveRetired(folder, registry);
                    else {
                        pendingCaches = [];
                        for (j = 0; j < registry.data.caches.length; j++) {
                            if (!g.DoveRoto || !g.DoveRoto.releaseRetiredCache || !g.DoveRoto.releaseRetiredCache(registry.data.caches[j])) pendingCaches.push(registry.data.caches[j]);
                        }
                        if (pendingCaches.length) { registry.data.caches = pendingCaches; saveRetired(folder, registry); }
                        else {
                            folder.comment = registry.prefix;
                            if (folder.numItems === 0) { folder.remove(); changed = true; }
                        }
                    }
                }
            }
        } finally { collectingRetired = false; }
    }
    function retiredCacheInUse(dir) {
        var key = String(dir).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(), i, j, k, folder, registry;
        for (i = 1; i <= app.project.numItems; i++) {
            folder = app.project.item(i); if (!(folder instanceof FolderItem)) continue;
            registry = retiredRegistry(folder); if (!registry) continue;
            for (j = 0; j < registry.data.caches.length; j++) {
                if (registry.data.caches[j].replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() !== key) continue;
                for (k = 0; k < registry.data.items.length; k++) if (item(registry.data.items[k].id)) return true;
            }
        }
        return false;
    }
    // Registration survives while another snapshot or a real user layer uses the
    // old graph. Collection visits every registered folder when a consumer leaves.
    function discard(m) {
        collectRetired();
        tidySolidsFolder();
    }
    function remove(host) {
        if (g.DoveLive && g.DoveLive.isLive(host)) return g.DoveLive.remove(host);
        var m = metadata(host), clear = m && m.assets ? findLayer(host.containingComp, m.assets.clear) : null, src;
        if (m && m.struct >= 2) retireGraph(m, host);
        if (m && m.struct !== STRUCT) purgeReplicas(m.uid);   // only 2.8.1 copied layers into other transitions' pictures
        // A copied output can share the original's helper. Only remove a helper
        // whose layer-control is still bound to this exact output.
        if (clear) try { if (named(clear, 'Dove Output').property(1).value === host.index) { src = clear.source; clear.locked = false; clear.remove(); if (src.usedIn.length === 0) src.remove(); } } catch (ignoreClear) {}
        host.remove(); if (!m) return; if (m.struct >= 2) discard(m); else discardLegacy(m);
    }
    function create(c, cut, p, presetName, cap, beat) {
        p = clean(p);
        if (!cut || cut.free) throw Error('\u64ad\u653e\u5934\u9644\u8fd1\u6ca1\u6709\u5207\u70b9\uff0c\u8bf7\u628a\u64ad\u653e\u5934\u653e\u5230\u4e24\u4e2a\u955c\u5934\u7684\u4ea4\u63a5\u5904\u3002');
        var A = cut.aId ? findLayer(c, cut.aId) : null, B = findLayer(c, cut.bId);
        if (!B) throw Error('\u627e\u4e0d\u5230\u5207\u70b9\u540e\u7684\u955c\u5934\u3002');
        var w = timing(c, p, cut, A, B, beat); p.durationFrames = w.frames; w.explicit = !!cut.explicit;
        return build(c, A, B, w, p, presetName, null, cap);
    }
    // The window: 2.8.x's (durationFrames long, the cut at `peak` percent, inside A's start and B's end), or, with \u4e1d\u6ed1\u5361\u70b9,
    // the window js/timing-plan.js chose around the visual peak (the beat plus the offset; the cut stays where it is).
    // A beat window keeps windowAt's rules: inside A's start and B's end, the cut and the beat neither on its first nor on
    // its last frame (those are the exact original frames).
    function bounds(c, cut, A, B) {
        var fd = c.frameDuration, total = Math.floor(c.duration / fd + 0.0001), cf = Math.round(cut / fd), first = 0, last = total;
        if (A) first = Math.max(0, Math.min(cf - 1, Math.ceil(A.inPoint / fd - 0.0001)));
        if (B) last = Math.min(total, Math.max(cf + 1, Math.floor(B.outPoint / fd + 0.0001)));
        return {first:first, last:last, cut:cf};
    }
    function timing(c, p, cut, A, B, beat) {
        var fd = c.frameDuration;
        if (!beat || typeof beat.t0 !== 'number' || typeof beat.t1 !== 'number') return windowAt(c, p, cut.time, A, B);
        var f0 = Math.round(beat.t0 / fd), f1 = Math.round(beat.t1 / fd), b = bounds(c, cut.time, A, B), cf = b.cut;
        var pk = typeof beat.peak === 'number' && isFinite(beat.peak) ? Math.round(beat.peak / fd) : null;
        if (!(f0 < cf && cf < f1) || f1 - f0 + 1 < 4 || f1 - f0 + 1 > 120 || f0 < b.first || f1 > b.last - 1 || (pk !== null && !(f0 < pk && pk < f1))) {
            var e = Error('\u5361\u70b9\u7ed9\u51fa\u7684\u7a97\u53e3\u653e\u4e0d\u4e0b\u8fd9\u4e2a\u5207\u70b9\uff0c\u8bf7\u51cf\u5c0f\u5361\u70b9\u504f\u79fb\u6216\u6539\u7528\u624b\u52a8\u957f\u5ea6\u3002'); e.code = 'TIMING_CONFLICT'; throw e;
        }
        return {t0:f0 * fd, t1:f1 * fd, cut:cf * fd, frames:f1 - f0 + 1, peak:pk === null ? null : pk * fd};
    }
    // a new length for a transition timed to a beat: the beat stays where it is (js/peak-time.js), the cut too
    function beatResize(c, m, p) {
        var b = bounds(c, m.cut, findLayer(c, m.aId), findLayer(c, m.bId)), fd = c.frameDuration;
        var t = g.DovePeakTime.resize(m.timing, {frameDuration:fd, firstFrame:b.first, lastFrame:b.last}, p.durationFrames, p.peak);
        return {t0:t.t0, t1:t.t1, cut:m.cut, frames:t.frames, peak:m.peak, timing:t};
    }
    // Rebuilds for the current cut, keeping parameters: B's in-point decides again while B is still a shot; a B that was
    // precomposed or replaced is found again by the recorded cut time (2.7.3), and when that time now lies inside one shot
    // (A and B precomposed together) the cut keeps its time there; a moved layer (or a pasted copy) attaches to the cut
    // under it.
    function rebuild(host, p, cap, beat) {
        var m = metadata(host), c = host.containingComp, fd = c.frameDuration, moved = !onCut(host, m), cut = cutFor(host, m);
        var name = host.name, A = cut.aId ? findLayer(c, cut.aId) : null, B2 = findLayer(c, cut.bId);
        var w = timing(c, p, cut, A, B2, beat || (m.timing && typeof m.timing.t0 === 'number' && !moved ? m.timing : null)); p.durationFrames = w.frames; w.explicit = !!cut.explicit;
        var made = build(c, A, B2, w, p, name.replace(/^\u5fb7\u8299 \u00b7 /, ''), host.id, cap);
        made.layer.name = name; made.meta.preset = m.preset; made.meta.analysis = m.analysis; made.meta.auto = m.auto || null; made.meta.analysed = m.analysed || null;
        if (beat || m.timing) made.meta.timing = beat || m.timing;
        if (host.enabled === false) made.layer.enabled = false;
        save(made.layer, made.meta);
        replaced(host.id, made.layer.id);   // read before remove(): a removed layer throws on access in AE
        remove(host);
        return made;
    }
    // 3.4: the cut of a transition made where the upper shot ended over a running B (m.edge 'out', m.edgeId that shot):
    // that shot's out-point over B today (cuts.jsx edgeCut); when the two no longer make that cut (the shot is gone, moved
    // under B or trimmed out of it) while B still runs through the recorded time, the cut keeps its time inside B. Null when
    // B does not reach it either (cutFor's older rules decide). It never becomes B's in-point, which was not this cut.
    function outCut(c, m, B) {
        var fd = c.frameDuration, E = findLayer(c, m.edgeId), cut = E ? CUTS.edgeCut(c, E, B) : null;
        if (!cut && B.inPoint <= m.cut + fd / 2 && m.cut < B.outPoint - fd / 2) cut = explicitCut(c, m.cut, B);
        return cut;
    }
    // Where a transition's cut is today (2.7.3 rules): B's in-point while B is still a shot; a B that was precomposed or
    // replaced is found again by the recorded cut time; a moved layer (or a pasted copy) attaches to the cut under it.
    function cutFor(host, m) {
        var c = host.containingComp, cuts = CUTS, fd = c.frameDuration, moved = !onCut(host, m), ids = [], cut = null, B = findLayer(c, m.bId), again, oldA;
        if (!moved) {
            if (B && cuts.isShot(B)) {
                if (m.explicit) cut = explicitCut(c, m.cut, B);
                else {
                    if (m.edge === 'out') cut = outCut(c, m, B);
                    if (!cut) { oldA = m.aId ? findLayer(c, m.aId) : null; if (oldA && cuts.isShot(oldA)) ids.push(oldA.id); ids.push(B.id); }
                }
            } else {
                again = shotAtCut(c, m.cut);
                if (!again) throw Error('\u539f\u6765\u7684\u5207\u70b9\u5df2\u7ecf\u4e0d\u5728\u4e86\u3002');
                if (!m.explicit && Math.abs(again.inPoint - m.cut) <= 1.5 * fd) ids.push(again.id);
                else cut = explicitCut(c, m.cut, again);
            }
        }
        if (!cut) cut = cuts.findCut(c, moved ? (host.inPoint + host.outPoint) / 2 : m.cut, {radius:2.5, selected:ids});
        if (!cut) throw Error('\u539f\u6765\u7684\u5207\u70b9\u5df2\u7ecf\u4e0d\u5728\u4e86\u3002');
        return cut;
    }
    // The shot a recorded cut belongs to today: one that starts there (within a frame and a half), else the top one seen
    // right after it.
    function shotAtCut(c, t) {
        var list = CUTS.shots(c), fd = c.frameDuration, best = null, i, d;
        for (i = 0; i < list.length; i++) { d = Math.abs(list[i].inPoint - t); if (d <= 1.5 * fd && (!best || d < Math.abs(best.inPoint - t))) best = list[i]; }
        return best || CUTS.topAt(list, t + fd / 2);
    }
    // A cut at a given time inside shot B \u2014 the playhead (\u5728\u64ad\u653e\u5934\u5904\u8854\u63a5), or a recorded cut whose boundary now lies inside
    // a precomp. The full-picture pipeline needs only the time: the picture before the cut is the composition's own frame.
    function explicitCut(c, t, B) {
        var fd = c.frameDuration;
        return {time:Math.round(t / fd) * fd, aId:null, bId:B.id, aName:BEFORE, bName:B.name, distance:0, explicit:true};
    }
    // 2.1 kept its solids (and the control null) in the project's Solids folder: remove the ones its comps used.
    function discardLegacy(m) {
        var a = m.assets || {}, ids = [a.mix, a.map].concat(a.extra || []), solids = solidsIn(ids), pass, it;
        for (pass = 0; pass < 3; pass++) removeUnused(ids, CompItem);
        removeUnused(solids, FootageItem);
        it = item(a.folder); try { if (it instanceof FolderItem && it.numItems === 0) it.remove(); } catch (ignore2) {}
        tidySolidsFolder();
    }
    function update(host, p, presetId, presetName) {
        if (g.DoveLive && g.DoveLive.isLive(host)) return g.DoveLive.update(host, p, presetId, presetName);
        var m = metadata(host); if (!m) throw Error('\u8bf7\u9009\u62e9\u4e00\u4e2a\u5fb7\u8299\u8f6c\u573a\u3002');
        var q0 = clone(m.params), k0;
        for (k0 in p) if (own(p, k0)) q0[k0] = p[k0];   // 2.8.3: the panel sends the keys it changed
        p = clean(q0);
        var st = status(host);
        if (m.struct !== STRUCT) { var e0 = Error(st.reason || '\u65e7\u7248\u8f6c\u573a\uff0c\u8bf7\u5148\u70b9\u300c\u5237\u65b0\u300d\u5347\u7ea7\u3002'); e0.code = 'NEEDS_REFRESH'; throw e0; }
        // 2.8.3 (B5): only a damaged graph or a shot that is gone needs \u5237\u65b0 first; a trim, a moved cut, a changed picture
        // or a new place still lets the look change (its frames are what it shows)
        if (st.state === 'broken' || st.code === 'PARTS_GONE' || st.code === 'FRAMES_GONE' || st.code === 'HELPER_GONE' || st.code === 'SHOT_GONE' || st.code === 'SHARED') { var e1 = Error(st.reason || '\u8fd9\u4e2a\u8f6c\u573a\u9700\u8981\u5148\u5237\u65b0\u3002'); e1.code = 'NEEDS_REFRESH'; throw e1; }
        var c = host.containingComp, fd = c.frameDuration;
        var resize = p.durationFrames !== m.params.durationFrames || p.peak !== m.params.peak, w;
        if (resize) {
            w = synced(m) && g.DovePeakTime ? beatResize(c, m, p) : windowAt(c, p, m.cut, findLayer(c, m.aId), findLayer(c, m.bId));
            // a longer window needs frames the sequence does not have: the panel renders them first (\u5237\u65b0 with the new length)
            if (Math.round(w.t0 / fd) < m.sequence.first || Math.round(w.t1 / fd) > m.sequence.last) { var e2 = Error('\u52a0\u957f\u7684\u90e8\u5206\u8fd8\u6ca1\u6709\u753b\u9762\uff1a\u6b63\u5728\u91cd\u65b0\u6e32\u67d3\u8fd9\u4e00\u6bb5\u3002'); e2.code = 'NEEDS_FRAMES'; e2.window = [w.t0, w.t1]; throw e2; }
            p.durationFrames = w.frames;
            m.window = [w.t0, w.t1]; if (w.timing) m.timing = w.timing;
            if (w.timing && typeof w.timing.peakPercent === 'number') p.peak = Math.round(clamp(w.timing.peakPercent, 20, 80));   // where the beat ended up
            host.inPoint = Math.min(host.inPoint, w.t0); host.outPoint = w.t1 + c.frameDuration; host.inPoint = w.t0;
            extendCopies(m, w);
        }
        if (presetId) m.preset = presetId;
        if (presetName && host.name.indexOf('\u5fb7\u8299 \u00b7 ') === 0) host.name = '\u5fb7\u8299 \u00b7 ' + presetName;
        var clear = clearOf(host, m); if (clear) fitClear(clear, host);
        write(host, m, p);
        watched['$' + host.id] = {kind:'bridge', state:'ready'};
        return {layer:host, meta:m, holds:m.holds || []};
    }
    // A layer's in and out points moved together: the one that would cross the other goes second (AE rejects an in point
    // past the out point)
    function setSpan(l, a, b) { if (a >= l.outPoint) { l.outPoint = b; l.inPoint = a; } else { l.inPoint = a; l.outPoint = b; } }
    // Only the two shot precomps hold copies of the user's layers.
    function extendCopies(m, w) {
        if (m.pictureMode === 'composition' || m.pictureMode === 'sequence') {
            var out = item(m.assets.output), fd = out.frameDuration, mid = layerNamed(out, 'Dove \u00b7 \u8f6c\u573a\u753b\u9762'), first = layerNamed(out, 'Dove \u00b7 \u539f\u753b\u9996\u5e27'), last = layerNamed(out, 'Dove \u00b7 \u539f\u753b\u672b\u5e27');
            setSpan(mid, w.t0 + fd, w.t1); setSpan(first, w.t0, w.t0 + fd); setSpan(last, w.t1, w.t1 + fd);
            return;
        }
        var list = [item(m.assets.shotA), item(m.assets.shotB)], i, j, cc, l;
        for (i = 0; i < list.length; i++) {
            cc = list[i]; if (!(cc instanceof CompItem)) continue;
            for (j = 1; j <= cc.numLayers; j++) {
                l = cc.layer(j);
                try { l.inPoint = Math.min(l.inPoint, w.t0); l.outPoint = Math.max(l.outPoint, w.t1 + cc.frameDuration); } catch (ignore) {}
            }
        }
    }

    // ---------- analysis (everything adapts to the two shots) ----------
    function lum(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
    function sat(c) { var hi = Math.max(c[0], c[1], c[2]), lo = Math.min(c[0], c[1], c[2]); return hi > 0 ? (hi - lo) / hi : 0; }
    function dist(a, b) { return Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2) + Math.pow(a[2] - b[2], 2)); }
    function stats(grid, cols) {
        var n = 0, sum = 0, sq = 0, s = 0, cx = 0, cy = 0, wsum = 0, i, c, L;
        for (i = 0; i < grid.length; i++) {
            c = grid[i]; if (c[3] < 0.05) continue;
            L = lum(c); n++; sum += L; sq += L * L; s += sat(c);
            cx += ((i % cols) + 0.5) / cols * L; cy += (Math.floor(i / cols) + 0.5) / (grid.length / cols) * L; wsum += L;
        }
        var mean = n ? sum / n : 0;
        return {luma:mean, contrast:n ? Math.sqrt(Math.max(0, sq / n - mean * mean)) : 0, saturation:n ? s / n : 0,
            center:wsum > 0 ? [cx / wsum, cy / wsum] : [0.5, 0.5]};
    }
    // Where the eye goes: strong local contrast and colour, away from the frame edge. Centre and size, 0..1.
    function subject(grid, cols) {
        var rows = grid.length / cols, mean = 0, i, x, y, n = grid.length, sal = [], wx = 0, wy = 0, ws = 0;
        for (i = 0; i < n; i++) mean += lum(grid[i]) / n;
        for (y = 0; y < rows; y++) for (x = 0; x < cols; x++) {
            i = y * cols + x;
            var L = lum(grid[i]), nb = 0, cnt = 0, dxs = [-1, 1, 0, 0], dys = [0, 0, -1, 1], j;
            for (j = 0; j < 4; j++) { var xx = x + dxs[j], yy = y + dys[j]; if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue; nb += Math.abs(L - lum(grid[yy * cols + xx])); cnt++; }
            var fx0 = (x + 0.5) / cols, fy0 = (y + 0.5) / rows, edge = Math.min(1, Math.min(Math.min(fx0, 1 - fx0), Math.min(fy0, 1 - fy0)) * 5);
            var s = (0.5 * Math.abs(L - mean) + 0.7 * sat(grid[i]) + (cnt ? nb / cnt : 0)) * (0.35 + 0.65 * edge);
            sal.push(s * s);
        }
        for (y = 0; y < rows; y++) for (x = 0; x < cols; x++) { var v = sal[y * cols + x]; wx += v * (x + 0.5) / cols; wy += v * (y + 0.5) / rows; ws += v; }
        if (ws <= 0) return {x:0.5, y:0.5, size:0.3};
        var cx = wx / ws, cy = wy / ws, spread = 0;
        for (y = 0; y < rows; y++) for (x = 0; x < cols; x++) spread += sal[y * cols + x] * (Math.pow((x + 0.5) / cols - cx, 2) + Math.pow((y + 0.5) / rows - cy, 2));
        return {x:cx, y:cy, size:Math.max(0.05, Math.sqrt(spread / ws))};
    }
    function palette(grid) {
        var buckets = {}, list = [], i, c, k, b;
        for (i = 0; i < grid.length; i++) {
            c = grid[i]; if (c[3] < 0.05) continue;
            k = Math.round(c[0] * 4) + '/' + Math.round(c[1] * 4) + '/' + Math.round(c[2] * 4);
            b = buckets[k] || (buckets[k] = {w:0, c:[0, 0, 0]});
            b.w += 1; b.c[0] += c[0]; b.c[1] += c[1]; b.c[2] += c[2];
        }
        for (k in buckets) if (own(buckets, k)) { b = buckets[k]; list.push({w:b.w, c:[b.c[0] / b.w, b.c[1] / b.w, b.c[2] / b.w, 1]}); }
        list.sort(function (x, y) { return y.w - x.w; });
        return list;
    }
    function motion(g1, g2) { var d = 0, n = 0; for (var i = 0; i < g1.length && i < g2.length; i++) { d += dist(g1[i], g2[i]); n++; } return n ? d / n : 0; }
    // Speed of a time-remapped shot over [t0, t1]; null when the shot plays at constant speed.
    function remapSpeed(layer, t0, t1, n) {
        if (!layer || !layer.timeRemapEnabled) return null;
        var tr0 = layer.property('ADBE Time Remapping'), out = [], i, t, v0, v1, h = (t1 - t0) / n;
        for (i = 0; i < n; i++) { t = t0 + (i + 0.5) * h; v0 = tr0.valueAtTime(t - h / 2, false); v1 = tr0.valueAtTime(t + h / 2, false); out.push(Math.abs(v1 - v0) / h); }
        return out;
    }
    function curveFromSpeeds(speeds) {
        var total = 0, i, acc = 0, pts = [[0, 0]], n = speeds.length;
        for (i = 0; i < n; i++) total += Math.max(0.0001, speeds[i]);
        for (i = 0; i < n - 1; i++) { acc += Math.max(0.0001, speeds[i]); if ((i + 1) % Math.max(1, Math.floor(n / 6)) === 0) pts.push([(i + 1) / n, acc / total]); }
        pts.push([1, 1]);
        return cleanCurve(pts);
    }
    function warmth(c) { return c[0] - c[2] + 0.3 * (c[0] - c[1]); }
    function gridSize(c) { var cols = 12; return {cols:cols, rows:clamp(Math.round(cols * c.height / c.width), 6, 24)}; }
    // span (2.8.2): the frames the picture has, [t0, t1]; a time outside them reads the nearest frame it has, and a
    // time-remapped shot's progress curve is measured over them (the window is decided before the analysis now)
    function analyze(c, cut, base, picture, span, curveWin) {
        var cuts = CUTS, fd = c.frameDuration, A = cut.aId ? findLayer(c, cut.aId) : null, B = findLayer(c, cut.bId), COLS = 6, ROWS = 4;
        picture = picture || c;
        if (!B) throw Error('\u627e\u4e0d\u5230\u5207\u70b9\u540e\u7684\u955c\u5934\u3002');
        function at(t) { return span ? clamp(t, span[0], span[1]) : t; }
        // A's side is the composition itself just before the cut (its last frame, and five frames earlier
        // for the motion estimate): no A layer is needed, and none is required to exist (2.7.2).
        var tA = at(Math.max(0, cut.time - fd)), tB = at(Math.min(B.outPoint - fd, cut.time + 2 * fd));
        var gs = gridSize(c), probes = cuts.sampleSeries(picture, [
            [tA,COLS,ROWS], [at(Math.max(0,cut.time - 6*fd)),COLS,ROWS],
            [tB,COLS,ROWS], [at(Math.min(B.outPoint - fd,cut.time + 7*fd)),COLS,ROWS],
            [tA,gs.cols,gs.rows], [tB,gs.cols,gs.rows]]);
        var a1 = probes[0], a2 = probes[1], b1 = probes[2], b2 = probes[3], fa = probes[4], fb = probes[5];
        cuts.release();   // 2.8.1: done sampling, so the wrapper no longer keeps `picture` in use (\u91cd\u65b0\u9002\u914d may replace it next)
        var sa = stats(a1, COLS), sb = stats(b1, COLS), mA = motion(a1, a2), mB = motion(b1, b2), p = clone(base), i, j;
        var dL = sb.luma - sa.luma, contrast = (sa.contrast + sb.contrast) / 2, mot = clamp((mA + mB) / 2 * 4, 0, 1);
        var fps = 1 / fd, maxSat = Math.max(sa.saturation, sb.saturation), maxLuma = Math.max(sa.luma, sb.luma);
        p.durationFrames = clamp(Math.round(fps * (0.9 - 0.3 * mot)), 8, 48);
        p.lumaBright = dL > 0.04 ? 0 : 1;                       // the part of B that looks like A comes first
        p.mapLuma = clamp(Math.round(18 + 140 * Math.abs(dL)), 15, 60);
        p.softness = clamp(Math.round(68 - 60 * contrast), 42, 78);
        p.organic = clamp(Math.round(22 + 40 * (1 - contrast)), 18, 55);
        p.flowAngle = Math.round(Math.atan2(sb.center[1] - sa.center[1], sb.center[0] - sa.center[0] + 0.0001) * 180 / Math.PI);
        p.rgb = clamp(Math.round(10 + 30 * maxSat), 8, 30);
        p.wriggle = clamp(Math.round(12 + 18 * contrast), 10, 28);
        p.flow = clamp(Math.round(15 + 25 * mot), 12, 35);
        p.glow = maxLuma > 0.62 ? 15 : 0;
        // the lens look of edits like the reference: light edge fringes and a soft bloom
        p.lensCA = clamp(Math.round(15 + 20 * maxSat), 12, 32);
        p.bloom = clamp(Math.round(14 + 22 * maxLuma), 12, 34);
        // subjects: the window opens on A's subject, matching carries A's subject onto B's
        var subA = subject(fa, gs.cols), subB = subject(fb, gs.cols);
        p.winX = round(clamp(subA.x * 100, 15, 85), 1); p.winY = round(clamp(subA.y * 100, 15, 85), 1);
        p.matchAX = round(subA.x * 100, 1); p.matchAY = round(subA.y * 100, 1);
        p.matchBX = round(subB.x * 100, 1); p.matchBY = round(subB.y * 100, 1);
        p.matchScale = clamp(Math.round(subB.size / subA.size * 100), 60, 170);
        // A colour present in both shots leads the way when there is one.
        var pa = palette(a1), pb = palette(b1), best = null;
        for (i = 0; i < Math.min(4, pb.length); i++) for (j = 0; j < Math.min(4, pa.length); j++) {
            var s = sat(pb[i].c), d = dist(pb[i].c, pa[j].c) - 0.15 * s;
            if (s > 0.12 && (!best || d < best.d)) best = {d:d, c:pb[i].c};
        }
        if (best && best.d < 0.32) { p.bridgeColor = best.c; p.mapColor = clamp(Math.round(30 + 40 * (0.32 - best.d) / 0.32), 25, 55); }
        else { p.bridgeColor = pb.length ? pb[0].c : p.bridgeColor; p.mapColor = 0; }
        // light: near-white tinted by B's brightest colour; leak: the warmest bright colour of either shot
        var all = fa.concat(fb), hi = null, warm = null;
        for (i = 0; i < all.length; i++) {
            var cc = all[i], L = lum(cc);
            if (!hi || L > lum(hi)) hi = cc;
            if (L > 0.35 && sat(cc) > 0.25 && warmth(cc) > 0.15 && (!warm || warmth(cc) + L > warmth(warm) + lum(warm))) warm = cc;
        }
        if (hi) p.lightColor = [0.7 + 0.3 * hi[0], 0.7 + 0.3 * hi[1], 0.7 + 0.3 * hi[2], 1];
        p.leakColor = warm ? [Math.min(1, warm[0] * 1.1), warm[1] * 0.9, warm[2] * 0.7, 1] : clone(COLORS.leakColor);
        var w = curveWin ? {t0:curveWin[0], t1:curveWin[1]} : (span ? {t0:span[0], t1:span[1]} : windowAt(c, p, cut.time)), sA = remapSpeed(A, w.t0, cut.time, 6), sB = remapSpeed(B, cut.time, w.t1, 6), speeds = [];
        if (sA || sB) {
            for (i = 0; i < 6; i++) speeds.push(sA ? sA[i] : 1);
            for (i = 0; i < 6; i++) speeds.push(sB ? sB[i] : 1);
            p.curve = curveFromSpeeds(speeds);
        }
        var summary = (dL > 0.04 ? 'B \u66f4\u4eae \u00b7 \u6697\u90e8\u5148\u884c' : (dL < -0.04 ? 'B \u66f4\u6697 \u00b7 \u4eae\u90e8\u5148\u884c' : '\u4eae\u5ea6\u76f8\u8fd1 \u00b7 \u76f8\u4f3c\u5148\u878d')) +
            (p.mapColor ? ' \u00b7 \u5171\u540c\u8272\u5148\u884c' : '') + (sA || sB ? ' \u00b7 \u8ddf\u968f\u65f6\u95f4\u91cd\u6620\u5c04' : '');
        return {params:p, summary:summary, remapped:!!(sA || sB), report:{lumaA:round(sa.luma, 3), lumaB:round(sb.luma, 3), contrast:round(contrast, 3), motion:round(mot, 3),
            subjectA:[round(subA.x, 3), round(subA.y, 3), round(subA.size, 3)], subjectB:[round(subB.x, 3), round(subB.y, 3), round(subB.size, 3)]}};
    }
    // What analyze() decides from the pictures, kept with the transition (2.8.1): a card that later replaces it starts from
    // the same analysis, exactly as if applied fresh, without sampling again. The progress curve counts only when it came
    // from time remapping.
    var ANALYSED = ['durationFrames', 'lumaBright', 'mapLuma', 'softness', 'organic', 'flowAngle', 'rgb', 'wriggle', 'flow', 'glow', 'lensCA', 'bloom',
        'winX', 'winY', 'matchAX', 'matchAY', 'matchBX', 'matchBY', 'matchScale', 'bridgeColor', 'mapColor', 'lightColor', 'leakColor', 'curve'];
    function analysed(p, remapped) {
        var out = {}, i;
        for (i = 0; i < ANALYSED.length; i++) if (own(p, ANALYSED[i]) && (ANALYSED[i] !== 'curve' || remapped)) out[ANALYSED[i]] = clone(p[ANALYSED[i]]);
        return out;
    }
    // Stretches the map so the whole duration is used: samples it and sets the levels.
    function autoLevels(host) {
        if (g.DoveLive && g.DoveLive.isLive(host)) return g.DoveLive.autoLevels(host);
        var m = metadata(host), k = comps(m), p = clean(m.params);
        var lv = named(layerNamed(k.map, 'Dove \u00b7 \u5851\u5f62'), 'Dove \u62c9\u4f38');
        lv.property('ADBE Easy Levels2-0003').setValue(0); lv.property('ADBE Easy Levels2-0004').setValue(1);
        var values = [], times = [0.25, 0.5, 0.75], i, j, t, grid;
        for (i = 0; i < times.length; i++) {
            t = m.window[0] + (m.window[1] - m.window[0]) * times[i];
            grid = CUTS.sampleComp(k.map, t, 8, 5);
            for (j = 0; j < grid.length; j++) values.push(lum(grid[j]));
        }
        values.sort(function (a, b) { return a - b; });
        var lo = values[Math.floor(values.length * 0.04)], hi = values[Math.floor(values.length * 0.96)];
        if (!(hi > lo + 0.02)) { lo = 0; hi = 1; }
        p.levelsLow = round(lo * 100, 1); p.levelsHigh = round(Math.max(lo * 100 + 2, hi * 100), 1);
        write(host, m, p);
        return p;
    }
    // Normalised progress curve from any time-remapped layer.
    function curveFromRemap(layer) {
        if (!layer || !layer.timeRemapEnabled) throw Error('\u8bf7\u9009\u4e2d\u4e00\u4e2a\u5f00\u542f\u4e86\u65f6\u95f4\u91cd\u6620\u5c04\u7684\u56fe\u5c42\u3002');
        var tr0 = layer.property('ADBE Time Remapping'), n = tr0.numKeys;
        if (n < 2) throw Error('\u65f6\u95f4\u91cd\u6620\u5c04\u81f3\u5c11\u9700\u8981\u4e24\u4e2a\u5173\u952e\u5e27\u3002');
        var t0 = tr0.keyTime(1), t1 = tr0.keyTime(n), v0 = tr0.keyValue(1), v1 = tr0.keyValue(n), samples = 48, pts = [], i, t, v;
        if (Math.abs(v1 - v0) < 0.0001) throw Error('\u65f6\u95f4\u91cd\u6620\u5c04\u9996\u5c3e\u76f8\u540c\uff0c\u65e0\u6cd5\u751f\u6210\u66f2\u7ebf\u3002');
        for (i = 0; i <= samples; i++) { t = t0 + (t1 - t0) * i / samples; v = (tr0.valueAtTime(t, false) - v0) / (v1 - v0); pts.push([i / samples, v]); }
        var eps = 0.012, out = simplify(pts, eps);
        while (out.length > 10 && eps < 0.3) { eps *= 1.6; out = simplify(pts, eps); }
        return {curve:cleanCurve(out), keys:n};
    }
    function simplify(pts, eps) {
        if (pts.length < 3) return pts;
        var maxD = 0, idx = 0, a = pts[0], b = pts[pts.length - 1], i, d;
        for (i = 1; i < pts.length - 1; i++) {
            d = Math.abs((b[1] - a[1]) * pts[i][0] - (b[0] - a[0]) * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / Math.sqrt(Math.pow(b[1] - a[1], 2) + Math.pow(b[0] - a[0], 2));
            if (d > maxD) { maxD = d; idx = i; }
        }
        if (maxD <= eps) return [a, b];
        var left = simplify(pts.slice(0, idx + 1), eps), right = simplify(pts.slice(idx), eps);
        return left.slice(0, left.length - 1).concat(right);
    }

    // When the panel connects (and now and then after): transitions whose \u8272\u5f69\u5206\u79bb was written for the other engine
    // (m.engine; a 2.7.2 transition without it counts as GPU) are rewritten, so a project from another computer stops
    // rendering red here, and \u517c\u5bb9\u6a21\u5f0f gets its CPU split.
    function repairGpu(only) {
        var fixed = 0, opened = false, want = engineName(), i, j, it, l, m;
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i); if (!(it instanceof CompItem) || (only && it.id !== only.id)) continue;
            for (j = 1; j <= it.numLayers; j++) {
                try {
                    l = it.layer(j); m = metadata(l); if (!m || !m.params || !m.assets) continue;
                    if (m.struct === LIVE) {
                        // the live engine's colour split and lens fringes are GPU-only effects: switched as the renderer says
                        if (!g.DoveLive || !(m.params.rgb > 0 || m.params.lensCA > 0) || (m.renderer || 'gpu') === want) continue;
                        if (!opened) { app.beginUndoGroup('\u5fb7\u8299 \u00b7 \u9002\u914d\u6e32\u67d3\u5668'); opened = true; }
                        try { g.DoveLive.write(l, m, clean(m.params)); fixed++; } catch (eLive) {}
                        continue;
                    }
                    if (!(m.params.rgb > 0)) continue;
                    if (!(item(m.assets.mix) instanceof CompItem) || !(item(m.assets.lens) instanceof CompItem)) continue;
                    if ((m.engine || 'gpu') === want) continue;
                    if (!opened) { app.beginUndoGroup('\u5fb7\u8299 \u00b7 \u9002\u914d\u6e32\u67d3\u5668'); opened = true; }
                    try { write(l, m, clean(m.params)); fixed++; }
                    catch (eWrite) {
                        // a transition that cannot be rewritten (a damaged precomp) is marked instead of retried every minute;
                        // its own status reports what is missing
                        try { m = metadata(l) || m; m.engine = want; m.engineError = String(eWrite.message || eWrite); save(l, m); } catch (ignoreMark) {}
                    }
                } catch (ignore) {}
            }
        }
        if (opened) try { app.endUndoGroup(); } catch (ignoreEnd) {}
        return fixed;
    }
    // Helpers whose output was dragged, trimmed or reordered in AE itself follow it again (the panel asks now and then).
    // A selected output is left alone (the user may be dragging it, and an immediate refit would be what Ctrl+Z undoes
    // first); so is a locked helper.
    function repairClears(c) {
        var hosts = [], fixed = 0, opened = false, i, l, m, clear, R = g.DoveRoto;
        if (!(c instanceof CompItem)) return 0;
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i); m = metadata(l) || (R ? R.metadata(l) : null);
            if (m && m.assets && m.assets.clear) hosts.push([l, m]);
        }
        try {
            for (i = 0; i < hosts.length; i++) {
                try {
                    l = hosts[i][0]; clear = clearOf(l, hosts[i][1]); if (!clear || l.selected || clear.locked || clearFits(clear, l)) continue;
                    // Track the group's lifetime independently of whether a helper was successfully repaired.
                    if (!opened) { app.beginUndoGroup('\u5fb7\u8299 \u00b7 \u5bf9\u9f50\u8f85\u52a9\u5c42'); opened = true; }
                    fitClear(clear, l);
                    if (clearFits(clear, l)) fixed++;
                } catch (ignore) {}
            }
        } finally {
            if (opened) try { app.endUndoGroup(); } catch (ignoreEnd) {}
        }
        return fixed;
    }

    // The panel's status request only looks (2.8.1) and, since 2.8.2, costs a handful of reads per transition (no signature
    // walk any more: a 2.8.1 check took 150-300 ms each on a light comp), so every transition is counted every time. Labels
    // are set by checkAll; refreshes are the panel's (staleList, then a capture and a build for each).
    var watched = {};
    function dovePrefixed(l) { try { var t = l.comment; return typeof t === 'string' && (t.indexOf(MARK) === 0 || t.indexOf('DOVE_ROTO_V1|') === 0); } catch (e) { return false; } }
    function tendOutputs(c) {
        var R = g.DoveRoto, counts = {ready:0, stale:0, broken:0, legacy:0, legacyStale:0, roto:0, rotoStale:0, unknown:0}, i, l, m, rm, st;
        if (!(c instanceof CompItem)) return {marked:0, refreshed:[], counts:counts};
        // 2.8.2: a status costs a handful of reads per transition, so every one is looked at every time
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i); if (!dovePrefixed(l)) continue;
            try {
                m = metadata(l);
                if (m) {
                    if (m.struct !== STRUCT && m.struct !== LIVE) { counts.legacy++; counts.legacyStale++; counts.stale++; watched['$' + l.id] = {kind:'bridge', state:'stale'}; continue; }
                    if (m.struct === STRUCT) counts.legacy++;   // 2.8.2's PNG-window engine: still works, \u5237\u65b0 upgrades it
                    st = status(l,true); watched['$' + l.id] = {kind:'bridge', state:st.state};
                    if (st.state === 'ready') counts.ready++; else if (st.state === 'broken') counts.broken++; else { counts.stale++; if (m.struct === STRUCT) counts.legacyStale++; }
                    continue;
                }
                rm = R ? R.metadata(l) : null;
                if (rm && rm.role !== 'base') { counts.roto++; if (R.status(l).state !== 'ready') counts.rotoStale++; }
            } catch (ignore) {}
        }
        return {marked:0, refreshed:[], counts:counts};
    }
    // \u68c0\u67e5\u5168\u90e8 (2.7.4): every transition of the composition is examined now (the status checks, then the pixel check for
    // the ones that read ready), labelled, and reported for the panel. A picture the pixel check finds changed is marked in
    // the metadata, so it reads stale and a refresh rebuilds it like any stale transition. Roto transitions are counted and
    // labelled; their refresh stays the user's (\u91cd\u65b0\u8ba1\u7b97 in the panel).
    function checkAll(c, opts) {
        var R = g.DoveRoto, out = {items:[], ready:0, stale:0, broken:0, legacy:0, roto:0, rotoStale:0, changed:0, repaired:0}, i, l, m, rm, st, label, now;
        try { out.repaired = repairGpu(c); } catch (ignoreGpu) {}
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i);
            try {
                m = metadata(l);
                if (!m) {
                    rm = R ? R.metadata(l) : null; if (!rm) continue;
                    if (rm.role === 'base') { watched['$' + l.id] = {kind:'base', state:'ready'}; continue; }
                    st = R.status(l); out.roto++; if (st.state !== 'ready') out.rotoStale++;
                    watched['$' + l.id] = {kind:'roto', state:st.state};
                    out.items.push({id:l.id, name:l.name, kind:'roto', state:st.state, reason:st.reason || ''});
                    label = st.state === 'ready' ? 12 : 1; if (l.label !== label && !l.locked) l.label = label;
                    continue;
                }
                st = status(l);
                // what the frames show: the light fingerprint of the layers below the transition
                if (st.state === 'ready' && (m.struct === STRUCT || m.struct === LIVE) && typeof m.fingerprint === 'string') {
                    now = fingerprint(c, m.printWindow || m.window, l.index + 1, []);
                    if (now !== m.fingerprint) {
                        m.pictureStale = true; out.changed++;
                        if (!l.locked) { save(l, m); st = status(l); }
                        else st = {state:'stale', reason:'\u4e0b\u9762\u7684\u56fe\u5c42\u6216\u6548\u679c\u6539\u8fc7\u4e86\uff1a\u89e3\u9501\u540e\u70b9\u300c\u5237\u65b0\u300d\u6309\u73b0\u5728\u7684\u753b\u9762\u91cd\u65b0\u6e32\u67d3', code:'PICTURE'};
                    }
                }
                if (m.struct !== LIVE) out.legacy++;
                if (st.state === 'ready') out.ready++; else if (st.state === 'broken') out.broken++; else out.stale++;
                watched['$' + l.id] = {kind:'bridge', state:st.state};
                out.items.push({id:l.id, name:l.name, kind:'bridge', state:st.state, reason:st.reason || '', code:st.code || '', cut:m.cut, window:m.window});
                label = st.state === 'ready' ? 12 : 1; if (l.label !== label && !l.locked) l.label = label;
            } catch (ignore) {}
        }
        return out;
    }
    // The transitions \u5237\u65b0 should redo, bottom first (one stacked on another shows it in its frames, so it is redone after it): the stale
    // ones, or every one with `force`. Locked layers and copies
    // that share their picture are reported. The panel renders the frames and rebuilds them one by one (each a capture
    // and a build: AE never runs one long script for all of them).
    function staleList(c, force) {
        var out = {items:[], skipped:[]}, i, l, m, st;
        for (i = c.numLayers; i >= 1; i--) {
            l = c.layer(i); if (!dovePrefixed(l)) continue;
            m = metadata(l); if (!m) continue;
            st = status(l);
            if (st.state === 'broken') { out.skipped.push({id:l.id, name:l.name, reason:st.reason || '\u7ed3\u6784\u635f\u574f'}); continue; }
            if (!force && st.state === 'ready') continue;
            if (l.locked) { out.skipped.push({id:l.id, name:l.name, reason:'\u56fe\u5c42\u5df2\u9501\u5b9a'}); continue; }
            // a pasted copy of a live transition shares its precomp: \u5237\u65b0 makes it its own
            if (!(g.DoveLive && g.DoveLive.isLive(l)) && shared(c, l.source)) { out.skipped.push({id:l.id, name:l.name, reason:'\u590d\u5236\u51fa\u6765\u7684\u8f6c\u573a\u5171\u7528\u753b\u9762'}); continue; }
            // (3.3 R1a: what \u5237\u65b0 renders again: a \u4e1d\u6ed1 instance its whole window, any other its two stills)
            out.items.push({id:l.id, name:l.name, reason:st.reason || '', code:st.code || '', legacy:m.struct !== LIVE,
                picture:m.picture === 'sequence' ? 'sequence' : 'stills', frames:m.picture === 'sequence' && m.stills && m.stills.frames ? m.stills.frames[1] - m.stills.frames[0] + 1 : 2});
        }
        return out;
    }
    // Leftovers of transitions deleted in AE itself, never through the panel (2.7.3): snapshots, generated comps and solids
    // in Dove's own folders that no layer uses any more, then the empty folders. Bounded passes; nothing in use is touched.
    function doveFolder(it) {
        var f = null; try { f = it.parentFolder; } catch (e) {}
        return !!(f && typeof f.name === 'string' && (f.name.indexOf('\u5fb7\u8299 \u00b7 ') === 0 || f.name.indexOf('\u5fb7\u8299 Roto \u00b7 ') === 0 || f.name.indexOf('\u5fb7\u8299 \u8fd0\u955c \u00b7 ') === 0));
    }
    // A sampling probe left behind by an interrupted capture (2.8.1): its disabled text layer (the wrapper comp is
    // matched by name below). Only Dove names layers __Dove_Probe.
    function dropProbeLayers(comp, drop) {
        for (var i = comp.numLayers; i >= 1; i--) { var l = comp.layer(i); if (l.name === '__Dove_Probe' && !l.enabled) drop(l); }
    }
    // (3.3 R4) what \u6e05\u7406 may take, what it must never take, and what hello may count \u2014 one set of rules.
    // Candidates, by name, folder and mark alone (cheap): in Dove's own folders, comps named by a stamp (Dove_* / Roto_* / Cam_*: what an
    // undone Roto / \u8fd0\u955c build leaves, their prepare step being its own undo group), footage marked as a folder's asset (the stills, the
    // data sequences, Dove's solids and, since R4, the nulls the control layers ride on) and \u2014 only where no stamped comp is left in
    // the folder \u2014 a null AE named itself (\u7a7a N / Null N / \u5fb7\u8299 \u8fd0\u955c \u00b7 \u63a7\u5236: an instance built before R4, or one whose comp the user
    // deleted by hand) or one of Dove's own solids by name. Never what the user put there: their items keep their names and stay,
    // and so does the folder. A candidate goes when no layer uses it AND the protect set does not hold it: every item id a Dove
    // layer's metadata still points at (a \u8fd0\u955c rig keeps Cam_*_BG for \u5173\u5206\u5c42 while no layer uses it) and the assets of every Roto /
    // \u8fd0\u955c job between prepare and build (its RENDER is used by nothing while the model runs). The retired registries are not
    // protected: collectRetired() keeps its own books and host 'clean' runs it first.
    function stampName(n) { return /^(Dove|Roto|Cam)_[a-z0-9]+_/.test(String(n)); }
    function doveFolderName(n) { n = String(n); return n.indexOf('\u5fb7\u8299 \u00b7 ') === 0 || n.indexOf('\u5fb7\u8299 Roto \u00b7 ') === 0 || n.indexOf('\u5fb7\u8299 \u8fd0\u955c \u00b7 ') === 0; }
    function marked(it) { return typeof it.comment === 'string' && it.comment.indexOf('DOVE_ASSET_V1|') === 0; }
    function nullName(n) {
        n = String(n);
        if (n.indexOf('Null') === 0) n = n.substring(4); else if (n.charAt(0) === '\u7a7a') n = n.substring(1); else return false;
        return n === '' || /^ \d+$/.test(n);
    }
    function stampedLeft(folder) { var i, x; for (i = 1; i <= folder.numItems; i++) { x = folder.item(i); if (x instanceof CompItem && stampName(x.name)) return true; } return false; }
    // a folder still carrying retired books: a registry that parses and still lists items or caches (collectRetired closes it; an empty folder stays until then)
    function hasRegistry(f) { var r = null; try { r = retiredRegistry(f); } catch (e) { r = null; } return !!(r && r.data && (r.data.items.length > 0 || r.data.caches.length > 0)); }
    // a folder of a living instance: one of its comps is shown by a comp outside it (the user's composition, a scene)
    function aliveFolder(f) {
        var i, x, u, k;
        for (i = 1; i <= f.numItems; i++) {
            x = f.item(i); if (!(x instanceof CompItem)) continue;
            try { u = x.usedIn; for (k = 0; k < u.length; k++) if (!u[k].parentFolder || u[k].parentFolder.id !== f.id) return true; } catch (e) {}
        }
        return false;
    }
    function doveNull(it) {
        var f = null, n = String(it.name); try { f = it.parentFolder; } catch (e) { f = null; }
        return !!f && it.mainSource instanceof SolidSource && doveFolder(it) && (nullName(n) || n.indexOf('Dove \u00b7 ') === 0 || n === '\u5fb7\u8299 \u8fd0\u955c \u00b7 \u63a7\u5236') && !stampedLeft(f);
    }
    // the ids inside an assets record: positive integers under keys that hold items (seeds, sizes, frame numbers and the like are not ids)
    var NOT_ID = {seed:1, size:1, first:1, last:1, frames:1, stride:1, gain:1, count:1, fps:1, width:1, height:1, index:1, version:1, struct:1, cut:1, span:1, window:1, small:1, t0:1, t1:1, n:1, hidden:1, askedMs:1, kind:1, mode:1};
    function keepIds(v, set, depth) {
        var k;
        if (depth > 4 || v === null || v === undefined) return;
        if (typeof v === 'number') { if (v > 0 && v === Math.floor(v)) set['#' + v] = true; return; }
        if (typeof v !== 'object') return;
        for (k in v) if (v.hasOwnProperty(k) && !NOT_ID[k]) keepIds(v[k], set, depth + 1);
    }
    // a layer's Dove metadata, whichever engine wrote it; a layer that is not Dove's costs one comment read
    function doveMeta(l, strict) {
        var t = null, m = null;
        try { t = l.comment; } catch (e0) { if(strict)throw e0; return null; }
        if (typeof t !== 'string' || t.indexOf('DOVE_') !== 0) return null;
        if (t.indexOf(MARK) === 0) { try { m = metadata(l); } catch (e1) { m = null; } }
        else if (g.DoveRoto && g.DoveRoto.metadata && t.indexOf(g.DoveRoto.mark) === 0) { try { m = g.DoveRoto.metadata(l); } catch (e2) { m = null; } }
        else if (g.DoveCamera && g.DoveCamera.metadata && t.indexOf(g.DoveCamera.mark) === 0) { try { m = g.DoveCamera.metadata(l); } catch (e3) { m = null; } }
        if (strict && !m && (t.indexOf(MARK) === 0 ||
            (g.DoveRoto && g.DoveRoto.mark && t.indexOf(g.DoveRoto.mark) === 0) ||
            (g.DoveCamera && g.DoveCamera.mark && t.indexOf(g.DoveCamera.mark) === 0))) throw Error('Unreadable Dove metadata');
        return m;
    }
    // reads: {left:n} counts the layers read and stops the walk past the budget (the caller sees left < 0); null = no budget
    function protectedIds(reads, strict) {
        var set = {}, i, j, c, l, m, mods, jobs, id;
        for (i = 1; i <= app.project.numItems; i++) {
            c = app.project.item(i);
            if (!(c instanceof CompItem)) continue;
            for (j = 1; j <= c.numLayers; j++) {
                if (reads && --reads.left < 0) return set;
                l = c.layer(j); m = doveMeta(l, strict);
                if (!m) continue;
                keepIds(m.assets, set, 0);
                if (m.depth) keepIds(m.depth.assets, set, 0);
                if (m.adapter) keepIds(m.adapter.assets, set, 0);
            }
        }
        mods = [g.DoveCamera, g.DoveRoto];
        for (i = 0; i < mods.length; i++) { jobs = mods[i] ? mods[i].jobs : null; if (jobs) for (id in jobs) if (jobs.hasOwnProperty(id) && jobs[id]) keepIds(jobs[id].assets, set, 0); }
        return set;
    }
    // a candidate by name, folder and mark alone: no usedIn, no layer read. For the sweep, marked footage counts wherever it is;
    // for hello's count only once its folder has no stamped comp left (a live instance's stills and solids are not candidates)
    // or when it sits outside Dove's folders \u2014 hello may say less than \u6e05\u7406 takes, never more
    function candidate(it, exclude, sweep) {
        var f = null;
        if (exclude && exclude(it)) return false;
        if (it instanceof CompItem) return isSnapshot(it) || String(it.name).indexOf('__Dove_Probe_') === 0 || (doveFolder(it) && stampName(it.name));
        if (it instanceof FootageItem) {
            if (!marked(it)) return doveNull(it);
            if (sweep) return true;
            try { f = it.parentFolder; } catch (e) { f = null; }
            return !f || !doveFolder(it) || !stampedLeft(f);
        }
        return false;
    }
    // keep() hands out the protect set and builds it on first need: a candidate no layer uses is rare, the walk is not free
    function orphanItem(it, keep, exclude) { try { return candidate(it, exclude, true) && it.usedIn.length === 0 && !keep()['#' + it.id]; } catch (e) { return false; } }
    // hello's count: nothing is a candidate \u2192 0 without a layer read; else the protect set under a read budget (residue32's 5000 by
    // default), and past it the empty Dove folders alone \u2014 it may say less than \u6e05\u7406 takes, never more
    function orphanCount(exclude, budget) {
        var n = 0, i, it, f, cand = [], keep, alive = {}, reads = {left:typeof budget === 'number' ? budget : 5000};
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i);
            try {
                if (it instanceof FolderItem) { if (it.numItems === 0 && doveFolderName(it.name) && !hasRegistry(it)) n++; continue; }
                if (!candidate(it, exclude, false) || it.usedIn.length !== 0) continue;
                // (r3 review) a candidate inside a living instance's folder (a \u8fd0\u955c rig's BG while its layers are on) is the
                // sweep's business: hello leaves it out rather than walk the layers for it on every connect
                f = null; try { f = it.parentFolder; } catch (eF) { f = null; }
                if (f && doveFolderName(f.name)) { if (alive['#' + f.id] === undefined) alive['#' + f.id] = aliveFolder(f); if (alive['#' + f.id]) continue; }
                cand.push(it);
            } catch (ignore) {}
        }
        if (!cand.length) return n;
        keep = protectedIds(reads);
        if (reads.left < 0) return n;
        for (i = 0; i < cand.length; i++) if (!keep['#' + cand[i].id]) n++;
        return n;
    }
    // This path is invoked by the explicit Clean command. Only project
    // items that still carry their own ID and parent qualify. Do not infer
    // ownership from a name, an empty folder, or a copied comment.
    function cleanItems(approved) {
        var keep=protectedIds(null),items=[],i,j,it,data,ok,folder,removed=0;
        for (i=app.project.numItems;i>=1;i--) {
            it=app.project.item(i);
            if (!(it instanceof CompItem) && !(it instanceof FootageItem)) continue;
            try {
                if (it===app.project.activeItem || it.selected || keep['#'+it.id] || it.usedIn.length) continue;
                folder=it.parentFolder;
                if (!folder || !doveFolder(it) || hasRegistry(folder)) continue;
                ok=false;
                if (it instanceof CompItem) ok=isSnapshot(it);
                else if (marked(it)) {
                    data=json().parse(it.comment.substring('DOVE_ASSET_V1|'.length));
                    ok=data.version===1 && data.id===it.id && data.folder===folder.id;
                }
                if (ok) items.push([it.id,folder.id,it.name,it.comment]);
            } catch (uncertain) {}
        }
        if (!approved) return items;
        if (json().stringify(approved)!==json().stringify(items)) throw Error('Dove cleanup preview changed');
        for (j=0;j<items.length;j++) {
            it=item(items[j][0]);
            if (!it || it.selected || it.usedIn.length || it.comment!==items[j][3] || it.parentFolder.id!==items[j][1]) continue;
            it.remove(); removed++;
        }
        return removed;
    }
    function collectOrphans() {
        var removed = 0, opened = false, changed = true, pass, i, it, keepSet = null;
        function keep() { if (!keepSet) keepSet = protectedIds(null); return keepSet; }   // (R4) the protect set, built on first need
        function drop(x) { if (!opened) { app.beginUndoGroup('\u5fb7\u8299 \u00b7 \u6e05\u7406\u6b8b\u7559'); opened = true; } x.remove(); removed++; changed = true; }
        for (pass = 0; pass < 6 && changed; pass++) {
            changed = false;
            for (i = app.project.numItems; i >= 1; i--) {
                it = app.project.item(i);
                try {
                    if (it instanceof CompItem && pass === 0) dropProbeLayers(it, drop);
                    if (orphanItem(it, keep, null)) drop(it);   // (R4) one predicate, behind the protect set
                } catch (ignore) {}
            }
        }
        for (i = app.project.numItems; i >= 1; i--) {
            it = app.project.item(i);
            try { if (it instanceof FolderItem && it.numItems === 0 && doveFolderName(it.name) && !hasRegistry(it)) drop(it); } catch (ignore2) {}   // (R4) a folder still carrying retired books stays until collectRetired closes them
        }
        if (opened) try { app.endUndoGroup(); } catch (ignoreEnd) {}
        tidySolidsFolder();
        return removed;
    }

    g.DoveBridge = {
        version:VERSION, definitions:D, colors:COLORS, defaults:defaults, clean:clean, curve:{evaluate:evalCurve, tangents:tangents, clean:cleanCurve, simplify:simplify},
        gpu:gpu, gpuOff:gpuOff, repairGpu:repairGpu, repairClears:repairClears, tendOutputs:tendOutputs, cleanItems:cleanItems, collectOrphans:collectOrphans, orphanCount:orphanCount, shotAtCut:shotAtCut, explicitCut:explicitCut,
        checkAll:checkAll, staleList:staleList, fingerprint:fingerprint, cutFor:cutFor, timing:timing, anchorWindow:anchorWindow, beatResize:beatResize, struct:LIVE, ownStruct:STRUCT, legacy:LEGACY,
        metadata:metadata, view:view, withViews:withViews, isBridge:isBridge, params:params, status:status, create:create, build:build, update:update, rebuild:rebuild, remove:remove,
        analyze:analyze, analysed:analysed, autoLevels:autoLevels, curveFromRemap:curveFromRemap, windowAt:windowAt, save:save, gridSize:gridSize,
        // shared with the Roto module
        tools:{copyShot:copyShot, snapshot:snapshot, snapshotMatches:snapshotMatches, newComp:newComp, curveCode:curveCode, cleanCurve:cleanCurve,
            sequenceInput:sequenceInput, createClear:createClear, clearExpression:clearExpression, fitClear:fitClear, clearOf:clearOf,
            protectedIds:protectedIds, sharedOutput:shared, forkSnapshotAssets:forkSnapshotAssets, retireGraph:retireGraph, collectRetired:collectRetired, retiredCacheInUse:retiredCacheInUse,
            fx:fx, named:named, setV:setV, setE:setE, on:on, journal:J, opacity:opacity, nest:nest, solid:solid, layerNamed:layerNamed, findLayer:findLayer,
            item:item, num:num, clamp:clamp, round:round, removeUnused:removeUnused, solidsIn:solidsIn, adopt:adopt, setMatte:setMatte, timeP:timeP, purgeReplicas:purgeReplicas, tidySolidsFolder:tidySolidsFolder, replaced:replaced}
    };
})($.global.__DoveBoot || $.global);
