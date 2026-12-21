'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),m=require('./studio-rig-silk-live.cjs');
const {read,child,current}=require('./legacy-plan.cjs'),clock=require('./studio-rig-peak.cjs');
const get=(key)=>read(child(current,'ae501/silk/1684170f/silk-'+key+'.json'));
const receipt=(key)=>{
 const s=get(key),v=s.meta.live,src=s.enhanced;
 const q={content:s.content,comp:2,epoch:'sq.1',frame:61,master:v.params.master,session:'x',scope:'full',beat:false,alive:true,stack:true,visible:true,
  silk:true,mode:'true',uid:v.uid,id:v.id,target:v.id,card:v.preset,sig:'b8f5dfa2',shake:'false'};
 const z={active:2,epoch:q.epoch,content:s.content,cti:61,bpc:8,factor:[18,18],instances:[{
  uid:v.uid,card:v.preset,id:v.id,master:v.params.master,enabled:v.active,frames:v.params.durationFrames,
  inputs:src.data.inputs,analysis:src.data.frames,picture:src.picture,manifest:src.data.verifiedManifest,verified:true,
  inputSha:src.data.inputSha,outputSha:src.data.content,shapes:Object.fromEntries(Object.entries(src.items).map(([k,p])=>[k,[p.w,p.h,Math.round(p.duration*p.fps),p.still]]))
 }]};
 return {s,v,q,z};
};
test('short pilot has no free-form target or command',()=>{
 const argv=['ae501','sl01','run','pip'];a.equal(m.args(argv).card,'pip');
 for(let j=0;j<4;j++){let v=argv.slice();v[j]=['ae502','../t','rerun','flash'][j];a.throws(()=>m.args(v));}
 new(require('vm').Script)('(function(){'+m.inspect()+'})');
});
test('readback matches fixture and refuses drift',()=>{
 const {s,q,z}=receipt('pip-trial2');
 m.checkGraph(z,q,q);m.checkPanel(q,{content:s.content},q);
 for(const patch of [{cti:60},{active:3},{disabled:true},{factor:[1,1]},{epoch:'sq.2'},{instances:[]},{bpc:16}])
  a.throws(()=>m.checkGraph({...z,...patch},q,q));
 for(const patch of [{uid:'x'},{sig:'other'},{target:q.id+1},{master:90}])a.throws(()=>m.checkGraph(z,{...q,...patch},q));
 for(const patch of [{comp:1},{oldClock:true},{busy:true},{visible:false},{epoch:'sq.3'},{shake:'true'}])
  a.throws(()=>m.checkPanel({...q,...patch},{content:s.content},q));
});
test('real historical receipts classify model bypass independently of worker',()=>{
 for(const key of ['pip-trial2','smart-trial2','smart-trial3']){
  const {s,v}=receipt(key),w=s.applied.worker;
  for(const pid of [null,w.pid]){
   const mark={uid:v.uid,pidBefore:pid,workers:[[0,pid,false],[12,w.pid,true]]};
   const result=m.analysis(w,mark,s.enhanced.data,pid);
   a.equal(result.models,s.reused?'bypassed':'new-onnx-sessions');
   a.equal(result.worker,pid?'already-running':'started-during-trial');
   a.equal(result.hostCold,'unmeasured');
   a.throws(()=>m.analysis(w,mark,{reused:!s.reused},pid));
   a.throws(()=>m.analysis(w,{...mark,uid:'alien'},s.enhanced.data,pid));
  }
 }
});
test('clock rejects stale target, failed and repeated calls',()=>{
 const state={trusted:true,uid:'x',id:11,sig:'w',appliedId:11,applied:70,load:85,decode:89,firstAfterDecode:95,ready:112,editable:71,size:[120,214],frame:61};
 clock.assertFrame(state,61,true);
 for(const patch of [{hidden:true},{decode:84},{frame:60},{trusted:false},{appliedId:12}])
  a.throws(()=>clock.assertFrame({...state,...patch},61,true));
 const entries=['prepare','build','previewPeak'].map((action,j)=>({seq:j+1,action,totalMs:5}));
 a.equal(m.activity(entries,0).length,3);
 a.throws(()=>m.activity(entries,1));a.throws(()=>m.activity(entries.concat(entries[2]),0));
 a.throws(()=>m.activity(entries.map(z=>({...z,query:true})),0));
});
