'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{edit}=require('./host-harness.cjs');
const rust=require('../Dove/js/rust-kernel.cjs').open(),watch=require('../Dove/js/memory-watch.js');
function f(ver='27.0x78'){
 const d=edit(),calls=[],app=d.context.app,en=d.context.PurgeTarget;
 d.g.DoveCamera.jobs={};d.project.renderQueue={rendering:false};
 app.version=ver;app.purge=target=>calls.push(target);en.ALL_MEMORY_CACHES='ram';
 const projectKey=d.dispatch('status').data.projectKey;
 const purge=(q,id)=>d.dispatch('purge',{projectKey,...q},id);
 return {d,calls,app,en,purge};
}
const confirmed={target:'all',confirmMemory:'undo-loss'};
for(const v of ['24.3','24.3.0','25.0x1','27.0x78','27.1.1'])test(v+' | only explicit full memory confirmation can clear undo, never disk',()=>{
 const {d,purge,en,calls}=f(v);a.equal(d.g.DoveCEP21.mutations.purge,1);
 a.equal(purge({}).code,'PURGE_SCOPE');a.equal(purge({target:'disk'}).code,'PURGE_SCOPE');
 a.equal(purge({target:'all'}).code,'PURGE_CONFIRM');a.equal(purge({...confirmed,projectKey:'other'}).code,'PROJECT_CHANGED');
 a.equal(purge({target:'image',confirmMemory:'undo-loss'}).data.purged,'image');
 const full=purge(confirmed,'manual-same');
 a.equal(full.data.purged,'all');a.deepEqual(purge(confirmed,'manual-same'),full);
 delete en.ALL_MEMORY_CACHES;a.equal(purge(confirmed).code,'PURGE_UNSUPPORTED');
 en.ALL_MEMORY_CACHES=en.ALL_CACHES;a.equal(purge(confirmed).code,'PURGE_UNSUPPORTED');
 a.deepEqual(calls,['IMAGE_CACHES','ram']);
});
for(const v of ['22.0x1','23.9.1','24.2x99','?', '24','24?23','20.7'])test('legacy scope is restricted by actual host version '+v,()=>{
 const {purge,calls}=f(v),ok=['22.0x1','23.9.1','24.2x99'].includes(v);
 a.equal(purge(confirmed).ok,ok);a.deepEqual(calls,ok?['ALL_CACHES']:[]);
});
test('pending captures, render queue, Roto and camera work refuse all purges',()=>{
 const {d,purge,calls}=f();
 for(const s of [d.g.DoveCaptureJobs,d.g.DoveCaptureDropped,d.g.DoveRoto.jobs,d.g.DoveCamera.jobs]){
  s.one={};for(const req of [confirmed,{target:'image'}])a.equal(purge(req).code,'PURGE_PENDING');delete s.one;
 }
 for(const rendering of [true,undefined]){d.project.renderQueue.rendering=rendering;a.equal(purge(confirmed).code,'PURGE_PENDING');}
 a.deepEqual(calls,[]);
});
test('pressure policy agrees with the previous valid domain, and rejects old or out-of-order observations',()=>{
 const G=1048576;
 for(const totalGB of [8,16,32,64,128])for(const freeKB of [0,1,G,1.5*G-1,1.5*G,3*G,7*G,Math.floor(totalGB*G*.1),Math.ceil(totalGB*G*.1)])for(const busy of [true,false])for(const lastPurge of [0,55000,55001]){
  const q={op:'pressure',mode:'auto',freeKB,totalKB:totalGB*G,now:100000,lastPurge,busy,measured:99990};
  a.deepEqual(rust.call(q),watch.decide(q));a.equal(rust.call({...q,measured:95000}),null);
 }
 const q={op:'pressure',mode:'auto',freeKB:G,totalKB:32*G,now:5000,lastPurge:0,busy:false,measured:4};
 for(const v of [{freeKB:-1},{now:2},{freeKB:60*G},{measured:null},{lastPurge:5001}])a.throws(()=>rust.call({...q,...v}));
 a.ok(watch.TICK_MS<=2000);a.equal(watch.COOLDOWN_MS,45000);
});


test('settings warning has a separate cancel button, is scoped and expires, no double click can purge',async()=>{
 const q=require('./cep-harness.cjs').panel({live:true,time:2,select:null});await q.settle();
 const by=k=>q.document.getElementById(k),menu=k=>q.document.querySelectorAll('.nav').find(n=>n.dataset.page===k).click();
 const ask=by('purgeMemory'),go=by('confirmMemory'),cancel=by('cancelMemory');
 const requests=()=>q.calls.filter(x=>x.action==='purge');
 const d=q.host,calls=[];d.context.app.version='27.0x78';d.g.DoveCamera.jobs={};d.project.renderQueue={rendering:false};
 d.context.app.purge=x=>calls.push(x);d.context.PurgeTarget.ALL_MEMORY_CACHES='ram';
 menu('settings');ask.click();ask.click();await q.settle();
 a.equal(go.parentElement.hidden,false);a.equal(ask.disabled,true);a.match(by('memoryImpact').textContent,/撤销记录/);
 a.match(by('memoryImpact').textContent,/磁盘缓存/);a.equal(requests().length,0);
 cancel.click();go.click();a.equal(go.parentElement.hidden,true);
 ask.click();q.advance(12100);go.click();
 ask.click();menu('library');menu('settings');go.click();
 ask.click();q.window.DoveTransport.session=()=> 'other';go.click();
 await q.settle();a.equal(requests().length,0);a.equal(calls.length,0);
 ask.click();go.click();go.click();await q.settle();
 a.equal(requests().length,1);a.deepEqual(calls,['ram']);
 a.equal(requests()[0].payload.confirmMemory,'undo-loss');
});
