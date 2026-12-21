'use strict';
// Offline judgment of immutable predictions. Does not read WAV inputs or rerun the detector.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const {sha,digest,init}=require('./audio-audit-predict.cjs');
const rates=[30,24,25,2997/100,30000/1001],epsilon=1e-12;
function parse(bytes,corpus){
 const text=bytes.toString('utf8').replace(/^\ufeff/,'').trim();
 if(corpus==='BRID')return {beat:text.split(/\r?\n/).map(line=>Number(line.trim().split(/[\s,;]+/)[0]))};
 assert.equal(corpus,'GuitarSet');
 const annotations=JSON.parse(text).annotations;
 const times=ns=>annotations.filter(x=>x.namespace===ns).flatMap(x=>Array.isArray(x.data)?x.data.map(t=>Number(t.time)):x.data.time.map(Number));
 const beat=times('beat');
 return {beat:beat.length?beat:times('beat_position'),note:[...new Set(times('note_midi'))]};
}
// Non-crossing match. Objective maximizes count then minimizes sum of absolute errors.
// For ties within 1e-12 s the earlier feasible interval is retained.
function pair(times,candidates,sr){
 const n=times.length,m=candidates.length,stride=m+1,len=(n+1)*stride;
 assert(len<4000000);
 const hits=new Uint32Array(len),cost=new Float64Array(len),op=new Uint8Array(len);
 for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){
  const k=i*stride+j,l=k-1,u=k-stride,d=u-1;
  const best=hits[l]>hits[u]||hits[l]===hits[u]&&cost[l]<cost[u]-epsilon?l:u;
  hits[k]=hits[best];cost[k]=cost[best];op[k]=best===l?1:2;
  const gap=Math.abs(times[i-1]-candidates[j-1][0]/sr);
  if(gap<=.05+epsilon&&(hits[d]+1>hits[k]||hits[d]+1===hits[k]&&cost[d]+gap<cost[k]-epsilon)){
    hits[k]=hits[d]+1;cost[k]=cost[d]+gap;op[k]=3;
  }
 }
 const result=times.map(()=>-1);
 for(let i=n,j=m;i>0&&j>0;){
  const cmd=op[i*stride+j];
  if(cmd===3){result[--i]=--j;}else if(cmd===2)i--;else j--;
 }
 assert.equal(result.filter(x=>x>=0).length,hits[len-1]);
 return result;
}
const finiteAsc=(arr)=>arr.every((x,i)=>Number.isFinite(x)&&x>=0&&(!i||x>arr[i-1]));
function detect(times,candidates,sr,frame){
 assert(finiteAsc(times)&&finiteAsc(candidates.map(e=>e[0])));
 const map=pair(times,candidates,sr),ms=[];
 const counts={expected:times.length,candidates:candidates.length,matched:0,unassigned:0,reliable:0,reliableFrame30:0,early30:0,late30:0};
 for(const rate of rates)counts['exact'+rate]=0;
 for(let i=0;i<times.length;i++){
  const index=map[i];if(index<0)continue;
  const [sample,confidence]=candidates[index],target=times[i],t=sample/sr;
  counts.matched++;ms.push((t-target)*1000);
  for(const rate of rates)counts['exact'+rate]+=Number(frame(t,1/rate)===frame(target,1/rate));
  const diff=frame(t,1/30)-frame(target,1/30);
  if(confidence>=.6){counts.reliable++;if(!diff)counts.reliableFrame30++;}
  if(diff<0)counts.early30++;else if(diff>0)counts.late30++;
 }
 counts.unassigned=candidates.length-counts.matched;
 return {counts,map,ms};
}
function probe(times,r,frame){
 const groups={};
 function record(group,i,head){
  if(head<0||head>=r.heads.length)return;
  const c=groups[group]??={count:0,noEvent:0,lowConfidence:0,windowConflict:0,selected:0,within50:0,exact30:0,offTarget:0};
  c.count++;
  const x=r.heads[head];if(x<0){c[{[-1]:'noEvent',[-2]:'windowConflict',[-3]:'lowConfidence'}[x]]++;return;}
  c.selected++;
  if(Math.abs(x/r.sr-times[i])<=.05+epsilon)c.within50++;else c.offTarget++;
  if(frame(x/r.sr,1/30)===frame(times[i],1/30))c.exact30++;
 }
 for(const [i,t] of times.entries())for(const delta of [-2,0,2])record('offset'+delta,i,frame(t,1/30)+delta);
 let skipped=0;
 for(let head=15;head<r.heads.length;head+=30){
  let i=-1,error=Infinity;
  for(const [j,t] of times.entries()){const gap=Math.abs(t-head/30);if(gap<error-epsilon){i=j;error=gap;}}
  if(error<=.2+epsilon)record('grid',i,head);else skipped++;
 }
 return {groups,skipped};
}
function add(into,from){for(const [k,n] of Object.entries(from))into[k]=(into[k]||0)+n;}
const quant=(list,q)=>list.length?list[Math.ceil(q*list.length)-1]:null;
function summary(ms){
 const abs=ms.map(Math.abs).sort((a,b)=>a-b);
 return {medianMs:quant(ms.slice().sort((a,b)=>a-b),.5),medianAbsMs:quant(abs,.5),p95AbsMs:quant(abs,.95)};
}
function judge(predictions,readLabels,frame){
 const totals={},records={},heads={},examples={};
 for(const [name,r] of Object.entries(predictions.tracks)){
  const raw=readLabels(name,r.corpus),sid=records[name]={};
  for(const [role,list] of Object.entries(parse(raw,r.corpus))){
   const group=r.corpus+'-'+role,g=totals[group]??={tracks:0,seconds:0,outsideRecording:0,methods:{}};
   assert(list.length>0);list.sort((a,b)=>a-b);assert(finiteAsc(list));
   g.tracks++;g.seconds+=r.seconds;g.outsideRecording+=list.filter(t=>t>=r.seconds).length;
   const data=sid[role]={times:list,methods:{}};
   for(const method of ['legacy','rust','continuous']){
    const rows=r[method],d=detect(list,rows,r.sr,frame),a=g.methods[method]??={counts:{},errors:[]};
    add(a.counts,d.counts);a.errors.push(...d.ms);
    data.methods[method]={counts:d.counts,indices:d.map,...summary(d.ms)};
   }
   if(role==='beat'){
    const probes=data.heads=probe(list,r,frame),overall=heads[group]??={skipped:0};
    overall.skipped+=probes.skipped;
    for(const [k,v] of Object.entries(probes.groups))add(overall[k]??={},v);
    for(const [i,t] of list.entries()){
      const row=r.rust[data.methods.rust.indices[i]],head=frame(t,1/30),chosen=r.heads[head];
      if(!(head>=7&&head<r.heads.length-7))continue;
      const detected=row?frame(row[0]/r.sr,1/30):null;
      const actual=chosen>=0?frame(chosen/r.sr,1/30):null;
      const status=actual===head?'exact':detected===null?'unmatched':detected!==head?'differentFrame':row[1]<.60?'lowConfidence':'otherSelection';
      const examplesIn=(examples[group]??={})[status]??=[];
      if(examplesIn.length<3)examplesIn.push({name,referenceIndex:i,t,head,detected,matchSample:row?.[0]??null,confidence:row?.[1]??null,chosen,actual});
    }
   }
  }
 }
 for(const g of Object.values(totals))for(const a of Object.values(g.methods)){
  Object.assign(a,summary(a.errors));delete a.errors;
  a.unassignedMinute=a.counts.unassigned*60/g.seconds;
 }
 const gate={};
 for(const [name,g] of Object.entries(totals))if(name.endsWith('-beat')){
  const a=g.methods.legacy.counts,b=g.methods.rust.counts;
  gate[name]={matched:b.matched>=a.matched,exact30:b.exact30>=a.exact30,unassigned:b.unassigned<=a.unassigned};
 }
 const passed=Object.values(gate).every(x=>Object.values(x).every(Boolean));
 return {totals,heads,examples,gate,passed,records};
}
function main(){
 os.setPriority(0,10);
 const [arg,action]=process.argv.slice(2);
 if(arg==='test'){
  assert.deepEqual(pair([.047,.098],[[.003*1000],[.067*1000]],1000),[0,1]);
  assert.deepEqual(pair([0,.1],[[50]],1000),[0,-1]);
  assert.deepEqual(pair([0,.1],[[51]],1000),[-1,0]);assert.deepEqual(pair([1],[],1000),[-1]);
  assert.deepEqual(pair([1],[[980],[1020],[1051]],1000),[0]);
  const frame=(t,fd)=>Math.round(t/fd);
  const s=detect([1,.1+1],[[1000,.4],[1120,.6],[1190,.9]],1000,frame);
  assert.deepEqual([s.counts.matched,s.counts.exact30,s.counts.unassigned,s.counts.reliable,s.counts.reliableFrame30],[2,1,1,1,0]);
  const a=probe([.5,1.5],{sr:100,heads:Array.from({length:60},(_,i)=>i===15?50:-3)},frame);
  assert.equal(a.groups.grid.count,2);assert.equal(a.groups.grid.exact30,1);assert.equal(a.groups.grid.lowConfidence,1);
  console.log('ordered pairs, exact 50ms, duplicate tie, no candidate, confidence and fixed grid passed');return;
 }
 assert(['judge','replay'].includes(action));
 const dir=path.resolve(arg);assert.equal(path.basename(dir),'audio-audit');assert.equal(fs.realpathSync(dir),dir);
 const file=p=>path.join(dir,p),json=p=>JSON.parse(fs.readFileSync(file(p))),hash=p=>digest(file(p));
 const freeze=json('freeze.json');assert.equal(freeze.stamp.judge,digest(__filename));
 assert.equal(freeze.stamp.predict,digest(require.resolve('./audio-audit-predict.cjs')));
 for(const [k,h] of Object.entries(freeze.frozen))assert.equal(hash(k),h);
 const {Audio}=init(json('protocol.json'));
 const labels=json('labels.json'),predictions=json('predictions.json'),pin=json('predictions.sha256.json');
 assert.equal(labels.freeze,hash('freeze.json'));assert.equal(predictions.freeze,labels.freeze);
 assert.equal(pin.sha256,hash('predictions.json'));assert.equal(pin.inputs,hash('inputs.json'));
 assert.equal(labels.predictions,pin.sha256);assert.equal(json('labels.sha256.json').sha256,hash('labels.json'));
 assert.deepEqual(Object.keys(labels.tracks).sort(),Object.keys(predictions.tracks).sort());
 const get=(name,corpus)=>{
  const label=labels.tracks[name];assert.match(name,/^[A-Za-z0-9_#-]+$/);assert.equal(label.corpus,corpus);
  assert.equal(label.local,'labels/'+name+(corpus==='BRID'?'.beats':'.jams'));
  const p=file(label.local);assert.equal(fs.realpathSync(p),p);
  const b=fs.readFileSync(p);assert.equal(sha(b),label.sha256);return b;
 };
 const {records,...result}=judge(predictions,get,Audio.eventFrame);
 const full={labels:hash('labels.json'),predictions:pin.sha256,...result,records};
 for(const [k,obj] of [['results.json',full],['summary.json',result]]){
   const text=JSON.stringify(obj,null,2)+'\n';
   if(action==='replay')assert.equal(sha(Buffer.from(text)),hash(k));else fs.writeFileSync(file(k),text,{flag:'wx'});
 }
 console.log('scores',hash('results.json'),result.gate,'improvement gate',result.passed);
}
module.exports={parse,pair,detect,probe,judge,summary};
if(require.main===module)main();
