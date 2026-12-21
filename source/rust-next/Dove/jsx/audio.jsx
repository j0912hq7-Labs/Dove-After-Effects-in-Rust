/* \u5fb7\u8299 Dove 2.8.2 \u2014 \u4e1d\u6ed1\u5361\u70b9: the composition's own sound near a cut, rendered to a short audio file. ES3.
   Up to 8 seconds around the cut. A private sub-second lead-in and end guard are cropped before analysis or audition. AIFF/WAV output
   module, no video frames, through the render queue with the current proxy, effect and solo settings; the panel's
   Node analyses the file (js/audio-runner.js) and plans the window (js/timing-plan.js). Nothing of the user's edit
   changes: the queue and any switches touched for one track are restored before the reply. inspect() only reads; its
   signature lets the panel reuse an analysis while the sound near the cut stays the same. */
(function (g) {
    var VERSION = '3.4.0', MAX_SECONDS = 8, MAX_PROPERTIES = 20000;
    function fail(message, code) { var e = Error(message); e.code = code; return e; }
    function codec() { return g.DoveJSON; }
    function finite(v) { return typeof v === 'number' && isFinite(v); }
    function hash(text) { var h = 0x811c9dc5, i; for (i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0; } return h.toString(16); }
    function hasAudio(l) { try { return l.hasAudio === true; } catch (e) { return false; } }
    function overlaps(l, start, end) { return l.inPoint < end && l.outPoint > start; }
    function find(c, id) { for (var i = 1; i <= c.numLayers; i++) if (c.layer(i).id === Number(id)) return c.layer(i); return null; }
    function dataValue(value, state) {
        if (value === undefined) return null;
        if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean' || value === null) return value;
        try {
            if (typeof value.length === 'number') {
                if (value.length > 64) state.cacheable = false;
                var a = [], i;
                for (i = 0; i < value.length && i < 64; i++) a.push(dataValue(value[i], state));
                return a;
            }
        } catch (ignore) {}
        state.cacheable = false;
        return String(value);
    }
    function keyData(p, k, state) {
        var out = [p.keyTime(k), dataValue(p.keyValue(k), state)], meta = {}, names = ['keyInInterpolationType', 'keyOutInterpolationType', 'keyTemporalContinuous', 'keyTemporalAutoBezier'], i, j, v, eases;
        try {
            for (i = 0; i < names.length; i++) { if (typeof p[names[i]] !== 'function') throw Error('unavailable key interpolation'); meta[names[i]] = String(p[names[i]](k)); }
            names = ['keyInTemporalEase', 'keyOutTemporalEase'];
            for (i = 0; i < names.length; i++) { if (typeof p[names[i]] !== 'function') throw Error('unavailable key ease'); eases = p[names[i]](k); v = []; for (j = 0; j < eases.length; j++) v.push([eases[j].speed, eases[j].influence]); meta[names[i]] = v; }
        } catch (e) { state.cacheable = false; meta.unverified = true; }
        out.push(meta);
        return out;
    }
    function propertyData(p, state, depth) {
        if (!p) return null;
        if (++state.count > MAX_PROPERTIES || depth > 16) throw fail('\u97f3\u9891\u5c5e\u6027\u8fc7\u4e8e\u590d\u6742\uff0c\u672c\u6b21\u505c\u6b62\u81ea\u52a8\u5206\u6790\u3002', 'AUDIO_COMPLEX');
        var out = {name:p.matchName || p.name || ''}, i, n = 0;
        try { if (typeof p.enabled === 'boolean') out.enabled = p.enabled; } catch (ignoreEnabled) {}
        try { n = p.numProperties || 0; } catch (ignoreGroup) {}
        if (n) { out.children = []; for (i = 1; i <= n; i++) out.children.push(propertyData(p.property(i), state, depth + 1)); return out; }
        try { out.expression = p.expressionEnabled ? p.expression : ''; if (out.expression) state.cacheable = false; } catch (ignoreExpression) {}
        try {
            out.keys = [];
            for (i = 1; i <= (p.numKeys || 0); i++) { if (++state.count > MAX_PROPERTIES) throw fail('\u97f3\u9891\u5173\u952e\u5e27\u8fc7\u591a\uff0c\u672c\u6b21\u505c\u6b62\u81ea\u52a8\u5206\u6790\u3002', 'AUDIO_COMPLEX'); out.keys.push(keyData(p, i, state)); }
        } catch (keyError) { if (keyError.code) throw keyError; state.cacheable = false; }
        try { out.value = dataValue(p.valueAtTime ? p.valueAtTime(0, true) : p.value, state); } catch (ignoreValue) { state.cacheable = false; out.value = 'unknown'; }
        return out;
    }
    function prop(l, name, state) { try { return propertyData(l.property(name), state, 0); } catch (e) { if (e.code) throw e; state.cacheable = false; return null; } }
    function sourceData(s, state, depth, ancestors) {
        if (!s) return null;
        if (depth > 12) throw fail('\u97f3\u9891\u9884\u5408\u6210\u5d4c\u5957\u8fc7\u6df1\uff0c\u672c\u6b21\u505c\u6b62\u5206\u6790\u3002', 'AUDIO_COMPLEX');
        var out = {id:s.id, duration:s.duration, frameRate:s.frameRate}, f = null, i;
        try { out.useProxy = !!s.useProxy; f = s.useProxy && s.proxySource ? s.proxySource.file : s.file; if (f) { out.file = f.fsName; out.size = f.length; out.modified = f.modified ? String(f.modified) : null; } } catch (ignoreFile) { state.cacheable = false; }
        if (typeof s.numLayers === 'number' && typeof s.layer === 'function') {
            for (i = 0; i < ancestors.length; i++) if (ancestors[i] === s.id) throw fail('\u97f3\u9891\u9884\u5408\u6210\u5b58\u5728\u5faa\u73af\u4f9d\u8d56\u3002', 'AUDIO_DEPENDENCY');
            out.layers = []; out.states = [];
            var next = ancestors.slice(0); next.push(s.id);
            for (i = 1; i <= s.numLayers; i++) { var l = s.layer(i); out.states.push([l.id, !!l.solo, hasAudio(l) ? l.audioEnabled : null]); if (hasAudio(l)) out.layers.push(layerData(l, state, depth + 1, next)); }
        }
        return out;
    }
    // A layer's effects as far as the sound goes: every effect by name and switch (cheap), the parameters of audio effects
    // only. A video effect never changes the sound, and Roto Brush or Mocha data runs to many thousand values.
    // AE's audio effects: Backwards, Bass & Treble, Delay, Flange & Chorus, High-Low Pass, Modulator, Reverb and Stereo Mixer
    // are ADBE Aud..., Parametric EQ and Tone are ADBE Param EQ and ADBE Tone
    var AUDIO_FX = /^ADBE (Aud|Param EQ$|Tone$)/;
    function effectsData(l, state) {
        var parade = null, out = [], i, n = 0, fx;
        try { parade = l.property('ADBE Effect Parade'); n = parade ? parade.numProperties : 0; } catch (e) { state.cacheable = false; return null; }
        for (i = 1; i <= n; i++) {
            try { fx = parade.property(i); out.push(AUDIO_FX.test(fx.matchName) ? propertyData(fx, state, 1) : {name:fx.matchName, enabled:fx.enabled}); }
            catch (e2) { if (e2.code) throw e2; state.cacheable = false; }
        }
        return out;
    }
    function layerData(l, state, depth, ancestors) {
        return {id:l.id, name:l.name, index:l.index, start:l.startTime, inPoint:l.inPoint, outPoint:l.outPoint, stretch:l.stretch, effectsActive:l.effectsActive, audioEnabled:l.audioEnabled, solo:l.solo,
            timeRemap:l.timeRemapEnabled ? prop(l, 'ADBE Time Remapping', state) : null, audio:prop(l, 'ADBE Audio Group', state), effects:effectsData(l, state), source:sourceData(l.source, state, depth, ancestors)};
    }
    // the frame bounds js/timing-plan.js plans in: A's first frame to B's end, the cut, the default length
    function context(c, cut) {
        var fd = c.frameDuration, cutF = Math.round(cut.time / fd), first = 0, last = Math.floor(c.duration / fd + 0.0001), A = cut.aId ? find(c, cut.aId) : null, B = find(c, cut.bId);
        if (A) first = Math.max(0, Math.min(cutF - 1, Math.ceil(A.inPoint / fd - 0.0001)));
        if (B) last = Math.min(last, Math.max(cutF + 1, Math.floor(B.outPoint / fd + 0.0001)));
        return {cut:cutF * fd, frameDuration:fd, firstFrame:first, lastFrame:last, defaultSeconds:0.7};
    }
    function choices(c) {
        var out = [{id:'mix', name:'\u5408\u6210\u6df7\u97f3'}], i, l;
        for (i = 1; i <= c.numLayers; i++) { l = c.layer(i); if (hasAudio(l)) out.push({id:l.id, name:l.name, enabled:l.audioEnabled !== false}); }
        return out;
    }
    function inspect(c, cut, o) {
        o = o || {};
        if (!c || !cut || !finite(c.frameDuration) || c.frameDuration <= 0 || !finite(cut.time)) throw fail('\u97f3\u9891\u76ee\u6807\u65e0\u6548\u3002', 'AUDIO_TARGET');
        var fd = c.frameDuration, total = Math.floor(c.duration / fd + 0.0001), radius = Math.floor(MAX_SECONDS / 2 / fd + 1e-9), cf = Math.round(cut.time / fd);
        // scanFrame addresses a read-only render window. Keep the real
        // pointer in timingContext and never seek the user's composition.
        var scanning = o.scanFrame !== undefined, scanLayers = [], scanSignature = null, row;
        if (scanning) {
            if (!finite(o.scanFrame) || Math.floor(o.scanFrame) !== o.scanFrame || o.scanFrame < 0 || o.scanFrame >= total || radius < 1)
                throw fail('\u6574\u66f2\u7a97\u53e3\u5df2\u8d85\u51fa\u5f53\u524d\u5408\u6210\u3002', 'AUDIO_TARGET_CHANGED');
            cf = o.scanFrame;
        }
        var start = Math.max(0, cf - radius) * fd, end = Math.min(total, cf + radius) * fd, sourceId = o.sourceId === undefined ? 'mix' : o.sourceId;
        var selected = null, i, l, solo = false, active = [], states = [], state = {count:0, cacheable:true}, sources = choices(c);
        if (sourceId !== 'mix') {
            selected = find(c, sourceId);
            if (!selected || !hasAudio(selected)) throw fail('\u6240\u9009\u97f3\u8f68\u5df2\u4e0d\u5b58\u5728\uff0c\u8bf7\u91cd\u65b0\u9009\u62e9\u3002', 'AUDIO_SOURCE_CHANGED');
            sourceId = selected.id;
        }
        for (i = 1; i <= c.numLayers; i++) if (c.layer(i).solo === true) solo = true;
        for (i = 1; i <= c.numLayers; i++) {
            l = c.layer(i); states.push([l.id, !!l.solo, hasAudio(l) ? l.audioEnabled : null]);
            if (!hasAudio(l) || (!scanning && !overlaps(l, start, end))) continue;
            if (selected) { if (l.id !== selected.id) continue; }
            else if (l.audioEnabled === false || (solo && l.solo !== true)) continue;
            row = layerData(l, state, 0, [c.id]);
            if (scanning) scanLayers.push(row);
            if (overlaps(l, start, end)) active.push(row);
        }
        var pcm = renderWindow(c, start, end);
        var data = {version:3, compId:c.id, name:c.name, duration:c.duration, fd:fd, sourceId:sourceId, window:[start, end],
            display:c.displayStartTime || 0, pcm:pcm, states:states, layers:active};
        if (scanning) {
            // Compare all eligible layers across windows, including layers
            // not yet audible. A stretch/remap change must break the sweep.
            scanSignature = hash(codec().stringify({version:3, clock:PCM_CLOCK, display:c.displayStartTime || 0, compId:c.id, name:c.name, duration:c.duration, fd:fd, sourceId:sourceId, states:states, layers:scanLayers}));
            if (o.scanSignature !== undefined && o.scanSignature !== scanSignature)
                throw fail('\u6574\u66f2\u5206\u6790\u671f\u95f4\u6df7\u97f3\u3001\u53d8\u901f\u6216\u56fe\u5c42\u72b6\u6001\u5df2\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u5206\u6790\u3002', 'AUDIO_TARGET_CHANGED');
        }
        var timingContext = context(c, cut);
        timingContext.trimmedStart = cf > radius;
        timingContext.trimmedEnd = cf + radius < total;
        return {available:active.length > 0 && end > start, scanFrame:scanning ? cf : null, scanSignature:scanSignature, frameCount:total, signature:hash(codec().stringify(data)), cacheable:state.cacheable, sourceId:sourceId, sources:sources, windowStart:start, windowEnd:end,
            duration:end - start, pcmWindow:pcm, context:timingContext, warning:active.length ? null : '\u9644\u8fd1\u6ca1\u6709\u53ef\u542c\u97f3\u9891\uff0c\u6309\u9ed8\u8ba4\u957f\u5ea6\u751f\u6210\u3002'};
    }
    function validate(c, cut, o) {
        var now = inspect(c, cut, o);
        if (o && o.signature && o.signature !== now.signature) throw fail('\u97f3\u9891\u6216\u65f6\u95f4\u6620\u5c04\u5df2\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u5206\u6790\u3002', 'AUDIO_CHANGED');
        return now;
    }
    // AE 27 returned queue times on a 30,720 Hz grid at every tested rate.
    var QUEUE_HZ = 30720, QUEUE_EPS = 0.000000001, PCM_CLOCK = 'ae-pcm-anchor-v2';
    // Nested audio starts and output sample counts can round in opposite
    // directions. Start the physical export on a whole second, which is an
    // exact sample at every integer rate. The file header determines where
    // to trim both ends. Eight ticks leave a full guard sample even at 8 kHz.
    function renderWindow(c, first, end) {
        var anchor = Math.floor(first + QUEUE_EPS);
        var ticks = Math.ceil((end - anchor) * QUEUE_HZ - 0.000001) + 8;
        var wrapped = (finite(c.displayStartTime) && Math.abs(c.displayStartTime) > c.frameDuration * 0.01) ||
            c.duration - (anchor + ticks / QUEUE_HZ) < c.frameDuration * 0.01;
        return {clock:PCM_CLOCK, first:first, end:end, anchor:anchor, ticks:ticks, wrapped:wrapped};
    }
    function queueAligned(t) {
        return finite(t) && t >= 0 && Math.abs(t - Math.round(t * QUEUE_HZ) / QUEUE_HZ) <= QUEUE_EPS;
    }
    function verifyRange(item, origin, span) {
        var first = item.timeSpanStart, length = item.timeSpanDuration;
        if (!queueAligned(first) || Math.abs(first-origin) > QUEUE_EPS ||
                !queueAligned(length) || Math.abs(length-span) > QUEUE_EPS)
            throw fail('AE 未按所选帧范围设置音频窗口，请核对合成帧率。','AUDIO_RANGE');
    }
    function verifyOutput(item, expectedName, format) {
        // Reacquire the module after AE has applied both changes. Use the
        // native path on each platform without folding case or separators.
        var out = item.outputModule(1), actual = out.file;
        var settings = out.getSettings(GetSettingsFormat.STRING);
        if (!expectedName || !actual || actual.fsName !== expectedName || actual.alias || actual.exists ||
                out.postRenderAction !== PostRenderAction.NONE || !settings || settings.Format !== format ||
                settings['Video Output'] === true || settings['Video Output'] === 'On' ||
                settings['Audio Output'] === false || settings['Audio Output'] === 'Off')
            throw fail('AE 的音频输出路径、格式或导出动作已改变，请重新分析。','AUDIO_TARGET_CHANGED');
    }
    function renderPolicy(item) {
        var required = {'Proxy Use':'Current Settings', 'Effects':'Current Settings', 'Solo Switches':'Current Settings'}, actual, key;
        try {
            item.setSettings(required); actual = item.getSettings(GetSettingsFormat.STRING);
            for (key in required) if (required.hasOwnProperty(key) && actual[key] !== required[key]) throw Error(key + ' could not be verified');
        } catch (e) { throw fail('AE \u7684\u97f3\u9891\u6e32\u67d3\u8bbe\u7f6e\u6ca1\u80fd\u8ddf\u968f\u5f53\u524d\u7684\u4ee3\u7406\u3001\u6548\u679c\u548c\u72ec\u594f\u5f00\u5173\uff1a' + e.message, 'AUDIO_RENDER_POLICY'); }
    }
    function audioTemplate(item) {
        var templates = item.outputModule(1).templates, i, name, settings, format, lastError = null;
        for (i = 0; i < templates.length; i++) {
            name = String(templates[i]); if (!/AIFF|WAV|Wave/i.test(name)) continue;
            try {
                item.outputModule(1).applyTemplate(name);
                settings = item.outputModule(1).getSettings(GetSettingsFormat.STRING); format = String(settings.Format || '');
                if (!/^(AIFF|WAV|Wave)/i.test(format)) continue;
                if (settings['Video Output'] === true || settings['Video Output'] === 'On') continue;
                if (settings['Audio Output'] === false || settings['Audio Output'] === 'Off') continue;
                return {name:name, format:format, extension:/AIFF/i.test(format) ? '.aif' : '.wav'};
            } catch (e) { lastError = e; }
        }
        throw fail('\u6ca1\u6709\u53ef\u7528\u7684\u7eaf\u97f3\u9891 AIFF/WAV \u8f93\u51fa\u6a21\u677f\u3002\u8bf7\u5728 AE \u8f93\u51fa\u6a21\u5757\u4e2d\u4fdd\u7559 AIFF 48kHz \u6a21\u677f\u3002' + (lastError ? ' ' + lastError.message : ''), 'AUDIO_TEMPLATE_MISSING');
    }
    function render(c, cut, o) {
        o = o || {};
        var info = validate(c, cut, o);
        if (!info.available) { info.file = null; return info; }
        var rq = app.project.renderQueue;
        if (rq.rendering) throw fail('AE \u6e32\u67d3\u961f\u5217\u6b63\u5728\u5de5\u4f5c\uff0c\u8bf7\u7a0d\u540e\u5206\u6790\u97f3\u9891\u3002', 'AUDIO_QUEUE_BUSY');
        var existing = [], flags = [], item = null, file = null, error = null, result = null, cleanup = [], i, l;
        var pcm = info.pcmWindow, span = pcm.ticks / QUEUE_HZ;
        var wrapper = null, tap = null, origin = pcm.anchor, playhead = c.time;
        for (i = 1; i <= rq.numItems; i++) existing.push({item:rq.item(i), render:rq.item(i).render});
        try {
            // AE validates the queue against the display origin and can move
            // the playhead while rendering a nested view. Only nest when the
            // display origin or end guard makes the direct route unsafe.
            if (pcm.wrapped) {
                var padded = (Math.ceil(span / c.frameDuration) + 1) * c.frameDuration;
                wrapper = app.project.items.addComp('__Dove_Audio_Window', 4, 4, 1, padded, 1 / c.frameDuration);
                wrapper.displayStartTime = 0;
                tap = wrapper.layers.add(c);
                tap.startTime = -pcm.anchor;
                tap.inPoint = 0;
                tap.outPoint = Math.min(span, c.duration - pcm.anchor);
                tap.audioEnabled = true;
                if (!finite(tap.startTime) || Math.abs(tap.startTime + pcm.anchor) > QUEUE_EPS ||
                        !finite(tap.inPoint) || Math.abs(tap.inPoint) > QUEUE_EPS ||
                        !finite(tap.outPoint) || tap.outPoint + pcm.anchor < info.windowEnd - QUEUE_EPS ||
                        !finite(wrapper.duration) || wrapper.duration < span + QUEUE_EPS)
                    throw fail('AE 音频窗口首尾采样位置已改变，请核对合成帧率。','AUDIO_RANGE');
                origin = 0;
            }
            item = rq.items.add(wrapper || c); renderPolicy(item);
            var template = audioTemplate(item);
            var dir, name, roots;
            if (typeof o.ticket !== 'undefined') {
                dir = g.DoveCapture.tempTicket('DoveAudio', o.ticket);
                if (!dir) throw fail('\u627e\u4e0d\u5230\u8fd9\u4e00\u6b21\u7684\u4e34\u65f6\u97f3\u9891\u76ee\u5f55\u3002', 'AUDIO_IO');
                name = 'sound' + template.extension;
            } else {
                // Legacy standalone JSX callers receive a unique temporary file.
                roots = g.DoveCapture.tempRoots();
                if (!roots.length) throw fail('\u627e\u4e0d\u5230\u53ef\u7528\u7684\u4e34\u65f6\u76ee\u5f55\uff0c\u8bf7\u68c0\u67e5 AE \u7684\u4e34\u65f6\u76ee\u5f55\u3002', 'AUDIO_IO');
                dir = new Folder(roots[0].fsName + '/DoveAudio');
                if (dir.alias || !dir.fsName || (!dir.exists && !dir.create()) || !dir.exists) throw fail('\u65e0\u6cd5\u521b\u5efa\u4e34\u65f6\u97f3\u9891\u76ee\u5f55\u3002', 'AUDIO_IO');
                name = 'dove-audio-' + (new Date()).getTime().toString(36) + '-' + Math.floor(Math.random() * 1000000000).toString(36) + template.extension;
            }
            var candidate = new File(dir.fsName + '/' + name);
            if (candidate.exists || candidate.alias) throw fail('\u4e34\u65f6\u97f3\u9891\u6587\u4ef6\u540d\u51b2\u7a81\u3002', 'AUDIO_IO');
            var expectedName = candidate.fsName;
            // Start at zero, then shorten, then move the range. Setting a
            // nonzero start on a full-length item can make AE show a modal
            // while it still has the previous duration.
            if (item.timeSpanStart !== 0) item.timeSpanStart = 0;
            item.timeSpanDuration = span;
            if (origin!==0) item.timeSpanStart = origin;
            verifyRange(item, origin, span);
            // Setting a nonzero start on an item with a file already bound
            // can rescale its duration, e.g. 245768 to 245767.5 at 24 fps.
            item.outputModule(1).file = candidate;
            item.outputModule(1).postRenderAction = PostRenderAction.NONE;
            verifyOutput(item, expectedName, template.format);
            verifyRange(item, origin, span);
            file = candidate;
            if (info.sourceId !== 'mix') {
                // only what has to change is changed; a locked layer is unlocked for it and locked again after (AE refuses any
                // change to a locked layer, even writing back the value it has)
                for (i = 1; i <= c.numLayers; i++) {
                    l = c.layer(i);
                    var want = hasAudio(l) ? l.id === info.sourceId : null, offSolo = l.solo === true, setAudio = want !== null && l.audioEnabled !== want;
                    if (!offSolo && !setAudio) continue;
                    flags.push({layer:l, audio:setAudio ? l.audioEnabled : null, solo:offSolo ? true : null, locked:l.locked === true});
                    if (l.locked) l.locked = false;
                    if (offSolo) l.solo = false;
                    if (setAudio) l.audioEnabled = want;
                }
            }
            for (i = 0; i < existing.length; i++) if (existing[i].render) existing[i].item.render = false;
            item.render = true; rq.render();
            if (item.status !== RQItemStatus.DONE || !file.exists || file.length < 44) throw fail('\u77ed\u533a\u95f4\u97f3\u9891\u6ca1\u6709\u5b8c\u6574\u8f93\u51fa\u3002', 'AUDIO_RENDER_FAILED');
            result = info; result.zeroBasedView = !!wrapper; result.queueStart = origin; result.queueDuration = item.timeSpanDuration; result.file = file.fsName; result.format = template.format; result.template = template.name; result.temporary = true;
        } catch (e) { error = e; }
        finally {
            for (i = flags.length - 1; i >= 0; i--) {
                try { if (flags[i].solo !== null) flags[i].layer.solo = flags[i].solo; } catch (eSolo) { cleanup.push('solo flag: ' + eSolo.message); }
                try { if (flags[i].audio !== null) flags[i].layer.audioEnabled = flags[i].audio; } catch (eFlag) { cleanup.push('audio flag: ' + eFlag.message); }
                try { if (flags[i].locked) flags[i].layer.locked = true; } catch (eLock) { cleanup.push('lock: ' + eLock.message); }
            }
            for (i = 0; i < existing.length; i++) { try { if (existing[i].item.render !== existing[i].render) existing[i].item.render = existing[i].render; } catch (eQueue) { cleanup.push('queue flags: ' + eQueue.message); } }
            if (item) try { item.remove(); } catch (eItem) { cleanup.push('queue item: ' + eItem.message); }
            if (wrapper) try { wrapper.remove(); } catch (eView) { cleanup.push('temporary audio view: ' + eView.message); }
            // Adding a nested view and rendering it can move the parent
            // playhead in AE 27. Restore after unlinking that view. Do not
            // quantize subframe cursors or adjust the display time base.
            try {
                if (finite(playhead) && c.time !== playhead) {
                    c.time = playhead;
                    if (!finite(c.time) || Math.abs(c.time - playhead) > 0.000001) cleanup.push('audio playhead');
                }
            } catch (eTime) { cleanup.push('audio playhead: ' + eTime.message); }
            if ((error || cleanup.length) && file && file.exists) try { if (!file.remove()) cleanup.push('temporary audio file'); } catch (eFile) { cleanup.push('temporary audio: ' + eFile.message); }
            if (cleanup.length) { error = error || fail('\u97f3\u9891\u5df2\u5904\u7406\uff0c\u4f46\u4e34\u65f6\u72b6\u6001\u672a\u80fd\u5b8c\u5168\u8fd8\u539f\uff0c\u8bf7\u6838\u5bf9 AE\u3002', 'AUDIO_CLEANUP'); error.partialMutation = true; error.cleanupError = cleanup.join('; '); }
        }
        if (error) throw error;
        return result;
    }
    // One in-memory observation per panel. No ticket goes in a layer or an AEP.
    // A new source inspection always invalidates that client's previous offer.
    var observations = [], observationId = 0;
    function invalidAudio() { throw fail('音轨、选拍或工程已变，原有效果已保留。请重新分析后再点卡。', 'AUDIO_TARGET_CHANGED'); }
    function observe(c, req, info, project, session) {
        var who = req.rust && req.rust.identity, n, item;
        if (!who) return;
        for (n=observations.length-1; n>=0; n--) if (observations[n].client===who.client) observations.splice(n,1);
        if (!info.available || !req.atPlayhead || !req.expect || (req.audio && req.audio.scanFrame!==undefined)) return;
        if (!who.client || who.project!==project || who.session!==session || who.comp!==c.id ||
                req.expect.projectKey!==project || who.frame!==Math.round(c.time/c.frameDuration)) invalidAudio();
        item = {token:session+'.'+(++observationId)+'.'+req.requestId, client:who.client, session:session, project:project,
            comp:c.id, frame:who.frame, dt:c.frameDuration, pair:!!req.pair, scope:req.scope || 'full',
            first:info.windowStart, end:info.windowEnd, source:info.sourceId, signature:info.signature, cacheable:info.cacheable,
            clock:info.pcmWindow.clock, anchor:info.pcmWindow.anchor, ticks:info.pcmWindow.ticks, wrapped:info.pcmWindow.wrapped};
        observations.push(item);
        if (observations.length>64) observations.shift();
        info.audioTicket=item.token;
    }
    function verifyAudio(c, req, item, project, session) {
        var who = req.rust && req.rust.identity, now;
        if (!item || !who || item.client!==who.client || item.session!==session || item.project!==project ||
                who.project!==project || who.session!==session || item.comp!==c.id || who.comp!==c.id ||
                Math.abs(c.frameDuration-item.dt)>1e-12 || Math.round(c.time/c.frameDuration)!==item.frame) invalidAudio();
        now = inspect(c, {time:item.frame*c.frameDuration}, {sourceId:item.source});
        if (!now.available || now.signature!==item.signature || now.sourceId!==item.source ||
                now.windowStart!==item.first || now.windowEnd!==item.end || now.cacheable!==item.cacheable ||
                item.clock!==PCM_CLOCK || now.pcmWindow.anchor!==item.anchor || now.pcmWindow.ticks!==item.ticks ||
                now.pcmWindow.wrapped!==item.wrapped) invalidAudio();
    }
    function sampleStart(seconds, rate) {
        var x=seconds*rate;
        return Math.ceil(x-Math.min(0.0001,Math.max(1e-7,Math.abs(x)*1e-12))) || 0;
    }
    function sampleFrame(sample, rate, dt) {
        var x = sample / rate / dt, lo = Math.floor(x);
        var tol = Math.min(0.0000005, Math.max(0.000000001, Math.abs(x) * 0.000000000001));
        return lo + (x - lo >= 0.5 - tol ? 1 : 0);
    }
    function consume(c, req, project, session) {
        var b=req.beat, p=req.audioProof, who=req.rust && req.rust.identity, i, item=null;
        if (!who && !p) return null; // Unwrapped legacy dispatch never represents newly measured panel audio.
        if (!who || !p || !b || !b.synced || req.refreshId!==undefined || !req.atCti || !req.expect) invalidAudio();
        for (i=observations.length-1; i>=0; i--) {
            if (observations[i].client===who.client && observations[i].token===p.token) {
                item=observations[i]; observations.splice(i,1); break;
            }
        }
        if (!item || item.source!==p.sourceId || item.scope!==(req.scope || 'full') || item.pair!==!!req.pair ||
                req.expect.projectKey!==item.project || !finite(req.expect.time) ||
                Math.round(req.expect.time/item.dt)!==item.frame || who.frame!==item.frame) invalidAudio();
        verifyAudio(c,req,item,project,session);
        // The offer proves the mix and time range. The measured row must still
        // resolve to its raw sample, frame and offset. A manual length is not a lock.
        if (!finite(b.sample) || b.sample<0 || Math.floor(b.sample)!==b.sample || !finite(b.sampleTime) ||
                !finite(p.sampleRate) || p.sampleRate<8000 || p.sampleRate>96000 || Math.floor(p.sampleRate)!==p.sampleRate ||
                b.sample >= sampleStart(item.end,p.sampleRate)-sampleStart(item.first,p.sampleRate) ||
                Math.abs(b.sampleTime*p.sampleRate-sampleStart(item.first,p.sampleRate)-b.sample)>0.01 || b.sampleTime>=item.end ||
                sampleFrame(sampleStart(item.first,p.sampleRate)+b.sample,p.sampleRate,item.dt)!==b.candidateFrame ||
                !finite(b.cut) || Math.round(b.cut/item.dt)!==item.frame ||
                !finite(b.offsetFrames) || Math.floor(b.offsetFrames)!==b.offsetFrames || Math.abs(b.offsetFrames)>10 ||
                !finite(b.peak) || !finite(b.candidateFrame) || Math.floor(b.candidateFrame)!==b.candidateFrame ||
                Math.abs(b.sampleTime/item.dt-b.candidateFrame)>0.50000051 ||
                Math.round(b.peak/item.dt)!==b.candidateFrame+b.offsetFrames ||
                (b.rule==='locked' ? b.lockedFrame!==b.candidateFrame :
                    ((b.rule!=='nearest' && b.rule!=='strongest') || b.lockedFrame!==null))) invalidAudio();
        return item;
    }
    g.DoveAudio = {version:VERSION, context:context, choices:choices, inspect:inspect, validate:validate, render:render,
        observe:observe, consume:consume, verifyAudio:verifyAudio};
})($.global.__DoveBoot || $.global);

