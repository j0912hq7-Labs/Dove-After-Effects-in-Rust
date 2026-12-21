'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test,after}=require('node:test'),assert=require('node:assert/strict');
const {wave,openTestSpace,runtime}=require('./common.cjs');
const product=path.resolve(__dirname,'../../Dove');
const Audio=require(path.join(product,'js/audio-analysis.js'));
const Runner=require(path.join(product,'js/audio-runner.js'));
const Timing=require(path.join(product,'js/timing-plan.js'));
const {folder:root,close}=openTestSpace();
runtime(root,product);
after(async()=>{Runner.releaseWorker();await close();});
function context(frame,fd=1/30){
 return {cut:frame*fd,frameDuration:fd,firstFrame:0,lastFrame:1500};
}
const manual={lengthMode:'manual',frames:16};
function write(file,buffer){
 const out=path.join(root,file);
 fs.writeFileSync(out,buffer,{flag:'wx'});
 return out;
}
const file=write('临时 音频.wav',wave(48000,8,[1.3,1.362,155/30]));
test('integer targets and signed offsets survive opposite-phase channels, time origins and fractional rates',()=>{
 for(const fps of [24000/1001,24,25,30000/1001,30,50,60000/1001,60]){
  const fd=1/fps;
  for(const pointer of [37,153]){
   const origin=(pointer-25)*fd;
   const b=wave(48000,2,[27*fd]);
   const f=Audio.analyze(b,{timeOrigin:origin,frameDuration:fd});
   assert.equal(f.candidates.length,1);
   const h=f.candidates[0];
   assert.equal(h.frame,pointer+2);
   assert.equal(h.sample,Math.round(27*fd*48000));
   for(const offsetFrames of [-1,0,1]){
    const t=Audio.plan(context(pointer,fd),f.candidates,{...manual,offsetFrames});
    assert.equal(Math.round(t.peak/fd),pointer+2+offsetFrames);
    assert.equal(t.cut,pointer*fd);
    assert.equal(t.sample,h.sample);
    assert.ok(Math.abs(t.quantizationMs)<0.011);
   }
   const quiet=Audio.analyze(wave(48000,2,[]),{timeOrigin:origin,frameDuration:fd});
   assert.equal(quiet.silent,true);
   const t=Audio.plan(context(pointer,fd),quiet.candidates,manual);
   assert.equal(t.synced,false);
   assert.equal(Math.round(t.cut/fd),pointer);
  }
 }
});
test('half-frame warnings retain exact signed quantization, manual lock and primary selection',()=>{
 const fd=1/30;
 for(const delta of [-1,0,1]){
  const at=(38.5*1600+delta)/48000;
  const f=Audio.analyze(wave(48000,2,[at]),{frameDuration:fd});
  const h=f.candidates[0];assert.ok(h.nearBoundary);
  const t=Audio.plan(context(37),[h],{...manual,lockedSample:h.sample});
  assert.equal(t.lockedFrame,delta<0?38:39);
  assert.ok(Math.abs(t.quantizationMs-1000*(t.lockedFrame*fd-at))<1e-7);
  assert.equal(t.rule,'locked');
 }
 const seed={time:38*fd,sample:38*1600,confidence:.94,strength:.1,attack:.04,decay:.18};
 const strong={...seed,time:41*fd,sample:41*1600,confidence:.65,strength:.85};
 const weak={...seed,time:40*fd,sample:40*1600,confidence:.45,strength:.04};
 const f={candidates:[seed,strong],details:[weak]};
 const near=Audio.plan(context(37),f.candidates,{...manual,rule:'nearest'});
 const loud=Audio.plan(context(37),f.candidates,{...manual,rule:'strongest'});
 assert.equal(near.candidateFrame,38);assert.equal(loud.candidateFrame,41);
 const opt={...manual,lockedSample:weak.sample};
 assert.equal(Audio.plan(context(37),Timing.eligible(f,opt),opt).lockedFrame,40);
 assert.throws(()=>Timing.eligible(f,{lockedSample:123}),{code:'AUDIO_TARGET_CHANGED'});
 assert.throws(()=>Audio.plan(context(37),f.candidates,{lockedSample:1}),{code:'AUDIO_TARGET_CHANGED'});
 assert.equal(Audio.plan(context(37),[weak],{}).warning,'LOW_CONFIDENCE');
});
test('physical edit at 410 and pointer at 417 remain distinct in a single valid window',()=>{
 const fd=1001/30000,ctx={...context(417,fd),editFrame:410};
 const hit={time:417*fd,sample:1,confidence:.92,strength:.51,attack:.03,decay:.12};
 const t=Audio.plan(ctx,[hit],{});
 assert.equal(Math.round(t.peak/fd),417);
 assert.ok(Math.round(t.t0/fd)<410 && Math.round(t.t1/fd)>417);
 assert.throws(()=>Audio.plan(ctx,[hit],{...manual,frames:8}),{code:'TIMING_CONFLICT'});
 assert.throws(()=>Audio.plan(ctx,[hit],{...manual,offsetFrames:1.2}),{code:'TIMING_INVALID'});
 assert.throws(()=>Audio.plan(ctx,[hit],{...manual,frames:121}),{code:'TIMING_INVALID'});
 assert.throws(()=>Audio.plan(ctx,[hit],{...manual,rule:'unknown'}),{code:'TIMING_INVALID'});
});
test('truncated PCM, hostile sizes, bad rates and invalid Wasm do not yield candidates',()=>{
 const wav=wave(44100,.25,[.05]);
 assert.throws(()=>Audio.analyze(wav.subarray(0,wav.length-1)),{code:'AUDIO_FORMAT'});
 assert.throws(()=>Audio.analyze(wav,{frameDuration:0}),{code:'AUDIO_INPUT'});
 assert.throws(()=>Audio.analyze(wav,{wasmFile:file}),{code:'AUDIO_RUNTIME_UNAVAILABLE'});
 const unsafe=Buffer.from(wav);unsafe.writeUInt32LE(0xffffffff,40);
 assert.throws(()=>Audio.analyze(unsafe),{code:'AUDIO_FORMAT'});
 assert.throws(()=>Audio.analyze(wave(44100,10.001,[1])),{code:'AUDIO_BOUNDS'});
});
test('seams own each sample once, retain 62 ms pairs, no extra tail or meter reset',async()=>{
 for(const rate of [8000,44100,48000]){
  const hits=[.2,2.5,6.97,7.032,9.3,12.75,13,17,19];
  const wav=wave(rate,20.1,hits),windows=[];
  const result=Audio.analyze(wav,{continuous:true,onWindow:x=>windows.push(x)});
  assert.deepEqual(result.candidates.map(x=>x.sample),hits.map(t=>Math.round(t*rate)));
  assert.ok(result.envelope.length<=1801);
  assert.equal(windows[0].first,0);
  assert.equal(windows.at(-1).last,result.sampleCount);
  for(let i=1;i<windows.length;i++)assert.equal(windows[i-1].last,windows[i].first);
  for(let i=1;i<result.envelope.length;i++)assert.ok(result.envelope[i].time>result.envelope[i-1].time);
  const path=write('接缝'+rate+'.wav',wav);
  const streamed=Audio.analyzeFile(path);
  assert.deepEqual(streamed,result);
 }
 const hits=Array.from({length:360},(_,i)=>i+.5),long=write('三分钟以上.wav',wave(16000,360,hits));
 const progress=[];
 const got=await Runner.analyzeContinuous({root,file:long},x=>progress.push(x));
 assert.equal(got.windows,60);
 assert.deepEqual(got.candidates.map(x=>x.time),hits);
 assert.ok(got.envelope.length<=1801);
 assert.equal(progress.at(-1).done,60);
});
test('persistent worker validates nonce, job identity, target, cancellation and cache partition',async()=>{
 const opts={root,file,frameDuration:1/30,persistent:true};
 const polls=[];
 const record=x=>{if(x.pid)polls.push(x);};
 const pending=Runner.analyze(opts,record);
 await assert.rejects(Runner.analyze(opts),{code:'AUDIO_BUSY'});
 const f=await pending;
 const t=await Runner.planBeat({root,context:context(37),beats:f.candidates,plan:manual},record);
 assert.equal(t.candidateFrame,39);
 assert.equal(polls[0].pid,polls[1].pid);assert.notEqual(polls[0].id,polls[1].id);
 assert.equal(polls[1].reused,true);
 await assert.rejects(Runner.analyze({...opts,sourceStamp:'replaced'}),{code:'AUDIO_CHANGED'});
 await assert.rejects(Runner.planBeat({root,context:context(37),beats:f.candidates,plan:{offsetFrames:4.4}}),{code:'TIMING_INVALID'});
 const aborted=Runner.analyze(opts);
 assert.ok(aborted.cancel());
 await assert.rejects(aborted,{code:'AUDIO_CANCELLED'});
 const mid=Runner.analyze(opts,x=>{if(x.stage==='worker')mid.cancel();});
 await assert.rejects(mid,{code:'AUDIO_CANCELLED'});
 assert.equal(Runner.busy(),false);
 const cached={...opts,projectKey:'P1',cacheKey:'gain=0',cacheDir:path.join(root,'cache')};
 await Runner.analyze(cached);
 assert.equal(Runner.readCached(cached).candidates.length,f.candidates.length);
 for(const patch of [{projectKey:'P2'},{cacheKey:'gain=2'},{frameDuration:1/25},{timeOrigin:2}]){
  assert.equal(Runner.readCached({...cached,...patch}),null);
 }
 const keyPath=path.join(cached.cacheDir,fs.readdirSync(cached.cacheDir)[0]);
 const data=JSON.parse(fs.readFileSync(keyPath));
 data.features.candidates[0].time+=1/30;
 fs.writeFileSync(keyPath,JSON.stringify(data));
 assert.equal(Runner.readCached(cached),null);
});
test('same-name replacement and extra hard links stay untouched',()=>{
 for(const attack of ['replace','link']){
  const job=Runner.reserveAudio(),dir=path.join(root,'DoveAudio-'+job.token),f=path.join(dir,'sound.wav');
  fs.copyFileSync(file,f);
  job.accept({temporary:true,file:f});
  const tmp=path.join(root,attack+'.wav');
  if(attack==='replace'){fs.renameSync(f,tmp);fs.copyFileSync(tmp,f);}
  else fs.linkSync(f,tmp);
  assert.throws(()=>job.identity(),{code:'AUDIO_IO'});
  assert.throws(()=>job.listen(0,1),{code:'AUDIO_IO'});
  assert.equal(job.release(),false);assert.equal(fs.existsSync(f),true);assert.equal(fs.existsSync(tmp),true);
 }
});
// A host-free harness drives the actual generate/controller scripts with
// a synthetic inspected mix and the same child Worker used by the panel.
function harness(){
 const all={},starts=[],cues=[],calls=[],steps=[],files=[];
 const status={compId:21,projectKey:'proj-1',session:'host-1',frame:37,frameDuration:1/30,beat:true,audioSource:'mix',revision:1};
 function node(){
  const events={};
  return {children:[],hidden:false,disabled:false,value:'',
   appendChild(x){this.children.push(x);if(x.id)all[x.id]=x;},setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},
   addEventListener(name,fun){(events[name]??=[]).push(fun);},
   send(name,e={}){for(const cb of events[name]||[])cb.call(this,e);}};
 }
 for(const id of ['beatBox','beatWave','beatSummary','beatOffset','bMinus','bPlus','beatAuto','audioSource','audioReload','audioAnalyze','beatSwitch'])all[id]=node();
 class AudioContext{
  constructor(){this.state='running';}
  createBuffer(channels,frames,rate){
   const arrays=Array.from({length:channels},()=>new Float32Array(frames));
   return {duration:frames/rate,getChannelData:k=>arrays[k]};
  }
  createBufferSource(){
   return {connect(){},disconnect(){},stop(){},start(_,offset,duration){starts.push({offset,duration,buffer:this.buffer});}};
  }
 }
 const window={AudioContext,Event,dispatchEvent:e=>cues.push(e.type),setTimeout:f=>steps.push(f),DoveStudioState:()=>status,
  document:{getElementById:id=>all[id],createElement:node},cep_node:{require:module=>module.endsWith('audio-runner.js')?Runner:require(module)}};
 for(const js of ['timing-plan','generate','audio-ui'])vm.runInNewContext(fs.readFileSync(path.join(product,'js',js+'.js'),'utf8'),{window,setTimeout,clearTimeout},{filename:js});
 const ui=window.DoveAudioUI,api=window.DoveGenerate;
 let source=fs.readFileSync(file),signature='mixA',afterRender,available=true;
 async function request(action,payload){
  calls.push(action);
  assert.equal(payload.compId,status.compId);
  assert.equal(payload.pair,true);
  assert.equal(payload.scope,'layer');
  assert.equal(payload.expect.selection,'l2');
  const info={sourceId:status.audioSource,windowStart:0,windowEnd:8,signature,available,cacheable:true,context:context(status.frame,status.frameDuration)};
  if(action==='audioInspect')return info;
  if(action!=='audioRender')throw Error(action);
  const out=write('DoveAudio-'+payload.audio.ticket+'/sound.wav',source);
  files.push(out);status.revision++;
  if(afterRender)afterRender();
  return {...info,temporary:true,file:out};
 }
 async function run(extra={}){
  const result=await api.beat({root,request,target:{projectKey:status.projectKey,compId:status.compId,pair:true,scope:'layer',
   atPlayhead:true,expect:{time:status.frame*status.frameDuration,selection:'l2'}},sourceId:status.audioSource,plan:{...manual,offsetFrames:Number(all.beatOffset.value)},...extra});
  ui.render(result);flush();return result;
 }
 function flush(){while(steps.length)steps.shift()();}
 function set(x){if(x.wave)source=x.wave;if(x.sig)signature=x.sig;if(x.after)afterRender=x.after;if('available'in x)available=x.available;}
 return {status,all,api,ui,starts,cues,calls,files,run,set,flush};
}
test('roundoff at exact sample times never displays a signed zero',async()=>{
 for(const delta of [0,-1,1]){
  const h=harness(),sample=248000+delta;
  h.status.frame=153;h.status.frameDuration=1/30;
  h.set({wave:wave(48000,8,[sample/48000]),sig:'exact-'+delta});
  const measured=await h.run();
  assert.equal(measured.timing.candidateFrame,155);
  assert.equal(measured.timing.sample,sample);
  const expected=delta===0?'0.00':delta<0?'+0.02':'-0.02';
  assert.ok(h.all.audioStamp.textContent.includes('量化 '+expected+' ms'),h.all.audioStamp.textContent);
  assert.ok(Math.abs(measured.timing.quantizationMs+delta/48)<1e-8);
 }
});
test('panel generation path uses real PCM, lock and adjacent audition, row edits, refresh and scoped cache',async()=>{
 const h=harness(),{status,all,ui,starts,cues,calls,files}=h;
 const off=await h.api.beat({enabled:false,request:()=>{throw Error('disabled render');}});
 assert.equal(off.timing.synced,false);assert.deepEqual(calls,[]);
 const first=await h.run();
 assert.equal(first.timing.candidateFrame,39);
 assert.deepEqual(calls,['audioInspect','audioRender']);
 assert.equal(first.features.engine,Audio.ENGINE);
 assert.equal(fs.existsSync(files[0]),false);
 assert.equal(all.audioFine.hidden,false);
 assert.match(all.audioStamp.textContent,/量化/);
 assert.equal(starts.length,0);
 for(const id of ['audioHearBefore','audioHear','audioHearAfter']){assert.equal(all[id].disabled,false);all[id].send('click');}
 assert.equal(starts.length,3);
 for(let i=1;i<3;i++)assert.ok(Math.abs(starts[i].offset-starts[i-1].offset-1/30)<1e-8);
 const pcm=starts[1].buffer;
 const idx=Math.round(starts[1].offset*48000);
 assert.ok(pcm.getChannelData(0)[idx]>.5);
 assert.equal(pcm.getChannelData(0)[idx],-pcm.getChannelData(1)[idx]);
 const second=first.features.candidates[1];
 all.audioPick.value=String(second.sample);all.audioPick.send('change');
 assert.equal(ui.cue(status).target,null);
 all.audioLock.send('click');
 assert.equal(ui.cue(status).locked,41);
 all.beatOffset.value='+1';all.bPlus.send('click');h.flush();
 assert.equal(ui.cue(status).target,42);
 const chosen=await h.run();
 assert.equal(chosen.timing.lockedFrame,41);
 assert.equal(Math.round(chosen.timing.peak*30),42);
 assert.equal(calls.filter(c=>c==='audioRender').length,1);
 assert.ok(chosen.audition);assert.equal(first.audition.expired(),false);
 all.audioAnalyze.send('click');
 const fresh=await h.run();
 assert.equal(calls.filter(c=>c==='audioRender').length,2);
 assert.equal(fresh.timing.lockedFrame,41);
 assert.equal(first.audition.expired(),true);
 assert.throws(()=>first.audition.decode(),{code:'AUDIO_CHANGED'});
 all.audioLock.send('click');assert.equal(ui.cue(status).locked,null);
 all.beatOffset.value='0';all.beatAuto.send('click');h.flush();
 assert.equal(ui.cue(status).target,39);
 assert.ok(cues.includes('dove-audio-cue'));
 status.frame=153;assert.equal(ui.cue(status),null);
 assert.equal(all.audioFine.hidden,true);
 assert.equal(fresh.audition.expired(),true);
 assert.throws(()=>fresh.audition.decode(),{code:'AUDIO_CHANGED'});
 const later=await h.run();
 assert.equal(later.timing.candidateFrame,155);
 // Pointer changes invalidate the prior session-only preview and cached features.
 assert.equal(calls.filter(c=>c==='audioRender').length,3);
 status.projectKey='proj-2';assert.equal(ui.cue(status),null);
 await h.run();assert.equal(calls.filter(c=>c==='audioRender').length,4);
 status.session='host-2';assert.equal(ui.cue(status),null);
 status.audioSource=3;all.audioSource.send('change');
 assert.equal(all.beatWave.hidden,true);
});
test('quick auditions keep actual worker choice until explicit commit and preserve previous lock',async()=>{
 const h=harness(),{all,status,ui,starts,calls}=h;
 h.set({sig:'near-clicks'});
 const first=await h.run();
 assert.equal(first.timing.candidateFrame,39);
 const candidate=first.features.candidates[1];
 assert.equal(all.audioNear2['data-sample'],String(candidate.sample));
 assert.equal(all.audioNear3.hidden,true);
 all.audioNear2.send('click');
 assert.equal(ui.cue(status).candidate,41);
 assert.equal(ui.cue(status).target,null);
 assert.equal(starts.length,1);
 const begin=Math.round((candidate.time-first.audition.timeOrigin)*48000)-2880;
 assert.equal(Math.round(starts[0].offset*48000),begin);
 assert(starts[0].buffer.getChannelData(0)[begin+2880]>.5);
 const unchanged=await h.run();
 assert.equal(unchanged.timing.candidateFrame,39);
 all.audioLock.send('click');all.audioNear2.send('click');
 assert.match(all.audioStamp.textContent,/待锁拍 41.*仍锁 39/);
 assert.equal(ui.cue(status).target,39);
 assert.equal((await h.run()).timing.lockedFrame,39);
 all.audioNear2.send('click');all.audioLock.send('click');
 assert.equal((await h.run()).timing.lockedFrame,41);
 assert.equal(calls.filter(c=>c==='audioRender').length,1);
 status.frame++;assert.equal(ui.cue(status),null);
 assert.equal(all.audioNear2['data-sample'],undefined);
 assert.equal(all.audioNear.hidden,true);
});
test('mix changes, target changes in flight and reentrant requests cannot commit stale timing',async()=>{
 const h=harness();h.set({sig:'different-case'});
 await h.run();
 h.all.audioLock.send('click');h.set({sig:'new-mix'});
 await assert.rejects(h.run(),{code:'AUDIO_TARGET_CHANGED'});
 assert.equal(h.ui.cue(h.status),null);
 h.set({sig:'moving',after:()=>h.status.frame++});
 const a=h.run();
 await assert.rejects(h.run(),{code:'AUDIO_BUSY'});
 await assert.rejects(a,{code:'AUDIO_TARGET_CHANGED'});
 assert.ok(h.files.every(p=>!fs.existsSync(p)));
});
test('silent, absent and distant audio use manual generation; impossible fits are errors',async()=>{
 const h=harness();h.set({sig:'silent',wave:wave(44100,8,[])});
 const quiet=await h.run();
 assert.equal(quiet.timing.warning,'SILENT_AUDIO');
 assert.equal(Math.round(quiet.timing.cut*30),37);
 assert.equal(h.all.audioFine.hidden,true);
 h.set({sig:'distant',wave:wave(44100,8,[5])});
 assert.equal((await h.run()).timing.warning,'NO_NEARBY_ONSET');
 h.set({sig:'missing',available:false});
 assert.equal((await h.run()).timing.warning,'NO_AUDIO');
 h.set({sig:'tight',available:true,wave:wave(44100,8,[1.3])});
 await assert.rejects(h.run({plan:{...manual,frames:4,offsetFrames:2}}),{code:'TIMING_CONFLICT'});
});

