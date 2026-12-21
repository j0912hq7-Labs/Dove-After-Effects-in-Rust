'use strict';
// Offline tests. No native-lib, CDP, or AE call is made here.
const test=require('node:test'),vm=require('node:vm');
const {fs,path,A,child,playlist,current,compare,changed}=require('./legacy-plan.cjs');
const {script,item,slash}=require('./legacy-host.cjs');
const {journal,lock}=require('./legacy-proof.cjs');
const {rpc}=require('./legacy-run.cjs');
const {assess}=require('./legacy-report.cjs');
const groups=playlist(),cards=groups.flatMap(g=>g.cards);
const identity={content:'12345678',session:'test-only',epoch:'doc-1',file:'C:/fixture/isolated.aep'};
function fixture(g){
 class File{
  constructor(url){this.fsName=url;this.exists=true;this.length=1000;}
 }
 class CompItem{
  constructor(x){
   this.id=x.comp;this.name='Dove reference '+x.card;this.time=0;
   this.width=640;this.height=360;this.frameDuration=1/30;this.resolutionFactor=[1,1];
   this.rows=x.layers.map(([id,source,ip,op,startTime,stretch,enabled,locked,solo,timeRemapEnabled])=>({
    id,source:source===null?null:{id:source},inPoint:ip,outPoint:op,startTime,stretch,enabled,locked,solo,timeRemapEnabled,
    meta:id===x.target?{uid:x.uid,kind:x.rig?'move':x.kind,rig:x.rigUid}:id===x.rig?{uid:x.rigUid,kind:'rig'}:null
   }));
  }
  openInViewer(){p.activeItem=this;}
  get numLayers(){return this.rows.length;}
  layer(n){return this.rows[n-1];}
 }
 class FootageItem{}
 const comps=g.cards.map(c=>new CompItem(item(c)));
 const p={file:new File(identity.file),dirty:false,numItems:comps.length,renderQueue:{rendering:false},activeItem:comps[0],
  itemByID:id=>comps.find(c=>c.id===id),item:i=>comps[i-1]};
 const meta={metadata:l=>l.meta};
 const engine={DoveJSON:JSON,DoveBuild:'com.local.dove.rust/3.4.0',DoveContent:identity.content,DoveSession:identity.session,
  DoveRustHost:{epoch:()=>identity.epoch},DoveCamera:meta,DoveStack:meta,DoveRoto:meta,DoveBridge:meta};
 const app={project:p,version:'VM'};
 const sandbox=vm.createContext({File,CompItem,FootageItem,app,$:{global:{__DoveBuilds:{[engine.DoveBuild]:engine}}}});
 const send=(op,x={})=>JSON.parse(vm.runInContext(script({op,...identity,...x}),sandbox));
 return {send,p,app,comps};
}
test('8 个封印、50 个 UID、17 个机位、3324 个旧图键以及回读矩阵一致',()=>{
 A.equal(groups.length,8);A.equal(cards.length,50);A.equal(new Set(cards.map(c=>c.identity.uid)).size,50);
 A.equal(new Set(cards.map(c=>c.identity.rigUid).filter(Boolean)).size,17);
 A.equal(cards.flatMap(c=>c.pictures.loaded).length,600);
 A.equal(cards.flatMap(c=>c.replay.edits).length,150);
 A.equal(cards.flatMap(c=>c.groups.flatMap(k=>c.pictures[k])).length,2124);
 A.equal(cards.flatMap(c=>Object.values(c.pictures).flat()).length,3324);
 A.deepEqual(cards.filter(c=>c.ref.optIn).map(c=>c.card),['similar']);
 A.deepEqual(cards.filter(c=>c.ref.kind==='roto').map(c=>changed(c.before.after.params,c.replay.loaded.params).changed),Array(4).fill(['durationFrames']));
 A.ok(compare(2+1e-10,2));A.ok(!compare({a:2},{b:2}));A.ok(!compare(1,2));
 A.throws(()=>playlist('../ae350'));A.throws(()=>child(current,'../foreign'));
});
test('宿主脚本严格 ES3，字符串与反斜杠不越过数据边界',()=>{
 const acorn=require('internal/deps/acorn/acorn/dist/acorn');
 const src=script({op:'audit',cards:cards.map(item),path:slash('C:\\德芙\\验证'),payload:'");throw Error(1);//'});
 A.ok(!/[^\x00-\x7f]/.test(src));acorn.parse(src,{ecmaVersion:3,allowReserved:'never'});
});
test('按封存回执核对 50 项判定口径，能发现缺参、异值、残留和无效调节',()=>{
 for(const c of cards){
  const t=c.replay;
  const record={...t,loaded:{...t.loaded,targetId:t.loaded.id,compId:t.comp},before:{uid:c.identity.uid},
   edits:t.edits.map(e=>({...e,knob:e.key,asked:e.request})),removed:{layers:JSON.parse(t.orig)}};
  const snapshot={stats:c.metric,variations:[]};
  A.deepEqual(assess(c,record,snapshot).flags,[]);
  const damaged=structuredClone(record);
  delete damaged.loaded.params[c.ref.knob];damaged.edits[0].read=-7;damaged.removed.layers.pop();
  const bad=assess(c,damaged,{stats:{...c.metric,range:{maxPixels:0},removed:{maxPixels:1}},variations:[{}]}).flags;
  for(const name of ['原参数缺失','参数回读','低高值无像素变化','移除残差','移除后原层不符'])A.ok(bad.includes(name),c.card+' '+name);
 }
});
test('离线对象模型逐项检查原层、UID、rig 以及移除后原状',()=>{
 for(const g of groups){
  const {send,p}=fixture(g),list=g.cards.map(item);
  const inspected=send('audit',{cards:list});
  A.ok(inspected.ok,inspected.error);A.deepEqual(inspected.data.cards.map(c=>c.uid),list.map(x=>x.uid));
  for(const x of list){
   const selected=send('select',{card:x});A.ok(selected.ok,selected.error);
   A.equal(selected.data.target,x.target);A.equal(selected.data.uid,x.uid);
   const comp=p.itemByID(x.comp);
   A.equal(p.activeItem.id,comp.id);A.equal(comp.time,x.at);
   A.equal(send('guard',{card:{...x,uid:'wrong'}}).ok,false);
   if(x.rig)A.equal(send('guard',{card:{...x,rigUid:'wrong'}}).ok,false);
   A.equal(send('guard',{card:x,removed:true}).ok,false);
   comp.rows=comp.rows.filter(a=>x.orig.some(z=>z[0]===a.id));
   const gone=send('guard',{card:x,removed:true});A.ok(gone.ok,gone.error);A.equal(gone.data.removed,true);
   comp.rows[0].locked=!comp.rows[0].locked;
   A.equal(send('guard',{card:x,removed:true}).ok,false);
  }
 }
});
test('外部文件、错会话、错项目代次、渲染时一律不关工程',()=>{
 const {send,p}=fixture(groups[0]);let calls=0;
 p.close=()=>{calls++;return true;};
 for(const opt of [{content:'bad'},{session:'bad'},{epoch:'bad'},{file:'C:/foreign'}])A.equal(send('switch',opt).ok,false);
 p.renderQueue.rendering=true;A.equal(send('switch',{}).ok,false);
 p.renderQueue.rendering=false;p.dirty=true;
 A.equal(send('switch',{fromMain:true,nextBytes:1000}).ok,false);A.equal(calls,0);
});
test('无回执保留断点，不把已拒绝操作计作成功，锁互斥',async()=>{
 const dir=fs.mkdtempSync(path.join(current,'inventory','legacy-unit-'));
 try{
  const j=journal(dir),release=lock(dir);A.throws(()=>lock(dir));release();
  await j.send('switch',{fixture:'VM'},async()=>({ok:true,data:{group:1}}),x=>x);
  A.equal(j.state().active.group,1);
  await A.rejects(j.send('update',{},async()=>({ok:false,error:'known rejection'})));
  A.equal(j.state().hold,null);
  await A.rejects(j.send('update',{expected:'vm'},async()=>{throw Error('timeout');}));
  A.equal(j.state().hold.op,'update');A.equal(j.state().hold.reason,'timeout');
 }finally{
  const log=child(dir,'receipts.jsonl');if(fs.existsSync(log))fs.unlinkSync(log);fs.rmdirSync(dir);
 }
});
test('只接受本次操作对应的 Rust 序号，同一动作未知回执只发一次',async()=>{
 let calls=0;const timings=[{seq:1,id:'old',action:'update'}];
 const t={observationPending:()=>false,unsettled:()=>[],request:async(action,payload)=>{
  calls++;if(payload.fail)throw Object.assign(Error('lost'),{unknownOutcome:true});
  timings.push({seq:2,id:'fresh',action});return {targetId:9};
 }};
 const window={DoveTransport:t,DoveRust:{details:()=>({pending:0,timings})},DoveStudioState:()=>({})};
 const run=vm.runInNewContext('('+rpc.toString()+')',{window,setTimeout});
 const good=await run('update',{});A.equal(good.ticket.id,'fresh');A.equal(good.ticket.seq,2);
 const bad=await run('update',{fail:true});A.equal(bad.unknown,true);A.equal(calls,2);
});
