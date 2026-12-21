'use strict';
// Offline-only reader. Completed batches are immutable. Every PNG must
// have one unique successful receipt in that very panel/AE session.
const {A,fs,path,read,sha,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs'),m=require('./legacy-chart-metric.cjs');
const q=require('./legacy-chart-finish.cjs'),d=require('./legacy-chart-finishdiag.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit(run,key){
 A.match(run,/^ae[0-9]+$/);A.match(key,/^[0-9a-f]{8}\/[a-z0-9_-]{1,28}$/);
 const [content,label]=key.split('/'),root=child(process.env.DOVE_LAB,run+'/pending/chart/'+key);
 const file=n=>child(root,n),json=n=>read(file(n+'.json')),names=fs.readdirSync(root).sort();
 const s=json('summary'),original=json('original'),plan=json('plan'),seen=new Set(),hashes={};
 A.ok(s.restored&&!s.error&&!s.cancelled&&!s.hold);A.equal(s.run,run);A.equal(s.content,content);A.equal(s.label,label);
 A.equal(s.rust.content,content);A.equal(original.session,s.session);A.equal(plan.content,content);A.deepEqual(plan.plan,s.plan);
 A.deepEqual(d.options(s.plan.group),s.plan);
 A.ok(same(root,s.proof));A.equal(original.count,47);A.equal(original.dirty,false);
 const end=names.filter(n=>/^returned-\d+\.json$/.test(n));A.equal(end.length,1);A.deepEqual(read(file(end[0])),s.returned);
 for(const k of ['main','session','sha','layers','count','time','resolution','selection','dirty','content','bpc','linear','workingSpace'])
  A.deepEqual(original[k],s.returned[k],k);
 const records=names.filter(n=>/^\d{5}-[^.]+\.json$/.test(n)),acks=new Map(),tickets=[],updates=[],probes=[],history=[];
 for(const name of names.filter(n=>n.endsWith('.json'))){
  const f=file(name),stat=fs.lstatSync(f);A.ok(stat.isFile()&&stat.nlink===1&&!stat.isSymbolicLink());hashes[name]=sha(fs.readFileSync(f));
 }
 let epoch=original.epoch;
 for(const [index,name] of records.entries()){
  A.equal(+name.slice(0,5),index+1);const op=name.slice(6,-5),r=read(file(name)),data=r.data;
  if(r.ticket){
   A.equal(r.req.expect.projectKey,epoch);A.equal(r.ticket.action,op);A.ok(!r.ticket.query&&!r.ticket.code);tickets.push(r.ticket);
   if(op==='update'){
    const {params,preset,targetId}=r.req;
    A.equal(preset.id,'gradientwipe');A.equal(data.targetId,targetId);A.equal(data.adapter.type,preset.id);
    for(const [k,v] of Object.entries(params)){
     A.ok(Math.abs(v-data.params[k])<.0001,name+' '+k);
    }
    updates.push({record:name,id:data.instanceUid,params,fields:q.projection(data.params)});
   
   }
   continue;
  }
  if(op==='waitShot'){A.equal(data.shot.job,r.job.id);A.equal(!!data.analysis,s.plan.analysis);continue;}
  const req=r.request;A.equal(req.epoch,epoch);A.equal(req.session,s.session);A.equal(req.tag,plan.tag);
  A.equal(req.content,content);A.equal(req.op,op);A.ok(same(req.main,original.main)&&same(req.proof,root)&&same(req.trial,s.trial));
  if(['reopen','restore','create'].includes(op)){
   const doc=data.doc||data;A.ok(doc.epoch&&doc.epoch!==epoch);epoch=doc.epoch;
   A.equal(doc.content,content);A.equal(doc.session,s.session);
  }
  if(op==='finishTrace'){
   A.equal(data.uid,req.target.uid);A.equal(data.out,data.rig.out);
   probes.push({name,native:data});
  }
  if(['undo','redo','reopen'].includes(op))history.push(op);
  if(!req.output)continue;
  const base=path.basename(req.output);A.ok(!acks.has(base)&&same(file(base),req.output)&&same(data.output,req.output));
  A.equal(op,'frame');A.equal(data.comp,req.ids.shot);A.equal(data.frame,req.frame);A.equal(data.bpc,8);
   A.equal(data.epoch,req.epoch);A.deepEqual(data.target,req.target);
  acks.set(base,{op,req,data});
 }
 A.equal(epoch,s.returned.epoch);A.ok(records.at(-1).endsWith('-restore.json'));
 A.deepEqual(s.tickets,tickets);A.equal(new Set(tickets.map(v=>v.id)).size,tickets.length);
 A.equal(acks.size,s.frames);A.equal(names.filter(n=>n.endsWith('.png')).length,s.frames);
 function get(name,uid,meta,op='frame'){
  A.ok(!seen.has(name));seen.add(name);
  const ack=acks.get(name);A.equal(ack?.op,op);A.equal(ack.req.target?.uid||'',uid||'');
  const raw=m.identify(file(name));hashes[name]=raw.meta.sha;
  if(meta){
   for(const [k,v] of Object.entries(raw.meta))A.deepEqual(meta[k],v,name+' '+k);
   if(meta.frame!==undefined)A.equal(ack.req.frame,meta.frame);
   if(meta.bytesAtReply!==undefined)A.equal(ack.data.bytes,meta.bytesAtReply);
  }
  return raw;
 }
 A.equal(s.sets.length,1);A.equal(s.plan.variants.length+2,s.frames);
 A.deepEqual(updates.map(v=>v.params),[{rgb:75},{finishHighlights:1},{finishExposure:.7,finishRoll:-11.5}]);
 const uid=updates[0].id;
 for(const update of updates)A.equal(update.id,uid);
 const source=get('original-source.png',null,s.original);
 const full=get('full-dispersion.png',uid,s.full);
 const rows=[],flags=[],neutrals={};
 A.deepEqual(s.items.map(i=>i.mode),s.plan.variants);
 for(const item of s.items){
  const {meta,mode}=item;
  const time=/^(op|edge)-/.test(mode)?Number(mode.split('-').at(-1)):18;A.equal(meta.frame,time);
  A.equal(meta.file,'trial-'+mode+'.png');
  A.equal(acks.get(meta.file).req.experiment,mode);
  A.deepEqual(json('result-'+mode),item);
  const dst=get(meta.file,uid,meta);
  const delta=m.compare(source.data,dst.data),signal=q.signals(dst.data,source.data);
  A.deepEqual(delta,item.delta);A.deepEqual(signal,item.signal);
  if(mode.startsWith('edge-')){
   if(mode.startsWith('edge-neutral-'))neutrals[time]=dst.data;
   const relative=m.compare(neutrals[time],dst.data);
   A.deepEqual(item.relative,relative);
   if(relative.alpha)flags.push({id:mode,reason:'相对无光效时透明度变化'});
   if(!relative.changed&&!mode.startsWith('edge-neutral-'))flags.push({id:mode,reason:'相对无光效时 RGB 像素未变'});
  }else{
   if(delta.alpha)flags.push({id:mode,reason:'输出透明度改变'});
   if(!delta.changed)flags.push({id:mode,reason:'RGB 像素未变'});
  }
  rows.push({mode,file:meta.file,rgba:meta.rgba,frame:time,delta,signal,relative:item.relative});
 }
 A.equal(probes.length,2);A.equal(rows[s.plan.group==='finishdiag-edge'?1:0].rgba,rows.at(-1).rgba);A.deepEqual(history,['reopen']);
 const [before,after]=probes.map(v=>v.native);
 A.deepEqual(before.rig,after.rig);
 A.equal(before.guard,null);A.equal(after.guard,s.guard);
 if(after.guard)flags.push({id:'reload',reason:after.guard});
 const changes=d.diff(before,after);
 A.deepEqual(changes,s.changes);A.deepEqual(json('signature-diff'),{changes,traces:s.traces});
 A.equal(seen.size,s.frames);A.deepEqual(flags,s.issues);
 return {run,key,group:s.plan.group,content,root,label,session:s.session,engine:s.rust.sha,frames:s.frames,
  tickets:tickets.length,updates,source:plan.sources,original:original.sha,restored:s.returned.sha,
  rows,flags,changes,traces:s.traces,full:m.compare(source.data,full.data),probes:probes.map(v=>v.name),hashes};
}
function render(r){
 const md=['# 高光色散和保存重开旁路诊断','',r.group+' · '+r.content+' / '+r.label,'',
  r.frames+' 张图像，'+r.tickets+' 条 Rust 回执，'+r.flags.length+' 项信号。原试验副本的文件哈希、47 层身份和返回状态一致。','',
  '本组只在 Windows 的 640 × 360、8 位合成中比较。各项试验只临时调整红蓝两层，所有调整在同一脚本内复原，最后一帧与初始产品输出相同。无变化或透明度受损均计为信号。','',
  ...(r.group.startsWith('finishdiag-opacity')?[
   '每组末尾数字是实际采样帧。product 为现有产品，red 只留红色层，noalpha 移除自读 Alpha，normal 采用普通混合。fullgain 及后续四种混合试验使两层保持 100% 不透明度，gain 用线性曝光衰减，blend 和 inverse 比较原生混合方向，composite 和 calculations 分别使用原图复合和通道计算。','',
  ]:[]),
  ...(r.group==='finishdiag-edge'?[
   '差异像素按当帧临时禁用两层得到的中性图比较。neutral 为中性对照，product 为产品，notransform 暂停位移，preserve 保留透明度，self 指定同层为透明度来源，cc 是仅用于诊断的原图复合各档。末列显示实测中灰带透明度，在 8 位原图中应为 128。','',
  ]:[]),
  '|设置|RGB 改变像素|Alpha 改变像素|暗区绝对差|亮区绝对差|红向右|蓝向左|中部 Alpha|',
  '|---|---:|---:|---:|---:|---:|---:|---:|'];
 for(const row of r.rows){
  const z=row.signal;
  const delta=row.relative||row.delta;
  md.push('|'+[row.mode,delta.changed,delta.alpha,z.dark,z.bright,z.red,z.blue,z.matte].join('|')+'|');
 }
 md.push('','## 重开差异','');
 if(!r.changes.length)md.push('没有发现属性差异。');
 for(const f of r.changes)md.push('- 角色 '+f.layer+'，属性 '+f.field+'，保存前 '+JSON.stringify(f.from)+'，保存后 '+JSON.stringify(f.to)+'。');
 md.push('','## 需要复核的信号','');
 for(const f of r.flags)md.push('- '+f.id+'　'+f.reason);
 md.push('','各文件的 SHA-256、签名比较和测量值见逐帧复核。仅凭旁路有效不能认定正式产品已修复。','');
 return {'旁路实测.md':md.join('\n'),'逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function main(){
 const [run,key]=process.argv.slice(2),verify=process.argv.includes('--check');
 const result=audit(run,key),docs=render(result),dir=path.join(out,'高光旁路-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!verify)fs.mkdirSync(dir,{recursive:true});
 for(const [name,data] of Object.entries(docs)){
  const f=child(dir,name);
  if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(data));
  else fs.writeFileSync(f,data,{flag:'wx'});
 }
 console.log(dir,result.frames,result.flags.length);
}
module.exports={audit,render};if(require.main===module)main();



