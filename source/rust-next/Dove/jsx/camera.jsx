/* \u5fb7\u8299 \u8fd0\u955c \u2014 the camera engine. ES3.
   One picture (a layer under the playhead) becomes a 3D scene: a precomp with a camera and the picture on two
   cards, its subject in front of its background (masks from the Roto engine), placed over the original layer,
   which is never touched. Every camera move is a null in the main comp tagged DOVE_CAM_V1|; the camera's
   expressions are rewritten from all the moves of the scene (js/cam-math.js), so moves stack and each one stays
   editable or deletable on its own. Recognition is by the tag in the layer comment only. */
(function (g) {
    var BR = g.DoveBridge, T = BR.tools, CU = g.DoveCuts, M = g.DoveCamMath, JSONX = g.DoveJSON;
    var VERSION = '3.4.0', MARK = 'DOVE_CAM_V1|', WORK = 640, MAXF = 600, LABEL = 15, CAMERA = '\u5fb7\u8299 \u00b7 \u6444\u50cf\u673a', MIRROR_MAX = 0.45;
    var TYPES = {push:'\u63a8\u8fd1', pull:'\u62c9\u8fdc', impact:'\u51b2\u51fb\u63a8\u955c', rotatePush:'\u65cb\u8f6c\u63a8\u8fdb', dollyZoom:'\u5e0c\u533a\u67ef\u514b', zoom:'\u955c\u5934\u53d8\u7126', pan:'\u5e73\u79fb', rise:'\u5347\u964d', orbit:'\u73af\u7ed5', breathe:'\u547c\u5438\u6f02\u79fb', handheld:'3D \u624b\u6301', whip:'\u7529\u955c'};
    // [key, label, min, max, default, digits, kind]
    var D_MOVE = [
        ['amount', '\u5e45\u5ea6', 0, 100, 50, 0], ['durationFrames', '\u65f6\u957f', 4, MAXF, 24, 0], ['hold', '\u4e4b\u540e\u4fdd\u6301', 0, 1, 1, 0, 'toggle'],
        ['angle', '\u65b9\u5411', -180, 180, 0, 0, 'dir'], ['side', '\u4fa7\u5411', 0, 1, 0, 0, 'choice'], ['roll', '\u65cb\u8f6c', 0, 30, 6, 0],
        ['bounce', '\u56de\u5f39', 0, 100, 40, 0], ['freq', '\u9891\u7387', 0.2, 6, 1.6, 1], ['seed', '\u968f\u673a', 1, 99, 1, 0]
    ];
    var D_RIG = [
        ['focal', '\u7126\u8ddd', 18, 120, 40, 0], ['parallax', '\u89c6\u5dee', 0, 100, 50, 0], ['dof', '\u666f\u6df1', 0, 1, 0, 0, 'toggle'], ['aperture', '\u5149\u5708', 0, 100, 40, 0],
        ['edge', '\u8865\u8fb9', 0, 2, 0, 0, 'choice'], ['split', '\u4e3b\u4f53\u5206\u5c42', 0, 1, 1, 0, 'toggle'], ['blur', '\u8fd0\u52a8\u6a21\u7cca', 0, 1, 1, 0, 'toggle'],
        ['layers', '\u6df1\u5ea6\u5206\u5c42', 0, 1, 0, 0, 'toggle'], ['fog', '\u6df1\u5ea6\u96fe', 0, 100, 0, 0], ['lensBlur', '\u540e\u671f\u666f\u6df1', 0, 100, 0, 0]
    ];
    var DEFAULT_CURVE = [[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]];
    var jobs = (g.DoveCamera && g.DoveCamera.jobs) || {};   // open jobs survive a reload of the engine (the panel may reconnect between the two steps)
    var editTxn = null, buildTxn = null;
    function builtItem(it) {
        if(!buildTxn||!it)return it;var id=it.id,p;
        if(!buildTxn.before[id]&&!buildTxn.owned[id]){buildTxn.owned[id]=true;buildTxn.items.push(id);p=it.parentFolder;if(p&&p!==app.project.rootFolder&&p instanceof FolderItem&&!buildTxn.before[p.id])builtItem(p);}
        return it;
    }
    function cameraComp(folder,like,name){return builtItem(T.newComp(folder,like,name));}
    function builtLayer(l){if(buildTxn)buildTxn.layers.push({comp:l.containingComp,id:l.id});return l;}
    // First creation owns its new graph until both the writer and Undo close have
    // returned. A failed cleanup keeps the prepared job and all surviving inputs.
    function buildTransaction(c,jobId,work) {
        if(buildTxn)return work();var job=jobs[jobId];if(!job)throw refusal('The camera creation job is unavailable.','BAD_REQUEST');
        var tx={before:{},owned:{},items:[],layers:[]},beforeLayers=[],blur=c.motionBlur,time=c.time,i,it,result,error=null,errors=[],keepPartial;
        for(i=1;i<=app.project.numItems;i++)tx.before[app.project.item(i).id]=true;
        for(i=1;i<=c.numLayers;i++)beforeLayers.push(c.layer(i).id);
        buildTxn=tx;try{result=work();}catch(e){error=e;}buildTxn=null;
        if(!error){delete jobs[jobId];return result;}keepPartial=!!error.partialMutation;
        for(i=tx.layers.length-1;i>=0;i--)try{var row=tx.layers[i],l=T.findLayer(row.comp,row.id);if(l)l.remove();if(T.findLayer(row.comp,row.id))throw Error('A created camera layer remains.');}catch(layerError){errors.push(String(layerError));}
        // Items may reference one another, but no pre-existing comp may consume
        // an item that this failed creation is about to remove.
        function removeOwned(id,folders){var q=T.item(id),users,k;if(!q||((q instanceof FolderItem)!==folders))return;if(folders){if(q.numItems)throw Error('A created camera folder is not empty.');}else{users=q.usedIn||[];for(k=0;k<users.length;k++)if(!tx.owned[users[k].id])throw Error('A created camera item still has an external user.');}q.remove();if(T.item(id))throw Error('A created camera item remains.');}
        for(i=tx.items.length-1;i>=0;i--)try{removeOwned(tx.items[i],false);}catch(itemError){errors.push(String(itemError));}
        for(i=tx.items.length-1;i>=0;i--)try{removeOwned(tx.items[i],true);}catch(folderError){errors.push(String(folderError));}
        try{c.motionBlur=blur;if(c.motionBlur!==blur||c.time!==time)throw Error('The original camera composition state changed.');var current=[];for(i=1;i<=c.numLayers;i++)current.push(c.layer(i).id);if(current.join('|')!==beforeLayers.join('|'))throw Error('The original layer topology was not restored.');}catch(stateError){errors.push(String(stateError));}
        // Refuse to delete a prepared input while a failed new graph survives.
        if(!errors.length)try{if(!cancel(jobId))throw Error('Camera input cancellation is not confirmed.');}catch(cancelError){errors.push(String(cancelError));}
        if(!errors.length)try{var expected={},actual={},a=job.assets;for(var key in tx.before)if(own(tx.before,key)&&Number(key)!==a.folder&&Number(key)!==a.plate&&Number(key)!==a.render)expected[key]=true;for(i=1;i<=app.project.numItems;i++)actual[app.project.item(i).id]=true;if(!sameState(actual,expected))throw Error('Camera project topology was not restored.');}catch(verifyError){errors.push(String(verifyError));}
        if(errors.length){job.partialBuild=true;jobs[jobId]=job;error.partialMutation=true;error.rollbackError=errors.join(' | ');}else{error.rolledBack=true;error.partialMutation=keepPartial;}
        throw error;
    }
    function copyState(v) { var a=[],i;if(v===undefined)return null;if(v===null||typeof v!=='object')return v;if(v instanceof Array||Object.prototype.toString.call(v)==='[object Array]'){for(i=0;i<v.length;i++)a.push(copyState(v[i]));return a;}throw Error('Unsupported camera property state.'); }
    function sameState(a,b) { if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;var k;for(k in a)if(own(a,k)&&(!own(b,k)||!sameState(a[k],b[k])))return false;for(k in b)if(own(b,k)&&!own(a,k))return false;return true; }
    function keyType(v) { var names=['LINEAR','BEZIER','HOLD'];for(var i=0;i<names.length;i++)if(v===KeyframeInterpolationType[names[i]])return names[i];throw Error('Unknown camera key interpolation.'); }
    function propertyState(p) {
        var s={expression:String(p.expression||''),enabled:p.expressionEnabled!==false,keys:[],value:null},i,j,k,v,n;
        if(!p.numKeys)s.value=copyState(p.valueAtTime(0,true));
        var methods=['keyInTemporalEase','keyOutTemporalEase','keyTemporalContinuous','keyTemporalAutoBezier','keyInSpatialTangent','keyOutSpatialTangent','keySpatialContinuous','keySpatialAutoBezier','keyRoving','keySelected','keyLabel'];
        for(i=1;i<=p.numKeys;i++){k={time:p.keyTime(i),value:copyState(p.keyValue(i)),input:keyType(p.keyInInterpolationType(i)),output:keyType(p.keyOutInterpolationType(i))};
            for(j=0;j<methods.length;j++){n=methods[j];if(typeof p[n]!=='function'||(/Spatial|Roving/.test(n)&&!p.isSpatial))continue;v=p[n](i);if(/Ease/.test(n)){var es=[];for(var z=0;z<v.length;z++)es.push([v[z].speed,v[z].influence]);v=es;}k[n]=copyState(v);}s.keys.push(k);
        }return s;
    }
    function rememberProperty(p) { if(!editTxn)return;for(var i=0;i<editTxn.props.length;i++)if(editTxn.props[i].property===p)return;editTxn.props.push({property:p,state:propertyState(p)}); }
    function setV(p,v) { rememberProperty(p);T.setV(p,v); }
    function setE(p,v) { rememberProperty(p);T.setE(p,v); }
    function restoreProperty(p,s) {
        var errors=[],i,j,k,a,b,n,setters={keyTemporalContinuous:'setTemporalContinuousAtKey',keyTemporalAutoBezier:'setTemporalAutoBezierAtKey',keySpatialContinuous:'setSpatialContinuousAtKey',keySpatialAutoBezier:'setSpatialAutoBezierAtKey',keyRoving:'setRovingAtKey',keySelected:'setSelectedAtKey',keyLabel:'setLabelAtKey'};
        try{p.expression='';while(p.numKeys)p.removeKey(p.numKeys);if(!s.keys.length)p.setValue(s.value);
            for(i=0;i<s.keys.length;i++){k=s.keys[i];p.setValueAtTime(k.time,k.value);}
            for(i=0;i<s.keys.length;i++){k=s.keys[i];if(k.keyInTemporalEase){a=[];b=[];for(j=0;j<k.keyInTemporalEase.length;j++)a.push(new KeyframeEase(k.keyInTemporalEase[j][0],k.keyInTemporalEase[j][1]));for(j=0;j<k.keyOutTemporalEase.length;j++)b.push(new KeyframeEase(k.keyOutTemporalEase[j][0],k.keyOutTemporalEase[j][1]));p.setTemporalEaseAtKey(i+1,a,b);}
                if(k.keyInSpatialTangent)p.setSpatialTangentsAtKey(i+1,k.keyInSpatialTangent,k.keyOutSpatialTangent);
                for(n in setters)if(own(setters,n)&&k[n]!==undefined)p[setters[n]](i+1,k[n]);
                // AE may convert LINEAR to BEZIER while applying temporal ease.
                p.setInterpolationTypeAtKey(i+1,KeyframeInterpolationType[k.input],KeyframeInterpolationType[k.output]);
            }
        }catch(e){errors.push(String(e));}
        // Expression and metadata restoration must continue even when a key fails.
        try{p.expression=s.expression;}catch(expressionError){errors.push(String(expressionError));}
        try{p.expressionEnabled=s.enabled;}catch(enabledError){errors.push(String(enabledError));}
        try{if(!sameState(propertyState(p),s))errors.push('Camera property restore mismatch.');}catch(readError){errors.push(String(readError));}
        if(errors.length)throw Error(errors.join(' | '));
    }
    function transaction(l,work) {
        if(editTxn)return work();var c=l.containingComp,m=metadata(l),rig=m.kind==='rig'?l:rigOf(c,m.rig),scene=rig?T.item(metadata(rig).assets.scene):null,tx={props:[],fields:[],newMoves:[]},i,j,result,error=null,errors=[];
        function keep(o,key){tx.fields.push({object:o,key:key,value:o[key]});}
        function structure(){var ids=[],q,k;for(k=1;k<=app.project.numItems;k++)ids.push(app.project.item(k).id);if(scene instanceof CompItem)for(k=1;k<=scene.numLayers;k++){q=scene.layer(k);ids.push('layer',q.id,q.source?q.source.id:0);var fx=q.property('ADBE Effect Parade');if(fx)for(var z=1;z<=fx.numProperties;z++)ids.push(fx.property(z).matchName,fx.property(z).name);}return ids.join('|');}
        var beforeStructure=structure();keep(c,'motionBlur');
        for(i=1;i<=c.numLayers;i++){var x=c.layer(i),meta=metadata(x);if(x===rig||(meta&&rig&&meta.kind==='move'&&meta.rig===metadata(rig).uid)){keep(x,'comment');keep(x,'inPoint');keep(x,'outPoint');keep(x,'enabled');keep(x,'motionBlur');}}
        if(scene instanceof CompItem){keep(scene,'motionBlur');for(i=1;i<=scene.numLayers;i++){var sl=scene.layer(i);keep(sl,'enabled');if(typeof sl.motionBlur==='boolean')keep(sl,'motionBlur');var effects=sl.property('ADBE Effect Parade');if(effects)for(j=1;j<=effects.numProperties;j++)keep(effects.property(j),'enabled');}}
        editTxn=tx;try{result=work();}catch(e){error=e;}editTxn=null;
        if(!error)return result;
        for(i=tx.props.length-1;i>=0;i--)try{restoreProperty(tx.props[i].property,tx.props[i].state);}catch(propError){errors.push(String(propError));}
        for(i=tx.newMoves.length-1;i>=0;i--){var added=tx.newMoves[i],newLayer=T.findLayer(added.comp,added.id);try{if(newLayer)newLayer.remove();if(T.findLayer(added.comp,added.id))throw Error('The appended camera move remains.');var privateSource=T.item(added.sourceId);if(privateSource){if(privateSource.usedIn.length)throw Error('The appended source is still referenced.');privateSource.remove();if(T.item(added.sourceId))throw Error('The appended source remains.');}}catch(addedError){errors.push(String(addedError));}}
        // All fields, especially comments, are attempted independently of key restoration.
        for(i=tx.fields.length-1;i>=0;i--)try{var f=tx.fields[i];f.object[f.key]=f.value;if(f.object[f.key]!==f.value)throw Error('Camera '+f.key+' restore mismatch.');}catch(fieldError){errors.push(String(fieldError));}
        try{if(structure()!==beforeStructure)errors.push('Camera graph changed; structural recovery is incomplete.');}catch(structureError){errors.push(String(structureError));}
        if(errors.length){error.partialMutation=true;error.rollbackError=errors.join(' | ');}else error.rolledBack=true;
        throw error;
    }

    function json() { return JSONX; }
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
    function round(v, d) { var s = Math.pow(10, d); return Math.round(v * s) / s; }
    function pad(i) { var s = String(i); while (s.length < 4) s = '0' + s; return s; }
    function stampId() { return 'Cam_' + (new Date()).getTime().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
    function cleanWith(D, p) {
        var q = {}, i, k, v;
        for (i = 0; i < D.length; i++) {
            k = D[i][0]; v = p && own(p, k) ? Number(p[k]) : D[i][4];
            if (typeof v !== 'number' || !isFinite(v)) v = D[i][4];
            q[k] = round(clamp(v, D[i][2], D[i][3]), D[i][5]);
        }
        return q;
    }
    // 2.8.2 removed the elements module. A scene made with 2.8.1 or earlier may still own element nulls in the main comp
    // (DOVE_EL_V1|, tied to the scene by its uid); they are only recognised, so the scene renders as before and goes with it.
    function oldElementsOf(c, uid) {
        var out = [], i, l, t, m;
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i); t = l.comment;
            if (typeof t !== 'string' || t.indexOf('DOVE_EL_V1|') !== 0) continue;
            try { m = json().parse(t.substring(11)); } catch (e) { m = null; }
            if (m && m.rig === uid) out.push({layer:l, meta:m});
        }
        return out;
    }
    function dropOldElements(c, uid) {
        var list = oldElementsOf(c, uid), i, k, a, it;
        for (i = list.length - 1; i >= 0; i--) {
            a = list[i].meta.assets || {};
            try { removeNull(list[i].layer); } catch (ignoreNull) {}
            for (k in a) if (own(a, k) && typeof a[k] === 'number') { it = T.item(a[k]); try { if (it && !(it instanceof FolderItem) && it.usedIn.length === 0) it.remove(); } catch (ignoreAsset) {} }
        }
    }
    function cleanMove(p, type) { var q = cleanWith(D_MOVE, p); q.curve = T.cleanCurve(p && own(p, 'curve') && p.curve instanceof Array ? p.curve : DEFAULT_CURVE); return M.extendMotion(p, q, type); }
    function cleanRig(p) { return cleanWith(D_RIG, p); }
    function moveDefaults() { return cleanMove({}); }
    function rigDefaults() { return cleanRig({}); }
    function typeOf(t) { if (typeof t !== 'string' || !own(TYPES, t)) throw Error('\u4e0d\u652f\u6301\u7684\u8fd0\u955c\u7c7b\u578b\u3002'); return t; }

    // ---------- tags ----------
    function metadata(l) {
        try {
            if (!l || typeof l.comment !== 'string' || l.comment.indexOf(MARK) !== 0) return null;
            var m = json().parse(l.comment.substring(MARK.length));
            return m && m.version === 1 && (m.kind === 'rig' || m.kind === 'move') ? m : null;
        } catch (e) { return null; }
    }
    function isCam(l) { return !!metadata(l); }
    function isRig(l) { var m = metadata(l); return !!m && m.kind === 'rig'; }
    function isMove(l) { var m = metadata(l); return !!m && m.kind === 'move'; }
    function save(l, m) { var text = MARK + json().stringify(m); if (l.comment !== text) l.comment = text; }
    function rigOf(c, uid) { for (var i = 1; i <= c.numLayers; i++) { var l = c.layer(i), m = metadata(l); if (m && m.kind === 'rig' && m.uid === uid) return l; } return null; }
    function rigFor(c, target) {
        for (var i = 1; i <= c.numLayers; i++) { var l = c.layer(i), m = metadata(l); if (m && m.kind === 'rig' && m.sourceId === target.id) return l; }
        return null;
    }
    // this scene's moves, top first (the order AE lists them)
    function movesOf(c, uid) {
        var out = [], i, l, m;
        for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); m = metadata(l); if (m && m.kind === 'move' && m.rig === uid) out.push({layer:l, meta:m}); }
        return out;
    }
    function topOfRig(c, uid) { var list = movesOf(c, uid); return list.length ? list[0].layer : null; }
    function frameAlign(c, t) { var fd = c.frameDuration; return Math.round(t / fd) * fd; }
    function spanOf(c, L) {
        var fd = c.frameDuration, first = Math.ceil(Math.max(0, L.inPoint) / fd - 1e-6), last = Math.ceil(Math.min(c.duration, L.outPoint) / fd - 1e-6) - 1;
        if (last - first < 3) throw refusal('\u8fd9\u4e2a\u56fe\u5c42\u592a\u77ed\uff0c\u653e\u4e0d\u4e0b\u8fd0\u955c\u3002', 'TOO_SHORT');
        return [first * fd, last * fd];
    }
    // The picture under the playhead: a selected shot (or the shot a selected Dove layer belongs to), else the top one.
    // A selected shot that another full-frame shot covers at the playhead is not what the viewer shows there (the
    // stepped edits this panel is used on stack whole clips): the covering shot is the picture to move (2.7.3).
    function findTarget(c, t, req) {
        var sel = c.selectedLayers, i, l, m, r, src;
        for (i = 0; i < sel.length; i++) {
            l = sel[i]; m = metadata(l);
            if (m && m.kind === 'rig') { src = T.findLayer(c, m.sourceId); if (src) return src; }
            if (m && m.kind === 'move') { r = rigOf(c, m.rig); if (r) { src = T.findLayer(c, metadata(r).sourceId); if (src) return src; } }
            if (CU.isShot(l)) return coveringShot(c, l, t) || l;
        }
        if (req && typeof req.targetId === 'number') { l = T.findLayer(c, req.targetId); if (l && CU.isShot(l)) return coveringShot(c, l, t) || l; }
        return CU.topAt(CU.shots(c), t);
    }
    // The topmost shot above `shot` that is active at t and fills the frame plainly, or null when `shot` is seen there.
    function coveringShot(c, shot, t) {
        var list = CU.shots(c), i, l;
        for (i = 0; i < list.length; i++) {
            l = list[i];
            if (l.id === shot.id) return null;
            if (l.inPoint <= t + 0.000001 && t < l.outPoint - 0.000001 && fullFrame(c, l, t)) return l;
        }
        return null;
    }
    // Whole, untouched and at least frame-sized: opaque, unmasked, unmatted, normal blending, centred at 100% or more.
    function fullFrame(c, l, t) {
        try {
            var tr = l.property('ADBE Transform Group'), sc = tr.property('ADBE Scale').valueAtTime(t, false), ps = tr.property('ADBE Position').valueAtTime(t, false), an = tr.property('ADBE Anchor Point').valueAtTime(t, false);
            if (tr.property('ADBE Opacity').valueAtTime(t, false) < 99.5) return false;
            if (l.property('ADBE Mask Parade').numProperties > 0) return false;
            if (l.trackMatteLayer || (l.trackMatteType && l.trackMatteType !== TrackMatteType.NO_TRACK_MATTE)) return false;
            if (l.blendingMode !== BlendingMode.NORMAL || l.threeDLayer) return false;
            var rz = 0; try { rz = Math.abs(tr.property('ADBE Rotate Z').valueAtTime(t, false)) % 360; } catch (eRot) {}
            if (rz > 0.5 && rz < 359.5) return false;
            if (!(l.width * Math.abs(sc[0]) / 100 >= c.width - 0.5 && l.height * Math.abs(sc[1]) / 100 >= c.height - 0.5)) return false;
            if (Math.abs(ps[0] - c.width / 2) > c.width * 0.01 || Math.abs(ps[1] - c.height / 2) > c.height * 0.01) return false;
            if (Math.abs(an[0] - l.width / 2) > l.width * 0.01 || Math.abs(an[1] - l.height / 2) > l.height * 0.01) return false;
            return true;
        } catch (e) { return false; }
    }
    function selectedCam(c) { var s = c.selectedLayers, i; for (i = 0; i < s.length; i++) if (isCam(s[i])) return s[i]; return null; }

    // ---------- files ----------
    function folderAt(path) { var f = new Folder(path); if (!f.exists && !f.create()) throw Error('\u65e0\u6cd5\u521b\u5efa\u6587\u4ef6\u5939\uff1a' + f.fsName); return f; }
    function jobDirs(stamp) {
        var base;
        if (app.project.file) { var pf = app.project.file; base = pf.parent.fsName + '/' + pf.name.replace(/\.aepx?$/i, '') + ' \u5fb7\u8299\u8fd0\u955c'; }
        else base = Folder.myDocuments.fsName + '/\u5fb7\u8299 \u8fd0\u955c';
        folderAt(base);
        var root = folderAt(base + '/' + stamp);
        return {root:root.fsName, frames:folderAt(root.fsName + '/frames').fsName, out:folderAt(root.fsName + '/out').fsName};
    }
    // Cancel only this session's still-pending job. An AE layer removal
    // cannot know which other saves or undo steps still refer to its media.
    function discardJobFiles(job) {
        if (!job || !job.cancelling || !job.id || jobs[job.id] !== job ||
                typeof job.dir !== 'string' || new Folder(job.dir).name !== job.id)
            throw Error('Unverified camera cancellation');
        var dir=job.dir;
        if (typeof dir !== 'string' || !/\u5fb7\u8299 ?\u8fd0\u955c[\/\\]Cam_[a-z0-9]+$/i.test(dir.replace(/[\/\\]+$/, ''))) throw Error('Camera cleanup path is not an owned job directory.');
        var root = new Folder(dir), subs = root.exists ? root.getFiles() : [], i, j, files;
        function removeChecked(entry){
            if (entry.exists && (!entry.remove() || entry.exists)) throw Error('Camera resource removal failed: '+entry.fsName);
        }
        for(i=0;i<subs.length;i++){
            if(subs[i] instanceof Folder){
                files=subs[i].getFiles();
                for(j=0;j<files.length;j++)removeChecked(files[j]);
            }
            removeChecked(subs[i]);
        }
        removeChecked(root);
    }
    function framesWritten(dir, n) {
        if (!dir) return true;
        for (var i = 0; i < n; i++) { var f = new File(dir + '/a_' + pad(i) + '.png'); if (!f.exists || f.length <= 0) return false; }
        return true;
    }
    function readJson(path) {
        var f = new File(path); if (!f.exists) return null;
        f.encoding = 'UTF-8'; f.open('r'); var s = f.read(); f.close();
        try { return json().parse(s); } catch (e) { return null; }
    }

    // ---------- step 1: render the picture for the subject masks ----------
    function prepare(c, target, p, maxFrames) {
        p = cleanRig(p);
        var fd = c.frameDuration, span = spanOf(c, target), total = Math.round((span[1] - span[0]) / fd) + 1;
        var cap = Math.max(8, Math.min(MAXF, Math.round(maxFrames || MAXF))), stride = Math.max(1, Math.ceil(total / cap)), n = Math.ceil(total / stride);
        var stamp = stampId(), made = [], i;
        try {
            var folder = app.project.items.addFolder('\u5fb7\u8299 \u8fd0\u955c \u00b7 ' + target.name); made.push(folder);
            var plate = cameraComp(folder, c, stamp + '_PLATE'); made.push(plate);
            var originalGate=p.edge===2 ? sourceGate(c,target) : null;
            T.copyShot(target, plate, {t0:span[0], t1:span[1]}, []).name = '\u753b\u9762';
            var job = {id:stamp, compId:c.id, targetId:target.id, clickedShot:T.snapshot(target), originalGate:originalGate, span:span, frames:n, stride:stride, params:p, size:[c.width, c.height], noMasks:!(p.split || p.layers),
                assets:{folder:folder.id, plate:plate.id, render:null}, dir:null, inDir:null, outDir:null};
            if (p.split || p.layers) {
                var k = Math.min(1, WORK / Math.max(c.width, c.height)), ww = Math.max(16, Math.round(c.width * k / 2) * 2), wh = Math.max(16, Math.round(c.height * k / 2) * 2);
                var render = app.project.items.addComp(stamp + '_RENDER', ww, wh, 1, c.duration, c.frameRate); render.parentFolder = folder; made.push(render);
                var nested = render.layers.add(plate), tr = nested.property('ADBE Transform Group');
                tr.property('ADBE Scale').setValue([k * 100, k * 100]); tr.property('ADBE Position').setValue([ww / 2, wh / 2]);
                if (g.DoveCapture) g.DoveCapture.gain(nested, g.DoveCapture.writeGain());   // 2.8.2: a 32 bpc project writes a tenth as bright
                var dirs = jobDirs(stamp);
                for (i = 0; i < n; i++) render.saveFrameToPng(Math.min(span[1], span[0] + i * stride * fd), new File(dirs.frames + '/a_' + pad(i) + '.png'));
                job.assets.render = render.id; job.dir = dirs.root; job.inDir = dirs.frames; job.outDir = dirs.out; job.size = [ww, wh];
            }
            jobs[stamp] = job;
            return job;
        } catch (e) {
            for (var j = made.length - 1; j >= 0; j--) try { made[j].remove(); } catch (ignore) {}
            throw e;
        }
    }
    function cancel(jobId) {
        var job = jobs[jobId]; if (!job) return false;
        job.cancelling=true;
        if(job.partialBuild){var partial=refusal('The depth writer left owned changes. Preserve its resources and resolve the original operation before cleanup.','CAMERA_CLEANUP');partial.partialMutation=true;throw partial;}
        var t0 = new Date().getTime(), ready = !!job.noMasks;
        while (!ready && new Date().getTime() - t0 < 30000) { ready = framesWritten(job.inDir, job.frames); if (!ready) $.sleep(250); }
        if (!ready) return false;
        var list = [job.assets.render, job.kind === 'depth' ? null : job.assets.plate], i, it, errors=[];
        for (i = 0; i < list.length; i++) try{it = list[i] ? T.item(list[i]) : null;if(it){it.remove();if(T.item(list[i]))throw Error('Owned camera item remains: '+list[i]);}}catch(removeError){errors.push(String(removeError));}
        if(job.kind!=='depth')try{it=T.item(job.assets.folder);if(it instanceof FolderItem){if(it.numItems!==0)throw Error('Owned camera folder still contains incomplete build items.');it.remove();if(T.item(job.assets.folder))throw Error('Owned camera folder remains.');}}catch(folderError){errors.push(String(folderError));}
        // Do not unlink disk resources while an AE item that may consume them remains.
        if(!errors.length&&job.dir)try{discardJobFiles(job);}catch(fileError){errors.push(String(fileError));}
        if(errors.length){var failed=Error(errors.join('; '));failed.code='CAMERA_CLEANUP';failed.partialMutation=true;failed.cleanupError=failed.message;throw failed;}
        delete jobs[jobId];
        return true;
    }

    // ---------- step 2: the scene ----------
    function sequenceError() {
        return refusal('遮罩或深度图的编号、帧数或帧率与镜头不一致，请重新分析。','CAMERA_SEQUENCE_INVALID');
    }
    function sequenceInput(first, expected) {
        var f=new File(first),dir=f.parent,match=/^(amask_|depth_)0000\.png$/.exec(f.name);
        if(!match||!dir||!dir.exists||dir.alias||f.alias||!f.exists||!(f.length>0)||
            typeof expected!=='number'||expected%1!==0||expected<2||expected>MAXF)throw sequenceError();
        var list=dir.getFiles(),seen={},i,leaf,number,count=0,prefix=match[1];
        for(i=0;i<list.length;i++) {
            leaf=list[i];number=/^(amask_|depth_)(\d+)\.png$/i.exec(leaf.name);
            if(!number||number[1].toLowerCase()!==prefix)continue;
            if(!(leaf instanceof File)||leaf.alias||!(leaf.length>0)||Number(number[2])>=expected||
                leaf.name!==prefix+pad(Number(number[2]))+'.png'||seen['$'+number[2]])throw sequenceError();
            seen['$'+number[2]]=true;count++;
        }
        if(count!==expected)throw sequenceError();
        return f;
    }
    function importSequence(first, folder, fps, name, expected) {
        // An alphabetic import also consumes depth_preview.png and, in
        // combined jobs, may pick up the other map family in this folder.
        var f=sequenceInput(first,expected),io=new ImportOptions(f);
        if(!(fps>0)||!isFinite(fps)||!io.canImportAs(ImportAsType.FOOTAGE))throw sequenceError();
        io.importAs=ImportAsType.FOOTAGE;io.sequence=true;io.forceAlphabetical=false;
        var existing={},j;
        if(!buildTxn)for(j=1;j<=app.project.numItems;j++)existing['$'+app.project.item(j).id]=true;
        var it=builtItem(app.project.importFile(io));
        if(!it||(buildTxn?buildTxn.before[it.id]:existing['$'+it.id]))throw sequenceError();
        try {
            if(!it||!it.file||it.file.fsName!==f.fsName||it.footageMissing||it.mainSource.isStill)throw sequenceError();
            it.mainSource.conformFrameRate=fps;
            var fd=it.frameDuration,n=it.duration/fd;
            if(!(fd>0)||!isFinite(n)||Math.abs(n-expected)>0.0001||Math.abs(fd*fps-1)>0.0001)throw sequenceError();
            it.parentFolder=folder;it.name=name;
        } catch(badSequence) {
            // The first build is covered by the graph transaction. A later
            // depth pass owns only this new, as yet unattached item.
            if(!buildTxn&&it)try{if(it.usedIn.length===0)it.remove();}catch(keepForReview){}
            throw badSequence;
        }
        return it;
    }
    function footageLayer(comp, ft, name, span0, W, H) {
        var l = comp.layers.add(ft); l.name = name; l.startTime = span0;
        var k = W / Math.max(1, ft.width);
        l.property('ADBE Transform Group').property('ADBE Scale').setValue([k * 100, k * 100]);
        l.property('ADBE Transform Group').property('ADBE Position').setValue([W / 2, H / 2]);
        return l;
    }
    // Matte sizes are in frame pixels (2.7.3): the blurs render in the mask layer's own pixels before its scale k, so the
    // values are divided by k. Until 2.7.2 they were multiples of k instead (10.5 and 42 mask pixels under a 360-px mask of
    // a 1080-px frame, three times that on screen), which left a wide soft ring of fill around the subject.
    var FEATHER = 0.0025, GROW = 0.012;
    function matteLayer(comp, masks, span0, W, H, hole) {
        var l = comp.layers.add(masks); l.name = 'Dove \u00b7 \u4e3b\u4f53\u906e\u7f69'; l.startTime = span0;
        var k = W / Math.max(1, masks.width);
        l.property('ADBE Transform Group').property('ADBE Scale').setValue([k * 100, k * 100]);
        l.property('ADBE Transform Group').property('ADBE Position').setValue([W / 2, H / 2]);
        if (hole) {
            // the hole in the smear source: a few pixels wider than the subject, so its own colours do not fringe what fills the hole
            var grow = T.fx(l, 'ADBE Gaussian Blur 2', 'Dove \u5916\u6269'); T.setV(grow.property('ADBE Gaussian Blur 2-0001'), GROW * W / k); grow.property('ADBE Gaussian Blur 2-0003').setValue(1);
            var lv = T.fx(l, 'ADBE Easy Levels2', 'Dove \u5916\u6269\u91cf'); lv.property('ADBE Easy Levels2-0003').setValue(0); lv.property('ADBE Easy Levels2-0004').setValue(0.3);
        }
        var blur = T.fx(l, 'ADBE Gaussian Blur 2', 'Dove \u7fbd\u5316'); T.setV(blur.property('ADBE Gaussian Blur 2-0001'), FEATHER * W / k); blur.property('ADBE Gaussian Blur 2-0003').setValue(1);
        return l;
    }
    // The picture with the subject cut out. `grown`: the hole a little wider than the subject \u2014 the smear source, so the
    // subject's own colours do not bleed into the fill. Otherwise the hole is the subject itself: the visible background
    // keeps the original picture right up to the subject's edge, so nothing but real parallax ever shows the fill (2.7.3).
    function cutout(folder, c, plate, masks, span0, W, H, stamp, grown) {
        var pic = cameraComp(folder, c, stamp + (grown ? '_FILLSRC' : '_PIC')), pl = T.nest(pic, plate, '\u753b\u9762'), mk = matteLayer(pic, masks, span0, W, H, !!grown);
        T.setMatte(pl, mk, TrackMatteType.LUMA_INVERTED);
        return pic;
    }
    // What shows through the hole: the cut-out picture smeared into it (the widest smear lowest), the mirrored plate under everything.
    function smears(comp, pic, plate, W) {
        var fl = T.nest(comp, plate, '\u8865\u6d1e'), i;
        var tile = T.fx(fl, 'ADBE Tile', 'Dove \u955c\u50cf'); tile.property('ADBE Tile-0004').setValue(130); tile.property('ADBE Tile-0005').setValue(130); tile.property('ADBE Tile-0006').setValue(1);
        var fb = T.fx(fl, 'ADBE Gaussian Blur 2', 'Dove \u7cca\u5316'); T.setV(fb.property('ADBE Gaussian Blur 2-0001'), W * 0.035); fb.property('ADBE Gaussian Blur 2-0003').setValue(1);
        if (pic === plate) return;
        var radii = [0.16, 0.06, 0.02];
        for (i = 0; i < radii.length; i++) {
            var sm = T.nest(comp, pic, '\u8865\u6d1e ' + (i + 1)), gb = T.fx(sm, 'ADBE Gaussian Blur 2', 'Dove \u7cca\u5316');
            T.setV(gb.property('ADBE Gaussian Blur 2-0001'), W * radii[i]); gb.property('ADBE Gaussian Blur 2-0003').setValue(1);
            // the smear is solid wherever any colour reached, so nothing of the subject shows through from below
            var al = T.fx(sm, 'ADBE Easy Levels2', 'Dove \u8865\u5b9e'); al.property('ADBE Easy Levels2-0001').setValue(5); al.property('ADBE Easy Levels2-0004').setValue(0.12);
        }
    }
    // Only a static, opaque picture can prove how many pixels the original
    // shot has outside this comp. A matte, animated framing, another layer
    // or a source with unknown alpha must keep the established fallback.
    var WIDE = 'Dove \u00b7 \u753b\u5916\u539f\u7247';
    function gateTransform(l) {
        if (!l || !l.enabled || !l.source || l.parent || l.threeDLayer || l.adjustmentLayer ||
            l.guideLayer || l.hasTrackMatte || l.isTrackMatte || l.collapseTransformation ||
            l.preserveTransparency || l.source.pixelAspect !== 1 ||
            l.property('ADBE Mask Parade').numProperties || l.property('ADBE Effect Parade').numProperties ||
            (typeof BlendingMode !== 'undefined' && l.blendingMode !== BlendingMode.NORMAL)) return null;
        if (l.timeRemapEnabled && l.property('ADBE Time Remapping').expressionEnabled) return null;
        var tr = l.property('ADBE Transform Group');
        function value(k) {
            var p=tr.property(k);
            if (!p || p.isTimeVarying || p.numKeys || p.expressionEnabled || (k==='ADBE Position' && p.dimensionsSeparated)) return null;
            return p.value;
        }
        if (value('ADBE Rotate Z') !== 0 || value('ADBE Opacity') !== 100) return null;
        var a = value('ADBE Anchor Point'), p = value('ADBE Position'), s = value('ADBE Scale');
        return a && p && s ? {a:a,p:p,s:s} : null;
    }
    function opaqueSource(src) {
        if (!src || src.pixelAspect !== 1 || src.useProxy) return false;
        if (src instanceof CompItem) {
            if (src.numLayers !== 1) return false;
            var l=src.layer(1), tr=gateTransform(l);
            if (!tr || l.inPoint > 0.000001 || l.outPoint < src.duration-0.000001 ||
                    tr.s[0] !== 100 || tr.s[1] !== 100 || tr.a[0] !== tr.p[0] || tr.a[1] !== tr.p[1] ||
                    l.source.width !== src.width || l.source.height !== src.height) return false;
            src=l.source;
        }
        return src instanceof FootageItem && !src.useProxy && !src.footageMissing && src.hasVideo &&
            (src.mainSource.hasAlpha === false || (typeof AlphaMode!=='undefined' && src.mainSource.alphaMode===AlphaMode.IGNORE));
    }
    function sourceGate(c,l) {
        try {
            if (c.pixelAspect !== 1) return null;
            var tr=gateTransform(l);
            if (!tr || !opaqueSource(l.source)) return null;
            var box=M.plateBounds(c.width,c.height,l.source.width,l.source.height,tr.a,tr.p,tr.s);
            if (!box) return null;
            // Store numbers, never live AE objects. A subpixel change can
            // leave the rounded gate size exactly the same.
            box.framing=[c.width,c.height,l.source.id,l.source.width,l.source.height,
                tr.a[0],tr.a[1],tr.p[0],tr.p[1],tr.s[0],tr.s[1]];
            box.position=[tr.p[0]+box.dx,tr.p[1]+box.dy];
            return box;
        } catch (unknown) { return null; }
    }
    function checkedGate(c,target,plate,original) {
        if (!original) return null;
        var live=sourceGate(c,target), copied=sourceGate(c,plate.layer(1)), i, v=original.framing;
        for (i=0;i<v.length;i++) {
            if (!live || !copied || v[i]!==live.framing[i] || v[i]!==copied.framing[i])
                throw refusal('识别期间构图已改变，未写入运镜。','SOURCE_CHANGED');
        }
        return copied;
    }
    function outsidePlate(scene, c, folder, plate, bg, stamp, span, box) {
        var wide=cameraComp(folder,c,stamp+'_GATE');
        wide.width=box.width;wide.height=box.height;
        var picture=T.copyShot(plate.layer(1),wide,{t0:span[0],t1:span[1]},[]);
        picture.name=WIDE;
        picture.property('ADBE Transform Group').property('ADBE Position').setValue(box.position);
        // The centre comes from the very same neutral plate or subject cut.
        // The original plate, masks, camera geometry and depth path stay native size.
        if (bg!==plate) T.nest(wide,bg,'\u4e2d\u5fc3\u80cc\u666f');
        var l=T.nest(scene,wide,WIDE);l.threeDLayer=true;l.label=LABEL;
        l.property('ADBE Transform Group').property('ADBE Anchor Point').setValue([box.width/2,box.height/2,0]);
        T.fx(l,'ADBE Tile','Dove \u8865\u8fb9').property('ADBE Tile-0006').setValue(1);
        return wide;
    }
    function build(c, jobId, move, frames) {
        if(!buildTxn)return buildTransaction(c,jobId,function(){return build(c,jobId,move,frames);});
        var job = jobs[jobId]; if (!job) throw Error('\u8fd9\u6b21\u8bc6\u522b\u5df2\u7ecf\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
        if(job.cancelling)throw refusal('Camera cancellation is draining; this job cannot build.','CAMERA_CANCELLED');
        var target = T.findLayer(c, job.targetId); if (!target) throw Error('\u90a3\u6bb5\u753b\u9762\u5df2\u7ecf\u4e0d\u5728\u4e86\u3002');
        if(job.clickedShot && !T.snapshotMatches(target,job.clickedShot))
            throw refusal('识别期间镜头已改变，未写入运镜。','SOURCE_CHANGED');
        var fd = c.frameDuration, W = c.width, H = c.height, p = job.params, folder = T.item(job.assets.folder), plate = T.item(job.assets.plate), stamp = job.id, i;
        var gateBox=p.edge===2 ? checkedGate(c,target,plate,job.originalGate) : null;
        var masks = null, subject = [W / 2, H / 2], info = null, subjectBox = null;
        if (p.split && job.outDir && new File(job.outDir + '/amask_0000.png').exists) {
            masks = importSequence(job.outDir + '/amask_0000.png', folder, c.frameRate / job.stride, 'Dove \u00b7 \u4e3b\u4f53\u906e\u7f69 ' + stamp, job.frames);
            info = readJson(job.outDir + '/subject.json');
            if (info && info.found === false) { try { masks.remove(); } catch (ignore) {} masks = null; }
            else if (info && info.center) { subject = [clamp(info.center[0], 0, 1) * W, clamp(info.center[1], 0, 1) * H]; if (info.box && info.box.length === 4) subjectBox = info.box; }
        }
        var scene = cameraComp(folder, c, '\u5fb7\u8299 \u8fd0\u955c \u00b7 ' + target.name), subj = null, pic = null, fillSrc = null, bg;
        if (masks) {
            subj = cameraComp(folder, c, stamp + '_SUBJ');
            var a = T.nest(subj, plate, '\u753b\u9762'), ma = matteLayer(subj, masks, job.span[0], W, H, false);
            T.setMatte(a, ma, TrackMatteType.LUMA);
            // what is behind the subject: the picture with the subject cut out, over the picture smeared into a slightly wider hole
            pic = cutout(folder, c, plate, masks, job.span[0], W, H, stamp, false);
            fillSrc = cutout(folder, c, plate, masks, job.span[0], W, H, stamp, true);
            bg = cameraComp(folder, c, stamp + '_BG');
            smears(bg, fillSrc, plate, W);
            T.nest(bg, pic, '\u753b\u9762');
        } else bg = plate;
        // the scene: camera, subject card, background card
        var cam = scene.layers.addCamera(CAMERA, [W / 2, H / 2]);
        cam.autoOrient = AutoOrientType.NO_AUTO_ORIENT;
        var bgCard = T.nest(scene, bg, '\u80cc\u666f'); bgCard.threeDLayer = true; bgCard.label = LABEL;
        T.fx(bgCard, 'ADBE Tile', 'Dove \u8865\u8fb9').property('ADBE Tile-0006').setValue(1);
        var gateComp=gateBox ? outsidePlate(scene,c,folder,plate,bg,stamp,job.span,gateBox) : null;
        if (p.edge===2 && !gateComp) p.edge=0;
        var subjCard = null;
        if (subj) { subjCard = T.nest(scene, subj, '\u4e3b\u4f53'); subjCard.threeDLayer = true; subjCard.label = LABEL; subjCard.moveBefore(bgCard); }
        var plain = T.nest(scene, plate, '\u539f\u753b'); plain.label = LABEL; plain.moveToBeginning();   // 2D: pixel-exact while the camera rests
        cam.moveToBeginning();
        var host = builtLayer(c.layers.add(scene)); host.name = '\u5fb7\u8299 \u8fd0\u955c \u00b7 ' + target.name; host.label = LABEL;
        host.startTime = 0; host.inPoint = job.span[0]; host.outPoint = job.span[1] + fd;
        host.moveBefore(target);
        var m = {version:1, kind:'rig', uid:stamp, sourceId:target.id, sourceName:target.name, source:T.snapshot(target), span:job.span, size:[W, H], params:p, subject:subject, subjectBox:subjectBox,
            assets:{folder:folder.id, scene:scene.id, plate:plate.id, pic:pic ? pic.id : null, fillSrc:fillSrc ? fillSrc.id : null, subj:subj ? subj.id : null, bg:masks ? bg.id : null, masks:masks ? masks.id : null},
            job:{dir:job.dir, outDir:job.outDir, frames:job.frames, stride:job.stride, backend:info && info.backend ? info.backend : ''}, movesSig:''};
        if (gateComp) {m.assets.gate=gateComp.id;m.gate={width:gateBox.width,height:gateBox.height};}
        save(host, m);
        if (p.layers) {
            if (!job.outDir || !new File(job.outDir + '/depth_0000.png').exists)
                throw refusal('\u6df1\u5ea6\u7ed3\u679c\u7f3a\u5931\uff0c\u672a\u521b\u5efa\u5206\u5c42\u955c\u5934\u3002','CAMERA_DEPTH_MISSING');
            attachDepth(c, host, job.outDir, job.stride, job.frames);
        }
        var mv = null, note = {};
        if (!move) { write(c, host); T.tidySolidsFolder(); }   // a scene without a move yet: a still camera until one is added
        else mv = addMove(c, host, move, typeof job.clickedTime==='number' ? job.clickedTime : c.time, frames, note);
        var render = T.item(job.assets.render); try { if (render) render.remove(); } catch (ignore2) {}
        return {rig:host, move:mv, hint:note.hint || ''};
    }
    // A move: a null in the main comp from the playhead, as long as the chosen frames (inside the scene's span).
    // Without a frame count from the panel or the move itself, a move lasts one second of the composition (2.7.3;
    // the former fixed 24 frames were 0.4 s at 60 fps).
    function addMove(c, host, move, t, frames, note) {
        if(!editTxn)return transaction(host,function(){return addMove(c,host,move,t,frames,note);});
        var m = metadata(host), fd = c.frameDuration, type = typeOf(move.type), p = cleanMove(move.params || {}, type);
        var given = move.params && own(move.params, 'durationFrames') && isFinite(Number(move.params.durationFrames)) && Number(move.params.durationFrames) > 0;
        // Whole timeline samples, never float second differences (3.3: 60 fps dropped a frame). The window is 2.8.5's (05 Q6, 3.3 S7):
        // from the playhead, inside the scene, for the frames asked; with fewer than four frames left before the picture ends the
        // move keeps its length and ends with the picture, starting earlier \u2014 and `note.hint` tells the caller how far, so the
        // panel can say so instead of refusing (3.3's TOO_SHORT)
        var n = clamp(Math.round(frames || (given ? p.durationFrames : c.frameRate)), 4, MAXF), first = Math.round(m.span[0] / fd), last = Math.round(m.span[1] / fd);
        var asked = Math.round(t / fd), anchor = clamp(asked, first, last), end = Math.min(last, anchor + n - 1), start = anchor;
        if (end - start < 3) start = Math.max(first, end - (n - 1));
        var t0 = start * fd, t1 = end * fd;
        p.durationFrames = end - start + 1;
        // the hint counts from the frame the playhead is on (a playhead past the picture is clamped to its last frame first)
        var head = asked > last ? '\u64ad\u653e\u5934\u5df2\u5728\u753b\u9762\u4e4b\u5916\uff1a' : '\u753b\u9762\u5feb\u5230\u5934\u4e86\uff1a';
        if (note) { note.hint = asked > start ? head + '\u8fd9\u6bb5\u8fd0\u955c\u5f80\u524d\u632a\u4e86 ' + (asked - start) + ' \u5e27\uff0c\u5230\u753b\u9762\u7ed3\u675f\u4e3a\u6b62\u3002' : ''; }
        var l = builtLayer(c.layers.addNull(c.duration)), name = typeof move.name === 'string' && move.name ? move.name.substring(0, 24) : TYPES[type];builtItem(l.source);
        editTxn.newMoves.push({comp:c,id:l.id,sourceId:l.source.id});
        l.name = '\u5fb7\u8299 \u8fd0\u955c \u00b7 ' + name; l.label = LABEL; l.startTime = 0; l.inPoint = t0; l.outPoint = t1 + fd;
        try { l.source.name = '\u5fb7\u8299 \u8fd0\u955c \u00b7 \u63a7\u5236'; T.adopt(l, T.item(m.assets.folder)); } catch (ignore) {}   // (3.3 R4) marked as the folder's asset
        l.moveBefore(topOfRig(c, m.uid) || host);
        save(l, {version:1, kind:'move', uid:stampId(), rig:m.uid, type:type, preset:typeof move.preset === 'string' ? move.preset.substring(0, 40) : type, params:p, window:[t0, t1]});
        write(c, host); // The surrounding transaction restores only this operation's owned changes on failure.
        return l;
    }

    // ---------- depth: the background split into near / mid / far cards from Depth Anything's maps ----------
    // AE rebuilds the indexed Effect Parade on addProperty. All new
    // effects must exist before transaction() snapshots the tile fields.
    function installFog(card) {
        if (!card) return;
        var f = T.named(card, 'Dove \u96fe');
        if (!f) { f = T.fx(card, 'ADBE Tint', 'Dove \u96fe'); T.on(f, false); }
        if (f.matchName !== 'ADBE Tint') throw refusal('Dove \u96fe \u540d\u79f0\u88ab\u5176\u4ed6\u6548\u679c\u5360\u7528\u3002','CAMERA_FOG_CONFLICT');
    }
    function attachDepth(c, host, outDir, stride, expected) {
        var m = metadata(host), folder = T.item(m.assets.folder), scene = T.item(m.assets.scene), plate = T.item(m.assets.plate), W = m.size[0], H = m.size[1], stamp = m.uid;
        var dinfo = readJson(outDir + '/depth.json');
        if (!dinfo || !dinfo.thresholds || !new File(outDir + '/depth_0000.png').exists) throw Error('\u6ca1\u6709\u6df1\u5ea6\u7ed3\u679c\u3002');
        if(!expected)expected=dinfo.count||(dinfo.frames&&dinfo.frames.length);
        if((typeof dinfo.count==='number'&&dinfo.count!==expected)||
                (dinfo.frames&&dinfo.frames.length!==expected))throw sequenceError();
        var iz;
        for(iz=0;dinfo.frames&&iz<expected;iz++)
            if(!dinfo.frames[iz]||(typeof dinfo.frames[iz].i==='number'&&dinfo.frames[iz].i!==iz))throw sequenceError();
        var depthFt = importSequence(outDir + '/depth_0000.png', folder, c.frameRate / Math.max(1, stride), 'Dove \u00b7 \u6df1\u5ea6 ' + stamp, expected), thr = dinfo.thresholds;
        if (m.depth) detachDepth(c, host);
        // the picture with the subject cut out (the whole picture when there is no subject)
        var masks = m.assets.masks ? T.item(m.assets.masks) : null, pic = m.assets.pic ? T.item(m.assets.pic) : null, ownPic = false;
        if (!(pic instanceof CompItem)) { if (masks) { pic = cutout(folder, c, plate, masks, m.span[0], W, H, stamp + '_D', false); ownPic = true; } else pic = plate; }
        var fillSrc = m.assets.fillSrc ? T.item(m.assets.fillSrc) : null; if (!(fillSrc instanceof CompItem)) fillSrc = pic;
        function band(name, lo, hi) {
            var bc = cameraComp(folder, c, stamp + '_' + name), src = T.nest(bc, pic, '\u753b\u9762'), dm = footageLayer(bc, depthFt, 'Dove \u00b7 \u6df1\u5ea6\u6bb5', m.span[0], W, H);
            var lv = T.fx(dm, 'ADBE Easy Levels2', 'Dove \u6df1\u5ea6\u6bb5'); lv.property('ADBE Easy Levels2-0003').setValue(lo); lv.property('ADBE Easy Levels2-0004').setValue(hi);
            T.setMatte(src, dm, TrackMatteType.LUMA);
            return bc;
        }
        var near = band('NEAR', clamp(thr.near - 0.05, 0, 1), clamp(thr.near + 0.05, 0, 1)), mid = band('MID', clamp(thr.near + 0.05, 0, 1), clamp(thr.near - 0.05, 0, 1));
        var fill = cameraComp(folder, c, stamp + '_FILL'); smears(fill, fillSrc, plate, W);
        var bgCard = T.layerNamed(scene, '\u80cc\u666f'); if (!bgCard) throw Error('\u80cc\u666f\u5c42\u5df2\u88ab\u5220\u9664\u3002');
        bgCard.replaceSource(mid, false);
        var nearCard = T.nest(scene, near, '\u80cc\u666f\u00b7\u8fd1'); nearCard.threeDLayer = true; nearCard.label = LABEL; nearCard.moveBefore(bgCard);
        var farCard = T.nest(scene, fill, '\u80cc\u666f\u00b7\u8fdc'); farCard.threeDLayer = true; farCard.label = LABEL; farCard.moveAfter(bgCard);
        T.fx(farCard, 'ADBE Tile', 'Dove \u8865\u8fb9').property('ADBE Tile-0006').setValue(1);
        installFog(nearCard); installFog(bgCard); installFog(farCard);
        installFog(T.layerNamed(scene, '\u4e3b\u4f53'));
        // the lens blur: an adjustment layer below the camera, its map a hidden copy of the depth maps
        var dmap = footageLayer(scene, depthFt, 'Dove \u00b7 \u6df1\u5ea6\u56fe', m.span[0], W, H); dmap.enabled = false; dmap.moveToEnd();
        var lens = scene.layers.addSolid([1, 1, 1], 'Dove \u00b7 \u666f\u6df1', W, H, 1);builtItem(lens.source); lens.adjustmentLayer = true; lens.label = LABEL; try { T.adopt(lens, folder); } catch (ignore) {}   // (R4) marked
        T.fx(lens, 'ADBE Camera Lens Blur', 'Dove \u666f\u6df1');
        var cam = T.layerNamed(scene, CAMERA); lens.moveToBeginning(); if (cam) lens.moveAfter(cam);
        m = metadata(host);
        // the subject's depth frame by frame (the maps are normalised per frame): the lens blur's focus follows it
        var subjSeq = [], fi2; if (dinfo.frames && dinfo.frames.length) for (fi2 = 0; fi2 < dinfo.frames.length; fi2++) subjSeq.push(typeof dinfo.frames[fi2].subject === 'number' ? round(dinfo.frames[fi2].subject, 3) : null);
        m.depth = {thr:thr, subject:typeof dinfo.subject === 'number' ? dinfo.subject : null, mean:dinfo.mean || null, backend:dinfo.backend || '', stride:Math.max(1, stride || 1), subjSeq:subjSeq, assets:{depth:depthFt.id, pic:ownPic ? pic.id : null, near:near.id, mid:mid.id, fill:fill.id}};
        m.params.layers = 1; m.depthError = '';
        save(host, m);
        T.tidySolidsFolder();
        return m;
    }
    function detachDepth(c, host) {
        var m = metadata(host), scene = T.item(m.assets.scene), i, it, ids, bgCard, names = ['\u80cc\u666f\u00b7\u8fd1', '\u80cc\u666f\u00b7\u8fdc', 'Dove \u00b7 \u666f\u6df1', 'Dove \u00b7 \u6df1\u5ea6\u56fe'];
        if (!m.depth) return m;
        if (scene instanceof CompItem) {
            bgCard = T.layerNamed(scene, '\u80cc\u666f');
            if (bgCard) { var back = m.assets.bg ? T.item(m.assets.bg) : T.item(m.assets.plate); if (back) bgCard.replaceSource(back, false); var ft = T.named(bgCard, 'Dove \u96fe'); if (ft) ft.remove(); }
            var sc = T.layerNamed(scene, '\u4e3b\u4f53'); if (sc) { var ft2 = T.named(sc, 'Dove \u96fe'); if (ft2) ft2.remove(); }
            for (i = 0; i < names.length; i++) { it = T.layerNamed(scene, names[i]); if (it) { var src = null; try { src = it.source; } catch (e0) {} it.remove(); try { if (src && src.mainSource instanceof SolidSource && src.usedIn.length === 0) src.remove(); } catch (e1) {} } }
        }
        ids = [m.depth.assets.near, m.depth.assets.mid, m.depth.assets.fill, m.depth.assets.pic, m.depth.assets.depth];
        for (i = 0; i < ids.length; i++) { it = ids[i] ? T.item(ids[i]) : null; try { if (it) it.remove(); } catch (ignore) {} }
        // Retain depth maps for undo and earlier saves.
        delete m.depth; delete m.depthJob; m.params.layers = 0;
        save(host, m);
        return m;
    }
    // Depth for a scene that exists already: its picture rendered again for the depth model, then the bands attached.
    function depthPrepare(c, host, maxFrames) {
        var m = metadata(host), plate = T.item(m.assets.plate), folder = T.item(m.assets.folder), fd = c.frameDuration, span = m.span, total = Math.round((span[1] - span[0]) / fd) + 1;
        if (!(plate instanceof CompItem)) throw Error('\u8fd9\u6bb5\u753b\u9762\u7684\u7a7a\u95f4\u5df2\u4e0d\u5b8c\u6574\uff0c\u8bf7\u5220\u6389\u540e\u91cd\u65b0\u6dfb\u52a0\u3002');
        var cap = Math.max(8, Math.min(MAXF, Math.round(maxFrames || MAXF))), stride = Math.max(1, Math.ceil(total / cap)), n = Math.ceil(total / stride), stamp = stampId(), i;
        var W = c.width, H = c.height, k = Math.min(1, WORK / Math.max(W, H)), ww = Math.max(16, Math.round(W * k / 2) * 2), wh = Math.max(16, Math.round(H * k / 2) * 2);
        var render = app.project.items.addComp(stamp + '_DEPTH', ww, wh, 1, c.duration, c.frameRate); render.parentFolder = folder;
        var nested = render.layers.add(plate), tr = nested.property('ADBE Transform Group');
        tr.property('ADBE Scale').setValue([k * 100, k * 100]); tr.property('ADBE Position').setValue([ww / 2, wh / 2]);
        if (g.DoveCapture) g.DoveCapture.gain(nested, g.DoveCapture.writeGain());
        var dirs = jobDirs(stamp);
        for (i = 0; i < n; i++) render.saveFrameToPng(Math.min(span[1], span[0] + i * stride * fd), new File(dirs.frames + '/a_' + pad(i) + '.png'));
        var job = {id:stamp, kind:'depth', compId:c.id, rigId:host.id, span:span, frames:n, stride:stride, size:[ww, wh], assets:{folder:folder.id, render:render.id}, dir:dirs.root, inDir:dirs.frames, outDir:dirs.out};
        jobs[stamp] = job;
        return job;
    }
    function depthBuild(c, host, jobId) {
        var job = jobs[jobId]; if (!job || job.kind !== 'depth') throw Error('\u8fd9\u6b21\u6df1\u5ea6\u8ba1\u7b97\u5df2\u7ecf\u8fc7\u671f\uff0c\u8bf7\u91cd\u65b0\u70b9\u4e00\u6b21\u3002');
        if(job.cancelling)throw refusal('Camera cancellation is draining; this depth job cannot build.','CAMERA_CANCELLED');
        function projectItems(){var ids=[],i;for(i=1;i<=app.project.numItems;i++)ids.push(app.project.item(i).id);return ids.join(',');}
        var beforeItems=projectItems(),beforeComment=host.comment;
        try{var m = attachDepth(c, host, job.outDir, job.stride, job.frames);
            m.depthJob = {dir:job.dir}; save(host, m);
            var render = T.item(job.assets.render);if(render){render.remove();if(T.item(job.assets.render))throw Error('The depth capture render remains.');}
            write(c, host);delete jobs[jobId];return host;
        }catch(e){var changed=true;try{changed=projectItems()!==beforeItems||host.comment!==beforeComment;}catch(unreadableDepthState){}
            if(changed){job.partialBuild=true;e.partialMutation=true;e.cleanupError='Partial depth graph remains; imported resources were retained.';}throw e;}
    }

    // ---------- the camera: everything the moves add up to, baked into expressions ----------
    function moveModel(entry) {
        var m = entry.meta, p = m.params;
        return M.extendMotion(p, {type:m.type, amount:p.amount, window:m.window, hold:p.hold !== 0, curve:p.curve, angle:p.angle, side:p.side, roll:p.roll, bounce:p.bounce, freq:p.freq, seed:p.seed, enabled:!!entry.layer.enabled}, m.type);
    }
    function sigOf(models) { var s = [], i, x; for (i = 0; i < models.length; i++) { x = models[i]; s.push(x.type + ':' + (x.enabled ? 1 : 0) + ':' + x.window.join('-') + ':' + x.amount + ':' + x.side + ':' + x.angle + ':' + x.hold + (x.camMotion ? '@' + x.camMotion.join(',') : '')); } return s.join('|'); }
    // the moves' windows follow their layers in the timeline (a bar dragged in AE moves the move)
    // the window a move's bar shows now, or null while it still matches the stored one (read only)
    function barWindow(c, entry) {
        var l = entry.layer, m = entry.meta, fd = c.frameDuration, t0 = frameAlign(c, l.inPoint), t1 = frameAlign(c, l.outPoint) - fd;
        if (t1 < t0) t1 = t0;
        return Math.abs(t0 - m.window[0]) > fd / 2 || Math.abs(t1 - m.window[1]) > fd / 2 ? [t0, t1] : null;
    }
    function syncMove(c, entry) {
        var l = entry.layer, m = entry.meta, fd = c.frameDuration, w = barWindow(c, entry);
        if (w) { m.window = w; m.params.durationFrames = clamp(Math.round((w[1] - w[0]) / fd) + 1, 1, MAXF); save(l, m); }
    }
    function write(c, host) {
        var m = metadata(host), scene = T.item(m.assets.scene), fd = c.frameDuration, fps = c.frameRate, i;
        if (!(scene instanceof CompItem)) throw Error('\u8fd0\u955c\u7684\u9884\u5408\u6210\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u5220\u6389\u8fd9\u4e2a\u7a7a\u95f4\u540e\u91cd\u65b0\u6dfb\u52a0\u3002');
        var cam = T.layerNamed(scene, CAMERA), bgCard = T.layerNamed(scene, '\u80cc\u666f'), subjCard = T.layerNamed(scene, '\u4e3b\u4f53'), plain = T.layerNamed(scene, '\u539f\u753b');
        if (!cam || !bgCard) throw Error('\u8fd0\u955c\u7684\u6444\u50cf\u673a\u5df2\u88ab\u5220\u9664\uff0c\u8bf7\u5220\u6389\u8fd9\u4e2a\u7a7a\u95f4\u540e\u91cd\u65b0\u6dfb\u52a0\u3002');
        var list = movesOf(c, m.uid), models = [], W = m.size[0], H = m.size[1];
        for (i = 0; i < list.length; i++) { syncMove(c, list[i]); models.push(moveModel(list[i])); }
        var rig = {W:W, H:H, focal:m.params.focal, parallax:m.params.parallax, subject:m.subject}, geo = M.geometry(rig), ex = M.expressions(rig, models), active = 0;
        for (i = 0; i < models.length; i++) if (models[i].enabled) active++;
        var tr = cam.property('ADBE Transform Group'), pos = tr.property('ADBE Position'), ori = tr.property('ADBE Orientation'), opt = cam.property('ADBE Camera Options Group');
        var zoom = opt.property('ADBE Camera Zoom');
        setV(pos, [W / 2, H / 2, -geo.Z]); setV(ori, [0, 0, 0]); setV(zoom, geo.Z);
        if (active) { setE(pos, ex.position); setE(ori, ex.orientation); setE(zoom, ex.zoom); }
        if (plain) {
            // the plain 2D copy keeps rest frames pixel-exact; in a scene that still holds element cards from 2.8.1 or earlier
            // (the elements module is gone since 2.8.2) the cards must keep showing through it
            var hasElements = oldElementsOf(c, m.uid).length > 0;
            var restCheck = 'var c=thisComp.layer("' + CAMERA + '"),p=c.transform.position,o=c.transform.orientation;' +
                '(Math.abs(p[0]-' + T.num(W / 2) + ')<0.01&&Math.abs(p[1]-' + T.num(H / 2) + ')<0.01&&Math.abs(p[2]+' + T.num(geo.Z) + ')<0.01&&Math.abs(o[0])+Math.abs(o[1])+Math.abs(o[2])<0.001&&Math.abs(c.cameraOption.zoom-' + T.num(geo.Z) + ')<0.01)?100:0';
            // (off, not transparent: a 2D layer in the stack would split the 3D layers into groups AE does not depth-sort together)
            plain.enabled = !hasElements;
            setE(T.opacity(plain), active ? restCheck : '100');
        }
        // depth of field: focus follows the subject card
        var dof = opt.property('ADBE Camera Depth of Field'), fdist = opt.property('ADBE Camera Focus Distance'), ap = opt.property('ADBE Camera Aperture'), bl = opt.property('ADBE Camera Blur Level');
        setV(dof, m.params.dof ? 1 : 0);
        if (m.params.dof) { setE(fdist, 'length(transform.position,[' + T.num(geo.S[0]) + ',' + T.num(geo.S[1]) + ',' + T.num(geo.S[2]) + ']);'); setV(ap, geo.Z * 0.12 * m.params.aperture / 100); setV(bl, 100); }
        else setV(fdist, geo.Z - geo.ds);
        // the cards: depth, rest scale, and the overscan the moves need (mirrored margin first, then a zoom)
        var bgDepth = subjCard ? geo.db : 0;   // a lone card sits on the subject plane: pixel-exact at rest
        // Reject only a newly posed field of view when a ray no longer hits
        // the background. No finite mirror margin can cover such a frame.
        function rejectPlane() {
            throw refusal('\u673a\u4f4d\u8d85\u51fa\u753b\u9762\u53ef\u8986\u76d6\u7684\u8303\u56f4\uff0c\u8bf7\u51cf\u5c0f\u504f\u822a\u6216\u4fef\u4ef0\uff0c\u6216\u589e\u5927\u7126\u8ddd\u3002', 'CAMERA_PLANE');
        }
        var samples = M.coverage(rig, models, m.span[0], m.span[1], fps, bgDepth, rejectPlane), maxCov = 1, margin = 0, dyn = [], any = false;
        for (i = 0; i < samples.length; i++) maxCov = Math.max(maxCov, samples[i]);
        if (m.params.edge !== 1) margin = clamp(maxCov - 1 + 0.03, 0.04, MIRROR_MAX);
        for (i = 0; i < samples.length; i++) { dyn.push(Math.max(1, samples[i] / (1 + margin))); if (dyn[i] > 1.0005) any = true; }
        var tile = T.named(bgCard, 'Dove \u8865\u8fb9');
        if (tile) {
            var outW = Math.ceil((1 + 2 * margin) * W / 2) * 2, outH = Math.ceil((1 + 2 * margin) * H / 2) * 2;
            T.on(tile, m.params.edge !== 1); setV(tile.property('ADBE Tile-0004'), outW / W * 100); setV(tile.property('ADBE Tile-0005'), outH / H * 100);
        }
        function card(l, z0) {
            var t2 = l.property('ADBE Transform Group'), sc = t2.property('ADBE Scale'), base = (geo.Z + z0) / geo.Z * 100;
            setV(t2.property('ADBE Position'), [W / 2, H / 2, z0]);
            if (any) setE(sc, M.scaleExpression(geo, z0, dyn, m.span[0], fps)); else setV(sc, [base, base, base]);
            l.motionBlur = !!m.params.blur;
        }
        card(bgCard, bgDepth);
        if (m.assets.gate) {
            var gate=T.layerNamed(scene,WIDE), useGate=m.params.edge===2 && !m.depth;
            if (!gate || !gate.source || gate.source.id!==m.assets.gate || !m.gate || !gate.threeDLayer ||
                gate.source.width!==m.gate.width || gate.source.height!==m.gate.height)
                throw refusal('\u753b\u5916\u539f\u7247\u5df2\u6539\u53d8\uff0c\u8bf7\u68c0\u67e5\u8fd0\u955c\u9884\u5408\u6210\u3002','CAMERA_GATE_MISSING');
            var edgeTile=T.named(gate,'Dove \u8865\u8fb9');
            if (!edgeTile || edgeTile.matchName!=='ADBE Tile') throw refusal('\u753b\u5916\u8865\u8fb9\u7f3a\u5931\u3002','CAMERA_GATE_MISSING');
            T.on(gate,useGate);T.on(bgCard,!useGate);
            if (useGate) {
                card(gate,bgDepth);
                var extraW=Math.ceil((1+2*margin)*W/2)*2,extraH=Math.ceil((1+2*margin)*H/2)*2;
                var pw=gate.source.width, ph=gate.source.height;
                T.on(edgeTile,extraW>pw || extraH>ph);
                setV(edgeTile.property('ADBE Tile-0004'),Math.max(100,extraW/pw*100));
                setV(edgeTile.property('ADBE Tile-0005'),Math.max(100,extraH/ph*100));
            }
        }
        if (subjCard) card(subjCard, 0);
        var nearCard = T.layerNamed(scene, '\u80cc\u666f\u00b7\u8fd1'), farCard = T.layerNamed(scene, '\u80cc\u666f\u00b7\u8fdc'), lens = T.layerNamed(scene, 'Dove \u00b7 \u666f\u6df1'), dmap = T.layerNamed(scene, 'Dove \u00b7 \u6df1\u5ea6\u56fe');
        if (m.depth && nearCard && farCard) {
            card(nearCard, geo.db * 0.35); card(farCard, geo.db * 1.6);
            var ftile = T.named(farCard, 'Dove \u8865\u8fb9');
            if (ftile) { T.on(ftile, m.params.edge !== 1); setV(ftile.property('ADBE Tile-0004'), Math.ceil((1 + 2 * margin) * W / 2) * 2 / W * 100); setV(ftile.property('ADBE Tile-0005'), Math.ceil((1 + 2 * margin) * H / 2) * 2 / H * 100); }
            // fog: the farther the card, the more it fades into the picture's own haze colour
            var mean = m.depth.mean || [0.5, 0.5, 0.5], fogColor = [0.55 + 0.45 * mean[0], 0.55 + 0.45 * mean[1], 0.55 + 0.45 * mean[2], 1], fogAmts = [[nearCard, 0.12], [bgCard, 0.4], [farCard, 0.75]], fi;
            if (subjCard) fogAmts.push([subjCard, 0.04]);
            for (fi = 0; fi < fogAmts.length; fi++) {
                var ft = T.named(fogAmts[fi][0], 'Dove \u96fe');
                if (!ft || ft.matchName !== 'ADBE Tint') {
                    if (m.params.fog > 0) throw refusal('\u6df1\u5ea6\u96fe\u6548\u679c\u7f3a\u5931\uff0c\u8bf7\u68c0\u67e5\u8fd0\u955c\u9884\u5408\u6210\u3002','CAMERA_FOG_MISSING');
                    continue;
                }
                T.on(ft, m.params.fog > 0); setV(ft.property('ADBE Tint-0001'), fogColor); setV(ft.property('ADBE Tint-0002'), [1, 1, 1, 1]); setV(ft.property('ADBE Tint-0003'), m.params.fog * fogAmts[fi][1]);
            }
            if (lens && dmap) {
                var cl = T.named(lens, 'Dove \u666f\u6df1');
                T.on(lens, m.params.lensBlur > 0);
                if (cl) {
                    setV(cl.property('ADBE Camera Lens Blur-0001'), m.params.lensBlur / 100 * 0.03 * W); setV(cl.property('ADBE Camera Lens Blur-0010'), dmap.index);
                    // the focal distance is the subject's value in the map, in whatever range the effect gives the parameter
                    var fdp = cl.property('ADBE Camera Lens Blur-0013'), fdMax = 1; try { if (fdp.hasMax && fdp.maxValue > 1.5) fdMax = fdp.maxValue; } catch (ignoreMax) {}
                    var seq = m.depth.subjSeq, sst = (m.depth.stride || 1) * fd, times = [], vals = [], si;
                    if (seq && seq.length) for (si = 0; si < seq.length; si++) if (typeof seq[si] === 'number') { times.push(m.span[0] + si * sst); vals.push(clamp(seq[si], 0, 1) * fdMax); }
                    rememberProperty(fdp); while (fdp.numKeys) fdp.removeKey(1);
                    setV(cl.property('ADBE Camera Lens Blur-0011'), 1); setV(cl.property('ADBE Camera Lens Blur-0012'), 1); setV(cl.property('ADBE Camera Lens Blur-0014'), 0);
                    if (times.length > 1) fdp.setValuesAtTimes(times, vals); else setV(fdp, clamp(typeof m.depth.subject === 'number' ? m.depth.subject : 0.5, 0, 1) * fdMax);
                }
            }
        }
        scene.motionBlur = !!m.params.blur; host.motionBlur = !!m.params.blur;
        if (m.params.blur && !c.motionBlur) c.motionBlur = true;
        m.movesSig = sigOf(models); save(host, m);
        return m;
    }
    // Moves toggled or dragged in AE itself change the camera without the panel knowing. 2.8.2: camStatus only asks
    // needsSync only observes. An explicit editor action updates one rig.
    function needsSync(c,rigId) {
        var i, j, l, m, list, models, x, bw;
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i); if(typeof rigId==='number' && l.id!==rigId)continue;
            m = metadata(l); if (!m || m.kind !== 'rig') continue;
            try {
                list = movesOf(c, m.uid); models = [];
                for (j = 0; j < list.length; j++) { x = moveModel(list[j]); bw = barWindow(c, list[j]); if (bw) x.window = bw; models.push(x); }
                if (sigOf(models) !== m.movesSig) return true;
            } catch (ignore) {}
        }
        return false;
    }
    function repair(c) {
        var fixed = 0, i, l, m, models, list, j;
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i); m = metadata(l); if (!m || m.kind !== 'rig') continue;
            try {
                list = movesOf(c, m.uid); models = [];
                for (j = 0; j < list.length; j++) { syncMove(c, list[j]); models.push(moveModel(list[j])); }
                if (sigOf(models) !== m.movesSig) { write(c, l); fixed++; }
            } catch (ignore) {}
        }
        return fixed;
    }

    // ---------- edits ----------
    // a check that refuses before anything is written (2.8.5 review: coded, it reads as "nothing changed", not "unknown")
    function refusal(message, code) { var e = Error(message); e.code = code; return e; }
    function update(l, p) {
        if(!editTxn)return transaction(l,function(){return update(l,p);});
        var c = l.containingComp, m = metadata(l), fd = c.frameDuration;
        if (m.kind === 'move') {
            var q = cleanMove(p, m.type), rig = rigOf(c, m.rig); if (!rig) throw refusal('\u8fd9\u6bb5\u8fd0\u955c\u7684\u7a7a\u95f4\u5df2\u88ab\u5220\u9664\u3002', 'RIG_GONE');
            var rm = metadata(rig), t0 = m.window[0], t1 = Math.min(rm.span[1], t0 + (q.durationFrames - 1) * fd);
            if (Math.round((t1 - t0) / fd) < 3) throw refusal('\u8fd9\u91cc\u653e\u4e0d\u4e0b\u8fd9\u4e48\u77ed\u7684\u8fd0\u955c\u3002', 'TOO_SHORT');
            q.durationFrames = Math.round((t1 - t0) / fd) + 1;
            m.params = q; m.window = [t0, t1]; save(l, m);
            l.outPoint = t1 + fd;
            write(c, rig);
            return l;
        }
        var r = cleanRig(p); r.split = m.params.split;   // the layering was decided when the scene was built
        if (r.edge===2 && !m.assets.gate) r.edge=0;
        if (!r.layers && m.depth) { detachDepth(c, l); m = metadata(l); }
        r.layers = m.depth ? 1 : 0;   // on only once the depth pass has run
        m.params = r; save(l, m);
        write(c, l);
        return l;
    }
    function touched(l) { var c = l.containingComp, m = metadata(l); if (m.kind === 'move') { var rig = rigOf(c, m.rig); if (rig) write(c, rig); } else write(c, l); }
    function removeNull(l) { var src = null; try { src = l.source; } catch (e) {} l.remove(); try { if (src && src.usedIn.length === 0) src.remove(); } catch (ignore) {} }
    function remove(l) {
        var c = l.containingComp, m = metadata(l), i, it;
        if (m.kind === 'move') { var rig = rigOf(c, m.rig); removeNull(l); if (rig) write(c, rig); return; }
        var list = movesOf(c, m.uid);
        dropOldElements(c, m.uid);
        for (i = 0; i < list.length; i++) removeNull(list[i].layer);
        l.remove();
        var ids = [m.assets.scene, m.assets.gate, m.assets.subj, m.assets.bg, m.assets.pic, m.assets.fillSrc, m.assets.plate, m.assets.masks];
        if (m.depth && m.depth.assets) ids = ids.concat([m.depth.assets.near, m.depth.assets.mid, m.depth.assets.fill, m.depth.assets.pic, m.depth.assets.depth]);
        for (i = 0; i < ids.length; i++) { it = ids[i] ? T.item(ids[i]) : null; try { if (it) it.remove(); } catch (ignore) {} }
        it = T.item(m.assets.folder);
        try { if (it instanceof FolderItem) { for (i = it.numItems; i >= 1; i--) { var x = it.item(i); if (!(x instanceof CompItem) && x.usedIn && x.usedIn.length === 0) x.remove(); } if (it.numItems === 0) it.remove(); } } catch (ignore2) {}
        // The committed subject masks remain available to other AEP revisions.
        T.tidySolidsFolder();
    }
    function status(l) {
        var c = l.containingComp, m = metadata(l);
        if (m.kind === 'move') return rigOf(c, m.rig) ? {state:'ready'} : {state:'stale', reason:'\u8fd9\u6bb5\u8fd0\u955c\u7684\u7a7a\u95f4\u5df2\u88ab\u5220\u9664'};
        var src = T.findLayer(c, m.sourceId);
        if (!src) return {state:'stale', reason:'\u539f\u6765\u7684\u753b\u9762\u5df2\u88ab\u5220\u9664'};
        if (!(T.item(m.assets.scene) instanceof CompItem)) return {state:'stale', reason:'\u9884\u5408\u6210\u5df2\u88ab\u5220\u9664'};
        if (!T.snapshotMatches(src, m.source)) return {state:'stale', reason:'\u753b\u9762\u6709\u53d8\u52a8'};
        return {state:'ready'};
    }
    function describe(l) {
        var m = metadata(l);
        if (m.kind === 'rig') return {id:l.id, kind:'cam-rig', type:'', name:l.name, active:l.enabled};
        return {id:l.id, kind:'cam-move', type:m.type, name:l.name, active:l.enabled};
    }
    // what the panel shows for a scene: its moves and settings
    function rigInfo(c, host) {
        var m = metadata(host), list = movesOf(c, m.uid), moves = [], i;
        for (i = 0; i < list.length; i++) moves.push({id:list[i].layer.id, name:list[i].layer.name, type:list[i].meta.type, active:!!list[i].layer.enabled, window:list[i].meta.window});
        return {id:host.id, uid:m.uid, name:host.name, sourceName:m.sourceName, params:cleanRig(m.params), split:!!m.params.split, layered:hasPlanes(host), masks:!!m.assets.masks, gate:m.assets.gate && m.gate ? m.gate : null, span:m.span, moves:moves, backend:m.job ? m.job.backend : '',
            depth:m.depth ? {thresholds:m.depth.thr, subject:m.depth.subject, backend:m.depth.backend || ''} : null, depthError:m.depthError || ''};
    }
    function info(l) {
        var c = l.containingComp, m = metadata(l), st = status(l), host = m.kind === 'rig' ? l : rigOf(c, m.rig), ri = host ? rigInfo(c, host) : null;
        if (m.kind === 'move') {
            var bw = barWindow(c, {layer:l, meta:m}); if (bw) m.window = bw;   // shown as the bar is; stored by camSync / the next change
            return {targetId:l.id, instanceUid:m.uid, compId:c.id, name:l.name, mode:'cam-move', type:m.type, active:l.enabled, fps:1 / c.frameDuration, params:cleanMove(m.params, m.type), preset:m.preset || m.type,
                window:m.window, span:ri ? ri.span : null, rig:ri, state:st.state, reason:st.reason || '', depth:ri ? ri.moves.length : 0};
        }
        return {targetId:l.id, instanceUid:m.uid, compId:c.id, name:l.name, mode:'cam-rig', type:'', active:l.enabled, fps:1 / c.frameDuration, params:cleanRig(m.params), preset:'rig',
            window:m.span, span:m.span, rig:ri, state:st.state, reason:st.reason || '', depth:ri ? ri.moves.length : 0};
    }
    function hasPlanes(rig) {
        // Coordinates alone cannot separate two subjects. Verify the actual
        // scene cards before offering the zoom without a warning.
        function live(scene, name, id) {
            var layer = id && T.layerNamed(scene, name);
            return !!(layer && layer.enabled && layer.threeDLayer && layer.source && layer.source.id === id);
        }
        try {
            var m = metadata(rig), x = m.assets, d = m.depth && m.depth.assets, scene = T.item(x.scene);
            if (!scene || !m.params.parallax) return false;
            if (d) return live(scene, '\u80cc\u666f\u00b7\u8fd1', d.near) &&
                live(scene, '\u80cc\u666f', d.mid) && live(scene, '\u80cc\u666f\u00b7\u8fdc', d.fill) && !!T.item(d.depth);
            return !!(x.masks && T.item(x.masks)) && live(scene, '\u4e3b\u4f53', x.subj) &&
                (m.params.edge===2 && x.gate ? live(scene,WIDE,x.gate) : live(scene, '\u80cc\u666f', x.bg));
        } catch (missing) { return false; }
    }
    function statusInfo(c, req) {
        var target = null, rig = null, sel = selectedCam(c);
        try { target = findTarget(c, c.time, req); } catch (e) { target = null; }
        if (target) rig = rigFor(c, target);
        return {target:target ? {id:target.id, sourceId:target.source?target.source.id:null, name:target.name, inPoint:target.inPoint, outPoint:target.outPoint} : null,
            rig:rig ? {id:rig.id, uid:metadata(rig).uid, name:rig.name, moves:movesOf(c, metadata(rig).uid).length, layered:hasPlanes(rig)} : null, camId:sel ? sel.id : null};
    }

    g.DoveCamera = {
        version:VERSION, mark:MARK, types:TYPES, transaction:transaction, buildTransaction:buildTransaction, moveDefinitions:D_MOVE, rigDefinitions:D_RIG, moveDefaults:moveDefaults, rigDefaults:rigDefaults,
        metadata:metadata, isCam:isCam, isRig:isRig, isMove:isMove, findTarget:findTarget, rigFor:rigFor, rigOf:rigOf, prepare:prepare, cancel:cancel, build:build,
        addMove:addMove, write:write, repair:repair, needsSync:needsSync, update:update, touched:touched, remove:remove, status:status, describe:describe, info:info, statusInfo:statusInfo, jobs:jobs,
        depthPrepare:depthPrepare, depthBuild:depthBuild, attachDepth:attachDepth, detachDepth:detachDepth
    };
})($.global.__DoveBoot || $.global);

