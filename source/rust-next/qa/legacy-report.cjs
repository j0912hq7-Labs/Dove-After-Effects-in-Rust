'use strict';
// Offline replay. Never imports the native connection. A partial result keeps
// all missing IDs and cannot be presented as a complete pass.
const {fs,path,A,sha,read,child,manifestSHA,playlist,csv,changed,compare,current}=require('./legacy-plan.cjs');
const {completed,journal,now}=require('./legacy-proof.cjs');
const {sequence}=require('./legacy-frames.cjs');
const {lowPriority}=require('./legacy-baseline.cjs');
const text=v=>v===undefined?'':JSON.stringify(v);
function evidence(proof,g,c){
 const {dir,rec}=proof;
 A.match(rec.audit,/^open-\d+\.json$/);
 const op=read(child(path.resolve(dir,'../..'),rec.audit));
 A.equal(op.doc.epoch,rec.epoch);A.equal(op.doc.session,rec.session);A.equal(op.content,rec.content);
 A.equal(op.source,g.parent);A.equal(op.project,g.proof.source);
 A.deepEqual(op.audit.cards.map(a=>a.uid),g.cards.map(x=>x.identity.uid));
 const original=op.audit.cards.find(a=>a.card===c.card);
 A.deepEqual(original,rec.before);
 A.equal(rec.beforeRemove.uid,c.identity.uid);A.equal(rec.beforeRemove.target,c.before.target);
 const cnt=new Set();
 for(const e of rec.calls){
  A.ok(e.ticket.id&&!cnt.has(e.ticket.id));cnt.add(e.ticket.id);
  A.equal(e.req.compId,c.before.comp);A.equal(e.req.expect.projectKey,rec.epoch);
  A.equal(e.reply.targetId,e.req.targetId);
  if(e.action==='remove'){A.equal(e.reply.removed,true);A.equal(e.reply.targetId,c.before.rig||c.before.target);}
  else{
   A.equal(e.reply.compId,c.before.comp);A.equal(e.reply.state,'ready');
   if(c.before.rig)A.equal(e.reply.rig.id,c.before.rig);
   else A.equal(e.reply.instanceUid,c.identity.uid);
  }
 }
 const controls=rec.calls.filter(e=>e.action==='update'&&e.req.params);
 A.equal(controls.length,3);
 for(const [i,e] of controls.entries()){
  const next=rec.calls[rec.calls.indexOf(e)+1];
  A.equal(next.action,'read');A.equal(e.req.params[c.ref.knob],rec.edits[i].asked);
  A.equal(e.reply.params[c.ref.knob],rec.edits[i].echo);A.equal(next.reply.params[c.ref.knob],rec.edits[i].read);
 }
 for(const key of c.groups){
  const row=read(child(dir,key+'.json'));
  A.deepEqual(row.images,rec.images[key]);A.equal(row.response.comp,c.before.comp);
  A.equal(row.response.target,c.before.target);
  if(key==='removed')A.ok(row.response.removed&&compare(row.response.layers,JSON.parse(c.before.orig)));
  else A.equal(row.response.uid,c.identity.uid);
 }
}
function assess(c,rec,pixels){
 const old=c.before.after.params,prior=c.replay.loaded.params,live=rec.loaded.params,before=c.before;
 const origin=changed(old,live),previous=changed(prior,live),stats=pixels.stats;
 const legacyRoto=c.ref.kind==='roto'&&old.durationFrames===20&&live.durationFrames===12&&
  before.capture?.[1]-before.capture?.[0]===11;
 const flags=[],notes=[];const check=(ok,s)=>{if(!ok)flags.push(s);};
 check(rec.before.uid===c.identity.uid&&rec.loaded.targetId===before.target&&rec.loaded.compId===before.comp,'实例身份');
 check(rec.loaded.mode===c.ref.kind&&rec.loaded.state==='ready'&&rec.restored.state==='ready','实例状态');
 check(!origin.missing.length,'原参数缺失');
 check(!origin.changed.some(k=>k!=='durationFrames'||!legacyRoto),'原参数改变');
 check(!previous.missing.length&&!previous.changed.length,'与前轮读取值不符');
 check(compare(live,rec.restored.params),'还原值不一致');
 check(compare(rec.removed.layers,JSON.parse(before.orig)),'移除后原层不符');
 const intended=[c.ref.lo,c.ref.hi,c.ref.back];
 check(rec.edits.length===3&&rec.edits.every((x,i)=>x.same&&x.ok&&x.knob===c.ref.knob&&x.asked===intended[i]&&x.echo===x.asked&&x.read===x.asked),'参数回读');
 check(stats.applied.maxPixels>0,'原效果无变化');
 check(stats.opened.maxPixels===0,'重开画面变化');
 check(stats.range.maxPixels>0,'低高值无像素变化');
 check(stats.reset.maxPixels===0,'还原残差');
 check(stats.removed.maxPixels===0,'移除残差');
 if(c.ref.optIn) {
  check(rec.loaded.similarityMode==='relative'&&rec.direct?.similarityMode==='direct'&&rec.relative?.similarityMode==='relative','相似度切换');
  check(!stats.direct.maxPixels&&!stats.relative.maxPixels&&compare(live,rec.relative?.params),'相似度切换残差');
 }
 if(legacyRoto)notes.push('旧标注 20 帧，实际捕获 12 帧，按 12 帧读取');
 if(pixels.variations.length)notes.push('与前轮有 '+pixels.variations.length+' 个采样帧不同');
 if(previous.added.length)notes.push('较前轮新增 '+previous.added.length+' 个参数');
 const keys=[...new Set([...Object.keys(old),...Object.keys(prior),...Object.keys(live)])];
 const fields=keys.filter(k=>!compare(old[k],live[k])||!compare(prior[k],live[k])).map(k=>({
  key:k,source:old[k],prior:prior[k],current:live[k],kind:legacyRoto&&k==='durationFrames'?'按旧捕获窗口更正':
   !(k in live)?'缺失':!(k in old)?'新增':'改变'}));
 return {id:c.card,flags,notes,origin,previous,fields};
}
function layout(run,content){
 A.match(run,/^ae5\d\d$/);
 const localRoot=process.env.DOVE_LAB&&path.resolve(process.env.DOVE_LAB,run);
 const disk=localRoot&&path.join(localRoot,'cep-stage.json');
 const meta=read(disk&&fs.existsSync(disk)?disk:child(current,run+'/cep-stage.json'));
 A.equal(meta.run,run);if(localRoot)A.equal(localRoot,meta.output);
 const cfg={run,content:content||meta.content};A.match(cfg.content,/^[a-f0-9]{8}$/);
 const official=child(current,run+'/legacy/'+cfg.content);
 const lab=localRoot&&child(localRoot,'legacy/'+cfg.content);
 const local=localRoot&&child(localRoot,'pending/legacy/'+cfg.content);
 const useLocal=local&&fs.existsSync(local)&&(process.env.DOVE_WRITE_LOCAL==='1'||!fs.existsSync(official));
 const loc={official,local,lab,proof:useLocal?local:official};
 A.ok(fs.existsSync(loc.proof),'未找到该构建的历史实例证据');
 return {loc,cfg};
}
function report({loc,cfg}){
 const groups=playlist(),rows=[],frames=[],edits=[],proofs=[],different=[],fields=[],calls=[],cases=[],pending=[],seen=new Set();
 const sw=loc.lab&&fs.existsSync(loc.lab)?journal(loc.lab).state():null;
 for(const g of groups){
  let n=0;
  for(const c of g.cards){
   const proof=completed(loc,g,c,cfg,false);
   if(!proof){pending.push(c.card);continue;}
   n++;
   evidence(proof,g,c);
   const pixels=sequence(c,proof),{stats,images,variations}=pixels;
   const {rec,m}=proof,val=assess(c,rec,pixels),b=c.before,x=c.ref;
   const rel=[g.id,c.card,m.attempt].join('/');
   cases.push({...val,group:g.id,source:g.parent,digest:m.digest,attempt:m.attempt,stats,changes:variations});
   rows.push([g.parent,g.id,c.card,x.name,x.kind,b.comp,b.target,c.identity.uid,b.rig||'',c.identity.rigUid||'',
    rec.session,rec.epoch,x.knob,stats.opened.maxPixels,stats.range.maxPixels,stats.reset.maxPixels,stats.removed.maxPixels,
    stats.direct?.maxPixels,stats.relative?.maxPixels,variations.length,val.flags.join('、')||'通过',val.notes.join('、'),rel,m.digest]);
   for(const [j,d] of stats.opened.list.entries()){
    frames.push([g.id,c.card,d.f,stats.applied.list[j].pixels,d.pixels,d.sum,d.max,d.alpha,stats.reset.list[j].pixels,stats.removed.list[j].pixels,
     stats.direct?.list[j].pixels,stats.relative?.list[j].pixels,stats.range.list.find(y=>y.f===d.f)?.pixels]);
   }
   for(const d of rec.edits)edits.push([g.id,c.card,c.identity.uid,x.label,d.knob,d.name,d.expected,d.asked,d.echo,d.read,d.same,d.ok&&d.expected===d.asked]);
   const proofRow=d=>[g.id,c.card,d.name,d.f,d.reference,d.refSHA,d.refRGBA,rel+'/'+d.file,d.sha,d.rgba];
   for(const d of images)proofs.push(proofRow(d));
   for(const d of variations)different.push([...proofRow(d),d.pixels,d.sum,d.max,d.alpha]);
   for(const d of val.fields)fields.push([g.id,c.card,d.key,d.kind,text(d.source),text(d.prior),text(d.current)]);
   for(const d of rec.calls){
    const e=d.ticket,key=rec.session+'|'+rec.rust.pid+'|'+e.id;
    A.ok(!seen.has(key),'重复 Rust 回执 '+key);seen.add(key);
    calls.push([g.id,c.card,rec.session,rec.epoch,rec.rust.pid,rec.rust.sha,e.id,e.seq,d.action,d.req.compId,d.req.targetId,e.rustMs,e.totalMs,e.code||'成功']);
   }
  }
  if(n)console.log(g.id,'verified',n,'/',g.cards.length);
 }
 const flags=cases.filter(c=>c.flags.length).map(c=>c.id),summary={
  scope:'本轮隔离副本的 AE 经 CEP 和 Rust 往返记录。只统计有完整图像、宿主回执和独立 UID 核对的实例。',
  generated:now(),run:cfg.run,content:cfg.content,manifestSHA,source:'50e91b87',previous:'b9f26bb3',
  cases:cases.length,frames:frames.length,edits:edits.length,images:proofs.length,calls:calls.length,
  failed:flags,missing:pending,priorDifferences:different.length,uncertain:sw?.hold||null,active:sw?.active?.group||null,
  complete:cases.length===50&&frames.length===600&&edits.length===150&&proofs.length===2124&&calls.length===421&&!sw?.hold&&!sw?.active,
 };
 summary.passed=summary.complete&&flags.length===0;
 const parent=child(loc.proof,'reports',true),root=child(parent,'report-'+Date.now());fs.mkdirSync(root);
 const outputs={};
 function put(name,data){
  const f=child(root,name);fs.writeFileSync(f,data,{flag:'wx'});outputs[name]=sha(Buffer.from(data));
 }
 const headers=['前轮组','卡号','阶段','合成帧','旧证据路径','旧文件 SHA256','旧 RGBA SHA256','本轮相对路径','新文件 SHA256','新 RGBA SHA256'];
 put('01-逐项迁移.csv',csv(['2.8.5 工程','前轮组','卡号','名称','类型','合成','目标','UID','运镜空间','空间 UID','会话','工程代次','参数','重开最大残差','低高最大像素差','还原最大残差','移除最大残差','直接模式残差','相对模式残差','前轮差异帧数','结果','备注','本轮路径','回执 SHA256'],rows));
 put('02-逐帧对照.csv',csv(['前轮组','卡号','合成帧','原效果变化像素','重开残差像素','重开 RGBA 差总和','重开最大通道差','重开 Alpha 变化像素','还原残差像素','移除残差像素','直接模式残差','相对模式残差','低高像素差'],frames));
 put('03-调参回读.csv',csv(['前轮组','卡号','UID','控件','参数','步骤','旧值基准','请求','响应','回读','同实例','通过'],edits));
 put('04-逐图指纹.csv',csv(headers,proofs));
 put('05-前轮画面差异.csv',csv([...headers,'变化像素','RGBA 差总和','最大通道差','Alpha 变化像素'],different));
 put('06-历史参数差异.csv',csv(['前轮组','卡号','参数','差异','2.8.5','前轮','本轮'],fields));
 put('07-Rust回执.csv',csv(['前轮组','卡号','宿主会话','工程代次','运算进程','Rust SHA256','请求','序号','操作','合成','目标','Rust 毫秒','总毫秒','结果'],calls));
 put('迁移结果.json',JSON.stringify({summary,cases,outputs},null,2)+'\n');
 console.log(root,JSON.stringify(summary));
 return {summary,root};
}
module.exports={layout,report,evidence,assess};
if(require.main===module){
 lowPriority();
 const args=process.argv.slice(2),partial=args.includes('--partial');
 const {summary}=report(layout(args[0],args.slice(1).find(x=>x!=='--partial')));
 if(summary.failed.length||summary.uncertain||(!partial&&!summary.complete))process.exitCode=1;
}
