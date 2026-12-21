'use strict';
// Uses the disposable, 384×192, half-alpha and floating-point chart only.
// All writes go through the ordinary UI protocol. The added host operation
// reads the authored native effects without changing them.
const {A,child,path,fs}=require('./legacy-plan.cjs'),{randomUUID}=require('node:crypto');
const native=require('./legacy-bpc-host.cjs'),metric=require('./legacy-bpc-metric.cjs');
const {stableFile}=require('./legacy-chart-probe.cjs');
A.equal(typeof stableFile,'function');
function options(group){
 A.ok(['optics','optics-pilot'].includes(group));
 return {group,depths:group==='optics'?[32,16,8]:[32],frames:[12,15,18,21,23],powers:[0,100,200],multipliers:[0,100,300],styles:[1,2,0]};
}
function inspect(x,l,m){
 function ok(y,t){if(!y)throw Error(t);}
 ok(x.target&&x.target.type==='blur'&&l&&l.id===x.target.id&&l.enabled&&l.adjustmentLayer&&
  m&&m.uid===x.target.uid&&m.type==='blur','not this disposable blur');
 var effects=l.property('ADBE Effect Parade'),r={revision:m.opticsRevision||0,uid:m.uid,id:l.id,params:m.params,values:{},effects:[]};
 var i,k,f,v;
 var count=r.revision===4?1:2;
 ok(effects&&effects.numProperties===count,'unexpected effects');
 ok(Math.round(x.frame)===x.frame&&x.frame>=12&&x.frame<=23,'invalid time');
 for(i=1;i<=count;i++){
  f=effects.property(i);ok(f.enabled,'unavailable effect');
  r.effects.push(f.matchName);
  for(k=1;k<=f.numProperties;k++){
   v=f.property(k);
   if(v.propertyType===PropertyType.PROPERTY&&/^(ADBE Gaussian Blur 2-000[123]|ADBE Box Blur2-000[1234]|ADBE Tile-000[456]|CC RepeTile-000[12345])$/.test(v.matchName)){
    ok(!v.canSetExpression||!v.expression||(v.expressionEnabled&&!v.expressionError),'expression error');
    r.values[v.matchName]=v.valueAtTime(x.frame/30,false);
   }
  }
 }
 return r;
}
function source(x){
 const s=native.source(x);if(x.op!=='optics')return s;
 const insert="if(x.op==='frame')result=frame();";A.equal(s.split(insert).length,2);
 return s.replace(insert,()=>"if(x.op==='optics')result=("+inspect.toString()+")(x,target,m);else "+insert);
}
function bell(frame){
 if(frame<=12||frame>=23)return 0;
 const t=1-Math.abs(frame-18)/6;let low=0,high=1;
 for(let i=0;i<55;i++){const k=(low+high)/2;if(k*(1.5+k*(k-1.5))<t)low=k;else high=k;}
 return high*high*(3-2*high);
}
function verify(bits,p,f,read){
 const deep=bits!==8,reasons=[],v=read.values,st=p.response50?p.style50:p.style;
 const native=deep&&read.revision===4;
 const names=native?['ADBE Box Blur2']:deep?['CC RepeTile','ADBE Box Blur2']:['ADBE Tile','ADBE Gaussian Blur 2'];
 if(read.effects.join('/')!==names.join('/'))reasons.push('滤镜顺序或类型不符');
 if(deep&&!native&&read.revision!==3)reasons.push('缺少三遍滤镜的版本号');
 if(!deep&&p.response50===1&&read.revision!==2)reasons.push('缺少高斯边缘修订号');
 function bound(key,expected){
  if(!Number.isFinite(v[key])||Math.abs(v[key]-expected)>.004)reasons.push(key+' 期望 '+expected+' 实得 '+v[key]);
 }
 const a=p.response50===1?p.intensity50/100:p.amount/100,b=p.response50===1?p.blur50/100:1;
 const peak=Math.min(300,384*.025*a*b),target=peak*bell(f);
 const px=Math.ceil(Math.max(384*.04,p.response50===1?1.6*peak:0))+4;
 if(native){
  bound('ADBE Box Blur2-0002',3);bound('ADBE Box Blur2-0003',st+1);bound('ADBE Box Blur2-0004',1);
 }else if(deep){
  for(let i=1;i<=4;i++)bound('CC RepeTile-000'+i,px);
  bound('CC RepeTile-0005',2);bound('ADBE Box Blur2-0002',3);
  bound('ADBE Box Blur2-0003',st+1);bound('ADBE Box Blur2-0004',0);
 }else{
  bound('ADBE Tile-0004',Math.ceil(100+200*px/384));bound('ADBE Tile-0005',Math.ceil(100+200*px/192));
  bound('ADBE Tile-0006',1);bound('ADBE Gaussian Blur 2-0002',st+1);bound('ADBE Gaussian Blur 2-0003',0);
 }
 if(f===18||p.response50===1)bound(names.at(-1)+'-0001',native?Math.max(target*.21,target*.30-.5):target*(deep?.3:1));
 return reasons;
}
function flags(mode,delta,neutral,p,f){
 const v=[];
 if(mode==='opaque'&&delta.solidLoss)v.push('原不透明区丢失覆盖 '+delta.solidLoss);
 if(mode==='half'&&delta.overOneCode)v.push('均匀半透明误差超过一码 '+delta.overOneCode);
 if(mode==='clear'&&delta.max!==0)v.push('透明区出现额外覆盖');
 if(mode==='edge'&&delta.center)v.push('遮罩内部远离边界的位置变透明');
 if(neutral&&(delta.different||delta.rgbMAE8))v.push('中性档与底图不同');
 if(mode==='opaque'&&p?.response50===1&&p.style50===0&&p.blur50>=100&&p.intensity50>=100&&f===18&&!delta.rgbMAE8)v.push('轮廓未随半径变化');
 return v;
}
async function run(api){
 const {env,report,plan,loc,invoke,command,record,check,delay,flag}=api;
 const F=18,points=[240,336];
 async function floats(){
  if(env.beforeBits!==32)return null;
  const stamp=randomUUID().replace(/-/g,'').slice(0,12),res=await invoke('sample',{frame:F,points,stamp});
  A.equal(res.epoch,env.epoch);A.deepEqual(res.target,env.target);A.equal(res.comp,env.ids.shot);
  const q=metric.parseFloatPoints(res,stamp,points);A.ok(q.valid,q.error);return q.spots;
 }
 async function photo(key,mode,frame){
  const output=child(loc.proof,'b'+env.beforeBits+'-'+key+'-'+mode+'-'+frame+'.png');
  A.ok(!fs.existsSync(output));const v=await invoke('frame',{mode,frame,output});
  A.equal(path.resolve(v.output).toLowerCase(),output.toLowerCase());A.equal(v.epoch,env.epoch);
  A.equal(v.mode,mode);A.equal(v.frame,frame);A.equal(v.bpc,env.beforeBits);A.equal(v.comp,env.ids.shot);A.deepEqual(v.target,env.target);
  const q=await stableFile(output,delay);q.summary.bytesAtReply=v.bytes;report.frames++;return q;
 }
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){
   const x=await invoke('depth',{bits});A.equal(x.epoch,env.epoch);A.equal(x.bpc,bits);env.beforeBits=bits;
  }
  await check();
  const raw={},refs={},before=await floats();
  if(before)A.ok(Math.abs(before.high[0]-3)<.005&&Math.abs(before.negative[0]+.25)<.005);
  for(const mode of ['opaque','half','clear','edge'])for(const j of mode==='opaque'?plan.frames:[F]){
   const q=await photo('raw',mode,j);metric.baseline(mode,j,q.summary,bits);raw[mode+j]=q.image;refs[mode+j]=q.summary;
  }
  record('b'+bits+'-raw',{refs,before});
  const type='blur',amount=60;
  const first=await command('stack',{atCti:true,scope:'full',fx:type,params:{amount,peak:50,sustain:0},frames:12,
   expect:{projectKey:env.epoch,time:F/30}});
  A.ok(first.instanceUid&&first.targetId&&first.fx===type);
  env.target={type,id:first.targetId,uid:first.instanceUid,amount,first:12,last:23};
  const item={type,bits,target:env.target,frames:[],edits:[],issues:[],floats:[]};
  let current=first;
  const verifyState=r=>{
   A.equal(r.compId,env.ids.shot);A.equal(r.targetId,env.target.id);A.equal(r.instanceUid,env.target.uid);A.equal(r.mode,'fx');
   A.equal(r.fx,type);A.equal(r.state,'ready');A.ok(r.active&&r.sig);
   A.equal(r.params.amount,amount);A.equal(r.params.durationFrames,12);A.equal(r.params.peak,50);
   A.deepEqual(r.window.map(v=>Math.round(v*30)),[12,23]);
   return r;
  };
  async function edit(key,params){
   const r=verifyState(await command('update',{targetId:env.target.id,expectSig:current.sig,params}));
   const after=verifyState(await command('read',{targetId:env.target.id}));
   for(const k of Object.keys(params)){A.equal(r.params[k],params[k]);A.equal(after.params[k],params[k]);}
   item.edits.push({key,params,before:current.sig,after:after.sig});current=after;
  }
  const issue=(key,v)=>{item.issues.push([key,v]);flag(bits+'/'+key,v);};
  async function sample(key,mode='opaque',j=F,neutral=false,equal=null){
   const read=env.target?await invoke('optics',{frame:j}):null;
   const p=env.target?current.params:null;
   if(read){A.equal(read.id,env.target.id);A.equal(read.uid,env.target.uid);}
   const x=await photo(key,mode,j),delta=metric.compare(raw[mode+j],x.image);
  const issues=flags(mode,delta,neutral,p,j);if(read)issues.push(...verify(bits,p,j,read));
  const shape=require('./legacy-chart-optical-bypass.cjs').geometry(raw[mode+j],x.image,key,mode);
  if(mode==='edge'&&(shape.unexpectedLeft||shape.unexpectedRight))issues.push('透明外圈出现明显覆盖');
  if(mode==='opaque'&&shape.vertical&&delta.rgbMAE8>.01)issues.push('仅竖向模糊改变竖直条纹');
   if(equal){const q=metric.compare(equal,x.image);if(q.different||q.rgbMAE8)issues.push('切回普通后未恢复');}
   for(const v of issues)issue(key,v);
  item.frames.push({...x.summary,key,mode,frame:j,read,params:p,raw:refs[mode+j].sha,delta,shape,issues});
   return x.image;
  }
  async function hdr(key){
   const v=await floats();if(v){
    item.floats.push({key,values:v});
    if(v.high[0]<=1||v.negative[0]>=0)issue(key,'超白或负值未保留');
   }
  }
  await check();current=verifyState(await command('read',{targetId:env.target.id}));
  A.ok(!('response50' in current.params));
  const normal=await sample('ordinary');await hdr('ordinary');
  await edit('enable',{response50:1,intensity50:100,blur50:100,style50:0});await sample('regular');await hdr('regular');
  for(const i of plan.powers){await edit('power-'+i,{intensity50:i});await sample('i'+i,'opaque',F,i===0);}
  for(const b of plan.multipliers){await edit('multiplier-'+b,{blur50:b});await sample('b'+b,'opaque',F,b===0);}
  for(const style of plan.styles){
   await edit('style-'+style,{style50:style});await sample('s'+style);await hdr('s'+style);
  }
  for(const j of [12,15,21,23])await sample('max-f'+j,'opaque',j,j===12||j===23);
  for(const mode of ['half','clear','edge'])await sample('max-'+mode,mode);
  await edit('inactive',{response50:0});await sample('ordinary-again','opaque',F,false,normal);
  await check();
  const remove=await command('remove',{targetId:env.target.id,expectSig:current.sig});A.ok(remove.removed);
  env.target=null;await check();await sample('removed','opaque',F,true);
  record('b'+bits+'-blur',item);report.items.push(item);
  console.log('optics',bits,item.edits.length,'edits',item.frames.length,'images',item.issues.length,'flags');
 }
}
module.exports={options,source,inspect,verify,flags,bell,run};
