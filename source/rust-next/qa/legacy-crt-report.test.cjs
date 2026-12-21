'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const {pattern,raster}=require('./legacy-crt-report.cjs');
const {trial,options,source,alternatives}=require('./legacy-chart-crt.cjs');
function image(pitch,kind){
 const data=new Uint16Array(384*192*4);
 for(let y=0;y<192;y++)for(let x=0;x<384;x++){
  const row=(kind==='column'?x:y)%pitch===0,mask=row&&kind==='alpha'?.5:1;
  const c=(row&&kind!=='alpha'?12000:20000)*mask;
  data.set([c,c,c,Math.round(65535*mask)],(y*384+x)*4);
 }
 return {width:384,height:192,channels:4,depth:16,data};
}
test('2px 和 6px 扫描线与周期漏底分开判断，纵线和非周期均值不误报',()=>{
 for(const p of [2,6]){
  const r=raster(image(p,'row'),p),a=raster(image(p,'alpha'),p),c=raster(image(p,'column'),p);
  A.ok(r.row.colour.seen&&!r.row.alpha.seen&&!r.column.colour.seen);
  A.ok(a.row.premultiplied.seen&&!a.row.colour.seen&&a.row.alpha.seen);
  A.ok(!c.row.colour.seen&&c.column.colour.seen);
  A.ok(!pattern(new Array(144).fill(1),p).seen);
  A.ok(!pattern(Array.from({length:144},(_,i)=>i===0?0:1),p).seen);
 }
});
function sample(type){
 const node=key=>{
  const sub={};
  return {name:key,matchName:key,enabled:true,numKeys:0,canAddProperty:()=>true,propertyValueType:4,
   addProperty:node,setValue(v){this.value=v;},valueAtTime:()=>80,property:k=>sub[k]||(sub[k]=node(k))};
 };
 const group=items=>({get numProperties(){return items.length;},canAddProperty:()=>true,property:i=>items[i-1],
  addProperty(k){const e=node(k);items.push(e);e.propertyIndex=items.length;e.remove=()=>A.equal(items.pop(),e);return e;}});
 const base=node('ADBE Exposure2');base.name='德芙 · 画面 · 测试';
 const effects=group([base]),artist=node('unchanged'),masks=group([artist]);
 const layer={id:73,enabled:true,adjustmentLayer:true,comment:'fixture',property:k=>k==='ADBE Mask Parade'?masks:
  k==='ADBE Effect Parade'?effects:node(k)};
 const req={query:'observe',frame:18,target:{id:73,type},tag:'temp',mode:'opaque'};
 const check=()=>{A.ok(base.enabled);A.equal(effects.numProperties,1);A.equal(masks.numProperties,1);A.equal(masks.property(1),artist);};
 return {layer,req,check};
}
test('旧版百叶窗和原生局部曝光仅在临时层演练，采样抛错仍回收新增项',()=>{
 const fn=vm.runInNewContext('('+trial.toString()+')',{PropertyValueType:{MASK_INDEX:4},Shape:function(){},MaskMode:{ADD:1}});
 const plan=options('faultline-crt');let n=0;
 for(const bits of plan.depths)for(const {type} of plan.cards){
  const {layer,req,check}=sample(type);req.expected=fn(req,layer).layers;req.query='png';
  for(const task of alternatives(plan,bits,type)){
   n+=task.keys.length;req.choice=task.choice;
   A.ok(fn(req,layer,()=>true).restored);check();
   A.throws(()=>fn(req,layer,()=>{throw Error('injected')}),/injected/);check();
  }
  const script=source({...req,op:'candidate'});new vm.Script(script);
  A.ok(script.length<30000&&!/[^\x20-\x7e\r\n\t]/.test(script));
  A.throws(()=>fn({...req,target:{id:74,type}},layer),/wrong CRT/);check();
 }
 A.equal(n+plan.depths.length*8,92);
});
