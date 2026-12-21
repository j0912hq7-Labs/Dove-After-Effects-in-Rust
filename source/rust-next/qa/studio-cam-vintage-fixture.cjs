'use strict';
// A historical exercise owns brand new procedural precompositions. It opens
// no footage, reads no project sources and never saves, closes or clears AE.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),{rootSignature}=require('./studio-ledger.cjs');
const ruler=require('./studio-cam-ruler.cjs');
const evidence=path.join(path.dirname(disk.base),'camera-roto');
const inputDigest='0aa922f6a58049500a84f890d4a799a6cdb9806ffecf110766eea2d7cc4ae2c2';
const ascii=x=>JSON.stringify(x).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function read(file,sha){
 disk.regular(file);const data=fs.readFileSync(file);
 a.equal(disk.sha(data),sha,'unexpected input '+file);return JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));
}
function sources(){
 const proof=read(path.join(evidence,'old-ruler.json'),inputDigest);
 a.deepEqual(proof.scene,ruler.scene);
 const base=read(path.join(evidence,'old-21.json'),proof.pairs);
 for(const [key,row] of Object.entries(proof.times))a.equal(disk.sha(ruler.expected(Number(key))),row.rgba);
 const shots=proof.rows.map(rec=>{
  const card=disk.cards.find(c=>c.id===rec.id),original=base.rows.find(c=>c.id===rec.id);
  a.equal(card.name,rec.name);a.equal(card.kind,rec.kind);
  a.equal(original.name,rec.name);a.equal(original.old.frames.length,12);
  const camera=rec.kind==='camera';
  a.equal(rec.cti,camera?18:60);a.equal(rec.first,camera?18:54);a.equal(rec.last,rec.first+11);
  a.equal(rec.split,camera?card.id==='dollyZoom':null);
  return {id:card.id,name:card.name,kind:card.kind,type:card.type||null,reference:rec};
 });
 a.equal(new Set(shots.map(c=>c.id)).size,21);
 return {inputDigest,proof,base,shots};
}
function selection(group,plan=sources()){
 a.match(group,/^[A-Za-z0-9_-]+$/);
 const byGroup=group==='all'?plan.shots:group==='plain'?plan.shots.filter(t=>t.kind==='camera'&&!t.reference.split):
  ['camera','roto'].includes(group)?plan.shots.filter(t=>t.kind===group):plan.shots.filter(t=>t.id===group);
 a(byGroup.length,'unknown or empty historical group');return byGroup;
}
function location(cfg,tag,create){
 a.equal(cfg.run,'ae501');a.match(cfg.content,/^[a-f0-9]{8}$/);
 a.match(tag,/^vr[a-z0-9-]{1,14}$/);
 const parts=['pending','studio-vintage',cfg.content,tag];
 const folder=path.join(cfg.output,...parts);
 return !create&&!fs.existsSync(folder)?folder:disk.child(cfg.output,parts,create);
}
let canonical;
function itemId(cfg,tag,card){
 a.equal(cfg.run,'ae501');a.match(cfg.content,/^[a-f0-9]{8}$/);
 a.match(tag,/^vr[a-z0-9-]{1,14}$/);
 if(!canonical)canonical=sources();
 const scoped=selection(card.id,canonical)[0];a.deepEqual(scoped,card);
 const label='Dove Vintage QA '+cfg.run+' '+cfg.content+' '+tag+' ';
 const prefix='VR_'+cfg.run+'_'+disk.sha(cfg.content+'-'+tag+'-'+card.id).slice(0,12);
 return {mark:label+'card-'+card.id,label,name:prefix};
}
// Serialized ES3 body. No source text from a historical JSX file is evaluated.
function vintageTask(x){
 var here=p.activeItem,q=p.renderQueue,active=here?here.id:null,qa=null,i,j,l,remap,n,keys,queue=[],root=[],epoch,dt=1/30;
 if(app.version!=='27.0x78'||g.DoveBuild!=='com.local.dove.rust/3.4.0'||g.DoveContent!==x.content||!g.DoveRustHost||
    c.numLayers!==47||q.rendering)throw Error('not the designated idle fixture');
 epoch=g.DoveRustHost.epoch();
 if(x.epoch&&x.epoch!==epoch)throw Error('changed generation');
 if(x.action!=='read'&&(!x.epoch||p.bitsPerChannel!==8))throw Error('need frozen 8 bpc test project');
 if(x.action==='read'){
  for(i=1;i<=q.numItems;i++)queue.push([q.item(i).comp.id,!!q.item(i).render]);
  for(i=1;i<=c.numLayers;i++){
   l=c.layer(i);keys=[];
   if(l.timeRemapEnabled){
    remap=l.property('ADBE Time Remapping');
    for(n=1;n<=remap.numKeys;n++)keys.push([remap.keyTime(n),remap.keyValue(n)]);
   }
   root.push([l.id,l.source?l.source.id:null,l.startTime,l.inPoint,l.outPoint,l.stretch,
    !!l.enabled,!!l.locked,!!l.selected,!!l.solo,!!l.audioEnabled,!!l.timeRemapEnabled,keys]);
  }
 }
 function valid(item){
  if(!item||!(item instanceof CompItem)||item.id===2||item.width!==640||item.height!==360||
     Math.abs(item.pixelAspect-1)>.000001||Math.abs(item.frameDuration-dt)>.000001||
     Math.abs(item.duration-5)>.000001||item.displayStartTime!==0||item.resolutionFactor[0]!==1||
     item.resolutionFactor[1]!==1)throw Error('modified ruler composition');
 }
 function marker(layer,code){
  var a=layer.property('ADBE Transform Group').property('ADBE Position');a.expression=code;
  if(!a.expressionEnabled||a.expressionError)throw Error('test marker expression failed');
 }
 function source(side,color){
  var block=p.items.addComp(x.name+'_'+side,640,360,1,5,30),k;
  block.comment=x.mark+'-'+side;block.displayStartTime=0;block.resolutionFactor=[1,1];
  block.layers.addSolid(color,'base',640,360,1,5);
  marker(block.layers.addSolid([.92,.08,.08],'moving red bar',54,146,1,5),'[45+time*180,180]');
  marker(block.layers.addSolid([.9,.9,.9],'frame marker',8,22,1,5),'[25+time*240,40]');
  for(k=1;k<=3;k++)block.layer(k).selected=false;
  valid(block);return block;
 }
 if(x.target)qa=p.itemByID(x.target.comp);
 else for(i=1;i<=p.numItems;i++){
  var item=p.item(i);
  if(item.name===x.name||item.comment===x.mark){
   if(qa)throw Error('duplicate ruler');qa=item;
  }
  if(x.action==='create'&&(item.name===x.name+'_A'||item.name===x.name+'_B'||
      item.comment===x.mark+'-A'||item.comment===x.mark+'-B'))throw Error('a ruler source already exists');
 }
 if(qa&&(qa.id===2||qa.name!==x.name||qa.comment!==x.mark||!(qa instanceof CompItem)))throw Error('foreign target');
 if(x.action==='create'){
  if(qa||!here||active!==x.active||(active!==2&&String(here.comment).indexOf(x.label+'card-')!==0))
    throw Error('unexpected active item or occupied shot');
  app.beginUndoGroup('Dove ruler '+x.card);
  try{
   qa=p.items.addComp(x.name,640,360,1,5,30);qa.comment=x.mark;
   qa.displayStartTime=0;qa.resolutionFactor=[1,1];
   var srcA=source('A',[.025,.12,.24]),srcB=source('B',[.05,.46,.12]);
   var b=qa.layers.add(srcB);b.startTime=0;b.inPoint=.5;b.outPoint=5;
   var a=qa.layers.add(srcA);a.startTime=0;a.inPoint=0;a.outPoint=2;
   a.selected=false;b.selected=false;qa.time=x.cti*dt;
   if(!g.DoveCuts.isShot(a)||!g.DoveCuts.isShot(b)||g.DoveCuts.shots(qa).length!==2||
       a.index!==1||b.index!==2)throw Error('bad ruler pair');
   valid(qa);var viewer=qa.openInViewer();if(!viewer||viewer.setActive()===false)throw Error('test viewer unavailable');
  }finally{app.endUndoGroup();}
  return {comp:qa.id,mark:qa.comment,frame:Math.round(qa.time/dt),sources:[srcA.id,srcB.id]};
 }
 function describe(comp){
  valid(comp);
  var sources=[],effects=[],k,layer,meta,kind,preset,start,last,peak,side;
  for(k=1;k<=comp.numLayers;k++){
   layer=comp.layer(k);
   if(layer.name===x.name+'_A'||layer.name===x.name+'_B'){
    side=layer.name.substr(-1);valid(layer.source);
    if(layer.source.comment!==x.mark+'-'+side||layer.source.numLayers!==3)throw Error('changed ruler source');
    sources.push({label:side,id:layer.id,source:layer.source.id,index:k,enabled:!!layer.enabled,start:layer.startTime,
      from:layer.inPoint,to:layer.outPoint,stretch:layer.stretch,selected:!!layer.selected,remapped:!!layer.timeRemapEnabled});
   }
   if(g.DoveRoto.isReveal(layer)){meta=g.DoveRoto.metadata(layer);kind='roto';}
   else if(g.DoveCamera.isMove(layer)){meta=g.DoveCamera.metadata(layer);kind='camera';}
   else continue;
   start=Math.round(meta.window[0]/dt);last=Math.round(meta.window[1]/dt);preset=meta.preset;
   if(kind==='camera')peak=start+Math.floor((last-start+1)/2);
   else peak=Math.round(meta.cut/dt);
   effects.push({kind:kind,preset:preset,id:layer.id,uid:meta.uid,first:start,last:last,peak:peak,active:!!layer.enabled,
    params:meta.params,proof:g.DoveJSON.stringify(meta.params)});
  }
  return {id:comp.id,mark:comp.comment,frame:Math.round(comp.time/dt),layers:comp.numLayers,source:sources,effects:effects,
   resolution:comp.resolutionFactor,displayStart:comp.displayStartTime};
 }
 var shot=qa?describe(qa):null;
 if(x.action==='frame'||x.action==='raw'){
  var target=x.target,found=shot&&shot.effects.length===1?shot.effects[0]:null;
  if(!qa||active!==qa.id||qa.id!==target.comp||shot.frame!==x.cti||Math.floor(x.frame)!==x.frame||
    x.frame<x.first||x.frame>x.last)throw Error('changed active ruler or invalid time');
  if(x.action==='raw'){
   if(shot.effects.length||shot.layers!==2||shot.source.length!==2||shot.source[0].label!=='A'||
      shot.source[1].label!=='B'||!shot.source[0].enabled||!shot.source[1].enabled)throw Error('not an original');
  }else if(!found||found.id!==target.id||!found.active||found.preset!==x.card||found.uid!==target.uid||
      found.proof!==target.proof||found.first!==x.first||found.last!==x.last)throw Error('wrong ruler effect');
  var file=new File(x.file);
  if(file.exists||!file.parent.exists)throw Error('occupied ruler frame');
  qa.saveFrameToPng(x.frame*qa.frameDuration,file);
  return {comp:qa.id,target:found?found.id:null,uid:found?found.uid:'',preset:found?found.preset:null,frame:x.frame};
 }
 if(x.action!=='read')throw Error('unsupported ruler action');
 return {root:root,rootId:c.id,rootTime:c.time,rootResolution:c.resolutionFactor,queue:queue,active:active,epoch:epoch,
   activeOwned:!!here&&String(here.comment).indexOf(x.label+'card-')===0,
   activeMark:active!==2&&here&&String(here.comment).indexOf(x.label)===0?here.comment:null,
   shot:shot,items:p.numItems,depth:p.bitsPerChannel,space:p.workingSpace||'',linear:!!p.linearizeWorkingSpace};
}
function descriptor(cfg,tag,card){
 const names=itemId(cfg,tag,card),{cti,first,last}=card.reference;
 const home=path.join(location(cfg,tag,false),card.id);
 return {...names,code(action,extra={}){
  a(['read','create','frame','raw'].includes(action));
  if(action!=='read')a(extra.epoch,'expected project generation');
  if(action==='create')a(Number.isSafeInteger(extra.active)&&extra.active>0);
  if(action==='raw'||action==='frame'){
   a(Number.isSafeInteger(extra.target.comp)&&extra.target.comp>2);
   a(Number.isInteger(extra.frame)&&extra.frame>=first&&extra.frame<=last);
   const file=path.resolve(extra.file);
   a.equal(path.dirname(file),home);
   const stage=action==='raw'?'original':'created';
   const name='png-'+stage+'-'+String(extra.frame).padStart(4,'0')+'.png';
   a.equal(file,path.join(home,name));
   a.equal(extra.file,file.split(path.sep).join('/'));
   disk.child(path.dirname(home),[card.id]);
   a(!fs.existsSync(file));
  }
  const x={action,cti,first,last,card:card.id,content:cfg.content,...names};
  if(action!=='read')x.epoch=extra.epoch;
  if(action==='create')x.active=extra.active;
  if(action==='frame'||action==='raw')Object.assign(x,{target:extra.target,frame:extra.frame,file:extra.file});
  return 'return ('+vintageTask.toString()+')('+ascii(x)+');';
 }};
}
function profile(state){
 a.equal(state.depth,8,'the historical reference was rendered in an 8 bpc project');
 a.equal(typeof state.space,'string');a.equal(typeof state.linear,'boolean');
 return {depth:state.depth,space:state.space,linear:state.linear};
}
function checkShot(state,context,mark,clean=false){
 a.equal(rootSignature(state),context.rootSignature,'original comp, pointer or queue changed');
 a.equal(state.epoch,context.epoch);a.deepEqual(profile(state),context.color);
 const shot=state.shot,card=mark.slice(mark.lastIndexOf('card-')+5);
 a(shot&&shot.id>2&&shot.id===state.active&&shot.mark===mark,'unowned or inactive ruler');
 a(context.cards.includes(card));a.equal(shot.frame,card.startsWith('roto-')?60:18);
 a.equal(shot.displayStart,0);a.deepEqual(shot.resolution,[1,1]);
 if(clean){
  a.equal(shot.layers,2);a.equal(shot.effects.length,0);a.equal(shot.source.length,2);
  for(const [i,r] of shot.source.entries()){
   a.equal(r.label,i?'B':'A');a.equal(r.index,i+1);
   a(r.enabled&&!r.selected&&!r.remapped&&r.stretch===100);
   a(Math.abs(r.start)<1e-6&&Math.abs(r.from-(i?0.5:0))<1e-6&&Math.abs(r.to-(i?5:2))<1e-6);
  }
  a.notEqual(shot.source[0].source,shot.source[1].source);
 }
 return shot;
}
function targetOf(card,shot,prepared,duration=12){
 a.equal(duration,12);a.equal(shot.id,prepared.id);a.equal(shot.effects.length,1);
 const rec=card.reference,t=shot.effects[0];a.equal(t.kind,card.kind);a.equal(t.preset,card.id);
 a(Number.isSafeInteger(t.id)&&t.id>0&&!prepared.source.some(s=>s.id===t.id));
 a(t.active&&t.uid&&typeof t.proof==='string');
 a.equal(t.first,rec.first);a.equal(t.last,rec.last);a.equal(t.peak,rec.reference);
 a.equal(t.params.durationFrames,12);
 return {comp:shot.id,id:t.id,uid:t.uid,first:t.first,last:t.last,peak:t.peak,proof:t.proof};
}
function manifest(cfg,tag,group,options){
 a.equal(cfg.content,options.content,'expected frozen content');a.match(options.content,/^[a-f0-9]{8}$/);
 const inputs=sources(),cards=selection(group,inputs);
 a.deepEqual(cards,options.cards);a.equal(options.twins,false);
 a(!cards.some(r=>!r.reference));location(cfg,tag,false);
 return inputs;
}
module.exports={evidence,read,ruler,inputDigest,sources,selection,location,itemId,vintageTask,descriptor,profile,checkShot,targetOf,manifest};
