'use strict';
const t=require('node:test'),a=require('node:assert/strict'),{edit}=require('./host-harness.cjs');
const engine=require('../Dove/js/rust-kernel.cjs').open();
const dt=0.03336670003337,config={frames:12,last:239,dt,fitInterior:true,peak:50,width:1920,height:1080,bpc:8,factorX:6,factorY:6};
t('a peak needs room for two neutral endpoints | WASM plan, approved edit and initial reference',()=>{
 for(const at of [0,1,26,53,80,110,144,178,238,239]){
  const w={...config,time:at*dt};
  const get=op=>engine.call({...w,op});
  if(!at||at===239){
   for(const op of ['window','proof'])a.throws(()=>get(op),at?/后缺 1 帧.*238/:/前缺 1 帧.*第 1 帧/);
   a.throws(()=>engine.call({op:'issue',id:'edge-'+at,identity:{action:'prepare'},card:'flash',params:{flash:55},window:w}),/缺 1 帧/);
  }else{
   const plan=get('window'),proof=get('proof');a.equal(plan.target,at);a.equal(plan.last-plan.first+1,12);
   a.ok(plan.first>=0&&plan.first<at&&at<plan.last&&plan.last<=239);a.equal(proof.frames[0],at);
   a.deepEqual(proof.frames.slice().sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+plan.first));
  }
 }
});
t('host rejects last frame without a capture for the current path | pre-existing constant M still readable',()=>{
 const e=edit(),{c}=e;c.time=8-c.frameDuration;
 const req={compId:c.id,atCti:true,frames:12,expect:{time:c.time},directLight:true,stack:true,preset:{id:'flash',name:'闪白'},params:{flash:55,bloom:0,shakeOn:0}};
 const n=e.project.numItems;
 const refused=e.dispatch('prepare',{...req,rust:{identity:{}}});a.ok(!refused.ok);a.equal(refused.code,'NO_FRAMES',refused.error);
 a.equal(e.transitions().length,0);a.equal(e.project.numItems,n);
 const legacy=e.card({...req,directLight:false});a.ok(legacy.ok,legacy.error);a.equal(legacy.data.envelope.constant,true);
 a.equal(e.dispatch('read',{compId:c.id,targetId:legacy.data.targetId}).data.envelope.constant,true);
});