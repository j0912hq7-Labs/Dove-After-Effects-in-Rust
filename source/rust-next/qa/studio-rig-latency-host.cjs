'use strict';
// ES3, serialized only by the rig QA runner. No project switch, file writes,
// commands, viewers, media imports, expression strings or asynchronous work here.
function host(x) {
 var g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'],p=app.project;
 if(!g||!g.DoveJSON||!p)return 'invalid validation engine';
 var J=g.DoveJSON,ids=x.ids,tag=x.tag,c=null,seed=null,plate=null,shot=null,temp=null,owned=false;
 var fx='ADBE Effect Parade',duration=36/30,steps=[],vr=false,seeded=false,plan,record={},error=null;
 var kind=x.op==='seed'?'ordered':x.variant,off=x.disable===true,previous,baseCount,entryEpoch;
 function ok(v,msg){if(!v)throw Error(msg);}
 function near(a,b){return Math.abs(a-b)<0.00001;}
 function memory(){try{return Number(app.memoryInUse)||0;}catch(e){return 0;}}
 function wall(){return (new Date()).getTime();}
 function doc(){
  return {file:p.file?p.file.fsName:null,id:p.activeItem?p.activeItem.id:null,dirty:!!p.dirty,bpc:p.bitsPerChannel,
   epoch:g.DoveRustHost.epoch(),session:g.DoveSession,content:g.DoveContent,ae:app.version,workingSpace:String(p.workingSpace||''),
   linear:!!p.linearizeWorkingSpace,items:p.numItems,rendering:!!p.renderQueue.rendering,available:typeof app.disableRendering==='boolean',
   disabled:app.disableRendering===true,bytes:memory()};
 }
 function belongs(){
  ok(p.file&&p.file.fsName===(new File(x.trial)).fsName&&g.DoveSession===x.session&&g.DoveContent===x.content&&
    g.DoveRustHost.epoch()===x.epoch&&!p.renderQueue.rendering,'trial, session, epoch or render state changed');
  ok(ids&&ids.kind==='rig'&&tag&&p.bitsPerChannel===8,'unexpected test descriptor');
  shot=p.itemByID(ids.shot);plate=p.itemByID(ids.charts[0].comp);
  ok(shot&&plate&&shot instanceof CompItem&&plate instanceof CompItem&&shot.comment===tag+' shot rig'&&plate.comment===tag+' A rig','trial identity');
  ok(p.activeItem&&p.activeItem.id===shot.id&&near(shot.time,18/30)&&shot.numLayers===1&&shot.layer(1).id===ids.left&&
    shot.layer(1).source.id===plate.id&&shot.layer(1).enabled&&shot.layer(1).comment===tag+' left rig','sentinel changed');
  ok(plate.width===640&&plate.height===360&&near(plate.frameDuration,1/30)&&near(plate.duration,duration)&&plate.numLayers===1&&
    plate.layer(1).source.id===ids.charts[0].layers[0][1]&&plate.layer(1).id===ids.charts[0].layers[0][0]&&
    plate.layer(1).comment===tag+' slate'&&plate.layer(1).enabled&&!plate.layer(1).property(fx).numProperties,'test source changed');
  if(x.seed){
   seed=p.itemByID(x.seed);
   ok(seed&&seed instanceof CompItem&&seed.id!==plate.id&&seed.id!==shot.id&&seed.comment===tag+' seed','seed changed');
  }
  ok(p.numItems===x.items+(seed?1:0),'unexpected project items');
  ok(typeof app.disableRendering==='boolean'&&app.disableRendering===x.initial&&x.initial===false,'render switch changed');
 }
 function profiles(){
  // Same recurring effects as textureFx, motionFx, tile and transformFx.
  // The map reference and per-side blur are assigned after all four layers exist.
  var turbulence=['turbulence','ADBE Turbulent Displace',[[1,4],[5,1]]];
  var motion=['motion','ADBE Displacement Map',[[2,1],[4,2],[6,2],[7,1]]];
  var displacement=['displace','ADBE Displacement Map',[[2,5],[4,5],[6,2],[7,1]]];
  var slice=['slice','ADBE Displacement Map',[[2,5],[4,5],[5,0],[6,2],[7,1]]];
  var blur=['blur','ADBE Gaussian Blur 2',[[3,1]]];
  var rgb=['rgb','Mettle SkyBox Chromatic Aberrat',[[9,0],[2,1],[5,0]]];
  var tile=['tiles','ADBE Tile',[[4,100],[5,100],[6,1]]];
  var transform=['transform','ADBE Geometry2',[[11,1],[9,1]]];
  var all=[turbulence,motion,displacement,slice,blur];
  if(vr)all.push(rgb);
  all.push(tile);all.push(transform);
  return all;
 }
 function tick(stage,name,n){
  var dt=$.hiresTimer;
  ok(typeof dt==='number'&&isFinite(dt)&&dt>=0,'invalid high resolution timer');
  steps.push([stage,name,n||0,dt]);
 }
 function code(spec,n){return spec[1]+'-'+('0000'+n).slice(-4);}
 function addEffect(layer,spec,n){
  var f=layer.property(fx).addProperty(spec[1]),pairs=spec[2],j;
  tick('addEffect',spec[0],n);
  f.name='Rig '+spec[0];
  for(j=0;j<pairs.length;j++)f.property(code(spec,pairs[j][0])).setValue(pairs[j][1]);
  tick('setEffect',spec[0],n);
 }
 function paint(layer,n,reorder){
  var j;
  for(j=0;j<plan.length;j++)if(!reorder||j!==1)addEffect(layer,plan[j],n);
  if(reorder){
   addEffect(layer,plan[1],n);
   layer.property(fx).property(plan.length).moveTo(2);
   tick('moveEffect','motion',n);
  }
 }
 function layer(n){
  var l=c.layers.add(plate);
  tick('layer','add',n);
  return l;
 }
 function assemble(){
  var a=[],l,m,j,n;
  if(kind==='clone'){
   c=seed.duplicate();temp=c;owned=true;
   tick('comp','duplicate',0);
   for(n=1;n<=3;n++)a[n]=c.layer(4-n);
  }else{
   c=p.items.addComp(tag+' work',640,360,1,duration,30);temp=c;owned=true;
   tick('comp','add',0);
   m=c.layers.add(plate);m.name='Guide';m.startTime=0;m.inPoint=0;m.outPoint=duration;m.enabled=false;
   tick('map','add',0);
   for(n=1;n<=3;n++){
    if(kind==='duplicate'&&n>1){a[n]=a[n-1].duplicate();tick('layer','duplicate',n);}
    else a[n]=layer(n);
    if(kind==='inline'||(kind==='duplicate'&&n===1))paint(a[n],n,kind==='inline');
   }
   if(kind==='bulk'||kind==='ordered')for(n=1;n<=3;n++)paint(a[n],n,kind==='bulk');
  }
  c.name=tag+(x.op==='seed'?' seed':' work');
  c.comment=c.name;c.time=0;c.resolutionFactor=[1,1];
  tick('comp','label',0);
  for(n=1;n<=3;n++){
   l=a[n];l.name='Side '+n;l.comment=tag+' side '+n;l.startTime=0;l.inPoint=0;l.outPoint=duration;
   l.motionBlur=true;
   l.property('ADBE Transform Group').property('ADBE Opacity').setValue(40+10*n);
   for(j=2;j<=4;j++)l.property(fx).property(j).property('ADBE Displacement Map-0001').setValue(4);
   l.property(fx).property(5).property('ADBE Gaussian Blur 2-0001').setValue(2*n);
   tick('wire','references',n);
  }
 }
 function signature(comp){
  var r=[],n,l,j,k,s,parade,f,body,params,map,opacity;
  ok(comp&&comp.numLayers===4&&comp.width===640&&comp.height===360&&near(comp.frameDuration,1/30)&&
     near(comp.duration,duration)&&comp.resolutionFactor[0]===1&&comp.resolutionFactor[1]===1,'target geometry');
  map=comp.layer(4);
  ok(map.name==='Guide'&&!map.enabled&&map.source.id===plate.id&&!map.property(fx).numProperties,'map geometry');
  for(n=1;n<=3;n++){
   l=comp.layer(4-n);parade=l.property(fx);
   ok(l.source.id===plate.id&&l.enabled&&l.motionBlur&&l.name==='Side '+n&&l.comment===tag+' side '+n&&
      near(l.startTime,0)&&near(l.inPoint,0)&&near(l.outPoint,duration)&&parade.numProperties===plan.length,'wrong side '+n);
   opacity=l.property('ADBE Transform Group').property('ADBE Opacity').value;
   ok(near(opacity,40+10*n),'side opacity');
   body=[l.name,opacity];
   for(j=0;j<plan.length;j++){
    s=plan[j];f=parade.property(j+1);params=s[2];
    ok(f.matchName===s[1]&&f.name==='Rig '+s[0]&&f.enabled,'unexpected effect order '+s[0]);
    body.push(f.matchName);
    for(k=0;k<params.length;k++){
     var v=f.property(code(s,params[k][0])).value;
     ok(near(v,params[k][1]),'wrong effect value '+s[0]+' '+k);
     body.push(v);
    }
    if(j>=1&&j<=3)ok(f.property('ADBE Displacement Map-0001').value===map.index,'invalid map reference');
    if(j===4)ok(near(f.property('ADBE Gaussian Blur 2-0001').value,2*n),'independent blur');
   }
   r.push(body);
  }
  return r;
 }
 function isolate(){
  var f=c.layer(2).property(fx).property(5).property('ADBE Gaussian Blur 2-0001');
  var old=f.value;
  try{
   f.setValue(17);
   ok(near(f.value,17)&&near(c.layer(1).property(fx).property(5).property('ADBE Gaussian Blur 2-0001').value,6)&&
      near(c.layer(3).property(fx).property(5).property('ADBE Gaussian Blur 2-0001').value,2),'layer aliasing');
   if(seed)ok(near(seed.layer(2).property(fx).property(5).property('ADBE Gaussian Blur 2-0001').value,4),'template aliasing');
  }finally{f.setValue(old);}
 }
 function measure(){
  var t0,start,discard,sum,q,j;
  belongs();
  ok(x.op==='seed'?!seed&&kind==='ordered'&&!off:x.op==='row'&&seed,'wrong phase');
  ok(kind==='inline'||kind==='bulk'||kind==='ordered'||kind==='duplicate'||kind==='clone','wrong variant');
  vr=plate.layer(1).property(fx).canAddProperty('Mettle SkyBox Chromatic Aberrat');
  plan=profiles();
  if(seed){ok(vr===x.vr,'plugin availability changed');signature(seed);}
  baseCount=p.numItems;entryEpoch=g.DoveRustHost.epoch();
  previous=app.disableRendering;
  record={steps:steps,kind:kind,disable:off,vr:vr,effects:plan.length,memBefore:memory(),before:previous};
  t0=wall();
  try{
   discard=$.hiresTimer;
   try{
    if(off)app.disableRendering=true;
    ok(app.disableRendering===off,'render switch not applied');tick('switch','enter',0);
    assemble();
    ok(app.disableRendering===off,'render switch changed during work');tick('check','applied',0);
   }finally{
    if(app.disableRendering!==previous)app.disableRendering=previous;
    ok(app.disableRendering===previous,'render switch restore failed');
    tick('switch','leave',0);
   }
   record.wallMs=wall()-t0;record.after=app.disableRendering;record.memBuilt=memory();
   ok(owned&&c.id!==plate.id&&c.id!==shot.id&&(!seed||c.id!==seed.id)&&p.numItems===baseCount+1,'expected single local comp');
   ok(p.activeItem&&p.activeItem.id===shot.id,'hidden test composition became active');
   start=wall();isolate();record.shape=signature(c);if(seed)signature(seed);
   record.verifyMs=wall()-start;record.id=c.id;
   sum=0;for(j=0;j<steps.length;j++)sum+=steps[j][3];
   record.us=sum;
   if(x.op==='seed')seeded=true;
  }finally{
   // Ensure cleanup cannot run with rendering disabled by this experiment.
   if(app.disableRendering!==previous)app.disableRendering=previous;
   ok(app.disableRendering===previous,'render switch not recovered');
   if(owned&&!seeded){
    ok(p.file&&p.file.fsName===(new File(x.trial)).fsName&&g.DoveRustHost.epoch()===entryEpoch&&
       temp&&temp.id!==plate.id&&temp.id!==shot.id&&(!seed||temp.id!==seed.id),'cleanup target changed');
    start=wall();discard=$.hiresTimer;temp.remove();record.removeUs=$.hiresTimer;
    record.cleanupMs=wall()-start;
   }
  }
  ok(p.numItems===baseCount+(seeded?1:0)&&p.activeItem.id===shot.id,'trial leak or viewer change');
  record.memAfter=memory();record.doc=doc();return record;
 }
 try{
  if(x.op==='status')record=doc();
  else if(x.op==='check'){belongs();record=doc();}
  else record=measure();
  return J.stringify({ok:true,data:record});
 }catch(e){
  error=String(e)+' line '+e.line;
  return J.stringify({ok:false,error:error,steps:steps,doc:doc()});
 }
}
function source(x){
 return ('('+host.toString()+')('+JSON.stringify(x)+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={host,source};
