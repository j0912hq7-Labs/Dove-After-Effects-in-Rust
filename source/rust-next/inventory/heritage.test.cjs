'use strict';
// Offline checks. No After Effects, CEP installation, footage, UI or AEPs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const vm=require('node:vm');
const {dir,read,dev,p4,p5,p51}=require('./legacy-data.cjs');
const {edit}=require('../tests/host-harness.cjs');
const schema=require('./heritage-schema.cjs');
const registry=Object.values(schema.fx);
const flat=x=>JSON.parse(JSON.stringify(x));
const useTemplates=process.env.DOVE_HERITAGE_TEMPLATES==='1';
function source(f){
  const template=name=>read(path.join(__dirname,name));
  const ascii=s=>s.replace(/[^\x00-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  if(useTemplates&&f==='js/heritage.js')return ascii(template('heritage-ui.js')
    .replace('/*__GUIDE__*/',()=>template('gradient-controls.js'))
    .replace('/*__DATA__*/{}',()=>JSON.stringify(schema)).replace('/*__LAYOUT__*/',()=>template('heritage-layout.js'))
    .replace('/*__PREVIEW__*/',()=>template('heritage-preview.js')));
  if(useTemplates&&f==='jsx/heritage.jsx')return ascii(template('heritage-writer.jsx')+'\n'+template('heritage-moves.jsx'));
  return read(path.join(dev,'Dove',f));
}
const FX='ADBE Effect Parade';
function boot(h=edit()) {
  for (const n of ['../js/heritage.js','heritage.jsx','stack.jsx','adapter33.jsx','host.jsx']){
    if(useTemplates&&n.includes('heritage'))vm.runInContext(source(n.includes('/js/')?'js/heritage.js':'jsx/heritage.jsx'),h.context,{filename:n});
    else h.load(n);
  }
  h.c.time=2;
  return h;
}
function ok(r) {
  assert.ok(r.ok,JSON.stringify(r.error||r));
  return r.data;
}
function make(h,fx,params={},frames=12){
  return ok(h.dispatch('stack',{atCti:true,fx,params,compId:h.c.id,frames,scope:'full'}));
}
function update(h,id,params) {
  return h.dispatch('update',{targetId:id,compId:h.c.id,params});
}
function remove(h,id) {return ok(h.dispatch('remove',{targetId:id,compId:h.c.id}));}
function dial(l,name) {
  const list=l.property(FX),key='德芙 · '+name;
  for(let i=1;i<=list.numProperties;i++) {
    const fx=list.property(i);
    if(fx.name===key) return fx.property(fx.matchName+'-0001');
  }
  assert.fail('未找到原生控件 '+key);
}
function panel() {
  const env={window:{}};
  for (const f of ['js/presets.js','js/heritage.js']) vm.runInNewContext(source(f),env,{filename:f,timeout:3000});
  return env.window;
}
test('4.0 / 5.0 / 5.1 逐项关联，五张原有叠加及所有 R26 入口均保留',()=>{
  const {DovePresets:P}=panel();
  assert.equal(registry.length,32);
  const base=require('./legacy-data.cjs').old('R26');
  const ids=P.libraryPresets.map(c=>c.id);
  assert.equal(new Set(ids).size,ids.length);
  for(const card of base.libraryPresets){
    const c=P.find(card.id);
    assert.ok(c);
    for(const [k,v] of Object.entries(card)) assert.deepEqual(flat(c[k]),v,card.id+' '+k);
  }
  for(const c of [...p4.glitchPresets,...p5.glitchPresets,...p51.GLITCH_PRESETS,...p51.OVERLAYS]){
    const entry=P.find('fx-'+c.id);
    assert.equal(entry.fx,c.id);
    assert.equal(entry.engine,'stack');
    assert.equal(entry.params.amount,schema.fx[c.id].amount);
    assert.ok(entry.aliases.includes(c.name));
  }
  assert.notEqual(P.find('fx-glow').fx,P.find('fx-ov-cocoa-gold-bokeh').fx);
  assert.ok(!P.find('fx-glow').aliases.includes('光斑'));
  assert.notEqual(P.find('flash').engine,P.find('fx-flash').engine);
  assert.equal(P.find('fx-blur').name,'+ 柔焦');
});
test('共享 JS 与 JSX 可按 ES3 严格解析',()=>{
  const acorn=require('internal/deps/acorn/acorn/dist/acorn');
  for(const f of ['js/heritage.js','jsx/heritage.jsx','jsx/adapter33.jsx','jsx/stack.jsx']){
    const text=source(f); acorn.parse(text,{ecmaVersion:3,allowReserved:'never',sourceFile:f});
    if(f.includes('heritage')) assert.doesNotMatch(text,/[^\x00-\x7e]/);
  }
});
test('32 张叠加逐张创建、改强度、归零、恢复、重载引擎、移除，旧镜头无附带改写',()=>{
  const h=boot();
  const baseline=h.c.numLayers, before=h.c._layers.map(l=>[l.id,l.name,l.inPoint,l.outPoint,l.comment]);
  assert.deepEqual(flat(h.g.DoveStack.definitions().order),['flash','leak','glow','slices','blur',...registry.map(c=>c.id)]);
  for(const d of registry){
    const initial=make(h,d.id);
    const id=initial.targetId;
    assert.equal(initial.preset,'fx-'+d.id);
    assert.equal(initial.params.amount,d.amount);
    assert.equal(initial.cut,2);assert.equal(initial.state,'ready');
    assert.equal(h.c.numLayers,baseline+1);
    const l=h.c.layer(1);
    assert.equal(l.id,id);
    assert.ok(!l.comment.includes('_doveSignal'));
    const field=h.g.DoveHeritageWriter.field(d.id);
    assert.equal(l.adjustmentLayer,!field);
    if(field) assert.equal(l.preserveTransparency,true);
    const n=l.property(FX).numProperties;
    for(const amount of [1,2,5,25,50,100,0,d.amount]) {
      const v=ok(update(h,id,{amount}));
      assert.equal(v.params.amount,amount);
      assert.equal(dial(l,'强度').value,amount);
      assert.equal(v.targetId,id);
      assert.equal(l.property(FX).numProperties,n);
      assert.equal(v.params._doveSignal,undefined);
    }
    h.reconnect();boot(h);
    assert.deepEqual(flat(h.g.DoveStack.params(l)),initial.params);
    remove(h,id);
    assert.equal(h.c.numLayers,baseline);
    assert.deepEqual(h.c._layers.map(l=>[l.id,l.name,l.inPoint,l.outPoint,l.comment]),before);
  }
});
test('原生表达式对应 5.1 留存 AE27 探针的可写属性，静态数值均在范围内',()=>{
  const h=boot();
  const fixture=JSON.parse(read(path.join(dir('5.1'),'../tests/fixtures/ae27-fxdump.json')));
  const controls=new Set(), targets=new Set();
  for(const d of registry) for(const backend of ['chromatic','channel']) {
    const recipe=h.g.DoveHeritageWriter.recipe(d.id,h.g.DoveStack.defaults(d.id),h.c,backend);
    const names=new Set(['强度','峰值位置','持续','光色','渐变尾色',...d.defs.map(a=>a[1])]);
    const calls=new Set();
    const check=code=>{
      new vm.Script(code);
      for(const [,name] of code.matchAll(/effect\("德芙 · ([^"]+)"\)/g)) {
        assert.ok(names.has(name),d.id+' 未注册的表达式引用 '+name);
        calls.add(name);
      }
    };
    check(recipe.opacity);
    for(const mask of recipe.masks||[]){check(mask.shape);check(mask.feather);}
    for(const group of recipe.groups) {
      const info=fixture.effects[group.match];
      assert.ok(info&&info.available,group.match);
      for(const step of group.steps){
        if(step.code)check(step.code);
        if(step.id==='mix')continue; // Compositing Options absent from original static dump.
        const prop=info.props.find(p=>p.matchName===step.id);
        assert.ok(prop&&!prop.isGroup,step.id);
        if(step.code) assert.ok(prop.canExpr,step.id);
        if(typeof step.v==='number'){
          if(prop.hasMin) assert.ok(step.v>=prop.min,step.id);
          if(prop.hasMax) assert.ok(step.v<=prop.max,step.id);
        }
        targets.add(step.id);
      }
    }
    for(const [key,name] of d.defs) {
      if(key==='signalLocks')continue;
      if(d.id==='ov-cocoa-gold-bokeh'&&['signalSeed','orbSize','drift'].includes(key))continue; // mask or transform
      controls.add(key);assert.ok(calls.has(name),d.id+' 未写入 '+key);
    }
  }
  assert.ok(controls.size>=35);assert.ok(targets.size>=75);
});
test('所有新滑杆、颜色与随机参数单独修改后读回，不添加同名效果',()=>{
  const h=boot();
  for(const d of registry){
    const initial=make(h,d.id),id=initial.targetId,l=h.c.layer(1);
    const n=l.property(FX).numProperties;
    for(const [key,label,min,max,def,digits] of d.defs) {
      const v=def===max ? min : max;
      const params={[key]:v};
      for(const pair of schema.mutex[d.family]||[]) if(pair.includes(key))
        params[pair.find(k=>k!==key)]=0;
      const res=ok(update(h,id,params));
      assert.equal(res.params[key],v,d.id+' '+key+' '+digits);
      if(key!=='signalLocks')assert.equal(dial(l,label).value,v,d.id+' '+label);
      assert.equal(l.property(FX).numProperties,n);
      assert.deepEqual(ok(update(h,id,initial.params)).params,initial.params);
    }
    for(const key of Object.keys(d.colors)) {
      const col=[0.1,0.3,0.7,1];
      assert.deepEqual(ok(update(h,id,{[key]:col})).params[key],col);
      assert.deepEqual(flat(dial(l,key==='secondary'?'渐变尾色':'光色').value),col);
    }
    remove(h,id);
  }
});
test('8 种帧率 × 7 种帧长 × 5 种峰位，按实际表达式求值，末帧及首帧清零',()=>{
  const h=boot(),d='gl-cyber-tear',p=h.g.DoveStack.defaults(d);
  const script=new vm.Script(h.g.DoveHeritageWriter.recipe(d,p,h.c,'channel').opacity);
  for(const fps of [24000/1001,24,25,30000/1001,30,50,60000/1001,60])
  for(const n of [3,4,5,8,12,17,18])
  for(const peak of [10,20,50,80,90]) {
    const index=Math.max(1,Math.min(n-2,Math.round((n-1)*peak/100)));
    const controls={'德芙 · 强度':5,'德芙 · 峰值位置':peak,'德芙 · 持续':0};
    const start=(155-index)/fps;
    const env=vm.createContext({effect:key=>()=>controls[key],inPoint:start,outPoint:start+n/fps,thisComp:{frameDuration:1/fps}});
    function sample(i) {env.time=start+i/fps; return script.runInContext(env);}
    const out=Array.from({length:n},(_,i)=>sample(i));
    assert.ok(Math.abs(out[index]-5)<1e-9 && Math.abs(out[0])<1e-9 && Math.abs(out[n-1])<1e-9);
    assert.equal(out.indexOf(Math.max(...out)),index);
    controls['德芙 · 强度']=0;
    assert.equal(sample(index),0);
  }
});
test('锁定优先、故障互斥、经典五路上限、过期计划去除及重名实例隔离',()=>{
  const h=boot(), R=h.g.DoveHeritage;
  const p={posterize:80,lumaInvert:35,signalLocks:0};
  R.mutex(p,'signal','lumaInvert');assert.equal(p.posterize,0);
  p.posterize=55;p.signalLocks=16;R.mutex(p,'signal','lumaInvert');assert.equal(p.lumaInvert,0);
  p.lumaInvert=10;p.signalLocks=80;assert.throws(()=>R.mutex(p,'signal',null),/互斥/);
  const classic=Object.fromEntries(schema.lists.classic.map(k=>[k,100]));
  classic.signalLocks=4;
  const mix=R.resolveMix('rgb_prism_tear',classic);
  assert.equal(mix.scale.filter(n=>n>0).length,5);
  assert.ok(mix.scale[2]>0);
  assert.ok(mix.scale.reduce((a,x,i)=>a+x*schema.weights[i],0)<=2.400001);
  classic.rgb_split=20;
  assert.equal(R.resolveMix('rgb_prism_tear',classic,mix).source[0],20);
  const ids=[1,2,3].map(()=>make(h,'ov-cocoa-gold-bokeh').targetId);
  assert.equal(new Set(ids).size,3);
  ok(update(h,ids[1],{amount:5}));
  for(const id of ids) {
    const l=h.c._layers.find(x=>x.id===id);
    assert.equal(dial(l,'强度').value,id===ids[1]?5:65);
    assert.equal(l.property('ADBE Mask Parade').numProperties,14);
  }
  for(const id of ids) remove(h,id);
});
test('手改保护与增量写回不会清掉其他控件、未知字段或用户动画',()=>{
  const h=boot(),d=make(h,'ov-soft-focus'),l=h.c.layer(1);
  const strength=dial(l,'强度'),radius=dial(l,'失焦半径');
  const m=h.g.DoveStack.metadata(l);m.params.futureField={on:true};
  l.comment=h.g.DoveStack.mark+JSON.stringify(m);
  radius.setValue(17.025);
  const original=l.comment;
  assert.equal(update(h,d.targetId,{amount:17,softRadius:23}).ok,false);
  assert.equal(strength.value,d.params.amount);assert.equal(radius.value,17.025);
  assert.equal(l.comment,original);
  ok(update(h,d.targetId,{amount:14}));
  assert.equal(radius.value,17.025);
  assert.equal(h.g.DoveStack.metadata(l).params.futureField.on,true);
  radius.setValueAtTime(2,17.025);
  assert.equal(update(h,d.targetId,{softRadius:21}).ok,false);
  assert.equal(radius.numKeys,1);
  const before=l.comment;
  const shift=update(h,d.targetId,{durationFrames:9000,amount:80});
  assert.equal(shift.ok,false);assert.equal(l.comment,before);
  assert.equal(strength.value,14);
});
test('宿主写入中断后回滚首个值、时间窗及标记',()=>{
  const h=boot(),d=make(h,'ov-soft-focus'),l=h.c.layer(1),prop=dial(l,'失焦半径');
  const prev=[l.startTime,l.inPoint,l.outPoint,l.comment];
  const set=prop.setValue;
  let hit=false;
  prop.setValue=function(v){if(!hit){hit=true;throw Error('离线注入，写属性失败');}return set.call(this,v);};
  const result=update(h,d.targetId,{amount:1,softRadius:26,peak:40,durationFrames:18});
  assert.ok(hit);assert.equal(result.ok,false);
  assert.deepEqual([l.startTime,l.inPoint,l.outPoint,l.comment],prev);
  assert.equal(dial(l,'强度').value,d.params.amount);
  assert.equal(prop.value,d.params.softRadius);
});
