'use strict';
const {test}=require('node:test');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {makeLedger,csv,render,output}=require('./ledger.cjs');
const policy=require('./catalog-policy.cjs');
const {rows}=require('./history.cjs');
const view=require('./ledger-view.cjs');
const d=makeLedger();
test('各版数量和被隐藏入口严格对照原注册表，独立 Roto 与转场不混计',()=>{
  const ref={
    '2.8.5':[24,4,5,0,17], '3.3':[35,4,5,0,17],'3.4':[35,4,5,0,17],
    '4.0':[26,4,5,12,17], '5.0':[38,4,5,12,17], '5.1':[54,4,8,12,17],
    R26:[35,4,5,0,17],RN:[59,8,13,24,17]
  };
  for(const v of d.counts){
    if(ref[v.version])assert.deepEqual([v.transition,v.roto,v.overlay,v.glitch,v.camera],ref[v.version]);
    if(v.version==='3.3'||v.version==='3.4')assert.equal(v.total-v.visible,2);
  }
  const rn=d.counts.at(-1);
  assert.deepEqual(d.publicSummary,{'转场':58,'主体':9,'叠加':37,'运镜':17});
  for(const [key,count]of Object.entries(d.publicSummary))assert.equal(d.routeList.filter(c=>c.publicGroup===key).length,count);
  assert.equal(d.routeList.find(c=>c.id==='roto-glass-cloak').publicGroup,'主体');
  assert.deepEqual([rn.total,rn.visible,rn.declarations,rn.retired,rn.retiredParams,rn.params],[121,121,124,3,240,4121]);
  for(const id of ['roto-cutout','roto-glow-edge','roto-bg-blur','roto-clone-echo']){
    const row=d.routeList.find(c=>c.id===id);
    assert.equal(row.category,'Roto');
    assert.ok(row.input.includes('逐帧主体遮罩')&&row.writer.includes('heritage.jsx#L'));
    assert.ok(row.tests.includes('motion.test.cjs'));
  }
  assert.ok(d.routeList.find(c=>c.id==='depth-parallax-dive').input.includes('逐帧深度'));
  assert.equal(d.routeList.filter(c=>c.status!=='缺独立入口').length,rn.total);
  assert.equal(d.fromPlan.length,11);
});
test('每个来源有 SHA-256、声明、写入路径、目标与参数，候选关联不等价于本轮通过',()=>{
  const files=new Map(d.sourceList.map(s=>[s.file,s.sha256]));
  for(const c of d.cards){
    assert.ok(c.id&&c.name&&c.entry&&c.source&&c.targets.length);
    assert.match(files.get(c.source.split('#')[0]),/^[0-9a-f]{64}$/);
    assert.ok(d.params.some(p=>p.version===c.version&&p.id===c.id));
    for(const id of c.targets){
      const list=policy.retired(id)?d.compatibility.routes:d.routeList;
      assert.ok(list.some(x=>x.id===id));
      if(policy.retired(id))assert.equal(c.targetStatus,policy.status);
    }
  }
  for(const p of d.params)assert.ok(p.writer.includes('#L')&&p.unit&&p.resolution&&p.decl);
  const ids=d.params.map(p=>[p.version,p.type,p.id,p.key].join(':'));
  assert.equal(new Set(ids).size,ids.length);
  for(const c of d.routeList){
    assert.ok(c.input&&c.visual&&c.migration&&c.windows&&c.silicon&&c.intel);
    if(!d.current.length)assert.ok([c.windows,c.silicon,c.intel].every(s=>s.includes('未收到')));
  }
  assert.notEqual(d.routeList.find(c=>c.id==='fx-glow').writer,d.routeList.find(c=>c.id==='fx-ov-cocoa-gold-bokeh').writer);
  assert.ok(d.oldAliases.filter(c=>c.key==='fx-glow').every(c=>c.newTarget==='fx-glow'));
});
test('61、104、104、50 与历史反例逐行保存，ae407 独立归档',()=>{
  const h=d.history;
  assert.equal(new Set(h.rows.map(r=>r.id)).size,61);
  assert.equal(h.rows.length,1247);
  const run=round=>h.rows.filter(r=>r.round===round);
  assert.equal(run('早期 61 项').length,61);
  assert.ok(run('早期 61 项').every(r=>r.engine==='9cc99c61'));
  assert.equal(run('早期调参').length,104);assert.equal(run('新版调参').length,104);
  assert.equal(run('旧工程复验').length,50);
  assert.equal(h.failures.filter(r=>r.round==='旧工程复验'&&r.issue.includes('durationFrames')).length,4);
  assert.equal(run('R26 画面').length,35);
  assert.ok(run('R26 画面').every(r=>r.engine==='1998a2e0'&&r.run==='ae407'));
  assert.equal(h.summary.bypassDifferent,0);
  assert.equal(h.summary.resets,35);
  assert.equal(h.summary.peakAt61,32);
});
test('5.0 五种叠加按实际写入器区分当前调节、兼容曲线和只在面板有声明的参数',()=>{
 const param=(version,id,key)=>d.params.find(x=>x.version===version&&x.id===id&&x.key===key);
 for(const id of ['fx-flash','fx-leak','fx-blur','fx-slices','fx-glow']){
  const old=param('5.0',id,'intensity'),profile=param('RN',id,'intensity50');
  assert.ok(old.resolution.includes('/ intensity50'));assert.equal(profile.max,200);
  assert.equal(param('RN',id,'amount').max,100);assert.equal(param('RN',id,'response50').default,0);
  assert.ok(!Object.hasOwn(d.routeList.find(x=>x.id===id).recipe,'intensity50'));
 }
 assert.equal(param('RN','fx-blur','blur50').max,300);
 assert.ok(param('5.0','fx-blur','blur').resolution.includes('/ blur50'));
 assert.ok(param('5.0','fx-leak','direction').resolution.includes('/ angle50'));
 assert.ok(param('5.0','fx-slices','count').condition.includes('2–24'));
 assert.ok(param('5.0','fx-slices','shift').condition.includes('未读取'));
 for(const id of ['fx-flash','fx-leak']){
  assert.ok(param('5.0',id,'color').resolution.includes('/ tint50'));
  assert.equal(param('RN',id,'tint50').unit,'RGBA 0–1');
 }
});
test('5.1 表格绑定、循环与角度按真实提交值和实际图层写入分开登记',()=>{
 const source=(id,key,v='5.1')=>d.params.find(p=>p.version===v&&p.id===id&&p.key===key);
 for(const [key,min,max,step,unit,to] of [
  ['matchScale',.5,2,.01,'倍','matchScale'],['exposure',-2,2.5,.1,'EV','finishExposure'],
  ['highlightChroma',0,1,1,'开关','finishHighlights'],['pendulumRoll',-15,15,.5,'°','finishRoll'],
  ['shakeLoop',0,1,1,'开关','shakeLoop'],['mapSimilar',0,100,1,'%','gwSimilar']
 ]){
  const t=source('gradient-wipe',key);
  assert.deepEqual([t.min,t.max,t.step,t.unit],[min,max,step,unit]);assert.match(t.decl,/index\.html#L/);
  if(key!=='matchScale')assert.ok(t.resolution.includes(' / '+to+' '),t.resolution);
 }
 const overs=d.params.filter(p=>p.version==='5.1'&&p.type==='独立叠加');
 assert.equal(new Set(overs.map(p=>p.id)).size,8);
 for(const row of overs)if(!['duration','intensity','scope'].includes(row.key))assert.equal(row.scope,'通用面板未传入');
 const props=d.params.filter(p=>p.version==='RN');
 for(const key of ['finishExposure','finishRoll','finishHighlights','shakeLoop','shakeIso']){
  assert.equal(props.filter(p=>p.key===key).length,63);
  assert.equal(d.compatibility.params.filter(p=>p.key===key).length,3);
 }
 for(const key of ['camRev','camPitch','camYaw','camRoll'])assert.equal(props.filter(p=>p.key===key).length,17);
 assert.equal(props.filter(p=>p.key==='camLoop').length,1);
 for(const key of ['gwMode','gwLow','gwHigh','gwTint','gwDepth','gwSubject','bandPace','bandProtect'])
  assert.equal(props.filter(p=>p.key===key).length,1);
});
test('旧项目 3 个窗口配方读调和历史映射单列，不能变成入口、待补或当次预览',()=>{
 const kept=d.compatibility;assert.equal(d.routeList.length,121);
 assert.equal(d.routeList.filter(c=>c.status==='缺独立入口').length,0);
 policy.checkActive(d.routeList);
 for(const rows of [d.current,d.routeList,d.cards.filter(c=>c.version==='RN'),d.params.filter(c=>c.version==='RN')]){
  assert.ok(rows.every(row=>!policy.retired(row.id)));
 }
 assert.equal(kept.routes.length,3);assert.equal(kept.cards.length,3);
 for(const [id,shape,size,hold,zoom] of [['portal',0,24,40,60],['slit',1,16,35,40],['pip',2,30,45,25]]){
  const card=kept.cards.find(c=>c.id===id),route=kept.routes.find(c=>c.id===id);
  const fields=kept.params.filter(p=>p.id===id);
  for(const x of [card,route]){assert.equal(x.status,policy.status);assert.equal(x.selectable,false);assert.ok(!x.capture);}
  assert.equal(card.visible,false);
  assert.equal(route.entry,'本版无新建入口');assert.match(route.tests,/retired-presets/);
  assert.equal(fields.length,80);assert.equal(new Set(fields.map(x=>x.key)).size,80);
  assert.ok(fields.every(f=>f.status===policy.status&&f.resolution.includes(policy.status)&&!f.resolution.includes('缺独立入口')));
  for(const [key,value]of Object.entries({winShape:shape,winSize:size,winHold:hold,winZoom:zoom})){
   assert.equal(card.raw.params[key],value);assert.equal(route.recipe[key],value);
   assert.equal(fields.find(p=>p.key===key).default,value);
  }
  const historic=d.cards.filter(c=>c.targets.includes(id));
  assert.ok(historic.length>0&&historic.every(x=>x.version!=='RN'&&x.targetStatus===policy.status));
  assert.ok(kept.receipts.some(r=>r.id===id));
 }
 assert.equal(kept.receipts.length,16);
 assert.ok(kept.receipts.every(r=>policy.retired(r.id)&&r.status===policy.status));
 const removed=d.oldAliases.filter(c=>c.status===policy.status);
 assert.equal(removed.length,6);assert.equal(removed.find(x=>x.key==='slit-pip-window').newTarget,'slit / pip');
 assert.ok(removed.some(x=>x.key==='portal-through'&&x.newTarget==='portal'));
});
test('未封装台账在内存中生成，预览索引必须等到当轮全量回执后才能出现',()=>{
 const files=render(d),html=files['迁移台账.html'],note=files['说明.md'];
 const readTable=name=>rows(files[name].replace(/^\ufeff/,''),name);
 const data=JSON.parse(html.slice(html.lastIndexOf(')({"params":')+2,html.lastIndexOf(');</script>')));
 policy.checkActive(data.routes);
 assert.ok(policy.ids.every(id=>!Object.hasOwn(data.params,id)&&note.includes(id)));
 assert.match(html,/旧工程兼容 <strong>3<\/strong>/);assert.match(html,/缺独立入口 <strong>0<\/strong>/);
 for(const [name,count] of [['01-全量迁移台账.csv',121],['15-已移除入口与旧工程兼容.csv',3],['16-旧工程兼容参数.csv',240],['17-已移除项历史回执.csv',16]]){
  assert.equal(readTable(name).length,count);assert.ok(html.includes('href="'+name+'"'));
 }
 assert.ok(!Object.hasOwn(files,'14-巧克力预览索引.csv'));
 assert.ok(!html.includes('14-巧克力预览索引.csv'));
 assert.throws(()=>policy.receipts([],d.routeList));
 assert.throws(()=>output(d,true,require('./legacy-data.cjs').out),/unexpected ledger destination/);
 assert.throws(()=>output({...d,edition:{release:'bf3735c0'}},true),/historical releases are read-only/);
 const duplicates=[d.routeList[1],...d.routeList.slice(1)];
 assert.throws(()=>policy.checkActive(duplicates));
 const replaced=structuredClone(d.routeList);replaced[1].name='闪白 (旧)';
 assert.throws(()=>policy.checkActive(replaced));
});
test('多行 CSV、中文与引号原样往返，离线页面语法可解析',()=>{
  const data=[{k:'光,影',v:'"闪白"\n柔光'},{k:'+ 柔焦',v:'1'}];
  const text=csv(data,{k:'名字',v:'内容'}).replace(/^\ufeff/,'');
  const parsed=rows(text,'x.csv');
  assert.deepEqual(parsed.map(r=>r.data),data.map(r=>({名字:r.k,内容:r.v})));
  assert.equal(parsed[1].source,'x.csv#L4');
  const html=view.html(d);
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  assert.doesNotMatch(html,/https?:\/\/|<iframe/i);
});
