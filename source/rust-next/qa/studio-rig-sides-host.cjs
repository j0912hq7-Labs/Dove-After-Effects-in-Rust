'use strict';
// Run only through studio-rig-latency.cjs. ES3, with no project/active-viewer
// changes. A synthetic, unrendered source rig disallows user-authored properties.
function host(x){
 var g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'],p=app.project;
 if(!g||!g.DoveJSON||!p)return 'invalid validation engine';
 var J=g.DoveJSON,ids=x.ids,tag=x.tag,c=null,seed=null,shot=null,left=null,right=null,base=null,owned=false,keep=false;
 var fx='ADBE Effect Parade',masks='ADBE Mask Parade',T=36/30,steps=[],vr=false,record={},mode=x.variant,make=x.op==='seed';
 var shared=[],suffix=[],entryEpoch,items;
 function ok(v,msg){if(!v)throw Error(msg);}
 function same(a,b){
  if(typeof b==='number')return typeof a==='number'&&Math.abs(a-b)<0.0001;
  if(b&&typeof b==='object'&&typeof b.length==='number'){if(!a||a.length!==b.length)return false;for(var j=0;j<b.length;j++)if(!same(a[j],b[j]))return false;return true;}
  return a===b;
 }
 // AE returns [x,y,0] for Position and [x,y,100] for Scale on some
 // explicitly 2D AVLayers. Reject non-neutral third components.
 function plane(v,a,b,z){return same(v,[a,b])||same(v,[a,b,z]);}
 function wall(){return (new Date()).getTime();}
 function memory(){try{return Number(app.memoryInUse)||0;}catch(e){return 0;}}
 function doc(){
  var view='',selected=null;
  try{view=app.activeViewer?String(app.activeViewer.type):'';}catch(e){}
  try{selected=p.activeItem.selectedLayers.length;}catch(q){}
  return {file:p.file?p.file.fsName:null,id:p.activeItem?p.activeItem.id:null,dirty:!!p.dirty,bpc:p.bitsPerChannel,
   epoch:g.DoveRustHost.epoch(),session:g.DoveSession,content:g.DoveContent,ae:app.version,workingSpace:String(p.workingSpace||''),
   linear:!!p.linearizeWorkingSpace,items:p.numItems,rendering:!!p.renderQueue.rendering,available:typeof app.disableRendering==='boolean',
   disabled:app.disableRendering===true,viewer:view,selected:selected,bytes:memory()};
 }
 function tr(l,key){return l.property('ADBE Transform Group').property('ADBE '+key);}
 function rect(a){return a&&a instanceof CompItem&&a.width===640&&a.height===360&&same(a.frameDuration,1/30)&&
  same(a.duration,T)&&same(a.pixelAspect,1)&&same(a.resolutionFactor,[1,1]);}
 function chart(i){
  var d=ids.charts[i],a=p.itemByID(d.comp),j,s,q;
  ok(rect(a)&&a.comment===tag+(i?' B rig':' A rig')&&d.layers.length===2&&a.numLayers===2,'wrong chart');
  for(j=0;j<2;j++){
   s=a.layer(j+1);q=d.layers[j];
   ok(s.id===q[0]&&s.source.id===q[1]&&s.comment===q[2]&&s.enabled&&!s.property(fx).numProperties&&
      !s.property(masks).numProperties&&same(tr(s,'Position').value,q[3])&&same(s.source.mainSource.color,q[4]),'source changed');
  }
  return a;
 }
 function belongs(){
  ok(p.file&&p.file.fsName===(new File(x.trial)).fsName&&g.DoveSession===x.session&&g.DoveContent===x.content&&
    g.DoveRustHost.epoch()===x.epoch&&!p.renderQueue.rendering,'trial, session, epoch or render state changed');
  ok(ids&&ids.kind==='rig'&&ids.charts.length===2&&x.profile==='sides'&&tag&&p.bitsPerChannel===8,'wrong test descriptor');
  shot=p.itemByID(ids.shot);left=chart(0);right=chart(1);base=left.layer(2).source;
  ok(left.id!==right.id&&base.width===640&&base.height===360&&same(base.mainSource.color,[1,1,1]),'solid source');
  ok(rect(shot)&&shot.comment===tag+' shot rig'&&p.activeItem&&p.activeItem.id===shot.id&&same(shot.time,18/30)&&
    shot.numLayers===2&&shot.layer(1).id===ids.right&&shot.layer(2).id===ids.left&&shot.layer(1).source.id===right.id&&
    shot.layer(2).source.id===left.id&&shot.layer(1).enabled&&shot.layer(2).enabled&&shot.layer(1).comment===tag+' right rig'&&
    shot.layer(2).comment===tag+' left rig'&&same(shot.layer(2).outPoint,18/30)&&same(shot.layer(1).inPoint,18/30),'sentinel changed');
  if(x.seed){
   seed=p.itemByID(x.seed);
   ok(seed&&rect(seed)&&seed.id!==shot.id&&seed.id!==left.id&&seed.id!==right.id&&seed.comment===tag+' sources'&&seed.numLayers===2,'wrong sample inputs');
  }
  ok(p.numItems===x.items+(seed?1:0),'unexpected project items');
  ok(app.disableRendering===false&&x.initial===false,'rendering not initially enabled');
 }
 function tick(stage,name,n){
  var dt=$.hiresTimer;
  ok(typeof dt==='number'&&isFinite(dt)&&dt>=0,'invalid timer');
  steps.push([stage,name,n||0,dt]);
 }
 function points(n){return [[25+n*10,24],[572,16+n*9],[635-20*n,316],[35,328-n*9]];}
 function writeInputs(l,n,src){
  var s=n===2?1:-1,v,m,k,t,a,b,shape;
  ok(!l.parent&&!l.threeDLayer&&!l.timeRemapEnabled&&!l.nullLayer&&l.stretch===100,'unsupported target clock');
  if(src)checkInput(src,n);
  l.startTime=src?src.startTime:0;l.inPoint=src?src.inPoint:0;l.outPoint=src?src.outPoint:T;
  v=tr(l,'Position');a=src?tr(src,'Position'):null;
  for(k=1;k<=2;k++){
   t=a?a.keyTime(k):(k===1?0:30/30);
   v.setValueAtTime(t,a?a.keyValue(k):[320+s*k*6,180-s*4]);
   v.setInterpolationTypeAtKey(k,KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);
  }
  tr(l,'Scale').setValue(src?tr(src,'Scale').value:[97+n,97+n]);
  tr(l,'Rotate Z').setValue(src?tr(src,'Rotate Z').value:3*s);
  tr(l,'Opacity').setValue(src?tr(src,'Opacity').value:60+10*n);
  tick('copyTransform','position/scale/rotation/opacity',n);
  b=src?src.property(masks).property(1):null;
  m=l.property(masks).addProperty('ADBE Mask Atom');m.name=b?b.name:'Patch '+n;
  m.maskMode=b?b.maskMode:MaskMode.ADD;m.inverted=b?b.inverted:n===3;
  if(b)shape=b.property('ADBE Mask Shape').value;
  else{
   shape=new Shape();shape.closed=true;shape.vertices=points(n);
   shape.inTangents=[[0,0],[0,0],[0,0],[0,0]];shape.outTangents=[[0,0],[0,0],[0,0],[0,0]];
  }
  m.property('ADBE Mask Shape').setValue(shape);
  m.property('ADBE Mask Feather').setValue(b?b.property('ADBE Mask Feather').value:[n,n]);
  m.property('ADBE Mask Opacity').setValue(b?b.property('ADBE Mask Opacity').value:90+n);
  tick('copyMask','static path + feather + opacity',n);
 }
 function checkInput(l,n){
  var s=n===2?1:-1,v=tr(l,'Position'),m=l.property(masks).property(1),k,b;
  ok(l.source.id===(n===2?left:right).id&&l.enabled&&!l.adjustmentLayer&&!l.parent&&!l.threeDLayer&&
    !l.timeRemapEnabled&&!l.nullLayer&&l.stretch===100&&same(l.startTime,0)&&same(l.inPoint,0)&&same(l.outPoint,T),'input geometry');
  ok(v.numKeys===2&&!v.expressionEnabled,'position keys/expr '+n+' '+v.numKeys+' '+v.expressionEnabled);
  var scale=tr(l,'Scale').value;
  ok(plane(scale,97+n,97+n,100),'input scale '+n+' '+J.stringify(scale));
  ok(same(tr(l,'Rotate Z').value,3*s)&&same(tr(l,'Opacity').value,60+10*n),'input rotation/opacity '+n+' '+tr(l,'Rotate Z').value+' '+tr(l,'Opacity').value);
  for(k=1;k<=2;k++){
   ok(same(v.keyTime(k),k-1)&&plane(v.keyValue(k),320+s*k*6,180-s*4,0)&&
    v.keyInInterpolationType(k)===KeyframeInterpolationType.LINEAR&&v.keyOutInterpolationType(k)===KeyframeInterpolationType.LINEAR,'position key '+n+' '+k+' '+v.keyTime(k)+' '+J.stringify(v.keyValue(k)));
  }
  ok(l.property(masks).numProperties===1&&m.name==='Patch '+n&&m.maskMode===MaskMode.ADD&&m.inverted===(n===3)&&
    same(m.property('ADBE Mask Feather').value,[n,n])&&same(m.property('ADBE Mask Opacity').value,90+n),'input mask '+n+' '+m.inverted+' '+J.stringify(m.property('ADBE Mask Feather').value)+' '+m.property('ADBE Mask Opacity').value);
  b=m.property('ADBE Mask Shape').value;
  ok(b.closed&&same(b.vertices,points(n))&&same(b.inTangents,[[0,0],[0,0],[0,0],[0,0]])&&same(b.outTangents,b.inTangents),'path');
  return [l.source.id,v.keyValue(1),v.keyValue(2),tr(l,'Scale').value,tr(l,'Rotate Z').value,tr(l,'Opacity').value,
    b.vertices,m.inverted,m.property('ADBE Mask Feather').value,m.property('ADBE Mask Opacity').value];
 }
 function inspectInputs(a){
  var r=[],n,l;
  ok(rect(a)&&a.numLayers===2,'sources');
  for(n=2;n<=3;n++){
   l=a.layer(4-n);ok(!l.property(fx).numProperties&&!l.hasTrackMatte&&l.comment===tag+' original '+n,'unrecognised source group');
   r.push(checkInput(l,n));
  }
  return r;
 }

 function profiles(){
  // Corresponds to live.jsx textureFx / motionFx; suffixes are kept distinct.
  var tile=['tile','ADBE Tile',[[4,100],[5,100],[6,1]]],wipe=['wipe','ADBE Gradient Wipe',[[4,3]]];
  function geom(name){return [name,'ADBE Geometry2',[[11,1],[9,1]]];}
  shared=[
   ['flow','ADBE Turbulent Displace',[[1,4],[5,1]]],
   ['motion','ADBE Displacement Map',[[2,1],[4,2],[6,2],[7,1]]],
   ['displace','ADBE Displacement Map',[[2,5],[4,5],[6,2],[7,1]]],
   ['slice','ADBE Displacement Map',[[2,5],[4,5],[5,0],[6,2],[7,1]]],
   ['blur','ADBE Gaussian Blur 2',[[3,1]]]
  ];
  if(vr)shared.push(['rgb','Mettle SkyBox Chromatic Aberrat',[[9,0],[2,1],[5,0]]]);
  suffix=[[],[tile,geom('match'),geom('portal'),geom('window')],[wipe,tile,geom('match'),geom('portal')],[tile,geom('match')]];
 }
 function code(s,k){return s[1]+'-'+('0000'+k).slice(-4);}
 function add(l,s,n,part){
  var e=l.property(fx).addProperty(s[1]),v=s[2],j;
  tick(part+'Add',s[0],n);e.name='Rig '+s[0];
  for(j=0;j<v.length;j++)e.property(code(s,v[j][0])).setValue(v[j][1]);
  tick(part+'Set',s[0],n);
 }
 function texture(l,n){
  for(var j=0;j<shared.length;j++)if(j!==1)add(l,shared[j],n,'common');
  add(l,shared[1],n,'common');
  l.property(fx).property(shared.length).moveTo(2);
  tick('moveEffect','motion',n);
 }
 function fill(){
  var n,l,j,src,a=[],m;
  c=p.items.addComp(tag+(make?' sources':' work'),640,360,1,T,30);owned=true;
  c.comment=tag+(make?' sources':' work');c.time=0;c.resolutionFactor=[1,1];
  tick('comp','create');
  if(make){
   for(n=2;n<=3;n++){
    l=c.layers.add(n===2?left:right);l.comment=tag+' original '+n;
    tick('inputs','sample',n);writeInputs(l,n,null);
   }
   return;
  }
  m=c.layers.add(left);m.name='Guide';m.enabled=false;
  tick('guide','disabled field');
  // One partial base in the candidate. Never clone a wired side or the seed.
  a[1]=c.layers.add(base);a[1].adjustmentLayer=true;tick('addLayer','solid',1);texture(a[1],1);
  for(n=2;n<=3;n++){
   src=seed.layer(4-n);
   if(mode==='partial'){
    l=a[1].duplicate();
    if(l.index!==1)l.moveToBeginning();
    tick('duplicate','partial',n);
    l.adjustmentLayer=false;l.replaceSource(src.source,false);
    tick('replaceSource','no expression remap',n);
   }else{
    l=c.layers.add(src.source);tick('addLayer','source',n);texture(l,n);
   }
   a[n]=l;writeInputs(l,n,src);
  }
  for(n=1;n<=3;n++){
   l=a[n];
   for(j=0;j<suffix[n].length;j++)add(l,suffix[n][j],n,'unique');
   l.name=['','Live','Side A','Side B'][n];l.comment=tag+' side '+n;l.motionBlur=true;
   for(j=2;j<=4;j++)l.property(fx).property(j).property('ADBE Displacement Map-0001').setValue(m.index);
   l.property(fx).property(5).property('ADBE Gaussian Blur 2-0001').setValue(2*n);
   if(n===2)l.property(fx).property(shared.length+1).property('ADBE Gradient Wipe-0003').setValue(m.index);
   tick('wire','references',n);
  }
  ok(typeof a[3].setTrackMatte==='function','requires modern track matte API');
  a[3].setTrackMatte(m,TrackMatteType.ALPHA_INVERTED);
  tick('matte','B inverted alpha',3);
 }
 function signature(){
  var r=[],n,j,k,l,e,v,body,q,z,expected;
  ok(rect(c)&&c.numLayers===4&&c.layer(4).name==='Guide'&&!c.layer(4).enabled&&c.layer(4).source.id===left.id,'guide');
  for(n=1;n<=3;n++){
   l=c.layer(4-n);expected=shared.concat(suffix[n]);
   ok(l.name===['','Live','Side A','Side B'][n]&&l.comment===tag+' side '+n&&l.motionBlur&&
     l.enabled&&l.property(fx).numProperties===expected.length,'wrong side '+n);
   if(n===1)ok(l.source.id===base.id&&l.adjustmentLayer&&!l.property(masks).numProperties&&same(tr(l,'Opacity').value,100)&&
     same(l.inPoint,0)&&same(l.outPoint,T),'live adjustment');
   body=[l.name,l.source.id,!!l.adjustmentLayer,n===1?null:checkInput(l,n),l.hasTrackMatte];
   ok(n===3?l.hasTrackMatte&&l.trackMatteLayer.id===c.layer(4).id&&l.trackMatteType===TrackMatteType.ALPHA_INVERTED:!l.hasTrackMatte,'track matte');
   for(j=0;j<expected.length;j++){
    q=expected[j];e=l.property(fx).property(j+1);
    ok(e.matchName===q[1]&&e.name==='Rig '+q[0]&&e.enabled,'order '+n+' '+j);body.push(e.name,e.matchName);
    for(k=0;k<q[2].length;k++){
     z=q[2][k];v=e.property(code(q,z[0])).value;ok(same(v,z[1]),'effect value '+q[0]);body.push(v);
    }
    if(j>=1&&j<=3)ok(e.property('ADBE Displacement Map-0001').value===4,'displacement link');
    if(j===4)ok(same(e.property('ADBE Gaussian Blur 2-0001').value,2*n),'blur');
    if(q[0]==='wipe')ok(e.property('ADBE Gradient Wipe-0003').value===4,'wipe link');
   }
   r.push(body);
  }
  return r;
 }
 function isolate(){
  var a=c.layer(2),f=a.property(fx).property(5).property('ADBE Gaussian Blur 2-0001');
  var m=a.property(masks).property(1).property('ADBE Mask Opacity'),b=c.layer(1),live=c.layer(3);
  try{
   f.setValue(17);m.setValue(42);
   ok(same(f.value,17)&&same(m.value,42)&&same(live.property(fx).property(5).property('ADBE Gaussian Blur 2-0001').value,2)&&
    same(b.property(fx).property(5).property('ADBE Gaussian Blur 2-0001').value,6)&&same(b.property(masks).property(1).property('ADBE Mask Opacity').value,93),'shared edits');
   inspectInputs(seed);
  }finally{f.setValue(4);m.setValue(92);}
 }
 function measure(){
  var ignore,verify,total=0,j,t0;
  belongs();ok(x.disable===false&&(make?!seed:seed&&x.op==='row'&&(mode==='partial'||mode==='direct')),'wrong phase');
  items=p.numItems;entryEpoch=g.DoveRustHost.epoch();
  vr=left.layer(1).property(fx).canAddProperty('Mettle SkyBox Chromatic Aberrat');profiles();
  if(seed){ok(vr===x.vr,'plugin availability');inspectInputs(seed);}
  record={before:app.disableRendering,steps:steps,disable:false,kind:make?'inputs':mode,vr:vr,common:shared.length,memBefore:memory()};
  try{
   t0=wall();ignore=$.hiresTimer;fill();tick('finish','built');record.wallMs=wall()-t0;
   record.after=app.disableRendering;record.memBuilt=memory();
   ok(owned&&c.id!==left.id&&c.id!==right.id&&c.id!==shot.id&&(!seed||c.id!==seed.id)&&p.numItems===items+1,'target identity');
   ok(p.activeItem.id===shot.id&&app.disableRendering===false,'active composition or rendering changed');
   verify=wall();
   if(make)record.shape=inspectInputs(c);
   else{
    record.shape=signature();isolate();
    ok(J.stringify(signature())===J.stringify(record.shape),'restoration after independent mutation');
    record.inputs=inspectInputs(seed);
   }
   record.verifyMs=wall()-verify;record.id=c.id;
   for(j=0;j<steps.length;j++)total+=steps[j][3];
   record.us=total;
   if(make)keep=true;
  }finally{
   if(owned&&!keep){
    ok(p.file&&p.file.fsName===(new File(x.trial)).fsName&&g.DoveRustHost.epoch()===entryEpoch&&
     c.id!==left.id&&c.id!==right.id&&c.id!==shot.id&&(!seed||c.id!==seed.id),'cleanup target');
    ignore=$.hiresTimer;c.remove();record.removeUs=$.hiresTimer;
   }
  }
  ok(p.numItems===items+(make?1:0)&&p.activeItem.id===shot.id,'trial leaked');
  record.memAfter=memory();record.doc=doc();return record;
 }
 try{
  if(x.op==='status')record=doc();
  else if(x.op==='check'){belongs();record=doc();}
  else record=measure();
  return J.stringify({ok:true,data:record});
 }catch(e){return J.stringify({ok:false,error:String(e)+' line '+e.line,steps:steps,doc:doc()});}
}
function source(x){
 return ('('+host.toString()+')('+JSON.stringify(x)+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={host,source};
