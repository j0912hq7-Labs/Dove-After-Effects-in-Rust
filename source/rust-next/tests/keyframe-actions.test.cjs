'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {scene,args,plan,kernel,copy,curve}=require('../qa/legacy-keyframes-fixture.cjs');
const k=kernel();
const points=[[0,0],[0.25,-0.12],[0.58,1.13],[0.86,0.93],[1,1]];
const linear=[[0,0],[1,1]],ease=[[0,0],[0.2,0.05],[0.8,0.95],[1,1]];
const id=h=>({selectionToken:h.inspect().selectionToken});
const close=(a,b)=>A.ok(Math.abs(a-b)<1e-7,a+' and '+b);
const has=(arr,code)=>arr.some(x=>x.code===code);
test('AE 有限精度的曲线元数据可重读，受保护的手改正文和原切线仍可区分',()=>{
 const codec={parse:JSON.parse,stringify:x=>JSON.stringify(x,(_,v)=>typeof v==='number'?Number(v.toFixed(14)):v)};
 const h=scene(1/30,codec),p=h.add([[0,10],[0.2,65],[0.3,87,false]]);
 const pts=Array.from({length:65},(_,i)=>[i/64,Math.pow(i/64,1.230879)]);
 h.send('keyframeApply',{...id(h),curve:pts,boundaryPolicy:'hold'});
 const [line,_,...lines]=p.expression.split('\n'),text=line.slice('// DOVE_KEYFRAMES_2.7.1 '.length);
 const saved=JSON.parse(text).spans[0].curve,body=lines.join('\n');
 A.notDeepEqual(saved,pts);A.ok(body.includes(curve.code(saved,'doveProgress0')));
 h.reload();A.ok(h.inspect().targets[0].owned);
 A.deepEqual(h.send('keyframeCopy',id(h)).curve,saved);
 function legacy(body){
  let n=2166136261;for(const ch of text+'\n'+body)n=Math.imul(n^ch.charCodeAt(0),16777619)>>>0;
  return line+'\n// DOVE_KEYFRAMES_HASH '+n.toString(16).padStart(8,'0')+'\n'+body;
 }
 const slopes=(str,v)=>str.replace(/,M=\[([^,]+)/,',M=['+v);
 const m=curve.tangents(pts)[0];p.expression=legacy(slopes(body,m));
 A.ok(h.inspect().targets[0].owned);
 p.expression=slopes(p.expression,m+1e-13);A.ok(has(h.inspect().skipped,'OWNERSHIP_CONFLICT'));
 for(const edited of [slopes(body,m+0.01),body.replace('return value;', 'return 1;')]){
  p.expression=legacy(edited);A.ok(has(h.inspect().skipped,'OWNERSHIP_CONFLICT'));
 }
});
test('Rust Wasm 保留非整帧关键点、反转、超调、回弹及 NTSC 帧率，与表达式进度一致',()=>{
 for(const fps of [23.976,24,25,30000/1001,30,50,60000/1001,120]){
  const dt=1/fps;
  const q=plan(k,{action:'bake',dt,curve:points,lanes:[{id:'x',spans:[[-dt/2,dt*0.217,dt*18.75],[1+dt,1+dt*9]]}]});
  const series=q.lanes[0].spans[0];
  A.ok(series.some(p=>p[0]===dt*0.217));
  for(const span of q.lanes[0].spans)for(const [time,v] of span)close(curve.evaluate(points,(time-span[0][0])/(span.at(-1)[0]-span[0][0])),v);
 }
 const reversed=plan(k,{action:'reverse',curve:points}).curve;
 const round=plan(k,{action:'reverse',curve:reversed}).curve;
 for(let i=0;i<=100;i++){const t=i/100;close(curve.evaluate(reversed,1-t),1-curve.evaluate(points,t));close(curve.evaluate(round,t),curve.evaluate(points,t));}
 A.throws(()=>plan(k,{action:'bake',dt:1/30,curve:linear,lanes:[{id:'x',spans:[[0,300]]}]}));
});
test('多层与跳选两段只烘焙连续区间，孤键、空间切线、标签、未选属性可还原',()=>{
 const h=scene(1/25),p=h.add([[0,30],[0.2,90],[0.35,30,false],[0.4,20],[0.61,54],[0.8,80,false],[1,50]]);
 const pos=h.add([[0,[200,60,20]],[0.25,[190,70,24]]],{propertyValueType:'ThreeD_SPATIAL'});
 const other=h.add([[0.1,10,false],[0.4,80,false]]);
 const a=copy(p.keys),b=copy(pos.keys),d=copy(other.keys);
 A.ok(has(h.inspect().skipped,'ISOLATED_KEY'));
 const req=args(h,k,points),r=h.send('keyframeBake',req);
 A.equal(r.baked.length,2);A.equal(r.samples,21);
 A.ok(p.keys.some(k=>k.t===0.61));
 A.ok(p.keys.some(k=>k.t===0.04&&k.v<30));
 A.deepEqual(p.keys.filter(k=>k.t>0.2&&k.t<0.4),[a[2]]);
 A.deepEqual(other.keys,d);A.equal(other.writes,0);
 A.ok(!p.expressionEnabled&&p.expression.startsWith('value; // DOVE_BAKED_V1'));
 A.equal(h.inspect().targets.filter(t=>t.baked).length,2);
 h.reload();const again=h.inspect();
 A.equal(again.targets.filter(t=>t.baked).length,2);
 const out=h.send('keyframeRestore',id(h));A.equal(out.restored.length,2);
 A.deepEqual(p.keys,a);A.deepEqual(pos.keys,b);A.deepEqual(other.keys,d);
 A.equal(p.expression,'');A.equal(pos.expression,'');A.equal(pos.expressionEnabled,false);
});
test('保护表达式按实际曲线烘焙。重载后还原原表达式，再移除恢复全部原键',()=>{
 const h=scene(),p=h.add(),before=copy(p.keys);
 h.send('keyframeApply',args(h,k,points));const expr=p.expression;
 const sampled=Array.from({length:13},(_,i)=>p.valueAtTime(i/30,false));
 A.deepEqual(h.send('keyframeCopy',id(h)).curve,points);
 const r=h.send('keyframeBake',args(h,k,linear));A.equal(r.samples,13);
 for(let i=0;i<sampled.length;i++)close(p.valueAtTime(i/30,false),sampled[i]);
 A.ok(!p.expressionEnabled);
 A.ok(has(h.send('keyframeRemove',id(h)).skipped,'BAKED_PROPERTY'));
 h.reload();A.equal(h.send('keyframeRestore',id(h)).restored.length,1);
 A.equal(p.expression,expr);A.equal(p.expressionEnabled,true);A.deepEqual(p.keys,before);
 A.equal(h.send('keyframeRemove',id(h)).restored.length,1);A.deepEqual(p.keys,before);
 A.equal(p.expression,'');
});
test('只读复制不写属性，原生标量和向量可粘贴，保持帧和闭合路径不伪造进度',()=>{
 const h=scene(),p=h.add([[0,[3,6]],[0.5,[7,9]],[1,[9,13]]],{propertyValueType:'TwoD'});
 const pre=copy(p.keys),copyReq=h.send('keyframeCopy',id(h));
 A.equal(copyReq.source,'native');A.equal(copyReq.samples.length,65);A.equal(p.writes,0);
 const n=plan(k,{action:'copy',samples:copyReq.samples}).curve;
 close(n[32][1],(4*6+3*7)/(6*6+7*7));
 h.send('keyframeApply',{...id(h),curve:n,boundaryPolicy:'hold'});
 A.equal(p.expressionEnabled,true);A.deepEqual(p.keys,pre);
 A.deepEqual(h.send('keyframeCopy',id(h)).curve,n);
 h.send('keyframeRemove',id(h));p.keys[0].lout='HOLD';
 A.throws(()=>h.send('keyframeCopy',id(h)),{code:'COPY_HOLD'});
 A.throws(()=>plan(k,{action:'copy',samples:[0,1,0]}));
});
test('手改烘焙键、禁用外来表达式、只读、锁层、分离维度、游移与位置领属保护',()=>{
 const h=scene(),safe=h.add(),bad=h.add(undefined,{expression:'value*2',expressionEnabled:false});
 const locked=h.add();locked.parentProperty.locked=true;
 h.add(undefined,{canSetExpression:false});h.add(undefined,{isSeparationLeader:true,dimensionsSeparated:true});
 const rove=h.add([[0,[1,2]],[0.1,[2,4]],[0.2,[3,6]]],{propertyValueType:'TwoD_SPATIAL'});rove.keys[1].rove=true;
 const follower=h.add(undefined,{matchName:'ADBE Position_0',isSeparationFollower:true});
 const result=h.send('keyframeBake',args(h,k,ease));
 for(const code of ['READ_ONLY','LOCKED_LAYER','EXISTING_EXPRESSION','SEPARATED_LEADER','ROVING_KEY'])A.ok(has(result.skipped,code),code);
 A.equal(bad.expression,'value*2');A.equal(result.baked.length,2);
 safe.keys[1].v+=3;
 const before=copy(safe.keys);A.ok(has(h.inspect().skipped,'BAKE_EDITED'));
 const out=h.send('keyframeRestore',id(h));A.equal(out.restored.length,1);A.equal(follower.numKeys,2);A.ok(has(out.conflicts,'BAKE_EDITED'));
 A.deepEqual(safe.keys,before);A.ok(safe.expression.includes('DOVE_BAKED'));
});
test('换工程、改插值或篡改计划时拒写，半途失败恢复已改属性',()=>{
 const h=scene(),p=h.add(),q=h.add();const a=copy(p.keys),b=copy(q.keys);
 const req=args(h,k,points);h.host.epoch='different';
 A.throws(()=>h.send('keyframeBake',req),{code:'STALE_SELECTION'});
 h.host.epoch='test.1';q.keys[1].ein[0].speed=98;
 A.throws(()=>h.send('keyframeBake',req),{code:'STALE_SELECTION'});
 q.keys=copy(b);
 const bad=copy(req);bad.plan.lanes[0].spans[0].splice(1,1);
 A.throws(()=>h.send('keyframeBake',bad),{code:'BAKE_PLAN'});A.equal(p.writes,0);
 q.failOnceAt=3;A.throws(()=>h.send('keyframeBake',req),e=>e.code==='BAKE_TRANSACTION'&&e.rolledBack&&!e.partialMutation);
 A.equal(p.expression,'');A.equal(q.expression,'');A.deepEqual(p.keys,a);A.deepEqual(q.keys,b);
});
test('时间重映射拒绝越界时零写入，容许停帧时不超出有效源帧',()=>{
 const h=scene(),p=h.add([[0,0],[0.4,1.95]],{matchName:'ADBE Time Remapping'});
 const orig=copy(p.keys);
 A.throws(()=>h.send('keyframeBake',args(h,k,points,'reject')),{code:'SOURCE_TIME_OUT_OF_BOUNDS'});
 A.equal(p.writes,0);A.deepEqual(p.keys,orig);
 const y=h.send('keyframeBake',args(h,k,points,'hold'));A.ok(has(y.warnings,'SOURCE_TIME_CLIPPED'));
 for(const row of p.keys)A.ok(row.v>=0&&row.v<=2-1/30);
 h.send('keyframeRestore',id(h));A.deepEqual(p.keys,orig);
});
