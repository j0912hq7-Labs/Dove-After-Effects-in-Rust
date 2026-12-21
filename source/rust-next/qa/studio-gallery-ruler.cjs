'use strict';
// Offline 2.8.5 procedural ruler and historical preview observability. Never classify
// a user clip by these fixed red/white thresholds or infer a human preference.
const a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const review=require('./studio-gallery-blind.cjs'),d=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
const round=v=>Math.round(v*10000)/10000;
function read(home,src,expected){
 const p=path.resolve(home,src);d.regular(p);const raw=fs.readFileSync(p);
 a.equal(d.sha(raw),expected);const out=png.decode(raw);
 a.equal(out.depth,8);a([3,4].includes(out.channels));return out;
}
function crop(sheet,i){
 const w=sheet.width/6,h=sheet.height/2,n=sheet.channels;
 a(Number.isInteger(w)&&Number.isInteger(h)&&Number.isInteger(i)&&i>=0&&i<=11);
 const out=new Uint8Array(w*h*3);
 let at=0;
 for(let y=0;y<h;y++){
  let j=((Math.floor(i/6)*h+y)*sheet.width+(i%6)*w)*n;
  for(let x=0;x<w;x++,j+=n){
   out[at++]=sheet.data[j];out[at++]=sheet.data[j+1];out[at++]=sheet.data[j+2];
   if(n===4)a.equal(sheet.data[j+3],255);
  }
 }
 return out;
}
function marker(frame,red=true){
 a.equal(frame.length,640*360*3);
 let sx=0,sy=0,xx=0,yy=0,xy=0,n=0,touches=false;
 for(let j=0,i=0;i<frame.length;i+=3,j++){
  const r=frame[i],g=frame[i+1],b=frame[i+2];
  if(red?r<128||r<Math.max(g,b)+65:Math.min(r,g,b)<168||Math.max(r,g,b)-Math.min(r,g,b)>35)continue;
  const x=j%640+.5,y=Math.floor(j/640)+.5;
  n++;sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;
  if(x<1||x>639||y<1||y>359)touches=true;
 }
 if(n<(red?100:8))return null;
 const x=sx/n,y=sy/n,vx=xx/n-x*x,vy=yy/n-y*y,c=xy/n-x*y;
 return {n,touches,x:round(x),y:round(y),tilt:round(.5*Math.atan2(2*c,vy-vx)*180/Math.PI)};
}
function delta(ref,shot){
 a.equal(ref.length,shot.length);
 let n=0,max=0,off=0;
 for(let i=0;i<ref.length;i++){const d=Math.abs(ref[i]-shot[i]);n+=d;if(d>max)max=d;if(d>1)off++;}
 return {mae:round(n/ref.length),max,above1:round(off/ref.length)};
}
function readRuler(before,after){
 const red=marker(before),white=marker(before,false),target=marker(after),mark=marker(after,false);
 a(red&&white&&!red.touches);
 const one=(p,q)=>!q?null:{dx:round(q.x-p.x),dy:round(q.y-p.y),area:round(q.n/p.n),tilt:q.tilt,clipped:q.touches};
 return {red:one(red,target),white:one(white,mark)};
}
function probe(tag){
 const {deck,home}=review.verify(tag),sets=[],cache=new Map();
 function ref(c){
  if(!cache.has(c.referenceHash)){
   const sheet=read(home,c.reference,c.referenceHash);
   cache.set(c.referenceHash,Array.from({length:12},(_,i)=>crop(sheet,i)));
  }
  return cache.get(c.referenceHash);
 }
 for(const c of deck.cards){
  const raw=ref(c),sheet=read(home,c.file,c.fileHash),frames=[];
  a.equal(sheet.width,c.width*6);a.equal(sheet.height,c.height*2);
  for(let i=0;i<12;i++){
   const result=crop(sheet,i),base=raw[i];
   const site={frame:c.first+i,difference:delta(base,result)};
   if(deck.mode==='ruler')Object.assign(site,readRuler(base,result));
   frames.push(site);
  }
  const max=Math.max(...frames.map(x=>x.difference.mae));
  sets.push({id:c.id,name:c.name,kind:c.kind,source:c.source,first:c.first,focus:c.focus,
   strongest:frames.find(x=>x.difference.mae===max).frame,max,frames});
 }
 return {tag,digest:deck.digest,mode:deck.mode,sets};
}
module.exports={marker,delta,crop,readRuler,probe};
if(require.main===module){
 const [old,car,key,...tail]=process.argv.slice(2);a.equal(tail.length,0);
 a.match(key,/^markers-[a-z0-9-]{1,15}$/);
 const ruler=probe(old),preview=probe(car);
 a.equal(ruler.mode,'ruler');a.equal(preview.mode,'motion');
 a.deepEqual(ruler.sets.map(x=>x.id).sort(),preview.sets.map(x=>x.id).sort());
 const report={scope:'Local 2.8.5 marker measurements and independent historical thumbnail differences. Different content, no equivalence or human score inferred.',
  created:new Date().toISOString(),tool:d.sha(fs.readFileSync(__filename)),ruler,preview};
 d.save(path.join(d.child(path.dirname(d.base),['atlas-review']),key+'.json'),report);
 console.log({ruler:ruler.sets.length,car:preview.sets.length});
}
