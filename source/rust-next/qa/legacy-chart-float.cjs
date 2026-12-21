'use strict';
// This operator is only for the single-use, tagged chart experiment. It
// samples from a nested view via sampleImage, not an unsigned PNG export.
// Change one node at a time, restore the graph, then sample it again.
const A=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const prism=require('./legacy-chart-prism.cjs');
const {parseFloatPoints}=require('./legacy-bpc-metric.cjs');
const cases=['all','none','noPost','noLive','noA','noBack','noWipe','normal','normalPlain','normalRaw',
 'addPlain','baseOnly','normalBase','overPlate','addOverPlate','again'];
const options=group=>{A.ok(['float','float-signed','float-before'].includes(group));return {group,depths:[32],modes:['edge'],cases};};
function isolate(x,g,p,c,view,sample,m,out,target,left,right){
 function ok(b,s){if(!b)throw Error(s);}
 function byName(name){
  var found=null,i;
  for(i=1;i<=out.numLayers;i++)if(out.layer(i).name===name){
   ok(found===null,'ambiguous test layer');found=out.layer(i);
  }
  ok(found&&found.containingComp.id===out.id&&!found.locked,'unavailable test layer '+name);
  return found;
 }
 var op=x.trialMode;
 ok(/^[a-f0-9]{8}$/.test(x.content),'missing fingerprint');
 ok(x.prismPair.plain&&p.bitsPerChannel===32&&x.frame===18&&x.points.length===2&&
   x.points[0]===240&&x.points[1]===336&&m&&target&&m.uid===x.target.uid&&
   m.preset==='match'&&m.params.master===100&&m.params.rgb===0&&m.params.lensCA===0&&m.params.match===0&&
   m.coverageMix===1&&m.motionV===1&&m.running&&m.running.mode==='captured'&&m.stills.gain===10&&
   out&&out.id===m.assets.output&&c.numLayers===3&&target.source.id===out.id&&
   left.id===m.aId&&right.id===m.bId&&!target.locked&&target.enabled&&target.collapseTransformation,'wrong coverage test');
 ok(/^(all|none|noPost|noLive|noA|noBack|noWipe|normal|normalPlain|normalRaw|addPlain|baseOnly|normalBase|overPlate|addOverPlate|again)$/.test(op),'unknown trial');
 var a=byName('A · 定格'),live=byName('Dove · 实时'),post=byName('Dove · 后期'),hold=byName('Dove Holdout A');
 ok(a.source&&a.source.id===m.assets.seq&&a.timeRemapEnabled&&!a.audioEnabled&&a.enabled&&hold.enabled&&
   a.blendingMode===BlendingMode.ALPHA_ADD&&hold.blendingMode===BlendingMode.SILHOUETE_ALPHA&&
   hold.index===a.index+1&&hold.comment.indexOf('DOVE_HOLD_V1|A|')===0,'bad held pair');
 var fx=a.property('ADBE Effect Parade'),i,steps=[],names=[],gain=null,wipe=null;
 for(i=1;i<=fx.numProperties;i++){
   var effect=fx.property(i);names.push([effect.matchName,effect.name,!!effect.enabled]);
   if(effect.name==='Dove 还原亮度'&&effect.matchName==='ADBE Exposure2')gain=effect;
   if(effect.name==='Dove 衔接'&&effect.matchName==='ADBE Gradient Wipe')wipe=effect;
 }
 ok(gain&&gain.enabled&&wipe&&wipe.enabled,'missing exposure or wipe');
 function change(obj,key,next,why){
  var old=obj[key];if(old===next)return;
  steps.push({obj:obj,key:key,old:old,why:why});obj[key]=next;
  ok(obj[key]===next,'host ignored '+why);
 }
 function toggle(o,name){change(o,'enabled',false,name);}
 function alpha(l){return l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime(18/30,false);}
 var active=[alpha(a),alpha(hold),alpha(live)],mark=String(target.comment),first=out.numLayers;
 var mode=String(a.blendingMode),result={op:op,layer:a.id,source:a.source.id,opacity:active,fx:names,mode:mode,steps:[],restored:false};
 try{
  if(op==='none')toggle(target,'host');
  if(op==='noPost')toggle(post,'post');
  if(op==='noLive')toggle(live,'live');
  if(op==='noA'||op==='baseOnly')toggle(a,'a');
  if(op==='noBack'||op==='baseOnly')toggle(hold,'hold');
  if(op==='noWipe')toggle(wipe,'wipe');
  if(/^(normal|addPlain|overPlate|addOverPlate)/.test(op)){
   toggle(live,'live');toggle(post,'post');
   if(op!=='normal'&&op!=='normalBase')toggle(wipe,'wipe');
   if(op==='normalRaw')toggle(gain,'gain');
   if(op!=='normalBase'&&op!=='addPlain')toggle(hold,'hold');
   if(op!=='addPlain'&&op!=='addOverPlate')change(a,'blendingMode',BlendingMode.NORMAL,'blend');
   if(op==='overPlate'||op==='addOverPlate')toggle(right,'right');
  }
  result.spots=sample();
 }finally{
  for(i=steps.length-1;i>=0;i--){
   var t=steps[i];t.obj[t.key]=t.old;result.steps.push(t.why);
  }
  for(i=0;i<steps.length;i++)ok(steps[i].obj[steps[i].key]===steps[i].old,'failed to restore '+steps[i].why);
  ok(target.enabled&&String(target.comment)===mark&&out.numLayers===first&&right.enabled&&
      a.source.id===result.source&&a.enabled&&hold.enabled&&gain.enabled&&wipe.enabled&&
      a.blendingMode===BlendingMode.ALPHA_ADD,'graph not restored');
  result.restored=true;
 }
 return result;
}
function signedInfo(p,m,out,left,right,frame) {
 function ok(q,why){if(!q)throw Error(why);}
 function side(title) {
  var l=out.layer(title),fx=l.property('ADBE Effect Parade'),i,wipe=null,gain=null;
  for(i=1;i<=fx.numProperties;i++){
   var f=fx.property(i);
   if(f.name==='Dove 衔接')wipe=f.enabled;
   if(f.name==='Dove 还原亮度')gain=f.enabled;
  }
  var time=l.property('ADBE Time Remapping');
  return {source:l.source.id,audio:!!l.audioEnabled,time:time.valueAtTime(frame/30,false),wipe:wipe,gain:gain,
    matte:l.hasTrackMatte?l.trackMatteLayer.name:null,opacity:l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime(frame/30,false)};
 }
 ok(m.preset==='match'&&m.params.match===0&&m.params.rgb===0&&m.params.lensCA===0&&m.coverageMix===1&&
  m.running.mode==='captured'&&m.motionV===1&&m.stills.gain===10,'unexpected float trial');
 var s=m.running.nativeColor,strip=s?p.itemByID(s):null;
 var q={plate:s||null,first:m.running.first,seq:m.assets.seq,master:m.params.master,matte:m.floatMatte||0,
  a:side('A · 定格'),b:side('B · 定格'),w:side('B · 开窗'),clip:[]};
 if(s){
  ok(strip&&strip.numLayers===3&&strip.layer(3).enabled===false&&strip.layer(3).source.id===q.seq,'invalid holder');
  for(var i=1;i<=2;i++){
   var l=strip.layer(i),raw=i===1?right:left,mask=l.property('ADBE Mask Parade');
   ok(l.id!==raw.id&&l.source.id===raw.source.id&&!l.audioEnabled&&mask.numProperties===1&&
    mask.property(1).maskMode===MaskMode.ADD,'bad input plate');
   q.clip.push({id:l.id,src:l.source.id,inTime:l.inPoint,outTime:l.outPoint,start:l.startTime});
  }
 }
 return q;
}
function signedSource(x,stem){
 const at="if(x.op==='prismPoint'){";
 A.equal(stem.split(at).length,2);A.equal(x.frame,18);
 A.ok([15,17,18,20].includes(x.testFrame)&&x.prismPair.plain);
 A.equal(stem.split('t.valueAtTime(F*fd,false)').length,2);
 return stem.replace(at,()=>at+"if(target)result.color=("+signedInfo.toString()+")(p,m,out,left,right,x.testFrame);")
   .replace('t.valueAtTime(F*fd,false)','t.valueAtTime(x.testFrame*fd,false)')
   .replace('frame:F,points:x.points,text:text','frame:x.testFrame,points:x.points,text:text');
}
function source(x){
 const stem=prism.source(x);
 if(x.op==='prismPoint'&&x.signed)return signedSource(x,stem);
 if(x.op!=='prismPoint'||!x.trialMode)return stem;
 A.ok(cases.includes(x.trialMode));A.ok(x.prismPair?.plain&&x.target?.type==='match');
 const branch="if(x.op==='prismPoint'){";
 A.equal(stem.split(branch).length,2);
 return stem.replace(branch,()=>branch+'if(x.trialMode){result.test=('+isolate.toString()+')(x,g,p,c,view,sample,m,out,target,left,right);return result;}');
}

