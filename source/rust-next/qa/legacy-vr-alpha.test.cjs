'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const a=require('node:assert/strict'),test=require('node:test');
const {init}=require('../inventory/motion-harness.cjs');
const source=fs.readFileSync(path.join(__dirname,'..','inventory','vr-alpha.jsx'),'utf8');
const effect='Mettle SkyBox Chromatic Aberrat';
function rig(options={}){
 const h=init();vm.runInContext(source,h.context);
 const {g,c}=h,T=g.DoveBridge.tools,A=g.DoveVrAlpha;
 const add=(name,vr)=>{
  const layer=c.layers.addSolid([1,1,1],name,c.width,c.height,1,c.duration);
  layer.adjustmentLayer=true;T.fx(layer,'ADBE Tint','unrelated prior');
  if(vr&&!options.gpuAbsent)T.fx(layer,effect,vr);
  T.fx(layer,'ADBE Glo2','unrelated later');return layer;
 };
 const L=add('Dove · 实时',options.dormant?'':'Dove 色彩分离'),P=add('Dove · 后期','Dove 边缘色散');
 const m={assets:{output:c.id},solidPair:options.solid};
 A.init(m,L,P,options.previous);
 return {A,T,c,L,P,m,gate:l=>T.named(l,l.name===L.name?'Dove Live Source Alpha':'Dove Lens Source Alpha')};
}
function conflict(fn){a.throws(fn,e=>e?.code==='OWNERSHIP_CONFLICT');}
const field=(f,i)=>f.property('ADBE Set Channels-000'+i);
test('new translucent graphs preserve their own input alpha, only directly after each VR effect',()=>{
 const {A,m,L,P,c,gate}=rig();
 for(const [role,l] of [['side',L],['post',P]]){
  const fx=l.property('ADBE Effect Parade'),f=gate(l);
  a.equal(fx.numProperties,4);a.equal(fx.property(2).matchName,effect);
  a.equal(f.propertyIndex,3);a.equal(f.matchName,'ADBE Set Channels');a.equal(f.enabled,false);
  a.equal(fx.property(4).name,'unrelated later');
  a.deepEqual(Array.from({length:9},(_,i)=>field(f,i+1).value),[0,1,0,2,0,3,l.index,4,0]);
  A.sync(m,l,role,true,{});a.equal(f.enabled,true);
  A.sync(m,l,role,false,{});a.equal(f.enabled,false);
 }
 A.guard(m,c,false);
});
test('opaque pairs, absent VR and old instances incur no extra effects',()=>{
 for(const options of [{previous:{}},{solid:1},{gpuAbsent:true}]){
  const {A,m,L,P,c,gate}=rig(options);
  A.guard(m,c,false);A.sync(m,L,'side',true,{});A.sync(m,P,'post',true,{});
  a.equal(!!gate(L),false);a.equal(!!gate(P),false);
 }
});
test('a new dormant side can wake on a private graph but a live transaction cannot alter the stack',()=>{
 const {A,T,L,gate,m}=rig({dormant:true});
 a.equal(!!gate(L),false);
 T.fx(L,effect,'Dove 色彩分离');
 T.journal.begin();conflict(()=>A.attach(m,L,'side'));T.journal.end();
 A.attach(m,L,'side');a.equal(gate(L).enabled,false);conflict(()=>A.attach(m,L,'side'));
});
test('rollback restores the enabled state and metadata together and idempotent writes are empty',()=>{
 const {A,T,m,L,c,gate}=rig();
 T.journal.begin();A.sync(m,L,'side',false,{});a.equal(T.journal.mark(),0);
 A.sync(m,L,'side',true,{});a.equal(gate(L).enabled,true);a.equal(m.vrAlpha.side.on,1);
 a.equal(T.journal.rollback().failed,0);
 a.equal(gate(L).enabled,false);a.equal(m.vrAlpha.side.on,0);A.guard(m,c,false);
});
test('side deformations and softening retain their own alpha instead of replacing it with the original source',()=>{
 const {A,m,L,gate}=rig();
 for(const name of ['flow','wriggle','sliceShift','blur','silkStrength']){
  A.sync(m,L,'side',true,{});a.equal(gate(L).enabled,true);
  A.sync(m,L,'side',true,{[name]:23});a.equal(gate(L).enabled,false);
 }
});
test('hand edits, keyframes, expressions, mismatched source, renamed or moved effects cause a readable conflict',()=>{
 for(const mutate of [
  (f)=>field(f,7).setValue(99),(f)=>field(f,1).setValue(4),(f)=>field(f,8).setValue(1),
  (f)=>{field(f,7).expression='value';},(f)=>field(f,8).setValueAtTime(0,4),
  (f)=>{f.enabled=true;},(f)=>{f.name+=' extra';},(f)=>f.moveTo(1),(f)=>f.remove(),
  (f,{L})=>{L.comment='personal';},(f,{L})=>{L.locked=true;},
  (f,{L,P})=>L.replaceSource(P.source,false),(f,{L,T})=>T.fx(L,f.matchName,f.name)
 ]){
  const r=rig();mutate(r.gate(r.L),r);
  conflict(()=>r.A.guard(r.m,r.c,false));conflict(()=>r.A.sync(r.m,r.L,'side',true,{}));
 }
});
test('a copied graph rebinds only verified matching slots and the old metadata remains unchanged on success or failure',()=>{
 const {A,c,m,L}=rig();A.sync(m,L,'side',true,{});
 const old=JSON.stringify(m),copy=c.duplicate(),next={...m,assets:{output:copy.id}};
 A.guard(next,copy,true);A.guard(next,copy,false);a.equal(JSON.stringify(m),old);
 a.notEqual(next.vrAlpha.side.layer,L.id);
 a.equal(next.vrAlpha.side.out,copy.id);
 const broken=c.duplicate();broken.layer(L.index).comment='user';
 conflict(()=>A.guard({...m,assets:{output:broken.id}},broken,true));
 a.equal(JSON.stringify(m),old);A.guard(m,c,false);
});
