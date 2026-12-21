/* \u5fb7\u8299 Dove 2.4 \u2014 \u53e0\u52a0\u5c42: effect layers that stack. ExtendScript (ES3).
   Each one is a plain AE adjustment layer over a cut, so it works on everything below it (the transition
   and every \u53e0\u52a0\u5c42 under it); any number can be stacked and each builds on the ones beneath.
   Its animation is written against the layer's own in/out points, so moving or trimming the layer in the
   timeline keeps it working, and it is untouched (zero) on its first and last frame.
   The panel recognises these layers only by the tag in the layer comment, never by name, colour or
   position: renaming, recolouring, reordering, trimming and duplicating are all safe. */
(function (g) {
    var VERSION = '3.4.0', MARK = 'DOVE_FX_V1|', LABEL = 15, SOLID = '\u5fb7\u8299 \u00b7 \u53e0\u52a0\u5c42';
    var CUTS = g.DoveCuts, JSONX = g.DoveJSON;
    if (!CUTS || CUTS.version !== VERSION || !JSONX) throw Error('\u5fb7\u8299\u5f15\u64ce\u5c1a\u672a\u521d\u59cb\u5316\u3002');

    // key, label, min, max, default, decimals, kind
    var COMMON = [
        ['durationFrames','\u65f6\u957f',4,100000,16,0],
        ['peak','\u5cf0\u503c\u4f4d\u7f6e',10,90,50,0],
        ['amount','\u5f3a\u5ea6',0,100,60,0],
        ['sustain','\u6301\u7eed',0,100,0,0]
    ];
    var TYPES = {
        flash:{name:'\u95ea\u767d', defs:[['veil','\u767d\u8272\u8986\u76d6',0,100,40,0], ['sharp','\u9510\u5ea6',0,100,45,0]], colors:{color:[1, 0.96, 0.9, 1]}},
        leak:{name:'\u6f0f\u5149', defs:[['size','\u5927\u5c0f',10,100,60,0], ['angle','\u65b9\u5411',-180,180,-20,0,'dir']], colors:{color:[1, 0.55, 0.22, 1]}},
        glow:{name:'\u67d4\u5149', defs:[['threshold','\u9608\u503c',0,100,55,0], ['radius','\u534a\u5f84',1,100,35,0]], colors:{}},
        slices:{name:'\u5207\u7247', defs:[['count','\u5207\u7247\u6570\u91cf',2,30,9,0], ['shift','\u9519\u4f4d\u8ddd\u79bb',0,100,35,0], ['seed','\u968f\u673a',1,99,7,0]], colors:{}},
        blur:{name:'\u67d4\u7126', defs:[['style','\u65b9\u5f0f',0,2,0,0,'choice']], colors:{}}
    };
    var ORDER = ['flash', 'leak', 'glow', 'slices', 'blur'];
    // Optional 5.0 controls. Keep these out of defaults() and of every
    // earlier comment until a user explicitly switches this particular card.
    var EXTRA50 = {
        flash:[], glow:[],
        leak:[['angle50','\u65b9\u5411',-180,180,-20,0,'dir']],
        slices:[['count50','\u5207\u7247\u6570\u91cf',2,24,9,0],['seed50','\u968f\u673a\u79cd\u5b50',1,99,7,0]],
        blur:[['blur50','\u6a21\u7cca\u500d\u7387',0,300,100,0],['style50','\u65b9\u5f0f',0,2,0,0,'choice']]
    };
    function fields50(t) {
        return own(EXTRA50,t) ? [['intensity50','5.0 \u5f3a\u5ea6',0,200,100,0]].concat(EXTRA50[t]) : [];
    }
    function profileKey(t,k) {
        if (!own(EXTRA50,t)) return false;
        if (k === 'response50' || k === 'intensity50' || k === '_doveOverlay50') return true;
        if (k === 'tint50') return t === 'flash' || t === 'leak';
        for (var i=0; i<EXTRA50[t].length; i++) if (EXTRA50[t][i][0] === k) return true;
        return false;
    }
    // Distinct signal/optical cards reuse stack placement, undo and identity.
    var heritage = g.DoveHeritage, nativeFx = g.DoveHeritageWriter;
    if (heritage && nativeFx) heritage.register(TYPES, ORDER);
    function extended(t) { return heritage && nativeFx && heritage.fx(t); }

    function json() { return JSONX; }
    function clone(o) { return json().parse(json().stringify(o)); }
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
    function round(v, d) { var s = Math.pow(10, d); return Math.round(v * s) / s; }
    function num(v) { return String(Math.round(v * 1000000000) / 1000000000); }
    function same(a, b) { return Math.abs(a - b) < 0.00001; }
    function defsOf(type) { return COMMON.concat(TYPES[type].defs); }
    function typeOf(name) { if (typeof name !== 'string' || !own(TYPES, name)) throw Error('\u4e0d\u652f\u6301\u7684\u53e0\u52a0\u6548\u679c\u3002'); return name; }

    // ---------- parameters ----------
    function defaults(type) {
        var list = defsOf(typeOf(type)), p = {}, i, k;
        for (i = 0; i < list.length; i++) p[list[i][0]] = list[i][4];
        for (k in TYPES[type].colors) if (own(TYPES[type].colors, k)) p[k] = clone(TYPES[type].colors[k]);
        if (extended(type)) { p.amount = heritage.fx(type).amount; p.durationFrames = heritage.fx(type).frames; }
        return p;
    }
    function cleanColor(c) {
        if (!(c instanceof Array) || c.length < 3) throw Error('\u989c\u8272\u683c\u5f0f\u4e0d\u6b63\u786e\u3002');
        var out = [], j, v;
        for (j = 0; j < 4; j++) { v = j === 3 ? 1 : Number(c[j]); if (!isFinite(v)) throw Error('\u989c\u8272\u5fc5\u987b\u4e3a\u6709\u6548\u6570\u503c\u3002'); out[j] = clamp(v, 0, 1); }
        return out;
    }
    function clean(type, p) {
        typeOf(type);
        if (!p || typeof p !== 'object' || p instanceof Array) p = {};
        var q = defaults(type), list = defsOf(type), i, k, v;
        for (i = 0; i < list.length; i++) {
            k = list[i][0]; v = own(p, k) ? Number(p[k]) : q[k];
            if (typeof v !== 'number' || !isFinite(v)) throw Error('\u65e0\u6548\u53c2\u6570\uff1a' + list[i][1]);
            q[k] = round(clamp(v, list[i][2], list[i][3]), list[i][5]);
        }
        for (k in TYPES[type].colors) if (own(TYPES[type].colors, k)) q[k] = cleanColor(own(p, k) ? p[k] : q[k]);
        if (extended(type)) {
            var mix = heritage.resolveMix(type,q,p._doveSignal);
            if (mix) q._doveSignal = mix;
        } else if (own(EXTRA50,type) && own(p,'response50')) {
            if (p.response50 !== 0 && p.response50 !== 1) throw Error('\u65e0\u6cd5\u8bc6\u522b\u8fd9\u5f20\u53e0\u52a0\u7684\u54cd\u5e94\u65b9\u5f0f\u3002');
            q.response50 = p.response50;
            list = fields50(type);
            for (i=0; i<list.length; i++) {
                k = list[i][0];
                v = own(p,k) ? p[k] : list[i][4];
                if (typeof v !== 'number' || !isFinite(v) || Math.round(v) !== v || v < list[i][2] || v > list[i][3])
                    throw Error('\u8bf7\u68c0\u67e5\u53e0\u52a0\u53c2\u6570\u300c' + list[i][1] + '\u300d\u7684\u8303\u56f4\u3002');
                q[k] = v;
            }
            if (type === 'flash' || type === 'leak') {
                var base50 = type === 'flash' ? [1,0.96,0.9,1] : [1,0.56,0.22,1];
                q.tint50 = cleanColor(own(p,'tint50') ? p.tint50 : base50);
            }
            if (q.response50 && p._doveOverlay50) q._doveOverlay50 = p._doveOverlay50;
        }
        return q;
    }
    function definitions() {
        var out = {}, i, t;
        for (i = 0; i < ORDER.length; i++) { t = ORDER[i]; out[t] = {name:TYPES[t].name, defs:defsOf(t).concat(fields50(t)), defaults:defaults(t)}; }
        return {order:ORDER, types:out};
    }

    // ---------- recognition ----------
    function metadata(l) {
        try {
            if (!l || !(l instanceof AVLayer) || typeof l.comment !== 'string' || l.comment.indexOf(MARK) !== 0) return null;
            var m = json().parse(l.comment.substring(MARK.length));
            return m && m.version === 1 && m.kind === 'fx' && typeof m.type === 'string' && own(TYPES, m.type) && m.params ? m : null;
        } catch (e) { return null; }
    }
    function isFx(l) { return !!metadata(l); }
    function save(l, m) { var text = MARK + json().stringify(m); if (l.comment !== text) l.comment = text; }

    // ---------- timing: the layer itself is the source of truth ----------
    function framesOf(l) { var fd = l.containingComp.frameDuration; return Math.max(2, Math.round((l.outPoint - l.inPoint) / fd)); }
    // The frame where the effect is strongest (on a cut: the cut).
    function peakFrame(n, peak) { return clamp(Math.round((n - 1) * peak / 100), 1, n - 2); }
    function anchorOf(l, peak) { var fd = l.containingComp.frameDuration, n = framesOf(l); return (Math.round(l.inPoint / fd) + peakFrame(n, peak)) * fd; }
    // Puts the peak frame on `anchor`, kept inside the comp (like a transition window).
    function place(l, anchor, n, peak, journal) {
        var c = l.containingComp, fd = c.frameDuration, total = Math.floor(c.duration / fd + 0.0001);
        var pre = peakFrame(n, peak), first = Math.round(anchor / fd) - pre;
        if (first < 0 || first + n > total) {
            var edge = Error('\u53e0\u52a0\u5cf0\u503c\u524d\u540e\u9700\u8981 ' + pre + ' \u5e27\u548c ' + (n - pre - 1) + ' \u5e27\u3002\u8bf7\u7f29\u77ed\u6548\u679c\u6216\u628a\u6307\u9488\u79fb\u5230\u5408\u6210\u5185\u90e8\u3002');
            edge.code = 'NO_FRAMES'; throw edge;
        }
        if (journal) {
            var was = l.startTime, low = l.inPoint, high = l.outPoint;
            journal.note(function () { l.startTime = was; l.inPoint = low; l.outPoint = high; });
        }
        l.startTime = first * fd;    // a solid has no time of its own; this keeps the in point at or after its start
        l.inPoint = first * fd; l.outPoint = (first + n) * fd;
    }

    // ---------- effects ----------
    function parade(l) { return l.property('ADBE Effect Parade'); }
    // Our effects are found by matchName + name; anything the user added to the layer is left alone.
    // Adding an effect invalidates references to the layer's other effects, so a type with several effects
    // creates them all first (prepare) and only then fetches them.
    function prepare(l, list) { for (var i = 0; i < list.length; i++) ensure(l, list[i][0], list[i][1]); }
    function ensure(l, match, name) {
        var fxs = parade(l), i, f;
        for (i = 1; i <= fxs.numProperties; i++) { f = fxs.property(i); if (f.matchName === match && f.name === name) return f; }
        f = fxs.addProperty(match); f.name = name; return f;
    }
    function clampToRange(prop, v) { if (typeof v !== 'number') return v; try { if (prop.hasMin && v < prop.minValue) v = prop.minValue; if (prop.hasMax && v > prop.maxValue) v = prop.maxValue; } catch (e) {} return v; }   // 2.7.4FIX, as in bridge.jsx
    function setV(prop, v) { v = clampToRange(prop, v); if (prop.expression) prop.expression = ''; var cur = prop.value; if (cur instanceof Array ? !arrayEq(cur, v) : !same(cur, v)) prop.setValue(v); }
    function arrayEq(a, b) { if (!(b instanceof Array) || a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false; return true; }
    function opt(prop, v) { if (prop) try { setV(prop, v); } catch (ignore) {} }
    function setE(prop, code) { if (prop.expression !== code) prop.expression = code; if (prop.expressionError) throw Error('\u5fb7\u8299\u8868\u8fbe\u5f0f\u9519\u8bef\uff1a' + prop.expressionError); }
    function opacity(l) { return l.property('ADBE Transform Group').property('ADBE Opacity'); }
    // e: 0 on the first and last frame of the layer, 1 at the peak (held for `sustain`), smooth in between.
    function envelope(p, grid) {
        return 'var L=thisLayer,fd=thisComp.frameDuration,len=Math.max(fd,L.outPoint-L.inPoint-fd);' +
            (grid ? 'var u=Math.max(0,Math.min(1,(time-L.inPoint)/len)),n=Math.max(2,Math.round(len/fd)),pk=Math.max(1,Math.min(n-1,Math.round(n*' + num(p.peak / 100) + ')))/n,s=' + num(Math.min(1, p.sustain / 100)) + ';' :
             'var u=Math.max(0,Math.min(1,(time-L.inPoint)/len)),pk=' + num(p.peak / 100) + ',s=' + num(Math.min(1, p.sustain / 100)) + ';') +
            'var d=u<pk?(pk-u)/pk:(u-pk)/(1-pk),e=d<=s?1:0.5+0.5*Math.cos(Math.PI*Math.min(1,(d-s)/Math.max(0.000001,1-s)));';
    }
    function strength(p, power, grid) { return envelope(p, grid) + 'var E=' + num(p.amount / 100) + '*Math.pow(e,' + num(power || 1) + ');'; }

    // 5.0 used a two-sided temporal Bezier [.5,0,.5,1] peaking at the cut,
    // with its right endpoint one frame beyond the final visible frame.
    // Keep that sampling grid, then gate both visible edges to the original
    // image. Full hold is deliberately exempt. Read the layer clock on each
    // frame so a layer move or a signed comp start cannot leave a stale cut.
    function envelope50(p) {
        return 'var L=thisLayer,fd=thisComp.frameDuration,n=Math.max(2,Math.round((L.outPoint-L.inPoint)/fd)-1),' +
            'j=(time-L.inPoint)/fd,k=Math.max(1,Math.min(n-1,Math.round(n*' + num(p.peak/100) + '))),u=j/n,' +
            's=' + num(p.sustain/100) + ',h=j<k?j/k:(n+1-j)/(n+1-k);' +
            'var x=Math.max(0,Math.min(1,h/Math.max(.000001,1-s))),b=x;' +
            'for(var z=0;z<6;z++){b-=(b*(1.5+b*(b-1.5))-x)/(1.5+3*b*(b-1));}' +
            'var Q=b*b*(3-2*b);if(s>=1){Q=1;}else if(j<.000001||j>=n-.000001){Q=0;}';
    }
    function num50(v) { return String(Math.round(v*1000000)/1000000); }
    // Rust supplies an ephemeral numerical plan on normal CEP edits. Reopen,
    // undo and the direct native verifier have no transport packet. Rebuild
    // their reference values from the saved, human-editable controls only.
    function transfer50(t,p) {
        var i = p.intensity50/100, r = {version:1,kind:t,intensity:p.intensity50}, a, h = p._doveOverlay50;
        if (t === 'flash') { r.gain = 3*i; r.lift = 0.12*i; }
        if (t === 'leak') {
            a = p.angle50 * Math.PI/180;
            r.gain = 100*i; r.direction = [Math.cos(a),Math.sin(a)];
        }
        if (t === 'glow') r.gain = 0.85*i;
        if (t === 'slices') r.gain = 0.06*i;
        if (t === 'blur') r.gain = 0.025*i*p.blur50/100;
        if (!h) return r;
        if (h.version !== 1 || h.kind !== t || h.intensity !== r.intensity || !closeValue(h.gain,r.gain) ||
            Math.abs(h.gain-r.gain)>1e-10 || (t === 'flash' && (!closeValue(h.lift,r.lift) || Math.abs(h.lift-r.lift)>1e-10)) ||
            (t === 'leak' && (!h.direction || !arrayEq(h.direction,r.direction)))) conflict();
        return h;
    }

    // Describe values first. A later edit can compare the previous recipe
    // to the requested one without initializing or replacing other controls.
    function recipe(type, p, c, grid, opticsRevision) {
        var r = {steps:[], mode:BlendingMode.NORMAL}, W = c.width, H = c.height;
        var v = p.response50 === 1 ? transfer50(type,p) : null, bell = v ? envelope50(p) : '';
        var visible = v ? (v.gain > 0 ? bell + 'Q>0?100:0;' : '0;') : '100;';
        function target(match, name) { r.match = match; r.name = name; }
        function value(id, v, optional) { r.steps.push({id:id, v:v, optional:!!optional}); }
        function expression(id, code) { r.steps.push({id:id, code:code}); }
        // \u95ea\u767d: the exposure opens up (in linear light, like a camera) and a veil in the light's colour lifts the frame,
        // peaking on the cut. One Exposure effect, channel by channel. (Levels cannot take expressions, and Fill on an
        // adjustment layer replaces the picture instead of tinting it.)
        if (type === 'flash') {
            target('ADBE Exposure2', 'Dove \u63d0\u4eae');
            var k = 1 + 3 * p.sharp / 100, ch = [['0008', '0009'], ['0013', '0014'], ['0018', '0019']], i;
            value('ADBE Exposure2-0001', 2);     // individual channels
            for (i = 0; i < 3; i++) {
                if (v) {
                    expression('ADBE Exposure2-' + ch[i][0], bell + 'Math.min(4,'+num(v.gain)+'*Q*Q);');
                    var offset50 = Number(num50(0.12*p.tint50[i]))*v.lift/0.12;
                    expression('ADBE Exposure2-' + ch[i][1], bell + 'Math.min(1,'+num(offset50)+'*Q*Q);');
                } else {
                    expression('ADBE Exposure2-' + ch[i][0], strength(p, k, grid) + '3*E;');
                    expression('ADBE Exposure2-' + ch[i][1], strength(p, k, grid) + num(0.22 * p.veil / 100 * p.color[i]) + '*E;');
                }
            }
            expression(null, visible);
        }
        // \u6f0f\u5149: a warm radial light drifts across the frame in one direction, screened over the picture
        else if (type === 'leak') {
            target('ADBE Ramp', 'Dove \u6f0f\u5149');
            var diag = Math.sqrt(W * W + H * H);
            var a = p.angle * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), travel = diag * 0.75, radius = diag * (0.18 + 0.5 * p.size / 100);
            var pos = envelope(p, grid) + 'var k=u-0.5;[' + num(W / 2) + '+' + num(dx * travel) + '*k,' + num(H / 2) + '+' + num(dy * travel) + '*k]';
            if (v) {
                travel = diag*0.72; radius = Number(num50(diag*0.45));
                pos = 'var L=thisLayer,fd=thisComp.frameDuration,k=(time-L.inPoint)/Math.max(fd,L.outPoint-L.inPoint-fd)-0.5;[' +
                    num(W/2)+'+('+num50(v.direction[0]*travel)+')*k,'+num(H/2)+'+('+num50(v.direction[1]*travel)+')*k]';
            }
            expression('ADBE Ramp-0001', pos + ';');
            if (v) expression('ADBE Ramp-0003', pos.replace(';[',';var c=[') + ';[c[0]+' + num(radius) + ',c[1]];');
            else expression('ADBE Ramp-0003', pos + '+[' + num(radius) + ',0];');
            value('ADBE Ramp-0002', v ? p.tint50 : p.color);
            value('ADBE Ramp-0004', [0, 0, 0, 1]);
            value('ADBE Ramp-0005', 2);
            value('ADBE Ramp-0007', 0, true);
            r.mode = BlendingMode.SCREEN;
            expression(null, v ? bell+'Math.min(100,'+num(v.gain)+'*Math.pow(Q,1.2));' : strength(p, 1.2, grid) + '100*E;');
        }
        // \u67d4\u5149: highlights bloom softly, in a warm white (the shots' own colours would push blue skies to cyan)
        else if (type === 'glow') {
            if (opticsRevision === 5 || opticsRevision === 6) {
                var width = v ? clamp(Math.round(W*0.035),8,220) : Math.max(1,Math.max(W,H)*0.07*p.radius/100);
                r.light = nativeFx.light32(v ? 165/255 : 0.4+0.005*p.threshold, width, v ? v.gain : 0.7, false, !!v);
                target(r.light[0].match,r.light[0].name);
                if (opticsRevision === 6) {
                    var fallback=recipe(type,p,c,grid,4),header=nativeFx.depthSource;
                    if (fallback.steps.pop().id!==null) conflict();
                    r.light=nativeFx.depthLight(r.light,fallback);
                    if (v) expression(null,v.gain>0?header+bell+'hDove32?(100*Q):(Q>0?100:0);':'0;');
                    else expression(null,header+strength(p,1,grid)+'hDove32?(100*E):100;');
                    return r;
                }
                if (v) expression(null,v.gain>0?bell+'100*Q;':'0;');
                else expression(null,strength(p,1,grid)+'100*E;');
                return r;
            }
            target('ADBE Glo2', 'Dove \u67d4\u5149');
            value('ADBE Glo2-0001', 2);
            // The default composites the original twice on half-alpha
            // material. Use only the glow contribution over the source.
            if (opticsRevision === 4) value('ADBE Glo2-0005', 3);
            value('ADBE Glo2-0007', 2);                       // A & B colours
            value('ADBE Glo2-0012', v ? [1,0.96,0.9,1] : [1, 0.97, 0.92, 1]);
            value('ADBE Glo2-0013', v ? [0.97,0.82,0.60,1] : [1, 0.9, 0.8, 1]);
            value('ADBE Glo2-0002', v ? 165 : 2.55 * (40 + 0.5 * p.threshold));      // AE threshold, 40\u201390 %
            value('ADBE Glo2-0003', v ? clamp(Math.round(W*0.035),8,220) : Math.max(1, Math.max(c.width, c.height) * 0.07 * p.radius / 100));
            expression('ADBE Glo2-0004', v ? bell+num(v.gain)+'*Q;' : strength(p, 1, grid) + '0.7*E;');
            expression(null, visible);
        }
        // \u5207\u7247: random horizontal bands slide one way \u2014 out with A, in with B (they jump at the peak, on the cut)
        else if (type === 'slices') {
            target('ADBE Offset', 'Dove \u5207\u7247');
            var X = W * 0.16 * p.shift / 100;
            if (v) expression('ADBE Offset-0001', bell+'var dx=(j<k-.000001?1:-1)*'+num(W*v.gain)+'*Q;['+num(W/2)+'+dx,'+num(H/2)+'];');
            else expression('ADBE Offset-0001', envelope(p, grid) + 'var E=' + num(p.amount / 100) + '*e,x=(u<pk?1:-1)*' + num(X) + '*E;[' + num(W / 2) + '+x,' + num(H / 2) + '];');
            value('ADBE Offset-0002', 0);
            if (opticsRevision === 4 && !v)
                visible = p.shift > 0 ? strength(p,1,grid)+'E>0?100:0;' : '0;';
            expression(null, visible);
        }
        // \u67d4\u7126: the frame softens around the cut (soft, horizontal or vertical)
        else if (type === 'blur') {
            var style = v ? p.style50 : p.style;
            var direction = style === 1 ? 2 : (style === 2 ? 3 : 1);
            if (opticsRevision === 3 || opticsRevision === 4) {
                // The native Gaussian introduces alpha undershoot on a
                // uniform floating-point plate. Three box passes preserve
                // coverage. Radius matches the observed 10\u201390% edge width.
                target('ADBE Box Blur2', 'Dove \u67d4\u7126');
                if (opticsRevision === 4) {
                    // Three box passes include the centre pixel. Trim the
                    // measured half-pixel excess without a dead zone at zero.
                    var radial = v ? bell+'var R=0.30*Math.min(300,'+num(Math.max(W,H)*v.gain)+'*Q);' :
                        strength(p, 1, grid)+'var R='+num(Math.max(W,H)*0.025)+'*0.30*E;';
                    expression('ADBE Box Blur2-0001',radial+'R-Math.min(0.5,0.30*R);');
                } else if (v) expression('ADBE Box Blur2-0001', bell+'0.30*Math.min(300,'+num(Math.max(W,H)*v.gain)+'*Q);');
                else expression('ADBE Box Blur2-0001', strength(p, 1, grid) + num(Math.max(c.width, c.height) * 0.025) + '*0.30*E;');
                value('ADBE Box Blur2-0002', 3);
                value('ADBE Box Blur2-0003', direction);
                value('ADBE Box Blur2-0004', opticsRevision === 4 ? 1 : 0);
            } else {
                target('ADBE Gaussian Blur 2', 'Dove \u67d4\u7126');
                if (v) expression('ADBE Gaussian Blur 2-0001', bell+'Math.min(300,'+num(Math.max(W,H)*v.gain)+'*Q);');
                else expression('ADBE Gaussian Blur 2-0001', strength(p, 1, grid) + num(Math.max(c.width, c.height) * 0.025) + '*E;');
                value('ADBE Gaussian Blur 2-0002', direction);
                // 1684170f retained 5.0's repeat-edges flag. In AE it cropped
                // the padded image before filtering. Keep its existing instances
                // identifiable, while new profiles sample the real mirror pad.
                value('ADBE Gaussian Blur 2-0003', v && opticsRevision === 1 ? 1 : 0);
            }
            expression(null, visible);
        }
        return r;
    }
    // Bands for \u5207\u7247: rectangular masks (the offset shows only inside them). Seeded, so the same settings give the same bands.
    function localMask(m) { return /^Dove \u5207\u7247 [1-9]\d*$/.test(m.name); }
    function autoBands(l,p,W,H) {
        var masks = l.property('ADBE Mask Parade'), bands = positions(p,W,H), found = 0, i, j, m, prop, path, corners;
        for (i = 1; i <= masks.numProperties; i++) {
            m = masks.property(i);
            if (!localMask(m)) continue;
            if (found >= bands.length || m.name !== 'Dove \u5207\u7247 ' + (found + 1) ||
                m.maskMode !== MaskMode.ADD || m.inverted || m.locked) conflict();
            prop = m.property('ADBE Mask Shape');
            if (!prop || prop.expression || prop.numKeys) conflict();
            path = prop.value;
            if (!path || !path.closed || !path.vertices || path.vertices.length !== 4) conflict();
            corners = vertices(bands[found++],W);
            for (j = 0; j < 4; j++) {
                if (!closeValue(path.vertices[j],corners[j]) ||
                    (path.inTangents && path.inTangents.length && !closeValue(path.inTangents[j],[0,0])) ||
                    (path.outTangents && path.outTangents.length && !closeValue(path.outTangents[j],[0,0]))) conflict();
            }
            // AE masks have native feather, expansion and opacity properties.
            // Some hosts omit these on a newly built mask.
            if (typeof m.inverted === 'boolean') {
                checkMaskControl(m,'ADBE Mask Feather',[0,0]);
                checkMaskControl(m,'ADBE Mask Offset',0);
                checkMaskControl(m,'ADBE Mask Opacity',100);
            }
        }
        if (found !== bands.length) conflict();
    }
    function checkMaskControl(m,key,v) {
        var p = m.property(key);
        if (p && (p.numKeys || p.expression || !closeValue(p.value,v))) conflict();
    }
    function closeValue(a,b) {
        var i;
        if (typeof b === 'number') return typeof a === 'number' && isFinite(a) && Math.abs(a-b) <= 0.001;
        if (!a || !b || a.length !== b.length || typeof a.length !== 'number') return false;
        for (i=0; i<b.length; i++) if (!closeValue(a[i],b[i])) return false;
        return true;
    }
    function vertices(b,W) { return [[-W * 0.1,b[0]],[W * 1.1,b[0]],[W * 1.1,b[1]],[-W * 0.1,b[1]]]; }
    function positions50(p,H) {
        var s = p.seed50, bands = [], rows = [], y = 0, h, gap, i, packet = p._doveOverlay50;
        function mul(a,b) {
            var hi = (a>>>16)*(b&65535)+(b>>>16)*(a&65535);
            return ((a&65535)*(b&65535)+((hi<<16)>>>0))>>>0;
        }
        function rand() {
            s = (s+0x9e3779b9)>>>0;
            var z = mul(s^(s>>>16),0x85ebca6b);
            z = mul(z^(z>>>13),0xc2b2ae35);
            return ((z^(z>>>16))>>>0)/4294967296;
        }
        while (y < 1) {
            h = (0.35+1.1*rand())/p.count50;
            gap = (0.2+0.9*rand())/p.count50;
            rows.push([y,Math.min(1,y+h)]); y += h + gap;
        }
        // Reject a stale packet before deleting or replacing any masks.
        if (packet) {
            if (!packet.bands || packet.bands.length !== rows.length) conflict();
            for (i=0; i<rows.length; i++) if (!closeValue(packet.bands[i],rows[i]) ||
                Math.abs(packet.bands[i][0]-rows[i][0])>1e-10 || Math.abs(packet.bands[i][1]-rows[i][1])>1e-10) conflict();
            rows = packet.bands;
        }
        for (i=0; i<rows.length && bands.length < p.count50; i++)
            if ((rows[i][1]-rows[i][0])*H>1) bands.push([rows[i][0]*H,rows[i][1]*H]);
        return bands;
    }
    function positions(p,W,H) {
        if (p.response50 === 1) return positions50(p,H);
        var s = (p.seed * 2654435761) >>> 0, list = [], y = 0, h, want = p.count;
        function rnd() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
        while (list.length < want && y < H) {
            h = H / want * (0.35 + 1.1 * rnd());
            var gap = H / want * (0.2 + 0.9 * rnd());
            if (y + h > H) h = H - y;
            if (h > 1) list.push([y, y + h]);
            y += h + gap;
        }
        return list;
    }
    function stripes(l, p, W, H) {
        var masks = l.property('ADBE Mask Parade'), i, list = positions(p,W,H);
        for (i = masks.numProperties; i >= 1; i--) if (localMask(masks.property(i))) masks.property(i).remove();
        for (i = 0; i < list.length; i++) {
            var m = masks.addProperty('ADBE Mask Atom'), sh = new Shape();
            m.name = 'Dove \u5207\u7247 ' + (i + 1);
            sh.vertices = vertices(list[i],W); sh.closed = true;
            m.property('ADBE Mask Shape').setValue(sh);
            m.maskMode = MaskMode.ADD;
        }
    }
    function clearOthers(l, type) {
        // a layer switched to another type keeps only that type's effects and masks
        var fxs = parade(l), i, f, mine = {'flash':['Dove \u63d0\u4eae'], 'leak':['Dove \u6f0f\u5149'], 'glow':['Dove \u67d4\u5149'], 'slices':['Dove \u5207\u7247'], 'blur':['Dove \u67d4\u7126']}, keep = mine[type], k, all = ['Dove \u767d\u5149'];
        for (k in mine) if (own(mine, k)) all = all.concat(mine[k]);
        for (i = fxs.numProperties; i >= 1; i--) {
            f = fxs.property(i);
            if (contains(all, f.name) && !contains(keep, f.name)) f.remove();
        }
        if (type !== 'slices') { var masks = l.property('ADBE Mask Parade'); for (i = masks.numProperties; i >= 1; i--) if (masks.property(i).name.indexOf('Dove \u5207\u7247') === 0) masks.property(i).remove(); }
    }
    function contains(list, v) { for (var i = 0; i < list.length; i++) if (list[i] === v) return true; return false; }
    function conflict() {
        var e = Error('\u53e0\u52a0\u5c42\u7684\u76ee\u6807\u5df2\u624b\u6539\u6216\u7f3a\u5931\u3002\u5df2\u4fdd\u7559\u539f\u8c03\u8282\uff0c\u8bf7\u68c0\u67e5\u6548\u679c\u6216\u65b0\u5efa\u4e00\u5f20\u5361\u3002');
        e.code = 'CUSTOM_CURVE';
        throw e;
    }
    function stepProp(layer, effect, step) {
        return step.id === null ? opacity(layer) : effect.property(step.id);
    }
    function blurPad(c,p,revision) {
        var side = Math.max(c.width,c.height), extent = side*0.04;
        if (p.response50 === 1) extent = Math.max(extent,1.6*Math.min(300,side*transfer50('blur',p).gain));
        var px = Math.ceil(extent)+4;
        if (revision === 3) return [px,px,px,px,2];
        return [Math.ceil(100+200*px/c.width),Math.ceil(100+200*px/c.height),1];
    }
    // In float projects AE Offset and Mosaic clamp even a constant plate.
    // Move the working interval into [0,1], then undo the exact affine
    // transform, in scene-linear RGB and without touching alpha. Separate
    // operations avoid offset-range restrictions and host ordering changes.
    // Profile 4 covers [-4,28]. Source layers retain their native range.
    function sampleRange(name, reverse) {
        function exposure(title,stops,black) {
            return {match:'ADBE Exposure2',name:name+' \u00b7 '+title,
                fields:[[1,1],[22,1],[3,stops],[4,black]]};
        }
        return reverse ? [exposure('\u590d\u539f\u9ed1\u4f4d',0,-0.125),exposure('\u590d\u539f\u66dd\u5149',5,0)] :
            [exposure('\u4fdd\u7559\u9ad8\u5149',-5,0),exposure('\u4fdd\u7559\u6697\u90e8',0,0.125)];
    }
    function sliceRange(l,reverse,previous) {
        var groups=sampleRange('Dove \u5207\u7247',reverse),i,j,g,f,p,x,last=0;
        for (i=0;i<groups.length;i++) {
            g=groups[i];
            f=previous ? existing(l,g) : ensure(l,g.match,g.name);
            if (previous) {
                if (f.enabled===false || f.propertyIndex<=last ||
                    (reverse ? f.propertyIndex<=previous.propertyIndex : f.propertyIndex>=previous.propertyIndex)) conflict();
                last=f.propertyIndex;
            }
            for (j=0;j<g.fields.length;j++) {
                x=g.fields[j];p=f.property(g.match+'-'+('0000'+x[0]).slice(-4));
                if (!p) conflict();
                if (previous) {
                    if (p.expression || p.numKeys || !closeValue(p.value,x[1])) conflict();
                } else setV(p,x[1]);
            }
        }
    }
    function guardBlur(l,fx,old,p,changes,revision) {
        if (revision === 4) {
            // No support effect in this profile. Check static controls
            // before changing the filter, never restore them on an edit.
            if (!changes.length) return;
            var count=fx.property('ADBE Box Blur2-0002'), repeat=fx.property('ADBE Box Blur2-0004');
            if (fx.enabled === false || !count || count.numKeys || count.expression || !closeValue(count.value,3) ||
                !repeat || repeat.numKeys || repeat.expression || !closeValue(repeat.value,1)) conflict();
            return;
        }
        if (old.response50 !== 1 && p.response50 !== 1) return;
        var c = l.containingComp, a = blurPad(c,old,revision), b = blurPad(c,p,revision), tile, prop, i;
        var deep = revision === 3, match = deep ? 'CC RepeTile' : 'ADBE Tile';
        if (old.response50 === p.response50 && old.blur50 === p.blur50 && old.intensity50 === p.intensity50) return;
        if (revision !== 1 && p.response50 === 1) {
            var edges = fx.property(deep ? 'ADBE Box Blur2-0004' : 'ADBE Gaussian Blur 2-0003');
            if (!edges || edges.numKeys || edges.expression || !closeValue(edges.value,0)) conflict();
            if (deep) {
                var passes = fx.property('ADBE Box Blur2-0002');
                if (!passes || passes.numKeys || passes.expression || !closeValue(passes.value,3)) conflict();
            }
        }
        try { tile = existing(l,{match:match,name:'Dove \u955c\u50cf\u6269\u8fb9'}); }
        catch (err) {
            var e = Error('\u65e0\u6cd5\u786e\u8ba4\u65e7\u67d4\u7126\u7684\u955c\u50cf\u6269\u8fb9\u3002\u5df2\u4fdd\u7559\u539f\u5c42\uff0c\u8bf7\u65b0\u5efa\u67d4\u7126\u540e\u518d\u542f\u7528 5.0 \u66f2\u7ebf\u3002');
            e.code = 'CUSTOM_CURVE'; throw e;
        }
        if (tile.enabled === false || tile.propertyIndex >= fx.propertyIndex) conflict();
        for (i=0; i<a.length; i++) {
            prop = tile.property(match+'-000'+(i+(deep?1:4)));
            if (!prop || prop.numKeys || prop.expression || !closeValue(prop.value,a[i]) || clampToRange(prop,b[i])!==b[i]) conflict();
            if (a[i] !== b[i]) changes.push({prop:prop,step:{v:b[i]}});
        }
    }
    function write(l, type, p, revision) {
        var c = l.containingComp, r = recipe(type, p, c, true, revision), i, s, prop;
        if (!l.adjustmentLayer) l.adjustmentLayer = true;
        clearOthers(l, type);
        if (r.light) { l.blendingMode = r.mode; nativeFx.addLight(l,r.light); }
        // Only the earlier profiles need padding. RepeTile can reflect
        // the opaque portion inside a transparent matte across the frame.
        if (type === 'blur' && revision !== 4) {
            var pad = blurPad(c,p,revision), deep = revision === 3, match = deep ? 'CC RepeTile' : 'ADBE Tile';
            var tile = ensure(l, match, 'Dove \u955c\u50cf\u6269\u8fb9');
            for (i=0; i<pad.length; i++) setV(tile.property(match+'-000'+(i+(deep?1:4))),pad[i]);
        }
        if (type === 'slices' && revision === 4) sliceRange(l,false,null);
        var effect = ensure(l, r.match, r.name);
        for (i = 0; i < r.steps.length; i++) {
            s = r.steps[i]; prop = stepProp(l, effect, s);
            if (s.code) setE(prop, s.code);
            else if (s.optional) opt(prop, s.v);
            else setV(prop, s.v);
        }
        if (type === 'slices' && revision === 4) sliceRange(l,true,null);
        if (type === 'slices') stripes(l,p,c.width,c.height);
        l.blendingMode = r.mode;
    }
    function existing(l, r) {
        var list = parade(l), found = null, i, fx;
        for (i = 1; i <= list.numProperties; i++) {
            fx = list.property(i);
            if (fx.name === r.name && fx.matchName === r.match) {
                if (found) conflict();
                found = fx;
            }
        }
        if (!found) conflict();
        return found;
    }
    // Old V1 comments can describe either kind of peak. A file created
    // with 2.8.5 may already have been edited by the frame-based engine.
    // Prefer what is actually rendered over the date of creation.
    function currentMode(l, m, effect, onGrid, continuous) {
        var i, s, prop, code, mode = null, known;
        for (i = 0; i < onGrid.steps.length; i++) {
            s = onGrid.steps[i];
            if (!s.code || s.code === continuous.steps[i].code) continue;
            prop = stepProp(l, effect, s);
            code = prop ? prop.expression : '';
            // AE 27 ExtendScript evaluates a ? b : c ? d : e from the left.
            // Use explicit comparisons so grid-authored keys remain editable.
            known = null;
            if (code === s.code) known = 'grid';
            else if (code === continuous.steps[i].code) known = 'continuous';
            if (known && mode && mode !== known) conflict();
            if (known) mode = known;
        }
        return mode || m.peakMode || (/^2\./.test(m.created) ? 'continuous' : 'grid');
    }
    function changedSteps(l, effect, before, after) {
        var changed = [], i, a, b, p;
        for (i = 0; i < before.steps.length; i++) {
            a = before.steps[i]; b = after.steps[i];
            if (a.code === b.code && (a.v === b.v || (a.v instanceof Array && arrayEq(a.v, b.v)))) continue;
            p = stepProp(l, effect, a);
            if (!p || p.numKeys > 0) conflict();
            if (a.code ? p.expression !== a.code || p.expressionEnabled === false : p.expression) conflict();
            if (!a.code && !closeValue(p.value,clampToRange(p,a.v))) conflict();
            changed.push({prop:p, step:b});
        }
        return changed;
    }

    // ---------- the shared solid behind every \u53e0\u52a0\u5c42 of one size ----------
    function folder() {
        for (var i = 1; i <= app.project.numItems; i++) { var it = app.project.item(i); if (it instanceof FolderItem && it.name === SOLID) return it; }
        return app.project.items.addFolder(SOLID);
    }
    function sourceFor(c) {
        var name = SOLID + ' ' + c.width + '\u00d7' + c.height, i, it;
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i);
            if (it instanceof FootageItem && it.mainSource instanceof SolidSource && it.name === name && it.width === c.width && it.height === c.height && same(it.pixelAspect, c.pixelAspect)) return it;
        }
        return null;
    }
    function newLayer(c) {
        var src = sourceFor(c), l;
        if (src) l = c.layers.add(src);
        else { l = c.layers.addSolid([1, 1, 1], SOLID + ' ' + c.width + '\u00d7' + c.height, c.width, c.height, c.pixelAspect, c.duration); try { l.source.parentFolder = folder(); } catch (ignore) {} }
        l.adjustmentLayer = true;
        return l;
    }

    // ---------- stacking ----------
    function dove(l) { return isFx(l) || (g.DoveBridge && g.DoveBridge.isBridge(l)) || (g.DoveRoto && g.DoveRoto.isRoto(l)) || (g.DoveCamera && g.DoveCamera.isCam(l)); }
    function covers(l, t, fd) { return l.inPoint <= t + fd / 2 && t < l.outPoint - fd / 2; }
    // Dove layers over time t, top first.
    function stackAt(c, t) {
        var out = [], i, l, fd = c.frameDuration;
        for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (covers(l, t, fd) && dove(l)) out.push(l); }
        return out;
    }
    // New layers go on top of the Dove layers at the cut, else right above the shots, else above whatever is visible there.
    function slot(c, t, cut) {
        var list = stackAt(c, t), i, l, fd = c.frameDuration;
        if (list.length) return list[0];
        if (cut) {
            var a = null, b = null;
            for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (l.id === cut.aId) a = l; if (l.id === cut.bId) b = l; }
            if (a && b) return a.index < b.index ? a : b;
            if (a || b) return a || b;
        }
        for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (CUTS.isShot(l) && covers(l, t, fd)) return l; }
        return null;
    }
    function isClear(l) { try { return typeof l.comment === 'string' && l.comment.indexOf('DOVE_CLEAR_V1|') === 0; } catch (e) { return false; } }
    function layerSlot(c, cut) {
        var fd = c.frameDuration, A = null, B = null, base, i, l;
        for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (l.id === cut.aId) A = l; if (l.id === cut.bId) B = l; }
        if (!B) return null;
        base = g.DoveCapture ? g.DoveCapture.placement(c, cut.time, A, B, 'layer', []).above : (A && A.index < B.index ? A : B);
        for (i = base.index - 1; i >= 1; i--) { l = c.layer(i); if (!covers(l, cut.time, fd) || !(dove(l) || isClear(l))) break; base = l; }
        return base;
    }
    // A full-frame transition includes the material above the selected boundary.
    // It cannot be used as a local source without expanding the scope.
    function fullAt(c, cut) {
        var B = g.DoveBridge, R = g.DoveRoto, fd = c.frameDuration, i, l, m;
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i); if (!l.enabled || !covers(l, cut.time, fd)) continue;
            if (R && R.isRoto(l) && !R.isBase(l)) return true;
            if (!B || !B.isBridge(l)) continue;
            m = B.metadata(l); if (!m || !m.scope || m.scope.mode !== 'layer') return true;
        }
        return false;
    }
    function create(c, type, p, at) {
        type = typeOf(type); p = clean(type, p);
        var l = null, src = null, made = null;
        try {
            l = newLayer(c); src = l.source;
            l.name = '\u5fb7\u8299 + ' + TYPES[type].name; l.label = LABEL;
            place(l, at.time, p.durationFrames, p.peak);
            // 2.8.2 \u4ec5 B \u53ca\u4e0b\u65b9: on top of the Dove layers right above the shot (the transition at this cut, the \u53e0\u52a0\u5c42 on it),
            // under what the user keeps above B, so it works on B and below only. \u5168\u753b\u9762: on top, as before.
            var full = at.mode === 'layer' && at.cut && fullAt(c, at.cut);
            if (full) {
                var scopeError = Error('\u6240\u9009\u8303\u56f4\u5185\u5df2\u6709\u5168\u753b\u9762\u8f6c\u573a\uff0c\u65e0\u6cd5\u4fdd\u6301\u4e0a\u65b9\u56fe\u5c42\u4e0d\u53d7\u5f71\u54cd\u3002\u8bf7\u6539\u7528\u5168\u753b\u9762\uff0c\u6216\u5148\u8c03\u6574\u56fe\u5c42\u3002');
                scopeError.code = 'SCOPE_CONFLICT'; throw scopeError;
            }
            var above = at.mode === 'layer' && at.cut && !full ? layerSlot(c, at.cut) : null;
            if (at.mode === 'layer' && (!above || !at.cut || !at.cut.bId)) {
                var missingSlot=Error('所选图层或边界已变化，请重新选择镜头。');
                missingSlot.code='SCOPE_CONFLICT'; throw missingSlot;
            }
            if (above) l.moveBefore(above); else l.moveToBeginning();
            for (var si = 1; si <= c.numLayers; si++) if (c.layer(si).id !== l.id && c.layer(si).solo) { l.solo = true; break; }
            var backend = '', bits = app.project.bitsPerChannel;
            var optics = type === 'glow' || (type === 'blur' && (bits === 16 || bits === 32)) ||
                (type === 'slices' && bits === 32) ? 4 : 2;
            if (type === 'glow' && (bits === 8 || bits === 16 || bits === 32) &&
                nativeFx && nativeFx.depthLight) optics = 6;
            if (extended(type)) {
                backend = nativeFx.write(l, type, p);
                delete p._doveSignal;
            } else { write(l, type, p, optics); delete p._doveOverlay50; }
            made = {version:1, kind:'fx', uid:'Fx_' + (new Date()).getTime().toString(36), type:type, params:p, created:VERSION, peakMode:'grid'};
            if (optics >= 3 || (type === 'blur' && own(p,'response50'))) made.opticsRevision = optics;
            if (extended(type)) { made.heritageBackend = backend; made.uid += '_' + l.id; }
            made.scope={mode:at.mode==='layer'?'layer':'full',boundaryId:at.mode==='layer'?at.cut.bId:null};
            if (at.cut) { made.aId = at.cut.aId; made.bId = at.cut.bId; made.cut = at.cut.time; }
            save(l, made);
            return l;   // 2.8.1: the user's selection is left alone
        } catch (e) {
            try { if (l) l.remove(); } catch (ignore) {}
            try { if (src && src.usedIn.length === 0) { var f = src.parentFolder; src.remove(); if (f && f.name === SOLID && f.numItems === 0) f.remove(); } } catch (ignore2) {}
            throw e;
        }
    }
    // Duration and peak come from the layer; everything else from the request.
    function update(l, p) {
        var m = metadata(l); if (!m) throw Error('\u8bf7\u9009\u62e9\u4e00\u4e2a\u5fb7\u8299\u53e0\u52a0\u5c42\u3002');
        var type = m.type, old = clean(type, m.params), c = l.containingComp, n0 = framesOf(l), next = clean(type, old);
        var i, k, step, tool = g.DoveBridge.tools, beforeComment = l.comment;
        next.durationFrames = n0;
        if (p) for (k in p) if (own(p,k) && (own(next,k) || profileKey(type,k))) next[k] = p[k];
        p = clean(type, next);
        if (extended(type)) {
            return nativeFx.update(l,m,old,p,{
                place:function () {
                    if (p.peak !== old.peak || (next.durationFrames !== n0 && p.durationFrames !== n0))
                        place(l, anchorOf(l, old.peak), p.durationFrames, p.peak, tool.journal);
                },
                save:function () {
                    // Keep unknown fields from newer or manually authored projects.
                    var key;
                    p.durationFrames = framesOf(l);
                    for (key in p) if (own(p,key) && key !== '_doveSignal') m.params[key] = p[key];
                    save(l,m);
                    if (beforeComment !== l.comment) tool.journal.note(function () { l.comment = beforeComment; });
                }
            });
        }
        var revision = m.opticsRevision || (own(old,'response50') ? 1 : 2);
        if (revision === 5 && (type !== 'glow' || !nativeFx || !nativeFx.light32)) conflict();
        if (revision === 6 && (type !== 'glow' || !nativeFx || !nativeFx.depthLight)) conflict();
        var onGrid = recipe(type, old, c, true, revision), continuous = recipe(type, old, c, false, revision);
        var fx = existing(l, onGrid), mode = currentMode(l, m, fx, onGrid, continuous);
        var prior = mode === 'continuous' ? continuous : onGrid;
        var desired = recipe(type, p, c, mode === 'grid', revision);
        var changes = changedSteps(l, fx, prior, desired);
        if (prior.light) changes = changes.concat(nativeFx.lightChanges(l,prior.light,desired.light));
        if (type === 'blur') guardBlur(l,fx,old,p,changes,revision);
        if (type === 'slices' && revision === 4 && changes.length) {
            sliceRange(l,false,fx);sliceRange(l,true,fx);
        }
        var bands = type === 'slices' && ((old.response50===1)!==(p.response50===1) ||
            (p.response50 === 1 ? old.count50 !== p.count50 || old.seed50 !== p.seed50 : old.count !== p.count || old.seed !== p.seed));
        if (p.response50 === 1 && type === 'slices' && p._doveOverlay50) positions50(p,c.height);
        if (bands) autoBands(l,old,c.width,c.height);
        if (p.peak !== old.peak || (next.durationFrames !== n0 && p.durationFrames !== n0)) {
            place(l, anchorOf(l, old.peak), p.durationFrames, p.peak, tool.journal);
        }
        for (i = 0; i < changes.length; i++) {
            step = changes[i].step;
            if (step.code) tool.setE(changes[i].prop, step.code);
            else tool.setV(changes[i].prop, step.v);
        }
        if (bands) {
            tool.journal.note(function () { stripes(l,old,c.width,c.height); });
            stripes(l,p,c.width,c.height);
        }
        p.durationFrames = framesOf(l);
        m.peakMode = mode;
        if (type === 'blur' && own(p,'response50') && !own(old,'response50')) m.opticsRevision = revision;
        // Unknown extension and user fields survive an in-place edit.
        // Temporary Rust plans are never serialized into project comments.
        for (k in p) if (own(p,k) && k !== '_doveOverlay50') {
            if (own(old,k) && (old[k] === p[k] || (p[k] instanceof Array && json().stringify(p[k])===json().stringify(old[k])))) continue;
            m.params[k] = p[k];
        }
        save(l,m);
        if (beforeComment !== l.comment) tool.journal.note(function () { l.comment = beforeComment; });
        return l;
    }
    function params(l) { var m = metadata(l); if (!m) throw Error('\u8bf7\u9009\u62e9\u4e00\u4e2a\u5fb7\u8299\u53e0\u52a0\u5c42\u3002'); var p = clean(m.type, m.params); p.durationFrames = framesOf(l); return extended(m.type) ? nativeFx.read(l,m.type,p) : p; }
    function status(l) {
        var m = metadata(l);
        if (m && extended(m.type) && nativeFx.field(m.type)) {
            if (l.adjustmentLayer || l.preserveTransparency === false)
                return {state:'stale', reason:'\u5149\u5c42\u7684\u900f\u660e\u5ea6\u4fdd\u62a4\u5df2\u6539\u53d8'};
            return {state:'ready'};
        }
        if (!l.adjustmentLayer) return {state:'stale', reason:'\u8fd9\u4e00\u5c42\u88ab\u5173\u6389\u4e86\u8c03\u6574\u56fe\u5c42\u5f00\u5173'};
        return {state:'ready'};
    }
    function remove(l) {
        var src = l.source, m = metadata(l);
        if (m && m.uid && m.created !== VERSION && g.DoveBridge.tools) g.DoveBridge.tools.purgeReplicas(m.uid);   // only 2.8.1 copied it into other pictures
        l.remove();
        try { if (src && src.usedIn.length === 0 && src.mainSource instanceof SolidSource && src.name.indexOf(SOLID) === 0) { var f = src.parentFolder; src.remove(); if (f && f.name === SOLID && f.numItems === 0) f.remove(); } } catch (ignore) {}
        g.DoveBridge.tools.tidySolidsFolder();
    }
    function select(l) {
        var c = l.containingComp, s = c.selectedLayers, i;
        for (i = 0; i < s.length; i++) if (s[i].id !== l.id) s[i].selected = false;
        if (!l.selected) l.selected = true;
    }
    function describe(l) {
        var m = metadata(l);
        if (m) return {id:l.id, kind:'fx', type:m.type, name:l.name, active:l.enabled};
        var r = g.DoveRoto && g.DoveRoto.metadata(l);
        if (r) return r.role === 'base' ? {id:l.id, kind:'rotobase', type:'', name:l.name, active:l.enabled} : {id:l.id, kind:'roto', type:r.params.style, name:l.name, active:l.enabled};
        if (g.DoveCamera && g.DoveCamera.isCam(l)) return g.DoveCamera.describe(l);
        var b = g.DoveBridge && g.DoveBridge.view(l);
        return {id:l.id, kind:'bridge', type:b ? b.preset || 'custom' : '', name:l.name, active:l.enabled};
    }
    function stackInfo(c, t) { var list = stackAt(c, t), out = [], i; for (i = 0; i < list.length; i++) out.push(describe(list[i])); return out; }

    g.DoveStack = {
        version:VERSION, mark:MARK, definitions:definitions, defaults:defaults, clean:clean, metadata:metadata, isFx:isFx,
        sampleRange:sampleRange,
        create:create, update:update, params:params, status:status, remove:remove, select:select, anchorOf:anchorOf,
        stackAt:stackAt, stackInfo:stackInfo, describe:describe, names:function (t) { return TYPES[t] ? TYPES[t].name : t; }
    };
})($.global.__DoveBoot || $.global);
