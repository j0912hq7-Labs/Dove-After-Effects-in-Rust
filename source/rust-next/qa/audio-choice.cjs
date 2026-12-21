'use strict';
// Diagnostic only, after labels are known. Measure the released detector and
// timing API on local 8-second views. No extra detector, no guessed grid.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const audio=require('../Dove/js/audio-analysis.js');
const base=path.resolve(process.argv[2]),tag=process.argv[3]||'choice-retrospective';
assert.match(tag,/^[a-z0-9_-]+$/);
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=p=>fs.readFileSync(p),file=s=>path.join(base,s);
const json=s=>JSON.parse(read(file(s)));
const manifest=json('audio-manifest.json');
for(const rel of ['Dove/js/audio-analysis.js','Dove/wasm/audio.wasm']){
 assert.equal(sha(read(path.join(__dirname,'..',rel))),manifest.files.find(x=>x.path===rel).sha256.toLowerCase());
}
function proof(name){
 const bytes=read(file(name));
 assert.equal(sha(bytes),manifest.evidence.find(x=>x.path===name).sha256.toLowerCase());return JSON.parse(bytes);
}
const primary=proof('public-verified.json'),second=proof('weak-v1/held-out-matches.json');
const firstAssets=proof('public-evaluation/assets.json').files,secondAssets=proof('weak-v1/assets.json').files;
const jobs=[
 ...primary.cases.map(s=>({name:s.name,kind:s.source,root:'public-evaluation',sha:firstAssets[s.name+'.wav'].sha256,times:s.primary.pairs.map(v=>v.time)})),
 ...second.results.map(s=>({name:s.name,kind:s.name.startsWith('BRID-')?'BRID':'GuitarSet',root:'weak-v1/inputs',sha:secondAssets[s.name+'.wav'].sha256,times:s.scores.release.pairs.map(v=>v.time)}))
];
assert.equal(jobs.length,51);
assert.equal(jobs.reduce((sum,x)=>sum+x.times.length,0),2410);
const fps=30,fd=1/fps,conditions=[-2,0,2],manual={frames:12,lengthMode:'manual'};
const filename=tag+'.json';
assert(!fs.existsSync(file(filename)));
function view(source,h,a,b){
 assert(h.little&&h.format==='WAV'&&h.rate%fps===0);
 const stride=h.channels*h.bits/8,start=a*(h.rate/fps),end=Math.min(h.frames,b*(h.rate/fps)),n=(end-start)*stride;
 assert(start>=0&&end>start&&end-start<=h.rate*8);
 const bytes=Buffer.alloc(44+n+(n&1));
 bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);
 bytes.writeUInt16LE(h.float?3:1,20);bytes.writeUInt16LE(h.channels,22);bytes.writeUInt32LE(h.rate,24);
 bytes.writeUInt32LE(h.rate*stride,28);bytes.writeUInt16LE(stride,32);bytes.writeUInt16LE(h.bits,34);
 bytes.write('data',36);bytes.writeUInt32LE(n,40);source.copy(bytes,44,h.start+start*stride,h.start+end*stride);
 return audio.analyze(bytes,{timeOrigin:a*fd,frameDuration:fd});
}
function examine(source,h,seconds,shift){
 const total=Math.ceil(h.frames*fps/h.rate),label=Math.round(seconds/fd);
 const head=Math.min(Math.max(0,label+shift),total-1),a=Math.max(0,head-120),b=Math.min(total,head+120);
 const f=view(source,h,a,b),ctx={frameDuration:fd,cut:head*fd,firstFrame:0,lastFrame:total};
 const list=f.candidates.concat(f.details).sort((a,b)=>a.time-b.time);
 const near=list.filter(v=>Math.abs(v.time-ctx.cut)<=.55+1e-9);
 const shortlist=near.slice().sort((x,y)=>Math.abs(x.time-ctx.cut)-Math.abs(y.time-ctx.cut)||y.confidence-x.confidence);
 function plan(options,events){
  try{
   const t=audio.plan(ctx,events,{...manual,...options});
   if(!t.synced)return {status:t.warning};
   const error=Math.round(t.peak/fd)-label;
   return {status:'ok',sample:t.sample,seconds:t.sampleTime,error,match:error===0&&Math.abs(t.sampleTime-seconds)<=.05+1e-9};
  }catch(e){if(e.code!=='TIMING_CONFLICT')throw e;return {status:'boundary'};}
 }
 const automatic=plan({rule:'nearest'},f.candidates),strong=plan({rule:'strongest'},f.candidates);
 const supported=near.filter(v=>Math.abs(v.time-seconds)<=.05+1e-9);
 const choices=[];
 for(const v of supported){
  const offset=label-v.frame;
  if(Math.abs(offset)>1)continue;
  const t=plan({lockedSample:v.sample,offsetFrames:offset},list);
  if(t.status==='boundary')continue;
  assert(t.match&&t.sample===v.sample);
  choices.push({rank:shortlist.indexOf(v)+1,originalPosition:near.indexOf(v)+1,offset,sample:v.sample,seconds:v.time,
   confidence:v.confidence,strength:v.strength,kind:v.kind,weak:v.confidence<.6});
 }
 if(automatic.match)assert(choices.some(v=>v.offset===0&&v.sample===automatic.sample));
 const autoOffset=choices.find(x=>x.sample===automatic.sample);
 return {seconds,label,shift,head,a,b,available:near.length,eligible:supported.length,automatic,strong,choices,
  sameAutoWithOffset:!!autoOffset,
  clamped:head!==label+shift};
}
function quantile(values,q){
 if(!values.length)return null;
 const sorted=values.slice().sort((a,b)=>a-b);
 return sorted[Math.floor((sorted.length-1)*q)];
}
function metrics(rows){
 const n=fn=>rows.filter(fn).length;
 const available=rows.map(v=>v.available);
 const manual=v=>v.choices.length>0;
 const top3=v=>v.choices.some(x=>x.rank<=3);
 const picks=v=>v.choices.some(x=>x.offset===0);
 return {n:rows.length,clamped:n(v=>v.clamped),auto:n(v=>v.automatic.match),strong:n(v=>v.strong.match),
  either:n(v=>v.automatic.match||v.strong.match),sameAutoWithOffset:n(v=>v.sameAutoWithOffset),
  anyNoOffset:n(picks),anyAdjacent:n(manual),restoreAdjacent:n(v=>!v.automatic.match&&manual(v)),
  boostAnotherChoice:n(v=>!v.sameAutoWithOffset&&manual(v)),top3:n(top3),first3InTime:n(v=>v.choices.some(x=>x.originalPosition<=3)),
  nearestOnly:n(v=>v.choices.some(x=>x.rank===1)),weakEssential:n(v=>manual(v)&&v.choices.every(x=>x.weak)),
  noAcousticMatch:n(v=>!v.eligible),blockedOrTwo:n(v=>v.eligible&&!manual(v)),
  medianCandidates:quantile(available,.50),p95Candidates:quantile(available,.95)};
}
const cases=[];
const start=performance.now();
for(const job of jobs){
 assert.equal(path.basename(job.name),job.name);
 const bytes=read(file(job.root+'/'+job.name+'.wav'));assert.equal(sha(bytes),job.sha.toLowerCase());
 const h=audio.header(bytes,true);
 const rows=job.times.flatMap(t=>conditions.map(shift=>examine(bytes,h,t,shift)));
 cases.push({name:job.name,kind:job.kind,sha:job.sha,rate:h.rate,rows});
 console.log(job.kind,job.name,rows.length);
}
const summary={};
for(const kind of [...new Set(cases.map(v=>v.kind))]){
 const rows=cases.filter(v=>v.kind===kind).flatMap(v=>v.rows);
 summary[kind]=Object.fromEntries(conditions.map(s=>[String(s),metrics(rows.filter(v=>v.shift===s))]));
}
const report={kind:'retrospective, window-specific, reference known to evaluator only',
 scriptSha:sha(read(__filename)),manifest:sha(read(file('audio-manifest.json'))),
 abi:audio.ABI,node:process.version,ms:performance.now()-start,fps,manual,
 windows:cases.reduce((a,c)=>a+c.rows.length,0),summary,cases};
fs.writeFileSync(file(filename),JSON.stringify(report)+'\n',{flag:'wx'});
console.log(JSON.stringify({windows:report.windows,seconds:report.ms/1000,summary}));
