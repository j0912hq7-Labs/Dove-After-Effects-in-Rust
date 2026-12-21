'use strict';
// Offline signature, geometry and dispatch tests. The mock describes host
// objects but never simulates the actual effects' image output.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const vm=require('node:vm');
const {init,make,schema}=require('./motion-harness.cjs');
const {read,dir}=require('./legacy-data.cjs');
const k=require('../Dove/js/rust-kernel.cjs').open();
const cards=Object.values(schema.transitions);
const fixture=JSON.parse(read(path.join(dir('5.1'),'../tests/fixtures/ae27-fxdump.json'))).effects;
const flat=v=>JSON.parse(JSON.stringify(v));
const call=(id,params)=>k.call({op:'recipe',card:id,params}).params;
const FX='ADBE Effect Parade';
function good(r){
  assert.equal(r.ok,true,r.code+' '+r.error);
  return r.data;
}
function current(h,t){return h.g.DoveBridge.metadata(t.layer);}
function update(h,t,params){return h.dispatch('update',{compId:h.c.id,targetId:t.layer.id,params});}
function strip(s){return s.replace(/\s+/g,' ');}
function clip(h){
  h.g.DoveBuild='com.local.dove.rust/3.4.0';
  for(const shot of [h.A,h.B]){
    const g=shot.property('ADBE Transform Group');
    for(const [key,v] of Object.entries({'ADBE Anchor Point':[960,540],'ADBE Position':[960,540],'ADBE Scale':[100,100],'ADBE Rotate Z':0,'ADBE Opacity':100}))
      g.property(key).setValue(v);
    shot.source.mainSource.hasAlpha=false;shot.source.frameDuration=1/24;
    shot.hasAudio=true;shot.timeRemapEnabled=true;
    const remap=shot.property('ADBE Time Remapping');remap.canSetExpression=true;
    remap.setValueAtTime(shot.inPoint,1);remap.setValueAtTime(shot.outPoint,4);
    remap.valueAtTime=t=>1+(t-shot.inPoint)*1.5;
  }
  return h;
}
function inspect(t,d){
  const labels=new Map(),references=new Set();
  const look=t.fx._layers.find(x=>x.name==='Dove Look');
  for(const ctl of look.property(FX).children)labels.set(ctl.name,ctl.children[0].value);
  const storage={thisComp:{width:t.fx.width,height:t.fx.height,frameDuration:t.fx.frameDuration,
    layer:name=>({effect:key=>()=>labels.get(key)})},
    time:2,comp:()=>({layer:()=>({effect:()=>()=>70})}),createPath:(vertices,ins,outs)=>({vertices,ins,outs})};
  const context=vm.createContext(storage,{codeGeneration:{strings:false,wasm:false}});
  function walk(p,check){
    let probe;
    if(check && typeof p.matchName==='string'&&/-\d\d\d\d$/.test(p.matchName)){
      const table=fixture[p.parent.matchName];
      assert.ok(table?.available,p.parent.matchName);
      probe=table.props.find(x=>x.matchName===p.matchName);
      assert.ok(probe&&!probe.isGroup,d.id+' '+p.matchName);
      if(p.expression)assert.ok(probe.canExpr,d.id+' '+p.matchName);
    }
    let value=p.value;
    if(p.expression){
      const src=p.expression;
      for(const [,literal] of src.matchAll(/thisComp\.layer\("Dove Look"\)\.effect\(("(?:[^"\\]|\\.)*")\)/g)){
        const name=JSON.parse(literal);
        assert.ok(labels.has(name),d.id+' '+name);
        references.add(name);
      }
      const script=new vm.Script(src,{filename:d.id+'/'+p.matchName});
      if(src.includes('Dove Control')&&src.includes('var U=')){
        value=script.runInContext(context);
        const values=Array.isArray(value)?value:[value];
        if(value?.vertices){
          assert.equal(value.ins.length,value.vertices.length);assert.equal(value.outs.length,value.vertices.length);
        }else assert.ok(values.every(Number.isFinite),d.id+' '+p.matchName+' '+strip(src).slice(-100));
      }
    }
    if(probe&&typeof value==='number'){
      if(probe.hasMin)assert.ok(value>=probe.min-1e-7,d.id+' '+p.matchName+' '+value);
      if(probe.hasMax)assert.ok(value<=probe.max+1e-7,d.id+' '+p.matchName+' '+value);
    }
    for(const child of p.children||[])walk(child,check);
  }
  for(const layer of t.fx._layers){
    for(const fx of layer.property(FX).children)walk(fx,fx.matchName!=='ADBE Slider Control');
    for(const key of ['ADBE Transform Group','ADBE Mask Parade','ADBE Time Remapping'])walk(layer.property(key),false);
  }
  for(const [key,label] of d.defs){
    if(['facetCount','facetSeed'].includes(key))continue;
    assert.ok(references.has('德芙 · '+label),d.id+' 无表达式消费 '+key);
  }
}
test('实际 Wasm 与 ES3 后备几何逐点一致，坏布局会重算',()=>{
  const h=init(),H=h.g.DoveHeritage;
  for(const d of cards.filter(c=>c.layout))for (const seed of [1,41,65535,99999]){
    const count=d.defs.find(s=>s[0]==='facetCount');
    for(const n of [count[2],count[4],count[3]]) {
      const p=call(d.id,{facetCount:n,facetSeed:seed,old:{x:1e-8}});
      const computed=H.layout(d.id,p,null);
      assert.equal(p.old.x,1e-8);
      assert.deepEqual(flat(computed.cells),p._doveLayout.cells);
      assert.equal(H.layout(d.id,p,p._doveLayout).source,'rust');
      p._doveLayout.cells[0][0][1]=Infinity;
      assert.equal(H.layout(d.id,p,p._doveLayout).source,'compat');
    }
  }
});
test('实际 Wasm 与 ES3 24 个故障预设的锁定、衰减与混合系数一致',()=>{
  const h=init(),H=h.g.DoveHeritage;
  for(const d of Object.values(schema.fx).filter(c=>c.family!=='overlay')){
    for(const locks of [0,4,33,129,255]){
      const x=H.defaults(d);x.signalLocks=locks;
      const p=call('fx-'+d.id,x);
      assert.deepEqual(flat(H.resolveMix(d.id,x,null)),p._doveSignal);
    }
  }
});
test('31 张各走真实分派，原生效果属性、表达式和每个独立调节均有消费，移除不改源',()=>{
  assert.equal(cards.length,31);
  for(const d of cards){
    const h=init(),nLayers=h.c.numLayers,nItems=h.items.length;
    const values=call(d.id,h.g.DoveHeritage.defaults(d));
    const t=make(h,d.id,{params:values});const result=good(t.result);
    assert.equal(result.adapter.type,d.id);assert.equal(result.preset,d.id);
    assert.equal(t.job.picture,'sequence');
    assert.equal(t.job.rawSequence,!d.requiresAnalysis);
    assert.equal(t.meta.adapter.picture,'sequence');
    assert.notEqual(result.adapter.input,'held');
    if(d.layout){assert.equal(t.meta.adapter.writer.sourceLayout,'rust');assert.ok(!t.layer.comment.includes('_doveLayout'));}
    if(d.requiresAnalysis){
      assert.ok(t.meta.data.verifiedManifest);
      const guide=t.fx._layers.find(l=>l.source?.id===t.meta.assets.data[d.requiresAnalysis]);
      assert.ok(guide,d.id+' 缺少真实数据层');
      assert.equal(guide.timeRemapEnabled,true);
    }
    inspect(t,d);
    for(const [key,,min,max,start] of d.defs) {
      if(key==='facetCount'||key==='facetSeed')continue;
      const next=min===start?max:min;
      const data=good(update(h,t,{[key]:next}));
      assert.equal(data.params[key],next,d.id+'/'+key);
      assert.equal(current(h,t).adapter.assets.fx,t.fx.id,d.id+' 纯调节重复建层');
      assert.equal(good(update(h,t,{[key]:start})).params[key],start);
    }
    for(const master of [1,5,0,100]){
      assert.equal(good(update(h,t,{master})).params.master,master);
    }
    h.reconnect();
    const resumed=good(h.dispatch('read',{compId:h.c.id,targetId:t.layer.id}));
    assert.equal(resumed.adapter.type,d.id);
    good(h.dispatch('remove',{compId:h.c.id,targetId:t.layer.id}));
    assert.equal(h.c.numLayers,nLayers,d.id);
    assert.deepEqual(h.c._layers.map(l=>l.name),['A','B','C','D']);
    assert.ok(h.items.length<=nItems+2,d.id+' 孤立素材 '+(h.items.length-nItems));
  }
});
test('隔离镜头复用动态源，代理、遮罩和范围复杂时只读取实际连续序列',()=>{
  const clean=clip(init()),t=make(clean,'dove-silk-ribbon');
  good(t.result);assert.equal(t.meta.adapter.stream.kind,'clips');assert.notEqual(t.job.picture,'sequence');
  const pair=clip(init()),q=make(pair,'louver-shutter');
  good(q.result);assert.equal(q.meta.adapter.stream.kind,'pairClips');
  for(const kind of ['proxy','mask','layer']){
    const h=clip(init());
    if(kind==='proxy')h.A.source.useProxy=true;
    if(kind==='mask')h.A.property('ADBE Mask Parade').addProperty('ADBE Mask Atom');
    const t=make(h,'shutter-drag',kind==='layer'?{scope:'layer'}:{});
    good(t.result);assert.equal(t.job.rawSequence,true,kind);
    assert.equal(t.meta.adapter.stream,undefined);
    assert.ok(t.job.last-t.job.first>=10);
  }
});
test('没有匹配的逐帧主体或深度时停止创建，保留原图层',()=>{
  for(const id of ['roto-cutout','depth-parallax-dive']){
    const h=init();
    const t=make(h,id,{}, {alterData:data=>{data.verifiedManifest='f'.repeat(64);}});
    assert.equal(t.result.ok,false);
    assert.equal(t.result.code,'SILK_INCOMPLETE');
    assert.deepEqual(h.c._layers.map(l=>l.name),['A','B','C','D']);
  }
});
test('增量调节异常只回滚已变更值，手改原生动画不被重写',()=>{
  const h=init(),t=make(h,'dove-silk-ribbon');good(t.result);
  const props=t.fx._layers.find(x=>x.name==='Dove Look').property(FX).children;
  const a=props[0].children[0],b=props[1].children[0],prev=[a.value,b.value,t.layer.comment];
  let fired=false;
  const old=b.setValue;
  b.setValue=function(v){if(!fired){fired=true;throw Error('离线注入');}return old.call(this,v);};
  assert.equal(update(h,t,{moveAngle:24,moveBlur:54}).ok,false);assert.ok(fired);
  assert.deepEqual([a.value,b.value,t.layer.comment],prev);
  a.setValueAtTime(2,12.3456);
  assert.equal(update(h,t,{moveAngle:45}).ok,false);
  assert.equal(a.numKeys,1);assert.equal(a.value,Math.fround(12.3456));
});
test('结构变化只改当前托管合成，发现手改后拒绝覆盖',()=>{
  const h=init(),t=make(h,'quadtree-mosaic');good(t.result);
  const next=call('quadtree-mosaic',{facetSeed:37,facetCount:14});
  good(update(h,t,next));let m=current(h,t);
  assert.notEqual(m.adapter.assets.fx,t.fx.id);assert.equal(m.adapter.writer.sourceLayout,'rust');
  const comp=h.project.itemByID(m.adapter.assets.fx);
  const extra=comp.layers.add(h.A.source);extra.name='我的独立标记';
  const r=update(h,t,{facetCount:17});
  assert.equal(r.ok,false);assert.equal(r.code,'CUSTOM_CURVE');
  assert.equal(current(h,t).adapter.assets.fx,comp.id);
  assert.equal(extra.name,'我的独立标记');
});
