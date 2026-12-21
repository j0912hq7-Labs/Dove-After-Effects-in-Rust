'use strict';
// AE operator only. Run on a clean, owned ae501 branch. No project open/save/restore in this driver.
// node qa/studio-roto-native.cjs ae501 run r1 cards          four real cards, default masks
// node qa/studio-roto-native.cjs ae501 run r2 pick           dedicated paired clip, click / miss / resize
// node qa/studio-roto-native.cjs ae501 run r3 history        same plus one undo and redo; must remain exclusive
// node qa/studio-roto-native.cjs ae501 status r3 history     observe only, never replays an intent
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),bench=require('./studio-cam-bench.cjs'),png=require('../Dove/js/png.js');
const {tick}=require('./studio-ledger.cjs');
function metadata(x,comp,layer,m) {
 if(m.kind!=='roto'||m.role!=='reveal'||m.frames!==x.last-x.first+1||!m.outDir||!m.assets)
  throw Error('not the expected reveal');
 var assets=[],names=['fieldA','fieldB','fieldT','maskA','output','mix','shotA','shotB','sequence'],i,item,id;
 for(i=0;i<names.length;i++){
  id=m.assets[names[i]];item=id?p.itemByID(id):null;
  if(!item||item instanceof FootageItem&&item.footageMissing)throw Error('missing Roto asset '+names[i]);
  assets.push([names[i],id]);
 }
 return {id:layer.id,uid:m.uid,comment:layer.comment,frames:m.frames,dir:m.outDir,window:m.window,picks:m.picks||null,
   source:[m.aId,m.bId],layers:comp.numLayers,assets:assets,sequence:m.picture?m.picture.dir:null};
}
const digest=b=>disk.sha(b);
function maskDetail(data) {
 const {width:w,height:h,channels:c,depth,data:p}=png.decode(data);
 a([8,16].includes(depth)&&w===640&&h===360);let on=0,right=0,center=0;
 for(let i=0;i<w*h;i++)if(p[i*c]>=(depth===16?32768:128)){
  on++;center+=(i%w)+.5;if(i%w>=w/2)right++;
 }
 return {on,right:on?right/on:0,center:on?center/w/on:null};
}
function output(out,m,choices) {
 a.match(m.uid,/^Roto_[a-z0-9]+$/);
 const dir=disk.child(path.join(out,'fixture 德芙Roto'),[m.uid,'out']);
 a.equal(path.resolve(m.dir),dir,'unowned proof directory');
 return inspectOutput(dir,m,choices);
}
function inspectOutput(dir,m,choices) {
 const read=name=>{const f=path.join(dir,name);disk.regular(f);return fs.readFileSync(f);};
 const seg=JSON.parse(read('seg.json')),info=JSON.parse(read('info.json'));
 a.equal(seg.count,m.frames);a.equal(info.count,m.frames);
 a.equal(seg.vision.sha,disk.sha(fs.readFileSync(path.join(__dirname,'../Dove/wasm/vision.wasm'))),'actual helper wasm differs');
 a.deepEqual(seg.size,[640,360]);a.deepEqual(info.fieldSize,[640,360]);
 const hashes={},sides={};
 for(const side of ['a','b']){
  const choice=choices?.[side];
  a.equal(info[side].coverage.length,m.frames);
  if(choice){
   const selection=seg[side].selection;
   a.equal(selection.frames,m.frames);a.equal(selection.reference,side==='a'?0:m.frames-1);
   a.equal(selection.point.length,2);
   for(const [i,n] of choice.entries()){
    a(Math.abs(n-m.picks[side][i])<.02,'wrong click coordinate');
    a(Math.abs(selection.point[i]-m.picks[side][i])<1e-6,'helper chose a different point');
   }
   a(seg[side].instances>=2&&info[side].found);
  }else{a(!m.picks?.[side]);a(!seg[side].selection);}
  const masks=sides[side]=[];
  for(let i=0;i<m.frames;i++)for(const kind of ['mask','field']){
   const name=side+kind+'_'+tick(i)+'.png',b=read(name);hashes[name]=digest(b);
   a(png.complete(b));
   if(kind==='mask'){
    const q=maskDetail(b);masks.push(q);
    if(choice)a(q.on>50&&(choice[0]<.5?q.right<.02:q.right>.98),'selected subject crossed to wrong half');
   }else{
    const q=png.decode(b);a.equal(q.depth,16);a.equal(q.width,640);a.equal(q.height,360);
   }
  }
  for(const kind of ['mask','field'])a.equal(fs.readdirSync(dir).filter(name=>name.startsWith(side+kind+'_')&&name.endsWith('.png')).length,m.frames);
 }
 for(const name of ['tfield.png','preview_a.png','preview_b.png','info.json','seg.json']){
  const b=read(name);if(name.endsWith('.png'))a(png.complete(b));hashes[name]=digest(b);
 }
 return {backend:seg.backend,vision:seg.vision,hashes,sides};
}
function clickPoint(side,x,y){
 const img=document.querySelectorAll('.roto-shot img')[side];
 if(!img||!img.complete||!img.naturalWidth||!img.naturalHeight)throw Error('no loaded subject preview');
 img.scrollIntoView({block:'center'});
 const rect=img.getBoundingClientRect(),fit=Math.min(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);
 const w=img.naturalWidth*fit,h=img.naturalHeight*fit;
 const cx=rect.left+img.clientLeft+(img.clientWidth-w)/2+x*w;
 const cy=rect.top+img.clientTop+(img.clientHeight-h)/2+y*h;
 if(w<50||h<30||document.elementFromPoint(cx,cy)!==img)throw Error('subject preview obscured');
 return {x:cx,y:cy,w,h};
}
async function pick(h,side,pt){
 await h.until('(()=>{const i=document.querySelectorAll(".roto-shot img")['+side+'];return i&&i.complete&&i.naturalWidth&&i.naturalHeight;})()');
 const r=await h.js('('+clickPoint.toString()+')('+[side,...pt].join(',')+')');
 for(const type of ['mouseMoved','mousePressed','mouseReleased']){
  await h.call('Input.dispatchMouseEvent',{type,x:r.x,y:r.y,button:type==='mouseMoved'?'none':'left',clickCount:1});
 }
 return r;
}
async function finish(b,prior,n,miss=false){
 const end=Date.now()+240000;
 do{
  const p=await b.panel();
  a.equal(p.comp,b.prepared.id);a.equal(p.epoch,b.context.epoch);
  a(!p.uncertain&&!p.locked&&p.session===b.context.session);
  if(p.errorText&&(!miss||p.error!=='ROTO_PICK_MISS'))throw Error('Roto reply '+p.error+' '+p.errorText);
  if(!p.busy&&!p.progress&&p.bound&&(miss?p.error==='ROTO_PICK_MISS':p.bound.id!==prior&&p.roto?.frames===n))break;
  await b.h.wait(110);
 }while(Date.now()<end);
 const snap=await b.state(n);
 if(miss){a.equal(snap.p.error,'ROTO_PICK_MISS');a.equal(snap.target.id,prior);}
 else{a.notEqual(snap.target.id,prior);a(!snap.p.errorText);}
 return snap;
}
async function capture(b,n,choices){
 const s=await b.state(n),m=await b.local(metadata,s);
 a.equal(m.frames,n);a.equal(s.p.roto.frames,n);
 a.deepEqual(s.p.roto.picks,m.picks);
 const raw=output(b.h.out,m,choices);
 return {target:s.target,meta:m,raw,journal:s.p.journal};
}
function pairedOptions(group){
 const cards=disk.pick('roto');
 a.equal(cards.length,4);a(['cards','pick','history','twin-auto','twin-0','twin-3',...cards.map(c=>c.id)].includes(group));
 const style=/^twin-([03])$/.exec(group);
 const twins=group==='pick'||group==='history'||group==='twin-auto'||!!style;
 return {cards:twins?disk.pick(style?'roto-'+style[1]:'roto-2'):group==='cards'?cards:disk.pick(group),twins};
}

