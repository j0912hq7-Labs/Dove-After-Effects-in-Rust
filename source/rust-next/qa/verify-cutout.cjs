'use strict';
// Read and compare only recorded PNGs with matching AE replies and geometry.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),C=require('node:crypto');
const {inspectAlpha}=require('./studio-evaluate.cjs'),png=require('../Dove/js/png.js');
const run=p.resolve(__dirname,'../../../../3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust'),home=p.join(run,'ae501/studio');
const load=f=>JSON.parse(fs.readFileSync(f)),sha=b=>C.createHash('sha256').update(b).digest('hex'),name='roto-cutout';
function collect(content,tag,slot){
 const root=p.join(home,content,tag),ctx=load(p.join(root,'context.json'));
 a.equal(ctx.content,content);a.equal(ctx.tag,tag);a.equal(ctx.run,'ae501');
 const frozen=p.join(run,'ae501',slot,'frozen.json');a.equal(load(frozen).content,content);
 const where=p.join(root,name),app=load(p.join(where,'apply.receipt.json')).data,target=app.target;
 a.equal(app.shot.effects[0].preset,name);a.equal(app.shot.effects[0].uid,target.uid);
 a.equal(app.shot.effects[0].active,true);a.equal(app.shot.effects[0].params.master,100);
 const rawComp=load(p.join(root,ctx.raw,'create.receipt.json')).data.id;
 function image(i,raw){
  const folder=raw?p.join(root,ctx.raw):where,prefix=(raw?'raw':'frame')+'-'+String(i).padStart(4,'0'),file=p.join(folder,prefix+'.png');
  const data=fs.readFileSync(file),reply=load(p.join(folder,prefix+'.receipt.json')).data;
  a.equal(reply.info.file,p.basename(file));a.equal(sha(data),reply.info.sha256);a.equal(reply.frame,i);
  a.equal(reply.origin,raw?rawComp:target.comp);a.equal(reply.target,raw?null:target.id);
  if(!raw)a.deepEqual(reply.reply,{comp:target.comp,target:target.id,uid:target.uid,preset:name,frame:i});
  const pic=png.decode(data);a.equal(pic.width,640);a.equal(pic.height,360);a.equal(pic.depth,8);
  return {file:p.relative(home,file).split(p.sep).join('/'),bytes:data.length,sha256:sha(data),alpha:inspectAlpha(pic)};
 }
 const frames=[];
 for(let i=12;i<=23;i++){
  const raw=image(i,true),effect=image(i,false);a.equal(raw.alpha.min,255);
  frames.push({i,raw,effect,same:effect.sha256===raw.sha256});
 }
 return {content,tag,uid:target.uid,comp:target.comp,id:target.id,rawComp,slot,freezeSha256:sha(fs.readFileSync(frozen)),
  input:ctx.input,preset:name,peak:target.peak,params:sha(Buffer.from(JSON.stringify(app.shot.effects[0].params))),frames};
}
const before=collect('57a097ed','b3','hot-32'),after=collect('83c4ab2a','b4','hot-33');
a.equal(before.input,after.input);a.equal(before.params,after.params);a.equal(before.peak,after.peak);
for(let i=0;i<12;i++)a.equal(before.frames[i].raw.sha256,after.frames[i].raw.sha256);
a(before.frames.every(f=>f.same));
const report={before,after},clip=after.frames.find(f=>f.i===after.peak);
const result=after.frames.map(f=>[f.i,f.same,f.effect.alpha.min,f.effect.alpha.max,f.effect.alpha.zero,f.effect.alpha.changed]);
console.log(result);
a.equal(clip.effect.alpha.max,255);a(clip.effect.alpha.min<125);a(clip.effect.alpha.changed<230400);
a(after.frames[0].same&&after.frames.at(-1).same);
module.exports={report,home};


