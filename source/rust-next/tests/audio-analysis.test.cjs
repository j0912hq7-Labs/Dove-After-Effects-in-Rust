'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../Dove/js/audio-analysis.js');
function wav(channels,sr=48000,bits=16,float=false){
 const n=channels[0].length,align=channels.length*bits/8,b=Buffer.alloc(44+n*align);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(float?3:1,20);b.writeUInt16LE(channels.length,22);b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*align,28);b.writeUInt16LE(align,32);b.writeUInt16LE(bits,34);b.write('data',36);b.writeUInt32LE(n*align,40);
 for(let i=0;i<n;i++)for(let c=0;c<channels.length;c++){let p=44+i*align+c*bits/8,v=channels[c][i];if(float)b.writeFloatLE(v,p);else b.writeIntLE(Math.max(-Math.pow(2,bits-1),Math.min(Math.pow(2,bits-1)-1,Math.round(v*Math.pow(2,bits-1)))),p,bits/8);}
 return b;
}
function aiff(channels,sr=48000,bits=16,compression=null){
 const n=channels[0].length,bytes=bits/8,commSize=compression?24:18,dataSize=n*channels.length*bytes,ssndSize=8+dataSize;
 const b=Buffer.alloc(12+8+commSize+8+ssndSize+(ssndSize&1));b.write('FORM');b.writeUInt32BE(b.length-8,4);b.write(compression?'AIFC':'AIFF',8);b.write('COMM',12);b.writeUInt32BE(commSize,16);b.writeUInt16BE(channels.length,20);b.writeUInt32BE(n,22);b.writeUInt16BE(bits,26);
 const exp=Math.floor(Math.log2(sr));b.writeUInt16BE(exp+16383,28);b.writeUInt32BE(Math.round(sr/Math.pow(2,exp)*Math.pow(2,31)),30);b.writeUInt32BE(0,34);if(compression)b.write(compression,38);
 const off=20+commSize;b.write('SSND',off);b.writeUInt32BE(ssndSize,off+4);
 for(let i=0;i<n;i++)for(let c=0;c<channels.length;c++){const p=off+16+(i*channels.length+c)*bytes,v=channels[c][i];if(compression==='fl32')b.writeFloatBE(v,p);else if(compression==='sowt')b.writeIntLE(Math.round(v*Math.pow(2,bits-1)),p,bytes);else b.writeIntBE(Math.round(v*Math.pow(2,bits-1)),p,bytes);}
 return b;
}
test('PCM WAV decode preserves channel polarity and composition-independent sample values',()=>{
 const decoded=Audio.decode(wav([[0,.5,-.5,.25],[0,-.5,.5,-.25]],48000,16));
 assert.equal(decoded.sampleRate,48000);assert.equal(decoded.channels.length,2);assert.equal(decoded.frameCount,4);assert.equal(decoded.channels[0][1],.5);assert.equal(decoded.channels[1][1],-.5);
});

test('WAV 16/24/32 integer and float32, AIFF big endian and AIFC PCM/float decode known samples',()=>{
 const samples=[[0,.5,-.5,.125]];
 for(const bits of [16,24,32])for(const file of [wav(samples,44100,bits),aiff(samples,44100,bits),aiff(samples,44100,bits,'sowt'),aiff(samples,44100,bits,'twos')]){
  const r=Audio.decode(file);assert.equal(r.sampleRate,44100);assert.deepEqual(Array.from(r.channels[0]),samples[0]);
 }
 for(const file of [wav(samples,48000,32,true),aiff(samples,48000,32,'fl32')])assert.deepEqual(Array.from(Audio.decode(file).channels[0]),samples[0]);
});
test('truncation, compressed formats, inconsistent counts and invalid float samples are rejected',()=>{
 const valid=wav([[0,.5,-.5,0]]);assert.throws(()=>Audio.decode(valid.subarray(0,valid.length-1)),e=>e.code==='AUDIO_FORMAT');
 const compressed=Buffer.from(valid);compressed.writeUInt16LE(7,20);assert.throws(()=>Audio.decode(compressed),/Compressed/);
 const align=Buffer.from(valid);align.writeUInt16LE(8,32);assert.throws(()=>Audio.decode(align),/alignment/);
 const badCount=aiff([[0,.5,-.5,0]]);badCount.writeUInt32BE(999,22);assert.throws(()=>Audio.decode(badCount),/sample count/);
 const badRate=aiff([[0,.5,-.5,0]]);badRate.writeUInt16BE(32767,28);assert.throws(()=>Audio.decode(badRate));
 assert.throws(()=>Audio.decode(wav([[NaN]],48000,32,true)),/sample/);
 assert.throws(()=>Audio.decode(aiff([[0]],48000,16,'ulaw')),/compression/);
});
test('file, duration, sample-rate and channel budgets reject before sample allocation',()=>{
 const rate=wav([[0]],48000);rate.writeUInt32LE(192000,24);rate.writeUInt32LE(384000,28);assert.throws(()=>Audio.decode(rate),e=>e.code==='AUDIO_BOUNDS');
 assert.throws(()=>Audio.decode(wav(Array.from({length:9},()=>[0]))),e=>e.code==='AUDIO_BOUNDS');
 assert.throws(()=>Audio.decode(wav([new Float32Array(80001)],8000)),e=>e.code==='AUDIO_BOUNDS');
 assert.throws(()=>Audio.decode(Buffer.alloc(Audio.LIMITS.maxBytes+1)),e=>e.code==='AUDIO_BOUNDS');
});

