'use strict';
const {edit}=require('./host-harness.cjs'),test=require('node:test'),a=require('node:assert/strict');
function fixture(enhanced){
 const d=edit();
 for(const f of ['rust-clock.jsx','../js/particle-layout32.js','native-extra33.jsx','native-style32.jsx','native-particles.jsx','adapter33.jsx'])d.load(f);
 d.select();d.c.time=2;
 const params={frames:3,count:8,axis:0},preset={id:'timeslice',name:'时间切片'},compId=d.c.id;
 const r=d.dispatch('prepare',{preset,compId,atCti:true,frames:12,picture:enhanced?'sequence':'stills',params,scope:'full',stack:true,pair:false,adapter:'timeslice'});
 a.ok(r.ok,r.error);const job=r.data.data.job;
 d.flushFrames();d.panelStills(job,{depth:false});
 const b=d.dispatch('build',{job:job.id,compId,params,preset,adapter:'timeslice',data:require('./smooth-fixture.cjs').forCapture(d,job)});
 a.ok(b.ok,b.error);const targetId=b.data.targetId;
 const meta=()=>d.g.DoveBridge.metadata(d.c._layers.find(l=>l.id===targetId));
 const read=()=>d.dispatch('read',{targetId,compId}).data;
 const update=params=>d.dispatch('update',{targetId,compId,params});
 const picture=()=>d.project.itemByID(meta().adapter.assets.fx);
 return {d,meta,read,update,picture};
}
test('fresh temporal edits use the Rust cadence. No invented mask for ordinary input',()=>{
 const {d,meta,picture,read,update}=fixture(false);
 a.equal(meta().adapter.params.bandPace,0);a.ok(!read().adapter.defs.some(d=>d[0]==='bandProtect'));
 a.ok(read().adapter.defs.some(d=>d[0]==='bandPace'));
 const orig=picture().id;for(const v of [{bandPace:-101},{bandPace:0.5},{bandProtect:40}]){const u=update(v);a.equal(u.ok,false);a.equal(picture().id,orig);}
 let last=0;
 for(let i=-100;i<=100;i++){
  const k=d.g.DoveClock.slicePower(i);a.ok(k>last);a.ok(Math.abs(k-2**(i*.016))<6e-13);last=k;
 }
 for(const v of [-101,101,NaN,Infinity,1.01,'1'])a.throws(()=>d.g.DoveClock.slicePower(v));
 for(const n of [-100,100,0]){
  const resp=update({bandPace:n});a.ok(resp.ok,resp.error);
  const scene=d.project.itemByID(meta().adapter.writer.sceneId);
  const expr=scene.layer(1).property('ADBE Time Remapping').expression;
  a.equal(expr.includes('W=Math.pow(W,'+d.g.DoveClock.slicePower(n)+');'),!!n);
  a.equal(meta().adapter.params.bandPace,n);
 }
});
test('dynamic band hold-out shares the current mask, zero removes the matte, invalid adjustment keeps prior graph',()=>{
 const {d,read,meta,update,picture}=fixture(true);
 a.ok(read().adapter.defs.some(t=>t[0]==='bandProtect'));a.equal(read().params.bandProtect,85);
 const mask=meta().assets.data.mask; a.ok(mask);
 for(const strength of [0,1,50,100,0,85]){
  const res=update({bandProtect:strength});a.ok(res.ok,res.error);
  const m=meta(),writer=m.adapter.writer;
  a.equal(m.adapter.params.bandProtect,strength);
  if(strength){
   a.equal(writer.subjectMask,mask);const matte=picture()._layers.find(l=>l.id===writer.subjectLayer);
   a.equal(matte.source.id,mask);a.equal(matte.enabled,false);
   const pictureLayer=picture()._layers.find(l=>l.id===writer.outputLayerId);
   a.equal(pictureLayer.trackMatteType,d.context.TrackMatteType.LUMA_INVERTED);
   a.ok(matte.timeRemapEnabled);a.equal(d.g.DoveBridge.tools.opacity(matte).value,strength);
  }else a.equal(writer.subjectMask,undefined);
 }
 const before=picture().id;for(const v of [101,-.1,'']){a.equal(update({bandProtect:v}).ok,false);a.equal(picture().id,before);}
 a.ok(update({master:0}).ok);a.equal(picture().id,before);
});
