'use strict';
// Read-only. Historical primary evidence and current synthetic counterfactual
// remain separate. Does not resolve Adobe applications or load the CEP bridge.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const V=require('./audio-audit-gesture-v9.cjs'),M=require('./audio-audit-anchor-mix.cjs');
const old=require('./audio-audit-gesture-v8.cjs'),past=require('./audio-audit-gesture-mix.cjs');
const {checked}=require('./audio-audit-gesture-v8-cases.cjs'),{clip,digest,sha}=require('./audio-audit-predict.cjs');
const A=require('../Dove/js/audio-analysis.js'),T=require('../Dove/js/timing-plan.js');
const read=(p,k,sign)=>JSON.parse(fs.readFileSync(checked(p,k,sign)));
function fixture(s,slot){
 const dt=s.spec.fd,first=slot.first*dt,end=slot.last*dt,anchor=Math.floor(first+1e-9);
 const ticks=Math.ceil((end-anchor)*30720-.000001)+8,wrapped=slot.last===s.spec.total;
 const pcmWindow={clock:T.mixClock,first,end,anchor,ticks,wrapped};
 const reply={windowStart:first,windowEnd:end,queueDuration:ticks/30720,queueStart:wrapped?0:anchor,
  zeroBasedView:wrapped,signature:'fixed',pcmWindow};
 const bytes=fs.readFileSync(s.wav);assert.equal(sha(bytes),s.sha256);
 const h=A.header(bytes,true),begin=anchor*h.rate,n=Math.ceil(reply.queueDuration*h.rate);
 const body=clip(bytes,h,begin,begin+n);
 // Material beyond the final composition boundary is silence, separately
 // from the last valid sample which must survive the crop.
 if(wrapped)body.fill(0,44+4*(T.firstSample(end,h.rate)-begin));
 return {reply,body};
}
function replay(arg){
 const d=V.space(arg),programs=V.checkedProduct(path.resolve(__dirname,'../Dove'),d);
 const index=read(d.study,'v8-index.json',V.INDEX);
 for(const [k,v] of Object.entries(index))checked(d.v8,k,v);
 const original=read(d.v8,'review-ecb82ae2-17fc4a99.json',index['review-ecb82ae2-17fc4a99.json']);
 const fixed=read(d.v8,'mix-score-2c1717f2.json',index['mix-score-2c1717f2.json']);
 const oldStatus={},control={};
 const ref='ecb82ae2';
 const previous=old.fixture(arg,'origin',ref),book=old.ledger(d.v8,previous);
 const slots=M.windows(previous);
 const observed=past.review({d:{...d,out:d.v8},s:previous,book,slots});
 assert.deepEqual(observed,original.mix);assert.equal(Object.keys(observed).length,8);
 assert.equal(fixed.score.complete,true);
 assert.equal(fixed.score.counts.ceil.wrong,7);
 assert.equal(fixed.score.counts.floor.wrong,0);
 for(const key of ['grid','origin','exact']){
  const x=old.fixture(arg,key,ref),L=old.ledger(d.v8,x),y=old.finalReview(x,L);
  assert.equal(y.status,key==='origin'?'mismatch':'matched');assert.deepEqual(y.strict,original.cases[key].strict);
  oldStatus[key]=y.status;
  const s=V.fixture(arg,key,'face1234'),a=s.spec,slot={first:a.first,last:a.end};
  const {reply,body}=fixture(s,slot);
  const ctx={frameDuration:a.fd,cut:a.pointer*a.fd,firstFrame:0,lastFrame:a.total,trimmedStart:true,trimmedEnd:true};
  const info={...reply,context:ctx,frameCount:a.total};
  const f=T.forWindow(T.alignMix(A.analyze(body,{timeOrigin:info.windowStart,frameDuration:a.fd,pcmWindow:reply.pcmWindow}),info),ctx,info);
  const list=f.candidates.concat(f.details).filter(v=>Math.abs(v.time-ctx.cut)<=.55+1e-9).sort((u,v)=>u.sample-v.sample);
  assert.deepEqual(list.map(v=>[v.sample,v.frame]),a.choices.map(v=>[v.sample,v.frame]));
  const t=A.plan(ctx,f.candidates,{lengthMode:'manual',frames:12,rule:'nearest'});
  assert.equal(t.candidateFrame,a.automatic);
  control[key]={sample:a.measured,absolute:a.source,selected:a.selected,automatic:t.candidateFrame,skip:f.crop.skip,count:f.crop.count,
   rows:list.map(v=>[v.sample,v.frame])};
 }
 assert.deepEqual(original.cases.origin.strict.differences,[[1,0],[1,0],[1,1],[1,0]]);
 const physical={};
 for(const [key,slot] of Object.entries(slots)){
  const back=read(path.join(d.v8,'origin-mix-'+ref),key+'.receipt.json').samples;
  assert.equal(back.n,381182);assert.equal(back.offsets[0].identicalFrames,back.n);assert.equal(back.offsets[0].nrmse,0);
  const {reply,body}=fixture(previous,slot);
  const y=M.measure(previous,slot,body,reply);assert(y.passed,key);
  const now=y.events.find(e=>e.physicalSource===228228);
  physical[key]={oldObserved:{first:back.at,end:back.physicalEnd,marker:observed[key].event.frame,lastMissing:back.endMissing},
   synthetic:{anchor:y.expected,skip:y.skip,begin:y.begin,stop:y.stop,guard:y.endExcess,marker:now.frame,sample:now.local}};
  if(key==='pointer'){
   assert.deepEqual([back.at,back.physicalEnd,back.endMissing],[36836,418018,1]);
   assert.deepEqual([y.begin,y.stop,now.local],[36837,418019,191391]);
   const wrong=Buffer.from(body);wrong[44+4*(y.skip+y.count-1)]^=1;
   assert(!M.measure(previous,slot,wrong,reply).passed,'last included sample is scored');
   const shifted=Buffer.from(body);shifted.copy(shifted,48,44,shifted.length-4);
   assert(!M.measure(previous,slot,shifted,reply).passed,'one-sample delay is scored');
   const after=Buffer.from(body);after[44+4*(y.skip+y.count)]^=1;
   assert(M.measure(previous,slot,after,reply).passed,'first excluded sample cannot change the score');
  }
 }
 return {scope:'V8 host counterexample and v9 synthetic model only',observedContent:ref,oldStatus,index:V.INDEX,records:Object.keys(index).length,
  recordedPlan:old.PLAN,syntheticPlan:V.PLAN,programs,script:digest(__filename),control,physical};
}
module.exports={fixture,replay};
if(require.main===module){
 os.setPriority(0,10);
 assert.equal(process.argv.length,3);
 console.log(JSON.stringify(replay(process.argv[2]),null,2));
}
