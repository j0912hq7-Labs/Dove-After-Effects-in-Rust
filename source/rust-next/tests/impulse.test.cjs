'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {edit}=require('./host-harness.cjs');
function temporal(enhanced,legacy=false) {
 const d=edit();
 for(const f of ['rust-clock.jsx','../js/particle-layout32.js','native-extra33.jsx','native-style32.jsx','native-particles.jsx','adapter33.jsx'])d.load(f);
 d.select();d.c.time=2;
 const preset={id:'datamosh',name:'数据错帧'},compId=d.c.id,params={count:8,frames:3,axis:0,rate:3,seed:7};
 const plan=d.dispatch('prepare',{preset,compId,atCti:true,frames:12,picture:enhanced?'sequence':'stills',params,scope:'full',stack:true,pair:false,adapter:preset.id});
 a.ok(plan.ok,plan.error);const job=plan.data.data.job;
 d.flushFrames();d.panelStills(job,{depth:false});
 if(legacy) {
  const orig=d.g.DoveAdapter.attach;
  d.g.DoveAdapter.attach=function(...args){args[10]={type:'datamosh'};return orig.apply(this,args);};
 }
 const r=d.dispatch('build',{job:job.id,compId,params,preset,adapter:preset.id,data:require('./smooth-fixture.cjs').forCapture(d,job)});
 a.ok(r.ok,r.error);const targetId=r.data.targetId;
 const meta=()=>d.g.DoveBridge.metadata(d.c._layers.find(l=>l.id===targetId));
 function graph(){
  const s=d.project.itemByID(meta().adapter.writer.sceneId),out=[];
  for(let i=1;i<=s.numLayers;i++)out.unshift(s.layer(i).property('ADBE Time Remapping').expression);
  return out;
 }
 return {clock:d.g.DoveClock,graph,meta,change(params){let b=d.dispatch('update',{targetId,compId,params});a.ok(b.ok,b.error);}};
}
test('每个整数分区数都能覆盖整圈，重组时间仍连续且不超出原有取帧区间',()=>{
 const {clock}=temporal(false),tau=Math.PI*2;
 for(let n=2;n<=24;n++)for(const seed of [0,1,7,65521,100000]){
  let q=Array.from({length:n},(_,i)=>clock.scatterPhase(seed,i,n)).sort((a,b)=>a-b);
  for(let i=0;i<n;i++){
   a.ok(q[i]>=0&&q[i]<tau);a.ok(Math.abs(((q[(i+1)%n]-q[i]+tau)%tau)-tau/n)<2e-14);
   for(let j=0;j<=120;j++){const u=j/120;
    const v=Math.sin(Math.PI*u)*(.65*Math.sin(tau*3*u+q[i])+.35*Math.sin(tau*4*u+q[i]*1.73));
    a.ok(Math.abs(v)<=1);if(!j||j===120)a.ok(Math.abs(v)<1e-14);
   }
  }
 }
 for(const args of [[0,4,4],[-1,0,8],[0,1.5,8],[100001,0,8],[0,1,25],[1,0,1],[0,'0',8],['2',0,3],[NaN,0,4]])a.throws(()=>clock.scatterPhase(...args));
});
test('数据错帧默认八带同时有前后源帧，种子可复现，旧卡刷新保留早期相位',()=>{
 for(const silk of [false,true])for(const old of [false,true]){
  const t=temporal(silk,old),q=t.graph(),tau=2*Math.PI;
  a.equal(t.meta().adapter.scatterVersion,old?undefined:1);a.equal(q.length,8);
  let bands=[];
  for(let i=0;i<8;i++){
   const ph=old?((7*131+i*977+37)%65521)/65521*Math.PI*2:t.clock.scatterPhase(7,i,8);
   a.ok(q[i].includes('P+'+ph+')'),q[i]);
   bands.push(Math.floor(18+3*(.65*Math.sin(tau*1.5+ph)+.35*Math.sin(tau*2+ph*1.73))));
  }
  if(old)a.equal(new Set(bands).size,1);
  else{a.ok(Math.min(...bands)<18&&Math.max(...bands)>18&&new Set(bands).size>=5);}
  function phases(){return t.graph().map(e=>e.split('3*P+').at(-1).split(')')[0]);}
  const p=phases();t.change({seed:103});a.notDeepEqual(phases(),p);
  t.change({seed:7});a.deepEqual(phases(),p);
 }
});
test('频闪冲击跟随离散峰，旧卡不改相，负片反相脉冲在指针处可见',()=>{
 const {init}=require('../inventory/motion-harness.cjs'),d=init(),w=d.g.DoveHeritageWriter,stack=d.g.DoveStack;
 const id='gl-strobe-flash',negative='gl-negative-pulse';
 for(const [bits,rev] of [[8,123],[16,166],[32,128]]){
  a.equal(w.revisionFor(id,bits),rev);
  const steps=(i,v,key)=>w.recipe(i,stack.defaults(i),d.c,'channel',v).groups.find(g=>g.name.endsWith(key)).steps[0].code;
  const expr=steps(id,rev,'脉冲曝光'),prior=steps(id,rev-100,'脉冲曝光'),inv=steps(negative,rev-100,'反相脉冲');
  const env={seed:51,peak:50,rate:24,frames:12,fd:1/30};
  const compute=(code,i)=>{
   const f=env.fd,inPoint=12*f,params={'峰值位置':env.peak,'频闪':80,'随机种子':env.seed,'变化频率':env.rate,'强度':100,'持续':0,'负片脉冲':78};
   return vm.runInNewContext(code,{inPoint,outPoint:inPoint+env.frames*f,time:inPoint+i*f,thisComp:{frameDuration:f},effect:k=>()=>params[k.split(' · ').pop()]});
  };
  a.ok(compute(prior,6)<0);a.ok(compute(expr,5)<0&&compute(expr,6)>1.4&&compute(expr,7)<0);a.equal(compute(inv,6),0);
  for(const rate of [4,24,60])for(const seed of [0,51,99999])for(const peak of [5,50,90])for(const fd of [1001/24000,1001/30000,1/60]){
   Object.assign(env,{peak,seed,rate,fd,frames:15});
   a.ok(compute(expr,Math.min(13,Math.max(1,Math.round(14*peak/100))))>1.4);
  }
  d.context.app.project.bitsPerChannel=bits;
  const compId=d.c.id,b=d.dispatch('stack',{compId,scope:'full',atCti:true,frames:12,fx:id,params:{}});
  a.ok(b.ok,b.error);const targetId=b.data.targetId,l=d.c._layers.find(k=>k.id===targetId);
  a.ok(stack.metadata(l).heritageBackend.endsWith('/'+rev));
  d.context.app.project.bitsPerChannel=bits===8?32:8;
  for(const params of [{peak:68,strobe:50},{peak:50,strobe:80}]){const r=d.dispatch('update',{compId,targetId,params});a.ok(r.ok,r.error);}
  a.ok(stack.metadata(l).heritageBackend.endsWith('/'+rev));
 }
});
