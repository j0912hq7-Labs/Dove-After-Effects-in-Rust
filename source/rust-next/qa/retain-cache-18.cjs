'use strict';
// Evacuate only the unlinked QA hash cache of the frozen silk-bpc batch.
// The archive on E: remains authoritative and is never edited.
const fs=require('node:fs'),p=require('node:path'),c=require('node:crypto'),a=require('node:assert/strict');
const root='C:\\DoveLab\\RN20261219',copyRoot='D:\\DoveLab\\RN20261219',[op,base,fingerprint]=process.argv.slice(2);
a.equal(base,'E:\\德芙开发\\3.3开发记录\\2026-10-29-dove33-implementation\\continuation\\20261219-rust');
a.equal(root,process.env.DOVE_LAB);a.equal(process.platform,'win32');a(['plan','copy','retire','verify'].includes(op));
const cache='preserved\\ae501\\png-sha256',local=p.join(root,cache),other=p.join(copyRoot,cache),version='aac7bada',archive=p.join(base,'ae501'),dir=p.join(archive,'sessions',version,'silk-bpc');
const graph=p.join(dir,'checksums.json'),digest='3b0b42761bf24185c6f9308a9fa3423d5d9f422ff6bb1d415f442dea43aca8d7',data=f=>JSON.parse(fs.readFileSync(f)),hash=f=>c.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function safe(path){
 for(;;){const x=fs.lstatSync(path);a(!x.isSymbolicLink()&&x.isDirectory());a.equal(fs.realpathSync.native(path).toLowerCase(),path.toLowerCase());if(path===p.dirname(path))break;path=p.dirname(path);}
}
function file(f,row){
 const s=fs.lstatSync(f,{bigint:true});a(s.isFile()&&!s.isSymbolicLink());a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());
 a.equal(Number(s.size),row.bytes);a.equal(hash(f),row.sha256);return s;
}
const paths=r=>[p.join(local,r.sha256+'.png'),p.join(other,r.sha256+'.png'),p.join(archive,r.file)];
function idle(){
 const s=data(p.join(root,'ae501','cep-stage.json'));a.match(s.content,/^[a-f0-9]{8}$/);a.notEqual(s.content,version);
 safe(local);safe(dir);safe(other);safe(p.join(archive,'images',version));a.equal(hash(graph),digest);
}
idle();
const prev=data(p.join(dir,'retained-images-release.json'));
a.equal(prev.store,local);a.equal(prev.createdBy,'RN20261219');a.equal(prev.removed,901);a.equal(prev.manifest.toLowerCase(),digest);
const list=data(graph).table.filter(r=>r.file.startsWith('images/'+version+'/'));a.equal(list.length,901);
const map=new Map();
for(const r of list){a.match(r.file,/^images\/aac7bada\/[A-Za-z0-9_-]+\.png$/);a.match(r.sha256,/^[0-9a-f]{64}$/);a(r.bytes>0&&r.bytes<64*1024**2);map.set(r.sha256,r);}
a.equal(map.size,458);const book=p.join(dir,'cache-copy-18.json'),done=p.join(dir,'cache-retired-18.json');
const save=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,1),{flag:'wx'}),free=x=>{let s=fs.statfsSync(x);return s.bsize*s.bavail;};
if(op==='plan'||op==='copy'){
 a(!fs.existsSync(book));let rows=[],bytes=0,needed=0;
 for(const r of map.values()){
  const [from,to,master]=paths(r);const info=fs.lstatSync(from,{bigint:true});if(info.nlink!==1n)continue;
  const present=fs.existsSync(to);rows.push({id:r.sha256,ino:info.ino.toString(),present});bytes+=r.bytes;if(!present)needed+=r.bytes;
 }
 a.equal(rows.length,381);a.equal(bytes,1668067962);a(free(other)>needed+12*1024**3);
 console.log({entries:rows.length,bytes,needed});
 if(op==='copy'){
  for(const t of rows){
   const r=map.get(t.id),[from,to,master]=paths(r);a.equal(file(from,r).ino.toString(),t.ino);file(master,r);
   if(!t.present)fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);
   file(to,r);
  }
  idle();save(book,{digest,from:local,to:other,bytes,needed,rows,utc:new Date().toISOString()});console.log(hash(book));
 }
}else{
 a.match(fingerprint,/^[a-f0-9]{64}$/);a.equal(hash(book),fingerprint);let meta=data(book);a.equal(meta.digest,digest);a.equal(meta.from,local);a.equal(meta.to,other);a.equal(meta.rows.length,381);a.equal(new Set(meta.rows.map(t=>t.id)).size,381);
 if(op==='retire')a(!fs.existsSync(done));
 let bytes=0;
 for(const t of meta.rows){const r=map.get(t.id),[from,to,master]=paths(r);file(to,r);file(master,r);bytes+=r.bytes;
  if(op==='retire'){let s=file(from,r);a.equal(s.nlink,1n);a.equal(s.ino.toString(),t.ino);}else a(!fs.existsSync(from));
 }
 a.equal(bytes,1668067962);
 if(op==='retire'){
  idle();a.equal(hash(book),fingerprint);
  for(const t of meta.rows){
   const r=map.get(t.id),[from,to,master]=paths(r);a.equal(p.dirname(from),'C:\\DoveLab\\RN20261219\\preserved\\ae501\\png-sha256');a.match(p.basename(from),/^[0-9a-f]{64}\.png$/);
   safe(local);safe(other);file(to,r);const s=file(from,r);a.equal(s.nlink,1n);a.equal(s.ino.toString(),t.ino);
   fs.unlinkSync(from);
  }
  save(done,{utc:new Date().toISOString(),fingerprint,digest,bytes,documents:381});
 }
 console.log(op,bytes,Math.round(free(local)/1048576));
}
