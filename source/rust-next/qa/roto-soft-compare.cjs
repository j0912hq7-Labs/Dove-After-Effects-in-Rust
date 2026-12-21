'use strict';
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),h=require('node:crypto');
const base=process.argv[2],sha=f=>h.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),get=(version,tag)=>p.join(base,'ae501/studio',version,tag),tests=[];
for(let [b,c,k] of [['rp09','rp14','0'],['rp10','rp15','3'],['rp11','rp16','2'],['rp12','rp13','2']]){
 const prev=get('133c51b7',b),cur=get('9e6eeb4f',c),card='roto-'+k;
 const item={card,b,c,phases:[],renders:[]};
 for(let t of fs.readdirSync(cur)){
  if(!t.startsWith(card+'--')||t.includes('--png'))continue;
  let [r,y]=[prev,cur].map(dir=>JSON.parse(fs.readFileSync(p.join(dir,t,'apply.receipt.json'))).data);
  if(!y.raw?.hashes)continue;
  const names=Object.keys(y.raw.hashes).sort(),changes=names.filter(f=>r.raw.hashes[f]!==y.raw.hashes[f]);
  a.deepEqual(names,Object.keys(r.raw.hashes).sort());
  let side=y.raw.sides;const identity=z=>Object.fromEntries(Object.entries(z).map(([s,q])=>[s,q.map(x=>x.center>.5?1:0).join('')]));
  const last=identity(side),first=identity(r.raw.sides);
  const v={step:t.split('--')[1],frames:y.meta.frames,was:first,now:last,files:names.length,changed:changes};
  if(y.code)v.event=y.code;
  console.log(b,c,v.step,names.length,changes.length,last.a,last.b);
  item.phases.push(v);
 }
 for(let f of fs.readdirSync(p.join(cur,card)).filter(f=>f.endsWith('.png'))){
  const before=sha(p.join(prev,card,f)),after=sha(p.join(cur,card,f));
  item.renders.push({f,before,after,same:before===after});
 }
 console.log(card,item.renders.length,item.renders.filter(x=>x.same).length);tests.push(item);
}
const out=p.join(base,'studio/rig/visual-peak/rp13-16-hash.json');
const bytes=JSON.stringify({baseline:'133c51b7',trial:'9e6eeb4f',tests},null,2)+'\n';
if(!fs.existsSync(out))fs.writeFileSync(out,bytes,{flag:'wx'});a.equal(fs.readFileSync(out,'utf8'),bytes);console.log(sha(out));