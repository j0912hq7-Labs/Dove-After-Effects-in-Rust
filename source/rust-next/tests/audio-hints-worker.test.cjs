'use strict';
// Use only test-created resources. Node test can run on a development tree
// without an installation and with WebAssembly compilation disabled in CEP.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const js=path.resolve(__dirname,'../Dove/js');
const Runner=require(path.join(js,'audio-runner')),Hints=require(path.join(js,'audio-hints'));
const Audio=require(path.join(js,'audio-analysis')),Timing=require(path.join(js,'timing-plan'));
const {wave}=require('../audio-core/qa/common.cjs');
const fd=1/30,frame=37;
const context={frame,frameDuration:fd,nearest:true,selected:62400};
const bytes=wave(48000,8,[.5,1.3,2,2.5,3,3.5,4,4.5,5,5.5,6,6.5,7,7.5]);
const f=Audio.analyze(bytes,{frameDuration:fd}),baseline=JSON.stringify(f);
const cfg={cut:frame*fd,frameDuration:fd,firstFrame:0,lastFrame:240};
const manual={lengthMode:'manual',frames:12,offsetFrames:0,rule:'nearest'};
const compare=async (run,ctx=cfg)=>assert.deepEqual(await run(),Audio.plan(ctx,f.candidates,manual));
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dove-hints-test-'));
 const exe=Runner.workerNode(root,process.platform,process.arch);
 fs.mkdirSync(path.dirname(exe),{recursive:true});
 fs.mkdirSync(path.join(root,'js'));fs.mkdirSync(path.join(root,'wasm'));
 try{fs.linkSync(process.execPath,exe);}catch{fs.copyFileSync(process.execPath,exe);}
 for(const source of ['audio-worker.js','audio-analysis.js','audio-hints.js'])fs.copyFileSync(path.join(js,source),path.join(root,'js',source));
 const module=path.join(root,'wasm/audio-hints.wasm');
 fs.copyFileSync(path.join(js,'../wasm/audio-hints.wasm'),module);
 const file=path.join(root,'synthetic.wav');fs.writeFileSync(file,bytes);
 const launches=[],record=r=>{if(r.stage==='worker')launches.push([r.pid,r.reused,r.id]);};
 t.after(async()=>{
  Runner.releaseWorker();
  assert(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('dove-hints-test-'));
  await fs.promises.rm(root,{recursive:true,maxRetries:8,retryDelay:90});
 });
 return {root,launches,module,record,analyze:()=>Runner.analyze({root,file,frameDuration:fd,persistent:true},record),
  run:()=>Runner.inspectHints({root,features:f,context},record),
  plan:()=>Runner.planBeat({root,context:cfg,beats:f.candidates,plan:manual},record)};
}
test('one process handles analysis, timing, two hints and timing when the caller cannot compile Wasm',async t=>{
 const h=setup(t),ref=await Hints.inspect(f,context);
 const saved=global.WebAssembly;
 try{
  global.WebAssembly={instantiate(){throw Error('blocked by embedder');},Module:function(){throw Error('blocked by embedder');}};
  assert.deepEqual(await h.analyze(),f);
  assert.deepEqual(await h.plan(),Audio.plan(cfg,f.candidates,manual));
  assert.deepEqual(await h.run(),ref);
  const tags=h.run(),plan=h.plan(); // the ordinary request wins the next turn
  assert.deepEqual(await tags,ref);assert.deepEqual(await plan,Audio.plan(cfg,f.candidates,manual));
 }finally{global.WebAssembly=saved;}
 assert.equal(h.launches.length,5);assert.equal(new Set(h.launches.map(x=>x[0])).size,1);
 assert.equal(new Set(h.launches.map(x=>x[2])).size,5);assert(h.launches.every((x,i)=>x[1]===!!i));
 assert.equal(JSON.stringify(f),baseline);assert.equal(Runner.busy(),false);
});
test('optional module replacement, pending cancellation and missing hints leave ordinary planning available',async t=>{
 const h=setup(t);
 assert.deepEqual(await h.run(),await Hints.inspect(f,context));
 const fixture=fs.readFileSync(h.module);fixture[101]^=1;
 fs.writeFileSync(h.module,fixture);
 const bad=h.run(),plan=h.plan();
 await assert.rejects(bad,err=>err.code==='AUDIO_HINTS_UNAVAILABLE');
 assert.deepEqual(await plan,Audio.plan(cfg,f.candidates,manual));
 fs.unlinkSync(h.module);
 await assert.rejects(h.run());await compare(h.plan);
 const work=h.run();assert(Runner.releaseWorker());await assert.rejects(work,e=>e.code==='AUDIO_CANCELLED');
 await compare(h.plan);assert.equal(JSON.stringify(f),baseline);assert(!Runner.busy());
});
test('only ordered, finite and bounded acoustic descriptors go on the hints wire, no PCM or source path',async()=>{
 const seen=await Hints.inspect({...f,secretSource:'secret.wav',pcm:'private'},context,async packet=>{
  assert.deepEqual(Object.keys(packet),['n','m','step','head','pick','data']);
  assert(!JSON.stringify(packet).includes('secret'));
  for(const patch of [{n:193},{m:1001},{data:packet.data.slice(4)},{head:NaN},{pick:192},{step:.04}]){
   await assert.rejects(Hints.packed({...packet,...patch}));
  }
  const bad=Buffer.from(packet.data,'base64');bad.writeDoubleLE(NaN,0);
  await assert.rejects(Hints.packed({...packet,data:bad.toString('base64')}));
  return Hints.packed(packet);
 });
 assert.deepEqual(seen,await Hints.inspect(f,context));
 for(const flags of ['','x'.repeat(f.candidates.length),'2'.repeat(f.candidates.length)])
  await assert.rejects(Hints.inspect(f,context,async()=>flags));
 const candidates=Array.from({length:192},(_,i)=>({...f.candidates[0],time:i/24,sample:i*2000,frame:Timing.eventFrame(i/24,fd)}));
 const dense={...f,candidates};
 await Hints.inspect(dense,context,async packet=>{
  assert(JSON.stringify(packet).length<65536-512);return Hints.packed(packet);
 });
});