'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
async function fixture(){
 const p=require('./cep-harness.cjs').panel({live:true,time:1,select:null});
 await p.settle();p.card('flash').click();await p.settle();p.focus();await p.settle();
 function field(o){
   if(o.attributes['data-param']==='flash')return o;
   for(const l of o.children){const t=field(l);if(t)return t}
 }
 const row=()=>field(p.document.getElementById('groups'));
 const range=()=>row().children[2],val=()=>row().children[1];
 const upd=()=>p.calls.filter(r=>r.action==='update').map(r=>r.payload.params.flash);
 async function poll(){
   p.calls.splice(0,p.calls.length,...p.calls.filter(r=>r.action==='update'));
   p.poll();await p.settle();return p.calls.filter(t=>t.action==='selected').length;
 }
 const enter=(v)=>{range().value=String(v);range().emit('input')};
 a.equal(+range().value,55);a.equal(await poll(),1);
 return {p,range,val,upd,poll,enter};
}
for(const kind of ['up','outside','blur','secondary','return']){
 test('an unchanged slider releases selection tracking after '+kind,async()=>{
   const {p,range,upd,poll,enter}=await fixture();
   const t=range();t.emit('mousedown',{button:kind==='secondary'?2:0});
   if(kind!=='secondary')a.equal(await poll(),0);
   if(kind==='return'){for(let x of [8,21,72,55])enter(x)}
   if(kind==='blur'){p.blur();p.focus()}
   if(kind==='outside')p.document.emit('mouseup',{target:p.document});
   if(kind==='up'||kind==='return'){t.emit('mouseup');p.document.emit('mouseup',{target:t})}
   await p.settle();a.equal(await poll(),1);a.deepEqual(upd(),[]);
 });
}
test('drag writes only the final change and ignores late mouseup',async()=>{
 const {p,range,upd,poll,enter}=await fixture();
 const t=range();t.emit('mousedown');
 for(const x of [80,15,48,65,79,30,25,21,33,73]){enter(x);await p.settle()}
 a.deepEqual(upd(),[]);a.equal(await poll(),0);
 t.emit('change');await p.settle();p.document.emit('mouseup',{target:t});await p.settle();
 a.deepEqual(upd(),[73]);a.equal(await poll(),1);
});
test('a drag interrupted by another window keeps the final preview and writes once',async()=>{
 const {p,range,upd,poll,enter}=await fixture();
 range().emit('mousedown');enter(24);enter(77);p.blur();await p.settle();p.focus();await p.settle();
 a.deepEqual(upd(),[77]);a.equal(await poll(),1);a.equal(+range().value,77);
});
test('releasing without a native change event sends only the changed final value',async()=>{
 const {p,range,upd,poll,enter}=await fixture();const t=range();t.emit('mousedown');enter(27);
 p.document.emit('mouseup',{target:p.document});await p.settle();
 a.deepEqual(upd(),[27]);a.equal(await poll(),1);
});
test('unrelated mouseup must not interrupt numeric entry',async()=>{
 const {p,val,upd,poll}=await fixture();val().focus();val().value='76';
 p.document.emit('mouseup',{target:p.document});await p.settle();a.equal(await poll(),0);
 val().blur();await p.settle();a.deepEqual(upd(),[76]);a.equal(await poll(),1);
});

test('keyboard and mouseup-first Chromium event orders commit only once',async()=>{
 const {p,range,upd,poll,enter}=await fixture();enter(56);range().emit('change');await p.settle();
 const s=range();s.emit('mousedown');enter(69);p.document.emit('mouseup',{target:s});await p.settle();s.emit('change');await p.settle();
 a.deepEqual(upd(),[56,69]);a.equal(await poll(),1);
});
test('after rebinding, the old DOM cannot mutate the next instance',async()=>{
 const {p,range,upd}=await fixture();const old=range(),first=p.window.DovePanelInfo().bound;
 p.card('leak').click();await p.settle();
 a.ok(p.window.DovePanelInfo().bound);a.notEqual(p.window.DovePanelInfo().bound,first);
 const next=p.window.DovePanelInfo().params.flash;
 old.emit('mousedown');old.value='94';old.emit('input');old.emit('change');await p.settle();
 a.deepEqual(upd(),[]);a.equal(p.window.DovePanelInfo().params.flash,next);
});


