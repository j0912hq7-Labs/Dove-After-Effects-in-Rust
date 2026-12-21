'use strict';
// Browser instrumentation is independent of the product. Observe Image.decode,
// trusted input paths, visible preview canvases and the next pre-paint callback.
module.exports=function monitor(window=globalThis){
  // A new same-origin iframe can reuse the initial about:blank Window. Only
  // bind listeners on the document that actually owns the panel controls.
  if(window.location.protocol!=='http:'||window.searchQa)return;
  const {document,HTMLImageElement,performance,PerformanceObserver}=window;
  const requestAnimationFrame=window.requestAnimationFrame.bind(window);
  if(window.top===window)document.addEventListener('load',e=>{
    if(e.target.id==='module-camera')monitor(e.target.contentWindow);
  },true);
  const cast=n=>Math.round(n*100)/100;
  const phase=()=>lab.phase;
  const lab=window.searchQa={phase:'boot',clicks:[],focus:[],ime:[],input:[],fetches:[],decodes:[],
    errors:[],paints:[],long:[],applied:[],scroll:[],maxFetch:0,fetch:0,maxDecode:0,decode:0};
  const src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
  Object.defineProperty(HTMLImageElement.prototype,'src',{...src,set(value){
    if(typeof value==='string'&&/^img\/studio\//.test(value)){
      const track={file:value,t:cast(performance.now()),phase:phase()};lab.fetches.push(track);
      lab.maxFetch=Math.max(++lab.fetch,lab.maxFetch);
      const end=e=>{
        if('ms'in track)return;
        track.ms=cast(performance.now()-track.t);lab.fetch--;
        if(e.type==='error')lab.errors.push({file:value,stage:'fetch'});
      };
      // The product's onload may immediately dequeue another image.
      // Account for this completed request in the capture phase.
      this.addEventListener('load',end,{capture:true,once:true});this.addEventListener('error',end,{capture:true,once:true});
    }
    src.set.call(this,value);
  }});
  const decode=HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode=function(){
    const q=decode.call(this);
    if(!this.src.includes('/img/studio/'))return q;
    const track={file:this.src.split('/').pop(),t:cast(performance.now()),phase:phase()};lab.decodes.push(track);
    lab.maxDecode=Math.max(++lab.decode,lab.maxDecode);
    q.then(()=>{track.ms=cast(performance.now()-track.t);lab.decode--;},()=>{
      lab.decode--;lab.errors.push({file:track.file,stage:'decode'});
    });
    return q;
  };
  const get=id=>document.getElementById(id),active=()=>document.activeElement;
  const tag=t=>t.closest('[data-card]')?.dataset.card||t.id||t.dataset.page||t.tagName;
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-card]');if(!b)return;
    lab.clicks.push({id:b.dataset.card,t:cast(performance.now()),phase:phase(),trusted:e.isTrusted,detail:e.detail});
  },true);
  document.addEventListener('focusin',e=>{
    const b=e.target.closest('[data-card]');if(!b&&e.target.id!=='cardSearch')return;
    lab.focus.push({id:tag(e.target),t:cast(performance.now()),phase:phase(),trusted:e.isTrusted});
  },true);
  for(const kind of ['compositionstart','compositionupdate','compositionend','input','keydown']){
    document.addEventListener(kind,e=>{
      if(e.target.id!=='cardSearch')return;
      if(kind==='input'){
        const row={q:e.target.value,t:cast(performance.now()),phase:phase(),composing:e.isComposing,trusted:e.isTrusted};
        lab.input.push(row);
        requestAnimationFrame(()=>{row.msToRaf=cast(performance.now()-row.t);});
      }
      if(phase()==='ime')lab.ime.push({kind,text:e.data,q:e.target.value,isComposing:e.isComposing,key:e.key,
        code:e.keyCode,trusted:e.isTrusted});
    },true);
  }
  window.addEventListener('dove-applied',e=>lab.applied.push({id:e.detail.id,phase:phase(),t:cast(performance.now())}));
  document.addEventListener('scroll',e=>{
    if(e.target.id==='page-library')lab.scroll.push({y:e.target.scrollTop,t:cast(performance.now()),phase:phase()});
  },true);
  const track=()=>phase()==='traverse'||phase()==='wheel'||phase()==='pause'||phase()==='cross';
  let prev=0;
  function observe(t){
    if(track()){
      const sheets=document.getElementsByClassName('studio-sheet');
      const poster=window.DoveCardPreviews||{};
      const visible=[];
      for(const art of sheets){
        const id=art.closest('[data-card]').dataset.card;
        if(poster[id]?.poster!==Number(art.dataset.frame))visible.push([id,Number(art.dataset.frame)]);
      }
      lab.paints.push({phase:phase(),t:cast(t),dt:prev?cast(t-prev):0,n:sheets.length,moving:visible});
      prev=t;
    }else prev=0;
    requestAnimationFrame(observe);
  }
  requestAnimationFrame(observe);
  if(window.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){
    new PerformanceObserver(rows=>rows.getEntries().forEach(e=>{
      lab.long.push({t:cast(e.startTime),duration:cast(e.duration),phase:phase()});
    })).observe({type:'longtask'});
  }
  lab.snap=()=>{
    const lib=get('page-library'),search=get('cardSearch'),el=active(),r=el.getBoundingClientRect(),p=lib.getBoundingClientRect();
    const cards=[...document.querySelectorAll('.studio-item:not([hidden]) .card:not([hidden])')].sort((a,b)=>a.parentElement.style.order-b.parentElement.style.order);
    const rect=search.getBoundingClientRect();
    return {active:tag(el),tag:el.tagName,visible:r.width>0&&r.height>0&&r.top>=p.top-1&&r.bottom<=p.bottom+1,
      page:window.DovePanelInfo().page,bound:window.DoveStudioState?.().bound?.preset,top:lib.scrollTop,max:lib.scrollHeight-lib.clientHeight,
      text:search.value,start:search.selectionStart,end:search.selectionEnd,inView:rect.top>=p.top-1&&rect.bottom<=p.bottom+1,
      first:cards[0]?.dataset.card,last:cards.at(-1)?.dataset.card,total:cards.length,tab:cards.filter(c=>c.tabIndex===0).map(c=>c.dataset.card),
      stars:cards.filter(c=>c.nextElementSibling?.tabIndex===0).map(c=>c.dataset.card),
      n:lab.clicks.length,sheets:document.getElementsByClassName('studio-sheet').length,err:get('errorText')?.innerText};
  };
};
