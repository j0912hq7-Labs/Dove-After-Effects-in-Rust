/* 德芙 Dove 2.8.3 — evalScript transport. Every request carries the signature token.
   2.8.3: requests go to this build's own engine, $.global.__DoveBuilds[BUILD] (jsx/bootstrap.jsx). Another Dove in the same
   AE (Codex's verification copy) registers the shared globals and used to receive this panel's requests.
   2.8.2: a read AE does not answer in time is a TIMEOUT the panels show as "AE 正忙" (a render, a long change), never
   as "not connected" (Codex review C-02). AE is asked to start Dove once while it is busy, however often the panel
   retries: every request waits in AE's queue, and a dozen queued starts would each reload the whole engine. */
(function () {
    'use strict';
    // Embedded modules use the one parent CEP session. Rebooting ExtendScript from a
    // child panel would discard in-progress camera / Roto jobs in the shared engine.
    try {
        if (window.parent !== window && window.parent.DoveTransport) {
            window.DoveTransport = window.parent.DoveTransport;
            if (window.parent.cep_node) window.cep_node = window.parent.cep_node;
            if (window.parent.__adobe_cep__) window.__adobe_cep__ = window.parent.__adobe_cep__;
            if (window.parent.cep) window.cep = window.parent.cep;
            return;
        }
    } catch (ignoreParent) {}
    var TIMEOUT = 20000, CHANGE_TIMEOUT = 120000, sequence = 0, connection = null, booting = null;
    // 2.8.5 (F03/F05): the engine session hello reported. Changes carry it (AE refuses one from another session) and so does
    // every change kept for recovery, so a reply lost across an AE restart reads unknown, never "not run".
    var session = '';
    // A UI deadline does not remove a script from AE's queue. Keep physical
    // observations separate from mutation recovery and release only their own token.
    var observations = {}, receiptCount = 0;
    function observationPending() { return !!(observations.read || observations.selected || observations.status); }
    function setSession(s) {
        if (typeof s !== 'string') return session;
        if (s && s !== session) ['read','selected','status'].forEach(function (action) {
            var old = observations[action];
            if (old && old.session !== s && old.cancel) old.cancel(failure('AE 会话已变化，请重新读取。', 'SESSION_CHANGED'));
        });
        session = s; return session;
    }
    function observation(action, id) {
        if (observations.read || observations[action]) throw failure('AE 仍在处理上一次读取，请等待原回执。', 'BUSY');
        var entry = {action:action, id:id, session:session, finished:false};
        entry.completion = new Promise(function (resolve, reject) { entry.resolve=resolve; entry.reject=reject; });
        entry.completion.catch(function () {}); // callers may only use the original deadline promise
        observations[action] = entry;
        return entry;
    }
    function finishObservation(entry, error, value) {
        if (!entry || entry.finished) return;
        entry.finished = true;
        if (observations[entry.action] === entry) delete observations[entry.action];
        if (error) entry.reject(error); else entry.resolve(value);
    }
    var startHook = null;   // runs after the transport restarted the engine on its own (the panel re-sends hello)
    var BUILD = 'com.local.dove.rust/3.4.0', ENGINE = '$.global.__DoveBuilds&&$.global.__DoveBuilds[' + JSON.stringify(BUILD) + ']';
    // What changes the project: AE keeps a change's reply by its request id and a lost reply is asked for again; a read
    // is never kept and a failed one never blocks anything (Codex review C-01). 2.8.2: the host's own table (hello's
    // commands) replaces this copy once connected; until then it is the same list.
    // (S6b) restyle stays a change kind though the host no longer has the action: a record 2.8.5's panel left (the same extension
    // id and storage key) is recovered the ordinary way — its outcome asked, the veil waiting — not dropped as a foreign leftover (review r1 F1)
    var mutations = {syncEnvelope:true, customEnvelope:true, restoreEnvelope:true, prepare:true, build:true, cancel:true, restyle:true, stack:true, rotoCapture:true, rotoPrepare:true, rotoBuild:true, rotoCancel:true, update:true, adapt:true,
    toggle:true, remove:true, sample:true, frames:true, camSync:true, repairRenderer:true, camPrepare:true, camBuild:true, camAdd:true, camCancel:true, camDepthPrepare:true, camDepthBuild:true,
    keyframeApply:true, keyframeRemove:true, keyframeBake:true, keyframeRestore:true, checkAll:true, clean:true, audioRender:true, purge:true};
    // 2.8.1: transport failures after which a change may or may not have run; its result is then asked for by request id.
    var LOST = {RECEIPT_ID:true, TIMEOUT:true, EMPTY:true, EVALSCRIPT:true, MALFORMED:true, ENVELOPE:true};
    function commands(table) {
        if (!table || !table.mutations || typeof table.mutations.length !== 'number') return;
        var next = {}, i;
        for (i = 0; i < table.mutations.length; i++) next[table.mutations[i]] = true;
        mutations = next;
    }
    // Changes sent and not settled yet, kept in the panel's storage so that a reload can still look them up (2.8.1).
    var WAITING = 'dove.waiting.rust';
    function unsettled() { try { var list = JSON.parse(window.localStorage.getItem(WAITING) || '[]'); return Array.isArray(list) ? list : []; } catch (e) { return []; } }
    function keep(list) { try { window.localStorage.setItem(WAITING, JSON.stringify(list.slice(-128))); } catch (ignore) {} }
    function settle(id) { if(window.DoveRust)window.DoveRust.settle(id,false); keep(unsettled().filter(function (p) { return p.id !== id; })); }
    // Only a new page can acknowledge a lost receipt from an older host session.
    // A current-page mutation permanently disables this narrow escape hatch.
    var startupWaiting = unsettled(), pageMutated = false, recoveryEvidence = {};
    // every change the transition panel sends on its own (module ''): the card changes 修复1 nominated and (3.3 S6, review r2) the
    // one-shot changes and the Roto steps too, whose record of a lost session left the panel behind the veil with no way out (2.8.5
    // settled every record); the proof is the same for all of them: the session lost, every job count 0, no change in between
    var ordinaryRecovery = {prepare:true, build:true, restyle:true, stack:true, update:true, adapt:true, toggle:true, remove:true, syncEnvelope:true, customEnvelope:true, restoreEnvelope:true,
        cancel:true, rotoCapture:true, rotoPrepare:true, rotoBuild:true, rotoCancel:true, sample:true, frames:true, repairRenderer:true, keyframeApply:true, keyframeRemove:true, keyframeBake:true, keyframeRestore:true, checkAll:true, clean:true, audioRender:true, purge:true};
    function sameOperation(a, b) {
        return !!(a && b && a.id === b.id && a.action === b.action && a.at === b.at && a.module === b.module && a.session === b.session);
    }
    function startupOperation(entry) {
        if (pageMutated || !entry || entry.module !== '' || !ordinaryRecovery[entry.action] || typeof entry.id !== 'string' || !entry.id ||
            typeof entry.session !== 'string' || !entry.session || typeof entry.at !== 'number' || !isFinite(entry.at)) return null;
        var matches = startupWaiting.filter(function (p) { return sameOperation(p, entry); });
        var pending = unsettled().filter(function (p) { return p.id === entry.id; });
        return matches.length === 1 && pending.length === 1 && sameOperation(pending[0], entry) ? matches[0] : null;
    }
    function lostOldSession(entry, outcome, expectedSession) {
        return !!(outcome && outcome.done === false && (outcome.state === 'sessionChanged' || outcome.state === 'evicted') &&
            typeof outcome.session === 'string' && outcome.session && outcome.session === expectedSession && outcome.session !== entry.session);
    }
    function recoveryCandidate(entry) {
        var original = startupOperation(entry), evidence = original && recoveryEvidence['$' + original.id];
        if (!original || !session || !lostOldSession(original, evidence, session)) return null;
        return {requestId:original.id, expectedSession:session, state:evidence.state, previousSession:original.session};
    }
    function recoveryError(entry, outcome, message, code, unknown) {
        var error = failure(message, code, unknown);
        error.operation = entry; error.requestId = entry.id; error.outcome = outcome || null;
        error.session = outcome && outcome.session;
        if (unknown && startupOperation(entry) && lostOldSession(entry, outcome, session)) {
            recoveryEvidence['$' + entry.id] = {done:false, state:outcome.state, session:outcome.session};
        }
        return error;
    }
    function acknowledgeStoredUnknown(requestId, expectedSession) {
        var original = startupWaiting.filter(function (p) { return p.id === requestId; })[0], revision;
        function guard() {
            var candidate = recoveryCandidate(original);
            if (!candidate || candidate.expectedSession !== expectedSession) throw failure('无法安全确认这条旧操作，请继续查询结果。', 'RECOVERY_UNSAFE', true);
        }
        function query(action, payload) { guard(); return request(action, payload, CHANGE_TIMEOUT, '', true); }
        function outcomeQuery() { return query('outcome', {of:requestId, session:original.session, sentAt:original.at}); }
        function checkOutcome(outcome) {
            guard();
            if (!lostOldSession(original, outcome, expectedSession)) throw recoveryError(original, outcome, '操作状态已变化，请重新查询结果。', 'RECOVERY_UNSAFE', true);
            return outcome;
        }
        return Promise.resolve().then(function () { guard(); return outcomeQuery(); }).then(function (outcome) {
            checkOutcome(outcome); return query('recoveryState', {});
        }).then(function (state) {
            guard();
            var fields = ['captureJobs', 'captureDropped', 'cameraJobs', 'rotoJobs', 'activeMutations'];   // 3.3 S6: the host's recoveryState counts (no subject jobs)
            if (!state || state.schema !== 33 || state.session !== expectedSession || !state.counts ||
                typeof state.mutationRevision !== 'number' || !isFinite(state.mutationRevision) || state.mutationRevision < 0 || Math.floor(state.mutationRevision) !== state.mutationRevision ||
                fields.some(function (field) { return state.counts[field] !== 0; })) throw failure('AE 仍有任务，或无法完整核验任务状态，请继续查询结果。', 'RECOVERY_UNSAFE', true);
            revision = state.mutationRevision;
            return outcomeQuery();
        }).then(function (outcome) {
            checkOutcome(outcome);
            if (outcome.mutationRevision !== revision) throw failure('核验期间发生了新操作，请重新查询结果。', 'RECOVERY_UNSAFE', true);
            // Unlike best-effort ordinary receipt storage, explicit acknowledgement
            // must verify persistence and preserve every unrelated pending entry.
            try {
                var waiting = JSON.parse(window.localStorage.getItem(WAITING) || '[]');
                if (!Array.isArray(waiting) || waiting.filter(function (p) { return p.id === requestId; }).length !== 1 ||
                    !waiting.some(function (p) { return sameOperation(p, original); })) throw Error('receipt identity changed');
                var remaining = waiting.filter(function (p) { return p.id !== requestId; }), stored = JSON.stringify(remaining);
                window.localStorage.setItem(WAITING, stored);
                if (window.localStorage.getItem(WAITING) !== stored) throw Error('receipt storage did not persist');
            } catch (storageError) { throw failure('无法保存确认结果，请继续查询结果。', 'RECOVERY_STORAGE', true); }
            delete recoveryEvidence['$' + requestId];
            return {acknowledged:true, requestId:requestId, session:expectedSession};
        }).catch(function (error) {
            delete recoveryEvidence['$' + requestId];
            error.unknownOutcome = true; error.requestId = requestId; error.operation = original;
            throw error;
        });
    }
    // 2.8.3: the last 50 requests (action, how long, the outcome) for 复制诊断信息 in the settings
    var journal = [];
    function note(action, at, code) { journal.push({t:new Date(at).toISOString().slice(11, 19), action:action, ms:Date.now() - at, code:code || 'ok'}); if (journal.length > 50) journal.shift(); }
    function failure(message, code, unknown) { var e = new Error(message); e.code = code; e.unknownOutcome = !!unknown; return e; }
    function bridge() {
        var b = window.__adobe_cep__;
        if (!b || typeof b.evalScript !== 'function') throw failure('请从 AE 的「窗口 → 扩展」打开德芙。', 'NATIVE_MISSING');
        return b;
    }
    function extensionPath(b) {
        var root;
        try { root = b.getSystemPath('extension'); } catch (e) { throw failure('无法读取扩展路径，请重新打开面板。', 'PATH'); }
        if (typeof root !== 'string' || !root.trim()) throw failure('无法读取扩展路径，请重新安装德芙。', 'PATH');
        try { root = decodeURI(root); } catch (ignore) {}
        root = root.replace(/\\/g, '/');
        if (/^file:\/\//i.test(root)) {
            root = root.replace(/^file:\/\/localhost(?=\/)/i, '');
            if (/^file:\/\/\//i.test(root)) root = root.slice(7); else if (/^file:\/\//i.test(root)) root = '//' + root.slice(7);
        }
        if (/^\/[a-zA-Z]:\//.test(root)) root = root.slice(1);
        return root.replace(/\/+$/, '');
    }
    function echo(r){
        if(!r || !r.identity)return null;
        var t=r.identity;
        return [r.id,r.abi,r.serial,t.build,t.client,t.project,t.session,t.action,t.comp,t.target,t.uid,t.revision,t.frame,t.input,t.cancelled];
    }
    function parse(raw, mutation, expected) {
        if (typeof raw !== 'string' || !raw.trim()) throw failure(mutation ? 'AE 没有返回结果，请检查合成后再继续。' : 'AE 没有响应，请重新连接。', 'EMPTY', mutation);
        raw = raw.trim();
        if (raw === 'DOVE_NOT_READY') throw failure('AE 脚本引擎尚未就绪，请重新连接。', 'NOT_READY');
        if (raw === 'EvalScript error.') throw failure(mutation ? 'AE 执行出错，结果未知，请检查合成。' : 'AE 执行出错，请重新连接。', 'EVALSCRIPT', mutation);
        var reply;
        try { reply = JSON.parse(raw); } catch (e) { throw failure('AE 返回的内容无法识别。', 'MALFORMED', mutation); }
        if (!reply || typeof reply.ok !== 'boolean') throw failure('AE 返回格式不正确。', 'ENVELOPE', mutation);
        if(expected && JSON.stringify(reply.rust)!==JSON.stringify(expected))throw failure('回执与本次操作不符，正在核实原操作。','RECEIPT_ID',mutation);
        if (!reply.ok) { var bad = failure(String(reply.error || 'AE 未能完成操作。'), reply.code || 'REJECTED', !!reply.unknownOutcome); bad.rolledBack = !!reply.rolledBack; throw bad; }
        if(expected && reply.hostMs && window.DoveRust && window.DoveRust.host)window.DoveRust.host(expected[0],reply.hostMs);
        return reply.data;
    }
    function evaluate(script, mutation, wait, observed, expected) {
        wait = wait || TIMEOUT;
        return new Promise(function (resolve, reject) {
            var b, done = false;
            try { b = bridge(); } catch (e) { finishObservation(observed,e); reject(e); return; }
            var timer = window.setTimeout(function () {
                if (done) return; done = true;
                var error=failure(mutation ? 'AE ' + Math.round(wait / 1000) + ' 秒内没有完成，结果未知，请检查合成。' : 'AE 忙碌中，请稍后重试。', 'TIMEOUT', mutation);
                if (observed) { observed.expired=true;error.completion=observed.completion; error.readPending=observed.action==='read'; error.requestId=observed.id; error.readSession=observed.session; }
                reject(error);
            }, wait);
            if (observed) observed.cancel=function(error) { finishObservation(observed,error); window.clearTimeout(timer); if(!done){done=true;reject(error);} };
            try {
                b.evalScript(script, function (raw) {
                    if ((observed && observed.finished) || (done && !observed)) return;
                    window.clearTimeout(timer);
                    var value,error; try { value=parse(raw,mutation,expected); } catch(e) { error=e; }
                    finishObservation(observed,error,value);
                    if (done) return; done=true;
                    if(error)reject(error);else resolve(value);
                });
            } catch (e) {
                var nativeError=failure('无法联系 AE：' + (e.message || String(e)), 'NATIVE', mutation);
                finishObservation(observed,nativeError);
                if (done) return; done = true; window.clearTimeout(timer);
                reject(nativeError);
            }
        });
    }
    function connect() {
        if (connection) return connection;
        var root, b;
        try { b = bridge(); root = extensionPath(b); } catch (e) { return Promise.reject(e); }
        // the start AE has been asked for and not answered yet (it is busy): waited for again, never asked twice
        if (!booting) {
            var file = encodeURIComponent(root + '/jsx/bootstrap.jsx');
            var script = '(function(){try{var f=new File(decodeURIComponent(' + JSON.stringify(file) + '));if(!f.exists)return JSON.stringify({ok:false,error:"缺少初始化文件"});' +
                '$.evalFile(f);var r=' + ENGINE + ';if(!r||!r.DoveCEPBootstrap)return JSON.stringify({ok:false,error:"德芙初始化文件不是这个版本的"});' +
                'return r.DoveCEPBootstrap.start(' + JSON.stringify(encodeURIComponent(root)) + ');}catch(e){return "{\\"ok\\":false,\\"error\\":\\"德芙连接失败\\"}";}})()';
            var threw = false;
            booting = new Promise(function (resolve, reject) {
                try {
                    b.evalScript(script, function (raw) {
                        var out, starting;
                        try { out = parse(raw, false); if(window.DoveRust)starting=window.DoveRust.initialize(root,out); } catch (e) { booting=null; reject(e); return; }
                        Promise.resolve(starting).then(function(){
                            booting=null;
                            if (!connection) connection = Promise.resolve(out);
                            resolve(out);
                        },function(e){booting=null;reject(e);});
                    });
                } catch (e) { threw = true; reject(failure('无法联系 AE：' + (e.message || String(e)), 'NATIVE')); }
            });
            if (threw) { var failed0 = booting; booting = null; connection = null; return failed0; }
        }
        var asked = booting;
        connection = new Promise(function (resolve, reject) {
            var timer = window.setTimeout(function () { reject(failure('AE 忙碌中，请稍后重试。', 'TIMEOUT')); }, TIMEOUT);
            asked.then(function (v) { window.clearTimeout(timer); resolve(v); }, function (e) { window.clearTimeout(timer); reject(e); });
        }).catch(function (e) { connection = null; throw e; });
        return connection;
    }
    // A change waits two minutes for AE (2.8.1; 20 seconds ended a slow but working change as "result unknown").
    // module (2.8.3): which panel module sent a change ('' = the transition panel); a reloaded panel recovers only its own
    function request(action, payload, wait, module, noRestart) {
        // A later hello is a barrier for timed-out selection polls on the same
        // CEP/AE connection. Snapshot the entries BEFORE dispatch. An older
        // callback cannot retire a new poll, a detailed read or a mutation.
        var polls=[];
        if (action==='hello' && session) ['status','selected'].forEach(function(k) {
            var x=observations[k];if(x && x.expired && x.session===session)polls.push(x);
        });
        var id = 'dove-' + Date.now().toString(36) + '-' + (++sequence), change = !!mutations[action], kept = change, at = Date.now();
        var req = Object.assign({action:action, requestId:id, sig:window.DoveKernel ? window.DoveKernel.token(id) : ''}, payload || {});
        // (encoded when sent: one sent again after the engine was started carries that engine's session)
        function script() {
            if (change && session && req.session === undefined) req.session = session;
            var encoded = encodeURIComponent(JSON.stringify(req));
            return '(function(){try{var r=' + ENGINE + ';if(!r||!r.DoveCEP21)return "DOVE_NOT_READY";return r.DoveCEP21.dispatch(' + JSON.stringify(encoded) + ');}catch(e){return "EvalScript error.";}})()';
        }
        var rust=window.DoveRust;
        if(rust && action!=='hello' && action!=='outcome'){
            // Mark a read before the asynchronous ticket, not after it.
            // Otherwise an idle poll can occupy the same slot in the meantime.
            var permit, reserved;
            if (!change && (action==='read'||action==='selected'||action==='status')) {
                try { reserved=observation(action,id); }
                catch(collision){return Promise.reject(collision);}
            }
            try { permit=rust.issue(req,change,session); }
            catch(denied){return Promise.reject(denial(denied));}
            return Promise.resolve(permit).then(proceed,function(denied){throw denial(denied);});
        }
        return proceed();
        function denial(denied){
            var error=failure((denied&&denied.message)||'无法准备请求。','RUST_PLAN',false);
            finishObservation(reserved,error);reserved=null;return error;
        }
        function proceed(){
        if (change) pageMutated = true;
        if (kept) {
            var pendingEntry={id:id,action:action,at:at,module:module||'',session:session};
            if(req.rust)pendingEntry.expected=echo(req.rust);
            keep(unsettled().concat([pendingEntry]));
        }
        function send() {
            var observed=reserved;reserved=null;
            try {
                if (observed && observed.session!==session) throw failure('AE 会话已变化，请重新读取。','SESSION_CHANGED');
                if (!observed && !change && (action==='read'||action==='selected'||action==='status')) observed=observation(action,id);
                return evaluate(script(), change, wait || (change ? CHANGE_TIMEOUT : TIMEOUT), observed,echo(req.rust));
            } catch(e) { finishObservation(observed,e); return Promise.reject(e); }
        }
        return send().catch(function (e) {
            // 2.8.3: this build's engine is not in AE (AE restarted its scripting, or the panel never started it): start it
            // and send once more. The request did not run, so sending it again cannot do it twice.
            if (e.code !== 'NOT_READY' || noRestart || (rust && change)) throw e;
            connection = null; delete req.session;   // the engine that answers next is a new session
            return connect().then(function () { return action !== 'hello' && startHook ? Promise.resolve().then(startHook).catch(function () {}) : null; })
                .then(send, function (ce) { throw failure((ce && ce.message) || 'AE 脚本引擎没有启动，这次操作没有执行。', 'NOT_RUN', false); });
        }).then(function (result) {
            if(!req.rust)return result;
            return Promise.resolve(rust.settle(id,false)).then(function(check){
                if(!check || !check.publish)throw failure('已停止显示过期的结果，请重新检查 AE。','RECEIPT_ID',change);
                return result;
            });
        }).then(function (result) {
            if (action === 'hello' && result && typeof result.session === 'string') {
                if (result.session && result.session===session && (!result.build || result.build===BUILD)) {
                    polls.forEach(function(x) {
                        if (x.session===session && x.expired && !x.finished && observations[x.action]===x && x.cancel) {
                            x.cancel(failure('已确认 AE 连接，重新核对当前选择。','OBSERVATION_RETIRED'));
                        }
                    });
                }
                setSession(result.session);
            }
            receiptCount++;
            note(action, at);
            if (kept) settle(id);
            return result;
        }, function (e) {
            if (rust) rust.settle(id,kept&&(e.unknownOutcome || LOST[e.code]),e.code || 'ERROR');
            note(action, at, e.code || 'ERROR');
            if (e.code === 'NOT_READY' || e.code === 'NATIVE_MISSING') connection = null;
            var operation = pendingEntry || {id:id, action:action, at:at, module:module || '', session:req.session || session};
            if (kept && LOST[e.code]) return recover(operation).catch(function(recoveryError){if(recoveryError.unknownOutcome)recoveryError.operation=operation;throw recoveryError;});
            if (kept && !e.unknownOutcome) settle(id);
            if (kept && e.unknownOutcome) e.operation=operation;
            throw e;
        });
        }
    }
    // A change whose reply did not come back (no answer within the wait, a garbled one, or a panel reloaded meanwhile) is
    // looked up by its request id (2.8.1): AE answers from the results it keeps, and asking never runs the change. One AE
    // never received is reported as not run, so clicking again cannot add it twice; while AE does not answer, the change
    // stays remembered for the next connection.
    // 2.8.5 (F05, Codex's review): a result AE no longer keeps is not a change AE never ran. Only one this engine session
    // never received is "not run"; one it received (its result evicted from the 40 kept, or still running), one sent to an
    // engine since restarted, or one too old to tell, is unknown, and nothing is sent again by itself.
    function recover(entry, tries) {
        tries = tries || 0;
        delete recoveryEvidence['$' + entry.id];
        return request('outcome', {of:entry.id, session:entry.session || undefined, sentAt:entry.at}, CHANGE_TIMEOUT).then(function (r) {
            if (!r || typeof r !== 'object') throw recoveryError(entry, null, 'AE 的操作记录无法识别，请继续查询结果。', 'UNKNOWN', true);
            if (r.done) {
                var reply = r.reply || {};
                if(entry.expected && JSON.stringify(reply.rust)!==JSON.stringify(entry.expected))throw recoveryError(entry,r,'AE 缓存的回执身份不一致，请核对工程和实例。','UNKNOWN',true);
                if (reply.ok) { settle(entry.id); return reply.data; }
                if (!reply.unknownOutcome) settle(entry.id);
                var recoveredError=recoveryError(entry, r, String(reply.error || 'AE 未能完成操作。'), reply.code || 'REJECTED', !!reply.unknownOutcome);
                recoveredError.rolledBack=!!reply.rolledBack; recoveredError.operation=entry; throw recoveredError;
            }
            if (r.state === 'evicted') throw recoveryError(entry, r, 'AE 收到过这次操作，但结果已经不在 AE 的记录里了：先看一眼合成，不要直接重做。', 'UNKNOWN', true);
            if (r.state === 'inProgress') throw recoveryError(entry, r, 'AE 收到了这次操作，但没有确认做完（可能中途出错）：先看一眼合成，不要直接重做。', 'UNKNOWN', true);
            if (r.state === 'sessionChanged' || (entry.session && r.session && entry.session !== r.session) || r.since > entry.at) throw recoveryError(entry, r, 'AE 重新启动过，这次操作的结果未知，请检查合成。', 'UNKNOWN', true);
            if (r.state && r.state !== 'neverReceived') throw recoveryError(entry, r, '这次操作的结果无法确认（AE 的记录里已经找不到这么早的操作）：请检查合成。', 'UNKNOWN', true);
            settle(entry.id);
            throw recoveryError(entry, r, 'AE 没有执行这次操作，可以再点一次。', 'NOT_RUN', false);
        }, function (e) {
            // AE refuses a second request while the change still runs: ask again a little later, for up to a minute
            if (e.code === 'BUSY' && tries < 30) return new Promise(function (resolve) { window.setTimeout(resolve, 2000); }).then(function () { return recover(entry, tries + 1); });
            throw recoveryError(entry, null, 'AE 一直没有回应，这次操作的结果未知。请检查合成，再重新连接。', 'TIMEOUT', true);
        });
    }
    // settle (3.3 S6, review r2): the panel drops a stored record of a change this build no longer has (js/panel.js recoverPending)
    window.DoveTransport = {build:BUILD, receiptCount:function(){return receiptCount;}, session:setSession, readPending:function(){return !!observations.read;}, observationPending:observationPending,
        timedOutPoll:function(id){return ['selected','status'].some(function(k){var x=observations[k];return !!(x&&x.id===id&&x.expired&&!x.finished);});},
        onStart:function (fn) { startHook = typeof fn === 'function' ? fn : null; }, journal:function () { return journal.slice(); }, connect:connect, reset:function () { connection = null; }, request:request, root:function () { return extensionPath(bridge()); },
        unsettled:unsettled, settle:settle, recover:recover, recoveryCandidate:recoveryCandidate, acknowledgeUnknown:acknowledgeStoredUnknown, commands:commands, isChange:function (action) { return !!mutations[action]; }};
})();
