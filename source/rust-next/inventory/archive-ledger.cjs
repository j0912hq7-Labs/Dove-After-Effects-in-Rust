'use strict';
// Read only: these two releases predate the retirement of three entries.
// Verify the sealed material in place. Never build, attach or substitute an
// old gallery for a new release, and never depend on today's product tree.
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto');
const {root,out,read,sha}=require('./legacy-data.cjs'),{legacy,ids}=require('./catalog-policy.cjs');
const known=Object.freeze({
 dc35a8da:{tree:'2e7ca6b8745ec8257966cc3fdab54a0f4135631099c7f46288d879eaf828a818',
   traceFiles:'b7387a8320b0221a2cf8b42e87e811631468607b536d38419f25c4a35177f21d',source:'83c4ab2a',tag:'b4',asset:'final1'},
 bf3735c0:{tree:'0180531107bf06d3a22617750259decc218aa06fb2fd983a67734601f6d7e152',
   traceFiles:'0ab6b7b1754ba7717449cc567adf5f59780e3620c566abf0bd592726ce8aed3e',source:'e95fd1da',tag:'ch01',asset:'cocoa1'}
});
const sum=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const json=f=>JSON.parse(read(f)),anchor=p.dirname(out)+p.sep,hash=/^[0-9a-f]{64}$/;
function file(name,digest){
 const f=p.resolve(root,name);
 a(f.startsWith(anchor),'archive scope');a.equal(fs.realpathSync(f),f);
 const st=fs.lstatSync(f);a(st.isFile()&&!st.isSymbolicLink());
 if(digest!==undefined){a.match(digest,hash);a.equal(sha(f),digest,p.basename(f));}
 return f;
}
function frozen(release){
 a(Object.hasOwn(known,release),'unknown archived ledger');
 const pin=known[release],dir=p.join(out,'冻结-'+release);
 a.equal(fs.realpathSync(dir),dir);
 const tree=fs.readdirSync(dir).sort().map(n=>[n,sha(file(p.join(dir,n)))]);
 a.equal(sum(tree),pin.tree,'changed historical ledger files');
 const d=json(file(p.join(dir,'迁移台账.json'))),e=d.edition;
 a.equal(e.release,release);a.equal(e.source,pin.source);a.equal(e.tag,pin.tag);a.equal(e.asset,pin.asset);
 a.equal(d.counts.at(-1).total,legacy);a.equal(d.routeList.length,legacy);
 for(const k of ids)a(d.routeList.some(c=>c.id===k&&c.capture));
 return {d,e,pin};
}
function matchCard(c,raw,imported,quality,route,record){
 a.equal(c.id,route.id);a.equal(c.name,route.name);
 for(const item of [raw,imported])for(const k of ['id','name','uid','file','sha256','kind','recipe','first','peak','last','frames','apply','create'])
  a.deepEqual(item[k],c[k],c.id+' '+k);
 const cap=route.capture;
 a.equal(c.id,quality.id);a.equal(c.id,record.id);a.equal(c.uid,record.uid);a.equal(c.uid,cap.uid);
 a.equal(cap.content,c.captureContent);a.equal(cap.round,c.tag);a.equal(cap.sheet,c.file);a.equal(cap.sheetSha256,c.sha256);
 a.equal(cap.caseProof,record.caseProof);a.equal(cap.proof,record.proof);
 a.equal(quality.frames.length,12);a.equal(c.frames.length,12);a.equal(c.last,c.first+11);
 a.equal(c.peak,quality.peak);a.equal(cap.peakSha256,c.frames[c.peak-c.first].native);
 for(const [i,f]of c.frames.entries()){
  a.equal(f.i,c.first+i);a.equal(quality.frames[i].i,f.i);
  for(const field of ['cell','native','receipt','raw','rgb'])a.match(f[field],hash);
 }
 if(cap.poster){
  a.equal(cap.cover,c.cover);a.equal(cap.posterFrame,c.first+cap.cover);
  a.equal(cap.posterSha256,c.frames[cap.cover].native);a.equal(cap.referenceSha256,c.referenceSha256);
 }
}
function replay(release,{images=false,args}={}){
 a.equal(typeof images,'boolean');
 const {d,e,pin}=frozen(release);
 if(args)a.deepEqual(args,[e.tag,e.pack,e.digest,e.asset],'historical capture arguments do not match the sealed ledger');
 const load=(key,h)=>json(file(key,h));
 const held=load(e.freeze,e.freezeSha256),trace=load(e.trace,e.traceSha256),dir=p.dirname(e.trace);
 const manifest=load(p.join(dir,'files.json'),pin.traceFiles);
 a.equal(trace.run,'ae501');a.equal(trace.sources.length,1);a.equal(trace.batches.length,1);
 a.equal(trace.cards.length,legacy);a.equal(trace.eligible,true);a.equal(trace.review,false);
 a.equal(held.content,release);a.equal(trace.script,held.snap['js/card-previews.js']);
 a.equal(trace.script,manifest['overlay/Dove/js/card-previews.js']);a.equal(e.traceSha256,manifest['trace.json']);
 const s=trace.sources[0],b=trace.batches[0];
 a.equal(s.content,e.source);a.equal(b.content,e.source);a.equal(b.checked,legacy);a.deepEqual(b.tags,[e.tag]);
 const origin='origins/'+b.identity+'.json';a.equal(manifest[origin],b.audit);
 const audit=load(p.join(dir,origin),b.audit);a.equal(sum(audit).slice(0,16),b.identity);
 const records=d.current.filter(r=>r.content===e.source&&r.round==='逐帧 '+e.tag);
 a.equal(records.length,legacy);a.equal(new Set(records.map(c=>c.id)).size,legacy);
 const row=records[0];a.equal(row.freezeSha256,s.seal);a.equal(row.sha256,e.digest);
 const source=load(row.freeze,s.seal),native=load(row.cross,row.crossSha256),quality=load(row.proof,e.digest);
 a.equal(source.content,e.source);a.equal(sum(native).slice(0,16),e.pack);
 a.equal(quality.pack,e.pack);a.equal(quality.atlas,row.crossSha256);
 a.equal(quality.source,trace.source);a.equal(quality.content,e.source);a.equal(quality.rawRGB,trace.raw);
 for(const report of [audit,native,quality]){
  a.equal(report.cards.length,legacy);a.equal(report.rawRGB,trace.raw);a.equal(report.source,trace.source);
  a.deepEqual(report.tags,[e.tag]);
 }
 // In the older b4 audit the evaluator and the importer serialized their own
 // reports. Their IDs legitimately differ. Require equality on every card.
 const index=items=>{const m=new Map(items.map(c=>[c.id,c]));a.equal(m.size,legacy);return m;};
 const [raw,originMap,metrics,items,receipts]=[native.cards,audit.cards,quality.cards,d.routeList,records].map(index);
 index(trace.cards);
 for(const c of trace.cards){
  const r=receipts.get(c.id),entry=items.get(c.id);
  a.equal(r.sha256,e.digest);a.equal(r.crossSha256,row.crossSha256);
  a.equal(c.tag,e.tag);a.equal(c.captureContent,e.source);a.equal(c.batchIdentity,b.identity);
  matchCard(c,raw.get(c.id),originMap.get(c.id),metrics.get(c.id),entry,r);
  const apply=load(r.caseProof,r.caseSha256);
  a.equal(apply.data.target.uid,c.uid);a.equal(sum(apply.data),c.apply);
  a.equal(held.snap[c.file],c.sha256);a.equal(manifest['overlay/Dove/'+c.file],c.sha256);
  a.equal(manifest['review/'+c.file],c.sha256);a.equal(manifest['review/'+c.reference],c.referenceSha256);
  if(images){
   for(const f of c.frames)file(p.join(p.dirname(r.caseProof),'frame-'+String(f.i).padStart(4,'0')+'.png'),f.native);
  }
 }
 if(images)for(const [name,h]of Object.entries(manifest))file(p.join(dir,name),h);
 return {historical:true,readOnly:true,releaseEligible:false,newEntries:0,release,source:e.source,tag:e.tag,
  audit:e.pack,importedAudit:b.identity,entries:trace.cards.length,frames:trace.cards.length*12,
  nativeImageFilesChecked:images?trace.cards.length*12:0,ledgerTree:pin.tree};
}
if(require.main===module){
 const [version,flag,...rest]=process.argv.slice(2);
 a(!rest.length&&(flag===undefined||flag==='--images'));
 console.log(JSON.stringify(replay(version,{images:flag==='--images'})));
}
module.exports={known,replay,matchCard};
