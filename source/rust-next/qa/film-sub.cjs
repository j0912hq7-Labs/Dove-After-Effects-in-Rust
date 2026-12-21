'use strict';
// Compare each fractional cue against its own source time. A brighter camera
// angle and an effect's added light are separate observations.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto');
const [folder,alias='audit']=process.argv.slice(2);a.match(alias,/^[a-z0-9-]+$/);
const root=p.resolve(folder),doc=n=>JSON.parse(fs.readFileSync(p.join(root,n+'.json'),'utf8'));
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const {kind,id,content,plan,tag}=doc('request'),scene=doc('scene'),ref=doc(alias+'-final');
a.equal(ref.content,content);a.equal(ref.frames.length,plan.count);
const offsets=[-1.5,-.75,-.5,-.25,0,.25,.5,.75,1.5],frames=plan.settings.flatMap(s=>offsets.map(delta=>({delta,anchor:s.frame,frame:s.frame+delta,preset:s.id})));
function read(side){
 const all=fs.readFileSync(p.join(root,side+'.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
 const v=all.filter(r=>r.type==='ready');
 a.equal(all.at(-1).type,'end');a.equal(v.length,frames.length);a.equal(all.at(-1).after.epoch,scene.epoch);
 const sent=all.filter(z=>z.type==='sent');a.equal(sent.length,v.length);
 return v.map((z,i)=>{
  a.equal(z.index,i);a.equal(sent[i].index,i);a.equal(sent[i].epoch,scene.epoch);
  a.equal(z.frame,frames[i].frame);a.equal(z.name,'frame-'+String(i).padStart(4,'0')+'.png');
  a.ok(Math.abs(z.time/scene.fd-z.frame)<1e-7);
  const dest=p.join(root,side,z.name),st=fs.lstatSync(dest);a.ok(st.isFile()&&st.size===z.bytes&&st.nlink===1);
  a.equal(hash(dest),z.sha);
  return dest;
 });
}
const src=read('rawsub'),fx=read('sub'),binary=p.join(process.env.CARGO_TARGET_DIR,'release/dove-pixel-proof.exe');
const input=src.map((s,i)=>JSON.stringify([s,fx[i]])).join('\n')+'\n';
const results=cp.execFileSync(binary,[],{windowsHide:true,input,encoding:'utf8',maxBuffer:64*1024**2}).trim().split(/\r?\n/).map(JSON.parse);a.equal(results.length,src.length);
let alpha=0;
for(const [i,v] of results.entries()){
 a.deepEqual([v.w,v.h],[2160,3840]);const f=frames[i];Object.assign(f,v);
 if(v.alpha)alpha++;
 if(f.delta===0){a.equal(f.ref,ref.frames[f.frame].ref);a.equal(f.dest,ref.frames[f.frame].dest);}
}
const windows=plan.settings.map(s=>{
 const part=frames.filter(v=>v.anchor===s.frame),ts=part.find(v=>!v.delta),by=v=>part.slice().sort((a,b)=>b[v]-a[v]||Math.abs(a.delta)-Math.abs(b.delta));
 const exact=by('dY')[0],max=by('luma')[0];
 return {target:s.frame,id:s.id,absolutePeak:max.frame,deltaPeak:exact.frame,offset:exact.delta,
  maxMinusCenter:exact.dY-ts.dY,central:ts.dY,nearTies:part.filter(v=>exact.dY-v.dY<1e-7).map(v=>v.delta),
  points:part.map(v=>[v.delta,v.luma-v.dY,v.luma,v.dY,v.mae,v.alpha])};
});
const audit={kind,id,content,tag,created:new Date().toISOString(),epoch:scene.epoch,timeBase:scene.fd,script:hash(__filename),pixel:hash(binary),
 peakOffset:windows.filter(r=>r.offset!==0).length,alpha,windows,frames};
fs.writeFileSync(p.join(root,alias+'-sub.json'),JSON.stringify(audit),{flag:'wx'});
console.log(JSON.stringify({pairs:frames.length,alpha,windows:windows.map(w=>[w.target,w.absolutePeak,w.offset,w.maxMinusCenter,w.nearTies])}));