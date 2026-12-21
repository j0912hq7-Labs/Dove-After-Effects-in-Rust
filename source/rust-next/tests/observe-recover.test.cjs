'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{panel}=require('./cep-harness.cjs');
async function rig(){
 const wait={},held=[];
 const x=panel({bridge:true,nativeReply(req,r,done){
    if(!wait[req.action])return;
    held.push({action:req.action,r,req,done});return true;
 }});
 await x.settle();
 const d=x.window.DoveTransport;a.ok(d.session());
 return {x,d,wait,held};
}
for(const name of ['selected','status'])test('a post-timeout hello can retire only its old '+name+' poll, never a newer one',async()=>{
 const {x,d,wait,held}=await rig();wait[name]=true;
 const pending=d.request(name,{}).catch(e=>e);a.equal(d.observationPending(),true);x.advance(20001);await x.settle();
 const err=await pending;a.equal(err.code,'TIMEOUT');a.ok(d.observationPending());
 const barrier=await d.request('hello',{});a.equal(barrier.session,d.session());a.ok(!d.observationPending());
 await a.rejects(err.completion,{code:'OBSERVATION_RETIRED'});
 const second=d.request(name,{});await x.settle();a.equal(held.length,2);a.ok(d.observationPending());
 held[0].done();await x.settle();a.ok(d.observationPending(),'old callback released a new poll');
 held[1].done();await second;a.ok(!d.observationPending());
});
test('a hello dispatched before timeout cannot clear a pending observation',async()=>{
 const {x,d,wait,held}=await rig();wait.selected=true;wait.hello=true;
 const p=d.request('selected',{},1500).catch(e=>e);const h=d.request('hello',{});
 x.advance(1501);await x.settle();a.equal((await p).code,'TIMEOUT');
 held[1].done();await h;a.ok(d.observationPending());held[0].done();await x.settle();a.ok(!d.observationPending());
});
test('an unrelated, slow, detailed read must keep its original receipt',async()=>{
 const {x,d,wait,held}=await rig();wait.read=true;
 const p=d.request('read',{targetId:9999,compId:x.host.c.id},2000).catch(e=>e);
 x.advance(2001);await x.settle();const e=await p;a.equal(e.code,'TIMEOUT');a.ok(e.readPending);
 await d.request('hello',{});a.ok(d.readPending());
 held[0].done();await e.completion.catch(()=>null);a.ok(!d.readPending());
});
test('normal fast polls do not send an extra hello',async()=>{
 const {x}=await rig();let n=x.calls.filter(t=>t.action==='hello').length;
 for(let i=0;i<6;i++){x.poll();await x.settle();}
 a.equal(x.calls.filter(t=>t.action==='hello').length,n);
});
test('missing selected receipt recovers after one acknowledged hello without writing',async()=>{
 const {x,d,wait,held}=await rig();let n=x.calls.length;
 wait.selected=true;x.poll();await x.settle();a.ok(held.some(t=>t.action==='selected'));
 x.advance(20001);await x.settle();a.ok(d.observationPending());wait.selected=false;
 x.advance(1200);await x.settle();a.ok(!d.observationPending());
 x.poll();await x.settle();const calls=x.calls.slice(n);a.equal(calls.filter(t=>t.action==='hello').length,1);
 a.ok(calls.filter(t=>t.action==='selected').length>=2);a.ok(!calls.some(t=>d.isChange(t.action)));
});
test('a failed acknowledgement cannot release the old poll or loop retries',async()=>{
 const {x,d,wait,held}=await rig();const n=x.calls.length;
 wait.selected=true;x.poll();await x.settle();wait.hello=true;
 x.advance(20001);await x.settle();x.advance(1200);await x.settle();a.ok(d.observationPending());
 x.advance(20001);await x.settle();for(let i=0;i<5;i++){x.advance(30000);x.poll();await x.settle()}
 a.ok(d.observationPending());a.equal(x.calls.slice(n).filter(c=>c.action==='hello').length,1);
 held[0].done();await x.settle();a.ok(!d.observationPending());
});


