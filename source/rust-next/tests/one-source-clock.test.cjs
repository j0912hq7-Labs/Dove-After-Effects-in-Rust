'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs');
const file=path.resolve(__dirname,'../Dove/js/presets.js'),win={};
vm.runInNewContext(fs.readFileSync(file,'utf8'),{window:win});
function stage(h){
 for(const layer of [h.A,h.B]){
  layer.stretch=100;layer.source.mainSource.hasAlpha=false;layer.timeRemapEnabled=true;layer.source.frameDuration=1/30;
  const tr=layer.property('ADBE Transform Group'),p=layer.property('ADBE Time Remapping');
  for(const [name,value] of [['ADBE Anchor Point',[960,540]],['ADBE Position',[960,540]],['ADBE Scale',[100,100]],['ADBE Rotate Z',0]])tr.property(name).setValue(value);
  p.canSetExpression=true;p.setValueAtTime(0,0);p.setValueAtTime(4,3.4);p.valueAtTime=t=>.85*t;
 }
}
function host(id='similar',time=2,extra={}){
 const e=edit();stage(e);if(typeof extra==='function'){extra(e);extra={}}e.c.time=time;
 const ps=win.DovePresets.find(id),req={compId:e.c.id,atCti:true,pair:!!ps.pair,frames:12,expect:{time},params:{...ps.params,shakeOn:0},preset:{id,name:ps.name},...extra};
 const ok=r=>{assert.equal(r.ok,true,r.error||r.code);return r.data;};
 ok(e.card(req));
 const layer=()=>e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer()),item=k=>e.project.itemByID(meta().assets[k]);
 const call=(verb,p={})=>e.dispatch(verb,{compId:e.c.id,targetId:layer().id,...p});
 const read=()=>ok(call('read')),patch=(params,expected=read().sig)=>call('update',{params,expectSig:expected});
 const apply=(params)=>ok(patch(params));
 return {e,item,meta,layer,read,patch,apply};
}



