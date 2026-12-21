
'use strict';
const {fs,id,cfg,path,out,call,js,log,wait,ensure,shot,info,status,probe,fixture,main,val,assert,click,enter,until,focus,signature,sample,journal,ready,details}=require('./controls.cjs');
const [op,tag,extra,more]=process.argv.slice(3);
const snapshot=()=>js('({panel:DoveStudioState(),info:DovePanelInfo(),rust:DoveRust.details()})');
main(async()=>{
 const pre=await ready(),state=await snapshot();
 assert(!state.panel.busy && !state.panel.locked && !state.panel.uncertain && !state.panel.editing);
 assert(state.info.connected&&state.rust.alive&&state.rust.content===cfg.content);
 const t=Date.now();
 if(op==='aim'){
    assert(!pre.instances.length&&pre.layers===47);
    await signature();
    if(+tag!==pre.frame){
      assert(Number.isInteger(+tag)&&+tag>=0&&+tag<1016);
      await probe('if(!p.activeItem||p.activeItem.id!==2||c.numLayers!==47)throw Error("not empty");c.time='+Number(tag)+'*fd;return {frame:Math.round(c.time/fd)};');
      await focus();await until('DoveStudioState().frame==='+Number(tag));
    }
    if(extra&&Number(extra)!==state.info.frames0){await enter('#frames',Number(extra));await until(info+'.frames0==='+Number(extra));}
 }else if(op==='select'){
   const v=pre.instances.find(x=>x.id===Number(tag))||pre.instances[Number(tag)-1];assert(v);
   await probe('var found=0;for(i=1;i<=c.numLayers;i++){l=c.layer(i);l.selected=l.id==='+v.id+';if(l.selected)found++;}return {selected:found};');
   await focus();await until(info+'.bound==='+v.id+'&&!DoveStudioState().busy',13000);
 }else if(op==='sample'){
    for(const a of extra.split(',')){const f=Number(a);assert(Number.isInteger(f)&&f>=0&&f<1016);const r=await sample(tag+'-'+a,more!=='proxy',f);console.log(f,r.ms,r.width,r.height);}
 }else if(op==='card'){
   if(state.panel.frame!==pre.frame)throw Error('not on frame');
   assert.equal(state.panel.compId,pre.comp);
   if(extra)assert.equal(pre.frame,+extra);
   const sl='[data-card="'+ensure(tag)+'"]';
   await click('[data-page="library"]');await until(info+'.page==="library"');
   await js('(()=>{window.__eventsQA=[];var el=document.querySelector('+JSON.stringify(sl)+');if(!el)throw Error("no card");el.addEventListener("click",function(e){var t=performance.now();window.__eventsQA.push({type:"click",trusted:e.isTrusted,at:t});requestAnimationFrame(function(){window.__eventsQA.push({type:"first-rAF",visible:!!DovePanelInfo().progress,ms:performance.now()-t});requestAnimationFrame(function(){window.__eventsQA.push({type:"next-rAF",visible:!!DovePanelInfo().progress,ms:performance.now()-t});});});},{capture:true,once:true});})();');
   await click(sl,more==='shift'?8:0);
   log('card-sent',{tag,frame:pre.frame,feedback:await js('window.__eventsQA'),state:await js('DoveStudioState()')});
   await until(info+'.bound&&!'+info+'.progress&&!DoveStudioState().busy && DoveStudioState().bound',145000);
   const now=await snapshot();log("applied",{tag,ms:Date.now()-t,events:await js('window.__eventsQA'),now});
   const a=await ready();assert.equal(a.frame,pre.frame);assert(a.instances.some(i=>i.id===now.panel.bound.targetId));
   if(a.instances.length===1)log('first-meta',await details());
 }else if(op==='page'){await click('[data-page="'+ensure(tag)+'"]');await until(info+'.page==="'+ensure(tag)+'"');
 }else if(op==='set'){
   assert.equal(pre.instances.length,1);assert.equal(state.panel.bound.targetId,pre.instances[0].id);
   await enter(val(ensure(tag)),Number(extra));
   await until(info+'.params.'+tag+'==='+Number(extra)+'&&!DoveStudioState().busy',30000);
   const a=await details();assert.equal(a.live.uid,pre.instances[0].uid);assert.equal(a.live.params[tag],Number(extra));log('set-verified',a);
 }else if(op==='click'){await click(tag);
 }else throw Error('unknown action');
 const result=await snapshot();
 console.log(JSON.stringify({ms:Date.now()-t,frame:result.panel.frame,length:result.info.frames0,b:result.panel.bound,params:result.info.params,t:result.rust.timings.filter(x=>!['status','selected'].includes(x.action)).slice(-6)}));
});