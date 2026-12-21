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

function savedFiles(e,job){
 const pairs=[...e.disk.files].filter(([k])=>k.startsWith(job.outDir+'/'));
 assert.ok(pairs.length>0);
 return ()=>assert.deepEqual(pairs.map(([k])=>e.disk.files.has(k)),pairs.map(()=>true),'a committed field has disappeared');
}
test('removing a layer retires AE objects without deleting disk media required for undo',()=>{
 const e=open(),{built,job}=subject(e,12),verify=savedFiles(e,job);
 ok(e.dispatch('remove',{compId:e.c.id,targetId:built.targetId}));
 verify();e.g.DoveBridge.tools.collectRetired();verify();
});
test('replacement preserves committed source media for a Save As sibling and for undo',()=>{
 const e=open(),{built,job}=subject(e,12),verify=savedFiles(e,job);
 const after=subject(e,16,2,built.targetId);
 assert.equal(after.built.params.durationFrames,16);verify();
 e.g.DoveBridge.tools.collectRetired();verify();
});
test('a stale graph registry cannot cause indirect deletion of media on the next edit',()=>{
 const e=open(),{built,job}=subject(e,12),verify=savedFiles(e,job);
 ok(e.dispatch('remove',{compId:e.c.id,targetId:built.targetId}));
 e.g.DoveRoto.releaseRetiredCache(job.dir);
 verify();
});
