'use strict';
// v5 QA only. Exact source sample clocks, no project or transport access.
const {wave}=require('../audio-core/qa/common.cjs');
const Audio=require('../Dove/js/audio-analysis.js');
const assert=require('node:assert/strict');
const {make:template,original}=require('./audio-fixture.cjs');
const {ensureFile,sha}=require('./audio-assets.cjs');
const sr=48000;
const cases=Object.create(null);
for(const [key,n,d,tie,upper] of [['25',25,1,27840,15],['30',30,1,98400,62],['2997',30000,1001,20020,13]]){
 for(const [suffix,k] of [['minus',-1],['half',0],['plus',1]]){
  const tag=key+'-'+suffix,sample=tie+k;
  const hit=Math.floor((2*sample*n+sr*d)/(2*sr*d));
  assert.equal(hit,upper-(k<0?1:0));
  assert.equal(2*tie*n,(2*upper-1)*sr*d);
  cases[tag]={tag,n,d,sr,k,sample,frames:key==='25'?500:600,pointer:upper-2,hit,offset:0,origin:0,
    seconds:sample/sr,quantizationMs:(hit*d/n-sample/sr)*1000,layers:[[tag,0,100]]};
 }
}
// AE 27.0x78 on ae501 normalizes addComp(30000/1001) to an exact
// 2997/100 on the composition's own frameDuration. Keep the theoretical
// sample clock as an explicit counterfactual. Never relabel 20020 as
// an exact half-frame on the observed clock.
for(const suffix of ['minus','half','plus']){
 const s=cases['2997-'+suffix];
 s.theoretical={n:s.n,d:s.d,hit:s.hit,quantizationMs:s.quantizationMs,exactHalf:s.k===0};
 s.n=2997;s.d=100;
 s.hit=Math.floor((2*s.sample*s.n+sr*s.d)/(2*sr*s.d));
 s.quantizationMs=(s.hit*s.d/s.n-s.seconds)*1000;
 s.exactHalf=false;
 assert.equal(s.hit,s.k===1?13:12);
}
// Exactly 499.5 frames at 2997/100. The raw source is independent of
// the panel crop. Preserve both coordinates and compare their clocks.
for(const [suffix,k] of [['minus',-1],['half',0],['plus',1]]){
 const tag='499-'+suffix,sample=800000+k,n=2997,d=100,frames=600,pointer=498,first=379;
 assert.equal(2*800000*n,999*sr*d);
 const hit=Math.floor((2*sample*n+sr*d)/(2*sr*d));
 const expectedOrigin=Math.ceil(first*sr*d/n),local=sample-expectedOrigin;
 const crop={first,end:600,expectedOrigin,local,offsetSamples:first*sr*d/n-expectedOrigin,
   uncorrectedTime:first*d/n+local/sr,uncorrectedFrame:Math.round(first+local*n/(d*sr))};
 cases[tag]={tag,n,d,sr,k,sample,frames,pointer,hit,offset:0,origin:0,seconds:sample/sr,exactHalf:k===0,crop,
   quantizationMs:(hit*d/n-sample/sr)*1000,layers:[[tag,0,100]]};
 assert.equal(hit,k<0?499:500);
}
function build(tag){
 const x=cases[tag];assert(x);
 const bytes=wave(sr,21,[{time:x.seconds,level:.7}]);
 assert.equal(bytes.length,4032044);
 const i=44+x.sample*4;
 assert.equal(bytes.readInt16LE(i-4),0);
 assert.equal(bytes.readInt16LE(i),22400);
 assert.equal(bytes.readInt16LE(i+2),-22400);
 return bytes;
}
function make(id,caseId,content,input){
 assert.match(caseId,/^v5-(25|30|2997|499)-(minus|half|plus)$/);
 const s=cases[caseId.slice(3)],fd=s.d/s.n;
 const o=template(id,'v2-anti-exact',content,()=>input(s.tag));
 const name='__DoveAudioQA_'+id+'_'+caseId;
 // Reuse the precomp, layer and ownership safeguards of the original fixture.
 // Fail before dispatch if any source fragment no longer matches its contract.
 function change(text,from,to,count=1){
   assert.equal(text.split(from).length,count+1,'fixture template changed: '+from);
   return text.split(from).join(to);
 }
 const out={name,mark:name+' @ '+content,original};
 for(const key of ['read','create','aim','requireCase']){
   let code=o[key].split(o.name).join(name);
   if(key==='aim'||key==='requireCase'){
     code=change(code,'qa.frameDuration-1/30)>0.0000001','qa.frameDuration-'+fd+')>0.0000000001');
     code=change(code,'!==630','!=='+s.frames);
   }
   if(key==='aim')code=change(code,'qa.time=37*','qa.time='+s.pointer+'*');
   if(key==='create'){
     code=change(code,'"tag":"anti"','"tag":"'+s.tag+'"');
     code=change(code,'cut=37/30','cut='+s.pointer+'*'+fd);
     code=change(code,'640,360,1,21,30)','640,360,1,'+s.frames*fd+','+s.n+'/'+s.d+')',3);
     code=change(code,'qa.displayStartTime=3603.6;','qa.displayStartTime=0;cut='+s.pointer+'*qa.frameDuration;');
     code=change(code,'b.outPoint=21;','b.outPoint=qa.duration;');
     code=change(code,'l.outPoint=21;','l.outPoint=qa.duration;');
   }
   assert(!code.includes('v2-anti-exact'));out[key]=code;
 }
 return out;
}
function verifyAudio(tag){
 const spec=cases[tag],fd=spec.d/spec.n;
 const crop=spec.crop,at=crop?crop.expectedOrigin:0,raw=build(tag),n=crop?Math.round((crop.end-crop.first)*sr*fd):sr*4;
 const data=Buffer.concat([raw.subarray(0,44),raw.subarray(44+at*4,44+(at+n)*4)]);
 data.writeUInt32LE(data.length-8,4);data.writeUInt32LE(data.length-44,40);
 const f=Audio.analyze(data,{frameDuration:fd,timeOrigin:at/sr});
 if(crop){
  const prior=Audio.analyze(data,{frameDuration:fd,timeOrigin:crop.first*fd});
  assert.equal(prior.candidates[0].sample,crop.local);
  assert.equal(prior.candidates[0].frame,crop.uncorrectedFrame);
 }
 assert.equal(Audio.ABI,10005);
 assert.equal(f.candidates.length,1);const event=f.candidates[0];
 assert.equal(event.sample+at,spec.sample);assert.equal(event.frame,spec.hit);
 assert(event.nearBoundary);
 const c={frameDuration:fd,firstFrame:0,lastFrame:spec.frames,cut:spec.pointer*fd};
 const t=Audio.plan(c,f.candidates,{lengthMode:'manual',frames:12,offsetFrames:0});
 assert.equal(t.sample+at,spec.sample);assert.equal(t.candidateFrame,spec.hit);
 assert.equal(Math.round(t.peak/fd),spec.hit);
 assert(Math.abs(t.quantizationMs-spec.quantizationMs)<1e-8);
 return {sample:t.sample+at,localSample:t.sample,pointer:spec.pointer,target:spec.hit,errorMs:spec.quantizationMs};
}
if(require.main===module)console.table(Object.fromEntries(Object.keys(cases).map(k=>['v5-'+k,verifyAudio(k)])));
module.exports={make,original,cases,build,verifyAudio,ensureFile,sha};