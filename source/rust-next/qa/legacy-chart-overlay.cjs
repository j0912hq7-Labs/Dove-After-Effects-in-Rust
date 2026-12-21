'use strict';
const {A}=require('./legacy-plan.cjs'),m=require('./legacy-chart-metric.cjs');
function fields(t){
 const p={response50:1,intensity50:100};
 if(t==='flash')p.tint50=[1,.96,.9,1];
 if(t==='leak'){p.tint50=[1,.56,.22,1];p.angle50=-20;}
 if(t==='slices'){p.count50=9;p.seed50=7;}
 if(t==='blur'){p.blur50=100;p.style50=0;}
 return p;
}
const same=(a,b)=>{
 if(typeof b==='number')return Number.isFinite(a)&&Math.abs(a-b)<.0001;
 if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>same(a[i],v));
 return a===b;
};
async function run(api){
 const {env,report,plan,invoke,command,frame,record,check,stable,delay,flag}=api;
 const raw={};report.raw=[];
 for(const j of plan.frames){
  const f=await frame('raw-f'+j,j);raw[j]=f;report.raw.push(f.meta);
  A.equal(f.meta.alpha,0,'底图应完全不透明');A.ok(f.meta.black>0&&f.meta.lit>0,'缺失黑白参照');
  if(j!==plan.frames[0])A.equal(f.meta.rgba,raw[plan.frames[0]].meta.rgba,'静态参照被修改');
 }
 record('raw',{frames:report.raw});
 for(const type of plan.cards){
  const amount=60;
  const init=await command('stack',{fx:type,atCti:true,scope:'full',frames:16,
   params:{peak:50,sustain:0,amount},expect:{projectKey:env.epoch,time:m.F/30}});
  A.equal(init.preset,'fx-'+type);A.equal(init.compId,env.ids.shot);A.ok(init.instanceUid&&init.targetId);
  env.target={mode:'fx',type,id:init.targetId,uid:init.instanceUid,amount};
  let current=init;
  const item={type,target:{...env.target},frames:[],edits:[],issues:[]};
  const issue=(k,msg)=>{item.issues.push([k,msg]);flag(type+'/'+k,msg);};
  function verify(data,want){
   A.equal(data.compId,env.ids.shot);A.equal(data.mode,'fx');A.equal(data.fx,type);
   A.equal(data.targetId,env.target.id);A.equal(data.instanceUid,env.target.uid);A.equal(data.state,'ready');
   A.ok(data.active&&data.sig);A.equal(data.scope.mode,'full');
   A.equal(data.params.amount,amount);A.equal(data.params.durationFrames,16);
   A.equal(data.params.peak,50);A.equal(data.params.sustain,0);A.ok(!('_doveOverlay50' in data.params));
   A.equal(Math.round(data.cut*30),18);A.deepEqual(data.window.map(t=>Math.round(t*30)),[10,25]);
   for(const [key,v] of Object.entries(want||{}))A.ok(same(data.params[key],v),type+' '+key+' 应为 '+JSON.stringify(v)+'，实为 '+JSON.stringify(data.params[key]));
   return data;
  }
  async function readTarget(want){
   current=verify(await command('read',{targetId:env.target.id}),want);
   return current;
  }
  async function edit(label,patch){
   const old=current,original={...current.params},params={...original,...patch};
   const r=await command('update',{targetId:env.target.id,expectSig:old.sig,fx:type,params});
   current=verify(r,params);
   item.edits.push({label,before:old.sig,after:r.sig,params:r.params});
   return current.params;
  }
  async function capture(key,f=18,ref=null,neutral=false){
   const value=await frame(type+'-'+key,f),src=raw[f];
   const delta=m.compare(src.data,value.data),p=env.target?current.params:null;
   const issues=m.flags(type,p,f,value.meta,value.meta.read,delta,neutral);
   if(ref&&value.meta.rgba!==ref.rgba)issues.push('应与 '+ref.file+' 逐像素相同');
   for(const msg of issues)issue(key,msg);
   const q={...value.meta,key,params:p,raw:src.meta.sha,delta,issues,match:ref?.rgba||null};
   item.frames.push(q);return q;
  }
  const checkpoint=p=>{
   const r={response50:p.response50,intensity50:p.intensity50};
   if(type==='blur')r.blur50=p.blur50;
   return r;
  };
  async function history(op,want){
   await stable();
   const ack=await invoke(op,{expected:checkpoint(current.params)});
   A.equal(ack.epoch,env.epoch);A.equal(ack.id,env.ids.shot);
   await delay(320);
   const after=await readTarget(want);
   item.edits.push({label:op,after:after.sig,params:after.params});
  }
  await check();await readTarget();
  A.ok(!('response50' in current.params),'普通新卡不应自动切换');
  const original=await capture('ordinary');
  await edit('profile',fields(type));await readTarget(fields(type));
  item.verified=await check();
  const normalPeak=await capture('profile');
  for(const f of [9,10,14,22,25,26])await capture('normal-f'+f,f,null,f<11||f>24);
  // A frame capture is read-only. Undo the immediately preceding intensity
  // edit, inspect the native readback and image, then verify the native redo.
  const normal={...current.params};
  await edit('history-high',{intensity50:200});
  const high={...current.params},reference=await capture('high');
  await history('undo',normal);await capture('undo',18,normalPeak);
  await history('redo',high);await capture('redo',18,reference);
  for(const v of plan.intensity){
   await edit('intensity-'+v,{intensity50:v});
   const ref=v===100?normalPeak:v===200?reference:null;
   await capture('i'+v,18,ref,v===0);
  }
  if(type==='blur'){
   for(const v of plan.blur){
    await edit('blur-'+v,{blur50:v});
    await capture('b'+v,18,v===100?reference:null,v===0);
   }
   for(const key of [1,2,0]){
    await edit('style-'+key,{style50:key});
    await capture('s'+key);
   }
  }
  for(const j of [10,14,22,25])await capture('max-f'+j,j,null,j===10||j===25);
  const strongest=await capture('strongest');
  const peakParams={...current.params};
  await readTarget(peakParams);
  // Save and reopen only the generated chart, with no source/user project.
  const before=env.epoch,doc=await invoke('reopen',{expected:checkpoint(peakParams)});
  A.equal(doc.session,env.session);A.equal(doc.id,env.ids.shot);A.equal(doc.content,env.content);
  A.ok(doc.epoch&&doc.epoch!==before,'保存重开后没有新的工程身份');
  env.epoch=doc.epoch;item.reopen={from:before,to:env.epoch};
  await stable();await check();await readTarget(peakParams);
  await capture('reopened',18,strongest);
  await edit('zero',{intensity50:0});
  await readTarget({intensity50:0});await capture('zero',18,null,true);
  await edit('ordinary',{response50:0});await readTarget({response50:0,amount});
  await capture('restored',18,original);
  await edit('back',{response50:1});await readTarget({response50:1,intensity50:0,amount});
  await capture('restored-zero',18,null,true);
  await edit('resume',{intensity50:200});await readTarget(peakParams);
  await capture('resume',18,strongest);
  const removed=await command('remove',{targetId:env.target.id,expectSig:current.sig});
  A.ok(removed.removed);A.equal(removed.targetId,env.target.id);
  env.target=null;await check();await capture('removed',18,null,true);
  report.items.push(item);record(type,item);
  console.log('overlay',type,item.edits.length,'edits',item.frames.length,'images',item.issues.length,'flags');
 }
}
module.exports={fields,run,same};

