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



test('two new instances have identical strips regardless of wall time',()=>{
 const first=host('slices'),second=host('slices');
 assert.equal(first.meta().assets.slices.seed,0x444f5645);
 assert.equal(first.meta().assets.slices.seed,second.meta().assets.slices.seed);
 const seed=first.meta().assets.slices.seed;
 const q=first.e.refresh(first.layer().id,first.e.c.id);assert.ok(q.ok,q.error);
 assert.equal(first.meta().assets.slices.seed,seed);
});
test('a saved layout survives refresh even when fragment count was adjusted',()=>{
 const h=host('slices'),m=h.meta();m.assets.slices.seed=56789;h.e.g.DoveBridge.save(h.layer(),m);
 const q=h.e.refresh(h.layer().id,h.e.c.id);assert.ok(q.ok,q.error);
 assert.equal(h.meta().assets.slices.seed,56789);
});
