'use strict';
// Offline-only reader. Completed batches are immutable. Every PNG must
// have one unique successful receipt in that very panel/AE session.
const {A,fs,path,read,sha,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs'),m=require('./legacy-chart-metric.cjs');
const q=require('./legacy-chart-gradient.cjs'),bars=require('./legacy-chart-bands.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit(run,key){
 A.match(run,/^ae[0-9]+$/);A.match(key,/^[0-9a-f]{8}\/[a-z0-9_-]{1,28}$/);
 const [content,label]=key.split('/'),root=child(process.env.DOVE_LAB,run+'/pending/chart/'+key);
 const file=n=>child(root,n),json=n=>read(file(n+'.json')),names=fs.readdirSync(root).sort();
 const s=json('summary'),original=json('original'),plan=json('plan'),seen=new Set(),hashes={};
 A.ok(s.restored&&!s.error&&!s.cancelled&&!s.hold);A.equal(s.run,run);A.equal(s.content,content);A.equal(s.label,label);
 A.equal(s.rust.content,content);A.equal(original.session,s.session);A.equal(plan.content,content);A.deepEqual(plan.plan,s.plan);
 A.deepEqual(q.options(s.plan.group),s.plan);
 A.ok(same(root,s.proof));A.equal(original.count,47);A.equal(original.dirty,false);
 const end=names.filter(n=>/^returned-\d+\.json$/.test(n));A.equal(end.length,1);A.deepEqual(read(file(end[0])),s.returned);
 for(const k of ['main','session','sha','layers','count','time','resolution','selection','dirty','content','bpc','linear','workingSpace'])
  A.deepEqual(original[k],s.returned[k],k);
 const records=names.filter(n=>/^\d{5}-[^.]+\.json$/.test(n)),acks=new Map(),tickets=[],updates=[];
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
     if(k==='_gwInput')continue;
     A.ok(q.readBack(v,data.params[k]),name+' '+k);
    }
    updates.push({record:name,id:data.instanceUid,params,fields:data.adapter.params});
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
  if(!req.output)continue;
  const base=path.basename(req.output);A.ok(!acks.has(base)&&same(file(base),req.output)&&same(data.output,req.output));
  if(op==='guideRead'){
   A.equal(req.target.type,'gradientwipe');A.equal(data.uid,req.target.uid);
   A.equal(data.mode,req.expected.mode);A.equal(data.invert,req.expected.invert);
  }else{
   A.equal(op,'frame');A.equal(data.comp,req.ids.shot);A.equal(data.frame,req.frame);A.equal(data.bpc,8);
   A.equal(data.epoch,req.epoch);A.deepEqual(data.target,req.target);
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
 const rows=[],comparisons=[],flags=[],gains=[];
 const mark=(id,msg)=>flags.push({id,reason:msg});
 for(const set of s.sets){
  const prefix=set.kind+'-',items=s.items.filter(v=>v.set===set.kind),uid=items[0].target.uid;
  const sources={};
  for(const f of [11,17,18,24]){
   const name=prefix+'source-f'+f+'.png',meta=s.references.find(v=>v.file===name);
   A.ok(meta);sources[f]=get(name,null,meta);A.equal(meta.alpha,0);
  }
  A.equal(sources[11].meta.rgba,sources[17].meta.rgba);A.equal(sources[18].meta.rgba,sources[24].meta.rgba);
  const l=bars.meanBands(sources[17].data,false),r=bars.meanBands(sources[18].data,false);
  const expected=q.variants(set.kind,s.plan).map(v=>v[0]);if(set.kind==='levels')expected.push('saved-guide','reopened','retuned');
  A.deepEqual(items.map(v=>v.name),expected);
  const middle=v=>v.steps.find(z=>z.frame===18).rgba;
  for(const item of items){
   A.equal(item.id,prefix+item.name);A.deepEqual(json(item.id),item);A.equal(item.target.uid,uid);
   const image=get(item.guide.file,uid,item.guide,'guideRead');A.deepEqual(item.native,acks.get(item.guide.file).data);
   A.deepEqual(q.guideValues(image.data),item.guide.values);
   const row={set:set.kind,name:item.name,mode:item.native.mode,order:item.native.invert,mask:item.native.mask,soft:item.native.soft,
    max:item.native.softMax,guide:item.guide.values,frames:[],issues:[]};
   for(const f of item.steps){
    const src=sources[f.frame<18?17:18];A.equal(src.meta.sha,f.raw);
    const dst=get(f.file,uid,f);A.deepEqual(m.compare(src.data,dst.data),f.delta);
    const progress=bars.meanBands(dst.data,false).map((v,i)=>bars.projection(l[i],r[i],v));A.deepEqual(progress,f.progress);
    row.frames.push({n:f.frame,progress,alpha:f.alpha,mae:f.delta.mae,rgba:f.rgba});
   }
   row.issues=q.audit(item);A.deepEqual(row.issues,item.issues);for(const note of row.issues)mark(item.id,note);
   rows.push(row);
  }
  for(const d of q.contrast(items)){comparisons.push({...d,set:set.kind});for(const msg of d.issues)mark(prefix+d.a+'-'+d.b,msg);}
  if(set.kind==='levels'){
   if(!s.plan.analysis)for(const [op,ref] of [['undo','right'],['redo','reverse']]){
    const meta=json(prefix+op);A.equal(get(meta.file,uid,meta).meta.rgba,middle(items.find(x=>x.name===ref)));
   }
   const a=items.find(v=>v.name==='saved-guide'),b=items.find(v=>v.name==='reopened');
   A.equal(middle(a),middle(b));A.equal(a.guide.rgba,b.guide.rgba);A.deepEqual(a.fields,b.fields);
   const before=get(prefix+'before-gain.png',uid);
   A.deepEqual(json(prefix+'gain'),s.gains);
   for(const point of s.gains){
    const pair=[];
    for(const f of point.pair) {
     const image=get(f.file,uid,f),delta=m.compare(sources[f.frame].data,image.data);A.deepEqual(delta,f.delta);
     if(point.master===0&&delta.changed)mark(prefix+'gain-0-f'+f.frame,'归零未恢复原始画面');
     if(point.master===100&&f.frame===18&&before.meta.rgba!==f.rgba)mark(prefix+'gain-100','恢复强度与原画不符');
     if(f.alpha)mark(prefix+'gain-'+point.master,'不透明画面出现透明像素');
     pair.push({n:f.frame,mae:delta.mae,alpha:f.alpha});
    }
    gains.push({master:point.master,pair});
   }
  }
  A.equal(get(prefix+'removed.png',null).meta.rgba,sources[18].meta.rgba);
 }
 A.equal(seen.size,s.frames);A.deepEqual(comparisons,s.comparisons);A.deepEqual(flags,s.issues);
 return {run,key,group:s.plan.group,content,root,label,session:s.session,engine:s.rust.sha,frames:s.frames,tickets:tickets.length,updates,
  source:plan.sources,original:original.sha,restored:s.returned.sha,rows,comparisons,gains,flags,hashes};
}
function render(r){
 const md=['# 渐变擦除引导实机复核','',r.group+' · '+r.content+' / '+r.label,'',
 r.frames+' 张图像，'+r.tickets+' 条 Rust 回执，'+r.flags.length+' 项信号。原试验副本有 47 层，返回后的文件与图层身份已核对。','',
 '比较同一时间、同一素材的隐藏灰度图与最终画面。画面进度是第 18 帧的五个区域在前、后镜头色差方向上的投影，允许超过 0 至 1。端点及覆盖变化在逐帧记录里单列。','',
 '|色卡|设置|模式号|反相|通道位|羽化 / 满值|灰阶范围|画面进度|','|---|---|---:|---:|---:|---|---|---|'];
 for(const x of r.rows){
  const mid=x.frames.find(v=>v.n===18);
  md.push('|'+[x.set,x.name,x.mode,x.order,x.mask,x.soft+' / '+(x.max??'未返回'),x.guide.lo+' – '+x.guide.hi,mid.progress.map(v=>v.toFixed(3)).join(' · ')].join('|')+'|');
 }
 md.push('','## 成对比较','');
 for(const pair of r.comparisons)md.push('- '+pair.key+'，'+pair.changed+'/'+pair.deltas.length+' 帧不同，引导图'+(pair.sameMap?'一致':'不同')+'。');
 md.push('','## 需要复核的信号','');
 if(!r.flags.length)md.push('当前色卡未触发自动告警。仍需看片检验自然图像、代理、透明素材、复杂遮罩和高位深。');
 for(const f of r.flags)md.push('- '+f.id+'　'+f.reason);
 md.push('','本组属于 Windows 上的 640 × 360、8 位合成实测。模型组的输入是人造色带，只验证真实引导链路与极性，不能代替人像边缘和运镜质量评估。','');
 return {'渐变引导实测.md':md.join('\n'),'逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function main(){
 const [run,key]=process.argv.slice(2),verify=process.argv.includes('--check');
 const result=audit(run,key),docs=render(result),dir=path.join(out,'渐变引导-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!verify)fs.mkdirSync(dir,{recursive:true});
 for(const [name,data] of Object.entries(docs)){
  const f=child(dir,name);
  if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(data));
  else fs.writeFileSync(f,data,{flag:'wx'});
 }
 console.log(dir,result.frames,result.flags.length);
}
module.exports={audit,render};if(require.main===module)main();

