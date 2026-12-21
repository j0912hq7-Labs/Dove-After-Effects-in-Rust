'use strict';
// Offline Windows evidence collection. Run independently after the root
// operator archives a label. Never infer proof from a completed mock test
// or the presence of installed extension files.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {root,out,read,sha,rel}=require('./legacy-data.cjs'),captures=require('./capture-proof.cjs');
const home=path.resolve(out,'..'),ev=path.join(home,'ae501'),readJSON=f=>JSON.parse(read(f));
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sets=[
 ['hot-7','cef97d98','b1','2d8abb01ec5ef314',124,'e39994a42888a58c81d79ca9cc0cad0497daee40098187106ff49f6cbae7405c'],
 ['hot-8','aac7bada','b2','a02dde7a3045b58b',37,'04bb7e0238b70f21cd7c4db007aa3a15fa347640031ddabdc798389a5008b398']
];
const matrices=[['hot-6','71519ccc','cards35',35,48],['hot-8','aac7bada','silk6',6,21],['hot-9','1684170f','speed6',6,21]];
const bpcSets=[['hot-11','5d817ddd','hp5','色深-5d817ddd-hp5-d51bfe871a93'],['hot-11','5d817ddd','hp6','色深-5d817ddd-hp6-e8d3ed842486']];
bpcSets.push(['hot-13','ad6853e7','hp7','色深-ad6853e7-hp7-61024b8114da']);
const charts=[['hot-11','5d817ddd','bd1','色卡-bd1-ov2-eb148519dbc8'],['hot-11','5d817ddd','ov2','色卡-bd1-ov2-eb148519dbc8']];
const file=path.join(out,'逐卡实拍关联.json');
function fingerprint(f){
 const st=fs.lstatSync(f);A.ok(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1);
 A.ok(rel(f).startsWith(rel(home)+'/'));return sha(f);
}
function link(freeze,content,round,proof,raw){
 const f=path.join(ev,freeze,'frozen.json'),data=readJSON(f);
 A.equal(data.content,content);A.match(data.snap['wasm/engine.wasm'],/^[0-9a-f]{64}$/);
 const record={os:'Windows x64',content,round,freeze:rel(f),freezeSha256:fingerprint(f),
  frozenEngine:data.snap['wasm/engine.wasm'],proof:rel(proof),sha256:fingerprint(proof)};
 if(raw){record.cross=rel(raw);record.crossSha256=fingerprint(raw);}
 return (id,caseFile,fields)=>({...record,id,caseProof:rel(caseFile),caseSha256:fingerprint(caseFile),...fields});
}
function frame(record,v,info,i){
 A.equal(record.i,i);A.equal(v.i,i);A.equal(info.frame,i);A.equal(info.origin,record.comp);A.equal(info.target,record.effect);
 A.deepEqual(info.reply,{comp:record.comp,target:record.effect,uid:record.uid,preset:record.id,frame:i});
 A.equal(info.info.sha256,record.native);A.equal(digest(info),record.receipt);
 A.equal(v.alpha.min,record.alpha.min);A.equal(v.alpha.max,record.alpha.max);
 A.equal(record.translucent,v.alpha.changed);A.equal(record.transparent,v.alpha.zero);
}
function studio([freeze,content,tag,pack,count,hash],deep=false){
 A.match(freeze,/^hot-[1-9][0-9]*$/);A.match(content,/^[a-f0-9]{8}$/);A.match(pack,/^[a-f0-9]{16}$/);A.match(hash,/^[a-f0-9]{64}$/);
 const disk=captures.bind(tag),{ledger}=require('../qa/studio-ledger.cjs');
 const dir=disk.chocolate?disk.locations({run:'ae501',content,proof:ev},tag,false):path.join(ev,'studio',content,tag);
 const ctx=readJSON(path.join(dir,'context.json'));
 const book=ledger(dir,ctx),qroot=path.join(disk.reviewRoot,'atlas-review');
 const proof=path.join(qroot,'quality',pack,'frames.json'),quality=readJSON(proof);
 A.equal(fingerprint(proof),hash);A.equal(quality.content,content);A.equal(quality.run,'ae501');A.equal(quality.pack,pack);
 const raw=path.join(qroot,'ae501','pending','studio-atlas',content,tag,pack,'audit.json'),a=readJSON(raw);
 A.equal(fingerprint(raw),quality.atlas);A.equal(a.captureContent,content);A.equal(a.run,quality.run);
 A.equal(ctx.content,content);A.equal(ctx.tag,tag);A.deepEqual(a.tags,[tag]);A.deepEqual(quality.tags,[tag]);
 captures.header(a,ctx,content,tag,pack,count);
 captures.quality(quality,a,pack,fingerprint(raw));
 if(disk.chocolate){
  A.equal(deep,true,'chocolate releases require native image hashes');
  A.equal(captures.fixed(proof).sha256,hash);
  const replay=captures.readAtlas(content,tag,pack);
  A.deepEqual(replay.report,a);A.equal(replay.dir,dir);A.equal(replay.raw,raw);
 }
 A.equal(a.cards.length,count);A.equal(quality.cards.length,count);A.equal(new Set(a.cards.map(c=>c.id)).size,count);
 const collect=link(freeze,content,'逐帧 '+tag,proof,raw);
 return a.cards.map(c=>{
  const id=c.id,metric=quality.cards.find(t=>t.id===id);A.ok(metric);A.equal(metric.tag,tag);A.equal(metric.kind,c.kind);
  A.equal(metric.frames.length,12);A.equal(c.frames.length,12);A.equal(c.last-c.first,11);A.equal(metric.peak,c.peak);
  const app=book.receipt(id,'apply'),target=app.target;
  A.equal(digest(app),c.apply);A.equal(digest(book.receipt(id,'create')),c.create);
  A.deepEqual([target.id,target.uid,target.comp,target.first,target.last,target.peak],[c.effect,c.uid,c.comp,c.first,c.last,c.peak]);
  const caseFile=path.join(dir,id,'apply.receipt.json');
  if(disk.chocolate){
   A.equal(metric.name,c.name);A.equal(metric.frameCount,12);A.equal(metric.bytes,c.bytes);
   A.equal(metric.cover,c.first+c.cover);A.equal(metric.coverMAE,metric.frames[c.cover].mae);
   A.equal(metric.minimum,Math.min(...metric.frames.map(f=>f.alpha.min255)));
   A.equal(metric.damaged,metric.frames.filter(f=>f.alpha.changed).length);A.equal(metric.peakMAE,metric.frames[c.peak-c.first].mae);
  }
  for(let n=0;n<12;n++){
   const i=c.first+n,step='frame-'+String(i).padStart(4,'0'),info=book.receipt(id,step);
   frame({...c.frames[n],id,uid:c.uid,comp:c.comp,effect:c.effect},metric.frames[n],info,i);
   A.equal(info.info.file,step+'.png');A.equal(info.info.width,640);A.equal(info.info.height,360);
   if(deep)A.equal(fingerprint(path.join(dir,id,info.info.file)),info.info.sha256);
  }
  const cutout=id==='roto-cutout',bad=metric.minimum<255&&!cutout;
  if(cutout)A.equal(metric.background,'checker');
  const alpha=bad?'检测到覆盖减少 '+metric.damaged+'/12 帧，最低 '+metric.minimum+'/255，须看修复后复拍':
   cutout?'去背景的透明区单列，待核轮廓':'全段最低覆盖 255/255';
  if(disk.chocolate)A.ok(!bad,'unexpected transparency '+id);
  return collect(id,caseFile,{scope:disk.chocolate?'巧克力实拍样片':'实拍样片',frames:12,uid:c.uid,issue:bad,
   result:'640×360，帧 '+c.first+'–'+c.last+'，峰值 '+c.peak+'，相对原片平均通道差 '+metric.peakMAE.toFixed(3)+'/255。'+alpha+'。'});
 });
}
function matrixRecord(p,content,label,id,expected){
 A.equal(p.content,content);A.equal(p.id,'ae501');A.equal(p.mark,label);A.equal(p.card,id);A.equal(p.complete,true);
 A.equal(p.images.length,expected);A.equal(p.before.layers,p.after.layers);A.match(p.before.layers,/^[0-9a-f]{64}$/);
 A.equal(p.before.host.content,content);A.equal(p.after.host.content,content);
 for(const h of [p.before.host,p.after.host]){A.equal(h.layers,47);A.equal(h.comp,2);A.equal(h.instances.length,0);}
 A.equal(new Set(p.images.map(v=>v.key)).size,expected);
 const before=p.images.filter(x=>x.phase==='on'),neutral=p.images.filter(x=>x.phase==='zero'),reset=p.images.filter(x=>x.phase==='back');
 const ticks=Array.from({length:10},(_,i)=>56+i);
 A.deepEqual(before.map(t=>t.frame),ticks);A.deepEqual(neutral.map(t=>t.frame),ticks);A.deepEqual(reset.map(t=>t.frame),[61]);
 if(label==='cards35')for(const k of [0,1,5,15,25,50,75,99,100]){
  A.deepEqual(p.images.filter(v=>v.phase==='sweep'+k).map(t=>t.frame),[59,61,63]);
 }
 for(const row of p.images){
  A.equal(row.width,2160);A.equal(row.height,3840);A.match(row.sha,/^[a-f0-9]{64}$/);A.equal(row.layers,48);
  const value=row.phase==='zero'?0:row.phase==='on'||row.phase==='back'?100:Number(row.phase.slice(5));
  A.equal(row.value,value);
  if(row.phase==='sweep0')A.equal(row.sha,p.source[row.frame],id+' 九档归零');
  if(row.phase==='sweep100')A.equal(row.sha,before.find(u=>u.frame===row.frame).sha,id+' 九档满强度');
 }
 for(const v of neutral)A.equal(v.sha,p.source[v.frame],id+' 归零');
 for(const v of reset)A.equal(v.sha,before.find(u=>u.frame===v.frame).sha,id+' 复位');
 return {frames:expected,scope:'合成矩阵',issue:!!p.issues.length,
  result:'2160×3840，原生导图回执 '+expected+' 张，归零 '+neutral.length+' 帧与原图、恢复 '+reset.length+' 帧与初始效果哈希一致。'+
   (label==='cards35'?'另有九档总强度。':'丝滑开关切换。')+'记录提示 '+p.issues.length+' 条。'};
}
function matrix([freeze,content,label,count,expected]){
 const dir=path.join(ev,'matrix',content,label),list=fs.readdirSync(dir).filter(c=>/^[A-Za-z0-9_-]+\.json$/.test(c)&&!c.startsWith('before-')).sort();
 A.equal(list.length,count);
 return list.map(name=>{
  const f=path.join(dir,name),v=readJSON(f),id=name.slice(0,-5);
  return link(freeze,content,'合成 '+label,f)(id,f,matrixRecord(v,content,label,id,expected));
 });
}
function colour([freeze,content,tag,folder],key){
 const isBPC=key==='bpc',dir=path.join(ev,key,content,tag);
 const raw=path.join(dir,'summary.json'),s=readJSON(raw);
 A.equal(s.content,content);A.equal(s.label,tag);A.equal(s.restored,true);A.equal(s.run,'ae501');
 const proof=path.join(out,folder,isBPC?'色深复核.json':'核查记录.json');
 const index=readJSON(proof)[isBPC?'runs':'batches'].find(v=>v.content===content&&v.label===tag);
 A.equal(isBPC?index.hash:index.hashes['summary.json'],fingerprint(raw));
 A.equal(index.frames,s.frames);A.equal(index.rows.length,s.items.length);
 const collect=link(freeze,content,(isBPC?'位深 ':'色卡 ')+tag,proof,raw);
 return s.items.map(item=>{
  const {type,bits,target}=item,fx=isBPC||target.mode==='fx',id=fx?'fx-'+type:type;
  const sub=isBPC?'b'+bits+'-'+type:fx?type:item.set+'-'+item.name;
  const record=path.join(dir,sub+'.json');A.deepEqual(readJSON(record),item);
  const row=index.rows.find(v=>v.uid===target.uid&&v.type===type);A.ok(row);
  if(isBPC){
   A.equal(row.bits,bits);A.deepEqual(row.issues,item.issues);A.equal(row.frames.length,11);
   const media=row.frames.map(f=>f.sha);A.deepEqual(item.frames.map(f=>f.sha),media);
   const extra=row.float?'超白 '+row.float.high[0].toFixed(4)+'，负值 '+row.float.negative[0].toFixed(4)+'。':'';
   return collect(id,record,{scope:'位深色卡',frames:11,issue:!!row.issues.length,uid:target.uid,
    result:bits+' 位 '+(row.backend||type)+'，实底损伤 '+row.constant+' 像素，半透明均值 '+row.half.mean.toFixed(5)+'，归零等误差项 '+row.off.length+'。'+extra+
    '原始提示 '+row.issues.length+' 条'+(row.issues.length?'，'+row.issues.join('、'):'')+'。'});
  }
  const count=(item.frames||item.steps).length;
  return collect(id,record,{scope:'分档色卡',frames:count,uid:target.uid,issue:!!item.issues.length,
   result:(fx?'5.0 兼容叠加，'+row.edits+' 次调整':item.name+' 五带色卡')+'，'+count+' 帧，原始提示 '+item.issues.length+' 条。'});
 });
}
function build(deep=false){
 const rows=[...matrices.flatMap(matrix),...sets.flatMap(x=>studio(x,deep)),...bpcSets.flatMap(x=>colour(x,'bpc')),...charts.flatMap(x=>colour(x,'chart'))];
 A.equal(new Set(rows.map(v=>v.caseProof)).size,rows.length);
 return rows;
}
function check(){
 if(!fs.existsSync(file))return [];
 const all=readJSON(file),visited=new Map(),data={};
 A.ok(all.length);A.equal(new Set(all.map(row=>row.caseProof)).size,all.length);
 for(const item of all){
  A.equal(item.os,'Windows x64');A.ok(item.id&&item.round&&item.content&&item.scope&&item.frames>0&&item.result);
  for(const [field,sum]of [['freeze',item.freezeSha256],['proof',item.sha256],['caseProof',item.caseSha256],['cross',item.crossSha256]]){
   if(field==='cross'&&!item.cross)continue;
   const f=path.resolve(root,item[field]);if(!visited.has(f))visited.set(f,fingerprint(f));A.equal(visited.get(f),sum);
   if(field==='freeze'){
    data[f]??=readJSON(f);A.equal(data[f].content,item.content);A.equal(data[f].snap['wasm/engine.wasm'],item.frozenEngine);
   }
  }
 }
 return all;
}
if(require.main===module){
 // This pooled table predates the retirement. New recordings go to a
 // separate release via freeze-ledger, never into the historical JSON.
 const flags=process.argv.slice(2);A(flags.every(v=>v==='--check'||v==='--pixels'));
 const data=build(flags.includes('--pixels'));
 A.equal(digest(readJSON(file)),digest(data));
 A.deepEqual(check(),data);
 console.log(JSON.stringify({readOnly:true,historical:true,records:data.length,unique:new Set(data.map(r=>r.id)).size,frames:data.reduce((n,r)=>n+r.frames,0),warnings:data.filter(r=>r.issue).length}));
}
module.exports={build,check,frame,matrixRecord,studio};
