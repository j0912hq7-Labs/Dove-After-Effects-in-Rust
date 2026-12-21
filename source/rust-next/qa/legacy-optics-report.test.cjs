'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),{rowCheck,spread}=require('./legacy-optics-report.cjs');
function plate(depth,shape=x=>x>=192?1:.2){
 const max=depth===8?255:65535,data=depth===8?new Uint8Array(384*192*4):new Uint16Array(384*192*4);
 for(let y=0;y<192;y++)for(let x=0;x<384;x++){
  const i=(y*384+x)*4;data[i]=data[i+1]=data[i+2]=Math.round(shape(x)*max);data[i+3]=max;
 }
 return {width:384,height:192,channels:4,depth,data};
}
for(const depth of [8,16]){
 test('竖直色卡按量化码判断跨行偏差 '+depth,()=>{
  const p=plate(depth);
  A.deepEqual(rowCheck(p),{max:0,changed:0,severe:0,mae:0});
  p.data[0]+=1;A.equal(rowCheck(p).changed,0);
  p.data[0]+=1;A.equal(rowCheck(p).changed,1);
  p.data[3]=0;A.equal(rowCheck(p).changed,1);
 });
 test('边缘宽度采用同一输入的左右亮度，不混用不同位深 '+depth,()=>{
  const raw=plate(depth),soft=plate(depth,x=>.2+.8*Math.max(0,Math.min(1,(x-172)/40)));
  A.equal(spread(raw,raw),.8);
  // Each crossing can move half a quantization code. The discretized
  // slope is bounded below by the continuous slope minus one code.
  const codesPerPixel=.8*(depth===8?255:65535)/40;
  A.ok(Math.abs(spread(raw,soft)-32)<1/(codesPerPixel-1)+.000001);
  A.equal(spread(raw,plate(depth,()=>.2)),null);
 });
}
