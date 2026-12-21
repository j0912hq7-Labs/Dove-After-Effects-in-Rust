'use strict';
// Offline-only reader. Completed batches are immutable. Every PNG must
// have one unique successful receipt in that very panel/AE session.
const {A,fs,path,read,sha,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs'),m=require('./legacy-chart-metric.cjs');
const q=require('./legacy-chart-finish.cjs'),d=require('./legacy-chart-alpha51.cjs');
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
 const records=names.filter(n=>/^\d{5}-[^.]+\.json$/.test(n)),acks=new Map(),tickets=[],updates=[],builds=[],removed=[];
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
    A.ok(s.plan.cards.includes(preset.id));A.equal(data.targetId,targetId);A.equal(!!data.adapter,preset.id==='gradientwipe');
    for(const [k,v] of Object.entries(params)){
     A.ok(Math.abs(v-data.params[k])<.0001,name+' '+k);
    }
    updates.push({record:name,id:data.instanceUid,params,preset:preset.id});
   
   }
   if(op==='build')builds.push([r.req.preset.id,data.targetId,data.instanceUid]);
   if(op==='remove'){A.equal(data.removed,true);removed.push(r.req.targetId);}
   continue;
  }
  if(op==='waitShot'){A.equal(data.shot.job,r.job.id);A.equal(!!data.analysis,s.plan.analysis);continue;}
  const req=r.request;A.equal(req.epoch,epoch);A.equal(req.session,s.session);A.equal(req.tag,plan.tag);
  A.equal(req.content,content);A.equal(req.op,op);A.ok(same(req.main,original.main)&&same(req.proof,root)&&same(req.trial,s.trial));
  if(['reopen','restore','create'].includes(op)){
   const doc=data.doc||data;A.ok(doc.epoch&&doc.epoch!==epoch);epoch=doc.epoch;
   A.equal(doc.content,content);A.equal(doc.session,s.session);
  }
  if(!req.output)continue;
  const base=path.basename(req.output);A.ok(!acks.has(base)&&same(file(base),req.output)&&same(data.output,req.output));
  A.ok(['frame','alphaRead'].includes(op));A.equal(data.frame,req.frame);A.equal(data.epoch,req.epoch);
  if(op==='frame'){
   A.equal(data.comp,req.ids.shot);A.equal(data.bpc,8);A.deepEqual(data.target,req.target);
  }else{
   A.equal(data.shot,req.ids.shot);A.equal(data.comp,data.trace.id);A.equal(data.uid,req.target.uid);
   A.equal(data.view,req.view);A.ok(s.plan.variants.includes(req.view));
  }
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
 A.equal(s.sets.length,1);A.equal(s.sets[0].kind,'translucent');
 A.deepEqual(builds.map(v=>v[0]),s.plan.cards);A.deepEqual(builds.map(v=>v[1]),removed);
 const source=get('raw.png',null,s.original);A.equal(s.original.min,128);A.equal(s.original.alpha,51200);
 const rows=[],flags=[],byId=new Map(builds.map(([id,layer,uid])=>[id,{layer,uid}]));
 const expected=[];
 for(const id of s.plan.cards){
  const adapter=id==='gradientwipe',{uid}=byId.get(id);
  const fields=[{master:0},{master:100}];
  for(const n of s.plan.frames)for(const v of s.plan.variants){
   if(adapter||['host','source','host-only','uncollapsed','out','again'].includes(v))
    expected.push(id+'-neutral-'+v+'-'+n);
  }
  for(const k of ['off','restored'])expected.push(id+'-'+k+'-host-18');
  if(adapter){
   fields.push({rgb:75},{finishHighlights:1},{rgb:0,finishExposure:1});
   for(const k of ['full','high','ev'])for(const v of ['host','host-only','out'])expected.push(id+'-'+k+'-'+v+'-18');
  }
  A.deepEqual(updates.filter(t=>t.id===uid&&t.preset===id).map(t=>t.params),fields);
  const back=json(id+'-removed');
  A.equal(get(id+'-removed.png',null,back).meta.rgba,source.meta.rgba);
 }
 A.deepEqual(s.items.map(i=>i.key),expected);
 for(const item of s.items){
  const {key,id,name,view,frame,uid,meta}=item,proof=acks.get(meta.file),pair=byId.get(id);
  A.equal(key,[id,name,view,frame].join('-'));A.equal(meta.file,key+'.png');
  A.equal(pair.uid,uid);A.equal(pair.layer,proof.req.target.id);A.equal(proof.req.target.type,id);
  A.equal(frame,proof.req.frame);A.equal(view,proof.req.view);
  A.deepEqual(proof.data,item.ack);A.deepEqual(json('sample-'+key),item);
  const dst=get(meta.file,uid,meta,'alphaRead');
  const delta=m.compare(source.data,dst.data),signal=q.signals(dst.data,source.data),pixels=d.measures(dst.data);
  A.deepEqual(delta,item.delta);A.deepEqual(signal,item.signal);A.deepEqual(pixels,item.pixels);
  if(delta.alpha)flags.push({id:key,reason:'透明度有差异'});
  if(view==='source')A.equal(meta.rgba,source.meta.rgba);
  if(view==='again')A.equal(meta.rgba,rows.find(v=>v.id===id&&v.frame===frame&&v.name===name&&v.view==='host').rgba);
  const byAlpha={};
  for(let i=3;i<dst.data.length;i+=4){const a=dst.data[i];byAlpha[a]=(byAlpha[a]||0)+1;}
  rows.push({id,key,name,view,frame,file:meta.file,rgba:meta.rgba,delta,signal,byAlpha,
   extrema:pixels.extrema,excess:pixels.excess,loss:pixels.loss,trace:item.ack.trace});
 }
 A.equal(seen.size,s.frames);A.deepEqual(flags,s.issues);
 return {run,key,group:s.plan.group,content,root,label,session:s.session,engine:s.rust.sha,frames:s.frames,
  tickets:tickets.length,updates,source:plan.sources,original:original.sha,restored:s.returned.sha,
  rows,flags,hashes};
}
function render(r){
 const md=['# 半透明输入的逐层比对','',r.group+' · '+r.content+' / '+r.label,'',
  r.frames+' 张图像，'+r.tickets+' 条 Rust 回执，'+r.flags.length+' 项 Alpha 差异。原试验副本的文件哈希、47 层身份和返回状态一致。','',
  'Windows 8 位，640 × 360，A、B 两段完全相同。输入第 140 至 219 行为 50% 半透明，8 位直方图的目标 Alpha 为 128，其他行不透明。中部范围按 x=64…575、y=152…207，超出 127…129 计为偏差，透明度改变像素另按整帧严格相等统计。斜线或窗口运动会移动边界，故各项差异需要结合画面解读。','',
  'host 为实际主合成，host-only 隐藏原始 A、B，source 只留原始 A、B，uncollapsed 临时关闭主层折叠。out 为内部输出，out-isolated 单独保留适配及调整层，out-bottom 隐藏适配。adapter、art、input-a、input-b 分别为适配、艺术合成和两路输入。again 确认旁路结束后主合成恢复原值。','',
  '|卡片与取样位置|Alpha 改变像素|中部最小值|中部最大值|中部过实|中部过透|RGB 绝对均差|',
  '|---|---:|---:|---:|---:|---:|---:|'];
 for(const row of r.rows)md.push('|'+[row.key,row.delta.alpha,...row.extrema,row.excess,row.loss,row.delta.mae].join('|')+'|');
 md.push('','每帧原生图层状态、Alpha 直方图、文件 SHA-256 和图像计量见逐帧复核。只有 host 是正常产品输出，其他旁路仅作归因。','');
 return {'半透明实测.md':md.join('\n'),'逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function main(){
 const [run,key]=process.argv.slice(2),verify=process.argv.includes('--check');
 const result=audit(run,key),docs=render(result),dir=path.join(out,'半透明追踪-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!verify)fs.mkdirSync(dir,{recursive:true});
 for(const [name,data] of Object.entries(docs)){
  const f=child(dir,name);
  if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(data));
  else fs.writeFileSync(f,data,{flag:'wx'});
 }
 console.log(dir,result.frames,result.flags.length);
}
module.exports={audit,render};if(require.main===module)main();
