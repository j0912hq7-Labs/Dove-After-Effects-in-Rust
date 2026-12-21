'use strict';
const vm=require('node:vm'),test=require('node:test'),A=require('node:assert/strict');
const mod=require('./legacy-chart-bands.cjs');
test('chart sets are balanced and preserve physical colours in reverse',()=>{
 const q=mod.options('bands');A.deepEqual(q.frames,Array.from({length:12},(_,i)=>12+i));A.deepEqual(q.range,[14,86]);
 A.equal(q.charts.length,4);A.equal(mod.options('bands-pilot').charts.length,2);
 for(const def of q.charts){
  const d=Buffer.alloc(640*360*4);
  for(const [_,x,y,w,h,col] of def.b)for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
   const k=(640*j+i)*4;for(let z=0;z<3;z++)d[k+z]=Math.round(col[z]*255);d[k+3]=255;
  }
  const logical=mod.meanBands(d,def.mirror),first=def.colour?[13,191,64]:[9,32,9];
  A.deepEqual(logical[0],first);
  const q=mod.paired([{frame:1,data:d}],[{frame:1,data:Buffer.from(d)}]);A.equal(q.changed,0);
  const b=Buffer.from(d);b[0]=255;
  A.equal(mod.paired([{frame:1,data:d}],[{frame:1,data:b}]).peak,1);
  A.throws(()=>mod.paired([{frame:2,data:d}],[{frame:1,data:b}]));
 }
});
test('signed progression rejects flattening, polarity changes, and a damaged neutral endpoint',()=>{
 const make=half=>Array.from({length:12},(_,i)=>({frame:i+12,progress:half.map(h=>h<=i+12?1:0),delta:{changed:0,alpha:0}}));
 const half=[20,19,18,17,17],steps=make(half);
 A.deepEqual(mod.summarize({name:'bright',steps}).half,half);
 A.deepEqual(mod.summarize({name:'bright',steps}).issues,[]);
 A.ok(mod.summarize({name:'green14',steps}).issues.length>0);
 A.ok(mod.summarize({name:'orange14',steps:make([17,17,17,17,17])}).issues.length>0);
 steps[0].delta.changed=3;steps[2].alpha=1;steps[8].black=640*360;
 A.equal(mod.summarize({name:'bright',steps}).issues.length,3);
 A.equal(mod.projection([0,0,0],[100,100,100],[100,50,0]),.5);
 A.throws(()=>mod.projection([0,0,0],[3,1,2],[0,0,0]));
});
function sample(){
 const request={ids:{shot:1,left:2,right:3},target:{type:'color',uid:'a'},proof:'dir',output:'p.png',variant:'live'};
 const m={uid:'a',aId:2,bId:3,assets:{stamp:'a',map:7,folder:8},keyColorVersion:1};
 const selector={value:1,numKeys:0,setValue(v){this.value=v;}},inverse={matchName:'ADBE Invert',enabled:false};
 const fx={matchName:'ADBE Linear Color Key2',enabled:true,property:k=>k.endsWith('0007')?selector:{value:[0,1,0,1]}};
 const layer={id:9,enabled:true,property:()=>({numProperties:2,property:id=>id===1?fx:inverse})};
 class CompItem{} class File{constructor(n){this.fsName=n;this.name=n;this.parent={fsName:'dir'};this.exists=false;this.length=-1;}}
 class Folder{constructor(n){this.exists=true;this.fsName=n;}}
 const map=Object.assign(new CompItem(),{id:7,parentFolder:{id:8},numLayers:1,width:640,height:360,layer:()=>layer});
 const object={itemByID:id=>id===7?map:id===1?{id:1}:null};
 const run=vm.runInNewContext('('+mod.mapRead.toString()+')',{File,Folder,CompItem});
 return {map,request,m,selector,inverse,run:()=>run(request,m,object)};
}
test('only the owned map is sampled and temporary reversal always rolls back',()=>{
 for(const [mode,sel,neg] of [['live',1,false],['invert',1,true],['old',2,true]]){
  const q=sample();q.request.variant=mode;q.map.saveFrameToPng=()=>{A.equal(q.selector.value,sel);A.equal(q.inverse.enabled,neg);};
  const r=q.run();A.ok(r.restored);A.equal(q.selector.value,1);A.equal(q.inverse.enabled,false);
  q.map.saveFrameToPng=()=>{throw Error('frame error');};A.throws(q.run,/frame error/);A.equal(q.selector.value,1);A.equal(q.inverse.enabled,false);
  q.map.parentFolder.id=55;A.throws(q.run,/folder/);q.map.parentFolder.id=8;
  q.selector.numKeys=1;A.throws(q.run,/unmanaged/);q.selector.numKeys=0;
  q.request.output='..\\bad.png';A.throws(q.run,/destination/);
 }
});
test('host wrapper injects exactly one mapRead branch into the guarded disposable chart only',()=>{
 for(const op of ['status','create','mapRead','frame','restore']){
  const source=mod.source({op,tag:'测试'});new vm.Script(source);
  A.ok(!/[^\x20-\x7E\r\n\t]/.test(source));A.equal(source.includes('function mapRead'),op==='mapRead');
  if(op==='mapRead')A.ok(source.indexOf('guard();')<source.indexOf('function mapRead'));
 }
});
test('frame observer uses the supplied job and does not build on an unresolved image',async()=>{
 const prep={job:{id:'private',stills:true}},calls=[],window={DoveGenerate:{waitFrames:async j=>{calls.push(j);return 3;}},DoveRust:{plan:async q=>({job:q.job.id})},
  DoveTransport:{root:()=>'/private'},cep_node:{require:file=>{A.equal(file,'/private/js/vision-client.cjs');return {prepare:async j=>{calls.push(j.id);}};}}};
 const fn=vm.runInNewContext('('+mod.waitShot.toString()+')',{window});
 const q=await fn(prep);A.ok(q.ok);A.equal(q.data.shot.job,'private');A.deepEqual(calls,[prep.job,'private']);
 window.DoveGenerate.waitFrames=async()=>{throw Error('missing');};window.DoveRust.plan=()=>{throw Error('never called');};
 A.equal((await fn(prep)).error,'missing');
});
test('raw reference validation seals each actual PNG and detects altered, missing, late or reused pictures',async()=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),png=require('../Dove/js/png.js');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dove-bands-sequence-')),trial=path.join(root,'chart.aep');
 const dir=path.join(root,'chart 德芙画面','Dove_secure123'),set={left:17,right:19,shot:8,kind:'levels'};
 fs.mkdirSync(dir,{recursive:true});
 const prep={aId:17,bId:19,cut:.6,dt:1/30,window:[12/30,23/30],fps:30,frames:12,wantsDepth:false,job:{
  id:'Dove_secure123',dir,first:12,last:23,rawSequence:true,stills:false,stillFrames:[17,18],directLight:false,picture:'sequence',
  sortMap:false,rawAlpha:'black-v1',referenceFactor:1,reference:{a:17,b:19,scope:'full',bpc:8,par:1,hidden:[]},
  fps:30,mode:'full',hidden:0,size:[640,360],small:[640,360],gain:1}};
 const rawA=png.encode(640,360,'rgb',Buffer.alloc(640*360*3,20)),rawB=png.encode(640,360,'rgb',Buffer.alloc(640*360*3,190));
 const control={17:{meta:mod.decodeInput(rawA)},18:{meta:mod.decodeInput(rawB)}};
 const plan=mod.sourcePlan(prep,set,trial),file=n=>path.join(dir,'f_'+String(n).padStart(6,'0')+'.png'),inspect=()=>mod.inspectCapture(plan,control,async()=>{});
 const owned=[];
 try{
  for(const n of plan.selected){const f=file(n);fs.writeFileSync(f,n<18?rawA:rawB,{flag:'wx'});owned.push(f);}
  const proof=await inspect();mod.verifyEvidence(plan,control,proof);A.equal(proof.inputs.length,12);
  const report=require('./legacy-bands-input-report.cjs'),req={compId:8,scope:'full',frames:12,atCti:true,pair:true,preset:{id:'similar'},
   picture:'stills',directLight:false,params:{},expect:{projectKey:'sealed'}};
  const cmd={req,data:{done:false,data:prep}},shot={job:plan.id,window:prep.window,cut:.6,a:set.left,b:set.right};
  const wait={job:prep.job,data:{shot,written:12,rawSequence:true,stills:false}},
   build={req:{...req,rustShot:shot,depth:false,job:plan.id},data:{targetId:5,instanceUid:'test'}};
  const audit=(w,b)=>report.verify(cmd,set,'similar',trial,w,b,proof,control);
  A.equal(audit(wait,build).inputs.length,12);
  A.throws(()=>audit({...wait,data:{...wait.data,written:11}},build));
  A.throws(()=>audit(wait,{...build,req:{...build.req,rustShot:{...shot,b:set.left}}}));
  const bad=structuredClone(proof);bad.inputs[8].payload=rawA.toString('base64');A.throws(()=>mod.verifyEvidence(plan,control,bad));
  for(const patch of [{rawSequence:false},{directLight:true},{first:13},{stillFrames:[16,17]},{dir:root},{reference:{...prep.job.reference,a:99}}])
   A.throws(()=>mod.sourcePlan({...prep,job:{...prep.job,...patch}},set,trial));
  const bytes=Buffer.from(rawB);bytes[49]^=32;
  A.throws(()=>mod.decodeInput(bytes));A.throws(()=>mod.decodeInput(rawB.subarray(0,rawB.length-8)));
  fs.writeFileSync(file(16),rawB);await A.rejects(inspect,/does not match/);
  fs.writeFileSync(file(16),rawA);await A.rejects(()=>mod.inspectCapture(plan,control,async()=>fs.writeFileSync(file(19),rawA)),/unstable/);
  fs.unlinkSync(file(14));await A.rejects(inspect,/unexpected frame list/);
  fs.linkSync(file(13),file(14));await A.rejects(inspect,/unsafe captured/);
  const pairs={...prep,job:{...prep.job,rawSequence:false,picture:'stills',first:17,last:18,stills:true,stillFrames:null}};
  A.deepEqual(mod.sourcePlan(pairs,set,trial).selected,[17,18]);
 }finally{
  for(const f of owned)if(path.dirname(f)===dir&&fs.existsSync(f))fs.unlinkSync(f);
  fs.rmdirSync(dir);fs.rmdirSync(path.dirname(dir));fs.rmdirSync(root);
 }
});
test('ordinary source guard cannot silently run an analysis or use a skipped frame range',async()=>{
 const wait=vm.runInNewContext('('+mod.waitShot.toString()+')',{window:{}});
 const j={picture:'sequence',rawSequence:true,stills:false,directLight:false,first:12,last:23,stillFrames:[17,18]};
 for(const patch of [{rawSequence:false},{first:13},{last:22},{stillFrames:null},{stillFrames:[12,23]},{stills:true},{directLight:true}]){
  const q=await wait({job:{...j,...patch}});A.equal(q.ok,false);A.match(q.error,/ordinary chart|unverified reference/);
 }
});
test('actual host writers establish the intended pair, references, 12-frame window and per-card changes',async()=>{
 const {edit}=require('../tests/host-harness.cjs');
 for(const type of Object.keys(mod.specs)){
  const h=edit();h.D.remove();h.C.remove();
  Object.assign(h.c,{width:640,height:360,frameRate:30,frameDuration:1/30,duration:1.2,time:.6});
  h.A.outPoint=h.B.inPoint=.6;h.B.outPoint=1.2;h.B.startTime=0;h.select();
  const preset={id:type,name:mod.names[type]},params={...mod.specs[type],peak:50,master:100,durationFrames:12};
  const send=(op,arg)=>{const r=h.dispatch(op,{compId:h.c.id,...arg});A.ok(r.ok,r.error);return r.data;};
  const req={params,preset,frames:12,scope:'full',tempo:1,atCti:true,pair:true,stack:true,retainMode:true,picture:'stills',directLight:false,expect:{time:.6}};
  const first=send('prepare',req);A.equal(first.done,false);
  const prep=first.data,job=prep.job;
  A.deepEqual([prep.aId,prep.bId,prep.cut],[h.A.id,h.B.id,.6]);
  A.deepEqual([job.stills,job.directLight,job.picture,job.first,job.last,job.rawSequence,!!prep.wantsDepth],[false,false,'sequence',12,23,true,false]);
  A.deepEqual(Array.from(job.stillFrames),[17,18]);
  const order=[];
  const window={DoveGenerate:{waitFrames:async x=>{order.push('render');A.equal(x,job);h.flushFrames();return x.last-x.first+1;}},
   DoveTransport:{root:()=>'/fixture'},DoveRust:{plan:q=>{order.push('clock');return {job:q.job.id,a:q.aId,b:q.bId,window:q.window};}},
   cep_node:{require:file=>{A.equal(file,'/fixture/js/vision-client.cjs');return {prepare:j=>{order.push('stills');h.panelStills(j,{depth:false});}};}}};
  const wait=vm.runInNewContext('('+mod.waitShot.toString()+')',{window});
  const step=await wait(prep);A.ok(step.ok,step.error);A.deepEqual(order,['render','stills','clock']);
  A.equal(step.data.written,12);A.equal(step.data.stills,false);A.equal(step.data.rawSequence,true);
  const made=send('build',{job:job.id,params,preset,depth:false,rustShot:step.data.shot});
  const targetId=made.targetId,r=send('read',{targetId});
  A.deepEqual([r.mode,r.state,r.engine,r.cut,r.preset],['bridge','ready','live',.6,type]);
  A.deepEqual(r.window.map(t=>Math.round(t*30)),[12,23]);
  const l=h.c._layers.find(z=>z.id===targetId),m=h.g.DoveBridge.metadata(l);
  A.equal(m.uid,r.instanceUid);A.equal(m.assets.stamp,r.instanceUid);
  const map=h.project.itemByID(m.assets.map);A.equal(map.parentFolder.id,m.assets.folder);
  if(type==='color'){
   const patch={bridgeColor:mod.choices.orange,colorRange:86};
   const p=send('update',{targetId,expectSig:r.sig,params:patch});A.deepEqual(p.params.bridgeColor,patch.bridgeColor);
   A.equal(p.params.colorRange,86);
   const group=map._layers.find(f=>f.name==='Dove · color').property('ADBE Effect Parade');
   const fx=group.children.find(x=>x.matchName==='ADBE Linear Color Key2');
   A.equal(fx.property('ADBE Linear Color Key2-0007').value,1);
   A.equal(group.children.find(x=>x.matchName==='ADBE Invert').enabled,false);
  }
  if(type==='similar'){
   for(const mapSimilar of [14,86]){
    const old=send('read',{targetId}),next=send('update',{targetId,expectSig:old.sig,params:{mapSimilar}});
    A.equal(next.params.mapSimilar,mapSimilar);A.equal(next.soloSimilarity,true);
   }
  }
  const old=send('read',{targetId});A.ok(send('remove',{targetId,expectSig:old.sig}).removed);
  A.equal(h.c.numLayers,2);A.equal(h.A.outPoint,.6);A.equal(h.B.inPoint,.6);A.ok(h.A.enabled&&h.B.enabled);
 }
});