function hostSweep(){
 const e=require('../../tests/host-harness.cjs').edit(), h=harness(), fd=e.c.frameDuration;
 e.c.duration=21;e.c.time=37*fd;e.c.displayStartTime=3603.6;
 e.A.hasAudio=true;e.A.outPoint=21;e.A.startTime=-1.5;e.A.stretch=150;
 h.status.frameDuration=fd;h.status.compId=e.c.id;
 const songs=[.3,39*fd,6.97,7.032,9.3,12.75,13,17,19];
 const renders=[],read=[],files=[];
 async function request(action,payload){
  const a=payload.audio;
  // The analysis button has no pair card. Actual card application validates its cut independently.
  const reply=e.dispatch('audioInspect',{...payload,pair:false,expect:{time:payload.expect.time}});
  if(!reply.ok)throw Object.assign(Error(reply.error),{code:reply.code});
  const result=reply.data;
  assert.equal(result.context.cut,37*fd);
  assert.equal(result.scanFrame,a.scanFrame);
  read.push(result.windowStart);
  if(action==='audioInspect')return result;
  assert.equal(action,'audioRender');
  assert.equal(result.signature,a.signature);
  const m=result.pcmWindow,len=m.ticks/30720;
  const hits=songs.filter(t=>t>=m.anchor && t<m.anchor+len).map(t=>t-m.anchor);
  const file=write('DoveAudio-'+a.ticket+'/sound.wav',wave(48000,len,hits));
  files.push(file);renders.push(result.windowStart);
  return {...result,queueDuration:len,queueStart:m.wrapped?0:m.anchor,zeroBasedView:m.wrapped,temporary:true,file};
 }
 function run(options={}){
  h.all.audioScan.send('click');
  return h.run({request,...options});
 }
 return {h,e,fd,songs,request,run,files,renders,read};
}
test('explicit whole-composition sweep uses isolated serial exports and returns to the unchanged pointer',async()=>{
 const {h,e,fd,run,songs,files,renders}=hostSweep();
 const progress=[];
 const res=await run({stage:(text,p)=>{if(p)progress.push(p);}});
 assert.equal(res.sweep.windows,4);
 assert.equal(res.sweep.events.length,songs.length);
 for(let i=0;i<songs.length;i++)assert.ok(Math.abs(res.sweep.events[i].time-songs[i])<1/48000);
 assert.equal(Math.round(res.timing.peak/fd),39);
 assert.equal(Math.round(res.timing.cut/fd),37);
 assert.equal(e.c.time,37*fd);
 assert.equal(e.A.startTime,-1.5);assert.equal(e.A.stretch,150);
 assert.equal(e.c.displayStartTime,3603.6);
 assert.equal(progress.length,5);
 assert.ok(progress.every((p,i)=>p<=1 && (!i || progress[i-1]<p)));
 assert.ok(files.every(p=>!fs.existsSync(p)));
 assert.equal(new Set(files).size,files.length);
 assert.deepEqual(renders,[0,6,12,13,0]);
 assert.ok(res.audition);
 assert.equal(h.all.audioSweep.hidden,false);
 assert.match(h.all.audioSweepStatus.textContent,/4 窗/);
 h.all.audioLock.send('click');assert.equal(h.ui.cue(h.status).locked,39);
 h.status.frame++;assert.equal(h.ui.cue(h.status),null);
 assert.equal(h.all.audioSweep.hidden,true);
});
test('a later source change, cancellation or failed anchor ends the sweep without another render',async()=>{
 for(const how of ['remap','cancel','target','session']){
  const {h,e,fd,run,request,renders,files}=hostSweep();
  let interrupted=false;
  const work=run({request:async(action,payload)=>{
   const result=await request(action,payload);
   if(!interrupted && renders.length===1){
    interrupted=true;
    if(how==='remap')e.A.stretch=80;
    if(how==='cancel')h.api.stopBeat();
    if(how==='target')e.c.time+=fd;
    if(how==='session')h.status.session+='new';
   }
   return result;
  }});
  await assert.rejects(work,e=>/^(CANCELLED|TARGET_MOVED|AUDIO_TARGET_CHANGED)$/.test(e.code),how);
  assert.deepEqual(renders,[0]);
  assert.ok(files.every(p=>!fs.existsSync(p)));
 }
});
test('remote read stays within the host frame count and requires the real anchor',()=>{
 const {e}=hostSweep(),payload={compId:e.c.id,atPlayhead:true,expect:{time:e.c.time}};
 for(const scanFrame of [-1,.5,504,'300',null]){
  const res=e.dispatch('audioInspect',{...payload,audio:{scanFrame}});
  assert.equal(res.ok,false);
 }
 assert.equal(e.dispatch('audioInspect',{compId:e.c.id,atPlayhead:true,audio:{scanFrame:12}}).ok,false);
 const out=e.dispatch('audioInspect',{...payload,audio:{scanFrame:12}});
 assert.equal(out.ok,true);
 e.A.startTime+=1;
 assert.equal(e.dispatch('audioInspect',{...payload,audio:{scanFrame:320,scanSignature:out.data.scanSignature}}).ok,false);
});
test('all sensor windows account for every frame at fractional rates, including a tiny last tail',()=>{
 for(const fd of [1/24,1/30,1001/24000,1001/30000,1001/60000]){
  const radius=Math.floor(4/fd);
  for(const count of [1,7,radius,radius*2-1,radius*2,radius*2+1,Math.round(240/fd)]){
   const slots=Timing.scanWindows(count,fd);
   assert.equal(slots[0].left,0);
   assert.equal(slots.at(-1).right,count*fd);
   for(const [i,w]of slots.entries()){
    assert.equal(Math.max(0,w.scanFrame-radius),w.first);
    assert.equal(Math.min(count,w.scanFrame+radius),w.last);
    if(i)assert.equal(slots[i-1].right,w.left);
    assert.ok(w.right>w.left);
   }
  }
 }
});