function signal(duration,events,sr=24000){
 const out=new Float32Array(Math.round(duration*sr));
 for(let i=0;i<out.length;i++){const t=i/sr;for(const e of events){const age=t-e[0];if(age>=0){const env=Math.min(1,age/.012)*Math.exp(-age/e[1]);out[i]+=.7*env*(.75*Math.sin(2*Math.PI*90*age)+.25*Math.sin(2*Math.PI*730*age));}}}
 return out;
}
test('digital silence returns an honest empty candidate set in composition seconds',()=>{
 const r=Audio.analyze(wav([new Float32Array(48000)],24000),{timeOrigin:12});
 assert.equal(r.version,1);assert.equal(r.timeOrigin,12);assert.equal(r.duration,2);assert.equal(r.silent,true);assert.deepEqual(r.candidates,[]);assert.ok(r.frameStep>0);
 assert.ok(r.envelope.every(x=>x.time>=12&&x.time<14&&x.rms===0&&x.flux===0&&x.low===0));
});
test('irregular real pulse audio produces local candidates rather than a fabricated BPM grid',()=>{
 const r=Audio.analyze(wav([signal(4,[[.7,.08],[1.63,.09],[2.81,.07]])],24000),{timeOrigin:20});
 assert.equal(r.silent,false);assert.equal(r.candidates.length,3);
 for(const t of [20.7,21.63,22.81]){const b=r.candidates.find(x=>Math.abs(x.time-t)<.045);assert.ok(b,'missing onset '+t);assert.ok(b.confidence>=.6);assert.ok(b.attack>0&&b.decay>0);}
 assert.ok(r.envelope.some(x=>x.flux>0&&x.low>0));
});
test('phase-inverted stereo preserves energy and onsets instead of cancelling',()=>{
 const mono=signal(2,[[.5,.12],[1.3,.1]]),opposite=Float32Array.from(mono,v=>-v);
 const a=Audio.analyze(wav([mono],24000,32,true),{timeOrigin:0}),b=Audio.analyze(wav([mono,opposite],24000,32,true),{timeOrigin:0});
 assert.equal(b.silent,false);assert.equal(a.candidates.length,b.candidates.length);
 for(let i=0;i<a.envelope.length;i++)assert.ok(Math.abs(a.envelope[i].rms-b.envelope[i].rms)<1e-7);
 for(let i=0;i<a.candidates.length;i++)assert.ok(Math.abs(a.candidates[i].time-b.candidates[i].time)<.011);
});
test('long-tail audio carries a longer decay and sustained tone does not create periodic beat grids',()=>{
 const a=Audio.analyze(wav([signal(3,[[.6,.05]])],24000),{}),b=Audio.analyze(aiff([signal(3,[[.6,.45]])],24000),{});
 assert.equal(a.candidates.length,1);assert.equal(b.candidates.length,1);assert.ok(b.candidates[0].decay>a.candidates[0].decay+.3);
 const tone=Float32Array.from({length:72000},(_,i)=>.25*Math.sin(2*Math.PI*440*i/24000));
 assert.ok(Audio.analyze(wav([tone],24000),{}).candidates.length<=1);
});

