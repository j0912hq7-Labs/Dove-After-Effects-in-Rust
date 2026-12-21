'use strict';
// Private pixel buffer. Reads only the two already decoded inputs owned by
// this panel. No requests, history, filesystem output or host calls.
const fs=require('fs'),crypto=require('crypto'),path=require('path');
const png=require('./png.js');
const limit=262144;
function decode(src,w,h){
 if(typeof src!=='string'||src.length>2100000||src.indexOf('data:image/png;base64,')!==0)throw Error('bad picture');
 const bytes=Buffer.from(src.slice(22),'base64');
 if(bytes.length<66||bytes.readUInt32BE(16)!==w||bytes.readUInt32BE(20)!==h||bytes[24]!==8||bytes[25]!==6)throw Error('not RGBA8');
 const pic=png.decode(bytes);
 if(pic.channels!==4||pic.depth!==8||pic.width!==w||pic.height!==h||pic.data.length!==w*h*4)throw Error('decode');
 return pic.data;
}
async function load(digest){
 if(!/^[0-9a-f]{64}$/.test(digest))throw Error('missing engine');
 const code=await fs.promises.readFile(path.join(__dirname,'..','wasm','engine.wasm'));
 if(crypto.createHash('sha256').update(code).digest('hex')!==digest)throw Error('engine changed');
 const module=await WebAssembly.instantiate(code,{}),wasm=module.instance.exports;
 return fromExports(wasm,digest);
}
function fromExports(wasm,digest){
 let bound=null;
 function clear(){bound=null;wasm.dove_draft_clear();}
 function attach(w,h,raw,current,p) {
  clear();
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<16||h<16||w>1280||h>1280||w*h>limit)return 0;
  const a=decode(raw,w,h),b=decode(current,w,h);
  if(!Array.isArray(p.lightColor)||p.lightColor.length<3||
   ![p.master,p.flash,p.bloom,p.highlightSafe].concat(p.lightColor.slice(0,3)).every(Number.isFinite))return 0;
  const i=wasm.dove_draft_open(w,h),j=wasm.dove_draft_confirmed();
  if(!i||!j||i===j)return 0;
  new Uint8Array(wasm.memory.buffer,i,a.length).set(a);
  new Uint8Array(wasm.memory.buffer,j,b.length).set(b);
  if(wasm.dove_draft_bind(p.master,p.flash,p.bloom,p.highlightSafe,p.lightColor[0],p.lightColor[1],p.lightColor[2])!==1){clear();return 0;}
  bound={bytes:a.length};return 1;
 }
 function paint(dst,m,f,b) {
  if(!bound||!dst||dst.length!==bound.bytes||![m,f,b].every(Number.isFinite))return false;
  const ptr=wasm.dove_draft_draw(m,f,b);
  if(!ptr)return false;
  dst.set(new Uint8Array(wasm.memory.buffer,ptr,bound.bytes));return true;
 }
 return Object.freeze({attach,paint,clear,digest});
}
module.exports=Object.freeze({load,fromExports});
