'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const product=path.resolve(__dirname,'../../Dove');
const Audio=require(path.join(product,'js/audio-analysis.js'));
const proof=path.resolve(process.argv[2]),root=path.join(proof,'public-evaluation');
const registry=JSON.parse(fs.readFileSync(path.join(proof,'holdout-before-labels.json')));
const digest=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
const assets=JSON.parse(fs.readFileSync(path.join(root,'assets.json'))).files;
const names=fs.readdirSync(root).filter(name=>name.endsWith('.wav')).sort();
const wasm=path.join(product,'wasm/audio.wasm');
assert.equal(digest(wasm),registry.files.find(x=>x.name==='audio.wasm').sha256);
assert.equal(digest(path.join(product,'js/audio-analysis.js')),registry.files.find(x=>x.name==='audio-analysis.js').sha256);
const rates=[30,30000/1001,24];
const cases=[];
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
function atCursor(labels,f,d){
 const fd=1/30;
 return labels.map(time=>{
  const frame=Math.round(time/fd),cut=frame*fd;
  const c={frameDuration:fd,cut,firstFrame:0,lastFrame:Math.floor(d/fd)};
  const candidates=f.candidates.filter(b=>Math.abs(b.time-cut)<=4);
  try{
   const t=Audio.plan(c,candidates,{});
   if(!t.synced)return {time,frame,status:t.warning};
   return {time,frame,status:'synced',sample:t.sample,confidence:t.confidence,deltaFrame:Math.round(t.peak/fd)-frame,delayMs:(t.sampleTime-time)*1000};
  }catch(e){
   if(e.code!=='TIMING_CONFLICT')throw e;
   return {time,frame,status:e.code};
  }
 });
}
function summary(inputs){
 const count=inputs.reduce((a,x)=>a+x.length,0),duration=inputs.reduce((a,x)=>a+x.duration,0);
 const result={tracks:inputs.length,duration,labels:count,windows:inputs.reduce((a,x)=>a+x.windows,0)};
 for(const key of ['primary','reliable']){
  const pairs=inputs.flatMap(x=>x[key].pairs),hits=pairs.filter(x=>!x.miss),d=hits.map(p=>Math.abs(p.delayMs)).sort((a,b)=>a-b);
  const extra=inputs.reduce((a,x)=>a+x[key].unassigned.length,0);
  const stat={within50ms:hits.length,unassigned:extra,all:hits.length+extra,miss:count-hits.length,
   recall:hits.length/count,precision:hits.length/(hits.length+extra),medianAbsoluteMs:d[Math.floor(d.length*.5)],p95AbsoluteMs:d[Math.floor(d.length*.95)]};
  for(const [i,rate]of rates.entries())stat['sameAt'+rate.toFixed(3)]=hits.filter(x=>x.fps[i].delta===0).length;
  result[key]=stat;
 }
 const cursors=inputs.flatMap(x=>x.cursor);
 result.cursor={exact:cursors.filter(x=>x.deltaFrame===0).length,within50ms:cursors.filter(x=>Math.abs(x.delayMs)<=50).length,
  manual:cursors.filter(x=>x.status!=='synced'&&x.status!=='TIMING_CONFLICT').length,conflict:cursors.filter(x=>x.status==='TIMING_CONFLICT').length};
 return result;
}

for(const wav of names){
 const schubert=wav.startsWith('Schubert_'),stem=wav.slice(0,-4);
 const audioPath=path.join(root,wav),labelPath=path.join(root,stem+(schubert?'.csv':'_gt.csv'));
 for(const file of [audioPath,labelPath])assert.equal(digest(file).toLowerCase(),assets[path.basename(file)].sha256);
 const lines=fs.readFileSync(labelPath,'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/);
 if(schubert)assert.equal(lines.shift(),'start;measure');
 const times=lines.map(line=>Number(line.split(';')[0]));
 assert.ok(times.every((v,i)=>Number.isFinite(v)&&v>=0&&(!i||v>=times[i-1])));
 const t0=performance.now();
 const f=Audio.analyzeFile(audioPath,{frameDuration:1/30});
 const ms=performance.now()-t0;
 const c={name:stem,source:schubert?'SWD':'ARTBeaT',audioSha:digest(audioPath),labelSha:digest(labelPath),
  rate:f.sampleRate,duration:f.duration,windows:f.windows,ms,length:times.length,details:f.details.length,echoes:f.echoes.length,
  primary:match(times,f.candidates,f.sampleRate),reliable:match(times,f.candidates.filter(b=>b.confidence>=.6),f.sampleRate),
  cursor:atCursor(times,f,f.duration)};
 c.summary=summary([c]);cases.push(c);
}
const art=cases.filter(x=>x.source==='ARTBeaT'),swd=cases.filter(x=>x.source==='SWD');
assert.equal(art.length,25);assert.equal(swd.length,2);
const report={wasm:digest(wasm),protocol:digest(path.join(proof,'holdout-before-labels.json')),node:process.version,
 artbeat:summary(art),guitarAndPiano:summary(art.filter(x=>/^(17|18|25)_/.test(x.name))),
 syncopated:summary(art.filter(x=>/^24_/.test(x.name))),schubert:summary(swd),cases};
const dest=path.join(proof,process.argv[3]||'public-results.json');
fs.writeFileSync(dest,JSON.stringify(report,null,2),{flag:'wx'});
console.log(JSON.stringify({...report,cases:undefined}));
