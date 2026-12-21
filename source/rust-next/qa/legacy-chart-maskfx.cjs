'use strict';
// Optional, operator-only differential. No standalone CEP or AE connection.
// Try one native effect mask reference on a private disposable overlay.
// Unsupported match names result in an inventory, never a guessed mutation.
const {A,fs,path,child}=require('./legacy-plan.cjs');
const {randomUUID}=require('node:crypto');
const native=require('./legacy-bpc-host.cjs'),pixel=require('./legacy-bpc-metric.cjs');
const {stableFile}=require('./legacy-chart-probe.cjs');
A.equal(typeof stableFile,'function');
function options(group){
 A.ok(['maskfx','maskfx-pilot','maskfx-add','maskfx-add-pilot'].includes(group));
 return {group,activeMask:group.includes('-add'),depths:group.endsWith('-pilot')?[32]:[32,16,8],cases:['crt','upper','lower'],modes:['opaque','half']};
}
function trial(x,l,render,sample){
 function ok(v,t){if(!v)throw Error(t);}
 ok(x.target&&x.target.type==='gl-signal-drop'&&l&&l.id===x.target.id&&l.adjustmentLayer&&l.enabled,'wrong test adjustment');
 ok(/^(crt|upper|lower)$/.test(x.effect)&&/^(observe|frame|sample)$/.test(x.query),'unsupported query');
 var tag=x.tag+' mask trial ',prefix=String.fromCharCode(24503,33433,32,183,32,30011,38754,32,183,32);
 var masks=l.property('ADBE Mask Parade'),fx=l.property('ADBE Effect Parade'),n=fx.numProperties;
 ok(masks.numProperties===0&&n>0&&n<100,'expected unmasked private chart');
 var before=[],i,j,q,report={effect:x.effect,supported:false,tree:[],restored:false},phase=x.effect==='upper'?32:144;
 function add(key){
  ok(fx.canAddProperty(key),'missing effect '+key);
  var e=fx.addProperty(key);e.name=tag+key;return e;
 }
 function set(e,k,v){
  var p=e.property(e.matchName+'-'+('0000'+k).slice(-4));
  ok(p&&!p.numKeys&&(!p.canSetExpression||!p.expression),'not a fresh native property');p.setValue(v);
 }
 function exposure(v){
  var e=add('ADBE Exposure2');set(e,1,1);set(e,22,1);set(e,3,v);set(e,4,0);return e;
 }
 function describe(g,depth){
  var r={id:g.matchName,slot:g.propertyIndex,children:[]},a;
  if(g.propertyType===PropertyType.PROPERTY){
   r.valueType=String(g.propertyValueType);
   if(g.propertyValueType===PropertyValueType.MASK_INDEX)r.maskIndex=g.value;
  }else if(depth>0){
   ok(g.numProperties<96,'unexpected number of native controls');
   for(a=1;a<=g.numProperties;a++)r.children.push(describe(g.property(a),depth-1));
  }
  return r;
 }
 function addMask(){
  var f=masks.addProperty('ADBE Mask Atom'),shape=new Shape(),pts=[],y;
  f.name=tag+'bands';f.maskMode=x.activeMask?MaskMode.ADD:MaskMode.NONE;
  if(x.effect==='crt'){
   // One simple closed shape with connecting segments outside the raster.
   // The contour contains no self intersections. One line per four rows.
   pts.push([-12,0]);
   for(y=0;y<192;y+=4)pts.push([-8,y],[392,y],[392,y+1],[-8,y+1]);
   pts.push([-12,189]);
  }else pts=[[-8,phase],[392,phase],[392,phase+24],[-8,phase+24]];
  shape.vertices=pts;shape.closed=true;f.property('ADBE Mask Shape').setValue(shape);
  ok(f.maskMode===(x.activeMask?MaskMode.ADD:MaskMode.NONE)&&f.propertyIndex===1,'incorrect mask mode');
  report.activeMask=!!x.activeMask;
  report.vertexCount=pts.length;
 }
 function bind(effect){
  var built=effect.property('ADBE Effect Built In Params'),parade=null,atom=null,ref=null,k,g,z;
  ok(built,'no compositing options');report.tree=describe(built,3);
  for(k=1;k<=built.numProperties;k++){
   g=built.property(k);if(g.matchName==='ADBE Effect Mask Parade')parade=g;
  }
  if(!parade){report.reason='missing native mask group';return;}
  var allowed=[];
  for(k=0;k<3;k++){
   z=['ADBE Effect Mask','ADBE Effect Mask Atom','ADBE Effect Mask Reference'][k];
   try{if(parade.canAddProperty(z))allowed.push(z);}catch(noAdd){}
  }
  report.allowed=allowed;
  if(allowed.length!==1){report.reason='no unambiguous mask slot';return;}
  atom=parade.addProperty(allowed[0]);report.after=describe(built,4);
  if(!atom){report.reason='missing native reference';return;}
  function search(a,depth){
   var z;
   if(a.propertyType===PropertyType.PROPERTY){
    if(a.propertyValueType===PropertyValueType.MASK_INDEX){
     ok(!ref,'duplicate mask reference');ref=a;
    }
   }else if(depth>0)for(z=1;z<=a.numProperties;z++)search(a.property(z),depth-1);
  }
  search(atom,3);
  if(!ref){report.reason='reference type is not MASK_INDEX';return;}
  ok(!ref.numKeys&&(!ref.canSetExpression||!ref.expression),'unexpected reference animation');
  ref.setValue(1);ok(ref.value===1,'mask not linked');report.ref=ref.matchName;
  report.bound=describe(built,4);report.mode=String(masks.property(1).maskMode);report.supported=true;
 }
 for(i=1;i<=n;i++){
  q=fx.property(i);before.push([q.matchName,q.name,!!q.enabled]);
  ok(q.name.indexOf(tag)!==0,'leftover trial');
 }
 try{
  for(i=1;i<=n;i++)if(before[i-1][1].indexOf(prefix)===0)fx.property(i).enabled=false;
  // Full-frame witness and masked adjustment are deliberately different.
  // This catches accidental masking of the whole layer rather than one fx.
  addMask();exposure(0.25);
  if(x.effect==='crt')q=exposure(-0.75);
  else{
   q=add('CC RepeTile');set(q,1,32);set(q,2,32);set(q,3,4);set(q,4,4);set(q,5,2);
   q=add('ADBE Geometry2');set(q,1,[192,96]);set(q,2,[208,96]);set(q,9,0);set(q,10,0);
  }
  try{bind(q);}catch(bad){report.reason=String(bad);report.supported=false;}
  if(report.supported&&x.query!=='observe')report.result=x.query==='sample'?sample():render();
 }finally{
  for(j=fx.numProperties;j>n;j--){
   q=fx.property(j);ok(q.name.indexOf(tag)===0,'unrecognized new effect');q.remove();
  }
  if(masks.numProperties===1){
   q=masks.property(1);ok(q.name===tag+'bands','unrecognized new mask');q.remove();
  }
  ok(!masks.numProperties&&fx.numProperties===n,'temporary graph not removed');
  for(i=1;i<=n;i++){
   q=fx.property(i);ok(q.matchName===before[i-1][0]&&q.name===before[i-1][1],'source chain changed');
   if(!!q.enabled!==before[i-1][2])q.enabled=before[i-1][2];
   ok(!!q.enabled===before[i-1][2],'bypass not restored');
  }
  report.restored=true;
 }
 return report;
}
function source(x){
 const js=native.source(x),tag="if(x.op==='frame')result=frame();";
 A.equal(js.split(tag).length,2);if(x.op!=='maskfx')return js;
 return js.replace(tag,()=>"if(x.op==='maskfx')result=("+trial.toString()+")(x,target,frame,sample);else "+tag);
}
function assess(raw,image,effect,mode){
 const delta=pixel.compare(raw,image),max=image.depth===8?255:65535;
 const value=(img,x,y)=>img.data[(img.width*y+x)*img.channels]/max;
 const local=effect==='crt'?96:effect==='upper'?40:152,outside=effect==='crt'?98:90;
 const gain=y=>value(image,144,y)/value(raw,144,y),inside=gain(local),witness=gain(outside);
 function peak(y){
  let s=0,v=0;
  for(let x=60;x<140;x++){
   const t=Math.max(0,value(image,x,y)-value(image,144,y));s+=x*t;v+=t;
  }
  return v?+(s/v).toFixed(4):null;
 }
 const peakInside=peak(local),peakOutside=peak(outside),flags=[];
 if(mode==='opaque'&&delta.solidLoss)flags.push('原不透明底图丢失覆盖');
 if(mode==='half'&&delta.overOneCode)flags.push('均匀半透误差超过一个码');
 if(Math.abs(witness-Math.pow(2,.25))>.07)flags.push('未命中全幅曝光对照');
 if(effect==='crt'){
  if(Math.abs(inside-Math.pow(2,-.5))>.08)flags.push('条纹曝光未按指定行调制');
 }else if(peakInside===null||peakOutside===null||Math.abs(peakInside-peakOutside-16)>.8)flags.push('横向脉冲位移未局限于指定条带');
 return {delta,inside,witness,peakInside,peakOutside,flags};
}
async function run(api){
 const {plan,env,report,loc,record,invoke,command,check,delay,flag}=api;
 const frame=18,type='gl-signal-drop';
 async function picture(mode,effect){
  const file='b'+env.beforeBits+'-'+(effect||'raw')+'-'+mode+'.png',output=child(loc.proof,file);A.ok(!fs.existsSync(output));
  const q=await invoke(effect?'maskfx':'frame',{frame,mode,effect,output,query:'frame',activeMask:plan.activeMask});
  if(effect)A.ok(q.restored&&q.supported&&q.result);
  const r=q.result||q;A.equal(r.epoch,env.epoch);A.equal(r.frame,frame);A.equal(r.mode,mode);
  A.equal(path.resolve(r.output).toLowerCase(),output.toLowerCase());A.deepEqual(r.target,env.target);
  A.equal(r.comp,env.ids.shot);A.equal(r.bpc,env.beforeBits);
  const pic=await stableFile(output,delay);pic.summary.bytesAtReply=r.bytes;report.frames++;return pic;
 }
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){const r=await invoke('depth',{bits});A.equal(r.epoch,env.epoch);A.equal(r.bpc,bits);env.beforeBits=bits;}
  await check();
  const raw={},refs={};
  for(const mode of plan.modes){
   const r=await picture(mode);pixel.baseline(mode,frame,r.summary,bits);raw[mode]=r.image;refs[mode]=r.summary;
  }
  record('b'+bits+'-raw',refs);
  const amount=100,init=await command('stack',{atCti:true,scope:'full',frames:12,fx:type,params:{amount,peak:50,sustain:0},
   expect:{projectKey:env.epoch,time:frame/30}});
  A.ok(init.targetId&&init.instanceUid&&init.fx===type);
  env.target={id:init.targetId,uid:init.instanceUid,type,first:12,last:23,amount};
  const before=await check();
  const item={type,bits,target:env.target,params:before.params,backend:before.backend,cases:[]};
  let supported=true;
  for(const effect of plan.cases){
   const obs=await invoke('maskfx',{query:'observe',effect,activeMask:plan.activeMask});A.ok(obs.restored);
   const row={effect,obs,frames:[]};item.cases.push(row);
   if(!obs.supported){supported=false;flag(bits+'/'+effect,obs.reason||'未找到本机遮罩引用');break;}
   if(bits===32){
    const points=[240,336],stamp=randomUUID().replace(/-/g,'').slice(0,12);
    const q=await invoke('maskfx',{query:'sample',effect,frame,points,stamp,activeMask:plan.activeMask});
    A.ok(q.restored&&q.supported);A.equal(q.result.epoch,env.epoch);A.deepEqual(q.result.target,env.target);
    const v=pixel.parseFloatPoints(q.result,stamp,points);A.ok(v.valid,v.error);row.float=v.spots;
    if(v.spots.high[0]<=1||v.spots.negative[0]>=0)flag(bits+'/'+effect,'正负参考色块受限');
   }
   for(const mode of plan.modes){
    const p=await picture(mode,effect),v=assess(raw[mode],p.image,effect,mode);
    row.frames.push({mode,...p.summary,...v});for(const reason of v.flags)flag(bits+'/'+effect+'/'+mode,reason);
   }
  }
  const after=await check();A.deepEqual(after.params,before.params);
  const current=await command('read',{targetId:env.target.id});A.equal(current.instanceUid,env.target.uid);
  const rm=await command('remove',{targetId:env.target.id,expectSig:current.sig});A.ok(rm.removed);
  env.target=null;await check();
  record('b'+bits+'-maskfx',item);report.items.push(item);if(!supported)break;
 }
}
module.exports={source,trial,options,run,assess};
