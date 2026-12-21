'use strict';
// Read only. Cross-check the intent, released wrapper, live binding, image bytes,
// removal, project and pressure records independently of the operator log.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const [id,revision,tag,trace='long-bench',compare='']=process.argv.slice(2);
for(const k of [id,tag,trace])a.match(k,/^[\w-]+$/);
a.match(revision,/^[a-f0-9]{8}$/);
const root=p.join(process.env.DOVE_LAB,id);
let source=p.join(root,'pending');
if(process.env.DOVE_WRITE_LOCAL==='0'){
 const config=JSON.parse(fs.readFileSync(p.join(root,'cep-stage.json')));
 a.equal(config.run,id);a.equal(config.content,revision);a.match(config.zip,/^[0-9a-f]{64}$/);
 source=p.resolve(__dirname,'../../../../3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust',id);
 a.equal(source,config.proof);a.equal(config.output,root);
}
const folder=p.join(source,'phase',revision,tag),
 imgs=p.join(source,'images',revision),sum=b=>crypto.createHash('sha256').update(b).digest('hex'),
 read=key=>JSON.parse(fs.readFileSync(p.join(folder,key+'.json'),'utf8')),cfg=read('config'),rows=[],fingerprints={},groups={},used=new Set();
a.equal(cfg.content,revision);a.equal(cfg.id,id);a.equal(cfg.tag,tag);
const ord=x=>Array.isArray(x)?x.map(ord):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,ord(x[k])])):x;
const digest=x=>sum(JSON.stringify(ord(x)));
const round=x=>Math.round(x*1000)/1000;
function stages(e) {
 let prev=0,o={};for(const [k,ms] of e.hostMs){a.ok(ms>=prev);o[k]=ms-prev;prev=ms;}
 return o;
}
function stats(seq){
 const v=seq.slice().sort((x,y)=>x-y),n=seq.length;a.ok(n&&v.every(Number.isFinite));
 return {n,min:round(v[0]),median:round(.5*(v[(n-1)>>1]+v[n>>1])),p95:n>=20?round(v[Math.ceil(.95*n)-1]):null,
 p99:n>=100?round(v[Math.ceil(.99*n)-1]):null,max:round(v[n-1])};
}
function bytes(path,s,w,h){
 const png=fs.readFileSync(path);a.equal(sum(png),s);a.equal(png.readUInt32BE(16),w);a.equal(png.readUInt32BE(20),h);
}
const expected={view:[],peak:[61],three:[59,61,63],all:[61,60,62,59,63,58,64,57,65,56]}[cfg.capture];
let lastEnd=0;
for(const [i,entry] of cfg.batch.entries()){
 const k=String(i).padStart(3,'0'),start=read(k+'-intent'),b=read(k+'-built'),remove=read(k+'-remove'),r=read(k);
 a.equal(i,r.index);a.deepEqual(entry,start.s);a.deepEqual(b.s,entry);a.equal(r.name,entry.name);a.equal(r.type,entry.type);
 a.equal(r.r,entry.r);a.equal(start.token,r.token);a.equal(remove.uid,r.uid);a.equal(remove.id,r.hostId);
 for(const s of [start.before,r.after]){
  a.equal(s.sha,cfg.clean.sha);a.equal(s.app.depth,8);a.equal(s.q.comp,2);a.equal(s.q.frame,61);a.equal(s.q.layers,47);
  a.equal(s.q.content,revision);a.equal(s.q.items,cfg.clean.q.items);a.equal(s.q.instances.length,0);a.equal(s.rust,cfg.clean.rust);
  a.equal(s.app.epoch,cfg.clean.app.epoch);a.ok(!s.app.rendering&&!s.app.queue&&!s.app.test);
 }
 a.equal(remove.epoch,cfg.clean.app.epoch);a.equal(b.stateNow.projectKey,cfg.clean.app.epoch);
 a.ok(lastEnd<Date.parse(start.at)&&Date.parse(start.at)<Date.parse(b.at)&&Date.parse(b.at)<=Date.parse(remove.at)&&Date.parse(remove.at)<Date.parse(r.end));lastEnd=Date.parse(r.end);
 const {mark:m,hook:h,images,probeImage:l,builder,prep,peak}=r;
 a.deepEqual(b.mark,m);a.deepEqual(h,b.hook);a.deepEqual(b.probeImage,l);
 if(h){
  a.equal(h.token,start.token);a.equal(h.used,1);a.ok(h.active);a.equal(h.actual,r.type==='B');
  a.ok(h.after===false&&h.before===false&&h.closed===false);
  if(r.type==='D'||r.type==='E'){a.ok(h.planned>0);a.equal(h.realized,r.type==='D'?0:h.planned);}
 }else a.equal(r.type,'C');
 a.ok(m.trusted&&m.visible&&!m.hidden&&m.feedback<=m.bound&&m.displayed===61&&m.firstReady<=m.render&&m.render>=m.bound);
 a.deepEqual([l.w,l.h],m.size);bytes(p.join(folder,k+'-view.png'),l.sha,l.w,l.h);
 for(const e of [prep,builder,peak]){
  a.equal(e.frame,61);a.ok(e.code===''&&!e.query);a.deepEqual(b.rust.findLast(q=>q.action===e.action),e);
  a.ok(!used.has(e.id));used.add(e.id);
 }
 a.equal(b.snap.live.uid,r.uid);a.equal(b.snap.live.id,r.hostId);a.equal(b.snap.live.preset,r.name);a.equal(b.snap.live.params.master,100);
 a.equal(b.stateNow.bound.uid,r.uid);a.equal(b.stateNow.bound.targetId,r.hostId);
 const keys={params:digest(b.snap.live.params),fields:Object.keys(b.snap.live.params).length,view:l.sha,png:{},inF:b.snap.live.inF,outF:b.snap.live.outF};
 a.deepEqual(images.map(x=>x.frame),expected);
 for(const x of images){
  a.equal(x.key,'phase-'+tag+'-'+k+'-'+x.frame);a.equal(x.layers,48);a.equal(x.width,2160);a.equal(x.height,3840);
  bytes(p.join(imgs,x.key+'.png'),x.sha,2160,3840);keys.png[x.frame]=x.sha;
 }
 if(fingerprints[r.name])a.deepEqual(keys,fingerprints[r.name]);else fingerprints[r.name]=keys;
 const patch=m.patches.find(v=>v[1].includes('搭建')),values={feedback:m.feedback,editable:m.bound,decoded:m.load,ready:m.firstReady,raf:m.render,viewAfterEditable:m.render-m.bound,
 prepare:prep.totalMs,build:builder.totalMs,preview:peak.totalMs,save4K:images.reduce((n,q)=>n+q.ms,0),
 beforeBuild:patch?patch[0]:m.bound-builder.totalMs,prepareRust:prep.rustMs,buildRust:builder.rustMs,removeSave:Date.parse(r.end)-Date.parse(remove.at)};
 if(h){values.body=h.body;values.guard=h.release-h.body;}
 for(const [stage,ms] of Object.entries(stages(builder)))values['build_'+stage]=ms;
 for(const key of Object.keys(values))values[key]=round(values[key]);
 const row={i,at:start.at,end:r.end,card:r.name,type:r.type,pair:r.r,...values};rows.push(row);
 const key=r.name+'-'+r.type;if(!groups[key])groups[key]=[];groups[key].push(values);
}
const resourcePath=p.join(root,'perf-'+trace+'.tsv'),traceRows=fs.readFileSync(resourcePath,'utf8').trim().split(/\r?\n/).map(s=>s.split('\t')),header=traceRows.shift();
const samples=traceRows.filter(q=>q.length===header.length&&q[2]===revision&&Date.parse(q[0])>=Date.parse(cfg.created)&&Date.parse(q[0])<=lastEnd);
a.ok(samples.length);const pressure={n:samples.length};
for(let i=4;i<header.length;i++)if(i!==10)pressure[header[i]]=stats(samples.map(q=>Number(q[i])));
const statsByGroup={};for(const [key,list] of Object.entries(groups)){
 statsByGroup[key]=Object.fromEntries(Object.keys(list[0]).map(k=>[k,stats(list.map(x=>x[k]))]));
}
if(compare){
 const prior=JSON.parse(fs.readFileSync(compare,'utf8'));a.equal(prior.source,cfg.clean.sha);
 for(const [id,f] of Object.entries(fingerprints)){
  const target=prior.fingerprints[id];a.equal(f.params,target.params);a.equal(f.view,target.view);
  for(const frame of Object.keys(f.png))if(target.png[frame])a.equal(f.png[frame],target.png[frame]);
 }
}
const result={version:1,tag,id,revision,source:cfg.clean.sha,pipeline:cfg.script,engine:cfg.clean.rust,runs:rows.length,
 distribution:'Median of observed values, nearest rank P95 if >=20, P99 if >=100. No hardware presentation timestamp. CEF rAF is an upper bound on decoded-view readiness only.',
 statsByGroup,pressure,fingerprints,rows};
const keys=[...new Set(rows.flatMap(x=>Object.keys(x)))];
for(const [ext,value] of [['json',JSON.stringify(result,null,1)],['csv',[keys.join(','),...rows.map(x=>keys.map(k=>x[k]??'').join(','))].join('\r\n')]]){
 const file=p.join(folder,'review.'+ext);
 if(fs.existsSync(file))a.equal(fs.readFileSync(file,'utf8'),value);else fs.writeFileSync(file,value,{flag:'wx'});
}
console.log(tag,rows.length,Object.keys(fingerprints),pressure.n);
for(const [key,s] of Object.entries(statsByGroup))console.log(key,JSON.stringify({feedback:s.feedback,editable:s.editable,body:s.body,raf:s.raf}));
