'use strict';
// Pre-seal selection only. Never reads arbitrary JS, executes generated code or updates the product.
// Supply the unmodified sorted release keys and a trusted root-relative Buffer reader.
const a=require('assert').strict;
const reader=require('../Dove/js/card-reader.cjs');
const profiles=require('./chocolate-profile.cjs');
function geometry(bytes,modern){
 const cell=modern?profiles.chocolate.cell:profiles.archive.cell;
 a(Buffer.isBuffer(bytes)&&bytes.length>=45&&bytes.length<=(modern?2:1)*1024*1024,'unexpected sheet size');
 a.equal(bytes.subarray(0,16).toString('hex'),'89504e470d0a1a0a0000000d49484452','bad PNG header');
 a.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[cell[0]*6,cell[1]*2],'wrong sample dimensions');
 a.equal(bytes.subarray(24,29).toString('hex'),'0802000000','expected non-interlaced RGB8');
}
function scan(keys,get,archiveOnly){
 const count=archiveOnly?124:121,manifest='js/card-previews.js';
 const paths=keys.filter(k=>/^img\/studio\//i.test(k));
 if(!paths.length&&!keys.includes(manifest)){
  a(!archiveOnly,'not a historical gallery');
  return {startup:keys.slice(),deferred:[]};
 }
 a(keys.includes(manifest),'missing sealed manifest');
 a.equal(paths.length,count);a.equal(new Set(paths.map(x=>x.toLowerCase())).size,count);
 const generated=get(manifest).toString('utf8');
 const pattern=/^\(function\(w\)\{\n  "use strict";\n  w\.DoveCardPreviews=Object\.freeze\((\{[\s\S]*\})\);\n  if\(w\.dispatchEvent&&w\.Event\)w\.dispatchEvent\(new w\.Event\("dove-card-previews"\)\);\n\}\)\(window\);\n$/;
 const match=pattern.exec(generated);a(match,'manifest must use the canonical generator');
 const map=JSON.parse(match[1]);a.equal(JSON.stringify(map,null,2),match[1]);
 a.equal(Object.keys(map).length,count);
 const digest=new Set(),versions=new Set(),expected=new Set();
 const modern=Object.values(map).some(m=>['sample','cell','inputDigest'].some(k=>Object.hasOwn(m,k)));
 if(archiveOnly)a(!modern,'a modern sample cannot use the historical reader');
 else a(modern,'historical gallery is read-only');
 if(modern){
  a.deepEqual(Object.entries(map).map(([id,v])=>[id,v.name]),require('./studio-assets.cjs').cards.map(c=>[c.id,c.name]),'noncanonical card catalog');
 }
 for(const [id,m] of Object.entries(map)){
  a(reader.valid(id));a.equal(m.file,'img/studio/'+id+'.png');
  a.equal(m.frames,12);a.equal(m.columns,6);a.equal(m.fps,30);a.equal(m.source,'ae');a(typeof m.name==='string'&&m.name.length);
  a(Number.isInteger(m.poster)&&m.poster>=0&&m.poster<m.frames);
  a.equal(m.background,id==='roto-cutout'?'checker':undefined);
  a.match(m.captureContent,/^[a-f0-9]{8}$/);a.match(m.captureBatch,/^[a-z][a-z0-9-]{0,17}$/);
  a.match(m.sourceProof,/^[a-f0-9]{64}$/);
  if(modern){
   a.equal(m.sample,profiles.chocolate.sample);a.deepEqual(m.cell,profiles.chocolate.cell);
   a.equal(m.inputDigest,profiles.pinned(),'wrong input sequence');profiles.checkTag(m.captureBatch);
  }else a(!/^ch[0-9]{2,3}$/.test(m.captureBatch),'missing sample identity');
  expected.add(m.file);digest.add(m.sourceProof);versions.add(m.captureContent);
 }
 a.equal(digest.size,count);a.equal(versions.size,1,'mixed render versions');
 a.deepEqual(new Set(paths),expected);
 for(const m of Object.values(map)){
  const image=get(m.file);geometry(image,modern);
  if(archiveOnly)a.equal(require('node:crypto').createHash('sha256').update(image).digest('hex'),m.sourceProof);
  else reader.checked(image,m.sourceProof);
 }
 const startup=keys.filter(k=>!expected.has(k));
 for(const page of ['index.html','camera.html']){
  const html=get(page).toString('utf8'),token='<script src="js/card-previews.js" defer></script>';
  a.equal(html.split(token).length,2);a(html.indexOf(token)<html.indexOf('<script src="js/studio.js" defer></script>'));
 }
 a(startup.includes(manifest)&&startup.includes('js/card-reader.cjs')&&startup.includes('js/studio.js'),'startup code must stay sealed');
 if(archiveOnly)return {readOnly:true,cards:paths.length,sample:profiles.archive.sample,content:[...versions][0]};
 return {startup,deferred:paths.slice()};
}
function partition(keys,get){return scan(keys,get,false);}
function auditArchive(keys,get){return scan(keys,get,true);}
module.exports={partition,auditArchive,geometry};
