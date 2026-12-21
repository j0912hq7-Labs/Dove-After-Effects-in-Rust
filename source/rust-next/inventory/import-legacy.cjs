'use strict';
// Associate a finished AE replay with its specific frozen build. All reads
// are from the archive. This script never touches a running trial or AE.
const {out,rel}=require('./legacy-data.cjs');
const {fs,path,A,read,child,pin,sha,playlist,manifestSHA,current,compare,csv}=require('../qa/legacy-plan.cjs');
const {completed}=require('../qa/legacy-proof.cjs');
const {evidence}=require('../qa/legacy-report.cjs');
function digest(p){return sha(fs.readFileSync(p));}
function trust(run,content,hot,reportName){
 A.match(run,/^ae5\d\d$/);A.match(content,/^[a-f0-9]{8}$/);A.match(hot,/^(hot-\d+|initial)$/);A.match(reportName,/^report-\d{13}$/);
 const trial=child(current,run);
 const root=child(trial,'legacy/'+content),freeze=child(trial,(hot==='initial'?'':hot+'/')+'frozen.json');
 const frozen=read(freeze),freezeSha256=digest(freeze);
 A.equal(frozen.content,content);A.equal(frozen.build,'com.local.dove.rust/3.4.0');
 const dir=child(root,'reports/'+reportName),file=child(dir,'迁移结果.json'),hash=digest(file);
 const {summary,cases,outputs}=read(file);
 A.equal(summary.run,run);A.equal(summary.content,content);A.equal(summary.manifestSHA,manifestSHA);
 A.equal(summary.complete,true);A.ok(!summary.uncertain&&!summary.active);
 A.deepEqual([summary.cases,summary.frames,summary.edits,summary.images,summary.calls],[50,600,150,2124,421]);
 for(const [name,h] of Object.entries(outputs))pin(child(dir,name),h);
 const rows=[],items=[],checks=[],calls=new Set(),groups=playlist();
 let imageCount=0,changes=0;
 for(const g of groups){
  for(const c of g.cards){
   const p=completed({proof:root},g,c,{run,content},false);
   A.ok(p,'缺少归档 '+c.card);
   const row=cases.find(x=>x.id===c.card);A.equal(row.group,g.id);
   A.equal(row.digest,p.m.digest);A.equal(row.source,g.parent);
   evidence(p,g,c);
   const rec=p.rec,meta=read(child(root,g.id+'/'+rec.audit));
   A.equal(rec.rust.sha,frozen.snap['wasm/engine.wasm']);A.equal(meta.doc.build,frozen.build);
   A.match(meta.doc.ae,/^27\./);A.match(meta.doc.file,/^[A-Za-z]:\\/);
   const s=row.stats,edits=rec.edits,origin=c.before,prior=c.ref;
   const peaks=[s.opened,s.reset,s.removed].map(x=>x.maxPixels);
   const readCount=edits.filter(x=>x.same&&x.ok&&x.asked===x.expected).length;
   const titles=['打开','复位','移除'];
   const terms=['历史副本 '+g.parent+'，目标 '+origin.target+'，UID '+c.identity.uid+'。','12 帧'+titles.join('/')+'残差峰值 '+peaks.join('/')+' 像素。',prior.knob+' 调参 '+readCount+'/3，低高档最多 '+s.range.maxPixels+' 像素变化。'];
   if(prior.optIn)terms.push('直接/相对切换残差 '+s.direct.maxPixels+'/'+s.relative.maxPixels+'。');
   if(c.ref.kind==='roto')terms.push('旧标注 '+origin.after.params.durationFrames+' 帧，实际捕获 '+(origin.capture[1]-origin.capture[0]+1)+' 帧，回读 '+rec.loaded.params.durationFrames+' 帧。');
   if(row.changes.length)terms.push('前轮 b9f26bb3 有 '+row.changes.length+' 个调参采样帧不同，待查。');
   if(row.flags.length)terms.push('未通过 '+row.flags.join('、')+'。');
   const proofPath=path.join(p.dir,'capture.json');
   const proof={id:c.card,os:'Windows x64',round:run+' · AE '+meta.doc.ae+' · 2.8.5 旧工程',content,
    result:terms.join(''),freeze:rel(freeze),freezeSha256,proof:rel(file),sha256:hash,
    caseProof:rel(proofPath),caseSha256:p.m.digest,project:g.proof.source,sourceGroup:g.parent,
    frozenEngine:rec.rust.sha,currentSourceNotAssumed:true};
   rows.push(proof);imageCount+=p.m.images;changes+=row.changes.length;
   for(const e of rec.calls){const k=[rec.session,rec.rust.pid,e.ticket.id].join('|');A.ok(!calls.has(k));calls.add(k);}
   const stages=rec.calls.filter(x=>x.action==='read'&&x.req.targetId===origin.target).map(e=>e.reply.params);
   const field=prior.knob;
   for(let i=0;i<stages.length;i++){
    const p0=stages[i],other=Object.keys(p0).filter(k=>k!==field&&!compare(p0[k],stages[0][k]));
    checks.push([c.card,field,i,p0[field],p0.levelsLow,p0.levelsHigh,other.join(' '),JSON.stringify(Object.fromEntries(other.map(k=>[k,p0[k]])))]);
   }
   items.push([g.parent,g.id,c.card,origin.comp,origin.target,c.identity.uid,c.identity.rigUid,meta.doc.ae,rec.epoch,
    p.m.images,readCount,...peaks,c.metric.range.maxPixels,s.range.maxPixels,row.changes.length,Math.max(0,...row.changes.map(x=>x.alpha)),row.flags.join(' '),proof.caseProof,p.m.digest]);
  }
 }
 A.deepEqual([rows.length,imageCount,calls.size,changes],[50,2124,421,summary.priorDifferences]);
 return {rows,items,checks,hash,freezeSha256,summary};
}
function publish(data,check=false){
 const {summary,rows,items,checks}=data,tag=summary.run+'-'+summary.content;
 const target=child(out,'Windows-旧工程-'+tag,!check);
 const imports=child(out,'核验回执.json');
 const records=fs.existsSync(imports)?read(imports):[];
 const keep=records.filter(r=>!rows.some(x=>r.os===x.os&&r.round===x.round&&r.content===x.content&&r.id===x.id));
 const encoded=JSON.stringify([...keep,...rows],null,2)+'\n';
 const grid=csv(['2.8.5 工程','前轮组','卡号','合成','目标','UID','运镜空间 UID','AE','工程代次','输出图数','回读成功','重开残差','复位残差','移除残差','前轮高低档最大像素差','本轮高低档最大像素差','与前轮不同的采样帧数','最大 Alpha 差异像素数','失败项','回执原件','回执 SHA256'],items);
 const values=csv(['卡号','受调参数','读取顺序','回读','自动黑场','自动白场','除受调主参数外的联动项','联动值'],checks);
 const files=[[imports,encoded],[child(target,'逐项实测索引.csv'),grid],[child(target,'实测参数联动.csv'),values]];
 for(const [f,s] of files){
  if(fs.existsSync(f)&&fs.readFileSync(f,'utf8')===s)continue;
  if(check)throw Error('派生索引不一致 '+f);
  fs.writeFileSync(f,s,{encoding:'utf8',flush:true});
 }
 console.log(JSON.stringify({verified:rows.length,run:summary.run,content:summary.content,report:data.hash,priorDifferences:summary.priorDifferences}));
}
module.exports={trust,publish};
if(require.main===module)publish(trust(...process.argv.slice(2,6)),process.argv.includes('--check'));
