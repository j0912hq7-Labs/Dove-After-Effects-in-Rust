'use strict';
// Independent, operator-only chart. Uses the ordinary trial, permit, owner,
// cancellation and receipt layer. Only reads signed values via a different
// composition; does not reference the sampling layer itself.
const A=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const prism=require('./legacy-chart-prism.cjs'),{parseFloatPoints}=require('./legacy-bpc-metric.cjs');
const frames=[15,17,18,20],masters=[1,25,50,99,0,100];
function options(group){
 A.ok(/^floatgw(?:-before|-analysis|-contrast)?$/.test(group));
 return {group,depths:[32],frames:frames.slice(),masters:masters.slice(),analysis:group==='floatgw-analysis',
  contrast:group==='floatgw-contrast',baseline:group==='floatgw-before'};
}
function inspect(p,m,out,left,right,frame){
 function ok(q,s){if(!q)throw Error(s);}
 function side(l){
  var f=l.property('ADBE Effect Parade'),n,wipe=null,gain=null,i;
  for(i=1;i<=f.numProperties;i++){
   n=f.property(i);
   if(n.name==='Dove 衔接')wipe=n.enabled;
   if(n.name==='Dove 还原亮度')gain=n.enabled;
  }
  var remap=l.timeRemapEnabled?l.property('ADBE Time Remapping'):null;
  return {id:l.id,source:l.source.id,name:l.name,on:l.enabled,audio:l.audioEnabled,fx:f.numProperties,gain:gain,wipe:wipe,
   clock:remap?remap.valueAtTime(frame/30,false):null,expression:remap&&remap.expressionEnabled?remap.expression:null,
   opacity:l.property('ADBE Transform Group').property('ADBE Opacity').valueAtTime(frame/30,false)};
 }
 var ad=m.adapter,asset=ad&&ad.assets,r=m.gradientColor,plate=r?p.itemByID(r.nativeColor):null;
 ok(m.preset==='gradientwipe'&&ad&&ad.type==='gradientwipe'&&ad.gradientVersion===1&&asset&&
  m.params.rgb===0&&m.params.lensCA===0&&m.coverageMix===1&&m.floatMatte===1&&m.stills.gain===10,'wrong chart structure');
 var a=p.itemByID(asset.a),b=p.itemByID(asset.b),g=out.layer('德芙 · 特效');
 ok(a&&b&&a.numLayers===1&&b.numLayers===1&&g&&g.source&&g.source.id===asset.fx&&g.enabled,'effect graph missing');
 var q={plate:plate?plate.id:null,master:m.params.master,first:r?r.first:null,end:r?r.end:null,seq:m.assets.seq||null,
  proxy:r?r.source:null,kind:ad.picture,staticBase:r?!!r.fixed:null,links:[],clip:[],sides:[],fx:side(g),graph:ad.gradientColor?ad.gradientColor.graph:null};
 var titles=['A · 定格','B · 定格','B · 剪影','B · 开窗'],i,l,raw,mask;
 for(i=0;i<titles.length;i++)q.sides.push(side(out.layer(titles[i])));
 q.links.push(side(a.layer(1)));q.links.push(side(b.layer(1)));
 if(plate){
  ok(r.version===1&&ad.gradientColor&&ad.gradientColor.plate===plate.id&&!!ad.gradientColor.graph&&
   plate.preserveNestedFrameRate&&!plate.useProxy&&plate.numLayers===3&&!plate.layer(3).enabled&&
   !plate.layer(3).audioEnabled&&plate.layer(3).source.id===r.source,'wrong native plate');
  for(i=1;i<=2;i++){
   l=plate.layer(i);raw=i===1?right:left;mask=l.property('ADBE Mask Parade');
   ok(l.id!==raw.id&&l.source.id===raw.source.id&&!l.audioEnabled&&l.enabled&&!l.timeRemapEnabled&&
    mask.numProperties===1&&mask.property(1).maskMode===MaskMode.ADD&&l.property('ADBE Effect Parade').numProperties===0,
    'wrong native content');
   q.clip.push({id:l.id,src:l.source.id,start:l.startTime,inTime:l.inPoint,outTime:l.outPoint,
    opacity:l.property('ADBE Transform Group').property('ADBE Opacity').value});
  }
 }
 return q;
}
function source(x){
 A.ok(['check','restore','status','prismPoint','prismEnd','prismReopen','prismJoin','create'].includes(x.op));
 A.ok(!x.transfer&&!x.bypass&&!x.pack);
 if(x.op==='create')A.ok(x.bits===32&&!x.target&&!x.prismPair);
 if(x.op==='prismEnd'||x.op==='prismReopen'||x.op==='prismPoint')A.ok(x.prismPair);
 if(x.op==='prismReopen')A.ok(x.target);
 if(x.op==='prismEnd')A.ok(!x.target);
 let js=prism.source(x);
 if(!x.prismPair&&x.op!=='prismJoin')return js;
 const one=t=>{const i=js.indexOf(t);A.ok(i!==-1&&i===js.lastIndexOf(t),'source anchor changed '+t);return i;};
 function replace(a,b){one(a);js=js.replace(a,()=>b);}
 function section(a,z,t){const i=one(a),j=one(z);A.ok(i<j);js=js.slice(0,i)+t+js.slice(j);}
 A.equal(x.beforeBits,32);
 if(x.op==='prismJoin'){
  A.equal(x.surface,'edge');A.equal(x.plain,true);A.equal(typeof x.contrast,'boolean');
  replace('if(x.plain)pair.plain=true;',String.raw`if(x.plain)pair.plain=true;
  pair.contrast=x.contrast;
  if(x.contrast){
   var a=right.property('ADBE Transform Group').property('ADBE Opacity');
   ok(right.id!==plate.id&&right.source.id===chart.id&&!a.numKeys&&!a.expression&&a.value===100,'right identity changed');
   a.setValue(50);ok(a.value===50,'failed to set right contrast');
  }`);
  return js;
 }
 A.ok(x.prismPair.plain&&x.prismPair.mode==='edge'&&typeof x.prismPair.contrast==='boolean');
 A.ok(!x.target||x.target.type==='gradientwipe'&&x.target.mode==='bridge');
 A.ok(['check','restore','status','prismPoint','prismEnd','prismReopen'].includes(x.op));
 replace("eq(a.value,mode==='half'?50:100)","eq(a.value,isRight&&pair.contrast?50:100)");
 // Remove all unused experimental branches, especially correction passes
 // that used to assign their own layer index.
 section('function plainRoles(out){','var left=find(c,pair.left)','');
 section('if(pair.plain){','var result={epoch:g.DoveRustHost',
  "ok(!cfg&&pair.plain&&!x.transfer&&!x.bypass,'unexpected test gate');}\n");
 section('function carrier(render){','})(x,g,p,c,chart,view,sample,open,close,trial,doc,comp);',
  "ok(x.op==='prismPoint'&&x.frame===18&&p.bitsPerChannel===32&&x.points.length===2&&x.points[0]===240&&x.points[1]===336,'unexpected sample');"+
  'if(target)result.color=('+inspect.toString()+')(p,m,out,left,right,x.testFrame);result.spots=sample();return result;\n');
 if(x.op==='prismPoint'){
  A.equal(x.frame,18);A.ok(frames.includes(x.testFrame));A.deepEqual(x.points,[240,336]);A.match(x.stamp,/^[a-f0-9]{12}$/);
  replace('t.valueAtTime(F*fd,false)','t.valueAtTime(x.testFrame*fd,false)');
  replace('frame:F,points:x.points,text:text','frame:x.testFrame,points:x.points,text:text');
 }
 A.doesNotMatch(js,/ADBE Set Channels|function carrier\(|selfChannel|executeCommand\(/);
 return js;
}

function checkColor(q,master,frame,plan,pair){
 A.ok(q);A.equal(q.master,master);A.equal(q.kind,plan.analysis?'sequence':'stills');
 A.equal(q.sides.length,4);A.equal(q.links.length,2);
 A.ok(q.fx.on);A.ok(Number.isFinite(q.fx.opacity));
 if(master===0||frame===18)A.ok(Math.abs(q.fx.opacity-master)<.0001,'effect opacity did not follow peak');
 else A.ok(q.fx.opacity>0&&q.fx.opacity<=master+.001,'effect is absent from overlap');
 if(plan.baseline){
  A.equal(q.plate,null);A.equal(q.graph,null);A.equal(q.proxy,null);A.equal(q.clip.length,0);
  A.notEqual(q.links[0].source,q.links[1].source);return;
 }
 A.ok(q.plate&&q.graph&&q.proxy);A.equal(q.staticBase,true);A.equal(q.clip.length,2);
 if(plan.analysis)A.equal(q.seq,q.proxy);
 const a=plan.analysis?12:17,b=plan.analysis?24:19;
 A.ok(Math.abs(q.first*30-a)<.00001&&Math.abs(q.end*30-b)<.00001);
 const ids=new Set([pair.left,pair.right]);
 for(let i=0;i<2;i++){
  const z=q.clip[i];A.ok(z.id&&!ids.has(z.id));ids.add(z.id);A.equal(z.src,pair.source);
  A.equal(z.opacity,i===0&&plan.contrast?50:100);A.ok(Math.abs((z.start+q.first)*30)<.00001);
  A.ok(Math.abs((z.inTime+q.first)*30-(i?a:18))<.00001);
  A.ok(Math.abs((z.outTime+q.first)*30-(i?18:b))<.00001);
 }
 for(const [i,z] of [...q.sides,...q.links].entries()){
  A.equal(z.source,q.plate);A.equal(z.audio,false);A.equal(z.gain,null);
  A.ok(z.expression&&Number.isFinite(z.clock));A.ok(z.id&&!ids.has(z.id));ids.add(z.id);
  if(i>=4){A.ok(z.on);A.equal(z.fx,0);}
  const continuous=i>=4&&plan.analysis,left=i===0||i===4;
  const expected=left?(continuous?Math.min(frame,17):17):(continuous?Math.max(frame,18):18);
  A.equal(Math.floor((q.first+z.clock)*30),expected,'wrong source time on '+z.name+' frame '+frame);
 }
}
async function run(api){
 const {waitShot}=require('./legacy-chart-gradient.cjs');
 const {env,plan,report,invoke,command,check,record,flag}=api;
 A.deepEqual(plan,options(plan.group));A.equal(env.beforeBits,32);
 const preset={id:'gradientwipe',name:'渐变擦除'};
 const params={peak:50,durationFrames:12,master:100,guideMode:0,wipeAngle:0,softness:12,match:0,flow:0,blur:0,
  sliceShift:0,wriggle:0,rgb:0,lensCA:0,finishHighlights:0,shakeOn:0,reveal:0,glow:0,bloom:0,
  flash:0,edgeGlow:0,leak:0,silkStrength:0,reflection:0,keepMotion:0,silhouette:0,mapSubject:0};
 const pair=await invoke('prismJoin',{surface:'edge',plain:true,contrast:plan.contrast});
 A.equal(pair.shot,env.ids.shot);A.equal(pair.left,env.ids.plate);A.notEqual(pair.right,pair.left);
 A.equal(pair.depth,32);A.equal(pair.mode,'edge');A.equal(pair.contrast,plan.contrast);A.ok(pair.plain);
 env.prismPair=pair;await check();
 let target=null,graph=null,plate=null,maxContrast=0;
 const samples={};
 async function take(key,frame,master){
  const stamp=randomUUID().replace(/-/g,'').slice(0,12),points=[240,336];
  const v=await invoke('prismPoint',{stamp,points,frame:18,testFrame:frame});
  A.equal(v.epoch,env.epoch);A.deepEqual(v.target,target);A.deepEqual(v.pair,pair);
  const parsed=parseFloatPoints(v.spots,stamp,points,frame);
  A.ok(parsed.valid,parsed.error);samples[key]=parsed.spots;
  const row={key,stamp,frame,color:v.color||null,values:parsed.spots};
  report.items.push(row);record('floatgw-'+key,row);
  if(target){
   const q=v.color;checkColor(q,master,frame,plan,pair);
   if(!graph){graph=q.graph;plate=q.plate;}
   A.equal(q.graph,graph);A.equal(q.plate,plate);
  }
  await check();
 }
 for(const f of frames){
  await take('base-'+f,f,null);
  const s=samples['base-'+f],scale=plan.contrast&&f>=18 ? .5 : 1;
  A.ok(s.high[0]>2.95*scale&&s.negative[0]<-.24*scale,'missing signed baseline at '+f);
  A.ok(Math.abs(s.high[3]-scale)<.00001&&s.negative[3]>0&&s.negative[3]<scale);
 }
 const started=await command('prepare',{params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,
  adapter:preset.id,picture:plan.analysis?'sequence':'stills',directLight:false,expect:{projectKey:env.epoch,time:18/30,dt:1/30}});
 A.equal(started.done,false);
 const prep=started.data;A.ok(prep.job?.id);
 let made;
 try{
  A.equal(prep.aId,pair.left);A.equal(prep.bId,pair.right);A.equal(Math.round(prep.cut*30),18);
  const j=prep.job;A.equal(j.gain,10);A.ok(!j.rawSequence);
  A.deepEqual([j.first,j.last],plan.analysis?[12,23]:[17,18]);
  if(plan.analysis)A.deepEqual(j.stillFrames,[17,18]);
  const job=await api.waitShot({...prep,gradientAnalysis:plan.analysis,gradientEpoch:env.epoch,gradientComp:env.ids.shot},waitShot);
  A.equal(job.written,j.last-j.first+1);A.equal(!!job.analysis,plan.analysis);
  A.equal(job.shot.job,j.id);A.equal(job.shot.a,pair.left);A.equal(job.shot.b,pair.right);A.deepEqual(job.shot.window,prep.window);
  made=await command('build',{job:j.id,params,preset,adapter:preset.id,rustShot:job.shot,depth:false,data:job.analysis||undefined});
 }catch(error){
  if(!api.held())try{await api.cancelJob(prep.job.id);}catch(cancel){throw Error(error.message+'。取消回执 '+cancel.message);}
  throw error;
 }
 A.ok(made.instanceUid&&made.targetId);target=env.target={mode:'bridge',id:made.targetId,uid:made.instanceUid,type:preset.id};
 async function read(master){
  const v=await command('read',{targetId:target.id});
  A.equal(v.targetId,target.id);A.equal(v.instanceUid,target.uid);A.equal(v.mode,'bridge');
  A.equal(v.preset,preset.id);A.equal(v.state,'ready');A.equal(v.engine,'live');A.ok(v.sig&&v.active);
  A.deepEqual(v.window.map(x=>Math.round(x*30)),[12,23]);A.equal(v.adapter.type,preset.id);
  A.equal(v.params.master,master);
  return v;
 }
 async function series(key,master){
  for(const f of frames){
   const id=key+'-'+f;
   await take(id,f,master);
   for(const patch of ['high','negative'])for(let i=0;i<4;i++){
    const value=samples[id][patch][i],raw=samples['base-'+f][patch][i],d=Math.abs(value-raw);
    if(!plan.contrast||!master){
     if(d>.002)flag(id,{patch,i,value,raw,d});
    }else{
     if(i===3)maxContrast=Math.max(maxContrast,d);
     if(i===0&&((patch==='high'&&value<1.45)||(patch==='negative'&&value>-.11)))flag(id,{patch,i,value,raw,d});
    }
   }
  }
 }
 let state=await read(100);await check();await series('initial',100);
 for(const master of masters){
  const response=await command('update',{targetId:target.id,expectSig:state.sig,preset,params:{master}});
  A.equal(response.instanceUid,target.uid);state=await read(master);await series('level'+master,master);
 }
 const q=await invoke('prismReopen');
 A.equal(q.before,env.epoch);A.equal(q.doc.id,pair.shot);A.ok(q.doc.epoch&&q.doc.epoch!==env.epoch);
 A.equal(q.doc.session,env.session);A.equal(q.doc.content,env.content);A.equal(q.doc.bpc,32);
 env.epoch=q.doc.epoch;state=await read(100);
 await series('reopen',100);
 for(const f of frames)for(const name of ['level100','reopen'])A.deepEqual(samples[name+'-'+f],samples['initial-'+f]);
 if(plan.contrast&&maxContrast<.01)flag('no-change',{maxContrast});
 const removed=await command('remove',{targetId:target.id,expectSig:state.sig});
 A.ok(removed.removed);target=env.target=null;await check();await series('removed',null);
 for(const f of frames)A.deepEqual(samples['removed-'+f],samples['base-'+f]);
 const closed=await invoke('prismEnd');A.ok(closed.closed);delete env.prismPair;await check();
}
module.exports={source,options,run,checkColor};
