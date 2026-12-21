/* AE is the only image source. Neither stepping nor holding an earlier frame
   changes the current time, layer switches, selection or Undo stack. */
(function(w){
  'use strict';
  if(!w.DoveRust||!w.cep_node||w.parent!==w)return;
  var archive=[],bytes=0,limit=64*1024*1024,tasks=new Map(),service=null;
  function module(){return w.cep_node.require(w.DoveTransport.root()+'/js/frame-view.js');}
  function profile(s){return JSON.stringify(s.displayProfile||null);}
  function key(s,b){return JSON.stringify([s.session,s.projectKey,b.compId,b.targetId,b.uid,profile(s)]);}
  function prune(){
    while(bytes>limit||archive.length>32){bytes-=archive.shift().bytes;}
  }
  function keep(data,group){
    if(!group||!data||!data.instanceUid||!group.files.length)return;
    var s=w.DoveStudioState();
    if(group.session!==s.session||s.projectKey!==group.project||s.compId!==data.compId||group.profile!==profile(s))return;
    var id=key(s,{targetId:data.targetId,uid:data.instanceUid,compId:data.compId});
    if(archive.some(function(x){return x.id===id;}))return;
    var slot={id:id,bytes:0,frames:{},grid:group.grid,exact:group.exact};
    group.files.forEach(function(r){slot.bytes+=r.src.length*2;slot.frames[r.frame]=r;});
    if(slot.bytes>limit)return;
    archive.push(slot);bytes+=slot.bytes;prune();
  }
  async function capture(req,meta,stop){
    if(!req.atCti||!req.expect||!meta.width||!meta.factor)return null;
    var svc=module(),s=w.DoveStudioState(),dt=s.frameDuration,beat=req.beat||null;
    // An unsupported display transform must not prevent applying an effect.
    if(svc.checkProfile){
      try{svc.checkProfile(meta.displayProfile,s.displayProfile);}
      catch(e){if(e.code==='PREVIEW_COLOR')return null;throw e;}
    }
    // Before/after for a replacement stays at the selected instance's peak,
    // even if the user moved the cursor before deciding to change the look.
    var b=s.bound,replace=req.replaceSelected && b && b.targetId===req.targetId && b.uid===req.expectUid && b.cue;
    var frameTime=replace ? b.cue.peak*dt : req.expect.time;
    var plan=await w.DoveRust.call({op:'proof',time:frameTime,dt:dt,frames:beat?beat.frames:req.frames,tempo:req.tempo,
      fitInterior:!replace&&!beat&&!!req.preset,
      peak:beat?beat.peakPercent:(req.params&&req.params.peak),beat:beat?beat.peak:null,last:s.frameCount-1,
      width:meta.width,height:meta.height,bpc:meta.bpc,factorX:meta.factor[0],factorY:meta.factor[1]});
    var box={session:s.session,project:s.projectKey,profile:profile(s),files:[],grid:plan.grid,exact:plan.exact};
    if(!plan.frames.length)return box;
    var list=[];
    try{
      for(var i=0;i<plan.frames.length;i++){
        if(stop())throw Object.assign(Error('已取消。'),{code:'CANCELLED'});
        var res=await svc.reserve();
        list.push({frame:plan.frames[i],token:res.token,group:res.group});
      }
      if(stop())throw Object.assign(Error('已取消。'),{code:'CANCELLED'});
      var got=await service.request('beforeFrames',{compId:req.compId,expect:req.expect,factor:plan.factor,frames:list},60000);
      if(!got||got.projectKey!==box.project||got.compId!==s.compId||got.count!==list.length)throw Error('应用前画面校验失败。');
      // Once AE accepts a capture, drain every reservation, even on cancel.
      var settled=await Promise.all(list.map(async function(r){
        try{
          var pic=await svc.read(r.token,{profile:got.displayProfile,expected:meta.displayProfile,current:function(){
            var live=w.DoveStudioState();
            return !stop()&&s.session===live.session&&s.projectKey===live.projectKey&&s.compId===live.compId&&
              box.profile===profile(live);
          }});
          return {frame:r.frame,src:pic.src,width:pic.w,height:pic.h,display:pic.display};
        }
        catch(e){return null;}
      }));
      box.files=settled.filter(Boolean);return box;
    }finally{
      await Promise.all(list.map(function(a){return svc.release(a.token).catch(function(){return false;});}));
    }
  }
  function current(q,job){
    var s=w.DoveStudioState(),b=s.bound;
    return tasks.get(q.id)===job&&!job.cancelled&&b&&key(s,b)===job.key&&s.revision===q.revision&&
           s.session===q.session&&s.projectKey===q.projectKey&&s.compId===q.compId&&b.targetId===q.targetId&&b.uid===q.uid&&
           !s.locked&&!s.uncertain&&!s.busy&&!s.editing&&service.matches(q);
  }
  function guard(q,job){
    if(!current(q,job))throw Object.assign(Error('当前镜头已变化'),{code:'CANCELLED'});
  }
  async function read(q){
    if(!q||!service||!Number.isSafeInteger(q.frame)||!q.id||tasks.has(q.id))throw Error('查看实帧的请求无效。');
    var s=w.DoveStudioState(),job={cancelled:false,key:s.bound?key(s,s.bound):''},svc=module(),r;
    tasks.set(q.id,job);
    try{
      guard(q,job);
      if(q.original){
        var match=archive.find(function(slot){return slot.id===job.key;});
        var original=match&&match.frames[q.frame];
        if(!original)throw Error(match?'这帧没有应用前的画面，请先回到峰值':'本次会话没有保留这一层的应用前画面');
        return Object.assign({},q,original);
      }
      r=await svc.reserve();guard(q,job);
      var reply=await service.request('previewPeak',{targetId:q.targetId,compId:q.compId,expectSig:service.signature(),token:r.token,group:r.group,requestedFrame:q.frame},60000);
      if(!reply||reply.targetId!==q.targetId||reply.compId!==q.compId||reply.frame!==q.frame||reply.token!==r.token||reply.group!==r.group)throw Error('实帧回执不属于当前请求。');
      var image=await svc.read(r.token,{profile:reply.displayProfile,expected:s.displayProfile,current:function(){return current(q,job);}});
      guard(q,job);
      return Object.assign({},q,{src:image.src,width:image.w,height:image.h,display:image.display});
    }finally{
      if(r)await svc.release(r.token).catch(function(){});
      tasks.delete(q.id);
    }
  }
  w.DoveProofSource={read:read,cancel:function(id){var t=tasks.get(id);if(t)t.cancelled=true;}};
  w.DoveRawView={init:function(api){service=api;},capture:capture,keep:keep,
    state:function(){return {bytes:bytes,pending:tasks.size,receipts:archive.map(function(x){return {frames:Object.keys(x.frames),grid:x.grid,exact:x.exact};})};},
    clear:function(){archive=[];bytes=0;tasks.forEach(function(t){t.cancelled=true;});}};
  w.addEventListener('pagehide',w.DoveRawView.clear);
})(window);
