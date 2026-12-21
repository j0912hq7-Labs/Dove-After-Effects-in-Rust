'use strict';
// Retain every occurrence. Log SHA values separately from the decoded RGBA
// claims and never overwrite a target, including after interruption.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),c=require('node:crypto');
const [source,proof]=process.argv.slice(2);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const {content,id,kind,tag,plan,projectSha}=read(p.join(source,'request.json'));
a.match(content,/^[\da-f]{8}$/);a.match(id,/^ae5\d+$/);a.ok(['night','turn','ruler'].includes(kind));
a.match(tag,/^[a-z][a-z\d-]+$/);
const root=p.resolve(process.env.DOVE_LAB,id),batch=kind+'-'+tag,dest=p.resolve(proof,id,'films',content,batch);
a.equal(p.basename(proof),'20261219-rust');
a.equal(p.resolve(source),kind==='night'?dest:p.join(root,'films',content,batch));
const pathKey=s=>s.replace(/\\/g,'/');
const sha=buf=>c.createHash('sha256').update(buf).digest('hex');
a.equal(sha(fs.readFileSync(p.join(root,'fixture.aep'))),projectSha);
function clean(d){
 for(let f=d;;f=p.dirname(f)){
  if(fs.existsSync(f)){const k=fs.lstatSync(f);a.ok(!k.isSymbolicLink()&&k.isDirectory(),f);}
  if(f===p.dirname(f))return;
 }
}
clean(source);clean(dest);fs.mkdirSync(dest,{recursive:true});clean(dest);
const manifest=p.join(p.dirname(dest),batch+'-evidence.json');a.ok(!fs.existsSync(manifest));
const pixels=new Map(),sessions={};
const sub=plan.settings.length*9;
const goals=kind==='ruler'?{live:1000,ref:sub,sub}:{raw:plan.count,live:plan.count,rawsub:sub,sub};
for(const [side,expected] of Object.entries(goals)){
 const lines=fs.readFileSync(p.join(source,side+'.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
 const ok=lines.filter(z=>z.type==='ready'),sent=lines.filter(z=>z.type==='sent');
 a.equal(lines.at(-1).type,'end');a.equal(ok.length,expected);a.equal(sent.length,expected);
 a.equal(fs.readdirSync(p.join(source,side)).length,expected);
 for(const [i,q] of ok.entries()){
  a.equal(q.index,i);a.equal(sent[i].frame,q.frame);a.equal(sent[i].index,i);
  a.equal(q.name,'frame-'+String(i).padStart(4,'0')+'.png');
  const k=side+'/'+q.name;
  a.match(q.sha,/^[a-f0-9]{64}$/);
  pixels.set(k,{sha:q.sha,bytes:q.bytes});
 }
 sessions[side]={first:lines[0].at,last:lines.at(-1).at,count:expected};
}
let sum=0;
const table=[];
function scan(folder){
 clean(folder);
 for(const name of fs.readdirSync(folder).sort()){
  a.match(name,/^[\w.-]+$/);
  const file=p.join(folder,name),st=fs.lstatSync(file);
  a.ok(!st.isSymbolicLink());
  if(st.isDirectory()){scan(file);continue;}
  a.ok(st.isFile()&&st.nlink===1&&st.size<96*1024**2);
  const rel=pathKey(p.relative(source,file)),target=p.join(dest,rel);
  a.ok(target.startsWith(dest+p.sep));const dir=p.dirname(target);
  if(!fs.existsSync(dir))fs.mkdirSync(dir);clean(dir);
  const buf=fs.readFileSync(file),bytes=buf.length,hash=sha(buf);
  a.equal(bytes,st.size);a.equal(st.mtimeMs,fs.lstatSync(file).mtimeMs);
  if(/\.png$/.test(name)){const rec=pixels.get(rel);a.ok(rec);a.equal(hash,rec.sha);a.equal(bytes,rec.bytes);pixels.delete(rel);}
  if(!fs.existsSync(target))fs.writeFileSync(target,buf,{flag:'wx'});
  const r=fs.lstatSync(target);a.ok(r.isFile()&&r.nlink===1&&r.size===bytes);a.equal(sha(fs.readFileSync(target)),hash,rel);
  sum+=bytes;table.push({file:rel,bytes,sha256:hash});
  if(table.length%500===0)console.log(batch,table.length,sum);
 }
}
scan(source);
a.equal(pixels.size,0);
const report={kind,id,content,projectSha,batch,sessions,files:table.length,bytes:sum,at:new Date().toISOString(),table};
fs.writeFileSync(manifest,JSON.stringify(report),{flag:'wx'});console.log(batch,table.length,sum,sha(fs.readFileSync(manifest)));