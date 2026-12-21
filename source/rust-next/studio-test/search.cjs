'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {definitions,install}=require('./catalog-tables.cjs');
const monitor=require('./search-monitor.cjs'),fixture=process.env.DOVE_STUDIO_ATLAS?require('./search-assets.cjs').load():null;
const full=process.env.DOVE_SEARCH_APPLY==='all',rounds=full?104:4;
const stats=values=>{
  const nums=values.filter(Number.isFinite).sort((a,b)=>a-b);
  const pct=p=>nums[Math.min(nums.length-1,Math.floor(nums.length*p))];
  return {count:nums.length,median:pct(.5),p95:pct(.95),max:pct(1)};
};
require('./edge.cjs').run(async p=>{
  const {call,js,key,mouse,click,rect,wait,type,until,size,shot}=p;
  const out={browser:p.browserVersion,mode:'Disposable static demo only, current JSX control tables, no AE.',
    atlas:fixture?.meta,checks:[],applied:[],scroll:[],failure:null};
  const save=()=>fs.writeFileSync(path.join(p.evidence,'search.json'),JSON.stringify(out,null,2)+'\n');
  const phase=name=>js('searchQa.phase='+JSON.stringify(name));
  const snapshot=()=>js('searchQa.snap()');
  const check=async(title,verify)=>{
    const snap=await snapshot(),ok=!!verify(snap);
    out.checks.push({title,ok,snap});a(ok,title+' '+JSON.stringify(snap));return snap;
  };
  const slash=()=>key('/',{code:'Slash',windowsVirtualKeyCode:191});
  const selectAll=()=>key('a',{code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
  const activate=async()=>{
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  };
  const sel=id=>'[data-card="'+id+'"]';
  const sheet=id=>'document.querySelector('+JSON.stringify(sel(id)) +')?.querySelector(".studio-sheet")';
  const idle='!DoveStudioState().busy&&!DovePanelInfo().progress';
  const mono=()=>js('performance.now()');
  const shiftInto=async id=>{
    const start=await mono();
    await until('('+idle+' && DoveStudioState().bound?.preset==='+JSON.stringify(id)+')||!document.getElementById("errorBar").hidden',11000);
    a.equal(await js('DoveStudioState().bound?.preset'),id,JSON.stringify(await snapshot()));
    const delay=(await mono())-start;
    if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
    await until('DovePanelInfo().page==="adjust"&&'+idle);
    return Math.round(delay);
  };
  const leave=async()=>{await click('[data-page=library]');await until('DovePanelInfo().page==="library"&&'+idle);};
  const focusSearch=async()=>{
    if((await snapshot()).active==='cardSearch')await selectAll();else await slash();
    a(await js('document.activeElement.id==="cardSearch"&&cardSearch.selectionStart===0&&cardSearch.selectionEnd===cardSearch.value.length'));
  };
  const move=pt=>mouse('mouseMoved',pt,{button:'none',buttons:0});
  const settle=()=>js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
  try{
    const auto=await js('!!window.DoveCardPreviews');
    out.manifest=auto?'included in panel':fixture?'preloaded in test only':'illustration fallback';
    await js('localStorage.setItem("dove.settings.next",JSON.stringify({tipDismissed:true,classicExtras:true,stack:false}))');
    await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+monitor.toString()+')();\n'+(fixture&&!auto?fixture.script.toString():'')});
    await p.reload();await size(330,660);
    await js('('+install.toString()+')('+JSON.stringify(definitions())+')');
    await wait(320);
    const order=await js('[...document.querySelectorAll(".studio-item .card")].sort((a,b)=>a.parentElement.style.order-b.parentElement.style.order).map(c=>c.dataset.card)');
    a.equal(order.length,104);
    const checkRove=s=>s.tab.length===1&&s.stars.length===1&&s.tab[0]===s.stars[0];
    await phase('ime');
    await check('104 cards, one tab pair',s=>s.total===104&&checkRove(s)&&s.text==='');
    await click('#cardSearch');
    for(const text of ['shan','闪','闪白']){
      await call('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
      await key('ArrowDown',{windowsVirtualKeyCode:229});
      await check('composing '+text,s=>s.active==='cardSearch'&&s.n===0&&s.text===text);
    }
    await call('Input.insertText',{text:'闪白'});
    await settle();
    await check('IME committed once',s=>s.active==='cardSearch'&&s.first==='flash'&&s.total>=2&&s.text==='闪白'&&s.n===0);
    const ime=await js('searchQa.ime');
    a.equal(ime.filter(e=>e.kind==='compositionstart').length,1);a.equal(ime.filter(e=>e.kind==='compositionend').length,1);
    // Chromium CDP marks the final compositionend as untrusted, preserving trusted input.
    a(ime.filter(e=>e.kind!=='compositionend').every(e=>e.trusted));a(ime.some(e=>e.kind==='keydown'&&(e.isComposing||e.code===229)));
    await key('ArrowDown');await check('arrow enters first result',s=>s.active==='flash'&&checkRove(s)&&s.visible);
    await key('f',{code:'KeyF',windowsVirtualKeyCode:70});
    a(await js('document.activeElement.nextElementSibling.getAttribute("aria-pressed")==="true"'));
    await key('Tab');a(await js('document.activeElement.classList.contains("studio-star")'));
    await key('Tab',{modifiers:8});
    await check('star and reverse tab',s=>s.active==='flash'&&checkRove(s)&&s.n===0);
    await activate();await shiftInto('flash');
    await wait(100);await shot('edit-330');
    for(let i=0;i<8&&await js('document.activeElement.dataset.page!=="library"');i++)await key('Tab',{modifiers:8});
    a.equal(await js('document.activeElement.dataset.page'),'library');
    await activate();await settle();
    await check('Enter made one application then back',s=>s.active==='flash'&&s.n===1&&s.bound==='flash'&&s.text==='闪白'&&s.total>=2&&checkRove(s));
    await shot('return-330');
    await key('ArrowUp');await check('ArrowUp returns to last search',s=>s.active==='cardSearch'&&s.text==='闪白');
    await key('ArrowDown');await key('Escape');await check('Escape returns to query',s=>s.active==='cardSearch'&&s.text==='闪白'&&s.n===1);
    await focusSearch();await key('Escape');
    await check('Escape clears only input',s=>s.active==='cardSearch'&&s.n===1&&s.total===104&&s.text==='');
    await type('无匹配xyz');await key('ArrowDown');
    await check('empty query result keeps focus',s=>s.active==='cardSearch'&&s.total===0&&s.tab.length===0&&s.stars.length===0&&s.n===1);
    await click('#clearSearch');
    await check('clear restores cards',s=>s.active==='cardSearch'&&s.total===104&&checkRove(s));
    console.log('IME and keyboard paths verified');

    await phase('traverse');
    await key('ArrowDown');
    for(const [i,id] of order.entries()){
      if(i)await key('ArrowRight');
      const s=await snapshot();
      a.equal(s.active,id);a(checkRove(s));a.equal(s.tab[0],id);
      out.scroll.push({id,visible:s.visible,top:s.top});
      if(i%17===0)await settle();
    }
    await key('Home');await settle();
    await check('Home on first card',s=>s.active===order[0]&&s.visible);
    await key('End');await settle();
    await check('End on last card',s=>s.active===order.at(-1)&&s.visible&&s.top>3000);
    await shot('end-330');
    await slash();await check('slash scrolls to search',s=>s.inView&&s.active==='cardSearch');
    await size(620,611);
    await click('[data-collection=all]');
    await settle();
    const focus=()=>js('document.activeElement.dataset.card');
    await phase('wheel');
    const point=await rect(sel('bright'));
    const dy=await js('Math.round(document.getElementById("page-library").clientHeight*.66)');
    for(const sign of [1,-1]){
      for(let i=0;i<15;i++){
        await mouse('mouseWheel',point,{button:'none',buttons:0,deltaX:0,deltaY:sign*dy});
        await wait(48);
      }
      await settle();
      const s=await snapshot();out.checks.push({title:'wheel '+sign,snap:s,ok:sign>0?s.top===s.max:s.top===0});
    }
    await move({x:2,y:4});await wait(250);
    a((await snapshot()).top===0);
    await phase('cross');
    for(const id of order.slice(0,4)){
      const pt=await rect(sel(id));await move(pt);
      if(fixture)await until(sheet(id)+'?.dataset.frame!=null');
      await wait(180);
    }
    await move({x:2,y:4});await wait(125);
    await phase('pause');await wait(260);await phase('reduced');
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await move(await rect(sel('flash')));await wait(100);
    const stable=await js('(()=>{const c=document.querySelector("[data-card=flash] canvas:not([style])");return c&&c.toDataURL()})()');
    const frames=[];
    for(let i=0;i<7;i++){
      await wait(45);
      frames.push(await js(sheet('flash')+'?.dataset.frame'));
    }
    if(fixture)a(frames.every(f=>Number(f)===fixture.manifest.flash.poster));
    else a.equal(await js('document.querySelector("[data-card=flash] canvas:not([style])")?.toDataURL()'),stable);
    out.reduced=frames;await shot('reduced-620');
    await move({x:2,y:4});await call('Emulation.setEmulatedMedia',{features:[]});
    await phase('scroll-return');
    await focusSearch();await type('转场');await settle();
    const end=(await snapshot()).last;
    await key('ArrowDown');await key('End');await settle();
    a.equal(await focus(),end);
    const before=await snapshot();a(before.top>0&&before.visible&&before.text==='转场');
    await click(sel(end));await shiftInto(end);await leave();await settle();
    const after=await check('deep return',s=>s.inView&&Math.abs(s.top-before.top)<2&&s.n===2&&s.bound===end&&s.text==='转场'&&s.total===before.total&&checkRove(s));
    await wait(260);out.deep={before,after};await shot('deep-return-620');
    await focusSearch();await type('Fx-');await settle();
    await check('new query returns to first match',s=>s.inView&&s.active==='cardSearch'&&s.total>5&&s.top<150);
    await key('Escape');await settle();
    console.log('traversed',out.scroll.length,'partially clipped',out.scroll.filter(s=>!s.visible).length,'deep before/after',before.top,after.top);

    await phase('apply');
    for(const [i,id] of order.slice(0,rounds).entries()){
      if(i%26===0)await size(...(i%52===0?[330,660]:[620,611]));
      await focusSearch();
      const start=await mono();
      await type(id);
      await settle();
      const s=await snapshot();
      a.equal(s.active,'cardSearch');a.equal(s.text,id);a(checkRove(s));
      a(await js('!!document.querySelector('+JSON.stringify(sel(id))+')?.getClientRects().length'),'empty '+id);
      const inputDelay=Math.round((await mono())-start);
      const pt=await rect(sel(id));
      await move(pt);
      if(fixture)await until(sheet(id)+'?.dataset.frame!=null');
      const ready=Math.round((await mono())-start);
      await click(sel(id));
      const delay=await shiftInto(id);
      await leave();await settle();
      const back=await snapshot();
      a.equal(back.n,s.n+1,'one click only '+id);a.equal(back.bound,id);a.equal(back.text,id);a.equal(back.total,s.total);
      a(checkRove(back));a.equal(back.page,'library');a(!back.err);
      out.applied.push({id,query:id,n:back.total,ready,inputDelay,demoBind:delay,tab:back.tab[0],scroll:back.top,focus:back.active});
      if(i%20===19||i===rounds-1){console.log('clicked',i+1,'of',rounds);save();}
    }
    await focusSearch();await key('Escape');
    await check('last query cleared, all restored',s=>s.total===104&&s.text===''&&s.active==='cardSearch'&&s.n===rounds+2);
    out.applySummary={inputToTwoRaf:stats(out.applied.map(v=>v.inputDelay)),ready:stats(out.applied.map(v=>v.ready)),demoBound:stats(out.applied.map(v=>v.demoBind))};

    await phase('camera');
    await size(330,660);
    await type('开窗');await settle();
    const other=await snapshot();a(other.total>=1);
    await click('[data-page=camera]');
    const cam='document.getElementById("module-camera").contentWindow';
    await until(cam+'?.DovePanelInfo?.()?.connected&&'+cam+'.document.querySelectorAll(".studio-item").length===17');
    const camera=expr=>js(cam+'.'+expr),csnap=()=>camera('searchQa.snap()');
    const moves=await camera('DoveCamPresets.moves.map(m=>m.id)');
    a.equal(moves.length,17);a.equal((await csnap()).text,'');
    await p.cameraClick('#cardSearch');await type('运镜');await key('ArrowDown');
    const step=[];
    for(let i=0;i<17;i++){
      if(i)await key('ArrowRight');
      const s=await csnap();a.equal(s.active,s.tab[0]);a.equal(s.total,17);a(s.visible&&s.inView);
      step.push(s.active);
    }
    a.deepEqual(step.slice().sort(),moves.slice().sort());
    await wait(250);await shot('camera-end-330');
    await key('Escape');a.equal((await csnap()).active,'cardSearch');
    const applied=[];
    for(const id of step.slice(0,full?17:2)){
      await p.cameraClick('#cardSearch');await selectAll();await type(id);await settle();
      if(fixture)await until(cam+'.'+sheet(id)+'?.dataset.frame!=null');
      await p.cameraClick(sel(id));
      if(id==='dollyZoom'&&await camera('document.querySelector("#lensFlat")?.getClientRects().length'))await p.cameraClick('#lensFlat');
      await until(cam+'.DovePanelInfo().preset==='+JSON.stringify(id)+'&&!'+cam+'.DovePanelInfo().progress',10000);
      await click('[data-page=adjust]');await until(cam+'.DovePanelInfo().page==="adjust"');
      await click('[data-page=camera]');await until(cam+'.DovePanelInfo().page==="library"');await settle();
      const s=await csnap();a.equal(s.text,id);a.equal(s.n,applied.length+1);
      applied.push({id,query:s.text,found:s.total,tab:s.tab[0]});
    }
    await click('[data-page=library]');await settle();
    await check('switching modules kept the transition query',s=>s.text===other.text&&s.total===other.total);
    await click('[data-page=camera]');await settle();a.equal((await csnap()).text,applied.at(-1).id);
    const m=await camera('searchQa');a.equal(m.clicks.length,applied.length);a(m.input.length>=applied.length);
    a(m.maxDecode<=2&&m.maxFetch<=2);a(m.clicks.every(c=>c.trusted)&&m.input.every(c=>c.trusted));a.equal(m.errors.length,0);
    out.camera={step,applied,monitor:m};
    console.log('camera checked',step.length,'clicked',applied.length);

    await phase('done');
  }catch(e){
    out.failure=e.stack;
    await shot('failed').catch(()=>{});throw e;
  }finally{
    out.telemetry=await js('window.searchQa||null');
    out.errors=p.errors;
    const q=out.telemetry;
    if(q){
      out.summary={maxDecode:q.maxDecode,maxFetch:q.maxFetch,decode:stats(q.decodes.map(x=>x.ms)),
        inputToRaf:stats(q.input.map(x=>x.msToRaf)),long:stats(q.long.map(x=>x.duration)),phases:{}};
      for(const phase of ['traverse','wheel','cross','pause']){
        const rows=q.paints.filter(x=>x.phase===phase),gaps=rows.map(r=>r.dt).filter(Boolean);
        out.summary.phases[phase]={raf:stats(gaps),peakSheets:Math.max(0,...rows.map(r=>r.n)),
          maxMoving:Math.max(0,...rows.map(r=>r.moving.length)),moving:rows.filter(r=>r.moving.length).length};
      }
    }
    save();
    console.log(JSON.stringify(out.summary));
  }
  const q=out.telemetry;
  a(q.maxDecode<=2&&q.maxFetch<=2);a.equal(q.errors.length,0);
  a(q.clicks.every(c=>c.trusted));a(q.input.every(c=>c.trusted));
  a(out.checks.every(c=>c.ok));a(out.scroll.every(r=>r.visible),'partial focus');
  a(q.paints.every(r=>r.moving.length<=1));a.equal(out.summary.phases.pause.moving,0);
  if(fixture)a(out.summary.phases.cross.moving>=4);
},fixture).catch(e=>{console.error(e.stack);process.exitCode=1;});
