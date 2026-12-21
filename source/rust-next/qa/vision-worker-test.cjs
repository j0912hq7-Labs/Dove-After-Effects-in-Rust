'use strict';
// Offline full-worker round trip using local copies of the 12 AE frame exports.
// No AE, network or external model service is involved.
const fs=require('fs'),p=require('path'),assert=require('assert/strict'),crypto=require('crypto');
const [ref,raw,base,dir,save]=process.argv.slice(2),dev=p.resolve(__dirname,'../Dove');
assert(p.basename(dir).startsWith('vision-window-'));assert(!fs.existsSync(dir)&&!fs.existsSync(save));
fs.mkdirSync(dir,{recursive:true});
const runtime=p.join(dir,'staged'),jobs=p.join(dir,'中文 试片 德芙画面'),start=Date.now();
fs.cpSync(dev,runtime,{recursive:true});fs.cpSync(p.join(base,'bin'),p.join(runtime,'bin'),{recursive:true});
fs.mkdirSync(jobs);
const get=(d,f)=>require(p.join(d,'js',f));
const old=p.join(ref,'Dove'),direct=get(old,'smooth33.js'),runner=get(old,'roto-runner.js'),sf=get(old,'stills.js'),sm=get(runtime,'smooth33.js');
const client=get(runtime,'vision-client.cjs');
const digest=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const result={start:new Date().toISOString(),runtime:{},logs:[]};
for(const name of ['js/vision-client.cjs','js/vision-worker.cjs','js/smooth33.js','wasm/vision.wasm','js/roto-seg-onnx.js','js/depth-onnx.js','bin/win/node/node.exe','bin/win/model/isnet-general-use.onnx','bin/win/model/depth-anything-v2-small.onnx'])result.runtime[name]=digest(p.join(runtime,name));
const snap=()=>fs.writeFileSync(save,JSON.stringify(result,null,1));
function job(s,change={}){
 const id='Dove_'+s,dir=p.join(jobs,id);fs.mkdirSync(dir);
 const q={root:runtime,jobId:id,id,dir,first:55,last:66,cutFrame:61,stillFrames:[60,61],size:[2160,3840],fps:29.970001,gain:1,version:'3.4.0',runner,sessionKey:'trial/epoch1/comp2/scopeA/55-66',...change};
 for(let i=q.first;i<=q.last;i++)fs.copyFileSync(p.join(raw,'raw-'+i+'.png'),sf.frameFile(dir,i),fs.constants.COPYFILE_EXCL);
 return q;
}
function receipt(o,r){return {id:o.id,content:r.content,reused:r.reused,key:r.inputSha,manifest:r.verifiedManifest};}
async function run(name,fn){
 const t=performance.now(),r=await fn();
 const item={name,ms:performance.now()-t};result.logs.push(item);console.log(name,Math.round(item.ms));snap();return r;
}
async function main(){
 const before=job('old00'),after=job('new00');
 await run('legacy-stills',()=>sf.prepare(before));
 await run('worker-stills',()=>client.prepare(after));
 for(const name of ['A_small.png','B_small.png'])assert.equal(digest(p.join(before.dir,name)),digest(p.join(after.dir,name)));
 const pid=client.status().pid;assert(pid);
 for(const name of ['analysis.tmp','analysis.old']){
   const marker=p.join(after.dir,name);fs.mkdirSync(marker);fs.writeFileSync(p.join(marker,'other.txt'),'do not overwrite');
 }
 const first=await run('legacy-infer',()=>direct.runVerified(before));result.legacy=receipt(before,first);
 const second=await run('new-infer',()=>client.runVerified(after));result.rust=receipt(after,second);
 assert.equal(client.status().pid,pid);assert(!second.reused);
 assert.equal(first.inputSha,second.inputSha);
 assert.equal(first.content,second.content);
 for(const name of ['analysis.tmp','analysis.old'])assert.equal(fs.readFileSync(p.join(after.dir,name,'other.txt'),'utf8'),'do not overwrite');
 await assert.rejects(client.runVerified(after),{code:'SMOOTH_IO'});
 assert.equal(second.verifiedManifest,await sm.verify(after,second));
 const twice=job('new01');const prior=await run('new-reuse',()=>client.runVerified(twice));assert(prior.reused);assert.equal(prior.content,first.content);
 assert.notEqual(prior.dir,second.dir);result.reuse=receipt(twice,prior);
 const stop=job('stopp');let cancelled=false;
 stop.stopped=()=>cancelled;stop.progress=(name,n)=>{if(name==='compare'&&n>1)cancelled=true;};
 await assert.rejects(run('cancel-reuse',()=>client.runVerified(stop)),{code:'CANCELLED'});
 assert(!fs.existsSync(p.join(stop.dir,'analysis')));assert.equal(client.status().pid,pid);
 const epoch=job('diff2',{sessionKey:'trial/epoch2/comp2/scopeA/55-66'});
 const third=await run('epoch-changed',()=>client.runVerified(epoch));
 assert(!third.reused);assert.equal(third.content,first.content);
 const changed=job('swap3');
 for(const [a,b] of [[59,60],[60,59]])fs.copyFileSync(p.join(raw,'raw-'+b+'.png'),sf.frameFile(changed.dir,a));
 const fourth=await run('middle-swapped',()=>client.runVerified(changed));
 assert(!fourth.reused);assert.notEqual(fourth.inputSha,first.inputSha);assert.notEqual(fourth.content,first.content);
 result.swapped=receipt(changed,fourth);
 const modelCancel=job('stop4',{sessionKey:'other-project'});
 let cancelAt=0;
 modelCancel.stopped=()=>!!cancelAt;
 modelCancel.progress=(name,n)=>{if(name==='mask'&&n>=1&&!cancelAt)cancelAt=performance.now();};
 await assert.rejects(client.runVerified(modelCancel),{code:'CANCELLED'});
 result.cancelWaitMs=performance.now()-cancelAt;
 assert(!fs.existsSync(p.join(modelCancel.dir,'analysis')));
 result.scratch=fs.readdirSync(modelCancel.dir).filter(x=>!x.endsWith('.png'));
 result.response=client.status();assert.equal(result.response.pid,pid);assert(!result.response.busy);
 assert.equal(client.disposeIdle(),true);assert.equal(client.status().pid,null);
 result.completed=true;result.elapsed=Date.now()-start;snap();console.log('OK',result.rust.content,Math.round(result.cancelWaitMs));
}
main().catch(e=>{result.error=e.stack;snap();console.error(e);process.exitCode=1;}).finally(()=>client.close());
