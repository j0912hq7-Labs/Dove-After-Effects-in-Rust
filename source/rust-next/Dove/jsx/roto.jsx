/* \u5fb7\u8299 Dove 2.4 \u2014 Roto transitions. ExtendScript (ES3).
   Where two shots overlap on the timeline (one layer above the other), the main subject of each is found and
   tracked by the PeiBaoFlow Roto helper (outside AE; on the Mac it uses Apple Vision), and the transition is
   built around those subjects:
     0 \u4e3b\u4f53\u5148\u884c  B's subject appears over A first, then B's world grows out from it
     1 \u526a\u5f71\u7a7f\u8d8a  B opens inside A's subject (its silhouette is the window) and spreads outwards
     2 \u4e3b\u4f53\u7559\u5b58  A's subject stays while the world behind it becomes B, then hands over from its outline inwards
     3 \u906e\u6321\u64e6\u9664  what A's subject sweeps across becomes B behind it (its trail), the subject itself last
   Momentum (\u52a8\u52bf\u5ef6\u7eed) carries A's final pan/rotation into B, decelerating, so a fast move does not stop dead at the cut.
   A Roto layer only adds B: B's copy shows through a matte made from the subjects' distance fields \u2014 feathered,
   turbulent, blurred along the front, with a soft fog light \u2014 so any number of them stack, over each other or
   over a transition. When nothing below would show A during the window (B is the upper shot, or a plain cut),
   the first Roto also places a base layer: A's copy held through the window, right above the upper shot.
   Two calls, because the helper runs in between: prepare() copies the shots and renders the overlap at a working
   size (or finds a sibling whose masks can be shared); build() imports the fields and wires the layer.
   The user's layers are never modified; frames are rendered from copies. */
