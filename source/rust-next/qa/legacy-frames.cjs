'use strict';
// Decode one source frame and the corresponding variants at a time.
// Compare straight RGBA bytes, including fully transparent pixels.
const {fs,path,A,child,sha,prev}=require('./legacy-plan.cjs');
const png=require('../Dove/js/png.js');
function decoded(file,sum,rgba) {
 const bytes=fs.readFileSync(file);A.equal(sha(bytes),sum,file);A.ok(png.complete(bytes),file);
 const d=png.decode(bytes);A.deepEqual([d.width,d.height,d.depth,d.channels],[640,360,8,4],file);
 const pixel=Buffer.from(d.data.buffer,d.data.byteOffset,d.data.byteLength),digest=sha(pixel);
 A.equal(pixel.length,640*360*4);if(rgba)A.equal(digest,rgba,file);
 return {pixel,digest};
}
function delta(a,b) {
 const x=a.pixel,y=b.pixel;A.equal(x.length,y.length);let pixels=0,sum=0,max=0,alpha=0;
 if(!x.equals(y))for(let i=0;i<x.length;i+=4){
  const r=Math.abs(x[i]-y[i]),g=Math.abs(x[i+1]-y[i+1]),b=Math.abs(x[i+2]-y[i+2]),a=Math.abs(x[i+3]-y[i+3]);
  if(r|g|b|a){pixels++;sum+=r+g+b+a;max=Math.max(max,r,g,b,a);if(a)alpha++;}
 }
 return {pixels,sum,max,alpha};
}
function sequence(c,proof) {
 const stats={applied:[],opened:[],reset:[],removed:[],range:[]},images=[],variations=[];
 if(c.ref.optIn){stats.direct=[];stats.relative=[];}
 const lookup=(name,f)=>c.pictures[name].find(x=>x.f===f);
 const ids=new Set();
 for(const {f} of c.pictures.loaded){
  const old={},next={};
  const test=(label,a,b)=>{
   const d=delta(a,b);stats[label].push({f,...d});
   if(!proof)A.deepEqual([f,d.pixels,d.sum,d.max],c.metric[label].data.find(t=>t[0]===f),c.card+' '+label+' '+f);
  };
  for(const name of ['clean','created',...c.groups]){
   const key=lookup(name,f);
   if(!key)continue;
   A.ok(!ids.has(key.rel));ids.add(key.rel);
   const base=child(prev,key.rel),entry={f,name,reference:key.rel,refSHA:key.file,refRGBA:key.rgba};
   if(!proof||name==='clean'||name==='created'){
    old[name]=decoded(base,key.file,key.rgba);
    if(!proof)images.push(entry);
   }
   if(proof&&c.groups.includes(name)){
    const pic=proof.rec.images[name].find(x=>x.f===f);A.equal(pic.name,key.name);
    const actual=child(proof.dir,pic.name);
    next[name]=decoded(actual,pic.sha);
    const row={...entry,file:path.basename(actual),sha:pic.sha,rgba:next[name].digest};
    if(row.rgba!==key.rgba){
     const d=delta(decoded(base,key.file,key.rgba),next[name]);
     variations.push({...row,...d});
    }
    images.push(row);
   }
  }
  const t=proof?next:old;
  test('applied',old.clean,old.created);
  test('opened',old.created,t.loaded);
  test('reset',t.direct||t.loaded,t.reset);
  test('removed',old.clean,t.removed);
  if(t.low)test('range',t.low,t.high);
  if(t.direct){test('direct',t.loaded,t.direct);test('relative',t.loaded,t.relative);}
 }
 for(const [key,list] of Object.entries(stats)){
  A.equal(list.length,key==='range'?3:12);
  stats[key]={frames:list.filter(d=>d.pixels>0).length,maxPixels:Math.max(...list.map(d=>d.pixels)),max:Math.max(...list.map(d=>d.max)),list};
 }
 A.equal(images.length,(c.ref.optIn?66:42)+(proof?0:24));
 return {stats,images,variations};
}
module.exports={decoded,delta,sequence};
