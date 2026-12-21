'use strict';
const {test}=require('node:test');
const A=require('node:assert/strict'),{panel}=require('../tests/cep-harness.cjs');
async function open(master,options){
 const p=panel(options);await p.settle();p.host.select();p.host.c.time=3;
 const made=p.host.card({compId:p.host.c.id,atCti:true,frames:12,params:{master},preset:{id:'mist',name:'雾化渐显'}});
 A.equal(made.ok,true,made.error);
 const layer=p.host.c._layers.find(l=>l.id===made.data.targetId);p.host.select(layer);p.poll();await p.settle();
 A.equal(p.window.DovePanelInfo().bound,layer.id);
 const read=()=>p.window.DovePanelInfo().params.master;
 const row=()=>p.document.getElementById('groups').querySelector('[data-param="master"]');
 const inputs=()=>row().querySelectorAll('input');
 const updates=()=>p.calls.filter(x=>x.action==='update').map(x=>x.payload.params.master);
 async function drag(...values){
  const range=inputs()[1];
  range.emit('pointerdown',{pointerId:31,isPrimary:true,pointerType:'mouse',button:0,buttons:1});
  range.emit('mousedown',{button:0,buttons:1});
  for(const value of values){range.value=String(value);range.emit('input');range.emit('change');await p.settle();}
  p.document.emit('pointerup',{target:range,pointerId:31,isPrimary:true,button:0,buttons:0});
  range.emit('change');await p.settle();
 }
 p.calls.length=0;
 return {p,inputs,read,updates,drag};
}
test('G01 主强度松手回到原浮点值时不产生更新和空撤销',async()=>{
 for(const q of [7.1,99.99,.001,3,6,0]){
  const m=await open(q);A.equal(m.read(),Math.fround(q));
  await m.drag(73,q);A.deepEqual(m.updates(),[],'回到 '+q);
  A.equal(m.read(),Math.fround(q));
 }
});
test('G01 不把近零的非零原值混同为零，保留精确清零和最小步进',async()=>{
 const m=await open(.0001);A.equal(m.read(),Math.fround(.0001));
 await m.drag(38,0);A.deepEqual(m.updates(),[0]);A.equal(m.read(),0);
 await m.drag(.001);A.deepEqual(m.updates(),[0,.001]);A.equal(m.read(),Math.fround(.001));
 await m.drag(99.99);A.deepEqual(m.updates(),[0,.001,99.99]);A.equal(m.read(),Math.fround(99.99));
});
test('G01 键入等效文本和重复复位只写一次，双击复位仍能写入',async()=>{
 const m=await open(3);
 for(const value of ['7.100','7.100','.001','0.000','99.990']){
  const f=m.inputs()[0];f.focus();f.value=value;f.emit('keydown',{key:'Enter'});await m.p.settle();
  A.equal(m.read(),Math.fround(Number(value)));
 }
 for(let i=0;i<2;i++){m.inputs()[1].emit('dblclick');await m.p.settle();}
 A.deepEqual(m.updates(),[7.1,.001,0,99.99,100]);A.equal(m.read(),100);
});

async function heldChange(kind){
 const helper=require('./ownership-fixture.cjs');let late=null,reply=null;
 const m=await open(3,{reply(op,req,h){
  if(op!=='update'||late)return;
  return new Promise((resolve,reject)=>{late=()=>{
   reply=h.dispatch(op,req);
   if(reply.ok)resolve(reply.data);
   else reject(Object.assign(new Error(reply.error),reply));
  }});
 }});
 const p=m.p,h=p.host,l=h.transitions()[0],a=h.g.DoveBridge.metadata(l);
 const ctl=h.project.itemByID(a.assets.output).layer('Dove Control');
 const k=ctl.property('ADBE Effect Parade').children.find(f=>f.name==='M').property(1);
 const mirror=a.envelope.managedKeys.findIndex(x=>x.role!=='peak'&&x.value>0)+1;A.ok(mirror>0);
 await m.drag(11);A.ok(late,'missing pending write');await m.drag(19);A.deepEqual(m.updates(),[11]);
 helper.mutate({k,mirror,l,h},kind);
 const state=()=>JSON.stringify([helper.snapshot(k),l.comment,l.locked,l.name]);
 const expected=state();late();await p.settle();p.poll();await p.settle();p.advance(2100);await p.settle();
 return {code:reply.code,kept:expected===state(),updates:m.updates()};
}
for(const kind of ['value','time','delete','text','enabled','type','ease','lock','name']){
 test('A08 慢提交时发生原生修改，后续排队操作不得覆盖 '+kind,async()=>{
  const s=await heldChange(kind);
  A.equal(s.code,kind==='lock'?'LOCKED_LAYER':'TARGET_CHANGED');
  A.ok(s.kept);A.deepEqual(s.updates,[11]);
 });
}