function fixture(t){const fs=require('node:fs'),path=require('node:path'),os=require('node:os');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dove-audio-test-'));t.after(()=>{assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(dir,{recursive:true,force:true});});const file=path.join(dir,'mix.wav');fs.writeFileSync(file,wav([signal(2,[[.6,.1]])],24000));return {fs,path,dir,file,options:{root:workerRoot(dir),file,timeOrigin:10,cacheKey:'mix-payload-v1',cacheDir:path.join(dir,'cache')}};}
// The packaged extension brings its Node (bin/win/node/node.exe, from the 2.8.0 package); the development folder has none,
// so a test root links the Node running the tests in its place, beside the worker's own scripts.
// (2.8.3 macOS: the path the runner itself picks on this machine, so the Mac package's tests run its bin/mac Node)
function workerRoot(dir){const fs=require('node:fs'),path=require('node:path'),real=path.resolve(__dirname,'../Dove'),pick=r=>require('../Dove/js/audio-runner.js').workerNode(r,process.platform,process.arch);
 if(fs.existsSync(pick(real)))return real;
 const root=path.join(dir,'root'),exe=pick(root);fs.mkdirSync(path.dirname(exe),{recursive:true});fs.mkdirSync(path.join(root,'js'),{recursive:true});
 try{fs.linkSync(process.execPath,exe);}catch(e){fs.copyFileSync(process.execPath,exe);}
 for(const n of ['audio-worker.js','audio-analysis.js'])fs.copyFileSync(path.join(real,'js',n),path.join(root,'js',n));
 return root;}
test('real worker returns features, then the versioned cache reuses only a complete success',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t),progress=[];
 const job=Runner.analyze(f.options,p=>progress.push(p));assert.equal(typeof job.cancel,'function');const a=await job;
 assert.equal(a.timeOrigin,10);assert.equal(a.candidates.length,1);assert.ok(progress.some(p=>p.stage==='analyze'));assert.equal(Runner.busy(),false);
 f.fs.unlinkSync(f.file);const b=await Runner.analyze(f.options,p=>progress.push(p));assert.deepEqual(a,b);assert.ok(progress.some(p=>p.stage==='cache'));
 const cache=f.path.join(f.options.cacheDir,f.fs.readdirSync(f.options.cacheDir)[0]);f.fs.writeFileSync(cache,'{"version":999}');
 await assert.rejects(Runner.analyze(f.options),e=>e.code==='AUDIO_INPUT');assert.equal(Runner.busy(),false);
});
test('only one worker can run and explicit cancellation releases after its own worker exits',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t);let job;
 job=Runner.analyze(f.options,p=>{if(p.stage==='worker')job.cancel();});
 await assert.rejects(Runner.analyze(f.options),e=>e.code==='AUDIO_BUSY');await assert.rejects(job,e=>e.code==='AUDIO_CANCELLED');
 assert.equal(Runner.busy(),false);assert.equal(f.fs.existsSync(f.options.cacheDir),false);
 assert.equal((await Runner.analyze({...f.options,cacheKey:null})).candidates.length,1);
});
test('worker timeout and invalid audio do not populate a successful feature cache',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t);
 await assert.rejects(Runner.analyze({...f.options,timeoutMs:1}),e=>e.code==='AUDIO_TIMEOUT');assert.equal(Runner.busy(),false);
 f.fs.writeFileSync(f.file,'not audio');await assert.rejects(Runner.analyze(f.options),e=>e.code==='AUDIO_FORMAT');
 assert.equal(f.fs.existsSync(f.options.cacheDir),false);
});

