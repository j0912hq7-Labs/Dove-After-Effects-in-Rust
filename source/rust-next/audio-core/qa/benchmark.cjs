'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const {openTestSpace,runtime}=require('./common.cjs');
const [baseline,pcm,report]=process.argv.slice(2);
const product=path.resolve(__dirname,'../../Dove');
const src=[baseline,product];
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const input=fs.readFileSync(pcm);
const features=src.map(p=>require(path.join(p,'js/audio-analysis.js')));
const runners=src.map(p=>require(path.join(p,'js/audio-runner.js')));
const {folder,close}=openTestSpace();
const fd=1/30;
const rows={oldDirect:[],newDirect:[],oldCold:[],newCold:[],newWarm:[],newPlan:[]};
const worker=[];
function summary(list){
 const sorted=list.slice().sort((a,b)=>a-b),n=sorted.length;
 return {n,minMs:sorted[0],p50Ms:sorted[Math.ceil(n*.5)-1],p95Ms:sorted[Math.ceil(n*.95)-1],maxMs:sorted.at(-1)};
}
async function main(){
 const file=path.join(folder,'8s.wav');
 fs.writeFileSync(file,input,{flag:'wx'});
 const dirs=src.map((_,i)=>path.join(folder,String(i)));
 const exes=src.map((source,i)=>runtime(dirs[i],source));
 assert.equal(hash(exes[0]),hash(exes[1]));
 function capture(k,t){rows[k].push(performance.now()-t);}
 const options={timeOrigin:0,frameDuration:fd};
 const first=[];
 for(let i=0;i<3;i++)for(const j of [0,1])first[j]=features[j].analyze(input,options);
 for(let i=0;i<32;i++){
  for(const j of i%2?[1,0]:[0,1]){
   const t=performance.now();const f=features[j].analyze(input,options);
   capture(j?'newDirect':'oldDirect',t);assert.equal(f.candidates.length,first[j].candidates.length);
  }
 }
 for(let i=0;i<20;i++){
  for(const j of i%2?[1,0]:[0,1]){
   const t=performance.now();
   const f=await runners[j].analyze({...options,file,root:dirs[j]});
   capture(j?'newCold':'oldCold',t);
   assert.equal(f.candidates.length,first[j].candidates.length);
  }
 }
 const rec=x=>{if(x.pid)worker.push({pid:x.pid,reused:x.reused,id:x.id});};
 const fast={root:dirs[1],persistent:true,...options,file};
 const initial=await runners[1].analyze(fast,rec);
 for(let i=0;i<32;i++){
  const t=performance.now();
  const f=await runners[1].analyze(fast,rec);
  capture('newWarm',t);assert.equal(f.candidates.length,initial.candidates.length);
  const now=performance.now();
  const x=f.candidates.find(b=>b.time>.25&&b.time<f.duration-.25);
  const timing=await runners[1].planBeat({root:dirs[1],context:{cut:Math.round(x.time/fd)*fd,frameDuration:fd,firstFrame:0,lastFrame:Math.floor(f.duration/fd)},beats:f.candidates,plan:{}},rec);
  capture('newPlan',now);
  assert.equal(timing.synced,true);
 }
 assert.equal(new Set(worker.map(x=>x.id)).size,worker.length);
 assert.equal(new Set(worker.map(x=>x.pid)).size,1);
 const stats=Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,summary(v)]));
 const data={input:hash(pcm),name:path.basename(pcm),duration:first[1].duration,rate:first[1].sampleRate,
  core:hash(path.join(product,'wasm/audio.wasm')),js:src.map(d=>hash(path.join(d,'js/audio-analysis.js'))),
  node:process.version,workerVersion:cp.execFileSync(exes[0],['-v'],{encoding:'utf8',windowsHide:true}).trim(),
  runtime:hash(exes[0]),candidates:first.map(f=>f.candidates.length),stats,worker,rows};
 fs.writeFileSync(report,JSON.stringify(data,null,2),{flag:'wx'});
 console.log(JSON.stringify({...data,worker:undefined,rows:undefined}));
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{runners[1].releaseWorker();await close();});
