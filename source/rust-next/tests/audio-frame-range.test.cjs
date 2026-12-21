'use strict';
// Focused checks for the half-open composition interval and physical cut.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const Timing=require('../Dove/js/timing-plan'),Audio=require('../Dove/js/audio-analysis'),Hints=require('../Dove/js/audio-hints');
const sr=48000;
function fixture(fd,frames,first,head,edit=undefined){
 const context={cut:head*fd,pointer:head*fd,frameDuration:fd,firstFrame:0,lastFrame:frames,editFrame:edit,trimmedStart:first>0};
 const info={frameCount:frames,context,windowStart:first*fd,windowEnd:frames*fd};
 const origin=Timing.firstSample(info.windowStart,sr),n=Timing.firstSample(info.windowEnd,sr)-origin;
 const f={engine:Audio.ENGINE,version:Audio.VERSION,abi:Audio.ABI,sampleRate:sr,sampleCount:n,windows:1,silent:false,timeOrigin:info.windowStart,
  duration:n/sr,candidates:[],details:[],frameStep:.01,envelope:Array.from({length:Math.ceil(n/480)},(_,i)=>({time:i/100,rms:.031,flux:.003,low:.002}))};
 function add(sample,kind='beat'){
  f[kind==='detail'?'details':'candidates'].push({time:info.windowStart+sample/sr,sample,confidence:.8,strength:.9,attack:.04,decay:.24,kind});
 }
 function render(){const input=Timing.alignMix(f,info),saved=JSON.stringify(input),rows=Timing.forWindow(input,context,info);
  assert.equal(JSON.stringify(input),saved);return rows;}
 return {fd,context,info,f,n,origin,add,render};
}
const options={lengthMode:'manual',frames:12,offsetFrames:0,rule:'nearest'};
test('half-frame selection preserves the raw sample and hides only frames outside the actual composition',()=>{
 for(const fd of [1/24,1/25,1/30,.03333333333333,1/60,100/2997,1001/30000]){
  const h=fixture(fd,1000,1000-Math.round(4/fd),990);
  const threshold=Timing.firstSample(999.5*fd,sr)-h.origin;
  h.add(threshold-1);h.add(threshold);h.add(h.n-1,'detail');
  const rows=h.render();
  assert.deepEqual(rows.candidates.map(x=>x.frame),[999]);
  assert.equal(rows.candidates[0].sample,threshold-1);
  assert.deepEqual(rows.details,[]);
  assert.deepEqual(rows.edgeCandidates.map(x=>x.frame),[1000,1000]);
  assert.equal(rows.edgeCandidates[0].time,(h.origin+threshold)/sr);
  assert.equal(rows.edgeCandidates[1].sample,h.n-1);
  for(const sample of [threshold,h.n-1])
   assert.throws(()=>Timing.eligible(rows,{lockedSample:sample}),{code:'AUDIO_TARGET_CHANGED'});
  assert.deepEqual(Timing.forWindow(rows,h.context,h.info),rows);
 }
});
test('417 stays distinct from the edit at 410; shortening to eight frames refuses instead of switching the beat',()=>{
 const h=fixture(1001/30000,520,297,417,410);
 h.add(Math.round(410*h.fd*sr)-h.origin);
 h.add(Math.round(417*h.fd*sr)-h.origin);
 h.add(h.n-1);
 const rows=h.render();
 for(const rule of ['nearest','locked']){
  const o=rule==='locked'?{...options,lockedSample:rows.candidates[1].sample}:options;
  const answer=Audio.plan(h.context,Timing.eligible(rows,o),o);
  assert.equal(answer.candidateFrame,417);assert.equal(answer.frames,12);
  assert.equal(Math.round(answer.peak/h.fd),417);
  assert.throws(()=>Audio.plan(h.context,Timing.eligible(rows,o),{...o,frames:8}),{code:'TIMING_CONFLICT'});
 }
 // Shot bounds are not the composition. A real onset outside the handle still
 // produces a conflict instead of being discarded in favour of another beat.
 h.context.lastFrame=415;
 assert.deepEqual(h.render().candidates.map(x=>x.frame),[410,417]);
 assert.throws(()=>Audio.plan(h.context,h.render().candidates,options),{code:'TIMING_CONFLICT'});
});
test('the same bounds apply to the full scan and to an untrimmed composition with negative offset',()=>{
 const h=fixture(1/30,120,0,115);h.add(h.n-80);
 const s={signature:'a',frameDuration:h.fd,duration:h.info.windowEnd,frameCount:120,events:[],envelope:[],windows:0};
 const slot=Timing.scanWindows(120,h.fd)[0];
 Timing.appendWindow(s,slot,{...h.info,scanSignature:'a',scanFrame:slot.scanFrame,duration:h.info.windowEnd},Timing.alignMix(h.f,h.info));
 assert.deepEqual(s.events,[]);
 for(const offsetFrames of [0,-6]){
  const r=Audio.plan(h.context,h.render().candidates,{...options,offsetFrames});
  assert(!r.synced);assert.equal(r.offsetFrames,0);assert.equal(r.warning,'NO_NEARBY_ONSET');
 }
});
test('native 29.97 tail reproduction routes exactly one valid candidate into planning, hints and the displayed feature set',async()=>{
 const h=fixture(.03336670003337,1000,781,900);
 h.add(189703);h.add(h.n-40);
 const before=JSON.stringify(h.f),seen=[];
 const runner={readCached:()=>h.f,planBeat:async({context,beats,plan})=>{seen.push(beats.map(b=>b.frame));return Audio.plan(context,beats,plan);}};
 const w={DoveTimingPlan:Timing,cep_node:{require:name=>{if(name==='path'||name==='os')return require(name);assert.match(name,/audio-runner\.js$/);return runner;}}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../Dove/js/generate.js'),'utf8'),{window:w,console});
 const result=await w.DoveGenerate.beat({root:'fake',enabled:true,sourceId:'mix',plan:options,
  target:{compId:1,projectKey:'fake'},request:async action=>{
   assert.equal(action,'audioInspect');return {...h.info,available:true,sourceId:'mix',cacheable:true,signature:'valid'};
  }});
 assert.deepEqual(seen,[[899]]);assert.equal(result.timing.candidateFrame,899);
 assert.deepEqual(result.features.candidates.map(b=>b.frame),[899]);
 assert.deepEqual(result.features.edgeCandidates.map(b=>b.frame),[1000]);
 assert.equal(result.features.candidates[0].time,(h.origin+189703)/sr);
 assert.equal(JSON.stringify(h.f),before);
 const tags=await Hints.inspect(result.features,{frame:900,frameDuration:h.fd,nearest:true,selected:189703});
 assert(![...tags.pulse,...tags.weak].includes(h.n-40));
});