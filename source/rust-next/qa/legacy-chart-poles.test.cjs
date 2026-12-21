'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const {options}=require('./legacy-chart.cjs'),P=require('./legacy-chart-poles.cjs');
const run=vm.runInNewContext('('+P.candidate.toString()+')',{Shape:function(){},MaskMode:{ADD:1},PropertyValueType:{MASK_INDEX:3}});
function fixture(choice){
 const path={setValue(q){this.value=q;}},slot={propertyValueType:3,setValue(q){this.value=q;}};
 let keys=0;
 const ref={matchName:'ADBE Effect Mask',property:()=>slot,remove(){refs.numProperties--;}};
 const refs={numProperties:0,canAddProperty:()=>true,property:()=>ref,addProperty(){this.numProperties++;return ref;}};
 const masks={numProperties:1,canAddProperty:()=>true,property:i=>i===2?mask:null,
  addProperty(){this.numProperties++;keys++;return mask;}};
 const mask={propertyIndex:2,property:()=>path,remove(){masks.numProperties--;}};
 const dial=(v=18)=>({expressionEnabled:true,expression:'orig',valueAtTime(){return this.expression==='orig'?v:parseFloat(this.expression);}});
 const mix=dial(50),defs=[{matchName:P.VR,name:'colour',property(k){return k==='ADBE Effect Built In Params'?{property:()=>refs}:dial(k.endsWith('4')?-18:18);}},
  {matchName:'ADBE Invert',name:'inverse',property:()=>mix}];
 defs.forEach((e,i)=>{e.enabled=true;e.propertyIndex=i+1;});
 const list={numProperties:2,property:i=>defs[i-1]};
 const l={id:8,comment:'base',adjustmentLayer:true,enabled:true,property:k=>k==='ADBE Effect Parade'?list:k==='ADBE Mask Parade'?masks:{property:()=>dial(85)}};
 const x={tag:'private',choice,target:{id:8},query:'png',mode:'edge',frame:18,expected:defs.map(e=>[e.propertyIndex,e.matchName,e.name])};
 return {l,x,path,mix,refs,slot,masks,keys:()=>keys};
}
test('色差与反相均通过隔离色卡入口，保留原 QA 组',()=>{
 const q={layers:[[1,P.VR],[2,'ADBE Posterize'],[3,'ADBE Invert']]};
 for(const group of ['faultline-vr','faultline-gate','faultline-vr-pilot','faultline-gate-pilot']){
  const p=options(group),total=p.depths.reduce((n,b)=>n+8+p.cards.reduce((s,t)=>s+P.choices(p,b,t.type,q).reduce((u,v)=>u+v.keys.length,0),0),0);
  A.equal(total,({'faultline-vr':292,'faultline-vr-pilot':31,'faultline-gate':144,'faultline-gate-pilot':24})[group]);
  for(const {choice}of P.choices(p,32,p.cards[0].type,q))new vm.Script(P.source({op:'candidate',choice}));
 }
 A.equal(options('faultline-bands').group,'faultline-bands');
});
test('临时仅限上下区的原生遮罩保留原构图、其他遮罩和属性，导图失败也还原',()=>{
 for(const choice of ['polar-2','polar-4','polar-6','polar-guard']){
  const c=fixture(choice),wanted=choice==='polar-guard'?5:Number(choice.slice(-1));
  const render=()=>{A.equal(c.slot.value,2);A.equal(c.masks.numProperties,2);A.equal(c.refs.numProperties,1);
   A.equal(JSON.stringify(c.path.value.vertices),JSON.stringify([[-8,wanted],[392,wanted],[392,192-wanted],[-8,192-wanted]]));return 5;};
  const r=run(c.x,c.l,render);A.ok(r.restored);A.equal(r.result,5);A.equal(c.masks.numProperties,1);
  A.throws(()=>run(c.x,c.l,()=>{throw Error('导图');}),/导图/);
  A.equal(c.refs.numProperties,0);A.equal(c.masks.numProperties,1);A.equal(c.keys(),2);
 }
});
test('反相原生表达式在读浮点与中途失败后还原',()=>{
 for(const [k,v] of [['clean',100],['half',50],['bright',0]]){
  const c=fixture('invert-'+k);c.x.query='float';
  const r=run(c.x,c.l,null,()=>c.mix.valueAtTime());A.equal(r.result,v);A.equal(c.mix.expression,'orig');
  A.throws(()=>run(c.x,c.l,null,()=>{throw Error('浮点');}),/浮点/);A.equal(c.mix.expression,'orig');
 }
});
test('拒绝过期图层、已有引用和不匹配的效果',()=>{
 for(const alter of [c=>c.x.target.id++,c=>c.refs.numProperties++,c=>c.x.expected[0][2]='wrong',c=>c.x.frame=30]){
  const c=fixture('polar-4');alter(c);A.throws(()=>run(c.x,c.l,()=>true));A.equal(c.keys(),0);
 }
});
