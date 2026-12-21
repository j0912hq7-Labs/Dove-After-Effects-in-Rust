'use strict';
/* Product files are served byte-for-byte, local ?preview=1 only. Isolated Edge
   uses synthetic charts solely in marked display tests. No AE, CEP or OS changes. */
const path=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict'),os=require('node:os');
const cp=require('node:child_process'),{fixture}=require('./proof.cjs');
const summary={scope:'Dove demo host, synthetic proof charts, injected raw-view navigation guard, no AE. Device scale via viewport emulation. No system settings changed.',views:[],flows:[],resize:[],motion:[],checks:[],diagnostics:[],exceptions:[]};
const profileRoot=fs.realpathSync(os.tmpdir());let scratch='';
function edgeMetadata(){
 return ['Local State','Default/Preferences'].map(key=>{
  try{const st=fs.statSync(path.join(process.env.LOCALAPPDATA,'Microsoft/Edge/User Data',key));return [key,st.size,st.mtimeMs];}
  catch(e){if(e.code==='ENOENT')return [key,'absent'];throw e;}
 });
}
const before=edgeMetadata(),spawn=cp.spawn;
cp.spawn=function(exe,args,opts){
 a.equal(path.basename(exe).toLowerCase(),'msedge.exe');
 const folder=args.find(s=>s.startsWith('--user-data-dir=')).slice('--user-data-dir='.length);
 a.equal(fs.realpathSync(folder),folder);a.equal(path.dirname(folder),profileRoot);a.match(path.basename(folder),/^dove-studio-profile-[\w-]+$/);
 a(args.includes('--disable-sync')&&args.includes('--disable-extensions')&&args.includes('--headless=new'));
 a.equal(scratch,'');scratch=folder;
 const flags=args.slice();flags.splice(-1,0,'--disable-gpu','--disable-default-apps');
 summary.isolation={temporaryProfile:path.basename(folder),headless:true,sync:false,extensions:false,hardwareGPU:false};
 return spawn.call(cp,exe,flags,opts);
};
const master='.focus-controls [data-param=master] input.val',range='.focus-controls [data-param=master] input[type=range]';
const responsive=[[330,620,1],[420,620,1],[520,620,1],[620,620,1],[900,680,1],[620,414,1],[620,414,1.25],[620,414,1.5],[620,414,2],
 [330,414,1],[420,414,1],[520,414,1],[900,414,1],[496,331,1.25],[413,276,1.5],[310,207,2]];
