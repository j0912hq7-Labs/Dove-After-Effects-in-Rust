'use strict';
// Render the same calligraphic outlines used in the physical mould, downsampled for the toolbar.
const fs=require('node:fs'),path=require('node:path');
const input=fs.readFileSync(path.join(__dirname,'atelier.py'),'utf8').split('SCRIPT=[')[1].split('def strokes')[0].trim();
const strokes=JSON.parse('['+input.replace(/\(/g,'[').replace(/\)/g,']').replace(/([,\[])(\.)/g,'$10.'));
function outline([start,...nodes]){
 const seq=[start];
 for(const item of nodes){
   const a=seq.at(-1),b=item.slice(0,3),c=item.slice(3,6),d=item.slice(6,9);
   for(let i=1;i<=22;i++){
     let t=i/22,w=1-t;
     seq.push(a.map((x,j)=>x*w*w*w+3*w*w*t*b[j]+3*w*t*t*c[j]+t*t*t*d[j]));
   }
 }
 function contour(sign){
   return seq.map(([x,y,r],i)=>{
     let a=seq[i-1]||seq[i],b=seq[i+1]||seq[i],dx=b[0]-a[0],dy=b[1]-a[1],q=sign*(r*1.15+.83)/Math.hypot(dx,dy);
     return [+(x-dy*q).toFixed(2),+(y+dx*q).toFixed(2)];
   });
 }
 const pts=contour(1).concat(contour(-1).reverse());
 return '<path d="M'+pts.join(' ')+'Z"/>';
}
const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 3 230 96" fill="#f1d0a2">'+strokes.map(outline).join('')+'</svg>\n';
if(process.argv[2]==='generate')fs.writeFileSync(path.join(__dirname,'../../Dove/img/dove-script.svg'),svg,{flag:'wx'});
else require('node:assert/strict').equal(fs.readFileSync(path.join(__dirname,'../../Dove/img/dove-script.svg'),'utf8'),svg);
