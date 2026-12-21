/* The panel owns persistence, its transport and the AE selection. This view only
   holds the current measured candidate set and one short in-memory audition. */
(function (w) {
  'use strict';
  if (!w || !w.document) return;
  var d=w.document, current=null, rule='nearest', nextFresh=false, epoch=0;
  var nextScan=false, overview=null;
  var audio=null, source=null, buffer=null, installed=false;
  function el(id) { return d.getElementById(id); }
  function state() { return typeof w.DoveStudioState==='function' ? w.DoveStudioState() : null; }
  function key(s) { return s.projectKey || s.session || ''; }
  function notify() {
    if (w.dispatchEvent && w.Event) w.dispatchEvent(new w.Event('dove-audio-cue'));
  }
  function abort(message) {
    var e=new Error(message);
    e.code='AUDIO_TARGET_CHANGED';
    throw e;
  }
  function stop() {
    if (!source) return;
    var last=source;
    source=null;
    try { last.stop(); } catch (ignore) {}
    try { last.disconnect(); } catch (ignore2) {}
  }
  function releaseDevice() {
    stop();
    buffer=null;
    if (audio && audio.close) {
      try {
        var closing=audio.close();
        if (closing && closing.catch) closing.catch(function () {});
      } catch(ignore) {}
    }
    audio=null;
  }
  function clear() {
    releaseDevice();
    current=null;
    buffer=null;
    resetSweep();
    clearNear();
    epoch++;
    if (el('audioFine')) el('audioFine').hidden=true;
    // Hidden controls must not retain the previous composition's sample,
    // button state or audition frame in the DOM or accessibility tree.
    if (el('audioStamp')) el('audioStamp').textContent='';
    if (el('audioPick')) el('audioPick').textContent='';
    var lock=el('audioLock');
    if (lock) {
      lock.textContent='锁拍';
      lock.title='';
      lock.disabled=true;
      lock.setAttribute('aria-pressed','false');
    }
    ['audioHearBefore','audioHear','audioHearAfter'].forEach(function (id) {
      var x=el(id);
      if (x) { x.disabled=true; x.title=''; }
    });
    if (el('beatWave')) el('beatWave').hidden=true;
    if (el('beatSummary')) el('beatSummary').textContent='';
    if (w.DoveGenerate && w.DoveGenerate.clearSound) w.DoveGenerate.clearSound();
    notify();
  }
  // The project revision may change during AE's own temporary render.
  // Check the session and target plus the exact inspected mix signature.
  function same(scope,s) {
    if (!scope || !s) return !scope && !s;
    return !!s.beat && scope.session===s.session && scope.project===key(s) &&
      scope.compId===s.compId && scope.source===String(s.audioSource) &&
      scope.frame===s.frame && scope.fd===s.frameDuration && scope.count===s.frameCount && scope.origin===s.origin;
  }
  function snapshot(target,id) {
    var s=state();
    if (!s) return null;
    if (current && !same(current.scope,s)) clear();
    var fresh=nextFresh, scan=nextScan;
    nextScan=nextFresh=false;
    var scope={
      epoch:epoch, fresh:fresh, scan:scan, rule:rule, session:s.session, project:target.projectKey || key(s),
      compId:target.compId, source:String(id), frame:s.frame, fd:s.frameDuration, count:s.frameCount, origin:s.origin
    };
    if (current && current.locked) {
      scope.lock={
        sample:current.locked.sample, signature:current.info.signature, rate:current.features.sampleRate,
        start:current.info.windowStart, end:current.info.windowEnd, count:current.features.sampleCount
      };
    }
    return scope;
  }
  function valid(scope) {
    if (!scope) return !state();
    return scope.epoch===epoch && same(scope,state());
  }
  function selection(scope,info,features) {
    var result={rule:scope ? scope.rule : rule};
    if (!scope) return result;
    if (!valid(scope) || (info.sourceId!==undefined && String(info.sourceId)!==scope.source) ||
        Math.round(info.context.cut/info.context.frameDuration)!==scope.frame)
      abort('分析窗口已改变，请重新分析。');
    var old=scope.lock;
    if (!old) return result;
    if (old.signature===info.signature && old.start===info.windowStart && old.end===info.windowEnd &&
        old.rate===features.sampleRate && old.count===features.sampleCount &&
        features.candidates.concat(features.details || []).some(function (b) { return b.sample===old.sample; })) {
      result.lockedSample=old.sample;
    } else if (!scope.fresh) {
      clear();
      abort('锁定的拍点已不属于当前混音，请重新分析。');
    }
    return result;
  }
  function frame(b) {
    if (w.DoveTimingPlan && w.DoveTimingPlan.eventFrame) return w.DoveTimingPlan.eventFrame(b.time,current.fd);
    return typeof b.frame==='number' ? b.frame : Math.round(b.time/current.fd);
  }
  function offset() {
    var x=el('beatOffset'), n=x ? Number(x.value) : 0;
    return isFinite(n) ? Math.max(-10,Math.min(10,Math.round(n))) : 0;
  }
  function target(b) { return frame(b)+offset(); }
  function cue(s) {
    s=s || state();
    if (overview && !same(overview.scope,s)) resetSweep();
    if (!current) return null;
    if (!same(current.scope,s)) {
      clear();
      return null;
    }
    var f=current.features, b=current.choice;
    return {
      windowStart:Math.round(f.timeOrigin/current.fd),
      windowEnd:Math.round((f.timeOrigin+f.duration)/current.fd)-1,
      candidates:current.all.map(frame),
      candidate:b ? frame(b) : null,
      locked:current.locked ? frame(current.locked) : null,
      target:current.locked ? target(current.locked) : b && !current.preview ? target(b) : null
    };
  }
  function item(tag,id,parent,text) {
    var node=d.createElement(tag);
    if (id) node.id=id;
    if (text) node.textContent=text;
    parent.appendChild(node);
    return node;
  }
  function button(id,parent,text,click) {
    var b=item('button',id,parent,text);
    b.type='button';
    b.className='chip-btn';
    b.addEventListener('click',click);
    return b;
  }
  function watch(id,name,handler,capture) {
    if (el(id)) el(id).addEventListener(name,handler,!!capture);
  }
  function option(value,text) {
    var x=item('option',null,el('audioPick'),text);
    x.value=value;
    return x;
  }
  function pct(n) { return Math.round(n*100)+'%'; }
  function label(b) {
    return frame(b)+' 帧 · '+(b.kind==='detail' ? '弱拍 ' : b.kind==='pair' ? '双击 ' : '')+
      pct(b.strength)+' · '+(b.time*1000).toFixed(1)+' ms';
  }
  // Display-only, requested from the existing picker. No new preference,
  // observation, cache entry or action is passed to the generation path.
  function supportsHints() {
    return w.cep_node && typeof w.cep_node.require==='function' &&
      w.DoveTransport && typeof w.DoveTransport.root==='function';
  }
  function hasHint(list,b) {
    return b && b.kind!=='detail' && list.indexOf(b.sample)!==-1;
  }
  function weakAtHead(b) {
    return current.hints && !current.locked && !current.preview && rule==='nearest' &&
      current.choice && current.choice.sample===current.hints.selected &&
      hasHint(current.hints.weak,b);
  }
  function hintLabel(b) {
    if (!current.hints) return '';
    if (weakAtHead(b)) return '同帧弱拍 · ';
    return hasHint(current.hints.pulse,b) ? '节拍倾向 · ' : '';
  }
  function hintText() {
    if (current.hintsPending) return ' · 正在查看节拍提示';
    if (current.hintFailed) return ' · 提示暂不可用，原选择不变';
    if (!current.hints) return '';
    var tags=[], weak=false;
    current.near.forEach(function (b) {
      if (weakAtHead(b)) weak=true;
      if (hasHint(current.hints.pulse,b) && tags.indexOf(frame(b))===-1) tags.push(frame(b));
    });
    var text=tags.length ? ' · 节拍倾向 '+tags.slice(0,3).join('、')+(tags.length>3 ? ' 等' : '')+' 帧' :
      weak ? '' : ' · 附近未见明显节拍倾向';
    if (weak) text+=' · 指针同帧有弱拍，可试听';
    return text;
  }
  function refreshHints() {
    if (!current.hintAction) return;
    current.hintOptions.forEach(function (x) { x.node.textContent=hintLabel(x.beat)+label(x.beat); });
    current.hintAction.textContent=current.hintsPending ? '取消查看节拍提示' :
      current.hints ? '隐藏节拍提示' : current.hintFailed ? '重试节拍提示' : '查看节拍提示';
  }
  function toggleHints() {
    var observed=current, s=state(), pick=el('audioPick');
    pick.value=(observed.locked || observed.preview) && observed.choice ? String(observed.choice.sample) : rule;
    if (!observed.hintAction || !s || s.busy || s.uncertain || s.editing || s.locked) return;
    if (observed.hintsPending || observed.hints) {
      observed.hintsPending=null;
      observed.hints=null;
      observed.hintFailed=false;
      update(false);
      return;
    }
    var ctx={frame:s.frame, frameDuration:observed.fd,
      nearest:rule==='nearest' && !observed.locked && !observed.preview,
      selected:observed.choice ? observed.choice.sample : null};
    var ticket={}, revision=epoch;
    observed.hintsPending=ticket;
    observed.hintFailed=false;
    update(false);
    function finish(v) {
      if (current!==observed || observed.hintsPending!==ticket) return;
      observed.hintsPending=null;
      var live=state();
      if (!cue(live)) return;
      if (revision===epoch && live && !live.busy && !live.uncertain && !live.editing && !live.locked) {
        if (v && Array.isArray(v.pulse) && Array.isArray(v.weak))
          observed.hints={pulse:v.pulse.slice(),weak:v.weak.slice(),selected:ctx.selected};
        else observed.hintFailed=true;
      }
      update(false);
    }
    try {
      var root=w.DoveTransport.root(), runner=w.cep_node.require(root+'/js/audio-runner.js');
      runner.inspectHints({root:root,features:observed.features,context:ctx}).then(finish,function () { finish(null); });
    } catch (ignore) { finish(null); }
  }
  function sign(ms) {
    var text=ms.toFixed(2);
    if (text==='-0.00' || text==='0.00') return '0.00';
    return (ms>0 ? '+' : '')+text;
  }
  // The short list never replaces the full picker. Keep simultaneous
  // frame candidates distinct by sample number, including weak accents.
  function nearestThree(list,cut) {
    return list.slice().sort(function(a,b) {
      return Math.abs(a.time-cut)-Math.abs(b.time-cut) ||
        b.confidence-a.confidence || a.sample-b.sample;
    }).slice(0,3);
  }
  function clearNear() {
    var group=el('audioNear');
    if (!group) return;
    group.hidden=true;
    for (var i=0;i<3;i++) {
      var x=el('audioNear'+(i+1));
      x.hidden=x.disabled=true;
      x.className='chip-btn';
      x.title=x.textContent='';
      x.removeAttribute('aria-label');
      x.removeAttribute('data-sample');
      x.setAttribute('aria-pressed','false');
    }
  }
  function refreshNear() {
    var group=el('audioNear'), row=el('audioHearRow');
    if (!current || !group || !row) return;
    var picks=current.quick, width=row.clientWidth, count=picks.length;
    var compact=width>0 && width<275, tight=width>0 && width<214;
    var budget=tight ? 3 : compact ? 4 : width<330 ? 5 : 6;
    row.setAttribute('data-room',tight ? 'tight' : compact ? 'compact' : 'wide');
    group.hidden=!count;
    var relative=picks.some(function (p) {
      var sameFrame=picks.filter(function (q) { return frame(q)===frame(p); }).length>1;
      return String(frame(p)).length+(sameFrame ? 1 : 0)>budget;
    });
    el('audioNearLabel').textContent=relative ? '相对' : '近拍';
    group.setAttribute('data-relative',relative ? 'true' : 'false');
    for (var i=0;i<3;i++) {
      var b=picks[i], x=el('audioNear'+(i+1));
      if (!b) { x.hidden=x.disabled=true; continue; }
      var at=frame(b), duplicate=picks.filter(function (p) { return frame(p)===at; });
      var suffix=duplicate.length>1 ? String.fromCharCode(65+duplicate.indexOf(b)) : '';
      var delta=at-current.scope.frame, distance=(delta>=0 ? '+' : '')+delta;
      var text=(relative ? distance : String(at))+suffix;
      var selected=current.choice===b, locked=current.locked===b;
      var weak=b.confidence<0.6 || b.kind==='detail';
      var hint='试听第 '+at+' 帧 · 相对指针 '+distance+' 帧 · '+(b.time*1000).toFixed(3)+' ms · '+
        (weak ? '弱拍 · ' : '')+'强度 '+pct(b.strength)+' · 可信度 '+pct(b.confidence);
      if (text.length>budget) text='#'+(i+1);
      x.hidden=false;
      x.disabled=!current.clip || !(w.AudioContext || w.webkitAudioContext);
      x.textContent=text;
      x.setAttribute('data-sample',String(b.sample));
      x.setAttribute('aria-pressed',selected ? 'true' : 'false');
      x.className='chip-btn'+(weak ? ' is-weak' : '')+(locked ? ' is-locked' : '')+
        (selected && current.preview ? ' is-preview' : '');
      x.title=hintLabel(b)+hint+(x.disabled ? ' · 重新分析或检查试听设备' :
        ' · 从起音前约 60 ms 试听。锁拍前不改生成目标，Esc 返回。');
      x.setAttribute('aria-label',x.title);
    }
  }
  function hearNear(index) {
    var s=state();
    if (!cue(s) || (s && (s.busy || s.uncertain || s.editing))) return;
    var b=current.quick[index];
    if (!b || !current.clip) return;
    // Audition does not arm a new lock or change the automatic rule.
    // A pre-existing lock must still be the next generation target.
    var committed=current.locked || current.automatic;
    current.choice=b;
    current.preview=b!==committed;
    el('audioPick').value=current.preview || current.locked ? String(b.sample) : rule;
    update(true);
    hear(0,true);
  }
  function leaveNear(e) {
    if (e.key!=='Escape' && e.keyCode!==27) return;
    if (!cue()) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
    current.choice=current.locked || current.automatic;
    current.preview=false;
    el('audioPick').value=current.locked ? String(current.locked.sample) : rule;
    update(true);
  }
  function initialChoice() {
    // This is a live preview only. The worker makes the authoritative
    // choice and checks the actual fit against the current AE edit.
    var best=null, bestDelta=Infinity;
    var t=current.info.context.cut, cf=Math.round(t/current.fd);
    current.features.candidates.forEach(function (b) {
      if (b.confidence<0.6 || Math.abs(b.time-t)>0.2+1e-9) return;
      var delta=Math.abs(frame(b)-cf);
      if (!best || (rule==='strongest' ?
        b.strength>best.strength || (b.strength===best.strength && delta<bestDelta) :
        delta<bestDelta || (delta===bestDelta && b.confidence>best.confidence))) {
        best=b;
        bestDelta=delta;
      }
    });
    return best;
  }
  function choose(b) {
    if (!cue()) return;
    stop();
    epoch++;
    current.preview=!!b;
    current.locked=null;
    if (!b) current.automatic=initialChoice();
    current.choice=b || current.automatic;
    el('audioPick').value=b ? String(b.sample) : rule;
    update(true);
  }
  function select() {
    var value=el('audioPick').value;
    if (!cue()) return;
    if (value==='hints') { toggleHints(); return; }
    if (value==='nearest' || value==='strongest') {
      rule=value;
      choose(null);
    } else {
      var b=current.near.filter(function (x) { return String(x.sample)===value; })[0];
      if (b) choose(b);
    }
  }
  function lock() {
    if (!cue() || !current.choice) return;
    if (current.locked && !current.preview) { choose(null); return; }
    epoch++;
    current.locked=current.choice;
    current.preview=false;
    el('audioPick').value=String(current.choice.sample);
    update(true);
  }
  function clickWave(e) {
    if (!cue() || !current.near.length) return;
    var r=el('beatWave').getBoundingClientRect();
    if (!(r.width>0)) return;
    var f=current.features, t=f.timeOrigin+(e.clientX-r.left)/r.width*f.duration;
    var b=current.near.reduce(function (a,x) { return Math.abs(t-a.time)<Math.abs(t-x.time) ? a : x; });
    if (Math.abs(t-b.time)*r.width/f.duration<=9) choose(b);
  }
  function hearAt(n,raw) {
    var clip=current.clip, b=current.choice;
    if (!clip || !b || !(w.AudioContext || w.webkitAudioContext)) return null;
    var at=raw ? Math.max(0,Math.round((b.time-clip.timeOrigin)*clip.sampleRate)-Math.round(clip.sampleRate*0.06)) :
      Math.round(((target(b)+n)*current.fd-clip.timeOrigin)*clip.sampleRate);
    return at<0 || at>=clip.frameCount ? null : at/clip.sampleRate;
  }
  function hear(n,raw) {
    if (!cue()) return;
    stop();
    var at=hearAt(n,raw);
    if (at===null) return;
    var observed=current, stamp=el('audioStamp');
    function failed() {
      if (observed===current) stamp.textContent='无法试听，请检查音频设备或重新分析。';
    }
    try {
      if (!audio || audio.state==='closed') audio=new (w.AudioContext || w.webkitAudioContext)();
      if (audio.state==='suspended' && audio.resume) {
        var res=audio.resume();
        if (res && res.catch) res.catch(failed);
      }
      if (!buffer) {
        var pcm=current.clip.decode();
        var next=audio.createBuffer(pcm.channels.length,pcm.frameCount,pcm.sampleRate);
        pcm.channels.forEach(function (channel,index) { next.getChannelData(index).set(channel); });
        buffer=next;
      }
      var node=audio.createBufferSource();
      node.buffer=buffer;
      node.connect(audio.destination);
      node.onended=function () {
        try { node.disconnect(); } catch (ignore) {}
        if (source===node) source=null;
      };
      source=node;
      node.start(0,at,Math.min(0.42,buffer.duration-at));
      update(false);
      if (!raw) stamp.textContent+=' · 从 '+(target(current.choice)+n)+' 帧试听';
    } catch (ignore) { stop(); failed(); }
  }
  // Repaint only after local edits. Static summaries belong to the last
  // worker result and must not be presented as proof of a new visual peak.
  function paint() {
    var cv=el('beatWave'), b=current.choice;
    if (!cv || cv.hidden || !cv.getContext) return;
    var g=cv.getContext('2d');
    if (!g) return;
    var f=current.features, w=cv.width, h=cv.height;
    var max=f.envelope.reduce(function (v,e) { return Math.max(v,e.rms); },0);
    function x(sec) { return (sec-f.timeOrigin)*w/f.duration; }
    function line(sec,color,top) {
      g.fillStyle=color;
      g.fillRect(x(sec),top,1.5,h-top);
    }
    g.clearRect(0,0,w,h);
    g.fillStyle='#9c7654';
    f.envelope.forEach(function (e) {
      var y=max ? e.rms/max*(h/2-6) : 0;
      g.fillRect(x(e.time),h/2-y,Math.max(1,f.frameStep*w/f.duration),2*y);
    });
    current.all.forEach(function (x) { line(x.time,'#ab8450',h-9); });
    line(current.info.context.cut,'#fff1df',0);
    if (b) {
      if (current.locked && current.preview) line(target(current.locked)*current.fd,'#f5b96b',0);
      line(b.time,'#c3c9cc',h/2);
      line(target(b)*current.fd,current.preview ? '#90bcdd' : '#f5b96b',0);
    }
  }
  function update(changed) {
    if (!cue()) return;
    var lock=el('audioLock'), b=current.choice;
    var replacing=current.locked && current.preview;
    lock.textContent=replacing ? '改锁' : current.locked ? '解锁' : '锁拍';
    lock.title=replacing ? '保留第 '+frame(current.locked)+' 帧，点此改锁第 '+frame(b)+' 帧' :
      current.locked ? '解锁并恢复择拍规则' : '锁定当前试听拍';
    lock.setAttribute('aria-pressed',current.locked && !current.preview ? 'true' : 'false');
    refreshNear();
    lock.disabled=!b;
    ['audioHearBefore','audioHear','audioHearAfter'].forEach(function (id,i) {
      var x=el(id);
      x.disabled=hearAt(i-1)===null;
      x.title=b ? '从 '+(target(b)+i-1)+' 帧开始试听' : '请先选择附近的拍点';
    });
    var text='没有可靠拍，请手动定时或选择弱拍试听。';
    if (b) {
      var quant=(frame(b)*current.fd-b.time)*1000;
      text=(current.preview ? '待锁拍 ' : current.locked ? '锁拍 ' : '候选 ')+frame(b)+' 帧 · '+
        (current.preview ? '试听 ' : '目标峰 ')+target(b)+' 帧 · 强度 '+pct(b.strength)+' · 可信度 '+pct(b.confidence)+
        ' · 采样 '+(b.time*1000).toFixed(3)+' ms · 量化 '+sign(quant)+' ms';
      if (b.nearBoundary) text+=' · 临界拍，可试听后逐帧修正';
      if (current.preview) text+=replacing ? ' · 仍锁 '+frame(current.locked) : ' · 锁拍后应用';
      if (!current.clip) text+=' · 重新分析可试听';
      else if (!(w.AudioContext || w.webkitAudioContext)) text+=' · 当前面板不支持试听';
    }
    if (current.hints || current.hintsPending || current.hintFailed || current.hintsShown) {
      refreshHints();
      current.hintsShown=!!(current.hints || current.hintsPending || current.hintFailed);
      text+=hintText();
    }
    el('audioStamp').textContent=text;
    if (changed) {
      paint();
      el('beatSummary').textContent=replacing ? '蓝线试听，仍锁 '+frame(current.locked)+' 帧。按 Esc 返回' : current.preview ? '蓝线为试听位置，白线为指针' :
        b ? '白线为指针，金线为目标峰。生成前复核时长。' : '无可靠重音，按设置的长度生成';
    }
    notify();
  }
  function resetSweep() {
    overview=null;
    if (el('audioSweep')) el('audioSweep').hidden=true;
    var status=el('audioSweepStatus');
    if (status) {
      status.textContent='按合成长度，可中止';
      status.title='';
    }
  }
  function drawSweep(r) {
    var cv=el('audioSweep'), status=el('audioSweepStatus'), s=r.sweep;
    if (!cv || !status || !s) return;
    overview={map:s,scope:r.scope};
    var audible=s.events.filter(function (e) { return e.confidence>=0.6; }).length;
    status.textContent=s.windows+' 窗 · '+audible+' 个可靠拍'+(s.checked ? '' : ' · 不缓存动态音频');
    status.title='实测起音 '+s.events.length+' 个。点击整曲波形可读出附近拍点，合成指针不移动。';
    cv.hidden=!s.envelope.length;
    if (cv.hidden || !cv.getContext) return;
    var g=cv.getContext('2d'), W=cv.width, H=cv.height;
    if (!g) return;
    var max=s.envelope.reduce(function (v,x) { return Math.max(v,x||0); },0);
    g.clearRect(0,0,W,H);
    g.fillStyle='#977454';
    s.envelope.forEach(function (x,i) {
      var a=max ? x/max*(H/2-3) : 0;
      g.fillRect(i*W/600,H/2-a,Math.max(1,W/600),a*2);
    });
    g.fillStyle='#f5b96b';
    s.events.forEach(function (e) {
      if (e.confidence>=0.6) g.fillRect(e.time*W/s.duration,H-4,1,4);
    });
    g.fillStyle='#fff1df';
    g.fillRect(r.scope.frame*W/s.frameCount,0,2,H);
  }
  function readSweep(e) {
    if (!overview || !same(overview.scope,state())) {resetSweep();return;}
    var s=overview.map, area=el('audioSweep').getBoundingClientRect();
    if (!s.events.length || !(area.width>0)) return;
    var at=(e.clientX-area.left)/area.width*s.duration;
    var hit=s.events.reduce(function (a,b) { return Math.abs(a.time-at)<Math.abs(b.time-at) ? a : b; });
    // Only the focus can supply the sample that is actually lockable.
    // Prefer the closest same-frame event strictly inside 12 ms.
    var status=el('audioSweepStatus'), best=null, mismatch=null;
    var rate=s.sampleRate, gap=0.012, other=gap;
    if (current) current.near.forEach(function (x) {
      var d=rate ? Math.abs(Math.round(x.time*rate)-Math.round(hit.time*rate))/rate : Math.abs(x.time-hit.time);
      if (frame(x)===hit.frame) {
        if (d<gap) { best=x; gap=d; }
      } else if (d<other) { mismatch=x; other=d; }
    });
    if (!best && mismatch) {
      status.textContent='总览 '+hit.frame+' 帧 · 本窗 '+frame(mismatch)+' 帧 · 未换拍';
      return;
    }
    if (best) choose(best);
    var quant=best ? (hit.frame*current.fd-best.time)*1000 : hit.quantizationMs;
    status.textContent=hit.frame+' 帧 · '+pct((best || hit).confidence)+' · 量化 '+sign(quant)+' ms'+
      (best ? ' · 可锁拍' : ' · 移到该帧后分析');
  }
  function render(r) {
    if (!install()) return;
    if (!r || !r.info || !r.timing || !r.scope || !valid(r.scope)) {clear();return;}
    if (!r.features) {clear();drawSweep(r);return;}
    if (r.sweep) drawSweep(r);
    // A local signature cannot confirm audio outside the focus window.
    else if (overview) resetSweep();
    stop();
    buffer=null;
    var f=r.features, t=r.timing, ctx=r.info.context;
    var all=f.candidates.concat(f.details || []).sort(function (a,b) { return a.time-b.time; });
    // Only nearby candidates are selectable. Distant peaks remain visible
    // on the ruler; moving the pointer obtains the correct new window.
    var near=all.filter(function (b) { return Math.abs(b.time-ctx.cut)<=0.55+1e-9; });
    current={scope:r.scope,features:f,info:r.info,fd:ctx.frameDuration,near:near,all:all,
      choice:null,locked:null,preview:false,clip:r.audition || null};
    if (t.synced) current.choice=near.filter(function (b) { return b.sample===t.sample; })[0] || null;
    if (t.rule==='locked') current.locked=current.choice;
    current.automatic=current.locked ? initialChoice() : current.choice;
    current.quick=nearestThree(near,ctx.cut);
    clearNear();
    if (current.clip && current.clip.expired) {
      var clip=current.clip;
      if (clip.expired()) current.clip=null;
      else clip.onrelease=function () {
        if (!current || current.clip!==clip) return;
        current.clip=null;
        releaseDevice();
        if (same(current.scope,state())) update(false);
      };
    }
    var pick=el('audioPick');
    pick.textContent='';
    option('nearest','最近可靠拍');
    option('strongest','最强可靠拍');
    current.hintOptions=near.map(function (x) { return {beat:x,node:option(String(x.sample),label(x))}; });
    if (near.length && !f.silent && supportsHints()) {
      current.hintAction=option('hints','查看节拍提示');
      current.hintAction.title='只给已测起音加试听参考，保留当前选择和锁拍。';
    }
    pick.value=current.locked ? String(current.locked.sample) : rule;
    el('audioFine').hidden=!near.length || f.silent;
    update(false);
  }
  function install() {
    if (installed) return true;
    var box=el('beatBox');
    if (!box) return false;
    var progress=item('div',null,box);
    progress.className='audio-fine-row';
    var scanBtn=item('button','audioScan',progress,'分窗扫整曲');
    scanBtn.className='chip-btn';
    scanBtn.type='button';
    scanBtn.title='串行导出整首合成的音频，约每 6 秒一窗。当前窗口完成后可中止。';
    var status=item('span','audioSweepStatus',progress,'按合成长度，可中止');
    status.className='hint';
    status.setAttribute('aria-live','polite');
    var map=item('canvas','audioSweep',box);
    map.width=600;
    map.height=36;
    map.hidden=true;
    map.title='点击读取附近的实测起音';
    map.setAttribute('aria-label','整曲分析波形');
    map.addEventListener('click',readSweep);
    var panel=item('div','audioFine',box);
    panel.hidden=true;
    var row=item('div',null,panel);
    row.className='audio-fine-row';
    var pick=item('select','audioPick',row);
    pick.setAttribute('aria-label','择拍规则或试听拍点');
    pick.addEventListener('change',select);
    button('audioLock',row,'锁拍',lock);
    row=item('div','audioHearRow',panel);
    row.className='audio-fine-row';
    button('audioHearBefore',row,'前一帧',function () { hear(-1); }).setAttribute('aria-label','试听前一帧');
    button('audioHear',row,'试听',function () { hear(0); });
    button('audioHearAfter',row,'后一帧',function () { hear(1); }).setAttribute('aria-label','试听后一帧');
    var group=item('div','audioNear',row);
    group.setAttribute('role','group');
    group.setAttribute('aria-label','按距离试听指针附近三拍');
    group.hidden=true;
    item('span','audioNearLabel',group,'近拍');
    [0,1,2].forEach(function (i) {
      button('audioNear'+(i+1),group,'',function () { hearNear(i); });
    });
    row.addEventListener('keydown',leaveNear);
    if (w.ResizeObserver) {
      var observer=new w.ResizeObserver(function () { if (current) refreshNear(); });
      observer.observe(row);
    } else if (w.addEventListener) w.addEventListener('resize',refreshNear);
    var stamp=item('p','audioStamp',panel);
    stamp.className='hint';
    stamp.setAttribute('aria-live','polite');
    watch('beatWave','click',clickWave);
    function fresh(scan) {
      nextFresh=true;
      nextScan=scan;
      w.setTimeout(function () { nextFresh=nextScan=false; },0);
    }
    watch('audioAnalyze','click',function () {fresh(false);},true);
    watch('audioScan','click',function () {fresh(true);},true);
    watch('audioSource','change',clear,true);
    watch('audioReload','click',clear,true);
    watch('beatSwitch','click',clear,true);
    function edited() {
      epoch++;
      if (!current) return;
      stop();
      w.setTimeout(function () { update(true); },0);
    }
    ['bMinus','bPlus','beatAuto'].forEach(function (id) { watch(id,'click',edited); });
    watch('beatOffset','change',edited);
    if (w.addEventListener) {
      w.addEventListener('unload',function () {
        clear();
        if (w.cep_node && w.DoveTransport && w.DoveTransport.root) {
          try { w.cep_node.require(w.DoveTransport.root()+'/js/audio-runner.js').releaseWorker(); } catch (ignore) {}
        }
      });
    }
    installed=true;
    return true;
  }
  w.DoveAudioUI={render:render,clear:clear,cue:cue,snapshot:snapshot,valid:valid,selection:selection};
  if (!install() && d.addEventListener) d.addEventListener('DOMContentLoaded',install);
})(typeof window!=='undefined' ? window : null);