function install(){
 const q=window.uxTrace={outcomes:[],input:[],scroll:[],errors:[],label:'',host:DoveDemoHost.request};
 window.DoveRawView={clear(){},keep(){},capture(){return Promise.resolve(null);}};
 const name=el=>el?.closest?.('[data-card]')?.dataset.card||el?.closest?.('[data-param]')?.dataset.param||el?.id||el?.closest?.('[data-page]')?.dataset.page||el?.className;
 for(const event of ['pointerdown','pointerup','keydown','beforeinput','input','focusin','focusout','compositionstart','compositionend']){
  document.addEventListener(event,e=>q.input.push({label:q.label,t:performance.now(),target:name(e.target),event,key:e.key,x:e.clientX,y:e.clientY,
    value:e.target.matches('input')?e.target.value:null,trusted:e.isTrusted}),true);
 }
 document.addEventListener('scroll',e=>{
  if(['page-adjust','page-library','layers'].includes(e.target.id))q.scroll.push({id:e.target.id,value:e.target.scrollTop,t:performance.now(),label:q.label});
 },true);
 window.addEventListener('error',e=>q.errors.push(String(e.message)));
 DoveDemoHost.request=function(action,payload){
  if(['read','status','selected'].includes(action))return q.host.apply(this,arguments);
  const r={label:q.label,action,at:performance.now(),target:payload?.targetId,preset:payload?.preset?.id,master:payload?.params?.master,fx:payload?.fx};
  q.outcomes.push(r);
  return q.host.apply(this,arguments).then(a=>{r.done=performance.now();r.reply=a.targetId;return a;},e=>{r.error=e.code||String(e);throw e;});
 };
}
function geometry(){
 const page=document.getElementById('page-adjust'),pr=page.getBoundingClientRect(),lib=document.getElementById('page-library'),lr=lib.getBoundingClientRect();
 const p=DovePanelInfo(),s=DoveStudioState(),dpr=devicePixelRatio,sel=document.activeElement;
 const q=k=>document.querySelector(k);
 function item(el){
  if(!el||!el.getClientRects().length)return null;
  const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,v=el.closest('#page-adjust')?pr:el.closest('#page-library')?lr:{top:0,bottom:innerHeight};
  const hit=document.elementFromPoint(x,y);
  const id=el.id||el.dataset.param||el.className;
  return {id,x:r.left,y:r.top,w:r.width,h:r.height,center:[x,y],full:r.top>=v.top-1&&r.bottom<=v.bottom+1&&r.left>=-.5&&r.right<=innerWidth+.5,
   hit:!!hit&&el.contains(hit),blocked:hit&&!el.contains(hit)?hit.id||hit.className:null,overflow:el.scrollWidth-el.clientWidth,
   label:el.getAttribute('aria-label')||el.title||el.innerText?.slice(0,60)||null};
 }
 const pic=q('#peakFrame'),rect=pic.getBoundingClientRect();
 let content=null;
 if(pic.naturalWidth&&rect.width&&rect.height){
  const ratio=Math.min(rect.width/pic.naturalWidth,rect.height/pic.naturalHeight),w=pic.naturalWidth*ratio,h=pic.naturalHeight*ratio;
  const left=rect.x+(rect.width-w)/2,top=rect.y+(rect.height-h)/2;
  const inter=Math.max(0,Math.min(pr.bottom,top+h)-Math.max(pr.top,top));
  const cover={};
  let pass=0;
  for(let y=0;y<21;y++)for(let x=0;x<15;x++){
   const el=document.elementFromPoint(left+(x+.5)*w/15,top+(y+.5)*h/21);
   if(el===pic)pass++;else {const id=el?.closest?.('button')?.id||el?.id||String(el?.className||'outside');cover[id]=(cover[id]||0)+1;}
  }
  content={w,h,left,top,viewportRatio:inter/h,hitRatio:pass/(15*21),occludedBy:cover};
 }
 const ids=['#studioAddGlow','#chip','.studio-instance','#layers','.layer-chip.is-current','.focus-controls','.screen','#live','#peakFrame',
 '#studioOriginal','#studioLoop','#proofPrev','#proofHome','#proofNext','#viewPeak','.track','.track-legend','#liveTitle','.studio-frame'];
 const controls=Object.fromEntries(ids.map(k=>[k,item(q(k))]));
 const fields=Array.from(page.querySelectorAll('.focus-controls [data-param]')).filter(e=>e.querySelector('input.val')).map(row=>({
   key:row.dataset.param,number:item(row.querySelector('input.val')),slider:item(row.querySelector('input[type=range]')),text:row.querySelector('input.val')?.value
 }));
 const cards=Array.from(lib.querySelectorAll('.studio-item:not([hidden])')).map(el=>item(el.querySelector('[data-card]'))).filter(Boolean);
 const fullCards=cards.filter(r=>r.full&&r.hit);
 return {w:innerWidth,h:innerHeight,dpr,page:p.page,master:p.params?.master,bound:p.bound,preset:s.bound?.preset,layer:p.stack?.find(l=>l.id===p.bound)?.id,
  layerCount:p.stack.length,selection:s.selection??null,frame:s.frame,editing:s.editing,controls,fields,content,
  adjust:{scroll:page.scrollTop,top:pr.top,bottom:pr.bottom,overflow:page.scrollWidth-page.clientWidth},
  library:{scroll:lib.scrollTop,overflow:lib.scrollWidth-lib.clientWidth,visible:fullCards.length,first:fullCards.slice(0,12),flash:item(q('[data-card=flash]')),search:item(q('#cardSearch'))},
  active:item(sel),activeKey:sel?.closest?.('[data-param]')?.dataset.param,activeType:sel?.type,typed:sel?.value,selectionStart:sel?.selectionStart,selectionEnd:sel?.selectionEnd,
  updates:uxTrace.outcomes.filter(r=>r.action==='update').length,errors:uxTrace.errors};
}
function reducedMedia(on){return {features:[{name:'prefers-reduced-motion',value:on?'reduce':'no-preference'}]};}
async function samples(selector,n=10){
 const el=document.querySelector(selector);if(!el)return null;
 const canv=document.createElement('canvas');canv.width=32;canv.height=20;
 const ctx=canv.getContext('2d',{willReadFrequently:true}),steps=[];
 for(let i=0;i<n;i++){
  ctx.clearRect(0,0,32,20);ctx.drawImage(el,0,0,32,20);
  const row=ctx.getImageData(0,0,32,20).data;
  let hash=0;for(let j=0;j<row.length;j++)hash=Math.imul(hash,31)+row[j]|0;
  steps.push(hash);await new Promise(r=>setTimeout(r,90));
 }
 return {selector,n,distinct:new Set(steps).size,steps,enabled:DoveStudioState().motion,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches};
}
async function execute(p){
 const {js,call,mouse,key,type,wait,click,rect,until,shot,size}=p;
 summary.browser=p.browserVersion;
 const write=()=>fs.writeFileSync(path.join(p.evidence,'reflow-progress.json'),JSON.stringify(summary,null,2)+'\n');
 const snap=()=>js('('+geometry.toString()+')()');
 const label=text=>js('uxTrace.label='+JSON.stringify(text));
 const check=(name,pass,diagnostic=false,why='')=>{
  const row={name,pass:!!pass,diagnostic,why};
  summary.checks.push(row);if(!pass&&diagnostic)summary.diagnostics.push(row);
  return !!pass;
 };
 const ready='!DoveStudioState().busy&&!DovePanelInfo().progress&&DovePanelInfo().page==="adjust"';
 const shortcut='!document.getElementById("studioAddGlow").hidden&&!document.getElementById("studioAddGlow").disabled';
 let count=0;
 async function boot(w=620,h=414,dpr=1){
  await mouse('mouseMoved',{x:4,y:4},{button:'none',buttons:0});
  if(count++)await p.reload();
  await size(w,h,dpr);
  await until('DoveStudioState().frame!==null&&!DoveStudioState().bound&&!DoveStudioState().busy');
  await wait(170);
  await js('DoveDemoHost.comp.time=5;window.dispatchEvent(new Event("focus"))');
  await wait(220);if(await js('DoveStudioState().frame!==120')){
   // Real pane-entry refresh is throttled for 700 ms. The demo has no AE observer.
   await wait(740);await js('window.dispatchEvent(new Event("focus"))');
  }
  await until('DoveStudioState().frame===120');
  if(await js('DovePanelInfo().frames0!==12')){
   await click('#frames');await js('document.activeElement.select()');await type('12');await key('Enter');await until('DovePanelInfo().frames0===12');
  }
  await js('document.getElementById("page-library").scrollTop=0;('+install.toString()+')()');await wait(80);
 }
 async function start(id){
  await boot();await click('[data-card="'+id+'"]');await until(ready+'&&DoveStudioState().bound?.preset==="'+id+'"');
  await wait(400);
 }
 async function proof(){
  await js('('+fixture.toString()+')(120,24)');await until('!document.getElementById("studioOriginal").disabled');
  a(await js('studioProofExperiment.confirm(120)'));
 }
 async function edit(){
  await click(master);await key('a',{code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
 }
 async function phase(name,fn){
  if(process.env.DOVE_REFLOW_SECTION&&!process.env.DOVE_REFLOW_SECTION.split(',').includes(name))return;
  try{await fn();}
  catch(e){summary.exceptions.push({name,error:e.stack});await shot('error-'+name).catch(()=>{});}
  finally{write();}
 }
 await phase('layout',async()=>{
  await boot();
  for(const [w,h,d]of responsive){
   await size(w,h,d);await wait(35);const g=await snap();
   const name='library-'+w+'x'+h+'-'+d*100;
   check(name+' available',g.library.overflow<=0&&g.library.search?.hit&&g.library.flash?.hit,true);
   summary.views.push({case:name,kind:'library',g});
   if(d===1&&[620,414,680].includes(h)||w===496)await shot(name);
  }
  for(const id of ['flash','bright']){
   await start(id);await proof();
   for(const orientation of ['portrait','wide']){
    for(const [w,h,d]of responsive){
     await size(w,h,d);
     await js('studioProofExperiment.install('+(orientation==='portrait')+');document.getElementById("page-adjust").scrollTop=0;');
     await wait(65);const g=await snap();
     const name=id+'-'+orientation+'-'+w+'x'+h+'-'+d*100,x=g.controls;
     const image=x['#peakFrame'],lead=x['.focus-controls'];
     const layout=w<520?lead.y+lead.h<=image.y+1:image.x+image.w<=lead.x+1;
     const hits=g.fields.every(r=>r.slider?.hit&&r.number?.hit&&r.slider.full&&r.number.full);
     const nav=['#studioOriginal','#studioLoop','#proofPrev','#proofHome','#proofNext'].every(k=>x[k]?.full&&x[k]?.hit);
     summary.views.push({case:name,kind:id,orientation,layout,hits,nav,g});
     check(name+' grid',layout&&g.adjust.overflow<=0&&g.fields.length>=3);
     check(name+' first controls',hits,true);
     check(name+' visible proof',nav&&g.content?.hitRatio>.99,true);
     if((orientation==='portrait'&&d===1&&[620,414,680].includes(h))||w===620&&h===414||w===496||w===413||w===310)await shot(name);
    }
   }
  }
 });
 await phase('atelier',async()=>{
  await boot();
  const flow=summary.atelier=[];
  for(const [w,h,d]of responsive){
   await size(w,h,d);await wait(65);
   await js('document.getElementById("page-library").scrollTop=0');
   if(h<=355){
    await click('.dove-capture-toggle');await wait(80);
    check('open capture '+w,await js('document.querySelector(".dove-capture-toggle").getAttribute("aria-expanded")==="true"&&document.querySelector(".studio-setup").offsetHeight>0'));
    await click('.dove-capture-toggle');await wait(80);
   }
   const widths=()=>js('(()=>{let e=document.querySelector("[data-card=bright]"),l=document.querySelector("#page-library");return [e.offsetWidth,l.scrollWidth-l.clientWidth,uxTrace.outcomes.length,DoveKernel.locked(),document.querySelector("#doveLargerCards").getAttribute("aria-pressed")]})()');
   const small=await widths();await click('#doveLargerCards');await wait(125);const large=await widths();
   if((w===620&&d===2)||w===330&&h===620||w===310)await shot('enlarged-'+w+'-'+h);
   await click('#doveLargerCards');await wait(125);const reset=await widths();
   flow.push({w,h,d,small,large,reset});
   check('local preview size '+[w,h,d],large[0]>small[0]&&large[1]===0&&small[1]===0&&large[2]===small[2]&&!large[3]&&large[4]==='true'&&JSON.stringify(small)===JSON.stringify(reset));
  }
  const nav=['#studioOriginal','#studioLoop','#proofPrev','#proofHome','#proofNext'];
  for(const id of ['flash','bright']){
   await start(id);await proof();
   for(const portrait of [true,false]){
    for(const [w,h,d] of responsive.filter(a=>a[1]<=355)){
     await size(w,h,d);
     await js('studioProofExperiment.install('+portrait+');document.getElementById("page-adjust").scrollTop=0;');
     await wait(100);
     const before=await snap(),q=await js('uxTrace.outcomes.length');
     await click('#studioJump');await wait(115);
     const after=await snap();
     const tag=['jump',id,portrait?'portrait':'wide',w,h].join('-');
     await shot(tag);
     const seen=nav.filter(k=>after.controls[k]?.hit&&after.controls[k]?.full);
     await click('#studioJump');await wait(90);
     const back=await snap(),writes=(await js('uxTrace.outcomes.length'))-q;
     check(tag+' controls return',before.fields[0].number.hit&&back.fields[0].number.hit&&back.fields[0].number.full&&before.bound===back.bound&&before.master===back.master&&writes===0);
     check(tag+' proof navigation',seen.length===5&&after.content?.hitRatio>.99);
     flow.push({tag,seen,writes,picture:after.content,scroll:[before.adjust.scroll,after.adjust.scroll,back.adjust.scroll]});
    }
   }
  }
 });
 await phase('draft',async()=>{
  await start('flash');await edit();await type('43.');await wait(100);
  const first=await snap();
  check('draft established',first.editing&&first.typed==='43.'&&first.master===100&&first.updates===0);
  for(const [w,h,d]of [...responsive,[620,414,1]]){
   await size(w,h,d);await wait(65);const g=await snap();
   summary.resize.push({kind:'partial',g});
   check('draft '+[w,h,d].join('-'),g.bound===first.bound&&g.frame===first.frame&&g.activeKey==='master'&&g.editing&&g.typed==='43.'&&g.selectionStart===3&&g.selectionEnd===3&&g.updates===0);
   check('focus visible '+[w,h,d].join('-'),g.active?.hit&&g.active?.full,true);
  }
  await type('126');await key('Enter');await until(ready);await wait(180);
  const end=await snap();summary.resize.push({kind:'accepted',g:end});
  check('one commit for partial draft',end.master===43.126&&end.updates===1&&!end.editing);
  await edit();await type('７６．５０１');await key('ArrowLeft',{modifiers:8});
  const selected=await snap();
  for(const [w,h,d]of [[520,620,1.5],[420,414,2],[330,620,1],[900,680,1]]){
   await size(w,h,d);const g=await snap();summary.resize.push({kind:'selection',g});
   check('caret selection '+[w,h,d].join('-'),g.typed===selected.typed&&g.selectionStart===selected.selectionStart&&g.selectionEnd===selected.selectionEnd&&g.editing&&g.updates===1);
  }
  await key('Escape');await wait(100);const after=await snap();check('cancel typed edit after resizing',after.master===43.126&&after.updates===1&&!after.editing);
  await edit();await type('39.60');await key('z',{code:'KeyZ',windowsVirtualKeyCode:90,modifiers:2});await wait(100);
  const undo=await snap();summary.resize.push({kind:'field-undo',g:undo});
  check('field undo isolated',undo.master===after.master&&undo.typed!=='39.60'&&undo.updates===after.updates,true);
  await key('Escape');
  await edit();
  const ime=text=>call('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
  await ime('８９．３０７');await size(330,620,1.5);await wait(100);
  const composing=await snap();summary.resize.push({kind:'composition',g:composing});
  check('IME visible after reflow',composing.typed==='８９．３０７'&&composing.editing&&composing.activeKey==='master'&&composing.updates===1);
  await ime('');await key('Escape');await wait(110);const final=await snap();check('IME discard after reflow',final.master===after.master&&final.updates===1);
 });
 await phase('flow',async()=>{
  for(const [w,h,d] of [[620,414,1],[330,620,1],[420,620,1],[520,620,1],[620,620,1],[900,680,1],[620,414,1.5],[496,331,1.25],[413,276,1.5]]){
   const id=[w,h,d].join('-'),actions=[],gates=[];
   try{
    await boot(w,h,d);await label('flow '+id);
    const press=async(name,selector,hold=false)=>{
     await label(name);
     const test=()=>js('('+function(sel){
      const el=document.querySelector(sel);if(!el)return null;const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
      const hit=document.elementFromPoint(x,y);return {x,y,enabled:!el.disabled,hit:el.contains(hit),coveredBy:hit?.id||hit?.className||null};
     }.toString()+')('+JSON.stringify(selector)+')');
     let prior=await test();a(prior,'no '+selector);let aligned=false;
     if(!prior.hit){
      await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center",inline:"nearest"})');await wait(70);aligned=true;
     }
     const visible=await test();
     a(visible.hit&&visible.enabled,selector+' unreachable '+JSON.stringify(visible));
     const pos={x:visible.x,y:visible.y};
     await mouse('mouseMoved',pos,{button:'none',buttons:0});
     const t=await js('performance.now()');await mouse('mousePressed',pos);
     const release=()=>mouse('mouseReleased',pos);
     actions.push({name,selector,prior,visible,aligned,t});
     if(hold)return release;await release();
    };
    async function gate(name,expr){
     await until(expr,5500);gates.push({name,when:await js('performance.now()')});
    }
    await press('flash','[data-card=flash]');await gate('flash ready',ready+'&&DoveStudioState().bound?.preset==="flash"&&'+shortcut);
    const target=await js('DovePanelInfo().bound');
    await press('glow','#studioAddGlow');await gate('two layers',ready+'&&DovePanelInfo().stack.length===2&&DovePanelInfo().fx==="glow"');
    await press('select','#layers .layer-chip:not(.is-current)');await gate('return to flash',ready+'&&DovePanelInfo().bound==='+target);
    await press('edit',master);
    const selected=await js('document.activeElement.selectionStart===0&&document.activeElement.selectionEnd===document.activeElement.value.length');
    if(!selected)await key('a',{code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
    await type('5');await key('Enter');await gate('5 accepted',ready+'&&DovePanelInfo().bound==='+target+'&&DovePanelInfo().params.master===5');
    await proof();
    const release=await press('original','#studioOriginal',true);
    try{await gate('hold frame','document.getElementById("studioFrameLabel").textContent==="原片 · 120 帧"');}finally{await release();}
    await until('document.querySelector(".studio-overlay").hidden');
    await press('loop','#studioLoop');await gate('loop ready','document.getElementById("studioFrameLabel").textContent.startsWith("循环")');
    for(const [k,f]of [['Home',120],['ArrowRight',121],['ArrowLeft',120]]){
     await key(k);await until('document.getElementById("studioFrameLabel").textContent==="逐帧 · '+f+' 帧"');
    }
    await key('Escape');await until('document.querySelector(".studio-overlay").hidden');await wait(65);
    const logs=await js('({events:uxTrace.input,commands:uxTrace.outcomes,scroll:uxTrace.scroll,errors:uxTrace.errors,proofWrites:studioProofExperiment.writes,reads:studioProofExperiment.replies.map(r=>[r.frame,r.original])})');
    const geometry=await snap();
    const pointer=logs.events.filter(e=>e.event==='pointerdown'),modes=[];
    for(const e of logs.events){
     const mode=e.event==='pointerdown'?'hand':e.event==='keydown'||e.event==='beforeinput'?'keys':null;
     if(mode&&modes.at(-1)!==mode)modes.push(mode);
    }
    const movement=pointer.reduce((n,p,i,all)=>i?n+Math.hypot(p.x-all[i-1].x,p.y-all[i-1].y):0,0);
    const correct=logs.commands.filter(x=>x.action==='update'&&x.target===target&&x.master===5).length===1&&
     logs.commands.filter(x=>x.action==='stack'&&x.fx==='glow').length===1&&logs.proofWrites.length===0&&geometry.master===5&&geometry.layerCount===2;
    check('flow '+id,correct&&pointer.length===6&&logs.errors.length===0&&pointer.every(e=>e.trusted));
    summary.flows.push({id,actions,gates,logs,movement,modes,selected,scrolls:actions.filter(x=>x.aligned).length,correct});
   }catch(e){summary.flows.push({id,error:e.message,actions,gates});check('flow '+id,false,true,e.message);await shot('blocked-'+w+'x'+h);}
   write();
  }
 });
 await phase('library',async()=>{
  await boot(420,620,1);
  await click('#cardSearch');await type('闪白');await wait(100);
  const verify=async(w,h,d)=>{
   await size(w,h,d);await wait(100);
   const q=await js('({active:document.activeElement?.id,text:document.getElementById("cardSearch").value,scroll:document.getElementById("page-library").scrollTop})');
   summary.resize.push({kind:'query',w,h,d,q});return q;
  };
  for(const u of [[330,620,1.25],[900,680,1],[620,414,2]]){
   const q=await verify(...u);check('query focus '+u.join('-'),q.text==='闪白'&&q.active==='cardSearch');
  }
  await key('ArrowDown');await wait(50);
  check('arrow to result',await js('document.activeElement.dataset.card==="flash"'));
  await key('Enter',{text:'\r'});await until(ready+'&&DoveStudioState().bound?.preset==="flash"');
  await click('[data-page="library"]');await until('DovePanelInfo().page==="library"');
  const back=await verify(620,414,1);check('query retained on return',back.text==='闪白');
  await click('#cardSearch');await key('Escape');await wait(90);
  await js('document.getElementById("page-library").scrollTop=465;');await wait(80);
  const anchor=async()=>js('('+function(){
   const l=document.getElementById('page-library'),r=l.getBoundingClientRect();
   const vis=Array.from(l.querySelectorAll('.studio-item:not([hidden]) [data-card]')).map(el=>{
    const b=el.getBoundingClientRect();
    const open=frac=>el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height*frac));
    return {id:el.dataset.card,y:b.top,h:b.height,hit:b.y>r.top&&b.y<r.bottom&&open(.5),full:b.top>=r.top&&b.bottom<=r.bottom&&open(.12)&&open(.88)};
   }).filter(x=>x.hit);
   const first=vis[0];
   return {w:innerWidth,h:innerHeight,first:first?.id,row:vis.filter(e=>e.y===first.y).map(e=>e.id),visible:vis.map(e=>e.id),full:vis.filter(e=>e.full).map(e=>e.id),scroll:l.scrollTop,active:document.activeElement?.id||document.activeElement?.dataset?.card};
  }.toString()+')()');
  const before=await anchor();a(before.first);
  await click('[data-card="'+before.first+'"]');await until(ready);
  await click('[data-page=library]');await until('DovePanelInfo().page==="library"');await wait(150);
  const after=await anchor(),reflow=[];
  for(const p of [[330,620,1],[900,680,1],[620,414,1]]){await size(...p);await wait(80);reflow.push(await anchor());}
  summary.libraryState={before,after,reflow};
  check('return scroll position',Math.abs(before.scroll-after.scroll)<5,true);
  check('return to same first card',after.first===before.first,true);
  for(const g of reflow)check('first card remains visible '+g.w,g.full.includes(before.first),true);
  await js('document.querySelector("[data-card='+before.first+']").focus({preventScroll:true})');await wait(70);
  await key('ArrowRight');await wait(90);
  const src=await anchor();summary.libraryFocus={src,reflow:[]};
  check('keyboard moves on original row',src.active!==before.first&&src.full.includes(src.active),true);
  for(const p of [[330,620,1],[420,620,1.25],[900,680,1],[520,620,1.5],[620,414,1]]){
   await size(...p);await wait(130);const v=await anchor();summary.libraryFocus.reflow.push(v);
   check('focused card remains visible '+v.w,v.active===src.active&&v.full.includes(src.active),true);
  }
  await size(330,620,1);await wait(100);
  const lastPair=await js('('+function(){
   const l=document.getElementById('page-library');l.scrollTop=l.scrollHeight;
   const cards=Array.from(l.querySelectorAll('.studio-item:not([hidden]) [data-card]')).filter(el=>el.offsetHeight);
   cards[cards.length-2].focus({preventScroll:true});
   return cards.slice(-2).map(x=>x.dataset.card);
  }.toString()+')()');
  await wait(110);await key('ArrowRight');await wait(160);
  const last=await anchor(),bottom={lastPair,last,reflow:[]};summary.libraryBottom=bottom;
  check('last card can be focused',last.active===lastPair[1]&&last.full.includes(last.active),true);
  for(const p of [[900,680,1],[620,414,2],[330,620,1]]){
   await size(...p);await wait(160);const v=await anchor();bottom.reflow.push(v);
   check('last card kept on resize '+v.w,v.active===last.active&&v.full.includes(last.active),true);
  }
  await key('ArrowLeft');await wait(120);bottom.left=await anchor();
  check('previous card retained on keyboard return',bottom.left.active===lastPair[0]&&bottom.left.full.includes(bottom.left.active),true);
  await key('ArrowRight');await wait(80);bottom.right=await anchor();
  check('last card retained on keyboard return',bottom.right.active===lastPair[1]&&bottom.right.full.includes(bottom.right.active),true);
  await click('[data-page=settings]');await until('DovePanelInfo().page==="settings"');
  await click('[data-page=library]');await until('DovePanelInfo().page==="library"');await wait(170);
  bottom.back=await anchor();check('last card retained after settings',bottom.back.full.includes(lastPair[1]),true);
 });
 await phase('motion',async()=>{
  await start('flash');
  const sw='document.getElementById("shakeSwitch")';
  if(await js('DovePanelInfo().params.shakeOn!==1')){
   await click('[data-page=library]');await until('DovePanelInfo().page==="library"');
   if(await js(sw+'.getAttribute("aria-checked")!=="true"'))await click('#shakeSwitch');
   await click('[data-card=flash]');await until(ready+'&&DovePanelInfo().params.shakeOn===1');
  }
  const sample=async(label,selector)=>{
   await rect(selector,true);await wait(100);
   const row=await js('('+samples.toString()+')('+JSON.stringify(selector)+',16)');
   summary.motion.push({label,...row});return row;
  };
  await call('Emulation.setEmulatedMedia',reducedMedia(false));
  await click('.shake-views [data-v=xy]');
  for(const sel of ['#live','.shake-ball','.shake-frame'])await sample('normal',sel);
  await call('Emulation.setEmulatedMedia',reducedMedia(true));
  for(const sel of ['#live','.shake-ball','.shake-frame'])await sample('system reduce',sel);
  await call('Emulation.setEmulatedMedia',reducedMedia(false));
  for(const sel of ['#live','.shake-frame']){const s=await sample('normal',sel);check('resume normal '+sel,s.distinct>1,true);}
  await click('[data-page=settings]');await until('DovePanelInfo().page==="settings"');
  const toggle=await js('('+function(){
   const r=Array.from(document.querySelectorAll('.setting')).find(e=>e.querySelector('.label')?.textContent==='界面动效');
   const e=r.querySelector('.switch');e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};
  }.toString()+')()');
  await mouse('mousePressed',toggle);await mouse('mouseReleased',toggle);await until('DoveStudioState().motion===false');
  await click('[data-page=adjust]');await until(ready);
  await click('.shake-views [data-v=xy]');
  for(const sel of ['#live','.shake-ball','.shake-frame'])await sample('app reduce',sel);
  for(const s of summary.motion.filter(x=>x.label!=='normal'))check('no incidental movement '+s.label+' '+s.selector,s.distinct===1,true);
  await click('[data-page=library]');await until('DovePanelInfo().page==="library"');
  const code='[data-card=flash]',pos=await rect(code);await mouse('mouseMoved',pos,{button:'none',buttons:0});
  const last=await sample('app reduce library',code+' canvas');check('no hover under panel reduce',last?.distinct===1,true);
 });
 summary.failures=summary.checks.filter(q=>!q.pass&&!q.diagnostic);
}
const home=path.resolve(process.env.DOVE_STUDIO_EVIDENCE);
a(!fs.existsSync(home),'require a fresh evidence folder');
require('./edge.cjs').run(execute).catch(e=>{summary.exception=e.stack;process.exitCode=1;}).finally(()=>{
 cp.spawn=spawn;
 summary.profileRestored=!!scratch&&!fs.existsSync(scratch);
 summary.defaultPreferencesMetadataUnchanged=JSON.stringify(edgeMetadata())===JSON.stringify(before);
 summary.sampledPreferences='Existing Local State and Default/Preferences size and last-write metadata only';
 fs.writeFileSync(path.join(home,'reflow.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({checked:summary.checks.length,profileRestored:summary.profileRestored,
  unmodifiedMetadata:summary.defaultPreferencesMetadataUnchanged,diagnostics:summary.diagnostics.length,views:summary.views.length,flows:summary.flows.length,exceptions:summary.exceptions,
  failures:summary.failures?.map(q=>q.name),exception:summary.exception}));
 if(summary.failures?.length||!summary.profileRestored||summary.exceptions.length)process.exitCode=1;
});
