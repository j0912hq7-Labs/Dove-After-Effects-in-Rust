'use strict';
// Pixel report. Assert input manifests, actual host frames and the specific
// control that was changed, with a separate row per trial. No host API here.
const fs=require('fs'),p=require('path'),cp=require('child_process'),crypto=require('crypto'),a=require('assert/strict');
const [root,content,prev,mark='silk6',primary='trial2',repeat='trial3',swap='none',outTag=mark]=process.argv.slice(2);
for(const k of [content,mark,primary,repeat,swap,outTag])a.match(k,/^[a-z0-9-]+$/);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,''));
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const load=(tag,n)=>read(p.join(root,'silk',content,'silk-'+tag+'-'+n+'.json'));
const historical=read(p.join(prev,'ae407-frames.json'));a.equal(historical.content,'1998a2e0');
const old=new Map(historical.images.filter(x=>x.folder==='review').map(x=>[x.f,x.sha]));
const tags=['smart','pip','bright','flash','portal','mist'];
const shots=t=>p.join(root,'images',content,t+'.png');
const check=(im,f)=>{a.equal(im.width,2160);a.equal(im.height,3840);a.match(im.key,/^[a-z0-9A-Z_-]+$/);a.equal(im.frame,f);let key=shots(im.key);a.equal(sha(key),im.sha);return key};
const jobs=[],records=[],rows=[],same=[],controls=[],button=[],permutations=[],rawData={};
const diff=(x,y,info)=>{jobs.push(JSON.stringify([x,y]));records.push(info);return info};
function audit(r){
 const tag=r.tag;
 a.equal(r.content,content);a.ok(r.pass&&r.modeReset);a.equal(r.stage,'complete');
 a.equal(r.meta.live.preset,tag);a.equal(r.meta.live.params.master,100);
 a.equal(r.host.frame,61);a.equal(r.host.instances[0].uid,r.meta.live.uid);
 a.equal(r.enhanced.picture,'sequence');const m=r.enhanced.data;
 a.equal(m.verifiedManifest,m.sha.manifest);a.equal(sha(m.manifest),m.sha.manifest);
 const mf=read(m.manifest);a.deepEqual(mf.frames,[55,66]);a.equal(mf.cutFrame,61);
 mf.input.forEach((x,i)=>{a.equal(x.frame,i+55);a.equal(x.sha256,sha(shots('raw-'+x.frame)))});
 const seq={};for(const k of ['mask','motion','depth','dist']){
  const z=r.enhanced.items[k];a.equal(z.still,false);a.equal(Math.round(z.duration*z.fps),12);
  const list=mf.outputs[k];a.equal(list.length,12);
  const hashes=list.map((q,i)=>{a.equal(q.frame,i+55);a.equal(q.file,k+'/'+k+'_'+String(q.frame).padStart(6,'0')+'.png');a.equal(q.sha256,sha(p.join(m.dir,q.file)));return q.sha256;});
  seq[k]={n:hashes.length,unique:new Set(hashes).size,hashes};
 }
 const tx=r.applied.timings.filter(t=>t.action==='build').at(-1);
 a.ok(tx&&tx.hostMs);
 const workers=r.applied.worker.stats.filter(x=>x.jobId===r.meta.live.uid);
 const active=r.on.at(0);a.equal(r.on.length,10);
 rows.push({tag,trial:r.trial,reused:r.reused,level:[r.meta.live.params.levelsLow,r.meta.live.params.levelsHigh],bind:r.build,firstTen:r.firstSequence,firstWrite:active.ms,host:tx.hostMs,worker:workers,progress:r.progress,series:seq});
 for(const [key,v] of Object.entries(r.variations)){
  for(const [stage,s] of [['edit',v.edit],['restore',v.restore]]){
   a.equal(s.live.uid,r.meta.live.uid);a.equal(s.live.params[key],s.n);
   if(s.buttons){a.equal(s.buttons.filter(x=>x[1]&&x[2]==='true'&&x[0].includes(key==='useMotion'?'运动引导':'保护主体')).length,1);button.push({tag,key,stage,n:s.n,trial:r.trial,buttons:s.buttons})}
  }
  a.equal(v.back.sha,r.on[5].sha);check(v.back,61);
 }
 return r;
}
for(const tag of tags){
 const r=audit(load(tag,primary)),q=read(p.join(root,'matrix',content,mark,tag+'.json'));a.ok(q.complete);a.equal(q.content,content);
 a.equal(q.live.params.master,100);a.equal(q.live.enhanced,false);a.equal(q.live.anchor,r.meta.live.anchor);
 const changed=Object.keys(q.live.params).filter(k=>JSON.stringify(q.live.params[k])!==JSON.stringify(r.meta.live.params[k]));
 rawData[tag]={ordinaryParams:q.live.params,enhancedParams:r.meta.live.params,diff:changed,ordinaryBuildMs:q.panel.time};
 a.equal(q.live.params.durationFrames,r.meta.live.params.durationFrames);a.equal(q.live.cut,r.meta.live.cut);
 a.equal(r.resetPeak.sha,r.on[5].sha);check(r.resetPeak,61);
 for(let j=0;j<10;j++){
  const f=j+56,base=shots('raw-'+f),orig=sha(base);
  const on=check(r.on[j],f),plain=check(q.images.find(y=>y.frame===f&&y.phase==='on'),f),off=check(r.zero[j],f);
  a.equal(sha(off),orig);a.equal(sha(check(q.images.find(y=>y.frame===f&&y.phase==='zero'),f)),orig);
  const hfile='silk-'+tag+'-on-'+f+'.png',h=p.join(prev,'review-local/ae407-images',hfile);
  a.equal(sha(h),old.get(hfile),hfile);
  const o={tag,f,vsPlain:diff(plain,on,{}),vsOrig:diff(base,on,{}),historicalFile:r.on[j].sha===old.get(hfile),sha:r.on[j].sha};
  if(!o.historicalFile)o.vs407=diff(h,on,{});same.push(o);
 }
 for(const [key,v] of Object.entries(r.variations)){
  const samples=v.samples.map(x=>diff(check(r.on[x.frame-56],x.frame),check(x,x.frame),{frame:x.frame}));
  controls.push({tag,key,from:v.restore.n,to:v.edit.n,samples});
 }
 if(swap!=='none'){
  const s=audit(load(tag,swap));a.equal(s.source,r.source);
  for(let i=0;i<10;i++)a.equal(s.on[i].sha,r.on[i].sha,'same input before guide shuffle '+tag);
  for(const [way,v] of Object.entries(s.shuffle)){
   a.ok(v.restore.restored);a.equal(v.restore.numItems,s.host.items);
   const samples=v.samples.map(x=>diff(check(s.on[x.frame-56],x.frame),check(x,x.frame),{frame:x.frame}));
   for(const x of v.back)a.equal(x.sha,s.on[x.frame-56].sha);
   permutations.push({tag,way,samples});
  }
 }
}
if(repeat!=='none'){
 const r=audit(load('smart',repeat)),base=load('smart',primary);
 for(const which of ['on','zero'])a.deepEqual(r[which].map(x=>x.sha),base[which].map(x=>x.sha));
 for(const [key,v] of Object.entries(r.variations)){const b=base.variations[key];a.deepEqual(v.samples.map(x=>x.sha),b.samples.map(x=>x.sha));a.equal(v.back.sha,b.back.sha)}
}
const buf=cp.execFileSync(p.join(process.env.CARGO_TARGET_DIR,'release','dove-pixel-proof.exe'),[],{input:jobs.join('\n')+'\n',windowsHide:true,encoding:'utf8',maxBuffer:32*1024*1024});
const result=buf.trim().split(/\r?\n/).map(s=>JSON.parse(s));a.equal(result.length,jobs.length);
result.forEach((obj,i)=>Object.assign(records[i],obj));
const alpha=x=>x.filter(y=>y.alpha).length,changed=x=>x.filter(y=>y.any).length;
const summary={content,primary,mark,repeat,swap,on:same.length,zero:same.length,restored:tags.length,historicSHA:same.filter(t=>t.historicalFile).length,vsPlain:changed(same.map(t=>t.vsPlain)),alpha:alpha(same.map(t=>t.vsOrig)),controlGroups:controls.length,controlFrames:changed(controls.flatMap(t=>t.samples)),buttons:button.length,allAlpha:alpha(result)};
const dest=p.join(root,'measurements',content,outTag);fs.mkdirSync(dest,{recursive:true});
const product={summary,rows,controls,button,rawData,same,permutations};
fs.writeFileSync(p.join(dest,'silk-report.json'),JSON.stringify(product,null,1),{flag:'wx'});console.log(summary);
for(const tag of tags){const x=same.filter(t=>t.tag===tag);console.log(tag,changed(x.map(t=>t.vsPlain)),x.map(t=>t.vsPlain.mae.toFixed(4)).join(','),rawData[tag].diff)}
for(const x of permutations)console.log(x.tag,x.way,changed(x.samples),alpha(x.samples));
