'use strict';
// Pure offline preparation. Never contacts AE, CDP or a panel and never copies a recording.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const {digest,sha,init,clip}=require('./audio-audit-predict.cjs'),{parse}=require('./audio-audit-judge.cjs');
const bytes=file=>fs.readFileSync(file),json=file=>JSON.parse(bytes(file));
const guard=(p)=>{const s=fs.lstatSync(p);assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1);assert.equal(fs.realpathSync(p),p);};
function rootFor(arg){
 const dir=path.resolve(arg);assert.equal(path.basename(dir),'audio-audit');assert.equal(fs.realpathSync(dir),dir);
 const inputs=path.resolve(dir,'../audio/weak-v1/inputs');assert.equal(fs.realpathSync(inputs),inputs);
 return {dir,inputs};
}
function calculate(arg){
 const {dir,inputs}=rootFor(arg);
 const protocol=json(path.join(dir,'protocol.json')),manifest=path.resolve(inputs,'../assets.json');
 const {Audio}=init(protocol);
 assert.equal(digest(manifest),protocol.fingerprints.priorAssets);
 const source=json(manifest);
 assert.equal(source.protocol,'e418660501c7a885469e5907c507c735f81d31f3983f0c80cc4aa760c55306d0');
 assert.equal(source.protocol,digest(path.resolve(inputs,'../lock.json')));
 const folder=path.join(dir,'fixture-plan.json'),assets={},specs={};
 function load(stem,corpus){
  const wav=stem+'.wav',ref=stem+(corpus==='BRID'?'.beats':'.jams');
  function take(k){
   const p=path.join(inputs,k),item=source.files[k];guard(p);
   const data=bytes(p);assert.equal(sha(data),item.sha256);
   assert.equal(source.sources[item.record].license,'cc-by-4.0');
   return data;
  }
  const data=take(wav),labels=parse(take(ref),corpus).beat.sort((a,b)=>a-b),h=Audio.header(data,true);
  assert(h.format==='WAV'&&h.little&&h.rate===44100&&h.bits===16);
  const asset={wav,label:ref,source:source.files[wav],reference:source.files[ref],publishedBeats:labels.length,rate:h.rate,frames:h.frames};
  assets[stem]=asset;
  return {stem,data,labels,h};
 }
 function mark(input,total,pointer,num,den){
  const {stem,data,labels,h}=input,fd=den/num,radius=Math.floor(4/fd);
  const first=Math.max(0,pointer-radius),end=Math.min(total,pointer+radius);
  const beginSample=Math.ceil(first*fd*h.rate-1e-7),endSample=Math.ceil(end*fd*h.rate-1e-7);
  assert(endSample<=h.frames&&endSample>beginSample);
  const options={timeOrigin:beginSample/h.rate,frameDuration:fd};
  const excerpt=clip(data,h,beginSample,endSample);
  const f=Audio.analyze(excerpt,options);
  const cut=pointer*fd,ctx={cut,pointer:cut,frameDuration:fd,firstFrame:0,lastFrame:total};
  const use=(opts)=>{
   try{
    const t=Audio.plan(ctx,f.candidates,{enabled:true,rule:'nearest',offsetFrames:0,...opts});
    return t.synced?{frame:t.candidateFrame,sampleInSource:t.sample+beginSample,time:t.sampleTime,confidence:t.confidence,peakFrame:Audio.eventFrame(t.peak,fd)}:{warning:t.warning};
   }catch(e){if(e.code==='TIMING_CONFLICT')return {warning:e.code};throw e;}
  };
  const index=labels.reduce((best,t,i)=>Math.abs(t-cut)<Math.abs(labels[best]-cut)?i:best,0);
  const reference={index,seconds:labels[index],frame:Audio.eventFrame(labels[index],fd),distanceMs:(labels[index]-cut)*1000};
  return {stem,total,pointer,num,den,first,end,fd,beginSample,endSample,reference,
   nativePCM:{sha256:sha(excerpt),manual12:use({lengthMode:'manual',frames:12}),automatic:use({lengthMode:'auto'}),
    candidatesWithin200ms:f.candidates.filter(x=>Math.abs(x.time-cut)<=.2+1e-9).map(x=>[x.sample+beginSample,x.frame,x.confidence])}};
 }
 const brid=load('BRID-0001','BRID');
 specs.tail=mark(brid,1000,900,2997,100);
 specs.interior=mark(brid,1000,880,2997,100);
 const guitar=load('GuitarSet-00_BN1-147-Gb_comp','GuitarSet');
 const total=Math.floor(guitar.h.frames/guitar.h.rate*30);
 for(const t of guitar.labels){
  const p=Audio.eventFrame(t,1/30);if(p<120||p>=total-120)continue;
  const m=mark(guitar,total,p,30,1),x=m.nativePCM.manual12;
  if(!(x.confidence>=.6&&x.frame===m.nativePCM.automatic.frame))continue;
  if(p===x.frame&&Math.abs(x.time*30-p)<.42)specs.guitarHit??=m;
  if(p!==x.frame)specs.guitarMiss??=m;
 }
 assert(specs.guitarHit&&specs.guitarMiss);
 assert.deepEqual([specs.tail.first,specs.tail.end,specs.interior.first,specs.interior.end],[781,1000,761,999]);
 const plan={schema:1,priorHoldout:source.protocol,priorAssets:protocol.fingerprints.priorAssets,
  dataClass:'Previously scored public real recordings. Not part of the new blind sample. 44.1 kHz direct PCM predictor is a diagnostic, not the AE export.',
  guard:'Only a copied fixture.aep with #2 visible. No existing layer edits. Return to original active comp with explicit restore. Keep imported QA items in the disposable copy only.',
  clock:'The panel reads AE-rendered PCM, which can be resampled. Do not require native source sample identity. Score against the original published reference separately from matching the native predictor and the host range.',
  detector:protocol.fingerprints,sourceScript:digest(__filename),assets,specs};
 return {plan,folder,inputs};
}
function registered(dir){
 const {plan,folder,inputs}=calculate(dir);guard(folder);assert.deepEqual(json(folder),plan);
 return {plan,digest:digest(folder),inputs};
}
if(require.main===module){
 os.setPriority(0,10);
 const [dir,op]=process.argv.slice(2);
 if(op==='prepare'){
  const {plan,folder}=calculate(dir);fs.writeFileSync(folder,JSON.stringify(plan,null,2)+'\n',{flag:'wx'});
 }else assert.equal(op,'check');
 const v=registered(dir);
 console.log('plan',v.digest);
 for(const [k,x] of Object.entries(v.plan.specs))console.log(k,x.pointer,[x.first,x.end],x.reference.frame,x.nativePCM.manual12.frame,x.nativePCM.automatic.frame);
}
module.exports={calculate,registered,rootFor,guard};
