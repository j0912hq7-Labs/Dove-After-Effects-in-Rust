'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs');
const file=path.resolve(__dirname,'../Dove/js/presets.js'),win={};
vm.runInNewContext(fs.readFileSync(file,'utf8'),{window:win});
function host(id='similar',time=2,extra={}){
 const e=edit();e.c.time=time;
 const ps=win.DovePresets.find(id),req={compId:e.c.id,atCti:true,pair:!!ps.pair,frames:12,expect:{time},params:{...ps.params,shakeOn:0},preset:{id,name:ps.name},...extra};
 const ok=r=>{assert.equal(r.ok,true,r.error||r.code);return r.data;};
 ok(e.card(req));
 const layer=()=>e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer()),item=k=>e.project.itemByID(meta().assets[k]);
 const update=patch=>ok(e.dispatch('update',{targetId:layer().id,compId:e.c.id,params:{...meta().params,...patch}}));
 const range=()=>{
  const lv=item('map').layer('Dove · 塑形').property('ADBE Effect Parade').property('Dove 拉伸');
  return [6,7].map(k=>lv.property('ADBE Easy Levels2-000'+k).value);
 };
 const check=(lo,hi)=>{const r=range();assert.ok(Math.abs(lo-r[0])<1e-7&&Math.abs(hi-r[1])<1e-7,'expected endpoints '+[lo,hi]+' vs '+r);};
 const refresh=()=>ok(e.refresh(layer().id,e.c.id));
 const changeTo=k=>{const c=win.DovePresets.find(k);return ok(e.card({...req,stack:false,frames:null,params:c.params,preset:{id:c.id,name:c.name}}));};
 return {e,check,update,item,meta,layer,range,refresh,changeTo};
}

function observe(h,work){
 const json=h.e.g.DoveJSON,parse=json.parse,counts={long:0,short:0};
 json.parse=function(t){if(t.includes('"kind":"bridge"'))counts.long++;if(t.length<100&&!t.includes('"action":'))counts.short++;return parse(t);};
 try{work(counts)}finally{json.parse=parse}
 return counts;
}
function requests(h){
 const e=h.e,l=h.layer(),call=(verb,p={})=>e.dispatch(verb,{compId:e.c.id,targetId:l.id,...p});
 const read=()=>{let x=call('read');assert.ok(x.ok,x.error);return x.data};
 return {l,read,call};
}
test('two reads parse one complete comment each, selected shares work only inside that request',()=>{
 const h=host('bright'),{l,read,call}=requests(h);
 const x=observe(h,c=>{
  const a=read();assert.equal(c.long,1);const b=read();assert.equal(c.long,2);assert.deepEqual(a,b);
  const pick=call('selected');assert.ok(pick.ok);assert.equal(pick.data.sig,a.sig);
 });
 assert.equal(x.long,3);assert.ok(x.short<=2);
});
test('editing rechecks the saved bytes and gives a writer its own object',()=>{
 const h=host('bright'),{l,read,call}=requests(h),a=read(),before=l.comment;
 let b;
 const cost=observe(h,()=>{
   const r=call('update',{params:{master:62,bloom:15},expectSig:a.sig});
   assert.ok(r.ok,r.error);b=r.data;
 });
 assert.notEqual(l.comment,before);assert.notEqual(a.sig,b.sig);assert.equal(b.params.master,62);
 assert.deepEqual(read(),b);
 assert.ok(cost.long<=3,'full parses '+cost.long);assert.ok(cost.short<=2);
 const s=call('update',{params:{master:32},expectSig:a.sig});
 assert.equal(s.code,'TARGET_CHANGED');assert.deepEqual(read(),b);
});
test('parse cache is scoped, changes and malformed comments take effect, failed reads release the scope',()=>{
 const h=host('bright'),{l,read,call}=requests(h),a=read(),saved=l.comment;
 const bridge=h.e.g.DoveBridge;
 assert.equal(typeof bridge.withViews,'function');
 const consume=()=>{
  let w=bridge.metadata(l);assert.ok(w);w.params.master=3;
  assert.equal(bridge.params(l).master,a.params.master);
  const changed=h.e.g.DoveBridge.metadata(l);changed.params.master=46;bridge.save(l,changed);
  assert.equal(bridge.params(l).master,46);
  l.comment='DOVE_BRIDGE_V1|{';assert.equal(bridge.isBridge(l),false);
  l.comment=saved;assert.equal(bridge.params(l).master,a.params.master);
  throw Error('view probe');
 };
 assert.throws(()=>bridge.withViews(consume),/view probe/);
 assert.deepEqual(read(),a);
 const raw=observe(h,()=>{bridge.isBridge(l);bridge.isBridge(l)});
 assert.equal(raw.long,2);
 l.comment='';assert.equal(call('read').code,'TARGET_GONE');l.comment=saved;assert.deepEqual(read(),a);
});
test('metadata work never shares color or curve arrays with another request',()=>{
 const h=host('flash',1),bridge=h.e.g.DoveBridge,l=h.layer();
 const a=bridge.params(l),b=bridge.params(l);
 for(const key of ['lightColor','bridgeColor','leakColor']){assert.notEqual(a[key],b[key]);const old=b[key][1];a[key][1]=.01;assert.equal(bridge.params(l)[key][1],old)}
 const x=b.curve[1][1];a.curve[1][1]=.02;assert.equal(bridge.params(l).curve[1][1],x);
 const a0=bridge.clean({}),b0=bridge.clean({});a0.lightColor[0]=.2;a0.curve[1][0]=.99;
 assert.deepEqual(bridge.clean({}),b0);
});
test('peak response allocates enough range near black on a new reflective card',()=>{
 const h=host('bright');h.update({bloom:1});const out=h.item('output');
 const mix=out.layer('Dove · 后期').property('ADBE Effect Parade').property('Dove 柔光').property('ADBE Glo2-0004').expression;
 const y=vm.runInNewContext(mix,{thisComp:{layer:()=>({effect:name=>()=>name==='M'?100:.5})}});
 assert.ok(y>.005&&y<.0062,'reflection first detent '+y);
});
