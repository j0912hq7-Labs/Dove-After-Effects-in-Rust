'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{diff}=require('../qa/attach-atlas.cjs');
test('atlas preflight rejects removed, partial, extra or unrelated mutations',()=>{
 const before={'camera.html':'a','index.html':'b','jsx/bootstrap.jsx':'c'};
 const after={...before,'camera.html':'A','index.html':'B','js/card-previews.js':'z'};
 for(let i=0;i<121;i++)after['img/studio/a-'+i+'.png']='p';
 a.equal(diff(before,after).add.length,122);
 for(const item of ['img/studio/a-0.png','jsx/bootstrap.jsx','js/card-previews.js']){
  const copy={...after};delete copy[item];a.throws(()=>diff(before,copy));
 }
 for(const additional of ['img/studio/a-121.png','img/studio/../bad.png','jsx/bootstrap.jsx','index.html']){
  a.throws(()=>diff(before,{...after,[additional]:additional==='index.html'?'b':'change'}));
 }
});