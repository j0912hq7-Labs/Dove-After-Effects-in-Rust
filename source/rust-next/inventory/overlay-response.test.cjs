'use strict';
const A=require('node:assert/strict'),test=require('node:test');
const {base,fixture,legacy,error,clone}=require('./overlay-harness.cjs');
const {DoveOverlay50:ui}=require('../Dove/js/overlay-50.js');
const ref=legacy();
for(const t of base){
 test(t+' | explicit profile, repeated inspection, inactive edits and reversible switch',()=>{
  const x=fixture(t),m=x.meta(),prior=x.read().params;
  m.extra={fromUser:7};m.params.future=[1,2,3];delete m.params.sustain;
  x.layer.comment=x.a.g.DoveStack.mark+JSON.stringify(m);
  const untouched=x.layer.comment;
  for(let i=0;i<3;i++)A.ok(!('response50' in x.read().params));
  A.equal(x.layer.comment,untouched);
  const prev=x.fields.map(i=>x.prop(i).expression),p=x.read().params;
  A.ok(ui.enable(t,p,1));A.equal(p.intensity50,100);A.equal(p.amount,prior.amount);
  const active=x.put(p);A.equal(active.params.response50,1);
  const original=x.meta();
  A.deepEqual(clone(original.extra),{fromUser:7});A.deepEqual(clone(original.params.future),[1,2,3]);
  A.ok(!('sustain' in original.params));A.ok(!('_doveOverlay50' in original.params));
  const layerId=x.layer.id;A.equal(active.targetId,layerId);
  const before=x.layer.comment;A.deepEqual(x.read().params,active.params);A.equal(x.layer.comment,before);
  const v=x.put({intensity50:188}).params;A.equal(v.amount,prior.amount);
  A.ok(ui.enable(t,v,0));A.ok(!ui.enable(t,v,0));
  x.put(v);A.deepEqual(x.fields.map(i=>x.prop(i).expression),prev);
  x.put({amount:37});A.equal(x.read().params.intensity50,188);
  x.put({response50:1});A.equal(x.read().params.intensity50,188);A.equal(x.read().params.amount,37);
  x.put({intensity50:0});for(let i=0;i<16;i++)A.equal(x.valueAt(0,i),0);
  x.put({intensity50:200,sustain:100});A.equal(x.valueAt(0,0),100);A.equal(x.valueAt(0,15),100);
  x.put({sustain:0});A.equal(x.valueAt(0,0),0);A.equal(x.valueAt(0,15),0);
 });
 test(t+' | real archived 5.0 expression agrees at both half-segment midpoints and the peak',()=>{
  const x=fixture(t);
  for(const i of [0,17,55,73,100,101,125,150,175,200]){
   const p=x.put({response50:1,intensity50:i,blur50:300}).params;
   const old=ref.build(t,1920,1080,16,8,p);
   for(const field of x.fields)for(const j of [1,4,7,8,9,12,14])A.ok(error(x.valueAt(field,j),old.valueAt(field,j))<1e-6);
   if(t==='slices')A.ok(error(old.bands,x.bands())<1e-6);
  }
 });
 test(t+' | old V1 subframe mode and unrelated metadata survive switching both ways',()=>{
  const x=fixture(t),m=x.meta();delete m.peakMode;m.created='2.8.5';
  const old=x.fields.map(i=>{
   const prop=x.prop(i);
   prop.expression=prop.expression.replace(/,n=Math\.max\(2,Math\.round\(len\/fd\)\),pk=.*?\/n,s=/,',pk=0.5,s=');
   return prop.expression;
  });
  x.layer.comment=x.a.g.DoveStack.mark+JSON.stringify(m);
  x.put({response50:1});A.equal(x.meta().peakMode,'continuous');
  x.put({response50:0});A.equal(x.meta().peakMode,'continuous');
  A.deepEqual(x.fields.map(i=>x.prop(i).expression),old);
 });
 test(t+' | no takeover of artist expression during activation or later edit',()=>{
  for(const active of [false,true]){
   const x=fixture(t);
   if(active)x.put({response50:1});
   const field=t==='leak'?0:x.fields[0];
   x.prop(field).expression='value + 2;';
   const before=x.layer.comment,ip=x.layer.inPoint,op=x.layer.outPoint;
   A.equal(x.update({response50:1,intensity50:142,durationFrames:20}).code,'CUSTOM_CURVE');
   A.equal(x.prop(field).expression,'value + 2;');A.equal(x.layer.comment,before);
   A.equal(x.layer.inPoint,ip);A.equal(x.layer.outPoint,op);
  }
 });
}
test('coverage | 5.0 blur guard scales the margin and restores it, refusing hand-edited or missing pads',()=>{
 for(const [w,h,r] of [[1920,1080,288],[3840,2160,300],[1080,1920,288]]){
  const x=fixture('blur',{w,h});
  const tile=x.parade.property('Dove 镜像扩边'),pad=()=>[4,5].map(i=>tile.property('ADBE Tile-000'+i).value);
  const initial=pad();x.put({response50:1,intensity50:200,blur50:300});
  A.equal(x.valueAt(1,8),r);A.equal(x.prop(3).value,0);A.equal(x.meta().opticsRevision,2);
  A.ok(pad().every((v,i)=>v>initial[i]));
  x.put({response50:0});A.deepEqual(pad(),initial);A.equal(x.prop(3).value,0);
  const before=x.layer.comment;tile.property('ADBE Tile-0004').setValue(271);
  A.equal(x.update({response50:1,intensity50:200}).code,'CUSTOM_CURVE');
  A.equal(x.layer.comment,before);A.equal(pad()[0],271);
  tile.remove();A.equal(x.update({response50:1}).code,'CUSTOM_CURVE');
  A.equal(x.layer.comment,before);A.equal(x.put({amount:14}).params.amount,14);
 }
});
test('slices | 5.0 reseeding refuses a modified mask and switching does not delete custom masks',()=>{
 const x=fixture('slices'),hand=x.mask.addProperty('ADBE Mask Atom');
 hand.name='Dove 切片 自画';x.put({response50:1,seed50:89});
 A.equal(x.mask.property(hand.name),hand);
 const strip=x.mask.property('Dove 切片 1'),prop=strip.property('ADBE Mask Shape');
 const shape=prop.value;shape.vertices[0][1]+=7;prop.setValue(shape);
 const before=x.layer.comment;A.equal(x.update({seed50:42}).code,'CUSTOM_CURVE');A.equal(x.layer.comment,before);
 A.equal(x.update({response50:0}).code,'CUSTOM_CURVE');A.equal(x.layer.comment,before);
 A.equal(x.put({intensity50:42}).params.intensity50,42);
});
test('1684170f | earlier 5.0 blur keeps repeat policy on reopen, edit and profile switch',()=>{
 const x=fixture('blur');
 x.put({response50:1,intensity50:100,blur50:100});
 const m=x.meta();delete m.opticsRevision;
 x.layer.comment=x.a.g.DoveStack.mark+JSON.stringify(m);
 x.prop(3).setValue(1);const before=x.layer.comment;
 A.equal(x.read().params.intensity50,100);A.equal(before,x.layer.comment);
 x.put({intensity50:152});A.equal(x.prop(3).value,1);A.ok(!('opticsRevision' in x.meta()));
 x.put({response50:0});A.equal(x.prop(3).value,0);
 x.put({response50:1});A.equal(x.prop(3).value,1);
});
test('a manually enabled Repeat Edges never gets reset on new profile activation',()=>{
 const x=fixture('blur');x.prop(3).setValue(1);const old=x.layer.comment;
 A.equal(x.update({response50:1}).code,'CUSTOM_CURVE');A.equal(x.layer.comment,old);A.equal(x.prop(3).value,1);
});
test('stale packets, malformed limits and cancellation reject before any property or timing write',()=>{
 const x=fixture('glow'),start=x.layer.comment;
 for(const patch of [{intensity50:201},{intensity50:-1},{intensity50:188.25},{intensity50:'3'},
   {_doveOverlay50:{version:1,kind:'glow',intensity:100,gain:99}}]){
  const r=x.update({response50:1,durationFrames:19,...patch});
  A.equal(r.ok,false);A.equal(x.layer.comment,start);A.equal(x.read().params.durationFrames,16);
 }
 x.prop(4).setValueAtTime(1,2);A.equal(x.update({response50:1}).code,'CUSTOM_CURVE');
 A.equal(x.layer.comment,start);
});
test('failure during optical margin update reverts modified properties and clock',()=>{
 const x=fixture('blur'),old=x.prop(1).expression,mark=x.layer.comment,ip=x.layer.inPoint;
 const tile=x.parade.property('Dove 镜像扩边'),w=tile.property('ADBE Tile-0004'),h=tile.property('ADBE Tile-0005'),before=w.value;
 const set=h.setValue.bind(h);h.setValue=v=>{if(v!==h.value)throw Error('simulated AE failure');set(v);};
 const bad=x.update({response50:1,intensity50:200,blur50:300,durationFrames:23});
 A.equal(bad.ok,false);A.equal(w.value,before);A.equal(x.prop(1).expression,old);
 A.equal(x.layer.comment,mark);A.equal(x.layer.inPoint,ip);
});
test('zero profile and other cards never acquire new settings just by being read',()=>{
 const p={amount:0};A.equal(ui.enable('vhs_tape_drop',p,1),false);A.deepEqual(p,{amount:0});
 A.equal(ui.enable('blur',p,1),true);A.equal(p.intensity50,0);
 A.equal(ui.enable('blur',p,0),true);A.equal(p.amount,0);
});

