'use strict';
const {test}=require('node:test');
const A=require('node:assert/strict');
const path=require('node:path'),vm=require('node:vm');
const {trial,encodeSort}=require('./analysis-fixture.cjs');
const {init,schema}=require('./motion-harness.cjs');
const {dir,read}=require('./legacy-data.cjs');
const {kernel}=require('../qa/legacy-keyframes-fixture.cjs');
const vision=require('../Dove/js/vision-engine.cjs').open(),rust=kernel();
const fx='ADBE Effect Parade',displace='ADBE Displacement Map',delay='ADBE Time Displacement';
const motion='fx-motion_datamosh',sort='fx-pixel_sort_drip';
const props=JSON.parse(read(path.join(dir('5.1'),'../tests/fixtures/ae27-fxdump.json'))).effects;
const good=r=>{A.ok(r.ok,r.code+' '+r.error);return r.data;};
function flags(h,t) {
 const meta=h.g.DoveBridge.metadata(t.layer),r=meta.adapter.writer,fx=h.project.itemByID(meta.adapter.assets.fx);
 const control=fx._layers.find(l=>l.id===r.controlsId),image=fx._layers.find(l=>l.id===r.outputLayerId);
 return {meta,r,control,image};
}
const effects=l=>l.property(fx).children;
const fxOf=(layer,match)=>{const f=effects(layer).find(x=>x.matchName===match);A.ok(f,match);return f;};
const step=(effect,n)=>effect.property(effect.matchName+'-'+String(n).padStart(4,'0'));
const stepOf=(l,name,n)=>step(fxOf(l,name),n);
const edit=(h,t,params)=>h.dispatch('update',{targetId:t.layer.id,compId:h.c.id,params});
const remove=(h,t)=>good(h.dispatch('remove',{targetId:t.layer.id,compId:h.c.id}));
const near=(actual,expected)=>A.ok(Math.abs(actual-expected)<1e-5,actual+' != '+expected);
function value(p,control,time=2){
 const functions=name=>()=>{const x=effects(control).find(x=>x.name===name);A.ok(x,'missing dial '+name);return x.children[0].value;};
 return vm.runInNewContext(p.expression,{time,inPoint:1.75,outPoint:2.25,effect:functions,
  thisComp:{width:1920,height:1080,frameDuration:1/24,layer:()=>({effect:functions})}});
}
function propertyProbe(layers) {
 for(const l of layers)for(const op of effects(l)){
  const info=props[op.matchName];A.ok(info&&info.available,op.matchName+' no AE fixture');
  for(const p of op.children){
   if(p.matchName==='ADBE Effect Built In Params')continue;
   const q=info.props.find(q=>q.matchName===p.matchName);
   A.ok(q&&!q.isGroup,p.matchName);
   if(p.expression){A.ok(q.canExpr,p.matchName);new vm.Script(p.expression);}
   else if(typeof p.value==='number'){
    if(q.hasMin)A.ok(p.value>=q.min-1e-7,p.matchName+' below min');
    if(q.hasMax)A.ok(p.value<=q.max+1e-7,p.matchName+' above max');
   }
  }
 }
}
test('同一面板卡普通叠加与丝滑分派独立，实际 Rust 规范化新增参数，旧参数不被补齐',()=>{
 const env={window:{}};
 for(const p of ['presets.js','heritage.js'])vm.runInNewContext(read(path.join(dir('RN'),'js',p)),env);
 const lists=env.window.DovePresets.libraryPresets;
 A.equal(lists.filter(c=>c.analysisAdapter).length,2);
 for(const key of [motion,sort]){
  const cards=lists.filter(c=>c.id===key);A.equal(cards.length,1);
  const d=cards[0];A.equal(d.engine,'stack');A.equal(d.analysisAdapter,key);
  A.equal(d.analysisParams.master,d.params.amount);A.equal(d.analysisParams.amount,undefined);
  A.equal(d.params[key===motion?'motionPull':'rankX'],undefined);
  const result=rust.call({op:'recipe',card:key,params:{[key===motion?'motionDelay':'rankX']:300,other:'ok'}});
  A.deepEqual(result.params,{[key===motion?'motionDelay':'rankX']:key===motion?8:100,other:'ok'});
 }
});
test('Rust 实际图像 Wasm 的逐帧排序位移可还原两轴排序，不越过暗线、不同输入不复用',()=>{
 const w=96,h=54,span=12,rgb=encodeSort(w,h,17);
 const field=vision.rankMap(rgb,w,h),other=vision.rankMap(encodeSort(w,h,18),w,h);
 A.notDeepEqual(field,other);
 for(const [outer,inner,step,stride,axis] of [[w,h,1,w,1],[h,w,w,1,0]]){
  for(let k=0;k<outer;k++){
   let left=0;const slot=n=>3*(k*step+n*stride);
   while(left<inner){
    let last=left;
    while(last<inner&&rgb[slot(last)]>=32&&last-left<=span)last++;
    if(last===left)last++;
    const values=[];
    for(let j=left;j<last;j++)values.push(rgb[slot(j)]);
    values.sort((a,b)=>a-b);
    for(let j=left;j<last;j++){
     const code=field[slot(j)+axis],source=j-Math.round((code-128)*span/127);
     A.ok(source>=left&&source<last);
     A.equal(rgb[slot(source)],values[j-left]);A.equal(field[slot(j)+2],rgb[slot(j)]);
    }
    left=last;
   }
  }
 }
 A.deepEqual(field,vision.rankMap(rgb,w,h));A.throws(()=>vision.rankMap(rgb.subarray(3),w,h));
});
test('两张增强卡仅增加一层，位移引导均按 ID 绑定，时间、可信度、方向、遮罩资源回收独立',()=>{
 for(const id of [motion,sort]){
  const {h,t,added,baseline}=trial(id);const d=good(t.result);
  A.equal(t.job.picture,'sequence');A.equal(t.job.sortMap,id===sort);
  A.equal(d.mode,'bridge');A.equal(d.adapter.type,id);
  const {r,meta,image,control}=flags(h,t);
  A.equal(meta.data.verifiedManifest,meta.data.sha.manifest);
  const asset=meta.assets.data[id===motion?'motion':'sort'];
  A.equal(r.fieldAsset,asset);A.equal(h.c.numLayers,baseline.length+1);
  const field=t.fx.layer(stepOf(image,displace,1).value);
  A.equal(field.id,r.fieldId);A.equal(field.source.id,r.fieldSource);A.ok(!field.enabled);
  A.equal(stepOf(image,displace,2).value,1);A.equal(stepOf(image,displace,4).value,2);
  A.equal(stepOf(image,displace,6).value,2);A.equal(stepOf(image,displace,7).value,0);
  const x=()=>value(stepOf(image,displace,3),control),y=()=>value(stepOf(image,displace,5),control);
  const compIds=[t.fx.id],footageIds=Object.values(meta.assets.data).filter(Boolean);
  propertyProbe([image]);
  if(id===motion){
   A.equal(added,undefined);A.equal(meta.assets.data.sort,undefined);
   const clock=t.fx.layer(stepOf(image,delay,1).value);
   A.equal(clock.id,r.lagId);A.equal(clock.source.id,r.clockId);A.ok(!clock.enabled);
   A.equal(field.source.width,256);A.equal(field.source.height,144);
   const vectors=field.source._layers,timing=clock.source._layers;
   A.equal(vectors.length,2);A.equal(timing.length,3);
   A.equal(stepOf(vectors[0],'ADBE Shift Channels',1).value,4);
   for(const l of vectors){A.equal(l.source.id,asset);A.ok(l.timeRemapEnabled);}
   A.equal(timing[1].blendingMode,'DIFFERENCE');A.ok(timing[0].adjustmentLayer);
   propertyProbe(vectors.concat(timing));
   const seconds=time=>value(stepOf(image,delay,2),control,time);
   near(seconds(meta.window[0]),0);near(seconds(meta.window[1]),0);near(seconds(2),.9*2/24);
   near(x(),16*.9*1920/256);near(y(),16*.9*1080/144);
   good(edit(h,t,{motionPull:-75,motionDelay:0,motionTint:0}));
   near(x(),-.75*16*.9*1920/256);near(seconds(2),0);
   good(edit(h,t,{time_stutter:0}));near(x(),0);near(y(),0);
   compIds.push(r.vectorId,r.clockId);
  }else{
   A.equal(added.length,12);A.equal(new Set(added.map(f=>h.disk.files.get(f))).size,12);
   A.equal(r.fieldSource,asset);A.ok(field.timeRemapEnabled);A.equal(r.lagId,0);
   near(x(),0);near(y(),12*1080/54);
   good(edit(h,t,{rankX:100,rankY:-50,rankStreak:0}));
   near(x(),12*1920/96);near(y(),-6*1080/54);
   good(edit(h,t,{pixel_sort:0}));near(x(),0);near(y(),0);
  }
  A.equal(flags(h,t).meta.adapter.assets.fx,t.fx.id);
  A.ok(!t.layer.comment.includes('_doveSignal'));
  remove(h,t);A.deepEqual(h.c._layers.map(l=>l.id),baseline);
  for(const item of compIds.concat(footageIds))A.ok(!h.project.itemByID(item),id+' retained asset '+item);
 }
});
test('错误尺寸、缺帧、错清单拒绝创建，已被手动改绑的置换源不会自动改回',()=>{
 for(const change of [(d,h,j,files)=>{h.disk.files.delete(files[2]);},d=>{d.sizes.sort[0]+=1;},d=>{d.verifiedManifest='f'.repeat(64);}]){
  const {h,t,baseline}=trial(sort,{change});A.ok(!t.result.ok,t.result.code);A.equal(t.result.code,'SILK_INCOMPLETE');
  A.deepEqual(h.c._layers.map(l=>l.id),baseline);
 }
 for(const id of [motion,sort]){
  const {h,t}=trial(id);good(t.result);
  const {image}=flags(h,t),binding=stepOf(image,displace,1);binding.setValue(1);
  const before=t.layer.comment;const result=edit(h,t,{signalRate:46});
  A.equal(result.ok,false);A.equal(result.code,'CUSTOM_CURVE');A.equal(t.layer.comment,before);
  A.equal(binding.value,1);remove(h,t);
 }
});
test('经典通道实际写入受 5 路上限和锁定约束，手调额外旋钮保留，计算计划不写入项目标记',()=>{
 const {h,t}=trial(sort);good(t.result);
 const {control,image}=flags(h,t),p=flags(h,t).meta.adapter.params;
 const input={...p,signalLocks:0};for(const key of schema.lists.classic)input[key]=100;
 const solved=rust.call({op:'recipe',card:sort,params:input}).params;
 good(edit(h,t,solved));const fn=()=>effects(control).filter(x=>x.name.startsWith('故障联动')).map(x=>x.children[0].value);
 const gains=fn();A.equal(gains.filter(Boolean).length,5);
 for(let i=0;i<8;i++)near(gains[i],Math.round(solved._doveSignal.scale[i]*100000)/1000);
 A.ok(!t.layer.comment.includes('_doveSignal'));
 const bright=effects(control).find(x=>x.name==='德芙 · 横向排序 · %').children[0];
 bright.setValue(68);good(edit(h,t,{signalLocks:4}));A.equal(bright.value,68);
 const conflict=edit(h,t,{rankX:54});A.equal(conflict.code,'CUSTOM_CURVE');A.equal(bright.value,68);
 A.equal(image.id,flags(h,t).r.outputLayerId);remove(h,t);
});
test('视频宏块尺寸随 blockTear 独立增长，街机保持方格、色阶和网格节奏与块损坏分开',()=>{
 const gather=type=>{
  const h=init();good(h.dispatch('stack',{atCti:true,fx:type,params:{},compId:h.c.id,frames:12,scope:'full'}));
  const layer=h.c.layer(1);
  const get=(name,n,t=2)=>value(stepOf(layer,name,n),layer,t);
  const grid=t=>[get('ADBE Mosaic',1,t),get('ADBE Mosaic',2,t)];
  const count=()=>get('ADBE Posterize',1);
  const before=grid(),levels=count(),shift=grid(2+1/24);
  let last=[Infinity,Infinity];
  for(const blockTear of [0,25,50,75,100]){
   good(h.dispatch('update',{compId:h.c.id,targetId:layer.id,params:{blockTear}}));
   const g=grid();A.ok(g[0]<last[0]&&g[1]<last[1]);last=g;
   A.equal(count(),levels);
  }
  let old=Infinity;
  for(const posterize of [0,25,50,75,100]){
   good(h.dispatch('update',{compId:h.c.id,targetId:layer.id,params:{posterize}}));
   A.deepEqual(grid(),last);A.ok(count()<old);old=count();
  }
  return {before,levels,shift};
 };
 const a=gather('gl-pixel-corrupt'),b=gather('gl-arcade-8bit');
 A.ok(a.levels>b.levels);A.ok(a.before[0]<b.before[0]);
 A.deepEqual(b.before,b.shift);A.notDeepEqual(a.before,a.shift);
 const ratio=([x,y])=>1920/x/(1080/y);
 A.ok(Math.abs(ratio(b.before)-1)<.03);A.ok(ratio(a.before)>1.45);
});
