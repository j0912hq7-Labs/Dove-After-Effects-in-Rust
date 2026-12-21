'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../Dove/js/studio.js'),'utf8');
const start=source.indexOf('function compactTarget('),end=source.indexOf('var jumpLabel =',start);a(start>0&&end>start);
const pick=vm.runInNewContext('('+source.slice(start,end).trim()+')',Object.create(null),{timeout:250});
const rect=(top,height)=>({top,bottom:top+height,height});
function target(top,screen,controls,cap=700){
 const result=pick(top,cap,rect(58,170),rect(screen-top+58,148),controls===null?null:rect(controls-top+58,130));
 return result?[result.label,result.to]:null;
}
test('short panels can always get back to an offscreen proof and switch back to controls',()=>{
 for(const [screen,controls] of [[40,292],[272,36]]){
   a.deepEqual(target(690,screen,controls),['看画面',screen]);
   a.deepEqual(target(screen,screen,controls),['调参数',controls]);
   a.deepEqual(target(controls,screen,controls),['看画面',screen]);
 }
});
test('no false parameter destination for paired layouts and effects without a focus group',()=>{
 for(const controls of [null,40,41]){
  a.equal(target(40,40,controls),null);
  a.deepEqual(target(520,40,controls),['看画面',40]);
 }
 a.equal(target(0,42,246,0),null);
 a.deepEqual(target(0,42,246,163),['调参数',163]);
 a.deepEqual(target(163,42,246,163),['看画面',42]);
});
test('edge picker preserves keyboard focus but cannot steal it from a different control',()=>{
 const text=fs.readFileSync(require.resolve('../Dove/js/camera-panel.js'),'utf8'),start=text.indexOf('function redrawEdge(');
 const doc={body:{},activeElement:{}},old=doc.activeElement,other={},calls=[];
 const next={querySelector:s=>{a.equal(s,'.is-active');return {focus(opts){calls.push(opts.preventScroll)}}}};
 const draw=vm.runInNewContext('('+text.slice(start,text.indexOf('function edgeControl(',start)).trim()+')',{document:doc,$:id=>id==='cameraEdge'?next:null},{timeout:250});
 const picker={id:'cameraEdge',contains:b=>b===old};
 draw(picker,()=>doc.activeElement=doc.body);a.deepEqual(calls,[true]);
 doc.activeElement=old;draw(picker,()=>doc.activeElement=other);
 draw(picker,()=>doc.activeElement=doc.body);a.deepEqual(calls,[true]);
});
