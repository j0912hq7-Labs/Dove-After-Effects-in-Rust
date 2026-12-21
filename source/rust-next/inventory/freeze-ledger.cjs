'use strict';
// Cross-check the catalog against one sealed CEP build and its independent
// Windows captures. Does not contact AE or look up the current user profile.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict');
const {out,rel,read,sha,root}=require('./legacy-data.cjs');
const captures=require('./capture-proof.cjs'),links=require('./receipt-links.cjs');
const {makeLedger,output,render}=require('./ledger.cjs');
const policy=require('./catalog-policy.cjs'),archive=require('./archive-ledger.cjs');
const home=p.dirname(out),ev=p.join(home,'ae501'),load=f=>JSON.parse(read(f));
const hash=/^[0-9a-f]{64}$/,id=/^[0-9a-f]{8}$/;
function freeze(release){
 a.match(release,id);
 const match=fs.readdirSync(ev).filter(n=>/^hot-\d+$/.test(n)).filter(n=>{
  const f=p.join(ev,n,'frozen.json');return fs.existsSync(f)&&load(f).content===release;
 });
 a.equal(match.length,1,'ambiguous content record');
 const f=p.join(ev,match[0],'frozen.json'),data=load(f);
 a.equal(data.build,'com.local.dove.rust/3.4.0');
 return {slot:match[0],file:rel(f),sha256:sha(f),snap:data.snap};
}
function cover(c,check){
 const index=c.cover===undefined?c.peak-c.first:c.cover;
 a(Number.isSafeInteger(index)&&index>=0&&index<12,'invalid poster '+c.id);
 a.equal(c.last,c.first+11);a(Number.isSafeInteger(c.peak)&&c.peak>=c.first&&c.peak<=c.last);
 if(check)a.equal(check(c),index,'different cover policy '+c.id);
 a.equal(c.frames.length,12);
 for(const [n,f] of c.frames.entries()){a.equal(f.i,c.first+n);a.match(f.native,hash);}
 return index;
}
function verifyChocolate(trace,r,tag,pack,src,snap,im){
 const d=captures.bind(tag),dir=p.dirname(trace),fileIndex=p.join(dir,'files.json'),manifest=load(fileIndex);
 const choice=require('../qa/chocolate-cover.cjs');
 const verify=(key,expected)=>{
  a.match(key,/^[\w./-]+$/);a(!key.split('/').some(n=>n==='..'||!n));a.match(manifest[key],hash);
  const f=p.join(dir,key);a.equal(captures.fixed(f).sha256,manifest[key],key);
  if(expected!==undefined)a.equal(manifest[key],expected,key);
  return f;
 };
 verify('trace.json');a.equal(r.source,d.inputDigest);a.equal(r.run,'ae501');
 a.equal(r.batches.length,1);const [batch]=r.batches;
 a.equal(batch.identity,pack);a.equal(batch.content,src.content);a.deepEqual(batch.tags,[tag]);
 a.equal(batch.originReviewOnly,false);a.equal(batch.checked,policy.active);policy.checkCapture(r.cards);
 const atlas=d.child(d.reviewRoot,['atlas-review','ae501','pending','studio-atlas',src.content,tag,pack]);
 const raw=p.join(atlas,'audit.json'),ctxFile=p.join(d.locations({proof:ev,run:'ae501',content:src.content},tag,false),'context.json');
 const origin=verify('origins/'+pack+'.json',batch.audit);
 a.equal(batch.audit,captures.fixed(raw).sha256);a.equal(sha(origin),sha(raw));
 const proof=load(raw);captures.header(proof,load(ctxFile),src.content,tag,pack,policy.active);
 require('../qa/chocolate-audit.cjs').verifyRecord(r,proof);
 a.equal(r.raw,proof.rawRGB);a.deepEqual(batch.tools,proof.tools);a.equal(batch.sourceScript,proof.script);
 a.equal(r.tools.importer,sha(p.join(__dirname,'../qa/studio-import.cjs')));
 a.equal(r.tools.assets,sha(p.join(__dirname,'../qa/studio-assets.cjs')));
 a.equal(r.sources[0].engine,src.snap['wasm/engine.wasm']);a.equal(r.sources[0].vision,src.snap['wasm/vision.wasm']);
 const allowed=file=>file==='jsx/bootstrap.jsx'||file==='js/card-previews.js'||['index.html','camera.html'].includes(file)||/^img\/studio\/[\w-]+\.png$/.test(file);
 for(const file of new Set([...Object.keys(snap.files),...Object.keys(src.snap)])){
  if(!allowed(file))a.equal(snap.files[file],src.snap[file],'capture engine drift '+file);
 }
 const script=im.scriptFor(r.cards);
 a.equal(d.sha(script),r.script);
 verify('overlay/Dove/js/card-previews.js',r.script);
 const vm=require('node:vm'),sandbox={window:{}};
 vm.runInNewContext(script.toString(),sandbox,{timeout:2000,contextCodeGeneration:{strings:false,wasm:false}});
 const index=JSON.parse(JSON.stringify(sandbox.window.DoveCardPreviews));
 a.deepEqual(Object.keys(index).sort(),r.cards.map(c=>c.id).sort());
 const expected=new Set(['trace.json','review/index.html','origins/'+pack+'.json','overlay/Dove/js/card-previews.js']);
 verify('review/index.html');
 for(const page of ['index.html','camera.html']){
  const f='overlay/Dove/'+page;expected.add(f);verify(f,r.linked[page]);a.equal(snap.files[page],r.linked[page]);
 }
 for(const c of r.cards){
  const v=index[c.id];a.equal(v.poster,cover(c,choice.check));
  a.equal(v.source,'ae');a.equal(v.name,c.name);a.equal(v.captureContent,src.content);a.equal(v.captureBatch,tag);
  a.equal(v.sourceProof,c.sha256);a.equal(v.file,c.file);a.equal(v.sample,d.profile.sample);
  a.equal(v.inputDigest,d.inputDigest);a.deepEqual(v.cell,d.profile.cell);
  a.equal(v.frames,12);a.equal(v.fps,30);a.equal(v.columns,6);a.equal(c.superseded,null);
  for(const [key,h]of [['review/'+c.file,c.sha256],['overlay/Dove/'+c.file,c.sha256],['review/'+c.reference,c.referenceSha256]]){
   expected.add(key);verify(key,h);
  }
 }
 a.deepEqual(Object.keys(manifest).sort(),[...expected].sort());
 a.deepEqual(Object.keys(snap.files).filter(k=>k.startsWith('img/studio/')).sort(),r.cards.map(c=>c.file).sort());
 a.equal(new Set(r.cards.map(c=>c.sha256)).size,policy.active);
 const sourceManifest=p.join(d.base,'manifest.json');
 a.equal(captures.fixed(sourceManifest).sha256,d.inputDigest);
 return {sample:d.profile.sample,inputDigest:d.inputDigest,layout:r.layout,rawRGB:r.raw,sourceManifest:rel(sourceManifest),
  atlas:rel(raw),atlasSha256:batch.audit,verified:rel(p.join(atlas,'verified.json')),verifiedSha256:sha(p.join(atlas,'verified.json')),
  imported:rel(fileIndex),importedSha256:captures.fixed(fileIndex).sha256,context:rel(ctxFile),contextSha256:captures.fixed(ctxFile).sha256,
  scriptSha256:r.script,posterOverrides:r.cards.filter(c=>c.cover!==undefined&&c.cover!==c.peak-c.first).length};
}
function captureIdentity(source,slot,tag,asset){
 // Prevent the first reduced library's label and hot-load ID being mixed
 // with an earlier recording, without assigning any not-yet-produced digest.
 if(source==='bba07add'||slot==='hot-39'||tag==='ch04'||asset==='cocoa4'){
  a.deepEqual([source,slot,tag,asset],['bba07add','hot-39','ch04','cocoa4'],'mismatched capture identity');
 }
}
function run(release,tag,pack,digest,asset,action='verify',...rest){
 a.equal(rest.length,0);a.match(release,id);a.match(tag,/^(?:b[3-9]\d*|ch\d{2,3})$/);
 a.match(pack,/^[\da-f]{16}$/);a.match(digest,hash);a.match(asset,/^[a-z][a-z0-9-]{0,17}$/);
 a(['build','verify','dry'].includes(action));
 if(Object.hasOwn(archive.known,release)){
  a(['dry','verify'].includes(action),'historical releases are read-only');
  const result=archive.replay(release,{args:[tag,pack,digest,asset]});console.log(JSON.stringify(result));return result;
 }
 a(captures.chocolate(tag),'new releases require the active chocolate catalog');
 const disk=captures.bind(tag),im=require('../qa/studio-import.cjs');
 const snap=im.snapshot(),header=freeze(release);a.deepEqual(snap.files,header.snap,'unfrozen changes');
 const trace=p.join(disk.reviewRoot,'atlas-review','imports','ae501',asset,'trace.json');
 const r=load(trace);im.protectReview(r);a.equal(r.eligible,true);a.equal(r.review,false);
 a.equal(r.core,snap.identity);a.equal(r.sources.length,1);a.equal(r.cards.length,policy.active);policy.checkCapture(r.cards);
 const source=r.sources[0].content,src={...freeze(source),content:source};
 captureIdentity(source,src.slot,tag,asset);
 a.equal(src.sha256,r.sources[0].seal);a.equal(src.slot,r.sources[0].slot);
 const crypto=require('node:crypto'),sum=b=>crypto.createHash('sha256').update(b).digest('hex');
 a.equal(snap.files['js/card-previews.js'],sum(im.scriptFor(r.cards)));
 const extra=disk.chocolate?verifyChocolate(trace,r,tag,pack,src,snap,im):{};
 const batch=links.studio([src.slot,source,tag,pack,policy.active,digest],true);
 const full=makeLedger(batch,{chocolate:disk.chocolate,origin:{source,tag,slot:src.slot,pack,digest}}),routes=new Map(full.routeList.map(c=>[c.id,c]));
 a.equal(routes.size,policy.active);a.equal(batch.length,routes.size);
 a.equal(full.routeList.length,policy.active);a.deepEqual(batch.map(c=>c.id),r.cards.map(c=>c.id));
 full.routeList=r.cards.map(c=>{const row=routes.get(c.id);a(row);a.equal(row.name,c.name);return row;});
 for(const c of r.cards){
  const item=routes.get(c.id),row=batch.find(t=>t.id===c.id);
  a(item&&row);a.equal(c.captureContent,source);a.equal(c.tag,tag);
  a.equal(snap.files[c.file],c.sha256);a.equal(c.uid,row.uid);a.equal(c.frames.length,12);
  const index=c.peak-c.first;a(index>=0&&index<12);
  const frame=p.join(p.dirname(p.join(root,row.caseProof)),'frame-'+String(c.peak).padStart(4,'0')+'.png');
  a.equal(sha(frame),c.frames[index].native);
  item.capture={content:source,round:tag,frame:rel(frame),caseProof:row.caseProof,proof:row.proof,
   uid:c.uid,result:row.result,sheet:c.file,sheetSha256:c.sha256,peakSha256:c.frames[index].native};
  if(disk.chocolate){
   const poster=cover(c),no=c.first+poster,posterFrame=p.join(p.dirname(frame),'frame-'+String(no).padStart(4,'0')+'.png');
   a.equal(captures.fixed(posterFrame).sha256,c.frames[poster].native);
   Object.assign(item.capture,{first:c.first,last:c.last,peak:c.peak,cover:poster,posterFrame:no,poster:rel(posterFrame),
    posterSha256:c.frames[poster].native,sheetProof:rel(p.join(p.dirname(trace),'overlay','Dove',c.file)),
    reference:rel(p.join(p.dirname(trace),'review',c.reference)),referenceSha256:c.referenceSha256,
    receiptSha256:row.caseSha256,qualitySha256:digest,atlas:row.cross,atlasSha256:row.crossSha256});
  }
 }
 a(full.routeList.every(x=>x.capture));a.equal(new Set(r.cards.map(c=>c.file)).size,policy.active);
 full.edition={release,freeze:header.file,freezeSha256:header.sha256,trace:rel(trace),traceSha256:sha(trace),source,tag,pack,digest,asset,
  count:policy.active,frames:policy.active*12,retained:policy.ids.length,captureSlot:src.slot,...extra};
 const destination=p.join(out,'冻结-'+release);
 if(action==='dry'){
  const files=render(full,destination);
  console.log(JSON.stringify({...full.edition,outputFiles:Object.keys(files).length,readOnly:true}));return;
 }
 if(action==='build'){a(!fs.existsSync(destination),'edition exists, use verify');fs.mkdirSync(destination);}
 a(fs.lstatSync(destination).isDirectory()&&!fs.lstatSync(destination).isSymbolicLink());
 output(full,action==='verify',destination);
}
if(require.main===module)run(...process.argv.slice(2));
module.exports={freeze,cover,captureIdentity,verifyChocolate,run};
