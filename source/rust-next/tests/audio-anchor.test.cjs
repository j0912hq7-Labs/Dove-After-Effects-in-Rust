'use strict';
// Synthetic controls. The independent v8 AE captures are replayed separately
// by qa/audio-audit-anchor-replay.cjs and never bundled with the plugin.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const A=require('../Dove/js/audio-analysis.js'),T=require('../Dove/js/timing-plan.js');
const {wave}=require('../audio-core/qa/common.cjs'),{edit}=require('./host-harness.cjs');
const fd=.03336670003337;
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,[x,y].join(' vs '));
function descriptor(first,last,dt=fd,wrapped=false){
 const t=first*dt,end=last*dt,anchor=Math.floor(t+1e-9);
 return {first:t,end,clock:'ae-pcm-anchor-v2',anchor,ticks:Math.ceil((end-anchor)*30720-1e-6)+8,wrapped};
}
function info(w,dt=fd){
 return {windowStart:w.first,windowEnd:w.end,duration:w.end-w.first,context:{frameDuration:dt},
   signature:'synthetic',audioTicket:'test',pcmWindow:w};
}
function reply(w,dt){
 return {...info(w,dt),queueDuration:w.ticks/30720,queueStart:w.wrapped?0:w.anchor,zeroBasedView:w.wrapped};
}
function analyze(b,w,dt=fd){
 const o=info(w,dt);T.verifyWindow(o,reply(w,dt));
 const raw=A.analyze(b,{timeOrigin:w.first,frameDuration:dt,pcmWindow:w});
 assert.equal(A.validCrop(raw,w),true);
 const f=T.alignMix(raw,o);
 assert.equal(T.alignMix(f,o),f);assert.equal(f.sampleOrigin,T.firstSample(w.first,f.sampleRate));
 return f;
}
function toAiff(b){
 const h=A.header(b),n=h.frames*h.channels*2,r=Buffer.alloc(54+n);
 r.write('FORM');r.writeUInt32BE(r.length-8,4);r.write('AIFFCOMM',8);r.writeUInt32BE(18,16);
 r.writeUInt16BE(h.channels,20);r.writeUInt32BE(h.frames,22);r.writeUInt16BE(16,26);
 const p=Math.floor(Math.log2(h.rate));
 r.writeUInt16BE(16383+p,28);r.writeUInt32BE(h.rate*2**(31-p),30);
 r.write('SSND',38);r.writeUInt32BE(n+8,42);
 b.copy(r,54,h.start,h.start+n);r.subarray(54).swap16();return r;
}
const v8=[[23,261],[0,238],[61,299],[1,239],[2,240],[3,241],[4,242],[5,243]];
test('v8 origin regression keeps the 228228th sample at frame 142 for the pointer, both scan slots and five staggered windows',()=>{
 const sr=48000,mark=228228;
 for(const [l,r] of v8){
  const w=descriptor(l,r,fd,r===299),before=T.firstSample(w.first,sr),after=T.firstSample(w.end,sr);
  const bytes=toAiff(wave(sr,w.ticks/30720,[mark/sr-w.anchor]));
  const f=analyze(bytes,w);
  assert.equal(f.sampleCount,after-before);assert.equal(f.candidates.length,1);
  const c=f.candidates[0];assert.equal(c.sample,mark-before);assert.equal(c.frame,142);near(c.time,mark/sr);
  if(l===23){
   assert.equal(before,36837);assert.equal(after,418019);assert.equal(c.sample,191391);
   // Historical floor-origin + ceil-label combination is a known failure.
   assert.equal(T.eventFrame((mark+1)/sr,fd),143);
  }
 }
});
test('exact and adjacent samples across the 499.5 boundary survive pre-roll without a fixed sample shift',()=>{
 const sr=48000;
 for(const [dt,l,r,mark,frame] of [[fd,379,600,799999,499],[fd,379,600,800000,500],[fd,379,600,800001,500],
  [1/30,33,273,248000,155],[1/30,22,262,227996,142],[1/30,0,240,62400,39],[1001/30000,379,600,800000,500]]){
  const w=descriptor(l,r,dt,r===600);
  const f=analyze(wave(sr,w.ticks/30720,[mark/sr-w.anchor]),w,dt),c=f.candidates[0];
  assert.equal(c.frame,frame);assert.equal(c.sample+f.sampleOrigin,mark);near(c.time,mark/sr);
  if(mark===800000&&dt===fd)assert.equal(c.sample,192992);
 }
});
test('crop boundaries use the actual PCM rate, exclude prefix and suffix and retain exactly the requested half-open interval',()=>{
 for(const sr of [8000,11025,22050,44100,48000,96000]){
  for(const channels of [1,2]){
   const w=descriptor(61,299,fd,true),base=w.anchor*sr;
   const skip=T.firstSample(w.first,sr)-base,end=T.firstSample(w.end,sr)-base;
   const size=w.ticks*sr/30720;
   for(const count of new Set([Math.floor(size),Math.ceil(size)])){
    const raw=wave(sr,count/sr,[],channels),pos=i=>44+i*2*channels;
    raw.writeInt16LE(18911,pos(skip-1));raw.writeInt16LE(23212,pos(end));raw.writeInt16LE(8302,pos(count-1));
    const b=channels===1?raw:toAiff(raw),f=analyze(b,w);
    assert.equal(f.silent,true);assert.equal(f.candidates.length,0);
    assert.equal(f.crop.skip,skip);assert.equal(f.crop.rawCount,count);assert.equal(f.sampleCount,end-skip);
    assert.equal(f.sampleOrigin,base+skip);
   }
  }
 }
});
test('adjacent audition decodes the same PCM including first and last valid samples, with no pre-roll and no post-roll',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Dove-Audio-Anchor-'));
 const p=path.join(dir,'test.aif');
 try{
  const w=descriptor(61,299,fd,true),sr=48000,skip=T.firstSample(w.first,sr)-w.anchor*sr,end=T.firstSample(w.end,sr)-w.anchor*sr;
  const src=wave(sr,w.ticks/30720,[]);
  for(let j=0;j<(src.length-44)/4;j++){const x=(j*7+430)%32767;src.writeInt16LE(x,44+j*4);src.writeInt16LE(-x,46+j*4);}
  const raw=toAiff(src),expected=A.decode(src).channels;fs.writeFileSync(p,raw,{flag:'wx'});
  const fileno=fs.openSync(p,'r');
  try{
   const origin=T.firstSample(w.first,sr)/sr;
   assert.throws(()=>A.excerpt(fileno,raw.length,w.first,w.first,w),{code:'AUDIO_CHANGED'});
   for(const n of [0,Math.floor((end-skip)/2),end-skip-1]){
    const l=Math.max(0,n-60000),r=Math.min(end-skip,n+60000);
    const clip=A.excerpt(fileno,raw.length,origin,origin+n/sr,w);
    near(clip.timeOrigin,origin+l/sr);assert.equal(clip.frameCount,r-l);
    const pcm=clip.decode();
    for(let c=0;c<2;c++){
     const a=expected[c].subarray(skip+l,skip+r),b=pcm.channels[c];
     assert.equal(a.length,b.length);
     assert.equal(a.findIndex((x,i)=>x!==b[i]),-1);
    }
   }
  }finally{fs.closeSync(fileno);}
 }finally{if(fs.existsSync(p))fs.unlinkSync(p);fs.rmdirSync(dir);}
});
test('missing or altered timebase, malformed render length and stale crop metadata are refused before reuse',()=>{
 const w=descriptor(23,261),sr=48000,raw=wave(sr,w.ticks/30720,[4]),o=info(w),f=analyze(raw,w);
 const range={code:'AUDIO_RANGE'},changed={code:'AUDIO_TARGET_CHANGED'};
 for(const patch of [{clock:'ae-grid-v1'},{anchor:w.anchor+1},{ticks:w.ticks+1},{ticks:w.ticks-1},{wrapped:NaN},{first:-1},{end:12}]){
  const bad={...w,...patch};
  assert.throws(()=>T.verifyWindow(info(bad)),changed);
  assert.throws(()=>A.analyze(raw,{timeOrigin:bad.first,pcmWindow:bad}),range);
  assert.equal(A.validCrop(f,bad),false);
 }
 assert.throws(()=>T.verifyWindow({...o,pcmWindow:undefined}),changed);
 assert.throws(()=>A.analyze(raw,{timeOrigin:0,pcmWindow:w}),range);
 assert.throws(()=>A.analyze(raw,{timeOrigin:w.first,pcmWindow:w,continuous:true}),range);
 for(const patch of [{pcmWindow:null},{signature:'another'},{zeroBasedView:!w.wrapped},{queueStart:w.first},
  {queueDuration:(w.ticks-1)/30720},{windowEnd:w.end+fd},{pcmWindow:{...w,ticks:w.ticks-1}}]){
   assert.throws(()=>T.verifyWindow(o,{...reply(w),...patch}),changed);
 }
 for(const patch of [{skip:f.crop.skip+1},{rawCount:f.sampleCount},{count:f.sampleCount-1},{clock:'ae-grid-v1'}]){
  assert.throws(()=>T.alignMix({...f,crop:{...f.crop,...patch}},o),changed);
 }
 for(const duration of [w.end-w.first,w.end-w.anchor,(w.ticks-2)/30720,(w.ticks+2)/30720]){
  assert.throws(()=>A.analyze(wave(sr,duration,[]),{timeOrigin:w.first,pcmWindow:w}),range);
 }
 const standalone=A.analyze(raw,{timeOrigin:w.first});
 assert.equal(standalone.crop,undefined);assert.equal(A.validCrop(standalone,w),false);
 assert.throws(()=>T.alignMix(standalone,o),changed);
});
test('a change only to the display origin invalidates the mix key and common scan key',()=>{
 const e=edit();e.c.frameDuration=fd;e.c.duration=299*fd;e.c.time=142*fd;e.A.outPoint=e.c.duration;e.A.hasAudio=true;e.select();
 const inspect=()=>{
  const x=e.dispatch('audioInspect',{compId:e.c.id,atPlayhead:true,expect:{time:e.c.time},audio:{sourceId:'mix',scanFrame:142}});
  assert(x.ok,x.error);return x.data;
 };
 e.c.displayStartTime=0;const old=inspect();assert.equal(old.pcmWindow.wrapped,false);
 e.c.displayStartTime=3603.6;const now=inspect();assert.equal(now.pcmWindow.wrapped,true);
 assert.notEqual(now.signature,old.signature);assert.notEqual(now.scanSignature,old.scanSignature);
 assert.equal(now.pcmWindow.clock,A.PCM_CLOCK);assert.equal(now.pcmWindow.clock,T.mixClock);
 assert.equal(T.firstSample(now.windowStart,48000),36837);
});
