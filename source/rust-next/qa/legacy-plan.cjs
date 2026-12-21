'use strict';
// The historical manifest and fixture seals are evidence, not executable test drivers.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),A=require('node:assert/strict');
const continuation=path.resolve(__dirname,'../../../../3.3开发记录/2026-10-29-dove33-implementation/continuation');
const prev=path.join(continuation,'20261218-rewrite'),current=path.join(continuation,'20261219-rust');
const manifestSHA='be7fa0864c5f65e23886fb460d52c0080459ac08d81ee5ff8fb8495341074ad3';
const seals=[
 '8d3fe430e1d10c74dfe6e34d57f541298f8da7c692901a335f56a764170d3bea',
 '439e05aefd4b7482993a5bcd411adcbe810dcf383ab68aae17929f6e525c811f',
 'a319897c7069329b829c791fc6a23a09814afd2145682b156873dee2d2ca13ff',
 '80e9f301f86aa0b6847477a88ffe36d641b9d7216a1d292fcb0839e91b954ef7',
 'c090d9babe008ad4f50e8dedded249fcb5534208ba405e9c3910aeaa5e769ad5',
 '9af3bc44e12440472c9c1a378aa945ed0acda046ea017817c4a8a2f00cc0d9be',
 'f223e222ed1d53c187b48f9ccd938f9cc210f4efb24754f4f9515a2873f9de4c',
 'dd0d1b34e0968dc8b3f9c759a5cb7035c7bb13c00ebbc77c6c1348f6ceb9c222'
];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const write=(f,v)=>fs.writeFileSync(f,JSON.stringify(v,null,2)+'\n',{flag:'wx',flush:true});
const pin=(f,h)=>{A.equal(sha(fs.readFileSync(f)),h,'证据校验失败 '+f);return f;};
function child(root,sub,make=false) {
 const seg=sub.split('/');let at=path.resolve(root);
 for (const n of seg) {
  A.ok(n&&n!=='.'&&n!=='..'&&!/[\\:\u0000]/.test(n),'路径超出验证目录');
  at=path.join(at,n);
  if(make&&!fs.existsSync(at))fs.mkdirSync(at);
  if(fs.existsSync(at))A.ok(!fs.lstatSync(at).isSymbolicLink(),'不使用重定向目录 '+at);
 }
 return at;
}
// These eight unsigned test fixtures contain the plugin's own plain UTF-8 layer
// comments. Only parse anchored DOVE records in the sealed copies, never arbitrary
// project files. Stable UIDs catch layer-ID reuse across different documents.
function marks(project,digest) {
 const bytes=fs.readFileSync(project);A.equal(sha(bytes),digest);
 const raw=bytes.toString('utf8'),markers=/DOVE_(?:BRIDGE|ROTO|FX|CAM)_V1\|\{/g;
 const result={},rigs=new Set(),all=new Set();
 for(const found of raw.matchAll(markers)){
  const start=found.index+found[0].length-1;
  let depth=0,quoted=false,entry;
  for(let j=start;j<Math.min(start+65536,raw.length);j++){
   if(quoted&&raw[j]==='\\'){j++;continue;}
   if(raw[j]==='"')quoted=!quoted;
   else if(!quoted&&raw[j]==='{')depth++;
   else if(!quoted&&raw[j]==='}'&&--depth===0){entry=JSON.parse(raw.slice(start,j+1));break;}
  }
  A.ok(entry&&entry.version===1);A.match(entry.uid,/^[A-Za-z0-9_]+$/);A.ok(!all.has(entry.uid));all.add(entry.uid);
  if(entry.kind==='rig'){rigs.add(entry.uid);continue;}
  const card=entry.kind==='fx'?'fx-'+entry.type:entry.preset;
  A.match(card,/^[A-Za-z0-9-]+$/);A.ok(!Object.hasOwn(result,card));
  result[card]={uid:entry.uid,rigUid:entry.rig||null,kind:entry.kind==='move'?'cam-move':entry.kind};
 }
 for(const v of Object.values(result))if(v.kind==='cam-move')A.ok(rigs.delete(v.rigUid));
 A.equal(rigs.size,0);
 return result;
}
function playlist(which='all') {
 A.match(which,/^(all|ae35[0-7])$/);
 const manifest=read(pin(child(prev,'migration-all.json'),manifestSHA));
 A.equal(manifest.total.content,'b9f26bb3');A.equal(manifest.proof.length,8);
 return manifest.proof.map((pf,i)=>({...pf,i})).filter(pf=>which==='all'||which===pf.id).map(pf=>{
  const {id,parent,i}=pf;A.equal(id,'ae'+(350+i));A.match(parent,/^ae\d{3}$/);
  const source=child(prev,parent),root=child(prev,id),project=child(source,'historical.aep');
  const seal=read(pin(child(source,'source-seal.json'),seals[i]));
  A.equal(seal.project,pf.source);A.equal(seal.source,seal.project);
  const old=read(pin(child(source,'result.json'),seal.result));
  const prior=read(pin(child(root,'result.json'),pf.result));
  const metrics=read(pin(child(root,'migration.json'),pf.metrics));
  const cfg=read(pin(child(source,'config.json'),seal.config));
  A.deepEqual(old.identity,{build:'com.local.dove/2.8.5',version:'2.8.5',content:'50e91b87'});
  A.equal(prior.identity.content,manifest.total.content);A.equal(prior.mode,'inherit');
  A.equal(old.group,prior.group);A.equal(old.cases.length,pf.cards);
  A.equal(metrics.rows.length,pf.cards);A.equal(Object.keys(metrics.images).length,pf.images);
  for(const [s,dir] of [[old,source],[prior,root]]) {
   A.equal(s.state,'completed');A.deepEqual(s.errors,[]);A.deepEqual(s.missing,[]);
   A.ok(s.originalLayersIntact&&s.cases.every(x=>x.intact&&x.completed));
   A.equal(read(child(dir,'process.json')).blank,true);
   A.deepEqual(s.cases.map(x=>x.id),cfg.specs.map(x=>x.id));
  }
  const identity=marks(project,pf.source);A.equal(Object.keys(identity).length,pf.cards);
  const cards=old.cases.map((before,j)=>{
   const card=before.id,ref=manifest.library[card],replay=prior.cases[j],spec=cfg.specs[j];
   A.match(card,/^[A-Za-z0-9-]+$/);A.equal(ref.id,id);A.equal(ref.parent,parent);
   A.equal(before.target,replay.target);A.equal(before.comp,replay.comp);A.equal(before.frame,replay.frame);
   A.equal(before.after.mode,ref.kind);A.equal(before.after.id,before.target);
   A.equal(replay.loaded.id,before.target);A.equal(before.rig||null,replay.rig||null);
   A.equal(replay.loaded.params[ref.knob],ref.back);A.equal(replay.knob,ref.knob);
   A.deepEqual(replay.edits.map(e=>e.request),[ref.lo,ref.hi,ref.back]);
   A.equal(!!ref.optIn,card==='similar');A.ok(Number.isFinite(spec.at));
   const groups=ref.optIn?['loaded','direct','low','high','reset','relative','removed']:['loaded','low','high','reset','removed'];
   const pictures={};
   for(const key of ['clean','created',...groups]){
    const vintage=key==='clean'||key==='created',where=vintage?parent:id;
    const probe=key==='low'||key==='high',arr=(vintage?before:replay).pictures[key];
    A.deepEqual(arr.map(x=>x.f),probe?ref.checks:Array.from({length:12},(_,k)=>before.frame-6+k));
    pictures[key]=arr.map(x=>{
     const name=x.key+'.png';A.equal(name,card+'-'+key+'-'+x.f+'.png');
     const rel=where+'/'+name,hash=metrics.images[rel];A.match(hash.file,/^[a-f0-9]{64}$/);A.match(hash.rgba,/^[a-f0-9]{64}$/);
     return {f:x.f,name,rel,...hash};
    });
   }
   A.equal(identity[card].kind,ref.kind);
   A.equal(metrics.rows[j].card,card);
   return {card,at:spec.at,identity:identity[card],before,replay,ref,groups,pictures,metric:metrics.rows[j]};
  });
  A.equal(cards.reduce((n,c)=>n+Object.values(c.pictures).flat().length,0),pf.images);
  return {id,parent,project,source,seal,projectBytes:old.historicalBytes,proof:pf,cards};
 });
}
function inspect(g) {
 pin(g.project,g.seal.project);A.equal(fs.statSync(g.project).size,g.projectBytes);
 pin(child(g.source,'fixture.aep'),g.seal.source);
 let bytes=0;
 for(const [rel,h] of Object.entries(g.seal.files)){
  A.match(rel,/^fixture [^/]+\/.+/);
  pin(child(g.source,rel),h);pin(child(g.source,'proof-copy/'+rel),h);
  bytes+=fs.statSync(child(g.source,rel)).size;
 }
 return {project:g.seal.project,bytes,assets:Object.keys(g.seal.files).length};
}
function copyOne(root,rel,source,h,make) {
 if(make&&rel.includes('/'))child(root,rel.slice(0,rel.lastIndexOf('/')),true);
 const dest=child(root,rel);
 if(make&&!fs.existsSync(dest))fs.copyFileSync(source,dest,fs.constants.COPYFILE_EXCL);
 const stat=fs.lstatSync(dest);A.ok(stat.isFile()&&stat.nlink===1,'副本必须是独立文件');
 return pin(dest,h);
}
function stage(lab,g,make=false) {
 const source=inspect(g);
 const dir=child(lab,g.id,make);
 const fixture=copyOne(dir,'fixture.aep',g.project,g.seal.project,make);
 for(const [rel,h] of Object.entries(g.seal.files))copyOne(dir,rel,child(g.source,'proof-copy/'+rel),h,make);
 return {id:g.id,parent:g.parent,fixture,...source,projectBytes:g.projectBytes};
}
const compare=(x,y)=>{
 if(x===y)return true;
 if(typeof x==='number'&&typeof y==='number')return Math.abs(x-y)<1e-9;
 if(x&&y&&typeof x==='object'&&typeof y==='object'&&Array.isArray(x)===Array.isArray(y))
  return Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&compare(x[k],y[k]));
 return false;
};
function changed(x,y) {
 return {missing:Object.keys(x).filter(k=>!Object.hasOwn(y,k)),changed:Object.keys(x).filter(k=>Object.hasOwn(y,k)&&!compare(x[k],y[k])),
         added:Object.keys(y).filter(k=>!Object.hasOwn(x,k))};
}
function csv(headers,rows) {
 const quote=v=>'"'+String(v??'').replace(/^[=+@\t\r]/,c=>"'"+c).replace(/"/g,'""')+'"';
 return '\uFEFF'+[headers,...rows].map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';
}
function locations(cfg,make=false) {
 A.match(cfg.run,/^ae5\d\d$/);A.match(cfg.content,/^[a-f0-9]{8}$/);
 A.equal(path.resolve(process.env.DOVE_LAB,cfg.run),cfg.output);
 A.equal(path.join(cfg.output,'fixture.aep'),cfg.fixture);
 A.ok(!fs.lstatSync(cfg.output).isSymbolicLink());
 const official=path.join(current,cfg.run),local=path.join(cfg.output,'pending');
 A.ok(cfg.proof===official||cfg.proof===local,'试验输出路径不属于本轮');
 A.ok(!fs.lstatSync(cfg.proof).isSymbolicLink());
 const lab=child(cfg.output,'legacy/'+cfg.content,make);
 const proof=child(cfg.proof,'legacy/'+cfg.content,make);
 return {lab,proof,official:path.join(official,'legacy',cfg.content),local:path.join(local,'legacy',cfg.content)};
}
module.exports={fs,path,A,sha,pin,child,read,write,playlist,inspect,stage,manifestSHA,compare,changed,csv,prev,current,locations};
if(require.main===module) {
 const groups=playlist(process.argv[2]||'all');
 for(const g of groups)console.log(g.id,g.parent,g.cards.length,g.proof.images,JSON.stringify(inspect(g)));
}
