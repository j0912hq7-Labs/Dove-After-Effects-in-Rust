'use strict';
// Local evidence verifier. Safe to run again on settled receipts. It does
// not import native-lib or controls and never connects to a running host.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),G=require('./studio-grid-host.cjs'),png=require('../Dove/js/png.js');
function inspect(file,factor){
 a(G.scales.includes(factor));const info=disk.regular(file);
 const raw=fs.readFileSync(file);a.equal(info.size,raw.length);a.equal(raw.toString('hex',0,8),'89504e470d0a1a0a');
 const width=Math.ceil(2160/factor),height=Math.ceil(3840/factor);
 a.deepEqual([raw.readUInt32BE(16),raw.readUInt32BE(20),raw[24],raw[25]],[width,height,8,6]);
 let index=8,data=false,tail=false;
 while(index+12<=raw.length){
  const len=raw.readUInt32BE(index),kind=raw.toString('ascii',index+4,index+8),crc=index+len+8;
  a(crc+4<=raw.length,'PNG incomplete');a.equal(raw.readUInt32BE(crc),z.crc32(raw.subarray(index+4,crc)));
  if(index===8)a.equal(kind,'IHDR');
  if(kind==='IDAT')data=true;
  index=crc+4;
  if(kind==='IEND'){a.equal(len,0);tail=true;break;}
 }
 a(data&&tail&&index===raw.length,'frame lacks a complete PNG tail');
 return {file:path.basename(file),width,height,bytes:raw.length,sha:disk.sha(raw)};
}
function same(one,two,aInfo,bInfo){
 if(aInfo.sha===bInfo.sha)return 'bytes';
 const x=fs.readFileSync(one),y=fs.readFileSync(two);
 a.equal(disk.sha(x),aInfo.sha);a.equal(disk.sha(y),bInfo.sha);
 const first=png.decode(x),second=png.decode(y);
 a.equal(first.width,second.width);a.equal(first.height,second.height);a.equal(first.channels,second.channels);
 a.equal(first.depth,second.depth);
 return disk.sha(first.data)===disk.sha(second.data)?'rgba':'different';
}
function complete(folder,ctx,book,card){
 const home=disk.child(folder,[card]),issues=[],hashes=[];
 const clean=book.result(card,'create'),initial=book.result(card,'apply');
 a(clean&&initial&&clean.id>2&&initial.id===clean.id&&initial.live.master===100);
 const checks=['raw','initial','n0','n1','n100'];
 let n0=0,back=0;
 for(const label of checks){
  const initialFrame=label==='initial',raw=label==='raw';
  const shot=raw?clean:initialFrame?initial:book.result(card,'master-'+label.slice(1));
  a(shot);a.equal(shot.id,initial.id);
  if(!raw){
   a.equal(shot.live.uid,initial.live.uid);a.equal(shot.live.preset,card);a.equal(shot.live.id,initial.live.id);
   a.equal(shot.live.master,initialFrame?100:+label.slice(1));
   a.equal(shot.live.peak,61);a.equal(shot.live.last-shot.live.first+1,12);
  }
  for(const k of initialFrame?[1]:ctx.scales)for(const frame of initialFrame?[61]:G.frames){
   const step=G.key(label,k,frame);
   const result=book.result(card,step);a(result,'missing capture '+card+' '+step);
   a.deepEqual(book.intent(card,step).details,{label,k,f:frame,shot:G.summary(shot)});
   const file=path.join(home,step+'.png');
   a.deepEqual(inspect(file,k),result.info);
   if(result.reply){
    a.deepEqual(result.reply,{comp:shot.id,uid:raw?null:shot.live.uid,target:raw?null:shot.live.id,
     master:raw?null:shot.live.master,frame,factor:k,restored:shot.factor,epoch:ctx.epoch});
   }else a(result.observed);
   hashes.push([step,result.info.sha]);
   if(label==='n0'||(label==='n100'&&k===1&&frame===61)){
    const was=G.key(label==='n0'?'raw':'initial',k,frame),previous=book.result(card,was);
    const equality=same(path.join(home,was+'.png'),file,previous.info,result.info);
    a.equal(result.equal,equality);
    if(equality==='different')issues.push(step);
    if(label==='n0')n0++;else back++;
   }
  }
 }
 a.equal(n0,ctx.scales.length*3);a.equal(back,1);a.equal(hashes.length,ctx.scales.length*12+1);
 return {files:hashes.length,digest:disk.sha(JSON.stringify(hashes)),n0,back,issues};
}
module.exports={inspect,same,complete};
if(require.main===module){
 const [id,tag,content]=process.argv.slice(2),cfg=disk.config(id);
 a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);if(content){a.match(content,/^[a-f0-9]{8}$/);cfg.content=content;}
 const folder=disk.child(cfg.output,['pending','studio-grid',cfg.content,tag]);
 const ctx=disk.read(path.join(folder,'context.json'));a.equal(ctx.run,id);a.equal(ctx.tag,tag);a.equal(ctx.content,cfg.content);
 const book=G.journal(folder,ctx);a.deepEqual(book.pending(),[]);
 const absent=[];
 for(const card of G.all){
  const done=book.result(card,'finish');
  if(!done){absent.push(card);continue;}
  const r=complete(folder,ctx,book,card);
  a.deepEqual({...r,id:book.result(card,'create').id},done);
  console.log(card,done.id,r.files,r.digest,r.issues);
  if(r.issues.length)process.exitCode=1;
 }
 console.log('Remaining cards',JSON.stringify(absent),'remaining scales',JSON.stringify(G.scales.filter(k=>!ctx.scales.includes(k))));
}
