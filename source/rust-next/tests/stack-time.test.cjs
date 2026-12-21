'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {edit}=require('./host-harness.cjs');
const effects={flash:['Dove 提亮','ADBE Exposure2',['0008','0009','0013','0014','0018','0019']],leak:['Dove 漏光','ADBE Ramp',['0001','0003']],glow:['Dove 柔光','ADBE Glo2',['0004']],slices:['Dove 切片','ADBE Offset',['0001']],blur:['Dove 柔焦','ADBE Gaussian Blur 2',['0001']]};
function stack(fx) {
 const h=edit();h.c.time=1;
 const op=(cmd,x={})=>h.dispatch(cmd,{compId:h.c.id,atCti:true,...x});
 const create=op('stack',{fx,expect:{time:1},frames:12,params:{amount:65},scope:'full'});
 assert.ok(create.ok,create.error);
 const l=h.c.layer(1);assert.equal(l.id,create.data.targetId);
 const [name,base,fields]=effects[fx],effect=l.property('ADBE Effect Parade').property(name);
 const target=fields.map(k=>effect.property(base+'-'+k));
 const opacity=l.property('ADBE Transform Group').property('ADBE Opacity');
 if(fx==='leak')target.push(opacity);
 const meta=()=>h.g.DoveStack.metadata(l);
 const read=()=>op('read',{targetId:l.id}).data;
 const update=params=>op('update',{targetId:l.id,params,expectSig:read().sig});
 const old=(grid=false)=>{
   const m=meta();delete m.peakMode;m.created='2.8.5';
   l.comment=h.g.DoveStack.mark+JSON.stringify(m);
   if(!grid)for(let p of target){
    const code=p.expression.replace(/,n=Math\.max\(2,Math\.round\(len\/fd\)\),pk=.*?\/n,s=/,',pk=0.5,s=');
    assert.notEqual(code,p.expression);p.expression=code;
   }
 };
 return {h,l,meta,old,effect,read,target,opacity,update};
}

for(const fx of Object.keys(effects)){
 test(fx+' | reopening a V1 layer and editing amount must preserve its authored subframe peak',()=>{
   const t=stack(fx);t.old();const before=t.read(),auto=t.target.map(p=>p.expression);
   for(const amount of [16,83,65]){
    const r=t.update({...before.params,amount});
    assert.ok(r.ok,r.error);assert.equal(r.data.params.amount,amount);
    assert.equal(t.meta().peakMode,'continuous');
    for(const p of t.target)assert.match(p.expression,/,pk=0\.5,s=/);
   }
   assert.deepEqual(t.read().params,before.params);
   assert.deepEqual(t.target.map(p=>p.expression),auto);
 });
 test(fx+' | a later grid edit on an old layer and a brand new layer both remain on frame',()=>{
   for(const older of [true,false]){
    const t=stack(fx);if(older)t.old(true);const b=t.read(),keys=t.target.map(p=>p.expression);
    const r=t.update({amount:4});assert.equal(r.ok,true,r.error);
    assert.deepEqual(r.data.params,{...b.params,amount:4});assert.equal(t.meta().peakMode,'grid');
    assert.equal(t.update({amount:b.params.amount}).ok,true);assert.deepEqual(t.target.map(p=>p.expression),keys);
   }
 });
 test(fx+' | an unrelated edit leaves the custom curve and layer settings untouched',()=>{
   const key={flash:'veil',leak:'color',glow:'radius',slices:'count',blur:'style'}[fx];
   const t=stack(fx);t.old();const prior=t.read();const code='41.33;';
   const manual=fx==='leak'?t.opacity:t.target[0];manual.expression=code;
   const other=t.l.blendingMode='artist';
   const r=t.update({[key]:key==='color'?[0.32,0.84,0.15,1]:key==='style'?2:key==='count'?17:69});
   assert.equal(r.ok,true,r.error);
   assert.equal(manual.expression,code);
   assert.equal(t.l.blendingMode,other);
   assert.equal(t.read().params.amount,prior.params.amount);
   const before=t.l.comment,stamp=t.l.inPoint,post=t.l.outPoint;
   const bad=t.update({amount:43,durationFrames:8,peak:37});
   assert.equal(bad.ok,false);assert.equal(bad.code,'CUSTOM_CURVE');
   assert.equal(manual.expression,code);assert.equal(t.l.comment,before);
   assert.equal(t.l.inPoint,stamp);assert.equal(t.l.outPoint,post);
 });
}
test('a partial update must respect a trimmed 9-frame layer and preserve its other controls',()=>{
 const t=stack('glow');t.old();const fd=t.h.c.frameDuration;
 t.l.outPoint=t.l.inPoint+9*fd;
 const q=t.read();assert.equal(q.params.durationFrames,9);
 const r=t.update({threshold:7});assert.ok(r.ok,r.error);
 assert.deepEqual(r.data.params,{...q.params,threshold:7});
});
test('preserve masks when the user changes only the displacement of sliced bands',()=>{
 const t=stack('slices');t.old();
 const parade=t.l.property('ADBE Mask Parade'),mask=parade.property(1);
 assert.ok(mask);const r=t.update({shift:65});assert.equal(r.ok,true,r.error);
 assert.equal(mask===parade.property(1),true);
});
test('legacy duration and peak edits keep the composition anchor and continuous envelope',()=>{
 const t=stack('blur');t.old();
 const r=t.update({durationFrames:20,peak:72});assert.equal(r.ok,true,r.error);
 assert.equal(r.data.cut,1);assert.match(t.target[0].expression,/,pk=0\.72,s=/);
 const reset=t.update({durationFrames:12,peak:50});assert.equal(reset.ok,true,reset.error);
 assert.equal(reset.data.cut,1);assert.match(t.target[0].expression,/,pk=0\.5,s=/);
});

