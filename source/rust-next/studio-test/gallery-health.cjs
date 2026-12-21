'use strict';
/* Isolated Edge, demo mode only. No CEP login, user footage, AE command, install
   or persistent browser profile. No script injection of any product assets.
   Historical reviews only ever become private in-memory HTTP fixtures. */
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const ov=require('../qa/studio-overlay.cjs'),imp=require('../qa/studio-import.cjs'),d=require('../qa/studio-assets.cjs');
const audit=require('../qa/studio-gallery-audit.cjs'),edge=require('./edge.cjs'),png=require('../Dove/js/png.js');
const [mode,widthText,tag,scan='short',...extra]=process.argv.slice(2);
a.equal(extra.length,0);a(['review','fault','baseline','fresh','integrated'].includes(mode));
a(['short','posters','loops','scroll'].includes(scan));a(['330','620'].includes(widthText));
const initialSize=widthText==='330'?[330,620]:[620,414],review=['review','fault'].includes(mode);
let active=mode!=='baseline';
const paired=process.env.DOVE_STUDIO_PAIR==='1',source=path.resolve(__dirname,'../Dove');
if(paired)a(['review','fresh'].includes(mode));
const evidence=path.resolve(process.env.DOVE_STUDIO_EVIDENCE);
a.equal(path.dirname(evidence),path.dirname(d.base));
a.match(path.basename(evidence),/^gallery-[a-z0-9-]+$/);a(!fs.existsSync(evidence),'use fresh evidence');
let proof={created:new Date().toISOString(),mode,initialSize,scan,review,privateFixture:true,
 scope:'Windows headless default isolated Edge, HTTP loopback, demo host. No CEP/AE, desktop, project or installation changes.',
 timing:'Navigation-relative ms. Cold = fresh test profile with OS cache as-is. Warm = same profile Page.reload with cache enabled. Server already holds immutable panel bytes. Not AE startup.',
 memory:'CDP heap, DOM, actual retained canvas byte counts, and isolated browser OS process totals. Totals include GPU process and IPC. Shared pages can be counted twice. No VRAM or decoded-cache capacity inferred.',
 decode:'Actual HTMLImageElement.decode calls observed only during a separate diagnostic reload after timing. CPU or GPU internal image-cache hits are not counted.',
 navigation:[],points:[],cards:[]};
