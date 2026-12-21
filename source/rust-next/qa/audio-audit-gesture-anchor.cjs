'use strict';
// Mathematical control only. Does not modify the product or simulate how AE
// itself chooses a sample. Compare exact raw cuts with a whole-second lead-in
// + integer cut in the ordinary analyzer. No AE, no listening, no private data.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const {clip,sha,digest}=require('./audio-audit-predict.cjs');
const F=require('./audio-audit-gesture-v8-cases.cjs'),M=require('./audio-audit-gesture-mix.cjs');
const A=require('../Dove/js/audio-analysis'),T=require('../Dove/js/timing-plan');
function anchor(first,end,rate){
 assert(first>=0&&Number.isFinite(end)&&end>first&&end-first<=8+1e-7);
 const start=Math.floor(first),begin=T.firstSample(first,rate),stop=T.firstSample(end,rate);
 // Whole seconds are integer PCM locations for every allowed rate. The
 // extra eight queue ticks provide >= 1 sample, even at 8 kHz.
 const tick=30720,renderTicks=Math.ceil((end-start)*tick)+8;
 const samples=Math.floor(rate*renderTicks/tick);
 const lead=begin-start*rate,last=stop-start*rate;
 assert(lead>=0&&lead<=rate&&last>lead&&last<samples);
 assert(samples/rate<=A.LIMITS.maxDuration);
 const maxBytes=samples*A.LIMITS.maxChannels*4+4096;
 assert(maxBytes<A.LIMITS.maxBytes);
 return {start,begin,stop,lead,last,samples,renderTicks,maxBytes};
}
function trim(rendered,spec){
 const h=A.header(rendered);assert.equal(h.bits,16);assert(h.little);
 assert.equal(spec.begin-spec.lead,spec.start*h.rate);
 assert(h.frames>=spec.last&&h.frames<=spec.samples+1,'bad host length');
 return clip(rendered,h,spec.lead,spec.last);
}
function synth(s,raw,label,slot,event){
 const h=A.header(raw,true),fd=s.fd,first=slot.first*fd,end=slot.last*fd,info=anchor(first,end,h.rate);
 const start=info.start*h.rate;
 const chunk=clip(raw,h,start,start+info.samples),result=trim(chunk,info);
 const expected=clip(raw,h,info.begin,info.stop);assert.deepEqual(sha(result),sha(expected));
 assert.throws(()=>trim(clip(raw,h,start,info.stop-1),info));
 assert.throws(()=>trim(clip(raw,h,start,start+info.samples+2),info));
 const options={frameDuration:fd,timeOrigin:first};
 const context={cut:s.pointer*fd,pointer:s.pointer*fd,frameDuration:fd,firstFrame:0,lastFrame:s.total,trimmedStart:slot.first>0,trimmedEnd:slot.last<s.total};
 const win={context,frameCount:s.total,windowStart:first,windowEnd:end};
 const f=T.forWindow(T.alignMix(A.analyze(result,options),win),context,win);
 const candidates=f.candidates.concat(f.details||[]),b=candidates.find(v=>v.sample+info.begin===event);
 assert.equal(f.sampleOrigin,info.begin);assert.equal(f.sampleCount,info.stop-info.begin);
 // Do not credit a marker the original detector did not emit.
 let marker=null;
 if(b){
  assert.equal(b.frame,T.eventFrame(event/h.rate,fd));
  const o={lockedSample:b.sample,frames:12,lengthMode:'manual',offsetFrames:0,rule:'nearest'};
  const t=A.plan(context,T.eligible(f,o),o);assert.equal(t.sample,b.sample);assert.equal(t.candidateFrame,b.frame);
  marker={local:b.sample,source:event,frame:b.frame,nearBoundary:b.nearBoundary};
 }
 if(label==='pointer'||label.startsWith('499-'))assert(marker);
 return {label,source:sha(raw),first:slot.first,end:slot.last,info,bytes:sha(result),marker};
}
function main(z){
 const {s,slots}=z,b=fs.readFileSync(s.wav);
 const pre={version:1,purpose:'Synthetic integer-anchor control. No real AE rendering. No release decision.',product:z.products,script:digest(__filename),
  rates:[8000,11025,16000,22050,24000,32000,44100,47999,48000,88200,96000],verified:0,maxBytes:0,worstGuardSamples:Infinity,rows:[]};
 for(const rate of pre.rates)for(const fd of [1/24,1/25,.03336670003337,1001/30000,1/30,1/60,1/120]){
  const radius=Math.floor(4/fd+1e-9);
  for(let f=0;f<1801;f++){
   const e=anchor(f*fd,(f+radius*2)*fd,rate);
   pre.maxBytes=Math.max(pre.maxBytes,e.maxBytes);pre.worstGuardSamples=Math.min(pre.worstGuardSamples,e.samples-e.last);pre.verified++;
  }
 }
 for(const [key,slot]of Object.entries(slots))pre.rows.push(synth(s.spec,b,key,slot,228228));
 const clocks=F.checked(__dirname,'audio-clock-cases.cjs','67c75c295a3466dde8a2ff0d149aeb9079db53c05d8a2ab2f35aa36b23794321');
 const historical=require(clocks);
 for(const label of ['499-minus','499-half','499-plus']){
  const tag=historical.cases[label],raw=historical.build(label);
  const row=synth({fd:s.spec.fd,pointer:498,total:600},raw,label,{first:379,last:600},tag.sample);
  assert.equal(row.marker.local,tag.crop.local);assert.equal(row.marker.frame,tag.hit);pre.rows.push(row);
 }
 assert(!require.cache[require.resolve('./native-lib.cjs')]);return pre;
}
if(require.main===module){
 os.setPriority(0,10);
 const [arg,mode,extra]=process.argv.slice(2);assert(!extra&&(mode===undefined||mode==='--record'));
 const z=M.setup(arg),out=main(z);console.log(out.verified,out.maxBytes,out.worstGuardSamples,out.rows.map(a=>[a.label,a.marker?.local,a.marker?.frame]));
 if(mode==='--record'){
  const b=Buffer.from(JSON.stringify(out,null,2)+'\n'),name='anchor-model-'+sha(b).slice(0,8)+'.json';
  const p=path.join(z.d.out,name);if(fs.existsSync(p))F.checked(z.d.out,name,sha(b));else fs.writeFileSync(p,b,{flag:'wx'});
  console.log(name,sha(b));
 }
}
module.exports={anchor,trim,main};