'use strict';
// Input records are immutable. Compare one ordered film against the corresponding historical raster hashes.
// Compute fresh decoded pixel hashes per unique byte pair. Keep every occurrence, including held source frames.
const fs=require('fs'),p=require('path'),a=require('assert/strict'),cp=require('child_process'),crypto=require('crypto');
const [where,prev,op='inspect',alias='audit']=process.argv.slice(2),root=p.resolve(where);
a.match(alias,/^[a-z0-9-]+$/);
const file=f=>p.join(root,f),parse=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')),doc=f=>parse(file(f+'.json'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const hash=f=>sha(fs.readFileSync(f));
const request=doc('request'),scene=doc('scene'),{id,content,kind,plan,tag}=request;
a.ok(kind==='turn'||kind==='night');a.equal(scene.frames,plan.count);a.equal(scene.start,108000);a.equal(scene.depth,8);
a.deepEqual([scene.width,scene.height,scene.factor],[2160,3840,[1,1]]);a.ok(Math.abs(scene.fd-100/2997)<1e-10);
const night=kind==='night',total=night?1000:1016,previous=night?parse(p.join(prev,'night-master.json')):parse(p.join(prev,'ae123','timeline.json'));
const old=night?previous.frames:Array.from({length:10},(_,i)=>parse(p.join(prev,'ae123','segment-'+i+'.json')).data).flat();
a.equal(old.length,total);
const expected=old.map((z,i)=>{
 a.equal(night?z.f:z.frame,i);a.equal(night?z.display:z.displayFrame,108000+i);
 const ref=night?z.plain.rgba:z.plain.sha,dest=night?z.dove.rgba:z.dove.sha;
 for(const s of [ref,dest])a.match(s,/^[a-f0-9]{64}$/);
 return {f:i,ref,dest,planned:night?z.effect:z.card,oldDY:night?z.delta:z.dY};
});
const log=side=>fs.readFileSync(file(side+'.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
function records(side,requireEnd=true){
 const all=log(side),frames=all.filter(t=>t.type==='ready'),sent=all.filter(t=>t.type==='sent');
 if(requireEnd){
  a.equal(all.at(-1).type,'end');a.equal(frames.length,total);a.equal(frames.length,sent.length);
  a.equal(all.at(-1).after.epoch,scene.epoch);
 }
 for(const [i,r] of frames.entries()){
  a.equal(r.index,i);a.equal(r.frame,i);a.equal(sent[i].epoch,scene.epoch);a.equal(sent[i].index,i);a.equal(sent[i].frame,i);
  a.equal(r.name,'frame-'+String(i).padStart(4,'0')+'.png');
  a.equal(r.depth,8);a.equal(r.channels,6);
  a.ok(Math.abs(r.time-i*scene.fd)<1e-8);
 }
 return frames;
}
function stats(v){
 if(!v.length)return {n:0};
 const z=v.slice().sort((a,b)=>a-b),q=k=>z[Math.ceil(k*z.length)-1];
 return {n:z.length,avg:z.reduce((a,b)=>a+b,0)/z.length,p50:(z[(z.length-1)>>1]+z[z.length>>1])/2,p95:q(.95),p99:z.length>=100?q(.99):null,max:z.at(-1)};
}
function spans(ns){
 const result=[];
 for(const n of ns){if(result.length&&result.at(-1)[1]+1===n)result.at(-1)[1]=n;else result.push([n,n]);}
 return result;
}
function profile(rows){
 const keys=new Map(),groups=[];
 for(const r of rows){
  const id=r.batchId||('single-'+r.index),scope=!night&&r.frame>=469?'empty':'visible';
  if(!keys.has(id)){const entry={scope,id,from:r.index,to:r.index,n:0,ms:r.groupMs??r.ms,ack:r.ack,files:[]};keys.set(id,entry);groups.push(entry);}
  const g=keys.get(id);a.equal(g.ms,r.groupMs??r.ms);a.equal(g.ack,r.ack);if(g.scope!==scope)g.scope='mixed';
  g.to=r.index;g.n++;g.files.push(r.ms);
 }
 const total=groups.reduce((s,z)=>s+z.ms,0);
 const sets=new Map();
 for(const g of groups){
  const k=g.scope+'-'+g.n;
  if(!sets.has(k))sets.set(k,[]);
  sets.get(k).push(g);
 }
 const byGroup=Object.fromEntries([...sets].map(([key,blocks])=>[key,{
  blocks:blocks.length,frames:blocks.reduce((s,z)=>s+z.n,0),
  completionMs:stats(blocks.map(g=>g.ms)),firstFileMs:stats(blocks.map(g=>Math.min(...g.files))),
  hostAckMs:stats(blocks.map(g=>g.ack)),completionPerFrameMs:stats(blocks.map(g=>g.ms/g.n)),
  slowest:blocks.slice().sort((a,b)=>b.ms-a.ms).slice(0,4).map(g=>[g.from,g.to,g.ms,g.ack])
 }]));
 return {bytes:rows.reduce((s,z)=>s+z.bytes,0),time:{n:rows.length,groups:groups.length,waitMs:total,perFrameMs:total/rows.length},byGroup};
}
function load(side,r){
 const target=file(p.join(side,r.name)),st=fs.lstatSync(target);a.ok(st.isFile()&&st.nlink===1&&st.size===r.bytes);
 a.equal(hash(target),r.sha,target);
 return target;
}
const rows=records('raw',op!=='inspect'),raw=op==='raw'||op==='inspect';
const live=raw?null:records('live');
const exe=p.join(process.env.CARGO_TARGET_DIR,'release/dove-pixel-proof.exe'),mapped=new Map(),jobs=[],keys=[];
for(const [i,r] of rows.entries()){
 const key=r.sha+','+(raw?r.sha:live[i].sha);keys.push(key);
 const A=load('raw',r),B=raw?A:load('live',live[i]);if(!mapped.has(key)){mapped.set(key,jobs.length);jobs.push([A,raw||r.sha===live[i].sha?A:B]);}
}
const checks=[];
for(let pos=0;pos<jobs.length;pos+=40){
 const batch=jobs.slice(pos,pos+40);
 const out=cp.execFileSync(exe,[],{windowsHide:true,input:batch.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',maxBuffer:4*1024*1024});
 const got=out.trim().split(/\r?\n/).map(JSON.parse);a.equal(got.length,batch.length);
 for(const v of got){a.deepEqual([v.w,v.h],[2160,3840]);a.equal(v.visible.length,2);checks.push(v);}
 if(pos%200===0)console.log('verified',checks.length,jobs.length);
}
const frames=rows.map((r,i)=>{
 const k=keys[i],pair=mapped.get(k),v=checks[pair],target=expected[i];
 return {f:i,time:r.time,display:108000+i,old:target,raw:r.sha,render:raw?null:live[i].sha,pair,
  rawMatched:v.ref===target.ref,liveMatched:!raw&&v.dest===target.dest,...v};
});
const which=predicate=>frames.filter(predicate).map(z=>z.f);
const repeat=(v,i)=>i>0&&v.lit[0]>0&&v.ref===frames[i-1].ref;
const fxRepeat=(v,i)=>i>0&&v.lit[1]>0&&v.dest===frames[i-1].dest;
const summary={frames:rows.length,uniquePairs:jobs.length,timeBase:scene.fd,maxClockError:Math.max(...frames.map(r=>Math.abs(r.f-r.time/scene.fd))),
 raw:profile(rows),live:raw?null:profile(live),sourceBlank:spans(which(v=>v.lit[0]===0)),sourceTransparent:spans(which(v=>v.visible[0]===0)),
 nonEmpty:which(v=>v.lit[0]>0).length,sourceRepeats:which(repeat),oldSourceDifferences:which(v=>!v.rawMatched)};

const windows=[];
if(!raw){
 Object.assign(summary,{changed:spans(which(v=>v.any>0)),outsideCount:which(v=>!v.old.planned).length,
 outside:which(v=>v.any>0&&!v.old.planned),alpha:which(v=>v.alpha>0),drops:which(v=>v.drop>0),
 addedRepeat:which((v,i)=>fxRepeat(v,i)&&!repeat(v,i)),repeated:which(fxRepeat),black:which(z=>z.lit[0]>0&&z.lit[1]===0),
 addedWhite:which(v=>v.high>v.w*v.h*.98&&v.luma-v.dY<240),
 oldRenderDifferences:which(v=>!v.liveMatched)});
 for(const s of plan.settings){
  const card=doc('card-'+s.frame),r=card.active;
  a.equal(r.preset,s.id);a.equal(Math.round(r.anchor),s.frame);
  const inside=frames.filter(f=>f.old.planned===s.frame);
  a.equal(inside.length,12);
  const top=inside.slice().sort((x,y)=>y.dY-x.dY),peak=top[0],at=inside.find(x=>x.f===s.frame);
  const before=night?previous.peaks.find(z=>z.target===s.frame):previous.windows.find(z=>z.cue===s.frame);
  const event={cue:s.frame,id:s.id,uid:r.uid,measured:peak.f,delayed:peak.f-s.frame,dY:peak.dY,
   intended:r.peak,amount:r.master,direct:r.direct,sourceRange:[r.pre,r.post],duration:card.applied.durationFrames,
   actual:inside.map(t=>[t.f,t.dY,t.any,t.alpha,t.high,t.mae]),arrived:at.dY,
   margin:peak.dY-top[1].dY,oldPeak:night?before.measured:before.peak,oldDY:night?before.dY:before.deltaY,
   matches:inside.filter(q=>q.liveMatched).length,geometry:Math.round(r.pre)===inside[0].f&&Math.round(r.post)===inside.at(-1).f,
   cut:r.cut,measuredAtSource:r.info};
  windows.push(event);
 }
 summary.hit=windows.filter(v=>v.delayed===0&&v.margin>1e-8&&v.dY>0).length;
 summary.geometry=windows.filter(v=>v.geometry).length;
 summary.noNewArtifacts=!summary.outside.length&&!summary.alpha.length&&!summary.addedRepeat.length&&!summary.black.length&&!summary.addedWhite.length;
}
const result={id,kind,tag,content,created:new Date().toISOString(),script:hash(__filename),pixel:hash(exe),
 start:rows[0].at,end:live?.at(-1)?.at||rows.at(-1).at,
 history:night?'ae211, ae249 / night-master.json':'ae123 / segment-0..9.json',request:hash(file('request.json')),source:request.input,summary,windows,frames};
const small={...summary,raw:summary.raw.time,live:summary.live?.time};
for(const k of ['oldSourceDifferences','oldRenderDifferences','alpha','outside','drops','black','addedWhite','addedRepeat'])if(small[k])small[k]=[small[k].length,small[k].slice(0,12)];
console.log(JSON.stringify(small));console.log(JSON.stringify(windows.map(w=>[w.cue,w.measured,Number(w.arrived.toFixed(5)),w.margin.toFixed(4),w.matches])));
if(op!=='inspect'){
 a.ok(op==='raw'||op==='final');
 fs.writeFileSync(file(alias+'-'+op+'.json'),JSON.stringify(result),{flag:'wx'});
 a.equal(summary.frames,total);
 a.equal(summary.sourceRepeats.length,night?0:9);
 a.deepEqual(summary.sourceTransparent,night?[]:[[469,1015]]);
 a.equal(summary.nonEmpty,night?1000:469);
 if(!raw){
  a.equal(summary.outsideCount,night?880:968);
  a.ok(summary.noNewArtifacts);a.equal(summary.geometry,plan.settings.length);a.equal(summary.hit,plan.settings.length);
 }
}
