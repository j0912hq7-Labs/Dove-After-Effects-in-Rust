'use strict';
// Review companion, never a panel resource. The two sheets share one clock.
function viewer() {
 const {cards}=JSON.parse(document.getElementById('data').textContent);
 const by=id=>document.getElementById(id),buttons=[],count=12;
 let selected=0,offset=0,base=0,playing=false,previous=-1,timer=0,pending=0;
 const el=(name,text)=>{const result=document.createElement(name);if(text!=null)result.textContent=text;return result;};
 const views=['raw','effect'].map(by);
 function paint(){
  const card=cards[selected],f=card.frames[offset],peak=f.i===card.peak;
  const pos=(offset%6)*20+'% '+(offset>=6?100:0)+'%';
  for(const view of views)view.style.backgroundPosition=pos;
  by('seek').value=offset;
  by('time').textContent=f.i+' 帧 · '+(peak?'封面':f.i<card.peak?'封面前 '+(card.peak-f.i):'封面后 '+(f.i-card.peak));
  by('mae').textContent='同帧 RGB 平均绝对差 '+f.delta.mae.toFixed(3)+' / 255';
 }
 function tick(now){
  if(!playing)return;
  offset=Math.floor((now-base)*.03)%count;
  if(offset!==previous){previous=offset;paint();}
  timer=requestAnimationFrame(tick);
 }
 function play(active){
  if(pending)return;
  cancelAnimationFrame(timer);playing=active;
  by('play').textContent=active?'暂停':'常速循环';
  if(active){base=performance.now()-offset/.03;timer=requestAnimationFrame(tick);}
 }
 function seek(frame){
  if(pending)return;
  play(false);offset=(frame+count)%count;paint();
 }
 let serial=0;
 function select(index){
  if(!pending)play(false);
  const card=cards[index],token=++serial;
  selected=index;pending=2;
  by('title').textContent=card.name;
  by('code').textContent=card.id;
  by('review').textContent='读取两组实帧…';
  for(const view of views)view.style.backgroundImage='none';
  by('transport').disabled=true;
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
  const images=[];
  [card.reference,card.file].forEach((src,i)=>{
   const img=images[i]=new Image();
   img.onerror=()=>{if(token===serial)by('review').textContent='缺少对应图集，请核对 verified.json。';};
   img.onload=()=>{
    if(token!==serial||--pending)return;
    views.forEach((e,j)=>e.style.backgroundImage='url("'+images[j].src+'")');
    by('review').textContent=card.warn.length?'需检查 · '+card.warn.join('、'):'请常速观看，再用方向键逐帧核对。';
    by('transport').disabled=false;
    seek(card.peak-card.first);
   };
   img.src=src;
  });
 }
 cards.forEach((card,index)=>{
  const button=el('button'),art=el('span'),poster=card.peak-card.first;
  art.className='frame';art.setAttribute('aria-hidden','true');
  art.style.backgroundImage='url("'+card.file+'")';
  art.style.backgroundPosition=(poster%6)*20+'% '+(poster>=6?100:0)+'%';
  button.type='button';button.append(art,el('strong',card.name),el('small',card.id));
  button.addEventListener('click',()=>select(index));
  buttons.push(button);by('library').append(button);
 });
 by('filter').addEventListener('input',e=>{
  const value=e.currentTarget.value.trim().toLowerCase();
  buttons.forEach((b,i)=>b.hidden=!((cards[i].id+' '+cards[i].name).toLowerCase().includes(value)));
 });
 by('seek').oninput=e=>seek(+e.target.value);
 by('play').onclick=()=>play(!playing);
 by('prev').onclick=()=>seek(offset-1);by('next').onclick=()=>seek(offset+1);
 by('peak').onclick=()=>seek(cards[selected].peak-cards[selected].first);
 window.addEventListener('keydown',e=>{
  if(e.target.matches('input'))return;
  if(e.code==='ArrowLeft'||e.code==='ArrowRight'){e.preventDefault();seek(offset+(e.code==='ArrowLeft'?-1:1));}
  if(e.code==='Space'&&!e.target.matches('button')){e.preventDefault();play(!playing);}
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false);});
 select(0);
}
module.exports=function html(report){
 // Existing signed QA outputs must regenerate byte for byte. New galleries
 // distinguish the preview cover from any actual measured optical maximum.
 const current=report.caption==='cover';
 const player=current?viewer.toString():viewer.toString().replace(/封面前/g,'峰前').replace(/封面后/g,'峰后').replace(/封面/g,'峰帧');
 const note=report.cards.some(c=>c.cover!=null)?'封面取自本卡的实拍片段，发力点与播放顺序保持原样。':current?'转场按配方定位，运镜取窗口中点。封面不代表实测视觉峰。':'峰帧起看。下图供复核缩略图。';
 const json=JSON.stringify({cards:report.cards.map(({id,name,reference,file,first,peak,cover,warn,frames,background})=>({
  id,name:background==='checker'?name+' · 透明背景':name,reference,file,first,peak:cover==null?peak:first+cover,warn,
  frames:frames.map(({i,delta})=>({i,delta:{mae:delta.mae}}))}))}).replace(/</g,'\\u003c');
 return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' file:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'">'+
 '<title>德芙 · AE 卡面复核</title><style>'+
 '*{box-sizing:border-box}body{color:#f3f3f3;background:#161719;margin:0 auto;padding:clamp(12px,3vw,36px);max-width:1130px;font:14px/1.6 system-ui,sans-serif}'+
 'h1{font-size:24px;margin:0 0 8px}h2{margin:0;font-size:17px}small,p{margin:5px 0 10px;color:#bebfc6}small{font-size:12px;display:block;overflow-wrap:anywhere}'+
 'header,section,fieldset,footer{display:flex;gap:10px;align-items:center;justify-content:space-between}section{align-items:start}figure{margin:0;flex:1}'+
 'figcaption{margin:6px 0}.frame{display:block;width:100%;aspect-ratio:16/9;background-size:600% 200%;background-color:#0d0e10;background-repeat:no-repeat;border-radius:5px}'+
 'fieldset{margin:10px 0;padding:9px;border:0;flex-wrap:wrap;border-radius:8px;background:#24262a}input,button{font:inherit;line-height:1.5;background:#33363b;color:inherit;border:1px solid #45494e;border-radius:6px;padding:5px 9px}button:hover{background:#3f4246}'+
 'button:focus-visible,input:focus-visible{outline:2px solid #ebbc87;outline-offset:2px}output{font-variant-numeric:tabular-nums;color:#f7cb98}input[type=range]{flex:1;min-width:60px;accent-color:#e8ba83}'+
 '#library{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(145px,100%),1fr))}#library button{min-width:0;text-align:left;content-visibility:auto;contain-intrinsic-size:auto 136px}'+
 '#library strong{display:block;padding:6px 0 0}#library small{margin:0}#library button[aria-pressed=true]{background:#493b2d;border-color:#f7cb98}#review{color:#e5c49a}'+
 '@media(max-width:600px){section{display:block}#seek{order:1;flex:100%}header,footer{flex-wrap:wrap}#library{grid-template-columns:repeat(2,minmax(0,1fr))}}'+
 '</style></head><body><header><h1>卡面复核 · AE 实拍</h1><span>采集构建 '+report.captureContent+'　'+report.cards.length+' 张</span></header>'+
 (report.layout?.cell?.[0]===288?'<p>同一台 AE 自制巧克力双镜头。每格由 640 × 360 缩至 288 × 162，30 fps，':'<p>同一台 AE、同一组自制车辆动画。每格由 640 × 360 缩至 192 × 108，30 fps，')+note+'</p>'+
 '<header><h2 id="title"></h2><code id="code"></code></header>'+
 '<section><figure><figcaption>同帧原片</figcaption><div id="raw" class="frame"></div></figure><figure><figcaption>实际卡片</figcaption><div id="effect" class="frame"></div></figure></section>'+
 '<fieldset id="transport" aria-label="实帧播放"><button id="play">常速循环</button><button id="prev" aria-label="前一帧">←</button><button id="next" aria-label="后一帧">→</button><button id="peak">'+(current?'回到封面':'回到峰帧')+'</button>'+
 '<input type="range" id="seek" min="0" max="11" step="1" value="0" aria-label="第几格"><output id="time"></output></fieldset>'+
 '<footer><p id="review" role="status"></p><p id="mae"></p></footer><p><input id="filter" type="search" aria-label="筛选卡片" placeholder="名称或编号"></p>'+
 '<div id="library" aria-label="已采集的卡片"></div><script type="application/json" id="data">'+json+'</script><script>('+player+')();</script></body></html>\n';
};
