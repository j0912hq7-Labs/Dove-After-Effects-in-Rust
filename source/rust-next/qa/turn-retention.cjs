'use strict';
// Only the two full-frame QA export directories for the completed tn1 trial.
// Every AE source, PNG outside that pair, still and subframe stays in place.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const [op,run,trust]=process.argv.slice(2);
a.equal(process.platform,'win32');a(['plan','mirror','retire','verify'].includes(op));
const qa=String.raw`C:\DoveLab\RN20261219`,version='027029e8',id='ae501',group='turn-tn1';
a.equal(process.env.DOVE_LAB,qa);
a.equal(run,String.raw`E:\德芙开发\3.3开发记录\2026-10-29-dove33-implementation\continuation\20261219-rust`);
const p=path.join,rel=p(id,'films',version,group),local=p(qa,rel),real=p(run,rel),book=real+'-evidence.json';
const other=String.raw`D:\DoveLab\RN20261219\preserved\ae501\png-sha256`;
const report=p(run,id,'sessions',version,'turn-scratch-01');
const manifest='beffbb5746a8e40a38c584cf3227cc803b80d34dc4a602f76093355e2de60eb5';
const free=d=>{const f=fs.statfsSync(d);return f.bavail*f.bsize;};
function root(d){
 for(;;){const st=fs.lstatSync(d);a(st.isDirectory()&&!st.isSymbolicLink());a.equal(fs.realpathSync.native(d).toLowerCase(),d.toLowerCase());
 if(path.dirname(d)===d)return;d=path.dirname(d);}
}
const save=(f,v)=>fs.writeFileSync(f,JSON.stringify(v,null,1),{flag:'wx'});
function plain(f){const s=fs.lstatSync(f,{bigint:true});a(!s.isSymbolicLink()&&s.isFile()&&s.size>0n&&s.size<33554432n);a.equal(fs.realpathSync.native(f).toLowerCase(),f.toLowerCase());return s;}
const sha=f=>{plain(f);return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');};
const read=f=>JSON.parse(fs.readFileSync(f));
function check(f,r){const s=plain(f);a.equal(Number(s.size),r.bytes);a.equal(sha(f),r.sha256);return s;}
for(let d of [local,real,other,path.dirname(report)])root(d);
for(let sub of ['live','raw']){root(p(local,sub));root(p(real,sub));}
a.equal(sha(book),manifest);
const list=read(book);
a.deepEqual([list.kind,list.id,list.content,list.batch,list.at],['turn',id,version,group,'2026-12-19T19:37:50.077Z']);
const cfg=read(p(qa,id,'cep-stage.json'));a.equal(cfg.output,p(qa,id));a.equal(cfg.proof,p(run,id));a.notEqual(cfg.content,version);
const start=[free(local),free(other)];
const rows=list.table.filter(r=>/^(?:live|raw)\/frame-\d{4}\.png$/.test(r.file));
a.equal(rows.length,2032);a.equal(new Set(rows.map(x=>x.file)).size,2032);
const unique=new Set(rows.map(t=>t.sha256));a.equal(unique.size,471);
const mirror=r=>{a.match(r.sha256,/^[0-9a-f]{64}$/);return p(other,r.sha256+'.png');};
const loc=r=>{a.match(r.file,/^(?:live|raw)\/frame-\d{4}\.png$/);const f=p(local,r.file);a([p(local,'raw'),p(local,'live')].includes(path.dirname(f)));return f;};
if(op==='plan'||op==='mirror'){
 const links=new Map(),masters=new Map();
 for(const r of rows){
  const st=check(loc(r),r),ino=st.ino.toString();
  const g=links.get(ino)||{ino,n:Number(st.nlink),bytes:r.bytes,sha256:r.sha256,names:[]};
  a.equal(g.sha256,r.sha256);g.names.push(r.file);links.set(ino,g);
 }
 a.equal(links.size,541);
 const closed=[...links.values()].filter(v=>v.names.length===v.n);
 a.equal(closed.length,533);
 const included=new Set(closed.flatMap(v=>v.names)),candidate=rows.filter(v=>included.has(v.file));
 for(const r of candidate){check(p(real,r.file),r);masters.set(r.sha256,r);}
 const missing=[...masters.values()].filter(v=>!fs.existsSync(mirror(v)));
 const required=missing.reduce((n,v)=>n+Math.ceil(v.bytes/131072)*131072,0);
 const disk=free(other);a(disk>required+10*1024**3);
 const info={manifest,real,local,other,masterCount:masters.size,groups:closed.length,names:candidate.length,skip:rows.length-candidate.length,
  bytes:closed.reduce((n,v)=>n+v.bytes,0),needed:required,start};
 console.log(info);
 if(op==='mirror'){
   fs.mkdirSync(report);root(report);save(p(report,'copy-intent.json'),{info,missing});
   for(const r of missing){a(free(other)>10*1024**3+r.bytes);fs.copyFileSync(loc(r),mirror(r),fs.constants.COPYFILE_EXCL);check(mirror(r),r);}
   for(const r of masters.values())check(mirror(r),r);
   const out=p(report,'verified.json');save(out,{info,closed,after:[free(local),free(other)]});console.log(sha(out));
 }
}else{
 root(report);const f=p(report,'verified.json');a.match(trust,/^[a-f0-9]{64}$/);a.equal(sha(f),trust);
 const {info,closed}=read(f);a.equal(info.manifest,manifest);a.equal(info.local,local);a.equal(info.other,other);a.equal(info.real,real);
 const names=new Map(rows.map(r=>[r.file,r]));a.equal(closed.length,533);a.equal(new Set(closed.flatMap(v=>v.names)).size,info.names);
 const verified=new Set();
 for(const g of closed){
  a.equal(g.n,g.names.length);for(const n of g.names){
    const r=names.get(n);a.equal(r.sha256,g.sha256);check(p(real,n),r);
    if(!verified.has(r.sha256)){check(mirror(r),r);verified.add(r.sha256);}
    if(op==='verify'){a(!fs.existsSync(loc(r)));continue;}
    const st=check(loc(r),r);a.equal(st.ino.toString(),g.ino);a.equal(Number(st.nlink),g.n);
  }
 }
 a.equal(verified.size,info.masterCount);
 if(op==='retire'){
  const intent=p(report,'retire-intent.json');save(intent,{at:new Date(),local,trust,start});
  for(const g of closed){
   let remaining=g.n;for(const n of g.names){
    const r=names.get(n),src=loc(r);root(path.dirname(src));a.equal(path.dirname(path.dirname(src)),local);
    const st=check(src,r);a.equal(st.ino.toString(),g.ino);a.equal(Number(st.nlink),remaining--);
    // No glob, recursive operation, directory removal or path supplied by an installer.
    fs.unlinkSync(src);
   }
  }
  save(p(report,'retire-done.json'),{at:new Date(),trust,start,after:[free(local),free(other)]});
 }
 console.log(op,info.names,info.masterCount,free(local),free(other));
}