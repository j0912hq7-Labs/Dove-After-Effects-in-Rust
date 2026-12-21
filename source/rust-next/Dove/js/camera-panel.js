/* 德芙 运镜 — the panel. One click turns the picture under the playhead into a 3D scene (its subject and
   background on two cards, a camera in front) and adds a camera move; every further card adds one more move
   on top, and the camera sums them. Each move is a layer in the timeline: click it to adjust, delete to drop.
   3.3 S7: 2.8.5's flow again — camPrepare, the local subject/depth runner, camBuild; camAdd on a scene that exists —
   without the 3.x intent tokens, the persistent worker and the recovery veil (05 Q7). Kept from 3.x: the cancel button
   that waits for the runner's process to exit, waitFrames refusing to clean up while AE still writes, the breathe /
   handheld note instead of a hold switch, the reconnect that sends one hello at a time. Review r2: a failure the host rolled back
   waits for nothing; the lost replies of every change of this panel are looked up (update / toggle / remove too); a preparation a
   page before this one left in AE is cleaned up on connection (camJobs); the cleanup retry has an end that releases the panel. */
(function () {
  'use strict';
  var P = window.DoveCamPresets, V = window.DoveCamPreview, K = window.DoveKernel;
  var ui = window.DoveUI.create({
    settingsKey:'dove.camera.26', settingsDefaults:{motion:true, curves:[], frames:24, framesAuto:true, split:true, edge:2, focal:40, parallax:50, blur:true, layers:false},
    pages:{library:'运镜', adjust:'调节', curves:'速度曲线', settings:'设置'}, framesMin:4, framesMax:600, framesHint:'新加的每段运镜都按这个长度',
    framesAuto:true, framesDefault:24, framesAutoSeconds:1, framesAutoHint:'自动：每段运镜一秒钟（按合成帧率）· 用 − / + 改为固定帧数', framesAutoToast:'新加的运镜按一秒钟（帧率）定长',
    namePrefix:/^德芙 运镜 · /, onPage:onPage
  });
  var $ = ui.$, el = ui.el, clone = ui.clone, clamp = ui.clamp, round = ui.round, toast = ui.toast, settings = ui.settings, PREVIEW = ui.PREVIEW;
  var UNITS = {amount:'%', durationFrames:'帧', focal:'mm', parallax:'%', aperture:'%', roll:'°', bounce:'%', freq:'Hz', fog:'%', lensBlur:'%'};
  var schema = null, moveDefs = {}, rigDefs = {}, timers = {}, cardViews = [], thumbR = null, liveR = null;
  var state = {connected:false, locked:false, uncertain:false, projectKey:'',compId:null, time:0, fps:30, target:null, rig:null, camId:null,
    bound:null, params:null, rigParams:null, revision:0, inflight:{self:false, rig:false}, pending:{self:false, rig:false}, applying:null, task:null, cleanup:null, cat:'all'};

  var poseLabels = {camPitch:'俯仰', camYaw:'偏航', camRoll:'滚转'};
  function defOf(key) {
    if (poseLabels[key]) return {key:key, label:poseLabels[key], min:-45, max:45, def:0, digits:1, unit:'°'};
    var d = rigDefs[key] || moveDefs[key]; return d ? {key:key, label:d[1], min:d[2], max:d[3], def:d[4], digits:d[5], unit:UNITS[key] || ''} : {key:key, label:key, min:0, max:100, def:50, digits:0, unit:UNITS[key] || ''}; }
  function isMove() { return !!(state.bound && state.bound.mode === 'cam-move'); }
  function isRig() { return !!(state.bound && state.bound.mode === 'cam-rig'); }
  function typeName(type) { return (schema && schema.camera && schema.camera.types && schema.camera.types[type]) || type; }

  // ---------- connection ----------
  var connectionPending = null, connectionRetry = null;
  function failed(err) {
    if (err && err.code === 'SEALED') { state.locked = true; ui.veil('署名校验失败', '德芙文件或署名被修改，已停止工作。请重新安装德芙。', false); return; }
    if(err&&!err.unknownOutcome&&/^(PROJECT_CHANGED|COMP_CHANGED|TARGET_MOVED|TARGET_CHANGED|SOURCE_CHANGED)$/.test(err.code)){
      retireTarget();toast(err.message||'镜头已变化，请重新选运镜。','warn',3600);setTimeout(refreshStatus,0);return;
    }
    if (err && err.code === 'TARGET_GONE') { unbind(); toast('这一层已经不在了', 'warn'); refreshStatus(); return; }
    if (err && err.unknownOutcome) { state.uncertain = true; ui.veil('结果未知', (err.message || '') + ' 检查 AE 合成后再重新连接。', true); return; }
    toast(err && err.message ? err.message : String(err), 'err');
  }
  // one hello at a time: a retry while one is out waits for it, a successful retry retires the busy timer (3.3)
  function connect() {
    if (connectionPending) return connectionPending;
    if (state.locked || (!state.uncertain && (state.task || state.applying || state.inflight.self || state.inflight.rig || state.pending.self || state.pending.rig))) return Promise.resolve();
    if (connectionRetry) { clearTimeout(connectionRetry); connectionRetry = null; }
    $('veilBtn').disabled = true; state.connected = false;
    if (state.uncertain) ui.veil('结果未知', '正在向 AE 查询上一次操作的结果，请稍候。', true); else ui.hideVeil();
    ui.setConn('busy', '连接中');
    connectionPending = ui.transportConnect().then(function () { return request('hello', {}); }).then(function (hello) {
      schema = hello; moveDefs = {}; rigDefs = {};
      if (!hello.camera) throw new Error('这个版本的德芙引擎没有运镜模块，请重新安装。');
      hello.camera.moves.forEach(function (d) { moveDefs[d[0]] = d; });
      hello.camera.rig.forEach(function (d) { rigDefs[d[0]] = d; });
      state.connected = true; state.busyTries = 0; ui.setConn('ok', 'After Effects ' + String(hello.hostVersion).split('x')[0]);
      renderLibrary(); return recoverOwn().then(function () { if (!state.uncertain && !state.locked) ui.hideVeil(); refreshStatus(); showJobs(); });
    }).catch(function (err) {
      state.connected = false;
      // Codex review C-02: AE busy with the transition panel's work is not "offline": wait and try again
      if (err && (err.code === 'TIMEOUT' || err.code === 'BUSY') && (state.busyTries = (state.busyTries || 0) + 1) <= 20) { ui.setConn('busy', 'AE 正忙，稍后自动重新连接'); connectionRetry = setTimeout(function () { connectionRetry = null; connect(); }, 3000); return; }
      ui.setConn('err', '未连接');
      if (err && (err.code === 'TIMEOUT' || err.code === 'BUSY')) ui.veil('AE 一直在忙', 'AE 还在渲染或计算，德芙连不上它。等 AE 空下来后点「重新连接」。', true);
      else ui.veil('没有连接到 AE', err.message || String(err), true);
    }).then(function () { connectionPending = null; $('veilBtn').disabled = false; });
    return connectionPending;
  }
  // The 2.8.1 recovery contract, this module's share of it: a camera change whose reply never came back (the panel was closed or
  // reloaded meanwhile) is looked up by its request id once connected — a finished scene or move is bound, one AE never ran is
  // said to be not run, one AE may still be doing keeps the veil until the next connection asks again, and one AE can no longer
  // answer (it restarted, the receipt was evicted, a partial result) is settled, said once and released: there is nothing left to
  // learn and no button to press (2.8.5 released on every connection). Nothing is sent again by itself. A preparation the page
  // lost (its local analysis died with the page) is only cleaned up. Every change this panel sends is its own to look up (review r2:
  // update / toggle / remove as much as cam*; a remove's result binds nothing). A job whose frames never came is tried once more
  // at the next connection and then let go of behind a note: AE will not write them because the panel asks again.
  // (TIMEOUT: AE did not answer the query; bridge.js turns BUSY and the other failures of the query into it. inProgress: AE
  // remembers the start of the change and not its end, which it answers only while a reload runs inside it.)
  function stillRunning(err) { var o = err && err.outcome; return !!(err && (err.code === 'TIMEOUT' || (o && o.state === 'inProgress'))); }
  var LEFT = '这次运镜准备的画面一直没写完，资源先留在工程里，下次连接再试（看过合成就可以继续）';
  function recoverOwn() {
    var t = window.DoveTransport, entries = t && t.unsettled ? t.unsettled().filter(function (e) { return e && e.module === 'module'; }) : [];
    if (!entries.length) {
      if (state.cleanup) {
        // behind its own veil the retry is the page's whole business; released (LEFT, review r3), the panel is in use meanwhile: the
        // retry runs quiet, touches neither the progress bar nor state.uncertain, and forgets the job only when it is still the same one
        var left = state.cleanup, behind = state.uncertain;
        if (behind) return cleanupJob(left).then(function () { state.uncertain = false; }, function () { state.uncertain = false; toast(LEFT, 'warn', 6000); });
        // (review r4) and it does not hold the connection either: the status, the sweep and the veil's button go on while it waits; one at a time
        if (!state.retrying) { state.retrying = left; cleanupJob(left, true).then(function () { if (state.cleanup === left) state.cleanup = null; }, function () {}).then(function () { state.retrying = null; }); }
        return Promise.resolve();
      }
      state.uncertain = false; return Promise.resolve();
    }
    state.uncertain = true; ui.veil('结果未知', '正在向 AE 查询上一次操作的结果，请稍候。', true);
    var chain = Promise.resolve(), unknown = false;
    entries.forEach(function (entry) {
      chain = chain.then(function () {
        return t.recover(entry).then(function (data) {
          if (entry.action === 'camPrepare' || entry.action === 'camDepthPrepare') return cleanupJob(data).catch(function () {});
          if (data && typeof data.targetId === 'number' && data.params) { bind(data); if (data.hint) toast(data.hint, 'warn', 5200); }
        }, function (err) {
          if (err && err.unknownOutcome && stillRunning(err)) { unknown = true; failed(err); return; }
          if (err && err.unknownOutcome && t && typeof t.settle === 'function') t.settle(entry.id);
          toast((err && err.message ? err.message : String(err)) + (err && err.unknownOutcome ? '（看过合成就可以继续）' : ''), err && err.unknownOutcome ? 'warn' : 'err', 6000);
        });
      });
    });
    return chain.then(function () { if (!unknown) state.uncertain = false; });
  }
  // A reconnect can show old work; cleanup is an explicit choice.
  function showJobs(){
    if(PREVIEW||state.locked||state.uncertain||state.task)return;
    return request('camJobs',{}).then(function(v){$('cameraJobsBar').hidden=!(v&&v.jobs&&v.jobs.length);}).catch(function(){});
  }
  function sweepJobs() {
    if (PREVIEW || state.uncertain || state.locked || state.task || state.sweeping) return Promise.resolve();
    state.sweeping = true;
    return request('camJobs', {}).then(function (r) {
      var chain = Promise.resolve(), left = 0, done = 0;
      ((r && r.jobs) || []).forEach(function (job) {
        if ((state.cleanup && state.cleanup.job === job.job) || (state.retrying && state.retrying.job === job.job)) return;   // (review r5) nor the one the background retry waits on
        chain = chain.then(function () { return cleanupJob(job, true).then(function () { done++; }, function () { left++; }); });
      });
      return chain.then(function () {
        if (done) toast('已清理上次留下的 ' + done + ' 份运镜准备件', 'ok', 3200);
        if (left) toast('上次留下的运镜准备件里有 ' + left + ' 份的画面一直没写完，先留在工程里（看过合成就可以继续）', 'warn', 6000);
      });
    }).catch(function () {}).then(function () { state.sweeping = false; });
  }
  // The embedded camera and the parent share a Rust worker but observe
  // the host independently. Never inherit a stale transition's binding.
  function cameraContext() {
    var t=state.target, r=state.rig;
    return {camera:true,projectKey:state.projectKey,dt:state.frameDuration,time:state.time,
      cameraTarget:t&&t.id,cameraSource:t&&t.sourceId,cameraIn:t&&t.inPoint,cameraOut:t&&t.outPoint,
      cameraRig:r&&r.uid,cameraSelection:state.camId,selection:[t&&t.id,r&&r.id,state.camId].join('/')};
  }
  function request(action,payload) {
    if(PREVIEW||!window.DoveRust||/^(hello|camJobs|camCancel|camStatus|outcome|recoveryState)$/.test(action))return ui.request(action,payload);
    var q=Object.assign({},payload),b=state.bound,ctx=q.expect||cameraContext();
    if(!ctx.projectKey||ctx.projectKey!==state.projectKey)
      return Promise.reject(Object.assign(Error('工程已变化，请重新选择运镜。'),{code:'PROJECT_CHANGED'}));
    if(b && q.targetId && /^(update|toggle|remove)$/.test(action)){
      var self=q.targetId===b.targetId,subject=self?b:b.rig;
      if(!subject||(!self&&subject.id!==q.targetId)||!subject.sig||!(self?subject.instanceUid:subject.uid))
        return Promise.reject(Object.assign(Error('运镜身份不完整，请重新选层。'),{code:'TARGET_CHANGED'}));
      q.expectSig=subject.sig;
      ctx.cameraUid=self?subject.instanceUid:subject.uid;
    }
    q.expect=ctx;
    q.intentRevision=state.revision;
    return ui.request(action,q);
  }
  function observingEdit() {
    return !!(state.applying||state.task||state.syncing||state.toggling||state.removing||state.sweeping||
      state.inflight.self||state.inflight.rig||state.pending.self||state.pending.rig||timers.armedself||timers.armedrig);
  }
  function paintSync() {
    var bar=$('cameraSyncBar');
    bar.hidden=!state.syncRig;
    $('cameraSyncBtn').disabled=!!(observingEdit()||state.locked||state.uncertain);
  }
  function retireTarget() {
    clearLensChoice();
    state.projectKey='';state.compId=null;state.time=0;state.compName='';state.camId=null;state.seenCamId=null;
    state.syncRig=null;state.syncSig=null;state.target=null;state.rig=null;
    state.revision++;state.readSeq=(state.readSeq||0)+1;
    unbind();renderChip();paintSync();
  }
  function refreshStatus() {
    if (state.locked || state.uncertain || ui.active === false) return;
    if (!state.connected) return connect();
    if (state.watching||observingEdit())return;
    var before=state.bound,seq=state.revision,ask={targetId:before?before.targetId:null};
    state.watching=true;
    function current() {
      return ui.active!==false && !state.locked && !state.uncertain && !observingEdit() && state.bound===before && seq===state.revision;
    }
    return request('camStatus',ask).then(function (st) {
      if(!current())return;
      var changed=state.compId!==st.compId||state.projectKey!==st.projectKey;
      if(changed)retireTarget();
      state.projectKey=st.projectKey;state.compId=st.compId;state.time=st.time;state.compName=st.compName;
      state.fps=st.fps||30;state.frameDuration=st.frameDuration||1/state.fps;state.target=st.target||null;
      state.rig=st.rig||null;state.camId=st.camId||null;
      state.syncRig=st.syncRig||null;state.syncSig=st.syncSig||null;
      ui.frames.fps=state.fps;ui.frames.render();renderChip();paintSync();
      if(state.bound && (st.targetAlive===false||st.compId!==state.bound.compId))unbind();
      var moved=st.camId!==state.seenCamId;state.seenCamId=st.camId;
      if(st.camId && (!state.bound||(moved&&st.camId!==state.bound.targetId)))return read(st.camId,st.compId);
      if(state.bound&&st.targetSig&&state.bound.sig!==st.targetSig&&!$('groups').querySelector('input:focus')){
        return read(state.bound.targetId,st.compId);
      }
    }).catch(function (e) {
      if(current()&&e&&/^(NO_COMP|PROJECT_CHANGED|COMP_CHANGED)$/.test(e.code))retireTarget();
    }).then(function(){state.watching=false;},function(){state.watching=false;});
  }
  function read(targetId, compId) {
    var key=state.projectKey,rev=state.revision,seq=state.readSeq=(state.readSeq||0)+1;
    function current(){return state.readSeq===seq&&state.projectKey===key&&state.compId===compId&&rev===state.revision&&ui.active!==false&&!observingEdit();}
    return request('read',{targetId:targetId,compId:compId}).then(function(data){
      if(current()&&data.compId===compId&&data.targetId===targetId&&(!key||data.projectKey===key))bind(data);
    }).catch(function(e){if(current())failed(e);});
  }
  function syncCamera() {
    if(!state.syncRig||!state.syncSig||observingEdit()||state.locked||state.uncertain||ui.active===false)return;
    state.syncing=true;paintSync();
    var cmd={compId:state.compId,targetId:state.syncRig,expectSig:state.syncSig};
    return request('camSync',cmd).then(function(v){
      state.syncRig=null;state.syncSig=null;toast(v.fixed?'已同步运镜条，可在 AE 中撤销':'运镜条已同步','ok');
    }).catch(failed).then(function(){state.syncing=false;paintSync();refreshStatus();});
  }
  var removal = null;
  function cancelRemoval() {
    clearTimeout(timers.remove); removal = null;
    var b = $('removeBtn');
    if (b) { b.classList.remove('is-danger'); b.title = isRig() ? '删除整个空间（所有运镜一起）' : '删除这段运镜'; }
  }
  function removeCurrent() {
    var origin = ticket();
    if (!currentTicket(origin) || state.applying || state.removing || state.toggling) return;
    var b = $('removeBtn'), rig = isRig();
    if (!removal || !currentTicket(removal.origin) || removal.rig !== rig || Date.now() - removal.at > 2200) {
      cancelRemoval();
      removal = {origin:origin, rig:rig, at:Date.now()};
      b.classList.add('is-danger'); b.title = rig ? '再点一次删除整个空间' : '再点一次删除';
      timers.remove = setTimeout(cancelRemoval, 2200); return;
    }
    cancelRemoval(); state.removing = true;
    settled().then(function () {
      if (!currentTicket(origin)) return;
      return request('remove', {targetId:origin.targetId, compId:origin.compId}).then(function () {
        if (currentTicket(origin)) unbind();
        toast(rig ? '已删除空间（AE 里可撤销）' : '已删除这段运镜（AE 里可撤销）', 'ok'); refreshStatus();
      });
    }).catch(function (err) { if (currentTicket(origin) || (err && err.unknownOutcome)) failed(err); })
      .then(function () { state.removing = false; });
  }
  function unbind() { if (!state.bound) return; cancelRemoval(); state.bound = null; state.params = null; state.rigParams = null; renderBound(); }
  function bind(data) {
    if(data&&data.projectKey&&state.projectKey&&state.projectKey!==data.projectKey){refreshStatus();return;}
    if(!data||!/^cam-(rig|move)$/.test(data.mode))return;
    if(data.projectKey)state.projectKey=data.projectKey;
    cancelRemoval();
    state.bound = data; state.params = clone(data.params); state.rigParams = data.mode === 'cam-rig' ? state.params : clone(data.rig && data.rig.params ? data.rig.params : {});
    state.revision++; ui.curves.point = -1;
    renderBound();
    if (ui.page === 'library') ui.go('adjust');
  }

  // ---------- chip / pages ----------
  function onPage(page) { if (page !== 'library') clearLensChoice(); renderChip(); if (page === 'adjust') renderBound(); }
  function renderChip() {
    if (lensChoice && !sameLensContext(lensChoice.context)) clearLensChoice();
    var chip = $('chip'), text = '';
    if (ui.page === 'library') {
      if (state.target) text = (state.rig ? '已有空间 · ' : '') + state.target.name;
      else if (state.connected && state.compId) text = '播放头下面没有画面';
      chip.classList.toggle('is-free', !state.target);
    } else if (state.bound) { text = ui.shortName(state.bound.rig ? state.bound.rig.sourceName || state.bound.name : state.bound.name); chip.classList.remove('is-free'); }
    chip.hidden = !text; $('chipText').textContent = text; chip.title = text;
  }

  // ---------- library ----------
  function cardParams(preset) {
    var p = {type:preset.type, focal:settings.focal, parallax:settings.parallax, edge:settings.edge, durationFrames:ui.frames.get(), hold:1, curve:P.curves[preset.params.curve || 0].pts}, k;
    for (k in moveDefs) if (ui.own(moveDefs, k)) p[k] = moveDefs[k][4];
    for (k in preset.params) if (ui.own(preset.params, k) && k !== 'curve') p[k] = preset.params[k];
    return p;
  }
  function renderLibrary() {
    clearLensChoice();
    var cats = $('cats'), grid = $('grid');
    cats.textContent = ''; grid.textContent = ''; cardViews = [];
    P.categories.forEach(function (c) {
      var b = el('button', 'cat' + (c.id === state.cat ? ' is-active' : ''), c.name);
      b.addEventListener('click', function () { state.cat = c.id; renderLibrary(); });
      cats.appendChild(b);
    });
    if (!thumbR && V.supported()) try { thumbR = new V.Renderer(320, 180); } catch (e) { thumbR = null; }
    P.moves.forEach(function (preset) {
      if (state.cat !== 'all' && preset.cat !== state.cat) return;
      var card = el('button', 'card'), cv = el('canvas'), name = el('div', 'name');
      cv.width = 320; cv.height = 180;
      name.appendChild(el('span', '', preset.name));
      if (preset.type === 'dollyZoom') name.appendChild(el('small','lens-badge','需分层'));
      else if (preset.fast) name.appendChild(el('small', '', '快'));
      card.appendChild(cv); card.appendChild(name); card.title = preset.type === 'dollyZoom' ? '主体和背景要分层。只有平面时幅度可能没有视觉差别。' : (preset.hint || preset.name);
      var view = {preset:preset, params:cardParams(preset), card:card, ctx:cv.getContext('2d')};
      still(view);
      card.addEventListener('mouseenter', function () { ui.hover = view; view.t0 = performance.now(); ui.kick(); });
      card.addEventListener('mouseleave', function () { if (ui.hover === view) ui.hover = null; still(view); });
      card.addEventListener('click', function () { applyMove(view); });
      grid.appendChild(card); cardViews.push(view);
    });
    markCurrent();
    V.load().then(function () { cardViews.forEach(still); });
  }
  function still(view) { if (thumbR) view.ctx.drawImage(thumbR.frame(view.params, V.stillTime(view.params)), 0, 0); }
  function markCurrent() {
    var id = state.bound && state.bound.preset;
    cardViews.forEach(function (v) { v.card.classList.toggle('is-current', v.preset.id === id); v.card.classList.toggle('is-busy', state.applying === v); });
  }
  // 05 Q6 (3.3 S7): a move the engine started earlier than the playhead because the picture ends within four frames of it says so
  function withHint(text, data) {
    if (data && data.type === 'dollyZoom' && data.rig && data.rig.params && (data.rig.layered === false || (data.rig.layered == null && !data.rig.params.split)))
      text += ' · 当前没有有效视差。请检查视差数值或前后景分层';
    return data && data.hint ? text + ' · ' + data.hint : text;
  }
  // The zoom can only show parallax on multiple visible planes. Give
  // editors an option to layer this shot without changing their defaults.
  var lensChoice = null;
  function clearLensChoice() {
    lensChoice = null;
    var box = $('cameraChoice');
    if (box) { box.hidden = true; box.textContent = ''; }
  }
  function lensContext() {
    return [state.compId, state.target && state.target.id, state.rig && state.rig.id, Math.round(state.time * state.fps),state.projectKey];
  }
  function sameLensContext(v) {
    return v[4]===state.projectKey && v[0] === state.compId && state.target && v[1] === state.target.id &&
      v[2] === (state.rig && state.rig.id) && v[3] === Math.round(state.time * state.fps);
  }
  function showLensChoice(view) {
    clearLensChoice();
    var area = $('cameraChoice'), buttons = el('div','lens-actions');
    var existing = !!state.rig, key = {view:view, context:lensContext(), pending:false};
    lensChoice = key;
    var msg = existing ? '已有镜头缺少有效视差。可以先打开调节，检查前后景和视差。'
                       : '希区柯克需要前后景。可只为这次识别主体，让背景有独立的运动。';
    if (!existing && settings.parallax === 0) msg += ' 本次分层会把视差从 0 调到 50%，不改默认值。';
    area.appendChild(el('b','', '希区柯克 · 分层'));
    area.appendChild(el('p','',msg));
    function current() {
      return lensChoice === key && !area.hidden && ui.active !== false && ui.page === 'library' &&
        state.connected && !state.locked && !state.uncertain && !state.applying && sameLensContext(key.context);
    }
    function enter(choice) {
      if (!current() || key.pending) return;
      key.pending = true;
      request('camStatus', {}).then(function (now) {
        if (lensChoice !== key) return;
        var c = key.context;
        if (!current() || now.projectKey!==c[4] || (now.rig && now.rig.layered) || !now.target || now.target.id !== c[1] || now.compId !== c[0] ||
            (now.rig && now.rig.id) !== c[2] || c[3] !== Math.round(now.time * now.fps)) {
          clearLensChoice(); toast('镜头或时间已变化，请重新选运镜。','warn',3000); refreshStatus(); return;
        }
        clearLensChoice();
        if (choice === 'inspect') return read(c[2],c[0]);
        applyMove(view,choice);
      }).catch(function (err) { if (lensChoice === key) { clearLensChoice(); failed(err); } });
    }
    function add(id,name,act,primary) {
      var b=el('button',primary?'chip-btn is-active':'chip-btn',name);
      b.id=id; b.type='button'; b.addEventListener('click',act); buttons.appendChild(b);
      return b;
    }
    var main = add('lensPrimary', existing ? '打开镜头' : '仅本次分层', function () { enter(existing ? 'inspect' : 'split'); }, true);
    add('lensFlat', existing ? '仍用已有空间' : '仅用平面', function () { enter('flat'); });
    add('lensCancel','取消',function () { if (lensChoice === key) { clearLensChoice(); view.card.focus(); } });
    area.appendChild(buttons); area.hidden=false;
    area.scrollIntoView({block:'nearest'}); main.focus();
  }
  function needsLayers(type,rig,split) {
    if (type !== 'dollyZoom') return false;
    return rig ? rig.layered !== true : !split || settings.parallax === 0;
  }
  function applyMove(view, lensMode) {
    if (!state.connected || state.locked || state.uncertain || state.applying) return;
    if (!state.target) { toast('播放头下面没有可以运镜的画面：选中一个图层，或把播放头放到它上面', 'warn', 3400); return; }
    if (!lensMode && needsLayers(view.preset.type,state.rig,settings.split)) { showLensChoice(view); return; }
    clearLensChoice();
    var splitForShot = lensMode === 'split' || (!lensMode && !!settings.split);
    var preset = view.preset, move = {type:preset.type, params:clone(preset.params), preset:preset.id, name:preset.name};
    if (typeof move.params.curve === 'number') move.params.curve = P.curves[move.params.curve].pts;
    if (state.rig) {
      state.applying = view; markCurrent();
      request('camAdd', {compId:state.compId, rigId:state.rig.id, move:move, frames:ui.frames.get()}).then(function (data) {
        bind(data); toast(withHint('已加上 ' + preset.name + (data.depth > 1 ? ' · 这段画面共 ' + data.depth + ' 段运镜' : ''), data), 'ok', data.hint ? 5200 : 3000);
      }).catch(failed).then(function () { state.applying = null; markCurrent(); refreshStatus(); });
      return;
    }
    // Depth-only runs need frames too. Keep the one-shot choice for
    // this task even if a setting is changed while the runner is busy.
    var depthForShot = lensMode !== 'flat' && !!settings.layers;
    if (!PREVIEW && (splitForShot || depthForShot)) {
      var pre = null; try { pre = rotoRunner(); } catch (noNode) { pre = null; }
      if (pre && typeof pre.check === 'function') { try { if (splitForShot) pre.check({root:window.DoveTransport.root(), depth:false}); if (depthForShot) pre.check({root:window.DoveTransport.root(), depth:true}); } catch (ePre) { toast(ePre && ePre.message ? ePre.message : String(ePre), 'err', 5200); return; } }   // (review r2 F3) the masks' needs first, then the depth's, as the late path meets them
    }
    rigRun(view, move, splitForShot, lensMode === 'split' && settings.parallax === 0 ? 50 : settings.parallax, depthForShot);
  }
  // First move on a picture: render it, find its subject (the Roto engine), build the scene, add the move.
  function rigRun(view, move, splitForShot, parallax, depthForShot) {
    var job = null, t0 = Date.now(), compId = state.compId, rp = {focal:settings.focal, parallax:parallax, split:splitForShot ? 1 : 0, edge:settings.edge, blur:settings.blur ? 1 : 0, dof:0, aperture:40, layers:depthForShot ? 1 : 0}, subject = null;
    var click=cameraContext(),frames=ui.frames.get();
    beginTask(view); ui.progress('准备画面', 0);
    var plat = platform(), maxFrames = plat === 'win32' ? 120 : 600;
    request('camPrepare', {compId:compId, targetId:state.target.id, params:rp, maxFrames:maxFrames, expect:click}).then(function (j) {
      job = j; checkCancelled();
      if (j.noMasks) { ui.progress('搭建空间', 0.9); return null; }
      ui.progress('渲染 ' + j.frames + ' 帧画面', 0.04);
      rotoLog(j, '运镜开始：' + j.frames + ' 帧（每 ' + j.stride + ' 帧取一张）' + (j.size ? ' ' + j.size.join('x') : '') + ' · 德芙 ' + ((schema && schema.version) || ''));
      if (!splitForShot && depthForShot) return runDepth(j, null, 0.05, 0.85);
      return runEngine(j, function (m) {
        if (m.stage === 'frames') ui.progress('渲染画面 ' + m.done + '/' + m.total, 0.04 + 0.3 * m.done / m.total);
        else if (m.stage === 'load') ui.progress(m.done ? '抠图模型已加载' : '加载抠图模型（第一次会慢一些）', 0.34);
        else if (m.stage === 'subject-a') ui.progress('识别主体 ' + m.done + '/' + m.total, 0.34 + (depthForShot ? 0.3 : 0.55) * m.done / m.total);
        else if (m.stage === 'subject') ui.progress('定位主体', depthForShot ? 0.64 : 0.92);
      }).then(function (r) {
        subject = r && r.subject ? r.subject : null;
        checkCancelled();
        if (!depthForShot) return null;
        return runDepth(j, subject, 0.65, 0.3);
      });
    }).then(function () {
      checkCancelled(); committing(); ui.progress('搭建空间', 0.95);
      return request('camBuild', {job:job.job, compId:compId, move:move, frames:frames, expect:click});
    }).then(function (data) {
      bind(data);
      toast(withHint('已把「' + ui.shortName(data.rig ? data.rig.sourceName : '') + '」变成空间，加上 ' + move.name + ' · ' + Math.round((Date.now() - t0) / 100) / 10 + ' 秒', data), 'ok', data.hint ? 5600 : 3600);
      if (data.rig && data.rig.split && !data.rig.masks && !data.rig.depth) setTimeout(function () { toast('没有认出主体，这段先按整幅画面运镜', 'warn', 3600); }, data.hint ? 5700 : 3700);
    }).catch(function (err) {
      var msg = err && err.message ? err.message : String(err), file = rotoLog(job, '运镜失败：' + msg + (err && err.stderr ? ' | ' + String(err.stderr).replace(/\s+/g, ' ').slice(-1500) : ''));
      var finish = function () { if (err && err.code === 'CANCELLED') toast('已取消这次运镜', 'warn', 2600); else if (!err || err.code || err.unknownOutcome || !file) failed(err); else toast(msg, 'err', 7000); };
      // a commit whose result is unknown leaves everything as it is: the next connection asks AE for the outcome. One the host
      // rolled back (review r2) left no job and no frames to wait for: the error is said at once, as in 2.8.5
      if (err && (err.unknownOutcome || err.rolledBack)) { finish(); return; }
      if (!job || job.noMasks || !job.inDir) { if (job) request('camCancel', {job:job.job}).catch(function () {}); finish(); return; }
      return cleanupJob(job).then(finish, function (left) { failed(withCause(left, msg)); });
    }).then(finishTask);
  }
  // the veil of a cleanup that could not finish names the failure it followed (review r2)
  function withCause(left, cause) { if (left && left.unknownOutcome && cause) left.message = cause + ' ' + left.message; return left; }
  function platform() { try { var n = window.cep_node; return n && n.process ? n.process.platform : (/Win/i.test(navigator.platform) ? 'win32' : 'darwin'); } catch (e) { return 'darwin'; } }
  function rotoRunner() {
    var node = window.cep_node;
    if (!node || !node.require) throw new Error('这个 AE 版本没有开放 Node，运镜无法识别主体。');
    return node.require(window.DoveTransport.root() + '/js/roto-runner.js');
  }
  function rotoLog(job, text) { if (PREVIEW) return null; try { return rotoRunner().log(job, text); } catch (e) { return null; } }
  // ---------- one task at a time, with its cancel button ----------
  function taskError(message) { var e = new Error(message); e.unknownOutcome = true; return e; }
  function beginTask(view) { state.applying = view; state.task = {cancelled:false, stop:null, phase:'preparing'}; var b = $('cameraCancelBtn'); if (b) { b.hidden = false; b.disabled = false; } markCurrent(); }
  function checkCancelled() { if (state.task && state.task.cancelled) { var e = new Error('已取消运镜处理'); e.code = 'CANCELLED'; throw e; } }
  // the cancel button stops the runner's child process, and the runner answers only once that process exited (js/roto-runner.js,
  // drainOnCancel): nothing of the job is removed while the model may still write into it
  function workerOptions(o) { var task = state.task; o.stopped = function () { return !task || task.cancelled; }; o.attach = function (stop) { if (task) { task.stop = stop; if (task.cancelled) stop(); } }; return o; }
  function committing() { if (state.task) state.task.phase = 'committing'; var b = $('cameraCancelBtn'); if (b) b.disabled = true; }
  function finishTask() { state.task = null; state.applying = null; var b = $('cameraCancelBtn'); if (b) b.hidden = true; markCurrent(); ui.progress(null); refreshStatus(); }
  function runEngine(job, onProgress) {
    if (PREVIEW) return window.DoveDemoHost.helper(job, onProgress).then(function () { return null; });
    return new Promise(function (resolve, reject) {
      var r; try { r = rotoRunner(); } catch (e) { reject(e); return; }
      r.run(workerOptions({root:window.DoveTransport.root(), job:job, sides:'a', fields:false, subject:true, version:(schema && schema.version) || '', progress:onProgress})).then(resolve, reject);
    });
  }
  // the depth maps of the rendered frames (the Mac helper with Core ML, the bundled Node with ONNX on Windows)
  function runDepth(job, subject, from, span) {
    if (PREVIEW) return window.DoveDemoHost.helper({inDir:'demo-depth'}, function () {}).then(function () { return null; });
    return new Promise(function (resolve, reject) {
      var r; try { r = rotoRunner(); } catch (e) { reject(e); return; }
      r.depth(workerOptions({root:window.DoveTransport.root(), job:job, sides:'a', subject:subject, version:(schema && schema.version) || '', progress:function (m) {
        if (m.stage === 'load') ui.progress(m.done ? '深度模型已加载' : '加载深度模型（第一次会慢一些）', from);
        else if (m.stage === 'depth') ui.progress('计算深度 ' + m.done + '/' + m.total, from + span * m.done / m.total);
      }})).then(resolve, reject);
    });
  }
  // depth layers for a scene that exists already (the composition is the one the scene was read from, whatever the viewer shows later)
  function depthRun(rigId, compId) {
    if (!state.connected || state.locked || state.uncertain || state.applying) return;
    var job = null, plat = platform(), maxFrames = plat === 'win32' ? 120 : 600;
    beginTask({depth:true}); ui.progress('渲染画面', 0.02);
    request('camDepthPrepare', {compId:compId, rigId:rigId, maxFrames:maxFrames}).then(function (j) {
      job = j; checkCancelled();
      return runDepth(j, j.subject, 0.05, 0.85);
    }).then(function () {
      checkCancelled(); committing(); ui.progress('分层', 0.95);
      return request('camDepthBuild', {compId:compId, rigId:rigId, job:job.job});
    }).then(function (data) {
      bind(data); toast('已按深度分层：近景、中景、远景', 'ok', 3200);
    }).catch(function (err) {
      var dmsg = err && err.message ? err.message : String(err); rotoLog(job, '深度失败：' + dmsg);
      var finish = function () { if (err && err.code === 'CANCELLED') toast('已取消深度分层', 'warn', 2600); else failed(err); };
      if (!job || !job.job || (err && (err.unknownOutcome || err.rolledBack))) { finish(); return; }
      return cleanupJob(job).then(finish, function (left) { failed(withCause(left, dmsg)); });
    }).then(finishTask);
  }
  // The frames AE still owes a job are waited for before anything of it is removed (2.8.5). 3.3 kept: frames that never came
  // are not taken for drained — the job stays as it is and is cleaned up at the next connection.
  function waitFrames(job) {
    if (PREVIEW || !job || job.noMasks || !job.inDir) return Promise.resolve();
    try { return rotoRunner().awaitFrames(job.inDir, job.frames, 120000, 'a').then(function (ready) { if (ready !== true) throw taskError('仍有画面没有写完，这次准备的资源先保留在工程里，重新连接后再清理。'); }); }
    catch (e) { return Promise.resolve(); }   // no runner (no Node): the cancel itself waits for the frames, as in 2.8.5
  }
  // quiet: the sweep's housekeeping shows no progress bar (a task of this page may be using it)
  function cleanupJob(job, quiet) {
    if (!job || !job.job) return Promise.resolve();
    if (!quiet) ui.progress('等 AE 写完画面后清理', 0.99);
    return waitFrames(job).then(function () { if (!quiet) state.cleanup = null; return request('camCancel', {job:job.job}).catch(function () {}); }, function (err) { if (!quiet) state.cleanup = job; throw err; })
      .then(function (r) { if (!quiet) ui.progress(null); return r; }, function (err) { if (!quiet) ui.progress(null); throw err; });
  }

  // ---------- adjust ----------
  function renderBound() {
    var has = !!(state.bound && state.params);
    $('adjustEmpty').hidden = has; $('adjustBody').hidden = !has;
    document.querySelector('.nav[data-page="adjust"]').classList.toggle('has-dot', has);
    renderChip(); markCurrent();
    if (!has) { ui.curves.draw(); ui.curves.grid(); return; }
    $('liveTitle').textContent = ui.shortName(state.bound.name);
    $('toggleBtn').classList.toggle('is-off', !state.bound.active);
    $('removeBtn').title = isRig() ? '删除整个空间（所有运镜一起）' : '删除这段运镜';
    renderStale(); renderLayers();
    if (!liveR && V.supported()) try { liveR = new V.Renderer(640, 360); } catch (e) { liveR = null; }
    renderGroups(); ui.curves.draw(); ui.curves.grid(); ui.wantsFrames = true; ui.kick();
  }
  function renderStale() {
    var b = state.bound, stale = !!(b && b.state === 'stale');
    $('staleBar').hidden = !stale;
    if (stale) $('staleText').textContent = b.reason || '画面有变动';
  }
  // the moves of this scene, top first, plus the scene itself
  function renderLayers() {
    var box = $('layers'), rig = state.bound && state.bound.rig, list = rig ? rig.moves || [] : [];
    box.textContent = ''; box.hidden = !rig;
    if (!rig) return;
    box.appendChild(el('span', 'layers-label', '这段画面'));
    list.forEach(function (l) {
      var b = el('button', 'layer-chip' + (l.id === state.bound.targetId ? ' is-current' : '') + (l.active ? '' : ' is-off'), ui.shortName(l.name));
      b.title = typeName(l.type) + ' · ' + ui.shortName(l.name);
      b.addEventListener('click', function () { if (l.id !== state.bound.targetId) settled().then(function () { return request('select', {targetId:l.id, compId:state.bound.compId}); }).then(bind).catch(failed); });
      box.appendChild(b);
    });
    var r = el('button', 'layer-chip' + (isRig() ? ' is-current' : ''), '镜头');
    r.title = '这段画面的 3D 空间和摄像机';
    r.addEventListener('click', function () { if (!isRig()) settled().then(function () { return request('select', {targetId:rig.id, compId:state.bound.compId}); }).then(bind).catch(failed); });
    box.appendChild(r);
  }
  function changed(kind, commitNow) { state.revision++; ui.kick(); if (commitNow) commit(kind); }
  // A response or a delayed gesture belongs to the exact binding that
  // created it. A new selection in the same composition is a new binding.
  function ticket() {
    var b = state.bound;
    return b && {compId:b.compId, targetId:b.targetId, model:state.params,projectKey:state.projectKey,uid:b.instanceUid};
  }
  function currentTicket(t) {
    return !!(t && state.bound && t.compId === state.bound.compId && t.targetId === state.bound.targetId &&
      t.projectKey===state.projectKey && t.uid===state.bound.instanceUid && t.model === state.params && state.params && !state.locked && !state.uncertain);
  }
  function commit(kind) {
    clearTimeout(timers[kind]); var target = ticket();
    timers['armed' + kind] = target;
    timers[kind] = setTimeout(function () { if (timers['armed' + kind] === target) doCommit(kind, target); }, 16);
  }
  function settled() {
    ['self', 'rig'].forEach(function (k) {
      var queued = timers['armed' + k];
      if (queued) { clearTimeout(timers[k]); doCommit(k, queued); }
    });
    return new Promise(function (resolve) { (function wait() { if (state.inflight.self || state.inflight.rig || state.pending.self || state.pending.rig) setTimeout(wait, 30); else resolve(); })(); });
  }
  function doCommit(kind, intent) {
    if (timers['armed' + kind] === intent) timers['armed' + kind] = null;
    if (!currentTicket(intent)) return;
    if (state.inflight[kind]) { state.pending[kind] = intent; return; }
    var target = state.bound, rev = state.revision, own = kind === 'self' || isRig();
    var id = own ? target.targetId : (target.rig && target.rig.id), sent = clone(own ? state.params : state.rigParams);
    if (typeof id !== 'number') return;
    state.inflight[kind] = true; sync('busy');
    request('update', {targetId:id, compId:target.compId, params:sent}).then(function (data) {
      if (!currentTicket(intent) || data.compId !== intent.compId || data.targetId !== id) return;
      var hadDepth = !!(state.bound.rig && state.bound.rig.depth);
      var redraw = rev === state.revision && own && isMove() && data.params.durationFrames !== sent.durationFrames;
      if (own) {
        state.bound = data;
        if (rev === state.revision) adopt(state.params, data.params);
        if (isRig()) state.rigParams = state.params;
        $('liveTitle').textContent = ui.shortName(data.name); $('toggleBtn').classList.toggle('is-off', !data.active);
      } else if (state.bound.rig && state.bound.rig.id === id) {
        if (data.rig && data.rig.id === id) state.bound.rig = data.rig;
        state.bound.rig.params = data.params;
        if (rev === state.revision) adopt(state.rigParams, data.params);
      }
      if (hadDepth !== !!(state.bound.rig && state.bound.rig.depth)) {
        state.rigParams.layers = state.bound.rig && state.bound.rig.depth ? 1 : 0;
        redraw = true;
      }
      if (redraw) renderGroups();
      sync('ok'); renderStale(); markCurrent();
    }).catch(function (err) {
      if (currentTicket(intent)) {
        if (state.bound.rig && state.rigParams) state.rigParams.layers = state.bound.rig.depth ? 1 : 0;
        if (err && err.code === 'CAMERA_PLANE' && !err.unknownOutcome && !err.partialMutation && rev === state.revision) {
          // The host rejected this framing and restored its previous graph.
          // Do not replace a draft that belongs to a later gesture.
          if (own) state.params = clone(state.bound.params);
          if (isRig()) state.rigParams = state.params;
          else if (!own && state.bound.rig) state.rigParams = clone(state.bound.rig.params);
          renderGroups(); ui.kick();
        }
        sync('err'); failed(err);
      } else if (err && err.unknownOutcome) failed(err);
    }).then(function () {
      state.inflight[kind] = false;
      var next = state.pending[kind]; state.pending[kind] = false;
      if (next) doCommit(kind, next);
    });
  }
  function adopt(into, fresh) { var k; for (k in fresh) if (ui.own(fresh, k)) into[k] = clone(fresh[k]); }
  function sync(kind) { var s = $('sync'); s.className = 'sync is-' + kind; clearTimeout(timers.sync); if (kind === 'ok') timers.sync = setTimeout(function () { s.className = 'sync'; }, 1200); }
  // Keep the reset transaction local to the camera document. Each row has
  // exactly one model and one writer, even when a move also shows rig rows.
  var cameraRows = new WeakMap();
  function slider(key, store, kind, label, paintPose) {
    var d = defOf(key); if (label) d.label = label;
    if (kind === 'self' && state.bound) d.def = window.DoveParameter.fallback(d,P.find(state.bound.preset));
    var model = store(), origin = ticket();
    var optional = typeof paintPose === 'function', present = optional && ui.own(model, key);
    var row = ui.slider(d, function () { return optional && typeof model[key] !== 'number' ? 0 : model[key]; }, function (v, commitNow) {
      if (model !== store() || !currentTicket(origin) || state.removing) return;
      if (optional && !present && v === 0 && !commitNow) delete model[key];
      else model[key] = v;
      if (optional && commitNow) present = true;
      if (paintPose) paintPose();
      changed(kind, commitNow);
    });
    if (row && typeof row.setAttribute === 'function') {
      row.setAttribute('data-param',key);
      cameraRows.set(row,{spec:d, store:store, model:model, origin:origin, kind:kind});
    }
    return row;
  }
  window.DoveCameraResetGroup = function (groupNode) {
    if (!groupNode || groupNode.parentNode !== $('groups') || !groupNode.isConnected || !state.connected ||
        ui.active === false || ui.page !== 'adjust' || state.removing || state.applying || state.task ||
        state.locked || state.uncertain || state.syncing || !state.bound || state.compId !== state.bound.compId) return false;
    if (state.inflight.self || state.inflight.rig || state.pending.self || state.pending.rig ||
        timers.armedself || timers.armedrig || $('groups').querySelector('input:focus')) {
      toast('上一项调节还在确认中，请稍后再复位。','warn',1600);
      return false;
    }
    var rows = groupNode.querySelectorAll('.row.is-edited[data-param]'), updates = [], writer;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i], record = cameraRows.get(row);
      if (!record || record.model !== record.store() || !currentTicket(record.origin)) return false;
      var d = record.spec, key = d.key;
      if (key === 'durationFrames' || key === 'peak' || !row.getClientRects().length ||
          !row.querySelector('.restore-param:not(:disabled)') || !row.querySelector('input[type=range]:not(:disabled)')) continue;
      if ((writer && writer !== record.kind) || typeof d.def !== 'number' || !isFinite(d.def) ||
          d.def < d.min || d.def > d.max || typeof record.model[key] !== 'number') return false;
      if (d.def === record.model[key]) continue;
      writer = record.kind;
      updates.push(record);
    }
    if (!updates.length) return false;
    updates.forEach(function (entry) { entry.model[entry.spec.key] = entry.spec.def; });
    changed(writer,true);
    renderGroups();
    return true;
  };
  function selfStore() { return state.params; }
  function rigStore() { return state.rigParams; }
  function redrawEdge(picker, draw) {
    var hadFocus = picker.contains(document.activeElement), id=picker.id;
    draw();
    var next = $(id), button = next && next.querySelector('.is-active');
    if (hadFocus && button && document.activeElement===document.body) button.focus({preventScroll:true});
  }
  function edgeControl(id, options, current, change) {
    var picker = ui.seg(options, current, change);
    picker.id=id; picker.setAttribute('role','group'); picker.setAttribute('aria-label','补边');
    Array.prototype.forEach.call(picker.querySelectorAll('button'),function (button) {
      button.setAttribute('aria-pressed', String(button.classList.contains('is-active')));
    });
    return picker;
  }
  function renderGroups() {
    var root = $('groups'); root.textContent = '';
    var p = state.params, b = state.bound, body, type = b.type;
    if (isMove()) {
      body = ui.group(root, typeName(type), (P.find(b.preset) || {}).hint || '');
      body.appendChild(slider('amount', selfStore, 'self'));
      if (type === 'pan') { var dr = el('div', 'row'); dr.appendChild(el('label', '', '方向')); body.appendChild(dr); body.appendChild(ui.dirs(p.angle || 0, function (a) { p.angle = a; changed('self', true); renderGroups(); })); }
      if (type === 'rise') body.appendChild(ui.seg([[0, '上升'], [1, '下降']], p.side || 0, function (v) { p.side = v; changed('self', true); renderGroups(); }));
      if (type === 'orbit') body.appendChild(ui.seg([[0, '向左绕'], [1, '向右绕']], p.side || 0, function (v) { p.side = v; changed('self', true); renderGroups(); }));
      if (type === 'whip') body.appendChild(ui.seg([[0, '向左甩'], [1, '向右甩']], p.side || 0, function (v) { p.side = v; changed('self', true); renderGroups(); }));
      if (type === 'zoom') body.appendChild(ui.seg([[0, '推近'], [1, '拉远']], p.side || 0, function (v) { p.side = v; changed('self', true); renderGroups(); }));
      if (type === 'rotatePush') body.appendChild(slider('roll', selfStore, 'self'));
      if (type === 'impact') body.appendChild(slider('bounce', selfStore, 'self'));
      if (type === 'handheld') { body.appendChild(slider('freq', selfStore, 'self')); body.appendChild(slider('seed', selfStore, 'self')); }
      var tm = ui.group(root, '时间', '从这段运镜图层的起点开始');
      tm.appendChild(slider('durationFrames', selfStore, 'self'));
      // breathe and handheld always return to where they started: a hold switch would do nothing there (3.3)
      if (type === 'breathe' || type === 'handheld') ui.note(tm, '这段运镜结束后回到原位。');
      else ui.switchRow(tm, '之后保持', p.hold !== 0, function (v) { p.hold = v ? 1 : 0; changed('self', true); renderGroups(); }, '运镜结束后镜头停在终点，不弹回');
      if (type !== 'breathe' && type !== 'handheld') {
        var rhythm = ui.group(root, '节奏', '');
        var items = P.curves.map(function (c) { return {label:c.name, active:ui.curves.same(c.pts), onClick:function () { ui.curves.apply(c.pts); renderGroups(); }}; });
        items.push({label:'编辑曲线 ›', link:true, onClick:function () { ui.go('curves'); }});
        ui.chips(rhythm, items);
      }
      if (window.DoveMotionUI) {
        var origin = ticket(), poseRows = [], pose = ui.group(root, '相机姿态', '只影响本段，中间最强，首尾归零');
        var drawPose = window.DoveMotionUI.camera(body, pose, p, type, function () {
          return currentTicket(origin) && !state.removing && !state.task && !state.applying && ui.page === 'adjust';
        }, function (commitNow) {
          poseRows.forEach(function (row) { row.paint(); });
          changed('self', commitNow);
        });
        ['camYaw', 'camPitch', 'camRoll'].forEach(function (key) {
          var row = slider(key, selfStore, 'self', null, drawPose);
          poseRows.push(row); pose.appendChild(row);
        });
      }
    }
    var lens = ui.group(root, '镜头', isMove() ? '这段画面的空间，所有运镜共用' : '');
    var rp = state.rigParams, rk = isRig() ? 'self' : 'rig';
    lens.appendChild(slider('focal', rigStore, rk));
    lens.appendChild(slider('parallax', rigStore, rk));
    ui.switchRow(lens, '景深', !!rp.dof, function (v) { rp.dof = v ? 1 : 0; changed(rk, true); renderGroups(); }, '焦点对在主体上');
    if (rp.dof) lens.appendChild(slider('aperture', rigStore, rk));
    var er = el('div', 'row'); er.appendChild(el('label', '', '补边')); lens.appendChild(er);
    var gate = b.rig && b.rig.gate;
    var edges = gate ? [[2, '原片优先'],[0, '镜像'],[1, '推近']] : [[0, '镜像补边'],[1, '推近补边']];
    var edgePicker = edgeControl('cameraEdge', edges, rp.edge || 0, function (v) {
      if (v === rp.edge) return;
      rp.edge = v; changed(rk, true); redrawEdge(edgePicker, renderGroups);
    });
    lens.appendChild(edgePicker);
    if (rp.edge === 2 && gate) ui.note(lens, b.rig.depth ?
      '深度分层按合成范围计算，当前用镜像补边。关闭深度分层后恢复画外原片。' :
      '使用 ' + gate.width + ' × ' + gate.height + ' 的画外原片，超出可用范围再镜像。');
    ui.switchRow(lens, '运动模糊', rp.blur !== 0, function (v) { rp.blur = v ? 1 : 0; changed(rk, true); renderGroups(); });
    // depth: the background in near / mid / far cards from the depth model, fog by distance, a lens blur by the map
    var hasDepth = !!(b.rig && b.rig.depth), rigId = b.rig ? b.rig.id : null, boundCompId = b.compId;
    var depthTarget = ticket();
    var depthRow = ui.switchRow(lens, '深度分层', hasDepth, function (v) {
      if (!currentTicket(depthTarget) || state.removing || state.applying || !!(state.bound.rig && state.bound.rig.depth) !== hasDepth) return;
      if (v) { if (rigId !== null) settled().then(function () { if (currentTicket(depthTarget)) depthRun(rigId, boundCompId); }); }
      else { rp.layers = 0; changed(rk, true); }
    }, '背景按远近再分成三层，视差更真');
    if (hasDepth) {
      lens.appendChild(slider('fog', rigStore, rk)); lens.appendChild(slider('lensBlur', rigStore, rk));
      ui.note(lens, '深度来自 ' + (b.rig.depth.backend || '模型') + '；后期景深按深度图模糊，焦点在主体上。');
    } else if (b.rig && b.rig.depthError) ui.note(lens, '上次深度分层没有成功：' + b.rig.depthError);
    if (b.rig && hasDepth && !b.rig.masks) ui.note(lens, '镜头按深度分开近、中、远景，没有独立的主体遮罩。');
    else if (b.rig) ui.note(lens, (b.rig.split ? (b.rig.masks ? '主体和背景分成两层，运镜时有视差。' : '没认出主体，整幅画面一层。') : '整幅画面一层（设置里关了主体分层）。') + ' 想改分层方式：删掉这个空间后在设置里改，再重新添加。');
  }
  function liveParams() {
    var p = state.params, rp = state.rigParams || {}, b = state.bound, q;
    if (isMove()) q = {type:b.type, amount:p.amount, side:p.side, angle:p.angle, roll:p.roll, bounce:p.bounce, freq:p.freq, seed:p.seed, curve:p.curve, durationFrames:p.durationFrames, hold:p.hold};
    else q = {type:'breathe', amount:35, durationFrames:48, hold:1, curve:P.curves[0].pts};
    if (isMove() && window.DoveCamMath && window.DoveCamMath.extendMotion) window.DoveCamMath.extendMotion(p, q, b.type);
    q.focal = rp.focal; q.parallax = rp.parallax; q.edge = rp.edge;
    return q;
  }

  // ---------- settings ----------
  function renderSettings() {
    var body = $('settingsBody'); body.textContent = '';
    ui.switchRow(body, '界面动效', settings.motion !== false, function (v) { settings.motion = v; ui.saveSettings(); document.documentElement.classList.toggle('reduce-motion', !v); renderSettings(); });
    ui.note(body, '下面是新建空间时的默认值；已经建好的空间在调节页改。');
    ui.switchRow(body, '主体分层', !!settings.split, function (v) { settings.split = v; ui.saveSettings(); renderSettings(); }, '自动认出主体，和背景分成两层');
    var er = el('div', 'setting'); er.appendChild(el('span', 'label', '补边'));
    var edgePicker = edgeControl('cameraEdgeDefault', [[2, '原片优先'], [0, '镜像'], [1, '推近']], settings.edge || 0, function (v) {
      if (v === settings.edge) return;
      settings.edge = v; ui.saveSettings(); redrawEdge(edgePicker, renderSettings);
    });
    er.appendChild(edgePicker); body.appendChild(er);
    if (settings.edge === 2) ui.note(body, '原片优先会用到画框外的素材。没有可用余量、构图有动画或开启深度分层时用镜像。');
    body.appendChild(ui.slider(defOf('focal'), function () { return settings.focal; }, function (v) { settings.focal = v; ui.saveSettings(); }));
    body.appendChild(ui.slider(defOf('parallax'), function () { return settings.parallax; }, function (v) { settings.parallax = v; ui.saveSettings(); }));
    ui.switchRow(body, '运动模糊', settings.blur !== false, function (v) { settings.blur = v; ui.saveSettings(); renderSettings(); });
    ui.switchRow(body, '深度分层', !!settings.layers, function (v) { settings.layers = v; ui.saveSettings(); renderSettings(); }, '独立计算近、中、远景，可与主体分层一起使用');
  }

  // ---------- wiring ----------
  function init() {
    document.addEventListener('keydown', function (e) {
      if (lensChoice && e.key === 'Escape' && !e.isComposing) {
        e.preventDefault(); var trigger=lensChoice.view.card;
        clearLensChoice(); trigger.focus();
      }
    });
    $('cameraSyncBtn').addEventListener('click',syncCamera);
    $('cameraJobsBtn').addEventListener('click',function(){
      if(observingEdit()||state.locked||state.uncertain)return;
      sweepJobs().then(function(){showJobs();refreshStatus();});
    });
    var cancelBtn = $('cameraCancelBtn');
    if (cancelBtn) cancelBtn.addEventListener('click', function () {
      if (!state.task || state.task.phase === 'committing') return;
      state.task.cancelled = true; this.disabled = true; ui.progress('正在取消，等待工作进程退出', 0.99);
      if (state.task.stop) try { state.task.stop(); } catch (stopError) { toast('停止分析失败：' + (stopError && stopError.message ? stopError.message : stopError), 'err'); }
    });
    if (!ui.embedded) { K.mount($('seal'), {guard:true, pad:1}); K.mount($('aboutSeal'), {pad:2}); }
    K.onLock(function () { state.locked = true; ui.veil('署名组件异常', '德芙已停止工作，请重新安装。', false); });
    ui.curves.init({library:P.curves, missing:'先选中一段运镜。', get:function () { return isMove() && state.params && state.params.curve ? state.params.curve : null; },
      set:function (pts) { state.params.curve = pts; }, onChange:function (commitNow) { changed('self', commitNow); if (commitNow) renderGroups(); }});
    $('toggleBtn').addEventListener('click', function () {
      var t = ticket();
      if (!currentTicket(t) || state.applying || state.removing || state.toggling) return;
      state.toggling = true;
      settled().then(function () {
        if (!currentTicket(t)) return;
        return request('toggle', {targetId:t.targetId, compId:t.compId, enabled:!state.bound.active}).then(function (data) {
          if (currentTicket(t)) { bind(data); toast(data.active ? '已启用' : '已停用', 'ok'); }
        });
      }).catch(function (err) { if (currentTicket(t) || (err && err.unknownOutcome)) failed(err); })
        .then(function () { state.toggling = false; });
    });
    $('removeBtn').addEventListener('click', removeCurrent);
    $('reattachBtn').addEventListener('click', function () { toast('画面变了：删掉这个空间后重新添加即可', 'warn', 3600); });
    renderSettings(); ui.curves.grid();
    ui.onFrame(function (now,quietFrame) {
      if (quietFrame && ui.hover && thumbR && ui.page==='library') { still(ui.hover); return false; }
      if (ui.hover && thumbR && ui.page === 'library') { ui.hover.ctx.drawImage(thumbR.frame(ui.hover.params, (now - ui.hover.t0) / 1000 + 0.15), 0, 0); return true; }
      if (ui.page === 'adjust' && liveR && state.params) {
        var cv = $('live'); if (cv.width !== 640) { cv.width = 640; cv.height = 360; }
        var current=liveParams();
        cv.getContext('2d').drawImage(liveR.frame(current, quietFrame ? V.stillTime(current) : now / 1000), 0, 0); return !quietFrame;
      }
      return false;
    });
    // 2.8.5 (macOS review): the curve hint as a Mac names the keys
    if (/Mac/i.test(navigator.platform)) Array.prototype.forEach.call(document.querySelectorAll('.numbers span'), function (sp) { sp.textContent = sp.textContent.replace(/右键/g, '右键（或 Control+点按）'); });
    ui.init({connect:connect, status:refreshStatus, resize:function () {}});
    if(!PREVIEW){
      // Focus may land on the outer CEP document. Recheck the visible
      // camera there too, including a change to a same-numbered project.
      var idleProbe=function(){
        if(ui.active===false||document.hidden||!state.connected||state.watching||observingEdit()||
           document.querySelector('input:focus,textarea:focus'))return;
        function free(ctx){
          var t=ctx.DoveTransport,d=ctx.DoveRust&&ctx.DoveRust.details();
          return (!d||!d.pending)&&(!t||(!t.observationPending()&&!t.unsettled().length));
        }
        try { if(!free(window)||(ui.embedded&&!free(window.parent)))return; }
        catch(unavailable){return;}
        refreshStatus();
      };
      var watchTimer=window.setInterval(idleProbe,1500);
      if(ui.embedded)window.parent.addEventListener('focus',idleProbe);
      window.addEventListener('pagehide',function(){
        window.clearInterval(watchTimer);
        if(ui.embedded)window.parent.removeEventListener('focus',idleProbe);
      });
    }
    window.DovePanelInfo = function () {
      return {edgeDefault:settings.edge,gate:state.bound && state.bound.rig && state.bound.rig.gate ? clone(state.bound.rig.gate) : null,time:state.time,fps:state.fps,compId:state.compId,projectKey:state.projectKey,syncRig:state.syncRig||null,watching:!!state.watching,frameDuration:state.frameDuration,compName:state.compName,preset:state.bound&&state.bound.preset,connected:state.connected, page:ui.page, bound:state.bound ? state.bound.targetId : null, mode:state.bound ? state.bound.mode : null, locked:state.locked,
        presets:cardViews.length, params:state.params ? clone(state.params) : null, rigParams:state.rigParams ? clone(state.rigParams) : null, target:state.target, rig:state.rig,
        curve:isMove() && state.params ? clone(state.params.curve) : null, frames0:settings.frames, progress:!$('progress').hidden ? $('progressText').textContent : null,
        moves:state.bound && state.bound.rig ? state.bound.rig.moves.map(function (m) { return m.type + ':' + m.id + (m.active ? '' : ':off'); }) : []};
    };
  }
  init();
})();
