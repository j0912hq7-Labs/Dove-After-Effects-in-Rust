'use strict';
// Offline diagnostic only. All windows use the same sample ownership as the
// shipping analyzer. These additional events never feed into the real panel.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../../Dove');
const Audio=require(path.join(root,'js/audio-analysis.js'));
const rates=[30,30000/1001,24];
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const digest=file=>sha(fs.readFileSync(file));
const exe=()=>path.resolve(process.env.CARGO_TARGET_DIR,'weak-v1'+(process.platform==='win32'?'.exe':''));
const code=['fetch.py','extra.rs','build.ps1','study.cjs','train.cjs','report.cjs','../../../Dove/js/audio-analysis.js','../../../Dove/wasm/audio.wasm','../../src/pcm.rs','../../src/lib.rs','../public-evaluation.py'];
const fingerprint=()=>Object.fromEntries(code.map(s=>[s,digest(path.resolve(__dirname,s))]));
const write=(file,v)=>fs.writeFileSync(file,JSON.stringify(v,null,2)+'\n',{flag:'wx'});
const json=file=>JSON.parse(fs.readFileSync(file));
const read=(base,name)=>json(path.join(base,name));
const save=(base,name,obj)=>write(path.join(base,name),obj);
function analyze(bytes){
 const windows=[],f=Audio.analyze(bytes,{continuous:true,onWindow:w=>windows.push(w)});
 const h=Audio.header(bytes,true),sr=h.rate,stride=h.channels*h.bits/8;
 const existing=[...f.candidates,...f.details,...f.echoes];
 const extra=[];
 let cost=0;
 for(const {start,end,first,last} of windows){
  const raw=bytes.subarray(h.start+start*stride,h.start+end*stride);
  const out=execFileSync(exe(),[sr,h.channels,h.bits,+h.little+2*h.float].map(String),
   {input:raw,windowsHide:true,encoding:'utf8',timeout:30000});
  const rows=out.trim().split(/\r?\n/),[us,count]=rows.shift().split(' ').map(Number);
  assert.equal(rows.length,count);cost+=us;
  for(const line of rows){
   const [pos,score]=line.split(' ').map(Number);
   assert(Number.isInteger(pos)&&pos>=0&&pos<end-start);
   const sample=start+pos;
   if(sample<first || sample>=last)continue;
   if(existing.some(v=>Math.abs(v.sample-sample)<.050*sr))continue;
   const x={time:sample/sr,sample,score,confidence:0.49,kind:'weak'};
   if(extra.length&&sample-extra.at(-1).sample<.045*sr){
    if(x.score>extra.at(-1).score)extra[extra.length-1]=x;
   }else extra.push(x);
  }
 }
 return {sr,duration:f.duration,windows:f.windows,cost,primary:f.candidates,extra};
}
// Measured recurrence only. The scan never generates a synthetic event. The
// center does not vote for itself and distant events have progressively less
// influence. Test a broad range of inter-attack times at 5 ms resolution.
function recurrence(primary,time){
 let best=0;
 const hits=primary.filter(v=>Math.abs(v.time-time)<=3.52&&Math.abs(v.time-time)>.22);
 if(hits.length<3)return 0;
 for(let step=55;step<=175;step++){
  const period=.005*step;
  const support=new Float64Array(9);
  for(const v of hits){
   const delta=v.time-time,j=Math.round(delta/period);
   if(j===0||Math.abs(j)>4)continue;
   const error=Math.abs(delta-j*period);
   const gate=.022+.004*Math.abs(j);
   if(error>gate)continue;
   support[j+4]=Math.max(support[j+4],Math.sqrt(v.confidence)*(1-.6*error/gate)/(1+.15*Math.abs(j)));
  }
  let sum=0;
  for(const s of support)sum+=s;
  best=Math.max(best,sum);
 }
 return best;
}
function sets(f){
 const weak=f.extra.map(x=>({...x,recurrence:recurrence(f.primary,x.time)}));
 const proposed=weak.filter(v=>v.score>=8.0);
 const periodic=proposed.filter(v=>v.recurrence>=1.4);
 const active=f.primary.filter(v=>v.confidence>=.6);
 const pulses=active.filter(v=>v.strength>=.72 || recurrence(active,v.time)>=1.4);
 const add=(a,b)=>[...a,...b].sort((x,y)=>x.time-y.time);
 return {release:f.primary,optional:add(f.primary,proposed),supported:add(f.primary,periodic),focused:add(pulses,periodic)};
}

