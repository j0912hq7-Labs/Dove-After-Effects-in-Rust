'use strict';
// Real panel, js/bridge.js, JSON encoding and jsx/host.jsx dispatch over an
// isolated AE object double. This exercise does not run AE, CEP or Rust.
const a=require('node:assert/strict'),test=require('node:test');
const {panel}=require('../tests/cep-harness.cjs');
const samples=[.001,.125,1,3.333,78.4,99.999,100.001,143.996,156.017,199.999,200,0,116.349,143.996,143.995,.003,137.675,0,200,78.751];

async function start(held=false){
 const waiting=[],responses=[];
 const p=panel({live:true,time:1,select:null,bridge:true,nativeReply(req,result,deliver){
  if(req.action!=='update')return;
  responses.push({id:req.requestId,master:req.params.master,ok:result.ok,reply:result.data?.params?.master});
  if(held){waiting.push(deliver);return true;}
 }});
 await p.settle();p.card('flash').click();await p.settle();p.focus();await p.settle();
 const info=()=>p.window.DovePanelInfo();
 const model=()=>p.host.g.DoveBridge.metadata(p.host.transitions().find(l=>l.id===info().bound)).params;
 const row=()=>p.document.getElementById('groups').querySelector('[data-param="master"]');
 const field=()=>row().children[1],slider=()=>row().children[2];
 const draft=(value,confirm=true)=>{
  const el=field();el.focus();el.value=String(value);
  if(confirm)el.emit('keydown',{key:'Enter'});
 };
 const release=async()=>{a.equal(waiting.length,1,'one serial receipt');waiting.shift()();await p.settle();};
 const closeTo=(expected,source='panel')=>{
  const value=info().params.master;
  a.equal(Math.fround(value),Math.fround(expected),source+' f32');
  // The test DOM stores a raw property. Real HTML range inputs snap to the
  // step. Verify both f32 equivalence and the exact displayed millistep.
  const raw=Number(slider().value);
  a.equal(Math.fround(raw),Math.fround(expected),source+' range f32');
  a.equal(Number(raw.toFixed(3)),expected,source+' range step');
  a.equal(parseFloat(field().value),expected,source+' field');
 };
 a.equal(info().params.master,100);a.equal(model().master,100);a.equal(Number(slider().step),.001);
 return {p,waiting,responses,info,model,field,slider,draft,release,closeTo};
}

test('twenty independently accepted edits reach host metadata in order including repeated endpoints',async()=>{
 const t=await start();
 for(const sample of samples){
  t.draft(sample);await t.p.settle();t.closeTo(sample);
  a.equal(t.model().master,sample);
  const r=t.responses.at(-1);a.equal(r.ok,true);a.equal(r.master,sample);
  a.equal(Math.fround(r.reply),Math.fround(sample));
 }
 a.deepEqual(t.responses.map(r=>r.master),samples);
 a.equal(new Set(t.responses.map(r=>r.id)).size,samples.length);
});

test('a stalled first reply keeps the next nineteen edits ordered and does not paint intermediate values',async()=>{
 const t=await start(true);
 for(const sample of samples){t.draft(sample);await t.p.settle();}
 a.equal(t.responses.length,1);a.equal(t.waiting.length,1);
 for(let i=0;i<samples.length;i++){
  const r=t.responses[i];a.equal(r.ok,true);a.equal(r.master,samples[i]);
  a.equal(t.model().master,samples[i]);
  t.closeTo(samples.at(-1),'while waiting for '+i);
  await t.release();
 }
 a.equal(t.waiting.length,0);a.equal(t.responses.length,20);t.closeTo(samples.at(-1));
 a.equal(new Set(t.responses.map(r=>r.id)).size,samples.length);
});

test('the field and a pressed range returning to the rounded f32 readback create no second edit',async()=>{
 const t=await start();
 for(const sample of [.001,143.996,199.999,0,200]){
  t.draft(sample);await t.p.settle();t.closeTo(sample);
  const count=t.responses.length,direction=sample===200?-1:1;
  t.draft(sample.toFixed(3));await t.p.settle();a.equal(t.responses.length,count,'same value '+sample);
  const el=t.slider(),move=(key,value)=>{
   el.emit('keydown',{key});el.value=String(value);el.emit('input');el.emit('change');
  };
  const first=direction===1?'ArrowRight':'ArrowLeft',last=direction===1?'ArrowLeft':'ArrowRight';
  move(first,Number((sample+.001*direction).toFixed(3)));move(last,sample);
  el.emit('keyup',{key:last});el.emit('keyup',{key:first});await t.p.settle();
  a.equal(t.responses.length,count,'return to '+sample);a.equal(t.model().master,sample);t.closeTo(sample);
 }
});

test('a held reply, a later full-width draft, Escape and stale keyup are not additional edits',async()=>{
 const t=await start(true);
 t.draft('１４３．９９６');await t.p.settle();
 a.equal(t.waiting.length,1);
 const num=t.field();t.draft('８２．５００',false);
 num.emit('keydown',{key:'Enter',isComposing:true,keyCode:229});
 await t.release();
 a.equal(t.field(),num);a.equal(num.value,'８２．５００');
 num.emit('keydown',{key:'Escape'});num.emit('keyup',{key:'Enter'});
 await t.p.settle();t.closeTo(143.996);a.equal(t.responses.length,1);a.equal(t.waiting.length,0);
});
