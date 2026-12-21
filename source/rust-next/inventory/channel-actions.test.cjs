'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const {init,schema}=require('./motion-harness.cjs');
const templates=process.env.DOVE_HERITAGE_TEMPLATES==='1';
const plain=x=>JSON.parse(JSON.stringify(x));
const h=init(templates),R=h.g.DoveHeritage,W=h.g.DoveHeritageWriter;
const cards=Object.values(schema.fx).filter(c=>schema.lists[c.family]);
test('24 张故障卡的手动、锁定、清空、随机、双预设组合逐项验证',()=>{
 A.equal(cards.length,24);
 for(const d of cards){
  const list=schema.lists[d.family],p=plain(R.defaults(d)),initial=plain(p);
  const actions=[
   {kind:'random',level:1,seed:0x7a3f},{kind:'random',level:5,seed:65535},{kind:'clear'},
   {kind:'apply',a:d.id},{kind:'combine',a:d.id,b:cards.find(c=>c.family===d.family&&c.id!==d.id).id},
   ...list.map(key=>({kind:'toggle',key}))
  ];
  for(const locks of [0,1,2,4,8,16,32,64,128,195,255]){
   p.signalLocks=locks;const before=plain(p);
   for(const action of actions){
    const q=plain(R.mixAction(d.id,p,action));
    A.deepEqual(p,before);
    A.deepEqual(q,plain(R.mixAction(d.id,p,action)));
    for(let i=0;i<8;i++){
     const k=list[i];A.ok(Number.isInteger(q[k])&&q[k]>=0&&q[k]<=100);
     if(locks&(1<<i))A.equal(q[k],p[k],d.id+' '+k);
     else if(action.kind==='clear')A.equal(q[k],0);
    }
    if(d.family==='signal')for(const [a,b] of schema.mutex.signal)A.ok(!q[a]||!q[b]);
    A.equal(q.signalLocks,locks);A.ok(!('amount' in q));A.ok(!('durationFrames' in q));
   }
  }
  const next=R.mixAction(d.id,initial,{kind:'seed'});
  A.equal(next.signalSeed,(initial.signalSeed*13+7)%991+1);
  A.throws(()=>R.mixAction(d.id,p,{kind:'apply',a:'ov-soft-focus'}),/同组/);
 }
});
test('5.1 配方 55% 混合与 4/5 频率切换各自独立',()=>{
 const p=R.defaults(R.fx('gl-negative-pulse'));
 const result=R.mixAction('gl-negative-pulse',p,{kind:'combine',a:'gl-prism-glitch',b:'gl-negative-pulse'});
 A.equal(result.rgbSplit,77);A.equal(result.lumaInvert,43);A.equal(result.displacement,29);
 const classic=R.defaults(R.fx('rgb_prism_tear'));classic.signalLocks=1;
 const change=R.mixAction('rgb_prism_tear',classic,{kind:'apply',a:'vhs_tape_drop'});
 A.equal(change.rgb_split,90);A.equal(change.slice_displace,50);A.equal(change.signalRate,12);
});
test('新层无直接抠像或百叶扣减，光带位置、范围、光色可独立求值，旧版结构不变',()=>{
 const recipe=(type,version)=>W.recipe(type,h.g.DoveStack.defaults(type),h.c,'channel',version);
 const chain=(type,version)=>plain(recipe(type,version).groups).map(g=>g.match);
 for(const c of Object.values(schema.fx)){
  const seq=chain(c.id,3);
  A.ok(seq.every(m=>!['ADBE Venetian Blinds','ADBE Extract','CC Light Sweep','ADBE Solid Composite'].includes(m)),c.id);
 }
 A.ok(chain('pixel_sort_drip',2).includes('ADBE Extract'));A.ok(!chain('pixel_sort_drip',1).includes('ADBE Extract'));
 A.ok(chain('ov-anamorphic-sweep',1).includes('CC Light Sweep'));
 A.ok(chain('ov-slice-band',1).includes('ADBE Venetian Blinds'));
 const item=recipe('ov-anamorphic-sweep',3),m=item.masks[0];
 const values={'德芙 · 光带宽度':40,'德芙 · 光心高度':35,'德芙 · 扫光行程':40,'德芙 · 光色':[1,.5,0,1]};
 const env={thisComp:{frameDuration:1/30,width:1920,height:1080},inPoint:1,outPoint:1.4,time:1,effect:k=>()=>values[k],createPath:v=>v};
 const run=code=>plain(vm.runInNewContext(code,env));
 const center=verts=>(verts[0][1]+verts[2][1])/2;
 const first=center(run(m.shape));env.time=1+11/30;
 A.ok(Math.abs(center(run(m.shape))-first-1080*.4)<1e-7);
 const width=run(m.feather)[1];values['德芙 · 光带宽度']=10;A.equal(run(m.feather)[1],width/4);
 const rgb=item.groups.find(g=>g.match==='ADBE Exposure2').steps.filter(s=>s.code).map(s=>2**run(s.code));
 A.equal(rgb.length,3);
 for(const [i,gain] of rgb.entries()){
  A.ok(Math.abs(gain-1-2.4*[1,.5,0][i])<1e-9);
  for(const n of [-.55,0,.5,1,4.2]){
   const out=n*gain;
   if(n<0)A.ok(out<0);if(n===0)A.equal(out,0);if(n>1)A.ok(out>1);
  }
 }
});
