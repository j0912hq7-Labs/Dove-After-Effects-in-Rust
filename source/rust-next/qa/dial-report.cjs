'use strict';
const {fs,cfg,path,assert,ensure,bigOutput}=require('./controls.cjs');
const cp=require('node:child_process'),crypto=require('node:crypto');
const [tag,prev,mark='scan',field='master']=process.argv.slice(3);
const hist=path.join(cfg.proof,'history',cfg.content,ensure(mark)+'-'+ensure(tag)+'-'+ensure(field)+'.json');
const result=JSON.parse(fs.readFileSync(hist));assert.equal(result.done,101);
const dir=path.join(cfg.proof,'measurements',cfg.content);fs.mkdirSync(dir,{recursive:true});
const dest=path.join(dir,mark+'-'+tag+'-'+field+'-report.json');
assert(!fs.existsSync(dest));
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const fs0=path.join(bigOutput,'raw-61.png'),hash=sha(fs0),set=result.entries;
const pathOf=o=>path.join(bigOutput,o.image.key+'.png');
const p=set.slice(0,101).map((o,i)=>{assert.equal(o.n,i);const f=pathOf(o);assert.equal(sha(f),o.image.sha);return f;});
const rows=p.map((f,i)=>{const ref=path.join(prev,'review-local/ae407-images','full-scan-'+tag+'-'+i+'-61.png');const historical=fs.existsSync(ref)?sha(ref):null;return {strength:i,file:path.basename(f),historical,sameR26:historical?historical===set[i].image.sha:null};});
const jobs=[...p.map(f=>[fs0,f]),...p.map((f,i)=>[i?p[i-1]:fs0,f])];
const txt=cp.execFileSync(path.join(process.env.CARGO_TARGET_DIR,'release','dove-pixel-proof.exe'),[],{input:jobs.map(q=>JSON.stringify(q)).join('\n')+'\n',windowsHide:true,maxBuffer:8*1024*1024,encoding:'utf8'});
const out=txt.trim().split(/\r?\n/).map(t=>JSON.parse(t));assert.equal(out.length,jobs.length);
rows.forEach((row,i)=>{row.fromSource=out[i];row.fromPrevious=out[101+i]});
const stat=series=>{
 const a=series.slice().sort((a,b)=>a-b),q=x=>a[Math.ceil(a.length*x)-1],mid=a.length>>1,n=a.length;return {n,p50:n%2?a[mid]:(a[mid]+a[mid-1])/2,p95:q(.95),p99:n>=100?q(.99):null,max:q(1)};
};
const trend=rows.map(o=>o.fromSource.mae),pct=100/trend[100],drop=rows.filter((o,i)=>i&&o.fromSource.mae<trend[i-1]).map(o=>o.strength);
const metrics={content:cfg.content,tag,field,source:hash,entries:set.length,matchedRepeats:set.filter(o=>o.same).length,repeatFailures:result.bad,
 exactR26:rows.filter(r=>r.sameR26).length,diffR26:rows.filter(r=>r.sameR26===false).map(r=>r.strength),noRef:rows.filter(r=>r.sameR26==null).length,
 deltaAlpha:out.reduce((s,m)=>s+m.alpha,0),zero:rows[0].fromSource.any,first:trend[1],full:trend[100],ratioFirstPct:trend[1]*pct,drop,
 flat:rows.filter((o,i)=>i&&!o.fromPrevious.any).map(o=>o.strength),maxStepPct:Math.max(...rows.map(r=>r.fromPrevious.mae))*pct,
 ms:{rust:stat(set.filter(o=>o.receipt).map(o=>o.receipt.rustMs)),transport:stat(set.filter(o=>o.receipt).map(o=>o.receipt.totalMs)),
 uiToSettled:stat(set.map(o=>o.settledMs)),verify:stat(set.map(o=>o.verifiedMs)),png4k:stat(set.map(o=>o.image.ms)),whole:stat(set.map(o=>o.totalMs))}};
fs.writeFileSync(dest,JSON.stringify({metrics,rows},null,1),{flag:'wx'});console.log(JSON.stringify(metrics));assert.equal(metrics.zero,0);assert.equal(metrics.deltaAlpha,0);
assert.equal(metrics.repeatFailures.length,0);assert(metrics.ratioFirstPct<10);