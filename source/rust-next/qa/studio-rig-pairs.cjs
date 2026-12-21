'use strict';
// Creates read-only schedules, audits site receipts, and computes paired
// endpoint distributions. Deliberately never launches either application.
const {fs,path,A,child,read,write,sha,current}=require('./legacy-plan.cjs');
const {stats}=require('./studio-rig-latency.cjs');
const live=require('./studio-rig-silk-live.cjs'),clock=require('./studio-rig-peak.cjs');
const r26='1998a2e0',hostSHA='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const graphSHA='8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2';
const rawFile=f=>sha(fs.readFileSync(f)),r=n=>Math.round(n*1000)/1000;
const digest=x=>sha(JSON.stringify(x)),rev=s=>/^[a-f0-9]{8}$/.test(s),key=s=>/^[a-f0-9]{64}$/.test(s);
const endpoints=['feedbackDOM','feedbackRAF','applied','editable','write','decode','raf','surfaceUpper','f56','ten','play','export'];
const cases=[
 {name:'running-miss-new-worker',host:'running-before-click',worker:'started-during-trial',models:'new-onnx-sessions',cache:'miss'},
 {name:'running-hit',host:'running-before-click',worker:'already-running',models:'bypassed',cache:'verified-hit'},
 {name:'running-miss-existing-worker',host:'running-before-click',worker:'already-running',models:'new-onnx-sessions',cache:'miss'},
 {name:'fresh-host-miss',host:'externally-verified-fresh',worker:'started-during-trial',models:'new-onnx-sessions',cache:'miss'}
];
function plan(candidate,count=20){
 A(rev(candidate)&&candidate!==r26);A([1,20].includes(count));
 const groups=[];
 for(const card of ['pip','smart'])for(const [i,regime] of cases.entries()){
  const prefix='sl'+card[0]+i,order=[];
  for(let k=1;k<=count;k++){
   const arms=k%2===1?['old','new']:['new','old'];
   for(const arm of arms)order.push({turn:order.length+1,pair:k,arm,card,content:arm==='old'?r26:candidate,
     trial:prefix+String(k).padStart(2,'0')+arm[0]});
  }
  groups.push({id:card+'-'+regime.name,regime,order});
 }
 return {candidate,old:r26,count,groups,scheduleOnly:true,setup:{fixture:hostSHA,source:graphSHA,comp:2,width:2160,height:3840,bpc:8,
  anchor:61,duration:12,master:100,sequence:[55,66],quality:Array.from({length:10},(_,i)=>56+i)},
  notes:['Never execute this list unattended. Recheck the active fixture and receipt before changing arm.',
   'Each group has its own order. An unavailable treatment is reported as missing. Do not change a mode merely to fill a slot.',
   'A current-worker cache hit requires a successful untimed warm-up with the same input hash and session.',
   'A live worker miss requires a different verified input used for warm-up. Do not purge shared caches.',
   'A fresh host needs an independent process-start and first-panel record. A fresh helper does not imply a fresh OS file cache.',
   'R26 uses its own execution architecture. Keep worker state explicit and compare like-for-like application regimes only.',
   'Cold-start timing is a distinct clock outside the click sequence. A click delay cannot represent total time from launch.']};
}
function locate(content,tag){
 A(rev(content));A.match(tag,/^sl[a-z0-9]{2,10}$/);
 const rel='silk-clock/'+content+'/'+tag;
 const fav=child(current,'ae501/'+rel);
 if(fs.existsSync(child(fav,'result.json')))return fav;
 A(process.env.DOVE_LAB,'DOVE_LAB required for pending records');return child(process.env.DOVE_LAB,'ae501/pending/'+rel);
}
function surface(marks,z){
 A.equal(marks.length,3);let last=-1;
 for(const [i,v]of marks.entries()){
  const m=v.mark;clock.assertFrame(m,[61,60,61][i],!i);
  A(m.click>last&&m.press<=m.click&&m.arm<=m.press);
  A.equal(m.uid,marks[0].mark.uid);A.equal(m.id,marks[0].mark.id);A.equal(m.sig,marks[0].mark.sig);
  if(v.screen.ok){
   const c=v.screen;
   A(key(c.screenSHA)&&key(c.referenceSHA)&&c.signal>=6&&c.error.mean<=7&&c.error.p95<=18);
   A(c.lower>=m.ready-.002&&c.upper>=c.lower);last=m.click+c.upper;
  }else last=m.click+m.ready;
 }
 if(!z.ok)return false;
 A(marks.every(x=>x.screen.ok),'incomplete surface proof');
 const [a,b,c]=marks.map(x=>x.screen);
 A(a.referenceSHA===c.referenceSHA&&a.referenceSHA!==b.referenceSHA&&a.screenSHA!==b.screenSHA);
 A(z.different.mean>=1&&z.restored.mean<=2&&z.different.mean>z.restored.mean+1&&z.margins.length===3);
 for(const [i,row]of z.margins.entries()){
  A.deepEqual(row.own,marks[i].screen.error);
  A.equal(row.margin,r(row.alt.mean-row.own.mean));A(row.margin>=.8);
 }
 return true;
}
function verify(content,tag){
 const root=locate(content,tag),pathFor=k=>child(root,k+'.json'),get=k=>read(pathFor(k));
 const log=get('result'),b=get('begin'),proof=get('applied');
 A.deepEqual(log.begin,b);A.deepEqual(log.proof,proof);A.deepEqual(log.surface,get('surface'));
 A(!fs.existsSync(pathFor('stopped')));A.equal(b.tag,tag);A.equal(b.content,content);
 A.equal(b.baseSHA,hostSHA);A.equal(b.rootSHA,graphSHA);A.match(b.token,/^[a-f0-9]{32}$/);
 A.equal(b.driver,rawFile(require.resolve('./studio-rig-silk-live.cjs')));
 A.equal(b.clock,rawFile(require.resolve('./studio-rig-peak.cjs')));
 const names=fs.readdirSync(root).sort(),intents=names.filter(t=>t.endsWith('.intent.json'));
 A.equal(names.filter(t=>t.endsWith('.receipt.json')).length,intents.length);
 const ops=b.entered.q.page==='library'?[]:['library'];ops.push('silk-on','apply','prev','home','remove','silk-off');
 const receipts={};A.equal(ops.length,intents.length);
 let before=Date.parse(b.at);
 for(const [i,name] of ops.entries()){
  const k=String(i+1).padStart(2,'0')+'-'+name;
  A.equal(intents[i],k+'.intent.json');
  const x=get(k+'.intent'),v=get(k+'.receipt');
  A.equal(x.token,b.token);A.equal(x.key,k);A.equal(v.intent,digest(x));
  A(Date.parse(x.at)>=before&&Date.parse(v.at)>=Date.parse(x.at));before=Date.parse(v.at);
  receipts[name]=v.result;
 }
 A(before<=Date.parse(log.end));A.equal(receipts['silk-off'].hash,b.settings);
 A.deepEqual(log.marks,[receipts.apply,receipts.prev,receipts.home]);
 const {mark}=receipts.apply,identity={card:b.card,id:mark.id,uid:mark.uid,sig:mark.sig};
 for(const entry of [b.entered,log.pre,proof.built,receipts.remove,log.clean]){
  live.checkPanel(entry.q,{content},b.entered.q);
  live.checkGraph(entry.z,entry.q,entry===proof.built?identity:null);
  for(const k of ['space','linear','bpc','fd','queue','epoch','content'])A.deepEqual(entry.z[k],b.entered.z[k]);
 }
 A(!b.entered.z.dirty&&!b.entered.q.silk&&!log.pre.z.dirty&&log.pre.q.silk&&!log.clean.q.silk);
 A.deepEqual(live.activity(proof.tickets,log.pre.q.last),proof.tickets);
 const actor=proof.worker,instance=proof.built.z.instances[0];
 A.deepEqual(live.analysis({pid:actor.workerPid,stats:actor.stats},mark,instance,log.pre.q.pid),actor);
 const context=cases.find(c=>Object.entries(c).every(([k,v])=>k==='name'||actor[k]===v));
 const visible=surface(log.marks,log.surface);
 const timing={feedbackDOM:mark.feedbackDOM??null,feedbackRAF:mark.feedbackRAF??null,applied:mark.applied,editable:mark.editable,
  write:null,decode:mark.decode,raf:mark.ready,surfaceUpper:visible?receipts.apply.screen.upper:null,f56:null,ten:null,play:null,export:null};
 for(const [k,n]of Object.entries(timing))if(n!==null)timing[k]=r(n);
 const t=Object.fromEntries(proof.tickets.map(t=>[t.action,r(t.totalMs)]));
 const durations=actor.stats.map(q=>[q.kind,r(q.ms)]),brackets=actor.loadStageBrackets.map(([a,b,k])=>[k,b===null?null:r(b-a)]);
 return {content,tag,card:b.card,resultSHA:rawFile(pathFor('result')),receipts:ops.length,context:context?.name||'unclassified',
  host:actor.host,hostCold:actor.hostCold,worker:actor.worker,models:actor.models,cache:actor.cache,sessionSHA:sha(b.entered.q.session),
  clocks:'one trusted CEP click per frame, milliseconds',timing,hostTickets:t,durations,brackets,
  screen:log.marks.map(({mark,screen})=>({frame:mark.frame,ready:r(mark.ready),...screen})),observedRoundtrip:visible,tests:log.surface,
  inputSHA:instance.inputSha,paramsSHA:proof.paramsSHA,fixtureStateClean:!log.clean.z.dirty,
  needsBranch:!!log.branch,notes:['The screen interval covers a compositor capture request, not an onset lower bound.',
   'Model load brackets include helper progress polling. These are not direct model profiler readings.',
   'This short trial omits full-resolution output checks, verified startup, playback and export. It cannot certify a speed ratio.']};
}
function distribution(values){return values.length?stats(values):null;}
function scoring(spec,results){
 const version=spec.order.find(r=>r.arm==='new')?.content;
 const planned=plan(version,spec.order.length/2).groups.find(g=>g.id===spec.id);
 A.deepEqual(spec,planned,'schedule must use the unmodified interleaved order');
 A(Array.isArray(results)&&results.length<=spec.order.length);
 const reason=[],seen=new Set(),hosts=new Set(),valid=[],members={old:[],new:[]};
 let prev=-Infinity;
 const median=a=>{const q=a.slice().sort((x,y)=>x-y),n=q.length;return (q[(n-1)>>1]+q[n>>1])/2;};
 function note(row,msg){reason.push({turn:row.turn,message:msg});}
 for(const [i,trial] of results.entries()){
  const row=spec.order[i];
  for(const [k,v]of Object.entries(row))A.equal(trial[k],v,'unexpected order, card or version');
  A(key(trial.rawSHA)&&!seen.has(trial.rawSHA),'duplicate receipt');seen.add(trial.rawSHA);
  const at=Date.parse(trial.at),end=Date.parse(trial.end);
  A(at>=prev&&end>=at,'overlap or reversed timestamps');prev=end;
  const group=members[trial.arm];group.push(trial);
  if(!trial.success){note(row,trial.cancelled?'cancelled':'failed');continue;}
  if(!trial.restored||trial.pending||!trial.visualProof){note(row,'missing recovery or quality evidence');continue;}
  const c=spec.regime;
  if(trial.host!==c.host||trial.cache!==c.cache||trial.models!==c.models||trial.worker!==c.worker&&!(trial.arm==='old'&&trial.worker==='legacy-no-worker')){
   note(row,'cache or process regime differs');continue;
  }
  if(trial.host==='externally-verified-fresh'){
   if(!key(trial.bootSHA)||!key(trial.processSHA)||hosts.has(trial.processSHA)){note(row,'fresh start unverified or repeated');continue;}
   hosts.add(trial.processSHA);
  }
  if(c.cache==='verified-hit'&&!(key(trial.warmupSHA)&&trial.warmupInput===trial.inputSHA&&trial.warmupSession===trial.sessionSHA)){
   note(row,'missing prior matching warm-up');continue;
  }
  if(c.name==='running-miss-existing-worker'&&trial.arm==='new'&&
    !(key(trial.warmupSHA)&&key(trial.warmupInput)&&trial.warmupInput!==trial.inputSHA&&trial.warmupSession===trial.sessionSHA)){
   note(row,'worker warm-up not isolated');continue;
  }
  const keys=['machineSHA','backgroundSHA','workloadSHA','inputSHA','paramsSHA','clockSHA','visualProof','sessionSHA'];
  if(!keys.every(k=>key(trial[k]))){note(row,'missing identity or quality reference');continue;}
  const g=valid[0];
  if(g&&keys.some(k=>k!=='sessionSHA'&&trial[k]!==g[k])){note(row,'different environment, parameters, quality or clock');continue;}
  for(const k of endpoints){
   const x=trial.ms[k];
   if(x!=null)A(Number.isFinite(x)&&x>=0,'non-finite or negative elapsed time');
  }
  for(const pair of [['feedbackDOM','feedbackRAF'],['decode','raf'],['raf','surfaceUpper'],['f56','ten']]){
   const [a,b]=pair.map(k=>trial.ms[k]);if(a!=null&&b!=null)A(a<=b,'reversed time');
  }
  valid.push(trial);
 }
 const complete=spec.order.length>=40&&results.length===spec.order.length&&valid.length===results.length&&!reason.length;
 const statsByArm={};
 for(const [arm,rows]of Object.entries(members)){
  const attempts=rows.length,success=rows.filter(r=>r.success).length,cancel=rows.filter(r=>!r.success&&r.cancelled);
  const waits=cancel.map(t=>t.waitMs).filter(t=>Number.isFinite(t)&&t>=0);
  const samples=valid.filter(t=>t.arm===arm);
  const peaks={};
  for(const k of ['rssMiB','gpuMiB','scratchMiB']){
   const values=rows.map(t=>t[k]).filter(n=>Number.isFinite(n)&&n>=0);
   peaks[k]={observed:values.length,max:values.length?Math.max(...values):null};
  }
  statsByArm[arm]={attempts,success,successRate:attempts?success/attempts:null,cancellations:cancel.length,
    cancelWait:distribution(waits),peaks,eligible:samples.length};
 }
 const fields={};
 for(const k of endpoints){ // medians use paired, unrounded observations only
  const gap=[],old=[],next=[];
  for(let j=0;j<spec.order.length/2;j++){
   const pair=valid.filter(z=>z.pair===j+1);
   if(pair.length!==2)continue;
   const a=pair.find(x=>x.arm==='old').ms[k],b=pair.find(x=>x.arm==='new').ms[k];
   if(!Number.isFinite(a)||!Number.isFinite(b))continue;
   old.push(a);next.push(b);gap.push(r(a-b));
  }
  const left=distribution(old),right=distribution(next);
  fields[k]={old:left,candidate:right,pairedDifference:distribution(gap),positivePairs:gap.filter(x=>x>0).length,
   ratio:complete&&old.length===spec.order.length/2&&right?.median>0?r(median(old)/median(next)):null};
 }
 return {id:spec.id,totalPlanned:spec.order.length,missing:spec.order.length-results.length,complete,statsByArm,reason,fields};
}
function main([mode,content,arg,flag,...rest]){
 A(!rest.length);
 let out;
 if(mode==='plan'){
  out=plan(content,Number(arg||20));console.log('schedule only',out.groups.length,'conditions,',out.count,'pairs per group');
  for(const g of out.groups)console.log(g.id,g.order.map(r=>r.arm==='old'?'A':'B').join(''));
 }else{
  A.equal(mode,'verify');out=verify(content,arg);console.log(JSON.stringify(out,null,1));
 }
 if(flag){
  A.match(flag,/^--record=[a-z][a-z0-9-]{2,20}$/);
  const f=child(child(current,'studio/rig',true),'pairs-'+flag.slice(9)+'.json');
  write(f,out);console.log(f,rawFile(f));
 }
 return out;
}
module.exports={plan,scoring,verify,surface,cases,endpoints};
if(require.main===module)main(process.argv.slice(2));
