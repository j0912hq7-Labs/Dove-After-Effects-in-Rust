'use strict';
// Requires the existing packaged audio worker and a writable local temp directory.
// No AE, private sources, user project or network. The WAV is synthesized on demand.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test,after}=require('node:test'),assert=require('node:assert/strict');
const base=path.resolve(process.env.DOVE_AUDIO_UNIT_ROOT||path.join(__dirname,'..'));
const {openTestSpace,runtime}=require(path.join(base,'audio-core/qa/common.cjs'));
const Runner=require(path.join(base,'Dove/js/audio-runner.js')),Timing=require(path.join(base,'Dove/js/timing-plan.js'));
const {cases,build}=require('./audio-clock-cases.cjs');
const {folder:root,close}=openTestSpace();
runtime(root,path.join(base,'Dove'));
after(async()=>{Runner.releaseWorker();await close();});
function write(name,wav){
 const f=path.join(root,name);assert.ok(path.dirname(path.dirname(f))===root);fs.writeFileSync(f,wav,{flag:'wx'});return f;
}
function harness(){
 const all={},steps=[];
 const status={session:'A',beat:true,audioSource:'mix'};
 function node(){
  const callbacks={};
  return {value:'',children:[],appendChild(v){this.children.push(v);if(v.id)all[v.id]=v;},
    setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},
    addEventListener(k,cb){(callbacks[k]??=[]).push(cb);},
    send(k){for(const cb of callbacks[k]||[])cb.call(this,{});}};
 }
 for(const id of ['beatBox','beatWave','beatSummary','beatOffset','bMinus','bPlus','beatAuto','audioSource','audioReload','audioAnalyze','beatSwitch'])all[id]=node();
 const window={document:{getElementById:k=>all[k],createElement:node},DoveStudioState:()=>status,setTimeout:f=>steps.push(f),
    cep_node:{require:name=>name.endsWith('audio-runner.js')?Runner:require(name)}};
 for(const file of ['timing-plan','generate','audio-ui']){
  const real=path.join(base,'Dove/js/'+file+'.js');
  vm.runInNewContext(fs.readFileSync(real,'utf8'),{window,setTimeout,clearTimeout},{filename:real});
 }
 const ui=window.DoveAudioUI;
 function flush(){while(steps.length)steps.shift()();}
 async function run({request}){
  const target={compId:status.compId,projectKey:status.projectKey,atPlayhead:true,expect:{time:status.frame*status.frameDuration}};
  const result=await window.DoveGenerate.beat({request,target,root,sourceId:'mix',
    plan:{lengthMode:'manual',frames:12,offsetFrames:Number(all.beatOffset.value)}});
  ui.render(result);flush();return result;
 }
 return {status,flush,all,ui,run};
}
function rig(suffix){
 const s=cases['499-'+suffix],h=harness(),rate=48000,fd=0.03336670003337;
 const vars={stamp:s.tag,available:true,cacheable:true};
 Object.assign(h.status,{frame:s.pointer,frameDuration:fd,frameCount:s.frames,origin:0,projectKey:'A.51',compId:15784});
 const renders=[];
 function request(action,payload){
  const i=payload.audio.scanFrame??h.status.frame;
  const lo=Math.max(0,i-119),end=Math.min(s.frames,i+119),origin=Math.ceil(lo*4800000/2997),count=Math.round((end-lo)*4800000/2997);
  const info={sourceId:'mix',signature:vars.stamp+'/'+lo,cacheable:vars.cacheable,available:vars.available,
   windowStart:lo*fd,windowEnd:end*fd,duration:(end-lo)*fd,frameCount:s.frames,
   context:{cut:h.status.frame*fd,frameDuration:fd,firstFrame:0,lastFrame:s.frames,trimmedStart:lo>0,trimmedEnd:end<s.frames},
   scanFrame:payload.audio.scanFrame,scanSignature:'composition'};
  if(action==='audioInspect')return Promise.resolve(info);
  assert.equal(action,'audioRender');assert.equal(payload.audio.signature,info.signature);
  const wav=build(s.tag),data=Buffer.concat([wav.subarray(0,44),wav.subarray(44+origin*4,44+(origin+count)*4)]);
  data.writeUInt32LE(data.length-8,4);data.writeUInt32LE(data.length-44,40);
  const file=write('DoveAudio-'+payload.audio.ticket+'/sound.wav',data);
  renders.push([lo,end]);
  return Promise.resolve({...info,file,temporary:true});
 }
 return {h,s,vars,renders,run:()=>h.run({request})};
}
for(const k of ['minus','half','plus'])test('offset 499.5/'+k+' has a stable raw clock from worker to panel, cache and lock',async()=>{
 const {h,s,vars,renders,run}=rig(k);
 const first=await run(),f=first.features,t=first.timing,c=first.audition;
 assert.equal(f.mixClock,'ae-pcm-ceil-v1');
 assert.equal(f.sampleOrigin,s.crop.expectedOrigin);assert.equal(f.timeOrigin,607008/48000);
 assert.equal(f.requestedOrigin,379*h.status.frameDuration);
 assert.equal(t.sample,s.crop.local);assert.equal(t.sampleTime,s.seconds);
 assert.equal(t.candidateFrame,s.hit);assert.equal(Math.round(t.peak/h.status.frameDuration),s.hit);
 assert.ok(Math.abs(t.quantizationMs-s.quantizationMs)<1e-7);
 assert.ok(h.all.audioStamp.textContent.includes((s.seconds*1000).toFixed(3)+' ms'));
 const rawIndex=Math.round((s.seconds-c.timeOrigin)*48000),pcm=c.decode();
 assert.ok(pcm.channels[0][rawIndex]>0.6&&pcm.channels[1][rawIndex]<-0.6);
 h.all.audioLock.send('click');h.flush();
 for(const delta of [-1,0,1]){
   h.all.beatOffset.value=String(delta);h.all.beatOffset.send('change');h.flush();
   const r=await run();assert.equal(r.timing.lockedFrame,s.hit);assert.equal(r.timing.sampleTime,s.seconds);
   assert.equal(Math.round(r.timing.peak/h.status.frameDuration),s.hit+delta);
 }
 assert.equal(renders.length,1);assert.equal(h.ui.cue().locked,s.hit);
 vars.available=false;
 await assert.rejects(run(),{code:'AUDIO_TARGET_CHANGED'});h.ui.clear();
});
test('a full score with a late focus confirms the real sample origin before stitching',async()=>{
 const {h,s,run}=rig('half');h.all.audioScan.send('click');
 const x=await run(),events=x.sweep.events;
 assert.equal(events.length,1);assert.equal(events[0].frame,500);
 assert.equal(events[0].time,s.seconds);assert.equal(Math.round(events[0].origin*48000)+events[0].sample,800000);
 assert.equal(x.timing.sample,s.crop.local);assert.equal(x.timing.sampleTime,s.seconds);
 assert.equal(h.ui.cue().candidate,500);
 h.status.frameCount--;assert.equal(h.ui.cue(),null);assert(h.all.audioSweep.hidden);h.ui.clear();
});
test('raw and corrected clocks remain distinct; an old session record is never silently upgraded',async()=>{
 const {h,s,run,renders}=rig('half');
 const read=Runner.readCached,keys=[];
 Runner.readCached=o=>{keys.push(o.cacheKey);return read(o);};
 try{
   await run();await run();assert.equal(renders.length,1);
   assert.equal(JSON.parse(keys[0])[0],Timing.mixClock);
   h.status.projectKey='A.65';await run();assert.equal(renders.length,2);
   assert.notEqual(keys[0],keys.at(-1));
   const raw={timeOrigin:379*h.status.frameDuration,sampleRate:s.sr,sampleCount:360000,candidates:[]};
   const info={windowStart:raw.timeOrigin,context:{frameDuration:h.status.frameDuration}};
   const a=Timing.alignMix(raw,info);assert.equal(Timing.alignMix(a,info),a);assert.notEqual(a,raw);
   assert.throws(()=>Timing.alignMix({...a,sampleOrigin:a.sampleOrigin-1},info),{code:'AUDIO_TARGET_CHANGED'});
   assert.throws(()=>Timing.alignMix(a,{...info,windowStart:info.windowStart+0.00001}),{code:'AUDIO_TARGET_CHANGED'});
 }finally{Runner.readCached=read;h.ui.clear();}
});
test('expression-driven mixes cannot reuse the focused sweep or session PCM',async()=>{
 const {h,run,renders,vars}=rig('half');vars.cacheable=false;
 h.status.frame=119;h.all.audioScan.send('click');await run();
 assert.equal(renders.filter(v=>v[0]===0).length,2);
 await run();assert.equal(renders.filter(v=>v[0]===0).length,3);h.ui.clear();
});
