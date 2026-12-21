'use strict';
// Deterministic differential against the frozen R26 timing API, intentionally
// excluding the new user lock, strongest rule and independent physical edit.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const [oldRoot,report]=process.argv.slice(2);
const ref=require(path.join(oldRoot,'js/timing-plan.js'));
const Audio=require('../../Dove/js/audio-analysis.js');
let seed=0x13579bdf;
function u(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2**32;}
const base={total:0,compatible:0,warningOnly:0,manual:0,auto:0,conflict:0,miss:[]};
for(let i=0;i<10000;i++){
 const fd=1/[24000/1001,24,25,30000/1001,30,50,60000/1001,60][i%8];
 const n=14+Math.floor(1000*u()),ptr=Math.floor(n*u());
 const c={cut:ptr*fd,frameDuration:fd,firstFrame:0,lastFrame:n};
 const candidates=Array.from({length:Math.floor(u()*8)},(_,j)=>{
  const time=(ptr+(u()-.5)*16)*fd;
  return {time,sample:j,attack:u()*.1,decay:u()*.8,confidence:u(),strength:u()};
 }).sort((a,b)=>a.time-b.time);
 const f={version:1,candidates};
 const o={enabled:true,lengthMode:u()<.35?'manual':'auto',frames:4+Math.floor(u()*117),offsetFrames:Math.floor(u()*21)-10,
   tempo:.5+u(),presetPeak:20+Math.floor(u()*61)};
 function execute(fn){try{return fn();}catch(e){return {error:e.code};}}
 const old=execute(()=>ref.resolve(c,f,o)),rust=execute(()=>Audio.plan(c,candidates,o));
 base.total++;
 base[o.lengthMode]++;
 if(!rust.error&&!rust.synced){
  // Unsynced no-room situations become the parent's manual fallback.
  if(old.error==='TIMING_CONFLICT'||(!old.synced&&old.warning===rust.warning)){
   base.warningOnly++;continue;
  }
 }
 if(old.error||rust.error){
  if(old.error===rust.error){base.conflict++;continue;}
 }else{
  const keys=['version','cut','peak','t0','t1','frames','pre','post','peakPercent','synced','basis','confidence','offsetFrames','warning'];
  if(keys.every(k=>old[k]===rust[k])){base.compatible++;continue;}
 }
 base.miss.push({i,c,f,o,old,rust});
}
const record={...base,miss:base.miss.length,examples:base.miss.slice(0,12)};
fs.writeFileSync(report,JSON.stringify(record,null,2),{flag:'wx'});
console.log(JSON.stringify({...record,examples:undefined}));assert.equal(base.miss.length,0);
