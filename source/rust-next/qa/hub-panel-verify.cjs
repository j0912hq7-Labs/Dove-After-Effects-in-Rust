'use strict';
// Run after predictions have been sealed. Compare the shipping, length-checked
// Worker ABI with native Rust at a pixel, centre, threshold and order level.
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const png=require('../Dove/js/png.js'),engine=require('../Dove/js/vision-engine.cjs').open();
const [run,group,native,out]=process.argv.slice(2),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
for(let k of [group,native,out])assert(/^[a-z0-9-]+$/.test(k));
const root=p.join(run,'studio/rig/visual-peak',group),prediction=p.join(run,'rust',native);
const scan=(dir,name)=>fs.readFileSync(p.join(dir,name+'.json'));
const plan=JSON.parse(scan(prediction,'plan')),inputs=scan(root,'inputs'),expected=scan(prediction,'predictions');
assert.equal(plan.inputs,sha(inputs));assert.equal(plan.model,sha(fs.readFileSync(p.join(__dirname,'../vision-core/src/hub.rs'))));
const images=JSON.parse(inputs).images,oracle=JSON.parse(expected).images;
assert.equal(images.length,oracle.length);assert.equal(plan.count,images.length);
let ms=[],matched=0,misses=[],max=0,n=0;
for(let i=0;i<images.length;i++){
 const {id,file,width:w,height:h,sha256}=images[i],dir=p.resolve(root,file);
 assert(dir.startsWith(p.join(root,'png')+p.sep));assert.equal(id,oracle[i].id);
 const b=fs.readFileSync(dir);assert.equal(sha(b),sha256);
 const frame=png.decode(b);assert.deepEqual([frame.width,frame.height,frame.channels,frame.depth],[w,h,3,8]);
 let ts=performance.now(),res=engine.hub(frame.data,w,h);ms.push(performance.now()-ts);
 const ans=oracle[i].candidates;
 if(res.length!==ans.length){misses.push({id,res,ans});continue;}
 let worst=0;
 for(let k=0;k<res.length;k++){
   for(let f of ['x','y','rx','ry','score'])worst=Math.max(worst,Math.abs(res[k][f]-ans[k][f]));
   n++;
 }
 max=Math.max(worst,max);
 if(worst>0.1)misses.push({id,res,ans});else matched++;
}
ms.sort((x,y)=>x-y);let q=x=>+ms[Math.ceil(x*ms.length)-1].toFixed(4);
const obj={group,native,inputs:sha(inputs),predictions:sha(expected),model:plan.model,wasm:engine.sha,n:images.length,
 countSame:n,matched,misses,maxDelta:max,ms:{p50:q(.5),p95:q(.95),max:q(1)},heap:engine.stats().heap};
fs.writeFileSync(p.join(prediction,out+'.json'),JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
console.log(images.length,matched,n,misses.length,max,obj.ms,obj.heap);
if(misses.length)process.exitCode=1;