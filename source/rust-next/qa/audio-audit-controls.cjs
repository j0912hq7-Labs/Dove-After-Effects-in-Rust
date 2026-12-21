'use strict';
// Deterministic, in-memory AE boundary stand-in. Real product JS and both WASMs.
// Never opens an AE, CEP or user project. No use of publicly sourced recordings.
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),os=require('node:os');
const assert=require('node:assert/strict');
const {build,sha}=require('./audio-assets.cjs'),{wave}=require('../audio-core/qa/common.cjs');
const root=path.resolve(__dirname,'../Dove'),file=(name)=>path.join(root,name),js=k=>require(file('js/'+k+'.js'));
const Audio=js('audio-analysis'),Timing=js('timing-plan'),Hints=js('audio-hints');
const generator=fs.readFileSync(file('js/generate.js'),'utf8');
const rate=48000,fd=1/30,count=630,align=4;
const clone=x=>JSON.parse(JSON.stringify(x));
function add(dest,src,shift){
 const begin=44+align*shift;
 for(let i=begin,j=44;i<dest.length&&j<src.length;i+=2,j+=2){
  const n=dest.readInt16LE(i)+src.readInt16LE(j);
  assert(n>=-32768&&n<32768,'fixture clipped');dest.writeInt16LE(n,i);
 }
 return dest;
}
function crop(buffer,start,end){
 const result=wave(rate,(end-start)/rate,[]);
 buffer.copy(result,44,44+start*align,44+end*align);
 return result;
}
function region(pointer,frameCount=630,step=fd){
 const radius=Math.floor(4/step);
 return {first:Math.max(0,pointer-radius),last:Math.min(frameCount,pointer+radius)};
}
function mock(fixtures){
 let token=0,released=0,cache=new Map(),project='local-fixture',valid=true;
 const inspect=[],render=[],hits=[];
 let params={};
 const runner={
  readCached(cfg){
   const cached=cache.get(cfg.cacheKey);
   if(cached)hits.push(JSON.parse(cfg.cacheKey));
   return cached;
  },
  reserveAudio(){
   let end=false;
   return {token:String(++token),accept:r=>r.file,release(){assert(!end);end=true;released++;}};
  },
  async analyze(cfg){
   const f=Audio.analyze(cfg.file,{frameDuration:cfg.frameDuration,timeOrigin:cfg.timeOrigin});
   if(cfg.cacheKey)cache.set(cfg.cacheKey,f);
   return f;
  },
  async planBeat({context,beats,plan}){return Audio.plan(context,beats,plan);},
  clearSession(){cache.clear();}
 };
 const ui={
  snapshot(t,source){return {session:'one',project:t.projectKey,frame:params.pointer,source,scan:params.scan,fresh:params.fresh};},
  valid(s){return valid&&s.source===params.source&&s.frame===params.pointer;}
 };
 const w={DoveTimingPlan:Timing,DoveAudioUI:ui,cep_node:{require:k=>{
  if(k==='os'||k==='path')return require(k);
  assert.equal(k,root+'/js/audio-runner.js');return runner;
 }}};
 vm.runInNewContext(generator,{window:w});
 async function invoke(o){
  valid=true;
  params={pointer:37,source:'mix',offset:0,lengthMode:'manual',frames:12,project,scan:false,fresh:false,
   step:fd,count,signature:'v1',cacheable:true,...o};
  const {pointer,source,lengthMode,frames,offset,step,count:n,scan,signature,cacheable}=params;
  const target={projectKey:params.project,compId:1,pair:true,scope:'new',atPlayhead:true,expect:{time:pointer*step}};
  let windows=0;
  const request=async(action,args)=>{
   assert.equal(args.compId,1);assert.equal(args.pair,true);assert.equal(args.scope,'new');
   assert.equal(args.audio.sourceId,source);
   const scanFrame=args.audio.scanFrame,p=scanFrame??pointer;
   const {first,last}=region(p,n,step);
   const context={frameDuration:step,cut:pointer*step,pointer:pointer*step,firstFrame:0,lastFrame:n,trimmedStart:!!first,trimmedEnd:last<n};
   const start=first*step,end=last*step;
   const s=[signature,source,first,last].join('/');
   const info={context,signature:s,available:source!=='empty',sourceId:source,windowStart:start,windowEnd:end,duration:end-start,
    scanSignature:signature,scanFrame,frameCount:n,cacheable};
   if(action==='audioInspect'){
    inspect.push([p,source,first,last]);windows++;
    if(params.change==='window'&&scan&&windows===3)info.scanSignature='stale';
    if(params.change==='source')info.sourceId='other';
    if(params.change==='pointer')context.cut+=step;
    return info;
   }
   assert.equal(action,'audioRender');assert.equal(args.audio.signature,s);assert.equal(args.audio.ticket,String(token));
   render.push([p,source,first,last]);
   if(params.change==='signature')info.signature+='changed';
   if(params.change==='expired')valid=false;
   if(params.change==='cancel')w.DoveGenerate.stopBeat();
   info.file=crop(fixtures[source],Timing.firstSample(start,rate),Timing.firstSample(end,rate));
   return info;
  };
  const r=await w.DoveGenerate.beat({root,target,sourceId:source,request,plan:{lengthMode,frames,offsetFrames:offset,rule:'nearest'},enabled:params.enabled});
  assert.equal(token,released);
  return r;
 }
 return {invoke,inspect,render,hits,clear:()=>w.DoveGenerate.clearSound(),done:()=>{assert.equal(token,released);return released;}};
}
async function targets(fixtures){
 const records=[],quiet=[],m=mock(fixtures);
 for(const [source,pointer,hit,sample] of [['anti',37,39,62400],['mix',153,155,195200],['lead',153,155,195200]]){
  for(const lengthMode of ['manual','auto'])for(const offset of [-1,0,1]){
   const r=await m.invoke({source,pointer,lengthMode,offset}),t=r.timing,f=r.features;
   assert.equal(t.synced,true);assert.equal(t.candidateFrame,hit);assert.equal(t.sample,sample);
   assert.equal(t.offsetFrames,offset);assert.equal(Timing.eventFrame(t.peak,fd),hit+offset);
   assert.equal(Timing.eventFrame(t.cut,fd),pointer);
   assert.equal(t.basis,lengthMode==='manual'?'manual':'audio');
   if(lengthMode==='manual')assert.equal(t.frames,12);
   const snapshot=JSON.stringify([t,f]);
   const hints=await Hints.inspect(f,{frame:pointer,frameDuration:fd,nearest:true,selected:t.sample});
   assert.equal(snapshot,JSON.stringify([t,f]));
   records.push({source,pointer,hit,sample,offset,lengthMode,frames:t.frames,start:Timing.eventFrame(t.t0,fd),end:Timing.eventFrame(t.t1,fd),
    peak:Timing.eventFrame(t.peak,fd),rawMs:t.sampleTime*1000,hints:hints.pulse.length,weak:hints.weak.length});
  }
 }
 for(const source of ['zero','empty','off'])for(const lengthMode of ['manual','auto'])for(const offset of [-1,0,1]){
  const n=m.render.length,enabled=source!=='off';
  const {timing:t}=await m.invoke({source,pointer:37,lengthMode,offset,enabled});
  assert.equal(t.synced,false);assert.equal(t.offsetFrames,0);
  assert.equal(t.warning,source==='zero'?'SILENT_AUDIO':source==='empty'?'NO_AUDIO':'');
  if(source!=='zero')assert.equal(m.render.length,n);
  quiet.push({source,lengthMode,requestedOffset:offset,synced:t.synced,appliedOffset:t.offsetFrames,warning:t.warning});
 }
 assert.equal(m.done(),4);
 return {records,quiet,render:m.render,cacheHits:m.hits.length};
}
async function expiry(fixtures){
 const m=mock(fixtures),rejects=[];
 const expected=async (o,n)=>{
  const r=await m.invoke(o);assert.equal(m.render.length,n);return r;
 };
 await expected({source:'mix',pointer:153},1);
 await expected({source:'mix',pointer:153,lengthMode:'auto'},1);
 await expected({source:'lead',pointer:153},2);
 await expected({source:'mix',pointer:153,project:'next'},3);
 await expected({source:'mix',pointer:153,signature:'new'},4);
 await expected({source:'mix',pointer:154},5);
 await expected({source:'mix',pointer:153,fresh:true},6);
 await expected({source:'mix',pointer:153,cacheable:false},7);
 m.clear();await expected({source:'mix',pointer:153},8);
 for(const change of ['window','source','pointer','signature','expired','cancel']){
  let code;
  try{await m.invoke({source:'anti',change,scan:change==='window',fresh:true});}
  catch(e){code=e.code;}
  assert.equal(code,change==='cancel'?'CANCELLED':'AUDIO_TARGET_CHANGED',change);
  rejects.push([change,code]);
 }
 return {rejects,acceptedJobsAndReleases:m.done(),reused:m.hits.length};
}
async function seams(){
 const overview=[];
 for(const fps of [25,30,2997/100,30000/1001]){
  const step=1/fps,n=Math.ceil(21*fps),slots=Timing.scanWindows(n,step),cuts=slots.slice(1).map(x=>Math.round(x.left*rate));
  const patterns=[['early',[-1]],['exact',[0]],['late',[1]],['double',[-1488,1488]]];
  for(const [name,offsets] of patterns){
   const samples=[Math.round(1.3*rate),...cuts.flatMap(x=>offsets.map(o=>x+o)),Math.round(20.75*rate)];
   const bytes=wave(rate,Math.ceil(n*step*rate)/rate,samples.map(t=>t/rate));
   const m=mock({mix:bytes}),r=await m.invoke({step,count:n,pointer:37,scan:true,fresh:true});
   const events=r.sweep.events,got=events.map(t=>Math.round(t.time*rate));
   const id=fps+' '+name;
   assert.deepEqual(clone(got),samples,id);
   assert(got.every((x,i)=>!i||x>got[i-1]),id);
   assert.equal(r.sweep.windows,slots.length);assert.equal(m.done(),slots.length+1);
   assert.equal(r.info.scanFrame,37);assert.equal(r.timing.candidateFrame,Timing.eventFrame(1.3,step));
   for(const e of events){
    assert.equal(e.frame,Timing.eventFrame(e.time,step));assert.equal(Math.round(e.time*rate),Math.round(e.origin*rate)+e.sample);
   }
   overview.push({fps,name,n,cuts,expected:samples,observed:clone(got),frames:clone(events.map(t=>t.frame)),windows:r.sweep.windows,renderCount:m.render.length});
  }
 }
 return overview;
}
function artifact(){
 return Object.fromEntries(['js/generate.js','js/audio-analysis.js','js/timing-plan.js','js/audio-hints.js','wasm/audio.wasm','wasm/audio-hints.wasm']
  .map(k=>[k,sha(fs.readFileSync(file(k)))]));
}
async function audit(){
 const lead=add(wave(rate,21,[]),build('lead'),rate);
 const fixtures={anti:build('anti'),zero:build('zero'),guide:build('guide'),lead,mix:add(Buffer.from(lead),build('guide'),0)};
 const inputs=Object.fromEntries(Object.entries(fixtures).map(([k,b])=>[k,sha(b)]));
 const result={kind:'offline synthesis, transport and job mocked; real generate.js, timing-plan.js, audio-analysis.js, WASMs',
   runner:'node '+process.versions.node,artifact:artifact(),script:sha(fs.readFileSync(__filename)),inputs};
 result.targets=await targets(fixtures);result.expiry=await expiry(fixtures);result.seams=await seams();
 return result;
}
async function main(){
 os.setPriority(0,10);
 const [mode='dry',dir,extra]=process.argv.slice(2);
 assert(['dry','seal','check'].includes(mode));assert(!extra);
 const r=await audit(),report=JSON.stringify(r,null,2)+'\n';
 if(mode!=='dry'){
  const abs=path.resolve(dir);
  assert.equal(path.basename(abs),'audio-audit');assert.equal(fs.realpathSync(abs),abs);
  const out=path.join(abs,'control-audit.json');
  if(mode==='seal')fs.writeFileSync(out,report,{flag:'wx'});
  else {assert(!fs.lstatSync(out).isSymbolicLink());assert.equal(sha(fs.readFileSync(out)),sha(report));}
 }
 console.log(JSON.stringify({mode,hash:sha(report),timing:r.targets.records.length,quiet:r.targets.quiet.length,
  rejection:r.expiry.rejects,windowCases:r.seams.length,merged:r.seams.reduce((x,r)=>x+r.observed.length,0)}));
}
module.exports={audit};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
