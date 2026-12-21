'use strict';
// Only a fresh self-made chart project created by the existing QA coordinator.
// No GC, viewer changes, cache flags, file writes, commands, effect overrides,
// preference writes or changes to the actual layer.
function host(x){
 var p=app.project,g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'];
 if(!p||!g||!g.DoveJSON)return 'no validation engine';
 var J=g.DoveJSON,BR=g.DoveBridge,L=g.DoveLive,H=g.DoveRustHost,c,s,l,res;
 function ok(t,m){if(!t)throw Error(m);}
 function doc(){
  return {file:p.file?p.file.fsName:null,id:p.activeItem?p.activeItem.id:null,dirty:!!p.dirty,bpc:p.bitsPerChannel,
   epoch:H.epoch(),session:g.DoveSession,content:g.DoveContent,ae:app.version,workingSpace:String(p.workingSpace||''),
   linear:!!p.linearizeWorkingSpace,items:p.numItems,rendering:!!p.renderQueue.rendering,available:typeof app.disableRendering==='boolean',
   disabled:app.disableRendering===true,mem:memory(),timingInstalled:!!g.__DoveReadTiming};
 }
 function memory(){
  var total=null,cache=null;
  try{if(typeof app.memoryInUse==='number')total=app.memoryInUse;}catch(e1){}
  try{if(typeof $.memCache==='number')cache=$.memCache;}catch(e2){}
  return [total,cache];
 }
 function guard(){
  var q=x.ids,plate,one,m;
  ok(g.DoveContent===x.content&&g.DoveSession===x.session&&H.epoch()===x.epoch&&q&&q.kind==='rig'&&
   p.file&&p.file.fsName===(new File(x.trial)).fsName&&p.bitsPerChannel===8&&
   p.activeItem&&p.activeItem.id===q.shot&&!p.renderQueue.rendering&&app.disableRendering===false,'foreign chart');
  c=p.itemByID(q.shot);plate=p.itemByID(q.charts[0].comp);
  ok(c&&plate&&c.comment===x.tag+' shot rig'&&plate.comment===x.tag+' A rig'&&c.width===640&&c.height===360&&
   Math.abs(c.time-.6)<.00001&&Math.abs(c.frameDuration-1/30)<.00001&&c.resolutionFactor[0]===1&&c.resolutionFactor[1]===1&&
   plate.numLayers===1&&plate.layer(1).id===q.charts[0].layers[0][0]&&plate.layer(1).source.id===q.charts[0].layers[0][1]&&
   plate.layer(1).comment===x.tag+' slate'&&plate.layer(1).enabled&&!plate.layer(1).property('ADBE Effect Parade').numProperties,'chart identity');
  one=c.layer(c.numLayers);
  ok(one&&one.id===q.left&&one.source.id===plate.id&&one.enabled&&one.comment===x.tag+' left rig'&&!c.selectedLayers.length,'selection drift');
  s=x.owner;
  if(!s){ok(c.numLayers===1,'chart is not blank');return;}
  l=c.layer(1);
  ok(c.numLayers===2&&l&&l.id===s.id&&l.enabled&&!l.locked&&!l.solo&&l.containingComp.id===c.id,'target layer');
  m=BR.metadata(l);
  ok(m&&m.uid===s.uid&&m.preset==='flash'&&m.directLight&&m.params.flash===55&&m.params.master===100&&
   m.params.durationFrames===12&&l.source&&m.assets&&l.source.id===m.assets.output,'target instance');
 }
 function see(){
  var a=doc();a.layers=c.numLayers;a.at=c.time;a.selected=c.selectedLayers.length;a.idle=!g.__DoveReadTiming;
  if(s){
   var o=L.envelopeText(l);a.hostLayer=l.id;a.chars=l.comment.length;a.keys=o.length;
   a.inPoint=l.inPoint;a.outPoint=l.outPoint;a.output=l.source.id;
  }
  return a;
 }

 function attach(){
  ok(!g.__DoveReadTiming&&s&&typeof H.begin==='function'&&typeof H.finish==='function'&&
    typeof BR.isBridge==='function'&&typeof L.envelopeText==='function','another timer is installed');
  var scope={token:x.token,epoch:x.epoch,tag:x.tag,session:x.session,content:x.content,layer:s.id,comp:c.id,
   prior:[H.begin,H.finish,BR.isBridge,L.envelopeText],rows:[],current:null,start:(new Date()).getTime(),removed:false,
   fault:null,live:true,max:224};
  function same(){
   return g.__DoveReadTiming===scope&&scope.live&&scope.epoch===H.epoch()&&
    scope.session===g.DoveSession&&scope.content===g.DoveContent&&
    app.project&&app.project.activeItem&&app.project.activeItem.id===scope.comp;
  }
  function restored(){
   return H.begin===scope.prior[0]&&H.finish===scope.prior[1]&&BR.isBridge===scope.prior[2]&&L.envelopeText===scope.prior[3];
  }
  function drop(){
   scope.live=false;
   if(H.begin===begin)H.begin=scope.prior[0];
   if(H.finish===finish)H.finish=scope.prior[1];
   if(BR.isBridge===checkBR)BR.isBridge=scope.prior[2];
   if(L.envelopeText===keys)L.envelopeText=scope.prior[3];
   scope.removed=restored();
   return scope.removed;
  }
  function fault(e){
   scope.fault='timer error line '+e.line;scope.current=null;
   try{drop();}catch(ignore){}
  }
  function elapsed(k){
   if(!scope.current)return;
   try{
    var t=$.hiresTimer;
    scope.current.us.push([k,t]);
   }catch(e){fault(e);}
  }
  function begin(req){
   try{
    if(scope.current){scope.fault='overlapping request';scope.current=null;drop();}
    if(scope.live){
     var at=(new Date()).getTime(),discard;
     if(at-scope.start>45000||scope.rows.length>=scope.max||!same())drop();
     else if(req&&req.action==='selected'&&req.rust&&req.requestId&&
       (typeof req.targetId!=='number'||req.targetId===scope.layer)){
      scope.current={id:req.requestId,targeted:req.targetId===scope.layer,at:at,before:memory(),us:[]};
      scope.current.t=(new Date()).getTime();discard=$.hiresTimer;
     }
    }
   }catch(e){fault(e);}
   try{return scope.prior[0].apply(this,arguments);}
   finally{elapsed('entered');}
  }
  function finish(){
   try{return scope.prior[1].apply(this,arguments);}
   finally{
    try{
     if(scope.current){
      elapsed('end');
      if(scope.current){
       scope.current.wall=(new Date()).getTime()-scope.current.t;
       scope.current.after=memory();scope.rows.push(scope.current);scope.current=null;
      }
     }
    }catch(e){fault(e);}
   }
  }
  function checkBR(){
   elapsed('lookup');
   try{return scope.prior[2].apply(this,arguments);}
   finally{elapsed('bridge');}
  }
  function keys(){
   elapsed('identity');
   try{return scope.prior[3].apply(this,arguments);}
   finally{elapsed('envelope');}
  }
  scope.drop=drop;scope.restored=restored;
  var ready=false;
  try{
   g.__DoveReadTiming=scope;
   H.begin=begin;H.finish=finish;BR.isBridge=checkBR;L.envelopeText=keys;
   ok(H.begin===begin&&H.finish===finish&&BR.isBridge===checkBR&&L.envelopeText===keys,'timer registration');
   ready=true;return {start:scope.start,active:true};
  }finally{
   if(!ready&&drop()&&g.__DoveReadTiming===scope)delete g.__DoveReadTiming;
  }
 }
 function release(){
  var t=g.__DoveReadTiming;
  ok(t&&t.token===x.token&&t.session===x.session&&t.tag===x.tag&&t.epoch===x.epoch&&t.content===x.content,
   'cannot release an unrelated timing scope');
  var out;
  try{
   ok(!t.current,'request is still active');
   out={rows:t.rows,fault:t.fault,start:t.start,end:(new Date()).getTime(),expired:!t.live};
  }finally{
   ok(t.drop()&&t.restored(),'timing reference changed');
   if(g.__DoveReadTiming===t)delete g.__DoveReadTiming;
   ok(!g.__DoveReadTiming,'timer retained');
  }
  out.restored=t.restored();return out;
 }
 function local(){
  var held=x.mode==='held',parts=[],initial=see(),text=l.comment,pos=text.indexOf('{'),copy=text.substring(pos),
   i,k=0,durations=[],discard,first,mem0,mem1,t0,last,at,elapsed,value;
  ok(s&&x.n>=28&&x.n<=84&&x.n===Math.floor(x.n)&&pos>0&&initial.chars<=65536&&initial.keys>0,'bad read window');
  ok(x.mode==='metadata'||x.mode==='json'||x.mode==='comment'||x.mode==='fresh'||x.mode==='held','invalid timing');
  function one(){
   var a,b,z;
   if(x.mode==='comment'){ok(l.comment===text,'text changed');return;}
   if(x.mode==='json'){z=J.parse(copy);ok(z.uid===s.uid,'JSON mismatch');return;}
   if(x.mode==='metadata'){z=BR.metadata(l);ok(z&&z.uid===s.uid,'metadata mismatch');return;}
   a=BR.isBridge(l);ok(a,'not a bridge');
   b=L.envelopeText(l);ok(b.length===initial.keys,'key text changed');
   ok(l.comment===text,'comment changed');
  }
  function loop(){
   for(i=0;i<x.n;i++){
    mem0=memory();t0=(new Date()).getTime();discard=$.hiresTimer;
    if(x.mode==='fresh')BR.withViews(one);else one();
    elapsed=$.hiresTimer;at=(new Date()).getTime();mem1=memory();
    ok(elapsed>=0&&isFinite(elapsed),'clock invalid');
    durations.push([i,elapsed,at-t0,mem0[0],mem1[0],mem0[1],mem1[1]]);
   }
  }
  first=(new Date()).getTime();
  if(held)BR.withViews(loop);else loop();
  last=(new Date()).getTime();
  ok(l.comment===text,'local test changed comment');
  return {mode:x.mode,rows:durations,totalMs:last-first,before:initial,after:see()};
 }
 try{
  if(x.op==='status')res=doc();
  else if(x.op==='release')res=release();
  else{
   guard();
   if(x.op==='check')res=see();
   else if(x.op==='local')res=local();
   else if(x.op==='attach')res=attach();
   else throw Error('unknown measurement');
  }
  return J.stringify({ok:true,data:res});
 }catch(e){return J.stringify({ok:false,error:String(e)+' line '+e.line,doc:doc()});}
}
function source(x){
 return ('('+host.toString()+')('+JSON.stringify(x)+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={host,source};
