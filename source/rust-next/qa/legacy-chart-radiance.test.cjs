'use strict';
const A=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const {candidate,options,source}=require('./legacy-chart-radiance.cjs');
const title='德芙 · 画面 · ';
test('stable PNG verifier must be exported and read a complete 384×192 RGBA chart',async()=>{
 const {stableFile}=require('./legacy-chart-probe.cjs');A.equal(typeof stableFile,'function');
 const fs=require('node:fs'),path=require('node:path'),png=require('../Dove/js/png.js');
 const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dove-radiance-'));
 const file=path.join(tmp,'frame.png'),data=Buffer.alloc(384*192*4,255);
 try{
  const bytes=png.encode(384,192,'rgba',data);
  fs.writeFileSync(file,bytes,{flag:'wx'});
  const r=await stableFile(file,async()=>{});A.equal(r.summary.bytes,bytes.length);A.equal(r.image.depth,8);
 }finally{if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(tmp);}
});
function scene(type){
 const list=[],args={tag:'private',target:{type,id:2},query:'float',mode:'opaque',beforeBits:8};
 const layer={enabled:true,id:2,adjustmentLayer:true,property:()=>parade};
 const parade={get numProperties(){return list.length;},canAddProperty:()=>true,property:i=>list[i-1],addProperty:name=>make(name,name)};
 function prop(value){return {value,numKeys:0,expression:'',expressionError:'',canSetExpression:true,setValue(v){this.value=v;}};}
 function make(name,matchName){
  const props=new Map(),f={name,matchName,enabled:true,property(k){if(!props.has(k))props.set(k,prop(0));return props.get(k);},
   remove(){list.splice(list.indexOf(this),1);},moveTo(i){this.remove();list.splice(i-1,0,this);}};
  list.push(f);return f;
 }
 make('knob','ADBE Slider Control');make(title+'tile','ADBE Tile');
 const echo=make(title+'echo','ADBE Echo');
 for(const [k,v] of [[2,2],[3,1],[4,.46],[5,7]])echo.property('ADBE Echo-000'+k).value=v;
 const mix=Object.assign(prop(60),{expression:'60;',valueAtTime:()=>60});
 echo.property('ADBE Effect Built In Params').property=()=>mix;
 function state(){return [list.map(f=>[f.matchName,f.name,f.enabled]),mix.expression,echo.property('ADBE Echo-0003').value,echo.property('ADBE Echo-0005').value];}
 return {args,layer,list,state};
}
test('radiance probe is an ASCII-only guarded ES3 operation',()=>{
 for(const op of ['status','restore','create','candidate']){
  const s=source({op});new vm.Script(s);A.ok(!/[^\x20-\x7e\r\n\t]/.test(s));
  A.equal(s.includes('function candidate'),op==='candidate');
 }
});
for(const type of ['gl-signal-drop','interlace_comb','vhs_tape_drop']){
 test(type+' | every temporary effect is removed and the Echo scalar, mix and order are restored on errors',()=>{
  const c=scene(type),before=c.state();
  for(const key of type==='gl-signal-drop'?[...new Set([...options('radiance').geometry,...options('radiance-lens').geometry])]:options('radiance').echo){
   const x={...c.args,caseName:key};
   const step=candidate(x,c.layer,c.state);
   A.ok(step.restored);A.deepEqual(before,c.state());
   if(type==='gl-signal-drop')A.ok(step.result[0].length>3);
   A.throws(()=>candidate(x,c.layer,()=>{throw Error('interrupted sample');}));
   A.deepEqual(before,c.state());
  }
 });
}