const revised=["mist","ink","portal","slit","pip","supercar","burn","flash","leak","silhouette","liquid","wriggle","rgb","slices","lens","glow","match","matchleak"];
const inputs=[['Dove Run A','A'],['Dove Run B','B'],['A · 定格','A'],['B · 定格','B'],['B · 剪影','B'],['B · 开窗','B']];
const keys=h=>[h.e.A,h.e.B].map(l=>{const p=l.property('ADBE Time Remapping');return [l.source.id,l.inPoint,l.outPoint,l.timeRemapEnabled,l.audioEnabled,p.expression,...Array.from({length:p.numKeys},(_,i)=>[p.keyTime(i+1),p.keyValue(i+1)])]});
const clock=l=>l.property('ADBE Time Remapping').expression;
const all=['smart','similar','bright','dark','color','edges',...revised];
const alpha=l=>l.property('ADBE Transform Group').property('ADBE Opacity').expression;
function calc(h,code,frame,now,peak=now) {
 const m=h.meta(),fd=h.e.c.frameDuration;
 const value=(name)=>{
  const wt=name==='M'?now:name==='G'?1:name==='E'?.32:.42;
  return {valueOf:()=>wt,valueAtTime:t=>{
    assert.ok(Math.abs(t-(m.envelope?.plan?.peak??m.cut))<0.00001,'read current peak time');
    return peak;
  }};
 };
 return vm.runInNewContext(code,{Math,time:frame*fd,thisComp:{layer:name=>{assert.equal(name,'Dove Control');return {effect:k=>n=>{assert.equal(n,1);return value(k)}}}},thisProperty:{valueAtTime:t=>t}});
}
const get=(h,key)=>h.item('output').layer(key);
for (const name of all) test(name+' uses one source time for the moving base instead of an opacity blend with the edit',()=>{
 const h=host(name),a=keys(h),m=h.meta();
 assert.equal(m.singleClock,1);
 for(const side of ['A','B']){
  const L=get(h,'Dove Run '+side),f=(m.cut/h.e.c.frameDuration)+(side==='A'?-2:1);
  for(const v of [0,.01,8,47.54,60,100])assert.equal(calc(h,alpha(L),f,v),v>0&&!['flash','leak'].includes(name)?100:0);
  const at=v=>calc(h,clock(L),f,v,100),t0=f*h.e.c.frameDuration,p=at(100);
  if(!['flash','leak'].includes(name)){
   assert.ok(Math.abs(at(0)-t0)<1e-8);assert.ok(Math.abs(p-t0)>1e-4);
   assert.ok(Math.abs(at(47.54)-(t0+(p-t0)*.4754))<1e-8);
  }
 }
 assert.deepEqual(a,keys(h));
});
const levels=[0,.089,2.78,16.67,47.537687,83.59,100,77.14865,33.43,6.41,.23,0];
for(const kind of ['pip','slit','portal'])test(kind+' keeps a clean, separated frame outside the aperture at full strength',()=>{
 const h=host(kind),m=h.meta(),f=h.e.c.frameDuration;
 assert.equal(m.params.reveal,1);
 for(const [i,v] of levels.entries()){
  const t=Math.round(m.window[0]/f)+i;
  for(const l of ['A · 定格']){
    const expr=alpha(get(h,l));assert.equal(calc(h,expr,t,v,100),v?100:0);
    assert.equal(calc(h,expr,t,v*.33,33),v?33:0);assert.equal(calc(h,expr,t,0,0),0);
  }
  assert.ok(Math.abs(calc(h,alpha(get(h,'B · 开窗')),t,v,100)-v)<1e-7);
  const live=alpha(get(h,'Dove · 实时'));
  assert.equal(calc(h,live,t,v,100),v?100:0);
 }
});
for(const card of ['pip','smart','mist','match']){
 test(card+' preserves direction, order and bounds across the measured strength envelope',()=>{
  const h=host(card),m=h.meta(),fd=h.e.c.frameDuration;
  for(const [name,side]of inputs){
   const l=get(h,name),times=levels.map((v,n)=>calc(h,clock(l),Math.round(m.window[0]/fd)+n,v,100));
   for(const [i,t]of times.entries()){
    assert.ok(t>=m.window[0]-0.00001&&t<=m.window[1]+.00001);
    if(i)assert.ok(t>=times[i-1]-.00001,name+' reverted at '+i+' '+times);
    assert.ok(side==='A'?t<=m.cut-fd+.00001:t>=m.cut-.00001);
   }
  }
 });
}
test('geometry intensity follows the same physical shot, including partial strength',()=>{
 const h=host('pip'),m=h.meta(),fd=h.e.c.frameDuration;
 const live=get(h,'Dove · 实时');
 function e(name,n){return live.property('ADBE Effect Parade').children.find(x=>x.name===name).property('ADBE Geometry2-000'+n).expression}
 const time=Math.round(m.cut/fd)+2;
 const full=calc(h,e('Dove 开窗',3),time,33.43,100),off=calc(h,e('Dove 开窗',3),time,0,0),part=calc(h,e('Dove 开窗',3),time,16.715,50);
 assert.ok(full>0&&full<100);assert.equal(off,100);assert.ok(Math.abs(part-(off+(full-off)*.25))<1e-6);
 const zoom=calc(h,e('Dove 穿越',3),time-4,1,1);
 assert.ok(zoom>100&&zoom<100.1);
});
test('transparent and masked clips never get force-opaque input policies',()=>{
 for(const f of [d=>d.A.source.mainSource.hasAlpha=true,d=>d.B.source.mainSource.hasAlpha=true,d=>d.B.property('ADBE Mask Parade').addProperty('ADBE Mask Atom')]){
  const h=host('pip',2,f);assert.ok(!h.meta().singleClock);assert.ok(!h.meta().solidPair);
 }
});
test('one new default instance can be resized and refreshed with the same clock mode',()=>{
 const h=host('pip');const a=keys(h);assert.equal(h.meta().singleClock,1);
 assert.equal(h.apply({durationFrames:10}).params.durationFrames,10);
 const c=h.e.refresh(h.layer().id,h.e.c.id);assert.ok(c.ok,c.error);assert.equal(h.meta().singleClock,1);
 assert.deepEqual(a,keys(h));
});
