'use strict';
const test=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const {source,trial,assess,options}=require('./legacy-chart-maskfx.cjs');
function mock(permit=true){
 const PropertyType={PROPERTY:1},PropertyValueType={MASK_INDEX:4};
 function prop(name,type=3){
  return {propertyType:1,propertyValueType:type,matchName:name,value:0,setValue(x){this.value=x;},numKeys:0};
 }
 function group(name,can=()=>true){
  const children=[];
  const obj={matchName:name,get numProperties(){return children.length;},canAddProperty:can,
   property(key){if(typeof key==='number')return children[key-1];return children.find(x=>x.matchName===key)||prop(key);},
   addProperty(key){
    A.ok(can(key));let e;
    if(key==='ADBE Effect Mask')e=prop(key,4);
    else if(key==='ADBE Effect Mask Parade')e=group(key,k=>permit&&k==='ADBE Effect Mask');
    else e=group(key);
    e.remove=()=>children.splice(children.indexOf(e),1);children.push(e);
    e.propertyIndex=children.length;e.enabled=true;e.name=key;
    if(['ADBE Exposure2','ADBE Geometry2'].includes(key))e.addProperty('ADBE Effect Built In Params').addProperty('ADBE Effect Mask Parade');
    return e;
   }};
  return obj;
 }
 const effects=group('ADBE Effect Parade'),masks=group('ADBE Mask Parade');
 const f=effects.addProperty('ADBE Exposure2');f.name='德芙 · 画面 · 脉冲曝光';
 const l={enabled:true,id:1,adjustmentLayer:true,property:k=>k==='ADBE Effect Parade'?effects:masks};
 const x={target:{id:1,type:'gl-signal-drop'},tag:'trial',query:'frame',effect:'crt'};
 const run=vm.runInNewContext('('+trial.toString()+')',{Shape:function(){},PropertyValueType,PropertyType,MaskMode:{NONE:0,ADD:1}});
 function clean(){A.equal(masks.numProperties,0);A.equal(effects.numProperties,1);A.ok(f.enabled);}
 return {effects,masks,l,x,run,clean};
}
test('maskfx only augments the guarded native control operation',()=>{
 for(const op of ['status','create','frame','sample','maskfx','restore']){
  const text=source({op});new vm.Script(text);A.ok(!/[^\x20-\x7e\t\r\n]/.test(text));
  A.equal(text.includes('function trial'),op==='maskfx');
 }
 A.throws(()=>options('other'));
});
test('one sub-effect is bound to a private mask and removed after success, failure and unsupported references',()=>{
 for(const effect of options('maskfx').cases){
  const {x,run,l,clean,masks}=mock();x.effect=effect;
  const r=run(x,l,()=>{A.equal(masks.numProperties,1);return 78;});
  A.ok(r.supported&&r.restored);A.equal(r.result,78);clean();
  x.activeMask=true;
  const active=run(x,l,()=>{A.equal(masks.property(1).maskMode,1);return 79;});
  A.ok(active.activeMask&&active.supported&&active.restored);A.equal(active.result,79);clean();
  A.throws(()=>run(x,l,()=>{throw Error('render failed');}),/render failed/);clean();
  x.target.id=3;A.throws(()=>run(x,l,()=>true));clean();
  const no=mock(false),n=no.run(no.x,no.l,()=>A.fail('unsupported reference should not render'));
  A.ok(!n.supported&&n.restored&&n.reason);no.clean();
 }
});
test('the full-layer witness distinguishes masked adjustment and masked sub-effect',()=>{
 function plate(draw){
  const image={data:Buffer.alloc(384*192*4),channels:4,depth:8,width:384,height:192};
  for(let y=0;y<192;y++)for(let x=0;x<384;x++){
   const k=4*(384*y+x);image.data[k]=draw(x,y);image.data[k+3]=255;
  }
  return image;
 }
 const bright=Math.round(100*2**.25),dim=Math.round(100*2**(-.5));
 const raw=plate(()=>100),crt=plate((x,y)=>y%4===0?dim:bright);
 A.deepEqual(assess(raw,crt,'crt','opaque').flags,[]);
 A.ok(assess(raw,plate((x,y)=>y%4===0?dim:100),'crt','opaque').flags.length);
 const upper=plate((x,y)=>x===95+(y===40?16:0)?240:bright);
 A.deepEqual(assess(raw,upper,'upper','opaque').flags,[]);
 A.ok(assess(raw,upper,'lower','opaque').flags.length);
});
