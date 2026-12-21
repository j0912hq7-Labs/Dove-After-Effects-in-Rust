'use strict';
const {test}=require('node:test');
const {setup,good}=require('./ownership-fixture.cjs'),A=require('node:assert/strict');
function readsAtBuild(roto){
 const {h}=setup(),b=h.B;
 const fx=b.property('ADBE Effect Parade').addProperty('ADBE Slider Control');
 fx.property(1).setValue(99);
 let n=0;
 const getter=fx.property;
 fx.property=function(i){if(i===1)n++;return getter.call(this,i)};
 const props={compId:h.c.id,frames:12},look={preset:{id:'mist',name:'Mist'},params:{}};
 let latest;
 if(roto){
  const cap=good(h.dispatch('rotoCapture',{...props,params:{style:2}}));h.flushFrames();
  const p=good(h.dispatch('rotoPrepare',{compId:h.c.id,capture:cap.job.id,params:{style:2}}));
  latest={...look,compId:h.c.id,job:p.job};
 }else{
  const p=good(h.dispatch('prepare',{...props,...look,atCti:true})).data;
  A.ok(!JSON.stringify(p).includes('witness'));
  h.flushFrames();h.panelStills(p.job,{depth:false});
  latest={...look,compId:h.c.id,job:p.job.id};
 }
 const target=roto?h.g.DoveRoto:h.g.DoveLive;
 const before=n;let after=0;
 target.build=()=>{after=n;throw Error('stop at writer')};
 const v=h.dispatch(roto?'rotoBuild':'build',latest);
 A.ok(!v.ok&&after>before,v.error);
 return after-before;
}

test('G07 一次普通提交只完整访问一次效果，不向面板泄露属性',()=>{
 A.equal(readsAtBuild(false),1);
});
test('G07 Roto 每个异步边界都保留完整来源复核',()=>{
 A.equal(readsAtBuild(true),1);
});