// In a real CEP an early change removed the original flash thumb. A second
// pointer move then hit a newly built row, leaving 10 in AE instead of 13.
function beginPointer(t,id=31){
 t.emit('pointerdown',{pointerId:id,isPrimary:true,pointerType:'mouse',button:0,buttons:1});
 t.emit('mousedown',{button:0,buttons:1});
}
function up(p,t,extra={}){p.document.emit('pointerup',{target:t,pointerId:31,isPrimary:true,button:0,buttons:0,...extra})}
test('early change leaves the pressed control alive until the last input and real pointer release',async()=>{
 const {p,range,upd,poll,enter}=await fixture();const t=range();
 beginPointer(t);enter(21);enter(10);t.emit('change');await p.settle();
 a.deepEqual(upd(),[]);a.equal(await poll(),0);a.ok(range()===t);
 enter(13);up(p,t);await p.settle();t.emit('change');p.document.emit('mouseup',{target:t});await p.settle();
 a.deepEqual(upd(),[13]);a.equal(+range().value,13);a.equal(await poll(),1);
});
test('an early change and return to start leave no extra undo entry',async()=>{
 const {p,range,upd,poll,enter}=await fixture();const t=range();
 beginPointer(t);enter(4);t.emit('change');await p.settle();enter(55);up(p,t);t.emit('change');await p.settle();
 a.deepEqual(upd(),[]);a.equal(await poll(),1);
});
test('only the primary gesture can release this row even if another button is lifted',async()=>{
 const {p,range,upd,poll,enter}=await fixture();const t=range();
 beginPointer(t);enter(47);up(p,t,{pointerId:98});p.document.emit('mouseup',{button:2,buttons:1});await p.settle();
 a.deepEqual(upd(),[]);a.equal(await poll(),0);
 enter(39);up(p,t);await p.settle();a.deepEqual(upd(),[39]);a.equal(await poll(),1);
});
test('pointer cancel keeps the last actual input once and resumes selection',async()=>{
 const {p,range,upd,poll,enter}=await fixture();let t=range();beginPointer(t);enter(32);
 p.document.emit('pointercancel',{target:t,pointerId:31,button:-1,buttons:0});await p.settle();
 a.deepEqual(upd(),[32]);a.equal(await poll(),1);
 t.emit('change');up(p,t);p.blur();p.focus();await p.settle();a.deepEqual(upd(),[32]);
});
test('a real pointer can finish by window blur or the legacy mouse fallback',async()=>{
 const {p,range,upd,poll,enter}=await fixture();let t=range();beginPointer(t);enter(45);p.blur();await p.settle();
 p.focus();await p.settle();a.deepEqual(upd(),[45]);a.equal(await poll(),1);
 t=range();beginPointer(t);enter(34);p.document.emit('mouseup',{target:p.document,button:0});await p.settle();
 a.deepEqual(upd(),[45,34]);a.equal(await poll(),1);
});


// Changing a value without changing the controls must retain the live field.
// Replacing it on pointerup sends another native mouseenter (ae400).
test('the flash thumb survives every positive-to-positive drag and numeric edit',async()=>{
 const {p,range,val,enter,upd,poll}=await fixture();let t=range(),n=val();
 for(const k of [73,14,91]){
   beginPointer(t);enter(k);up(p,t);t.emit('change');await p.settle();
   a.ok(range()===t);a.ok(val()===n);a.equal(+range().value,k);
 }
 n.focus();n.value='52';n.blur();await p.settle();
 a.ok(range()===t);a.equal(+range().value,52);a.deepEqual(upd(),[73,14,91,52]);a.equal(await poll(),1);
});
test('releasing a structural slider can reveal and hide dependent controls',async()=>{
 const {p}=await fixture(),groups=p.document.getElementById('groups');
 function get(k){return groups.querySelector('[data-param="'+k+'"]')}
 async function type(k,v){
   const f=get(k).children[1];f.focus();f.value=String(v);f.blur();await p.settle();
 }
 await type('flow',0);a.ok(!get('flowSize'));
 await type('flow',33);const child=get('flowSize');a.ok(child);
 await type('flow',40);a.ok(get('flowSize')===child);
 await type('flow',0);a.ok(!get('flowSize'));
 await type('edgeGlow',23);a.ok(get('edgeWidth'));
 await type('edgeGlow',0);a.ok(!get('edgeWidth'));
});
test('a re-entered pointer cannot queue a status ahead of a pending edit',async()=>{
 const {p,range,enter,upd}=await fixture();let t=range();p.calls.length=0;
 beginPointer(t);enter(0);up(p,t);p.document.emit('mouseenter');await p.settle();
 a.deepEqual(upd(),[0]);a.equal(p.calls[0].action,'update');
 const count=p.calls.length;p.focus();await p.settle();
 a.ok(p.calls.slice(count).some(x=>['selected','status'].includes(x.action)));
});
test('a detached number field and reset cannot edit the next instance',async()=>{
 const {p,range,val,upd,poll}=await fixture();const stale=val(),old=range();
 stale.focus();stale.value='84';
 const id=p.window.DovePanelInfo().bound;p.card('leak').click();await p.settle();
 a.notEqual(p.window.DovePanelInfo().bound,id);
 const next=p.window.DovePanelInfo().params.flash;
 stale.blur();await p.settle();old.emit('dblclick');await p.settle();
 a.deepEqual(upd(),[]);a.equal(p.window.DovePanelInfo().params.flash,next);a.equal(await poll(),1);
});


for(const stop of ['up','escape','blur','return','abroad']){
 test('keyboard repeat is one owned gesture, end by '+stop,async()=>{
   const {p,range,enter,upd}=await fixture();const r=range();
   for(let i=0;i<9;i++){
    r.emit('keydown',{key:'ArrowRight',repeat:i>0});
    enter(56+i);r.emit('change');await p.settle();a.deepEqual(upd(),[]);
    a.ok(p.window.DoveStudioState().editing);
   }
   if(stop==='return'){enter(55);r.emit('change');await p.settle();}
   if(stop==='escape'){
    r.emit('keydown',{key:'Escape'});let blocked=false;
    r.emit('keydown',{key:'ArrowRight',repeat:true,preventDefault(){blocked=true}});
    a.ok(blocked);a.equal(Number(r.value),55);
   }
   if(stop==='blur')r.emit('blur');
   if(stop==='abroad'){p.document.emit('mouseup',{button:0});await p.settle();a.deepEqual(upd(),[]);}
   r.emit('keyup',{key:'ArrowRight'});await p.settle();a.deepEqual(upd(),['return','escape'].includes(stop)?[]:[64]);
   a.equal(p.window.DoveStudioState().editing,false);
 });
}
test('an IME key never takes ownership',async()=>{
 const {p,range,upd}=await fixture();range().emit('keydown',{key:'ArrowDown',keyCode:229});
 a.equal(p.window.DoveStudioState().editing,false);range().emit('keydown',{key:'End',isComposing:true});
 a.equal(p.window.DoveStudioState().editing,false);await p.settle();a.deepEqual(upd(),[]);
});

