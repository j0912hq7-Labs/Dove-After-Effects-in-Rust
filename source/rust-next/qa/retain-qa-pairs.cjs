'use strict';
// Coalesce byte-identical, inactive laboratory render outputs on NTFS.
// Keep all paths. No link is touched if one name is outside the closed set.
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),C=require('node:crypto');
const root='C:\\DoveLab\\RN20261219',lab=p.join(root,'ae501'),base=p.join(lab,'pending'),[mode,expected]=process.argv.slice(2);
a.equal(process.env.DOVE_LAB,root);a.equal(process.platform,'win32');a(['check','link'].includes(mode));
const read=f=>fs.readFileSync(f),sha=b=>C.createHash('sha256').update(b).digest('hex');
const config=p.join(lab,'cep-stage.json'),cfg=JSON.parse(read(config));
a.equal(cfg.run,'ae501');a.equal(cfg.output,lab);
const proof=cfg.proof;a.equal(proof,'E:\\德芙开发\\3.3开发记录\\2026-10-29-dove33-implementation\\continuation\\20261219-rust\\ae501');
function stable(){a.equal(JSON.parse(read(config)).content,cfg.content)}
const closed={'3cba135b':'interactive14','6bfe5a8a':'interactive15','ecb82ae2':'interactive17','0258767e':'motion19','08bc943c':'advanced18','5d817ddd':'measure-5d','9676d4c6':'measures-9676','ad6853e7':'qa-ad6853e7'};
a(!Object.hasOwn(closed,cfg.content));
function dir(f){for(;;){let st=fs.lstatSync(f);a(st.isDirectory()&&!st.isSymbolicLink());a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());if(p.dirname(f)===f)break;f=p.dirname(f)}}
function verify(f,row,contents){
 const st=fs.lstatSync(f,{bigint:true});a(st.isFile()&&!st.isSymbolicLink());a.equal(Number(st.size),row.bytes);a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());
 if(contents)a.equal(sha(read(f)),row.sha256);
 return {ino:String(st.ino),count:Number(st.nlink)};
}
const files=new Map(),ledger={};let references=0;
for(const [v,t] of Object.entries(closed)){
 const root=p.join(proof,'sessions',v,t);dir(root);dir(p.join(base,'images',v));dir(p.join(proof,'images',v));
 const f=p.join(root,'checksums.json');a(!fs.lstatSync(f).isSymbolicLink());const buf=read(f),q=JSON.parse(buf);a.equal(q.version,v);a.equal(q.tag,t);a.equal(q.id,'ae501');ledger[v]=sha(buf);
 for(const row of q.table){
  if(!row.file.startsWith('images/'+v+'/')||!row.file.endsWith('.png'))continue;
  a.match(row.file,/^images\/[a-f0-9]{8}\/[a-zA-Z0-9_.-]+\.png$/);
  const f=p.join(base,row.file);a.equal(p.dirname(f),p.join(base,'images',v));a.match(row.sha256,/^[a-f0-9]{64}$/);references++;
  const st=verify(f,row,false);
  const group=files.get(st.ino)||{ino:st.ino,total:st.count,sha:row.sha256,rows:[]};a.equal(st.count,group.total);a.equal(group.sha,row.sha256);a(!group.rows.some(m=>m.file===row.file));
  group.rows.push(row);files.set(st.ino,group);
 }
}
const eligible=new Map();
for(let ob of files.values()){
 if(ob.rows.length!==ob.total)continue;
 const list=eligible.get(ob.sha)||[];list.push(ob);eligible.set(ob.sha,list);
}
const pairs=Array.from(eligible.values()).filter(v=>v.length>1),free=()=>{let s=fs.statfsSync(base);return s.bavail*s.bsize};
const details={active:cfg.content,ledger,pairs},key=sha(Buffer.from(JSON.stringify(details)));
const checkGroup=blocks=>{
 let count=0;
 for(const b of blocks)for(let r of b.rows){
  const s=verify(p.join(base,r.file),r,true);a.equal(s.ino,b.ino);a.equal(s.count,b.total);verify(p.join(proof,r.file),r,true);count++;
 }
 a(count<512);
};
for(let pair of pairs)checkGroup(pair);
const pre=free(),summary={key,references,groups:pairs.length,links:pairs.flatMap(x=>x.slice(1)).reduce((z,g)=>z+g.total,0),save:pairs.flatMap(x=>x.slice(1)).reduce((z,g)=>z+g.rows[0].bytes,0),pre};
const note=p.join(p.dirname(proof),'retained-qa-'+key.slice(0,12)),write=(to,v)=>fs.writeFileSync(note+to,JSON.stringify(v,null,2)+'\n',{flag:'wx',flush:true});
console.log(summary);
if(mode==='check')write('-plan.json',details);
if(mode==='link'){
 a.equal(expected,key);a.deepEqual(JSON.parse(read(note+'-plan.json')),details);stable();write('-apply.json',summary);
 let done=0;for(const blocks of pairs){
  stable();checkGroup(blocks);const anchor=blocks[0],first=anchor.rows[0],file=p.join(base,first.file);let total=anchor.total;
  for(const trial of blocks.slice(1)){
   let remaining=trial.total;
   for(const row of trial.rows){
    const old=p.join(base,row.file),temp=old+'.exact-'+key.slice(0,8);a(!fs.existsSync(temp));
    const prev=verify(old,row,true);a.equal(prev.count,remaining);a.equal(prev.ino,trial.ino);
    const dest=verify(file,first,true);a.equal(dest.ino,anchor.ino);a.equal(dest.count,total);
    fs.linkSync(file,temp);
    a.equal(verify(temp,row,true).ino,anchor.ino);stable();
    fs.renameSync(temp,old);remaining--;total++;done++;
    a.equal(verify(old,row,true).ino,anchor.ino);
   }
  }
  for(const r of blocks.flatMap(m=>m.rows))a.deepEqual(verify(p.join(base,r.file),r,true),{ino:anchor.ino,count:total});
 }
 a.equal(done,summary.links);const result={...summary,done,free:free()};write('-verified.json',result);console.log(result);
}