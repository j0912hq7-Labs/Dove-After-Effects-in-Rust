/* \u5fb7\u8299 Dove 3.3 S5 \u2014 the adapter: the 3.x continuous-effect writers (jsx/native-extra33.jsx, native-style32.jsx, native-particles.jsx,
   and whip / zoom ported from native.jsx) on the live engine's pictures (06 \u00a7S5). A card of theirs is a live transition (jsx/live.jsx
   builds it as any other: the two stills or the window's frames, the fingerprint, \u5237\u65b0) whose OUT comp carries one more layer, the
   effect comp <stamp>_FX. The writer populates _FX from input comps made of the transition's own pictures:
     a single-stream card  <stamp>_FX_S  the straight cut: A until the cut, B from it (the window's frames as they are for a \u4e1d\u6ed1 instance)
     a pair card           <stamp>_FX_A / <stamp>_FX_B  the two sides, each held across the cut (bridge.jsx sequenceInput's rule, 2.8.2)
     (<stamp>_A / <stamp>_B are the live engine's own big stills)
   and reads its strength E through a proxy null inside _FX (Dove Control / E) that follows the OUT comp's Dove Control: M, \u4e3b\u5f3a\u5ea6
   (0\u2013100), for the amplitude cards; the progress E for the crossing cards (cardflip, cells: a flip or a fusion goes one way). The
   writers' own progress P runs over the transition's window through the card's \u8282\u594f curve. No clone of the user's composition, no
   intent, no token (02 \u00a72): what the live engine owns (window, peak, envelope, stills, refresh, delete) stays its own; the adapter
   adds `m.adapter` to the instance's metadata and its comps to `m.assets.extra` (and the window footage to `m.assets.seq`).
   The effect comp is built for one OUT comp, one window and one curve (m.adapter.out / key): after the live engine's update, sync
   builds it anew when a writer parameter, the window, the \u8282\u594f curve or the OUT comp changed (a pasted copy's revision gets one of
   its own; the old comp stays with whoever still shows it). ES3. */
