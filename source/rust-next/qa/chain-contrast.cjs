'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto'),png=require('../Dove/js/png.js');
const base=process.env.DOVE_LAB,proof=path.join(base,'ae501/pending');
function group(code,tag){
 a.match(code,/^[0-9a-f]{8}$/);a.match(tag,/^ca\d+$/);
 const dir=path.join(proof,'sequence-chain',code,tag);
 function json(id){return JSON.parse(fs.readFileSync(path.join(dir,id+'.json')));}
 const q=json('complete');a.equal(q.last.content,code);a.equal(q.last.layers,47);a.equal(q.issues.length,0);
 const state=json('g2-reply').state.layers; a.equal(state[0].preset,'pip');a.equal(state[1].preset,'flash');
 function frame(n){
  const r=json('open-'+n+'-reply');
  a.equal(r.sha,json('restored-'+n+'-reply').sha);
  a.equal(json('neutral-'+n+'-reply').sha,json('first-'+n+'-reply').sha);
  a.equal(json('clean-'+n+'-reply').sha,json('root-'+n+'-reply').sha);
  a.equal(r.key,'sq-'+tag+'-open-'+n);
  const bytes=fs.readFileSync(path.join(proof,'images',code,r.key+'.png'));
  a.equal(crypto.createHash('sha256').update(bytes).digest('hex'),r.sha);
  const img=png.decode(bytes);
  a.deepEqual([img.width,img.height,img.depth,img.channels],[2160,3840,8,4]);return {data:img.data,sha:r.sha};
 }
 return {tag,code,state:state.map(l=>l.params),clock:state[0].clock,frame};
}
function region(){return {pixels:0,changed:0,large:0,above1:0,alphaDiff:0,lowA:0,highA:0,total:0,max:0,minA:[255,255]};}
function metric(x,y,n){
 const all=region(),center=region(),rim=region(),mid=region(),tiles=Array.from({length:18},region);
 const a=x.data,b=y.data;
 function bump(v,i,d,h){
  v.pixels++;v.total+=d;if(d)v.changed++;if(h>1)v.above1++;if(h>=16)v.large++;if(h>v.max)v.max=h;
  if(a[i+3]!==b[i+3])v.alphaDiff++;
  if(b[i+3]<a[i+3])v.lowA++;if(b[i+3]>a[i+3])v.highA++;
  if(a[i+3]<v.minA[0])v.minA[0]=a[i+3];if(b[i+3]<v.minA[1])v.minA[1]=b[i+3];
 }
 for(let y=0;y<3840;y++)for(let x=0;x<2160;x++){
  const i=(2160*y+x)*4;
  const r=Math.abs(a[i]-b[i]),g=Math.abs(a[i+1]-b[i+1]),e=Math.abs(a[i+2]-b[i+2]),d=r+g+e,h=Math.max(r,g,e);
  bump(all,i,d,h);bump(tiles[3*(y/640|0)+(x/720|0)],i,d,h);
  const z=x<216||x>=1944||y<384||y>=3456?rim:x>=756&&x<1404&&y>=1344&&y<2496?center:mid;
  bump(z,i,d,h);
 }
 for(let v of [all,center,rim,mid,...tiles])v.mae=+(v.total/(3*v.pixels)).toFixed(6);
 return {frame:n,all,center,mid,rim,tiles,sha:[x.sha,y.sha]};
}
function main(){
 const [before,left,after,right,out]=process.argv.slice(2);
 const l=group(before,left),r=group(after,right),photos=[];
 a.deepEqual(l.state,r.state);
 for(let n=58;n<=64;n++){
   const c=metric(l.frame(n),r.frame(n),n);photos.push(c);
   console.log(n,c.all.changed,c.all.mae,c.rim.mae,c.center.mae,c.all.alphaDiff,c.all.minA,c.all.large,c.all.max);
 }
 fs.writeFileSync(out,JSON.stringify({codes:[before,after],tags:[left,right],state:l.state,clock:[l.clock,r.clock],photos},null,2),{flag:'wx'});
}
if(require.main===module)main();
module.exports={group,metric};