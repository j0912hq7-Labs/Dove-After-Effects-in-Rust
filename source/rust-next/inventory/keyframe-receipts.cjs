// Immutable, offline replay of ae501/k02. Never opens the trial AEP or connects to a host.
'use strict';
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto'),a=require('node:assert/strict'),l=require('./legacy-data.cjs');
const kd=p.resolve(l.out,'../ae501/keyframes/aac7bada/k02'),hist=p.resolve(kd,'../../../hot-9/old'),rn=l.dir('RN');
const names=fs.readdirSync(kd).filter(n=>/\.json$/i.test(n)).sort();
const raw=Object.fromEntries(names.map(n=>[n.slice(0,-5),JSON.parse(l.read(p.join(kd,n)))]));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const digest=Object.fromEntries(names.map(n=>[n,l.sha(p.join(kd,n))]));
const frozen=p.resolve(kd,'../../../hot-8/frozen.json'),snap=JSON.parse(l.read(frozen)).snap,engine='wasm/engine.wasm';
const text=o=>JSON.stringify(o,null,2)+'\n';
function error(x,y){
 if(typeof y==='number'){a.ok(Number.isFinite(x)&&Number.isFinite(y));return Math.abs(x-y)}
 if(Array.isArray(y)){a.ok(Array.isArray(x));a.equal(x.length,y.length);return Math.max(0,...y.map((v,i)=>error(x[i],v)))}
 a.deepEqual(x,y);return 0;
}
function close(x,y,tol=1e-10){const e=error(x,y);a.ok(e<=tol,'error '+e+' > '+tol);return e}
function load(root,expected){
 const bytes=fs.readFileSync(p.join(root,engine));a.equal(hash(bytes),expected);
 const e=new WebAssembly.Instance(new WebAssembly.Module(bytes),{}).exports;
 return query=>{
   const b=Buffer.from(JSON.stringify({op:'keyframes',...query})),ptr=e.dove_input();
   new Uint8Array(e.memory.buffer,ptr,b.length).set(b);
   const n=e.dove_call(b.length),o=e.dove_result(),reply=JSON.parse(Buffer.from(e.memory.buffer,o,n));
   a.ok(reply.ok,JSON.stringify(reply.error));return reply.data;
 };
}
function verifyReceipts(){
 const s=raw.summary,o=raw.original,{epoch,...r}=raw.returned;
 a.equal(s.content,'aac7bada');a.equal(s.label,'k02');a.equal(s.run,'ae501');
 a.equal(s.engine,snap[engine]);a.equal(s.engine,'b2fdf1a5bda8c0d771d64ad5a9fdf2400ee43773e422d7728c7c0727bddf8ef9');
 a.equal(o.sha,s.sourceSHA);a.equal(o.layers,s.layerSHA);a.equal(o.count,47);a.equal(o.dirty,false);
 a.notEqual(epoch,o.epoch);a.deepEqual({...r,epoch:o.epoch},o);
 a.equal(raw.reopened.doc.file,s.trial);a.equal(raw.saved.file,s.trial);a.equal(raw.reopened.doc.dirty,false);
 a.notEqual(raw.initial.doc.epoch,raw.reopened.doc.epoch);a.equal(raw.saved.epoch,raw.reopened.doc.epoch);
 const calls=Object.keys(raw).filter(k=>/^\d\d-/.test(k));
 a.equal(calls.length,15);a.equal(s.tickets.length,15);
 a.equal(new Set(s.tickets.map(t=>t.id)).size,15);
 for(const [i,k] of calls.entries()){
  const q=raw[k],t=q.ticket;a.deepEqual(t,s.tickets[i]);a.equal(t.code,'');
  a.equal(k,String(i+1).padStart(2,'0')+'-'+t.action);a.equal(q.epoch,q.req.expect.projectKey);
  a.equal(q.epoch,(i<7?raw.initial:raw.reopened).doc.epoch);
 }
 const props=n=>raw[n].props;
 const pairs=[['initial','after-read'],['before-bake','undo'],['after-bake','redo'],['after-bake','reopened'],
   ['before-bake','restored'],['initial','removed'],['manual','retained']];
 for(const [x,y]of pairs)a.deepEqual(props(x),props(y),x+' vs '+y);
 const before=props('before-bake'),after=props('after-bake'),initial=props('initial'),manual=props('manual');
 a.ok(before.R.enabled&&before.R.expr.startsWith('// DOVE_KEYFRAMES_'));a.equal(after.R.enabled,false);
 a.equal(initial.O.enabled,false);a.equal(initial.O.expr,'value * 0.95;');
 for(const n of Object.keys(raw).filter(n=>raw[n].props))a.deepEqual(props(n).O,initial.O,n);
 a.ok(before.R.keys[0].ease&&before.P.keys[0].spatial);
 const counts=Object.fromEntries(['R','P','X','O'].map(n=>[n,[before[n].keys.length,after[n].keys.length]]));
 a.deepEqual(counts,{R:[7,17],P:[2,16],X:[2,10],O:[2,2]});
 for(const i of [2,5,6]){
   const k=before.R.keys[i];a.deepEqual(after.R.keys.find(v=>v.t===k.t),k);
 }
 const inspect=raw['06-keyframeInspect'].data;
 a.deepEqual(raw['01-keyframeInspect'].data.targets[0].selectedKeyIndices,[1,2]);
 a.deepEqual(inspect.targets[0].selectedKeyIndices,[1,2,4,5,7]);
 a.deepEqual(inspect.targets[0].segments.map(t=>[t.firstKey,t.lastKey]),[[1,2],[4,5]]);
 a.deepEqual(inspect.skipped.map(t=>t.code),['ISOLATED_KEY','EXISTING_EXPRESSION']);
 a.equal(raw['08-keyframeInspect'].data.targets.filter(t=>t.baked).length,3);
 for(const [id,n] of [['09-keyframeRestore',3],['11-keyframeRemove',1],['15-keyframeRestore',0]]){
   a.equal(raw[id].data.restored.length,n);a.deepEqual(raw[id].data.conflicts.map(t=>t.code),n?[]:['BAKE_EDITED']);
 }
 const delta=manual.X.keys[1].v-after.X.keys[1].v;close(delta,5);
 const rotationError=close(after.R.values,before.R.values,1e-5);
 a.equal(before.R.values.length,25);
 return {run:s.run,content:s.content,label:s.label,host:s.ae,start:s.start,finish:s.finish,tickets:s.tickets.length,
  originalSHA:s.sourceSHA,layers:s.layers,layerSHA:s.layerSHA,returnedDirty:r.dirty,trialSHA:raw.saved.sha,counts,pairs,
  selected:inspect.targets[0].selectedKeyIndices,isolated:[7],gaps:[3,6],rotationError,manualDelta:delta};
}
function replay(root,sha){
 const call=load(root,sha),copied=raw['02-keyframeCopy'].data,owned=raw['05-keyframeCopy'].data;
 a.equal(copied.source,'native');a.equal(owned.source,'dove');a.equal(copied.samples.length,65);
 const source=call({action:'copy',samples:copied.samples}).curve;
 const reversed=call({action:'reverse',curve:source}).curve;
 const roundtrip=call({action:'reverse',curve:reversed}).curve;
 const deviations={copy:close(source,raw.progress.source),reverse:close(reversed,raw.progress.reversed),
  apply:close(reversed,raw['03-keyframeApply'].req.curve),readBack:close(reversed,owned.curve),
  twice:close(roundtrip,raw.progress.roundtrip),involution:close(roundtrip,source)};
 const plans=[];
 for(const [inspect,bake,snapshot,expected]of [['06-keyframeInspect','07-keyframeBake','after-bake',40],['12-keyframeInspect','13-keyframeBake','manual',10]]){
  const x=raw[inspect].data,y=raw[bake],lanes=x.targets.filter(t=>t.bake).map(t=>t.bake);
  a.equal(y.req.boundaryPolicy,'hold');
  const plan=call({action:'bake',curve:y.req.curve,dt:x.frameDuration,lanes});
  a.deepEqual(plan,y.req.plan);a.equal(plan.count,y.data.samples);a.equal(plan.count,expected);
  let count=0,maxTimeError=0;
  for(const lane of plan.lanes){
    const target=x.targets.find(t=>t.bake?.id===lane.id);
    const native=Object.values(raw[snapshot].props).find(k=>k.layer===target.layerId&&k.match===target.matchName);
    a.ok(native);const times=new Set();
    for(const [t] of lane.spans.flat()){
      const matching=native.keys.filter(k=>Math.abs(k.t-t)<1e-9);a.equal(matching.length,1);
      maxTimeError=Math.max(maxTimeError,Math.abs(matching[0].t-t));times.add(matching[0].t);count++;
    }
    a.equal(times.size,lane.spans.flat().length);
  }
  a.equal(count,expected);plans.push({bake,sha:hash(text(plan)),count,spans:lanes.map(t=>t.spans.length),maxTimeError});
 }
 return {sha,deviations,points:source.length,plans};
}
function report(){
 const proof=verifyReceipts(),old=replay(hist,snap[engine]),current=replay(rn,l.sha(p.join(rn,engine)));
 a.deepEqual(current.plans,old.plans);
 const files=Object.keys(snap).filter(k=>/keyframe/.test(k)).map(k=>({file:k,old:snap[k],current:l.sha(p.join(rn,k))}));
 return {proof,old,current,files,receipts:digest,frozenSHA:l.sha(frozen),scriptSHA:l.sha(__filename)};
}
function write(check){
 const data=report(),s=text(data),id=hash(s).slice(0,12),dir=p.join(l.out,'关键帧同输入-aac7bada-'+id),q=data.proof;
 const lines=['# Dove 原生关键帧实机回执与 Rust 重放','',
 'Windows AE '+q.host+' 的实机证据限于 '+q.run+' / '+q.content+' / '+q.label+'。本次只离线读取已归档的 JSON 和两版 WASM，未打开工程，未调用 AE。','',
 '## 实机记录','',
 '- 逐份核验 '+q.tickets+' 个票据、操作顺序、工程会话和返回状态。返回时 47 层签名、工程 SHA、时间、选择、分辨率与未修改标记均一致。',
 '- 旋转选第 1、2、4、5、7 个键。两段连续区间参与烘焙，第 3、6、7 个键含标签、缓动原样保留。带禁用表达式的不透明度原样跳过。',
 '- 旋转 7→17 键，二维位置 2→16 键，分离 X 轴 2→10 键。首轮共 40 个采样点。原有 Dove 表达式驱动的旋转在 25 帧中最大偏差 '+q.rotationError.toExponential(5)+' 度。位置和 X 使用指定曲线改变时间进度，未将其误判为烘焙前后数值应相同。',
 '- 只读、撤销、重做、保存重开、恢复、移除和手改保护共七组快照。所有属性的键时间、数值、插值、标签、已有缓动与空间切线、表达式及采样逐项完全一致。第二轮 X 轴 10 个采样点中，手改第 2 个键加 5，恢复返回 BAKE_EDITED，保留手改。','',
 '## 离线核对','',
 '| 项目 | 归档版本 | 当前版本 |','|---|---|---|',
 '| Rust 引擎 SHA-256 | '+data.old.sha+' | '+data.current.sha+' |',
 ...data.files.map(f=>'| '+f.file+' | '+f.old.slice(0,12)+' | '+f.current.slice(0,12)+' |'),'',
 '同一组 65 个 AE 原生采样点经复制、反向、反向复原，并与已贴回的曲线比较。当前版本最大绝对偏差为 '+Math.max(...Object.values(data.current.deviations)).toExponential(5)+'。两轮烘焙计划与原请求逐字段完全相同，50 个时间点均对应唯一实键，最大时间误差 '+Math.max(...data.current.plans.map(v=>v.maxTimeError)).toExponential(5)+' 秒。','',
 '此处只确认这些输入的 Rust 计算与真实回执相符。当前整包的 AE 交互和 macOS 仍需独立实测。','',
 '逐项 SHA、数值误差、两次计划摘要见 [回执核对.json](回执核对.json)。在 rust-next 执行 node inventory/keyframe-receipts.cjs --check 可复核同一输入版本。',''];
 if(!check)fs.mkdirSync(dir,{recursive:true});
 for(const [name,str]of [['回执核对.json',s],['原生关键帧复核.md',lines.join('\n')]]){
   const file=p.join(dir,name);if(check||fs.existsSync(file))a.equal(l.read(file),str);else fs.writeFileSync(file,str,{flag:'wx'});
 }
 console.log(JSON.stringify({id,dir,verified:check,tickets:q.tickets,rotationError:q.rotationError,plans:data.current.plans,errors:data.current.deviations}));
}
if(require.main===module)write(process.argv.includes('--check'));
module.exports={raw,report,verifyReceipts,replay};

