'use strict';
// Generated calibration chart. Only the private trial may change bit depth,
// content, masks, or layer opacity. Product commands use the CEP transport.
function bpcHost(x){
 var g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'],p=app.project;
 if(!g||!g.DoveJSON)return 'missing native engine';
 var J=g.DoveJSON,trial=new File(x.trial),main=new File(x.main),W=384,H=192,F=18,N=36,fd=1/30;
 var c,chart,probe,view,plate,target,ids=x.ids,tag=x.tag,i,j,m,result;
 function ok(v,msg){if(!v)throw Error(msg);}
 function eq(a,b){return Math.abs(a-b)<0.0000001;}
 function isFile(f){return p&&p.file&&p.file.fsName===f.fsName;}
 function doc(){
  return {file:p.file?p.file.fsName:null,id:p.activeItem?p.activeItem.id:null,dirty:!!p.dirty,bpc:p.bitsPerChannel,
   epoch:g.DoveRustHost.epoch(),session:g.DoveSession,content:g.DoveContent,ae:app.version,
   workingSpace:String(p.workingSpace||''),linear:!!p.linearizeWorkingSpace,items:p.numItems,rendering:!!p.renderQueue.rendering};
 }
 function close(){
  ok(!p.renderQueue.rendering&&p.close(CloseOptions.DO_NOT_SAVE_CHANGES),'trial close failed');
  p=app.project;ok(p&&!p.file&&!p.numItems&&!p.dirty,'blank project expected');
 }
 function open(f){
  ok(f.exists,'missing saved fixture');app.beginSuppressDialogs();
  try{p=app.open(f);}finally{app.endSuppressDialogs(false);}
  ok(isFile(f),'wrong saved fixture');
 }
 function bitDepth(bits){
  ok(bits===8||bits===16||bits===32,'bad depth');
  if(p.bitsPerChannel!==bits){
   app.beginSuppressDialogs();
   try{p.bitsPerChannel=bits;}finally{app.endSuppressDialogs(false);}
  }
  ok(p.bitsPerChannel===bits,'lost bit depth');
 }
 function tr(l,name){return l.property('ADBE Transform Group').property('ADBE '+name);}
 function owner(l,id,comment){ok(l&&l.id===id&&l.comment===tag+comment,'unexpected fixture object '+comment);}
 function comp(id,key){
  var a=p.itemByID(id);
  owner(a,id,key);
  ok(a instanceof CompItem&&a.width===W&&a.height===H&&eq(a.frameDuration,fd)&&eq(a.duration,N*fd)&&
     a.resolutionFactor[0]===1&&a.resolutionFactor[1]===1,'wrong test raster');
  return a;
 }
 function makeComp(key){
  var a=p.items.addComp(tag+key,W,H,1,N*fd,30);a.comment=tag+key;
  a.displayStartTime=0;a.resolutionFactor=[1,1];a.time=F*fd;return a;
 }
 function add(l,key){l.comment=tag+key;return l;}
 function chartSolid(key,pos,width,rgb){
  var s=add(chart.layers.addSolid(rgb,tag+key,width,H,1,N*fd),key);
  tr(s,'Position').setValue([pos,H/2]);return s;
 }
 function boost(l,ev,offset){
  var f=l.property('ADBE Effect Parade').addProperty('ADBE Exposure2');
  f.property('ADBE Exposure2-0001').setValue(1);
  f.property('ADBE Exposure2-0022').setValue(1);
  f.property('ADBE Exposure2-0003').setValue(ev);
  f.property('ADBE Exposure2-0004').setValue(offset);
 }
 function create(){
  ok(isFile(main)&&!p.dirty&&!trial.exists&&p.activeItem&&p.activeItem.id===2&&p.activeItem.numLayers===47,
   'save and activate the isolated 47 layer fixture first');
  close();p.save(trial);ok(isFile(trial),'wrong disposable file');
  bitDepth(x.bits);
  chart=makeComp(' chart');
  chartSolid(' black',48,96,[0,0,0]);
  chartSolid(' grey',144,96,[0.18,0.36,0.53]);
  boost(chartSolid(' high',240,96,[0.75,0.62,0.46]),2,0);
  boost(chartSolid(' negative',336,96,[0.0,0.045,0.1]),0,-0.25);
  var pulse=chartSolid(' pulse',95,6,[1,1,1]);
  tr(pulse,'Opacity').setValuesAtTimes([(F-1)*fd,F*fd,(F+1)*fd],[0,100,0]);
  var rim=chartSolid(' rim',W-2,4,[1,0.01,0.4]);
  tr(rim,'Opacity').setValuesAtTimes([(F-1)*fd,F*fd,(F+1)*fd],[0,100,0]);
  c=makeComp(' shot');plate=add(c.layers.add(chart),' input');
  var mask=plate.property('ADBE Mask Parade').addProperty('ADBE Mask Atom'),sh=new Shape();
  mask.name=tag+' alpha';mask.maskMode=MaskMode.NONE;
  sh.vertices=[[48,-H],[W-48,-H],[W-48,H*2],[48,H*2]];
  sh.inTangents=[[0,0],[0,0],[0,0],[0,0]];sh.outTangents=[[0,0],[0,0],[0,0],[0,0]];sh.closed=true;
  mask.property('ADBE Mask Shape').setValue(sh);mask.property('ADBE Mask Feather').setValue([3,3]);
  view=makeComp(' meter');var nested=add(view.layers.add(c),' render');
  probe=add(view.layers.addText('Dove sample'),' probe');probe.guideLayer=true;
  tr(probe,'Position').setValue([-4*W,-4*H]);
  c.openInViewer();c.time=F*fd;plate.selected=false;
  ids={shot:c.id,plate:plate.id,chart:chart.id,view:view.id,probe:probe.id,nested:nested.id,columns:[]};
  for(i=1;i<=chart.numLayers;i++)ids.columns.push([chart.layer(i).id,chart.layer(i).source.id]);
  p.save();ok(!p.dirty&&p.activeItem&&p.activeItem.id===c.id,'calibration project not saved');
  return {doc:doc(),ids:ids};
 }
 function guard(){
  c=comp(ids.shot,' shot');chart=comp(ids.chart,' chart');view=comp(ids.view,' meter');
  ok(p.activeItem&&p.activeItem.id===c.id&&eq(c.time,F*fd)&&p.bitsPerChannel===x.beforeBits,'different shot, frame or bit depth');
  ok(chart.numLayers===6&&view.numLayers===2&&c.numLayers===(x.target?2:1),'unexpected layer count');
  for(i=1;i<=chart.numLayers;i++)ok(chart.layer(i).id===ids.columns[i-1][0]&&chart.layer(i).source.id===ids.columns[i-1][1]&&chart.layer(i).enabled,'chart changed');
  probe=view.layer(1);owner(probe,ids.probe,' probe');owner(view.layer(2),ids.nested,' render');
  ok(view.layer(2).source.id===c.id&&view.layer(2).enabled,'sample source changed');
  plate=c.layer(c.numLayers);owner(plate,ids.plate,' input');
  var op=tr(plate,'Opacity'),mask=plate.property('ADBE Mask Parade').property(1);
  ok(plate.source.id===chart.id&&plate.enabled&&eq(op.value,100)&&!op.expression&&!op.numKeys&&mask&&mask.name===tag+' alpha'&&mask.maskMode===MaskMode.NONE,'input reset not confirmed');
  if(x.target){
   target=c.layer(1);m=g.DoveStack.metadata(target);
   ok(target.id===x.target.id&&target.enabled&&m&&m.uid===x.target.uid&&m.type===x.target.type&&
      eq(target.inPoint,x.target.first*fd)&&eq(target.outPoint,(x.target.last+1)*fd),'wrong effect');
   var state=g.DoveStack.params(target);
   ok(state.amount===x.target.amount&&state.durationFrames===12&&state.peak===50,'effect readback differs');
   var errors=[],k,n,f,a;
   for(k=1;k<=target.property('ADBE Effect Parade').numProperties;k++){
    f=target.property('ADBE Effect Parade').property(k);
    ok(f.enabled!==false,'disabled native effect');
    for(n=1;n<=f.numProperties;n++){
     a=f.property(n);
     if(a.propertyType===PropertyType.PROPERTY&&a.canSetExpression&&a.expression&&(!a.expressionEnabled||a.expressionError))
      errors.push([f.matchName,a.matchName,String(a.expressionError)]);
    }
   }
   ok(!errors.length,'native expression '+J.stringify(errors));
  }
 }
 function frame(){
  var f=new File(x.output),dir=new Folder(x.proof);
  ok(f.parent.fsName===dir.fsName&&dir.exists&&!f.exists&&/^[a-z0-9_-]+\.png$/.test(f.name),'unsafe or occupied frame destination');
  ok(Math.round(x.frame)===x.frame&&x.frame>=0&&x.frame<N,'invalid frame');
  ok(x.mode==='opaque'||x.mode==='half'||x.mode==='clear'||x.mode==='edge','bad coverage');
  var alpha=tr(plate,'Opacity'),mask=plate.property('ADBE Mask Parade').property(1);
  try{
   if(x.mode==='edge')mask.maskMode=MaskMode.ADD;
   else if(x.mode!=='opaque')alpha.setValue(x.mode==='half'?50:0);
   ok(eq(alpha.value,x.mode==='half'?50:(x.mode==='clear'?0:100)),'bad source opacity');
   ok(mask.maskMode===(x.mode==='edge'?MaskMode.ADD:MaskMode.NONE),'bad source matte');
   c.saveFrameToPng(x.frame*fd,f);
  }finally{
   if(mask.maskMode!==MaskMode.NONE)mask.maskMode=MaskMode.NONE;
   if(!eq(alpha.value,100))alpha.setValue(100);
  }
  ok(eq(alpha.value,100)&&mask.maskMode===MaskMode.NONE&&eq(c.time,F*fd),'input not restored');
  return {output:f.fsName,frame:x.frame,mode:x.mode,bytes:f.length,comp:c.id,bpc:p.bitsPerChannel,target:x.target,epoch:g.DoveRustHost.epoch()};
 }
 function sample(){
  // Return float RGBA via plain text. Color/slider properties can round or
  // clamp channels. One expression has at most two sampleImage calls.
  ok(p.bitsPerChannel===32&&x.frame===F&&x.points.length>0&&x.points.length<=2,'invalid float probe');
  var t=probe.property('ADBE Text Properties').property('ADBE Text Document'),s='var L=thisComp.layer(2),a=[],v;',u;
  for(i=0;i<x.points.length;i++){
   u=x.points[i];ok(u===48||u===144||u===240||u===336,'unexpected patch');
   s+='v=L.sampleImage(['+(u+0.5)+',96.5],[0.5,0.5],true,time);a.push(v[0],v[1],v[2],v[3]);';
  }
  ok(/^[a-f0-9]{12}$/.test(x.stamp),'bad sample stamp');
  s+='"'+x.stamp+'|"+a.join(",");';
  var text,error;
  try{
   t.expression=s;t.expressionEnabled=true;
   text=String(t.valueAtTime(F*fd,false).text);error=String(t.expressionError||'');
  }finally{t.expression='';}
  return {epoch:g.DoveRustHost.epoch(),comp:c.id,target:x.target,bpc:p.bitsPerChannel,frame:F,points:x.points,text:text,error:error};
 }
 function restore(){
  ok(main.exists&&main.length===x.original.bytes&&isFile(trial),'cannot identify disposable and main files');
  close();open(main);c=p.itemByID(2);
  ok(c&&c.width===2160&&c.height===3840&&c.numLayers===47,'wrong saved trial');
  c.openInViewer();
  if(!eq(c.time,x.original.time))c.time=x.original.time;
  if(c.resolutionFactor[0]!==x.original.resolution[0]||c.resolutionFactor[1]!==x.original.resolution[1])c.resolutionFactor=x.original.resolution;
  for(i=1;i<=c.numLayers;i++){
   var selected=false;
   for(j=0;j<x.original.selection.length;j++)if(c.layer(i).id===x.original.selection[j])selected=true;
   if(!!c.layer(i).selected!==selected)c.layer(i).selected=selected;
  }
  return doc();
 }
 try{
  if(x.op==='status')return J.stringify({ok:true,data:doc()});
  ok(g.DoveContent===x.content&&g.DoveSession===x.session&&p&&!p.renderQueue.rendering&&g.DoveRustHost.epoch()===x.epoch,'session or project changed');
  if(x.op==='create')result=create();
  else{
   ok(isFile(trial),'outside disposable project');
   if(x.op==='restore')result=restore();
   else{
    guard();
    if(x.op==='frame')result=frame();
    else if(x.op==='sample')result=sample();
    else if(x.op==='depth'){ok(!x.target,'remove effect before changing depth');bitDepth(x.bits);result=doc();}
    else if(x.op==='check'){
     result={doc:doc(),shot:c.id,plate:plate.id,chart:chart.id,target:x.target,
      backend:m?m.heritageBackend:null,params:m?g.DoveStack.params(target):null};
    }else throw Error('unknown calibration command');
   }
  }
  return J.stringify({ok:true,data:result});
 }catch(e){return J.stringify({ok:false,error:String(e)+' line '+e.line,doc:doc()});}
}
function source(x){
 return ('('+bpcHost.toString()+')('+JSON.stringify(x)+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={source};
