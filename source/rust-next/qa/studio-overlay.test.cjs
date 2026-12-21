'use strict';
const t=require('node:test'),a=require('node:assert/strict');
const o=require('./studio-overlay.cjs'),imp=require('./studio-import.cjs'),d=require('./studio-assets.cjs');
const {sha}=d,content='badeca11';
function fixture(){
 const source=new Map([['a.txt',Buffer.from('abc')]]),overlay=new Map(),linked={};
 for(const [page,nl] of [['index.html','\r\n'],['camera.html','\n']]){
  const original=Buffer.from('<div>德芙</div>'+nl+'  <script src="js/studio.js" defer></script>'+nl);
  source.set(page,original);
  const patched=imp.patchHTML(original);overlay.set(page,patched);linked[page]=sha(patched);
 }
 const cards=d.cards.map(({id,name})=>{
  const file='img/studio/'+id+'.png',buf=Buffer.from('sentinel'+id);
  overlay.set(file,buf);
  return {id,name,file,bytes:buf.length,sha256:sha(buf),captureContent:content,tag:'fixture',first:12,peak:18};
 });
 const script=imp.scriptFor(cards);overlay.set('js/card-previews.js',script);
 const r={schema:'dove-studio-import-v1',source:d.inputDigest,run:'ae501',review:false,eligible:true,linked,
  script:sha(script),cards,core:sha('demo'),sources:[{content,diff:[]}],batches:[{content,checked:121,originReviewOnly:false}]};
 return {source,overlay,r,run(){return o.plan(this.source,this.overlay,this.r,content,sha('demo'));}};
}
t('all 121 new assets and manifest added, both pages restored exactly including line endings',()=>{
 const f=fixture(),original=o.hashes(f.source),p=f.run();a.deepEqual(o.hashes(f.source),original);
 a.deepEqual(p.before,original);a.equal(p.candidate.size,125);a.deepEqual(o.hashes(p.candidate),p.after);
 a.deepEqual(Object.keys(original).filter(k=>p.before[k]!==p.after[k]),['camera.html','index.html']);
});
for(const [label,mutate] of Object.entries({
 'historical review':f=>{f.r.review=true;f.r.eligible=false;},
 'stale render':f=>{f.r.sources[0].content='00000000';},
 'older shot in group':f=>{f.r.cards[18].captureContent='00000000';},
 'non-frozen inputs':f=>f.r.sources[0].diff.push('a'),
 'partial legacy asset':f=>f.source.set('img/studio/x.png',Buffer.from('1')),
 'extra code':f=>f.overlay.set('js/external.js',Buffer.from('a')),
 'missing selected image':f=>f.overlay.delete(f.r.cards[3].file),
 'source changed':f=>{f.r.core=sha('other');},
 'mixed source batches':f=>{f.r.batches[0].originReviewOnly=true;},
 'one byte image change':f=>{f.overlay.get(f.r.cards[55].file)[2]^=1;},
 'unexpected name':f=>{f.r.cards[44].name='wrong';},
 'already integrated source':f=>f.source.set('camera.html',f.overlay.get('camera.html')),
 'script after studio':f=>f.overlay.set('index.html',Buffer.concat([f.source.get('index.html'),Buffer.from('<script src="js/card-previews.js" defer></script>')])),
 'manifest injection':f=>{f.overlay.get('js/card-previews.js')[10]^=1;},
 'different page after import':f=>f.source.set('index.html',Buffer.concat([f.source.get('index.html'),Buffer.from(' ')]))
}))t('reject '+label,()=>{const f=fixture();mutate(f);a.throws(()=>f.run());});
t('unsafe names rejected before any mkdir',()=>{
 for(const k of ['a/../b','/x','d:\\x','bin/.hidden','a::b','x/COM1.png','con','nul','../','a//b','*.txt'])a.throws(()=>o.safe(k));
});
t('disk snapshot is identical to canonical import view',()=>{a.deepEqual(o.hashes(o.tree(require('node:path').resolve(__dirname,'../Dove'))),imp.snapshot().files);});
