'use strict';
// Optional offline-only full-height check after the operator's maskfx pilot.
// No JSX, CEP, native project reads or host calls.
const A=require('node:assert/strict');
function profile(raw,image,effect){
 A.ok(['crt','upper','lower'].includes(effect));
 const width=384,height=192;
 for(const v of [raw,image]){
  A.equal(v.width,width);A.equal(v.height,height);A.equal(v.channels,4);
  A.ok(v.depth===8||v.depth===16);A.equal(v.data.length,width*height*4);
 }
 A.equal(raw.depth,image.depth);
 const phase=effect==='upper'?32:144,rows=[],expected=effect==='crt'?48:24;
 const value=(v,x,y)=>v.data[(y*width+x)*4];
 function peak(v,y){
  const ref=value(v,144,y);let s=0,d=0;
  for(let x=59;x<140;x++){
    const t=Math.max(0,value(v,x,y)-ref);
    s+=(x+.5)*t;d+=t;
  }
  return d>0?s/d:null;
 }
 for(let y=0;y<height;y++){
  const inside=effect==='crt'?y%4===0:(phase<=y&&y<phase+24);
  const ref=value(raw,144,y),q=value(image,144,y);
  A.ok(ref>0,'invalid reference grey y='+y);
  const gain=q/ref,expectedGain=2**(inside&&effect==='crt'?-.5:.25);
  const before=peak(raw,y),after=peak(image,y);
  A.ok(before!==null,'missing pulse in source y='+y);
  const shift=after===null?null:after-before,expectedShift=inside&&effect!=='crt'?16:0;
  const wrongGain=Math.abs(gain-expectedGain)>.08;
  const wrongShift=shift===null||Math.abs(shift-expectedShift)>.8;
  rows.push({y,inside,gain,shift,wrongGain,wrongShift});
 }
 A.equal(rows.filter(r=>r.inside).length,expected);
 const failures=rows.filter(r=>r.wrongGain||r.wrongShift);
 function summarize(input){
  const shifts=input.filter(r=>r.shift!==null).map(r=>r.shift);
  const gains=input.map(r=>r.gain);
  return {total:input.length,missingPulses:input.length-shifts.length,wrongGain:input.filter(r=>r.wrongGain).length,
   wrongShift:input.filter(r=>r.wrongShift).length,gain:[Math.min(...gains),Math.max(...gains)],
   shift:shifts.length?[Math.min(...shifts),Math.max(...shifts)]:null};
 }
 return {effect,inside:summarize(rows.filter(r=>r.inside)),outside:summarize(rows.filter(r=>!r.inside)),
   rows,failedRows:failures.map(r=>r.y)};
}
module.exports={profile};

