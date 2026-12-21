'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {edit}=require('./host-harness.cjs');
function ok(q){assert.equal(q.ok,true,q.code+' '+q.error);return q.data}
function subject(e,n,style=2,targetId=undefined,extra={}) {
 const compId=e.c.id,params={style,...extra},preset={id:'roto-'+style,name:'Subject'};
 const got=ok(e.dispatch('rotoCapture',{compId,frames:n,targetId,params}));e.flushFrames();
 const j=ok(e.dispatch('rotoPrepare',{compId,params,capture:got.job.id}));e.flushFrames();
 for(const f of e.FIELDS)e.writeFile(j.outDir+'/'+f,'\x89PNG'+JSON.stringify({field:f,size:j.size})+' '.repeat(64)+'IENDxxxx');
 const built=ok(e.dispatch('rotoBuild',{compId,job:j.job,params,preset}));
 return {got,job:j,built,host:e.c._layers.find(l=>l.id===built.targetId)};
}
function open(){const e=edit();e.c.time=2;return e}
const read=(e,targetId)=>ok(e.dispatch('read',{compId:e.c.id,targetId}));
const update=(e,b,p)=>e.dispatch('update',{targetId:b.targetId,compId:b.compId,params:p,expectSig:b.sig});
for(const [style,n] of [[0,6],[1,9],[2,12],[3,25]])test('Roto '+style+' retains the actual '+n+' captured frames through feather and recompute',()=>{
 const e=open(),{built,host,job}=subject(e,n,style);
 assert.equal(job.frames,n);assert.equal(built.roto.frames,n);
 assert.equal(Math.round((built.window[1]-built.window[0])/e.c.frameDuration)+1,n);
 assert.equal(built.params.durationFrames,n);assert.equal(e.g.DoveRoto.metadata(host).params.durationFrames,n);
 const before=read(e,built.targetId);assert.equal(before.params.durationFrames,n);
 const after=ok(update(e,before,{feather:53}));
 assert.equal(after.params.durationFrames,n);assert.equal(after.params.feather,53);assert.equal(after.params.style,style);
 assert.deepEqual(after.window,before.window);
 const again=subject(e,undefined,style,after.targetId,{...after.params,durationFrames:n+1});
 assert.equal(again.job.frames,n+1);assert.equal(again.built.params.durationFrames,n+1);
 assert.equal(again.built.roto.frames,n+1);assert.equal(again.built.params.feather,53);
});
test('old inconsistent duration is corrected on read, without writing a user layer',()=>{
 const e=open(),{built,host}=subject(e,12,3),saved=host.comment;
 const k=saved.indexOf('|'),m=JSON.parse(saved.slice(k+1));m.params.durationFrames=20;
 const dirty=host.comment=saved.slice(0,k+1)+JSON.stringify(m);
 const corrected=read(e,built.targetId);
 assert.equal(corrected.params.durationFrames,12);assert.equal(corrected.roto.frames,12);assert.equal(host.comment,dirty);
 const fx=ok(update(e,corrected,{...corrected.params,feather:21}));
 assert.equal(fx.params.feather,21);assert.equal(e.g.DoveRoto.metadata(host).params.durationFrames,12);
});
test('an ordinary slider update cannot pretend to resize an existing mask',()=>{
 const e=open(),{built,host}=subject(e,12),before=host.comment;
 const bad=update(e,built,{...built.params,durationFrames:18,glow:86});
 assert.equal(bad.code,'ROTO_RECAPTURE_REQUIRED');assert.equal(host.comment,before);
 assert.equal(read(e,built.targetId).params.durationFrames,12);
});
test('invalid nested resize cannot start a capture and create a partial job',()=>{
 const e=open(),{built}=subject(e,12);const count=e.disk.writes;
 for(const n of [0,-1,4,5,12.5,121,'25']){
  const got=e.dispatch('rotoCapture',{compId:e.c.id,targetId:built.targetId,params:{...built.params,durationFrames:n}});
  assert.equal(got.code,'TIMING_INVALID',String(n));assert.equal(e.disk.writes,count);
 }
});
async function panelCase() {
 const mode={fail:false,requests:[]};
 const p=require('./cep-harness.cjs').panel({live:true,time:2,select:null,storage:{'dove.settings.next':JSON.stringify({frames:12,framesAuto:false})},
  node(file,e){
   if(file.endsWith('/js/roto-runner.js'))return {
     log:()=>null,awaitFrames:async()=>true,
     async run({job}){
       e.flushFrames();mode.requests.push(job.frames);
       if(mode.fail)throw Object.assign(Error('cancel during masks'),{code:'CANCELLED'});
       for(const f of e.FIELDS)e.writeFile(job.outDir+'/'+f,'\x89PNG'+JSON.stringify({field:f,size:job.size})+' '.repeat(64)+'IENDxxxx');
       return {seg:{backend:'deterministic-test-boundary'}};
     }
   };
  }
 });
 await p.settle();p.card('roto-2').click();await p.settle();await p.settle();
 const find=(el,key)=>el.attributes['data-param']===key?el:el.children.map(n=>find(n,key)).find(Boolean);
 const row=key=>find(p.document.getElementById('groups'),key);
 const field=()=>row('durationFrames').children[1],range=()=>row('durationFrames').children[2];
 const put=async(v,esc=false)=>{field().focus();field().value=String(v);field().emit('keydown',{key:esc?'Escape':'Enter'});await p.settle();await p.settle();};
 const calls=()=>p.calls.filter(c=>['update','rotoCapture','rotoPrepare','rotoBuild','rotoCancel'].includes(c.action)).map(c=>c.action);
 assert.ok(row('durationFrames'),JSON.stringify(p.calls.map(c=>c.action))+' '+p.document.getElementById('errorBar')?.textContent);
 assert.equal(+range().value,12);p.calls.length=0;
 return {p,mode,row,range,field,put,calls};
}
test('Roto numeric, drag and reset each request exactly one set of masks without a stale update',async()=>{
 const {p,mode,range,put,calls,row}=await panelCase();
 const rebuild=['rotoCapture','rotoPrepare','rotoBuild'];
 await put(33,true);assert.deepEqual(calls(),[]);
 await put(16);assert.deepEqual(calls(),rebuild);assert.equal(+range().value,16);
 p.calls.length=0;
 for(const n of [21,26,30,22,14]){range().value=String(n);range().emit('input');await p.settle();}
 assert.deepEqual(calls(),[]);range().emit('change');await p.settle();await p.settle();
 assert.deepEqual(calls(),rebuild);assert.equal(+range().value,14);
 p.calls.length=0;range().emit('dblclick');await p.settle();await p.settle();
 assert.deepEqual(calls(),rebuild);assert.equal(+range().value,20);assert.deepEqual(mode.requests,[12,16,14,20]);
 p.calls.length=0;
 const f=row('feather').children[1];f.focus();f.value='56';f.blur();await p.settle();
 assert.deepEqual(calls(),['update']);assert.equal(+range().value,20);
});
test('cancel a Roto resize and keep the previous frame count, then accept the next edit',async()=>{
 const {p,mode,range,put,calls}=await panelCase();mode.fail=true;const layers=p.host.c.numLayers;
 await put(15);assert.deepEqual(calls(),['rotoCapture','rotoPrepare','rotoCancel']);assert.equal(+range().value,12);
 assert.equal(p.host.c.numLayers,layers);
 mode.fail=false;p.calls.length=0;await put(18);assert.deepEqual(calls(),['rotoCapture','rotoPrepare','rotoBuild']);assert.equal(+range().value,18);
});
