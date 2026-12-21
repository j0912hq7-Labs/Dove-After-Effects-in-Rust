'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const {measure,scope}=require('./legacy-bpc-diff.cjs');
const pix=(rgba,depth=8)=>({width:1,height:1,channels:4,depth,data:rgba});
test('premultiplied samples with the same straight colour differ only in coverage and stored RGB',()=>{
 const q=measure(pix([32,64,0,64]),pix([64,128,0,128]));
 A.equal(q.straight,0);A.equal(q.premultiplied,32);A.equal(q.alpha,1);
 A.equal(q.over8,1);A.equal(q.worst,64);A.equal(q.p99,64);
});
test('empty or almost transparent samples have no comparable RGB but remain part of alpha coverage',()=>{
 const q=measure(pix([0,0,0,0]),pix([5,9,2,10]));A.equal(q.covered,0);
 A.equal(q.alpha,1);A.equal(q.premultiplied,null);A.equal(q.straight,null);
});
test('16 bit PNG comparisons preserve one original stored code at common scale',()=>{
 const q=measure(pix([0,0,65534,65535],16),pix([0,0,65535,65535],16));
 A.equal(q.changed,1);A.equal(q.worst,+(255/65535).toFixed(8));A.equal(q.over8,0);A.equal(q.alpha,0);
 A.throws(()=>measure(pix([0,0,0,0]),pix([0,0,0,0],16)));
});
test('positive and negative transmission flags count every channel instead of only red',()=>{
 const input={branch:{black:[0,-.1,.05],high:[1,2,3],negative:[-.3,.1,0]},half:{mean:.5,rms:0},edge:{center:0,exterior:0}};
 const q=scope(input);A.equal(q.channels.high,2);A.equal(q.channels.negative,1);A.equal(q.channels.floor,.1);
 A.equal(scope({...input,branch:null}).channels,null);
});
