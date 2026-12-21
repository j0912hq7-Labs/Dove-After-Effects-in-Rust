'use strict';
const {test}=require('node:test'),vm=require('node:vm'),A=require('node:assert/strict'),crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {rig,snapshot,fixture,flush}=require('./studio-flash-handoff.cjs');
test('a previous canvas never takes the new revision, and therefore never counts as a new draw',async()=>{
 const x=await rig();await x.paint(91);const first=x.surface(),canvas=first.children[0];
 A.equal(x.samples[0].raf0.kind,'base');A.equal(x.value,91);A.equal(first.dataset.revision,'6');
 x.move(6);await flush();A.equal(x.count,1);A.equal(x.api.info().visible,false);A.equal(x.api.info().retained,true);
 A.equal(x.surface(),first);A.equal(first.dataset.revision,'6');A.equal(first.dataset.value,'91');A.equal(first.dataset.pending,'7');
 A(first.classList.contains('flash-retained')&&!first.classList.contains('flash-monitor')&&!first.hidden);
 A.equal(first.children[1].textContent,'上一快览');A.equal(first.children[0],canvas);
 x.step();const t=x.samples[1];A.equal(t.raf0.kind,'previous');A.equal(t.raf0.draw,91);A.equal(t.visible,false);
 A(!x.doc.querySelector('.flash-monitor:not([hidden])'));
 await x.answer();x.step(10);A.equal(x.value,6);A.equal(x.api.info().retained,false);A.equal(x.api.info().visible,true);
 A.equal(first.dataset.revision,'7');A.equal(first.dataset.value,'6');A.equal(first.dataset.pending,undefined);
 A.equal(first.children[1].textContent,'快速预览');A(first.classList.contains('flash-monitor'));
 A.equal(t.attempts,2);A(t.same&&t.visible);A.equal(t.draw,6);A.equal(t.raf0.draw,91);
 A.equal(x.timers,0);A.equal(x.img.src,'proof');
 x.s.editing=false;x.api.release();A.equal(first.children[1].textContent,'AE 核对中');A(x.api.info().visible);
 x.api.clear();x.step(1800);A.equal(x.surface(),undefined);A.equal(x.api.info().ready,false);A(!x.img.hidden);
});
test('real reply before first rAF needs no extra frame, and a superseded result never paints over the newest request',async()=>{
 const q=await rig();q.move(100);await flush();await q.answer();q.step();A.equal(q.samples[0].raf0.kind,'current');
 A.equal(q.samples[0].attempts,1);q.move(85);await flush();q.move(80);q.move(79);q.step();
 A.equal(q.queue.length,1);A.equal(q.samples[1].raf0.kind,'superseded');A.equal(q.samples.at(-1).raf0.kind,'previous');
 A.equal(q.surface().dataset.value,'100');A.equal(q.surface().dataset.pending,'9');
 await q.answer();A.equal(q.count,1);A.equal(q.queue.length,1);A.equal(q.queue[0].value,79);
 await q.answer();q.step(9);A.equal(q.count,2);A.equal(q.value,79);A.equal(q.samples.at(-1).sequence,9);
 A.deepEqual(q.calls.map(g=>g[0]),[100,85,79]);q.close();
});
test('timeout never renews while moving and late current results can resume only on the same owner',async()=>{
 const q=await rig();await q.paint(90);q.move(80);await flush();q.step(45);q.move(60);q.step(34);
 A.equal(q.timers,1);A(q.api.info().retained);q.step(1);A(!q.api.info().retained);A(!q.surface());
 A(!q.img.hidden);A.equal(q.img.src,'proof');await q.answer();A(!q.surface());await q.answer();q.step();
 A.equal(q.value,60);A.equal(q.count,2);A(q.api.info().visible);q.close();
});
test('pending release, cancel, blur, page hide, unsupported reply and rejection remove the previous draft immediately',async()=>{
 for(const mode of ['release','clear','blur','hidden','pagehide','unsupported','reject']){
  const v=await rig();await v.paint(91);v.move(49);await flush();A(v.api.info().retained);
  if(mode==='release'){v.s.editing=false;v.api.release();}
  if(mode==='clear')v.api.clear();
  if(mode==='blur')v.w.emit('blur');
  if(mode==='pagehide')v.w.emit('pagehide');
  if(mode==='hidden'){v.doc.hidden=true;v.doc.emit('visibilitychange');}
  if(['unsupported','reject'].includes(mode))await v.answer(mode==='reject'?'reject':false);
  A(!v.surface(),mode);A.equal(v.timers,0);A(!v.api.info().visible&&!v.api.info().retained);
  if(v.queue.length)await v.answer();v.step(90);
  A.equal(v.count,1);A(!v.surface());A.equal(v.img.src,'proof');A(!v.img.hidden);v.close();
 }
});
test('identity, viewer, profile, geometry, field and proof changes stop previous pixels without committing an edit',async()=>{
 for(const change of [q=>q.s.projectKey='new',q=>q.s.bound.uid='different',q=>q.s.session='new',q=>q.s.bound.sig='moved',
  q=>q.s.frame++,q=>q.s.revision++,q=>q.s.bound.targetId++,q=>q.s.compId++,q=>q.s.bound.cue.peak++,
  q=>q.s.displayProfile.bpc=16,q=>q.s.busy=true,q=>q.s.locked=true,q=>q.s.editing=false,q=>q.s.uncertain=true,
  q=>q.img.src='other',q=>q.img.hidden=true,q=>q.doc.hidden=true,q=>q.nodes['page-adjust'].className='',
  q=>q.img.className='enlarged',q=>q.img.rect.left+=2,q=>q.surface().children[0].rect.width=0,
  q=>q.surface().children[0].covered=true,q=>q.surface().remove(),q=>q.nodes.proofNav.dataset.frame='156']){
  const v=await rig();await v.paint(90);v.move(80);await flush();A(v.api.info().retained);
  change(v);v.step();A(!v.surface(),String(change));A(!v.api.info().ready);await v.answer();
  A.equal(v.count,1);A.equal(v.timers,0);A(!v.surface());v.close();
 }
 for(const patch of [{flash:10},{lightColor:[.8,.7,.6,1]},{glow:5}]){
  const v=await rig();await v.paint(75);v.move(70,patch);await flush();A(!v.surface()&&!v.queue.length);v.close();
 }
});
test('legacy capture keeps the exact latest-only selector and supported CSS covers both presentations',async()=>{
 const x=await rig({recorder:false});await x.paint(91);await x.paint(6);
 A.equal(x.samples[1].attempts,2);A.equal(x.samples[1].draw,6);A.equal(x.samples[1].rev,x.samples[1].sequence);
 A.equal(x.samples[1].raf0,undefined);x.close();
 const css=snapshot('Dove/css/studio.css'),prior=snapshot('Dove/css/studio.css',false);
 for(const suffix of ['','[hidden]',' canvas',' span']){
  const marker='.flash-monitor'+suffix+' {',start=prior.indexOf(marker);
  A(start>=0);const body=prior.slice(start+marker.length,prior.indexOf('}',start));
  A(css.includes('.flash-retained'+suffix+' {'+body+'}'));
 }
});
test('candidate collection keeps first observation separate from the latest-only metrics and fails on stale identity',async()=>{
 const src=snapshot('qa/flash-draft-live.cjs'),i=src.indexOf('  const firstStates='),j=src.indexOf('  for(const h of seen)',i);
 A(i>0&&j>i);const code=src.slice(i,j)+'\nJSON.stringify({firstStates,baseAfterDraft});';
 const x=await rig(),y=await rig({version:false});for(const n of [90,68,54,4]){await x.paint(n);await y.paint(n);}
 const aggregate=inputs=>JSON.parse(vm.runInNewContext(code,{a:A,trace:{inputs},key:'master'},{timeout:300}));
 const a=aggregate(x.samples),b=aggregate(y.samples);
 A.deepEqual(a.firstStates,{previous:3,current:0,base:1,hidden:0,superseded:0,missing:0});A.equal(a.baseAfterDraft.length,0);
 A.equal(b.firstStates.base,4);A.equal(b.baseAfterDraft.length,3);
 for(const obj of [{kind:'collision'},{pending:7},{seq:8},{owned:false},{staleBadge:false},{aligned:false},{same:false},{field:'flash'}]){
  const copy=structuredClone(x.samples);Object.assign(copy[2].raf0,obj);A.throws(()=>aggregate(copy),String(JSON.stringify(obj)));
 }
 x.close();y.close();
});
// Run the original pinned monitor suite unmodified apart from a read-only,
// in-memory path redirection of its fixture. None of its tests launch IPC.
const legacy=path.resolve(__dirname,'../tests/flash-monitor.test.cjs'),load=createRequire(legacy);
const raw=fs.readFileSync(legacy);A.equal(crypto.createHash('sha256').update(raw).digest('hex'),'758c825648ca73d88abb5b2465f12a2317e33fc4875a4bdcde722ac147ac8fb9');
const prior=raw.toString('utf8'),decl="const fixture=fs.readFileSync(p.join(__dirname,'../Dove/js/flash-monitor.js'),'utf8');";
A.equal(prior.split(decl).length,2);
vm.compileFunction(prior.replace(decl,'const fixture=stagedFixture;'),['require','__dirname','stagedFixture'],{filename:legacy})(load,path.dirname(legacy),fixture(true));
