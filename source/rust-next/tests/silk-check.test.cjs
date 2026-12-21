'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const smooth = require('../Dove/js/smooth33.js'), stills = require('../Dove/js/stills.js'), PNG = require('../Dove/js/png.js');
const {edit} = require('./host-harness.cjs'), {forCapture} = require('./smooth-fixture.cjs');
test('verify ties every published file to the job, even on same-size middle-frame replacement and cancellation',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dove-proof-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const map=img=>new Float32Array(img.width*img.height).fill(.8);
 const opts={dir,size:[64,48],first:57,last:59,cutFrame:58,fps:29.97,infer:{mask:map,depth:map}};
 for(let f=57;f<=59;f++)fs.writeFileSync(stills.frameFile(dir,f),PNG.encode(64,48,'rgb',new Uint8Array(64*48*3).fill(f)));
 const r=await smooth.run(opts);
 assert.equal(await smooth.verify(opts,r),r.sha.manifest);
 const reject=v=>assert.rejects(v,{code:'SMOOTH_INTEGRITY'});
 for(const file of [stills.frameFile(dir,58),r.manifest,path.join(r.dir,'guidance.json'),...r.kinds.map(k=>path.join(r.dir,k,k+'_000058.png'))]){
   const bytes=fs.readFileSync(file), other=Buffer.from(bytes);other[bytes.length>>1]^=1;
   fs.writeFileSync(file,other);await reject(smooth.verify(opts,r));
   fs.writeFileSync(file,bytes.subarray(0,-7));await reject(smooth.verify(opts,r));
   fs.writeFileSync(file,bytes);
 }
 for (const patch of [{content:'f'.repeat(64)},{inputSha:'a'.repeat(64)},{dir},{frames:[56,59]},{sizes:{...r.sizes,mask:[65,48]}}])await reject(smooth.verify(opts,{...r,...patch}));
 for(const patch of [{cutFrame:57},{fps:30},{size:[48,64]},{last:60}])await reject(smooth.verify({...opts,...patch},r));
 await assert.rejects(smooth.verify({...opts,stopped:()=>true},r),{code:'CANCELLED'});
 assert.equal(await smooth.verify(opts,r),r.sha.manifest);
});
function make(e,extra,mutate){
 const p=e.dispatch('prepare',{compId:e.c.id,...extra});
 assert.ok(p.ok,p.error);const job=p.data.data.job;
 e.flushFrames();e.panelStills(job,{});const data=forCapture(e,job);
 if(mutate)mutate(data);
 return e.dispatch('build',{job:job.id,compId:e.c.id,preset:extra.preset,params:extra.params,data});
}
const req={preset:{id:'flash',name:'flash'},atCti:true,frames:8,picture:'sequence',params:{flash:55}};
test('host refuses unverified analysis receipts before replacing a layer',()=>{
 const e=edit(); e.c.time=2;
 const r=make(e,req,d=>{delete d.verifiedManifest});
 assert.equal(r.code,'SILK_INCOMPLETE',r.error);assert.equal(e.transitions().length,0);
});
test('a refresh can be undone without deleting old media, and cannot reset custom keys',()=>{
 const e=edit();e.c.time=2;
 const b=make(e,req);assert.ok(b.ok,b.error);
 const old=e.g.DoveBridge.metadata(e.transitions()[0]),dropped=[],drop=e.g.DoveCapture.dropDir;
 e.g.DoveCapture.dropDir=dir=>{dropped.push(dir);return drop(dir)};
 const again=make(e,{refreshId:b.data.targetId,frames:10});assert.ok(again.ok,again.error);
 assert.ok(!dropped.includes(old.stills.dir));
 const targetId=again.data.targetId;
 assert.ok(e.dispatch('customEnvelope',{compId:e.c.id,targetId}).ok);
 const r=e.dispatch('prepare',{compId:e.c.id,refreshId:targetId});
 assert.equal(r.code,'CUSTOM_CURVE');assert.equal(e.transitions()[0].id,targetId);
});
