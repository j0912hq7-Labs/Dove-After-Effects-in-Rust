'use strict';
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const [base,version,mark,old]=process.argv.slice(2);
assert(/^[a-f\d]{8}$/.test(version)&&/^[\w-]+$/.test(mark));
const dir=p.join(base,'dials8',version,mark),folder=p.join(base,'images',version),out=p.join(base,'measurements',version,mark);
fs.mkdirSync(out,{recursive:true});
const read=f=>JSON.parse(fs.readFileSync(f)),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const r=read(p.join(dir,'bright.json'));assert.equal(r.group,'bright');assert.equal(r.content,version);assert.equal(r.mode,'original');
const file=o=>{const f=p.join(folder,o.key+'.png');assert.equal(o.sha,sha(f));return f;};
const jobs=[],check=[],mot=[],delta=(a,b)=>jobs.push([a,b])-1;
const head=r.rows[0],prev={},zero=r.rows.find(t=>t.name==='master0');
for(const row of r.rows){
 const {name,inside:x}=row;
 if(row.tx)assert.equal(row.tx.uid,r.uid);
 assert.equal(x.mode,1);
 const run=x.rows.filter(l=>l.name.startsWith('Dove Run '));assert.equal(run.length,2);
 for(const l of run)assert.equal(l.opacity,0);
 mot.push([name,run.map(l=>l.remap)]);
 for(const [f,s] of Object.entries(row.pictures)){
   const raw=file({key:'raw-'+f,sha:r.raw[f]}),im=file(s),isGain=name.startsWith('master'),msk=name==='start'||isGain;
   assert.equal(s.width,2160);assert.equal(s.height,3840);
   const t={name,f:Number(f),master:x.master,sha:s.sha,compare:delta(raw,im)};
   if(!msk)t.againstStart=delta(file(head.pictures[f]),im);
   if(isGain&&prev[f]&&Number(f)>=60&&Number(f)<=61)t.step=delta(prev[f],im);
   if(isGain)prev[f]=im;
   if(old&&name==='start')t.historic=delta(p.join(old,(process.argv[6]||mark)+'-bright-start-'+f+'.png'),im);
   check.push(t);
 }
}
const data=cp.execFileSync(p.join(process.env.CARGO_TARGET_DIR,'release','dove-pixel-proof.exe'),[],{input:jobs.map(j=>JSON.stringify(j)).join('\n')+'\n',windowsHide:true,maxBuffer:64*1024*1024,encoding:'utf8'}).trim().split(/\r?\n/).map(t=>JSON.parse(t));assert.equal(data.length,jobs.length);
for(const t of check)for(const k of ['compare','step','againstStart','historic'])if(t[k]!==undefined)t[k]=data[t[k]];
const outFile=p.join(out,'original-light.json');
const side=check.filter(t=>t.againstStart&&t.againstStart.any).map(t=>[t.name,t.f]);
const alpha=check.reduce((a,t)=>a+t.compare.alpha,0);
const dead=check.filter(t=>t.step&&t.step.any===0).map(t=>[t.f,t.master]);
const summary={mark,version,uid:r.uid,count:check.length,frames:Object.keys(head.pictures).length,zero:Object.values(zero.pictures).filter(s=>s.sha===r.raw[s.frame]).length,motion:new Set(mot.map(d=>JSON.stringify(d[1]))).size,side,alpha,dead};
fs.writeFileSync(outFile,JSON.stringify({summary,mot,check},null,1),{flag:'wx'});
console.log(summary);
for(const f of [60,61])console.log(f,check.filter(t=>t.name.startsWith('master')&&t.f===f).map(t=>[t.master,+t.compare.mae.toFixed(4),t.step&&+t.step.mae.toFixed(4)]));
