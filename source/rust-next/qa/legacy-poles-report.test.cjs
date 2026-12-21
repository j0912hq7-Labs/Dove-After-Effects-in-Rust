'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {poles,inversion,verifyGuard}=require('./legacy-poles-report.cjs');
function image(){
 const data=new Uint16Array(384*192*4);
 for(let i=0;i<384*192;i++)data[4*i+3]=i%384>=12&&i%384<372?65535:0;
 return {width:384,height:192,channels:4,depth:16,data};
}
test('上下异常只计算中央实心与空白外圈，保留行外 RGB 变化证据',()=>{
 const ref=image(),candidate=image(),full=image();
 full.data[3]=21845;full.data[(384*191+134)*4+3]=43200;
 full.data[(384*17+100)*4]=1000;
 const outside=poles(ref,full);
 A.equal(outside.exterior,1);A.equal(outside.center,1);A.equal(outside.deepest,1);
 let diff=poles(ref,candidate,full,1);A.equal(diff.deepest,0);A.equal(diff.compare.mismatch,1);A.equal(diff.compare.alpha,0);
 candidate.data[(384*17+100)*4]=1001;
 diff=poles(ref,candidate,full,1);A.equal(diff.compare.mismatch,0);
 candidate.data[(384*4+155)*4+3]=0;
 diff=poles(ref,candidate,full,1);A.equal(diff.deepest,5);A.equal(diff.compare.alpha,1);
});
test('反相导致的符号变化与所有通道压为 .5 分开记录',()=>{
 const original={high:[3,2.5,2,1],negative:[-.25,-.3,-.1,1]};
 const mix=v=>Object.fromEntries(Object.entries(original).map(([k,p])=>[k,p.map((x,i)=>i===3?1:x*.2+.8*((1-x)*v+x*(1-v)))]));
 A.equal(inversion(original,mix(1),80).constant,false);
 A.equal(inversion(original,mix(.5),80).constant,true);
 A.equal(inversion(original,mix(0),80).high[0],3);
 A.throws(()=>inversion(original,mix(.5),0));
});
test('上下保护区域必须保留完整横向采样，拒绝错绑',()=>{
 const f={choice:'polar-guard',settings:[['guard',3,1,5,18,[[-8,5],[392,5],[392,187],[-8,187]]]]};
 A.equal(verifyGuard(f,3).margin,5);A.throws(()=>verifyGuard(f,1));f.settings[0][5][1][0]=383;
 A.throws(()=>verifyGuard(f,3));
});
