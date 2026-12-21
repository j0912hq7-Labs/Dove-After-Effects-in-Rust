/* \u5fb7\u8299 Dove 2.8.3 \u2014 the live transition engine (struct 5). ES3.
   2.8.2 rendered every frame of a transition's window to PNG first: on the user's 4K 32 bpc edit (Roto Brush, lens blur,
   Lumetri; about 25 s a frame) one card took a quarter of an hour, and its 300 % mirrored margins at 32 bpc (1.2 GB a
   buffer, four of them) took AE down with \u7269\u4f53\u5339\u914d. Now only TWO frames are rendered: A's last before the cut and B's
   first (jsx/capture.jsx, a two-frame window). In any frame of a transition one side is the picture the composition
   renders anyway (A before the cut, B after it) and the other is a still. So a transition is ONE layer in the
   composition: \u5fb7\u8299 \u00b7 <card>, a precomp (OUT) with Collapse Transformations on. Inside it, adjustment layers work on the
   layers below it in the composition (AE does that with a collapsed precomp, blending modes pass through: measured
   2026-10-23), the stills sit on top, revealed or wiped through a transition map made from the two stills.
   The map is small (long side 960): its parts are the panel's small copies of the stills (js/stills.js makes them in
   its own Node, with the depth of B from the bundled Depth Anything model when \u6df1\u5ea6\u56fe is used), so AE renders it in a
   blink and Gradient Wipe / Displacement Map stretch it to the frame. A new card, another length, another curve or
   other weights change the layer in place: nothing is rendered again. Only \u5237\u65b0 takes the two stills again. */
