'use strict';
// Offline quality controls on the original two 36-frame plates and on a
// generated release. Deliberately does not call d.config(), host or UI APIs.
const a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const d=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
const {layout,resize,convert,delta,sheet,correlation}=require('./studio-pixels.cjs');
const {values,crop}=require('./studio-evaluate.cjs');
const imp=require('./studio-import.cjs'),atlas=require('./studio-atlas.cjs');
const profiles=require('./chocolate-profile.cjs'),{geometry}=require('./studio-partition.cjs');
const {sha}=d;
function checks(channel,label){
 a(d.chocolate);profiles.pinned();a.match(label,/^[a-z0-9-]{1,48}$/);
 return d.child(d.reviewRoot,['checks',channel,label],true);
}
function keep(dir,leaf,data){
 a.match(leaf,/^[\w-]+\.(?:json|png)$/);
 const file=path.join(dir,leaf);
 if(!fs.existsSync(file))fs.writeFileSync(file,data,{flag:'wx',flush:true});
 d.regular(file);a.equal(sha(fs.readFileSync(file)),sha(data),'evidence already differs '+leaf);
 return {file:leaf,bytes:data.length,sha256:sha(data)};
}
function energy(rgb,width){
 a.equal(rgb.length%(3*width),0);
 let sum=0,n=0;
 for(let i=0;i<rgb.length;i++){
  if(i%(3*width)>=3){sum+=Math.abs(rgb[i]-rgb[i-3]);n++;}
  if(i>=width*3){sum+=Math.abs(rgb[i]-rgb[i-width*3]);n++;}
 }
 return sum/n;
}
function windows(){
 return {transition:Array.from({length:12},(_,n)=>n<6?12+n:36+12+n),
  camera:Array.from({length:12},(_,n)=>36+18+n)};
}
function plateCheck(){
 a(d.chocolate);
 const frames=d.source(),list=[],cells=[],seen=new Set(),tools=hashTools();
 let previous;
 for(const record of frames){
  const data=d.inspect(path.join(d.base,record.file),record,seen),input=d.compositionInput(png.decode(data),record.shot);
  const native=convert(input,true,false),rgb=resize(native.light),last=cells.at(-1);
  a.equal(native.translucent,0);
  list.push({...record,pixels:sha(native.rgb),cell:sha(rgb),stats:values(rgb),detail:energy(rgb,288),
   previous:record.frame===0?null:{cell:delta(last,rgb),native:delta(previous,native.rgb),correlation:correlation(previous,native.rgb)}});
  cells.push(rgb);previous=native.rgb;
 }
 a.equal(new Set(list.map(x=>x.cell)).size,72,'duplicate downsampled raw image');
 const slices=[],home=checks('plates',d.inputDigest.slice(0,16)+'-'+tools.slice(0,12));
 for(const [key,indices] of Object.entries(windows())){
  const data=sheet(indices.map(i=>cells[i])),decoded=png.decode(data);
  geometry(data,true);
  const order=indices.map((source,i)=>{
   const record=list[source];a.equal(sha(crop(decoded,i)),record.cell);
   return record.shot+record.frame;
  });
  slices.push({kind:key,order,...keep(home,key+'.png',data),
    estimate121Bytes:data.length*121,rgbaPerCard:layout.width*layout.height*4});
 }
 const report={schema:'dove-chocolate-plates-v1',sample:d.profile.sample,input:d.inputDigest,tools,layout,
  scope:'Synthetic source plates only. Not AE output, effect previews, or measured package size.',frames:list,slices};
 return {home,report,seal:keep(home,'plates.json',Buffer.from(JSON.stringify(report,null,2)+'\n'))};
}
function hashTools(){
 return sha(JSON.stringify(['chocolate-audit','chocolate-profile','chocolate-cover','studio-assets','studio-pixels','studio-evaluate',
  'studio-atlas','studio-import','studio-fixture','studio-ledger'].map(name=>sha(fs.readFileSync(path.join(__dirname,name+'.cjs'))))));
}
function read(folder,entry){
 const parts=entry.split('/'),leaf=parts.pop();a.match(leaf,/^[\w-]+\.(?:json|png|js|html)$/);
 const file=path.join(d.child(folder,parts),leaf);d.regular(file);return fs.readFileSync(file);
}
function verifyRecord(trace,proof){
 a(d.chocolate);imp.protectReview(trace);a.equal(trace.review,false);
 a.equal(trace.batches.length,1);
 const [batch]=trace.batches;
 a.equal(batch.identity,sha(JSON.stringify(proof)).slice(0,16));
 a.deepEqual(batch.tags,proof.tags);a.equal(batch.checked,121);
 a.equal(trace.sources.length,1);a.equal(proof.captureContent,trace.sources[0].content);
 a.equal(proof.source,profiles.pinned());a.deepEqual(proof.layout,layout);
 a.equal(proof.rawRGB,trace.raw);a.equal(proof.reviewOnly,false);a.deepEqual(proof.missing,[]);
 a.deepEqual(proof.cards.map(c=>c.id),trace.cards.map(c=>c.id));
 for(const [n,c] of proof.cards.entries()){
  const row=trace.cards[n];
  a.equal(row.batchIdentity,batch.identity);a.equal(row.captureContent,proof.captureContent);
  a.equal(row.reference,'references/'+row.captureContent+'-'+c.reference.slice('references/'.length));
  for(const [k,v] of Object.entries(c))if(k!=='reference')a.deepEqual(row[k],v,'native evidence mismatch '+c.id+' '+k);
 }
}
// Full replay is independent of the editable product snapshot and AE's
// current content ID. It only consumes the pinned 72 inputs, their private
// staged copy, native frame/receipt folders and the generated import.
function releaseCheck(tag){
 a(d.chocolate);a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
 const folder=d.child(d.reviewRoot,['atlas-review','imports','ae501',tag]);
 const manifest=JSON.parse(read(folder,'files.json'));
 const bytes=key=>{const raw=read(folder,key);a.equal(sha(raw),manifest[key],key);return raw;};
 const trace=JSON.parse(bytes('trace.json'));imp.protectReview(trace);
 const [batch]=trace.batches;a.match(batch.identity,/^[a-f0-9]{16}$/);
 const origin=bytes('origins/'+batch.identity+'.json');a.equal(sha(origin),batch.audit);
 const proof=JSON.parse(origin);verifyRecord(trace,proof);
 const cfg={run:'ae501',proof:path.resolve(profiles.root,'..','ae501'),content:proof.captureContent};
 const select=Object.entries(proof.picks).map(([id,tag])=>id+'='+tag).join(',')||undefined;
 const pack=atlas.candidate(cfg,proof.tags,'all',d.stage(null,false),{select});
 a.equal(pack.report.rawRGB,trace.raw);a.deepEqual(pack.report.contexts,proof.contexts);
 a.deepEqual(pack.report.cards,proof.cards,'a native input or downsampling result changed');
 const idx=imp.scriptFor(trace.cards);
 a.equal(sha(idx),trace.script);a.deepEqual(idx,bytes('overlay/Dove/js/card-previews.js'));
 const cards=[],images=new Set();let sum=0;
 for(const c of trace.cards){
  const review=bytes('review/'+c.file),image=bytes('overlay/Dove/'+c.file);
  geometry(image,true);a.deepEqual(review,image);a.deepEqual(image,pack.files.get(c.file));
  a.equal(sha(image),c.sha256);a.equal(image.length,c.bytes);
  images.add(c.sha256);sum+=image.length;
  const raw=bytes('review/'+c.reference),original=proof.cards[cards.length];
  a.deepEqual(raw,pack.files.get(original.reference));a.equal(sha(raw),c.referenceSha256);
  const picture=png.decode(image),ref=png.decode(raw);
  imp.validateCells(c,picture);
  const samples=c.frames.map((f,n)=>{
   const rgb=crop(picture,n),reference=crop(ref,n);
   return {i:f.i,alpha:f.alpha,cell:f.cell,detail:energy(rgb,layout.cell[0]),mae:delta(rgb,reference).mae,
    ...((n===0||n===11||f.i===c.peak||n===c.cover)?{stats:values(rgb)}:{})};
  });
  cards.push({id:c.id,name:c.name,kind:c.kind,tag:c.tag,first:c.first,last:c.last,peak:c.peak,cover:c.first+c.cover,sha256:c.sha256,bytes:image.length,samples});
 }
 a.equal(images.size,121);
 const tools=hashTools(),home=checks('release',tag+'-'+sha(bytes('trace.json')).slice(0,12)+'-'+tools.slice(0,12));
 const report={schema:'dove-chocolate-replay-v1',sample:d.profile.sample,input:d.inputDigest,
  render:proof.captureContent,trace:sha(bytes('trace.json')),script:trace.script,tools,layout,bytes:sum,
  frames:cards.reduce((n,c)=>n+c.samples.length,0),cards};
 return {home,report,seal:keep(home,'replay.json',Buffer.from(JSON.stringify(report,null,2)+'\n'))};
}
module.exports={plateCheck,releaseCheck,verifyRecord,windows,energy,keep,checks};
if(require.main===module){
 const [op,tag,...extra]=process.argv.slice(2);a.equal(extra.length,0);a(d.chocolate,'use chocolate-qa.cjs');
 if(op==='plates'){
  a.equal(tag,undefined);
  const {home,seal,report}=plateCheck();
  console.log({home,seal,sourceFrames:report.frames.length,slices:report.slices,minimumMotion:Math.min(...report.frames.filter(r=>r.previous).map(r=>r.previous.cell.mae))});
 }else{
  a.equal(op,'release');
  const {home,seal,report}=releaseCheck(tag);
  console.log({home,seal,render:report.render,bytes:report.bytes,cards:report.cards.length,frames:report.frames});
 }
}
