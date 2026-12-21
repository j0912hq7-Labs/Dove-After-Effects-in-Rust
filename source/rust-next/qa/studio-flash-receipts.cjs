'use strict';
// Offline, rerunnable aggregation of the pinned F155 evidence. No binaries
// executed, no access to the lab project, browser, panel or Capture APIs.
const {A,fs,sha,child,current,write}=require('./legacy-plan.cjs');
const {stats}=require('./studio-flash-run.cjs');
const root=child(current,'studio/rig');
const pins={
 'review-ft01':'0b088a48e0e8041927cc18a40833ec6576552d003efaa21215d275c85946305f',
 'review-ft02':'93ce0f41b9a41419acee81e7ca323cac82c70d058d8d32d1e0a57164fdd29264',
 'speed-ft01':'3c4f96a802e73a3e49ac0f0fb3b170eb9b93457eaca9c4a4830447059f7a5492',
 'ipc-ft01':'bbfeb7e86a32e09e83dcd80dfb58335de73e8d82afecf9284c5b9c3ca5b3a1d8',
 'ipc-ft02':'4d53a0df4dd2f3246cbbdce3bbc30f34079a35bdf92a72d7b8820b9e39ca145c',
 'ipc-ft03':'28b6460edf32d7e6c181b89d1a454affbc768d44861f884a94b0147ae9c2381a'
};
function read(label){
 const b=fs.readFileSync(child(root,'flash-'+label+'.json'));A.equal(sha(b),pins[label]);return JSON.parse(b);
}
function derive(rows){
 const summary={};
 for(const key of Object.keys(rows[0].old)){
  const old=rows.map(v=>v.old[key]),candidate=rows.map(v=>v.candidate[key]);
  A(old.concat(candidate).every(x=>Number.isFinite(x)&&x>0));
  summary[key]={old:stats(old),candidate:stats(candidate),difference:stats(candidate.map((v,i)=>v-old[i]))};
 }
 return summary;
}
function audit(){
 const a=read('review-ft01'),b=read('review-ft02'),warm=read('speed-ft01'),disk=read('ipc-ft01');
 const first=read('ipc-ft02'),second=read('ipc-ft03');
 A.equal(a.metadata.archive,'local');A.equal(b.metadata.archive,'08bc943c');
 const normalize=m=>({...m,archive:'same engine bytes'});
 for(const meta of [a.metadata,warm.meta,disk.meta,first.meta,second.meta])A.deepEqual(normalize(meta),normalize(b.metadata));
 for(const k of ['probes','live','add','screen'])A.deepEqual(a[k],b[k]);
 A.equal(b.live.quick.repeatedConfirmed,1);A.equal(b.live.events,1355);
 A.equal(disk.meta.archive,'local');A.equal(disk.rows.length,20);
 A.equal(first.meta.archive,'08bc943c');A.equal(second.meta.archive,'08bc943c');
 A.deepEqual(first.allow,second.allow);A.deepEqual(first.allow,disk.allow);
 A.equal(warm.warm.length,2);A.deepEqual(warm.warm,warm.final);
 const timers={};
 for(const [k,t]of Object.entries(warm.timers)){
  const [x,y]=t.rows;A.equal(x.length,t.count);A.equal(y.length,t.count);
  A.deepEqual(stats(x),t.old);A.deepEqual(stats(y),t.candidate);
  A.deepEqual(stats(y.map((v,i)=>v-x[i])),t.difference);
  timers[k]={old:t.old,candidate:t.candidate,difference:t.difference};
 }
 for(const report of [disk,first,second]){
  A.equal(report.rows.length,20);A.deepEqual(derive(report.rows),report.summary);
  for(const [i,row]of report.rows.entries()){
   A.equal(row.gesture,'f17q'+String(i+1).padStart(2,'0'));
   A.deepEqual(row.order,(i+Number(!!report.reverse))%2?[1,0]:[0,1]);
   for(const side of [row.old,row.candidate]){
    A(side.processToFirst>=side.processReady+side.freshBind+side.freshFirstPaint);
    for(const k of ['fresh','warm'])A(Math.abs(side[k+'Sum11']-side[k+'FirstPaint']-10*side[k+'MeanAfterFirst'])<1e-6);
   }
  }
 }
 for(let i=0;i<20;i++)A.notDeepEqual(first.rows[i].order,second.rows[i].order);
 const rows=first.rows.concat(second.rows);
 return {pins,meta:b.metadata,held:b.live.overall,distinct:b.live.distinctTruth,add:b.add.overall,screen:b.screen.overall,
  gestures:b.live.quick,wasm:timers,ipc:derive(rows),over6msRebind:['old','candidate'].map(k=>rows.filter(z=>z[k].warmBind>6).length),
  excluded:'ipc-ft01 loaded from two different drives during bulk archiving. Retained for diagnosis only.'};
}
function main(argv){
 const z=audit();
 for(const [k,d]of Object.entries(z.ipc))console.log(k,d.old.n,...[d.old.p50,d.old.p95,d.candidate.p50,d.candidate.p95,d.difference.p50].map(v=>v.toFixed(3)));
 console.log('warm bind > 6ms',z.over6msRebind);
 if(argv.length){
  A.deepEqual(argv,['--record']);const f=child(root,'flash-summary-ft02.json');write(f,z);console.log(sha(fs.readFileSync(f)));
 }
}
module.exports={derive,audit};
if(require.main===module)main(process.argv.slice(2));
