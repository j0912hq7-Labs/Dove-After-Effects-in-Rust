'use strict';
// A non-production offline display check for either a partial or a verified complete import. Only the designated E: partial output
// tree receives files. No CEP, evalScript, project or installed panel access.
// node --max-old-space-size=768 qa/chocolate-partial.cjs mounted release02 cocoa1
// node --max-old-space-size=768 qa/chocolate-partial.cjs source src01
// node --max-old-space-size=768 qa/chocolate-partial.cjs show first01 <render> ch01 <studio-review identity>
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const profiles=require('./chocolate-profile.cjs');profiles.activate();
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs'),atlas=require('./studio-atlas.cjs');
const {layout}=require('./studio-pixels.cjs'),gallery=require('./studio-gallery-audit.cjs'),walk=require('./gallery-walk.cjs');
const png=require('../Dove/js/png.js'),{sha}=d;
const sizes=[[620,414],[900,800],[330,660],[420,680],[520,680]].flatMap(([w,h])=>[[w,h,1],[w,h,2]]);
function plan([mode,label,render,batch,identity,...rest]){
 a.equal(rest.length,0);a(['source','show','mounted'].includes(mode));
 a.match(label,/^[a-z][a-z0-9-]{0,17}$/);
 if(mode==='mounted'){a.match(render,/^cocoa[1-9][0-9]{0,8}$/);a.deepEqual([batch,identity],[undefined,undefined]);}
 else if(mode==='source')a.deepEqual([render,batch,identity],[undefined,undefined,undefined]);
 else{a.match(render,/^[a-f0-9]{8}$/);profiles.checkTag(batch);a.match(identity,/^[a-f0-9]{16}$/);}
 return {mode,label,render,batch,identity};
}
function read(name){d.regular(name);return fs.readFileSync(name);}
function snapshot(mounted=false){
 const panel=path.resolve(__dirname,'../Dove'),media=new Map();d.child(panel,[]);
 for(const page of ['index.html','camera.html']){
  const html=read(path.join(panel,page));
  a.equal(html.toString('utf8').includes('card-previews.js'),mounted,'wrong gallery state');
  media.set(page,html);
 }
 function folder(parts){
  const dir=d.child(panel,parts);
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
   if(entry.name.startsWith('.'))continue;
   const full=[...parts,entry.name],key=full.join('/');
   a(!entry.isSymbolicLink(),'unexpected link in static assets');
   if(entry.isDirectory()){folder(full);continue;}
   if(!/\.(?:js|css|svg|png|webp|jpg|wasm)$/.test(key)&&key!=='js/card-reader.cjs')continue;
   if(mounted&&key.startsWith('img/studio/'))continue;
   a(mounted||key!=='js/card-previews.js'&&!key.startsWith('img/studio/'),'partial previews require an unintegrated build');
   media.set(key,read(path.join(dir,entry.name)));
  }
 }
 for(const dir of ['js','css','img','wasm'])folder([dir]);
 for(const key of ['js/studio.js','js/card-reader.cjs','css/studio.css'])a(media.has(key));
 return media;
}
function validate(request,report){
 a.equal(report.schema,'dove-studio-atlas-v1');a.equal(report.run,'ae501');
 a.equal(request.mode,'show');a.equal(report.captureContent,request.render);
 a.deepEqual(report.tags,[request.batch]);a.equal(report.reviewOnly,true,'use the studio-review output, not a release overlay');
 a.deepEqual(report.layout,layout);a.equal(report.source,profiles.pinned());
 a.equal(report.contexts.length,1);a.equal(report.contexts[0].tag,request.batch);
 a.equal(report.contexts[0].raw.length,36);a.equal(new Set(report.contexts[0].raw.map(r=>r.native)).size,36);
 const selected=new Set();
 for(const c of report.cards){
  const preset=d.cards.find(p=>p.id===c.id);
  a(preset&&!selected.has(c.id),'invalid or duplicate partial ID');selected.add(c.id);
  a.equal(c.tag,request.batch);a.equal(c.name,preset.name);a.equal(c.kind,preset.kind);
  a.equal(c.file,'img/studio/'+c.id+'.png');a.match(c.sha256,/^[a-f0-9]{64}$/);
  a.equal(c.frames.length,12);a.equal(c.last-c.first,11);
  a(Number.isInteger(c.peak)&&c.peak>=c.first&&c.peak<=c.last);
 }
 a(selected.size>0&&selected.size<121,'this review is only for an incomplete capture');
 a.equal(sha(JSON.stringify(report)).slice(0,16),request.identity);
 return report.cards.map(c=>({...c,captureContent:request.render}));
}
function review(request){
 if(request.mode==='source')return {cards:[],root:null};
 if(request.mode==='mounted'){
  const info=imp.verify('ae501',request.render);
  a(info.eligible&&info.applied&&!info.review&&info.captureMatchesProduct&&info.cards===121&&info.frames===1452);
  const raw=read(path.join(info.folder,'trace.json')),trace=JSON.parse(raw);imp.protectReview(trace);
  a.equal(trace.script,info.script);a.equal(trace.source,profiles.pinned());a.deepEqual(trace.layout,layout);
  const root=d.child(info.folder,['review']);
  for(const c of trace.cards){
   a.equal(sha(read(path.join(root,c.file))),c.sha256);
   a.equal(sha(read(path.resolve(__dirname,'../Dove',c.file))),c.sha256);
  }
  return {cards:trace.cards,root,audit:sha(raw)};
 }
 const {render,batch,identity}=request;
 const root=d.child(d.reviewRoot,['atlas-review','ae501','pending','studio-atlas',render,batch,identity]);
 const audit=read(path.join(root,'audit.json')),manifest=JSON.parse(read(path.join(root,'verified.json')));
 a.equal(manifest['audit.json'],sha(audit));
 const report=JSON.parse(audit),cards=validate(request,report);
 // Rebuild only these completed cards, even if the operator has since
 // continued capturing the same batch. Never read an unfinished card.
 const cfg={run:'ae501',proof:path.resolve(profiles.root,'..','ae501'),content:render};
 const pack=atlas.candidate(cfg,[batch],cards.map(c=>c.id).join(','),d.stage(null,false),{reviewOnly:true});
 a.deepEqual(pack.report.contexts,report.contexts);a.deepEqual(pack.report.cards,report.cards);
 for(const c of cards){
  const image=read(path.join(d.child(root,['img','studio']),c.id+'.png'));
  a.equal(manifest[c.file],sha(image));a.equal(c.sha256,sha(image));a.deepEqual(image,pack.files.get(c.file));
  imp.validateCells(c,png.decode(image));
 }
 return {root,cards,audit:sha(audit)};
}
function bindSource(media,cards){
 if(!cards.length)return;
 for(const page of ['index.html','camera.html'])media.set(page,imp.patchHTML(media.get(page)));
 media.set('js/card-previews.js',imp.scriptFor(cards));
 const key='js/studio.js',text=media.get(key).toString('utf8');
 const start=text.indexOf('    var unavailable = !w.cep_node'),end=text.indexOf('  function discardSheets()',start);
 a(start>0&&end>start);const scope=text.slice(start,end);
 a(scope.includes('reader.read(v.preset.id,m.sha)'));a(scope.includes('w.DoveTransport.root()'));
 // Only the local adapter references change. No release file is written.
 const adapted=scope.replaceAll('w.cep_node','w.__doveLocalReader').replaceAll('w.DoveTransport','w.__doveLocalRoot');
 media.set(key,Buffer.from(text.slice(0,start)+adapted+text.slice(end)));
}
function makeReader(media,root){
 a.equal(fs.realpathSync(root),root);
 const file='js/card-reader.cjs',code=media.get(file);
 a.equal(sha(code),sha(read(path.resolve(__dirname,'../Dove',file))),'product reader changed');
 const box={Buffer,__dirname:path.join(root,'js'),module:{exports:{}},require(id){
  a(['fs','path','crypto'].includes(id));return require(id);
 }};
 vm.runInNewContext(code.toString('utf8'),box,{filename:file,timeout:1200});
 return box.module.exports;
}
function client(origin){
 if(location.origin!==origin||!/^\/(?:index|camera)\.html$/.test(location.pathname)||typeof window.__doveSheetRead!=='function')return;
 let seq=0;const calls=new Map();
 window.__doveSheetReply=function(id,data){
  const done=calls.get(id);if(!done)return;
  calls.delete(id);clearTimeout(done.timer);
  if(!data){done.reject(Error('unverified sheet'));return;}
  const str=atob(data),bytes=new Uint8Array(str.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=str.charCodeAt(i);
  done.resolve(bytes);
 };
 const api=Object.freeze({read(id,digest){
  return new Promise((resolve,reject)=>{
   const key=++seq,timer=setTimeout(()=>window.__doveSheetReply(key,null),12000);
   calls.set(key,{resolve,reject,timer});
   window.__doveSheetRead(JSON.stringify({key,id,digest}));
  });
 }});
 window.__doveLocalReader=Object.freeze({require(name){if(name!=='local/js/card-reader.cjs')throw Error('unsupported reader');return api;}});
 window.__doveLocalRoot=Object.freeze({root(){return 'local';}});
}
function prelude(origin){
 a.match(origin,/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/);
 a.equal(new URL(origin).origin,origin);
 // A new-document hook can run while an iframe is still about:blank.
 // Run only in the in-memory copy of the deferred studio entry, after the
 // browser has committed its final same-origin page and bound the reader.
 return ';('+client.toString()+')('+JSON.stringify(origin)+');\n';
}
function bridge(media,review,report){
 const reader=makeReader(media,review.root),known=new Map(review.cards.map(c=>[c.id,c.sha256]));
 return async p=>{
  const issued=new Set(),active=new Set();
  await p.call('Runtime.addBinding',{name:'__doveSheetRead'});
  p.socket.addEventListener('message',event=>{
   const packet=JSON.parse(event.data);
   if(packet.method!=='Runtime.bindingCalled'||packet.params.name!=='__doveSheetRead')return;
   const {executionContextId:contextId,payload}=packet.params;
   (async()=>{
    a(Number.isSafeInteger(contextId)&&contextId>0);a(payload.length<240);
    const {key,id,digest}=JSON.parse(payload),ticket=contextId+':'+key;
    a(Number.isSafeInteger(key)&&key>=1&&key<=2048&&!issued.has(ticket));issued.add(ticket);
    a(known.has(id)&&known.get(id)===digest,'unverified ID or digest');
    active.add(ticket);a(active.size<=4,'too many concurrent reads');
    const row={id,key,contextId};report.requests.push(row);
    let data=null;
    try{
     const image=await reader.read(id,digest);a.equal(sha(image),digest);row.bytes=image.length;row.sha256=digest;
     data=image.toString('base64');
    }finally{
     active.delete(ticket);
     const res=await p.call('Runtime.evaluate',{contextId,expression:'window.__doveSheetReply('+key+','+JSON.stringify(data)+')',returnByValue:true});
     a(!res.exceptionDetails);
    }
   })().catch(e=>report.errors.push(String(e.message).slice(0,170)));
  });
  const key='js/studio.js',body=media.get(key),prefix=Buffer.from(prelude(p.origin));
  a(Buffer.isBuffer(body)&&body.includes('w.__doveLocalReader.require('));
  a(!body.includes('__doveSheetReply'),'reader adapter already installed');
  media.set(key,Buffer.concat([prefix,body]));
  report.adapter={stage:'deferred-local-entry',stub:sha(prefix),adapted:sha(body),entry:sha(media.get(key))};
  report.served=seal(media);
 };
}

async function inspect(w,ids){
 const doc=w.document,grid=doc.getElementById('grid'),page=doc.getElementById('page-library');
 const bounds=page.getBoundingClientRect(),vw=w.innerWidth,vh=w.innerHeight;
 const rect=el=>{
  const box=el.getBoundingClientRect();
  return {x:box.x,y:box.y,w:box.width,h:box.height};
 };
 const buttons=Array.from(grid.querySelectorAll('.studio-item [data-card]')).filter(el=>el.getClientRects().length);
 const visible=[],waiting=[],icons=[];
 function icon(element){
  const svg=element.querySelector('svg.dove-icon'),glyph=svg&&svg.querySelector('path');
  if(!svg||!glyph)return null;
  const box=rect(svg);
  return {...box,d:glyph.getAttribute('d'),stroke:w.getComputedStyle(svg).stroke,display:w.getComputedStyle(svg).display};
 }
 for(const button of buttons){
  const b=button.getBoundingClientRect(),x1=Math.max(0,bounds.left,b.left),x2=Math.min(vw,bounds.right,b.right);
  const y1=Math.max(0,bounds.top,b.top),y2=Math.min(vh,bounds.bottom,b.bottom);
  if(x2-x1<2||y2-y1<2)continue;
  if(!button.contains(doc.elementFromPoint((x1+x2)/2,(y1+y2)/2)))continue;
  const caption=button.querySelector('.name'),art=button.querySelector('canvas.studio-sheet');
  const id=button.dataset.card,source=ids.includes(id),frame=art?Number(art.dataset.frame):null;
  const badge=button.querySelector('.studio-alpha-badge');
  const main=caption.querySelector('span:not(.studio-alpha-badge)'),tag=caption.querySelector('small');
  const range=doc.createRange();range.selectNodeContents(main);
  const marks=tag&&tag.clientWidth>1?rect(tag):null,ink=rect(range);
  const name={fit:caption.dataset.fit,ink,lines:range.getClientRects().length,
   hidden:main.scrollWidth>main.clientWidth+1,tag:marks,alpha:badge&&badge.clientWidth>1?rect(badge):null};
  const row={id,name,label:button.dataset.example,error:button.dataset.sheetError||null,source,frame,box:rect(button),
   title:caption.textContent,caption:rect(caption),icon:icon(caption),clipped:b.left<x1-1||b.right>x2+1||b.top<y1-1||b.bottom>y2+1,
   asset:art&&{width:art.width,height:art.height,displayed:rect(art)},badge:badge&&badge.textContent};
  if(source&&(!art||row.label!=='AE 样片'))waiting.push(id);
  if(art&&source){
   const pixels=art.getContext('2d').getImageData(0,0,art.width,art.height).data;
   const rgb=new Uint8Array(art.width*art.height*3);
   for(let i=0,j=0;i<pixels.length;i+=4){
    if(pixels[i+3]!==255)throw Error(id+' has non-display alpha');
    rgb[j++]=pixels[i];rgb[j++]=pixels[i+1];rgb[j++]=pixels[i+2];
   }
   const sum=await w.crypto.subtle.digest('SHA-256',rgb);
   row.cell=Array.from(new Uint8Array(sum),v=>v.toString(16).padStart(2,'0')).join('');
  }
  visible.push(row);
 }
 for(const b of doc.querySelectorAll('button[data-collection]')){
  icons.push({id:b.dataset.collection,icon:icon(b),box:rect(b),label:b.textContent.trim()});
 }
 visible.sort((a,b)=>a.box.y-b.box.y||a.box.x-b.box.x);
 return {vw,vh,dpr:w.devicePixelRatio,viewport:rect(page),hidden:doc.hidden,page:w.DovePanelInfo().page,
  available:buttons.length,manifest:Object.keys(w.DoveCardPreviews||{}),waiting,visible,icons,
  top:page.scrollTop,overflow:Math.max(0,doc.documentElement.scrollWidth-vw),errors:Array.from(grid.querySelectorAll('[data-sheet-error]'),b=>b.dataset.card)};
}
function checkSeen(view,cards){
 a(!view.hidden&&view.page==='library');a(view.visible.length>0,'no visible cards');
 a.deepEqual(view.errors,[],'rejected sheets '+JSON.stringify(view.visible.filter(c=>c.error).map(c=>[c.id,c.error])));
 a.deepEqual(view.waiting,[]);
 const expected=new Map(cards.map(c=>[c.id,c]));
 a.deepEqual(view.manifest,[...expected.keys()]);
 const issues=[];
 for(const item of view.visible){
  a.equal(item.source,expected.has(item.id));
  a.equal(item.error,null);
  if(item.source){
   a.equal(item.label,'AE 样片');
   a.deepEqual([item.asset.width,item.asset.height],layout.cell);
   const c=expected.get(item.id);a.equal(item.frame,(c.cover??(c.peak-c.first)),item.id+' not at cover');
   a.equal(item.cell,c.frames[item.frame].cell,item.id+' poster pixels do not match the capture');
   if(c.id==='roto-cutout')a.equal(item.badge,'透明背景');
  }else{
   a.equal(item.label,'示意','an unrecorded tile must stay illustrative');
   a.equal(item.asset,null);a.equal(item.frame,null);
  }
  const name=item.name,cap=item.caption;
  const textMode=name?.fit==='text'&&item.icon?.display==='none';
  if(!item.icon?.d||(!textMode&&(item.icon.w<2||item.icon.h<2)))issues.push('missing icon '+item.id);
  else if(!textMode&&(item.icon.x<item.box.x-1||item.icon.x+item.icon.w>item.box.x+item.box.w+1))issues.push('icon overflow '+item.id);
  const ink=name?.ink,tag=name?.tag;
  const limit=tag&&tag.y>=cap.y-1?tag.x:cap.x+cap.w-2;
  if(!ink||!['normal','text','slim','tag'].includes(name.fit)||name.hidden||name.lines!==1||ink.w<1||
     ink.x<cap.x+1||ink.x+ink.w>limit+.25||ink.y<cap.y-1||ink.y+ink.h>cap.y+cap.h+1)issues.push('title clipped '+item.id);
  if(tag&&tag.x+tag.w>cap.x+cap.w+1)issues.push('tag overflow '+item.id);
  function overlap(first,second){
   return first&&second&&Math.min(first.x+first.w,second.x+second.w)-Math.max(first.x,second.x)>0.5&&
    Math.min(first.y+first.h,second.y+second.h)-Math.max(first.y,second.y)>0.5;
  }
  if(overlap(name?.alpha,ink)||overlap(name?.alpha,tag)||overlap(ink,tag)||(!textMode&&overlap(ink,item.icon)))issues.push('labels touch '+item.id);
  if(!item.clipped&&item.caption.w>item.box.w+1)issues.push('caption overflow '+item.id);
 }
 if(view.overflow)issues.push('horizontal overflow '+view.overflow);
 for(const item of view.icons){
  // Compact layouts intentionally hide some filter icons, keeping the text.
  if(item.icon?.display==='none'&&item.box.w>0&&item.label)continue;
  if(!item.icon||item.icon.w<2||item.icon.h<2)issues.push('missing filter '+item.id);
 }
 return issues;
}
function inspectCode(scope,cards){return '('+inspect.toString()+')('+scope+','+JSON.stringify(cards.map(c=>c.id))+')';}
async function settle(p,scope,cards){
 const expr=inspectCode(scope,cards);let view;
 await p.js('document.fonts.ready.then(()=>true)');
 for(let attempt=0;attempt<100;attempt++){
  await p.wait(attempt===0?210:85);
  view=await p.js(expr);
  if(!view.waiting.length||view.errors.length)return view;
 }
 return view;
}
function evidence(name,root,width,height,dpr){
 a.match(name,/^[a-z0-9-]+$/);
 const data=read(path.join(root,name+'.png')),decoded=png.decode(data);
 a.deepEqual([decoded.width,decoded.height],[width*dpr,height*dpr]);
 return {name:name+'.png',pixels:[decoded.width,decoded.height],bytes:data.length,sha256:sha(data)};
}
async function photograph(p,scope,cards,width,height,dpr,area){
 const name=area+'-'+width+'x'+height+'-'+dpr+'x';
 await p.size(width,height,dpr);
 const view=await settle(p,scope,cards);
 if(area==='library')a.deepEqual([view.vw,view.vh,view.dpr],[width,height,dpr]);
 let issues;
 try{issues=checkSeen(view,cards);}
 catch(err){
  d.save(path.join(p.evidence,name+'-inspection.json'),{name,view});
  throw err;
 }
 await p.shot(name);
 return {area,width,height,dpr,view,issues,...evidence(name,p.evidence,width,height,dpr)};
}
async function loop(p,scope,c){
 const result=gallery.decode(await p.js('('+walk.hover.toString()+')('+scope+','+JSON.stringify(c.id)+','+
   Number((c.cover??(c.peak-c.first)))+','+layout.cell.join(',')+')'));
 walk.verifyFrames(result,c);
 if(c.background==='checker'){a.equal(result.checker?.text,'透明背景');a(result.checker.inside);}
 const complete=result.cards.length===(result.reduced?1:12)&&result.before===result.poster&&
  (result.reduced||result.full>0&&result.timeline.some(([frame],i,events)=>frame===0&&
   Array.from({length:13},(_,j)=>events[i+j]?.[0]===j%12).every(Boolean)));
 return {id:c.id,complete,...result};
}
function html(report,root,review){
 const esc=s=>String(s).replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const show=report.mode==='show'||report.mode==='mounted';
 const lead=report.mode==='mounted'?'104 张效果卡和 17 张运镜卡均取自同一版 AE 实拍。每张 12 帧，30 帧每秒。':show?'本页有 '+review.cards.length+' 张巧克力实拍卡，其余 '+(121-review.cards.length)+' 张仍为原有动画示意。':'本页是无图集的界面预览，所有卡片均为原有动画示意。';
 const shots=report.shots.map(s=>{
  const frame=s.view.visible.filter(c=>c.source).map(c=>c.id),count=s.view.visible.length;
  return '<figure><figcaption>'+(s.area==='camera'?'运镜库':'转场库')+'　'+s.width+' × '+s.height+'　'+s.dpr+'×</figcaption>'+
   '<a href="'+s.name+'"><img loading="lazy" width="'+s.width+'" height="'+s.height+'" src="'+s.name+'" alt="德芙界面截图"></a>'+
   '<small>可见实拍 '+frame.length+' 张，示意 '+(count-frame.length)+' 张。'+(frame.length?esc(frame.join(' · ')):'')+'</small></figure>';
 }).join('');
 const strips=review.cards.map(c=>{
  const file=path.relative(root,path.join(review.root,c.file)).split(path.sep).join('/');
  a.match(file,/^(?:\.\.\/){2}atlas-review\/[\w/-]+\.png$/);
  return '<figure class="tile"><figcaption>'+esc(c.name)+'　'+c.first+'–'+c.last+' 帧</figcaption>'+
   '<div class="cell" style="background-image:url('+file+')" data-start="'+c.first+'"></div><small>'+
   (c.background==='checker'?'棋盘格显示透明区域。':'')+'<a href="'+file+'">打开 12 帧原图</a></small></figure>';
 }).join('');
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<meta http-equiv="Content-Security-Policy" content="default-src \u0027none\u0027; style-src \u0027unsafe-inline\u0027; img-src \u0027self\u0027 file:; script-src \u0027unsafe-inline\u0027">'+
  '<title>德芙 Dove · 卡片预览</title><style>body{max-width:1140px;margin:0 auto;padding:24px;background:#211817;color:#fff2e7;font:15px/1.6 system-ui,sans-serif}h1{font-size:28px}p,small{color:#e8c9ab}a{color:#ffdaab}figure{margin:18px 0}figcaption{font-size:15px;margin:6px auto}small,img{display:block}img{width:auto;max-width:100%;height:auto;border:1px solid #86675d}.set{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:20px}button,input{accent-color:#e4b685;color:inherit}button{border:1px solid #ac806c;background:#48302a;padding:6px 18px;border-radius:9px}input{width:min(50%,410px)}.cell{width:100%;aspect-ratio:16/9;background-size:600% 200%;background-repeat:no-repeat;border-radius:6px}</style>'+
  '<h1>德芙 Dove　界面试阅</h1><p>'+lead+' 面板为本地离线预览版。点开截图可看原始像素。</p>'+
  (show?'<h2>实拍短片</h2><button id="toggle">循环</button>　<input type="range" min="0" max="11" value="0" aria-label="逐帧"><output>1 / 12</output><div class="set">'+strips+'</div>':'')+
  '<h2>面板原图</h2>'+shots+
  (show?'<script>const input=document.querySelector("input"),play=document.getElementById("toggle");let timer=0;function paint(){const i=+input.value;document.querySelector("output").textContent=" "+(i+1)+" / 12";document.querySelectorAll(".cell").forEach(x=>x.style.backgroundPosition=(i%6*20)+"% "+Math.floor(i/6)*100+"%")}function stop(){clearInterval(timer);timer=0;play.textContent="循环"}input.oninput=()=>{stop();paint()};play.onclick=()=>{if(timer)return stop();play.textContent="暂停";timer=setInterval(()=>{input.value=(+input.value+1)%12;paint()},1000/30)};document.onvisibilitychange=stop;paint()</script>':'')+'</html>';
}

function seal(media){
 return sha(JSON.stringify([...media].map(([key,buf])=>[key,sha(buf)]).sort(([a],[b])=>a.localeCompare(b,'en'))));
}
function outputs(label){
 a.match(label,/^[a-z][a-z0-9-]{0,17}$/);
 const base=d.child(d.reviewRoot,['partial'],true);
 a.equal(fs.realpathSync(base),base);a.equal(path.parse(base).root.toUpperCase(),'E:\\');
 a(!fs.existsSync(path.join(base,label)),'choose a fresh evidence label');
 return d.child(base,[label],true);
}
async function run(request){
 const captured=review(request),cards=captured.cards;
 const media=snapshot(request.mode==='mounted'),identity=seal(media);
 if(request.mode==='mounted')a.deepEqual(media.get('js/card-previews.js'),imp.scriptFor(cards));
 bindSource(media,cards);
 const root=outputs(request.label),temporary=d.child(root,['temp'],true);
 process.env.DOVE_STUDIO_EVIDENCE=root;
 process.env.TMP=process.env.TEMP=temporary;
 delete process.env.STUDIO_SAMPLE;delete process.env.STUDIO_BROWSER;
 a.equal(fs.realpathSync(os.tmpdir()),temporary,'refusing a shared temporary profile');
 const edge=require('../studio-test/edge.cjs');
 const info={schema:request.mode==='mounted'?'dove-chocolate-mounted-v1':'dove-chocolate-partial-v1',...request,started:new Date().toISOString(),
  purpose:request.mode==='mounted'?'Complete mounted gallery. Isolated browser with a local reader adapter. No live host or operating system scaling claim.':'Temporary local review. Only listed cards have native AE thumbnails. All others are original illustrations.',
  screen:'isolated Edge offline panel',input:cards.length?d.inputDigest:null,audit:captured.audit||null,
  source:identity,served:seal(media),tool:sha(read(__filename)),reader:sha(media.get('js/card-reader.cjs')),
  examples:cards.map(c=>({id:c.id,name:c.name,cover:c.cover==null?c.peak:c.first+c.cover,first:c.first,last:c.last,sha256:c.sha256})),
  illustrations:d.cards.filter(p=>!cards.some(c=>c.id===p.id)).map(c=>c.id),shots:[],requests:[],errors:[],loops:[]};
 d.save(path.join(root,'intent.json'),info);
 const opts={kind:'isolated temporary QA, no release changes',media,initialSize:sizes[0],
  missing:new Set(d.cards.map(c=>'img/studio/'+c.id+'.png'))};
 if(cards.length)opts.beforeNavigate=bridge(media,captured,info);
 try{
  await edge.run(async p=>{
   info.browser=p.browserVersion;
   a(/^http:\/\/127\.0\.0\.1:\d+$/.test(p.origin));
   for(const [width,height,dpr]of sizes){
    const item=await photograph(p,'window',cards,width,height,dpr,'library');info.shots.push(item);
    console.log(item.name,item.view.visible.length,'visible',item.view.visible.filter(x=>x.source).length,'native',item.issues);
   }
   if(cards.length){
    await p.size(620,650,1);
    for(const c of cards.filter(c=>c.kind!=='camera'))info.loops.push(await loop(p,'window',c));
   }
   const camera=cards.filter(c=>c.kind==='camera');
   if(camera.length||request.mode==='source'){
    const frame='document.getElementById("module-camera").contentWindow';
    await p.js('document.querySelector("[data-page=camera]").click();true');
    await p.until(frame+'&&'+frame+'.DovePanelInfo&&'+frame+'.DovePanelInfo().connected&&'+frame+'.document.querySelector(".studio-item")!==null',25000);
    for(const ratio of [1,2])info.shots.push(await photograph(p,frame,cards,620,414,ratio,'camera'));
    if(camera.length){
     await p.size(620,650,1);
     for(const c of camera)info.loops.push(await loop(p,frame,c));
    }
   }
   a.deepEqual(p.errors,[]);a.deepEqual(info.errors,[]);
  },opts);
  a.equal(info.loops.length,cards.length);
  const assets=d.read(path.join(root,'chocolate-partial-assets.json'));
  a(!Object.keys(assets.assets).some(k=>k.startsWith('img/studio/')),'direct sheet URL');
  for(const [key,row] of Object.entries(assets.assets)){
   a(media.has(key),'unfrozen static file '+key);
   a.equal(row.sha256,sha(media.get(key)),'wrong served file '+key);
  }
  info.assetLog=sha(read(path.join(root,'chocolate-partial-assets.json')));
  info.incomplete=info.loops.filter(row=>!row.complete).map(row=>row.id);
  info.issues=info.shots.filter(s=>s.issues.length>0).map(s=>({name:s.name,issues:s.issues}));
  if(request.mode==='mounted'){
   a.deepEqual(info.incomplete,[],'not all actual cells and ordered cycles were observed');
   a.deepEqual(info.loops.map(c=>c.id).sort(),cards.map(c=>c.id).sort());
   a.equal(info.loops.filter(c=>!c.reduced&&c.full>0).length,121,'mounted walk requires a complete motion pass');
   a.deepEqual([...new Set(info.requests.map(c=>c.id))].sort(),cards.map(c=>c.id).sort());
   a(media.has('js/studio.js')&&info.adapter?.entry===assets.assets['js/studio.js']?.sha256);
   a.equal(seal(media),info.served,'unexpected media mutation');
  }
  info.completed=true;
  const index=Buffer.from(html(info,root,captured));info.index=sha(index);
  fs.writeFileSync(path.join(root,'index.html'),index,{flag:'wx',flush:true});
 }catch(e){info.completed=false;info.failure=e.stack;throw e;}
 finally{
  info.finished=new Date().toISOString();info.profileReleased=fs.readdirSync(temporary).length===0;
  d.save(path.join(root,'report.json'),info);
  console.log({root,completed:info.completed,screenshots:info.shots.length,examples:info.examples.length,
   reports:info.issues?.length,loops:info.loops.length,incomplete:info.incomplete,profileReleased:info.profileReleased});
 }
}
module.exports={plan,review,validate,snapshot,bindSource,makeReader,checkSeen,html,sizes,run,bridge,prelude};
if(require.main===module)run(plan(process.argv.slice(2))).catch(e=>{console.error(e.stack);process.exitCode=1;});


