'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {sha,read,save,regular,child,inputDigest}=require('./studio-assets.cjs');
const png=require('../Dove/js/png.js');
const now=()=>new Date().toISOString();
const tick=n=>String(n).padStart(4,'0');
function pngInfo(file){
 const stat=regular(file),data=fs.readFileSync(file);
 a.equal(data.length,stat.size);
 a.equal(data.toString('hex',data.length-8),'49454e44ae426082');
 const pic=png.decode(data);
 a.equal(pic.width,640);a.equal(pic.height,360);
 a([8,16].includes(pic.depth)&&[3,4].includes(pic.channels));
 return {file:path.basename(file),bytes:data.length,sha256:sha(data),width:pic.width,height:pic.height,depth:pic.depth,channels:pic.channels};
}
function ledger(folder,context) {
 const token=sha(JSON.stringify([context.run,context.content,context.epoch,context.session,context.tag,inputDigest]));
 function locate(id,step,kind) {
  a.match(id,/^[\w-]+$/);a.match(step,/^(create|apply|frame-\d{4}|raw-\d{4})$/);
  return path.join(folder,id,step+'.'+kind+'.json');
 }
 function intent(id,step){
  const file=locate(id,step,'intent');regular(file);const entry=read(file);
  a.equal(entry.token,token);a.equal(entry.card,id);a.equal(entry.step,step);
  return entry;
 }
 function receipt(id,step){
  const f=locate(id,step,'receipt');
  if(!fs.existsSync(f))return null;
  regular(f);const result=read(f),prev=intent(id,step);
  a.equal(result.intent,sha(JSON.stringify(prev)));a.equal(result.token,token);
  return result.data;
 }
 function outstanding(){
  const result=[];
  for(const name of fs.readdirSync(folder,{withFileTypes:true})){
   if(!name.isDirectory()){a(!name.isSymbolicLink());continue;}
   const home=child(folder,[name.name]);
   for(const fn of fs.readdirSync(home)){
    if(!fn.endsWith('.intent.json'))continue;
    const step=fn.slice(0,-12);
    if(!receipt(name.name,step))result.push(intent(name.name,step));
   }
  }
  return result;
 }
 function begin(id,step,details){
  child(folder,[id],true);
  a(!fs.existsSync(locate(id,step,'receipt')),'completed operation cannot be sent again');
  const entry={token,card:id,step,sent:now(),details};
  save(locate(id,step,'intent'),entry);
  return entry;
 }
 function finish(entry,data,recovered=false){
  const {card,step}=entry;
  a.deepEqual(intent(card,step),entry);
  save(locate(card,step,'receipt'),{token,intent:sha(JSON.stringify(entry)),received:now(),recovered,data});
  return data;
 }
 return {begin,finish,intent,receipt,outstanding};
}
function rootSignature(state){
 return sha(JSON.stringify([state.rootId,state.rootTime,state.rootResolution,state.root,state.queue]));
}
function checkShot(state,context,mark,clean=false){
 a.equal(rootSignature(state),context.rootSignature,'original comp, pointer or queue changed');
 a.equal(state.epoch,context.epoch);
 const shot=state.shot;
 a(shot&&shot.id!==2&&shot.id===state.active&&shot.mark===mark,'unowned or inactive composition');
 a.equal(shot.frame,18);a.equal(shot.displayStart,0);a.deepEqual(shot.resolution,[1,1]);
 if(clean){
  a.equal(shot.layers,2);a.equal(shot.effects.length,0);a.equal(shot.source.length,2);
  for(const side of ['A','B']){
   const s=shot.source.find(r=>r.label===side);
   a(s&&s.precomp&&s.enabled&&!s.remapped&&!s.selected&&s.stretch===100);
   a(Math.abs(s.start)<0.00001);
   a(Math.abs(s.from-(side==='A'?0:0.6))<0.00001&&Math.abs(s.to-(side==='A'?0.6:1.2))<0.00001);
  }
  a.notEqual(shot.source[0].source,shot.source[1].source);
 }
 return shot;
}
function checkEffect(shot,card,prepared){
 a.equal(shot.id,prepared.id);
 a.equal(shot.effects.length,1,'the shot must contain exactly one intended effect');
 const m=shot.effects[0];
 a.equal(m.preset,card.id);
 a.equal(m.kind,card.kind==='ordinary'||card.kind==='analysis'?'bridge':card.kind);
 a(m.active&&Number.isSafeInteger(m.id)&&m.id>0&&typeof m.proof==='string');
 a(!prepared.source.some(s=>s.id===m.id),'refusing a source layer as the proof target');
 a(Number.isSafeInteger(m.first)&&Number.isSafeInteger(m.last)&&m.first>=0&&m.last<36);
 a.equal(m.last-m.first+1,12,'unexpected actual capture duration');
 a(Number.isSafeInteger(m.peak)&&m.peak>=m.first&&m.peak<=m.last);
 if(m.kind==='camera')a.equal(m.first,18);else a.equal(m.peak,18,'anchor moved off frame 18');
 return {comp:shot.id,id:m.id,uid:m.uid,first:m.first,last:m.last,peak:m.peak,proof:m.proof};
}
module.exports={tick,pngInfo,ledger,rootSignature,checkShot,checkEffect};