test('lost selection gets a single checked read barrier within one polling interval',async()=>{
 const {x,d,wait,held}=await rig(),n=x.calls.length;
 wait.selected=true;x.poll();await x.settle();a.ok(held.find(y=>y.action==='selected'));
 x.advance(1010);await x.settle();a.ok(d.observationPending());wait.selected=false;
 x.advance(465);await x.settle();a.equal(d.observationPending(),false);
 a.equal(x.calls.slice(n).filter(c=>c.action==='hello').length,1);
 a.ok(!x.calls.slice(n).some(c=>d.isChange(c.action)));held[0].done();await x.settle();
});
test('a normal subsecond observation is never retried or acknowledged again',async()=>{
 const {x,d,wait,held}=await rig(),n=x.calls.length;
 wait.selected=true;x.poll();await x.settle();x.advance(836);await x.settle();
 held[0].done();await x.settle();x.advance(863);await x.settle();a.ok(!d.observationPending());
 a.equal(x.calls.slice(n).filter(t=>t.action==='hello').length,0);
});


async function interrupted(){
 const q=await rig(),{x,d,wait}=q;
 wait.selected=true;x.poll();await x.settle();wait.hello=true;
 x.advance(1010);await x.settle();x.advance(465);await x.settle();a.ok(d.observationPending());
 x.advance(20001);await x.settle();a.equal(x.document.getElementById('errorCode').textContent,'TIMEOUT');
 wait.hello=wait.selected=false;
 return {...q,n:x.calls.length};
}
test('a second lost receipt heals on a fresh successful host receipt without replaying edits',async()=>{
 const {x,d,held,n}=await interrupted();
 await d.request('captureState',{});await x.settle();
 x.poll();await x.settle();
 a.equal(x.calls.slice(n).filter(c=>c.action==='hello').length,1);
 a.ok(!d.observationPending());a.ok(x.document.getElementById('errorBar').hidden);
 held.forEach(c=>c.done());await x.settle();
 a.ok(!d.observationPending());a.ok(!x.calls.slice(n).some(c=>d.isChange(c.action)));
});
test('one return to the panel rechecks a double timeout without duplicate concurrent handshakes',async()=>{
 const {x,d,held,wait,n}=await interrupted();
 wait.hello=true;x.blur();x.focus();x.focus();x.poll();await x.settle();
 a.equal(x.calls.slice(n).filter(c=>c.action==='hello').length,1);a.ok(d.observationPending());
 held.at(-1).done();await x.settle();a.ok(!d.observationPending());a.ok(x.document.getElementById('errorBar').hidden);
 a.ok(!x.calls.slice(n).some(c=>d.isChange(c.action)));
});
test('a genuinely late observation releases the warning without retiring other observations',async()=>{
 const {x,d,held,n}=await interrupted();
 held[0].done();await x.settle();x.poll();await x.settle();
 a.ok(!d.observationPending());a.ok(x.document.getElementById('errorBar').hidden);
 a.equal(x.calls.slice(n).filter(t=>t.action==='hello').length,0);
});
test('after a double timeout a new check waits for a pending detailed read',async()=>{
 const {x,d,held,wait,n}=await interrupted();
 wait.read=true;const p=d.request('read',{targetId:9999,compId:x.host.c.id},2000).catch(e=>e);
 await x.settle();a.ok(d.readPending());x.focus();await x.settle();a.equal(x.calls.slice(n).filter(c=>c.action==='hello').length,0);
 held.at(-1).done();await p;x.focus();await x.settle();a.ok(!d.observationPending());
});

for(const name of ['selected','read','status'])test('async Rust admission holds a single '+name+' read token and releases denial',async()=>{
 const {x,d}=await rig();let issued=0,resolve,reject;
 x.window.DoveRust={issue:()=>{issued++;return new Promise((yes,no)=>{resolve=yes;reject=no;});},settle:()=>({publish:true})};
 const p=d.request(name,{},2200);a(d.observationPending());a.equal(d.readPending(),name==='read');
 await a.rejects(d.request(name,{}),{code:'BUSY'});a.equal(issued,1);
 reject(Error('denied'));await a.rejects(p,{code:'RUST_PLAN'});a(!d.observationPending());
 x.window.DoveRust.issue=()=>{throw Error('early');};await a.rejects(d.request(name,{}),{code:'RUST_PLAN'});a(!d.observationPending());
 x.window.DoveRust.issue=()=>new Promise(ok=>{resolve=ok;});
 const late=d.request(name,{});a(d.observationPending());d.session('replacement');resolve();
 await a.rejects(late,{code:'SESSION_CHANGED'});a(!d.observationPending());a.equal(d.unsettled().length,0);
});
