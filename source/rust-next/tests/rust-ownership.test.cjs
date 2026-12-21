'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {edit}=require('./host-harness.cjs');
function ok(v){a.equal(v.ok,true,v.code+' '+v.error);return v.data;}
function make(saved=true){const e=edit();e.c.time=2;e.g.DoveCamera.jobs={};if(saved)e.project.file=new e.File('/virtual/中文版 2.aep');return e;}
const prep=e=>ok(e.dispatch('rotoCapture',{compId:e.c.id,frames:12,params:{style:2}})).job;
const cancel=(e,j)=>ok(e.dispatch('cancel',{job:j.id}));
const review=e=>ok(e.dispatch('clean',{dryRun:true}));
const commit=(e,r)=>e.dispatch('clean',{dryRun:false,confirm:r.confirm});
const frames=(e,j)=>[...e.disk.files.keys()].filter(f=>f.startsWith(j.dir+'/')&&f.endsWith('.png'));
test('explicitly cancelled isolated 12-frame draft is released only after complete output',()=>{
 const e=make(),j=prep(e);a.equal(frames(e,j).length,12);cancel(e,j);a.equal(frames(e,j).length,0);a(!e.disk.dirs.has(j.dir));
});
test('in-flight cancellation drains, review changes no file, one matching confirmation reclaims only this draft',()=>{
 const e=make();e.disk.async=true;const j=prep(e);a.equal(cancel(e,j).owed.frames,12);a.equal(e.dispatch('clean',{dryRun:true}).code,'CLEAN_PENDING');
 e.flushFrames();const r=review(e);a.equal(r.folders,1);a.equal(r.files,12);a.equal(frames(e,j).length,12);
 a.equal(ok(commit(e,r)).folders,1);a(!e.disk.dirs.has(j.dir));a.equal(commit(e,r).code,'CLEAN_CHANGED');
});
test('unknown and abandoned capture requests retain their files',()=>{
 const e=make(),j=prep(e);a.equal(e.g.DoveCapture.cancelAll(),1);a.equal(frames(e,j).length,12);const v=review(e);a.equal(v.kept,1);ok(commit(e,v));a.equal(frames(e,j).length,12);
});
test('committed files and other projects are protected even when usedIn is empty and names look like cache',()=>{
 const e=make(),j=prep(e);const c=e.g.DoveCapture;c.done(j.id);
 const root=c.root().path,other=root+'/Dove_abc123';
 e.writeFile(other+'/f_000040.png','foreign');e.writeFile(other+'/analysis/mask/mask_000042.png','foreign mask');e.writeFile('/virtual/backup.aep','other');
 const before=[...e.disk.files];a.equal(c.dropDir(j.dir),false);a.equal(c.dropDir(other),false);
 const r=review(e);a.equal(r.folders,0);a.equal(r.kept,2);a.equal(r.others.count,1);ok(commit(e,r));a.deepEqual([...e.disk.files],before);
});
for(const what of ['unknown','analysis','ticket','missing','extra-frame','sibling','proxy','old-layer','project'])test('clean protects '+what,()=>{
 const e=make();e.disk.async=true;const j=prep(e);cancel(e,j);e.flushFrames();const review0=review(e),list=frames(e,j);
 if(what==='unknown')e.writeFile(j.dir+'/mine.png','keep');
 if(what==='analysis')e.writeFile(j.dir+'/analysis/manifest.json','{}');
 if(what==='ticket')e.writeFile(j.dir+'/.dove-capture','unverified');
 if(what==='missing')e.disk.files.delete(list[0]);
 if(what==='extra-frame')e.writeFile(j.dir+'/f_999999.png','late');
 if(what==='sibling'||what==='proxy'){
   const it=e.items.find(t=>t instanceof e.FootageItem);
   if(what==='proxy'){it.useProxy=true;it.proxySource={file:new e.File(list[0])};}else it.file=new e.File(list[0]);
 }
 if(what==='old-layer'){const l=e.c.layer(1);l.comment='DOVE_NATIVE_V32|{}';a.equal(ok(commit(e,review0)).items,0);a.equal(e.c.layer(1),l);return;}
 if(what==='project')e.project.file=new e.File('/virtual/另存为.aep');
 const disk=[...e.disk.files];a.equal(commit(e,review0).code,'CLEAN_CHANGED');const r=review(e);a.equal(r.folders,0);ok(commit(e,r));a.deepEqual([...e.disk.files],disk);
});
test('unsaved and cancelled drafts never authorize shared documents directory deletion',()=>{
 const e=make(false),j=prep(e);cancel(e,j);a.equal(frames(e,j).length,12);const r=review(e);a.equal(r.saved,false);a.equal(r.folders,0);ok(commit(e,r));a.equal(frames(e,j).length,12);
});
test('one stale document confirmation cannot authorize an additional lease',()=>{
 const e=make();e.disk.async=true;const j=prep(e);cancel(e,j);e.flushFrames();let plan=review(e);
 const k=prep(e);cancel(e,k);e.flushFrames();a.equal(commit(e,plan).code,'CLEAN_CHANGED');a.equal(frames(e,k).length,12);a.equal(frames(e,j).length,12);
});
