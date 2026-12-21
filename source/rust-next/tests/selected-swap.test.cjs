'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {edit}=require('./host-harness.cjs'),window={};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../Dove/js/presets.js'),'utf8'),{window});
function triple(){
 const e=edit(),c=e.c;c.time=1;
 const preset=window.DovePresets.find('flash');
 const base={compId:c.id,atCti:true,picture:'stills',directLight:true,pair:false,scope:'full',frames:12,expect:{time:c.time},preset:{id:'flash',name:preset.name},params:{...preset.params,shakeOn:0}};
 const ok=r=>{a.ok(r.ok,r.error+' '+r.code);return r.data;};
 const place=(flash,frames=12)=>{
   const {job}=ok(e.dispatch('prepare',{...base,stack:true,frames})).data;
   a.equal(job.directLight,true);
   const {targetId}=ok(e.dispatch('build',{compId:c.id,job:job.id,params:{...base.params,flash,bloom:0},preset:base.preset}));
   return e.transitions().find(x=>x.id===targetId);
 };
 const read=l=>ok(e.dispatch('read',{compId:c.id,targetId:l.id}));
 const x=place(84,17),y=place(55),z=place(27);
 const change=(l,params)=>ok(e.dispatch('update',{compId:c.id,targetId:l.id,params,expectSig:read(l).sig}));
 change(x,{master:19.125,shakeSeed:31,shakeY:18});
 e.select(x);const b=read(x),s=ok(e.dispatch('status',{compId:c.id,targetId:x.id}));
 const editReq={...base,expect:{time:c.time,doveId:x.id,selection:s.selection},replaceSelected:true,stack:false,
   expectSig:b.sig,expectUid:b.instanceUid,targetId:x.id,frames:b.params.durationFrames};
 const prepare=(over={})=>e.dispatch('prepare',{...editReq,...over});
 return {e,c,x,y,z,b,read,prepare,change,editReq};
}

test('selected first vs newest | same shot, 17 frames, fractional envelope, two untouched successors',()=>{
 const {e,c,x,y,z,b,read,prepare,editReq}=triple();
 const prev=[y.comment,z.comment];
 const r=prepare();a.ok(r.ok,r.error);a.ok(r.data.done);
 a.equal(r.data.data.targetId,x.id);a.equal(r.data.data.instanceUid,b.instanceUid);a.equal(r.data.data.staleAbove,0);
 a.deepEqual([y.comment,z.comment],prev);
 const t=read(x);a.equal(t.params.flash,55);a.equal(t.params.bloom,30);
 a.equal(t.params.master,19.125);a.equal(t.params.durationFrames,17);a.equal(t.params.shakeY,18);a.equal(t.params.shakeSeed,31);
 a.deepEqual(t.window,b.window);a.deepEqual(t.cue,b.cue);a.equal(t.params.peak,b.params.peak);
 a.deepEqual(e.transitions().map(l=>l.id),[z.id,y.id,x.id]);
 a.equal(read(z).params.flash,27);
 for(const l of [x,y,z]){a.equal(read(l).state,'ready');a.notEqual(read(l).flashPreview,true);}
});
test('editing a selected layer from another time keeps the original window and hit',()=>{
 const {c,b,x,prepare,editReq}=triple();
 c.time+=c.frameDuration;
 const r=prepare({expect:{...editReq.expect,time:c.time}});a.ok(r.ok,r.error);
 a.equal(r.data.data.targetId,x.id);a.deepEqual(r.data.data.window,b.window);a.deepEqual(r.data.data.cue,b.cue);
});
for(const [label,code,change] of [
 ['later selection shares exact A and B','TARGET_MOVED',({e,y})=>{e.select(y);}],
 ['selection cleared','TARGET_MOVED',({e})=>{e.select();}],
 ['addition saw no selection but selected later','TARGET_MOVED',({editReq})=>({replaceSelected:false,stack:true,expect:{...editReq.expect,doveId:null}})],
 ['playhead moved after click','TARGET_MOVED',({c})=>{c.time+=c.frameDuration;}],
 ['target not yet resolved','TARGET_CHANGED',()=>({targetId:null,replaceSelected:false})],
 ['edited after click','TARGET_CHANGED',({change,x})=>{change(x,{flash:91});}],
 ['unrelated layer id','TARGET_CHANGED',({z})=>({targetId:z.id})],
 ['repeated layer number, different uid','TARGET_CHANGED',()=>({expectUid:'different'})],
 ['mistaken scope','TARGET_MOVED',()=>({scope:'layer'})],
 ['single side changed to a paired look','PAIR_NEEDS_CUT',()=>({pair:true})],
 ['manual duration overwritten','TARGET_CHANGED',()=>({frames:12})],
 ['manual trim','TARGET_CHANGED',({x,c})=>{x.outPoint-=c.frameDuration;}],
 ['locked','LOCKED_LAYER',({x})=>{x.locked=true;}],
 ['layer switched off','TARGET_CHANGED',({x})=>{x.enabled=false;}]
]){
 test('selected swap refuses without redirecting to top | '+label,()=>{
  const api=triple(),patch=change(api)||{},before=api.e.transitions().map(l=>[l.id,l.comment,l.inPoint,l.outPoint,l.enabled]);
  const count=api.e.project.numItems;
  const r=api.prepare(patch);a.equal(r.ok,false,r.error);a.equal(r.code,code,r.error);
  a.deepEqual(api.e.transitions().map(l=>[l.id,l.comment,l.inPoint,l.outPoint,l.enabled]),before);a.equal(api.e.project.numItems,count);
  a.equal(api.read(api.z).params.flash,27);
 });
}
