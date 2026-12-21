'use strict';
// Disk-only rehearsal.  No deployment, signing, patching in place or AE connection.
// Both source copies are retained.  A NEW product seal is required after incorporation.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs'),{sha}=d;
const pages=['index.html','camera.html'],script='js/card-previews.js',source=path.resolve(__dirname,'../Dove');
const rxTag=/^[a-z][a-z0-9-]{0,17}$/,rxContent=/^[a-f0-9]{8}$/;
function safe(name){
 a.match(name,/^[\w-]+(?:\/[\w-]+)*(?:\.[\w-]+)*$/);
 a(!name.split('/').some(s=>/^(?:CON|PRN|AUX|NUL|COM\d|LPT\d)(?:\.|$)/i.test(s)));
 return name;
}
function bytes(p){d.regular(p);return fs.readFileSync(p);}
function tree(dir){
 const result=new Map(),names=new Set();
 function visit(dir,prefix=''){
  for(const entry of fs.readdirSync(d.child(dir,[]),{withFileTypes:true})){
   a(!entry.isSymbolicLink(),'linked file');
   const name=safe(prefix+entry.name);
   a(!names.has(name.toLowerCase()),'case collision');names.add(name.toLowerCase());
   if(entry.isDirectory())visit(d.child(dir,[entry.name]),name+'/');
   else {a(entry.isFile());result.set(name,bytes(path.join(dir,entry.name)));}
  }
 }
 visit(dir);return result;
}
function hashes(map){return Object.fromEntries([...map].map(([k,b])=>[safe(k),sha(b)]).sort(([k],[j])=>k.localeCompare(j,'en')));}
function checked(r,content,core){
 imp.protectReview(r);
 a.equal(r.run,'ae501');a.equal(r.review,false,'historical review cannot become a candidate');
 a.equal(r.eligible,true);a.equal(r.core,core,'source drift');
 a.match(content,rxContent);a.equal(r.sources[0].content,content,'different render content');
 a.equal(r.batches.length,1);a.equal(r.batches[0].originReviewOnly,false);a.equal(r.batches[0].content,content);
 a.equal(r.batches[0].checked,121);a.equal(new Set(r.cards.map(c=>c.id)).size,121);
}
function plan(original,overlay,r,content,core){
 checked(r,content,core);
 for(const file of original.keys())a(file!==script&&!/^img\/studio\//i.test(file),'existing or partial integration');
 const expected=[...pages,script,...r.cards.map(c=>c.file)];
 a.deepEqual([...overlay.keys()].sort(),expected.sort(),'unexpected overlay entries');
 for(const page of pages){
  const html=original.get(page),linked=overlay.get(page);
  a(!html.toString().includes('card-previews.js'),'already linked');
  a.deepEqual(linked,imp.patchHTML(html));a.deepEqual(imp.cleanHTML(linked),html);a.equal(sha(linked),r.linked[page]);
 }
 const manifest=imp.scriptFor(r.cards);
 a.equal(sha(manifest),r.script);a.deepEqual(overlay.get(script),manifest);
 for(const card of r.cards){
  a.equal(card.file,'img/studio/'+card.id+'.png');
  const png=overlay.get(card.file);a.equal(png.length,card.bytes);a.equal(sha(png),card.sha256,card.id);
 }
 const candidate=new Map([...original,...overlay]),undo=new Map(candidate);
 // Exercise rollback on a transient map, never by deleting files on disk.
 for(const page of pages)undo.set(page,imp.cleanHTML(undo.get(page)));
 for(const k of expected)if(!pages.includes(k))a(undo.delete(k));
 const before=hashes(original),after=hashes(candidate);
 a.deepEqual(hashes(undo),before,'rollback mismatch');
 a.equal(candidate.size,original.size+122);
 return {before,after,candidate};
}
function privateCopy(root,name,map){
 const dir=d.child(root,[name,'Dove'],true);
 for(const [key,data] of map){
  const parts=safe(key).split('/'),leaf=parts.pop();
  const file=path.join(d.child(dir,parts,true),leaf);
  fs.writeFileSync(file,data,{flag:'wx',flush:true});
 }
 a.deepEqual(hashes(tree(dir)),hashes(map));
}
function getImport(id,tag){
 a.equal(id,'ae501');a.match(tag,rxTag);
 const status=imp.verify(id,tag),p=path.join(status.folder,'trace.json'),data=bytes(p),trace=JSON.parse(data);
 a.equal(sha(data),JSON.parse(bytes(path.join(status.folder,'files.json')))['trace.json']);
 a.equal(trace.run,id);imp.protectReview(trace);
 return {status,trace,traceHash:sha(data)};
}
function rootFor(id,content,tag,create){
 a.equal(id,'ae501');a.match(content,rxContent);a.match(tag,rxTag);
 const cfg=d.config(id),dir=d.child(d.resultRoot(cfg,create),['pending','studio-overlay',content],create);
 if(create)a(!fs.existsSync(path.join(dir,tag)),'output exists. Inspect it or choose a fresh tag');
 return d.child(dir,[tag],create);
}
function verify(id,content,tag){
 const out=rootFor(id,content,tag,false),meta=JSON.parse(bytes(path.join(out,'proof.json')));
 a.equal(meta.schema,'studio-candidate-v1');a.equal(meta.renderContent,content);
 a.equal(meta.requiresReseal,true);a.equal(meta.deployed,false);
 a.equal(meta.tag,tag);
 const data=bytes(path.join(out,'trace.json'));a.equal(sha(data),meta.traceHash);
 const r=JSON.parse(data),original=tree(d.child(out,['rollback','Dove'])),candidate=tree(d.child(out,['candidate','Dove']));
 const overlay=new Map([...candidate].filter(([k])=>pages.includes(k)||!original.has(k)));
 const {before,after}=plan(original,overlay,r,content,meta.core);
 a.deepEqual(before,meta.rollback);a.deepEqual(after,meta.candidate);a.deepEqual(hashes(candidate),after);
 const cfg=d.config(id);
 const frozen=imp.sourceOf(cfg,content,{files:before});
 a.deepEqual(frozen,r.sources[0],'render source must be reproducible');
 return {out,renderContent:content,active:cfg.content,requiresReseal:true,deployed:false,review:false,
  original:original.size,candidate:candidate.size,changed:2,added:122,rollback:'exact',
  trace:meta.traceHash,proof:sha(bytes(path.join(out,'proof.json')))};
}
function prepare(id,content,tag){
 const {status,trace:r,traceHash}=getImport(id,tag);
 const cfg=d.config(id),now=imp.snapshot();
 checked(r,content,now.identity);a.equal(cfg.content,content);
 a.deepEqual(imp.sourceOf(cfg,content,now),r.sources[0],'source changed since capture');
 const original=tree(source),overlay=tree(d.child(status.folder,['overlay','Dove']));
 const {before,after,candidate}=plan(original,overlay,r,content,now.identity);
 a.deepEqual(before,now.files);
 for(const [k,sum] of Object.entries(before))a.equal(cfg.installed[k],sum,'staged render differs at '+k);
 const out=rootFor(id,content,tag,true);
 privateCopy(out,'rollback',original);privateCopy(out,'candidate',candidate);
 const data=bytes(path.join(status.folder,'trace.json'));a.equal(sha(data),traceHash);
 fs.writeFileSync(path.join(out,'trace.json'),data,{flag:'wx',flush:true});
 a.deepEqual(imp.snapshot().files,before);a.equal(d.config(id).content,content);
 d.save(path.join(out,'proof.json'),{schema:'studio-candidate-v1',created:new Date().toISOString(),tag,renderContent:content,
  requiresReseal:true,deployed:false,core:r.core,traceHash,tool:sha(bytes(__filename)),rollback:before,candidate:after});
 return verify(id,content,tag);
}
module.exports={tree,hashes,safe,plan,checked,getImport,prepare,verify};
if(require.main===module){
 const [id,op,content,tag,...extra]=process.argv.slice(2);
 a.equal(extra.length,0);a(['prepare','verify'].includes(op),'use ae501 prepare|verify <render-content> <import-tag>');
 console.log(JSON.stringify((op==='prepare'?prepare:verify)(id,content,tag),null,2));
}
