'use strict';
// Reversible NTFS compression on immutable QA copies only. No content edits,
// no recursion over user material, no action on live host files or the AE tree.
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const [root,run,id]=process.argv.slice(2);
a.equal(root,'C:\\DoveLab\\RN20261219');a.equal(id,'ae501');
const here=p.join(root,id),home=p.join(here,'snapshots'),proof=p.join(run,id,'sessions');
const check=(dir)=>{let s=fs.lstatSync(dir);a(s.isDirectory()&&!s.isSymbolicLink());a.equal(fs.realpathSync.native(dir).toLowerCase(),dir.toLowerCase());};
for(let d of [p.dirname(root),root,here,home,proof])check(d);
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const free=()=>{const s=fs.statfsSync(home);return s.bavail*s.bsize};
const pre=free(),stamp=Date.now(),list=[];
for(let content of fs.readdirSync(home)){
 a.match(content,/^[a-f0-9]{8}$/);check(p.join(home,content));
 for(let tag of fs.readdirSync(p.join(home,content))){
  a.match(tag,/^[A-Za-z0-9_-]+$/);const src=p.join(home,content,tag),dest=p.join(proof,content,tag);check(src);
  const file=p.join(dest,'checksums.json');if(!fs.existsSync(file))continue;check(dest);
  const sealed=JSON.parse(fs.readFileSync(file,'utf8'));
  a.equal(sealed.version,content);a.equal(sealed.id,id);a.equal(sealed.tag,tag);
  for(let rec of sealed.table){
   let name=p.basename(rec.file);
   if(rec.file!=='sessions/'+content+'/'+tag+'/'+name||rec.bytes<65536||!/\.(tsv|jsonl|json|txt)$/i.test(name))continue;
   a.match(name,/^[A-Za-z0-9_ .-]+$/);const local=p.join(src,name),mirror=p.join(dest,name);
   for(let f of [local,mirror]){
    const st=fs.lstatSync(f);a(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size===rec.bytes);
    a.equal(sha(f),rec.sha256);
   }
   list.push({local,sha256:rec.sha256,bytes:rec.bytes});
  }
 }
}
a.equal(new Set(list.map(r=>r.local)).size,list.length);
const out=p.join(run,'ntfs-logs-'+stamp+'.json');const save=(name,x)=>fs.writeFileSync(name,JSON.stringify(x,null,2)+'\n',{flag:'wx',flush:true});
save(out+'.plan',{stamp,list});
for(let i=0;i<list.length;i+=24){
 const batch=list.slice(i,i+24);const r=cp.spawnSync(p.join(process.env.WINDIR,'System32','compact.exe'),['/C','/Q',...batch.map(t=>t.local)],{windowsHide:true});
 a.equal(r.status,0);for(let t of batch)a.equal(sha(t.local),t.sha256);
}
const info={before:pre,after:free(),files:list.length,bytes:list.reduce((s,t)=>s+t.bytes,0),proof:sha(out+'.plan')};
save(out,info);console.log(info);