async function run(api){
 const {waitShot}=require('./legacy-chart-gradient.cjs');
 const {env,plan,report,invoke,command,check,record,flag}=api;
 const signed=plan.group==='float-signed'||plan.group==='float-before',expectNative=plan.group==='float-signed';
 A.ok(signed||plan.group==='float');A.equal(env.beforeBits,32);
 const preset={id:'match',name:'物体匹配'};
 const params={peak:50,durationFrames:12,master:100,guideMode:0,wipeAngle:0,softness:12,match:0,
  matchAX:50,matchAY:50,matchBX:50,matchBY:50,matchScale:100,flow:0,blur:0,sliceShift:0,wriggle:0,
  rgb:0,lensCA:0,finishHighlights:0,shakeOn:0,reveal:0,glow:0,bloom:0,flash:0,edgeGlow:0,leak:0,silkStrength:0};
 const pair=await invoke('prismJoin',{surface:'edge',plain:true});
 A.equal(pair.shot,env.ids.shot);A.equal(pair.left,env.ids.plate);A.notEqual(pair.right,pair.left);
 A.equal(pair.depth,32);A.equal(pair.mode,'edge');env.prismPair=pair;await check();
 let target=null;
 const samples={};
 async function take(key,frame=18){
  const stamp=randomUUID().replace(/-/g,'').slice(0,12),points=[240,336];
  const v=await invoke('prismPoint',{stamp,points,frame:18,trialMode:target&&!signed?key:null,testFrame:frame,signed});
  A.equal(v.epoch,env.epoch);A.deepEqual(v.target,target);
  if(signed)A.equal(v.spots.frame,frame);
  if(target&&!signed){
   A.ok(v.test&&v.test.restored);A.equal(v.test.op,key);A.equal(v.test.opacity.length,3);
  }
  const parsed=parseFloatPoints(target&&!signed?v.test.spots:v.spots,stamp,points,frame);
  A.ok(parsed.valid,parsed.error);samples[key]=parsed.spots;
  const row={key,stamp,frame,color:v.color||null,trial:v.test||null,values:parsed.spots};
  report.items.push(row);record('float-'+key,row);
  console.log(key,parsed.spots.high[0],parsed.spots.negative[0],parsed.spots.negative[3]);
  await check();
 }
 if(signed){
  for(const f of [15,17,18,20])await take('base-'+f,f);
  samples.raw=samples['base-18'];
 }else await take('raw');
 A.ok(samples.raw.high[0]>2.95&&samples.raw.negative[0]<-.24);
 const started=await command('prepare',{params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,
  picture:'stills',directLight:false,expect:{projectKey:env.epoch,time:18/30,dt:1/30}});
 A.equal(started.done,false);
 const prep=started.data;A.ok(prep.job?.id);
 let job;
 try {
  A.equal(prep.aId,pair.left);A.equal(prep.bId,pair.right);A.equal(Math.round(prep.cut*30),18);
  job=await api.waitShot({...prep,gradientAnalysis:false},waitShot);
  A.equal(job.written,prep.job.last-prep.job.first+1);A.ok(!job.analysis);
  A.equal(job.shot.job,prep.job.id);A.equal(job.shot.a,pair.left);A.equal(job.shot.b,pair.right);A.deepEqual(job.shot.window,prep.window);
 } catch(error){
  if(!api.held())await api.cancelJob(prep.job.id);
  throw error;
 }
 const made=await command('build',{job:prep.job.id,params,preset,rustShot:job.shot,depth:false});
 A.ok(made.instanceUid&&made.targetId);target=env.target={mode:'bridge',id:made.targetId,uid:made.instanceUid,type:preset.id};
 async function read(){
  const info=await command('read',{targetId:target.id});
  A.equal(info.instanceUid,target.uid);A.equal(info.preset,preset.id);
  A.equal(info.engine,'live');A.equal(info.state,'ready');A.ok(info.active&&info.sig);
  return info;
 }
 const current=await read();await check();
 if(signed){
  const steps=[15,17,18,20];
  async function series(key,master) {
   for(const f of steps){
    const id=key+'-'+f;
    await take(id,f);
    const {color:q}=report.items.at(-1);
    if(target){
     A.ok(q);A.equal(q.master,master);
     if(q.plate){
      A.ok(q.matte);A.equal(q.a.wipe,false);A.equal(q.a.matte,'Dove · 衔接遮罩 B');A.equal(q.clip.length,2);
      for(const side of [q.a,q.b,q.w]){
       A.equal(side.source,q.plate);A.equal(side.gain,null);A.equal(side.audio,false);
      }
      A.ok(q.a.time+q.first<18/30&&q.b.time+q.first>=18/30-.000001);
     }else if(expectNative)flag(id,'missing native 32-bpc colour plate');
    }
    for(const patch of ['high','negative'])for(let i=0;i<4;i++){
     const value=samples[id][patch][i],raw=samples['base-'+f][patch][i],d=Math.abs(value-raw);
     if(d>.002)flag(id,{patch,i,value,raw,d});
    }
   }
  }
  let state=current;
  await series('initial',100);
  for(const master of [1,25,50,99,0,100]){
   const response=await command('update',{targetId:target.id,expectSig:state.sig,preset,params:{master}});
   A.equal(response.instanceUid,target.uid);state=await read();A.equal(state.params.master,master);
   await series('level'+master,master);
  }
  const q=await invoke('prismReopen');
  A.equal(q.before,env.epoch);A.equal(q.doc.id,pair.shot);A.ok(q.doc.epoch&&q.doc.epoch!==env.epoch);
  A.equal(q.doc.session,env.session);A.equal(q.doc.content,env.content);A.equal(q.doc.bpc,32);
  env.epoch=q.doc.epoch;state=await read();A.equal(state.params.master,100);
  await series('reopen',100);
  for(const f of steps)for(const name of ['level100','reopen'])A.deepEqual(samples[name+'-'+f],samples['initial-'+f]);
  const removed=await command('remove',{targetId:target.id,expectSig:state.sig});
  A.ok(removed.removed);target=env.target=null;await check();await series('removed',null);
  for(const f of steps)A.deepEqual(samples['removed-'+f],samples['base-'+f]);
  const closed=await invoke('prismEnd');A.ok(closed.closed);delete env.prismPair;await check();return;
 }
 for(const key of cases)await take(key);
 A.deepEqual(samples.none,samples.raw);
 A.deepEqual(samples.again,samples.all);
 for(const key of ['high','negative']){
  for(const i of [0,1,2,3]){
   const d=Math.abs(samples.all[key][i]-samples.raw[key][i]);
   if(d>.002)flag(key+'-'+i,{actual:samples.all[key][i],raw:samples.raw[key][i],d});
  }
 }
 const end=await read();A.equal(current.sig,end.sig);
 const removed=await command('remove',{targetId:target.id,expectSig:end.sig});
 A.ok(removed.removed);target=env.target=null;await check();
 await take('removed');A.deepEqual(samples.raw,samples.removed);
 const closed=await invoke('prismEnd');A.ok(closed.closed);delete env.prismPair;await check();
}
module.exports={options,source,run,cases,isolate};
