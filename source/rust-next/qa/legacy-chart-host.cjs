'use strict';
// This file only builds ES3 source. The designated operator owns the sole
// native transport. Never open, modify, or close an unrecognised project.
function chartHost(x){
 var g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'],p=app.project;
 if(!g||!g.DoveJSON)return 'missing native engine';
 var J=g.DoveJSON,trial=new File(x.trial),main=new File(x.main),W=640,H=360,F=18,N=36,fd=1/30;
 var tag=x.tag,ids=x.ids,c,m,target,i,j,k,result;
 function ok(q,msg){if(!q)throw Error(msg);}
 function eq(a,b){return Math.abs(a-b)<0.000001;}
 function is(f){return p&&p.file&&p.file.fsName===f.fsName;}
 function doc(){
  return {file:p.file?p.file.fsName:null,id:p.activeItem?p.activeItem.id:null,dirty:!!p.dirty,bpc:p.bitsPerChannel,
   epoch:g.DoveRustHost.epoch(),session:g.DoveSession,content:g.DoveContent,ae:app.version,
   workingSpace:String(p.workingSpace||''),linear:!!p.linearizeWorkingSpace,items:p.numItems,rendering:!!p.renderQueue.rendering};
 }
 function close(){
  ok(!p.renderQueue.rendering&&p.close(CloseOptions.DO_NOT_SAVE_CHANGES),'could not close identified trial');
  p=app.project;ok(p&&!p.file&&!p.numItems&&!p.dirty,'expected blank document');
 }
 function open(f){
  ok(f.exists,'missing saved test file');app.beginSuppressDialogs();
  try{p=app.open(f);}finally{app.endSuppressDialogs(false);}
  ok(is(f),'unexpected saved project');
 }
 function tr(l,name){return l.property('ADBE Transform Group').property('ADBE '+name);}
 function make(key){
  var a=p.items.addComp(tag+key,W,H,1,N*fd,30);a.comment=tag+key;
  a.displayStartTime=0;a.resolutionFactor=[1,1];a.time=F*fd;return a;
 }
 function comp(id,key){
  var a=p.itemByID(id);
  ok(a&&a.id===id&&a instanceof CompItem&&a.comment===tag+key&&a.width===W&&a.height===H&&eq(a.frameDuration,fd)&&
   eq(a.duration,N*fd)&&a.resolutionFactor[0]===1&&a.resolutionFactor[1]===1,'unexpected raster or owner '+key);
  return a;
 }
 function stamp(l,key){l.comment=tag+key;return l;}
 function add(a,d){
  var key=' '+d[0],s=stamp(a.layers.addSolid(d[5],tag+key,d[3],d[4],1,N*fd),key);
  tr(s,'Position').setValue([d[1]+d[3]/2,d[2]+d[4]/2]);
  return s;
 }
 function columnSet(item,defs,key){
  var a=make(key),r={comp:a.id,key:key,layers:[]},j,s;
  for(j=0;j<defs.length;j++)add(a,defs[j]);
  for(j=1;j<=a.numLayers;j++){
   s=a.layer(j);
   r.layers.push([s.id,s.source.id,s.comment,tr(s,'Position').value,s.source.mainSource.color]);
  }
  item.charts.push(r);return a;
 }
 function activate(item){
  var shot=comp(item.shot,' shot '+item.kind);
  shot.openInViewer();shot.time=F*fd;
  for(var a=1;a<=shot.numLayers;a++)if(shot.layer(a).selected)shot.layer(a).selected=false;
  ok(p.activeItem&&p.activeItem.id===shot.id,'chart viewer not active');
  return shot;
 }
 function create(){
  ok(is(main)&&!p.dirty&&!trial.exists&&p.activeItem&&p.activeItem.id===2&&p.activeItem.numLayers===47,
   'activate saved 47-layer private baseline first');
  ok(x.charts&&x.charts.length>0&&x.charts.length<=5&&x.charts[0].name===x.kind,'missing chart');
  close();p.save(trial);ok(is(trial),'disposable path mismatch');
  if(p.bitsPerChannel!==8){app.beginSuppressDialogs();try{p.bitsPerChannel=8;}finally{app.endSuppressDialogs(false);}}
  ok(p.bitsPerChannel===8,'expected 8 bpc');
  var sets=[],item,b,a,left,right,src;
  for(i=0;i<x.charts.length;i++){
   src=x.charts[i];item={kind:src.name,charts:[],left:null,right:null};sets.push(item);
   a=columnSet(item,src.a,' A '+src.name);
   b=src.b?columnSet(item,src.b,' B '+src.name):null;
   c=make(' shot '+src.name);item.shot=c.id;
   left=stamp(c.layers.add(a),' left '+src.name);item.left=left.id;
   if(b){
    left.outPoint=F*fd;
    right=stamp(c.layers.add(b),' right '+src.name);right.inPoint=F*fd;item.right=right.id;
   }
  }
  c=activate(sets[0]);p.save();
  ok(!p.dirty&&p.activeItem&&p.activeItem.id===c.id,'test chart not saved');
  return {doc:doc(),sets:sets};
 }
 function sourceGuard(){
  var h,a,u,v,s,r,z;
  for(h=0;h<ids.charts.length;h++){
   r=ids.charts[h];a=comp(r.comp,r.key);
   ok(a.numLayers===r.layers.length,'plate layer count');
   for(u=1;u<=a.numLayers;u++){
    s=a.layer(u);v=r.layers[u-1];
    ok(s.id===v[0]&&s.enabled&&s.source&&s.source.id===v[1]&&s.comment===v[2]&&s.property('ADBE Effect Parade').numProperties===0,'plate changed');
    for(z=0;z<2;z++)ok(eq(tr(s,'Position').value[z],v[3][z]),'plate moved');
    for(z=0;z<3;z++)ok(eq(s.source.mainSource.color[z],v[4][z]),'plate colour changed');
   }
  }
 }
 function find(id){
  for(var n=1;n<=c.numLayers;n++)if(c.layer(n).id===id)return c.layer(n);
  throw Error('missing expected native layer '+id);
 }
 function guard(){
  ok(ids&&ids.kind===x.kind&&p.bitsPerChannel===8,'wrong chart or depth');
  c=comp(ids.shot,' shot '+ids.kind);
  ok(p.activeItem&&p.activeItem.id===c.id&&eq(c.time,F*fd),'wrong chart or time');
  var left=find(ids.left),right=ids.right?find(ids.right):null;
  ok(left.source.id===ids.charts[0].comp&&left.comment===tag+' left '+ids.kind&&eq(left.inPoint,0)&&
    eq(left.outPoint,(right?F:N)*fd)&&eq(left.startTime,0)&&eq(left.stretch,100)&&!left.timeRemapEnabled,'source A changed');
  if(right)ok(right.source.id===ids.charts[1].comp&&right.comment===tag+' right '+ids.kind&&
    eq(right.inPoint,F*fd)&&eq(right.outPoint,N*fd)&&eq(right.startTime,0)&&eq(right.stretch,100)&&!right.timeRemapEnabled,'source B changed');
  if(!x.target){
   ok(c.numLayers===(right?2:1)&&left.enabled&&(!right||right.enabled),'unexpected layer or disabled source');
   return;
  }
  target=find(x.target.id);
  if(x.target.mode==='fx'){
   m=g.DoveStack.metadata(target);
   ok(c.numLayers===2&&target.enabled&&left.enabled&&target.index===1&&m&&m.type===x.target.type&&m.uid===x.target.uid,'wrong overlay identity');
   ok(eq(target.inPoint,10*fd)&&eq(target.outPoint,26*fd),'wrong overlay frame window');
   var q=g.DoveStack.params(target);
   ok(q.amount===x.target.amount&&q.durationFrames===16&&q.peak===50&&q.sustain===0,'overlay state changed');
   if(x.expected){
    for(var field in x.expected)if(Object.prototype.hasOwnProperty.call(x.expected,field))
     ok(q[field]===x.expected[field],'overlay verification failed '+field);
   }
  }else{
   m=g.DoveBridge.metadata(target);
   ok(right&&target.enabled&&m&&m.uid===x.target.uid&&m.preset===x.target.type,'wrong transition identity');
  }
 }
 function properties(f){
  var result={frame:f,values:{},effects:[],masks:[],errors:[]},u,v,r,a,key,val,b;
  function collect(prop,key){
   if(!prop)return;
   val=prop.valueAtTime(f*fd,false);
   if(prop.canSetExpression&&prop.expression&&(!prop.expressionEnabled||prop.expressionError))result.errors.push([key,String(prop.expressionError)]);
   result.values[key]=val;
  }
  collect(tr(target,'Opacity'),'opacity');
  a=target.property('ADBE Effect Parade');
  for(u=1;u<=a.numProperties;u++){
   r=a.property(u);ok(r.enabled!==false,'disabled native effect');
   result.effects.push([r.matchName,r.name]);
   for(v=1;v<=r.numProperties;v++){
    b=r.property(v);key=b.matchName;
    if(b.propertyType===PropertyType.PROPERTY&&
     /^(ADBE Exposure2-00(01|08|09|13|14|18|19)|ADBE Ramp-000[1-5]|ADBE Glo2-00(01|02|03|04|07|12|13)|ADBE Offset-000[12]|ADBE Gaussian Blur 2-000[123]|ADBE Tile-000[456])$/.test(key))collect(b,key);
   }
  }
  a=target.property('ADBE Mask Parade');
  for(u=1;u<=a.numProperties;u++){
   r=a.property(u);b=r.property('ADBE Mask Shape').value;
   result.masks.push({name:r.name,vertices:b.vertices,closed:!!b.closed});
  }
  return result;
 }
 function frame(){
  var file=new File(x.output),dir=new Folder(x.proof);
  ok(file.parent.fsName===dir.fsName&&dir.exists&&!file.exists&&/^[a-z0-9_-]+\.png$/.test(file.name),'unsafe or occupied output');
  ok(Math.round(x.frame)===x.frame&&x.frame>=0&&x.frame<N,'invalid frame');
  var read=x.target&&x.target.mode==='fx'?properties(x.frame):null;
  c.saveFrameToPng(x.frame*fd,file);
  ok(eq(c.time,F*fd),'chart time changed');
  return {comp:c.id,frame:x.frame,target:x.target,epoch:g.DoveRustHost.epoch(),output:file.fsName,bytes:file.length,
   bpc:p.bitsPerChannel,read:read};
 }
 function restore(){
  ok(main.exists&&main.length===x.original.bytes&&is(trial),'unknown disposable or original file');
  close();open(main);c=p.itemByID(2);
  ok(c&&c.width===2160&&c.height===3840&&c.numLayers===47,'wrong saved trial');
  c.openInViewer();if(!eq(c.time,x.original.time))c.time=x.original.time;
  if(c.resolutionFactor[0]!==x.original.resolution[0]||c.resolutionFactor[1]!==x.original.resolution[1])c.resolutionFactor=x.original.resolution;
  for(i=1;i<=c.numLayers;i++){
   var chosen=false;for(j=0;j<x.original.selection.length;j++)if(c.layer(i).id===x.original.selection[j])chosen=true;
   if(!!c.layer(i).selected!==chosen)c.layer(i).selected=chosen;
  }
  return doc();
 }
 try{
  if(x.op==='status')return J.stringify({ok:true,data:doc()});
  ok(g.DoveContent===x.content&&g.DoveSession===x.session&&p&&!p.renderQueue.rendering&&g.DoveRustHost.epoch()===x.epoch,'session, content or project changed');
  if(x.op==='create')result=create();
  else{
   ok(is(trial),'outside disposable project');
   if(x.op==='restore')result=restore();
   else{
    guard();
    if(x.op==='frame')result=frame();
    else if(x.op==='check'){
     sourceGuard();
     result={doc:doc(),target:x.target,params:x.target&&x.target.mode==='fx'?g.DoveStack.params(target):null};
    }else if(x.op==='activate'){
     ok(!x.target&&x.next&&x.next.kind!==x.kind,'remove test effect before switching');
     c=activate(x.next);result=doc();
    }else if(x.op==='reopen'){
     ok(x.target&&x.target.mode==='fx','only re-open an identified overlay');
     p.save();ok(!p.dirty&&trial.exists,'save failed');
     close();open(trial);c=comp(ids.shot,' shot '+ids.kind);
     c.openInViewer();guard();sourceGuard();result=doc();
    }else if(x.op==='undo'||x.op==='redo'){
     ok(x.target&&x.target.mode==='fx'&&x.expected,'refuse unguarded undo');
     var u=app.findMenuCommandId(String.fromCharCode(26080,27861,25764,28040)),r=app.findMenuCommandId(String.fromCharCode(26080,27861,37325,20570));
     ok((!u||u===16)&&(!r||r===2035),'unrecognized undo or redo id');
     c.openInViewer().setActive();app.executeCommand(x.op==='undo'?16:2035);result=doc();
    }else throw Error('unknown chart command');
   }
  }
  return J.stringify({ok:true,data:result});
 }catch(e){return J.stringify({ok:false,error:String(e)+' line '+e.line,doc:doc()});}
}
function source(x){
 return ('('+chartHost.toString()+')('+JSON.stringify(x)+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={source};

