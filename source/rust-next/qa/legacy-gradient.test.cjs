'use strict';
// Pure Node/ES3 mock tests, no AE, files, installation or project mutation.
const test=require('node:test'),vm=require('node:vm');
const chart=require('./legacy-chart.cjs'),gw=require('./legacy-chart-gradient.cjs');
const fs0=require('node:fs'),path0=require('node:path'),A=require('node:assert/strict');
function rustPlan(file) {
 const api=new WebAssembly.Instance(new WebAssembly.Module(fs0.readFileSync(file)),{}).exports;
 let n=0;
 function call(q){
  const bytes=Buffer.from(JSON.stringify(q));A.ok(bytes.length<=api.dove_limit());
  const input=api.dove_input();new Uint8Array(api.memory.buffer,input,bytes.length).set(bytes);
  const len=api.dove_call(bytes.length);
  const result=JSON.parse(Buffer.from(api.memory.buffer,api.dove_result(),len).toString('utf8'));
  if(!result.ok)throw new Error(result.error||'Rust plan failed');
  return result.data;
 }
 return params=>{
  const id='legacy-gradient-'+(++n),identity={action:'update',revision:n};
  const issue=call({op:'issue',id,identity,mutation:true,card:'gradientwipe',params});
  call({op:'settle',id,serial:issue.serial,identity});
  return issue.params;
 };
}
const engine=rustPlan(process.env.DOVE_GRADIENT_WASM||path0.join(__dirname,'../Dove/wasm/engine.wasm'));
const {init}=require('../inventory/motion-harness.cjs'),{forCapture}=require('../tests/smooth-fixture.cjs');
function build(smooth=false,legacy=false){
 const h=init(),id='gradientwipe',preset={id,name:'渐变擦除'},params={guideMode:0,wipeAngle:0,softness:12};
 if(legacy){h.g.DoveHeritage.guideDefs=null;h.load('adapter33.jsx');h.load('host.jsx');}
 const req={compId:h.c.id,atCti:true,frames:12,scope:'full',stack:true,preset,params,pair:true,adapter:id,picture:smooth?'sequence':'stills'};
 const prep=h.dispatch('prepare',req);A.ok(prep.ok,prep.error);
 const job=prep.data.data.job;h.flushFrames();h.panelStills(job,{depth:false});
 const data=job.rawSequence?undefined:forCapture(h,job);
 const result=h.dispatch('build',{job:job.id,compId:h.c.id,params,preset,adapter:id,data});
 A.ok(result.ok,result.error);let target=result.data;
 function edit(p,compile=true){
  const params={...p};h.g.DoveHeritage.guidePatch(target,params);
  const r=h.dispatch('update',{targetId:target.targetId,compId:h.c.id,params:compile?engine(params):params});
  if(r.ok)target=r.data;return r;
 }
 const host=()=>h.c._layers.find(x=>x.id===target.targetId);
 const meta=()=>h.g.DoveBridge.metadata(host());
 const comp=id=>h.project.itemByID(id);
 return {h,get target(){return target},meta,host,comp,edit};
}