function match(ref,candidates,sr){
 // Exact maximum-cardinality assignment on the time line. Among equally
 // large assignments, minimize total absolute label-to-onset distance.
 const m=candidates.length, width=m+1, n=ref.length;
 const dp=new Float64Array((n+1)*width),choice=new Uint8Array(dp.length);
 for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){
  const k=i*width+j,delta=Math.abs(ref[i-1]-candidates[j-1].time);
  dp[k]=dp[k-width];choice[k]=1;
  if(dp[k-1]>dp[k]){dp[k]=dp[k-1];choice[k]=2;}
  if(delta<=.0500000001 && dp[k-1-width]+n+1-delta>dp[k]){
   dp[k]=dp[k-1-width]+n+1-delta;choice[k]=3;
  }
 }
 const ids=new Array(n).fill(-1),used=new Set();
 let i=n,j=m;
 while(i&&j){
  const which=choice[i*width+j];
  if(which===1)i--;else if(which===2)j--;else{ids[--i]=--j;used.add(j);}
 }
 const pairs=ref.map((time,k)=>{
  const x=candidates[ids[k]],target=Math.round(time*sr);
  if(!x)return {time,target,miss:true};
  const fps=rates.map(rate=>{
   const fd=1/rate,frame=Math.round(x.time/fd),label=Math.round(time/fd);
   return {rate,label,frame,delta:frame-label,quantizationMs:(frame*fd-x.time)*1000};
  });
  return {time,target,sample:x.sample,onset:x.time,confidence:x.confidence,strength:x.strength,
   sampleError:x.sample-target,delayMs:(x.time-time)*1000,fps};
 });
 const unassigned=candidates.filter((_,i)=>!used.has(i)).map(b=>[b.sample,b.confidence]);
 return {pairs,unassigned};
}

function summarize(rows){
 const sec=rows.reduce((a,x)=>a+x.duration,0),r={tracks:rows.length,seconds:sec};
 for(const variant of ['release','optional','supported','focused']){
  const pairs=rows.flatMap(x=>x.scores[variant].pairs),hits=pairs.filter(x=>!x.miss),delay=hits.map(x=>Math.abs(x.delayMs)).sort((a,b)=>a-b);
  const extras=rows.reduce((a,x)=>a+x.scores[variant].unassigned.length,0);
  const signed=hits.map(x=>x.delayMs).sort((a,b)=>a-b);
  r[variant]={labels:pairs.length,within50:hits.length,sameFrame:rates.map((_,i)=>hits.filter(x=>x.fps[i].delta===0).length),
   misses:pairs.length-hits.length,extras,extraPerMinute:extras*60/sec,
   medianAbsoluteMs:delay[Math.floor(delay.length*.50)]??null,p95AbsoluteMs:delay[Math.floor(delay.length*.95)]??null,
   medianDelayMs:signed[Math.floor(signed.length*.50)]??null};
 }
 return r;
}
function score(name,f,labels){
 assert(labels.every((x,i)=>Number.isFinite(x)&&x>=0&&(!i||x>=labels[i-1])));
 assert(labels.length<5000);
 const rows=sets(f);
 const scores=Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,match(labels,v,f.sr)]));
 return {name,cost:f.cost,windows:f.windows,duration:f.duration,sampleRate:f.sr,scores};
}
function seal(base){
 const split=digest(path.join(base,'split.json'));
 assert.equal(split,'aa31f46af9b692882a026eb94e8635705e8e3dda2752831c5d5eb9a19be01249');
 const lock={study:'weak-v1',sealed:new Date().toISOString(),split,code:fingerprint(),exe:digest(exe()),node:process.version,
  development:'train.cjs only. No public recordings or labels used to choose thresholds.',
  branches:'Release ABI 10004, optional measured extras >=8.0, supported extras also require 1.4 local recurrence, focused also suppresses unreliable or unsupported original events unless strong. All extra samples are estimates of physical attacks. No invented beat grid.',
  annotations:'BRID published beats. GuitarSet JAMS beats. Secondary diagnostic of GuitarSet individual note_midi start times deduplicated only at identical instants, no clustering tolerance. Primary criterion unchanged from split.json.'};
 assert.equal(lock.code['../../../Dove/wasm/audio.wasm'],'5603c1f48b99debb8ffc714b740cc2ef6af6fb0eae6d50fdd0947851bd295f4f');
 save(base,'lock.json',lock);
}
function verify(base){
 const lock=read(base,'lock.json');
 assert.equal(lock.study,'weak-v1');
 assert.equal(lock.split,digest(path.join(base,'split.json')));
 assert.deepEqual(lock.code,fingerprint());
 return lock;
}
if(require.main===module){
 const [cmd,dir]=process.argv.slice(2);assert.equal(cmd,'seal');
 seal(path.resolve(dir));
}
module.exports={analyze,sets,summarize,score,digest,save,read,verify,sha,exe};
