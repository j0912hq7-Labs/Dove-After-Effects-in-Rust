'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{panel}=require('./cep-harness.cjs');
async function rig(card='flash'){
 const log=[],events={next:null,bad:false,saved:0};
 const view={
  reserve(){const token=(++events.saved).toString(16).padStart(32,'0');log.push('book');return Promise.resolve({token,group:'a'.repeat(32)})},
  read(token){log.push('read-'+token.slice(-2));return Promise.resolve({src:'data:image/png;base64,'+token,w:120,h:214})},
  release(token){log.push('release-'+token.slice(-2));return Promise.resolve(true)},
  disposeIdle(){log.push('dispose')}
 };
 const p=panel({live:true,time:card==='bright'?2:1,select:null,node:f=>f.endsWith('/frame-view.js')?view:undefined,reply(action,payload){
  if(action!=='previewPeak')return;
  log.push('shot');
  const at=155+Math.max(-6,Math.min(5,payload.step||0));
  const r={...payload,display:108000+at,frame:at,active:true,peak:155,minFrame:149,maxFrame:160};if(events.bad)r.group='d'.repeat(32);if(events.wrongFrame)r.frame--;
  if(events.hold)return new Promise(done=>{events.next=()=>{events.hold=false;done(r)}});return r;
 }});
 const $=id=>p.document.getElementById(id),image=$('peakFrame'),button=$('viewPeak');
 const select=k=>p.document.querySelector('.nav[data-page="'+k+'"]').click();
 await p.settle();p.card(card).click();await p.settle();select('adjust');await p.settle();
 if(card==='bright'){p.document.querySelector('button[data-bright="reflection"]').click();await p.settle();}
 a.equal(p.window.DovePanelInfo().page,'adjust');p.calls.length=0;
 function lookup(el){if(el.attributes['data-param']==='flash')return el;for(const l of el.children){const r=lookup(l);if(r)return r;}}
 const range=()=>lookup($('groups')).children[2];
 async function show(){
  button.click();await p.settle();a.equal(typeof image.onload,'function');image.onload();a.ok(!image.hidden);
 }
 async function drag(values,release=true){
  const e=range();e.emit('mousedown',{button:0});for(const v of values){e.value=v;e.emit('input');}
  if(release)e.emit('change');await p.settle();return e;
 }
 return {log,button,p,image,range,events,show,drag,select,calls:k=>p.calls.filter(x=>x.action===k)};
}
test('a requested proof follows the confirmed edit and never renders on pointer move',async()=>{
 const x=await rig();await x.show();
 a.equal(x.events.saved,1);a.equal(x.calls('previewPeak').length,1);a.ok(x.image.parentElement.classList.contains('is-proof'));
 const e=await x.drag([30,47,55,74,21,11,9,31,52,65],false);
 a.equal(x.calls('update').length,0);a.equal(x.events.saved,1);a.ok(x.image.hidden);
 e.emit('change');await x.p.settle();
 a.equal(x.calls('update').length,1);a.equal(x.calls('update')[0].payload.params.flash,65);
 a.equal(x.calls('previewPeak').length,2);a.equal(x.events.saved,2);x.image.onload();a.ok(!x.image.hidden);
 a.equal(x.log.filter(t=>t.startsWith('release-')).length,2);
 x.button.click();await x.drag([16,51,73]);a.equal(x.calls('update').length,2);a.equal(x.events.saved,2);a.ok(x.image.hidden);
});
test('without an explicit request changes do not render any extra image',async()=>{
 const x=await rig();await x.drag([49,68,71]);a.equal(x.calls('update').length,1);a.equal(x.events.saved,0);
});
test('a late proof for an old revision cannot be painted after a second edit',async()=>{
 const x=await rig();await x.show();x.events.hold=true;await x.drag([29,40]);
 a.equal(typeof x.events.next,'function');await x.drag([33,87]);a.equal(x.events.saved,2);x.events.next();await x.p.settle();
 a.ok(x.image.hidden);a.equal(x.events.saved,3);x.image.onload();a.match(x.image.src,/03$/);
 a.equal(x.log.filter(t=>t.startsWith('release-')).length,3);
});
test('leaving adjust cancels follow and discards both the stale frame and the stale callback',async()=>{
 const x=await rig();await x.show();x.events.hold=true;await x.drag([32,41]);
 x.select('library');await x.p.settle();x.events.next();await x.p.settle();a.ok(x.image.hidden);a.ok(!x.image.parentElement.classList.contains('is-proof'));
 x.select('adjust');await x.drag([14,31]);a.equal(x.events.saved,2);
});
test('a mismatched directory acknowledgement cannot expose another image',async()=>{
 const x=await rig();x.events.bad=true;x.button.click();await x.p.settle();
 a.deepEqual(x.log,['book','shot','release-01']);a.ok(x.image.hidden);
});
test('returning to the initial value does not commit, and the proof is restored',async()=>{
 const x=await rig();await x.show();await x.drag([23,55]);a.equal(x.calls('update').length,0);
 if(x.image.hidden){a.equal(typeof x.image.onload,'function');x.image.onload();}
 a.ok(!x.image.hidden);a.ok([1,2].includes(x.events.saved));
});