test('session records are memory-only, bounded, expire, reset and never alias returned rows',async()=>{
 Runner.clearSession();
 const opts={root,file,persistent:true,projectKey:'live',cacheKey:'take',cacheDir:path.join(root,'should-not-exist'),cacheMode:'session'};
 const f=await Runner.analyze(opts);f.candidates[0].sample=0;
 assert.equal(Runner.readCached(opts).candidates[0].sample,62400);
 assert.equal(fs.existsSync(opts.cacheDir),false);
 for(let i=0;i<8;i++)await Runner.analyze({...opts,cacheKey:'take'+i});
 assert.equal(Runner.readCached(opts),null);
 const latest={...opts,cacheKey:'take7'};
 assert.ok(Runner.readCached(latest));
 const now=Date.now;
 try{Date.now=()=>now()+301000;assert.equal(Runner.readCached(latest),null);}finally{Date.now=now;}
 await Runner.analyze(opts);
 Runner.clearSession();assert.equal(Runner.readCached(opts),null);
});
test('exclusive cache collision preserves both caller bytes and unrelated destination',async()=>{
 const crypto=require('node:crypto');
 const opts={root,file,cacheKey:'standalone',cacheDir:path.join(root,'cache-conflict'),persistent:true};
 await Runner.analyze(opts);
 const published=path.join(opts.cacheDir,fs.readdirSync(opts.cacheDir)[0]);
 const original=crypto.randomBytes,nonce=Buffer.alloc(12,97);
 const temp=published+'.'+process.pid+'.'+nonce.toString('hex')+'.tmp';
 fs.writeFileSync(temp,'foreign-temp',{flag:'wx'});
 fs.writeFileSync(published,'foreign-destination');
 const poll=[];
 try{
  crypto.randomBytes=n=>n===12?nonce:original(n);
  const f=await Runner.analyze({...opts,fresh:true},x=>poll.push(x));
  assert.equal(f.candidates[0].frame,undefined);
  assert.ok(poll.some(x=>x.warning==='CACHE_WRITE_FAILED'));
 }finally{crypto.randomBytes=original;}
 assert.equal(fs.readFileSync(temp,'utf8'),'foreign-temp');
 await Runner.analyze({...opts,fresh:true});
 assert.equal(fs.readFileSync(published,'utf8'),'foreign-destination');
 assert.equal(Runner.readCached(opts),null);
 assert.deepEqual(fs.readdirSync(opts.cacheDir).sort(),[path.basename(temp),path.basename(published)].sort());
});

