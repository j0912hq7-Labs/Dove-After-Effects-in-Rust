/* 德芙 Dove 2.8.2 — the panel's side of a transition card. A card is two requests to AE: prepare renders the frames of
   the transition's window to PNG and returns at once (AE writes them in the background), build makes the transition on
   them. In between the panel waits for the files here, in its own Node, so AE stays free and the wait can be watched and
   stopped. 丝滑卡点 (from the codex 2.8.0 build): the sound near the cut, rendered by AE (audioRender), analysed in a
   separate Node process (js/audio-runner.js), and the window planned around the strongest nearby hit (js/timing-plan.js);
   the cut itself never moves. */
(function (root) {
  'use strict';
  function fail(message, code) { var e = new Error(message); e.code = code; return e; }
  function node() {
    var n = root.cep_node;
    if (!n || !n.require) throw fail('这个 AE 版本没有给面板开放 Node，德芙无法等待画面写完。', 'NO_NODE');
    return n;
  }
  function pad(i) { var s = String(i); while (s.length < 6) s = '0' + s; return s; }

  // ---------- the frames AE writes ----------
  // A PNG AE has finished writing ends with its IEND chunk (the type, then the 4-byte CRC); a file still being written
  // is shorter or ends elsewhere.
  function complete(fs, Buffer, file) {
    var fd, st, tail;
    try {
      st = fs.statSync(file); if (st.size < 68) return false;
      fd = fs.openSync(file, 'r'); tail = Buffer.alloc(8); fs.readSync(fd, tail, 0, 8, st.size - 8);
      return tail.toString('latin1', 0, 4) === 'IEND';
    } catch (e) { return false; }
    finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (ignore) {} }
  }
  // job: {dir, first, last} as prepare replied; o: {progress(done, total), stopped() → true to give up, stallMs, firstMs}.
  // The wait ends when AE has written nothing new for stallMs (out of memory, a render error); for the first frame, which
  // also pays for loading the heavy layers, firstMs. Any file AE starts or finishes counts as something new: it may write
  // them out of order.
  function waitFrames(job, o) {
    o = o || {};
    var n = node(), fs = n.require('fs'), path = n.require('path'), Buffer = n.require('buffer').Buffer;
    var total = job.last - job.first + 1, next = job.first, last = Date.now(), stall = o.stallMs || 90000, first = o.firstMs || Math.max(stall, 180000), seen = '';
    return new Promise(function (resolve, reject) {
      (function tick() {
        if (o.stopped && o.stopped()) { reject(fail('已取消，工程没有任何改动。', 'CANCELLED')); return; }
        var moved = false, now;
        while (next <= job.last && complete(fs, Buffer, path.join(job.dir, 'f_' + pad(next) + '.png'))) { next++; moved = true; }
        now = activity(fs, path, job.dir, next);
        if (moved || now !== seen) { seen = now; last = Date.now(); }
        if (moved && o.progress) o.progress(next - job.first, total);
        if (next > job.last) { resolve(total); return; }
        var limit = next === job.first ? first : stall;
        if (Date.now() - last > limit) { reject(fail('AE 已经 ' + Math.round(limit / 1000) + ' 秒没有写出新的画面（内存不足或渲染出错？），请稍后再点一次。', 'FRAMES_STALLED')); return; }
        setTimeout(tick, moved ? 60 : 150);
      })();
    });
  }
  // what AE has put in the folder: how many frame files, and how far the one waited for has got
  function activity(fs, path, dir, next) {
    var count = 0, size = 0, names, i;
    try { names = fs.readdirSync(dir); for (i = 0; i < names.length; i++) if (/^f_\d{6}\.png$/.test(names[i])) count++; } catch (e) { return ''; }
    try { size = fs.statSync(path.join(dir, 'f_' + pad(next) + '.png')).size; } catch (e2) { size = 0; }
    return count + ':' + size;
  }

  // ---------- 丝滑卡点 ----------
  // Place the visual peak on the nearest frame. Only the user's signed offset moves it.
  function defaultOffset() { return 0; }
  function cacheDir() { var n = node(), path = n.require('path'), os = n.require('os'); return path.join(os.tmpdir(), 'DoveAudio', 'features'); }
  var running = null, liveAudio = [];
  function releaseAudio(job) {
    if (!job) return;
    for (var i = liveAudio.length - 1; i >= 0; i--) if (liveAudio[i].job === job) liveAudio.splice(i, 1);
    job.release();
  }
  // Compatibility with callers that only have the file name. Unowned names
  // and late replies are inert, even if the directory happens to be named DoveAudio.
  function removeAudio(file) {
    for (var i = 0; file && i < liveAudio.length; i++) if (liveAudio[i].file === file) { releaseAudio(liveAudio[i].job); return; }
  }
  // o: {request, root, target:{compId, atPlayhead, expect}, sourceId, plan:{offsetFrames, lengthMode, frames, tempo, presetPeak},
  //     stage(text), stopped()} → {timing (js/timing-plan.js), features, info} — timing.synced false: no usable beat here
  var audioPending = null, lastListen = null, lastRunner = null;
  function unavailable(code,cut) {
    return {version:1, synced:false, cut:cut, confidence:0, offsetFrames:0, warning:code};
  }
  function identity(o,info) {
    return JSON.stringify([root.DoveTimingPlan && root.DoveTimingPlan.mixClock || '', o.projectKey || '', o.compId, String(info.sourceId), info.signature, info.windowStart, info.windowEnd, info.pcmWindow]);
  }
  function clearSound() {
    lastListen = null;
    if (lastRunner && lastRunner.clearSession) lastRunner.clearSession();
    if (lastRunner && lastRunner.releaseWorker) lastRunner.releaseWorker();
    lastRunner = null;
    if (audioPending) audioPending.stop = true;
    if (running && running.cancel) running.cancel();
  }
  function beat(o) {
    if (o.enabled === false) return Promise.resolve({timing:unavailable('',0),features:null,info:null});
    if (audioPending) return Promise.reject(fail('上一段音频还在分析，请稍候。', 'AUDIO_BUSY'));
    var info = null, file = null, runner = null, job = null, config = null, key = null;
    var target = Object.assign({},o.target), sourceId = o.sourceId, params = Object.assign({},o.plan), ui=root.DoveAudioUI;
    var mine={stop:false}, scope=ui && ui.snapshot ? ui.snapshot(target,sourceId) : null;
    if (target.expect) target.expect=Object.assign({},target.expect);
    audioPending=mine;
    function check() {
      if (mine.stop || (o.stopped && o.stopped())) throw fail('已取消，工程没有任何改动。', 'CANCELLED');
      if (ui && ui.valid && !ui.valid(scope)) throw fail('音源、合成或指针已变，请重新分析。','AUDIO_TARGET_CHANGED');
    }
    function ask(action,extra) { return o.request(action,Object.assign({},target,extra)); }
    function verify(r) {
      if (target.atPlayhead && target.expect && typeof target.expect.time === 'number' && r.context && r.context.frameDuration &&
          Math.round(target.expect.time/r.context.frameDuration)!==Math.round(r.context.cut/r.context.frameDuration))
        throw fail('播放头已移动，请确认目标帧后再试。','AUDIO_TARGET_CHANGED');
      if (r.sourceId!==undefined && String(r.sourceId)!==String(sourceId))
        throw fail('音轨已变化，请重新选择。','AUDIO_TARGET_CHANGED');
    }
    function done() {
      if(audioPending===mine){audioPending=null;running=null;}
    }
    function response(features,timing) {
      check();
      return {timing:timing, features:features, info:info, scope:scope,sweep:sweep,
        audition:lastListen && key && lastListen.key===key && (!lastListen.clip.expired || !lastListen.clip.expired()) ? lastListen.clip : null};
    }
    function prepare(features){
      check();
      if (!features && scope && scope.lock && !scope.fresh)
        throw fail('原锁拍的音轨已不可用，原有效果已保留。请重新分析。','AUDIO_TARGET_CHANGED');
      if (!features) return response(null,unavailable('NO_AUDIO',info.context.cut));
      var timingAPI=root.DoveTimingPlan;
      if (timingAPI.forWindow) features=timingAPI.forWindow(features,info.context,info);
      var opts=Object.assign({},params,{enabled:true});
      if (ui && ui.selection) Object.assign(opts,ui.selection(scope,info,features));
      var locked=opts.lockedSample!==undefined && opts.lockedSample!==null;
      if (features.silent && !locked) return response(features,unavailable('SILENT_AUDIO',info.context.cut));
      // The JS resolver is the compatibility reference for older hosts.
      // Packaged Rust workers own timing after actual PCM analysis.
      if (runner && runner.planBeat) {
        var list=timingAPI.eligible(features,opts);
        running=runner.planBeat({root:o.root,context:info.context,beats:list,plan:opts});
        return running.then(function (timing) { running=null;return response(features,timing); });
      }
      return response(features,timingAPI.resolve(info.context,features,opts));
    }
    var sweep=null, focusInfo=null, focused=null;
    function measureWindow(scanFrame,focus) {
      var args={sourceId:sourceId};
      if (scanFrame!==undefined) {
        args.scanFrame=scanFrame;
        if (sweep) args.scanSignature=sweep.signature;
      }
      check();
      return ask('audioInspect',{audio:args}).then(function(i){
        check();verify(i);info=i;file=null;key=null;
        if (sweep && (i.scanFrame!==scanFrame || i.scanSignature!==sweep.signature ||
            i.frameCount!==sweep.frameCount || Math.abs(i.context.frameDuration-sweep.frameDuration)>1e-9))
          throw fail('整曲分析期间音源或时间范围已变化。','AUDIO_TARGET_CHANGED');
        if (!info.available) return null;
        if (info.pcmWindow!==undefined || info.audioTicket) {
          if (!root.DoveTimingPlan.verifyWindow) throw fail('请重新载入插件以使用当前音频时基。','AUDIO_TARGET_CHANGED');
          root.DoveTimingPlan.verifyWindow(info);
        }
        key=identity(target,info);
        if (focus && info.cacheable && focused && focused.key===key) return focused.data;
        runner=node().require(o.root+'/js/audio-runner.js');lastRunner=runner;
        var fresh=!!(scope && scope.fresh);
        config={root:o.root,timeOrigin:info.windowStart,pcmWindow:info.pcmWindow,frameDuration:info.context.frameDuration,persistent:true,
          cacheMode:'session',cacheKey:focus && info.cacheable && target.projectKey ? key : null,cacheDir:cacheDir(),projectKey:target.projectKey,fresh:fresh};
        var cached=config.cacheKey && !fresh ? runner.readCached(config) : null;
        if (cached) return cached;
        if (o.stage && !sweep) o.stage('AE 导出指针附近的声音');
        job=runner.reserveAudio();
        var request=Object.assign({},args,{sourceId:info.sourceId,signature:info.signature,ticket:job.token});
        return ask('audioRender',{audio:request}).then(function(r){
          if (!r.file) {
            check();verify(r);
            if (info.pcmWindow || info.audioTicket) throw fail('AE 没有返回本次音频窗口，请重新分析。','AUDIO_TARGET_CHANGED');
            return null;
          }
          file=job.accept(r);
          liveAudio.push({file:file,job:job});
          check();verify(r);
          if (r.pcmWindow!==undefined || info.pcmWindow!==undefined) root.DoveTimingPlan.verifyWindow(info,r);
          if ((r.signature!==undefined && r.signature!==info.signature) ||
              (r.windowStart!==undefined && r.windowStart!==info.windowStart) ||
              (r.windowEnd!==undefined && r.windowEnd!==info.windowEnd) ||
              (sweep && (r.scanFrame!==scanFrame || r.scanSignature!==sweep.signature)))
            throw fail('混音窗口已变化，请重新分析。','AUDIO_TARGET_CHANGED');
          config.file=file;
          if (job.identity) config.sourceStamp=job.identity();
          if (o.stage && !sweep) o.stage('定位重音');
          running=runner.analyze(config);
          return running;
        });
      }).then(function(features){
        running=null;check();
        if (features && root.DoveTimingPlan.alignMix) features=root.DoveTimingPlan.alignMix(features,info);
        var coversFocus=sweep && !focus && key && info.cacheable && focusInfo.cacheable && key===identity(target,focusInfo);
        if ((focus || coversFocus) && job && job.listen && features && features.sampleRate && ui) {
          try { lastListen={key:key,clip:job.listen(features.timeOrigin,info.context.cut)}; }
          catch(ignore) { lastListen=null; }
        }
        if (coversFocus) focused={key:key,data:features};
        releaseAudio(job);job=null;
        return features;
      });
    }
    function scan() {
      if (!target.expect || target.atPlayhead!==true || !scope || typeof scope.frame!=='number')
        throw fail('整曲分析需要确认当前合成和指针。','AUDIO_TARGET_CHANGED');
      var api=root.DoveTimingPlan;
      return ask('audioInspect',{audio:{sourceId:sourceId,scanFrame:scope.frame}}).then(function(i){
        check();verify(i);
        if (i.scanFrame!==scope.frame || !i.scanSignature)
          throw fail('当前宿主尚未支持分窗，请重新载入插件。','AUDIO_TARGET_CHANGED');
        focusInfo=i;
        var fd=i.context.frameDuration, windows=api.scanWindows(i.frameCount,fd), index=0;
        sweep={frameDuration:fd,frameCount:i.frameCount,duration:i.frameCount*fd,signature:i.scanSignature,
          windows:0,events:[],envelope:[],checked:i.cacheable!==false};
        function next(){
          check();
          if(index===windows.length) {
            if(o.stage)o.stage('复核指针附近的拍点',0.96);
            return measureWindow(scope.frame,true);
          }
          var slot=windows[index++];
          if (o.stage)o.stage('整曲分析 '+index+' / '+windows.length,0.03+0.90*(index-1)/windows.length);
          return measureWindow(slot.scanFrame,false).then(function(f){
            check();
            if (info.available && !f) throw fail('整曲分窗未完整导出，请重试。','AUDIO_TARGET_CHANGED');
            api.appendWindow(sweep,slot,info,f);
            return next();
          });
        }
        return next();
      });
    }
    return Promise.resolve().then(function () {
      check();
      if (o.stage) o.stage('读取指针附近的音频');
      return scope && scope.scan ? scan() : measureWindow(undefined,true);
    }).then(prepare).then(function(r){done();return r;},function(e){
      if (job && !(e && e.unknownOutcome)) releaseAudio(job);
      done();
      // A rejected physical range is not a silent track. Do not fall
      // back to a previous clip or a default duration for a measured mix.
      if (info && info.pcmWindow && e && e.code==='AUDIO_RANGE' && !e.partialMutation && !e.unknownOutcome) {
        e=fail('AE 导出的音频窗口缺少所需采样，请检查输出模板并重新分析。','AUDIO_TARGET_CHANGED');
        e.underlyingCode='AUDIO_RANGE';
      }
      if (e && /^(AUDIO_CHANGED|AUDIO_TARGET_CHANGED|AUDIO_SOURCE_CHANGED)$/.test(e.code)) {
        lastListen=null;
        if (lastRunner && lastRunner.clearSession) lastRunner.clearSession();
      }
      if (scope && scope.lock && e && typeof e==='object') e.lockedAudio=true;
      throw e;
    });
  }
  function stopBeat() { if (audioPending) audioPending.stop=true; if (running && running.cancel) running.cancel(); }
  var WARNINGS = {NO_AUDIO:'附近没有可用的音频', SILENT_AUDIO:'切点附近是静音', LOW_CONFIDENCE:'切点附近的重音不明确', NO_NEARBY_ONSET:'切点前后 0.2 秒内没有可靠的重音',
    NO_ROOM:'切点前后的镜头太短，放不下卡点的窗口', PLAN_FAILED:'没能按重音排出转场窗口'};
  function warning(t) { return t && t.warning ? (WARNINGS[t.warning] || t.warning) : ''; }
  // a failure of the sound's export or analysis, in words (the analysis worker's own messages are English)
  var REASONS = {AUDIO_RANGE:'音频文件未完整覆盖所选窗口，请核对导出设置后重新分析', NO_NODE:'这个 AE 版本没有给面板开放 Node', AUDIO_RUNTIME_UNAVAILABLE:'缺少 Node 或 Rust 音频模块，请校验安装包', AUDIO_TIMEOUT:'音频分析超时', AUDIO_WORKER:'音频分析出错',
    AUDIO_PROTOCOL:'音频分析出错', AUDIO_BUSY:'上一段音频还在分析', AUDIO_FORMAT:'读不了导出的音频', AUDIO_BOUNDS:'这段音频超出了分析范围', AUDIO_INPUT:'音频分析参数无效'};
  function reason(e) {
    var m = e && e.message ? String(e.message) : '';
    if (e && REASONS[e.code]) return REASONS[e.code];
    if (/[^\x00-\x7f]/.test(m)) return m.replace(/[。.]+$/, '');   // the host's own words
    return '读取或分析音频失败' + (e && e.code ? '（' + e.code + '）' : '');
  }

  root.DoveGenerate = {waitFrames:waitFrames, complete:complete, beat:beat, stopBeat:stopBeat, clearSound:clearSound, defaultOffset:defaultOffset, warning:warning, reason:reason, removeAudio:removeAudio};
})(typeof window !== 'undefined' ? window : this);


