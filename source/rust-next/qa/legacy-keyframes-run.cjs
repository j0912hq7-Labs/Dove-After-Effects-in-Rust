'use strict';
// Only the owner of the running AE validation session invokes this entry point.
//   node qa/legacy-keyframes-run.cjs ae501 case01 [run|status|restore]
// A new label is required for a new trial. No unknown command is replayed.
const {fs,path,A,child,read,write,sha}=require('./legacy-plan.cjs');
const {source}=require('./legacy-keyframes-host.cjs');
const {journal,now,lock}=require('./legacy-proof.cjs');
const {rpc,panelInfo}=require('./legacy-run.cjs');
const jsOf=(fn,...args)=>'('+fn.toString()+')('+args.map(a=>JSON.stringify(a)).join(',')+')';
const ms=n=>new Promise(resolve=>setTimeout(resolve,n));
const same=(a,b)=>!!a&&!!b&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function hashFile(f){
 const h=require('node:crypto').createHash('sha256'),fd=fs.openSync(f,'r'),buf=Buffer.allocUnsafe(1<<20);
 try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));}
 finally{fs.closeSync(fd);}
 return h.digest('hex');
}
function close(a,b){
 if(a===b)return true;
 if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<=Math.max(1,Math.abs(a),Math.abs(b))*1e-6;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&close(a[k],b[k]));
}
const baseRead='if(!p.activeItem||p.activeItem.id!==2||c.numLayers!==47||p.renderQueue.rendering)throw Error("expected 47-layer trial fixture");'+
 'var rows=[],sel=[],j,ks,t;for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(l.selected)sel.push(l.id);'+
 'if(g.DoveBridge.isBridge(l)||g.DoveStack.isFx(l))throw Error("remove the validation instance first");'+
 'ks=[];if(l.timeRemapEnabled){t=l.property("ADBE Time Remapping");for(j=1;j<=t.numKeys;j++)ks.push([t.keyTime(j),t.keyValue(j)]);}'+
 'rows.push([l.id,l.source?l.source.id:null,l.inPoint,l.outPoint,l.startTime,l.stretch,!!l.enabled,!!l.locked,!!l.solo,!!l.timeRemapEnabled,!!l.audioEnabled,ks]);}'+
 'return {rows:rows,time:c.time,selection:sel,resolution:[c.resolutionFactor[0],c.resolutionFactor[1]],dirty:!!p.dirty,content:g.DoveContent,epoch:g.DoveRustHost.epoch(),session:g.DoveSession};';
