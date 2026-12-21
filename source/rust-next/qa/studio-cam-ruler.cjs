'use strict';
// Builds no project. Reconstruct the old procedural ruler in memory, compare
// every *decoded* source pixel and preserve the separate per-card setup.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
const now=path.dirname(disk.base),old=path.resolve(now,'../../20261218-rewrite');
const seals={
 'ae224/config.json':'7d7e1713f9e0144b889d068f44d789381ae9848412a218e8b216e49a5e4e4307',
 'ae226/config.json':'c7606ae5c9f815cbc0429b69b1dbabb5197e3f498985f119b922016afbd48fe3',
 'ae227/config.json':'8efc4087f0fcd6de0e45093297d35b6a61c9203ce3c3351a403013f036e96766',
 'host-proof.jsx':'7af01565f935f92fd9fd81a4a4cff3794f703913b48d84d89cb291fae8d9802d',
 'heritage.jsx':'c08053b90725691966bf34b48c31623f1767d864e7d531fd4cd1600fbb17d905',
 'prepare-heritage.cjs':'f8182c39b7df71149797fc53468d53c2d1a3e96ad3af1a70c82a08eb46cfa8a1'
};
function read(file,checksum){
 disk.regular(file);const bytes=fs.readFileSync(file);
 a.equal(disk.sha(bytes),checksum,file);return bytes;
}
const scene={
 width:640,height:360,fps:30,seconds:5,aspect:1,
 upper:{label:'A',start:0,in:0,out:60,rgb:[.025,.12,.24]},
 lower:{label:'B',start:0,in:15,out:150,rgb:[.05,.46,.12]},
 shapes:[
  {label:'moving red bar',width:54,height:146,xy0:[45,180],perFrame:6,rgb:[.92,.08,.08]},
  {label:'frame marker',width:8,height:22,xy0:[25,40],perFrame:8,rgb:[.9,.9,.9]}
 ]
};
function swatch(subject){
 return Buffer.from([...subject.rgb.map(v=>Math.round(255*v)),255]);
}
function expected(frame){
 a(Number.isInteger(frame)&&frame>=0&&frame<150);
 const {width,height,upper,lower,shapes}=scene,rgba=Buffer.alloc(width*height*4);
 rgba.fill(swatch(frame<upper.out?upper:lower));
 for(const s of shapes){
  const left=s.xy0[0]+s.perFrame*frame-s.width/2,top=s.xy0[1]-s.height/2;
  const x0=Math.max(0,left),x1=Math.min(width,left+s.width),ink=swatch(s);
  if(x0>=x1)continue;
  for(let j=top;j<top+s.height;j++)rgba.fill(ink,4*(j*width+x0),4*(j*width+x1));
 }
 return rgba;
}
async function compare(){
 const folder=disk.child(now,['camera-roto']);
 const pairs='8b3e955ab84c3c074ea7fc34395166f415bfea0b80773a017b7a92e5e4b946b8';
 const oldEvidence=JSON.parse(read(path.join(folder,'old-21.json'),pairs));
 const sources={};
 for(const [file,sha] of Object.entries(seals)){
  const bytes=read(path.join(old,file),sha);
  if(file.endsWith('config.json'))sources[file.slice(0,5)]=JSON.parse(bytes);
 }
 const rows=[],times={},unique=new Map(),counts={frames:0,decoded:0,pixels:0,matchedPixels:0,split:[],plain:[],roto:[]};
 for(const row of oldEvidence.rows){
  const {id,name,kind}=row,q=row.old.run,config=sources[q],s=config.specs.find(c=>c.id===id);
  a(s);a.equal(s.name,name);a.equal(config.versionHash,'50e91b87');a.equal(s.frames,12);
  const p=path.join(old,q,'result.json'),result=JSON.parse(read(p,oldEvidence.sources[q+'/result.json']));
  const c=result.cases.find(t=>t.id===id);
  const orig=JSON.parse(c.orig);
  a.equal(orig.length,2);a.deepEqual(orig.map(t=>t.slice(2,5)),[[0,2,0],[.5,5,0]]);
  const roto=kind==='roto',first=roto?54:18,cti=Math.round(s.at*scene.fps);
  a.equal(cti,roto?60:18);a.equal(c.frame,roto?60:24);
  a.deepEqual(c.window.map(t=>Math.round(t*scene.fps)),[first,first+11]);
  if(roto){
   a(s.roto);a.deepEqual(c.capture,[54,65]);
   a.equal(c.built.durationFrames,20);a.equal(c.after.params.durationFrames,20);
   counts.roto.push(id);
  }else{
   a.equal(s.move.preset,id);a.equal(s.split,id==='dollyZoom');
   a.equal(c.built.durationFrames,12);a.equal(c.built.amount,s.move.params.amount);
   (s.split?counts.split:counts.plain).push(id);
  }
  if(roto||s.split)a.equal(c.backend,'onnx-dml');
  else a.equal(c.backend,undefined);
  rows.push({id,name,run:q,kind,cti,first,last:first+11,reference:c.frame,params:roto?s.params:s.move.params,
   split:roto?null:s.split,blur:roto?null:false,depth:roto?null:false,probe:s.probe,
   metadataDuration:c.built.durationFrames,requested:s.frames,backend:c.backend||null});
  for(let i=0;i<12;i++){
   const f=row.old.frames[i],key=first+i;a.equal(f.f,key);
   const fn=path.join(old,q,id+'-clean-'+key+'.png'),data=read(fn,f.clean);
   if(!unique.has(f.clean)){
    const img=png.decode(data);a.deepEqual([img.width,img.height,img.channels,img.depth],[640,360,4,8]);
    const rendered=expected(key);
    a.equal(Buffer.compare(rendered,img.data),0,'historical input at '+key);
    unique.set(f.clean,{frame:key,rgba:disk.sha(rendered),png:f.clean});counts.decoded++;
   }
   const proof=unique.get(f.clean);a.equal(proof.frame,key);
   if(times[key])a.deepEqual(times[key],proof);else times[key]=proof;
   counts.frames++;counts.pixels+=640*360;counts.matchedPixels+=640*360;
  }
  await new Promise(done=>setTimeout(done,10));
 }
 a.equal(counts.frames,252);a.equal(counts.decoded,24);a.equal(counts.roto.length,4);
 a.deepEqual(counts.split,['dollyZoom']);a.equal(counts.plain.length,16);
 return {scope:'Original 2.8.5 clean moving ruler only. Other engine outputs require separately captured frames.',
  seals,pairs,scene,counts,times,rows};
}
module.exports={expected,compare,scene};
if(require.main===module){
 const op=process.argv[2]||'audit';a(['audit','record','verify'].includes(op)&&process.argv.length<=3);
 compare().then(r=>{
  const dest=path.join(disk.child(now,['camera-roto']),'old-ruler.json');
  if(op==='record')disk.save(dest,r);
  if(op!=='audit')a.deepEqual(disk.read(dest),r);
  console.log(JSON.stringify({digest:disk.sha(JSON.stringify(r)),counts:r.counts}));
 }).catch(e=>{console.error(e.stack);process.exitCode=1;});
}
