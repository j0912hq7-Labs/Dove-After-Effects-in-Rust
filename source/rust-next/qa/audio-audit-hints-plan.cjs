'use strict';
// Offline positive-control predictions for the four already exposed native fixtures.
// Never use source PCM estimates as the pass condition for a resampled AE mix.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {registered,guard}=require('./audio-audit-plan.cjs'),{digest,sha,clip}=require('./audio-audit-predict.cjs');
const js=name=>require('../Dove/js/'+name+'.js'),Audio=js('audio-analysis'),Timing=js('timing-plan'),Hints=js('audio-hints');
async function fixtureHints(dir){
 const prior=registered(dir);assert.equal(prior.digest,'61979135b6244a2f402644394e5314b9093bdbaa57dd1f0a4ac8a4eb728b473c');
 const report={source:'Direct 44.1 kHz clips from development recordings, not AE output. Tags can change after export.',
   prior:prior.digest,script:digest(__filename),loader:digest(require.resolve('../Dove/js/audio-hints.js')),
   wasm:digest(path.resolve(__dirname,'../Dove/wasm/audio-hints.wasm')),rows:[]};
 for(const [key,s] of Object.entries(prior.plan.specs)){
   const src=prior.plan.assets[s.stem],file=path.join(prior.inputs,src.wav);
   guard(file);const raw=fs.readFileSync(file);assert.equal(sha(raw),src.source.sha256);
   const bytes=clip(raw,Audio.header(raw,true),s.beginSample,s.endSample);
   assert.equal(sha(bytes),s.nativePCM.sha256);
   const timeOrigin=s.first*s.fd,frameDuration=s.fd,cut=s.pointer*s.fd;
   const context={cut,pointer:cut,frameDuration,firstFrame:0,lastFrame:s.total,trimmedStart:s.first>0,trimmedEnd:s.end<s.total};
   const f=Timing.forWindow(Timing.alignMix(Audio.analyze(bytes,{timeOrigin,frameDuration}),{windowStart:timeOrigin,context}),context);
   const t=Audio.plan(context,f.candidates,{lengthMode:'manual',frames:12,rule:'nearest',offsetFrames:0});
   assert.equal(t.candidateFrame,s.nativePCM.manual12.frame);
   const before=JSON.stringify(f);
   const tags=await Hints.inspect(f,{frame:s.pointer,frameDuration,selected:t.sample,nearest:true});
   assert.equal(JSON.stringify(f),before);
   const near=e=>Math.abs(e.time-cut)<=.55+1e-9;
   const local=f.candidates.filter(near);
   const frames=kind=>local.filter(e=>tags[kind].includes(e.sample)).map(e=>e.frame);
   report.rows.push({key,reference:s.reference.frame,pointer:s.pointer,choice:t.candidateFrame,
      sourceSample:t.sample+s.beginSample,rows:local.length+(f.details||[]).filter(near).length,pulseFrames:frames('pulse'),weakFrames:frames('weak')});
 }
 assert(report.rows.some(row=>row.pulseFrames.length>0),'no positive control at source sample rate');
 return report;
}
async function main(){
 os.setPriority(0,10);
 const [arg,mode='check',extra]=process.argv.slice(2);
 assert(['dry','seal','check'].includes(mode)&&!extra);
 const dir=path.resolve(arg),out=path.join(dir,'fixture-hints.json');
 const report=await fixtureHints(dir),text=JSON.stringify(report,null,2)+'\n';
 if(mode==='seal')fs.writeFileSync(out,text,{flag:'wx'});
 if(mode==='check'){guard(out);assert.equal(fs.readFileSync(out,'utf8'),text);}
 console.log(report.rows);
}
module.exports={fixtureHints};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