const wipe=(g)=>g.comp(g.meta().adapter.writer.artisticId).layer(1).property('ADBE Effect Parade').property(1);
const rawField=g=>g.comp(g.meta().adapter.writer.guideId).layer(1).source;
const flat=v=>JSON.parse(JSON.stringify(v));
test('5.1 gradient | all ten modes route to native maps, no changes to classic recipe',()=>{
 const g=build(true);
 A.equal(g.meta().adapter.gradientVersion,1);A.equal(g.target.params.gwMode,-1);
 A.equal(g.target.params.softness,12);A.equal(g.target.params.guideMode,0);
 const types=g.h.g.DoveAdapter.definitions().types.gradientwipe;
 A.deepEqual(flat(types.defaults),{softness:12,guideMode:0,wipeAngle:0});
 const ids=[11,128,2,8,4,16,32,64,256,1664];
 for(let i=0;i<10;i++){
  const r=g.edit({gwMode:i});A.ok(r.ok,i+' '+r.error);
  const a=g.meta().adapter;
  A.equal(a.writer.gradientMask,ids[i]);
  A.equal(a.gradientPlan.source.gwMode,i);
  A.ok(!('_gwPlan' in a.params));A.ok(!('_gwInput' in a.params));
  const f=wipe(g);A.equal(f.matchName,'ADBE Gradient Wipe');
  const art=g.comp(a.writer.artisticId);
  A.equal(art.layer(f.property('ADBE Gradient Wipe-0003').value).source.id,a.writer.guideId);
  const raw=rawField(g);
  if(i===5)A.equal(raw.layer(1).source.id,a.gradientDepth);
  if(i===6)A.equal(raw.layer(1).source.layer(1).source.id,a.gradientMask);
  if(i===8)A.equal(raw.layer(1).source.numLayers,7);
  if(i===9){
   A.equal(raw.numLayers,3);
   // The AE 27 effect dump puts complexity and the seed at UI indices
   // 16 / 28, but their writable match names end in 0015 / 0027.
   for(const [layer,complexity,seed] of [[1,3,37347],[2,1,23076]]){
    const n=raw.layer(layer).property('ADBE Effect Parade').property(1);
    A.equal(n.matchName,'ADBE Fractal Noise');
    A.equal(n.property('ADBE Fractal Noise-0015').value,complexity);
    A.equal(n.property('ADBE Fractal Noise-0027').value,seed);
   }
  }
 }
 const before=g.meta().adapter.writer.gradientGraph;
 A.ok(g.edit({master:0}).ok);A.equal(g.meta().adapter.writer.gradientGraph,before);
 A.ok(g.edit({master:100}).ok);A.equal(g.meta().adapter.writer.gradientGraph,before);
 A.ok(g.edit({gwMode:-1,gwInvert:1}).ok);A.equal(g.meta().adapter.writer.gradientMask,0);
 A.equal(wipe(g).property('ADBE Gradient Wipe-0005').value,1);
});
test('5.1 gradient | seven independent contributions across nine levels and directional fractions',()=>{
 const g=build(true),keys=['gwSimilar','gwLuma','gwColor','gwEdges','gwDepth','gwSubject','gwSlices'];
 for(const v of [0,1,5,15,25,50,75,99,100]){
  const patch=Object.fromEntries(keys.map((k,i)=>[k,i===3?v:100-i*8]));
  const r=g.edit({...patch,gwMode:0,gwCount:v===100?32:2,wipeAngle:-113.7});A.ok(r.ok,r.error);
  const a=g.meta().adapter,raw=rawField(g),plan=a.gradientPlan;
  A.equal(raw.numLayers,v===0?6:7);A.equal(plan.source.wipeAngle,-113.7);
  const sum=Object.values(patch).reduce((a,b)=>a+b,0);
  let fraction=1,index=0;
  for(let i=6;i>=0;i--){
   if(!patch[keys[i]]){A.equal(plan.alpha[i],0);continue;}
   const layer=raw.layer(++index),opacity=layer.property('ADBE Transform Group').property('ADBE Opacity').value/100;
   A.ok(Math.abs(fraction*opacity-patch[keys[i]]/sum)<1e-5);
   fraction*=1-opacity;
  }
  A.ok(Math.abs(fraction)<1e-6);
 }
 const p=g.meta().adapter;
 A.equal(p.gradientPlan.slices.length,32);
 const snapshot={};g.h.g.DoveHeritage.guidePatch(g.target,snapshot);A.deepEqual(snapshot,{});
 const master={master:0};g.h.g.DoveHeritage.guidePatch(g.target,master);A.deepEqual(master,{master:0});
 const color=[.12,.239,.20001,1],r=g.edit({gwTint:color,gwMode:4});A.ok(r.ok,r.error);
 A.deepEqual(flat(g.meta().adapter.params.gwTint),color);
 const ramp=g.edit({gwMode:1,wipeAngle:90});A.ok(ramp.ok,ramp.error);
 const gate=rawField(g).layer(1).property('ADBE Effect Parade').property(1);
 const hi=gate.property('ADBE Ramp-0001').value,lo=gate.property('ADBE Ramp-0003').value;
 A.ok(Math.abs(hi[0]-lo[0])<1e-5);A.ok(hi[1]<1&&lo[1]>1079);
});
test('5.1 gradient | stale, missing or forged input and unavailable model retain prior graph',()=>{
 const g=build(),before=()=>g.meta().adapter.writer.gradientGraph,initial=before();
 A.ok(!Object.hasOwn(g.target.params,'gwDepth'));
 for(const mode of [5,6]){
  const r=g.edit({gwMode:mode});A.equal(r.ok,false);A.equal(r.code,'NEEDS_REFRESH');A.equal(before(),initial);
 }
 const lost=g.edit({gwMode:3},false);A.equal(lost.ok,false);A.equal(lost.code,'INVALID_PARAM');A.equal(before(),initial);
 const raw={gwMode:2};g.h.g.DoveHeritage.guidePatch(g.target,raw);
 const old=engine(raw);old._gwPlan.source.gwMode=1;
 A.throws(()=>g.h.g.DoveAdapter.preflight(g.host(),g.meta(),flat(old)),/渐变引导/);
 const invalid=flat(raw);invalid._gwInput.gwTint=[1,2,3,1];
 A.throws(()=>engine(invalid),/颜色/);
 const ok=engine(raw);ok._gwPlan.alpha[1]=101;
 A.throws(()=>g.h.g.DoveAdapter.preflight(g.host(),g.meta(),ok),/渐变引导/);
 A.equal(before(),initial);
 A.ok(g.edit({gwMode:1}).ok);
 const gate=rawField(g).layer(1).property('ADBE Effect Parade').property(1);
 const start=gate.property('ADBE Ramp-0001');start.setValue([13,7]);
 const oldId=g.meta().adapter.assets.fx;
 const blocked=g.edit({gwInvert:1});A.equal(blocked.ok,false);A.equal(blocked.code,'OWNERSHIP_CONFLICT');
 A.equal(oldId,g.meta().adapter.assets.fx);A.deepEqual(flat(start.value),[13,7]);
});
test('5.1 gradient | legacy instance cannot inherit controls through an unrelated edit',()=>{
 const g=build(false,true);
 A.ok(!Object.hasOwn(g.meta().adapter,'gradientVersion'));
 A.deepEqual(flat(g.meta().adapter.params),{softness:12,guideMode:0,wipeAngle:0});
 g.h.load('../js/heritage.js');g.h.load('adapter33.jsx');g.h.load('host.jsx');
 A.ok(g.edit({guideMode:1,softness:76}).ok);
 A.deepEqual(flat(g.meta().adapter.params),{softness:76,guideMode:1,wipeAngle:0});
 A.equal(g.edit({gwInvert:1}).code,'INVALID_PARAM');
 A.equal(g.target.adapter.defs.length,3);
});
test('5.1 gradient | UI sends only released fields and computes the adjacent limit deliberately',()=>{
 const g=build(),h=g.h.g.DoveHeritage;
 const p=flat(g.target.params),old=flat(p);p.gwLow=74;p.gwHigh=73;
 const prior={...p,gwLow:15};h.prepareEdit(p,prior);A.equal(p.gwHigh,76);
 const current={...p,gwHigh:26};h.prepareEdit(current,p);A.equal(current.gwLow,24);
 const unrelated={master:0.0001};h.prepareEdit(unrelated,old);A.deepEqual(unrelated,{master:.0001});
 const patch={gwCount:2,gwMode:7};h.guidePatch(g.target,patch);
 A.equal(patch._gwInput.gwCount,2);A.equal(patch._gwInput.gwMode,7);
 A.deepEqual(flat(g.target.params),old);
 const plan=engine(patch);A.ok(plan._gwPlan);A.ok(!Object.hasOwn(plan,'_gwInput'));
 A.deepEqual(Object.keys(plan).sort(),['_gwPlan','gwCount','gwMode']);
});

