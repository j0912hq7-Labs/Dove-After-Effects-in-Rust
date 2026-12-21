'use strict';
// One optional draft stream on the existing local worker. Keep the size limit
// on the separate host receipt protocol. The two PNGs never leave this pipe.
const cap=262144, maxPng=2100000, valid=x=>Number.isSafeInteger(x)&&x>0;
function server(engine){
 let key=0,bytes=0,last=0;
 function drop(){bytes=0;engine.clear();}
 return function perform(q){
  if(!q||!valid(q.key)||q.digest!==engine.digest)return false;
  if(q.op==='bind'){
   if(q.key<=key)return false;
   drop();key=q.key;last=0;
   if(!valid(q.w)||!valid(q.h)||q.w*q.h>cap||!q.params||!Array.isArray(q.params.lightColor)||
     q.params.lightColor.length!==3||typeof q.raw!=='string'||typeof q.actual!=='string'||
     q.raw.length>maxPng||q.actual.length>maxPng)return false;
   if(!engine.attach(q.w,q.h,q.raw,q.actual,q.params))return false;
   bytes=q.w*q.h*4;return true;
  }
  if(q.key!==key)return false;
  if(q.op==='close'){drop();return true;}
  if(!bytes||q.op!=='draw'||!valid(q.n)||q.n<=last)return false;
  last=q.n;
  const dst=Buffer.allocUnsafe(bytes);
  if(!engine.paint(dst,q.m,q.f,q.b))return false;
  return dst.toString('base64');
 };
}
function client(child){
 const pending=new Map();
 let n=0,serial=0,ended=false;
 const stop=()=>{ended=true;for(const done of Array.from(pending.values()))done(false);};
 child.on('disconnect',stop);
 child.on('message',reply=>{
  if(reply&&reply.draft===1&&valid(reply.id)&&pending.has(reply.id))pending.get(reply.id)(reply.result);
 });
 function ask(req){
  if(ended||!child.connected||pending.size>=6)return Promise.resolve(false);
  const id=++n;
  return new Promise(resolve=>{
   const done=value=>{if(!pending.delete(id))return;clearTimeout(timer);resolve(value);};
   const timer=setTimeout(()=>done(false),2200);
   pending.set(id,done);
   try{child.send({draft:1,id,req},err=>{if(err)done(false);});}catch(_){done(false);}
  });
 }
 function open(digest){
  const key=++serial;
  let seq=0,disposed=false,bytes=0,started=false;
  const send=req=>ask(Object.assign({key,digest},req));
  function clear(){
   if(disposed)return;
   disposed=true;bytes=0;
   if(started)send({op:'close'});
  }
  async function attach(w,h,raw,actual,p){
   if(disposed||started||!valid(w)||!valid(h)||w*h>cap||!p||!Array.isArray(p.lightColor)||
     typeof raw!=='string'||typeof actual!=='string'||raw.length>maxPng||actual.length>maxPng)return false;
   started=true;
   const params={master:p.master,flash:p.flash,bloom:p.bloom,highlightSafe:p.highlightSafe,lightColor:p.lightColor.slice(0,3)};
   const ok=await send({op:'bind',w,h,raw,actual,params});
   if(disposed||ok!==true){clear();return false;}
   bytes=w*h*4;return true;
  }
  async function paint(dst,m,f,b){
   if(!bytes||disposed||!dst||dst.length!==bytes||![m,f,b].every(Number.isFinite))return false;
   const request=++seq,encoded=await send({op:'draw',n:request,m,f,b});
   if(disposed||request!==seq||typeof encoded!=='string'||encoded.length!==Math.ceil(bytes/3)*4)return false;
   const pixels=Buffer.from(encoded,'base64');
   if(pixels.length!==bytes)return false;
   dst.set(pixels);return true;
  }
  return Object.freeze({digest,attach,clear,paint});
 }
 return Object.freeze({open,stop});
}
module.exports=Object.freeze({server,client});