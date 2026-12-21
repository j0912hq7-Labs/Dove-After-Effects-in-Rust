'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {panel}=require('./cep-harness.cjs');
async function open(){
 const held=[],pause={};
 const x=panel({bridge:true,time:1,select:null,live:true,nativeReply(req,r,done){
   if(pause[req.action]){held.push({req,r,done});return true;}
 }});
 await x.settle();x.card('flash').click();await x.settle();
 a.ok(x.window.DovePanelInfo().bound);return {x,held,pause};
}
function push(x,value){
 const b=x.window.DovePanelInfo(),req={compId:x.host.c.id,targetId:b.bound};
 const r=x.host.dispatch('read',req);a.equal(r.ok,true);
 const u=x.host.dispatch('update',{...req,expectSig:r.data.sig,params:{flash:value}});a.equal(u.ok,true,u.error);
 return u.data;
}
test('status at focus exposes the current bound signature and reads only if it changed',async()=>{
 const {x}=await open(),b=x.window.DovePanelInfo(),fresh=push(x,23);
 const row=x.host.dispatch('status',{compId:x.host.c.id,targetId:b.bound,boundComp:x.host.c.id,head:true});
 a.equal(row.ok,true);a.equal(row.data.targetSig,fresh.sig);
 const n=x.calls.length;x.focus();await x.settle();
 a.equal(x.window.DovePanelInfo().params.flash,23);a.equal(x.calls.slice(n).filter(t=>t.action==='read').length,1);
 a.equal(x.calls.slice(n).filter(t=>x.window.DoveTransport.isChange(t.action)).length,0);
});
test('a quiet return to the panel issues no detail read, whether selected or not',async()=>{
 const {x}=await open();const n=x.calls.length;x.focus();await x.settle();
 a.equal(x.calls.slice(n).filter(t=>t.action==='read').length,0);
});
test('a bound signature in another composition cannot be taken for this one',async()=>{
 const {x}=await open(),info=x.window.DovePanelInfo(),row=x.host.dispatch('status',{targetId:info.bound,boundComp:x.host.c.id+1});
 a.equal(row.ok,true);a.ok(!row.data.targetSig);
});


test('the confirmation after a focus read rejects a stale input instance',async()=>{
 const {x,pause,held}=await open();const n=x.calls.length;const initial=x.window.DovePanelInfo().params.flash;
 push(x,16);pause.read=true;x.focus();await x.settle();a.equal(held.length,1);
 push(x,84);pause.read=false;held[0].done();await x.settle();
 a.equal(x.window.DovePanelInfo().params.flash,initial);
 x.poll();await x.settle();a.equal(x.window.DovePanelInfo().params.flash,84);
 a.ok(!x.calls.slice(n).some(c=>x.window.DoveTransport.isChange(c.action)));
});
test('a detail read never starts while a numeric field is active',async()=>{
 const {x}=await open();
 function lookup(el){if(el.attributes['data-param']==='flash')return el;for(const l of el.children){const r=lookup(l);if(r)return r;}}
 const input=lookup(x.document.getElementById('groups')).children[1];
 input.focus();const n=x.calls.length;push(x,9);x.focus();await x.settle();
 a.ok(!x.calls.slice(n).some(c=>c.action==='read'));a.notEqual(x.window.DovePanelInfo().params.flash,9);
 input.blur();x.poll();await x.settle();a.equal(x.window.DovePanelInfo().params.flash,9);
 a.ok(!x.calls.slice(n).some(c=>x.window.DoveTransport.isChange(c.action)));
});
