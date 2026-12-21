/* Browser fixture. The only transport is the local preview host, with
   synthetic profile/identity responses and the JSX adapter's real control
   definitions. It does not launch After Effects or operate user projects.
   Run: node studio-test/inspector.cjs */
'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const master='.focus-controls [data-param="master"]',box=master+' input.val',slider=master+' input[type=range]';
function instrument(){
 const before=DoveDemoHost.request;
 window.ix={calls:[],events:[],edits:[],errors:[],phase:'initial',profile:null};
 const actual=DoveStudioState;
 window.DoveStudioState=()=>{
   const s={...actual(),displayProfile:ix.profile};
   if(ix.stale==='uid')s.bound={...s.bound,uid:'demo-other-owner'};
   if(ix.stale==='project')s.projectKey='demo-other-project';
   return s;
 };
 DoveDemoHost.request=function(action,payload){
   if(['update','sample'].includes(action))ix.calls.push({action,params:payload.params,target:payload.targetId,t:performance.now(),phase:ix.phase,editing:DoveStudioState().editing});
   return before.apply(this,arguments);
 };
 window.addEventListener('pointerup',e=>ix.events.push({type:e.type,x:e.clientX,phase:ix.phase,t:performance.now()}),true);
 for(const type of ['mousedown','mouseup','change','input','dblclick','dove-cancel','compositionstart','compositionend','keydown','blur','focus']){
   document.addEventListener(type,e=>{
     const row=e.target?.closest?.('.row');if(!row||!row.dataset.param)return;
     const log={type,key:row.dataset.param,value:e.target.value,k:e.key,x:e.clientX,phase:ix.phase,trusted:e.isTrusted,composing:e.isComposing,code:e.keyCode,t:performance.now()};
     ix.events.push(log);
     if(type==='input'&&row.dataset.param==='master'&&e.target.type==='range'&&ix.phase==='tap single'){
       const f=row.querySelector('input.val');
       window.addEventListener('input',function(){log.delta=performance.now()-log.t;log.field=f.value;log.model=DovePanelInfo().params.master;},{once:true});
       requestAnimationFrame(()=>{log.raf=performance.now()-log.t;log.visible=f.value;});
     }
   },true);
 }
 ix.snap=()=>{
   const q=DovePanelInfo(),s=DoveStudioState();
   return {value:q.params.master,flash:q.params.flash,frame:s.frame,busy:s.busy,editing:s.editing,phase:ix.phase,n:ix.calls.length,
     tab:document.activeElement.closest('.row')?.dataset.param,user:document.activeElement.value,err:errorBar.hidden?'':errorText.textContent};
 };
}
require('./edge.cjs').run(async p=>{
 const {js,click,key,call,rect,mouse,until,wait,size,shot,type}=p;
 const out={browser:p.browserVersion,checks:[],failures:[],scope:'Isolated preview host; synthetic display profiles, identity changes and timing metadata. No After Effects or OS input method.'};
 const idle='!DoveStudioState().busy&&!DovePanelInfo().progress';
 const settle=async()=>{await wait(155);await until(idle);};
 const snap=()=>js('ix.snap()');
 const phase=name=>js('ix.phase='+JSON.stringify(name));
 const check=async(name,test)=>{
   const s=await snap(),ok=test(s);out.checks.push({name,s,ok});
   if(!ok)out.failures.push({name,s});return s;
 };
 const move=(pt,modifiers=0)=>mouse('mouseMoved',pt,{button:'none',buttons:0,modifiers});
 const all=()=>key('a',{modifiers:2,code:'KeyA',windowsVirtualKeyCode:65});
 const field=async value=>{await click(box);await all();await type(String(value));await key('Enter');await settle();};
 const thumb=async()=>{
   const r=await rect(slider),ratio=await js('(()=>{const e=document.querySelector('+JSON.stringify(slider)+');return (Number(e.value)-Number(e.min))/(Number(e.max)-Number(e.min));})()');
   return {...r,x:r.x+(r.w-12)*(ratio-.5),center:r.x};
 };
 const save=async()=>{if(!out.log)out.log=await js('window.ix');fs.writeFileSync(path.join(p.evidence,'inspector.json'),JSON.stringify(out,null,2)+'\n');};
 async function startFlash(){
 await size(620,414);
 await js('('+instrument.toString()+')()');
 await click('[data-card=flash]');
 await until('DovePanelInfo().bound&&'+idle);
 if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
 await until('document.querySelector(".focus-controls [data-param=master] input.val")');
 await settle();
 }
 try{
 await startFlash();


 for(const [width,height,value] of [[620,414,137],[330,660,1],[420,560,99],[520,580,111],[900,730,17]]){
  await size(width,height);await phase('set '+value);await field(value);
  for(const [kind,mod,offset] of [['native',0,0],['off-centre',0,4],['fine',8,0],['cancel',0,1]]){
   await phase(kind+' '+width);
   const before=await snap(),r=await thumb(),pt={x:r.x+offset,y:r.y};
   const dest={x:pt.x+(value>100?-36:45),y:r.y};
   await move(pt,mod);await mouse('mousePressed',pt,{modifiers:mod});await mouse('mouseMoved',dest,{modifiers:mod});
   if(kind==='cancel')await key('Escape');
   await mouse('mouseMoved',pt,{modifiers:mod});
   if(kind!=='cancel')await check('pinned '+kind+' '+width,s=>s.value===before.value&&s.n===before.n);
   await mouse('mouseReleased',pt,{modifiers:mod});
   await settle();const after=await check(kind+' '+width,s=>!s.editing&&s.n===before.n&&s.value===before.value);
   if(after.value!==value){await phase('recover '+value);await field(value);}
  }
 }
 await size(620,414);
 for(const [name,f] of [['thumb',0],['rail',-.28]]){
   await phase('pre double '+name);await field(137);
   await phase('double '+name);
   const r=await thumb(),pt={x:f?r.center+r.w*f:r.x,y:r.y},before=await snap();
   await move(pt);
   for(const clickCount of [1,2]){
     await mouse('mousePressed',pt,{clickCount});await mouse('mouseReleased',pt,{clickCount});
     await wait(60);
   }
   await wait(260);await settle();
   await check('double '+name,s=>s.value===100&&s.n===before.n+1&&!s.editing);
 }


 await size(620,414);
 await phase('tap pre');await field(137);
 for(const mode of ['single','escape','blur','lose-focus','stale-uid','stale-project','switch']){
  await phase('tap '+mode);
  const before=await snap(),r=await thumb(),pt={x:r.center-r.w*(before.value>80?.28:-.29),y:r.y};
  await move(pt);await mouse('mousePressed',pt);await mouse('mouseReleased',pt);
  const first=await snap();
  await check('tap '+mode+' immediate',s=>s.editing&&s.value!==before.value&&s.n===before.n);
  if(mode==='single'){
   await wait(80);
   await check('tap single held',s=>s.editing&&s.n===before.n&&s.value===first.value);
  }else if(mode==='escape')await key('Escape');
  else if(mode==='blur')await js("window.dispatchEvent(new Event('blur'))");
  else if(mode==='lose-focus')await js('document.activeElement.blur()');
  else if(mode.startsWith('stale-'))await js('ix.stale='+JSON.stringify(mode.slice(6)));
  else if(mode==='switch')await click('[data-page=library]');
  await wait(250);
  await js("ix.stale=''");
  await settle();
  if(mode==='single'){
   const timing=await js(`(()=>{const i=ix.events.find(v=>v.phase===ix.phase&&v.type==='input'),u=ix.events.find(v=>v.phase===ix.phase&&v.type==='pointerup'),c=ix.calls.find(v=>v.phase===ix.phase);return {input:i,afterRelease:c&&u?c.t-u.t:null};})()`);
   out.timing=timing;
   await check('single track timing',s=>timing.input.delta<50&&timing.input.raf<50&&parseFloat(timing.input.field)===s.value&&timing.input.model===s.value&&timing.input.visible===timing.input.field);
   await check('single track write',s=>timing.afterRelease>=200&&timing.afterRelease<=250&&!s.editing&&s.value===first.value&&s.n===before.n+1);
  }else{
   await check('tap '+mode+' abort',s=>!s.editing&&s.value===before.value&&s.n===before.n);
   if(mode==='switch'){
    await click('[data-card=bright]');await settle();
    await check('new card after tap',s=>s.n===before.n&&!s.editing);
    if(await js('DovePanelInfo().page!=="library"'))await click('[data-page=library]');
    await click('[data-card=flash]');await settle();
    if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
    await settle();
   }
  }
 }
 await phase('drag pre');await field(132);
 for(const mode of ['stale-uid','stale-project','blur','control-blur','cancel']){
   const r=await thumb(),pt={x:r.x+4,y:r.y},dest={x:r.x-48,y:r.y},before=await snap();
   await phase('drag '+mode);await move(pt);await mouse('mousePressed',pt);await mouse('mouseMoved',dest);
   await check('drag '+mode+' immediate',s=>s.value!==before.value&&s.editing&&s.n===before.n);
   if(mode.startsWith('stale-'))await js('ix.stale='+JSON.stringify(mode.slice(6)));
   else if(mode==='blur')await js("window.dispatchEvent(new Event('blur'))");
   else if(mode==='control-blur')await js('document.activeElement.blur()');
   else await js("document.activeElement.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,isPrimary:true,pointerId:1}))");
   await mouse('mouseReleased',dest);await js("ix.stale=''");
   await settle();
   await check('drag '+mode+' abort',s=>!s.editing&&s.value===before.value&&s.n===before.n);
 }


 await phase('field pre');await field(117);
 for(const [text,accept,expected] of [['１２３',true,123],['１２．５',true,12.5],['12x',true,null],['99999',true,null],['-',false,null],['５２',false,null]]){
    const before=await snap();await phase('field '+text);
    await click(box);await all();
    await call('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
    await key('Enter',{windowsVirtualKeyCode:229});
    await check('IME candidate '+text,s=>s.n===before.n&&s.tab==='master'&&s.editing&&s.value===before.value);
    await type(text);
    await key(accept?'Enter':'Escape');await settle();
    const changed=expected!==null&&expected!==before.value;
    await check('IME '+text,s=>!s.editing&&s.value===(expected??before.value)&&s.n===before.n+Number(changed));
 }

 await phase('IME post-candidate');
 const old=await snap();
 await click(box);await all();await type('６１');
 for(const k of ['Enter','Escape','ArrowUp']){
   await key(k,{windowsVirtualKeyCode:229});
   await check('229 '+k,s=>s.tab==='master'&&s.user==='６１'&&s.editing&&s.n===old.n);
 }
 await key('Escape');await settle();
 await check('229 then cancel',s=>s.value===old.value&&!s.editing&&s.n===old.n);
 await phase('number keyboard');await click(box);await all();await type('３６');await key('ArrowUp',{modifiers:8});
 await check('one step on field',s=>s.user==='36.001'&&s.editing&&s.n===old.n);
 await key('Enter');await settle();
 await check('one field commit',s=>s.value===36.001&&!s.editing&&s.n===old.n+1);
 await phase('range keyboard');
 await js('document.querySelector('+JSON.stringify(slider)+').focus()');
 const ranged=await snap();await key('ArrowRight');await settle();
 await check('range arrow commit',s=>s.value===36.002&&s.tab==='master'&&!s.editing&&s.n===ranged.n+1);


 // Test old embedded Chromium event ordering on the same isolated demo.
 // Remove only pointer events. Mouse and native range behaviour stay real.
 await phase('legacy');
 await js(`ix.mouseOnly=e=>e.stopImmediatePropagation();
   for(const n of ['pointerdown','pointermove','pointerup','pointercancel'])window.addEventListener(n,ix.mouseOnly,true);
   ix.early=e=>e.target.matches('input[type=range]')&&e.target.dispatchEvent(new Event('change',{bubbles:true}));
   document.addEventListener('input',ix.early,false);`);
 for(const mode of ['tap','return','track-return','release','cancel','blur','stale']){
   await phase('mouse-only '+mode);
   const before=await snap(),r=await thumb(),down={x:mode==='tap'||mode==='track-return'?r.center+(before.value>100?-.18:.15)*r.w:r.x-3,y:r.y};
   const other={x:r.x+(before.value>100?-29:35),y:r.y};
   await move(down);await mouse('mousePressed',down);
   if(mode!=='tap')await mouse('mouseMoved',other);
   const intermediate=await check('mouse-only held '+mode,s=>s.value!==before.value&&s.editing&&s.n===before.n);
   if((mode==='return'||mode==='track-return')){
     await mouse('mouseMoved',down);
     await check('mouse-only pinned',s=>s.value===before.value&&s.editing&&s.n===before.n);
   }
   if(mode==='cancel')await key('Escape');
   if(mode==='blur')await js("window.dispatchEvent(new Event('blur'))");
   if(mode==='stale')await js('ix.stale="project"');
   await mouse('mouseReleased',mode==='tap'||(mode==='return'||mode==='track-return')?down:other);
   await js("ix.stale=''");
   if(mode==='tap')await wait(240);
   await settle();
   const commit=mode==='tap'||mode==='release';
   await check('mouse-only finished '+mode,s=>!s.editing&&s.value===(commit?intermediate.value:before.value)&&s.n===before.n+Number(commit));
 }
 await js(`for(const n of ['pointerdown','pointermove','pointerup','pointercancel'])window.removeEventListener(n,ix.mouseOnly,true);
   document.removeEventListener('input',ix.early,false);`);


 // A partial numeric draft and selection stay with their real editor
 // as it moves from side-by-side to narrow stacked layout and back.
 await phase('resize draft');
 await size(620,414);
 const priorDraft=await snap(),owner=await js('DoveStudioState().bound.targetId');
 await click(box);await all();await type('１２．');
 await key('Home');await key('ArrowRight');
 const caret=await js('[document.activeElement.selectionStart,document.activeElement.selectionEnd]');
 out.focus=[];
 for(const [w,h,dpr] of [[420,535,1],[620,414,1],[290,500,1],[520,414,1],[900,740,1],[620,414,1.25]]){
   await size(w,h,dpr);await wait(85);
   const details=await js(`(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),b=document.querySelector('#page-adjust').getBoundingClientRect();
      return {caret:[e.selectionStart,e.selectionEnd],visible:r.top>=b.top&&r.bottom<=b.bottom,id:DoveStudioState().bound.targetId};
    })()`);
   out.focus.push({w,h,dpr,...details});
   await check('numeric draft on resize '+w+' '+dpr,s=>s.n===priorDraft.n&&s.editing&&s.user==='１２．'&&s.value===priorDraft.value&&s.tab==='master'&&
     details.id===owner&&String(caret)===String(details.caret)&&details.visible);
 }
 await key('Escape');await settle();
 await check('cancel draft after resize',s=>!s.editing&&s.n===priorDraft.n&&s.value===priorDraft.value);


 // A fresh demo session gives the layering test a deterministic depth.
 out.inputLog=await js('ix');
 await p.reload();
 await startFlash();


 const colorRow='[data-color-check]',picker=colorRow+' .swatch',sample=colorRow+' button.ghost',hint=colorRow+' .studio-color-note';
 await phase('HDR note');
 const hasSwatch=await js(`(()=>{const b=document.querySelector('.swatches button.ghost');if(!b)return false;
 const row=b.closest('.swatches');row.setAttribute('data-color-check','');return true;})()`);
 if(!hasSwatch)throw Error('demo flash missing sample control');
 const folded=await js('document.querySelector("[data-color-check]").closest(".group").querySelector(".studio-disclosure")?.getAttribute("aria-expanded")==="false"');
 if(folded)await js('document.querySelector("[data-color-check]").closest(".group").querySelector(".studio-disclosure").click()');
 const prior=await snap();out.colors=[];
 for(const [profile,expect] of [
   [{bpc:8,space:''},''],[{bpc:16,space:'None'},''],[{bpc:16,space:'Apple RGB'},'管理'],
   [{bpc:16,space:'',engine:'OCIO'},'管理'],[{bpc:32,space:'无'},'超白'],[{bpc:32},'未知'],
   [{bpc:32,space:'sRGB',linear:true},'管理']
 ]){
   await js('ix.profile='+JSON.stringify(profile)+';DoveStudio.refresh()');
   await wait(60);
   const warning=await js(`(()=>{const q=document.querySelector('[data-color-check]'),n=q.querySelector('.studio-color-note');return {text:n.textContent,hidden:n.hidden,aria:[...q.querySelectorAll('button')].map(e=>e.getAttribute('aria-describedby')||''),id:n.id,sw:q.querySelector('.swatch').getAttribute('aria-label')};})()`);
   out.colors.push({profile,warning});
   await check('read-only '+JSON.stringify(profile),s=>s.n===prior.n&&warning.hidden===!expect&&warning.text.includes(expect)&&warning.sw.startsWith('选择')&&
      (profile.bpc!==32||warning.text.includes('0–1'))&&warning.aria.every(id=>id.includes(warning.id)===!!expect));
 }
 for(const [w,h] of [[620,414],[330,520],[420,660]]){
   await size(w,h);await js("document.querySelector('[data-color-check]').scrollIntoView({block:'center'})");await wait(60);
   const q=await js(`(()=>{const row=document.querySelector('[data-color-check]'),r=row.getBoundingClientRect(),p=document.querySelector('#page-adjust'),v=p.getBoundingClientRect();return {overflow:p.scrollWidth-p.clientWidth,row:r.toJSON(),visible:r.top>=v.top&&r.bottom<=v.bottom};})()`);
   await check('HDR note visible '+w,()=>q.overflow===0&&q.visible);
   await shot('inspector-HDR-'+w);
 }
 await size(620,414);await phase('sample once');
 await click(sample);await wait(350);await settle();
 const ops=await js('ix.calls.filter(v=>v.phase===ix.phase).map(v=>v.action)');
 out.sample=ops;
 // Loading an old layer emits no creation receipt. Let the preceding
 // sample confirmation expire instead of treating it as a new card.
 await until('!document.querySelector("#toast.is-on")',8000);
 await check('sample once through original button',s=>ops.join(',')==='sample,update'&&s.n===prior.n+2);
 await js("ix.profile=null;DoveStudio.refresh()");


 await size(620,414);
 await js('DoveDemoHost.comp.time=5;window.dispatchEvent(new Event("focus"))');
 await until('DoveStudioState().frame===120');
 const views=out.views=[];
 const adapter=require('./catalog-tables.cjs').registry().DoveAdapter;
 const base=adapter.definitions().types.timeslice.defaults;
 const recipes={};
 for(const key of ['legacy','normal','subject']){
   const ad={type:'timeslice',params:{...base},picture:key==='subject'?'sequence':'held'};
   if(key!=='legacy'){ad.bandVersion=1;ad.params.bandPace=0;}
   if(key==='subject'){ad.bandMask=true;ad.params.bandProtect=85;}
   recipes[key]=adapter.info({adapter:ad});
 }
 out.recipes=recipes;
 function adapters(recipes){
   const send=DoveDemoHost.request;
   DoveDemoHost.request=async function(action,q){
     const res=await send.apply(this,arguments);
     function addData(r){
       if(r?.mode!=='bridge'||r.preset!=='timeslice')return;
       ix.recipeById=ix.recipeById||{};
       const ad=ix.recipeById[r.targetId]||(ix.recipeById[r.targetId]=recipes[ix.variant]);if(!ad)return;
       r.adapter=ad;
       r.params={...r.params,...ad.params};
       r.picture=ad.picture;r.dataState=ix.variant==='subject'?'ready':'';
     }
     addData(res);addData(res?.data);addData(res?.data?.data);
     return res;
   };
 }
 await js('('+adapters.toString()+')('+JSON.stringify(recipes)+')');
 const metric=()=>{const page=document.querySelector('#page-adjust'),r=page.getBoundingClientRect();
   function item(el){
     if(!el||el.hidden||!el.getClientRects().length)return null;
     const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
     const hit=el.contains(document.elementFromPoint(x,y));
     return {x:b.left,y:b.top,w:b.width,h:b.height,hit,inView:b.top>=r.top-1&&b.bottom<=r.bottom+1,overflow:el.scrollWidth-el.clientWidth};
   }
   const q=sel=>item(page.querySelector(sel)),toast=document.querySelector('.stage>.toast.is-on');
   const body=document.querySelector('.focus-controls');
   const fields=[...body.querySelectorAll('.row[data-param]')].map(row=>({key:row.dataset.param,unit:row.dataset.unit,caption:row.querySelector('input.val').value,aria:row.querySelector('input.val').getAttribute('aria-description'),
     field:item(row.querySelector('input.val')),slider:item(row.querySelector('input[type=range]'))}));
   return {preset:DoveStudioState().bound.preset,overflow:page.scrollWidth-page.clientWidth,scroll:page.scrollTop,top:r.top,bottom:r.bottom,
    fields,range:q('.track'),legend:q('.track-legend'),stage:q('.screen'),locate:q('.studio-locate'),
    toast:item(toast),message:toast?.textContent,receipt:item(document.querySelector('.studio-receipt')),summary:document.querySelector('.studio-receipt')?.textContent,
    source:item(document.querySelector('#chip')),target:item(document.querySelector('.studio-instance')),layer:q('#layers'),aperture:item(body),page:DovePanelInfo().page};
 };
 for(const kind of ['pip','timeslice-normal','flash','timeslice-legacy','bright','timeslice-subject']){
   const [card,variant]=kind.split('-');await js('ix.variant='+JSON.stringify(variant||''));
   await size(620,414);await phase('layout '+card);
   if(await js('DovePanelInfo().page!=="library"'))await click('[data-page=library]');
   if(card==='pip')await require('./legacy-window.cjs')(p);else await click('[data-card='+card+']');
   await until('DoveStudioState().bound?.preset==='+JSON.stringify(card)+'&&'+idle);
   if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
   await settle();await js("document.querySelector('#page-adjust').scrollTop=0");
   for(const [w,h,dpr] of [[620,414,1],[620,414,1.25],[520,414,1],[420,550,1],[330,520,1],[320,500,1],[290,500,1],[900,740,1]]){
     await size(w,h,dpr);await wait(80);
     const v=await js('('+metric.toString()+')()');views.push({card:kind,w,h,dpr,v});
     const keys=v.fields.map(x=>x.key).join(',');
     const expected=variant==='normal'?'master,frames,bandPace,count':variant==='subject'?'master,frames,bandPace,bandProtect,count':'master,frames,count';
     const hit=v.fields.every(x=>x.slider.inView&&x.slider.hit&&x.field.inView&&x.field.hit);
     await check('inspector controls '+kind+' '+w+'x'+h+' '+dpr,()=>v.preset===card&&v.overflow===0&&hit&&
      (w<520||v.legend?.inView)&&
      (!v.message||v.toast.w<=1&&v.receipt?.w>0&&v.receipt?.overflow===0&&v.target?.overflow===0&&v.source?.w>=60)&&
      (card!=='pip'||v.locate?.hit&&keys==='master,winSize,winHold,winZoom,softness')&&
      (card!=='timeslice'||keys===expected)&&
      (variant!=='subject'||v.fields.find(f=>f.key==='bandProtect')?.unit==='%'&&v.fields.find(f=>f.key==='bandPace')?.aria.includes('负值舒展')));
     if(w===620&&dpr===1||w===330||w===520&&variant==='subject')await shot('inspector-'+kind+'-'+w);
   }
 }


 await phase('layer stack');await size(520,414);
 for(const card of ['bright','flash','pip','flash','bright','pip']){
   if(await js('DovePanelInfo().page!=="library"'))await click('[data-page=library]');
   if(card==='pip')await require('./legacy-window.cjs')(p);else await click('[data-card='+card+']');await until('DoveStudioState().bound?.preset==='+JSON.stringify(card)+'&&'+idle);
 }
 if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
 await settle();
 const layers=out.layers=[];
 const layerSnap=()=>js(`(()=>{const box=document.getElementById('layers'),b=box.getBoundingClientRect(),chips=[...box.querySelectorAll('.layer-chip')];
  const selected=box.querySelector('.is-current'),r=selected.getBoundingClientRect(),focus=document.activeElement,q=focus.getBoundingClientRect();
  return {count:chips.length,height:b.height,scroll:box.scrollTop,total:box.scrollHeight,index:chips.indexOf(selected),focus:chips.indexOf(focus),visible:r.top>=b.top-.5&&r.bottom<=b.bottom+.5,
    focusVisible:q.top>=b.top-.5&&q.bottom<=b.bottom+.5,id:DoveStudioState().bound.targetId,pressed:selected.getAttribute('aria-pressed'),hits:chips.filter(c=>c.getAttribute('aria-pressed')==='true').length};
 })()`);
 const firstLayer=await layerSnap();layers.push(firstLayer);
 await check('13 layers in short dock',()=>firstLayer.count===13&&firstLayer.total>firstLayer.height&&firstLayer.height<=26&&firstLayer.visible&&firstLayer.hits===1);
 await click('#layers .layer-chip:last-child');await settle();
 const last=await layerSnap();layers.push(last);
 await check('select final layer',()=>last.index===last.count-1&&last.focus===last.index&&last.visible&&last.pressed==='true'&&last.id!==firstLayer.id&&last.hits===1);
 await shot('inspector-13-layers');
 const oldStatus=await js('document.querySelector(".studio-receipt").hidden&&(!document.querySelector("#toast.is-on")||document.querySelector("#toast").getBoundingClientRect().width<=1)');
 await check('old target receipt disappears',()=>oldStatus);
 for(const [w,h] of [[330,520],[620,414],[900,730],[520,414]]){
   await size(w,h);await wait(80);const again=await layerSnap();layers.push(again);
   await check('layer focus on resize '+w,()=>again.id===last.id&&again.index===last.index&&again.focus===last.index&&again.visible&&again.hits===1);
 }
 await key('Tab',{modifiers:8});await wait(90);const previous=await layerSnap();layers.push(previous);
 await check('reverse tab in layers',()=>previous.id===last.id&&previous.focus===last.index-1&&previous.focusVisible);
 await call('Input.dispatchKeyEvent',{key:'Enter',code:'Enter',type:'keyDown',windowsVirtualKeyCode:13,text:'\r'});
 await call('Input.dispatchKeyEvent',{key:'Enter',code:'Enter',type:'keyUp',windowsVirtualKeyCode:13});
 await settle();const picked=await layerSnap();layers.push(picked);
 await check('enter changes layer',()=>picked.id!==last.id&&picked.index===previous.focus&&picked.focus===picked.index&&picked.visible&&picked.hits===1);


 const cam='document.getElementById("module-camera").contentWindow', doc=cam+'.document';
 await size(620,414);await click('[data-page="camera"]');
 await until(cam+'?.DovePanelInfo?.()?.connected && '+cam+'.DoveStudio && '+doc+'.querySelectorAll(".studio-item").length===17');
 await wait(180);
 await js('((w)=>{const h=w.DoveDemoHost,q=h.request;w.cameraWrites=[];h.request=function(a,b){if(a==="update")w.cameraWrites.push(b.params);return q.apply(this,arguments);}})('+cam+')');
 await p.cameraClick('#cardSearch');await type('handheld');await wait(140);
 await p.cameraClick('[data-card="handheld"]');await until(cam+'.DovePanelInfo().bound && !'+cam+'.DovePanelInfo().progress');
 await click('[data-page="adjust"]');await until(cam+'.DovePanelInfo().page==="adjust"');await wait(420);
 const cameraSnap=()=>js(`(()=>{const f=document.getElementById('module-camera'),w=f.contentWindow,d=w.document;
   const s=d.querySelector('[data-param=amount] input[type=range]'),value=w.DovePanelInfo().params.amount;
   s.scrollIntoView({block:'nearest'});const r=s.getBoundingClientRect(),g=f.getBoundingClientRect();
   return {value,n:w.cameraWrites.length,x:g.left+r.left+6+(value-s.min)/(s.max-s.min)*(r.width-12),
   y:g.top+r.top+r.height/2,width:r.width,center:g.left+r.left+r.width/2,min:Number(s.min),max:Number(s.max)};})()`);
 const cameraChecks=out.camera=[];
 for(const mode of ['off-centre','fine','cancel','tap','tap-escape','double','native','blur']){
   await phase('camera '+mode);
   const c=await cameraSnap(),direction=c.value<(c.min+c.max)/2?1:-1,modifiers=mode==='fine'?8:0;
   const tap=/^(tap|double)/.test(mode);
   const pt={x:tap?c.center+direction*c.width*.30:c.x+3,y:c.y},dest={x:c.x+direction*c.width*.22,y:c.y};
   await move(pt,modifiers);await mouse('mousePressed',pt,{modifiers});
   if(!tap)await mouse('mouseMoved',dest,{modifiers});
   const live=await cameraSnap();
   if(mode==='off-centre')await mouse('mouseMoved',pt);
   if(mode==='cancel')await key('Escape');
   if(mode==='blur')await js(cam+'.dispatchEvent(new Event("blur"))');
   await mouse('mouseReleased',tap||mode==='off-centre'?pt:dest,{modifiers});
   if(mode==='tap-escape')await key('Escape');
   if(mode==='double'){
     await wait(55);await mouse('mousePressed',pt,{clickCount:2});await mouse('mouseReleased',pt,{clickCount:2});
   }
   await wait(tap?440:260);
   const end=await cameraSnap(),initial=cameraChecks[0]?.before.value??c.value;
   const expected=mode==='double'?initial:['tap','fine','native'].includes(mode)?live.value:c.value;
   const ok=live.n===c.n&&live.value!==c.value&&end.n===c.n+Number(c.value!==expected)&&end.value===expected;
   const record={name:'camera '+mode,before:c,live,end,expected,ok};
   cameraChecks.push(record);if(!ok)out.failures.push(record);
 }


 await save();
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`
  (()=>{
    const listen=window.addEventListener;
    window.ixBoot=[];
    window.addEventListener=function(name,cb,opt){
      const src=document.currentScript?.src;
      if(name==='blur'&&src)window.ixBoot.push({src:src.split('/').pop(),capture:!!opt,body:!!document.body,ready:document.readyState});
      return listen.apply(this,arguments);
    };
  })()`});
 await call('Network.enable');await call('Network.setCacheDisabled',{cacheDisabled:true});
 const order=out.order=[];
 for(let i=0;i<2;i++){
   await p.reload();
   const b=await js('({log:ixBoot,complete:!!DoveStudioInput&&!!DoveStudio&&!!DovePanelInfo().connected,columns:Array.from(document.scripts).map(s=>s.src.split("/").pop())})');
   const pos=k=>b.log.findIndex(x=>x.src===k);
   const ok=b.complete&&b.columns.indexOf('studio-input.js')<b.columns.indexOf('panel.js')&&pos('studio-input.js')>=0&&
     pos('studio-input.js')<pos('panel.js')&&b.log[pos('studio-input.js')].body;
   const record={name:'deferred startup '+i,...b,ok};order.push(record);
   if(!ok)out.failures.push(record);
 }

   const total=out.checks.length+(out.order||[]).length+(out.camera||[]).length;
   out.total=total;
   console.log(total,'checks',out.failures.map(t=>t.name));
   a.equal(out.failures.length,0,'See inspector.json for measured values');
 }finally{
   await save();
 }
}).catch(e=>{console.error(e.stack);process.exitCode=1;});
