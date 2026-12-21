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
 const call=(verb,p={})=>e.dispatch(verb,{compId:e.c.id,targetId:layer().id,...p});
 const read=()=>ok(call('read')),patch=(params,expected=read().sig)=>call('update',{params,expectSig:expected});
 const apply=(params)=>ok(patch(params));
 return {e,item,meta,layer,read,patch,apply};
}

function scene(id,direct=false){
 const h=host(id,id==='bright'?2:1,{directLight:direct});
 h.apply(id==='bright'?{reflection:1,inLight:65,outLight:0,bloom:15,edgeGlow:28}:{highlightSafe:1,bloom:30});
 if(direct)assert.equal(h.meta().directLight,true);
 return h;
}
function props(h) {
 const out=h.item('output'),fx=(name,id)=>out.layer(name).property('ADBE Effect Parade').property(id);
 const opacity=name=>out.layer(name).property('ADBE Transform Group').property('ADBE Opacity');
 const ctl=x=>fx('Dove Control',x).property(1);
 return {out,progress:ctl('P'),master:ctl('M'),bloom:fx('Dove · 后期','Dove 柔光').property('ADBE Glo2-0004'),
         flash:opacity('Dove · 闪白'),...h.meta().directLight?{}:{inLight:opacity('B · 定格'),outLight:opacity('A · 定格'),edgeGlow:opacity('Dove · 发光')}};
}
for(const [id,field,direct] of [
 ['bright','master'],['bright','edgeGlow'],['bright','inLight'],['bright','outLight'],['bright','bloom'],
 ['flash','master'],['flash','flash'],['flash','bloom'],['flash','flash',true],['flash','bloom',true],['flash','master',true]
]){
 test(id+' / '+field+(direct?' direct':'')+' adjusts this field alone and preserves the other expressions',()=>{
  const h=scene(id,direct),p=props(h),was=h.read(),other=scene(id,direct),ref=props(other);
  const manual='0.321;',original=p.progress.expression;p.progress.expression=manual;
  const access=p.out.layer;let count=0;
  p.out.layer=function(...args){count++;return access.apply(this,args)};
  const after=h.apply({[field]:53});
  assert.equal(p.progress.expression,manual,'unrelated expression overwritten');
  assert.ok(count < 160,'unnecessary layer visits '+count);
  assert.equal(after.params[field],53);assert.notEqual(after.sig,was.sig);
  assert.deepEqual(after,h.read());
  assert.deepEqual(after.params,{...was.params,[field]:53});
  const stale=h.patch({[field]:19},was.sig);
  assert.equal(stale.code,'TARGET_CHANGED');assert.deepEqual(h.read(),after);
  p.progress.expression=original;
  for(const n of [53,0,100,4,0,1,89,was.params[field]]){
   if(n!==53)h.apply({[field]:n});
   other.apply({...other.read().params,[field]:n});
   const a=h.read(),b=other.read();assert.deepEqual(a.params,b.params);
   for(const key of ['master','flash','bloom','inLight','outLight','edgeGlow']){
    if(!p[key])continue;
    assert.equal(p[key].expression,ref[key].expression,key+' / '+n);
    if(key==='master')for(let j=1;j<=p[key].numKeys;j++){
      assert.equal(p[key].keyTime(j),ref[key].keyTime(j));
      assert.equal(p[key].keyValue(j),ref[key].keyValue(j));
    }
   }
   for(const k of ['Dove · 闪白','Dove · 后期',...direct?[]:['Dove · 发光']]){
    assert.equal(p.out.layer(k).enabled,ref.out.layer(k).enabled,k);
   }
  }
 });
}
test('a failed expression write restores switches, control, metadata and signature',()=>{
 const h=scene('flash',true),p=props(h);
 h.apply({flash:0});const before=h.read(),previous=p.flash.expression;
 const was=p.out.layer('Dove · 闪白').enabled;
 Object.defineProperty(p.flash,'expressionError',{configurable:true,get(){return this.expression===previous?'':'probe'}});
 const bad=h.patch({flash:60});assert.equal(bad.ok,false);
 assert.equal(p.flash.expression,previous);
 assert.equal(p.out.layer('Dove · 闪白').enabled,was);
 assert.deepEqual(before,h.read());
});
test('older response, complex edits and curve state retain the existing writer',()=>{
 const h=scene('bright'),p=props(h),manual='0.432;';
 p.progress.expression=manual;
 h.apply({master:70,bloom:12});assert.notEqual(p.progress.expression,manual);
 const m=h.meta();m.lightResponse=1;h.e.g.DoveBridge.save(h.layer(),m);
 p.progress.expression=manual;h.apply({bloom:42});assert.notEqual(p.progress.expression,manual);
});
