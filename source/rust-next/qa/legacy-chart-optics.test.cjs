'use strict';
const test=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const q=require('./legacy-chart-optics.cjs'),{fixture}=require('../inventory/overlay-harness.cjs');
test('optics fixture derives from the original guard and adds only native observation',()=>{
 for(const op of ['check','optics','frame','restore']){
  const body=q.source({op});new vm.Script(body);
  A.equal(body.includes('function inspect'),op==='optics');A.ok(!/[^\x20-\x7E\r\n\t]/.test(body));
 }
 A.deepEqual(q.options('optics-pilot').depths,[32]);A.deepEqual(q.options('optics').depths,[32,16,8]);
 A.throws(()=>q.options('unknown'));
});
for(const bits of [8,16,32])test(bits+' bpc | all profile edges and sample times agree with the actual writer',()=>{
 const x=fixture('blur',{w:384,h:192,n:12,amount:60,bits});
 const items=x.parade.children;
 function read(j){
  const values={};
  for(const fx of items)for(const v of fx.children)values[v.matchName]=v.expression?x.valueAt(1,j-12):v.value;
  return {values,effects:items.map(g=>g.matchName),revision:x.meta().opticsRevision||0};
 }
 for(const p of [{},{response50:1,intensity50:100,blur50:100,style50:0},{intensity50:0},{intensity50:200},
  {blur50:0},{blur50:100},{blur50:300},{style50:1},{style50:2},{style50:0},{response50:0}]){
  const current=Object.keys(p).length?x.put(p):x.read();
  for(const j of current.params.response50===1?[12,15,18,21,23]:[18])A.deepEqual(q.verify(bits,current.params,j,read(j)),[]);
 }
 if(bits!==8){
  const bad=read(18);A.equal(bad.revision,4);A.equal(bad.effects.length,1);bad.values['ADBE Box Blur2-0004']=0;
  A.ok(q.verify(bits,x.read().params,18,bad).length);
 }
 const r=read(18);r.effects.unshift('stale');A.ok(q.verify(bits,x.read().params,18,r).length);
});
test('neutral, shadow, edge and coverage defects have separate flags',()=>{
 A.ok(q.flags('opaque',{solidLoss:1},false,null,18).length);
 A.ok(q.flags('clear',{max:.3},false,null,18).length);
 A.ok(q.flags('half',{overOneCode:5},false,null,18).length);
 A.ok(q.flags('edge',{center:3},false,null,18).length);
 A.ok(q.flags('opaque',{rgbMAE8:.01},true,null,18).length);
 A.deepEqual(q.flags('opaque',{rgbMAE8:0},false,{response50:1,style50:2},18),[]);
});
