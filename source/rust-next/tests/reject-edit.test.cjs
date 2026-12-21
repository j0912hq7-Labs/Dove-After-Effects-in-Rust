'use strict';
const test=require('node:test'),a=require('node:assert/strict');
async function setup() {
 const requests=[];let fail;
 const p=require('./cep-harness.cjs').panel({live:true,time:1,select:null,reply(action,args){
  if (action==='update') {
   requests.push(structuredClone(args.params));
   if (requests.length===1)return new Promise((resolve,reject)=>{fail=details=>reject(Object.assign(new Error('rejected'),details))});
  }
 }});
 await p.settle();p.card('flash').click();await p.settle();p.focus();await p.settle();
 const row=k=>p.document.getElementById('groups').querySelector('[data-param="'+k+'"]');
 const number=k=>row(k).children[1],thumb=k=>row(k).children[2],info=()=>p.window.DovePanelInfo();
 const model=()=>p.host.g.DoveBridge.metadata(p.host.transitions().find(l=>l.id===info().bound)).params;
 const move=(key,v)=>{let t=thumb(key);t.value=String(v);t.emit('input');return t;};
 const press=(key,v)=>{const t=thumb(key);t.emit('pointerdown',{pointerId:7,isPrimary:true,button:0});t.emit('mousedown',{button:0});return move(key,v);};
 const up=async t=>{p.document.emit('pointerup',{target:t,pointerId:7,isPrimary:true,button:0});await p.settle();};
 await up(press('master',143.996));a.deepEqual(requests,[{master:143.996}]);
 const reject=async details=>{fail(details||{code:'RUST_PLAN'});await p.settle();};
 return {p,reject,model,info,number,thumb,requests,move,press,up};
}
for(const why of [{code:'RUST_PLAN'},{code:'CUSTOM_GROUP',rolledBack:true}]){
 test('known edit rejection restores panel, digits, slider and inspector: '+why.code,async()=>{
  const t=await setup();a.equal(t.model().master,100);a.equal(t.info().params.master,143.996);
  await t.reject(why);a.equal(t.model().master,100);a.equal(t.info().params.master,100);
  a.equal(+t.thumb('master').value,100);a.equal(parseFloat(t.number('master').value),100);
  await t.up(t.press('flash',27));a.deepEqual(t.requests,[{master:143.996},{flash:27}]);
  a.equal(t.info().params.master,100);a.equal(t.model().flash,27);
 });
}
test('a queued failed batch cannot reappear in the next change',async()=>{
 const t=await setup();await t.up(t.press('flash',18));a.equal(t.requests.length,1);
 await t.reject();a.equal(t.model().master,100);a.equal(t.info().params.flash,55);
 await t.up(t.press('bloom',8));a.deepEqual(t.requests,[{master:143.996},{bloom:8}]);
});
test('physical gesture in progress survives rejection of a previous field',async()=>{
 const t=await setup(),q=t.press('flash',34);await t.reject();
 a.equal(t.thumb('flash'),q);a.equal(+q.value,34);a.equal(t.info().params.master,100);
 await t.up(q);a.deepEqual(t.requests,[{master:143.996},{flash:34}]);a.equal(t.model().flash,34);
});
test('physical gesture still held on same slider is rebased, so Esc restores 100',async()=>{
 const t=await setup(),q=t.press('master',17);await t.reject();
 a.equal(t.thumb('master'),q);q.emit('dove-cancel');await t.up(q);a.equal(t.info().params.master,100);
 a.equal(+t.thumb('master').value,100);a.equal(t.requests.length,1);
});
test('rejection of a pending update never erases a field awaiting IME confirmation',async()=>{
 const t=await setup(),input=t.number('flash');input.focus();input.value='27';
 await t.reject();a.equal(input,t.number('flash'));a.equal(input.value,'27');
 input.blur();await t.p.settle();a.deepEqual(t.requests,[{master:143.996},{flash:27}]);a.equal(t.model().master,100);
});
test('unknown receipt is held and never replayed',async()=>{
 const t=await setup();await t.reject({unknownOutcome:true,code:'NO_RECEIPT'});
 a.ok(t.p.window.DoveStudioState().uncertain);a.equal(t.requests.length,1);a.equal(t.model().master,100);
});