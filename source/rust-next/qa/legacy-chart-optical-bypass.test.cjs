'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const driver=require('./legacy-chart-optical-bypass.cjs'),chart=require('./legacy-chart.cjs');
function setup(choice,fail){
 const children=[];
 const list={property(i){return children[i-1]},canAddProperty(){return true},
  get numProperties(){return children.length},
  addProperty(name){
   const values={};
   const v={name,matchName:name,enabled:true,property(k){return values[k]??={numKeys:0,setValue(z){this.value=z}};},
    remove(){children.splice(children.indexOf(this),1)}};
   children.push(v);return v;
  }};
 list.addProperty('CC RepeTile');list.addProperty('ADBE Box Blur2');
 const layer={id:1,enabled:true,adjustmentLayer:true,comment:'original',property(){return list}};
 const target={id:1,uid:'fx',type:'blur'};
 const req={op:'candidate',choice,tag:'trial',beforeBits:32,frame:18,mode:'opaque',query:'png',target};
 const invoke=()=>driver.candidate(req,layer,{...target,opticsRevision:3},()=>{
  if(fail)throw Error('simulated capture');
  return {count:list.numProperties,original:list.property(1).enabled};
 },null);
 return {invoke,req,children};
}
test('光学旁路仅在隔离实例复用合法预设，临时效果按序移除并恢复开关',()=>{
 for(const group of ['optics-bypass','optics-bypass-pilot']){
  const plan=chart.options(group);A.deepEqual(plan,driver.options(group));
  for(const key of plan.choices){
   const q=setup(key),parsed=driver.source(q.req);new vm.Script(parsed);
   const result=q.invoke();A.ok(result.restored);A.equal(q.children.length,2);A.ok(q.children.every(v=>v.enabled));
   A.equal(result.result.original,['product','restored'].includes(key));
   A.equal(result.result.count,2+result.added.length);
   if(key==='r2')A.deepEqual(result.added,[['CC RepeTile',[97,97,97,97,2]],['ADBE Box Blur2',[17.28,3,1,0]]]);
   if(key==='box1-v')A.deepEqual(result.added,[['ADBE Box Blur2',[17.28,3,3,1]]]);
   const bad=setup(key,true);A.throws(bad.invoke,/simulated capture/);
   A.equal(bad.children.length,2);A.ok(bad.children.every(v=>v.enabled));
  }
 }
});
test('非诊断值、非指定效果和已停用原控制均拒绝进入',()=>{
 const bad=setup('other');A.throws(bad.invoke,/unsupported/);
 const x=setup('box1');x.req.target.id=4;A.throws(x.invoke,/wrong private/);
 const y=setup('r2');y.children[1].enabled=false;A.throws(y.invoke,/unexpected native state/);
});
test('像素判据识别透明外圈变实、竖向模糊串色和对角穿越',()=>{
 const make=()=>({width:384,height:192,depth:16,channels:4,data:new Uint16Array(384*192*4)});
 const x=make(),y=make();
 A.equal(driver.geometry(x,y,'box1','edge').meanOuter,0);
 for(let j=0;j<192;j++)for(let i=0;i<12;i++)y.data[(j*384+i)*4+3]=65535;
 const d=driver.geometry(x,y,'box1','edge');A.equal(d.unexpectedLeft,2304);A.equal(d.unexpectedRight,0);
 y.data[0]=32767;y.data[(96*384)*4]=65535;
 const v=driver.geometry(x,y,'r2-v','opaque');
 A.ok(v.deltaPixels===2&&v.vertical&&v.topDeviation>0&&v.maxLeftRed===1);
});
