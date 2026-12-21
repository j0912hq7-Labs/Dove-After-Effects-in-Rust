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

const defs=all.filter(k=>!['flash','leak'].includes(k));
for(const name of defs)test(name+' avoids first-step jumps while keeping the full recipe and both trims',()=>{
 const h=host(name),m=h.meta(),fd=h.e.c.frameDuration,orig=keys(h);
 assert.equal(m.singleClock,1);
 for(const side of ['A','B']){
  const req=get(h,'Dove Run '+side),f=m.cut/fd+(side==='A'?-2:0),c=clock(req),time=f*fd;
  const start=calc(h,c,f,0,0),end=calc(h,c,f,100,100);
  assert.ok(Math.abs(start-time)<1e-7&&Math.abs(end-time)>.001);
  const fraction=(v,peak=v)=>(calc(h,c,f,v,peak)-start)/(end-start);
  assert.ok(fraction(1)>0&&fraction(1)<.00035,'first one percent should move the reading head less than 0.035%');
  assert.ok(Math.abs(fraction(50)-.25)<1e-6,'half master, quarter timing offset');
  assert.ok(Math.abs(fraction(1)-.0001)<1e-6,'fine first step');
  assert.ok(Math.abs(fraction(47.537687,100)-.47537687)<1e-6,'preserve full envelope off peak');
  let prev=0;
  for(const v of [1,2,3,5,12,25,50,75,98,99,100]){
    const a=fraction(v);assert.ok(a>prev-1e-7&&a>0&&a<=1.0000001);prev=a;
  }
  assert.ok(Math.abs(fraction(100,0)-1)<1e-6,'manual stronger than planned peak');
 }
 assert.equal(m.fineClock,1);assert.deepEqual(keys(h),orig);
});
for(const name of ['portal','slit','pip'])test(name+' eases small lens moves without weakening matte opacity',()=>{
 const h=host(name),m=h.meta(),fd=h.e.c.frameDuration;
 const layer=get(h,'Dove · 实时');
 function formula(n){return layer.property('ADBE Effect Parade').children.find(x=>x.name===n).property('ADBE Geometry2-0003').expression;}
 const f=m.cut/fd+2, code=formula('Dove 开窗');
 const value=w=>calc(h,code,f,33.43*w/100,w);
 const a0=value(0),a100=value(100),a1=value(1);assert.equal(a0,100);assert.ok(a100>0&&a100<100);
 const ratio=(a1-a0)/(a100-a0);
 assert.ok(Math.abs(ratio-.0001)<1e-6,'quadratic lens travel');
  assert.ok(Math.abs((value(50)-a0)/(a100-a0)-.25)<1e-6);
 assert.equal(calc(h,alpha(get(h,'A · 定格')),f,1,25),25);
 assert.equal(calc(h,alpha(get(h,'B · 开窗')),f,1,25),1);
});
test('refresh keeps the old linear mapping for existing single-clock jobs',()=>{
 const h=host('pip'),before=keys(h),meta=h.meta();
 delete meta.fineClock;h.e.g.DoveBridge.save(h.layer(),meta);
 const out=h.e.refresh(h.layer().id,h.e.c.id);assert.ok(out.ok,out.error);assert.equal(h.meta().fineClock,undefined);assert.equal(h.meta().singleClock,1);
 const f=h.meta().cut/h.e.c.frameDuration,c=clock(get(h,'Dove Run B')),at=v=>calc(h,c,f,v,v);
 assert.ok(Math.abs((at(25)-at(0))/(at(100)-at(0))-.25)<1e-6);
 assert.deepEqual(before,keys(h));
});
test('pre-clock files never opt in on refresh',()=>{
 const h=host('pip'),meta=h.meta();delete meta.fineClock;delete meta.singleClock;h.e.g.DoveBridge.save(h.layer(),meta);
 const out=h.e.refresh(h.layer().id,h.e.c.id);assert.ok(out.ok,out.error);assert.ok(!h.meta().fineClock&&!h.meta().singleClock);
});
test('resizing a new shot and rebuilding retains the new strength interpretation',()=>{
 const h=host('pip');assert.equal(h.apply({durationFrames:10}).params.durationFrames,10);
 const out=h.e.refresh(h.layer().id,h.e.c.id);assert.ok(out.ok,out.error);assert.equal(h.meta().fineClock,1);
});
