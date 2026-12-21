'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),vm=require('node:vm');
const stills=require('../Dove/js/stills.js'),wasm=require('../Dove/js/vision-engine.cjs').open();
test('preserve straight PNG behavior and only skip repeated coverage on explicit AE captures',()=>{
 const q={width:2,height:1,channels:4,depth:8,data:Uint8Array.of(128,64,23,128,88,208,76,0)};
 for(const shrink of [stills.shrink,wasm.resize]){
  a.deepEqual([...shrink(q,2,1,1)],[64,32,12,0,0,0]);
  a.deepEqual([...shrink({...q,rawAlpha:'black-v1'},2,1,1)],[128,64,23,0,0,0]);
  a.deepEqual([...shrink({...q,rawAlpha:'black-v1'},1,1,1)],[64,32,12]);
  a.deepEqual([...shrink({...q,rawAlpha:'bogus'},1,1,1)],[32,16,6]);
 }
});
test('odd widths, mixed alpha and 16-bit over-white match reference on every channel',()=>{
 let seed=73;const word=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
 for(const depth of [8,16])for(const channels of [1,2,3,4]){
  const data=new (depth===8?Uint8Array:Uint16Array)(211*83*channels);
  for(let i=0;i<data.length;i++)data[i]=i%7?word():0;
  for(const rawAlpha of ['black-v1','straight']){
   const frame={width:211,height:83,depth,channels,data,rawAlpha};
   for(const gain of [1,10])a.deepEqual(wasm.resize(frame,101,37,gain),stills.shrink(frame,101,37,gain));
  }
 }
});
test('host only marks newly captured files and fails closed when AE cannot read back the matte',()=>{
 const mode={STRAIGHT:0,PREMULTIPLIED:1},g={DoveJSON:JSON};
 vm.runInNewContext(fs.readFileSync(p.join(__dirname,'../Dove/jsx/capture.jsx'),'utf8'),{$:{global:g},AlphaMode:mode});
 const f={mainSource:{hasAlpha:true,alphaMode:0,premulColor:[1,1,1]}};
 g.DoveCapture.interpretNew(f,'black-v1');
 a.equal(f.mainSource.alphaMode,1);a.deepEqual(Array.from(f.mainSource.premulColor),[0,0,0]);
 const guide={mainSource:{alphaMode:1,premulColor:[1,1,1]}};g.DoveCapture.interpretNew(guide);
 a.equal(guide.mainSource.alphaMode,0);a.deepEqual(guide.mainSource.premulColor,[1,1,1]);
 let removed=0;const blocked={mainSource:{hasAlpha:true,get alphaMode(){return 0}},remove(){removed++}};
 a.throws(()=>g.DoveCapture.interpretNew(blocked,'black-v1'),e=>e.code==='CAPTURE_ALPHA');
 a.equal(removed,1);
});
