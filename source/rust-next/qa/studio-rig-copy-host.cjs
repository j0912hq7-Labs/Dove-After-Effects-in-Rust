'use strict';
// ES3 study. Only an unmodified wrapper produced by the current chart's own
// direct-light build may be duplicated. The source composition stays private.
// The script declines to "clean up" a tampered donor or to copy a user layer.
function eligible(l,c,expectedOptions){
 var indexed=[],catalog=[],checked=[],seen={},n=0,j,k,a,r;
 var empty=['ADBE Mask Parade','ADBE Effect Parade','ADBE MTrackers','ADBE Layer Overrides',
  'ADBE Data Group','ADBE Layer Sets'];
 var main=['ADBE Marker','ADBE Transform Group'];
 var dormant=['ADBE Layer Styles','ADBE Material Options Group','ADBE Plane Options Group',
  'ADBE Extrsn Options Group','ADBE Audio Group','ADBE Time Remapping','ADBE Source Options Group'];
 function ok(t,label){if(!t)throw Error('donor rejected: '+label+' roots ['+catalog.join('|')+']');}
 function close(a,b){return typeof a==='number'&&Math.abs(a-b)<.00001;}
 function contains(list,key){
  for(var i=0;i<list.length;i++)if(list[i]===key)return true;
  return false;
 }
 function scalar(a,key){
  ok(a&&a.propertyType===PropertyType.PROPERTY&&a.numKeys===0,key+' keys');
  if(a.canSetExpression)ok(a.expression===''&&!a.expressionEnabled,key+' expression');
  if(a.isSeparationLeader)ok(!a.dimensionsSeparated,key+' separated');
  ok(a.propertyValueType!==PropertyValueType.LAYER_INDEX&&a.propertyValueType!==PropertyValueType.MASK_INDEX,key+' reference');
 }
 function match(t,key,x,y,z){
  var a=t.property('ADBE '+key),v;scalar(a,key);v=a.value;
  if(y===undefined)ok(close(v,x),key);
  else ok(v&&close(v[0],x)&&close(v[1],y)&&(v.length===2||v.length===3&&close(v[2],z)),key);
 }
 function scan(g,path,depth,untouched,shape){
  var p,i;
  ok(depth<=12&&++n<2048,'unrecognized property tree '+path);
  if(untouched)ok(!g.isModified,'modified '+path);
  if(g.propertyType===PropertyType.PROPERTY){
   scalar(g,path);shape.push(g.matchName+'='+String(g.propertyValueType));return;
  }
  ok(typeof g.numProperties==='number'&&g.numProperties>=0&&g.numProperties<=256,path+' group size');
  shape.push(g.matchName+'#'+g.numProperties);
  for(i=1;i<=g.numProperties;i++){
   p=g.property(i);ok(p&&p.matchName,'unreadable child '+path);
   scan(p,path+'/'+p.matchName,depth+1,untouched,shape);
  }
 }
 // AE can expose a named property at an integer index as well. Inspect the
 // actual object on both paths. Never trust a clean named sibling instead.
 // AE 27 can report a modified Source Options group on a new precomp
 // wrapper. Keep the complete state for comparison to a fresh same-source
 // control, including the modified bit itself. No expressions, keys,
 // references, marker or opaque custom values can pass this comparison.
 function option(g,path,depth,parts){
  var i,p,v,t,j,values=[];
  ok(depth<=8&&++n<2048,'source options tree '+path);
  parts.push('['+g.matchName+' modified='+String(g.isModified));
  if(g.propertyType===PropertyType.PROPERTY){
   scalar(g,path);t=g.propertyValueType;
   ok(t!==PropertyValueType.CUSTOM_VALUE&&t!==PropertyValueType.MARKER,'opaque '+path);
   if(t===PropertyValueType.NO_VALUE){
    ok(path==='ADBE Source Options Group/ADBE Layer Source Alternate'&&depth===1,'unknown source value '+path);
    // NO_VALUE is not a scalar here. Only the explicit media-replacement
    // accessors can confirm that this generated precomp has no override.
    var alt=g.alternateSource,cap=g.canSetAlternateSource,origin=g.essentialPropertySource;
    ok(alt===null&&cap===false&&origin===null,
      'unverified media replacement '+String(alt===null)+' '+String(cap)+' '+String(origin===null));
    parts.push('no media replacement');
   }else{
    v=g.value;
    if(typeof v==='number'){ok(isFinite(v),path);values.push(v);}
    else if(typeof v==='boolean')values.push(v?1:0);
    else{
     ok(v&&typeof v==='object'&&typeof v.length==='number'&&v.length>=1&&v.length<=4,'source value '+path+' '+String(t));
     for(j=0;j<v.length;j++){ok(typeof v[j]==='number'&&isFinite(v[j]),path);values.push(v[j]);}
    }
    parts.push(String(t)+'='+values.join(','));
   }
  }else{
   ok(typeof g.numProperties==='number'&&g.numProperties>=0&&g.numProperties<=64,path+' group size');
   parts.push('n='+g.numProperties);
   for(i=1;i<=g.numProperties;i++){
    p=g.property(i);ok(p&&p.matchName,'unreadable child '+path);
    option(p,path+'/'+p.matchName,depth+1,parts);
   }
  }
  parts.push(']');
 }
 function audit(q,key){
  var shape=[];
  ok(q&&q.matchName===key,'unexpected name '+key);
  if(contains(empty,key)){
   ok(q.propertyType!==PropertyType.PROPERTY&&q.numProperties===0,'non-empty '+key+' '+q.numProperties);
   if(key==='ADBE Data Group'||key==='ADBE Layer Sets')ok(!q.isModified,'modified '+key);
   return key+'#0';
  }
  if(key==='ADBE Marker'){
   scalar(q,key);
   ok(q.propertyValueType===PropertyValueType.MARKER&&!q.isModified,'marker state');
   return key+'=0';
  }
  if(key==='ADBE Source Options Group'){
   option(q,key,0,shape);
  }else if(key==='ADBE Transform Group'){
   scan(q,key,0,false,shape);
   match(q,'Anchor Point',c.width/2,c.height/2,0);match(q,'Position',c.width/2,c.height/2,0);
   match(q,'Scale',100,100,100);match(q,'Opacity',100);match(q,'Rotate Z',0);
  }else{
   ok(contains(dormant,key),'unknown indexed group '+key);
   scan(q,key,0,true,shape);
  }
  return shape.join('|');
 }
 function named(key,required){
  var q=l.property(key);
  if(!q){ok(!required,'missing '+key);return;}
  var fingerprint=audit(q,key);
  if(seen['$'+key])ok(seen['$'+key]===fingerprint,'mismatched indexed and named '+key);
  checked.push(key);
 }
 ok(l&&l.containingComp&&l.containingComp.id===c.id&&l.source&&l.source instanceof CompItem&&l.source.id!==c.id,'owner');
 ok(l.source.width===c.width&&l.source.height===c.height&&close(l.source.pixelAspect,c.pixelAspect)&&
   close(l.source.duration,c.duration)&&close(l.source.frameDuration,c.frameDuration)&&!l.source.useProxy,'physical shape');
 ok(l.enabled&&!l.solo&&!l.shy&&!l.locked&&!l.nullLayer&&!l.guideLayer&&!l.adjustmentLayer&&!l.isNameFromSource,'layer flags');
 ok(!l.parent&&!l.hasTrackMatte&&!l.isTrackMatte&&!l.trackMatteLayer&&l.trackMatteType===TrackMatteType.NO_TRACK_MATTE,'parent or matte');
 ok(!l.audioEnabled&&!l.threeDLayer&&!l.environmentLayer&&!l.timeRemapEnabled&&!l.motionBlur&&!l.frameBlending&&
   !l.preserveTransparency&&l.collapseTransformation&&l.effectsActive&&l.blendingMode===BlendingMode.NORMAL,'blend, time, video or effects');
 ok(close(l.startTime,0)&&close(l.stretch,100)&&l.autoOrient===AutoOrientType.NO_AUTO_ORIENT,'time or orientation');
 ok(!l.selectedProperties.length,'property selection');
 ok(typeof l.numProperties==='number'&&l.numProperties>=0&&l.numProperties<=64,'unexpected root count');
 for(k=1;k<=l.numProperties;k++){
  r=l.property(k);ok(r&&r.matchName,'unreadable indexed root '+k);
  indexed.push(r);catalog.push(r.matchName);
 }
 for(k=0;k<indexed.length;k++){
  r=indexed[k];ok(!seen['$'+r.matchName],'duplicate indexed root '+r.matchName);
  seen['$'+r.matchName]=audit(r,r.matchName);
 }
 for(j=0;j<empty.length;j++)named(empty[j],j<2||!!seen['$'+empty[j]]);
 for(j=0;j<main.length;j++)named(main[j],true);
 for(j=0;j<dormant.length;j++)named(dormant[j],!!seen['$'+dormant[j]]);
 if(expectedOptions!==undefined)ok(expectedOptions&&seen['$ADBE Source Options Group']===expectedOptions,'source options changed');
 ok(!l.essentialProperty||l.essentialProperty.numProperties===0,'essential properties');
 for(j=1;j<=c.numLayers;j++){
  a=c.layer(j);ok(!a.parent&&!a.hasTrackMatte&&!a.isTrackMatte&&!a.trackMatteLayer&&
   a.property('ADBE Effect Parade').numProperties===0,'reference on surrounding host');
 }
 return {quality:String(l.quality),sampling:String(l.samplingQuality),blend:String(l.frameBlendingType),
  flags:checked,indexed:catalog,checked:n,groups:l.numProperties,options:seen['$ADBE Source Options Group']||null};
}

