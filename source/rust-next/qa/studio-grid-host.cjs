'use strict';
// Scripts for controls.probe. A separate, tagged duplicate for each card.
// No writes to composition 2, its layers, shared sources, or the project file.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs');
const all=['pip','portal','slit','bright','slices','timeslice','datamosh'];
const scales=[18,20,16,15,12,10,9,8,7,6,5,4,3,2,1],pilot=[18,16,1],frames=[59,61,63];
const key=(label,k,f)=>label+'-x'+k+'-'+f;
const quote=x=>JSON.stringify(x).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function gridTask(x) {
 var count=p.numItems,queue=p.renderQueue,active=p.activeItem,i,j,v,comp=null,live=null,here=active?active.id:null;
 var epoch=g.DoveRustHost.epoch(),root=[],rows=[],peak=61,needle=x.name,original;
 if(g.DoveContent!==x.content||g.DoveBuild!=='com.local.dove.rust/3.4.0'||queue.rendering||c.numLayers!==47||
    c.id!==2||c.width!==2160||c.height!==3840||Math.round(c.duration/fd)!==1016||Math.round(c.time/fd)!==peak)
   throw Error('wrong fixture, build, queue or pointer');
 if(x.epoch&&epoch!==x.epoch)throw Error('changed project');
 function inspectRoot(){
  var item,layer,keys,remap,t;
  for(i=1;i<=queue.numItems;i++){item=queue.item(i);rows.push([item.comp.id,!!item.render]);}
  for(i=1;i<=c.numLayers;i++){
   layer=c.layer(i);keys=[];
   if(g.DoveBridge.isBridge(layer)||g.DoveStack.isFx(layer)||g.DoveRoto.isRoto(layer)||g.DoveCamera.isMove(layer))throw Error('unexpected source effect');
   if(layer.timeRemapEnabled){
    remap=layer.property('ADBE Time Remapping');
    for(t=1;t<=remap.numKeys;t++)keys.push([remap.keyTime(t),remap.keyValue(t)]);
   }
   root.push([layer.id,layer.source?layer.source.id:null,layer.startTime,layer.inPoint,layer.outPoint,layer.stretch,
    !!layer.locked,!!layer.enabled,!!layer.selected,!!layer.solo,!!layer.audioEnabled,!!layer.timeRemapEnabled,keys]);
  }
  return {id:c.id,frame:Math.round(c.time/fd),time:c.time,frameDuration:fd,resolution:c.resolutionFactor,
    bitDepth:p.bitsPerChannel,layers:root,queue:rows};
 }
 function same(a,b){return a&&b&&a.length===2&&b.length===2&&a[0]===b[0]&&a[1]===b[1];}
 function own(item){
  return item&&item instanceof CompItem&&item.id!==2&&item.name===needle&&item.comment===x.mark&&
   item.width===2160&&item.height===3840&&Math.abs(item.frameDuration-fd)<.0000001&&
   Math.abs(item.duration-c.duration)<.0000001&&Math.round(item.time/fd)===peak;
 }
 if(x.action==='frame')comp=p.itemByID(x.guard.comp);
 else{
  original=inspectRoot();
  for(i=1;i<=count;i++){
   v=p.item(i);
   if(v.name!==needle&&v.comment!==x.mark)continue;
   if(comp||!own(v))throw Error('duplicate or unowned grid fixture');
   comp=v;
  }
 }
 var previous=active&&active instanceof CompItem&&here!==2&&String(active.comment).indexOf(x.prefix)===0;
 if(x.action==='create'){
  if(comp||!active||here!==x.active||(here!==2&&(!previous||active.comment!==x.previous))||
    !same(c.resolutionFactor,x.baseFactor)||Math.abs(c.time-x.baseTime)>.000001||p.bitsPerChannel!==8)
    throw Error('fixture state changed, duplication refused');
  app.beginUndoGroup('Dove Grid QA '+x.card);
  try{
   var fresh=c.duplicate();
   if(!fresh||fresh.id===2||!(fresh instanceof CompItem)||fresh.numLayers!==47||p.numItems!==count+1)throw Error('no unique duplicate');
   fresh.name=needle;fresh.comment=x.mark;fresh.time=c.time;
   if(!own(fresh)||!same(fresh.resolutionFactor,c.resolutionFactor))throw Error('unexpected duplicate');
   for(j=1;j<=c.numLayers;j++){
    var a=c.layer(j),b=fresh.layer(j);
    if(a.id===b.id||(a.source?a.source.id:null)!==(b.source?b.source.id:null)||a.startTime!==b.startTime||
       a.inPoint!==b.inPoint||a.outPoint!==b.outPoint||a.stretch!==b.stretch||!!a.enabled!==!!b.enabled)
      throw Error('duplicate does not preserve source timing');
   }
   var view=fresh.openInViewer();if(view)view.setActive();
  }finally{app.endUndoGroup();}
  return {mark:fresh.comment,id:fresh.id,frame:Math.round(fresh.time/fd),epoch:epoch};
 }
 function inspect(item){
  var layer,m,k;
  if(!own(item))throw Error('unowned composition');
  for(k=1;k<=item.numLayers;k++){
   layer=item.layer(k);
   if(g.DoveRoto.isRoto(layer)||g.DoveCamera.isMove(layer)||g.DoveStack.isFx(layer))throw Error('unrelated effect');
   if(!g.DoveBridge.isBridge(layer))continue;
   m=g.DoveBridge.metadata(layer);
   if(live||!m||m.preset!==x.card||!m.uid||!m.params||!layer.enabled)throw Error('unexpected bridge');
   var at=typeof m.peak==='number'?m.peak:typeof m.anchor==='number'?m.anchor:m.cut;
   live={id:layer.id,uid:m.uid,preset:m.preset,master:m.params.master,peak:Math.round(at/fd),cut:Math.round(m.cut/fd),
    first:Math.round(m.window[0]/fd),last:Math.round(m.window[1]/fd),params:g.DoveJSON.stringify(m.params),
    enhanced:!!m.enhanced,a:m.aId,b:m.bId};
  }
  return {id:item.id,mark:item.comment,factor:item.resolutionFactor,time:item.time,frame:Math.round(item.time/fd),layers:item.numLayers,live:live};
 }
 var shot=comp?inspect(comp):null;
 if(x.action==='read')return {active:here,previous:previous?active.comment:null,root:original,epoch:epoch,shot:shot,items:count};
 if(x.action!=='frame')throw Error('bad operation');
 var guard=x.guard,factor=x.factor,frame=x.frame,old;
 if(!shot||here!==shot.id||shot.id!==guard.comp||!same(shot.factor,guard.factor)||shot.frame!==peak||
   Math.abs(shot.time-guard.time)>.000001||guard.layers!==shot.layers||p.bitsPerChannel!==8||
   Math.floor(frame)!==frame||(frame!==59&&frame!==61&&frame!==63)||Math.floor(factor)!==factor||
   (',18,20,16,15,12,10,9,8,7,6,5,4,3,2,1,').indexOf(','+factor+',')<0)
   throw Error('unexpected frame request or changed composition');
 if(guard.uid){
  if(!live||live.uid!==guard.uid||live.id!==guard.target||live.master!==guard.master||live.params!==guard.params||
     live.peak!==61||live.enhanced||live.last-live.first+1!==12)throw Error('effect changed');
 }else if(live||shot.layers!==47)throw Error('raw shot is not clean');
 var dest=new File(x.file);
 if(dest.exists||!dest.parent.exists)throw Error('occupied frame destination');
 old=[shot.factor[0],shot.factor[1]];
 try{
  if(!same(old,[factor,factor]))comp.resolutionFactor=[factor,factor];
  if(!same(comp.resolutionFactor,[factor,factor]))throw Error('unsupported factor');
  comp.saveFrameToPng(frame*fd,dest);
 }finally{
  if(!same(comp.resolutionFactor,old))comp.resolutionFactor=old;
  if(!same(comp.resolutionFactor,old)||Math.abs(comp.time-guard.time)>.000001)throw Error('resolution or pointer restoration unconfirmed');
 }
 return {comp:comp.id,uid:live?live.uid:null,target:live?live.id:null,master:live?live.master:null,
   frame:frame,factor:factor,restored:comp.resolutionFactor,epoch:epoch};
}
function spec(cfg,tag,card){
 a.match(cfg.run,/^ae5\d\d$/);a.match(cfg.content,/^[\da-f]{8}$/);a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);a(all.includes(card));
 const prefix='Dove Grid QA '+cfg.run+' '+cfg.content+' '+tag+' ',mark=prefix+card;
 const name='DG_'+cfg.run+'_'+cfg.content+'_'+tag+'_'+card;
 return {mark,name,prefix,code(action,values={}){
  a(['read','create','frame'].includes(action));if(action!=='read')a(values.epoch);
  if(action==='frame'){a(scales.includes(values.factor));a(frames.includes(values.frame));a(values.guard.comp!==2);}
  return 'return ('+gridTask.toString()+')('+quote({...values,action,prefix,mark,name,card,content:cfg.content})+');';
 }};
}
function guard(shot){
 const m=shot.live;
 return {comp:shot.id,layers:shot.layers,time:shot.time,factor:shot.factor,uid:m?m.uid:null,
   target:m?m.id:null,master:m?m.master:null,params:m?m.params:null};
}
function summary(shot){
 const g=guard(shot);if(g.params)g.params=disk.sha(g.params);return g;
}
function journal(folder,ctx){
 const token=disk.sha(JSON.stringify(ctx));
 const locate=(card,step,kind)=>{
  a(all.includes(card));
  a.match(step,/^(?:create|apply|master-(?:0|1|100)|finish|(?:raw|initial|n0|n1|n100)-x\d{1,2}-(?:59|61|63))$/);
  return path.join(folder,card,step+'.'+kind+'.json');
 };
 function intent(card,step){
  const f=locate(card,step,'intent');disk.regular(f);const entry=disk.read(f);
  a.equal(entry.token,token);a.equal(entry.card,card);a.equal(entry.step,step);return entry;
 }
 function result(card,step){
  const f=locate(card,step,'receipt');if(!fs.existsSync(f))return null;
  disk.regular(f);const r=disk.read(f);a.equal(r.intent,disk.sha(JSON.stringify(intent(card,step))));
  a.equal(r.token,token);return r.data;
 }
 function begin(card,step,details){
  disk.child(folder,[card],true);a(!result(card,step));
  const e={card,step,token,at:new Date().toISOString(),details};
  disk.save(locate(card,step,'intent'),e);return e;
 }
 function finish(e,data,observed=false){
  a.deepEqual(e,intent(e.card,e.step));
  disk.save(locate(e.card,e.step,'receipt'),{token,at:new Date().toISOString(),observed,intent:disk.sha(JSON.stringify(e)),data});
  return data;
 }
 function pending(){
  const missing=[];
  for(const card of all){
   if(!fs.existsSync(path.join(folder,card)))continue;
   for(const name of fs.readdirSync(disk.child(folder,[card]))){
    if(!name.endsWith('.intent.json'))continue;
    const step=name.slice(0,-12);if(!result(card,step))missing.push(intent(card,step));
   }
  }
  return missing;
 }
 return {begin,finish,pending,result,intent};
}
module.exports={spec,all,scales,pilot,frames,key,guard,summary,journal,gridTask};