test('readCached checks version, signature and time origin before any media export or read',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t);
 assert.equal(Runner.readCached({cacheKey:f.options.cacheKey,cacheDir:f.options.cacheDir,timeOrigin:10}),null);
 const features=await Runner.analyze(f.options);f.fs.unlinkSync(f.file);
 assert.deepEqual(Runner.readCached({cacheKey:f.options.cacheKey,cacheDir:f.options.cacheDir,timeOrigin:10}),features);
 assert.equal(Runner.readCached({cacheKey:'changed-signature',cacheDir:f.options.cacheDir,timeOrigin:10}),null);
 assert.equal(Runner.readCached({cacheKey:f.options.cacheKey,cacheDir:f.options.cacheDir,timeOrigin:11}),null);
 assert.equal(Runner.readCached({cacheKey:null,cacheDir:f.options.cacheDir,timeOrigin:10}),null);
 const name=f.path.join(f.options.cacheDir,f.fs.readdirSync(f.options.cacheDir)[0]),record=JSON.parse(f.fs.readFileSync(name,'utf8'));
 record.version++;f.fs.writeFileSync(name,JSON.stringify(record));assert.equal(Runner.readCached(f.options),null);
 f.fs.writeFileSync(name,'{"incomplete":');assert.equal(Runner.readCached(f.options),null);assert.equal(Runner.busy(),false);
});

test('preview converts real AIFF in the shared worker to playable PCM16 WAV without changing input',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t),input=f.path.join(f.dir,'mix.aif'),output=f.path.join(f.dir,'preview.wav');
 const original=aiff([[0,.5,-.5,.25],[0,-.5,.5,-.25]],48000,24);f.fs.writeFileSync(input,original);
 assert.equal(await Runner.previewWav({root:f.options.root,file:input,output}),output);assert.deepEqual(f.fs.readFileSync(input),original);
 const converted=Audio.decode(f.fs.readFileSync(output));assert.equal(converted.format,'WAV');assert.equal(converted.channels.length,2);assert.deepEqual(Array.from(converted.channels[0]),[0,.5,-.5,.25]);
 await assert.rejects(Runner.previewWav({root:f.options.root,file:input,output}),e=>e.code==='AUDIO_PREVIEW_EXISTS');assert.deepEqual(Array.from(Audio.decode(f.fs.readFileSync(output)).channels[1]),[0,-.5,.5,-.25]);
 assert.equal(f.fs.readdirSync(f.dir).filter(n=>n.endsWith('.tmp')).length,0);
});
test('preview cancellation and cross-directory destinations are rejected without deleting caller files',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t),output=f.path.join(f.dir,'preview.wav');
 await assert.rejects(Runner.previewWav({root:f.options.root,file:f.file,output:f.path.join(f.dir,'other','preview.wav')}),e=>e.code==='AUDIO_INPUT');
 let job;job=Runner.previewWav({root:f.options.root,file:f.file,output},p=>{if(p.stage==='worker')job.cancel();});
 await assert.rejects(Runner.analyze(f.options),e=>e.code==='AUDIO_BUSY');await assert.rejects(job,e=>e.code==='AUDIO_CANCELLED');
 assert.equal(f.fs.existsSync(f.file),true);assert.equal(f.fs.existsSync(output),false);assert.equal(f.fs.readdirSync(f.dir).filter(n=>n.endsWith('.tmp')).length,0);assert.equal(Runner.busy(),false);
});

test('WAVE extensible float GUID and padded metadata chunks preserve audio samples',()=>{
 const base=wav([[0,.5,-.5,.25]],48000,32,true),extended=Buffer.alloc(base.length+24);
 base.copy(extended,0,0,36);extended.writeUInt32LE(extended.length-8,4);extended.writeUInt32LE(40,16);extended.writeUInt16LE(65534,20);extended.writeUInt16LE(22,36);extended.writeUInt16LE(32,38);Buffer.from('0300000000001000800000aa00389b71','hex').copy(extended,44);base.copy(extended,60,36);
 assert.deepEqual(Array.from(Audio.decode(extended).channels[0]),[0,.5,-.5,.25]);
 const junk=Buffer.alloc(12);junk.write('JUNK');junk.writeUInt32LE(3,4);junk.write('abc',8);const padded=Buffer.concat([base.subarray(0,36),junk,base.subarray(36)]);padded.writeUInt32LE(padded.length-8,4);
 assert.deepEqual(Array.from(Audio.decode(padded).channels[0]),[0,.5,-.5,.25]);
 const invalid=Buffer.from(extended);invalid[59]^=1;assert.throws(()=>Audio.decode(invalid),/extensible/);
});
test('the real worker accepts an eight-second 48kHz stereo mix under its resource budget',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t),samples=signal(8,[[.4,.12],[2.14,.2],[4.5,.08],[7.2,.18]],48000);
 f.fs.writeFileSync(f.file,wav([samples,Float32Array.from(samples,x=>-x)],48000,24));
 const features=await Runner.analyze({...f.options,cacheKey:null});assert.equal(features.duration,8);assert.equal(features.candidates.length,4);assert.ok(features.envelope.length<=801);assert.equal(Runner.busy(),false);
});
test('upper channel and sample-rate boundaries remain supported without downmix cancellation',()=>{
 const source=signal(.3,[[.1,.05]],96000),channels=Array.from({length:8},(_,c)=>Float32Array.from(source,x=>c%2?-x:x));
 const r=Audio.analyze(wav(channels,96000,32,true),{});assert.equal(r.silent,false);assert.equal(r.candidates.length,1);assert.ok(r.candidates[0].time>.08&&r.candidates[0].time<.15);
});

