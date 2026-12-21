'use strict';
// Local synthetic pixel rows. The same Wasm and PNG writer as the panel's
// worker produce each raw map. The surrounding AEP and disk are in memory.
const vision=require('../Dove/js/vision-engine.cjs');
const png=require('../Dove/js/png.js');
const {init,make}=require('./motion-harness.cjs');
function encodeSort(w,h,phase=0) {
 const rgb=new Uint8Array(w*h*3);
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++){
  const level=(y%9===0||x%9===0)?4:32+(x*37+y*71+phase*19)%224;
  rgb[k++]=level;rgb[k++]=level;rgb[k++]=level;
 }
 return rgb;
}
function augment(data,h,job,engine=vision.open()){
 if(!job.sortMap)return;
 const dims=[96,54],[w,t]=dims;
 data.kinds.push('sort');data.sizes.sort=dims;
 const files=[];
 for(let i=job.first;i<=job.last;i++){
  const file=data.dir+'/sort/sort_'+String(i).padStart(6,'0')+'.png';
  const raw=encodeSort(w,t,i);
  const field=engine.rankMap(raw,w,t);
  h.writeFile(file,png.encode(w,t,'rgb',field).toString('latin1'));files.push(file);
 }
 const scales={sort:{center:128,span:Math.max(1,Math.min(127,Math.round(Math.max(w,t)/8)))}};
 h.writeFile(data.manifest,JSON.stringify({version:1,kinds:data.kinds,sizes:data.sizes,frames:data.frames,scales}));
 return files;
}
function trial(id,{templates=false,change=null,request={}}={}){
 const h=init(templates),baseline=h.c._layers.map(x=>x.id);let added;
 const t=make(h,id,request,{alterData(data,h,job){
  if(data&&job.sortMap)added=augment(data,h,job);
  if(change)change(data,h,job,added);
 }});
 return {h,t,added,baseline};
}
module.exports={trial,augment,encodeSort};

