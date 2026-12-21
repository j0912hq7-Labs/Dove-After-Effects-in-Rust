'use strict';
// Optional synthetic workload for the *same* coordinator and operator lock.
// No actual rig reuse. Every job creates the solid layer and all effects anew.
const {A,sha}=require('./legacy-plan.cjs');
const host=require('./studio-rig-sides-host.cjs');
const modes={sides:2,sides20:20};
const round=x=>Math.round(x*1000)/1000;
const profiles=['unrecorded','controls-visible','controls-hidden'];
const fixtures=[{name:'rig',a:[['white',0,0,640,360,[1,1,1]],['A',0,0,640,360,[0.16,0.37,0.76]]],
 b:[['slate',0,0,640,360,[0.10,0.15,0.18]],['B',100,30,394,264,[0.95,0.48,0.08]]]}];
function operator(){
 const effectControls=process.env.DOVE_RIG_VIEW||'unrecorded';
 A(profiles.includes(effectControls),'DOVE_RIG_VIEW must be controls-visible, controls-hidden or unrecorded');
 return {effectControls,basis:'operator report only; not detected by Viewer.type'};
}
function plan(mode){
 A(Object.hasOwn(modes,mode));const blocks=modes[mode],jobs=[];
 for(let k=0;k<blocks;k++){
  const pair=['direct','partial'];if(k%2)pair.reverse();
  for(const variant of pair)jobs.push({block:k+1,variant,disable:false,index:jobs.length+1});
 }
 return {mode,blocks,jobs};
}
function sample(job,z,inputs){
 const {variant,disable,index}=job,source=index===0,partial=variant==='partial';
 A.equal(z.kind,variant);A.equal(disable,false);A.equal(z.disable,false);
 A.equal(z.before,false);A.equal(z.after,false);A.equal(z.doc.disabled,false);
 A.equal(z.common,z.vr?6:5);
 const values={},layers=[0,0,0,0],counts={},seen={},stage={},byName={};
 let sum=0;
 for(const [key,name,n,us] of z.steps){
  A(typeof key==='string'&&Number.isFinite(us)&&us>=0&&Number.isInteger(n)&&n>=0&&n<=3);
  counts[key]=(counts[key]||0)+1;values[key]=(values[key]||0)+us;
  layers[n]+=us;sum+=us;
  if(key==='commonSet'||key==='commonAdd'||key==='uniqueSet'||key==='uniqueAdd')byName[name]=(byName[name]||0)+us;
  if(n)seen[key]=(seen[key]||'')+n;
 }
 const want=source?{comp:1,inputs:2,copyTransform:2,copyMask:2,finish:1}:
  {comp:1,guide:1,addLayer:partial?1:3,commonAdd:(partial?1:3)*z.common,commonSet:(partial?1:3)*z.common,
   moveEffect:partial?1:3,...partial?{duplicate:2,replaceSource:2}:{},copyTransform:2,copyMask:2,
   uniqueAdd:10,uniqueSet:10,wire:3,matte:1,finish:1};
 A.deepEqual(counts,want);A.equal(sum,z.us);
 A.equal(seen.copyTransform,'23');A.equal(seen.copyMask,'23');
 A.equal(z.steps[0][0],'comp');A.equal(z.steps.at(-1)[0],'finish');
 A(Number.isFinite(z.wallMs)&&z.wallMs>=0&&Math.abs(z.wallMs-sum/1000)<Math.max(90,z.wallMs*.10),'timing discrepancy');
 if(source)A.equal(z.shape.length,2);
 else{
  A.deepEqual(z.inputs,inputs);
  A.equal(z.shape.length,3);A.equal(seen.wire,'123');A.equal(seen.matte,'3');
  A.equal(seen.uniqueSet,'1111222233');
  A.equal(seen.commonSet,'1'.repeat(z.common)+(partial?'':'2'.repeat(z.common)+'3'.repeat(z.common)));
  if(partial){A.equal(seen.duplicate,'23');A.equal(seen.replaceSource,'23');}
  for(let i=0;i<3;i++){
   const [name,id,isAdjustment,input,hasMatte]=z.shape[i];
   A.equal(name,['Live','Side A','Side B'][i]);A.equal(isAdjustment,!i);A.equal(hasMatte,i===2);
   if(i){A.equal(id,inputs[i-1][0]);A.deepEqual(input,inputs[i-1]);}else A.equal(input,null);
  }
  A.equal(new Set(z.shape.map(x=>x[1])).size,3);
 }
 for(const [k,v] of Object.entries(values))stage[k]=round(v/1000);
 const fx=Object.fromEntries(Object.entries(byName).map(([k,v])=>[k,round(v/1000)]));
 return {...job,ms:round(sum/1000),work:round(sum/1000),stage,fx,layers:layers.map(n=>round(n/1000)),
  shapeSHA:sha(JSON.stringify(z.shape)),wall:z.wallMs,removeMs:round((z.removeUs||0)/1000),
  verifyMs:z.verifyMs,memorySamples:[z.memBefore,z.memBuilt,z.memAfter],viewer:z.doc.viewer,selected:z.doc.selected};
}
function summarize(rows,seed,stats){
 A.equal(seed.variant,'inputs');A(rows.length&&rows.length%4===0);A.equal(new Set(rows.map(x=>x.shapeSHA)).size,1,'native graph mismatched');
 const by={},gaps=[],decomp=[],order=[];
 for(const variant of ['direct','partial']){
  const items=rows.filter(x=>x.variant===variant);A.equal(items.length,rows.length/2);
  const group=fn=>stats(items.map(fn)),trend=fn=>{
   const half=items.length/2,early=stats(items.slice(0,half).map(fn)).median,late=stats(items.slice(half).map(fn)).median;
   return {early,late,change:round(late-early)};
  };
  by[variant]={total:group(x=>x.ms),host:group(x=>x.hostMs),removal:group(x=>x.removeMs),verify:group(x=>x.verifyMs),
   setupAndSides:[0,1,2,3].map(k=>group(x=>x.layers[k])),
   stage:Object.fromEntries([...new Set(items.flatMap(x=>Object.keys(x.stage)))].map(k=>[k,group(x=>x.stage[k]||0)])),
   trend:{total:trend(x=>x.ms),commonPerSetterBatch:trend(x=>x.stage.commonSet/(variant==='partial'?1:3)),
    uniqueSet:trend(x=>x.stage.uniqueSet),bytesBefore:trend(x=>x.memorySamples[0])}};
 }
 for(let k=0;k<rows.length;k+=2){
  const pair=rows.slice(k,k+2);if(k%4)pair.reverse();
  const [a,b]=pair;A.equal(a.variant,'direct');A.equal(b.variant,'partial');A.equal(a.block,k/2+1);A.equal(a.block,b.block);
  const saved=round(a.ms-b.ms);gaps.push(saved);order.push({block:a.block,first:rows[k].variant,saved});
  const diff=(...keys)=>round(keys.reduce((n,key)=>n+(a.stage[key]||0)-(b.stage[key]||0),0));
  decomp.push({common:diff('commonAdd','commonSet','moveEffect'),unique:diff('uniqueAdd','uniqueSet'),
   layer:diff('addLayer','duplicate','replaceSource'),copy:diff('copyTransform','copyMask'),wiring:diff('wire','matte')});
 }
 const components=Object.fromEntries(Object.keys(decomp[0]).map(key=>[key,stats(decomp.map(x=>x[key]))]));
 return {units:'ms except sampled AE bytes; positive savedMs means partial was quicker. source preparation not included.',
  limits:'Synthetic equal-size 640x360, two plain nested comps; 1 adjustment + A + B + disabled guide. No renderer, marks, user effects, expressions, parent chains, time remaps, interaction, or persistent caching.',
  sourceSetupMs:seed.ms,shapeSHA:rows[0].shapeSHA,arms:by,savedMs:stats(gaps),faster:gaps.filter(n=>n>0).length,
  components,order,sampledAEBytes:Math.max(...rows.flatMap(x=>x.memorySamples))};
}
module.exports={modes,fixtures,operator,plan,sample,summarize,host};
