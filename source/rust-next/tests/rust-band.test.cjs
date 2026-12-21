'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test');
const build={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../Dove/jsx/rust-clock.jsx'),'utf8'),{$:{global:build}});
const evaluate=code=>Function('thisComp','value',code.slice(0,code.lastIndexOf(';',code.length-2)+1)+'return '+code.slice(code.lastIndexOf(';',code.length-2)+1));
const fake=(m,pk,progress)=>({layer(name){a.equal(name,'Dove Control');return {effect(key){return i=>{a.equal(i,1);if(key==='P')return progress;a.equal(key,'M');return {valueOf:()=>m,valueAtTime:t=>{a.equal(t,2);return pk;}};};}};}});
test('native residual controls only RGB, with exactly neutral zero and full settings over the shutter',()=>{
 const rgb=[1,.98,.96,1];
 for(const level of [1,25,28,40,86,100]) {
  const [cover,fill]=build.DoveClock.band(level,2,String).map(evaluate);
  for(const u of [0,.04,.3,.5,.68,.96,1]){
   const shape=Math.min(1,Math.max(0,Math.sin(Math.PI*u))*3);
   for(const m of [0,.17,.3,.5,.88,1]){
    const env=fake(m*100,100,u);
    a.ok(Math.abs(cover(env,rgb)-level*m*shape)<1e-10);a.deepEqual(fill(env,rgb),rgb);
   }
   const off=fake(0,0,u);a.equal(cover(off,rgb),0);a.deepEqual(fill(off,rgb),rgb);
  }
 }
});
test('every 8-bit coverage step preserves the requested fraction of the same peak without altering alpha',()=>{
 const rgb=[.72,.65,.53,.97];
 for(const level of [25,28,40,86,100]) {
  const [cover,fill]=build.DoveClock.band(level,2,String).map(evaluate);
  for(const u of [.07,.25,.6,.9])for(const envelope of [.2,.63,.86,1]){
   let last=-1;
   for(let peak=0;peak<=100;peak++){
    const state=fake(peak*envelope,peak,u),color=fill(state,rgb);
    const width=Math.round(cover(state,rgb)*2.55);
    const y=Math.round(level*2.55*Math.min(1,Math.sin(Math.PI*u)*3)*envelope);
    a.equal(rgb[3],color[3]);a.ok(color.slice(0,3).every(v=>v>=0&&v<=1.00000001));
    const effective=color[0]*width;a.ok(Math.abs(effective-y*peak*.01*rgb[0])<1e-7,[effective,level,envelope,peak,y]);
    a.ok(effective>last);last=effective;
   }
  }
 }
});
test('opaque ADD keeps matte constant and quantised RGB monotone, including custom shoulders',()=>{
 const input=[1,.98,.96,1],cv8=t=>Math.min(255,Math.max(0,Math.round(255*t)));
 for(const level of [1,25,28,40,86,100]) {
  const [cover,fill]=build.DoveClock.band(level,2,String,true).map(evaluate);
  for(const u of [.07,.25,.6,.9])for(const envelope of [.2,.63,.86,1]){
   const full=fake(100*envelope,100,u),alpha=cover(full,input);let last=[0,0,0];
   for(let peak=0;peak<=100;peak++){
    const env=fake(peak*envelope,peak,u),rgb=fill(env,input),width=cover(env,input);
    a.ok(Math.abs(width-(peak?alpha:0))<1e-7);
    a.equal(rgb[3],input[3]);
    for(let i=0;i<3;i++){
      a.ok(Math.abs(rgb[i]*width-alpha*input[i]*peak*.01)<1e-7);
      const v=Math.round(cv8(rgb[i])*cv8(width*.01)/255);
      a.ok(v>=last[i],[v,last[i],peak,level,envelope,u]);last[i]=v;
    }
   }
  }
  const edited=fake(72,50,.6);
  a.deepEqual(fill(edited,input),input);a.ok(Math.abs(cover(edited,input)-level*.72)<1e-7);
 }
});
