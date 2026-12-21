'use strict';
const test=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const d=require('./studio-assets.cjs'),q=require('./studio-import.cjs'),{layout,sheet}=require('./studio-pixels.cjs');
const png=require('../Dove/js/png.js');
test('both real HTML entry points accept a single reversible deferred catalog before studio',()=>{
 for(const page of ['index.html','camera.html']){
  const original=fs.readFileSync(path.join(__dirname,'../Dove',page)),base=q.cleanHTML(original),next=q.patchHTML(base);
  a.deepEqual(q.cleanHTML(next),base);a.deepEqual(q.patchHTML(next),next);
  a.equal(next.toString().split('js/card-previews.js').length,2);a(next.indexOf('js/card-previews.js')<next.indexOf('js/studio.js'));
  a.throws(()=>q.patchHTML(Buffer.concat([next,next])));
  a.throws(()=>q.patchHTML(Buffer.concat([base,Buffer.from('<script src="js/card-previews.js" defer></script>')])));
 }
});
test('mismatched, mixed, or stale content never yields a package overlay',()=>{
 const expected={content:'5d817ddd',diff:[]},old={content:'cef97d98',diff:['wasm/vision.wasm']};
 a(q.eligible([expected],false,expected.content));
 a.equal(q.eligible([old,expected],true,expected.content),false);
 a.throws(()=>q.eligible([old,expected],false,expected.content));
 a.throws(()=>q.eligible([old],false,old.content));
 a.throws(()=>q.eligible([expected],false,old.content));
 const boot=Buffer.from("var TABLE = 'x=y';\nconst x=1;");
 a.equal(q.stableBoot(boot),q.stableBoot(Buffer.from("var TABLE = 'x=z';\nconst x=1;")));
 a.notEqual(q.stableBoot(boot),q.stableBoot(Buffer.from("var TABLE = 'x=y';\nconst x=2;")));
});
test('all canonical names and kinds match before the script can be generated',()=>{
 const cards=JSON.parse(JSON.stringify(d.cards)),batch={report:{rawRGB:'abc',cards}};
 a.equal(q.select([batch],false).length,121);
 cards[0].name+='?';a.throws(()=>q.select([batch],false));
 cards[0].name=d.cards[0].name;cards[0].kind='wrong';a.throws(()=>q.select([batch],false));
 cards[0].kind=d.cards[0].kind;cards.pop();a.throws(()=>q.select([batch],false));
});
test('permuted cell, wrong timeline slot, duplicate frame, invalid cover and non-cutout alpha are blocked',()=>{
 const cells=Array.from({length:12},(_,slot)=>Buffer.alloc(192*108*3,slot*16));
 const pic=png.decode(sheet(cells));
 const make=()=>({id:'bright',first:12,last:23,peak:18,background:'black',
  frames:cells.map((buf,i)=>({i:12+i,cell:d.sha(buf),native:d.sha('n'+i),receipt:d.sha('r'+i),alpha:{depth:8},translucent:0}))});
 q.validateCells(make(),pic);
 for(const change of [
  c=>c.frames[4].i++,c=>c.frames[2].native=c.frames[6].native,c=>c.frames[3].translucent=1,c=>c.peak=24,c=>c.frames.pop()
 ]){
  const c=make();change(c);a.throws(()=>q.validateCells(c,pic));
 }
 [cells[4],cells[9]]=[cells[9],cells[4]];
 a.throws(()=>q.validateCells(make(),pic));
 const cut=make();cut.id='roto-cutout';cut.background='checker';cut.frames[0].translucent=1;
 q.validateCells(cut,png.decode(sheet(cells)));
 a.equal(layout.columns,6);
});
// Replay the actual production poster/animation functions at exact 30 fps timestamps.
// The canvas double records pixel regions. It does not imply browser decode or AE playback.
if(process.env.DOVE_STUDIO_IMPORT_REPLAY)test('all 121 poster and hover frame regions follow the tagged atlas',async()=>{
 const tag=process.env.DOVE_STUDIO_IMPORT_REPLAY;a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
 const vm=require('node:vm'),crop=require('./studio-evaluate.cjs').crop;
 const root=d.child(path.dirname(d.base),['atlas-review','imports','ae501',tag]);
 const trace=d.read(path.join(root,'trace.json')),entries=q.scriptFor(trace.cards).toString();
 a.equal(trace.cards.length,121);a.equal(trace.script,d.sha(entries));
 const source=fs.readFileSync(path.join(__dirname,'../Dove/js/studio.js'),'utf8');
 const start=source.indexOf('var motion = null, waitingSheets = []'),end=source.indexOf('function discardSheets()',start);
 a(start>=0&&end>start);
 let tick=null,region=null,current=null;
 const classes=new Set(),node=(tag,style,text)=>({tag,style,text,dataset:{},remove(){},getContext(){
  return {drawImage(pic,x,y,w,h,l,t,dw,dh){
   a.equal(pic.file,current.file);a.deepEqual([w,h,l,t,dw,dh],[192,108,0,0,192,108]);
   a.equal(x%w,0);a.equal(y%h,0);region=layout.columns*y/h+x/w;
  }};
 }});
 const window={requestAnimationFrame:cb=>{tick=cb;return 1;},cancelAnimationFrame:()=>{tick=null;}};
 class Bitmap{
  set src(v){this.file=v;this.naturalWidth=1152;this.naturalHeight=216;this.onload();}
 }
 const context=vm.createContext({window,w:window,Image:Bitmap,attr(){},hovering:null,node,performance:{now:()=>0},
  doc:{hidden:false},quiet:()=>false,page:()=>'library'});
 vm.runInContext(entries+'\n'+source.slice(start,end),context,{timeout:1000});
 const result=[];
 for(const c of trace.cards){
  const data=fs.readFileSync(path.join(root,'review',c.file));
  a.equal(d.sha(data),c.sha256);const native=png.decode(data);
  current=c;
  const card={title:c.name,isConnected:true,dataset:{},insertBefore(){},querySelector(){return {appendChild(){}};},
   classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)}};
  const tracked={card,preset:{id:c.id},wrap:{isConnected:true,hidden:false}};
  context.attachSheet(tracked);context.hovering=tracked;context.loadSheet(tracked,true);
  a(classes.has('has-sheet'));a.equal(card.dataset.example,'AE 样片');a.equal(region,(c.cover??(c.peak-c.first)));
  a.equal(!!tracked.alphaBadge,c.background==='checker');
  const observed=[];
  for(let k=0;k<=12;k++){
   tick((k+.02)*1000/30);
   a.equal(region,k%12);a.equal(+tracked.art.dataset.frame,k%12);
   const hash=d.sha(crop(native,region));a.equal(hash,c.frames[k%12].cell);observed.push(region);
  }
  context.stopMotion();a.equal(tick,null);a.equal(region,(c.cover??(c.peak-c.first)));
  context.retireSheet(tracked);a(!tracked.art&&!classes.has('has-sheet'));a.equal(card.dataset.example,'示意');
  result.push({id:c.id,source:c.captureContent,name:c.name,poster:region,observed});
  await new Promise(resolve=>setTimeout(resolve,12));
 }
 console.log('region checks',result.length,result.reduce((n,q)=>n+q.observed.length,0));
});
