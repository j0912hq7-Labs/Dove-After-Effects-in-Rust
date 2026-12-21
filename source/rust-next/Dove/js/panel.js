/* 德芙 Dove 2.8.2 — panel controller. Edits preview live; AE is written once per gesture (on release).
   Every drag uses mouse events: AE's CEP browser does not deliver pointer events / pointer capture reliably.
   Three kinds of Dove layer: the transition (one per cut), Roto transitions (built around the subjects where two
   shots overlap; one click renders, finds and builds) and 叠加层 (adjustment layers stacked on top, any number).
   AE tells the panel which one is selected; the panel never guesses from layer names.
   2.8.2: a transition card renders the frames of its window to PNG first (画面范围: 全画面, or 仅 B 及下方 with what lies
   above B left out) and is built on them: js/generate.js waits for AE's files and plans 丝滑卡点. One card at a time;
   every step is in the progress box (with 取消), every failure stays in the error bar until it is closed.
   3.3 (deep): the live engine anchored at the time indicator (two stills, or 丝滑模式's whole window analysed into the data
   pictures), the 主强度 envelope (M on Dove Control) and the ordinary unknown-receipt confirmation; the 3.x structure route
   (native cards, subject tasks, resource contracts) is gone (S6). */
(function () {
  'use strict';
  var PREVIEW = /[?&]preview=1(?:&|$)/.test(location.search);
  var P = window.DovePresets, V = window.DovePreview, K = window.DoveKernel;
  var $ = function (id) { return document.getElementById(id); };
  var UNITS = {intensity50:'%', blur50:'%', durationFrames:'帧', inLight:'%', outLight:'%', mapSimilar:'%', mapLuma:'%', mapColor:'%', colorRange:'%', mapEdges:'%', mapDepth:'%', mapSubject:'%', organic:'%', softness:'%', smooth:'%',
    mapSlices:'%', sliceCount:'条', silhouette:'%', winSize:'%', winHold:'%', winZoom:'%', edgeGlow:'%', edgeWidth:'%', flash:'%', leak:'%',
    sliceShift:'%', lensCA:'%', bloom:'%', match:'%', matchScale:'%',
    flow:'%', flowSize:'%', wriggle:'%', rgb:'%', blur:'%', glow:'%',
    amount:'%', sustain:'%', veil:'%', sharp:'%', size:'%', threshold:'%', radius:'%', count:'条', shift:'%',
    hold:'%', feather:'%', turbulence:'%', defocus:'%', glowWidth:'%', momentum:'%',
    shakeAmp:'%', shakeX:'%', shakeY:'%', shakeZ:'%', shakeRx:'°', shakeRy:'°', shakeRz:'°', shakeFreq:'Hz'};
  var TEMPO = {relaxed:1.3, standard:1, crisp:0.75};
  var PAGES = {library:'转场', adjust:'调节', curves:'速度曲线', settings:'设置'};
  var DIRS = [[0, '→'], [45, '↘'], [90, '↓'], [135, '↙'], [180, '←'], [-135, '↖'], [-90, '↑'], [-45, '↗']];
  var SWATCHES = ['#fff4e6', '#f6e0bd', '#e2b27b', '#9a5d37', '#4a2614', '#d4222e', '#ff8fb1', '#3f8f3a', '#2f7f9a', '#5b6cff', '#ffd23f', '#ffffff', '#000000', '#7a3cff', '#00c2a8', '#ff6b35'];
  var MAX_POINTS = window.DoveCurve.MAX_POINTS;

  var schema = null, defs = {}, fxDefs = {}, adapterDefs = {}, rotoDefs = {}, timers = {}, keysClaimed = PREVIEW;
  var state = {page:'library', cat:'all', bound:null, params:null, revision:0, compId:null, cut:null, head:null, connected:false,
    locked:false, uncertain:false, inflight:false, pendingCommit:false, applying:null, hover:null, attention:true, point:-1, statusPending:null};
  var settings = loadSettings();
  var pendingMutationUnknown = false;
  var recoveryCandidates = [], recoveryAllEligible = false, recoveryConfirmPending = false;

  // ---------- helpers ----------
  // 2.8.5 (macOS review): the keys the hints name, as a Mac calls them
  var MAC = /Mac/i.test(navigator.platform);
  function keys(text) { return MAC ? String(text).replace(/Alt\+/g, 'Option+').replace(/右键/g, '右键（或 Control+点按）') : text; }
  // 2.8.5 (macOS review): the Mac helper's depth model needs macOS 14 (Darwin 23); older Macs say so instead of trying
  function depthUnsupported() { try { var n = window.cep_node, os = n && n.require('os'); return !!os && os.platform() === 'darwin' && parseInt(os.release(), 10) < 23; } catch (e) { return false; } }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function svg(paths) { var t = el('span'); t.innerHTML = '<svg viewBox="0 0 24 24">' + paths + '</svg>'; return t.firstChild; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function round(v, d) { var s = Math.pow(10, d || 0); return Math.round(v * s) / s; }
  function hexOf(c) { return '#' + c.slice(0, 3).map(function (v) { var h = Math.round(clamp(v, 0, 1) * 255).toString(16); return h.length < 2 ? '0' + h : h; }).join('').toUpperCase(); }
  function colorOf(hex) { return [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255, 1]; }
  function timecode(t, fps) { fps = fps || 30; var nominal = Math.round(fps), f = Math.round(t * fps), s = Math.floor(f / nominal), fr = f - s * nominal; return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2) + ':' + ('0' + fr).slice(-2); }
  function loadSettings() {
    // Keep a clean starting point. Users explicitly opt into shake and signed beat offsets.
    var base = {tempo:'standard', motion:true, curves:[], frames:20, framesAuto:true, compat:false, shake:false, stack:true, stillMs:null, scope:'full', enhanced:false, beat:false, beatOffset:null, audioSource:'mix', autoPurge:true, classicExtras:false};
    base.tipDismissed = false;
    base.classicExtras = true;
    try { var s = JSON.parse(localStorage.getItem('dove.settings.next') || '{}'); for (var k in s) if (k in base) base[k] = s[k]; } catch (ignore) {}
    if (!Array.isArray(base.curves)) base.curves = [];
    base.scope = base.scope === 'layer' ? 'layer' : 'full'; base.beat = base.beat === true;
    base.enhanced = base.enhanced === true;
    base.beatOffset = typeof base.beatOffset === 'number' && isFinite(base.beatOffset) ? clamp(Math.round(base.beatOffset), -10, 10) : null;
    base.frames = clamp(Math.round(Number(base.frames) || 20), 4, 120); base.framesAuto = base.framesAuto !== false;
    // a 2.7.2 user who had set a count of their own keeps it; only the old default of 20 becomes automatic
    if (typeof s === 'object' && s && !('framesAuto' in s) && typeof s.frames === 'number' && s.frames !== 20) base.framesAuto = false;
    base.curves = base.curves.filter(function (c) { return c && typeof c.name === 'string' && Array.isArray(c.pts) && c.pts.length >= 2; });
    return base;
  }
  function saveSettings() { try { localStorage.setItem('dove.settings.next', JSON.stringify(settings)); } catch (ignore) {} }
  function toast(text, tone, ms) {
    // a long one wraps (one line cut it off: the 检查全部 summary, 清理's confirmation)
    var t = $('toast'); t.textContent = text; t.title = ''; t.className = 'toast is-on is-' + (tone || 'ok') + (String(text).length > 30 ? ' is-long' : '');
    clearTimeout(timers.toast); timers.toast = setTimeout(function () { t.className = 'toast'; }, ms || (tone === 'err' ? 4200 : 2400));
  }
  // Footer status is a dot only; the wording lives in the tooltip.
  function setConn(kind, text) { $('conn').className = 'conn is-' + kind; $('conn').title = text; if (window.DoveShell) window.DoveShell.rootStatus(kind, text); }
  function request(action, payload, wait) {
    if (PREVIEW) return window.DoveDemoHost.request(action, payload || {});
    var pending=window.DoveTransport.request(action, payload, wait);
    if(action!=='read')return pending;
    var late=false,waited=pending.catch(function(error){
      if(!error||error.code!=='TIMEOUT'||!error.readPending||!error.completion)throw error;
      var notice={},message='AE 读取超过 20 秒，仍在等待原回执；不会重复发送。';
      late=true;state.readNotice=notice;showError(message,'TIMEOUT');
      function clearNotice(){if(state.readNotice===notice){state.readNotice=null;if($('errorCode').textContent==='TIMEOUT'&&$('errorText').textContent===message)clearError();}}
      return error.completion.then(function(value){clearNotice();return value;},function(failure){clearNotice();throw failure;});
    });
    waited.readLate=function(){return late;};return waited;
  }
  function observationBusy() { return !!state.instanceRead || !!(window.DoveTransport.observationPending && window.DoveTransport.observationPending()); }
  // (R3, 07 §7.4 / R2b review ②) a card waits for every observation in flight (the bound layer's read, the 1.5 s selected poll, a
  // status), not only the read: refreshStatus asks nothing while one is under way, and the old time would go out as TARGET_MOVED.
  // 取消 ends the wait (review r1 F6); an observation AE holds past the read deadline (20 s) is not waited for any longer
  function observationsSettled(op) {
    var until = Date.now() + 20000;
        if (op) op.waitingForSelection = true;
    return new Promise(function (resolve, reject) { (function wait() { if (op && op.stop) { op.waitingForSelection = false; reject(cancelled()); return; }
            if (observationBusy() && Date.now() < until) { setTimeout(wait, 30); return; }
            if (op) op.waitingForSelection = false;
            resolve(); })(); });
  }
  // (review r2 F2) a wait on a reply that 取消 can end: the card's own status read, once asked, is AE's to answer, but the user's click is
  // not kept waiting for it (the late reply then starts nothing: the operation is over)
  function untilStopped(op, promise) {
    if (!promise) return Promise.resolve();
    return new Promise(function (resolve, reject) { var done = false; promise.then(function (v) { if (!done) { done = true; resolve(v); } }, function (e) { if (!done) { done = true; reject(e); } }); (function wait() { if (done) return; if (op && op.stop) { done = true; reject(cancelled()); return; } setTimeout(wait, 30); })(); });
  }
  // Mouse drag: move/up are followed on the document so a drag may leave the element. A move with no button
  // held means the release happened outside the panel, so it ends the drag too.
  function drag(target, onDown, onMove, onUp) {
    target.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || onDown(e) === false) return;
      e.preventDefault();
      var ended = false;
      function move(ev) { if (ev.buttons === 0) { up(ev); return; } onMove(ev); }
      function up(ev) {
        if (ended) return; ended = true;
        document.removeEventListener('mousemove', move, true); document.removeEventListener('mouseup', up, true);
        if (onUp) onUp(ev);
      }
      document.addEventListener('mousemove', move, true); document.addEventListener('mouseup', up, true);
    });
  }

  // ---------- veil / lock ----------
  function veil(title, text, button) { $('veilTitle').textContent = title; $('veilText').textContent = text; $('veilBtn').hidden = !button; $('veilBtn').textContent = state.uncertain ? '查询原操作 / 重新连接' : '重新连接'; $('veil').hidden = false; renderRecoveryConfirm(); }
  function unknownVeil(message) { veil('结果未知', (message ? message + ' ' : '') + '已保留原任务，暂不能重复生成。点击下方按钮查询原操作；确认结束后才会恢复操作。', true); }
  // 3.3: the ordinary unknown-receipt confirmation (js/bridge.js acknowledgeStoredUnknown): offered only when every unsettled
  // change of the old session was nominated by the transport; the 运镜 module keeps its own recovery (js/camera-panel.js recoverOwn)
  function recoveryConfirmAllowed() { return !PREVIEW && state.connected && !state.locked && state.uncertain && recoveryAllEligible && recoveryCandidates.length > 0 && !op && !state.applying && !state.inflight && !state.pendingCommit && !state.envelopeBusy && !timers.armed && window.DoveTransport.acknowledgeUnknown; }
  function renderRecoveryConfirm() { var b=$('veilConfirm');if(!b)return;var allowed=!!recoveryConfirmAllowed();b.hidden=!allowed;b.disabled=!!connectionPending||recoveryConfirmPending;b.textContent='已检查工程，继续使用';$('veilConfirmHint').hidden=!allowed;$('veilConfirmHint').textContent='旧会话的回执已丢失。请先检查 AE 合成；点击后会再次核验任务状态，仅确认可安全继续时清除旧记录，不重做旧操作。'; }
  function acknowledgeRecovery() {
    if(!recoveryConfirmAllowed()||connectionPending||recoveryConfirmPending)return;
    var candidates=recoveryCandidates.slice(),chain=Promise.resolve();recoveryConfirmPending=true;connectionButtonsBusy(true);renderRecoveryConfirm();
    candidates.forEach(function(candidate){chain=chain.then(function(){if(!recoveryConfirmAllowed())throw Object.assign(new Error('当前仍有任务，保留原操作记录。'),{unknownOutcome:true});return window.DoveTransport.acknowledgeUnknown(candidate.requestId,candidate.expectedSession);});});
    chain.then(function(){recoveryCandidates=[];recoveryAllEligible=false;return recoverPending();}).then(function(){if(!state.uncertain){$('veil').hidden=true;refreshStatus();toast('已确认旧操作记录，请按当前工程状态继续。','ok',3200);}}).catch(function(err){recoveryCandidates=[];recoveryAllEligible=false;state.uncertain=true;unknownVeil(err.message||'尚未确认可以安全继续。');}).then(function(){recoveryConfirmPending=false;connectionButtonsBusy(!!connectionPending);renderRecoveryConfirm();});
  }
  // 2.8.2 (Codex review C-07): a refusal that only flashed by read as "nothing happened". A failure stays in the error bar,
  // with its code, until it is closed or the next card starts; it can be copied, and some offer the way out (刷新).
  function showError(message, code, action) {
    var bar = $('errorBar');
    if (!bar) { toast(message, 'err'); return; }
    $('errorText').textContent = message; $('errorCode').textContent = code ? code : ''; bar.hidden = false; placeError();
    var b = $('errorAction'); b.hidden = !action;
    if (action) { b.textContent = action.label; b.onclick = function () { clearError(); action.run(); }; }
  }
  function clearError() { var bar = $('errorBar'); if (bar) bar.hidden = true; }
  function failed(err) {
    if (err && err.unknownOutcome) { state.uncertain = true; unknownVeil(err.message || ''); return; }
    if (err && err.code === 'SEALED') { state.locked = true; veil('署名校验失败', '德芙文件或署名被修改，已停止工作。请重新安装德芙。', false); return; }
    if (err && !err.partialMutation && /Pref_SCRIPTING_FILE_NETWORK_SECURITY|允许脚本写入文件|Allow Scripts to Write Files/i.test(err.message || '')) {
      showError('AE 拒绝了本次脚本访问。请检查「首选项 › 脚本和表达式」里的写入和网络权限，并确认工程状态后重新连接。', 'SCRIPT_ACCESS'); return;
    }
    if (err && err.code === 'CANCELLED') { toast(err.message, 'ok', 2600); return; }
    // 2.8.5 (F07): AE still writes frames it was asked for (a cancelled card's): no new capture until they are there
    if (err && err.code === 'CAPTURE_DRAINING') { toast(err.message + ' 可以先调参数或点叠加层卡片。', 'warn', 5200); owing({frames:1}, true); return; }
    // 2.8.5 (F03): the layer changed in AE since the panel read it (an undo, a reopened project, a paste): read it again
    if (err && (err.code === 'TARGET_CHANGED' || err.code === 'STALE' || err.code === 'CUSTOM_CURVE')) { toast(err.message, 'warn', 4200); if (state.bound) read(state.bound.targetId, state.bound.compId); return; }
    // 2.8.5 (F04): a change that failed and was put back left the project as it was: say so
    if (err && err.rolledBack && !err.unknownOutcome) { showError((err.message || String(err)) + '（已恢复原样，工程没有改动）', err.code); return; }
    // TARGET_GONE names what is gone (the bound layer, or a shot or the transition a build was for): the host says which,
    // and the status that follows unbinds the panel when it is the bound layer
    if (err && (err.code === 'TARGET_GONE' || err.code === 'TARGET_MOVED')) { showError(err.message, err.code); refreshStatus(); return; }
    // a read AE did not answer in time: it is still busy with something (a render, a long change), not offline
    if (err && (err.code === 'BUSY' || err.code === 'TIMEOUT')) { showError('AE 正忙（还在渲染或计算上一件事），稍后再点一次。', err.code); return; }
    // 刷新 is offered for the transition that asked for it, not for whatever is bound when the button is clicked
    if (err && err.code === 'NEEDS_REFRESH' && state.bound && state.bound.mode === 'bridge') { showError(err.message, err.code, {label:'刷新', run:refreshFor(state.bound.targetId)}); return; }
    showError(err && err.message ? err.message : String(err), err && err.code);
  }

  // ---------- connection ----------
  var connectionPending = null;
  function connectionButtonsBusy(busy) { $('veilBtn').disabled=busy;if($('reconnectBtn'))$('reconnectBtn').disabled=busy; }
  function checkConnection() {
    if(state.locked){blocked();return;}
    if(!state.uncertain&&(op||state.applying||state.inflight||state.pendingCommit||state.envelopeBusy||timers.armed)){toast('当前任务仍在执行，请等待完成或安全取消后再检查连接。','warn',3600);return;}
    return connect(false).then(function(){if(state.connected&&!state.uncertain)toast('AE 连接正常。','ok',2200);});
  }
  // (3.3 S6, Q5; review r1) hello.orphans counts, with the pre-comps nothing uses, what the 3.x structure route left: its transition
  // layers still sit on the timeline and render (hello.residue.layers), so they are said apart from the pre-comps 清理 also takes
  function orphansNotice(hello) {
    var layers = hello.residue && hello.residue.layers > 0 ? hello.residue.layers : 0, items = hello.orphans - layers, parts = [];
    if (items > 0) parts.push(items + ' 个德芙残留的预合成或素材（没有图层在用，常见于在 AE 里直接删掉的转场）');
    if (layers > 0) parts.push(layers + ' 个旧版 3.x「原生参数」转场的图层（还在时间线上渲染）');
    // (review r2) this notice comes 1.2 s after connecting and replaces the toast about an older build's dropped records: it repeats it
    return (state.staleCleared ? staleNotice(state.staleCleared) + '。' : '') + '工程里有 ' + parts.join('，还有 ') + '。「清理」可核对可移除的素材，时间线图层保留。';
  }
  function connect(manual) {
    if (recoveryConfirmPending) return Promise.resolve();
    if (connectionPending) return connectionPending;
    connectionButtonsBusy(true);
    if (state.uncertain) unknownVeil('正在查询原操作，请等待 AE 回执。'); else $('veil').hidden = true;
    // 2.8.3: 重新连接 starts this build's engine afresh; an automatic retry keeps a start that finished after the wait
    if (manual === true && !state.uncertain && !PREVIEW && window.DoveTransport.reset) window.DoveTransport.reset();
    setConn('busy', '连接中');
    var start = PREVIEW ? Promise.resolve() : window.DoveTransport.connect();
    connectionPending = start.then(function () { return request('hello', {compat:!!settings.compat}); }).then(function (hello) {
      schema = hello; defs = {}; state.busyTries = 0;
      if (window.DoveRust && (!hello || hello.rustAbi!==10001 || !hello.commands || hello.commands.mutations.indexOf('prepare')<0 || hello.commands.mutations.indexOf('build')<0 || hello.commands.mutations.indexOf('update')<0)) throw Error('宿主没有注册完整的剪辑入口。');
      var pref = $('scriptSetting');
      if (pref) {
        pref.hidden = PREVIEW || typeof hello.scriptAccess !== 'boolean';
        pref.textContent = pref.hidden ? '' : (hello.scriptAccess ? 'AE 允许脚本写入文件和访问网络。' :
          'AE 的脚本写入和网络访问已关闭。遇到权限报错，可在首选项 › 脚本和表达式中检查，再重新连接。该设置影响所有脚本。');
      }
      if (!PREVIEW && hello.build && window.DoveTransport.build && hello.build !== window.DoveTransport.build) throw Object.assign(new Error('连到的是另一个版本的德芙引擎（' + hello.build + '），请重新连接。'), {code:'FOREIGN_ENGINE'});
      if (!PREVIEW && hello.orphans > 0 && !state.orphansNoted) { state.orphansNoted = true; setTimeout(function () { toast(orphansNotice(hello), 'warn', 8000); }, 1200); }
      if (!PREVIEW && !window.DoveRust && hello.others && hello.others.length && !state.othersNoted) { state.othersNoted = true; toast('这台 AE 里还装着别的德芙版本，两者互不干扰；建议只保留一个。', 'warn', 5200); }
      // the one table of what changes the project (Codex review C-01): the transport keeps its replies, a read never
      if (hello.commands && !PREVIEW && window.DoveTransport.commands) window.DoveTransport.commands(hello.commands);
      // an engine the transport restarted on its own gets the session's settings again before the change is resent
      if (!PREVIEW && window.DoveTransport.onStart) window.DoveTransport.onStart(function () { return request('hello', {compat:!!settings.compat}); });
      hello.definitions.forEach(function (d) { defs[d[0]] = {key:d[0], label:d[1], min:d[2], max:d[3], def:d[4], digits:d[5], group:d[6], kind:d[7]}; });
      if (window.DoveFinish51) window.DoveFinish51.register(defs);
      rotoDefs = {}; ((hello.roto && hello.roto.definitions) || []).forEach(function (d) { rotoDefs[d[0]] = {key:d[0], label:d[1], min:d[2], max:d[3], def:d[4], digits:d[5], kind:d[6]}; });
      state.connected = true;
      setConn('ok', 'After Effects ' + String(hello.hostVersion).split('x')[0]);
      renderLibrary(); renderSettings();
      return recoverPending().then(function(){if(!state.uncertain&&!state.locked)$('veil').hidden=true;refreshStatus();memoryWatchStart();});
    }).catch(function (err) {
      state.connected = false;
      // Codex review C-02: AE busy with a long job is not "offline"; the panel says so and tries again by itself (the
      // transport asks AE to start Dove only once however often this retries: js/bridge.js)
      var busy = err && (err.code === 'TIMEOUT' || err.code === 'BUSY');
      if (busy && (state.busyTries = (state.busyTries || 0) + 1) <= 20) {
        setConn('busy', 'AE 正忙，稍后自动重新连接');
        if (state.uncertain) unknownVeil('AE 正忙，尚未确认原操作结果。');
        setTimeout(connect, 3000);
        return;
      }
      setConn('err', '未连接');
      if (busy) veil('AE 一直在忙', 'AE 还在渲染或计算，德芙连不上它。等 AE 空下来后点「重新连接」。', true);
      else veil('没有连接到 AE', err.message || String(err), true);
    }).then(function () { connectionPending = null; connectionButtonsBusy(false); renderRecoveryConfirm(); });
    return connectionPending;
  }
  // A reconnected page does not know whether a previous job is still running. Recovery reads the journal above.
  // Why a click does nothing right now, said (2.8.2: a card that silently did nothing read as "没反应")
  function blocked() {
    if (state.locked) { toast('德芙已停止工作（署名校验失败），请重新安装。', 'err'); return true; }
    if (state.uncertain) { unknownVeil('上一次操作的结果尚未确认。'); return true; }
    if (!state.connected) { toast('AE 正忙或还没连上，正在连接…', 'warn', 2400); return true; }
    if (state.applying) { toast(op && op.rendering ? 'AE 正在渲染上一张卡片的' + (op.renderingWhat || '两张定格') + '，好了再点（叠加层卡片现在就能点）' : '德芙正在做上一件事', 'warn', 2200); return true; }
    return false;
  }
  // 2.8.1: changes whose reply never came back (the panel was reloaded meanwhile, AE did not answer) are looked up once
  // connected. A finished card is bound and shown as done, one AE never ran is said to be not run; the other modules'
  // changes and the reads that count as changes (取画面, 取色) settle quietly.
  var OWN = {build:true, prepare:true, restyle:true, stack:true, adapt:true, update:true, rotoBuild:true, syncEnvelope:true, customEnvelope:true, restoreEnvelope:true};
  // 3.3 S6 (review r2): a record an older build left of a change this build does not have (修复2's nativeSubject*) can never settle
  // through recover(): the host answers sessionChanged for the old session and no ordinary candidate exists, so the veil would stay
  // for good, every card blocked and 重新连接 repeating it. connect() applied hello.commands before this, so isChange() is the host's
  // own table: such records are dropped from the storage and said once; what they may have left in the project is 清理's (Q5).
  function dropForeign(entries) {
    var t = window.DoveTransport, kept = [], stale = 0;
    if (typeof t.isChange !== 'function' || typeof t.settle !== 'function') return entries;
    entries.forEach(function (p) { if (t.isChange(p.action)) kept.push(p); else { stale++; t.settle(p.id); } });
    if (stale) { state.staleCleared = (state.staleCleared || 0) + stale; toast(staleNotice(stale), 'warn', 8000); }
    return kept;
  }
  function staleNotice(n) { return '旧版本（修复2）留下的 ' + n + ' 条操作记录已清除：请检查合成，残留的旧版 3.x 转场可用「清理」删除'; }
  function recoverPending() {
    if (PREVIEW) return Promise.resolve();
    var entries=dropForeign(window.DoveTransport.unsettled().filter(function(p){return !p.module;})), uncertain=false, unknownCount=0;
    recoveryCandidates=[];recoveryAllEligible=false;renderRecoveryConfirm();
    if(entries.length)state.uncertain=true;
    return Promise.all(entries.map(function (p) {
      // The owning module must consume its own receipt before releasing its task.
      if (p.module) return;
      return window.DoveTransport.recover(p).then(function (data) {
        if (!OWN[p.action]) return;
        if (p.action === 'prepare') { if (!data || !data.done) return; data = data.data; }
        if (data && typeof data.mode === 'string' && data.mode.indexOf('cam-') === 0) return;   // a 运镜 change: the 运镜 module's
        if (data && typeof data.targetId === 'number') bind(data);
        toast('上次的操作已经完成', 'ok', 3000); refreshStatus();
      }).catch(function (err) {
        if (err.unknownOutcome) {uncertain=true;unknownCount++;var candidate=window.DoveTransport.recoveryCandidate&&window.DoveTransport.recoveryCandidate(p);if(candidate)recoveryCandidates.push(candidate);failed(err);return;}
        if (!OWN[p.action]) return;
        if (err.code === 'NOT_RUN') toast('上次的操作没有执行，可以再点一次', 'warn', 4200);
        else failed(err);
      });
    })).then(function(){pendingMutationUnknown=uncertain;state.uncertain=pendingMutationUnknown;recoveryAllEligible=unknownCount>0&&unknownCount===recoveryCandidates.length;renderRecoveryConfirm();});
  }
  // A selected/status deadline never authorizes a write. Open a single
  // read-only barrier. If AE also misses that deadline, only a later
  // independent receipt or the user's return may start another barrier.
  var lostSelection=null, lostMessage='AE 还没确认选层。回到面板时会重新核对。';
  function clearLostPoll(t) {
    if (lostSelection!==t) return;
    lostSelection=null;
    if ($('errorCode').textContent==='TIMEOUT' && $('errorText').textContent===lostMessage) clearError();
  }
  function resumeLostPoll(user) {
    var t=lostSelection, tr=window.DoveTransport;
    if (!t) return;
    if (!tr.timedOutPoll(t.id) || tr.session()!==t.session) {clearLostPoll(t);return;}
    if (!t.ready || t.busy) return;
    if (user) t.returned=true;
    if (!t.returned && t.failedAt===tr.receiptCount()) return;
    if (state.locked||state.uncertain||!state.connected||state.moduleActive===false||
        tr.readPending()||state.inflight||state.pendingCommit||state.envelopeBusy||
        (op&&!op.waitingForSelection)||connectionPending||tr.unsettled().length) return;
    t.busy=true;t.returned=false;
    function missed() {
      if (t!==lostSelection) return;
      t.busy=false;t.failedAt=tr.receiptCount();
      if (tr.timedOutPoll(t.id) && tr.session()===t.session) {
        if ($('errorBar').hidden || $('errorText').textContent===lostMessage)
          showError(lostMessage,'TIMEOUT',{label:'重新连接',run:checkConnection});
      } else clearLostPoll(t);
    }
    tr.request('hello',{},20000,'',true).then(function(h){
      if (tr.session()!==t.session) {clearLostPoll(t);connect(false);return;}
      if (!h || h.session!==t.session || tr.timedOutPoll(t.id)) {missed();return;}
      clearLostPoll(t);
      if (state.editing||timers.armed||state.inflight||op||state.uncertain) return;
      if (state.bound) checkSelected(); else refreshStatus();
    },missed);
  }
  function checkLostPoll(err) {
    if (!err || err.code!=='TIMEOUT' || !err.requestId || !err.readSession) return;
    var tr=window.DoveTransport, id=err.requestId, session=err.readSession;
    if (!tr || !tr.timedOutPoll || !tr.timedOutPoll(id)) return;
    var t=lostSelection={id:id,session:session,ready:false,failedAt:-1};
    function ended(){clearLostPoll(t);}
    if(err.completion)err.completion.then(ended,ended);
    setTimeout(function(){if(t!==lostSelection)return;t.ready=true;resumeLostPoll(false);},360);
  }
    function refreshStatus() {
    if (!state.connected || state.locked || state.uncertain || state.moduleActive === false || observationBusy()) return;
    if (state.statusPending) return state.statusPending;
    var ask = {head:true};
    if(window.DoveRust){ask.anchorPreview=true;ask.scope=settings.scope;ask.frames=frames0();ask.tempo=TEMPO[settings.tempo]||1;}
       // Status is read-only; the shot under the time indicator is named in the chip.
    var observed = state.bound, observedRevision = state.revision;
    var transport = window.DoveTransport, session = transport && transport.session ? transport.session() : '';
    if (observed) { ask.targetId = observed.targetId; ask.boundUid = observed.instanceUid || null; ask.boundComp = observed.compId; }
    var pending = request('status', ask).then(function (st) {
      if (!st || state.statusPending !== pending || state.bound !== observed || state.revision !== observedRevision ||
          (transport && transport.session && transport.session() !== session) || state.locked || state.uncertain) return;
      if(state.projectKey && st.projectKey && state.projectKey!==st.projectKey){ disarmMemory(); if(window.DoveRawView)window.DoveRawView.clear(); clearPeak(); unbind(); state.revision++; state.seenDoveId=null; state.beatResult=null; state.audioComp=null; }
      var profileChanged=state.compId===st.compId&&state.viewport&&
        JSON.stringify(state.viewport.displayProfile||null)!==JSON.stringify(st.displayProfile||null);
      state.viewport=st.compId?{width:st.width,height:st.height,bpc:st.bpc,factor:st.factor,displayProfile:st.displayProfile||null}:null;
      if(profileChanged){
        if(window.DoveRawView)window.DoveRawView.clear();
        var showing=!!followPeak;
        clearPeak(); if(showing)startProof();
      }
      state.projectKey=st.projectKey || ''; state.frameDuration=st.frameDuration || (st.fps?1/st.fps:0);
      state.origin = st.origin || {startFrame:0, drop:false};
      state.compName = st.compName || '';
      state.outside = st.outside === true;
      state.frameCount = st.frameCount || 0;
      state.compId = st.compId; state.selection = st.selection; state.cut = st.cut || null; state.fps = st.fps || 30; state.time = st.time; state.head = st.head || null; renderChip(); renderFrames(); renderBeat(); renderWatch(st.watch || null);
      if (settings.beat && st.compId && state.audioComp !== st.compId) { state.audioComp = st.compId; loadAudioSources(); }   // the tracks of this comp
      // deleted in AE, or another comp. The answer is about the layer it was asked for: one bound since (the transition a
      // card or a refresh just made) is not judged by it
      var vanished = observed && state.bound === observed && observedRevision === state.revision && st.targetAlive === false;
      if (state.bound && (vanished || st.compId !== state.bound.compId)) unbind();
      if (vanished && st.restored && st.restored.uid && observed.compId === st.compId && !st.doveId && !st.selection && !st.legacyId) {
        state.seenDoveId = null;
        readInstance(st.restored.targetId, st.compId, false, st.restored.uid);
        return;
      }
      // the Dove layer selected in AE is bound when nothing is, or when the selection moved to it (2.8.1: Dove no longer
      // selects what a card makes, so an unchanged selection must not take the panel away from the card's new layer)
      // 2.8.3 (B1): the selected layer counts as seen once its read succeeded: a read that timed out (AE busy with a
      // render or a save) is tried again by the next status instead of leaving the previous layer bound
      var moved = st.doveId !== state.seenDoveId;
      if (st.doveId && (!state.bound || (moved && st.doveId !== state.bound.targetId))) readSelected(st.doveId, st.compId);
      else if (st.legacyId && !st.doveId && timers.legacy !== st.legacyId) { state.seenDoveId = st.doveId; timers.legacy = st.legacyId; toast('这是很早版本的德芙转场，删除后重新添加。', 'warn', 3600); }
      else {
        state.seenDoveId = st.doveId;
        // Focus returns after timeline undo. This status was already read for
        // the active comp. Only rebind after the same guarded read + confirmation
        // used by the idle selection poll, and never during a gesture.
        if (observed && state.bound===observed && st.targetSig && observed.sig &&
            observed.sig!==st.targetSig && !vanished && st.targetAlive===true &&
            st.compId===observed.compId && !state.editing && !state.inflight &&
            !state.pendingCommit && !state.envelopeBusy && !timers.armed &&
            !picker && !op && !state.holding && !state.instanceRead && state.moduleActive!==false)
          readInstance(observed.targetId,observed.compId,false);
      }
    }).catch(checkLostPoll);
    state.statusPending = pending;   // one status read at a time
    pending.then(function () { if (state.statusPending === pending) state.statusPending = null; });
  }
  function read(targetId, compId) {
    return readInstance(targetId,compId,false);
  }
  function readSelected(id, compId) {
    return readInstance(id,compId,true);
  }
  function readInstance(id,compId,selected,restoringUid) {
    var active=state.instanceRead;
    if(active)return active.id===id&&active.compId===compId?active.promise:Promise.resolve();
    var transport=window.DoveTransport,bound=state.bound,revision=state.revision,session=transport.session?transport.session():'',expectedSelection=selected?id:state.seenDoveId;
    var ticket={id:id,compId:compId},asked=request('read',{targetId:id,compId:compId});state.instanceRead=ticket;
    function applicable(){return state.instanceRead===ticket&&state.bound===bound&&state.revision===revision&&state.compId===compId&&(!transport.session||transport.session()===session)&&!state.editing&&!state.applying&&!state.inflight&&!state.pendingCommit&&!state.envelopeBusy&&!timers.armed;}
    ticket.promise=asked.then(function(data){
      if(!applicable())return;
      if(!data||data.targetId!==id||data.compId!==compId)throw Object.assign(new Error('AE 读取回执不属于原图层。'),{code:'BAD_REPLY'});
      if(restoringUid&&data.instanceUid!==restoringUid)return;
      // Polling was paused during the physical read. Confirm the current selection
      // and signature even when the receipt arrived before its UI deadline.
      var confirm=request('selected',{targetId:id});
      return confirm.then(function(current){
        if(!applicable())return;
        if(restoringUid&&(!current||current.anySelection!==false||!data.sig))return;
        if(!current||(current.projectKey&&current.projectKey!==state.projectKey)||(current.compId!==compId||(current.doveId||null)!==(expectedSelection||null)||(data.sig&&current.sig!==data.sig)))return;
        if(selected&&typeof data.mode==='string'&&data.mode.indexOf('cam-')===0){state.seenDoveId=id;return;}
        if(bind(data)&&selected)state.seenDoveId=id;
      });
    }).catch(function(error){
      if(error&&(error.code==='TIMEOUT'||error.code==='BUSY'||error.code==='SESSION_CHANGED'))return;
      if(!applicable())return;
      if(selected)state.seenDoveId=id;
      failed(error);
    });
    ticket.promise=ticket.promise.then(function(value){if(state.instanceRead===ticket)state.instanceRead=null;return value;});
    return ticket.promise;
  }
  // A visible panel follows the active viewer, including an AE project opened after CEP.
  // No gesture, instance read or pending edit may be displaced by this observation.
  function checkSelected() {
    if(lostSelection) resumeLostPoll(false);
    if (PREVIEW || !state.connected || state.locked || state.uncertain || state.moduleActive === false || op || state.inflight || state.pendingCommit || state.envelopeBusy || state.editing || picker || timers.armed || state.checking || state.statusPending || observationBusy()) return;
    var b = state.bound, revision = state.revision;
    state.checking = true;
    // This background poll has no side effects. Detailed reads, status
        // snapshots, changes and confirmation reads keep their full deadlines.
        request('selected', b ? {targetId:b.targetId} : {}, 1000).then(function (r) {
      state.checking = false;
      if (state.bound !== b || state.revision !== revision || state.editing || state.envelopeBusy) return;
      if ((r.projectKey && r.projectKey!==state.projectKey) || (typeof r.frame==='number' && r.frame!==Math.round(state.time/(state.frameDuration||1/(state.fps||30)))) || r.compId !== state.compId || (r.compId && r.doveId !== state.seenDoveId) || (b && !r.sig)) { refreshStatus(); return; }
      if (b && state.bound === b && r.sig && b.sig && r.sig !== b.sig && !state.inflight && !state.pendingCommit && !timers.armed)
        readInstance(b.targetId,b.compId,false);
    }, function (err) { state.checking = false;checkLostPoll(err); });
  }
  function unbind() { if (!state.bound) return; discardGestures();closePicker(true); state.bound = null; state.params = null; shotFrames = {id:null, data:null, pending:null}; renderBound(); }
  function bind(data) {
    // 2.8.3 (B8): a reply that is not a layer's whole info changes nothing (a foreign engine, a damaged layer)
    if (!data || typeof data.targetId !== 'number' || !data.params || typeof data.params !== 'object') { showError('AE 返回的图层信息不完整，没有切换到它。', 'BAD_REPLY'); return false; }
    closePicker(true);
    if (shotFrames.id !== data.targetId) shotFrames = {id:null, data:null, pending:null};
    state.bound = data; state.params = clone(data.params); state.revision++; state.point = -1;
    fxDefs = {}; adapterDefs = {};
    if (isFx()) (fxType(data.fx) || {defs:[]}).defs.forEach(function (d) { fxDefs[d[0]] = {key:d[0], label:d[1], min:d[2], max:d[3], def:d[4], digits:d[5], kind:d[6]}; });
    if (data.adapter && data.adapter.defs) data.adapter.defs.forEach(function (d) { adapterDefs[d[0]] = {key:d[0], label:d[1], min:d[2], max:d[3], def:d[4], digits:d[5], kind:d[6]}; });   // 3.3 S5
    renderBound();
    // Reading a selection, undo or reopen may never start a depth write.
    return true;
  }
  // ---------- layer kinds ----------
  function isFx() { return !!(state.bound && state.bound.mode === 'fx'); }
  function isLive() { return !!(state.bound && state.bound.engine === 'live'); }   // 3.3 (S3): a live transition (its 主强度 envelope)
  function fxType(type) { return schema && schema.fx && schema.fx.types && schema.fx.types[type]; }
  function isRoto() { return !!(state.bound && state.bound.mode === 'roto'); }
  function isBase() { return !!(state.bound && state.bound.mode === 'rotobase'); }
  function defOf(key) { return (isAdapter() && adapterDefs[key]) || (isFx() && fxDefs[key]) || (isRoto() && rotoDefs[key]) || defs[key]; }
  function isAdapter() { return !!(state.bound && state.bound.adapter); }   // 3.3 S5: a live transition of an adapter card
  function hasCurve() { return !!(state.params && state.params.curve); }
  function fxName(type) { var t = fxType(type); return t ? t.name : type; }
  function shortName(name) { return String(name || '').replace(/^德芙 (Roto )?[·+] /, ''); }
  // What the chocolate preview shows for a 叠加层: the plain blend with that light or texture laid on top.
  function fxPreview(type, p) {
    var q = clone(P.previewBase), a = p.amount;
    q.durationFrames = clamp(p.durationFrames, 8, 48); q.peak = clamp(p.peak, 20, 80);
    if (type === 'flash') { q.flash = a; if (p.color) q.lightColor = clone(p.color); }
    if (type === 'leak') { q.leak = a; if (p.color) q.leakColor = clone(p.color); }
    if (type === 'glow') q.bloom = a;
    if (type === 'slices') { q.sliceShift = clamp(a * p.shift / 45, 0, 100); q.sliceCount = clamp(p.count, 3, 40); }
    if (type === 'blur') q.blur = a;
    if (window.DoveHeritage) window.DoveHeritage.preview(type,p,q);
    if (window.DoveOverlay50) window.DoveOverlay50.preview(type,p,q);
    return q;
  }
  // A Roto transition on the chocolate shots: the bar is A's subject, the heart truffle B's.
  function rotoPreview(p) {
    var q = clone(P.previewBase);
    ['hold', 'feather', 'turbulence', 'defocus', 'glowWidth'].forEach(function (key) { if (typeof p[key] === 'number') q[key] = p[key]; });
    ['flow', 'wriggle', 'rgb', 'blur', 'lensCA', 'bloom', 'glow'].forEach(function (key) { q[key] = 0; });
    q.rotoGlow = typeof p.glow === 'number' ? p.glow : 25;
    q.roto = (p.style || 0) + 1; q.durationFrames = 26; q.peak = 50;
    if (p.lightColor) q.lightColor = clone(p.lightColor);
    if (p.curve) q.curve = clone(p.curve);
    return q;
  }
  function liveParams() {
    if (isFx()) return fxPreview(state.bound.fx, state.params);
    if (isRoto()) return rotoPreview(state.params);
    if (isBase()) return previewParams({});
    if (isLive() && state.bound.hubV===1) {
      var hub = Object.create(state.params); hub.doveHub = true; hub.doveEdgeCover=state.bound.edgeCover||0; return hub;
    }
    if (isLive() && state.bound.preset === 'similar' && state.bound.soloSimilarity) {
      var p = Object.create(state.params); p.doveSolo = true;
      return p;
    }
    if (state.bound && state.bound.adapter && window.DoveHeritage && window.DoveHeritage.data.transitions && window.DoveHeritage.data.transitions[state.bound.preset]) { var vp=Object.create(state.params); vp.heritageMove=state.bound.preset; return vp; }
    return state.params;
  }

  // ---------- pages ----------
  function go(page) {
    if(page!=='settings')disarmMemory();
    if(page!=='adjust')clearPeak();
    state.page = page;
    if (state.moduleActive !== false) document.querySelectorAll('.nav').forEach(function (n) { n.classList.toggle('is-active', n.dataset.page === page); });
    document.querySelectorAll('.page').forEach(function (p) { p.classList.toggle('is-active', p.id === 'page-' + page); });
    if (state.moduleActive !== false) $('pageTitle').textContent = PAGES[page];
    closePicker(); renderChip(); renderQuickbar();
    if (window.DoveShell) window.DoveShell.modulePage('transition', page);
    if (page === 'curves') { drawCurveEditor(); renderCurveGrid(); }
    if (page === 'adjust') { renderTrack(); redrawPickers(); startProof(); }   // pickers drawn while the page was hidden had no width
    kick();
  }
  function renderChip() {
    var chip = $('chip'), text = '', detail = '';
    chip.classList.toggle('is-outside', !!(state.compId && state.outside && state.page === 'library'));
    if (state.page === 'library') {
      if (state.connected && state.compId) {
        var f = Math.round((state.time || 0) * state.fps), start = state.origin ? state.origin.startFrame : 0;
        var name=state.compName||'', label=name.length>11 ? name.slice(0,6)+'…'+name.slice(-4) : name;
        if (state.outside) {
          text='指针越界 · '+label+' · 请切回目标合成';
          detail=name+'　相对 '+f+' 帧，合成范围 0–'+(state.frameCount-1)+' 帧。请先在 AE 点选时间线。';
        } else {
          text=(label?label+'  ·  ':'')+'指针 '+(start+f)+(start?'（相对 '+f+'）':' 帧');
          if (state.cut && state.cut.aName) text+='  ·  切口 '+(start+Math.round(state.cut.time*state.fps));
          else text+=settings.beat?'  ·  就近重音':'  ·  指针定峰';
          detail=name+'　'+text;
        }
      }
      chip.classList.toggle('is-free', !state.compId);
      renderScope();
    } else if (state.bound) {
      var b = state.bound;
      detail = b.aName ? b.aName+' → '+b.bName : shortName(b.name);
      if (b.cue && b.cue.cut === null && b.bName) text = b.bName;
      else text=detail;
      if (text.length>28) text=text.slice(0,12)+'…'+text.slice(-12);
      chip.classList.remove('is-free');
    }
    chip.hidden = !text; $('chipText').textContent = text; chip.title = detail || text;
    if(window.DoveStudio && window.DoveStudio.refresh)window.DoveStudio.refresh();
  }

  // ---------- 效果长度, chosen before a card is clicked ----------
  // 自动 (2.8.2): about 0.7 s times the tempo setting, 8–48 frames (jsx/host.jsx autoLength decides; the panel shows the
  // same rule). 2.8.1 took it from the motion it measured on the picture, which needs the picture before its window is
  // known: the window is what gets rendered now, so its length comes first. With 丝滑卡点 the beat decides it.
  function frames0() { return settings.framesAuto ? null : settings.frames; }
  // a new transition shakes unless 开启震动 is off (2.8.3: the switch is on the transition page, in the beat row); the host
  // fills in every other default
  function applyParams(p) { var q = clone(p || {}); q.shakeOn = settings.shake ? 1 : 0; return q; }
  function autoFrames() { return clamp(Math.round((state.fps || 30) * 0.7 * (TEMPO[settings.tempo] || 1)), 8, 48); }
  function setFrames(n, quiet) {
    var v = Math.round(Number(n));
    if ((v!==0 || Number(n)!==0) && (v<4 || v>120 || v!==Number(n))) { renderFrames(); toast('长度需要 4–120 个整帧，保留原设置。','warn',2400);return; }
    if (!isFinite(v) || v <= 0) { settings.framesAuto = true; saveSettings(); renderFrames(); if(window.DoveRust)refreshStatus(); if (!quiet) toast('效果长度：自动', 'ok', 1600); return; }
    settings.framesAuto = false; settings.frames = clamp(v, 4, 120); saveSettings(); renderFrames();if(window.DoveRust)refreshStatus();
    if (!quiet) toast('效果长度：手动 ' + settings.frames + ' 帧', 'ok', 1400);
  }
  function renderFrames() {
    var f = $('frames');
    if (document.activeElement !== f) f.value = settings.framesAuto ? '自动' : settings.frames;
    $('framesHint').textContent = settings.framesAuto
      ? (settings.beat ? '自动：按时间指示器附近的重音定长（没有可用重音时约 0.7 秒）' : '自动：约 0.7 秒（这里 ' + autoFrames() + ' 帧，按帧率与节奏）') + ' · 用 − / + 改为手动'
      : '手动 ' + settings.frames + ' 帧' + (state.fps ? ' = ' + round(settings.frames / state.fps, 2) + ' 秒' : '') + ' · 4–120 帧，Roto 至少 6 帧，0 自动';
  }
  // ---------- 画面范围 and 丝滑卡点 (2.8.2) ----------
  function renderScope() {
    var seg = $('scopeSeg'); if (!seg) return;
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) { b.classList.toggle('is-active', b.getAttribute('data-v') === settings.scope); });
    var hint = settings.scope === 'layer'
      ? '仅处理所选图层及其下方的画面。效果组位于所选图层上方；同范围叠加接在前一效果之后。上方图层保持原有合成方式。'
      : '处理当前合成全画面，包括标题、调整层与已有德芙效果；新效果位于顶部。';
    $('scopeHint').textContent = hint;
  }
  function beatOffset() { return settings.beatOffset === null ? window.DoveGenerate.defaultOffset(state.fps || 30) : settings.beatOffset; }
  // 开启叠加 (2.8.3, the settings page): on, a card on a cut that already has a transition adds one over it and Shift
  // replaces it; off, the other way round
  function stacking(shift) { return settings.stack !== false ? !shift : !!shift; }
  function renderBeat() {
    var sw = $('beatSwitch'); if (!sw) return;
    sw.setAttribute('aria-checked', settings.beat ? 'true' : 'false');
    var sh = $('shakeSwitch'); if (sh) sh.setAttribute('aria-checked', settings.shake !== false ? 'true' : 'false');
    var hint = $('beatHint');
    // 开启震动 off: 音频卡点 still times the transition to the hit, only without the shake (user decision 2026-10-24)
    if (hint) hint.textContent = settings.shake !== false ? (settings.beat ? '在重音处抖一下：点卡片时读取附近声音，峰值和长度落在最近的可信重音上' : '新转场在峰值处抖一下（开「音频卡点」就按重音定时）')
      : (settings.beat ? '不抖，只按时间指示器附近的重音定峰值和长度' : '新转场不抖，按设置的长度生成');
    $('beatBox').hidden = !settings.beat;
    var o = beatOffset();
    if (document.activeElement !== $('beatOffset')) $('beatOffset').value = (o > 0 ? '+' : '') + o;   // not under the user's typing
    $('beatOffsetHint').textContent = (o === 0 ? '对齐重音最近帧' : (o < 0 ? '比重音提前 ' + (-o) + ' 帧' : '比重音推后 ' + o + ' 帧')) + ' · 切点不动';
  }
  var audioRequestId=0, audioOwner=null;
  function sourceOwner() { return JSON.stringify([hostSession(),state.projectKey || '',state.compId]); }
  function renderAudioSources(list) {
    var s = $('audioSource'); if (!s || !list) return;
    var owner=sourceOwner(), found=list.some(function (x) { return String(x.id)===String(settings.audioSource); });
    s.textContent = '';
    if (settings.audioSource!=='mix' && (!found || audioOwner!==owner)) {
      var pending=el('option','',found?'请确认原音轨':'原音轨已不可用，请重选');
      pending.value=''; pending.disabled=true; s.appendChild(pending);
      audioOwner=null;
    }
    list.forEach(function (x) { var o = el('option', '', x.name + (x.enabled === false ? '（静音）' : '')); o.value = String(x.id); s.appendChild(o); });
    s.value = settings.audioSource==='mix' || audioOwner===owner ? String(settings.audioSource) : '';
  }
  function loadAudioSources() {
    var serial=++audioRequestId, owner=sourceOwner(), choice=settings.audioSource;
    if (!state.connected || !state.compId || PREVIEW) return;
    request('audioSources', {compId:state.compId}).then(function (r) {
      if (serial!==audioRequestId || owner!==sourceOwner() || !settings.beat || !state.connected || choice!==settings.audioSource ||
          (r.projectKey && r.projectKey!==state.projectKey) || (r.compId!==undefined && r.compId!==state.compId)) return;
      renderAudioSources(r.sources);
    }).catch(function () {});
  }
  // what the last analysis heard: the loudness, the hits it found, the cut (white) and where the effect peaks (gold)
  function renderBeatResult(r) {
    if (window.DoveAudioUI) window.DoveAudioUI.render(r);
    var cv = $('beatWave'), t = r && r.timing, f = r && r.features;
    $('beatSummary').textContent = !t ? '' : (t.synced ? '重音可信度 ' + Math.round(t.confidence * 100) + '% · ' + t.frames + ' 帧 · 效果峰值 ' + timecode(t.peak, state.fps) + '（白线：时间指示器，金线：峰值）'
      : (window.DoveGenerate.warning(t) || '没有找到可用的重音') + '，按设置的长度生成');
    if (!cv) return;
    cv.hidden = !f;
    if (!f) return;
    var g = cv.getContext('2d'), W = cv.width, H = cv.height, span = f.duration, start = f.timeOrigin, max = 0;
    g.clearRect(0, 0, W, H);
    f.envelope.forEach(function (e) { max = Math.max(max, e.rms); });
    g.fillStyle = '#9c7654';
    f.envelope.forEach(function (e) { var x = (e.time - start) / span * W, y = max ? e.rms / max * (H / 2 - 6) : 0; g.fillRect(x, H / 2 - y, Math.max(1, f.frameStep / span * W), 2 * y); });
    g.strokeStyle = '#916f4d';
    f.candidates.forEach(function (b) { var x = (b.time - start) / span * W; g.beginPath(); g.moveTo(x, H - 10); g.lineTo(x, H); g.stroke(); });
    [[t.cut, '#fff1df'], [t.synced ? t.peak : null, '#f5b96b']].forEach(function (m) { if (typeof m[0] !== 'number') return; var x = (m[0] - start) / span * W; g.strokeStyle = m[1]; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); });
  }
  function initGeneration() {
    var seg = $('scopeSeg'); if (!seg) return;
    seg.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null; if (!b) return;
      settings.scope = b.getAttribute('data-v') === 'layer' ? 'layer' : 'full'; saveSettings();
      if(window.DoveRust){state.cut=null;refreshStatus();}renderChip();
      toast(settings.scope === 'layer' ? '画面范围：所选图层及下方' : '画面范围：全画面', 'ok', 1500);
    });
    if ($('smoothSwitch')) $('smoothSwitch').addEventListener('click', function () {
      settings.enhanced = !settings.enhanced; saveSettings(); renderSmooth();
    });
    if ($('shakeSwitch')) $('shakeSwitch').addEventListener('click', function () {
      settings.shake = settings.shake === false; saveSettings(); renderBeat();
      toast(settings.shake !== false ? '开启震动：新转场在峰值处抖一下' : '关闭震动：新转场不抖（已做好的在调节页单独开关）', 'ok', 2200);
    });
    $('beatSwitch').addEventListener('click', function () {
      if (PREVIEW && !settings.beat) { toast('预览模式没有音频，进了 AE 才能卡点', 'warn'); return; }
      settings.beat = !settings.beat; saveSettings(); renderBeat(); renderFrames();
      if (settings.beat) { state.audioComp = state.compId; loadAudioSources(); }
    });
    function nudge(d) { settings.beatOffset = clamp(beatOffset() + d, -10, 10); saveSettings(); renderBeat(); }
    $('bMinus').addEventListener('click', function () { nudge(-1); });
    $('bPlus').addEventListener('click', function () { nudge(1); });
    $('beatAuto').addEventListener('click', function () { settings.beatOffset = null; saveSettings(); renderBeat(); });
    $('beatOffset').addEventListener('change', function () { var n = parseInt(this.value, 10); settings.beatOffset = isFinite(n) ? clamp(n, -10, 10) : null; saveSettings(); renderBeat(); });
    $('audioSource').addEventListener('change', function () { audioRequestId++; audioOwner=sourceOwner(); settings.audioSource = this.value === 'mix' ? 'mix' : Number(this.value); state.beatResult = null; renderBeatResult(null); saveSettings(); });
    $('audioReload').addEventListener('click', loadAudioSources);
    if ($('audioAnalyze')) $('audioAnalyze').addEventListener('click', analyzeAudio);
    if ($('audioScan')) $('audioScan').addEventListener('click', analyzeAudio);
    renderScope(); renderBeat(); renderSmooth();
  }
  function renderSmooth() {
    if (!$('smoothSwitch')) return;
    $('smoothSwitch').setAttribute('aria-checked', settings.enhanced ? 'true' : 'false');
    $('smoothHint').textContent = settings.enhanced
      ? '按帧分析主体、运动和深度。可取消。调节页显示实际取帧方式。'
      : '普通模式跟随原片。双镜头有余量时连续取帧，受限时在调节页标出定格。';
    $('smoothSwitch').title = $('smoothHint').textContent;
  }
  // 检查全部 / 刷新 / 全部刷新 / 清理 and the standing notice of transitions to refresh, from the last status reply
  function renderWatch(w) {
    var bar = $('followBar'), text = $('followText'), fix = $('followFix'); if (!bar) return;
    if (!w || (!w.stale && !w.rotoStale && !w.broken && !w.legacy)) { bar.hidden = true; return; }
    var parts = [], legacy = w.legacy || 0, legacyStale = typeof w.legacyStale === 'number' ? w.legacyStale : Math.min(legacy, w.stale || 0);
    if (legacy) parts.push(legacy + ' 个是 2.8.2 及以前的转场（整段渲染或复制了合成，重工程会卡），点「全部刷新」升级为 2.8.3（只渲两张定格）');
    if (w.stale - legacyStale > 0) parts.push((w.stale - legacyStale) + ' 个转场需要刷新（镜头或下面的图层改过）');
    if (w.broken) parts.push(w.broken + ' 个转场结构损坏，请删除后重新添加');
    if (w.rotoStale) parts.push(w.rotoStale + ' 个 Roto 转场需要重新计算（在 AE 里选中它，到调节页点「重新计算」）');
    text.textContent = parts.join('；'); fix.hidden = !w.stale; fix.textContent = legacyStale && legacyStale === w.stale ? '立即升级' : '立即刷新'; bar.hidden = false;
  }
  function initFollow() {
    var check = $('checkAllBtn'), all = $('refreshAllBtn'), fix = $('followFix'), clean = $('cleanBtn');
    function busy(on) { [check, all, fix, clean].forEach(function (b) { if (b) b.disabled = on; }); }
    function ready() {
      if (!state.connected || !state.compId) { toast('请先在 AE 里打开合成', 'warn', 1800); return false; }
      if (state.applying) { toast('德芙正在做上一件事', 'warn', 1600); return false; }
      return true;
    }
    function summarize(r) {
      var s = '检查完成：' + r.ready + ' 个就绪';
      if (r.stale) s += '，' + r.stale + ' 个需要刷新（已标红' + (r.changed ? '；其中 ' + r.changed + ' 个下面的图层或效果改过' : '') + (r.legacy ? '；' + r.legacy + ' 个是旧版转场（点「全部刷新」升级）' : '') + '）';
      if (r.broken) s += '，' + r.broken + ' 个损坏';
      if (r.roto) s += '；Roto ' + r.roto + ' 个' + (r.rotoStale ? '，其中 ' + r.rotoStale + ' 个需重新计算' : '');
      if (r.repaired) s += '；按这台电脑的渲染器调整了 ' + r.repaired + ' 个';
      return s + '。只改了数值（比如颜色）的地方检查不出来，渲染前可以点「全部刷新」。';
    }
    // 检查全部 and 清理 are one thing at a time like a card (begin / end): a card clicked meanwhile waits, and neither
    // takes the other's progress box away
    if (check) check.addEventListener('click', function () {
      if (!ready()) return;
      var mine = begin({check:true});
      busy(true); progress('正在检查转场…', 0.3);
      request('checkAll', {compId:state.compId}).then(function (r) {
        toast(summarize(r), r.stale || r.broken || r.rotoStale ? 'warn' : 'ok', 7000);
        renderWatch({stale:r.stale, broken:r.broken, rotoStale:r.rotoStale, legacy:r.legacy});
      }).catch(failed).then(function () { busy(false); end(mine); });
    });
    if (all) all.addEventListener('click', function () { if (ready()) { busy(true); refreshMany(true).then(function () { busy(false); }); } });
    if (fix) fix.addEventListener('click', function () { if (ready()) { busy(true); refreshMany(false).then(function () { busy(false); }); } });
    // 清理 deletes files AE cannot undo: the first click counts what would go, a second one while the count shows deletes it.
    // An unsaved project's frames sit where every unsaved project keeps them: counted, never deleted. Other projects in
    // the saved project's folder (Save As / Increment and Save copies) may still show frames made before them: said first.
    var cleanArmed = 0, cleanToken = null, cleanProject = null, CONFIRM_MS = 8000;
    if (clean) clean.addEventListener('click', function () {
      if (!ready()) return;
      var sure = cleanToken && cleanProject === state.projectKey && Date.now()-cleanArmed < CONFIRM_MS;
      var mine = begin({clean:true}), data = sure ? {dryRun:false, confirm:cleanToken} : {dryRun:true};
      cleanToken = null; busy(true);
      request('clean', data).then(function (r) {
        var size = round(r.bytes / 1048576, 1) + ' MB';
        var count = (r.items || 0) + ' 项未使用的工程素材、' + r.folders + ' 个已取消的临时目录（' + size + '）';
        var keep = '保留时间线、已发布和归属不明的画面。';
        if (!sure) {
          if (!r.items && !r.folders) { toast('没有可安全清理的项目。' + keep, 'ok', 4500); return; }
          cleanArmed=Date.now(); cleanToken=r.confirm; cleanProject=state.projectKey;
          toast('再次点「清理」将移除 ' + count + '。' + keep, 'warn', CONFIRM_MS);
          return;
        }
        toast('已清理 ' + count + '。'+(r.failed ? r.failed + ' 个目录已变化或正被占用，未清理。' : keep), r.failed?'warn':'ok', 5200);
      }).catch(failed).then(function () { busy(false); end(mine); });
    });
  }
  // 刷新 / 全部刷新 / 升级: the transitions host.staleList names, one at a time (each its window rendered again, then
  // rebuilt with its look: AE never runs one long script for all of them), with 取消 between them
  function refreshMany(force) {
    var done = 0, failures = [], skipped = [], said = [], mine = begin({refresh:true}), total = 0, compId = state.compId;
    return settled().then(function () { return request('staleList', {compId:compId, force:!!force}); }).then(function (list) {
      skipped = list.skipped; total = list.items.length;
      // 2.8.3 (S9): each one renders its two stills again (3.3 R1a: a 丝滑 instance its whole window; staleList says how many
      // frames); on a heavy edit that is the time to know first
      var frames = 0, seqs = 0;
      list.items.forEach(function (it) { if (it.picture === 'sequence') { seqs++; frames += it.frames || 2; } else frames += 2; });
      if (total > 1 && settings.stillMs) toast('要刷新 ' + total + ' 个转场，' + (seqs ? '共渲染 ' + frames + ' 帧画面（' + seqs + ' 个是丝滑实例，整段重渲）' : '每个渲染两张定格') + '，按上次的速度大约 ' + Math.max(1, Math.round(frames * settings.stillMs / 60000)) + ' 分钟（可随时取消）', 'ok', 5200);
      var i = 0;
      return (function next() {
        if (i >= list.items.length) return null;
        if (mine.stop) throw cancelled();
        var it = list.items[i++], at = i - 1, prefix = (force ? '全部刷新 ' : '刷新 ') + i + ' / ' + list.items.length + ' · ';
        var scale = function (f) { return (at + f) / list.items.length; };   // each one's steps within the whole run
        // the transition open in 调节: its edits are held while it is redone and go on the new layer (hold)
        var release = state.bound && state.bound.targetId === it.id ? hold(it.id) : null;
        progress(prefix + it.name, scale(0), true);
        return refreshOne(it.id, compId, null, prefix, scale, mine).then(function (data) { done++; if (data && data.notes && data.notes.length) said.push(it.name + '：' + data.notes.join('，')); if (release) release(data); },
          function (e) { if (release) release(null); if (e && (e.code === 'CANCELLED' || e.unknownOutcome || e.code === 'COMP_CHANGED' || e.code === 'LOW_MEMORY' || e.code === 'CAPTURE_DRAINING')) throw e; failures.push(it.name + '：' + (e && e.message ? e.message : e)); }).then(next);
      })();
    }).then(function () {
      var s = total ? '已刷新 ' + done + ' / ' + total + ' 个转场' : (force ? '这个合成里没有可以刷新的转场' : '没有需要刷新的转场');
      if (skipped.length) s += '，' + skipped.length + ' 个跳过（' + skipped[0].name + '：' + skipped[0].reason + '）';
      if (said.length) s += '；' + said.join('；');   // (R2b) a custom curve that went with a refresh
      if (failures.length) showError(s + '；' + failures.length + ' 个没刷新：' + failures.join('；'), 'REFRESH_FAILED'); else toast(s, said.length ? 'warn' : 'ok', said.length ? 5200 : 4200);
    }).catch(function (err) {
      // the comp was switched in AE meanwhile: the rest belong to the comp the run started in
      if (err && err.code === 'COMP_CHANGED') { showError('换了合成，' + (force ? '全部刷新' : '刷新') + '停在第 ' + (done + failures.length + 1) + ' / ' + total + ' 个（已刷新 ' + done + ' 个）：回到原来的合成再点一次。', err.code); return; }
      if (err && err.code === 'CAPTURE_DRAINING') { showError((force ? '全部刷新' : '刷新') + '停在第 ' + (done + failures.length + 1) + ' / ' + total + ' 个（已刷新 ' + done + ' 个）：' + err.message + ' AE 写完后再点一次，会接着刷新剩下的。', err.code); owing({frames:1}, true); return; }
      if (done) toast('已刷新 ' + done + ' 个', 'ok', 2400);
      failed(err);
    }).then(function () { end(mine); });
  }
  function initFrames() {
    $('fMinus').addEventListener('click', function () { setFrames((settings.framesAuto ? autoFrames() : settings.frames) - 2); });
    $('fPlus').addEventListener('click', function () { setFrames((settings.framesAuto ? autoFrames() : settings.frames) + 2); });
    var f = $('frames');
    f.addEventListener('focus', function () { f.select(); });
    f.addEventListener('keydown', function (e) { if (e.key === 'Enter') f.blur(); if (e.key === 'Escape') { f.value = settings.framesAuto ? '自动' : settings.frames; f.blur(); } });
    f.addEventListener('blur', function () {
      var text = String(f.value || '').trim(), n = /^\d+\s*帧?$/.test(text) ? parseInt(text, 10) : NaN;
      if (text === '' || text === '自动' || text.toLowerCase() === 'auto' || n === 0) { if (!settings.framesAuto) setFrames(0); else renderFrames(); }
      else if (!isFinite(n) || n < 4 || n > 120) {
        renderFrames();
        toast('请输入 4 到 120 的整数帧。已保留' + (settings.framesAuto ? '自动长度' : '原来的 ' + settings.frames + ' 帧'), 'warn', 2800);
      } else if (settings.framesAuto || n !== settings.frames) setFrames(n); else renderFrames();
    });
    renderFrames();
  }

  // ---------- library ----------
  var thumbR = null, cardViews = [];
  function previewParams(style) { var p = clone(P.previewBase), k; for (k in style) p[k] = clone(style[k]); return p; }
  function cardParams(preset) {
    if (preset.id==='portal') { var hub=previewParams(preset.params); hub.doveHub=true; return hub; }
    if (preset.engine === 'live') { var v=previewParams(preset.params); if(preset.heritageLabel)v.heritageMove=preset.id;return v; }
    if (preset.fx) return fxPreview(preset.fx, Object.assign(fxDefaults(preset.fx), preset.params));
    if (preset.roto) return rotoPreview(Object.assign(clone((schema && schema.roto && schema.roto.defaults) || {}), preset.params));
    return previewParams(preset.params);
  }
  function fxDefaults(type) { var t = schema && schema.fx && schema.fx.types[type]; return t ? clone(t.defaults) : {amount:60, peak:50, durationFrames:16, shift:35, count:9}; }
  function filterLibrary() {
    var query = String($('cardSearch').value || '').trim().toLowerCase().replace(/\s+/g, '');
    var count = 0;
    cardViews.forEach(function (v) {
      var p = v.preset, terms = [p.id, p.name, p.fx ? '经典叠加' : (p.roto ? 'roto主体' : (p.adapter ? '特效' : '转场'))];
      terms.push(p.aliases || '',p.heritageLabel || '');
      v.card.hidden = !!query && terms.join(' ').toLowerCase().replace(/\s+/g, '').indexOf(query) < 0;
      if (!v.card.hidden) count++;
    });
    var classic = !settings.classicExtras && !!query && /^(?:\+?柔|.*柔光|.*柔焦|fx-glow|fx-blur|经典|经典叠加|叠加)$/.test(query);
    $('searchHint').hidden = !classic && count > 0;
    $('searchReason').textContent = classic ? '柔光和柔焦在经典叠加中。' : '没有匹配的卡，试试换个名称。';
    $('showClassic').hidden = !classic;
    $('clearSearch').hidden = !query;
    $('searchCount').textContent = count + ' 张';
  }
  function initLibraryTools() {
    if (PREVIEW && document.querySelector) {
      var version = document.querySelector('.brand-version');
      if (version) version.textContent = '演示 · 不写入 AE';
    }
    $('firstCutTip').hidden = settings.tipDismissed === true;
    $('dismissTip').addEventListener('click', function () { $('firstCutTip').hidden = true; settings.tipDismissed = true; saveSettings(); });
    $('cardSearch').addEventListener('input', filterLibrary);
    $('moreLibrary').addEventListener('click', function () {
      var section = $('libraryTools');
      section.hidden = !section.hidden;
      $('moreLibrary').setAttribute('aria-expanded', section.hidden ? 'false' : 'true');
    });
    $('clearSearch').addEventListener('click', function () { $('cardSearch').value = ''; filterLibrary(); $('cardSearch').focus(); });
    $('showClassic').addEventListener('click', function () {
      if (/经典/.test($('cardSearch').value)) $('cardSearch').value = '叠加';
      settings.classicExtras = true; saveSettings(); renderSettings(); renderLibrary();
    });
  }
  function renderLibrary() {
    var grid = $('grid');
    grid.textContent = ''; cardViews = [];
    if (!thumbR && V.supported()) try { thumbR = new V.Renderer(320, 180); } catch (e) { thumbR = null; }
    P.libraryPresets.forEach(function (preset) {
      if (!settings.classicExtras && (preset.id === 'fx-glow' || preset.id === 'fx-blur')) return;
      var card = el('button', 'card' + (preset.fx ? ' is-stack' : preset.roto ? ' is-roto' : '')), cv = el('canvas'), name = el('div', 'name');
      card.setAttribute('data-card', preset.id);
      cv.width = 320; cv.height = 180;
      name.appendChild(el('span', '', preset.name));
      if (preset.fx) name.appendChild(el('small', '', preset.heritageLabel || '叠加'));
      if (preset.roto) name.appendChild(el('small', '', 'Roto'));
      if (preset.adapter) name.appendChild(el('small', '', preset.heritageLabel || (preset.status === 'experimental' ? '实验' : (preset.status === 'prototype' ? '原型' : '特效'))));   // 3.3 S5
      card.appendChild(cv); card.appendChild(name);
      card.title = preset.name + (preset.engine === 'live' ? (preset.pair ? ' · 在时间指示器处生成，效果长度内要有一个切点；Shift 反转叠加/替换' : ' · 在时间指示器处生成，任何位置都可以；Shift 反转叠加/替换') : (preset.engine === 'stack' ? ' · 每点一次叠加一层' : (preset.engine === 'roto' ? ' · 主体转场：需要两段重叠的镜头' : '')));
      var view = {preset:preset, params:cardParams(preset), card:card, ctx:cv.getContext('2d')};
      still(view);
      card.addEventListener('mouseenter', function () { state.hover = view; view.t0 = performance.now(); kick(); });
      card.addEventListener('mouseleave', function () { if (state.hover === view) state.hover = null; still(view); });
      card.addEventListener('click', function (e) { apply(view, stacking(e.shiftKey)); });
      grid.appendChild(card); cardViews.push(view);
    });
    filterLibrary();
    markCurrent();
  }
  function still(view) { if (thumbR) view.ctx.drawImage(thumbR.frame(view.params, V.stillTime(view.params)), 0, 0); }
  function markCurrent() {
    var id = state.bound && state.bound.preset;
    cardViews.forEach(function (v) { v.card.classList.toggle('is-current', v.preset.id === id); v.card.classList.toggle('is-busy', state.applying === v); });
    $('grid').classList.toggle('is-waiting', !!state.applying);
    $('grid').classList.toggle('is-rendering', !!(op && op.rendering));   // 2.8.1: while AE works on a card (up to two minutes), the others wait
  }
  // ---------- one thing at a time ----------
  // op: what the panel is doing now ({stop:true} once 取消 is clicked); the cards wait meanwhile (2.8.1)
  var op = null;
  // 2.8.5: where the time of an operation goes, step by step (复制诊断信息 carries the last 20)
  var timings = [];
  function mark(o, name, extra) { if (o && o.marks) o.marks.push(extra ? [name, Date.now() - o.t0, extra] : [name, Date.now() - o.t0]); }
  function begin(what) { op = {stop:false, what:what, t0:Date.now(), marks:[]}; state.applying = what; markCurrent(); clearError(); return op; }
  function end(mine) {
    if (mine && mine.marks && mine.marks.length) {
      timings.push({at:new Date(mine.t0).toISOString(), what:(mine.what && (mine.what.preset ? mine.what.preset.name : (mine.what.refresh ? '刷新' : (mine.what.roto ? 'Roto' : '')))) || '', marks:mine.marks, stop:!!mine.stop});
      if (timings.length > 20) timings.shift();
    }
    if (op !== mine) return; op = null; state.applying = null; markCurrent(); progress(null); refreshStatus();
    if(followPeak)queueProof();
  }
  function cancelled() { var e = new Error('已取消。'); e.code = 'CANCELLED'; return e; }
  // What every rendering step shares: wait while AE writes the window's frames (取消 stops it), then build on them. A job
  // nobody builds is cancelled, which takes its frames away (one whose build AE may have done keeps them: its footage
  // uses the folder).
  // scale: where a step stands in a longer run (全部刷新), from this one's own fraction
  // 2.8.3 (the live engine): AE renders two stills only, A's last frame and B's first; the panel's Node makes the small
  // copies the transition map is built from (js/stills.js) and, when the card uses 深度图引导, B's depth.
  function stillsModule() {
    var node = window.cep_node;
    if (!node || !node.require) throw new Error('这个 AE 版本没有给面板开放 Node，德芙无法准备转场图。');
    return node.require(window.DoveTransport.root() + '/js/stills.js');
  }
  var imageWorker = null;
  function visionWorker() {
    if (!imageWorker) imageWorker=window.cep_node.require(window.DoveTransport.root() + '/js/vision-client.cjs');
    return imageWorker;
  }
  function endVision(){if(imageWorker)imageWorker.close();imageWorker=null;}
  window.addEventListener('pagehide',endVision);
  window.addEventListener('unload',endVision);
  window.DoveVisionStatus=function(){return imageWorker?imageWorker.status():{pid:null,busy:false,stats:[]};};
  function depthFor(dir, stopped) { return stillsModule().depth({root:window.DoveTransport.root(), cpu:settings.visionCpu===true, dir:dir, runner:rotoRunner(), version:(schema && schema.version) || '', stopped:stopped}); }
  function framesThenBuild(prep, build, label, prefix, scale) {
    var j = prep.job, total = j.last - j.first + 1, mine = op, scope = j.mode === 'layer' ? '所选图层及下方' : '全画面', at = scale || function (f) { return f; };
    prefix = prefix || '';
    var direct = j.directLight === true;
    var visionScope = [state.projectKey||'',state.compId,j.reference||[j.mode,prep.aId||null,prep.bId],j.stillFrames,prep.dt,prep.window,prep.cut];
    var preferCpu = settings.visionCpu===true;
    var what = j.stills ? (total === 1 ? '一张参考画面' : '两张定格画面') : total + ' 帧画面', depthNote = '', depthWhy = '', dataOut = null;
    progress(direct ? '正在添加光效' : prefix + 'AE 正在渲染' + what + '（' + scope + '）', at(0.05), true);
    // (a wait that cannot even start, an AE without Node for the panel, still cancels the job below)
    var waited = Date.now();
    if (mine) { mine.rendering = !direct; mine.renderingWhat = what; markCurrent(); }   // (R1a: a card clicked meanwhile is told what AE renders: two stills, or a window's frames)
    var wait = PREVIEW || direct ? Promise.resolve() : Promise.resolve().then(function () {
      return window.DoveGenerate.waitFrames(j, {stopped:function () { return !mine || mine.stop; },
        progress:function (done) { mark(mine, 'frame ' + done); progress(prefix + 'AE 正在渲染画面 ' + done + ' / ' + total + '（' + scope + '）', at(0.05 + 0.8 * done / total), true); }});
    });
    return wait.then(function () {
      if (mine) { mine.rendering = false; markCurrent(); }
      if (direct) {
        if (!mine || mine.stop) throw cancelled();
        mark(mine,'direct light');
        return false;
      }
      if (j.stills && !PREVIEW) { settings.stillMs = Math.round(settings.stillMs ? 0.6 * settings.stillMs + 0.4 * (Date.now() - waited) / total : (Date.now() - waited) / total); saveSettings(); }
      if (mine && mine.stop) throw cancelled();
      if ((!j.stills && j.picture !== 'sequence') || PREVIEW) return false;
      progress(prefix + '准备转场图', at(0.86));
      mark(mine, 'frames written');
      var aimWheel = !!(build.preset && build.preset.id==='portal' && !prep.refresh && !prep.replaceId);
      var pair = window.DoveRust ? visionWorker().prepare(Object.assign({},j,{hub:aimWheel,stopped:function(){return !mine || mine.stop;}})) : stillsModule().prepare(j);
      return Promise.resolve(pair).then(function (pairInfo) {
      if (mine && mine.stop) throw cancelled();
      if(aimWheel && pairInfo && pairInfo.hub)build.hub=Object.assign({size:pairInfo.small},pairInfo.hub);
      if(j.auditAlpha===1 && pairInfo && pairInfo.opaque)build.rawCoverage=pairInfo.opaque;
      mark(mine, 'small stills');
      // The sequence already includes depth. Never pay for or fall back to a second still.
      if (!prep.wantsDepth || j.picture === 'sequence') return false;
      progress(prefix + '计算深度图（第一次要加载模型，十几秒）', at(0.88), true);   // (2.8.5: 取消 stops this card's depth process)
      // the depth is an extra: whatever goes wrong with it, the transition is built without it (and says so)
      return depthFor(j.dir, function () { return !mine || mine.stop; }).then(function () { mark(mine, 'depth'); return true; }, function (e) {
        if (e && e.code === 'CANCELLED') throw cancelled();
        depthNote = '深度图没算出来（' + (e && e.message ? e.message : e) + '），先不用深度'; depthWhy = String((e && e.message) || e).slice(0, 300); return false;
      });
      });
    }).then(function (depth) {
      // The bounded vision worker builds the analysis pictures the
      // transition's consumers read (S4c). An analysis failure cancels this job before a replacement can be built.
      // A sequence instance keeps its mode
      // through 刷新, so the job decides, not the switch.
      if (PREVIEW || j.picture !== 'sequence' || j.rawSequence) return depth;
      if (mine && mine.stop) throw cancelled();
      progress(prefix + '检查素材和分析组件…', at(0.86), true);
      return Promise.resolve().then(function () {
        var node = window.cep_node, sm = window.DoveRust ? visionWorker() : node.require(window.DoveTransport.root() + '/js/smooth33.js');
        var session = typeof window.DoveTransport.session === 'function' ? window.DoveTransport.session() : null;
        var opts = {root:window.DoveTransport.root(), jobId:j.id, sortMap:j.sortMap===true, cpu:preferCpu, sessionKey:session ? JSON.stringify([session,visionScope,window.DoveRust ? window.DoveRust.details().content : '']) : null, dir:j.dir, first:j.first, last:j.last, cutFrame:j.stillFrames[1], fps:j.fps, size:j.size, gain:j.gain, rawAlpha:j.rawAlpha, runner:rotoRunner(),
          stopped:function () { return !mine || mine.stop; }, version:(schema && schema.version) || '',
          // (R2b, S4b review 2.7: the helper's queue and model load are stages too; the rest are named by the kind they make)
          progress:function (stage, done, total) { progress(prefix + '分析画面（' + ({queued:'排队中', load:'加载模型', compare:'对照原帧', reuse:'复制并校验', prepare:'缩放', mask:'主体', depth:'深度', motion:'运动', dist:'主体距离', write:'保存', verify:'逐帧校验'}[stage] || stage) + '）' + done + ' / ' + total, at(0.86 + 0.04 * (total ? done / total : 0)), true); }};
        if (typeof sm.runVerified === 'function') return sm.runVerified(opts);
        return sm.run(opts).then(function (r) {
          progress(prefix + '逐帧校验原画面和分析结果', at(0.9), true);
          return sm.verify(opts,r).then(function (digest) { r.verifiedManifest = digest; return r; });
        });
      }).then(function (r) {
        // (R3, 07 §7.3 / 02 §2.3) the analysis identity rides with the pictures into the instance's metadata: content (frames +
        // pictures + guidance), inputSha (the colour frames alone) and how many frames there were
        dataOut = {dir:r.dir, manifest:r.manifest, kinds:r.kinds, frames:r.frames, sizes:r.sizes, sha:r.sha, verifiedManifest:r.verifiedManifest, reused:r.reused === true, content:r.content || '', inputSha:r.inputSha || '', inputs:r.input ? r.input.length : 0}; mark(mine, 'data'); return depth;
      }, function (e) {
        if (e && e.code === 'CANCELLED') throw cancelled();
        throw new Error('丝滑分析未完成，原画面已保留。可重试或手动切回普通模式。' + String((e && e.message) || e).slice(0, 220));
      });
    }).then(function (depth) {
      if (mine && mine.stop) throw cancelled();
      progress(prefix + '搭建 ' + label, at(0.9));
      mark(mine, 'build sent');
      // (R3, 07 §7.6) what did not come (the depth, the analysis) joins the caller's success toast as a note instead of a toast of
      // its own that the success toast overwrote at once
      return Promise.resolve(window.DoveRust?window.DoveRust.plan(prep):null).then(function(shot){
        if (mine && mine.stop) throw cancelled();
        if(shot)build.rustShot=shot;
        return request('build', Object.assign({job:j.id, depth:!!depth, depthFailed:depthWhy || undefined, data:dataOut || undefined}, build)).then(function (data) { mark(mine, 'built', data && data.timing); if (data && depthNote) data.notes = (data.notes || []).concat([depthNote]); return data; });
      });
    }).catch(function (e) {
      if (mine && mine.rendering) { mine.rendering = false; markCurrent(); }
      if (!e || !e.unknownOutcome) request('cancel', {job:j.id}).then(function (r) { owing(r && r.owed); }, function () {});
      throw e;
    });
  }
  // 2.8.5 (F07, Codex's review): a cancel stops what Dove does next, not what AE already computes: the frames it was asked
  // for are written anyway and hold the one capture slot until then. The panel says so and looks again every second until
  // AE has written them (a card meanwhile is told to wait; adjusting and 叠加层 cards still work).
  var drain = null, drainAsking = false;
  // quiet: the reason was said already (a refused card says the host's own words)
  function owing(owed, quiet) {
    if (PREVIEW || !owed || !(owed.frames > 0) || drain) return;
    if (!quiet) toast('已取消。AE 还在算已经开始渲染的 ' + (owed.frames > 1 ? owed.frames + ' 张' : '') + '定格（AE 不能中途停下），写完后自动清理；写完前不能开始新的渲染', 'warn', 6000);
    drain = setInterval(function () {
      if (!state.connected || drainAsking) return;
      drainAsking = true;
      request('captureState', {}).then(function (s) {
        drainAsking = false;
        if (s && s.frames > 0) return;
        clearInterval(drain); drain = null;
        toast('AE 已经写完刚才的画面，可以继续了', 'ok', 2600);
      }, function () { drainAsking = false; });
    }, 1000);
  }
  // 2.8.3 (CR-1/CR-2): a look at the machine before AE renders stills. The user's AE took 25–28 GB of 32 when it
  // crashed (the commit limit, not only the RAM): with almost nothing left the card stops and says what to do; a second
  // After Effects running (another plug-in's worker, a render) is said once in ten minutes.
  var othersSaid = 0, lastHostScan = 0;
  // Fresh RAM and free commit in KiB. Never reuse an old sample to clear the guard.
  function memoryKB(cp, os, done) {
    function fallback() { legacyMemoryKB(cp, os, done); }
    try {
      var root = window.DoveTransport.root();
      var nativeMemory = window.cep_node.require(root + '/js/native-memory.js');
      nativeMemory.read(root, cp).then(function (r) { done(Math.min(r[0], os.freemem()/1024), r[1]); }, fallback);
    } catch (missingProbe) { fallback(); }
  }
  function legacyMemoryKB(cp, os, done) {
    function parse(text) { var t = String(text || ''), a = /FreePhysicalMemory"?\s*[=:]\s*(\d+)/.exec(t), b = /FreeVirtualMemory"?\s*[=:]\s*(\d+)/.exec(t); return a && b ? [Number(a[1]), Number(b[1])] : null; }
    cp.exec('wmic OS get FreePhysicalMemory,FreeVirtualMemory /value', {windowsHide:true, timeout:4000}, function (err, out) {
      var r = err ? null : parse(out);
      if (r) { done(r[0], r[1]); return; }
      cp.exec('powershell -NoProfile -NonInteractive -Command "Get-CimInstance Win32_OperatingSystem | Select-Object FreePhysicalMemory,FreeVirtualMemory | ConvertTo-Json"', {windowsHide:true, timeout:6000}, function (err2, out2) {
        var r2 = err2 ? null : parse(out2), ram = os.freemem() / 1024;
        if (r2) done(r2[0], r2[1]); else done(ram, ram);
      });
    });
  }
  // ---------- 2.8.5: AE's image cache, dropped for the user (js/memory-watch.js) ----------
  // Their 4K 32 bpc edit filled AE's cache and Windows's commit limit in minutes and they had to click 编辑 → 清理 by hand:
  // Check while idle and again after a build. A warm preview should survive when there is headroom.
  var memWatch = {timer:null, lastPurge:0, lastCommitKB:null, lastCommitAt:0, purging:false};
  function memoryWatchStart() {
    if (PREVIEW || !window.cep_node || !window.cep_node.require || !window.DoveMemoryWatch) return;
    clearInterval(memWatch.timer);
    memWatch.timer = setInterval(memoryTick, window.DoveMemoryWatch.TICK_MS);
  }
  function memoryBusy() {
    var tr=window.DoveTransport;
    return !state.connected || !state.projectKey || !!op || !!state.applying || !!state.locked || !!state.uncertain ||
      !!state.editing || !!state.inflight || !!state.pendingCommit || !!state.envelopeBusy || !!memWatch.purging ||
      !!(tr && tr.unsettled && tr.unsettled().length);
  }
  function memoryTick(afterBuild) {
    if (settings.autoPurge===false || memoryBusy()) return;
    var os, cp, M=window.DoveMemoryWatch, project=state.projectKey, session=hostSession();
    try { os=window.cep_node.require('os'); cp=window.cep_node.require('child_process'); } catch (e) { return; }
    var now=Date.now(), total=Math.floor(os.totalmem()/1024), free=Math.floor(os.freemem()/1024);
    function eligible(){return settings.autoPurge!==false && state.projectKey===project && hostSession()===session && !memoryBusy();}
    function go(ram,measured) {
      if (!eligible() || memWatch.deciding || Date.now()-measured>4000) return;
      var q={op:'pressure',mode:'auto',freeKB:Math.floor(ram),totalKB:total,now:Date.now(),measured:measured,lastPurge:memWatch.lastPurge,busy:false};
      function decide(r) {
        memWatch.deciding=false;
        if (!r || r.target!=='image' || !eligible() || Date.now()-measured>4000 || q.lastPurge!==memWatch.lastPurge) return;
        purgeMemory('image',M.words(r),project).catch(function(err){ if(err.unknownOutcome)failed(err); });
      }
      memWatch.deciding=true;
      try {
        if(window.DoveRust) window.DoveRust.call(q).then(decide,function(){memWatch.deciding=false;});
        else decide(M.decide(q));
      } catch (unavailable) {memWatch.deciding=false;}
    }
    // Avoid waiting on a process when physical memory itself is running low.
    // A delayed Windows query is never reused as the next pressure sample.
    if(os.platform()==='win32' && !memWatch.probing &&
       (afterBuild===true || now-memWatch.lastCommitAt>=(memWatch.lastCommitKB!==null && memWatch.lastCommitKB<total*.25?10000:30000))) {
      memWatch.probing=true;memWatch.lastCommitAt=now;
      memoryKB(cp,os,function(p,v){
        memWatch.probing=false;memWatch.lastCommitKB=v;
        if (isFinite(p)&&isFinite(v))go(Math.min(p,v,os.freemem()/1024),now);
      });
    }
    if (!memWatch.probing || M.level(free,total)!=="ok") go(free,now);
  }
  function purgeMemory(target,text,project,confirmation) {
    if (PREVIEW) {toast('预览模式没有 AE 可以清理','warn');return Promise.resolve(null);}
    if (memoryBusy() || !project || project!==state.projectKey || (target==='all' && confirmation!=='undo-loss')) {
      if(target==='all')toast('任务或工程已变，请稍后重新确认。','warn');
      return Promise.resolve(null);
    }
    memWatch.purging=true;
    return request('purge',{target:target,projectKey:project,confirmMemory:confirmation}).then(function(r){
      memWatch.lastPurge=Date.now();memWatch.purging=false;
      if (text && r && r.purged===target)toast(text,'warn',5200);
      return r;
    },function(e){memWatch.purging=false;throw e;});
  }
  function disarmMemory(){
    if(memWatch.close)memWatch.close();
  }
  // Coalesce bursts. Check memory at execution time, including Windows commit.
  function afterBuildPurge() {
    if (PREVIEW || settings.autoPurge === false || !window.DoveMemoryWatch) return;
    clearTimeout(memWatch.afterBuild);
    memWatch.afterBuild = setTimeout(function () { memoryTick(true); }, 1500);
  }
  function machineCheck() {
    if (PREVIEW || !window.cep_node || !window.cep_node.require) return Promise.resolve();
    var os, cp;
    try { os = window.cep_node.require('os'); cp = window.cep_node.require('child_process'); } catch (e) { return Promise.resolve(); }
    function gb(kb) { return Math.round(kb / 1048576 * 10) / 10; }
    // macOS: the system's own memory pressure (js/machine-mac.js); a module that cannot load says nothing
    function mac(resolve, reject) {
      var M;
      try { M = window.cep_node.require(window.DoveTransport.root() + '/js/machine-mac.js'); } catch (e) { resolve(); return; }
      M.memory(cp, function (r) {
        var left = r.availKB === null ? '' : '（可回收的约 ' + gb(r.availKB) + ' GB）';
        if (r.level === 4) {
          var e = new Error('Mac 的内存压力已到临界' + left + '，现在渲染定格可能让 AE 卡住或退出：先保存工程，释放图像缓存或关闭闲置程序，再点一次。');
          e.code = 'LOW_MEMORY'; reject(e); return;
        }
        if (r.level === 2 || (r.availKB !== null && r.availKB < 1.2 * 1048576)) toast('Mac 的内存很紧' + left + '：重工程渲染定格会慢，注意保存', 'warn', 4200);
        if (Date.now() - othersSaid < 600000) { resolve(); return; }
        M.afterEffects(cp, function (n) {
          if (n > 1) { othersSaid = Date.now(); toast('电脑上同时开着 ' + n + ' 个 After Effects（可能是别的插件或渲染开的），内存会很紧张', 'warn', 5200); }
          resolve();
        });
      });
    }
    return new Promise(function (resolve, reject) {
      if (os.platform() === 'darwin') { mac(resolve, reject); return; }
      if (os.platform() !== 'win32') { resolve(); return; }
      memoryKB(cp, os, function (p, v) {
        if (Math.min(p, v) < 1.2 * 1048576) {
          var e = new Error('电脑可用内存只剩 ' + gb(Math.min(p, v)) + ' GB，现在渲染定格可能让 AE 崩溃：先保存工程，释放图像缓存或关闭闲置程序，再点一次。');
          e.code = 'LOW_MEMORY'; reject(e); return;
        }
        if (Math.min(p, v) < 2.5 * 1048576) toast('可用内存只剩 ' + gb(Math.min(p, v)) + ' GB：重工程渲染定格会慢，注意保存', 'warn', 4200);
        if (Date.now() - othersSaid < 600000) { resolve(); return; }
        if (Date.now() - lastHostScan < 60000) { resolve(); return; }
        lastHostScan = Date.now();
        // Multiple hosts warrant a warning but never decide whether memory is sufficient.
        resolve();
        cp.exec('tasklist /FI "IMAGENAME eq AfterFX.exe" /NH /FO CSV', {windowsHide:true, timeout:4000}, function (err2, list) {
          var n = err2 ? 0 : String(list || '').split(/\r?\n/).filter(function (l) { return /AfterFX\.exe/i.test(l); }).length;
          if (n > 1) { othersSaid = Date.now(); toast('电脑上同时开着 ' + n + ' 个 After Effects（可能是别的插件或渲染开的），内存会很紧张', 'warn', 5200); }
        });
      });
    });
  }
  // 丝滑卡点 for one card: the window around the strongest hit near the cut, or null when there is none to use
  function beatFor(view, target) {
    if (PREVIEW) return Promise.resolve(null);
    var mine = op;
    if (settings.audioSource!=='mix' && audioOwner!==sourceOwner())
      return Promise.reject(Object.assign(Error('原音轨未确认，请先选择本合成的音轨。'),{code:'AUDIO_SOURCE_CHANGED'}));
    target.projectKey=state.projectKey || hostSession();
    return window.DoveGenerate.beat({request:request, root:window.DoveTransport.root(), target:target, sourceId:settings.audioSource === 'mix' ? 'mix' : Number(settings.audioSource),
      plan:{offsetFrames:beatOffset(), lengthMode:settings.framesAuto ? 'auto' : 'manual', frames:settings.frames, tempo:TEMPO[settings.tempo] || 1, presetPeak:(view.preset.params && view.preset.params.peak) || 50},
      stage:function (t,fraction) { progress(t, fraction || 0.03, true); }, stopped:function () { return !mine || mine.stop; }}).then(function (r) { renderBeatResult(r); return r; });
  }
  function analyzeAudio() {
    if (blocked()) return;
    if (PREVIEW || !state.compId) { toast('请在 AE 中打开合成后分析音频', 'warn'); return; }
    var mine = begin({audio:true}), compId = state.compId;
    state.beatResult = null;
    progress('分析当前指针附近音频…', 0.03, true);
    beatFor({preset:{params:{peak:50}}}, {compId:compId, atPlayhead:true, expect:frozenAnchor()}).then(function (result) {
      if (mine.stop) throw cancelled();
      state.beatResult = {compId:compId, result:result}; mark(mine, 'audioAnalyzed');
      toast(result && result.timing && result.timing.synced ? '已分析；开着音频卡点点卡片时，峰值和长度会落在这里找到的重音上' : '未找到可用节拍，将按预设或手动长度生成', 'ok', 3400);
    }).catch(function (e) {
      if (e && /^(AUDIO_TARGET_CHANGED|AUDIO_CHANGED|AUDIO_SOURCE_CHANGED)$/.test(e.code)) {
        state.beatResult=null; renderBeatResult(null);
      }
      failed(e);
    }).then(function () { end(mine); });
  }
  // A card takes the place of the transition at the cut (2.8.1); Shift-click adds one on top of it. 2.8.2: prepare
  // renders the window (or changes the look in place), the panel waits for the frames, build makes the transition.
  function apply(view, add) {
    if (P.available && !P.available(view.preset.id)) return;
    var engine = view.preset.engine || (view.preset.fx ? 'stack' : (view.preset.roto ? 'roto' : 'live'));
    // 2.8.3 (S2): while AE writes a card's stills it is free between them, and a 叠加层 card renders nothing: it goes in now
    if (engine === 'stack' && settings.enhanced && view.preset.analysisAdapter) { if (blocked()) return; applyLive(view,true); return; }
    if (engine === 'stack' && op && op.rendering && state.connected && !state.locked && !state.uncertain) { stackNow(view); return; }
    if (blocked()) return;
    if (engine === 'stack') { stackOn(view); return; }
    if (engine === 'roto') { rotoOn(view); return; }
    applyLive(view, add);
  }
  // 3.3 (deep): a live-engine card (the 2.8.5 engine): anchored at the frozen time indicator, a cut inside the window
  // optional (a pair card needs one), the beat window when 音频卡点 is on. prepare renders the two stills, the panel
  // waits for them and makes the small copies, build makes the transition. Shift (or 开启叠加 off) stacks one on top.
  function signalApplied(view,data){
    if(window.DoveRawView && state.bound && state.bound.targetId===data.targetId){
      if(op && op.before)window.DoveRawView.keep(data,op.before);
      go('adjust');
    }
    if(window.CustomEvent && window.dispatchEvent)window.dispatchEvent(new window.CustomEvent('dove-applied',{detail:{id:view.preset.id,targetId:data.targetId}}));
  }
  function applyLive(view, add) {
    var mine = begin(view), notes = [], beatOn = false, audioScope=null;
    var req = {params:applyParams(view.preset.analysisParams || view.preset.params), preset:{id:view.preset.id, name:view.preset.name}, compId:state.compId, scope:settings.scope,
      tempo:TEMPO[settings.tempo] || 1, frames:frames0(), atCti:true, directLight:!PREVIEW && view.preset.id === 'flash' && !settings.enhanced, timelineLight:!PREVIEW && !settings.enhanced, pair:!!view.preset.pair, stack:!!add, retainMode:true, picture:(settings.enhanced || view.preset.requiresAnalysis) ? 'sequence' : 'stills', adapter:view.preset.analysisAdapter || view.preset.adapter || undefined};   // (3.3 S5: adapter names the card's writer)
    var accepted=frozenAnchor(), acceptedSession=hostSession(), beatEnabled=!!settings.beat;
    // Two same-cut layers deliberately report the same source selection.
    // Pin the individual layer and the captured revision before any async read.
    if (window.DoveRust && !add && accepted.doveId) {
      var selected=state.bound;
      if (selected && selected.mode==='bridge' && selected.targetId===accepted.doveId &&
          selected.compId===req.compId && selected.sig && selected.instanceUid) {
        req.replaceSelected=true; req.targetId=selected.targetId; req.expectSig=selected.sig; req.expectUid=selected.instanceUid;
        req.frames=selected.params.durationFrames; beatEnabled=false;
        notes.push('沿用所选转场的时长和峰位');
      }
    }
    progress((add?'叠加 · ':'替换 · ') + view.preset.name + '…', 0.02, true);
    // 2.8.5 (shownTarget): the target is read afresh right before asking, so expect.time is what the panel shows now
    // (R2b, I1 review I-1: a read of the bound layer in flight is waited for first; refreshStatus asks nothing while one is
    // under way, and the old time would go out as TARGET_MOVED)
    observationsSettled(mine).then(function () { refreshStatus(); return untilStopped(mine, state.statusPending || null); }).then(function () {
      if (state.outside || (req.compId && state.compId!==req.compId)) {
        var moved=Error(state.outside?'指针已超出当前合成。请在 AE 选中要处理的时间线，再移到有画面的帧。':'合成已切换，请确认面板上的合成名称后再点卡。');
        moved.code=state.outside?'OUTSIDE_COMP':'COMP_CHANGED';throw moved;
      }
      if(window.DoveRust && (acceptedSession!==hostSession() || accepted.projectKey!==state.projectKey || req.compId!==state.compId ||
          accepted.selection!==state.selection || (accepted.doveId!==(state.seenDoveId||null)) ||
          (req.replaceSelected && (!state.bound || state.bound.targetId!==req.targetId || state.bound.sig!==req.expectSig ||
          state.bound.instanceUid!==req.expectUid)) || Math.round(accepted.time/accepted.dt)!==Math.round(state.time/accepted.dt))) {
        throw Object.assign(Error('指针、选层或工程已变化。请核对当前帧后再点。'),{code:'TARGET_MOVED'});
      }
      req.expect = window.DoveRust ? accepted : frozenAnchor(); mark(mine, 'target');
      if (!beatEnabled) return null;
      return beatFor(view, {compId:req.compId, atPlayhead:true, expect:req.expect, pair:req.pair, scope:req.scope}).then(function (r) {
        if (r && r.timing.synced) {
          if (!r.info || !r.info.audioTicket || !r.features || !r.scope)
            throw Object.assign(Error('卡点来源已过期，请重新分析。'),{code:'AUDIO_TARGET_CHANGED'});
          audioScope=r.scope;
          req.audioProof={token:r.info.audioTicket,sourceId:r.info.sourceId,sampleRate:r.features.sampleRate};
          req.beat = r.timing; delete req.frames; beatOn = true;
        }
        else notes.push('卡点：' + ((r && window.DoveGenerate.warning(r.timing)) || '没有可用的音频') + '，按设置的长度生成');
      }, function (e) {
        if (e && (e.code === 'CANCELLED' || e.code === 'AUDIO_CANCELLED')) throw cancelled();
        if (e && (e.lockedAudio || e.unknownOutcome || e.partialMutation || /^(AUDIO_TARGET_CHANGED|AUDIO_CHANGED|AUDIO_SOURCE_CHANGED|AUDIO_CLEANUP|TIMING_CONFLICT|TIMING_INVALID|TARGET_MOVED|COMP_CHANGED|PROJECT_CHANGED)$/.test(e.code))) throw e;
        notes.push('卡点：' + window.DoveGenerate.reason(e) + '，按设置的长度生成');
      });
    }).then(function () {
      if (mine.stop) throw cancelled();
      return machineCheck();
    }).then(function () {
      if (mine.stop) throw cancelled();
      mark(mine, 'checked');
      return rememberBefore(req,mine).then(function(){
        if(mine.stop)throw cancelled();
        if (beatOn && (!window.DoveAudioUI || !window.DoveAudioUI.valid(audioScope)))
          throw Object.assign(Error('选拍已改变，保留原效果。请重新分析。'),{code:'AUDIO_TARGET_CHANGED'});
        return request('prepare',req);
      });
    }).then(function (r) {
      mark(mine, 'prepared', r && r.data && r.data.job ? {askedMs:r.data.job.askedMs} : {inPlace:true});
      if (r.done) return r.data;   // the look changed in place: nothing to render
      var build={params:req.params,preset:req.preset,compId:req.compId,adapter:req.adapter};
      if (window.DoveRust && req.preset.id==='bright' && r.data.brightMotionReady && !r.data.refresh && !r.data.replaceId) build.lightIntent='original';
      return framesThenBuild(r.data,build,view.preset.name);
    }).then(function (data) {
      bind(data); signalApplied(view,data); ensureDepth(data); afterBuildPurge();
      var verb = data.replaced ? '已替换 ' : (data.depth > 1 ? '已叠加 ' : '已添加 ');
      if (view.preset.id==='bright' && data.params && data.params.keepMotion===1) notes.push('原片反光');
      if (view.preset.id==='portal' && !data.replaced && !data.fallback)
        notes.push(data.usedHub ? '已对准前一镜的轮心，可拖动微调' : '按画面主体开窗，可拖动微调');
      if (data.note === 'A_ABOVE') notes.push('A 在 B 上方：A 不在「所选图层及下方」的范围里，切点前它照常盖在转场上面');
      if (data.staleAbove > 0) notes.push('上面 ' + data.staleAbove + ' 层仍使用原画面。点「立即刷新」更新');
      if (data.fallback) notes.push('AE 读不出画面，已按默认参数生成，可稍后点“重新适配”');
      if (beatOn) notes.push('已卡点（重音可信度 ' + Math.round(req.beat.confidence * 100) + '%）');
      if (data.notes && data.notes.length) notes.push.apply(notes, data.notes);   // (R3) the depth / analysis that did not come
      var line = verb + view.preset.name + (data.cue ? ' · 第 ' + (data.cue.startFrame + data.cue.peak) + ' 帧' : '') + (data.depth > 1 ? ' · 共 ' + data.depth + ' 层' : '');
      var warn = data.fallback || notes.some(function (n) { return n.indexOf('卡点：') === 0 || n.indexOf('没算出来') >= 0; });
      toast(line + (notes.length ? ' · ' + notes.join(' · ') : ''), warn ? 'warn' : 'ok', notes.length ? 5600 : 1650);
      $('toast').title = (data.analysisSummary || '') + (typeof data.seconds === 'number' ? '  创建用时 ' + data.seconds + ' 秒' : '');
    }).catch(function (e) {
      if (e && /^(AUDIO_TARGET_CHANGED|AUDIO_CHANGED|AUDIO_SOURCE_CHANGED)$/.test(e.code)) {
        state.beatResult=null; renderBeatResult(null);
      }
      failed(e);
    }).then(function () { end(mine); });
  }
  // a 叠加层 while AE writes another card's stills (2.8.3 S2): in at once, no waiting
  function frozenAnchor() {
    var expected = {time:state.time || 0};
    if(window.DoveRust){ expected.doveId=state.seenDoveId||null; expected.projectKey=state.projectKey||''; expected.dt=state.frameDuration || 1/(state.fps||30); if(typeof state.selection==='string')expected.selection=state.selection; }
    if (settings.scope === 'layer' && typeof state.selection === 'string') expected.selection = state.selection;
    return expected;
  }
  function requestOverlay(view,mine) {
    var req={atCti:true, expect:frozenAnchor(), fx:view.preset.fx, params:view.preset.params, compId:state.compId,
      tempo:TEMPO[settings.tempo] || 1, frames:frames0(), scope:settings.scope};
    if(!mine)return request('stack',req);
    return rememberBefore(req,mine).then(function(){if(mine.stop)throw cancelled();return request('stack',req);});
  }
  function stackNow(view) {
    requestOverlay(view)
      .then(function (data) { signalApplied(view,data); toast('已叠加 ' + fxName(data.fx) + (data.depth > 1 ? ' · 这里共 ' + data.depth + ' 层' : ''), 'ok', 2600); }).catch(failed);
  }
  // A 叠加层 goes on top as a new layer over whatever is at the time indicator (a transition, other 叠加层, a plain cut
  // or a shot); 所选图层及下方: on the Dove layers right above the chosen shot. Whatever is below stays as it is.
  function stackOn(view) {
    var mine = begin(view);
    progress('叠加 · '+view.preset.name+'…',0.12,true);
    requestOverlay(view,mine)
      .then(function (data) {
        bind(data);signalApplied(view,data);
        var scope = data.scope && data.scope.mode === 'layer' ? ' · ' + (data.scope.baseName || '所选图层') + '及下方' : '';
        toast('已叠加 ' + fxName(data.fx) + scope + (data.depth > 1 ? ' · 这里共 ' + data.depth + ' 层' : ''), 'ok', 3000);
      })
      .catch(failed)
      .then(function () { end(mine); });
  }
  // 刷新 / 升级 one transition: its window rendered again (a 2.8.1 one: its first PNG window), rebuilt with its look.
  // extra: {frames, params} when an edit needs more frames than it has (NEEDS_FRAMES).
  // mine: the operation this refresh belongs to (2.8.5 F08: 取消 during the machine check stops it before AE renders)
  function refreshOne(targetId, compId, extra, prefix, scale, mine) {
    var req = {refreshId:targetId, compId:compId}, k;
    for (k in extra || {}) req[k] = extra[k];
    progress((prefix || '') + '准备刷新…', scale ? scale(0.02) : 0.02, true);
    if (mine && mine.stop) return Promise.reject(cancelled());
    return machineCheck().then(function () { if (mine && mine.stop) throw cancelled(); return request('prepare', req); }).then(function (r) {
      if (r.done) return r.data;
      return framesThenBuild(r.data, {compId:compId, params:req.params}, r.data.legacy ? '2.8.3 转场（升级）' : '转场', prefix, scale);
    });
  }
  function refreshBound(extra, whenReady) {
    var refreshed = null;
    if (!state.bound || state.bound.mode !== 'bridge') return;
    if (state.bound.envelope && state.bound.envelope.state === 'custom') {
      showError('刷新会重建主强度曲线，已保留你的手动调整。可新叠加一层，或确认后恢复比例联动。','CUSTOM_CURVE'); return;
    }
    if (state.applying) { toast('德芙正在做上一件事，做完后再点「刷新」', 'warn', 2400); return; }
    var b = state.bound, mine = begin({refresh:true}), release = null;
    sync('busy');
    settled().then(function () { if (mine.stop) throw cancelled(); release = hold(b.targetId); return refreshOne(b.targetId, b.compId, extra, '', null, mine); }).then(function (data) {
      release(data); refreshed = data; sync('ok'); afterBuildPurge();
      var said = data && data.notes && data.notes.length ? data.notes : [];   // (R2b, I1 review I-3) what the refresh changed besides the picture
      toast((b.stills && b.stills.directLight ? '已取原帧并保留当前调节' : extra && extra.frames ? '已按新的长度重新渲染画面' : '已刷新：转场按现在的画面重做') + (said.length ? ' · ' + said.join(' · ') : ''), said.length ? 'warn' : 'ok', said.length ? 5200 : 2800);
    }).catch(function (err) { refreshed = null; if (release) release(null); sync('err'); failed(err); }).then(function () {
      end(mine);
      if (whenReady && refreshed && state.bound && state.bound.targetId === refreshed.targetId &&
          state.bound.compId === refreshed.compId && !state.uncertain && !state.locked &&
          state.bound.stills && !state.bound.stills.directLight) whenReady();
    });
  }
  // While the bound transition is redone the adjust page stays live. Its edits are held meanwhile (sent to the layer being
  // replaced they would go with it, or be overwritten by what the refresh carries) and put on the new layer once it is
  // there; when the refresh fails they go to the old one. The returned release(data) binds the new layer.
  function hold(id) {
    // the baseline is what AE acknowledged for this layer, so an edit still on its way counts as an edit
    var base = clone(state.bound && state.bound.targetId === id && state.bound.params ? state.bound.params : state.params);
    state.holding = id;
    return function (data) {
      var edits = {}, n = 0, k;
      state.holding = null;
      // the user went to another layer while it was redone: that layer's values are not edits of this one
      if (!(state.bound && state.bound.targetId === id)) { state.heldCommit = false; return; }
      if (state.params) for (k in state.params) if (Object.prototype.hasOwnProperty.call(state.params, k) && JSON.stringify(state.params[k]) !== JSON.stringify(base[k])) { edits[k] = clone(state.params[k]); n++; }
      if (data) {
        shotFrames = {id:null, data:null, pending:null};
        bind(data);
        if (n) { for (k in edits) state.params[k] = edits[k]; state.revision++; renderBound(); }
      }
      if (n || state.heldCommit) { state.heldCommit = false; commit(); }
    };
  }
  // the error bar's 刷新: for the transition the error was about, while it is still the one bound
  function refreshFor(id) {
    return function () {
      if (state.bound && state.bound.targetId === id) refreshBound();
      else toast('出错的那个转场已经不是当前选中的了：在 AE 里选中它，再点「刷新」', 'warn', 3600);
    };
  }
  // The bound transition made longer than its frames: its window is rendered again with every edit made so far (one still
  // waiting to be sent goes with it, so nothing is left waiting on the refresh)
  function lengthen() {
    discardGestures();
    var b = state.bound, edits = clone(state.params), again = function () {
      if (state.bound && state.bound.targetId === b.targetId) refreshBound({frames:edits.durationFrames, params:edits});
      else toast('拉长的那个转场已经不是当前选中的了：在 AE 里选中它，再把长度拉长一次', 'warn', 3600);
    };
    if (state.applying) { sync('err'); showError('拉长需要重新渲染这一段画面，德芙正在做上一件事：做完后点「刷新」。', 'NEEDS_FRAMES', {label:'刷新', run:again}); return; }
    again();
  }
  // ---------- Roto: the window's frames, the helper finds the subjects in them, the transition is built ----------
  // Every Roto card adds a layer on top (like 叠加层). 2.8.2: three steps — rotoCapture renders the window to PNG,
  // rotoPrepare makes the two shot pictures and the helper's frames on them (quick: AE only reads PNGs), rotoBuild.
  function rotoOn(view) { rotoRun({view:view, params:view.preset.params, preset:{id:view.preset.id, name:view.preset.name}}); }
  function rotoRun(o) {
    // A failed or cancelled resize must show the length of the masks still
    // on the layer. Never roll a newer selection or an unknown outcome back.
    var revision = state.revision, owner = state.bound;
    function restoreLength() {
      if (!o.resize || !owner || !state.bound || !state.params || state.uncertain ||
          state.revision !== revision || state.bound.compId !== owner.compId ||
          state.bound.targetId !== owner.targetId) return;
      state.params.durationFrames = state.bound.params.durationFrames;
      renderGroups(); renderTrack();
    }
    if (blocked()) { restoreLength(); return; }
    var job = null, cap = null, t0 = Date.now(), mine = begin(o.view || {roto:true});
    progress('准备画面', 0, true);
    var params = clone(o.params || {}), req = {params:params, compId:state.compId};
    if (o.targetId) { req.targetId = o.targetId; req.compId = state.bound.compId; }
    else { req.frames = frames0(); req.expect = {time:state.time || 0}; }
    // 2.8.5 (F08): 取消 at any wait before AE renders the window stops it there (no rotoCapture is sent)
    settled().then(function () { if (mine.stop) throw cancelled(); return machineCheck(); }).then(function () {
      if (mine.stop) throw cancelled();
      if (o.targetId) {
        if (!state.bound || state.bound.compId !== req.compId || state.bound.targetId !== o.targetId ||
            state.uncertain || state.locked) throw cancelled();
        req.expectSig = state.bound.sig || '';
      }
      return request('rotoCapture', req);
    }).then(function (c) {
      cap = c;
      var total = c.job.last - c.job.first + 1;
      progress('AE 正在渲染 ' + total + ' 帧画面', 0.02, true);
      return PREVIEW ? null : window.DoveGenerate.waitFrames(c.job, {stopped:function () { return mine.stop; },
        progress:function (done) { progress('AE 正在渲染画面 ' + done + ' / ' + total, 0.02 + 0.12 * done / total, true); }});
    }).then(function () {
      if (mine.stop) throw cancelled();
      progress('准备抠图用的画面', 0.15, true);
      return request('rotoPrepare', {capture:cap.job.id, params:params, compId:req.compId});
    }).then(function (j) {
      cap = null; job = j;
      if (mine.stop) throw cancelled();   // (2.8.5 review: the catch below gives the prepared job back)
      rotoLog(j, '开始：' + j.frames + ' 帧 ' + (j.size ? j.size.join('x') : '') + ' ' + j.mode + ' · 德芙 ' + ((schema && schema.version) || '') + ' · ' + navigator.userAgent);
      return runEngine(j, o.picks, function (m) {
        // (2.8.5: 取消 shown at every step: it stops this run's own process)
        if (m.stage === 'queued') progress('等另一个模型程序先算完（可以取消）', 0.15, true);
        else if (m.stage === 'frames') progress('准备抠图画面 ' + m.done + '/' + m.total, 0.15 + 0.19 * m.done / m.total, true);
        else if (m.stage === 'load') progress(m.done ? '抠图模型已加载' : '加载抠图模型（第一次会慢一些）', 0.34, true);
        else if (m.stage === 'subject-a') progress('识别前镜头主体 ' + m.done + '/' + m.total, 0.34 + 0.25 * m.done / m.total, true);
        else if (m.stage === 'subject-b') progress('识别后镜头主体 ' + m.done + '/' + m.total, 0.59 + 0.25 * m.done / m.total, true);
        else if (m.stage === 'fields' || m.stage === 'write' || m.stage === 'motion') progress('生成过渡遮罩与运动分析', 0.84 + 0.12 * (m.total ? m.done / m.total : 0), true);
      });
    }).then(function (r) {
      // a 取消 while the helper finished, or while the Mac's fields ran in this page, still stops the build (2.8.5 review)
      if (mine.stop) throw cancelled();
      if (r) rotoLog(job, '抠图完成：' + ((r.seg && r.seg.backend) || '') + ' ' + ((r.seg && r.seg.ms) || '') + ' ms');
      progress('搭建过渡', 0.97);
      var build = {job:job.job, params:params, preset:o.preset || {id:'roto', name:'Roto'}, picks:o.picks || null, compId:req.compId};
      return request('rotoBuild', build);
    }).then(function (data) {
      bind(data); afterBuildPurge();
      var info = data.roto && data.roto.info, lost = info && ((info.a && !info.a.found) || (info.b && !info.b.found));
      toast((o.targetId ? '已重新计算' : '已叠加 ' + (o.preset ? o.preset.name : 'Roto') + (data.depth > 1 ? ' · 这里共 ' + data.depth + ' 层' : '')) + ' · ' + Math.round((Date.now() - t0) / 100) / 10 + ' 秒' + (lost ? ' · 有一个镜头没找到明显主体，按画面中心处理' : ''), lost ? 'warn' : 'ok', 3600);
    }).catch(function (err) {
      // A possibly committed build owns its files until the original transport
      // receipt is resolved. Cleanup must never race an unknown build.
      if (err && err.unknownOutcome) { rotoLog(job, '提交结果未知，保留资源；仅查询原回执。'); failed(err); return; }
      if (!err || !err.partialMutation) restoreLength();
      if (cap) request('cancel', {job:cap.job.id}).then(function (r) { owing(r && r.owed); }, function () {});
      var msg = err && err.message ? err.message : String(err), file = rotoLog(job, '失败：' + msg + (err && err.stderr ? ' | ' + String(err.stderr).replace(/\s+/g, ' ').slice(-1500) : ''));
      var finish = function () {
        if (!err || err.code || err.unknownOutcome || !file) { failed(err); return; }
        showError(msg + '（日志：' + file.replace(/[\\\/][^\\\/]*$/, '').split(/[\\\/]/).pop() + '/日志.txt）', 'ROTO');
      };
      if (!job || job.reuse || !job.inDir) { if (job) request('rotoCancel', {job:job.job}).catch(function () {}); finish(); return; }
      progress('等 AE 写完画面后清理', 0.99);
      return waitFrames(job).then(function () { return request('rotoCancel', {job:job.job}).catch(function () {}); }).then(finish);
    }).then(function () { end(mine); });
  }
  // The Roto engine runs outside the page, through js/roto-runner.js in the panel's Node: the Vision helper on
  // the Mac, the bundled Node with the ONNX model on Windows. The runner also keeps a log beside the job folders.
  function rotoRunner() {
    var node = window.cep_node;
    if (!node || !node.require) throw new Error('这个 AE 版本没有开放 Node，Roto 无法运行。');
    return node.require(window.DoveTransport.root() + '/js/roto-runner.js');
  }
  function rotoLog(job, text) { if (PREVIEW) return null; try { return rotoRunner().log(job, text); } catch (e) { return null; } }
  function runEngine(job, picks, onProgress) {
    if (PREVIEW) return window.DoveDemoHost.helper(job, onProgress).then(function () { return null; });
    return new Promise(function (resolve, reject) {
      var r; try { r = rotoRunner(); } catch (e) { reject(e); return; }
      // 2.8.5 (F09): 取消 stops this run's own process (a run still waiting for its turn is never started)
      var mine = op;
      r.run({root:window.DoveTransport.root(), cpu:settings.visionCpu===true, job:job, picks:picks || null, version:(schema && schema.version) || '', progress:onProgress,
        stopped:function () { return !mine || mine.stop; }, attach:function (stop) { if (mine) mine.kill = stop; }}).then(resolve, reject);
    });
  }
  // AE writes the frames in the background; nothing of a job goes before they are all there.
  function waitFrames(job) {
    if (PREVIEW || !job || job.reuse || !job.inDir) return Promise.resolve();
    try { return rotoRunner().awaitFrames(job.inDir, job.frames, 120000).then(function () {}, function () {}); } catch (e) { return Promise.resolve(); }
  }
  // cancellable: 取消 is shown (while AE renders frames or the audio is analysed; a build runs to its end)
  function progress(text, f, cancellable) {
    var box = $('progress'), stop = $('progressCancel');
    if (text === null) { box.hidden = true; placeError(); return; }
    box.hidden = false; $('progressText').textContent = text; $('progressBar').style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%';
    if (stop) stop.hidden = !cancellable;
    placeError();
  }
  // the error bar sits where the progress box does; while that shows, the bar goes above it (取消 stays reachable)
  function placeError() {
    var bar = $('errorBar'), box = $('progress');
    if (bar) bar.style.bottom = box && !box.hidden ? (box.offsetTop ? Math.max(64, bar.parentNode.clientHeight - box.offsetTop + 8) : 140) + 'px' : '';
  }
  // Thumbnails of the two subjects the helper found (the files sit next to the masks).
  function rotoThumb(side) {
    var r = state.bound && state.bound.roto;
    if (!r) return null;
    if (r.previews && r.previews[side]) return r.previews[side];
    try {
      var fs = window.cep_node && window.cep_node.require('fs');
      if (!fs) return null;
      var file = r.outDir + '/preview_' + side + '.png';
      return fs.existsSync(file) ? 'data:image/png;base64,' + fs.readFileSync(file).toString('base64') : null;
    } catch (e) { return null; }
  }
  function renderQuickbar() {
    var q = $('quickbar'), b = state.bound;
    q.hidden = !(b && state.params && state.page === 'library');
    if (q.hidden) return;
    $('qName').textContent = '';
    $('qName').appendChild(document.createTextNode(shortName(b.name)));
    $('qName').appendChild(el('small', '', timecode(b.cut, b.fps) + (b.active ? '' : ' · 已停用')));
    $('qFrames').textContent = state.params.durationFrames + ' 帧';
  }

  // ---------- adjust ----------
  var liveR = null;
  function renderCue(d) {
    if (d && shakeUI && shakeUI.refreshClock) shakeUI.refreshClock(d);
    var node = $('cutCue'), q = d && d.cue, a = d && d.stills, s = [];
    if (q) {
      if (q.startFrame) s.push('时间线 ' + (q.startFrame + q.peak) + (q.drop ? ' DF' : ''));
      s.push(q.cut === null ? '指针 ' + q.anchor : '切口 ' + q.cut);
      if (typeof q.beat === 'number') s.push('拍 ' + q.beat);
      s.push('峰 ' + q.peak);
      if (q.under) s.push('切口上方有其他画面');
    }
    if (d && d.engine === 'live') {
      s.push(d.picture === 'sequence' ? (d.dataState === 'ready' ? '丝滑' : '分析未完成') : '普通');
      if (d.picture === 'sequence' && d.dataState === 'ready' && a && a.reused) s.push('复用已校验分析');
      if (a && !d.adapter && a.running) s.push(a.keepsMotion ? '保留原运动' : (a.captured ? '双侧连续 · 实拍序列' : (a.inside ? '双侧镜内变速' : '双侧连续')));
      if (a && a.singleReference) s.push('跟随原片');
      if (d.adapter && !d.adapter.pair) {
        s.push(d.adapter.input === 'clips' ? '跟随原剪辑' : (d.adapter.input === 'sequence' ? '逐帧输入' : '定格参考 · 丝滑可逐帧取图'));
      }
      if (d.adapter && d.adapter.pair && d.adapter.input === 'pairClips') s.push('双侧镜内变速');
      else if ((a && !d.adapter && a.heldPair) || (d.adapter && d.adapter.pair)) s.push('对侧使用定格');
    }
    node.hidden = !s.length; node.textContent = s.join('  ·  ');
    node.title = '时间线指峰值在 AE 的帧号。切口、指针、拍和峰均从合成起点 0 开始。镜内变速仅在转场内放慢前镜、加速后镜，保留原始剪辑。';
  }
  var mirrorTicket = 0, shownPeak = false, readingPeak = false, decodingPeak = false;
  var followPeak = null, peakModule = null, followTimer = null;
  function editIdentity() {
    var b=state.bound;
    return b?JSON.stringify([hostSession(),state.projectKey,b.compId,b.targetId,b.instanceUid||'',b.preset||b.fx||'']):'';
  }
  function requireEdit(id) {
    if(!id||editIdentity()!==id || state.locked || state.uncertain)throw Object.assign(Error('已换到其他实例，未执行刚才的操作。'),{code:'TARGET_CHANGED'});
  }
  window.DoveStudioState=function(){
    var b=state.bound,fd=state.frameDuration||1/(state.fps||30);
    return {session:hostSession(),projectKey:state.projectKey||'',revision:state.revision,frameDuration:fd,frameCount:state.frameCount,
      displayProfile:state.viewport&&state.viewport.displayProfile,compId:state.compId,compName:state.compName,selection:state.selection,frame:state.compId?Math.round(state.time/fd):null,
      cutA:state.cut&&state.cut.aName,cutB:state.cut&&state.cut.bName,headName:state.head&&state.head.name,outside:!!state.outside,
      fps:state.fps,origin:state.origin&&state.origin.startFrame,cut:state.cut&&state.cut.aName?Math.round(state.cut.time/fd):null,
      scope:settings.scope,stack:settings.stack,silk:settings.enhanced,motion:settings.motion,beat:settings.beat,audioSource:settings.audioSource,
      busy:!!(op||state.inflight||timers.armed||state.pendingCommit||state.holding||state.envelopeBusy),locked:state.locked,uncertain:state.uncertain,editing:!!state.editing,
      bound:b&&{sig:b.sig||'',targetId:b.targetId,uid:b.instanceUid||'',preset:b.preset,name:b.name,scope:b.scope,picture:b.picture,dataState:b.dataState,
        cue:b.cue,compId:b.compId,fps:b.fps,window:b.window,engine:b.engine,fx:b.fx,roto:!!b.roto,aName:b.aName,bName:b.bName,active:b.active}};
  };
  function hostSession() {
    var tr = window.DoveTransport;
    return tr && tr.session ? tr.session() : '';
  }
  function startProof(){
    var b=state.bound;
    if(!window.DoveRawView||!b||!b.instanceUid||b.mode==='rotobase'||state.page!=='adjust'||followPeak)return;
    followPeak={id:b.targetId,comp:b.compId,uid:b.instanceUid,session:hostSession(),step:0};
    clearPeak(true);
    if(!op)queueProof();
  }
  function rememberBefore(req,mine){
    if(!window.DoveRawView||!state.viewport||!mine||!state.connected)return Promise.resolve();
    mark(mine,'before request');
    return window.DoveRawView.capture(req,state.viewport,function(){return mine.stop||mine!==op;}).then(function(group){
      mine.before=group;mark(mine,'before read',group&&{frames:group.files.length,grid:group.grid,exact:group.exact});
    },function(e){
      if(e && /^(PREVIEW_IO|PREVIEW_LIMIT)$/.test(e.code)){
        mine.beforeMissing=true;mark(mine,'before unavailable',{reason:e.code});return;
      }
      throw e;
    });
  }
  if(window.DoveRawView) window.DoveRawView.init({request:request,signature:function(){return state.bound&&state.bound.sig;},
    matches:function(q){return proofHere()&&shownPeak&&!readingPeak&&!decodingPeak&&state.bound.targetId===q.targetId;}});
  function proofHere() {
    var s=followPeak, b=state.bound;
    return !!(s && b && b.targetId===s.id && b.compId===s.comp && (b.instanceUid||'')===s.uid &&
      hostSession()===s.session && state.page==='adjust' && state.moduleActive!==false &&
      !state.locked && !state.uncertain && state.connected);
  }
  function zoomProof(on) {
    var img=$('peakFrame'), pane=img && img.parentElement;
    if (!pane) return;
    on=!!(on && shownPeak && !img.hidden);
    img.classList.toggle('enlarged',on);
    img.setAttribute('aria-expanded',String(on));
    pane.classList.toggle('is-zoomed',on);
  }
  function clearPeak(keep,trackingDraft) {
    if(!trackingDraft && window.DoveFlashMonitor)window.DoveFlashMonitor.clear();
    if(window.DoveStudioProof&&window.DoveStudioProof.forget)window.DoveStudioProof.forget();
    var button=$('viewPeak'), img=$('peakFrame');
    clearTimeout(followTimer); followTimer=null;
    mirrorTicket++; shownPeak=false; decodingPeak=false;
    if (keep!==true || !proofHere()) followPeak=null;
    drawProofNav(null);
    if (!button || !img) return;
    zoomProof(false); img.onload=img.onerror=null;
    var retained=!!(window.DoveRawView&&followPeak&&!img.hidden&&img.src&&img.naturalWidth);
    if(!retained){img.hidden=true; if(img.removeAttribute)img.removeAttribute('src');}
    var pane=img.parentElement;
    if (pane) {
      pane.classList.toggle('is-proof',!!followPeak);
      pane.classList.toggle('is-waiting',!!followPeak);
      if (!followPeak) pane.classList.remove('is-portrait');
    }
    button.setAttribute('aria-pressed',String(!!followPeak));
    button.textContent=PREVIEW ? '动画示意' : (followPeak ? (retained?'上一帧 · 更新中':'AE 取帧中…') : '示意  ·  看实帧');
    button.disabled=PREVIEW || (!followPeak && readingPeak);
    button.title=PREVIEW ? '在 AE 连接后可查看实帧' : '沿用合成预览分辨率，松开滑杆后更新峰值帧';
  }
  // Coalesce edits only for an explicitly requested proof. A confirmed
  // parameter commit never waits for image I/O or for a previous frame.
  function queueProof() {
    clearTimeout(followTimer);followTimer=null;
    if(!followPeak || shownPeak || decodingPeak) return;
    if(!proofHere()){clearPeak();return;}
    var ticket=mirrorTicket,rev=state.revision;
    followTimer=setTimeout(function(){
      followTimer=null;
      if(ticket!==mirrorTicket || rev!==state.revision || !followPeak)return;
      if(!proofHere() || op || state.envelopeBusy || state.holding){clearPeak();return;}
      if(readingPeak || state.editing || state.inflight || state.pendingCommit || timers.armed)return;
      previewBoundFrame(true);
    },0); // Graph already confirmed. One turn coalesces synchronous UI changes.
  }
  function drawProofNav(frame) {
    var nav=$('proofNav'), s=followPeak;
    if (!nav) return;
    nav.hidden=!s;
    if (!s) return;
    var prev=$('proofPrev'), home=$('proofHome'), next=$('proofNext');
    if (!frame) {prev.disabled=home.disabled=next.disabled=true;return;}
    s.step=frame.frame-frame.peak; s.min=frame.minFrame-frame.peak; s.max=frame.maxFrame-frame.peak;
    prev.disabled=s.step<=s.min; next.disabled=s.step>=s.max; home.disabled=s.step===0;
    home.textContent=s.step===0?'峰值':('峰'+(s.step<0?'前':'后')+' '+Math.abs(s.step)+' 帧');
    home.title=s.step===0?'当前在峰值':'回到峰值 · '+(frame.display-s.step);
    home.setAttribute('aria-label',home.textContent+(s.step?'，点此回到峰值':''));
    nav.setAttribute('data-frame',String(frame.frame));
    nav.setAttribute('data-peak',String(frame.peak));
  }
  function seekProof(delta, byKey) {
    var s=followPeak;
    if (!shownPeak || !proofHere() || readingPeak || decodingPeak || op || state.holding ||
        state.editing || state.inflight || state.pendingCommit || timers.armed || state.envelopeBusy) return;
    var step=delta===0 ? 0 : Math.max(s.min,Math.min(s.max,s.step+delta));
    if (s.step===step) return;
    s.step=step; s.userStep=step!==0;
    var magnify=byKey && $('peakFrame').classList.contains('enlarged');
    clearPeak(true);previewBoundFrame(true,byKey,magnify);
  }
  function previewBoundFrame(auto,byKey,magnify) {
    var manual=auto!==true;
    if (manual && (shownPeak || followPeak)) { clearPeak();kick();return; }
    if (PREVIEW || readingPeak || decodingPeak || !state.bound || op || state.locked || state.uncertain || state.envelopeBusy || state.holding) return;
    var button=$('viewPeak'), img=$('peakFrame'), b=state.bound, id=b.targetId, comp=b.compId;
    var ticket=++mirrorTicket, revision=state.revision, nodeFrame, token='', group='', frame, sig;
    if(manual)followPeak={id:id,comp:comp,uid:b.instanceUid||'',session:hostSession(),step:0};
    var requestedStep=followPeak.step;
    function current() {
      return proofHere() && state.bound.targetId===id && state.bound.compId===comp && state.revision===revision &&
        mirrorTicket===ticket && (!sig || sig===state.bound.sig);
    }
    button.disabled=manual; button.textContent=manual?'AE 正在取帧…':(window.DoveFlashMonitor && window.DoveFlashMonitor.info().visible?'快览 · 核对中':(!img.hidden?'上次实帧 · 更新中':'AE 取帧中…')); readingPeak=true;
    settled().then(function(){
      if(!current())throw cancelled();
      sig=state.bound.sig;
      if(!window.cep_node || !window.cep_node.require)throw Error('请从 AE 打开德芙面板。');
      nodeFrame=window.cep_node.require(window.DoveTransport.root()+'/js/frame-view.js');
      peakModule=nodeFrame;
      return nodeFrame.reserve();
    }).then(function(key){
      token=key.token;group=key.group;
      if(!current())throw cancelled();
      return request('previewPeak',{targetId:id,compId:comp,token:token,group:group,step:requestedStep,expectSig:sig});
    }).then(function(data){
      // Drain an already-rendered file for safe reclamation even when
      // the user has advanced. The paint step checks the ticket again.
      if(!data || data.targetId!==id || data.compId!==comp || data.token!==token || data.group!==group)
        throw Error('实帧与当前实例不匹配。');
      frame=data;
      return nodeFrame.read(token,{profile:data.displayProfile,expected:state.viewport&&state.viewport.displayProfile,current:current});
    }).then(function(picture){
      if(!current()){if(ticket===mirrorTicket)clearPeak();return;}
      if (![frame.frame,frame.minFrame,frame.maxFrame,frame.peak,frame.display].every(Number.isSafeInteger) ||
          frame.minFrame>frame.peak || frame.maxFrame<frame.peak ||
          frame.frame!==Math.max(frame.minFrame,Math.min(frame.maxFrame,frame.peak+requestedStep)))
        throw Error('实帧与所选时间不符，请重新查看。');
      decodingPeak=true;
      img.onload=function(){
        if(ticket!==mirrorTicket)return;
        if(!current()){clearPeak();return;}
        decodingPeak=false;button.disabled=PREVIEW;
        if(img.parentElement){
          img.parentElement.classList.add('is-proof');
          img.parentElement.classList.remove('is-waiting');
          img.parentElement.classList.toggle('is-portrait',picture.w<picture.h);
        }
        img.hidden=false;shownPeak=true;button.setAttribute('aria-pressed','true');
        button.textContent='实帧 '+frame.display+'\n返回示意';
          drawProofNav(frame);
          var confirmed=window.DoveStudioProof && window.DoveStudioProof.confirm && window.DoveStudioProof.confirm(frame,revision,sig,picture);
          if(window.DoveFlashMonitor){
            var live=state.bound;
            if(confirmed && live && live.flashPreview===true && live.envelope && (live.envelope.state==='linked'||live.envelope.constant) && !magnify)
              window.DoveFlashMonitor.prime(frame,picture,state.params);
            else window.DoveFlashMonitor.clear();
          }
          if (magnify) zoomProof(true);
          if (byKey && img.focus) img.focus({preventScroll:true});
        img.alt='AE 第 '+frame.display+' 帧'+(frame.active?'':'，效果已停用');
        button.title=picture.w+' × '+picture.h+' · 合成相对帧 '+frame.frame+(frame.active?'':' · 效果已停用')+' · 双击画面放大';
        if(picture.display&&picture.display.note){
          button.title+=' · '+picture.display.note;
          img.alt+='，'+picture.display.note;
        }
      };
      img.onerror=function(){if(ticket!==mirrorTicket)return;clearPeak();showError('AE 实帧无法解码。','PREVIEW_IO');};
      img.src=picture.src;
    }).catch(function(err){
      if(ticket===mirrorTicket){clearPeak();if(err.code!=='CANCELLED')failed(err);}
    }).then(function(){
      readingPeak=false;button.disabled=PREVIEW || decodingPeak;
      if(nodeFrame && token)nodeFrame.release(token).catch(function(){});
      if(ticket!==mirrorTicket && followPeak)queueProof();
    });
  }
  function renderBound() {
    clearPeak(!!(proofHere() && followPeak.uid));
    if(followPeak)queueProof();else startProof();
    var has = !!(state.bound && state.params);
    renderCue(state.bound);
    $('adjustEmpty').hidden = has; $('adjustBody').hidden = !has;
    if (state.moduleActive !== false) document.querySelector('.nav[data-page="adjust"]').classList.toggle('has-dot', has);
    closePicker(); renderChip(); renderQuickbar(); markCurrent();
    if (!has) { retireRows(); drawCurveEditor(); renderCurveGrid(); return; }
    $('liveTitle').textContent = (isFx() ? '+ ' : '') + shortName(state.bound.name);
    $('toggleBtn').classList.toggle('is-off', !state.bound.active);
    $('adaptBtn').hidden = isFx() || isRoto() || isBase();
    $('refreshBtn').hidden = state.bound.mode !== 'bridge';
    $('removeBtn').title = isFx() ? '删除这一层叠加' : isRoto() ? '删除这个 Roto 转场' : isBase() ? '删除底层' : '删除这个转场';
    $('track').hidden = isRoto() || isBase();
    renderStale(); renderLayers();
    if (!liveR && V.supported()) try { liveR = new V.Renderer(640, 360); } catch (e) { liveR = null; }
    renderGroups(); renderTrack(); drawCurveEditor(); renderCurveGrid(); kick();
  }
  function renderStale() {
    var b = state.bound, stale = !!(b && b.state === 'stale');
    $('staleBar').hidden = !stale;
    if (stale) { $('staleText').textContent = b.reason || '镜头有变动'; $('reattachBtn').textContent = isFx() ? '修复' : isRoto() ? '重新计算' : (b.code === 'LEGACY' ? '升级' : '刷新'); }
  }
  // Every Dove layer over this moment, top first: the order AE applies them in. Click one to edit it.
  function renderLayers() {
    var box = $('layers'), list = (state.bound && state.bound.stack) || [];
    box.textContent = ''; box.hidden = list.length < 2;
    if (box.hidden) return;
    box.appendChild(el('span', 'layers-label', '图层 · 上→下'));
    list.forEach(function (l) {
      var b = el('button', 'layer-chip' + (l.id === state.bound.targetId ? ' is-current' : '') + (l.active ? '' : ' is-off'), l.kind === 'fx' ? '+ ' + fxName(l.type) : l.kind === 'rotobase' ? '前镜头底层' : shortName(l.name));
      b.title = l.kind === 'fx' ? '叠加层 · ' + shortName(l.name) : l.kind === 'roto' ? 'Roto 转场 · ' + shortName(l.name) : l.kind === 'rotobase' ? 'Roto 底层：前镜头的副本，上面的 Roto 层删完后自动删除' : '转场 · ' + shortName(l.name);
      b.addEventListener('click', function () {
        if (l.id === state.bound.targetId) return;
        settled().then(function () { return request('select', {targetId:l.id, compId:state.bound.compId}); }).then(bind).catch(failed);
      });
      box.appendChild(b);
    });
  }
  function changed(commitNow,key) {
    // A side-only adjustment can produce identical pixels at the peak.
    // Follow the side currently being edited, including numeric input.
    if (followPeak && proofHere() && state.bound.preset==='bright' && !followPeak.userStep) {
      if (key==='inLight'||key==='outLight') followPeak.step=key==='inLight'?-1:1;
      else if (key==='master') followPeak.step=0;
    }
    var drafting=!!(window.DoveFlashMonitor && !commitNow && state.editing && followPeak && followPeak.step===0 && proofHere() &&
      state.bound.flashPreview===true && /^(master|flash|bloom)$/.test(key));
    if (shownPeak || readingPeak || decodingPeak || followPeak) clearPeak(true,drafting);
    state.revision++;
    if(drafting)window.DoveFlashMonitor.change(key,state.params);
    renderTrack(); renderQuickbar(); drawCurveEditor(); kick();
    if (commitNow) commit();
  }
  // A released gesture is immutable even while an earlier AE edit is still
  // awaiting its receipt. Drag moves never enter this queue.
  var gestures=[], sendingGesture=null;
  function discardGestures() {
    gestures.length=0;
    state.pendingCommit=false;
    timers.armed=false;
    clearTimeout(timers.commit);
  }
  function commit(released) {
    if(window.DoveFlashMonitor && !state.editing)window.DoveFlashMonitor.release();
    if (!state.bound || !state.params || state.locked || state.uncertain) return;
    if (refreshBright) refreshBright();
    if (state.holding && state.bound.targetId===state.holding) {state.heldCommit=true;sync('busy');return;}
    var key=editIdentity(), previous=gestures.length?gestures[gestures.length-1]:sendingGesture;
    var prior=previous && previous.identity===key?previous.params:state.bound.params;
    // AE reads this slider back as float32. Returning the thumb or
    // typing the same value must keep the original and avoid empty undo.
    if(prior && typeof prior.master==='number' && typeof state.params.master==='number' &&
       prior.master!==0 && state.params.master!==0 && typeof Math.fround==='function' &&
       Math.fround(prior.master)===Math.fround(state.params.master)) state.params.master=prior.master;
    if(window.DoveHeritage&&window.DoveHeritage.prepareEdit)window.DoveHeritage.prepareEdit(state.params,prior);
    var changedKeys=Object.keys(state.params).filter(function(k){
      return !prior || JSON.stringify(prior[k])!==JSON.stringify(state.params[k]);
    });
    if (!changedKeys.length) {if(!state.inflight && !gestures.length){sync('ok');queueProof();}return;}
    if (gestures.length>=128) {
      if(prior)adopt(prior);
      renderGroups();
      showError('AE 已有 128 次调节待确认，请等它写完后再调。','EDIT_QUEUE_FULL');return;
    }
    gestures.push({identity:key,revision:state.revision,params:clone(state.params),keys:changedKeys});
    state.pendingCommit=true;
    if (!timers.armed && !state.inflight) {
      timers.armed=true;
      timers.commit=setTimeout(doCommit,0);
    }
  }
  function settled() {
    if (timers.armed) {clearTimeout(timers.commit);doCommit();}
    return new Promise(function(resolve){
      (function wait(){ if(state.inflight || gestures.length || state.pendingCommit || timers.armed)setTimeout(wait,12);else resolve(); })();
    });
  }
  function nextGesture(){
    state.pendingCommit=gestures.length>0;
    if(state.pendingCommit)doCommit();
    else if(followPeak)queueProof();
  }
  // A plan rejected before dispatch, or a host edit that was rolled back,
  // must not leave its draft looking like an applied setting. Keep the
  // current physical gesture separate from the failed batch. Text composition
  // is in the DOM until blur; leave that node alone while it is focused.
  function restoreConfirmed(target, identity) {
    if (!target || !target.params || state.bound!==target || identity!==editIdentity() || !state.params) return;
    var held = rangeOwner && rangeOwner.rebase && rangeOwner.rebase(target.params);
    var params=state.params, k;
    for(k in params)if(Object.prototype.hasOwnProperty.call(params,k) && !Object.prototype.hasOwnProperty.call(target.params,k))delete params[k];
    adopt(target.params);
    if(held)params[held.key]=held.value;
    state.revision++;
    confirmGuides(target.params, true);
    if(followPeak)clearPeak(true);
    renderGroups();renderTrack();renderQuickbar();drawCurveEditor();markCurrent();kick();
  }
  function doCommit() {
    timers.armed=false;
    if(state.inflight){state.pendingCommit=gestures.length>0;return;}
    if(!state.bound || !state.params || state.locked || state.uncertain){discardGestures();return;}
    var gesture=gestures.shift();state.pendingCommit=gestures.length>0;
    if(!gesture)return;
    var sentFor=gesture.identity;
    if(!sentFor || sentFor!==editIdentity()){
      discardGestures();sync('err');toast('正在调节的实例已变化，未发送后续操作。','warn',3400);return;
    }
    var target=state.bound,rev=gesture.revision,sent=clone(gesture.params),longer=false,k;
    if(target.mode==='roto' && target.params && sent.durationFrames!==target.params.durationFrames){nextGesture();return;}
    if(target.mode==='bridge' && target.params) {
      sent={};
      for (var n=0;n<gesture.keys.length;n++) {
        k=gesture.keys[n];
        if(k!=='levelsLow' && k!=='levelsHigh' && JSON.stringify(gesture.params[k])!==JSON.stringify(target.params[k]))sent[k]=clone(gesture.params[k]);
      }
      if(!Object.keys(sent).length){sync('ok');nextGesture();return;}
      if (window.DoveHeritage && window.DoveHeritage.guidePatch) window.DoveHeritage.guidePatch(target,sent);
    }
    if (target.engine === 'live' && Object.prototype.hasOwnProperty.call(sent, 'master') && (!target.envelope || (target.envelope.state !== 'linked' && !target.envelope.constant))) {   // 3.3 (S3; R2b: a constant M takes master)
      discardGestures(); restoreConfirmed(target,sentFor); showError('当前为自定义曲线或主包络不可用。恢复比例联动后才能修改主强度。', 'CUSTOM_CURVE'); return;
    }
    sendingGesture=gesture;state.inflight = true; sync('busy');
    request('update', {targetId:target.targetId, compId:target.compId, intentRevision:rev, params:sent, expectSig:target.sig || ''}).then(function (data) {
      // the reply must belong to the transition it was sent for (the user may have switched meanwhile); the host may have
      // rebuilt that transition under a new id, which is the one case where a different targetId is adopted
      if (!state.bound || sentFor!==editIdentity() || data.compId !== state.bound.compId || state.bound.targetId !== target.targetId || (data.targetId===target.targetId && data.instanceUid && target.instanceUid && data.instanceUid!==target.instanceUid)) return;
      var replaced = data.targetId !== target.targetId;
      if(replaced)discardGestures();
      state.bound = data;
      if (rev === state.revision) { adopt(data.params); confirmGuides(data.params, false); renderTrack(); if (target.similarityMode !== data.similarityMode) renderGroups(); }
      sync('ok'); renderQuickbar(); renderStale(); markCurrent();
      $('liveTitle').textContent = (isFx() ? '+ ' : '') + shortName(data.name);
      renderCue(data);
      $('toggleBtn').classList.toggle('is-off', !data.active);
      if (replaced) toast('镜头有变动，已重新衔接', 'ok');
      ensureDepth(data);
    }).catch(function (err) {
      // 2.8.2: a transition made longer than the frames it has renders its window again (the edits go with it)
      if (err && !err.unknownOutcome && !err.partialMutation && (!target.envelope || target.envelope.state === 'linked' || target.envelope.constant) && err.code === 'NEEDS_FRAMES' && target.mode === 'bridge') { longer = true; return; }
      if (sentFor!==editIdentity() || state.bound!==target) {
        if (err && (err.unknownOutcome || err.partialMutation)) failed(err);
        return;
      }
      discardGestures();
      if (err && !err.unknownOutcome && !err.partialMutation) restoreConfirmed(target,sentFor);
      else if (followPeak) clearPeak();
      sync('err'); failed(err);
    }).then(function () {
      sendingGesture=null;state.inflight = false;
      if (longer && state.bound && state.bound.targetId === target.targetId) { lengthen(); return; }
      if (longer) toast('刚才拉长的转场需要重新渲染画面：回到它的调节页点「刷新」', 'warn', 4200);   // another one is bound now
      nextGesture();
    });
  }
  // 深度图引导 on a live transition that has no depth picture yet: the panel's Node computes it once (Depth Anything in the
  // bundled Node), then the layer takes it. Until then the depth part weighs nothing (2.8.3).
  // 2.8.5 (F11, Codex's review): the layer keeps the depth picture's state (pending / failed with its reason / ready), so a
  // panel that binds it again (another layer selected and back, the project reopened) goes on with a pending one, once per
  // set of stills, and shows a failed one with its reason and 重试 instead of a raised slider that silently does nothing.
  var depthBusy = {}, depthTried = {};
  // 2.8.5 (review R2/R8): the panel's own follow-up write to a layer (the depth picture, a depth failure) waits for the
  // user's commits and holds the line while it runs, with the signature the last reply gave (the bound layer's, else the
  // one it was asked for): it never makes the next commit look like an undo in AE, and it never lands on another layer.
  function ownWrite(id, compId, payload, sig0) {
    return settled().then(function () {
      state.inflight = true;
      var sig = state.bound && state.bound.targetId === id ? state.bound.sig : sig0;
      function release() { state.inflight = false; if (state.pendingCommit) { state.pendingCommit = false; doCommit(); } }
      return request('update', Object.assign({targetId:id, compId:compId, params:{}, expectSig:sig || ''}, payload)).then(function (fresh) {
        if (fresh && state.bound && state.bound.targetId === id) state.bound.sig = fresh.sig;
        release(); return fresh;
      }, function (e) { release(); throw e; });
    });
  }
  function depthStatus(data) {
    if (!data || data.engine !== 'live' || !data.stills || !(data.params && data.params.mapDepth > 0) || data.stills.hasDepth) return null;
    if (depthUnsupported()) return {text:'深度图要 macOS 14 或更新版本：这台 Mac 上这一项不起作用。'};
    if (depthBusy[data.targetId]) return {text:'深度图正在计算，算好前这一项不起作用…'};
    if (data.stills.depthState === 'failed') return {text:'深度图没算出来：' + (data.stills.depthReason || '原因未知') + '。这一项现在不起作用。', retry:true};
    return {text:'深度图还没算好，这一项暂时不起作用。', retry:true};
  }
  function ensureDepth(data, how) {
    if (PREVIEW || !data || data.engine !== 'live' || !data.stills || data.stills.hasDepth || !(data.params && data.params.mapDepth > 0) || depthBusy[data.targetId]) return;
    if (depthUnsupported()) return;
    var tried = data.targetId + '|' + data.stills.dir;
    if (!(how && how.retry) && (data.stills.depthState === 'failed' || depthTried[tried])) return;   // said already: 重试 starts it again
    depthTried[tried] = true;
    var id = data.targetId, compId = data.compId;
    depthBusy[id] = true;
    toast('正在计算深度图（第一次会慢一些）…', 'ok', 2600);
    Promise.resolve().then(function () { return depthFor(data.stills.dir); })
      .then(function () {
        return ownWrite(id, compId, {depth:true}, data.sig).then(null, function (e) {
          toast('深度图算好了，这次没能放进转场（' + (e && e.message ? e.message : e) + '）：下次调整时再放', 'warn', 5200); return null;
        });
      }, function (e) {
        // recorded on the layer: after a reopen it reads failed with this reason, not pending forever
        var why = String((e && e.message) || e).slice(0, 300);
        ownWrite(id, compId, {depthFailed:why}, data.sig).then(function (fresh) { if (state.bound && state.bound.targetId === id) { state.bound = fresh; renderGroups(); } }, function () {});
        throw e;
      })
      .then(function (fresh) {
        if (!fresh) return;
        if (!(fresh.stills && fresh.stills.hasDepth)) { toast('深度图算好了，但转场没能用上它（转场的文件夹可能被删了）：点「刷新」后再试', 'warn', 6000); return; }
        if (state.bound && state.bound.targetId === id) {
          state.bound = fresh;
          if (state.params && fresh.params) { state.params.levelsLow = fresh.params.levelsLow; state.params.levelsHigh = fresh.params.levelsHigh; }
          renderQuickbar();
        }
        toast('深度图已加入转场图', 'ok', 2400);
      })
      .catch(function (e) { toast('深度图没算出来：' + (e && e.message ? e.message : e) + '（调节页的深度图引导旁边可以重试）', 'warn', 6000); })
      .then(function () { delete depthBusy[id]; if (state.bound && state.bound.targetId === id) renderGroups(); });
  }
  // Takes AE's cleaned values into the same object: controls drawn earlier keep editing the live params.
  function adopt(fresh) { var k; for (k in fresh) if (Object.prototype.hasOwnProperty.call(fresh, k)) state.params[k] = clone(fresh[k]); }
  function sync(kind) { var s = $('sync'); s.className = 'sync is-' + kind; clearTimeout(timers.sync); if (kind === 'ok') timers.sync = setTimeout(function () { s.className = 'sync'; }, 1200); }

  // timeline strip: drag the ends to change the length, the gold marker to move the cut inside it
  function frames() { return window.DoveParameter.frameCounts(state.params, state.bound); }
  function limits() { var d = defOf('durationFrames'), k = defOf('peak'); return {nMin:d.min, nMax:Math.min(d.max, 2400), pMin:k.min, pMax:k.max}; }
  // The picture ruler and the handles both span [first, last + 1). The
  // gold line is the start of the peak frame, including on even windows.
  function trackScale(f) {
    var width = $('track').clientWidth || 300;
    var unit = Math.max(0.01, Math.min(16, (width - 24) / Math.max(12, f.n + 2)));
    return {unit:unit, left:(width - f.n * unit) / 2};
  }
  function trackPositions(f, kind) {
    var lim = limits(), scale = Math.pow(10, defOf('peak').digits || 0), list = [];
    var center = kind === 'C', left = kind === 'L';
    // Keep the opposite side fixed. Some long windows cannot represent
    // every individual frame at the preset's percentage precision. Expose
    // only legal positions, preserving even a noncanonical starting value.
    for (var i = center ? 1 : lim.nMin; i <= (center ? f.n - 2 : lim.nMax); i++) {
      var n = center ? f.n : i;
      var pre = center ? i : (left ? n - 1 - f.post : f.pre);
      if (pre < 1 || pre > n - 2) continue;
      var delta = center ? pre - f.pre : (left ? f.n - n : n - f.n);
      if (!delta) continue;
      var peak = clamp(Math.round(100 * scale * pre / (n - 1)) / scale, lim.pMin, lim.pMax);
      if (clamp(Math.round((n - 1) * peak / 100), 1, n - 2) !== pre) continue;
      list.push({delta:delta,n:n,peak:peak});
    }
    list.push({delta:0,n:state.params.durationFrames,peak:state.params.peak});
    return list.sort(function(a,b) { return a.delta - b.delta; });
  }
  var trackStamp = '';
  function renderTrack() {
    if (!state.params) return;
    if (isRoto() || isBase()) {
      var w = state.bound.window, n = Math.round((w[1] - w[0]) * state.bound.fps) + 1;
      $('legendPre').textContent = state.bound.roto && state.bound.roto.mode === 'overlap' ? '镜头重叠' : '切点前后';
      $('legendTotal').textContent = n + ' 帧 · ' + round(n / state.bound.fps, 2) + ' 秒'; $('legendPost').textContent = '在时间线上调整';
      return;
    }
    var f = frames(), axis = trackScale(f), left = axis.left, right = left + f.n * axis.unit;
    $('trackSpan').style.left = left + 'px'; $('trackSpan').style.width = (right - left) + 'px';
    $('trackSpan').style.setProperty('--peak-position',(100 * f.pre / f.n) + '%');
    $('trackL').style.left = left + 'px'; $('trackR').style.left = right + 'px';
    $('trackCut').style.left = (left + f.pre * axis.unit) + 'px';
    var fps = state.bound ? state.bound.fps : 30, b = state.bound;
    var cue = b && b.cue, k = cue && typeof cue.cut==='number' ? cue.cut-cue.peak : 0;
    $('legendPre').textContent = '峰前 ' + f.pre + ' 帧'; $('legendPost').textContent = '峰后 ' + f.post + ' 帧';
    $('legendTotal').textContent = f.n + ' 帧 · ' + round(f.n / fps, 2) + ' 秒';
    $('legendTotal').title = k ? '切口在效果峰'+(k<0?'前 ':'后 ')+Math.abs(k)+' 帧' : '';
    if (!defOf('durationFrames') || !defOf('peak')) return;
    var stamp = [f.n,f.pre,f.post,b && b.preset,b && b.targetId].join('/');
    if (stamp === trackStamp) return;
    trackStamp = stamp;
    function describe(id, kind, value, text) {
      var item = $(id), choices = trackPositions(f,kind);
      item.setAttribute('aria-valuemin',String(value + choices[0].delta));
      item.setAttribute('aria-valuemax',String(value + choices[choices.length-1].delta));
      item.setAttribute('aria-valuenow',String(value));
      item.setAttribute('aria-valuetext',text);
    }
    describe('trackL','L',-f.pre,'峰前 ' + f.pre + ' 帧');
    describe('trackR','R',f.post,'峰后 ' + f.post + ' 帧');
    describe('trackCut','C',f.pre,'窗口内第 ' + (f.pre+1) + ' 帧，共 ' + f.n + ' 帧');
  }
  function initTrack() {
    var owner = null, candidate = null;
    function allowed() {
      return state.params && state.bound && state.page === 'adjust' && state.moduleActive !== false &&
        !isRoto() && !isBase() && defOf('durationFrames') && defOf('peak') &&
        !state.locked && !state.uncertain && !state.applying && !op && !state.holding && !state.envelopeBusy;
    }
    function current(g) {
      return g && g.model === state.params && g.identity === editIdentity() && allowed();
    }
    function begin(item, kind, event, keyboard) {
      if (owner || !allowed()) return;
      if (item.focus) item.focus({preventScroll:true});
      if (state.editing || state.inflight || timers.armed || state.pendingCommit) {
        if (window.DoveStudio) window.DoveStudio.note('正在确认上一处调节，请稍后再改时间。');
        return;
      }
      var f = frames(), list = trackPositions(f,kind), center = 0;
      while (list[center].delta < 0) center++;
      owner = {item:item,model:state.params,identity:editIdentity(),list:list,zero:center,index:center,
        unit:trackScale(f).unit,x:event.clientX,dx:0,keyboard:keyboard,
        pointer:candidate && candidate.item === item ? candidate.id : null};
      candidate = null;
      state.editing = true;
      if (!keyboard) document.body.classList.add('is-dragging');
    }
    function update(g, pos) {
      if (!current(g)) { finish(true); return; }
      if (g.index === pos) return;
      g.index = pos;
      g.model.durationFrames = g.list[pos].n; g.model.peak = g.list[pos].peak;
      changed(false,'peak');
    }
    function finish(abort) {
      var g = owner;
      if (!g) return;
      owner = null;
      g.item.classList.remove('fine-motion');
      document.body.classList.remove('is-dragging');
      if (g.model !== state.params) return;
      state.editing = false;
      finishDeferredGroups();
      if (abort || !current(g)) {
        if (g.index !== g.zero && g.identity === editIdentity()) {
          g.model.durationFrames = g.list[g.zero].n; g.model.peak = g.list[g.zero].peak;
          changed(false,'peak');
        }
        queueProof(); return;
      }
      if (g.index === g.zero) { queueProof(); return; }
      commit(true);
    }
    function move(e) {
      var g = owner;
      if (!g || g.keyboard) return;
      if (e.buttons === 0) { finish(false); return; }
      g.item.classList.toggle('fine-motion',!!e.shiftKey);
      g.dx += (e.clientX - g.x) * (e.shiftKey ? 0.1 : 1); g.x = e.clientX;
      var delta = g.dx / g.unit, pos = g.index;
      while (pos > 0 && delta < (g.list[pos].delta + g.list[pos-1].delta)/2) pos--;
      while (pos+1 < g.list.length && delta > (g.list[pos].delta + g.list[pos+1].delta)/2) pos++;
      update(g,pos);
    }
    function handle(id, kind, name) {
      var item = $(id);
      item.tabIndex = 0;
      item.setAttribute('role','slider'); item.setAttribute('aria-label',name);
      item.setAttribute('aria-orientation','horizontal');
      item.title = name + '。拖动或用方向键调整，Shift 拖动细调，Esc 取消。';
      item.addEventListener('pointerdown',function (e) {
        if (e.button === 0 && e.isPrimary !== false) candidate = {item:item,id:e.pointerId};
      });
      item.addEventListener('mousedown',function (e) {
        if (e.button !== 0) return;
        e.preventDefault(); begin(item,kind,e,false);
      });
      item.addEventListener('keydown',function (e) {
        if (e.isComposing || e.keyCode === 229 || e.metaKey || e.altKey || e.ctrlKey ||
            !/^(ArrowLeft|ArrowRight|ArrowDown|ArrowUp|PageUp|PageDown|Home|End)$/.test(e.key)) return;
        e.preventDefault();
        if (!owner) begin(item,kind,e,true);
        var g = owner;
        if (!g || !g.keyboard || g.item !== item) return;
        var step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1,PageUp:5,PageDown:-5,
          Home:-g.list.length,End:g.list.length}[e.key];
        update(g,clamp(g.index+step,0,g.list.length-1));
      });
      item.addEventListener('keyup',function (e) {
        if (owner && owner.keyboard && owner.item === item && /^(Arrow|Page|Home|End)/.test(e.key)) finish(false);
      });
      item.addEventListener('blur',function () { if (owner && owner.item === item) finish(true); });
    }
    handle('trackL','L','窗口起点'); handle('trackCut','C','调整峰在窗口内的位置，保持时间线峰值不动');
    handle('trackR','R','窗口终点');
    if ($('track').insertBefore) $('track').insertBefore($('trackCut'),$('trackR'));
    if (window.ResizeObserver) new window.ResizeObserver(function (entries) {
      if (entries[0].contentRect.width > 0) renderTrack();
    }).observe($('track'));
    document.addEventListener('mousemove',move,true);
    document.addEventListener('mouseup',function (e) {
      if (owner && !owner.keyboard && e.button === 0) finish(false);
    },true);
    function release(e) {
      if (candidate && candidate.id === e.pointerId) candidate = null;
      if (owner && !owner.keyboard && owner.pointer === e.pointerId &&
          (e.type === 'pointercancel' || e.button === 0)) finish(e.type === 'pointercancel');
    }
    document.addEventListener('pointerup',release,true);
    document.addEventListener('pointercancel',release,true);
    document.addEventListener('keydown',function (e) {
      if (owner && e.key === 'Escape' && !e.isComposing) { e.preventDefault(); finish(true); }
    },true);
    window.addEventListener('blur',function () { finish(true); });
    document.addEventListener('visibilitychange',function () { if (document.hidden) finish(true); });
  }

  // A range may release without a change event, including a round trip
  // to the starting value. Keep one owner and stop blocking AE selection.
  var rangeOwner = null, rangePointer = null, rangeCandidate = null;
  var rowGeneration = 0, groupOwner = null, deferredGroups = false, refreshBright = null;
  function retireRows() {
    rowGeneration++;
    groupOwner = rangeCandidate = rangeOwner = rangePointer = refreshBright = null;
    deferredGroups = state.editing = false;
  }
  function finishDeferredGroups() {
    if (!deferredGroups) return;
    var epoch = rowGeneration;
    setTimeout(function () {
      if (epoch === rowGeneration && deferredGroups && !state.editing) renderGroups();
    }, 0);
  }
  function releaseRange(event) {
    if (event && event.type === 'mouseup' && event.button !== 0) return;
    rangeCandidate = null;
    var end = rangeOwner;
    if (end && !(event && event.type==='mouseup' && end.heldByKey && end.heldByKey())) end();
  }
  function endRangePointer(event) {
    if (rangeCandidate && rangeCandidate.id === event.pointerId) rangeCandidate = null;
    if (rangePointer == null || event.pointerId !== rangePointer ||
        (event.type === 'pointerup' && event.button !== 0)) return;
    releaseRange();
  }
  document.addEventListener('pointerup', endRangePointer, true);
  document.addEventListener('pointercancel', endRangePointer, true);
  document.addEventListener('mouseup', releaseRange, true);
  window.addEventListener('blur', releaseRange);
  function slider(key, label) {
    var d = defOf(key), row = el('div', 'row'), lab = el('label', '', label || d.label), val = el('input', 'val'), range = el('input');
    row.setAttribute('data-param', key);
    var protectedPeak = isLive() && key === 'master' && (!state.bound.envelope || (state.bound.envelope.state !== 'linked' && !state.bound.envelope.constant));   // (R2b, R1b review 4.2: a constant M follows the slider)
    if (key === 'mapSimilar' && state.bound && state.bound.similarityMode === 'relative') protectedPeak = true;
    val.disabled = protectedPeak; range.disabled = protectedPeak;
    range.type = 'range'; range.min = d.min; range.max = d.max; range.step = Math.pow(10, -d.digits);
    var builtFor = state.params, generation = rowGeneration;
    function currentRow() { return generation === rowGeneration && !!state.bound && builtFor === state.params; }
    function paint() {
      if (!currentRow()) return;
      var v = state.params[key];
      range.value = v; val.value = round(v, d.digits) + (UNITS[key] ? ' ' + UNITS[key] : '');
      if (marker) marker(v);
      range.style.setProperty('--fill', ((v - d.min) / (d.max - d.min) * 100) + '%');
    }
    function set(v, commitNow) { if (protectedPeak || !currentRow()) return; state.params[key] = clamp(round(Number(v), d.digits), d.min, d.max); paint(); changed(commitNow,key); }
    var press = null, dirty = false, cancelledKey = '';
    // Native range inputs fire change for every repeat. Keep one owner
    // from the first keydown to the matching release, like a pointer drag.
    range.addEventListener('keydown',function(e) {
      if(protectedPeak || !currentRow() || e.isComposing || e.keyCode===229 || e.altKey || e.ctrlKey || e.metaKey) return;
      if(e.key==='Escape' && press && press.keyboard && rangeOwner===finishRange) {
        e.preventDefault();e.stopPropagation();cancelledKey=press.keyboard;
        dirty=false;state.params[key]=press.value;paint();changed(false,key);finishRange();queueProof();return;
      }
      if(!/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End|PageUp|PageDown)$/.test(e.key))return;
      if(cancelledKey===e.key && e.repeat){e.preventDefault();return;}
      cancelledKey='';
      if(press || rangeOwner) {
        if(!press || !press.keyboard)e.preventDefault();
        else press.keyboard=e.key;
        return;
      }
      press={id:state.bound.targetId,comp:state.bound.compId,value:state.params[key],locked:editIdentity(),keyboard:e.key};
      rangeOwner=finishRange;rangePointer=null;state.editing=true;
    });
    range.addEventListener('keyup',function(e){
      if(cancelledKey===e.key)cancelledKey='';
      if(press && press.keyboard===e.key && rangeOwner===finishRange)finishRange();
    });
    function finishRange() {
      var start = press;
      if (rangeOwner === finishRange) { rangeOwner = null; rangePointer = null; state.editing = false; finishDeferredGroups(); }
      press = null;
      if (protectedPeak || !dirty || !currentRow()) return;
      dirty = false;
      if (!state.params || builtFor !== state.params || !state.bound ||
          (start && (start.locked!==editIdentity() || start.id !== state.bound.targetId || start.comp !== state.bound.compId || start.value === state.params[key]))) { queueProof(); return; }
      commit(true);
      if (row.after) row.after();
    }
    finishRange.heldByKey = function(){return !!(press && press.keyboard);};
    finishRange.rebase = function(confirmed) {
      if(!press || !currentRow() || press.locked!==editIdentity()) return null;
      var active=dirty && state.params[key]!==press.value;
      press.value=confirmed[key];
      return active ? {key:key,value:state.params[key]} : null;
    };
    // CEP can deliver change before the last input. Rebuilding the row then
    // drops its native thumb and the last move lands on a different node.
    // Only a primary pointer followed by a mouse press owns this transaction.
    // Keyboard edits, older hosts and a genuine loss of focus still finish.
    range.addEventListener('pointerdown', function (e) {
      if (currentRow() && !protectedPeak && e.isPrimary !== false && e.button === 0 && e.pointerId != null)
        rangeCandidate = {node:range, id:e.pointerId};
    });
    range.addEventListener('mousedown', function (e) {
      if (protectedPeak || e.button !== 0 || !currentRow()) return;
      var pointer = rangeCandidate && rangeCandidate.node === range ? rangeCandidate.id : null;
      releaseRange();
      if (!currentRow()) return;
      rangePointer = pointer;
      press = {id:state.bound.targetId, comp:state.bound.compId, value:state.params[key], locked:editIdentity()};
      rangeOwner = finishRange; state.editing = true;
    });
    range.addEventListener('input', function () {
      if (protectedPeak || !currentRow()) return;
      dirty = true; set(range.value, false);
    });
    range.addEventListener('change', function () {
      if (rangeOwner === finishRange && (rangePointer != null || press && press.keyboard)) return;
      finishRange();
    });
    range.addEventListener('dove-cancel',function(e){
      if(!press||!currentRow()||rangeOwner!==finishRange)return;
      e.preventDefault();dirty=false;state.params[key]=press.value;paint();changed(false,key);finishRange();queueProof();
    });
    range.addEventListener('blur', finishRange);
    var marker = window.DoveParameter.attach({spec:d, preset:state.bound ? P.find(state.bound.preset) : null,
      name:label || d.label, field:val, range:range, row:row, label:lab, get:function () { return builtFor[key]; },
      current:currentRow, set:set, paint:paint, editing:function (active) {
        if (!currentRow()) return;
        state.editing = active;
        if (!active) finishDeferredGroups();
      }});
    row.appendChild(lab); row.appendChild(val); row.appendChild(range); paint();
    row.paint = paint; row.range = range;   // the shake ball repaints its three rows while the handle is dragged
    return row;
  }
  // Group reset is one gesture on the current inspector. Only editable numeric
  // controls still owned by this group are eligible. No hidden defaults,
  // timing changes, keyframe rewrites or programmatic clicks on stale rows.
  window.DoveResetGroup = function (groupNode) {
    var host = $('groups'), b = state.bound;
    if (!b || !host || !groupNode || groupNode.parentNode !== host || !state.params ||
        groupOwner !== state.params || state.page !== 'adjust' || state.moduleActive === false ||
        state.locked || state.uncertain || state.applying || state.holding || state.envelopeBusy) return false;
    if (state.editing || state.inflight || timers.armed || state.pendingCommit) {
      toast('正在确认上一次调节，请稍后再复位。', 'warn', 1600); return false;
    }
    var changedKeys = [], preset = P.find(b.preset);
    Array.prototype.forEach.call(groupNode.querySelectorAll('.row.is-edited[data-param]'), function (row) {
      var key = row.dataset.param, d = defOf(key), reset, action = row.querySelector('.restore-param');
      if (!d || !action || action.disabled || !row.range || row.range.disabled || !row.getClientRects().length ||
          key === 'durationFrames' || key === 'peak' || !Object.prototype.hasOwnProperty.call(state.params, key)) return;
      reset = window.DoveParameter.fallback(d, preset);
      if (typeof reset !== 'number' || !isFinite(reset) || reset < d.min || reset > d.max || reset === state.params[key]) return;
      state.params[key] = reset;
      changedKeys.push(key);
    });
    if (!changedKeys.length) return false;
    changed(true, changedKeys.length === 1 ? changedKeys[0] : null);
    renderGroups(); redrawPickers();
    return true;
  };
  function seg(options, value, onPick, guideKey) {
    var s = el('div', 'seg small'), builtFor = state.params, generation = rowGeneration;
    if (guideKey) { s.setAttribute('data-guide', guideKey); s.setAttribute('role','group'); s.setAttribute('aria-label', options[0][1]); }
    options.forEach(function (o) {
      var b = el('button', o[0] === value ? 'is-active' : '', o[1]);
      b.setAttribute('data-v', String(o[0]));
      b.setAttribute('aria-pressed', o[0] === value ? 'true' : 'false');
      b.addEventListener('click', function () {
        if (s.isConnected === false) return;
        if (guideKey && (builtFor !== state.params || generation !== rowGeneration || !state.bound || state.locked || state.uncertain || builtFor[guideKey] === o[0])) return;
        onPick(o[0]);
        if (s.isConnected !== false) setSegActive(s, guideKey ? builtFor[guideKey] : o[0]);
      });
      s.appendChild(b);
    });
    return s;
  }
  function confirmGuides(fresh, restore) {
    var root = $('groups');
    if (!state.params || !fresh || !root || !root.querySelector) return;
    ['protectSubject','useMotion','edgeMode','finishHighlights'].forEach(function (key) {
      var s = root.querySelector('[data-guide="' + key + '"]');
      if (!s || typeof fresh[key] !== 'number') return;
      if (restore) state.params[key] = fresh[key];
      setSegActive(s, fresh[key]);
    });
  }
  function group(title, hint) {
    var g = el('div', 'group'), h = el('h2', '', title), body = el('div', 'body');
    if (hint) h.appendChild(el('small', '', hint));
    g.appendChild(h); g.appendChild(body); $('groups').appendChild(g); return body;
  }
  // Do not take a thumb or a partially typed number away when an async
  // dependency completes. A genuinely new binding invalidates every old row.
  function renderGroups() {
    if (state.editing && groupOwner && groupOwner === state.params) { deferredGroups = true; return; }
    retireRows();
    groupOwner = state.params;
    buildGroups();
    $('adjustBody').classList.remove('paired-controls');
    var host = $('groups'), b = state.bound;
    if (!b || !state.params || isBase() || isAdapter() || !host.querySelector || !host.insertBefore) return;
    // Move the actual controls, keeping one event path and one live value per property.
    var lead = {
      smart:'softness smooth',similar:'mapSimilar softness',bright:'mapLuma softness',dark:'mapLuma softness',
      color:'mapColor colorRange',edges:'mapEdges edgeGlow',mist:'blur softness',ink:'organic wriggle',
      portal:'winSize winZoom',slit:'winSize winHold',pip:'winSize winHold',supercar:'flow lensCA',
      burn:'edgeGlow edgeWidth',flash:'flash bloom',leak:'leak bloom',silhouette:'silhouette softness',
      liquid:'flow flowSize',wriggle:'wriggle flow',rgb:'rgb lensCA',slices:'sliceShift sliceCount',
      lens:'lensCA blur',glow:'glow bloom',match:'match matchScale',matchleak:'match leak'
    };
    var keys = lead[b.preset], body, top, source, row, target;
    if (!keys || isRoto() || isFx()) return;
    var list = ['master'].concat(keys.split(' '));
    if (b.preset === 'bright' && state.params.reflection === 1 && !state.params.reveal)
      list = ['master', 'inLight', 'outLight', 'softness'];
    list.forEach(function (k) {
      row = host.querySelector('[data-param="' + k + '"]'); if (!row) return;
      if (!body) {
        var preset = P.find(b.preset);
        body = group((preset ? preset.name : '转场') + ' · 常用', '双击恢复本卡值');
        top = body.parentElement; top.classList.add('focus-controls');
        $('adjustBody').classList.add('paired-controls');
        host.insertBefore(top,host.firstChild);
      }
      source = row.parentElement;
      body.appendChild(row);
      if (source && !source.children.length) {target = source.parentElement; if (target && target.classList.contains('group')) target.hidden = true;}
    });
    if (body && b.preset === 'similar' && b.similarityMode && !state.params.reveal) {
      var help=host.querySelector('[data-similarity-help]');
      if (help) body.appendChild(help);
    }
    if (body && b.preset === 'bright' && !state.params.reveal) brightButtons(body);
    if (body && b.preset === 'flash' && isLive() && typeof state.params.highlightSafe === 'number') flashButtons(body);
  }
  function legacySimilarity(body) {
    var b = state.bound;
    if (!b || !b.similarityMode || b.preset !== 'similar') return;
    var direct = b.similarityMode === 'direct', next = direct ? 'relative' : 'direct';
    var button = el('button','chip-btn',direct ? '恢复旧权重' : '开启独立调节');
    button.setAttribute('data-similarity', next);
    button.disabled = !!state.envelopeBusy;
    button.addEventListener('click',function () {
      if (PREVIEW || blocked() || state.envelopeBusy || !isLive()) return;
      function same() { return state.bound && state.bound.targetId === b.targetId && state.bound.compId === b.compId &&
          state.bound.similarityMode === b.similarityMode; }
      if (!same()) return;
      var ownsFlight = false;
      state.envelopeBusy = true; button.disabled = true;
      settled().then(function () {
        if (!same() || state.locked || state.uncertain || !state.bound.sig) throw Object.assign(new Error('请重新选中这张相似先融。'), {code:'TARGET_CHANGED'});
        var revision = state.revision, sig = state.bound.sig;
        state.inflight = ownsFlight = true;
        return request('update',{compId:b.compId,targetId:b.targetId,expectSig:sig,params:{},similarityMode:next}).then(function (data) {
          if (!same() || state.bound.sig !== sig) return;
          if (!data || data.compId !== b.compId || data.targetId !== b.targetId || data.similarityMode !== next || !data.params)
            throw Object.assign(new Error('未确认调节方式，请重新读取实例。'),{code:'BAD_REPLY'});
          if (revision === state.revision) bind(data);
          else {
            if (state.params.mapSimilar === state.bound.params.mapSimilar) state.params.mapSimilar = data.params.mapSimilar;
            state.bound = data;
          }
        });
      }).catch(failed).then(function () {
        state.envelopeBusy = false; if (ownsFlight) state.inflight = false;
        if (isLive()) renderGroups();
        if (ownsFlight && state.pendingCommit) {state.pendingCommit = false; doCommit();}
      });
    });
    var holder=el('div','curve-chips');
    holder.appendChild(button);
    var help = el('div','legacy-similarity');
    help.setAttribute('data-similarity-help','true');
    help.appendChild(el('p','note',direct ? '相似度单独控制过渡对比。恢复可找回原权重。' :
        '旧版只有一项引导，权重始终占满。开启后可单独调对比，也能切回原配方。'));
    help.appendChild(holder); body.appendChild(help);
  }
  function flashButtons(body) {
    var row = el('div','curve-chips'), id = state.bound.targetId, compId = state.bound.compId;
    [
      {id:'clear',label:'通透',patch:{highlightSafe:1,flash:43,bloom:10}},
      {id:'classic',label:'经典',patch:P.flashLook(false)},
      {id:'strong',label:'强闪',patch:{highlightSafe:0,flash:86,bloom:42}},
      {id:'screen',label:'保留高光',patch:P.flashLook(true)}
    ].forEach(function(choice){
      var patch=choice.patch;
      var active = Object.keys(patch).every(function(k){return state.params[k]===patch[k];});
      var button = el('button','chip-btn' + (active ? ' is-active' : ''),choice.label);
      button.setAttribute('data-flash',choice.id);
      button.setAttribute('aria-pressed',active ? 'true' : 'false');
      button.title=(patch.highlightSafe?'滤色':'相加')+'，闪白 '+patch.flash+'，柔光 '+patch.bloom+'。保留强度、时长、色调和节奏';
      button.addEventListener('click',function () {
        var b = state.bound;
        if (!state.params || !b || !isLive() || b.preset !== 'flash' || b.targetId !== id || b.compId !== compId ||
            state.locked || state.uncertain || state.envelopeBusy || typeof state.params.highlightSafe !== 'number') return;
        if (Object.keys(patch).every(function (key) { return state.params[key] === patch[key]; })) return;
        adopt(patch); changed(true); renderGroups();
      });
      row.appendChild(button);
    });
    body.appendChild(row);
  }
  function brightButtons(body) {
    var row = el('div','curve-chips'), id = state.bound.targetId, compId = state.bound.compId;
    var options = [{classic:false,label:'通透'}, {classic:true,label:'经典强光'}];
    if (isLive() && typeof state.params.reflection === 'number')
      options.unshift({reflection:true,classic:false,label:'反光先行'});
    if (isLive() && state.bound.stills && state.bound.stills.inside && typeof state.params.keepMotion === 'number')
      options.unshift({reflection:true,original:true,classic:false,label:'原片反光'});
    var checks = [];
    refreshBright = function () { checks.forEach(function (check) { check(); }); };
    options.forEach(function (choice) {
      var k = choice.classic, r = !!choice.reflection, original = !!choice.original;
      function selected() {
        if (r) return state.params.reflection === 1 && (state.params.keepMotion === 1) === original;
        var test = P.brightLook(state.params, k, r, original);
        return Object.keys(test).every(function (key) { return JSON.stringify(state.params[key]) === JSON.stringify(test[key]); });
      }
      var active = selected();
      var button = el('button','chip-btn' + (active ? ' is-active' : ''),choice.label);
      checks.push(function () {
        var now = selected();
        if (now === active) return;
        active = now;
        button.classList.toggle('is-active', now);
        button.setAttribute('aria-pressed', now ? 'true' : 'false');
      });
      button.setAttribute('data-bright',original ? 'original' : (r ? 'reflection' : (k ? 'classic' : 'clear')));
      button.setAttribute('aria-pressed',active ? 'true' : 'false');
      button.title = (original ? '保留原剪辑的运动，切前借光，切后收光。' : r ? '切点前叠入下一镜的亮部，切点后及时收光。可单独调迎光和余光。' : '') +
        '切换亮部与镜头参数，保留手调曲线、时长、主强度和震动';
      button.addEventListener('click',function () {
        var b = state.bound;
        if (!state.params || !b || b.preset !== 'bright' || b.targetId !== id || b.compId !== compId ||
            state.locked || state.uncertain || state.envelopeBusy || state.params.reveal ||
            (original && (!b.stills || !b.stills.inside || typeof state.params.keepMotion !== 'number')) ||
          (r && (!isLive() || typeof state.params.reflection !== 'number'))) return;
        var patch = P.brightLook(state.params, k, r, original);
        if (Object.keys(patch).every(function (key) { return JSON.stringify(state.params[key]) === JSON.stringify(patch[key]); })) return;
        adopt(patch);
        if (patch.curve) state.point = -1;
        changed(true); renderGroups(); renderCurveGrid();
      });
      row.appendChild(button);
    });
    body.appendChild(row);
  }
  // The dependent controls below only change at a boundary. CEP emits a
  // spurious document mouseenter when a captured range is replaced, so do
  // not rebuild the entire inspector for a normal value-to-value edit.
  function conditionalSlider(key) {
    var row = slider(key), params = state.params;
    function expanded() { return key === 'sustain' ? params[key] >= 100 : params[key] > 0; }
    var initial = expanded();
    row.after = function () {
      if (params === state.params && initial !== expanded()) renderGroups();
    };
    return row;
  }
  function buildGroups() {
    closePicker();
    var host = $('groups'); host.textContent = '';
    if (!state.params) return;
    if (isFx()) { renderFxGroups(); return; }
    if (isRoto()) { renderRotoGroups(); return; }
    if (isBase()) { group('Roto 底层', '前镜头的副本，在重叠部分垫在 Roto 层下面').appendChild(el('p', 'note', '上面的 Roto 层全部删掉后，这一层会自动删除。要手动删就点右上角的删除。')); return; }
    var p = state.params;
    // 3.3 (S3): a live transition's 主强度: M's peak key on Dove Control (the truth), its mirrors, the four actions
    if (isLive()) renderEnvelope(group('主强度', '以主峰为中心的强度包络'), 'master');
    var rhythm = group('节奏');
    var chips = el('div', 'curve-chips');
    P.curves.forEach(function (c) {
      var b = el('button', 'chip-btn' + (sameCurve(c.pts) ? ' is-active' : ''), c.name);
      b.addEventListener('click', function () { setCurve(c.pts); });
      chips.appendChild(b);
    });
    var edit = el('button', 'chip-btn is-link', '编辑曲线 ›'); edit.addEventListener('click', function () { go('curves'); });
    chips.appendChild(edit);
    rhythm.appendChild(chips);
    if (isLive() && window.DoveFinish51) window.DoveFinish51.controls(group,p,slider,seg,changed,renderGroups);
    if (isAdapter()) { renderAdapterGroups(); return; }   // 3.3 S5: the writer's own groups; the live look under the effect comp is not shown

    // how B shows up first: the grey map (dark / bright / colour / slices) or a small window on A's subject
    var single = !!(state.bound && state.bound.stills && state.bound.stills.singleReference);
    var reveal = group('显露', single ? '单镜头 · 引导边缘与形变' : p.reveal ? '下个镜头先缩在小窗里' : '决定哪里先过渡');
    if (single) reveal.appendChild(el('p', 'note', '当前闪白直接跟随原片。以下引导在启用边缘发光或形变后生效，届时自动取帧。开窗和剪影需要两个镜头。'));
    if (!single) reveal.appendChild(seg([[0, '衔接图'], [1, '开窗']], p.reveal, function (v) { p.reveal = v; changed(true); renderGroups(); }));
    if (p.reveal) {
      reveal.appendChild(seg([[0, '圆形'], [1, '横缝'], [2, '圆角']], p.winShape, function (v) { p.winShape = v; changed(true); renderGroups(); }));
      reveal.appendChild(shotPicker('window'));
      ['winSize', 'winHold', 'winZoom'].forEach(function (k) { var row = slider(k); row.after = redrawPickers; reveal.appendChild(row); });
      // Both the live and compatibility writers drive the window rim's
      // actual Gaussian feather from softness. Preserve the saved value.
      if (defs.softness && typeof p.softness === 'number') reveal.appendChild(slider('softness','窗口羽化'));
    } else {
      var oldSim = state.bound && state.bound.similarityMode;
      reveal.appendChild(slider('mapSimilar',oldSim ? (oldSim === 'relative' ? '旧版权重' : '相似对比') : null));
      legacySimilarity(reveal);
      var luma = conditionalSlider('mapLuma'); reveal.appendChild(luma);
      if (p.mapLuma > 0) reveal.appendChild(seg([[1, '亮部先行'], [0, '暗部先行']], p.lumaBright, function (v) { p.lumaBright = v; changed(true); renderGroups(); }));
      var color = conditionalSlider('mapColor'); reveal.appendChild(color);
      if (p.mapColor > 0) { reveal.appendChild(colorRow('bridgeColor', '先行颜色', 'B')); reveal.appendChild(slider('colorRange')); }
      reveal.appendChild(slider('mapEdges'));
      // 深度图 (2.8.3): only the live engine has it; the panel computes B's depth the first time it is raised
      if (defs.mapDepth && (!state.bound || state.bound.engine === 'live')) {
        var dep = slider('mapDepth'); dep.after = renderGroups; reveal.appendChild(dep);
        // 2.8.5 (F11): a raised slider whose picture is not there says so (it weighs nothing until then)
        var dst = depthStatus(state.bound);
        if (p.mapDepth > 0 && dst) {
          var dn = el('p', 'note', dst.text); reveal.appendChild(dn);
          if (dst.retry) { var rb = el('button', 'mini', '重试'); rb.addEventListener('click', function () { ensureDepth(state.bound, {retry:true}); renderGroups(); }); dn.appendChild(rb); }
        }
        if (p.mapDepth > 0) reveal.appendChild(seg([[1, '近处先行'], [0, '远处先行']], p.depthNear, function (v) { p.depthNear = v; changed(true); renderGroups(); }));
      }
      var slices = conditionalSlider('mapSlices'); reveal.appendChild(slices);
      if (p.mapSlices > 0 || p.sliceShift > 0) reveal.appendChild(slider('sliceCount'));
      if (!single) { var sil = conditionalSlider('silhouette'); reveal.appendChild(sil); }
      reveal.appendChild(slider('organic'));
      reveal.appendChild(slider('softness'));
      reveal.appendChild(slider('smooth'));
    }

    // 3.3 S4c (丝滑模式): the analysis pictures steer the map and keep the light off the subject; only a transition that has
    // them shows the group (the host's 'update' writes the change in place)
    if (defs.mapSubject && state.bound && state.bound.engine === 'live' && state.bound.stills && state.bound.stills.hasData) {
      var guide = group('内容引导', '按画面里的主体');
      var sub = conditionalSlider('mapSubject'); guide.appendChild(sub);
      if (p.mapSubject > 0) guide.appendChild(seg([[1, '主体先过'], [0, '主体后过']], p.subjectFirst, function (v) { p.subjectFirst = v; changed(true); renderGroups(); }));
      guide.appendChild(seg([[1, '保护主体'], [0, '不保护主体']], p.protectSubject, function (v) { p.protectSubject = v; changed(true); }, 'protectSubject'));
      if (defs.useMotion && state.bound.stills.hasMotion) guide.appendChild(seg([[1, '运动引导'], [0, '不用运动引导']], p.useMotion, function (v) { p.useMotion = v; changed(true); }, 'useMotion'));   // (R2b) the motion field on its own switch; (R3) only when there is one
      if (state.bound.stills.hasMotion && typeof p.silkStrength==='number' && defs.silkStrength) {
        var motionMode=guide.querySelector('[data-guide="useMotion"]');
        if (motionMode) {
          var amountField=el('div','silk-adjust'),motionOff=el('p','note','开启运动引导后可独立调节运动场强度。');
          amountField.appendChild(slider('silkStrength'));
          var motionPreset=el('button','ghost','用 5.1 的 72%');
          motionPreset.title='仅增加逐帧运动场位移，保留流动与主体保护';
          motionPreset.addEventListener('click',function(){
            if (state.params!==p||state.locked||state.uncertain||p.useMotion!==1||p.silkStrength===72||motionPreset.isConnected===false) return;
            p.silkStrength=72;changed(true,'silkStrength');renderGroups();
          });
          amountField.appendChild(motionPreset);guide.appendChild(amountField);guide.appendChild(motionOff);
          motionMode.syncValue=function(on){amountField.hidden=on!==1;motionOff.hidden=on===1;};
          motionMode.syncValue(p.useMotion);
        }
      }
    }
    // (R2b, S4c review 2.6 / I1 review I-5) an analysis that failed stays said after the toast: the reason the host kept, and 刷新
    else if (defs.mapSubject && state.bound && state.bound.engine === 'live' && state.bound.picture === 'sequence' && state.bound.stills && state.bound.stills.dataState === 'failed') {
      group('内容引导', '按画面里的主体').appendChild(el('p', 'note', '画面分析没算出来：' + (state.bound.stills.dataReason || '原因未知') + '。内容引导现在不起作用，点「刷新」重试'));
    }
    // light hides the seam: a glowing front along the map, a flash, a warm leak
    var light = group('光效', single ? '跟随原片' : '掩盖接缝');
    if (isLive() && state.bound.preset === 'bright' && p.reflection === 1 && !p.reveal) {
      light.appendChild(slider('inLight', '迎光 · 切前'));
      light.appendChild(slider('outLight', '余光 · 切后'));
    }
    var edge = conditionalSlider('edgeGlow'); light.appendChild(edge);
    if (p.edgeGlow > 0 && !p.reveal) light.appendChild(slider('edgeWidth'));
    var fl = conditionalSlider('flash'); light.appendChild(fl);
    var lk = conditionalSlider('leak'); light.appendChild(lk);
    if (p.leak > 0) light.appendChild(colorRow('leakColor', '漏光颜色', 'B'));
    if (p.edgeGlow > 0 || p.flash > 0 || p.silhouette > 0) light.appendChild(colorRow('lightColor', '光的颜色', 'B'));

    var tex = group('质感', '同方向推进，慢慢消散');
    var flow = conditionalSlider('flow'); tex.appendChild(flow);
    if (p.flow > 0) {
      var dirs = el('div', 'dirs');
      DIRS.forEach(function (d) {
        var b = el('button', Math.round(p.flowAngle) === d[0] ? 'is-active' : '', d[1]);
        b.addEventListener('click', function () { p.flowAngle = d[0]; changed(true); renderGroups(); });
        dirs.appendChild(b);
      });
      tex.appendChild(dirs); tex.appendChild(slider('flowSize'));
    }
    tex.appendChild(slider('wriggle'));
    if (!schema.capabilities || schema.capabilities.rgb !== false) tex.appendChild(slider('rgb'));
    // 2.8.5 (F10): on a live transition without the GPU these two do nothing: said beside them, not hidden
    var noGpu = state.bound && state.bound.engine === 'live' && (settings.compat || (schema && schema.renderer && schema.renderer.software));
    if (noGpu && p.rgb > 0) tex.appendChild(el('p', 'note', '兼容模式 / 软件渲染下，色彩分离在这个转场里不起作用（它要显卡；没有 CPU 版本）。'));
    var shift = conditionalSlider('sliceShift'); tex.appendChild(shift);
    tex.appendChild(slider('blur'));
    tex.appendChild(slider('lensCA'));
    if (noGpu && p.lensCA > 0) tex.appendChild(el('p', 'note', '兼容模式 / 软件渲染下，边缘色散在这个转场里不起作用（它要显卡；没有 CPU 版本）。'));
    tex.appendChild(slider('bloom'));
    tex.appendChild(slider('glow'));

    // object match: A's subject travels onto B's subject
    var match = group('物体匹配', '主体对主体');
    if (single) match.appendChild(el('p', 'note', '请在两个镜头交界处新建物体匹配。'));
    else { var mt = conditionalSlider('match'); match.appendChild(mt); }
    if (p.match > 0) { match.appendChild(shotPicker('match')); var ms = slider('matchScale'); ms.after = redrawPickers; match.appendChild(ms);
      if (defs.matchRot && typeof p.matchRot==='number') {
        var angle=slider('matchRot');angle.after=redrawPickers;match.appendChild(angle);
      }
    }
    if ((p.match>0||p.reveal===1) && defs.edgeMode && typeof p.edgeMode==='number') {
      var edge=group('补边','匹配与开窗');
      edge.appendChild(seg([[0,'镜像'],[1,'平铺'],[2,'不补边']],p.edgeMode,function(v){
        if (state.params!==p||v===p.edgeMode)return;
        p.edgeMode=v;changed(true,'edgeMode');renderGroups();
      },'edgeMode'));
      if (p.edgeMode===2) edge.appendChild(el('p','note','保留原始边界，画外区域会透出下层。'));
    }
    renderShakeGroup(p);
  }

  // 3.3 S5: an adapter card's instance: the writer's parameters (the host's defs: sliders, 横/竖, the eight directions, 渐变擦除's
  // three guides), the host's note on a parameter it had to cut (review r1 F4), the live engine's post glows (they sit above the
  // effect comp) and the shake
  function renderAdapterGroups() {
    var ad = state.bound.adapter, p = state.params, main = group(ad.name, ad.hint || ''), i, d;
    if (ad.status === 'experimental') main.appendChild(el('p', 'note', '实验效果：轨迹和颗粒还没在真实 AE 上验收过。'));
    else if (ad.status === 'prototype') main.appendChild(el('p', 'note', '原型效果：两段画面的融合区域还没在真实 AE 上验收过。'));
    if (!(window.DoveHeritage && window.DoveHeritage.enhancedControls && window.DoveHeritage.enhancedControls(state.bound.preset, main, p, slider, colorRow, changed, renderGroups, group))) for (i = 0; i < ad.defs.length; i++) {
      d = ad.defs[i];
      if (d[6] === 'axis') main.appendChild(adapterSeg(d[0], [[0, '横向'], [1, '竖向']]));
      else if (d[6] === 'dir') main.appendChild(adapterDirs(d[0]));
      else if (d[6] === 'guide') main.appendChild(adapterSeg(d[0], [[0, '线性'], [1, '亮度'], [2, '轮廓']]));   // (review r1 F8) 渐变擦除's guide: a ramp, the luminance, the edges
      else main.appendChild(slider(d[0]));
    }
    if (ad.note) main.appendChild(el('p', 'note', ad.note));
    var tex = group('质感', '叠在特效之上（后期层）');
    tex.appendChild(slider('rgb')); tex.appendChild(slider('lensCA')); tex.appendChild(slider('bloom')); tex.appendChild(slider('glow'));
    renderShakeGroup(p);
  }
  function adapterSeg(key, options) { return seg(options, state.params[key], function (v) { state.params[key] = v; changed(true); renderGroups(); }); }
  function adapterDirs(key) {
    var dirs = el('div', 'dirs');
    DIRS.forEach(function (d) {
      var b = el('button', Math.round(state.params[key]) === d[0] ? 'is-active' : '', d[1]);
      b.addEventListener('click', function () { state.params[key] = d[0]; changed(true); renderGroups(); });
      dirs.appendChild(b);
    });
    return dirs;
  }

  // ---------- 2.8.0 three-axis shake: the line is the jump the picture makes at the peak, the ball is how it turns about its centre; AE is written on release ----------
  var shakeUI = {ball:null, env:null, mode:'pos', view:'3d'};
  var SHAKE_LABELS = {pos:['X 位移', 'Y 位移', '深度'], rot:['俯仰', '偏航', '滚转']};
  var SHAKE_AXES = {pos:[['上下', 1], ['左右', 0], ['前后', 2]], rot:[['俯仰', 0], ['偏航', 1], ['滚转', 2]]};
  function shakeWindow() {
    var b = state.bound || {}, win = b.window || [0, 0.8], len = win[1] - win[0];
    if (!(len > 0) || !isFinite(len) || !isFinite(win[0])) { win = [0, 0.8]; len = 0.8; }
    var synced = !!(b.timing && b.timing.synced), cut = typeof b.cut === 'number' ? b.cut : win[0] + 0.4 * len;
    // live.info returns the writer's exact visualPeak (including its build-specific
    // anchor fallback). Legacy bridges retime their envelope only for a synced cut.
    var peak = b.engine === 'live' ? (b.shakePeak === undefined ? b.peak : b.shakePeak) : (synced ? b.peak : null);
    if (!window.DovePeakTime || typeof peak !== 'number' || !(peak > win[0] && peak < win[1])) peak = null;
    var label = peak === null ? '切点' : (synced && !b.timing.offsetFrames ? '节拍' : (Math.abs(cut - peak) > 1e-6 ? '落点' : '切点'));
    return {W:b.width || 1080, H:b.height || 1920, fps:b.fps || 30, len:len, t0:win[0], t1:win[1], cut:cut, peak:peak, label:label,
      cutU:peak === null ? clamp((cut - win[0]) / len, 0.1, 0.9) : (peak - win[0]) / len};
  }
  function shakeScene(p) {
    var D = window.DoveShake, sw = shakeWindow(), geometry = D.geometry(sw.W, sw.H), clean = D.clean(p), sc;
    // The host computes phase, edge fade and quantized expression constants in
    // composition time. Retiming only the drawing would leave the ball out of sync.
    if (sw.peak !== null) {
      try { return window.DovePeakTime.shakeScene(geometry, clean, sw); }
      catch (invalidEnvelope) { sc = D.scene(geometry, clean, sw); sc.unaligned = true; return sc; }
    }
    return D.scene(geometry, clean, sw);
  }
  // the first 2.7.5 build shook every axis on its own; its defaults read as a diagonal line in this model
  function shakeOldDefaults(p) { return p.shakeX === 10 && p.shakeY === 10 && p.shakeZ === 10 && p.shakeRx === 4 && p.shakeRy === 4 && p.shakeRz === 2; }
  function shakeArrow(x, y) { var a = Math.atan2(y, x) * 180 / Math.PI, k = Math.round(((a % 360) + 360) % 360 / 45) % 8; return ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][k]; }
  // what a channel does, for its tab: "↓ 10%", "推近 3%", "12°", "关"
  function shakeSummary(p, m) {
    var D = window.DoveShake, v = m === 'pos' ? [p.shakeX, p.shakeY, p.shakeZ] : [p.shakeRx, p.shakeRy, p.shakeRz], len, aa;
    if (!(m === 'pos' ? p.shakePos : p.shakeRot)) return '关';
    if (m === 'pos') {
      len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      if (len < 0.05) return '0%';
      return (Math.abs(v[0]) + Math.abs(v[1]) < 0.05 ? (v[2] > 0 ? '推近' : '拉远') : shakeArrow(v[0], v[1])) + ' ' + round(len, 1) + '%';
    }
    aa = D.rot3.matrixAxisAngle(D.rot3.eulerMatrix(v)); len = Math.sqrt(aa[0] * aa[0] + aa[1] * aa[1] + aa[2] * aa[2]);
    return (len < 0.05 ? '0' : round(len, 1)) + '°';
  }
  function tagSeg(s, options) { for (var i = 0; i < s.children.length && i < options.length; i++) s.children[i].setAttribute('data-v', String(options[i][0])); }
  function setSegActive(s, value) {
    if (s.syncValue) s.syncValue(value);
    for (var i = 0; i < s.children.length; i++) {
      var b = s.children[i], active = b.getAttribute('data-v') === String(value);
      b.classList.toggle('is-active', active); b.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }
  function shakeTeardown() {
    shakeUI.refreshClock = null;
    if (shakeUI.ball) { shakeUI.ball.destroy(); shakeUI.ball = null; }
    if (shakeUI.env) { shakeUI.env.destroy(); shakeUI.env = null; }
  }
  // the two channel tabs: the name switches what the ball and the sliders edit, the switch opens/closes that channel
  function shakeTabs(p, onMode, onChannel) {
    var row = el('div', 'shake-tabs'), tabs = {};
    [['pos', '位移'], ['rot', '旋转']].forEach(function (o) {
      var tab = el('div', 'shake-tab'), name = el('button', 'tab-name'), sum = el('span', 'tab-sum'), tog = el('button', 'switch');
      name.appendChild(el('span', '', o[1])); name.appendChild(sum); tog.setAttribute('role', 'switch'); tog.title = o[1] + '通道：开 / 关（关了数值还在）';
      name.addEventListener('click', function () { onMode(o[0]); });
      tog.addEventListener('click', function () { onChannel(o[0]); });
      tab.appendChild(name); tab.appendChild(tog); row.appendChild(tab);
      tabs[o[0]] = {tab:tab, sum:sum, tog:tog};
    });
    row.paint = function () {
      Object.keys(tabs).forEach(function (k) {
        var on = k === 'pos' ? !!p.shakePos : !!p.shakeRot;
        tabs[k].tab.classList.toggle('is-active', shakeUI.mode === k); tabs[k].tab.classList.toggle('is-off', !on);
        tabs[k].sum.textContent = shakeSummary(p, k); tabs[k].tog.setAttribute('aria-checked', on ? 'true' : 'false');
      });
    };
    row.paint(); return row;
  }
  function renderShakeGroup(p) {
    if (!defs.shakeOn || !window.DoveShake || !window.DoveShakeBall || !window.DoveShakeEnv) return;   // a host without the shake
    shakeTeardown();
    var D = window.DoveShake, body = group('三轴抖动', '线 = 画面跳的方向和幅度 · 球 = 画面怎么转 · 包络 = 什么时候抖多大'), content = el('div', 'shake-content');
    var onSeg = seg([[1, '开'], [0, '关']], p.shakeOn, function (v) { if (v === p.shakeOn) return; p.shakeOn = v; changed(true); setSegActive(onSeg, v); fill(); });
    tagSeg(onSeg, [[1], [0]]); body.appendChild(onSeg); body.appendChild(content);
    function fill() {
      shakeTeardown(); content.textContent = '';
      if (!p.shakeOn) { content.appendChild(el('p', 'note', '已关闭。打开后画面会沿设定方向震动。')); return; }
      if (shakeOldDefaults(p)) content.appendChild(el('p', 'note', '这是第一版（六轴各自抖）的默认值；抖动模型已更新，建议点「恢复默认」。'));
      var still = el('p', 'note shake-still'), rowEls = [];
      function paintStill() {
        var why = !(p.shakeAmp > 0) ? '强度是 0' : (!p.shakePos && !p.shakeRot) ? '两个通道都关了' : (p.shakeIso ? '所选轴没有位移或旋转，切回全轴可恢复' : '位移和旋转都是 0');
        still.hidden = D.active(p); still.textContent = D.active(p) ? '' : '画面不会动（' + why + '）：转场里不加摄像机，和 2.7.4 一样。';
      }
      var tabs = shakeTabs(p, function (m) { if (m === shakeUI.mode) return; shakeUI.mode = m; tabs.paint(); buildRows(); buildChips(); if (shakeUI.ball) shakeUI.ball.mode(m); },
        function (m) { if (m === 'pos') p.shakePos = p.shakePos ? 0 : 1; else p.shakeRot = p.shakeRot ? 0 : 1; changed(true); refresh(); });
      content.appendChild(tabs); content.appendChild(still);
      var viewSeg = seg([['3d', '立体'], ['xy', '正面'], ['xz', '俯视'], ['yz', '侧视']], shakeUI.view, function (v) { shakeUI.view = v; setSegActive(viewSeg, v); if (shakeUI.ball) shakeUI.ball.view(v); });
      tagSeg(viewSeg, [['3d'], ['xy'], ['xz'], ['yz']]); viewSeg.classList.add('shake-views');
      var stage = el('div', 'shake-stage'), cv = el('canvas', 'shake-ball'), readout = el('div', 'shake-readout'), chips = el('div', 'curve-chips shake-chips'), frame = el('canvas', 'shake-frame'), rows = el('div', 'shake-rows');
      stage.appendChild(viewSeg); stage.appendChild(cv); stage.appendChild(readout); stage.appendChild(chips); stage.appendChild(frame); stage.appendChild(rows); content.appendChild(stage);
      content.appendChild(el('p', 'note', keys('位移：拖手柄改方向和幅度（线可以拉出球外，视图会自动缩小），右侧竖条或 Shift+拖改深度。旋转：拖球面转球，Alt+拖滚转。点过球之后滚轮也能调深度 / 滚转；双击归零。下面的小画面是实际的动法。')));
      var envDraft = null;
      function shakeOwner() { return state.params === p && state.bound && !state.locked && !state.uncertain ? editIdentity() : null; }
      function ballSync() { if (shakeUI.ball) shakeUI.ball.set(p, shakeWindow()); }
      function refresh() { tabs.paint(); paintStill(); rowEls.forEach(function (r) { r.paint(); }); ballSync(); if (shakeUI.env) shakeUI.env.redraw(); envInfo(); }
      function buildRows() {
        rows.textContent = ''; rowEls = [];
        var keys = window.DoveShakeBall.MODES[shakeUI.mode].keys, labels = SHAKE_LABELS[shakeUI.mode];
        keys.forEach(function (k, i) {
          var r = slider(k, labels[i]); r.range.addEventListener('input', function () { ballSync(); tabs.paint(); }); r.after = refresh;
          rows.appendChild(r); rowEls.push(r);
        });
      }
      function buildChips() {
        chips.textContent = '';
        SHAKE_AXES[shakeUI.mode].forEach(function (a) {
          var b = el('button', 'chip-btn', '只' + a[0]);
          b.addEventListener('click', function () {
            var keys = window.DoveShakeBall.MODES[shakeUI.mode].keys, v = [p[keys[0]], p[keys[1]], p[keys[2]]], len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), i;
            if (len < 0.05) len = shakeUI.mode === 'pos' ? 10 : 5;
            len = Math.min(len, defOf(keys[a[1]]).max);   // a turned ball's three angles may add up to more than one axis allows
            for (i = 0; i < 3; i++) p[keys[i]] = i === a[1] ? round(len, 1) : 0;
            if (shakeUI.mode === 'pos') p.shakePos = 1; else p.shakeRot = 1;
            changed(true); refresh();
          });
          chips.appendChild(b);
        });
      }
      buildRows(); buildChips();
      var size = Math.min(236, Math.max(180, (content.clientWidth || 300) - 16));
      shakeUI.ball = window.DoveShakeBall.create(cv, {state:p, mode:shakeUI.mode, size:size, window:shakeWindow(), scene:previewScene, owner:shakeOwner, readout:readout, frame:frame,
        animate:function () { return state.page === 'adjust' && document.visibilityState === 'visible' && state.attention; },
        onChange:function () { state.revision++; rowEls.forEach(function (r) { r.paint(); }); tabs.paint(); renderQuickbar(); },
        onRelease:function () { paintStill(); envInfo(); commit(); }});
      shakeUI.ball.view(shakeUI.view);
      if(window.DoveMotionUI) window.DoveMotionUI.shake(content,p,function(){ changed(true); refresh(); });
      var amp = slider('shakeAmp'); amp.range.addEventListener('input', ballSync); amp.after = refresh; content.appendChild(amp);
      // the envelope: drag points (up/down = how much, left/right = when); the largest point is the impact
      var envRow = el('div', 'shake-env'), envIn = el('input', 'val'), envCv = el('canvas', 'shake-env-canvas'), envMsg = el('small', 'note');
      var ptRow = el('div', 'shake-env-point'), ptT = el('input', 'val'), ptV = el('input', 'val'), alignBtn = el('button', 'chip-btn', '峰值对齐切点');
      envCv.tabIndex = 0; envIn.spellcheck = false; envIn.title = '包络可填 0–100 的数列，或 0–1 时间与幅度组成的点列，如 0:0,0.5:40,1:0';
      // During a drag, the drawing and ball can show a draft without exposing it
      // to any other adjustment's queued write. Only a release publishes it.
      function envelopeValue() { return envDraft === null ? p.shakeEnv : envDraft; }
      function previewScene() { return shakeScene(envDraft === null ? p : Object.assign({}, p, {shakeEnv:envDraft})); }
      function envObj() { try { return D.parseEnv(envelopeValue()); } catch (e) { return D.parseEnv(D.defaults().shakeEnv); } }
      function envText() { envIn.value = envelopeValue(); }
      function envInfo() {
        try {
          var sw = shakeWindow(), sc = previewScene(), e = envObj(), hint = p.shakeFreq > sw.fps / 4 ? ' · 快慢高于帧率/4，可能有采样抖动' : '';
          alignBtn.textContent = '峰值对齐' + sw.label;
          var timing = sc.unaligned ? '无法自动对齐，沿用原包络' : e.explicit && sw.peak === null ? '按点的时间' : '峰值对齐' + sw.label;
          envMsg.textContent = timing + ' · 露边补偿 ' + (Math.round(D.margin(sc) * 1000) / 10) + '%' + hint;
          alignBtn.disabled = !e.explicit;
        } catch (err) { envMsg.textContent = err.message; }
      }
      function paintPoint(force) {
        var i = shakeUI.env ? shakeUI.env.selected() : -1, e = envObj(), xs;
        ptRow.hidden = i < 0 || i >= e.pts.length; if (ptRow.hidden) return;
        xs = D.envPositions(e, shakeWindow().cutU);
        if (force === true || document.activeElement !== ptT) ptT.value = round(xs[i] * 100, 1);
        if (force === true || document.activeElement !== ptV) ptV.value = round(e.pts[i][1], 1);
      }
      function paintEnvelope() { envText(); envInfo(); ballSync(); paintPoint(true); }
      function publishEnvelope(parsed, commitNow) {
        if (!shakeOwner()) return;
        var value = D.envString(parsed), dirty = commitNow && value !== p.shakeEnv;
        envDraft = commitNow ? null : value;
        if (dirty) p.shakeEnv = value;
        paintEnvelope();
        if (dirty) changed(true);
      }
      function setEnv(parsed) { publishEnvelope(parsed, true); if (shakeUI.env) shakeUI.env.redraw(); }
      shakeUI.env = window.DoveShakeEnv.create(envCv, {
        get:envObj, owner:shakeOwner, peakU:function () { return shakeWindow().cutU; }, markerLabel:function () { return shakeWindow().label; },
        scene:previewScene, readout:envMsg, onSelect:paintPoint, set:publishEnvelope,
        cancel:function () { envDraft = null; if (shakeOwner()) paintEnvelope(); }
      });
      function pointEdit(inp) {
        var i = shakeUI.env ? shakeUI.env.selected() : -1, e = envObj(), n = e.pts.length;
        if (i < 0 || i >= n) return;
        var value = window.DoveParameter.parse(inp.value), u = null, v = e.pts[i][1], mark = shakeWindow().cutU;
        if (value === null || value < 0 || value > 100) { paintPoint(true); return; }
        if (inp === ptV) v = value;
        else if (i > 0 && i < n - 1 && round(D.envPositions(e, mark)[i] * 100, 1) !== value) u = value / 100;
        setEnv(D.envMove(e, i, u, v, mark));
      }
      function textEdit() {
        var text = envIn.value.replace(/[０-９．，：；＋－]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); });
        var parts = text.trim().split(/[\s,;、]+/);
        if (parts.some(function (part) { return /(^:|:$)/.test(part); })) throw Error('请填写完整的时间与幅度');
        var parsed = D.parseEnv(text);
        if (D.envString(parsed) !== p.shakeEnv) shakeUI.env.select(-1);
        setEnv(parsed);
      }
      [ptT, ptV, envIn].forEach(function (inp, index) {
        var before, owner, composing = false, cancel = false;
        inp.setAttribute('aria-label', ['选中点时间百分比','选中点幅度','包络点列'][index]);
        inp.addEventListener('focus', function () { owner = shakeOwner(); before = inp.value; cancel = composing = false; });
        inp.addEventListener('compositionstart', function () { composing = true; });
        inp.addEventListener('compositionend', function () { composing = false; });
        inp.addEventListener('keydown', function (e) {
          if (composing || e.isComposing || e.keyCode === 229 || (e.key !== 'Enter' && e.key !== 'Escape')) return;
          e.preventDefault(); cancel = e.key === 'Escape'; inp.blur();
        });
        inp.addEventListener('blur', function () {
          if (!owner || owner !== shakeOwner()) return;
          owner = null;
          if (composing || cancel || before === inp.value) { envText(); paintPoint(true); return; }
          try { if (inp === envIn) textEdit(); else pointEdit(inp); }
          catch (err) { envMsg.textContent = err.message + '（已保留上次有效的包络）'; envText(); paintPoint(true); }
        });
      });
      alignBtn.addEventListener('click', function () { try { setEnv(D.envAlignPeak(envObj(), shakeWindow().cutU)); } catch (err) { envMsg.textContent = err.message; } });
      envRow.appendChild(el('label', '', '包络')); envRow.appendChild(envIn);
      ptRow.appendChild(el('span', 'sub', '选中点 · 时间 %')); ptRow.appendChild(ptT); ptRow.appendChild(el('span', 'sub', '幅度')); ptRow.appendChild(ptV); ptRow.hidden = true;
      content.appendChild(envRow); content.appendChild(envCv); content.appendChild(ptRow); content.appendChild(envMsg);
      content.appendChild(el('p', 'note', keys('实线显示生效包络，虚线和圆点显示原始设置。上下拖动改幅度，左右拖动改时间，靠近竖线自动吸附。单击空白加点，双击或右键删点，方向键微调。')));
      envText(); envInfo(); shakeUI.env.redraw();
      var previousClock = JSON.stringify(shakeWindow());
      shakeUI.refreshClock = function (d) {
        if (!d || state.bound !== d || state.params !== p) return;
        var nextClock = JSON.stringify(shakeWindow());
        if (previousClock === nextClock) return;
        previousClock = nextClock; ballSync(); envInfo(); shakeUI.env.redraw(); paintPoint();
      };
      var fq = slider('shakeFreq'); fq.range.addEventListener('input', ballSync); fq.after = function () { ballSync(); envInfo(); }; content.appendChild(fq);
      var tools = el('div', 'curve-chips');
      var seedBtn = el('button', 'chip-btn', '换一种随机');
      seedBtn.addEventListener('click', function () { p.shakeSeed = (p.shakeSeed * 7919 + 13) % 1000000; changed(true); ballSync(); envInfo(); });
      var resetBtn = el('button', 'chip-btn', '恢复默认');
      resetBtn.addEventListener('click', function () { var d = D.defaults(), k; for (k in d) if (Object.prototype.hasOwnProperty.call(d, k) && k !== 'shakeOn') p[k] = d[k]; changed(true); fill(); });
      tools.appendChild(alignBtn); tools.appendChild(seedBtn); tools.appendChild(resetBtn); content.appendChild(tools);
      paintStill();
    }
    fill();
  }

  // A Roto transition: the subjects it found (click to pick another), how it crosses over, its light.
  function rotoPickPoint(img, e) {
    if (!img.naturalWidth || !img.naturalHeight || !img.clientWidth || !img.clientHeight) return null;
    // The thumbnail is object-fit: contain, centered inside a bordered
    // box. In a wide dock most of a vertical picture's box is padding.
    var r = img.getBoundingClientRect();
    var scale = Math.min(img.clientWidth / img.naturalWidth, img.clientHeight / img.naturalHeight);
    var w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    var x = (e.clientX - r.left - img.clientLeft - (img.clientWidth - w) / 2) / w;
    var y = (e.clientY - r.top - img.clientTop - (img.clientHeight - h) / 2) / h;
    if (!isFinite(x) || !isFinite(y) || x < 0 || y < 0 || x > 1 || y > 1) return null;
    return [round(x, 6), round(y, 6)];
  }
  function renderRotoGroups() {
    var pickOwner = editIdentity();
    var p = state.params, r = state.bound.roto || {}, info = r.info || {};
    var who = group('主体', '点小图换一个主体');
    var row = el('div', 'roto-shots');
    [['a', '前镜头主体'], ['b', '后镜头主体']].forEach(function (sd) {
      var cell = el('div', 'roto-shot'), img = el('img'), src = rotoThumb(sd[0]), side = info[sd[0]] || {};
      if (src) img.src = src; else img.className = 'is-empty';
      img.alt = sd[1]; img.draggable = false;
      img.title = sd[1] + (sd[0] === 'a' ? ' · 首帧' : ' · 末帧') + '，点主体内部重新计算';
      img.addEventListener('click', function (e) {
        if (state.applying || state.uncertain || state.locked || !img.isConnected || !state.bound ||
            pickOwner !== editIdentity()) return;
        var pt = rotoPickPoint(img,e);
        if (!pt) { toast('请在已载入的缩略图中点主体内部，原遮罩未改变。','warn'); return; }
        var picks = clone((state.bound.roto && state.bound.roto.picks) || {a:null, b:null}); picks[sd[0]] = pt;
        rotoRun({targetId:state.bound.targetId, params:state.params, picks:picks});
      });
      cell.appendChild(img);
      cell.appendChild(el('span', '', sd[1] + (side.found === false ? ' · 没找到，按中心' : side.instances > 1 ? ' · ' + side.instances + ' 个可选' : '')));
      row.appendChild(cell);
    });
    who.appendChild(row);
    var again = el('button', 'chip-btn', '重新计算');
    again.addEventListener('click', function () { rotoRun({targetId:state.bound.targetId, params:state.params, picks:(state.bound.roto && state.bound.roto.picks) || null}); });
    who.appendChild(again);
    var how = group('过渡', ['后镜头主体先出现，画面从它展开', '从前镜头主体轮廓里透出下一个镜头', '前镜头主体留下，背景先换成后镜头', '前镜头主体扫过哪里，哪里就换成后镜头'][p.style] || '');
    how.appendChild(seg([[0, '主体先行'], [1, '剪影穿越'], [2, '主体留存'], [3, '遮挡擦除']], p.style, function (v) { p.style = v; changed(true); renderGroups(); }));
    if (p.style === 0 || p.style === 2) how.appendChild(slider('hold'));
    // a new length means new masks: the layer is recomputed on release
    var dur = slider('durationFrames'); dur.after = function () { if (state.bound && state.params.durationFrames !== state.bound.params.durationFrames) rotoRun({resize:true, targetId:state.bound.targetId, params:state.params, picks:(state.bound.roto && state.bound.roto.picks) || null}); };
    how.appendChild(dur);
    var mo = r.info && r.info.motion;
    if (mo) { var mom = slider('momentum'); how.appendChild(mom); how.appendChild(el('p', 'note', '前镜头结尾每帧移动 ' + Math.round(Math.hypot(mo.a.pan[0], mo.a.pan[1])) + ' 像素、转 ' + (Math.round(mo.a.rot * 10) / 10) + '°；动势延续让后镜头接着这个动作慢慢停下')); }
    var edge = group('边缘', '消散、虚化，不描边');
    edge.appendChild(slider('feather')); edge.appendChild(slider('turbulence')); edge.appendChild(slider('defocus')); edge.appendChild(slider('glowWidth'));
    var light = group('雾光', '沿着边缘的一层柔光');
    var gl = conditionalSlider('glow'); light.appendChild(gl);
    if (p.glow > 0) light.appendChild(colorRow('lightColor', '光的颜色'));
    var rhythm = group('节奏');
    var chips = el('div', 'curve-chips');
    P.curves.forEach(function (c) {
      var b = el('button', 'chip-btn' + (sameCurve(c.pts) ? ' is-active' : ''), c.name);
      b.addEventListener('click', function () { setCurve(c.pts); });
      chips.appendChild(b);
    });
    if (mo && mo.speed && mo.speed.length > 2) {
      var fast = el('button', 'chip-btn' + (sameCurve(motionCurve(mo.speed)) ? ' is-active' : ''), '最快时切换');
      fast.title = '过渡的变化集中在画面动得最快的那几帧';
      fast.addEventListener('click', function () { setCurve(motionCurve(mo.speed)); });
      chips.appendChild(fast);
    }
    var edit = el('button', 'chip-btn is-link', '编辑曲线 ›'); edit.addEventListener('click', function () { go('curves'); });
    chips.appendChild(edit); rhythm.appendChild(chips);
    if (state.bound.roto && state.bound.roto.base) group('底层', '').appendChild(el('p', 'note', '重叠部分下面垫了一层 前镜头的副本（前镜头底层），所有 Roto 层删掉后会自动删除。'));
  }
  // Progress that follows the motion: most of the change where the frames move fastest.
  function motionCurve(speed) {
    var w = speed.map(function (v) { return Math.pow(Math.max(0, v) + 1, 1.6); }), total = w.reduce(function (a, b) { return a + b; }, 0), pts = [[0, 0]], acc = 0, i, n = w.length;
    var step = Math.max(1, Math.ceil(n / 7));
    for (i = 0; i < n - 1; i++) { acc += w[i]; if ((i + 1) % step === 0) pts.push([round((i + 1) / n, 3), round(acc / total, 3)]); }
    pts.push([1, 1]);
    return pts;
  }

  // the 主强度 envelope actions of a live transition (3.3 S3): 同步关键帧数值 / 定位峰值关键帧 / 转为自定义曲线 / 恢复比例联动
  function envelopeAction(action) {
    var b = state.bound;
    if (!isLive() || state.envelopeBusy || state.locked || state.uncertain) return;
    if ((action === 'syncEnvelope' || action === 'customEnvelope') && (!b.envelope || b.envelope.state !== 'linked')) return;
    state.envelopeBusy = true; renderGroups();
    settled().then(function () {
      if (!state.bound || state.bound.targetId !== b.targetId || state.bound.compId !== b.compId) throw Object.assign(new Error('编辑目标已改变。'), {code:'TARGET_CHANGED'});
      var payload = {targetId:b.targetId, compId:b.compId, expectSig:state.bound.sig || ''};
      return request(action, payload);   // 3.3 (S3): the live transition's envelope actions
    }).then(function (data) {
      if (data && data.params && state.bound && state.bound.targetId === b.targetId && state.bound.compId === b.compId) bind(data);
      if (action !== 'locatePeak') toast(action === 'syncEnvelope' ? '关键帧数值已同步（可撤销）' : action === 'customEnvelope' ? '已烘焙并转为自定义曲线（可撤销）' : '已恢复比例联动（可撤销）', 'ok');
    }).catch(failed).then(function () { state.envelopeBusy = false; if (isLive()) renderGroups(); });
  }
  // the 主强度 envelope (3.3 live: master, M on Dove Control): the state line, the slider (the peak key's
  // value) and the four buttons. Polling never writes a key: 同步 is the user's click.
  function renderEnvelope(main, key) {
    var env = state.bound.envelope || {state:'unavailable'}, none = isLive() && env.state === 'unavailable' && typeof env.time !== 'number';
    var status = el('p', 'note envelope-state'); status.id = 'envelopeState';
    status.textContent = PREVIEW ? '演示中可试调参数。连接 AE 后可同步峰值关键帧。' : env.state === 'custom' ? '自定义曲线：保留时间线原生曲线，主强度和同步已停用。' : env.constant ? '主峰在转场边缘，没有两侧余量，主强度按常数生效' : none ? '这个转场没有主强度包络（2.8.5 或更早建立）：点「刷新」重做后才有。' : env.state === 'unavailable' ? '主包络不可用：请检查自有控制属性，面板不会自动重建。' : env.pendingSync ? '画面已联动，原始关键帧数值待同步。' : '比例联动：面板主强度与 AE 中心峰值键共用一个原始值。';
    main.appendChild(status);
    if (key && defOf(key)) main.appendChild(slider(key, '主强度'));
    var actions = el('div', 'envelope-actions');
    [['syncEnvelope','同步关键帧数值'],['locatePeak','定位峰值关键帧'],['customEnvelope','转为自定义曲线'],['restoreEnvelope','恢复比例联动']].forEach(function (item) {
      var button = el('button', 'chip-btn', item[1]); button.id = item[0];
      button.disabled = !!state.envelopeBusy || env.state === 'unavailable' || (item[0] !== 'restoreEnvelope' && item[0] !== 'locatePeak' && env.state !== 'linked') || (item[0] === 'syncEnvelope' && !env.pendingSync);
      button.addEventListener('click', function () { envelopeAction(item[0]); }); actions.appendChild(button);
    });
    main.appendChild(actions);
  }
  // A 叠加层: one group for its look, one for how it comes and goes.
  function renderFxGroups() {
    var p = state.params, t = state.bound.fx, main = group(fxName(t), '作用于下面所有图层');
    if (window.DoveOverlay50 && window.DoveOverlay50.controls(t, main, p, slider, colorRow, changed, renderGroups, seg, defOf)) {
      var legacyLife = group('起落', p.sustain >= 100 ? '整段都有，可铺满全片' : '首尾两帧不受影响');
      legacyLife.appendChild(conditionalSlider('sustain'));
      return;
    }
    main.appendChild(slider('amount'));
    if (window.DoveHeritage) window.DoveHeritage.controls(t, main, p, slider, colorRow, changed, renderGroups, group);
    if (t === 'flash') { main.appendChild(slider('veil')); main.appendChild(slider('sharp')); main.appendChild(colorRow('color', '光的颜色')); }
    if (t === 'leak') {
      main.appendChild(slider('size'));
      var dirs = el('div', 'dirs');
      DIRS.forEach(function (d) {
        var b = el('button', Math.round(p.angle) === d[0] ? 'is-active' : '', d[1]);
        b.addEventListener('click', function () { p.angle = d[0]; changed(true); renderGroups(); });
        dirs.appendChild(b);
      });
      main.appendChild(dirs); main.appendChild(colorRow('color', '漏光颜色'));
    }
    if (t === 'glow') { main.appendChild(slider('threshold')); main.appendChild(slider('radius')); }
    if (t === 'slices') {
      main.appendChild(slider('shift')); main.appendChild(slider('count'));
      var again = el('button', 'chip-btn', '换一组切片');
      again.addEventListener('click', function () { p.seed = p.seed % 99 + 1; changed(true); });
      main.appendChild(again);
    }
    if (t === 'blur') main.appendChild(seg([[0, '柔焦'], [1, '横向'], [2, '纵向']], p.style, function (v) { p.style = v; changed(true); renderGroups(); }));
    var life = group('起落', p.sustain >= 100 ? '整段都有，可铺满全片' : '首尾两帧不受影响');
    var sus = conditionalSlider('sustain'); life.appendChild(sus);
  }

  // ---------- shot pickers: A (and B) frames sampled from AE; drag to place the window or the match points ----------
  var shotFrames = {id:null, data:null, pending:null};
  function loadFrames(force) {
    var b = state.bound;
    if (!b) return Promise.resolve(null);
    if (!force && shotFrames.id === b.targetId && shotFrames.data) return Promise.resolve(shotFrames.data);
    if (shotFrames.pending && shotFrames.pendingId === b.targetId && !force) return shotFrames.pending;
    shotFrames.pendingId = b.targetId;
    shotFrames.pending = request('frames', {targetId:b.targetId, compId:b.compId}).then(function (d) {
      shotFrames = {id:b.targetId, data:d, pending:null}; d.images = {a:gridImage(d, d.a), b:gridImage(d, d.b)};
      return d;
    }).catch(function (err) { shotFrames.pending = null; failed(err); return null; });
    return shotFrames.pending;
  }
  function gridImage(d, values) {
    var c = el('canvas'), g, img, i;
    c.width = d.cols; c.height = d.rows; g = c.getContext('2d'); img = g.createImageData(d.cols, d.rows);
    for (i = 0; i < d.cols * d.rows; i++) { img.data[i * 4] = values[i * 3] * 255; img.data[i * 4 + 1] = values[i * 3 + 1] * 255; img.data[i * 4 + 2] = values[i * 3 + 2] * 255; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    return c;
  }
  function matchTools(box) {
    if(PREVIEW||!isLive()||!state.bound||!state.bound.stills||!state.params||typeof state.params.matchRot!=='number'||
       !window.DoveFinish51||!window.DoveFinish51.suggest||!window.cep_node)return;
    function stamp(){
      var b=state.bound,s=b&&b.stills;
      return !b||!s||!b.sig||b.state!=='ready'||state.holding||state.locked||state.uncertain||state.editing||
        state.inflight||state.pendingCommit||state.applying||!state.connected||op?'':JSON.stringify([
          editIdentity(),b.sig,state.revision,state.time,s.dir,s.pair,s.gain,s.rawAlpha,state.selection]);
    }
    window.DoveFinish51.suggest(box,{
      capture:function(){
        var token=stamp(),b=state.bound,s=b.stills,frames=s.pair,p=state.params;
        if(!token)throw Error('请等当前调节完成，或先刷新失效的镜头。');
        if(!frames||frames.length!==2||frames[0]>=frames[1]||s.singleReference||
            !s.dir||s.referenceFactor>1||!s.small) throw Error('请先在两个镜头间取得完整画面。');
        if(s.par!==1)throw Error('非方形像素请手动对齐锚点。');
        return {stamp:token,query:{
          id:s.dir.replace(/.*[\\/]/,''),dir:s.dir,first:frames[0],last:frames[1],stillFrames:frames.slice(),
          size:[b.width,b.height],small:s.small.slice(),rawAlpha:s.rawAlpha,gain:s.gain||1,fps:b.fps,
          anchor:[p.matchAX/100,p.matchAY/100],sessionKey:JSON.stringify([state.projectKey,b.compId,b.instanceUid,b.targetId,state.revision])}};
      },
      valid:function(token){return token===stamp();},
      run:function(q,stop,verify){
        return visionWorker().anchors(Object.assign({},q,{stopped:stop,verify:verify}));
      },
      commit:function(q){Object.keys(q).forEach(function(k){state.params[k]=q[k];});changed(true,'matchRot');renderGroups();}
    });
  }
  function shotPicker(kind) {
    var box = el('div', 'shot-picker is-' + kind), row = el('div', 'shots');
    var sides = kind === 'window' ? [['a', '前镜头画面 · 拖动窗口']] : [['a', '前镜头主体'], ['b', '后镜头主体']];
    sides.forEach(function (sp) {
      var cell = el('div', 'shot'), cv = el('canvas');
      cv.dataset.kind = kind; cv.dataset.side = sp[0];
      cell.appendChild(cv); cell.appendChild(el('span', '', sp[1])); row.appendChild(cell);
      // the first press reads the frames (2.8.1: no longer read on every bind; each read renders the picture twice)
      drag(cv, function (e) { if (!framesShown()) { loadFrames(false).then(redrawPickers); redrawPickers(); return false; } placeOnShot(kind, sp[0], cv, e); }, function (e) { placeOnShot(kind, sp[0], cv, e); }, function () { commit(); });
    });
    box.appendChild(row);
    var tools = el('div', 'picker-tools'), auto = el('button', 'ghost', '自动识别'), again = el('button', 'ghost', '刷新画面');
    auto.addEventListener('click', function () { restoreAuto(kind); });
    again.addEventListener('click', function () { loadFrames(true).then(redrawPickers); });
    tools.appendChild(auto); tools.appendChild(again); box.appendChild(tools);
    if(kind==='match') matchTools(box);
    setTimeout(redrawPickers, 0);
    return box;
  }
  function framesShown() { return !!(state.bound && shotFrames.id === state.bound.targetId && shotFrames.data); }
  function placeOnShot(kind, side, cv, e) {
    var r = cv.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width * 100, 0, 100), y = clamp((e.clientY - r.top) / r.height * 100, 0, 100), p = state.params;
    if (!p) return;
    if (kind === 'window') { p.winX = round(clamp(x, 5, 95), 1); p.winY = round(clamp(y, 5, 95), 1); }
    else if (side === 'a') { p.matchAX = round(x, 1); p.matchAY = round(y, 1); }
    else { p.matchBX = round(x, 1); p.matchBY = round(y, 1); }
    changed(false); redrawPickers();
  }
  function restoreAuto(kind) {
    var a = state.bound && state.bound.auto, p = state.params;
    if (!a || !p) { toast('还没有自动识别的结果，先点「重新适配」。', 'warn'); return; }
    if (kind === 'window') { p.winX = a.winX; p.winY = a.winY; }
    else { p.matchAX = a.matchAX; p.matchAY = a.matchAY; p.matchBX = a.matchBX; p.matchBY = a.matchBY; p.matchScale = a.matchScale; }
    changed(true); renderGroups();
  }
  function redrawPickers() {
    document.querySelectorAll('.shot-picker canvas').forEach(function (cv) { drawShot(cv, cv.dataset.kind, cv.dataset.side); });
  }
  function drawShot(cv, kind, side) {
    var d = shotFrames.id === (state.bound && state.bound.targetId) ? shotFrames.data : null, p = state.params;
    if (!p) return;
    var aspect = d ? d.aspect : 16 / 9, cssW = cv.parentNode.clientWidth || 140, cssH = cssW / aspect, dpr = window.devicePixelRatio || 1;
    if (cssH > 230) { cssH = 230; cssW = cssH * aspect; }
    cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
    var g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.fillStyle = '#24170f'; g.fillRect(0, 0, W, H);
    if (d && d.images) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(d.images[side], 0, 0, W, H); }
    else { g.fillStyle = 'rgba(205,182,162,0.7)'; g.font = (11 * dpr) + 'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.fillText(shotFrames.pending ? '读取画面…' : '点一下读取画面', W / 2, H / 2); }
    g.lineWidth = 2 * dpr; g.strokeStyle = '#f6e0bd'; g.fillStyle = 'rgba(226,178,123,0.18)';
    if (kind === 'window') {
      var z = p.winSize / 100, cx = p.winX / 100 * W, cy = p.winY / 100 * H, minWH = Math.min(W, H);
      g.beginPath();
      if (p.winShape === 0) { var r = z * minWH * 0.6; g.arc(cx, cy, r, 0, 6.283); }
      else if (p.winShape === 1) { var hh = z * H * 0.5; g.rect(0, cy - hh / 2, W, hh); }
      else { var ww = z * W * 1.3, h2 = ww * H / W; g.rect(cx - ww / 2, cy - h2 / 2, ww, h2); }
      g.fill(); g.stroke();
    } else {
      var px = (side === 'a' ? p.matchAX : p.matchBX) / 100 * W, py = (side === 'a' ? p.matchAY : p.matchBY) / 100 * H;
      var rad = (side === 'b' ? p.matchScale / 100 : 1) * Math.min(W, H) * 0.12;
      g.beginPath(); g.arc(px, py, rad, 0, 6.283); g.fill(); g.stroke();
      if (typeof p.matchRot==='number') {
        var bearing=(side==='b'?p.matchRot:0)*Math.PI/180;
        g.beginPath();g.moveTo(px,py);g.lineTo(px+rad*Math.cos(bearing),py+rad*Math.sin(bearing));g.stroke();
      }
      g.beginPath(); g.arc(px, py, 3.5 * dpr, 0, 6.283); g.fillStyle = '#f6e0bd'; g.fill();
    }
  }
  function colorRow(key, label, side) {
    var row = el('div', 'swatches'), sw = el('button', 'swatch'), lab = el('span', 'swatch-label', label);
    sw.style.background = hexOf(state.params[key]); sw.title = hexOf(state.params[key]);
    sw.addEventListener('click', function () { if (picker && picker.anchor === sw) closePicker(); else openPicker(sw, key); });
    row.appendChild(sw); row.appendChild(lab);
    if (side) {
      var pick = el('button', 'ghost'); pick.appendChild(svg('<path d="M14 4l6 6-9.5 9.5H4.5v-6z"/><path d="M12 6l6 6"/>'));
      pick.appendChild(document.createTextNode('吸取' + (side === 'A' ? '前' : '后') + '镜头'));
      pick.addEventListener('click', function () { sample(key, side); });
      row.appendChild(pick);
    }
    return row;
  }
  function sample(key, side) {
    if (!state.bound) return;
    if (state.bound.stills && state.bound.stills.directLight) {
      refreshBound(null, function () { sample(key, side); }); return;
    }
    var asking = state.bound, revision = state.revision;
    request('sample', {targetId:asking.targetId, compId:asking.compId, side:side}).then(function (data) {
      if (state.bound !== asking || !state.params || state.revision !== revision || state.uncertain || state.editing) return;
      state.params[key] = data.color; changed(true); renderGroups(); toast('已吸取' + (side === 'A' ? '前' : '后') + '镜头主色 ' + hexOf(data.color), 'ok');
    }).catch(failed);
  }

  // ---------- colour picker: closes with 完成, Esc, a click outside, or the swatch again ----------
  var picker = null;
  function closePicker(discard) {
    if (!picker) return;
    var p = picker; picker = null;
    document.removeEventListener('mousedown', p.outside, true); document.removeEventListener('keydown', p.esc, true);
    p.box.classList.add('is-closing');
    setTimeout(function () { if (p.box.parentNode) p.box.parentNode.removeChild(p.box); }, 140);
    if (p.dirty && !discard) commit();
  }
  function openPicker(anchor, key) {
    closePicker();
    var hsv = rgbToHsv(state.params[key]), box = el('div', 'picker'), sv = el('div', 'sv'), dot = el('i'), hue = el('div', 'hue'), knob = el('i');
    var line = el('div', 'line'), hex = el('input'), done = el('button', 'go', '完成'), swatches = el('div', 'presets');
    sv.appendChild(dot); hue.appendChild(knob); box.appendChild(sv); box.appendChild(hue);
    hex.value = hexOf(state.params[key]); hex.maxLength = 7; hex.spellcheck = false;
    line.appendChild(hex); line.appendChild(done); box.appendChild(line);
    SWATCHES.forEach(function (h) {
      var b = el('button'); b.style.background = h; b.title = h;
      b.addEventListener('click', function () { setHex(h); });
      swatches.appendChild(b);
    });
    box.appendChild(swatches);
    var me = {box:box, anchor:anchor, key:key, dirty:false};
    function paint() {
      sv.style.setProperty('--hue-color', 'hsl(' + hsv.h + ',100%,50%)');
      dot.style.left = (hsv.s * 100) + '%'; dot.style.top = ((1 - hsv.v) * 100) + '%'; knob.style.left = (hsv.h / 360 * 100) + '%';
      if (document.activeElement !== hex) hex.value = hexOf(state.params[key]);
      anchor.style.background = hexOf(state.params[key]); anchor.title = hexOf(state.params[key]);
    }
    function fromHsv() { state.params[key] = hsvToRgb(hsv.h, hsv.s, hsv.v); me.dirty = true; paint(); changed(false); }
    function setHex(h) {
      if (!/^#[0-9a-f]{6}$/i.test(h)) { hex.classList.add('is-bad'); return; }
      hex.classList.remove('is-bad');
      state.params[key] = colorOf(h); hsv = rgbToHsv(state.params[key]); me.dirty = true; paint(); changed(false);
    }
    function svAt(e) { var r = sv.getBoundingClientRect(); hsv.s = clamp((e.clientX - r.left) / r.width, 0, 1); hsv.v = 1 - clamp((e.clientY - r.top) / r.height, 0, 1); fromHsv(); }
    function hueAt(e) { var r = hue.getBoundingClientRect(); hsv.h = clamp((e.clientX - r.left) / r.width, 0, 1) * 359.9; fromHsv(); }
    drag(sv, svAt, svAt);
    drag(hue, hueAt, hueAt);
    hex.addEventListener('input', function () { var h = hex.value.trim(); if (h[0] !== '#') h = '#' + h; if (h.length === 7) setHex(h); });
    hex.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); closePicker(); } });
    done.addEventListener('click', function () { closePicker(); });
    me.outside = function (e) { if (!box.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closePicker(); };
    me.esc = function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePicker(); } };
    var stage = document.querySelector('.stage'), ar = anchor.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    stage.appendChild(box);
    var bh = box.offsetHeight || 262, top = ar.bottom - sr.top + 6;
    if (top + bh > sr.height - 6) top = ar.top - sr.top - bh - 6;
    box.style.left = clamp(ar.left - sr.left, 8, Math.max(8, sr.width - box.offsetWidth - 8)) + 'px';
    box.style.top = clamp(top, 8, Math.max(8, sr.height - bh - 8)) + 'px';
    picker = me;
    document.addEventListener('mousedown', me.outside, true); document.addEventListener('keydown', me.esc, true);
    paint();
  }
  function rgbToHsv(c) {
    var r = c[0], g = c[1], b = c[2], max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, h = 0;
    if (d > 0) { if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h = (h * 60 + 360) % 360; }
    return {h:h, s:max ? d / max : 0, v:max};
  }
  function hsvToRgb(h, s, v) {
    var c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c, r;
    if (h < 60) r = [c, x, 0]; else if (h < 120) r = [x, c, 0]; else if (h < 180) r = [0, c, x]; else if (h < 240) r = [0, x, c]; else if (h < 300) r = [x, 0, c]; else r = [c, 0, x];
    return [r[0] + m, r[1] + m, r[2] + m, 1];
  }

  // ---------- curves: signed progression, ends fixed at 0 and 1 ----------
  function sameCurve(pts) {
    if (!hasCurve() || !pts) return false;
    var a = state.params.curve;
    if (a.length !== pts.length) return false;
    for (var i = 0; i < a.length; i++) if (Math.abs(a[i][0] - pts[i][0]) > 0.005 || Math.abs(a[i][1] - pts[i][1]) > 0.005) return false;
    return true;
  }
  function setCurve(pts) {
    if (!state.params) { toast('先在转场库添加一个转场。', 'warn'); return false; }
    if (!hasCurve()) { toast('叠加层按强度自动起落，没有速度曲线。', 'warn'); return false; }
    state.params.curve = clone(pts); state.point = -1;
    changed(true); renderGroups(); renderCurveGrid();
    return true;
  }
  function drawCurve(g, W, H, pts, opts) {
    opts.selected = state.point;
    if (opts.grid) opts.range = $('curveCanvas')._doveDragRange;
    window.DoveCurveView.draw(g, W, H, pts, opts);
  }
  function editor() { var cv = $('curveCanvas'), r = cv.getBoundingClientRect(); return {cv:cv, r:r, pad:16}; }
  function drawCurveEditor() {
    var cv = $('curveCanvas'), dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var pts = hasCurve() ? state.params.curve : P.curves[0].pts;
    drawCurve(g, W, H, pts, {pad:16, grid:true, points:hasCurve(), line:2.6});
    var sel = hasCurve() && state.point > 0 && state.point < pts.length - 1 ? pts[state.point] : null;
    $('curveNums').textContent = sel ? '时间 ' + Math.round(sel[0] * 100) + '% · 进度 ' + Math.round(sel[1] * 100) + '%' : pts.length + ' 个点';
    $('curveDel').disabled = !sel;
  }
  function toCurve(e) { return window.DoveCurveView.fromEvent(e, $('curveCanvas'), state.params.curve); }
  function hitPoint(e) { return hasCurve() ? window.DoveCurveView.hit(e, $('curveCanvas'), state.params.curve) : -1; }
  function place(i, p) {
    var pts = state.params.curve;
    pts[i] = [round(clamp(p[0], pts[i - 1][0] + 0.001, pts[i + 1][0] - 0.001), 4), round(clamp(p[1], window.DoveCurve.minY, window.DoveCurve.maxY), 4)];
  }
  function removePoint(i) {
    var pts = state.params && state.params.curve;
    if (!pts || i <= 0 || i >= pts.length - 1) return;
    pts.splice(i, 1); state.point = -1; changed(true); renderGroups(); renderCurveGrid();
  }
  function initCurveEditor() {
    var cv = $('curveCanvas'), moving = -1, moved = false, added = {i:-1, at:0};
    drag(cv, function (e) {
      if (!state.params) { toast('先在转场库添加一个转场。', 'warn'); return false; }
      if (!hasCurve()) { toast('叠加层按强度自动起落，没有速度曲线。', 'warn'); return false; }
      var pts = state.params.curve, hit = hitPoint(e), p = toCurve(e), i;
      moved = false;
      if (hit < 0) {
        // a click on empty space adds a point right there (if it fits between its neighbours)
        if (p[0] <= 0.001 || p[0] >= 0.999) return false;
        if (pts.length >= MAX_POINTS) { toast('最多 ' + MAX_POINTS + ' 个点', 'warn'); return false; }
        for (i = 0; i < pts.length - 1 && pts[i + 1][0] < p[0]; i++);
        if (p[0] - pts[i][0] < 0.002 || pts[i + 1][0] - p[0] < 0.002) return false;
        pts.splice(i + 1, 0, [0, 0]); hit = i + 1; place(hit, p); moved = true; added = {i:hit, at:performance.now()};
        moving = hit; state.point = hit; changed(false);
      } else { moving = hit; state.point = hit; drawCurveEditor(); }
      window.DoveCurveView.freeze(cv, pts);
      cv.classList.add('is-grabbing');
    }, function (e) {
      if (moving < 0) return;
      place(moving, toCurve(e)); moved = true; changed(false);
    }, function () {
      window.DoveCurveView.release(cv);
      cv.classList.remove('is-grabbing');
      if (moving >= 0 && moved) { commit(); renderGroups(); renderCurveGrid(); }
      moving = -1; drawCurveEditor();
    });
    // the second click of a double click on empty space lands on the point the first one added: keep it
    cv.addEventListener('dblclick', function (e) { var hit = hitPoint(e); if (hit > 0 && !(hit === added.i && performance.now() - added.at < 700)) removePoint(hit); });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); var hit = hitPoint(e); if (hit > 0) removePoint(hit); });
    cv.addEventListener('mousemove', function (e) { if (moving < 0) cv.classList.toggle('is-over', hitPoint(e) > 0); });
    document.addEventListener('keydown', function (e) {
    if (window.DoveKeyframePanel && window.DoveKeyframePanel.info().aeMode) return;
      if (state.page !== 'curves' || !hasCurve() || state.point <= 0 || picker) return;
      var tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && keysClaimed) { e.preventDefault(); removePoint(state.point); }
      if (e.key === 'Escape') { state.point = -1; drawCurveEditor(); }
    });
    $('curveDel').addEventListener('click', function () { removePoint(state.point); });
    $('curveReset').addEventListener('click', function () { setCurve(P.curves[0].pts); });
    $('remapBtn').addEventListener('click', function () {
      var b = $('remapBtn'); b.disabled = true;
      request('remapCurve', {compId:state.compId, targetId:state.bound ? state.bound.targetId : null}).then(function (data) {
        var label = '「' + data.layerName + '」的 ' + data.keys + ' 个关键帧';
        if (hasCurve()) { setCurve(data.curve); toast('已按' + label + '生成 ' + data.curve.length + ' 点曲线', 'ok', 3200); }
        else { addCustom('重映射', data.curve); toast('已把' + label + '存为曲线', 'ok', 3200); }
      }).catch(failed).then(function () { b.disabled = false; });
    });
  }
  function addCustom(prefix, pts) {
    if (settings.curves.length >= 12) settings.curves.shift();
    var n = 1, names = settings.curves.map(function (c) { return c.name; });
    while (names.indexOf(prefix + ' ' + n) >= 0) n++;
    settings.curves.push({name:prefix + ' ' + n, pts:clone(pts)}); saveSettings(); renderCurveGrid();
    return prefix + ' ' + n;
  }
  function saveCurve() {
    if (!hasCurve()) { toast('先选中一个德芙转场。', 'warn'); return; }
    toast('已保存为「' + addCustom('我的', state.params.curve) + '」', 'ok');
  }
  function renderCurveGrid() {
    var grid = $('curveGrid'); grid.textContent = '';
    function tile(name, pts, onDelete) {
      var t = el('div', 'curve-tile' + (sameCurve(pts) ? ' is-active' : '')), cv = el('canvas');
      t.title = name + ' · ' + pts.length + ' 个点';
      cv.width = 168; cv.height = 126; t.appendChild(cv); t.appendChild(el('span', '', name));
      drawCurve(cv.getContext('2d'), 168, 126, pts, {pad:12, grid:false, points:false, line:3});
      t.addEventListener('click', function () { setCurve(pts); });
      if (onDelete) {
        var x = el('button', 'tile-x'); x.title = '删除这条曲线'; x.setAttribute('aria-label', '删除 ' + name);
        x.appendChild(svg('<path d="M7 7l10 10M17 7L7 17"/>'));
        x.addEventListener('click', function (e) { e.stopPropagation(); onDelete(); });
        t.appendChild(x);
      }
      grid.appendChild(t);
    }
    P.curves.forEach(function (c) { tile(c.name, c.pts); });
    settings.curves.forEach(function (c, i) {
      tile(c.name, c.pts, function () { settings.curves.splice(i, 1); saveSettings(); renderCurveGrid(); toast('已删除「' + c.name + '」', 'ok'); });
    });
    var add = el('button', 'curve-tile is-empty'); add.title = '保存当前曲线';
    add.appendChild(svg('<path d="M12 6v12M6 12h12"/>'));
    add.addEventListener('click', saveCurve);
    grid.appendChild(add);
  }

  // ---------- settings ----------
  function renderSettings() {
    disarmMemory();
    var body = $('settingsBody'); body.textContent = '';
    var row = el('div', 'setting'); row.appendChild(el('span', 'label', '转场节奏'));
    row.appendChild(seg([['relaxed', '舒缓'], ['standard', '标准'], ['crisp', '利落']], settings.tempo, function (v) { settings.tempo = v; saveSettings(); renderSettings(); }));
    body.appendChild(row);
    row = el('div', 'setting'); row.appendChild(el('span', 'label', '界面动效'));
    var sw = el('button', 'switch'); sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', settings.motion ? 'true' : 'false');
    sw.addEventListener('click', function () { settings.motion = !settings.motion; saveSettings(); document.documentElement.classList.toggle('reduce-motion', !settings.motion); renderSettings(); });
    row.appendChild(sw); body.appendChild(row);
    // 2.8.3: 开启叠加. (The shake switch moved to the transition page, in the beat row: 开启震动.)
    row = el('div', 'setting'); row.appendChild(el('span', 'label', '开启叠加'));
    var st = el('button', 'switch'); st.setAttribute('role', 'switch'); st.setAttribute('aria-checked', settings.stack !== false ? 'true' : 'false');
    st.addEventListener('click', function () { settings.stack = settings.stack === false; saveSettings(); renderSettings(); renderLibrary(); renderChip(); });
    row.appendChild(st); body.appendChild(row);
    body.appendChild(el('p', 'note', settings.stack !== false ? '开：同范围点卡片再叠一层，接在已有前驱之后；按住 Shift 点是替换。' : '关：替换同范围的指定阶段，保留链关系；按住 Shift 点是叠加一层。'));
    row = el('div', 'setting'); row.appendChild(el('span', 'label', '经典叠加 · 柔光和柔焦'));
    var classic = el('button', 'switch'); classic.setAttribute('role', 'switch');
    classic.setAttribute('aria-label', '显示经典柔光和柔焦卡片');
    classic.setAttribute('aria-checked', settings.classicExtras ? 'true' : 'false');
    classic.addEventListener('click', function () {
      settings.classicExtras = !settings.classicExtras; saveSettings();
      state.hover = null; renderSettings(); renderLibrary();
    });
    row.appendChild(classic); body.appendChild(row);
    // 色彩分离 and 边缘色散 are a GPU-only AE effect (VR 色差). 2.8.2 transitions (the whole window rendered) have a CPU stand-in;
    // 2.8.3/2.8.5 ones (two stills + the live picture) have none: AE's CPU effects cannot shift one colour channel on an
    // adjustment layer, so there they simply do nothing (2.8.5, Codex's review F10: said as it is)
    if (window.DoveRust && window.cep_node && window.cep_node.process && window.cep_node.process.platform==='win32') {
      row = el('div','setting'); row.appendChild(el('span','label','用 CPU 分析画面'));
      var cpuToggle=el('button','switch');cpuToggle.id='visionCpu';cpuToggle.setAttribute('role','switch');
      cpuToggle.setAttribute('aria-label','用 CPU 分析画面');cpuToggle.setAttribute('aria-checked',settings.visionCpu?'true':'false');
      cpuToggle.addEventListener('click',function(){settings.visionCpu=!settings.visionCpu;saveSettings();renderSettings();});
      row.appendChild(cpuToggle);body.appendChild(row);
      body.appendChild(el('p','note','显存不足时可开启。下次丝滑或主体分析会慢一些，当前画面不变。'));
    }
    if (window.DoveRust) {
      row = el('div','setting');row.appendChild(el('span','label','画面和音频分析'));
      var release=el('button','mini','释放工作进程');release.id='releaseVision';
      release.addEventListener('click',function(){
        var sound=null;
        try {
          if (window.cep_node) sound=window.cep_node.require(window.DoveTransport.root()+'/js/audio-runner.js');
          if (memoryBusy() || (sound && sound.busy()) || (imageWorker && !imageWorker.disposeIdle())) {
            toast('请先完成或取消当前任务。','warn');return;
          }
          if (sound) sound.releaseWorker();
          toast('已请求释放空闲的分析进程和模型。工程中的结果保留。','ok');
        } catch(e) {toast('未能确认进程已释放，请检查当前任务。','warn');}
      });
      row.appendChild(release);body.appendChild(row);
    }
    row = el('div', 'setting'); row.appendChild(el('span', 'label', '兼容模式'));
    var cw = el('button', 'switch'); cw.setAttribute('role', 'switch'); cw.setAttribute('aria-checked', settings.compat ? 'true' : 'false');
    cw.addEventListener('click', function () {
      settings.compat = !settings.compat; saveSettings(); renderSettings();
      if (!state.connected) return;
      // 2.8.2: connecting no longer rewrites the project; switching this does, once, for every transition
      request('hello', {compat:!!settings.compat}).then(function (h) {
        if (h.renderer) schema.renderer = h.renderer;
        return request('repairRenderer', {});
      }).then(function (r) {
        toast((settings.compat ? '不再使用显卡专属效果' : '恢复显卡效果') + (r && r.repaired ? ' · 调整了 ' + r.repaired + ' 个转场层' : ''), 'ok', 3200);
      }).catch(failed);
    });
    row.appendChild(cw); body.appendChild(row);
    body.appendChild(el('p', 'note', '遇到红屏提示「此效果需要 GPU 加速」时开启。当前工程的转场也会调整。'
      + '实时转场将停用仅支持 GPU 的色彩分离和边缘色散。2.8.2 及更早的转场改用 CPU 色彩分离。'
      + (schema && schema.renderer && schema.renderer.software ? ' 这个项目用的是软件渲染，效果同兼容模式。' : '')));
    // Automatic image release preserves history. Full RAM release is explicit.
    row=el('div','setting');row.appendChild(el('span','label','自动清理图像缓存'));
    var ap=el('button','switch');ap.id='autoPurge';ap.setAttribute('role','switch');ap.setAttribute('aria-label','自动清理图像缓存');
    ap.setAttribute('aria-checked',settings.autoPurge!==false?'true':'false');
    ap.addEventListener('click',function(){settings.autoPurge=settings.autoPurge===false;saveSettings();renderSettings();});
    row.appendChild(ap);body.appendChild(row);
    body.appendChild(el('p','note',settings.autoPurge!==false ?
      '每 2 秒检查可用内存。低于 10% 或 3 GB 时，在任务空闲后仅清理图像缓存，保留撤销记录。两次清理至少间隔 45 秒。' :
      '自动清理已关。可用内存较少时请先保存工程。'));
    var purgeBtn=el('button','chip-btn','清理全部内存…'),confirmBox=el('div','memory-confirm'),note=el('p','note','这会清空 AE 的撤销记录和内存预览，无法撤回。磁盘缓存和工程文件会保留。建议先保存工程。'),
        confirm=el('button','chip-btn','确认清空内存和撤销记录'),cancel=el('button','chip-btn','取消'),token=null;
    purgeBtn.id='purgeMemory';confirm.id='confirmMemory';cancel.id='cancelMemory';note.id='memoryImpact';
    confirmBox.id='memoryDecision';purgeBtn.setAttribute('aria-controls',confirmBox.id);
    confirm.setAttribute('aria-describedby',note.id);purgeBtn.setAttribute('aria-expanded','false');
    confirmBox.setAttribute('role','group');confirmBox.setAttribute('aria-labelledby',note.id);
    confirmBox.appendChild(note);confirmBox.appendChild(cancel);confirmBox.appendChild(confirm);confirmBox.hidden=true;
    function close(){
      if (token)clearTimeout(token.timer);
      token=null;memWatch.close=null;confirmBox.hidden=true;purgeBtn.hidden=false;purgeBtn.disabled=false;purgeBtn.setAttribute('aria-expanded','false');
    }
    function here(){return state.page==='settings' && state.moduleActive!==false && document.getElementById('purgeMemory')===purgeBtn;}
    purgeBtn.addEventListener('click',function(){
      if(token || !here())return;
      if(memoryBusy()){toast('请先连接 AE，等待当前任务结束。','warn');return;}
      token={project:state.projectKey,session:hostSession(),at:Date.now(),timer:setTimeout(close,12000)};
      memWatch.close=close;purgeBtn.disabled=true;purgeBtn.hidden=true;purgeBtn.setAttribute('aria-expanded','true');confirmBox.hidden=false;cancel.focus();
    });
    cancel.addEventListener('click',function(){if(!token)return;close();purgeBtn.focus();});
    confirmBox.addEventListener('keydown',function(e){if(e.key==='Escape' && token){e.preventDefault();e.stopPropagation();close();purgeBtn.focus();}});
    confirm.addEventListener('click',function(){
      if(!token || !here())return;
      var t=token;close();purgeBtn.focus();
      if(Date.now()<t.at || Date.now()-t.at>12000 || hostSession()!==t.session || state.projectKey!==t.project || memoryBusy()){
        toast('确认已过期，请核对当前工程。','warn');return;
      }
      purgeMemory('all','',t.project,'undo-loss').then(function(r){
        if(r && r.purged==='all')toast('已清空 AE 内存和撤销记录，磁盘缓存保留。','ok',4800);
      }).catch(failed);
    });
    body.appendChild(purgeBtn);body.appendChild(confirmBox);
    // 2.8.3: what helps when something goes wrong: the build, other Dove copies, the last requests
    var diag = el('button', 'chip-btn', '复制诊断信息');
    diag.addEventListener('click', function () {
      var text = JSON.stringify({dove:(schema && schema.version) || '', build:(schema && schema.build) || '', others:(schema && schema.others) || [], orphans:(schema && schema.orphans) || 0, ae:(schema && schema.hostVersion) || '',
        settings:{scope:settings.scope, stack:settings.stack, shake:settings.shake, beat:settings.beat, stillMs:settings.stillMs || null}, requests:window.DoveTransport && window.DoveTransport.journal ? window.DoveTransport.journal() : [],
        engine:{content:(schema && schema.content) || '', root:(schema && schema.root) || '', session:(schema && schema.session) || ''}, timings:timings}, null, 1);
      var ta = null, copyError = null;
      try {
        ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
        if (document.execCommand('copy') !== true) throw new Error('剪贴板未接受复制');
      } catch (e) { copyError = e; }
      finally {
        if (ta) {
          try { ta.blur(); } catch (blurError) { if (!copyError) copyError = blurError; }
          try { diag.focus(); } catch (focusError) { if (!copyError) copyError = focusError; }
          try { ta.remove(); } catch (removeError) { if (!copyError) copyError = removeError; }
        }
      }
      if (copyError) toast('复制失败：' + (copyError.message || String(copyError)), 'warn');
      else toast('诊断信息已复制，可以直接粘贴给开发者', 'ok', 2600);
    });
    row = el('div', 'setting'); row.appendChild(el('span', 'label', '出问题时')); row.appendChild(diag); body.appendChild(row);
    // 2.8.2: where the frames of the transitions are kept
    var where = schema && schema.capture ? schema.capture.root : '';
    body.appendChild(el('p', 'note', '转场的画面（PNG）存在' + (where ? '：' + where : '工程文件旁边的「工程名 德芙画面」文件夹') + (schema && schema.capture && !schema.capture.saved ? '（工程还没保存，先放在「文档」里）' : '') +
      '。移除转场时会保留画面文件，以便撤销。换机前请收集工程文件，并备份整个画面文件夹。'));
  }

  // ---------- animation ----------
  var raf = 0, lastDraw = 0;
  var systemMotion=window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  if(systemMotion) {
    if(systemMotion.addEventListener)systemMotion.addEventListener('change',kick);
    else if(systemMotion.addListener)systemMotion.addListener(kick);
  }
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }
  function loop(now) {
    var quietFrame=settings.motion===false || !!(systemMotion && systemMotion.matches);
    raf = 0;
    // Animate only while the panel has the user's attention; AE keeps the GPU otherwise.
    var active = state.moduleActive !== false && document.visibilityState === 'visible' && (state.attention || state.hover);
    if (active && (quietFrame || now - lastDraw >= 1000 / 30)) {
      lastDraw = now;
      if (quietFrame && state.hover && thumbR && state.page === 'library') still(state.hover);
      else if (state.hover && thumbR && state.page === 'library') state.hover.ctx.drawImage(thumbR.frame(state.hover.params, (now - state.hover.t0) / 1000 + 0.15), 0, 0);
      if (state.page === 'adjust' && !shownPeak && liveR && state.params) {
        var cv = $('live'); if (cv.width !== 640) { cv.width = 640; cv.height = 360; }
        var current=liveParams();
        cv.getContext('2d').drawImage(liveR.frame(current, quietFrame ? V.stillTime(current) : now / 1000), 0, 0);
      }
    }
    var again = (state.hover && state.page === 'library') || (state.page === 'adjust' && !shownPeak && state.params);
    if (again && active && !quietFrame) kick();
  }

  // AE forwards keys typed in a panel to the comp unless the panel claims them: a Delete meant for a curve
  // point would also delete the selected layers. Claim Delete, Backspace and Esc while Dove has focus.
  function claimKeys() {
    try {
      var cep = window.__adobe_cep__;
      if (!cep || typeof cep.registerKeyEventsInterest !== 'function') return false;
      var mac = /Mac/i.test(navigator.platform);
      cep.registerKeyEventsInterest(JSON.stringify(mac ? [{keyCode:51}, {keyCode:117}, {keyCode:53}] : [{keyCode:8}, {keyCode:46}, {keyCode:27}]));
      return true;
    } catch (e) { return false; }
  }

  // ---------- wiring ----------
  function init() {
    initLibraryTools();
    if (!PREVIEW) keysClaimed = claimKeys();
    document.documentElement.classList.toggle('reduce-motion', !settings.motion);
    K.mount($('seal'), {guard:true, pad:1});
    K.mount($('aboutSeal'), {pad:2});
    K.onLock(function () { state.locked = true; veil('署名组件异常', '德芙已停止工作，请重新安装。', false); });
    document.querySelectorAll('.nav').forEach(function (n) { n.addEventListener('click', function () { if (window.DoveShell) window.DoveShell.navigate(n.dataset.page); else go(n.dataset.page); }); });
    document.querySelectorAll('[data-goto]').forEach(function (b) { b.addEventListener('click', function () { go(b.dataset.goto); }); });
    $('veilBtn').addEventListener('click', function () { connect(true); });
    if ($('reconnectBtn')) $('reconnectBtn').addEventListener('click', checkConnection);
    if ($('veilConfirm')) $('veilConfirm').addEventListener('click', acknowledgeRecovery);
    $('qMinus').addEventListener('click', function () { if (!state.params) return; var l = limits(); state.params.durationFrames = clamp(state.params.durationFrames - 2, l.nMin, l.nMax); changed(true); });
    $('qPlus').addEventListener('click', function () { if (!state.params) return; var l = limits(); state.params.durationFrames = clamp(state.params.durationFrames + 2, l.nMin, l.nMax); changed(true); });
    $('adaptBtn').addEventListener('click', function () {
      var b = $('adaptBtn'), wanted=editIdentity();
      if (!state.bound || b.disabled) return;
      if (state.bound.stills && state.bound.stills.directLight) {
        refreshBound(null, function () { b.click(); }); return;
      }
      b.disabled = true; sync('busy');
      settled().then(function () {
        requireEdit(wanted);
        var style = (P.find(state.bound.preset) || {params:{}}).params;
        return request('adapt', {targetId:state.bound.targetId, compId:state.bound.compId, expectSig:state.bound.sig || '', params:style, keepCurve:true});
      }).then(function (data) {
        if(wanted!==editIdentity())return; bind(data); sync('ok'); toast('已按镜头重新适配' + (data.analysisSummary ? ' · ' + data.analysisSummary : ''), 'ok', 3200);
      }).catch(function (err) { sync('err'); failed(err); }).then(function () { b.disabled = false; });
    });
    $('refreshBtn').addEventListener('click', function () { refreshBound(); });
    $('reattachBtn').addEventListener('click', function () {
      if (isRoto()) rotoRun({targetId:state.bound.targetId, params:state.params, picks:(state.bound.roto && state.bound.roto.picks) || null});
      else if (isBase()) toast('在上面的 Roto 层点「重新计算」', 'warn');
      else if (isFx()) commit();
      else refreshBound();
    });
    // 2.8.2: 取消 while AE renders the frames (or the audio is analysed); the error bar can be copied and closed
    if ($('progressCancel')) $('progressCancel').addEventListener('click', function () { if (op) { op.stop = true; if (op.kill) op.kill(); } if (window.DoveGenerate) window.DoveGenerate.stopBeat(); progress('正在取消…', 0, false); });
    if ($('errorClose')) $('errorClose').addEventListener('click', clearError);
    Array.prototype.forEach.call(document.querySelectorAll('.numbers span'), function (sp) { sp.textContent = keys(sp.textContent); });   // the curve hints, as a Mac names the keys
    if ($('errorCopy')) $('errorCopy').addEventListener('click', function () {
      var text = $('errorText').textContent + ($('errorCode').textContent ? ' [' + $('errorCode').textContent + ']' : '') + ' · 德芙 ' + ((schema && schema.version) || '');
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { toast('已复制', 'ok', 1200); }, function () { fallbackCopy(text); }); } else fallbackCopy(text); } catch (e) { fallbackCopy(text); }
    });
    function fallbackCopy(text) { var t = el('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); toast('已复制', 'ok', 1200); } catch (ignore) {} t.remove(); }
    $('toggleBtn').addEventListener('click', function () {
      if (!state.bound) return;
      var wanted=editIdentity();
      settled().then(function () { requireEdit(wanted);return request('toggle', {targetId:state.bound.targetId, compId:state.bound.compId, expectSig:state.bound.sig || '', enabled:!state.bound.active}); }).then(function (data) {
        if(wanted!==editIdentity())return; bind(data); toast(data.active ? '已启用' : '已停用', 'ok');
      }).catch(failed);
    });
    var armed = 0, armedFor='';
    $('removeBtn').addEventListener('click', function () {
      if (!state.bound) return;
      var b = $('removeBtn'), wanted=editIdentity();
      if (armedFor!==wanted || Date.now() - armed > 2200) { armedFor=wanted; armed = Date.now(); b.classList.add('is-danger'); b.title = '再点一次删除'; setTimeout(function () { b.classList.remove('is-danger'); b.title = isFx() ? '删除这一层叠加' : '删除这个转场'; }, 2200); return; }
      armed = 0; b.classList.remove('is-danger');
      settled().then(function () { requireEdit(wanted);return request('remove', {targetId:state.bound.targetId, compId:state.bound.compId, expectSig:state.bound.sig || ''}); }).then(function () {
        if(wanted!==editIdentity())return; unbind(); toast('已删除（AE 里可撤销）', 'ok'); refreshStatus();
      }).catch(failed);
    });
    if ($('viewPeak')) {
      $('viewPeak').addEventListener('click',previewBoundFrame);
      $('proofPrev').addEventListener('click',function(){seekProof(-1);});
      $('proofHome').addEventListener('click',function(){seekProof(0);});
      $('proofNext').addEventListener('click',function(){seekProof(1);});
    $('peakFrame').addEventListener('dblclick',function(){zoomProof(true);});
    $('peakFrame').addEventListener('keydown',function(e){
        if (e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Home') {
          e.preventDefault();seekProof(e.key==='Home'?0:(e.key==='ArrowLeft'?-1:1),true);return;
        }
      if(e.key==='Enter'||e.key===' '){e.preventDefault();zoomProof(!this.classList.contains('enlarged'));}
    });
    document.addEventListener('keydown',function(e){if (e.key==='Escape') zoomProof(false);});
    $('peakFrame').addEventListener('click',function(){if(this.classList.contains('enlarged'))zoomProof(false);});
    window.addEventListener('beforeunload',function(){
      clearPeak();
      if(peakModule && peakModule.disposeIdle) peakModule.disposeIdle();
    });
    }
    initTrack(); initCurveEditor(); initFrames(); initFollow(); initGeneration(); renderSettings(); renderCurveGrid();
    var lastStatus = 0;
    function poke() { if(lostSelection) resumeLostPoll(true); if (Date.now() - lastStatus > 700) { lastStatus = Date.now(); refreshStatus(); } else checkSelected(); kick(); }
    // The viewer can open or seek without ever returning keyboard focus to CEP.
    // Reuse the serial read channel. Never drive a redraw loop or a write from here.
    function followVisibleViewer() {
      if (document.visibilityState !== 'visible' || state.moduleActive === false || state.holding ||
          state.applying || pendingMutationUnknown || recoveryConfirmPending) return;
      if (!state.attention) {
        var t = window.DoveTransport, e = document.activeElement;
        if (e && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName))) return;
        if (t && t.unsettled && t.unsettled().length) return;
        if (window.DoveRust && window.DoveRust.details && window.DoveRust.details().pending) return;
      }
      checkSelected();
    }
    setInterval(followVisibleViewer, 1500);
    window.addEventListener('focus', function () { state.attention = true; poke(); });
    window.addEventListener('blur', function () { state.attention = false; });
    document.addEventListener('mouseenter', function () {
      state.attention = true;
      if (state.editing || timers.armed || state.inflight || state.pendingCommit) return;
      poke();
    });
    document.addEventListener('mouseleave', function () { if (!document.hasFocus()) state.attention = false; });
    document.addEventListener('visibilitychange', function () { followVisibleViewer(); kick(); });
    window.addEventListener('resize', function () { closePicker(); renderTrack(); drawCurveEditor(); redrawPickers(); });
    if (PREVIEW) { var s = document.createElement('script'); s.src = 'js/demo-host.js'; s.onload = connect; document.head.appendChild(s); }
    else connect();
    if (window.DoveShell) window.DoveShell.register('transition', {go:go, activate:function (active) { state.moduleActive = active; if (!active) { disarmMemory(); clearPeak(); state.hover = null; closePicker(); } else { refreshStatus(); renderBound(); kick(); } }});
    window.DovePanelInfo = function () {
      return {connected:state.connected, page:state.page, bound:state.bound ? state.bound.targetId : null, locked:state.locked, presets:cardViews.length,
        picker:!!picker, points:hasCurve() ? state.params.curve.length : 0, curve:hasCurve() ? clone(state.params.curve) : null,
        color:state.params && state.params.bridgeColor ? hexOf(state.params.bridgeColor) : null, custom:settings.curves.length, params:state.params ? clone(state.params) : null,
        frames:!!(shotFrames.data && shotFrames.data.images), mode:state.bound ? state.bound.mode : null, fx:state.bound ? state.bound.fx || null : null,
        roto:state.bound && state.bound.roto ? {mode:state.bound.roto.mode, frames:state.bound.roto.frames, picks:state.bound.roto.picks || null} : null, frames0:frames0(),
        progress:!$('progress').hidden ? $('progressText').textContent : null,
        stack:state.bound && state.bound.stack ? state.bound.stack.map(function (l) { return l.kind + ':' + l.id; }) : []};
    };
  }
  init();
})();
