'use strict';
// ES3, validation fixture only. All product operations are sent by the panel.
function nativeKeys(x){
 var g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'],p=app.project;
 if(!g||!g.DoveJSON)return 'missing native engine';
 var J=g.DoveJSON,k,c,i,j,prop,items,result,trial=new File(x.trial),main=new File(x.main);
 function ok(v,msg){if(!v)throw Error(msg);}
 function isFile(f){return p&&p.file&&p.file.fsName===f.fsName;}
 function active(){
  return {file:p.file?p.file.fsName:null,epoch:g.DoveRustHost.epoch(),session:g.DoveSession,dirty:!!p.dirty,items:p.numItems,
   id:p.activeItem?p.activeItem.id:null,ae:app.version,content:g.DoveContent};
 }
 function closeChecked(){
  ok(!p.renderQueue.rendering&&p.close(CloseOptions.DO_NOT_SAVE_CHANGES),'cannot close validation project');
  p=app.project;ok(p&&!p.dirty&&!p.file&&!p.numItems,'blank project expected');
 }
 function openFile(f){
  ok(f.exists,'missing fixture file');
  app.beginSuppressDialogs();
  try{p=app.open(f);}finally{app.endSuppressDialogs(false);}
  ok(isFile(f),'wrong project after open');
 }
 function comp(){
  var comp=null,it;
  for(i=1;i<=p.numItems;i++){
   it=p.item(i);
   if(it instanceof CompItem&&it.name===x.name){ok(!comp,'duplicate trial composition');comp=it;}
  }
  ok(comp&&comp.numLayers===3&&comp.width===640&&comp.height===360&&Math.round(comp.duration/comp.frameDuration)===60,'wrong keyframe trial');
  return comp;
 }
 function get(name){
  var group;
  if(name==='R')return c.layer('KF-Rotation').property('ADBE Transform Group').property('ADBE Rotate Z');
  if(name==='P')return c.layer('KF-Motion').property('ADBE Transform Group').property('ADBE Position');
  if(name==='O')return c.layer('KF-Motion').property('ADBE Transform Group').property('ADBE Opacity');
  if(name==='X'){
   group=c.layer('KF-Separated').property('ADBE Transform Group').property('ADBE Position');
   ok(group.dimensionsSeparated,'position not separated');return group.getSeparationFollower(0);
  }
  throw Error('unknown property');
 }
 function prepare(){
  var n,a,b,d,v,pt;
  ok(isFile(main)&&!p.dirty&&!trial.exists&&p.activeItem&&p.activeItem.id===2&&p.activeItem.numLayers===47,'save and activate validation fixture first');
  closeChecked();
  p.save(trial);ok(isFile(trial),'not a disposable project');
  c=p.items.addComp(x.name,640,360,1,2,30);a=c.layers.addNull(2);a.name='KF-Rotation';
  b=c.layers.addNull(2);b.name='KF-Motion';d=c.layers.addNull(2);d.name='KF-Separated';
  c.openInViewer();c.time=0.2;
  n=get('R');n.setValuesAtTimes([0,0.2,0.3,0.5,0.7,1,1.4],[10,65,87,39,111,83,155]);
  for(i=1;i<=n.numKeys;i++){
   n.setInterpolationTypeAtKey(i,KeyframeInterpolationType.BEZIER,KeyframeInterpolationType.BEZIER);
   n.setTemporalEaseAtKey(i,[new KeyframeEase(2+i,30+i)],[new KeyframeEase(4+i,40+i)]);
   if(n.setLabelAtKey)n.setLabelAtKey(i,i);
  }
  n=get('P');pt=n.value;
  v=pt.length===3?[[50,100,0],[360,175,0]]:[[50,100],[360,175]];
  n.setValuesAtTimes([0,0.5],v);
  if(n.isSpatial)for(i=1;i<=n.numKeys;i++){
   n.setSpatialAutoBezierAtKey(i,false);n.setSpatialContinuousAtKey(i,false);
   if(n.keyInSpatialTangent(i).length===3)n.setSpatialTangentsAtKey(i,[-10,-4,0],[16,9,0]);
   else n.setSpatialTangentsAtKey(i,[-10,-4],[16,9]);
  }
  n=get('O');n.setValuesAtTimes([0,0.5],[10,92]);n.expression='value * 0.95;';n.expressionEnabled=false;
  d.property('ADBE Transform Group').property('ADBE Position').dimensionsSeparated=true;
  n=get('X');n.setValuesAtTimes([0.1,0.4],[130,440]);
  p.save();ok(!p.dirty,'keyframe fixture not saved');
  return active();
 }
 function choose(groups){
  var keys=['R','P','O','X'],a,prop,sel,layer;
  c.openInViewer();
  for(i=0;i<keys.length;i++){
   prop=get(keys[i]);sel=prop.selectedKeys;
   for(j=sel.length-1;j>=0;j--)prop.setSelectedAtKey(sel[j],false);
   if(prop.selected)prop.selected=false;
  }
  for(i=1;i<=c.numLayers;i++)if(c.layer(i).selected)c.layer(i).selected=false;
  for(i=0;i<keys.length;i++){
   a=groups[keys[i]];if(!a)continue;
   prop=get(keys[i]);layer=prop.propertyGroup(prop.propertyDepth);if(!layer.selected)layer.selected=true;
  }
  // Selecting a property name in AE selects ALL of its keyframes. Resolve
  // layer and whole-property selection before individual native key picks.
  for(i=0;i<keys.length;i++){
   a=groups[keys[i]];if(a&&!a.length)get(keys[i]).selected=true;
  }
  for(i=0;i<keys.length;i++){
   a=groups[keys[i]];if(!a||!a.length)continue;
   prop=get(keys[i]);sel=prop.selectedKeys;
   for(j=sel.length-1;j>=0;j--)prop.setSelectedAtKey(sel[j],false);
   for(j=0;j<a.length;j++)prop.setSelectedAtKey(a[j],true);
  }
  for(i=0;i<keys.length;i++){
   a=groups[keys[i]];if(!a||!a.length)continue;
   prop=get(keys[i]);sel=prop.selectedKeys;
   ok(sel.join(',')===a.join(','),'wrong '+keys[i]+' key selection: '+sel.join(',')+' expected '+a.join(','));
  }
  ok(p.activeItem&&p.activeItem.id===c.id,'wrong viewer');
  return g.DoveKeyframes.inspect(c);
 }
 function keyList(n){
  var list=[],idx,pair,from,to,z;
  function ease(a){
   var ar=[],h;for(h=0;h<a.length;h++)ar.push([a[h].speed,a[h].influence]);return ar;
  }
  for(idx=1;idx<=n.numKeys;idx++){
   from=n.keyInInterpolationType(idx);to=n.keyOutInterpolationType(idx);
   z={t:n.keyTime(idx),v:n.keyValue(idx),lin:String(from),lout:String(to),label:n.keyLabel?n.keyLabel(idx):null};
   if(from===KeyframeInterpolationType.BEZIER||to===KeyframeInterpolationType.BEZIER){
    z.ease=[ease(n.keyInTemporalEase(idx)),ease(n.keyOutTemporalEase(idx)),n.keyTemporalContinuous(idx),n.keyTemporalAutoBezier(idx)];
   }
   if(n.isSpatial)z.spatial=[n.keyInSpatialTangent(idx),n.keyOutSpatialTangent(idx),n.keySpatialContinuous(idx),n.keySpatialAutoBezier(idx),n.keyRoving(idx)];
   list.push(z);
  }
  return list;
 }
 function read(){
  var keys=['R','P','O','X'],props={},n,r;
  for(i=0;i<keys.length;i++){
   n=get(keys[i]);r={layer:n.propertyGroup(n.propertyDepth).id,match:String(n.matchName),keys:keyList(n),enabled:!!n.expressionEnabled,
    expr:String(n.expression||''),error:String(n.expressionError||''),values:[]};
   for(j=0;j<=24;j++)r.values.push(n.valueAtTime(j*c.frameDuration,false));
   props[keys[i]]=r;
  }
  return {doc:active(),props:props};
 }
 try{
  if(x.op==='status')return J.stringify({ok:true,data:active()});
  ok(g.DoveBuild==='com.local.dove.rust/3.4.0'&&g.DoveContent===x.content&&g.DoveSession===x.session,'engine changed');
  ok(g.DoveRustHost.epoch()===x.epoch&&p&&!p.renderQueue.rendering,'project changed or rendering');
  if(x.op==='create')result=prepare();
  else{
   ok(isFile(trial),'outside disposable trial');
   if(x.op==='restore'){
    ok(main.exists&&main.length===x.original.bytes,'validation fixture unavailable');
    closeChecked();openFile(main);
    c=p.itemByID(2);ok(c&&c.width===2160&&c.height===3840&&c.numLayers===47,'wrong main fixture');
    c.openInViewer();
    if(Math.abs(c.time-x.original.time)>1e-7)c.time=x.original.time;
    if(c.resolutionFactor[0]!==x.original.resolution[0]||c.resolutionFactor[1]!==x.original.resolution[1])c.resolutionFactor=x.original.resolution;
    for(i=1;i<=c.numLayers;i++){
     var wanted=false;
     for(j=0;j<x.original.selection.length;j++)if(c.layer(i).id===x.original.selection[j])wanted=true;
     if(!!c.layer(i).selected!==wanted)c.layer(i).selected=wanted;
    }
    result=active();
   }else{
    c=comp();ok(c.id===x.id,'test composition identity changed');
    if(x.op==='read')result=read();
    else if(x.op==='select')result=choose(x.groups);
    else if(x.op==='reopen'){
     p.save();ok(!p.dirty&&trial.exists,'reopen requires a saved disposable project');
     closeChecked();openFile(trial);c=comp();ok(c.id===x.id,'wrong saved composition');
     c.openInViewer();result=active();
    }else if(x.op==='manual'){
     prop=get('X');ok(prop.numKeys>2&&String(prop.expression).indexOf('value; // DOVE_BAKED_V1 ')===0,'not baked');
     prop.setValueAtKey(2,prop.keyValue(2)+5);result=read();
    }else if(x.op==='undo'||x.op==='redo'){
     var u=app.findMenuCommandId(String.fromCharCode(26080,27861,25764,28040)),redo=app.findMenuCommandId(String.fromCharCode(26080,27861,37325,20570));
     ok((!u||u===16)&&(!redo||redo===2035),'unexpected undo commands');
     c.openInViewer().setActive();
     app.executeCommand(x.op==='undo'?16:2035);result=active();
    }else throw Error('unknown trial command');
   }
  }
  return J.stringify({ok:true,data:result});
 }catch(e){return J.stringify({ok:false,error:String(e)+' line '+e.line});}
}
function source(args){
 return ('('+nativeKeys.toString()+')('+JSON.stringify(args)+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={source};
