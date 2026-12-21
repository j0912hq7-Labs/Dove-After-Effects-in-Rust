'use strict';
const vm=require('node:vm'),a=require('node:assert/strict'),test=require('node:test');
const p=require('./legacy-chart-prism.cjs'),chart=require('./legacy-chart.cjs');
test('read-only PNG observation slows after 2 seconds and accepts late complete IEND without rendering',async()=>{
 const {stableFile}=require('./legacy-chart-probe.cjs'),png=require('../Dove/js/png.js');
 const fs=require('node:fs'),path=require('node:path'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dove-prism-delay-'));
 const file=path.join(dir,'late.png'),bytes=Buffer.from(png.encode(384,192,'rgba',Buffer.alloc(384*192*4,255)));
 try{
  const waits=[];
  const q=await stableFile(file,async ms=>{
   waits.push(ms);
   if(waits.length===85)fs.writeFileSync(file,bytes.subarray(0,-12),{flag:'wx'});
   if(waits.length===88)fs.appendFileSync(file,bytes.subarray(-12));
  });
  a.equal(q.summary.bytes,bytes.length);a.equal(waits.length,89);
  a.ok(waits.slice(0,45).every(v=>v===45));a.ok(waits.slice(45).every(v=>v===200));
  a.deepEqual(fs.readFileSync(file),bytes);
  const broken=Buffer.from(bytes);broken[broken.length-9]=1;
  fs.writeFileSync(file,broken);let elapsed=0;
  await a.rejects(stableFile(file,async ms=>{elapsed+=ms;}),/不重发/);
  a.ok(elapsed>=60000&&elapsed<60200);a.deepEqual(fs.readFileSync(file),broken);
  fs.unlinkSync(file);elapsed=0;
  await a.rejects(stableFile(file,async ms=>{elapsed+=ms;}),/不重发/);
  a.ok(elapsed>=60000&&elapsed<60200);a.ok(!fs.existsSync(file));
 }finally{if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(dir);}
});
function trial(method,opts={}){
 const records=[],plate={id:5,index:2},chart={id:9},L=[plate];
 const c={id:2,width:384,height:192,layer:k=>L[k-1],get numLayers(){return L.length;},layers:{add(source){
  const fx={numProperties:0,canAddProperty:()=>false,addProperty(matchName){
   if(opts.failAt===matchName)throw Error('missing effect');
   const properties={};records.push({matchName,properties});
   return {matchName,property(key){return {setValue(v){
    properties[key]=v;
    if(opts.resetAxis&&key===matchName+'-0011')properties[matchName+'-0010']=223;
   },get value(){return properties[key];}};}};
  }};
  const result={enabled:true,source,id:6,index:1,containingComp:c,property:()=>fx,remove(){a.equal(L.shift(),result);}};
  L.unshift(result);return result;
 }}};
 const x={method,frame:18,mode:'opaque',query:opts.query||'image',tag:'trial',beforeBits:opts.bits||32,
  ids:{shot:2,chart:9,plate:5},target:null,...opts.extra};
 const g={DoveRustHost:{epoch:()=>93}},app={effects:[],project:{bitsPerChannel:opts.bits||32}};
 let checked=0;
 const sample=()=>({kind:'points'}),frame=()=>{if(opts.fail)throw Error('render error');return {kind:'frame'};};
 const guard=()=>{a.deepEqual(L,[plate]);checked++;};
 let r;
 try{r=vm.runInNewContext('('+(opts.fn||p.experiment).toString()+')(x,g,c,plate,chart,sample,frame,guard)',{x,g,c,plate,chart,sample,frame,guard,app,BlendingMode:{LIGHTEN:42,NORMAL:1}});}
 finally{a.deepEqual(L,[plate]);}
 a.equal(checked,1);a.equal(r.epoch,93);a.equal(r.restored,true);return {r,records};
}
test('only the isolated layer receives the diagnostic recipe and it is removed on failure',()=>{
 a.throws(()=>trial('guard',{extra:{target:{id:1}}}),/sole calibration/);
 a.throws(()=>trial('self',{extra:{ids:{shot:2,chart:1,plate:5}}}),/sole calibration/);
 a.throws(()=>trial('self',{failAt:'ADBE Tint'}),/missing effect/);
 a.throws(()=>trial('self',{fail:true}),/render error/);
 a.throws(()=>trial('unsafe'),/unknown recipe/);
 a.throws(()=>trial('self',{bits:8,query:'float'}),/invalid mode/);
});
test('FOV profiles preserve optical center, intensity, order, and the same disposable chart',()=>{
 const f=require('./legacy-chart-prism-fov.cjs'),plan=p.options('prism-fov'),all=['stock',...plan.methods],shots=new Set();
 a.equal(plan.methods.length*plan.modes.length,22);
 for(const method of all){
  const query=method==='stock'?'native':'image',extra=f.fields(method);
  const fields={method,op:'prism',query,beforeBits:32,frame:18,mode:'opaque',target:null,...extra};
  a.match(p.source(fields),/function experiment/);
  const {r}=trial(method,{query,extra,fn:f.experiment});
  f.verify(fields,JSON.parse(JSON.stringify(r)));
  if(method!=='stock'){
   const v=trial(method,{query:'float',extra,fn:f.experiment});
   f.verify({...fields,query:'float'},JSON.parse(JSON.stringify(v.r)));
   for(const mode of plan.modes)shots.add(method+'/'+mode);
  }
  if(method.startsWith('vr-')){
   a.throws(()=>trial(method,{extra,fn:f.experiment,fail:true}),/render error/);
   a.throws(()=>trial(method,{extra,fn:f.experiment,failAt:'Mettle SkyBox Chromatic Aberrat'}),/missing effect/);
   a.throws(()=>trial(method,{extra,fn:f.experiment,resetAxis:true}),/field reset after setup/);
   const bad=JSON.parse(JSON.stringify(r));bad.settings[0][5]=0;
   a.throws(()=>f.verify(fields,bad));
  }
  a.throws(()=>p.source({...fields,beforeBits:16}));
  a.throws(()=>p.source({...fields,target:{id:17}}));
  a.throws(()=>p.source({...fields,fov:{...fields.fov,height:0}}));
 }
 a.equal(shots.size,22);
});
test('FOV audit catches lost or reversed color even when alpha is unchanged, including the outer rows',()=>{
 const {fovSignal}=require('./legacy-prism-report.cjs');
 const image=()=>({width:384,height:192,depth:16,channels:4,data:new Uint16Array(384*192*4)});
 const raw=image(),reference=image(),reversed=image(),edge=image(),test=image();
 reference.data[0]=248;reference.data[2]=5;raw.data[0]=raw.data[2]=128;
 reversed.data[0]=8;reversed.data[2]=251;
 test.data[3]=56000;edge.data[(40*384)*4+3]=65535;test.data[(40*384)*4+3]=65510;
 const bad=fovSignal(raw,reference,reversed,edge,test);
 a.equal(bad.alignment,-1);a.equal(bad.relative,1);a.equal(bad.moved,1);a.equal(bad.peak,56000);
 a.equal(bad.core,25);a.equal(bad.poles,56000);a.equal(bad.exterior,1);a.equal(bad.loss,1);
 const good=fovSignal(raw,reference,reference,edge,edge);a.equal(good.alignment,1);a.equal(good.referenceDifference,0);
 const gone=fovSignal(raw,reference,raw,edge,edge);a.equal(gone.relative,0);a.equal(gone.alignment,null);
});
test('only 32-bit trials use signed offsets, each mask names its actual source',()=>{
 for(const bits of [8,16,32])for(const method of p.options('prism-pilot').methods){
  const {r,records}=trial(method,{bits});a.equal(r.bits,bits);a.equal(r.result.kind,'frame');
  const offsets=records.filter(z=>z.matchName==='ADBE Exposure2'&&'ADBE Exposure2-0014' in z.properties);
  const signed=bits===32&&!['raw','again','stock','preserve','linear'].includes(method);
  a.equal(offsets.length,+signed);
  if(signed){
   a.equal(offsets[0].properties['ADBE Exposure2-0014'],-2);a.equal(offsets[0].properties['ADBE Exposure2-0019'],-2);
  }
  if(['self','self-straight','plate'].includes(method)){
   const last=records.at(-1);a.equal(last.matchName,'ADBE Set Matte3');
   a.equal(last.properties['ADBE Set Matte3-0001'],method==='plate'?2:1);
   a.equal(last.properties['ADBE Set Matte3-0006'],method==='self-straight'?0:1);
  }
 }
 a.equal(trial('guard',{query:'float'}).r.result.kind,'points');
 a.equal(trial('stock',{query:'native'}).r.result.details.length,0);
});
test('alternative channel inputs use the adjustment itself, including the original alpha at slot 4',()=>{
 for(const bits of [8,16,32])for(const method of p.options('prism').methods){
  const {records}=trial(method,{bits});
  if(!/^(set|simple)/.test(method))continue;
  const f=records.at(-1);a.equal(f.matchName,'ADBE Set Channels');
  a.equal(f.properties['ADBE Set Channels-0007'],1);a.equal(f.properties['ADBE Set Channels-0008'],4);
  if(/^set-/.test(method))a.equal(f.properties['ADBE Set Channels-0003'],1);
 }
});
test('capture and numerical evidence are independent and raw inputs remain untouched',()=>{
 const raw={width:384,height:192,depth:16,channels:4,data:new Uint16Array(384*192*4)};
 const dst={...raw,data:raw.data.slice(0)};
 for(let i=3;i<raw.data.length;i+=4)raw.data[i]=dst.data[i]=32768;
 for(let y=4;y<188;y++)for(let x=101;x<107;x++)dst.data[(384*y+x)*4]=65535;
 const d=p.measure(raw,dst);a.deepEqual(d.edge,[255,0,0]);a.equal(d.delta.different,0);a.equal(d.delta.overOneCode,0);
 dst.data[3]+=127;const damage=p.measure(raw,dst);a.equal(damage.delta.overOneCode,1);a.equal(raw.data[3],32768);
});
test('full-frame VR routes use the live native properties, keep source identity and never coerce alpha to fully opaque',()=>{
 const plan=chart.options('prism-vr');a.deepEqual(plan.depths,[32,16,8]);
 for(const method of plan.methods.filter(v=>v.startsWith('vr-'))){
  const native=trial(method),effects=native.records.filter(v=>v.matchName==='Mettle SkyBox Chromatic Aberrat');
  a.equal(effects.length,method.startsWith('vr-dual')?2:1);
  for(const e of effects){
   const prop=n=>e.properties[e.matchName+'-'+String(n).padStart(4,'0')];
   a.deepEqual([...prop(3)],[192,96]);a.equal(prop(7),60);a.equal(prop(9),0);a.equal(prop(2),1);
   if(prop(4)<0){a.equal(prop(4),-8.25);a.equal(prop(5),0);a.equal(prop(6),8.25);}
   else{a.equal(prop(4)/2,prop(5));a.equal(prop(6),0);}
  }
  if(method.endsWith('-set')){
   const tail=native.records.at(-1);a.equal(tail.matchName,'ADBE Set Channels');
   a.equal(tail.properties['ADBE Set Channels-0007'],1);a.equal(tail.properties['ADBE Set Channels-0008'],4);
  }
  a.throws(()=>trial(method,{fail:true}),/render error/);
 }
});
test('probe uses only the approved depth fixture and fixed evaluation time',()=>{
 for(const group of ['prism','prism-pilot','prism-float','prism-vr','prism-edge']){
  const opt=chart.options(group);a.deepEqual(opt,p.options(group));
  for(const method of opt.methods){
   const args={op:'prism',method,target:null,query:'image',frame:18};
   const source=p.source(args);a.match(source,/if\(x.op==='prism'\)result=/);new vm.Script(source);
   a.throws(()=>p.source({...args,frame:17}));
   a.throws(()=>p.source({...args,target:{id:5}}));
  }
 }
});
test('the two outer-edge float points are bound to this frame, bit depth, mode and stamp',()=>{
 const req={op:'prism',method:'raw',frame:18,target:null,mode:'edge',query:'edgefloat',points:[42,43],beforeBits:32};
 const source=p.source(req);a.match(source,/u===42\|\|u===43/);new vm.Script(source);
 for(const bad of [{points:[42,44]},{mode:'ramp'},{beforeBits:16},{frame:17},{target:{id:2}}])a.throws(()=>p.source({...req,...bad}));
 const result={bpc:32,points:[42,43],error:'',text:'abc123abc123|0,0,0,0,0,0,0,0.001'};
 a.deepEqual(p.readEdge(result,'abc123abc123'),{x42:[0,0,0,0],x43:[0,0,0,.001]});
 a.throws(()=>p.readEdge(result,'xyz123abc123'));
 for(const bad of [{text:'abc123abc123|1,2,3,4,5,6,7,NaN'},{points:[43,42]},{bpc:16},{error:'missing'}])a.throws(()=>p.readEdge({...result,...bad},'abc123abc123'));
});
test('an opaque or incorrectly mapped procedural alpha is never treated as a valid gradient',()=>{
 const samples=Object.fromEntries([48,144,240,336].map(x=>[x,[0,0,0,x/384]]));
 p.rampBaseline({channels:4,samples});a.throws(()=>p.rampBaseline({channels:3,samples}));
 samples[240][3]=1;a.throws(()=>p.rampBaseline({channels:4,samples}));
});
test('sample failures restore the feathered mask, and a failed gradient capture removes only the temporary test effects',()=>{
 for(const mode of ['edge','ramp']){
  const mask={maskMode:0},effects=[],plate={id:5,comment:'trial input',property:k=>k==='ADBE Mask Parade'?{property:()=>mask}:{
   get numProperties(){return effects.length;},property:n=>effects[n-1],
   addProperty(matchName){const v={matchName,property(){return {setValue(value){this.value=value;}};},remove(){a.equal(effects.pop(),v);}};effects.push(v);return v;}
  }};
  const ctx={app:{project:{bitsPerChannel:32}},MaskMode:{NONE:0,ADD:1},plate,chart:{id:9},c:{numLayers:1,layer:()=>plate,id:2,width:384,height:192},
   x:{mode,tag:'trial',method:'raw',beforeBits:32,frame:18,query:mode==='edge'?'edgefloat':'image',points:[42,43],ids:{plate:5,chart:9,shot:2}},
   stop(){throw Error('capture failed');}};
  a.throws(()=>vm.runInNewContext('('+p.experiment.toString()+')(x,null,c,plate,chart,stop,stop,null)',ctx),/capture failed/);
  a.equal(mask.maskMode,0);a.equal(effects.length,0);a.equal(ctx.x.mode,mode);a.equal(plate.comment,'trial input');
 }
});
test('calibrated live, no-gate, channel-transfer and CRT trials have distinct immutable paths',()=>{
 for(const [group,expected] of Object.entries({'prism-live':333,'prism-live-pilot':37,'prism-plain':225,'prism-plain-pilot':25,'prism-pack':73})){
  const plan=chart.options(group);a.deepEqual(plan,p.options(group));
  const frames=p.liveSteps(plan).flatMap(([step,,times,bypass])=>times.flatMap(f=>p.transfers(plan,step,bypass)
   .map(t=>[step,f,t.mute,t.transfer].join('/'))));
  a.equal(frames.length*plan.modes.length*plan.depths.length,expected);a.equal(new Set(frames).size,frames.length);
 }
 const crt=chart.options('prism-crt-motion'),samples=p.motionCrtShots(crt);a.equal(samples.length,222);
  const octet=chart.options('prism-crt-motion8');a.deepEqual(octet.depths,[8]);
  a.deepEqual(p.motionCrtShots(octet),samples.filter(v=>v.bits===8));
 a.equal(new Set(samples.map(s=>s.key)).size,samples.length);
 for(const op of ['prismJoin','prismPoint','prismPhoto','check','prismReopen','prismEnd','status','restore']){
  const src=p.source({op,surface:'edge',prismPair:op==='prismJoin'?null:{left:6}});new vm.Script(src);
 }
 a.throws(()=>p.source({op:'prismJoin',surface:'unknown'}));
 a.throws(()=>p.source({op:'prismJoin',surface:'edge',target:{id:1}}));
 a.throws(()=>p.source({op:'delete',prismPair:{left:6}}));
});
test('channel risk is reported separately for the stationary component, displaced components and original alpha',()=>{
 const mk=()=>({width:384,height:192,depth:16,channels:4,data:new Uint16Array(384*192*4).fill(65535)});
 const src=mk(),actual=mk(),trial=mk();
 trial.data[1]=123;trial.data[6]=456;trial.data[11]=0;
 const g=p.colorCheck(src,actual,trial,'side'),b=p.colorCheck(src,actual,trial,'post');
 a.equal(g.carrierChanged,1);a.equal(g.carrierWorst,65535-123);a.equal(g.opaqueLoss,1);
 a.equal(b.carrierChanged,1);a.equal(b.carrierWorst,65535-456);a.equal(b.opaqueLoss,1);
 a.notEqual(g.carrierMAE8,b.carrierMAE8);a.equal(g.alphaMatching,384*192-1);
 a.equal(g.neutralCount,384*192-1);a.equal(b.channel,'B');a.equal(g.channel,'G');
});
test('every newly added trial effect is removed by the exact layer id and unique tag when native capture fails',()=>{
 const {init}=require('../inventory/motion-harness.cjs'),h=init(),T=h.g.DoveBridge.tools,out=h.c;
 const make=(name,vr)=>{
  const l=out.layers.addSolid([1,1,1],name,out.width,out.height,1,out.duration);l.adjustmentLayer=true;
  T.fx(l,'ADBE Tint','before');
  const f=T.fx(l,'Mettle SkyBox Chromatic Aberrat',vr);
  for(let i=1;i<=9;i++)f.property(f.matchName+'-000'+i).setValue(0);
  T.fx(l,'ADBE Glo2','after');return l;
 };
 const side=make('Dove · 实时','Dove 色彩分离'),post=make('Dove · 后期','Dove 边缘色散');
 const target={id:12,enabled:true,comment:'untouched'},meta={aId:5,bId:6,uid:'owned',preset:'match',assets:{output:out.id}};
 const pair={left:5,right:6,mode:'edge',source:312,depth:32,plain:true,pack:true,shot:555};
 const board={id:312,numLayers:6,layer(n){return {id:n+9,source:{id:n+110},enabled:true};}};
 const left={id:5,comment:'proof input',source:board,enabled:true,inPoint:0,outPoint:18/30,startTime:0,stretch:100,
  property(group){return group==='ADBE Effect Parade'?{numProperties:0}:{property(){return {value:100,name:'proof alpha',maskMode:1};}};}};
 const right={...left,id:6,comment:'proof pair right',inPoint:18/30,outPoint:36/30};
 const c={id:555,time:18/30,numLayers:3,layer:i=>[target,right,left][i-1]};
 const project={activeItem:c,renderQueue:{rendering:false},bitsPerChannel:32,itemByID:id=>id===out.id?out:null};
 const view={numLayers:2,layer:n=>n===1?{id:400}:{id:401,enabled:true,source:c}};
 const x={tag:'proof',op:'prismPoint',ids:{shot:c.id,columns:Array.from({length:6},(_,i)=>[i+10,i+111]),nested:401,probe:400,plate:5},
  target:{id:target.id,type:meta.preset,uid:meta.uid},beforeBits:32,prismPair:pair,frame:18,points:[240,336]};
 const ctx={x,c,p:project,view,chart:board,g:{DoveBridge:{metadata:()=>meta},DoveRustHost:{epoch:()=>17}},MaskMode:{ADD:1,NONE:0},doc:()=>({id:c.id})};
 const run=()=>vm.runInNewContext('('+p.livePair.toString()+')(x,g,p,c,chart,view,meter,null,null,null,doc,null)',ctx);
 for(const role of ['side','post']){
  const l=role==='side'?side:post;
  T.named(side,'Dove 色彩分离').enabled=l===side;T.named(post,'Dove 边缘色散').enabled=l===post;
  const fx=l.property('ADBE Effect Parade'),snapshot=()=>Array.from({length:fx.numProperties},(_,i)=>[fx.property(i+1).matchName,fx.property(i+1).name]);
  const before=snapshot();x.location=role;
  for(const transfer of p.options('prism-pack').pack){
   x.transfer=transfer;ctx.meter=()=>42;
   const r=run();a.equal(r.spots,42);a.equal(r.transfer.kind,transfer);a.equal(r.transfer.layer,l.id);
   a.equal(r.transfer.component,role==='side'?2:3);a.deepEqual(snapshot(),before);
   ctx.meter=()=>{throw Error('synthetic interruption')};a.throws(run,/synthetic interruption/);a.deepEqual(snapshot(),before);
   a.equal(target.comment,'untouched');
  }
  x.transfer='unknown';a.throws(run,/unknown channel/);
  x.transfer='unit';x.target.id=81;a.throws(run,/missing trial object/);x.target.id=target.id;
  meta.vrAlpha={version:1};a.throws(run,/superseded VR gate/);delete meta.vrAlpha;
 }
});
test('the CRT graph is verified for all sample times, amounts and three bit depths, including interruption',()=>{
 const {init}=require('../inventory/motion-harness.cjs'),plan=p.options('prism-crt-motion');
 for(const bits of plan.depths){
  const h=init();h.project.bitsPerChannel=bits;
  const q=h.dispatch('stack',{compId:h.c.id,atCti:true,scope:'full',frames:12,fx:'gl-crt-phosphor',params:{amount:100,peak:50,sustain:0}});
  a.ok(q.ok,q.error);const z=h.c._layers.find(v=>v.id===q.data.targetId),g=z.property('ADBE Effect Parade');let previous='';
  for(const item of p.motionCrtShots(plan).filter(row=>row.bits===bits&&row.values)){
   if(item.name!==previous){
    const change=h.dispatch('update',{targetId:z.id,compId:h.c.id,params:item.values});a.ok(change.ok,change.error);previous=item.name;
   }
   const m=h.g.DoveStack.metadata(z);
   for(let i=1;i<=g.numProperties;i++){
    const f=g.property(i);if(f.matchName!=='ADBE Posterize')continue;
    const op=f.property('ADBE Effect Built In Params').property('ADBE Effect Mask Opacity');
    op.valueAtTime=()=>vm.runInNewContext(op.expression,{effect:()=>()=>item.values.posterize});
   }
   const x={...item,op:'prismMotion',beforeBits:bits,target:{id:z.id,uid:m.uid,type:m.type},poster:item.values.posterize,tag:'probe'};
   const context={x,g:h.g,l:z,m,app:{project:h.project},fn:()=>1};
   const call=()=>vm.runInNewContext('('+p.crtTrial.toString()+')(x,g,l,m,fn)',context);
   const orig=z.comment,count=g.numProperties;
   const v=call();a.ok(v.restored);a.equal(v.frame,1);a.equal(g.numProperties,count);a.equal(z.comment,orig);
   context.fn=()=>{throw Error('synthetic interruption')};a.throws(call,/synthetic interruption/);
   a.equal(g.numProperties,count);a.equal(z.comment,orig);
  }
 }
});

