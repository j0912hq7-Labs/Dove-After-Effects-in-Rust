'use strict';
// Match the historical 1 px ruler test, retain absolute error at fractional frames separately.
const fs=require('fs'),p=require('path'),assert=require('assert/strict'),crypto=require('crypto'),png=require('../Dove/js/png.js');
const [root,action='inspect']=process.argv.slice(2);
const read=f=>fs.readFileSync(p.join(root,f)),doc=k=>JSON.parse(read(k+'.json')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const plan=doc('request'),scene=doc('scene'),fd=scene.fd;
assert.equal(plan.kind,'ruler');assert.equal(plan.plan.settings.length,10);assert.equal(scene.width,1080);assert.equal(scene.height,144);
const q=(v,n)=>v.slice().sort((a,b)=>a-b)[Math.ceil(v.length*n)-1];
function audit(side){
 const records=String(read(side+'.jsonl')).trim().split(/\r?\n/).map(JSON.parse);
 const rows=records.filter(t=>t.type==='ready'),sent=records.filter(t=>t.type==='sent');
 if(action==='final')assert.equal(rows.length,sent.length);else assert(sent.length-rows.length>=0&&sent.length-rows.length<=1);
 const opacity=[],duplicate=[],jumps=[],dark=[],hashes=new Map(),samples=[];
 let maxX=0,maxSpeed=0;
 for(const [i,r] of rows.entries()){
  assert.equal(i,r.index);assert.equal(i,sent[i].index);assert.equal(r.frame,sent[i].frame);assert(Math.abs(r.time-r.frame*fd)<1e-8);
  if(side==='live')assert.equal(r.frame,i);
  const b=read(p.join(side,r.name));assert.equal(sha(b),r.sha);assert.equal(b.length,r.bytes);assert.ok(png.complete(b));
  const pic=png.decode(b),W=pic.width,H=pic.height,c=pic.channels;
  assert.equal(W,1080);assert.equal(H,144);assert.equal(c,4);assert.equal(pic.depth,8);
  const h=sha(pic.data);if(hashes.has(h))duplicate.push([hashes.get(h),r.frame]);hashes.set(h,r.frame);
  let sw=0,xw=0,L=0,minAlpha=255;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const k=(y*W+x)*c;
   minAlpha=Math.min(minAlpha,pic.data[k+3]);
   if(y<36||y>=108)continue;
   const red=pic.data[k],green=pic.data[k+1],blue=pic.data[k+2],w=Math.max(0,red-Math.max(green,blue)-12);
   L+=.2126*red+.7152*green+.0722*blue;sw+=w;xw+=(x+.5)*w;
  }
  if(minAlpha!==255)opacity.push([r.frame,minAlpha]);
  if(!sw||!L)dark.push(r.frame);
  const pos=sw?xw/sw:0,err=pos-40-r.frame,prev=samples.at(-1),vel=prev?(pos-prev.pos)/(r.frame-prev.frame):1;
  maxX=Math.max(maxX,Math.abs(err));maxSpeed=Math.max(maxSpeed,Math.abs(vel-1));
  if(Math.abs(vel-1)>.3)jumps.push([r.frame,vel]);
  samples.push({...r,pixels:h,pos,err,vel,luma:L/(W*72)});
 }
 const lat=samples.map(x=>x.ms),events=plan.plan.settings.map(({frame})=>{
  const span=samples.filter(r=>r.frame>=frame-50&&r.frame<frame+50);
  if(!span.length||!span.find(x=>x.frame===frame))return null;
  const top=span.reduce((x,y)=>x.luma>=y.luma?x:y);
  return {target:frame,peak:top.frame,offset:top.frame-frame,tied:span.filter(t=>Math.abs(t.luma-top.luma)<1e-9).map(t=>t.frame),
    min:Math.min(...span.map(r=>r.luma)),max:top.luma,delta:top.luma-Math.min(...span.map(r=>r.luma)),at:span.find(t=>t.frame===frame).luma};
 }).filter(Boolean);
 const summary={side,n:samples.length,maxX,maxSpeed,opacity,duplicate,jumps,dark,events,p50:q(lat,.5),p95:q(lat,.95),p99:q(lat,.99),max:Math.max(...lat)};
 console.log(side,summary.n,'pos',maxX,'d',maxSpeed,'alpha',opacity.length,'same',duplicate.length,'jumps',jumps.length,'peaks',events.map(e=>e.offset),'P50/95/99/max',summary.p50,summary.p95,summary.p99,summary.max);
 return {summary,samples};
}
const live=audit('live');
if(action==='final'){
 const sub=audit('sub'),samples=live.samples,cmp=sub.samples.filter(r=>Number.isInteger(r.frame)).map(r=>({f:r.frame,match:samples[r.frame].pixels===r.pixels}));
 const cards=plan.plan.settings.map(s=>doc('card-'+s.frame));
 const result={id:plan.id,version:plan.content,epoch:scene.epoch,fd,plan:sha(read('request.json')),cards:cards.map(c=>[c.frame,c.uid,c.preset]),live,sub,cmp};
 fs.writeFileSync(p.join(root,'ruler-inspection.json'),JSON.stringify(result,null,1),{flag:'wx'});
 const s=live.summary;
 assert.equal(s.n,1000);assert.equal(sub.summary.n,90);assert.equal(cmp.length,10);assert(cmp.every(q=>q.match));
 assert.equal(s.opacity.length+s.duplicate.length+s.jumps.length+s.dark.length,0);
 assert(s.maxX<.3);assert.equal(s.events.length,10);assert(s.events.every(e=>e.offset===0&&e.delta>1));
}
