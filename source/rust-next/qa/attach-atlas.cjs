'use strict';
// Attach one verified preview set to the editable CEP source only. The
// package stays unsealed until seal.cjs has regenerated the bootstrap.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),overlay=require('./studio-overlay.cjs');
const root=p.resolve(__dirname,'../Dove');
function diff(before,after){
 const replace=[],add=[];
 for(const [name,prior] of Object.entries(before)){
  a(Object.hasOwn(after,name),'removed '+name);
  if(prior!==after[name])replace.push(name);
 }
 for(const name of Object.keys(after)){
  if(Object.hasOwn(before,name))continue;
  a.match(name,/^(?:js\/card-previews\.js|img\/studio\/[\w-]+\.png)$/);
  add.push(name);
 }
 a.deepEqual(replace.sort(),['camera.html','index.html']);
 a.equal(add.length,122);a(add.includes('js/card-previews.js'));
 return {replace,add};
}
function apply(content,tag,digest,mode,...rest){
 a.equal(rest.length,0);a(['plan','attach'].includes(mode));
 if(mode==='attach')a(d.chocolate,'the historical atlas is read-only; select chocolate-qa.cjs');
 const v=overlay.verify('ae501',content,tag);
 a.equal(v.proof,digest);a.equal(v.active,content);a(!v.review);
 const {rollback:before,candidate:after}=d.read(p.join(v.out,'proof.json'));
 const {add,replace}=diff(before,after);
 const current=overlay.hashes(overlay.tree(root));a.deepEqual(current,before);
 const src=d.child(v.out,['candidate','Dove']);
 const read=f=>{const file=p.join(src,f);d.regular(file);const bytes=fs.readFileSync(file);a.equal(d.sha(bytes),after[f]);return bytes;};
 if(d.chocolate){
  const seal=require('./studio-partition.cjs').partition(Object.keys(after).sort(),read);
  a.equal(seal.deferred.length,121,'unexpected release set');
 }
 const inserts=add.map(f=>[f,read(f)]),pages=replace.map(f=>[f,read(f)]);
 for(const [f] of inserts)a(!fs.existsSync(p.join(root,f)));
 if(mode==='attach'){
  for(const [f,bytes] of inserts){
   const folders=f.split('/'),leaf=folders.pop();
   const path=p.join(d.child(root,folders,true),leaf);
   fs.writeFileSync(path,bytes,{flag:'wx',flush:true});
   a.equal(d.sha(fs.readFileSync(path)),after[f]);
  }
  for(const [f,bytes]of pages){
   const path=p.join(root,f);d.regular(path);a.equal(d.sha(fs.readFileSync(path)),before[f]);
   fs.writeFileSync(path,bytes,{flush:true});
  }
  a.deepEqual(overlay.hashes(overlay.tree(root)),after);
 }
 console.log({mode,content,tag,added:add.length,updated:replace,proof:v.proof,requiresSeal:mode==='attach'});
}
if(require.main===module)apply(...process.argv.slice(2));
module.exports={diff};