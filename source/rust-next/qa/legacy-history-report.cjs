'use strict';
// Offline only. Never issue commands or write back into an AE directory.
const {A,fs,path,read,sha,child}=require('./legacy-plan.cjs'),{out}=require('../inventory/legacy-data.cjs');
const chart=require('./legacy-chart-finish.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit(run,key,archive=false){
 A.match(run,/^ae[0-9]+$/);A.match(key,/^[0-9a-f]{8}\/[a-z0-9_-]{1,28}$/);
 const [content,label]=key.split('/'),origin=child(process.env.DOVE_LAB,run+'/pending/chart/'+key);
 const root=archive?child(path.dirname(out),run+'/chart/'+key):origin;
 const file=n=>child(root,n),json=n=>read(file(n+'.json')),names=fs.readdirSync(root).sort();
 const summary=names.filter(n=>/^(summary|interrupted-\d+)\.json$/.test(n));A.equal(summary.length,1);
 const full=summary[0]==='summary.json',s=read(file(summary[0])),original=json('original'),plan=json('plan'),role=s.control;
 A.ok(['native','direct'].includes(role));A.equal(s.plan.group,'finish-'+role);A.deepEqual(s.plan,chart.options(s.plan.group));
 A.deepEqual(plan.plan,s.plan);A.equal(plan.content,content);A.equal(s.content,content);A.equal(s.label,label);A.equal(s.run,run);
 A.equal(s.rust.content,content);A.equal(s.frames,0);A.equal(names.filter(n=>n.endsWith('.png')).length,0);
 A.ok(s.restored&&!s.hold&&!s.cancelled);A.equal(original.session,s.session);A.ok(same(origin,s.proof));
 A.equal(original.count,47);A.equal(original.dirty,false);A.equal(s.sets.length,1);
 if(full)A.ok(!s.error);else A.match(s.error,/(native (undo|redo) failed to restore|direct (undo|redo) did not restore)/);
 const returns=names.filter(n=>/^returned-\d+\.json$/.test(n));A.equal(returns.length,1);A.deepEqual(read(file(returns[0])),s.returned);
 for(const k of ['main','session','sha','layers','count','time','resolution','selection','dirty','content','bpc','linear','workingSpace'])
  A.deepEqual(original[k],s.returned[k],k);
 const hashes={};for(const f of names.filter(n=>n.endsWith('.json'))){
  const path=file(f),st=fs.lstatSync(path);A.ok(st.isFile()&&st.nlink===1&&!st.isSymbolicLink());hashes[f]=sha(fs.readFileSync(path));
 }
 const records=names.filter(n=>/^\d{5}-.+\.json$/.test(n)),items=[],rows=[],tickets=[],updates=[],reads=[];
 const ids=s.sets[0];let epoch=original.epoch,target=null,focus=null,last=null,active=null;
 for(const [n,name] of records.entries()){
  A.equal(+name.slice(0,5),n+1);const op=name.slice(6,-5),entry=read(file(name)),data=entry.data;
  if(entry.ticket){
   A.equal(role,'direct');A.ok(['prepare','build','read','update','remove'].includes(op));
   A.equal(entry.ticket.action,op);A.ok(!entry.ticket.code&&!entry.ticket.query);tickets.push(entry.ticket);
   const req=entry.req;A.equal(req.expect.projectKey,epoch);A.equal(req.compId,ids.shot);
   if(op==='prepare'){A.ok(!target&&data.data?.job?.id);A.equal(req.preset.id,'gradientwipe');last=op;continue;}
   if(op==='build'){A.ok(!target&&data.instanceUid);target={id:data.targetId,uid:data.instanceUid};}
   else{A.ok(target);A.equal(req.targetId,target.id);}
   if(op==='remove'){A.equal(req.expectSig,active.sig);A.ok(data.removed);target=null;last=op;continue;}
   A.equal(data.targetId,target.id);A.equal(data.instanceUid,target.uid);A.equal(chart.retained(data.params),s.retained);
   const ev=data.params.finishExposure;
   if(op==='update'){
    A.deepEqual(req.params,{finishExposure:updates.length?-1:1});A.equal(req.expectSig,active.sig);A.equal(req.params.finishExposure,ev);
    updates.push({file:name,ev,sig:data.sig});
   }
   if(op==='read')reads.push({file:name,ev,sig:data.sig});
   active=data;last=op;continue;
  }
  if(op==='waitShot'){A.equal(role,'direct');A.equal(data.shot.job,entry.job.id);A.ok(!data.analysis);last=op;continue;}
  const req=entry.request;A.equal(req.epoch,epoch);A.equal(req.op,op);A.equal(req.content,content);
  A.equal(req.session,s.session);A.equal(req.tag,plan.tag);A.ok(same(req.trial,s.trial)&&same(req.main,original.main)&&same(req.proof,origin));
  A.equal(req.target?.uid||null,target?.uid||null);A.equal(req.target?.id||null,target?.id||null);
  if(op==='create'||op==='restore'){
   const doc=data.doc||data;A.notEqual(doc.epoch,epoch);epoch=doc.epoch;A.equal(doc.content,content);A.equal(doc.session,s.session);
   if(op==='create'){A.equal(n,0);A.deepEqual(data.sets,s.sets);}else A.equal(n,records.length-1);
  }else if(op==='check'){
   A.equal(data.doc.id,ids.shot);A.equal(data.doc.epoch,epoch);
  }else if(op==='finishFocus'){
   A.equal(role,'direct');A.equal(req.direction,'beforeDirect');A.equal(data.state.id,ids.shot);A.equal(data.state.uid,target.uid);
   A.ok(!focus&&Math.abs(data.check.knots[0].ev-1)<.0001);focus=data.check;
  }else{
   A.equal(op,'finishControl');const stage=req.stage;
   A.equal(req.control,role);A.equal(data.control,role);A.equal(data.stage,stage);
   A.equal(req.beforeEpoch,epoch);A.equal(req.beforeId,ids.shot);
   A.equal(data.command,stage==='undo'?16:stage==='redo'?2035:null);
   for(const state of [data.before,data.after,data.doc])A.equal(state.id,ids.shot);
   A.equal(data.doc.epoch,epoch);A.notEqual(data.focus,false);
   if(role==='direct'){
    A.ok(focus);A.deepEqual(data.check.ids,focus.ids);A.equal(data.check.uid,target.uid);A.equal(data.check.out,focus.out);
    A.equal(data.check.knots[0].frame,18);A.ok(Math.abs(data.check.knots[0].ev-active.params.finishExposure)<.0001);
    A.deepEqual(req.expected.fields,chart.projection(active.params));
    if(stage==='undo'){A.equal(last,'update');A.equal(active.params.finishExposure,-1);}
    if(stage==='redo')A.equal(active.params.finishExposure,1);
   }else A.equal(data.check,null);
   rows.push({file:name,stage,command:data.command,before:data.before,after:data.after,ev:data.check?.knots?.[0]?.ev});
   items.push(data);
  }
  last=op;
 }
 A.deepEqual(items,s.items);A.deepEqual(tickets,s.tickets);A.equal(epoch,s.returned.epoch);
 const stages=items.map(v=>v.stage).join(' ');
 A.match(stages,role==='native'?/^focus first second undo(?: observe){1,4}(?: redo(?: observe){1,4})?$/:/^undo observe(?: redo observe)?$/);
 const redo=items.findIndex(v=>v.stage==='redo'),beforeRedo=items[(redo<0?items.length:redo)-1],tail=items.at(-1);
 if(full)A.ok(redo>0);
 if(role==='native'){
  const first=plan.tag+' Native A',second=plan.tag+' Native B';
  A.equal(items[1].after.name,first);A.equal(items[2].after.name,second);A.equal(items[3].before.name,second);
  if(redo>0){A.equal(beforeRedo.after.name,first);A.equal(items[redo].before.name,first);}
  if(full)A.equal(tail.after.name,second);else A.notEqual(tail.after.name,redo>0?second:first);
 }else{
  A.deepEqual(updates.map(v=>v.ev),[1,-1]);A.equal(reads[0].ev,0);
  if(redo>0)A.equal(beforeRedo.check.knots[0].ev,1);
  if(full){A.equal(tail.check.knots[0].ev,-1);A.equal(target,null);}
  else A.notEqual(tail.check.knots[0].ev,redo>0?-1:1);
 }
 return {key,run,root,role,frames:0,full,error:s.error,original:original.sha,restored:s.returned.sha,
  content,session:s.session,records:records.length,stages,rows,updates,reads,polls:s.polls,hashes,sources:plan.sources};
}
function render(r){
 const lines=['# 撤销与重做独立复核','',r.key+' · '+(r.role==='native'?'原生测试合成改名':'同一光效从 +1 调到 −1 后立即撤销')+' · '+(r.full?'已完成两项历史操作':'已中断，未通过'),'',
  r.records+' 份原始回执。未保存测试帧。已核对返回后的试验工程身份、保存状态与全部 47 层。','',
  '|操作|命令|修订号前后|活动视图|原生读数或合成名|已识别菜单条目|','|---|---:|---|---|---|---|'];
 for(const q of r.rows){
  const cell=v=>String(v).replaceAll('|','/').replaceAll('\n',' ');
  lines.push('|'+[q.stage,q.command??'—',q.before.revision+' → '+q.after.revision,q.before.active,
   q.ev??q.after.name,q.before.menu.map(v=>v.join(' ')).join(' / ')||'—'].map(cell).join('|')+'|');
 }
 lines.push('','菜单文字只用于辅助观察。没有识别到标题，无法说明该菜单项是否可用。命令 16 和 2035 各最多执行一次。记录中的 observe 仅重复读取已有状态。','',
  '两次操作间的本面板传输记录、所有原生回执与来源清单摘要见逐项核验。该试验不能代表其他面板、用户工程或 macOS。','');
 return {'撤销复核.md':lines.join('\n'),'逐项核验.json':JSON.stringify({verifier:sha(fs.readFileSync(__filename)),...r},null,2)+'\n'};
}
function main(){
 const [run,key]=process.argv.slice(2),r=audit(run,key,process.argv.includes('--archive')),docs=render(r),check=process.argv.includes('--check');
 const dir=path.join(out,'历史操作-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12));
 if(!check)fs.mkdirSync(dir,{recursive:true});
 for(const [name,data] of Object.entries(docs)){
  const f=child(dir,name);
  if(check||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(data));
  else fs.writeFileSync(f,data,{flag:'wx'});
 }
 console.log(dir,r.full,r.stages);
}
module.exports={audit,render};if(require.main===module)main();

