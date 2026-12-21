'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Timing=require('../Dove/js/timing-plan.js');
const ctx=(fps=30)=>({cut:5,frameDuration:1/fps,firstFrame:0,lastFrame:Math.round(10*fps),defaultSeconds:.7});
test('no audio uses the explicit default without shifting the physical cut',()=>{
 const r=Timing.resolve(ctx(),null,{enabled:true,lengthMode:'auto',presetPeak:50});
 assert.equal(r.cut,5);assert.equal(r.peak,5);assert.equal(r.frames,21);assert.equal(r.synced,false);assert.ok(r.warning);
 assert.equal(r.pre+r.post+1,r.frames);assert.ok(Math.abs(r.t1-r.t0-20/30)<1e-9);
});

const beat=(time=5.1,confidence=.95,attack=.04,decay=.32)=>({version:1,silent:false,candidates:[{time,confidence,strength:.8,attack,decay}]});
test('signed offsets move the audible peak by real frames while the physical cut stays fixed',()=>{
 const f=beat(); const a=Timing.resolve(ctx(),f,{enabled:true,offsetFrames:-2,lengthMode:'manual',frames:25});
 const b=Timing.resolve(ctx(),f,{enabled:true,offsetFrames:2,lengthMode:'manual',frames:25});
 assert.equal(a.cut,5);assert.equal(b.cut,5);assert.ok(Math.abs(a.peak-151/30)<1e-9);assert.ok(Math.abs(b.peak-155/30)<1e-9);
 assert.equal(a.frames,25);assert.equal(b.frames,25);assert.equal(a.synced,true);assert.equal(b.offsetFrames,2);
});
test('disabled, silent, weak and distant candidates never manufacture a synchronized peak',()=>{
 for(const [f,o,warning] of [[beat(),{enabled:false},''],[{version:1,silent:true,candidates:[]},{enabled:true},'SILENT_AUDIO'],[beat(5,.3),{enabled:true},'LOW_CONFIDENCE'],[beat(6),{enabled:true},'NO_NEARBY_ONSET']]) {
  const r=Timing.resolve(ctx(),f,Object.assign({offsetFrames:9,lengthMode:'manual',frames:31},o));
  assert.equal(r.frames,31);assert.equal(r.peak,5);assert.equal(r.synced,false);assert.equal(r.offsetFrames,0);assert.equal(r.warning,warning);
 }
});
test('long tails produce longer automatic windows than short attacks, without BPM grids',()=>{
 const short=Timing.resolve(ctx(),beat(5,.9,.02,.16),{enabled:true,lengthMode:'auto'});
 const long=Timing.resolve(ctx(),beat(5,.9,.05,.75),{enabled:true,lengthMode:'auto'});
 assert.equal(short.synced,true);assert.ok(long.frames>short.frames);assert.ok(long.frames<=27);assert.equal(long.basis,'audio');
});
test('manual frame counts survive audio duration and tempo choices exactly',()=>{
 for(const frames of [4,18,57,120]){
  const r=Timing.resolve(ctx(),beat(5,.9,.1,.8),{enabled:true,lengthMode:'manual',frames,tempo:.4});
  assert.equal(r.frames,frames);assert.equal(r.pre+r.post+1,frames);assert.ok(r.peakPercent>=20&&r.peakPercent<=80);
 }
});
test('impossible signed offsets and boundary windows throw conflicts rather than clipping',()=>{
 assert.throws(()=>Timing.resolve(ctx(),beat(),{enabled:true,offsetFrames:30,lengthMode:'manual',frames:12}),e=>e.code==='TIMING_CONFLICT');
 assert.throws(()=>Timing.resolve({...ctx(),cut:0},null,{enabled:false,lengthMode:'manual',frames:10}),e=>e.code==='TIMING_CONFLICT');
 assert.throws(()=>Timing.resolve({...ctx(),cut:9.98},beat(9.98),{enabled:true,lengthMode:'manual',frames:10}),e=>e.code==='TIMING_CONFLICT');
 assert.throws(()=>Timing.resolve(ctx(),beat(),{enabled:true,offsetFrames:.5}),e=>e.code==='TIMING_INVALID');
 assert.throws(()=>Timing.resolve(ctx(),null,{lengthMode:'manual',frames:3}),e=>e.code==='TIMING_INVALID');
});
test('23.976, 29.97 and 60 fps use their actual frame duration and last-exclusive bounds',()=>{
 for(const fps of [24000/1001,30000/1001,60]){
  const fd=1/fps,c={cut:150*fd,frameDuration:fd,firstFrame:100,lastFrame:200};
  const r=Timing.resolve(c,beat(152*fd),{enabled:true,offsetFrames:-1,lengthMode:'manual',frames:19});
  assert.ok(Math.abs(r.peak-151*fd)<1e-9);assert.equal(r.cut,c.cut);assert.equal(r.frames,19);
  for(const t of [r.peak,r.t0,r.t1])assert.ok(Math.abs(t/fd-Math.round(t/fd))<1e-7);
  assert.ok(r.t0>=100*fd&&r.t1<200*fd);assert.ok(r.cut>=r.t0+fd-1e-9&&r.cut<=r.t1-fd+1e-9);
 }
});
test('shared timing API loads without Node in browser and ExtendScript globals',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('../Dove/js/timing-plan.js'),'utf8');
 for(const sandbox of [{window:{}},{$:{global:{}}}]){vm.runInNewContext(source,sandbox);const api=sandbox.window||sandbox.$.global;assert.equal(api.DoveTimingPlan.resolve(ctx(),null,{}).frames,21);}
});
