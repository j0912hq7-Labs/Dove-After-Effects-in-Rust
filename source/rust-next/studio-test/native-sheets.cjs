'use strict';
// Load the sealed local candidate via a disposable HTTP origin. Without an
// explicit candidate use generated swatches and do not save any screenshots.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('../qa/studio-assets.cjs'),{sheet}=require('../qa/studio-pixels.cjs');
const {catalogSource}=require('../qa/studio-atlas.cjs');
const gallery=require('../qa/studio-gallery.cjs');
const folder=process.env.DOVE_STUDIO_ATLAS,media=new Map(),manifest={};
const generated=!folder,synthetic=()=>{
 const cards=[];
 for(const [index,c] of disk.pick('bright,flash,rgb,timeslice,push').entries()){
  const cells=Array.from({length:12},(_,f)=>Buffer.alloc(192*108*3).fill(Buffer.from([20+f*15,60+index,170-f*5])));
  const file='img/studio/'+c.id+'.png',reference='references/input-'+index+'.png';
  const image=sheet(cells),raw=sheet(cells.slice().reverse());
  media.set(file,image);media.set('img/qa/'+reference,raw);
  cards.push({...c,file,reference,first:12,peak:18,last:23,warn:[],sha256:disk.sha(image),referenceSha256:disk.sha(raw),
   frames:cells.map((cell,i)=>({i:i+12,cell:disk.sha(cell),delta:{mae:0}}))});
 }
 return {captureContent:'00000000',cards,caption:'cover'};
};
function candidate(){
 const home=path.resolve(folder),lab=path.resolve(process.env.DOVE_LAB),relative=path.relative(lab,home).split(path.sep);
 a.equal(relative.length,6);
 const [id,pending,kind,content,tags,digest]=relative;
 a.match(id,/^ae5\d\d$/);a.equal(pending,'pending');a.equal(kind,'studio-atlas');
 a.match(content,/^[a-f0-9]{8}$/);a.match(tags,/^[a-z0-9-]+$/);a.match(digest,/^[a-f0-9]{16}$/);
 a.equal(disk.child(lab,relative),home);
 const seal=path.join(home,'verified.json');disk.regular(seal);
 const verified=disk.read(seal);
 function load(key){
  const parts=key.split('/'),name=parts.pop();
  a.match(name,/^[\w-]+\.(?:png|json|html|js)$/);
  const file=path.join(disk.child(home,parts),name);disk.regular(file);
  const data=fs.readFileSync(file);a.equal(disk.sha(data),verified[key]);
  return data;
 }
 const report=JSON.parse(load('audit.json'));
 a.equal(report.schema,'dove-studio-atlas-v1');a.equal(report.run,id);a.equal(report.captureContent,content);
 a.equal(disk.sha(JSON.stringify(report)).slice(0,16),digest);a.equal(report.source,disk.inputDigest);
 for(const card of report.cards){
  a.equal(card.id,disk.pick(card.id)[0].id);a.equal(card.file,'img/studio/'+card.id+'.png');
  a.match(card.reference,/^references\/[\w-]+\.png$/);
  a.equal(card.frames.length,12);a.equal(card.last-card.first,11);
  const sheet=load(card.file),raw=load(card.reference);
  a.equal(disk.sha(sheet),card.sha256);a.equal(disk.sha(raw),card.referenceSha256);
  media.set(card.file,sheet);media.set('img/qa/'+card.reference,raw);
 }
 a.equal(disk.sha(load('js/card-previews.js')),report.script);
 a.equal(load('index.html').toString(),gallery(report));
 return report;
}
const report=generated?synthetic():candidate();
for(const c of report.cards){
 manifest[c.id]={file:c.file,frames:12,fps:30,poster:(c.cover??(c.peak-c.first)),columns:6,source:'ae'};
 if(c.background==='checker'){
  a.equal(c.id,'roto-cutout');
  a(c.frames.some(f=>f.translucent>0&&f.alpha.min<f.alpha.max));
  manifest[c.id].background='checker';
 }
 media.set('img/qa/'+c.file,media.get(c.file));
}
const script=catalogSource(manifest);
if(!generated)a.equal(disk.sha(script),report.script);
media.set('js/card-previews.js',script);
media.set('img/qa/index.html',Buffer.from(gallery(report)));
const selector=c=>'[data-card="'+c.id+'"]';
function center(id,isCamera){
 const w=isCamera?document.querySelector('#module-camera').contentWindow:window;
 const input=w.document.getElementById('cardSearch');
 input.value=id;input.dispatchEvent(new w.Event('input',{bubbles:true}));
 const card=w.document.querySelector('[data-card="'+id+'"]');
 if(!card)return false;
 card.scrollIntoView({block:'center',behavior:'instant'});
 return card.clientWidth>0;
}
async function sample(id,isCamera){
 const w=isCamera?document.querySelector('#module-camera').contentWindow:window;
 const button=w.document.querySelector('[data-card="'+id+'"]'),el=button.querySelector('.studio-sheet');
 const {width,height}=el,frame=Number(el.dataset.frame);
 const data=el.getContext('2d').getImageData(0,0,width,height).data;
 const rgb=new Uint8Array(width*height*3);
 for(let i=0,j=0;i<data.length;i+=4){rgb[j++]=data[i];rgb[j++]=data[i+1];rgb[j++]=data[i+2];}
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',rgb)),n=>n.toString(16).padStart(2,'0')).join('');
 const badge=button.querySelector('.studio-alpha-badge');
 const r=badge&&badge.getBoundingClientRect(),art=el.getBoundingClientRect();
 const checker=badge?{text:badge.textContent,title:button.title,inside:r.left>=art.left&&r.right<=art.right&&r.top>=art.top&&r.bottom<=art.bottom}:null;
 return {id,width,height,frame,hash,label:button.dataset.example,bound:w.DovePanelInfo().bound,checker};
}
const invoke=(fn,c)=>'('+fn.toString()+')('+JSON.stringify(c.id)+','+String(c.kind==='camera')+')';
// Optional exhaustive readback of the actual canvas during hover. Only one
// tile is playing. Do not pre-load or decode a second copy of the sheet.
function pointer(id,isCamera){
 const iframe=isCamera&&document.querySelector('#module-camera');
 const w=isCamera?iframe.contentWindow:window;
 const button=w.document.querySelector('[data-card="'+id+'"]');
 const box=button.querySelector('.studio-sheet').getBoundingClientRect();
 const x=box.left+box.width/2,y=box.top+box.height/2;
 const parent=iframe&&iframe.getBoundingClientRect();
 return {x:x+(parent?parent.left:0),y:y+(parent?parent.top:0),hit:button.contains(w.document.elementFromPoint(x,y))};
}
async function collect(id,isCamera){
 const w=isCamera?document.querySelector('#module-camera').contentWindow:window;
 const button=w.document.querySelector('[data-card="'+id+'"]'),el=button.querySelector('.studio-sheet');
 const start=performance.now(),index=[],frames=new Map();
 const context=el.getContext('2d');
 let last=-1,wrapped=false;
 while(performance.now()-start<3600){
  await new Promise(done=>w.requestAnimationFrame(done));
  const frame=Number(el.dataset.frame);
  if(frame===last)continue;
  if(last>=9&&frame<=2)wrapped=true;
  last=frame;index.push(frame);
  if(!frames.has(frame)){
   const rgba=context.getImageData(0,0,192,108).data,bytes=new Uint8Array(192*108*3);
   for(let i=0,j=0;i<rgba.length;i+=4){bytes[j++]=rgba[i];bytes[j++]=rgba[i+1];bytes[j++]=rgba[i+2];}
   frames.set(frame,bytes);
  }
  if(frames.size===12&&wrapped)break;
 }
 const hashes=[];
 for(const [frame,bytes]of frames){
  hashes[frame]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 }
 return {id,wrapped,index,hashes,ms:Math.round(performance.now()-start),bound:w.DovePanelInfo().bound};
}
require('./edge.cjs').run(async p=>{
 const out={browser:p.browserVersion,mode:generated?'Synthetic color chart, no native rendering':'Audited native card sheets in offline Chromium',
  build:report.captureContent,digest:disk.sha(script),checks:[],playback:[],loops:[]};
 const {js,call,click,key,until,wait,size,rect,mouse,shot}=p;
 await size(620,611);
 const automatic=await js('!!window.DoveCardPreviews');
 out.loadedByPanel=automatic;
 if(!automatic){
  await call('Page.addScriptToEvaluateOnNewDocument',{source:script.toString()});
  await p.reload();
 }
 const docs=['document','document.getElementById("module-camera").contentDocument'];
 const first=report.cards.find(c=>c.kind!=='camera');
 if(!generated&&first){await wait(360);await shot('sheets-'+report.captureContent+'-library');}
 let camera=false;
 for(const c of report.cards.slice().sort((a,b)=>(a.kind==='camera')-(b.kind==='camera'))){
  if(c.kind==='camera'&&!camera){
   await click('[data-page="camera"]');camera=true;
   await until('document.getElementById("module-camera")?.contentWindow?.DovePanelInfo?.()?.connected&&document.getElementById("module-camera").contentDocument.querySelectorAll(".studio-item").length===17');
   await wait(180);
  }
  const doc=docs[+camera],css=JSON.stringify(selector(c)+' .studio-sheet');
  a(await js(invoke(center,c)),c.id);
  await until(doc+'.querySelector('+css+')?.dataset.frame==='+JSON.stringify(String((c.cover??(c.peak-c.first)))));
  const pixels=await js(invoke(sample,c));
  a.equal(pixels.hash,c.frames[pixels.frame].cell,c.id+' poster RGB');
  a.deepEqual([pixels.width,pixels.height,pixels.label,pixels.bound],[192,108,'AE 样片',null]);
  if(c.background==='checker'){
   a.equal(pixels.checker?.text,'透明背景');a(pixels.checker.inside);a(pixels.checker.title.includes('棋盘格'));
   await shot('sheets-'+report.captureContent+'-checker-620');
   await size(330,660);
   a((await js(invoke(sample,c))).checker.inside);
   await shot('sheets-'+report.captureContent+'-checker-330');
   await size(620,611);
  }else a.equal(pixels.checker,null);
  out.checks.push(pixels);
  if(!generated&&process.env.DOVE_STUDIO_PLAYBACK_TEST==='1'){
   const point=await js(invoke(pointer,c));
   a(point.hit,c.id+' pointer');
   await mouse('mouseMoved',point,{button:'none',buttons:0});
   const playback=await js(invoke(collect,c));
   a.deepEqual(playback.hashes,c.frames.map(f=>f.cell),c.id+' loop '+playback.index.join(','));
   a.equal(playback.wrapped,true);a.equal(playback.bound,null);
   out.loops.push(playback);
   await mouse('mouseMoved',{x:3,y:3},{button:'none',buttons:0});
   await until(doc+'.querySelector('+css+')?.dataset.frame==='+JSON.stringify(String((c.cover??(c.peak-c.first)))));
   if(out.loops.length%20===0||out.loops.length===report.cards.length)console.log(out.loops.length,'loops');
  }
  if(c!==first)continue;
  const button=selector(c);
  await mouse('mouseMoved',await rect(button),{button:'none',buttons:0});
  for(let i=0;i<16;i++){
   await wait(43);
   const frame=await js(invoke(sample,c));
   a.equal(frame.hash,c.frames[frame.frame].cell,c.id+' moving RGB');
   out.playback.push(frame.frame);
  }
  a(new Set(out.playback).size>=5);
  await mouse('mouseMoved',{x:3,y:3},{button:'none',buttons:0});
  await wait(100);a.equal((await js(invoke(sample,c))).frame,(c.cover??(c.peak-c.first)));
 }
 await call('Page.navigate',{url:p.origin+'/img/qa/index.html'});
 await until('document.getElementById("transport")&&!document.getElementById("transport").disabled');
 await size(1170,840);
 const at=()=>js('+document.getElementById("seek").value');
 const actual=report.cards[0].peak-report.cards[0].first;
 a.equal(await at(),actual);
 await click('#next');a.equal(await at(),(1+actual)%12);
 await key('ArrowLeft');a.equal(await at(),actual);
 await click('#play');await wait(144);await click('#play');
 const paused=await at();await wait(70);a.equal(await at(),paused);
 await click('#peak');a.equal(await at(),actual);
 if(!generated)await shot('sheets-'+report.captureContent+'-gallery');
 out.gallery=[];
 for(const [w,h]of [[1170,840],[620,611],[330,660]]){
  await size(w,h);
  const g=await js('({width:document.documentElement.scrollWidth,loaded:!!raw.style.backgroundImage&&!!effect.style.backgroundImage,n:library.children.length})');
  a(g.loaded&&g.width<=w&&g.n===report.cards.length);out.gallery.push({w,h,g});
 }
 fs.writeFileSync(path.join(p.evidence,generated?'chart-gallery.json':'sheets-'+report.captureContent+'.json'),JSON.stringify(out,null,2)+'\n');
 console.log(out.mode,out.checks.length,'posters',out.playback.join(','),out.gallery.length,'viewports');
},{media,kind:generated?'generated-test-swatches':'verified-native-candidate'}).catch(e=>{console.error(e);process.exitCode=1;});
