'use strict';
// Self-contained synthetic profile, with no file access beyond these modules.
const temporal=require('../Dove/js/subject-temporal32.js'),fields=require('../Dove/js/subject-fields32.js');
const w=256,h=144,n=w*h,wh=1024,hh=576;
let seed=9876551;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const a=Float32Array.from({length:n},random);
const b=Float32Array.from(a,(_,i)=>a[(i+n-4)%n]);
const site=Uint16Array.from({length:wh*hh},(_,i)=>((i%wh/wh-.52)**2+(Math.floor(i/wh)/hh-.5)**2)<.07?65535:0);
function flow(){return temporal.expandFlow(temporal.blockFlow(a,b,w,h),w,h,w,h);}
function distance(){return fields.distances(site,wh,hh,true);}
let trace=[],check=0;
for(let i=0;i<16;i++){const t=performance.now(),out=flow(),m=performance.now(),dist=distance(),end=performance.now();check+=out[18184]+dist[290];trace.push([m-t,end-m]);}
console.log(JSON.stringify({trace,check}));