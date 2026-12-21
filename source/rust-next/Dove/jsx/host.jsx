/* \u5fb7\u8299 Dove host: one undo step per user gesture, signed requests. ES3.
   Three kinds of Dove layer: the transition (one per cut, picks how B appears), Roto transitions (built around
   the shots' subjects where two shots overlap) and \u53e0\u52a0\u5c42 (adjustment layers on top, any number). All are
   recognised only by the tag in the layer comment.
   2.8.2: a transition is made in two steps. prepare renders the frames of its window (jsx/capture.jsx: with the layers
   above it switched off for \u4ec5 B \u53ca\u4e0b\u65b9) and returns at once; the panel waits until AE has written the files and asks
   for build, which imports them, analyses them (sampling PNG footage costs AE next to nothing) and builds the transition
   on that sequence in one undo step. A card on a cut that already has a 2.8.2 transition changes its look in place
   (no frames needed). hello and status only read: no repair, sweep or relabel ever runs from the requests the panel
   sends on its own. */
(function (g) {
    var bridge = g.DoveBridge, stack = g.DoveStack, roto = g.DoveRoto, codec = g.DoveJSON, cuts = g.DoveCuts, camera = g.DoveCamera, keyframes = g.DoveKeyframes, capture = g.DoveCapture, audio = g.DoveAudio, live = g.DoveLive;
    var V = '3.4.0', MAX_REQUEST = 40000;
    if (!bridge || !live || live.version !== V || !stack || !roto || !codec || !cuts || !camera || !keyframes || !capture || !audio || bridge.version !== V || stack.version !== V || roto.version !== V || cuts.version !== V || camera.version !== V || keyframes.version !== V || capture.version !== V || audio.version !== V) throw Error('\u5fb7\u8299\u5f15\u64ce\u5c1a\u672a\u521d\u59cb\u5316\u3002');
    // Results of the last changes by request id. 2.8.1: kept on $.global, so a panel that reconnects (bootstrap evaluates
    // every module again) can still look up a change whose reply it never got; `since` is when this store began.
    var outcomes = g.DoveOutcomes || (g.DoveOutcomes = {cache:{}, order:[], since:new Date().getTime()}), cache = outcomes.cache, order = outcomes.order, dispatching = false;
    // Keep tombstones for this whole engine session. At the explicit bound refuse new changes;
    // never forget an executed id and accidentally run its delayed duplicate a second time.
    var seen = outcomes.seen || (outcomes.seen = {}), seenOrder = outcomes.seenOrder || (outcomes.seenOrder = []), SEEN_MAX = 100000;
    // 2.8.5 (F03): this engine's session, from AE's start (or this build's first load) until AE quits
    var SESSION = g.DoveSession || (g.DoveSession = 's' + new Date().getTime().toString(36) + Math.floor(Math.random() * 46656).toString(36));
    var SEAL = (0xc104 << 16 | 0x27ca) >>> 0;
    function fnv(s) { var h = 0x811c9dc5, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0; } return h >>> 0; }
    function hex(n) { var s = (n >>> 0).toString(16); while (s.length < 8) s = '0' + s; return s; }
    function signed(req) { return typeof req.sig === 'string' && req.sig === hex(fnv(hex(SEAL) + ':' + req.requestId + ':silk')); }

    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function keys(o) { var out = [], k; for (k in o) if (own(o, k)) out.push(k); return out; }
    function fail(message, code) { var e = Error(message); e.code = code; return e; }
    // A recovery proof reads the complete stores, including jobs belonging to an
    // inactive composition or an earlier project. Do not call outstanding(): it
    // updates batch activity and removes records while it counts frames.
    function recoveryState() {
        function checkedStore(store) {
            if (!store || Object.prototype.toString.call(store) !== '[object Object]') throw fail('The recovery task stores are unavailable.', 'RECOVERY_UNAVAILABLE');
            return store;
        }
        function count(store) { return keys(checkedStore(store)).length; }
        var k;
        if (capture.jobs !== g.DoveCaptureJobs) throw fail('The capture task stores do not match.', 'RECOVERY_UNAVAILABLE');
        var counts = {captureJobs:count(capture.jobs), captureDropped:count(g.DoveCaptureDropped), cameraJobs:count(camera.jobs), rotoJobs:count(roto.jobs), activeMutations:0};
        checkedStore(seen);
        for (k in seen) if (own(seen, k)) {
            if (seen[k] === 'running') counts.activeMutations++;
            else if (seen[k] !== 'done') throw fail('A request state cannot be inspected.', 'RECOVERY_UNAVAILABLE');
        }
        return {schema:33, session:SESSION, mutationRevision:seenOrder.length, counts:counts};
    }
    function comp() { var c = app.project ? app.project.activeItem : null; return c instanceof CompItem ? c : null; }
    function checkedComp(req) {
        var c = comp();
        if (!c) throw fail('\u8bf7\u5148\u6253\u5f00\u4e00\u4e2a\u5408\u6210\u3002', 'NO_COMP');
        if(req.expect&&req.expect.camera&&req.expect.projectKey!==documentEpoch())throw fail('运镜所在的工程已改变。','PROJECT_CHANGED');
        if (req.compId !== undefined && req.compId !== null && req.compId !== c.id) throw fail('\u5408\u6210\u5df2\u5207\u6362\uff0c\u8bf7\u91cd\u65b0\u9009\u62e9\u3002', 'COMP_CHANGED');
        return c;
    }
    // The comp a job's frames were rendered for, whether or not it is open in the viewer now: AE stays free while it writes
    // them, so the user may well look at another comp meanwhile (2.8.2)
    function jobComp(req, job) {
        var c = null;
        try { c = app.project.itemByID(job.compId); } catch (e) { c = null; }
        // (an id alone can match a comp of another project opened meanwhile: the name must still be the one rendered)
        if (!(c instanceof CompItem) || (job.compName && c.name !== job.compName)) throw fail('\u8f6c\u573a\u6240\u5728\u7684\u5408\u6210\u5df2\u88ab\u5220\u9664\u3001\u6539\u540d\u6216\u6362\u4e86\u5de5\u7a0b\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'COMP_CHANGED');
        if (req.compId !== undefined && req.compId !== null && req.compId !== c.id) throw fail('\u5408\u6210\u5df2\u5207\u6362\uff0c\u8bf7\u91cd\u65b0\u9009\u62e9\u3002', 'COMP_CHANGED');
        return c;
    }
    function byId(c, id) { for (var i = 1; i <= c.numLayers; i++) if (c.layer(i).id === id) return c.layer(i); return null; }
    // 2.8.5 (F03, Codex's review): the project a capture was rendered in (its file; an unsaved one has none) and the checks a
    // build makes before it commits anything: an id or a name alone can match something of another project opened meanwhile
    // the one capture slot (2.8.5 F07, review R5): no new batch of frames while AE still owes some
    function drained() {
        var owed = capture.outstanding();
        if (owed.frames > 0) { var e = fail('AE \u8fd8\u5728\u5199\u4e4b\u524d\u8981\u7684\u753b\u9762\uff08\u8fd8\u5dee ' + owed.frames + ' \u5f20\uff09\uff0c\u5199\u5b8c\u624d\u80fd\u5f00\u59cb\u65b0\u7684\u6e32\u67d3\u3002', 'CAPTURE_DRAINING'); e.owed = owed; throw e; }
    }
    function projectKey() { var f = null; try { f = app.project.file; } catch (e) {} return f ? String(f.fsName) : ''; }
    function itemName(id) { try { var it = app.project.itemByID(id); return it ? it.name : null; } catch (e) { return null; } }
    // the comp a Roto or \u8fd0\u955c job made for its frames, still in the open project under its name: the same document even when
    // its file name changed meanwhile (Save As, Increment and Save; 2.8.5 review). Another project opened cannot hold it.
    function sameDocument(job) { return !!(job.renderName && job.assets && job.assets.render && itemName(job.assets.render) === job.renderName); }
    // (3.3 S7, review r2) the names of the project items a \u8fd0\u955c preparation made, recorded with it: an item under another name is
    // another project's (ids repeat from project to project; an untitled project has no path), one that is gone is nothing to touch
    function itemNames(assets) { var out = {}, k; if (assets) for (k in assets) if (own(assets, k) && typeof assets[k] === 'number') out[k] = itemName(assets[k]); return out; }
    function foreignItems(job) { var names = job.names || {}, a = job.assets || {}, k, n; for (k in names) if (own(names, k) && typeof a[k] === 'number') { n = itemName(a[k]); if (n !== null && n !== names[k]) return true; } return false; }
    function ownedItems(job) { if (foreignItems(job)) throw fail('\u8fd9\u6b21\u8fd0\u955c\u51c6\u5907\u7684\u753b\u9762\u9879\u5df2\u7ecf\u4e0d\u662f\u51c6\u5907\u65f6\u7684\u90a3\u4e9b\uff08\u6253\u5f00\u7684\u662f\u53e6\u4e00\u4e2a\u5de5\u7a0b\uff0c\u6216\u5b83\u4eec\u88ab\u6539\u8fc7\u540d\uff09\uff1a\u8fd9\u91cc\u4e0d\u52a8\u5b83\u3002', 'JOB_FOREIGN'); }
    // Read only while sealing an async capture or committing that capture.
    // Never called from status, selected, or the preview polling path.
    function sourceWitness(c, spec, headersOnly) {
        var rows = [], headers = [], direct = '', seen = {}, visited = {}, skip = {}, external = {}, project = app.project;
        var pending = [], externalNames = [], opaque = false, count = 0, i;
        var dormant = [], inspectStyles = !!spec.targets;
        var builtinStyle = /^(dropShadow|innerShadow|outerGlow|innerGlow|bevelEmboss|chromeFX|solidFill|gradientFill|patternFill|frameFX)\/enabled$/;
        var from = spec.start, to = spec.end, hasTypes = typeof PropertyValueType !== 'undefined';
        var groups = ['ADBE Transform Group','ADBE Effect Parade','ADBE Mask Parade','ADBE Marker',
            'ADBE Root Vectors Group','ADBE Text Properties','ADBE Layer Overrides','ADBE Layer Styles',
            'ADBE Camera Options Group','ADBE Light Options Group','ADBE Material Options Group'];
        function field(o, k) {
            try { var v = o[k]; return v === undefined || v === null ? '' : String(v); }
            catch (unsupported) { return '?'; }
        }
        function fields(o, names) {
            var a = [], n;
            for (n=0;n<names.length;n++) a.push(field(o,names[n]));
            return a;
        }
        function raw(v) {
            if (v === null || typeof v !== 'object') return v;
            if (typeof v.length === 'number') return v;
            if (v.vertices !== undefined) return [v.vertices,v.inTangents,v.outTangents,v.closed,
                v.featherSegLocs,v.featherRelSegLocs,v.featherRadii,v.featherInterps,v.featherTensions,v.featherTypes,v.featherRelCornerAngles];
            if (v.text !== undefined) return fields(v,['text','font','fontSize','applyFill','fillColor','applyStroke','strokeColor','strokeWidth','tracking','justification','leading','baselineShift','fauxBold','fauxItalic']);
            if (v.comment !== undefined) return [v.comment,v.duration,v.chapter,v.url,v.frameTarget,v.cuePointName,v.eventCuePoint,v.label,v.getParameters ? v.getParameters() : null];
            opaque = true;
            return String(v);
        }
        function ease(a) { var z=[],n; for(n=0;n<a.length;n++)z.push([a[n].speed,a[n].influence]);return z; }
        function later(l) { if (l && !visited['$'+l.id]) pending.push(l); }
        function references(s, comp) {
            var re = /\b(comp|footage|layer)\s*\(\s*(?:(["'])([^"'\r\n]*)\2|(\d+))\s*\)/g, m, name, n;
            while ((m=re.exec(s))) {
                name=m[3];
                if (m[1]==='layer') {
                    if (m[4]) { n=Number(m[4]);if(n>0 && n<=comp.numLayers)later(comp.layer(n)); }
                    else if (name) { for(n=1;n<=comp.numLayers;n++) if(comp.layer(n).name===name){later(comp.layer(n));break;} }
                } else if (name && !external['$'+name]) { external['$'+name]=1; externalNames.push(name); }
            }
            // Nonliteral references and external expressions cannot be
            // reduced to a single local property graph.
            if (/\b(comp|footage)\s*\(\s*[^"'\s]/.test(s) || /\blayer\s*\(\s*[^"'\d\s]/.test(s)) opaque=true;
        }
        function prop(p, comp, root) {
            if (!p) return;
            var j, n=p.numProperties, a=[p.matchName,p.name,field(p,'enabled')], k, row, expr, v, vt;
            if (root==='ADBE Mask Parade') a.push(field(p,'maskMode'),field(p,'inverted'),field(p,'maskFeatherFalloff'));
            if (n || (typeof PropertyType !== 'undefined' && p.propertyType !== PropertyType.PROPERTY)) {
                a.push(n || 0);rows.push(a);
                // AE creates all ten built-in style groups even when no
                // style has been installed on the layer. Only postpone
                // those explicit placeholders. Always inspect advanced
                // blending, switchable styles and unknown group types.
                if(root==='ADBE Layer Styles' && builtinStyle.test(a[0])) {
                    a.push(field(p,'canSetEnabled'),field(p,'isModified'));
                    if(!inspectStyles && a[2]==='false' && a[4]==='false' && a[5]==='false') {
                        dormant.push([p,comp,n]);
                        return;
                    }
                }
                for(j=1;j<=n;j++)prop(p.property(j),comp,root);
                return;
            }
            vt=p.propertyValueType;
            if (hasTypes && (vt===PropertyValueType.NO_VALUE || vt===PropertyValueType.CUSTOM_VALUE)) {
                a.push(String(vt),p.numKeys||0);rows.push(a);
                if (vt===PropertyValueType.CUSTOM_VALUE) opaque=true;
                return;
            }
            expr=p.canSetExpression===false?'':String(p.expression||'');
            if (expr && p.expressionEnabled!==false) {
                // Expressions can refer to other layers indirectly,
                // including the properties of an inactive style.
                inspectStyles=true;
                references(expr,comp);
            }
            a.push(expr,!!p.expressionEnabled,p.numKeys||0);
            if (hasTypes && vt===PropertyValueType.LAYER_INDEX && !p.numKeys) {
                v=p.valueAtTime(0,true);
                if (v>0 && v<=comp.numLayers) later(comp.layer(v));
            }
            if (p.numKeys) {
                for(k=1;k<=p.numKeys;k++){
                    v=p.keyValue(k);
                    if(hasTypes && vt===PropertyValueType.MARKER){a.push([p.keyTime(k),raw(v)]);continue;}
                    if(hasTypes && vt===PropertyValueType.LAYER_INDEX && v>0 && v<=comp.numLayers)later(comp.layer(v));
                    row=[p.keyTime(k),raw(v),String(p.keyInInterpolationType(k)),String(p.keyOutInterpolationType(k))];
                    if(p.keyInInterpolationType(k)===KeyframeInterpolationType.BEZIER || p.keyOutInterpolationType(k)===KeyframeInterpolationType.BEZIER)
                        row.push(ease(p.keyInTemporalEase(k)),ease(p.keyOutTemporalEase(k)),p.keyTemporalContinuous(k),p.keyTemporalAutoBezier(k));
                    if(p.isSpatial)row.push(p.keyInSpatialTangent(k),p.keyOutSpatialTangent(k),p.keySpatialContinuous(k),p.keySpatialAutoBezier(k),p.keyRoving(k));
                    a.push(row);
                }
            } else {
                // Pre-expression only. Evaluating an arbitrary sampleImage
                // expression here could trigger another full render.
                v=expr ? p.valueAtTime(0,true) : p.value;
                a.push(raw(v));
            }
            rows.push(a);count++;
        }
        function file(source, fallback) {
            if (!source) return;
            var f=source.file || fallback, m;
            rows.push(fields(source,['color','alphaMode','invertAlpha','premulColor','conformFrameRate','fieldSeparationType','highQualityFieldSeparation','loop','removePulldown']));
            if (!f) return;
            m=f.modified;
            rows.push([String(f.fsName),!!f.exists,f.length,m?m.getTime():null]);
        }
        function item(src, top) {
            if (!src || seen['$'+src.id]) return;
            seen['$'+src.id]=1;
            var comp=src instanceof CompItem, j, l, limit=top?spec.cutoff:1, lo=from-src.frameDuration, hi=to+2*src.frameDuration;
            rows.push(['src',src.id,src.name,src.width,src.height,src.pixelAspect,src.duration,src.frameDuration,!!src.useProxy]);
            if (src.useProxy) file(src.proxySource,null);
            if (!comp) {file(src.mainSource,src.file);return;}
            rows.push(fields(src,['bgColor','displayStartTime','motionBlur','shutterAngle','shutterPhase','motionBlurSamplesPerFrame','frameBlending','preserveNestedFrameRate','preserveNestedResolution','renderer']));
            for(j=1;j<=src.numLayers;j++){
                l=src.layer(j);
                if(top && (skip['$'+l.id] || j<limit))continue;
                if(top && l.id!==spec.a && l.id!==spec.b && !l.solo && (l.outPoint<=lo || l.inPoint>=hi))continue;
                if(top) {
                    var ref=l.source;
                    headers.push([l.id,ref?ref.id:null,l.startTime,l.inPoint,l.outPoint,l.stretch,
                        !!l.enabled,!!l.solo,!!l.timeRemapEnabled,ref?!!ref.useProxy:false]);
                    if(headersOnly)continue;
                }
                layer(l);
            }
        }
        function layer(l) {
            if(!l || visited['$'+l.id])return;
            visited['$'+l.id]=1;
            var source=l.source,comp=l.containingComp,j,parent=l.parent,matte=l.trackMatteLayer;
            if (!matte && l.hasTrackMatte && l.index>1)matte=comp.layer(l.index-1);
            rows.push(['layer',l.id,l.name,comp.id,source?source.id:null,l.startTime,l.inPoint,l.outPoint,l.stretch,
                !!l.enabled,!!l.solo,!!l.timeRemapEnabled,parent?parent.id:null,matte?matte.id:null,
                fields(l,['trackMatteType','blendingMode','adjustmentLayer','effectsActive','threeDLayer','motionBlur','collapseTransformation','guideLayer','frameBlendingType','preserveTransparency','quality','samplingQuality'])]);
            if (l.timeRemapEnabled) prop(l.property('ADBE Time Remapping'),comp,'');
            for(j=0;j<groups.length;j++)prop(l.property(groups[j]),comp,groups[j]);
            later(parent);later(matte);item(source,false);
        }
        function flush() {
            var s=codec.stringify(rows);rows=[];
            // Exact comparison. Keep this transient string on the in-memory
            // capture only, never in a reply, layer comment or disk ticket.
            return s;
        }
        try {
            for(i=0;i<spec.skip.length;i++)skip['$'+spec.skip[i]]=true;
            rows.push(fields(project,['bitsPerChannel','workingSpace','linearizeWorkingSpace','linearBlending','expressionEngine']));
            if(spec.targets) {
                // Roto recomputation omits the old instance from the
                // captured image. It still owns the layers being retired.
                var targetLayer;
                for(i=0;i<spec.targets.length;i++) {
                    targetLayer=byId(c,spec.targets[i]);
                    rows.push(['target',targetLayer.id,targetLayer.index,targetLayer.comment,!!targetLayer.locked]);
                    layer(targetLayer);
                }
                // Layer controls on the old reveal point back to A and B.
                // Keep the owned layers separate from these queued references.
                // Serialize each row exactly once and compare both partitions.
                direct=flush();
            } else item(c,true);
            while(pending.length || externalNames.length || (inspectStyles && dormant.length)){
                while(inspectStyles && dormant.length){
                    var style=dormant.pop(),child;
                    for(child=1;child<=style[2];child++)prop(style[0].property(child),style[1],'ADBE Layer Styles');
                }
                while(pending.length)layer(pending.shift());
                if(externalNames.length){
                    var name=externalNames.shift(),v;
                    for(i=1;i<=project.numItems;i++){
                        v=project.item(i);
                        if(v.name===name && (v instanceof CompItem || v instanceof FootageItem)){item(v,false);break;}
                    }
                }
            }
            return {stamp:headersOnly?'':flush(),direct:direct,headers:codec.stringify(headers),count:count,opaque:opaque};
        } catch (badSource) {
            throw fail('\u65e0\u6cd5\u5b8c\u6574\u6838\u5bf9\u53d6\u5e27\u6765\u6e90\u3002\u5df2\u505c\u6b62\u751f\u6210\uff0c\u8bf7\u68c0\u67e5\u56fe\u5c42\u548c\u5f15\u7528\u7d20\u6750\u3002','SOURCE_UNREADABLE');
        }
    }
    function sealSources(c,cut,w,mode,skip,anchor) {
        var A=cut.aId?byId(c,cut.aId):null,B=byId(c,cut.bId);
        if(!B)throw fail('\u627e\u4e0d\u5230\u5207\u70b9\u540e\u7684\u955c\u5934\u3002','NO_SHOT');
        var place=capture.placement(c,cut.time,A,B,mode,skip||[],anchor||null);
        var spec={start:w.t0,end:w.t1,a:cut.aId,b:cut.bId,skip:place.excluded||[],cutoff:place.cutoff||1};
        var liveSource=sourceWitness(c,spec);
        return {predecessorId:place.predecessorId,spec:spec,stamp:liveSource.stamp,headers:liveSource.headers,opaque:liveSource.opaque,revision:app.project.revision,epoch:documentEpoch()};
    }
    function retiringRoto(c,id,ids,saved) {
        var l=byId(c,id),n,next,list=[];
        if(!l || !roto.isReveal(l))throw fail('\u8981\u91cd\u65b0\u8ba1\u7b97\u7684 Roto \u8f6c\u573a\u5df2\u88ab\u5220\u9664\u6216\u66ff\u6362\uff0c\u8bf7\u91cd\u65b0\u9009\u62e9\u3002','TARGET_GONE');
        if(!saved) {
            list.push(id);
            // An old project can already have a missing support layer.
            // Recompute may repair it. A newly lost support layer is a conflict.
            for(n=0;n<ids.length;n++)if(ids[n]!==id && byId(c,ids[n]))list.push(ids[n]);
        } else list=saved.ids;
        for(n=0;n<list.length;n++) {
            l=byId(c,list[n]);
            if(!l)throw fail('\u51c6\u5907\u671f\u95f4\u539f Roto \u7684\u8f85\u52a9\u5c42\u53d1\u751f\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u8ba1\u7b97\u3002','TARGET_GONE');
            if(l.locked)throw fail('\u8bf7\u5148\u89e3\u9501\u539f Roto \u53ca\u5176\u8f85\u52a9\u5c42\u3002','LOCKED_LAYER');
        }
        next=sourceWitness(c,{targets:list,skip:[]});
        if(saved)return {direct:saved.id!==id || saved.direct!==next.direct,linked:saved.stamp!==next.stamp};
        return {id:id,ids:list,direct:next.direct,stamp:next.stamp,opaque:next.opaque};
    }
    function verifySources(job,c,finalCheck,headersOnly) {
        var w=job.witness, current, changed=null, note='';
        if(!w || w.epoch!==documentEpoch())throw fail('\u753b\u9762\u51c6\u5907\u540e\u5de5\u7a0b\u6216\u8def\u5f84\u53d1\u751f\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u53d6\u5e27\u3002','JOB_FOREIGN');
        if(w.retire) {
            changed=retiringRoto(c,job.roto?job.roto.replace:job.replace,null,w.retire);
            if(changed.direct)note='\u539f Roto \u6216\u8f85\u52a9\u5c42\u4e5f\u6709\u624b\u5de5\u8c03\u6574\uff0c\u5df2\u4fdd\u7559\u3002';
        }
        if(job.sources && (!bridge.tools.snapshotMatches(byId(c,job.bId),job.sources[1]) ||
            (job.sources[0] && !bridge.tools.snapshotMatches(byId(c,job.aId),job.sources[0]))))
            throw fail('\u53d6\u5e27\u671f\u95f4\u955c\u5934\u6216\u65f6\u95f4\u91cd\u6620\u5c04\u6709\u53d8\u5316\u3002'+note+'\u8bf7\u91cd\u65b0\u53d6\u5e27\u3002','SHOT_CHANGED');
        // The ordinary build is synchronous. Check direct order, switches,
        // geometry, remap and document now. Always inspect all dependencies
        // immediately before the writer, even when revision did not change.
        // Roto has two separate asynchronous boundaries, both full checks.
        current=sourceWitness(c,w.spec,headersOnly);
        if(current.headers!==w.headers || (!headersOnly && current.stamp!==w.stamp))
            throw fail('\u753b\u9762\u51c6\u5907\u540e\u6765\u6e90\u53d1\u751f\u53d8\u5316\uff0c\u5df2\u4fdd\u7559\u539f\u5de5\u7a0b\u3002'+note+'\u8bf7\u91cd\u65b0\u53d6\u5e27\u3002','SOURCE_CHANGED');
        if(changed && (changed.direct || changed.linked))
            throw fail('\u539f Roto \u6216\u8f85\u52a9\u5c42\u53ca\u5176\u5f15\u7528\u5185\u5bb9\u6709\u53d8\u5316\uff0c\u5df2\u4fdd\u7559\u624b\u5de5\u8c03\u6574\u3002\u8bf7\u91cd\u65b0\u8ba1\u7b97\u3002','TARGET_CHANGED');
        if(!finalCheck && w.opaque && app.project.revision!==w.revision)
            throw fail('\u753b\u9762\u51c6\u5907\u540e\u6765\u6e90\u53d1\u751f\u53d8\u5316\uff0c\u5df2\u4fdd\u7559\u539f\u5de5\u7a0b\u3002\u8bf7\u91cd\u65b0\u53d6\u5e27\u3002','SOURCE_CHANGED');
    }
    function stamp(job, c, A, B) {
        job.session = SESSION; job.project = projectKey();
        job.renderName = job.assets && job.assets.render ? itemName(job.assets.render) : null;
        job.geometry = {w:c.width, h:c.height, fd:c.frameDuration, par:c.pixelAspect};
        job.shots = B ? [A ? {id:A.id, source:A.source ? A.source.id : null, name:A.name} : null, {id:B.id, source:B.source ? B.source.id : null, name:B.name}] : null;
    }
    function sameShot(l, s) { try { return !!(l && s && l.id === s.id && (l.source ? l.source.id : null) === s.source && l.name === s.name); } catch (e) { return false; } }
    function owned(job, c) {
        var why = '', g0 = job.geometry || {}, s = job.shots || [];
        if (job.session !== SESSION) why = 'AE \u7684\u5fb7\u8299\u5f15\u64ce\u91cd\u65b0\u542f\u52a8\u8fc7';
        else if (job.project && job.project !== projectKey() && !sameDocument(job)) why = '\u6253\u5f00\u7684\u5df2\u7ecf\u662f\u53e6\u4e00\u4e2a\u5de5\u7a0b\uff08\u6216\u53e6\u5b58\u4e3a\u4e86\uff09';   // (an untitled one saved meanwhile is the same project)
        else if (c.width !== g0.w || c.height !== g0.h || Math.abs(c.frameDuration - g0.fd) > 1e-9 || Math.abs(c.pixelAspect - g0.par) > 1e-6) why = '\u5408\u6210\u7684\u5c3a\u5bf8\u3001\u5e27\u7387\u6216\u50cf\u7d20\u6bd4\u53d8\u4e86';
        // (3.4) the shot whose out-point is the cut was deleted while AE rendered: said as that, like any deleted target
        else if (!job.explicit && job.edge === 'out' && !byId(c, job.edgeId)) throw fail(GONE_BEFORE, 'TARGET_GONE');
        else if (job.shots && (!sameShot(byId(c, job.bId), s[1]) || (job.aId && !sameShot(byId(c, job.aId), s[0])))) why = '\u5207\u70b9\u4e24\u8fb9\u7684\u955c\u5934\u5df2\u7ecf\u4e0d\u662f\u6e32\u67d3\u65f6\u7684\u90a3\u4e24\u4e2a';
        if (why) throw fail(why + '\uff1a\u8fd9\u6b21\u51c6\u5907\u7684\u753b\u9762\u4e0d\u80fd\u7528\u5728\u8fd9\u91cc\uff0c\u5de5\u7a0b\u6ca1\u6709\u6539\u52a8\u3002\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'JOB_FOREIGN');
    }
    // 3.4: has the edge that defined a located cut moved since its frames were asked for? Null when it has not, else
    // {code, message}. The cut records its edge where it is found (cuts.jsx locateCut): 'in' is shot B's in-point, 'out' the
    // out-point of the upper shot that ends while B underneath runs on (job.edgeId; B's in-point is somewhere else then,
    // and 3.3.0, which asked it for every cut, answered TARGET_MOVED on such a cut with nothing moved). A job without an
    // edge (prepared by an engine before 3.4 in this AE session) is asked the old way. A cut inside a shot has no edge.
    var MOVED_B = '\u955c\u5934 B \u7684\u5165\u70b9\u5728\u6e32\u67d3\u753b\u9762\u65f6\u88ab\u79fb\u52a8\u4e86\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', GONE_BEFORE = '\u5207\u70b9\u524d\u7684\u955c\u5934\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002';
    function edgeChange(c, job) {
        var fd = c.frameDuration, eps = Math.max(0.000001, fd * 0.0001), B = byId(c, job.bId), E, s;
        if (job.explicit || !B) return null;
        if (job.edge !== 'out') return Math.abs(Math.round(B.inPoint / fd) * fd - job.cut) > fd / 2 ? {code:'TARGET_MOVED', message:MOVED_B} : null;
        E = byId(c, job.edgeId);
        if (!E) return {code:'TARGET_GONE', message:GONE_BEFORE};
        if (Math.abs(Math.round(E.outPoint / fd) * fd - job.cut) > fd / 2)
            return {code:'TARGET_MOVED', message:(E.id === job.aId ? '\u955c\u5934 A \u7684\u51fa\u70b9' : '\u5728\u5207\u70b9\u5904\u7ed3\u675f\u7684\u56fe\u5c42\u300c' + E.name + '\u300d\u7684\u51fa\u70b9') + '\u5728\u6e32\u67d3\u753b\u9762\u65f6\u88ab\u79fb\u52a8\u4e86\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002'};
        // B runs under the cut: moved (its picture at the cut is another frame now) or cut short of it
        s = job.sources ? job.sources[1] : null;
        if (s && typeof s.inPoint === 'number' && Math.abs(B.inPoint - s.inPoint) > fd / 2) return {code:'TARGET_MOVED', message:MOVED_B};
        if (!(B.inPoint <= job.cut + fd / 2 + eps && B.outPoint > job.cut + fd / 2 + eps)) return {code:'TARGET_MOVED', message:'\u955c\u5934 B \u5728\u6e32\u67d3\u753b\u9762\u65f6\u88ab\u79fb\u52a8\u4e86\uff0c\u5207\u70b9\u5904\u5df2\u7ecf\u6ca1\u6709\u5b83\u7684\u753b\u9762\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002'};
        return null;
    }
    function legacy(l) { return typeof l.comment === 'string' && l.comment.indexOf('DOVE_ADJUSTMENT') === 0; }
    function isDove(l) { return bridge.isBridge(l) || stack.isFx(l) || roto.isRoto(l) || camera.isCam(l); }
    function isClear(l) { try { return typeof l.comment === 'string' && l.comment.indexOf('DOVE_CLEAR_V1|') === 0; } catch (e) { return false; } }
    // 2.8.3 (B6): a 2.8.2 transition's picture-replacement helper (right under it) stands for its transition
    function doveOf(l) {
        if (isDove(l)) return l;
        if (!isClear(l)) return null;
        var c = l.containingComp, i, x, m;
        for (i = 1; i <= c.numLayers; i++) { x = c.layer(i); m = bridge.metadata(x); if (m && m.assets && m.assets.clear === l.id) return x; }
        return null;
    }
    // 2.8.3 (B3): what the panel knows a Dove layer by: its metadata and switches. An undo in AE, a reopened project or
    // another copy of the panel changes it, and the panel reads the layer again instead of writing its old values back.
    function signature(l) {
        // Project and layer IDs can repeat after reopening the same file.
        // A Save As only changes the resource epoch, not this open document.
        var doc, identity, text, owned;
        try {
            doc = g.DoveRustHost && g.DoveRustHost.documentKey ? g.DoveRustHost.documentKey() : SESSION;
            text = l.comment;
            if (typeof text !== 'string' || typeof l.id !== 'number' || !l.containingComp) throw Error('missing layer identity');
            identity = codec.stringify([doc,l.containingComp.id,l.id,l.source ? l.source.id : null,l.enabled,l.inPoint,l.outPoint,l.name]);
            owned = live.envelopeText(l);
            return hex(fnv(identity + '|' + text.length + ':' + text + '|' + owned));
        } catch (unreadable) {
            throw fail('\u65e0\u6cd5\u5b8c\u6574\u8bfb\u53d6\u56fe\u5c42\u548c\u5173\u952e\u5e27\uff0c\u8bf7\u786e\u8ba4\u5de5\u7a0b\u548c\u56fe\u5c42\u540e\u91cd\u8bd5\u3002','TARGET_UNREADABLE');
        }
    }
    // kind: 'bridge' (transitions only), or any Dove layer when omitted
    function target(req, editable, kind, id) {
        var c = checkedComp(req), want = typeof id === 'number' ? id : req.targetId;
        if (typeof want !== 'number') throw fail('\u8fd8\u6ca1\u6709\u9009\u4e2d\u5fb7\u8299\u56fe\u5c42\u3002', 'NO_TARGET');
        var l = byId(c, want);
        if (!l || !(kind === 'bridge' ? bridge.isBridge(l) : isDove(l))) throw fail(kind === 'bridge' && l && isDove(l) ? '\u8fd9\u4e00\u5c42\u6ca1\u6709\u8fd9\u4e2a\u529f\u80fd\u3002' : '\u8fd9\u4e2a\u5fb7\u8299\u56fe\u5c42\u5df2\u88ab\u5220\u9664\u3002', 'TARGET_GONE');
        if (req.rust && req.rust.identity.uid && live.isLive(l)) {
            var liveMeta=bridge.view(l);
            if(!liveMeta || liveMeta.uid!==req.rust.identity.uid)throw fail('实例已经切换，未写入其他图层。','TARGET_CHANGED');
        }
        if (req.expect && req.expect.camera && req.expect.cameraUid) {
            var expectedCam = camera.isCam(l) && camera.metadata(l);
            if (!expectedCam || expectedCam.uid!==req.expect.cameraUid) throw fail('运镜目标已变化，请重新选择。','TARGET_CHANGED');
        }
        if (editable && l.locked) throw fail('\u8bf7\u5148\u89e3\u9501\u8fd9\u4e2a\u56fe\u5c42\u3002', 'LOCKED_LAYER');
        // 2.8.5 (F03): a change made for the layer as the panel last read it; undone in AE, reopened, pasted over or changed by
        // another panel since, it is read again instead of written over
        if (editable) {
            var currentSignature = signature(l);
            if (typeof req.expectSig === 'string' && req.expectSig && currentSignature !== req.expectSig) throw fail('\u8fd9\u4e00\u5c42\u5728 AE \u91cc\u521a\u88ab\u6539\u8fc7\uff08\u64a4\u9500\u3001\u91cd\u5f00\u5de5\u7a0b\u6216\u590d\u5236\uff09\uff0c\u9762\u677f\u5df2\u91cd\u65b0\u8bfb\u53d6\u5b83\uff1a\u8bf7\u518d\u8c03\u4e00\u6b21\u3002', 'TARGET_CHANGED');
        }
        return l;
    }
    function withUndo(label, work) {
        app.beginUndoGroup(label);
        var value, error = null;
        // the operation's sampling shares one wrapper comp per composition, removed inside this undo step (2.8.1)
        try { value = cuts.batch(work); } catch (e) { error = e; }
        try { app.endUndoGroup(); } catch (endError) { error = error || endError; error.partialMutation = true; }
        if (error) throw error;
        return value;
    }
    function shotSelection(c) {
        var s = c.selectedLayers, m, h0 = s.length === 1 && isClear(s[0]) ? doveOf(s[0]) : null;
        if (h0) s = [h0];   // B6: the helper is its transition, never a shot
        var ids = h0 ? [] : cuts.selection(c);
        // A selected output remains anchored to its original A/B after the playhead moves.
        if (!ids.length && s.length === 1) {
            m = bridge.metadata(s[0]) || roto.metadata(s[0]) || stack.metadata(s[0]);
            // The stored A is kept only while it is still a usable shot: A never blocks (2.7.2).
            if (m && m.bId) { var oldA = m.aId ? byId(c, m.aId) : null; return oldA && cuts.isShot(oldA) ? [oldA.id, m.bId] : [m.bId]; }
            if (isDove(s[0])) return [s[0].id];
        }
        if (!ids.length && s.length > 1) { for (var i = 0; i < s.length; i++) ids.push(s[i].id); }
        return ids;
    }
    // 3.4: the one selected transition, when its cut is the out-point of the upper shot (edge 'out'): its cut as \u5237\u65b0 finds
    // it (bridge.cutFor). shotSelection's [A, B] would answer B's in-point, which is not where this transition is.
    function pinned(c) {
        var s = c.selectedLayers, l = s.length === 1 ? doveOf(s[0]) : null, m, cut = null;
        if (!l || !bridge.isBridge(l)) return null;
        m = bridge.metadata(l);
        if (!m || m.explicit || m.edge !== 'out') return null;
        try { cut = bridge.cutFor(l, m); } catch (ePinned) { cut = null; }
        return cut ? {cut:cut, reason:'', code:''} : null;
    }
    function chosenCut(c) {
        var found = pinned(c) || cuts.locateCut(c, c.time, {selected:shotSelection(c)});
        if (!found.cut) throw fail(found.reason, found.code || 'NO_CUT');
        return found.cut;
    }
    // The topmost transition made for this cut that is switched on and still spans it (2.8.1: one dragged elsewhere is not
    // at this cut, and a card replacing it would rebuild it where it now lies; one switched off is the user's to keep)
    function bridgeAt(c, cut, mode) {
        var fd = c.frameDuration, i, l, m;
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i);
            if (!l.enabled || !(l.inPoint <= cut.time + fd / 2 && cut.time < l.outPoint - fd / 2)) continue;   // before parsing any metadata
            m = bridge.metadata(l);
            if (m && Math.abs(m.cut - cut.time) < fd / 2 && m.bId === cut.bId && (!mode || ((m.scope && m.scope.mode) || 'full')===mode)) return l;
        }
        return null;
    }
    // 2.8.5 (F02): the transitions above a new or redone one at its cut were made on the picture without it: they read stale
    // (a refresh takes it in); nothing else about them changes. A locked one is left alone (AE refuses any change to it;
    // \u68c0\u67e5\u5168\u90e8 still finds it changed).
    function staleAbove(c, l, t) {
        var fd = c.frameDuration, i, x, m, n = 0;
        for (i = l.index - 1; i >= 1; i--) {
            x = c.layer(i);
            if (x.locked || !(x.inPoint <= t + fd / 2 && t < x.outPoint - fd / 2)) continue;
            if (roto.isRoto(x)) { if (roto.markStale && roto.markStale(x)) n++; continue; }
            if (!bridge.isBridge(x)) continue;
            m = bridge.metadata(x); if (!m || m.directLight || m.pictureStale) continue;
            m.pictureStale = 'below'; bridge.save(x, m); n++;
        }
        return n;
    }
    function info(l, extra) { var o = layerInfo(l, extra); o.sig = signature(l); return o; }
    function frameCount(c) { return Math.floor(c.duration / c.frameDuration + 0.0001); }
    function outsideComp(c) {
        // A linked nested viewer can retain the parent's time. The displayed
        // number can look valid even when the active comp is hundreds of frames away.
        var relative = c.time / c.frameDuration;
        return !isFinite(relative) || relative < -0.0001 || Math.round(relative) >= frameCount(c);
    }
    // A camera click and its eventual render may be separated by seconds.
    // Only the original, unambiguous picture at acceptance can start a job.
    function checkCameraClick(c,req,add) {
        var k=req.expect;
        if(!k||!k.camera)return;
        if(!k.projectKey||k.projectKey!==documentEpoch())throw fail('工程已切换，请重新选运镜。','PROJECT_CHANGED');
        if(k.dt!==c.frameDuration && (!(k.dt>0)||Math.abs(k.dt-c.frameDuration)>1e-10))
            throw fail('合成帧率已变化，请重新选运镜。','TARGET_MOVED');
        if(typeof k.time!=='number'||!isFinite(k.time)||Math.abs(k.time-c.time)>1e-7)
            throw fail('指针已移动，请在当前帧重新点卡。','TARGET_MOVED');
        var now=camera.statusInfo(c,{}),target=now.target,rig=now.rig;
        if(!target || target.id!==k.cameraTarget || typeof k.cameraIn!=='number' || typeof k.cameraOut!=='number' || Math.abs(target.inPoint-k.cameraIn)>1e-7 || Math.abs(target.outPoint-k.cameraOut)>1e-7 ||
           target.sourceId!==k.cameraSource || now.camId!==k.cameraSelection ||
           (add ? (!rig||rig.id!==req.rigId||rig.uid!==k.cameraRig) : (!!rig||target.id!==req.targetId)))
            throw fail('镜头、入出点或运镜空间已变化，请重新选运镜。','TARGET_CHANGED');
    }
    function requirePlayhead(c) {
        if (outsideComp(c)) throw fail('\u6307\u9488\u5728\u5f53\u524d\u5408\u6210\u300c' + c.name + '\u300d\u4e4b\u5916\u3002\u8bf7\u70b9\u9009\u8981\u5904\u7406\u7684\u65f6\u95f4\u7ebf\uff0c\u628a\u6307\u9488\u79fb\u5230\u6709\u753b\u9762\u7684\u5e27\u3002','OUTSIDE_COMP');
    }
    function frameOrigin(c) {
        var sf = 0, df = false;
        try { sf = Math.round((c.displayStartTime || 0) / c.frameDuration); } catch (noStartTime) {}
        try { if (typeof c.displayStartFrame === 'number' && isFinite(c.displayStartFrame)) sf = Math.round(c.displayStartFrame); } catch (noStartFrame) {}
        try { df = !!c.dropFrame; } catch (noFormat) {}
        return {startFrame:sf, drop:df};
    }
    // Do not persist a pointer from one layer to another in the project.
    // Undo can revive an earlier build. Remember just the verified rebuilds
    // in this engine. A pasted duplicate or even another selection wins.
    var refreshLinks = [];
    function historyIn(c, create) {
        var i, row;
        for (i = refreshLinks.length - 1; i >= 0; i--) {
            row = refreshLinks[i];
            try {
                if (row.comp === c && row.compId === c.id) return row.pairs;
                if (create && row.comp.id !== row.compId) refreshLinks.splice(i,1);
            } catch (closed) { if (create) refreshLinks.splice(i,1); }
        }
        if (!create) return null;
        row = {comp:c,compId:c.id,pairs:[]};
        refreshLinks.push(row);
        if (refreshLinks.length > 64) refreshLinks.shift();
        return row.pairs;
    }
    function linkRefresh(c, prevId, prevUid, nextId, nextUid) {
        if (!prevUid || !nextUid || nextId === prevId || nextUid === prevUid) return;
        var links = historyIn(c,true);
        links.push({a:{targetId:prevId,uid:prevUid}, b:{targetId:nextId,uid:nextUid}});
        if (links.length > 256) links.shift();
    }
    function restoredLayer(c, req) {
        if (!req.boundUid || c.id !== req.boundComp || c.selectedLayers.length) return null;
        var links = historyIn(c,false), i, h, target, l, m, found = null;
        if (!links) return null;
        // Several Undo/Redo actions can finish before the next panel poll.
        // Walk both directions and decline an ambiguous or mismatched link.
        var pending = [{targetId:req.targetId,uid:req.boundUid}], seen = {}, key, current;
        seen['i'+req.targetId+'|'+req.boundUid] = true;
        while (pending.length) {
            current = pending.pop();
            for (i = links.length - 1; i >= 0; i--) {
                h = links[i];
                if (h.a.targetId === current.targetId && h.a.uid === current.uid) target = h.b;
                else if (h.b.targetId === current.targetId && h.b.uid === current.uid) target = h.a;
                else continue;
                key = 'i'+target.targetId+'|'+target.uid;
                if (own(seen,key)) continue;
                seen[key] = true;
                l = byId(c, target.targetId);
                if (!l) { pending.push(target); continue; }
                if (!live.isLive(l)) return null;
                m = bridge.metadata(l);
                if (!m || m.uid !== target.uid || found) return null;
                found = target;
                pending.push(target);
            }
        }
        return found;
    }
    function layerInfo(l, extra) {
        if (stack.isFx(l)) return fxInfo(l, extra);
        if (roto.isRoto(l)) return rotoInfo(l, extra);
        if (camera.isCam(l)) { var ci = camera.info(l), ck; ci.projectKey=documentEpoch();
            if(ci.rig && ci.rig.id){var cr=byId(l.containingComp,ci.rig.id);if(cr)ci.rig.sig=signature(cr);}  if (extra) for (ck in extra) if (own(extra, ck)) ci[ck] = extra[ck]; return ci; }
        var m = bridge.view(l), st = bridge.status(l), c = l.containingComp, base = m.scope && m.scope.baseId ? byId(c, m.scope.baseId) : null;
        var out = {targetId:l.id, instanceUid:m.uid || null, compId:c.id, name:l.name, mode:'bridge', active:l.enabled, fps:1 / c.frameDuration, width:c.width, height:c.height,
            params:bridge.clean(m.params), preset:m.preset || 'custom', hubV:m.hubV===1 ? 1:0, edgeCover:m.edgeCover||0, cut:m.cut, window:m.window, aName:m.aName, bName:m.bName,
            state:st.state, reason:st.reason || '', code:st.code || '', holds:m.holds || [], analysis:m.analysis || null, auto:m.auto || null, pictureMode:m.pictureMode || 'shot',
            struct:m.struct || 0, legacy:m.struct !== bridge.struct, scope:{mode:(m.scope && m.scope.mode) || 'full', baseName:base ? base.name : ''},
            timing:m.timing || null, peak:typeof m.peak === 'number' ? m.peak : null, stack:stack.stackInfo(c, m.cut)};
        if (live.isLive(l)) {
            if (m.similarityControl === 1) out.soloSimilarity = m.soloSimilarity === true;
            var sim = live.similarityMode(m);
            if (sim) out.similarityMode = sim;
            var li = live.info(l); out.engine = li.engine; out.shakePeak = li.shakePeak; if (li.flashPreview === true && out.stack && out.stack.length===1 && !(m.input && m.input.predecessor)) out.flashPreview = true; out.stills = li.stills; out.envelope = li.envelope; if (typeof li.envelope.peak === 'number') out.params.master = li.envelope.peak; out.picture = li.picture; out.dataState = li.dataState;
            if (typeof m.anchor === 'number') {
                var pf = Math.round((typeof m.peak === 'number' ? m.peak : m.anchor) / c.frameDuration);
                var origin = frameOrigin(c), partlyCovered = false, topShot;
                if (m.aId && out.scope.mode === 'full') try {
                    topShot = cuts.topAt(cuts.shots(c), m.cut + c.frameDuration / 2);
                    partlyCovered = !!topShot && topShot.id !== m.bId;
                } catch (noTop) {}
                out.cue = {startFrame:origin.startFrame, drop:origin.drop, under:partlyCovered, cut:m.aId ? Math.round(m.cut / c.frameDuration) : null, anchor:Math.round(m.anchor / c.frameDuration), peak:pf,
                    beat:m.timing && m.timing.synced ? pf - (m.timing.offsetFrames || 0) : null};
            }
            // 3.3 S5: an adapter card's instance: the writer's parameters ride with the live ones (the panel edits one set)
            if (m.adapter && g.DoveAdapter) { out.adapter = g.DoveAdapter.info(m); var ak; for (ak in m.adapter.params) if (own(m.adapter.params, ak)) out.params[ak] = m.adapter.params[ak]; }
            if (g.DoveFinish51) g.DoveFinish51.present(out);
        }
        if (extra) for (var k in extra) if (own(extra, k)) out[k] = extra[k];
        return out;
    }
    function rotoInfo(l, extra) {
        var m = roto.metadata(l), c = l.containingComp, st = roto.status(l), out, k;
        if (m.role === 'base') {
            out = {targetId:l.id, instanceUid:m.uid || null, compId:c.id, name:l.name, mode:'rotobase', active:l.enabled, fps:1 / c.frameDuration, params:{}, preset:'roto-base',
                cut:m.cut, window:m.window, aName:m.aName, bName:m.bName, state:st.state, reason:st.reason || '', holds:[], analysis:null, auto:null, stack:stack.stackInfo(c, m.cut)};
        } else {
            var p = roto.params(l);
            out = {targetId:l.id, instanceUid:m.uid || null, compId:c.id, name:l.name, mode:'roto', active:l.enabled, fps:1 / c.frameDuration, params:p, preset:'roto-' + p.style,
                cut:m.cut, window:m.window, aName:m.aName, bName:m.bName, state:st.state, reason:st.reason || '', holds:m.holds || [], analysis:null, auto:null,
                stack:stack.stackInfo(c, m.cut), roto:{mode:m.mode, frames:m.frames, info:m.info || null, outDir:m.outDir, picks:m.picks || null, base:m.assets.base || null, backend:(m.info && m.info.backend) || ''}};
        }
        if (extra) for (k in extra) if (own(extra, k)) out[k] = extra[k];
        return out;
    }
    // A \u53e0\u52a0\u5c42: its timing is read from the layer (it may have been moved or trimmed in the timeline).
    function fxInfo(l, extra) {
        var m = stack.metadata(l), c = l.containingComp, p = stack.params(l), st = stack.status(l), at = stack.anchorOf(l, p.peak);
        var cut = cuts.findCut(c, at, {radius:c.frameDuration * 1.5});
        var out = {targetId:l.id, instanceUid:m.uid || null, compId:c.id, name:l.name, mode:'fx', fx:m.type, active:l.enabled, fps:1 / c.frameDuration, params:p,
            preset:'fx-' + m.type, cut:at, window:[l.inPoint, l.outPoint - c.frameDuration], aName:cut ? cut.aName : '', bName:cut ? cut.bName : '',
            state:st.state, reason:st.reason || '', holds:[], analysis:null, auto:null, stack:stack.stackInfo(c, at)};
        if (m.scope) { var boundary=m.scope.boundaryId ? byId(c,m.scope.boundaryId) : null; out.scope={mode:m.scope.mode,baseName:boundary?boundary.name:'',boundaryId:m.scope.boundaryId||null}; }
        if (extra) for (var k in extra) if (own(extra, k)) out[k] = extra[k];
        return out;
    }
    // Auto levels only refines the map's contrast; the transition is complete without it (the map is made of the window's
    // frames now, so sampling it no longer renders the user's layers).
    // auto levels is an extra: when it fails, what it began is undone (2.8.5: it used to leave the map's levels reset)
    function levels(layer, fresh) {
        var lm = bridge.metadata(layer);
        if (lm && lm.preset === 'bright' && lm.levelsMode === 'recipe') return;
        var J = bridge.tools.journal, mine = !J.open(), at;
        if (mine) J.begin();
        at = J.mark();
        try { if (fresh === true && live.isLive(layer)) live.autoLevels(layer, true); else bridge.autoLevels(layer); } catch (e) { J.rollback(at); }
        if (mine) J.end();
    }
    // 2.8.5 (F04): a change of a \u53e0\u52a0\u5c42, a Roto layer, a \u8fd0\u955c layer or a 2.8.2 transition, journaled: on a failure every value
    // it set goes back. These writers also move layers and points directly, so a failure is reported as one to check
    // (unknownOutcome), never as "nothing changed".
    function journaled(work) {
        var J = bridge.tools.journal, v;
        J.begin();
        try { v = work(); J.end(); return v; } catch (e) {
            var back = J.rollback();
            // a refusal (a coded check) before any value was written changed nothing: said as it is (2.8.5 review R2)
            if (back.steps === 0 && e.code && e.code !== 'HOST_REJECTED') throw e;
            e.partialMutation = true; e.message = String(e.message || e) + '\uff08\u5df2\u5c3d\u91cf\u6062\u590d\u6570\u503c\uff0c\u8bf7\u68c0\u67e5\u8fd9\u4e00\u5c42\uff09'; throw e;
        }
    }
    // What describes the shots rather than the look: where the subjects are, the colours they share, the flow's direction.
    // A card that replaces a transition keeps these, including what the user set by hand; the rest is the new card's.
    var SHOT_KEYS = ['winX', 'winY', 'matchAX', 'matchAY', 'matchBX', 'matchBY', 'matchScale', 'matchRot', '_matchRot', 'edgeMode', '_edgeMode', 'bridgeColor', 'lightColor', 'leakColor', 'flowAngle'];
    // 3.3 (S3): a live transition's \u4e3b\u5f3a\u5ea6 is the value of M's peak key (jsx/live.jsx reads it as the truth): a parameter set
    // carried through whole (a card in place, \u91cd\u65b0\u9002\u914d, \u98ce\u683c) must not move it; only the panel's explicit master does
    function withoutMaster(p) { delete p.master; return p; }
    var ENVELOPE_LABELS = {syncEnvelope:'\u540c\u6b65\u5173\u952e\u5e27\u6570\u503c', customEnvelope:'\u8f6c\u4e3a\u81ea\u5b9a\u4e49\u66f2\u7ebf', restoreEnvelope:'\u6062\u590d\u6bd4\u4f8b\u8054\u52a8'};
    // A card on a cut whose 2.8.2 transition is in order: its look changes in place, over the analysis kept with it.
    // beat (2.8.3): a live transition takes a new beat window in place too (its stills do not depend on the window)
    // Explicit texture cards own their recipe. Automatic colour matching
    // used to add unwanted shake-like deformation to a plain flash. The
    // user's overrides and the explicit Adapt command still take precedence.
    function namedLook(id) {
        if (id === 'bright') return bridge.defaults({flow:0, wriggle:0, rgb:0, blur:0, lensCA:0, glow:0, bloom:12, shakeOn:0, levelsLow:20, levelsHigh:80, lightColor:[1,0.98,0.96,1]});
        if (!/^(flash|rgb|wriggle|liquid)$/.test(id)) return null;
        return bridge.defaults({flow:0, wriggle:0, rgb:0, blur:0, lensCA:0, glow:0, bloom:0, shakeOn:0});
    }
    // The ordinary single-shot flash uses the moving composition for the
    // picture. Only its current-frame reference is needed for sampling.
    function oneReference(req, ps, cut) {
        var p = req.params || {};
        return ps.id === 'flash' && req.atCti === true && !cut.aId && !req.pair && !req.adapter &&
            req.picture !== 'sequence' && req.scope !== 'layer' && !p.match && !p.reveal && !p.silhouette &&
            !p.flow && !p.wriggle && !p.edgeGlow && !p.mapSlices && !p.sliceShift && !p.mapDepth && !p.mapSubject;
    }
    // A selected replacement is an edit, never a new search for a cut. Its
    // time range is the actual stored range (incl. beat and subframe origins).
    function selectedReplacement(c,req,mode) {
        expectedAnchor(c,req.expect,{anchor:c.time});
        if(!req.expect || !req.expect.doveId || req.expect.doveId!==req.targetId || req.stack!==false ||
                !req.expectSig || !req.expectUid || req.beat)
            throw fail('请重新选中要替换的德芙转场。','TARGET_CHANGED');
        var l=target(req,true,'bridge'),m=bridge.metadata(l),fd=c.frameDuration,frames,cut;
        if(!m || m.uid!==req.expectUid || !l.enabled || !m.window || !m.params ||
                !live.isLive(l) || !m.bId || !byId(c,m.bId) || (m.aId && !byId(c,m.aId)))
            throw fail('转场已改变或来源缺失，未替换。请检查所选实例。','TARGET_CHANGED');
        if(((m.scope && m.scope.mode)||'full')!==mode)
            throw fail('选中转场的作用范围不同。请切回原范围或叠加一层。','TARGET_MOVED');
        if(req.pair && !m.aId)throw fail(PAIR_MSG,'PAIR_NEEDS_CUT');
        frames=1+Math.round((m.window[1]-m.window[0])/fd);
        if(!isFinite(frames) || frames<4 || frames>120 || frames!==req.frames ||
            Math.abs(l.inPoint-m.window[0]-fd)>0.00001 || Math.abs(l.outPoint-m.window[1])>0.00001)
            throw fail('时间线上转场的范围已变化，保留原窗口。请先检查或刷新。','TARGET_CHANGED');
        cut={time:m.cut,aId:m.aId,bId:m.bId,explicit:!!m.explicit,edge:m.edge,edgeId:m.edgeId};
        if(typeof m.anchor==='number')cut.anchor=m.anchor;
        return {layer:l,cut:cut,timing:m.timing && m.timing.synced ? m.timing : null,
            window:{t0:m.window[0],t1:m.window[1],peak:m.peak,cut:m.cut,frames:frames,explicit:!!m.explicit}};
    }
    function retainEdit(p,old) {
        var keys=['curve','peak','durationFrames','shakeOn','shakePos','shakeRot','shakeAmp','shakeX','shakeY','shakeZ',
            'shakeRx','shakeRy','shakeRz','shakeFreq','shakeSeed','shakeEnv','shakeLoop','shakeIso','shakeMotion'],i;
        for(i=0;i<keys.length;i++)if(own(old,keys[i]))p[keys[i]]=old[keys[i]];
        for(i=0;i<SHOT_KEYS.length;i++)if(own(old,SHOT_KEYS[i]))p[SHOT_KEYS[i]]=old[SHOT_KEYS[i]];
    }
    function replaceWith(l, req, ps, beat) {
        var old = bridge.params(l), lm = bridge.metadata(l), p, k, done, again = null, seq, isLive = live.isLive(l);
        var named = isLive && namedLook(ps.id);
        if (named) p = named;
        else if (lm.analysed) p = merge(bridge.defaults(), lm.analysed);
        else if (isLive) {
            again = analyseLive(l.containingComp, {time:lm.cut, aId:lm.aId, bId:lm.bId, explicit:lm.explicit}, {transition:l}, lm.window);
            p = !again.fallback ? again.params : bridge.defaults();
        } else {
            seq = bridge.tools.item(lm.assets.sequence);
            again = seq instanceof FootageItem ? analyseFrames(l.containingComp, {time:lm.cut, aId:lm.aId, bId:lm.bId, explicit:lm.explicit}, seq, [lm.sequence.first * l.containingComp.frameDuration, lm.sequence.last * l.containingComp.frameDuration], null, lm.sequence.gain || 1, lm.window) : null;
            p = again && !again.fallback ? again.params : bridge.defaults();
        }
        for (k = 0; k < SHOT_KEYS.length; k++) if (own(old, SHOT_KEYS[k])) p[SHOT_KEYS[k]] = old[SHOT_KEYS[k]];
        if (isLive) withoutMaster(p);
        p = merge(p, req.params);
        p.durationFrames = typeof req.frames === 'number' && isFinite(req.frames) ? Math.round(Math.max(4, Math.min(120, req.frames))) : old.durationFrames;
        p.peak = own(req.params || {}, 'peak') ? p.peak : old.peak;
        if (req.replaceSelected) { retainEdit(p,old); withoutMaster(p); }
        done = isLive ? live.update(l, p, ps.id, ps.name, beat || undefined) : bridge.update(l, p, ps.id, ps.name);
        if (again && !again.fallback) { done.meta.analysed = again.analysed; done.meta.analysis = again.summary; done.meta.auto = again.auto; bridge.save(done.layer, done.meta); }
        if (isLive && (ps.id === 'bright' || done.meta.levelsMode === 'recipe')) {
            done.meta.levelsMode = ps.id === 'bright' ? 'recipe' : 'auto';
            bridge.save(done.layer, done.meta);
        }
        levels(done.layer);   // the new look makes a new map
        return done.layer;
    }
    // What the analysis placed automatically, so the panel can go back to it after manual drags.
    function merge(p, style) { var k; if (style) for (k in style) if (own(style, k)) p[k] = style[k]; return p; }
    function preset(req) {
        var p = req.preset || {};
        return {id:typeof p.id === 'string' ? p.id.substring(0, 40) : 'custom', name:typeof p.name === 'string' ? p.name.substring(0, 24) : '\u81ea\u7136\u8854\u63a5'};
    }
    // 3.3 S5: the adapter's cards (jsx/adapter33.jsx): what this engine can build; null when the adapter is not loaded
    function adapterDefinitions() { try { return g.DoveAdapter ? g.DoveAdapter.definitions() : null; } catch (eAdapter) { return null; } }
    function capabilities() {
        var rgb = false, list = app.effects || [], i;
        for (i = 0; i < list.length; i++) if (list[i].matchName === 'Mettle SkyBox Chromatic Aberrat' || list[i].matchName === 'ADBE Channel Blur') { rgb = true; break; }
        return {rgb:rgb};
    }
    // \u5728\u64ad\u653e\u5934\u5904\u8854\u63a5 (2.7.3): a cut at the playhead inside the shot seen there \u2014 for a boundary that lives inside a precomp,
    // or any moment the user chooses. The picture before the cut is the composition's own frame.
    function headCut(c) {
        var top = cuts.topAt(cuts.shots(c), c.time);
        if (!top) throw fail('\u64ad\u653e\u5934\u4e0b\u9762\u6ca1\u6709\u53ef\u4ee5\u8854\u63a5\u7684\u753b\u9762\u3002', 'NO_TARGET');
        return bridge.explicitCut(c, c.time, top);
    }
    function audioHead(c,req){
        // Listening and measuring do not require a picture under the cursor.
        // A previously selected picture must still match its frozen identity.
        var top=cuts.topAt(cuts.shots(c), c.time);
        if(top)return bridge.explicitCut(c,c.time,top);
        if(req.expect && req.expect.bId!==undefined)throw fail('画面已改变，请重新选定音频分析位置。','TARGET_MOVED');
        return {time:c.time,anchor:c.time,aId:null,bId:null};
    }
    function headInfo(c) { try { var top = cuts.topAt(cuts.shots(c), c.time); return top ? {name:top.name, id:top.id, time:c.time} : null; } catch (e) { return null; } }
    // 2.8.1: a card request carries the cut the panel's chip showed (null: it showed none). Another cut here means the
    // selection or the edit changed after the panel last looked, and nothing is added to a place the user did not see.
    function expected(c, want, cut) {
        var same;
        if (want && cut) same = typeof want.time === 'number' && Math.abs(want.time - cut.time) < c.frameDuration / 2 && want.bId === cut.bId;
        else same = !want && !cut;
        if (!same) throw fail(cut ? '\u76ee\u6807\u5df2\u53d8\uff1a\u73b0\u5728\u662f ' + cut.aName + ' \u2192 ' + cut.bName + '\uff0c\u8bf7\u786e\u8ba4\u540e\u518d\u70b9\u3002' : '\u76ee\u6807\u5df2\u53d8\uff1a\u73b0\u5728\u6ca1\u6709\u53ef\u4ee5\u8854\u63a5\u7684\u5207\u70b9\uff0c\u8bf7\u786e\u8ba4\u540e\u518d\u70b9\u3002', 'TARGET_MOVED');
    }
    // 3.3 (deep): a card anchored at the frozen time indicator. The anchor is the peak; the nearest real edit within the
    // window is the cut; a pair card (two pictures) needs one, a single-stream card goes on without (A null, the shot
    // seen at the anchor as B). With \u97f3\u9891\u5361\u70b9 the beat window decides (the user asked for it): the peak is the beat.
    var PAIR_MSG = '\u8fd9\u5f20\u5361\u9700\u8981\u4e24\u6bb5\u955c\u5934\uff1a\u628a\u65f6\u95f4\u6307\u793a\u5668\u653e\u5230\u4e24\u6bb5\u955c\u5934\u4ea4\u754c\u9644\u8fd1\uff08\u6548\u679c\u957f\u5ea6\u4ee5\u5185\uff09\uff0c\u6216\u5728\u300c\u6240\u9009\u56fe\u5c42\u53ca\u4e0b\u65b9\u300d\u4e0b\u9009\u4e2d\u8981\u8854\u63a5\u5230\u7684\u56fe\u5c42\u3002';
    function anchoredCut(c, p, mode, pair, beat) {
        var fd = c.frameDuration, radius = Math.max(0, p.durationFrames - 1) * fd, sel = mode === 'layer' ? shotSelection(c) : [], found, cut, A, B, w;
        // A synced request drops req.frames. Only automatic edit candidates strictly
        // inside its actual window may compete. Explicit pairs still go through timing().
        var span = null;
        if (beat && typeof beat.t0 === 'number' && typeof beat.t1 === 'number' && isFinite(beat.t0) && isFinite(beat.t1)) {
            span = {f0:Math.round(beat.t0 / fd), f1:Math.round(beat.t1 / fd)};
            radius = Math.min(119, Math.max(0, span.f1 - span.f0)) * fd;
        }
        found = cuts.anchorAt(c, c.time, sel, radius, span);
        if (!found.cut) throw fail(found.reason, found.code || 'NO_CUT');
        cut = found.cut; A = cut.aId ? byId(c, cut.aId) : null; B = byId(c, cut.bId);
        if (pair && !cut.aId) throw fail(found.nearby && found.nearby.code === 'AMBIGUOUS' ? found.nearby.reason : PAIR_MSG, 'PAIR_NEEDS_CUT');
        if (beat) return {cut:cut, window:bridge.timing(c, p, cut, A, B, beat)};
        w = bridge.anchorWindow(c, p, cut.anchor, cut.time, A, B);
        if (!w) {
            if (pair) throw fail(PAIR_MSG, 'PAIR_NEEDS_CUT');
            found = cuts.anchorAt(c, c.time, sel, 0);
            if (!found.cut) throw fail(found.reason, found.code || 'NO_CUT');
            cut = found.cut;
            if (cut.aId) throw fail(PAIR_MSG, 'NO_FRAMES');
            w = bridge.anchorWindow(c, p, cut.anchor, cut.time, null, byId(c, cut.bId));
            if (!w) throw fail('\u65f6\u95f4\u6307\u793a\u5668\u524d\u540e\u6ca1\u6709\u53ef\u7528\u753b\u9762\u3002', 'NO_FRAMES');
        }
        return {cut:cut, window:w};
    }
    // (3.4) "moved" means another frame than the panel saw. 3.3.0 compared the raw time with the anchor rounded to the
    // grid: an indicator parked half a frame off the grid (a time of another frame rate) was refused on every click.
    function expectedAnchor(c, want, cut) {
        if(want && want.projectKey && want.projectKey!==documentEpoch())throw fail('当前工程已经改变，请重新选择目标。','PROJECT_CHANGED');
        if (want && own(want,'doveId')) {
            var selected=c.selectedLayers, picked=selected.length===1 ? doveOf(selected[0]) : null;
            if ((picked ? picked.id : null)!==want.doveId)
                throw fail('选中的德芙实例已经改变，请核对调节栏后再点卡。','TARGET_MOVED');
        }
        if (want && typeof want.selection === 'string' && shotSelection(c).join(',') !== want.selection)
            throw fail('\u6240\u9009\u56fe\u5c42\u5df2\u7ecf\u6539\u53d8\uff0c\u8bf7\u786e\u8ba4\u540e\u518d\u70b9\u3002', 'TARGET_MOVED');
        var fd = c.frameDuration, same = !!want && typeof want.time === 'number' && (Math.round(want.time / fd) === Math.round(cut.anchor / fd) || Math.abs(want.time - c.time) < fd / 2);
        if (!same) throw fail('\u76ee\u6807\u5df2\u53d8\uff1a\u65f6\u95f4\u6307\u793a\u5668\u5df2\u7ecf\u79fb\u52a8\uff0c\u8bf7\u786e\u8ba4\u540e\u518d\u70b9\u3002', 'TARGET_MOVED');
    }
    // Small colour grids of the composition just before the cut (A's side) and of B just after it, for the panel's pickers.
    // (a 2.8.2 transition: from its own shot pictures; a 2.8.x one: from its copy of the composition)
    function pack(grid) { var out = [], i, j; for (i = 0; i < grid.length; i++) for (j = 0; j < 3; j++) out.push(Math.round(grid[i][j] * 1000) / 1000); return out; }
    function frames(c, req) {
        var l = target(req, false, 'bridge'), m = bridge.metadata(l), src = {time:m.cut, aId:m.aId, bId:m.bId};
        if (m.directLight) throw fail('\u8bf7\u5237\u65b0\u53d6\u5e27\u540e\u518d\u8bfb\u53d6\u955c\u5934\u3002', 'NEEDS_FRAMES');
        var B = byId(c, src.bId), fd = c.frameDuration;
        if (!B) throw fail('\u627e\u4e0d\u5230\u5207\u70b9\u540e\u7684\u955c\u5934\u3002', 'NO_SHOT');
        var cols = 32, rows = Math.max(12, Math.min(58, Math.round(cols * c.height / c.width)));
        var shots2 = shotPictures(m);
        if (!shots2 && !live.isLive(l) && m.struct === bridge.ownStruct) throw fail('\u8f6c\u573a\u7684\u753b\u9762\u5408\u6210\u88ab\u5220\u9664\u4e86\uff0c\u8bf7\u5148\u70b9\u300c\u5237\u65b0\u300d\u3002', 'NEEDS_REFRESH');
        return withUndo('\u5fb7\u8299 \u00b7 \u53d6\u753b\u9762', function () {
            // a 2.8.2 transition: its own frames (A's comp holds A's last frame, B's holds B's first); 2.8.x: its copy
            var picture = m && m.assets && m.assets.scene ? bridge.tools.item(m.assets.scene) : c, pr = live.isLive(l) ? live.probe(c, {transition:l}, m.cut) : null, ga, gb;
            try {
                if (pr) shots2 = {a:pr.comp, b:pr.comp};   // 2.8.3: the small stills
                ga = cuts.sampleComp(shots2 ? shots2.a : (picture || c), Math.max(0, src.time - fd), cols, rows); gb = cuts.sampleComp(shots2 ? shots2.b : (picture || c), Math.min(B.outPoint - fd, src.time), cols, rows);
            } finally { if (pr) { try { cuts.release(); } catch (eRel) {} pr.done(); } }
            return {cols:cols, rows:rows, aspect:c.width / c.height, a:pack(ga), b:pack(gb)};
        });
    }
    function remapLayer(c, req) {
        var s = c.selectedLayers, i, l;
        for (i = 0; i < s.length; i++) if (s[i].timeRemapEnabled && !isDove(s[i])) return s[i];
        if (typeof req.targetId === 'number') {
            var host = byId(c, req.targetId), m = host ? bridge.metadata(host) : null;
            if (m) { l = byId(c, m.aId); if (l && l.timeRemapEnabled) return l; l = byId(c, m.bId); if (l && l.timeRemapEnabled) return l; }
        }
        return null;
    }
    // Reject impossible manual requests before capture, changing a preset or writing a layer.
    function checkFrames(n, min) {
        if (n === null || typeof n === 'undefined') return;
        if (typeof n !== 'number' || !isFinite(n) || n !== Math.round(n) || n < min || n > 120)
            throw fail((min === 6 ? 'Roto \u6548\u679c' : '\u6548\u679c') + '\u957f\u5ea6\u9700\u8981 ' + min + ' \u5230 120 \u7684\u6574\u6570\u5e27\uff0c\u5df2\u4fdd\u7559\u539f\u8bbe\u7f6e\u3002', 'TIMING_INVALID');
    }
    function clampFrames(n) { return Math.round(Math.max(4, Math.min(120, n))); }
    // \u6548\u679c\u957f\u5ea6 \u00b7 \u81ea\u52a8 (2.8.2): about 0.7 s times the panel's \u8282\u594f, 8 to 48 frames. 2.8.1 took 0.6\u20130.9 s from the motion it
    // measured on the composition, which needs the picture before the window is known: the frames are rendered for the
    // window now, so the length is decided first. (js/panel.js shows the same rule.)
    function autoLength(c, tempo) {
        var k = typeof tempo === 'number' && isFinite(tempo) ? Math.max(0.5, Math.min(2, tempo)) : 1;
        return Math.round(Math.max(8, Math.min(48, 0.7 / c.frameDuration * k)));
    }
    // Optional alpha proof accompanies only this exact raw work order. Losing
    // the proof leaves the normal transparent rendering path in place.
    function stackProof(job,r) {
        if(job.auditAlpha!==1 || !r || r.schema!==1 || r.id!==job.id ||
           r.first!==job.first || r.last!==job.last || r.w!==job.size[0] || r.h!==job.size[1] ||
           typeof r.sha!=='string'||!/^[a-f0-9]{64}$/.test(r.sha)||
           !r.times||!r.bytes||r.bytes.length!==job.last-job.first+1||r.times.length!==r.bytes.length||
           app.project.bitsPerChannel!==8)return null;
        var i,f;
        try {
            for(i=0;i<r.bytes.length;i++){
                f=new File(capture.frameFile(job.dir,job.first+i));
                if(!f.exists||f.alias||f.length!==r.bytes[i]||f.length<64||f.length>335544320||
                   !f.modified||Math.floor(f.modified.getTime()/1000)!==r.times[i])return null;
            }
            return {version:1,id:r.id,first:r.first,last:r.last,sha:r.sha,bytes:r.bytes,times:r.times};
        } catch (uncertain) { return null; }
    }
    function jobReply(c, job, w, cut, extra) {
        var out = {dt:c.frameDuration, job:{id:job.id, sortMap:!!job.sortMap, reference:{scope:job.mode,base:job.baseId||0,a:job.aId||0,b:job.bId||0,boundary:job.plan&&job.plan.boundaryId||0,predecessor:job.plan&&job.plan.predecessorId||0,hidden:job.plan&&job.plan.hidden||[],par:job.par||1,bpc:app.project.bitsPerChannel}, directLight:!!job.directLight, dir:job.dir, first:job.first, last:job.last, fps:job.fps, size:job.size, referenceFactor:job.referenceFactor || 1, mode:job.mode, note:job.note, threeD:job.threeD, hidden:job.hidden, saved:job.saved, small:job.small || null, askedMs:job.askedMs, gain:job.gain || 1, rawAlpha:job.rawAlpha, stills:job.stills !== false, rawSequence:!!job.rawSequence, auditAlpha:job.auditAlpha||0, picture:job.picture || 'stills', stillFrames:job.stillFrames || null},
            cut:cut.time, window:[w.t0, w.t1], peak:typeof w.peak === 'number' ? w.peak : null, anchor:typeof cut.anchor === 'number' ? cut.anchor : null, aName:cut.aName, bName:cut.bName, aId:cut.aId || null, bId:cut.bId, fps:1 / c.frameDuration};
        if (extra) for (var k in extra) if (own(extra, k)) out[k] = extra[k];
        return out;
    }
    // ---------- the analysis, on the window's frames (2.8.2) ----------
    // The frames are PNG footage now, so sampling them costs AE a file read instead of a render of every heavy layer
    // (2.8.1 sampled the composition itself four to six times per card). A temporary comp shows the sequence at its
    // place in time; the analysis reads only the frames the window has.
    function pictureComp(c, footage, t0, gain) {
        var pc = app.project.items.addComp('__Dove_Probe_Picture', c.width, c.height, c.pixelAspect, c.duration, c.frameRate), l;
        try { l = pc.layers.add(footage); l.startTime = t0; l.audioEnabled = false; capture.gain(l, gain); }
        catch (e) { try { pc.remove(); } catch (ignore) {} throw e; }
        return pc;
    }
    // base: the parameters the analysis starts from (the defaults for a new card, the current ones for \u91cd\u65b0\u9002\u914d)
    // curveWin: the transition's window when the frames hold more (after a shortening); the time-remap curve is measured over it
    function analyseFrames(c, cut, footage, span, base, gain, curveWin) {
        var pc = null, out;
        try { pc = pictureComp(c, footage, span[0], gain); var a = bridge.analyze(c, cut, base || bridge.defaults(), pc, span, curveWin); out = {params:a.params, summary:a.summary, analysed:bridge.analysed(a.params, a.remapped), auto:autoOf(a.params)}; }
        catch (e) { out = {params:base || bridge.defaults(), summary:'', analysed:null, auto:null, fallback:true, error:e.message || String(e)}; }   // a picture AE cannot read: the defaults (2.8.1)
        try { cuts.release(); } catch (ignoreRelease) {}
        if (pc) try { pc.remove(); } catch (ignoreRemove) {}
        return out;
    }
    // 2.8.3, the live engine: the analysis reads the panel's small copies of the two stills (A before the cut, B from it
    // on) through a probe comp; a small PNG costs AE a file read. src: {transition} or {dir, small} (a capture).
    function analyseLive(c, cut, src, curveWin, base) {
        var pr = null, out;
        try { pr = live.probe(c, src, cut.time); var a = bridge.analyze(c, cut, base || bridge.defaults(), pr.comp, null, curveWin); out = {params:a.params, summary:a.summary, analysed:bridge.analysed(a.params, a.remapped), auto:autoOf(a.params)}; }
        catch (e) { out = {params:base || bridge.defaults(), summary:'', analysed:null, auto:null, fallback:true, error:e.message || String(e)}; }
        try { cuts.release(); } catch (ignoreRelease) {}
        if (pr) pr.done();
        return out;
    }
    // the keys that make the map: a change of one sets the map's levels again (auto levels, 2.8.3: cheap on the small map)
    var MAP_KEYS = ['mapSimilar', 'mapLuma', 'lumaBright', 'mapColor', 'colorRange', 'mapEdges', 'mapSlices', 'sliceCount', 'mapDepth', 'depthNear', 'smooth', 'organic', 'bridgeColor'];
    function mapChanged(a, b) { for (var i = 0; i < MAP_KEYS.length; i++) if (codec.stringify(a[MAP_KEYS[i]]) !== codec.stringify(b[MAP_KEYS[i]])) return true; return false; }
    // The worker measured the centre on A's exact pre-cut reference.
    // Never override a manual axis, a refresh, or a replacement.
    function aimPortal(an, job, req, id, old) {
        if (id!=='portal' || old || job.refresh || job.replaceId || an.fallback ||
                !an.auto || !an.analysed || !job.small) return;
        var p=req.params||{}, a=req.hub, w=job.small[0], h=job.small[1], x,y;
        if ((own(p,'winShape') && p.winShape!==0) || own(p,'winX') || own(p,'winY')) return;
        if (!a || !a.size || a.size[0]!==w || a.size[1]!==h || !(w>=48 && h>=48 && w<=960 && h<=960) ||
                typeof a.score!=='number' || !(a.score>=0.8 && a.score<=1) ||
                typeof a.rx!=='number' || !(a.rx>=11 && a.rx<=w) || typeof a.ry!=='number' || !(a.ry>=12 && a.ry<=h) ||
                typeof a.x!=='number' || !(a.x>=0 && a.x<w) || typeof a.y!=='number' || !(a.y>=0 && a.y<h)) return;
        x=Math.round((a.x+0.5)*1000/w)/10;
        y=Math.round((a.y+0.5)*1000/h)/10;
        an.params.winX=an.auto.winX=an.analysed.winX=x;
        an.params.winY=an.auto.winY=an.analysed.winY=y;
        an.summary='圆窗已对准前一镜的轮心，可拖动微调。'+an.summary;
        an.usedHub=true;
    }
    function autoOf(p) { var out = {}, keys = ['winX', 'winY', 'matchAX', 'matchAY', 'matchBX', 'matchBY', 'matchScale'], i; for (i = 0; i < keys.length; i++) out[keys[i]] = p[keys[i]]; return out; }
    // a 2.8.2 transition's two shot pictures: A's comp holds its last frame after the cut, B's holds its first before it
    function shotPictures(m) {
        var a = m && m.assets ? bridge.tools.item(m.assets.shotA) : null, b = m && m.assets ? bridge.tools.item(m.assets.shotB) : null;
        return m && m.struct === bridge.ownStruct && a instanceof CompItem && b instanceof CompItem ? {a:a, b:b} : null;
    }

    // 3.3 (S6, Q5): what the 3.x structure route (gone in S6) left in a project. Its writers marked their layers' comments
    // (DOVE_NATIVE_V32| the main layer, whose metadata lists the clones and the output comp it owns; DOVE_NATIVE_CLEAR32| its
    // picture-replacement helper; DOVE_NATIVE_AUX32| its exposure solid) and their project items' (DOVE_SOURCE32| the clones,
    // wrappers and frozen footage; DOVE_SUBJECT_ANALYSIS33| / DOVE_ANALYSIS_BASELINE33| / DOVE_RESOURCE_CARRIER33| the subject
    // task's). The output comps (Dove_<uid>_output_<n>) and the writers' sub-comps ('<parent comp> / <part>') carry no mark:
    // an output comp is known by its name and the marked items it is built on (its layers' sources, through nested comps),
    // a sub-comp by the ' / ' namespace of an identified comp. The subject task's imported analysis sequences ('Dove <generation>
    // <kind>', no mark, their ids only in the main layer's metadata) are known by their files in Dove's own frames root, its
    // neutral-background solid by the marked analysis comp that shows it (S6 review r3). Never by a name alone; an item a layer
    // outside the residue still uses stays (usedIn). hello counts it within a budget of layer reads (it must stay quick); \u6e05\u7406 deletes it.
    var RESIDUE_LAYER_MARKS = ['DOVE_NATIVE_V32|', 'DOVE_NATIVE_CLEAR32|', 'DOVE_NATIVE_AUX32|'];
    var RESIDUE_ITEM_MARKS = ['DOVE_SOURCE32|', 'DOVE_SUBJECT_ANALYSIS33|', 'DOVE_ANALYSIS_BASELINE33|', 'DOVE_RESOURCE_CARRIER33|'];
    function markedWith(text, marks) { var i; if (typeof text !== 'string') return false; for (i = 0; i < marks.length; i++) if (text.indexOf(marks[i]) === 0) return true; return false; }
    function residue32(remove, budget) {
        var layers = [], layerIds = {}, cand = {}, res = {}, found = [], reads = 0, active = comp(), i, it, pass, changed;
        // an item the writers made: one carrying their mark, or named Dove_<uid>_\u2026 (the output comp, native.jsx:47, carried no mark)
        function writerMade(x) { try { return markedWith(x.comment, RESIDUE_ITEM_MARKS) || /^Dove_/.test(x.name); } catch (eItem) { return false; } }
        // (S6 review r1) an id a main layer's metadata names is a candidate only when it resolves to an item the writers made, never
        // on the id alone: AE numbers every item anew when a project is imported into another, and a pasted layer keeps its comment
        // as it was, so a stale id may now be the user's own comp or footage (unused, \u6e05\u7406 would otherwise take it)
        function claim(v) { var x = typeof v === 'number' ? bridge.tools.item(v) : null; if (x && writerMade(x)) cand['$' + x.id] = true; }
        function claimAll(a) { var k; if (a && typeof a.length === 'number') for (k = 0; k < a.length; k++) claim(a[k]); }
        function solid(x) { try { return x instanceof FootageItem && !!(x.mainSource && x.mainSource.color); } catch (e) { return false; } }
        // (S6 review r3, F1) the subject task (subject-task33.jsx importSequence / imported) imported its analysis PNG sequences with no
        // mark, named 'Dove <generation> <kind>' (a space: not a Dove_ name), their ids only in the main layer's m.subject under keys
        // ending in Id (footages.<kind>Id, analysisCaptureFootageId, resourceCarriers.footageId, mediaFiles[].itemId; under streams[] /
        // depth for the style-guidance kind). Such an id is a candidate only as footage whose file lies in Dove's own frames root
        // (capture.root(): the task wrote everything under <root>/<generation>/), never by the id or the name alone: a footage of the
        // user's own that a stale id may now point at lives elsewhere. unused() still decides.
        var framesRoot = null;
        function lower(p) { return String(p).replace(/\\/g, '/').toLowerCase(); }
        function framesOf(x) {
            var f;
            if (framesRoot === null) { try { framesRoot = lower(capture.root().path).replace(/\/+$/, '') + '/'; } catch (eRoot) { framesRoot = ''; } }
            try { f = x instanceof FootageItem && x.mainSource ? x.mainSource.file : null; return !!(framesRoot && f && lower(f.fsName).indexOf(framesRoot) === 0); } catch (eFile) { return false; }
        }
        function claimFrames(v) { var x = typeof v === 'number' ? bridge.tools.item(v) : null; if (x && framesOf(x)) cand['$' + x.id] = true; }
        function subjectIds(o, depth) { var k; if (!o || typeof o !== 'object' || depth > 6) return; for (k in o) if (own(o, k)) { if (/Id$/.test(k)) claimFrames(o[k]); else if (typeof o[k] === 'object') subjectIds(o[k], depth + 1); } }
        // (S6 review r3, F1) the subject task's analysis comp (DOVE_SUBJECT_ANALYSIS33|) shows a neutral-background solid it made without
        // a mark: the solids a marked analysis comp's layers show are candidates by that structure, as a marked layer's own solid is
        function analysisSolids(c) { var n, s; for (n = 1; n <= c.numLayers && reads < budget; n++) { reads++; try { s = c.layer(n).source; if (solid(s)) cand['$' + s.id] = true; } catch (ignoreSolid) {} } }
        // (1) the marked layers, the open comp first (the user's instances are there), with the ids a main layer's metadata owns
        function scan(c) {
            var k, x, text, m, cn, rd;
            for (k = 1; k <= c.numLayers && reads < budget; k++) {
                reads++;
                x = c.layer(k);
                try { text = x.comment; } catch (eComment) { continue; }
                if (!markedWith(text, RESIDUE_LAYER_MARKS)) continue;
                layers.push(x); layerIds['$' + x.id] = true;
                // the marked layer's own source needs no id: its solid (the exposure solid, an adjustment card's), the output comp or
                // the clone a main layer shows (a pasted layer brings its source along, under a new id its metadata does not know)
                try { if (solid(x.source) || writerMade(x.source)) cand['$' + x.source.id] = true; } catch (ignoreSource) {}
                if (text.indexOf(RESIDUE_LAYER_MARKS[0]) !== 0) continue;
                try {
                    m = codec.parse(text.substring(RESIDUE_LAYER_MARKS[0].length));
                    // the metadata is this layer's own only when it says so (native.jsx identity() asked the same before trusting any
                    // of it): a layer pasted from another project, or imported with one, names ids that are not this project's
                    if (m.owner !== x.id || m.compId !== c.id) continue;
                    cn = m.continuous || {}; rd = m.render || {};
                    claim(cn.inputA); claim(cn.inputB); claim(cn.output); claimAll(cn.inputItems); claimAll(cn.renderItems); claimAll(rd.ownedItems);
                    subjectIds(m.subject, 0);
                } catch (ignoreMeta) {}
            }
        }
        if (active) scan(active);
        for (i = 1; i <= app.project.numItems && reads < budget; i++) { it = app.project.item(i); if (it instanceof CompItem && it !== active) scan(it); }
        // (2) the marked items, and the solids a marked analysis comp shows
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i);
            try {
                if (!(it instanceof CompItem || it instanceof FootageItem) || !markedWith(it.comment, RESIDUE_ITEM_MARKS)) continue;
                claim(it.id);
                if (it instanceof CompItem && it.comment.indexOf(RESIDUE_ITEM_MARKS[1]) === 0) analysisSolids(it);
            } catch (ignoreItem) {}
        }
        // nothing but residue uses it: every layer using it is a marked one or sits in an identified comp
        function unused(x) {
            var u = x.usedIn, k, c2, n, y;
            for (k = 0; k < u.length; k++) {
                c2 = u[k];
                if (res['$' + c2.id]) continue;
                for (n = 1; n <= c2.numLayers; n++) {
                    if (reads++ >= budget) return false;
                    y = c2.layer(n);
                    try { if (y.source && y.source.id === x.id && !layerIds['$' + y.id]) return false; } catch (eSource) { return false; }
                }
            }
            return true;
        }
        // an unmarked comp built on marked or identified items (its layers' sources, through nested comps)
        function builtOn(c, depth, visited) {
            var n, y, s;
            if (depth > 8 || visited['$' + c.id]) return false;
            visited['$' + c.id] = true;
            for (n = 1; n <= c.numLayers; n++) {
                if (reads++ >= budget) return false;
                y = c.layer(n);
                try { s = y.source; } catch (eLayerSource) { continue; }
                if (!s) continue;
                if (cand['$' + s.id] || res['$' + s.id]) return true;
                if (s instanceof CompItem && builtOn(s, depth + 1, visited)) return true;
            }
            return false;
        }
        function namespaced(c) { var k; for (k = 0; k < found.length; k++) if (found[k] instanceof CompItem && c.name.indexOf(found[k].name + ' / ') === 0) return true; return false; }
        // (3) pass by pass: what the last pass identified frees what only it used
        for (pass = 0; pass < 8; pass++) {
            changed = false;
            for (i = 1; i <= app.project.numItems; i++) {
                it = app.project.item(i);
                try {
                    if (!(it instanceof CompItem || it instanceof FootageItem) || res['$' + it.id]) continue;
                    if (!(cand['$' + it.id] || (it instanceof CompItem && ((/^Dove_[A-Za-z0-9-]+_output_[0-9]+$/.test(it.name) && builtOn(it, 0, {})) || namespaced(it))))) continue;
                    if (!unused(it)) continue;
                    res['$' + it.id] = true; found.push(it); changed = true;
                } catch (ignorePass) {}
            }
            if (!changed) break;
        }
        if (remove) {
            for (i = 0; i < layers.length; i++) try { if (layers[i].locked) layers[i].locked = false; layers[i].remove(); } catch (ignoreLayer) {}
            for (i = 0; i < found.length; i++) try { found[i].remove(); } catch (ignoreFound) {}
        }
        return {layers:layers.length, items:found.length};
    }
    // Other Dove builds in this AE's one script engine (2.8.3): their own registries, or one on the shared globals (2.8.2
    // and Codex's copies). They no longer meet this build's requests; the panel only mentions them once.
    // 2.8.3 (B7): Dove comps no layer uses any more (a transition deleted in AE itself; the user's saved project had a
    // 51-layer copy of the edit among them, which slows every save). Counted on connect so the panel can offer \u6e05\u7406.
    // (S6 review r3) an unused comp carrying a 3.x item mark is residue32's (it counts every unused marked item): not counted twice.
    function orphans() {
        // (3.3 R4) the same rules and protect set as \u6e05\u7406's sweep (bridge.collectOrphans), under a read budget; the 3.x structure route's marked items stay with residue32
        try { return bridge.orphanCount(function (it) { return markedWith(it.comment, RESIDUE_ITEM_MARKS); }); } catch (e) { return 0; }
    }
    // 3.3 (S6, Q5): what the 3.x structure route left, counted within hello's budget of layer reads (fewer past it, never more).
    // hello.orphans adds it to the pre-comps nothing uses; hello.residue keeps its layers apart (they still render: the panel says so)
    function residueCount() { try { return residue32(false, 5000); } catch (eResidue) { return {layers:0, items:0}; } }
    function otherDoves() {
        var out = [], all = $.global.__DoveBuilds, k;
        if (all) for (k in all) if (own(all, k) && all[k] !== g) out.push(k);
        try { if ($.global.DoveCEP21 && $.global.DoveCEP21 !== g.DoveCEP21) out.push('shared'); } catch (e) {}
        return out;
    }
    // One requested composition frame. Preserve the preview resolution, CTI, project and undo stack.
    // A bounded read of the exact composition before applying the preset.
    // No layer toggles, resolution changes, work area changes or temporary project items.
    // Read-only metadata. No display correction is baked into AE or the stored PNG.
    function frameDisplayProfile(){
        var p=app.project,b=Number(p.bitsPerChannel),space=null,linear=null,blend=null,gamma=null,engine='',platform='';
        try{if(typeof p.workingSpace==='string')space=p.workingSpace;}catch(noSpace){}
        try{if(typeof p.linearizeWorkingSpace==='boolean')linear=p.linearizeWorkingSpace;}catch(noLinear){}
        try{if(typeof p.linearBlending==='boolean')blend=p.linearBlending;}catch(noBlend){}
        try{if(typeof p.workingGamma==='number'&&isFinite(p.workingGamma))gamma=p.workingGamma;}catch(noGamma){}
        try{if(typeof p.colorEngine==='string')engine=p.colorEngine;}catch(noEngine){}
        try{platform=String(Folder.fs||'');}catch(noPlatform){}
        return {source:'saveFrameToPng',bpc:b,gain:b===32?10:1,space:space,linear:linear,blendGamma:blend,
            gamma:gamma,engine:engine,ocio:/ocio|opencolorio/i.test(engine+' '+space),ae:String(app.version||''),platform:platform};
    }
    function beforeFrames(req){
        var c=checkedComp(req), factor=c.resolutionFactor, list=req.frames, count=list && list.length, fd=c.frameDuration, files=[],i,r,f,where,seen={};
        if(!req.rust || !req.expect || !req.expect.projectKey || !req.factor || req.factor[0]!==factor[0] || req.factor[1]!==factor[1] ||
           !count || count>24 || count%1!==0)throw fail('查看范围已变化，请重新点卡。','TARGET_MOVED');
        expectedAnchor(c,req.expect,{anchor:c.time});
        var pixels=Math.ceil(c.width/factor[0])*Math.ceil(c.height/factor[1]);
        if(pixels*count*(app.project.bitsPerChannel/2)>100663296)throw fail('对照帧超过预览上限。','PREVIEW_LIMIT');
        for(i=0;i<count;i++){
            r=list[i];
            if(!r || typeof r.frame!=='number' || r.frame%1!==0 || r.frame<0 || r.frame>=frameCount(c) ||
                !/^[a-f0-9]{32}$/.test(r.token) || !/^[a-f0-9]{32}$/.test(r.group) || r.token===r.group ||
                seen['t'+r.token] || seen['f'+r.frame])throw fail('应用前画面请求无效。','BAD_REQUEST');
            seen['t'+r.token]=1;seen['f'+r.frame]=1;
            where=capture.tempTicket('DoveView',r.group);
            if(!where)throw fail('不能确认应用前画面目录归属。','PREVIEW_IO');
            f=new File(where.fsName+'/peak-'+r.token+'.png');
            if(f.exists || f.alias)throw fail('应用前画面文件已被占用。','PREVIEW_IO');
            files.push(f);
        }
        for(i=0;i<count;i++)c.saveFrameToPng(list[i].frame*fd,files[i]);
        return {count:count,projectKey:documentEpoch(),compId:c.id,displayProfile:frameDisplayProfile()};
    }
    // All the identity, ticket, and range checks still run. A current
    // single-source flash needs just its authored clock, without rebuilding
    // the complete inspector or enumerating the stack on every frame.
    function previewClock(l,c) {
        var m=live.isLive(l) && bridge.view(l), w=m && m.window;
        if (m && m.engine==='live' && m.build==='com.local.dove.rust/3.4.0' &&
            m.directLight===true && m.preset==='flash' && m.lightResponse===2 &&
            !m.adapter && !m.aId && m.input && !m.input.predecessor &&
            typeof m.anchor==='number' && isFinite(m.anchor) &&
            (m.peak==null || (typeof m.peak==='number' && isFinite(m.peak))) &&
            w && w.length===2 && typeof w[0]==='number' && typeof w[1]==='number' &&
            isFinite(w[0]) && isFinite(w[1]) && w[0]<w[1]) {
            mark('previewClock');
            return {cue:{peak:Math.round((typeof m.peak==='number'?m.peak:m.anchor)/c.frameDuration)},
                window:w,peak:m.peak,cut:m.cut};
        }
        var full=layerInfo(l);mark('layerInfo');return full;
    }
    function previewPeak(req) {
        var l=target(req,false), c=l.containingComp, token=req.token;mark('target');
        if (typeof token!=='string' || !/^[a-f0-9]{32}$/.test(token)) throw fail('\u5b9e\u5e27\u8bf7\u6c42\u65e0\u6548\u3002','BAD_REQUEST');
        if (!req.expectSig || signature(l)!==req.expectSig) throw fail('\u5f53\u524d\u5b9e\u4f8b\u5df2\u53d8\u5316\uff0c\u8bf7\u8bfb\u53d6\u540e\u518d\u67e5\u770b\u5b9e\u5e27\u3002','TARGET_CHANGED');
        // Preview offsets are local to the user-visible peak. No seek in
        // the timeline, no temporary work area and no second script.
        var step = typeof req.step === 'undefined' ? 0 : req.step;
        if (typeof step !== 'number' || !isFinite(step) || Math.round(step) !== step || Math.abs(step)>2400)
            throw fail('\u5b9e\u5e27\u504f\u79fb\u65e0\u6548\u3002','BAD_REQUEST');
        var pooled = typeof req.group !== 'undefined', group = pooled ? req.group : token;
        if (pooled && (typeof group !== 'string' || group === token || !/^[a-f0-9]{32}$/.test(group))) {
            throw fail('\u5b9e\u5e27\u8bf7\u6c42\u65e0\u6548\u3002','BAD_REQUEST');
        }
        var where = capture.tempTicket('DoveView', group), f;
        if (!where) throw fail('\u65e0\u6cd5\u627e\u5230\u672c\u6b21\u9884\u89c8\u76ee\u5f55\u3002\u8bf7\u6838\u5bf9 AE \u4e0e\u9762\u677f\u7684\u4e34\u65f6\u76ee\u5f55\u3002','PREVIEW_IO');
        f = new File(where.fsName + (pooled ? '/peak-' + token + '.png' : '/peak.png'));
        if (f.exists || f.alias) throw fail('\u5b9e\u5e27\u4e34\u65f6\u6587\u4ef6\u5df2\u5b58\u5728\uff0c\u8bf7\u91cd\u65b0\u67e5\u770b\u3002','PREVIEW_IO');
        mark('ticket');
        var d=previewClock(l,c), fd=c.frameDuration, t=d.cue && typeof d.cue.peak==='number' ? d.cue.peak * fd : (typeof d.peak==='number'?d.peak:d.cut);
        if (typeof t!=='number' || !isFinite(t)) t=(l.inPoint + l.outPoint - fd)/2;
        var min=Math.max(0,Math.ceil(l.inPoint/fd-0.0001));
        var max=Math.min(Math.ceil(c.duration/fd-0.0001),Math.ceil(l.outPoint/fd-0.0001))-1;
        var peak=Math.min(max,Math.max(min,Math.round(t/fd)));
        var frame=Math.min(max,Math.max(min,peak+step));
        if(typeof req.requestedFrame!=='undefined'){
            // The effect layer omits the two neutral boundary frames. The loop includes the complete authored window.
            if(d.window && d.window.length===2 && isFinite(d.window[0]) && isFinite(d.window[1])){
                min=Math.max(0,Math.round(d.window[0]/fd));max=Math.min(frameCount(c)-1,Math.round(d.window[1]/fd));
            }
            frame=req.requestedFrame;
            if(typeof frame!=='number'||!isFinite(frame)||frame%1!==0||frame<min||frame>max)throw fail('超出当前实例的帧窗。','NO_FRAMES');
        }
        if (frame<0 || frame*fd>=c.duration || min>max) throw fail('\u5f53\u524d\u56fe\u5c42\u6ca1\u6709\u53ef\u770b\u7684\u5b9e\u5e27\u3002','NO_FRAMES');
        c.saveFrameToPng(frame*fd,f);mark('frameWrite');
        var reply={targetId:l.id,compId:c.id,frame:frame,display:frameOrigin(c).startFrame+frame,active:l.enabled,
            peak:peak,minFrame:min,maxFrame:max,displayProfile:frameDisplayProfile()};
        if (pooled) { reply.token=token; reply.group=group; }
        return reply;
    }
    function scriptAccess() {
        var key='Pref_SCRIPTING_FILE_NETWORK_SECURITY', sections=['Main Pref Section v2','Main Pref Section'], i, n;
        for (i=0; i<sections.length; i++) {
            try {
                if (app.preferences.havePref && !app.preferences.havePref(sections[i],key)) continue;
                n = app.preferences.getPrefAsLong(sections[i],key);
                if (n === 0 || n === 1) return n === 1;
            } catch (ignorePref) {}
        }
        return null;
    }
    // A preview can authorize only the same items, in this same open document,
    // for one short-lived operation. Never delete a rendered legacy layer.
    var cleanReview = null;
    function cleanReviewable(req) {
        var now = new Date().getTime(), dry = req.dryRun===true;
        capture.settle(true);
        var state = recoveryState().counts;
        if (state.cameraJobs || state.rotoJobs || state.captureJobs || state.captureDropped ||
            state.activeMutations>1 || app.project.renderQueue && app.project.renderQueue.rendering) {
            cleanReview=null;
            throw fail('素材正在处理，写完后再检查清理范围。','CLEAN_PENDING');
        }
        var current = documentEpoch(), scene=comp(), assets=bridge.cleanItems(), files=capture.clean(true);
        var data = codec.stringify([current,scene ? scene.id : null,assets,files.root,files.drafts,files.bytes]);
        if (dry) {
            cleanReview={state:data,at:now,token:hex(fnv(data))+'-'+now.toString(36)};
            files.confirm=cleanReview.token;files.items=assets.length;files.residue={layers:0,items:0};
            delete files.drafts; return files;
        }
        var old = cleanReview; cleanReview=null;
        if (!old || !req.confirm || req.confirm!==old.token || now<old.at || now-old.at>12000 || data!==old.state)
            throw fail('工程或可清理的内容有变化，请重新检查。','CLEAN_CHANGED');
        var removed=0;
        if (assets.length) removed=withUndo('德芙 · 清理未使用素材',function () {return bridge.cleanItems(assets);});
        files=capture.clean(false,files.drafts);
        files.items=removed;files.residue={layers:0,items:0};delete files.drafts;
        return files;
    }
    function documentEpoch(){return g.DoveRustHost ? g.DoveRustHost.epoch() : SESSION;}
    function run(req) {
        var c, l, p, ps, m, cut, w, job, skip, residue;
        switch (req.action) {
        case 'hello':
            // 2.8.2: connecting only reads. The renderer repair and the leftovers sweep scanned every comp of the project here
            // (a heavy project took long enough for the panel to say "not connected"); they run from \u68c0\u67e5\u5168\u90e8 / \u6e05\u7406 now.
            if (typeof req.compat === 'boolean') bridge.gpu.avoid = req.compat;
            residue = residueCount();
            return {projectKey:documentEpoch(),rustAbi:g.DoveRustHost?10001:0,version:bridge.version, build:g.DoveBuild || '', content:g.DoveContent || '', root:g.DoveExtensionRoot || '', scriptAccess:scriptAccess(), session:SESSION, others:otherDoves(), orphans:orphans() + residue.layers + residue.items, residue:residue, protocol:2, hostVersion:app.version, definitions:bridge.definitions, defaults:bridge.defaults(), capabilities:capabilities(), fx:stack.definitions(), adapters:adapterDefinitions(),
                renderer:{software:bridge.gpuOff(), compat:bridge.gpu.avoid, repaired:0},
                roto:{definitions:roto.definitions, defaults:roto.defaults(), styles:roto.styles},
                camera:{version:camera.version, moves:camera.moveDefinitions, rig:camera.rigDefinitions, types:camera.types, moveDefaults:camera.moveDefaults(), rigDefaults:camera.rigDefaults()},
                capture:{root:capture.root().path, saved:capture.root().saved}, commands:{mutations:keys(MUTATIONS), reads:keys(READS)}};
        case 'beforeFrames': return beforeFrames(req);
        case 'previewPeak': return previewPeak(req);
        case 'status':
            // only looks: nothing is rebuilt, relabelled, refitted or swept on the request the mouse triggers
            c = comp();
            if (!c) return {compId:null,projectKey:documentEpoch()};
            var watch = null; try { watch = bridge.tendOutputs(c).counts; } catch (ignoreWatch) {}
            var sel = c.selectedLayers, dove = null, old = null;
            var sel0 = sel.length === 1 ? doveOf(sel[0]) : null;
            if (sel0) dove = sel0.id;
            if (sel.length === 1 && legacy(sel[0])) old = sel[0].id;
            var picked = shotSelection(c), located, pickedForCut=picked;
            if (req.anchorPreview===true && cuts.anchorAt) {
                // Full-frame cards use the edit near the cursor even if an
                // unrelated source layer was selected before reopening.
                pickedForCut=req.scope==='layer' ? picked : [];
                var count=(typeof req.frames==='number' && req.frames>=4 && req.frames<=120) ? req.frames :
                    Math.max(8,Math.min(48,Math.round(0.7/c.frameDuration*(Number(req.tempo)||1))));
                located=cuts.anchorAt(c,c.time,pickedForCut,(count-1)*c.frameDuration);
                cut=located.cut && located.cut.aId ? located.cut : null;
            } else {located=pinned(c) || cuts.locateCut(c,c.time,{selected:picked});cut=located.cut;}
            // the panel asks whether the layer it is editing still exists (it may have been deleted in AE)
            var alive = null;
            if (typeof req.targetId === 'number') { var tl = byId(c, req.targetId); alive = !!(tl && isDove(tl)); }
            var here = cut ? bridgeAt(c, cut) : null, hereMeta = here ? bridge.metadata(here) : null, hereState = here ? bridge.status(here,true) : null, ca = null, cb = null;
            if (cut) { ca = cut.aId ? byId(c, cut.aId) : null; cb = byId(c, cut.bId); }
            return {projectKey:documentEpoch(),frameDuration:c.frameDuration,width:c.width,height:c.height,bpc:app.project.bitsPerChannel,displayProfile:frameDisplayProfile(),factor:c.resolutionFactor,compId:c.id, compName:c.name, time:c.time, fps:1 / c.frameDuration, origin:frameOrigin(c), frameCount:frameCount(c), outside:outsideComp(c), selection:picked.join(','), doveId:dove, legacyId:old, targetAlive:alive, targetSig:alive && req.boundComp===c.id ? signature(tl) : null, restored:alive === false ? restoredLayer(c, req) : null,
                cut:cut ? {time:cut.time, aId:cut.aId, bId:cut.bId, aName:cut.aName, bName:cut.bName, existingId:here ? here.id : null,
                    existing:here ? {struct:hereMeta.struct || 0, state:hereState.state, code:hereState.code || '', mode:(hereMeta.scope && hereMeta.scope.mode) || 'full'} : null,
                    aAboveB:!!(ca && cb && ca.index < cb.index), threeD:!!(cb && cb.threeDLayer),
                    source:pickedForCut.length ? 'selection' : 'playhead'} : null, cutReason:located.reason || '', cutCode:located.code || '',
                head:req.head === true ? headInfo(c) : null, watch:watch};   // the shot under the playhead: only for \u5728\u64ad\u653e\u5934\u5904\u8854\u63a5
        case 'read':
            return info(target(req, false));
        case 'selected':
            // 2.8.3 (B2/B3): what the panel polls while it has the user's attention: the Dove layer selected in AE and the
            // signature of the one it is editing. No cut search, no walk over the transitions.
            c = comp();
            if (!c) return {compId:null};
            var sl = c.selectedLayers, sd = sl.length === 1 ? doveOf(sl[0]) : null, bl = typeof req.targetId === 'number' ? byId(c, req.targetId) : null;
            return {projectKey:documentEpoch(),frame:Math.round(c.time/c.frameDuration),compId:c.id, doveId:sd ? sd.id : null, anySelection:sl.length > 0, sig:bl && isDove(bl) ? signature(bl) : null};
        case 'purge':
            // Since AE 24.3 ALL_CACHES includes on-disk files. A missing or
            // ambiguous RAM-only enum must never widen the requested scope.
            var allMemory = req.target==='all', inUse = null, which, ver, load;
            if (!allMemory && req.target!=='image') throw fail('请重新选择清理范围。','PURGE_SCOPE');
            if (!req.projectKey || req.projectKey!==documentEpoch()) throw fail('工程已切换，请重新确认。','PROJECT_CHANGED');
            if (allMemory && req.confirmMemory!=='undo-loss') throw fail('清理全部内存会清空撤销记录，请先确认。','PURGE_CONFIRM');
            load = recoveryState().counts;
            if (load.cameraJobs || load.rotoJobs || load.captureJobs || load.captureDropped || load.activeMutations!==1 ||
                !app.project || !app.project.renderQueue || app.project.renderQueue.rendering!==false) {
                throw fail('AE 正在处理任务，内存缓存已保留。','PURGE_PENDING');
            }
            if (!allMemory) which=PurgeTarget.IMAGE_CACHES;
            else {
                ver=/^([0-9]+)\.([0-9]+)(?:[.x]|$)/.exec(String(app.version || ''));
                if (!ver || Number(ver[1])<22) throw fail('无法确认 AE 的内存清理范围，已取消。','PURGE_UNSUPPORTED');
                if (Number(ver[1])<24 || (Number(ver[1])===24 && Number(ver[2])<3)) which=PurgeTarget.ALL_CACHES;
                else {
                    try { which=PurgeTarget.ALL_MEMORY_CACHES; } catch (noMemoryEnum) {}
                    if (which===PurgeTarget.ALL_CACHES) which=null;
                }
            }
            if (typeof which==='undefined' || which===null) throw fail('当前 AE 无法保证只清理内存，已取消。','PURGE_UNSUPPORTED');
            app.purge(which);
            try { inUse=app.memoryInUse; } catch (ignoreMem) {}
            return {purged:req.target,memoryInUse:inUse};
        case 'captureState':
            // 2.8.5 (F07): the frames AE still owes (only looks)
            return capture.outstanding();
        case 'recoveryState':
            return recoveryState();
        case 'outcome':
            // 2.8.1: the result kept for a change, by its request id; asking never runs the change itself. 2.8.5 (F05): what is
            // known when it is not kept: only a change this session never received may be sent again
            var kept = typeof req.of === 'string' && own(cache, '$' + req.of) ? cache['$' + req.of] : null, was = typeof req.of === 'string' && own(seen, '$' + req.of) ? seen['$' + req.of] : null;
            if (kept) { var receipt=codec.parse(kept.output), receiptState='committed'; if(!receipt.ok){if(receipt.unknownOutcome)receiptState='partial';else if(receipt.rolledBack)receiptState='failedRestored';else receiptState='failed';}return {done:true,state:receiptState,reply:receipt,session:SESSION,since:outcomes.since,mutationRevision:seenOrder.length}; }
            if (was) return {done:false, state:was === 'running' ? 'inProgress' : 'evicted', evicted:was !== 'running', unknown:true, session:SESSION, since:outcomes.since, mutationRevision:seenOrder.length};
            if (typeof req.session === 'string' && req.session !== SESSION) return {done:false, state:'sessionChanged', unknown:true, session:SESSION, since:outcomes.since, mutationRevision:seenOrder.length};
            if (outcomes.truncated && !(typeof req.sentAt === 'number' && req.sentAt > outcomes.truncated)) return {done:false, state:'unknown', unknown:true, session:SESSION, since:outcomes.since, mutationRevision:seenOrder.length};
            return {done:false, state:'neverReceived', session:SESSION, since:outcomes.since, mutationRevision:seenOrder.length};
        case 'keyframeInspect':
            return keyframes.inspect(checkedComp(req));
        case 'keyframeCopy':
            return keyframes.copy(checkedComp(req), req);
        case 'keyframeBake':
            c = checkedComp(req);
            return withUndo('\u5fb7\u8299 \u00b7 \u70d8\u7119\u5173\u952e\u5e27', function () { return keyframes.bake(c, req); });
        case 'keyframeRestore':
            c = checkedComp(req);
            return withUndo('\u5fb7\u8299 \u00b7 \u6062\u590d\u5173\u952e\u5e27', function () { return keyframes.restore(c, req); });
        case 'keyframeApply':
            c = checkedComp(req);
            return withUndo('\u5fb7\u8299 \u00b7 \u5173\u952e\u5e27\u66f2\u7ebf', function () { return keyframes.apply(c, req); });
        case 'keyframeRemove':
            c = checkedComp(req);
            return withUndo('\u5fb7\u8299 \u00b7 \u79fb\u9664\u5173\u952e\u5e27\u66f2\u7ebf', function () { return keyframes.remove(c, req); });
        case 'prepare':
            // Step 1 of a card (or of \u5237\u65b0 / \u5347\u7ea7): the frames of the window, rendered to PNG; the reply comes at once and
            // the panel waits for the files. A card on a cut whose 2.8.2 transition is in order changes its look in place
            // instead (done:true, nothing rendered). Shift-click (stack) adds another transition over what is there.
            c = checkedComp(req); ps = preset(req);
            checkFrames(req.frames, 4);
            var audioWitness = req.audioProof || (req.beat && req.beat.synced) ?
                audio.consume(c,req,documentEpoch(),SESSION) : null;
            var mode = req.scope === 'layer' ? 'layer' : 'full', prev = null, here2 = null, st2, pm = null, anchor = null, beat = req.beat && req.beat.synced === true ? req.beat : null, inPlace;
            if (typeof req.refreshId === 'number') {
                prev = target(req, true, 'bridge', req.refreshId); pm = bridge.metadata(prev);
                if (live.isLive(prev)) live.guardClock(pm);
                if (live.isLive(prev) && live.envelope(prev).state === 'custom')
                    throw fail('\u5237\u65b0\u9700\u8981\u91cd\u5efa\u4e3b\u5f3a\u5ea6\u66f2\u7ebf\uff0c\u5df2\u4fdd\u7559\u4f60\u7684\u624b\u52a8\u8c03\u6574\u3002\u8bf7\u5148\u6062\u590d\u6bd4\u4f8b\u8054\u52a8\u6216\u65b0\u53e0\u52a0\u4e00\u5c42\u3002','CUSTOM_CURVE');
                cut = bridge.cutFor(prev, pm);
                if (typeof pm.anchor === 'number') cut.anchor = pm.anchor;   // R1b (S3b review): an anchored card (S1) keeps its anchor through a refresh
                if (req.scope !== 'layer' && req.scope !== 'full') mode = (pm.scope && pm.scope.mode) || 'full';
                p = bridge.clean(merge(bridge.params(prev), req.params || {}));
                if (typeof req.frames === 'number' && isFinite(req.frames)) p.durationFrames = clampFrames(req.frames);
                // a transition timed to a beat keeps its beat while its cut stays where it was, a new length included
                var keep = !beat && pm.timing && pm.timing.synced && typeof pm.peak === 'number' && Math.abs(pm.cut - cut.time) < c.frameDuration / 2;
                if (keep && typeof req.frames === 'number') { w = bridge.beatResize(c, pm, p); beat = w.timing; }
                else {
                    if (keep) beat = pm.timing;
                    // R1b (S3b review): no beat and an anchor: the window around the anchor as build made it; only when the cut moved too
                    // far for it (null, or the anchor outside the shots: the CUT_MOVED refresh redoes the card at the new cut) the anchor
                    // goes and the cut decides, as before
                    if (!beat && typeof cut.anchor === 'number') {
                        try { w = bridge.anchorWindow(c, p, cut.anchor, cut.time, cut.aId ? byId(c, cut.aId) : null, byId(c, cut.bId)); } catch (eAnchor) { if (eAnchor.code !== 'NO_FRAMES') throw eAnchor; w = null; }
                        if (!w) delete cut.anchor;
                    }
                    if (!w) w = bridge.timing(c, p, cut, cut.aId ? byId(c, cut.aId) : null, byId(c, cut.bId), beat);
                }
                skip = [prev.id]; var oc = bridge.tools.clearOf(prev, pm); if (oc) skip.push(oc.id);   // only its own helper (a copy shares the id)
                anchor = prev.id;   // redone in its place: what is stacked above it stays above
            } else {
                p = merge(bridge.defaults(), req.params);
                var rustWindow = g.DoveRustHost ? g.DoveRustHost.checkPlan(c,req) : null;
                if(rustWindow)p.durationFrames=rustWindow.frames;
                else p.durationFrames = typeof req.frames === 'number' && isFinite(req.frames) ? clampFrames(req.frames) : autoLength(c, req.tempo);
                if (req.atCti === true && req.replaceSelected===true) {
                    var change=selectedReplacement(c,req,mode);
                    here2=change.layer; cut=change.cut; w=change.window; beat=change.timing;
                } else if (req.atCti === true) {
                    requirePlayhead(c);
                    var anchored = anchoredCut(c, p, mode, req.pair === true, beat);
                    cut = anchored.cut; w = anchored.window;
                    // Old file readers still support a constant M at an edge.
                    // Fresh Rust commands require the actual target inside the
                    // chosen shot, not only inside the parent composition.
                    if(req.rust && !beat && typeof cut.anchor==='number'){
                        var headFrame=Math.round(cut.anchor/c.frameDuration);
                        var needFirst=Math.round(w.t0/c.frameDuration)+1-headFrame;
                        var needLast=headFrame-Math.round(w.t1/c.frameDuration)+1;
                        if (needFirst>0 || needLast>0)
                            throw fail(needFirst>0 ? '峰值前缺 '+needFirst+' 帧。请向后移动指针或补足前一段画面。' : '峰值后缺 '+needLast+' 帧。请向前移动指针或延长后一段画面。','NO_FRAMES');
                    }
                    if(rustWindow && !rustWindow.auto && w.frames!==rustWindow.frames)
                        throw fail('手动窗口需要 '+rustWindow.frames+' 帧，这组镜头仅有 '+w.frames+' 帧。请选择其他源或缩短窗口。','TOO_SHORT');
                    if(rustWindow && w.frames===rustWindow.frames &&
                       Math.round(w.t0/c.frameDuration)===rustWindow.first && Math.round(w.t1/c.frameDuration)===rustWindow.last){
                        w.t0=rustWindow.first*c.frameDuration; w.t1=rustWindow.last*c.frameDuration; w.anchor=rustWindow.target*c.frameDuration;
                    }
                    if (req.expect !== undefined) expectedAnchor(c, req.expect, cut);
                } else {
                    cut = req.atPlayhead === true ? headCut(c) : chosenCut(c);
                    if (req.expect !== undefined) expected(c, req.expect, cut);
                }
                if (!here2 && req.stack!==true && req.expect && req.expect.doveId)
                    throw fail('当前选层和调节栏不一致。请选中要替换的转场，或选择叠加。','TARGET_CHANGED');
                if (!here2) here2 = req.stack === true ? null : bridgeAt(c,cut,mode);
                if (here2 && here2.locked) throw fail('\u8fd9\u4e2a\u5207\u70b9\u4e0a\u7684\u8f6c\u573a\u5df2\u9501\u5b9a\uff1a\u89e3\u9501\u540e\u518d\u70b9\uff0c\u6216\u6309\u4f4f Shift \u70b9\u5361\u7247\u53e0\u52a0\u4e00\u5c42\u3002', 'LOCKED_LAYER');
                if (here2) {
                    pm = bridge.metadata(here2); st2 = bridge.status(here2);
                    // in place: a 2.8.2 transition in order, same scope, no beat that asks for another window; a longer
                    // manual length than its frames cover is rendered below like a new one
                    // (3.3 S5, review r2 F1) a card of the adapter on either side goes the rendered way: the old instance leaves with its effect comp,
                    // the new one is built and gets its own (replaceWith changes the live look in place and knows nothing of the writers)
                    // A switch between ordinary and enhanced needs new source material.
                    // A previously failed analysis must not be re-used as a successful one.
                    if (req.retainMode === true) req.picture = pm.rawSequence ? 'stills' : pm.picture || 'stills';
                    var wantsSequence = req.picture === 'sequence';
                    var canKeepStream=pm.motionV===1 && pm.rawSequence && pm.running && pm.running.mode==='captured' &&
                        live.supportsInside(ps.id) && pm.window && ((!beat && typeof req.frames!=='number') ||
                        (w && pm.running.first<=w.t0+0.00001 && pm.running.end>=w.t1+c.frameDuration-0.00001));
                    var sameInput = !wantsSequence && (pm.picture !== 'sequence' || canKeepStream);
                    var newAnchor = typeof cut.anchor === 'number' && (typeof pm.anchor !== 'number' ||
                        Math.round(pm.anchor / c.frameDuration) !== Math.round(cut.anchor / c.frameDuration));
                    if (newAnchor || (!beat && pm.timing && pm.timing.synced && req.atCti)) sameInput = false;
                    if (pm.stills && pm.stills.first === pm.stills.last && !oneReference(req,ps,cut)) sameInput = false;
                    if (req.atCti && cut.aId && !pm.running && !pm.adapter && !req.adapter && live.supportsInside(ps.id) &&
                            !(pm.currentLight===1 && ps.id==='flash' && live.timelineLightSafe(p))) sameInput=false;
                    // Do not let a different kind of look inherit retimed source copies.
                    if (pm.directLight && (ps.id!=='flash'||!live.directLightSafe(req.params))) sameInput=false;
                    if (pm.running && pm.running.mode === 'inside') {
                        if (!live.supportsInside(ps.id)) sameInput = false;
                        // A change between the original six looks and a new
                        // two-sided look must validate and own its new inputs.
                        if (live.movingPreset(ps.id) !== (pm.movingSides===1)) sameInput=false;
                    } else if (!pm.adapter && pm.aId && pm.preset !== ps.id && live.movingPreset(ps.id) &&
                            live.clipStream(c,pm,here2.id,null,false)) sameInput=false;
                    if (pm.aId !== cut.aId || pm.bId !== cut.bId) sameInput = false;
                    if (pm.struct === bridge.struct && st2.state === 'ready' && ((pm.scope && pm.scope.mode) || 'full') === mode && sameInput && !req.adapter && !pm.adapter) {
                        inPlace = withUndo('\u5fb7\u8299 \u00b7 ' + ps.name, function () {
                            try {
                                var changed=replaceWith(here2,req,ps,req.replaceSelected ? null : beat);
                                return info(changed, {replaced:true,depth:stack.stackAt(c,cut.time).length,staleAbove:staleAbove(c,changed,cut.time)});
                            }
                            catch (e) { if (e.code === 'NEEDS_FRAMES' && !e.unknownOutcome && !e.partialMutation) return null; throw e; }
                        });
                        if (inPlace) return {done:true, data:inPlace};
                    }
                    if (live.isLive(here2)) {
                        live.guardClock(pm);
                        var linked = live.envelope(here2);
                        if (linked.state === 'custom') throw fail('\u66f4\u6362\u8fd9\u5f20\u5361\u9700\u8981\u91cd\u65b0\u53d6\u5e27\uff0c\u539f\u81ea\u5b9a\u4e49\u66f2\u7ebf\u5df2\u4fdd\u7559\u3002\u8bf7\u5148\u6062\u590d\u6bd4\u4f8b\u8054\u52a8\u6216\u65b0\u53e0\u52a0\u4e00\u5c42\u3002','CUSTOM_CURVE');
                        if (!linked.constant && linked.state !== 'linked' && pm.envelope)
                            throw fail('\u4e3b\u5f3a\u5ea6\u5df2\u5728\u65f6\u95f4\u7ebf\u4e0a\u4fee\u6539\uff0c\u8bf7\u5148\u68c0\u67e5\u5f53\u524d\u5b9e\u4f8b\u3002','ENVELOPE_UNAVAILABLE');
                    }
                    if (!req.replaceSelected && !beat && req.atCti && pm.params && typeof cut.anchor === 'number') {
                        if (typeof req.frames !== 'number') p.durationFrames = pm.params.durationFrames;
                        if (!own(req.params || {}, 'peak')) p.peak = pm.params.peak;
                        w = bridge.anchorWindow(c,p,cut.anchor,cut.time,cut.aId ? byId(c,cut.aId) : null,byId(c,cut.bId));
                        if (!w) throw fail('\u539f\u65f6\u957f\u4e0d\u8db3\u4ee5\u8986\u76d6\u6307\u9488\u4e0e\u5207\u53e3\uff0c\u8bf7\u6307\u5b9a\u66f4\u957f\u7684\u5e27\u6570\u3002','NO_FRAMES');
                    }
                    skip = [here2.id]; var hc = bridge.tools.clearOf(here2, pm); if (hc) skip.push(hc.id);
                    if (((pm.scope && pm.scope.mode) || 'full') === mode) anchor = here2.id;   // a card replacing it in its scope takes its place
                }
                if (!w) w = bridge.timing(c, p, cut, cut.aId ? byId(c, cut.aId) : null, byId(c, cut.bId), beat);
            }
            return withUndo('\u5fb7\u8299 \u00b7 \u6e32\u67d3\u8f6c\u573a\u753b\u9762', function () {
                // 2.8.3: two frames only, A's last before the cut and B's first (jsx/live.jsx builds the transition on them)
                if (cut.time < c.frameDuration - 0.0001) throw fail('\u5207\u70b9\u524d\u6ca1\u6709\u753b\u9762\uff08\u5207\u70b9\u5728\u5408\u6210\u7684\u7b2c\u4e00\u5e27\uff09\uff0c\u4e0d\u80fd\u505a\u8f6c\u573a\u3002', 'NO_CUT');
                // 3.4: the check build makes on the finished frames (edgeChange), made now on the cut as it was just found. Nothing
                // can have moved yet, so a failure here is Dove's own (a kind of cut the check does not know): it is said at once,
                // not as "you moved the shot" after the whole window was rendered (3.3.0: 81-162 s per click on the reported project)
                var early = edgeChange(c, {explicit:!!cut.explicit, edge:cut.edge, edgeId:cut.edgeId, cut:cut.time, aId:cut.aId, bId:cut.bId});
                if (early) throw fail('\u5fb7\u8299\u6ca1\u80fd\u786e\u8ba4\u8fd9\u4e2a\u5207\u70b9\u7684\u4f4d\u7f6e\uff08\u8fd9\u662f\u5fb7\u8299\u81ea\u8eab\u7684\u95ee\u9898\uff0c\u4e0d\u662f\u7d20\u6750\u88ab\u79fb\u52a8\u4e86\uff09\uff0c\u753b\u9762\u6ca1\u6709\u6e32\u67d3\uff0c\u5de5\u7a0b\u6ca1\u6709\u6539\u52a8\u3002\u8bf7\u590d\u5236\u8bca\u65ad\u4fe1\u606f\u53d1\u7ed9\u4f5c\u8005\u3002', 'CUT_EDGE');
                // 3.3 (deep, S4a): \u4e1d\u6ed1 (picture 'sequence', a new card's flag; a refresh keeps the instance's own mode) renders the
                // whole window; the two stills are then the cut frames of it (stillFrames), which the panel's small copies come from.
                // S2 (\u5206\u955c\u5934\u5b9a\u683c) renders the two still frames per shot in either mode (R1a): a sequence window's frames before and at
                // the cut (perShotFrames), a two-frame capture's two; the rest of a sequence window is rendered as it is.
                var picture = (prev ? pm.picture : req.picture) === 'sequence' ? 'sequence' : 'stills', cutFrame = Math.round(cut.time / c.frameDuration);
                var probeType = prev && pm.adapter ? pm.adapter.type : req.adapter;
                var entry = probeType && g.DoveHeritage && g.DoveHeritage.data.transitions[probeType];
                if (entry && entry.requiresAnalysis) picture='sequence';
                var inputPlan=cut.aId || (probeType && picture!=='sequence') ? capture.placement(c,cut.time,cut.aId?byId(c,cut.aId):null,byId(c,cut.bId),mode,skip||[],anchor||null) : null;
                var rawSequence = !!((prev && pm.rawSequence) || (picture!=='sequence' && g.DoveAdapter && g.DoveAdapter.needsSequence &&
                    g.DoveAdapter.needsSequence(probeType,c,cut,w,mode,prev ? prev.id : (here2 ? here2.id : null),inputPlan ? inputPlan.predecessorId : null)));
                var motionPreset=prev ? pm.preset : ps.id;
                var motionV=!!(!probeType && cut.aId && live.supportsInside(motionPreset) &&
                    (prev ? pm.motionV===1 : req.atCti===true));
                var currentLight=motionV && motionPreset==='flash' && picture==='stills' && !rawSequence && live.timelineLightSafe(p);
                var captureMotion=motionV && !currentLight && live.needsCapture(c,cut,w,mode,motionPreset,prev||here2,prev?pm:null,inputPlan ? inputPlan.predecessorId : null);
                if (captureMotion && picture!=='sequence') rawSequence=true;
                // A beat audition can move by a frame in either direction.
                // For a raw sequence reserve up to two real samples at each end
                // if available. Never enlarge the effect or an analysis window.
                if (captureMotion && beat && rawSequence && mode==='full') {
                    var backA=byId(c,cut.aId), nextB=byId(c,cut.bId), extraFd=c.frameDuration;
                    if (backA && backA.inPoint<=captureMotion.t0-2*extraFd+extraFd*.0001 && captureMotion.t0>=2*extraFd-extraFd*.0001)
                        captureMotion.t0=Math.max(0,captureMotion.t0-2*extraFd);
                    if (nextB && Math.min(nextB.outPoint,c.duration)>=captureMotion.t1+3*extraFd-extraFd*.0001)
                        captureMotion.t1+=2*extraFd;
                }
                if(rawSequence) picture='sequence';
                var single = !prev && picture === 'stills' && oneReference(req,ps,cut);
                var requestWindow = captureMotion;
                if (!requestWindow) requestWindow = picture === 'sequence' ? {t0:w.t0, t1:w.t1} :
                    {t0:cut.time - (single ? 0 : c.frameDuration), t1:cut.time};
                // A plain flash at an actual edit point still uses both sides of the
                // moving composition. Its native light rig does not read either
                // still. Keep both layer identities, timing and source witnesses.
                var atCutLight = currentLight && !prev && !here2 && mode==='full' && req.timelineLight===true &&
                    req.directLight===true && !req.pair && !probeType && live.directLightSafe(req.params);
                var directLight = atCutLight || (single && !here2 && req.directLight === true && live.directLightSafe(req.params));
                var lightReady=!!(ps && ps.id==='bright' && !prev && !here2 && req.atCti===true &&
                    live.brightMotionReady(c,{aId:cut.aId,bId:cut.bId,cut:cut.time,anchor:cut.anchor,mode:mode},w));

                var preparedSources=sealSources(c,cut,captureMotion || w,mode,skip,anchor);
                if(inputPlan && inputPlan.predecessorId!==preparedSources.predecessorId)throw fail('叠加顺序已变化，请确认后再生成。','SOURCE_CHANGED');
                // A plain, wider clip also goes through per-shot capture. Preserve
                // earlier instances, and ask the worker to assay every alpha sample
                // only after the two original clips pass the structural check.
                var widePlate=!!(captureMotion && rawSequence && motionV && !probeType && mode==='full' &&
                    !beat && app.project.bitsPerChannel===8 && /^(dark|match|matchleak)$/.test(motionPreset) &&
                    !preparedSources.predecessorId && (!prev || pm.widePlate===1) &&
                    live.widePlatePair(c,cut.aId,cut.bId,cut.time,captureMotion.t0,captureMotion.t1,null,
                        prev ? prev.id : (here2 ? here2.id : null)));
                mark('source');job = capture.start(c, {cut:cut, mode:mode, window:requestWindow, single:single, directLight:directLight, atCutLight:atCutLight, skip:skip || [], anchor:anchor, perShot:true, perSideWindow:!!captureMotion, perShotFrames:picture === 'sequence' ? [cutFrame - 1, cutFrame] : undefined});
                job.witness=preparedSources;job.witness.revision=app.project.revision;
                job.singleReference = single;
                if (probeType === 'fx-pixel_sort_drip' && picture === 'sequence') job.sortMap = true;
                if(rawSequence) job.rawSequence = true;
                if(rawSequence && motionV && !probeType && mode==='full' && !beat && app.project.bitsPerChannel===8 &&
                        /^(pip|slit|portal)$/.test(motionPreset) && job.plan && job.plan.predecessorId &&
                        (!prev || pm.stackCoverage===1))job.auditAlpha=1;
                if(widePlate && job.plan && !job.plan.predecessorId){
                    job.auditAlpha=1;job.widePlate=1;
                }
                if(motionV)job.motionV=1;
                if(currentLight)job.currentLight=1;
                if(captureMotion)job.captureMotion=true;
                if (picture === 'sequence') { job.picture = 'sequence'; job.stills = false; job.stillFrames = [cutFrame - 1, cutFrame]; }
                stamp(job, c, cut.aId ? byId(c, cut.aId) : null, byId(c, cut.bId));
                job.replaceId = prev ? prev.id : (here2 ? here2.id : null); job.window = [w.t0, w.t1]; job.peak = typeof w.peak === 'number' ? w.peak : null; job.anchor = typeof cut.anchor === 'number' ? cut.anchor : null;
                // what the frames show and the two shots as they are now: the transition keeps these, so a change made
                // while AE writes the frames reads as a change (status, \u68c0\u67e5\u5168\u90e8)
                job.print = bridge.fingerprint(c, [job.first * c.frameDuration, job.last * c.frameDuration], job.cutoff, job.skip); job.small = live.smallSize(c.width, c.height);
                var jA = job.aId ? byId(c, job.aId) : null, jB = byId(c, job.bId);
                job.sources = [jA ? bridge.tools.snapshot(jA) : null, jB ? bridge.tools.snapshot(jB) : null];
                job.refresh = !!prev; job.beat = beat;
                lightReady=lightReady && !(job.plan && job.plan.predecessorId);
                if (audioWitness) job.audioWitness=audioWitness;
                if(req.replaceSelected===true)job.selectedIntent=req.expect;
                job.replaceSignature = job.replaceId ? signature(prev || here2) : null;
                mark('capture');return {done:false, data:jobReply(c, job, w, cut, {brightMotionReady:lightReady,replaceId:job.replaceId, refresh:!!prev, legacy:!!(pm && pm.struct !== bridge.struct), frames:w.frames, wantsDepth:p.mapDepth > 0})};
            });
        case 'build':
            // Step 2: the transition on the frames (the panel has waited until AE wrote them all). The frames are imported,
            // analysed (a new card) and the transition is built on them, in one undo step; a replaced one goes after.
            var waiting = capture.job(String(req.job));
            if (!waiting) throw fail('\u8fd9\u6b21\u51c6\u5907\u7684\u753b\u9762\u5df2\u7ecf\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'JOB_GONE');
            c = jobComp(req, waiting); ps = preset(req);
            job = capture.checked(c, req.job);mark("source");
            owned(job, c);
            if (job.audioWitness) audio.verifyAudio(c,req,job.audioWitness,documentEpoch(),SESSION);
            if (job.selectedIntent) expectedAnchor(c,job.selectedIntent,{anchor:c.time});
            verifySources(job,c,false,true);
            capture.protect(job.id);   // imports, partial builds and undo may all require these images
            if(g.DoveRustHost)g.DoveRustHost.attach(job,req.rustShot);
            if(job.auditAlpha===1 && !req.adapter)job.stackProof=stackProof(job,req.rawCoverage);
            if (!job.directLight && !job.refresh && !job.replaceId && !req.adapter && req.rust && req.rustShot &&
                    typeof req.dormantFx === "number" && req.dormantFx > 0 && req.dormantFx <= 15 && Math.floor(req.dormantFx) === req.dormantFx)
                job.dormantFx = req.dormantFx;
            if (job.directLight && (ps.id!=='flash' || req.picture==='sequence' || req.adapter || req.depth || req.data || req.dataFailed || !live.directLightSafe(req.params)))
                throw fail('\u8fd9\u4e2a\u64cd\u4f5c\u9700\u8981\u91cd\u65b0\u53d6\u5e27\u3002', 'NEEDS_REFRESH');
            if (job.singleReference && (ps.id !== 'flash' || req.adapter || req.picture === 'sequence' ||
                    (req.params && (req.params.reveal || req.params.silhouette || req.params.match || req.params.flow || req.params.edgeGlow || req.params.mapDepth || req.params.mapSubject || req.params.wriggle || req.params.mapSlices || req.params.sliceShift))))
                throw fail('卡片需要另一组画面，请重新取帧。', 'NEEDS_REFRESH');
            var tb0 = new Date().getTime(), tb = {};
            return withUndo('\u5fb7\u8299 \u00b7 ' + (job.refresh ? '\u5237\u65b0\u8f6c\u573a' : ps.name), function () {
                var A = job.aId ? byId(c, job.aId) : null, B = byId(c, job.bId), old = job.replaceId ? byId(c, job.replaceId) : null, oldMeta = old ? bridge.metadata(old) : null, made, pic = null, an = null, notes = [];
                if (!B) throw fail('\u5207\u70b9\u540e\u7684\u955c\u5934\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'TARGET_GONE');
                if (job.aId && !A) throw fail('\u5207\u70b9\u524d\u7684\u955c\u5934\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u5361\u7247\u3002', 'TARGET_GONE');
                // (3.4) the edge that defined the cut is where it was when the frames were asked for: B's in-point, or the
                // out-point of the upper shot that ends over a running B (3.3.0 asked B's in-point for every cut)
                var moved = edgeChange(c, job);
                if (moved) throw fail(moved.message, moved.code);
                if (job.sources && ((!bridge.tools.snapshotMatches(B,job.sources[1])) ||
                        (job.sources[0] && !bridge.tools.snapshotMatches(A,job.sources[0]))))
                    throw fail('\u53d6\u5e27\u671f\u95f4\u955c\u5934\u6216\u65f6\u95f4\u91cd\u6620\u5c04\u6709\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u53d6\u5e27\u3002','SHOT_CHANGED');
                if (old && job.replaceSignature && signature(old) !== job.replaceSignature)
                    throw fail('\u53d6\u5e27\u671f\u95f4\u8f6c\u573a\u88ab\u4fee\u6539\uff0c\u539f\u6709\u8c03\u8282\u5df2\u4fdd\u7559\uff0c\u8bf7\u91cd\u65b0\u68c0\u67e5\u3002','TARGET_CHANGED');
                if (job.replaceId && !(old && bridge.isBridge(old))) throw fail('\u8981\u66ff\u6362\u7684\u8f6c\u573a\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002', 'TARGET_GONE');
                if (old && old.locked) throw fail('\u8981\u66ff\u6362\u7684\u8f6c\u573a\u88ab\u9501\u5b9a\u4e86\uff1a\u89e3\u9501\u540e\u518d\u70b9\u4e00\u6b21\u3002', 'LOCKED_LAYER');
                var bw = {t0:job.window[0], t1:job.window[1], cut:job.cut, frames:Math.round((job.window[1] - job.window[0]) / c.frameDuration) + 1, peak:job.peak, explicit:job.explicit};
                var cut2 = {time:job.cut, aId:job.aId, bId:job.bId, explicit:job.explicit};
                try {
                    if (capture.missing(job).length) throw fail('AE \u8fd8\u6ca1\u6709\u5199\u5b8c' + (job.picture === 'sequence' ? '\u6574\u6bb5 ' + (job.last - job.first + 1) + ' \u5e27\u753b\u9762' : '\u4e24\u5f20\u5b9a\u683c\u753b\u9762') + '\uff08\u5185\u5b58\u4e0d\u8db3\u65f6\u4f1a\u8fd9\u6837\uff09\uff0c\u8bf7\u7a0d\u540e\u518d\u70b9\u4e00\u6b21\u3002', 'FRAMES_MISSING');
                    if (old && oldMeta && live.isLive(old)) {live.guardClock(oldMeta);live.inspectSplit(oldMeta);}
                    if (job.refresh && oldMeta) {
                        // \u5237\u65b0 / \u5347\u7ea7: the transition's own look and analysis over the new frames
                        p = bridge.clean(merge(bridge.clean(oldMeta.params), req.params || {}));
                        if (live.isLive(old)) {
                            if (g.DoveFinish51) g.DoveFinish51.guard(oldMeta,live.comps(oldMeta));
                            var oe = live.envelope(old); if (typeof oe.peak === 'number') p.master = oe.peak;   // 3.3 (S3): the peak key is the master: kept, and linked anew
                            // Recheck after rendering in case the user edited a key while AE was busy.
                            if (oe.state === 'custom') throw fail('\u53d6\u5e27\u671f\u95f4\u4e3b\u5f3a\u5ea6\u66f2\u7ebf\u5df2\u6539\u53d8\uff0c\u4fdd\u7559\u539f\u5b9e\u4f8b\u3002','CUSTOM_CURVE');
                        }
                    } else {
                        var direct = namedLook(ps.id);
                        if (direct) an = {params:direct, summary:'', auto:null, analysed:null};
                        else an = analyseLive(c, cut2, {dir:job.dir, small:job.small}, job.window);
                        aimPortal(an, job, req, ps.id, old);
                        if (oldMeta && oldMeta.params) {
                            var prior = oldMeta.params, si;
                            for (si=0;si<SHOT_KEYS.length;si++) if (own(prior,SHOT_KEYS[si])) an.params[SHOT_KEYS[si]]=prior[SHOT_KEYS[si]];
                            if (live.isLive(old)) {
                                oe = live.envelope(old);
                                an.params.master = typeof oe.peak === 'number' ? oe.peak : prior.master;
                            }
                        }
                        p = merge(an.params, req.params);
                        tb.analyseMs = new Date().getTime() - tb0;
                    }
                    p.durationFrames = bw.frames;
                    // a beat window: peak is where the beat sits in it (the cut lies where it lies), as \u8c03\u8282 shows and edits it
                    if (typeof bw.peak === 'number' && bw.t1 > bw.t0) p.peak = Math.round(Math.max(20, Math.min(80, 100 * (bw.peak - bw.t0) / (bw.t1 - bw.t0))));
                    // \u4e1d\u6ed1\u5361\u70b9: the beat the window was chosen for (prepare decided it; a refresh keeps the one it had)
                    if (job.selectedIntent && oldMeta) retainEdit(p,oldMeta.params);
                    tb.beforeBuild = new Date().getTime();mark("prepare");
                    // 3.3 (deep, S4a): the panel's analysis of the window (S4b: {dir, manifest, kinds, frames, sizes, sha}) kept with the
                    // transition for its consumers (S4c); one that failed is said so (no silent downgrade)
                    var dataIn = req.data && typeof req.data === 'object' ? req.data : (typeof req.dataFailed === 'string' && req.dataFailed ? {state:'failed', reason:req.dataFailed.slice(0, 300)} : undefined);
                    // R1b (S3 review I6): a refresh keeps the peak key as AE stores it (float32), which clean would round to a whole number
                    var cp = bridge.clean(p); if (oe && typeof oe.peak === 'number') cp.master = oe.peak;
                    verifySources(job,c,true);
                    made = live.build(c, job, bw, cp, job.refresh && old ? old.name.replace(/^\u5fb7\u8299 \u00b7 /, '') : ps.name, {preset:job.refresh && oldMeta ? oldMeta.preset : ps.id, old:old, relativeOnly:job.refresh && oldMeta && oldMeta.similarityControl !== 1, keepLegacyColor:job.refresh && oldMeta && oldMeta.keyColorVersion !== 1, keepLegacyLight:job.refresh && oldMeta && oldMeta.lightResponse !== 1 && oldMeta.lightResponse !== 2, keepFirstLight:job.refresh && oldMeta && oldMeta.lightResponse === 1, timing:job.beat, depth:req.depth === true, depthError:typeof req.depthFailed === 'string' ? req.depthFailed.slice(0, 300) : '', data:dataIn});
                    // 3.3 S5: a card of the adapter (the 3.x continuous writers on the live engine's pictures): its inputs and effect comp on the
                    // instance live.build just made; a refresh keeps the card and its parameters; a failure takes the instance away again
                    mark("layers");var adapterType = typeof req.adapter === 'string' ? req.adapter : (job.refresh && oldMeta && oldMeta.adapter ? oldMeta.adapter.type : null);
                    if (adapterType) {
                        if (!g.DoveAdapter) throw fail('\u8fd9\u5f20\u5361\u7684\u6548\u679c\u7ec4\u4ef6\u6ca1\u6709\u52a0\u8f7d\uff0c\u8bf7\u91cd\u65b0\u5b89\u88c5\u5fb7\u8299\u3002', 'ENGINE_MISSING');
                        try { g.DoveAdapter.attach(c, made.layer, adapterType, merge(job.refresh && oldMeta && oldMeta.adapter ? merge({}, oldMeta.adapter.params) : {}, req.params || {}), job.picture, job.refresh && oldMeta && oldMeta.adapter ? oldMeta.adapter.wanted || null : null, old ? old.id : null, !!(job.refresh && oldMeta && oldMeta.adapter && !oldMeta.adapter.stream), !!(job.refresh && oldMeta && oldMeta.adapter && oldMeta.adapter.temporalGain !== 1), !!(job.refresh && oldMeta && oldMeta.adapter && oldMeta.adapter.bandVersion !== 1), (job.refresh && oldMeta ? oldMeta.adapter : null)); made.meta = bridge.metadata(made.layer); }
                        catch (eAdapter) { try { live.remove(made.layer); } catch (ignoreAdapter) {} made = null; throw eAdapter; }
                    }
                } catch (eBuild) { if (pic && !made) try { pic.footage.remove(); } catch (ignorePic) {} throw eBuild; }
                tb.buildMs = new Date().getTime() - tb.beforeBuild; delete tb.beforeBuild;
                var mm = made.meta;
                try {
                    if (job.refresh && oldMeta) { mm.preset = oldMeta.preset || ps.id; mm.analysis = oldMeta.analysis || null; mm.auto = oldMeta.auto || null; mm.analysed = oldMeta.analysed || null; made.layer.name = old.name; }
                    else { mm.preset = ps.id; mm.analysis = an.summary; mm.auto = an.auto; mm.analysed = an.analysed; }
                    if (job.refresh && oldMeta && mm.preset === 'similar' && mm.similarityControl === 1 &&
                            typeof oldMeta.priorSimilarityWeight === 'number') mm.priorSimilarityWeight = oldMeta.priorSimilarityWeight;
                    if (job.refresh && oldMeta && oldMeta.levelsMode) mm.levelsMode = oldMeta.levelsMode;
                    else if (!job.refresh && ps.id === 'bright') mm.levelsMode = 'recipe';
                    if (old && old.enabled === false) made.layer.enabled = false;
                    bridge.save(made.layer, mm);
                    if (old) { bridge.tools.replaced(old.id, made.layer.id); bridge.remove(old); }
                    if (job.refresh && oldMeta) linkRefresh(c, job.replaceId, oldMeta.uid, made.layer.id, mm.uid);
                    // Undo and other saved revisions may still reference every outgoing frame.
                    // Retire these files only on an explicit, previewed cleanup.


                    mark('attached');capture.done(job.id);
                    levels(made.layer,!job.refresh && !old && !adapterType);mark("levels");
                    var above = staleAbove(c, made.layer, job.cut);
                    tb.totalMs = new Date().getTime() - tb0;
                } catch (eAfter) { eAfter.partialMutation = true; throw eAfter; }   // the new transition is there: what followed is unknown
                return info(made.layer, {replaced:!!old && !job.refresh, refreshed:!!job.refresh, depth:stack.stackAt(c, job.cut).length, note:job.note, notes:notes, threeD:job.threeD, staleAbove:above, timing:tb,
                    usedHub:!!(an && an.usedHub), analysisSummary:an ? an.summary : '', fallback:!!(an && an.fallback), seconds:Math.round((new Date().getTime() - job.created) / 100) / 10});
            });
        case 'cancel':
            // a capture the panel gave up on (the frames never came, the user stopped it): nothing in the project changes
            if (req.all === true) return {cancelled:capture.cancelAll(), owed:capture.outstanding()};   // a panel starting afresh: nothing of the last one waits for its frames
            // 2.8.5 (F07): what Dove does next stops now; frames AE is computing are written anyway (owed), and they keep the
            // capture slot until then (the panel says so and waits before its next capture)
            return {cancelled:capture.cancel(String(req.job)), owed:capture.outstanding()};
        case 'staleList':
            // \u5237\u65b0 / \u5168\u90e8\u5237\u65b0: which transitions to redo; the panel then renders and builds them one by one
            return bridge.staleList(checkedComp(req), !!req.force);
        case 'stack':
            // a \u53e0\u52a0\u5c42 over whatever is at the cut (a transition, other \u53e0\u52a0\u5c42, or a plain cut)
            c = checkedComp(req);
            checkFrames(req.frames, 4);
            var type = typeof req.fx === 'string' ? req.fx : '', fxName = stack.names(type);
            var selectedForFx = shotSelection(c), fxLocated;
            if (req.atCti === true) {
                requirePlayhead(c);
                if (req.scope === 'layer' && !selectedForFx.length) throw fail('\u8bf7\u5148\u9009\u62e9\u8981\u53e0\u52a0\u6548\u679c\u7684\u955c\u5934\u3002','SELECTION');
                fxLocated = cuts.anchorAt(c, c.time, req.scope === 'layer' ? selectedForFx : [], 0);
                if (!fxLocated.cut) throw fail(fxLocated.reason, fxLocated.code || 'NO_TARGET');
            } else fxLocated = pinned(c) || cuts.locateCut(c, c.time, {selected:selectedForFx});
            cut = fxLocated.cut;
            if (!cut) {
                var standaloneShot = selectedForFx.length === 1 ? byId(c, selectedForFx[0]) : null;
                var standalone = fxLocated.code === 'NO_CUT' && (!selectedForFx.length || (standaloneShot && cuts.isShot(standaloneShot) && standaloneShot.inPoint <= c.time && c.time < standaloneShot.outPoint));
                if (!standalone) throw fail(fxLocated.reason, fxLocated.code || 'NO_CUT');
            }
            if (req.expect !== undefined) {
                if (req.atCti === true) {
                    expectedAnchor(c, req.expect, cut);
                    if (req.expect.bId !== undefined && req.expect.bId !== cut.bId) expected(c, req.expect, cut);
                } else expected(c, req.expect, cut);
            }
            var under = cut ? bridgeAt(c, cut) : null, at = {time:cut ? cut.time : Math.round(c.time / c.frameDuration) * c.frameDuration, cut:cut, mode:req.scope === 'layer' ? 'layer' : 'full'};
            return withUndo('\u5fb7\u8299 + ' + fxName, function () {
                p = stack.clean(type, merge(stack.defaults(type), req.params));
                if (typeof req.frames === 'number' && isFinite(req.frames)) p.durationFrames = Math.round(Math.max(4, req.frames));
                else if (under) { var bm = bridge.metadata(under); p.durationFrames = bm.params.durationFrames; p.peak = bm.params.peak; }
                else if (typeof req.tempo === 'number' && isFinite(req.tempo)) p.durationFrames = Math.round(p.durationFrames * Math.max(0.5, Math.min(2, req.tempo)));
                var layer = stack.create(c, type, p, at);
                return info(layer, {added:true, depth:stack.stackAt(c, at.time).length, note:at.note || ''});
            });
        case 'rotoCapture':
            // step 1 of a Roto transition (2.8.2): the frames of its window, rendered to PNG like a transition's (\u5168\u753b\u9762)
            c = checkedComp(req);
            checkFrames(req.frames, 6);
            var from0 = typeof req.targetId === 'number' ? target(req, true) : null;
            if (!from0) {
                requirePlayhead(c);
                if (req.expect !== undefined) expectedAnchor(c, req.expect, {anchor:c.time});
            }
            if (from0 && !roto.isReveal(from0)) throw fail('\u8fd9\u4e0d\u662f Roto \u8f6c\u573a\u3002', 'BAD_REQUEST');
            var rp0 = from0 ? merge(roto.params(from0), req.params) : merge(roto.defaults(), req.params);
            if (typeof req.frames !== 'number' && req.params && own(req.params, 'durationFrames')) {
                // Existing short windows may predate the current manual input minimum.
                if (!from0 || req.params.durationFrames !== roto.params(from0).durationFrames) checkFrames(req.params.durationFrames, 6);
            }
            if (typeof req.frames === 'number' && isFinite(req.frames)) rp0.durationFrames = Math.round(Math.max(6, Math.min(120, req.frames)));
            var rplan = roto.plan(c, rp0, from0);
            return withUndo('\u5fb7\u8299 Roto \u00b7 \u6e32\u67d3\u753b\u9762', function () {
                var rcut={time:rplan.w.cut, aId:rplan.A ? rplan.A.id : null, bId:rplan.B.id, explicit:true};
                var rSources=sealSources(c,rcut,rplan.w,'full',rplan.skip,null);
                if(from0) {
                    rSources.retire=retiringRoto(c,from0.id,rplan.skip,null);
                    rSources.opaque=rSources.opaque || rSources.retire.opaque;
                }
                var rc = capture.start(c, {cut:rcut, mode:'full', window:rplan.w, skip:rplan.skip});
                rc.witness=rSources;rc.witness.revision=app.project.revision;
                stamp(rc, c, rplan.A || null, rplan.B);
                rc.roto = {mode:rplan.mode, window:[rplan.w.t0, rplan.w.t1], cut:rplan.w.cut, frames:rplan.w.frames, replace:from0 ? from0.id : null};
                rc.sources = [rplan.A ? bridge.tools.snapshot(rplan.A) : null, bridge.tools.snapshot(rplan.B)];   // the shots as AE renders them
                return {job:{id:rc.id, dir:rc.dir, first:rc.first, last:rc.last, fps:rc.fps, size:rc.size, hidden:rc.hidden, saved:rc.saved},
                    window:rc.roto.window, cut:rc.roto.cut, aName:rc.aName, bName:rc.bName, mode:rplan.mode};
            });
        case 'rotoPrepare':
            // step 2: on those frames, the two shot pictures and the overlap at a working size for the helper
            c = checkedComp(req);
            var rcap = capture.checked(c, req.capture);
            if (!rcap.roto) throw fail('\u8fd9\u6b21\u51c6\u5907\u7684\u753b\u9762\u4e0d\u662f Roto \u7684\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002', 'BAD_REQUEST');
            owned(rcap, c);
            verifySources(rcap,c,false);
            var from = rcap.roto.replace ? byId(c, rcap.roto.replace) : null;
            if (rcap.roto.replace && !(from && roto.isReveal(from))) throw fail('\u8981\u91cd\u65b0\u8ba1\u7b97\u7684 Roto \u8f6c\u573a\u5df2\u88ab\u5220\u9664\u3002', 'TARGET_GONE');
            if (from && from.locked) throw fail('\u8bf7\u5148\u89e3\u9501\u8fd9\u4e2a\u56fe\u5c42\u3002', 'LOCKED_LAYER');
            return withUndo('\u5fb7\u8299 Roto \u00b7 \u51c6\u5907\u753b\u9762', function () {
                var rp = from ? merge(roto.params(from), req.params) : merge(roto.defaults(), req.params);
                rp.durationFrames = rcap.roto.frames;
                var rj = roto.prepare(c, rp, from, rcap);
                rj.witness=rcap.witness;rj.witness.revision=app.project.revision;
                rj.session = rcap.session; rj.project = rcap.project; rj.geometry = rcap.geometry; rj.shots = rcap.shots; rj.plan = rcap.plan;
                rj.renderName = rj.assets && rj.assets.render ? itemName(rj.assets.render) : null;
                capture.done(rcap.id);
                return {job:rj.id, dir:rj.dir, inDir:rj.inDir, outDir:rj.outDir, frames:rj.frames, mode:rj.mode, window:rj.window, cut:rj.cut, aName:rj.aName, bName:rj.bName, size:rj.size, reuse:!!rj.reuse};
            });
        case 'rotoBuild':
            // step 2: what the helper found becomes the transition (or replaces the layer it was recomputed for)
            c = checkedComp(req);
            if (typeof req.job !== 'string' || !roto.jobs[req.job]) throw fail('\u8fd9\u6b21\u8bc6\u522b\u5df2\u7ecf\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002', 'BAD_REQUEST');
            owned(roto.jobs[req.job], c);
            verifySources(roto.jobs[req.job],c,false);
            ps = preset(req);
            return withUndo('\u5fb7\u8299 Roto \u00b7 ' + ps.name, function () {
                var rjob = roto.jobs[req.job], rold = rjob.replace ? byId(c, rjob.replace) : null, rmade;
                if (req.picks && typeof req.picks === 'object') rjob.picks = {a:req.picks.a || null, b:req.picks.b || null};
                try {
                    if (rold && roto.isReveal(rold)) rmade = roto.replace(c, rold, req.job, merge(roto.params(rold), req.params));
                    else rmade = roto.build(c, req.job, merge(roto.defaults(), req.params), ps.name);
                } catch (e) { try { roto.cancel(req.job); } catch (ignore) {} throw e; }
                // the transitions above it at the cut hold the picture without it (2.8.5 review: only \u68c0\u67e5\u5168\u90e8 found them)
                var rabove = staleAbove(c, rmade.layer, rjob.cut);
                return info(rmade.layer, {added:!rold, depth:stack.stackAt(c, rjob.cut).length, baseAdded:!!rmade.base, staleAbove:rabove});
            });
        case 'rotoCancel':
            return withUndo('\u5fb7\u8299 Roto \u00b7 \u53d6\u6d88', function () { return {cancelled:roto.cancel(String(req.job))}; });
        case 'camStatus':
            // the picture under the playhead, whether it already has a scene, and the selected camera layer. Only looks:
            // A moved bar is a suggestion. Only the editor can initiate a sync.
            c = checkedComp(req);
            var cs = camera.statusInfo(c, req), aliveCam = null, sync = false;
            var focusCam = typeof req.targetId === 'number' ? byId(c,req.targetId) : null;
            if (typeof req.targetId === 'number') aliveCam = !!(focusCam && camera.isCam(focusCam));
            var syncRigId = cs.rig ? cs.rig.id : null, cmMeta = aliveCam ? camera.metadata(focusCam) : null;
            if(cmMeta){
                var cmRig=cmMeta.kind==='rig'?focusCam:camera.rigOf(c,cmMeta.rig);
                syncRigId=cmRig?cmRig.id:null;
            }
            try { sync = syncRigId!==null && camera.needsSync(c,syncRigId); } catch (ignoreSync) {}
            return {compId:c.id, compName:c.name, projectKey:documentEpoch(), frameDuration:c.frameDuration, time:c.time, fps:1 / c.frameDuration,
                target:cs.target,rig:cs.rig,camId:cs.camId,targetAlive:aliveCam,targetSig:aliveCam?signature(focusCam):null,
                syncRig:sync ? syncRigId : null, syncSig:sync ? signature(byId(c,syncRigId)) : null, needsSync:sync};
        case 'camSync':
            c = checkedComp(req);
            if(req.rust || typeof req.targetId==='number'){
                var syncRig=target(req,true);
                if(!camera.isRig(syncRig))throw fail('请重新选择要同步的运镜空间。','TARGET_GONE');
                if(!camera.needsSync(c,syncRig.id))return {fixed:0};
                return camera.transaction(syncRig,function(){
                    return withUndo('德芙 · 同步运镜条',function(){camera.write(c,syncRig);return {fixed:1};});
                });
            }
            return withUndo('\u5fb7\u8299 \u8fd0\u955c \u00b7 \u540c\u6b65', function () { return {fixed:camera.repair(c, true)}; });
        case 'camPrepare':
            // Freeze time and source before creating the camera's working copy.
            c = checkedComp(req);
            requirePlayhead(c);
            checkCameraClick(c,req,false);
            var cameraAnchor=c.time;
            return withUndo('\u5fb7\u8299 \u8fd0\u955c \u00b7 \u8bc6\u522b\u4e3b\u4f53', function () {
                var tgt = camera.findTarget(c, c.time, req);
                if (!tgt) throw fail('\u64ad\u653e\u5934\u4e0b\u9762\u6ca1\u6709\u53ef\u4ee5\u8fd0\u955c\u7684\u753b\u9762\u3002', 'NO_TARGET');
                if (camera.rigFor(c, tgt)) throw fail('\u8fd9\u6bb5\u753b\u9762\u5df2\u7ecf\u6709\u7a7a\u95f4\u4e86\uff0c\u76f4\u63a5\u52a0\u8fd0\u955c\u5373\u53ef\u3002', 'HAS_RIG');
                drained();
                var cj = camera.prepare(c, tgt, req.params || {}, typeof req.maxFrames === 'number' ? req.maxFrames : 600);
                stamp(cj, c, null, null); cj.names = itemNames(cj.assets);
                cj.clickedTime=cameraAnchor;cj.clickedProject=documentEpoch();
                return {job:cj.id, dir:cj.dir, inDir:cj.inDir, outDir:cj.outDir, frames:cj.frames, stride:cj.stride, size:cj.size, span:cj.span, noMasks:!!cj.noMasks, targetName:tgt.name};
            });
        case 'camBuild':
            // The scene starts on the accepted frame even if the playhead moved during analysis. The creation owns its new
            // items until the Undo group closed (camera.buildTransaction, 3.3): a failure removes them and the prepared inputs, verified
            c = checkedComp(req);
            if (typeof req.job !== 'string' || !camera.jobs[req.job]) throw fail('\u8fd9\u6b21\u8bc6\u522b\u5df2\u7ecf\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002', 'BAD_REQUEST');
            owned(camera.jobs[req.job], c); ownedItems(camera.jobs[req.job]);
            if(camera.jobs[req.job].clickedProject && camera.jobs[req.job].clickedProject!==documentEpoch())
                throw fail('运镜准备期间已切换工程，请重新选镜头。','PROJECT_CHANGED');
            return camera.buildTransaction(c, req.job, function () { return withUndo('\u5fb7\u8299 \u8fd0\u955c \u00b7 \u5efa\u7acb\u7a7a\u95f4', function () {
                var cmade = camera.build(c, req.job, req.move === null ? null : (req.move || {type:'push'}), req.frames);
                return info(cmade.move || cmade.rig, {added:true, built:true, hint:cmade.hint || ''});
            }); });
        case 'camAdd':
            c = checkedComp(req);
            requirePlayhead(c);checkCameraClick(c,req,true);
            var rigLayer = typeof req.rigId === 'number' ? byId(c, req.rigId) : null;
            if (!rigLayer || !camera.isRig(rigLayer)) throw fail('\u8fd9\u6bb5\u753b\u9762\u7684\u7a7a\u95f4\u5df2\u7ecf\u4e0d\u5728\u4e86\uff0c\u8bf7\u91cd\u65b0\u6dfb\u52a0\u3002', 'TARGET_GONE');
            if (rigLayer.locked) throw fail('\u8bf7\u5148\u89e3\u9501\u8fd9\u4e2a\u56fe\u5c42\u3002', 'LOCKED_LAYER');
            return camera.transaction(rigLayer, function () { return withUndo('\u5fb7\u8299 \u8fd0\u955c \u00b7 ' + ((req.move && req.move.name) || '\u8fd0\u955c'), function () {
                var note = {};
                return info(camera.addMove(c, rigLayer, req.move || {type:'push'}, c.time, req.frames, note), {added:true, hint:note.hint || ''});
            }); });
        case 'camCancel':
            // (3.3 S7, review r1 / r2) a preparation of another project or an earlier engine session is not this project's to clean up:
            // its items are looked up by id, and ids repeat from project to project (an untitled project has no path to tell them
            // apart by). The items themselves say whose they are: ownedItems. The job stays for the project it belongs to.
            var cancelJob = camera.jobs[String(req.job)];
            if (cancelJob && cancelJob.session !== SESSION) throw fail('\u8fd9\u6b21\u8fd0\u955c\u51c6\u5907\u5c5e\u4e8e\u5fb7\u8299\u5f15\u64ce\u91cd\u542f\u524d\u7684\u4f1a\u8bdd\uff0c\u8fd9\u91cc\u4e0d\u52a8\u5b83\u3002', 'JOB_FOREIGN');
            if (cancelJob) ownedItems(cancelJob);
            return withUndo('\u5fb7\u8299 \u8fd0\u955c \u00b7 \u53d6\u6d88', function () { return {cancelled:camera.cancel(String(req.job))}; });
        case 'camJobs':
            // (review r2) the preparations this engine session still holds for the open project: a page that died mid-analysis
            // (05 Q7) left them, and the panel cleans them up on connection. Only looks; a half-built depth job waits for the user.
            var jobList = [], jk, jj;
            for (jk in camera.jobs) if (own(camera.jobs, jk)) {
                jj = camera.jobs[jk];
                if (jj && jj.session === SESSION && !jj.partialBuild && !foreignItems(jj) && (jj.project === projectKey() || sameDocument(jj)))
                    jobList.push({job:jj.id, kind:jj.kind || 'rig', inDir:jj.inDir || null, frames:jj.frames || 0, noMasks:!!jj.noMasks});
            }
            return {jobs:jobList};
        case 'camDepthPrepare':
            // depth for an existing scene: its picture rendered again for the depth model
            c = checkedComp(req);
            var rigD = typeof req.rigId === 'number' ? byId(c, req.rigId) : null;
            if (!rigD || !camera.isRig(rigD)) throw fail('\u8fd9\u6bb5\u753b\u9762\u7684\u7a7a\u95f4\u5df2\u7ecf\u4e0d\u5728\u4e86\u3002', 'TARGET_GONE');
            if (rigD.locked) throw fail('\u8bf7\u5148\u89e3\u9501\u8fd9\u4e2a\u56fe\u5c42\u3002', 'LOCKED_LAYER');
            return withUndo('\u5fb7\u8299 \u8fd0\u955c \u00b7 \u8ba1\u7b97\u6df1\u5ea6', function () {
                drained();
                var dj = camera.depthPrepare(c, rigD, typeof req.maxFrames === 'number' ? req.maxFrames : 600), rm = camera.metadata(rigD);
                stamp(dj, c, null, null); dj.names = itemNames(dj.assets);
                return {job:dj.id, dir:dj.dir, inDir:dj.inDir, outDir:dj.outDir, frames:dj.frames, stride:dj.stride, size:dj.size, subject:rm.subject ? {center:[rm.subject[0] / c.width, rm.subject[1] / c.height]} : null};
            });
        case 'camDepthBuild':
            c = checkedComp(req);
            var rigB2 = typeof req.rigId === 'number' ? byId(c, req.rigId) : null;
            if (!rigB2 || !camera.isRig(rigB2)) throw fail('\u8fd9\u6bb5\u753b\u9762\u7684\u7a7a\u95f4\u5df2\u7ecf\u4e0d\u5728\u4e86\u3002', 'TARGET_GONE');
            if (rigB2.locked) throw fail('\u8bf7\u5148\u89e3\u9501\u8fd9\u4e2a\u56fe\u5c42\u3002', 'LOCKED_LAYER');
            if (typeof req.job !== 'string' || !camera.jobs[req.job]) throw fail('\u8fd9\u6b21\u6df1\u5ea6\u8ba1\u7b97\u5df2\u7ecf\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002', 'BAD_REQUEST');
            if (camera.jobs[req.job].rigId !== rigB2.id) throw fail('\u8fd9\u6b21\u6df1\u5ea6\u8ba1\u7b97\u4e0d\u5c5e\u4e8e\u8fd9\u6bb5\u753b\u9762\u7684\u7a7a\u95f4\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002', 'BAD_REQUEST');
            owned(camera.jobs[req.job], c); ownedItems(camera.jobs[req.job]);
            return withUndo('\u5fb7\u8299 \u8fd0\u955c \u00b7 \u6df1\u5ea6\u5206\u5c42', function () {
                // (3.3) a depth build that fails half-way keeps its job and files: the cancel is verified, never assumed
                try { camera.depthBuild(c, rigB2, req.job); } catch (e) { try { if (!camera.cancel(req.job)) { e.partialMutation = true; e.cleanupError = 'Depth cancellation is not confirmed.'; } else e.rolledBack = true; } catch (cleanupError) { e.partialMutation = true; e.cleanupError = String(cleanupError); } throw e; }
                return info(rigB2, {depthAdded:true});
            });
        case 'update':
            l = target(req, true);mark('target');
            if (req.similarityMode !== undefined) {
                var simKey, simBad = !live.isLive(l) || typeof req.expectSig !== 'string' || !req.expectSig ||
                    req.depth !== undefined || req.depthFailed !== undefined;
                if (req.params) for (simKey in req.params) if (own(req.params,simKey)) simBad = true;
                if (simBad || (req.similarityMode !== 'direct' && req.similarityMode !== 'relative'))
                    throw fail('\u8bf7\u91cd\u65b0\u9009\u4e2d\u76f8\u4f3c\u5148\u878d\uff0c\u5355\u72ec\u5207\u6362\u76f8\u4f3c\u5ea6\u8c03\u8282\u3002', 'BAD_REQUEST');
                return withUndo('\u5fb7\u8299 \u00b7 \u5207\u6362\u76f8\u4f3c\u5ea6\u8c03\u8282', function () {
                    return info(live.update(l,{},null,null,undefined,{similarityMode:req.similarityMode}).layer);
                });
            }
            if (camera.isCam(l)) return camera.transaction(l,function(){return withUndo('\u5fb7\u8299 \u8fd0\u955c \u00b7 \u8c03\u6574', function () { return info(camera.update(l, req.params)); });});
            if (stack.isFx(l)) return withUndo('\u5fb7\u8299 \u00b7 \u8c03\u6574', function () { return journaled(function () { return info(stack.update(l, req.params)); }); });
            if (roto.isRoto(l)) return withUndo('\u5fb7\u8299 \u00b7 \u8c03\u6574', function () { return journaled(function () { return info(roto.update(l, merge(roto.params(l), req.params))); }); });
            return withUndo('\u5fb7\u8299 \u00b7 \u8c03\u6574', function () { var before = bridge.params(l), res;
                // (a live transition's update keeps its own journal or makes a new revision: jsx/live.jsx)
                if (live.isLive(l)) {
                    // 3.3 S5: the adapter's own parameters go to its writer, the rest to the live engine \u2014 the live engine first (its checks refuse before
                    // anything is written), then jsx/adapter33.jsx sync builds the effect comp anew when a writer parameter, the window, the \u8282\u594f curve or
                    // the OUT comp changed (a pasted copy's revision gets an effect comp of its own); a rebuild that fails after live changes says so
                    var lm = bridge.view(l), ap = null, lp = req.params, liveKeys = false, lk, out0 = lm && lm.assets ? lm.assets.output : null;
                    if (lm && lm.adapter && g.DoveAdapter) { ap = g.DoveAdapter.split(lm.adapter.type, req.params || {}); lp = ap.live; for (lk in lp) if (own(lp, lk)) liveKeys = true; }
                    if (ap && g.DoveAdapter.preflight) g.DoveAdapter.preflight(l,lm,ap.params,ap.live);
                    mark("patch");res = live.update(l, lp, null, null, undefined, {depth:req.depth === true, depthFailed:typeof req.depthFailed === 'string' ? req.depthFailed.slice(0, 300) : null});
                    if (ap) {
                        try { g.DoveAdapter.sync(l, ap.params, ap.any); }
                        catch (eSync) {
                            // (review r2 F3) a pasted copy is revised by the live engine even without live keys: only an unchanged OUT means nothing changed
                            if (liveKeys || req.depth === true || (res.meta && res.meta.assets && res.meta.assets.output !== out0)) { eSync.rolledBack = false; eSync.message = '\u4e3b\u53c2\u6570\u5df2\u6539\u597d\uff0c\u4f46\u7279\u6548\u5408\u6210\u6ca1\u80fd\u6309\u65b0\u53c2\u6570\u91cd\u5efa\uff1a' + String(eSync.message || eSync) + ' \u53ef\u7528 AE \u7684\u64a4\u9500\u9000\u56de\u8fd9\u4e00\u6b65\uff0c\u6216\u70b9\u300c\u5237\u65b0\u300d\u3002'; }
                            else eSync.rolledBack = true;   // nothing of the live engine changed and the old effect comp stands (adapter33 builds the new one first)
                            throw eSync;
                        }
                    }
                    mark("adapter");var afterUpdate = bridge.params(l);
                    if (mapChanged(before, afterUpdate) || req.depth === true ||
                            (!before.wriggle && afterUpdate.wriggle) || (!before.edgeGlow && afterUpdate.edgeGlow) ||
                            (!before.match && afterUpdate.match) || (!before.silhouette && afterUpdate.silhouette) ||
                            (!before.reveal && afterUpdate.reveal)) levels(res.layer);
                }
                else res = journaled(function () { return bridge.update(l, req.params); });
                mark('levels');return info(res.layer);
            });
        case 'select':
            // the panel's layer list: select that layer in AE (selection is not an undo step)
            l = target(req, false);
            stack.select(l);
            return info(l);
        case 'syncEnvelope':
        case 'customEnvelope':
        case 'restoreEnvelope':
            l=target(req,true);
            // 3.3 (S3): a live transition's \u4e3b\u5f3a\u5ea6 envelope (jsx/live.jsx): journaled, one undo step
            if (live.isLive(l)) {
                // R1b (S3 review I10): nothing to do (\u540c\u6b65 with nothing pending, \u6062\u590d on a linked synced skeleton) opens no undo group
                var le = live.envelope(l);
                if (req.action !== 'customEnvelope' && le.state === 'linked' && !le.pendingSync) return info(l);
                return withUndo('\u5fb7\u8299 \u00b7 ' + ENVELOPE_LABELS[req.action], function () { live.envelopeEdit(l, req.action); return info(l); });
            }
            throw fail('\u8fd9\u4e2a\u8f6c\u573a\u6ca1\u6709\u4e3b\u5f3a\u5ea6\u5305\u7edc\uff082.8.5 \u6216 S1 \u65f6\u671f\u5efa\u7acb\u7684\u8f6c\u573a\uff09\uff1a\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a\u540e\u624d\u6709\u3002', 'ENVELOPE_UNAVAILABLE');
        case 'locatePeak':
            l=target(req,false);
            if (live.isLive(l)) { var lp = live.envelope(l); if (typeof lp.time !== 'number') throw fail(lp.constant ? '\u4e3b\u5cf0\u5728\u8f6c\u573a\u8fb9\u7f18\uff0c\u6ca1\u6709\u4e24\u4fa7\u4f59\u91cf\uff0c\u4e3b\u5f3a\u5ea6\u6309\u5e38\u6570\u751f\u6548' : '\u8fd9\u4e2a\u8f6c\u573a\u6ca1\u6709\u4e3b\u5f3a\u5ea6\u5305\u7edc\uff082.8.5 \u6216 S1 \u65f6\u671f\u5efa\u7acb\u7684\u8f6c\u573a\uff09\uff1a\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a\u540e\u624d\u6709\u3002', 'ENVELOPE_UNAVAILABLE'); l.containingComp.time = lp.time; return info(l); }
            throw fail('\u8fd9\u4e2a\u8f6c\u573a\u6ca1\u6709\u4e3b\u5f3a\u5ea6\u5305\u7edc\uff082.8.5 \u6216 S1 \u65f6\u671f\u5efa\u7acb\u7684\u8f6c\u573a\uff09\uff1a\u70b9\u300c\u5237\u65b0\u300d\u91cd\u505a\u540e\u624d\u6709\u3002', 'ENVELOPE_UNAVAILABLE');
        case 'adapt':
            // \u91cd\u65b0\u9002\u914d: the analysis again, on the transition's own frames (a 2.8.1 one is upgraded by \u5237\u65b0 first)
            l = target(req, true, 'bridge'); c = l.containingComp; m = bridge.metadata(l);
            if (live.isLive(l)) {
                if (m.directLight) throw fail('\u8bf7\u5237\u65b0\u53d6\u5e27\u540e\u518d\u91cd\u65b0\u9002\u914d\u3002', 'NEEDS_FRAMES');
                var lst = bridge.status(l);
                if (lst.state !== 'ready' && lst.code !== 'PICTURE') throw fail((lst.reason || '\u8fd9\u4e2a\u8f6c\u573a\u9700\u8981\u5148\u5237\u65b0') + '\uff08\u91cd\u65b0\u9002\u914d\u8bfb\u7684\u662f\u8f6c\u573a\u7684\u4e24\u5f20\u5b9a\u683c\uff09', 'NEEDS_REFRESH');
            }
            if (live.isLive(l)) return withUndo('\u5fb7\u8299 \u00b7 \u91cd\u65b0\u9002\u914d', function () {
                var cur = bridge.params(l), analysis = analyseLive(c, {time:m.cut, aId:m.aId, bId:m.bId, explicit:m.explicit}, {transition:l}, m.window, cur), next, res;
                if (analysis.fallback) throw fail(analysis.error || 'AE \u6ca1\u80fd\u8bfb\u53d6\u8f6c\u573a\u7684\u5b9a\u683c\u753b\u9762\uff0c\u8bf7\u5148\u70b9\u300c\u5237\u65b0\u300d\u3002', 'NO_PICTURE');
                next = merge(withoutMaster(analysis.params), req.params);
                next.durationFrames = cur.durationFrames; next.peak = cur.peak;
                if (req.keepCurve) next.curve = cur.curve;
                // 3.3 S5 (review r2 F2): a card of the adapter keeps its writer parameters (the card's defaults in req.params are no re-fit), and
                // after the live engine's update its effect comp follows a revision (a pasted copy made its own OUT) through sync
                var aps = m.adapter && g.DoveAdapter ? g.DoveAdapter.split(m.adapter.type, next) : null;
                res = live.update(l, aps ? aps.live : next, null, null, undefined, {analysis:analysis.summary, analysed:analysis.analysed, auto:analysis.auto});
                if (aps) { try { g.DoveAdapter.sync(l, {}, false); } catch (eSync) { eSync.rolledBack = false; eSync.message = '\u91cd\u65b0\u9002\u914d\u5df2\u6539\u597d\u4e3b\u53c2\u6570\uff0c\u4f46\u7279\u6548\u5408\u6210\u6ca1\u80fd\u91cd\u5efa\uff1a' + String(eSync.message || eSync) + ' \u53ef\u7528 AE \u7684\u64a4\u9500\u9000\u56de\u8fd9\u4e00\u6b65\uff0c\u6216\u70b9\u300c\u5237\u65b0\u300d\u3002'; throw eSync; } }   // (review r3 F5) a pasted copy was revised: say so, as update does
                levels(res.layer);
                return info(res.layer, {analysisSummary:analysis.summary});
            });
            if (m.struct !== bridge.ownStruct) throw fail('\u65e7\u7248\u8f6c\u573a\uff08\u590d\u5236\u4e86\u6574\u4e2a\u5408\u6210\uff09\uff1a\u5148\u70b9\u300c\u5237\u65b0\u300d\u5347\u7ea7\u5230 2.8.2\uff0c\u518d\u91cd\u65b0\u9002\u914d\u3002', 'NEEDS_REFRESH');
            var seq = bridge.tools.item(m.assets.sequence);
            if (!(seq instanceof FootageItem)) throw fail('\u8f6c\u573a\u753b\u9762\u7684\u7d20\u6750\u88ab\u5220\u9664\u4e86\uff0c\u8bf7\u5148\u70b9\u300c\u5237\u65b0\u300d\u3002', 'NEEDS_REFRESH');
            return withUndo('\u5fb7\u8299 \u00b7 \u91cd\u65b0\u9002\u914d', function () {
                var cur = bridge.params(l), fd = c.frameDuration, analysis = analyseFrames(c, {time:m.cut, aId:m.aId, bId:m.bId, explicit:m.explicit}, seq, [m.sequence.first * fd, m.sequence.last * fd], cur, m.sequence.gain || 1, m.window), next, res;
                if (analysis.fallback) throw fail(analysis.error || 'AE \u6ca1\u80fd\u8bfb\u53d6\u8f6c\u573a\u7684\u753b\u9762\uff0c\u8bf7\u5148\u70b9\u300c\u5237\u65b0\u300d\u3002', 'NO_PICTURE');
                next = merge(analysis.params, req.params);
                next.durationFrames = cur.durationFrames; next.peak = cur.peak;
                if (req.keepCurve) next.curve = cur.curve;
                res = journaled(function () { return bridge.update(l, next); });
                res.meta.analysis = analysis.summary; res.meta.analysed = analysis.analysed; res.meta.auto = analysis.auto; bridge.save(res.layer, res.meta);
                levels(res.layer);
                return info(res.layer, {analysisSummary:analysis.summary});
            });
        case 'sample':
            // \u53d6\u8272: a 2.8.2 transition reads its own frames (A's last, B's third); a 2.8.x one its copy of the composition
            l = target(req, false, 'bridge'); c = l.containingComp; m = bridge.metadata(l);
            if (m.directLight) throw fail('\u8bf7\u5237\u65b0\u53d6\u5e27\u540e\u518d\u8bfb\u53d6\u989c\u8272\u3002', 'NEEDS_FRAMES');
            var sideA = req.side === 'A', shot = byId(c, sideA ? m.aId : m.bId), shots2 = shotPictures(m);
            if (!shots2 && !live.isLive(l) && m.struct === bridge.ownStruct) throw fail('\u8f6c\u573a\u7684\u753b\u9762\u5408\u6210\u88ab\u5220\u9664\u4e86\uff0c\u8bf7\u5148\u70b9\u300c\u5237\u65b0\u300d\u3002', 'NEEDS_REFRESH');
            if (!shot && !sideA) throw fail('\u627e\u4e0d\u5230\u8fd9\u4e2a\u955c\u5934\u3002', 'NO_SHOT');
            var fd = c.frameDuration, at2 = sideA ? Math.max(0, m.cut - fd) : Math.min(shot.outPoint - fd, m.cut + 2 * fd);
            return withUndo('\u5fb7\u8299 \u00b7 \u53d6\u8272', function () {
                var pr = live.isLive(l) ? live.probe(c, {transition:l}, m.cut) : null, picture, color;
                try { picture = pr ? pr.comp : (shots2 ? (sideA ? shots2.a : shots2.b) : (m.assets.scene ? bridge.tools.item(m.assets.scene) : c)); color = cuts.dominant(cuts.sampleComp(picture || c, at2, 4, 4)); }
                finally { if (pr) { try { cuts.release(); } catch (eRel) {} pr.done(); } }
                if (!color) throw fail('\u8fd9\u4e00\u5e27\u6ca1\u6709\u53ef\u53d6\u7684\u989c\u8272\u3002', 'NO_COLOR');
                return {color:color, side:sideA ? 'A' : 'B', shot:shot ? shot.name : (m.aName || '\u5207\u70b9\u524d\u753b\u9762')};
            });
        case 'frames':
            return frames(checkedComp(req), req);
        case 'remapCurve':
            c = checkedComp(req);
            var layer = remapLayer(c, req);
            if (!layer) throw fail('\u8bf7\u5728 AE \u91cc\u9009\u4e2d\u4e00\u4e2a\u5f00\u4e86\u65f6\u95f4\u91cd\u6620\u5c04\u7684\u56fe\u5c42\u3002', 'NO_REMAP');
            var r = bridge.curveFromRemap(layer);
            return {curve:r.curve, keys:r.keys, layerName:layer.name};
        case 'toggle':
            l = target(req, true);
            if (typeof req.enabled !== 'boolean') throw fail('\u5f00\u5173\u53c2\u6570\u65e0\u6548\u3002', 'BAD_REQUEST');
            return withUndo(req.enabled ? '\u5fb7\u8299 \u00b7 \u542f\u7528' : '\u5fb7\u8299 \u00b7 \u505c\u7528', function () { l.enabled = req.enabled; if (camera.isCam(l)) camera.touched(l); return info(l); });
        case 'repairRenderer':
            // \u517c\u5bb9\u6a21\u5f0f switched in the panel: every transition of the project follows the renderer now (2.8.1 did this on connect)
            return {repaired:bridge.repairGpu()};
        case 'checkAll':
            // \u68c0\u67e5\u5168\u90e8: every transition of the composition, the light fingerprint of what lies below it, labels, the renderer
            c = checkedComp(req);
            return withUndo('\u5fb7\u8299 \u00b7 \u68c0\u67e5\u5168\u90e8', function () { return bridge.checkAll(c, {}); });
        case 'clean':
            return cleanReviewable(req);
        case 'audioSources':
            c = checkedComp(req);
            return {sources:audio.choices(c),compId:c.id,projectKey:documentEpoch()};
        case 'audioInspect':
            c = checkedComp(req);
            if(req.audio && req.audio.scanFrame!==undefined && (req.atPlayhead!==true || !req.expect || typeof req.expect.time!=='number'))throw fail('整曲分析需要有效指针。','AUDIO_TARGET_CHANGED');
            cut = req.atPlayhead === true ? audioHead(c,req) : chosenCut(c);
            if(req.expect!==undefined){
                if(req.atPlayhead===true && req.expect && req.expect.bId===undefined)expectedAnchor(c,req.expect,{anchor:c.time});
                else expected(c,req.expect,cut);
            }
            var audioInfo=audio.inspect(c,cut,req.audio || {});
            if(req.atPlayhead && audioInfo.context && req.pair){
                var nearby=cuts.anchorAt(c,c.time,req.scope==='layer'?shotSelection(c):[],119*c.frameDuration);
                if(nearby && nearby.cut && nearby.cut.aId)audioInfo.context.editFrame=Math.round(nearby.cut.time/c.frameDuration);
            }
            audio.observe(c,req,audioInfo,documentEpoch(),SESSION);
            return audioInfo;
        case 'audioRender':
            // the composition's sound near the cut, rendered (audio only) to a short file the panel analyses
            c = checkedComp(req);
            if(req.audio && req.audio.scanFrame!==undefined && (req.atPlayhead!==true || !req.expect || typeof req.expect.time!=='number'))throw fail('整曲分析需要有效指针。','AUDIO_TARGET_CHANGED');
            cut = req.atPlayhead === true ? audioHead(c,req) : chosenCut(c);
            if(req.expect!==undefined){
                if(req.atPlayhead===true && req.expect && req.expect.bId===undefined)expectedAnchor(c,req.expect,{anchor:c.time});
                else expected(c,req.expect,cut);
            }
            // AE's Render Queue owns its own undo boundary. Grouping across render()
            // raises an Undo Group Mismatch in an interactive CEP session.
            return audio.render(c, cut, req.audio || {});
        case 'remove':
            l = target(req, true);
            if (camera.isCam(l)) return withUndo(camera.isRig(l) ? '\u5fb7\u8299 \u8fd0\u955c \u00b7 \u5220\u9664\u7a7a\u95f4' : '\u5fb7\u8299 \u8fd0\u955c \u00b7 \u5220\u9664\u8fd0\u955c', function () { var id = l.id; camera.remove(l); return {removed:true, targetId:id}; });
            if (stack.isFx(l)) return withUndo('\u5fb7\u8299 \u00b7 \u5220\u9664\u53e0\u52a0\u5c42', function () { var id = l.id; stack.remove(l); return {removed:true, targetId:id}; });
            if (roto.isRoto(l)) return withUndo(roto.isBase(l) ? '\u5fb7\u8299 \u00b7 \u5220\u9664 Roto \u5e95\u5c42' : '\u5fb7\u8299 \u00b7 \u5220\u9664 Roto \u8f6c\u573a', function () { var id = l.id; roto.remove(l); return {removed:true, targetId:id}; });
            return withUndo('\u5fb7\u8299 \u00b7 \u5220\u9664\u8f6c\u573a', function () { var id = l.id; bridge.remove(l); return {removed:true, targetId:id}; });
        default:
            throw fail('\u4e0d\u652f\u6301\u7684\u5fb7\u8299\u64cd\u4f5c\uff1a' + req.action, 'BAD_REQUEST');
        }
    }
    // 2.8.1: whatever an operation does, the user's selection in AE ends as it was. A layer the operation rebuilt is
    // stood in for by the one that replaced it (bridge.jsx / roto.jsx record that in g.DoveReplaced). Only the panel's
    // own select action changes the selection, and it is not a mutation.
    // (a build works in the comp its frames were rendered for, open in the viewer or not: that comp's selection is kept)
    function selectionComp(req) {
        var j = req && req.action === 'build' ? capture.job(String(req.job)) : null, jc = null;
        if (j) try { jc = app.project.itemByID(j.compId); } catch (e) { jc = null; }
        return jc instanceof CompItem ? jc : comp();
    }
    function keepSelection(req) {
        var c = selectionComp(req), ids = [], s, i;
        g.DoveReplaced = c ? {} : null;
        if (!c) return null;
        s = c.selectedLayers;
        for (i = 0; i < s.length; i++) ids.push(s[i].id);
        return {comp:c, ids:ids};
    }
    function restoreSelection(kept) {
        var want = {}, swap = g.DoveReplaced || {}, c = kept.comp, n = 0, i, id, l, hops, on;
        g.DoveReplaced = null;
        for (i = 0; i < kept.ids.length; i++) {
            id = kept.ids[i];
            for (hops = 0; swap['$' + id] && hops < 8; hops++) id = swap['$' + id];
            want['$' + id] = true;
        }
        // An effect-property update normally leaves the selection alone.
        // Accept only an exact, unique, still-selected set after replacements.
        var matched={}, selected, key, same=false;
        try {
            selected=c.selectedLayers;
            same=!!selected && selected.length===kept.ids.length;
            for(i=0;same && i<selected.length;i++) {
                l=selected[i];key='$'+l.id;
                if(l.selected!==true || !want[key] || matched[key])same=false;
                matched[key]=true;
            }
        } catch(unreadableSelection){ same=false; }
        if(same)return;
        try { n = c.numLayers; } catch (gone) { return; }
        for (i = 1; i <= n; i++) {
            try { l = c.layer(i); on = !!want['$' + l.id]; if (l.selected !== on) l.selected = on; } catch (ignore) {}
        }
    }
    // The one table of what changes the project (2.8.2, Codex's review: a read the panel took for a change could leave
    // a lock nobody released). A change's result is kept by its request id; a read is never kept, and js/bridge.js
    // gets the same table from hello. select changes only AE's selection (no undo step; as a change, the selection would be
    // put back when it ends), so it is a read.
    var MUTATIONS = {syncEnvelope:1,customEnvelope:1,restoreEnvelope:1,prepare:1, build:1, cancel:1, restyle:1, stack:1, rotoCapture:1, rotoPrepare:1, rotoBuild:1, rotoCancel:1, update:1, adapt:1, toggle:1, remove:1, sample:1, frames:1,
        camSync:1, repairRenderer:1, camPrepare:1, camBuild:1, camAdd:1, camCancel:1, camDepthPrepare:1, camDepthBuild:1, keyframeApply:1, keyframeRemove:1, keyframeBake:1, keyframeRestore:1, checkAll:1, clean:1, audioRender:1, purge:1};
    function mark(name){if(g.DoveRustHost && g.DoveRustHost.mark)g.DoveRustHost.mark(name);}
    function echo(r){
        if(!r || !r.identity)return null;
        var t=r.identity;
        return [r.id,r.abi,r.serial,t.build,t.client,t.project,t.session,t.action,t.comp,t.target,t.uid,t.revision,t.frame,t.input,t.cancelled];
    }
    var READS = {beforeFrames:1,previewPeak:1,recoveryState:1,locatePeak:1,camJobs:1, hello:1, status:1, read:1, selected:1, outcome:1, captureState:1, staleList:1, keyframeInspect:1, keyframeCopy:1, camStatus:1, audioSources:1, audioInspect:1, remapCurve:1, select:1};
    g.DoveCEP21 = {build:g.DoveBuild || '', mutations:MUTATIONS, reads:READS, dispatch:function (encoded) {
        var key = null, decoded, response, entered = false, kept = null;
        function runReply() {
            var data=run(req);
            if(kept) { restoreSelection(kept);kept=null;mark('selectionRestored'); }
            return codec.stringify({ok:true,data:data,rust:echo(req.rust),hostMs:g.DoveRustHost && g.DoveRustHost.finish ? g.DoveRustHost.finish():null});
        }
        try {
            if (typeof encoded !== 'string' || encoded.length > MAX_REQUEST) throw fail('\u8bf7\u6c42\u683c\u5f0f\u4e0d\u6b63\u786e\u3002', 'BAD_REQUEST');
            decoded = decodeURIComponent(encoded);
            var req = codec.parse(decoded);
            if (!req || typeof req !== 'object' || typeof req.action !== 'string') throw fail('\u7f3a\u5c11\u64cd\u4f5c\u540d\u79f0\u3002', 'BAD_REQUEST');
            if (typeof req.requestId !== 'string' || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(req.requestId)) throw fail('\u7f3a\u5c11\u8bf7\u6c42\u7f16\u53f7\u3002', 'BAD_REQUEST');
            if (req.action !== 'hello' && !signed(req)) throw fail('\u5fb7\u8299\u7ec4\u4ef6\u6821\u9a8c\u5931\u8d25\uff0c\u8bf7\u91cd\u65b0\u5b89\u88c5\u5fb7\u8299\u3002', 'SEALED');
            if (!MUTATIONS[req.action] && !READS[req.action]) throw fail('\u4e0d\u652f\u6301\u7684\u5fb7\u8299\u64cd\u4f5c\uff1a' + req.action, 'BAD_REQUEST');
            if (dispatching) throw fail('AE \u6b63\u5728\u5b8c\u6210\u4e0a\u4e00\u9879\u64cd\u4f5c\uff0c\u8bf7\u7a0d\u5019\u3002', 'BUSY');
            if (MUTATIONS[req.action] && typeof req.session === 'string' && req.session !== SESSION) throw fail('AE \u91cc\u7684\u5fb7\u8299\u5f15\u64ce\u91cd\u65b0\u542f\u52a8\u8fc7\uff0c\u9762\u677f\u8fd8\u505c\u5728\u4e0a\u4e00\u6b21\uff1a\u8bf7\u70b9\u300c\u91cd\u65b0\u8fde\u63a5\u300d\u540e\u518d\u64cd\u4f5c\u3002', 'SESSION_CHANGED');
            if (MUTATIONS[req.action]) {
                key = '$' + req.requestId;
                if (own(cache, key)) { if (cache[key].input !== decoded) throw fail('\u8bf7\u6c42\u7f16\u53f7\u91cd\u590d\u3002', 'BAD_REQUEST'); return cache[key].output; }
                if(own(seen,key))return codec.stringify({ok:false,rust:echo(req.rust),code:'OUTCOME_EXPIRED',error:'This request already ran; its detailed receipt expired. Inspect the existing result before a new operation.',unknownOutcome:true,rolledBack:false});
                if(seenOrder.length>=SEEN_MAX)return codec.stringify({ok:false,rust:echo(req.rust),code:'SESSION_LIMIT',error:'This engine session reached its receipt budget. Save the project and restart AE before another change.',unknownOutcome:false,rolledBack:false});
            }
            if(g.DoveRustHost)g.DoveRustHost.verify(req,!!MUTATIONS[req.action]);
            dispatching = true; entered = true;
            if(g.DoveRustHost && g.DoveRustHost.begin)g.DoveRustHost.begin(req);
            if (MUTATIONS[req.action]) {
                seen[key] = 'running'; seenOrder.push(key);
                if (req.action!=='purge') kept = keepSelection(req);mark("selection");
            }
            if ((req.action === 'read' || req.action === 'update' || req.action === 'selected' || req.action === 'previewPeak') && bridge.withViews) {
                response = bridge.withViews(runReply);
            } else response = runReply();
        } catch (e) {
            response = codec.stringify({ok:false, rust:echo(req && req.rust), error:e.message || String(e), code:e.code || 'HOST_REJECTED', unknownOutcome:!!e.partialMutation, rolledBack:!!e.rolledBack && !e.partialMutation,
                where:(e.fileName ? String(e.fileName).replace(/.*[\/\\]/, '') : '') + ':' + (e.line || '?')});
        } finally { if(entered && g.DoveRustHost && g.DoveRustHost.finish)g.DoveRustHost.finish(); if (kept) restoreSelection(kept); if (entered) dispatching = false; }
        if (key && entered && own(seen, key)) seen[key] = 'done';
        if (key && entered && !own(cache, key)) { cache[key] = {input:decoded, output:response}; order.push(key); if (order.length > 40) delete cache[order.shift()]; }
        return response;
    }};
})($.global.__DoveBoot || $.global);


