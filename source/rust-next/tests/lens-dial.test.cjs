'use strict';
const {rig}=require('./lens-host.cjs'),test=require('node:test'),a=require('node:assert/strict');
const rotation=(h,id='A · 定格')=>h.prop(id,'匹配','Geometry2-0007');
const expr=(h,l,n)=>h.prop(l,'匹配','Geometry2-000'+n);
test('edits to angle and border preserve disabled user expressions on the original geometry',()=>{
 for(const card of ['match','matchleak']){
  const h=rig(card);
  const tracks=['A · 定格','B · 定格','Dove · 实时','Dove · 衔接遮罩 B'].flatMap(l=>[1,2,3].map(i=>expr(h,l,i)));
  const before=tracks.map((p,i)=>{
    if(i%2===0){p.expression=i%3===2?'90.00000000013;':'[675.125,333.75];';p.expressionEnabled=false;}
    return [p.expression,p.expressionEnabled];
  });
  const params=h.meta().params;
  for(const q of [{matchRot:17.5},{edgeMode:1},{edgeMode:2},{edgeMode:0},{matchRot:0}]){
    h.apply(q);
    a.deepEqual(tracks.map(p=>[p.expression,p.expressionEnabled]),before);
    if(q.matchRot===17.5){
     a.equal(rotation(h).expression,h.meta().matchAngles.r0);a.ok(rotation(h).expressionEnabled);
     a.ok(rotation(h,'B · 定格').expression.includes('-'));
    }
    if(q.edgeMode!==undefined)a.equal(h.meta().edgeChoice,q.edgeMode);
  }
  a.equal(rotation(h).expression,'');a.deepEqual(h.meta().params,params);
 }
});
test('even a sub-nanodegree edit belongs to the author and prevents claiming the angle',()=>{
 const h=rig('match'),v=rotation(h,'Dove · 实时'),source=h.layer().comment;
 v.setValue(1e-10);
 const r=h.send({matchRot:5.5});
 a.equal(r.ok,false);a.equal(r.code,'OWNERSHIP_CONFLICT');a.equal(v.value,1e-10);
 a.equal(h.layer().comment,source);a.equal(rotation(h).expression,'');
});
test('changing a second property always executes its own writer',()=>{
 const h=rig('match');
 const initial=expr(h,'A · 定格',2).expression;
 h.apply({matchAX:17,matchRot:22});a.notEqual(expr(h,'A · 定格',2).expression,initial);
 a.ok(rotation(h).expressionEnabled);a.equal(h.meta().params.matchAX,17);
});
