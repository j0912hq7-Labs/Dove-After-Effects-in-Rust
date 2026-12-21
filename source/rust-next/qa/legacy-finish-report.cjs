'use strict';
// Offline-only reader. Completed batches are immutable. Every PNG must
// have one unique successful receipt in that very panel/AE session.
const {A,fs,path,read,sha,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs'),m=require('./legacy-chart-metric.cjs');
const q=require('./legacy-chart-finish.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit(run,key,archive=false){
 A.match(run,/^ae[0-9]+$/);A.match(key,/^[0-9a-f]{8}\/[a-z0-9_-]{1,28}$/);
 const [content,label]=key.split('/'),origin=child(process.env.DOVE_LAB,run+'/pending/chart/'+key);
 const root=archive?child(path.dirname(out),run+'/chart/'+key):origin;
 const file=n=>child(root,n),json=n=>read(file(n+'.json')),names=fs.readdirSync(root).sort();
 // Explicitly preserve the first failed Windows trial. This evidence is
 // never accepted as a completed trial or substituted for a later result.
 const firstConflict=run==='ae501'&&key==='3cba135b/fp1',fourReads=run==='ae501'&&key==='ecb82ae2/fp4';
 const undoFailure=fourReads||(run==='ae501'&&key==='ecb82ae2/fp3');
 const failed=firstConflict||undoFailure;
 const s=json(firstConflict?'interrupted-1797718792558':fourReads?'interrupted-1797726378821':undoFailure?'interrupted-1797725436936':'summary'),original=json('original'),plan=json('plan'),seen=new Set(),hashes={};
 if(undoFailure){
  A.match(s.error,/finishExposure: -1,[\r\n]+- +finishExposure: 1,/);A.equal(s.frames,19);A.equal(s.issues.length,0);
  A.equal(s.items.length,3);A.equal(s.plan.group,'finish-pilot');A.ok(!names.includes('summary.json'));
 }else if(firstConflict){
  A.match(s.error,/finishRead Error: .*手动修改/);A.equal(s.frames,61);A.equal(s.issues.length,4);
  A.equal(s.items.length,11);A.equal(s.plan.group,'finish-pilot');
 }else A.ok(!s.error);
 A.ok(s.restored&&!s.cancelled&&!s.hold);A.equal(s.run,run);A.equal(s.content,content);A.equal(s.label,label);
 A.equal(s.rust.content,content);A.equal(original.session,s.session);A.equal(plan.content,content);A.deepEqual(plan.plan,s.plan);
 A.deepEqual(q.options(s.plan.group),s.plan);
 A.ok(same(origin,s.proof));A.equal(original.count,47);A.equal(original.dirty,false);
 const end=names.filter(n=>/^returned-\d+\.json$/.test(n));A.equal(end.length,1);A.deepEqual(read(file(end[0])),s.returned);
 for(const k of ['main','session','sha','layers','count','time','resolution','selection','dirty','content','bpc','linear','workingSpace'])
  A.deepEqual(original[k],s.returned[k],k);
 const records=names.filter(n=>/^\d{5}-[^.]+\.json$/.test(n)),acks=new Map(),tickets=[],updates=[],probes=[],history=[];
 for(const name of names.filter(n=>n.endsWith('.json'))){
  const f=file(name),stat=fs.lstatSync(f);A.ok(stat.isFile()&&stat.nlink===1&&!stat.isSymbolicLink());hashes[name]=sha(fs.readFileSync(f));
 }
 let epoch=original.epoch;
 const historyReads=[],historyLog=[];
 for(const [index,name] of records.entries()){
  if(firstConflict&&index===106)A.equal(name,'00108-restore.json');
  else A.equal(+name.slice(0,5),index+1);
  const op=name.slice(6,-5),r=read(file(name)),data=r.data;
  if(r.ticket){
   A.equal(r.req.expect.projectKey,epoch);A.equal(r.ticket.action,op);A.ok(!r.ticket.query&&!r.ticket.code);tickets.push(r.ticket);
   if(op==='read'){
    A.equal(data.targetId,r.req.targetId);A.equal(q.retained(data.params),s.retained);
    historyReads.push({name,uid:data.instanceUid,sig:data.sig,fields:q.projection(data.params)});
   }
   if(op==='update'){
    const {params,preset,targetId}=r.req;
    A.equal(preset.id,'gradientwipe');A.equal(data.targetId,targetId);A.equal(data.adapter.type,preset.id);
    for(const [k,v] of Object.entries(params)){
     A.ok(Math.abs(v-data.params[k])<.0001,name+' '+k);
    }
    updates.push({record:name,id:data.instanceUid,params,fields:q.projection(data.params)});
   A.equal(q.retained(data.params),s.retained);
   }
   continue;
  }
  if(op==='waitShot'){A.equal(data.shot.job,r.job.id);A.equal(!!data.analysis,s.plan.analysis);continue;}
  const req=r.request;A.equal(req.epoch,epoch);A.equal(req.session,s.session);A.equal(req.tag,plan.tag);
  A.equal(req.content,content);A.equal(req.op,op);A.ok(same(req.main,original.main)&&same(req.proof,origin)&&same(req.trial,s.trial));
  if(['reopen','restore','create'].includes(op)){
   const doc=data.doc||data;A.ok(doc.epoch&&doc.epoch!==epoch);epoch=doc.epoch;
   A.equal(doc.content,content);A.equal(doc.session,s.session);
  }
  if(op==='finishRead'){
   A.equal(data.uid,req.target.uid);A.equal(data.exists,req.expected.rig);
   if(req.expected.ids)A.deepEqual(req.expected.ids,data.ids);
   if(req.expected.out)A.equal(req.expected.out,data.out);
   if(data.exists)A.deepEqual(data.knots.map(v=>v.frame),req.expected.frames);
   probes.push({name,expected:req.expected,native:data});
  }
  if(['undo','redo','reopen'].includes(op))history.push(op);
  if(op==='finishFocus'||op==='finishHistory'){
   const {state,check}=data;A.equal(state.epoch,epoch);A.equal(state.id,req.ids.shot);
   A.equal(state.target,req.target.id);A.equal(state.uid,req.target.uid);A.equal(check.uid,req.target.uid);
   A.equal(check.out,req.expected.out);A.deepEqual(check.ids,req.expected.ids);A.equal(check.knots.length,1);
   A.equal(check.knots[0].frame,18);A.ok(Math.abs(check.knots[0].ev-req.expected.fields.finishExposure)<.0001);
   if(op==='finishFocus')A.notEqual(state.focus,false);
   historyLog.push({name,op,direction:req.direction,state,ev:check.knots[0].ev,fields:req.expected.fields});
  }
  if((op==='undo'||op==='redo')&&req.armed){
   const prev=historyLog.at(-1);A.equal(prev.op,'finishFocus');A.equal(prev.direction,op);A.deepEqual(prev.state,req.armed);
   A.equal(data.command,op==='undo'?16:2035);A.equal(data.epoch,epoch);A.equal(data.id,req.ids.shot);
   for(const k of ['epoch','id','uid','target','revision'])A.equal(data.before[k],req.armed[k]);
   historyLog.push({name,op,direction:op,command:data.command,before:data.before.revision,revision:data.revision,fields:req.expected.fields});
  }
  if(!req.output)continue;
  const base=path.basename(req.output);A.ok(!acks.has(base)&&same(path.join(origin,base),req.output)&&same(data.output,req.output));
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
 const rows=[],flags=[],items=s.items,byName=Object.fromEntries(items.map(i=>[i.name,i]));
 const mark=(id,reason)=>flags.push({id,reason});
 A.equal(s.sets.length,1);
 const set=s.sets[0],prefix=set.kind+'-',uid=items[0].target.uid;
 const real={},namesWanted=[...q.patches(s.plan).map(v=>v[0]),'reopened','retuned',...s.plan.levels.map(z=>'gain-'+z)];
 A.deepEqual(items.map(v=>v.name),failed?namesWanted.slice(0,undoFailure?3:11):namesWanted);
 A.equal(probes.length,items.length);A.deepEqual(history,undoFailure?['undo']:['undo','redo','reopen']);
 A.ok(historyReads.every(v=>v.uid===uid));
 if(undoFailure){
  A.equal(records.length,fourReads?41:36);
  if(fourReads)A.deepEqual(records.slice(-8),['00034-finishFocus.json','00035-undo.json','00036-read.json','00037-read.json','00038-read.json','00039-read.json','00040-finishHistory.json','00041-restore.json']);
  else A.deepEqual(records.slice(-3),['00034-undo.json','00035-read.json','00036-restore.json']);
  A.deepEqual(historyReads.map(r=>+r.name.slice(0,5)),fourReads?[10,19,27,36,37,38,39]:[10,19,27,35]);
  A.deepEqual(historyReads.map(r=>r.fields.finishExposure),fourReads?[0,1,-1,-1,-1,-1,-1]:[0,1,-1,-1]);
  for(const v of historyReads.slice(3))A.equal(historyReads[2].sig,v.sig);
  A.notEqual(historyReads[1].sig,historyReads[2].sig);
  A.deepEqual(json(fourReads?'00035-undo':'00034-undo').request.expected.fields,historyReads[2].fields);
 }
 if(fourReads){
  A.deepEqual(historyLog.map(e=>e.op),['finishFocus','undo','finishHistory']);
  for(const e of historyLog){
   A.deepEqual(e.fields,byName.reduce.fields);
   if(e.state){A.equal(e.state.active,true);A.equal(e.state.revision,3210);A.equal(e.ev,-1);}
   else{A.equal(e.command,16);A.equal(e.before,3210);A.equal(e.revision,3210);}
  }
 }else if(historyLog.length){
  A.deepEqual(historyLog.map(e=>e.op),['finishFocus','undo','finishHistory','finishFocus','redo','finishHistory']);
  for(const [i,e] of historyLog.entries()){
   A.equal(e.direction,i<3?'undo':'redo');
   A.deepEqual(e.fields,i===2||i===3||i===4?byName.boost.fields:byName.reduce.fields);
  }
 }
 if(!failed)A.equal(s.frames,11+q.patches(s.plan).length*s.plan.frames.length+s.plan.levels.length*3);
 const requests=[...q.patches(s.plan).slice(1).map(v=>v[1]),{finishExposure:-.3},...s.plan.levels.map(master=>({master}))];
 A.deepEqual(updates.map(v=>v.params),failed?requests.slice(0,undoFailure?2:10):requests);
 for(const f of [11,17,18,24]){
  const name=prefix+'source-f'+f+'.png',meta=s.references.find(v=>v.file===name);
  real[f]=get(name,null,meta);
  A.equal(real[f].meta.rgba,real[11].meta.rgba);A.equal(meta.alpha,s.plan.alpha?51200:0);
 }
 let index=0;
 const mid=v=>v.steps.find(r=>r.frame===18);
 for(const [i,item] of items.entries()){
  A.equal(item.id,prefix+item.name);A.equal(item.set,set.kind);A.equal(item.target.uid,uid);A.equal(item.retained,s.retained);
  A.deepEqual(json(item.id),item);A.deepEqual(item.fields,probes[i].expected.fields);A.deepEqual(item.native,probes[i].native);
  if(item.name==='reopened'){
   A.deepEqual(item.fields,byName.mixed.fields);A.deepEqual(item.native.ids,byName.mixed.native.ids);
   A.equal(item.native.out,byName.mixed.native.out);A.equal(mid(item).rgba,mid(byName.mixed).rgba);
  }else if(i>0){
   const u=updates[index++];A.deepEqual(item.fields,u.fields);A.equal(u.id,uid);
  }
  A.deepEqual(item.steps.map(v=>v.frame),probes[i].expected.frames);
  const row={name:item.name,fields:item.fields,proof:probes[i].name,ids:item.native.ids,out:item.native.out,steps:[],issues:[]};
  for(const f of item.steps){
   A.equal(f.file,item.id+'-f'+f.frame+'.png');
   const src=real[f.frame<18?17:18];A.equal(src.meta.sha,f.raw);
   const dst=get(f.file,uid,f);A.deepEqual(m.compare(src.data,dst.data),f.delta);
   const z=q.signals(dst.data,src.data);A.deepEqual(z,f.measure);
   const knot=item.native.knots.find(v=>v.frame===f.frame)||null;
   row.steps.push({frame:f.frame,rgba:f.rgba,png:f.file,knot,measure:z,delta:f.delta,markError:f.markError??null});
  }
  row.issues=q.audit(item,i?items[0]:null,s.plan.alpha);A.deepEqual(row.issues,item.issues);
  for(const note of row.issues)mark(item.id,note);
  if(item.name==='high'&&mid(item).rgba===mid(byName.full).rgba)mark(item.id,'仅高光与全画面色散完全相同');
  rows.push(row);
 }
 A.equal(index,updates.length);
 if(!failed)A.deepEqual(byName['gain-100'].steps.map(v=>v.rgba),byName.retuned.steps.map(v=>v.rgba));
 if(!undoFailure)for(const [op,ref] of [['undo','boost'],['redo','reduce']]){
  const meta=json(prefix+op);A.equal(get(meta.file,uid,meta).meta.rgba,mid(byName[ref]).rgba);
 }
 if(!failed)A.equal(get(prefix+'removed.png',null).meta.rgba,real[18].meta.rgba);
 A.equal(seen.size,s.frames);A.deepEqual(flags,s.issues);
 return {run,key,complete:!failed,error:s.error,group:s.plan.group,content,root,label,session:s.session,engine:s.rust.sha,frames:s.frames,
  tickets:tickets.length,updates,source:plan.sources,original:original.sha,restored:s.returned.sha,retained:s.retained,rows,flags,hashes,
  undoFailure,fourReads,historyReads,historyLog};
}
function render(r){
 const md=['# 曝光、钟摆和色散实机复核','',r.group+' · '+r.content+' / '+r.label,'',
  r.frames+' 张图像，'+r.tickets+' 条 Rust 回执，'+r.flags.length+' 项检测信号。已核对试验副本的文件哈希、47 层身份和返回状态。','',
  '两段源画面完全相同。表格列出第 18 帧原生曝光值、灰区和透明度，红蓝两栏是两侧目标通道与另一通道的亮度差。暗区和亮区是对照原图的 RGB 绝对差均值。定位误差取该设置全部采样帧的最大值。','',
  '|设置|EV|主强度|中灰|中部 Alpha|暗区|亮区|红向右|蓝向左|定位误差 px|',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|'];
 for(const row of r.rows){
  const m=row.steps.find(v=>v.frame===18),d=m.measure;
  const errs=row.steps.map(v=>v.markError).filter(v=>v!==null);
  const n=x=>Number.isFinite(x)?x.toFixed(3):'—';
  md.push('|'+[row.name,n(m.knot?.ev),n(m.knot?.m),n(d.gray),n(d.matte),n(d.dark),n(d.bright),n(d.red),n(d.blue),errs.length?n(Math.max(...errs)):'—'].join('|')+'|');
 }
 md.push('','## 保持与恢复','',
  r.complete?'同一批次逐项核对控件回读、非目标参数校验值、撤销和重做帧、保存重开后的图层身份与画面，以及归零后恢复主强度的三张对照帧。末次删除回到原始源画面。':
  r.fourReads?'本轮中断，未通过。第 34 步确认活动合成与原生曝光 −1，第 35 步发送一次撤销。之后四次只读检查的参数和签名保持不变。第 40 步仍读到原生曝光 −1。合成视图前后均处于活动状态，项目修订号保持 3210。没有证据证明撤销生效，未重发或进行重做。第 41 步已还原。':
  r.undoFailure?'本轮中断，未通过。第 18、26 步分别把曝光设为 +1 和 −1，原生属性及成片符合各自设置。第 34 步发送一次撤销指令，之后读数仍为 −1，且签名与撤销前完全相同。旧回执只记录了文档身份，缺少焦点和项目修订信息，无法从该批判定命令是否执行。未重发、未作重做或重开，已于第 36 步恢复原试验副本。':
  '本轮中断，未通过。保存重开后第 107 步拒绝了只读检查。未取得重开帧、重新微调、主强度归零或删除帧。第 108 步已恢复原试验副本。已核对其余回执并保留原始故障。'+r.error,'',
  '保留参数 SHA-256 为 '+r.retained+'。','',
  '## 需要复核的信号','');
 if(!r.flags.length)md.push(r.complete?'当前色卡没有触发自动信号。':'已取得的图像没有额外画面信号，历史操作未通过。');
 for(const f of r.flags)md.push('- '+f.id+'　'+f.reason);
 md.push('','实测范围为 Windows、640 × 360、8 位合成。模型组只采用人造色带，半透明组中间横带不透明度为 50%。高位深、运动边界和原始工程需单独验证。','');
 return {'光效实测.md':md.join('\n'),'逐帧复核.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function main(){
 const [run,key]=process.argv.slice(2),verify=process.argv.includes('--check');
 const result=audit(run,key,process.argv.includes('--archive')),docs=render(result),dir=path.join(out,'曝光钟摆色散-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!verify)fs.mkdirSync(dir,{recursive:true});
 for(const [name,data] of Object.entries(docs)){
  const f=child(dir,name);
  if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(data));
  else fs.writeFileSync(f,data,{flag:'wx'});
 }
 console.log(dir,result.frames,result.flags.length);
}
module.exports={audit,render};if(require.main===module)main();



