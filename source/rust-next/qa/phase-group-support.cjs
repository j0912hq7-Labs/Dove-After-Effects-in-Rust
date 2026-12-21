'use strict';
// Only the lab operator on the designated clean 47-layer project.
function arm(g,token,mode,epoch,content){
 var quiet=mode==="B";
 if(g.__measureLive||g.DoveContent!==content||g.DoveRustHost.epoch()!==epoch||app.disableRendering!==false||app.project.renderQueue.rendering)throw Error('busy');
 var real=g.DoveLive.build;
 var receipt={token:token,used:0,quiet:quiet,started:null,release:null};
 var held={source:real,record:receipt};
 held.hook=function(){
  var old=app.disableRendering,run=new Date().getTime(),can=!!(app.project.activeItem&&app.project.activeItem.id===2&&arguments[0]&&arguments[0].id===2&&g.DoveContent===content&&g.DoveRustHost.epoch()===epoch&&!app.project.renderQueue.rendering);
  g.DoveLive.build=real;receipt.used++;receipt.active=can;receipt.started=run;receipt.before=old;
  try{
   // D holds the same accepted shot and frozen recipe but constructs every
   // optional control. E records the production request without changing it.
   if(can&&(mode==='D'||mode==='E')){
    var job=arguments[1];
    if(!job||!job.dormantFx||job.refresh||job.replaceId||job.directLight)throw Error('wrong optional comparison');
    receipt.planned=job.dormantFx;
    if(mode==='D')job.dormantFx=0;
    receipt.realized=job.dormantFx;
   }
   if(quiet&&can&&old===false)app.disableRendering=true;
   receipt.actual=app.disableRendering;
   return real.apply(this,arguments);
  } finally {
   receipt.body=new Date().getTime()-run;
   if(mode==="D"&&job&&receipt.planned)job.dormantFx=receipt.planned;
   if(quiet&&can&&old===false&&app.disableRendering===true)app.disableRendering=old;
   receipt.after=app.disableRendering;receipt.release=new Date().getTime()-run;
  }
 };
 g.__measureLive=held;g.DoveLive.build=held.hook;
 return {token:token,quiet:quiet,set:g.__measureLive.hook===g.DoveLive.build};
}
function release(g,t){
 var h=g.__measureLive,rv;
 if(!h||h.record.token!==t)throw Error('not the scoped test');
 if(g.DoveLive.build===h.hook)g.DoveLive.build=h.source;
 if(g.DoveLive.build!==h.source)throw Error('engine hook changed');
 rv=h.record;rv.closed=app.disableRendering;delete g.__measureLive;
 return rv;
}
module.exports={arm,release};
