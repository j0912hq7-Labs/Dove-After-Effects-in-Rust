'use strict';
// Synthetic scalar records for testing failure modes. Nothing is written.
const {test}=require('node:test'),a=require('node:assert/strict');
const {sha}=require('./legacy-plan.cjs'),{plan,scoring,surface}=require('./studio-rig-pairs.cjs');
const candidate='1234ffcc';
function group(index=0,count=20){
 const p=plan(candidate,count).groups[index];
 const rows=p.order.map(slot=>{
  const legacy=slot.arm==='old',q=slot.turn,time=Date.UTC(2026,0,1,0,0,q*60);
  const k={...slot,...p.regime,rawSHA:sha('row'+q),at:new Date(time).toISOString(),end:new Date(time+5000).toISOString(),
   worker:legacy?'legacy-no-worker':p.regime.worker,success:true,restored:true,pending:false,bootSHA:sha('boot'+q),
   processSHA:sha('process'+q),warmupSHA:sha('warm'+q),warmupInput:p.regime.cache==='verified-hit'?sha('in'):sha('different'),
   warmupSession:sha('session'+q),sessionSHA:sha('session'+q),inputSHA:sha('in'),machineSHA:sha('machine'),
   backgroundSHA:sha('load'),workloadSHA:sha('workload'),paramsSHA:sha('params'),clockSHA:sha('clock'),
   visualProof:sha('quality'),ms:{feedbackDOM:8,feedbackRAF:17,editable:(legacy?2:1)*(10+slot.pair),decode:160,raf:190,surfaceUpper:230}};
  return k;
 });
 return {p,rows};
}
test('separate launch, live worker, new worker and cache-hit groups. ABBA ordering',()=>{
 const x=plan(candidate);
 a.equal(x.groups.length,8);
 for(let j=0;j<x.groups.length;j++){
  const {p,rows}=group(j);a.equal(p.order.map(x=>x.arm[0]).join(''),'onno'.repeat(10));
  const r=scoring(p,rows);
  a(r.complete);a.equal(r.fields.editable.ratio,2);a.equal(r.fields.editable.old.p95,58);
  a.equal(r.fields.editable.old.p99,null);a.equal(r.fields.export.ratio,null);
  a.equal(r.fields.editable.positivePairs,20);a.equal(r.statsByArm.new.attempts,20);
 }
});
test('a successful short trial or a partial series never reports a speed ratio',()=>{
 const {p,rows}=group(1,1);a(!scoring(p,rows).complete);a.equal(scoring(p,rows).fields.editable.ratio,null);
 const x=group();x.rows.pop();const q=scoring(x.p,x.rows);a(!q.complete);a.equal(q.fields.editable.ratio,null);
 a.equal(q.missing,1);a.equal(q.fields.editable.old.n,19);
});
test('a single failure is retained and its cancellation wait is never replaced with a duration',()=>{
 const {p,rows}=group();Object.assign(rows[0],{success:false,cancelled:true,waitMs:37});
 const q=scoring(p,rows);
 a.equal(q.statsByArm.old.successRate,.95);a.equal(q.statsByArm.old.cancelWait.median,37);
 a.equal(q.fields.editable.ratio,null);
});
test('identity, warm-up, endpoint order, repeated process and observation keys are guarded',()=>{
 for(const [j,key]of [[0,'backgroundSHA'],[1,'warmupInput'],[1,'sessionSHA'],[2,'warmupSession'],[1,'workloadSHA'],
  [2,'inputSHA'],[3,'visualProof'],[3,'paramsSHA'],[3,'machineSHA'],[0,'clockSHA']]){
  const {p,rows}=group(j);rows[2][key]=sha('wrong');a(!scoring(p,rows).complete,key);
 }
 const cold=group(3);cold.rows[2].processSHA=cold.rows[0].processSHA;a(!scoring(cold.p,cold.rows).complete);
 const {p,rows}=group(0);rows[2].ms.raf=120;a.throws(()=>scoring(p,rows));
 rows[2].ms.raf=190;rows[1].rawSHA=rows[0].rawSHA;a.throws(()=>scoring(p,rows));
 const drift=group();drift.p.order.reverse();a.throws(()=>scoring(drift.p,drift.rows));
});
test('no onset or visible-change proof from a mere frame-number update',()=>{
 const v=[61,60,61].map((frame,k)=>{
  const t=1000+k*250;
  return {mark:{arm:t-6,press:t-5,click:t,frame,uid:'x',id:2,sig:'z',load:50,decode:70,firstAfterDecode:80,ready:99,
   applied:20,appliedId:2,trusted:true,editable:30,size:[120,214]},screen:{ok:true,referenceSHA:sha(String(frame)),
   screenSHA:sha('screen'+frame),lower:101,upper:177,error:{mean:1,p95:2},signal:32}};
 });
 const change={ok:true,different:{mean:5},restored:{mean:0},margins:v.map(t=>({alt:{mean:5},own:t.screen.error,margin:4}))};
 a(surface(v,change));v[1].screen.screenSHA=v[0].screen.screenSHA;a.throws(()=>surface(v,change));
 v[0].mark.frame=60;a.throws(()=>surface(v,change));a.throws(()=>surface(v.slice(1),change));
});