test('refuse to replace a hand-reshaped slice and leave duration intact',()=>{
 const t=stack('slices'),mask=t.l.property('ADBE Mask Parade').property(1);
 const prop=mask.property('ADBE Mask Shape'),shape=prop.value;
 shape.vertices[0][0]+=9;prop.setValue(shape);
 const was=t.l.comment,ip=t.l.inPoint;
 const r=t.update({count:18,durationFrames:16});assert.equal(r.ok,false);
 assert.equal(r.code,'CUSTOM_CURVE');assert.equal(t.l.comment,was);
 assert.equal(t.l.inPoint,ip);assert.equal(t.l.property('ADBE Mask Parade').property(1)===mask,true);
});
test('do not consume user masks that happen to share a prefix',()=>{
 const t=stack('slices'),m=t.l.property('ADBE Mask Parade');
 const user=m.addProperty('ADBE Mask Atom');user.name='Dove 切片 自画';
 const r=t.update({count:23});assert.ok(r.ok,r.error);assert.equal(m.property(user.name)===user,true);
});
test('an update that conflicts with a targeted expression does not change the adjacent channel or placement',()=>{
 const t=stack('flash');t.old();const p=t.target.at(-1);p.expression='97;';
 const values=t.target.map(p=>p.expression),old=t.l.comment,ip=t.l.inPoint;
 const bad=t.update({amount:43,durationFrames:14});assert.equal(bad.code,'CUSTOM_CURVE');
 assert.deepEqual(t.target.map(p=>p.expression),values);assert.equal(t.l.inPoint,ip);assert.equal(t.l.comment,old);
});
test('a managed rejection rolls back earlier channels and layer timing',()=>{
 const t=stack('flash'),p=t.target[4],prev=p.expression;
 Object.defineProperty(p,'expressionError',{configurable:true,get(){return this.expression===prev?'':'fixture failure'}});
 const codes=t.target.map(p=>p.expression),mark=t.l.comment,start=t.l.inPoint,end=t.l.outPoint;
 const r=t.update({amount:44,durationFrames:15});assert.equal(r.ok,false);
 assert.equal(t.l.inPoint,start);assert.equal(t.l.outPoint,end);assert.equal(t.l.comment,mark);
 assert.deepEqual(t.target.map(p=>p.expression),codes);
});
test('unmanaged static values are left alone and do not get replaced without an explicit resolution',()=>{
 const t=stack('glow'),prop=t.effect.property('ADBE Glo2-0003');prop.setValue(99);
 assert.equal(t.update({threshold:23}).ok,true);assert.equal(prop.value,99);
 const bad=t.update({radius:14});assert.equal(bad.code,'CUSTOM_CURVE');assert.equal(prop.value,99);
});


// AE's ExtendScript associates chained conditional operators differently to V8.
// This is an explicit parser regression guard in addition to the native tests.
test('the stack peak detector contains no ambiguous chained conditional expression',()=>{
 const fs=require('node:fs'),path=require('node:path'),src=fs.readFileSync(path.join(__dirname,'../Dove/jsx/stack.jsx'),'utf8');
 const s=src.slice(src.indexOf('function currentMode('),src.indexOf('function changedSteps('));
 assert.ok(s.includes('code === s.code'));assert.doesNotMatch(s,/\?\s*['"]grid['"]\s*:\s*code\s*===/);
});


test('a new Gaussian overlay uses one mirrored margin under the blur, never a forced alpha',()=>{
 const t=stack('blur'),list=t.l.property('ADBE Effect Parade');
 const tile=list.property(1),blur=list.property(2);
 assert.equal(list.numProperties,2);assert.equal(tile.matchName,'ADBE Tile');assert.equal(blur.matchName,'ADBE Gaussian Blur 2');
 assert.equal(tile.property('ADBE Tile-0006').value,1);
 const c=t.h.c,s=0.025*Math.max(c.width,c.height);
 for(const [k,d] of [['0004',c.width],['0005',c.height]])assert.ok(((tile.property('ADBE Tile-'+k).value-100)*d/200)>s);
 assert.equal(blur.property('ADBE Gaussian Blur 2-0003').value,0);
 for(const amount of [0,9,93,100,65]){const v=t.update({amount});assert.equal(v.ok,true,v.error);assert.equal(t.meta().params.amount,amount);}
 assert.equal(list.numProperties,2);assert.equal(tile.property('ADBE Tile-0006').value,1);
});
test('legacy blur and a hand-edited margin keep their actual edge policy through a strength edit',()=>{
 for(const legacy of [true,false]){
  const t=stack('blur'),list=t.l.property('ADBE Effect Parade');
  assert.equal(list.numProperties,2);const tile=list.property(1);
  if(legacy){tile.remove();list.property(1).property('ADBE Gaussian Blur 2-0003').setValue(1);t.old();}
  else tile.property('ADBE Tile-0004').setValue(145);
  const reply=t.update({amount:56,style:1});assert.equal(reply.ok,true,reply.error);
  assert.equal(list.numProperties,legacy?1:2);
  if(!legacy)assert.equal(list.property(1).property('ADBE Tile-0004').value,145);
  assert.equal(list.property(legacy?1:2).property('ADBE Gaussian Blur 2-0003').value,legacy?1:0);
 }
});
