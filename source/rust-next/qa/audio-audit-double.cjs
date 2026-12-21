'use strict';
// Read-only synthetic regression. No AEP, user input, CEP, private song or host.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const A=require('../Dove/js/audio-analysis.js'),T=require('../Dove/js/timing-plan.js');
const {clip}=require('./audio-audit-predict.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function data(p,limit=7000000){
 const s=fs.lstatSync(p);assert(s.isFile()&&!s.isSymbolicLink()&&fs.realpathSync(p)===p&&s.size<=limit);
 return fs.readFileSync(p);
}
const json=(p,expected)=>{const raw=data(p);if(expected)assert.equal(sha(raw),expected);return JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,''));};
const code=file=>sha(data(path.resolve(__dirname,'../Dove',file)));
const fps=2997/100,fd=1/fps,sr=48000;
const number=sample=>Math.floor((2*sample*2997+sr*100)/(2*sr*100));
const count=(xs,p)=>xs.filter(p).length;
const summary=(rows,field)=>{
 const z=rows.map(r=>r[field]-r.expected);
 return {count:rows.length,within50:count(z,t=>Math.abs(t)<=sr*.050),sameFrame:count(rows,t=>number(t[field])===t.frame),
  sameSample:count(z,t=>!t),within1:count(z,t=>Math.abs(t)<=1),within2:count(z,t=>Math.abs(t)<=2),maxSamples:Math.max(...z.map(Math.abs))};
};
function plan(rows,frame,manual=true,lock=null){
 const context={frameDuration:fd,firstFrame:0,lastFrame:1000,cut:frame*fd,pointer:frame*fd};
 const o={lengthMode:manual?'manual':'auto',frames:12,offsetFrames:0,rule:'nearest',lockedSample:lock};
 try{
  const a=A.plan(context,rows,o);
  return a.synced?{sample:a.sample,frame:a.candidateFrame,frames:a.frames}:{warning:a.warning};
 }catch(e){if(e.code==='TIMING_CONFLICT')return {warning:e.code};throw e;}
}
function one(i,root,prior,micro,archive){
 const tag='double-'+i,stem=path.join(root,'night-cases',tag),meta=json(stem+'.json'),raw=data(stem+'.wav');
 const base=prior.groups.find(t=>t.tag===tag),mid=micro.frames.filter(t=>t.tag===tag);
 const older=archive.cases.find(t=>t.tag===tag),h=A.header(raw,true);
 assert(meta.tag===tag&&meta.type==='double'&&meta.source==='Synthesized original score. No imported audio.');
 assert.equal(meta.sr,sr);assert.equal(meta.fd,fd);assert.equal(meta.n,h.frames);assert.equal(meta.sha,sha(raw));
 assert.equal(meta.sha,base.sha);assert.equal(meta.sha,older.sha);assert.equal(base.expected,95);
 assert.deepEqual(base.markers,mid.map(t=>t.old));assert.equal(meta.events.length,95);
 const features=A.analyze(raw,{continuous:true,frameDuration:fd}),marks=features.candidates;
 assert.equal(marks.length,95);assert.equal(features.windows,6);
 const byPointer=(frame)=>{
  const first=Math.max(0,frame-Math.floor(4*fps)),end=Math.min(1000,frame+Math.floor(4*fps));
  const ctx={cut:frame*fd,frameDuration:fd,firstFrame:0,lastFrame:1000,trimmedStart:first>0,trimmedEnd:end<1000};
  const info={windowStart:first*fd,windowEnd:end*fd,context:ctx,frameCount:1000};
  const start=T.firstSample(first*fd,sr),last=T.firstSample(end*fd,sr),buf=clip(raw,h,start,last);
  const f=T.forWindow(T.alignMix(A.analyze(buf,{timeOrigin:first*fd,frameDuration:fd}),info),ctx,info);
  return {first,end,start,candidates:f.candidates,details:f.details};
 };
 const rows=meta.events.map(({at:expected,frame},j)=>{
  const marker=marks[j],sample=marker.sample,old=base.markers[j];
  assert.equal(mid[j].expected,expected);assert.equal(older.pairs[j].expected,expected);
  assert.equal(older.pairs[j].sample,sample);assert.equal(marker.frame,number(sample));assert.equal(frame,number(expected));
  assert(Math.abs(sample-expected)<=sr*.05&&Math.abs(old-expected)<=sr*.05);
  const row={i:j,expected,frame,old,oldFrame:number(old),sample,measured:marker.frame,confidence:marker.confidence,
   kind:marker.kind,automatic:plan(marks,frame,false),at:plan(marks,frame),early:plan(marks,frame-2),late:plan(marks,frame+2)};
  const lock=plan(marks,frame,true,sample);assert.equal(lock.sample,sample);assert.equal(lock.frame,number(sample));
  if(row.at.frame!==frame||row.oldFrame!==frame||marker.confidence<.6){
   const focus=byPointer(frame),x=focus.candidates.find(b=>number(b.sample+focus.start)===frame);
   const auto=plan(focus.candidates,frame,false),manual=plan(focus.candidates,frame);
   const explicit=x?plan(focus.candidates,frame,true,x.sample):null;
   const nearby=focus.candidates.filter(b=>Math.abs(b.time-frame*fd)<=.55+1e-9).map(b=>[b.sample+focus.start,b.frame,b.confidence]);
   row.focus={window:[focus.first,focus.end],sampleOrigin:focus.start,manual,auto,explicit,nearby};
  }
  return row;
 });
 assert.equal(summary(rows,'old').sameFrame,base.new.frame);
 assert.equal(summary(rows,'sample').sameFrame,older.summary.frame);
 return {tag,lag:meta.lag,fd,sr,wav:meta.sha,truth:sha(data(stem+'.json')),windows:features.windows,echoes:features.echoes.length,rows};
}
function verify(dir){
 const here=path.resolve(dir);assert.equal(path.basename(here),'audio-audit');assert.equal(fs.realpathSync(here),here);
 const root=path.resolve(here,'../../20261218-rewrite/rust');
 const archive=path.resolve(here,'../audio/score4.json');
 const cases=path.join(root,'pair-cases.json'),tune=path.join(root,'micro-test.json');
 const base=json(cases,'ff42c44b1c898253f7456fed1178cc692b9076d2b47eb1c13e27eba71ea336ff');
 const micro=json(tune,'06c644c5058a04ebf4cba18bc1491c1be6a30e785e921bd63b7ee5ca90446b58');
 const mid=json(archive,'d167c4e25e5d856978361a13871c43d5443a699c4cfa23e2d09b2e2d5e685498');
 const programs=Object.fromEntries(['js/audio-analysis.js','js/timing-plan.js','wasm/audio.wasm'].map(n=>[n,code(n)]));
 assert.equal(programs['wasm/audio.wasm'],'bfef953f12b32998f081ac91c51b333f0d67227b7a0293ab209b4f2daaf5de59');
 const records=[];
 for(let i=0;i<8;i++){
  records.push(one(i,root,base,micro,mid));
  if(global.gc)global.gc();assert(process.memoryUsage().rss<192*1024*1024,'working set limit');
 }
 const rows=records.flatMap(r=>r.rows);
 const delta={};
 for(const key of ['at','automatic','early','late']){
  const z=rows.map(r=>r[key]);
  delta[key]={chosen:count(z,x=>Number.isInteger(x.frame)),same:count(rows,r=>r[key].frame===r.frame),conflicts:count(z,x=>x.warning==='TIMING_CONFLICT')};
 }
 const summaryAll={prior:summary(rows,'old'),current:summary(rows,'sample'),delta,extras:0,manualLocks:rows.length,
  windows:records.reduce((n,x)=>n+x.windows,0),echoes:records.reduce((n,x)=>n+x.echoes,0),
  supplemental:count(rows,x=>x.focus),miniature:count(rows,x=>x.focus&&x.focus.manual.frame===x.frame),
  weak:count(rows,x=>x.confidence<.60),firstFailures:rows.filter(x=>x.at.frame!==x.frame).map(x=>[x.frame,x.at.frame,x.focus.manual.frame,x.focus.explicit?.frame])};
 assert.equal(summaryAll.prior.sameFrame,745);assert.equal(summaryAll.current.sameFrame,760);
 assert.equal(summaryAll.current.sameSample,746);assert.equal(summaryAll.current.maxSamples,3);assert.equal(delta.at.same,757);
 return {scope:'Eight frozen synthetic runs only. Current ABI compared at exact 2997/100. No new blind music, AE export, visuals or listening.',
  node:process.version,script:sha(data(__filename)),programs,abi:A.ABI,priorEngine:base.engine,middleEngine:mid.sha256,
  inputs:[cases,tune,archive,path.join(root,'night-cases.cjs')].map(f=>[path.basename(f),sha(data(f))]),summary:summaryAll,records};
}
if(require.main===module){
 os.setPriority(0,10);
 const [arg,op='check',extra]=process.argv.slice(2);assert(['dry','record','check'].includes(op)&&!extra);
 const result=verify(arg),text=Buffer.from(JSON.stringify(result,null,2)+'\n');
 const save=path.resolve(arg,'verify-3cba135b'),file=path.join(save,'double-current.json');
 assert.equal(fs.realpathSync(save),save);
 if(op==='record')fs.writeFileSync(file,text,{flag:'wx'});
 if(op==='check')assert.equal(sha(data(file)),sha(text));
 console.log(JSON.stringify({hash:sha(text),rssKiB:process.resourceUsage().maxRSS,summary:result.summary}));
}
module.exports={verify};
