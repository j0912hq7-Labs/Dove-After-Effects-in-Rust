'use strict';
const t=require('node:test'),a=require('node:assert/strict');
const h=require('./studio-gallery-history.cjs'),d=require('./studio-assets.cjs');
function branch(){
 const sha=d.sha('side'),originalSha=d.sha('fixture'),before=d.sha('layers'),base='fixture.aep',side='side.aep';
 return {intent:{at:10,info:{dirty:true,rendering:false},base,side,before,originalSha},
  receipt:{at:20,res:{file:side,dirty:false},sha},openIntent:{at:30,base,side,sha,originalSha},
  restored:{at:40,after:{base,active:2,layerCount:47,dirty:false},signed:before,sha:originalSha}};
}
t('branch requires ordered independent intents and matching hashes',()=>{
 a.equal(h.restored(branch()).at,40);
 for(const bad of [x=>delete x.receipt,x=>x.restored.after.dirty=true,x=>x.restored.after.active=9,x=>x.restored.at=9,
  x=>x.restored.signed=d.sha('new'),x=>x.receipt.sha=d.sha('modified'),x=>x.openIntent.base='replacement.aep']){
  const sample=branch();bad(sample);a.throws(()=>h.restored(sample));
 }
});
function sequence(){
 const live={id:7,uid:'demo',params:{master:100}},before={live,frame:155},after=structuredClone(before);
 const operations=[[100,143.985],[143.985,119.972],[119.972,124.27],[124.27,100]];
 const steps=operations.map(([from,value])=>({name:'edit',result:{value,updates:[{}]}}));
 steps.splice(1,0,{name:'back',result:{value:143.98500061,updates:[]}});
 const history=[...operations.slice().reverse().map(([a,b])=>[16,b,a]),...operations.map(([a,b])=>[2035,a,b])].map(([cmd,value,want])=>({cmd,value,want,actual:want}));
 return {mode:'history',pass:true,before,after,steps,history};
}
t('transport accepts small AE Float32 roundoff while demanding exact 0.001 command readback',()=>{
 a.equal(h.gestures(sequence()).verified,8);
 for(const bad of [x=>x.steps[1].result.value+=.001,x=>x.history[2].actual+=.001,x=>x.history[5].cmd=16,
  x=>x.steps[1].result.updates.push({}),x=>x.after.live.id++,x=>x.history.pop(),x=>x.pass=false]){
  const sample=sequence();bad(sample);a.throws(()=>h.gestures(sample));
 }
});
function dormant(){
 const target={uid:'one',id:7,content:'abcd1234'};
 function row(reveal){
  const params={reveal,match:58},rig={id:4,params},live={...target,params},doc={live};
  const frames=[59,61,63].map(frame=>({frame,width:2160,height:3840,sha:d.sha(JSON.stringify([frame,reveal]))}));
  return {doc,rig,frames};
 }
 const results=[row(0),row(1)],complete={target,final:{content:target.content,layers:47,instances:[]},results};
 return [complete,...results.map(r=>structuredClone({target,frames:r.frames})),...results.map(r=>structuredClone(r.rig))];
}
t('rig and owner IDs are distinct and still independently checked',()=>{
 a.equal(h.rebuild(...dormant()).length,2);
 for(const bad of [x=>x[1].target.id=4,x=>x[2].frames.reverse(),x=>x[3].id=7,x=>x[4].params.reveal=0,x=>x[1].frames[0].sha=d.sha('substitute')]){
  const f=dormant();bad(f);a.throws(()=>h.rebuild(...f));
 }
});
