'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const {scene,good,digest}=require('./ownership-fixture.cjs'),{edit}=require('../tests/host-harness.cjs');
const {source}=require('./ownership-host.cjs'),fault=require('./ownership-fault.cjs').build();
const cases=require('./ownership-cases.cjs'),{panelRequest,locations,verifyJob}=require('./ownership-run.cjs');
function trial(){
 const h=edit();h.D.remove();h.C.remove();h.load('rust-host.jsx');h.load('rust-clock.jsx');
 const {c,g,project:p}=h,tag='OWN-sample',trial='/virtual/test/trial.aep';
 Object.assign(c,{width:640,height:360,frameRate:30,frameDuration:1/30,duration:1.2,time:.6,comment:tag+' shot owned',resolutionFactor:[1,1]});
 h.A.outPoint=h.B.inPoint=.6;h.B.outPoint=1.2;h.B.startTime=0;h.select();
 p.file=new h.File(trial);p.bitsPerChannel=8;p.renderQueue={rendering:false};
 h.context.$.global.__DoveBuilds={'com.local.dove.rust/3.4.0':g};g.DoveContent='1234abcd';
 const ids={kind:'owned',shot:c.id,left:h.A.id,right:h.B.id,charts:[]};
 for(const [j,l] of [h.A,h.B].entries()){
  const key=j?' B owned':' A owned',sub=new h.CompItem(key,640,360,1,1.2,30);sub.comment=tag+key;
  const plate=sub.layers.add(new h.FootageItem('plate',true));plate.comment=tag+' input';
  plate.property('ADBE Transform Group').property('ADBE Position').setValue([320,180]);
  ids.charts.push({key,comp:sub.id,layers:[[plate.id,plate.source.id,plate.comment,[320,180],plate.source.mainSource.color]]});
  l.comment=tag+(j?' right owned':' left owned');l.replaceSource(sub,false);
  for(const n of ['ADBE Position','ADBE Scale']){
   const prop=l.property('ADBE Transform Group').property(n);prop.setValue(n==='ADBE Position'?[320,180,0]:[100,100,100]);
   prop.setValuesAtTimes=(times,vs)=>times.forEach((t,i)=>prop.setValueAtTime(t,vs[i]));
  }
 }
 const env={kind:'owned',main:'/virtual/test/fixture.aep',trial,ids,tag,target:null,content:g.DoveContent,session:g.DoveSession,epoch:g.DoveRustHost.epoch()};
 function execute(fields){
  const result=vm.runInContext(source({...env,op:'owned',...fields},fault),h.context);return JSON.parse(result);
 }
 function adaptMaster(){
  const l=h.transitions()[0],m=g.DoveBridge.metadata(l),out=p.itemByID(m.assets.output),ctl=out.layer('Dove Control'),fx=ctl.property('ADBE Effect Parade').property('M');
  fx.matchName='ADBE Slider Control';fx.property(1).matchName='ADBE Slider Control-0001';
 }
 const api={env,plan:cases.plan('smoke'),delay:async()=>{},report:{checks:[],flags:[]},record(){},frame:async()=>({meta:{alpha:0}}),
  track(){},done(){},invoke:async(op,x)=>good(execute({op,...x})),
  command:async(op,data)=>{
   const q=h.dispatch(op,{compId:c.id,expect:{projectKey:env.epoch},...data});A.ok(q.ok,op+' '+q.code+' '+q.error);
   if(op==='build')adaptMaster();return q.data;
  },
  wait:async pre=>{
   h.flushFrames();h.panelStills(pre.job,{depth:false});const dt=pre.dt||1/pre.fps;
   const s=require('../Dove/js/rust-kernel.cjs').open().call({op:'shot',dt,start:pre.window[0],end:pre.window[1],cut:pre.cut,time:pre.cut,current:100,peak:100});
   return {shot:{job:pre.job.id,a:pre.aId,b:pre.bId,window:pre.window,dt,cut:pre.cut,clock:s.clock,program:s.program}};
  }
 };
 return {env,h,execute,api};
}