// Additional tests run only in the isolated branch. The normal product suite remains intact.
for(const [n,d,at,expected] of [[30,1,98400,62],[25,1,27840,15],[30000,1001,20020,13],[24000,1001,57057,29]]){
 test('quantized sample in CEP emulation, worker, UI, adjacent auditions and locked generation '+n+'/'+d,async()=>{
   const fd=d/n;
   for(const delta of [-1,0,1]){
    const h=harness();h.status.frameDuration=fd;h.status.frame=expected-2;
    const sample=at+delta,target=expected-(delta<0?1:0);
    h.set({wave:wave(48000,8,[sample/48000]),sig:'tie-'+n+'-'+delta});
    const measure=await h.run();
    const got=measure.timing,cue=h.ui.cue(h.status);
    assert.equal(got.sample,sample);assert.equal(got.sampleTime,sample/48000);
    assert.equal(got.candidateFrame,target);assert.equal(cue.candidate,target);assert.equal(cue.target,target);
    assert.equal(Math.round(got.peak/fd),target);
    assert(h.all.audioStamp.textContent.includes('临界拍'));
    h.all.audioLock.send('click');h.flush();
    assert.equal(h.ui.cue(h.status).locked,target);
    for(const offset of [-1,0,1]){
      h.all.beatOffset.value=String(offset);h.all.beatOffset.send('change');h.flush();
      assert.equal(h.ui.cue(h.status).target,target+offset);
      for(const [name,k] of [['audioHearBefore',-1],['audioHear',0],['audioHearAfter',1]]){
        h.all[name].send('click');h.flush();
        assert(h.all.audioStamp.textContent.includes('从 '+(target+offset+k)+' 帧试听'));
      }
      const result=(await h.run()).timing;
      assert.equal(result.sample,sample);assert.equal(result.sampleTime,sample/48000);
      assert.equal(result.lockedFrame,target);assert.equal(result.candidateFrame,target);
      assert.equal(Math.round(result.peak/fd),target+offset);
      assert.equal(result.offsetFrames,offset);
      assert(Math.abs(result.quantizationMs-(target*fd-sample/48000)*1000)<1e-9);
    }
    assert.equal(h.calls.filter(v=>v==='audioRender').length,1);
    h.ui.clear();
   }
 });
}