test('gradient chart | every guarded host branch parses and independent optical signals are visible',()=>{
 const target={mode:'bridge',type:'gradientwipe'};
 for(const op of ['guideRead','reopen','undo','redo','frame','status','restore']){
  const text=gw.source({op,target,expected:{mode:0,invert:1}});
  new vm.Script(text);
  if(['guideRead','reopen','undo','redo'].includes(op)){
   A.ok(text.includes('sourceGuard();'));A.ok(text.includes("ok(is(trial),'outside disposable project')"));
   A.ok(text.includes("ad.type==='gradientwipe'"));A.throws(()=>gw.source({op,target:{mode:'fx'}}));
  }
 }
 const image=Buffer.alloc(640*360*4);
 for(let y=0,i=0;y<360;y++)for(let x=0;x<640;x++,i+=4){
  image[i]=image[i+1]=image[i+2]=255-Math.round(x*255/639);image[i+3]=255;
 }
 const values=gw.guideValues(image);A.ok(values.axis[0]>199&&values.axis[1]===0);
 const good={name:'right',guide:{values,alpha:0,rgba:'a'},native:{knots:[100,49,0],softMax:100,soft:12,mode:1},fields:{softness:12},
  steps:[{frame:18,alpha:0,rgba:'bright',progress:[1,1,.5,0,0]}]};
 A.deepEqual(gw.audit(good),[]);
 const bad=structuredClone(good);bad.guide.alpha=2;bad.native.knots=[0,100,0];bad.steps[0].alpha=20;bad.native.soft=1;
 A.equal(gw.audit(bad).length,4);
 const flip=structuredClone(good);flip.name='reverse';
 A.equal(gw.contrast([good,flip])[0].issues.length,2);
 flip.steps[0].rgba='other';flip.steps[0].progress.reverse();
 A.equal(gw.contrast([good,flip])[0].issues.length,0);
 flip.guide.rgba='stale';A.equal(gw.contrast([good,flip])[0].issues.length,1);
});
test('gradient chart | end-to-end dry runs cover reopen, history, levels, unique frames and held outcomes',async t=>{
 const metric=require('./legacy-chart-metric.cjs'),image=Buffer.alloc(640*360*4,255);
 t.mock.method(metric,'completed',async()=>({data:image,meta:{alpha:0,rgba:'guide'}}));
 async function simulate(group,held=false) {
  const plan=chart.options(group),modes=new Set(),files=new Set(),records=new Set(),attempts=[],mock=build(plan.analysis);
  const sets=plan.charts.map((q,i)=>({shot:2+i,kind:q.name,left:101+i*2,right:102+i*2}));
  const trial=path0.join(__dirname,'no-aep-is-created.aep');
  const env={epoch:'s01',ids:sets[0],kind:sets[0].kind,tag:'fixture',target:null};
  const report={sets,frames:0,items:[],issues:[]},loc={trial,proof:__dirname};
  const source=Buffer.alloc(image.length,50),master=Buffer.alloc(image.length,210);
  for(let i=3;i<source.length;i+=4)source[i]=255;
  let state,prev,redo,n=900;
  const api={plan,env,report,loc,stable:async()=>{},check:async()=>{},delay:async()=>{},held:()=>held,
   flag:(id,error)=>report.issues.push([id,error]),cancelJob:async()=>attempts.push('cancel'),
   record:(k,r)=>{A.ok(r);A.ok(!records.has(k),k);records.add(k);},
   gradientPatch:async(target,patch)=>{
    const v={...patch};mock.h.g.DoveHeritage.guidePatch(target,v);return v;
   },
   waitShot:async q=>({written:2,shot:{job:q.job.id,a:q.aId,b:q.bId,window:q.window},analysis:plan.analysis?{frames:[12,23]}:null}),
   async frame(name,f){
    A.ok(!files.has(name),name);files.add(name);report.frames++;
    const side=f<18,active=env.target&&state.params.master&&f>12&&f<23,p=active?state.params.gwInvert:-1;
    return {data:active?master:side?source:image,meta:{sha:'mock',rgba:active?'active'+p:String(side),frame:f,alpha:0}};
   },
   async invoke(op,fields){
    switch(op){
     case 'activate':return {epoch:env.epoch,id:fields.next.shot};
     case 'guideRead':{
      const name=fields.output;A.ok(!files.has(name),name);files.add(name);
      A.equal(fields.expected.mode,state.params.gwMode);A.equal(fields.expected.invert,state.params.gwInvert);
      return {mode:state.params.gwMode,invert:state.params.gwInvert,uid:state.instanceUid,output:name,guide:state.guide,
       plan:state.plan,mask:state.plan?.mask,graph:'fake',knots:[100,50,0],soft:state.params.softness/100,softMax:1};
     }
     case 'undo':redo=state;state=prev;break;
     case 'redo':state=redo;break;
     case 'reopen':return {id:env.ids.shot,epoch:env.epoch+'r',file:trial};
     default:throw Error(op);
    }
    return {id:env.ids.shot,epoch:env.epoch};
   },
   async command(op,request) {
    attempts.push(op);
    switch(op){
     case 'prepare':return {done:false,data:{job:{id:23,first:17,last:18},aId:env.ids.left,bId:env.ids.right,cut:.6,window:[.4,23/30]}};
     case 'build':{
      if(held)throw Error('unknown receipt');
      state=flat(mock.target);
      Object.assign(state,{active:true,sig:'verified',targetId:++n,instanceUid:'u'+n,window:[.4,23/30],guide:++n});
      state.params.master=100;return state;
     }
     case 'read':return state;
     case 'remove':A.equal(request.targetId,state.targetId);return {removed:true};
     case 'update':{
      const out=engine(request.params),plan=out._gwPlan;
      A.equal(request.targetId,state.targetId);A.equal(request.preset.id,'gradientwipe');A.equal(request.expectSig,state.sig);
      delete out._gwPlan;prev=state;state=structuredClone(state);Object.assign(state.params,out);state.sig='s'+(++n);
      if(!Object.hasOwn(out,'master'))state.guide=++n;
      if(state.params.gwMode<0)state.plan=null;else if(plan)state.plan=plan;
      if(state.params.gwMode>=0)A.ok(state.plan);
      modes.add(state.params.gwMode);
      Object.assign(state.adapter.params,out);return state;
     }
     default:throw Error(op);
    }
   }
  };
  if(held){
   await A.rejects(gw.run(api),/unknown receipt/);A.deepEqual(attempts,['prepare','build']);return;
  }
  await gw.run(api);A.equal(env.target,null);
  A.ok(report.items.some(x=>x.name==='reopened'));A.ok(report.items.some(x=>x.name==='retuned'));
  A.equal(report.gains.length,plan.analysis||plan.pilot?2:9);
  if(plan.analysis)A.ok(modes.has(5)&&modes.has(6));
  else A.ok(!modes.has(5)&&!modes.has(6));
  if(group==='gradient')A.deepEqual([...modes].sort((a,b)=>a-b),[-1,0,1,2,3,4,7,8,9]);
 }
 for(const group of ['gradient-pilot','gradient','gradient-analysis'])await simulate(group);
 await simulate('gradient-pilot',true);
});
const refresh=g=>{const h=g.h,compId=h.c.id,prep=h.dispatch('prepare',{refreshId:g.target.targetId,compId});if(!prep.ok)return prep;const job=prep.data.data.job;h.flushFrames();h.panelStills(job,{depth:false});return h.dispatch('build',{job:job.id,compId,depth:false,data:job.rawSequence?undefined:forCapture(h,job)});};
test('5.1 gradient | only real frame-complete depth and mask are accepted; mixed patch does not write master first',()=>{
 const g=build(true),h=g.h;A.ok(g.edit({gwMode:5}).ok);
 const ad=g.meta().adapter,depth=g.comp(ad.gradientDepth);
 const original={master:g.target.params.master,fx:ad.assets.fx};
 const verify=(kind,patch)=>{
  const r=g.edit({...patch,master:11});A.equal(r.ok,false);A.equal(r.code,'NEEDS_REFRESH');A.match(r.error,kind);
  A.equal(g.meta().adapter.assets.fx,original.fx);
  A.equal(h.dispatch('read',{targetId:g.target.targetId,compId:h.c.id}).data.params.master,original.master);
 };
 depth.useProxy=true;verify(/景深/,{gwNear:0});A.equal(h.dispatch('read',{targetId:g.target.targetId,compId:h.c.id}).data.state,'stale');
 depth.useProxy=false;
 const width=depth.width;depth.width=width-1;verify(/景深/,{gwNear:0});depth.width=width;
 const first=depth.file;depth.file=g.comp(ad.gradientMask).file;verify(/景深/,{gwNear:0});depth.file=first;
 const d=depth.duration;depth.duration-=depth.frameDuration;verify(/景深/,{gwNear:0});depth.duration=d;
 A.ok(g.edit({gwMode:6}).ok);
 original.fx=g.meta().adapter.assets.fx;
 // h.File belongs to the in-memory sandbox, never a native path.
 const m=g.meta(),path=m.data.dir+'/mask/mask_'+String(m.data.frames[0]+6).padStart(6,'0')+'.png';
 A.match(path,/^\/virtual\//);const file=new h.File(path);A.ok(file.exists);A.ok(file.remove());
 verify(/主体.*帧缺失/,{gwInvert:1});
 // The user can turn off the affected channel without a model fallback.
 A.ok(g.edit({gwMode:1}).ok);
});
test('5.1 gradient | refresh reuses the compiled plan, rebinds new sequence IDs, never adopts a legacy instance',()=>{
 for(const kind of ['depth','ordinary','legacy']){
  const g=build(kind==='depth',kind==='legacy'),h=g.h;
  if(kind==='legacy'){h.load('../js/heritage.js');h.load('adapter33.jsx');h.load('host.jsx');}
  else A.ok(g.edit({gwMode:kind==='depth'?5:7,wipeAngle:17.9,gwCount:14,gwInvert:1}).ok);
  const old=g.meta().adapter;
  const r=refresh(g);A.ok(r.ok,r.error);A.notEqual(r.data.targetId,g.target.targetId);
  const ad=h.g.DoveBridge.metadata(h.c._layers.find(x=>x.id===r.data.targetId)).adapter;
  A.deepEqual(flat(ad.params),flat(old.params));A.equal(ad.gradientVersion,old.gradientVersion);
  if(kind==='legacy')A.ok(!Object.hasOwn(ad.params,'gwMode'));
  else A.deepEqual(flat(ad.gradientPlan),flat(old.gradientPlan));
  if(kind==='depth')A.ok(ad.gradientDepth&&ad.gradientDepth!==old.gradientDepth);
 }
});
test('5.1 gradient | user-edited time and map expressions survive retune or refresh',()=>{
 const g=build();
 A.ok(g.edit({gwMode:4,gwInvert:1,gwRange:57}).ok);
 const effect=wipe(g).property('ADBE Gradient Wipe-0001');
 effect.expression='value + 0.3';effect.expressionEnabled=true;
 const h=g.h,read=()=>h.dispatch('read',{targetId:g.target.targetId,compId:h.c.id}).data;
 const original=read(),oldId=g.meta().adapter.assets.fx,edited=()=>{A.equal(g.meta().adapter.assets.fx,oldId);A.equal(effect.expression,'value + 0.3');};
 const r=g.edit({master:7,gwRange:63});A.equal(r.code,'OWNERSHIP_CONFLICT');edited();
 A.equal(read().params.master,original.params.master);
 A.throws(()=>h.g.DoveAdapter.preflight(g.host(),g.meta(),{}, {durationFrames:16}),/手动修改/);
 const f=refresh(g);A.equal(f.ok,false);A.equal(f.code,'OWNERSHIP_CONFLICT');edited();
});
test('gradient chart | AE host percentage conversion is explicit and cannot hide a clipped endpoint',()=>{
 const src={name:'classic',guide:{values:{hi:255,lo:0,sat:0},alpha:0},steps:[],fields:{softness:0},
  native:{mode:7,soft:0,softMax:1,completionMax:1,knots:[1,.41948159278739,4.32986979603811e-15]}};
 A.deepEqual(gw.audit(src),[]);
 const archived=structuredClone(src);delete archived.native.completionMax;
 A.deepEqual(gw.audit(archived),['原生擦除表达式端点或中点错误']);
 for(const k of [null,1,100]){
  const v=structuredClone(src);v.native.completionMax=k;
  v.native.knots=v.native.knots.map(x=>x*(k||1));A.deepEqual(gw.audit(v),[]);
  v.native.knots[0]*=.65;A.equal(gw.audit(v).length,1);
 }
 for(const knots of [[1,0,0],[1,1,0],[1,.5,.005],[1,NaN,0]]){
  const v=structuredClone(src);v.native.knots=knots;A.equal(gw.audit(v).length,1);
 }
});
test('5.1 gradient | isolate tilted strips, own their lifetime, and keep the B/A image outside the guide coverage adjustment',()=>{
 const g=build();
 for(const [gwCount,wipeAngle] of [[11,32.8],[8,0],[32,87.9],[2,-128]]){
  const r=g.edit({gwMode:7,gwCount,wipeAngle,gwOrganic:0,gwSmooth:0});A.ok(r.ok,r.error);
  const field=rawField(g),layer=field.layer(1),child=layer.source;
  A.equal(layer.name,'Dove Strip Priority');A.equal(child.numLayers,1);
  A.ok(g.meta().adapter.assets.owned.includes(child.id));
  A.equal(child.layer(1).name,'Dove Layered Strips');
  A.equal(child.layer(1).property('ADBE Root Vectors Group').numProperties,gwCount);
  const map=layer.property('ADBE Effect Parade').property(1);
  A.equal(map.matchName,'ADBE Shift Channels');A.equal(map.property('ADBE Shift Channels-0001').value,9);
  const guide=g.comp(g.meta().adapter.writer.guideId).layer(1);
  A.equal(guide.source.id,field.id);A.notEqual(guide.source.id,g.host().source.id);
 }
 const field=rawField(g),owned=field.layer(1).source;
 owned.layer(1).name+=' manual';
 const blocked=g.edit({gwMode:1});A.equal(blocked.ok,false);A.equal(blocked.code,'OWNERSHIP_CONFLICT');
 A.equal(rawField(g).id,field.id);
});

test('5.1 gradient | linear range controls survive a non-default input span and guard a manual threshold change',()=>{
 const g=build(),guide=()=>g.comp(g.meta().adapter.writer.guideId).layer(1);
 let knob;
 for(const [gwLow,gwHigh] of [[0,100],[19,87],[0,25],[75,100],[75,77],[14,27],[63,66],[45,51]]){
  const result=g.edit({gwMode:1,gwLow,gwHigh,gwSmooth:0,gwOrganic:0});A.ok(result.ok,result.error);
  const f=guide().property('ADBE Effect Parade'),path=[];
  for(let i=1;i<=f.numProperties;i++){
   const fx=f.property(i);if(fx.matchName!=='ADBE Exposure2')continue;
   A.equal(fx.property('ADBE Exposure2-0022').value,1);
   const ev=fx.property('ADBE Exposure2-0003').value;
   knob=fx.property('ADBE Exposure2-0004');A.ok(Math.abs(knob.value)<=2);
   path.push([Math.pow(2,ev),knob.value]);
  }
  A.equal(path.length,gwLow===0&&gwHigh===100?0:(100-gwHigh)>2*(gwHigh-gwLow)?2:1);
  for(const u of [0,.19,.29,.5,.71,.87,1]){
   const v=(100-gwHigh+u*(gwHigh-gwLow))/100;
   const q=path.reduce((x,[gain,bias])=>x*gain+bias,v);A.ok(Math.abs(q-u)<.00005);
  }
 }
 const original=guide().id;
 knob.setValue(-.22);
 const denied=g.edit({gwHigh:87});A.equal(denied.ok,false);A.equal(denied.code,'OWNERSHIP_CONFLICT');
 A.equal(guide().id,original);A.equal(knob.value,-.22);
});




