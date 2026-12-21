'use strict';
// Self-contained offline review. No outbound request, automatic download, clipboard or browser storage.
const crypto=require('node:crypto');
function validate(log,digest,count){
 if(!log||log.schema!=='dove-look-v2'||log.digest!==digest||!Array.isArray(log.first)||!Array.isArray(log.second))return false;
 if(log.first.length>count||log.second.length>count||(log.second.length&&log.first.length!==count))return false;
 const note=x=>typeof x==='string'&&x.trim().length>0&&x.length<=280;
 const pos=x=>Number.isInteger(x)&&x>=0&&x<12;
 for(const [i,row] of log.first.entries()){
  if(!row||row.index!==i||!note(row.note)||!['看清了','不确定','没看出变化','有瑕疵'].includes(row.rating))return false;
  if(!['once','manual'].includes(row.mode)||!Number.isInteger(row.attempts)||row.attempts<1||row.attempts>500)return false;
  if(!Array.isArray(row.ticks)||row.ticks.length>12||row.ticks.some((x,j)=>!Array.isArray(x)||x.length!==2||!pos(x[0])||!Number.isFinite(x[1])||x[1]<0||(j>0&&x[1]<row.ticks[j-1][1])))return false;
  if(row.mode==='once'&&(row.ticks.length!==12||row.ticks.some((x,j)=>x[0]!==j)))return false;
 }
 for(const [i,row] of log.second.entries()){
  if(!row||row.index!==i||!note(row.note)||!pos(row.frame)||!['画面符合','缺陷待查','证据不足'].includes(row.rating))return false;
  if(!Number.isInteger(row.played)||row.played<0||row.played>1000000||row.coverage!==12)return false;
 }
 return true;
}
function start(model,validate){
 const el=id=>document.getElementById(id),put=(id,value)=>{el(id).textContent=value;};
 const cards=model.cards,n=cards.length;
 let log={schema:'dove-look-v2',digest:model.digest,first:[],second:[]};
 let cursor=0,detail=false,frame=0,token=0,imgs=[],playing=false,loaded=false,seen=null,attempts=0,raf=0,played=0,rating='',visited=new Set();
 const ready=()=>loaded&&!playing&&(detail?visited.size===12:seen)&&rating&&el('note').value.trim();
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 function buttons(){
  el('next').disabled=!ready();
  el('once').disabled=!loaded||!!seen||playing;
  el('manual').disabled=!loaded||!!seen||playing;
  el('play').disabled=!loaded;el('time').disabled=!loaded;
  el('save').disabled=!log.first.length;el('restore').disabled=playing;
  for(const b of el('ratings').children)b.disabled=!loaded||(!detail&&!seen);
  el('note').disabled=!loaded||(!detail&&!seen);
 }
 function render(index){
  frame=index;el('time').value=index;
  const c=cards[cursor],w=c.width,h=c.height,x=(index%6)*w,y=Math.floor(index/6)*h;
  for(const [i,id] of ['result','source'].entries()){
   if(!imgs[i])continue;
   const canvas=el(id);
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   canvas.getContext('2d',{alpha:false}).drawImage(imgs[i],x,y,w,h,0,0,w,h);
  }
  if(detail){
   visited.add(index);
   put('frame','原帧 '+(c.first+frame)+'  ·  '+(frame+1)+' / 12');
   put('coverage',visited.size===12?(playing?'已看全，请暂停后记录':'已核对 12 格'):'已核对 '+visited.size+' / 12 格，播放或逐帧看全后记录');
   buttons();
  }
  else put('frame',(frame+1)+' / 12');
 }
 function halt(){
  window.cancelAnimationFrame(raf);playing=false;put('play','循环播放');if(detail&&visited.size===12)put('coverage','已核对 12 格');buttons();
 }
 function nextCard(){
  halt();token++;loaded=false;imgs=[];rating='';seen=null;visited.clear();attempts=0;played=0;frame=0;
  detail=log.first.length===n;cursor=detail?log.second.length:log.first.length;
  const complete=cursor===n;
  for(const key of ['work','screens'])el(key).hidden=complete;
  el('summary').hidden=!complete;el('save').disabled=!log.first.length;
  el('progress').max=2*n;el('progress').value=log.first.length+log.second.length;
  put('count',complete?'已完成':(detail?'复核 ':'首看 ')+String(cursor+1).padStart(2,'0')+' / '+n);
  if(complete){
   put('headline','两轮已记录');
   put('subline','导出记录可留作复核。两轮答案均保留。');
   put('summaryText','有效首次连续播放 '+log.first.filter(x=>x.mode==='once'&&x.attempts===1).length+' / '+n+
    '　　缺陷待查 '+log.second.filter(x=>x.rating==='缺陷待查').length+'　　证据不足 '+log.second.filter(x=>x.rating==='证据不足').length);
   el('findings').textContent='';
   for(const [i,c] of cards.entries()){
    const row=log.second[i],li=document.createElement('li');
    li.textContent=(i+1)+'　'+c.name+'　·　'+row.rating+'　·　F'+(c.first+row.frame)+'　'+row.note;
    el('findings').appendChild(li);
   }
   el('save').focus();return;
  }
  const c=cards[cursor];
  put('headline',detail?c.name:'第一眼看到了什么？');
  put('subline',detail?c.source+'　·　'+c.focusRole+' '+c.focus+'　·　最大差异帧 '+(c.first+c.difference)+'　·　'+c.criterion:'先看一次，不显示卡名。记下主体、运动方向或最明显的变化。');
  put('phase',detail?'02　核对原片':'01　独立观察');put('coverage','');
  put('frame','');
  el('screens').classList.toggle('split',detail);
  el('comparison').hidden=!detail;el('resultLabel').hidden=!detail;
  el('firstNote').hidden=!detail;
  if(detail)put('firstNote','首次记录　'+log.first[cursor].rating+'　·　'+log.first[cursor].note);
  el('blind').hidden=detail;el('transport').hidden=!detail;
  el('cover').hidden=false;put('cover','正在读取…');put('status','');
  el('note').value='';el('note').placeholder=detail?'写下参考位置和证据。若有问题，停在第一次出现的帧。':'只写你看到的变化。看不清也请照实记录。';
  put('caption',detail?'复核意见':'第一眼的观察');
  put('next',cursor===n-1?(detail?'完成复核':'锁定首看，进入复核'):'记录并继续');
  const ratings=el('ratings');ratings.textContent='';
  const options=detail?['画面符合','缺陷待查','证据不足']:['看清了','不确定','没看出变化','有瑕疵'];
  for(const name of options){
   const b=document.createElement('button');b.type='button';b.textContent=name;b.setAttribute('aria-pressed','false');
   b.onclick=()=>{rating=name;for(const x of ratings.children)x.setAttribute('aria-pressed',String(x===b));buttons();};
   ratings.appendChild(b);
  }
  el('result').width=c.width;el('result').height=c.height;el('source').width=c.width;el('source').height=c.height;
  buttons();const generation=token;
  const images=(detail?[c.file,c.reference]:[c.file]).map(file=>new Promise((ok,no)=>{
   const img=new Image();img.onload=()=>{
    if(img.naturalWidth!==c.width*6||img.naturalHeight!==c.height*2){no();return;}ok(img);
   };
   img.onerror=no;img.src=file;
  }));
  Promise.all(images).then(data=>{
   if(generation!==token)return;imgs=data;loaded=true;
   if(detail){el('cover').hidden=true;render(c.difference);put('status',c.checker?'棋盘格表示透明。':'先按 1 倍速对照，再检查边缘和首尾接缝。');}
   else{
    put('cover','准备就绪');
    put('status',reduced.matches?'已启用减少动态效果，可用逐帧观察。':'12 帧，30 帧/秒。播放中断或漏帧会另行记录。');
   }
   buttons();el(detail?'play':reduced.matches?'manual':'once').focus({preventScroll:true});
  },()=>{if(generation===token){put('cover','未读取到完整样片');put('status','请保留目录结构并核实文件。不能以缺图代替样片。');}});
 }
 function first(){
  if(!loaded||playing||seen||detail||document.hidden)return;
  attempts++;playing=true;buttons();el('cover').hidden=true;
  const ticks=[];let t0=null;
  function tick(t){
   if(t0===null)t0=t;
   const index=Math.floor((t-t0)*30/1000);
   if(index>=12){
    halt();
    if(ticks.length===12&&ticks.every((q,i)=>i===q[0])){
     seen={mode:'once',ticks};put('status','已播放一次。请先留下自己的观察。');
    }else{
     el('cover').hidden=false;put('cover','跳过了部分画面');
     put('status','只显示了 '+ticks.length+' / 12 帧。可重播或逐帧，记录会标明重试。');
    }
    buttons();return;
   }
   if(!ticks.length||ticks[ticks.length-1][0]!==index){render(index);ticks.push([index,Math.round((t-t0)*10)/10]);}
   raf=requestAnimationFrame(tick);
  }
  raf=requestAnimationFrame(tick);
 }
 function manual(){
  if(!loaded||playing||detail||seen)return;
  if(!visited.size){attempts++;}
  const i=visited.size;
  el('cover').hidden=true;render(i);visited.add(i);
  put('status','逐帧观察 '+(i+1)+' / 12。逐帧记录会单列。');
  if(visited.size===12){seen={mode:'manual',ticks:[]};buttons();}
 }
 function replay(){
  if(!loaded||!detail)return;
  if(playing){halt();return;}
  const rate=Number(el('speed').value),origin=frame;
  let t0=null;playing=true;played++;put('play','暂停');buttons();
  function tick(t){if(t0===null)t0=t;render((origin+Math.floor((t-t0)*30*rate/1000))%12);raf=requestAnimationFrame(tick);}
  raf=requestAnimationFrame(tick);
 }
 function scrub(q){if(!loaded||!detail)return;halt();render((q+12)%12);}
 el('once').onclick=first;el('manual').onclick=manual;el('play').onclick=replay;
 el('speed').onchange=()=>{if(playing){halt();replay();}};
 el('time').oninput=()=>scrub(Number(el('time').value));el('prev').onclick=()=>scrub(frame-1);el('after').onclick=()=>scrub(frame+1);
 el('note').oninput=buttons;
 el('next').onclick=()=>{
  if(!ready())return;
  const item={index:cursor,rating,note:el('note').value.trim()};
  if(detail)log.second.push({...item,frame,played,coverage:visited.size});else log.first.push({...item,...seen,attempts});
  nextCard();
 };
 document.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(!detail)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();scrub(frame+(e.key==='ArrowLeft'?-1:1));}
  if(e.key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!e.repeat)replay();}
 });
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden||!playing)return;halt();
  if(!detail){el('cover').hidden=false;put('cover','暂停观察');put('status','窗口在首看时被遮挡，重播会注明重试。');}
 });
 el('save').onclick=()=>{
  if(!validate(log,model.digest,n))return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(log,null,2)+'\n'],{type:'application/json'}));
  const a=document.createElement('a');a.download='dove-look-'+model.tag+'.json';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 };
 el('restore').onclick=()=>el('load').click();
 el('load').onchange=async()=>{
  const file=el('load').files[0];el('load').value='';if(!file||playing)return;
  try{
   if(file.size>500000)throw Error('size');
   const incoming=JSON.parse(await file.text());
   if(!validate(incoming,model.digest,n)||incoming.first.length+incoming.second.length<=log.first.length+log.second.length)throw Error('invalid');
   for(const k of ['first','second'])if(!log[k].every((row,i)=>JSON.stringify(row)===JSON.stringify(incoming[k][i])))throw Error('different');
   log=incoming;nextCard();
  }catch(e){put('status','进度不属于这组样片，或与当前记录不一致。仍保留当前页面。');}
 };
 put('deck',model.title);put('sourceNote',model.notice);nextCard();
}

