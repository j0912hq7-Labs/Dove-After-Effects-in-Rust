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

// 2.8.5 has no intensity slider or standalone similarity control. Its original
// levels come from the import, not from the current AE map sampler.
function old(id,amt=100) {
 const h=host(id),m=h.meta();
 m.build='com.local.dove/2.8.5';delete m.similarityControl;delete m.soloSimilarity;
 delete m.envelope;delete m.keyColorVersion;delete m.params.master;
 if(id==='similar')m.params.mapSimilar=amt;
 if(id==='edges'){m.params.levelsLow=65.5;m.params.levelsHigh=67.8;}
 h.e.g.DoveBridge.save(h.layer(),m);
 const send=(cmd,req={})=>h.e.dispatch(cmd,{compId:h.e.c.id,targetId:h.layer().id,...req});
 const read=()=>send('read').data;
 const run=(req={})=>send('update',{params:{},expectSig:read().sig,...req});
 const ok=(req={})=>{const y=run(req);assert.ok(y.ok,y.error);return y.data};
 const set=patch=>ok({params:patch});
 const mode=similarityMode=>ok({similarityMode});
 return {...h,read,run,ok,set,mode};
}
test('loading and changing an unrelated parameter does not opt an old map into direct mode',()=>{
 const h=old('similar');const before=h.meta();
 assert.equal(h.read().similarityMode,'relative');
 assert.deepEqual(h.meta(),before);h.set({softness:63});h.check(0,1);
 assert.equal(h.meta().similarityControl,undefined);
});
test('enable explicitly, adjust, return to relative, including an old non-default weight',()=>{
 for(const weight of [100,41]){
   const h=old('similar',weight);const x=h.mode('direct');assert.equal(x.params.mapSimilar,100);
   assert.equal(x.similarityMode,'direct');h.check(0,1);
   h.set({mapSimilar:14});h.check(.43,.57);h.set({mapSimilar:86});h.check(.07,.93);
   const y=h.mode('relative');h.check(0,1);assert.equal(y.params.mapSimilar,weight);
   assert.equal(y.similarityMode,'relative');assert.equal(h.meta().similarityControl,undefined);
 }
});
test('explicit control cannot rewrite another card, mixed guide or changed target',()=>{
 const e=old('edges');assert.equal(e.run({similarityMode:'direct'}).ok,false);
 const h=old('similar');let sig=h.read().sig;h.set({mapLuma:10});
 assert.equal(h.run({similarityMode:'direct',expectSig:sig}).code,'TARGET_CHANGED');
 assert.equal(h.read().similarityMode,undefined);
 assert.equal(h.run({similarityMode:'direct'}).ok,false);
 h.set({mapLuma:0});assert.equal(h.read().similarityMode,'relative');
 for(let req of [{similarityMode:'bad'},{similarityMode:'relative'},{similarityMode:'direct',params:{softness:10}},{similarityMode:'direct',expectSig:''}])assert.equal(h.run(req).ok,false);
});
test('return to the original map restores the actual imported stretch after mixed adjustments',()=>{
 const h=old('edges'),first=h.read().params;
 for(const x of [14,86,first.mapEdges]){
   h.set({mapEdges:x});h.set({softness:37});
 }
 let r=h.read().params;
 assert.deepEqual([r.levelsLow,r.levelsHigh,r.softness],[65.5,67.8,37]);
 const fx=h.item('map').layer('Dove · 塑形').property('ADBE Effect Parade').property('Dove 拉伸');
 assert.ok(Math.abs(fx.property('ADBE Easy Levels2-0003').value-.655)<1e-5);
 assert.ok(Math.abs(fx.property('ADBE Easy Levels2-0004').value-.678)<1e-5);
});
test('contrasting map inputs must not use an old range just because one weight returns',()=>{
 const h=old('edges'),base=h.read().params;
 h.set({mapEdges:14});h.set({mapLuma:base.mapLuma===75?50:75});h.set({mapEdges:base.mapEdges});
 const y=h.read().params;
 assert.notDeepEqual([y.levelsLow,y.levelsHigh],[65.5,67.8]);
 h.set({mapLuma:base.mapLuma});
 assert.equal(h.read().params.levelsLow,65.5);
});
test('a direct control never clobbers an artist adjusted output level',()=>{
 const h=old('similar');
 const fx=h.item('map').layer('Dove · 塑形').property('ADBE Effect Parade').property('Dove 拉伸');
 const floor=fx.property('ADBE Easy Levels2-0006');floor.setValue(.11);
 const r=h.run({similarityMode:'direct'});assert.equal(r.ok,false);assert.equal(r.code,'CUSTOM_LEVELS');
 assert.equal(floor.value,.11);assert.equal(h.meta().similarityControl,undefined);
});

async function panelImport(){
 const p=require('./cep-harness.cjs').panel({time:2,live:true,select:null,storage:{'dove.settings.next':JSON.stringify({frames:12,framesAuto:false})},
  reply(cmd,data,host){
   if(cmd!=='build')return;
   const r=host.dispatch(cmd,data);assert.ok(r.ok,r.error);
   const layer=host.transitions()[0],m=host.g.DoveBridge.metadata(layer);
   delete m.similarityControl;delete m.soloSimilarity;delete m.envelope;m.build='com.local.dove/2.8.5';delete m.params.master;
   host.g.DoveBridge.save(layer,m);
   const fresh=host.dispatch('read',{compId:host.c.id,targetId:layer.id});
   return {...r.data,...fresh.data};
  }
 });
 await p.settle();p.card('similar').click();await p.settle();await p.settle();
 const find=(key,v,n=p.document.getElementById('groups'))=>n.attributes[key]===v?n:n.children.map(c=>find(key,v,c)).find(Boolean);
 const action=m=>find('data-similarity',m);
 const row=()=>find('data-param','mapSimilar');
 const current=()=>p.host.g.DoveBridge.metadata(p.host.transitions()[0]);
 return {p,find,action,row,current};
}
test('CEP hides the ineffective solo weight until a deliberate opt-in, then commits a delta',async()=>{
 const {p,action,row,current}=await panelImport();
 assert.ok(row());assert.equal(row().children[2].disabled,true);
 const button=action('direct');assert.ok(button);button.click();button.click();
 await p.settle();await p.settle();
 assert.equal(current().similarityControl,1);
 assert.equal(row().children[2].disabled,false);
 let delta=row().children[2];delta.value=35;delta.emit('input');delta.emit('change');await p.settle();
 const writes=p.calls.filter(x=>x.action==='update');
 assert.equal(writes.filter(x=>x.payload.similarityMode==='direct').length,1);
 assert.equal(current().params.mapSimilar,35);
 assert.deepEqual(Object.keys(writes.at(-1).payload.params),['mapSimilar']);
 action('relative').click();await p.settle();
 assert.equal(current().similarityControl,undefined);assert.equal(current().params.mapSimilar,100);
 assert.equal(row().children[2].disabled,true);
});
test('a detached control cannot update a layer whose signature changed',async()=>{
 const {p,action,current}=await panelImport();const b=action('direct');
 p.host.transitions()[0].name+=' edit';
 b.click();await p.settle();await p.settle();
 assert.equal(current().similarityControl,undefined);
 assert.equal(p.calls.filter(x=>x.action==='update'&&x.payload.similarityMode).length,1);
});

test('refresh preserves the option to return to the old weight',()=>{
 const h=old('similar',57);h.mode('direct');h.set({mapSimilar:38});h.refresh();
 assert.equal(h.read().similarityMode,'direct');h.check(.31,.69);
 const x=h.mode('relative');assert.equal(x.params.mapSimilar,57);h.check(0,1);
});
