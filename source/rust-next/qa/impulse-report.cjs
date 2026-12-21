'use strict';
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),c=require('node:crypto'),png=require('../Dove/js/png.js');
const [root,order]=process.argv.slice(2);
const q=JSON.parse(fs.readFileSync(p.join(root,'pd01-native.json')));a.equal(q.content,'4719e730');
const folder=p.join(root,'pd01'),raw='fx-gl-strobe-flash',name=(k,i)=>k+'-'+String(i).padStart(4,'0');
const hash=d=>c.createHash('sha256').update(d).digest('hex');
function get(id,k,i){
 const file=p.join(folder,id,name(k,i)), b=fs.readFileSync(file+'.png'), e=JSON.parse(fs.readFileSync(file+'.receipt.json')).data;
 a.equal(hash(b),e.info.sha256);const image=png.decode(b);a.deepEqual([image.width,image.height,image.depth,image.channels],[640,360,8,4]);
 return {bytes:image.data,sha:e.info.sha256};
}
function metric(f,g){
 const n=f.bytes.length/4;let x=0,y=0,xx=0,yy=0,xy=0,delta=0,alpha=0;
 for(let k=0;k<4*n;k+=4){
   const u=f.bytes,v=g.bytes;
   if(u[k+3]!==v[k+3])alpha++;
   const b=u[k]*.2126+u[k+1]*.7152+u[k+2]*.0722,t=v[k]*.2126+v[k+1]*.7152+v[k+2]*.0722;
   x+=b;y+=t;xx+=b*b;yy+=t*t;xy+=b*t;delta+=Math.abs(t-b);
 }
 return {input:f.sha,output:g.sha,mean:(y-x)/n,absolute:delta/n,alpha,slope:(n*xy-x*y)/(n*xx-x*x),correlation:(n*xy-x*y)/Math.sqrt((n*xx-x*x)*(n*yy-y*y))};
}
const result={utc:new Date().toISOString(),content:q.content,tag:'pd01',script:hash(fs.readFileSync(__filename)),exp:hash(fs.readFileSync(p.join(root,'pd01-native.json'))),cards:{}};
const table=result.cards;
for(const id of [raw,'fx-gl-negative-pulse','fx-bitcrush_poster','datamosh','timeslice']){
 const ann=q.rows.find(x=>'fx-'+x.type===id||x.preset===id),rows=[];
 for(let i=12;i<=23;i++){
   const m=metric(get(raw,'raw',i),get(id,'frame',i));
   const r={i,...m};
   if(ann.scene){r.bands=ann.values.map(x=>x.times[i-12]);r.indices=r.bands.map(x=>Math.floor(x+1e-7));}
   rows.push(r);
 }
 const brightest=rows.reduce((a,b)=>a.mean>=b.mean?a:b).i,inverse=rows.reduce((a,b)=>a.correlation<=b.correlation?a:b).i;
 const contrast=rows.reduce((a,b)=>a.slope<=b.slope?a:b).i;table[id]={rows,brightest,inverse,contrast,alpha:rows.reduce((v,r)=>v+r.alpha,0)};
 console.log(id,brightest,inverse,contrast,table[id].alpha,rows.slice(5,8).map(r=>[+r.mean.toFixed(3),+r.correlation.toFixed(5),+r.slope.toFixed(6)]));
}
a.equal(table[raw].brightest,18);result.pearsonAligned=table['fx-gl-negative-pulse'].inverse===18;result.slopeAligned=table['fx-gl-negative-pulse'].contrast===18;a.equal(table.datamosh.rows[6].bands.length,8);
a.ok(Math.min(...table.datamosh.rows[6].bands)<17&&Math.max(...table.datamosh.rows[6].bands)>19);
if(order==='publish')fs.writeFileSync(p.join(root,'pd01-pixels.json'),JSON.stringify(result,null,1),{flag:'wx'});
