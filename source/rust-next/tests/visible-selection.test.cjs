'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {panel}=require('./cep-harness.cjs');
async function dormant(){
 const queue=[],settings={hold:false};
 const x=panel({live:true,bridge:true,beforeStart(w,t,h){h.project.activeItem=null;},
  nativeReply(req,r,done){if(req.action==='selected'&&settings.hold){queue.push(done);return true;}}});
 await x.settle();
 a.equal(x.window.DoveStudioState().compId,null);
 x.blur();
 const start=x.calls.length;
 return {x,queue,settings,log:()=>x.calls.slice(start).map(q=>q.action)};
}
test('open after a blank startup follows the active viewer without a focus event or a write',async()=>{
 const {x,log}=await dormant();x.poll();await x.settle();a.deepEqual(log(),['selected']);
 const h=x.host;h.project.activeItem=h.c;h.c.time=h.c.frameDuration*61;
 x.poll();await x.settle();
 const state=x.window.DoveStudioState();
 a.equal(state.compId,h.c.id);a.equal(state.frame,61);
 a.deepEqual(log(),['selected','selected','status']);
 x.poll();await x.settle();a.equal(log().filter(s=>s==='status').length,1);
 h.c.time=h.c.frameDuration*155;x.poll();await x.settle();a.equal(x.window.DoveStudioState().frame,155);
 a(log().every(k=>k==='selected'||k==='status'));
});
test('no automatic polling while hidden, entering a value, or waiting for the previous read',async()=>{
 const {x,settings,queue,log}=await dormant();
 x.document.visibilityState='hidden';x.poll();await x.settle();a.deepEqual(log(),[]);
 x.document.visibilityState='visible';const field=x.document.getElementById('frames');field.focus();x.poll();await x.settle();
 a.deepEqual(log(),[]);field.blur();
 settings.hold=true;x.host.project.activeItem=x.host.c;
 x.poll();await x.settle();x.poll();await x.settle();a.equal(queue.length,1);
 a.deepEqual(log(),['selected']);queue[0]();await x.settle();a.deepEqual(log(),['selected','status']);
});
test('a background observation does not rebind a viewer that closed before the read arrived',async()=>{
 const {x,queue,settings,log}=await dormant();settings.hold=true;x.host.project.activeItem=x.host.c;
 x.poll();await x.settle();a.equal(queue.length,1);
 x.host.project.activeItem=null;
 queue[0]();await x.settle();
 a.equal(x.window.DoveStudioState().compId,null);a(log().every(s=>!x.window.DoveTransport.isChange(s)));
});
