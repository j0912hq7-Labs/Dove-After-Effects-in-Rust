'use strict';
// The sole AE operator creates a dedicated 384×192 calibration project.
// Each invocation temporarily adds one native adjustment over the test
// plate and removes that exact layer by ID/tag/reference in finally.
// This module does not import the application runner.
const {A,child,path,fs}=require('./legacy-plan.cjs');
const {randomUUID}=require('node:crypto');
const bpc=require('./legacy-bpc-host.cjs'),metric=require('./legacy-bpc-metric.cjs');
const {stableFile}=require('./legacy-chart-probe.cjs');
const methods=['raw','stock','preserve','linear','guard','self','self-straight','plate','full','no-shift','again'];
const channels=['raw','self','self-fit','set','set-original','set-blue','set-linear','set-extract','simple','simple-blue','again'];
const optical=['raw','vr-rgb','vr-rgb-set','vr-rgb-matte','vr-rgb-pt',
 'vr-lens','vr-lens-set','vr-lens-matte','vr-dual','vr-dual-set','again'];
const edges=['raw','noop','alpha-only','matte-only','vr-rgb','vr-rgb-set','vr-rgb-matte','set-original','again'];
function options(group){
 if(/^prism-split(?:-native|-pilot|-points|-glint|-barrier|-layers|-toggle|-branch(?:-pilot)?)?$/.test(group))return require('./legacy-chart-prism-split.cjs').options(group);
 if(/^prism-finish(?:-pilot)?$/.test(group))return require('./legacy-chart-prism-finish.cjs').options(group);
 if(group==='prism-delta')return require('./legacy-chart-prism-delta.cjs').options(group);
 if(group==='prism-fov')return require('./legacy-chart-prism-fov.cjs').options(group);
 if(group==='prism-native')return {group,depths:[32],methods:['raw','again'],modes:['opaque']};
 if(group==='prism-pack')return {group,depths:[32],modes:['edge'],frames:[15,17,18,20],plain:true,
  pack:['color','keep','unit','swap','encoded','again']};
 if(group==='prism-plain-pilot'||group==='prism-plain'){
  const pilot=group.endsWith('-pilot');
  return {group,depths:pilot?[32]:[32,16,8],modes:pilot?['edge']:['edge','ramp','half'],frames:[15,17,18,20],plain:true};
 }
 if(group==='prism-crt-motion'||group==='prism-crt-motion8')return motionOptions(group);
 if(group==='prism-crt')return {group,depths:[16],cover:[5,12.5,25,33.33,50,62.5,90,'edge'],precision:[35,17,25,50,91],methods:['stock','free','self','grid','again']};
 if(group==='prism-live-pilot')return {group,depths:[32],modes:['edge'],frames:[15,17,18,20]};
 if(group==='prism-live')return {group,depths:[32,16,8],modes:['edge','ramp','half'],frames:[15,17,18,20]};
 if(group==='prism-edge')return {group,depths:[32,16,8],methods:edges,modes:['edge','ramp']};
 if(group==='prism-vr')return {group,depths:[32,16,8],methods:optical,modes:['opaque','half','edge','clear']};
 A.ok(['prism','prism-pilot','prism-float'].includes(group));
 const short=group!=='prism';
 return {group,depths:short?[32]:[32,16,8],methods:short?methods:channels,
  modes:group==='prism-float'?['opaque']:['opaque','half','edge','clear']};
}
function experiment(x,g,c,plate,chart,sample,frame,guard){
 function ok(value,label){if(!value)throw Error(label);}
 var t=x.method,i,j,l,id,fx,f,v,trace=[],render,res;
 var bits=app.project.bitsPerChannel;
 var methods='|raw|stock|preserve|linear|guard|self|self-straight|plate|full|no-shift|again|self-fit|set|set-original|set-blue|set-linear|set-extract|simple|simple-blue|';
 methods+='vr-rgb|vr-rgb-set|vr-rgb-matte|vr-rgb-pt|vr-lens|vr-lens-set|vr-lens-matte|vr-dual|vr-dual-set|';
 methods+='noop|alpha-only|matte-only|';
 ok(!x.target&&c.numLayers===1&&c.layer(1).id===x.ids.plate&&plate.id===x.ids.plate&&chart.id===x.ids.chart,'not the sole calibration layer');
 ok(c.width===384&&c.height===192&&c.id===x.ids.shot&&x.frame===18,'not a calibrated frame');
 ok(bits===x.beforeBits&&methods.indexOf('|'+t+'|')>=0,'wrong depth or unknown recipe');
 ok(x.query==='native'||x.query==='image'||(x.query==='float'&&x.mode==='opaque'&&bits===32)||
  (x.query==='edgefloat'&&x.mode==='edge'&&bits===32&&x.points.length===2&&x.points[0]===42&&x.points[1]===43),'invalid mode');
 var own=x.tag+' temporary prism '+t;
 function effect(key){
  var z=fx.addProperty(key);
  ok(z&&z.matchName===key,'cannot resolve '+key);
  trace.push(key);return z;
 }
 function set(f,k,v){
  var q=f.property(f.matchName+'-'+('000'+k).slice(-4));
  ok(q,'missing property '+f.matchName+' '+k);q.setValue(v);
  if(typeof v==='number')ok(Math.abs(q.value-v)<0.00001,'property readback '+f.matchName+' '+k);
 }
 function inspect(){
  var effects=app.effects,match=[],u,y,z,k,s,details=[];
  var all=['CC Composite','CC Composite 2','CC Composite 3','ADBE Calculations','ADBE Blend','ADBE Compound Arithmetic',
   'ADBE Set Channels','ADBE Set Matte3','ADBE Channel Combiner'];
  if(x.optics)all=['Mettle SkyBox Chromatic Aberrat','ADBE Channel Mixer','ADBE Channel Mixer2','ADBE ChannelMixer',
   'ADBE Arithmetic','ADBE Tint','ADBE Shift Channels','ADBE Set Channels','ADBE Exposure2','ADBE Calculations',
   'ADBE Channel Combiner','ADBE Compound Arithmetic','CS Composite','CC Composite','ADBE Color Balance 2'];
  for(u=0;u<effects.length;u++){
   z=effects[u];
   if(x.optics){
    if(/Channel|Channnel|Alpha|Arithmetic|Aberra|RGB|Matte|Composite|Calculations|Lighten|Shift|Shift Channels|Transfer|Mixer/i.test(z.matchName))
     match.push([z.matchName,z.displayName,z.version]);
    continue;
   }
   if(/Composite|^ADBE (Calculations|Compound Arithmetic|Blend|Set Channels|Set Matte|Channel Combiner)/.test(z.matchName)){
    match.push([z.matchName,z.displayName,z.version]);
    if(/^(CC Composite|ADBE (Calculations|Compound Arithmetic|Blend|Set Channels|Set Matte|Channel Combiner))/.test(z.matchName)&&
     ('|'+all.join('|')+'|').indexOf('|'+z.matchName+'|')<0)all.push(z.matchName);
   }
  }
  for(u=0;u<all.length;u++){
   k=all[u];s={id:k,props:[]};
   try{
    if(!fx.canAddProperty(k))continue;
    y=effect(k);
    for(j=1;j<=y.numProperties;j++){
     z=y.property(j);
     try{
      v=z.value;
      s.props.push([j,z.matchName,z.name,typeof v==='number'||typeof v==='boolean'?v:null,z.hasMin?z.minValue:null,z.hasMax?z.maxValue:null]);
     }catch(unavailable){s.props.push([j,z.matchName,z.name]);}
    }
    y.remove();
   }catch(unsupported){s.error=String(unsupported);}
   details.push(s);
  }
  if(x.optics){
   var labels=['NORMAL','LIGHTEN','ADD','LINEAR_LIGHT','LINEARLIGHT','LINEAR_DODGE','LINEAR_BURN','LUMINESCENT_PREMUL',
    'ALPHA_ADD','HARD_LIGHT','CLASSIC_DIFFERENCE','SUBTRACT','DIVIDE'],modes=[],prev=l.blendingMode;
   try{
    for(u=0;u<labels.length;u++){
     k=labels[u];
     try{
      v=BlendingMode[k];
      if(v!==undefined&&v!==null){
       l.blendingMode=v;
       if(l.blendingMode===v)modes.push([k,String(v),Number(v)]);
      }
     }catch(unsupportedMode){}
    }
   }finally{l.blendingMode=prev;}
   return {registry:match,details:details,blends:modes};
  }
  return {registry:match,details:details};
 }
 function configure(){
  var knee=112/255,ev=Math.log(1/(1-knee))/Math.LN2;
  function vr(edge){
   var dist=Math.sqrt(384*384+192*192)*0.006*0.85;
   var z=effect('Mettle SkyBox Chromatic Aberrat');
   set(z,9,0);set(z,2,1);set(z,3,[192,96]);
   set(z,4,edge?2*dist:-8.25);set(z,5,edge?dist:0);set(z,6,edge?0:8.25);set(z,7,60);
  }
  if(t==='noop'||t==='alpha-only'||t==='matte-only'){
   l.blendingMode=BlendingMode.NORMAL;l.preserveTransparency=false;
   if(t==='noop')effect('ADBE Shift Channels');
   if(t==='alpha-only')original(false);
   if(t==='matte-only'){
    f=effect('ADBE Set Matte3');set(f,1,l.index);set(f,2,4);set(f,3,0);set(f,4,0);set(f,5,0);set(f,6,0);
   }
   return;
  }
  if(t.indexOf('vr-')===0){
   l.blendingMode=BlendingMode.NORMAL;l.preserveTransparency=t==='vr-rgb-pt';
   if(t.indexOf('vr-lens')!==0)vr(false);
   if(t.indexOf('vr-rgb')!==0)vr(true);
   if(t.indexOf('-set')>0)original(false);
   if(t.indexOf('-matte')>0){
    f=effect('ADBE Set Matte3');set(f,1,l.index);set(f,2,4);set(f,3,0);set(f,4,0);set(f,5,0);set(f,6,0);
   }
   return;
  }
  l.blendingMode=BlendingMode.LIGHTEN;
  l.preserveTransparency=t==='preserve';
  if(t!=='no-shift'){
   f=effect('CC RepeTile');set(f,5,4);set(f,6,0);
   for(j=1;j<=4;j++)set(f,j,18);
   f=effect('ADBE Geometry2');set(f,11,1);set(f,1,[192,96]);set(f,2,[201,98]);set(f,9,0);set(f,10,0);set(f,12,2);
  }
  var self=t==='self-fit',sets=t.indexOf('set')===0,simple=t.indexOf('simple')===0;
  var blue=t==='set-blue'||t==='simple-blue',current=blue?3:1;
  function original(addColours){
   f=effect('ADBE Set Channels');
   if(addColours)for(var slot=1;slot<=3;slot++)if(slot!==current){
    set(f,2*slot-1,l.index);set(f,2*slot,slot);
   }
   set(f,7,l.index);set(f,8,4);set(f,9,0);
  }
  if(t==='set-extract'){
   f=effect('ADBE Extract');set(f,2,1);set(f,3,160);set(f,5,48);
   original(true);return;
  }
  f=effect('ADBE Tint');set(f,3,100);
  if(simple||sets&&t!=='set'){
   f=effect('ADBE Exposure2');set(f,22,1);
   if(!simple){set(f,3,t==='set-linear'?ev:0);set(f,4,t==='set-linear'?-knee/(1-knee):-knee);}
   if(simple){
    set(f,1,2);
    for(var n=0;n<3;n++){
     set(f,8+5*n,n+1===current?0:-50);
     set(f,9+5*n,n+1===current?-knee:-2);
    }
   }
   original(!simple);return;
  }
  if(t==='stock'||t==='preserve'){
   f=effect('ADBE Easy Levels2');set(f,3,knee);set(f,4,1);
  }else{
   f=effect('ADBE Exposure2');set(f,22,1);set(f,3,ev);set(f,4,-knee/(1-knee));
  }
  f=effect('ADBE Shift Channels');set(f,1,t==='full'?9:1);set(f,2,2);set(f,3,10);set(f,4,10);
  // After RGB isolation muted channels are zero. Lighten then clamps
  // negative source components in a floating-point comp. Measure a
  // strictly negative branch independently of the ordinary blend.
  if(t!=='stock'&&t!=='preserve'&&t!=='linear'&&bits===32){
   f=effect('ADBE Exposure2');set(f,22,1);set(f,1,2);
   set(f,14,-2);set(f,19,-2);
  }
  if(t==='set'){original(false);return;}
  if(t==='self'||t==='self-straight'||t==='plate'||self){
   f=effect('ADBE Set Matte3');set(f,1,t==='plate'?plate.index:l.index);
   set(f,2,4);set(f,3,0);set(f,4,self?1:0);set(f,5,0);set(f,6,t==='self-straight'?0:1);
  }
 }
 function take(){
  if(x.query==='float')return sample();
  if(x.query==='edgefloat'){
   var mask=plate.property('ADBE Mask Parade').property(1);
   ok(mask.maskMode===MaskMode.NONE,'surface changed before float read');
   try{mask.maskMode=MaskMode.ADD;return sample();}finally{mask.maskMode=MaskMode.NONE;}
  }
  if(x.mode!=='ramp')return frame();
  // A scalar ramp is rasterized inside the original plate itself. Unlike a
  // feathered layer mask, it has no outer mask crop to resolve.
  var source=plate.property('ADBE Effect Parade'),a,b,shot;
  ok(plate.id===x.ids.plate&&plate.comment===x.tag+' input'&&!source.numProperties,'unexpected test effect');
  try{
   a=source.addProperty('ADBE Ramp');
   set(a,1,[0,96]);set(a,2,[0,0,0,1]);set(a,3,[384,96]);set(a,4,[1,1,1,1]);set(a,5,1);
   b=source.addProperty('ADBE Shift Channels');set(b,1,2);
   x.mode='opaque';shot=frame();shot.mode='ramp';return shot;
  }finally{
   x.mode='ramp';
   if(b){ok(source.numProperties===2&&source.property(2).matchName==='ADBE Shift Channels','wrong ramp alpha');source.property(2).remove();}
   if(a){ok(source.numProperties===1&&source.property(1).matchName==='ADBE Ramp','wrong ramp plate');source.property(1).remove();}
   ok(source.numProperties===0,'source ramp not restored');
  }
 }
 if(t==='raw'||t==='again'){
  ok(x.query!=='native','native query needs a dedicated adjustment');
  res=take();
 }else{
  try{
   l=c.layers.add(chart);id=l.id;l.comment=own;l.name=own;l.adjustmentLayer=true;
   ok(id!==plate.id&&l.index===1&&c.numLayers===2&&l.enabled&&l.source.id===chart.id,'missing trial layer');
   fx=l.property('ADBE Effect Parade');
   ok(!fx.numProperties,'expected an empty layer');
   if(x.query==='native')res=inspect();
   else{configure();res=take();}
  }finally{
   if(l){
    ok(l.id===id&&l.comment===own&&l.containingComp.id===c.id&&l.source.id===chart.id&&c.layer(1).id===id,'lost trial layer');
    l.remove();
   }
  }
 }
 guard();
 return {result:res,method:t,mode:x.mode,chain:trace,restored:true,query:x.query,bits:bits,epoch:g.DoveRustHost.epoch()};
}
// All live trials use the original disposable BPC chart and its nested
// float meter. The single source becomes a pair only for the lifetime
// of an explicitly tagged trial. The test driver never touches a real edit.
function openPair(x,c,plate,chart){
 function ok(q,e){if(!q)throw Error(e);}
 var tag=x.tag+' pair ',mode=x.surface,cut=18/30,mask=plate.property('ADBE Mask Parade').property(1);
 var effects=plate.property('ADBE Effect Parade'),z,right;
 ok(!x.target&&!x.prismPair&&plate.id===x.ids.plate&&plate.source.id===chart.id&&
  c.numLayers===1&&plate.index===1&&!effects.numProperties&&plate.enabled&&mask.maskMode===MaskMode.NONE,'wrong initial chart');
 ok(mode==='edge'||mode==='half'||mode==='ramp','wrong surface');
 if(mode==='half')plate.property('ADBE Transform Group').property('ADBE Opacity').setValue(50);
 if(mode==='edge')mask.maskMode=MaskMode.ADD;
 if(mode==='ramp'){
  z=effects.addProperty('ADBE Ramp');z.name=tag+'ramp';
  z.property('ADBE Ramp-0001').setValue([0,96]);z.property('ADBE Ramp-0002').setValue([0,0,0,1]);
  z.property('ADBE Ramp-0003').setValue([384,96]);z.property('ADBE Ramp-0004').setValue([1,1,1,1]);z.property('ADBE Ramp-0005').setValue(1);
  z=effects.addProperty('ADBE Shift Channels');z.name=tag+'alpha';
  z.property('ADBE Shift Channels-0001').setValue(2);
 }
 right=plate.duplicate();right.comment=tag+'right';right.name=tag+'right';
 plate.outPoint=cut;right.inPoint=cut;plate.selected=false;right.selected=false;
 ok(right.id!==plate.id&&right.source.id===chart.id&&right.index===1&&plate.index===2,'wrong pair ids');
 var pair={left:plate.id,right:right.id,shot:c.id,mode:mode,source:chart.id,depth:app.project.bitsPerChannel};
 if(x.plain)pair.plain=true;
 if(x.pack)pair.pack=true;
 return pair;
}
function livePair(x,g,p,c,chart,view,sample,open,close,trial,doc,comp){
 function ok(q,e){if(!q)throw Error(e);}
 function eq(a,b){return Math.abs(a-b)<0.0000001;}
 var pair=x.prismPair,tag=x.tag+' pair ',mode=pair.mode,F=18,fd=1/30;
 function find(o,id){
  for(var j=1;j<=o.numLayers;j++)if(o.layer(j).id===id)return o.layer(j);
  throw Error('missing trial object '+id);
 }
 function source(l,id,isRight){
  var fx=l.property('ADBE Effect Parade'),a=l.property('ADBE Transform Group').property('ADBE Opacity');
  var mask=l.property('ADBE Mask Parade').property(1);
  ok(l.id===id&&l.comment===(isRight?tag+'right':x.tag+' input')&&l.source.id===chart.id&&l.enabled&&!l.locked,'unrecognised test source');
  ok(eq(l.inPoint,isRight?F*fd:0)&&eq(l.outPoint,isRight?36*fd:F*fd)&&eq(l.startTime,0)&&eq(l.stretch,100)&&!l.timeRemapEnabled,'source time changed');
  ok(!a.numKeys&&!a.expression&&eq(a.value,mode==='half'?50:100),'source opacity changed');
  ok(mask.name===x.tag+' alpha'&&mask.maskMode===(mode==='edge'?MaskMode.ADD:MaskMode.NONE),'source mask changed');
  ok(fx.numProperties===(mode==='ramp'?2:0),'source properties changed');
  if(mode==='ramp')ok(fx.property(1).matchName==='ADBE Ramp'&&fx.property(1).name===tag+'ramp'&&
   fx.property(2).matchName==='ADBE Shift Channels'&&fx.property(2).name===tag+'alpha','wrong gradient source');
 }
 var i,src,j,f,r,gate,role,l,pre,z,k,info={side:null,post:null},gates=[],target=null,m=null;
 ok(!p.renderQueue.rendering&&p.activeItem&&p.activeItem.id===c.id&&eq(c.time,F*fd)&&pair.source===chart.id&&c.id===pair.shot&&
  p.bitsPerChannel===pair.depth&&pair.depth===x.beforeBits&&pair.left===x.ids.plate&&pair.left!==pair.right,'trial identity changed');
 ok(chart.numLayers===6&&view.numLayers===2&&view.layer(1).id===x.ids.probe&&view.layer(2).id===x.ids.nested&&
  view.layer(2).source.id===c.id&&view.layer(2).enabled,'malformed meter');
 for(i=1;i<=chart.numLayers;i++){
  src=chart.layer(i);
  ok(src.id===x.ids.columns[i-1][0]&&src.source.id===x.ids.columns[i-1][1]&&src.enabled,'chart changed');
 }
 function plainRoles(out){
  var il,j,n,z,fx,layer,effect,slot,role,vrSlots,p,steps,index,at,opacity;
  for(il=1;il<=out.numLayers;il++){
   layer=out.layer(il);fx=layer.property('ADBE Effect Parade');
   for(j=1;fx&&j<=fx.numProperties;j++){
    z=fx.property(j);
    ok(z.name!=='Dove Live Source Alpha'&&z.name!=='Dove Lens Source Alpha','unexpected alpha gate');
    if(!layer.adjustmentLayer||z.matchName!=='Mettle SkyBox Chromatic Aberrat')continue;
    role=z.name==='Dove \u8272\u5f69\u5206\u79bb'?'side':(z.name==='Dove \u8fb9\u7f18\u8272\u6563'?'post':'');
    if(!role||layer.name!==(role==='side'?'Dove \u00b7 \u5b9e\u65f6':'Dove \u00b7 \u540e\u671f'))continue;
    ok(!info[role]&&!layer.locked&&layer.source,'ambiguous VR slot');
    if(j<fx.numProperties)ok(fx.property(j+1).matchName!=='ADBE Set Channels','an alpha gate is still attached');
    effect=z;vrSlots=[];
    for(n=1;n<=effect.numProperties;n++){
     p=effect.property(n);slot={id:p.matchName,label:p.name,index:n};
     try{
      if(p.hasMin)slot.min=p.minValue;if(p.hasMax)slot.max=p.maxValue;
      if(p.propertyType===PropertyType.PROPERTY){
       slot.expression=!!p.expressionEnabled;
       if(!slot.expression&&!p.numKeys){
        var value=p.value;
        if(typeof value==='number'&&isFinite(value)||typeof value==='boolean'||value instanceof Array)slot.value=value;
       }
      }
     }catch(unavailable){slot.opaque=true;}
     vrSlots.push(slot);
    }
    opacity=layer.property('ADBE Transform Group').property('ADBE Opacity');steps={};
    for(index=0;index<4;index++){at=[15,17,18,20][index];steps['f'+at]=opacity.valueAtTime(at/30,false);}
    info[role]={id:layer.id,index:layer.index,source:layer.source.id,gate:null,enabled:false,vr:!!effect.enabled,properties:vrSlots,opacity:steps};
   }
  }
  ok(info.post,'native VR unavailable');
 }
 var left=find(c,pair.left),right=find(c,pair.right);
 source(left,pair.left,false);source(right,pair.right,true);
 if(!x.target)ok(c.numLayers===2,'expected bare pair');
 else{
  target=find(c,x.target.id);m=g.DoveBridge.metadata(target);
  ok(target.enabled&&m&&m.uid===x.target.uid&&m.preset===x.target.type&&m.aId===left.id&&m.bId===right.id,'wrong native target');
  var out=p.itemByID(m.assets.output),cfg=m.vrAlpha;
  ok(out&&!m.solidPair,'expected a translucent live graph');
  info.output=out.id;
  if(pair.plain){
   ok(!cfg&&!x.bypass,'the superseded VR gate is still registered');plainRoles(out);
  }else ok(cfg&&cfg.version===1,'requires a graph with VR alpha');
  for(i=0;!pair.plain&&i<2;i++){
   role=i?'post':'side';r=cfg[role];if(!r)continue;
   l=find(out,r.layer);f=l.property('ADBE Effect Parade');gate=null;
   ok(r.out===out.id&&r.source===l.source.id&&r.name===l.name&&r.note===l.comment&&l.adjustmentLayer&&!l.locked,'wrong adjustment');
   for(j=1;j<=f.numProperties;j++){
    z=f.property(j);
    if(z.name===(i?'Dove Lens Source Alpha':'Dove Live Source Alpha')){
     ok(!gate&&z.matchName==='ADBE Set Channels'&&j>1,'duplicate or missing alpha effect');
     gate=z;pre=f.property(j-1);
    }
   }
   ok(gate&&!!gate.enabled===!!r.on&&pre.matchName==='Mettle SkyBox Chromatic Aberrat'&&(!r.on||pre.enabled),'wrong VR order or toggle');
   var values=[0,1,0,2,0,3,l.index,4,0];
   for(j=0;j<values.length;j++){
    k=gate.property('ADBE Set Channels-000'+(j+1));
    ok(k&&!k.expression&&!k.numKeys&&Number(k.value)===values[j],'changed channel binding');
   }
   var opacity=l.property('ADBE Transform Group').property('ADBE Opacity'),samples={};
   for(j=0;j<4;j++){
    var at=[15,17,18,20][j];
    samples['f'+at]=opacity.valueAtTime(at/30,false);
   }
   info[role]={id:l.id,index:l.index,source:l.source.id,gate:gate.propertyIndex,enabled:!!gate.enabled,vr:!!pre.enabled,binding:values,opacity:samples};
   if(r.on)gates.push(gate);
  }
 }
 var result={epoch:g.DoveRustHost.epoch(),target:x.target,doc:doc(),id:c.id,bits:p.bitsPerChannel,info:info,pair:pair};
 if(x.op==='check')return result;
 if(x.op==='prismEnd'){
  ok(!target&&!x.target&&c.numLayers===2,'transition still present');
  right.remove();
  left.outPoint=36*fd;
  if(mode==='half')left.property('ADBE Transform Group').property('ADBE Opacity').setValue(100);
  if(mode==='edge')left.property('ADBE Mask Parade').property(1).maskMode=MaskMode.NONE;
  if(mode==='ramp'){f=left.property('ADBE Effect Parade');f.property(2).remove();f.property(1).remove();}
  left.selected=false;ok(c.numLayers===1&&left.id===x.ids.plate,'wrong source after removal');
  result.closed=true;return result;
 }
 if(x.op==='prismReopen'){
  ok(target&&p.file&&p.file.fsName===trial.fsName,'reopen restricted to live test copy');
  p.save();ok(!p.dirty&&trial.exists,'save failure');close();open(trial);
  var reopened=comp(x.ids.shot,' shot');reopened.openInViewer();
  if(!eq(reopened.time,F*fd))reopened.time=F*fd;
  return {doc:doc(),before:result.epoch,target:x.target};
 }
 function carrier(render){
  if(!x.transfer)return render();
  var kind=x.transfer,side=x.location,role=info[side],ops=[],u,vrSlot=0;
  ok(pair.plain&&pair.pack&&target&&!x.bypass&&(side==='side'||side==='post')&&role&&role.vr&&
    /^(color|keep|unit|swap|encoded|again)$/.test(kind),'unknown channel transfer');
  var input=find(out,role.id),root='ADBE Effect Parade',group=input.property(root),before=group.numProperties,identity=String(input.comment);
  var component=side==='side'?2:3,maskChannel=component+1,other=side==='side'?'post':'side';
  ok(!info[other]||!info[other].vr,'expected only one active VR effect');
  for(u=1;u<=before;u++)if(group.property(u).matchName==='Mettle SkyBox Chromatic Aberrat'){
   ok(!vrSlot&&group.property(u).enabled,'ambiguous VR');vrSlot=u;
  }
  ok(vrSlot>0&&input.adjustmentLayer&&input.source.id===role.source&&!input.locked,'unavailable adjustment');
  var unshifted=group.property(vrSlot).property('Mettle SkyBox Chromatic Aberrat-000'+(component+3)).valueAtTime(x.frame/30,false);
  ok(Math.abs(unshifted)<.00001,'expected an unshifted component');
  function insert(match,index){
   var fx=input.property(root),code=x.tag+' transfer '+side+' '+ops.length,created;
   ok(fx.canAddProperty(match),'unsupported transfer effect '+match);
   created=fx.addProperty(match);created.name=code;ops.push({tag:code,match:match});
   if(created.propertyIndex!==index)created.moveTo(index);
   created=input.property(root).property(index);
   ok(created.name===code&&created.matchName===match,'could not order test operation');
   return created;
  }
  function set(z,n,v){
   var a=z.property(z.matchName+'-'+('0000'+n).slice(-4));ok(a,'unknown channel selector');a.setValue(v);
   ok(Number(a.value)===v,'wrong channel selector value');
  }
  var first,decode,recover,slot=vrSlot+1,answer;
  try{
   if(kind!=='color'&&kind!=='again'){
    first=insert('ADBE Shift Channels',vrSlot);
    // Component indices in Shift Channels are A/R/G/B = 1/2/3/4.
    set(first,maskChannel,1);
    set(first,1,kind==='keep'?1:(kind==='swap'?maskChannel:9));
    slot++;
    decode=insert('ADBE Shift Channels',slot++);
    set(decode,1,maskChannel);
   }
   if(kind!=='encoded'&&kind!=='again'){
    recover=insert('ADBE Set Channels',slot);
    set(recover,component*2-1,input.index);set(recover,component*2,component);set(recover,9,0);
   }
   answer=render();
  }finally{
   for(u=ops.length-1;u>=0;u--){
    var fx2=input.property(root),j0,chosen=null;
    ok(input.id===role.id&&input.source.id===role.source&&input.comment===identity,'source identity changed');
    for(j0=1;j0<=fx2.numProperties;j0++)if(fx2.property(j0).name===ops[u].tag){
     ok(!chosen&&fx2.property(j0).matchName===ops[u].match,'unrecognized transfer effect');chosen=fx2.property(j0);
    }
    ok(chosen,'temporary operation not found');chosen.remove();
   }
   var tail=input.property(root);
   ok(tail.numProperties===before&&tail.property(vrSlot).matchName==='Mettle SkyBox Chromatic Aberrat'&&tail.property(vrSlot).enabled,
    'transfer stack not restored');
  }
  result.transfer={kind:kind,role:side,layer:input.id,source:input.source.id,slot:vrSlot,component:component,program:ops,restored:true};
  return answer;
 }
 if(x.op==='prismPoint'){
  ok(x.frame===18&&p.bitsPerChannel===32&&x.points.length===2&&x.points[0]===240&&x.points[1]===336,'wrong sample');
  result.spots=carrier(sample);return result;
 }
 ok(x.op==='prismPhoto'&&(x.frame===15||x.frame===17||x.frame===18||x.frame===20),'unexpected sample operation');
 var file=new File(x.output),folder=new Folder(x.proof);
 ok(folder.exists&&file.parent.fsName===folder.fsName&&!file.exists&&/^[a-z0-9_-]+\.png$/.test(file.name),'unsafe destination');
 var backup=target?String(target.comment):null,muted=0;
 try{
  if(x.bypass){
   ok(target&&gates.length,'not an active comparison');
   for(i=0;i<gates.length;i++){gates[i].enabled=false;muted++;}
  }
  carrier(function(){c.saveFrameToPng(x.frame*fd,file);});
 }finally{
  for(i=0;i<muted;i++)gates[i].enabled=true;
  for(i=0;i<gates.length;i++)ok(gates[i].enabled,'temporary bypass did not reset');
 }
 ok(!target||String(target.comment)===backup,'metadata changed');
 result.output=file.fsName;result.bytes=file.length;result.frame=x.frame;result.bypassed=muted;result.restored=true;
 return result;
}
function pairSource(x,stem){
 const at='guard();',pos=stem.indexOf(at);
 A.ok(pos>=0&&pos===stem.lastIndexOf(at));
 if(x.op==='prismJoin'){
  A.ok(!x.prismPair&&!x.target&&['half','edge','ramp'].includes(x.surface));
  const branch="if(x.op==='frame')result=frame();";
  A.equal(stem.split(branch).length,2);
  return stem.replace(branch,()=>"if(x.op==='prismJoin')result=("+openPair.toString()+')(x,c,plate,chart);else '+branch);
 }
 A.ok(x.prismPair&&['check','restore','status','prismPhoto','prismPoint','prismEnd','prismReopen'].includes(x.op));
 const before="c=comp(ids.shot,' shot');chart=comp(ids.chart,' chart');view=comp(ids.view,' meter');probe=view.layer(1);";
 const call='result=('+livePair.toString()+')(x,g,p,c,chart,view,sample,open,close,trial,doc,comp);';
 return stem.slice(0,pos)+before+call+'return J.stringify({ok:true,data:result});'+stem.slice(pos+at.length);
}
// A differential for the posterizer's *own* compositing opacity. Operate
// only on the disposable live card, restore the expression and exact stack
// before returning from each sample, and verify the native ID throughout.
function motionOptions(group){
 return {group,depths:group==='prism-crt-motion8'?[8]:[32,16,8],frames:[15,17,18,20],profiles:[
  {name:'neutral',values:{amount:0,displacement:0,rgbSplit:54,posterize:35},frames:[18]},
  {name:'partial',values:{amount:35,displacement:0,rgbSplit:54,posterize:35}},
  {name:'full',values:{amount:100,displacement:0,rgbSplit:54,posterize:35}},
  {name:'vr',values:{amount:100,displacement:0,rgbSplit:54,posterize:0},frames:[18]},
  {name:'poster',values:{amount:100,displacement:0,rgbSplit:0,posterize:35},frames:[18]},
  {name:'geometry',values:{amount:100,displacement:45,rgbSplit:0,posterize:0},frames:[17,18],single:true},
  {name:'mixed',values:{amount:100,displacement:45,rgbSplit:54,posterize:35},frames:[17,18]},
  {name:'again',values:{amount:100,displacement:0,rgbSplit:54,posterize:35},frames:[18],single:true}
 ]};
}
function motionCrtShots(plan){
 const out=[];
 for(const bits of plan.depths){
  function add(name,values,frames,methods){
   for(const frame of frames)for(const mode of name==='full'&&frame===18||name==='raw'&&frame===18?['edge','half','opaque','clear']:['edge','half'])
    for(const strategy of methods)out.push({bits,name,frame,mode,strategy,values,key:['crt',bits,name,frame,mode,strategy].join('-')});
  }
  add('raw',null,plan.frames,['raw']);
  for(const p of plan.profiles)add(p.name,p.values,p.frames||plan.frames,p.single?['stock']:['stock','self']);
  add('removed',null,[18],['raw']);
 }
 return out;
}
function motionFlags(s,delta,reference){
 const result=[],unit=s.bits===8?1/255:2/65535;
 if(s.name!=='geometry'&&reference.worst>unit+.0000001)result.push(s.name==='mixed'?'偏离原几何位移的透明度':'透明度变化');
 if(s.mode==='clear'&&delta.max!==0)result.push('全透明输入变厚');
 if(s.mode==='opaque'&&delta.solidLoss)result.push('不透明输入漏底');
 if(s.name==='neutral'&&(delta.different||delta.rgbMAE8))result.push('强度归零仍有变化');
 return result;
}
function motionSource(x,stem){
 A.ok([8,16,32].includes(x.beforeBits));A.ok([15,17,18,20].includes(x.frame));
 A.ok(['half','edge','clear','opaque'].includes(x.mode));A.ok(x.target&&x.target.type==='gl-crt-phosphor');
 A.ok(['stock','self'].includes(x.strategy));A.ok(x.values&&x.values.posterize===x.poster);
 const branch="if(x.op==='frame')result=frame();";A.equal(stem.split(branch).length,2);
 return stem.replace(branch,()=>"if(x.op==='prismMotion')result=("+crtTrial.toString()+')(x,g,target,m,frame);else '+branch);
}
async function runMotion(api){
 const {env,plan,report,invoke,command,check,record,flag,delay}=api,type='gl-crt-phosphor';
 let previous='',live,targetId;
 const base={},geometry={},stock={};
 async function read(){
  const r=await command('read',{targetId});A.equal(r.instanceUid,env.target.uid);A.ok(r.sig&&r.mode==='fx');return r;
 }
 for(const spec of motionCrtShots(plan)){
  const {name,bits,frame,mode,strategy,values,key}=spec,index=bits+'-'+frame+'-'+mode;
  if(bits!==env.beforeBits){
   A.ok(!env.target);const r=await invoke('depth',{bits});A.equal(r.epoch,env.epoch);A.equal(r.bpc,bits);
   env.beforeBits=bits;await check();
  }
  if(name!==previous){
   if(name==='neutral'){
    const created=await command('stack',{atCti:true,scope:'full',frames:12,fx:type,params:{amount:100,peak:50,sustain:0},expect:{projectKey:env.epoch,time:18/30}});
    targetId=created.targetId;A.ok(targetId&&created.instanceUid&&created.fx===type);
    env.target={id:targetId,type,uid:created.instanceUid,first:12,last:23,amount:100};await check();live=await read();
   }else if(env.target){
    const state=await read();A.equal(live.sig,state.sig);A.deepEqual(live.params,state.params);
   }
   if(name==='removed'){
    const removed=await command('remove',{targetId,expectSig:live.sig});A.ok(removed.removed);env.target=null;await check();
   }else if(values){
    const changes=Object.fromEntries(Object.entries(values).filter(([k,v])=>live.params[k]!==v));
    A.ok(Object.keys(changes).length);
    const ack=await command('update',{targetId,expectSig:live.sig,params:changes});
    A.equal(ack.instanceUid,env.target.uid);env.target.amount=values.amount;live=await read();
    for(const [k,v] of Object.entries(values))A.equal(live.params[k],v);
    await check();
   }
   previous=name;
  }
  const output=child(api.loc.proof,key+'.png');A.ok(!fs.existsSync(output));
  const r=values?await invoke('prismMotion',{strategy,poster:values.posterize,values,frame,mode,output}):{frame:await invoke('frame',{frame,mode,output})};
  const ack=r.frame;A.equal(ack.comp,env.ids.shot);A.equal(ack.epoch,env.epoch);A.equal(ack.bpc,bits);A.equal(ack.frame,frame);A.equal(ack.mode,mode);
  A.deepEqual(ack.target,env.target);A.equal(path.resolve(ack.output).toLowerCase(),path.resolve(output).toLowerCase());
  if(values){A.ok(r.restored);A.equal(r.strategy,strategy);A.equal(r.poster,values.posterize);}
  const {image,summary}=await stableFile(output,delay);summary.bytesAtReply=ack.bytes;report.frames++;
  if(name==='raw'){metric.baseline(mode,frame,summary,bits);base[index]=image;}
  if(name==='geometry')geometry[index]=image;
  if(name==='full'&&strategy==='stock')stock[index]=image;
  const delta=metric.compare(base[index],image),reference=name==='mixed'?metric.compare(geometry[index],image):delta;
  if(name==='again'){const equality=metric.compare(stock[index],image);A.equal(equality.different+equality.rgbMAE8,0);}
  if(name==='removed')A.equal(delta.different+delta.rgbMAE8,0);
  for(const why of motionFlags(spec,delta,reference))flag(key,why);
  const row={...spec,summary,delta,reference,receipt:r};report.items.push(row);record('sample-'+key,row);
  if(name==='removed')console.log('prism-crt-motion',bits,report.frames,report.issues.length);
 }
}
function crtTrial(x,g,l,m,frame){
 function ok(q,e){if(!q)throw Error(e);}
 var pg='ADBE Effect Parade',fx=l.property(pg),n=fx.numProperties,initial=String(l.comment),index=0,t=x.frame/30;
 var motion=x.op==='prismMotion',depth=app.project.bitsPerChannel,backend=m.heritageBackend;
 ok(x.beforeBits===depth&&x.target&&l.id===x.target.id&&x.target.uid===m.uid&&m.type==='gl-crt-phosphor'&&
  l.adjustmentLayer&&l.enabled&&!l.locked&&/^(chromatic|channel)\/(76|36|38|33)$/.test(backend),'not the isolated CRT card');
 ok(depth===16?/\/(76|36)$/.test(backend):(motion&&(depth===8?/\/33$/.test(backend):depth===32&&/\/38$/.test(backend))),'wrong CRT graph for this depth');
 if(motion){
  ok((x.frame===15||x.frame===17||x.frame===18||x.frame===20)&&(x.strategy==='stock'||x.strategy==='self'),'unknown CRT movement test');
  var params=g.DoveStack.params(l),keys=['amount','posterize','displacement','rgbSplit'];
  for(var a=0;a<keys.length;a++)ok(params[keys[a]]===x.values[keys[a]],'unverified value '+keys[a]);
 }else ok(x.frame===18&&depth===16,'expected 16 bit peak');
 ok(g.DoveStack.params(l).posterize===x.poster,'wrong quantization setting');
 ok(/^(stock|free|grid|self|again)$/.test(x.strategy),'unrecognized test');
 var i,z,pp,old,snap,quantized,stem='100*Math.round(16384*',end=')/16384;',marker=x.tag+' temporary alpha',added=null;
 for(i=1;i<=n;i++)if(fx.property(i).matchName==='ADBE Posterize'){
  ok(!index,'duplicate posterizer');index=i;
 }
 function mix(){
  var f=l.property(pg).property(index);ok(f&&f.matchName==='ADBE Posterize'&&f.enabled,'missing posterizer');
  return f.property('ADBE Effect Built In Params').property('ADBE Effect Mask Opacity');
 }
 ok(index&&n>index,'invalid CRT order');pp=mix();
 ok(pp.expressionEnabled&&!pp.expressionError&&!pp.numKeys,'wrong mix');
 old=String(pp.expression);snap=pp.valueAtTime(t,false);quantized=old.indexOf(stem)===0&&old.slice(-end.length)===end;
 ok(quantized||old.indexOf('Math.min(100,Math.max(0,100*(')===0,'unknown card formula');
 var code=quantized?('100*'+old.slice(stem.length,old.length-end.length)+';'):old;
 var result={before:snap,formula:old,backend:m.heritageBackend,count:n,index:index,strategy:x.strategy,poster:x.poster};
 if(motion)result.opacity=l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime(t,false);
 try{
  if(x.strategy==='free'||x.strategy==='self'||x.strategy==='grid'){
   pp.expression=code;ok(pp.expressionEnabled&&!pp.expressionError,'unsupported unrounded alpha');
   var weight=pp.valueAtTime(t,false);
   ok(Math.abs(weight-snap)<.004,'free alpha outside 16-bit rounding interval');
   if(x.strategy==='grid')pp.expression=String(100*Math.round(weight*256/100)/256)+';';
  }
  result.actual=pp.valueAtTime(t,false);
  if(x.strategy==='self'){
   ok(fx.canAddProperty('ADBE Set Channels'),'missing channel selector');
   added=fx.addProperty('ADBE Set Channels');added.name=marker;
   added.property('ADBE Set Channels-0007').setValue(l.index);
   added.property('ADBE Set Channels-0008').setValue(4);
   added.property('ADBE Set Channels-0009').setValue(0);
  }
  result.frame=frame();
 }finally{
  if(added){
   fx=l.property(pg);z=fx.property(n+1);
   ok(fx.numProperties===n+1&&z.name===marker&&z.matchName==='ADBE Set Channels','unexpected extra effect');z.remove();
  }
  pp=mix();if(String(pp.expression)!==old)pp.expression=old;
  ok(pp.expressionEnabled&&!pp.expressionError&&String(pp.expression)===old&&pp.valueAtTime(t,false)===snap&&
   l.property(pg).numProperties===n&&String(l.comment)===initial,'CRT controls not restored');
  result.restored=true;
 }
 return result;
}
function crtSource(x,stem){
 A.equal(x.frame,18);A.equal(x.beforeBits,16);A.ok(x.mode==='edge'||x.mode==='half');
 if(x.mode==='half'){
  A.ok([5,12.5,25,33.33,50,62.5,90].includes(x.cover));
  const token="x.mode==='half'?50";A.equal(stem.split(token).length,3);
  stem=stem.split(token).join("x.mode==='half'?x.cover");
  const read="eq(alpha.value,x.mode==='half'?x.cover:(x.mode==='clear'?0:100))";
  A.equal(stem.split(read).length,2);stem=stem.replace(read,()=>"(("+read+")||alpha.value==="+Math.fround(x.cover)+")");
 }
 if(!x.target){
  A.ok(['raw','removed'].includes(x.strategy));
  return stem.replace("if(x.op==='frame')result=frame();",()=>"if(x.op==='prismCrt')result={frame:frame(),restored:true};else if(x.op==='frame')result=frame();");
 }
 const branch="if(x.op==='frame')result=frame();";A.equal(stem.split(branch).length,2);
 return stem.replace(branch,()=>"if(x.op==='prismCrt')result=("+crtTrial.toString()+')(x,g,target,m,frame);else '+branch);
}
async function runCrt(api){
 const {env,plan,report,invoke,command,check,record,flag,delay}=api,bits=16;
 const page=await invoke('depth',{bits});A.equal(page.epoch,env.epoch);A.equal(page.bpc,bits);env.beforeBits=bits;await check();
 const refs={},active={};
 async function photo(strategy,poster,cover){
  const mode=cover==='edge'?'edge':'half',key='crt-'+poster+'-'+strategy+'-'+String(cover).replace('.','d');
  const output=child(api.loc.proof,key+'.png');A.ok(!fs.existsSync(output));
  const r=await invoke('prismCrt',{frame:18,output,strategy,poster,cover,mode});
  A.equal(r.restored,true);A.equal(r.frame.frame,18);A.equal(r.frame.bpc,16);A.equal(r.frame.epoch,env.epoch);
  A.equal(r.frame.mode,mode);A.deepEqual(r.frame.target,env.target);A.equal(r.frame.comp,env.ids.shot);
  A.equal(path.resolve(r.frame.output).toLowerCase(),path.resolve(output).toLowerCase());
  const {image,summary}=await stableFile(output,delay);summary.bytesAtReply=r.frame.bytes;report.frames++;
  if(strategy==='raw'){
   if(mode==='edge')metric.baseline(mode,18,summary,16);
   else A.ok(Math.abs(cover/100-summary.samples[144][3])<.0001);
   refs[cover]=image;
  }
  if(strategy==='stock')active[cover]=image;
  const delta=metric.compare(refs[cover],image),reference=poster>=0?metric.compare(active[cover],image):null;
  if(strategy==='again')A.deepEqual(reference.different+reference.rgbMAE8,0);
  if(strategy==='removed')A.deepEqual(delta.different+delta.rgbMAE8,0);
  if(delta.overOneCode)flag(key,'透明度变化');
  const row={key,mode,poster,cover,strategy,summary,delta,reference,receipt:r};
  record('sample-'+key,row);report.items.push(row);
 }
 for(const cover of plan.cover)await photo('raw',-1,cover);
 const type='gl-crt-phosphor',amount=100;
 const created=await command('stack',{atCti:true,scope:'full',frames:12,fx:type,params:{amount,peak:50,sustain:0},expect:{projectKey:env.epoch,time:18/30}});
 const targetId=created.targetId;A.ok(targetId&&created.instanceUid&&created.fx===type);
 env.target={id:targetId,type,uid:created.instanceUid,first:12,last:23,amount};
 const state=async()=>{const r=await command('read',{targetId});A.equal(r.instanceUid,created.instanceUid);A.ok(r.sig&&r.mode==='fx');return r;};
 const first=await check();A.equal(first.params.posterize,35);
 for(const poster of plan.precision){
  const previous=await state();
  if(previous.params.posterize!==poster){
   const q=await command('update',{targetId,expectSig:previous.sig,params:{posterize:poster}});A.equal(q.params.posterize,poster);
  }
  const before=await state();A.equal(before.params.posterize,poster);
  for(const method of plan.methods)for(const cover of method==='again'?['edge']:plan.cover)await photo(method,poster,cover);
  await check();const after=await state();A.equal(after.sig,before.sig);A.deepEqual(after.params,before.params);
  console.log('prism-crt',poster,report.frames,report.issues.length);
 }
 const live=await state();const restored=await command('update',{targetId,expectSig:live.sig,params:{posterize:35}});
 A.equal(restored.params.posterize,35);const clean=await state();
 const removed=await command('remove',{targetId,expectSig:clean.sig});A.ok(removed.removed);env.target=null;await check();
 await photo('removed',-1,'edge');
}
function source(x){
 if(/^prismSplit(?:Native|Layers|Toggle|End|Read)?$/.test(x.op))return require('./legacy-chart-prism-split.cjs').source(x,bpc.source(x));
 if(x.op==='prismFinish'||x.op==='prismFinishEnd')return require('./legacy-chart-prism-finish.cjs').source(x,bpc.source(x));
 let stem=bpc.source(x);
 if(x.op==='prismDelta'||x.op==='prismDeltaEnd')return require('./legacy-chart-prism-delta.cjs').source(x,stem);
 if(x.op==='prism'&&x.fov)return require('./legacy-chart-prism-fov.cjs').source(x,stem);
 if(x.op==='prismMotion')return motionSource(x,stem);
 if(x.op==='prismCrt')return crtSource(x,stem);
 if(x.op==='prismJoin'||x.prismPair)return pairSource(x,stem);
 if(x.op!=='prism')return stem;
 const branch="if(x.op==='frame')result=frame();";A.equal(stem.split(branch).length,2);
 A.ok(methods.includes(x.method)||channels.includes(x.method)||optical.includes(x.method)||edges.includes(x.method));
 A.ok(['image','float','native','edgefloat'].includes(x.query));
 if(x.query==='edgefloat'){
  A.equal(x.mode,'edge');A.deepEqual(x.points,[42,43]);A.equal(x.beforeBits,32);
  const marks='u===48||u===144||u===240||u===336';A.equal(stem.split(marks).length,2);
  stem=stem.replace(marks,'u===42||u===43');
 }
 A.equal(x.target,null);A.equal(x.frame,18);
 return stem.replace(branch,()=>"if(x.op==='prism')result=("+experiment.toString()+')(x,g,c,plate,chart,sample,frame,guard);else '+branch);
}
function measure(raw,image){
 const width=384,top=image.depth===16?65535:255;
 const delta=metric.compare(raw,image);
 function pixel(pic,x,y,j){
  return j===3&&pic.channels===3?1:pic.data[(width*y+x)*pic.channels+j]/top;
 }
 function diff(x0,x1){
  const rgb=[0,0,0];let count=0;
  for(let y=4;y<188;y++)for(let x=x0;x<x1;x++,count++)for(let j=0;j<3;j++)
   rgb[j]+=Math.abs(pixel(image,x,y,j)-pixel(raw,x,y,j));
  return rgb.map(v=>+(v*255/count).toFixed(6));
 }
 return {delta,shadow:diff(32,82),grey:diff(118,161),highlight:diff(220,271),edge:diff(101,107),signed:diff(307,368)};
}
function transfers(plan,step,bypass){
 if(bypass)return [{mute:false},{mute:true}];
 if(plan.pack&&['side','post'].includes(step))return [{mute:false},...plan.pack.map(transfer=>({mute:false,transfer}))];
 return [{mute:false}];
}
function colorCheck(neutral,original,now,step){
 A.equal(now.depth,neutral.depth);A.equal(now.depth,original.depth);
 const max=now.depth===8?255:65535,carrier=step==='side'?1:2;
 let n=0,drift=0,same=0,loss=0,changed=0,worst=0,others=0,total=0,count=0;
 for(let y=0;y<192;y++)for(let x=0;x<384;x++){
  const p=y*384+x,a=p*neutral.channels,b=p*original.channels,c=p*now.channels;
  const ta=neutral.channels===3?max:neutral.data[a+3],tb=original.channels===3?max:original.data[b+3],tc=now.channels===3?max:now.data[c+3];
  if(ta===tc)same++;
  if(ta===max&&tc!==max)loss++;
  if(ta!==max||tb!==max||tc!==max)continue;
  n++;
  const v=Math.abs(now.data[c+carrier]-neutral.data[a+carrier]);
  drift+=v;worst=Math.max(worst,v);if(v>(max===255?1:2))changed++;
  for(let i=0;i<3;i++){
   const diff=Math.abs(now.data[c+i]-original.data[b+i]);total+=diff;
   if(i!==carrier){others+=diff;count++;}
  }
 }
 const convert=(v,n)=>n?+(v*255/(n*max)).toFixed(8):null;
 return {channel:carrier===1?'G':'B',neutralCount:n,alphaMatching:same,opaqueLoss:loss,
  carrierChanged:changed,carrierWorst:worst,carrierMAE8:convert(drift,n),otherMAE8:convert(others,count),stockMAE8:convert(total,n*3)};
}
function liveSteps(plan){
 const center=[18],wide=plan.frames;
 return [
  ['raw',null,wide],['neutral',{},wide],['side',{rgb:75},wide,!plan.plain],['post',{rgb:0,lensCA:85},wide,!plan.plain],
  ['both',{rgb:75},wide,!plan.plain],['reopen',{},center],['off',{master:0},center],['restore',{master:100},center],
  ['zero',{rgb:0,lensCA:0},center],['removed',null,center]
 ];
}
function liveFlags(row){
 const unit=(row.image.pngDepth===16?2/65535:1/255)+1e-7,flags=[];
 if(row.delta.worst>unit)flags.push('输入透明度变化');
 if(row.reference?.worst>unit)flags.push('相对中性档透明度变化');
 if(!row.bypass&&row.frame===18&&['side','post','both'].includes(row.step)&&!(row.reference?.rgbMAE8>0))flags.push('成品档位无颜色变化');
 if(row.equalTo&&row.image.sha!==row.equalTo)flags.push('参考画面不一致');
 if(row.transfer&&row.colors?.carrierChanged)flags.push('原位颜色通道变化');
 if(row.floatReference){
  for(const name of ['high','negative']){
   const a=row.floatReference[name],b=row.points[name];
   if(name==='high'&&a[0]>1&&b[0]<=1)flags.push('超白被截断');
   if(name==='negative'&&a[0]<-.001&&b[0]>=-.001)flags.push('负值被截断');
  }
 }
 return flags;
}
async function runLive(api){
 const {waitShot}=require('./legacy-chart-gradient.cjs');
 const {env,plan,report,invoke,command,check,record,flag,delay}=api;
 const id='match',preset={id,name:'物体匹配'};
 const params={peak:50,durationFrames:12,master:100,guideMode:0,wipeAngle:0,softness:12,match:0,
  matchAX:50,matchAY:50,matchBX:50,matchBY:50,matchScale:100,flow:0,blur:0,sliceShift:0,wriggle:0,
  rgb:0,lensCA:0,finishHighlights:0,shakeOn:0,reveal:0,glow:0,bloom:0,flash:0,edgeGlow:0,leak:0,silkStrength:0};
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){
   const r=await invoke('depth',{bits});A.equal(r.epoch,env.epoch);A.equal(r.bpc,bits);env.beforeBits=bits;
  }
  await check();
  for(const mode of plan.modes){
   const prefix='b'+bits+'-'+mode+'-',base={},ref={},hashes={};
   let target,state,rawFloat=null;
   const pair=await invoke('prismJoin',plan.pack?{surface:mode,plain:true,pack:true}:(plan.plain?{surface:mode,plain:true}:{surface:mode}));
   A.equal(pair.shot,env.ids.shot);A.equal(pair.left,env.ids.plate);A.notEqual(pair.right,pair.left);
   A.equal(pair.depth,bits);A.equal(pair.mode,mode);env.prismPair=pair;await check();
   async function read(){
    const s=await command('read',{targetId:target.id});
    A.equal(s.instanceUid,target.uid);A.equal(s.preset,id);A.equal(s.engine,'live');A.equal(s.state,'ready');
    A.ok(s.active&&s.sig);return s;
   }
   async function create(){
    const started=await command('prepare',{params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,
     picture:'stills',directLight:false,expect:{projectKey:env.epoch,time:18/30,dt:1/30}});
    A.equal(started.done,false);const prep=started.data;A.ok(prep.job?.id);let made;
    try{
     A.equal(prep.aId,pair.left);A.equal(prep.bId,pair.right);A.equal(Math.round(prep.cut*30),18);
     const job=await api.waitShot({...prep,gradientAnalysis:false},waitShot);
     A.equal(job.written,prep.job.last-prep.job.first+1);A.ok(!job.analysis);
     A.equal(job.shot.job,prep.job.id);A.equal(job.shot.a,pair.left);A.equal(job.shot.b,pair.right);A.deepEqual(job.shot.window,prep.window);
     made=await command('build',{job:prep.job.id,params,preset,rustShot:job.shot,depth:false});
    }catch(error){
     if(!api.held())try{await api.cancelJob(prep.job.id);}catch(cancel){throw Error(error.message+'。取消回执 '+cancel.message);}
     throw error;
    }
    A.ok(made.instanceUid&&made.targetId);target=env.target={mode:'bridge',id:made.targetId,uid:made.instanceUid,type:id};
    state=await read();A.equal(state.params.rgb,0);A.equal(state.params.lensCA,0);
   }
   for(const [step,changes,frames,bypass] of liveSteps(plan)){
    if(step==='neutral')await create();
    else if(step==='removed'){
     state=await read();const removed=await command('remove',{targetId:target.id,expectSig:state.sig});
     A.ok(removed.removed);target=env.target=null;state=null;
    }else if(step==='reopen'){
     const q=await invoke('prismReopen');
     A.equal(q.before,env.epoch);A.equal(q.doc.id,pair.shot);A.ok(q.doc.epoch&&q.doc.epoch!==env.epoch);
     A.equal(q.doc.session,env.session);A.equal(q.doc.content,env.content);A.equal(q.doc.bpc,bits);
     env.epoch=q.doc.epoch;state=await read();A.equal(state.params.rgb,75);A.equal(state.params.lensCA,85);
    }else if(changes){
     state=await read();
     const ack=await command('update',{targetId:target.id,expectSig:state.sig,preset,params:changes});
     A.equal(ack.instanceUid,target.uid);state=await read();
     for(const [key,v] of Object.entries(changes)){A.equal(ack.params[key],v);A.equal(state.params[key],v);}
    }
    const q=await check();
    if(step==='neutral'&&!plan.plain){A.equal(q.info.side,null);A.equal(q.info.post,null);}
    if(target&&plan.plain){
     A.equal(!!q.info.side?.vr,!!state.params.rgb,'native side '+step);
     A.equal(!!q.info.post?.vr,!!state.params.lensCA,'native lens '+step);
     for(const p of [q.info.side,q.info.post])if(p){A.equal(p.gate,null);A.ok(p.properties.length>=7);}
    }else if(target){
     A.equal(!!q.info.side?.enabled,!!state.params.rgb,'side gate '+step);
     A.equal(!!q.info.post?.enabled,!!state.params.lensCA,'lens gate '+step);
    }
    let points=null;
    if(bits===32&&mode!=='ramp'){
     const stamp=randomUUID().replace(/-/g,'').slice(0,12),pos=[240,336];
     const v=await invoke('prismPoint',{stamp,points:pos,frame:18});
     A.equal(v.epoch,env.epoch);A.deepEqual(v.info,q.info);
     const spot=metric.parseFloatPoints(v.spots,stamp,pos);A.ok(spot.valid,spot.error);points=spot.spots;
     if(step==='raw'){rawFloat=points;A.ok(points.high[0]>1&&points.negative[0]<0);}
    }
    const plain={};
    for(const f of frames)for(const {mute,transfer} of transfers(plan,step,bypass)){
     const key=prefix+step+'-'+f+(mute?'-bypass':'')+(transfer?'-'+transfer:''),output=child(api.loc.proof,key+'.png');A.ok(!fs.existsSync(output));
     const lab=transfer?{transfer,location:step}:{};
     let localPoints=points,verification=null;
     if(transfer&&f===18&&bits===32){
      const stamp=randomUUID().replace(/-/g,'').slice(0,12),pos=[240,336];
      const v=await invoke('prismPoint',{stamp,points:pos,frame:18,...lab});
      A.equal(v.epoch,env.epoch);A.deepEqual(v.info,q.info);A.ok(v.transfer.restored);verification=v.transfer;
      const spot=metric.parseFloatPoints(v.spots,stamp,pos);A.ok(spot.valid,spot.error);localPoints=spot.spots;
     }
     const r=await invoke('prismPhoto',{frame:f,output,bypass:mute,...lab});
     A.equal(r.epoch,env.epoch);A.equal(r.bits,bits);A.equal(r.frame,f);A.ok(r.restored);A.deepEqual(r.target,target||null);
     A.equal(path.resolve(r.output).toLowerCase(),path.resolve(output).toLowerCase());A.deepEqual(r.info,q.info);
     A.equal(r.bypassed,mute?(step==='both'?2:1):0);
     const {image,summary}=await stableFile(output,delay);summary.bytesAtReply=r.bytes;report.frames++;
     if(step==='raw'){
      if(mode==='ramp')rampBaseline(summary);else metric.baseline(mode,f,summary,bits);
      base[f]=image;
     }
     if(step==='neutral')ref[f]=image;
     const delta=metric.compare(base[f],image),reference=ref[f]?metric.compare(ref[f],image):null;
     const compare={removed:'raw',off:'raw',reopen:'both',restore:'both',zero:'neutral'}[step];
     const row={key,bits,mode,step,frame:f,bypass:mute,target:target||null,epoch:env.epoch,info:r.info,image:summary,delta,reference,
      points:f===18&&!mute?localPoints:null,floatReference:f===18&&!mute?rawFloat:null,equalTo:compare?hashes[compare]:null};
     if(transfer){
      A.ok(r.transfer.restored);A.equal(r.transfer.kind,transfer);A.equal(r.transfer.role,step);
      if(verification)A.deepEqual(verification,r.transfer);
      row.transfer=r.transfer;row.colors=colorCheck(ref[f],plain[f].image,image,step);
      if(transfer==='again'){row.equalTo=plain[f].sha;A.equal(row.equalTo,summary.sha);}
     }else if(plan.pack&&['side','post'].includes(step)){
      plain[f]={image,sha:summary.sha};row.colors=colorCheck(ref[f],image,image,step);
     }
     if(!mute&&!transfer&&f===18)hashes[step]=summary.sha;
     for(const why of liveFlags(row))flag(key,why);
     if(step==='removed')A.equal(summary.sha,hashes.raw);
     report.items.push(row);record('sample-'+key,row);
    }
    console.log('prism-live',prefix+step,report.frames,report.issues.length);
   }
   const closed=await invoke('prismEnd');A.ok(closed.closed);delete env.prismPair;await check();
  }
 }
}
async function run(api){
 if(/^prism-split(?:-native|-pilot|-points|-glint|-barrier|-layers|-toggle|-branch(?:-pilot)?)?$/.test(api.plan.group))return require('./legacy-chart-prism-split.cjs').run(api);
 if(/^prism-finish(?:-pilot)?$/.test(api.plan.group))return require('./legacy-chart-prism-finish.cjs').run(api);
 if(api.plan.group==='prism-delta')return require('./legacy-chart-prism-delta.cjs').run(api);
 if(api.plan.group==='prism-crt-motion'||api.plan.group==='prism-crt-motion8')return runMotion(api);
 if(api.plan.group==='prism-crt')return runCrt(api);
 if(api.plan.group==='prism-pack'||/^prism-(live|plain)(-pilot)?$/.test(api.plan.group))return runLive(api);
 const {env,report,plan,loc,invoke,record,check,delay,flag}=api;
 const frame=18,points=[240,336];
 async function call(method,mode,query,extra={}){
  const optics=plan.group==='prism-fov'?require('./legacy-chart-prism-fov.cjs').fields(method):{};
  const r=await invoke('prism',{method,mode,query,frame,...optics,...extra});
  A.equal(r.epoch,env.epoch);A.equal(r.restored,true);A.equal(r.method,method);A.equal(r.mode,mode);A.equal(r.query,query);
  A.equal(r.bits,env.beforeBits);A.ok(Array.isArray(r.chain));
  if(query!=='native'){
   const v=r.result;
   A.equal(v.epoch,env.epoch);A.equal(v.target,null);A.equal(v.comp,env.ids.shot);
   A.equal(v.bpc,env.beforeBits);A.equal(v.frame,frame);
  }
  return r;
 }
 const info=await call('stock','opaque','native',plan.group==='prism-native'?{optics:true}:{});
 report.effects=info.result;record('effects',report.effects);
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){
   const r=await invoke('depth',{bits});A.equal(r.epoch,env.epoch);A.equal(r.bpc,bits);env.beforeBits=bits;
  }
  await check();
  const sources={};let fs0;
  for(const method of plan.methods){
   const id='b'+bits+'-'+method,row={id,bits,method,images:[],floats:null,chain:null};
   if(bits===32){
    const stamp=randomUUID().replace(/-/g,'').slice(0,12);
    const native=await call(method,'opaque','float',{stamp,points});
    const parsed=metric.parseFloatPoints(native.result,stamp,points);A.ok(parsed.valid,parsed.error);
    const v=parsed.spots;row.floats=v;row.chain=native.chain;
    if(method==='raw'){
     fs0=v;A.ok(Math.abs(v.high[0]-3)<.005);A.ok(Math.abs(v.negative[0]+.25)<.005);
    }
    if(method==='again')A.deepEqual(v,fs0);
    if(v.high.some((a,k)=>k<3&&a<fs0.high[k]-.001))flag(id,'超白被削弱');
    if(v.negative.some((a,k)=>Math.abs(a-fs0.negative[k])>.0001))flag(id,'负值偏移');
    if(plan.group==='prism-edge'){
     const edgeStamp=randomUUID().replace(/-/g,'').slice(0,12);
     const measured=await call(method,'edge','edgefloat',{stamp:edgeStamp,points:[42,43]});
     A.deepEqual(measured.chain,row.chain);
     row.edgeFloat=readEdge(measured.result,edgeStamp);
    }
   }
   for(const mode of plan.modes){
    const output=child(loc.proof,id+'-'+mode+'.png');A.ok(!fs.existsSync(output));
    const r=await call(method,mode,'image',{output}),ack=r.result;
    A.equal(path.resolve(ack.output).toLowerCase(),path.resolve(output).toLowerCase());A.equal(ack.mode,mode);
    if(row.chain)A.deepEqual(r.chain,row.chain);else row.chain=r.chain;
    const {image,summary}=await stableFile(output,delay);report.frames++;
    summary.bytesAtReply=ack.bytes;
    if(method==='raw'){
     if(mode==='ramp')rampBaseline(summary);else metric.baseline(mode,frame,summary,bits);
     sources[mode]=image;
    }
    const proof=measure(sources[mode],image),unit=image.depth===16?2/65535:1/255;
    if(method==='again'){A.equal(proof.delta.different,0);A.ok(!proof.delta.rgbMAE8);}
    if(proof.delta.worst>unit+.0000001)flag(id+'/'+mode,'透明度漂移');
    if(method.startsWith('vr-')){
     if(mode==='opaque'&&!(proof.delta.rgbMAE8>.01))flag(id,'VR 色差不可见');
    }else if(mode==='opaque'&&!['raw','again','no-shift'].includes(method)&&proof.edge[method.endsWith('-blue')?2:0]<1)flag(id,'亮边未移动');
    row.images.push({mode,...summary,...proof});
   }
   await check();report.items.push(row);record(id,row);
   console.log('prism',id,row.floats?.negative?.[0],row.images.map(v=>v.delta.different));
  }
 }
}
function readEdge(v,stamp){
 A.equal(v.error,'');A.deepEqual(v.points,[42,43]);A.equal(v.bpc,32);
 const [tag,body]=v.text.split('|');A.equal(tag,stamp);const nums=body.split(',');
 A.equal(nums.length,8);A.ok(nums.every(x=>x.trim()&&Number.isFinite(+x)));
 return {x42:nums.slice(0,4).map(Number),x43:nums.slice(4).map(Number)};
}
function rampBaseline(summary){
 A.equal(summary.channels,4);
 for(const x of [48,144,240,336])A.ok(Math.abs(summary.samples[x][3]-x/384)<.012,'unexpected procedural alpha at '+x);
}
module.exports={options,source,experiment,measure,readEdge,rampBaseline,run,openPair,livePair,liveSteps,liveFlags,crtTrial,motionCrtShots,motionFlags,transfers,colorCheck};

