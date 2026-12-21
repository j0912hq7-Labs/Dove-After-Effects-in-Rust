/* AE owns object lifetime, selection, undo, and true layer/source times.
   Values supplied by the panel are data, never expression source. */
(function(g) {
    var state=g.RustEpoch || (g.RustEpoch={root:null,path:null,number:0,clients:[],last:{}});
    function epoch(){
        var p=app.project, root=p && p.rootFolder, path=p && p.file ? String(p.file.fsName) : '', valid=false;
        // An invalid previous Project may throw even on a strict comparison.
        // In that case retire its identity instead of falling back to a path.
        try {valid=state.root && (typeof isValid!=='function' || isValid(state.root)) && state.root===root && state.project===p;} catch(ignore){}
        if(!valid || state.path!==path){
            state.root=root;state.project=p;state.path=path;state.number++;
            // Save As changes the cache, file leases and outstanding plans.
            // An unchanged live layer in the same open document keeps its signature.
            if(!valid)state.document=state.number;
        }
        return String(g.DoveSession || '')+'.'+state.number;
    }
    function documentKey(){epoch();return String(g.DoveSession || '')+'.'+state.document;}
    function reject(msg,code){var e=Error(msg);e.code=code;throw e;}
    function verify(req,mutation){
        var r=req.rust, t=r && r.identity, k;
        if(!r)return; // Offline scripts use the legacy dispatcher and its own signature gates.
        if(!t || r.abi!==10001 || r.id!==req.requestId || t.build!==g.DoveContent ||
           t.action!==req.action || typeof r.serial!=='number' || !isFinite(r.serial) || r.serial%1!==0 || r.serial<1 ||
           typeof t.client!=='string' || !/^[a-f0-9]{24}$/.test(t.client) || !/^[a-f0-9]{64}$/.test(t.input) || t.cancelled)
            reject('请求与当前构建不一致，请重新连接。','RUST_ABI');
        if(!mutation)return;
        if(t.session!==g.DoveSession)reject('脚本会话已改变，请重新连接。','SESSION_CHANGED');
        if(t.project && t.project!==epoch() && req.action!=='cancel' && req.action!=='rotoCancel' && req.action!=='camCancel')
            reject('工程已切换或另存，请重新选择目标。','PROJECT_CHANGED');
        if(t.comp && t.comp!==req.compId)reject('合成已改变。','COMP_CHANGED');
        if(t.target && t.target!==req.targetId)reject('目标已切换。','TARGET_CHANGED');
        k='$'+t.client;
        if(state.last[k] && state.last[k]>=r.serial)reject('已跳过过时的操作，请核对当前选择。','STALE_OPERATION');
        if(!state.last[k]){
            state.clients.push(k);
            if(state.clients.length>64)delete state.last[state.clients.shift()];
        }
        state.last[k]=r.serial;
    }
    function checkPlan(c,req){
        var w=req.rustWindow,dt=c.frameDuration;
        if(!w)return null;
        if(!req.rust || !req.atCti || req.beat || !req.expect || Math.abs(w.dt-dt)>1e-10 ||
           w.target!==Math.round(c.time/dt) || w.target!==Math.round(req.expect.time/dt) ||
           w.frames<4 || w.frames>120 || w.frames!==Math.round(w.frames) || w.frames!==w.last-w.first+1 ||
           w.target<=w.first || w.target>=w.last || (typeof req.frames==='number' && req.frames!==w.frames))
            reject('已停止套用。指针、帧率或长度发生变化。','TIMING_INVALID');
        var count=Math.floor(c.duration/dt+0.0001);
        if(w.target<1 || w.target>=count-1 || w.first<0 || w.last>=count)
            reject('峰值前后各需保留一帧。请核对合成长短与指针位置。','TIMING_INVALID');
        return w;
    }
    function attach(job,r){
        if(!r)return;
        var w=job.window;
        if(!w || job.id!==r.job || job.aId!==r.a || job.bId!==r.b || Math.abs(w[0]-r.window[0])>1e-8 ||
           Math.abs(w[1]-r.window[1])>1e-8 || Math.abs(job.cut-r.cut)>1e-8 || !(r.dt>0) ||
           !(r.clock[0]>=w[0]-1e-8 && r.clock[0]<=r.cut-r.dt+1e-8 && r.clock[1]>=r.cut-1e-8 && r.clock[1]<=w[1]+1e-8))
            reject('取帧窗口已变化，保留原效果。','TARGET_MOVED');
        if(!g.DoveClock || !g.DoveClock.accept(r.program,w[0],job.cut,w[1],r.dt) || !job.fps || Math.abs(1/job.fps-r.dt)>1e-8)
            reject('实际取帧与计算结果不一致，保留原剪辑。','TIMING_INVALID');
        job.rustPlan={abi:10001,cut:r.cut,dt:r.dt,clock:r.clock,program:r.program};
    }
    // Dispatch-scoped monotonic elapsed marks. No paths, panel fields or images.
    var trace=null;
    function begin(req){
        trace=req && req.rust && /^(update|prepare|build|stack|previewPeak|beforeFrames|camBuild|rotoBuild|camAdd|frames|audioRender)$/.test(req.action) ? {start:new Date().getTime(),marks:[]} : null;
    }
    function mark(name){
        if(trace && trace.marks.length<64){
            var elapsed=Math.max(0,new Date().getTime()-trace.start),n=trace.marks.length;
            trace.marks.push([name,n?Math.max(trace.marks[n-1][1],elapsed):elapsed]);
        }
    }
    function finish(){mark('reply');var value=trace?trace.marks:null;trace=null;return value;}
    g.DoveRustHost={begin:begin,mark:mark,finish:finish,epoch:epoch,documentKey:documentKey,verify:verify,checkPlan:checkPlan,attach:attach};
})($.global.__DoveBoot || $.global);
