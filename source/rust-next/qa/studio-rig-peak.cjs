'use strict';
// Observers for an owned CEP panel. No desktop capture, no preference changes,
// no transport hook. A crop must belong entirely to the current proof image.
const {A,sha}=require('./legacy-plan.cjs');

function instrument(o){
 const g=window,$=s=>document.querySelector(s),el=$(o.selector),img=$('#peakFrame'),nav=$('#proofNav'),button=$('#viewPeak');
 if(g.__DoveSilkQA||!el||!img||!nav||!button||document.hidden)throw Error('no unique visible proof UI');
 const read=()=>g.DoveStudioState(),panel=()=>g.DovePanelInfo();
 const worker=()=>g.DoveVisionStatus(),begin=read(),session=begin.session;
 const livePid=worker().pid;
 const rec={arm:performance.now(),trusted:false,pidBefore:livePid||null,activity:[],workers:[],hidden:false};
 const api=g.__DoveSilkQA={token:o.token,rec};
 let active=true,raf=0,expiry,loads=0,tickAt=0,seenText=null,seenPid=null;
 const t=()=>performance.now()-rec.click;
 function dirty(reason){if(!rec.error)rec.error=reason;}
 function guard(s){
  return s.session===session&&!!session&&s.projectKey===o.epoch&&s.compId===2&&s.frame===61&&!s.uncertain&&s.silk&&!s.beat&&s.stack&&s.scope==='full'&&
   !s.locked&&document.visibilityState==='visible';
 }
 function current(s){
  const b=s.bound;
  return guard(s)&&b&&b.compId===2&&b.uid&&b.targetId&&b.sig&&b.preset===o.card&&
   (!o.uid||o.uid===b.uid)&&(!o.id||o.id===b.targetId)&&(!o.sig||o.sig===b.sig);
 }
 function progress(){
  if(!active||!rec.click)return;
  const p=$('#progress'),txt=$('#progressText'),text=p&&!p.hidden&&txt?txt.textContent:'';
  if(seenText!==text){
   seenText=text;
   if(rec.activity.length<120)rec.activity.push([t(),!!text,text.length]);
   if(text&&rec.feedbackDOM===undefined)rec.feedbackDOM=t();
  }
 }
 function check(){
  if(!active||!rec.click||rec.error)return;
  const s=read();
  if(!guard(s)){dirty('session, composition or display changed');return;}
  if(s.bound&&!current(s)){dirty('unexpected binding');return;}
  const w=worker(),key=(w.pid||'-')+'-'+!!w.busy;
  if(key!==seenPid){
   seenPid=key;
   if(rec.workers.length<36)rec.workers.push([t(),w.pid||null,!!w.busy]);
  }
  if(current(s)&&!s.busy&&!s.editing&&rec.editable===undefined){
   const p=panel();
   if(p.connected&&p.page==='adjust'&&p.bound===s.bound.targetId&&!p.progress&&p.params&&p.params.master===100)
    rec.editable=t();
  }
 }
 function hidden(){if(document.hidden){rec.hidden=true;dirty('hidden during observation');}}
 function poll(){
  if(!active||rec.error||rec.ready!==undefined&&rec.editable!==undefined)return;
  const n=performance.now();
  if(rec.firstRAF===undefined)rec.firstRAF=t();
  progress();
  if(seenText&&rec.feedbackRAF===undefined)rec.feedbackRAF=t();
  if(n>=tickAt){tickAt=n+32;check();}
  raf=requestAnimationFrame(poll);
 }
 function applied(e){
  if(!active||!rec.click)return;
  if(o.uid||!e.detail||e.detail.id!==o.card||rec.applied!==undefined){dirty('conflicting apply');return;}
  rec.applied=t();rec.appliedId=e.detail.targetId;
  check();
 }
 function same(){
  const s=read(),b=s.bound;
  return current(s)&&rec.uid===b.uid&&rec.id===b.targetId&&rec.sig===b.sig&&rec.revision===s.revision&&
   img.complete&&!img.hidden&&img.naturalWidth>0&&img.currentSrc===api.src&&!nav.hidden&&
   nav.getAttribute('data-frame')===String(o.frame)&&nav.getAttribute('data-peak')==='61'&&
   button.getAttribute('aria-pressed')==='true'&&!img.classList.contains('enlarged')&&
   img.parentElement.classList.contains('is-proof')&&!img.parentElement.classList.contains('is-waiting');
 }
 function load(){
  if(!active||!rec.click)return;
  const j=++loads,at=t(),src=img.currentSrc,s=read();
  if(!current(s)||!src.startsWith('data:image/png;base64,')||src.length>2000000){
   dirty('unattributed proof image');return;
  }
  if(j>1){dirty('more than one proof image loaded');return;}
  api.src=src;
  Object.assign(rec,{load:at,uid:s.bound.uid,id:s.bound.targetId,sig:s.bound.sig,revision:s.revision,
   frame:o.frame,size:[img.naturalWidth,img.naturalHeight]});
  Promise.resolve().then(()=>img.decode()).then(()=>{
   if(!active||j!==loads)return;
   rec.decode=t();
   requestAnimationFrame(()=>{
    if(!active||!same()){dirty('proof changed before first frame');return;}
    rec.firstAfterDecode=t();check();
    requestAnimationFrame(()=>{
     if(!active||!same()){dirty('proof changed before second frame');return;}
     rec.ready=t();check();
    });
   });
  }).catch(()=>dirty('proof decode failed'));
 }
 function press(e){if(e.isTrusted&&e.button===0)rec.press=performance.now();}
 function start(e){
  if(!active)return;
  if(rec.click!==undefined){dirty('duplicate gesture');return;}
  rec.click=performance.now();rec.eventStamp=e.timeStamp;
  rec.trusted=e.isTrusted&&e.button===0&&rec.press!==undefined&&rec.press<=rec.click;
  const s=read();
  if(!rec.trusted||!guard(s)||s.busy||s.editing||(o.uid?!current(s):!!s.bound)){dirty('unsafe gesture');return;}
  check();raf=requestAnimationFrame(poll);
 }
 function remove(){
  active=false;clearTimeout(expiry);cancelAnimationFrame(raf);observer.disconnect();
  g.removeEventListener('dove-applied',applied);document.removeEventListener('visibilitychange',hidden);
  el.removeEventListener('mousedown',press,true);el.removeEventListener('click',start,true);
  img.removeEventListener('load',load,true);delete api.src;
  if(g.__DoveSilkQA===api)delete g.__DoveSilkQA;
 }
 function rect(){
  if(!active||rec.error||!same()||!rec.ready||document.querySelectorAll('#peakFrame').length!==1)
   throw Error('proof no longer owned');
  const v=g.visualViewport;
  if(g.scrollX!==0||g.scrollY!==0||!v||v.scale!==1||v.offsetLeft!==0||v.offsetTop!==0||
     g.devicePixelRatio<.75||g.devicePixelRatio>3)throw Error('unsupported viewport');
  for(let el=img;el;el=el.parentElement){
   const c=getComputedStyle(el);
   if(c.visibility!=='visible'||c.display==='none'||+c.opacity!==1||c.transform!=='none'||c.filter!=='none')
    throw Error('proof transformed or hidden');
   if(el===img&&(c.objectFit!=='contain'||c.objectPosition!=='50% 50%'||
    ['paddingLeft','paddingRight','paddingTop','paddingBottom','borderTopWidth','borderLeftWidth','borderRightWidth','borderBottomWidth'].some(k=>parseFloat(c[k]))))
    throw Error('unsupported proof box');
  }
  const r=img.getBoundingClientRect(),nw=img.naturalWidth,nh=img.naturalHeight;
  const scale=Math.min(r.width/nw,r.height/nh),w=nw*scale,h=nh*scale;
  const left=r.left+(r.width-w)/2,top=r.top+(r.height-h)/2;
  const x=Math.ceil(left+5),y=Math.ceil(top+5),right=Math.floor(left+w-5),bottom=Math.floor(top+h-5);
  const width=right-x,height=bottom-y;
  if(x<0||y<0||right>innerWidth||bottom>innerHeight||width<36||height<70||width>450||height>690)
   throw Error('proof clipped or too small');
  for(let el=img.parentElement;el;el=el.parentElement){
   const c=getComputedStyle(el),b=el.getBoundingClientRect();
   if((c.overflowX!=='visible'&&(b.left>x||b.right<right))||(c.overflowY!=='visible'&&(b.top>y||b.bottom<bottom)))
    throw Error('proof clipped by parent');
  }
  for(const el of document.querySelectorAll('body *')){
   if(el===img||el.contains(img))continue;
   const b=el.getBoundingClientRect();
   if(b.width>0&&b.height>0&&b.left<right&&b.right>x&&b.top<bottom&&b.bottom>y){
    const c=getComputedStyle(el);
    if(c.visibility==='visible'&&c.display!=='none'&&+c.opacity!==0)throw Error('overlap in proof area');
   }
  }
  for(let u=0;u<5;u++)for(let v=0;v<5;v++){
   if(document.elementFromPoint(x+1+u*(width-2)/4,y+1+v*(height-2)/4)!==img)throw Error('proof occluded');
  }
  return {clip:{x,y,width,height,scale:1},dpr:g.devicePixelRatio,viewport:[innerWidth,innerHeight],
   fraction:[(x-left)/w,(y-top)/h,width/w,height/h]};
 }
 const observer=new MutationObserver(progress);
 const pg=$('#progress');
 if(pg)observer.observe(pg,{subtree:true,attributes:true,attributeFilter:['hidden'],childList:true,characterData:true});
 el.addEventListener('mousedown',press,true);el.addEventListener('click',start,true);
 img.addEventListener('load',load,true);g.addEventListener('dove-applied',applied);
 document.addEventListener('visibilitychange',hidden);
 api.box=()=>{try{const r=rect();return {r,at:t()};}catch(e){return {skip:e.message};}};
 api.end=()=>{
  const at=t(),b=api.box();
  if(!b.skip)b.src=api.src;
  b.at=at;return b;
 };
 api.remove=remove;
 expiry=setTimeout(remove,480000);
 if(!guard(begin)||begin.busy||begin.editing||(o.uid?!current(begin):!!begin.bound)){remove();throw Error('not ready');}
 return true;
}
function command(token,expr){
 A.match(token,/^[a-f0-9]{32}$/);A(['rec','box()','end()','remove()'].includes(expr));
 return "(()=>{const q=window.__DoveSilkQA;if(!q||q.token!=='"+token+"')throw Error('clock ownership lost');return q."+expr+"})()";
}
function assertFrame(m,frame,applied){
 A.ok(!m.error&&!m.hidden&&m.trusted&&m.uid&&m.id&&m.sig,'clock observation incomplete');
 A.equal(m.frame,frame);
 if(applied){A.equal(m.appliedId,m.id);A(m.applied>=0&&m.applied<=m.load);}
 const t=[0,m.load,m.decode,m.firstAfterDecode,m.ready];
 A(t.every((d,i)=>Number.isFinite(d)&&(!i||d>=t[i-1]))&&Number.isFinite(m.editable)&&m.editable>=0,'incomplete click sequence');
 A(m.size[0]>0&&m.size[0]<=720&&m.size[1]>0&&m.size[1]<=1280);
}
function arm(p,o){
 A.match(o.token,/^[0-9a-f]{32}$/);A.match(o.epoch,/^[\w.-]{1,160}$/);
 A(['pip','smart'].includes(o.card));A([60,61].includes(o.frame));
 A(['[data-card="'+o.card+'"]','#proofPrev','#proofHome'].includes(o.selector));
 return p.js('('+instrument.toString()+')('+JSON.stringify(o)+')');
}
const q=v=>Math.round(v*1000)/1000;
// Area averages damp the compositor's half-pixel and resampling differences.
// Retain the full crop only until the two hashes and errors have been computed.
function grid(png,fraction=[0,0,1,1]){
 const mod=require('../Dove/js/png.js');
 A(Buffer.isBuffer(png)&&png.length<=2*1024*1024&&png.length>=40);
 A(png.readUInt32BE(16)<=1800&&png.readUInt32BE(20)<=2400);
 const {width:w,height:h,depth,channels:c,data}=mod.decode(png);
 A(depth===8&&[3,4].includes(c)&&w>=18&&h>=32);
 let samples=[];
 const [x,y,ww,hh]=fraction;
 A(x>=0&&y>=0&&ww>0&&hh>0&&x+ww<=1&&y+hh<=1);
 const fill=[14,14,16];
 for(let j=0;j<24;j++)for(let i=0;i<14;i++){
  const ax=(x+ww*i/14)*w,bx=(x+ww*(i+1)/14)*w,ay=(y+hh*j/24)*h,by=(y+hh*(j+1)/24)*h;
  const sums=[0,0,0];
  for(let py=Math.floor(ay);py<Math.min(h,Math.ceil(by));py++)for(let px=Math.floor(ax);px<Math.min(w,Math.ceil(bx));px++){
   const k=(py*w+px)*c,a=c===4?data[k+3]/255:1;
   const wt=(Math.min(by,py+1)-Math.max(ay,py))*(Math.min(bx,px+1)-Math.max(ax,px));
   for(let z=0;z<3;z++)sums[z]+=wt*(data[k+z]*a+fill[z]*(1-a));
  }
  for(const sum of sums)samples.push(sum/((bx-ax)*(by-ay)));
 }
 return samples;
}
function distance(a,b){
 A(a.length&&a.length===b.length);
 const diff=a.map((x,i)=>Math.abs(x-b[i])).sort((x,y)=>x-y);
 return {mean:q(diff.reduce((c,n)=>c+n,0)/diff.length),p95:q(diff[Math.ceil(.95*diff.length)-1]),max:q(diff.at(-1))};
}
function evaluate(png,ref,box){
 const {dpr,clip:{width,height},fraction}=box;
 A(Math.abs(png.readUInt32BE(16)-width*dpr)<=2&&Math.abs(png.readUInt32BE(20)-height*dpr)<=2,'unexpected capture area');
 const expected=grid(ref,fraction),screen=grid(png);
 const error=distance(screen,expected);
 const span=expected.reduce((s,v)=>s+v,0)/expected.length;
 const signal=q(Math.sqrt(expected.reduce((s,v)=>s+(v-span)**2,0)/expected.length));
 const ok=error.mean<=7&&error.p95<=18&&signal>=6;
 return {expected,screen,result:{ok,referenceSHA:sha(ref),screenSHA:sha(png),error,signal}};
}
function roundtrip(captures){
 if(captures.length!==3||captures.some(z=>!z.expected||!z.screen))return {ok:false,reason:'missing crop'};
 const [a,b,c]=captures;
 const margins=[],different=distance(a.screen,b.screen),restored=distance(a.screen,c.screen);
 for(const [x,y] of [[a,b],[b,a],[c,b]]){
  const alt=distance(x.screen,y.expected),own=distance(x.screen,x.expected);
  margins.push({alt,own,margin:q(alt.mean-own.mean)});
 }
 const ok=captures.every(z=>z.result.ok)&&a.result.referenceSHA===c.result.referenceSHA&&
  a.result.referenceSHA!==b.result.referenceSHA&&margins.every(x=>x.margin>=.8)&&
  different.mean>=1&&different.mean>restored.mean+1&&restored.mean<=2;
 return {ok,different,restored,margins};
}
async function capture(p,token){
 const before=await p.js(command(token,'box()'));
 if(before.skip)return {result:{ok:false,reason:before.skip}};
 const image=await p.call('Page.captureScreenshot',{format:'png',fromSurface:true,clip:before.r.clip,captureBeyondViewport:false},8500);
 const after=await p.js(command(token,'end()'));
 if(after.skip)return {result:{ok:false,reason:after.skip}};
 A.deepEqual(before.r,after.r,'proof region moved');A(after.at>=before.at);
 A(typeof image.data==='string'&&image.data.length<=2800000);
 A(/^data:image\/png;base64,/.test(after.src)&&after.src.length<=2000000);
 const png=Buffer.from(image.data,'base64'),source=Buffer.from(after.src.slice(22),'base64');
 try{
  const result=evaluate(png,source,before.r);
  result.result.lower=q(before.at);result.result.upper=q(after.at);
  return result;
 }finally{png.fill(0);source.fill(0);}
}
module.exports={arm,command,assertFrame,grid,distance,evaluate,roundtrip,capture};