if(require.main===module&&process.argv[2]==='publish'){
 const base='去背景-'+before.content+'-'+after.content;
 const json=JSON.stringify(report,null,1)+'\n',left=before.frames,right=after.frames;
 const list=right.map((f,i)=>({i:f.i,a:left[i].effect.file,b:f.effect.file,clear:f.effect.alpha.zero,
   partial:f.effect.alpha.changed-f.effect.alpha.zero,opaque:230400-f.effect.alpha.changed,back:f.same}));
 const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>德芙 · 背景已经透明了吗</title>'+
 '<style>*{box-sizing:border-box}body{margin:auto;padding:clamp(14px,4vw,60px);max-width:1650px;color:#f8f3ec;background:#1b1917;font:16px/1.6 -apple-system,"Microsoft Yahei UI",sans-serif}header,.bar,.row{display:flex;align-items:center;flex-wrap:wrap;gap:10px}header{justify-content:space-between}h1{font-size:clamp(28px,3.5vw,49px);letter-spacing:-1px;line-height:1.22;margin:.35em 0}em{font-style:normal;color:#ffbe89}p,small{color:#d2c6ba}section{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}figcaption{margin-bottom:7px}img{vertical-align:top;width:100%;aspect-ratio:16/9;background:var(--bg,repeating-conic-gradient(#646261 0 25%,#858381 0 50%) 0 / 32px 32px);border-radius:5px}button,a{color:inherit;background:#35302b;padding:.5em .9em;border-radius:8px;border:0;font:inherit;text-decoration:none;cursor:pointer}button[aria-pressed=true],button:hover,a:hover{background:#ebac78;color:#241e19}input{accent-color:#e6ae7a;flex:1 1 160px}.bar{margin:16px 0}output{font-variant-numeric:tabular-nums}#stats{font-size:clamp(15px,1.5vw,22px);padding:1em 0;border-top:1px solid #544939}footer{margin-top:24px;color:#beafa1;font-size:13px}a{display:inline-block} @media(max-width:740px){section{grid-template-columns:1fr}body{font-size:14px}}</style>'+
 '<header><em>德芙 Dove　·　Roto 去背景</em><small>AE 2027　/　Windows x64　/　640 × 360　/　30 fps</small></header>'+
 '<h1>把红车留下，背景交给下一层</h1><p>同一段测试车镜、同一组参数。旧版 12 帧全都与原片相同。修正后第 18 帧有 191,827 个像素完全透明，开头与结尾回到原片。选择底色检查后视镜、车窗、轮拱和尾灯。</p>'+
 '<section><figure><figcaption>修正前　<small>'+before.content+' · '+before.tag+'</small></figcaption><img alt="原版本的 AE 渲染帧" id="a" src="'+list[6].a+'"></figure>'+
 '<figure><figcaption>修正后　<small>'+after.content+' · '+after.tag+'</small></figcaption><img alt="修正后含透明度的 AE 渲染帧" id="b" src="'+list[6].b+'"></figure></section>'+
 '<div class="bar"><button id="play">常速回放</button><button id="prev" aria-label="上一帧">←</button><output id="frame"></output><button id="next" aria-label="下一帧">→</button><input aria-label="帧号" id="time" type="range" min="12" max="23" step="1" value="18"><button id="peak">峰值</button></div>'+
 '<div class="bar" id="colors">预览底色 <button data-bg="" aria-pressed="true">棋盘</button><button data-bg="#f7f1ea">白</button><button data-bg="#07080c">黑</button><button data-bg="#69c5a9">绿</button></div>'+
 '<div id="stats"></div><p>旧版本在去背景后把透明度补到了 100%。新版单独保留去背景生成的透明度，其他需要完整覆盖的效果继续保护边缘。两张都是宿主原图，底色只在网页里显示。</p>'+
 '<div class="row"><a id="open" href="'+list[6].b+'" target="_blank">看当前 PNG</a><a href="'+base+'.json">读数和 SHA-256</a></div>'+
 '<footer>独立工程中的合成车辆测试。当前片段只有 12 帧。回放按 30 帧每秒请求，中间留出 0.8 秒看尾帧。播放效果还取决于浏览器。头发、玻璃、多主体、复杂遮挡及 macOS 需要另外验证。快捷键可用 ← / → 和空格。</footer>'+
 '<script>const list='+JSON.stringify(list)+',q=id=>document.getElementById(id),cache=[];for(let f of list)for(let url of [f.a,f.b]){let img=new Image;img.src=url;cache.push(img)}let index=6,job=0,start=0;'+
 'function set(n){index=Math.max(0,Math.min(list.length-1,n));const f=list[index];q("a").src=f.a;q("b").src=f.b;q("open").href=f.b;q("time").value=f.i;q("frame").textContent="第 "+f.i+" 帧";q("stats").textContent="修正后　完全透明 "+f.clear.toLocaleString()+"　半透明 "+f.partial.toLocaleString()+"　不透明 "+f.opaque.toLocaleString()+(f.back?"　·　与输入逐字节相同":"")}'+
 'function stop(){cancelAnimationFrame(job);job=0;q("play").textContent="常速回放"}function tick(t){const i=Math.min(11,Math.floor(((t-start)%1200)*.03));if(i!==index)set(i);job=requestAnimationFrame(tick)}'+
 'q("play").onclick=()=>{if(job){stop();return}start=performance.now();q("play").textContent="暂停";set(0);job=requestAnimationFrame(tick)};q("prev").onclick=()=>{stop();set(index-1)};q("next").onclick=()=>{stop();set(index+1)};q("peak").onclick=()=>{stop();set(6)};q("time").oninput=e=>{stop();set(Number(e.target.value)-12)};'+
 'const colors=[...q("colors").querySelectorAll("button")];for(const el of colors)el.onclick=()=>{for(const k of colors)k.setAttribute("aria-pressed",String(k===el));document.body.style.setProperty("--bg",el.dataset.bg)};document.addEventListener("keydown",e=>{if(e.target.tagName==="INPUT"||e.key===" "&&e.target.tagName==="BUTTON")return;let k=({ArrowLeft:"prev",ArrowRight:"next"," ":"play"})[e.key];if(k){e.preventDefault();q(k).click()}});set(6);</script></html>';
 for(const [k,v]of [['.json',json],['.html',html]]){
  const f=p.join(home,base+k);if(!fs.existsSync(f))fs.writeFileSync(f,v,{flag:'wx'});
  a.equal(fs.readFileSync(f,'utf8'),v);console.log(base+k,sha(Buffer.from(v)));
 }
}

