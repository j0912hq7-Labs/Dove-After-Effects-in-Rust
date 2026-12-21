'use strict';
// Pure disk-only candidate builder. It never connects to AE and never
// installs, copies to a release folder, or consumes an arbitrary image glob.
//   node qa/studio-atlas.cjs ae501 b1 bright
//   node qa/studio-atlas.cjs ae501 b1 normal
//   node qa/studio-atlas.cjs ae501 b1,b2 finished [8-hex capture build]
//   node qa/studio-atlas.cjs ae501 b1,b2 finished cef97d98 rgb=b2,flash=b1
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs');
const {make}=require('./studio-fixture.cjs');
const {ledger,tick,pngInfo,checkEffect}=require('./studio-ledger.cjs');
const {layout,convert,resize,sheet,delta,correlation}=require('./studio-pixels.cjs');
const png=require('../Dove/js/png.js');
const {sha}=disk;
const stable=value=>sha(JSON.stringify(value));
const algorithms=['studio-atlas','studio-pixels','studio-assets','studio-fixture','studio-ledger','studio-gallery'];
if(disk.chocolate)algorithms.push('chocolate-profile','chocolate-qa','chocolate-cover');
function frameOf(take,id,type,frame,target){
 const {book,folder}=take,step=type+'-'+tick(frame),raw=type==='raw';
 const info=book.receipt(id,step),intent=book.intent(id,step);
 a(info,'missing confirmed frame '+id+' '+step);
 a.deepEqual(intent.details,{target,frame,raw});
 a.equal(info.frame,frame);a.equal(info.origin,target.comp);a.equal(info.target,target.id||null);
 const file=path.join(folder,id,step+'.png');
 const saved=pngInfo(file);a.deepEqual(saved,info.info);
 if(info.reply){
  a.equal(info.reply.comp,target.comp);a.equal(info.reply.frame,frame);
  a.equal(info.reply.target,target.id||null);
  if(!raw){a.equal(info.reply.uid,target.uid);a.equal(info.reply.preset,id);}
 }else{
  const outer=disk.read(path.join(folder,id,step+'.receipt.json'));
  a.equal(outer.recovered,true,'unknown native outcome');
 }
 const data=fs.readFileSync(file);
 a.equal(sha(data),saved.sha256);
 const cutout=!raw&&id==='roto-cutout';
 const ref=cutout&&disk.chocolate?take.raw[frame]:null;
 if(cutout&&disk.chocolate){
  a(ref&&ref.audit.i===frame&&ref.audit.delta.maximum===0,'cutout requires exact same-frame RGB');
  a.equal(ref.audit.source,sha(ref.rgb));
 }
 return {frame,info:saved,receipt:stable(info),...convert(png.decode(data),true,cutout,ref?ref.rgb:null)};
}
function validateClean(prepared,mark){
 a(prepared&&prepared.id!==2&&prepared.frame===18&&prepared.layers===2&&prepared.mark===mark);
 a.deepEqual(prepared.resolution,[1,1]);a.equal(prepared.displayStart,0);
 a.equal(prepared.effects.length,0);a.equal(prepared.source.length,2);
 a.notEqual(prepared.source[0].source,prepared.source[1].source);
 for(const label of ['A','B']){
  const l=prepared.source.find(s=>s.label===label);
  a(l&&l.enabled&&l.precomp&&!l.selected&&!l.remapped&&l.stretch===100);
  a(Math.abs(l.start)<1e-5&&Math.abs(l.from-(label==='A'?0:.6))<1e-5&&Math.abs(l.to-(label==='A'?.6:1.2))<1e-5);
 }
}
function establish(cfg,tag,inputs,reviewOnly){
 const folder=disk.locations(cfg,tag,false);
 const file=path.join(folder,'context.json');
 disk.regular(file);const context=disk.read(file);
 a.equal(context.run,cfg.run);a.equal(context.tag,tag);a.equal(context.content,cfg.content);
 a.equal(context.input,disk.inputDigest);a(context.epoch&&context.session);
 a.match(context.originalSha,/^[a-f0-9]{64}$/);a.match(context.rootSignature,/^[a-f0-9]{64}$/);
 const book=ledger(folder,context);
 // In a local progress review avoid reading any intent or image belonging
 // to a still-running capture. The final atlas always scans all intents.
 const open=reviewOnly?null:book.outstanding().map(i=>({id:i.card,step:i.step}));
 const take={cfg,tag,inputs,folder,context,book,open,raw:null};
 const card=disk.pick(context.raw)[0];
 const original=book.receipt(card.id,'create');
 validateClean(original,make(cfg,tag,card,inputs).mark);
 take.clean=original;
 return take;
}
function rawReference(take){
 if(take.raw)return take.raw;
 const id=take.context.raw,comp=take.clean.id;
 const expected=disk.source(),raw=[];
 const sourceAt=f=>{
  const shot=f<18?'A':'B',source=expected.find(s=>s.shot===shot&&s.frame===f);
  const filename=path.join(disk.inputHome(take.cfg.output),source.file);
  return disk.compositionInput(png.decode(disk.inspect(filename,source)),shot).data;
 };
 let last=null,next=sourceAt(0);
 for(let i=0;i<36;i++){
  const full=frameOf(take,id,'raw',i,{comp});
  a.equal(full.translucent,0,'raw source is unexpectedly translucent');
  const current=next;
  next=i===35?null:sourceAt(i+1);
  const match=correlation(full.rgb,current);
  const prev=last?correlation(full.rgb,last):null;
  const following=next?correlation(full.rgb,next):null;
  a(match>.8&&match>Math.max(prev??-1,following??-1),'wrong source, color transform or time in native raw frame '+i);
  raw.push({rgb:full.rgb,cell:resize(full.light),audit:{i,receipt:full.receipt,native:full.info.sha256,alpha:full.alpha,
   source:sha(current),correlation:match,previous:prev,next:following,delta:delta(full.rgb,current)}});
  last=current;
 }
 a.equal(new Set(raw.map(r=>r.audit.native)).size,36,'duplicate native raw frame');
 return take.raw=raw;
}
function origin(take,card){
 if(take.open===null){
  if(!fs.existsSync(path.join(take.folder,card.id)))return null;
  const files=fs.readdirSync(disk.child(take.folder,[card.id]));
  if(files.filter(s=>/^frame-\d{4}\.receipt\.json$/.test(s)).length!==12||
    files.some(s=>s.endsWith('.intent.json')&&!files.includes(s.slice(0,-12)+'.receipt.json')))return null;
 }else if(take.open.some(o=>o.id===card.id))return null;
 const {book,cfg,tag,inputs}=take;
 const app=book.receipt(card.id,'apply');
 if(!app)return null;
 const prepared=book.receipt(card.id,'create');
 const mark=make(cfg,tag,card,inputs).mark;
 validateClean(prepared,mark);
 a.deepEqual(prepared.source.map(s=>s.source),take.clean.source.map(s=>s.source),'different staged source');
 const {shot,target}=app;
 a.equal(shot.mark,mark);a.equal(shot.frame,18);a.deepEqual(shot.resolution,[1,1]);a.equal(shot.displayStart,0);
 a.deepEqual(checkEffect(shot,card,prepared),target);
 const setup=book.intent(card.id,'apply').details;
 a.equal(setup.selector,'[data-card="'+card.id+'"]');a.equal(setup.cam,card.kind==='camera');
 a.equal(setup.frames,12);a.equal(setup.frame,18);a.equal(setup.scope,'full');
 a(!setup.shake&&!setup.beat&&!setup.silk);
 for(let i=target.first;i<=target.last;i++)if(!book.receipt(card.id,'frame-'+tick(i)))return null;
 return {card,take,prepared,app};
}
function processCard(origin){
 const {take,card,app,prepared}=origin;
 const {target,shot}=app,ref=rawReference(take);
 const frames=[],cells=[],raw=[],warn=[];
 const seen=new Set();
 for(let i=target.first;i<=target.last;i++){
  const field=frameOf(take,card.id,'frame',i,target);
  const hash=sha(field.rgb),loss=delta(field.rgb,ref[i].rgb),cell=resize(field.light);
  if(seen.has(hash))warn.push('重复画面 '+i);
  seen.add(hash);
  if(field.translucent)warn.push('含透明像素 '+i);
  frames.push({i,native:field.info.sha256,receipt:field.receipt,rgb:hash,cell:sha(cell),
   transparent:field.transparent,translucent:field.translucent,alpha:field.alpha,raw:ref[i].audit.native,delta:loss});
  cells.push(cell);raw.push(ref[i].cell);
 }
 a.equal(cells.length,layout.count);
 a(frames.some(f=>f.delta.different>0),'unchanged from native source '+card.id);
 a(seen.size>1,'completely still card '+card.id);
 const bytes=sheet(cells),rawBytes=sheet(raw);
 a.notEqual(sha(bytes),sha(rawBytes),'difference does not survive visible preview '+card.id);
 const file='img/studio/'+card.id+'.png';
 const reference='references/'+take.tag+'-'+tick(target.first)+'.png';
 const cover=disk.chocolate?require('./chocolate-cover.cjs').choose({...target,id:card.id}):target.peak-target.first;
 const entry={file,frames:layout.count,fps:layout.fps,poster:cover,columns:layout.columns,source:'ae'};
 disk.decorate(entry);
 if(card.id==='roto-cutout'&&frames.some(f=>f.translucent))entry.background='checker';
 return {entry,bytes,rawBytes,audit:{
  tag:take.tag,id:card.id,name:card.name,kind:card.kind,file,reference,mark:shot.mark,comp:shot.id,
  background:entry.background||'black',
  effect:target.id,uid:target.uid,first:target.first,last:target.last,peak:target.peak,...(disk.chocolate?{cover}:{}),
  backend:shot.effects[0].backend,recipe:sha(target.proof),create:stable(prepared),apply:stable(app),
  bytes:bytes.length,sha256:sha(bytes),referenceSha256:sha(rawBytes),frames,warn}};
}
function catalogSource(entries){
 const code='(function(w){\n  "use strict";\n  w.DoveCardPreviews=Object.freeze('+JSON.stringify(entries,null,2)+');\n'+
  '  if(w.dispatchEvent&&w.Event)w.dispatchEvent(new w.Event("dove-card-previews"));\n})(window);\n';
 return Buffer.from(code);
}
function picks(spec,tags,requested){
 const result=new Map();
 if(spec===undefined)return result;
 for(const item of spec.split(',')){
  const pair=item.match(/^([\w-]+)=([a-z][a-z0-9-]{0,17})$/);
  a(pair,'expected card=tag');
  const [,id,tag]=pair;
  a(requested.some(c=>c.id===id),'unrequested override '+id);
  a(tags.includes(tag),'unknown batch '+tag);
  a(!result.has(id),'ambiguous override '+id);
  result.set(id,tag);
 }
 return result;
}
function candidate(cfg,tags,group,inputs,options={}){
 a(tags.length&&tags.length<=8&&new Set(tags).size===tags.length);
 const reviewOnly=options.reviewOnly===true;
 const takes=tags.map(tag=>establish(cfg,tag,inputs,reviewOnly));
 const complete=group==='finished',requested=disk.pick(complete?'all':group),missing=[],selected=[];
 const choices=picks(options.select,tags,requested);
 for(const card of requested){
  const pick=choices.get(card.id);
  const valid=takes.filter(t=>!pick||t.tag===pick).map(t=>origin(t,card)).filter(Boolean);
  if(pick)a.equal(valid.length,1,'unverified override '+card.id+'='+pick);
  if(!valid.length){missing.push(card.id);continue;}
  a.equal(valid.length,1,'multiple complete takes for '+card.id+', select one batch');
  selected.push(valid[0]);
 }
 if(!complete)a.equal(missing.length,0,'unverified cards '+missing.join(','));
 a(selected.length>0,'no confirmed native capture');
 const tools=Object.fromEntries(algorithms.map(n=>[n,sha(fs.readFileSync(path.join(__dirname,n+'.cjs')))]));
 const entries={},records=[],files=new Map(),identical=new Map();
 for(const item of selected){
  const {entry,bytes,rawBytes,audit}=processCard(item);
  const id=item.card.id;
  const other=identical.get(audit.sha256);
  if(other){
   audit.warn.push('与 '+other.id+' 整段画面完全相同');
   other.warn.push('与 '+id+' 整段画面完全相同');
  }else identical.set(audit.sha256,audit);
  entries[id]=entry;records.push(audit);files.set(audit.file,bytes);files.set(audit.reference,rawBytes);
  if(require.main===module)console.log('checked',id,bytes.length,audit.warn.length);
 }
 const sources=takes.filter(t=>t.raw).map(t=>stable(t.raw.map(frame=>sha(frame.rgb))));
 a.equal(new Set(sources).size,1,'raw RGB mismatch across selected batches');
 const script=catalogSource(entries);
 const report={schema:'dove-studio-atlas-v1',run:cfg.run,captureContent:cfg.content,tags,group,
  reviewOnly,picks:Object.fromEntries(choices),rawRGB:sources[0],caption:'cover',
  source:disk.inputDigest,layout,
  conversion:'sRGB RGB8, linear-light Lanczos-3, independent cells. Display over black except roto-cutout on 28px neutral checker (88/121). Delta over black throughout. See alpha per native frame.'+(disk.chocolate?' For roto-cutout, verified native RGB equals round(raw * alpha / 255). Use matching unassociated RGB with native alpha exactly once.':''),
  tools,script:sha(script),missing,unselected:disk.cards.filter(p=>!entries[p.id]).map(p=>p.id),
  contexts:takes.map(t=>({tag:t.tag,identity:stable(t.context),open:t.open,raw:t.raw?.map(f=>f.audit)||[]})),
  cards:records};
 files.set('js/card-previews.js',script);
 files.set('index.html',Buffer.from(require('./studio-gallery.cjs')(report,entries)));
 files.set('audit.json',Buffer.from(JSON.stringify(report,null,2)+'\n'));
 return {files,report,identity:stable(report).slice(0,16)};
}
function persist(cfg,packageData){
 const {files,report,identity}=packageData;
 const home=disk.child(cfg.output,['pending','studio-atlas',cfg.content,report.tags.join('-'),identity],true);
 const checks={};
 for(const [name,data] of files){
  const sub=name.split('/'),filename=sub.pop();
  a.match(filename,/^[\w-]+\.(json|png|html|js)$/);
  const dest=path.join(disk.child(home,sub,true),filename);
  if(!fs.existsSync(dest))fs.writeFileSync(dest,data,{flag:'wx'});
  disk.regular(dest);a.equal(sha(fs.readFileSync(dest)),sha(data));checks[name]=sha(data);
 }
 const seal=path.join(home,'verified.json');
 if(!fs.existsSync(seal))disk.save(seal,checks);disk.regular(seal);a.deepEqual(disk.read(seal),checks);
 return home;
}
module.exports={frameOf,validateClean,rawReference,origin,processCard,catalogSource,picks,candidate,persist};
if(require.main===module){
 const [id,tagList,group='finished',content,select,...extra]=process.argv.slice(2),cfg=disk.config(id);
 a.equal(extra.length,0,'unexpected atlas arguments');
 if(content){a.match(content,/^[a-f0-9]{8}$/);cfg.content=content;}
 const tags=tagList.split(',');a(tags.length<=8&&new Set(tags).size===tags.length);
 const pack=candidate(cfg,tags,group,disk.stage(cfg.output,false),{select});
 const output=disk.chocolate?disk.child(disk.reviewRoot,['atlas-review',id],true):cfg.output;
 const home=persist({...cfg,output},pack);
 console.log(JSON.stringify({cards:pack.report.cards.length,needsReview:pack.report.cards.filter(c=>c.warn.length).map(c=>c.id),
  unselected:pack.report.unselected.length,home}));
}