test('a real frame can be stepped and reset without writing any parameters',async()=>{
 const x=await rig();await x.show();const $=k=>x.p.document.getElementById(k);
 const press=async k=>{$(k).click();await x.p.settle();x.image.onload();};
 a.ok(!$('proofNav').hidden);await press('proofPrev');a.match(x.image.alt,/108154/);
 await press('proofPrev');a.match(x.image.alt,/108153/);await press('proofNext');a.match(x.image.alt,/108154/);
 await press('proofHome');a.match(x.image.alt,/108155/);
 a.deepEqual(x.calls('previewPeak').map(t=>t.payload.step),[0,-1,-2,-1,0]);
 a.equal(x.calls('update').length,0);x.button.click();a.ok($('proofNav').hidden);
});
test('at the actual last layer frame there is no next request',async()=>{
 const x=await rig();await x.show();const next=x.p.document.getElementById('proofNext');
 for(let i=0;i<5;i++){next.click();await x.p.settle();x.image.onload()}
 a.equal(next.disabled,true);a.match(x.image.alt,/108160/);a.equal(x.calls('previewPeak').length,6);
});
test('bright-side controls show the side they edit and the master goes back to the peak',async()=>{
 const x=await rig('bright');await x.show();
 function row(el,k){if(el.attributes['data-param']===k)return el;for(const l of el.children){const v=row(l,k);if(v)return v;}}
 const change=async(k,v)=>{
  const f=row(x.p.document.getElementById('groups'),k).children[1];
  f.focus();f.value=''+v;f.blur();await x.p.settle();
  a.equal(typeof x.image.onload,'function');x.image.onload();
 };
 await change('inLight',16);a.match(x.image.alt,/108154/);
 await change('outLight',53);a.match(x.image.alt,/108156/);
 await change('master',32);a.match(x.image.alt,/108155/);
 a.deepEqual(x.calls('previewPeak').map(t=>t.payload.step),[0,-1,1,0]);a.equal(x.calls('update').length,3);
 // Manual frame choice takes precedence over automatic side selection.
 x.p.document.getElementById('proofPrev').click();await x.p.settle();x.image.onload();
 await change('outLight',48);a.match(x.image.alt,/108154/);
 await change('master',18);a.match(x.image.alt,/108154/);
});


test('keyboard stepping preserves magnification, focus and a single in-flight frame',async()=>{
 const x=await rig();await x.show();x.image.focus();x.image.emit('dblclick');
 a.ok(x.image.classList.contains('enlarged'));
 x.events.hold=true;
 x.image.emit('keydown',{key:'ArrowLeft'});await x.p.settle();
 x.p.document.getElementById('proofNext').click();
 a.equal(x.calls('previewPeak').length,2);
 x.events.next();await x.p.settle();x.image.onload();
 a.ok(x.image.classList.contains('enlarged'));a.equal(x.p.document.activeElement,x.image);a.match(x.image.alt,/108154/);
 x.image.emit('keydown',{key:'Home'});await x.p.settle();x.image.onload();a.match(x.image.alt,/108155/);
 a.equal(x.calls('update').length,0);
});
test('a delayed step is never painted after the user switches back to the schematic',async()=>{
 const x=await rig();await x.show();x.events.hold=true;
 const $=k=>x.p.document.getElementById(k);
 $('proofPrev').click();await x.p.settle();x.button.click();x.events.next();await x.p.settle();
 a.ok(x.image.hidden && $('proofNav').hidden);a.equal(x.calls('update').length,0);
 a.equal(x.log.filter(s=>s.startsWith('release-')).length,2);
});
test('an inconsistent frame receipt is drained but never shown as the requested frame',async()=>{
 const x=await rig();x.events.wrongFrame=true;x.button.click();await x.p.settle();
 a.ok(x.image.hidden);a.ok(!x.image.onload);a.ok(x.log.includes('release-01'));
 a.ok(x.p.document.getElementById('proofNav').hidden);
});


async function flushReleased(p){
 // Run only zero-delay turns, not arbitrary debounce or polling timers.
 for(let i=0;i<44;i++){await Promise.resolve();p.advance(0)}
}
test('a released range is sent in the next turn and the confirmed image waits for no debounce',async()=>{
 const x=await rig();await x.show();const e=await x.drag([54,42,29,32],false);
 a.equal(x.calls('update').length,0);
 e.emit('change');e.emit('blur');await flushReleased(x.p);
 a.equal(x.calls('update').length,1);a.equal(x.calls('update')[0].payload.params.flash,32);
 a.equal(x.calls('previewPeak').length,2);a.equal(typeof x.image.onload,'function');x.image.onload();a.ok(!x.image.hidden);
});
test('return to original value and immediate switch both suppress unintended transfers',async()=>{
 const x=await rig();await x.show();
 const first=await x.drag([35,55],false);first.emit('change');await flushReleased(x.p);
 a.equal(x.calls('update').length,0);
 const e=x.range();e.emit('mousedown',{button:0});e.value=21;e.emit('input');e.emit('change');x.select('library');
 await flushReleased(x.p);a.ok(x.image.hidden);a.equal(x.calls('update').length,1);
 a.equal(x.calls('previewPeak').length,2);
});