function unchanged(previous,curr){
 a.equal(previous.meta.id,curr.meta.id);a.equal(previous.meta.uid,curr.meta.uid);
 a.equal(previous.meta.comment,curr.meta.comment);a.equal(previous.meta.layers,curr.meta.layers);
 a.deepEqual(previous.meta.assets,curr.meta.assets);a.deepEqual(previous.meta.picks,curr.meta.picks);
 a.deepEqual(previous.target,curr.target);a.deepEqual(previous.raw.hashes,curr.raw.hashes);
}
async function history(b,old,next,both){
 let before=next;
 for(const [name,cmd,want] of [['undo',16,old],['redo',2035,next]]){
  const previous=before;
  // This explicit option is only valid immediately after a new successful resize.
  // Never continue a partially exercised history after the driver has stopped.
  a(!b.prior(name),'history is single-use');
  before=await b.once(name,{cmd,uid:previous.meta.uid},async()=>{
   await b.idle();
   const beforeShot=await b.current(false);
   const target=bench.targetOf(b.card,beforeShot,b.prepared,previous.meta.frames);
   a.deepEqual(target,previous.target);
   const snap={s:beforeShot,target},meta=await b.local(metadata,snap);
   a.equal(meta.comment,previous.meta.comment);
   const receipt=await b.local(bench.historyTask,snap,{cmd,layers:meta.layers,frames:meta.frames});
   a.equal(receipt.cmd,cmd);await b.h.wait(500);await b.idle();
   const s=await b.current(false);
   const observed=bench.targetOf(b.card,s,b.prepared,want.meta.frames);
   const m=await b.local(metadata,{s,target:observed});
   const result={target:observed,meta:m,raw:output(b.h.out,m,both)};
   unchanged(want,result);return result;
  });
 }
}
async function exercise(b){
 const {h,card,context,once,prior,snapshot}=b;
 const twins=!!context.twins;
 const frames=[12,15,17,18,19,21,23];
 if(!prior('apply'))for(const f of frames)await snapshot('original',f);
 const automatic=await once('apply',{id:card.id},async()=>{
  const plan=await b.configure();a(!plan.cam);
  await h.click(plan.selector);await finish(b,null,12);
  return capture(b,12,null);
 });
 if(!prior('left')){
  const s=await b.state(12);a.deepEqual(s.target,automatic.target);
  for(const f of frames)await snapshot('automatic',f,s);
 }
 if(!twins)return;
 const left={a:[.225,.53],b:null},both={a:left.a,b:[.774,.53]};
 async function recalc(key,old,n,choices,trigger){
  return once(key,{id:old.meta.id,n,choices},async()=>{
   let before=await b.state(old.meta.frames);a.deepEqual(before.target,old.target);
   if(before.p.page==='library'){
    await h.click('[data-page="adjust"]');await h.until('DovePanelInfo().page==="adjust"');
    before=await b.state(old.meta.frames);a.deepEqual(before.target,old.target);
   }
   a(!before.p.errorText);a.equal(before.p.page,'adjust');
   const point=await trigger();await finish(b,old.meta.id,n);
   const result=await capture(b,n,choices);
   a.notEqual(result.meta.uid,old.meta.uid);a.notEqual(result.meta.dir,old.meta.dir);
   a.notEqual(result.meta.sequence,old.meta.sequence);a.deepEqual(result.meta.source,old.meta.source);
   a.deepEqual(output(h.out,old.meta,old.meta.picks).hashes,old.raw.hashes,'old committed fields changed');
   return {...result,point:point||null};
  });
 }
 if(context.group==='twin-auto'){
  const expanded=await recalc('auto18',automatic,18,null,()=>h.enter('#groups [data-param="durationFrames"] input.val',18));
  a.equal(expanded.meta.frames,18);
  for(const f of [expanded.target.first,18,expanded.target.last])await snapshot('extended',f,await b.state(18));
  return;
 }
 if(/^twin-[03]$/.test(context.group)){
  const selected={a:[.774,.53],b:[.774,.53]};
  const first=await recalc('a-same',automatic,12,{a:selected.a,b:null},()=>pick(h,0,selected.a));
  const second=await recalc('b-same',first,12,selected,()=>pick(h,1,selected.b));
  const shot=await b.state(12);a.deepEqual(shot.target,second.target);
  for(const f of frames)await snapshot('selected',f,shot);
  return;
 }
 const one=await recalc('left',automatic,12,left,()=>pick(h,0,left.a));
 const two=await recalc('right',one,12,both,()=>pick(h,1,both.b));
 if(!prior('resize'))await snapshot('both',18,await b.state(12));
 await once('miss',{id:two.meta.id},async()=>{
  const before=await b.state(12);a.deepEqual(before.target,two.target);
  const point=await pick(h,0,[.08,.065]);const verified=await finish(b,two.meta.id,12,true);
  const rejected=await capture(b,12,both);unchanged(two,rejected);
  await h.click('#errorClose');await h.until('document.getElementById("errorBar").hidden');
  return {point,code:verified.p.error,message:verified.p.errorText,...rejected};
 });
 if(context.group==='history')a(!prior('resize'),'history cannot follow a prior run');
 const resize=await recalc('resize',two,18,both,()=>h.enter('#groups [data-param="durationFrames"] input.val',18));
 a.equal(resize.meta.frames,18);
 if(context.group==='history')await history(b,two,resize,both);
 else for(const f of [resize.target.first,18,resize.target.last])await snapshot('extended',f,await b.state(18));
}
module.exports={pairedOptions,exercise,metadata,maskDetail,output,inspectOutput,unchanged,clickPoint,finish,capture};
if(require.main===module){
 const [op,tag,group='cards']=process.argv.slice(3);
 bench.launch({op,tag,group,...pairedOptions(group)},exercise);
}
