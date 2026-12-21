'use strict';
const test = require('node:test'), a = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const smooth = require('../Dove/js/smooth33.js'), stills = require('../Dove/js/stills.js'), PNG = require('../Dove/js/png.js');
function lab(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dove-verified-'));
 t.after(()=>{if(path.dirname(root)!==os.tmpdir()||!path.basename(root).startsWith('dove-verified-'))throw Error('temp root');fs.rmSync(root,{recursive:true,force:true})});
 const named=p=>path.join(root,p);
 const mask=process.platform==='darwin'?'bin/mac/PeiBaoFlowRoto':'bin/win/model/isnet-general-use.onnx';
 const depth=process.platform==='darwin'?'bin/mac/depth/DepthAnythingV2SmallF16.mlpackage':'bin/win/model/depth-anything-v2-small.onnx';
 const parts=['js/roto-win.js','js/depth-onnx.js','js/roto-seg-onnx.js','bin/win/node/node.exe','bin/win/ort/node_modules/onnxruntime-node/bin/fixture',mask,depth];
 for(const p of parts){fs.mkdirSync(path.dirname(named(p)),{recursive:true});fs.writeFileSync(named(p),'unit test only '+p)}
 const counts={mask:0,depth:0,check:0};
 function render(job,depth){
   const key=depth?'depth':'mask';counts[key]++;
   for(let i=0;i<job.frames;i++){
    const seq=String(i).padStart(4,'0'),img=PNG.decode(fs.readFileSync(path.join(job.inDir,'a_'+seq+'.png')));
    const v=depth?new Uint16Array(img.width*img.height).fill(52000):new Uint8Array(img.width*img.height).fill(121+i*4);
    fs.writeFileSync(path.join(job.outDir,(depth?'depth_':'amask_')+seq+'.png'), PNG.encode(img.width,img.height,depth?'gray16':'gray8',v));
   }
   return depth?{backend:'fixture'}:{seg:{backend:'fixture'}};
 }
 const runner={check(){counts.check++;return true},run:({job})=>render(job,false),depth:({job})=>render(job,true)};
 function opts(label,extra={}){
   const dir=named(label);fs.mkdirSync(dir);
   const o={dir,root,runner,sessionKey:'session-a/2',version:'unit-test',size:[64,48],first:57,last:59,cutFrame:58,fps:29.97,...extra};
   for(let f=o.first;f<=o.last;f++)fs.writeFileSync(stills.frameFile(dir,f),PNG.encode(...o.size,'rgb',new Uint8Array(o.size[0]*o.size[1]*3).fill(f)));
   return o;
 }
 return {opts,counts,runner,named,mask,depth};
}
const processJob=o=>smooth.runVerified(o);
test('share only identical analysis and keep independent file ownership',async t=>{
 const {opts,counts}=lab(t),x=opts('one'),y=opts('two');
 const r=await processJob(x);a.equal(counts.check,4); // identity and fresh inference each validate two runners
 const q=await processJob(y);
 a.equal(r.reused,false);a.equal(q.reused,true);a.equal(counts.mask,1);a.equal(counts.depth,1);a.equal(counts.check,6); // second call validates both, no inference
 a.equal(r.content,q.content);a.equal(r.inputSha,q.inputSha);a.equal(r.verifiedManifest,q.verifiedManifest);a.notEqual(r.dir,q.dir);
 a.equal(await smooth.verify(y,q),q.verifiedManifest);
 fs.writeFileSync(path.join(r.dir,'mask','mask_000058.png'),'obsolete');
 a.equal(await smooth.verify(y,q),q.verifiedManifest);
});
for(const [k,x] of Object.entries({session:{sessionKey:'session-b/2'},fps:{fps:30},gain:{gain:2},cut:{cutFrame:59},version:{version:'x'},scale:{maxEdge:{motion:12}},last:{last:60},first:{first:56},size:{size:[48,64]},disabled:{sessionKey:null}})){
 test('do not reuse across changed '+k, async t=>{
   const {opts,counts}=lab(t);await processJob(opts('first'));
   const z=await processJob(opts('second',x));a.equal(z.reused,false);a.equal(counts.mask,2);a.equal(counts.depth,2);
 });
}
test('one changed middle frame in the same shot forces a new analysis',async t=>{
 const {opts,counts}=lab(t),r=await processJob(opts('one')),y=opts('two');
 fs.writeFileSync(stills.frameFile(y.dir,58),PNG.encode(64,48,'rgb',new Uint8Array(64*48*3).fill(59)));
 const z=await processJob(y);a.notEqual(z.inputSha,r.inputSha);a.equal(z.reused,false);a.equal(counts.mask,2);
});
for(const part of ['mask','depth','runtime'])test('fingerprint the actual '+part+' file even with the same name and byte count',async t=>{
 const l=lab(t);await processJob(l.opts('one'));
 const p=l.named(part==='runtime'&&process.platform==='win32'?'bin/win/ort/node_modules/onnxruntime-node/bin/fixture':part==='depth'?l.depth:l.mask);
 const raw=fs.readFileSync(p);raw[0]^=7;fs.writeFileSync(p,raw);const z=await processJob(l.opts('two'));a.equal(z.reused,false);a.equal(l.counts.mask,2);
});
for(const part of ['mask/mask_000058.png','depth/depth_000059.png','dist/dist_000057.png','motion/motion_000058.png','guidance.json','manifest.json'])test('fall back after changed '+part+' without changing the prior asset',async t=>{
 const l=lab(t),first=await processJob(l.opts('one')),y=l.opts('two'),p=path.join(first.dir,part);
 const raw=fs.readFileSync(p);raw[raw.length>>1]^=91;fs.writeFileSync(p,raw);
 const z=await processJob(y);a.equal(z.reused,false);a.equal(l.counts.mask,2);
 a.equal(await smooth.verify(y,z),z.verifiedManifest);a.deepEqual(fs.readFileSync(p),raw);
 a.ok(!fs.readdirSync(y.dir).some(n=>n.startsWith('.dove-verified-')));
});
test('missing output, modified caller receipt and changed runner never publish old files',async t=>{
 const l=lab(t),first=await processJob(l.opts('first'));first.input[1].sha256='invalid';first.content='invalid';
 const copy=await processJob(l.opts('copy'));a.equal(copy.reused,true);a.notEqual(copy.content,first.content);
 for(const r of [copy,first])fs.unlinkSync(r.manifest);
 a.equal((await processJob(l.opts('restart'))).reused,false);
 const old=l.runner.run;l.runner.run=o=>old(o);
 a.equal((await processJob(l.opts('replacement'))).reused,false);
});
for(const label of ['compare','reuse'])test('cancel during '+label+' never publishes or launches the models',async t=>{
 const l=lab(t),x=l.opts('one'),r=await processJob(x);let stop=false;
 const y=l.opts('two',{stopped:()=>stop,progress:s=>{if(s===label)stop=true}});
 await a.rejects(processJob(y),{code:'CANCELLED'});a.equal(l.counts.mask,1);
 a.ok(!fs.existsSync(path.join(y.dir,'analysis')));a.ok(!fs.readdirSync(y.dir).some(n=>n.startsWith('.dove-verified-')));
 a.equal(await smooth.verify(x,r),r.verifiedManifest);
});
test('a frame changed during copying fails staged verification',async t=>{
 const l=lab(t);await processJob(l.opts('first'));let once=true;
 const y=l.opts('next',{progress:s=>{if(s==='reuse'&&once){once=false;fs.writeFileSync(stills.frameFile(y.dir,58),PNG.encode(64,48,'rgb',new Uint8Array(64*48*3).fill(2)))}}});
 const r=await processJob(y);a.equal(once,false);a.equal(r.reused,false);a.equal(l.counts.mask,2);a.equal(await smooth.verify(y,r),r.verifiedManifest);
});
test('result receipts are bounded and model absence cannot be hidden by a prior hit',async t=>{
 const l=lab(t);
 for(let i=0;i<6;i++)await processJob(l.opts('x'+i,{sessionKey:'session-'+i}));
 const r=await processJob(l.opts('lost',{sessionKey:'session-0'}));a.equal(r.reused,false);
 fs.unlinkSync(l.named(l.depth));
 await a.rejects(processJob(l.opts('missing',{sessionKey:'session-0'})),{code:'SMOOTH_MODEL'});
});