(function (g) {
    var J = g.DoveJSON, BR = g.DoveBridge, T = BR.tools, CAP = g.DoveCapture, CONTROL = 'Dove Control', FX_NAME = '\u5fb7\u8299 \u00b7 \u7279\u6548', POST = 'Dove \u00b7 \u540e\u671f';
    function fail(message, code) { var e = Error(message); e.code = code; return e; }
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function finite(v) { return typeof v === 'number' && isFinite(v); }
    function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
    function round(v, d) { var s = Math.pow(10, d); return Math.round(v * s) / s; }
    function item(id) { return id ? T.item(id) : null; }
    function tr(l, k) { return l.property('ADBE Transform Group').property(k); }
    function merge(into, over) { var k; if (over) for (k in over) if (own(over, k)) into[k] = over[k]; return into; }
    // the writers' hooks (native.jsx's set / expression / effect, 3.x)
    function setValue(p, v) { p.setValue(v); }
    function setExpression(p, s) { p.expression = s; p.expressionEnabled = true; if (p.expressionError) throw fail('\u8868\u8fbe\u5f0f\u65e0\u6cd5\u5199\u5165\uff1a' + String(p.expressionError), 'EXPRESSION_ERROR'); }
    function addEffect(l, match, name) { var f = l.property('ADBE Effect Parade').addProperty(match); f.name = name; return f; }

    // ---------- the cards ----------
    // a def: [key, label, min, max, default, digits, kind] \u2014 kind 'dir': an angle the panel shows as the eight arrows, 'axis': \u6a2a / \u7ad6,
    // 'guide': \u6e10\u53d8\u64e6\u9664's three guides (\u7ebf\u6027 / \u4eae\u5ea6 / \u8f6e\u5ed3)
    var OWN = {
        whip:{name:'\u5feb\u95e8\u7529\u955c', hint:'\u6574\u5e45\u753b\u9762\u731b\u7529\u8fc7\u5207\u70b9\uff0c\u5e26\u5feb\u95e8\u62d6\u5f71', defs:[['shift', '\u7529\u52a8\u5e45\u5ea6', 0, 100, 60, 0, ''], ['angle', '\u7529\u52a8\u65b9\u5411', -180, 180, 0, 0, 'dir']]},
        zoom:{name:'\u6307\u6570\u7a7f\u8d8a', hint:'\u63a8\u8fdb\u7a7f\u8fc7\u5207\u70b9\uff0c\u518d\u4ece\u653e\u5927\u5904\u9000\u56de\uff08\u53ea\u8ddf\u4e3b\u5f3a\u5ea6\uff0c\u4e0d\u8ddf\u8282\u594f\u66f2\u7ebf\uff09', defs:[['zoom', '\u7a7f\u8d8a\u6df1\u5ea6', 0, 200, 50, 0, '']]}
    };
    var ORDER = ['timeslice', 'datamosh', 'lumasplit', 'pixelstretch', 'whip', 'zoom', 'cardflip', 'gradientwipe', 'cells', 'fracture', 'weather'];
    var EXTRA = {lumasplit:1, pixelstretch:1, timeslice:1, datamosh:1, cardflip:1}, STYLE = {gradientwipe:1}, PARTICLES = {fracture:1, weather:1, cells:1};
    var STYLE_KEYS = {guideMode:1, wipeAngle:1, softness:1};   // gradientwipe's own three; the rest of its table is the live engine's look
    var PAIR = {cardflip:1, gradientwipe:1, cells:1};
    var CROSSING = {cardflip:1, cells:1};
    var heritage = g.DoveHeritage && g.DoveHeritage.data.transitions;
    var nativeMoves=g.DoveHeritageMoves;
    if (heritage && nativeMoves) nativeMoves.register(OWN,ORDER,PAIR);
    function isHeritage(type) { return !!(heritage && type && own(heritage,type)); }
    // Used before capture.start. A true result requests a full frame sequence
    // without implicitly enabling subject inference or the enhanced mode.
    function needsSequence(type,c,cut,w,mode,replaceId,predecessorId) {
        if (!isHeritage(type)) return false;
        if (mode!=='full' || !cut || !w || predecessorId || !g.DoveLive) return true;
        try {
            var m = {aId:cut.aId,bId:cut.bId,cut:cut.time,window:[w.t0,w.t1],picture:'stills',
                input:{predecessor:null,dependencies:[]},scope:{mode:mode},solidPair:1,build:g.DoveBuild};
            var i,l;
            for (i=1;i<=c.numLayers;i++) {
                l=c.layer(i);
                if (l.id!==m.aId && l.id!==m.bId) continue;
                if (!l.source || l.source.useProxy || l.hasTrackMatte || l.isTrackMatte ||
                    l.property('ADBE Mask Parade').numProperties || l.property('ADBE Effect Parade').numProperties) return true;
            }
            if (heritage[type].pair) return !g.DoveLive.pairClips(c,m,null,replaceId);
            return !g.DoveLive.clipStream(c,m,null,replaceId,false);
        } catch (unknown) { return true; }
    }
    var TEMPORAL = {timeslice:1, datamosh:1};   // their \u65f6\u95f4\u504f\u79fb\u5e27 reach before and after the window in the input comp (native-extra33 EXTRA_TIME_RANGE)
    var STATUS = {fracture:'experimental', weather:'experimental', cells:'prototype'};
    var HINTS = {timeslice:'\u753b\u9762\u5206\u6210\u6761\u5e26\uff0c\u5404\u81ea\u63d0\u524d\u6216\u63a8\u8fdf\u5207\u6362', datamosh:'\u533a\u5757\u6309\u53ef\u590d\u73b0\u7684\u968f\u673a\u8282\u594f\u9519\u5e27', lumasplit:'\u4eae\u90e8\u548c\u6697\u90e8\u671d\u76f8\u53cd\u65b9\u5411\u5206\u79bb', pixelstretch:'\u4e00\u6761\u53d6\u6837\u5e26\u628a\u50cf\u7d20\u62c9\u5f00',
        cardflip:'\u6b63\u9762\u662f\u524d\u4e00\u955c\u5934\uff0c\u7ffb\u8fc7\u6765\u662f\u540e\u4e00\u955c\u5934', gradientwipe:'\u6309\u753b\u9762\u660e\u6697\u6e10\u53d8\u64e6\u9664', cells:'\u4e24\u56e2\u7ec6\u80de\u76f8\u89e6\u3001\u878d\u5408\uff08\u539f\u578b\uff09', fracture:'\u753b\u9762\u788e\u6210\u591a\u8fb9\u5f62\u98de\u6563\uff08\u5b9e\u9a8c\uff09', weather:'\u753b\u9762\u98ce\u5316\u6210\u7ec6\u9897\u7c92\u98d8\u6563\uff08\u5b9e\u9a8c\uff09'};
    // the writers' own refusals (their 3.x codes) in the panel's words; the code follows in brackets (review r1 F4)
    var WORDS = {EXTRA_TIME_RANGE:'\u8f6c\u573a\u79bb\u5408\u6210\u7684\u5f00\u5934\u6216\u7ed3\u5c3e\u592a\u8fd1\uff0c\u653e\u4e0d\u4e0b\u8fd9\u4e48\u591a\u300c\u65f6\u95f4\u504f\u79fb\u5e27\u300d\uff1a\u628a\u5b83\u8c03\u5c0f\uff0c\u6216\u628a\u8f6c\u573a\u632a\u5f00\u4e00\u70b9', EXTRA_INPUT_INVALID:'\u7279\u6548\u7684\u8f93\u5165\u5408\u6210\u4e0d\u5bf9\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a',
        STYLE_INPUT_INVALID:'\u7279\u6548\u7684\u8f93\u5165\u5408\u6210\u4e0d\u5bf9\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a', MEASUREMENTS:'\u7279\u6548\u5408\u6210\u7684\u5c3a\u5bf8\u3001\u65f6\u957f\u6216\u5e27\u7387\u548c\u8f6c\u573a\u4e0d\u4e00\u81f4\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a', FRAME_SET:'\u7279\u6548\u5408\u6210\u7684\u5e27\u5bf9\u4e0d\u4e0a\u8f6c\u573a\u7684\u753b\u9762\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a',
        INVALID_CELL_PARAM:'\u7ec6\u80de\u878d\u5408\u7684\u53c2\u6570\u65e0\u6548', INVALID_CELL_PLAN:'\u7ec6\u80de\u878d\u5408\u5728\u8fd9\u4e2a\u7a97\u53e3\u91cc\u6392\u4e0d\u5f00\uff0c\u6362\u4e2a\u957f\u5ea6\u6216\u534a\u5f84\u518d\u8bd5', INVALID_STYLE_PARAM:'\u6e10\u53d8\u64e6\u9664\u7684\u53c2\u6570\u65e0\u6548', INVALID_PARTICLE_PARAM:'\u7c92\u5b50\u6548\u679c\u7684\u53c2\u6570\u65e0\u6548',
        STYLE_COLOR_UNSUPPORTED:'\u8fd9\u4e2a\u5de5\u7a0b\u7684\u8272\u5f69\u6df1\u5ea6\u4e0d\u652f\u6301\u6e10\u53d8\u64e6\u9664', PARTICLE_COLOR_UNSUPPORTED:'\u8fd9\u4e2a\u5de5\u7a0b\u7684\u8272\u5f69\u6df1\u5ea6\u4e0d\u652f\u6301\u8fd9\u5f20\u7c92\u5b50\u5361', REQUIRED:'\u7279\u6548\u7f3a\u5c11\u5fc5\u8981\u7684\u8f93\u5165\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a'};
    function worded(e) { var code = e && e.code, w = code && WORDS[code]; if (w && !e.worded) { e.message = w + '\uff08' + code + '\uff09'; e.worded = true; } return e; }
    function writerOf(type) {
        if (EXTRA[type]) return g.DoveNativeExtra33 || null;
        if (STYLE[type]) return g.DoveNativeStyle32 || null;
        if (PARTICLES[type]) return g.DoveNativeParticles || null;
        return null;
    }
    function handles(type) { return !!(OWN[type] || EXTRA[type] || STYLE[type] || PARTICLES[type]); }
    function ready(type) { return !!(OWN[type] || writerOf(type)); }
    function missing() { return fail('\u8fd9\u5f20\u5361\u7684\u6548\u679c\u7ec4\u4ef6\u6ca1\u6709\u52a0\u8f7d\uff0c\u8bf7\u91cd\u65b0\u5b89\u88c5\u5fb7\u8299\u3002', 'ENGINE_MISSING'); }
    function kindOf(d) { if (d[6] === 'dir' || d[6] === 'axis') return d[6]; if (d[0] === 'axis') return 'axis'; if (d[0] === 'angle' || d[0] === 'wipeAngle') return 'dir'; if (d[0] === 'guideMode') return 'guide'; return ''; }
    // the writer's own parameter table: without \u4e3b\u5f3a\u5ea6 (M is the amplitude here) and without what the live engine owns
    function defsOf(type) {
        var w, d, out = [], i, src;
        if (OWN[type]) return OWN[type].defs;
        w = writerOf(type); if (!w) throw missing();
        d = w.definitions().types[type]; if (!d) throw missing();
        src = d.defs || [];
        for (i = 0; i < src.length; i++) {
            if (src[i][0] === 'amount') continue;
            if (STYLE[type] && !STYLE_KEYS[src[i][0]]) continue;
            out.push([src[i][0], src[i][1], src[i][2], src[i][3], src[i][4], src[i][5], kindOf(src[i])]);
        }
        return out;
    }
    function nameOf(type) { return OWN[type] ? OWN[type].name : writerOf(type).definitions().types[type].name; }
    function defaults(type, p) {
        var defs = defsOf(type), q = {}, i, d, v;
        p = p || {};
        for (i = 0; i < defs.length; i++) {
            d = defs[i]; v = own(p, d[0]) ? Number(p[d[0]]) : d[4];
            if (!finite(v)) throw fail('\u65e0\u6548\u53c2\u6570\uff1a' + d[1], 'INVALID_PARAM');
            q[d[0]] = round(clamp(v, d[2], d[3]), d[5]);
        }
        return q;
    }
    // what the panel gets with hello: the cards this engine can build (a writer file missing leaves its cards out)
    function definitions() {
        var types = {}, order = [], i, t;
        for (i = 0; i < ORDER.length; i++) {
            t = ORDER[i];
            if (!ready(t)) continue;
            order.push(t);
            types[t] = {name:nameOf(t), defs:defsOf(t), defaults:defaults(t, {}), pair:!!PAIR[t], crossing:!!CROSSING[t], status:STATUS[t] || '', hint:OWN[t] ? OWN[t].hint : (HINTS[t] || '')};
        }
        return {schema:33, order:order, types:types};
    }
    // the adapter's keys out of a mixed parameter set (the panel sends one set; the rest is the live engine's). A card this engine
    // cannot build any more (its writer file gone) has no keys of its own: the live parameters still take (review r1 F7)
    function split(type, p) {
        var defs, mine = {}, rest = {}, keys = {}, i, k, any = false;
        if (!ready(type)) return {params:{}, live:merge({}, p || {}), any:false};
        defs = defsOf(type);
        if (type==='gradientwipe') {
            defs=defs.concat(guideDefs(null));
            keys.gwTint=true;keys._gwPlan=true;keys._gwInput=true;
        }
        if (type==='timeslice') { keys.bandPace=true; keys.bandProtect=true; }
        for (i = 0; i < defs.length; i++) keys[defs[i][0]] = true;
        if (p) for (k in p) if (own(p, k)) { if (keys[k]) { mine[k] = p[k]; any = true; } else rest[k] = p[k]; }
        if (isHeritage(type) && p && p._doveLayout) {
            mine._doveLayout=p._doveLayout; delete rest._doveLayout;
        }
        if (isHeritage(type) && heritage[type].signal && p && p._doveSignal) {
            mine._doveSignal=p._doveSignal; delete rest._doveSignal;
        }
        return {params:mine, live:rest, any:any};
    }
    // \u65f6\u95f4\u504f\u79fb\u5e27 reach before and after the window in the input comp, which runs with the composition: near its start or end the writer
    // would refuse (EXTRA_TIME_RANGE). The frames are cut to what fits and the instance says so (m.adapter.note; review r1 F4)
    function fit(c, m, type, p) {
        var fd = c.frameDuration, w = m.window, room, note = '';
        if (!TEMPORAL[type] || !finite(p.frames)) return note;
        room = Math.floor(Math.min(w[0], c.duration - fd - w[1]) / fd + 1e-6);
        if (m.adapter.stream) room = Math.min(room, Math.floor(Math.min(w[0]-m.adapter.stream.first,m.adapter.stream.end-fd-w[1])/fd+1e-6));
        if (room < 1) throw fail('\u8f6c\u573a\u79bb\u5408\u6210\u7684\u5f00\u5934\u6216\u7ed3\u5c3e\u592a\u8fd1\uff08\u4e0d\u5230\u4e00\u5e27\u7684\u4f59\u91cf\uff09\uff0c\u8fd9\u5f20\u5361\u653e\u4e0d\u4e0b\uff1a\u628a\u8f6c\u573a\u632a\u5f00\u4e00\u70b9\uff0c\u6216\u6362\u4e00\u5f20\u5361\u3002', 'TOO_CLOSE');
        if (p.frames > room) { note = '\u79bb\u5408\u6210\u7684\u5f00\u5934\u6216\u7ed3\u5c3e\u592a\u8fd1\uff0c\u300c\u65f6\u95f4\u504f\u79fb\u5e27\u300d\u4ece ' + p.frames + ' \u6539\u6210\u4e86 ' + room + '\uff08\u653e\u5f97\u4e0b\u7684\u6700\u591a\u5e27\u6570\uff09'; p.frames = room; }
        return note;
    }
    // what the effect comp was built for besides the writer's parameters: the window and the card's \u8282\u594f curve (review r1 F2)
    function fxKey(m) { var lp = BR.clean(m.params); return J.stringify({window:[round(m.window[0], 6), round(m.window[1], 6)], curve:lp.curve}); }
    // the user's own \u65f6\u95f4\u504f\u79fb\u5e27 outlives a cut by fit(): a later rebuild (the window moved away from the edge) tries it again (review r2 nit)
    function wanted(m, params, p) {
        var w = m.adapter.wanted || {};
        if (TEMPORAL[m.adapter.type]) { if (params && own(params, 'frames')) w.frames = p.frames; else if (finite(w.frames)) p.frames = w.frames; }
        m.adapter.wanted = w;
        return p;
    }

    // ---------- the pictures as input comps ----------
    function stillOver(comp, footage, name, a, b, gain) {
        var l = comp.layers.add(footage); l.name = name; try { l.audioEnabled = false; } catch (ignoreAudio) {}
        l.startTime = 0; l.inPoint = a; l.outPoint = b;
        tr(l, 'ADBE Anchor Point').setValue([footage.width / 2, footage.height / 2]); tr(l, 'ADBE Position').setValue([comp.width / 2, comp.height / 2]);
        if (footage.width !== comp.width || footage.height !== comp.height) tr(l, 'ADBE Scale').setValue([comp.width / footage.width * 100, comp.height / footage.height * 100]);
        CAP.gain(l, gain || 1);
        return l;
    }
    // the window's frames as one footage (a \u4e1d\u6ed1 instance rendered its whole window: jsx/capture.jsx f_NNNNNN.png)
    function importFrames(m, dir, first, folder, fps, par) {
        var file = new File(CAP.frameFile(dir, first)), io, f;
        if (!file.exists) throw fail('\u8f6c\u573a\u7684\u753b\u9762\u4e0d\u5728\u4e86\uff1a' + file.name + '\uff0c\u8bf7\u70b9\u300c\u5237\u65b0\u300d\u3002', 'STILL_MISSING');
        io = new ImportOptions(file); io.sequence = true; try { io.forceAlphabetical = false; } catch (ignoreAlpha) {}
        f = app.project.importFile(io);
        try { f.mainSource.conformFrameRate = fps; } catch (ignoreRate) {}
        try { if (par && Math.abs(f.pixelAspect - par) > 0.0001) f.pixelAspect = par; } catch (ignorePar) {}
        f.parentFolder = folder; f.name = m.assets.stamp + '_FX_SEQ';
        try { f.comment = 'DOVE_ASSET_V1|' + J.stringify({version:1, id:f.id, folder:folder.id, dir:String(dir)}); } catch (ignoreMark) {}
        return f;
    }
    // its layer, remapped: comp time t shows frame t - t0. Side 'S' shows the frames as they are (the straight cut); 'A' holds the
    // frame before the cut from the cut on; 'B' holds the cut frame before it (bridge.jsx sequenceInput, 2.8.2: a quarter frame
    // in, so a time a hair before a frame shows that frame at 23.976 / 29.97 fps)
    function streamLayer(dest, footage, pic, cut, side, gain) {
        var l = dest.layers.add(footage), fd = dest.frameDuration, dur = (pic.last - pic.first + 1) * fd, t0 = pic.first * fd, edge = side === 'A' ? cut - fd : cut, inner;
        l.name = side; l.startTime = 0; try { l.audioEnabled = false; } catch (ignoreAudio) {}
        CAP.gain(l, gain || 1);
        try { tr(l, 'ADBE Position').setValue([dest.width / 2, dest.height / 2]); } catch (ePos) {}
        try { if (footage.width !== dest.width || footage.height !== dest.height) tr(l, 'ADBE Scale').setValue([dest.width / footage.width * 100, dest.height / footage.height * 100]); } catch (eScale) {}
        l.timeRemapEnabled = true;
        try { l.inPoint = 0; l.outPoint = dest.duration; } catch (eSpan) {}
        if (side === 'S') inner = 'time'; else if (side === 'A') inner = 'Math.min(time,' + T.num(edge) + ')'; else inner = 'Math.max(time,' + T.num(edge) + ')';
        T.setE(l.property('ADBE Time Remapping'), 'Math.max(0,Math.min(' + T.num(dur - fd) + ',' + inner + '-' + T.num(t0) + '))+' + T.num(fd / 4) + ';');
        return l;
    }
    function gradientLink(dest,strip,pic,cut,side,time) {
        if(pic)return streamLayer(dest,strip,pic,cut,side,1);
        var l=dest.layers.add(strip);l.name=side;l.startTime=0;
        l.timeRemapEnabled=true;l.inPoint=0;l.outPoint=dest.duration;
        if(l.audioEnabled)l.audioEnabled=false;
        T.setE(l.property('ADBE Time Remapping'),time);
        return l;
    }
    function inputs(c, m, k, made) {
        var pair = !!PAIR[m.adapter.type], d = m.stills || {}, gain = d.gain || 1, cut = m.cut, out = {s:null, a:null, b:null, seq:null}, pic = null;
        function comp(suffix) { var x = T.newComp(k.folder, c, m.assets.stamp + suffix); made.push(x); return x; }
        if (m.adapter.picture === 'sequence') {
            if (!d.dir || !finite(d.first) || !finite(d.last)) throw fail('\u8fd9\u4e2a\u8f6c\u573a\u6ca1\u6709\u6574\u6bb5\u753b\u9762\u7684\u8bb0\u5f55\uff1a\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a\u3002', 'NEEDS_REFRESH');
            if(m.gradientColor)out.seq=item(m.gradientColor.source);
            else {out.seq = importFrames(m, d.dir, d.first, k.folder, 1 / c.frameDuration, c.pixelAspect); made.push(out.seq);}
            pic = {first:d.first, last:d.last};
        }
        if (!pair) {
            out.s = comp('_FX_S');
            if (pic) streamLayer(out.s, out.seq, pic, cut, 'S', gain);
            else if (m.adapter.stream) g.DoveLive.copyStream(c, m, out.s);
            else { stillOver(out.s, k.stillB, 'B', cut, c.duration, gain); stillOver(out.s, k.stillA, 'A', 0, cut, gain); }
        } else {
            out.a = comp('_FX_A'); out.b = comp('_FX_B');
            if (m.gradientColor) {
                var r=m.gradientColor,strip=item(r.nativeColor);
                if(m.adapter.type!=='gradientwipe'||m.adapter.gradientVersion!==1||m.adapter.stream||
                   !(strip instanceof CompItem)||strip.useProxy||(pic&&!(out.seq instanceof FootageItem)))gradientInvalid();
                gradientLink(out.a,strip,pic,cut,'A',r.a);
                gradientLink(out.b,strip,pic,cut,'B',r.b);
                var cg=gradientInputs(strip,out.a,out.b);
                if(!cg)gradientInvalid();
                m.adapter.gradientColor={version:1,plate:strip.id,graph:cg};
            } else if (pic && isHeritage(m.adapter.type)) {
                streamLayer(out.a,out.seq,pic,cut,'S',gain);
                streamLayer(out.b,out.seq,pic,cut,'S',gain);
            }
            else if (pic) { streamLayer(out.a, out.seq, pic, cut, 'A', gain); streamLayer(out.b, out.seq, pic, cut, 'B', gain); }
            else if (m.adapter.stream && m.adapter.stream.kind==='pairClips') g.DoveLive.copyStream(c,m,out.a,out.b);
            else { stillOver(out.a, k.stillA, 'A', 0, c.duration, gain); stillOver(out.b, k.stillB, 'B', 0, c.duration, gain); }
        }
        out.made = made;
        return out;
    }

    // ---------- the effect comp ----------
    function strengthCode(fxName) { return 'var E=0;try{E=Math.max(0,Math.min(1,comp(' + J.stringify(fxName) + ').layer(' + J.stringify(CONTROL) + ').effect("E")(1)/100));}catch(e){}\n'; }
    // the proxy: Dove Control / E (0\u2013100) inside _FX, following the OUT comp's control by its name (the comp it was built for)
    function pointAt(ctl, outName, crossing) {
        var f = T.named(ctl, 'E');
        T.setE(f.property(1), 'var v=0;try{v=comp(' + J.stringify(outName) + ').layer(' + J.stringify(CONTROL) + ').effect(' + (crossing ? '"E"' : '"M"') + ')(1)' + (crossing ? '*100' : '') + ';}catch(e){}isFinite(v)?v:0;');
    }
    function proxy(fx, outName, crossing) {
        var ctl = fx.layers.addNull(fx.duration), f; ctl.name = CONTROL;
        try { T.adopt(ctl, fx.parentFolder); } catch (ignoreNull) {}   // (3.3 R4) marked: a _FX the user deletes by hand leaves no orphan null
        f = ctl.property('ADBE Effect Parade').addProperty('ADBE Slider Control'); f.name = 'E';
        pointAt(ctl, outName, crossing);
        return ctl;
    }
    function fullLayer(comp, source, name) {
        var l = comp.layers.add(source); l.name = name; l.startTime = 0; l.inPoint = 0; l.outPoint = comp.duration; try { l.audioEnabled = false; } catch (ignoreAudio) {}
        tr(l, 'ADBE Anchor Point').setValue([comp.width / 2, comp.height / 2]); tr(l, 'ADBE Position').setValue([comp.width / 2, comp.height / 2]);
        return l;
    }
    // whip / zoom (native.jsx 3.2, ported): a RepeTile margin wide enough for the whole swing, a transform the strength drives. The
    // whip's swing runs over the window through the card's \u8282\u594f curve (C); the zoom follows the strength alone (M's own envelope)
    function writeOwn(l, m) {
        var p = m.params, c = l.containingComp, f, code = m.strengthCode, W = c.width, H = c.height, start = T.num(m.timePlan.start), span = T.num(m.timePlan.end - m.timePlan.start);
        var phase = g.DoveCurve.code(p.curve) + 'var u=C(Math.max(0,Math.min(1,(time-' + start + ')/' + span + ')));';
        var distance = W * 0.16 * (p.shift || 0) / 100, angle = (p.angle || 0) * Math.PI / 180, dx = Math.cos(angle) * distance, dy = Math.sin(angle) * distance;
        if (m.type === 'whip') {
            f = addEffect(l, 'CC RepeTile', 'Dove Edges');
            setValue(f.property('CC RepeTile-0001'), Math.min(20000, Math.ceil(Math.abs(dx)) + 8)); setValue(f.property('CC RepeTile-0002'), Math.min(20000, Math.ceil(Math.abs(dx)) + 8));
            setValue(f.property('CC RepeTile-0003'), Math.min(20000, Math.ceil(Math.abs(dy)) + 8)); setValue(f.property('CC RepeTile-0004'), Math.min(20000, Math.ceil(Math.abs(dy)) + 8));
            setValue(f.property('CC RepeTile-0005'), 4); setValue(f.property('CC RepeTile-0006'), 0);
        }
        f = addEffect(l, 'ADBE Geometry2', 'Dove Motion'); setValue(f.property('ADBE Geometry2-0001'), [W / 2, H / 2]);
        if (m.type === 'whip') setExpression(f.property('ADBE Geometry2-0002'), code + phase + 'var q=E*Math.sin(2*Math.PI*u);[' + T.num(W / 2) + '+' + T.num(dx) + '*q,' + T.num(H / 2) + '+' + T.num(dy) + '*q];');
        else setValue(f.property('ADBE Geometry2-0002'), [W / 2, H / 2]);
        setValue(f.property('ADBE Geometry2-0011'), 1);
        if (m.type === 'zoom') setExpression(f.property('ADBE Geometry2-0003'), code + '100*Math.exp(' + T.num(Math.log(1 + (p.zoom || 0) / 100)) + '*E);');
        else setValue(f.property('ADBE Geometry2-0003'), 100);
        setValue(f.property('ADBE Geometry2-0009'), 0); setValue(f.property('ADBE Geometry2-0010'), 180); setValue(f.property('ADBE Geometry2-0012'), 2);
        l.motionBlur = true; c.motionBlur = true;
        return {schema:33, type:m.type, outputLayerId:l.id, ownedItems:[]};
    }
    // what the writer gets as parameters: the adapter's own, the card's \u8282\u594f curve, and for the style writer nothing of the live look
    function writerParams(type, m, p, requested) {
        var lp = BR.clean(m.params), q = merge({}, p);
        q.curve = lp.curve;
        if (isHeritage(type) && heritage[type].signal && requested && requested._doveSignal)
            q._doveSignal=requested._doveSignal;
        if (STYLE[type]) q.shakeOn = 0;
        return q;
    }
    function summary(r) {
        var o = {}, k;
        if (r) for (k in r) if (own(r, k) && (typeof r[k] === 'string' || typeof r[k] === 'number' || typeof r[k] === 'boolean')) o[k] = r[k];
        return o;
    }
    // comps made and not kept go with their null solids (the proxy's): a solid is an item of its own in AE (review r1 F3)
    function dropMade(list) {
        var i, ids = [], solids = [];
        for (i = 0; i < list.length; i++) if (list[i] instanceof CompItem) ids.push(list[i].id);
        try { solids = T.solidsIn(ids); } catch (ignoreSolids) {}
        for (i = list.length - 1; i >= 0; i--) try { list[i].remove(); } catch (ignoreMade) {}
        try { T.removeUnused(solids, FootageItem); } catch (ignoreNull) {}
    }
    // Keep immutable, native time-remapped source copies. A fresh effect
    // revision owns its two time maps, including after a duration edit.
    // Shared inputs and earlier undo revisions are never rewritten.
    function timedInput(c,m,k,source,key,h) {
        var a=key==='A', fd=c.frameDuration, t0=m.window[0], t1=m.window[1], cut=m.cut;
        var captured=isHeritage(m.adapter.type) && m.adapter.picture==='sequence';
        if (!source || source.numLayers!==1 || !source.layer(1).timeRemapEnabled ||
                source.layer(1).audioEnabled || !source.layer(1).enabled ||
                (!captured && Math.abs(m.adapter.stream.cut-cut)>0.00001) ||
                cut-t0<(captured?1.9:2.9)*fd || t1-cut<(captured?0.9:1.9)*fd)
            throw fail('双侧取帧条件已变，请刷新转场。','NEEDS_REFRESH');
        var base=source.layer(1), lo=a?t0:cut, hi=a?cut-fd:t1;
        if (base.inPoint>lo+0.00001 || base.outPoint<hi+fd-0.00001)
            throw fail('镜头可用帧不足。请缩短长度。','INSIDE_RANGE');
        var clock=T.newComp(k.folder,c,m.assets.stamp+'_Clock_'+key);
        h.ownItem(clock);
        var l=fullLayer(clock,source,'Dove Clock '+key);
        if (l.audioEnabled) throw fail('无法静音输入。','AUDIO_COPY');
        l.timeRemapEnabled=true;
        var code='var u=Math.max(0,Math.min(1,(time-'+T.num(t0)+')/'+T.num(t1-t0)+'));';
        code+=T.num(lo)+'+'+T.num(hi-lo)+(a?'*u*(2-u);':'*u*u;');
        setExpression(l.property('ADBE Time Remapping'),code);
        return clock;
    }
    // A temporal effect may own a dynamic matte. Use it as a hold-out
    // on the time-displaced image. The unwarped source underneath stays in
    // motion. This does not add another copy of a translucent foreground.
    function protectBands(fx,m,k,p,r) {
        if (!m.adapter.bandMask) return;
        var v=p.bandProtect, frame=m.data && m.data.frames, mask=k.data && k.data.mask;
        if (!mask || mask.id!==m.adapter.bandMask || !(frame && frame.length===2) ||
                frame[0]>Math.round(m.window[0]/fx.frameDuration) || frame[1]<Math.round(m.window[1]/fx.frameDuration))
            throw fail('\u4e3b\u4f53\u5206\u6790\u6ca1\u6709\u8986\u76d6\u5f53\u524d\u7a97\u53e3\u3002\u8bf7\u91cd\u65b0\u53d6\u56fe\uff0c\u539f\u6548\u679c\u4f1a\u4fdd\u7559\u3002','NEEDS_REFRESH');
        if (!(finite(v) && v>=0 && v<=100)) throw fail('\u4e3b\u4f53\u4fdd\u62a4\u9700\u5728 0\u2013100 \u4e4b\u95f4\u3002','INVALID_PARAM');
        r.bandProtect=v;
        if (!v) return;
        var image=fx.layer(1);
        if (!image || image.id!==r.outputLayerId || image.timeRemapEnabled || image.audioEnabled)
            throw fail('\u5207\u7247\u8f93\u51fa\u5df2\u6539\u53d8\uff0c\u4fdd\u7559\u65e7\u6548\u679c\u3002','NEEDS_REFRESH');
        var matte=g.DoveLive.dataLayer(fx,mask,'Dove \u00b7 \u5207\u7247\u4e3b\u4f53',m);
        matte.enabled=false;matte.moveBefore(image);
        T.opacity(matte).setValue(v);
        T.setMatte(image,matte,TrackMatteType.LUMA_INVERTED);
        r.subjectMask=mask.id;r.subjectLayer=matte.id;
    }
    // Versioned gradient controls. 5.1 fields are deliberately separate
    // from the controls in OUT. Classic bookmarks and 3.x stay unchanged.
    function guideDefs(ad) {
        return g.DoveHeritage && g.DoveHeritage.guideDefs ? g.DoveHeritage.guideDefs(ad) : [];
    }
    function gradientInvalid() {
        throw fail('\u6e10\u53d8\u5f15\u5bfc\u4e0e\u5f53\u524d\u53c2\u6570\u4e0d\u7b26\u3002\u539f\u56fe\u5df2\u4fdd\u7559\uff0c\u8bf7\u91cd\u65b0\u8bfb\u53d6\u5b9e\u4f8b\u3002','INVALID_PARAM');
    }
    function gradientGraph(fx,ids) {
        var c,i,values=[];
        for(i=-1;i<ids.length;i++){
            c=i<0?fx:item(ids[i]);
            if(!(c instanceof CompItem) || !nativeMoves || !nativeMoves.signature) return '';
            values.push(c.id,c.name,c.width,c.height,c.numLayers,nativeMoves.signature(c,true));
        }
        return values.join('|');
    }
    // Include the colour plate AND the two held/retimed input comps on
    // edits. A count or source ID alone would miss a disabled expression.
    function gradientInputs(strip,a,b) {
        if(!(strip instanceof CompItem)||!(a instanceof CompItem)||!(b instanceof CompItem)||
           strip.useProxy||a.useProxy||b.useProxy||!strip.preserveNestedFrameRate||
           strip.numLayers!==3||a.numLayers!==1||b.numLayers!==1)return '';
        var inputs=[a,b],extra=[],i,j,l,t,z,u;
        function geometry(q) {
            var names=['ADBE Position','ADBE Scale','ADBE Anchor Point','ADBE Rotate Z','ADBE Opacity'],j,v;
            for(j=0;j<names.length;j++){
                v=tr(q,names[j]);
                if(v.numKeys||v.expressionEnabled||v.expression)return false;
                extra.push(v.value);
            }
            return true;
        }
        for(i=1;i<=3;i++){
            l=strip.layer(i);z=l.property('ADBE Mask Parade');
            if(i<3&&!geometry(l))return '';
            extra.push(l.comment,l.locked,l.audioEnabled,l.timeRemapEnabled,strip.duration,strip.frameDuration);
            for(j=1;j<=z.numProperties;j++){
                u=z.property(j);extra.push(u.maskMode,u.inverted,u.rotoBezier,u.locked);
            }
        }
        for(i=0;i<2;i++){
            l=inputs[i].layer(1);t=l&&l.timeRemapEnabled?l.property('ADBE Time Remapping'):null;
            if(!l||!l.source||l.source.id!==strip.id||!l.enabled||l.audioEnabled||l.locked||
               !t||!t.expressionEnabled||!t.expression||l.property('ADBE Effect Parade').numProperties)return '';
            if(!geometry(l))return '';
            extra.push(t.expression,l.comment,inputs[i].duration,inputs[i].frameDuration);
        }
        var shape=gradientGraph(strip,[a.id,b.id]);
        return shape?shape+'|'+extra.join('|'):'';
    }
    function guardGradientColor(ad) {
        var a=ad.assets,r=ad.gradientColor;
        if(r&&(!a||r.version!==1||!r.graph||r.graph!==gradientInputs(item(r.plate),item(a.a),item(a.b))))
            throw fail('渐变的原色层、遮罩或时间已修改。已保留原图，请在新实例上调节。','OWNERSHIP_CONFLICT');
    }
    function guardGradient(ad) {
        if(ad.gradientVersion!==1)return;
        var a=ad.assets,w=ad.writer;
        guardGradientColor(ad);
        if(!w || !a || !w.gradientGraph || w.gradientGraph!==gradientGraph(item(a.fx),a.owned||[]))
            throw fail('\u6e10\u53d8\u5f15\u5bfc\u3001\u906e\u7f69\u6216\u7279\u6548\u5df2\u88ab\u624b\u52a8\u4fee\u6539\u3002\u5df2\u4fdd\u7559\u539f\u56fe\uff0c\u8bf7\u5728\u65b0\u5b9e\u4f8b\u4e0a\u8c03\u8282\u3002','OWNERSHIP_CONFLICT');
    }
    function gradientValues(ad,patch,p) {
        var old=ad.params||{},d,defs=guideDefs(null),i,j,v,k,model,tint,raw,ticket;
        patch=patch||{};
        if(ad.gradientVersion!==1) {
            for(k in patch)if(own(patch,k) && /^_?gw/.test(k))throw fail('\u65e7\u7248\u6e10\u53d8\u4fdd\u7559\u539f\u5f15\u5bfc\u3002\u5982\u9700\u65b0\u6a21\u5f0f\uff0c\u8bf7\u65b0\u5efa\u6e10\u53d8\u64e6\u9664\u3002','INVALID_PARAM');
            return null;
        }
        if(own(patch,'_gwInput'))gradientInvalid();
        tint=own(patch,'gwTint')?patch.gwTint:(old.gwTint||[0.97,0.82,0.6,1]);
        if(!tint || tint.length!==4)gradientInvalid();
        p.gwTint=[];
        for(i=0;i<4;i++) {
            if(!finite(tint[i])||tint[i]<0||tint[i]>1)gradientInvalid();
            p.gwTint.push(tint[i]);
        }
        for(i=0;i<defs.length;i++) {
            d=defs[i];k=d[0];
            v=own(patch,k)?patch[k]:(own(old,k)?old[k]:d[4]);
            if(!finite(v)||v<d[2]||v>d[3]||Math.floor(v)!==v)gradientInvalid();
            model=((k==='gwDepth'||k==='gwNear')&&!ad.gradientDepth)||((k==='gwSubject'||k==='gwFirst')&&!ad.gradientMask);
            if(!model)p[k]=v;
            else if(v!==d[4])throw fail('\u7f3a\u5c11\u9010\u5e27\u666f\u6df1\u6216\u4e3b\u4f53\u5f15\u5bfc\uff0c\u8bf7\u7528\u4e1d\u6ed1\u6a21\u5f0f\u751f\u6210\u3002','NEEDS_REFRESH');
        }
        if(p.gwMode===-1)return null;
        if(!ad.gradientDepth&&p.gwMode===5 || !ad.gradientMask&&p.gwMode===6)
            throw fail('\u6b64\u6a21\u5f0f\u9700\u8981\u9010\u5e27\u7684\u771f\u5b9e\u5f15\u5bfc\uff0c\u8bf7\u7528\u4e1d\u6ed1\u6a21\u5f0f\u751f\u6210\u3002','NEEDS_REFRESH');
        ticket=own(patch,'_gwPlan')?patch._gwPlan:ad.gradientPlan;
        if(!ticket || ticket.version!==1 || !ticket.source || !ticket.alpha || ticket.alpha.length!==11 ||
            !ticket.axis || ticket.axis.length!==2 || !ticket.mask || ticket.source.wipeAngle!==p.wipeAngle)gradientInvalid();
        raw=ticket.source;
        if(!raw.gwTint || raw.gwTint.length!==4)gradientInvalid();
        for(i=0;i<4;i++)if(raw.gwTint[i]!==p.gwTint[i])gradientInvalid();
        for(i=0;i<defs.length;i++){
            d=defs[i];k=d[0];if(raw[k]!== (own(p,k)?p[k]:d[4]))gradientInvalid();
        }
        function bounded(v,a,b){if(!finite(v)||v<a||v>b)gradientInvalid();}
        for(i=0;i<11;i++){
            bounded(ticket.alpha[i],0,100);
            if((ticket.alpha[i]>0)!==!!(ticket.mask&(1<<i)))gradientInvalid();
        }
        bounded(ticket.mask,1,2047);bounded(ticket.axis[0],-1,1);bounded(ticket.axis[1],-1,1);
        bounded(ticket.smooth,0,0.05);bounded(ticket.organic,0,0.04);bounded(ticket.range,0.1,1.001);
        bounded(ticket.low,0,0.75);bounded(ticket.high,0.25,1);
        if(ticket.high-ticket.low<0.01999 || (ticket.mask&16)&&!ad.gradientDepth || (ticket.mask&32)&&!ad.gradientMask)gradientInvalid();
        if(ticket.mask&64){
            if(!ticket.slices||ticket.slices.length!==p.gwCount)gradientInvalid();
            for(i=0;i<p.gwCount;i++)bounded(ticket.slices[i],0,1);
        }
        if(ticket.mask&256){
            if(!ticket.cells||ticket.cells.length!==7)gradientInvalid();
            for(i=0;i<7;i++){
                if(!ticket.cells[i]||ticket.cells[i].length!==3)gradientInvalid();
                for(j=0;j<3;j++)bounded(ticket.cells[i][j],0.01,1);
            }
        }
        return ticket;
    }
    function gradientInput(m,k,plan,light) {
        var ad=m.adapter,frame=m.data&&m.data.frames;
        function check(kind,id) {
            var field=k.data&&k.data[kind],dt=k.out.frameDuration,size=m.data&&m.data.sizes&&m.data.sizes[kind];
            var name=kind==='depth'?'\u666f\u6df1':'\u4e3b\u4f53',start=Math.round(m.window[0]/dt),end=Math.round(m.window[1]/dt),i;
            function file(n) {
                var s=String(n);while(s.length<6)s='0'+s;
                return m.data.dir+'/'+kind+'/'+kind+'_'+s+'.png';
            }
            if(!(field instanceof FootageItem)||!id||field.id!==id||field.useProxy||field.footageMissing||
                !field.mainSource||field.mainSource.isStill||m.picture!=='sequence'||m.rawSequence||
                !frame||frame.length!==2||frame[0]>start||frame[1]<end||!finite(frame[0])||!finite(frame[1])||
                !m.data.dir||!m.data.verifiedManifest||!m.data.sha||m.data.verifiedManifest!==m.data.sha.manifest||
                !size||field.width!==size[0]||field.height!==size[1]||!field.file||
                field.file.fsName!==new File(file(frame[0])).fsName||Math.abs(field.frameDuration-dt)>0.00001||
                Math.round(field.duration/dt)!==frame[1]-frame[0]+1)
                throw fail(name+'\u5f15\u5bfc\u7684\u5e8f\u5217\u3001\u65f6\u95f4\u6216\u6765\u6e90\u5df2\u7ecf\u53d8\u5316\u3002\u539f\u56fe\u5df2\u4fdd\u7559\uff0c\u8bf7\u91cd\u65b0\u5206\u6790\u3002','NEEDS_REFRESH');
            // A status poll only checks identities and geometry. An explicit
            // commit also checks the PNG trailers, including interior frames.
            if(!light)for(i=start;i<=end;i++)if(!CAP.written(file(i)))
                throw fail(name+'\u5f15\u5bfc\u7b2c '+i+' \u5e27\u7f3a\u5931\u6216\u4e0d\u5b8c\u6574\u3002\u539f\u56fe\u5df2\u4fdd\u7559\uff0c\u8bf7\u91cd\u65b0\u5206\u6790\u3002','NEEDS_REFRESH');
            return field;
        }
        var spec={owner:m,plan:plan,invert:ad.params.gwInvert===1};
        if(plan&&(plan.mask&16))spec.depth=check('depth',ad.gradientDepth);
        if(plan&&(plan.mask&32))spec.mask=check('mask',ad.gradientMask);
        return spec;
    }
    function preflight(host,m,patch,live) {
        var ad=m&&m.adapter,k,plan,p,needs=false;
        if(!ad||ad.type!=='gradientwipe'||!patch)return;
        for(k in patch)if(own(patch,k)){needs=true;break;}
        if(m.gradientColor&&(!ad.gradientColor||m.gradientColor.nativeColor!==ad.gradientColor.plate))gradientInvalid();
        if(!needs&&!(live&&(own(live,'curve')||own(live,'durationFrames')||own(live,'peak')))){
            if(ad.gradientColor)guardGradientColor(ad);
            return;
        }
        guardGradient(ad);
        p=defaults(ad.type,merge(merge({},ad.params),patch));
        plan=gradientValues(ad,patch,p);
        if(plan)gradientInput(m,g.DoveLive.comps(m),plan);
    }
    function timeDefs(type,ad) {
        var defs=defsOf(type);
        if(type==='gradientwipe'&&ad.gradientVersion===1)defs=defs.concat(guideDefs(ad));
        if (type==='timeslice' && ad.bandVersion===1) {
            defs.push(['bandPace','\u5207\u7247\u8282\u594f',-100,100,0,0,'']);
            if (ad.bandMask) defs.push(['bandProtect','\u4e3b\u4f53\u4fdd\u62a4',0,100,85,1,'']);
        }
        return defs;
    }
    function bandValues(ad,params,p) {
        if (ad.type!=='timeslice') return;
        if (ad.bandVersion!==1) {
            if (params && (own(params,'bandPace') || own(params,'bandProtect')))
                throw fail('\u65e7\u5207\u7247\u4fdd\u7559\u539f\u8282\u594f\u3002\u65b0\u5efa\u5207\u7247\u53ef\u4f7f\u7528\u6b64\u8c03\u8282\u3002','INVALID_PARAM');
            return;
        }
        var ds=timeDefs(ad.type,ad),i,d,v;
        if (!ad.bandMask && params && own(params,'bandProtect'))
            throw fail('\u8be5\u5b9e\u4f8b\u6ca1\u6709\u9010\u5e27\u4e3b\u4f53\u56fe\uff0c\u8bf7\u5728\u4e1d\u6ed1\u6a21\u5f0f\u4e0b\u65b0\u5efa\u3002','NO_SUBJECT');
        for (i=0;i<ds.length;i++) {
            d=ds[i];if (d[0]!=='bandPace' && d[0]!=='bandProtect') continue;
            if(params && own(params,d[0]))v=params[d[0]];
            else if(ad.params && own(ad.params,d[0]))v=ad.params[d[0]];
            else v=d[4];
            if (!finite(v) || v<d[2] || v>d[3] || (d[5]===0 && Math.round(v)!==v))
                throw fail('\u65e0\u6548\u7684'+d[1]+'\u3002','INVALID_PARAM');
            p[d[0]]=round(v,d[5]);
        }
    }
    function writeFx(c, m, k, p, inp, layout) {
        var type = m.adapter.type, fx = T.newComp(k.folder, c, m.assets.stamp + '_FX'), owned = [], w = m.window, fd = c.frameDuration, i, q, r, l;
        var m2 = {type:type, params:p, inputA:inp.s || inp.a, inputB:inp.b, timePlan:{start:w[0], end:w[1], outPoint:w[1] + fd}, strengthCode:strengthCode(fx.name), enhanced:false, previousRender:null, budgetBytes:2147483648};
        var h = {set:setValue, expression:setExpression, effect:addEffect, strength:function () { return m2.strengthCode; }, ownItem:function (x) { owned.push(x.id); }};
        try {
            if(type==='gradientwipe'&&m.adapter.gradientVersion===1)
                m2.gradient=gradientInput(m,k,m.adapter.gradientPlan);
            if (isHeritage(type)) nativeMoves.validate(m,k,type);
            if (PAIR[type] && ((m.adapter.stream && m.adapter.stream.kind==='pairClips') ||
                    (isHeritage(type) && m.adapter.picture==='sequence'))) {
                m2.inputA=timedInput(c,m,k,inp.a,'A',h);
                m2.inputB=timedInput(c,m,k,inp.b,'B',h);
                m2.clockB='var u=Math.max(0,Math.min(1,(time-'+T.num(w[0])+')/'+T.num(w[1]-w[0])+'));'+
                    'var sourceTime='+T.num(m.cut)+'+'+T.num(w[1]-m.cut)+'*u*u;';
            }
            if (isHeritage(type)) {
                m2.layout=layout;
                r=nativeMoves.build(fx,m2,h,m,k);
            }
            else if (OWN[type]) { l = fullLayer(fx, m2.inputA, 'Dove Continuous ' + OWN[type].name); r = writeOwn(l, m2); }
            else {
                if (type==='datamosh' && m.adapter.scatterVersion===1) m2.scatterVersion=1;
                if (type==='timeslice' && m.adapter.bandVersion===1 && p.bandPace) m2.bandPower=g.DoveClock.slicePower(p.bandPace);
                r = writerOf(type).build(fx, m2, h);
                if (type==='timeslice' && m.adapter.bandMask) protectBands(fx,m,k,p,r);
            }
            proxy(fx, k.out.name, !!CROSSING[type]);
            if (isHeritage(type) && r && r.fieldId) nativeMoves.bindFields(fx,r);
            if (isHeritage(type)) r.protectedGraph=nativeMoves.signature(fx);
            if(type==='gradientwipe'&&m.adapter.gradientVersion===1){
                r.gradientGraph=gradientGraph(fx,owned);
                if(!r.gradientGraph)gradientInvalid();
                r.gradientMask=m2.gradient.plan?m2.gradient.plan.mask:0;
                r.gradientInvert=m2.gradient.invert;
            }
        } catch (e) {
            for (i = owned.length - 1; i >= 0; i--) try { q = item(owned[i]); if (q) q.remove(); } catch (ignoreOwned) {}
            dropMade([fx]);
            throw worded(e);
        }
        return {fx:fx, owned:owned, result:r};
    }
    // the effect layer in OUT, right under the live engine's \u540e\u671f adjustment (its glows and the shake still apply) and over the rest
    function sampleGain(m) {
        var peak=m.envelope && m.envelope.plan ? m.envelope.plan.peak : m.cut;
        return 'var q=thisComp.layer("Dove Control").effect("M")(1);q>0?Math.max(0,Math.min(100,Math.max(q,q.valueAtTime('+T.num(peak)+')))):0;';
    }
    function placeFx(out, fx, type, adapter, m) {
        var l = out.layers.add(fx), post = T.layerNamed(out, POST);
        l.name = FX_NAME; l.startTime = 0; l.inPoint = 0; l.outPoint = out.duration; try { l.audioEnabled = false; } catch (ignoreAudio) {}
        if (post) l.moveAfter(post); else l.moveToBeginning();
        // Two-picture writers animate the transition independently of M. Fade
        // their composite as a whole so M=0 really exposes the original cut.
        // Writers modulate their amplitude but can still render their source
        // at zero. Keep M out of the amplitude a second time when the input
        // really moves. On a held input fade the reference back to the edit.
        var continuous = adapter && (adapter.stream || adapter.picture === 'sequence');
        if (type==='roto-cutout') l.blendingMode=BlendingMode.SILHOUETE_ALPHA;
        if (type==='roto-glow-edge') {l.blendingMode=BlendingMode.SCREEN;l.preserveTransparency=true;}
        // Even a fractional offset can select the opposite side of a cut.
        // Limit the contribution of that entire image at low peak settings.
        // Do not attenuate a full-strength natural ramp a second time.
        if (continuous && TEMPORAL[type] && adapter.temporalGain===1)
            T.setE(T.opacity(l),sampleGain(m));
        else if (PAIR[type] || (adapter && adapter.version >= 2 && !continuous))
            T.setE(T.opacity(l), 'Math.max(0,Math.min(100,thisComp.layer("Dove Control").effect("M")(1)));');
        else if (adapter && adapter.version >= 2)
            T.setE(T.opacity(l), 'thisComp.layer("Dove Control").effect("M")(1)>0?100:0;');
        return l;
    }
    function fxLayerOf(out, fxId) { var i, l; for (i = 1; i <= out.numLayers; i++) { l = out.layer(i); if (l.source && l.source.id === fxId) return l; } return null; }
    function without(list, gone) { var out = [], i, j, hit; for (i = 0; i < list.length; i++) { hit = false; for (j = 0; j < gone.length; j++) if (gone[j] === list[i]) { hit = true; break; } if (!hit) out.push(list[i]); } return out; }
    function dropComps(ids) { var pass; for (pass = 0; pass < 6; pass++) T.removeUnused(ids, CompItem); }

    // ---------- the host's calls ----------
    // after live.build: the inputs, the effect comp and its layer; m.adapter and the assets recorded on the instance. carried: the
    // wanted values of the instance a \u5237\u65b0 replaces (its \u65f6\u95f4\u504f\u79fb\u5e27 wish outlives the refresh, the cut value does not pass for it: review r3)
    function attach(c, host, type, params, picture, carried, replacedId, keepPair, legacyTiming, legacyBands, previousAdapter) {
        var live = g.DoveLive, m = live.metadata(host), k, p, inp = null, built = null, made = [], ids, wish = carried && finite(carried.frames) ? {frames:carried.frames} : null;
        if (!m) throw fail('\u4e0d\u662f\u5fb7\u8299\u8f6c\u573a\u3002', 'NO_TARGET');
        if (!handles(type)) throw fail('\u6ca1\u6709\u8fd9\u5f20\u7279\u6548\u5361\uff1a' + type, 'BAD_REQUEST');
        if (!ready(type)) throw missing();
        k = live.comps(m);
        if (!k.out || !k.folder || !k.stillA || !k.stillB) throw fail('\u8f6c\u573a\u7684\u9884\u5408\u6210\u6216\u5b9a\u683c\u4e0d\u5728\u4e86\u3002', 'BROKEN');
        p = defaults(type, params);
        m.adapter = {version:2, type:type, params:p, picture:m.picture === 'sequence' || picture === 'sequence' ? 'sequence' : 'stills', assets:null, writer:null, validated:false, out:null, key:null, note:'', wanted:wish};
        try {
            if(type==='gradientwipe'&&nativeMoves&&guideDefs(null).length&&(!previousAdapter||previousAdapter.gradientVersion===1)) {
                m.adapter.gradientVersion=1;
                if(previousAdapter) {
                    guardGradient(previousAdapter);
                    m.adapter.gradientPlan=previousAdapter.gradientPlan;
                }
                if(m.picture==='sequence'&&!m.rawSequence&&k.data){
                    if(k.data.depth)m.adapter.gradientDepth=k.data.depth.id;
                    if(k.data.mask)m.adapter.gradientMask=k.data.mask.id;
                }
                m.adapter.gradientPlan=gradientValues(m.adapter,params,p);
            }
            // A refreshed old card must retain its original phase sequence.
            if (type==='datamosh' && (!previousAdapter || previousAdapter.scatterVersion===1))
                m.adapter.scatterVersion=1;
            if (type==='timeslice' && !legacyBands) {
                m.adapter.bandVersion=1;
                if (m.picture==='sequence' && !m.rawSequence && k.data && k.data.mask) m.adapter.bandMask=k.data.mask.id;
                bandValues(m.adapter,params,p);
            }
            if (!PAIR[type] && m.adapter.picture !== 'sequence')
                m.adapter.stream = live.clipStream(c, m, host.id, replacedId, !!TEMPORAL[type]);
            if (PAIR[type] && !keepPair && m.adapter.picture !== 'sequence')
                m.adapter.stream = live.pairClips(c,m,host.id,replacedId);
            if (!legacyTiming && TEMPORAL[type] && m.aId && m.bId &&
                    (m.adapter.stream || m.adapter.picture==='sequence')) m.adapter.temporalGain=1;
            m.adapter.note = fit(c, m, type, wanted(m, wish ? {} : params, p));
            if (isHeritage(type)) nativeMoves.validate(m,k,type);
            inp = inputs(c, m, k, made);
            built = writeFx(c, m, k, writerParams(type, m, p, params), inp, params && params._doveLayout); made.push(built.fx);
            var outputLayer=placeFx(k.out, built.fx, type, m.adapter, m);
            if (live.splitAdapter) live.splitAdapter(m,k,outputLayer);
            if (m.adapter.temporalGain===1) m.adapter.managedMix=sampleGain(m);
        } catch (e) {
            dropMade(made);
            throw e;
        }
        m.adapter.assets = {fx:built.fx.id, s:inp.s ? inp.s.id : null, a:inp.a ? inp.a.id : null, b:inp.b ? inp.b.id : null, seq:inp.seq ? inp.seq.id : null, owned:built.owned.slice()};
        m.adapter.writer = summary(built.result); m.adapter.out = k.out.id; m.adapter.key = fxKey(m);
        ids = [built.fx.id].concat(built.owned); if (inp.s) ids.push(inp.s.id); if (inp.a) ids.push(inp.a.id); if (inp.b) ids.push(inp.b.id);
        m.assets.extra = (m.assets.extra || []).concat(ids);
        if (inp.seq) m.assets.seq = inp.seq.id;
        BR.save(host, m);
        return m;
    }
    // the effect comp built anew for this instance's OUT, window and curve (the new one first; a failure leaves the old as it is),
    // then swapped in. The old comp and what its writer owned go unless another OUT still shows them (a pasted copy's original keeps
    // its own: review r1 F1); the old proxy's null solid goes with its comp (review r1 F3). The inputs are kept (shared by a copy)
    function rebuild(host, params) {
        var live = g.DoveLive, m = live.metadata(host), a, k, c, p, inp, built, fxLayer, oldIds, solids = [], note;
        if (!m || !m.adapter) throw fail('\u8fd9\u4e0d\u662f\u7279\u6548\u5361\u7684\u8f6c\u573a\u3002', 'NO_TARGET');
        if (!ready(m.adapter.type)) throw missing();
        a = m.adapter.assets || {}; k = live.comps(m); c = host.containingComp;
        if (!k.out) throw fail('\u8f6c\u573a\u7684\u9884\u5408\u6210\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u5220\u9664\u8fd9\u4e2a\u8f6c\u573a\u540e\u91cd\u65b0\u6dfb\u52a0\u3002', 'BROKEN');
        inp = {s:item(a.s), a:item(a.a), b:item(a.b), seq:item(a.seq)};
        if ((a.s && !inp.s) || (a.a && !inp.a) || (a.b && !inp.b)) throw fail('\u7279\u6548\u7684\u8f93\u5165\u5408\u6210\u5df2\u88ab\u5220\u9664\uff1a\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a\u3002', 'NEEDS_REFRESH');
        p = wanted(m, params, defaults(m.adapter.type, merge(merge({}, m.adapter.params), params)));
        bandValues(m.adapter,params,p);
        if(m.adapter.type==='gradientwipe'){
            guardGradient(m.adapter);
            if(m.adapter.gradientVersion===1){
                m.adapter.gradientPlan=gradientValues(m.adapter,params,p);
                m.adapter.params=p;
            } else gradientValues(m.adapter,params,p);
        }
        note = fit(c, m, m.adapter.type, p);
        if (isHeritage(m.adapter.type)) {
            nativeMoves.validate(m,k,m.adapter.type);
            var graphChanged=m.adapter.out!==k.out.id || m.adapter.key!==fxKey(m);
            if (nativeMoves.edit(host,m,item(a.fx),p,graphChanged,params && params._doveSignal)) return m;
        }
        built = writeFx(c, m, k, writerParams(m.adapter.type, m, p, params), inp, params && params._doveLayout);
        fxLayer = fxLayerOf(k.out, a.fx);
        if (fxLayer) {
            var previousOpacity=m.adapter.temporalGain===1 ? T.opacity(fxLayer).expression : null;
            fxLayer.replaceSource(built.fx, false);
            if (m.adapter.temporalGain===1 && previousOpacity===m.adapter.managedMix && T.opacity(fxLayer).expressionEnabled!==false)
                T.setE(T.opacity(fxLayer),sampleGain(m));
        } else placeFx(k.out, built.fx, m.adapter.type, m.adapter, m);
        if (m.adapter.temporalGain===1) m.adapter.managedMix=sampleGain(m);
        oldIds = [a.fx].concat(a.owned || []);
        try { solids = T.solidsIn(oldIds); } catch (ignoreSolids) {}
        dropComps(oldIds);
        try { T.removeUnused(solids, FootageItem); } catch (ignoreNull) {}
        m.assets.extra = without(m.assets.extra || [], oldIds).concat([built.fx.id]).concat(built.owned);
        m.adapter.params = p; m.adapter.assets = {fx:built.fx.id, s:a.s, a:a.a, b:a.b, seq:a.seq, owned:built.owned.slice()}; m.adapter.writer = summary(built.result);
        m.adapter.out = k.out.id; m.adapter.key = fxKey(m); m.adapter.note = note;
        BR.save(host, m);
        return m;
    }
    // after the live engine's update (jsx/host.jsx): the effect comp built anew when a writer parameter changed, when OUT is a new
    // revision (live.jsx revise copies OUT with the effect layer, so the two showed one effect comp whose proxy can follow only one
    // of them: review r1 F1), or when the window or the \u8282\u594f curve moved (its time plan and P are written into the comp: review r1
    // F2). Returns what made it rebuild, or null. A card this engine cannot build keeps its comp as it is (review r1 F7)
    function sync(host, params, any) {
        var live = g.DoveLive, m = live.metadata(host), why = null;
        if (!m || !m.adapter || !ready(m.adapter.type)) return null;
        if (any) why = 'params'; else if (m.adapter.out !== m.assets.output) why = 'revision'; else if (m.adapter.key !== fxKey(m)) why = 'window';
        if (!why) return null;
        rebuild(host, params || {});
        return why;
    }
    // the live engine's status (jsx/live.jsx) for an instance of a card: the effect comp, its inputs and the effect layer in OUT must
    // be there (review r1 F6), and the comp must be the one built for this OUT, window and curve \u2014 a path that changed them without
    // sync leaves it stale, not silently wrong (review r2 F1/F2); \u5237\u65b0 builds it again
    function check(m, k) {
        var a = m.adapter && m.adapter.assets;
        if (!a) return null;
        if (m.gradientColor && (!m.adapter.gradientColor||m.adapter.gradientColor.version!==1||
            m.adapter.gradientColor.plate!==m.gradientColor.nativeColor))
            return {state:'stale',reason:'渐变原色输入记录不一致。已保留当前画面。',code:'FX_STALE'};
        if(k&&k.out&&m.adapter.gradientVersion===1&&m.adapter.gradientPlan&&(m.adapter.gradientPlan.mask&48)){
            try{gradientInput(m,k,m.adapter.gradientPlan,true);}
            catch(eGuide){return {state:'stale',reason:String(eGuide.message||eGuide),code:'DATA_MISSING'};}
        }
        if (!(item(a.fx) instanceof CompItem)) return {state:'stale', reason:'\u7279\u6548\u5408\u6210\u88ab\u5220\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a', code:'FX_MISSING'};
        if ((a.s && !(item(a.s) instanceof CompItem)) || (a.a && !(item(a.a) instanceof CompItem)) || (a.b && !(item(a.b) instanceof CompItem)) || (a.seq && !(item(a.seq) instanceof FootageItem))) return {state:'stale', reason:'\u7279\u6548\u7684\u8f93\u5165\u5408\u6210\u6216\u753b\u9762\u7d20\u6750\u88ab\u5220\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a', code:'FX_MISSING'};
        if (k && k.out instanceof CompItem && !fxLayerOf(k.out, a.fx)) return {state:'stale', reason:'\u8f6c\u573a\u91cc\u7684\u7279\u6548\u5c42\u88ab\u5220\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u653e\u56de\u53bb', code:'FX_MISSING'};
        if (m.adapter.out !== m.assets.output || m.adapter.key !== fxKey(m)) return {state:'stale', reason:'\u7279\u6548\u5408\u6210\u8fd8\u662f\u6309\u539f\u6765\u7684\u8f6c\u573a\u5efa\u7684\uff08\u753b\u9762\u3001\u957f\u5ea6\u6216\u8282\u594f\u6362\u4e86\u4e4b\u540e\u6ca1\u6709\u91cd\u5efa\uff09\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a', code:'FX_STALE'};
        return null;
    }
    // what the panel shows for an instance of a card
    function info(m) {
        var t = m.adapter.type;
        return {type:t, name:ready(t) ? nameOf(t) : t, params:merge({}, m.adapter.params), defs:ready(t) ? timeDefs(t,m.adapter) : [], pair:!!PAIR[t], crossing:!!CROSSING[t], status:STATUS[t] || '', hint:OWN[t] ? OWN[t].hint : (HINTS[t] || ''), picture:m.adapter.picture, input:m.adapter.stream ? (m.adapter.stream.kind==='pairClips' ? 'pairClips' : 'clips') : (m.adapter.picture === 'sequence' ? 'sequence' : 'held'), validated:!!m.adapter.validated, note:m.adapter.note || ''};
    }
    g.DoveAdapter = {version:'3.4.0', handles:handles, definitions:definitions, defaults:defaults, split:split, attach:attach, rebuild:rebuild, sync:sync, check:check, info:info, preflight:preflight, needsSequence:needsSequence, order:ORDER.slice(0)};
})($.global.__DoveBoot || $.global);