function html(deck){
 const model=JSON.stringify({...deck,cards:deck.cards.map(({lineage,fileHash,referenceHash,id,kind,...rest})=>rest)}).replace(/</g,'\\u003c').replace(/[\u2028\u2029]/g,s=>'\\u'+s.codePointAt(0).toString(16));
 const code='('+start.toString()+')('+model+','+validate.toString()+');';
 const nonce=crypto.createHash('sha256').update(code).digest('base64');
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${nonce}'; img-src 'self' file:; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>德芙 · 样片观察</title><style>
*{box-sizing:border-box}body{margin:0;background:#141518;color:#eeeef0;font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei UI",sans-serif;color-scheme:dark;font-variant-numeric:tabular-nums}
main{max-width:1180px;margin:auto;padding:24px clamp(14px,4vw,52px) 36px}header,.row,.row div,.controls,nav{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
header,.row{justify-content:space-between}header b{font-size:17px;letter-spacing:.015em}header b span{font-weight:400;color:#b0b1b6;margin-left:14px}
progress{appearance:none;border:0;background:#303236;border-radius:3px;display:block;width:100%;height:3px;margin:16px 0 22px;overflow:hidden}
progress::-webkit-progress-bar{background:#303236}progress::-webkit-progress-value{background:#e6ba82}
[hidden]{display:none!important}h1{font-size:clamp(22px,3vw,30px);margin:4px 0;letter-spacing:-.01em;font-weight:600}
p{margin:5px 0}#phase,#count{color:#f0c58a;font-size:13px}#subline,small,#sourceNote,#status,#firstNote{color:#b1b4bd}
#screens{display:grid;grid-template-columns:minmax(0,640px);justify-content:center;gap:13px;align-items:end;margin:18px 0 14px;background:#101114;border:1px solid #282a2e;border-radius:10px;padding:12px}
#screens.split{grid-template-columns:repeat(2,minmax(0,1fr))}figure{margin:0;min-width:0;position:relative}
figcaption{font-size:12px;color:#c1c4ca;margin-bottom:6px}canvas{background:#0b0c0e;display:block;width:100%;aspect-ratio:16/9;border-radius:5px}#cover{display:grid;place-items:center;position:absolute;inset:0;background:#0d0e10;color:#bec0c5;border-radius:6px}
button,select,textarea{font:inherit;font-size:14px;line-height:1.45;color:#eeeff1;background:#27292e;border:1px solid #3d4046;border-radius:7px;padding:7px 12px}button{cursor:pointer;min-height:35px}button:hover:not(:disabled){background:#383b42}button:disabled,textarea:disabled{cursor:default;opacity:.53}
button[aria-pressed=true]{color:#f1c484;border-color:#b38751;background:#382f26}button.primary:not(:disabled){color:#17181a;border-color:#e5bb84;background:#e5bb84;font-weight:600}button.primary:hover:not(:disabled){background:#f2c891}
:focus-visible{outline:2px solid #efc080;outline-offset:3px}textarea{display:block;resize:vertical;width:100%;min-height:61px;padding:9px 12px;background:#1e2024;margin:9px 0 12px}
#transport,#blind{flex:1}#frame{font-size:13px;white-space:nowrap;color:#f4d098}#time{accent-color:#ecc07f;min-width:118px;flex:1}
#status{font-size:13px;min-height:22px;margin:7px 0}#firstNote{padding:9px 12px;border-left:2px solid #a58862;margin:13px 0;background:#202226;overflow-wrap:anywhere}
#work{padding-bottom:16px;border-bottom:1px solid #303136}#ratings{margin:9px 0 12px}#sourceNote{font-size:13px;margin-top:14px}
#summaryText{color:#f0c58a}li{margin-top:10px;overflow-wrap:anywhere}
@media(max-width:700px){main{padding-top:16px}#screens{padding:7px}#screens.split{grid-template-columns:1fr}#screens.split canvas{max-height:32vh;object-fit:contain}header b span{display:block;margin-left:0;font-size:13px}button{padding:6px 9px}}
</style></head><body><main>
<header><b>德芙 · 样片观察<span id="deck"></span></b><nav><button id="restore">接续进度</button><input hidden id="load" type="file" accept=".json"><button id="save">导出记录</button></nav></header>
<progress id="progress" aria-label="两轮进度"></progress><div class="row"><b id="phase"></b><span id="count"></span></div>
<h1 id="headline"></h1><p id="subline"></p>
<section id="screens"><figure id="comparison" hidden><figcaption>原片</figcaption><canvas id="source" aria-label="原片对应帧"></canvas></figure><figure><figcaption id="resultLabel" hidden>结果</figcaption><canvas id="result" aria-label="待观察样片"></canvas><div id="cover"></div></figure></section>
<section id="work"><div class="row"><div class="controls" id="blind"><button class="primary" id="once">看一次</button><button id="manual">逐帧观察</button></div>
<div class="controls" id="transport" hidden><button id="play">循环播放</button><select id="speed" aria-label="速度"><option value="1">1×</option><option value=".5">0.5×</option><option value=".25">0.25×</option></select><button id="prev" aria-label="上一帧">←</button><input id="time" type="range" min="0" max="11" step="1" aria-label="样片帧"><button id="after" aria-label="下一帧">→</button></div>
<span id="frame"></span></div><div class="row"><p role="status" id="status"></p><small id="coverage"></small></div><p id="firstNote" hidden></p>
<div id="ratings" class="controls" role="group" aria-label="判断"></div><label id="caption" for="note"></label><textarea id="note" maxlength="280" rows="2"></textarea>
<div class="row"><small>换卡后答案锁定。离开前请导出记录。</small><button class="primary" id="next">记录并继续</button></div></section>
<section id="summary" hidden><p id="summaryText"></p><ol id="findings"></ol></section>
<p id="sourceNote"></p></main><script>${code}</script></body></html>`;
}
html.validate=validate;module.exports=html;