(function (g) {
    var VERSION = '3.4.0', MARK = 'DOVE_ROTO_V1|', EDGE = 0.25, WORK = 1920, MAXF = 300, LABEL = 11, SEED = 7, BEFORE = '\u5207\u70b9\u524d\u753b\u9762';
    var BR = g.DoveBridge, CUTS = g.DoveCuts, JSONX = g.DoveJSON, CAP = g.DoveCapture;
    if (!BR || BR.version !== VERSION || !CUTS || CUTS.version !== VERSION || !JSONX || !BR.tools || !CAP || CAP.version !== VERSION) throw Error('\u5fb7\u8299\u5f15\u64ce\u5c1a\u672a\u521d\u59cb\u5316\u3002');
    var T = BR.tools, GW = 'ADBE Gradient Wipe';
    var STYLES = ['\u4e3b\u4f53\u5148\u884c', '\u526a\u5f71\u7a7f\u8d8a', '\u4e3b\u4f53\u7559\u5b58', '\u906e\u6321\u64e6\u9664'];
    // key, label, min, max, default, decimals, kind
    var D = [
        ['style','\u8fc7\u6e21\u65b9\u5f0f',0,3,0,0,'choice'],
        ['hold','\u4e3b\u4f53\u505c\u7559',10,70,35,0],
        ['feather','\u7fbd\u5316',0,100,45,0],
        ['turbulence','\u6e4d\u6d41',0,100,40,0],
        ['defocus','\u865a\u5316',0,100,50,0],
        ['glow','\u96fe\u5149',0,100,25,0],
        ['glowWidth','\u8fb9\u7f18\u5bbd\u5ea6',2,40,14,0],
        ['momentum','\u52a8\u52bf\u5ef6\u7eed',0,100,0,0],
        ['durationFrames','\u65f6\u957f',6,120,20,0],
        ['peak','\u5207\u70b9\u4f4d\u7f6e',20,80,50,0]
    ];
    var COLORS = {lightColor:[1, 0.95, 0.88, 1]};
    var DEFAULT_CURVE = [[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]];
    var jobs = g.DoveRotoJobs || (g.DoveRotoJobs = {});

    function json() { return JSONX; }
    function clone(o) { return json().parse(json().stringify(o)); }
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function pad(i) { var s = String(i); while (s.length < 4) s = '0' + s; return s; }
    function num(v) { return T.num(v); }
    function same(a, b) { return Math.abs(a - b) < 0.0001; }

    // ---------- parameters ----------
    function defaults() {
        var p = {}, i, k;
        for (i = 0; i < D.length; i++) p[D[i][0]] = D[i][4];
        for (k in COLORS) if (own(COLORS, k)) p[k] = clone(COLORS[k]);
        p.curve = clone(DEFAULT_CURVE);
        return p;
    }
    function clean(p) {
        if (!p || typeof p !== 'object' || p instanceof Array) p = {};
        var q = defaults(), i, k, v;
        for (i = 0; i < D.length; i++) {
            k = D[i][0]; v = own(p, k) ? Number(p[k]) : q[k];
            if (typeof v !== 'number' || !isFinite(v)) throw Error('\u65e0\u6548\u53c2\u6570\uff1a' + D[i][1]);
            q[k] = T.round(T.clamp(v, D[i][2], D[i][3]), D[i][5]);
        }
        for (k in COLORS) if (own(COLORS, k) && own(p, k) && p[k] instanceof Array && p[k].length >= 3) {
            q[k] = [T.clamp(Number(p[k][0]) || 0, 0, 1), T.clamp(Number(p[k][1]) || 0, 0, 1), T.clamp(Number(p[k][2]) || 0, 0, 1), 1];
        }
        q.curve = T.cleanCurve(own(p, 'curve') ? p.curve : q.curve);
        return q;
    }

    // ---------- recognition (the comment tag only) ----------
    function metadata(l) {
        try {
            if (!l || typeof l.comment !== 'string' || l.comment.indexOf(MARK) !== 0) return null;
            var m = json().parse(l.comment.substring(MARK.length));
            if (!m || m.version !== 1 || m.kind !== 'roto' || !m.assets || !m.window) return null;
            if (m.role === 'base') return m;
            if (m.params && (m.struct === 2 || m.struct === 3 || m.struct === 4)) return m;
            return null;
        } catch (e) { return null; }
    }
    function isRoto(l) { return !!metadata(l); }
    function isReveal(l) { var m = metadata(l); return !!m && m.role !== 'base'; }
    function isBase(l) { var m = metadata(l); return !!m && m.role === 'base'; }
    function save(l, m) { var text = MARK + json().stringify(m); if (l.comment !== text) l.comment = text; }
    function sameWindow(m, w) { return same(m.window[0], w[0]) && same(m.window[1], w[1]); }
    function reveals(c, w, except) {
        var out = [], i, l, m;
        for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (except && l.id === except) continue; m = metadata(l); if (m && m.role !== 'base' && sameWindow(m, w)) out.push(l); }
        return out;
    }
    function baseAt(c, w) {
        for (var i = 1; i <= c.numLayers; i++) { var l = c.layer(i), m = metadata(l); if (m && m.role === 'base' && sameWindow(m, w)) return l; }
        return null;
    }

    // ---------- where: two shots overlapping on the timeline (or a plain cut) ----------
    function overlapOf(a, b, fd) { var t0 = Math.max(a.inPoint, b.inPoint), t1 = Math.min(a.outPoint, b.outPoint) - fd; return t1 - t0 >= fd * 3 - 0.0001 ? [t0, t1] : null; }
    function outgoingFirst(x, y) {
        if (x.outPoint < y.outPoint - 0.0001) return [x, y];
        if (y.outPoint < x.outPoint - 0.0001) return [y, x];
        return x.inPoint <= y.inPoint ? [x, y] : [y, x];
    }
    function shotsAt(c, t) {
        var out = [], i, l, fd = c.frameDuration, list = CUTS.shots(c);
        for (i = 0; i < list.length; i++) { l = list[i]; if (l.inPoint <= t + fd / 2 && t < l.outPoint - fd / 2) out.push(l); }
        return out;
    }
    // The transition takes the chosen number of frames of the overlap, next to the moment the visible shot would
    // change: at the start when B is the upper shot (B appears there), at the end when A is (A ends there).
    function overlapWindow(c, A, B, p) {
        var fd = c.frameDuration, ov = overlapOf(A, B, fd);
        if (!ov) return null;
        var s0 = Math.round(ov[0] / fd), s1 = Math.round(ov[1] / fd), total = s1 - s0 + 1, n = Math.max(3, Math.min(total, Math.round(p.durationFrames)));
        if (n > MAXF) throw Error('\u8f6c\u573a\u6709 ' + n + ' \u5e27\uff0c\u592a\u957f\u4e86\uff0c\u8bf7\u7f29\u77ed\u5230 ' + MAXF + ' \u5e27\u4ee5\u5185\u3002');
        var first = B.index < A.index ? s0 : s1 - n + 1;
        return {t0:first * fd, t1:(first + n - 1) * fd, cut:(first + Math.round((n - 1) / 2)) * fd, frames:n, overlap:[s0 * fd, s1 * fd]};
    }
    function locate(c, p) {
        var fd = c.frameDuration, ids = CUTS.selection(c), pair = null, i, j, A, B, w, selected = c.selectedLayers, selectedMeta = null;
        if (!ids.length && selected.length) {
            if (selected.length === 1) {
                selectedMeta = BR.metadata ? BR.metadata(selected[0]) : null;
                selectedMeta = selectedMeta || metadata(selected[0]);
                if (!selectedMeta && g.DoveStack) selectedMeta = g.DoveStack.metadata(selected[0]);
                // Re-anchor to the output's B; its stored A only while that is still a usable shot (A never blocks, 2.7.2).
                if (selectedMeta && selectedMeta.bId) { var oldA = selectedMeta.aId ? T.findLayer(c, selectedMeta.aId) : null; ids = oldA && CUTS.isShot(oldA) ? [oldA.id, selectedMeta.bId] : [selectedMeta.bId]; }
            }
            if (!ids.length) for (i = 0; i < selected.length; i++) ids.push(selected[i].id);
        }
        var resolved = CUTS.locateCut(c, c.time, {selected:ids});
        function reject(reason, code) { var e = Error(reason); e.code = code || 'NO_CUT'; throw e; }
        // Do not drop invalid selections: that would turn the request into a search for unrelated shots.
        if (resolved.code === 'SELECTION') reject(resolved.reason, resolved.code);
        // Resolve the actual edit first. A full-span overlay must not win merely because it overlaps B.
        if (resolved.cut) {
            A = resolved.cut.aId ? T.findLayer(c, resolved.cut.aId) : null; B = T.findLayer(c, resolved.cut.bId);
            // Selection pins B's incoming edit even when the shots overlap. Never
            // change the cut to the middle of an overlap or extend into C/D.
            // A may be absent (2.7.2): the picture before the cut is then the composition itself.
            w = BR.windowAt(c, {durationFrames:p.durationFrames, peak:p.peak}, resolved.cut.time, A, B);
            return {mode:A && overlapOf(A, B, fd) ? 'overlap' : 'cut', A:A, B:B, w:w};
        }
        if (ids.length) reject(resolved.reason || '\u6240\u9009\u955c\u5934\u6ca1\u6709\u53ef\u8854\u63a5\u7684\u524d\u4e00\u6bb5\u753b\u9762\u3002', resolved.code);
        // An explicitly chosen overlapping pair remains usable even when its edges are far from the playhead.
        if (ids.length === 2) {
            A = T.findLayer(c, ids[0]); B = T.findLayer(c, ids[1]);
            if (overlapOf(A, B, fd)) pair = outgoingFirst(A, B);
        }
        if (!pair && resolved.code === 'AMBIGUOUS') reject(resolved.reason, resolved.code);
        if (!pair && ids.length < 2) {
            var here = shotsAt(c, c.time), matches = [];
            for (i = 0; i + 1 < here.length; i++) for (j = i + 1; j < here.length; j++) {
                if (ids.length === 1 && here[i].id !== ids[0] && here[j].id !== ids[0]) continue;
                if (overlapOf(here[i], here[j], fd)) matches.push(outgoingFirst(here[i], here[j]));
            }
            if (matches.length > 1) reject('\u64ad\u653e\u5934\u5904\u6709\u591a\u7ec4\u91cd\u53e0\u955c\u5934\uff0c\u8bf7\u540c\u65f6\u9009\u4e2d\u8981\u5904\u7406\u7684 A\u3001B \u4e24\u5c42\u3002\u672a\u81ea\u52a8\u9009\u62e9\u5176\u4ed6\u7247\u6bb5\u3002', 'AMBIGUOUS');
            if (matches.length === 1) pair = matches[0];
        }
        if (!pair) reject(resolved.reason || '\u672a\u627e\u5230\u9009\u4e2d\u955c\u5934\u7684\u5207\u70b9\u6216\u91cd\u53e0\u533a\u95f4\uff0c\u8bf7\u9009\u4e2d\u76ee\u6807 A\u3001B \u540e\u91cd\u8bd5\u3002', resolved.code);
        return {mode:'overlap', A:pair[0], B:pair[1], w:overlapWindow(c, pair[0], pair[1], p)};
    }
    // the same two shots again (recompute after a change, or pick another subject)
    function relocate(host, p) {
        var m = metadata(host), c = host.containingComp, A = m.aId ? T.findLayer(c, m.aId) : null, B = T.findLayer(c, m.bId);
        if (!B) throw Error('\u539f\u6765\u7684\u540e\u4e00\u4e2a\u955c\u5934\u627e\u4e0d\u5230\u4e86\uff0c\u8bf7\u91cd\u65b0\u6dfb\u52a0\u3002');
        // 3.4: made where the upper shot A ended over a running B, the two shots still give that cut (cuts.jsx edgeCut) at the
        // recorded time: it is kept. A selection would answer B's in-point, which is another place (3.3.0 planned \u91cd\u65b0\u8ba1\u7b97 there).
        var kept = A && CUTS.isShot(A) && typeof m.cut === 'number' ? CUTS.edgeCut(c, A, B) : null;
        if (kept && Math.abs(kept.time - m.cut) > c.frameDuration / 2) kept = null;
        var resolved = kept ? {cut:kept} : CUTS.locateCut(c, c.time, {selected:A && CUTS.isShot(A) ? [A.id, B.id] : [B.id]});
        if (!resolved.cut) { var failure = Error(resolved.reason); failure.code = resolved.code; throw failure; }
        A = resolved.cut.aId ? T.findLayer(c, resolved.cut.aId) : null;
        return {mode:A && overlapOf(A, B, c.frameDuration) ? 'overlap' : 'cut', A:A, B:B,
            w:BR.windowAt(c, {durationFrames:p.durationFrames, peak:p.peak}, resolved.cut.time, A, B)};
    }
    // Below the Roto layers, is A what shows during the window? Not when B is the upper shot or on a plain cut \u2014
    // unless a transition (which draws both shots) already covers the window.
    function needsBase(c, A, B, mode, w) {
        if (mode === 'overlap' && A && A.index < B.index) return false;
        for (var i = 1; i <= c.numLayers; i++) {
            var l = c.layer(i), bm = BR.metadata(l);
            if (bm && l.inPoint <= w[0] + 0.0001 && l.outPoint >= w[1] - 0.0001) return false;
        }
        return true;
    }

    // ---------- step 1: copies of the shots, and the overlap rendered at a working size ----------
    function folderAt(path) { var f = new Folder(path); if (!f.exists && !f.create()) throw Error('\u65e0\u6cd5\u521b\u5efa\u6587\u4ef6\u5939\uff1a' + f.fsName); return f; }
    function jobDirs(stamp) {
        var base;
        if (app.project.file) { var pf = app.project.file; base = pf.parent.fsName + '/' + pf.name.replace(/\.aepx?$/i, '') + ' \u5fb7\u8299Roto'; }
        else base = Folder.myDocuments.fsName + '/\u5fb7\u8299 Roto';
        folderAt(base);
        var root = folderAt(base + '/' + stamp);
        return {root:root.fsName, frames:folderAt(root.fsName + '/frames').fsName, out:folderAt(root.fsName + '/out').fsName};
    }
    function fit(layer, k, ww, wh) {
        var t = layer.property('ADBE Transform Group');
        t.property('ADBE Scale').setValue([k * 100, k * 100]); t.property('ADBE Position').setValue([ww / 2, wh / 2]);
    }
    function fieldsIntact(dir) { return new File(dir + '/afield_0000.png').exists && new File(dir + '/bfield_0000.png').exists && new File(dir + '/tfield.png').exists && new File(dir + '/amask_0000.png').exists && new File(dir + '/info.json').exists; }
    // A sibling Roto layer over the same shots, same window, with its masks on disk: its fields can be shared.
    function sibling(c, A, B, w) {
        var list = reveals(c, [w.t0, w.t1]), i, m;
        for (i = 0; i < list.length; i++) {
            m = metadata(list[i]);
            if (m.aId === (A ? A.id : null) && m.bId === B.id && (A ? T.snapshotMatches(A, m.sources[0]) : !m.sources[0]) && T.snapshotMatches(B, m.sources[1]) && m.outDir && fieldsIntact(m.outDir) && T.item(m.assets.folder) instanceof FolderItem) return m;
        }
        return null;
    }
    // 2.8.2: where the Roto transition goes and which layers its picture leaves out (the layer it recomputes, that
    // layer's helper and base). The host renders that window to PNG first (jsx/capture.jsx, as for a transition), and
    // prepare() builds on those frames: 2.8.1 copied the whole composition (Roto Brush and all) and heavy edits froze.
    function plan(c, p, host) {
        p = clean(p);
        var loc = host ? relocate(host, p) : locate(c, p), skip = [], oldMeta = host ? metadata(host) : null;
        if (host) {
            skip.push(host.id);
            if (oldMeta && oldMeta.assets.clear) {
                var oldClear = T.findLayer(c, oldMeta.assets.clear), oldControl = oldClear ? T.named(oldClear, 'Dove Output') : null;
                if (oldControl && oldControl.property(1).value === host.index) skip.push(oldClear.id);
            }
            if (oldMeta && oldMeta.assets.base) skip.push(oldMeta.assets.base);
        }
        return {mode:loc.mode, A:loc.A, B:loc.B, w:loc.w, skip:skip};
    }
    // Step 1 on the frames of plan()'s window (cap: their capture job; the panel has waited for the files): the two shot
    // pictures from the sequence, and the overlap rendered at a working size for the helper (quick: AE only reads PNGs).
    function prepare(c, p, host, cap) {
        p = clean(p);
        if (!cap || !cap.roto) throw Error('\u7f3a\u5c11 Roto \u753b\u9762\uff1a\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
        var A = cap.aId ? T.findLayer(c, cap.aId) : null, B = T.findLayer(c, cap.bId), fd = c.frameDuration;
        if (!B || (cap.aId && !A)) throw Error('\u955c\u5934\u5728\u6e32\u67d3\u753b\u9762\u65f6\u88ab\u5220\u9664\u4e86\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
        var w = {t0:cap.roto.window[0], t1:cap.roto.window[1], cut:cap.roto.cut, frames:cap.roto.frames};
        var n = Math.round((w.t1 - w.t0) / fd) + 1, stamp = 'Roto_' + (new Date()).getTime().toString(36), made = [], holds = [], i;
        if (n > MAXF) throw Error('\u8f6c\u573a\u6709 ' + n + ' \u5e27\uff0c\u592a\u957f\u4e86\uff0c\u8bf7\u7f29\u77ed\u5230 ' + MAXF + ' \u5e27\u4ee5\u5185\u3002');
        try {
            var folder = app.project.items.addFolder('\u5fb7\u8299 Roto \u00b7 ' + (A ? A.name : BEFORE) + ' \u2192 ' + B.name); made.push(folder);
            var pic = CAP.importSequence(cap, folder, stamp + '_PICTURE'); made.push(pic.footage);
            var shotB = T.newComp(folder, c, stamp + '_B'); made.push(shotB);
            T.sequenceInput(pic, shotB, w, 'B');
            var shotA = T.newComp(folder, c, stamp + '_A'); made.push(shotA);
            T.sequenceInput(pic, shotA, w, 'A');
            var job = {id:stamp, compId:c.id, mode:cap.roto.mode, window:[w.t0, w.t1], cut:w.cut, frames:n, aId:A ? A.id : null, bId:B.id, aName:A ? A.name : BEFORE, bName:B.name,
                sources:cap.sources || [A ? T.snapshot(A) : null, T.snapshot(B)], holds:holds, composite:true, skip:cap.skip || [], picture:{t0:pic.t0, first:pic.first, last:pic.last, dir:pic.dir, gain:pic.gain || 1},
                assets:{folder:folder.id, scene:null, sequence:pic.footage.id, shotA:shotA.id, shotB:shotB.id, render:null},
                size:[c.width, c.height], replace:host ? host.id : null, reuse:null};
            var k = Math.min(1, WORK / Math.max(c.width, c.height)), ww = Math.max(16, Math.round(c.width * k / 2) * 2), wh = Math.max(16, Math.round(c.height * k / 2) * 2);
            var render = app.project.items.addComp(stamp + '_RENDER', ww, wh, 1, c.duration, c.frameRate); render.parentFolder = folder; made.push(render);
            var lb = render.layers.add(shotB), la = render.layers.add(shotA);
            fit(la, k, ww, wh); fit(lb, k, ww, wh);
            CAP.gain(la, CAP.writeGain()); CAP.gain(lb, CAP.writeGain());   // a 32 bpc project writes a tenth as bright: undone first
            var dirs = jobDirs(stamp);
            // AE renders these in the background; the helper waits for each file
            lb.enabled = false;
            for (i = 0; i < n; i++) render.saveFrameToPng(w.t0 + i * fd, new File(dirs.frames + '/a_' + pad(i) + '.png'));
            la.enabled = false; lb.enabled = true;
            for (i = 0; i < n; i++) render.saveFrameToPng(w.t0 + i * fd, new File(dirs.frames + '/b_' + pad(i) + '.png'));
            job.assets.render = render.id; job.dir = dirs.root; job.inDir = dirs.frames; job.outDir = dirs.out; job.size = [ww, wh];
            jobs[stamp] = job;
            return job;
        } catch (e) {
            for (var j = made.length - 1; j >= 0; j--) try { made[j].remove(); } catch (ignore) {}
            throw e;
        }
    }
    // AE writes the frames in the background; taking away their comp or folder before it is done makes AE
    // complain about every missing file. A cancel waits (briefly) for the frames it asked for, and leaves
    // everything in place if they never come.
    function framesWritten(dir, n) {
        if (!dir) return true;
        var sides = ['a', 'b'], k, i, f;
        for (k = 0; k < 2; k++) for (i = 0; i < n; i++) { f = new File(dir + '/' + sides[k] + '_' + pad(i) + '.png'); if (!f.exists || f.length <= 0) return false; }
        return true;
    }
    function cancel(jobId) {
        var job = jobs[jobId]; if (!job) return false;
        var a = job.assets, list = [a.render, a.shotA, a.shotB, a.scene, a.sequence], i, it, t0 = new Date().getTime(), ready = !!job.reuse;
        while (!ready && new Date().getTime() - t0 < 30000) { ready = framesWritten(job.inDir, job.frames); if (!ready) $.sleep(250); }
        if (!ready) return false;
        for (i = 0; i < list.length; i++) { it = list[i] ? T.item(list[i]) : null; try { if (it) it.remove(); } catch (ignore) {} }
        it = T.item(a.folder); try { if (it instanceof FolderItem && it.numItems === 0) it.remove(); } catch (ignore2) {}
        if (!job.reuse) { dropJobFiles(job); }
        if (job.picture && job.picture.dir) try { CAP.dropDir(job.picture.dir); } catch (ignoreFrames) {}   // the window's frames, unless other footage uses them
        delete jobs[jobId];
        return true;
    }
    function clearFrames(dir) {
        if (!dir) return;
        var f = new Folder(dir), list = f.exists ? f.getFiles() : [], i;
        for (i = 0; i < list.length; i++) try { list[i].remove(); } catch (ignore) {}
        try { f.remove(); } catch (ignore2) {}
    }
    // Cached masks also back captured graphs and user-imported footage. Keep the
    // guard on cancellation too, before touching a transient job's files.
    function dirInUse(dir, exceptId) {
        var i, j, it, l, m;
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i); if (!(it instanceof CompItem)) continue;
            for (j = 1; j <= it.numLayers; j++) { l = it.layer(j); if (l.id === exceptId) continue; m = metadata(l); if (m && m.dir === dir) return true; }
        }
        return false;
    }
    function dropJobFiles(job) {
        if (!job || !job.id || jobs[job.id] !== job || job.reuse) return false;
        var dir = job.dir;
        if (typeof dir !== 'string' || new Folder(dir).name !== job.id) return false;
        if (typeof dir !== 'string' || !/\u5fb7\u8299 ?Roto[\/\\]Roto_[a-z0-9]+$/i.test(dir.replace(/[\/\\]+$/, ''))) return true;
        if (dirInUse(dir, -1) || T.retiredCacheInUse(dir) || footageUsesCache(dir)) return false;
        var root = new Folder(dir), subs = root.exists ? root.getFiles() : [], i, j, files;
        for (i = 0; i < subs.length; i++) {
            if (subs[i] instanceof Folder) { files = subs[i].getFiles(); for (j = 0; j < files.length; j++) try { files[j].remove(); } catch (ignore) {} }
            try { subs[i].remove(); } catch (ignore2) {}
        }
        try { root.remove(); } catch (ignore3) {}
        try { var parent = root.parent; if (parent && parent.getFiles().length === 0) parent.remove(); } catch (ignore4) {}
        return !root.exists;
    }
    function footageUsesCache(dir) {
        var prefix = new Folder(dir).fsName.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() + '/', i, it;
        function inside(file) { return file && typeof file.fsName === 'string' && file.fsName.replace(/\\/g, '/').toLowerCase().indexOf(prefix) === 0; }
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i); if (!(it instanceof FootageItem)) continue;
            try { if (inside(it.file) || (it.mainSource && inside(it.mainSource.file)) || (it.proxySource && inside(it.proxySource.file))) return true; } catch (ignoreFile) { return true; }
        }
        return false;
    }
    function readInfo(dir) {
        var f = new File(dir + '/info.json'); if (!f.exists) return null;
        f.encoding = 'UTF-8'; f.open('r'); var s = f.read(); f.close();
        try { return json().parse(s); } catch (e) { return null; }
    }
    function summary(info) {
        if (!info) return null;
        function side(x) { return x ? {found:!!x.found, instances:x.instances || 0, center:x.center || null, box:x.box || null} : null; }
        var mo = info.motion && info.motion.a && info.motion.b ? {size:info.motion.size, a:info.motion.a, b:info.motion.b, speed:info.motion.speed || []} : null;
        return {a:side(info.a), b:side(info.b), overlap:info.overlap || 0, ms:info.ms || 0, backend:info.backend || '', motion:mo};
    }

    // ---------- step 2: the layer ----------
    function importStill(path, folder) {
        var file = new File(path);
        if (!file.exists) throw Error('\u62a0\u56fe\u7ed3\u679c\u4e0d\u5b8c\u6574\uff1a' + file.name);
        var f = app.project.importFile(new ImportOptions(file));
        f.parentFolder = folder; return f;
    }
    // A Transform effect that carries momentum (own shutter \u2192 motion blur on the move).
    function momentumFx(layer) {
        var t = T.fx(layer, 'ADBE Geometry2', 'Dove \u52a8\u52bf');
        t.property('ADBE Geometry2-0011').setValue(1); t.property('ADBE Geometry2-0009').setValue(0); t.property('ADBE Geometry2-0010').setValue(180);
        return t;
    }
    function importSeq(path, c, folder) {
        var file = new File(path);
        if (!file.exists) throw Error('\u62a0\u56fe\u7ed3\u679c\u4e0d\u5b8c\u6574\uff1a' + file.name);
        var io = new ImportOptions(file); io.sequence = true; io.forceAlphabetical = true;
        var f = app.project.importFile(io);
        f.mainSource.conformFrameRate = c.frameRate; f.parentFolder = folder;
        return f;
    }
    // mirrored margin around a layer, so displacement and blur near the frame edge have something to sample
    function mirror(layer) { var t = T.fx(layer, 'ADBE Tile', 'Dove \u955c\u50cf'); t.property('ADBE Tile-0004').setValue(130); t.property('ADBE Tile-0005').setValue(130); t.property('ADBE Tile-0006').setValue(1); return t; }
    // Roto fields correspond to a fixed number of images. A card may provide
    // just its style on the build step. Reconstruct the length from the
    // captured job (also when reading an older, inconsistent instance).
    function capturedParams(record, values) {
        var p = clean(values), n = record && record.frames;
        if (typeof n === 'number' && isFinite(n) && n === Math.round(n) && n >= 3 && n <= MAXF) p.durationFrames = n;
        return p;
    }
    function build(c, jobId, p, presetName) {
        var job = jobs[jobId];
        if (!job) throw Error('\u8fd9\u6b21\u8bc6\u522b\u5df2\u7ecf\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
        if (job.compId !== c.id) throw Error('\u5408\u6210\u5df2\u5207\u6362\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
        p = capturedParams(job, p);
        var A = job.aId ? T.findLayer(c, job.aId) : null, B = T.findLayer(c, job.bId), a = job.assets, w = {t0:job.window[0], t1:job.window[1], cut:job.cut};
        var folder = T.item(a.folder), shotA = a.shotA ? T.item(a.shotA) : null, shotB = T.item(a.shotB), outDir = job.reuse ? job.reuse.outDir : job.outDir;
        if (!B || (job.aId && !A) || !(folder instanceof FolderItem) || !(shotB instanceof CompItem)) throw Error('\u955c\u5934\u6216\u51c6\u5907\u597d\u7684\u7d20\u6750\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
        var made = [], host = null, base = null, clearLayer = null, fd = c.frameDuration, i;
        try {
            var fa = importSeq(outDir + '/afield_0000.png', c, folder); made.push(fa);
            var fb = importSeq(outDir + '/bfield_0000.png', c, folder); made.push(fb);
            var ft = importStill(outDir + '/tfield.png', folder); made.push(ft);
            var fm = importSeq(outDir + '/amask_0000.png', c, folder); made.push(fm);
            // FIELDB: B's field, carrying the same momentum as B's copies (a wipe reads a layer's source, so the move lives in a precomp)
            var fieldB = T.newComp(folder, c, job.id + '_FIELDB'); made.push(fieldB);
            var fbl = fieldB.layers.add(fb); fbl.startTime = w.t0; fbl.audioEnabled = false;
            fbl.property('ADBE Transform Group').property('ADBE Scale').setValue([c.width / fb.width * 100, c.height / fb.height * 100]);
            momentumFx(fbl);
            // MATTE: white where B shows (luminance), black elsewhere. Wipes on the field, then mirrored edges,
            // turbulence and feather, so the front dissolves instead of cutting.
            var matte = T.newComp(folder, c, job.id + '_MATTE'); made.push(matte);
            var black = T.solid(matte, [0, 0, 0], 'Dove \u00b7 \u9ed1\u5e95', folder); made.push(black.source);
            var lfa = matte.layers.add(fa), lfb = T.nest(matte, fieldB, 'Dove \u00b7 B\u573a'), lft = matte.layers.add(ft), lfm = matte.layers.add(fm), sources = [lfa, lfb, lft, lfm];
            lfa.name = 'Dove \u00b7 A\u573a'; lft.name = 'Dove \u00b7 \u65f6\u573a'; lfm.name = 'Dove \u00b7 A\u7f69';
            lfa.startTime = w.t0; lfm.startTime = w.t0; lft.startTime = 0; lft.outPoint = c.duration;
            for (i = 0; i < sources.length; i++) { sources[i].enabled = false; sources[i].audioEnabled = false; sources[i].moveToEnd(); }
            var white = T.solid(matte, [1, 1, 1], 'Dove \u00b7 \u663e\u73b0', folder); made.push(white.source); white.moveToBeginning();
            T.fx(white, GW, 'Dove \u7559\u4e3b\u4f53'); T.fx(white, GW, 'Dove \u663e\u73b0');
            mirror(white);
            var td = T.fx(white, 'ADBE Turbulent Displace', 'Dove \u6e4d\u6d41'); td.property('ADBE Turbulent Displace-0001').setValue(4); td.property('ADBE Turbulent Displace-0005').setValue(1.5);
            td.property('ADBE Turbulent Displace-0010').setValue(SEED); td.property('ADBE Turbulent Displace-0013').setValue(1);
            T.fx(white, 'ADBE Gaussian Blur 2', 'Dove \u7fbd\u5316').property('ADBE Gaussian Blur 2-0003').setValue(1);
            // BAND: the front itself (the matte minus its blurred self), for the defocus map and the fog light.
            var band = T.newComp(folder, c, job.id + '_BAND'); made.push(band);
            T.nest(band, matte, 'Dove \u00b7 \u906e\u7f69');
            var soft = T.nest(band, matte, 'Dove \u00b7 \u67d4\u8fb9'); soft.blendingMode = BlendingMode.DIFFERENCE;
            mirror(soft);   // AE's blur darkens a layer's left and top edge unless the layer extends past the frame
            T.fx(soft, 'ADBE Gaussian Blur 2', 'Dove \u5bbd\u5ea6').property('ADBE Gaussian Blur 2-0003').setValue(1);
            // INNER: the matte shrunk from its edge (the matte times its blurred self): the sharp copy of B ends here,
            // the blurred copy underneath shows along the front. (Compound Blur would do this in one effect, but it is blocky.)
            var inner = T.newComp(folder, c, job.id + '_INNER'); made.push(inner);
            T.nest(inner, matte, 'Dove \u00b7 \u906e\u7f69');
            var shrink = T.nest(inner, matte, 'Dove \u00b7 \u5185\u7f29'); shrink.blendingMode = BlendingMode.MULTIPLY;
            mirror(shrink);
            T.fx(shrink, 'ADBE Gaussian Blur 2', 'Dove \u5bbd\u5ea6').property('ADBE Gaussian Blur 2-0003').setValue(1);
            // MIX: blurred B through the matte, sharp B through the inner matte, the fog light on top.
            var mix = T.newComp(folder, c, job.id + '_MIX'); made.push(mix);
            if (job.composite) {
                // Preserve Roto's reveal-over-A semantics inside the complete output.
                // Complementary alpha mattes with Normal blending produce a hole:
                // at M=.5, .5 OVER .5 is .75 even when both pictures are opaque.
                T.nest(mix, shotA, 'A \u00b7 \u539f\u753b\u9762');
            }
            var bsoft = T.nest(mix, shotB, 'B \u00b7 \u67d4');
            mirror(bsoft); momentumFx(bsoft);
            T.fx(bsoft, 'ADBE Gaussian Blur 2', 'Dove \u865a\u5316').property('ADBE Gaussian Blur 2-0003').setValue(1);
            var mt = T.nest(mix, matte, 'Dove \u00b7 \u906e\u7f69');
            T.setMatte(bsoft, mt, TrackMatteType.LUMA);
            var b = T.nest(mix, shotB, 'B \u00b7 \u663e\u73b0');
            mirror(b); momentumFx(b);
            var mi = T.nest(mix, inner, 'Dove \u00b7 \u5185\u906e\u7f69');
            T.setMatte(b, mi, TrackMatteType.LUMA);
            var fog = T.nest(mix, band, 'Dove \u00b7 \u96fe\u5149'); fog.blendingMode = BlendingMode.SCREEN; fog.moveToBeginning();
            T.fx(fog, 'ADBE Easy Levels2', 'Dove \u63d0\u4eae').property('ADBE Easy Levels2-0004').setValue(0.5);
            var tint = T.fx(fog, 'ADBE Tint', 'Dove \u7740\u8272'); tint.property('ADBE Tint-0001').setValue([0, 0, 0, 1]); tint.property('ADBE Tint-0003').setValue(100);
            mirror(fog);
            T.fx(fog, 'ADBE Gaussian Blur 2', 'Dove \u67d4\u5316').property('ADBE Gaussian Blur 2-0003').setValue(1);
            // the base (A held through the window) when nothing below would show A
            var wantBase = !job.composite && needsBase(c, A, B, job.mode, job.window), existing = job.composite ? null : baseAt(c, job.window);
            if (wantBase && !existing) {
                if (!A) throw Error('\u5207\u70b9\u524d\u6ca1\u6709\u53ef\u4f5c\u4e3a\u5e95\u5c42\u7684\u955c\u5934\u3002');
                if (!(shotA instanceof CompItem)) throw Error('\u7f3a\u5c11 A \u7684\u526f\u672c\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
                base = c.layers.add(shotA); base.name = '\u5fb7\u8299 Roto \u00b7 \u5e95 (A)'; base.label = LABEL;
                base.startTime = 0; base.inPoint = w.t0; base.outPoint = w.t1 + fd; base.audioEnabled = false;
                base.moveBefore(A.index < B.index ? A : B);
                T.fx(base, 'ADBE Layer Control', 'Dove A').property(1).setValue(A.index);
                T.fx(base, 'ADBE Layer Control', 'Dove B').property(1).setValue(B.index);
                var bm = {version:1, kind:'roto', role:'base', window:job.window, cut:job.cut, aId:A.id, bId:B.id, aName:A.name, bName:B.name, sources:job.sources,
                    assets:{folder:a.folder, shotA:a.shotA}, created:VERSION};
                T.setE(T.opacity(base), gate(bm));
                save(base, bm);
            } else if (!job.composite && shotA instanceof CompItem) { shotA.remove(); shotA = null; }
            // (ExtendScript reads `a ? b : c ? d : e` as `(a ? b : c) ? d : e`: nested conditionals need parentheses)
            var baseId = existing ? existing.id : (base ? base.id : null);
            // the layer in the edit, on top of the Dove layers at this cut
            var output = mix;
            if (job.composite) {
                output = T.newComp(folder, c, job.id + '_OUTPUT'); made.push(output);
                var effectPicture = T.nest(output, mix, 'Dove \u00b7 \u8f6c\u573a\u753b\u9762');
                var originalPicture;
                if (a.sequence) {
                    originalPicture = output.layers.add(T.item(a.sequence)); originalPicture.name = 'Dove \u00b7 \u539f\u753b\u9762\u7aef\u70b9';
                    originalPicture.startTime = job.picture.t0; originalPicture.audioEnabled = false; CAP.gain(originalPicture, job.picture.gain);
                } else originalPicture = T.nest(output, T.item(a.scene), 'Dove \u00b7 \u539f\u753b\u9762\u7aef\u70b9');
                var endpoint = 'time<=' + num(w.t0 + fd / 4) + '||time>=' + num(w.t1 - fd / 4);
                T.setE(T.opacity(originalPicture), '(' + endpoint + ')?100:0;');
                T.setE(T.opacity(effectPicture), '(' + endpoint + ')?0:100;');
            }
            var hadSolo = false; for (i = 1; i <= c.numLayers; i++) if (c.layer(i).solo) hadSolo = true;
            host = c.layers.add(output); host.name = '\u5fb7\u8299 Roto \u00b7 ' + (presetName || STYLES[p.style]); host.label = LABEL;
            host.startTime = 0; host.inPoint = w.t0; host.outPoint = w.t1 + fd; host.audioEnabled = false;
            // below the \u53e0\u52a0\u5c42 at the top (they apply over it), as a \u5168\u753b\u9762 transition (2.8.2: 2.8.1 put it above them)
            // 2.8.5: where the capture's plan (frozen when AE took the frames) put it; a 2.8.3 job without one is placed again
            var place = job.plan ? {above:job.plan.aboveId ? T.findLayer(c, job.plan.aboveId) : null} : CAP.placement(c, w.cut, A, B, 'full', (job.skip || []).concat([host.id]));
            if (job.plan && job.plan.aboveId && !place.above) throw Error('Roto \u5c42\u8981\u653e\u7684\u4f4d\u7f6e\u5728\u8ba1\u7b97\u671f\u95f4\u88ab\u5220\u6389\u4e86\u4e00\u5c42\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
            if (place.above) host.moveBefore(place.above); else host.moveToBeginning();
            if (hadSolo) host.solo = true;
            if (job.composite) clearLayer = T.createClear(host, job.id, folder);
            if (A) T.fx(host, 'ADBE Layer Control', 'Dove A').property(1).setValue(A.index);
            T.fx(host, 'ADBE Layer Control', 'Dove B').property(1).setValue(B.index);
            var m = {version:1, kind:'roto', role:'reveal', struct:a.sequence ? 4 : 3, composite:!!job.composite, uid:job.id, params:p, preset:'roto-' + p.style, mode:job.mode, window:job.window, cut:job.cut, frames:job.frames,
                aId:A ? A.id : null, bId:B.id, aName:A ? A.name : job.aName, bName:B.name, sources:job.sources, holds:job.holds, sceneSignature:null, picture:job.picture || null,
                assets:{folder:a.folder, scene:a.scene || null, sequence:a.sequence || null, shotA:job.composite ? a.shotA : null, clear:clearLayer ? clearLayer.id : null, output:output.id, shotB:a.shotB, mix:mix.id, matte:matte.id, band:band.id, inner:inner.id, fieldBComp:fieldB.id, fieldA:fa.id, fieldB:fb.id, fieldT:ft.id, maskA:fm.id, base:baseId}, dir:job.dir, outDir:outDir,
                info:job.reuse ? (job.reuse.info || summary(readInfo(outDir))) : summary(readInfo(outDir)), picks:job.picks || (job.reuse ? job.reuse.picks : null) || null, created:VERSION};
            write(host, m, p);
            var render = a.render ? T.item(a.render) : null; try { if (render) render.remove(); } catch (ignoreRender) {}
            clearFrames(job.inDir);
            // 2.8.1: the user's selection is left alone
            delete jobs[jobId];
            return {layer:host, meta:m, base:base};
        } catch (e) {
            if (clearLayer) try { var clearSource = clearLayer.source; clearLayer.remove(); if (!clearSource.usedIn.length) clearSource.remove(); } catch (ignoreClear) {}
            if (host) try { host.remove(); } catch (ignoreHost) {}
            if (base) try { base.remove(); } catch (ignoreBase) {}
            for (var j = made.length - 1; j >= 0; j--) try { made[j].remove(); } catch (ignoreItem) {}
            throw e;
        }
    }
    // A recompute (another subject, or the shots changed) builds afresh and then retires the old layer.
    function replace(c, old, jobId, p) {
        var om = metadata(old), name = old.name, made;
        if (jobs[jobId]) jobs[jobId].picks = jobs[jobId].picks || (om && om.picks) || null;
        made = build(c, jobId, p, name.replace(/^\u5fb7\u8299 Roto \u00b7 /, ''));
        made.layer.name = name;
        if (old.enabled === false) made.layer.enabled = false;
        T.replaced(old.id, made.layer.id);   // the user's selection follows the replacement (2.8.1)
        remove(old);
        return made;
    }

    // ---------- expressions ----------
    function softnessOf(prop, f) { return prop.hasMax && prop.maxValue > 1.5 ? f * 100 : f; }   // percent or 0..1, whichever AE uses
    function wipe(effect, mapIndex, invert, soft) {
        T.setV(effect.property('ADBE Gradient Wipe-0003'), mapIndex);
        T.setV(effect.property('ADBE Gradient Wipe-0004'), 3);                    // stretch the map to the layer
        T.setV(effect.property('ADBE Gradient Wipe-0005'), invert ? 1 : 0);
        T.setV(effect.property('ADBE Gradient Wipe-0002'), softnessOf(effect.property('ADBE Gradient Wipe-0002'), soft));
    }
    // F: B shows where the field is below it; K (\u4e3b\u4f53\u7559\u5b58): the field below K still shows A.
    function fronts(p) {
        var h = num(p.hold / 100), E = num(EDGE);
        if (p.style === 0) return 'var F=P<' + h + '?0.13:0.13+0.95*S((P-' + h + ')/(1-' + h + ')),K=0;';
        if (p.style === 1) return 'var F=-0.03+1.1*P,K=0;';
        if (p.style === 3) return 'var F=-0.02+1.1*P,K=0.5*(1-S((P-0.7)/0.3));';   // K: A's own subject (the occluder) stays until the end
        var hs = num(0.35 + 0.5 * p.hold / 100);
        return 'var hs=' + hs + ',F=(' + E + '-0.02)+(1.08-' + E + ')*S(P/(hs+0.05)),K=' + E + '*(1-S((P-hs)/(1-hs)));';
    }
    // B's copies (and B's field) start with A's final motion and come to rest: offset = \u2212(v\u00b7n/2)\u00b7(1\u2212u)\u00b2, derivative v at u=0.
    function momentum(m, p, c) {
        var mo = m.info && m.info.motion, s = p.momentum / 100, n = m.frames || 1, W = Math.max(c.width, c.height);
        if (!mo || !mo.a || s <= 0) return null;
        var k = c.width / Math.max(1, mo.size ? mo.size[0] : c.width), vx = mo.a.pan[0] * k, vy = mo.a.pan[1] * k, rot = mo.a.rot;
        var R0 = T.clamp(rot * n / 2 * s, -30, 30), VX = T.clamp(vx * n / 2 * s, -0.4 * W, 0.4 * W), VY = T.clamp(vy * n / 2 * s, -0.4 * W, 0.4 * W);
        if (Math.abs(R0) < 0.05 && Math.abs(VX) < 0.5 && Math.abs(VY) < 0.5) return null;
        var u = 'var a=' + num(m.window[0]) + ',b=' + num(m.window[1]) + ',u=Math.max(0,Math.min(1,(time-a)/(b-a))),q=(1-u)*(1-u);';
        return {rot:u + num(-R0) + '*q;', pos:u + '[' + num(c.width / 2) + '-' + num(VX) + '*q,' + num(c.height / 2) + '-' + num(VY) + '*q];'};
    }
    function writeMomentum(layer, mv, c) {
        var t = T.named(layer, 'Dove \u52a8\u52bf'); if (!t) return;
        if (mv) { T.setE(t.property('ADBE Geometry2-0007'), mv.rot); T.setE(t.property('ADBE Geometry2-0002'), mv.pos); T.on(t, true); }
        else { T.setV(t.property('ADBE Geometry2-0007'), 0); T.setV(t.property('ADBE Geometry2-0002'), [c.width / 2, c.height / 2]); T.on(t, false); }
    }
    function write(host, m, p) {
        var c = host.containingComp, W = Math.max(c.width, c.height), a = m.assets;
        var mix = T.item(a.mix), matte = T.item(a.matte), band = T.item(a.band), inner = T.item(a.inner), fieldB = T.item(a.fieldBComp);
        if (!(mix instanceof CompItem) || !(matte instanceof CompItem) || !(band instanceof CompItem) || !(inner instanceof CompItem) || !(fieldB instanceof CompItem)) throw Error('Roto \u8f6c\u573a\u7684\u9884\u5408\u6210\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u91cd\u65b0\u6dfb\u52a0\u3002');
        m.params = p;
        var w = {t0:m.window[0], t1:m.window[1]};
        var P = T.timeP(w, p) + 'function S(x){x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);}' + fronts(p);
        // MATTE
        var white = T.layerNamed(matte, 'Dove \u00b7 \u663e\u73b0'), soft = 0.02 + 0.12 * p.feather / 100;
        var showField = T.layerNamed(matte, p.style === 0 ? 'Dove \u00b7 B\u573a' : (p.style === 3 ? 'Dove \u00b7 \u65f6\u573a' : 'Dove \u00b7 A\u573a')), keepField = p.style === 3 ? T.layerNamed(matte, 'Dove \u00b7 A\u7f69') : showField;
        var keep = T.named(white, 'Dove \u7559\u4e3b\u4f53'), show = T.named(white, 'Dove \u663e\u73b0');
        wipe(keep, keepField.index, p.style === 3, soft); wipe(show, showField.index, true, soft);
        T.setE(show.property('ADBE Gradient Wipe-0001'), P + 'Math.max(0,Math.min(100,(1-F)*100));');
        T.setE(keep.property('ADBE Gradient Wipe-0001'), P + 'Math.max(0,Math.min(100,K*100));');
        T.on(keep, p.style === 2 || p.style === 3);
        var td = T.named(white, 'Dove \u6e4d\u6d41');
        T.on(td, p.turbulence > 0);
        T.setV(td.property('ADBE Turbulent Displace-0002'), W * 0.03 * p.turbulence / 100);
        T.setV(td.property('ADBE Turbulent Displace-0003'), W * 0.12);
        T.setE(td.property('ADBE Turbulent Displace-0006'), 'time*120;');
        var fe = T.named(white, 'Dove \u7fbd\u5316');
        T.on(fe, p.feather > 0);
        T.setV(fe.property('ADBE Gaussian Blur 2-0001'), W * 0.025 * p.feather / 100);
        // B never shows on the first frame: it fades in over the hold (\u4e3b\u4f53\u5148\u884c) or the first frames
        T.setE(T.opacity(white), P + (p.style === 0 ? '100*S(P/' + num(p.hold / 100) + ');' : '100*S(P/0.06);'));
        // BAND and INNER widths
        var width = W * (0.01 + 0.0025 * p.glowWidth);
        T.setV(T.named(T.layerNamed(band, 'Dove \u00b7 \u67d4\u8fb9'), 'Dove \u5bbd\u5ea6').property('ADBE Gaussian Blur 2-0001'), width);
        T.setV(T.named(T.layerNamed(inner, 'Dove \u00b7 \u5185\u7f29'), 'Dove \u5bbd\u5ea6').property('ADBE Gaussian Blur 2-0001'), width);
        // MIX: the blurred copy along the front, the fog light
        var bsoft = T.layerNamed(mix, 'B \u00b7 \u67d4'), blur = T.named(bsoft, 'Dove \u865a\u5316');
        T.on(blur, p.defocus > 0);
        T.setV(blur.property('ADBE Gaussian Blur 2-0001'), W * 0.05 * p.defocus / 100);
        // momentum on B's copies and, for the B-led style, on B's field
        var mv = momentum(m, p, c);
        writeMomentum(bsoft, mv, c); writeMomentum(T.layerNamed(mix, 'B \u00b7 \u663e\u73b0'), mv, c);
        writeMomentum(T.layerNamed(fieldB, fieldB.layer(1).name), p.style === 0 ? mv : null, c);
        var fog = T.layerNamed(mix, 'Dove \u00b7 \u96fe\u5149');
        T.on(fog, p.glow > 0);
        T.setV(T.named(fog, 'Dove \u7740\u8272').property('ADBE Tint-0002'), p.lightColor);
        T.setV(T.named(fog, 'Dove \u67d4\u5316').property('ADBE Gaussian Blur 2-0001'), W * 0.04);
        T.setE(T.opacity(fog), T.timeP(w, p) + num(p.glow) + '*Math.pow(Math.sin(Math.PI*Math.max(0,Math.min(1,P))),1.1);');
        T.setE(T.opacity(host), gate(m));
        save(host, m);
    }
    // Shows the picture while the layer sits on its window (2.7.3: a changed shot no longer hides it \u2014 the status and the
    // panel report it, and the label marks it).
    function gate(m) {
        return 'var v=0;if(Math.abs(thisLayer.inPoint-' + num(m.window[0]) + ')<0.00001&&time<' + num(m.window[1]) + '+thisComp.frameDuration-0.0001)v=100;v;';
    }

    // ---------- lifecycle ----------
    function sharedOutput(host) {
        return T.sharedOutput(host.containingComp, host.source);
    }
    function status(host) {
        var m = metadata(host); if (!m) return {state:'missing'};
        var c = host.containingComp, A = T.findLayer(c, m.aId), B = T.findLayer(c, m.bId), a = m.assets;
        if (m.role === 'base') {
            if (!(T.item(a.shotA) instanceof CompItem)) return {state:'broken', reason:'\u5e95\u5c42\u7684\u7d20\u6750\u88ab\u5220\u9664\u4e86'};
            if (!B || !T.snapshotMatches(B, m.sources[1]) || (m.sources[0] && (!A || !T.snapshotMatches(A, m.sources[0])))) return {state:'stale', reason:'\u955c\u5934\u6709\u53d8\u52a8\uff0c\u5728\u4e0a\u9762\u7684 Roto \u5c42\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d'};
            return {state:'ready'};
        }
        var mix = T.item(a.mix), fa = T.item(a.fieldA), fb = T.item(a.fieldB);
        var ft = T.item(a.fieldT), fm = T.item(a.maskA);
        if (!(mix instanceof CompItem) || !(T.item(a.matte) instanceof CompItem) || !(T.item(a.inner) instanceof CompItem) || !(T.item(a.fieldBComp) instanceof CompItem) || !(fa instanceof FootageItem) || !(fb instanceof FootageItem) || !(ft instanceof FootageItem) || !(fm instanceof FootageItem)) return {state:'broken', reason:'Roto \u7d20\u6750\u88ab\u5220\u9664\u4e86'};
        if (m.composite && a.sequence) {
            var seq = T.item(a.sequence);
            if (!(T.item(a.output) instanceof CompItem) || !(T.item(a.shotA) instanceof CompItem) || !(T.item(a.shotB) instanceof CompItem)) return {state:'broken', reason:'\u5b8c\u6574\u753b\u9762\u7d20\u6750\u7f3a\u5931\uff0c\u8bf7\u91cd\u65b0\u8ba1\u7b97'};
            if (!(seq instanceof FootageItem)) return {state:'stale', reason:'Roto \u753b\u9762\u7684\u7d20\u6750\u88ab\u5220\u9664\u4e86\uff0c\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d', code:'FRAMES_GONE'};
            try { if (seq.footageMissing) return {state:'stale', reason:'Roto \u753b\u9762\u7684\u6587\u4ef6\u627e\u4e0d\u5230\u4e86\uff0c\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d', code:'FRAMES_GONE'}; } catch (ignoreMissing) {}
        } else if (m.composite) {
            if (!(T.item(a.output) instanceof CompItem) || !(T.item(a.scene) instanceof CompItem) || !(T.item(a.shotA) instanceof CompItem) || !(T.item(a.shotB) instanceof CompItem)) return {state:'broken', reason:'\u5b8c\u6574\u753b\u9762\u7d20\u6750\u7f3a\u5931\uff0c\u8bf7\u91cd\u65b0\u8ba1\u7b97'};
            return {state:'stale', reason:'2.8.1 \u7684 Roto \u8f6c\u573a\u590d\u5236\u4e86\u6574\u4e2a\u5408\u6210\uff08\u91cd\u5de5\u7a0b\u4f1a\u5361\uff09\uff1a\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d\u5347\u7ea7\u5230 2.8.2', code:'LEGACY'};
        }
        if (sharedOutput(host)) return {state:'stale', reason:'\u590d\u5236\u7684 Roto \u8f6c\u573a\u5171\u7528\u753b\u9762\uff0c\u8bf7\u5148\u91cd\u65b0\u8ba1\u7b97\u4e3a\u72ec\u7acb\u526f\u672c'};
        if (fa.footageMissing || fb.footageMissing || ft.footageMissing || fm.footageMissing) return {state:'stale', reason:'\u62a0\u56fe\u6587\u4ef6\u627e\u4e0d\u5230\u4e86\uff0c\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d'};
        if (!B) return {state:'stale', reason:'\u955c\u5934\u5df2\u5220\u9664'};
        if (!T.snapshotMatches(B, m.sources[1]) || (m.sources[0] && (!A || !T.snapshotMatches(A, m.sources[0])))) return {state:'stale', reason:'\u955c\u5934\u6709\u53d8\u52a8\uff0c\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d'};
        if (Math.abs(host.inPoint - m.window[0]) > 0.0001) return {state:'stale', reason:'Roto \u8f6c\u573a\u88ab\u79fb\u52a8\u4e86\uff0c\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d'};
        if (m.composite) {
            var clear = T.findLayer(c, a.clear), control = clear ? T.named(clear, 'Dove Output') : null;
            if (!host.source || host.source.id !== a.output || !control || control.property(1).value !== host.index)
                return {state:'stale', reason:'\u5b8c\u6574\u753b\u9762\u6216\u8f85\u52a9\u5c42\u8fde\u63a5\u5df2\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u8ba1\u7b97'};
            // (2.8.2: no signature walk here; what the frames show is the user's to refresh)
        }
        if (a.base && !T.findLayer(c, a.base)) return {state:'stale', reason:'\u5e95\u5c42\u88ab\u5220\u9664\u4e86\uff0c\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d'};
        if (m.pictureStale) return {state:'stale', reason:'\u4e0b\u9762\u7684\u5fb7\u8299\u8f6c\u573a\u91cd\u505a\u4e86\u6216\u65b0\u52a0\u4e86\u4e00\u5c42\uff0c\u8fd9\u4e00\u5c42\u7684\u753b\u9762\u8fd8\u662f\u539f\u6765\u7684\uff1a\u70b9\u300c\u91cd\u65b0\u8ba1\u7b97\u300d', code:'PICTURE'};
        return {state:'ready'};
    }
    // a check that refuses before anything is written (2.8.5 review: coded, it reads as "nothing changed", not "unknown")
    function refusal(message, code) { var e = Error(message); e.code = code; return e; }
    function update(host, p) {
        var m = metadata(host); if (!m || m.role === 'base') throw refusal('\u8bf7\u9009\u62e9\u4e00\u4e2a\u5fb7\u8299 Roto \u8f6c\u573a\u3002', 'NOT_ROTO');
        if (sharedOutput(host)) throw refusal('\u590d\u5236\u7684 Roto \u8f6c\u573a\u5171\u7528\u753b\u9762\uff0c\u8bf7\u5148\u70b9\u51fb\u300c\u91cd\u65b0\u8ba1\u7b97\u300d\u751f\u6210\u72ec\u7acb\u526f\u672c\uff0c\u518d\u8c03\u6574\u53c2\u6570\u3002', 'SHARED_OUTPUT');
        var fixed = capturedParams(m, m.params);
        if (p && own(p, 'durationFrames') && p.durationFrames !== fixed.durationFrames)
            throw refusal('Roto \u65f6\u957f\u53d8\u5316\u540e\u9700\u8981\u91cd\u65b0\u8ba1\u7b97\u906e\u7f69\u3002\u539f\u6548\u679c\u5df2\u4fdd\u7559\u3002', 'ROTO_RECAPTURE_REQUIRED');
        p = capturedParams(m, p);
        if (T.forkSnapshotAssets(host, m)) save(host, m);
        if (p.style !== m.params.style && host.name.indexOf('\u5fb7\u8299 Roto \u00b7 ') === 0) host.name = '\u5fb7\u8299 Roto \u00b7 ' + STYLES[p.style];
        m.preset = 'roto-' + p.style;
        write(host, m, p);
        return host;
    }
    function removeBase(base) {
        var m = metadata(base); base.remove(); if (!m) return;
        T.removeUnused([m.assets.shotA], CompItem);
        sweep(T.item(m.assets.folder));
        T.tidySolidsFolder();
    }
    function remove(host) {
        var m = metadata(host); if (!m) { host.remove(); return; }
        if (m.role === 'base') { removeBase(host); return; }
        var c = host.containingComp, id = host.id, a = m.assets;
        T.retireGraph(m, host);
        T.purgeReplicas(m.uid);
        if (a.clear) {
            var clear = T.findLayer(c, a.clear);
            try {
                if (clear && T.named(clear, 'Dove Output').property(1).value === host.index) {
                    var clearSource = clear.source; clear.remove(); if (!clearSource.usedIn.length) clearSource.remove();
                }
            } catch (ignoreClear) {}
        }
        host.remove();
        // the base goes with the last Roto layer of its window
        if (a.base) { var base = T.findLayer(c, a.base); if (base && reveals(c, m.window, id).length === 0) removeBase(base); }
        T.collectRetired();
        T.tidySolidsFolder();
        // Undo, Save As and a different project can still use every mask.
        // Remove project objects here. Committed files never enter job cancellation.
    }
    // Only Dove's own items live in a Roto folder: whatever nothing uses any more can go (a layer deleted in AE
    // leaves its comps and fields behind until the next removal here).
    function sweep(folder) {
        if (!(folder instanceof FolderItem)) return;
        var pass, i, it, again = true;
        for (pass = 0; pass < 5 && again; pass++) {
            again = false;
            for (i = folder.numItems; i >= 1; i--) {
                it = folder.item(i);
                try { if ((it instanceof CompItem || it instanceof FootageItem) && it.usedIn.length === 0) { it.remove(); again = true; } } catch (ignore) {}
            }
        }
        try { if (folder.numItems === 0) folder.remove(); } catch (ignore2) {}
    }
    function params(l) { var m = metadata(l); if (!m || m.role === 'base') throw Error('\u8bf7\u9009\u62e9\u4e00\u4e2a\u5fb7\u8299 Roto \u8f6c\u573a\u3002'); return capturedParams(m, m.params); }
    // Only release the registry reference. The previous AE revision and
    // other projects are outside this project's observable use graph.
    function releaseRetiredCache(dir) {
        return typeof dir === 'string' && !dirInUse(dir,-1) && !T.retiredCacheInUse(dir) && !footageUsesCache(dir);
    }

    g.DoveRoto = {
        version:VERSION, mark:MARK, definitions:D, styles:STYLES, colors:COLORS, defaults:defaults, clean:clean, metadata:metadata,
        isRoto:isRoto, isReveal:isReveal, isBase:isBase, plan:plan, prepare:prepare, cancel:cancel, build:build, replace:replace, update:update,
        status:status, remove:remove, params:params, jobs:jobs, releaseRetiredCache:releaseRetiredCache,
        // 2.8.5: made on a picture that changed below it (a transition under it redone): reads stale until \u91cd\u65b0\u8ba1\u7b97
        markStale:function (l) { var m = metadata(l); if (!m || m.role === 'base' || m.pictureStale) return false; m.pictureStale = 'below'; save(l, m); return true; }
    };
})($.global.__DoveBoot || $.global);