function host(x,eligible){
 var p=app.project,g=$.global.__DoveBuilds&&$.global.__DoveBuilds['com.local.dove.rust/3.4.0'];
 if(!p||!g||!g.DoveJSON)return 'missing validation engine';
 var J=g.DoveJSON,B=g.DoveBridge,c,plate,donor,m,target,ctx=x.shell,d=x.owner,tag=x.tag,ids=x.ids;
 var steps=[],F=18,N=36,fd=1/30,row;
 function ok(a,name){if(!a)throw Error(name);}
 function eq(a,b){return Math.abs(a-b)<.00001;}
 function same(a,b){return J.stringify(a)===J.stringify(b);}
 function now(){return (new Date()).getTime();}
 function start(){var discard=$.hiresTimer;}
 function tick(name){var t=$.hiresTimer;ok(typeof t==='number'&&isFinite(t)&&t>=0,'clock');steps.push([name,t]);}
 function mem(){try{return app.memoryInUse;}catch(e){return null;}}
 function doc(){
  return {file:p.file?p.file.fsName:null,id:p.activeItem?p.activeItem.id:null,dirty:!!p.dirty,bpc:p.bitsPerChannel,
   epoch:g.DoveRustHost.epoch(),session:g.DoveSession,content:g.DoveContent,ae:app.version,workingSpace:String(p.workingSpace||''),
   linear:!!p.linearizeWorkingSpace,items:p.numItems,rendering:!!p.renderQueue.rendering,available:typeof app.disableRendering==='boolean',
   disabled:app.disableRendering===true,mem:mem(),timingInstalled:!!g.__DoveReadTiming};
 }
 function scope(){
  ok(x.profile==='copy'&&x.kind==='rig'&&x.initial===false&&x.content===g.DoveContent&&x.session===g.DoveSession&&
   x.epoch===g.DoveRustHost.epoch()&&tag&&ids&&ids.kind==='rig'&&x.token&&p.file&&p.file.fsName===(new File(x.trial)).fsName&&
   p.activeItem&&p.activeItem.id===ids.shot&&p.bitsPerChannel===8&&!p.renderQueue.rendering&&app.disableRendering===false&&
   !g.__DoveReadTiming&&(x.count===1||x.count===29),'trial or engine changed');
 }
 function get(id,key){
  var q=p.itemByID(id);
  ok(q&&q instanceof CompItem&&q.comment===tag+' '+key&&q.width===640&&q.height===360&&eq(q.pixelAspect,1)&&
   eq(q.duration,N*fd)&&eq(q.frameDuration,fd)&&q.resolutionFactor[0]===1&&q.resolutionFactor[1]===1,'comp '+key);
  return q;
 }
 function make(key){
  var a=p.items.addComp(tag+' '+key,640,360,1,N*fd,30);a.comment=tag+' '+key;
  a.displayStartTime=0;a.resolutionFactor=[1,1];return a;
 }
 function sentinel(){
  scope();c=get(ids.shot,'shot rig');plate=get(ids.charts[0].comp,'A rig');
  var last=c.layer(c.numLayers),s=plate.layer(1);
  ok(eq(c.time,F*fd)&&plate.numLayers===1&&s.id===ids.charts[0].layers[0][0]&&s.source.id===ids.charts[0].layers[0][1]&&
   s.comment===tag+' slate'&&s.enabled&&s.property('ADBE Effect Parade').numProperties===0,'chart source');
  ok(last.id===ids.left&&last.source.id===plate.id&&last.comment===tag+' left rig'&&last.enabled&&
   !last.timeRemapEnabled&&eq(last.startTime,0)&&eq(last.inPoint,0)&&eq(last.outPoint,N*fd),'sentinel');
 }
 function unique(){
  ok(d&&d.uid&&d.id&&d.sig&&c.numLayers>=2,'donor absent');
  donor=c.layer(c.numLayers-1);
  ok(donor.id===d.id&&donor.source&&donor.containingComp.id===c.id,'donor wrapper');
  m=B.metadata(donor);
  ok(m&&m.uid===d.uid&&m.directLight===true&&m.preset==='flash'&&m.params&&m.params.master===100&&
    m.params.flash===55&&m.params.durationFrames===12&&m.assets&&m.assets.output===donor.source.id,'flash identity');
  ok(eq(donor.inPoint,m.window[0]+fd)&&eq(donor.outPoint,m.window[1])&&donor.label===12,'flash range or label');
  var refs=donor.source.usedIn;
  ok(refs&&refs.length===1&&refs[0].id===c.id,'non-private output');
  if(ctx){
   ok(donor.name===ctx.name&&donor.comment===ctx.text&&donor.source.id===ctx.output&&
    eq(donor.inPoint,ctx.range[0])&&eq(donor.outPoint,ctx.range[1]),'donor content changed');
  }
 }
 function shellCheck(extra,deep){
  var n=ctx.priors.length,i,q,t,j,l;
  ok(n<x.count&&p.numItems===ctx.items+n&&c.numLayers===n+2+extra,'unexpected items or hosts');
  target=get(ctx.target,'new source');
  ok(target.id!==donor.source.id&&target.numLayers===2,'new target');
  for(i=0;i<2;i++){
   t=target.layer(i+1);
   var a=18,b=36;
   if(i===1){a=0;b=18;}
   ok(t.id===ctx.colors[i][0]&&t.source.id===ctx.colors[i][1]&&t.enabled&&t.comment===tag+' color '+i&&
    eq(t.startTime,0)&&eq(t.inPoint,a*fd)&&eq(t.outPoint,b*fd),
    'color layer '+i+' expected '+J.stringify(ctx.colors[i])+' '+a+'-'+b+' actual '+
    J.stringify([t.id,t.source.id,t.enabled,t.comment,t.startTime/fd,t.inPoint/fd,t.outPoint/fd]));
  }
  for(i=0;i<n;i++){
   q=ctx.priors[i];l=c.layer(n-i+extra);
   ok(l.id===q[0]&&l.source&&l.source.id===q[1]&&l.enabled&&!l.locked&&!l.solo&&l.comment===tag+' prior '+i&&
    l.collapseTransformation&&!l.audioEnabled&&eq(l.inPoint,0)&&eq(l.outPoint,8*fd),'prior host');
   if(deep){
    t=get(q[1],'source '+i);
    ok(t.numLayers===4,'prior count');
    for(j=0;j<4;j++){
     l=t.layer(j+1);ok(l.source.id===plate.id&&l.property('ADBE Effect Parade').numProperties===((j===0||j===3)?4:3),'prior state');
    }
   }
  }
 }
 function activate(){
  var v=c.openInViewer();ok(v&&v.setActive()!==false,'no active composition viewer');return v;
 }
 function selection(){
  var picked=[],v=app.activeViewer,k;
  for(k=1;k<=c.numLayers;k++)if(c.layer(k).selected)picked.push(c.layer(k).id);
  return {active:p.activeItem.id,picked:picked,selectedProperties:c.selectedProperties.length,
   viewer:!!(v&&v.active&&v.type===ViewerType.VIEWER_COMPOSITION),frame:Math.round(c.time/fd)};
 }
 function expected(){
  return {active:c.id,picked:[x.count===1?ids.left:d.id],selectedProperties:0,viewer:true,frame:F};
 }
 function order(){
  var a=[],k,l;for(k=1;k<=c.numLayers;k++){l=c.layer(k);a.push([l.id,l.source.id]);}return a;
 }
 function checkNew(id,strict){
  var h=c.layer(1),w=eligible(h,c,ctx.flags.options);
  ok(h.id===id&&h.id!==donor.id&&h.source.id===ctx.target&&h.comment===tag+' fresh host'&&
    h.name===tag+' result'&&h.label===12&&eq(h.inPoint,13*fd)&&eq(h.outPoint,24*fd)&&
    !B.metadata(h),'new wrapper mismatch');
  ok(same(w,ctx.flags),'new and original wrapper defaults differ');
  if(strict)ok(!h.selected,'candidate stole selection');
  return w;
 }
 function inspect(extra,strict,deep){
  sentinel();unique();shellCheck(extra?1:0,deep);
  var w=eligible(donor,c,ctx.flags.options),newFlags=null,sel=selection();
  ok(same(w,ctx.flags),'donor changed');
  if(extra)newFlags=checkNew(extra,strict);
  if(strict)ok(same(sel,expected()),'selection or viewer drift '+J.stringify(sel));
  return {order:order(),selected:sel,flags:w,newFlags:newFlags,extra:extra||null,source:donor.source.id,doc:doc()};
 }

 var fx="ADBE Effect Parade";
 function addFX(l,k){
  var q=l.property(fx).addProperty(k);ok(q&&q.matchName===k,'effect '+k);return q;
 }
 function four(c,rich){
  var k,l;
  ok(c.numLayers===0,'new precomp must be empty');
  for(k=0;k<4;k++){
   l=c.layers.add(plate);l.audioEnabled=false;l.name=['Controls','Side A','Side B','Post'][k];
   l.enabled=k!==0;l.adjustmentLayer=k===3;
   if(rich){
    if(k===0){
     addFX(l,'ADBE Slider Control').name='P';addFX(l,'ADBE Slider Control').name='E';
     addFX(l,'ADBE Slider Control').name='G';addFX(l,'ADBE Slider Control').name='M';
    }else if(k===1||k===2){
     addFX(l,'ADBE Turbulent Displace');addFX(l,'ADBE Displacement Map');addFX(l,'ADBE Gaussian Blur 2');
    }else{
     addFX(l,'ADBE Glo2');addFX(l,'ADBE Glo2');addFX(l,'ADBE Tile');addFX(l,'ADBE Geometry2');
    }
   }
  }
 }

 // Create a new plain wrapper of this exact generated precomp in a private,
 // unopened chart and remove it before selecting, measuring or duplicating.
 // The fresh wrapper is built independently, with explicit product switches.
 function control(){
  var before=p.numItems,old=c.numLayers,own=donor.source.id,tmp=make('control'),sample,v;
  try{
   ok(tmp.numLayers===0&&tmp.id!==c.id&&tmp.id!==own,'reference chart');
   sample=tmp.layers.add(donor.source);
   ok(sample&&sample.id!==donor.id&&sample.containingComp.id===tmp.id&&sample.source.id===own,'reference wrapper');
   sample.name=tag+' control';sample.label=12;sample.startTime=0;sample.audioEnabled=false;
   sample.collapseTransformation=true;sample.blendingMode=BlendingMode.NORMAL;
   sample.inPoint=m.window[0]+fd;sample.outPoint=m.window[1];sample.selected=false;
   v=eligible(sample,tmp);
  }finally{
   scope();
   ok(tmp.comment===tag+' control'&&tmp.id!==c.id&&tmp.id!==plate.id&&tmp.id!==own&&tmp.numLayers<=1&&
    (!tmp.numLayers||(sample&&tmp.layer(1).id===sample.id&&sample.source.id===own)),'unexpected reference contents');
   tmp.remove();
   ok(p.numItems===before&&c.numLayers===old,'reference chart retained');
  }
  sentinel();unique();ok(donor.source.id===own,'reference source drift');
  return v;
 }
 function seed(){
  sentinel();unique();
  ok(!ctx&&c.numLayers===2&&!c.selectedLayers.length,'new chart was not empty');
  var w=eligible(donor,c),rich=null,colors=[],k,col,color;
  var baseline=control();
  ok(w.options&&baseline.options&&w.options===baseline.options,'different Source Options '+String(w.options)+' vs '+String(baseline.options));
  ok(same(w,baseline),'fresh wrapper differed');
  ok(same(w,eligible(donor,c)),'donor changed while measuring defaults');
  ctx={output:donor.source.id,name:donor.name,text:donor.comment,flags:baseline,range:[donor.inPoint,donor.outPoint],priors:[]};
  ok(ctx.text.length>20&&ctx.text.length<=48000,'unrepresentable metadata');
  target=make('new source');
  for(k=1;k>=0;k--){
   color=k===1?[.04,.74,.88]:[.92,.16,.07];
   col=target.layers.addSolid(color,tag+' color '+k,640,360,1,N*fd);
   col.comment=tag+' color '+k;col.enabled=true;col.startTime=0;col.inPoint=0;
   if(k===1)col.outPoint=18*fd;
   else{
    col.inPoint=18*fd;col.outPoint=N*fd;
    if(col.index!==1){
     ok(target.numLayers===2&&target.layer(1).id===colors[1][0]&&col.id!==colors[1][0],'unexpected target order');
     col.moveBefore(target.layer(1));
    }
   }
   colors[k]=[col.id,col.source.id];
  }
  if(x.count===29){rich=make('rich');four(rich,true);ctx.rich=rich.id;}
  ctx.colors=colors;ctx.target=target.id;ctx.items=p.numItems;
  return {shell:ctx,state:inspect(null,false,true)};
 }
 function grow(){
  inspect(null,false,false);var start=ctx.priors.length;
  ok(x.count===29&&x.from===start&&x.to<=28&&x.to>start&&x.to<=start+4,'population range');
  var t=get(ctx.rich,'rich'),k,q,h;
  for(k=start;k<x.to;k++){
   q=t.duplicate();q.comment=tag+' source '+k;
   h=c.layers.add(q);h.startTime=0;h.outPoint=8*fd;h.audioEnabled=false;
   h.collapseTransformation=true;h.comment=tag+' prior '+k;
   ctx.priors.push([h.id,q.id]);
  }
  return {shell:ctx,state:inspect(null,false,true)};
 }
 function focus(){
  inspect(null,false,true);ok(ctx.priors.length===x.count-1,'unfinished chart');
  activate();
  var k,z,id=expected().picked[0];
  for(k=1;k<=c.numLayers;k++){z=c.layer(k);if(!!z.selected!==(z.id===id))z.selected=z.id===id;}
  return inspect(null,true,true);
 }
 // Adding a layer in AE 27 can implicitly select it. Record and charge
 // both paths for preserving exactly the single chart selection. Never
 // change selection after the group, after Undo/Redo or on a focus drift.
 function preservePick(h,b){
  scope();
  var u=selection(),id=b.picked[0],prior=x.count===1?c.layer(c.numLayers):donor,i;
  ok(same(b,expected())&&prior.id===id&&h.id!==id&&u.active===b.active&&u.viewer&&
    u.frame===b.frame&&u.selectedProperties===0&&u.picked.length<=2,'unexpected focus '+J.stringify(u));
  for(i=0;i<u.picked.length;i++)ok(u.picked[i]===h.id||u.picked[i]===id,'foreign selection '+J.stringify(u));
  if(h.selected)h.selected=false;
  if(!prior.selected)prior.selected=true;
  var v=selection();
  ok(same(v,b),'could not restore original selection '+J.stringify(v));
  return {original:b,observed:u,restored:v};
 }
 function build(){
  var before=inspect(null,true,true),method=x.method,copy=method==='copy',above=c.layer(1),newID=0,okStep=false,h,i;
  ok((copy||method==='add')&&ctx.priors.length===x.count-1&&same(before.order,x.before),'unknown parent order');
  var wall=now(),ram=mem(),after,pick;
  start();
  if(copy){
   ok(same(eligible(donor,c,ctx.flags.options),ctx.flags)&&same(ctx.flags,x.added)&&donor.comment===ctx.text&&
      donor.id===d.id&&donor.source.id===ctx.output,'donor differs from add baseline');tick('eligibility');
  }
  app.beginUndoGroup(tag+' '+method);
  try{
   tick('group');
   if(copy){h=donor.duplicate();tick('duplicate');}
   else{h=c.layers.add(target);tick('addHost');}
   ok(h&&h.id&&c.numLayers===before.order.length+1&&h.containingComp.id===c.id,'host creation');
   for(i=0;i<before.order.length;i++)ok(h.id!==before.order[i][0],'new host alias');
   newID=h.id;
   if(copy){
    ok(h.source.id===ctx.output&&h.comment===ctx.text&&donor.comment===ctx.text&&h.index+1===donor.index,
     'duplicate did not retain expected source');
    h.comment='';ok(h.comment===''&&donor.comment===ctx.text,'identity detach');tick('clearIdentity');
    h.replaceSource(target,false);tick('replaceSource');
    ok(h.source.id===ctx.target&&donor.source.id===ctx.output,'replace failed');
   }
   h.name=tag+' result';h.label=12;h.startTime=0;h.audioEnabled=false;tick('hostLabel');
   h.moveBefore(above);tick('hostOrder');
   h.collapseTransformation=true;h.blendingMode=BlendingMode.NORMAL;tick('hostBlend');
   h.inPoint=13*fd;h.outPoint=24*fd;h.comment=tag+' fresh host';tick('rangeAndMetadata');
   ok(h.id===newID&&h.index===1&&h.source.id===ctx.target&&h.comment===tag+' fresh host','placement');
   pick=preservePick(h,before.selected);tick('preservePick');
   okStep=true;
  }finally{
   try{
    if(!okStep&&newID){
     scope();
     ok(h&&h.id===newID&&h.containingComp.id===c.id&&h.id!==d.id&&h.id!==ids.left&&
      (h.source.id===ctx.target||h.source.id===ctx.output),'cannot remove uncertain output');
     h.remove();
    }
   }finally{app.endUndoGroup();}
  }
  tick('endGroup');wall=now()-wall;
  after=inspect(newID,true,true);ok(same(after.order.slice(1),before.order),'prior order changed');
  return {state:after,steps:steps,wall:wall,beforeBytes:ram,afterBytes:mem(),method:method,firstWas:above.id,pick:pick};
 }
 function history(){
  var undo=x.op==='undo',pr=inspect(x.extra,true,true),v,u,r;
  ok((undo||x.op==='redo')&&same(pr.order,x.before)&&((undo&&x.extra)||(!undo&&!x.extra))&&
    x.command===(undo?16:2035),'unarmed history request');
  u=app.findMenuCommandId(String.fromCharCode(26080,27861,25764,28040));
  r=app.findMenuCommandId(String.fromCharCode(26080,27861,37325,20570));
  ok((!u||u===16)&&(!r||r===2035),'unexpected menu IDs');
  v=app.activeViewer;ok(v&&v.active&&v.type===ViewerType.VIEWER_COMPOSITION,'lost composition focus');
  app.executeCommand(x.command);
  // AE may acknowledge before the stack settles. The next call is observation
  // only. Do not retry this command if the new layer cannot be identified.
  return {command:x.command,from:pr.order,doc:doc()};
 }
 function frame(){
  var pre=inspect(x.extra,true,true),file=new File(x.output),dir=new Folder(x.folder),wall,ram;
  ok(same(pre.order,x.before)&&(x.frame===13||x.frame===18),'sample state');
  ok(dir.fsName===(new File(x.trial)).parent.fsName&&dir.exists&&file.parent.fsName===dir.fsName&&
    file.name===x.frameName+'.png'&&/^(base|add|revert|copy|undo|redo)-(13|18|repeat)$/.test(x.frameName)&&!file.exists,'unsafe output');
  wall=now();ram=mem();start();c.saveFrameToPng(x.frame*fd,file);tick('saveFrame');wall=now()-wall;
  var after=inspect(x.extra,true,false);
  ok(same(after.order,pre.order),'render interrupted');
  return {frame:x.frame,name:x.frameName,bytes:file.exists?file.length:0,steps:steps,wall:wall,beforeBytes:ram,afterBytes:mem(),state:after};
 }
 function execute(){
  if(x.op==='status')return doc();
  sentinel();
  if(x.op==='blank'){
   ok(!ctx&&!d&&c.numLayers===1&&!c.selectedLayers.length,'unexpected layers');
   return doc();
  }
  if(x.op==='seed')return seed();
  if(x.op==='grow')return grow();
  if(x.op==='focus')return focus();
  if(x.op==='construct')return build();
  if(x.op==='read')return inspect(x.extra,true,true);
  if(x.op==='frame')return frame();
  if(x.op==='undo'||x.op==='redo')return history();
  if(x.op==='closeCheck'){
   // Closing our fixture is allowed after a negative eligibility finding,
   // but not after an externally changed graph or unresolved host command.
   if(!d)ok(!ctx&&c.numLayers===1,'unknown owner at close');
   else{
    unique();
    if(!ctx)ok(c.numLayers===2,'unknown partial initialization');
    else{
     var n=c.numLayers-ctx.priors.length-2;
     ok(n===0||n===1,'foreign additional content');shellCheck(n,true);
     if(n){
      var h=c.layer(1);
      ok(h.source.id===ctx.target&&h.comment===tag+' fresh host'&&h.name===tag+' result'&&
        h.id!==donor.id&&h.id!==ids.left,'unrecognized result at close');
     }
    }
   }
   return doc();
  }
  throw Error('unknown test operation');
 }
 try{row=execute();return J.stringify({ok:true,data:row});}
 catch(e){return J.stringify({ok:false,error:String(e)+' line '+e.line,steps:steps,doc:doc()});}
}
function source(x){
 return ('('+host.toString()+')('+JSON.stringify(x)+','+eligible.toString()+')').replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
module.exports={source,eligible,host};
