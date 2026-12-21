'use strict';
const A=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const {diagnostic,source,options}=require('./legacy-chart-probe.cjs');
const {paths}=require('./legacy-chart.cjs');
const path=require('node:path');
function scene(){
 function fx(matchName,name,v={}){
  const map=Object.fromEntries(Object.entries(v).map(([k,value])=>[matchName+'-000'+k,
   {value,numKeys:0,expression:'',setValue(n){this.value=n;}}]));
  return {name,matchName,enabled:true,property:n=>map[n]};
 }
 const title='德芙 · 画面 · ';
 const items=[fx('ADBE Slider Control','德芙 · 强度'),fx('ADBE Tile',title+'扩展'),
  fx('ADBE Echo',title+'回声',{2:2,3:1,4:.46,5:7}),fx('ADBE Wave Warp',title+'条带')];
 const t={id:42,adjustmentLayer:true,enabled:true,property:n=>{A.equal(n,'ADBE Effect Parade');return {numProperties:items.length,property:i=>items[i-1]};}};
 const args={target:{id:42,uid:'id'},query:'names'},chain=diagnostic(args,t).effects;
 A.equal(chain.length,3);A.equal(chain[0][1],'ADBE Tile');
 return {items,t,args:{...args,query:'float',chain,mode:'opaque',mask:'all'}};
}
test('probe uses the same guarded BPC trial and only private names are switchable',()=>{
 for(const op of ['status','create','probe','frame','check','restore']){
  const text=source({op});A.ok(!/[^\x20-\x7e\r\n\t]/.test(text));new vm.Script(text);
  A.equal(text.includes('function diagnostic'),op==='probe');
 }
 A.equal(options('probe').cards.length,10);A.equal(options('probe-pilot').cards.length,3);A.throws(()=>options('unknown'));
});
test('single effect, one bypass, all-wave bypass and all bypass always restore',()=>{
 for(const [mask,on] of [['all',[1,1,1,1]],['flat',[1,0,0,0]],['noWave',[1,1,1,0]],['only',[1,0,1,0]],['without',[1,1,0,1]]]){
  const {items,t,args}=scene();
  const result=diagnostic({...args,mask,index:1},t,()=>items.map(q=>+q.enabled));
  A.deepEqual(result.result,on);A.ok(result.restored&&items.every(q=>q.enabled));
  A.throws(()=>diagnostic({...args,mask,index:1},t,()=>{throw Error('sample refused');}));
  A.ok(items.every(q=>q.enabled));
 }
});
test('Echo static trial preserves artist values and recovers even on render failure',()=>{
 const {t,args,items}=scene(),start=items[2].property('ADBE Echo-0003');
 const v=diagnostic({...args,normalize:true},t,()=>start.value);A.equal(start.value,1);
 A.ok(Math.abs(v.result-1/(1+.46+.46**2))<1e-10);
 A.throws(()=>diagnostic({...args,query:'png',normalize:true},t,null,()=>{throw Error('failed');}));A.equal(start.value,1);
 start.value=.85;A.throws(()=>diagnostic({...args,normalize:true},t,()=>1));A.equal(start.value,.85);
 start.numKeys=1;A.throws(()=>diagnostic({...args,normalize:true},t,()=>1));A.equal(start.value,.85);
});
test('changed chains, stale identities, unrelated proof locations and traversal fail closed',()=>{
 const {t,args,items}=scene();t.id++;A.throws(()=>diagnostic(args,t));t.id--;
 items[2].enabled=false;A.throws(()=>diagnostic(args,t));A.equal(items[2].enabled,false);
 items[2].enabled=true;items[2].name+=' edited';A.throws(()=>diagnostic(args,t));
 const out=path.resolve(__dirname),cfg={content:'12345678',fixture:path.join(out,'fixture.aep'),proof:path.join(out,'pending')};
 A.throws(()=>paths({cfg,out},'../bad'));A.throws(()=>paths({cfg:{...cfg,proof:out},out},'ok'));
});

