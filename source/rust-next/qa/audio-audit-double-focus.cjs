'use strict';
// Every reference pointer now gets its own 8s (or shorter boundary) analysis.
// Known synthetic regression at original PCM rate. Not an AE or music verdict.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');
const A=require('../Dove/js/audio-analysis'),T=require('../Dove/js/timing-plan'),H=require('../Dove/js/audio-hints');
const {clip}=require('./audio-audit-predict.cjs');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function read(p){
 const s=fs.lstatSync(p);assert(s.isFile()&&!s.isSymbolicLink()&&s.size<7000000&&fs.realpathSync(p)===p);
 return fs.readFileSync(p);
}
async function evaluate(ref,body,row){
 const fd=ref.fd,sr=ref.sr,head=row.frame,half=Math.floor(4/fd+1e-9);
 const first=Math.max(0,head-half),end=Math.min(1000,head+half),clock=T.firstSample;
 const ctx={cut:head*fd,pointer:head*fd,frameDuration:fd,firstFrame:0,lastFrame:1000,trimmedEnd:end<1000,trimmedStart:first>0};
 const info={context:ctx,windowStart:first*fd,windowEnd:end*fd,frameCount:1000};
 const start=clock(first*fd,sr),stop=clock(end*fd,sr);
 // Re-read Windows rate is a few units of roundoff away from the source clock.
 assert.equal(start,clock(first*.03336670003337,sr));assert.equal(stop,clock(end*.03336670003337,sr));
 const bytes=clip(body,A.header(body,true),start,stop);
 const f=T.forWindow(T.alignMix(A.analyze(bytes,{timeOrigin:first*fd,frameDuration:fd}),info),ctx,info);
 function plan(rule='nearest',sample=null,mode='manual'){
  const opts={lengthMode:mode,frames:12,rule,lockedSample:sample,offsetFrames:0};
  try{
   const r=A.plan(ctx,T.eligible(f,opts),opts);
   return r.synced?{frame:r.candidateFrame,sample:start+r.sample,frames:r.frames}:{warning:r.warning};
  }catch(e){if(e.code==='TIMING_CONFLICT')return {warning:e.code};throw e;}
 }
 const chosen=plan(),auto=plan('nearest',null,'auto'),strong=plan('strongest');
 const b=f.candidates.find(x=>x.frame===head),weak=(f.details||[]).find(x=>x.frame===head);
 const pick=b||weak;
 const before=JSON.stringify(f.candidates);
 const hints=await H.inspect(f,{frameDuration:fd,frame:head,selected:chosen.sample-start,nearest:true});
 assert.equal(before,JSON.stringify(f.candidates));
 assert.deepEqual(plan(),chosen);
 const explicit=pick?plan('nearest',pick.sample):null;
 const current=pick&&{sample:start+pick.sample,delta:start+pick.sample-row.expected,confidence:pick.confidence,
   kind:pick.kind,nearBoundary:pick.nearBoundary,pulse:hints.pulse.includes(pick.sample),weak:hints.weak.includes(pick.sample)};
 return {tag:ref.tag,index:row.i,head,sample:row.expected,window:[first,end],start,stop,prior:row.at.frame,
   measured:current||null,chosen,auto,strong,explicit};
}
async function main(){
 const [arg,op='check',extra]=process.argv.slice(2);
 assert(['check','record'].includes(op)&&!extra);
 const root=path.resolve(arg);assert.equal(path.basename(root),'audio-audit');assert.equal(fs.realpathSync(root),root);
 const dir=path.join(root,'verify-3cba135b');assert.equal(fs.realpathSync(dir),dir);
 const data=read(path.join(dir,'double-current.json')),prior=sha(data);
 assert.equal(prior,'c134bc47ba481c715871ecf6dc219838e8300198592da56c4aaf3f76b74f0d12');
 const base=JSON.parse(data),programs={...base.programs};
 for(const n of [...Object.keys(programs),'js/audio-hints.js','wasm/audio-hints.wasm']){
  const s=sha(read(path.resolve(__dirname,'../Dove',n)));if(n in programs)assert.equal(s,programs[n]);programs[n]=s;
 }
 const records=[];
 for(const ref of base.records){
  assert.match(ref.tag,/^double-[0-7]$/);
  const body=read(path.resolve(root,'../../20261218-rewrite/rust/night-cases',ref.tag+'.wav'));
  assert.equal(sha(body),ref.wav);
  for(const row of ref.rows){
   records.push(await evaluate(ref,body,row));
   if(global.gc&&records.length%24===0)global.gc();
   assert(process.memoryUsage().rss<192*1024*1024,'working set limit');
  }
  console.log(ref.tag,records.length);
 }
 const n=p=>records.filter(p).length;
 const summary={n:records.length,main:n(x=>x.measured&&x.measured.kind!=='detail'),detail:n(x=>x.measured?.kind==='detail'),
  exactSample:n(x=>x.measured?.delta===0),within3:n(x=>Math.abs(x.measured?.delta)<=3),
  maxDeltaSamples:Math.max(...records.filter(x=>x.measured).map(x=>Math.abs(x.measured.delta))),
  nearest:n(x=>x.chosen.frame===x.head),strong:n(x=>x.strong.frame===x.head),auto:n(x=>x.auto.frame===x.head),
  manualCanAlign:n(x=>x.explicit?.frame===x.head),boundaries:n(x=>x.measured?.nearBoundary),
  noAuto:n(x=>x.auto.warning),noDefault:n(x=>x.chosen.warning),pulse:n(x=>x.measured?.pulse),sameFrameWeak:n(x=>x.measured?.weak),
  corrected:n(x=>x.prior!==x.head&&x.chosen.frame===x.head),regressed:n(x=>x.prior===x.head&&x.chosen.frame!==x.head),
  misses:records.filter(x=>x.chosen.frame!==x.head).map(x=>[x.tag,x.index,x.head,x.chosen.frame,x.measured?.confidence])};
 assert.equal(summary.n,760);
 const report={scope:'Each exact label used once as pointer, PCM ceil clock, zero offset on known synthetic test cases. Not free pointer or acoustic acceptance.',
  prior,script:sha(read(__filename)),programs,summary,records};
 const out=Buffer.from(JSON.stringify(report,null,2)+'\n'),result=path.join(dir,'double-focused.json');
 if(op==='record')fs.writeFileSync(result,out,{flag:'wx'});else assert.equal(sha(out),sha(read(result)));
 console.log(JSON.stringify({sha:sha(out),rssKiB:process.resourceUsage().maxRSS,summary}));
}
os.setPriority(0,10);main().catch(e=>{console.error(e);process.exitCode=1;});