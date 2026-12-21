'use strict';
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const [base,version,mark,prev,card]=process.argv.slice(2);
const dir=p.join(base,'dials8',version,mark),folder=p.join(base,'images',version),out=p.join(base,'measurements',version,mark);
assert(/^[a-f\d]{8}$/.test(version)&&/^[\w-]+$/.test(mark)&&['flash','bright'].includes(card));
fs.mkdirSync(out,{recursive:true});
const read=f=>JSON.parse(fs.readFileSync(f)),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const r=read(p.join(dir,card+'.json'));assert.equal(r.group,card);assert.equal(r.content,version);assert.equal(r.mode,'all');
assert.equal(r.rows.length,card==='flash'?336:560);
const stats=a=>{
 const list=a.filter(x=>Number.isFinite(x)).sort((x,y)=>x-y),n=list.length,i=n>>1;
 return {n,p50:n%2?list[i]:(list[i-1]+list[i])/2,p95:list[Math.ceil(n*.95)-1],p99:list[Math.ceil(n*.99)-1],max:list.at(-1)};
};
const pixels=jobs=>{
 const cmd=p.join(process.env.CARGO_TARGET_DIR,'release','dove-pixel-proof.exe');
 const s=cp.execFileSync(cmd,[],{input:jobs.map(pair=>JSON.stringify(pair)).join('\n')+'\n',maxBuffer:64*1024*1024,encoding:'utf8',windowsHide:true});
 const a=s.trim().split(/\r?\n/).map(t=>JSON.parse(t));assert.equal(a.length,jobs.length);return a;
};
const info={card,version,mark,uid:r.uid,totals:[],levels:[],full:[],ms:{fromWriteToImage:stats(r.rows.map(t=>t.totalMs)),receipt:stats(r.rows.map(t=>t.tx.totalMs)),read:stats(r.rows.map(t=>t.tx.readMs)),png:stats(r.rows.map(t=>t.image.ms))}};
const file=o=>{const f=p.join(folder,o.key+'.png');assert.equal(o.sha,sha(f));return f;};
for(const run of r.checks){
 const series=r.rows.filter(row=>row.k===run.k),head=series.slice(0,101),files=head.map(s=>file(s.image));
 assert.equal(series.length,112);head.forEach((s,i)=>{assert.equal(s.n,i);assert.equal(s.j,i);assert.equal(s.tx.uid,r.uid);});
 const raw=file(r.raw[head[0].frame]),baseFile=file(r.base[head[0].frame]);
 const jobs=[],idx=[];
 const add=(a,b)=>jobs.push([a,b])-1;
 const old=files.map((f,i)=>p.join(prev,run.k,'step-'+String(i).padStart(3,'0')+'.png'));
 for(let i=0;i<files.length;i++)idx.push({original:add(raw,files[i]),prev:i?add(files[i-1],files[i]):null,
   hist:sha(old[i])===head[i].image.sha?null:add(old[i],files[i])});
 const outcomes=pixels(jobs);
 const levels=head.map((row,i)=>{
   const {original,prev,hist}=idx[i],originalPixels=outcomes[original],change=prev===null?null:outcomes[prev],historic=hist===null?null:outcomes[hist];
   return {k:run.k,card,n:i,frame:row.frame,field:run.key,echo:row.n,image:row.image.key+'.png',pngSha:row.image.sha,
    previous:change,original:originalPixels,sameBytes:hist===null,historic,receipt:row.tx.id,timing:row.totalMs};
 });
 const hi=head.filter(s=>s.full),highfiles=hi.map(s=>file(s.full));
 if(hi.length>1) {
   const delta=pixels(highfiles.slice(1).map((f,i)=>[highfiles[i],f]));
   info.full.push({k:run.k,card,field:run.key,frame:head[0].frame,steps:hi.map(x=>({n:x.n,image:x.full,diffFromPrevious:delta[hi.indexOf(x)-1]}))});
 }
 for(let i=101;i<112;i++){
   const item=series[i];file(item.image);
   assert.equal(item.same,true);assert.equal(item.image.sha,i===111?sha(baseFile):sha(files[item.n]));
 }
 const outcome={k:run.k,card,frame:head[0].frame,field:run.key,steps:levels.length,repeats:series.filter(s=>s.same).length,
   distinct:new Set(levels.map(o=>o.original.dest)).size,exactFiles:levels.filter(t=>t.sameBytes).length,
   differentPixels:levels.filter(t=>t.historic&&t.historic.any).map(t=>t.n),
   dead:levels.filter(t=>t.previous&&t.previous.any===0).map(t=>t.n),alpha:levels.reduce((s,v)=>s+v.original.alpha,0),
   first:{pixels:levels[1].previous.any,mae:levels[1].previous.mae,max:levels[1].previous.max},maxChange:Math.max(...levels.slice(1).map(x=>x.previous.mae))};
 info.levels.push(...levels);info.totals.push(outcome);
 console.log(JSON.stringify({...outcome,differentPixels:outcome.differentPixels.length}));
}
fs.writeFileSync(p.join(out,card+'-audit.json'),JSON.stringify(info,null,1),{flag:'wx'});
const headers=['证据','卡','帧','项目','请求','回读','相邻不同像素','相邻平均色差','相对原片像素','相对原片色差','Alpha 不同','旧 PNG 同字节','旧图解码同像素','到图 ms','回执','文件'];
const table=info.levels.map(x=>[x.k,x.card,x.frame,x.field,x.n,x.echo,x.previous?.any,x.previous?.mae,x.original.any,x.original.mae,x.original.alpha,x.sameBytes,x.sameBytes||x.historic.any===0,x.timing,x.receipt,x.image]);
fs.writeFileSync(p.join(out,card+'.csv'),'\uFEFF'+[headers,...table].map(row=>row.join(',')).join('\r\n')+'\r\n',{flag:'wx'});
console.log(JSON.stringify(info.ms));