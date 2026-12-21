'use strict';
// No host access in this module. The ES3 routine below is inserted only by the owned lab transport.
const a=require('node:assert/strict');
const SHA='a3e34456369af2d6392494a7b9123118ae470b49f01f78b4fb4796867d70483c';
const MOV='1f31adcd8b1ba7834342f2cd43464e6a451e5e9485c087a450e89a5c4af16a4e';
const AEP='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const ORIGINAL='165e3d871b1f844bd6c80f405718e6583d6be4a2b6eca6a736f66dce12626abd';
const DECODER='5d81d71c72b3c21f8cc306af289406bb2f309a61dd2546089e5ebbdf061e4d26';
function target(f,forward=false){
 a(Number.isInteger(f*4)&&f>=0&&f<=(forward?959.75:1020));
 // One deliberately exact source-end key. All interior quarter probes avoid integer source ties.
 const q=f-61,src=forward||q<0?f:q<1?960-q*1.375:960-q-.375;
 const expected=src===960?959:Math.floor(src+1e-8);
 // AE stores time-remap key values as float32 seconds and interpolates
 // between them. Keep the analytic label independent of the host clock.
 const mid=Math.fround(958.625/30)*30,last=Math.fround(.625/30)*30;
 const stored=forward||q<0?f:q<1?960+(mid-960)*q:mid+(last-mid)*(q-1)/958;
 a(expected>=0&&expected<960);a.equal(stored===960?959:Math.floor(stored+1e-8),expected);
 return {f,src,stored,expected,forward};
}
function plan(){
 const p=[];
 function add(kind,t,extra={}){
  p.push({n:p.length,kind,...target(t,kind==='control'),...extra});
 }
 add('cold',61);
 for(const f of [723,281,963,122,540,1019,98,320,900,1020])add('jump',f);
 for(const f of [299,300,301,302,539,540,541,542,779,780,781,782])add('gop',f);
 for(const f of [58,59,60,60.5,60.75,61,61.25,61.5,61.75,62,62.25,62.5,62.75,63,63.5,64,65,
                 300.25,300.5,300.75,780.25,780.5,780.75,1019.5,1019.75])add(Number.isInteger(f)?'edge':'sub',f);
 for(const trail of [
  [61,135,218,400,650,830,1019,590,64,182,502,874,497,229,301],
  [901,782,781,779,602,330,89,65,60,62,1017,751,502,173,61],
  [60,61,62,61,90,751,800,953,90,124,601,1020,76,63,780]
 ]){
  add('shuttle',trail.at(-1),{trail});
  add('stop',trail.at(-1),{holdMs:450});
 }
 for(const f of [0,1,2,59,60,238,239,240,241,478,479,480,481,718,719,720,721,957,958,959])add('control',f);
 add('return',61);
 return p;
}
function follow(){
 return [58,59,60,60.5,61,61.25,61.5,61.75,62,62.5,63,64,65].map((f,n)=>({n,kind:'zero',...target(f)}));
}
function stamp(content,tag){
 a.match(content,/^[0-9a-f]{8}$/);a.match(tag,/^[a-z][a-z0-9-]{1,10}$/);
 return 'Dove GOP ae501 '+content+' '+tag;
}
function config(cfg,home,tag){
 const p=require('node:path').win32;
 a.equal(home,'C:\\DoveLab\\RN20261219');a.equal(cfg.run,'ae501');a.equal(cfg.sourceSha,ORIGINAL);
 a.equal(cfg.output,p.join(home,'ae501'));a.equal(cfg.fixture,p.join(cfg.output,'fixture.aep'));
 a.equal(p.basename(cfg.extension),'DoveRustLab_ae501');
 a(Number.isInteger(cfg.port)&&cfg.port>1024&&cfg.port<65536);
 a.match(cfg.installed['wasm/engine.wasm'],/^[a-f0-9]{64}$/);
 const note=stamp(cfg.content,tag);
 return {note,content:cfg.content,label:tag,engine:cfg.installed['wasm/engine.wasm'],root:p.join(cfg.output,'pending','gop',cfg.content,tag)};
}
function safeFile(root,op,t){
 a(['base','zero'].includes(op)&&Number.isInteger(t.n)&&t.n>=0&&t.n<100);
 return require('node:path').join(root,op+'-'+String(t.n).padStart(3,'0')+'.png');
}
function host(p,g,c,s,op,q,prior,fileName) {
 // ExtendScript ES3. No eval, host file discovery, source remap edits or project save/close.
 var appVersion=app.version,fd=1/30,clip,master,test,forward,first,second,extra,remap,j,item,viewer=p.activeItem;
 function need(v,why){if(!v)throw Error("GOP "+why);}
 function near(a,b){return typeof a==="number"&&isFinite(a)&&Math.abs(a-b)<.000005;}
 function valid(f){return f&&!f.alias&&f.exists&&f.length===725849;}
 function notBusy(){
  need(p.file&&!p.file.alias&&appVersion==="27.0x78"&&g.DoveContent===s.content&&g.DoveBuild==="com.local.dove.rust/3.4.0"&&
   g.DoveRustHost&&g.DoveRustHost.epoch()===s.epoch&&p.bitsPerChannel===8&&!app.disableRendering&&
   !p.renderQueue.rendering&&c&&c.id===2&&c.numLayers===47&&c.width===2160&&c.height===3840&&
   Math.round(c.duration/c.frameDuration)===1016,"environment");
 }
 function ids(){
  return {master:master.id,control:forward.id,clip:clip.id,a:first.id,b:second.id,ref:test.id,n:p.numItems};
 }
 function checkIDs(d){
  var v=ids();
  need(v.master===d.master&&v.control===d.control&&v.clip===d.clip&&v.a===d.a&&v.b===d.b&&v.ref===d.ref,"scene IDs");
 }
 function findLayer(t,id){
  var k;
  for(k=1;k<=t.numLayers;k++)if(t.layer(k).id===id)return t.layer(k);
  return null;
 }
 function normalComp(t,name,count){
  need(t&&t instanceof CompItem&&!t.useProxy&&t.name===name&&t.comment===name&&
   t.width===640&&t.height===360&&near(t.pixelAspect,1)&&near(t.frameDuration,fd)&&
   near(t.duration,count*fd)&&t.resolutionFactor[0]===1&&t.resolutionFactor[1]===1&&!t.motionBlur&&!t.frameBlending,"composition");
 }
 function normalLayer(l){
  need(l&&l.source&&l.source.id===clip.id&&l.enabled&&near(l.stretch,100)&&!l.solo&&!l.guideLayer&&
   !l.motionBlur&&!l.frameBlending&&l.property("ADBE Effect Parade").numProperties===0&&
   l.property("ADBE Mask Parade").numProperties===0,"source layer");
 }
 function checkScene(){
  normalComp(master,s.note,1021);normalComp(forward,s.note+" control",960);
  need(clip&&clip instanceof FootageItem&&clip.comment===s.note+" source"&&clip.file&&clip.file.fsName===media.fsName&&
   valid(clip.file)&&!clip.useProxy&&clip.width===640&&clip.height===360&&near(clip.duration,32)&&
   near(clip.frameDuration,fd)&&!clip.hasAudio,"media identity");
  normalLayer(first);normalLayer(second);normalLayer(test);
  need(near(first.inPoint,0)&&near(first.outPoint,61*fd)&&near(first.startTime,0)&&!first.timeRemapEnabled&&
    near(second.startTime,61*fd)&&near(second.inPoint,61*fd)&&near(second.outPoint,1021*fd)&&
    second.timeRemapEnabled&&near(test.inPoint,0)&&near(test.startTime,0)&&near(test.outPoint,32)&&!test.timeRemapEnabled&&forward.numLayers===1,"timing");
  remap=second.property("ADBE Time Remapping");
  need(remap&&!remap.expressionEnabled&&remap.numKeys===3&&near(remap.keyTime(1),61*fd)&&near(remap.keyTime(2),62*fd)&&
   near(remap.keyTime(3),1020*fd)&&remap.keyValue(1)===clip.duration&&near(remap.keyValue(2),958.625*fd)&&
   near(remap.keyValue(3),.625*fd),"time remap");
  for(j=1;j<=3;j++)need(remap.keyInInterpolationType(j)===KeyframeInterpolationType.LINEAR&&
   remap.keyOutInterpolationType(j)===KeyframeInterpolationType.LINEAR,"remap interpolation");
  if(op==="zero"){
   need(master.numLayers===3,"zero layer count");
   for(j=1;j<=3;j++){
    item=master.layer(j);
    if(item.id!==first.id&&item.id!==second.id){
     var m=g.DoveBridge.metadata(item);
     need(m&&m.created==="3.4.0"&&m.build===g.DoveBuild&&m.engine==="live"&&m.preset==="flash"&&
      m.aId===first.id&&m.bId===second.id&&near(m.cut,61*fd)&&m.scope&&m.scope.mode==="full"&&
      m.picture==="stills"&&m.params&&m.params.master===0&&item.enabled,"zero transition");
     extra={id:item.id,uid:m.uid};
    }
   }
   need(extra&&(!s.zeroUid||extra.uid===s.zeroUid),"zero instance");
  }else if(op!=="back"&&op!=="show"&&op!=="inspect")need(master.numLayers===2&&p.numItems===88,"unmodified fixture");
 }
 function init(){
  need(viewer&&viewer.id===2&&!p.dirty&&p.numItems===85&&valid(media)&&prior===null&&op==="create"&&q.kind==="cold","initial scene");
  for(j=1;j<=p.numItems;j++){
   item=p.item(j);
   need(item.name!==s.note&&item.name!==s.note+" control"&&item.comment!==s.note+" source","duplicate");
  }
  app.beginUndoGroup("Dove GOP "+s.label);
  try{
   var options=new ImportOptions(media);options.sequence=false;
   options.importAs=ImportAsType.FOOTAGE;
   clip=p.importFile(options);clip.comment=s.note+" source";
   need(near(clip.duration,32)&&near(clip.frameDuration,fd)&&!clip.hasAudio,"import");
   forward=p.items.addComp(s.note+" control",640,360,1,32,30);forward.comment=s.note+" control";
   master=p.items.addComp(s.note,640,360,1,1021*fd,30);master.comment=s.note;
   master.displayStartFrame=108000;
   forward.resolutionFactor=[1,1];master.resolutionFactor=[1,1];
   forward.frameBlending=false;forward.motionBlur=false;master.frameBlending=false;master.motionBlur=false;
   test=forward.layers.add(clip);test.startTime=0;test.inPoint=0;test.outPoint=32;test.selected=false;
   first=master.layers.add(clip);first.startTime=0;first.inPoint=0;first.outPoint=61*fd;first.selected=false;
   second=master.layers.add(clip);second.startTime=61*fd;second.inPoint=61*fd;second.outPoint=1021*fd;
   second.timeRemapEnabled=true;
   remap=second.property("ADBE Time Remapping");
   remap.setValueAtTime(61*fd,clip.duration);remap.setValueAtTime(62*fd,958.625*fd);remap.setValueAtTime(1020*fd,.625*fd);
   for(j=remap.numKeys;j>0;j--){
    var pos=remap.keyTime(j)/fd;
    if(!near(pos,61)&&!near(pos,62)&&!near(pos,1020))remap.removeKey(j);
   }
   for(j=1;j<=remap.numKeys;j++)remap.setInterpolationTypeAtKey(j,KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);
   first.selected=false;second.selected=false;
  }finally{app.endUndoGroup();}
 }
 var media=new File(s.media),folder=new Folder(s.folder),tclock=(new Date()).getTime(),output=null;
 notBusy();
 need(folder.exists&&!folder.alias&&media.parent.fsName===folder.fsName&&valid(media),"sandbox");
 if(fileName){
  output=new File(fileName);
  need(output.parent.fsName===folder.fsName&&!output.alias&&!output.exists&&
   /^(base|zero)-[0-9]{3}\.png$/.test(output.name),"new capture only");
 }
 if(op==="create"){
  need(output!==null,"cold output");init();
 }else{
  need(prior&&viewer&&(viewer.id===prior.master||(op==="inspect"&&(viewer.id===2||viewer.id===prior.control))),"active scene");
  master=p.itemByID(prior.master);forward=p.itemByID(prior.control);clip=p.itemByID(prior.clip);
  first=findLayer(master,prior.a);second=findLayer(master,prior.b);test=findLayer(forward,prior.ref);checkIDs(prior);
 }
 checkScene();
 if(typeof s.priorCursor==="number"&&op!=="inspect"&&op!=="back")need(near(master.time/fd,s.priorCursor),"cursor drift");
 var control=q&&q.forward,where=control?forward:master,at=q?q.f:61;
 var snap={ids:ids(),original:c.id,sourceDuration:clip.duration,origin:master.displayStartFrame,epoch:s.epoch,
  layerStart:second.inPoint,keys:[[61,remap.keyValue(1)],[62,remap.keyValue(2)],[1020,remap.keyValue(3)]],
  nearEnd:remap.valueAtTime(61.5*fd,false),zero:extra||null,trail:[]};
 need(snap.origin===108000&&snap.nearEnd<clip.duration&&snap.nearEnd>0,"boundary");
 if(op==="inspect"){snap.active=viewer.id;snap.cursor=master.time/fd;return snap;}
 if(op==="back"){
  need(!output&&viewer.id===master.id,"return target");
  c.openInViewer();snap.active=p.activeItem.id;need(snap.active===2,"return failed");return snap;
 }
 need(q&&q.f>=0&&q.f<=(control?959.75:1020)&&output,"time");
 var sampleT=at*fd,loopT;
 if(q.kind==="shuttle"){
  need(q.trail&&q.trail.length===15,"trail");
  for(j=0;j<q.trail.length;j++){
   loopT=q.trail[j];need(loopT>=0&&loopT<=1020&&Math.floor(loopT)===loopT,"shuttle range");
   master.time=loopT*fd;
   snap.trail.push({sent:loopT,read:master.time/fd,wall:(new Date()).getTime()-tclock});
  }
 }else if(q.kind==="stop"){
  need(near(master.time/fd,at),"settled cursor drift");
 }else if(!control&&Math.floor(at)===at&&op!=="zero")master.time=sampleT;
 snap.mapping=(control||at<61)?at:remap.valueAtTime(sampleT,false)/fd;
 need(near(snap.mapping,q.stored),"mapped source");
 snap.at=at;snap.cursor=master.time/fd;
 if(!control&&Math.floor(at)===at&&op!=="zero")need(near(snap.cursor,at),"cursor mismatch");
 var begin=(new Date()).getTime();
 where.saveFrameToPng(sampleT,output);
 snap.requestMs=(new Date()).getTime()-begin;
 if(op==="create"){master.openInViewer();master.resolutionFactor=[1,1];}
 snap.active=p.activeItem.id;snap.elapsedMs=(new Date()).getTime()-tclock;
 need(snap.active===master.id,"active viewer changed");
 return snap;
}
module.exports={SHA,MOV,AEP,ORIGINAL,DECODER,target,plan,follow,stamp,config,safeFile,host};
