/* Feed deterministic colour charts to the packaged card renderer. These
   synthetic fixtures only verify cell selection, lifecycle and labelling.
   No screenshots are published from this test as actual AE renders. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const png=require('../Dove/js/png.js');
const pixels=Buffer.alloc(1152*216*3);
for(let y=0;y<216;y++)for(let x=0;x<1152;x++) {
  const i=3*(y*1152+x), frame=Math.floor(x/192)+6*Math.floor(y/108);
  pixels[i]=10+frame*19;pixels[i+1]=5+frame;pixels[i+2]=233-frame;
}
const sheet=png.encode(1152,216,'rgb',pixels);
const malformed=png.encode(129,111,'rgb',Buffer.alloc(129*111*3));
function override(){
  // Test-only manifest, kept separate from any real .jpg files on disk.
  const sheets=window.chartSheets={};
  Object.defineProperty(window,'DoveCardPreviews',{get:()=>sheets,set:()=>{},configurable:true});
  const src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
  const monitor=window.chartStats={fetches:[],active:0,maximum:0};
  Object.defineProperty(HTMLImageElement.prototype,'src',{...src,set(value){
    if(typeof value==='string' && value.startsWith('img/studio/')){
      monitor.fetches.push(value);monitor.active++;monitor.maximum=Math.max(monitor.active,monitor.maximum);
      let done=false;
      const complete=()=>{if(!done){done=true;monitor.active--;}};
      this.addEventListener('load',complete,{once:true});
      this.addEventListener('error',complete,{once:true});
    }
    src.set.call(this,value);
  }});
}
function setup(){
  const cards=Array.from(document.querySelectorAll('.studio-item [data-card]')).map(c=>c.dataset.card);
  for(const id of cards)chartSheets[id]={file:'img/studio/'+id+'.png',source:'ae',frames:12,fps:30,columns:6,poster:6};
  chartSheets.bright.source='illustration';
  chartSheets.rgb.file=chartSheets.flash.file;
  chartSheets.timeslice.poster=12;
  chartSheets['fx-glow'].file='img/studio/../outside.png';
  chartSheets.smart.file='img/studio/smart.png'; // intentionally misaligned size
  window.dispatchEvent(new Event('dove-card-previews'));
  return cards;
}
function snapshot(){
  const shots=Array.from(document.querySelectorAll('.studio-sheet')).map(c=>{
    const card=c.closest('.card');
    const [r,g,b]=c.getContext('2d').getImageData(5,5,1,1).data;
    const frame=Number(c.dataset.frame);
    return {id:card.dataset.card,frame,pixel:[r,g,b],source:card.dataset.example,width:c.width,height:c.height,
      aligned:r===10+19*frame && g===5+frame && b===233-frame,hidden:getComputedStyle(c).display==='none'};
  });
  return {shots,bytes:shots.reduce((n,s)=>n+s.width*s.height*4,0),
    fetches:chartStats.fetches.length,maximum:chartStats.maximum,active:chartStats.active};
}
require('./edge.cjs').run(async p=>{
  const {js,call,wait,key,type,until,mouse,click,rect,size}=p;
  const out={browser:p.browserVersion,source:'Test-only 12-colour chart repeated across demo cards. No real footage.',checks:[]};
  const save=()=>fs.writeFileSync(path.join(p.evidence,'motion.json'),JSON.stringify(out,null,2)+'\n');
  const read=()=>js('('+snapshot.toString()+')()');
  async function check(name,test) {
    const s=await read();const ok=test(s);
    out.checks.push({name,ok,...s});
    save();console.log(name,ok,s.shots.length,s.fetches,s.maximum);
    assert.ok(ok,name);
    assert.ok(s.shots.every(a=>!a.hidden && a.aligned && a.source==='AE 样片'));
    assert.ok(s.maximum<=2);
  }
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+override.toString()+')()'});
  await p.reload();await size(620,414);await wait(260);
  const catalog=await js('('+setup.toString()+')()');
  await until('document.querySelector("[data-card=flash] .studio-sheet")');
  await wait(450);
  const initial=(await read()).fetches;
  await check('first viewport has posters only',s=>s.fetches<catalog.length/3 && s.shots.length>1 && s.shots.every(a=>a.frame===6));
  const invalid=['bright','rgb','timeslice','fx-glow','smart'];
  const statuses=await js('('+function(ids){return ids.map(id=>document.querySelector('[data-card="'+id+'"]').dataset.example);}.toString()+')('+JSON.stringify(invalid)+')');
  assert.deepEqual(statuses,Array(invalid.length).fill('示意'));
  assert.ok(!await js('chartStats.fetches.some(f=>/(bright|rgb|timeslice|outside)[.]png$/.test(f))'));
  const flash='[data-card="flash"]';
  const enter=async()=>mouse('mouseMoved',await rect(flash),{button:'none',buttons:0});
  const leave=async()=>mouse('mouseMoved',{x:7,y:3},{button:'none',buttons:0});
  await enter();
  await until('Number(document.querySelector("[data-card=flash] .studio-sheet").dataset.frame)!==6');
  const samples=[];
  for(let i=0;i<15;i++){await wait(41);samples.push((await read()).shots);}
  assert.ok(samples.every(list=>list.every(s=>s.id==='flash'||s.frame===6)));
  out.frames=samples.map(list=>list.find(s=>s.id==='flash').frame);
  assert.ok(new Set(out.frames).size>=6);
  await check('only a hovered card advances',s=>s.fetches===initial+1);
  await leave();await wait(160);
  await check('leave restores peak poster',s=>s.shots.every(c=>c.frame===6));
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await enter();await wait(240);
  await check('reduced motion does not load or play',s=>s.shots.every(c=>c.frame===6) && s.fetches===initial+1);
  await leave();
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await js('document.querySelector("[data-card=flash]").focus()');
  await until('Number(document.querySelector("[data-card=flash] .studio-sheet").dataset.frame)!==6');
  await check('focused card has animated source',s=>s.fetches===initial+2);
  await js('document.querySelector("#page-library").scrollTop=1e7');
  await wait(440);
  await check('leaving viewport releases prior card',s=>s.shots.length>0 && !s.shots.some(c=>c.id==='flash') && s.fetches<catalog.length);
  await js('document.querySelector("#page-library").scrollTop=0');await wait(480);
  await click('#cardSearch');await type('handheld-nothing');await wait(200);
  await check('empty results release every sheet',s=>s.bytes===0);
  await key('Escape');await wait(300);
  await size(900,800,1.5);await wait(400);
  await check('wide high-DPI viewport stores cropped cells',s=>s.bytes<=4*1024*1024 && s.shots.length>5 && s.shots.every(c=>c.width===192 && c.height===108));
  await click('[data-page=settings]');await wait(200);
  await check('leaving library releases cells',s=>s.shots.length===0);
  out.requests=await js('chartStats.fetches');out.cards=catalog.length;
  assert.equal(await js('DovePanelInfo().bound'),null);
  save();
},name=>name.endsWith('/smart.png')?malformed:sheet).catch(e=>{console.error(e);process.exitCode=1;});