(function (g) {
    var VERSION = '3.4.0', STRUCT = 5, BUILD = 'com.local.dove.rust/3.4.0', CONTROL = 'Dove Control', BEFORE = '\u5207\u70b9\u524d\u753b\u9762', SMALL = 960;
    var BR = g.DoveBridge, CUTS = g.DoveCuts, JSONX = g.DoveJSON, CAP = g.DoveCapture;
    if (!BR || BR.version !== VERSION || !CUTS || CUTS.version !== VERSION || !JSONX || !CAP || CAP.version !== VERSION) throw Error('\u5fb7\u8299\u5f15\u64ce\u5c1a\u672a\u521d\u59cb\u5316\u3002');
    var T = BR.tools;
    var fx = T.fx, named = T.named, setV = T.setV, setE = T.setE, on = T.on, opacity = T.opacity, nest = T.nest, layerNamed = T.layerNamed, findLayer = T.findLayer, item = T.item, num = T.num;

    function trace(name){if(g.DoveRustHost && g.DoveRustHost.mark)g.DoveRustHost.mark(name);}
    function json() { return JSONX; }
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
    function same(a, b) { return Math.abs(a - b) < 0.00001; }
    function fail(message, code) { var e = Error(message); e.code = code; return e; }
    function tr(layer, match) { return layer.property('ADBE Transform Group').property(match); }
    function merge(p, over) { var k; if (over) for (k in over) if (own(over, k)) p[k] = over[k]; return p; }

    // An internal, unreleased trial read alpha from the collapsed OUT.
    // It cannot see the main comp. Never create or silently revive that graph.
    function guardTrial(m) {
        if(m.vrAlpha && (m.vrAlpha.side || m.vrAlpha.post || m.vrAlpha.version!==1))
            throw fail('\u8fd9\u662f\u900f\u660e\u5ea6\u6d4b\u8bd5\u7248\u7684\u8272\u6563\u5c42\u3002\u539f\u7ed3\u679c\u5df2\u4fdd\u7559\uff0c\u8bf7\u5148\u65b0\u5efa\u540c\u6b3e\u5e76\u6838\u5bf9\u753b\u9762\u3002','OWNERSHIP_CONFLICT');
    }

    // ---------- metadata ----------
    function metadata(l) { var m = BR.metadata(l); return m && m.struct === STRUCT ? m : null; }
    function view(l) { var m = BR.view(l); return m && m.struct === STRUCT ? m : null; }
    function isLive(l) { try { return !!view(l); } catch (e) { return false; } }
    function save(l, m) {
        // A property setter can change the text and still report an error.
        // Arm a separate restoration before the write. A failed key verifier
        // cannot keep the journal from restoring the original metadata.
        if (T.journal.open()) {
            var before = l.comment;
            T.journal.note(function () {
                if (l.comment !== before) l.comment = before;
                if (l.comment !== before) throw fail('\u6ce8\u91ca\u6ca1\u6709\u5b8c\u5168\u6062\u590d\u3002','RESTORE_MISMATCH');
            });
        }
        BR.save(l, m);
    }
    function traceTime(name) { if (g.DoveRustHost && g.DoveRustHost.mark) g.DoveRustHost.mark(name); }

    // the map's size: the frame's shape, long side at most SMALL (js/stills.js uses the same rule)
    function smallSize(W, H) { var k = Math.min(1, SMALL / Math.max(W, H)); return [Math.max(16, Math.round(W * k)), Math.max(16, Math.round(H * k))]; }

    // ---------- small builders ----------
    function newComp(folder, like, name) { return T.newComp(folder, like, name); }
    function smallComp(folder, like, name, size) {
        var q = app.project.items.addComp(name, size[0], size[1], like.pixelAspect, like.duration, like.frameRate);
        try { q.bgColor = [0, 0, 0]; } catch (ignoreBg) {}
        q.parentFolder = folder;
        return q;
    }
    function adjustment(comp, name, folder) { var l = T.solid(comp, [1, 1, 1], name, folder); l.adjustmentLayer = true; return l; }
    // in and out of a layer whose source is endless (solids, stills, comps as long as the composition)
    function setSpan(l, a, b) { if (a >= l.outPoint) { l.outPoint = b; l.inPoint = a; } else { l.inPoint = a; l.outPoint = b; } }
    function span(l, a, b) {
        var i0 = l.inPoint, o0 = l.outPoint;
        if (same(i0, a) && same(o0, b)) return;
        setSpan(l, a, b);
        T.journal.note(function () { setSpan(l, i0, o0); });
    }
    // For a plain trim with real source handles, the opposite picture must
    // advance at the same comp time. Never change the user's original layers.
    function plainFrame(l, c, allowRetiming, colorPlate, centeredPlate) {
        var s = l && l.source, a, p, v, r, o, st;
        if (!s || !l.enabled || l.adjustmentLayer || l.guideLayer || l.nullLayer || l.threeDLayer ||
                l.parent || (!allowRetiming && l.timeRemapEnabled) || l.collapseTransformation || l.hasTrackMatte || l.isTrackMatte ||
                l.blendingMode !== BlendingMode.NORMAL || !same(l.stretch, 100) || l.frameBlending || l.motionBlur ||
                (!centeredPlate && (s.width !== c.width || s.height !== c.height)) || !same(s.pixelAspect, c.pixelAspect) ||
                (!colorPlate && l.property('ADBE Mask Parade').numProperties) || (!allowRetiming && l.property('ADBE Effect Parade').numProperties)) return false;
        st = l.property('ADBE Layer Styles');
        // AE exposes every possible style even on a fresh layer. Only an
        // enabled style contributes pixels; an empty list is not required.
        var si, sf;
        if (st) for (si = 1; si <= st.numProperties; si++) {
            sf = st.property(si);
            if (sf.matchName !== 'ADBE Blend Options Group' && sf.enabled) return false;
        }
        a = tr(l,'ADBE Anchor Point'); p = tr(l,'ADBE Position'); v = tr(l,'ADBE Scale');
        r = tr(l,'ADBE Rotate Z'); o = opacity(l);
        return !a.isTimeVarying && !p.isTimeVarying && !p.dimensionsSeparated && !v.isTimeVarying && !r.isTimeVarying && !o.isTimeVarying &&
            same(a.value[0], s.width / 2) && same(a.value[1], s.height / 2) && same(p.value[0], c.width / 2) &&
            same(p.value[1], c.height / 2) && same(v.value[0], 100) && same(v.value[1], 100) && same(r.value, 0) && (colorPlate ? o.value>=0 && o.value<=100 : same(o.value, 100));
    }
    // A neutral chain of precomps may wrap an ordinary opaque movie.
    // Verify the whole frame range, timing and transforms at each link.
    // A second layer, crop, alias/proxy, matte or animated transform stops
    // this proof. General composites remain on the normal alpha-aware path.
    function plainVideo(s,c,depth) {
        try {
            if (!s || s.useProxy) return false;
            if (s instanceof FootageItem)
                return !!s.mainSource && !s.footageMissing && !s.mainSource.isStill && s.mainSource.hasAlpha===false;
            if (depth<=0 || !(s instanceof CompItem) || s.numLayers!==1 || s.width!==c.width || s.height!==c.height ||
                !same(s.pixelAspect,c.pixelAspect) || !same(s.frameDuration,c.frameDuration) || !isFinite(s.duration) ||
                !(s.duration>0) || !same(s.displayStartTime,0)) return false;
            var child=s.layer(1),next=child.source;
            if (child.solo || !child.hasVideo || !plainFrame(child,s) || !next ||
                !same(child.startTime,0) || child.inPoint>0.000001 || child.outPoint<s.duration-0.000001 ||
                !same(next.frameDuration,s.frameDuration) || !isFinite(next.duration) || next.duration<s.duration-0.000001) return false;
            return plainVideo(next,s,depth-1);
        } catch (uncertain) { return false; }
    }
    function hasPicture(l, c, verifiedNested) {
        if (!plainFrame(l, c) || l.source.useProxy) return false;
        var s = l.source, base;
        if (s instanceof FootageItem) return !s.mainSource.isStill && !s.mainSource.hasAlpha && !s.footageMissing;
        if (!(s instanceof CompItem) || s.numLayers < 1) return false;
        if (verifiedNested && plainVideo(s,c,3)) return true;
        base = s.layer(s.numLayers);
        return base.source && base.source.mainSource instanceof SolidSource &&
            base.inPoint <= 0 && base.outPoint >= s.duration - 0.00001 && plainFrame(base, s);
    }
    // Strictly limited to two adjacent, full-frame remapped video shots.
    // Copy the clip-local remap and static colour correction only. References,
    // animation on an effect, mattes and composites need a different sampler.
    function insideClip(l, c, first, last) {
        var s = l.source, effects, f, p, i, j, r, k, v, prev = null, moved = 0;
        if (!l.timeRemapEnabled || l.locked || !(s instanceof FootageItem) || s.footageMissing ||
                s.useProxy || s.mainSource.isStill || s.mainSource.hasAlpha || !plainFrame(l,c,true) ||
                first < l.inPoint - 0.00001 || last >= l.outPoint - 0.00001 || last-first < 1.9*c.frameDuration) return false;
        effects = l.property('ADBE Effect Parade');
        for (i = 1; i <= effects.numProperties; i++) {
            f = effects.property(i);
            if (f.matchName !== 'ADBE HUE SATURATION') return false;
            for (j = 1; j <= f.numProperties; j++) {
                p = f.property(j);
                if (p.isTimeVarying || p.expressionEnabled) return false;
            }
        }
        r = l.property('ADBE Time Remapping');
        if (!r || r.expressionEnabled || r.numKeys < 2 || !r.canSetExpression) return false;
        for (k = 0; k <= 8; k++) {
            v = r.valueAtTime(first+(last-first)*k/8, true);
            if (!isFinite(v) || v < -0.00001 || v > s.duration + 0.00001) return false;
            if (prev !== null) moved += Math.abs(v - prev);
            prev = v;
        }
        return moved >= 2 * s.frameDuration;
    }
    // A new opposite-side clock is allowed only on verified, independent
    // edited video. Older saved references keep their original clocks.
    function movingPreset(preset) { return /^(mist|ink|portal|slit|pip|supercar|burn|flash|leak|silhouette|liquid|wriggle|rgb|slices|lens|glow|match|matchleak)$/.test(preset); }
    function supportsInside(preset) { return /^(bright|dark|color|similar|edges|smart)$/.test(preset) || movingPreset(preset); }
    function brightMotionReady(c, job, w) {
        if (!job || !job.aId || !job.bId || job.refresh || job.replaceId || job.mode!=='full' ||
            !w || !same(job.cut,typeof w.peak==='number'?w.peak:job.anchor) ||
            job.plan && job.plan.predecessorId) return false;
        var pair=runningSides(c,job,findLayer(c,job.aId),findLayer(c,job.bId),w,'bright',{},null);
        return !!pair && pair.mode==='inside';
    }
    // Clean clips can be sampled natively. A preceding effect, layer scope,
    // alpha or a composite must be sampled at the actual insertion point.
    // Plan this before AE captures anything, while identities are still locked.
    function needsCapture(c,cut,w,mode,preset,replaced,previous,predecessor) {
        var A=findLayer(c,cut.aId), B=findLayer(c,cut.bId), fd=c.frameDuration;
        var m={aId:cut.aId,bId:cut.bId,cut:cut.time,build:BUILD,nestedCoverage:1,picture:'stills',
            window:[w.t0,w.t1],input:{predecessor:null,dependencies:[]},scope:{mode:mode}};
        var job={mode:mode,cut:cut.time,replaceId:replaced?replaced.id:null,refresh:!!previous,plan:{predecessorId:predecessor}};
        if (!A || !B) throw fail('找不到切口两侧的图层。请重新选择。','NO_SHOT');
        if (!(previous && previous.running && previous.running.mode==='captured') &&
                runningSides(c,job,A,B,w,preset,m,replaced)) return false;
        // Read a handle only when one side of a valid, off-centre beat
        // lacks a second sample. Never move the effect edges or peak.
        var left=Math.round((cut.time-w.t0)/fd), right=1+Math.round((w.t1-cut.time)/fd);
        var req={t0:left<2?cut.time-2*fd:w.t0,t1:right<2?cut.time+fd:w.t1};
        var minA=Math.max(0,A.inPoint), maxB=Math.min(c.duration,B.outPoint);
        if (left<2 && (minA>req.t0+fd*.0001 || A.outPoint<cut.time-fd*.0001))
            throw fail('切口前还差 '+Math.max(1,Math.ceil((minA-req.t0)/fd-.0001))+' 帧连续画面。请改选前镜头或移动剪口，原效果未改动。','INSIDE_RANGE');
        if (right<2 && (maxB<req.t1+fd-fd*.0001 || B.inPoint>cut.time+fd*.0001))
            throw fail('切口后还差 '+Math.max(1,Math.ceil((req.t1+fd-maxB)/fd-.0001))+' 帧连续画面。请改选后镜头或移动剪口，原效果未改动。','INSIDE_RANGE');
        return req;
    }
    // PNG is still the analysis record for maps. In a 32-bpc project
    // it cannot represent a negative component. Keep a separate, short
    // native timeline when it can exactly represent the visible trim.
    // No effects, expressions, proxies, remaps or other contributing layers.
    function constantMask(group) {
        var i,k,v;
        for(i=1;i<=group.numProperties;i++){
            k=group.property(i);
            if(k.propertyType===PropertyType.PROPERTY){
                if(k.numKeys||k.isTimeVarying)return false;
                if(k.expressionEnabled || (k.canSetExpression && k.expression))return false;
            }else if(!constantMask(k))return false;
        }
        return true;
    }
    function floatTrim(s,c,first,last) {
        var source=s&&s.source, o, keys=['ADBE Anchor Point','ADBE Position','ADBE Scale','ADBE Rotate Z','ADBE Opacity'],i;
        if(!source || s.locked || s.solo || !s.hasVideo || source.useProxy || s.preserveTransparency ||
            !(source instanceof CompItem || (source instanceof FootageItem &&
                !source.footageMissing && source.mainSource && !source.mainSource.isStill)) ||
            !plainFrame(s,c,false,true) || s.inPoint>first+.00001 || s.outPoint<last-.00001 ||
            s.startTime>first+.00001 || s.startTime+source.duration<last-.00001 ||
            !same(source.frameDuration,c.frameDuration) || !constantMask(s.property('ADBE Mask Parade')))return false;
        for(i=0;i<keys.length;i++){
            o=tr(s,keys[i]);
            if(o.numKeys || o.expressionEnabled || o.expression)return false;
        }
        return true;
    }
    function floatScope(c,job,a,b,first,last) {
        if(!a||!b||a.id===b.id||job.mode!=='full'||job.plan&&job.plan.predecessorId||
           !same(a.outPoint,job.cut)||!same(b.inPoint,job.cut)||job.cut<=first||job.cut>=last)return false;
        try{
            for(var i=1;i<=c.numLayers;i++){
                var x=c.layer(i);
                if(x.solo)return false;
                if(x.id!==a.id&&x.id!==b.id&&x.id!==job.replaceId&&x.enabled&&
                    (x.hasVideo||x.adjustmentLayer||x.threeDLayer)&&x.inPoint<last&&x.outPoint>first)return false;
            }
            return floatTrim(a,c,first,job.cut)&&floatTrim(b,c,job.cut,last);
        }catch(unsupported){return false;}
    }
    function colorStream(active) { return active.nativeColor || active.source; }
    function nativeColor(c,job,m,folder,made,old) {
        var r=m.running;
        if(!r||r.mode!=='captured'||job.gain!==10||app.project.bitsPerChannel!==32||
           !/^(match|matchleak|pip|portal|slit)$/.test(m.preset))return;
        var before=job.refresh && old ? metadata(old) : null;
        if(job.refresh&&(!before||!before.running||!before.running.nativeColor))return;
        var a=findLayer(c,job.aId),b=findLayer(c,job.bId);
        if(!floatScope(c,job,a,b,r.first,r.end)){
            if(before)throw fail('输入不再符合原生浮点取色条件。保留现有画面，请检查源图层或新建。','NEEDS_REFRESH');
            return;
        }
        writeColorStrip(c,job,m,folder,made,r,a,b);
    }
    // A gradient has two consumers. Its ordinary pair must keep exactly the
    // two reference holds. A sequence keeps its own linear per-side clock.
    // Never select different frames merely to obtain signed RGB.
    function gradientColor(c,job,m,w,folder,made,old) {
        if(m.preset!=='gradientwipe')return;
        var prev=job.refresh&&old?metadata(old):null, prior=prev&&prev.gradientColor;
        if(job.refresh&&!prior)return;
        var fd=c.frameDuration, a=findLayer(c,job.aId), b=findLayer(c,job.bId);
        var first=job.first*fd,end=(job.last+1)*fd,cut=job.cut,seq=m.picture==='sequence';
        if(job.gain!==10||app.project.bitsPerChannel!==32||!g.DoveHeritageMoves||
           !g.DoveHeritageMoves.signature||!g.DoveHeritage||!g.DoveHeritage.guideDefs||
           (m.running&&m.running.mode)||m.rawSequence||!a||!b||!same(cut,Math.round(cut/fd)*fd)||
           (seq?(!job.stillFrames||job.stillFrames[0]!==Math.round(cut/fd)-1||job.stillFrames[1]!==Math.round(cut/fd)):
            (!same(first,cut-fd)||!same(end,cut+fd)))||
           !floatScope(c,job,a,b,Math.min(first,w.t0),Math.max(end,w.t1+fd))){
            if(prior)throw fail('渐变原色输入已变化，保留当前画面。请检查源图层。','NEEDS_REFRESH');
            return;
        }
        var r={version:1,mode:'gradient',fixed:!m.running,first:first,end:end,source:m.assets.stillA,
            a:num(cut-first-.75*fd)+';',b:num(cut-first+.25*fd)+';'};
        if(seq)r.source=captureStream(c,job,m,folder,made).source;
        writeColorStrip(c,job,m,folder,made,r,a,b);
        m.gradientColor=r;
    }
    function writeColorStrip(c,job,m,folder,made,r,a,b) {
        var offset=r.first,span=r.end-offset,cut=job.cut-offset;
        var strip=newComp(folder,c,m.assets.stamp+'_COLOR');made.push(strip);
        if(r.mode==='gradient')strip.preserveNestedFrameRate=true;
        strip.duration=span;
        if(!same(strip.duration,span)||!same(strip.frameDuration,c.frameDuration))throw fail('无法保留原帧间隔。','REMAP_COPY');
        function add(shot,name,start,end) {
            // A previous effect on a copied layer is unsafe on AE undo.
            // Never copy a layer without an explicit zero-effect check.
            var n=strip.numLayers,j,l=null,prior={};
            for(j=1;j<=n;j++)prior['$'+strip.layer(j).id]=true;
            if(shot.property('ADBE Effect Parade').numProperties!==0)throw fail('镜头效果有变化。','NEEDS_REFRESH');
            shot.copyToComp(strip);
            if(strip.numLayers===n+1)for(j=1;j<=strip.numLayers;j++){
                if(!prior['$'+strip.layer(j).id]){l=strip.layer(j);break;}
            }
            if(!l||l.id===shot.id||l.locked||l.containingComp.id!==strip.id||!l.source||l.source.id!==shot.source.id)
                throw fail('原生浮点图层复制不完整。','REMAP_COPY');
            l.name=name;l.comment=marker;l.selected=false;silenceInput(l);
            l.startTime=shot.startTime-offset;setSpan(l,start,end);
            if(!same(l.startTime,shot.startTime-offset)||!same(l.inPoint,start)||!same(l.outPoint,end)||
                !same(opacity(l).value,opacity(shot).value)||!l.enabled||l.timeRemapEnabled||
                l.property('ADBE Mask Parade').numProperties!==shot.property('ADBE Mask Parade').numProperties)
                throw fail('原生浮点输入和原图层不一致。','REMAP_COPY');
            return l;
        }
        var marker='DOVE_COLOR_V1|'+strip.id;
        add(a,'A',0,cut);
        var lb=add(b,'B',cut,span);
        if(lb.index!==1)lb.moveToBeginning();
        var data=strip.layers.add(item(r.source));data.enabled=false;silenceInput(data);data.name='Dove · 分析输入';
        data.moveToEnd();
        m.assets.extra.push(strip.id);r.nativeColor=strip.id;
    }
    function nativeColorReady(m,c,plate) {
        var r=plate||m.running, strip=item(r.nativeColor), master=r.first, a=findLayer(c,m.aId), b=findLayer(c,m.bId);
        if(!(strip instanceof CompItem)||strip.useProxy||strip.numLayers!==3||strip.width!==c.width||strip.height!==c.height||
            !same(strip.pixelAspect,c.pixelAspect)||!same(strip.frameDuration,c.frameDuration)||!same(strip.duration,r.end-master))return false;
        var proxy=strip.layer(3);
        if(proxy.enabled||proxy.audioEnabled||!proxy.source||proxy.source.id!==r.source)return false;
        function matches(shot,side,start,end) {
            return shot&&side&&shot.source&&side.source&&shot.source.id===side.source.id&&
                side.enabled&&!side.audioEnabled&&!side.timeRemapEnabled&&!side.solo&&!side.locked&&
                side.comment==='DOVE_COLOR_V1|'+strip.id&&same(side.startTime,shot.startTime-master)&&
                same(side.inPoint,start-master)&&same(side.outPoint,end-master)&&same(side.stretch,100)&&
                side.property('ADBE Effect Parade').numProperties===0&&
                side.property('ADBE Mask Parade').numProperties===shot.property('ADBE Mask Parade').numProperties&&
                same(opacity(side).value,opacity(shot).value);
        }
        return matches(a,strip.layer(2),master,m.cut)&&matches(b,strip.layer(1),m.cut,r.end);
    }
    function captureStream(c,job,m,folder,made) {
        if (!job.aId || !job.bId || job.picture!=='sequence' || !job.stillFrames || job.first>=job.last)
            throw fail('没有取得切口两侧的连续画面，请刷新。','NEEDS_FRAMES');
        var seq=CAP.importSequence(job,folder,job.id+'_MOTION'), src=seq.footage,fd=c.frameDuration;
        made.push(src);
        if (!src || src.width!==c.width || src.height!==c.height || !same(src.pixelAspect,c.pixelAspect) ||
                !same(src.frameDuration,fd) || Math.round(src.duration/fd)!==job.last-job.first+1)
            throw fail('导入的连续画面与原合成尺寸、时长或帧率不一致。已保留原画面。','NEEDS_FRAMES');
        m.assets.seq=src.id;
        return {mode:'captured',version:1,source:src.id,first:job.first*fd,end:(job.last+1)*fd};
    }
    // The lower stack remains live. Never blend a retimed duplicate over
    // that base, especially over windows or partially transparent pixels.
    var CAP_SIDES=['A · 定格','B · 定格','B · 剪影','B · 开窗'];
    function checkGradientColor(m,k) {
        var r=m.gradientColor,i,l,p;
        if(!r)return;
        if(r.version!==1||r.mode!=='gradient'||m.preset!=='gradientwipe'||r.fixed!==!m.running||
           !item(r.nativeColor)||!item(r.nativeColor).preserveNestedFrameRate||
           r.source!==(m.picture==='sequence'?m.assets.seq:m.assets.stillA))splitFailure();
        if(!r.fixed)return;
        for(i=0;i<CAP_SIDES.length;i++){
            l=layerNamed(k.out,CAP_SIDES[i]);p=l&&l.timeRemapEnabled?l.property('ADBE Time Remapping'):null;
            if(!l||!l.source||l.source.id!==r.nativeColor||l.audioEnabled||!p||
               !p.expressionEnabled||p.expression!==(i===0?r.a:r.b))splitFailure();
        }
    }
    function guardClock(m) {
        if(m&&m.gradientColor)checkGradientColor(m,comps(m));
        if (!m || !m.sideClock) return;
        var captured=m.running && m.running.mode==='captured', out=comps(m).out, i,l,p;
        var names=captured ? CAP_SIDES : ['Dove Run A','A · 定格','Dove Run B','B · 定格','B · 剪影','B · 开窗'];
        for(i=0;i<names.length;i++){
            l=out && layerNamed(out,names[i]);
            p=l && l.timeRemapEnabled ? l.property('ADBE Time Remapping') : null;
            if (!p || p.expressionEnabled!==true || p.expression!==m.sideClock[i<(captured?1:2)?0:1])
                throw fail('镜头副本的时间表达式已手动修改或停用。已保留原设置，请另行叠加或恢复该表达式。','CUSTOM_REMAP');
        }
    }
    function applySideClocks(m,layers,split,a,b) {
        var i,pr;
        // Unrelated edits neither restore a disabled expression nor replace a
        // user expression. Resizing checks the entire group before writing.
        if (m.sideClock && m.sideClock[0]===a && m.sideClock[1]===b) return;
        if (m.sideClock) guardClock(m);
        for(i=0;i<layers.length;i++){
            pr=layers[i].property('ADBE Time Remapping');
            setE(pr,i<split?a:b);
        }
        if (m.motionV===1) m.sideClock=[a,b];
    }
    function writeCaptured(m,k,fd) {
        if (!g.DoveClock || !g.DoveClock.capture || !m.assets.seq || m.running.source!==m.assets.seq)
            throw fail('缺少连续画面，请刷新这张卡。','NEEDS_REFRESH');
        var q=g.DoveClock.capture(m,fd,num),i,l,names=CAP_SIDES,list=[];
        for(i=0;i<names.length;i++){
            l=layerNamed(k.out,names[i]);
            if (!l || !l.source || l.source.id!==colorStream(m.running) || !l.timeRemapEnabled || l.audioEnabled)
                throw fail('连续画面图层被改动，已保留你的修改。请检查或刷新。','NEEDS_REFRESH');
            list.push(l);
        }
        applySideClocks(m,list,1,q.a,q.b);
    }
    function runningSides(c, job, A, B, w, preset, m, old) {
        if (!A || !B || job.mode !== 'full' || (job.plan && job.plan.predecessorId)) return null;
        var i, l, fd = c.frameDuration;
        try {
            for (i = 1; i <= c.numLayers; i++) {
                l = c.layer(i);
                if (l.solo) return null;
                if (l.id !== A.id && l.id !== B.id && l.id !== job.replaceId && l.enabled && l.hasVideo &&
                    l.inPoint <= w.t1 && l.outPoint > w.t0) return null;
            }
            var moving=movingPreset(preset), previous=job.refresh && old ? metadata(old) : null;
        if (supportsInside(preset) &&
                (!moving || ((!job.refresh || (previous && previous.movingSides===1)) && fullPair(c,m,null,old ? old.id : null))) &&
                    same(A.outPoint,job.cut) && same(B.inPoint,job.cut) &&
                    insideClip(A,c,w.t0,job.cut-fd) && insideClip(B,c,job.cut,w.t1))
                return {mode:'inside',first:A.inPoint,end:B.outPoint};
            if (!hasPicture(A,c,m.nestedCoverage===1) || !hasPicture(B,c,m.nestedCoverage===1)) return null;
            if (A.startTime > w.t0 + 0.00001 || B.startTime > w.t0 + 0.00001 ||
                    A.startTime + A.source.duration < w.t1 + fd - 0.00001 ||
                    B.startTime + B.source.duration < w.t1 + fd - 0.00001) return null;
            return {first:Math.max(A.startTime,B.startTime),end:Math.min(A.startTime+A.source.duration,B.startTime+B.source.duration)};
        } catch (unsupported) { return null; }
    }
    // An amplitude writer needs the original edit, including its existing
    // remap, not the two reference frames recorded for colour analysis.
    // This path only clones isolated, opaque, independently replayable media.
    // Any ambiguous scope keeps the captured input and gets an explicit cue.
    function clipStream(c, m, hostId, replacedId, temporal) {
        if (m.picture === 'sequence') return null;
        return isolatedClips(c, m, hostId, replacedId, temporal);
    }
    // Enhanced mode retains its verified analysis. Source coverage can
    // be proven independently, without switching the adapter's input.
    function isolatedClips(c, m, hostId, replacedId, temporal, underId) {
        if (!m.scope || m.scope.mode !== 'full' || !m.input || (m.input.predecessor && !underId)) return null;
        var a = m.aId ? findLayer(c, m.aId) : null, b = findLayer(c, m.bId);
        if (!b || (m.aId && !a)) return null;
        var fd = c.frameDuration, t0 = m.window[0], t1 = m.window[1], cut = m.cut, i, l;
        function usable(x, low, high) {
            var s = x && x.source;
            if (!s || x.locked || x.solo || !x.hasVideo ||
                    !plainVideo(s,c,m.nestedCoverage===1?3:0) ||
                    x.inPoint > low + 0.00001 || x.outPoint < high + fd - 0.00001) return false;
            if (x.timeRemapEnabled) return insideClip(x,c,low,high);
            return plainFrame(x,c) && x.startTime <= x.inPoint + 0.00001 &&
                x.startTime + s.duration >= x.outPoint - 0.00001;
        }
        try {
            if (a && (!same(a.outPoint,cut) || !same(b.inPoint,cut) || !usable(a,t0,cut-fd))) return null;
            if (!usable(b,a ? cut : t0,t1)) return null;
            var first = a ? a.inPoint : b.inPoint, end = b.outPoint;
            if (temporal && Math.min(t0-first,end-fd-t1) < fd-0.00001) return null;
            for (i=1;i<=c.numLayers;i++) {
                l = c.layer(i);
                if (l.solo) return null;
                if (l.id === hostId || l.id === replacedId || l.id === underId || l.id === b.id || (a && l.id === a.id)) continue;
                if (l.enabled && l.hasVideo && l.inPoint <= t1 && l.outPoint > t0) return null;
            }
            return {kind:'clips', first:first, end:end, retimed:!!((a && a.timeRemapEnabled) || b.timeRemapEnabled)};
        } catch (unsupported) { return null; }
    }
    // On two isolated full-frame clips, several native colour effects and
    // fractional window transforms unexpectedly cut holes in the alpha channel.
    // Only declare full coverage if BOTH source videos are themselves opaque
    // throughout the active edit. Never infer it from a few sampled pixels.
    // AE can expose duration itself as the first key of a reversed shot.
    // The cut still renders the final picture. This narrow exception changes
    // the alpha eligibility test only, never a key, the time or the source.
    function reverseEntry(l, t, fd, value, end) {
        if (!l.timeRemapEnabled || !same(t,l.inPoint) || Math.abs(value-end)>0.0000001) return false;
        var r=l.property('ADBE Time Remapping'), k=1, next;
        if (!r || r.expressionEnabled || r.numKeys<2) return false;
        while (k<r.numKeys && r.keyTime(k)<t-0.00001) k++;
        if (k>=r.numKeys || !same(r.keyTime(k),t) ||
                !isFinite(r.keyValue(k)) || Math.abs(r.keyValue(k)-end)>0.0000001 ||
                !isFinite(r.keyValue(k+1)) || !(r.keyValue(k+1)<end-0.00001)) return false;
        next=r.valueAtTime(t+fd*0.5,true);
        return typeof next==='number' && isFinite(next) && next>=0 && next<end-0.00001;
    }
    function fullPair(c, m, hostId, replacedId, underId) {
        if (!m.aId || m.directLight || m.build !== BUILD || !m.input ||
                (m.input.dependencies && m.input.dependencies.length)) return false;
        try {
            if (m.picture === 'sequence' && !underId) {
                var a = m.assets && m.assets.data, d = m.data;
                if (!a || !a.mask || !a.motion || !a.dist || !a.depth || !d || !d.sha ||
                    !d.verifiedManifest || d.sha.manifest !== d.verifiedManifest) return false;
            }
            if (!isolatedClips(c,m,hostId,replacedId,false,underId)) return false;
            var fd = c.frameDuration, n = Math.round((m.window[1]-m.window[0])/fd), i, t;
            if (!isFinite(n) || n < 2 || n > 4096 || !same(m.window[0]+n*fd,m.window[1])) return false;
            var A=findLayer(c,m.aId), B=findLayer(c,m.bId), L, source, value;
            var depth=m.nestedCoverage===1?3:0;
            if (!A || !B || !plainVideo(A.source,c,depth) || !plainVideo(B.source,c,depth)) return false;
            for (i=0;i<=n;i++) {
                t=m.window[0]+i*fd;
                L=t < m.cut-0.00001 ? A : B;
                source=L.source;
                value=L.timeRemapEnabled ? L.property('ADBE Time Remapping').valueAtTime(t,true) : t-L.startTime;
                if (typeof value !== 'number' || !isFinite(value) || value < -0.00001 ||
                        !isFinite(source.duration) || (value >= source.duration-0.00001 &&
                        !(L===B && same(t,m.cut) && reverseEntry(L,t,fd,value,source.duration)))) return false;
            }
            return true;
        } catch (unverified) { return false; }
    }
    function addCoverage(c,m,post,old) {
        // The cutout intentionally removes a share of the background.
        // An opaque source pair does not imply an opaque result. A final
        // Shift Channels pass would undo the silhouette even at 100%.
        if (m.preset === 'roto-cutout') return;
        if (!fullPair(c,m,null,old ? old.id : null) ||
                !post.property('ADBE Effect Parade').canAddProperty('ADBE Shift Channels')) return;
        // Last, AFTER the dispersal, glow and shake. Leave all RGB channels
        // untouched. M = 0 bypasses this entire adjustment, including alpha.
        var gate=fx(post,'ADBE Shift Channels','Dove Preserve Coverage');
        gate.property('ADBE Shift Channels-0001').setValue(9);
        m.solidPair=1;
    }
    // The host is a collapsed composition. Normal source-over paints an
    // identical semi-transparent region twice. Reserve the geometrical
    // weight w in the live plate, then add w * premultiplied incoming RGBA.
    // Never use the incoming picture's alpha as the geometry mask.
    function splitFailure() {
        throw fail('\u900f\u660e\u4ea4\u63a5\u56fe\u5c42\u5df2\u4fee\u6539\u3002\u539f\u753b\u9762\u5df2\u4fdd\u7559\uff0c\u8bf7\u68c0\u67e5\u6df7\u5408\u6a21\u5f0f\u6216\u906e\u7f69\u3002','OWNERSHIP_CONFLICT');
    }
    function splitMode(l,mode){
        if(l.blendingMode===mode)return;
        var prev=l.blendingMode;
        if(prev!==BlendingMode.NORMAL&&prev!==BlendingMode.SCREEN&&prev!==BlendingMode.ALPHA_ADD)splitFailure();
        l.blendingMode=mode;
        T.journal.note(function(){l.blendingMode=prev;});
    }
    function reserveName(code){return 'Dove Holdout '+code;}
    function reserveWeight(){return 'thisComp.layer(index-1).transform.opacity;';}
    function holdTag(k,z,code){
        if(!z.source||!k.folder||z.source.width!==k.out.width||z.source.height!==k.out.height)splitFailure();
        return 'DOVE_HOLD_V1|'+code+'|'+z.source.id+'|'+k.folder.id;
    }
    function reserve(k,side,code) {
        if(!side||typeof side.setTrackMatte!=='function')splitFailure();
        var z=T.solid(k.out,[1,1,1],reserveName(code),k.folder);
        z.moveAfter(side);
        z.comment=holdTag(k,z,code);
        z.blendingMode=BlendingMode.SILHOUETE_ALPHA;
        z.enabled=false;
        setE(opacity(z),reserveWeight());
        return z;
    }
    function covered(k,side,code){
        var z=layerNamed(k.out,reserveName(code));
        if(!z||!side||z.index!==side.index+1||z.blendingMode!==BlendingMode.SILHOUETE_ALPHA||
                z.parent||z.locked||z.guideLayer||z.threeDLayer||z.comment!==holdTag(k,z,code)||
                z.property('ADBE Effect Parade').numProperties||z.property('ADBE Mask Parade').numProperties||
                z.adjustmentLayer||z.preserveTransparency||!opacity(z).expressionEnabled||
                opacity(z).expression!==reserveWeight()||opacity(z).numKeys)splitFailure();
        return z;
    }
    function splitPlate(k,side,code,matte,kind,active){
        var z=covered(k,side,code),old=side.blendingMode;
        active=!!(active&&side.enabled&&old!==BlendingMode.SCREEN);
        if(active){
            if(!matte)splitFailure();
            // On a captured window, A and the window together replace M
            // of the original after the edit. Remove that share once, across
            // the frame. Before the edit only the aperture replaces pixels.
            if(k.returnWindow && code==='A'){
                clearMatte(z);
                if(z.hasTrackMatte)splitFailure();
            }else T.setMatte(z,matte,kind);
            span(z,side.inPoint,k.returnWindow && code==='W'?k.returnCut:side.outPoint);
            splitMode(side,BlendingMode.ALPHA_ADD);
        }else if(old===BlendingMode.ALPHA_ADD)splitMode(side,BlendingMode.NORMAL);
        on(z,active);
    }
    function splitPair(m,k,p,fd) {
        if(m.coverageMix!==1)return;
        var out=k.out,a=layerNamed(out,'A \u00b7 \u5b9a\u683c'),b=layerNamed(out,'B \u00b7 \u5b9a\u683c'),w=layerNamed(out,'B \u00b7 \u5f00\u7a97');
        var mask=layerNamed(out,'Dove \u00b7 \u8854\u63a5\u906e\u7f69 B'),inside=p.reveal===1,active=!p.reflection;
        if(!mask)splitFailure();
        // Also feed A after the cut. Keep the matte alive through the
        // entire edit, including the precise first sample of a reversed B.
        span(mask,m.window[0],m.window[1]+fd);
        splitPlate(k,a,'A',inside?layerNamed(out,'Dove \u00b7 \u7a97\u53e3 A'):mask,inside?TrackMatteType.ALPHA_INVERTED:TrackMatteType.ALPHA,active);
        splitPlate(k,b,'B',mask,TrackMatteType.ALPHA_INVERTED,active&&!inside);
        splitPlate(k,w,'W',layerNamed(out,'Dove \u00b7 \u7a97\u53e3'),TrackMatteType.ALPHA,inside);
        m.coverageFlags=[layerNamed(out,reserveName('A')).enabled,layerNamed(out,reserveName('B')).enabled,layerNamed(out,reserveName('W')).enabled];
    }
    function splitAdapter(m,k,side){
        if(m.coverageMix!==1||!m.adapter||m.adapter.type!=='gradientwipe')return;
        var z=reserve(k,side,'G');
        z.enabled=true;
        side.blendingMode=BlendingMode.ALPHA_ADD;
        m.adapter.coverageMix=1;
    }
    function inspectSplit(m,k){
        if(!k||!k.folder)k=comps(m);
        if(m.gradientColor)checkGradientColor(m,k);
        guardTrial(m);
        if(m.coverageMix!==1)return;
        var layers=['A \u00b7 \u5b9a\u683c','B \u00b7 \u5b9a\u683c','B \u00b7 \u5f00\u7a97'],codes=['A','B','W'],i,l,t,side,mask,expected,shape;
        var windowed=m.params.reveal===1, flags=m.coverageFlags;
        var paired=windowed&&m.windowCoverage===1;
        if(paired && (!m.running||m.running.mode!=='captured'||!m.assets.seq||
                m.running.source!==m.assets.seq||m.fineClock!==1))splitFailure();
        if (!flags || flags.length!==3)splitFailure();
        for(i=0;i<layers.length;i++){
            side=layerNamed(k.out,layers[i]);l=covered(k,side,codes[i]);
            shape=i===2||(windowed&&i===0);
            if(!!l.enabled!==!!flags[i])splitFailure();
            if(!flags[i])continue;
            t=shape?(i===2||(paired&&m.sharedAperture===1)?'Dove \u00b7 \u7a97\u53e3':'Dove \u00b7 \u7a97\u53e3 A'):'Dove \u00b7 \u8854\u63a5\u906e\u7f69 B';
            mask=layerNamed(k.out,t);
            expected=i===2||(!shape&&i===0)?TrackMatteType.ALPHA:TrackMatteType.ALPHA_INVERTED;
            if(!mask||!side.enabled||side.blendingMode!==BlendingMode.ALPHA_ADD||
                !same(l.inPoint,side.inPoint)||!same(l.outPoint,paired&&i===2?m.cut:side.outPoint))splitFailure();
            if(m.floatMatte===1&&i===0){
                var wipe=named(side,'Dove \u8854\u63a5');
                if(!wipe||wipe.enabled||!side.hasTrackMatte||!side.trackMatteLayer||
                    side.trackMatteLayer.id!==mask.id||side.trackMatteType!==expected)splitFailure();
            }
            if(paired&&(i===0||i===2)){
                if(!side.source||side.source.id!==colorStream(m.running)||!side.timeRemapEnabled||side.audioEnabled||
                    !side.hasTrackMatte||!side.trackMatteLayer||side.trackMatteLayer.id!==mask.id||
                    side.trackMatteType!==expected||!same(side.inPoint,i===2?m.window[0]:m.cut)||
                    !same(side.outPoint,m.window[1]+k.out.frameDuration)||
                    !same(mask.inPoint,m.sharedAperture===1?m.window[0]:side.inPoint)||!same(mask.outPoint,side.outPoint))splitFailure();
                if(i===0){if(l.hasTrackMatte)splitFailure();continue;}
            }
            if(!l.hasTrackMatte||!l.trackMatteLayer||l.trackMatteLayer.id!==mask.id||l.trackMatteType!==expected)splitFailure();
        }
        if(m.adapter&&m.adapter.coverageMix===1){
            side=layerNamed(k.out,'\u5fb7\u8299 \u00b7 \u7279\u6548');
            l=covered(k,side,'G');
            if(!l.enabled||!side.enabled||l.hasTrackMatte||side.blendingMode!==BlendingMode.ALPHA_ADD||
                !side.source||!m.adapter.assets||side.source.id!==m.adapter.assets.fx)splitFailure();
        }
    }
    // A source may extend beyond the frame without changing any output pixel.
    // Authorise full alpha only for an isolated pair of centred,
    // pixel-aligned movies. Verify the whole neutral chain on both sides.
    // The captured sequence still needs an independent all-pixels alpha proof.
    function widePlatePair(c,aId,bId,cut,first,last,hostId,oldId) {
        try {
            var a=findLayer(c,aId), b=findLayer(c,bId), fd=c.frameDuration, i,x,wide=false;
            function valid(l,lo,hi) {
                var s=l && l.source;
                if(!s || !l.hasVideo || l.locked || l.solo || l.preserveTransparency ||
                   s.width<c.width || s.height<c.height || (s.width-c.width)%2 || (s.height-c.height)%2 ||
                   !same(s.frameDuration,fd) || !isFinite(s.duration) || !isFinite(l.startTime) ||
                   !same(l.startTime,Math.round(l.startTime/fd)*fd) ||
                   l.inPoint>lo+0.00001 || l.outPoint<hi-0.00001 ||
                   l.startTime>lo+0.00001 || l.startTime+s.duration<hi-0.00001 ||
                   !plainFrame(l,c,false,false,true) || !plainVideo(s,s,3))return false;
                if(s.width>c.width || s.height>c.height)wide=true;
                return true;
            }
            if(!a || !b || a.id===b.id || !(fd>0 && first<cut && last>=cut) ||
               !same(a.outPoint,cut) || !same(b.inPoint,cut) ||
               !valid(a,first,cut) || !valid(b,cut,last+fd) || !wide)return false;
            for(i=1;i<=c.numLayers;i++){
                x=c.layer(i);
                if(x.solo)return false;
                if(x.id===hostId || x.id===oldId || x.id===a.id || x.id===b.id)continue;
                if(x.enabled && (x.hasVideo || x.threeDLayer || x.adjustmentLayer) &&
                   x.inPoint<last+fd-0.00001 && x.outPoint>first+0.00001)return false;
            }
            return true;
        } catch (unknown) { return false; }
    }
    // A captured effect above a flash or a centred pair has two independent checks.
    // Require the entire raw alpha plane, then verify the two live clips, the
    // predecessor, the frame clock and the identity of every imported PNG.
    function stackEligible(host,m,oldId) {
        try {
            var r=m.stackProof,c=host.containingComp,fd=c.frameDuration,s=m.stills,d=m.input,
                prev,below,i,f,dir;
            if(!r || r.version!==1 || r.id!==m.uid || !s || r.first!==s.first || r.last!==s.last ||
               (m.widePlate===1 ? !(m.window[0]>=r.first*fd-0.00001 && m.window[0]<m.cut &&
                    m.window[1]>=m.cut && m.window[1]<=r.last*fd+0.00001) :
                    !same(m.window[0],r.first*fd) || !same(m.window[1],r.last*fd)) ||
               typeof r.sha!=='string'||!/^[a-f0-9]{64}$/.test(r.sha)||
               !r.times||!r.bytes||r.bytes.length!==r.last-r.first+1||r.times.length!==r.bytes.length||
               app.project.bitsPerChannel!==8 || m.engine!=='live' || m.picture!=='sequence' ||
               !m.rawSequence || m.adapter || m.motionV!==1 ||
               (m.widePlate===1 ? !/^(dark|match|matchleak)$/.test(m.preset) :
                    (!/^(pip|slit|portal)$/.test(m.preset) || m.windowCoverage!==1 || m.coverageMix!==1)) ||
               !m.running || m.running.mode!=='captured' || !d || changedBelow(host,m))return false;
            if(m.widePlate===1){
                if(m.build!==BUILD || !m.rustProgram || !m.scope || m.scope.mode!=='full' ||
                   d.predecessor || (d.dependencies && d.dependencies.length) || (d.lower && d.lower.length) ||
                   !widePlatePair(c,m.aId,m.bId,m.cut,r.first*fd,r.last*fd,host.id,oldId) ||
                   !capturedReady(m,c,true))return false;
            }else{
                if(!d.predecessor || !d.lower || d.lower.length!==1)return false;
                below=findLayer(c,d.lower[0][0]);
                if(!below || below.index<=host.index || !below.enabled || below.guideLayer ||
                   below.blendingMode!==BlendingMode.NORMAL)return false;
                prev=view(below);
                if(!prev || prev.uid!==d.predecessor || prev.preset!=='flash' || prev.build!==BUILD ||
                   prev.engine!=='live' || prev.adapter || (!prev.directLight && prev.currentLight!==1) ||
                   !prev.scope || prev.scope.mode!=='full' || !prev.input || prev.input.predecessor ||
                   (prev.input.dependencies && prev.input.dependencies.length) ||
                   prev.aId!==m.aId || prev.bId!==m.bId || !same(prev.cut,m.cut) ||
                   !directLightSafe(prev.params) || prev.params.lensCA || prev.params.shakeOn ||
                   !fullPair(c,m,host.id,oldId,below.id) || !capturedReady(m,c,true))return false;
            }
            dir=stillsDir(m);
            for(i=0;i<r.bytes.length;i++){
                f=new File(CAP.frameFile(dir,r.first+i));
                if(!f.exists||f.alias||f.length!==r.bytes[i]||!f.modified||
                   Math.floor(f.modified.getTime()/1000)!==r.times[i])return false;
            }
            return true;
        } catch (unchecked) { return false; }
    }
    function addStackCoverage(host,m,post,job,old) {
        if(!job.stackProof || m.solidPair===1 || (job.widePlate!==1 && m.windowCoverage!==1))return;
        if(job.widePlate===1)m.widePlate=1;
        m.stackProof=job.stackProof;
        if(!stackEligible(host,m,old?old.id:null) ||
                !post.property('ADBE Effect Parade').canAddProperty('ADBE Shift Channels')){
            delete m.stackProof;
            delete m.widePlate;
            return;
        }
        var gate=fx(post,'ADBE Shift Channels','Dove Preserve Coverage');
        gate.property('ADBE Shift Channels-0001').setValue(9);
        m.stackCoverage=1;
        if(m.sharedAperture===1 && m.rustProgram && g.DoveClock && g.DoveClock.windowPair &&
                (!job.refresh || (old && metadata(old).stackWindow===2)))m.stackWindow=2;
    }
    function syncCoverage(host,m,k) {
        if (m.solidPair!==1 && m.stackCoverage!==1) return;
        var post=layerNamed(k.out,'Dove \u00b7 \u540e\u671f');
        var gate=post ? named(post,'Dove Preserve Coverage') : null;
        if (!gate || gate.matchName!=='ADBE Shift Channels' ||
                gate.property('ADBE Shift Channels-0001').value!==9)
            throw fail('透明度保护已被改动。请刷新效果。','NEEDS_REFRESH');
        k.protect=m.stackCoverage===1?stackEligible(host,m,null):fullPair(host.containingComp,m,host.id,null);
        on(gate,k.protect);
    }
    function pairClips(c,m,hostId,replacedId) {
        if (m.picture==='sequence' || m.solidPair!==1 || !fullPair(c,m,hostId,replacedId)) return null;
        var a=findLayer(c,m.aId), b=findLayer(c,m.bId);
        if (!a || !b || !a.timeRemapEnabled || !b.timeRemapEnabled) return null;
        return {kind:'pairClips',first:a.inPoint,end:b.outPoint,cut:m.cut};
    }
    function copyStream(c, m, dest, second) {
        function add(id, name, target) {
            var src = findLayer(c,id);
            if (!src) throw fail('镜头已发生变化。请刷新。', 'NEEDS_REFRESH');
            var copy = sideLayer(target,null,src,name,1,src.timeRemapEnabled ? {mode:'inside'} : {mode:'clip'});
            // AE can keep the audio switch on even for audio-free media.
            // A later source replacement must never turn an input into a mix.
            if (copy.audioEnabled) throw fail('无法关闭输入副本的音频。原声道未改动。','AUDIO_COPY');
            if (!src.timeRemapEnabled) setSpan(copy,src.inPoint,src.outPoint);
            if (!same(copy.inPoint,src.inPoint) || !same(copy.outPoint,src.outPoint) ||
                    !same(copy.startTime,src.startTime) || !!copy.timeRemapEnabled !== !!src.timeRemapEnabled)
                throw fail('新图层没有保留原片时间。原工程不变。', 'REMAP_COPY');
        }
        if (m.aId) add(m.aId,'A',dest);
        add(m.bId, m.aId ? 'B' : 'S',second || dest);
    }
    function silenceInput(l) {
        if (l.audioEnabled) l.audioEnabled=false;
        if (l.audioEnabled) throw fail('无法静音输入副本。原片音频未更改。','AUDIO_COPY');
    }
    function sideLayer(out, still, shot, name, gain, active) {
        var l;
        if (!active) { l = stillLayer(out, still, name); CAP.gain(l, gain); return l; }
        if(active.mode==='gradient'){
            l=out.layers.add(item(active.nativeColor));l.name=name;l.startTime=0;
            l.timeRemapEnabled=true;silenceInput(l);setSpan(l,0,out.duration);
            if(!l.timeRemapEnabled)throw fail('渐变原色定格无法保留时间。','REMAP_COPY');
            setE(l.property('ADBE Time Remapping'),name===CAP_SIDES[0]?active.a:active.b);
            return l;
        }
        if (active.mode === 'captured') {
            var sequence = item(colorStream(active));
            if (!sequence) throw fail('连续画面已丢失，请刷新。','NEEDS_FRAMES');
            l=out.layers.add(sequence); l.name=name; l.startTime=active.first;
            l.timeRemapEnabled=true;
            if (!l.timeRemapEnabled) throw fail('无法读取刚导入的序列时间。','REMAP_COPY');
            silenceInput(l); if(!active.nativeColor) CAP.gain(l,gain||1);
            return l;
        }
        if (active.mode === 'inside') {
            // AE can insert each copy below the preceding selection. Locate
            // the new id first, then make the order explicit for the mattes.
            var existing = {}, j, count=out.numLayers;
            for (j=1;j<=count;j++) existing['L'+out.layer(j).id]=true;
            shot.copyToComp(out);
            for (j=1;j<=out.numLayers;j++) if (!existing['L'+out.layer(j).id]) { l=out.layer(j);break; }
            if (out.numLayers !== count+1 || !l || !l.source || l.source.id !== shot.source.id || !l.timeRemapEnabled)
                throw fail('无法保留原镜头的时间重映射。', 'REMAP_COPY');
            if (l.index !== 1) l.moveToBeginning();
            l.selected=false;
            l.name = name;
            silenceInput(l);
            return l;
        }
        l = out.layers.add(shot.source); l.name = name; l.startTime = shot.startTime;
        silenceInput(l);
        return l;
    }
    // a still footage layer filling the comp (a still of another size is scaled to fit)
    function stillLayer(comp, footage, name) {
        var l = comp.layers.add(footage); l.name = name; try { l.audioEnabled = false; } catch (ignoreAudio) {}
        l.startTime = 0; l.inPoint = 0; l.outPoint = comp.duration;
        tr(l, 'ADBE Anchor Point').setValue([footage.width / 2, footage.height / 2]);
        tr(l, 'ADBE Position').setValue([comp.width / 2, comp.height / 2]);
        if (footage.width !== comp.width || footage.height !== comp.height) tr(l, 'ADBE Scale').setValue([comp.width / footage.width * 100, comp.height / footage.height * 100]);
        return l;
    }
    // (3.3 R1a: a \u4e1d\u6ed1 transition's frozen sides are these stills too, of the frames before and at the cut; S4a's time-remapped
    // window sequence showed the same two frames (the frozen layers are visible on their held side only), so it went)
    // a small comp shown at the frame's size
    function fitted(dest, source, name) {
        var l = nest(dest, source, name);
        tr(l, 'ADBE Anchor Point').setValue([source.width / 2, source.height / 2]);
        tr(l, 'ADBE Position').setValue([dest.width / 2, dest.height / 2]);
        tr(l, 'ADBE Scale').setValue([dest.width / source.width * 100, dest.height / source.height * 100]);
        return l;
    }
    function grayscale(layer) { fx(layer, 'ADBE Tint', 'Dove \u7070\u5ea6').property('ADBE Tint-0003').setValue(100); return layer; }
    // the Transform effect follows the composition's shutter (2.8.3): with the comp's motion blur off it renders once,
    // not sixteen times per frame at 4K (2.8.2 used its own 180\u00b0 shutter on every layer)
    function transformFx(layer, name) {
        var t = fx(layer, 'ADBE Geometry2', name);
        t.property('ADBE Geometry2-0011').setValue(1);      // uniform scale
        t.property('ADBE Geometry2-0009').setValue(1);      // the composition's shutter
        try { layer.motionBlur = true; } catch (ignoreBlur) {}
        return t;
    }
    function tile(layer, name, size) { var t = fx(layer, 'ADBE Tile', name); t.property('ADBE Tile-0004').setValue(size); t.property('ADBE Tile-0005').setValue(size); t.property('ADBE Tile-0006').setValue(1); return t; }
    function shapeGroup(layer, name, kind, paint) {
        var grp = layer.property('ADBE Root Vectors Group').addProperty('ADBE Vector Group'); grp.name = name;
        var body = grp.property('ADBE Vectors Group');
        body.addProperty(kind === 'ellipse' ? 'ADBE Vector Shape - Ellipse' : 'ADBE Vector Shape - Rect');
        body.addProperty(paint === 'stroke' ? 'ADBE Vector Graphic - Stroke' : 'ADBE Vector Graphic - Fill');
        return grp;
    }
    function groupNamed(layer, name) { var root = layer.property('ADBE Root Vectors Group'); for (var i = 1; i <= root.numProperties; i++) if (root.property(i).name === name) return root.property(i); return null; }
    function vec(grp, match) { return grp.property('ADBE Vectors Group').property(match); }
    // the window's rim: turbulence, then feather (a dissolving rim rather than a cut-out); a shape layer is small, so its
    // 130 % margin costs little
    function softEdge(layer) {
        tile(layer, 'Dove \u955c\u50cf', 130);
        var td = fx(layer, 'ADBE Turbulent Displace', 'Dove \u8815\u52a8'); td.property('ADBE Turbulent Displace-0001').setValue(4); td.property('ADBE Turbulent Displace-0005').setValue(1.5);
        td.property('ADBE Turbulent Displace-0010').setValue(7); td.property('ADBE Turbulent Displace-0013').setValue(1);
        fx(layer, 'ADBE Gaussian Blur 2', 'Dove \u7fbd\u5316').property('ADBE Gaussian Blur 2-0003').setValue(1);
    }
    function vrSplit(layer, name) {
        if (!layer.property('ADBE Effect Parade').canAddProperty('Mettle SkyBox Chromatic Aberrat')) return null;
        var ca = fx(layer, 'Mettle SkyBox Chromatic Aberrat', name);
        ca.property('Mettle SkyBox Chromatic Aberrat-0009').setValue(0); ca.property('Mettle SkyBox Chromatic Aberrat-0002').setValue(1); ca.property('Mettle SkyBox Chromatic Aberrat-0005').setValue(0);
        return ca;
    }
    // the moving textures of one side: flow, wriggle along the map, slice shift, soft focus, colour split
    function textureFx(layer) {
        var f1 = fx(layer, 'ADBE Turbulent Displace', 'Dove \u6d41\u52a8'); f1.property('ADBE Turbulent Displace-0001').setValue(4); f1.property('ADBE Turbulent Displace-0005').setValue(1);
        var f2 = fx(layer, 'ADBE Displacement Map', 'Dove \u626d\u52a8');
        f2.property('ADBE Displacement Map-0002').setValue(5); f2.property('ADBE Displacement Map-0004').setValue(5);
        f2.property('ADBE Displacement Map-0006').setValue(2); f2.property('ADBE Displacement Map-0007').setValue(1);
        var f3 = fx(layer, 'ADBE Displacement Map', 'Dove \u5207\u7247\u9519\u4f4d');
        f3.property('ADBE Displacement Map-0002').setValue(5); f3.property('ADBE Displacement Map-0004').setValue(5);
        f3.property('ADBE Displacement Map-0005').setValue(0); f3.property('ADBE Displacement Map-0006').setValue(2); f3.property('ADBE Displacement Map-0007').setValue(1);
        fx(layer, 'ADBE Gaussian Blur 2', 'Dove \u67d4\u7126').property('ADBE Gaussian Blur 2-0003').setValue(1);
        vrSplit(layer, 'Dove \u8272\u5f69\u5206\u79bb');
    }
    // 3.3 S4c: the motion field (\u8fd0\u52a8\u573a: R = 128 + dx, G = 128 + dy) as a real displacement of a side, right after \u6d41\u52a8; the map
    // stretched to fit and the edge pixels wrapped, as \u626d\u52a8 (writeTextures points it at the field and drives its amplitude)
    function motionFx(layer) {
        var d = fx(layer, 'ADBE Displacement Map', 'Dove \u8fd0\u52a8\u7f6e\u6362');
        d.property('ADBE Displacement Map-0002').setValue(1); d.property('ADBE Displacement Map-0004').setValue(2);   // red for x, green for y
        d.property('ADBE Displacement Map-0006').setValue(2); d.property('ADBE Displacement Map-0007').setValue(1);
        try { d.moveTo(2); } catch (ignoreMove) {}
    }
    function silhouetteFx(layer) {
        fx(layer, 'ADBE Tint', 'Dove \u7070\u5ea6').property('ADBE Tint-0003').setValue(100);
        fx(layer, 'ADBE Easy Levels2', 'Dove \u526a\u5f71');
        var tint = fx(layer, 'ADBE Tint', 'Dove \u7740\u8272'); tint.property('ADBE Tint-0001').setValue([0, 0, 0, 1]); tint.property('ADBE Tint-0003').setValue(100);
        layer.blendingMode = BlendingMode.SCREEN;
    }
    // The Rust receipt lists optional groups of a fresh standard card.
    // Re-evaluate on the actual parameters: analysis may have contributed
    // non-zero defaults after the receipt. Keep every source, clock, matte,
    // layer index and active effect in place. Never strip an existing group.
    function mutedGroups(p) {
        var mask = 0;
        if (!p.silkStrength && p.flow === 0 && p.wriggle === 0 && p.sliceShift === 0 && p.blur === 0 && p.rgb === 0) mask |= 1;
        if (p.reveal === 0) mask |= 2;
        if (p.silhouette === 0) mask |= 4;
        if (p.match === 0) mask |= 8;
        return mask;
    }
    function dormant(m, bit) {
        return m.build === BUILD && m.dormantVersion === 1 && (m.dormantFx & bit) !== 0;
    }
    function addSide(m, layer) {
        if (!dormant(m, 1)) { textureFx(layer); return; }
        // A moving original can already carry its own colour correction.
        m.textureSlots.push(layer.property('ADBE Effect Parade').numProperties);
    }
    // A captured pair has one private, muted PNG sequence. Its A and B
    // pictures use the same file and the same texture block. Make two AE
    // copies before wiring the two time expressions or any effect controls.
    // Never duplicate a user's shot, a legacy layer or a timed precomp.
    function seedSides(out,first,m,job,old) {
        if(old||job.refresh||!m.running||m.running.mode!=='captured'||m.motionV!==1||
                m.running.source!==m.assets.seq||!m.assets.seq||dormant(m,1)||
                typeof first.duplicate!=='function'||(job.gain||1)!==1)return null;
        var src=first.source,fxCount=effectCount(first);
        if(!src||src.id!==m.assets.seq||src.useProxy||src.width!==out.width||src.height!==out.height||
                !same(src.pixelAspect,out.pixelAspect)||!first.timeRemapEnabled||first.audioEnabled||
                first.parent||first.hasTrackMatte||first.isTrackMatte||first.locked||first.threeDLayer||
                first.adjustmentLayer||first.solo||!first.enabled||first.index!==1||
                (fxCount!==4&&fxCount!==5))return null;
        var before=out.numLayers,ids={},i,q,created=[],j;
        for(i=1;i<=before;i++)ids['$'+out.layer(i).id]=true;
        try{
            for(i=0;i<2;i++){
                q=first.duplicate();
                if(!q||!q.id||q.containingComp.id!==out.id||ids['$'+q.id])throw Error('wrong layer copy');
                created.push(q);ids['$'+q.id]=true;
                if(out.numLayers!==before+i+1||!q.source||q.source.id!==src.id||
                        !q.timeRemapEnabled||q.audioEnabled||!same(q.startTime,first.startTime)||
                        q.parent||q.adjustmentLayer||q.hasTrackMatte||q.isTrackMatte||q.locked||
                        q.blendingMode!==first.blendingMode||effectCount(q)!==fxCount)throw Error('incomplete layer copy');
                q.selected=false;
                // All properties are reacquired from each duplicate.
                for(j=1;j<=fxCount;j++){
                    var a=first.property('ADBE Effect Parade').property(j),b=q.property('ADBE Effect Parade').property(j);
                    if(!b||a.name!==b.name||a.matchName!==b.matchName||a.enabled!==b.enabled)throw Error('wrong texture block');
                }
            }
            traceTime('seedSides');return created;
        }catch(copyError){
            // Never guess which layer to remove after a partial host call.
            for(i=created.length-1;i>=0;i--)created[i].remove();
            if(out.numLayers!==before)throw fail('\u672a\u80fd\u5b89\u5168\u590d\u5236\u8fde\u7eed\u753b\u9762\uff0c\u539f\u6709\u955c\u5934\u5df2\u4fdd\u7559\u3002','REMAP_COPY');
            return null;
        }
    }
    function addMatch(m, layer) {
        if (!dormant(m, 8)) transformFx(layer, 'Dove \u5339\u914d');
        else try { layer.motionBlur = true; } catch (ignoreBlur) {}
    }
    function windowBody(layer, paint) {
        shapeGroup(layer, '\u5706\u5f62', 'ellipse', paint); shapeGroup(layer, '\u77e9\u5f62', 'rect', paint); softEdge(layer);
    }
    function wakingGroups(m, p) {
        return dormant(m, 15) ? (m.dormantFx & ~mutedGroups(p)) : 0;
    }
    function changedGroup() {
        throw fail('\u8be5\u7ec4\u5df2\u5728 AE \u5185\u624b\u6539\u3002\u4e3a\u4fdd\u7559\u539f\u8c03\u8282\uff0c\u672a\u66ff\u6362\u8fd9\u4e00\u5c42\u3002\u53ef\u5728\u65b0\u5b9e\u4f8b\u4e2d\u542f\u7528\u6b64\u9879\u3002', 'CUSTOM_GROUP');
    }
    function effectCount(layer) { return layer.property('ADBE Effect Parade').numProperties; }
    function insertBlock(layer, before, count, start) {
        var n = effectCount(layer), i;
        if (n - before !== count || start < 0 || start > before) changedGroup();
        // Each move invalidates all property handles in an indexed group.
        // Insert from the tail to preserve order without retaining a handle.
        if (start < before) for (i = 0; i < count; i++) layer.property('ADBE Effect Parade').property(n).moveTo(start + 1);
    }
    function uniqueEffect(layer, name, match) {
        var e = layer.property('ADBE Effect Parade'), i, position = 0;
        for (i = 1; i <= e.numProperties; i++) if (e.property(i).name === name) {
            if (position || e.property(i).matchName !== match) changedGroup();
            position = i;
        }
        if (!position) changedGroup();
        return position;
    }
    function wakeGroups(m, p) {
        // Called on a private, unpublished revision only. A failed insertion
        // abandons the whole revision, including newly created vector groups.
        var groups = wakingGroups(m, p);
        if (!groups) return;
        var k = comps(m), out = k.out, i, j, layer, before, start, count, names;
        if (groups & 1) {
            names = ['Dove \u00b7 \u5b9e\u65f6', 'A \u00b7 \u5b9a\u683c', 'B \u00b7 \u5b9a\u683c', 'B \u00b7 \u526a\u5f71'];
            var blocked = ['Dove \u6d41\u52a8', 'Dove \u626d\u52a8', 'Dove \u5207\u7247\u9519\u4f4d', 'Dove \u67d4\u7126', 'Dove \u8272\u5f69\u5206\u79bb', 'Dove \u8fd0\u52a8\u7f6e\u6362'];
            if (!m.textureSlots || m.textureSlots.length !== names.length) changedGroup();
            for (i = 0; i < names.length; i++) {
                layer = layerNamed(out, names[i]);
                if (!layer || layer.locked) changedGroup();
                for (j = 0; j < blocked.length; j++) if (named(layer, blocked[j])) changedGroup();
                start = m.textureSlots[i]; before = effectCount(layer);
                if (typeof start !== 'number' || Math.floor(start) !== start || start < 0 || start >= before) changedGroup();
                var anchor = i === 1 ? 'Dove \u8854\u63a5' : 'Dove \u955c\u50cf', effect = i === 1 ? 'ADBE Gradient Wipe' : 'ADBE Tile';
                if (i === 3 && !dormant(m, 4)) { anchor = 'Dove \u7070\u5ea6'; effect = 'ADBE Tint'; }
                if (uniqueEffect(layer, anchor, effect) !== start + 1) changedGroup();
                textureFx(layer); count = effectCount(layer) - before;
                if (count !== 4 && count !== 5) changedGroup();
                insertBlock(layer, before, count, start);
                if (i !== 3 && k.data && k.data.motion) {
                    motionFx(layer);
                    if (uniqueEffect(layer, 'Dove \u8fd0\u52a8\u7f6e\u6362', 'ADBE Displacement Map') !== 2) changedGroup();
                }
            }
            delete m.textureSlots;
        }
        if (groups & 2) {
            names = ['Dove \u00b7 \u7a97\u53e3 A', 'Dove \u00b7 \u7a97\u53e3', 'Dove \u00b7 \u7a97\u53e3\u5149\u5708'];
            for (i = 0; i < names.length; i++) {
                layer = layerNamed(out, names[i]);
                if (!layer || layer.locked || layer.property('ADBE Root Vectors Group').numProperties || effectCount(layer)) changedGroup();
                windowBody(layer, i === 2 ? 'stroke' : 'fill');
            }
        }
        if (groups & 4) {
            names = ['B \u00b7 \u5b9e\u65f6\u526a\u5f71','B \u00b7 \u526a\u5f71'];
            for (i = 0; i < names.length; i++) {
                layer = layerNamed(out, names[i]);
                if (!layer || layer.locked || named(layer,'Dove \u7070\u5ea6') || named(layer,'Dove \u526a\u5f71') || named(layer,'Dove \u7740\u8272') ||
                        layer.blendingMode !== BlendingMode.SCREEN) changedGroup();
                before = effectCount(layer);
                start = i === 0 ? 0 : uniqueEffect(layer,'Dove \u955c\u50cf','ADBE Tile') - 1;
                if (i === 0 && before) changedGroup();
                silhouetteFx(layer); insertBlock(layer, before, 3, start);
            }
        }
        if (groups & 8) {
            names = ['A \u00b7 \u5b9a\u683c','B \u00b7 \u5b9a\u683c','B \u00b7 \u526a\u5f71','Dove \u00b7 \u5b9e\u65f6','Dove \u00b7 \u53d1\u5149','Dove \u00b7 \u8854\u63a5\u906e\u7f69 B','Dove \u00b7 \u8854\u63a5\u906e\u7f69 \u526a\u5f71'];
            for (i = 0; i < names.length; i++) {
                layer = layerNamed(out, names[i]);
                if (!layer && i === 6 && typeof layerNamed(out,'B \u00b7 \u526a\u5f71').setTrackMatte === 'function') continue;
                if (!layer || layer.locked || named(layer,'Dove \u5339\u914d')) changedGroup();
                before = effectCount(layer); start = uniqueEffect(layer,'Dove \u955c\u50cf','ADBE Tile');
                var keepBlur = layer.motionBlur;
                transformFx(layer, 'Dove \u5339\u914d'); insertBlock(layer, before, 1, start);
                if (layer.motionBlur !== keepBlur) layer.motionBlur = keepBlur;
            }
        }
        m.dormantFx &= ~groups;
        if (!m.dormantFx) { delete m.dormantFx; delete m.dormantVersion; }
    }
    function wipeFx(layer, invert) {
        var gw = fx(layer, 'ADBE Gradient Wipe', 'Dove \u8854\u63a5'); gw.property('ADBE Gradient Wipe-0004').setValue(3);   // stretch the map to fit
        if (invert) gw.property('ADBE Gradient Wipe-0005').setValue(1);
        return gw;
    }
    function clearMatte(layer) {
        try {
            if (typeof layer.removeTrackMatte === 'function') {
                if (layer.hasTrackMatte) { var m0 = layer.trackMatteLayer, t0 = layer.trackMatteType; layer.removeTrackMatte(); T.journal.note(function () { if (m0) layer.setTrackMatte(m0, t0); }); }
                return;
            }
        } catch (e) {}
        try { if (layer.trackMatteType !== TrackMatteType.NO_TRACK_MATTE) { var t1 = layer.trackMatteType; layer.trackMatteType = TrackMatteType.NO_TRACK_MATTE; T.journal.note(function () { layer.trackMatteType = t1; }); } } catch (ignore) {}
    }

    // ---------- files ----------
    function importStill(path, folder, name, size, par, rawAlpha) {
        var file = new File(path);
        if (!file.exists) throw fail('\u5b9a\u683c\u753b\u9762\u6ca1\u6709\u751f\u6210\uff1a' + file.name + '\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'STILL_MISSING');
        var io = new ImportOptions(file);
        try { io.sequence = false; } catch (ignoreSeq) {}
        var f = app.project.importFile(io);
        CAP.interpretNew(f, rawAlpha);
        try { if (par && Math.abs(f.pixelAspect - par) > 0.0001) f.pixelAspect = par; } catch (ignorePar) {}
        f.parentFolder = folder; f.name = name;
        try { f.comment = 'DOVE_ASSET_V1|' + json().stringify({version:1, id:f.id, folder:folder.id, dir:String(file.parent.fsName)}); } catch (ignoreMark) {}
        return f;
    }
    function smallFiles(dir) { return {a:dir + '/A_small.png', b:dir + '/B_small.png', depth:dir + '/depth.png'}; }
    // the capture folder where the project's own footage of it is now (relinked after a move), else where it was made
    function stillsDir(m) {
        var f = item(m.assets.smallB) || item(m.assets.stillB);
        try { if (f && f.file && f.file.exists) return String(f.file.parent.fsName); } catch (e) {}
        return (m.stills && m.stills.dir) || '';
    }

    // ---------- the analysis pictures (3.3 S4c: \u4e1d\u6ed1\u6a21\u5f0f's data) ----------
    // S4a renders the window as a sequence and the panel's Node (S4b) makes four small sequences of it under data.dir, one
    // file per comp frame: mask/mask_%06d.png (8-bit grey, 255 = the subject), dist/dist_%06d.png (16-bit, the distance
    // from the subject, 65535 = the long side), depth/depth_%06d.png (16-bit, 65535 = nearest) and motion/motion_%06d.png
    // (R = 128 + dx, G = 128 + dy, B = confidence). They come in as ordinary sequence footage of the transition's folder
    // (m.assets.data, by kind; m.data describes them) and feed the writers below: two parts of the map, the depth part, a
    // displacement source and the light's matte. A transition without them is written exactly as before.
    var KINDS = ['mask', 'dist', 'depth', 'motion', 'sort'];
    function pad6(n) { var s = String(n); while (s.length < 6) s = '0' + s; return s; }
    function dataFile(dir, kind, frame) { return dir + '/' + kind + '/' + kind + '_' + pad6(frame) + '.png'; }
    function kindIn(data, kind) { var i; if (data && data.kinds) for (i = 0; i < data.kinds.length; i++) if (data.kinds[i] === kind) return true; return false; }
    // the footage id of one kind this transition carries, or null
    function dataId(m, kind) { var d = m && m.assets ? m.assets.data : null; return d && d[kind] ? d[kind] : null; }
    function anyData(m) { var i; for (i = 0; i < KINDS.length; i++) if (dataId(m, KINDS[i])) return true; return false; }
    // the footage items by kind (null for one it has not), or null for a transition without data
    function dataItems(d) { var out = null, i; if (d) { out = {}; for (i = 0; i < KINDS.length; i++) out[KINDS[i]] = d[KINDS[i]] ? item(d[KINDS[i]]) : null; } return out; }
    function markData(f, folder, dir) { try { f.comment = 'DOVE_ASSET_V1|' + json().stringify({version:1, id:f.id, folder:folder.id, dir:String(dir)}); } catch (ignoreMark) {} }
    // a data sequence's layer in step with the composition: its file numbers are comp frames, so the frame numbered
    // data.frames[0] shows at that comp frame. The layer spans the whole comp with a time remap held at the sequence's first
    // and last frames (3.3 R2b, S4c review \u00a71.1: \u8c03\u8282 changes the length or the window in place and leaves the data where it
    // is, which must then still cover the new window: outside the analysed frames the nearest one holds, so the map, the
    // displacement and the mattes never drop out). Time remap first, then the span (an unremapped layer is cut to its
    // source's length); a quarter frame into each frame so 23.976 and 29.97 fps never show the frame before (2.8.2).
    function dataLayer(comp, footage, name, m) {
        var l = comp.layers.add(footage), fd = comp.frameDuration, t0 = m.data.frames[0] * fd, dur = (m.data.frames[1] - m.data.frames[0] + 1) * fd;
        l.name = name; try { l.audioEnabled = false; } catch (ignoreAudio) {}
        l.startTime = 0;
        tr(l, 'ADBE Anchor Point').setValue([footage.width / 2, footage.height / 2]);
        tr(l, 'ADBE Position').setValue([comp.width / 2, comp.height / 2]);
        if (footage.width !== comp.width || footage.height !== comp.height) tr(l, 'ADBE Scale').setValue([comp.width / footage.width * 100, comp.height / footage.height * 100]);
        l.timeRemapEnabled = true;
        try { l.inPoint = 0; l.outPoint = comp.duration; } catch (ignoreSpan) {}
        setE(l.property('ADBE Time Remapping'), 'Math.max(0,Math.min(' + num(dur - fd) + ',time-' + num(t0) + '))+' + num(fd / 4) + ';');
        return l;
    }
    // each kind present as ONE sequence footage (as capture.jsx importSequence: AE takes the frame numbers from the names),
    // conformed to the comp's frame rate, named by the transition's stamp. On any failure what came in goes and the
    // transition is built without data, its metadata saying why (info and the panel show it).
    function importData(m, k, folder, data, fps, par, made) {
        var ids = {mask:null, dist:null, depth:null, motion:null}, items = {mask:null, dist:null, depth:null, motion:null}, got = [], i, kind, file, io, f, n, want;
        try {
            if (!data.dir || !data.frames || !(data.frames.length === 2) || !(data.frames[1] >= data.frames[0])) throw fail('\u6570\u636e\u56fe\u7684\u63cf\u8ff0\u4e0d\u5b8c\u6574\uff08\u6ca1\u6709\u76ee\u5f55\u6216\u5e27\u8303\u56f4\uff09\u3002', 'DATA_BAD');
            want = data.frames[1] - data.frames[0] + 1;
            for (i = 0; i < KINDS.length; i++) {
                kind = KINDS[i];
                if (!kindIn(data, kind)) continue;
                file = new File(dataFile(data.dir, kind, data.frames[0]));
                if (!file.exists) throw fail('\u6570\u636e\u56fe\u6ca1\u6709\u751f\u6210\uff1a' + file.name + '\u3002', 'DATA_MISSING');
                io = new ImportOptions(file);
                io.sequence = true; try { io.forceAlphabetical = false; } catch (ignoreAlpha) {}
                f = app.project.importFile(io); got.push(f);
                try { f.mainSource.conformFrameRate = fps; } catch (ignoreRate) {}
                try { if (par && Math.abs(f.pixelAspect - par) > 0.0001) f.pixelAspect = par; } catch (ignorePar) {}
                f.parentFolder = folder; f.name = m.assets.stamp + '_' + kind;
                n = Math.round(f.duration * fps);
                if (n < want) throw fail('\u6570\u636e\u56fe ' + kind + ' \u53ea\u6709 ' + n + ' \u5e27\uff0c\u5e94\u4e3a ' + want + ' \u5e27\uff08\u5e8f\u5217\u4e2d\u95f4\u7f3a\u5e27\uff09\u3002', 'DATA_MISSING');
                markData(f, folder, data.dir);
                ids[kind] = f.id; items[kind] = f;
            }
        } catch (e) {
            for (i = got.length - 1; i >= 0; i--) try { got[i].remove(); } catch (ignoreGone) {}
            m.data = {state:'failed', reason:String(e.message || e)};
            return;
        }
        for (i = 0; i < got.length; i++) made.push(got[i]);
        if (!m.data) m.data = data;
        m.assets.data = ids; k.data = items;
    }
    // (3.3 R2b, S4c review 2.2 / I1 review I-4: adoptData, which moved the replaced transition's data footage into the new one
    // on a refresh without new pictures, went: the panel analyses a sequence job anew on every \u5237\u65b0 (design 02 \u00a72.3), so a
    // build carries new pictures, a failure record, or none, and old pictures never meet new colour frames)
    // the data sequences a transition carries, still in the project (a deleted one is taken again by \u5237\u65b0)
    function dataThere(m, k) { var i; for (i = 0; i < KINDS.length; i++) if (dataId(m, KINDS[i]) && !(k.data && k.data[KINDS[i]])) throw fail('\u8f6c\u573a\u7684\u6570\u636e\u56fe\u5728\u9879\u76ee\u9762\u677f\u91cc\u88ab\u5220\u9664\u4e86\uff1a\u70b9\u300c\u5237\u65b0\u300d\u91cd\u65b0\u751f\u6210\u3002', 'NEEDS_REFRESH'); }

    // ---------- the transition map: from the two small stills ----------
    var PARTS = [{key:'similar', weight:'mapSimilar'}, {key:'luma', weight:'mapLuma'}, {key:'color', weight:'mapColor'}, {key:'edges', weight:'mapEdges'},
        {key:'slices', weight:'mapSlices'}, {key:'depth', weight:'mapDepth'}, {key:'subject', weight:'mapSubject'}, {key:'dist', weight:'mapSubject'}];
    // the weights as used: a depth part without its picture weighs nothing (the panel computes it first)
    function weights(p, m) {
        var w = {}, sum = 0, i, k, v;
        for (i = 0; i < PARTS.length; i++) {
            v = p[PARTS[i].weight] || 0;
            if (PARTS[i].key === 'depth' && !(m && m.assets && m.assets.depth)) v = 0;
            // 3.3 S4c: the depth sequence stands in for depth.png; the subject part needs the mask, the distance part (half the
            // subject's weight: the front leaves the subject outwards) the distance field
            if (PARTS[i].key === 'depth' && dataId(m, 'depth')) v = p.mapDepth || 0;
            if (PARTS[i].key === 'subject' && !dataId(m, 'mask')) v = 0;
            if (PARTS[i].key === 'dist') v = dataId(m, 'dist') ? v * 0.5 : 0;
            w[PARTS[i].key] = v; sum += v;
        }
        // In a single-input similarity map, a normalized weight is always 100%.
        // Keep the difference image even at zero. Shape its contrast AFTER auto levels.
        if (m && m.similarityControl === 1 && m.preset === 'similar' && sum === w.similar) {
            w.similar = 100; sum = 100;
        }
        if (sum <= 0) { w.luma = 100; sum = 100; }
        for (k in w) if (own(w, k)) w[k] = w[k] / sum * 100;
        return w;
    }
    function buildPart(key, m, k) {
        var map = k.map, layer;
        if (key === 'similar') {
            var diff = smallComp(k.folder, k.out, m.assets.stamp + '_SIMILAR', [map.width, map.height]); m.assets.extra.push(diff.id);
            grayscale(stillLayer(diff, k.smallB, 'B'));
            var a = grayscale(stillLayer(diff, k.smallA, 'A')); a.blendingMode = BlendingMode.DIFFERENCE;
            layer = nest(map, diff);
        } else if (key === 'slices') {
            layer = nest(map, ensureSlices(m, k).comp);
        } else if (key === 'subject') {
            // 3.3 S4c: the subject mask (255 = the subject): plain it crosses over last, inverted first
            layer = dataLayer(map, k.data.mask, 'subject', m);
            fx(layer, 'ADBE Invert', 'Dove \u4e3b\u4f53\u5148\u884c');
        } else if (key === 'dist') {
            // 3.3 S4c: the distance from the subject (dark at it): plain the front leaves the subject outwards, inverted it closes in
            layer = dataLayer(map, k.data.dist, 'dist', m);
            fx(layer, 'ADBE Invert', 'Dove \u4e3b\u4f53\u5148\u884c');
        } else if (key === 'depth') {
            layer = k.data && k.data.depth ? dataLayer(map, k.data.depth, 'depth', m) : stillLayer(map, k.depth, 'depth');   // 3.3 S4c: the sequence when there is one
            fx(layer, 'ADBE Invert', 'Dove \u8fd1\u5904\u5148\u884c');   // depth.png: brighter = nearer; what is dark goes first
        } else {
            layer = stillLayer(map, k.smallB, 'B');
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
        var info = m.assets.slices, n = clamp(Math.round(m.params.sliceCount || 12), 3, 40), size = [k.map.width, k.map.height];
        var sc = info ? item(info.comp) : null, sh = info ? item(info.shift) : null;
        if (!(sc instanceof CompItem)) {
            sc = smallComp(k.folder, k.out, m.assets.stamp + '_SLICES', size);
            info = m.assets.slices = {comp:sc.id, shift:null, n:0, seed:(info && typeof info.seed==='number') ? info.seed : (typeof m.sliceSeed==='number' ? m.sliceSeed : 0x444f5645)};
        }
        if (!(sh instanceof CompItem)) {
            sh = smallComp(k.folder, k.out, m.assets.stamp + '_SLICESHIFT', size);
            var lifted = nest(sh, sc, 'Dove \u00b7 \u6761\u7eb9');
            var lv = fx(lifted, 'ADBE Easy Levels2', 'Dove \u5355\u5411'); lv.property('ADBE Easy Levels2-0006').setValue(0.5);
            info.shift = sh.id;
        }
        if (info.n !== n) { drawStripes(sc, n, info.seed); info.n = n; }
        k.slices = sc; k.shift = sh;
        if (!layerNamed(k.out, 'Dove \u00b7 \u5207\u7247')) { var l = fitted(k.out, sh, 'Dove \u00b7 \u5207\u7247'); l.enabled = false; l.moveToEnd(); }
        return {comp:sc, shift:sh};
    }

    // ---------- build ----------
    // OUT, top to bottom: post (lens split, shake, glow), the light layers, the window mattes and B in the window, the
    // stills (B's silhouette, B's first frame, A's last frame), the live adjustment layers (B's silhouette after the cut, the
    // moving side), the hidden map and slices, the control null. Before the cut the moving side is A and the still is B;
    // after it, the other way round. The stills' wipes are complementary (B shows where the map is below the progress,
    // A stays where it is above it), which is 2.8.x's "A wiped away over B" on both sides of the cut.
    function comps(m) {
        var a = m.assets;
        return {out:item(a.output), map:item(a.map), band:item(a.band), folder:item(a.folder), stillA:item(a.stillA), stillB:item(a.stillB),
            smallA:item(a.smallA), smallB:item(a.smallB), depth:a.depth ? item(a.depth) : null,
            slices:a.slices ? item(a.slices.comp) : null, shift:a.slices ? item(a.slices.shift) : null, data:dataItems(a.data)};
    }
    // 2.8.5 (F01/F02): prepare's plan says which layer the transition goes right above (null: the bottom of the comp). The
    // stills were taken for that stack: a planned layer deleted while AE wrote them stops the build.
    function placeAsPlanned(c, host, job) {
        var plan = job.plan, above;
        if (!plan) throw fail('\u8fd9\u6b21\u51c6\u5907\u7684\u753b\u9762\u6ca1\u6709\u653e\u7f6e\u8ba1\u5212\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'JOB_GONE');
        if (plan.aboveId === null) { host.moveToEnd(); return; }
        above = findLayer(c, plan.aboveId);
        if (!above) throw fail('\u8f6c\u573a\u8981\u653e\u7684\u4f4d\u7f6e\u5728 AE \u5199\u5b9a\u683c\u7684\u65f6\u5019\u88ab\u5220\u6389\u4e86\u4e00\u5c42\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'PLACE_GONE');
        host.moveBefore(above);
    }
    // the transition a new one stacks on, by its uid (its layer id can change with a refresh)
    // Save a compact, document-independent witness for the overlapping
    // Dove layers whose pixels went into a sequence. A parameter edit
    // can change a predecessor without changing its layer or source ID.
    // Never rewrite a successor's controls on an edit, poll, undo or redo.
    function belowVersion(l) {
        var s=l.comment, i, h=2166136261;
        if (typeof s!=='string') throw fail('无法读取叠加输入。','TARGET_UNREADABLE');
        s+='|'+[l.id,l.source?l.source.id:0,l.enabled,l.solo,l.inPoint,l.outPoint,l.startTime,l.stretch,l.effectsActive].join('|');
        if (isLive(l)) s+='|'+envelopeText(l);
        for(i=0;i<s.length;i++){
            h^=s.charCodeAt(i);
            h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;
        }
        return s.length+'.'+h;
    }
    function rememberBelow(c,host,m,job) {
        if (m.picture!=='sequence' || !m.input) return;
        var skip={},ids=job.skip||[],i,x,rows=[],fd=c.frameDuration,w=m.printWindow||m.window;
        for(i=0;i<ids.length;i++) skip['$'+ids[i]]=true;
        if (job.replaceId) skip['$'+job.replaceId]=true;
        for(i=host.index+1;i<=c.numLayers;i++){
            x=c.layer(i);
            if (skip['$'+x.id] || x.outPoint<=w[0]+.00001*fd || x.inPoint>w[1]+.00001*fd || x.guideLayer) continue;
            if (!BR.isBridge(x) && !(g.DoveStack&&g.DoveStack.isFx(x)) && !(g.DoveRoto&&g.DoveRoto.isRoto(x))) continue;
            rows.push([x.id,belowVersion(x)]);
        }
        if (rows.length) m.input.lower=rows;
    }
    function changedBelow(host,m) {
        var c=host.containingComp,rows=m.input&&m.input.lower,i,x,prev=host.index;
        if (!rows || !rows.length) return false;
        try {
            for(i=0;i<rows.length;i++){
                x=app.project.layerByID ? app.project.layerByID(rows[i][0]) : findLayer(c,rows[i][0]);
                if (!x || x.containingComp.id!==c.id || x.index<=prev || belowVersion(x)!==rows[i][1]) return true;
                prev=x.index;
            }
            return false;
        } catch (lost) { return true; }
    }
    function predecessorUid(c, job) {
        var l = job.plan && job.plan.predecessorId ? findLayer(c, job.plan.predecessorId) : null, pm = l ? BR.metadata(l) : null;
        return pm && pm.uid ? pm.uid : null;
    }
    // job: the capture (jsx/capture.jsx) of the two frames; w: the transition's window {t0, t1, cut, frames, peak};
    // extra: {old (the layer this one replaces), preset, analysis, analysed, auto, timing, depth (the panel made depth.png)}
    // Avoid mixing a new colour capture with missing or unrelated guidance.
    function requireSequence(job, data) {
        if (job.picture !== 'sequence') return;
        if(job.rawSequence===true){
            if(data || !job.stillFrames || job.last<job.first || CAP.missing(job).length) throw fail('普通模式的连续帧不完整。','NEEDS_FRAMES');
            return;
        }
        var i, frame, kind;
        if (!data || data.state || !data.frames || data.frames.length !== 2 || data.frames[0] !== job.first ||
                data.frames[1] !== job.last || data.inputs !== job.last - job.first + 1 || !/^[0-9a-f]{64}$/.test(data.inputSha) ||
                !/^[0-9a-f]{64}$/.test(data.content) || !data.sha || !/^[0-9a-f]{64}$/.test(data.verifiedManifest) ||
                data.verifiedManifest !== data.sha.manifest || !data.manifest || new File(data.manifest).fsName !== new File(job.dir + '/analysis/manifest.json').fsName ||
                !data.dir || new Folder(data.dir).fsName !== new Folder(job.dir + '/analysis').fsName)
            throw fail('丝滑分析与本次画面不匹配，已保留原画面。请重试或切回普通模式。', 'SILK_INCOMPLETE');
        for (i = 0; i < KINDS.length; i++) {
            kind = KINDS[i];
            if (kind === 'sort' && !job.sortMap) { if(kindIn(data,kind))throw fail('Unexpected sort map.','SILK_INCOMPLETE'); continue; }
            if (!kindIn(data, kind)) throw fail('丝滑缺少 ' + kind + ' 数据，已保留原画面。', 'SILK_INCOMPLETE');
            for (frame = job.first; frame <= job.last; frame++)
                if (!CAP.written(dataFile(data.dir, kind, frame))) throw fail('丝滑的 ' + kind + ' 第 ' + frame + ' 帧不完整，已保留原画面。', 'SILK_INCOMPLETE');
        }
    }
    // Native light + post only. Texture, matching or image analysis must
    // materialize real references before any write to this layer.
    function timelineLightSafe(p) {
        return !!p && !p.match && !p.silhouette && !p.reveal && !p.reflection && !p.mapDepth && !p.mapSubject;
    }
    function directLightSafe(p) {
        return !!p && !(p.flow || p.wriggle || p.rgb || p.blur || p.edgeGlow || p.sliceShift ||
            p.mapSlices || p.mapDepth || p.mapSubject || p.match || p.silhouette || p.reveal || p.silkStrength || p.reflection);
    }
    function build(c, job, w, p, presetName, extra) {
        extra = extra || {};
        requireSequence(job, extra.data);
        var fd = c.frameDuration, A = job.aId ? findLayer(c, job.aId) : null, B = findLayer(c, job.bId), old = extra.old || null, i;
        if (!B) throw fail('\u5207\u70b9\u540e\u7684\u955c\u5934\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'TARGET_GONE');
        // 3.3 (deep, R1a): the two stills are the frames before and at the cut: of a sequence capture (\u4e1d\u6ed1) the two it names
        // (stillFrames; the rest of the window feeds the analysis pictures only), of a two-frame capture its first and last
        var directLight = job.directLight === true;
        var atCutLight = !!(directLight && job.atCutLight && job.motionV===1 && job.currentLight===1 && A &&
            job.aId!==job.bId && job.first+1===job.last && job.last===Math.round(job.cut/fd) && timelineLightSafe(p));
        if (directLight && ((!atCutLight && (A || job.first !== job.last)) || job.mode !== 'full' || job.picture === 'sequence' ||
                extra.preset !== 'flash' || extra.data || extra.depth || extra.old || !directLightSafe(p)))
            throw fail('\u6b64\u6548\u679c\u9700\u8981\u5b9e\u62cd\u753b\u9762\uff0c\u8bf7\u91cd\u65b0\u53d6\u5e27\u3002','NEEDS_REFRESH');
        if (!directLight) {
            var sf = job.stillFrames || [job.first, job.last], big = {a:CAP.frameFile(job.dir, sf[0]), b:CAP.frameFile(job.dir, sf[1])}, small = smallFiles(job.dir);
            if (!CAP.written(big.a) || !CAP.written(big.b)) throw fail('AE \u8fd8\u6ca1\u6709\u5199\u5b8c\u5b9a\u683c\u753b\u9762\uff0c\u8bf7\u7a0d\u5019\u518d\u70b9\u3002', 'STILL_MISSING');
            if (!new File(small.a).exists || !new File(small.b).exists) throw fail('\u9762\u677f\u8fd8\u6ca1\u6709\u51c6\u5907\u597d\u8f6c\u573a\u56fe\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'STILL_MISSING');
        }
        var depthFile = extra.depth && new File(small.depth).exists ? small.depth : null;
        if (kindIn(extra.data, 'depth')) depthFile = null;   // 3.3 S4c: the depth sequence stands in for depth.png
        // R1b (S3 review I6): the master the host hands in is kept as it is (a refresh passes the peak key as AE stores it,
        // float32; clean would round it to a whole number)
        var master0 = typeof p.master === 'number' && isFinite(p.master) ? p.master : null;
        p = BR.clean(p); p.durationFrames = w.frames; if (master0 !== null) p.master = master0;
        var stamp = job.id, made = [], folder = null, host = null, size = job.small || smallSize(c.width, c.height); traceTime('checked');
        try {
            folder = app.project.items.addFolder('\u5fb7\u8299 \u00b7 ' + (A ? A.name : BEFORE) + ' \u2192 ' + B.name); made.push(folder);
            if (!directLight) {
                var stillA = importStill(big.a, folder, stamp + '_A', null, c.pixelAspect, job.rawAlpha); made.push(stillA);
                var stillB = importStill(big.b, folder, stamp + '_B', null, c.pixelAspect, job.rawAlpha); made.push(stillB);
                var smallA = importStill(small.a, folder, stamp + '_A_small', size, c.pixelAspect); made.push(smallA);
                var smallB = importStill(small.b, folder, stamp + '_B_small', size, c.pixelAspect); made.push(smallB);
            }
            var depth = depthFile ? importStill(depthFile, folder, stamp + '_depth', size, c.pixelAspect) : null; if (depth) made.push(depth); traceTime('stills');
            var out = newComp(folder, c, stamp + '_OUT'); made.push(out);
            if (!directLight) {
                var map = smallComp(folder, c, stamp + '_MAP', size), band = smallComp(folder, c, stamp + '_BAND', size);
                made.push(map); made.push(band);
            }
            var m = {version:1, directLight:directLight, struct:STRUCT, kind:'bridge', engine:'live', build:BUILD, uid:stamp, params:p, preset:extra.preset || null, cut:job.cut, window:[w.t0, w.t1],
                peak:typeof w.peak === 'number' ? w.peak : null, explicit:!!job.explicit, anchor:typeof job.anchor === 'number' ? job.anchor : null, created:VERSION,
                edge:job.edge || null, edgeId:job.edgeId || null,   // 3.4: which layer's which edge the cut is (a transition made before 3.4 has none: B's in-point)
                scope:{mode:job.mode, boundaryId:job.mode === 'layer' ? B.id : null, baseId:job.baseId || null},
                input:{predecessor:predecessorUid(c, job), dependencies:(job.plan && job.plan.dependencies) || []},
                depth:p.mapDepth > 0 && !depth ? {state:extra.depthError ? 'failed' : 'pending', reason:extra.depthError || ''} : null,
                aId:A ? A.id : null, bId:B.id, aName:A ? A.name : BEFORE, bName:B.name, sources:job.sources || [A ? T.snapshot(A) : null, T.snapshot(B)],
                rustProgram:job.rustPlan && job.rustPlan.program || null, rawSequence:!!job.rawSequence, picture:job.picture === 'sequence' ? 'sequence' : 'stills', data:extra.data || null,
                stills:{dir:job.dir, rawAlpha:job.rawAlpha || 'straight', referenceFactor:job.referenceFactor || 1, first:job.first, last:job.last, gain:job.gain || 1, small:size, perShot:job.perShot || null, frames:[job.first, job.last], stillFrames:job.stillFrames || [job.first, job.last]},
                assets:{stamp:stamp, folder:folder.id, output:out.id, map:map ? map.id : null, band:band ? band.id : null, stillA:stillA ? stillA.id : null, stillB:stillB ? stillB.id : null, smallA:smallA ? smallA.id : null, smallB:smallB ? smallB.id : null,
                    depth:depth ? depth.id : null, extra:[], slices:null},
                timing:extra.timing || null, holds:[], analysis:extra.analysis || null, analysed:extra.analysed || null, auto:extra.auto || null,
                printWindow:[job.first * fd, job.last * fd], fingerprint:typeof job.print === 'string' ? job.print : null};
            // The same card and settings must be reproducible. Carry the
            // actual seed from old files instead of generating a new pattern.
            if (job.refresh && old) {
                var priorStripes=metadata(old), previousSlices=priorStripes && priorStripes.assets && priorStripes.assets.slices;
                if (previousSlices && typeof previousSlices.seed==='number') m.sliceSeed=previousSlices.seed;
            }
            if (atCutLight) { m.motionV=1; m.currentLight=1; m.atCutLight=1; }
            if (!job.refresh || !old || metadata(old).nestedCoverage===1) m.nestedCoverage=1;
            if (m.preset === 'similar' && !extra.relativeOnly) m.similarityControl = 1;
            // Only newly authored round portals use the on-axis camera move.
            // Other shapes, existing projects and historical refreshes keep
            // their authored phase and their exact cover calculation.
            if (m.preset==='portal' && m.rustProgram && g.DoveClock && g.DoveClock.hub &&
                    (!job.refresh || (old && metadata(old).hubV===1))) m.hubV=1;
            if (m.hubV===1) {
                if (!job.refresh)m.edgeCover=2;
                else if (old && (metadata(old).edgeCover===1 || metadata(old).edgeCover===2))m.edgeCover=metadata(old).edgeCover;
            }
            if (!extra.keepLegacyColor) m.keyColorVersion = 1;
            // A saved recipe owns its response. A refresh of a pre-response
            // transition must keep the original brightness and clipping.
            if (!extra.keepLegacyLight) m.lightResponse = extra.keepFirstLight ? 1 : 2;
            if (m.preset === "bright" && m.lightResponse === 2 && g.DoveClock && g.DoveClock.reflected &&
                    (job.refresh && old ? metadata(old).reflect8 === 1 : app.project.bitsPerChannel === 8)) m.reflect8 = 1;
            if (m.reflect8 && g.DoveClock.band) {
                var bandVersion = job.refresh && old ? metadata(old).band8 : 2;
                if (bandVersion === 1 || bandVersion === 2) m.band8 = bandVersion;
            }
            var k = {out:out, map:map, band:band, folder:folder, stillA:stillA, stillB:stillB, smallA:smallA, smallB:smallB, depth:depth};
            // 3.3 S4c: the analysis pictures as sequence footage of the folder: S4a's extra.data (R2b: a refresh brings new ones,
            // a failure record or none; the replaced transition's go with it)
            k.data = null; traceTime('comps');
            // (integration: a failure record {state:'failed', reason} from the panel is kept as it is, not imported)
            if (extra.data && !extra.data.state) importData(m, k, folder, extra.data, job.fps, c.pixelAspect, made); traceTime('guides');
            if (job.picture === 'sequence' && !job.rawSequence) {
                if (!k.data || !k.data.motion || !k.data.depth || !k.data.mask || !k.data.dist)
                    throw fail('丝滑数据未能完整载入。' + ((m.data && m.data.reason) || ''), 'SILK_INCOMPLETE');
                m.depth = null;
            }
            if (!directLight) {
                // MAP: weighted parts over black, then shaping (soft, normalised, organic)
                T.solid(map, [0, 0, 0], 'Dove \u00b7 \u9ed1\u5e95', folder).moveToEnd();
                var ws = weights(p, m);
                for (i = 0; i < PARTS.length; i++) if (ws[PARTS[i].key] > 0) buildPart(PARTS[i].key, m, k);
                // the small stills stay in use even when no part shows them (\u6e05\u7406 and AE's Remove Unused Footage would take them)
                var keepA = stillLayer(map, smallA, 'Dove \u00b7 \u5c0f\u56fe A'), keepB = stillLayer(map, smallB, 'Dove \u00b7 \u5c0f\u56fe B');
                keepA.enabled = false; keepB.enabled = false; keepA.moveToEnd(); keepB.moveToEnd();
                // 3.3 S4c: the data sequences stay in use too, even when no part shows them (as the small stills above)
                if (k.data) for (i = 0; i < KINDS.length; i++) if (k.data[KINDS[i]]) { var keepD = dataLayer(map, k.data[KINDS[i]], 'Dove \u00b7 \u6570\u636e ' + KINDS[i], m); keepD.enabled = false; keepD.moveToEnd(); }
                var shape = adjustment(map, 'Dove \u00b7 \u5851\u5f62', folder); shape.moveToBeginning();
                fx(shape, 'ADBE Gaussian Blur 2', 'Dove \u5e73\u6ed1').property('ADBE Gaussian Blur 2-0003').setValue(1);
                fx(shape, 'ADBE Easy Levels2', 'Dove \u62c9\u4f38');
                var td = fx(shape, 'ADBE Turbulent Displace', 'Dove \u8815\u52a8'); td.property('ADBE Turbulent Displace-0001').setValue(4); td.property('ADBE Turbulent Displace-0005').setValue(1);
                // BAND: the strip of the map crossing over right now (white), for the glowing front
                var bandMap = nest(band, map, 'Dove \u00b7 \u8854\u63a5\u56fe'); bandMap.enabled = false; traceTime('mixMap');
                var front = T.solid(band, [1, 1, 1], 'Dove \u00b7 \u524d\u6cbf', folder); fx(front, 'ADBE Gradient Wipe', 'Dove \u524d\u6cbf').property('ADBE Gradient Wipe-0004').setValue(3);
                var lead = T.solid(band, [1, 1, 1], 'Dove \u00b7 \u524d\u6cbf\u906e\u7f69', folder); fx(lead, 'ADBE Gradient Wipe', 'Dove \u524d\u6cbf').property('ADBE Gradient Wipe-0004').setValue(3);
                T.setMatte(front, lead, TrackMatteType.ALPHA_INVERTED);
            }
            // OUT, built bottom-up
            var ctl = out.layers.addNull(out.duration); ctl.name = CONTROL;
            try { T.adopt(ctl, folder); } catch (ignoreNull) {}   // (3.3 R4) marked as the folder's asset: remove() and \u6e05\u7406 take it with the rest
            fx(ctl, 'ADBE Slider Control', 'P'); fx(ctl, 'ADBE Slider Control', 'E'); fx(ctl, 'ADBE Slider Control', 'G');
            // 3.3 (S3): M, \u4e3b\u5f3a\u5ea6: one peak key at the peak (the beat, else the anchor, else the cut), mirrors as its skeleton,
            // the expression reads the peak key alone; a peak on the window's edge (no room on one side) gets a constant M
            var mSlider = fx(ctl, 'ADBE Slider Control', 'M'), mPlan = envelopePlan(c, m);
            if (mPlan) { m.envelope = {plan:mPlan, managedKeys:[], expression:'', linked:true}; writeEnvelope(mSlider.property(1), m, p.master); }
            else { m.envelope = null; mSlider.property(1).setValue(p.master); } traceTime('controls');
            if (!directLight) {
                var mapLayer = fitted(out, map, 'Dove \u00b7 \u8f6c\u573a\u56fe'); mapLayer.enabled = false;
                // 3.3 S4c: the motion field, hidden: the displacement source of the three textured sides (\u8fd0\u52a8\u7f6e\u6362 below)
                if (k.data && k.data.motion) { var motionL = dataLayer(out, k.data.motion, 'Dove \u00b7 \u8fd0\u52a8\u573a', m); motionL.enabled = false; }
                if (job.motionV===1) m.motionV=1;
                if (job.currentLight===1) {
                    if (m.preset!=='flash' || !timelineLightSafe(p)) throw fail('新参数需要连续画面，请刷新。','NEEDS_FRAMES');
                    m.currentLight=1;
                }
                if (job.captureMotion) {
                    m.running=captureStream(c,job,m,folder,made);
                    nativeColor(c,job,m,folder,made,old);
                }
                else m.running = runningSides(c, job, A, B, w, m.preset, m, old);
                gradientColor(c,job,m,w,folder,made,old);
                var visibleSides=m.running||m.gradientColor;
                if (m.motionV===1 && !m.running && m.currentLight!==1)
                    throw fail('镜头条件已变，未能取得连续画面。请检查输入并刷新。','NEEDS_REFRESH');
                traceTime('sourcePair');
        if (m.running && m.running.mode === 'inside' && movingPreset(m.preset)) m.movingSides=1;
                if (m.running && m.running.mode === 'inside') {
                    sideLayer(out, null, A, 'Dove Run A', 1, m.running);
                    sideLayer(out, null, B, 'Dove Run B', 1, m.running);
                }
                var live = adjustment(out, 'Dove \u00b7 \u5b9e\u65f6', folder); traceTime('livePair');
                var dormantMask = (job.dormantFx || 0) & mutedGroups(p);
                if (!job.refresh && !old && dormantMask) {
                    m.dormantFx = dormantMask; m.dormantVersion = 1;
                    if (dormantMask & 1) m.textureSlots = [];
                }
                addSide(m, live); tile(live, 'Dove \u955c\u50cf', 100); addMatch(m, live); transformFx(live, 'Dove \u7a7f\u8d8a'); transformFx(live, 'Dove \u5f00\u7a97');
                var liveSil = adjustment(out, 'B \u00b7 \u5b9e\u65f6\u526a\u5f71', folder); if (dormant(m, 4)) liveSil.blendingMode = BlendingMode.SCREEN; else silhouetteFx(liveSil);
                var aStill = sideLayer(out, stillA, A, 'A \u00b7 \u5b9a\u683c', job.gain || 1, visibleSides);
                addSide(m, aStill);
                var twins=seedSides(out,aStill,m,job,old);
                wipeFx(aStill, false); tile(aStill, 'Dove \u955c\u50cf', 100); addMatch(m, aStill); transformFx(aStill, 'Dove \u7a7f\u8d8a');
                var aWin = out.layers.addShape(); aWin.name = 'Dove \u00b7 \u7a97\u53e3 A';
                if (!dormant(m, 2)) windowBody(aWin, 'fill');
                var bStill = twins?twins[0]:sideLayer(out, stillB, B, 'B \u00b7 \u5b9a\u683c', job.gain || 1, visibleSides);
                if(twins){bStill.moveToBeginning();bStill.name='B \u00b7 \u5b9a\u683c';}else addSide(m, bStill);
                tile(bStill, 'Dove \u955c\u50cf', 100); addMatch(m, bStill);
                var bSil = twins?twins[1]:sideLayer(out, stillB, B, 'B \u00b7 \u526a\u5f71', job.gain || 1, visibleSides);
                if(twins){bSil.moveToBeginning();bSil.name='B \u00b7 \u526a\u5f71';}else addSide(m, bSil);
                if (dormant(m, 4)) bSil.blendingMode = BlendingMode.SCREEN; else silhouetteFx(bSil); tile(bSil, 'Dove \u955c\u50cf', 100); addMatch(m, bSil);
                // 3.3 S4c: the motion field as a real displacement of the textured sides (writeTextures drives it with the flow)
                if (!dormant(m, 1) && k.data && k.data.motion) { motionFx(live); motionFx(aStill); motionFx(bStill); } traceTime('sideFx');
                // where B shows before the cut: outside A's region, in A's space (A's wipe, mirror and match move), exactly where A's
                // still is wiped away after the cut, so the boundary does not jump at the cut when \u7269\u4f53\u5339\u914d moves the two apart
                // (AE 23+ lets one matte serve both B layers: one buffer before the cut; older AE needs one right above each)
                var mattes = [[bStill, 'Dove \u00b7 \u8854\u63a5\u906e\u7f69 B'], [bSil, 'Dove \u00b7 \u8854\u63a5\u906e\u7f69 \u526a\u5f71']], mi, ml, first = null;
                for (mi = 0; mi < mattes.length; mi++) {
                    if (first && typeof mattes[mi][0].setTrackMatte === 'function') { T.setMatte(mattes[mi][0], first, TrackMatteType.ALPHA_INVERTED); continue; }
                    ml = T.solid(out, [1, 1, 1], mattes[mi][1], folder); if (!first) first = ml;
                    wipeFx(ml, false); tile(ml, 'Dove \u955c\u50cf', 100); addMatch(m, ml);
                    T.setMatte(mattes[mi][0], ml, TrackMatteType.ALPHA_INVERTED);
                }
                var bWin = sideLayer(out, stillB, B, 'B \u00b7 \u5f00\u7a97', job.gain || 1, visibleSides);
                tile(bWin, 'Dove \u955c\u50cf', 100); transformFx(bWin, 'Dove \u5f00\u7a97');
                var win = out.layers.addShape(); win.name = 'Dove \u00b7 \u7a97\u53e3';
                if (!dormant(m, 2)) windowBody(win, 'fill');
                T.setMatte(bWin, win, TrackMatteType.ALPHA); traceTime('mattes');
                var ring = out.layers.addShape(); ring.name = 'Dove \u00b7 \u7a97\u53e3\u5149\u5708'; ring.blendingMode = BlendingMode.ADD;
                if (!dormant(m, 2)) windowBody(ring, 'stroke');
                var glowLayer = fitted(out, band, 'Dove \u00b7 \u53d1\u5149'); glowLayer.blendingMode = BlendingMode.ADD;
                fx(glowLayer, 'ADBE Fill', 'Dove \u7740\u8272'); fx(glowLayer, 'ADBE Gaussian Blur 2', 'Dove \u67d4\u5316').property('ADBE Gaussian Blur 2-0003').setValue(1);
                tile(glowLayer, 'Dove \u955c\u50cf', 100); addMatch(m, glowLayer);   // the glowing front follows A's region (\u7269\u4f53\u5339\u914d)
            }
            var flash = T.solid(out, [1, 1, 1], 'Dove \u00b7 \u95ea\u767d', folder); flash.blendingMode = BlendingMode.ADD;
            var leak = T.solid(out, [0, 0, 0], 'Dove \u00b7 \u6f0f\u5149', folder); leak.blendingMode = BlendingMode.SCREEN;
            var ramp = fx(leak, 'ADBE Ramp', 'Dove \u6f0f\u5149'); ramp.property('ADBE Ramp-0004').setValue([0, 0, 0, 1]); ramp.property('ADBE Ramp-0005').setValue(2);
            // 3.3 S4c: \u4e3b\u4f53\u4fdd\u62a4: the subject mask as the three light layers' inverted luma matte (writeLight sets it), hidden: one
            // for the three on AE 23+, one right above each on older AE (as the B mattes above)
            if (k.data && k.data.mask) {
                var lights = [leak, flash, glowLayer], li, guard = null;
                for (li = 0; li < lights.length; li++) {
                    if (guard && typeof lights[li].setTrackMatte === 'function') continue;
                    guard = dataLayer(out, k.data.mask, 'Dove \u00b7 \u4e3b\u4f53\u4fdd\u62a4', m); guard.enabled = false; guard.moveBefore(lights[li]);
                }
            }
            var post = adjustment(out, 'Dove \u00b7 \u540e\u671f', folder);
            // the glows work on the frame before the shake enlarges it (its mirrored margin), not on the larger picture
            vrSplit(post, 'Dove \u8fb9\u7f18\u8272\u6563');
            fx(post, 'ADBE Glo2', 'Dove \u5149\u611f').property('ADBE Glo2-0002').setValue(160);
            fx(post, 'ADBE Glo2', 'Dove \u67d4\u5149');
            tile(post, 'Dove \u6296\u52a8\u8865\u8fb9', 100);
            if (post.property('ADBE Effect Parade').canAddProperty('ADBE Corner Pin')) fx(post, 'ADBE Corner Pin', 'Dove \u6296\u52a8\u900f\u89c6');
            transformFx(post, 'Dove \u6296\u52a8');
            addCoverage(c,m,post,old); traceTime('lightRig');
            if (!m.directLight && !m.solidPair && m.aId && m.currentLight!==1 &&
                /^(gradientwipe|match|matchleak|slit|portal|pip)$/.test(m.preset) &&
                (!job.refresh || (old && metadata(old).coverageMix===1)) &&
                typeof aStill.setTrackMatte==='function') {
                m.coverageMix=1;
                if(app.project.bitsPerChannel===32 && (!job.refresh || (old && metadata(old).floatMatte===1)))m.floatMatte=1;
                reserve(k,aStill,'A');reserve(k,bStill,'B');reserve(k,bWin,'W');
                if(m.motionV===1 && m.running && m.running.mode==='captured' &&
                        (!job.refresh || (old && metadata(old).windowCoverage===1))){
                    m.windowCoverage=1;
                    if(job.rawSequence && job.stackProof && /^(pip|portal|slit)$/.test(m.preset) &&
                            (!job.refresh || (old && metadata(old).sharedAperture===1)))m.sharedAperture=1;
                    m.fineClock=1;
                }
            }
            // Some ordinary edits have real handles on both sides. They use
            // live A/B and need no remap. A partially transparent geometry
            // adjustment would still show the unscaled shot a second time.
            if (m.solidPair===1 && m.running && !m.running.mode && m.rustProgram &&
                    /^(portal|slit|pip)$/.test(m.preset) &&
                    (!job.refresh || (old && metadata(old).handleWindow===1))) {
                m.handleWindow=1;
                m.fineClock=1;
            }
            // Preserve the clock recipe on refresh and on reopening older projects.
            if (m.solidPair===1 && m.running && m.running.mode==='inside' &&
                (!job.refresh || (old && metadata(old).singleClock===1))) m.singleClock=1;
            if (m.singleClock===1 && (!job.refresh || (old && metadata(old).fineClock===1))) m.fineClock=1;
            // the layer in the composition, where prepare's plan put it (2.8.5: the plan the stills were taken with)
            traceTime('reserve');
            host = c.layers.add(out); traceTime('addHost'); host.name = '\u5fb7\u8299 \u00b7 ' + (presetName || '\u81ea\u7136\u8854\u63a5'); host.label = 12;
            host.startTime = 0; host.audioEnabled = false; traceTime('hostLabel');
            placeAsPlanned(c, host, job); traceTime('hostOrder');
            rememberBelow(c,host,m,job);
            addStackCoverage(host,m,post,job,old); traceTime('hostInputs');
            host.collapseTransformation = true; host.blendingMode = BlendingMode.NORMAL; traceTime('hostBlend');
            for (i = 1; i <= c.numLayers; i++) if (c.layer(i).id !== host.id && c.layer(i).solo) { host.solo = true; break; }
            traceTime('hostSolo');
            if (typeof m.fingerprint !== 'string') m.fingerprint = BR.fingerprint(c, m.printWindow, host.index + 1, job.skip || []); traceTime('place');
            write(host, m, p, made);
            return {layer:host, meta:metadata(host) || m};
        } catch (e) {
            if (host) try { host.remove(); } catch (ignoreHost) {}
            for (var j = made.length - 1; j >= 0; j--) try { made[j].remove(); } catch (ignoreItem) {}
            throw e;
        }
    }
    // the depth picture arrives after the transition was made (the user raised \u6df1\u5ea6\u56fe\u5f15\u5bfc): imported into its folder
    function addDepth(host, m) {
        var k = comps(m), file = smallFiles(stillsDir(m)).depth;
        if (dataId(m, 'depth')) return true;   // 3.3 S4c: the depth sequence is the picture
        if (m.assets.depth && item(m.assets.depth)) return true;
        if (!new File(file).exists || !(k.folder instanceof FolderItem)) return false;
        var d = importStill(file, k.folder, m.assets.stamp + '_depth', m.stills.small, host.containingComp.pixelAspect);
        m.assets.depth = d.id;
        return true;
    }

    // ---------- write (values + expressions) ----------
    // the four stills a transition shows and reads (a deleted one is taken again by \u5237\u65b0: the two frames, or for a \u4e1d\u6ed1
    // instance (picture 'sequence') the whole window again, R1a)
    function stillsThere(k, m) {
        if (m && m.directLight) return;
        var seq = !!(m && m.picture === 'sequence'), f = seq && m.stills && m.stills.frames ? m.stills.frames : null;
        if (!k.stillA || !k.stillB || !k.smallA || !k.smallB) throw fail('\u8f6c\u573a\u7684\u5b9a\u683c\u753b\u9762\u5728\u9879\u76ee\u9762\u677f\u91cc\u88ab\u5220\u9664\u4e86\uff1a\u70b9\u300c\u5237\u65b0\u300d' + (seq ? '\u91cd\u65b0\u6e32\u67d3\u6574\u6bb5\u753b\u9762' + (f ? '\uff08' + (f[1] - f[0] + 1) + ' \u5e27\uff09' : '') : '\u91cd\u65b0\u53d6\u4e24\u5f20\u5b9a\u683c') + '\u3002', 'NEEDS_REFRESH');
    }
    var P = 'thisComp.layer("' + CONTROL + '").effect("P")(1)';
    var E = 'thisComp.layer("' + CONTROL + '").effect("E")(1)';
    var EC = 'Math.max(0,Math.min(1,' + E + '))';
    var G = 'thisComp.layer("' + CONTROL + '").effect("G")(1)';
    // 3.3 (S3): M, \u4e3b\u5f3a\u5ea6 in per cent, keyframed on the control (one peak key at the peak, mirrors as its skeleton, the
    // expression reads the peak key alone): the intensities multiply by it; progress (P, E, G, wipes, moves) does not
    var M = 'thisComp.layer("' + CONTROL + '").effect("M")(1)';
    var MF = '(' + M + '/100)';
    function indexOf(comp, layer) { for (var i = 1; i <= comp.numLayers; i++) if (comp.layer(i).id === layer.id) return i; return 0; }
    // Keep the editor's requested peak percentage separate from the frame grid.
    // An unquantized percentage must survive resizing and save/reopen.
    function visualPeak(m) {
        if (typeof m.peak === 'number') return m.peak;
        if (m.build === BUILD && typeof m.anchor === 'number') return m.anchor;
        return null;
    }
    function progressCode(m, p) { return BR.tools.timeP({t0:m.window[0], t1:m.window[1], peak:visualPeak(m)}, p); }
    function write(host, m, p, owned) { inner(host, m, p, owned); outer(host, m); }
    // the layer in the composition: its span over the window, collapsed, its metadata
    function outer(host, m) {
        var fd = host.containingComp.frameDuration;
        span(host, m.window[0] + fd, m.window[1]);
        if (!host.collapseTransformation) { host.collapseTransformation = true; T.journal.note(function () { host.collapseTransformation = false; }); }
        save(host, m);
    }
    // everything inside the transition's own comps (m.assets): the map, the band, the control, the textures and the rest
    // A read-only eligibility pass. Never derive a highlight texture from
    // an adjustment white, an OUT layer, a held poster or a proxy.
    function finishFeed(host,m,k,p){
        if(!(p.finishHighlights===1&&(p.rgb>0||p.lensCA>0))&&!(m.finish51&&m.finish51.branch))return;
        var c=host.containingComp,fd=c.frameDuration,r=m.running,d=m.stills,seq=m.assets.seq;
        var previous=m.finish51&&m.finish51.branch,raw=previous&&previous.input&&previous.input.raw;
        if(!raw&&r&&r.mode==='captured'){
            if(capturedReady(m,c,true))k.finishPicture={id:r.nativeColor||r.source,start:r.first,gain:r.nativeColor?1:(d.gain||1)};
            return;
        }
        if(!raw&&m.gradientColor&&m.picture==='sequence'){
            var plate=m.gradientColor;
            if(plate.mode==='gradient'&&plate.nativeColor&&typeof checkGradientColor==='function'&&
               nativeColorReady(m,c,plate)){
                checkGradientColor(m,k);
                k.finishPicture={id:plate.nativeColor,start:plate.first,gain:1};
            }
            return;
        }
        if(!raw&&m.adapter&&m.adapter.picture==='sequence'){
            if(!seq||!d||!m.adapter.assets||m.adapter.assets.seq!==seq||d.first>=d.last)return;
            var q=item(seq),dir=stillsDir(m),length=d.last-d.first+1;
            if(q&&q.file&&q.file.exists&&!q.footageMissing&&!q.useProxy&&q.mainSource&&!q.mainSource.isStill&&
               q.file.fsName===new File(CAP.frameFile(dir,d.first)).fsName&&
               Math.round(q.duration/fd)===length&&same(q.frameDuration,fd)){
                k.finishPicture={id:seq,start:d.first*fd,gain:d.gain||1};
            }
            return;
        }
        if(!m.scope||m.scope.mode!=='full'||!m.aId||!m.bId||!m.sources||m.sources.length!==2||
            !m.sources[0]||!m.sources[1]||m.input&&m.input.predecessor)return;
        var a=findLayer(c,m.aId),b=findLayer(c,m.bId),job={mode:'full',replaceId:host.id,cut:m.cut};
        if(!T.snapshotMatches(a,m.sources[0])||!T.snapshotMatches(b,m.sources[1]))return;
        if(raw){
            // An existing private reference keeps the same two trims after
            // paste. No additional artwork is taken from this composition.
            if(!same(a.outPoint,m.cut)||!same(b.inPoint,m.cut)||
               !floatTrim(a,c,m.window[0],m.cut)||!floatTrim(b,c,m.cut,m.window[1]+fd))return;
        }else if(!floatScope(c,job,a,b,m.window[0],m.window[1]+fd))return;
        k.finishParts=[a,b];
    }
    function inner(host, m, p, owned) {
        var c = host.containingComp, k = comps(m), fd = c.frameDuration, i;
        var need = m.directLight ? ['out'] : ['out', 'map', 'band'];
        for (i = 0; i < need.length; i++) if (!k[need[i]]) throw fail('\u8f6c\u573a\u7684\u9884\u5408\u6210\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u5220\u9664\u8fd9\u4e2a\u8f6c\u573a\u540e\u91cd\u65b0\u6dfb\u52a0\u3002', 'BROKEN');
        stillsThere(k, m);
        dataThere(m, k);   // 3.3 S4c
        var W = c.width, H = c.height, w = {t0:m.window[0], t1:m.window[1], cut:m.cut};
        m.params = p; m.engine = 'live'; m.renderer = BR.gpuOff() ? 'cpu' : 'gpu';
        if (!m.directLight) {
            if (p.mapSlices > 0 || p.sliceShift > 0 || m.assets.slices) ensureSlices(m, k);
            writeMap(host, m, k, p);
            writeBand(m, k, p); traceTime('applyMap');
        }
        var out = k.out, ctl = layerNamed(out, CONTROL), win = num(w.t0) + ',b=' + num(w.t1);
        setE(named(ctl, 'P').property(1), progressCode(m, p) + 'P;');
        // Switch the matte and the two images together. Only a verified opaque
        // capture can replace the moving background at every active sample.
        k.windowPair=m.stackWindow===2 && m.stackCoverage===1 && m.sharedAperture===1 &&
            p.reveal===1 && m.rustProgram && g.DoveClock && g.DoveClock.windowPair &&
            named(ctl,'M') && stackEligible(host,m,null) ? g.DoveClock.windowPair(m,fd,num) : null;
        if(m.stackWindow===2)m.stackSingle=k.windowPair?1:0;
        setE(named(ctl, 'E').property(1), T.curveCode(p.curve) + 'var a=' + win + ',u=(time-a)/(b-a),h=' + num(p.winHold / 100) + ';C(Math.max(0,Math.min(1,(u-h)/Math.max(0.0001,1-h))));');
        setE(named(ctl, 'G').property(1), 'var a=' + win + ',g=Math.max(0,Math.min(1,(time-a)/(b-a)/0.12));g*g*(3-2*g);');
        // 3.3 (S3): the intensity writers multiply by M/100 when the control has M (a 2.8.5 transition has none: its
        // expressions stay as they were); a constant M (no envelope: the peak had no room on one side) follows the param
        var mfx = named(ctl, 'M');
        if (mfx && !m.envelope) setV(mfx.property(1), p.master);
        k.mf = mfx ? '*' + MF : '';
        k.singleClock=!!(m.singleClock===1 && k.mf && m.solidPair===1 && m.running &&
            m.running.mode==='inside' && fullPair(host.containingComp,m,host.id,null));
        k.handleWindow=!!(m.handleWindow===1 && m.solidPair===1 && m.running && !m.running.mode &&
            k.mf && p.reveal===1 && fullPair(host.containingComp,m,host.id,null));
        // Reuse the already checked single-picture geometry. Only an
        // inside edit has Run A/B layers and enters writeInside().
        if(k.handleWindow)k.singleClock=true;
        if (m.preset !== 'bright' || p.reveal === 1) p.reflection = 0;
        if (p.reflection === 1 && (m.build !== BUILD || !k.mf || m.directLight))
            throw fail('\u53cd\u5149\u5148\u884c\u9700\u8981\u65b0\u7248\u4eae\u90e8\u5148\u884c\u7684\u4e3b\u5f3a\u5ea6\u3002\u8bf7\u65b0\u5efa\u4e00\u5f20\u5361\uff0c\u539f\u6548\u679c\u4fdd\u6301\u4e0d\u53d8\u3002', 'NEEDS_REFRESH');
        if (!p.reflection) p.keepMotion = 0;
        if (p.keepMotion === 1 && !(m.running && m.running.mode === 'inside'))
            throw fail('\u4e24\u4fa7\u53d8\u901f\u955c\u5934\u4e0d\u518d\u53ef\u7528\u3002\u5df2\u4fdd\u7559\u73b0\u72b6\uff0c\u8bf7\u68c0\u67e5\u5207\u53e3\u548c\u56fe\u5c42\u3002','MOTION_SOURCE');
        k.returnWindow=!!(m.windowCoverage===1 && m.coverageMix===1 && p.reveal===1 && k.mf);
        k.returnCut=m.cut;
        timeLayers(m, k, fd); traceTime('applyTime');
        var routed=g.DoveFinish51 ? g.DoveFinish51.route(p) : p;
        if (!m.directLight) {
            writeTextures(m, k, routed, W, H); traceTime('applyTextures');
            writeMatch(m, k, p, W, H);
            writeWindow(m, k, p, W, H);
            writeMirrors(m, k, p, W, H); traceTime('applyMirrors');
        }
        splitPair(m,k,p,fd);
        syncCoverage(host,m,k);
        writeLight(k, p, W, H, m);
        writePost(m, k, routed, w, W, H);
        if (g.DoveFinish51) {finishFeed(host,m,k,p);k.finishMade=owned||null;}
        if (g.DoveFinish51) g.DoveFinish51.write(m,k,p,layerNamed(k.out,'Dove · 后期'),P,MF);
        traceTime('applyPost');
        // (outer: the transition shows from the frame after the window's first to the one before its last; those two stay
        // the composition's own picture, exactly)
    }
    // each side's layers live on its side of the cut; the rest over the whole window
    function timeLayers(m, k, fd) {
        var out = k.out, t0 = m.window[0], t1 = m.window[1] + fd, cut = m.cut, before = ['B \u00b7 \u5b9a\u683c', 'B \u00b7 \u526a\u5f71', 'B \u00b7 \u5f00\u7a97', 'Dove \u00b7 \u7a97\u53e3', 'Dove \u00b7 \u8854\u63a5\u906e\u7f69 B', 'Dove \u00b7 \u8854\u63a5\u906e\u7f69 \u526a\u5f71'], after = ['A \u00b7 \u5b9a\u683c', 'Dove \u00b7 \u7a97\u53e3 A', 'B \u00b7 \u5b9e\u65f6\u526a\u5f71'];
        var whole = ['Dove \u00b7 \u5b9e\u65f6', 'Dove \u00b7 \u7a97\u53e3\u5149\u5708', 'Dove \u00b7 \u53d1\u5149', 'Dove \u00b7 \u95ea\u767d', 'Dove \u00b7 \u6f0f\u5149', 'Dove \u00b7 \u540e\u671f'], i, l;
        for (i = 0; i < before.length; i++) { l = layerNamed(out, before[i]); if (l) span(l, t0, (m.coverageMix===1 && i===4) || (k.returnWindow && (i===2 || i===3)) ? t1 : cut); }
        for (i = 0; i < after.length; i++) { l = layerNamed(out, after[i]); if (l) span(l, cut, t1); }
        for (i = 0; i < whole.length; i++) { l = layerNamed(out, whole[i]); if (l) span(l, t0, t1); }
        if (m.running && m.running.mode === 'inside') writeInside(m,k,fd);
        if (m.running && m.running.mode === 'captured') writeCaptured(m,k,fd);
    }
    function writeInside(m,k,fd) {
        var t0 = m.window[0], t1 = m.window[1], cut = m.cut, endA = cut - fd;
        if (endA-t0 < 1.9*fd || t1-cut < 1.9*fd) throw fail('\u4e24\u4fa7\u5404\u9700\u81f3\u5c11 3 \u5e27\u53ef\u7528\u753b\u9762\u3002\u8bf7\u52a0\u957f\u6548\u679c\u3002', 'INSIDE_RANGE');
        var out = k.out, baseA = layerNamed(out,'Dove Run A'), baseB = layerNamed(out,'Dove Run B');
        if (!baseA || !baseB) throw fail('镜内变速的画面层已删除，请刷新。', 'NEEDS_REFRESH');
        span(baseA,t0,cut); span(baseB,cut,t1+fd);
        var mix = 'Math.max(0,Math.min(100,100' + k.mf + '));';
        // The original scene plays below a collapsed composition. Blending a
        // retimed copy at partial opacity creates two roofs and two wheels.
        if (k.singleClock) mix=M+'>0?100:0;';
        // The original edit keeps moving below this collapsed precomp.
        // Suppress the retimed bases only. The incoming and outgoing light
        // sources still progress within their own trims. Never move the cut.
        if (m.params.keepMotion === 1 && m.params.reflection === 1) mix = '0;';
        // A light cue should not move the underlying action out of sync.
        if (m.movingSides===1 && (m.preset==='flash' || m.preset==='leak')) mix='0;';
        setE(opacity(baseA),mix); setE(opacity(baseB),mix);
        // valueAtTime on this very property reads the copy's original keyframes.
        // The two sides use the same clock before and after the cut. The outgoing
        // side decelerates and the incoming side accelerates inside its own trim.
        var program=m.rustProgram && g.DoveClock ? g.DoveClock.bind(m,fd,!!(k.singleClock&&mix!=='0;'&&m.fineClock===1),num) : null;
        var a,b;
        if(program){a=program.a;b=program.b;}
        else {
            var h = 'var u=Math.max(0,Math.min(1,(time-' + num(t0) + ')/' + num(t1-t0) + '));';
            a = h + 'var t=' + num(t0) + '+' + num(endA-t0) + '*u*(2-u);';
            b = h + 'var t=' + num(cut) + '+' + num(t1-cut) + '*u*u;';
            if (k.singleClock && mix!=='0;') {
                // Blend times within each trim, then sample its original curve.
                var weight='var g=Math.max(0,Math.min(1,'+MF+'));var q=Math.max(';
                var wrap=';t=q+(t-q)*g;';
                if (m.fineClock===1) {
                    // At the head of a reversed clip a tiny edit can already cross
                    // several source frames. Ease the displacement with the peak
                    // gain while keeping the full-strength envelope unchanged.
                    var gain=windowStrength(m);
                    wrap=';var r='+gain+';t=q+(t-q)*g*r;';
                }
                a+=weight+num(t0)+',Math.min('+num(endA)+',time))'+wrap;
                b+=weight+num(cut)+',Math.min('+num(t1)+',time))'+wrap;
            }
        }
        var list = [baseA,layerNamed(out,'A \u00b7 \u5b9a\u683c'),baseB,layerNamed(out,'B \u00b7 \u5b9a\u683c'),
            layerNamed(out,'B \u00b7 \u526a\u5f71'),layerNamed(out,'B \u00b7 \u5f00\u7a97')], i, p, last, sides=[];
        for (i=0;i<list.length;i++) {
            if (!list[i] || !list[i].timeRemapEnabled) throw fail('请刷新以恢复镜头的变速关键帧。','NEEDS_REFRESH');
            p=list[i].property('ADBE Time Remapping');
            last=Math.max(0,list[i].source.duration-list[i].source.frameDuration);
            var code=(i<2 ? a : b)+(program ? g.DoveClock.end(last,num) : 'Math.max(0,Math.min('+num(last)+',thisProperty.valueAtTime(t)));');
            if (m.motionV!==1) setE(p,code);
            else {
                if (i!==0 && i!==2 && sides[i<2?0:1]!==code) throw fail('镜头副本的源时长不一致，原效果已保留。','NEEDS_REFRESH');
                sides[i<2?0:1]=code;
            }
        }
        if (m.motionV===1) applySideClocks(m,list,2,sides[0],sides[1]);
    }
    // The source project holds the only exact levels sampled when an older
    // card was built. Re-sampling can return [0,100] for narrow ranges. Keep
    // one small reference for the original inputs, never a rendered frame.
    function importGuide(m, p) {
        return [m.preset, m.window, m.cut, m.stills ? m.stills.dir : null, m.assets.depth || null,
            p.mapSimilar, p.mapLuma, p.lumaBright, p.mapColor, p.colorRange, p.mapEdges, p.mapSlices,
            p.sliceCount, p.mapDepth, p.depthNear, p.smooth, p.organic, p.bridgeColor,
            p.mapSubject, p.subjectFirst, p.protectSubject, p.useMotion, p.reveal];
    }
    function originalRange(m, p) {
        var anchor = m.importedRange;
        if (m.build !== 'com.local.dove/2.8.5' || !anchor || typeof anchor.low !== 'number' ||
                typeof anchor.high !== 'number' || !(anchor.low >= 0 && anchor.high <= 100 && anchor.high > anchor.low)) return false;
        if (JSONX.stringify(anchor.guide) !== JSONX.stringify(importGuide(m, p))) return false;
        p.levelsLow = anchor.low; p.levelsHigh = anchor.high;
        return true;
    }
    // Relative mixing in 2.8.5 has no amplitude when this is the only guide.
    // Expose an explicit, reversible choice. A read never modifies the layer.
    function similarityMode(m) {
        if (!m || m.preset !== 'similar' || !m.params || m.params.reveal === 1 || m.adapter || m.directLight) return '';
        var w = weights(m.params, m);
        if (w.similar !== 100) return '';
        if (m.similarityControl !== 1 && m.params.mapSimilar > 0) return 'relative';
        return typeof m.priorSimilarityWeight === 'number' && m.similarityControl === 1 ? 'direct' : '';
    }
    function setSimilarityMode(m, p, mode) {
        var old = similarityMode(m), k = comps(m), lv, low, high, v;
        if (!((old === 'relative' && mode === 'direct') || (old === 'direct' && mode === 'relative')))
            throw fail('\u8bf7\u5148\u9009\u4e2d\u4e00\u5f20\u53ea\u4f7f\u7528\u76f8\u4f3c\u56fe\u7684\u65e7\u7248\u76f8\u4f3c\u5148\u878d\u3002', 'BAD_REQUEST');
        lv = named(layerNamed(k.map, 'Dove \u00b7 \u5851\u5f62'), 'Dove \u62c9\u4f38');
        low = lv.property('ADBE Easy Levels2-0006'); high = lv.property('ADBE Easy Levels2-0007');
        v = old === 'direct' ? (1 - m.params.mapSimilar / 100) * 0.5 : 0;
        if (!low || !high || low.numKeys || high.numKeys || low.expression || high.expression ||
                !same(low.value,v) || !same(high.value,1-v))
            throw fail('\u5df2\u624b\u8c03\u5f15\u5bfc\u56fe\u7684\u8f93\u51fa\u8272\u9636\uff0c\u4fdd\u7559\u539f\u8bbe\u7f6e\u3002\u8bf7\u5148\u6062\u590d\u8fd9\u4e24\u4e2a\u8272\u9636\u3002', 'CUSTOM_LEVELS');
        if (mode === 'direct') {
            m.priorSimilarityWeight = m.params.mapSimilar;
            p.mapSimilar = 100; m.similarityControl = 1;
        } else {
            p.mapSimilar = m.priorSimilarityWeight;
            // writeMap will clear the direct control after setting both
            // endpoints back in the transaction that writes this same map.
            delete m.priorSimilarityWeight;
            m.restoreRelative = 1;
        }
    }
    function mapContrast(lv, amount) {
        var floor = (1 - clamp(amount, 0, 100) / 100) * 0.5;
        setV(lv.property('ADBE Easy Levels2-0006'), floor);
        setV(lv.property('ADBE Easy Levels2-0007'), 1 - floor);
    }
    function writeMap(host, m, k, p) {
        var map = k.map, MW = map.width, i, key, layer, ws, black = layerNamed(map, 'Dove \u00b7 \u9ed1\u5e95');
        if (m.assets.depth && !item(m.assets.depth)) m.assets.depth = null;
        if (p.mapDepth > 0 && !m.assets.depth) addDepth(host, m);
        k.depth = m.assets.depth ? item(m.assets.depth) : null;
        ws = weights(p, m);
        for (i = 0; i < PARTS.length; i++) {
            key = PARTS[i].key; layer = layerNamed(map, 'Dove \u00b7 ' + key);
            if (!layer && ws[key] > 0) { layer = buildPart(key, m, k); layer.moveBefore(black); }
            if (!layer) continue;
            on(layer, ws[key] > 0);
            setV(opacity(layer), ws[key]);
            if (key === 'luma') on(named(layer, 'Dove \u4eae\u90e8\u5148\u884c'), p.lumaBright === 1);
            if (key === 'depth') on(named(layer, 'Dove \u8fd1\u5904\u5148\u884c'), p.depthNear === 1);
            if (key === 'subject') on(named(layer, 'Dove \u4e3b\u4f53\u5148\u884c'), p.subjectFirst === 1);   // 3.3 S4c: inverted, the subject crosses first
            if (key === 'dist') on(named(layer, 'Dove \u4e3b\u4f53\u5148\u884c'), p.subjectFirst !== 1);   // (inverted, the front closes in on it)
            if (key === 'color') {
                var ck = named(layer, 'Dove \u5148\u884c\u989c\u8272');
                // Key Colors makes the chosen hue black in matte view. Keep
                // Colors restores an earlier key, so it cannot start this matte.
                if (m.keyColorVersion === 1) {
                    setV(ck.property('ADBE Linear Color Key2-0007'), 1);
                    on(named(layer, 'Dove \u53cd\u76f8'), false);
                }
                setV(ck.property('ADBE Linear Color Key2-0003'), p.bridgeColor);
                setV(ck.property('ADBE Linear Color Key2-0005'), p.colorRange * 0.6);
                setV(ck.property('ADBE Linear Color Key2-0006'), 10 + p.colorRange * 0.4);
            }
        }
        // 2.8.5 (F11): what the panel shows beside \u6df1\u5ea6\u56fe\u5f15\u5bfc (a failure stays until a retry brings the picture)
        if (p.mapDepth > 0) { if (m.assets.depth) m.depth = {state:'ready'}; else if (!(m.depth && m.depth.state === 'failed')) m.depth = {state:'pending'}; }
        else if (m.assets.depth) m.depth = {state:'ready'};
        if (dataId(m, 'depth')) m.depth = {state:'ready'};   // 3.3 S4c: the depth sequence is the picture
        var shape = layerNamed(map, 'Dove \u00b7 \u5851\u5f62');
        setV(named(shape, 'Dove \u5e73\u6ed1').property('ADBE Gaussian Blur 2-0001'), MW * 0.07 * p.smooth / 100 + 1);
        var lv = named(shape, 'Dove \u62c9\u4f38');
        setV(lv.property('ADBE Easy Levels2-0003'), p.levelsLow / 100); setV(lv.property('ADBE Easy Levels2-0004'), p.levelsHigh / 100);
        if (m.similarityControl === 1) {
            m.soloSimilarity = m.preset === 'similar' && ws.similar === 100 && m.restoreRelative !== 1;
            mapContrast(lv, m.soloSimilarity ? p.mapSimilar : 100);
            if (m.preset !== 'similar' || m.restoreRelative === 1) { delete m.similarityControl; delete m.soloSimilarity; delete m.priorSimilarityWeight; delete m.restoreRelative; }
        }
        var org = named(shape, 'Dove \u8815\u52a8');
        setE(org.property('ADBE Turbulent Displace-0002'), num(MW * 0.035 * p.organic / 100) + ';');
        setV(org.property('ADBE Turbulent Displace-0003'), MW * 0.22);
        setE(org.property('ADBE Turbulent Displace-0006'), '(time-' + num(m.window[0]) + ')*70;');
    }
    function writeBand(m, k, p) {
        var band = k.band, mapL = layerNamed(band, 'Dove \u00b7 \u8854\u63a5\u56fe'), idx = indexOf(band, mapL), soft = clamp(p.softness / 100, 0, 1);
        var width = num(0.02 + 0.006 * p.edgeWidth), names = [['Dove \u00b7 \u524d\u6cbf', 'Math.max(0,Math.min(1,P-' + width + '))*100;'], ['Dove \u00b7 \u524d\u6cbf\u906e\u7f69', 'Math.max(0,Math.min(1,P))*100;']], i;
        var tp = progressCode(m, p);
        for (i = 0; i < names.length; i++) {
            var gw = named(layerNamed(band, names[i][0]), 'Dove \u524d\u6cbf');
            setV(gw.property('ADBE Gradient Wipe-0003'), idx);
            setV(gw.property('ADBE Gradient Wipe-0002'), soft);
            setE(gw.property('ADBE Gradient Wipe-0001'), tp + names[i][1]);
        }
    }
    // Textures move one way: A moves on (0 \u2192 full), B arrives from behind (\u2212full \u2192 0). The live layer is A's side before
    // the cut and B's after it.
    // A single moving shot has no opposite shot to composite. Use its current pixels
    // throughout. Window/match/subject effects and true A-B cuts retain both inputs.
    function currentPicture(m, p) {
        if(m.build===BUILD && g.DoveHeritage && Object.prototype.hasOwnProperty.call(g.DoveHeritage.data.transitions,m.preset))return true;
        if (m.build !== BUILD || (m.aId && m.currentLight!==1) || p.reveal === 1 || p.match > 0 || p.silhouette > 0) return false;
        return /^(flash|leak|rgb|slices|liquid|wriggle|lens|supercar|burn|glow|mist|ink)$/.test(m.preset);
    }
    function mixSide(l, screen, mix, amount, wasScreen, split) {
        var mode, previous = l.blendingMode;
        if (screen || wasScreen) {
            mode = screen ? BlendingMode.SCREEN : BlendingMode.NORMAL;
            if (previous !== BlendingMode.NORMAL && previous !== BlendingMode.SCREEN && !(split && previous === BlendingMode.ALPHA_ADD))
                throw fail('\u8fd9\u6bb5\u53cd\u5149\u5df2\u624b\u8c03\u6df7\u5408\u6a21\u5f0f\uff0c\u4fdd\u7559\u73b0\u72b6\u3002\u8bf7\u5148\u6062\u590d\u6b63\u5e38\u6216\u6ee4\u8272\u3002', 'CUSTOM_BLEND');
            if (previous !== mode) {
                l.blendingMode = mode;
                T.journal.note(function () { l.blendingMode = previous; });
            }
        }
        setE(opacity(l), screen ? '(' + mix.slice(0, -1) + ')*' + num(amount / 100) + ';' : mix);
    }
    function writeTextures(m, k, p, W, H) {
        var out = k.out, rad = p.flowAngle * Math.PI / 180, dir = [Math.cos(rad), Math.sin(rad)], travel = W * 0.18 * (p.flowSize / 100 + 0.3);
        var flowAmt = W * 0.03 * p.flow / 100, wig = W * 0.012 * p.wriggle / 100, blurAmt = W * 0.012 * p.blur / 100, ca = 22 * p.rgb / 100, vr = !BR.gpuOff();
        var shift = W * 0.35 * p.sliceShift / 100 * (dir[0] < -0.2 ? -1 : 1), mapIdx = indexOf(out, layerNamed(out, 'Dove \u00b7 \u8f6c\u573a\u56fe'));
        var sliceLayer = layerNamed(out, 'Dove \u00b7 \u5207\u7247'), sliceIdx = sliceLayer ? indexOf(out, sliceLayer) : 0, CUT = cutTime(m, k);
        var motionL = layerNamed(out, 'Dove \u00b7 \u8fd0\u52a8\u573a'), motionIdx = motionL ? indexOf(out, motionL) : 0;   // 3.3 S4c
        var before = '(time<' + CUT + ')', win = p.reveal === 1;
        // \u5f00\u7a97: after the cut the live layer is B in the window, which B\u00b7\u5f00\u7a97 showed plain just before: no textures there
        var sides = [
            ['Dove \u00b7 \u5b9e\u65f6', '(' + before + '?(' + P + '):' + (win ? '0' : '(1-' + P + ')') + ')', '(' + before + '?(' + P + '):' + (win ? '0' : '(' + P + '-1)') + ')'],
            ['A \u00b7 \u5b9a\u683c', '(' + P + ')', '(' + P + ')'],
            ['B \u00b7 \u5b9a\u683c', '(1-' + P + ')', '(' + P + '-1)'],
            // B's silhouette moves with B (after the cut it is taken from the textured live B)
            ['B \u00b7 \u526a\u5f71', '(1-' + P + ')', '(' + P + '-1)']
        ], i;
        var moving = currentPicture(m, p);
        if (moving) {
            // A continuous bell replaces the signed +P to P-1 step at the cut.
            var pulse = 'Math.pow(Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + '))),2)';
            sides[0][1] = pulse;
            sides[0][2] = '(' + pulse + '*0.5)';
        } else if (m.running && !win && !p.match) {
            // Normalize isotropic turbulence to the shorter frame dimension.
            // The same amount should travel as far on a landscape or portrait cut.
            flowAmt = Math.min(W, H) * 0.03 * p.flow / 100;
            // Real handles keep both sources moving. Use one continuous
            // displacement phase for both pictures at the cut. The map still
            // controls the wipe, and the card's intensity remains editable.
            var uLive = 'Math.max(0,Math.min(1,' + P + '))';
            var body = '(4*' + uLive + '*(1-' + uLive + '))';
            for (i = 0; i < sides.length; i++) {
                sides[i][1] = '(' + body + '*0.5)';
                sides[i][2] = '(' + body + '*(2*' + uLive + '-1))';
            }
        }
        for (i = 0; i < sides.length && !dormant(m, 1); i++) {
            var L = layerNamed(out, sides[i][0]), grow = sides[i][1], phase = sides[i][2];
            var f1 = named(L, 'Dove \u6d41\u52a8');
            on(f1, p.flow > 0);
            setE(f1.property('ADBE Turbulent Displace-0002'), num(flowAmt) + k.mf + '*Math.sin(Math.PI*Math.min(1,Math.max(0,' + grow + '))/2);');
            setV(f1.property('ADBE Turbulent Displace-0003'), W * (0.12 + 0.5 * p.flowSize / 100));
            setE(f1.property('ADBE Turbulent Displace-0004'), '[' + num(W / 2) + '+' + num(dir[0] * travel) + '*' + phase + ',' + num(H / 2) + '+' + num(dir[1] * travel) + '*' + phase + '];');
            setE(f1.property('ADBE Turbulent Displace-0006'), '(time-' + num(m.window[0]) + ')*40;');
            var f2 = named(L, 'Dove \u626d\u52a8');
            on(f2, p.wriggle > 0);
            setV(f2.property('ADBE Displacement Map-0001'), mapIdx);
            setE(f2.property('ADBE Displacement Map-0003'), num(wig * dir[0] * 2) + k.mf + '*' + phase + ';');
            setE(f2.property('ADBE Displacement Map-0005'), num(wig * dir[1] * 2 + wig * 0.6) + k.mf + '*' + phase + ';');
            var f3 = named(L, 'Dove \u5207\u7247\u9519\u4f4d');
            on(f3, p.sliceShift > 0 && sliceIdx > 0);
            if (sliceIdx > 0) setV(f3.property('ADBE Displacement Map-0001'), sliceIdx);
            setE(f3.property('ADBE Displacement Map-0003'), num(shift) + k.mf + '*' + phase + ';');
            var f4 = named(L, 'Dove \u67d4\u7126');
            on(f4, p.blur > 0);
            setE(f4.property('ADBE Gaussian Blur 2-0001'), num(blurAmt) + k.mf + '*Math.pow(Math.min(1,Math.max(0,' + grow + ')),1.5);');
            var f5 = named(L, 'Dove \u8272\u5f69\u5206\u79bb');
            if (f5) {
                on(f5, vr && p.rgb > 0);
                if (vr && p.rgb > 0) {
                    setV(f5.property('Mettle SkyBox Chromatic Aberrat-0003'), [W / 2, H / 2]);
                    setE(f5.property('Mettle SkyBox Chromatic Aberrat-0004'), num(-ca) + k.mf + '*' + phase + ';');
                    setE(f5.property('Mettle SkyBox Chromatic Aberrat-0006'), num(ca) + k.mf + '*' + phase + ';');
                    setV(f5.property('Mettle SkyBox Chromatic Aberrat-0007'), 60);
                }
            }
            // 3.3 S4c: the motion field (\u8fd0\u52a8\u573a) displaces the side by the flow's own amplitude (S3: times M), red for x and green
            // for y: the picture's own motion steers the texture; off without flow or without the field, or with \u8fd0\u52a8\u5f15\u5bfc off
            // (R2b, S4c review 2.5: the same flow with and without the field, the ablation)
            var f6 = named(L, 'Dove \u8fd0\u52a8\u7f6e\u6362');
            if (f6) {
                on(f6, (p.flow > 0 || p.silkStrength > 0) && motionIdx > 0 && p.useMotion === 1);
                if (motionIdx > 0) setV(f6.property('ADBE Displacement Map-0001'), motionIdx);
                var driven = num(flowAmt) + k.mf + '*Math.sin(Math.PI*Math.min(1,Math.max(0,' + grow + '))/2)';
                if (p._silkStrength) driven+='+'+num(p._silkStrength[2])+k.mf+'*Math.pow(Math.sin(Math.PI*Math.max(0,Math.min(1,'+P+'))),2)';
                setE(f6.property('ADBE Displacement Map-0003'), driven+';');
                setE(f6.property('ADBE Displacement Map-0005'), driven+';');
            }
        }
        // the stills' wipes: complementary through the map. In window mode the map reveals nothing: B shows only in the window.
        var soft = clamp(p.softness / 100, 0, 1), done = p.reveal === 1;
        var aw = named(layerNamed(out, 'A \u00b7 \u5b9a\u683c'), 'Dove \u8854\u63a5');
        // Gradient Wipe clamps signed colour on this AE build. In a new
        // float pair only its opaque matte copy supplies the coverage.
        if(m.floatMatte===1)on(aw,false);
        setV(aw.property('ADBE Gradient Wipe-0003'), mapIdx); setV(aw.property('ADBE Gradient Wipe-0002'), soft);
        setE(aw.property('ADBE Gradient Wipe-0001'), done ? '0;' : 'Math.max(0,Math.min(1,' + P + '))*100;');
        // B's stills show outside A's region: their mattes carry A's wipe (in A's space, see build)
        var bl = ['Dove \u00b7 \u8854\u63a5\u906e\u7f69 B', 'Dove \u00b7 \u8854\u63a5\u906e\u7f69 \u526a\u5f71'], ml2;
        for (i = 0; i < bl.length; i++) {
            ml2 = layerNamed(out, bl[i]); if (!ml2) continue;
            var bw = named(ml2, 'Dove \u8854\u63a5');
            setV(bw.property('ADBE Gradient Wipe-0003'), mapIdx); setV(bw.property('ADBE Gradient Wipe-0002'), soft);
            setE(bw.property('ADBE Gradient Wipe-0001'), done ? '0;' : 'Math.max(0,Math.min(1,' + P + '))*100;');
        }
        on(layerNamed(out, 'A \u00b7 \u5b9a\u683c'), !moving);
        on(layerNamed(out, 'B \u00b7 \u5b9a\u683c'), !done && !moving);
        // M=0 must also remove the opposite shot. Leave wipe progress, timing and source keys alone.
        if (m.build === BUILD && k.mf) {
            var mix = 'Math.max(0,Math.min(100,100' + k.mf + '));';
            // Before the edit B lights the moving A. After it, A may leave a trace on B.
            var reflected = p.reflection === 1;
            var outside=done && k.singleClock ? M+'>0?100*'+windowStrength(m)+':0;' : mix;
            if(k.windowPair)outside=k.windowPair.outside;
            mixSide(layerNamed(out, 'A \u00b7 \u5b9a\u683c'), reflected, outside, p.outLight, m.screenSides === 1, m.coverageMix===1);
            mixSide(layerNamed(out, 'B \u00b7 \u5b9a\u683c'), reflected, mix, p.inLight, m.screenSides === 1, m.coverageMix===1);
            if (reflected) m.screenSides = 1;
            else delete m.screenSides;
            setE(opacity(layerNamed(out, 'B \u00b7 \u5f00\u7a97')), k.windowPair?k.windowPair.inside:mix);
            var liveMix = opacity(layerNamed(out, 'Dove \u00b7 \u5b9e\u65f6'));
            // Even a nominally zero AE adjustment can resample the image.
            // Avoid its contribution at M=0, without modifying the editor's host switches.
            var bypass = '100' + k.mf + '>0?100:0;';
            // Vary the geometry of one live image instead of superimposing two.
            // The captured aperture already supplies B after the cut. A
            // second scaled live B would compound opacity outside the matte.
            // ExtendScript groups unparenthesized nested conditionals from the
            // left. Select the expression before assigning the AE property.
            var fillLive=(p.match > 0 || done) && !(done && k.singleClock) ? mix : bypass;
            if(k.windowPair)fillLive=k.windowPair.live;
            else if(k.returnWindow)fillLive='(time<'+CUT+')?('+mix.slice(0,-1)+'):0;';
            setE(liveMix, fillLive);
            setE(opacity(layerNamed(out, 'Dove \u00b7 \u540e\u671f')), bypass);
        }
        // silhouette: B's bright parts appear first as glowing shapes, then fade into B (a still copy before the cut, the
        // live picture after it)
        var sil = p.reveal === 0 && p.silhouette > 0, fade = 'var x=Math.max(0,Math.min(1,(' + P + '-0.06)/0.64));x=x*x*(3-2*x);' + num(p.silhouette) + '*(1-x);';
        var silNames = ['B \u00b7 \u526a\u5f71', 'B \u00b7 \u5b9e\u65f6\u526a\u5f71'];
        for (i = 0; i < silNames.length; i++) {
            var S = layerNamed(out, silNames[i]);
            on(S, sil);
            if (dormant(m, 4)) continue;
            var lv = named(S, 'Dove \u526a\u5f71');
            setV(lv.property('ADBE Easy Levels2-0003'), 0.42); setV(lv.property('ADBE Easy Levels2-0004'), 0.64);
            setV(named(S, 'Dove \u7740\u8272').property('ADBE Tint-0002'), p.lightColor);
            setE(opacity(S), m.build === BUILD && k.mf ? fade.slice(0, -1) + k.mf + ';' : fade);
        }
    }
    // How far \u7269\u4f53\u5339\u914d moves and shrinks the picture (a fraction of the frame), so the live side gets just the mirrored
    // margin it needs: 2.8.2's fixed 300 % at 4K and 32 bpc was 1.2 GB a buffer on four layers. The stills need none (the
    // live picture lies under them). At most 200 %: a match beyond that shows its edge.
    // The mirrored margin (a fraction of the frame, each side) a layer moved by \u7269\u4f53\u5339\u914d needs. The Transform anchors at the
    // subject a, puts it at p = a + (b - a) t and scales by sc = 1 + (S - 1) t, so the frame [0, 1] shows the source
    // [a - p/sc, a + (1 - p)/sc]; t runs over [lo, hi], the share of the match the layer reaches (travel()).
    function matchNeed(ax, ay, bx, by, S, lo, hi, angle, wh, strength) {
        var worst = 0, i, t, sc, px, py, need;
        for (i = 0; i <= 8; i++) {
            t = lo + (hi - lo) * i / 8; sc = Math.max(0.05, 1 + (S - 1) * t);
            px = ax + (bx - ax) * t; py = ay + (by - ay) * t;
            need = Math.max(Math.max(px / sc - ax, ax + (1 - px) / sc - 1), Math.max(py / sc - ay, ay + (1 - py) / sc - 1));
            if(angle && wh>0) {
                // Inverse rotate the four output corners about the moving anchor.
                // The progress range may include negative/overshooting handles.
                // Angle is coupled to the independently bounded M envelope.
                var j,z,x,y,u,v,theta,co,si;
                for(z=1;z<=2;z++){
                    theta=angle*Math.PI/180*Math.min(1,Math.max(0,2*t/Math.max(0.0000001,strength)))*strength*z*0.5;
                    co=Math.cos(theta);si=Math.sin(theta);
                    for(j=0;j<4;j++){
                        x=(j%2)-px;y=(j<2?0:1)-py;
                        u=ax+(co*x+si*y/wh)/sc;v=ay+(-si*x*wh+co*y)/sc;
                        need=Math.max(need,-u,u-1,-v,v-1);
                    }
                }
            }
            if (need > worst) worst = need;
        }
        return worst > 0 ? worst + 0.02 : 0;
    }
    function marginSize(need, cap) { return Math.min(cap, Math.round(100 + 200 * need)); }
    // A's move (a -> b, scale r) over a range of P, and B's (b -> a, scale 1/r) over a range of 1 - P
    function needA(p, range, wh) { var kk = p.match / 100; return matchNeed(p.matchAX / 100, p.matchAY / 100, p.matchBX / 100, p.matchBY / 100, p.matchScale / 100, kk * range[0], kk * range[1],p._matchRot?p._matchRot[2]:0,wh,kk); }
    function needB(p, range, wh) { var kk = p.match / 100; return matchNeed(p.matchBX / 100, p.matchBY / 100, p.matchAX / 100, p.matchAY / 100, 100 / p.matchScale, kk * (1 - range[1]), kk * (1 - range[0]),p._matchRot?p._matchRot[3]:0,wh,kk); }
    // the whole move (for the panel and the tests): A's still over the full progress
    function matchMargin(p) { return p.match > 0 ? needA(p, [0, 1]) : 0; }
    // P as AE computes it over the window: the card's curve, warped onto the beat when the transition has one
    function progressAt(m, p, u) {
        var w0 = m.window[0], w1 = m.window[1], hit = visualPeak(m);
        if (typeof hit === 'number' && g.DovePeakTime && hit > w0 && hit < w1) { try { return g.DovePeakTime.progress(p.curve, u, (hit - w0) / (w1 - w0)); } catch (eWarp) {} }
        return BR.curve.evaluate(p.curve, u);
    }
    // the range of P on each side of the cut (signed curves overshoot)
    function travel(m, p) {
        var w0 = m.window[0], w1 = m.window[1], uc = Math.max(0, Math.min(1, (m.cut - w0) / Math.max(0.000001, w1 - w0))), i, u, v, side;
        var r = {before:[1, 0], after:[1, 0]};
        function add(s, x) { x = Math.max(-1.5, Math.min(2.5, x)); if (x < s[0]) s[0] = x; if (x > s[1]) s[1] = x; }
        for (i = 0; i <= 64; i++) { u = i / 64; v = progressAt(m, p, u); add(u < uc ? r.before : r.after, v); }
        v = progressAt(m, p, uc); add(r.before, v); add(r.after, v);
        add(r.before, 0); add(r.after, 1);
        return r;
    }
    // \u5f00\u7a97: the window grows faster than B shrinks into it, so B (the still before the cut, the live picture after it) needs
    // a mirrored margin; a very wide window (\u6a2a\u7f1d) also needs B to start larger, so that WIN_TILE always covers the window.
    // Only the part of the window inside the frame counts (B shows only through the frame-sized matte).
    var WIN_TILE = 160;
    function windowCover(p, W, H, hub) {
        var geo = windowGeometry(p, W, H), pad = W * (0.05 * p.organic / 100 + 0.008 + 0.06 * p.softness / 100), s0 = geo.s0, need;
        function needFor(s) {
            var worst = 1, i, e, e1, sc, ww, wh, cxw, cyw, bx, by, x0, x1, y0, y1, kx;
            for (i = 0; i <= 40; i++) {
                e = i / 40; e1 = Math.min(1, e * 1.12); sc = s + (1 - s) * e1;
                ww = geo.w0 + (geo.wF - geo.w0) * e + pad; wh = geo.h0 + (geo.hF - geo.h0) * Math.pow(e, 1.1) + pad;
                if (hub) wh=ww;
                cxw = geo.cx + (W / 2 - geo.cx) * e; cyw = geo.cy + (H / 2 - geo.cy) * e;
                bx = geo.cx + (W / 2 - geo.cx) * e1; by = geo.cy + (H / 2 - geo.cy) * e1;
                x0 = Math.max(0, cxw - ww / 2); x1 = Math.min(W, cxw + ww / 2); y0 = Math.max(0, cyw - wh / 2); y1 = Math.min(H, cyw + wh / 2);
                if (x1 <= x0 || y1 <= y0) continue;
                kx = Math.max(Math.max(bx - x0, x1 - bx) / (sc * W / 2), Math.max(by - y0, y1 - by) / (sc * H / 2));
                if(hub) {
                    // At any time the insert and rim share one centre.
                    // Bound the visible radius over the whole centre path.
                    kx=Math.max(Math.min(ww,W+2*Math.abs(geo.cx-W/2))/(sc*W),
                                Math.min(wh,H+2*Math.abs(geo.cy-H/2))/(sc*H));
                }
                if (kx > worst) worst = kx;
            }
            return worst;
        }
        need = needFor(s0);
        while (need * 100 > WIN_TILE && s0 < 1) { s0 = Math.min(1, s0 + 0.02); need = needFor(s0); }
        return {s0:s0, tile:Math.max(100, Math.min(WIN_TILE, Math.ceil(need * 100 + 2)))};
    }
    function cutTime(m, k) { return num(m.cut - k.out.frameDuration * ((k.windowPair || k.handleWindow) ? 0.00001 : 0.5)); }
    function setTile(t, size) { on(t, size > 100); if (size > 100) { setV(t.property('ADBE Tile-0004'), size); setV(t.property('ADBE Tile-0005'), size); } }
    // The mirrored margins, just as large as each move needs (at 4K and 32 bpc a 200 % margin is about 530 MB a buffer).
    // The live layer is A before the cut and B after it, so its margin follows the side: \u7269\u4f53\u5339\u914d before, and after the cut
    // the larger of \u7269\u4f53\u5339\u914d and \u5f00\u7a97. Only one side's stills show on any frame.
    // Only the motion tiles of the managed match and window can be changed.
    // A hand-edited mirror switch in any layer blocks the entire operation.
    function edgeMode(m,k,p) {
        var mode=p.edgeMode||0,prior=m.edgeChoice||0;
        if(mode===prior)return;
        var targets=['Dove \u00b7 \u5b9e\u65f6','A \u00b7 \u5b9a\u683c','B \u00b7 \u5b9a\u683c','B \u00b7 \u526a\u5f71','Dove \u00b7 \u8854\u63a5\u906e\u7f69 B','Dove \u00b7 \u8854\u63a5\u906e\u7f69 \u526a\u5f71','Dove \u00b7 \u53d1\u5149','B \u00b7 \u5f00\u7a97'];
        var i,L,t,v;
        for (i=0;i<targets.length;i++) {
            L=layerNamed(k.out,targets[i]);
            if(!L&&i===5)continue;
            t=L&&named(L,'Dove \u955c\u50cf');v=t&&t.property('ADBE Tile-0006');
            if(!v||v.numKeys||v.expression||Number(v.value)!==(prior?0:1))
                throw fail('镜像开关已在 AE 里改动。请保留此层或新建效果。','OWNERSHIP_CONFLICT');
            setV(v,p._edgeMode?p._edgeMode[3]:1);
        }
        m.edgeChoice=mode;
    }
    function writeMirrors(m, k, p, W, H) {
        edgeMode(m,k,p);
        var out = k.out, r = travel(m, p), fill=!p._edgeMode || p._edgeMode[2]===1,
            match = fill && p.match > 0, win = fill && p.reveal === 1, wc = win ? windowCover(p, W, H, m.hubV===1 && p.winShape===0) : null;
        var before = match ? marginSize(needA(p, r.before, W/H), 200) : 100, after = Math.max(match && !win ? marginSize(needB(p, r.after, W/H), 200) : 100, win ? wc.tile : 100);
        var lt = named(layerNamed(out, 'Dove \u00b7 \u5b9e\u65f6'), 'Dove \u955c\u50cf'), side;
        on(lt, before > 100 || after > 100);
        if (before > 100 || after > 100) { side = 'if(time<' + cutTime(m, k) + '){' + before + '}else{' + after + '}'; setE(lt.property('ADBE Tile-0004'), side); setE(lt.property('ADBE Tile-0005'), side); }
        // the stills up to 230 % (the stock \u7269\u4f53\u5339\u914d card needs about 221 % at the end of A's move; at 4K 32 bpc about 700 MB a
        // buffer): only one still shows on any frame
        setTile(named(layerNamed(out, 'A \u00b7 \u5b9a\u683c'), 'Dove \u955c\u50cf'), match ? marginSize(needA(p, r.after, W/H), 230) : 100);
        var bs = match ? marginSize(needB(p, r.before, W/H), 230) : 100;
        setTile(named(layerNamed(out, 'B \u00b7 \u5b9a\u683c'), 'Dove \u955c\u50cf'), bs);
        setTile(named(layerNamed(out, 'B \u00b7 \u526a\u5f71'), 'Dove \u955c\u50cf'), p.silhouette > 0 ? bs : 100);
        // the mattes move as A does before the cut
        // (at most 200 %: beyond that live A has no picture under it anyway)
        var ma = match ? marginSize(needA(p, r.before, W/H), 200) : 100, mn = ['Dove \u00b7 \u8854\u63a5\u906e\u7f69 B', 'Dove \u00b7 \u8854\u63a5\u906e\u7f69 \u526a\u5f71'], mj;
        for (mj = 0; mj < mn.length; mj++) if (layerNamed(out, mn[mj])) setTile(named(layerNamed(out, mn[mj]), 'Dove \u955c\u50cf'), ma);
        // the glowing front follows A's region: as the matte and live A before the cut, as A's still after it
        var gl = layerNamed(out, 'Dove \u00b7 \u53d1\u5149'), gt = gl ? named(gl, 'Dove \u955c\u50cf') : null, g0 = match ? marginSize(needA(p, r.before, W/H), 200) : 100, g1 = match ? marginSize(needA(p, r.after, W/H), 230) : 100, gs;
        if (gt) {
            on(gt, g0 > 100 || g1 > 100);
            gs = (g0 > 100 || g1 > 100) ? 'if(time<' + cutTime(m, k) + '){' + g0 + '}else{' + g1 + '}' : '100;';
            setE(gt.property('ADBE Tile-0004'), gs); setE(gt.property('ADBE Tile-0005'), gs);
        }
        setTile(named(layerNamed(out, 'B \u00b7 \u5f00\u7a97'), 'Dove \u955c\u50cf'), win ? wc.tile : 100);
    }
    // A's subject travels to where B's subject is (and its size); B arrives from A's subject.
    // A rotation belongs to this instance only while the exact generated
    // expression remains enabled. Never overwrite an AE animator's angle.
    function matchAngle(m, t, idx, code) {
        var slot = 'r'+idx, known = m.matchAngles && m.matchAngles[slot];
        if (!known && !code) return;
        var x=t.property('ADBE Geometry2-0007');
        if (!x || x.numKeys || (known ? !x.expressionEnabled || x.expression!==known :
              x.expression || x.value!==0))
            throw fail('匹配旋转已在 AE 手动调整。请保留这层或新建匹配。','OWNERSHIP_CONFLICT');
        if (!m.matchAngles) m.matchAngles={};
        setE(x,code||'');
        if(code) m.matchAngles[slot]=code;
        else delete m.matchAngles[slot];
    }
    function halfAngle(k,p,idx,pair,CUT,still) {
        var plan=p._matchRot;
        if(!plan||!p.matchRot||p.match<=0)return '';
        var ratio=Math.max(0,Math.min(1,p.match/100));
        function part(v,progress) {
            return num(v*ratio)+'*Math.max(0,Math.min(1,2*('+progress+')))' +
                (k.mf?'*Math.min(1,'+MF+')':'')+';';
        }
        var a=part(plan[2],P),b=part(plan[3],'1-'+P);
        if(pair)return 'if(time<'+CUT+'){'+a+'}else{'+(still?'0;':b)+'}';
        return idx===1||idx===2 ? b : a;
    }
    function writeMatch(m, k, p, W, H, angleOnly) {
        if (dormant(m, 8)) return;
        var out = k.out, kk = num(p.match / 100), r = p.matchScale / 100, act = p.match > 0, CUT = cutTime(m, k);
        var ax = p.matchAX / 100 * W, ay = p.matchAY / 100 * H, bx = p.matchBX / 100 * W, by = p.matchBY / 100 * H;
        function code(x0, y0, x1, y1, s, t) { return {anchor:'[' + num(x0) + ',' + num(y0) + ']', pos:'var t=' + t + ';[' + num(x0) + '+' + num(x1 - x0) + '*t,' + num(y0) + '+' + num(y1 - y0) + '*t]', scale:'var t=' + t + ';(1+' + num(s - 1) + '*t)*100'}; }
        var A = code(ax, ay, bx, by, r, kk + '*' + P), B = code(bx, by, ax, ay, 1 / r, kk + '*(1-' + P + ')');
        // \u5f00\u7a97: the live B after the cut is the plain B in the window (as B\u00b7\u5f00\u7a97 before it): no match move there
        var still = {anchor:'[' + num(W / 2) + ',' + num(H / 2) + ']', pos:'[' + num(W / 2) + ',' + num(H / 2) + ']', scale:'100'};
        // the glowing front is the small band comp scaled to the frame: its move is A's, in the band's own pixels
        var kb = k.band, Ab = code(ax * kb.width / W, ay * kb.height / H, bx * kb.width / W, by * kb.height / H, r, kk + '*' + P);
        var list = [['A \u00b7 \u5b9a\u683c', A, null], ['B \u00b7 \u5b9a\u683c', B, null], ['B \u00b7 \u526a\u5f71', B, null], ['Dove \u00b7 \u8854\u63a5\u906e\u7f69 B', A, null], ['Dove \u00b7 \u8854\u63a5\u906e\u7f69 \u526a\u5f71', A, null], ['Dove \u00b7 \u53d1\u5149', Ab, null], ['Dove \u00b7 \u5b9e\u65f6', A, p.reveal === 1 ? still : B]], i;
        for (i = 0; i < list.length; i++) {
            var L = layerNamed(out, list[i][0]), a = list[i][1], b = list[i][2];
            if (!L) continue;
            var t = named(L, 'Dove \u5339\u914d');
            if (!t) continue;
            matchAngle(m,t,i,halfAngle(k,p,i,!!b,CUT,p.reveal===1));
            if(angleOnly)continue;
            on(t, act);
            if (!act) continue;
            if (!b) { setE(t.property('ADBE Geometry2-0001'), a.anchor + ';'); setE(t.property('ADBE Geometry2-0002'), a.pos + ';'); setE(t.property('ADBE Geometry2-0003'), a.scale + ';'); continue; }
            setE(t.property('ADBE Geometry2-0001'), 'if(time<' + CUT + '){' + a.anchor + '}else{' + b.anchor + '}');
            setE(t.property('ADBE Geometry2-0002'), 'if(time<' + CUT + '){' + a.pos + '}else{' + b.pos + '}');
            setE(t.property('ADBE Geometry2-0003'), 'if(time<' + CUT + '){' + a.scale + '}else{' + b.scale + '}');
        }
    }
    // Window: a shape matte on A's subject; B sits small inside, then the window opens to the full frame while A pushes through.
    function windowGeometry(p, W, H) {
        var z = p.winSize / 100, minWH = Math.min(W, H), diag = Math.sqrt(W * W + H * H), geo = {kind:p.winShape};
        geo.cx = clamp(p.winX, 0, 100) / 100 * W; geo.cy = clamp(p.winY, 0, 100) / 100 * H;
        if (geo.kind === 0) { geo.w0 = geo.h0 = z * minWH * 1.2; geo.wF = geo.hF = diag * 1.08; geo.s0 = clamp(geo.w0 * 1.35 / minWH, 0.15, 0.95); geo.r0 = 0; }
        else if (geo.kind === 1) { geo.w0 = W * 1.15; geo.h0 = z * H * 0.5; geo.wF = W * 1.15; geo.hF = H * 1.15; geo.s0 = clamp(geo.h0 * 2.6 / H, 0.3, 0.9); geo.r0 = 0; }
        else { geo.w0 = z * W * 1.3; geo.h0 = geo.w0 * H / W; geo.wF = W * 1.15; geo.hF = H * 1.15; geo.s0 = clamp(geo.w0 / W, 0.12, 0.95); geo.r0 = Math.min(geo.w0, geo.h0) * 0.12; }
        return geo;
    }
    function windowStrength(m) {
        // The incoming window opens on M. The matte determines which parts
        // of the outgoing subject remain in front as the opening expands.
        var peak=m.envelope && m.envelope.plan ? m.envelope.plan.peak : m.cut;
        if(m.rustProgram && g.DoveClock)return g.DoveClock.gain(peak,false,num);
        return '(Math.max(0,Math.min(1,Math.max('+M+','+M+'.valueAtTime('+num(peak)+'))/100)))';
    }
    function windowMotion(m) {
        if(m.rustProgram && g.DoveClock && m.fineClock===1)return g.DoveClock.gain(m.envelope && m.envelope.plan ? m.envelope.plan.peak : m.cut,true,num);
        var r=windowStrength(m);
        return m.fineClock===1 ? '('+r+'*'+r+')' : r;
    }
    // At a late release an off-centre circle may be almost full-frame
    // while B is still held to one side. Cover only the visible diameter
    // plus feather / turbulence. Scale B in place instead of enlarging the
    // already bounded 160% 4K mirror buffer. Inputs are plain numbers and
    // the path and aperture produced by the same native time program.
    function edgeScale(geo,p,W,H,tile,aperture,pathCode,original,edition) {
        var pad=W*(0.05*p.organic/100+0.008+0.06*p.softness/100);
        var dx=2*Math.abs(geo.cx-W/2)/W, dy=2*Math.abs(geo.cy-H/2)/H;
        var split=original.lastIndexOf(';')+1;
        if (p._edgeMode && !p._edgeMode[2]) return original;
        if (edition===2) {
            // Feed the full crop before the peak. Retreat on the same
            // continuous path as the insert. At an extreme centre the
            // entire frame, even outside the matte, fits the source. A
            // scaled copy of a tyre can never fold back from the margin.
            var reach=Math.max(dx,dy), q=clamp((reach-0.46)/0.32,0,1);
            if (q<=0) return original;
            q=q*q*(3-2*q);
            return original.slice(0,split)+pathCode+'var ws='+original.slice(split)+';'+
                'ws+'+num(q)+'*Math.max(0,100+'+num(100*reach)+'*(1-hc)-ws)';
        }
        if (Math.max(dx,dy)<=0.56 || tile!==WIN_TILE) return original;
        return original.slice(0,split)+pathCode+'var diam='+num(geo.w0+pad)+'+'+num(geo.wF-geo.w0)+'*('+aperture+');'+
            'Math.max('+original.slice(split)+','+num(100/(tile/100-0.02))+'*Math.max('+
            'Math.min(diam/'+num(W)+',1+'+num(dx)+'*(1-hc)),Math.min(diam/'+num(H)+',1+'+num(dy)+'*(1-hc))))';
    }
    function writeWindow(m, k, p, W, H) {
        var out = k.out, act = p.reveal === 1, geo = windowGeometry(p, W, H), hub = m.hubV===1 && p.winShape===0, cover = windowCover(p, W, H, hub), CUT = cutTime(m, k), shapes = ['Dove \u00b7 \u7a97\u53e3', 'Dove \u00b7 \u7a97\u53e3 A', 'Dove \u00b7 \u7a97\u53e3\u5149\u5708'], i, j;
        var aperture=k.windowPair?k.windowPair.extent:EC;
        var center = 'var e=' + aperture + ';[' + num(geo.cx - W / 2) + '+' + num(W / 2 - geo.cx) + '*e,' + num(geo.cy - H / 2) + '+' + num(H / 2 - geo.cy) + '*e];';
        var size = 'var e=' + aperture + ',g=' + G + ';[(' + num(geo.w0) + '+' + num(geo.wF - geo.w0) + '*e)*' + (geo.kind === 1 ? '1' : 'g') + ',(' + num(geo.h0) + '+' + num(geo.hF - geo.h0) + '*Math.pow(e,1.1))*g];';
        var pathCode='';
        if (hub) {
            pathCode=g.DoveClock.hub(m,out.frameDuration,p.winHold,num);
            if(k.singleClock||k.returnWindow)pathCode+='hc=1-(1-hc)*'+windowMotion(m)+';';
            center=pathCode+'['+num(geo.cx-W/2)+'*(1-hc),'+num(geo.cy-H/2)+'*(1-hc)];';
            size='var e='+aperture+',d=('+num(geo.w0)+'+'+num(geo.wF-geo.w0)+'*e)*'+G+';[d,d];';
        }
        for (i = 0; i < shapes.length; i++) {
            var L = layerNamed(out, shapes[i]), ell = groupNamed(L, '\u5706\u5f62'), rect = groupNamed(L, '\u77e9\u5f62');
            on(L, shapes[i] === 'Dove \u00b7 \u7a97\u53e3\u5149\u5708' && act && p.edgeGlow > 0);
            if (!act) continue;
            setV(tr(L, 'ADBE Position'), [W / 2, H / 2]); setV(tr(L, 'ADBE Anchor Point'), [0, 0]);
            on(ell, geo.kind === 0); on(rect, geo.kind !== 0);
            setE(vec(ell, 'ADBE Vector Shape - Ellipse').property('ADBE Vector Ellipse Size'), size);
            setE(vec(ell, 'ADBE Vector Shape - Ellipse').property('ADBE Vector Ellipse Position'), center);
            setE(vec(rect, 'ADBE Vector Shape - Rect').property('ADBE Vector Rect Size'), size);
            setE(vec(rect, 'ADBE Vector Shape - Rect').property('ADBE Vector Rect Position'), center);
            setE(vec(rect, 'ADBE Vector Shape - Rect').property('ADBE Vector Rect Roundness'), num(geo.r0) + '*(1-' + aperture + ');');
            var td = named(L, 'Dove \u8815\u52a8');
            on(td, p.organic > 0);
            setV(td.property('ADBE Turbulent Displace-0002'), W * 0.025 * p.organic / 100);
            setV(td.property('ADBE Turbulent Displace-0003'), W * 0.12);
            setE(td.property('ADBE Turbulent Displace-0006'), 'time*120;');
            setV(named(L, 'Dove \u7fbd\u5316').property('ADBE Gaussian Blur 2-0001'), W * (0.004 + 0.03 * p.softness / 100));
            if (shapes[i] === 'Dove \u00b7 \u7a97\u53e3\u5149\u5708') {
                // a wide, blurred stroke in the light's colour: a halo along the rim, not an outline
                for (j = 0; j < 2; j++) {
                    var st = vec(j === 0 ? ell : rect, 'ADBE Vector Graphic - Stroke');
                    setV(st.property('ADBE Vector Stroke Color'), p.lightColor); setV(st.property('ADBE Vector Stroke Width'), W * (0.02 + 0.0015 * p.edgeWidth));
                }
                setV(named(L, 'Dove \u7fbd\u5316').property('ADBE Gaussian Blur 2-0001'), W * 0.035);
                setE(opacity(L), num(p.edgeGlow * 0.7) + '*(1-' + aperture + ')*' + G + (m.build === BUILD ? k.mf : '') + ';');
            }
        }
        // before the cut: B (its first frame) small in the window over the moving A, which pushes through;
        // after the cut: the moving B small in the window under A's last frame, which keeps pushing through outside it
        var eb = 'var e=Math.max(0,Math.min(1,' + E + '*1.12));', pos = eb + '[' + num(geo.cx) + '+' + num(W / 2 - geo.cx) + '*e,' + num(geo.cy) + '+' + num(H / 2 - geo.cy) + '*e]', sc = eb + '(' + num(cover.s0) + '+' + num(1 - cover.s0) + '*e)*(1+0.05*(1-e)*' + G + ')*100';
        if (act && (k.singleClock || k.returnWindow)) {
            var intensity=windowMotion(m);
            pos=eb+'var f='+intensity+';['+num(W/2)+'+'+num(geo.cx-W/2)+'*(1-e)*f,'+
                num(H/2)+'+'+num(geo.cy-H/2)+'*(1-e)*f]';
            sc=eb+'var v='+sc.slice(eb.length)+';100+(v-100)*'+intensity;
        }
        if (hub && m.edgeCover)sc=edgeScale(geo,p,W,H,cover.tile,aperture,pathCode,sc,m.edgeCover);
        if (hub)pos=pathCode+'['+num(W/2)+'+'+num(geo.cx-W/2)+'*(1-hc),'+num(H/2)+'+'+num(geo.cy-H/2)+'*(1-hc)]';
        var bw = layerNamed(out, 'B \u00b7 \u5f00\u7a97'), t = named(bw, 'Dove \u5f00\u7a97');
        on(bw, act); on(t, act);
        var live = layerNamed(out, 'Dove \u00b7 \u5b9e\u65f6'), lt = named(live, 'Dove \u5f00\u7a97');
        on(lt, act);
        if (act) {
            setV(t.property('ADBE Geometry2-0001'), [W / 2, H / 2]);
            setE(t.property('ADBE Geometry2-0002'), pos + ';');
            setE(t.property('ADBE Geometry2-0003'), sc + ';');
            setV(lt.property('ADBE Geometry2-0001'), [W / 2, H / 2]);
            setE(lt.property('ADBE Geometry2-0002'), 'if(time<' + CUT + '){[' + num(W / 2) + ',' + num(H / 2) + ']}else{' + pos + '}');
            setE(lt.property('ADBE Geometry2-0003'), 'if(time<' + CUT + '){100}else{' + sc + '}');
        }
        var zoom = 'var e=' + EC + ';(1+' + num(p.winZoom / 100 * 2) + '*e*e)*100';
        if (act && (k.singleClock || k.returnWindow)) zoom='var e='+EC+';(1+'+num(p.winZoom / 100 * 2)+'*e*e*'+windowMotion(m)+')*100';
        var through = [[layerNamed(out, 'A \u00b7 \u5b9a\u683c'), zoom + ';'], [live, 'if(time<' + CUT + '){' + zoom + '}else{100}']];
        for (i = 0; i < through.length; i++) {
            var th = named(through[i][0], 'Dove \u7a7f\u8d8a');
            on(th, act && p.winZoom > 0);
            if (!(act && p.winZoom > 0)) continue;
            setV(th.property('ADBE Geometry2-0001'), [geo.cx, geo.cy]); setV(th.property('ADBE Geometry2-0002'), [geo.cx, geo.cy]);
            setE(th.property('ADBE Geometry2-0003'), through[i][1]);
        }
        // A's last frame stays outside the window only: an inverted matte while the window is on
        var aStill = layerNamed(out, 'A \u00b7 \u5b9a\u683c'), aWin = layerNamed(out, 'Dove \u00b7 \u7a97\u53e3 A');
        // A and B must use the exact same turbulence and feather samples.
        if (act) T.setMatte(aStill, k.returnWindow && m.sharedAperture===1 ?
            layerNamed(out,'Dove \u00b7 \u7a97\u53e3') : aWin, TrackMatteType.ALPHA_INVERTED);
        else {
            if(m.floatMatte===1)T.setMatte(aStill,layerNamed(out,'Dove \u00b7 \u8854\u63a5\u906e\u7f69 B'),TrackMatteType.ALPHA);
            else clearMatte(aStill);
            on(aWin, false);
        }
    }
    // Light: glowing front along the map, flash and a warm leak sweeping in the flow direction.
    function responseEdge(m, amount) {
        // Peak opacity is a percentage. The old 1.2 factor flattened 84..100.
        return m.lightResponse === 1 || m.lightResponse === 2 ? amount : Math.min(100, amount * 1.2);
    }
    function responseBloom(m, amount) {
        if (amount <= 0) return 0;
        if (m.lightResponse !== 1 && m.lightResponse !== 2) return 0.08 + 0.55 * amount / 100;
        // A continuous toe for fine light, matching the original gain at 100.
        // On a reflective card the first visible response at a pre-cut
        // sample needs more room than a direct flash at its peak.
        var x = amount / 100, start = m.lightResponse === 2 && m.preset === 'bright' ? 0.86 : 0.48;
        return 0.63 * x * (start + (1 - start) * x);
    }
    function writeEdgeLevel(front, m, p, k) {
        on(front, p.reveal === 0 && p.edgeGlow > 0);
        if ((m.band8===1 || m.band8===2) && p.keepMotion===1 && p.reflection===1 && k.mf && m.envelope && m.envelope.plan && g.DoveClock && g.DoveClock.band) {
            var constantMatte=m.band8===2 && m.solidPair===1 && !!k.protect && front.blendingMode===BlendingMode.ADD;
            var level=responseEdge(m,p.edgeGlow),bias=g.DoveClock.band(level,m.envelope.plan.peak,num,constantMatte);
            if (constantMatte) m.fixedMatte=1; else delete m.fixedMatte;
            var color=named(front,'Dove \u7740\u8272').property('ADBE Fill-0002');
            if (color.expression && (!color.expressionEnabled || !m.bandCode || m.bandCode!==color.expression))
                throw fail('发光着色已在 AE 中修改，请先保留手改或恢复联动。','LIGHT_EDITED');
            setE(opacity(front),bias[0]);setE(color,bias[1]);m.bandCode=bias[1];return;
        }
        if (m.bandCode) delete m.bandCode;
        if (m.fixedMatte) delete m.fixedMatte;
        setE(opacity(front), num(responseEdge(m, p.edgeGlow)) + k.mf + '*Math.min(1,Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + '))))*3);');
    }
    function writeFlashLevel(flash, p, k) {
        on(flash, p.flash > 0);
        setE(opacity(flash), num(p.flash * 0.75) + k.mf + '*Math.pow(Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + ')))),3);');
    }
    function writeLight(k, p, W, H, m) {
        var out = k.out, front = layerNamed(out, 'Dove \u00b7 \u53d1\u5149');
        if (k.band) {
            var tint=named(front, 'Dove \u7740\u8272').property('ADBE Fill-0002');
            if (m.band8 && (tint.numKeys>0 || (tint.expression && (!tint.expressionEnabled || !m.bandCode || tint.expression!==m.bandCode))))
                throw fail('发光着色有自定义关键帧或表达式，已保留。','LIGHT_EDITED');
            setV(tint,p.lightColor);
            writeEdgeLevel(front, m, p, k);
            setV(named(front, 'Dove \u67d4\u5316').property('ADBE Gaussian Blur 2-0001'), k.band.width * 0.005);
        }
        var flash = layerNamed(out, 'Dove \u00b7 \u95ea\u767d');
        // The opt-in screen mix is local to the running flash card. Existing
        // projects with a hand-edited blend mode are left alone until opted in.
        if (m.preset !== 'flash') p.highlightSafe = 0;
        var protectLight = p.highlightSafe === 1, priorMix, newMix;
        if (protectLight || m.screenFlash === 1) {
            priorMix = flash.blendingMode;
            newMix = protectLight ? BlendingMode.SCREEN : BlendingMode.ADD;
            if (priorMix !== newMix) {
                flash.blendingMode = newMix;
                T.journal.note(function () { flash.blendingMode = priorMix; });
            }
            if (protectLight) m.screenFlash = 1;
            else delete m.screenFlash;
        }
        writeFlashLevel(flash, p, k);
        var fc = flash.source.mainSource.color, want = [p.lightColor[0], p.lightColor[1], p.lightColor[2]];
        if (Math.abs(fc[0] - want[0]) + Math.abs(fc[1] - want[1]) + Math.abs(fc[2] - want[2]) > 0.0001) { flash.source.mainSource.color = want; T.journal.note(function () { flash.source.mainSource.color = [fc[0], fc[1], fc[2]]; }); }
        var leak = layerNamed(out, 'Dove \u00b7 \u6f0f\u5149'), ramp = named(leak, 'Dove \u6f0f\u5149'), rad = p.flowAngle * Math.PI / 180;
        var dx = Math.cos(rad), dy = Math.sin(rad);
        if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) { dx = 0.7; dy = -0.7; }
        on(leak, p.leak > 0);
        setV(ramp.property('ADBE Ramp-0002'), p.leakColor);
        var pos = 'var t=' + P + '*1.6-0.8;[' + num(W / 2) + '+' + num(dx * W) + '*t,' + num(H / 2) + '+' + num(dy * H) + '*t]';
        setE(ramp.property('ADBE Ramp-0001'), pos + ';');
        setE(ramp.property('ADBE Ramp-0003'), pos + '+[' + num(Math.max(W, H) * 0.85) + ',0];');
        setE(opacity(leak), num(p.leak * 0.95) + k.mf + '*Math.pow(Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + ')))),1.4);');
        // 3.3 S4c: \u4e3b\u4f53\u4fdd\u62a4: the mask sequence as an inverted luma matte on the three light layers (AE 23+: the one guard for
        // all; older AE: the one right above each), or none: the light then covers the subject as before
        var guard = layerNamed(out, 'Dove \u00b7 \u4e3b\u4f53\u4fdd\u62a4'), lights = [front, flash, leak], li, gi, gl;
        for (li = 0; guard && li < lights.length; li++) {
            gi = indexOf(out, lights[li]); gl = gi > 1 ? out.layer(gi - 1) : null;
            if (!gl || gl.name !== 'Dove \u00b7 \u4e3b\u4f53\u4fdd\u62a4') gl = guard;
            if (p.protectSubject === 1) T.setMatte(lights[li], gl, TrackMatteType.LUMA_INVERTED); else clearMatte(lights[li]);
        }
    }
    // Post, over everything below: the lens's edge split (GPU), the shake, glow and bloom.
    function writePost(m, k, p, w, W, H) {
        var out = k.out, post = layerNamed(out, 'Dove \u00b7 \u540e\u671f'), gpu = !BR.gpuOff();
        var bell = 'var bell=Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + ')))),q=bell*bell;';
        var lens = named(post, 'Dove \u8fb9\u7f18\u8272\u6563');
        if (lens) {
            on(lens, gpu && p.lensCA > 0);
            if (gpu && p.lensCA > 0) {
                // 2.8.x scaled red out by 1.2 % \u00d7 lensCA/100 and green by half of that at the bell's top: that many pixels at the edge
                var edge = Math.sqrt(W * W + H * H) / 2 * 0.012 * p.lensCA / 100;
                setV(lens.property('Mettle SkyBox Chromatic Aberrat-0003'), [W / 2, H / 2]);
                setE(lens.property('Mettle SkyBox Chromatic Aberrat-0004'), bell + num(edge) + k.mf + '*q;');
                setE(lens.property('Mettle SkyBox Chromatic Aberrat-0005'), bell + num(edge / 2) + k.mf + '*q;');
                setV(lens.property('Mettle SkyBox Chromatic Aberrat-0006'), 0);
                setV(lens.property('Mettle SkyBox Chromatic Aberrat-0007'), 60);
            }
        }
        writeShake(m, post, p, w, W, H);
        var glow = named(post, 'Dove \u5149\u611f');
        on(glow, p.glow > 0);
        if (p.glow > 0) { setV(glow.property('ADBE Glo2-0003'), W * 0.04); setE(glow.property('ADBE Glo2-0004'), bell + num(1.6 * p.glow / 100) + k.mf + '*q;'); }
        writeBloom(m, k, p, W, post);
    }
    function writeBloom(m, k, p, W, post) {
        var gpu = !BR.gpuOff();
        var bell = 'var bell=Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + P + ')))),q=bell*bell;';
        var lens = named(post, 'Dove \u8fb9\u7f18\u8272\u6563');
        var bloom = named(post, 'Dove \u67d4\u5149');
        on(bloom, p.bloom > 0);
        if (p.bloom > 0) {
            var level=responseBloom(m,p.bloom);
            var lit=num(level)+k.mf+'*Math.pow(bell,0.9);';
            if (m.reflect8===1 && p.reflection===1 && k.mf && g.DoveClock && g.DoveClock.reflected) lit=g.DoveClock.reflected(level,num);
            setV(bloom.property('ADBE Glo2-0002'),160);setV(bloom.property('ADBE Glo2-0003'),W*0.035);
            setE(bloom.property('ADBE Glo2-0004'),bell+lit);
        }
        var any = (lens && gpu && p.lensCA > 0) || p.glow > 0 || p.bloom > 0 || shakeOn(p);
        on(post, !!any || !!k.protect);
    }
    function shakeOn(p) { return !!g.DoveShake && g.DoveShake.active(p); }
    // 2.8.x moved a camera around the 3D picture inside OUTPUT. Here the picture is the composition itself, so the same
    // pose is drawn in 2D (js/shake-math.js flat()): the jump and the push are the Transform effect's position and scale and
    // the roll its rotation, pitch and yaw the four corners of the turned picture (Corner Pin). The mirrored margin first,
    // so the frame edge never shows (at most 140 %: the shake's own margin is a few per cent).
    function writeShake(m, post, p, w, W, H) {
        var tl = named(post, 'Dove \u6296\u52a8\u8865\u8fb9'), tf = named(post, 'Dove \u6296\u52a8'), cp = named(post, 'Dove \u6296\u52a8\u900f\u89c6');
        // 2.8.5: a Motion Tile on this adjustment layer (inside the collapsed precomp, over the user's own layers) moved the
        // whole picture under it: a black band at the bottom, growing after the cut as B slid (measured on a 2160\u00d73840
        // edit, 2026-10-24). It stays off; the shake's Transform zooms by just what each jump needs (js/shake-math.js flat()).
        on(tl, false);
        if (!shakeOn(p)) { on(tf, false); if (cp) on(cp, false); return; }
        var S = g.DoveShake, fps = 1 / post.containingComp.frameDuration, peak = visualPeak(m), sc;
        sc = null;
        if (g.DovePeakTime && typeof peak === 'number') { try { sc = g.DovePeakTime.shakeScene(S.geometry(W, H), p, {t0:w.t0, t1:w.t1, fps:fps, peak:peak}); } catch (eBeat) { sc = null; } }
        if (!sc) sc = S.scene(S.geometry(W, H), p, {t0:w.t0, t1:w.t1, fps:fps, cut:w.cut});
        var ex = S.flat(sc);
        on(tf, true);
        setV(tf.property('ADBE Geometry2-0001'), [W / 2, H / 2]);
        setE(tf.property('ADBE Geometry2-0002'), ex.position);
        setE(tf.property('ADBE Geometry2-0003'), ex.scale);
        setE(tf.property('ADBE Geometry2-0007'), ex.rotation);
        if (cp) {
            on(cp, !!ex.corners);
            if (ex.corners) {
                setE(cp.property('ADBE Corner Pin-0001'), ex.corners[0]); setE(cp.property('ADBE Corner Pin-0002'), ex.corners[1]);
                setE(cp.property('ADBE Corner Pin-0003'), ex.corners[2]); setE(cp.property('ADBE Corner Pin-0004'), ex.corners[3]);
            }
        }
    }

    // ---------- \u4e3b\u5f3a\u5ea6 (3.3 S3): M on Dove Control ----------
    // One peak key (at the beat, else the anchor, else the cut) owns the strength: the expression (js/envelope-math.js
    // compile) reads it alone and reshapes the bell from it, so a peak dragged in AE moves the whole envelope at once while the
    // mirror keys keep the numbers Dove wrote (the skeleton the expression checks) until \u540c\u6b65\u5173\u952e\u5e27\u6570\u503c. \u8f6c\u4e3a\u81ea\u5b9a\u4e49\u66f2\u7ebf bakes LINEAR
    // keys and drops the expression; \u6062\u590d\u6bd4\u4f8b\u8054\u52a8 rebuilds the skeleton from the peak key. Reads never write a key.
    var NO_ENVELOPE = '\u8fd9\u4e2a\u8f6c\u573a\u6ca1\u6709\u4e3b\u5f3a\u5ea6\u5305\u7edc\uff082.8.5 \u6216 S1 \u65f6\u671f\u5efa\u7acb\u7684\u8f6c\u573a\uff09\uff1a\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a\u540e\u624d\u6709\u3002';
    var CONSTANT_MSG = '\u4e3b\u5cf0\u5728\u8f6c\u573a\u8fb9\u7f18\uff0c\u6ca1\u6709\u4e24\u4fa7\u4f59\u91cf\uff0c\u4e3b\u5f3a\u5ea6\u6309\u5e38\u6570\u751f\u6548';   // R1b (S3 review I5): M without a plan (build found no two-sided room)
    var CUSTOM_MSG = '\u5f53\u524d\u4e3a\u81ea\u5b9a\u4e49\u66f2\u7ebf\uff1a\u5148\u300c\u6062\u590d\u6bd4\u4f8b\u8054\u52a8\u300d\uff0c\u518d\u6539\u4e3b\u5f3a\u5ea6\u3002';
    var BROKEN_MSG = '\u4e3b\u5305\u7edc\u4e0d\u53ef\u7528\uff1aDove Control \u7684 M \u6ed1\u5757\u3001\u5b83\u7684\u5cf0\u503c\u952e\u6216\u8868\u8fbe\u5f0f\u88ab\u6539\u52a8\u4e86\uff0c\u8bf7\u5728 AE \u91cc\u64a4\u9500\uff0c\u6216\u70b9\u300c\u5237\u65b0\u300d\u3002';
    function em() { if (!g.DoveEnvelope) throw fail('\u4e3b\u5f3a\u5ea6\u5305\u7edc\u6a21\u5757\uff08js/envelope-math.js\uff09\u672a\u52a0\u8f7d\u3002', 'ENGINE_MISSING'); return g.DoveEnvelope; }
    function masterProp(m) { var out = item(m.assets.output), ctl = out ? layerNamed(out, CONTROL) : null, f = ctl ? named(ctl, 'M') : null; return f ? f.property(1) : null; }
    // 3.3 S3b: the plan over the transition's actual window, in the shape envelope-math's timePlan returns. The live window is
    // not centred on the peak (S1's anchorWindow puts round((n-1)*p.peak/100) frames before the anchor, a beat window lies
    // where the beat put it), so a symmetric plan ran out before one end of the window and past the other: M, and every
    // intensity it scales, vanished early or lingered. The knots: the window's first and last frames, half-way to the peak on
    // each side, and the peak (timePlan's rule); null when the peak is not strictly inside the window (no room on one side)
    function windowPlan(firstFrame, peakFrame, lastFrame, fd) {
        if (!(firstFrame < peakFrame && peakFrame < lastFrame)) return null;
        var candidates = [firstFrame, firstFrame + Math.floor((peakFrame - firstFrame) / 2), peakFrame, peakFrame + Math.ceil((lastFrame - peakFrame) / 2), lastFrame], knots = [], i;
        for (i = 0; i < candidates.length; i++) if (!i || candidates[i] > candidates[i - 1]) knots.push(candidates[i]);
        return {schema:1, frameDuration:fd, firstFrame:firstFrame, peakFrame:peakFrame, lastFrame:lastFrame, requestedFrames:lastFrame - firstFrame + 1, effectiveFrames:lastFrame - firstFrame + 1,
            start:firstFrame * fd, peak:peakFrame * fd, end:lastFrame * fd, outPoint:(lastFrame + 1) * fd, boundaryPolicy:'window', knots:knots};
    }
    // the plan over the instance's window (m.window) around its peak (the beat, else the anchor, else the cut); null when the
    // peak has no room on one side (the window carries the count: requestedFrames = effectiveFrames = lastFrame - firstFrame + 1)
    function envelopePlan(c, m) {
        var fd = c.frameDuration, peak = typeof m.peak === 'number' ? m.peak : (typeof m.anchor === 'number' ? m.anchor : m.cut);
        em();   // ENGINE_MISSING when js/envelope-math.js is not loaded (writeEnvelope needs it right after)
        return windowPlan(Math.round(m.window[0] / fd), Math.round(peak / fd), Math.round(m.window[1] / fd), fd);
    }
    // a Slider key is float32: the number AE stores, as an exact pair (what the expression compares the mirrors against)
    function rawBinary(v) { if (v === 0) return {mantissa:0, exponent:0}; var e = Math.max(-149, Math.floor(Math.log(Math.abs(v)) / Math.LN2) - 23); return {mantissa:Math.round(v / Math.pow(2, e)), exponent:e}; }
    // the keys and expression of M as they are, put back on a rollback (what setV/setE do for a plain value)
    // (R1b, S3 review I3: the tangents too, as 3.x's native.jsx propertySnapshot/restoreProperty kept them (retired in S6), so a custom curve's ease
    // comes back on a rollback)
    function easePairs(list) { var out = [], j; for (j = 0; j < list.length; j++) out.push([list[j].speed, list[j].influence]); return out; }
    function keysSnapshot(mp) {
        var s = {expression:String(mp.expression || ''), keys:[], value:mp.numKeys ? null : mp.value}, i, k, ie, oe, tc, ab;
        if (mp.expressionEnabled !== undefined) s.enabled = !!mp.expressionEnabled;
        for (i = 1; i <= mp.numKeys; i++) {
            k = {time:mp.keyTime(i), value:mp.keyValue(i), inType:mp.keyInInterpolationType(i), outType:mp.keyOutInterpolationType(i)};
            if (mp.keyLabel && mp.setLabelAtKey) k.label = mp.keyLabel(i);
            // (R2b, R1b review nit: each read on its own, as 3.x's native.jsx propertySnapshot did: one AE refuses does not drop the others)
            try { ie = easePairs(mp.keyInTemporalEase(i)); k.inEase = ie; } catch (ignoreIn) {}
            try { oe = easePairs(mp.keyOutTemporalEase(i)); k.outEase = oe; } catch (ignoreOut) {}
            try { tc = mp.keyTemporalContinuous(i); k.continuous = tc; } catch (ignoreCont) {}
            try { ab = mp.keyTemporalAutoBezier(i); k.autoBezier = ab; } catch (ignoreAuto) {}
            s.keys.push(k);
        }
        return s;
    }
    function snapshotText(s) {
        var keys = [], i, k;
        if (s.value !== null && !isFinite(s.value)) throw Error('invalid M value');
        for (i = 0; i < s.keys.length; i++) {
            k = s.keys[i];
            if (typeof k.value !== 'number' || !isFinite(k.value) || !isFinite(k.time) || k.inType == null || k.outType == null) throw Error('invalid M key');
            // ExtendScript's decimal strings need not distinguish adjacent
            // float32s. Encode the native value and explicit enum strings.
            keys.push([k.time, rawBinary(k.value), String(k.inType), String(k.outType),
                k.inEase, k.outEase, k.continuous, k.autoBezier, k.label]);
        }
        return json().stringify([s.expression, s.enabled, (s.value === null ? null : rawBinary(s.value)), keys]);
    }
    function easeList(pairs) { var out = [], j; for (j = 0; j < pairs.length; j++) out.push(new KeyframeEase(pairs[j][0], pairs[j][1])); return out; }
    function restoreKeys(mp, s) {
        var i, k;
        mp.expression = '';
        while (mp.numKeys) mp.removeKey(mp.numKeys);
        if (s.value !== null) mp.setValue(s.value);
        for (i = 0; i < s.keys.length; i++) {
            k = s.keys[i]; mp.setValueAtTime(k.time, k.value);
            // the ease first (setTemporalEaseAtKey turns a LINEAR key BEZIER in AE), the recorded types last (as 3.x's native.jsx did)
            if (k.inEase && k.outEase) mp.setTemporalEaseAtKey(i + 1, easeList(k.inEase), easeList(k.outEase));
            if (k.continuous !== undefined) mp.setTemporalContinuousAtKey(i + 1, k.continuous);
            if (k.autoBezier !== undefined) mp.setTemporalAutoBezierAtKey(i + 1, k.autoBezier);
            mp.setInterpolationTypeAtKey(i + 1, k.inType, k.outType);
            if (k.label !== undefined && mp.keyLabel(i + 1) !== k.label) mp.setLabelAtKey(i + 1, k.label);
        }
        mp.expression = s.expression;
        if (s.enabled !== undefined && !!mp.expressionEnabled !== s.enabled) mp.expressionEnabled = s.enabled;
        // (R2b, as 3.x's native.jsx restoreProperty: what is there now must be the snapshot, or the rollback counts this as not restored)
        if (snapshotText(keysSnapshot(mp)) !== snapshotText(s)) throw fail('M \u7684\u5173\u952e\u5e27\u6ca1\u6709\u5b8c\u5168\u6062\u590d\uff08\u4e0e\u8bb0\u5f55\u4e0d\u4e00\u81f4\uff09\u3002', 'RESTORE_MISMATCH');
    }
    function journalKeys(mp) { var s = keysSnapshot(mp); T.journal.note(function () { restoreKeys(mp, s); }); }
    function writeKeys(mp, keys) {
        var i;
        while (mp.numKeys) mp.removeKey(mp.numKeys);
        for (i = 0; i < keys.length; i++) { mp.setValueAtTime(keys[i].time, keys[i].value); mp.setInterpolationTypeAtKey(i + 1, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR); }
    }
    // the skeleton from `amp` at the peak: the mirrors from the peak as AE stored it (float32), registered as written (rawBinary)
    // so the expression can tell a user's edit of a mirror from the number Dove wrote; the expression reads the peak key alone
    function writeEnvelope(mp, m, amp, samePlan) {
        var env = m.envelope, ks = em().keyframes(env.plan, amp), i, peakIndex = 0;
        journalKeys(mp);
        // A validated linked envelope has immutable key times and interpolation.
        // Preserve those keys and the selected key while changing only values.
        var reuse=!!samePlan && env.linked && mp.numKeys===ks.length;
        for (i = 0; i < ks.length; i++) {
            if (ks[i].role === 'peak') peakIndex = i + 1;
            if(reuse && Math.abs(mp.keyTime(i+1)-ks[i].time)>1e-8)reuse=false;
        }
        if (reuse && peakIndex) mp.setValueAtKey(peakIndex, ks[peakIndex-1].value);
        else writeKeys(mp, ks);
        ks = em().keyframes(env.plan, mp.keyValue(peakIndex));
        for (i = 0; i < ks.length; i++) if (ks[i].role !== 'peak') mp.setValueAtKey(i + 1, ks[i].value);
        for (i = 0; i < ks.length; i++) { if (ks[i].role === 'peak') delete ks[i].value; else { ks[i].value = mp.keyValue(i + 1); ks[i].rawBinary = rawBinary(ks[i].value); } }
        env.managedKeys = ks; env.linked = true; env.expression = em().compile(env.plan, ks, '');
        setE(mp, env.expression);
    }
    // what the panel shows: linked (the mirrors are the numbers Dove wrote), custom (a key, a time or a mirror changed by hand,
    // or baked), unavailable (no envelope, no M, no peak key, the expression changed); pendingSync: the peak moved in AE
    function envelopeState(m) {
        var env = m.envelope, mp = env && env.plan ? masterProp(m) : null, t = env && env.plan ? env.plan.peak : null, a, i, peak = null, custom, pending = false, v, registered, ideal, q;
        // R1b (S3 review I5): M without a plan (build found no two-sided room: a constant M) is said so, apart from a 2.8.5/S1 instance
        if (!mp) return env === null && masterProp(m) ? {state:'unavailable', pendingSync:false, peak:null, time:null, constant:true} : {state:'unavailable', pendingSync:false, peak:null, time:t};
        if (!g.DoveEnvelope) return {state:'unavailable', pendingSync:false, peak:null, time:t};   // R1b (I4): the module missing reads as unavailable; em() throws on the write paths
        a = env.managedKeys || []; custom = !env.linked;
        for (i = 1; i <= mp.numKeys; i++) if (Math.abs(mp.keyTime(i) - env.plan.peak) < 1e-8) peak = mp.keyValue(i);
        if (typeof peak !== 'number' || !isFinite(peak)) return {state:'unavailable', pendingSync:false, peak:null, time:t};
        if (env.linked && (mp.expression !== env.expression || mp.expressionEnabled === false)) return {state:'unavailable', pendingSync:false, peak:peak, time:t};
        if (!custom && a.length !== mp.numKeys) custom = true;
        // R1b (S3 review I1): an interpolation or a tangent changed by hand is a custom curve too (02 \u00a72.6), kept from the template
        for (i = 1; i <= mp.numKeys && !custom; i++) if (mp.keyInInterpolationType(i) !== KeyframeInterpolationType.LINEAR || mp.keyOutInterpolationType(i) !== KeyframeInterpolationType.LINEAR) custom = true;
        for (i = 0; i < a.length && !custom; i++) {
            if (Math.abs(mp.keyTime(i + 1) - a[i].time) > 1e-8) custom = true;
            v = mp.keyValue(i + 1);
            if (!isFinite(v)) return {state:'unavailable', pendingSync:false, peak:peak, time:t};
            if (a[i].role !== 'peak') {
                registered = a[i].rawBinary ? a[i].rawBinary.mantissa * Math.pow(2, a[i].rawBinary.exponent) : a[i].value;
                if (!isFinite(registered) || Math.abs(v - registered) > Math.max(Math.abs(v), Math.abs(registered)) * 1e-12) custom = true;
                ideal = peak * em().envelope(a[i].time, env.plan); q = Math.max(7.1e-46, Math.abs(ideal) * 0.00000006);
                if (Math.abs(v - ideal) > q) pending = true;
            }
        }
        return {state:custom ? 'custom' : 'linked', pendingSync:!custom && pending, peak:peak, time:t};
    }
    function envelope(host) { var m = metadata(host); return m ? envelopeState(m) : {state:'unavailable', pendingSync:false, peak:null, time:null}; }
    // what the panel's signature of the layer covers (host.jsx): M's keys and expression, so a peak dragged in AE is read
    // again instead of written over
    function envelopeText(host) {
        var m = view(host), mp;
        // Legacy cards without an envelope have no M to sign.
        if (!m || !own(m,'envelope')) return '';
        mp = masterProp(m);
        if (!mp) throw fail('\u627e\u4e0d\u5230\u4e3b\u5f3a\u5ea6\u5c5e\u6027\u3002','TARGET_UNREADABLE');
        return snapshotText(keysSnapshot(mp));
    }
    function samePeak(v, peak) {
        var stored = rawBinary(v);
        return stored.mantissa * Math.pow(2, stored.exponent) === peak;
    }
    // \u540c\u6b65\u5173\u952e\u5e27\u6570\u503c (the mirrors from the peak key), \u8f6c\u4e3a\u81ea\u5b9a\u4e49\u66f2\u7ebf (LINEAR keys baked from the peak, no expression; master is
    // refused until \u6062\u590d\u6bd4\u4f8b\u8054\u52a8), \u6062\u590d\u6bd4\u4f8b\u8054\u52a8 (the skeleton and the expression from the peak key): journaled, one undo step (host)
    function envelopeEdit(host, action) {
        var m = metadata(host); if (!m) throw fail('\u8bf7\u9009\u62e9\u4e00\u4e2a\u5fb7\u8299\u8f6c\u573a\u3002', 'NO_TARGET');
        var env = m.envelope, st = envelopeState(m), mp, baked, back;
        if (!env || !env.plan) throw fail(st.constant ? CONSTANT_MSG : NO_ENVELOPE, 'ENVELOPE_UNAVAILABLE');
        em();   // R1b (I4): a write path: ENGINE_MISSING when js/envelope-math.js is not loaded
        if (st.state === 'unavailable') throw fail(BROKEN_MSG, 'ENVELOPE_UNAVAILABLE');
        if (st.state !== 'linked' && action !== 'restoreEnvelope') throw fail(CUSTOM_MSG, 'CUSTOM_CURVE');
        if (action === 'syncEnvelope' && !st.pendingSync) return m;
        mp = masterProp(m);
        // (linked means every key LINEAR since R1b/I1: envelopeState reads the interpolation types)
        if (action === 'restoreEnvelope' && st.state === 'linked' && !st.pendingSync) return m;
        T.journal.begin();
        try {
            if (action === 'customEnvelope') {
                baked = em().bake(env.plan, st.peak, Math.max(0.001, Math.abs(st.peak) * 0.001));
                journalKeys(mp); writeKeys(mp, baked.keys); setE(mp, '');
                env.linked = false; env.tolerance = baked.tolerance; env.bakeErrorBound = baked.maxErrorBound;
            } else writeEnvelope(mp, m, st.peak);
            save(host, m);
            T.journal.end();
        } catch (e) {
            back = T.journal.rollback();
            if (back.failed) { e.partialMutation = true; e.message = String(e.message || e) + '\uff08\u6539\u5230\u4e00\u534a\u51fa\u9519\uff0c\u6709 ' + back.failed + ' \u5904\u6ca1\u80fd\u6062\u590d\uff1a\u8bf7\u7528 AE \u7684\u64a4\u9500\uff09'; }
            else e.rolledBack = true;
            throw e;
        }
        return m;
    }

    // ---------- status / lifecycle ----------
    function onCut(host, m) { var fd = host.containingComp.frameDuration; return host.inPoint <= m.cut + fd / 2 && m.cut < host.outPoint + fd / 2; }
    // the shot as its still was taken: the same source, timing, speed and switch, and still showing at its still's frame
    // (a trim elsewhere does not change the still)
    function sameShot(l, s, t, fd) {
        if (!l || !l.source || !s) return false;
        var now = T.snapshot(l);
        return l.id === s.id && now.sourceId === s.sourceId && same(now.startTime, s.startTime) && same(now.stretch, s.stretch) && now.enabled === s.enabled &&
            now.remap === (s.remap || 0) && l.inPoint <= t + fd / 2 && t < l.outPoint - fd / 2;
    }
    function footageOk(id) { var f = item(id); try { return !!f && !f.footageMissing; } catch (e) { return !!f; } }
    function dataOk(m) { var i, id; for (i = 0; i < KINDS.length; i++) { id = dataId(m, KINDS[i]); if (id && !footageOk(id)) return false; } return true; }   // 3.3 S4c
    // Read-only and cheap (a handful of property reads): what makes the stills out of date or the place wrong.
    function capturedReady(m,c,quick) {
        var src=item(m.assets.seq), d=m.stills,dir=stillsDir(m),fd=c.frameDuration,main,key;
        try {
            if (!src || !d || src.id!==m.running.source || src.footageMissing || src.useProxy || !src.file ||
                    !src.file.exists || src.file.fsName!==new File(CAP.frameFile(dir,d.first)).fsName ||
                    src.width!==c.width || src.height!==c.height || !same(src.pixelAspect,c.pixelAspect) ||
                    !same(src.frameDuration,fd) || Math.round(src.duration/fd)!==d.last-d.first+1 ||
                    !same(m.running.first,d.first*fd) || !same(m.running.end,(d.last+1)*fd)) return false;
            if(m.running.nativeColor&&!nativeColorReady(m,c))return false;
            main=src.mainSource;
            if (main.isStill || (main.hasAlpha!==false && d.rawAlpha==='black-v1' && (
                    main.alphaMode!==AlphaMode.PREMULTIPLIED || !(key=main.premulColor) || key[0] || key[1] || key[2]))) return false;
            return quick || !CAP.missing({dir:dir,first:d.first,last:d.last}).length;
        } catch (missing) { return false; }
    }
    function status(host,quick) {
        var m = view(host); if (!m) return {state:'broken', reason:'\u4e0d\u662f\u5fb7\u8299\u8f6c\u573a'};
        var c = host.containingComp, fd = c.frameDuration, k = comps(m), A = m.aId ? findLayer(c, m.aId) : null, B = findLayer(c, m.bId), s;
        if (!k.out || (!m.directLight && (!k.map || !k.band))) return {state:'broken', reason:'\u8f6c\u573a\u7684\u9884\u5408\u6210\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u5220\u9664\u540e\u91cd\u65b0\u6dfb\u52a0', code:'BROKEN'};
        if (!m.directLight && (!footageOk(m.assets.stillA) || !footageOk(m.assets.stillB) || !footageOk(m.assets.smallA) || !footageOk(m.assets.smallB))) return {state:'stale', reason:'\u5b9a\u683c\u753b\u9762\u6587\u4ef6\u4e22\u5931\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u65b0\u751f\u6210', code:'STILL_MISSING'};
        if(m.gradientColor) {
            try{checkGradientColor(m,k);if(!nativeColorReady(m,c,m.gradientColor))splitFailure();}
            catch(colorError){return {state:'stale',reason:'渐变原色输入已变化，原画面已保留。',code:'FRAMES_MISSING'};}
        }
        if (m.running && m.running.mode==='captured' && !capturedReady(m,c,quick===true))
            return {state:'stale',reason:'连续输入不完整，点「刷新」重新取得整段画面。',code:'FRAMES_MISSING'};
        if (!dataOk(m)) return {state:'stale', reason:'\u6570\u636e\u56fe\uff08\u4e3b\u4f53/\u6df1\u5ea6/\u8fd0\u52a8\uff09\u7684\u6587\u4ef6\u4e22\u5931\u6216\u88ab\u5220\u9664\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u65b0\u751f\u6210', code:'DATA_MISSING'};   // 3.3 S4c
        if (m.adapter && g.DoveAdapter && g.DoveAdapter.check) { s = g.DoveAdapter.check(m, k); if (s) return s; }   // 3.3 S5: a card's effect comp, inputs and effect layer (review r1 F6)
        if (!onCut(host, m)) return {state:'stale', reason:'\u8f6c\u573a\u88ab\u79fb\u5230\u4e86\u522b\u5904\uff0c\u70b9\u300c\u5237\u65b0\u300d\u6309\u65b0\u7684\u4f4d\u7f6e\u91cd\u505a', code:'MOVED'};
        if (!B) return {state:'stale', reason:'\u5207\u70b9\u540e\u7684\u955c\u5934\u5df2\u5220\u9664', code:'SHOT_GONE'};
        s = m.sources && m.sources[1];
        // 3.4: the cut has moved when the edge that defined it has. An out-point cut (the upper shot ends while B runs on
        // underneath) asks that shot's out-point; B's in-point was never at such a cut (3.3.0 asked it everywhere). The
        // in-point is rounded to its frame as the build check rounds it, so a transition that was built is not stale at once
        // when the in-point lies half a frame off the grid.
        if (!m.explicit && m.edge === 'out') {
            var edgeLayer = findLayer(c, m.edgeId);
            if (!edgeLayer) return {state:'stale', reason:'\u5728\u5207\u70b9\u5904\u7ed3\u675f\u7684\u955c\u5934\u5df2\u5220\u9664\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a', code:'CUT_MOVED'};
            if (Math.abs(Math.round(edgeLayer.outPoint / fd) * fd - m.cut) > fd / 2) return {state:'stale', reason:(edgeLayer.id === m.aId ? '\u955c\u5934 A \u7684\u51fa\u70b9' : '\u5728\u5207\u70b9\u5904\u7ed3\u675f\u7684\u56fe\u5c42\u300c' + edgeLayer.name + '\u300d\u7684\u51fa\u70b9') + '\u79fb\u52a8\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u6309\u65b0\u7684\u5207\u70b9\u91cd\u505a', code:'CUT_MOVED'};
        } else if (!m.explicit && Math.abs(Math.round(B.inPoint / fd) * fd - m.cut) > fd / 2) return {state:'stale', reason:'\u955c\u5934 B \u7684\u5165\u70b9\u79fb\u52a8\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u6309\u65b0\u7684\u5207\u70b9\u91cd\u505a', code:'CUT_MOVED'};
        if (s && !sameShot(B, s, m.cut, fd)) return {state:'stale', reason:'\u5207\u70b9\u540e\u7684\u955c\u5934\u88ab\u6539\u52a8\u4e86\uff08\u7d20\u6750\u3001\u65f6\u95f4\u6216\u5f00\u5173\uff09\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u65b0\u53d6\u753b\u9762', code:'SHOT_CHANGED'};
        s = m.sources && m.sources[0];
        if (s && !sameShot(A, s, m.cut - fd, fd)) return {state:'stale', reason:'\u5207\u70b9\u524d\u7684\u955c\u5934\u88ab\u6539\u52a8\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u91cd\u65b0\u53d6\u753b\u9762', code:'SHOT_CHANGED'};
        if (m.scope && m.scope.mode === 'layer' && m.scope.baseId) {
            var base = findLayer(c, m.scope.baseId);
            if (base && base.index < host.index) return {state:'stale', reason:'\u6240\u9009\u5c42\u7ea7\u4e0b\u65b9\uff1a\u8f6c\u573a\u5df2\u4e0d\u5728\u539f\u6765\u7684\u56fe\u5c42\u4e0a\u65b9\uff0c\u70b9\u300c\u5237\u65b0\u300d\u653e\u56de\u539f\u4f4d', code:'PLACE'};
        }
        if (changedBelow(host,m) || (m.pictureStale==='below' && m.picture==='sequence'))
            return {state:'stale', reason:'下层效果已变化。点「刷新」重新读取这一段画面。', code:'PICTURE'};
        if (m.pictureStale === 'below') return {state:'stale', reason:'\u4e0b\u9762\u7684\u5fb7\u8299\u8f6c\u573a\u91cd\u505a\u4e86\u6216\u65b0\u52a0\u4e86\u4e00\u5c42\uff0c\u8fd9\u4e00\u5c42\u7684\u5b9a\u683c\u8fd8\u662f\u539f\u6765\u7684\u753b\u9762\uff1a\u70b9\u300c\u5237\u65b0\u300d', code:'PICTURE'};
        if (m.pictureStale) return {state:'stale', reason:'\u4e0b\u9762\u7684\u56fe\u5c42\u6216\u6548\u679c\u6539\u8fc7\u4e86\uff0c\u70b9\u300c\u5237\u65b0\u300d\u6309\u73b0\u5728\u7684\u753b\u9762' + (m.picture === 'sequence' ? '\u91cd\u65b0\u6e32\u67d3\u6574\u6bb5\u753b\u9762' : '\u91cd\u65b0\u53d6\u4e24\u5f20\u5b9a\u683c'), code:'PICTURE'};   // (R2b: a \u4e1d\u6ed1 instance renders its window again)
        return {state:'ready'};
    }
    // a pasted copy shares the precomp: both layers render the same OUT, editing one would change both
    function shared(c, host) {
        var src = host.source, n = 0, i;
        if (!src) return false;
        for (i = 1; i <= c.numLayers; i++) if (c.layer(i).source && c.layer(i).source.id === src.id && ++n > 1) return true;
        try { for (i = 0; i < src.usedIn.length; i++) if (src.usedIn[i].id !== c.id) return true; } catch (e) {}
        return false;
    }
    // A pasted copy (Ctrl+D, copy-paste) renders the original's OUT: on its first edit it gets its own OUT, MAP, BAND and
    // slices, and its own flash solid (its colour is edited), so editing one never changes the other. The stills never
    // change and stay shared.
    function repoint(comp, fromId, to) { var i, l; if (!comp || !to) return; for (i = 1; i <= comp.numLayers; i++) { l = comp.layer(i); if (l.source && l.source.id === fromId) l.replaceSource(to, false); } }
    function stampId() { return 'Dove_' + (new Date()).getTime().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
    // A new revision of the private comps (OUT, MAP, BAND and the slices, wired to each other) that nothing shows yet. The
    // stills never change and stay shared. Everything it makes is listed in `made` (newest last).
    function copyRevision(m, made) {
        var k = comps(m), a = m.assets, stamp = stampId(), out, map, band, sc = null, sh = null, l, ns;
        out = k.out.duplicate(); made.push(out);
        out.name = stamp + '_OUT'; out.parentFolder = k.folder;
        if (!m.directLight) {
            map = k.map.duplicate(); made.push(map); band = k.band.duplicate(); made.push(band);
            map.name = stamp + '_MAP'; band.name = stamp + '_BAND';
            map.parentFolder = k.folder; band.parentFolder = k.folder;
        }
        if (k.slices && k.shift) {
            sc = k.slices.duplicate(); made.push(sc); sh = k.shift.duplicate(); made.push(sh);
            sc.name = stamp + '_SLICES'; sh.name = stamp + '_SLICESHIFT'; sc.parentFolder = k.folder; sh.parentFolder = k.folder;
            repoint(sh, a.slices.comp, sc); repoint(map, a.slices.comp, sc); repoint(out, a.slices.shift, sh);
        }
        repoint(band, a.map, map); repoint(out, a.map, map); repoint(out, a.band, band);
        // its own flash solid (its colour is edited)
        l = layerNamed(out, 'Dove \u00b7 \u95ea\u767d');
        if (l) { ns = out.layers.addSolid(l.source.mainSource.color, l.source.name, out.width, out.height, out.pixelAspect, out.duration); l.replaceSource(ns.source, false); try { T.adopt(ns, k.folder); } catch (eFolder) {} made.push(ns.source); ns.remove(); }   // (R4) adopted: marked
        return merge(merge({}, a), {stamp:stamp, output:out.id, map:map ? map.id : null, band:band ? band.id : null, extra:(a.extra || []).slice(), slices:sc ? {comp:sc.id, shift:sh.id, n:a.slices.n, seed:a.slices.seed} : null});
    }
    // 2.8.5 (F04): whether writing these parameters adds layers or comps: a part of the map not built yet, the slices, the
    // depth picture, or a pasted copy's own comps. Such a change is made on a new revision.
    function needsRevision(host, m, p, extra) {
        var k = comps(m), ws = weights(p, m), i, n, info = m.assets.slices;
        if (g.DoveFinish51 && g.DoveFinish51.revision(m,k,p)) return true;
        if (shared(host.containingComp, host)) return true;
        if (m.directLight) return false;
        if (wakingGroups(m, p)) return true;
        if (((extra && extra.depth) || p.mapDepth > 0) && !dataId(m, 'depth') && !(m.assets.depth && item(m.assets.depth)) && new File(smallFiles(stillsDir(m)).depth).exists) return true;
        for (i = 0; i < PARTS.length; i++) if (ws[PARTS[i].key] > 0 && !layerNamed(k.map, 'Dove \u00b7 ' + PARTS[i].key)) return true;
        if (p.mapSlices > 0 || p.sliceShift > 0 || info) {
            n = clamp(Math.round(p.sliceCount || 12), 3, 40);
            if (!info || !(item(info.comp) instanceof CompItem) || !(item(info.shift) instanceof CompItem) || info.n !== n || !layerNamed(k.out, 'Dove \u00b7 \u5207\u7247')) return true;
        }
        return false;
    }
    // what a revision made that the old one does not have (new comps of the map's parts, the slices, a depth picture)
    function revisionLeftovers(a0, a1) {
        var out = [], i, had = {};
        for (i = 0; i < (a0.extra || []).length; i++) had['$' + a0.extra[i]] = true;
        for (i = 0; i < (a1.extra || []).length; i++) if (!had['$' + a1.extra[i]]) out.push(item(a1.extra[i]));
        if (a1.slices && (!a0.slices || a1.slices.comp !== a0.slices.comp)) { out.push(item(a1.slices.shift)); out.push(item(a1.slices.comp)); }
        if (a1.depth && a1.depth !== a0.depth) out.push(item(a1.depth));
        return out;
    }
    function removeAll(list) { for (var i = list.length - 1; i >= 0; i--) if (list[i]) try { list[i].remove(); } catch (ignore) {} }
    // The change on a new revision: written into its comps, then the layer is switched to it and its metadata saved (that
    // step journaled), then the old revision's comps go unless something else (a pasted copy) still shows them. Any failure
    // before the switch removes what the revision made: the transition is exactly as it was.
    function revise(host, m, p, extra, master) {
        var c = host.containingComp, a0 = m.assets, made = [], a1, m1, was = host.source, ids, solids, pass, back;
        try {
            a1 = copyRevision(m, made);
            m1 = merge({}, m); m1.assets = a1;
            if (shared(c, host)) m1.uid = a1.stamp;   // a pasted copy becomes a transition of its own
            if (extra && extra.depth) addDepth(host, m1);
            wakeGroups(m1, p);
            inner(host, m1, p);
            if (typeof master === 'number') writeEnvelope(masterProp(m1), m1, master);
        } catch (e) {
            if (a1) removeAll(revisionLeftovers(a0, a1));
            removeAll(made);
            e.rolledBack = true;
            throw e;
        }
        T.journal.begin();
        try {
            host.replaceSource(item(a1.output), false);
            T.journal.note(function () { host.replaceSource(was, false); });
            outer(host, m1);
            T.journal.end();
        } catch (e2) {
            back = T.journal.rollback();
            if (back.failed) { e2.partialMutation = true; e2.message = String(e2.message || e2) + '\uff08\u5207\u6362\u5230\u65b0\u7684\u4e00\u7248\u65f6\u51fa\u9519\uff0c\u6709 ' + back.failed + ' \u5904\u6ca1\u80fd\u6062\u590d\uff1a\u8bf7\u7528 AE \u7684\u64a4\u9500\uff0c\u6216\u5220\u9664\u8fd9\u4e2a\u8f6c\u573a\u540e\u91cd\u65b0\u6dfb\u52a0\uff09'; }
            else { removeAll(revisionLeftovers(a0, a1)); removeAll(made); e2.rolledBack = true; }
            throw e2;
        }
        ids = [a0.output, a0.band, a0.map]; if (a0.slices && (!a1.slices || a0.slices.comp !== a1.slices.comp || a0.slices.shift !== a1.slices.shift)) ids.push(a0.slices.shift, a0.slices.comp);
        try { solids = T.solidsIn([a0.output]); for (pass = 0; pass < 3; pass++) T.removeUnused(ids, CompItem); T.removeUnused(solids, FootageItem); } catch (ignoreOld) {}   // leftovers at worst: \u6e05\u7406 finds them
        m.assets = a1; m.uid = m1.uid;
        if(m1.coverageFlags)m.coverageFlags=m1.coverageFlags;
        if (dormant(m, 15)) {
            if (!m1.textureSlots) delete m.textureSlots;
            if (m1.dormantFx) m.dormantFx = m1.dormantFx;
            else { delete m.dormantFx; delete m.dormantVersion; }
        }
        return m1;
    }
    // R1b (S3b review): an anchored transition (S1: a card at the frozen time indicator) keeps its window around its anchor as
    // build made it (bridge.anchorWindow: the cut strictly inside, the anchor its peak); one without an anchor (2.8.5) around
    // its cut (windowAt). update took windowAt for both, so a length or \u5207\u70b9\u4f4d\u7f6e edit silently re-centred the window, M's plan
    // and P's warp on the cut
    function plainWindow(c, p, m, A, B) {
        if (typeof m.anchor !== 'number') return BR.windowAt(c, p, m.cut, A, B);
        var w;
        // (R2b, R1b review nit 1: the anchor outside shot B now, its out point trimmed before the time indicator, is said as the
        // edit it is, not as the indicator having no picture)
        try { w = BR.anchorWindow(c, p, m.anchor, m.cut, A, B); } catch (e) { if (e && e.code === 'NO_FRAMES') throw fail('\u65f6\u95f4\u6307\u793a\u5668\u6240\u5728\u7684\u4f4d\u7f6e\u5df2\u4e0d\u5728\u8fd9\u4e24\u6bb5\u955c\u5934\u4e0a\uff08\u955c\u5934\u7684\u5165\u70b9\u6216\u51fa\u70b9\u79fb\u8fc7\u4e86\u5b83\uff09\uff1a\u8bf7\u5ef6\u957f\u955c\u5934\uff0c\u6216\u70b9\u300c\u5237\u65b0\u300d', 'NO_FRAMES'); throw e; }
        if (!w) throw fail('\u8fd9\u4e2a\u957f\u5ea6\u653e\u4e0d\u4e0b\u65f6\u95f4\u6307\u793a\u5668\u548c\u5207\u70b9\uff08\u5207\u70b9\u8981\u5728\u7a97\u53e3\u5185\u90e8\uff09\uff1a\u8bf7\u52a0\u957f\u300c\u6548\u679c\u957f\u5ea6\u300d\uff0c\u6216\u6539\u300c\u5207\u70b9\u4f4d\u7f6e\u300d\u3002', 'TOO_SHORT');
        return w;
    }
    // Parameters change in place: the stills do not depend on them, so a new card, a new length, a beat or another curve
    // costs no rendering. Only a moved cut or a changed picture needs new stills (status says so).
    // beat: undefined keeps the timing; null drops it; {t0, t1, peak, ...} a new one (prepare's timing rules)
    // Preserve unrelated hand edits. Only the new, fully linked ordinary
    // rig can take a partial write. Revisions, content analysis and timing
    // changes still go through the normal writer, under the same journal.
    function dialField(p) {
        var key = null, n;
        if (!p) return null;
        for (n in p) if (own(p,n)) {
            if((n==='_matchRot'||n==='_edgeMode')&&own(p,n.slice(1))&&p[n] instanceof Array)continue;
            if (key || typeof p[n] !== 'number' || !isFinite(p[n])) return null;
            key = n;
        }
        return key;
    }
    function masterOnly(host,m,p,es,st,extra){
        // Only the Rust-era native rig, after the ownership and source guards.
        // All intensity expressions in this rig read M dynamically. Rewriting
        // the map and every unrelated expression would also destroy hand edits.
        if(m.build!==BUILD || !(m.rustProgram || m.directLight) || m.engine!=='live' ||
           st.state!=='ready' || !es || es.state!=='linked' || es.pendingSync ||
           !same(es.peak,m.params.master) || m.renderer!==(BR.gpuOff()?'cpu':'gpu') ||
           !host.collapseTransformation || (extra && (extra.analysis!==undefined || extra.depth || extra.depthFailed || extra.similarityMode!==undefined)))return false;
        var c=host.containingComp, k=comps(m), fd=c.frameDuration;
        if(!k.out || c.width!==k.out.width || c.height!==k.out.height || !same(host.inPoint,m.window[0]+fd) || !same(host.outPoint,m.window[1]))return false;
        if(m.solidPair===1 && !fullPair(c,m,host.id,null))return false;
        syncCoverage(host,m,k);
        if(m.stackWindow===2 && (m.stackSingle===1)!==!!(k.protect && p.reveal===1))return false;
        m.params.master=p.master;
        save(host,m);return true;
    }
    // An angle updates the linked rotations and the amount of mirror
    // padding. It must not regenerate position, cadence, progress or colour.
    function lensDial(host,m,p,key,es,st,extra) {
        if((key!=='matchRot'&&key!=='edgeMode')||m.build!==BUILD||m.engine!=='live'||
            (m.preset!=='match'&&m.preset!=='matchleak')||m.adapter||m.directLight||m.currentLight||
            !p.match||p.reveal||dormant(m,8)||st.state!=='ready'||!es||es.state!=='linked'||es.pendingSync||
            !same(es.peak,m.params.master)||m.renderer!==(BR.gpuOff()?'cpu':'gpu')||!host.collapseTransformation||
            (extra&&(extra.analysis!==undefined||extra.depth||extra.depthFailed||extra.similarityMode!==undefined)))return false;
        var c=host.containingComp,k=comps(m),fd=c.frameDuration,other='_'+key;
        if(!k.out||!k.band||c.width!==k.out.width||c.height!==k.out.height||
            !same(host.inPoint,m.window[0]+fd)||!same(host.outPoint,m.window[1])||
            !named(layerNamed(k.out,CONTROL),'M'))return false;
        if(m.solidPair===1&&!fullPair(c,m,host.id,null))return false;
        k.mf='*'+MF;
        syncCoverage(host,m,k);
        if(key==='matchRot')writeMatch(m,k,p,c.width,c.height,true);
        writeMirrors(m,k,p,c.width,c.height);
        if(own(p,key)){m.params[key]=p[key];m.params[other]=p[other];}
        else{delete m.params[key];delete m.params[other];}
        save(host,m);return true;
    }
    function singleDial(host, m, p, key, es, st, extra) {
        if(lensDial(host,m,p,key,es,st,extra))return true;
        if(key==='master' && masterOnly(host,m,p,es,st,extra))return true;
        if (!key || m.build !== BUILD || m.lightResponse !== 2 || m.engine !== 'live' ||
            (m.picture !== 'stills' && !(m.rawSequence && m.running && m.running.mode==='captured')) ||
            m.adapter || m.assets.slices || m.data || m.depth ||
            (m.preset !== 'bright' && m.preset !== 'flash') || m.renderer !== (BR.gpuOff() ? 'cpu' : 'gpu') ||
            st.state !== 'ready' || !es || es.state !== 'linked' || es.pendingSync ||
            !same(es.peak, m.params.master) || !host.collapseTransformation || p.reveal !== 0 ||
            (extra && (extra.analysis !== undefined || extra.depth || extra.depthFailed || extra.similarityMode !== undefined))) return false;
        var c = host.containingComp, fd = c.frameDuration, k = comps(m), out = k.out, layer;
        if (!out || c.width !== out.width || c.height !== out.height ||
            !same(host.inPoint,m.window[0] + fd) || !same(host.outPoint,m.window[1])) return false;
        k.mf = '*' + MF;
        syncCoverage(host,m,k);
        if (m.fixedMatte===1 && !k.protect) return false;
        if (key === 'master') {
            // The managed keys above are M. Each intensity expression
            // already reads it. Do not recreate P, E or G.
        } else if (key === 'bloom') {
            var post = layerNamed(out,'Dove \u00b7 \u540e\u671f');
            if (!post || !named(post,'Dove \u67d4\u5149')) return false;
            writeBloom(m,k,p,c.width,post);
        } else if (key === 'flash' && m.preset === 'flash') {
            layer = layerNamed(out,'Dove \u00b7 \u95ea\u767d');
            if (!layer) return false;
            writeFlashLevel(layer,p,k);
        } else if (key === 'edgeGlow' && m.preset === 'bright' && k.band) {
            layer = layerNamed(out,'Dove \u00b7 \u53d1\u5149');
            if (!layer) return false;
            writeEdgeLevel(layer,m,p,k);
        } else if ((key === 'inLight' || key === 'outLight') && m.preset === 'bright' && p.reflection === 1 && m.screenSides === 1) {
            layer = layerNamed(out,(key === 'inLight' ? 'B' : 'A') + ' \u00b7 \u5b9a\u683c');
            if (!layer) return false;
            mixSide(layer,true,'Math.max(0,Math.min(100,100' + k.mf + '));',p[key],true,m.coverageMix===1);
        } else return false;
        m.params = p;
        save(host,m);
        return true;
    }
    function update(host, p, presetId, presetName, beat, extra) {
        var dial = (!presetId && !presetName && beat === undefined) ? dialField(p) : null;
        var m = metadata(host); if (!m) throw fail('\u8bf7\u9009\u62e9\u4e00\u4e2a\u5fb7\u8299\u8f6c\u573a\u3002', 'NO_TARGET');
        var c = host.containingComp, A = m.aId ? findLayer(c, m.aId) : null, B = findLayer(c, m.bId), st = status(host), w;
        if (st.state === 'broken') throw fail(st.reason, 'BROKEN');
        if (st.code==='FRAMES_MISSING') throw fail(st.reason,st.code);
        var checked=comps(m);inspectSplit(m,checked);stillsThere(checked, m);
        dataThere(m, checked);trace('sources');   // 3.3 S4c
        // 3.3 (S3): M's peak key is the truth of \u4e3b\u5f3a\u5ea6 (edited in AE, it shows in the picture at once): the stored param follows
        // it; a master the panel sends moves the peak (and the mirrors) in this same undo step, on a linked envelope only
        var es = m.envelope ? envelopeState(m) : null, wantMaster = !!(p && own(p, 'master')), master = null;
        if (!es && wantMaster && !masterProp(m)) throw fail(NO_ENVELOPE, 'ENVELOPE_UNAVAILABLE');
        var savedInputs = BR.clean(m.params);
        p = BR.clean(merge(BR.clean(m.params), p || {}));
        if (presetId || beat !== undefined || (extra && (extra.analysis !== undefined || extra.depth))) {
            delete m.importedRange;
        } else if (m.build === 'com.local.dove/2.8.5' && !m.importedRange && m.assets && m.assets.map &&
                JSONX.stringify(importGuide(m,savedInputs)) !== JSONX.stringify(importGuide(m,p))) {
            m.importedRange = {guide:importGuide(m,savedInputs),low:savedInputs.levelsLow,high:savedInputs.levelsHigh};
        }
        if (extra && extra.similarityMode !== undefined) setSimilarityMode(m,p,extra.similarityMode);
        if ((m.directLight || m.currentLight===1) && (!(m.directLight ? directLightSafe(p) : timelineLightSafe(p)) || (presetId && presetId !== 'flash') || (extra && extra.depth)))
            throw fail('\u8fd9\u9879\u8c03\u8282\u9700\u8981\u53d6\u539f\u59cb\u753b\u9762\uff0c\u5df2\u4fdd\u7559\u5f53\u524d\u6548\u679c\u3002','NEEDS_FRAMES');
        if(p.silkStrength>0 && !dataId(m,'motion'))throw fail('请先取得逐帧运动场，原画面已保留。','NEEDS_FRAMES');
        if (m.stills && m.stills.referenceFactor>1 && (p.wriggle>0 || p.edgeGlow>0 || p.mapDepth>0 || p.mapSubject>0))
            throw fail('\u8fd9\u4e2a\u53c2\u6570\u8981\u4f7f\u7528\u5b8c\u6574\u753b\u9762\uff0c\u9700\u8981\u5237\u65b0\u53d6\u5e27\u3002','NEEDS_FRAMES');
        if (m.stills && m.stills.first === m.stills.last && !m.aId && (p.reveal === 1 || p.match > 0 || p.silhouette > 0))
            throw fail('\u6b64\u64cd\u4f5c\u9700\u8981\u4e24\u6bb5\u4e0d\u540c\u7684\u753b\u9762\u3002\u8bf7\u5728\u955c\u5934\u4ea4\u754c\u5904\u65b0\u5efa\u53cc\u955c\u5934\u8f6c\u573a\u3002','NEEDS_PAIR');
        if (es) {
            if (typeof es.peak === 'number' && (!wantMaster || samePeak(p.master, es.peak))) p.master = es.peak;
            else if (wantMaster && es.state !== 'linked') { em(); throw fail(es.state === 'custom' ? CUSTOM_MSG : BROKEN_MSG, es.state === 'custom' ? 'CUSTOM_CURVE' : 'ENVELOPE_UNAVAILABLE'); }   // (R1b, I4: ENGINE_MISSING when the module is not loaded)
            else if (wantMaster) master = p.master;
        }
        if (!B && (p.durationFrames !== m.params.durationFrames || p.peak !== m.params.peak || beat !== undefined)) throw fail('\u5207\u70b9\u540e\u7684\u955c\u5934\u5df2\u5220\u9664\uff0c\u4e0d\u80fd\u518d\u6539\u957f\u5ea6\uff1a\u70b9\u300c\u5237\u65b0\u300d\u6216\u5220\u9664\u8fd9\u4e2a\u8f6c\u573a\u3002', 'NEEDS_REFRESH');
        if (beat !== undefined) {
            w = beat ? BR.timing(c, p, {time:m.cut, aId:m.aId, bId:m.bId}, A, B, beat) : plainWindow(c, p, m, A, B);   // (R1b: a dropped beat goes back to the anchor window)
            m.timing = beat || null;
        } else if (p.durationFrames !== m.params.durationFrames || p.peak !== m.params.peak) {
            w = m.timing && m.timing.synced && typeof m.peak === 'number' && g.DovePeakTime ? BR.beatResize(c, m, p) : plainWindow(c, p, m, A, B);
            if (w.timing) m.timing = w.timing;
            if (w.timing && typeof w.timing.peakPercent === 'number') p.peak = Math.round(clamp(w.timing.peakPercent, 20, 80));
        }
        if (w && m.sideClock) guardClock(m);
        if (w && m.adapter && m.adapter.stream &&
                (w.t0 < m.adapter.stream.first - 0.00001 || w.t1 + c.frameDuration > m.adapter.stream.end + 0.00001))
            throw fail('超出当前镜头的可用画面。请缩短长度或重新获取输入。', 'INSIDE_RANGE');
        if (w && m.adapter && m.adapter.stream && m.adapter.stream.kind==='pairClips' &&
                (m.cut-w.t0 < 2.9*c.frameDuration || w.t1-m.cut < 1.9*c.frameDuration))
            throw fail('双侧运动各需至少三帧。请加长效果，原有调节未改动。','INSIDE_RANGE');
        if (w && m.running && m.running.mode==='captured') {
            if (m.cut-m.running.first<1.9999*c.frameDuration || m.running.end-m.cut<1.9999*c.frameDuration)
                throw fail('切口两侧各需两帧连续画面。请补齐两侧画面。','NEEDS_FRAMES');
            if (w.t0<m.running.first-0.00001 || w.t1+c.frameDuration>m.running.end+0.00001)
                throw fail('扩大窗口需要重新渲染连续画面，原效果已保留。','NEEDS_FRAMES');
        }
        if (w && m.running && (w.t0 < m.running.first - 0.00001 || w.t1 + c.frameDuration > m.running.end + 0.00001))
            throw fail('\u5ef6\u957f\u540e\u8d85\u51fa\u4e86\u4e24\u6bb5\u7d20\u6750\u7684\u53ef\u7528\u753b\u9762\uff0c\u8bf7\u7f29\u77ed\u957f\u5ea6\u6216\u6362\u7528\u6709\u4f59\u91cf\u7684\u955c\u5934\u3002', 'INSIDE_RANGE');
        if (w && m.running && m.running.mode === 'inside' &&
                (m.cut - w.t0 < 2.9*c.frameDuration || w.t1 - m.cut < 1.9*c.frameDuration))
            throw fail('\u955c\u5185\u53d8\u901f\u4e24\u4fa7\u5404\u9700\u81f3\u5c11 3 \u5e27\u3002\u539f\u6548\u679c\u5df2\u4fdd\u7559\uff0c\u8bf7\u52a0\u957f\u6548\u679c\u3002','INSIDE_RANGE');
        if (w && m.rawSequence && (!m.stills || Math.round(w.t0/c.frameDuration)<m.stills.first || Math.round(w.t1/c.frameDuration)>m.stills.last))
            throw fail('扩大窗口需要补齐连续帧，原效果未动。','NEEDS_FRAMES');
        if (w && m.picture === 'sequence' && !m.rawSequence && (!m.data || !m.data.frames ||
                Math.round(w.t0/c.frameDuration) < m.data.frames[0] || Math.round(w.t1/c.frameDuration) > m.data.frames[1])) {
            if (es && es.state !== 'linked') throw fail('\u6269\u5927\u4e1d\u6ed1\u7a97\u53e3\u9700\u8981\u91cd\u65b0\u5206\u6790\uff0c\u8bf7\u5148\u68c0\u67e5\u81ea\u5b9a\u4e49\u66f2\u7ebf\u3002','CUSTOM_CURVE');
            throw fail('\u6269\u5927\u4e1d\u6ed1\u7a97\u53e3\u9700\u8981\u8865\u9f50\u5206\u6790\u5e27\uff0c\u672a\u6539\u52a8\u539f\u6548\u679c\u3002','NEEDS_FRAMES');
        }
        if (w) { p.durationFrames = w.frames; m.window = [w.t0, w.t1]; m.peak = typeof w.peak === 'number' ? w.peak : null; }
        // (S3) a new window moves the plan with it whatever the state (R1b, S3 review I2: a custom curve's keys are left alone,
        // \u6062\u590d\u6bd4\u4f8b\u8054\u52a8 rebuilds on the new plan); linked, the skeleton is rewritten at the peak's value. A peak without two-sided
        // room in the new window is refused here, before anything is written (R1b, S3b review): the old plan never stays on a new window
        if (w && es) {
            var plan2 = envelopePlan(c, m);
            if (!plan2) throw fail('\u4e3b\u5cf0\u8d34\u7740\u7a97\u53e3\u8fb9\u7f18\uff0c\u6ca1\u6709\u4e24\u4fa7\u4f59\u91cf\uff08\u955c\u5934 B \u7684\u51fa\u70b9\u79bb\u65f6\u95f4\u6307\u793a\u5668\u592a\u8fd1\uff09\uff1a\u8bf7\u5ef6\u957f\u955c\u5934\uff0c\u6216\u5220\u9664\u540e\u91cd\u65b0\u6dfb\u52a0\u3002', 'NO_TWO_SIDED_ROOM');
            // R2b (R1b review 4.1): a custom (baked) curve has no key at another peak time (a card in place with a new beat is the
            // one path that moves it): refused here, before anything is written, instead of reading as broken afterwards
            if (es.state === 'custom' && Math.abs(plan2.peak - m.envelope.plan.peak) > 1e-8) throw fail('\u5f53\u524d\u4e3a\u81ea\u5b9a\u4e49\u66f2\u7ebf\uff0c\u4e3b\u5cf0\u65f6\u523b\u8981\u53d8\uff08\u5361\u70b9/\u8282\u62cd\u53d8\u4e86\uff09\uff1a\u5148\u300c\u6062\u590d\u6bd4\u4f8b\u8054\u52a8\u300d\uff0c\u518d\u6539\u5361\u70b9\u3002', 'CUSTOM_CURVE');
            m.envelope.plan = plan2; if (es.state === 'linked' && master === null) master = p.master;
        }
        // a beat window: peak is where the beat sits in it, as a fresh build sets it (\u8c03\u8282 shows it, a later length keeps it)
        if (w && beat && typeof w.peak === 'number' && w.t1 > w.t0) p.peak = Math.round(clamp(100 * (w.peak - w.t0) / (w.t1 - w.t0), 20, 80));
        if (extra && extra.analysis !== undefined) { m.levelsMode = 'auto'; m.analysis = extra.analysis; m.analysed = extra.analysed || null; m.auto = extra.auto || null; }
        if (presetId === 'similar' && m.preset !== presetId) m.similarityControl = 1;
        if (presetId === 'color' && m.preset !== presetId) m.keyColorVersion = 1;
        if (presetId) m.preset = presetId;
        originalRange(m,p);
        if (extra && typeof extra.depthFailed === 'string' && extra.depthFailed) m.depth = {state:'failed', reason:extra.depthFailed};   // 3.3.0 (F11): said by the panel
        // 2.8.5 (F04, Codex's review): an UndoGroup does not undo a change that failed half-way. A change that adds layers or
        // comps is made on a new revision (revise); one that only sets values is journaled and put back on a failure. Only
        // when putting back fails too does the reply say the outcome is unknown.
        var name0 = host.name, renamed = presetName && host.name.indexOf('\u5fb7\u8299 \u00b7 ') === 0 ? '\u5fb7\u8299 \u00b7 ' + presetName : null, back;
        trace('envelope');if (needsRevision(host, m, p, extra)) {
            m = revise(host, m, p, extra, master);
            if (renamed && host.name !== renamed) host.name = renamed;
            return {layer:host, meta:m, holds:[]};
        }
        T.journal.begin();
        try {
            if (renamed && host.name !== renamed) { host.name = renamed; T.journal.note(function () { host.name = name0; }); }
            trace('ownership');
            if (master !== null) writeEnvelope(masterProp(m), m, master, !!(dial==='master' && !w && es && es.state==='linked'));
            trace('keys');
            if (!dial || w || !singleDial(host, m, p, dial, es, st, extra)) {write(host, m, p);trace('rebuild');}
            else trace('dial');
            T.journal.end();
        } catch (e) {
            back = T.journal.rollback();
            if (back.failed) { e.partialMutation = true; e.message = String(e.message || e) + '\uff08\u6539\u5230\u4e00\u534a\u51fa\u9519\uff0c\u6709 ' + back.failed + ' \u5904\u6ca1\u80fd\u6062\u590d\uff1a\u8bf7\u7528 AE \u7684\u64a4\u9500\uff0c\u6216\u70b9\u300c\u5237\u65b0\u300d\uff09'; }
            else e.rolledBack = true;
            throw e;
        }
        return {layer:host, meta:m, holds:[]};
    }
    function remove(host) {
        var m = metadata(host), a = m ? m.assets : {}, ids, i, it, folder = m ? item(a.folder) : null, solids, mark, keep;
        if (!m) { host.remove(); return; }
        ids = [a.output, a.band, a.map].concat(a.extra || []);
        if (a.slices) ids.push(a.slices.shift, a.slices.comp);
        solids = T.solidsIn(ids);
        host.remove();
        // A copy can keep stills or analysis media only in metadata.
        // If the remaining references cannot be read, retain the assets.
        try { keep = T.protectedIds(null, true); } catch (uncertain) { return; }
        for (var pass = 0; pass < 6; pass++) T.removeUnused(ids, CompItem, keep);   // (3.3 S5: an adapter card's effect comps nest up to five deep)
        T.removeUnused([a.stillA, a.stillB, a.smallA, a.smallB, a.depth, a.seq].concat(solids), FootageItem, keep);   // (a.seq: the adapter's window footage, 3.3 S5)
        if (a.data) T.removeUnused([a.data.mask, a.data.dist, a.data.depth, a.data.motion, a.data.sort], FootageItem, keep);   // 3.3 S4c: the data sequences
        // the transition's folder keeps whatever the user put there: only Dove's own leftovers go (named by a stamp, or marked
        // as an asset of this folder), and the folder only when it is empty
        if (folder instanceof FolderItem) {
            for (i = folder.numItems; i >= 1; i--) {
                it = folder.item(i);
                try {
                    if (keep['#' + it.id] || it.usedIn.length !== 0) continue;
                    mark = it instanceof FootageItem && typeof it.comment === 'string' && it.comment.indexOf('DOVE_ASSET_V1|') === 0 ? /"folder":(\d+)/.exec(it.comment) : null;
                    if ((it instanceof CompItem && /^Dove_[a-z0-9]+_(OUT|MAP|BAND|SIMILAR|SLICES|SLICESHIFT)$/.test(it.name)) || (mark && Number(mark[1]) === folder.id)) it.remove();
                } catch (ignore) {}
            }
            try { if (!keep['#' + folder.id] && folder.numItems === 0) folder.remove(); } catch (ignore2) {}
        }
        T.tidySolidsFolder();
    }
    // what the panel shows and edits; stills: where its Node finds the small pictures (\u53d6\u8272, \u91cd\u65b0\u9002\u914d, auto levels, \u6df1\u5ea6\u56fe)
    function info(host) {
        var m = view(host), c = host.containingComp, d = m.stills || {}, dir = stillsDir(m), sm = smallFiles(dir), sf = d.stillFrames || [d.first, d.last];
        // 3.3 R1a: the one rule for the data state (the top-level field and stills.dataState): the analysis pictures are there
        // ('ready'), failed to come in ('failed'), or there are none ('none': a description that imported nothing counts as none)
        var ds = anyData(m) ? 'ready' : ((m.data && m.data.state) || 'none');
        var o = {engine:'live', shakePeak:visualPeak(m), flashPreview:m.directLight === true && m.preset === 'flash' && m.build === BUILD && m.lightResponse === 2, picture:m.rawSequence ? 'frames' : (m.picture || 'stills'), dataState:ds, stills:{dir:dir, directLight:!!m.directLight, a:m.directLight ? '':CAP.frameFile(dir, sf[0]), b:m.directLight ? '':CAP.frameFile(dir, sf[1]), smallA:m.directLight ? '' : sm.a, smallB:m.directLight ? '' : sm.b, depth:m.assets.depth ? sm.depth : '',
            hasDepth:!!m.assets.depth, depthState:m.assets.depth ? 'ready' : ((m.depth && m.depth.state) || 'pending'), depthReason:(m.depth && m.depth.reason) || '',
            small:d.small || smallSize(c.width, c.height), gain:d.gain || 1}, envelope:envelopeState(m)};
        // 3.3 S4c: the analysis pictures (\u4e1d\u6ed1\u6a21\u5f0f): there, failed to come in (and why), or none; a depth sequence is the depth
        o.stills.hasData = anyData(m); o.stills.reused = !!(m.data && m.data.reused === true && o.stills.hasData); o.stills.dataState = ds; o.stills.dataReason = (m.data && m.data.reason) || ''; o.stills.hasMotion = !!dataId(m, 'motion');
        o.stills.running = !!m.running;
        o.stills.captured = !!m.running && m.running.mode==='captured';
        o.stills.singleReference = !!d && d.first === d.last;
        o.stills.referenceFactor = d && d.referenceFactor || 1;
        o.stills.rawAlpha = d.rawAlpha === 'black-v1' ? 'black-v1' : 'straight';
        o.stills.par = c.pixelAspect;
        o.stills.pair = m.aId && sf && sf.length===2 ? [sf[0],sf[1]] : null;
        o.stills.inside = !!m.running && m.running.mode === 'inside';
        o.stills.keepsMotion = o.stills.inside && m.params.keepMotion === 1 && m.params.reflection === 1;
        o.stills.currentLight=m.currentLight===1;
        o.stills.heldPair = !!m.aId && !m.running && !o.stills.currentLight;
        if (dataId(m, 'depth')) { o.stills.hasDepth = true; o.stills.depthState = 'ready'; }
        return o;
    }
    function transitions(c) { var out = [], i, l; for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (isLive(l)) out.push(l); } return out; }

    // ---------- reading the stills (analysis, colour pickers, auto levels) ----------
    // A probe of the frame's shape with the small stills, A before the cut and B from it on: bridge.analyze() and the
    // samplers (jsx/cuts.jsx) read it as they read a composition, and a small PNG costs AE a file read, not a render of
    // the user's layers. src: {transition: layer} or {dir, small} (a capture whose transition is not built yet).
    function importTemp(path) {
        var file = new File(path);
        if (!file.exists) throw fail('\u8f6c\u573a\u56fe\u6ca1\u6709\u51c6\u5907\u597d\uff1a' + file.name + '\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'STILL_MISSING');
        var io = new ImportOptions(file);
        try { io.sequence = false; } catch (ignoreSeq) {}
        var f = app.project.importFile(io);
        f.name = '__Dove_Probe_Still';
        try { f.comment = 'DOVE_ASSET_V1|' + json().stringify({version:1, id:f.id, folder:0}); } catch (ignoreMark) {}
        return f;
    }
    function probe(c, src, cut) {
        var made = [], A, B, size, m, k, pc, a, b, f;
        function done() { for (var i = made.length - 1; i >= 0; i--) try { made[i].remove(); } catch (ignore) {} }
        try {
            if (src.transition) {
                m = metadata(src.transition); k = comps(m); A = k.smallA; B = k.smallB; size = (m.stills && m.stills.small) || smallSize(c.width, c.height);
                if (!A || !B) throw fail('\u8f6c\u573a\u7684\u5b9a\u683c\u753b\u9762\u88ab\u5220\u9664\u4e86\uff0c\u8bf7\u5148\u70b9\u300c\u5237\u65b0\u300d\u3002', 'NEEDS_REFRESH');
            } else {
                f = smallFiles(src.dir); size = src.small || smallSize(c.width, c.height);
                A = importTemp(f.a); made.push(A); B = importTemp(f.b); made.push(B);
            }
            pc = app.project.items.addComp('__Dove_Probe_Stills', size[0], size[1], c.pixelAspect, c.duration, c.frameRate); made.push(pc);
            a = stillLayer(pc, A, 'A'); span(a, 0, cut);
            b = stillLayer(pc, B, 'B'); span(b, cut, c.duration);
        } catch (e) { done(); throw e; }
        return {comp:pc, done:done};
    }
    function lum(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
    // Stretches the map so the whole duration is used: samples the small map and sets the levels.
    function autoLevels(host, fresh) {
        var m = metadata(host), k = comps(m), p = BR.clean(m.params), values = [], times = [0.25, 0.5, 0.75], i, j, t, grid;
        // A pure light on the running picture uses no displacement or map edge.
        // The host requests levels again when the first map consumer is enabled.
        if (currentPicture(m,p) && !p.wriggle && !p.edgeGlow && !p.sliceShift && !m.adapter) return p;
        // R1b (S3 review I6): the stored master follows the peak key, as update keeps it (clean would round the float32 peak; the
        // host runs this right after a build)
        var es = m.envelope ? envelopeState(m) : null; if (es && typeof es.peak === 'number') p.master = es.peak;
        if (originalRange(m,p)) { write(host,m,p); return p; }
        var lv = named(layerNamed(k.map, 'Dove \u00b7 \u5851\u5f62'), 'Dove \u62c9\u4f38');
        setV(lv.property('ADBE Easy Levels2-0003'), 0); setV(lv.property('ADBE Easy Levels2-0004'), 1);
        if (m.similarityControl === 1) mapContrast(lv, 100);
        var specs = [], grids;
        for (i = 0; i < times.length; i++) specs.push([m.window[0] + (m.window[1] - m.window[0]) * times[i], 8, 5]);
        grids = CUTS.sampleSeries(k.map, specs); traceTime('range');
        for (i = 0; i < times.length; i++) {
            grid = grids[i];
            for (j = 0; j < grid.length; j++) values.push(lum(grid[j]));
        }
        values.sort(function (x, y) { return x - y; });
        var lo = values[Math.floor(values.length * 0.04)], hi = values[Math.floor(values.length * 0.96)];
        if (!(hi > lo + 0.02)) { lo = 0; hi = 1; }
        p.levelsLow = Math.round(lo * 1000) / 10; p.levelsHigh = Math.round(Math.max(lo * 100 + 2, hi * 100) * 10) / 10;
        // On a new linked rig, all animation and textures have just been written.
        // Only the map's range and optional solo contrast were neutralised for sampling.
        // Preserve all other values, mirrors and expressions byte for byte.
        if (fresh === true && m.build === BUILD && m.nestedCoverage === 1 && !m.adapter && m.params && !m.importedRange) {
            lv = named(layerNamed(k.map, 'Dove \u00b7 \u5851\u5f62'), 'Dove \u62c9\u4f38');
            setV(lv.property('ADBE Easy Levels2-0003'), p.levelsLow / 100);
            setV(lv.property('ADBE Easy Levels2-0004'), p.levelsHigh / 100);
            if (m.similarityControl === 1) mapContrast(lv, m.soloSimilarity ? p.mapSimilar : 100);
            m.params.levelsLow = p.levelsLow; m.params.levelsHigh = p.levelsHigh;
            save(host, m);
        } else write(host, m, p);
        return p;
    }

    g.DoveLive = {
        splitAdapter:splitAdapter, inspectSplit:inspectSplit, widePlatePair:widePlatePair, needsCapture:needsCapture, guardClock:guardClock, movingPreset:movingPreset, supportsInside:supportsInside, brightMotionReady:brightMotionReady, directLightSafe:directLightSafe, timelineLightSafe:timelineLightSafe, clipStream:clipStream, copyStream:copyStream, pairClips:pairClips,
        version:VERSION, struct:STRUCT, build:build, update:update, write:write, status:status, remove:remove, info:info, shared:shared,
        metadata:metadata, isLive:isLive, transitions:transitions, smallSize:smallSize, matchMargin:matchMargin, weights:weights, similarityMode:similarityMode, comps:comps,
        probe:probe, autoLevels:autoLevels, dataLayer:dataLayer, envelope:envelope, envelopeEdit:envelopeEdit, envelopeText:envelopeText
    };
})($.global.__DoveBoot || $.global);
