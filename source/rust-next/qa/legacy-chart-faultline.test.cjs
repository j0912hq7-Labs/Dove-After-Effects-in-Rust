'use strict';
const A=require('node:assert/strict'),{test}=require('node:test'),vm=require('node:vm');
const {options}=require('./legacy-chart.cjs'),{alternatives,trial,source}=require('./legacy-chart-faultline.cjs');
function sample(type){
 const list=[];
 const layer={id:54,index:1,enabled:true,preserveTransparency:false,adjustmentLayer:true,comment:'private',property:k=>k==='ADBE Transform Group'?{property:()=>({valueAtTime:()=>64})}:
  {get numProperties(){return list.length},property:i=>list[i-1],canAddProperty:()=>true,addProperty(key){
   const f={name:key,matchName:key,enabled:true,remove(){A.equal(list.pop(),f)},property:()=>({numKeys:0,setValue(t){this.value=t}})};
   list.push(f);return f;
  }}};
 for(const key of ['CC RepeTile','ADBE Box Blur2','ADBE Glo2','ADBE Geometry2']){
  const prop={numKeys:0,value:key==='ADBE Glo2'?2:0,setValue(v){this.value=v}};
  list.push({enabled:true,name:'德芙 · 画面 · '+key,matchName:key,property:()=>prop});
 }
 const req={target:{type,id:54},frame:18,query:'observe',mode:'opaque'};
 const before=trial(req,layer);req.expected=before.layers;req.query='png';
 function confirm(){
  A.equal(list.length,4);A.equal(layer.preserveTransparency,false);
  A.equal(list[2].property().value,2);A.equal(list[1].property().value,0);A.ok(list.every(v=>v.enabled));
 }
 return {before,req,layer,list,confirm};
}
test('故障旁路仅操作私有校验层，正常及异常结束核对原始开关和设置',()=>{
 for(const group of ['faultline','faultline-pilot','faultline-glow','faultline-roll','faultline-deep','faultline-probe']){
  const plan=options(group);A.ok(plan.cards.every(v=>v.type&&v.amount>0));
  for(const bits of plan.depths)for(const {type} of plan.cards){
   const {req,before,list,layer,confirm}=sample(type);
   for(const {choice} of alternatives(plan,bits,type,before)){
    req.choice=choice;const out=trial(req,layer,()=>list.map(v=>v.enabled));
    A.ok(out.restored&&out.result.length===(/^(wrap-|box-)/.test(choice)?5:4));
    if(choice==='plain')A.deepEqual(out.result,[false,true,true,true]);
    if(choice==='tile-only')A.deepEqual(out.result,[true,false,false,false]);
    if(choice==='off')A.ok(out.result.every(v=>!v));
    confirm();A.throws(()=>trial(req,layer,()=>{throw Error('injected capture failure')}),/injected/);confirm();
   }
  }
 }
});
test('过期图层、不明序号、越界帧和不支持的旁路不得写入',()=>{
 const {req,layer,confirm}=sample('glow');
 for(const change of [{target:{id:33}},{choice:'no-61'},{frame:45},{choice:'custom'},{expected:[]}]){
  A.throws(()=>trial({...req,choice:'plain',...change},layer,()=>A.fail('unreachable')));confirm();
 }
 const s=source({...req,op:'candidate',choice:'plain'});new vm.Script(s);A.ok(s.length<30000);
 A.ok(!source({op:'status'}).includes('function trial'));
});
test('独立位移、色块、定向模糊及滚屏试验都在返回前恢复，即使渲染报错',()=>{
 const fn=vm.runInNewContext('('+trial.toString()+')',{
  app:{effects:[{matchName:'ADBE Mosaic',displayName:'M',version:'7'}]},Shape:function(){},MaskMode:{ADD:1},
  PropertyValueType:{MASK_INDEX:2,OneD:3},PropertyType:{PROPERTY:4}
 });
 for(const plan of [options('faultline-native'),options('faultline-hdr')]){
 for(const type of plan.cards.map(c=>c.type)){
  const {req,layer,list,confirm}=sample(type),tags=[],base=layer.property;
  function node(key){
   const refs=Object.create(null),e={name:key,matchName:key,canAddProperty:()=>true,numKeys:0,enabled:true,
    value:0,propertyValueType:2,canSetExpression:false,setValue(v){this.value=v;},addProperty:node,property(k){return refs[k]||(refs[k]=node(k))}};
   if(key==='ADBE Compander'){
    e.numProperties=2;
    for(let j=1;j<=2;j++){
     const k='ADBE Compander-000'+j;
     refs[j]=refs[k]=Object.assign(node(k),{value:1,hasMin:true,minValue:1,hasMax:true,maxValue:j===1?2:8,propertyType:4,propertyValueType:3});
    }
   }
   if(key==='ADBE Effect Mask Parade'){
    e.numProperties=0;
    e.addProperty=k=>{
     e.numProperties++;const item=refs[1]=node(k);item.remove=()=>{e.numProperties--;delete refs[1]};return item;
    };
   }
   return e;
  }
  const masks={get numProperties(){return tags.length;},property(i){return tags[i-1]},addProperty(k){
   const f=node(k);tags.push(f);f.remove=()=>A.equal(tags.pop(),f);return f;
  }};
  layer.property=k=>{
   if(k==='ADBE Mask Parade')return masks;
   const out=base(k);if(k!=='ADBE Effect Parade')return out;
   out.addProperty=key=>{const f=node(key);list.push(f);f.remove=()=>A.equal(list.pop(),f);return f;};return out;
  };
  if(type==='ov-slice-band')list[3]={...node('ADBE Turbulent Displace'),name:'德芙 · 画面 · 试验'};
  if(type==='motion_datamosh')list[3]={...node('ADBE Motion Blur'),name:'德芙 · 画面 · 试验'};
  let location;
  if(type==='signal_loss_static'){
   list[0].matchName='ADBE Tile';
   list[3]={...node('ADBE Offset'),name:'德芙 · 画面 · 试验'};
   location=list[3].property('ADBE Offset-0001');Object.assign(location,{expressionEnabled:true,expression:'old;',valueAtTime:()=>[192,107.7]});
  }
  const survey=plan.group==='faultline-hdr'&&type==='gl-signal-drop';
  const obs=fn({...req,query:'observe',inventory:true,survey,beforeBits:32},layer);
  if(survey)A.equal(obs.codec.length,2);
  req.expected=obs.layers;A.equal(obs.known[0][0],'ADBE Mosaic');
  for(const bits of plan.depths)for(const {choice}of alternatives(plan,bits,type,obs)){
   req.choice=choice;req.tag='trial';const res=fn(req,layer,()=>true);A.ok(res.restored&&res.result);
   A.throws(()=>fn(req,layer,()=>{throw Error('injected')}),/injected/);
   confirm();A.equal(tags.length,0);if(location)A.equal(location.expression,'old;');
  }
 }
 }
});
