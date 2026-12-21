/* \u5fb7\u8299 Dove 2.8.2 \u2014 the picture of a transition window, rendered once into a PNG sequence. ES3.
   2.8.1 and earlier duplicated the whole composition for every transition (Roto Brush, Mocha and Lumetri included), so
   AE rendered each heavy layer twice in every window and recomputed the Roto propagation of the copy: the user's
   51-layer edit froze. Now the frames of the window are rendered once to PNG files and the transition is built on them.
   Two picture scopes (3.3.0, Codex's review F01/F02): \u5168\u753b\u9762 takes everything the preview shows (\u53e0\u52a0\u5c42, titles and other
   transitions included) and puts the transition over all of it; \u6240\u9009\u5c42\u7ea7\u4e0b\u65b9 takes B and what lies below it and puts the
   transition right above B (A only tells where the cut is), so what lies above B stays out of the picture and keeps
   covering the transition. Cameras and lights stay on (3D layers below need them). The plan is made once, at prepare.
   Measured in AE 26.2 (2026-10-23): saveFrameToPng returns at once and AE writes the file in the background (about
   0.1 s per frame for a light 640x360 comp), with the composition as it was at the call. So the layers are switched
   off, the frames are asked for, and the layers are switched back on in the same call; the panel waits for the files.
   A composition shown at half or quarter resolution gives smaller files, so it is set to full for the call.
   Frame files are named by their frame number in the composition (f_000123.png) and AE imports them as one numbered
   sequence. Every capture gets a folder of its own: a refresh never overwrites frames an undone or saved copy may still show. Files
   are never deleted while a project may still use them; \u6e05\u7406 removes folders no footage uses. */
