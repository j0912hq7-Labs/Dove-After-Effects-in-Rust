'use strict';
// Exercise the current product's actual poster/animation functions with
// synthetic strips only. The local reader sees bytes, never a real path.
const t=require('node:test'),a=require('node:assert/strict');
require('./chocolate-profile.cjs').activate();
const d=require('./studio-assets.cjs'),px=require('./studio-pixels.cjs'),{player}=require('./chocolate-view.cjs');
const {layout}=px,[width,height]=layout.cell;
function build(){
 const cells=Array.from({length:12},(_,frame)=>{
  const rgb=Buffer.alloc(width*height*3,(frame+1)*19);rgb[0]=frame;rgb[rgb.length-1]=255-frame;return rgb;
 });
 const data=px.sheet(cells);
 const cards=['bright','roto-cutout','push'].map((id,i)=>{
  const c=d.cards.find(item=>item.id===id),first=c.kind==='camera'?18:12;
  return {...c,file:'img/studio/'+id+'.png',captureContent:'0bcdef12',sha256:d.sha(data),tag:'ch01',
   background:id==='roto-cutout'?'checker':'black',first,peak:first+[0,6,11][i],last:first+11,
   frames:cells.map((b,n)=>({i:first+n,cell:d.sha(b)}))};
 });
 return {data,cards};
}
t('production artwork honors first, center and final covers, all actual rectangles, return and reduced movement',async()=>{
 const {data,cards}=build(),engine=player(cards,()=>data);
 for(const c of cards){
  const record=await engine.replay(c);
  a.deepEqual(record.seen,[record.cover,0,1,2,3,4,5,6,7,8,9,10,11,0,record.cover,record.cover]);
 }
 a.deepEqual(engine.stats(),{open:0,peak:1,reads:9,decodes:9});
});
t('valid 1728x324 high-detail PNG crosses the old 1 MiB limit intact',async()=>{
 let seed=29571104;
 const cells=Array.from({length:12},()=>{
  const rgb=Buffer.alloc(width*height*3);
  for(let i=0;i<rgb.length;i++){
   seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;rgb[i]=seed&255;
  }
  return rgb;
 });
 const data=px.sheet(cells);a(data.length>1048576&&data.length<2097152);
 const card={...build().cards[0],sha256:d.sha(data),frames:cells.map(b=>({cell:d.sha(b)}))};
 const engine=player([card],()=>data);await engine.replay(card);a.equal(engine.stats().open,0);
});
t('a mismatched image blocks only that ID before bitmap construction',async()=>{
 const {data,cards}=build(),bad=Buffer.from(data);bad[bad.length-18]^=1;
 const engine=player(cards,c=>c.id===cards[0].id?bad:data);
 const v=engine.attach(cards[0]);v.near=true;engine.ctx.loadSheet(v,false);await engine.settle();
 a.equal(v.rejectedSheet,true);a.equal(v.card.dataset.sheetError,'file');a.equal(v.card.dataset.example,'示意');
 a.equal(engine.stats().decodes,0);
 await engine.replay(cards[1]);a.equal(engine.stats().open,0);
});
t('an unverified source, wrong geometry or stale SHA stays a labeled fallback, without a read',()=>{
 const {data,cards}=build();
 for(const patch of [{sample:'coupe-640'},{cell:[192,108]},{inputDigest:d.sha('other')},{sourceProof:'invalid'}]){
  const engine=player(cards,()=>data);
  Object.assign(engine.ctx.w.DoveCardPreviews.bright,patch);
  const v=engine.attach(cards[0]);a(!v.sheet);a.equal(v.card.dataset.example,'示意');a.equal(engine.stats().reads,0);
 }
});
t('leaving the viewport, hiding the page and missing local verification never retain a stale bitmap',async()=>{
 const {data,cards}=build();
 const engine=player(cards,()=>data);
 const view=engine.attach(cards[0]);view.near=true;
 engine.ctx.loadSheet(view,false);engine.ctx.retireSheet(view);await engine.settle();a(!view.art);
 a.equal(engine.stats().open,0);
 const hidden=engine.attach(cards[1]);hidden.near=true;
 engine.ctx.doc.hidden=true;engine.ctx.loadSheet(hidden,false);
 a.equal(engine.ctx.decoding,0);a.equal(engine.stats().open,0);
 engine.ctx.doc.hidden=false;engine.ctx.nextSheet();await engine.settle();a(hidden.art);
 engine.ctx.retireSheet(hidden);
 const missing=engine.attach(cards[2]);missing.near=true;
 delete engine.ctx.w.cep_node;
 engine.ctx.loadSheet(missing,false);await engine.settle();a(!missing.art);a.equal(missing.card.dataset.sheetError,'local');
 a.equal(engine.stats().open,0);
});
