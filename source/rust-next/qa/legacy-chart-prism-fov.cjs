'use strict';
// The extra FOV values exist only on an isolated chart. The default control
// uses the same chromatic offsets as the registered lens and live effects.
const A=require('node:assert/strict');
const views=[[360,180],[350,170],[180,90],[120,60]];
const methods=['raw',...views.flatMap(([h])=>['rgb','lens'].map(q=>'vr-'+q+(h===360?'':'-fov'+h))),'vr-dual','again'];
function options(group){
 A.equal(group,'prism-fov');return {group,methods:methods.slice(),depths:[32],modes:['opaque','edge']};
}
function fields(method){
 A.ok(method==='stock'||methods.includes(method));
 const parts=method.split('-'),h=parts[2]?+parts[2].slice(3):360,view=views.find(v=>v[0]===h);
 A.ok(view);return {fov:{width:view[0],height:view[1],mode:parts[1]||method}};
}
function source(x,stem){
 A.equal(x.op,'prism');A.equal(x.beforeBits,32);A.equal(x.frame,18);A.equal(x.target,null);
 A.deepEqual(x.fov,fields(x.method).fov);A.ok(['opaque','edge'].includes(x.mode));
 A.ok(['image','float','native'].includes(x.query));A.equal(x.method==='stock',x.query==='native');
 if(x.query!=='image')A.equal(x.mode,'opaque');
 if(x.query==='float')A.deepEqual(x.points,[240,336]);
 const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
 return stem.replace(anchor,()=>"if(x.op==='prism')result=("+experiment.toString()+')(x,g,c,plate,chart,sample,frame,guard);else '+anchor);
}
function experiment(x,g,c,plate,chart,sample,frame,guard){
 function ok(v,k){if(!v)throw Error(k);}
 var profile=x.fov,tag=x.tag+' fov '+x.method,kind=profile.mode,trace=[],read=[],l,fx,id,result;
 var match='Mettle SkyBox Chromatic Aberrat';
 ok(!x.target&&app.project.bitsPerChannel===32&&x.beforeBits===32&&x.frame===18,'not a 32-bit survey');
 ok(c.id===x.ids.shot&&c.width===384&&c.height===192&&c.numLayers===1&&c.layer(1).id===x.ids.plate&&
  plate.id===x.ids.plate&&chart.id===x.ids.chart,'not an isolated chart');
 ok((profile.width===360&&profile.height===180)||(profile.width===350&&profile.height===170)||
  (profile.width===180&&profile.height===90)||(profile.width===120&&profile.height===60),'unknown field of view');
 function mixer(){
  var k='ADBE CHANNEL MIXER',s={id:k,props:[]},f,z,n,v;
  if(!fx.canAddProperty(k))return {details:[],registry:[]};
  f=fx.addProperty(k);ok(f.matchName===k,'cannot inspect channel mixer');
  for(n=1;n<=f.numProperties;n++){
   z=f.property(n);
   try{v=z.value;s.props.push([n,z.matchName,z.name,typeof v==='number'||typeof v==='boolean'?v:null,z.hasMin?z.minValue:null,z.hasMax?z.maxValue:null]);}
   catch(unavailable){s.props.push([n,z.matchName,z.name]);}
  }
  return {details:[s],registry:[k]};
 }
 function optic(lens){
  var v=fx.addProperty(match),actual=[],fields=[],dist=Math.sqrt(384*384+192*192)*.006*.85;
  ok(v.matchName===match,'unknown aberration effect');trace.push(match);
  function set(n,value){
   var p=v.property(match+'-'+('000'+n).slice(-4)),q;
   ok(p,'unknown field of view slot');p.setValue(value);q=p.value;
   if(typeof value==='number')ok(Math.abs(q-value)<.00001,'field of view changed');
   else ok(q.length===2&&q[0]===value[0]&&q[1]===value[1],'wrong optical center');
   actual.push(q);fields.push(n);
  }
  set(9,0);set(2,1);set(10,profile.width);set(11,profile.height);set(3,[192,96]);
  set(4,lens?2*dist:-8.25);set(5,lens?dist:0);set(6,lens?0:8.25);set(7,60);set(8,0);
  // A layout effect may update one axis when the other axis is written.
  for(var j=0;j<fields.length;j++){
   var value=v.property(match+'-'+('000'+fields[j]).slice(-4)).value;
   if(j===4)ok(value[0]===192&&value[1]===96,'center reset');
   else ok(Math.abs(value-actual[j])<.00001,'field reset after setup');
   actual[j]=value;
  }
  read.push(actual);
 }
 function take(){return x.query==='float'?sample():frame();}
 if(kind==='raw'||kind==='again')result=take();
 else{
  try{
   l=c.layers.add(chart);id=l.id;l.comment=tag;l.name=tag;l.adjustmentLayer=true;
   ok(c.numLayers===2&&id!==plate.id&&l.index===1&&l.enabled&&l.source.id===chart.id,'wrong calibration layer');
   fx=l.property('ADBE Effect Parade');ok(!fx.numProperties,'expected an empty layer');
   if(x.query==='native'){ok(kind==='stock','invalid registry query');result=mixer();}
   else{
    ok(kind==='rgb'||kind==='lens'||kind==='dual','unknown prism kind');
    l.blendingMode=BlendingMode.NORMAL;l.preserveTransparency=false;
    if(kind!=='lens')optic(false);
    if(kind!=='rgb')optic(true);
    result=take();
   }
  }finally{
   if(l){
    ok(l.id===id&&l.comment===tag&&l.containingComp.id===c.id&&l.source.id===chart.id&&c.layer(1).id===id,'lost tagged survey layer');
    l.remove();
   }
  }
 }
 guard();
 return {result:result,method:x.method,mode:x.mode,chain:trace,settings:read,restored:true,query:x.query,bits:32,epoch:g.DoveRustHost.epoch()};
}
function verify(request,response){
 const spec=fields(request.method).fov;A.deepEqual(request.fov,spec);
 const names=spec.mode==='dual'?['rgb','lens']:['rgb','lens'].includes(spec.mode)?[spec.mode]:[];
 A.equal(response.settings.length,names.length);
 A.deepEqual(response.chain,names.map(()=>'Mettle SkyBox Chromatic Aberrat'));
 const d=Math.hypot(384,192)*.006*.85;
 for(const [i,role] of names.entries()){
  const u=response.settings[i];A.equal(u.length,10);A.deepEqual(u.slice(0,5),[0,1,spec.width,spec.height,[192,96]]);
  const knobs=role==='rgb'?[-8.25,0,8.25,60,0]:[2*d,d,0,60,0];
  for(let j=0;j<5;j++)A.ok(Math.abs(u[j+5]-knobs[j])<.00001);
 }
}
module.exports={options,fields,source,experiment,verify};

