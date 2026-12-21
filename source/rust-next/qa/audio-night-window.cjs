'use strict';
// Replays the product's default 8 s sweep and full-reader route offline.
// AE window boundaries are based on the observed ae208/AIFF behaviour. No AE dispatch.
const path=require('node:path'),base=process.argv[3]&&require.main===module?path.resolve(process.argv[3]):path.resolve(__dirname,'..');
const R=require('./audio-night-reference.cjs'),A=require(path.join(base,'Dove/js/audio-analysis.js')),T=require(path.join(base,'Dove/js/timing-plan.js'));
const {wave}=require('../audio-core/qa/common.cjs'),assert=require('node:assert/strict');
function clip(wav,at,n){
 const out=Buffer.alloc(44+4*n);
 wav.copy(out,0,0,44);wav.copy(out,44,44+4*at,44+4*(at+n));
 out.writeUInt32LE(out.length-8,4);out.writeUInt32LE(out.length-44,40);
 return out;
}
function sweep(wav,n,fd,{rate=R.SR,originAtSample=false}={}){
 const slots=T.scanWindows(n,fd),s={signature:'offline',frameDuration:fd,duration:n*fd,windows:0,events:[],envelope:[]};
 const records=[];
 for(const q of slots){
  const w=q.first*fd,until=q.last*fd,at=Math.ceil(w*rate-1e-8),samples=Math.round((until-w)*rate);
  const origin=originAtSample?at/rate:w;
  const data=clip(wav,at,samples),f=A.analyze(data,{timeOrigin:origin,frameDuration:fd});
  const info={scanFrame:q.scanFrame,scanSignature:s.signature,windowStart:w,windowEnd:until,duration:until-w,context:{frameDuration:fd,trimmedStart:q.first!==0,trimmedEnd:q.last!==n}};
  const rawJSON=JSON.stringify(f),aligned=T.alignMix?T.alignMix(f,info):f;
  if(T.alignMix){assert.equal(T.alignMix(aligned,info),aligned);assert.equal(JSON.stringify(f),rawJSON);}
  T.appendWindow(s,q,info,aligned);
  records.push({first:q.first,last:q.last,ownFirst:q.left/fd,ownLast:q.right/fd,at,samples,originDriftSamples:w*rate-at,
    measured:f.candidates.length,clipped:T.forWindow(f,info.context).edgeCandidates?.length||0});
 }
 const events=s.events.map(e=>{
  const at=Math.ceil(e.origin*rate-1e-8),global=at+e.sample,ideal=T.eventFrame(global/rate,fd);
  return {frame:e.frame,ideal,global,detected:e.time,origin:e.origin,local:e.sample,driftSamples:e.time*rate-global};
 });
 return {records,events};
}
function diff(events,expected){
 const match=[],missing=[],duplicate=[],offByFrame=[];
 for(const s of expected){
  const found=events.filter(b=>Math.abs(b.global-s)<2);
  if(!found.length)missing.push(s);
  else if(found.length>1) duplicate.push(s);
  else {match.push(found[0]);if(found[0].frame!==found[0].ideal)offByFrame.push(found[0]);}
 }
 const extra=events.filter(b=>!expected.some(s=>Math.abs(b.global-s)<2));
 return {expected:expected.length,matched:match.length,missing,duplicate,extra,offByFrame};
}
function actual(dir){
 const {file,wav,chart}=R.score(dir),fd=0.03336670003337;
 const full=A.analyzeFile(file,{frameDuration:fd}),live=sweep(wav,1000,fd),expected=chart.events.map(e=>e.at);
 const whole=diff(full.candidates.map(b=>({global:b.sample,ideal:T.eventFrame(b.sample/R.SR,fd),frame:b.frame})),expected);
 const scan=diff(live.events,expected),anchors=R.anchors.map(frame=>live.events.find(e=>e.global===R.sample(frame))||null);
 return {windows:live.records,wholeFile:{...whole,windows:full.windows},scan,anchors,allAnchors:anchors.every((b,i)=>b?.frame===R.anchors[i])};
}
function synthetic(){
 const series=[],rate=48000;
 for(const [numerator,denominator] of [[25,1],[30,1],[2997,100],[30000,1001],[24000,1001],[60,1]]){
  const fd=denominator/numerator,count=Math.round(21/fd),slots=T.scanWindows(count,fd);
  const records=slots.slice(0,-1).map(q=>({seam:Math.round(q.right/fd),cut:q.last}));
  for(const mode of ['seam','half'])for(const delta of [-1,0,1]){
   const expected=[];
   for(const {seam,cut} of records){
    expected.push(Math.round((seam+(mode==='half'?0.5:0))*fd*rate)+delta);
    expected.push(Math.round(cut*fd*rate)+delta);
   }
   const wav=wave(rate,count*fd,expected.map(s=>s/rate));
   const normal=sweep(wav,count,fd),whole=A.analyze(wav,{frameDuration:fd,continuous:true});
   const w=diff(whole.candidates.map(b=>({global:b.sample,frame:b.frame,ideal:T.eventFrame(b.sample/rate,fd)})),expected);
   const x=diff(normal.events,expected);
   series.push({numerator,denominator,mode,delta,records,expected:expected.length,missing:x.missing.length,duplicate:x.duplicate.length,
    extra:x.extra.length,frameErrors:x.offByFrame,wholeFile:{missing:w.missing.length,duplicate:w.duplicate.length,extra:w.extra.length,frameErrors:w.offByFrame.length}});
  }
 }
 const sum=key=>series.reduce((a,b)=>a+b[key],0);
 return {expected:sum('expected'),missing:sum('missing'),duplicate:sum('duplicate'),extra:sum('extra'),frameErrors:series.reduce((a,b)=>a+b.frameErrors.length,0),series};
}
if(require.main===module){
 const actualResult=actual(process.argv[2]),r=synthetic();
 console.log(JSON.stringify({scope:'Offline reconstruction using the ae208 observed crop, plus synthetic anti-phase pulses. No actual AE scan.',actual:actualResult,synthetic:r},null,2));
 assert.ok(actualResult.allAnchors);
 if(T.alignMix){assert.deepEqual(actualResult.scan.offByFrame,[]);assert.equal(r.frameErrors+r.missing+r.duplicate+r.extra,0);}
}
module.exports={clip,sweep,diff,actual,synthetic};
