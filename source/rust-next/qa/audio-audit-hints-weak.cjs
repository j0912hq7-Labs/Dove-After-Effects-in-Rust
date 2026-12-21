'use strict';
// Two intentionally selected weak suggestions from existing public development
// recording. Show mistakes as well as successes. Never measure them as a blind set.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const {registered,guard}=require('./audio-audit-plan.cjs'),{sha,digest,clip}=require('./audio-audit-predict.cjs');
const {parse}=require('./audio-audit-judge.cjs'),{wave}=require('../audio-core/qa/common.cjs');
const js=k=>require('../Dove/js/'+k+'.js'),Audio=js('audio-analysis'),Timing=js('timing-plan'),Hints=js('audio-hints');
function stretch(raw,start,end,rate){
 const pcm=Audio.header(raw,true),channels=pcm.channels,buf=wave(rate,(end-start)/rate,[],channels);
 assert(pcm.little&&pcm.bits===16);
 const sample=(a,k)=>raw.readInt16LE(pcm.start+(a*channels+k)*2);
 for(let i=start;i<end;i++){
  const x=i*pcm.rate/rate,a=Math.floor(x),t=x-a;
  assert(a>=0&&a+1<pcm.frames);
  for(let k=0;k<channels;k++){
   const amp=sample(a,k)*(1-t)+sample(a+1,k)*t;
   buf.writeInt16LE(Math.min(32767,Math.max(-32768,Math.round(amp))),44+2*((i-start)*channels+k));
  }
 }
 return buf;
}
async function measure(dir){
 const {plan,inputs,digest:prior}=registered(dir);
 assert.equal(prior,'61979135b6244a2f402644394e5314b9093bdbaa57dd1f0a4ac8a4eb728b473c');
 const s=plan.specs.guitarHit,a=plan.assets[s.stem],raw=fs.readFileSync(path.join(inputs,a.wav));
 assert.equal(sha(raw),a.source.sha256);assert.equal(s.num/s.den,30);
 const report={prior,script:digest(__filename),source:s.stem,sourceSha:a.source.sha256,labelSha:a.reference.sha256,
   selection:'Two positive weak-tag examples deliberately selected from a known development recording. No tuning or generalization estimate.',
   clock:'30 fps. 44100 source WAV; 48000 linear interpolation for stress only. Neither is a real AE export.',
   rows:[]};
 const fd=1/30;
 for(const [p,chosen,original] of [[86,81,126208],[169,172,248412]]){
  const first=Math.max(0,p-120),last=Math.min(s.total,p+120);
  for(const rate of [44100,48000]){
   const begin=Timing.firstSample(first*fd,rate),end=Timing.firstSample(last*fd,rate);
   const excerpt=rate===44100?clip(raw,Audio.header(raw,true),begin,end):stretch(raw,begin,end,rate);
   const context={frameDuration:fd,firstFrame:0,lastFrame:s.total,cut:p*fd,pointer:p*fd,trimmedStart:first>0,trimmedEnd:last<s.total};
   const timeOrigin=first*fd;
   const f=Timing.forWindow(Timing.alignMix(Audio.analyze(excerpt,{timeOrigin,frameDuration:fd}),{windowStart:timeOrigin,context}),context);
   const opt={rule:'nearest',lengthMode:'manual',frames:12,offsetFrames:0};
   const plan=Audio.plan(context,f.candidates,opt),before=JSON.stringify(f);
   assert(plan.synced);
   const input={frame:p,frameDuration:fd,selected:plan.sample};
   const hints=await Hints.inspect(f,{...input,nearest:true});
   assert.equal(JSON.stringify(f),before);
   assert.deepEqual(Audio.plan(context,f.candidates,opt),plan);
   assert.deepEqual((await Hints.inspect(f,{...input,nearest:false})).weak,[]);
   const found=f.candidates.filter(e=>hints.weak.includes(e.sample));
   if(rate===44100){
    assert.equal(plan.candidateFrame,chosen);assert.equal(found.length,1);
    assert.equal(found[0].sample+begin,original);
   }
   const weak=found.map(e=>{
    assert.equal(e.frame,p);assert(e.confidence>=.5&&e.confidence<.6);
    const locked=Audio.plan(context,Timing.eligible(f,{lockedSample:e.sample}),{...opt,lockedSample:e.sample});
    assert.equal(locked.rule,'locked');assert.equal(locked.candidateFrame,p);
    return {sampleInMix:e.sample+begin,rawMs:e.time*1000,confidence:e.confidence,afterExplicitLock:locked.candidateFrame};
   });
   report.rows.push({pointer:p,rate,first,last,excerptSha:sha(excerpt),selected:plan.candidateFrame,weak});
  }
 }
 const labels=fs.readFileSync(path.join(inputs,a.label));assert.equal(sha(labels),a.reference.sha256);
 const times=parse(labels,'GuitarSet').beat;
 for(const r of report.rows){
  const cut=r.pointer*fd,t=times.reduce((x,y)=>Math.abs(x-cut)<=Math.abs(y-cut)?x:y);
  const frame=Timing.eventFrame(t,fd);
  r.reference={time:t,frame,deltaDefault:r.selected-frame,deltaIfLocked:r.weak.length?r.pointer-frame:null};
 }
 return report;
}
async function main(){
 os.setPriority(0,10);
 const [arg,mode='check',extra]=process.argv.slice(2);assert(['dry','seal','check'].includes(mode)&&!extra);
 const dir=path.resolve(arg),file=path.join(dir,'fixture-weak.json'),report=await measure(dir);
 const text=JSON.stringify(report,null,2)+'\n';
 if(mode==='seal')fs.writeFileSync(file,text,{flag:'wx'});
 if(mode==='check'){guard(file);assert.equal(fs.readFileSync(file,'utf8'),text);}
 console.log(JSON.stringify(report.rows.map(({pointer,rate,selected,weak,reference})=>({pointer,rate,selected,weak,reference}))));
}
module.exports={measure};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
