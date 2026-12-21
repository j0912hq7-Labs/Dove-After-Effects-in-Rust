/* Each panel owns a single local Rust control worker. The audio
   worker and analysis workers are separate; this lane never decodes pixels. */
(function(w){
    'use strict';
    if (/[?&]preview=1(?:&|$)/.test(w.location.search)) return;
    if(w.parent!==w && w.parent.DoveRust){w.DoveRust=w.parent.DoveRust;return;}
    var core, boot, pulse, loading, activeRoot, events=[], pending=Object.create(null);
    function record(e){events.push(e);if(events.length>384)events.shift();}
    function initialize(root,reply){
        if(!w.cep_node || typeof w.cep_node.require!=='function')throw Error('本机时间引擎需要 CEP 的 Node 环境。');
        if(!reply || !reply.content || reply.build!==w.DoveTransport.build)throw Error('面板与脚本引擎版本不一致，请重新连接。');
        if(loading)return loading;
        if(!core||!core.alive()||!boot||boot.content!==reply.content){
            var prev=core;
            loading=w.cep_node.require(root+'/js/rust-client.cjs').load().then(function(loaded){
                return loaded.call({op:'gain',current:5,peak:5}).then(function(v){
                    if(Math.abs(v.time-0.0025)>1e-14 || loaded.abi!==10001){loaded.dispose();throw Error('时间引擎自检失败。');}
                    core=loaded;boot=reply;activeRoot=root;
                    if(pulse)w.clearInterval(pulse);
                    pulse=w.setInterval(function(){if(core && core.alive())core.ping();},25000);
                    if(prev)prev.dispose();
                    return core.abi;
                },function(error){loaded.dispose();throw error;});
            });
            loading=loading.then(function(n){loading=null;return n;},function(e){loading=null;throw e;});
            return loading;
        }
        return core.abi;
    }
    function release(){if(pulse)w.clearInterval(pulse);pulse=null;if(core)core.dispose();}
    w.addEventListener('unload',release);
    w.addEventListener('pagehide',release);
    function state(){return w.DoveStudioState?w.DoveStudioState():{};}
    function issue(req,mutation,session){
        if(!core)throw Error('Rust 引擎尚未就绪，请重新连接。');
        if(!core.alive()){
            if(Object.keys(pending).length)throw Error('仍有待核实的 AE 操作，请重新连接并检查。');
            return Promise.resolve(initialize(activeRoot,boot)).then(function(){return issue(req,mutation,session);});
        }
        var st=state(),b=st.bound||{},match=b.targetId===req.targetId&&b.compId===req.compId&&req.targetId!=null;
        var card=req.preset&&req.preset.id||req.fx||(match?(b.fx||b.preset):'')||'';
        var newLive=req.action==='prepare'&&!req.refreshId&&req.atCti;
        var ctx=req.expect||{},dt=ctx.dt||st.frameDuration;
        var identity={build:boot.content,project:ctx.projectKey||st.projectKey||'',session:session,client:core.page,
            action:req.action,comp:req.compId||null,target:req.targetId||null,uid:ctx.camera?(ctx.cameraUid||''):(match?(b.instanceUid||b.uid||''):''),
            input:core.digest(req),revision:typeof req.intentRevision==='number'?req.intentRevision:(st.revision||0),sources:ctx.selection||st.selection||'',
            frame:typeof ctx.time==='number'&&dt>0?Math.round(ctx.time/dt):st.frame,cancelled:false};
        var q={op:'issue',id:req.requestId,identity:identity,mutation:mutation,card:card,create:newLive||req.action==='stack'};
        if(req.params && (newLive||req.action==='update'||req.action==='build'||req.action==='stack'))q.params=req.params;
        if(req.action==='build' && req.lightIntent==='original' && req.job && card==='bright')q.motionLight=true;
        if(newLive&&!req.replaceSelected&&!req.beat&&dt>0&&typeof ctx.time==='number'){
            q.window={dt:dt,time:ctx.time,frames:req.frames,tempo:req.tempo,peak:req.params&&req.params.peak,
                pair:req.pair,fitInterior:true,last:(st.frameCount||2147483647)-1};
        }
        if ((req.action==='camBuild'||req.action==='camAdd') && req.move) q.cameraMove=req.move;
        var t=performance.now(),engine=core;
        return engine.call(q).then(function(v){
            if(engine!==core || !engine.alive())throw Error('运算组件已重新连接。');
            if(v.params)req.params=v.params;
            if(v.cameraMove)req.move=v.cameraMove;
            if(req.action==='build' && v.dormantFx)req.dormantFx=v.dormantFx;
            if(v.window){
                req.rustWindow=v.window;
                if(req.frames==null)req.rustWindow.auto=true;
            }
            // The host never evaluates code from the request.
            req.rust={id:req.requestId,abi:v.abi,serial:v.serial,identity:identity};
            var ticket={id:req.requestId,identity:identity,serial:v.serial,action:req.action,start:t,compute:performance.now()-t,engine:engine};
            pending[req.requestId]=ticket;
        return ticket;
        });
    }
    function settle(id,unknown,err){
        var t=pending[id];if(!t)return;
        if(t.done)return t.done;
        var task=t.engine.call({op:'settle',id:id,serial:t.serial,identity:t.identity,unknown:!!unknown}).then(function(result){
            if(!result.queryHost)delete pending[id];
            record({id:id,action:t.action,seq:t.serial,rustMs:t.compute,totalMs:performance.now()-t.start,
                uid:t.identity.uid,frame:t.identity.frame,rev:t.identity.revision,hostMs:t.hostMs||null,code:err||'',query:result.queryHost});
            return result;
        },function(e){
            delete pending[id];record({id:id,action:t.action,seq:t.serial,code:'WORKER_EXIT',reason:e.message});
            return {queryHost:!!unknown,publish:false};
        });
        if(!unknown)t.done=task;
        return task;
    }
    function plan(prep){
        var dt=prep.dt||1/prep.fps, win=prep.window;
        if(!win||!prep.aId||prep.cut<=win[0]||prep.cut>win[1]||!dt)return null;
        return core.call({op:'shot',dt:dt,start:win[0],end:win[1],cut:prep.cut,
            time:typeof prep.anchor==='number'?prep.anchor:prep.cut,current:100,peak:100}).then(function(signal){
            return {a:prep.aId,b:prep.bId,job:prep.job.id,window:win,dt:dt,cut:prep.cut,clock:signal.clock,program:signal.program};
        });
    }
    w.DoveRust={dispose:release,initialize:initialize,issue:issue,settle:settle,plan:plan,
        host:function(id,times){if(pending[id] && Array.isArray(times))pending[id].hostMs=times.slice(0,64);},
        keyframes:function(q){
            if(!core||!core.alive())return Promise.reject(Error('请重新连接 AE。'));
            return core.call(Object.assign({},q,{op:'keyframes'}));
        },
        call:function(q){return core.call(q);},
        monitor:function(){return core&&core.alive()?core.monitor():null;},
        details:function(){return core?{abi:core.abi,sha:core.sha,content:boot.content,alive:core.alive(),pid:core.pid,pending:Object.keys(pending).length,timings:events.slice()}:null;}};
})(window);
