'use strict';
const t=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const profiles=require('./chocolate-profile.cjs');
profiles.activate();
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs');
const readerFile=path.resolve(__dirname,'../Dove/js/card-reader.cjs');
const reader=require(readerFile),{partition,auditArchive}=require('./studio-partition.cjs');
const header='89504e470d0a1a0a0000000d49484452';
const modern=Buffer.from(header+'000006c0000001440802000000','hex');
const old=Buffer.from(header+'00000480000000d80802000000','hex');
function adapted(file){return fs.readFileSync(path.join(__dirname,'../Dove',file));}
function rewrite(s,change){
 const catalog=JSON.parse(s.media.get('js/card-previews.js').toString().split('Object.freeze(')[1].split(');\n')[0]);
 change(catalog);
 s.media.set('js/card-previews.js',require('./studio-atlas.cjs').catalogSource(catalog));
}
function staged(){
 const media=new Map(),entries=[];
 for(const c of d.cards){
  const name='img/studio/'+c.id+'.png';
  // Synthetic header sentinels exercise sealing logic, never decoded as assets.
  const bytes=Buffer.concat([modern,Buffer.from(d.sha(c.id))]);
  media.set(name,bytes);
  entries.push({...c,file:name,sha256:d.sha(bytes),captureContent:'fd152222',tag:'ch01',first:12,peak:18,background:c.id==='roto-cutout'?'checker':'black'});
 }
 media.set('js/card-previews.js',imp.scriptFor(entries));
 for(const page of ['index.html','camera.html'])media.set(page,imp.patchHTML(fs.readFileSync(path.join(__dirname,'../Dove',page))));
 for(const k of ['jsx/bootstrap.jsx','js/card-reader.cjs','js/studio.js','img/dove-mark.svg'])media.set(k,Buffer.from('sentinel'));
 return {media,entries,run(){return partition([...media.keys()].sort(),k=>media.get(k));}};
}
t('release partition excludes only 121 digest-pinned images from startup FNV',()=>{
 const s=staged(),p=s.run();a.equal(p.deferred.length,121);a.equal(p.startup.length,7);
 a.deepEqual([...p.startup,...p.deferred].sort(),[...s.media.keys()].sort());
 a(p.startup.includes('js/card-previews.js'));a(p.startup.includes('js/card-reader.cjs'));
});
t('pre-gallery release leaves original seal untouched',()=>{
 const list=['a.js','b.svg'];a.deepEqual(partition(list,()=>{throw Error('unexpected read');}),{startup:list,deferred:[]});
});
for(const [name,change] of Object.entries({
 'mixed historical render versions':s=>{s.entries[7].captureContent='aaaa0001';s.media.set('js/card-previews.js',imp.scriptFor(s.entries));},
 'missing image':s=>s.media.delete('img/studio/rgb.png'),
 'same size wrong image':s=>s.media.set('img/studio/rgb.png',s.media.get('img/studio/bright.png')),
 'unverified extra file':s=>s.media.set('img/studio/alternate.png',Buffer.alloc(25)),
 'missing reader':s=>s.media.delete('js/card-reader.cjs'),
 'missing camera link':s=>s.media.set('camera.html',imp.cleanHTML(s.media.get('camera.html'))),
 'unsealed manifest':s=>s.media.delete('js/card-previews.js'),
 'injected catalog':s=>s.media.set('js/card-previews.js',Buffer.concat([s.media.get('js/card-previews.js'),Buffer.from('window.DoveCardPreviews={};')])),
 'oversize file':s=>s.media.set('img/studio/rgb.png',Buffer.alloc(2097153)),
 'archived catalog in a current release':s=>rewrite(s,m=>{for(const c of Object.values(m)){delete c.sample;delete c.inputDigest;delete c.cell;}}),
 'wrong render batch':s=>rewrite(s,m=>m.rgb.captureBatch='b4'),
 'wrong card name':s=>rewrite(s,m=>m.rgb.name=m.bright.name),
 'missing cell size':s=>rewrite(s,m=>delete m.rgb.cell),
 'wrong sample':s=>rewrite(s,m=>m.rgb.sample='coupe-640'),
 'wrong layout':s=>rewrite(s,m=>m.rgb.cell=[192,108]),
 'wrong input digest':s=>rewrite(s,m=>m.rgb.inputDigest=profiles.archive.inputDigest),
 'legacy geometry with a matching SHA':s=>rewrite(s,m=>{
  const data=Buffer.concat([old,Buffer.from(d.sha('rgb'))]);s.media.set(m.rgb.file,data);m.rgb.sourceProof=d.sha(data);
 })
}))t('reject '+name,()=>{const s=staged();change(s);a.throws(()=>s.run());});
t('release reader accepts a 2 MiB modern header sentinel and rejects a larger input, a wrong digest and historical geometry',()=>{
 const bytes=Buffer.alloc(2*1024*1024);modern.copy(bytes);
 a.equal(reader.checked(bytes,d.sha(bytes)),bytes);
 const tooLarge=Buffer.concat([bytes,Buffer.of(0)]);
 a.throws(()=>reader.checked(tooLarge,d.sha(tooLarge)),/oversize/);
 a.throws(()=>reader.checked(bytes,d.sha('wrong')),/SHA/);
 old.copy(bytes);a.throws(()=>reader.checked(bytes,d.sha(bytes)),/geometry/);
});
t('the archive reader only returns a read-only summary and never a seal partition',()=>{
 const s=staged(),inspect=()=>auditArchive([...s.media.keys()].sort(),k=>s.media.get(k));
 a.throws(inspect);
 rewrite(s,m=>{
  // The legacy read-only manifest also contained the retired window styles.
  for(const id of ['pip','slit','portal'])m[id]={...m.rgb,name:id,file:'img/studio/'+id+'.png'};
  for(const [id,c]of Object.entries(m)){
   delete c.sample;delete c.cell;delete c.inputDigest;c.captureBatch='b4';
   const data=Buffer.concat([old,Buffer.from(d.sha(id))]);s.media.set(c.file,data);c.sourceProof=d.sha(data);
  }
 });
 a.deepEqual(inspect(),{readOnly:true,cards:124,sample:'coupe-640',content:'fd152222'});
 a.throws(()=>s.run(),/historical|121/);
 s.media.set('img/studio/rgb.png',s.media.get('img/studio/bright.png'));a.throws(inspect);
});
t('read API receives only plain IDs and a full release digest',async()=>{
 const bad=['..','..\\a','',null,undefined,'aa.png','c:\\x','/','/tmp/foo','CON','PRN','NUL','x.txt','COM3','a'.repeat(65),'b\0evil'];
 for(const value of bad){a(!reader.valid(value));await a.rejects(reader.read(value,d.sha('a')),/bad catalog/);}
 a(d.cards.every(c=>reader.valid(c.id)));
 await a.rejects(reader.read('bright','x'),/bad catalog/);
 await a.rejects(reader.read('bright',{}),/bad catalog/);
});
t('only failed cards opt into a permanent illustration badge',()=>{
 const newCss=adapted('css/studio.css');
 a.match(newCss.toString(),/data-sheet-error/);a.match(newCss.toString(),/is-current:not\(\.is-busy\)::before \{left:28px\}/);
});
t('browser adaptation is syntax-valid, scoped, and refuses drift',()=>{
 const next=adapted('js/studio.js').toString('utf8');new vm.Script(next);a.match(next,/reader\.read\(v\.preset\.id,m\.sha\)/);
 a(!next.includes('image.src = m.file'));a.match(next,/run\.bitmap\.close\(\)/);
 a(!next.includes('evalScript('));a.match(next,/dataset\.sheetError/);
});
if(process.env.DOVE_STUDIO_IMPORT_REPLAY==='hist1')t('historical 124 real sheets read independently. Matching dimensions under a different ID fail before decode',async()=>{
 const root=d.child(path.dirname(d.base),['atlas-review','imports','ae501','hist1']);
 const trace=d.read(path.join(root,'trace.json'));a(trace.review);a.equal(trace.cards.length,124);
 const file=path.resolve(__dirname,'../.fast/studio-integrity/card-reader.cjs');
 a.equal(d.sha(fs.readFileSync(file)),'24adccbba3035e6fca0b47abf4b2c7654ca120dd222d6683161698647dfd6dcb');
 const box={Buffer,require,module:{exports:{}},__dirname:path.join(root,'review','js')};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),box,{filename:file,timeout:500});
 const live=box.module.exports,first=trace.cards[0],second=trace.cards[1];
 await a.rejects(live.read(first.id,second.sha256),/wrong SHA/);
 const files=new Set();
 for(const c of trace.cards){
  const buf=await live.read(c.id,c.sha256);a.equal(buf.length,c.bytes);a.equal(d.sha(buf),c.sha256);files.add(c.sha256);
 }
 a.equal(files.size,124);await a.rejects(live.read('unavailable',first.sha256));
});
if(process.env.DOVE_CHOCOLATE_IMPORT_REPLAY)t('the product reader verifies every real chocolate sheet and rejects a same-size ID swap',async()=>{
 const tag=process.env.DOVE_CHOCOLATE_IMPORT_REPLAY;a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
 const root=d.child(d.reviewRoot,['atlas-review','imports','ae501',tag]);
 const trace=d.read(path.join(root,'trace.json'));imp.protectReview(trace);a.equal(trace.review,false);
 const box={Buffer,require,module:{exports:{}},__dirname:path.join(root,'review','js')};
 vm.runInNewContext(fs.readFileSync(readerFile,'utf8'),box,{filename:readerFile,timeout:500});
 const live=box.module.exports,[first,second]=trace.cards;
 await a.rejects(live.read(first.id,second.sha256),/wrong SHA/);
 for(const c of trace.cards){
  const data=await live.read(c.id,c.sha256);a.equal(data.length,c.bytes);
  imp.validateCells(c,require('../Dove/js/png.js').decode(data));
 }
});
