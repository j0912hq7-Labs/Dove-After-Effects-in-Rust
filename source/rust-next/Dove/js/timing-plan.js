/* Composition-time planning. ES3 and UMD: shared by CEP and ExtendScript. */
(function (root, factory) {
    // 2.8.3: a CEP page has `module` too (Node is on): exporting only there left window.DoveTimingPlan unset
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.DoveTimingPlan = api;
})(typeof window !== 'undefined' ? window : (typeof $ !== 'undefined' && $.global ? $.global : this), function () {
    function error(message, code) { var e = Error(message); e.code = code || 'TIMING_INVALID'; return e; }
    function finite(n) { return typeof n === 'number' && isFinite(n); }
    function integer(n) { return finite(n) && Math.floor(n) === n; }
    function eventFrame(time,fd) {
        var x=time/fd, lo=Math.floor(x);
        var tol=Math.min(5e-7,Math.max(1e-9,Math.abs(x)*1e-12));
        return lo+(x-lo>=0.5-tol ? 1 : 0);
    }
    // The logical mix starts on its first complete sample. The AE render
    // may also include pre-roll and tail guard material removed by the reader.
    var mixClock='ae-pcm-anchor-v2';
    function firstSample(seconds,rate) {
        if (!finite(seconds) || seconds<0 || !integer(rate) || rate<8000 || rate>96000)
            throw error('无法确认 AE 导出采样率或起点。','AUDIO_TARGET_CHANGED');
        var x=seconds*rate;
        return Math.ceil(x-Math.min(0.0001,Math.max(1e-7,Math.abs(x)*1e-12))) || 0;
    }
    function windowError() {
        return error('音频导出窗口与当前采样不符，请重新分析。','AUDIO_TARGET_CHANGED');
    }
    // A physical render can include pre-roll and a tail guard. Those
    // samples never acquire composition coordinates or become candidates.
    function verifyWindow(info,reply) {
        var w=info.pcmWindow, r, target;
        if (w===undefined && !info.audioTicket && (!reply || reply.pcmWindow===undefined)) return;
        if (!w || w.clock!==mixClock || !finite(w.first) || !finite(w.end) || w.first<0 ||
                w.first!==info.windowStart || w.end!==info.windowEnd || w.end<=w.first || w.end-w.first>8.000001 ||
                w.anchor!==Math.floor(w.first+1e-9) || !integer(w.ticks) || typeof w.wrapped!=='boolean') throw windowError();
        target=(w.end-w.anchor)*30720;
        if (w.ticks!==Math.ceil(target-0.000001)+8 &&
                !(w.ticks===Math.round(target)+8 && Math.abs(target-Math.round(target))<=0.000005)) throw windowError();
        if (!reply) return;
        r=reply.pcmWindow;
        if (!r || r.clock!==w.clock || r.first!==w.first || r.end!==w.end || r.anchor!==w.anchor ||
                r.ticks!==w.ticks || r.wrapped!==w.wrapped || reply.zeroBasedView!==w.wrapped ||
                reply.signature!==info.signature || reply.windowStart!==w.first || reply.windowEnd!==w.end ||
                reply.queueStart!==(w.wrapped ? 0 : w.anchor) || !finite(reply.queueDuration) ||
                Math.abs(reply.queueDuration-w.ticks/30720)>1e-9) throw windowError();
    }
    function verifyCrop(f,info) {
        var w=info.pcmWindow, c=f.crop, rate=f.sampleRate, start, raw;
        verifyWindow(info);
        if (w===undefined && c===undefined) return;
        if (!w || !c) throw windowError();
        start=firstSample(w.first,rate);
        raw=w.ticks*rate/30720;
        if (c.clock!==mixClock || c.first!==w.first || c.end!==w.end || c.anchor!==w.anchor ||
                c.ticks!==w.ticks || c.wrapped!==w.wrapped || !integer(c.rawCount) || c.rawCount<Math.floor(raw) ||
                c.rawCount>Math.ceil(raw) || c.skip!==start-w.anchor*rate || c.count!==f.sampleCount ||
                c.count!==firstSample(w.end,rate)-start || c.count<=0 || c.skip+c.count>=c.rawCount) throw windowError();
    }
    function alignMix(f,info) {
        if (!f) return f;
        verifyCrop(f,info);
        var rate=f.sampleRate, start=firstSample(info.windowStart,rate), origin=start/rate;
        if (!finite(f.timeOrigin) || (f.mixClock ? f.mixClock!==mixClock || f.sampleOrigin!==start ||
                f.requestedOrigin!==info.windowStart || f.timeOrigin!==origin : f.timeOrigin!==info.windowStart))
            throw error('音频采样起点已改变，请重新分析。','AUDIO_TARGET_CHANGED');
        if (f.mixClock) return f;
        var fd=info.context.frameDuration, shift=origin-f.timeOrigin;
        function clone(v) {
            var out={}, k;
            for(k in v) if (Object.prototype.hasOwnProperty.call(v,k)) out[k]=v[k];
            return out;
        }
        function adjusted(rows,isEvent) {
            var out=[],i,b;
            for(i=0;i<rows.length;i++){
                b=clone(rows[i]);
                if (isEvent) {
                    if (!integer(b.sample) || b.sample<0 || b.sample>=f.sampleCount)
                        throw error('音频采样已失效。','AUDIO_TARGET_CHANGED');
                    b.time=(start+b.sample)/rate;
                    b.frame=eventFrame(b.time,fd);
                    b.quantizationMs=(b.frame*fd-b.time)*1000;
                    b.nearBoundary=0.5*fd-Math.abs(b.frame*fd-b.time)<=Math.max(2/rate,0.001);
                } else b.time+=shift;
                out.push(b);
            }
            return out;
        }
        var result=clone(f),names=['candidates','details','echoes','edgeCandidates','envelope'],i,k;
        result.sampleOrigin=start; result.mixClock=mixClock; result.requestedOrigin=info.windowStart; result.timeOrigin=origin;
        for(i=0;i<names.length;i++){
            k=names[i];
            if(f[k])result[k]=adjusted(f[k],k!=='envelope');
        }
        return result;
    }
    function bounded(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
    // A cropped analysis window has no predecessor or tail beyond its edges.
    // Preserve measured events at the edge, including real attacks whose
    // nearest frame lies just outside the composition. Never clamp a sample
    // to fit. The shot handles and physical edit are separate timing checks.
    function forWindow(f, ctx, info) {
        if (!f || !ctx || !f.candidates || !finite(f.timeOrigin) || !finite(f.duration) || f.duration <= 0) return f;
        var fd=ctx.frameDuration, boundedFrames=info && finite(fd) && fd>0 && integer(info.frameCount) && info.frameCount>0;
        if (!ctx.trimmedStart && !ctx.trimmedEnd && !boundedFrames) return f;
        var first=0, limit=boundedFrames ? info.frameCount : 0;
        if (boundedFrames && finite(info.windowStart) && finite(info.windowEnd)) {
            first=Math.max(0,Math.round(info.windowStart/fd));
            limit=Math.min(limit,Math.round(info.windowEnd/fd));
        }
        function outside(b) {
            var frame, t=b && b.time-f.timeOrigin;
            if (!b || !finite(t)) return false;
            if (boundedFrames) {
                frame=eventFrame(b.time,fd);
                if (frame<first || frame>=limit) return true;
            }
            return (ctx.trimmedStart && t<0.020-1e-9) || (ctx.trimmedEnd && t>=f.duration-0.020-1e-9);
        }
        var result = {}, key, i, x, eligible = [], edge = f.edgeCandidates ? f.edgeCandidates.slice() : [];
        for (key in f) if (Object.prototype.hasOwnProperty.call(f, key)) result[key] = f[key];
        for (i = 0; i < f.candidates.length; i++) {
            x = f.candidates[i];
            if (outside(x)) edge.push(x);
            else eligible.push(x);
        }
        result.candidates = eligible; result.edgeCandidates = edge;
        if (f.details) {
            result.details = [];
            for (i=0;i<f.details.length;i++) {
                x=f.details[i];
                if (outside(x)) result.edgeCandidates.push(x);
                else result.details.push(x);
            }
        }
        return result;
    }
    // The explicit selection may opt into a measured weak accent. It never
    // promotes a clipped edge, an echo, or an invented time.
    function eligible(features, options) {
        var f=features || {}, opts=options || {}, list=f.candidates || [], i, b;
        if (opts.lockedSample === undefined || opts.lockedSample === null) return list;
        for (i=0;i<list.length;i++) if (list[i].sample===opts.lockedSample) return list;
        if (f.details) for (i=0;i<f.details.length;i++) {
            b=f.details[i];
            if (b.sample===opts.lockedSample) return list.concat([b]).sort(function (a,b) {return a.time-b.time;});
        }
        throw error('锁定拍已变化，请重新分析。','AUDIO_TARGET_CHANGED');
    }
    // Mirror the host's frame grid. Adjacent views overlap by at least
    // two seconds. Midpoints assign one continuous interval to each view.
    function scanWindows(count, fd) {
        if (!integer(count) || count < 1 || count>100000000 || !finite(fd) || fd<0.001 || fd>1)
            throw error('合成的时间范围无效。');
        // A serialized 1/30 has a reciprocal just above 30. Cancel only
        // sub-nanoframe roundoff, leaving fractional frame rates unchanged.
        var radius=Math.floor(4/fd+1e-9), stride=2*(radius-Math.ceil(1/fd-1e-9)), start=0;
        if (stride<1 || Math.ceil(count/stride)>4096) throw error('合成过长，请在较短的合成中分析。');
        var out=[], end, previous=null, slot;
        for (;;) {
            end=Math.min(count,start+2*radius);
            slot={scanFrame:Math.floor((start+end)/2), first:start, last:end,
                left:previous ? (previous.last+start)*fd/2 : 0, right:end*fd};
            if (previous) previous.right=slot.left;
            out.push(slot);
            if (end===count) break;
            previous=slot;
            start=Math.min(start+stride,count-2*radius);
        }
        return out;
    }
    function appendWindow(summary, slot, info, features) {
        var fd=summary.frameDuration, eps=1e-6, i, e, t, k, n, b, point, prev;
        if (info.scanFrame!==slot.scanFrame || Math.abs(info.windowStart-slot.first*fd)>eps ||
                Math.abs(info.windowEnd-slot.last*fd)>eps || info.scanSignature!==summary.signature)
            throw error('混音范围已变化，请重新分析整曲。','AUDIO_TARGET_CHANGED');
        summary.windows++;
        if (!features) return;
        verifyCrop(features,info);
        if (info.pcmWindow && features.mixClock!==mixClock) throw windowError();
        var expectedOrigin=features.mixClock ? firstSample(info.windowStart,features.sampleRate)/features.sampleRate : info.windowStart;
        if ((features.mixClock && (features.mixClock!==mixClock || features.requestedOrigin!==info.windowStart ||
                features.sampleOrigin!==firstSample(info.windowStart,features.sampleRate))) ||
                !finite(features.timeOrigin) || Math.abs(features.timeOrigin-expectedOrigin)>eps || Math.abs(features.duration-info.duration)>fd+0.005)
            throw error('整曲分窗长度不符。','AUDIO_TARGET_CHANGED');
        if (summary.sampleRate && summary.sampleRate!==features.sampleRate)
            throw error('音频采样率已变化，请重新分析整曲。','AUDIO_TARGET_CHANGED');
        summary.sampleRate=features.sampleRate;
        features=forWindow(features,info.context,{windowStart:info.windowStart,windowEnd:info.windowEnd,
            frameCount:summary.frameCount || info.frameCount});
        for (i=0;i<features.envelope.length;i++) {
            e=features.envelope[i];t=e.time;
            if (t<slot.left || t>=slot.right) continue;
            k=Math.min(599,Math.floor(t*600/summary.duration));
            summary.envelope[k]=Math.max(summary.envelope[k]||0,e.rms);
        }
        for (i=0;i<features.candidates.length;i++) {
            b=features.candidates[i];t=b.time;
            // Small guard bands retain an attack if two estimates cross
            // the ownership boundary in opposite directions. A distinct
            // 62 ms double remains well outside the de-duplication radius.
            if (t<slot.left-0.012 || t>=slot.right+0.012 || t<0 || t>=summary.duration) continue;
            n=summary.events.length;
            point={time:t,frame:eventFrame(t,fd),confidence:b.confidence,strength:b.strength,
                sample:b.sample,origin:features.timeOrigin,windowStart:info.windowStart,quantizationMs:(eventFrame(t,fd)*fd-t)*1000};
            prev=n ? summary.events[n-1] : null;
            if (prev && Math.abs(t-prev.time)<0.025) {
                if (b.confidence>prev.confidence) summary.events[n-1]=point;
            } else summary.events.push(point);
        }
    }
    function resolve(context, features, options) {
        var c = context || {}, o = options || {}, fd = c.frameDuration, cut = c.cut;
        features = forWindow(features, c);
        if (!finite(cut) || !finite(fd) || fd <= 0 || !integer(c.firstFrame) || !integer(c.lastFrame) || c.lastFrame <= c.firstFrame)
            throw error('Invalid composition frame bounds.');
        var tempo = o.tempo === undefined ? 1 : o.tempo, seconds = c.defaultSeconds === undefined ? 0.7 : c.defaultSeconds;
        if (!finite(tempo) || tempo <= 0 || !finite(seconds) || seconds <= 0) throw error('Invalid effect length.');
        var offset = o.offsetFrames === undefined ? 0 : o.offsetFrames;
        if (!integer(offset)) throw error('Offset must be a signed whole frame count.');
        var chosen = null, warning = '', nearby = false, list = features && features.candidates, i, b, distance, best = Infinity;
        if (o.enabled) {
            if (!features || features.version !== 1 || !list || typeof list.length !== 'number' || list.length > 2000) warning = 'NO_AUDIO';
            else if (features.silent) warning = 'SILENT_AUDIO';
            else {
                for (i = 0; i < list.length; i++) {
                    b = list[i];
                    if (!b || !finite(b.time) || !finite(b.confidence) || b.confidence < 0 || b.confidence > 1) continue;
                    if (Math.abs(b.time - cut) > 0.2 + 1e-9) continue;
                    nearby = true;
                    if (b.confidence < 0.6 || !finite(b.attack) || !finite(b.decay) || b.attack < 0 || b.decay < 0) continue;
                    // Once reliable, prefer the event the editor parked on. Confidence breaks ties
                    // within a frame. A louder drum on the next subdivision must not steal this one.
                    distance = Math.abs(eventFrame(b.time,fd) - Math.round(cut / fd));
                    if (distance < best || (distance === best && b.confidence > chosen.confidence)) {
                        chosen = b;
                        best = distance;
                    }
                }
                if (!chosen) warning = nearby ? 'LOW_CONFIDENCE' : 'NO_NEARBY_ONSET';
            }
        }
        var manual = o.lengthMode === 'manual', maxAuto = 120;
        if (chosen && !manual) {
            seconds = bounded(chosen.attack + chosen.decay, 0.18, 0.9);
            for (i = 0; i < list.length; i++) {
                b = list[i];
                if (b !== chosen && b && finite(b.time) && b.confidence >= 0.6 && Math.abs(b.time - chosen.time) > 0.04)
                    seconds = Math.min(seconds, Math.max(0.18, Math.abs(b.time - chosen.time)));
            }
            seconds = bounded(seconds * tempo, 0.18, 0.9); tempo = 1;
            maxAuto = Math.min(120, Math.max(4, Math.round(0.9 / fd)));
        }
        var frames = manual ? o.frames : bounded(Math.round(seconds * tempo / fd), 4, maxAuto);
        if (!integer(frames) || frames < 4 || frames > 120) throw error('Manual length must be 4 to 120 sampling frames.');
        var peak = (chosen ? eventFrame(chosen.time,fd) : Math.round(cut/fd)) + (chosen ? offset : 0), cutFrame = cut / fd, desired = o.presetPeak === undefined ? 50 : o.presetPeak;
        if (!finite(desired) || desired < 20 || desired > 80) throw error('Peak percentage must be between 20 and 80.');
        var intervals, low, high;
        do {
            intervals = frames - 1;
            low = Math.ceil(Math.max(c.firstFrame, Math.max(cutFrame, peak) - intervals + 1, peak - 0.8 * intervals) - 1e-7);
            high = Math.floor(Math.min(c.lastFrame - frames, Math.min(cutFrame, peak) - 1, peak - 0.2 * intervals) + 1e-7);
            if (low <= high || manual || !chosen || frames >= maxAuto) break;
            frames++;
        } while (true);
        if (low > high) throw error('The window cannot contain the cut and peak with endpoint buffers.', 'TIMING_CONFLICT');
        var start = bounded(peak - Math.round(intervals * desired / 100), low, high), pre = peak - start, post = intervals - pre;
        return {version:1, cut:cut, peak:peak * fd, t0:start * fd, t1:(start + intervals) * fd, frames:frames,
            pre:pre, post:post, peakPercent:100 * pre / intervals, synced:!!chosen, basis:manual ? 'manual' : (chosen ? 'audio' : 'default'), confidence:chosen ? chosen.confidence : 0,
            offsetFrames:chosen ? offset : 0, warning:warning};
    }
    return {version:1, eventFrame:eventFrame, mixClock:mixClock, verifyWindow:verifyWindow, firstSample:firstSample, alignMix:alignMix, resolve:resolve, forWindow:forWindow, eligible:eligible, scanWindows:scanWindows, appendWindow:appendWindow};
});

