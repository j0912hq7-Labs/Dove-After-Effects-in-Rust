'use strict';
// Offline audit. Every screen metric is paired to the same old clean ruler,
// the same time and the actual current card UID plus receipt.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),{ledger,tick}=require('./studio-ledger.cjs');
const png=require('../Dove/js/png.js'),{pixelDiff}=require('./studio-cam-graph.cjs');
const kit=require('./studio-cam-vintage-fixture.cjs');
const old=path.resolve(kit.evidence,'../../../20261218-rewrite');
function decoded(file,sha){
 d.regular(file);const data=fs.readFileSync(file);
 a.equal(d.sha(data),sha,file);a(png.complete(data));const x=png.decode(data);
 a.deepEqual([x.width,x.height,x.depth,x.channels],[640,360,8,4]);
 return x;
}
function parameterDiff(t,prior,now){
 const drift=[],corrections=[];
 for(const key of Object.keys(prior)){
  if(t.kind==='roto'&&key==='durationFrames'&&prior[key]===20&&now[key]===12){
   corrections.push({key,old:20,current:12,actualWindow:12});continue;
  }
  const oldValue=prior[key],actual=Object.hasOwn(now,key)?now[key]:null;
  if(JSON.stringify(oldValue)!==JSON.stringify(actual))drift.push({key,old:oldValue,current:actual});
 }
 return {drift,corrections,added:Object.keys(now).filter(k=>!Object.hasOwn(prior,k))};
}
function edgeBlack(ref,current){
 let n=0;
 const w=ref.width,h=ref.height;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(x>=Math.ceil(.05*w)&&x<w-Math.ceil(.05*w)&&y>=Math.ceil(.05*h)&&y<h-Math.ceil(.05*h))continue;
  const b=4*(y*w+x),a=ref.data,c=current.data;
  if(c[b]<=1&&c[b+1]<=1&&c[b+2]<=1&&c[b+3]===255&&Math.max(a[b],a[b+1],a[b+2])>8)n++;
 }
 return n;
}
function compare(ref,rendered,raw,oldPrev,oldNext,previous){
 const prior=pixelDiff(raw,ref),actual=pixelDiff(raw,rendered),difference=pixelDiff(ref,rendered);
 const proof=d.sha(rendered.data),changes=[];
 let older=null,newer=null;
 if(difference.changed&&oldPrev){
  older=pixelDiff(oldPrev,rendered).mae;
  if(older===0)changes.push('exact-previous');
  else if(older<difference.mae)changes.push('closer-to-previous');
 }
 if(difference.changed&&oldNext){
  newer=pixelDiff(oldNext,rendered).mae;
  if(newer===0)changes.push('exact-next');
  else if(newer<difference.mae)changes.push('closer-to-next');
 }
 if(previous===proof&&oldPrev&&!Buffer.from(oldPrev.data).equals(Buffer.from(ref.data)))changes.push('new-repeat');
 if(actual.alphaLoss)changes.push('alpha-loss');
 const edge=edgeBlack(ref,rendered);if(edge)changes.push('new-black-edge');
 return {proof,prior,actual,difference,previousMae:older,nextMae:newer,edge,changes};
}
function verdict(pair,params){
 const reasons=[];
 if(!pair.some(x=>x.actual.changed))reasons.push('no-effect');
 if(pair.some(x=>x.actual.alphaLoss))reasons.push('alpha-loss');
 for(const mark of ['exact-previous','exact-next','new-repeat'])if(pair.some(x=>x.changes.includes(mark)))reasons.push(mark);
 if(params.drift.length)reasons.push('different-parameters');
 return {status:reasons.length?'inspect-blocker':pair.every(x=>x.difference.changed===0)?'identical':'review-differences',reasons,
  frames:pair.length,same:pair.filter(x=>!x.difference.changed).length,changedPixels:pair.reduce((s,x)=>s+x.difference.changed,0),
  meanAbsolute:pair.reduce((s,x)=>s+x.difference.mae,0)/pair.length,peak:Math.max(...pair.map(x=>x.difference.peak)),
  newBlackAtEdge:pair.reduce((s,x)=>s+x.edge,0),alphaLoss:pair.reduce((s,x)=>s+x.actual.alphaLoss,0),
  before:pair.filter(x=>x.prior.changed).length,after:pair.filter(x=>x.actual.changed).length};
}
function frame(file,entry,target,frame,action,id){
 const snap=entry.info;
 a.equal(entry.frame,frame);a.deepEqual(entry.target,target);
 a.equal(entry.reply.comp,target.comp);a.equal(entry.reply.frame,frame);
 a.equal(entry.reply.target,action==='raw'?null:target.id);
 if(action==='frame'){a.equal(entry.reply.uid,target.uid);a.equal(entry.reply.preset,id);}
 a.equal(snap.file,path.basename(file));a.equal(d.regular(file).size,snap.bytes);
 return decoded(file,snap.sha256);
}
function getCard(folder,context,card,plan,book){
 const prior=k=>{const x=book.receipt(card.id+'--'+k,'apply');a(x,'missing '+card.id+' '+k);return x;};
 const prepared=prior('create'),applied=prior('apply'),done=prior('complete'),okay=prior('verified');
 const name=kit.itemId({run:context.run,content:context.content},context.tag,card);
 a.equal(prepared.mark,name.mark);a.equal(prepared.id,done.shot.id);a.equal(done.shot.mark,name.mark);
 const target=kit.targetOf(card,done.shot,prepared);
 a.deepEqual(target,applied.target);a.equal(okay.uid,target.uid);a.equal(okay.mark,name.mark);
 a.deepEqual(okay.params,done.shot.effects[0].params);
 const info=plan.base.rows.find(x=>x.id===card.id).old;const key=info.run+'/result.json';
 const oldCard=kit.read(path.join(old,key),plan.base.sources[key]).cases.find(x=>x.id===card.id);a.equal(oldCard.name,card.name);
 const params=parameterDiff(card,oldCard.built,okay.params);
 const home=d.child(folder,[card.id]);const list=fs.readdirSync(home).filter(n=>n.endsWith('.png'));
 a.equal(list.length,24,'wrong historical image count');
 const family=book.intent(card.id+'--apply','apply').details;
 a.equal(family.comp,prepared.id);a.equal(family.original.length,12);
 const reference=info.frames.map(raw=>{
  const image=decoded(path.join(old,info.run,card.id+'-created-'+raw.f+'.png'),raw.created);
  a.equal(d.sha(image.data),raw.rgbA,'historical decoded pixels changed');return image;
 });
 const pairs=[];
 for(let slot=0;slot<12;slot++){
  const i=target.first+slot,tag='-'+tick(i);
  const rawKey='png-original'+tag,renderedKey='png-created'+tag;
  const cr=prior(rawKey),rr=prior(renderedKey);
  const clean=frame(path.join(home,rawKey+'.png'),cr,{comp:target.comp},i,'raw',card.id);
  const current=frame(path.join(home,renderedKey+'.png'),rr,target,i,'frame',card.id);
  const native=d.sha(clean.data);a.equal(native,plan.proof.times[i].rgba);a.equal(native,family.original[slot]);
  a.equal(info.frames[slot].f,i);
  const measured=compare(reference[slot],current,clean,reference[slot-1],reference[slot+1],pairs.at(-1)?.proof);
  a.equal(measured.prior.changed,info.frames[slot].changed);
  pairs.push({frame:i,clean:cr.info.sha256,created:rr.info.sha256,legacy:info.frames[slot].created,rawPixels:native,...measured});
 }
 if(card.kind==='camera'){
  a.equal(applied.m.source,prepared.source[0].id);a.equal(applied.m.id,target.id);
  a.equal(applied.m.uid,target.uid);a.equal(applied.m.rp.blur,0);
  a.equal(!!applied.m.rp.split,card.reference.split);a.equal(!!applied.m.rp.layers,false);
  if(card.reference.split)a.equal(applied.masks.samples.length,60);
 }else{
  a.deepEqual(applied.meta.source,prepared.source.map(s=>s.id));a.equal(applied.meta.frames,12);
  a.equal(applied.raw.vision.sha,context.tool.active['wasm/vision.wasm']);
  a.equal(Object.keys(applied.raw.hashes).length,53);
 }
 return {id:card.id,name:card.name,kind:card.kind,legacy:info.run,cti:card.reference.cti,first:target.first,last:target.last,
  split:card.reference.split,comp:target.comp,target:target.id,uid:target.uid,params,verdict:verdict(pairs,params),
  directories:applied.directories,frames:pairs};
}
function metadata(folder,cfg,opts){
 const contextFile=path.join(folder,'exercise.json');d.regular(contextFile);
 const context=d.read(contextFile);
 a.equal(cfg.run,'ae501');a.equal(context.run,cfg.run);a.equal(context.content,cfg.content);
 a.equal(context.content,opts.content);a.equal(context.tag,opts.tag);a.equal(context.group,opts.group);
 a(context.vintage&&context.tool&&context.session&&context.epoch);
 a.equal(context.input,kit.inputDigest);a.equal(context.color.depth,8);
 a.deepEqual(context.cards,Array.from(opts.cards,c=>c.id));
 const book=ledger(folder,{...context,tag:context.tag+'-'+context.input});
 a.equal(book.outstanding().length,0,'outstanding intent, never replay');
 return {book,context};
}
async function summarize(cfg,opts){
 const folder=kit.location(cfg,opts.tag,false);d.child(folder,[]);
 const {book,context}=metadata(folder,cfg,opts),plan=kit.sources();
 const ids=new Set(),owners=new Set(),cards=[];
 for(const card of opts.cards){
  const m=getCard(folder,context,card,plan,book);
  a(!ids.has(m.comp)&&!ids.has(m.uid));ids.add(m.comp);ids.add(m.uid);
  for(const member of Object.values(m.directories.fresh).flat()){
   a(!owners.has(member),'reused resource');owners.add(member);
  }
  cards.push(m);
  await new Promise(done=>setTimeout(done,35));
 }
 const results={identical:[],review:[],blocker:[]};
 for(const c of cards)results[c.verdict.status==='identical'?'identical':c.verdict.status==='inspect-blocker'?'blocker':'review'].push(c.id);
 const file=path.join(folder,'vintage-comparison.json');
 const report={schema:'dove-vintage-compare-v1',source:'50e91b87',content:context.content,fixture:context.fixture,
  tag:context.tag,group:context.group,receipts:context.tool,reference:context.input,analyzer:d.sha(fs.readFileSync(__filename)),
  pairs:12*cards.length,results,owners:[...owners].sort(),cards};
 if(fs.existsSync(file)){d.regular(file);a.deepEqual(d.read(file),report,'preserve the prior report');}
 else d.save(file,report);
 const digest=d.sha(fs.readFileSync(file));
 console.log(JSON.stringify({file,sha256:digest,content:report.content,old:report.source,pairs:report.pairs,results,
  owned:owners.size,activeAtEnd:cards.at(-1).comp,fixture:context.fixture}));
 return report;
}
module.exports={decoded,parameterDiff,edgeBlack,compare,verdict,frame,getCard,metadata,summarize};
