'use strict';
// No file writes, renderer invocation, installation or project access.
// The complete catalog below is a synthetic shape test, never a capture.
const {test}=require('node:test'),a=require('node:assert/strict'),p=require('node:path'),fs=require('node:fs');
const {dev,out,sha}=require('./legacy-data.cjs');
const proof=require('./capture-proof.cjs'),freeze=require('./freeze-ledger.cjs');
const d=proof.bind('ch01'),choice=require('../qa/chocolate-cover.cjs'),im=require('../qa/studio-import.cjs');
const {layout}=require('../qa/studio-pixels.cjs'),{html}=require('./ledger-view.cjs');
const id=x=>d.sha(JSON.stringify(x)).slice(0,16),source='e95fd1da',tag='ch01',pack='0cd5874bee258317';
const ctx={tag,content:source,run:'ae501',input:d.inputDigest,raw:'bright'};
function mock(){
 const tools=['studio-atlas','studio-pixels','studio-assets','studio-fixture','studio-ledger','studio-gallery','chocolate-profile','chocolate-qa','chocolate-cover'];
 const cards=d.cards.map(({id,name,kind})=>{
  const first=kind==='camera'?18:12,peak=18,last=first+11;
  const slot=choice.choose({id,first,last,peak});
  return {tag,name,id,kind,first,last,peak,cover:slot,file:'img/studio/'+id+'.png',reference:'references/'+tag+'-'+String(first).padStart(4,'0')+'.png',
   frames:Array.from({length:12},(_,n)=>({i:first+n,native:d.sha(id+'/'+n)}))};
 });
 return {schema:'dove-studio-atlas-v1',group:'all',tags:[tag],captureContent:source,run:'ae501',layout:structuredClone(layout),
  source:d.inputDigest,tools:Object.fromEntries(tools.map(n=>[n,sha(p.join(dev,'qa',n+'.cjs'))])),
  choices:{},picks:{},rawRGB:d.sha('example'),contexts:[{tag,identity:d.sha(JSON.stringify(ctx)),raw:Array(36).fill(null),open:[]}],
  missing:[],unselected:[],reviewOnly:false,cards};
}
test('121 个入口只接受巧克力收齐的完整批次，拒绝旧镜、预审、待确认和替代封面',()=>{
 const check=r=>proof.header(r,ctx,source,tag,id(r),121);
 const r=mock();check(r);
 for(const mut of [
  v=>v.source='e5eb44c1b0031ee43d5409adcb4d67bf461348f564d8a3a5737e3a1607a23445',
  v=>v.run='ae502',v=>v.tags=['b4'],v=>v.group='finished',v=>v.picks.bright='ch02',
  v=>v.contexts[0].open=null,v=>v.contexts[0].open=['pending'],v=>v.contexts[0].identity='wrong',
  v=>v.reviewOnly=true,v=>v.layout.cell=[192,108],v=>v.cards.pop(),v=>v.cards[0].tag='b4',
  v=>v.cards[1]=v.cards[0],v=>v.cards[1].file='img/studio/bright.png',v=>v.cards[0].cover=12,
  v=>v.cards[0].peak+=12,v=>v.cards[0].frames.reverse(),v=>v.unselected.push('bright'),
  v=>v.tools['chocolate-cover']='0'.repeat(64)
 ]){
  const changed=structuredClone(r);mut(changed);a.throws(()=>check(changed));
 }
 a.throws(()=>proof.header(r,ctx,source,tag,'f'.repeat(16),121));
 const legacy=structuredClone(r);
 for(const id of ['portal','slit','pip'])legacy.cards.push({...r.cards[0],id,file:'img/studio/'+id+'.png'});
 a.throws(()=>proof.header(legacy,ctx,source,tag,id(legacy),124));
 for(const id of ['portal','slit','pip']){
  const extra=structuredClone(r);Object.assign(extra.cards[0],{id,file:'img/studio/'+id+'.png'});
  a.throws(()=>check(extra));
 }
 const subset=structuredClone(r);subset.cards=subset.cards.slice(0,4);subset.reviewOnly=true;subset.contexts[0].open=null;
 proof.header(subset,ctx,source,tag,id(subset),4,true);
 a.throws(()=>proof.header(subset,ctx,source,tag,id(subset),4,false));
 a.throws(()=>proof.bind('b4'));a.throws(()=>proof.bind('../ch01'));check(r);
});
test('封面索引沿用相对序号，真实峰帧与原始摘要独立保留',()=>{
 const r=mock(),c=r.cards.find(t=>t.id==='fx-glow');a.equal(c.peak,18);
 const poster=freeze.cover(c,choice.check);a.equal(poster,6+choice.offsets[c.id]);a.notEqual(poster,6);
 a.equal(c.frames[poster].i,18+choice.offsets[c.id]);a.equal(c.frames[c.peak-c.first].i,18);
 const entries=im.entriesFor(r.cards);a.equal(entries[c.id].poster,poster);a.equal(entries[c.id].sample,'chocolate-960');
 a.equal(entries[c.id].inputDigest,d.inputDigest);a.deepEqual(entries[c.id].cell,[288,162]);
 a.notEqual(c.frames[poster].native,c.frames[6].native);
 const old={...c};delete old.cover;a.equal(freeze.cover(old),6);
 for(const bad of [null,11.5,-1,12,'5',6])a.throws(()=>freeze.cover({...c,cover:bad},choice.check));
 const swapped=structuredClone(c);swapped.frames[6]=swapped.frames[5];a.throws(()=>freeze.cover(swapped));
});
test('逐帧评估必须锁定正确的实拍、图集、工具、原图和卡片顺序',()=>{
 const r=mock(),audit=d.sha('test');
 const q={schema:'dove-studio-evaluation-v1',tool:sha(p.join(dev,'qa/studio-evaluate.cjs')),content:source,run:'ae501',
  tags:[tag],pack:id(r),atlas:audit,source:r.source,rawRGB:r.rawRGB,cards:r.cards.map(c=>({id:c.id}))};
 const check=obj=>proof.quality(obj,r,id(r),audit);check(q);
 for(const mut of [o=>o.source='old',o=>o.atlas=d.sha('wrong'),o=>o.rawRGB='old',o=>o.content='83c4ab2a',o=>o.cards.reverse(),o=>o.cards.pop(),o=>o.tool='wrong']){
  const copy=structuredClone(q);mut(copy);a.throws(()=>check(copy));
 }
});
test('网页与预览索引分列库封面和峰帧，历史批次不充作预览',()=>{
 const r=mock(),routes=r.cards.map(c=>({...c,aliases:[],capture:{first:c.first,last:c.last,peak:c.peak,cover:c.cover,posterFrame:c.first+c.cover,
  content:source,round:tag,sheetProof:'studio/rig/gallery-release-32/'+c.file,frame:'ch01/frame-0018.png',poster:'ch01/frame-00'+(c.first+c.cover)+'.png'}}));
 const text=html({params:[],routeList:routes,edition:{sample:'chocolate-960',source,tag},counts:[{total:121}]});
 a(text.includes('14-巧克力预览索引.csv'));a(text.includes('AE 回执峰帧 F'));a(text.includes('库封面 F'));
 a(!text.includes('coupe-640'));a(!text.includes('/b4/'));
 const data=JSON.parse(text.slice(text.lastIndexOf(')({"params":')+2,text.lastIndexOf(');</script>')));
 a.equal(data.routes.length,121);a(!data.routes.some(c=>['pip','portal','slit'].includes(c.id)));
 const sample=data.routes.find(x=>x.id==='fx-glow').capture;
 a.deepEqual([sample.posterFrame,sample.peak],[18+choice.offsets['fx-glow'],18]);
});
const partial=p.resolve(out,'../studio/rig/gallery-release-32/atlas-review/ae501/pending/studio-atlas',source,tag,pack);
test('只读复核首批真实 20 张 240 帧；明确拒绝当作完整预览',{skip:!fs.existsSync(partial)},()=>{
 // The first edition has a 640px gate. Verify the original signed-off file
 // set and its 240 native frames, then reject it from the 960px workflow.
 const verified=p.join(partial,'verified.json'),json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
 a.equal(sha(verified),'c4e2a8d13ed167d351da48b2631bfb97d8abc815c648bbb537c2c508c0b4d66f');
 for(const [file,digest] of Object.entries(json(verified)))a.equal(sha(p.join(partial,file)),digest);
 const audit=json(p.join(partial,'audit.json')),dir=p.join(d.reviewRoot,'ae501/studio',source,tag);
 a.equal(id(audit),pack);a.equal(audit.cards.length,20);a.equal(audit.captureContent,source);a.deepEqual(audit.tags,[tag]);
 a.equal(audit.source,'7cb025cd7f13215dde43f782003406044dca9b89d4f78b0e361fa1046472181c');
 a.notEqual(audit.source,d.inputDigest);
 const old=json(p.join(dir,'context.json'));a.equal(old.input,audit.source);
 const token=d.sha(JSON.stringify([old.run,old.content,old.epoch,old.session,old.tag,old.input]));
 function historical(head){
  const result=json(head+'.receipt.json'),intent=json(head+'.intent.json');
  a.equal(result.token,token);a.equal(intent.token,token);a.equal(result.intent,d.sha(JSON.stringify(intent)));
  return result.data;
 }
 for(const c of audit.cards){
  a.equal(c.frames.length,12);a.equal(sha(p.join(partial,c.file)),c.sha256);
  a.equal(d.sha(JSON.stringify(historical(p.join(dir,c.id,'apply')))),c.apply);
  a.equal(d.sha(JSON.stringify(historical(p.join(dir,c.id,'create')))),c.create);
  for(const [i,frame] of c.frames.entries()){
   a.equal(frame.i,i+c.first);
   const head=p.join(dir,c.id,'frame-'+String(frame.i).padStart(4,'0'));
   a.equal(sha(head+'.png'),frame.native);
   const r=historical(head);a.equal(r.info.sha256,frame.native);a.equal(d.sha(JSON.stringify(r)),frame.receipt);
  }
 }
 a.throws(()=>proof.preview(source,tag,pack),e=>e.actual===audit.source&&e.expected===d.inputDigest);
 a.throws(()=>proof.readAtlas(source,tag,pack,false));
 a.throws(()=>proof.preview(source,'b4',pack));
});
