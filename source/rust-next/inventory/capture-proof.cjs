'use strict';
// Disk only. A single Node process may bind one evidence profile. Neither the
// capture transport nor the importer's write or installation path is invoked.
const a=require('node:assert/strict'),p=require('node:path'),fs=require('node:fs');
const {root,out,rel,read,sha,dev}=require('./legacy-data.cjs');
const profiles=require('../qa/chocolate-profile.cjs'),policy=require('./catalog-policy.cjs');
const ev=p.resolve(out,'../ae501'),id=/^[a-f0-9]{8}$/,key=/^[a-f0-9]{16}$/,hash=/^[a-f0-9]{64}$/;
const cocoa='9031a555b87f2897dd86da446b140f57bcfa4b18a174d2ffcf33907c0bde127a';
const parse=f=>JSON.parse(read(f));
function chocolate(tag){
 a.match(tag,/^(?:b[1-9][0-9]*|ch[0-9]{2,3})$/);
 return tag.startsWith('ch');
}
function bind(tag){
 const use=chocolate(tag);
 if(use&&!require.cache[require.resolve('../qa/studio-assets.cjs')])profiles.activate();
 const disk=require('../qa/studio-assets.cjs');
 a.equal(disk.chocolate,use,'Different capture profiles require separate Node processes');
 const profile=use?profiles.chocolate:profiles.archive;
 a.equal(disk.inputDigest,profile.inputDigest);
 a.equal(disk.reviewRoot,profile.root);
 if(use){profiles.checkTag(tag);a.equal(profiles.pinned(),cocoa);policy.checkCapture(disk.cards);}
 return disk;
}
function fixed(file){
 const {regular}=require('../qa/studio-assets.cjs');
 a.equal(fs.realpathSync(file),file);regular(file);
 const relPath=rel(file);a(relPath.startsWith(rel(p.dirname(out))+'/'));
 return {path:relPath,sha256:sha(file)};
}
function header(report,ctx,content,tag,identity,count,partial=false){
 const d=bind(tag),{layout}=require('../qa/studio-pixels.cjs');
 a.match(content,id);a.match(identity,key);
 a.equal(report.schema,'dove-studio-atlas-v1');a.equal(report.captureContent,content);
 a.equal(report.run,'ae501');a.deepEqual(report.tags,[tag]);a.equal(report.source,d.inputDigest);
 a.deepEqual(report.layout,layout);a.equal(report.contexts.length,1);
 const c=report.contexts[0];a.equal(c.tag,tag);a.equal(c.raw.length,36);
 a.equal(ctx.input,d.inputDigest);a.equal(ctx.run,'ae501');a.equal(ctx.tag,tag);a.equal(ctx.content,content);
 a.equal(c.identity,d.sha(JSON.stringify(ctx)));a.equal(report.cards.length,count);
 a.equal(new Set(report.cards.map(v=>v.id)).size,count);
 a.match(report.rawRGB,hash);
 if(d.chocolate){
  a.deepEqual(layout.cell,[288,162]);a.equal(report.reviewOnly,partial);
  a.deepEqual(c.open,partial?null:[]);a.deepEqual(report.picks,{});
  const index=new Map(d.cards.map(x=>[x.id,x]));
  for(const x of report.cards){
   const canonical=index.get(x.id);a(canonical);a.equal(canonical.name,x.name);a.equal(canonical.kind,x.kind);
   a.equal(x.file,'img/studio/'+x.id+'.png');a.equal(x.tag,tag);
   a.equal(x.frames.length,12);a.equal(x.last-x.first,11);a(x.peak>=x.first&&x.peak<=x.last);
   a.equal(x.reference,'references/'+tag+'-'+String(x.first).padStart(4,'0')+'.png');
  }
  if(partial){a(count>0&&count<policy.active);}
  else{
   a.equal(count,policy.active);policy.checkCapture(report.cards);a.equal(report.group,'all');a.deepEqual(report.missing,[]);a.deepEqual(report.unselected,[]);
   a.deepEqual(report.cards.map(c=>c.id),d.cards.map(c=>c.id));
  }
  const tools=['studio-atlas','studio-pixels','studio-assets','studio-fixture','studio-ledger','studio-gallery','chocolate-profile','chocolate-qa'];
  tools.push('chocolate-cover');
  a.deepEqual(report.tools,Object.fromEntries(tools.map(n=>[n,sha(p.join(dev,'qa',n+'.cjs'))])));
  for(const c of report.cards)require('../qa/chocolate-cover.cjs').check(c);
 }else{
  a(!partial);a.deepEqual(layout.cell,[192,108]);a.equal(c.open,null);
 }
 a.equal(d.sha(JSON.stringify(report)).slice(0,16),identity);
}
function quality(q,atlas,pack,hashAudit){
 a.equal(q.schema,'dove-studio-evaluation-v1');a.equal(q.run,'ae501');
 a.equal(q.pack,pack);a.equal(q.content,atlas.captureContent);
 a.deepEqual(q.tags,atlas.tags);a.equal(q.atlas,hashAudit);a.equal(q.source,atlas.source);
 a.equal(q.rawRGB,atlas.rawRGB);a.deepEqual(q.cards.map(x=>x.id),atlas.cards.map(x=>x.id));
 if(chocolate(q.tags[0])){
  policy.checkCapture(atlas.cards);a.equal(q.cards.length,policy.active);
  a.equal(q.tool,sha(p.join(dev,'qa/studio-evaluate.cjs')));
 }
}
function readAtlas(content,tag,identity,partial=false){
 a.match(content,id);a.match(identity,key);a(chocolate(tag));
 const disk=bind(tag),im=require('../qa/studio-import.cjs'),cfg={run:'ae501',content,proof:ev};
 const dir=disk.locations(cfg,tag,false),ctxFile=p.join(dir,'context.json'),ctx=parse(ctxFile);
 const base=disk.child(disk.reviewRoot,['atlas-review','ae501','pending','studio-atlas',content,tag,identity]);
 const raw=p.join(base,'audit.json'),verified=p.join(base,'verified.json'),report=parse(raw);
 header(report,ctx,content,tag,identity,report.cards.length,partial);
 const files=parse(verified),expected=new Set(['index.html','audit.json','js/card-previews.js']);
 for(const row of report.cards){expected.add(row.file);expected.add(row.reference);}
 a.deepEqual(Object.keys(files).sort(),Array.from(expected).sort());
 const input=p.join(disk.base,'manifest.json'),manifest=fixed(input);
 a.equal(manifest.sha256,cocoa);
 const inputs=disk.stage(null,false);a.equal(inputs.inputDigest,cocoa);
 for(const f of disk.source())a.equal(fixed(p.join(disk.base,f.file)).sha256,f.sha256);
 const pack=im.loadReview(cfg,[content,tag,identity,report.cards.length]);a.deepEqual(pack.report,report);
 a.equal(disk.sha(pack.files.get('audit.json')),fixed(raw).sha256);
 const {ledger,checkEffect,tick}=require('../qa/studio-ledger.cjs'),book=ledger(dir,ctx);
 if(!partial)im.packCheck(cfg,pack,false);
 const source=report.contexts[0].raw;
 const {make}=require('../qa/studio-fixture.cjs'),{validateClean}=require('../qa/studio-atlas.cjs');
 const original=book.receipt(ctx.raw,'create');a(original);
 validateClean(original,make(cfg,tag,disk.pick(ctx.raw)[0],inputs).mark);
 for(const [i,t] of source.entries()){
  const step='raw-'+tick(i),m=book.receipt(ctx.raw,step);a.equal(i,t.i);a.equal(m.frame,i);
  a.equal(m.info.file,step+'.png');a.equal(m.info.sha256,t.native);a.equal(disk.sha(JSON.stringify(m)),t.receipt);
  a.equal(m.origin,original.id);a.deepEqual(book.intent(ctx.raw,step).details,{target:{comp:original.id},frame:i,raw:true});
  a.equal(fixed(p.join(dir,ctx.raw,step+'.png')).sha256,t.native);
  a(t.correlation>.8&&t.correlation>Math.max(t.previous??-1,t.next??-1));
 }
 const png=require('../Dove/js/png.js');
 for(const c of report.cards){
  const card=disk.pick(c.id)[0],created=book.receipt(c.id,'create'),app=book.receipt(c.id,'apply');
  validateClean(created,make(cfg,tag,card,inputs).mark);
  a.deepEqual(created.source.map(s=>s.source),original.source.map(s=>s.source));
  a.equal(app.shot.mark,created.mark);a.equal(app.shot.mark,c.mark);
  a.deepEqual(checkEffect(app.shot,card,created),app.target);
  a.equal(disk.sha(app.target.proof),c.recipe);a.equal(disk.sha(JSON.stringify(app)),c.apply);
  a.equal(disk.sha(JSON.stringify(created)),c.create);
  const setup=book.intent(c.id,'apply').details;a.equal(setup.selector,'[data-card="'+c.id+'"]');
  a.equal(setup.cam,c.kind==='camera');a.equal(setup.frame,18);a.equal(setup.frames,12);
  a.equal(setup.scope,'full');a(!setup.beat&&!setup.shake&&!setup.silk);
  for(const [name,value] of Object.entries({id:c.effect,comp:c.comp,uid:c.uid,first:c.first,last:c.last,peak:c.peak}))a.equal(app.target[name],value);
  const img=pack.files.get(c.file);a.equal(img.length,c.bytes);a.equal(disk.sha(img),c.sha256);
  a.equal(disk.sha(pack.files.get(c.reference)),c.referenceSha256);
  im.validateCells(c,png.decode(img));
  for(const f of c.frames){
   const step='frame-'+tick(f.i);a.equal(f.raw,source[f.i].native);
   a.deepEqual(book.intent(c.id,step).details,{target:app.target,frame:f.i,raw:false});
   if(partial){
    const data=book.receipt(c.id,step);
    a.equal(disk.sha(JSON.stringify(data)),f.receipt);a.equal(data.info.sha256,f.native);
    a.equal(data.info.file,step+'.png');a.equal(fixed(p.join(dir,c.id,step+'.png')).sha256,f.native);
    a.equal(data.frame,f.i);a.equal(data.origin,c.comp);a.equal(data.target,c.effect);
   }
  }
 }
 return {report,raw,dir,ctxFile,verified,manifest,identity,partial};
}
function preview(content,tag,identity,...rest){
 a.equal(rest.length,0);const {report}=readAtlas(content,tag,identity,true);
 return {content,tag,identity,sample:'chocolate-960',source:report.source,cell:report.layout.cell,
  cards:report.cards.length,frames:report.cards.length*12,partial:true,releaseEligible:false};
}
if(require.main===module)console.log(JSON.stringify(preview(...process.argv.slice(2))));
module.exports={chocolate,bind,fixed,header,quality,readAtlas,preview};

