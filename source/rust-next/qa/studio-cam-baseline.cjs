'use strict';
// Offline comparison of existing evidence. No host or panel connection, image
// export, or write to either historical tree. These clips have different inputs.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
const now=path.dirname(disk.base),old=path.resolve(now,'../../20261218-rewrite');
const seals={
 'ae224/result.json':'2af8576ccb9fc97cf1bfaacf75a474ff456dcfd291c7ad1e9839557a65dced96',
 'ae226/result.json':'e61c07d8a89c5dcacd9824a2f168e34d2787b52205d8bc20ff54f78a93bfd845',
 'ae227/result.json':'a05a5cbfc2457a88da9b18f83f5dd3a3d83f9bc8f1fc9abc3ca9c253f9cc2ee6',
 'proof-live/ae405-camera-audit.json':'405e20bf1f9926dfdc4149ca55c1ca418c3afe83190f6074796831611864c681',
 'proof-live/ae404-roto-audit.json':'6dfa9998ab02a793d316a495576dd84fee6a5a50c2760affcb7ba43ebd46943e',
 'atlas-review/imports/ae501/hist1/trace.json':'89f69c5e927cc71c979ee306754d837f27cd963b2b2edee1924e533e8b3ebf94'
};
const cleanHashes={
 roto:'a3ab51f992473e077d1178f1380b4f21440488aa3d2320c1c603cff1120af9c6',
 camera:'995795ceadefad571c5a27c9864f9244fa87203adc6d189c32a72d22b099f730'
};
function get(key){
 const root=key.startsWith('atlas-')?now:old;
 a(Object.hasOwn(seals,key));
 const file=path.join(root,key);disk.regular(file);
 const data=fs.readFileSync(file);
 a.equal(disk.sha(data),seals[key],key);
 return JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));
}
function picture(base,c,stage,k,frame){
 const rec=c.pictures[stage][k];
 a.equal(rec.f,frame);
 a.equal(rec.key,c.id+'-'+stage+'-'+frame);
 const file=path.join(base,rec.key+'.png');
 const st=disk.regular(file);a(st.size>=65&&st.size<4*1024*1024);
 const data=fs.readFileSync(file);
 a.equal(data.readUInt32BE(16),640);a.equal(data.readUInt32BE(20),360);
 const img=png.decode(data);
 a.deepEqual([img.width,img.height,img.depth,img.channels],[640,360,8,4]);
 return {sha:disk.sha(data),pixels:disk.sha(img.data),rgba:img.data};
}
// Strict delta in premultiplied 8-bit RGB, and unweighted alpha as its own
// plane. Hidden RGB under fully transparent pixels is not camera motion.
function compare(raw,rendered){
 const b=raw.rgba,y=rendered.rgba;
 a.equal(b.length,y.length);a.equal(b.length,640*360*4);
 let total=0,changed=0,alphaChanged=0,translucent=0,transparent=0,max=0;
 for(let i=0;i<b.length;i+=4){
  const A=b[i+3],B=y[i+3];
  const dr=Math.abs(b[i]*A-y[i]*B),dg=Math.abs(b[i+1]*A-y[i+1]*B),db=Math.abs(b[i+2]*A-y[i+2]*B);
  total+=dr+dg+db;if(dr||dg||db)changed++;
  if(A!==B)alphaChanged++;
  if(!B)transparent++;else if(B<255)translucent++;
  max=Math.max(max,dr,dg,db);
 }
 return {clean:raw.sha,created:rendered.sha,rgbA:rendered.pixels,changed,alphaChanged,transparent,translucent,
  mae:+(total/(255*640*360*3)).toFixed(6),max:+(max/255).toFixed(4)};
}
function cardData(c,mode,r26,ts){
 const basis=mode==='roto'?r26.report.filter(x=>'roto-'+x.tag===c.id):r26.list.filter(x=>x.key===c.id);
 a(basis.length>0);
 const series=basis.map(x=>{
  if(mode==='roto'){
   a.equal(x.title.split('\n')[0],c.name);a.equal(x.params.style,c.built.style);
   return {duration:x.params.durationFrames,metrics:x.outcome};
  }
  a.equal(x.name,c.name);
  return Object.fromEntries(['config','duration','sourceMask','split','amplitude','amplitudePeak','zero','off','unrestored','removed','alpha'].map(k=>[k,x[k]]));
 });
 const card=ts.cards.find(t=>t.id===c.id);
 a(card);a.equal(card.kind,mode);a.equal(card.name,c.name);a.equal(card.frames.length,12);
 const base=mode==='roto'?12:18;
 a.deepEqual(card.frames.map(f=>f.i),Array.from({length:12},(_,i)=>i+base));
 return {r26:{content:r26.summary.content,series},historicalAtlas:{content:card.captureContent,tag:card.tag,
  first:card.first,last:card.last,recipe:card.recipe,
  changedFrames:card.frames.filter(f=>f.delta.maximum!==0).length,
  alphaFrames:card.frames.filter(f=>f.alpha.min!==255).length}};
}
async function audit(){
 const roto=get('proof-live/ae404-roto-audit.json'),cam=get('proof-live/ae405-camera-audit.json');
 const trace=get('atlas-review/imports/ae501/hist1/trace.json');a(trace.review&&!trace.eligible);
 const inventory=Array.from(disk.cards).filter(c=>['camera','roto'].includes(c.kind));
 a.equal(inventory.length,21);
 const rows=[],summary={cards:0,images:0,pairs:0,changedFrames:0,alphaFrames:0};
 for(const q of ['ae224','ae226','ae227']){
  const base=disk.child(old,[q]),ev=get(q+'/result.json');
  a.equal(ev.identity.content,'50e91b87');a.equal(ev.build,'com.local.dove/2.8.5');a.equal(ev.ae,'27.0x78');
  a.equal(ev.state,'completed');a(ev.originalLayersIntact);a.deepEqual(ev.errors,[]);a.deepEqual(ev.missing,[]);
  const kind=q==='ae224'?'roto':'camera',center=kind==='roto'?60:24;
  for(const c of ev.cases){
   const item=inventory.find(t=>t.id===c.id);a(item);a.equal(item.name,c.name);a.equal(item.kind,kind);
   a(c.intact&&c.completed);a.equal(c.frame,center);
   a.equal(c.pictures.clean.length,12);a.equal(c.pictures.created.length,12);
   const frames=[];
   for(let k=0;k<12;k++){
    const f=center-6+k;
    frames.push({f,...compare(picture(base,c,'clean',k,f),picture(base,c,'created',k,f))});
    if(k%3===2)await new Promise(done=>setTimeout(done,12));
   }
   const group=disk.sha(JSON.stringify(frames.map(f=>f.clean)));
   a.equal(group,cleanHashes[kind]);
   const changedFrames=frames.filter(f=>f.changed||f.alphaChanged).length;
   const alphaFrames=frames.filter(f=>f.translucent||f.transparent).length;
   const oldCard={run:q,frame:c.frame,metadataFrames:c.built.durationFrames,window:c.window,
    count:frames.length,cleanGroup:group,backend:c.backend||null,changedFrames,alphaFrames,
    uniqueRendered:new Set(frames.map(f=>f.rgbA)).size,frames};
   rows.push({id:c.id,name:c.name,kind,old:oldCard,...cardData(c,kind,kind==='roto'?roto:cam,trace)});
   summary.images+=24;summary.cards++;summary.pairs+=12;summary.changedFrames+=changedFrames;summary.alphaFrames+=alphaFrames;
  }
 }
 a.deepEqual(rows.map(x=>x.id).sort(),inventory.map(x=>x.id).sort());
 return {scope:'2.8.5 50e91b87 historical PNG pairs, R26 recorded metrics, ae501 historical atlas receipts. Different fixtures, no cross-source pixel or speed comparison.',
  sources:seals,summary,roto:roto.summary,camera:cam.summary,rows};
}
module.exports={audit,compare};
if(require.main===module){
 const arg=process.argv[2]||'audit';
 a(['audit','record','verify'].includes(arg)&&process.argv.length<=3);
 audit().then(result=>{
  const file=path.join(disk.child(now,['camera-roto']),'old-21.json');
  if(arg==='record')disk.save(file,result);
  if(arg!=='audit'){disk.regular(file);a.deepEqual(disk.read(file),result);}
  console.log(JSON.stringify({...result.summary,digest:disk.sha(JSON.stringify(result)),
   frames:result.rows.map(x=>[x.id,x.old.changedFrames,x.old.alphaFrames])}));
 }).catch(e=>{console.error(e.stack);process.exitCode=1;});
}