test('v8 origin: real analysis worker, audition, cache and lock agree on the trimmed sample at composition frame 142',async()=>{
 const h=harness(),{status,all,ui,starts}=h,fd=.03336670003337,sr=48000;
 const first=23*fd,end=261*fd,anchor=0,ticks=Math.ceil(end*30720-1e-6)+8;
 const pcmWindow={first,end,anchor,ticks,wrapped:false,clock:Timing.mixClock};
 status.frame=142;status.frameDuration=fd;
 const bytes=wave(sr,ticks/30720,[.15,228228/sr]),files=[];
 let stamp=0,drift=false;
 async function request(action,payload){
  const info={sourceId:status.audioSource,windowStart:first,windowEnd:end,pcmWindow,signature:'weak-marker',available:true,
   audioTicket:'take-'+(++stamp),cacheable:true,context:context(status.frame,fd)};
  if(action==='audioInspect')return info;
  assert.equal(action,'audioRender');assert.equal(payload.audio.signature,info.signature);
  const buffer=drift==='short'?wave(sr,end-first,[4]):bytes;
  const file=write('DoveAudio-'+payload.audio.ticket+'/sound.wav',buffer);files.push(file);
  return {...info,queueDuration:ticks/30720,queueStart:drift===true?first:0,zeroBasedView:false,temporary:true,file};
 }
 const a=await h.run({request});
 assert.equal(a.features.sampleOrigin,36837);assert.equal(a.features.sampleCount,381182);
 assert.equal(a.features.candidates.length,1);assert.equal(a.timing.candidateFrame,142);
 assert.equal(a.timing.sample,191391);assert.equal(a.timing.sampleTime,228228/sr);
 assert.equal(a.features.crop.skip,36837);assert.equal(a.features.crop.rawCount,(bytes.length-44)/4);
 assert.equal(files.length,1);assert.equal(fs.existsSync(files[0]),false);
 all.audioHear.send('click');assert.equal(starts.length,1);
 const item=starts[0],atOrigin=Math.round(a.audition.timeOrigin*sr),center=228228-atOrigin;
 // The ordinary button starts on the selected frame, independently of
 // the raw onset halfway through that frame. Both have to match the PCM.
 assert.equal(atOrigin+Math.round(item.offset*sr),Math.round(142*fd*sr));
 assert.ok(item.buffer.getChannelData(0)[center]>.5);
 assert.equal(item.buffer.getChannelData(0)[center-1],0);
 all.audioLock.send('click');assert.equal(ui.cue(status).locked,142);
 const b=await h.run({request});
 assert.equal(files.length,1);assert.equal(b.timing.lockedFrame,142);
 assert.equal(b.timing.sample,191391);assert.notEqual(b.info.audioTicket,a.info.audioTicket);
 all.audioAnalyze.send('click');drift=true;
 await assert.rejects(h.run({request}),{code:'AUDIO_TARGET_CHANGED'});
 assert.equal(files.length,2);assert.equal(fs.existsSync(files[1]),false);
 assert.equal(a.audition.expired(),true);
 drift='short';
 await assert.rejects(h.run({request}),{code:'AUDIO_TARGET_CHANGED',underlyingCode:'AUDIO_RANGE'});
 assert.equal(files.length,3);assert.equal(fs.existsSync(files[2]),false);
});
test('the pre-roll contract participates in the session identity and cannot be used as a standalone clip',async()=>{
 Runner.clearSession();
 const sr=44100,first=1.67,end=9.04,anchor=1,ticks=Math.ceil((end-anchor)*30720-1e-6)+8;
 const pcmWindow={first,end,anchor,ticks,wrapped:true,clock:Timing.mixClock};
 const source=write('guarded-window.wav',wave(sr,ticks/30720,[.13,2.5]));
 const opts={root,file:source,persistent:true,timeOrigin:first,frameDuration:1/30,pcmWindow,
  cacheMode:'session',cacheKey:'guarded',projectKey:'editor',cacheDir:path.join(root,'private-cache')};
 const f=await Runner.analyze(opts);assert.equal(f.candidates.length,1);
 assert.equal(f.candidates[0].sample,Math.round((3.5-first)*sr));
 assert.equal(Runner.readCached(opts).crop.skip,Math.round((first-anchor)*sr));
 for(const v of [undefined,{...pcmWindow,ticks:ticks+1},{...pcmWindow,wrapped:false},{...pcmWindow,clock:'v1'}])
  assert.equal(Runner.readCached({...opts,pcmWindow:v}),null);
 await assert.rejects(Runner.analyze({...opts,pcmWindow:{...pcmWindow,ticks:ticks+1}}),{code:'AUDIO_RANGE'});
 Runner.clearSession();
});