function defaultProfileMetadata(){
 return ['Local State','Default/Preferences'].map(key=>{
  try{const st=fs.statSync(path.join(process.env.LOCALAPPDATA,'Microsoft/Edge/User Data',key));return [key,st.size,st.mtimeMs];}
  catch(e){if(e.code==='ENOENT')return [key,'absent'];throw e;}
 });
}
const before=defaultProfileMetadata(),tmp=fs.realpathSync(os.tmpdir());
const profiles=()=>fs.readdirSync(tmp).filter(k=>/^dove-studio-profile-/.test(k));
const previous=new Set(profiles());
const media=ov.tree(source),frozen=imp.snapshot();a.deepEqual(ov.hashes(media),frozen.files);
const original=new Map(media);
proof.panel=frozen.identity;proof.panelFiles=frozen.files;proof.runner=d.sha(fs.readFileSync(__filename));
let trace,missing=new Set(),nodeConnect=null;
if(mode!=='integrated'){
 a(!media.has('js/card-previews.js')&&!Array.from(media.keys()).some(k=>/^img\/studio\//.test(k)),'fresh panel required');
}
if(active){
 const data=ov.getImport('ae501',tag),{status}=data;trace=data.trace;
 a.equal(status.review,review);
 proof.trace=data.traceHash;proof.importTag=tag;proof.renderSources=status.sources;proof.imageBytes=status.bytes;proof.manifest=status.script;
 const root=review?d.child(status.folder,['review']):d.child(status.folder,['overlay','Dove']);
 if(mode==='integrated'){
  a(status.applied&&status.captureMatchesProduct&&status.eligible);
 }else{
  let overlay;
  if(review){
   const files=new Map();
   for(const c of trace.cards){
    const p=path.join(root,c.file);d.regular(p);const buf=fs.readFileSync(p);a.equal(d.sha(buf),c.sha256);files.set(c.file,buf);
   }
   overlay=imp.overlay(trace.cards,files);
   for(const page of ['index.html','camera.html'])overlay.set(page,imp.patchHTML(original.get(page)));
  }else{
   a(status.eligible&&status.captureMatchesProduct&&!status.applied);
   overlay=ov.tree(root);ov.plan(media,overlay,trace,d.config('ae501').content,frozen.identity);
  }
  for(const [name,value] of overlay)media.set(name,value);
 }
 a.equal(d.sha(media.get('js/card-previews.js')),trace.script);
 for(const c of trace.cards)a.equal(d.sha(media.get(c.file)),c.sha256);
 for(const page of ['index.html','camera.html']){
  const html=media.get(page);a.deepEqual(imp.patchHTML(html),html);
  a.deepEqual(imp.cleanHTML(html),imp.cleanHTML(original.get(page)));
 }
 proof.links=['index.html','camera.html'].map(name=>[name,d.sha(media.get(name))]);
 if(media.has('js/card-reader.cjs')){
  proof.node={requests:[],connectionErrors:[],adapter:d.sha(fs.readFileSync(require.resolve('../qa/studio-integrity-adapter.cjs')))};
  nodeConnect=require('../qa/studio-integrity-adapter.cjs')({media,status,trace,ready:true,key:mode==='fault'?'timeslice':'',
   faults:mode==='fault',report:proof.node});
  proof.timing+=' Node protected route includes QA CDP transfer overhead. Native card bytes are rechecked on every use, never counted as browser cache hits.';
  proof.decode='Diagnostic reload monitors both verified blob decodes and plain URL decodes. Browser cache and physical allocation are separate.';
 }
 if(mode==='fault'){
  const at=id=>trace.cards.find(c=>c.id===id).file;
  missing.add(at('bright'));
  media.set(at('flash'),Buffer.from('broken image'));
  media.set(at('rgb'),png.encode(16,16,'rgb',Buffer.alloc(16*16*3,64)));
  media.set(at('timeslice'),media.get(at('smart')));
 }
}
const crop=process.env.DOVE_STUDIO_CROP;
if(crop){
 a(review&&active&&mode!=='fault');a.equal(crop,'software');
 const file='js/studio.js',old=media.get(file).toString('utf8');
 const from="v.ctx = v.art.getContext('2d',{alpha:false});",to="v.ctx = v.art.getContext('2d',{alpha:false,willReadFrequently:true});";
 a.equal(old.split(from).length,2);
 media.set(file,Buffer.from(old.replace(from,to)));
 proof.experiment={file,crop,from,to,sha:d.sha(media.get(file))};
}
function passive(){
 performance.setResourceTimingBufferSize(4096);
 const read={observerAt:performance.now(),firstPoster:null,firstCard:null};
 Object.defineProperty(window,'__doveSight',{value:read});
 const watch=new MutationObserver(()=>{
  if(read.firstCard===null&&document.querySelector('.studio-item')){read.firstCard=performance.now();if(!window.DoveCardPreviews)watch.disconnect();}
  if(read.firstPoster===null&&document.querySelector('.studio-sheet')){
   read.firstPoster=performance.now();watch.disconnect();
  }
 });
 watch.observe(document,{subtree:true,childList:true});
}
function instrumentDecode(){
 const raw=HTMLImageElement.prototype.decode,info={count:0,open:0,peak:0,ms:0,aborted:0,hiddenStarts:0,hiddenEnds:0,paintEvents:0,hiddenPaints:0,changes:[]};
 if(!raw)throw Error('HTMLImageElement.decode missing');
 const bitmap=window.createImageBitmap;
 if(window.__testCounters&&bitmap)window.createImageBitmap=function(){
  if(!(arguments[0] instanceof Blob&&arguments[0].type==='image/png'))return bitmap.apply(this,arguments);
  info.count++;info.open++;if(document.hidden)info.hiddenStarts++;
  info.peak=Math.max(info.peak,info.open);const start=performance.now(),promise=bitmap.apply(this,arguments);
  const done=()=>{info.open--;info.ms+=performance.now()-start;if(document.hidden)info.hiddenEnds++;};
  promise.then(done,()=>{info.aborted++;done();});return promise;
 };
 HTMLImageElement.prototype.decode=function(){
  if(!/\/img\/studio\//.test(this.src))return raw.apply(this,arguments);
  info.count++;info.open++;if(document.hidden)info.hiddenStarts++;
  info.peak=Math.max(info.peak,info.open);const t=performance.now(),promise=raw.apply(this,arguments);
  const done=()=>{info.open--;info.ms+=performance.now()-t;if(document.hidden)info.hiddenEnds++;};
  promise.then(done,()=>{info.aborted++;done();});return promise;
 };
 const watch=new MutationObserver(items=>{for(const m of items)if(m.target.classList.contains('studio-sheet')){
  info.paintEvents++;if(document.hidden)info.hiddenPaints++;
 }});
 watch.observe(document,{subtree:true,attributes:true,attributeFilter:['data-frame']});
 document.addEventListener('visibilitychange',()=>info.changes.push([document.visibilityState,performance.now(),info.count,info.paintEvents]));
 Object.defineProperty(window,'__doveDecode',{value:info});
}
async function processMemory(p){
 const {processInfo}=await p.browserCall('SystemInfo.getProcessInfo');
 a(processInfo.some(q=>q.type==='browser'&&q.id===p.pid),'isolated browser process not matched');
 const valid=processInfo.filter(q=>Number.isSafeInteger(q.id)&&q.id>0);
 const ids=valid.map(q=>q.id).join(',');a.match(ids,/^[1-9]\d*(?:,[1-9]\d*)*$/);
 if(process.platform!=='win32')return {count:valid.length};
 const cmd='$rows=@(Get-Process -Id '+ids+' -ErrorAction SilentlyContinue | ForEach-Object { [PSCustomObject]@{id=$_.Id;bytes=$_.PrivateMemorySize64;ws=$_.WorkingSet64} }); ConvertTo-Json -InputObject $rows -Compress';
 const rows=JSON.parse(cp.execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{encoding:'utf8',windowsHide:true,timeout:12000}));
 const totals={count:rows.length,private:0,workingSet:0,rendererPrivate:0,rendererWS:0,byType:{}};
 for(const row of rows){
  const item=valid.find(x=>x.id===row.id);a(item);totals.private+=row.bytes;totals.workingSet+=row.ws;
  totals.byType[item.type]=(totals.byType[item.type]||0)+row.bytes;
  if(item.type==='renderer'){totals.rendererPrivate+=row.bytes;totals.rendererWS+=row.ws;}
 }
 return totals;
}
const invoke=(fn,c)=>'('+fn.toString()+')('+JSON.stringify(c.id)+','+String(c.kind==='camera')+')';
const doc=kind=>kind==='camera'?'document.getElementById("module-camera").contentDocument':'document';
function center(id,isCamera){
 const w=isCamera?document.querySelector('#module-camera').contentWindow:window;
 const input=w.document.getElementById('cardSearch');
 input.value=id;input.dispatchEvent(new w.Event('input',{bubbles:true}));
 const card=w.document.querySelector('[data-card="'+id+'"]');
 if(!card)return false;
 card.scrollIntoView({block:'center',behavior:'instant'});
 return card.clientWidth>0;
}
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


function ready(kind,wanted){
 const host=kind==='camera'?document.getElementById('module-camera')?.contentWindow:window;
 if(!host?.DovePanelInfo||!host.DovePanelInfo().connected||!host.DoveStudio)return false;
 const items=[...host.document.querySelectorAll('.studio-item [data-card]')];
 if(!items.length||!wantVisible(host,items[0]))return false;
 return !wanted||items.every(el=>!wantVisible(host,el)||!!el.querySelector('.studio-sheet'));
 function wantVisible(w,el){
  const r=el.getBoundingClientRect();
  return r.bottom>0&&r.right>0&&r.top<w.innerHeight&&r.left<w.innerWidth&&r.width>0&&r.height>0;
 }
}
function metrics(){
 const n=performance.getEntriesByType('navigation')[0],paint=performance.getEntriesByType('paint');
 const resources=performance.getEntriesByType('resource'),sheets=resources.filter(e=>e.name.includes('/img/studio/'));
 const index=resources.filter(e=>e.name.includes('/js/card-previews.js'));
 const size=rs=>({count:rs.length,transfer:rs.reduce((n,e)=>n+e.transferSize,0),encoded:rs.reduce((n,e)=>n+e.encodedBodySize,0),
  cached:rs.filter(e=>!e.transferSize&&e.encodedBodySize>0).length,lastResponse:Math.max(0,...rs.map(e=>e.responseEnd))});
 return {start:performance.timeOrigin,now:performance.now(),dom:n.domContentLoadedEventEnd,load:n.loadEventEnd,
  ...window.__doveSight,paint:paint.map(e=>[e.name,e.startTime]),all:size(resources),sheets:size(sheets),index:size(index)};
}
async function snapshot(p,stage,mode='library',system=true){
 const base=await p.js(audit.script(mode,false)),docState=await p.js(doc(mode)+'.defaultView.__doveDecode||null');
 const [dom,v8,metrics]=await Promise.all([p.call('Memory.getDOMCounters'),p.call('Runtime.getHeapUsage'),p.call('Performance.getMetrics')]);
 const point={stage,kind:mode,os:system?await processMemory(p):null,
  ...dom,...v8,perf:Object.fromEntries(metrics.metrics.filter(x=>['TaskDuration','ScriptDuration','LayoutCount','FrameDuration','RecalcStyleCount'].includes(x.name)).map(x=>[x.name,x.value])),
  counters:docState,hidden:base.hidden,cards:base.cards?.map(x=>[x.id,x.frame]),count:base.count,offscreen:base.offscreen,canvas:base.canvasBytes,
  requests:base.timing?.length,recordedTransfers:base.timing?.reduce((sum,x)=>sum+x.transfer,0)};
 proof.points.push(point);return point;
}
async function navigation(p,label){
 if(label!=='cold'){
  const start=await p.js('performance.timeOrigin');await p.call('Page.reload',{ignoreCache:false});
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
   try{if(await p.js('performance.timeOrigin!== '+start+' && window.DoveStudio && window.DovePanelInfo?.().connected'))break;}
   catch(e){if(!/context|navigat/i.test(e.message))throw e;}
   await p.wait(16);
  }
  a.notEqual(await p.js('performance.timeOrigin'),start);
 }
 await p.until('('+ready+')("library",'+(active&&mode!=='fault')+')',15000);
 const reached=await p.js('performance.now()');
 await p.wait(250);
 const view=audit.decode(await p.js(audit.script('library',scan!=='scroll')));
 const data=await p.js('('+metrics+')()');
 const state={label,reached,...data,visible:view.cards.map(c=>c.id),canvasBytes:view.canvasBytes,offscreen:view.offscreen};
 if(proof.node){
  const prior=proof.navigation.reduce((n,q)=>n+q.validated.count,0);
  const requests=proof.node.requests.slice(prior);
  state.validated={count:requests.length,bytes:requests.reduce((s,x)=>s+(x.bytes||0),0),
   failed:requests.filter(x=>!x.verified).length};
  a.equal(data.sheets.count,0,'protected path must not issue image URL requests');
  if(mode!=='fault'){a.equal(state.validated.failed,0);a(requests.length>0&&requests.length<30);}
 }
 proof.navigation.push(state);
 if(active&&mode!=='fault'){
  if(scan==='scroll')a(view.cards.length>0&&view.cards.every(x=>x.label==='AE 样片'));
  else audit.validate(view,trace);
  a.equal(data.index.count,1);a(data.firstPoster>0&&data.sheets.count<30);
 }else if(!active){
  a.equal(data.index.count,0);a.equal(data.sheets.count,0);a(view.cards.length>0&&view.cards.every(x=>x.label==='示意'));
 }
 console.log(label,'first',data.firstPoster,'ready',reached,'sheets',data.sheets.count,'cache',data.sheets.cached,'visible',state.visible.join(','));
}
async function hidden(p){
 const origin=await p.js('location.origin');
 a.equal(origin,p.origin);
 const initial=await snapshot(p,'visible');
 const {targetId}=await p.browserCall('Target.createTarget',{url:'about:blank',background:false});
 try{
  await p.browserCall('Target.activateTarget',{targetId});
  await p.wait(300);const hidden=await p.js('document.hidden');
  if(hidden){
   const before=await snapshot(p,'hidden');
   await p.wait(1050);
   const after=await snapshot(p,'hidden+1s','library',false);
   if(before.counters){
    a.equal(before.counters.count,after.counters.count);a.equal(before.counters.paintEvents,after.counters.paintEvents);
   }
   a.equal(before.requests,after.requests);
  }
  proof.background=hidden;
  await p.call('Page.setWebLifecycleState',{state:'frozen'});
  try{
   const start=Date.now();const first=await processMemory(p);await p.wait(1100);const last=await processMemory(p);
   proof.frozen={elapsed:Date.now()-start,first,last};
  }finally{await p.call('Page.setWebLifecycleState',{state:'active'});}
 }finally{
  await p.call('Page.bringToFront');
  await p.browserCall('Target.closeTarget',{targetId});
 }
 await p.until('!document.hidden',8000);await p.wait(150);
 const resumed=await snapshot(p,'resumed');
 a.equal(initial.count,resumed.count);a.equal(initial.canvas,resumed.canvas);
}
async function faults(p){
 proof.faults=[];
 for(const [id,issue] of [['bright','404'],['flash','bad signature'],['rgb','16x16'],['timeslice','right size but wrong pixels'],['smart','control']]){
  const c=trace.cards.find(c=>c.id===id);a(await p.js(invoke(center,c)),id);
  await p.wait(350);
  const view=audit.decode(await p.js(audit.script('library'))),tile=view.cards.find(x=>x.id===id);
  a(tile,id);
  const r={id,issue,tile};try{audit.validate(view,trace);r.accepted=true;}catch(e){r.accepted=false;r.reason=e.message.slice(0,160);}
  if(id==='smart')a(r.accepted,id);else a(!r.accepted,id);
  if(!['smart','timeslice'].includes(id)||(nodeConnect&&id==='timeslice')){a.equal(tile.label,'示意');a.equal(tile.frame,null);}
  proof.faults.push(r);
 }
}
async function hover(p,c){
 const pos=await p.js(invoke(pointer,c));a(pos.hit,'obscured '+c.id);
 await p.mouse('mouseMoved',pos,{button:'none',buttons:0});
 const play=await p.js(invoke(collect,c));
 a(play.wrapped,'no loop '+c.id);a.deepEqual(play.hashes,c.frames.map(f=>f.cell),c.id+' playback');
 await p.mouse('mouseMoved',{x:2,y:2},{button:'none',buttons:0});
 await p.until(doc(c.kind)+'.querySelector(\'[data-card="'+c.id+'"] .studio-sheet\').dataset.frame==="'+((c.cover??(c.peak-c.first)))+'"');
 return {frames:play.index,ms:play.ms};
}
async function traverse(p){
 const start=Date.now();let camera=false;
 for(const c of trace.cards.slice().sort((a,b)=>(a.kind==='camera')-(b.kind==='camera'))){
  if(!camera&&c.kind==='camera'){
   await snapshot(p,'after-library');await p.click('[data-page="camera"]');camera=true;
   await p.until('('+ready+')("camera",true)',15000);
   await p.wait(240);
   await snapshot(p,'camera-visible','camera');await snapshot(p,'inactive-library','library',false);
   await p.shot('camera');
  }
  const kind=camera?'camera':'library';
  a(await p.js(invoke(center,c)),c.id);
  await p.until(doc(kind)+'.querySelector(\'[data-card="'+c.id+'"] .studio-sheet\')?.dataset.frame==="'+((c.cover??(c.peak-c.first)))+'"');
  const view=audit.decode(await p.js(audit.script(kind)));
  audit.validate(view,trace);
  const tile=view.cards.find(x=>x.id===c.id);a(tile,'missing '+c.id);a.equal(tile.frame,(c.cover??(c.peak-c.first)));
  const item={id:c.id,frame:tile.frame,hash:tile.hash,checker:tile.checker,retained:view.canvasBytes};
  if(c.id==='roto-cutout')await p.shot('cutout');
  if(scan==='loops'||['bright','flash','roto-cutout',trace.cards.at(-1).id].includes(c.id))item.play=await hover(p,c);
  proof.cards.push(item);
  if(proof.cards.length%32===0)await snapshot(p,'scan-'+proof.cards.length,kind);
 }
 a.equal(proof.cards.length,121);
 proof.scanTime=Date.now()-start;
 await snapshot(p,'after-camera','camera');
 await p.click('[data-page="library"]');await p.wait(550);
 await snapshot(p,'inactive-camera','camera',false);await snapshot(p,'return');
 await p.wait(3600);await snapshot(p,'settled');
}



async function scrollOnly(p,report){
 report.scroll=[];
 await p.mouse('mouseMoved',{x:2,y:2},{button:'none',buttons:0});
 async function browse(kind,direction){
  const docExpr=doc(kind),target=docExpr+'.getElementById("page-library")';
  const {max,step}=await p.js('(()=>{const e='+target+';return {max:e.scrollHeight-e.clientHeight,step:Math.floor(e.clientHeight*.54)}})()');
  a(max>0&&step>5);
  const cursors=[];for(let t=0;t<max;t+=step)cursors.push(t);cursors.push(max);
  const seen=new Set(),evicted=new Set(),stats=[];
  for(const cursor of direction>0?cursors:cursors.reverse()){
   await p.js(target+'.scrollTop='+cursor);
   await p.wait(130);
   const v=await p.js(audit.script(kind,false));
   for(const tile of v.cards){
    seen.add(tile.id);if(active&&tile.label!=='AE 样片')evicted.add(tile.id);
   }
   const decode=await p.js(docExpr+'.defaultView.__doveDecode?.count || 0');
   stats.push([cursor,v.cards.length,v.canvasBytes,v.offscreen,decode]);
  }
  report.scroll.push({kind,direction,seen:seen.size,unready:[...evicted],stats});
 }
 await browse('library',1);await snapshot(p,'scroll-end');
 await browse('library',-1);await snapshot(p,'scroll-return');
 await p.click('[data-page="camera"]');await p.until('('+ready+')("camera",'+active+')',15000);await p.wait(250);
 await snapshot(p,'inactive-library','library',false);await snapshot(p,'camera-visible','camera');
 await browse('camera',1);await snapshot(p,'camera-end','camera');
 await p.click('[data-page="library"]');await p.wait(450);
 await snapshot(p,'inactive-camera','camera',false);await snapshot(p,'return');
 await p.wait(3600);await snapshot(p,'settled');
}

async function pairedBaseline(){
 const target=proof;
 proof={created:new Date().toISOString(),panel:frozen.identity,navigation:[],points:[],cards:[],mode:'paired-baseline'};
 active=false;
 try{
  await edge.run(async p=>{
   proof.browser=p.browserVersion;
   await navigation(p,'cold');await p.shot('baseline');
   await snapshot(p,'cold');await navigation(p,'warm1');await navigation(p,'warm2');
   await snapshot(p,'warm2');await navigation(p,'diagnostic-baseline');await hidden(p);
   if(scan==='scroll')await scrollOnly(p,proof);else await baselineTraversal(p);
  },{kind:'same source, before adding sheets',media:original,cacheStatic:true,initialSize,
   async beforeNavigate(p){
    await p.call('Performance.enable');
    await p.call('Page.addScriptToEvaluateOnNewDocument',{source:'('+passive+')()'});
   }});
  proof.finished=new Date().toISOString();proof.completed=true;
  const assetPath=path.join(evidence,'gallery-health-assets.json');
  const logs=d.read(assetPath);
  d.save(path.join(evidence,'baseline-assets.json'),logs);
 }finally{target.paired=proof;proof=target;active=true;}
}
async function baselineTraversal(p){
 if(scan==='short')return;
 let camera=false;
 for(const c of trace.cards.slice().sort((a,b)=>(a.kind==='camera')-(b.kind==='camera'))){
  if(!camera&&c.kind==='camera'){
   await snapshot(p,'after-library');await p.click('[data-page="camera"]');camera=true;
   await p.until('('+ready+')("camera",false)',15000);await p.wait(240);
   await snapshot(p,'camera-visible','camera');
  }
  a(await p.js(invoke(center,c)),c.id);await p.wait(40);
  const view=await p.js(audit.script(camera?'camera':'library',false));
  const tile=view.cards.find(x=>x.id===c.id);a(tile,c.id+' baseline visibility');a.equal(tile.label,'示意');
  proof.cards.push(tile.id);
 }
 a.equal(proof.cards.length,121);await snapshot(p,'after-camera','camera');
 await p.click('[data-page="library"]');await p.wait(550);await snapshot(p,'return');
 await p.wait(3600);await snapshot(p,'settled');
}
async function run(){
 try{
  if(paired)await pairedBaseline();
  await edge.run(async p=>{
   proof.browser=p.browserVersion;
   await navigation(p,'cold');
   await p.shot('library');
   if(mode==='fault'){await faults(p);return;}
   await snapshot(p,'cold');
   await navigation(p,'warm1');await navigation(p,'warm2');
   await snapshot(p,'warm2');
   if(active&&scan!=='scroll'){
    // Keep diagnostics out of both navigation samples.
    await p.call('Page.addScriptToEvaluateOnNewDocument',{source:'('+instrumentDecode+')()'});
    await navigation(p,'decode-counter');
    const view=await p.js(audit.script('library',false));
    const c=trace.cards.find(x=>x.id===view.cards[0].id);
    const pos=await p.js(invoke(pointer,c));
    if(pos.hit){await p.mouse('mouseMoved',pos,{button:'none',buttons:0});await p.wait(480);}
   }
   if(active&&scan==='scroll'){
    await p.call('Page.addScriptToEvaluateOnNewDocument',{source:'('+instrumentDecode+')()'});
    await navigation(p,'decode-counter');
   }
   await hidden(p);
   await p.mouse('mouseMoved',{x:2,y:2},{button:'none',buttons:0});
   if(active&&scan==='scroll')await scrollOnly(p,proof);
   else if(active&&scan!=='short')await traverse(p);
   const counters=proof.points.filter(pt=>pt.counters).map(x=>x.counters);
   if(active){a(counters.length>0);a(counters.every(x=>x.peak<=2&&x.hiddenStarts===0));}
  },{kind:review?'HISTORICAL REVIEW ONLY '+mode:mode,media,missing,cacheStatic:true,initialSize,
   async beforeNavigate(p){
    if(nodeConnect)await nodeConnect(p);
    await p.call('Performance.enable');
    await p.call('Page.addScriptToEvaluateOnNewDocument',{source:'('+passive+')()'});
   }});
  if(proof.node)a.deepEqual(proof.node.connectionErrors,[]);
  proof.completed=true;
 }catch(e){proof.completed=false;proof.error=e.stack;throw e;}
 finally{
  proof.finished=new Date().toISOString();
  proof.profileMetadataUnchanged=JSON.stringify(before)===JSON.stringify(defaultProfileMetadata());
  proof.tempProfilesLeft=profiles().filter(k=>!previous.has(k)).length;
  proof.currentPanelAtEnd=imp.snapshot().identity;
  fs.mkdirSync(evidence,{recursive:true});
  d.save(path.join(evidence,'measure.json'),proof);
  console.log('completed',proof.completed,'visible checks',proof.cards.length,'background',proof.background,'profile',proof.profileMetadataUnchanged,'left',proof.tempProfilesLeft);
 }
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
