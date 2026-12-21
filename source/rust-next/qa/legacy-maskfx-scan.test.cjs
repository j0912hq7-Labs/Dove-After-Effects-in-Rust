'use strict';
const A=require('node:assert/strict');
const {profile}=require('./legacy-maskfx-scan.cjs');
const {test}=require('node:test');
function rows(effect,depth,alpha,shiftY=0){
 const width=384,height=192,channels=4,d=width*height*channels;
 const data=depth===8?new Uint8Array(d):new Uint16Array(d);
 const phase=effect==='upper'?32:144;
 const top=depth===8?255:65535;
 for(let y=0;y<height;y++){
  const sy=y-shiftY,inside=effect==='crt'?sy%4===0:(phase<=sy&&sy<phase+24);
  const gain=effect===null?1:2**(effect==='crt'&&inside?-.5:.25);
  const shift=effect&&effect!=='crt'&&inside?16:0;
  for(let x=0;x<width;x++){
   const source=x-shift;
   const red=source>=92&&source<98?1:source<96?0:.18;
   const k=(y*width+x)*4;
   data[k]=Math.round(top*Math.min(1,red*gain)*alpha);
   data[k+3]=Math.round(top*alpha);
  }
 }
 return {width,height,channels,data,depth};
}
test('every horizontal row matches the intended CRT or 24-row VHS stripe at both output depths',()=>{
 for(const depth of [8,16])for(const a of [1,.5])for(const effect of ['crt','upper','lower']){
  const expected=effect==='crt'?48:24;
  const raw=rows(null,depth,a),good=rows(effect,depth,a),r=profile(raw,good,effect);
  A.equal(r.rows.length,192);A.equal(r.inside.total,expected);A.equal(r.outside.total,192-expected);A.deepEqual(r.failedRows,[]);
 }
});
test('a one-row phase error, a missing pulse or an invalid grey control cannot pass',()=>{
 const raw=rows(null,8,1);
 for(const effect of ['crt','upper','lower']){
  const wrong=rows(effect,8,1,1);
  A.equal(profile(raw,wrong,effect).failedRows.length,effect==='crt'?96:2);
 }
 const bad=rows('upper',8,1);
 for(let x=0;x<140;x++)bad.data[(33*384+x)*4]=0;
 A.deepEqual(profile(raw,bad,'upper').failedRows,[33]);
 raw.data[(50*384+144)*4]=0;A.throws(()=>profile(raw,bad,'upper'));
});