function oldTrialFixture(){
 const {h,env,execute}=trial(),compId=h.c.id,params={style:2,durationFrames:12},preset={id:'roto-2',name:'QA Roto'};
 good(execute({phase:'animate'}));
 function capture(old){
  const extra=old?{targetId:old.id,expectSig:good(h.dispatch('read',{compId,targetId:old.id})).sig}:{};
  const q=good(h.dispatch('rotoCapture',{compId,params,frames:12,expect:{time:.6,projectKey:env.epoch},...extra}));
  h.flushFrames();return q.job.id;
 }
 function ready(capture){
  const q=good(h.dispatch('rotoPrepare',{compId,capture,params}));h.flushFrames();return q;
 }
 function materialize(q){
  for(const f of h.FIELDS)h.writeFile(q.outDir+'/'+f,'\x89PNG'+JSON.stringify({field:f,size:q.size})+' '.repeat(64)+'IENDxxxx');
  const added=good(h.dispatch('rotoBuild',{compId,job:q.job,params,preset}));A.equal(added.instanceUid,q.job);
  const owner=env.rotoOwner={test:env.tag,id:added.targetId,uid:added.instanceUid};
  // The common double leaves new layers' position as scalar zero.
  const layer=h.c._layers.find(l=>l.id===owner.id),pos=layer.property('ADBE Transform Group').property('ADBE Position');
  if(!Array.isArray(pos.value))pos.setValue([320,180,0]);
  h.context.PropertyValueType={LAYER_INDEX:1,NO_VALUE:2,CUSTOM_VALUE:3,MARKER:4};
  const fx=layer.property('ADBE Effect Parade');
  for(let i=1;i<=2;i++){
   A.equal(fx.property(i).matchName,'ADBE Layer Control');
   fx.property(i).property(1).propertyValueType=1;
  }
  const snap=good(execute({phase:'oldSnapshot'}));
  A.equal(snap.n,4);owner.clear=snap.support.id;owner.source=snap.host.source;
  return owner;
 }
 const old=materialize(ready(capture()));
 A.ok(!execute({phase:'oldChange',change:'delete'}).ok,'disallow edits before baseline');
 env.trial='/virtual/test/baseline.aep';h.project.file=new h.File(env.trial);env.epoch=h.g.DoveRustHost.epoch();
 return {h,env,execute,old,capture,ready,materialize,compId,params,preset};
}
test('G07 无识别模拟夹具走真实捕获、准备、重算和只读回读；未改时完成',()=>{
 const {old,capture,ready,materialize}=oldTrialFixture();
 const next=materialize(ready(capture(old)));A.notEqual(old.id,next.id);A.notEqual(old.uid,next.uid);
});
for(const change of ['name','source','both','position','helper','lock','delete']){
 test('G07 Roto 单操作者错误样本 '+change,()=>{
  const {h,env,execute,old,capture,ready,compId,params,preset}=oldTrialFixture();
  const id=capture(old),q=change==='name'?null:ready(id);
  const snapshot=()=>good(execute({phase:'oldSnapshot',change}));
  const before=snapshot();A.ok(!execute({phase:'oldChange',change,rotoOwner:{...old,uid:'Roto_false'}}).ok);
  const actual=good(execute({phase:'oldChange',change}));A.notDeepEqual(actual,before);
  const r=q?h.dispatch('rotoBuild',{compId,job:q.job,params,preset}):h.dispatch('rotoPrepare',{compId,capture:id,params});
  A.equal(r.code,({source:'SOURCE_CHANGED',both:'SOURCE_CHANGED',delete:'TARGET_GONE',lock:'LOCKED_LAYER'})[change]||'TARGET_CHANGED');
  if(change==='source'||change==='both')A.equal(/原 Roto 或辅助层/.test(r.error),change==='both');
  A.deepEqual(snapshot(),actual);A.equal(env.rotoOwner.id,old.id);
 });
}
test('the live envelope smoke path and real host branch work in the disposable two-plate fixture',async()=>{
 const t=trial();await cases.run(t.api);A.deepEqual(t.api.report.checks.map(r=>r.gate),['A05','G01']);
 const at=good(t.execute({phase:'snapshot'}));A.equal(at.shoulder,2);cases.exact(at,.001);
 A.ok(!t.execute({phase:'manual',change:'peak',value:45,guard:{id:0}}).ok);
 A.ok(!t.execute({phase:'snapshot',epoch:'retired'}).ok);
 A.ok(!t.execute({phase:'snapshot',trial:'/virtual/other.aep'}).ok);
 A.ok(!t.execute({phase:'snapshot',session:'wrong'}).ok);
 A.ok(!t.execute({phase:'fault',fault:'write',writer:fault.sha}).ok);
 const still=good(t.execute({phase:'snapshot'}));cases.match(at,still,'readonly after guards');
});
test('fault writer is call-scoped; an actual attempted invalid array write and two comment failures are distinguishable',()=>{
 const keys=vm.runInNewContext('('+fault.body+')',{KeyframeEase:function(speed,influence){this.speed=speed;this.influence=influence},KeyframeInterpolationType:{LINEAR:'LINEAR'}});
 for(const mode of ['write','comment','verifier']){
  const s=scene();good(s.action('customEnvelope',s.read().sig));const p=s.k;
  p.setTemporalEaseAtKey(2,[{speed:2,influence:45}],[{speed:-8,influence:63}]);p.setLabelAtKey(2,6);
  p.expression='value * .95;';p.expressionEnabled=false;
  const original=p.setValueAtTime;
  p.setValueAtTime=function(t,v){if(Array.isArray(v))throw Error('wrong shape');original.call(this,t,v)};
  const before=digest(s.take()),maker=s.h.g.DoveEnvelope.keyframes,journal=s.h.g.DoveBridge.tools.journal;
  const r=keys(s.h.g,s.l,mode);
  A.ok(r.thrown&&r.reached&&r.journalClosed);A.equal(r.partial,mode==='verifier');
  A.equal(r.rolledBack,mode!=='verifier');A.equal(r.verifier,mode==='verifier');
  A.equal(s.h.g.DoveEnvelope.keyframes,maker);A.equal(journal.open(),false);A.equal(digest(s.take()),before);
 }
});
test('one reply per request, known refusal is distinct from timeout or a missing final ticket',async()=>{
 for(const code of ['','TARGET_CHANGED','TRANSPORT_TIMEOUT']){
  let calls=0;const events=[];
  const w={DoveStudioState:()=>({}),DoveRust:{details:()=>({timings:events})},DoveTransport:{observationPending:()=>false,unsettled:()=>[],
   request:async action=>{calls++;events.push({id:'x',action,code,query:false});if(code)throw Object.assign(Error('refusal'),{code});return {done:1}}}};
  const call=vm.runInNewContext('('+panelRequest.toString()+')',{window:w,setTimeout});
  const out=await call('update',{});A.equal(calls,1);
  if(code==='TRANSPORT_TIMEOUT')A.ok(out.unknown);else{A.ok(out.ok);A.equal(out.code,code);A.equal(out.ticket.code,code)}
 }
});
test('user files and other trials are never valid ownership jobs',()=>{
 const path=require('node:path'),root=path.resolve('virtual'),cfg={output:root,run:'ae501',content:'abcdef01',fixture:path.join(root,'fixture.aep'),proof:path.join(root,'pending')};
 const loc=locations({cfg,out:root},'q'),env={trial:loc.trial};
 for(const label of ['../other','x/other','a:drive'])A.throws(()=>locations({cfg,out:root},label));
 const q={id:'Dove_abc123',dir:path.join(loc.local,'trial 德芙画面','Dove_abc123')};verifyJob(loc,env,q,'capture');
 A.throws(()=>verifyJob(loc,env,{...q,dir:path.join(root,'different','Dove_abc123')},'capture'));
 A.throws(()=>verifyJob(loc,env,{...q,id:'Dove_abc124'},'capture'));
});

