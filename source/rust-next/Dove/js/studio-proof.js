/* Read-only, in-panel proof. No timeline navigation, layer toggles or host Undo.
   The controller owns AE. The inspector only accepts a frame that can be tied
   to the same session, instance, parameter revision and requested source. */
(function (w, doc) {
  'use strict';
  function $(id) { return doc.getElementById(id); }
  function node(tag, name, text) {
    var el = doc.createElement(tag);
    if (name) el.className = name;
    if (text) el.textContent = text;
    return el;
  }
  function label(el, txt) { if (el.textContent !== txt) el.textContent = txt; }
  function button(id, name, help) {
    var b = node('button', 'studio-proof-button', name);
    b.type = 'button'; b.id = id; b.title = help;
    b.setAttribute('aria-label', help);
    b.setAttribute('aria-pressed', 'false');
    return b;
  }
  function integral(n) { return Number.isSafeInteger(n); }
  function relativeWindow(b) {
    if (!b || !Array.isArray(b.window) || !(Number.isFinite(b.fps) && b.fps > 0)) return null;
    var a = Math.round(b.window[0] * b.fps), z = Math.round(b.window[1] * b.fps);
    return (integral(a) && integral(z) && z >= a) ? [a,z] : null;
  }
  function keyOf(s) {
    var b = s && s.bound;
    if (!b || b.compId !== s.compId || !b.targetId || s.locked || s.uncertain) return '';
    return JSON.stringify([s.session, s.projectKey, b.compId, b.uid, b.targetId, b.preset, b.active, s.displayProfile || null]);
  }
  function stamp(s) {
    var b = s.bound, cue = b && b.cue;
    return JSON.stringify([keyOf(s), s.revision, b && b.sig, s.frame, s.frameCount, s.frameDuration, s.origin,
      b && b.fps, b && b.window, cue && cue.peak, cue && cue.cut]);
  }

  // The established track is draggable and edits the time window. This second
  // ruler is deliberately read-only: nothing moves when two marks coincide.
  function ruler(id) {
    var box = node('div', 'studio-ruler'), rail = node('div', 'studio-ticks');
    var tags = node('div', 'studio-cues'), signature = '';
    box.id = id; box.hidden = true;
    box.appendChild(rail); box.appendChild(tags);
    rail.setAttribute('aria-hidden','true');
    return {element:box, draw:function (markers, bounds, otherBeats) {
      var visible = markers.filter(function (m) { return integral(m[2]); });
      var cacheKey = JSON.stringify([visible, bounds, otherBeats]);
      if (signature === cacheKey) return;
      signature = cacheKey;
      box.hidden = !visible.length;
      rail.textContent = tags.textContent = '';
      if (box.hidden) return;
      var limits = visible.map(function (m) {return m[2];});
      // The host returns inclusive first and last frame numbers. The painted
      // bar spans [first, last + 1), like the editable timing track below.
      if (bounds) limits.push(bounds[0],bounds[1] + 1);
      var low = Math.min.apply(null,limits), high = Math.max.apply(null,limits);
      var pad = Math.max(2, Math.round((high - low) * 0.045));
      low -= pad; high += pad;
      function percent(f) { return 100 * (f - low) / (high - low); }
      var period = Math.max(1, Math.ceil((high - low) / 42));
      rail.style.setProperty('--station', (100 * period / (high - low)) + '%');
      if (bounds && integral(bounds[0]) && integral(bounds[1])) {
        var span = node('span','studio-duration');
        span.style.left = percent(bounds[0]) + '%';
        span.style.width = (percent(bounds[1] + 1)-percent(bounds[0])) + '%';
        rail.appendChild(span);
      }
      (otherBeats || []).slice(0,64).forEach(function (f) {
        if (!integral(f) || f < low || f > high) return;
        var tick = node('i','studio-beat-tick'); tick.style.left = percent(f)+'%'; rail.appendChild(tick);
      });
      var positions = [];
      visible.forEach(function (mark) {
        var type = mark[0], name = mark[1], frame = mark[2], x = percent(frame);
        var occupied = positions.filter(function (p) { return Math.abs(x-p.x) < 4; });
        var row = 0;
        while (occupied.some(function (p) {return row === p.row;})) row++;
        positions.push({x:x,row:row});
        var pin = node('i', 'studio-pin mark-' + type), legend = node('span','mark-' + type, name + ' ' + frame);
        pin.style.left = x + '%'; pin.style.top = (2 + row * 6) + 'px';
        pin.title = name + ' · 相对第 ' + frame + ' 帧';
        legend.title = pin.title;
        rail.appendChild(pin);
        tags.appendChild(legend);
      });
      rail.style.height = Math.max(13, 9 + 6 * Math.max.apply(null, positions.map(function (p) { return p.row; }))) + 'px';
      box.title = '所有标记都以合成起点为 0 帧。' +
        (bounds ? ' 当前窗口 ' + bounds[0] + '–' + bounds[1] + ' 帧。' : '') +
        ' 目标按配方计算，实测只显示已复核的画面峰值。';
    }};
  }
  function mount(api) {
    var pane = doc.querySelector('#adjustBody .screen'), img = $('peakFrame'), nav = $('proofNav');
    if (!pane || !img || !nav) return;
    var proof = node('div','studio-proof-actions');
    var before = button('studioOriginal','按住看原片','按住查看同帧原片，松开回到效果画面');
    var play = button('studioLoop','短循环','按合成帧率循环最近一小段实帧');
    var status = node('div','studio-proof-state'), overlay = node('div','studio-overlay');
    var transport = node('div','proof-seek studio-local-seek'), frameLabel = node('div','studio-current-frame');
    frameLabel.id = 'studioFrameLabel';
    frameLabel.setAttribute('aria-live','off');
    transport.hidden = frameLabel.hidden = true;
    transport.setAttribute('role','group'); transport.setAttribute('aria-label','循环实帧，不移动 AE 指针');
    function localButton(id, help, step, source) {
      var item = node('button');
      item.id = id; item.type = 'button'; item.title = help; item.setAttribute('aria-label',help);
      if (source) item.appendChild($(source).querySelector('svg').cloneNode(true));
      item.addEventListener('click',function () { scrub(step); });
      transport.appendChild(item);
      return item;
    }
    var back = localButton('studioBack','暂停并查看上一帧',-1,'proofPrev');
    var home = localButton('studioPeak','暂停并回到效果峰值',0);
    var ahead = localButton('studioAhead','暂停并查看下一帧',1,'proofNext');
    var cuts = ruler('studioCutClock'), beats = ruler('studioBeatClock');
    var compact = false, beatFold = node('button','chip-btn studio-audio-fold','收起');
    var brief = node('span','studio-beat-brief');
    beatFold.type = 'button'; beatFold.id = 'studioAudioFold';
    beatFold.setAttribute('aria-controls','beatBox');
    brief.hidden = beatFold.hidden = true;
    beatFold.addEventListener('click',function () { compact = !compact; refresh(); });
    var detail = node('div','studio-cue-detail');
    var colorNote = node('div','studio-cue-detail');
    colorNote.id = 'studioDisplayNote';
    colorNote.hidden = true;
    colorNote.setAttribute('role','status');
    detail.hidden = true;
    proof.hidden = overlay.hidden = status.hidden = true;
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    overlay.setAttribute('aria-hidden','true');
    proof.appendChild(before); proof.appendChild(play);
    pane.appendChild(overlay); pane.appendChild(proof); pane.appendChild(status);
    pane.appendChild(frameLabel); pane.appendChild(transport);
    $('cutCue').parentElement.insertBefore(cuts.element, $('cutCue').nextSibling);
    $('cutCue').parentElement.insertBefore(detail,cuts.element);
    $('cutCue').parentElement.insertBefore(colorNote,cuts.element);
    $('beatBox').appendChild(beats.element);
    var nextId = 0, memoryLimit = 128 * 1024 * 1024;
    var loop = null, hold = null, cached = null, observed = '', lastFrame = null;
    // This receipt lives only as long as the visible, confirmed AE image.
    // Never retag a retained old image when an edit advances the revision.
    var visible = null;
    // Reserve a short line in the information area. Never place a warning
    // over pixels, or suggest that display-only values changed the project.
    function updateColorNote(s) {
      var p=s.displayProfile, d=overlay.firstChild && !overlay.hidden ? overlay.firstChild.doveDisplay : img.doveDisplay;
      var text='',tip='';
      if (p && s.bound && (p.ocio || p.linear || typeof p.space !== 'string' || !/^(?:none|无)?$/i.test(p.space.trim()))) {
        text='当前工作空间暂不支持面板核色，请在 AE 查看';
      } else if (s.bound && (!img.hidden || !overlay.hidden) && d && d.note) {
        text=d.label+(p && p.bpc===32 ? ' · 超白与负值截断' : ' · 请在 AE 核色');
        tip=d.note;
      }
      label(colorNote,text);
      colorNote.title=tip || text;
      colorNote.hidden=!text;
    }
    function forgetVisible() {
      visible = null;
      img.doveDisplay = null;
      colorNote.hidden = true;
      if (loop || hold) stopAll();
    }
    function confirmVisible(frame, revision, sig, picture) {
      forgetVisible();
      var s = api.state(), b = s.bound;
      if (picture && img.src === picture.src && revision === s.revision) {
        img.doveDisplay=picture.display || null;
        updateColorNote(s);
      }
      if (!frame || !picture || !ready(s) || !s.session || !s.projectKey || !b || b.active !== true ||
          !integral(s.frame) || !integral(revision) || revision !== s.revision || !sig || sig !== b.sig ||
          frame.targetId !== b.targetId || frame.compId !== b.compId || frame.active !== true ||
          frame.frame !== currentFrame() || !integral(frame.peak) || frame.peak !== Number(nav.dataset.peak) ||
          !integral(frame.minFrame) || !integral(frame.maxFrame) || frame.frame < frame.minFrame || frame.frame > frame.maxFrame ||
          !/^[a-f0-9]{32}$/.test(frame.token) || !/^[a-f0-9]{32}$/.test(frame.group) || frame.token === frame.group ||
          !img.complete || !img.naturalWidth || img.naturalWidth !== picture.w || img.naturalHeight !== picture.h ||
          typeof picture.src !== 'string' || !/^data:image\/png;base64,/.test(picture.src) || img.src !== picture.src) return false;
      visible = {source:w.DoveProofSource, stamp:stamp(s), frame:frame.frame, src:picture.src, w:picture.w, h:picture.h,display:picture.display};
      return true;
    }
    function reusable(j, frame, s) {
      var v = visible;
      return v && frame === v.frame && frame === j.frame && currentFrame() === frame && v.source === j.source &&
        v.stamp === j.stamp && v.stamp === stamp(s) && img.complete && img.naturalWidth === v.w &&
        img.naturalHeight === v.h && img.src === v.src ? v : null;
    }
    function currentFrame() {
      var f = nav.getAttribute('data-frame');
      return !nav.hidden && f !== null && integral(Number(f)) ? Number(f) : null;
    }
    function ready(s) {
      return keyOf(s) && s.bound.active !== false && s.bound.uid && !s.busy && !s.editing && !img.hidden && !img.classList.contains('enlarged') &&
        !doc.hidden && !doc.body.classList.contains('module-open') && $('page-adjust').classList.contains('is-active') &&
        currentFrame() !== null && !pane.classList.contains('is-waiting') &&
        w.DoveProofSource && typeof w.DoveProofSource.read === 'function';
    }
    function task(s) {
      return {source:w.DoveProofSource, stamp:stamp(s), frame:currentFrame(), pending:null, stopped:false};
    }
    function valid(j) {
      var s = api.state();
      return j && !j.stopped && j.source === w.DoveProofSource && ready(s) &&
        stamp(s) === j.stamp && currentFrame() === j.frame;
    }
    function cancel(j) {
      if (!j || j.stopped) return;
      j.stopped = true;
      if (j.raf) w.cancelAnimationFrame(j.raf);
      if (j.pending && typeof j.source.cancel === 'function') {
        try { Promise.resolve(j.source.cancel(j.pending)).catch(function () {}); }
        catch (ignore) { /* A late reply never becomes a new request. */ }
      }
    }
    function feedback(txt) {
      status.hidden = !txt; label(status,txt || '');
    }
    function show(image, frame, kind) {
      if (image && overlay.firstChild !== image) {
        overlay.textContent = ''; overlay.appendChild(image);
      } else if (!image) overlay.textContent = '';
      overlay.hidden = !image;
      updateColorNote(api.state());
      pane.classList.toggle('is-overlay', !!image);
      // Do not mutate the reader's #proofNav or #viewPeak. They belong to
      // the stationary AE frame. Hide both while another picture is visible.
      var reviewing = !!image && integral(frame);
      pane.classList.toggle('is-reviewing',reviewing);
      transport.hidden = frameLabel.hidden = !reviewing;
      if (!reviewing) return;
      var s = api.state(), cue = s.bound && s.bound.cue;
      var peak = cue && integral(cue.peak) ? cue.peak : Number(nav.getAttribute('data-peak'));
      var delta = frame - peak, canScrub = loop && loop.playing && !hold;
      frameLabel.dataset.frame = String(frame);
      frameLabel.title = '合成相对第 ' + frame + ' 帧' + (s.origin ? ' · AE 时间线 ' + (s.origin + frame) : '');
      label(frameLabel,kind + ' · ' + frame + ' 帧');
      label(home, !integral(peak) || !delta ? '峰值' : ('峰' + (delta < 0 ? '前 ' : '后 ') + Math.abs(delta) + ' 帧'));
      back.disabled = ahead.disabled = home.disabled = !canScrub;
      if (canScrub) {
        // The cache is a loop. Stepping through either end wraps to its
        // other side; buttons therefore never vanish under keyboard focus.
        home.title = '暂停并回到第 ' + peak + ' 帧';
      }
    }
    function stopAll(message) {
      var hadFocus = transport.contains(doc.activeElement);
      cancel(hold); cancel(loop);
      hold = loop = null;
      show(null);
      before.setAttribute('aria-pressed','false'); play.setAttribute('aria-pressed','false');
      label(before,'按住看原片'); label(play,'短循环');
      play.title = '按合成帧率循环最近一小段实帧';
      play.setAttribute('aria-label',play.title);
      before.disabled = play.disabled = false;
      feedback(message);
      if (hadFocus && !proof.hidden && !doc.hidden) play.focus({preventScroll:true});
    }
    function decode(src,display) {
      return new Promise(function (resolve, reject) {
        var picture = new Image();
        picture.doveDisplay=display || null;
        picture.alt = ''; picture.draggable = false;
        picture.onload = function () { picture.onload = picture.onerror = null; resolve(picture); };
        picture.onerror = function () { picture.onload = picture.onerror = null; reject(Error('实帧无法解码')); };
        picture.src = src;
      });
    }
    function fetchFrame(j, frame, original) {
      var s = api.state(), b = s.bound;
      if (!valid(j)) return Promise.reject(Error('当前镜头已变化'));
      var hit = !original && reusable(j,frame,s);
      if (hit) {
        // Use a separate decoded element. The original must remain in its
        // slot so Escape can restore it without waiting for a host read.
        return decode(hit.src,hit.display).then(function (picture) {
          if (!valid(j) || reusable(j,frame,api.state()) !== hit) throw Error('当前镜头已变化');
          return picture;
        });
      }
      var q = {id:'view-' + Date.now().toString(36) + '-' + (++nextId).toString(36),
        session:s.session, projectKey:s.projectKey, compId:b.compId, targetId:b.targetId, uid:b.uid, revision:s.revision,
        frame:frame, original:original};
      j.pending = q.id;
      return Promise.resolve().then(function () {
        if (!valid(j)) throw Error('已停止实帧预览');
        return j.source.read(q);
      }).then(function (r) {
        j.pending = null;
        if (!valid(j)) throw Error('当前镜头已变化');
        if (!r || r.frame !== q.frame || r.uid !== q.uid || r.revision !== q.revision || r.original !== q.original ||
            ['id','session','projectKey','compId','targetId'].some(function (key) {
              return !Object.prototype.hasOwnProperty.call(r,key) || r[key] !== q[key];
            }) ||
            typeof r.src !== 'string' || !/^data:image\/(?:png|jpeg|webp);base64,/.test(r.src))
          throw Error('实帧与当前请求不一致');
        return decode(r.src,r.display);
      }).then(function (picture) {
        if (!valid(j)) throw Error('当前镜头已变化');
        return picture;
      });
    }
    function failure(j, err) {
      if (!j.stopped) {
        var msg = err && err.message || '未能取得实帧';
        // A before frame may be unavailable outside the captured range.
        // Keep the user's exact position in the already validated loop.
        if (j === hold && loop && loop.playing && valid(loop)) {
          loop.paused = true;
          endHold();
          pauseLabel();
          api.note(msg + '，已保留当前效果帧。');
          return;
        }
        stopAll();
        api.note(msg + '，保留上一次确认的画面。');
      }
    }
    function playFrames(j) {
      var start = 0, startIx = j.index;
      j.paused = false;
      label(play,'停止循环');
      play.title = '循环 ' + j.first + '–' + (j.first + j.frames.length - 1) + ' 帧，左右键暂停逐帧，Esc 返回';
      play.setAttribute('aria-label','停止循环，回到开始时的画面');
      function tick(t) {
        if (j !== loop || j.stopped || j.paused || hold) return;
        if (!valid(j)) { stopAll(); return; }
        if (!start) start = t;
        var ix = (startIx + Math.floor((t - start) * j.fps / 1000)) % j.frames.length;
        if (ix !== j.index || overlay.firstChild !== j.frames[ix] || frameLabel.textContent.indexOf('循环') !== 0) {
          j.index = ix;
          show(j.frames[ix],j.first+ix,'循环');
        }
        j.raf = w.requestAnimationFrame(tick);
      }
      j.raf = w.requestAnimationFrame(tick);
    }
    function scrub(delta) {
      var j = loop;
      if (!j || !j.playing || hold) return;
      if (!valid(j)) { stopAll(); return; }
      if (j.raf) w.cancelAnimationFrame(j.raf);
      j.paused = true;
      var cue = api.state().bound.cue;
      var peak = cue && integral(cue.peak) ? cue.peak : Number(nav.getAttribute('data-peak'));
      if (!delta && (!integral(peak) || peak < j.first || peak >= j.first + j.frames.length)) {
        stopAll(); if (!$('proofHome').disabled) $('proofHome').click(); return;
      }
      j.index = delta ? (j.index + delta + j.frames.length) % j.frames.length : peak - j.first;
      show(j.frames[j.index],j.first + j.index,'逐帧');
      pauseLabel();
    }
    function pauseLabel() {
      label(play,'继续循环');
      play.title = '从当前实帧继续循环，Esc 返回';
      play.setAttribute('aria-label',play.title);
    }
    function startLoop() {
      if (loop && loop.paused && !hold && valid(loop)) { playFrames(loop); return; }
      if (loop) { stopAll(); return; }
      var s = api.state(), span = relativeWindow(s.bound);
      if (!ready(s) || hold || !span) return;
      var j = loop = task(s);
      j.frames = []; j.index = 0; j.fps = s.bound.fps; j.bytes = 0;
      // Keep very long edits interactive. The cap is displayed, never used
      // for changing the effect's authored length or sampling cadence.
      var count = Math.min(48, span[1] - span[0] + 1);
      if (count < 2) { stopAll(); api.note('此窗口只有一帧。'); return; }
      j.first = Math.max(span[0], Math.min(span[1] - count + 1, j.frame - Math.floor(count / 2)));
      play.setAttribute('aria-pressed','true');
      before.disabled = true;
      label(play,'取消');
      play.setAttribute('aria-label','取消读取循环预览');
      function next() {
        if (j !== loop || j.stopped) return;
        if (!valid(j)) { stopAll(); return; }
        if (j.frames.length === count) {
          j.playing = true;
          before.disabled = false;
          feedback('');
          playFrames(j);
          return;
        }
        feedback('读取实帧 ' + (j.frames.length+1) + ' / ' + count);
        fetchFrame(j,j.first + j.frames.length,false).then(function (picture) {
          j.bytes += picture.naturalWidth * picture.naturalHeight * 4 + picture.src.length * 2;
          if (j.bytes > memoryLimit) throw Error('循环预览占用超过 128 MB，请缩短窗口或降低预览分辨率');
          j.frames.push(picture);
          next();
        }).catch(function (err) { failure(j,err); });
      }
      next();
    }
    function beginHold() {
      var s = api.state();
      if (hold || !ready(s) || (loop && !loop.playing)) return;
      var j = hold = task(s);
      if (loop && loop.raf) w.cancelAnimationFrame(loop.raf);
      var frame = loop ? loop.first + loop.index : j.frame;
      before.setAttribute('aria-pressed','true');
      play.disabled = true;
      label(before,'读取原片…');
      fetchFrame(j,frame,true).then(function (picture) {
        if (hold !== j || !valid(j)) return;
        show(picture,frame,'原片');
        label(before,'松开返回');
      }).catch(function (err) { failure(j,err); });
    }
    function endHold() {
      if (!hold) return;
      cancel(hold); hold = null;
      before.setAttribute('aria-pressed','false'); play.disabled = false;
      label(before,'按住看原片');
      if (loop && valid(loop)) {
        show(loop.frames[loop.index],loop.first + loop.index,loop.paused ? '逐帧' : '循环');
        if (!loop.paused) playFrames(loop);
      } else stopAll();
    }
    function updateRulers(s) {
      var b = s.bound, cue = b && b.cue, wave = null;
      // Preserve every non-redundant host warning. The frame legend already
      // identifies the cut, beat, peak and mode for a plain, ready transition.
      var raw = $('cutCue');
      var parts = raw.textContent.split(/\s*·\s*/);
      var keep = !b || !cue ? parts : parts.filter(function (part) {
          return !((integral(cue.cut) && part === '切口 ' + cue.cut) ||
            (integral(cue.peak) && part === '峰 ' + cue.peak) ||
            (integral(cue.beat) && part === '拍 ' + cue.beat) ||
            (part === '普通' && b.picture !== 'sequence') ||
            (part === '丝滑' && b.picture === 'sequence' && b.dataState === 'ready'));
        });
      raw.classList.toggle('ruler-repeats',keep.length < parts.length);
      detail.hidden = raw.hidden || !keep.length || keep.length === parts.length;
      detail.setAttribute('aria-hidden','true');
      if (!detail.hidden) { label(detail,keep.join(' · ')); detail.title = raw.title; }
      if (w.DoveAudioUI && typeof w.DoveAudioUI.cue === 'function') wave = w.DoveAudioUI.cue(s);
      var lock = $('audioLock'), validBeat = !!(s.beat && wave && integral(wave.candidate));
      if (lock && lock.parentElement && !beatFold.isConnected) {
        lock.parentElement.insertBefore(brief,lock.parentElement.firstChild);
        lock.parentElement.appendChild(beatFold);
      }
      if (!validBeat) compact = false;
      beatFold.hidden = !validBeat;
      brief.hidden = !compact;
      $('beatBox').classList.toggle('is-audio-condensed',compact);
      if (validBeat) {
        var summary = (integral(wave.locked) ? '锁拍 ' + wave.locked : '候选拍 ' + wave.candidate) +
          (integral(wave.target) ? ' · 目标峰 ' + wave.target : ' · 待锁拍');
        label(brief,summary);
        label(beatFold,compact ? '展开' : '收起');
        beatFold.setAttribute('aria-expanded',String(!compact));
        beatFold.title = (compact ? '展开' : '收起') + '音频分析和试听控件，保留拍点和偏移';
        beatFold.setAttribute('aria-label',beatFold.title);
      }
      cuts.draw(!b ? [] : [
        ['head','指针',s.frame],['cut','剪口',cue && cue.cut],
        ['beat','候选拍',cue && (integral(cue.candidate) ? cue.candidate : cue.beat)],
        ['locked','锁拍',cue && cue.lockedBeat],['goal','目标峰',cue && cue.peak],
        ['actual','实测峰',cue && cue.measured]
      ],relativeWindow(b));
      beats.draw(!wave || !s.beat ? [] : [
        ['head','指针',s.frame],['cut','剪口',s.cut],['beat','候选拍',wave.candidate],
        ['locked','锁拍',wave.locked],['goal','目标峰',wave.target]
      ],wave && integral(wave.windowStart) && integral(wave.windowEnd) ? [wave.windowStart,wave.windowEnd] : null,
      wave && wave.candidates);
    }
    function refresh() {
      var s = api.state(), key = keyOf(s), frame = currentFrame();
      if (visible && (visible.stamp !== stamp(s) || frame !== visible.frame || visible.source !== w.DoveProofSource ||
          img.hidden || pane.classList.contains('is-waiting'))) forgetVisible();
      updateRulers(s);
      if (key !== observed) { stopAll(); cached = null; lastFrame = null; observed = key; }
      if ((loop && !valid(loop)) || (hold && !valid(hold))) stopAll();
      var pending = key && pane.classList.contains('is-proof') && pane.classList.contains('is-waiting');
      var has = !img.hidden && frame !== null && img.src && key;
      var retained = !!(pending && !img.hidden && img.getAttribute('src'));
      pane.classList.toggle('is-retained',retained);
      var supported = w.DoveProofSource && typeof w.DoveProofSource.read === 'function';
      proof.hidden = !(supported && (has || pending));
      if (!hold && !loop) {
        play.disabled = !ready(s) || !relativeWindow(s.bound);
        before.disabled = !ready(s);
        if (pending && !retained && cached) {
          // Older hosts clear the element while waiting. The current reader
          // leaves it in place, so only decode a fallback when it is gone.
          if (!cached.image) { cached.image = new Image(); cached.image.src = cached.src; }
          show(cached.image);
          feedback('上次实帧 ' + lastFrame + ' · 正在更新');
        } else {
          show(null);
          feedback('');
          if (has && !pending) {
            if (!cached || cached.src !== img.src) cached = {src:img.src};
            lastFrame = frame;
          }
          if (!has && !pending) cached = null;
        }
      }
      pane.classList.toggle('with-proof-actions', !proof.hidden);
      updateColorNote(s);
    }
    before.addEventListener('mousedown', function (e) {
      if (e.button === 0) { e.preventDefault(); before.focus({preventScroll:true}); beginHold(); }
    });
    before.addEventListener('keydown', function (e) {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) beginHold(); }
    });
    before.addEventListener('blur',endHold);
    w.addEventListener('keyup',function (e) { if (e.key === ' ' || e.key === 'Enter') endHold(); },true);
    w.addEventListener('mouseup',function (e) { if (e.button === 0) endHold(); },true);
    w.addEventListener('pointercancel',endHold,true);
    w.addEventListener('blur',function () { if (hold || loop) stopAll(); });
    doc.addEventListener('visibilitychange',function () { if (doc.hidden) stopAll(); });
    doc.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || e.keyCode === 229 ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (e.key === 'Escape' && (hold || loop)) { e.preventDefault(); stopAll(); return; }
      if (loop && loop.playing && !hold && pane.contains(e.target) && /^(ArrowLeft|ArrowRight|Home)$/.test(e.key)) {
        e.preventDefault(); scrub(e.key === 'Home' ? 0 : (e.key === 'ArrowLeft' ? -1 : 1)); return;
      }
      if (e.target === img || img.hidden || !pane.contains(e.target) || hold || loop || nav.hidden) return;
      var id = {ArrowLeft:'proofPrev', ArrowRight:'proofNext', Home:'proofHome'}[e.key];
      if (id && !$(id).disabled) { e.preventDefault(); $(id).click(); }
    });
    play.addEventListener('click',startLoop);
    w.addEventListener('dove-audio-cue',refresh);
    w.addEventListener('beforeunload',function () { stopAll(); cached = null; });
    var observer = new MutationObserver(refresh);
    observer.observe(img,{attributes:true,attributeFilter:['src','hidden','class']});
    observer.observe(nav,{attributes:true,attributeFilter:['data-frame','hidden']});
    observer.observe($('cutCue'),{childList:true});
    observer.observe(pane,{attributes:true,attributeFilter:['class']});
    // A narrow picture gets a second transport row. At ≥230 CSS pixels
    // keep the track in view even in a short, horizontal 620×414 dock.
    if (w.ResizeObserver) new ResizeObserver(function (entries) {
      pane.classList.toggle('dock-actions',entries[0].contentRect.width >= 230);
    }).observe(pane);
    w.DoveStudioProof.confirm = confirmVisible;
    w.DoveStudioProof.forget = forgetVisible;
    refresh();
    return {refresh:refresh, stop:stopAll};
  }
  w.DoveStudioProof = {mount:mount};
})(window, document);
