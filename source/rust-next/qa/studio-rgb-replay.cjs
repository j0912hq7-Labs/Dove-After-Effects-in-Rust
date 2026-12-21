'use strict';
// Replay the current product's pure JS/Wasm on inert in-memory bytes.
// No CEP transport, user file, AE session or model inference.
const path=require('node:path'),A=require('node:assert/strict'),vm=require('node:vm');
const {decode,points,safeFile,sha}=require('./studio-rgb-codec.cjs');
const root=path.join(__dirname,'..','Dove');
const source=(sub,name)=>safeFile(path.join(root,sub),name,16<<20);
function open(){
  const png=require('../Dove/js/png.js'),stills=require('../Dove/js/stills.js');
  const wasm=require('../Dove/js/vision-engine.cjs').open();
  const sources={};
  for(const file of ['js/png.js','js/stills.js','js/smooth33.js','js/vision-engine.cjs','wasm/vision.wasm',
    'js/frame-view.js','js/real-proof.js','js/studio-proof.js','js/panel.js','jsx/cuts.jsx','jsx/capture.jsx',
    'jsx/host.jsx','jsx/live.jsx','jsx/bridge.jsx','jsx/adapter33.jsx','jsx/roto.jsx','jsx/camera.jsx',
    'js/roto-seg-onnx.js','js/depth-onnx.js','js/roto-fields.js']){
    sources[file]=sha(source(...file.split('/')));
  }
  A.equal(wasm.stats().sha,sources['wasm/vision.wasm']);
  const cuts={};vm.runInNewContext(source('jsx','cuts.jsx').toString('utf8'),{$:{global:cuts}},{timeout:500});
  const stub={module:{exports:{}},Buffer,setImmediate,setTimeout,require:key=>{
    if(key==='zlib')return require('node:zlib');
    A.ok(['os','path','fs','crypto'].includes(key));return key==='fs'?{promises:{}}:{};
  }};
  vm.runInNewContext(source('js','frame-view.js').toString('utf8'),stub,{timeout:500});
  A.equal(typeof stub.loadExact,'function','frame-view changed; recheck call site');
  function grid(values){
    const prop={valueAtTime:()=>({text:values.map(v=>v.join(',')).join(';')})};
    let released=false;
    const target={index:1,containingComp:{layers:{addText:()=>({property:()=>({property:()=>prop}),remove:()=>{released=true;}})}}};
    const output=cuts.DoveCuts.sampleGrid(target,18/30,values.length,1);
    A.equal(released,true);
    return {grid:Array.from(output,v=>Array.from(v)),dominant:Array.from(cuts.DoveCuts.dominant(output)||[])};
  }
  async function read(bytes){
    const image=decode(bytes),js=png.decode(bytes);
    for(const k of ['depth','width','height','channels'])A.equal(js[k],image[k]);
    A.ok(Buffer.from(image.data.buffer).equals(Buffer.from(js.data.buffer,js.data.byteOffset,js.data.byteLength)),
      'JS PNG channels differ from independent decode');
    const file={read:async(dst,off,len,pos)=>({bytesRead:bytes.copy(dst,off,pos,pos+len)})};
    const pic=await stub.loadExact(file,bytes.length);
    A.equal(pic.w,image.width); A.equal(pic.h,image.height);
    A.equal(pic.src,'data:image/png;base64,'+bytes.toString('base64'),'frame-view now transforms PNG bytes; review report');
    return {image,js};
  }
  function shrink(img,bpc,w,h){
    A.ok([8,16,32].includes(bpc));
    const gain=bpc===32?10:1;
    const a=stills.shrink(img,w,h,gain),b=wasm.resize(img,w,h,gain);
    const diff={count:0,max:0};
    for(let i=0;i<a.length;i++)if(a[i]!==b[i]){
      diff.count++;diff.max=Math.max(diff.max,Math.abs(a[i]-b[i]));
    }
    function rgb(v){
      return Object.fromEntries(Object.entries(points).map(([k,x])=>{
        const at=(Math.floor(h/2)*w+Math.floor(x*w/img.width))*3;
        return [k,Array.from(v.subarray(at,at+3))];
      }));
    }
    return {w,h,gain,diff,js:rgb(a),wasm:rgb(b),jsSHA:sha(a),wasmSHA:sha(b)};
  }
  async function display(bytes,profile,expected=profile,current=()=>true){
    const file={read:async(dst,off,len,pos)=>({bytesRead:bytes.copy(dst,off,pos,pos+len)})};
    const raw=await stub.loadExact(file,bytes.length,true);
    const pic=await stub.displayFrame(raw,{profile,expected,current},()=>true);
    return {...pic,bytes:Buffer.from(pic.src.slice('data:image/png;base64,'.length),'base64')};
  }
  return {read,grid,shrink,sources,display};
}
module.exports={open};