function mainFixture(n){
 return n.probe(baseRead,{quiet:true}).then(x=>{
  const f=path.join(n.out,'layer-signature.txt');A.equal(x.rows.length,47);
  const layers=sha(JSON.stringify(x.rows));
  A.equal(layers,fs.readFileSync(f,'utf8').trim(),'47 层与本轮基线不同');
  const file=n.cfg.fixture,stat=fs.lstatSync(file);
  A.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);
  return {time:x.time,selection:x.selection,resolution:x.resolution,layers,count:47,dirty:x.dirty,content:x.content,epoch:x.epoch,
   session:x.session,main:file,bytes:stat.size,sha:hashFile(file)};
 });
}
async function test(n,label,action='run'){
 A.match(label,/^[A-Za-z0-9_-]{1,32}$/);A.ok(['run','status','restore'].includes(action));
 const {cfg,host,js}=n;
 A.equal(cfg.fixture,path.join(n.out,'fixture.aep'));A.match(cfg.content,/^[a-f0-9]{8}$/);
 const key='keyframes/'+cfg.content+'/'+label;
 const local=child(n.out,key,action==='run'),proof=child(cfg.proof,key,action==='run');
 const trial=child(local,'keys.aep'),startFile=child(proof,'original.json'),log=journal(local);
 const env={name:'Dove key trial '+label,content:cfg.content,trial,main:cfg.fixture};
 function record(name,payload){write(child(proof,name+'.json'),payload);}
 const call=async(op,data={})=>JSON.parse(await host(source({...env,op,...data})));
 const status=async()=>{
  const v=await call('status');A.ok(v.ok,v.error);
  return {doc:v.data,panel:await js(jsOf(panelInfo)),receipts:log.state(),trial,proof};
 };
 if(action==='status'){console.log(JSON.stringify(await status()));return;}
 A.ok(fs.existsSync(local)&&fs.existsSync(proof),'找不到此构建的试验目录');
 A.ok(!log.state().hold,'存在未知回执，须先核查，不可重发');
 if(action==='run')A.ok(!fs.existsSync(startFile)&&!fs.existsSync(trial),'请换用新标签，原始记录保持不变');
 const unlock=lock(local);
 let original,seq=0;
 const start=now(),tickets=[];
 try{
  const current=await status(),s=current.panel;
  A.ok(s.connected&&!s.busy&&!s.locked&&!s.uncertain&&!s.editing&&s.rust?.alive);
  A.equal(s.rust.abi,10001);A.equal(s.rust.content,cfg.content);A.deepEqual(s.pending,[]);
  A.equal(current.doc.content,cfg.content);A.equal(current.doc.session,s.session);
  const idle=await js(jsOf(rpc,'recoveryState',{}));
  A.ok(idle.ok&&Object.values(idle.data.counts).every(x=>x===0),'宿主任务未结束');
  env.session=s.session;env.epoch=current.doc.epoch;
  async function dispatch(op,data={}){
   const r=await log.send(op,{label,epoch:env.epoch},()=>call(op,data));
   return r.data;
  }
  async function resetMain(){
   const active=await status();
   A.ok(same(active.doc.file,trial)&&!active.panel.pending.length&&!active.panel.busy&&!active.panel.uncertain);
   A.equal(active.doc.epoch,env.epoch);A.equal(active.doc.session,env.session);
   A.ok(same(cfg.fixture,original.main));
   A.equal(hashFile(cfg.fixture),original.sha,'试验工作副本发生外部改写');
   const ack=await dispatch('restore',{original});
   A.ok(same(ack.file,cfg.fixture));A.notEqual(ack.epoch,env.epoch);
   const after=await mainFixture(n);record('returned',after);
   A.equal(after.layers,original.layers);A.equal(after.sha,original.sha);
   A.equal(after.dirty,original.dirty,'主试验文件回到 AE 后保存状态改变');
   A.deepEqual(after.selection,original.selection);A.deepEqual(after.resolution,original.resolution);A.ok(close(after.time,original.time));
   return after;
  }
  if(action==='restore'){
   original=read(startFile);A.equal(original.session,s.session);
   const after=await resetMain();console.log('restored',JSON.stringify(after));return;
  }
  A.ok(same(current.doc.file,cfg.fixture)&&!current.doc.dirty,'先保存并激活 47 层试验副本');
  original=await mainFixture(n);record('original',original);
  A.equal(original.content,cfg.content);A.equal(original.dirty,false);A.equal(original.epoch,env.epoch);
  const created=await dispatch('create');record('created',created);
  A.ok(same(created.file,trial)&&created.id>0);A.notEqual(created.epoch,env.epoch);A.equal(created.dirty,false);
  env.id=created.id;env.epoch=created.epoch;
  async function select(groups){
   const selected=await dispatch('select',{groups});A.equal(selected.compId,env.id);
   return selected;
  }
  async function product(action,payload={}){
   const req={compId:env.id,expect:{projectKey:env.epoch},...payload};
   const entry=await log.send(action,{epoch:env.epoch,request:sha(JSON.stringify(req))},()=>js(jsOf(rpc,action,req)));
   A.equal(entry.ticket.action,action);A.ok(!entry.ticket.code&&!entry.ticket.query);
   tickets.push(entry.ticket);
   record(String(++seq).padStart(2,'0')+'-'+action,{epoch:env.epoch,req,ticket:entry.ticket,data:entry.data});
   return entry.data;
  }
  const rust=q=>js('window.DoveRust.keyframes('+JSON.stringify(q)+')');
  const inspect=async()=>{
   const q=await product('keyframeInspect');A.equal(q.compId,env.id);A.equal(q.projectKey,env.epoch);return q;
  };
  const view=async label=>{const v=await dispatch('read');record(label,v);return v.props;};
  const compareKeys=(a,b,context,includeValues=true)=>{
   for(const id of ['R','P','O','X']){
    A.ok(close(a[id].keys,b[id].keys),context+' changed '+id+' native keys');
    A.equal(a[id].enabled,b[id].enabled,context+' expression state '+id);
    A.equal(a[id].expr,b[id].expr,context+' expression '+id);
    if(includeValues)A.ok(close(a[id].values,b[id].values),context+' changed '+id+' visible values');
   }
  };
  const startProps=await view('initial');
  A.ok(startProps.O.expr&& !startProps.O.enabled,'disabled expression fixture missing');
  await select({R:[1,2]});
  const from=await inspect();A.equal(from.targets.length,1);
  A.deepEqual(from.targets[0].selectedKeyIndices,[1,2]);
  const source=await product('keyframeCopy',{selectionToken:from.selectionToken});A.equal(source.samples.length,65);
  const a=await rust({action:'copy',samples:source.samples}),b=await rust({action:'reverse',curve:a.curve});
  const round=await rust({action:'reverse',curve:b.curve});A.ok(close(a.curve,round.curve));
  record('progress',{source:a.curve,reversed:b.curve,roundtrip:round.curve});
  compareKeys(startProps,await view('after-read'),'read');
  const paste=await product('keyframeApply',{selectionToken:from.selectionToken,curve:b.curve,boundaryPolicy:'hold'});
  A.equal(paste.applied.length,1);
  await select({R:[1,2]});
  const owned=await inspect();A.ok(owned.targets[0]?.owned,JSON.stringify(owned.skipped));
  A.deepEqual(owned.targets[0].selectedKeyIndices,[1,2]);
  const copied=await product('keyframeCopy',{selectionToken:owned.selectionToken});
  A.ok(close(copied.curve,b.curve));A.equal(copied.source,'dove');
  const picks={R:[1,2,4,5,7],P:[1,2],X:[1,2],O:[1,2]};
  await select(picks);
  const multi=await inspect();A.equal(multi.targets.length,3);
  for(const id of ['R','P','X']){
   const t=multi.targets.find(t=>t.layerId===startProps[id].layer&&t.matchName===startProps[id].match);
   A.deepEqual(t?.selectedKeyIndices,picks[id],id+' changed between native selection and inspect');
   A.ok(t.bake,id+' cannot bake: '+t.bakeReason);
  }
  for(const code of ['ISOLATED_KEY','EXISTING_EXPRESSION'])A.ok(multi.skipped.some(x=>x.code===code),code);
  const before=await view('before-bake');
  A.ok(before.R.enabled);A.ok(close(before.R.keys,startProps.R.keys));
  const bake=async inspection=>{
   const curve=[[0,0],[0.25,-0.1],[0.6,1.1],[1,1]],lanes=inspection.targets.filter(t=>t.bake).map(t=>t.bake);
   const plan=await rust({action:'bake',dt:inspection.frameDuration,curve,lanes});
   return product('keyframeBake',{selectionToken:inspection.selectionToken,curve,boundaryPolicy:'hold',plan});
  };
  const baked=await bake(multi);
  A.equal(baked.baked.length,3);
  const after=await view('after-bake');
  for(const id of ['R','P','X']){
   A.ok(after[id].keys.length>before[id].keys.length,id+' has no frame keys');
   A.ok(!after[id].enabled&&after[id].expr.startsWith('value; // DOVE_BAKED_V1'),id+' missing disabled restoration record');
  }
  A.ok(close(before.O,after.O),'disabled foreign expression changed');
  for(const f of [0,1,2,3,4,5,6,15,16,17,18,19,20,21])A.ok(close(before.R.values[f],after.R.values[f]),'owned curve sample '+f);
  for(const i of [2,5,6])A.ok(after.R.keys.some(k=>close(k,before.R.keys[i])),'unselected or isolated key changed');
  await dispatch('undo');await ms(260);compareKeys(before,await view('undo'),'undo');
  await dispatch('redo');await ms(260);compareKeys(after,await view('redo'),'redo');
  const fresh=await dispatch('reopen');A.notEqual(fresh.epoch,env.epoch);env.epoch=fresh.epoch;
  record('saved',{...fresh,bytes:fs.statSync(trial).size,sha:hashFile(trial)});
  compareKeys(after,await view('reopened'),'reopen');
  await select({R:[],P:[],X:[]});
  const seen=await inspect();A.equal(seen.targets.filter(t=>t.baked).length,3);
  const restored=await product('keyframeRestore',{selectionToken:seen.selectionToken});
  A.equal(restored.restored.length,3);compareKeys(before,await view('restored'),'restore');
  await select({R:[]});
  const done=await product('keyframeRemove',{selectionToken:(await inspect()).selectionToken});
  A.equal(done.restored.length,1);compareKeys(startProps,await view('removed'),'remove');
  await select({X:[1,2]});const last=await bake(await inspect());A.equal(last.baked.length,1);
  const manual=await dispatch('manual');record('manual',manual);await select({X:[]});
  const changed=await inspect();A.ok(changed.skipped.some(x=>x.code==='BAKE_EDITED'));
  const refused=await product('keyframeRestore',{selectionToken:changed.selectionToken});
  A.equal(refused.restored.length,0);A.ok(refused.conflicts.some(x=>x.code==='BAKE_EDITED'));
  compareKeys(manual.props,await view('retained'),'hand edit');
  const returned=await resetMain();
  const summary={run:cfg.run,content:cfg.content,start,finish:now(),label,ae:created.ae,engine:s.rust.sha,trial,
   nativeTargets:baked.baked.length,samples:baked.samples,undo:true,redo:true,savedReopen:true,restored:restored.restored.length,
   handEditsProtected:true,disabledExpressionProtected:true,tickets,sourceSHA:returned.sha,layerSHA:returned.layers,layers:47,dirty:returned.dirty};
  record('summary',summary);console.log('OK',label,baked.samples,'frame samples',tickets.length,'receipts',proof);
 }catch(e){
  const f=child(proof,'interrupted-'+Date.now()+'.json');
  write(f,{at:now(),label,error:e.message,receipts:log.state(),tickets});throw e;
 }finally{unlock();}
}
module.exports={test,close,mainFixture};
if(require.main===module){
 const n=require('./native-lib.cjs');
 n.main(()=>test(n,process.argv[3],process.argv[4]));
}