test('RMS remains physical energy when a high-frequency burst cancels in the FFT downsampling filter',()=>{
 const sr=48000,tone=Float32Array.from({length:sr},(_,i)=>i>=12000&&i<16800?.5*Math.sin(2*Math.PI*12000*i/sr):0);
 const r=Audio.analyze(wav([tone],sr),{});assert.equal(r.silent,false);assert.ok(Math.max(...r.envelope.map(x=>x.rms))>.3);assert.ok(r.candidates.some(x=>Math.abs(x.time-.25)<.05));
});

test('cancellation after preview publication removes only its owned hard link and permits retry',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t),output=f.path.join(f.dir,'preview.wav');let sawPublished=false,job;
 job=Runner.previewWav({root:f.options.root,file:f.file,output},p=>{if(p.stage==='preview'&&p.done===1){sawPublished=f.fs.existsSync(output);job.cancel();}});
 await assert.rejects(job,e=>e.code==='AUDIO_CANCELLED');assert.equal(sawPublished,true);assert.equal(f.fs.existsSync(output),false);assert.equal(Runner.busy(),false);
 assert.equal(await Runner.previewWav({root:f.options.root,file:f.file,output}),output);assert.ok(f.fs.statSync(output).size>44);assert.equal(f.fs.readdirSync(f.dir).filter(n=>n.endsWith('.tmp')).length,0);
});

test('late preview cancellation preserves a different caller replacement at the output path',async t=>{
 const Runner=require('../Dove/js/audio-runner.js'),f=fixture(t),output=f.path.join(f.dir,'preview.wav');let job;
 job=Runner.previewWav({root:f.options.root,file:f.file,output},p=>{if(p.stage==='preview'&&p.done===1){f.fs.unlinkSync(output);f.fs.writeFileSync(output,'caller replacement',{flag:'wx'});job.cancel();}});
 await assert.rejects(job,e=>e.code==='AUDIO_CANCELLED');assert.equal(f.fs.readFileSync(output,'utf8'),'caller replacement');assert.equal(f.fs.readdirSync(f.dir).filter(n=>n.endsWith('.tmp')).length,0);assert.equal(Runner.busy(),false);
});


test('a sustained chord and soft hiss do not put automatic peaks on the timeline',()=>{
 const sr=44100;let seed=52717;
 for(const noise of [0,.017]){
  const source=Float32Array.from({length:3*sr},(_,i)=>{
   const t=i/sr;
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const voices=[83,149,247,660].reduce((s,x)=>s+.05*Math.sin(2*Math.PI*x*t),0);
   return voices*Math.min(1,4*t,4*(3-t))+noise*(seed/2147483648-1);
  });
  const a=Audio.analyze(wav([source],sr));assert.equal(a.silent,false);assert.equal(a.candidates.length,0);
 }
});
test('attacks at both ends survive and are measured on the original sample grid',()=>{
 const sr=48000,pts=[.003,.557,1.221,1.993],start=13.71;
 const source=new Float32Array(2*sr);
 for(const t of pts)for(let k=0;k<.033*sr&&k+Math.round(t*sr)<source.length;k++)
  source[k+Math.round(t*sr)]=.38*Math.cos(2*Math.PI*930*k/sr)*Math.exp(-k/(sr*.01));
 const a=Audio.analyze(wav([source],sr),{timeOrigin:start});
 assert.equal(a.candidates.length,pts.length);
 a.candidates.forEach((x,i)=>assert.ok(Math.abs(x.time-start-pts[i])<.002,String(x.time)));
});
