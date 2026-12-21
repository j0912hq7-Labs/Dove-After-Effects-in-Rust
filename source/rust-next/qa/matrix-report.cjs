'use strict';
// Read-only image audit. It never connects to AE, CEP or an active project.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const [base,id,content,mark,prev]=process.argv.slice(2);
for(const s of [id,content,mark])assert(/^[\w-]+$/.test(s));
const dir=path.join(base,'matrix',content,mark),imgs=path.join(base,'images',content);
const hist=path.join(prev,'review-local','ae407-images');
const outdir=path.join(base,'measurements',content,mark);
fs.mkdirSync(outdir,{recursive:true});
const proof=path.join(process.env.CARGO_TARGET_DIR,'release','dove-pixel-proof.exe');
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const load=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,''));
const dist=a=>{
 const b=a.filter(Number.isFinite).sort((x,y)=>x-y),n=b.length;if(!n)return {n};
 const at=q=>b[Math.ceil(q*n)-1];
 return {n,p50:(b[(n-1)>>1]+b[n>>1])/2,p95:at(.95),p99:n>=100?at(.99):null,worst:b[n-1]};
};
const all=()=>fs.readdirSync(dir).filter(s=>/^[\w-]+\.json$/.test(s));
const levels=[0,1,5,15,25,50,75,99,100];
function readCard(name){
 const data=load(path.join(dir,name));
 assert.equal(data.id,id);assert.equal(data.content,content);assert.equal(data.mark,mark);
 assert.equal(data.complete,true);assert.equal(data.card+'.json',name);
 assert.equal(data.before.layers,data.after.layers);assert.equal(data.before.host.layers,47);assert.equal(data.after.host.layers,47);
 assert.equal(data.live.uid,data.steps[0].uid);
 for(const s of data.steps)assert.equal(s.uid,data.live.uid);
 return data;
}
function audit(name){
 const data=readCard(name),tag=data.card,src=data.source;
 const output=path.join(outdir,name);
 if(fs.existsSync(output)){
   const old=load(output);assert.equal(old.sourceFile,sha(path.join(dir,name)));return old;
 }
 let frames=data.images,jobs=[],seen=new Set(),hashed=new Set(),idx=new Map(),issues=data.issues.slice();
 assert.equal(frames.length,48);assert.equal(data.steps.length,11);
 const prefix=fs.existsSync(path.join(hist,'wide-'+tag+'-on-56.png'))?'wide':'full';
 function submit(a,b){
   const k=[a,b].join('|');
   if(!idx.has(k)){idx.set(k,jobs.length);jobs.push([a,b]);}
   return idx.get(k);
 }
 const rows=frames.map(f=>{
   const key=[mark,tag,f.phase,f.frame].join('-');assert.equal(f.key,key);
   assert(!seen.has(key));seen.add(key);
   const file=path.join(imgs,key+'.png'),raw=path.join(imgs,'raw-'+f.frame+'.png');
   assert.equal(sha(file),f.sha);
   if(!hashed.has(raw)){assert.equal(sha(raw),src[f.frame]);hashed.add(raw);}
   const sweep=f.phase.startsWith('sweep');
   const ref=sweep?'full-sweep-'+tag+'-'+f.value+'-'+f.frame+'.png':prefix+'-'+tag+'-'+f.phase+'-'+f.frame+'.png';
   const archive=path.join(hist,ref),refsha=fs.existsSync(archive)?sha(archive):null;
   const result={frame:f.frame,phase:f.phase,value:f.value,file:key+'.png',sha:f.sha,ms:f.ms,ref:refsha?ref:null,refsha};
   if(!sweep&&!refsha)issues.push({missingBaseline:ref});
   if(refsha&&f.sha!==refsha)result.oldIdx=submit(archive,file);
   result.rawIdx=submit(raw,file);
   return result;
 });
 const parts=cp.execFileSync(proof,[],{input:jobs.map(q=>JSON.stringify(q)).join('\n')+'\n',encoding:'utf8',windowsHide:true,maxBuffer:32*1024*1024});
 const pix=parts.trim().split(/\r?\n/).map(s=>JSON.parse(s));assert.equal(pix.length,jobs.length);
 const at=(phase,f)=>rows.find(t=>t.phase===phase&&t.frame===f);
 for(const r of rows){
   r.matchFile=r.refsha?r.sha===r.refsha:null;r.source=pix[r.rawIdx];delete r.rawIdx;
   if(r.oldIdx!=null){r.old=pix[r.oldIdx];delete r.oldIdx;}
   r.matchPixels=r.old?r.old.any===0:r.matchFile;
   if(r.source.drop||r.source.fill||r.source.alpha)issues.push({alpha:r.file,drop:r.source.drop,fill:r.source.fill,count:r.source.alpha});
   if(r.value===0&&r.source.any)issues.push({zero:r.file,count:r.source.any});
   if((r.phase==='back'||r.phase==='sweep100')&&r.source.dest!==at('on',r.frame).source.dest)issues.push({restore:r.file});
 }
 const refRows=rows.filter(r=>!r.phase.startsWith('sweep'));
 assert.equal(refRows.length,21);
 const strengths=levels.map(n=>{
   const frames=[59,61,63].map(f=>at('sweep'+n,f).source.mae);
   return {n,frames,mae:frames.reduce((s,v)=>s+v,0)/frames.length};
 });
 const ratio=strengths[8].mae?strengths[1].mae/strengths[8].mae:null;
 const trend=strengths.filter((x,i)=>i&&x.mae<strengths[i-1].mae).map(x=>x.n);
 const on=rows.filter(r=>r.phase==='on'),duplicates=on.filter((r,i)=>i&&r.source.dest===on[i-1].source.dest&&r.source.ref!==on[i-1].source.ref).map(x=>x.frame);
 const info={tag,id,content,mark,sourceFile:sha(path.join(dir,name)),prefix,issues,ratio,trend,duplicates,strengths,
  baseline:{files:refRows.filter(r=>r.matchFile).length,pixels:refRows.filter(r=>r.matchPixels).length,
   differing:rows.filter(r=>r.matchPixels===false).map(r=>r.file),available:rows.filter(r=>r.ref).length},
  zero:rows.filter(r=>r.phase==='zero'&&r.source.any===0).length,restore:at('back',61).source.dest===at('on',61).source.dest,
  time:{click:data.panel.click,adjustable:data.panel.time,firstPng:frames[0].ms,updates:data.steps.map(s=>s.tx?s.tx.totalMs:null),edits:data.steps.map(s=>s.ms)},rows};
 fs.writeFileSync(output,JSON.stringify(info,null,1),{flag:'wx'});
 console.log(JSON.stringify([tag,info.zero,info.restore,info.baseline.pixels,ratio,issues.length,trend,duplicates,info.baseline.differing.length]));
 return info;
}
const results=[];
for(;;){
 const missing=all().filter(s=>!results.some(r=>r.tag+'.json'===s));if(!missing.length)break;
 results.push(audit(missing[0]));
}
const metric=k=>results.reduce((s,r)=>s+k(r),0);
const total={id,content,mark,cards:results.length,images:metric(r=>r.rows.length),levels:metric(r=>r.strengths.length),
 zero:metric(r=>r.zero),restore:metric(r=>+r.restore),exactR26:metric(r=>r.baseline.files),pixelsR26:metric(r=>r.baseline.pixels),
 allHistoricRefs:metric(r=>r.baseline.available),histDiff:results.flatMap(r=>r.baseline.differing),
 issues:results.flatMap(r=>r.issues),suspect:results.filter(r=>r.ratio==null||r.ratio>.1).map(r=>r.tag),
 decreasing:results.filter(r=>r.trend.length).map(r=>[r.tag,r.trend]),duplicates:results.filter(r=>r.duplicates.length).map(r=>[r.tag,r.duplicates]),
 ms:{feedbackFrame:dist(results.map(r=>r.time.click?.[1]?.ms)),adjustable:dist(results.map(r=>r.time.adjustable)),
 first4kWrite:dist(results.map(r=>r.time.firstPng)),updates:dist(results.flatMap(r=>r.time.updates)),edits:dist(results.flatMap(r=>r.time.edits)),png4k:dist(results.flatMap(r=>r.rows.map(x=>x.ms)))}};
const target=path.join(outdir,'summary-'+results.length+'.json');
if(!fs.existsSync(target))fs.writeFileSync(target,JSON.stringify(total,null,1),{flag:'wx'});
console.log(JSON.stringify(total).slice(0,1700));