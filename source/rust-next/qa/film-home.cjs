'use strict';
const path=require('node:path'),a=require('node:assert/strict'),fs=require('node:fs');
// The long, all-visible reel writes straight to its own evidence folder.
// No relocation of the linked WAV after saving the project.
module.exports=(cfg,out,kind,tag)=>{
 a.ok(['night','turn','ruler'].includes(kind));a.match(tag,/^[a-z][a-z0-9-]{1,19}$/);
 a.match(cfg.content,/^[a-f0-9]{8}$/);a.equal(path.resolve(out),cfg.output);
 // Release runs of the second reel also keep the 4K masters on the
 // evidence drive. Earlier unzipped tests retain their original paths.
 const direct=kind==='night'||(kind==='turn'&&/^[a-f0-9]{64}$/.test(cfg.zip||''));
 const base=direct?(cfg.officialProof||cfg.proof):out;
 a.equal(path.basename(base),cfg.run);
 if(direct)a.equal(path.basename(path.dirname(base)),'20261219-rust');
 const dir=path.join(base,'films',cfg.content,kind+'-'+tag);
 for(let it=dir;;it=path.dirname(it)){
  if(fs.existsSync(it)){const v=fs.lstatSync(it);a.ok(v.isDirectory()&&!v.isSymbolicLink());}
  if(it===path.dirname(it))break;
 }
 return dir;
};