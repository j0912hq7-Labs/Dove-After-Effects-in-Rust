/* Dove selected-keyframe host. ES3; the caller owns the undo group.
   Normal curve application leaves native keys alone. Explicit frame baking
   records native interpolation and values on the same property for restore.
   A same-property valueAtTime expression reads
   the pre-expression animation; the scripting API's second argument is used
   only by host-side validation, never by the expression API. */
(function (g) {
    // VERSION is the module version the host checks. FORMAT tags the expressions written into the user's
    // project and stays 2.7.1 while their layout is unchanged, so curves applied with 2.7.1 remain
    // recognised, updatable and removable by 2.7.2.
    var VERSION = '3.4.0', FORMAT = '2.7.1', MARK = '// DOVE_KEYFRAMES_' + FORMAT + ' ', HASH = '// DOVE_KEYFRAMES_HASH ', LABEL = 'Dove \u00b7 AE keyframes';
    var codec = g.DoveJSON || (typeof JSON !== 'undefined' ? JSON : null);
    var BAKED='value; // DOVE_BAKED_V1 ';
    function fail(code, reason) { var e = Error(reason); e.code = code; return e; }
    function array(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
    function finite(n) { return typeof n === 'number' && isFinite(n); }
    function hash(s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0; } return ('00000000' + h.toString(16)).slice(-8); }
    function json(v) { if (!codec) throw fail('NO_CODEC', 'Dove JSON codec is unavailable.'); return codec.stringify(v); }
    function model() { if (!g.DoveCurve) throw fail('NO_CURVE_MODEL', 'Dove curve model is unavailable.'); return g.DoveCurve; }
    function enumIs(v, name, group) { return v === name || (typeof group !== 'undefined' && group && v === group[name]); }
    function typeOf(p) {
        var v = p.propertyValueType, e = typeof PropertyValueType === 'undefined' ? null : PropertyValueType;
        var names = ['OneD','TwoD','ThreeD','TwoD_SPATIAL','ThreeD_SPATIAL','COLOR','SHAPE','TEXT_DOCUMENT'], i;
        for (i = 0; i < names.length; i++) if (enumIs(v, names[i], e)) return names[i];
        if (enumIs(v, 'MARKER', e)) return 'MARKER';
        if (enumIs(v, 'CUSTOM_VALUE', e)) return 'CUSTOM_VALUE';
        return 'UNSUPPORTED';
    }
    function simple(v, depth) {
        if (depth > 6) return '[depth]';
        if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
        if (typeof v === 'number') return finite(v) ? v : String(v);
        if (typeof v === 'undefined') return '[undefined]';
        if (array(v)) { var a = [], i; for (i = 0; i < v.length; i++) a.push(simple(v[i], depth + 1)); return a; }
        return String(v);
    }
    function signature(v, type) {
        if (type !== 'SHAPE' && type !== 'TEXT_DOCUMENT') return simple(v, 0);
        var names = type === 'SHAPE' ? ['vertices','inTangents','outTangents','closed','featherSegLocs','featherRelSegLocs','featherRadii','featherInterps','featherTensions','featherTypes','featherRelCornerAngles'] :
            ['text','font','fontFamily','fontStyle','fontSize','applyFill','fillColor','applyStroke','strokeColor','strokeWidth','strokeOverFill','justification','tracking','leading','autoLeading','baselineShift','horizontalScale','verticalScale','fauxBold','fauxItalic','allCaps','smallCaps','superscript','subscript','boxText','boxTextSize','boxTextPos','pointText','direction','digitSet','ligature','kerning','autoKernType','spaceBefore','spaceAfter','startIndent','endIndent','firstLineIndent','hangingRoman','everyLineComposer','tsume','fontBaselineOption','fontCapsOption','lineJoinType'];
        var out = {}, i, n; for (i = 0; i < names.length; i++) { n = names[i]; try { out[n] = simple(v[n], 0); } catch (e) { out[n] = '[unavailable]'; } }
        return out;
    }
    function locate(c, p) {
        var node = p, path = [], names = [], layer = null, guard = 0;
        while (node && guard++ < 100) {
            if (node.containingComp === c) { layer = node; break; }
            path.unshift([node.propertyIndex, String(node.matchName || '')]); names.unshift(String(node.name || node.matchName || 'Property'));
            node = node.parentProperty;
        }
        if (!layer && p.propertyGroup && finite(p.propertyDepth)) { layer = p.propertyGroup(p.propertyDepth); }
        if (!layer || layer.containingComp !== c) throw fail('PROPERTY_IDENTITY', 'Cannot identify the selected property and its layer.');
        return {layer:layer, path:path, label:names.join(' > ')};
    }
    function info(e) {
        return {layerId:e.layer.id === undefined ? null : e.layer.id, layerIndex:e.layer.index, layerName:String(e.layer.name), propertyPath:e.path,
            propertyName:e.label, matchName:String(e.p.matchName || ''), type:e.type, keyCount:e.keys.length, selectedKeyIndices:e.keys.slice(0), segments:e.segments.slice(0), owned:!!e.owned,baked:!!e.baked};
    }
    function reason(e, code, text) { var v = e && e.layer ? info(e) : {}; v.code = code; v.reason = text; return v; }
    // Stable layer IDs keep removal available after a harmless layer reorder.
    // The current layer index still participates in each inspection token below.
    function owner(c, e) { return {compId:c.id, layerId:e.layer.id === undefined ? null : e.layer.id, layerIndex:e.layer.id === undefined ? e.layer.index : null, path:e.path}; }
    function keySignature(p, index, type) {
        var out=[index,p.keyTime(index),signature(p.keyValue(index),type)], methods=['keyInInterpolationType','keyOutInterpolationType','keyInTemporalEase','keyOutTemporalEase','keyInSpatialTangent','keyOutSpatialTangent','keyTemporalContinuous','keyTemporalAutoBezier','keySpatialContinuous','keySpatialAutoBezier','keyRoving'],i,v,j,a;
        for(i=0;i<methods.length;i++) {
            try {
                if(!p[methods[i]]) { out.push('[unavailable]'); continue; }
                v=p[methods[i]](index);
                if(methods[i]==='keyInTemporalEase'||methods[i]==='keyOutTemporalEase') { a=[];for(j=0;j<v.length;j++)a.push([v[j].speed,v[j].influence]);out.push(a); }
                else out.push(simple(v,0));
            } catch(ignore) { out.push('[unavailable]'); }
        }
        return out;
    }
    function body(meta) {
        var s = '// Original native keys are preserved. Outside owned spans: original value.\n', i, span, start, end;
        for (i = 0; i < meta.spans.length; i++) s += model().code(meta.spans[i].curve, 'doveProgress' + i);
        s += 'function doveSecant(a,b,q){if(typeof a==="number")return a+(b-a)*q;var r=[],j;for(j=0;j<a.length;j++)r[j]=a[j]+(b[j]-a[j])*q;return r;}\n';
        if(meta.bounds && (meta.bounds[0]!==null || meta.bounds[1]!==null)) {
            s+='function doveBoundNumber(n){return '+(meta.bounds[0]!==null?'Math.max('+String(meta.bounds[0])+',':'')+(meta.bounds[1]!==null?'Math.min('+String(meta.bounds[1])+',':'')+'n'+(meta.bounds[1]!==null?')':'')+(meta.bounds[0]!==null?')':'')+';}\n';
            s+='function doveNativeBounds(v){if(typeof v==="number")return doveBoundNumber(v);var a=[],i;for(i=0;i<v.length;i++)a[i]=doveBoundNumber(v[i]);return a;}\n';
        }
        s += 'function doveRemap(){var q,a,b,v;\n';
        for (i = 0; i < meta.spans.length; i++) {
            span = meta.spans[i]; start = String(span.startTime); end = String(span.endTime);
            s += 'if(time>=' + start + '&&time<=' + end + '){q=doveProgress' + i + '((time-(' + start + '))/(' + end + '-(' + start + ')));';
            if (meta.type === 'SHAPE' || meta.type === 'TEXT_DOCUMENT') s += 'q=Math.max(0,Math.min(1,q));v=thisProperty.valueAtTime((' + start + ')+(' + end + '-(' + start + '))*q);';
            else s += 'if(q<0||q>1){a=thisProperty.valueAtTime(' + start + ');b=thisProperty.valueAtTime(' + end + ');v=doveSecant(a,b,q);}else v=thisProperty.valueAtTime((' + start + ')+(' + end + '-(' + start + '))*q);';
            // Both policies retain a defensive runtime bound if native keys/source change later.
            if (meta.domain) s += 'v=Math.max(' + String(meta.domain[0]) + ',Math.min(' + String(meta.domain[1]) + ',v));';
            if(meta.bounds && (meta.bounds[0]!==null || meta.bounds[1]!==null)) s+='v=doveNativeBounds(v);';
            s += 'return v;}\n';
        }
        return s + 'return value;}\ndoveRemap();';
    }
    // ExtendScript prints fewer digits than it holds in a Number. Calculate
    // tangents from the serialized coordinates that will survive a reopen.
    function expression(meta) { var m = json(meta), b = body(codec.parse(m)); return MARK + m + '\n' + HASH + hash(m + '\n' + b) + '\n' + b; }
    function sameBody(actual,expected){
        if(actual===expected)return true;
        // Early 2.7.1 expressions derived M before serializing their points.
        // Only accept small differences in those literals after verifying
        // the original full checksum. X, Y, timing and code must match exactly.
        var pattern=/,M=\[([0-9eE+.,\-]+)\]/g,a=[],b=[],i,j,u,v;
        function collect(s,list){
            pattern.lastIndex=0;
            return s.replace(pattern,function(full,numbers){list.push(numbers.split(','));return ',M=[]';});
        }
        if(collect(actual,a)!==collect(expected,b)||!a.length||a.length!==b.length)return false;
        for(i=0;i<a.length;i++){
            if(a[i].length!==b[i].length)return false;
            for(j=0;j<a[i].length;j++){
                u=Number(a[i][j]);v=Number(b[i][j]);
                if(!a[i][j]||!finite(u)||!finite(v)||Math.abs(u-v)>1e-10*Math.max(1,Math.abs(v)))return false;
            }
        }
        return true;
    }
    function owned(expr, identity) {
        if (expr.indexOf(MARK) !== 0) return {state:expr.length ? 'foreign' : 'empty'};
        try {
            var end = expr.indexOf('\n'), second = expr.indexOf('\n', end + 1), m = expr.substring(MARK.length, end), meta, b = expr.substring(second + 1);
            if (end < 0 || second < 0 || expr.substring(end + 1, second) !== HASH + hash(m + '\n' + b)) return {state:'conflict',cause:'checksum'};
            meta=codec.parse(m);
            if (meta.version !== FORMAT || !array(meta.spans) || !meta.spans.length || meta.spans.length > 64 || !meta.before || meta.before.expression !== '' || typeof meta.before.expressionEnabled !== 'boolean') return {state:'conflict',cause:'metadata'};
            if (json(meta.owner) !== json(identity))return {state:'conflict',cause:'owner'};
            if (!sameBody(b,body(meta)))return {state:'conflict',cause:'body'};
            return {state:'owned', meta:meta};
        } catch (e) { return {state:'conflict',cause:'decode'}; }
    }
    function read(c) {
        if (!c) throw fail('NO_COMP', 'Open a composition before selecting keyframes.');
        var selected = c.selectedProperties || [], entries = [], skipped = [], token = [c.id], seen = {}, i, j, p, loc, e, ks, n, begin, current, status, snap, keyData;
        for (i = 0; i < selected.length; i++) {
            p = selected[i];
            try {
                loc = locate(c, p); e = {p:p, layer:loc.layer, path:loc.path, label:loc.label, type:typeOf(p), keys:[], segments:[], owned:null, problem:null};
                var id = json(owner(c,e)); if (seen[id]) continue; seen[id] = true;
                var leaf = enumIs(p.propertyType, 'PROPERTY', typeof PropertyType === 'undefined' ? null : PropertyType);
                if (!leaf) { token.push([id,'group']); skipped.push(reason(e,'PROPERTY_GROUP','Select a leaf property; layer and property-group selection never expands to children.')); continue; }
                ks = p.selectedKeys || []; for (j = 0; j < ks.length; j++) { n = Number(ks[j]); if (n >= 1 && n <= p.numKeys && Math.floor(n) === n) e.keys.push(n); }
                e.keys.sort(function(a,b){return a-b;}); for (j = e.keys.length - 1; j > 0; j--) if (e.keys[j] === e.keys[j-1]) e.keys.splice(j,1);
                begin = 0;
                for (j = 0; j < e.keys.length; j++) if (j === e.keys.length - 1 || e.keys[j+1] !== e.keys[j] + 1) {
                    if (j > begin) e.segments.push({firstKey:e.keys[begin],lastKey:e.keys[j],startTime:p.keyTime(e.keys[begin]),endTime:p.keyTime(e.keys[j]),keyCount:j-begin+1});
                    else skipped.push(reason(e,'ISOLATED_KEY','Selected key ' + e.keys[j] + ' is isolated; only consecutive selected-key runs of at least two keys are edited.'));
                    begin = j + 1;
                }
                e.expression = String(p.expression || ''); e.expressionEnabled = !!p.expressionEnabled;
                status = e.expression.indexOf(BAKED)===0 ? bakedStatus(c,e) : owned(e.expression, owner(c,e));
                e.ownership = status.state; e.owned = status.meta || null; e.baked=status.baked||null;
                if (e.layer.locked) e.problem = ['LOCKED_LAYER','The selected layer is locked.'];
                else if (e.type === 'MARKER' || e.type === 'CUSTOM_VALUE' || e.type === 'UNSUPPORTED') e.problem = ['UNSUPPORTED_TYPE','Selected property type ' + e.type + ' is not supported.'];
                else if (p.isSeparationLeader && p.dimensionsSeparated) e.problem = ['SEPARATED_LEADER','Select the individual separated dimension properties.'];
                else if (!p.canSetExpression) e.problem = ['READ_ONLY','This property cannot accept expressions (read-only or unsupported).'];
                else if (status.state === 'edited') e.problem = ['BAKE_EDITED','Baked keys or restoration data changed. Preserve manual edits.'];
                else if (e.owned && !e.expressionEnabled) e.problem = ['DISABLED_DOVE','Dove curve was manually disabled. Preserve its state.'];
                else if (status.state === 'foreign') e.problem = ['EXISTING_EXPRESSION','An existing non-Dove expression is protected, including when disabled.'];
                else if (status.state === 'conflict') e.problem = ['OWNERSHIP_CONFLICT','The Dove expression or its ownership metadata has changed ('+status.cause+'). It will not be overwritten.'];
                if (!e.keys.length && !e.owned && !e.baked && !e.problem) e.problem = ['NO_SELECTED_KEYS','Select at least two consecutive keys on this property.'];
                keyData = []; for (j = 0; j < e.keys.length; j++) keyData.push(keySignature(p,e.keys[j],e.type));
                var sourceSignature=null; if(p.matchName==='ADBE Time Remapping' && e.layer.source) sourceSignature=[e.layer.source.id,e.layer.source.duration,e.layer.source.frameDuration,e.layer.source.frameRate];
                snap = [id,e.layer.index,e.type,e.layer.locked,!!p.canSetExpression,p.numKeys,keyData,e.expression,e.expressionEnabled,sourceSignature,nativeBounds(e)]; token.push(snap);
                entries.push(e); if (e.problem) skipped.push(reason(e,e.problem[0],e.problem[1]));
            } catch (err) { token.push(['unreadable',i,String(err)]); skipped.push({code:'PROPERTY_UNREADABLE',reason:'Cannot inspect selected property: ' + String(err)}); }
        }
        if (!selected.length) skipped.push({code:'NO_PROPERTIES',reason:'Select AE leaf properties and their keyframes; selecting layers alone does not select animation.'});
        // Sort identities so harmless changes in AE selection enumeration order do not invalidate a token.
        var tokenComp = token.shift(); token.sort(function(a,b){var x=json(a),y=json(b);return x<y?-1:(x>y?1:0);}); token.unshift(tokenComp);
        var epoch=g.DoveRustHost&&g.DoveRustHost.epoch?g.DoveRustHost.epoch():'';
        token.push([epoch,c.frameDuration||0]);
        var encoded = json(token); return {entries:entries,skipped:skipped,projectKey:epoch,token:'D271:' + c.id + ':' + encoded.length + ':' + hash(encoded) + ':' + hash('selection:' + encoded)};
    }
    function inspect(c) {
        var r = read(c), targets = [], i,e,t;
        for (i = 0; i < r.entries.length; i++){
            e=r.entries[i];
            if(e.problem||(!e.segments.length&&!e.owned&&!e.baked))continue;
            t=info(e);
            if(!e.baked){
                t.copyable=!!e.owned||!!(numeric(e)&&e.segments.length);
                try{t.bake=bakeLane(c,e);}catch(problem){t.bakeReason=problem.code||'BAKE_UNAVAILABLE';}
            }
            targets.push(t);
        }
        return {compId:c.id,projectKey:r.projectKey,frameDuration:c.frameDuration,selectionToken:r.token,targets:targets,skipped:r.skipped};
    }
    function checked(c, req) { var r = read(c); if (!req || typeof req.selectionToken !== 'string' || req.selectionToken !== r.token) throw fail('STALE_SELECTION','The selected composition, properties, keys, values or expressions changed. Inspect the selection again.'); return r; }
    function domain(e) {
        if (e.p.matchName !== 'ADBE Time Remapping') return null;
        var src = e.layer.source, fd = src && src.frameDuration;
        if (!finite(fd) || fd <= 0) fd = src && finite(src.frameRate) && src.frameRate > 0 ? 1 / src.frameRate : 0;
        if (!src || !finite(src.duration) || src.duration <= 0 || !fd) throw fail('SOURCE_TIME_DOMAIN','Cannot establish the valid source-frame domain for Time Remap.');
        return [0,Math.max(0,src.duration-fd)];
    }
    function curveRange(points) { var low = 0, high = 1, i; for (i = 0; i < points.length; i++) { low = Math.min(low,points[i][1]); high = Math.max(high,points[i][1]); } return [low,high]; }
    function nativeBounds(e) {
        if(e.type==='SHAPE'||e.type==='TEXT_DOCUMENT'||e.type==='MARKER'||e.type==='CUSTOM_VALUE'||e.type==='UNSUPPORTED')return null;
        var low=null,high=null;
        if(e.p.hasMin && finite(e.p.minValue))low=e.p.minValue;
        if(e.p.hasMax && finite(e.p.maxValue))high=e.p.maxValue;
        return low===null && high===null?null:[low,high];
    }
    function sourceEnvelope(e, span, points) {
        var p = e.p, low = Infinity, high = -Infinity, i, a, b, dt, ct, speed, ease, outType, inType, range = curveRange(points), first = p.keyValue(span.firstKey), last = p.keyValue(span.lastKey);
        function include(v) { if (!finite(v)) throw fail('SOURCE_TIME_VALUE','Time Remap contains a non-numeric key value.'); low=Math.min(low,v); high=Math.max(high,v); }
        for (i = span.firstKey; i <= span.lastKey; i++) include(p.keyValue(i));
        // A temporal Bezier lies inside the convex hull of its endpoint/control values.
        // This conservative bound avoids falsely certifying reject mode by frame sampling.
        for (i = span.firstKey; i < span.lastKey; i++) {
            if (!p.keyOutInterpolationType || !p.keyInInterpolationType) throw fail('SOURCE_TIME_INTERPOLATION','Cannot establish native Time Remap interpolation bounds.');
            outType=p.keyOutInterpolationType(i); inType=p.keyInInterpolationType(i+1); ct=typeof KeyframeInterpolationType==='undefined'?null:KeyframeInterpolationType;
            a=p.keyValue(i); b=p.keyValue(i+1); dt=p.keyTime(i+1)-p.keyTime(i);
            if (enumIs(outType,'BEZIER',ct)) { ease=p.keyOutTemporalEase(i)[0]; include(a+ease.speed*dt*ease.influence/100); }
            if (enumIs(inType,'BEZIER',ct)) { ease=p.keyInTemporalEase(i+1)[0]; include(b-ease.speed*dt*ease.influence/100); }
        }
        if (range[0] < 0) include(first+(last-first)*range[0]);
        if (range[1] > 1) include(first+(last-first)*range[1]);
        return [low,high];
    }
    function validate(p, points) {
        if (p.expressionError) throw fail('EXPRESSION_VALIDATION',String(p.expressionError));
        var i; for (i=0;i<points.length;i++) { p.valueAtTime(points[i],false); if (p.expressionError) throw fail('EXPRESSION_VALIDATION',String(p.expressionError)); }
    }
    function transaction(changes) {
        var done=[], i, x, rollback=[];
        try {
            for (i=0;i<changes.length;i++) {
                x=changes[i]; done.push(x); x.p.expression=x.after; x.p.expressionEnabled=x.afterEnabled;
                if (String(x.p.expression || '')!==x.after || !!x.p.expressionEnabled!==x.afterEnabled) throw fail('EXPRESSION_WRITE','AE did not retain the requested expression state.');
                validate(x.p,x.samples);
            }
        } catch (error) {
            for (i=done.length-1;i>=0;i--) { x=done[i]; try { x.p.expression=x.before; x.p.expressionEnabled=x.beforeEnabled; if (String(x.p.expression || '')!==x.before || !!x.p.expressionEnabled!==x.beforeEnabled) throw Error('Restored state differs.'); } catch (restoreError) { rollback.push(String(restoreError)); } }
            var err=fail('KEYFRAME_TRANSACTION_FAILED','Keyframe operation failed; ' + (rollback.length ? 'some properties could not be restored. ' : 'all changed expressions were restored. ') + String(error));
            err.causeCode=error.code || ''; err.rollbackFailures=rollback; err.partialMutation=rollback.length>0; throw err;
        }
    }
    function apply(c, req) {
        var r=checked(c,req), curve=model().clean(req.curve), policy=req.boundaryPolicy, changes=[], applied=[], warnings=[], skipped=r.skipped.slice(0), i,j,k,e,meta,span,spans,samples,d,range,envelope;
        if (policy!=='hold' && policy!=='reject') throw fail('BOUNDARY_POLICY','Choose an explicit Time Remap boundary policy: hold or reject.');
        for (i=0;i<r.entries.length;i++) {
            e=r.entries[i]; if(e.problem)continue;
            if(e.baked){skipped.push(reason(e,'BAKED_PROPERTY','Restore baked keys before applying another curve.'));continue;}
            if(!e.segments.length){if(!e.keys.length)skipped.push(reason(e,'NO_SELECTED_KEYS','Select at least two consecutive keys to apply a curve; removing this owned expression does not require key selection.'));continue;}
            d=domain(e); range=curveRange(curve); spans=[]; samples=[];
            for (j=0;j<e.segments.length;j++) {
                span=e.segments[j]; if (!finite(span.startTime) || !finite(span.endTime) || span.endTime<=span.startTime) throw fail('KEY_TIME_RANGE','Selected key times must increase.');
                spans.push({firstKey:span.firstKey,lastKey:span.lastKey,startTime:span.startTime,endTime:span.endTime,curve:curve});
                for (k=0;k<curve.length;k++) samples.push(span.startTime+(span.endTime-span.startTime)*curve[k][0]);
                samples.push((span.startTime+span.endTime)/2);
                if (d) {
                    envelope=sourceEnvelope(e,span,curve);
                    if (envelope[0]<d[0]-1e-9 || envelope[1]>d[1]+1e-9) {
                        if (policy==='reject') throw fail('SOURCE_TIME_OUT_OF_BOUNDS','Time Remap may exceed valid source frames ['+d[0]+', '+d[1]+']; reject policy made no changes.');
                        warnings.push(reason(e,'SOURCE_TIME_CLIPPED','Time Remap is held to valid source frames ['+d[0]+', '+d[1]+']; clipping can create stationary portions or no visible movement.'));
                    }
                }
            }
            if ((e.type==='SHAPE' || e.type==='TEXT_DOCUMENT') && (range[0]<0 || range[1]>1)) warnings.push(reason(e,'TYPED_ENDPOINT_HOLD','Shape/Text retains its native type and reverses by resampling; progress outside 0\u20131 holds the nearest endpoint.'));
            if (d) warnings.push(reason(e,'SOURCE_TIME_GUARD','Time Remap always enforces the source-frame domain; later key/source edits may be held at its boundary.'));
            // New spans take precedence. Existing disjoint/partially-overlapping spans
            // keep their exact original timing/function outside the newly selected spans.
            if (e.owned) for (j=0;j<e.owned.spans.length;j++) { span=e.owned.spans[j]; var covered=false; for(k=0;k<spans.length;k++) if(spans[k].startTime<=span.startTime && spans[k].endTime>=span.endTime) covered=true; if(!covered) spans.push(span); }
            if (spans.length>64) throw fail('TOO_MANY_SEGMENTS','This property would exceed 64 owned animation spans; remove its Dove expression before starting again.');
            var bounds=nativeBounds(e); if(bounds)warnings.push(reason(e,'NATIVE_VALUE_BOUNDS','Native property value limits remain enforced; out-of-range numeric output is held at the property boundary.'));
            meta={version:FORMAT,owner:owner(c,e),type:e.type,before:e.owned?e.owned.before:{expression:e.expression,expressionEnabled:e.expressionEnabled},spans:spans,domain:d,bounds:bounds,boundaryPolicy:policy};
            changes.push({p:e.p,before:e.expression,beforeEnabled:e.expressionEnabled,after:expression(meta),afterEnabled:true,samples:samples}); applied.push(info(e));
        }
        transaction(changes); return {applied:applied,skipped:skipped,warnings:warnings,undoLabel:LABEL};
    }
    function remove(c, req) {
        var r=checked(c,req), changes=[], restored=[], conflicts=[], skipped=r.skipped.slice(0), i,e;
        for(i=0;i<r.entries.length;i++) {
            e=r.entries[i]; if(e.ownership==='conflict') { conflicts.push(reason(e,'OWNERSHIP_CONFLICT','The generated expression was changed or moved; removal preserves it.')); continue; }
            if(e.problem) continue;
            if(e.baked){skipped.push(reason(e,'BAKED_PROPERTY','Use Restore baked keys first.'));continue;}
            if(!e.owned) { skipped.push(reason(e,'NOT_OWNED','This property has no Dove keyframe expression to remove.')); continue; }
            changes.push({p:e.p,before:e.expression,beforeEnabled:e.expressionEnabled,after:e.owned.before.expression,afterEnabled:e.owned.before.expressionEnabled,samples:[]}); restored.push(info(e));
        }
        transaction(changes); return {restored:restored,conflicts:conflicts,skipped:skipped,warnings:[],undoLabel:LABEL};
    }
    // A normal curve remains an editable expression. Frame keys are created
    // only by the dedicated bake command after a fresh inspection token.
    function numeric(e){return /^(OneD|TwoD|ThreeD|TwoD_SPATIAL|ThreeD_SPATIAL|COLOR)$/.test(e.type);}
    function copy(c,req){
        var r=checked(c,req),e,i,j,sp,s,p,t,values=[],result,targets=[];
        for(i=0;i<r.entries.length;i++){
            e=r.entries[i];
            if(!e.problem&&!e.baked&&(e.owned||(numeric(e)&&e.segments.length)))targets.push(e);
        }
        if(targets.length!==1)throw fail('COPY_ONE','Select one source property for copying.');
        e=targets[0];p=e.p;sp=e.segments[0];
        result={target:info(e),compId:c.id,selectionToken:r.token};
        if(e.owned){
            for(j=0;j<e.owned.spans.length;j++){
                s=e.owned.spans[j];
                if(!sp||(Math.abs(s.startTime-sp.startTime)<1e-7&&Math.abs(s.endTime-sp.endTime)<1e-7)){
                    result.curve=model().clean(s.curve);result.source='dove';return result;
                }
            }
            throw fail('COPY_SPAN','Select the original curve span or the property without individual keys.');
        }
        // A native curve has no portable progress function. Copy the first
        // continuous run as 65 timed samples. Rust projects it onto the chord.
        for(i=sp.firstKey;i<sp.lastKey;i++){
            if(interpolation(p.keyOutInterpolationType(i))==='HOLD')throw fail('COPY_HOLD','Cannot approximate a hold discontinuity with a continuous curve.');
        }
        for(i=0;i<=64;i++){
            t=sp.startTime+(sp.endTime-sp.startTime)*i/64;
            values.push(numbers(p.valueAtTime(t,true)));
        }
        result.source='native';result.samples=values;return result;
    }
    function numbers(value){
        var i,a=[];
        if(finite(value))return value;
        if(!array(value)||!value.length||value.length>4)throw fail('BAKE_VALUE','Unsupported key value.');
        for(i=0;i<value.length;i++){if(!finite(value[i]))throw fail('BAKE_VALUE','Invalid component.');a.push(value[i]);}
        return a;
    }
    function closeValues(a,b){
        if(a===b)return true;
        if(finite(a)&&finite(b))return Math.abs(a-b)<=0.000001*Math.max(1,Math.abs(a),Math.abs(b));
        if(!array(a)||!array(b)||a.length!==b.length)return false;
        for(var j=0;j<a.length;j++)if(!closeValues(a[j],b[j]))return false;
        return true;
    }
    function interpolation(v){
        var table=typeof KeyframeInterpolationType==='undefined'?null:KeyframeInterpolationType;
        if(enumIs(v,'BEZIER',table))return 'BEZIER';
        if(enumIs(v,'LINEAR',table))return 'LINEAR';
        if(enumIs(v,'HOLD',table))return 'HOLD';
        throw fail('BAKE_INTERPOLATION','Unknown temporal interpolation.');
    }
    function easeData(list){
        var a=[],i,x;
        for(i=0;i<list.length;i++){
            x=list[i];
            if(!finite(x.speed)||!finite(x.influence)||x.influence<0.1-1e-6||x.influence>100.00001)
                throw fail('BAKE_INTERPOLATION','Invalid native temporal easing.');
            a.push([x.speed,x.influence]);
        }
        return a;
    }
    function easeObjects(a){
        var list=[],i;
        for(i=0;i<a.length;i++)list.push(new KeyframeEase(a[i][0],Math.max(0.1,Math.min(100,a[i][1]))));
        return list;
    }
    function snapshot(e){
        var p=e.p,k,keys=[],spatial=/_SPATIAL$/.test(e.type),lin,lout,bez,lab;
        if(!numeric(e)||!p.setValuesAtTimes||!p.removeKey||!p.setInterpolationTypeAtKey||!p.setTemporalEaseAtKey||!p.setSelectedAtKey)
            throw fail('BAKE_UNAVAILABLE','Native key writes not supported for this property.');
        for(k=1;k<=p.numKeys;k++){
            if(spatial&&p.keyRoving(k))throw fail('ROVING_KEY','Roving keys would change adjacent times.');
            lin=interpolation(p.keyInInterpolationType(k));lout=interpolation(p.keyOutInterpolationType(k));
            bez=lin==='BEZIER'||lout==='BEZIER';
            lab=p.keyLabel?p.keyLabel(k):null;
            if(lab!==null&&!p.setLabelAtKey)throw fail('BAKE_UNAVAILABLE','Key labels cannot be restored.');
            // 0 time, 1 value, 2/3 temporal interpolation, 4/5 temporal
            // easing, 6/7 continuity and auto, 8..11 spatial, 12 label.
            keys.push([p.keyTime(k),numbers(p.keyValue(k)),lin,lout,
                bez?easeData(p.keyInTemporalEase(k)):null,bez?easeData(p.keyOutTemporalEase(k)):null,
                bez?!!p.keyTemporalContinuous(k):false,bez?!!p.keyTemporalAutoBezier(k):false,
                spatial?numbers(p.keyInSpatialTangent(k)):null,spatial?numbers(p.keyOutSpatialTangent(k)):null,
                spatial?!!p.keySpatialContinuous(k):false,spatial?!!p.keySpatialAutoBezier(k):false,lab]);
        }
        return keys;
    }
    function bakeSource(e){
        if(e.p.matchName!=='ADBE Time Remapping')return null;
        var s=e.layer.source;return s?[s.id,s.duration,s.frameDuration,s.frameRate]:null;
    }
    function stamp(rows){
        var s=json(rows);return String(s.length)+'.'+hash(s)+'.'+hash('native:'+s);
    }
    function encodeBake(meta){
        var s=json(meta).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
        return BAKED+hash(s)+' '+s;
    }
    function bakedStatus(c,e){
        var bad={state:'edited'},s=e.expression.substring(BAKED.length+9),a;
        try{
            if(e.expressionEnabled||e.expression.substring(BAKED.length,BAKED.length+9)!==hash(s)+' ')return bad;
            a=codec.parse(s);
            if(a.v!==1||a.type!==e.type||json(a.owner)!==json(owner(c,e))||json(a.source)!==json(bakeSource(e))||
               !a.before||!array(a.before.keys)||a.before.keys.length<2||typeof a.before.expression!=='string'||
               typeof a.before.enabled!=='boolean'||a.after!==stamp(snapshot(e)))return bad;
            if(a.before.expression){
                if(!a.before.enabled||owned(a.before.expression,owner(c,e)).state!=='owned')return bad;
            }else if(a.before.enabled)return bad;
            return {state:'baked',baked:a};
        }catch(err){return bad;}
    }
    function bakeLane(c,e){
        if(!numeric(e))throw fail('BAKE_TYPE','Text and shape keys keep their native interpolation.');
        if(e.baked)throw fail('BAKED_PROPERTY','Restore this property before baking again.');
        if(!finite(c.frameDuration)||c.frameDuration<=0||!e.segments.length)throw fail('NO_SELECTED_KEYS','Select adjacent keys to bake.');
        if(!e.p.setValuesAtTimes||!e.p.canSetExpression)throw fail('BAKE_UNAVAILABLE','Native frame writes unavailable.');
        var i,j,s,cover,spans=[],keys=[],id=json(owner(c,e));
        if(e.owned){
            for(i=0;i<e.owned.spans.length;i++){
                s=e.owned.spans[i];cover=false;
                for(j=0;j<e.segments.length;j++){
                    if(e.segments[j].startTime<=s.startTime+1e-8&&e.segments[j].endTime>=s.endTime-1e-8)cover=true;
                }
                if(!cover)throw fail('BAKE_SPANS','Select every expression-driven span for baking.');
            }
        }
        if(/_SPATIAL$/.test(e.type))for(i=1;i<=e.p.numKeys;i++)if(e.p.keyRoving(i))throw fail('ROVING_KEY','Roving keys are protected.');
        for(i=0;i<e.segments.length;i++){
            s=e.segments[i];keys=[];
            for(j=s.firstKey;j<=s.lastKey;j++)keys.push(e.p.keyTime(j));
            spans.push(keys);
        }
        return {id:hash(id)+hash('lane:'+id),spans:spans};
    }
    function validateGrid(c,span,times,rows){
        var eps=c.frameDuration*1e-7,i,j=0,f=Math.ceil(span.startTime/c.frameDuration),last=Math.floor(span.endTime/c.frameDuration),t,v,isKey,isFrame;
        if(!array(rows)||rows.length<2||rows.length>4096)throw fail('BAKE_PLAN','Missing frame samples.');
        for(i=0;i<rows.length;i++){
            if(!array(rows[i])||rows[i].length!==2)throw fail('BAKE_PLAN','Invalid sample.');
            t=rows[i][0];v=rows[i][1];
            if(!finite(t)||!finite(v)||v< -10.000001||v>10.000001||(i&&t<=rows[i-1][0]+eps))throw fail('BAKE_PLAN','Unexpected frame order.');
            isKey=j<times.length&&Math.abs(t-times[j])<=eps;
            isFrame=f<=last&&Math.abs(t-f*c.frameDuration)<=eps;
            if(!isKey&&!isFrame)throw fail('BAKE_PLAN','Outside selection.');
            if(isKey)j++;
            if(isFrame)f++;
        }
        if(j!==times.length||f<=last||rows[0][1]!==0||rows[rows.length-1][1]!==1)throw fail('BAKE_PLAN','Incomplete grid.');
    }
    function fitValue(e,span,t,q,limits,d,policy){
        var p=e.p,v,i,a,b,clipped=false;
        if(e.owned){
            v=numbers(p.valueAtTime(t,false));
            if(p.expressionError)throw fail('EXPRESSION_VALIDATION','Owned expression failed at a frame.');
        }else if(q<0||q>1){
            a=numbers(p.valueAtTime(span.startTime,true));b=numbers(p.valueAtTime(span.endTime,true));
            if(array(a)){v=[];for(i=0;i<a.length;i++)v.push(a[i]+(b[i]-a[i])*q);}
            else v=a+(b-a)*q;
        }else v=numbers(p.valueAtTime(span.startTime+(span.endTime-span.startTime)*q,true));
        function clamp(n){
            if(d&&(n<d[0]-1e-9||n>d[1]+1e-9)){
                if(policy==='reject')throw fail('SOURCE_TIME_OUT_OF_BOUNDS','Time remap leaves the source.');
                clipped=true;
            }
            if(d)n=Math.max(d[0],Math.min(d[1],n));
            if(limits){
                if(limits[0]!==null)n=Math.max(limits[0],n);
                if(limits[1]!==null)n=Math.min(limits[1],n);
            }
            return n;
        }
        if(array(v))for(i=0;i<v.length;i++)v[i]=clamp(v[i]);
        else v=clamp(v);
        return {value:numbers(v),clipped:clipped};
    }
    function selectedTimes(p){
        var keys=p.selectedKeys||[],out=[],i;
        for(i=0;i<keys.length;i++)out.push(p.keyTime(keys[i]));
        return out;
    }
    function retainSelection(p,times){
        var i,j=0,t,selected;
        for(i=1;i<=p.numKeys;i++){
            t=p.keyTime(i);
            while(j<times.length&&times[j]<t-1e-7)j++;
            selected=j<times.length&&Math.abs(times[j]-t)<1e-7;
            if(!p.keySelected||!!p.keySelected(i)!==selected)p.setSelectedAtKey(i,selected);
        }
    }
    function original(e){
        return {expression:e.expression,enabled:e.expressionEnabled,keys:snapshot(e)};
    }
    function expressionState(p,text,enabled){
        if(String(p.expression||'')!==text)p.expression=text;
        if(!!p.expressionEnabled!==enabled)p.expressionEnabled=enabled;
        if(String(p.expression||'')!==text||!!p.expressionEnabled!==enabled)throw fail('EXPRESSION_WRITE','Expression state changed.');
        if(enabled&&p.expressionError)throw fail('EXPRESSION_VALIDATION',String(p.expressionError));
    }
    function zeros(row){var out=[],j;for(j=0;j<row.length;j++)out.push(0);return out;}
    function keyStyle(p,k,row,keepIn,keepOut,created){
        var lin=keepIn?row[2]:'LINEAR',lout=keepOut?row[3]:'LINEAR',full=keepIn&&keepOut;
        var wantEase=(lin==='BEZIER'||lout==='BEZIER'),a,b;
        if(wantEase){
            a=easeObjects(row[4]);b=easeObjects(row[5]);
            p.setTemporalEaseAtKey(k,a,b);
        }
        p.setInterpolationTypeAtKey(k,KeyframeInterpolationType[lin],KeyframeInterpolationType[lout]);
        if(lin==='BEZIER'&&lout==='BEZIER'){
            p.setTemporalContinuousAtKey(k,!!(full&&row[6]));
            p.setTemporalAutoBezierAtKey(k,!!(full&&row[7]));
        }
        if(row[8]){
            p.setSpatialAutoBezierAtKey(k,false);
            p.setSpatialContinuousAtKey(k,false);
            p.setSpatialTangentsAtKey(k,keepIn?row[8]:zeros(row[8]),keepOut?row[9]:zeros(row[9]));
            if(full&&row[10])p.setSpatialContinuousAtKey(k,true);
            if(full&&row[11])p.setSpatialAutoBezierAtKey(k,true);
        }
        if(!created&&row[12]!==null&&p.keyLabel(k)!==row[12])p.setLabelAtKey(k,row[12]);
    }
    // Restore by time. Only generated times are removed. The same routine can
    // roll back a failed restore, including an interruption during insertion.
    function putBack(change,goal){
        var e=change.e,p=e.p,keys=goal.keys,i,j,t,now,add=[],vals=[];
        if(p.expressionEnabled)p.expressionEnabled=false;
        j=keys.length-1;
        for(i=p.numKeys;i>0;i--){
            t=p.keyTime(i);
            while(j>=0&&keys[j][0]>t+1e-7)j--;
            if(j>=0&&Math.abs(keys[j][0]-t)<1e-7)j--;
            else p.removeKey(i);
        }
        j=1;
        for(i=0;i<keys.length;i++){
            t=keys[i][0];
            if(j<=p.numKeys&&Math.abs(p.keyTime(j)-t)<1e-7){
                if(json(p.keyValue(j))!==json(keys[i][1])){add.push(t);vals.push(keys[i][1]);}
                j++;
            }else{add.push(t);vals.push(keys[i][1]);}
        }
        if(add.length)p.setValuesAtTimes(add,vals);
        now=snapshot(e);
        if(now.length!==keys.length)throw fail('BAKE_ROLLBACK','Original key times could not be recovered.');
        for(i=0;i<keys.length;i++){
            if(!closeValues(now[i],keys[i]))keyStyle(p,i+1,keys[i],true,true);
        }
        if(!closeValues(snapshot(e),keys))throw fail('BAKE_ROLLBACK','AE did not restore key values or interpolation.');
        expressionState(p,goal.expression,goal.enabled);
        retainSelection(p,change.selected);
    }
    function writeBaked(c,x){
        var e=x.e,p=e.p,keys=x.before.keys,meta,marker,k,j,i,span,source,row,current,seen=0,created;
        if(p.expressionEnabled)p.expressionEnabled=false;
        p.setValuesAtTimes(x.times,x.values);
        j=0;i=0;
        for(k=1;k<=p.numKeys&&j<x.times.length;k++){
            if(Math.abs(p.keyTime(k)-x.times[j])>1e-7)continue;
            while(i<keys.length&&keys[i][0]<x.times[j]-1e-7)i++;
            created=i===keys.length||Math.abs(keys[i][0]-x.times[j])>1e-7;
            span=x.edges[j];source=created?keys[span.origin]:keys[i];
            keyStyle(p,k,source,span.first,span.last,created);
            if(!closeValues(numbers(p.keyValue(k)),x.values[j]))throw fail('BAKE_VALUE','AE altered a frame value.');
            j++;
        }
        if(j!==x.times.length)throw fail('BAKE_FRAME','Missing baked frame.');
        current=snapshot(e);
        for(i=0,j=0;i<keys.length;i++){
            row=keys[i];
            while(j<current.length&&current[j][0]<row[0]-1e-7)j++;
            if(j===current.length||Math.abs(row[0]-current[j][0])>1e-7)throw fail('BAKE_FRAME','An original key time was lost.');
            if(!x.selectedIndices['$'+(i+1)]){
                if(!closeValues(row,current[j]))throw fail('BAKE_NEIGHBOUR','Unselected key affected.');
                seen++;
            }
        }
        if(current.length!==x.times.length+seen)throw fail('BAKE_FRAME','Unexpected extra key.');
        meta={v:1,owner:owner(c,e),type:e.type,source:bakeSource(e),before:x.before,after:stamp(current)};
        marker=encodeBake(meta);
        // A disabled expression is stored in the project alongside this exact
        // property. It has no external sidecar and never drives a baked frame.
        expressionState(p,marker,false);
        retainSelection(p,x.selected);
        if(bakedStatus(c,{p:p,layer:e.layer,path:e.path,type:e.type,expression:p.expression,expressionEnabled:p.expressionEnabled}).state!=='baked')
            throw fail('BAKE_RECORD','Unable to verify restoration data.');
    }
    function commitNative(c,changes){
        var done=[],i,x,rollback=[];
        try{
            for(i=0;i<changes.length;i++){
                x=changes[i];
                if(x.e.layer.locked||String(x.e.p.expression||'')!==x.before.expression||
                    !!x.e.p.expressionEnabled!==x.before.enabled||stamp(snapshot(x.e))!==stamp(x.before.keys))
                    throw fail('STALE_SELECTION','Property changed during calculation.');
                done.push(x);
                if(x.goal)putBack(x,x.goal);else writeBaked(c,x);
            }
        }catch(err){
            for(i=done.length-1;i>=0;i--){
                try{putBack(done[i],done[i].before);}catch(problem){rollback.push(String(problem));}
            }
            var failure=fail('BAKE_TRANSACTION','Native key transaction stopped. '+String(err));
            failure.causeCode=err.code||'';failure.rollbackFailures=rollback;
            failure.rolledBack=!rollback.length;failure.partialMutation=!!rollback.length;throw failure;
        }
    }
    function bake(c,req){
        var r=checked(c,req),plan=req.plan,policy=req.boundaryPolicy,curve=model().clean(req.curve),lanes={},made=[],skipped=r.skipped.slice(0);
        var warnings=[],rows,i,j,k,q,e,x,lane,selected,sp,d,limits,got=0,consumed=0,total=0,old,first,last,envelope;
        if(policy!=='hold'&&policy!=='reject')throw fail('BOUNDARY_POLICY','Select a time boundary policy.');
        if(!plan||plan.version!==1||!array(plan.lanes)||!finite(plan.dt)||Math.abs(plan.dt-c.frameDuration)>1e-10||
           !finite(plan.count)||plan.count<2||plan.count>4096)throw fail('BAKE_PLAN','Frame grid unavailable.');
        for(i=0;i<plan.lanes.length;i++){
            lane=plan.lanes[i];
            if(!lane||typeof lane.id!=='string'||!array(lane.spans)||lanes['$'+lane.id])throw fail('BAKE_PLAN','Duplicate frame lane.');
            lanes['$'+lane.id]=lane;
        }
        var changes=[];
        for(i=0;i<r.entries.length;i++){
            e=r.entries[i];if(e.problem)continue;
            try{selected=bakeLane(c,e);}catch(skip){skipped.push(reason(e,skip.code||'BAKE_UNAVAILABLE',String(skip)));continue;}
            lane=lanes['$'+selected.id];
            if(!lane||lane.spans.length!==selected.spans.length)throw fail('BAKE_PLAN','Selection plan changed.');
            delete lanes['$'+selected.id];consumed++;
            for(j=0;j<lane.spans.length;j++){
                validateGrid(c,e.segments[j],selected.spans[j],lane.spans[j]);
                got+=lane.spans[j].length;
            }
            if(got>plan.count)throw fail('BAKE_PLAN','Frame budget mismatch.');
            try{old=original(e);}catch(unavailable){skipped.push(reason(e,unavailable.code||'BAKE_UNAVAILABLE',String(unavailable)));continue;}
            d=domain(e);limits=nativeBounds(e);
            x={e:e,before:old,selected:selectedTimes(e.p),selectedIndices:{},times:[],values:[],edges:[]};
            for(j=0;j<lane.spans.length;j++){
                rows=lane.spans[j];sp=e.segments[j];
                for(k=sp.firstKey;k<=sp.lastKey;k++)x.selectedIndices['$'+k]=true;
                if(d&&!e.owned&&policy==='reject'){
                    envelope=sourceEnvelope(e,sp,curve);
                    if(envelope[0]<d[0]-1e-9||envelope[1]>d[1]+1e-9)throw fail('SOURCE_TIME_OUT_OF_BOUNDS','Time remap exceeds the source range.');
                }
                for(k=0;k<rows.length;k++){
                    first=k===0;last=k===rows.length-1;
                    q=fitValue(e,sp,rows[k][0],rows[k][1],limits,d,policy);
                    if(q.clipped&&!x.clip){warnings.push(reason(e,'SOURCE_TIME_CLIPPED','Time remap held at a valid frame.'));x.clip=true;}
                    x.times.push(rows[k][0]);x.values.push(q.value);
                    x.edges.push({origin:last?sp.lastKey-1:sp.firstKey-1,first:first,last:last});
                }
            }
            changes.push(x);total+=x.times.length;made.push(info(e));
        }
        if(got!==plan.count||consumed!==plan.lanes.length)throw fail('BAKE_PLAN','Plan does not match inspected properties.');
        commitNative(c,changes);
        return {baked:made,samples:total,skipped:skipped,warnings:warnings,undoLabel:LABEL};
    }
    function restore(c,req){
        var r=checked(c,req),changes=[],restored=[],warnings=[],conflicts=[],skipped=r.skipped.slice(0),i,e;
        for(i=0;i<r.entries.length;i++){
            e=r.entries[i];
            if(e.ownership==='edited'){conflicts.push(reason(e,'BAKE_EDITED','Manual changes protected.'));continue;}
            if(e.problem)continue;
            if(!e.baked){skipped.push(reason(e,'NOT_BAKED','No owned restoration data.'));continue;}
            changes.push({e:e,selected:selectedTimes(e.p),before:original(e),goal:e.baked.before});
            restored.push(info(e));
        }
        commitNative(c,changes);
        return {restored:restored,skipped:skipped,warnings:warnings,conflicts:conflicts,undoLabel:LABEL};
    }
    g.DoveKeyframes={version:VERSION,inspect:inspect,apply:apply,remove:remove,copy:copy,bake:bake,restore:restore};
})($.global.__DoveBoot || $.global);