(function (g) {
    var VERSION = '3.4.0', BEFORE = '\u5207\u70b9\u524d\u753b\u9762';
    var JSONX = g.DoveJSON;
    if (!JSONX) throw Error('\u5fb7\u8299\u5f15\u64ce\u5c1a\u672a\u521d\u59cb\u5316\u3002');
    // capture jobs by id, on $.global so a panel that reconnects between the steps can still finish or cancel them
    var jobs = g.DoveCaptureJobs || (g.DoveCaptureJobs = {});
    // folders of cancelled jobs AE may still be writing into (they go once it is done: settle)
    var dropped = g.DoveCaptureDropped || (g.DoveCaptureDropped = {});
    // a job nobody built for two hours was abandoned; a folder AE owes frames to but has added nothing to for three
    // minutes is not being written any more (what it wrote goes with \u6e05\u7406). While frames keep coming, it is (2.8.5 review:
    // a long Roto window on a heavy shot writes for hours; a fixed age freed its slot under it).
    var STALE_MS = 7200000, STALL_MS = 180000;
    // \u8fd0\u955c/Roto batches seen owing frames: what their folder held and when that last changed (on $.global, like the jobs)
    var batchSeen = g.DoveBatchSeen || (g.DoveBatchSeen = {});

    function json() { return JSONX; }
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function fail(message, code) { var e = Error(message); e.code = code; return e; }
    function findLayer(c, id) { for (var i = 1; i <= c.numLayers; i++) if (c.layer(i).id === id) return c.layer(i); return null; }
    function pad(n) { var s = String(n); while (s.length < 6) s = '0' + s; return s; }
    function stampId() { return 'Dove_' + (new Date()).getTime().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
    function covers(l, t, fd) { return l.inPoint <= t + fd / 2 && t < l.outPoint - fd / 2; }
    function isOverlay(l) { return !!(g.DoveStack && g.DoveStack.isFx(l)); }
    function isLightOrCamera(l) { return (typeof CameraLayer !== 'undefined' && l instanceof CameraLayer) || (typeof LightLayer !== 'undefined' && l instanceof LightLayer); }

    // ---------- where the transition goes ----------
    // B's track matte belongs to B: with AE's older rule (the matte is the layer right above) nothing may come between.
    function matteAbove(c, B) {
        try {
            if (!B.hasTrackMatte) return null;
            if (B.trackMatteLayer) return B.trackMatteLayer.index === B.index - 1 ? B.trackMatteLayer : null;
            return B.index > 1 ? c.layer(B.index - 1) : null;
        } catch (e) { return null; }
    }
    function isTransition(l) { return !!((g.DoveBridge && g.DoveBridge.isBridge(l)) || (g.DoveRoto && g.DoveRoto.isRoto(l))); }
    function isClear(l) { try { return typeof l.comment === 'string' && l.comment.indexOf('DOVE_CLEAR_V1|') === 0; } catch (e) { return false; } }
    function metaOf(l) { try { return g.DoveBridge ? g.DoveBridge.metadata(l) : null; } catch (e) { return null; } }
    // the shot a \u6240\u9009\u5c42\u7ea7\u4e0b\u65b9 transition was made for (its metadata, not its place)
    function boundaryOf(l) { var m = metaOf(l); if (!m || !m.scope || m.scope.mode !== 'layer') return null; return m.scope.boundaryId || m.bId || null; }
    // 2.8.5 (F01/F02): what a transition's stills show and where it goes, worked out once (prepare keeps it in the job, build
    // carries it out).
    //  \u6240\u9009\u5c42\u7ea7\u4e0b\u65b9 ('layer'): B and what lies below it; B's track matte right above it goes with B (AE's older rule lets
    //   nothing come between the two). A only tells where the cut is: an A lying above B stays out, so before the cut the
    //   stills show what B's range really has there (what lies below B, or nothing). The transitions made for this B before
    //   (their metadata names B) are the input a new one stacks on, with the \u53e0\u52a0\u5c42 between them; whatever lies above is left
    //   out and keeps covering the transition, which goes right above the topmost of them (or B, or its matte).
    //  \u5168\u753b\u9762 ('full'): everything the preview shows is the picture, and the transition goes over all of it.
    //  The layers being replaced or redone (`skip`, `anchorId`) are left out, and so are their successors (the transitions
    //   above them at this cut: their stills hold them); those stay above and read stale once the new one is in.
    //  above: the layer the transition goes right above (null: the bottom of the comp); cutoff: where the source begins (the
    //   layers above it are switched off for the stills in 'layer'); excluded: switched off in both scopes.
    function placement(c, cut, A, B, mode, skip, anchorId) {
        var fd = c.frameDuration, i, k, l, x, hm, top, low = null, pred = null, note = '', deps = [], succ = [], ex = [], gone = {}, old = anchorId ? findLayer(c, anchorId) : null;
        skip = skip || [];
        for (k = 0; k < skip.length; k++) gone['$' + skip[k]] = true;
        if (old) gone['$' + old.id] = true;
        for (k = 0; k <= skip.length; k++) {
            x = k < skip.length ? findLayer(c, skip[k]) : old;
            if (!x || !isTransition(x)) continue;
            for (i = x.index - 1; i >= 1; i--) {
                l = c.layer(i);
                if (gone['$' + l.id] || !isTransition(l) || !covers(l, cut, fd)) continue;
                gone['$' + l.id] = true; succ.push(l.id);
                hm = metaOf(l); if (hm && hm.assets && hm.assets.clear) gone['$' + hm.assets.clear] = true;   // a 2.8.2 one's helper
                if (!low || l.index > low.index) low = l;
            }
        }
        for (k in gone) if (own(gone, k)) ex.push(Number(k.slice(1)));
        if (mode === 'layer') {
            top = B;
            x = matteAbove(c, B); if (x) { top = x; deps.push({id:x.id, why:'matte'}); }
            if (A && A.index < B.index) note = 'A_ABOVE';
            for (i = top.index - 1; i >= 1; i--) {
                l = c.layer(i);
                if (gone['$' + l.id]) continue;
                if (isTransition(l) || isClear(l) || isOverlay(l)) {
                    if (!(l.inPoint < cut + fd / 2 && l.outPoint > cut - fd - fd / 2)) continue;   // not shown in the window
                    if (isTransition(l) && boundaryOf(l) === B.id) { top = l; pred = l; }
                    continue;
                }
                // the chain ends under a layer of the user's that shows in the window; one that adds nothing there (a null,
                // eye off, a guide, a camera or light, audio only, another time) does not end it
                if (hides(l, cut - fd, cut, fd)) break;
            }
            return {above:top, cutoff:top.index, note:note, mode:'layer', baseId:top.id, boundaryId:B.id, predecessorId:pred ? pred.id : null, excluded:ex, successors:succ, dependencies:deps};
        }
        // \u5168\u753b\u9762: right above the topmost layer of the picture. Redone under successors, it goes right under the lowest of them,
        // and what lies above that place (a \u53e0\u52a0\u5c42 or a title put on top later) stays out of the stills: it keeps applying over
        // the transition and counts once (the fingerprint starts at the same place)
        var from = low ? low.index + 1 : 1;
        for (i = from; i <= c.numLayers; i++) if (!gone['$' + c.layer(i).id]) break;
        for (k = 1; k <= c.numLayers; k++) { l = c.layer(k); if (!gone['$' + l.id] && isTransition(l) && covers(l, cut, fd)) { pred = l; break; } }
        return {above:i <= c.numLayers ? c.layer(i) : null, cutoff:from, note:'', mode:'full', baseId:null, boundaryId:null, predecessorId:pred ? pred.id : null, excluded:ex, successors:succ, dependencies:deps};
    }
    // whether a layer above the place is switched off for the picture: one that can be seen in the window. Cameras and
    // lights stay on (the 3D layers below would change without them); nulls render nothing, guides are switched off
    // wherever they are (guide() below).
    function hides(l, t0, t1, fd) {
        try {
            if (!l.enabled || isLightOrCamera(l) || l.nullLayer || l.guideLayer) return false;
            if (typeof l.hasVideo === 'boolean' && !l.hasVideo && !l.adjustmentLayer) return false;
            return l.inPoint < t1 + fd / 2 && l.outPoint > t0 - fd / 2;
        } catch (e) { return false; }
    }

    // ---------- 3.3 (deep) S2: \u5206\u955c\u5934\u5b9a\u683c ----------
    // Each of the two stills holds its own shot only: for the frame before the cut (A's) shot B is switched off as well,
    // for the frame at the cut (B's) shot A is. Only a shot that would otherwise render there is touched (it covers the
    // frame and is not already off for the stills: in \u6240\u9009\u5c42\u7ea7\u4e0b\u65b9 an A above B is out already). Rendered as before, the
    // reason recorded, when the cut has no separate shot before it (NO_A), when one shot is the other's track matte
    // (MATTE: a matte source switched off may stop matting; unverified in AE, so a matted pair is rendered as before), when
    // either is an adjustment layer (ADJUSTMENT), or when either blends with what lies below (BLEND, R1a: a blending mode
    // other than normal, or \u4fdd\u7559\u5e95\u5c42\u900f\u660e; rendered alone its still would be plain pixels, laid Normal over the live side, and
    // the blend would be lost). A parented shot keeps its parent's transform while the parent is off: no reason.
    // R1a: the two frames are the stills' frames (fa, fb): a two-frame capture's first and last, a sequence capture's
    // frames before and at the cut (spec.perShotFrames); every other frame of a window is rendered as it is.
    function matteOf(c, l) {
        try {
            if (!l.hasTrackMatte) return null;
            if (l.trackMatteLayer) return l.trackMatteLayer;
            return l.index > 1 ? c.layer(l.index - 1) : null;
        } catch (e) { return null; }
    }
    function mattes(c, m, l) { var x = matteOf(c, l); return !!x && x.id === m.id; }
    function shown(l, t, fd, off) { return !listed(off, l) && l.enabled === true && covers(l, t, fd); }
    function blended(l) { try { return l.blendingMode !== BlendingMode.NORMAL || l.preserveTransparency === true; } catch (e) { return false; } }
    function perShot(c, A, B, fa, fb, fd, off) {
        var out = {a:[], b:[], all:[], fa:fa, fb:fb, skipped:''};
        if (!A || A.id === B.id) out.skipped = 'NO_A';
        else if (mattes(c, A, B) || mattes(c, B, A)) out.skipped = 'MATTE';
        else if (A.adjustmentLayer || B.adjustmentLayer) out.skipped = 'ADJUSTMENT';
        else if (blended(A) || blended(B)) out.skipped = 'BLEND';
        else {
            if (shown(B, fa * fd, fd, off)) out.a.push({layer:B, locked:!!B.locked, off:false});
            if (shown(A, fb * fd, fd, off)) out.b.push({layer:A, locked:!!A.locked, off:false});
        }
        out.all = out.a.concat(out.b);
        return out;
    }
    // the shot switched off for one of the two still frames (none for any other frame of the window)
    function shotsAt(ps, i) { if(ps.windowSides)return i<=ps.fa?ps.a:ps.b; return i === ps.fa ? ps.a : (i === ps.fb ? ps.b : []); }
    function shots(list, on) { var k; for (k = 0; k < list.length; k++) { list[k].layer.enabled = on; list[k].off = !on; } }

    // ---------- 32 bpc ----------
    // In a 32 bpc project saveFrameToPng writes colour x 0.1 into a 16-bit PNG (room for over-white up to 10.0), whatever
    // the colour management; at 8 and 16 bpc it writes the values as they are (AE 26.2, measured 2026-10-23). An import
    // reads a PNG back as it is, so frames written at 32 bpc come back a tenth as bright. gain() undoes that on a layer:
    // Exposure +log2(10) stops with the linear light conversion bypassed gives back exactly what was rendered.
    var EXPOSURE = 'ADBE Exposure2', STOPS = 'ADBE Exposure2-0003', BYPASS = 'ADBE Exposure2-0022', GAIN_NAME = 'Dove \u8fd8\u539f\u4eae\u5ea6';
    function writeGain() { var b = 8; try { b = app.project.bitsPerChannel; } catch (e) {} return b === 32 ? 10 : 1; }
    function gain(layer, k) {
        if (!(k > 1.0001)) return null;
        var parade = layer.property('ADBE Effect Parade'), fx;
        parade.addProperty(EXPOSURE);
        fx = parade.property(parade.numProperties);   // the reference addProperty returned may not survive the next change
        fx.name = GAIN_NAME;
        fx = parade.property(parade.numProperties);
        fx.property(STOPS).setValue(Math.log(k) / Math.LN2);
        fx.property(BYPASS).setValue(1);
        return fx;
    }

    // ---------- files ----------
    // Beside the saved project, so the frames travel with it (Collect Files takes them as footage) and survive the
    // C: drive being restored on a shop PC; an unsaved project keeps them under Documents until it is saved.
    // File.name is the URI form (a project name with Chinese characters or spaces comes percent-encoded): the folder
    // beside the project takes the plain name
    function plainName(f) { var n = f.name; try { n = decodeURI(n); } catch (e) {} return n; }
    function root() {
        var pf = null; try { pf = app.project.file; } catch (e) {}
        if (pf) return {path:pf.parent.fsName + '/' + plainName(pf).replace(/\.aepx?$/i, '') + ' \u5fb7\u8299\u753b\u9762', saved:true};
        return {path:Folder.myDocuments.fsName + '/\u5fb7\u8299\u753b\u9762', saved:false};
    }
    function folderAt(path) { var f = new Folder(path); if (!f.exists && !f.create()) throw fail('\u65e0\u6cd5\u521b\u5efa\u6587\u4ef6\u5939\uff1a' + f.fsName + '\uff08\u78c1\u76d8\u6ee1\u4e86\u6216\u6ca1\u6709\u5199\u6743\u9650\uff09', 'CAPTURE_IO'); return f; }
    function frameFile(dir, index) { return dir + '/f_' + pad(index) + '.png'; }
    // a PNG AE has finished writing ends with its IEND chunk (type, then the 4-byte CRC)
    function listed(list, l) { for (var k = 0; k < list.length; k++) if (list[k].layer.id === l.id) return true; return false; }
    // a guide layer shows in the viewer, never in a render
    function guide(l, t0, t1, fd) { try { return l.enabled === true && l.guideLayer === true && l.inPoint < t1 + fd / 2 && l.outPoint > t0 - fd / 2; } catch (e) { return false; } }
    function written(path) {
        var f = new File(path), s = '';
        if (!f.exists || f.length < 68) return false;
        try { f.encoding = 'BINARY'; if (!f.open('r')) return false; f.seek(f.length - 8); s = f.read(4); } catch (e) { s = ''; }
        try { f.close(); } catch (ignore) {}
        return s === 'IEND';
    }

    // ---------- step 1: ask AE for the frames ----------
    // spec: {cut:{time, aId, bId, explicit}, mode:'full'|'layer', window:{t0, t1}, skip:[layer ids]}
    //       perShot:true (3.3 S2, \u5206\u955c\u5934\u5b9a\u683c): each of the two stills holds its own shot only (perShot() above)
    //       perShotFrames:[fa, fb] (3.3 R1a): the two still frames of a longer window (a sequence capture: the frames before and
    //       at the cut); without it the window's first and last
    function start(c, spec) {
        var fd = c.frameDuration, cut = spec.cut, A = cut.aId ? findLayer(c, cut.aId) : null, B = findLayer(c, cut.bId), mode = spec.mode === 'layer' ? 'layer' : 'full';
        if (!B) throw fail('\u627e\u4e0d\u5230\u5207\u70b9\u540e\u7684\u955c\u5934\u3002', 'NO_SHOT');
        var w = spec.window, f0 = Math.round(w.t0 / fd), f1 = Math.round(w.t1 / fd), total = Math.floor(c.duration / fd + 0.0001), i, l;
        var single = spec.single === true && !A && mode === 'full' && f1 === f0 && f0 === Math.round(cut.time/fd);
        if ((!single && f1 <= f0) || !isFinite(f0) || !isFinite(f1) || f0 < 0 || f1 > total - 1) throw fail('\u8f6c\u573a\u7a97\u53e3\u8d85\u51fa\u4e86\u5408\u6210\u3002', 'BAD_WINDOW');
        if (f1 - f0 + 1 > 600) throw fail('\u8f6c\u573a\u592a\u957f\uff08\u8d85\u8fc7 600 \u5e27\uff09\uff0c\u8bf7\u7f29\u77ed\u6548\u679c\u957f\u5ea6\u3002', 'BAD_WINDOW');
        settle();
        // 2.8.5 (F07): AE renders what it was asked for in the background and cannot be stopped; frames it still owes (a job
        // waiting for them, or one cancelled before they came) hold the one capture slot until they are written
        var owed = outstanding();
        if (owed.frames > 0) { var eb = fail('AE \u8fd8\u5728\u5199' + (owed.dropped ? '\u521a\u624d\u53d6\u6d88\u7684' : '\u4e0a\u4e00\u5f20\u5361\u7247\u7684') + '\u5b9a\u683c\u753b\u9762\uff08\u8fd8\u5dee ' + owed.frames + ' \u5f20\uff09\uff0c\u5199\u5b8c\u624d\u80fd\u5f00\u59cb\u65b0\u7684\u6e32\u67d3\u3002', 'CAPTURE_DRAINING'); eb.owed = owed; throw eb; }
        var place = placement(c, cut.time, A, B, mode, spec.skip || [], spec.anchor || null);
        // A native light over the moving shot needs placement, but no capture
        // folder, layer visibility changes, sampling, or resolution changes.
        var atCutLight = spec.atCutLight === true && !!A && mode==='full' && f1===f0+1 && f1===Math.round(cut.time/fd);
        var directLight = (single || atCutLight) && spec.directLight === true;
        var r = directLight ? {saved:false} : root(), id = stampId();
        var dir = '', reserve = null, attempts = 0;
        if (!directLight) {
            var parentDir = folderAt(r.path).fsName;
            while (attempts++ < 16) {
                reserve = new Folder(parentDir + '/' + id);
                if (!jobs[id] && !dropped[id] && !reserve.exists && !new File(reserve.fsName).exists && reserve.create()) { dir = reserve.fsName; break; }
                id = stampId();
            }
            if (!dir) throw fail('\u65e0\u6cd5\u521b\u5efa\u672c\u6b21\u753b\u9762\u76ee\u5f55\u3002', 'CAPTURE_IO');
        }
        if (dir) lease(id,dir,f0,f1);
        var asked = [], off = [], res = null, t0 = new Date().getTime(), lost = [];
        // A single flash uses the live composition throughout. The one
        // reference is read only by the small sampling grid. Pair, texture,
        // local-scope and sequence captures always stay at full resolution.
        // Preserve exact detail for small and HD sources. Limit only UHD sampling.
        var longEdge=Math.max(c.width,c.height);
        var referenceFactor=single && !directLight && longEdge>=3840 ? Math.min(8,Math.floor(longEdge/960)) : 1;
        var ps = null;   // 3.3 S2: the per-shot switches (perShot), null unless asked for
        if (!directLight) {
            try {
                for (i = 1; i < place.cutoff; i++) { l = c.layer(i); if (hides(l, w.t0, w.t1, fd)) off.push({layer:l, locked:!!l.locked}); }
                for (i = 0; i < place.excluded.length; i++) { l = findLayer(c, place.excluded[i]); if (l && l.enabled && !listed(off, l)) off.push({layer:l, locked:!!l.locked}); }
                for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (guide(l, w.t0, w.t1, fd) && !listed(off, l)) off.push({layer:l, locked:!!l.locked}); }
                if (spec.perShot === true) ps = perShot(c, A, B, spec.perShotFrames ? spec.perShotFrames[0] : f0, spec.perShotFrames ? spec.perShotFrames[1] : f1, fd, off);
                if(ps && spec.perSideWindow===true)ps.windowSides=true;
                // a locked layer cannot be switched (AE refuses any change to it): unlocked for the call, locked again after
                for (i = 0; i < off.length; i++) { if (off[i].locked) off[i].layer.locked = false; off[i].layer.enabled = false; }
                if (ps) for (i = 0; i < ps.all.length; i++) if (ps.all[i].locked) ps.all[i].layer.locked = false;
                var currentResolution = [c.resolutionFactor[0], c.resolutionFactor[1]];
                if (currentResolution[0] !== referenceFactor || currentResolution[1] !== referenceFactor) {
                    res = currentResolution;
                    c.resolutionFactor = [referenceFactor,referenceFactor];
                }
                // 2.8.5 (F06): the stills are the preview's picture: the composition's motion blur and frame blending switches stay as
                // the user has them (2.8.3 switched them on for the call when a layer asked for them)
                for (i = f0; i <= f1; i++) {
                    if (ps) shots(shotsAt(ps, i), false);   // 3.3 S2: the other shot off for this frame only
                    c.saveFrameToPng(i * fd, new File(frameFile(dir, i))); asked.push(i);
                    if (ps) shots(shotsAt(ps, i), true);
                }
            } finally {
                // 3.3 S2: a per-shot switch still off (the frame it was off for threw) goes back on; its lock comes back
                if (ps) for (i = 0; i < ps.all.length; i++) {
                    if (ps.all[i].off) try { ps.all[i].layer.enabled = true; } catch (ignorePs) { lost.push(ps.all[i].layer.name); }
                    if (ps.all[i].locked) try { ps.all[i].layer.locked = true; } catch (ignorePsLock) {}
                }
                for (i = off.length - 1; i >= 0; i--) {
                    try { off[i].layer.enabled = true; } catch (ignoreOn) { lost.push(off[i].layer.name); }
                    if (off[i].locked) try { off[i].layer.locked = true; } catch (ignoreLock) {}
                }
                if (res) try { c.resolutionFactor = res; } catch (restoreError) { lost.push('resolutionFactor'); }
            }
        }
        if (lost.length) { var e = fail('\u753b\u9762\u5df2\u6e32\u67d3\uff0c\u4f46\u6709\u56fe\u5c42\u6ca1\u80fd\u91cd\u65b0\u6253\u5f00\uff1a' + lost.join('\u3001') + '\uff0c\u8bf7\u5728 AE \u91cc\u6253\u5f00\u5b83\u7684\u773c\u775b\u3002', 'CAPTURE_RESTORE'); e.partialMutation = true; throw e; }
        var three = false;
        try { three = mode === 'layer' && !!place.above && (!!place.above.threeDLayer || (place.above.index > 1 && !!c.layer(place.above.index - 1).threeDLayer)); } catch (ignore3d) {}
        var job = {id:id, compId:c.id, compName:c.name, cut:cut.time, aId:A ? A.id : null, bId:B.id, aName:A ? A.name : BEFORE, bName:B.name, explicit:!!cut.explicit,
            edge:cut.edge || null, edgeId:cut.edgeId || null,   // 3.4: the edge that defined a located cut (cuts.jsx locateCut); none for a cut inside a shot
            mode:mode, note:place.note, threeD:three, baseId:place.baseId, dir:dir, saved:r.saved, first:f0, last:f1, fps:1 / fd, par:c.pixelAspect, gain:writeGain(), rawAlpha:'black-v1',
            directLight:directLight, atCutLight:!!(directLight&&atCutLight), referenceFactor:referenceFactor, frames:asked.length, hidden:off.length, size:[c.width, c.height], skip:place.excluded, cutoff:place.cutoff, anchor:spec.anchor || null, created:t0, askedMs:new Date().getTime() - t0,
            perShot:ps ? {a:ids(ps.a), b:ids(ps.b), skipped:ps.skipped} : null,
            plan:{mode:place.mode, boundaryId:place.boundaryId, baseId:place.baseId, aboveId:place.above ? place.above.id : null, excluded:place.excluded, successors:place.successors,
                predecessorId:place.predecessorId, dependencies:place.dependencies, hidden:ids(off)}};
        jobs[id] = job;
        return job;
    }
    function ids(list) { var out = [], k; for (k = 0; k < list.length; k++) out.push(list[k].layer.id); return out; }
    function job(id) { return own(jobs, id) ? jobs[id] : null; }
    // 2.8.5 (F07): the frames AE was asked for and has not written yet: of the jobs waiting for them, and of the cancelled
    // ones (a cancel stops what Dove does next, not what AE already computes)
    // the frames of a \u8fd0\u955c or Roto batch not written yet: AE writes them in order, so counting stops at the first one there
    function owedIn(dir, prefix, n) {
        var k, left = 0;
        for (k = n - 1; k >= 0; k--) { var s = String(k); while (s.length < 4) s = '0' + s; if (written(dir + '/' + prefix + s + '.png')) break; left++; }
        return left;
    }
    // a batch's frames count while AE still adds to its folder (2.8.5 review: one AE gave up on, or whose render comp an
    // undo took away, held every capture until AE was restarted)
    function batchOwed(key, dir, n, now, live) {
        live[key] = true;
        if (!n) return 0;
        var s = activity(dir, BATCH_FILE), b = batchSeen[key];
        if (!b || b.sig !== s) batchSeen[key] = b = {sig:s, seen:now};
        return now - b.seen < STALL_MS ? n : 0;
    }
    function outstanding() {
        var out = {frames:0, jobs:0, dropped:0, batches:0}, id, n, j, C = g.DoveCamera, R = g.DoveRoto, now = new Date().getTime(), live = {};
        if (C && C.jobs) for (id in C.jobs) if (own(C.jobs, id)) { j = C.jobs[id]; if (!j || !j.inDir || j.noMasks || !(j.frames > 0)) continue; n = batchOwed('c:' + id, j.inDir, owedIn(j.inDir, 'a_', j.frames), now, live); if (n) { out.frames += n; out.batches++; } }
        if (R && R.jobs) for (id in R.jobs) if (own(R.jobs, id)) { j = R.jobs[id]; if (!j || !j.inDir || j.reuse || !(j.frames > 0)) continue; n = batchOwed('r:' + id, j.inDir, owedIn(j.inDir, 'a_', j.frames) + owedIn(j.inDir, 'b_', j.frames), now, live); if (n) { out.frames += n; out.batches++; } }
        for (id in batchSeen) if (own(batchSeen, id) && !live[id]) delete batchSeen[id];
        for (id in jobs) if (own(jobs, id)) { n = missing(jobs[id]).length; if (n) { out.frames += n; out.jobs++; } }
        for (id in dropped) if (own(dropped, id) && writing(dropped[id], now)) { out.frames += missing(dropped[id]).length; out.dropped++; }
        return out;
    }
    function checked(c, id) {
        var j = job(id);
        if (!j) throw fail('\u8fd9\u6b21\u51c6\u5907\u7684\u753b\u9762\u5df2\u7ecf\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'JOB_GONE');
        if (j.compId !== c.id) throw fail('\u5408\u6210\u5df2\u5207\u6362\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'COMP_CHANGED');
        return j;
    }
    // every frame of the window on disk (the panel has already waited for them; this is the host's own check)
    function missing(j) {
        if (j.directLight) return [];
        var out = [], i;
        for (i = j.first; i <= j.last; i++) if (!written(frameFile(j.dir, i))) out.push(i);
        return out;
    }
    // The window as one numbered sequence in the project, conformed to the composition's frame rate. AE takes the frame
    // numbers from the names, so the footage starts at the window's first frame: comp time t is footage time t \u2212 t0.
    // Only call with a newly imported asset owned by the current transaction.
    // An AE raw capture has black-premultiplied RGB independent of project bpc.
    // Model fields and small RGB stills are not AE captures.
    function interpretNew(f, format) {
        if (format !== 'black-v1') {
            try { f.mainSource.alphaMode = AlphaMode.STRAIGHT; } catch (ignoreStraight) {}
            return;
        }
        try {
            var src = f.mainSource, key;
            if (src.hasAlpha === false) return;
            src.alphaMode = AlphaMode.PREMULTIPLIED;
            src.premulColor = [0, 0, 0];
            key = src.premulColor;
            if (src.alphaMode !== AlphaMode.PREMULTIPLIED || key[0] !== 0 || key[1] !== 0 || key[2] !== 0) throw Error('wrong matte');
        } catch (badInterpretation) {
            try { f.remove(); } catch (ignoreNew) {}
            throw fail('无法按黑底预乘读取 AE 导出的透明画面。原有图层保持不变。', 'CAPTURE_ALPHA');
        }
    }
    function importSequence(j, folder, name) {
        var lost = missing(j);
        if (lost.length) throw fail('\u8fd8\u6709 ' + lost.length + ' \u5e27\u753b\u9762\u6ca1\u6709\u5199\u5b8c\uff08AE \u5185\u5b58\u4e0d\u8db3\u65f6\u4f1a\u8fd9\u6837\uff09\uff0c\u8bf7\u7a0d\u540e\u518d\u70b9\u4e00\u6b21\u3002', 'FRAMES_MISSING');
        protect(j.id);
        var io = new ImportOptions(new File(frameFile(j.dir, j.first)));
        io.sequence = true; try { io.forceAlphabetical = false; } catch (ignoreAlpha) {}
        var f = app.project.importFile(io);
        try { f.mainSource.conformFrameRate = j.fps; } catch (ignoreRate) {}
        interpretNew(f, j.rawAlpha);
        try { if (j.par && j.size && f.width === j.size[0] && Math.abs(f.pixelAspect - j.par) > 0.0001) f.pixelAspect = j.par; } catch (ignorePar) {}
        if (folder) f.parentFolder = folder;
        if (name) f.name = name;
        var n = Math.round(f.duration * j.fps);
        if (n < j.last - j.first + 1) { try { f.remove(); } catch (ignoreRemove) {} throw fail('\u5bfc\u5165\u7684\u753b\u9762\u53ea\u6709 ' + n + ' \u5e27\uff0c\u5e94\u4e3a ' + (j.last - j.first + 1) + ' \u5e27\uff08\u5e8f\u5217\u4e2d\u95f4\u7f3a\u5e27\uff09\u3002', 'FRAMES_MISSING'); }
        try { f.comment = 'DOVE_ASSET_V1|' + json().stringify({version:1, id:f.id, folder:folder ? folder.id : 0, dir:j.dir}); } catch (ignoreMark) {}
        return {footage:f, t0:j.first / j.fps, t1:j.last / j.fps, first:j.first, last:j.last, dir:j.dir, gain:j.gain || 1};
    }
    function done(id) { protect(id); if (own(jobs, id)) delete jobs[id]; }
    // A job given up: its frames go unless footage of this project already uses the folder (a refresh into the folder
    // of a transition, for one). While AE still writes frames it was asked for the folder stays (taken away under it, AE
    // reports every file it can no longer write); it goes once they are all there (settle: the next capture, or \u6e05\u7406).
    function cancel(id, unknown) {
        var j = job(id);
        if (!j) return false;
        delete jobs[id];
        if (j.directLight) return true;
        if (unknown) delete leases['$'+id];
        else if (leases["$"+id]) leases["$"+id].cancelled=true;
        if (missing(j).length) dropped[id] = {dir:j.dir, first:j.first, last:j.last, at:new Date().getTime(), sig:activity(j.dir), seen:new Date().getTime()};
        else dropDir(j.dir);
        return true;
    }
    // every capture still waiting for its build (a panel that starts afresh has none waiting: those were abandoned)
    function cancelAll() {
        var ids = [], id, i, n = 0;
        for (id in jobs) if (own(jobs, id)) ids.push(id);
        for (i = 0; i < ids.length; i++) if (cancel(ids[i],true)) n++;
        return n;
    }
    // what AE has put into a folder so far (frame files and their bytes): unchanged for STALL_MS, AE is not writing
    var CAPTURE_FILE = /^f_\d{6}\.png$/, BATCH_FILE = /^[ab]_\d{4}\.png$/;
    function activity(dir, re) {
        var n = 0, bytes = 0, list, k;
        re = re || CAPTURE_FILE;
        try { list = new Folder(dir).getFiles(); for (k = 0; k < list.length; k++) if (list[k] instanceof File && re.test(list[k].name)) { n++; bytes += list[k].length; } } catch (e) {}
        return n + ':' + bytes;
    }
    // a cancelled job AE still writes for: its folder changed lately (it keeps the capture slot, 2.8.5 F07)
    function writing(d, now) {
        if (!missing(d).length) return false;
        var s = activity(d.dir); if (s !== d.sig) { d.sig = s; d.seen = now; }
        return now - (d.seen || d.at) < STALL_MS;
    }
    function settle(reviewOnly) {
        var now = new Date().getTime(), ids = [], id, i, d, rest;
        for (id in jobs) if (!reviewOnly && own(jobs, id) && now - jobs[id].created > STALE_MS) ids.push(id);
        for (i = 0; i < ids.length; i++) cancel(ids[i],true);
        ids = []; for (id in dropped) if (own(dropped, id)) ids.push(id);
        for (i = 0; i < ids.length; i++) {
            d = dropped[ids[i]]; rest = missing(d).length;
            if (rest && writing(d, now)) continue;
            delete dropped[ids[i]];
            if (rest) delete leases['$'+ids[i]];   // A stalled writer has an unknown outcome. A completed draft can be reviewed in Clean.
        }
    }
    // The only disk reclamation candidates are our own explicitly cancelled,
    // never attached captures. A file name, folder name or usedIn==0 cannot
    // prove a Save As sibling or an undo state no longer needs a sequence.
    var leases = {};
    var KIND_SUB = /^(mask|dist|depth|motion|sort)$/;
    function epoch() { return g.DoveRustHost ? g.DoveRustHost.epoch() : g.DoveSession; }
    function ticket(d) { return new File(d.dir + '/.dove-capture'); }
    function checkTicket(d) {
        var f = ticket(d), s = '';
        if (!f.exists || f.alias || f.length !== d.token.length || key(f.parent.fsName) !== key(d.dir)) return false;
        f.encoding = 'BINARY';
        if (!f.open('r')) return false;
        try { s = f.read(d.token.length + 1); } finally { f.close(); }
        return s === d.token;
    }
    function lease(id,dir,first,last) {
        var v = {id:id,dir:dir,first:first,last:last,epoch:epoch(),token:id+'-'+stampId()+'-'+stampId(),cancelled:false};
        var f = ticket(v);
        try {
            if (f.exists || f.alias || new Folder(f.fsName).exists) return;
            f.encoding = 'BINARY';
            if (!f.open('w')) return;
            try { f.write(v.token); } finally { f.close(); }
            if (checkTicket(v)) leases['$'+id] = v;
        } catch (noProof) {}  // capture can continue, deletion must stay disabled
    }
    function protect(id) {
        var d = leases['$'+id]; if (!d) return;
        delete leases['$'+id];
        try {
            var folder = new Folder(d.dir);
            if (d.epoch === epoch() && folder.exists && !folder.alias && !folder.parent.alias &&
                key(folder.parent.fsName) === key(root().path) && checkTicket(d)) ticket(d).remove();
        } catch (keepTicket) {}
    }
    function inspectDraft(folder,used) {
        try {
            var d=leases['$'+folder.name],files=[],bytes=0,i,f,listing,nowRoot=root();
            if (!d || !d.cancelled || !d.epoch || d.epoch!==epoch() || !nowRoot.saved ||
                !folder.exists || folder.alias || folder.parent.alias || key(nowRoot.path)!==key(folder.parent.fsName) ||
                d.dir!==folder.fsName || jobs[d.id] || dropped[d.id] || used.unknown || used[key(d.dir)] || !checkTicket(d)) return null;
            listing=folder.getFiles();
            if (listing.length!==d.last-d.first+2) return null;
            for(i=d.first;i<=d.last;i++) {
                f=new File(frameFile(d.dir,i));
                if (!f.exists || f.alias || key(f.parent.fsName)!==key(d.dir) || !written(f.fsName)) return null;
                files.push({file:f,size:f.length,modified:f.modified.getTime()});
                bytes+=f.length;
            }
            return {lease:d,folder:folder,files:files,bytes:bytes};
        } catch (uncertain) { return null; }
    }
    function discardDraft(draft) {
        var d=draft.lease,i,s,again=inspectDraft(draft.folder,usedFolders());
        if (!again || again.lease!==d || again.files.length!==draft.files.length) return false;
        for(i=0;i<again.files.length;i++){
            s=again.files[i];
            if (s.size!==draft.files[i].size || s.modified!==draft.files[i].modified || !s.file.exists || s.file.alias) return false;
        }
        delete leases['$'+d.id];
        try {
            if (!checkTicket(d)) return false;
            for(i=0;i<again.files.length;i++) {
                s=again.files[i];
                if (s.file.alias || s.file.length!==s.size || s.file.modified.getTime()!==s.modified || !s.file.remove()) return false;
            }
            return checkTicket(d) && ticket(d).remove() && draft.folder.getFiles().length===0 && draft.folder.remove();
        } catch (changed) { return false; }
    }
    function dropDir(dir) {
        try {
            var draft=inspectDraft(new Folder(dir),usedFolders());
            return draft ? discardDraft(draft) : false;
        } catch (unknown) { return false; }
    }

    // ---------- \u6e05\u7406: frame folders no footage of this project uses ----------
    function key(path) { return String(path).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); }
    function usedFolders() {
        var used = {}, i, it, f, p, id;
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i); if (!(it instanceof FootageItem)) continue;
            try {
                f = it.file || (it.mainSource && it.mainSource.file);
                if (f) { p = f.parent; used[key(p.fsName)] = true; }
                // (3.3 R2b, S4b review 2.1) a data sequence of \u4e1d\u6ed1\u6a21\u5f0f lives in <dir>/analysis/<kind>/: its capture folder is in use too
                if (f && KIND_SUB.test(p.name) && p.parent && p.parent.name === 'analysis' && p.parent.parent) used[key(p.parent.parent.fsName)] = true;
                if (it.useProxy && it.proxySource && it.proxySource.file) { p=it.proxySource.file.parent; used[key(p.fsName)]=true; }
            } catch (ignore) { used.unknown=true; }
        }
        for (id in jobs) if (own(jobs, id) && !jobs[id].directLight) used[key(jobs[id].dir)] = true;
        for (id in dropped) if (own(dropped, id)) used[key(dropped[id].dir)] = true;   // AE may still be writing into them
        return used;
    }
    function folderInUse(dir) { return !!usedFolders()[key(dir)]; }
    // Other projects in the saved project's folder: a copy made with Save As or Increment and Save still shows the frames
    // made before it, so \u6e05\u7406 names them before it deletes anything (a transition whose frames are gone redoes them on \u5237\u65b0)
    function otherProjects() {
        var pf = null, list = [], out = {count:0, names:[]}, mine, i;
        try { pf = app.project.file; } catch (e) {}
        if (!pf) return out;
        mine = key(pf.fsName);
        try { list = pf.parent.getFiles(); } catch (e2) { list = []; }
        for (i = 0; i < list.length; i++) {
            if (!(list[i] instanceof File) || !/\.aepx?$/i.test(list[i].name) || key(list[i].fsName) === mine) continue;
            out.count++; if (out.names.length < 2) out.names.push(plainName(list[i]));
        }
        return out;
    }
    function clean(dryRun,confirmed) {
        var r=root(),base=new Folder(r.path),out={folders:0,files:0,bytes:0,kept:0,failed:0,drafts:[],root:r.path,saved:r.saved,others:otherProjects()};
        if (!base.exists || base.alias) return out;
        var used=usedFolders(),list=base.getFiles(),i,draft;
        for(i=0;i<list.length;i++) {
            if (!(list[i] instanceof Folder) || !/^Dove_[a-z0-9]+$/.test(list[i].name)) continue;
            draft=inspectDraft(list[i],used);
            if (!draft) { out.kept++; continue; }
            var approved=dryRun,idx;for(idx=0;!approved && confirmed && idx<confirmed.length;idx++) if(confirmed[idx]===draft.lease.token)approved=true;
            if (!approved || (!dryRun && !discardDraft(draft))) { out.kept++; out.failed++; continue; }
            out.drafts.push(draft.lease.token);out.folders++; out.files+=draft.files.length; out.bytes+=draft.bytes;
        }
        return out;
    }

    // The host's Folder.temp can be present but have an empty fsName, e.g.
    // under a redirected, long Windows TEMP. Never join a name to an empty
    // root. Only use local session temp candidates, never a path from a card.
    function tempRoots() {
        var result = [], seen = {}, windows = false;
        function collect(raw) {
            if (typeof raw !== 'string' || /[\x00-\x1f]/.test(raw)) return;
            var path = raw.replace(/\\/g,'/').replace(/\/+$/,''), f, k;
            if (!/^(?:[A-Za-z]:\/[^\/]|\/[^\/])/.test(path) || /(?:^|\/)\.{1,2}(?:$|\/)/.test(path)) return;
            try {
                f = new Folder(path);
                if (!f.exists || !f.fsName || f.alias) return;
                k = 'p:' + (windows ? f.fsName.toLowerCase() : f.fsName);
                if (!seen[k]) { seen[k] = true; result.push(f); }
            } catch (badTempRoot) {}
        }
        function env(name) { try { collect($.getenv(name)); } catch (noEnvironment) {} }
        try { windows = /Windows/i.test($.os); } catch (noOs) {}
        if (!windows) env('TMPDIR');
        env('TMP'); env('TEMP');
        try { collect(Folder.temp.fsName); } catch (noTemp) {}
        return result;
    }

    function tempTicket(kind, token) {
        if ((kind !== 'DoveAudio' && kind !== 'DoveView') ||
            typeof token !== 'string' || !/^[0-9a-f]{32}$/.test(token)) return null;
        var roots = tempRoots(), hit = null, dir, i;
        for (i = 0; i < roots.length; i++) {
            dir = new Folder(roots[i].fsName + '/' + kind + '-' + token);
            if (!dir.exists) continue;
            if (dir.alias || !dir.fsName || hit) return null;
            hit = dir;
        }
        return hit;
    }

    g.DoveCapture = {version:VERSION, jobs:jobs, tempRoots:tempRoots, tempTicket:tempTicket, placement:placement, start:start, job:job, checked:checked, missing:missing, importSequence:importSequence, interpretNew:interpretNew,
        protect:protect, done:done, cancel:cancel, cancelAll:cancelAll, dropped:dropped, settle:settle, outstanding:outstanding, dropDir:dropDir, clean:clean, root:root, gain:gain, writeGain:writeGain, frameFile:frameFile, folderInUse:folderInUse, written:written};
})($.global.__DoveBoot || $.global);
