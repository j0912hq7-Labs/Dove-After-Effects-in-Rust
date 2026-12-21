'use strict';
// Independent read-only historical verifier. These records deliberately
// retain 192x108 cells and may not be staged, attached or re-sealed here.
const a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs');
const {layout}=require('./studio-pixels.cjs'),{geometry}=require('./studio-partition.cjs');
const png=require('../Dove/js/png.js');
const archive=Object.freeze({
 hist1:'c27ff3227aa92112791d2f6555245bd11c09fec57b975e7101276b71c3a840a4',
 final1:'b7387a8320b0221a2cf8b42e87e811631468607b536d38419f25c4a35177f21d'
});
function verify(tag){
 a(!d.chocolate);a(Object.hasOwn(archive,tag));
 const root=d.child(d.reviewRoot,['atlas-review','imports','ae501',tag]);
 function read(key){
  const parts=key.split('/'),base=parts.pop();a.match(base,/^[\w-]+\.(?:json|js|html|png)$/);
  const name=path.join(d.child(root,parts),base);d.regular(name);return fs.readFileSync(name);
 }
 const catalog=read('files.json');a.equal(d.sha(catalog),archive[tag]);
 const index=JSON.parse(catalog),trace=JSON.parse(read('trace.json'));
 a.equal(d.sha(read('trace.json')),index['trace.json']);a.equal(trace.review,tag==='hist1');
 imp.protectReview(trace,true);a.deepEqual(trace.layout,layout);
 const pending=new Map(trace.cards.map(c=>['review/'+c.file,c])),sources=new Set();
 const bytes=imp.scriptFor(trace.cards);a.equal(d.sha(bytes),trace.script);
 let total=0;
 for(const [key,digest] of Object.entries(index)){
  const data=read(key);a.equal(digest,d.sha(data),key);
  const c=pending.get(key);
  if(c){
   a.equal(index['review/'+c.reference],c.referenceSha256);
   a.equal(c.sha256,digest);a.equal(data.length,c.bytes);
   a.equal(c.file,'img/studio/'+c.id+'.png');
   geometry(data,false);imp.validateCells(c,png.decode(data));
   if(!trace.review)a.equal(index['overlay/Dove/'+c.file],digest);
   pending.delete(key);sources.add(c.captureContent);total+=c.frames.length;
  }
 }
 a.equal(pending.size,0);a.equal(total,1488);
 if(trace.review)a(!Object.keys(index).some(k=>k.startsWith('overlay/')));
 else{a.equal(sources.size,1);a.deepEqual(bytes,read('overlay/Dove/js/card-previews.js'));}
 return {archive:tag,readOnly:true,releaseEligible:false,source:d.inputDigest,catalog:d.sha(catalog),
  trace:index['trace.json'],render:[...sources],cell:layout.cell,cards:trace.cards.length,frames:total};
}
module.exports={verify};
if(require.main===module){a.equal(process.argv.length,3);console.log(JSON.stringify(verify(process.argv[2]),null,2));}
