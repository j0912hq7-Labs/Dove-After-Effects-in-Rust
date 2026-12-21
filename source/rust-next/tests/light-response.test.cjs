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

function response(h){
 const layer=n=>h.item('output').layer('Dove · '+n);
 const bloom=()=>layer('后期').property('ADBE Effect Parade').property('Dove 柔光');
 const value=(property,m=100)=>vm.runInNewContext(property.expression,{thisComp:{layer:()=>({effect:name=>()=>name==='M'?m:.5})}});
 return {b:()=>bloom().enabled?value(bloom().property('ADBE Glo2-0004')):0,
         e:(m)=>layer('发光').enabled?value(layer('发光').property('ADBE Transform Group').property('ADBE Opacity'),m):0};
}
test('new reflection has a distinct peak opacity for every detent, including 83 through 100',()=>{
 const h=host('bright'),r=response(h);
 const before=h.meta().uid;let last=-1;
 for(let n=0;n<=100;n++){
  h.update({edgeGlow:n});const v=r.e();
  assert.equal(h.meta().params.edgeGlow,n);assert.equal(h.meta().uid,before);
  assert.ok(v>last&&v<=100,'opacity '+n+' = '+v);assert.equal(v,n);last=v;
 }
 assert.equal(r.e(0),0);assert.equal(r.e(25),25);
 h.update({edgeGlow:0});assert.equal(r.e(),0);
});
test('bloom begins at zero without a pedestal, increases all the way and preserves the maximum',()=>{
 const h=host('flash',1),r=response(h);let last=0;
 for(let n=0;n<=100;n++){
   h.update({bloom:n});const v=r.b();
   if(n===0)assert.equal(v,0);
   else assert.ok(v>last&&v-last<.011,'step '+n+' = '+(v-last));
   assert.equal(h.meta().params.bloom,n);last=v;
 }
 assert.ok(Math.abs(last-.63)<.00001);
 h.update({bloom:1});assert.ok(r.b()>0&&r.b()<.004);
 h.update({bloom:0});assert.equal(r.b(),0);
});
test('a previously saved build keeps both old gain laws on edit and explicit refresh',()=>{
 const h=host('bright');const r=response(h),m=h.meta();
 delete m.lightResponse;h.e.g.DoveBridge.save(h.layer(),m);
 function check(){h.update({edgeGlow:30});assert.equal(r.e(),36);h.update({bloom:1,edgeGlow:86});assert.equal(h.meta().lightResponse,undefined);assert.equal(r.e(),100);assert.ok(Math.abs(r.b()-.0855)<1e-6)}
 check();h.refresh();check();
});
test('a new card retains its gain law on explicit refresh and replacement controls',()=>{
 const h=host('bright'),r=response(h);h.update({bloom:1,edgeGlow:86});
 assert.equal(h.meta().lightResponse,2);const y=r.b();assert.ok(y>.005&&y<.0062);
 h.refresh();assert.equal(h.meta().lightResponse,2);assert.equal(r.b(),y);assert.equal(r.e(),86);
 h.update({master:76});assert.equal(r.b(),y);assert.equal(r.e(),86);
});

test('an earlier smooth ramp on a reloaded card survives update and refresh',()=>{
 const h=host('bright'),m=h.meta(),r=response(h);
 m.lightResponse=1;h.e.g.DoveBridge.save(h.layer(),m);
 h.update({edgeGlow:30,bloom:1});
 const before=r.b();assert.ok(before>0&&before<.004);assert.equal(r.e(),30);
 h.refresh();assert.equal(h.meta().lightResponse,1);assert.equal(r.b(),before);assert.equal(r.e(),30);
});
