'use strict';
const {A,sha}=require('./legacy-plan.cjs'),metric=require('./legacy-chart-metric.cjs');
const {specs,names}=require('./legacy-chart-bands.cjs');
const card=()=>({preset:{id:'bright',name:names.bright},params:{...specs.bright,mapSubject:0,mapDepth:0,peak:50,master:100,durationFrames:12}});
function chart(){
 const plate=(side,bg,fg)=>[[side+'bg',0,0,640,360,bg],[side+'stripe',side==='a'?125:360,34,140,312,fg],[side+'line',24,122,590,15,[.75,.6,.4]]];
 return {name:'owned',a:plate('a',[.22,.37,.75],[.95,.74,.19]),b:plate('b',[.55,.25,.03],[.07,.9,.51])};
}
function plan(group){
 A.ok(['smoke','keys','faults','identity','sources','replacement','panel','all'].includes(group));
 return {group,chart:chart(),initial:[17,18],clock:30,frames:12,peak:18,
  keys:['keys','all'].includes(group),identity:['identity','all'].includes(group),
  faults:['faults','all'].includes(group),sources:['sources','replacement'].includes(group),
  replacement:group==='replacement',...(group==='replacement'?{mixedChange:true}:{}),cycle:group==='panel'};
}
const shaObject=x=>sha(JSON.stringify(x));
const image=s=>({left:s.left,right:s.right});
const state=s=>({...image(s),control:s.control,host:s.host,env:s.env});
function match(a,b,label){A.equal(shaObject(state(a)),shaObject(state(b)),label+'，关键帧、表达式、注释或源动画有变化');}
function peakOnly(a,b){
 A.equal(a.peak,b.peak);A.ok(a.env.linked&&b.env.linked);
 const i=a.peak-1,values=[];
 function normalize(h){
  const q=JSON.parse(JSON.stringify(state(h))),keys=q.control.keys;
  for(const j of [i-1,i]){
   const l=keys[j],r=keys[j+1];A.ok(l&&r&&l.t<r.t);
   // AE reports a derived velocity for the two LINEAR spans touching
   // an edited peak. Verify that velocity from raw keys at both ends
   // before comparing all authored state, including influence and type.
   A.ok(['6612','LINEAR'].includes(l.lout)&&l.lout===r.lin);
   const rate=(r.v-l.v)/(r.t-l.t);values.push(rate);
   for(const e of [l.oe,r.ie]){
    A.equal(e.length,1);A.ok(Math.abs(e[0][0]-rate)<1e-6*Math.max(1,Math.abs(rate)),'非线性手改速度');
    e[0][0]=0;
   }
  }
  keys[i].v=0;keys[i].bits=[0,0];return q;
 }
 A.equal(shaObject(normalize(a)),shaObject(normalize(b)),'主键以外存在静态修改');
 return values;
}
function exact(s,amount){
 A.ok(s.peak&&s.shoulder&&s.env.linked);const k=s.control.keys,managed=s.env.managed;
 A.equal(k.length,managed.length);A.equal(managed[s.peak-1].role,'peak');
 const r=k[s.peak-1].bits;A.equal(r[0]*2**r[1],Math.fround(amount));
 let n=0;
 for(const [i,x]of k.entries()){
  const m=managed[i];A.ok(Math.abs(x.t-m.time)<1e-7);
  if(m.role==='peak')continue;
  A.equal(x.bits[0]*2**x.bits[1],m.rawBinary.mantissa*2**m.rawBinary.exponent);n++;
 }
 A.equal(n,k.length-1);return r;
}
function error(a,b){
 A.equal(a.length,b.length);A.ok(a.length>=65);let max=0,at=0;
 for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);A.ok(Number.isFinite(d));if(d>max){max=d;at=i}}
 return {count:a.length,max,at};
}
function actions(api){
 const {env,report,invoke,command,record,delay}=api;
 const own=(phase,p={})=>invoke('owned',{phase,...p});
 const snapshot=(samples=0)=>own('snapshot',{samples});
 const read=async()=>{
   const q=await command('read',{targetId:env.target.id});A.equal(q.instanceUid,env.target.uid);
   A.equal(q.targetId,env.target.id);A.ok(q.sig&&q.envelope);return q;
 };
 const apply=(action,r,more={},reject=[])=>command(action,{targetId:env.target.id,expectSig:r.sig,...more},reject);
 const edit=async(change,p={})=>{
   const r=await snapshot(),guard={id:r.host.id,uid:r.host.uid,count:r.control.keys.length};
   return own('manual',{change,guard,...p});
 };
 const history=async(phase,desired)=>{
   const d=await own(phase,{anchor:{id:env.target.id,uid:env.target.uid}});A.equal(d.epoch,env.epoch);
   await delay(300);const actual=await snapshot();match(desired,actual,phase);return actual;
 };
 const update=async n=>{
   const result=await apply('update',await read(),{params:{master:n}});const fresh=await read();
   A.equal(result.sig,fresh.sig);A.equal(fresh.envelope.state,'linked');A.equal(fresh.envelope.pendingSync,false);
   A.ok(Math.abs(fresh.envelope.peak-Math.fround(n))<1e-8);return fresh;
 };
 const check=(gate,caseName,detail)=>{const item={gate,case:caseName,...detail};report.checks.push(item);record('check-'+gate+'-'+caseName,item);};
 const flag=(key,message)=>report.flags.push({key,message});
 return {...api,own,snapshot,read,apply,edit,history,update,check,flag};
}
async function start(a){
 const {env,frame,command,own,read,snapshot,check}=a;
 const src=await own('animate');A.ok(src.left.scale.keys.length===2&&src.right.position.keys.length===2);
 const animation=shaObject(image(src));const raw={};
 for(const f of [17,18]){raw[f]=await frame('raw-'+f,f);A.equal(raw[f].meta.alpha,0)}
 if(a.plan.replacement)return {raw,animation};
 if(a.plan.sources){
  const d=await a.open('saveAs','baseline.aep');A.equal(d.id,env.ids.shot);return {raw,animation};
 }
 const q=card();
 const prep=await command('prepare',{...q,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,
   picture:'stills',directLight:false,expect:{projectKey:env.epoch,time:18/30,dt:1/30}});
 A.equal(prep.done,false);const p=prep.data;
 a.track(p.job,'capture');A.equal(p.aId,env.ids.left);A.equal(p.bId,env.ids.right);
 const r=await a.wait(p,false);A.equal(r.shot.job,p.job.id);A.deepEqual(r.shot.window,p.window);
 const made=await command('build',{job:p.job.id,...q,rustShot:r.shot,depth:false});a.done();
 A.ok(made.instanceUid&&made.targetId);env.target={mode:'bridge',type:q.preset.id,uid:made.instanceUid,id:made.targetId};
 const st=await read();A.equal(st.engine,'live');A.deepEqual(st.window.map(x=>Math.round(x*30)),[12,23]);
 const v=await snapshot();A.equal(shaObject(image(v)),animation);exact(v,100);
 check('A05','setup',{target:env.target,animation,keys:v.control.keys.length,raw:[raw[17].meta,raw[18].meta]});
 return {raw,animation};
}
async function strength(a,base){
 const {frame,update,read,edit,apply,snapshot,history,check,delay,flag}=a;
 const paths=[];
 async function grab(name,h){
  A.equal(shaObject(image(h)),base.animation);
  const out={};for(const j of [17,18]){
   const pic=await frame(name+'-'+j,j),delta=metric.compare(base.raw[j].data,pic.data);
   if(delta.alpha)flag(name+'-'+j,'不透明底图出现覆盖损失');
   paths.push({name,frame:j,meta:pic.meta,delta});out[j]=pic.data;
  }
  return out;
 }
 await update(3);const three=await snapshot();exact(three,3);
 const img3=await grab('three',three);
 const prev=await read(),six=await edit('peak',{value:6});A.equal(six.control.keys[six.peak-1].v,6);
 const slopes=peakOnly(three,six);
 const img6=await grab('six',six),pending=await read();
 A.equal(pending.envelope.peak,6);A.ok(pending.envelope.pendingSync);A.notEqual(pending.sig,prev.sig);
 if(a.plan.cycle)await a.cycle();
 await delay(1500);const still=await read();A.ok(still.envelope.pendingSync);match(six,await snapshot(),'wait');
 const movement=[17,18].map(j=>metric.compare(img3[j],img6[j]));
 if(!movement.some(v=>v.changed))flag('A06','原生中心键变化未在任一采样画面中体现');
 check('A06','pending',{movement,slopes,panelReload:a.plan.cycle,waitMs:1500,mirrors:six.control.keys.length-1});
 const synced=await apply('syncEnvelope',still),full=await snapshot();exact(full,6);A.equal(synced.envelope.pendingSync,false);
 await history('undo',six);await delay(1200);match(six,await snapshot(),'undo wait');A.ok((await read()).envelope.pendingSync);
 await history('redo',full);
 await update(0);const zero=await snapshot(),img0=await grab('zero',zero);A.ok(zero.control.keys.every(k=>k.v===0));
 await history('undo',full);await history('redo',zero);
 for(const j of [17,18]){
   if(!img0[j].equals(base.raw[j].data))flag('A05','归零后第 '+j+' 帧和源动画不同');
 }
 const pending3=await edit('peak',{value:3});A.ok((await read()).envelope.pendingSync);
 await apply('syncEnvelope',await read());const returned=await snapshot();exact(returned,3);
 const last=await grab('returned',returned);for(const j of [17,18])if(!last[j].equals(img3[j]))flag('A05','复原 3 后第 '+j+' 帧不同');
 check('A05','3-6-0-3',{frames:paths,animation:base.animation,peak3:pending3.control.keys[pending3.peak-1].v});
 check('A07','undo-redo',{sync:true,waitMs:1200,master:true});
}
async function precision(a){
 const {update,edit,snapshot,check,read,apply,history}=a;
 for(const n of [7,7.1,40,99.99,6,.001]){
   const r=await update(n),v=await snapshot();const bits=exact(v,n);
   check('G01',String(n).replace('.','-'),{requested:n,stored:r.envelope.peak,bits,pending:r.envelope.pendingSync,state:r.envelope.state});
 }
 for(const sign of [-1,1]){
   const before=await snapshot(),old=await read(),manual=await edit('ulp',{sign}),fresh=await read();
   A.equal(fresh.envelope.state,'custom');A.notEqual(fresh.sig,old.sig);
   const b=before.control.keys[before.shoulder-1].bits,e=manual.control.keys[before.shoulder-1].bits;
   const step=2**(b[1]-(b[0]===8388608&&b[1]>-149&&sign<0?1:0));
   A.equal(e[0]*2**e[1]-b[0]*2**b[1],sign*step);
   await apply('update',old,{params:{master:6}},['TARGET_CHANGED']);
   await apply('update',fresh,{params:{master:6}},['CUSTOM_CURVE']);
   match(manual,await snapshot(),'ULP hand edit');
   await history('undo',before);
   check('G02',sign<0?'minus':'plus',{before:b,hand:e,step,detected:fresh.envelope.state});
 }
 await update(6);
}
async function identity(a){
 const {env,read,apply,edit,check,history,snapshot,update,open}=a;
 const b=await snapshot(),r=await read(),oldEpoch=env.epoch;
 const saved=await open('saveAs','saved.aep'),fresh=await read();
 A.equal(saved.document,b.doc.document);A.notEqual(saved.epoch,oldEpoch);A.equal(fresh.sig,r.sig);match(b,await snapshot(),'Save As');
 check('G06','save-as',{sig:r.sig,oldEpoch,cacheEpoch:saved.epoch,document:saved.document});
 for(const phase of ['reopen','fork']){
   const pre=await read(),state0=await snapshot(),old=env.epoch;
   const file=phase==='fork'?'same-id.aep':'saved.aep';
   const doc=await open(phase,file),next=await read(),v=await snapshot();
   A.notEqual(doc.document,state0.doc.document);A.notEqual(next.sig,pre.sig);A.notEqual(doc.epoch,old);
   match(state0,v,phase);
   await apply('update',pre,{params:{master:19}},['TARGET_CHANGED']);
   await apply('update',next,{params:{master:18},expect:{projectKey:old}},['PROJECT_CHANGED']);
   match(v,await snapshot(),'reject previous document');
   check('G05',phase,{old,newEpoch:doc.epoch,priorSig:pre.sig,newSig:next.sig,comp:doc.id,target:v.host.id});
 }
 await update(15);const q=await read(),manual=await edit('peak',{value:18});
 await apply('update',q,{params:{master:21}},['TARGET_CHANGED']);match(manual,await snapshot(),'after reopen');
 await apply('syncEnvelope',await read());check('G06','reopen-manual',{peak:18,target:env.target.id});
 for(const change of ['type','text','enabled','delete','duplicate','lock']){
  const before=await snapshot(),prev=await read(),x=await edit(change),id=x.duplicate||env.target.id;
  const refused=await apply('update',prev,{targetId:id,params:{flow:71}},[change==='lock'?'LOCKED_LAYER':'TARGET_CHANGED']);
  match(x,await snapshot(),'preserve '+change);await history('undo',before);
  check('A08',change,{code:refused.code,original:env.target.id,request:id});
 }
}
async function baking(a,inject){
 const {apply,read,snapshot,edit,open,check,own}=a;
 await a.update(40);const pre=await snapshot(129);
 const b=await apply('customEnvelope',await read()),after=await snapshot(129);
 A.equal(b.envelope.state,'custom');A.equal(after.control.enabled,false);A.equal(after.control.expr,'');
 A.ok(after.control.keys.length>pre.control.keys.length);
 A.ok(after.control.keys.every(k=>k.lin===pre.control.keys[0].lin&&k.lout===pre.control.keys[0].lout));
 const measured=error(pre.values,after.values);
 A.ok(after.env.tolerance>0&&after.env.bound<=after.env.tolerance+1e-8);
 check('A09',inject&&a.plan.keys?'bake-prior-fault':'bake',{...measured,before:pre.control.keys.length,after:after.control.keys.length,bound:after.env.bound,tolerance:after.env.tolerance});
 if(measured.max>after.env.tolerance+1e-5)a.flag('A09','原生烘焙采样超过曲线容差');
 const edited=await edit('bezier'),fresh=await read();A.equal(fresh.envelope.state,'custom');
 A.notEqual(edited.control.keys[1].lin,after.control.keys[1].lin);
 await apply('update',fresh,{params:{master:16}},['CUSTOM_CURVE']);match(edited,await snapshot(),'custom tangent');
 if(inject){
   const disabled=await edit('disabled');A.ok(!disabled.control.enabled&&disabled.control.expr);
   await open('saveAs','custom.aep');
   for(const mode of ['write','comment','verifier']){
    const before=await snapshot(),q=await own('fault',{fault:mode,writer:a.report.writer.sha}),v=q.outcome;
    A.ok(v.reached&&v.thrown&&v.journalClosed);
    if(mode==='verifier')A.ok(v.partial&&v.verifier&&!v.rolledBack);
    else A.ok(v.rolledBack&&!v.partial);
    match(before,q.after,'fault '+mode);match(before,await snapshot(),'native rollback '+mode);
    check(mode==='write'?'G03':'G04',mode,{native:v,comment:sha(before.host.comment),keys:before.control.keys.length,enabled:before.control.enabled});
   }
   // The intentionally disabled foreign expression belongs to the trial.
   // End on it. Ordinary relinking is tested without discarding that text.
   return;
 }
 const linked=await apply('restoreEnvelope',await read());A.equal(linked.envelope.state,'linked');
 const restored=await snapshot(129);exact(restored,40);
 const restoredError=error(pre.values,restored.values);
 A.ok(restoredError.max<1e-5);check('A09','relink',{...restoredError,keys:restored.control.keys.length});
}
async function sources(a){
 const {env,report,command,own,check}=a;
 for(const [i,change]of ['start','remap','nested','effect','expr'].entries()){
  const params={style:2,durationFrames:12};
  const init=await command('rotoCapture',{params,frames:12,expect:{time:18/30,projectKey:env.epoch}});
  a.track(init.job,'capture');await a.wait(init,true);
  const ready=await command('rotoPrepare',{capture:init.job.id,params});a.track(ready,'roto');
  A.equal(ready.reuse,false);A.equal(ready.frames,12);await a.waitRoto(ready);
  const changed=await own('source',{sourceCase:true,change});
  A.equal(changed.id,env.ids.right);
  const q=await command('rotoBuild',{job:ready.job,params,preset:{id:'roto',name:'Roto'}},['SHOT_CHANGED','SOURCE_CHANGED']);
  await a.cancelJob();const doc=await a.open('discard','baseline.aep');A.equal(doc.id,env.ids.shot);
  const state0=await own('snapshot');A.equal(shaObject(image(state0)),report.checks[0].animation);
  check('G07',change,{code:q.code,capture:init.job.id,prepared:ready.job,source:changed.id,frames:ready.frames});
 }
}
async function run(api){
 const a=actions(api),base=await start(a),p=a.plan;
 if(p.replacement)return require('./ownership-roto.cjs').run(a,base);
 if(p.sources){a.check('G07','baseline',{animation:base.animation});return sources(a);}
 if(p.keys||p.cycle)await strength(a,base);
 if(p.keys)await precision(a);
 if(p.identity)await identity(a);
 if(p.keys)await baking(a,false);
 if(p.faults)await baking(a,true);
 if(p.group==='smoke'){await a.update(.001);const snap=await a.snapshot();a.check('G01','smoke',{bits:exact(snap,.001)});}
}
module.exports={plan,card,chart,exact,match,error,run,peakOnly};

