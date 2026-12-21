'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {edit}=require('./host-harness.cjs'),M=require('../Dove/js/cam-math.js');
function example(change=()=>{},edge=2,after=()=>{}){
 const e=edit();e.context.AutoOrientType={NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};e.load('camera.jsx');const h=e.g.DoveCamera,b=e.B; e.c.time=2;
 e.c.width=640;e.c.height=360;
 Object.assign(b.source,{width:960,height:540,hasVideo:true,pixelAspect:1});b.source.mainSource.hasAlpha=false;
 const tr=b.property("ADBE Transform Group");
 for(let [k,v] of [['Anchor Point',[480,270]],['Position',[320,180]],['Scale',[100,100]],['Opacity',100],['Rotate Z',0]]) tr.property('ADBE '+k).setValue(v);
 if(e.context.BlendingMode)b.blendingMode=e.context.BlendingMode.NORMAL;
 change(e,b,tr);
 const job=h.prepare(e.c,b,{edge,split:0,layers:0,blur:0});
 after(e,b,tr,e.project.itemByID(job.assets.plate).layer(1));
 const added=h.build(e.c,job.id,{type:'pull',preset:'pull',name:'test',params:{amount:55,hold:1}},12);
 const host=added.rig,meta=()=>h.metadata(host),it=n=>e.project.itemByID(meta().assets[n]);
 return {e,h,host,b,meta,it,changeEdge:edge=>h.update(host,{...meta().params,edge})};
}
const position=l=>Array.from(l.property('ADBE Transform Group').property('ADBE Position').value);
test('sensor extension stays centred, integral and bounded even on rotated-aspect portrait compositions',()=>{
 const size=(p,s=[100,100])=>M.plateBounds(640,360,960,540,[480,270],p,s);
 a.deepEqual(size([320,180]),{width:960,height:540,dx:160,dy:90});
 a.deepEqual(size([290.45,238.5]),{width:900,height:422,dx:130,dy:31});
 a.deepEqual(size([160,180]),{width:640,height:540,dx:0,dy:90});
 a.deepEqual(size([320,180],[75,75]),{width:720,height:404,dx:40,dy:22});
 a.equal(size([159.9,180]),null);a.equal(size([NaN,180]),null);a.equal(size([320,180],[-100,100]),null);
 a.deepEqual(M.plateBounds(1081,1921,2160,3840,[1080,1920],[540.5,960.5],[100,100]),{width:1621,height:2881,dx:270,dy:480});
 a.equal(M.plateBounds(16384,8192,17000,8500,[8500,4250],[8192,4096],[100,100]),null);
});
test('the centre, masks and camera keep the shot aperture, the new flat card is translated at source resolution',()=>{
 const {e,h,host,b,meta,it,changeEdge}=example(),gate=it('gate'),scene=it('scene');
 a.deepEqual([gate.width,gate.height,scene.width,scene.height,it('plate').width,it('plate').height],[960,540,640,360,640,360]);
 const outside=scene._layers.find(l=>l.source===gate),inside=scene._layers.find(l=>l.name==='背景');
 a.deepEqual(position(b),[320,180]);a.deepEqual(position(it('plate').layer(1)),[320,180]);a.deepEqual(position(gate.layer(1)),[480,270]);
 a.deepEqual(position(outside),[320,180,0]);a.deepEqual(Array.from(outside.property('ADBE Transform Group').property('ADBE Anchor Point').value),[480,270,0]);
 a.equal(gate.layer(1).startTime,b.startTime);a.equal(gate.layer(1).audioEnabled,false);
 a.equal(h.info(host).rig.gate.width,960);
 const count=e.items.length,center=e.g.DoveBridge.tools.named(inside,'Dove 补边');
 for(const n of [0,1,2,1,0,2]){
   changeEdge(n);a.equal(meta().params.edge,n);a.equal(outside.enabled,n===2);a.equal(inside.enabled,n!==2);
   a.equal(center.enabled,n!==1);a.equal(e.items.length,count);
 }
 h.remove(host);a(!e.items.includes(gate));a(e.items.includes(b.source));a.deepEqual(position(b),[320,180]);
});
test('camera waits refuse a change of the original framing or a changed plate, even when the guard width is unchanged',()=>{
 for(const patch of [
  (_,b,tr)=>tr.property('ADBE Anchor Point').setValue([480.0000001,270]),
  (_,b,tr)=>tr.property('ADBE Position').setValue([321,180]),
  (_,b,tr)=>tr.property('ADBE Scale').setValue([101,100]),
  (_,b,tr)=>tr.property('ADBE Position').setValueAtTime(2,[320,180]),
  (_,b)=>b.parent={id:22},(_,b)=>b.hasTrackMatte=true,(_,b)=>b.source.width=964,
  (_,b)=>b.property('ADBE Effect Parade').addProperty('ADBE Gaussian Blur 2'),
  (_,b,tr,plate)=>plate.property('ADBE Transform Group').property('ADBE Scale').setValue([101,101])
 ]) a.throws(()=>example(undefined,2,patch),{code:'SOURCE_CHANGED'},String(patch));
});
test('a disqualified original cannot borrow permission from a normalised duplicate',()=>{
 const t=example((_,b)=>b.hasTrackMatte=true,2,(_,b,tr,plate)=>{plate.hasTrackMatte=false;});
 a.equal(t.meta().assets.gate,undefined);a.equal(t.meta().params.edge,0);
});
test('explicit mirror or crop keeps the old graph and is never silently converted',()=>{
 for(const n of [0,1]){const t=example(undefined,n);a.equal(t.meta().assets.gate,undefined);a.equal(t.meta().params.edge,n);}
});
test('unsafe or unavailable original pixels fall back to mirror with no second background',()=>{
 for(const patch of [
  (_,b)=>b.source.mainSource.hasAlpha=true,(_,b)=>b.source.hasVideo=false,(_,b)=>b.source.useProxy=true,
  (_,b)=>b.source.pixelAspect=1.2,(_,b)=>b.source.footageMissing=true,(_,b)=>b.source.width=638,
  (_,b,tr)=>tr.property('ADBE Rotate Z').setValue(10),(_,b,tr)=>tr.property('ADBE Opacity').setValue(65),
  (_,b,tr)=>tr.property('ADBE Position').setValueAtTime(2,[335,188]),
  (_,b,tr)=>tr.property('ADBE Position').expression='[300,200]',
  (_,b)=>b.property('ADBE Effect Parade').addProperty('ADBE Gaussian Blur 2')
 ]){const t=example(patch);a.equal(t.meta().assets.gate,undefined,String(patch));a.equal(t.meta().params.edge,0);}
});
test('a renamed or damaged wide card is rejected and an edit rolls back before disabling the active picture',()=>{
 const t=example(),gate=t.it('gate'),scene=t.it('scene'),card=scene._layers.find(l=>l.source===gate);
 const before=t.host.comment;gate.width=962;
 a.throws(()=>t.changeEdge(0),{code:'CAMERA_GATE_MISSING'});
 a.equal(t.host.comment,before);a.equal(card.enabled,true);a.equal(scene._layers.find(l=>l.name==='背景').enabled,false);
});
