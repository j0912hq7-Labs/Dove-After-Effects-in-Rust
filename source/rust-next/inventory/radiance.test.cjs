'use strict';
const test=require('node:test'),A=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm');
const {out,dir,sha,read}=require('./legacy-data.cjs'),{init,schema}=require('./motion-harness.cjs');
const {fixture}=require('./overlay-harness.cjs');
const fixtureAE=JSON.parse(read(path.join(dir('5.1'),'../tests/fixtures/ae27-fxdump.json')));
const defs=Object.values(schema.fx),plain=v=>JSON.parse(JSON.stringify(v));
const FX='ADBE Effect Parade';
const create=(h,id)=>{
 const req={compId:h.c.id,atCti:true,frames:12,scope:'full',fx:id,params:{}};
 const reply=h.dispatch('stack',req);A.ok(reply.ok,reply.error);
 const layer=h.c._layers.find(l=>l.id===reply.data.targetId);A.ok(layer);
 const actions=(op,params={})=>h.dispatch(op,{compId:h.c.id,targetId:layer.id,params});
 const update=p=>{const r=actions('update',p);A.ok(r.ok,r.error);return r.data;};
 return {layer,actions,update,meta:()=>h.g.DoveStack.metadata(layer)};
};
function graph(l){
 const visit=f=>[f.name,f.matchName,f.enabled,f.numKeys,f.expressionEnabled,f.expression,f.value,f.children.map(visit)];
 return JSON.stringify(visit(l.property(FX)));
}
const mode=process.env.DOVE_HERITAGE_TEMPLATES==='1';
function archive(){
 const old=init(),content=JSON.parse(read(path.resolve(out,'../ae501/hot-9/frozen.json')));A.equal(content.content,'1684170f');
 for(const f of ['js/heritage.js','jsx/heritage.jsx']){
  const name=path.join(out,'旧版写入器-1684170f',path.basename(f)+'.txt');
  A.equal(sha(name),content.snap[f]);vm.runInContext(read(name),old.context);
 }
 old.load('stack.jsx');old.load('host.jsx');return old;
}
test('32 cards · both native backends retain all three prior formula graphs exactly',()=>{
 const a=archive(),b=init(mode);A.equal(defs.length,32);
 for(const card of defs){
  const p=b.g.DoveStack.defaults(card.id);
  for(const backend of ['channel','chromatic'])for(const revision of [1,2,3]){
   const v=h=>plain(h.g.DoveHeritageWriter.recipe(card.id,p,h.c,backend,revision));
   A.deepEqual(v(a),v(b),card.id+' '+backend+' /'+revision);
  }
 }
});
test('5d817ddd · 深色与八位旧配方分支和两条色差链路逐字段相等',()=>{
 const archived=init(),current=init(mode);
 const files=JSON.parse(read(path.resolve(out,'../ae501/hot-11/frozen.json')));A.equal(files.content,'5d817ddd');
 for(const file of ['js/heritage.js','jsx/heritage.jsx','jsx/stack.jsx']){
  const src=path.join(out,'旧版写入器-5d817ddd',path.basename(file)+'.txt');
  A.equal(sha(src),files.snap[file]);vm.runInContext(read(src),archived.context);
 }
 for(const card of defs)for(const bits of [8,16,32]){
  const revision=archived.g.DoveHeritageWriter.revisionFor(card.id,bits);
  const p=archived.g.DoveStack.defaults(card.id);
  for(const backend of ['channel','chromatic']){
   const graph=h=>plain(h.g.DoveHeritageWriter.recipe(card.id,p,h.c,backend,revision));
   A.deepEqual(graph(current),graph(archived),card.id+' '+backend+' /'+revision);
  }
 }
});
for(const bits of [8,32])test(bits+' bpc · 对旧工程逐卡编辑并恢复，保留旧图层和表达式',()=>{
 const h=init(),baseline=h.c._layers.map(l=>l.id);
 for(const file of ['heritage.js','heritage.jsx','stack.jsx'])vm.runInContext(read(path.join(out,'旧版写入器-5d817ddd',file+'.txt')),h.context);
 h.load('host.jsx');h.context.app.project.bitsPerChannel=bits;
 const originals=defs.map(d=>{
  const q=create(h,d.id),m=q.meta(),before=graph(q.layer);
  const patch=d.family==='classic'?{time_stutter:47,pixel_sort:35}:{amount:14};
  const reset=Object.fromEntries(Object.keys(patch).map(k=>[k,m.params[k]]));
  q.update(patch);const after=graph(q.layer);q.update(reset);A.equal(graph(q.layer),before);
  return {q,m,patch,reset,after,before};
 });
 h.context.app.project.bitsPerChannel=bits===8?32:8;
 if(mode)vm.runInContext(read(path.join(__dirname,'heritage-writer.jsx')),h.context);else h.load('heritage.jsx');
 h.load('stack.jsx');h.load('host.jsx');
 for(const {q,m,patch,reset,before,after}of originals){
  A.equal(graph(q.layer),before);q.update(patch);A.equal(graph(q.layer),after);
  q.update(reset);A.equal(graph(q.layer),before);A.equal(q.meta().uid,m.uid);
  A.equal(q.meta().heritageBackend,m.heritageBackend);A.ok(q.actions('remove').ok);
 }
 A.deepEqual(h.c._layers.map(l=>l.id),baseline);
});
test('32 authored v3 layers reopen at 32 bpc without being upgraded or repainted',()=>{
 const h=archive(),baseline=h.c._layers.map(l=>l.id);
 const rows=defs.map(d=>{
  const q=create(h,d.id);A.match(q.meta().heritageBackend,/\/3$/);
  const before=graph(q.layer),m=q.meta();
  const patch=d.family==='classic'?{time_stutter:47,pixel_sort:35}:{amount:11};
  const reset=Object.fromEntries(Object.keys(patch).map(k=>[k,m.params[k]]));
  q.update(patch);const after=graph(q.layer);q.update(reset);A.equal(graph(q.layer),before);
  return {q,before,after,m,patch,reset};
 });
 h.context.app.project.bitsPerChannel=32;
 if(mode)vm.runInContext(read(path.join(__dirname,'heritage-writer.jsx')),h.context);else h.load('heritage.jsx');
 h.load('stack.jsx');h.load('host.jsx');
 for(const {q,before,after,m,patch,reset} of rows){
  A.equal(graph(q.layer),before);q.update(patch);A.equal(graph(q.layer),after);
  A.equal(q.meta().uid,m.uid);A.equal(q.meta().heritageBackend,m.heritageBackend);
  q.update(reset);A.equal(graph(q.layer),before);A.ok(q.actions('remove').ok);
 }
 A.deepEqual(h.c._layers.map(l=>l.id),baseline);
});
for(const bits of [8,16,32]){
 test(bits+' bpc · create, check AE27 native IDs, edit, change depth and restore each of 32 overlays',()=>{
  const h=init(mode),W=h.g.DoveHeritageWriter;
  for(const d of defs){
   h.context.app.project.bitsPerChannel=bits;
   const q=create(h,d.id),old=q.meta(),before=graph(q.layer);
   const control=d.family==='classic'||d.family==='signal'||['ov-slice-band','ov-soft-focus'].includes(d.id);
   const crt=d.id==='gl-crt-phosphor'||d.id==='crt_phosphor_burn';
   const core=bits>8&&control?(bits===32?8:6):['chroma_feedback','ov-soft-focus','signal_loss_static'].includes(d.id)?7:d.family==='classic'?4:3;
   // Explicit per-bit versions keep the legacy graphs above independent.
   // 16-bit signal overlays use the compensated posterize branch. The
   // strobe locks its impact to the marker and high-depth soft focus
   // uses the separated signed light path.
   const expected={
    'gl-strobe-flash':{8:123,16:166,32:128},
    'ov-soft-focus':{8:7,16:19,32:19}
   };
   const version=expected[d.id]?.[bits]??(core+(crt?10:0)+
    (bits===16&&d.family==='signal'?60:['classic','signal'].includes(d.family)?20:0));
   A.equal(W.revisionFor(d.id,bits),version);A.ok(old.heritageBackend.endsWith('/'+version));
   const fx=q.layer.property(FX).children.map(x=>x.matchName);
   if(core===6||core===8){
    for(const bad of ['CC RepeTile','ADBE Tile','ADBE Wave Warp'])A.ok(!fx.includes(bad),bad);
   }else if(control)A.ok(fx.includes('ADBE Tile'));
   if(d.family==='classic')A.equal(fx[fx.indexOf('ADBE Echo')+1],'ADBE Exposure2');
   for(const backend of ['channel','chromatic']){
    const recipe=W.recipe(d.id,old.params,h.c,backend,version);
    const names=new Set();
    for(const g of recipe.groups){
     A.ok(!names.has(g.name),g.name);names.add(g.name);
     const meta=fixtureAE.effects[g.match];A.ok(meta?.available,g.match);
     for(const k of g.steps){
      if(k.code)new vm.Script(k.code);
      if(k.id==='mix')continue;
      const row=meta.props.find(f=>f.matchName===k.id);A.ok(row&&!row.isGroup,k.id);
      if(k.code)A.ok(row.canExpr,k.id);
      if(typeof k.v==='number'){
       if(row.hasMin)A.ok(k.v>=row.min,k.id);if(row.hasMax)A.ok(k.v<=row.max,k.id);
      }
     }
    }
   }
   h.context.app.project.bitsPerChannel=bits===8?32:8;
   const patch=d.family==='classic'?{time_stutter:78,pixel_sort:51,amount:37}:{amount:37};
   q.update(patch);A.equal(q.meta().heritageBackend,old.heritageBackend);
   q.update({amount:0});q.update(Object.fromEntries(Object.keys(patch).map(k=>[k,old.params[k]])));
   A.equal(graph(q.layer),before,d.id);A.ok(q.actions('remove').ok);
  }
 });
 test(bits+' bpc · compensated Echo coefficients preserve both temporal contributions over every dial value',()=>{
  const h=init(mode);h.context.app.project.bitsPerChannel=bits;
  for(const type of ['interlace_comb','vhs_tape_drop']){
   const q=create(h,type),fx=q.layer.property(FX).children;
   const echo=fx.find(x=>x.matchName==='ADBE Echo'),gain=fx[fx.indexOf(echo)+1];
   const s=echo.property('ADBE Echo-0003').value;
   const mix=new vm.Script(echo.property('ADBE Effect Built In Params').property('ADBE Effect Mask Opacity').expression);
   const boost=new vm.Script(gain.property('ADBE Exposure2-0003').expression);
   const env=vm.createContext({effect:()=>()=>env.dial});
   const field=h.g.DoveHeritage.resolveMix(type,q.meta().params).scale[5]/100;
   for(let j=0;j<=100;j++){
    env.dial=j;const m=Math.min(1,j*field),scale=2**boost.runInContext(env),opacity=mix.runInContext(env)/100;
    A.ok(opacity>=0&&opacity<=1);
    A.ok(Math.abs(scale*(1-opacity)-(1-m))<1e-8);
    A.ok(Math.abs(scale*opacity*s-m)<1e-8);
    if(!j){A.equal(scale,1);A.equal(opacity,0);}
   }
   const decay=echo.property('ADBE Echo-0004');decay.setValue(.58);
   const graph1=graph(q.layer);A.equal(q.actions('update',{time_stutter:15}).code,'CUSTOM_CURVE');A.equal(graph(q.layer),graph1);
   q.update({amount:42});A.equal(decay.value,.58);A.ok(q.actions('remove').ok);
  }
 });
}
for(const bits of [8,16,32])test(bits+' bpc · 新建柔光改合成顺序，不覆盖旧版手调也不改强度和曲线',()=>{
 const x=fixture('glow',{bits}),old=fixture('glow',{bits,frozenStack:true});
 A.equal(x.meta().opticsRevision,4);A.equal(x.prop(5).value,3);
 A.equal(old.meta().opticsRevision,undefined);
 old.prop(5).setValue(1);
 for(const p of [{amount:39},{response50:1,intensity50:200},{intensity50:0},{response50:0}]){
  x.put(p);old.put(p);A.equal(x.prop(5).value,3);A.equal(old.prop(5).value,1);
  A.equal(old.meta().opticsRevision,undefined);
  A.equal(x.prop(4).expression,old.prop(4).expression);A.equal(x.prop(0).expression,old.prop(0).expression);
 }
 x.prop(5).setValue(2);x.put({amount:7});A.equal(x.prop(5).value,2);
});
for(const bits of [16,32])test(bits+' bpc · v3 still edits real RepeTile layers under the current writer',()=>{
 for(const [w,h] of [[640,360],[1080,1920],[3840,2160]]){
  const x=fixture('blur',{bits,w,h,frozenStack:true}),y=fixture('blur',{w,h});
  A.equal(x.meta().opticsRevision,3);A.equal(x.effect.matchName,'ADBE Box Blur2');A.equal(x.prop(2).value,3);A.equal(x.prop(4).value,0);
  const edge=x.parade.property('Dove 镜像扩边');A.equal(edge.matchName,'CC RepeTile');A.equal(edge.property('CC RepeTile-0005').value,2);
  const orig=x.prop(1).expression;A.equal(y.effect.matchName,'ADBE Gaussian Blur 2');
  x.a.context.app.project.bitsPerChannel=8;y.a.context.app.project.bitsPerChannel=32;
  for(const p of [{response50:1,intensity50:200,blur50:300,style50:0},{style50:1,intensity50:65},{style50:2,blur50:0},{blur50:140},{response50:0}]){
   x.put(p);y.put(p);A.equal(x.prop(3).value,y.prop(2).value);
   for(let j=0;j<16;j++)A.ok(Math.abs(x.valueAt(1,j)-y.valueAt(1,j)*.30)<1e-6);
   A.equal(x.meta().opticsRevision,3);A.equal(y.meta().opticsRevision,2);
  }
  A.equal(x.prop(1).expression,orig);
  const prev=graph(x.layer);x.prop(2).setValue(4);
  A.equal(x.update({response50:1}).code,'CUSTOM_CURVE');x.prop(2).setValue(3);A.equal(graph(x.layer),prev);
  edge.property('CC RepeTile-0002').setValue(100);
  A.equal(x.update({response50:1}).code,'CUSTOM_CURVE');
 }
});
for(const bits of [16,32])test(bits+' bpc · v4 的分离模糊只使用原生重复边缘，切换位深不迁移，手动改动不被写回',()=>{
 for(const [w,h]of [[384,192],[2160,3840],[5760,1080]]){
  const x=fixture('blur',{bits,w,h}),y=fixture('blur',{w,h});
  A.equal(x.meta().opticsRevision,4);A.equal(x.parade.numProperties,1);
  A.equal(x.effect.matchName,'ADBE Box Blur2');A.equal(x.prop(2).value,3);A.equal(x.prop(4).value,1);
  x.a.context.app.project.bitsPerChannel=8;
  const orig=x.prop(1).expression;
  for(const p of [{response50:1,intensity50:200,blur50:300,style50:0},{style50:1,intensity50:65},
    {style50:2,blur50:0},{blur50:140},{response50:0}]){
   x.put(p);y.put(p);A.equal(x.prop(3).value,y.prop(2).value);
   for(let j=0;j<16;j++){
    const reference=y.valueAt(1,j);
    const radius=x.valueAt(1,j);A.equal(radius===0,reference===0);
    A.ok(Math.abs(radius-Math.max(.21*reference,.3*reference-.5))<1e-6);
   }
   A.equal(x.meta().opticsRevision,4);A.equal(x.parade.numProperties,1);
  }
  A.equal(x.prop(1).expression,orig);
  for(const [idx,value]of [[4,0],[2,4]]){
   const prop=x.prop(idx),v=prop.value;prop.setValue(value);const prev=graph(x.layer);
   A.equal(x.update({response50:1}).code,'CUSTOM_CURVE');A.equal(prev,graph(x.layer));prop.setValue(v);
  }
  x.prop(4).setValueAtTime(1,1);A.equal(x.update({amount:23}).code,'CUSTOM_CURVE');
 }
});
test('偏移及色块原生区间处理按相反顺序恢复曝光和黑位，保持端点和非活跃输入',()=>{
 const x=fixture('slices',{bits:32}),y=fixture('slices',{bits:32,frozenStack:true});
 const stack=x.a.g.DoveStack;
 A.equal(x.meta().opticsRevision,4);A.equal(y.meta().opticsRevision,undefined);
 A.equal(x.parade.numProperties,5);A.equal(y.parade.numProperties,1);A.equal(x.effect.propertyIndex,3);
 A.deepEqual(x.bands(),y.bands());
 const transfer=(v,reverse)=>stack.sampleRange('test',reverse).reduce((v,g)=>{
  const controls=Object.fromEntries(g.fields);A.equal(controls[1],1);A.equal(controls[22],1);
  return v*Math.pow(2,controls[3])+controls[4];
 },v);
 for(const value of [-4,-1,-.25,-.001,0,.013,.18,.5,1,3,8,12,28]){
  const scaled=transfer(value,false);A.ok(scaled>=0&&scaled<=1);
  A.ok(Math.abs(transfer(scaled,true)-value)<1e-12);
 }
 for(const p of [{shift:100},{amount:0},{amount:72,shift:0},{shift:33},{response50:1,intensity50:200},
   {intensity50:0},{response50:0}]){
  x.put(p);y.put(p);
  for(let j=0;j<16;j++)A.deepEqual(x.valueAt(1,j),y.valueAt(1,j));
  A.equal(x.valueAt(0,0),0);A.equal(x.valueAt(0,15),0);
  if(p.amount===0||p.shift===0||p.intensity50===0)A.equal(x.valueAt(0,8),0);
  A.deepEqual(x.bands(),y.bands());
 }
 const change=x.parade.property(1).property('ADBE Exposure2-0003');
 change.setValue(-3.75);const former=graph(x.layer);
 A.equal(x.update({shift:50}).code,'CUSTOM_CURVE');A.equal(graph(x.layer),former);
 x.put({seed:8});A.equal(change.value,-3.75);
 A.equal(y.parade.numProperties,1);A.equal(y.meta().opticsRevision,undefined);
});
test('八位信号滚屏仅在实际位移超出原镜像范围时延展，正常帧保持 160%',()=>{
 const h=init(mode);h.context.app.project.bitsPerChannel=8;
 const q=create(h,'signal_loss_static'),m=q.meta(),fx=q.layer.property(FX);
 const code=fx.property('德芙 · 画面 · 镜像延展').property('ADBE Tile-0005').expression;
 const script=new vm.Script(code),read=(i,n=m.params.signal_noise,seed=1,height=192)=>{
  const env=vm.createContext({time:i/30,inPoint:0,thisComp:{height},effect:k=>()=>{
   const layer=fx.property(k);A.ok(layer,k);
   const v=layer.property(1).value;return v===100?n:v===1?seed:v;
  }});
  return script.runInContext(env);
 };
 A.deepEqual([5,6,7].map(i=>read(i)),[160,160,182]);A.equal(read(7,0),160);
 for(let i=0;i<120;i++){
  const z=read(i),r=Math.abs(((Math.floor(i*24/30+1e-6)*37+13)%101)/100-.5)*.78;
  A.equal(z,r+2/192>.30?182:160);
 }
});
test('每张新高位深卡的效果遮罩只引用自己的 ADD 路径，旧图层和手改不被重建',()=>{
 for(const bits of [16,32]){
  const h=init(mode);h.context.app.project.bitsPerChannel=bits;
  for(const d of defs.filter(d=>['signal','classic'].includes(d.family)||d.id==='ov-slice-band')){
   const q=create(h,d.id);const layer=q.layer,fx=layer.property(FX),masks=layer.property('ADBE Mask Parade');
   const v=q.meta(),tag=v.heritageBackend.split('/'),spec=h.g.DoveHeritageWriter.recipe(d.id,v.params,h.c,tag[0],Number(tag[1]));
   const covered=spec.groups.filter(g=>g.area);
   A.ok(covered.length>0,d.id);A.equal(masks.numProperties,covered.length);
   const indices=new Set();
   for(const g of covered){
    const effect=fx.property(g.name);A.equal(effect.matchName,g.match);
    const refs=effect.property('ADBE Effect Built In Params').property('ADBE Effect Mask Parade');
    A.equal(refs.numProperties,1);const idx=refs.property(1).property('ADBE Effect Path Stream Ref').value;
    A.ok(idx>0&&!indices.has(idx));indices.add(idx);
    const mask=masks.property(idx);A.equal(mask.name,g.area.name);A.equal(mask.maskMode,h.context.MaskMode.ADD);
    const path=mask.property('ADBE Mask Shape');
    if(!g.area.code)A.deepEqual(plain(path.value.vertices),[[2,2],[h.c.width-2,2],[h.c.width-2,h.c.height-2],[2,h.c.height-2]]);
    else{
     A.equal(path.expression,g.area.code);
     for(const v of [0,100,999,-900]){
      const pts=vm.runInNewContext(g.area.code,{effect:()=>()=>v,thisComp:{width:384,height:192},createPath:p=>p});
      if(g.area.name==='德芙 · 光栅间距'){
       const pitch=d.id==='gl-crt-phosphor'?6:d.id==='crt_phosphor_burn'?2:Math.max(2,Math.min(200,v));
       A.equal(pts.length,2+4*Math.ceil(192/pitch));
       A.equal(pts[0][0],-12);A.equal(pts.at(-1)[0],-12);
       A.equal(pts[3][1]-pts[2][1],Math.max(1,Math.round(pitch*.38)));
     }else if(g.area.name==='德芙 · 色差极区'){
      const margin=v?Math.min(95,Math.ceil(1+Math.abs(v)*192/1000)):-8;
      A.deepEqual(plain(pts),[[-8,margin],[392,margin],[392,192-margin],[-8,192-margin]]);
     }else A.ok(pts[0][0]>0&&pts[0][1]>0&&pts[0][0]<pts[2][0]&&pts[0][1]<pts[2][1]);
     }
    }
   }
   const hand=masks.property(1);hand.name='artist';hand.property('ADBE Mask Shape').expression='value;';
   q.update({amount:21});A.equal(hand.name,'artist');A.equal(hand.property('ADBE Mask Shape').expression,'value;');
   const key=d.id==='ov-slice-band'?'bandWidth':d.family==='classic'?'block_corrupt':'blockTear';
   const saved=graph(layer),comment=layer.comment;
   A.equal(q.actions('update',{...(key==='blockTear'?{scanlines:0}:{}),[key]:v.params[key]===42?53:42}).code,'CUSTOM_CURVE',d.id+' '+key);
   A.equal(layer.comment,comment);A.equal(graph(layer),saved);A.equal(hand.name,'artist');
   A.ok(q.actions('remove').ok);
  }
 }
});
