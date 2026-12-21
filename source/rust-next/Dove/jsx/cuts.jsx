/* Dove 2.7.2: the cut is the selected incoming shot B's in-point, and nothing else decides it. ES3.
   2.7.1 insisted on an adjoining preceding shot that also satisfied edge, stacking and switch rules, which
   rejected ordinary stepped edits (every clip placed above the previous one with only its in-point trimmed,
   precomps mixed in) with "no adjoining shot before the in-point"; worse, its candidate ranking was a chained
   conditional, which ExtendScript evaluates left to right, so in After Effects no candidate was ever accepted
   (Node mocks could not show this). No chained conditionals remain here. The picture is sampled from the whole
   composition at the frame before the cut and at the cut, so the preceding layer only names A and bounds
   the window; it never blocks or redirects a transition. Without a selection the playhead search of 2.7.1
   is unchanged. Sampling uses a temporary probe layer (or a temporary comp) that is removed again. */
(function (g) {
    // Only a real generated host is excluded. A user's precomp can inherit a comment;
    // a DOVE_ prefix (or even metadata for a different source) is not proof of ownership.
    // A Dove layer's parsed mark, kept by layer id while its comment stays the same (2.8.1: every status walks all layers
    // through shots(), and parsing each transition's metadata every time was much of its cost in AE). Read only here.
    var marks = {};
    function markOf(l, text, mark, codec) {
        var key = '$' + l.id, hit = marks[key];
        if (hit && hit.text === text) return hit.m;
        // Reuse the same exact-text view when a parameter edit immediately
        // rescans the shots. Keep all source checks in doveMarked.
        var m = text.substring(0, mark) === 'DOVE_BRIDGE_V1' && g.DoveBridge && g.DoveBridge.view ?
            g.DoveBridge.view(l) : codec.parse(text.substring(mark + 1));
        marks[key] = {text:text, m:m};
        return m;
    }
    function doveMarked(l) {
        try {
            var text = l.comment, mark, m, codec = g.DoveJSON;
            if (typeof text !== 'string' || !codec) return false;
            mark = text.indexOf('|');
            if (mark < 0) return false;
            var prefix = text.substring(0, mark);
            if (prefix !== 'DOVE_BRIDGE_V1' && prefix !== 'DOVE_FX_V1' && prefix !== 'DOVE_ROTO_V1' && prefix !== 'DOVE_CAM_V1') return false;
            m = markOf(l, text, mark, codec);
            if (!m || m.version !== 1) return false;
            if (prefix === 'DOVE_FX_V1') return m.kind === 'fx' && !!m.params && l.adjustmentLayer;
            if (prefix === 'DOVE_CAM_V1') return (m.kind === 'move' && !!m.params && l.nullLayer) ||
                (m.kind === 'rig' && !!m.assets && !!l.source && l.source.id === m.assets.scene);
            if (!l.source || !m.assets) return false;
            if (prefix === 'DOVE_BRIDGE_V1') return m.kind === 'bridge' && !!m.params &&
                (l.source.id === m.assets.lens || l.source.id === m.assets.output);
            return m.kind === 'roto' && ((m.role === 'base' && l.source.id === m.assets.shotA) ||
                (m.role === 'reveal' && !!m.params && (l.source.id === m.assets.mix || l.source.id === m.assets.output)));
        } catch (e) { return false; }
    }
    function sourceLayer(l) {
        try { return l instanceof AVLayer && !!l.source && (l.source instanceof FootageItem || l.source instanceof CompItem); }
        catch (e) { return false; }
    }
    // A shot is video footage or a precomp, not a solid/adjustment/title/matte.
    function isShot(l) {
        try {
            if (!sourceLayer(l) || !l.enabled || !l.hasVideo || l.adjustmentLayer || l.guideLayer || l.nullLayer) return false;
            if (l.isTrackMatte || doveMarked(l)) return false;
            if (l.source instanceof FootageItem && typeof SolidSource !== 'undefined' && l.source.mainSource instanceof SolidSource) return false;
            return true;
        } catch (e) { return false; }
    }
    // Preserve invalid selected footage IDs: dropping them would turn a failed explicit request
    // into an unrestricted search and silently apply a transition to unrelated shots.
    function selection(c) {
        var out = [], other = [], s = c.selectedLayers, i, l;
        for (i = 0; i < s.length; i++) {
            l = s[i];
            if (doveMarked(l)) continue;
            if (sourceLayer(l) && !l.adjustmentLayer && !l.nullLayer) out.push(l.id);
            else other.push(l.id);
        }
        // A selected title/shape/adjustment may accompany B. On its own it must
        // stay an explicit invalid selection, never turn into an automatic C/D search.
        return out.length ? out : other;
    }
    function hasSolo(c) { for (var i = 1; i <= c.numLayers; i++) if (c.layer(i).solo === true) return true; return false; }
    // `solo` may be passed in by a caller that already knows it (2.8.1: one walk over the layers fewer per status)
    function shots(c, solo) { var out = [], i, l; if (solo === undefined) solo = hasSolo(c); for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (isShot(l) && (!solo || l.solo === true)) out.push(l); } return out; }
    function opaqueAt(l, t) { try { return l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime(t, false) > 0.5; } catch (e) { return true; } }
    function topAt(list, t) {
        for (var i = 0; i < list.length; i++) { var l = list[i]; if (l.inPoint <= t + 0.000001 && t < l.outPoint - 0.000001 && opaqueAt(l, t)) return l; }
        return null;
    }
    function contains(ids, id) { for (var i = 0; i < ids.length; i++) if (ids[i] === id) return true; return false; }
    function get(c, id) { for (var i = 1; i <= c.numLayers; i++) if (c.layer(i).id === id) return c.layer(i); return null; }
    function result(reason, code) { return {cut:null, reason:reason, code:code}; }
    var BEFORE = '\u5207\u70b9\u524d\u753b\u9762';   // what A is called when no shot layer spans the frame before the cut
    // Which of two shots spanning the frame before the cut is the better name for A (negative: x wins): one that ends
    // exactly at the cut (a true splice), then the one that started last, then the one nearest B in
    // the stack with the layers below B first.
    function compare(x, y, b, edge, eps) {
        var jx = Math.abs(x.outPoint - edge) <= eps, jy = Math.abs(y.outPoint - edge) <= eps;
        if (jx !== jy) return jx ? -1 : 1;
        if (x.inPoint > y.inPoint + eps) return -1;
        if (x.inPoint < y.inPoint - eps) return 1;
        var ux = x.index > b.index, uy = y.index > b.index;
        if (ux !== uy) return ux ? -1 : 1;
        var dx = Math.abs(x.index - b.index), dy = Math.abs(y.index - b.index);
        if (dx !== dy) return dx < dy ? -1 : 1;
        return x.index < y.index ? -1 : 1;
    }
    // The shot the viewer sees just before the cut, for display and window bounds only. Opacity is
    // deliberately not a filter: a clip fading out at the cut is still A. Null (nothing spans that
    // frame: a gap, a title, a solid) is a valid answer, because the composition still has a picture there.
    function precedingShot(list, b, edge, fd, eps) {
        var t = edge - fd / 2, best = null, i, l;
        for (i = 0; i < list.length; i++) {
            l = list[i];
            if (l.id === b.id || l.inPoint > t + eps || l.outPoint <= t + eps) continue;
            if (!best || compare(l, best, b, edge, eps) < 0) best = l;
        }
        return best;
    }
    // Explicit selection is a constraint, never just a preference. With a selection the cut is B's in-point
    // on the frame grid; only B itself can fail. Without one, timeline edges near the playhead are matched
    // independently of any full-span overlays above the edit, and equally plausible edits ask for A and B.
    // 3.4: the cut names the edge that defined it: edge 'in' (shot B's in-point; edgeId is B) or 'out' (the out-point of
    // the upper shot that ends while B underneath runs on; edgeId is that shot, which need not be the one named A). What
    // checks later that "the cut has not moved" asks this edge (3.3.0 always asked B's in-point: a false TARGET_MOVED).
    function insideWindow(t, fd, span) {
        if (!span) return true;
        var frame = Math.round(t / fd);
        return frame > span.f0 && frame < span.f1;
    }
    function locateCut(c, t, opts) {
        opts = opts || {};
        var fd = c.frameDuration, eps = Math.max(0.000001, fd * 0.0001), solo = hasSolo(c), list = shots(c, solo), sel = [],
            raw = opts.selected || [], radius = typeof opts.radius === 'number' ? opts.radius : 2.5,
            i, j, l, best = null, ambiguous = false;
        for (i = 0; i < raw.length; i++) if (!contains(sel, raw[i])) sel.push(raw[i]);
        if (sel.length > 2) return result('\u8bf7\u53ea\u9009\u4e2d\u8981\u8854\u63a5\u7684 A\u3001B \u4e24\u4e2a\u955c\u5934\uff0c\u6216\u53ea\u9009\u4e2d\u5176\u4e2d\u4e00\u4e2a\u3002', 'SELECTION');
        for (i = 0; i < sel.length; i++) {
            l = get(c, sel[i]);
            if (!l || !isShot(l)) return result('\u9009\u4e2d\u7684\u955c\u5934\u4e0d\u53ef\u7528\u4e8e\u8f6c\u573a\uff08\u53ef\u80fd\u5df2\u5173\u95ed\u3001\u662f\u5f15\u5bfc\u56fe\u5c42\u3001\u7eaf\u8272\u6216\u8f68\u9053\u906e\u7f69\uff09\u3002\u672a\u6539\u4e3a\u5904\u7406\u5176\u4ed6\u7247\u6bb5\u3002', 'SELECTION');
            if (solo && l.solo !== true) return result('\u9009\u4e2d\u7684\u89c6\u9891\u5c42\u88ab\u5176\u4ed6\u5c42\u7684\u72ec\u663e\u5f00\u5173\u9690\u85cf\u3002\u8bf7\u5148\u5173\u95ed\u72ec\u663e\uff0c\u6216\u8ba9 A\u3001B \u4e24\u4e2a\u89c6\u9891\u5c42\u540c\u65f6\u72ec\u663e\u3002', 'SOLO');
        }
        // Explicit selection always means the incoming shot B. B can be anywhere in the stack and may be
        // a precomp; what lies before its in-point (overlaps, gaps, overlays above or below, a layer that
        // keeps running underneath) is simply the composition's picture there and never a reason to refuse.
        // With two selections, chronological starts determine A/B, never click order.
        if (sel.length) {
            var bSel = get(c, sel[0]), aSel = null, edge, before;
            if (sel.length === 2) {
                aSel = get(c, sel[1]);
                if (aSel.inPoint > bSel.inPoint + eps) { l = bSel; bSel = aSel; aSel = l; }
                if (Math.abs(aSel.inPoint - bSel.inPoint) <= eps)
                    return result('\u9009\u4e2d\u7684\u4e24\u5c42\u5165\u70b9\u76f8\u540c\uff0c\u65e0\u6cd5\u786e\u5b9a\u524d\u540e\u955c\u5934\u3002\u8bf7\u8c03\u6574\u5165\u70b9\uff0c\u6216\u53ea\u9009\u4e2d\u540e\u4e00\u4e2a\u89c6\u9891\u5c42\u3002', 'AMBIGUOUS');
            }
            edge = Math.round(bSel.inPoint / fd) * fd;
            if (edge <= eps)
                return result('\u9009\u4e2d\u89c6\u9891\u5c42\u7684\u5165\u70b9\u4f4d\u4e8e\u5408\u6210\u8d77\u70b9\uff0c\u524d\u9762\u6ca1\u6709\u53ef\u8854\u63a5\u7684\u753b\u9762\u3002\u8bf7\u9009\u62e9\u540e\u4e00\u4e2a\u89c6\u9891\u5c42\u3002', 'NO_CUT');
            if (edge >= c.duration - eps)
                return result('\u9009\u4e2d\u89c6\u9891\u5c42\u7684\u5165\u70b9\u5df2\u5728\u5408\u6210\u672b\u5c3e\uff0c\u540e\u9762\u6ca1\u6709\u753b\u9762\u53ef\u4ee5\u8854\u63a5\u3002\u8bf7\u628a\u5165\u70b9\u63d0\u524d\uff0c\u6216\u5ef6\u957f\u5408\u6210\u3002', 'NO_CUT');
            if (bSel.outPoint <= edge + eps)
                return result('\u9009\u4e2d\u89c6\u9891\u5c42\u5728\u5bf9\u9f50\u5230\u5e27\u7684\u5165\u70b9\u5904\u5c31\u5df2\u7ed3\u675f\uff0c\u6ca1\u6709\u753b\u9762\u53ef\u4ee5\u8854\u63a5\u3002\u8bf7\u5ef6\u957f\u8fd9\u4e00\u5c42\u3002', 'NO_CUT');
            before = aSel || precedingShot(list, bSel, edge, fd, eps);
            return {cut:{time:edge, aId:before ? before.id : null, bId:bSel.id, aName:before ? before.name : BEFORE, bName:bSel.name, distance:Math.abs(edge - t), edge:'in', edgeId:bSel.id}, reason:'', code:''};
        }
        function offer(a, b, edge, joined, side) {
            var e = Math.round(edge / fd) * fd, d = Math.abs(e - t),
                // Smaller span beyond the overlap edge favours a local edit over a whole-comp overlay.
                tail = joined ? 0 : Math.max(0, a.outPoint - e) + Math.max(0, e - b.inPoint),
                cand = {time:e, a:a, b:b, d:d, joined:joined, tail:tail, side:side};
            if (e <= eps || e >= c.duration - eps || d > radius + eps || !insideWindow(e, fd, opts.span)) return;
            if (!(a.inPoint <= e - fd / 2 + eps && a.outPoint > e - fd / 2 + eps &&
                  b.inPoint <= e + fd / 2 + eps && b.outPoint > e + fd / 2 + eps)) return;
            // Subframe rounding must never close a real gap.
            if (joined && Math.abs(a.outPoint - b.inPoint) > eps) return;
            if (best && best.a.id === a.id && best.b.id === b.id && Math.abs(best.time - e) < eps) return;
            // Plain if/else on purpose: ExtendScript evaluates an unparenthesised a ? b : c ? d : e as
            // (a ? b : c) ? d : e, which is why 2.7.1's chained ranking never accepted a candidate in After Effects.
            var order = 0;
            if (!best) order = -1;
            else if (d < best.d - eps) order = -1;
            else if (d > best.d + eps) order = 1;
            else if (joined !== best.joined) order = joined ? -1 : 1;
            else if (tail < best.tail - eps) order = -1;
            else if (tail > best.tail + eps) order = 1;
            if (order < 0) { best = cand; ambiguous = false; }
            else if (order === 0) ambiguous = true;
        }
        for (i = 0; i < list.length; i++) {
            var a = list[i];
            for (j = 0; j < list.length; j++) {
                var b = list[j];
                if (a.id === b.id) continue;
                if (Math.abs(a.outPoint - b.inPoint) <= eps) offer(a, b, b.inPoint, true, 'in');
                // Overlap: consider only the chosen pair's stacking, not unrelated upper layers.
                else {
                    if (a.inPoint < b.inPoint - eps && a.outPoint > b.inPoint + eps && b.index < a.index)
                        offer(a, b, b.inPoint, false, 'in');
                    if (b.inPoint < a.outPoint - eps && b.outPoint > a.outPoint + eps && a.index < b.index)
                        offer(a, b, a.outPoint, false, 'out');
                }
            }
        }
        if (ambiguous) return result('\u6b64\u5904\u6709\u591a\u7ec4\u53ef\u80fd\u7684\u955c\u5934\u8854\u63a5\uff0c\u8bf7\u540c\u65f6\u9009\u4e2d\u8981\u5904\u7406\u7684 A\u3001B \u4e24\u5c42\u3002\u672a\u81ea\u52a8\u8df3\u5230\u5176\u4ed6\u7247\u6bb5\u3002', 'AMBIGUOUS');
        if (!best) return result('\u64ad\u653e\u5934\u9644\u8fd1\u672a\u627e\u5230\u5207\u70b9\u3002\u8bf7\u9009\u4e2d\u8981\u8854\u63a5\u7684 A\u3001B\uff0c\u5e76\u628a\u64ad\u653e\u5934\u653e\u5230\u4ea4\u754c\u5904\u3002', 'NO_CUT');
        // The pair located the edit; the shot on top just before it names A, because an overlapping pair's
        // lower member is often a long background rather than what the viewer saw last (stepped edits).
        var shown = best.joined ? best.a : (precedingShot(list, best.b, best.time, fd, eps) || best.a);
        // (the edge layer of an out-point cut is the pair's a: `shown` may be another layer that also covers the frame before)
        return {cut:{time:best.time, aId:shown.id, bId:best.b.id, aName:shown.name, bName:best.b.name, distance:best.d, edge:best.side, edgeId:best.side === 'out' ? best.a.id : best.b.id}, reason:'', code:''};
    }
    // 3.4: the cut at the out-point of shot a over shot b again, from its two layers (\u5237\u65b0, a selected transition, Roto
    // \u91cd\u65b0\u8ba1\u7b97): exactly locateCut's third offer and its naming of A, wherever the time indicator is. Null when the two no
    // longer make that cut (a is not above b any more, a's out-point is outside b, either is no shot or hidden by a solo).
    function edgeCut(c, a, b) {
        var fd = c.frameDuration, eps = Math.max(0.000001, fd * 0.0001), list, e, shown;
        if (!a || !b || a.id === b.id) return null;
        list = shots(c);
        if (!listed(list, a) || !listed(list, b)) return null;
        if (Math.abs(a.outPoint - b.inPoint) <= eps) return null;   // abutting: that cut is b's in-point
        if (!(b.inPoint < a.outPoint - eps && b.outPoint > a.outPoint + eps && a.index < b.index)) return null;
        e = Math.round(a.outPoint / fd) * fd;
        if (e <= eps || e >= c.duration - eps) return null;
        if (!(a.inPoint <= e - fd / 2 + eps && a.outPoint > e - fd / 2 + eps &&
              b.inPoint <= e + fd / 2 + eps && b.outPoint > e + fd / 2 + eps)) return null;
        shown = precedingShot(list, b, e, fd, eps) || a;
        return {time:e, aId:shown.id, bId:b.id, aName:shown.name, bName:b.name, distance:0, edge:'out', edgeId:a.id};
    }
    function listed(list, l) { for (var i = 0; i < list.length; i++) if (list[i].id === l.id) return true; return false; }
    // 3.3 (deep): a new transition is anchored at the frozen time indicator, which is its peak. A cut is optional: the
    // nearest real edit within `radius` seconds of the anchor is the cut (A and B as locateCut names them) and the anchor
    // stays where it is; without one, B is the shot seen at the anchor, A is null (the composition's own picture before
    // it) and the cut coincides with the anchor. `selected` (\u6240\u9009\u56fe\u5c42\u53ca\u4e0b\u65b9): the one chosen shot is B.
    function anchorAt(c, t, selected, radius, span) {
        var fd = c.frameDuration, eps = Math.max(0.000001, fd * 0.0001), at = Math.round(t / fd) * fd, r, b, found, top, out;
        if (at < fd - eps) return result('\u65f6\u95f4\u6307\u793a\u5668\u5728\u5408\u6210\u8d77\u70b9\uff0c\u524d\u9762\u6ca1\u6709\u753b\u9762\u3002', 'NO_CUT');
        if (at >= c.duration - eps) return result('\u65f6\u95f4\u6307\u793a\u5668\u5728\u5408\u6210\u672b\u5c3e\uff0c\u540e\u9762\u6ca1\u6709\u753b\u9762\u3002', 'NO_CUT');
        r = typeof radius === 'number' && radius >= 0 ? radius : 0;
        selected = selected || [];
        // Never substitute an unrelated cut for an explicit pair.
        if (selected.length >= 2) {
            found = locateCut(c, at, {selected:selected});
            if (!found.cut) return found;
            b = get(c, found.cut.aId);
            var outgoing = edgeCut(c, b, get(c, found.cut.bId));
            if (outgoing && outgoing.edgeId === b.id && Math.abs(outgoing.time-at) < Math.abs(found.cut.time-at)) {
                outgoing.aId = b.id; outgoing.aName = b.name;
                outgoing.distance = Math.abs(outgoing.time - at);
                found.cut = outgoing;
            }
            if (!b || b.outPoint < found.cut.time - eps || Math.abs(found.cut.time - at) > r + eps)
                return result('\u6240\u9009\u4e24\u6bb5\u6ca1\u6709\u5728\u6307\u9488\u9644\u8fd1\u8854\u63a5\uff0c\u8bf7\u79fb\u5230\u4e24\u6bb5\u955c\u5934\u7684\u4ea4\u754c\u3002', 'SELECTION');
            found.cut.anchor = at;
            return found;
        }
        if (selected.length === 1) {
            b = get(c, selected[0]);
            if (!b || !isShot(b)) return result('\u9009\u4e2d\u7684\u56fe\u5c42\u4e0d\u53ef\u7528\u4e8e\u8f6c\u573a\uff08\u53ef\u80fd\u5df2\u5173\u95ed\u3001\u662f\u5f15\u5bfc\u56fe\u5c42\u3001\u7eaf\u8272\u6216\u8f68\u9053\u906e\u7f69\uff09\u3002', 'SELECTION');
            if (!(b.inPoint <= at + eps && at < b.outPoint - eps)) return result('\u9009\u4e2d\u7684\u56fe\u5c42\u5728\u5f53\u524d\u65f6\u95f4\u6ca1\u6709\u53ef\u89c1\u753b\u9762\uff0c\u8bf7\u628a\u65f6\u95f4\u6307\u793a\u5668\u79fb\u5230\u5b83\u7684\u8303\u56f4\u5185\u3002', 'SELECTION');
            if (insideWindow(b.inPoint, fd, span) && Math.abs(Math.round(b.inPoint / fd) * fd - at) <= r + eps) { found = locateCut(c, at, {selected:[b.id]}); if (found.cut) { found.cut.anchor = at; return found; } }
            return {cut:{time:at, aId:null, bId:b.id, aName:BEFORE, bName:b.name, distance:0, explicit:true, anchor:at}, reason:'', code:''};
        }
        found = locateCut(c, at, {radius:r, span:span});
        if (found.cut) { found.cut.anchor = at; return found; }
        top = topAt(shots(c), at + fd / 2);
        if (!top) return result(found.code === 'AMBIGUOUS' ? found.reason : '\u65f6\u95f4\u6307\u793a\u5668\u4e0b\u9762\u6ca1\u6709\u53ef\u4ee5\u8854\u63a5\u7684\u753b\u9762\uff08\u7a7a\u9699\u3001\u6807\u9898\u6216\u7eaf\u8272\uff09\u3002', found.code === 'AMBIGUOUS' ? 'AMBIGUOUS' : 'NO_TARGET');
        out = {cut:{time:at, aId:null, bId:top.id, aName:BEFORE, bName:top.name, distance:0, explicit:true, anchor:at}, reason:'', code:''};
        if (found.code) out.nearby = {code:found.code, reason:found.reason};   // what kept the nearby edit from being the cut (a pair card says so)
        return out;
    }
    function findCut(c, t, opts) { return locateCut(c, t, opts).cut; }
    function describeFailure(c, t, opts) { return locateCut(c, t, opts).reason; }

    // ---------- sampling ----------
    function samplerExpression(index, cols, rows) {
        return 'var l=thisComp.layer(' + index + '),r=[],c,x,y,C=' + cols + ',R=' + rows + ';\n' +
            'for(y=0;y<R;y++){for(x=0;x<C;x++){c=l.sampleImage([(x+0.5)*l.width/C,(y+0.5)*l.height/R],[l.width/C/4,l.height/R/4],true,time);' +
            'r.push(c[0]+","+c[1]+","+c[2]+","+c[3]);}}\nr.join(";");';
    }
    function readGrid(prop, time, count) {
        var value = prop.valueAtTime(time, false);
        if (prop.expressionError) throw Error('AE \u53d6\u8272\u8868\u8fbe\u5f0f\u65e0\u6cd5\u8ba1\u7b97\uff1a' + prop.expressionError);
        var text = value && typeof value.text !== 'undefined' ? value.text : String(value), rows = text.split(';'), out = [], i, j, n, row;
        if (rows.length !== count) throw Error('AE \u672a\u8fd4\u56de\u5b8c\u6574\u7684\u753b\u9762\u91c7\u6837\u3002');
        for (i = 0; i < rows.length; i++) {
            n = rows[i].split(','); row = [];
            for (j = 0; j < 4; j++) { row[j] = Number(n[j]); if (!isFinite(row[j])) row[j] = 0; row[j] = Math.max(0, Math.min(1, row[j])); }
            out.push(row);
        }
        return out;
    }
    function probe(comp, index, t, cols, rows) {
        var layer = null, grid = null, failed = null;
        try {
            layer = comp.layers.addText(''); layer.enabled = false; layer.name = '__Dove_Probe';
            var prop = layer.property('ADBE Text Properties').property('ADBE Text Document');
            prop.expression = samplerExpression(index + 1, cols, rows);   // the probe sits on top, so indices shift by one
            grid = readGrid(prop, t, cols * rows);
        } catch (e) { failed = e; }
        try { if (layer) layer.remove(); } catch (ignore) {}
        if (failed) throw failed;
        return grid;
    }
    // Grid of colours of one shot at time t (cols \u00d7 rows regions).
    function sampleGrid(shot, t, cols, rows) { return probe(shot.containingComp, shot.index, t, cols, rows); }
    // Grid of colours of a whole composition at time t, rendered through a wrapper comp at a quarter of its resolution
    // (2.8.1: a 4K picture rendered whole for every sample ran AE out of memory). Within batch() (host.jsx runs every
    // operation in one) a composition keeps its wrapper until release() or the end of the operation, always before the
    // operation's undo step closes; outside a batch each sample makes and removes its own. A sample AE cannot render (out
    // of memory, an internal error) is read again at an eighth of the resolution after one purge of the image cache (never
    // of the undo history); that composition then stays at an eighth for the rest of the operation.
    var RES = 4, RETRY_RES = 8, probes = null, lowered = null, purged = false;
    // Removes the wrappers made so far (the batch keeps what it learnt about failures). Whoever may next remove or replace
    // a composition it sampled calls this first: a wrapper keeps its composition in use, and Dove only removes unused ones.
    function release() {
        if (!probes) return;
        for (var k in probes) if (Object.prototype.hasOwnProperty.call(probes, k)) try { probes[k].remove(); } catch (ignore) {}
        probes = {};
    }
    function batch(work) {
        if (probes) return work();
        probes = {}; lowered = {}; purged = false;
        try { return work(); }
        finally { release(); probes = null; lowered = null; }
    }
    function wrapperOf(comp, res) {
        var key = '$' + comp.id + 'x' + res, w = probes ? probes[key] : null;
        if (w) return w;
        w = app.project.items.addComp('__Dove_Probe_' + comp.id, comp.width, comp.height, comp.pixelAspect, comp.duration, comp.frameRate);
        try { w.resolutionFactor = [res, res]; } catch (ignoreRes) {}
        try { var l = w.layers.add(comp); l.startTime = 0; } catch (e) { try { w.remove(); } catch (ignore) {} throw e; }
        if (probes) probes[key] = w;
        return w;
    }
    function sampleAt(comp, t, cols, rows, res) {
        var wrap = null, grid = null, failed = null;
        try { wrap = wrapperOf(comp, res); grid = probe(wrap, 1, t, cols, rows); } catch (e) { failed = e; }
        if (!probes) try { if (wrap) wrap.remove(); } catch (ignore) {}
        if (failed) throw failed;
        return grid;
    }
    // Sample one comp at multiple times/resolutions in one AE text evaluation.
    // Keep sampleImage's radius, time, alpha and render resolution identical.
    // If a project or host cannot return all cells, discard the entire batch
    // and use the existing individual reads, including their low-memory retry.
    function sampleSeries(comp, specs) {
        var wrapper = null, layer = null, all = null, out = [], i, s, count = 0, size, prop;
        var expr = 'var l=thisComp.layer(2),r=[],c,x,y,C,R,t;\n';
        for (i = 0; i < specs.length; i++) {
            s = specs[i]; count += s[1] * s[2];
            expr += 'C=' + s[1] + ';R=' + s[2] + ';t=' + s[0] + ';\n' +
                'for(y=0;y<R;y++){for(x=0;x<C;x++){c=l.sampleImage([(x+0.5)*l.width/C,(y+0.5)*l.height/R],[l.width/C/4,l.height/R/4],true,t);' +
                'r.push(c[0]+","+c[1]+","+c[2]+","+c[3]);}}\n';
        }
        try {
            wrapper = wrapperOf(comp, lowered && lowered['$'+comp.id] ? RETRY_RES : RES);
            layer = wrapper.layers.addText(''); layer.enabled = false; layer.name = '__Dove_Probe';
            prop = layer.property('ADBE Text Properties').property('ADBE Text Document');
            prop.expression = expr + 'r.join(";");';
            all = readGrid(prop, specs[0][0], count);
        } catch (unsupported) { all = null; }
        try { if (layer) layer.remove(); } catch (gone) {}
        if (!probes) try { if (wrapper) wrapper.remove(); } catch (gone2) {}
        count = 0;
        for (i = 0; i < specs.length; i++) {
            s = specs[i]; size = s[1] * s[2];
            out.push(all ? all.slice(count, count + size) : sampleComp(comp, s[0], s[1], s[2]));
            count += size;
        }
        return out;
    }
    function sampleComp(comp, t, cols, rows) {
        var key = '$' + comp.id;
        if (!lowered || !lowered[key]) {
            try { return sampleAt(comp, t, cols, rows, RES); }
            catch (first) {
                if (lowered) lowered[key] = true;
                if (!purged) { try { app.purge(PurgeTarget.IMAGE_CACHES); } catch (ignorePurge) {} purged = !!probes; }
            }
        }
        try { return sampleAt(comp, t, cols, rows, RETRY_RES); }
        catch (second) { throw Error('\u753b\u9762\u592a\u590d\u6742\uff0cAE \u6ca1\u80fd\u8bfb\u53d6\u753b\u9762\uff08\u5df2\u6e05\u7406\u7f13\u5b58\u5e76\u964d\u4f4e\u5206\u8fa8\u7387\u91cd\u8bd5\uff09\uff1a' + (second.message || second)); }
    }
    // Most weighted colour family, favouring saturated regions so a vivid accent beats grey sky.
    function dominant(grid) {
        var buckets = {}, best = null, i, j, c, hi, lo, sat, key, b, w;
        for (i = 0; i < grid.length; i++) {
            c = grid[i]; if (c[3] < 0.02) continue;
            hi = Math.max(c[0], c[1], c[2]); lo = Math.min(c[0], c[1], c[2]); sat = hi > 0 ? (hi - lo) / hi : 0;
            w = c[3] * (0.35 + sat) * (0.4 + hi);
            key = Math.round(c[0] * 5) + '/' + Math.round(c[1] * 5) + '/' + Math.round(c[2] * 5);
            b = buckets[key] || (buckets[key] = {w:0, c:[0, 0, 0]});
            b.w += w; for (j = 0; j < 3; j++) b.c[j] += c[j] * w;
        }
        for (key in buckets) if (Object.prototype.hasOwnProperty.call(buckets, key)) if (!best || buckets[key].w > best.w) best = buckets[key];
        if (!best || best.w <= 0) return null;
        return [best.c[0] / best.w, best.c[1] / best.w, best.c[2] / best.w, 1];
    }
    function sampleShotColor(shot, t) {
        var color = dominant(sampleGrid(shot, t, 4, 4));
        if (!color) throw Error('\u8fd9\u4e00\u5e27\u6ca1\u6709\u53ef\u53d6\u7684\u989c\u8272\u3002');
        return color;
    }

    g.DoveCuts = {version:'3.4.0', findCut:findCut, locateCut:locateCut, edgeCut:edgeCut, anchorAt:anchorAt, describeFailure:describeFailure, selection:selection, isShot:isShot, shots:shots, topAt:topAt,
        sampleGrid:sampleGrid, sampleComp:sampleComp, sampleSeries:sampleSeries, batch:batch, release:release, dominant:dominant, sampleShotColor:sampleShotColor};
})($.global.__DoveBoot || $.global);
