'use strict';
const {test}=require('node:test');
const {setup,good}=require('./ownership-fixture.cjs'),A=require('node:assert/strict');
// Mocked field files only. Exercise the real host until just before its
// next Roto preparation or replacement, stopping before either writer.
function replacement(kind,when){
 const {h}=setup(),compId=h.c.id,params={style:2},preset={id:'roto-2',name:'Subject'};
 function capture(targetId){
  const x=good(h.dispatch('rotoCapture',{compId,frames:12,targetId,params}));h.flushFrames();
  return x.job.id;
 }
 function prepared(job){
  const x=good(h.dispatch('rotoPrepare',{compId,params,capture:job}));h.flushFrames();
  for(const f of h.FIELDS)h.writeFile(x.outDir+'/'+f,'\x89PNG'+JSON.stringify({field:f,size:x.size})+' '.repeat(64)+'IENDxxxx');
  return x.job;
 }
 const old=good(h.dispatch('rotoBuild',{compId,params,preset,job:prepared(capture())}));
 const id=old.targetId,t=h.c._layers.find(v=>v.id===id);A.ok(t);
 // The AE fixture uses real LAYER_INDEX controls on the old reveal.
 // Keep the control values written by the product, only supply their
 // missing mock type. These make the original shots reachable twice.
 h.context.PropertyValueType={LAYER_INDEX:1,NO_VALUE:2,CUSTOM_VALUE:3,MARKER:4};
 const fx=t.property('ADBE Effect Parade');
 for(let i=1;i<=2;i++){
  const link=fx.property(i);
  A.equal(link.matchName,'ADBE Layer Control');
  A.equal(link.property(1).value,(i===1?h.A:h.B).index);
  link.property(1).propertyValueType=1;
 }
 const pending=capture(id),job=when==='pre'?null:prepared(pending);
 const original=t.id,meta=h.g.DoveRoto.metadata(t),clear=h.c._layers.find(v=>v.id===meta.assets.clear);
 A.ok(clear);
 if(kind==='clear-name')clear.name+='-manual';
 if(kind==='clear-delete')clear.remove();
 if(kind==='clear-lock')clear.locked=true;
 if(kind==='clear-effect')clear.property('ADBE Effect Parade').addProperty('ADBE Slider Control').property(1).setValue(29);
 if(kind==='clear-mask')clear.property('ADBE Mask Parade').addProperty('ADBE Mask Atom').maskMode='ADD';
 if(kind==='source'||kind==='both'){h.B.property('ADBE Transform Group').property('ADBE Opacity').setValue(13);}
 if(kind==='both'||kind==='shot-and-old')t.name+='-manual';
 if(kind==='shot-and-old')h.B.stretch=85;
 if(kind==='lock')t.locked=true;
 if(kind==='delete')t.remove();
 if(kind==='name')t.name+='-manual';
 if(kind==='effect')t.property('ADBE Effect Parade').addProperty('ADBE Slider Control').property(1).setValue(31);
 if(kind==='comment')t.comment+='-manual';
 if(kind==='position')t.property('ADBE Transform Group').property('ADBE Position').setValue([55,122,0]);
 let reached='';
 const before=JSON.stringify(h.c._layers.map(l=>[l.id,l.name,l.comment,l.enabled,l.locked]));
 for(const key of ['prepare','build','replace'])h.g.DoveRoto[key]=()=>{reached=key;throw Error('fixture stops before writer')};
 const res=job?h.dispatch('rotoBuild',{compId,job,params,preset}):h.dispatch('rotoPrepare',{compId,capture:pending,params});
 const after=JSON.stringify(h.c._layers.map(l=>[l.id,l.name,l.comment,l.enabled,l.locked]));
 return {original,reached,code:res.code,error:res.error,kept:before===after};
}
for(const kind of ['source','both','shot-and-old']){
 test('G07 双重引用时区分原镜头变化与待替换层变化 '+kind,()=>{
  for(const phase of ['pre','post']){
   const s=replacement(kind,phase);
   A.equal(s.kept,true);A.equal(s.reached,'');
   A.equal(s.code,kind==='shot-and-old'?'SHOT_CHANGED':'SOURCE_CHANGED');
   A.equal(/原 Roto 或辅助层/.test(s.error),kind!=='source');
  }
 });
}
for(const kind of ['unchanged','source','lock','delete','name','effect','position','comment','clear-name','clear-delete','clear-lock','clear-effect','clear-mask']){
 test('G07 重算旧 Roto 的准备、提交边界 '+kind,()=>{
  for(const phase of ['pre','post']){
   const s=replacement(kind,phase);A.ok(s.kept);
   if(kind==='unchanged')A.equal(s.reached,phase==='pre'?'prepare':'replace');
   else{
    A.equal(s.reached,'',phase+' '+kind+' 不得进入写入函数');
    A.ok(['SHOT_CHANGED','SOURCE_CHANGED','TARGET_GONE','TARGET_CHANGED','LOCKED_LAYER'].includes(s.code),s.code);
   }
  }
 });
}
