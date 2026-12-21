'use strict';
const test=require('node:test'),a=require('node:assert/strict'),p=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const {edit}=require('./host-harness.cjs');
const w={};vm.runInNewContext(fs.readFileSync(p.join(__dirname,'../Dove/js/presets.js'),'utf8'),{window:w});
function make(){
 const e=edit(),c=e.c,C=e.g.DoveBridge;
 const assertOk=r=>{a.ok(r.ok,r.code+' '+r.error);return r.data;};
 const add=(id,time=2,extra={})=>{const ps=w.DovePresets.find(id);c.time=time;e.select();
  const x=assertOk(e.card({compId:c.id,atCti:true,frames:12,pair:!!ps.pair,stack:true,expect:{time},params:ps.params,preset:{id,name:ps.name},...extra}));
  const l=e.transitions().find(t=>t.id===x.targetId);a.ok(l);return l;};
 const dial=(l,params)=>assertOk(e.dispatch('update',{compId:c.id,targetId:l.id,params}));
 const meta=l=>C.metadata(l);
 const read=l=>assertOk(e.dispatch('read',{compId:c.id,targetId:l.id}));
 const refresh=l=>assertOk(e.refresh(l.id,c.id));
 const stale=()=>Array.from(C.staleList(c,false).items,r=>r.id);
 return {e,c,C,add,dial,meta,read,refresh,stale};
}
test('a predecessor edit invalidates only active dependents, and Undo restores status with no second write',()=>{
 const {add,e,dial,meta,read,C,stale}=make(),low=add('flash'),middle=add('pip'),high=add('portal'),apart=add('flash',6);
 const old=low.comment,upper=[middle.comment,high.comment,apart.comment];
 a.equal(meta(high).input.predecessor,meta(middle).uid);
 a.equal(meta(middle).input.predecessor,meta(low).uid);a.deepEqual(stale(),[]);
 dial(low,{flash:13});
 for(const l of [middle,high]){a.equal(read(l).code,'PICTURE');a.equal(C.status(l,true).state,'stale');}
 for(const l of [low,apart])a.equal(read(l).state,'ready');
 a.deepEqual(stale(),[middle.id,high.id]);a.deepEqual(upper,[middle.comment,high.comment,apart.comment]);
 const changed=low.comment;low.comment=old;
 a.deepEqual(stale(),[]);a.deepEqual(upper,[middle.comment,high.comment,apart.comment]);
 low.comment=changed;const n=e.disk.writes;
 for(let i=0;i<3;i++){a.equal(read(high).code,'PICTURE');a.equal(C.tendOutputs(e.c).counts.stale,2);}
 a.equal(n,e.disk.writes);
});
test('an order-preserving bottom-up refresh acquires the new source exactly once and drops every stale mark',()=>{
 const {add,dial,meta,read,refresh,stale,e}=make(),a0=add('flash'),b0=add('pip'),t0=add('portal');
 dial(a0,{flash:13});
 a.deepEqual(stale(),[b0.id,t0.id]);
 const c1=refresh(b0),b1=e.transitions().find(l=>l.id===c1.targetId);
 a.ok(b1&&b1.id!==b0.id);a.equal(meta(b1).input.predecessor,meta(a0).uid);
 a.equal(read(b1).state,'ready');a.deepEqual(stale(),[t0.id]);
 const c2=refresh(t0),t1=e.transitions().find(l=>l.id===c2.targetId);
 a.ok(t1&&t1.id!==t0.id);a.equal(meta(t1).input.predecessor,meta(b1).uid);
 a.equal(meta(t1).input.lower.length,2);a.equal(read(t1).state,'ready');a.deepEqual(stale(),[]);
 a.equal(e.transitions().length,3);a.ok(t1.index<b1.index&&b1.index<a0.index);
});
test('source order, enablement, deletion and locked successors cannot silently pass as the old sequence',()=>{
 const {add,meta,read,e,stale}=make(),one=add('flash'),two=add('flash'),three=add('pip'),start=three.comment;
 a.equal(meta(three).input.lower.length,2);three.locked=true;
 one.enabled=false;a.equal(read(three).code,'PICTURE');a.deepEqual(stale(),[]);
 one.enabled=true;a.equal(read(three).state,'ready');
 one.moveBefore(two);a.equal(read(three).code,'PICTURE');
 two.moveBefore(one);a.equal(read(three).state,'ready');
 one.remove();a.equal(read(three).code,'PICTURE');a.equal(three.comment,start);a.ok(three.locked);
 a.ok(e.transitions().includes(two));
});
test('a changed native master key is observed without changing either layer comment',()=>{
 const {add,meta,read,e}=make(),one=add('flash'),two=add('pip');
 const m=meta(one),cp=e.project.itemByID(m.assets.output).layer('Dove Control').property('ADBE Effect Parade').property('M').property(1);
 const text=[one.comment,two.comment];a.equal(read(two).state,'ready');
 const v=cp.keyValue(3);cp.setValueAtKey(3,17);a.equal(read(two).code,'PICTURE');
 cp.setValueAtKey(3,v);a.equal(read(two).state,'ready');
 a.deepEqual([one.comment,two.comment],text);
});