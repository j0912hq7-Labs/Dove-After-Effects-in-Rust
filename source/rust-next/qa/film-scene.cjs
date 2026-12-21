'use strict';
// Serialize only this ES3 function for the root operator. Every input is part of
// the recorded QA plan. Nothing here belongs in the extension or the installer.
const fs=require('fs'),p=require('path'),crypto=require('crypto'),a=require('node:assert/strict');
function command(x){
 var root=c,comp,src,layer,bar,i,j,f,l,t,q,last=0,takes=[],seen={},before,track;
 var project=app.project,fd=root.frameDuration,marker='Dove Film Lab '+x.token;
 function ok(b,msg){if(!b)throw Error('film: '+msg);}
 function close(a,b){return Math.abs(a-b)<1e-6;}
 function addComp(name,width,height,frames){
  var k=project.items.addComp(name,width,height,1,frames*fd,29.97);
  k.displayStartFrame=108000;k.resolutionFactor=[1,1];k.comment=marker;
  ok(close(k.frameDuration,fd)&&Math.round(k.duration/fd)===frames,'rate or range');
  return k;
 }
 function current(){
  var layers=[],instances=[],others=[],keyFrames,id,n,v,m,wh,remaps=[],j0,snapshot;
  for(n=1;n<=comp.numLayers;n++){
   v=comp.layer(n);m=g.DoveBridge.metadata(v);
   if(m){
    instances.push({id:v.id,uid:m.uid,preset:m.preset,master:m.params.master,cut:m.cut/fd,anchor:m.anchor/fd,
     peak:typeof m.peak==='number'?m.peak/fd:null,pre:m.window[0]/fd,post:m.window[1]/fd,direct:!!m.directLight,
     enabled:v.enabled,locked:v.locked,mode:m.running?m.running.mode:null,activeIn:v.inPoint/fd,activeOut:v.outPoint/fd,
     silenced:!v.audioEnabled,info:m.timing||null});
    continue;
   }
   keyFrames=[];
   if(v.timeRemapEnabled){
    id=v.property('ADBE Time Remapping');
    for(j0=1;j0<=id.numKeys;j0++)keyFrames.push([id.keyTime(j0),id.keyValue(j0)]);
    if(x.op==='scan'){
     for(j0=0;j0<x.scan.length;j0++){
      var tt=x.scan[j0]*fd;
      if(tt>=v.inPoint-.000001&&tt<v.outPoint-.000001)
       remaps.push([x.scan[j0],v.id,id.valueAtTime(tt,false),v.source.duration]);
     }
    }
   }
   layers.push([v.id,v.source?v.source.id:null,v.inPoint,v.outPoint,v.startTime,v.stretch,!!v.enabled,!!v.locked,!!v.solo,!!v.timeRemapEnabled,!!v.audioEnabled,keyFrames]);
  }
  return {id:comp.id,width:comp.width,height:comp.height,frames:Math.round(comp.duration/fd),fps:comp.frameRate,fd:comp.frameDuration,start:comp.displayStartFrame,
   layers:layers,instances:instances,factor:comp.resolutionFactor,frame:Math.round(comp.time/fd),depth:project.bitsPerChannel,items:project.numItems,
   epoch:g.DoveRustHost.epoch(),queue:project.renderQueue.numItems,active:project.activeItem?project.activeItem.id:null,
   dirty:project.dirty,remaps:remaps,takes:takes};
 }
 ok(g.DoveContent===x.content&&project.bitsPerChannel===8&&!project.renderQueue.rendering,'version or bpc');
 ok(root.displayStartFrame===108000&&close(fd,100/2997),'wrong original');
 if(x.op==='init'){
  ok(project.activeItem&&project.activeItem.id===2&&root.numLayers===47&&project.numItems===x.baseline&&!project.dirty,'not a clean scratch project');
  if(x.kind==='turn'){comp=root;comp.resolutionFactor=[1,1];}
  else if(x.kind==='night'){
   comp=addComp(marker+' Night',2160,3840,1000);
   for(i=0;i<x.takes.length;i++){
    q=x.takes[i];src=project.itemByID(q.source);
    ok(src&&src instanceof FootageItem&&!src.footageMissing&&src.file&&src.file.exists&&!src.mainSource.isStill&&!src.useProxy,'missing source '+q.source);
    ok(close(src.frameDuration,fd)&&src.pixelAspect===1&&q.start===last&&q.end-q.start===q.duration&&q.framesIn>=0&&q.framesIn+q.duration<=Math.round(src.duration/fd),'take timing');
    ok(!seen[src.file.fsName],'repeated take');seen[src.file.fsName]=true;
    layer=comp.layers.add(src);layer.name='Take '+('00'+(i+1)).slice(-2);
    if(layer.hasAudio)layer.audioEnabled=false;
    layer.startTime=(q.start-q.framesIn)*fd;layer.inPoint=q.start*fd;layer.outPoint=q.end*fd;
    var scale=Math.max(comp.width/src.width,comp.height/src.height)*100;
    layer.property('ADBE Transform Group').property('ADBE Scale').setValue([scale,scale]);
    var actual={source:src.id,layer:layer.id,scale:scale,start:Math.round(layer.inPoint/fd),end:Math.round(layer.outPoint/fd),first:Math.round((layer.inPoint-layer.startTime)/fd),
     last:Math.round((layer.outPoint-layer.startTime)/fd)-1,duration:Math.round(src.duration/fd),width:src.width,height:src.height,stretch:layer.stretch,remap:!!layer.timeRemapEnabled};
    ok(actual.start===q.start&&actual.end===q.end&&actual.first===q.framesIn&&actual.last<actual.duration&&actual.stretch===100&&!actual.remap,'take changed');
    takes.push(actual);last=q.end;
   }
   ok(last===1000&&takes.length===17,'short reel');f=new File(x.music);ok(f.exists&&f.length===6406452,'wrong score');
   track=project.importFile(new ImportOptions(f));layer=comp.layers.add(track);layer.name='Night - Original 48k';layer.startTime=0;layer.audioEnabled=true;
   ok(layer.hasAudio&&!layer.hasVideo&&comp.numLayers===18,'wrong music or layers');
  }else if(x.kind==='ruler'){
   comp=addComp(marker+' Ruler',1080,144,1019);src=addComp(marker+' Scale',1080,144,1019);
   src.layers.addSolid([0.03,0.13,0.21],'Backdrop',1080,144,1,src.duration);
   bar=src.layers.addSolid([0.96,0.05,0.05],'1px per frame',26,78,1,src.duration);
   bar.property('ADBE Transform Group').property('ADBE Position').expression='[40+time/thisComp.frameDuration,72]';
   comp.layers.add(src);
  }else throw Error('bad kind');
  var viewer=comp.openInViewer();viewer.setActive();
  for(i=1;i<=comp.numLayers;i++)if(comp.layer(i).selected)comp.layer(i).selected=false;
  comp.time=0;
  return current();
 }
 comp=project.itemByID(x.comp);
 ok(comp&&comp instanceof CompItem&&comp.width===x.width&&comp.height===x.height&&comp.displayStartFrame===108000,'wrong shot');
 ok((x.kind==='turn'&&comp.id===2)||(x.kind!=='turn'&&comp.comment===marker),'scope');
 ok(close(fd,comp.frameDuration)&&Math.round(comp.duration/fd)===x.length,'duration');
 if(x.op==='status'||x.op==='scan')return current();
 ok(x.epoch===g.DoveRustHost.epoch()&&project.activeItem&&project.activeItem.id===comp.id&&project.renderQueue.numItems===x.queue,'wrong project or queue');
 ok(comp.numLayers===x.layers&&comp.resolutionFactor[0]===1&&comp.resolutionFactor[1]===1,'render resolution or layers changed');
 if(x.op==='aim'){
  ok(x.frame>=0&&x.frame<x.length,'target out of range');
  for(i=1;i<=comp.numLayers;i++)if(comp.layer(i).selected)comp.layer(i).selected=false;
  comp.time=x.frame*fd;return current();
 }
 if(x.op==='series'){
  ok((x.kind==='night'||x.kind==='turn')&&x.list&&x.list.length>0&&x.list.length<=12,'shot burst length');
  var result=[],nextDest=[],row,now;
  for(i=0;i<x.list.length;i++){
   row=x.list[i];f=new File(row.file);
   if(x.fractional){ok(row.frame>=0&&row.frame<x.length&&row.frame*4===Math.round(row.frame*4)&&(i===0||row.frame>x.list[i-1].frame),'invalid phase');}
   else ok(row.index===row.frame,'out of step');
   ok(Math.round(row.index)===row.index&&row.index>=0&&row.index<x.length&&(i===0||row.index===x.list[i-1].index+1),'nonsequential batch');
   ok(!f.exists&&f.parent.exists&&/^frame-\d{4}\.png$/.test(f.name),'unsafe path');nextDest.push(f);
  }
  for(i=0;i<x.list.length;i++){
   row=x.list[i];f=nextDest[i];now=new Date().getTime();
   comp.saveFrameToPng(row.frame*fd,f);
   result.push({index:row.index,file:f.fsName,time:row.frame*fd,ms:new Date().getTime()-now});
  }
  return {scope:g.DoveRustHost.epoch(),comp:comp.id,ack:result};
 }
 if(x.op==='export'){
  ok(x.frame>=0&&x.frame<x.length,'export out of range');
  f=new File(x.file);ok(!f.exists&&f.parent.exists,'duplicate frame or directory');
  var start=new Date().getTime();
  var render=comp,reading=null;
  if(x.ref){
   layer=comp.layer(comp.numLayers);render=layer.source;
   ok(x.kind==='ruler'&&layer.id===x.ref[0]&&render&&render.id===x.ref[1]&&render.comment===marker&&render.numLayers===2&&render.resolutionFactor[0]===1&&render.resolutionFactor[1]===1,'unrelated reference');
   ok(layer.enabled&&layer.startTime===0&&!layer.timeRemapEnabled&&layer.stretch===100&&close(fd,render.frameDuration),'unstable reference');
   var n=comp.numLayers-1-Math.floor(x.frame/100),live=comp.layer(n),out=live.source,info=g.DoveBridge.metadata(live),flash=out.layer(3);
   ok(info&&info.directLight&&info.preset==='flash'&&out.numLayers===4&&flash.enabled&&x.frame*fd>=live.inPoint&&x.frame*fd<live.outPoint,'invalid target');
   var opacity=flash.property('ADBE Transform Group').property('ADBE Opacity'),t=x.frame*fd-live.startTime;
   ok(opacity.expressionEnabled&&!opacity.expressionError&&!live.timeRemapEnabled&&live.stretch===100,'light expression');
   reading={comp:render.id,target:live.id,uid:info.uid,local:t/fd,flash:flash.id,amount:opacity.valueAtTime(t,false)};
  }
  render.saveFrameToPng(x.frame*fd,f);
  return {frame:x.frame,time:x.frame*fd,ref:reading,id:comp.id,file:f.fsName,ms:new Date().getTime()-start,bytes:f.length,epoch:g.DoveRustHost.epoch(),layers:comp.numLayers};
 }
 throw Error('unknown film task');
}
function make(args){return 'return ('+command.toString()+')('+JSON.stringify(args)+');';}
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function source(prev,kind){
 const get=(i,name='result')=>read(p.join(prev,'ae'+i,name+'.json'));
 if(kind==='ruler'){
  const spec=get(205,'config').specs[0];a.equal(spec.id,'flash');
  return {width:1080,height:144,length:1019,count:1000,duration:100,settings:Array.from({length:10},(_,i)=>({frame:50+100*i,id:'flash',name:'闪白',patch:spec.params,direct:true}))};
 }
 const base={width:2160,height:3840,duration:12};
 if(kind==='turn'){
  const hist=get(123),cfg=get(123,'config');
  a.deepEqual(hist.cases.map(x=>x.frame),[61,155,268,417]);
  return {...base,count:1016,length:1016,settings:hist.cases.map((x,j)=>({frame:x.frame,id:x.id,name:cfg.specs[j].name,patch:x.used,direct:x.directLight})),archive:hist.identity};
 }
 a.equal(kind,'night');
 const hist=get(249),plan=get(208,'config'),orig=get(208),music=p.join(prev,'rust','night.wav');
 a.ok(plan.takes.length===17&&hist.adjust.length===10&&fs.statSync(music).size===6406452);
 a.deepEqual(hist.cases.map(x=>x.frame),Array.from({length:10},(_,i)=>90*(i+1)));
 return {...base,count:1000,length:1000,music,musicSha:sha(music),takes:plan.takes,proofTakes:orig.takes,
  settings:hist.cases.map((x,i)=>{const r=hist.adjust[i];a.equal(x.frame,r.frame);a.equal(x.uid,r.confirmed.uid);a.equal(r.confirmed.master,x.master);
   return {frame:x.frame,id:x.id,name:x.id==='bright'?'亮部先行':'闪白',patch:r.confirmed.params,direct:x.id==='flash',recipe:r.change,reference:x.uid};
  }),archive:hist.identity};
}
module.exports={make,source,sha,read};
