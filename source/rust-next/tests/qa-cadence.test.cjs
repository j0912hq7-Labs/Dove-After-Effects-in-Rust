'use strict';
const t=require('node:test'),a=require('node:assert/strict'),{rates,plan,create,inspect}=require('../qa/cadence-cases.cjs'),{measure,stats}=require('../qa/cadence-review.cjs');
t('cadence | ES3 probe only targets labelled generated compositions',()=>{
 const run=require('node:child_process').execFileSync;
 run(process.execPath,['--expose-internals','-e',"const acorn=require('internal/deps/acorn/acorn/dist/acorn');for(const fn of JSON.parse(require('node:fs').readFileSync(0,'utf8')))acorn.parse(fn,{ecmaVersion:3,allowReserved:'never'})"],{input:JSON.stringify([String(create),String(inspect)]),windowsHide:true});
 a.throws(()=>create({activeItem:{id:2},numItems:85,dirty:true},{numLayers:47},'owner',{id:2,n:85},{}),/prior state/);
 a.throws(()=>inspect({activeItem:{id:10,comment:'other'}},{},{},{id:10,note:'mine'}),/matrix changed/);
});
t('cadence | all legal tests independent, no overlapping lights, bounds are relative to origin',()=>{
 for(let k=0;k<3;k++)for(const [i,rate] of rates.entries()){
   const s=plan('clock',i,k);a.equal(s.origin,108000);a.equal(s.rate,rate);
   a.deepEqual(s.tests.filter(x=>x.reject).map(x=>x.f),[10,0,s.frames-1]);
   let end=-1;for(let x of s.tests.filter(x=>!x.reject)){
     a(x.first>=0&&x.last<s.frames&&x.first>end);a(x.f>x.first&&x.f<x.last);a.equal(x.last-x.first+1,x.frames);
     end=x.last;
   }
 }
 for(const i of [0,1,2]){
   const s=plan('load',i,i);a.equal(s.tests.length,30);
   a.deepEqual(s.tests.flatMap((x,j)=>x.checkPixels?[j+1]:[]),[1,10,30]);
 }
 for(const x of [-1,1.5,8,NaN])a.throws(()=>plan('clock',x));
});
t('cadence | bar moves independently of exposure on 8- and 16-bit plates, holes and shifts are visible',()=>{
 for(const depth of [8,16]){
  const width=240,height=80,d=depth===16?new Uint16Array(width*height*4):new Uint8Array(width*height*4);
  const f={width,height,depth,channels:4,data:d};
  for(let i=0;i<d.length;i+=4){let x=(i/4)%width;d.set([x>=85&&x<93?240:32,x>=85&&x<93?240:32,x>=85&&x<93?240:32,255].map(n=>n*(depth===16?257:1)),i);}
  const hit=measure(f,89);a.equal(hit.visible,5);a.equal(hit.inside,5);a.equal(hit.alphaErrors,0);a(Math.abs(hit.luma-32/255)<1e-9);
  d[3]=1;const off=measure(f,91);a.equal(off.inside,0);a.equal(off.alphaErrors,1);
 }
});
t('cadence | nearest rank and no P95 on small groups',()=>{
 a.equal(stats([1,2,3,4]).median,2.5);a.equal(stats([1,2,3]).p95,null);
 a.equal(stats(Array.from({length:20},(_,i)=>i+1)).p95,19);
});