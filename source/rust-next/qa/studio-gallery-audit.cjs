'use strict';
// Inspect the already-visible validation panel. No clicks, evalScript or host writes.
// Without the explicit "inspect" command the launcher never loads native-lib.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs'),ov=require('./studio-overlay.cjs');
const [width,height]=d.profile.cell;
function observe(kind,pixels,width,height){
 var frame=document.getElementById('module-camera');
 var w=kind==='camera'?frame&&frame.contentWindow:window;
 if(!w||!w.DovePanelInfo||!w.DoveStudio) return {missing:true};
 var doc=w.document,info=w.DovePanelInfo(),host=w.DoveRust&&w.DoveRust.details&&w.DoveRust.details();
 var src=Array.from(doc.scripts,function(s){return {src:s.getAttribute('src'),defer:s.defer};}).filter(function(s){return s.src&&/\/(?:studio|card-previews)\.js/.test(s.src);});
 var cards=[],count=0,canvasBytes=0,offscreen=0,covered=0;
 var attached=kind!=='camera'||(frame.clientWidth>0&&frame.clientHeight>0);
 Array.from(doc.querySelectorAll('.studio-item [data-card]')).forEach(function(button){
  var el=button.querySelector('.studio-sheet'),art=el||button,box=art.getBoundingClientRect();
  count++;
  if(el)canvasBytes+=el.width*el.height*4;
  var x1=Math.max(0,box.left),y1=Math.max(0,box.top),x2=Math.min(w.innerWidth,box.right),y2=Math.min(w.innerHeight,box.bottom);
  var shown=attached&&x2>x1&&y2>y1;
  if(shown&&!button.contains(doc.elementFromPoint((x1+x2)/2,(y1+y2)/2))){shown=false;covered++;}
  if(!shown&&el)offscreen++;
  if(!shown)return;
  var badge=button.querySelector('.studio-alpha-badge'),br=badge&&badge.getBoundingClientRect();
  var item={id:button.dataset.card,label:button.dataset.example,title:button.title,
   checker:badge&&{text:badge.textContent,inside:br.left>=box.left-.1&&br.right<=box.right+.1&&br.top>=box.top-.1&&br.bottom<=box.bottom+.1},
   width:el&&el.width,height:el&&el.height,frame:el?Number(el.dataset.frame):null};
  if(el&&pixels){
   if(el.width!==width||el.height!==height)throw Error('Unexpected poster size');
   var data=el.getContext('2d').getImageData(0,0,el.width,el.height).data,packed='';
   for(var i=0;i<data.length;i+=4){
    if(data[i+3]!==255)throw Error('Unexpected poster opacity');
    packed+=String.fromCharCode(data[i],data[i+1],data[i+2]);
   }
   item.rgb=w.btoa(packed);
  }
  cards.push(item);
 });
 var timing=w.performance.getEntriesByType('resource').filter(function(e){return /\/img\/studio\/|\/js\/card-previews\.js/.test(e.name);})
  .map(function(e){return {key:e.name.split('/').pop(),end:e.responseEnd,bytes:e.encodedBodySize,transfer:e.transferSize};});
 return {src:src,kind:kind,hidden:doc.hidden,active:attached&&info.page==='library',width:w.innerWidth,height:w.innerHeight,connected:info.connected,locked:info.locked,
  content:host&&host.content,engine:host&&host.sha,pending:host&&host.pending,
  manifest:pixels?w.DoveCardPreviews:null,entries:Object.keys(w.DoveCardPreviews||{}).length,
  count:count,canvasBytes:canvasBytes,offscreen:offscreen,covered:covered,cards:cards,timing:timing};
}
function script(kind,pixels=true){a(['library','camera'].includes(kind));return '('+observe.toString()+')('+JSON.stringify(kind)+','+Boolean(pixels)+','+width+','+height+')';}
function decode(view){
 for(const tile of view.cards||[]){
  if(tile.rgb!==undefined){
   const data=Buffer.from(tile.rgb,'base64');delete tile.rgb;a.equal(data.length,width*height*3);
   tile.hash=d.sha(data);
  }
 }
 return view;
}
function validate(view,r){
 a(!view.missing&&view.connected&&!view.locked&&!view.hidden,'no visible connected gallery');
 a(view.active&&view.cards.length,'show the requested gallery in the validation panel and let its posters settle');
 a.deepEqual(view.src,[{src:'js/card-previews.js',defer:true},{src:'js/studio.js',defer:true}]);
 a.equal(view.entries,121);a.equal(r.cards.length,121);
 const references=new Map(r.cards.map(c=>[c.id,c]));a.equal(references.size,121);
 const expected=imp.entriesFor(r.cards);
 for(const c of r.cards)Object.assign(expected[c.id],{name:c.name,captureContent:c.captureContent,captureBatch:c.tag,sourceProof:c.sha256});
 a.deepEqual(view.manifest,expected,'wrong preview index or mixed render generation');
 const seen=new Set();
 for(const tile of view.cards){
  const c=references.get(tile.id);a(c,'unregistered card '+tile.id);a(!seen.has(c.id));seen.add(c.id);
  a.equal(c.kind==='camera',view.kind==='camera');
  a.equal(tile.label,'AE 样片',c.id+' needs a real poster');a.match(tile.title,/AE 渲染样片/);
  a.equal(tile.width,width);a.equal(tile.height,height);a(Number.isInteger(tile.frame)&&tile.frame>=0&&tile.frame<12);
  a.equal(tile.hash,c.frames[tile.frame].cell,'wrong pixels for '+c.id+'@'+tile.frame);
  if(c.background==='checker'){
   a.equal(c.id,'roto-cutout');a.equal(tile.checker?.text,'透明背景');a(tile.checker.inside,'alpha badge outside poster');
  }else a(!tile.checker);
 }
 return view.cards.length;
}
function runtime(view,cfg,status){
 a(status.eligible&&!status.review&&status.applied&&status.captureMatchesProduct);
 a.equal(status.integratedContent,cfg.content);a.equal(view.content,cfg.content);a.equal(view.pending,0);
 a.equal(view.engine,cfg.installed['wasm/engine.wasm'],'render engine differs from the integrated build');
}
function folder(id,content,key,create){
 a.equal(id,'ae501');a.match(content,/^[a-f0-9]{8}$/);a.match(key,/^[a-z][a-z0-9-]{0,17}$/);
 const cfg=d.config(id),root=d.child(d.resultRoot(cfg,create),['pending','studio-gallery',content],create);
 if(create)a(!fs.existsSync(path.join(root,key)),'use a new evidence key');
 return d.child(root,[key],create);
}
function main([id,op,content,key,tag,kind,...extra]){
 a.equal(extra.length,0);
 if(op==='status'){
  a.equal(tag,undefined);a.equal(kind,undefined);
  const dir=folder(id,content,key,false),p=path.join(dir,'result.json');
  if(!fs.existsSync(p)){console.log('incomplete '+dir);return;}
  d.regular(p);const r=d.read(p);a.equal(r.content,content);
  console.log({dir,key,kind:r.view.kind,visible:r.view.cards.map(c=>c.id),sha:d.sha(fs.readFileSync(p))});return;
 }
 a.equal(op,'inspect','ae501 inspect <integrated-content> <evidence-key> <import-tag> library|camera');
 a(['library','camera'].includes(kind));a.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const {status,trace,traceHash}=ov.getImport(id,tag),cfg=d.config(id);a.equal(cfg.content,content);
 a(status.applied&&status.integratedContent===content&&status.captureMatchesProduct,'integrated assets must have been re-sealed and loaded before inspection');
 const extension=cfg.zip?'DoveRust':'DoveRustLab_'+id;
 if(cfg.zip)require('./zip-host.cjs').confirm(content,cfg.zip,'check');
 a.equal(path.basename(cfg.extension),extension);
 a.equal(path.resolve(cfg.extension),path.resolve(process.env.APPDATA,'Adobe','CEP','extensions',extension));
 const frozen=imp.sourceOf(cfg,content,imp.snapshot());a.deepEqual(frozen.diff,[]);
 const dir=folder(id,content,key,true);
 d.save(path.join(dir,'intent.json'),{content,tag,kind,traceHash,at:new Date().toISOString()});
 const h=require('./native-lib.cjs');
 return h.main(async()=>{
  const inspect=script(kind);
  const brief='(function(){var d=DoveRust.details();return {content:d.content,pending:d.pending,entries:JSON.stringify(DoveTransport.journal())};})()';
  const before=await h.js(brief);
  a.equal(before.content,content);a.equal(before.pending,0);
  const view=decode(await h.js(inspect));
  const after=await h.js(brief);a.deepEqual(after,before,'a panel request intervened');
  runtime(view,cfg,status);const visible=validate(view,trace);
  a.deepEqual(h.errors,[]);a.equal(d.config(id).content,content);a.deepEqual(imp.sourceOf(cfg,content,imp.snapshot()),frozen);
  delete view.manifest;
  d.save(path.join(dir,'result.json'),{at:new Date().toISOString(),content,tag,traceHash,view,visible,
   renderContent:status.sources[0],frozen,script:d.sha(fs.readFileSync(__filename)),journalUnchanged:true});
  console.log({dir,visible,kind,content,verified:view.cards.map(c=>c.id)});
 });
}
module.exports={script,decode,validate,runtime};
if(require.main===module)main(process.argv.slice(2));
