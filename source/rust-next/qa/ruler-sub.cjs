'use strict';
const fs=require('fs'),p=require('path'),a=require('assert/strict'),crypto=require('crypto'),png=require('../Dove/js/png.js');
const base=process.argv[2],read=k=>fs.readFileSync(p.join(base,k)),doc=k=>JSON.parse(read(k+'.json'));
const frames=side=>String(read(side+'.jsonl')).trim().split(/\r?\n/).map(JSON.parse).filter(x=>x.type==='ready');
const plan=doc('request'),scene=doc('scene'),audit=doc('ruler-inspection');
a.equal(plan.kind,'ruler');
function measure(side,r){
 const b=read(p.join(side,r.name));a.equal(crypto.createHash('sha256').update(b).digest('hex'),r.sha);
 const im=png.decode(b);a.equal(im.depth,8);a.equal(im.channels,4);
 let y=0,u=0,w=0,L=0;
 for(let j=36;j<108;j++)for(let i=0;i<1080;i++){
  const k=(1080*j+i)*4,m=im.data;
  const q=Math.max(0,m[k]-Math.max(m[k+1],m[k+2])-12),v=.2126*m[k]+.7152*m[k+1]+.0722*m[k+2];
  a.equal(m[k+3],255);
  w+=q;u+=(i+.5)*q;y+=v;if(i<16)L+=v;
 }
 return {y:y/(1080*72),ref:L/(16*72),pos:u/w,err:u/w-r.frame-40};
}
const ref=frames('ref'),sub=frames('sub'),events=[];
a.equal(sub.length,90);a.equal(ref.length,90);
for(const [i,e] of plan.plan.settings.entries()){
 const card=doc('card-'+e.frame),rows=[];
 for(let j=i*9;j<(i+1)*9;j++){
  const l=ref[j],r=sub[j];
  a.equal(l.frame,r.frame);a.equal(l.ref.uid,card.uid);a.equal(l.ref.target,card.active.id);a.equal(l.ref.comp,scene.layers[0][1]);
  a.equal(audit.sub.samples[j].sha,r.sha);
  const raw=measure('ref',l),active=measure('sub',r);
  rows.push({frame:l.frame,offset:l.frame-e.frame,raw,active,amount:l.ref.amount,dY:active.y-raw.y,flat:active.ref-raw.ref,dX:active.pos-raw.pos});
 }
 const peaks={};
 for(const k of ['amount','flat','dY']){
  const y=rows.map(r=>r[k]),m=Math.max(...y);
  peaks[k]={max:m,excess:m-rows[4][k],ties:rows.filter(r=>m-r[k]<1e-6).map(r=>r.offset)};
 }
 const maxX=Math.max(...rows.map(r=>Math.abs(r.dX)));
 events.push({target:e.frame,peaks,maxX,rows});
}
const summary={directPeak:events.filter(e=>e.peaks.amount.excess<1e-8).length,flatPeak:events.filter(e=>e.peaks.flat.excess<1e-6).length,
 dYPeak:events.filter(e=>e.peaks.dY.excess<1e-6).length,dX:Math.max(...events.map(e=>e.maxX)),maxLumOvershoot:Math.max(...events.map(e=>e.peaks.dY.excess))};
console.log(summary);console.table(events[0].rows.map(r=>[r.offset,r.amount,r.flat,r.dY,r.dX].map(v=>Number(v.toFixed(6)))));
fs.writeFileSync(p.join(base,'ruler-sub-inspection.json'),JSON.stringify({content:plan.content,summary,events},null,1),{flag:'wx'});
