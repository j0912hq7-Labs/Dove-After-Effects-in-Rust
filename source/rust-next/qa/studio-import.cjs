'use strict';
// Disk only. No app/project, release folder, package or product file is written.
// node qa/studio-import.cjs ae501 review v1                         historical b1 + explicit b2 replacement list
// node qa/studio-import.cjs ae501 build v2 5d817ddd b3             only a FULL matching fresh batch
// node qa/studio-import.cjs ae501 build v2 5d817ddd b3,b4 rgb=b4    explicit retake, same render build
// node qa/studio-import.cjs ae501 verify v2                         independently re-read files and source status
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const disk=require('./studio-assets.cjs'),atlas=require('./studio-atlas.cjs'),png=require('../Dove/js/png.js');
const {layout}=require('./studio-pixels.cjs'),{crop}=require('./studio-evaluate.cjs');
const {ledger,tick,checkEffect}=require('./studio-ledger.cjs');
const gallery=require('./studio-gallery.cjs');
const {sha}=disk,stable=value=>sha(JSON.stringify(value)),here=path.join(__dirname,'../Dove');
const root=disk.reviewRoot,boot='jsx/bootstrap.jsx',scriptName='js/card-previews.js';
const pages=['index.html','camera.html'],tagRx=/^[a-z][a-z0-9-]{0,17}$/;
const history=[
 ['cef97d98','b1','2d8abb01ec5ef314',124],
 ['aac7bada','b2','a02dde7a3045b58b',37]
];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function bytes(filename){disk.regular(filename);return fs.readFileSync(filename);}
function walk(dir,callback,prefix=''){
 disk.child(dir,[]);
 for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  a(!item.isSymbolicLink(),'unexpected link');
  const file=path.join(dir,item.name),key=prefix+item.name;
  if(item.isDirectory())walk(file,callback,key+'/');
  else {a(item.isFile());callback(key,bytes(file));}
 }
}
function patchHTML(html){
 const source=Buffer.from(html).toString('utf8'),entries=[...source.matchAll(/<script\b[^>]*\bsrc\s*=\s*['"]([^'"]+)['"][^>]*>\s*<\/script>/gi)];
 const scripts=entries.filter(m=>m[1]==='js/studio.js');
 a.equal(scripts.length,1,'studio entry must be unique');a(/\bdefer\b/.test(scripts[0][0]));
 const existing=entries.filter(m=>/card-previews\.js/i.test(m[1]));
 const inserted='<script src="js/card-previews.js" defer></script>';
 if(existing.length){
  a.equal(existing.length,1);a.equal(existing[0][0],inserted);a(existing[0].index<scripts[0].index);return Buffer.from(source);
 }
 const nl=source.includes('\r\n')?'\r\n':'\n';
 return Buffer.from(source.slice(0,scripts[0].index)+inserted+nl+'  '+source.slice(scripts[0].index));
}
function cleanHTML(html){
 return Buffer.from(Buffer.from(html).toString('utf8').replace(/<script src="js\/card-previews\.js" defer><\/script>\r?\n  /,''));
}
function stableBoot(input){
 const text=Buffer.from(input).toString('utf8');
 a.equal((text.match(/var TABLE = '[^']*';/g)||[]).length,1);
 return sha(Buffer.from(text.replace(/var TABLE = '[^']*';/,"var TABLE = '';")));
}
function snapshot(){
 const files={},normalized={};
 walk(here,(name,data)=>{
  files[name]=sha(data);
  if(name===scriptName||/^img\/studio\/[\w-]+\.png$/.test(name))return;
  normalized[name]=name===boot?stableBoot(data):pages.includes(name)?sha(cleanHTML(data)):sha(data);
 });
 for(const key of [boot,...pages,'js/studio.js','wasm/engine.wasm','wasm/vision.wasm'])a(files[key]);
 return {files,normalized,identity:stable(Object.keys(normalized).sort().map(k=>[k,normalized[k]]))};
}
function sourceOf(cfg,content,now){
 a.match(content,/^[a-f0-9]{8}$/);
 const proof=disk.child(path.resolve(disk.base,'../..'),[cfg.run]);
 a.equal(path.resolve(cfg.proof),proof);
 const choices=['',...fs.readdirSync(proof).filter(k=>/^hot-\d+$/.test(k))];
 const sources=[];
 for(const slot of choices){
  const file=path.join(slot?disk.child(proof,[slot]):proof,'frozen.json');
  if(!fs.existsSync(file))continue;
  const data=bytes(file),f=JSON.parse(data);
  if(f.content!==content)continue;
  a.equal(f.build,'com.local.dove.rust/3.4.0');
  const snap=f.snap;
  for(const k of [boot,...pages,'js/studio.js','wasm/engine.wasm','wasm/vision.wasm'])a.match(snap[k],/^[a-f0-9]{64}$/);
  const diff=[...new Set([...Object.keys(snap),...Object.keys(now.files)])].filter(k=>snap[k]!==now.files[k]).sort();
  sources.push({content,slot:slot||'initial',seal:sha(data),engine:snap['wasm/engine.wasm'],vision:snap['wasm/vision.wasm'],diff});
 }
 a.equal(sources.length,1,'missing or ambiguous frozen render build '+content);
 return sources[0];
}
function eligible(sources,review,active){
 a(sources.length>0);
 if(review)return false;
 a.equal(sources.length,1,'mixed render versions are only valid for review');
 const capture=sources[0];a.equal(capture.content,active,'capture does not match active frozen build');
 a.deepEqual(capture.diff,[],'render source drift before overlay generation');
 return true;
}
function entriesFor(cards){
 const entries={};
 for(const c of cards){
  a.match(c.id,/^[\w-]+$/);a(!Object.hasOwn(entries,c.id));
  const item=entries[c.id]={file:c.file,frames:layout.count,fps:layout.fps,poster:c.cover??(c.peak-c.first),columns:layout.columns,source:'ae'};
  disk.decorate(item);
  if(c.background==='checker')item.background='checker';
 }
 return entries;
}
function loadReview(cfg,release){
 const [content,tag,identity,total]=release;
 const dir=disk.child(root,['atlas-review',cfg.run,'pending','studio-atlas',content,tag,identity]);
 const manifest=JSON.parse(bytes(path.join(dir,'verified.json'))),files=new Map();
 for(const [key,hash] of Object.entries(manifest)){
  const parts=key.split('/'),leaf=parts.pop();
  a.match(leaf,/^[\w-]+\.(png|html|js|json)$/);
  const raw=bytes(path.join(disk.child(dir,parts),leaf));a.equal(sha(raw),hash,key);files.set(key,raw);
 }
 const report=JSON.parse(files.get('audit.json'));
 a.equal(stable(report).slice(0,16),identity);a.equal(report.captureContent,content);
 a.deepEqual(report.tags,[tag]);a.equal(report.cards.length,total);
 return {identity,report,files};
}
function packCheck(cfg,pack,review){
 const {identity,report:r,files}=pack;
 a.equal(identity,stable(r).slice(0,16));
 a.equal(r.schema,'dove-studio-atlas-v1');a.equal(r.run,cfg.run);
 a.equal(r.source,disk.inputDigest);a.deepEqual(r.layout,layout);
 a.equal(r.reviewOnly,review);
 a.equal(stable(JSON.parse(files.get('audit.json'))),stable(r));
 a.equal(sha(files.get(scriptName)),r.script);
 a.equal(sha(atlas.catalogSource(entriesFor(r.cards))),r.script);
 for(const source of r.contexts){
  const where=disk.locations({...cfg,content:r.captureContent},source.tag,false);
  const ctx=JSON.parse(bytes(path.join(where,'context.json')));
  a.equal(ctx.run,cfg.run);a.equal(ctx.tag,source.tag);a.equal(ctx.content,r.captureContent);
  a.equal(ctx.input,disk.inputDigest);a.equal(source.identity,stable(ctx));
  if(!review)a.deepEqual(source.open,[],'open capture intents');
  const book=ledger(where,ctx);
  a.deepEqual(book.outstanding(),[],'missing native receipts');
  if(!source.raw.length)continue;
  a.equal(source.raw.length,36);a.equal(new Set(source.raw.map(f=>f.native)).size,36);
  const dir=disk.child(where,[ctx.raw]);
  for(const [i,raw] of source.raw.entries()){
   const stage='raw-'+tick(i),receipt=book.receipt(ctx.raw,stage);
   a.equal(raw.i,i);a.equal(stable(receipt),raw.receipt);
   a.equal(receipt.frame,i);a.equal(receipt.info.sha256,raw.native);
   a.equal(sha(bytes(path.join(dir,stage+'.png'))),raw.native);
   a(raw.correlation>.8&&raw.correlation>Math.max(raw.previous??-1,raw.next??-1));
  }
 }
}
function selectCards(packs,review){
 a(disk.cards.length===121&&new Set(disk.cards.map(c=>c.id)).size===121,'expected 121 canonical cards');
 a.equal(new Set(packs.map(p=>p.report.rawRGB)).size,1,'different native raw sources');
 const chosen=new Map();
 for(const [k,p] of packs.entries())for(const card of p.report.cards){
  const canonical=disk.cards.find(v=>v.id===card.id);
  a(canonical,'unrecognized card '+card.id);a.equal(card.kind,canonical.kind);a.equal(card.name,canonical.name);
  const old=chosen.get(card.id);
  if(old)a(review&&k===1&&old.p===packs[0],'an unrequested capture was replaced');
  if(review&&k===1)a(old,'historical patch is not an override');
  chosen.set(card.id,{card,p,superseded:old?.p.report.captureContent||null});
 }
 for(const card of disk.cards)a(chosen.has(card.id),'missing '+card.id);
 a.equal(chosen.size,121);
 return disk.cards.map(c=>chosen.get(c.id));
}

function validateCells(card,image){
 a.equal(card.frames.length,layout.count);a.equal(card.last-card.first+1,layout.count);
 const position=card.peak-card.first;
 a(Number.isInteger(position)&&position>=0&&position<layout.count,'poster outside sample range');
 const seen=new Set();
 for(const [slot,f] of card.frames.entries()){
  a.equal(f.i,card.first+slot,'noncontiguous frames for '+card.id);
  a.equal(sha(crop(image,slot)),f.cell,'wrong atlas cell '+card.id+' '+slot);
  a.match(f.native,/^[a-f0-9]{64}$/);a.match(f.receipt,/^[a-f0-9]{64}$/);
  a(f.alpha&&[8,16].includes(f.alpha.depth)&&Number.isInteger(f.translucent)&&f.translucent>=0);
  if(f.translucent>0)a(card.id==='roto-cutout'&&card.background==='checker','unexpected opacity loss '+card.id);
  if(card.id!=='roto-cutout')a.equal(card.background,'black');
  seen.add(f.native);
 }
 a.equal(seen.size,layout.count,'duplicate native frame '+card.id);
 if(disk.chocolate){
  a.equal(new Set(card.frames.map(f=>f.cell)).size,layout.count,'duplicate visible frame '+card.id);
  a.equal(new Set(card.frames.map(f=>f.rgb)).size,layout.count,'duplicate rendered RGB '+card.id);
 }
 if(card.id==='roto-cutout')a(card.background==='checker'&&card.frames.some(f=>f.translucent>0),'lost alpha checker');
}
function provenance(cfg,inputs,selected){
 const c=selected.card,source=selected.p.report;
 const {files}=selected.p,content=source.captureContent;
 const context=source.contexts.find(ctx=>ctx.tag===c.tag);
 a(context,'unrecognized batch');a.equal(context.raw.length,36);
 const where=disk.locations({...cfg,content},c.tag,false);
 const ctx=JSON.parse(bytes(path.join(where,'context.json'))),book=ledger(where,ctx),dir=disk.child(where,[c.id]);
 const app=book.receipt(c.id,'apply'),created=book.receipt(c.id,'create');
 a.equal(stable(app),c.apply);a.equal(stable(created),c.create);a.equal(app.shot.id,c.comp);a.equal(app.shot.mark,c.mark);
 const canonical=disk.cards.find(v=>v.id===c.id);
 const mark=require('./studio-fixture.cjs').make({...cfg,content},c.tag,canonical,inputs).mark;
 atlas.validateClean(created,mark);a.equal(c.mark,mark);
 const intent=book.intent(c.id,'apply').details;
 a.equal(intent.selector,'[data-card="'+c.id+'"]');a.equal(intent.frame,18);a.equal(intent.frames,12);
 a.equal(intent.cam,c.kind==='camera');a.equal(intent.scope,'full');a(!intent.beat&&!intent.shake&&!intent.silk);
 const target=checkEffect(app.shot,canonical,created);a.deepEqual(target,app.target);
 a.equal(target.id,c.effect);a.equal(target.uid,c.uid);a.equal(sha(target.proof),c.recipe);
 for(const key of ['first','last','peak'])a.equal(target[key],c[key]);
  if(disk.chocolate)require('./chocolate-cover.cjs').check(c);
 a.equal(c.file,'img/studio/'+c.id+'.png');a.equal(c.reference,'references/'+c.tag+'-'+tick(c.first)+'.png');
 const data=files.get(c.file),raw=files.get(c.reference);
 a.equal(sha(data),c.sha256);a.equal(data.length,c.bytes);a.equal(sha(raw),c.referenceSha256);
 validateCells(c,png.decode(data));
 for(const f of c.frames){
  const step='frame-'+tick(f.i),receipt=book.receipt(c.id,step);
  a.deepEqual(book.intent(c.id,step).details,{target,frame:f.i,raw:false});
  a.equal(stable(receipt),f.receipt);a.equal(receipt.info.sha256,f.native);
  a.equal(receipt.frame,f.i);a.equal(receipt.origin,c.comp);a.equal(receipt.target,c.effect);
  if(receipt.reply){
   a.equal(receipt.reply.preset,c.id);a.equal(receipt.reply.comp,c.comp);a.equal(receipt.reply.uid,c.uid);
   a.equal(receipt.reply.target,c.effect);a.equal(receipt.reply.frame,f.i);
  }else a.equal(JSON.parse(bytes(path.join(dir,step+'.receipt.json'))).recovered,true);
  a.equal(sha(bytes(path.join(dir,step+'.png'))),f.native);
  a.equal(f.raw,context.raw[f.i].native);
 }
 return {...c,captureContent:content,batchIdentity:selected.p.identity,superseded:selected.superseded,
  reference:'references/'+content+'-'+c.tag+'-'+tick(c.first)+'.png'};
}
function scriptFor(cards){
 const entries=entriesFor(cards);
 for(const c of cards)Object.assign(entries[c.id],{
  name:c.name,captureContent:c.captureContent,captureBatch:c.tag,sourceProof:c.sha256
 });
 const script=atlas.catalogSource(entries);
 // Only generated data passes into the VM. Source files from a capture are never executed.
 const sandbox={window:{}};vm.runInNewContext(script.toString(),sandbox,{timeout:2000});
 a.deepEqual(JSON.parse(JSON.stringify(sandbox.window.DoveCardPreviews)),entries);
 return script;
}
function saveFile(folder,name,data){
 const parts=name.split('/'),leaf=parts.pop();a.match(leaf,/^[\w-]+\.(html|js|png|json|md)$/);
 const file=path.join(disk.child(folder,parts,true),leaf);
 fs.writeFileSync(file,data,{flag:'wx'});a.equal(sha(bytes(file)),sha(data));
}
function overlay(cards,files){
 const result=new Map([[scriptName,scriptFor(cards)]]);
 for(const page of pages)result.set(page,patchHTML(bytes(path.join(here,page))));
 for(const c of cards)result.set(c.file,files.get(c.file));
 return result;
}
function story(report){
 const source=report.sources.map(s=>s.content+' ('+report.cards.filter(c=>c.captureContent===s.content).length+')').join(' / ');
 const label=report.review?'历史样片，仅作对照':'同源候选，等待新内容号实机核验';
 return gallery({...report,captureContent:label+' · '+source,caption:'cover',cards:report.cards.map(c=>({...c,
  name:c.name+' · '+c.captureContent+'/'+c.tag}))});
}
function protectReview(r,archived=false){
 if(archived)a(!disk.chocolate);
 a.equal(r.schema,'dove-studio-import-v1');a.equal(r.source,disk.inputDigest);a.equal(r.cards.length,archived?124:121);
 a.equal(r.eligible,!r.review);
 if(disk.chocolate){
  a.equal(r.review,false,'historical review cannot be used as a chocolate capture');
  a.deepEqual(r.layout,layout);
  a.deepEqual(r.cards.map(c=>[c.id,c.name,c.kind]),disk.cards.map(c=>[c.id,c.name,c.kind]),'wrong chocolate catalog');
  for(const c of r.cards){require('./chocolate-profile.cjs').checkTag(c.tag);require('./chocolate-cover.cjs').check(c);}
 }
 if(!r.review){
  a.equal(r.sources.length,1);a.deepEqual(r.sources[0].diff,[]);
  for(const card of r.cards)a.equal(card.captureContent,r.sources[0].content);
 }
}
function folderOf(id,tag,create=false){
 a.equal(id,'ae501');a.match(tag,tagRx);
 const base=disk.child(root,['atlas-review','imports',id],create);
 if(create)a(!fs.existsSync(path.join(base,tag)),'output already exists; use verify or a fresh tag');
 return disk.child(base,[tag],create);
}
function verify(id,tag){
 const folder=folderOf(id,tag),hashes=JSON.parse(bytes(path.join(folder,'files.json'))),seen={};
 walk(folder,(name,data)=>{if(name!=='files.json')seen[name]=sha(data);});
 a.deepEqual(seen,hashes,'contents changed after import');
 const r=JSON.parse(bytes(path.join(folder,'trace.json')));protectReview(r);
 const historyRoot=path.join(folder,'review'),candidateRoot=path.join(folder,'overlay','Dove');
 if(r.review)a(!fs.existsSync(path.join(folder,'overlay')),'historical content cannot be an install overlay');
 const script=scriptFor(r.cards);
 a.equal(sha(script),r.script);
 a.equal(sha(bytes(path.join(historyRoot,'index.html'))),sha(story(r)));
 const ids=new Set(),images=new Set();
 for(const c of r.cards){
  const actual=disk.cards.find(item=>item.id===c.id);
  a(actual);a.equal(c.name,actual.name);a.equal(c.kind,actual.kind);a.equal(c.file,'img/studio/'+c.id+'.png');
  a(!ids.has(c.id));ids.add(c.id);a(!images.has(c.sha256));images.add(c.sha256);
  a.match(c.captureContent,/^[a-f0-9]{8}$/);a.match(c.tag,tagRx);
  a(r.sources.some(s=>s.content===c.captureContent));
  a.equal(c.reference,'references/'+c.captureContent+'-'+c.tag+'-'+tick(c.first)+'.png');
  const data=bytes(path.join(historyRoot,c.file));a.equal(sha(data),c.sha256);validateCells(c,png.decode(data));
  a.equal(sha(bytes(path.join(historyRoot,c.reference))),c.referenceSha256);
  if(!r.review)a.equal(sha(bytes(path.join(candidateRoot,c.file))),c.sha256);
 }
 a.equal(ids.size,disk.cards.length);
 const source=snapshot();
 let applied=false,integratedContent=null;
 if(!r.review){
  a.equal(source.identity,r.core,'product code changed since capture; obtain a fresh render');
  a.equal(sha(bytes(path.join(candidateRoot,scriptName))),r.script);
  for(const page of pages){
   const html=bytes(path.join(candidateRoot,page));a.equal(sha(html),r.linked[page]);a.deepEqual(patchHTML(html),html);
   a.deepEqual(patchHTML(bytes(path.join(here,page))),html);
  }
  if(source.files[scriptName]===r.script){
   applied=true;
   for(const [name,sha256] of Object.entries(hashes))if(name.startsWith('overlay/Dove/'))a.equal(source.files[name.slice(13)],sha256);
   a.deepEqual(Object.keys(source.files).filter(k=>k.startsWith('img/studio/')).sort(),r.cards.map(c=>c.file).sort());
   const cfg=disk.config(id);
   if(Object.keys(source.files).every(k=>cfg.installed[k]===source.files[k]))integratedContent=cfg.content;
  }
 }
 return {folder,review:r.review,eligible:r.eligible,sources:r.sources.map(s=>s.content),cards:ids.size,
  frames:r.cards.reduce((n,c)=>n+c.frames.length,0),bytes:r.cards.reduce((n,c)=>n+c.bytes,0),script:r.script,
  applied,integratedContent,sourceUnchangedSinceAnalysis:source.identity===r.core,
  captureMatchesProduct:!r.review&&source.identity===r.core};
}

async function generate(id,op,tag,content,tagList,select,...extra){
 a.equal(id,'ae501');a.match(tag,tagRx);a.equal(extra.length,0);
 if(op==='verify'){a.equal(content,undefined);return verify(id,tag);}
 const review=op==='review';a(review||op==='build');
 if(disk.chocolate)a(!review,'use the original studio-import.cjs for the historical archive');
 if(review)a.equal(content,undefined);else a.match(content,/^[a-f0-9]{8}$/);
 const cfg=disk.config(id),now=snapshot();
 const sources=(review?history.map(c=>c[0]):[content]).map(c=>sourceOf(cfg,c,now));
 const allowed=eligible(sources,review,cfg.content);
 const inputs=disk.stage(cfg.output,false);
 const packs=review?history.map(h=>loadReview(cfg,h)):[atlas.candidate(cfg,tagList.split(','),'all',inputs,{select})];
 for(const item of packs)packCheck(cfg,item,review);
 const choices=selectCards(packs,review),files=new Map(),cards=[];
 for(const choice of choices){
  const card=provenance(cfg,inputs,choice);cards.push(card);
  files.set(card.file,choice.p.files.get(card.file));files.set(card.reference,choice.p.files.get(choice.card.reference));
  if(cards.length%20===0)console.log('checked',cards.length,'cards');
  await wait(32);
 }
 a.equal(cards.length,121);a.equal(new Set(cards.map(c=>c.sha256)).size,121,'two cards have identical rendered sequences');
 const candidate=overlay(cards,files);
 const linked=Object.fromEntries(pages.map(p=>[p,sha(candidate.get(p))]));
 const report={schema:'dove-studio-import-v1',run:id,review,eligible:allowed,core:now.identity,script:sha(candidate.get(scriptName)),
  source:disk.inputDigest,layout,linked,sources,raw:packs[0].report.rawRGB,
  tools:{importer:sha(bytes(__filename)),assets:sha(bytes(path.join(__dirname,'studio-assets.cjs')))},
  batches:packs.map(p=>({identity:p.identity,content:p.report.captureContent,tags:p.report.tags,checked:p.report.cards.length,
    audit:sha(p.files.get('audit.json')),sourceScript:p.report.script,originReviewOnly:p.report.reviewOnly,tools:p.report.tools})),
  cards};
 protectReview(report);
 const finalSource=snapshot();
 a.deepEqual(now.files,finalSource.files,'product files changed during import');
 if(allowed)a.equal(disk.config(id).content,content,'active build changed during import');
 const folder=folderOf(id,tag,true),hashes={};
 const put=(name,data)=>{saveFile(folder,name,data);hashes[name]=sha(data);};
 for(const [file,data]of files)put('review/'+file,data);
 put('review/index.html',Buffer.from(story(report)));
 put('trace.json',Buffer.from(JSON.stringify(report,null,2)+'\n'));
 if(allowed)for(const [name,data] of candidate)put('overlay/Dove/'+name,data);
 for(const pack of packs)put('origins/'+pack.identity+'.json',pack.files.get('audit.json'));
 disk.save(path.join(folder,'files.json'),hashes);
 return verify(id,tag);
}
module.exports={generate,verify,packCheck,eligible,patchHTML,cleanHTML,stableBoot,snapshot,select:selectCards,
 entriesFor,scriptFor,validateCells,protectReview,sourceOf,loadReview,history,overlay};
if(require.main===module)generate(...process.argv.slice(2)).then(info=>{
 console.log(JSON.stringify(info,null,2));
}).catch(e=>{console.error(e.stack);process.exitCode=1;});
