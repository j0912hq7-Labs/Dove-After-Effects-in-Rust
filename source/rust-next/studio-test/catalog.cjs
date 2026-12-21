/* Exercise every registered editor. The packaged demo dates from before S5.
   Its in-memory layer transport is extended here with the current JSX control
   tables. No attempt is made to simulate the real render or measure AE time. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {definitions,install}=require('./catalog-tables.cjs');
function scan(camera) {
  const view=camera?document.getElementById('module-camera').contentWindow:window;
  const doc=view.document, $=s=>doc.querySelector(s), all=s=>Array.from(doc.querySelectorAll(s));
  const main=$('#page-adjust'), leader=$('.focus-controls'), metadata=$('#layers');
  const active=e=>e && !!e.getClientRects().length;
  const sliders=all('#groups .row input[type=range]');
  const inputs=sliders.map(el=>el.closest('.row').dataset.param||el.getAttribute('aria-label'));
  const visible=all('.focus-controls .row input[type=range]').filter(active);
  const primary=visible.map(el=>el.closest('.row').dataset.param||el.getAttribute('aria-label'));
  const selectors=all('.focus-controls .seg,.focus-controls .dirs,.focus-controls .curve-chips').filter(active);
  const reach=visible.filter(e=>e.getBoundingClientRect().bottom<=main.getBoundingClientRect().bottom+1).length;
  const bad=[], soft=[];
  for(const el of all('#groups .group,#groups .row,#groups button,#groups input,#layers,#adjustBody,.screen').filter(active)){
    const r=el.getBoundingClientRect();
    const k=(el.id||el.className||el.tagName)+' '+(el.innerText||'').slice(0,10);
    if(r.x< -1 || r.right>view.innerWidth+1)bad.push('outside '+k);
    else if(el.clientWidth && el.scrollWidth > el.clientWidth+2 && !/^(INPUT|CANVAS)$/.test(el.tagName)){
      if(el.id==='layers')soft.push('layers-scroll');else bad.push('overflow '+k);
    }
  }
  if(main.scrollWidth>main.clientWidth+1)bad.push('page '+main.scrollWidth+'/'+main.clientWidth);
  if(!active(leader))bad.push('missing lead');
  if(!visible.length)bad.push('no primary slider');
  if(!reach)bad.push('lead not on screen');
  if(!camera && new Set(inputs).size!==inputs.length)soft.push('duplicate '+inputs.filter((v,i)=>inputs.indexOf(v)!==i).join('/'));
  if(sliders.some(el=>!el.getAttribute('aria-label') || !el.title || !el.closest('.row').querySelector('input.val')))bad.push('slider labeling');
  if(!visible.length || visible[0].disabled)soft.push('primary disabled');
  if(view.DoveKernel.locked() || DoveKernel.locked())bad.push('attribution');
  return {primary,reach,sections:selectors.length,inputs,bad:Array.from(new Set(bad)),soft,
    layers:metadata?.querySelectorAll('button').length,scroll:main.scrollHeight};
}
require('./edge.cjs').run(async p=>{
  const {js,call,size,click,cameraClick,shot,wait,until}=p, tables=definitions();
  const out={browser:p.browserVersion,source:'Integrated demo, JSX adapter/stack tables supplied by tests/ae-mock.cjs. No AE render.',fx:tables.fx.order.length,adapters:tables.adapter.order.length,
    cards:[],issues:[],missingSchema:[],aliasChecks:[]};
  const sample=process.env.STUDIO_SAMPLE || '';
  function save(){
    fs.writeFileSync(path.join(p.evidence,(sample?'catalog-sample':'catalog')+'.json'),JSON.stringify(out,null,2)+'\n');
  }
  const cardSet=await js('DovePresets.libraryPresets.map(p=>({id:p.id,name:p.name,aliases:p.aliases,cat:p.cat,adapter:p.adapter,fx:p.fx,heritage:p.heritageLabel}))');
  const moves=['push','pull','impact','rotatePush','dollyZoom','zoomIn','zoomOut','panL','panR','riseUp','riseDown','orbitL','orbitR','breathe','handheld','whipL','whipR'];
  const picks=cardSet.concat(moves.map(id=>({id,camera:true}))).filter(c=>!sample||sample.split(',').includes(c.id));
  await size(620,414);
  await js('localStorage.setItem("dove.settings.next",JSON.stringify({tipDismissed:true,classicExtras:true,stack:false}))');
  async function reload(){
    await p.reload();
    await js('('+install.toString()+')('+JSON.stringify(tables)+')');
    await wait(180);
  }
  for (const c of cardSet) {
    if (!c.aliases && !c.heritage)continue;
    const candidates=[c.heritage,...(Array.isArray(c.aliases)?c.aliases:String(c.aliases||'').split(' '))].filter(Boolean);
    const result=await js('('+function(id,terms){
      const search=document.getElementById('cardSearch'),miss=[];
      for(const query of terms){
        search.value=query;search.dispatchEvent(new Event('input',{bubbles:true}));
        const item=document.querySelector('[data-card="'+id+'"]');
        if(!item || item.hidden || item.parentElement.hidden)miss.push(query);
      }
      return miss;
    }.toString()+')('+JSON.stringify(c.id)+','+JSON.stringify(candidates)+')');
    out.aliasChecks.push({id:c.id,n:candidates.length,missing:result});
    if(result.length)out.issues.push({id:c.id,aliasMiss:result});
  }
  const cam='document.getElementById("module-camera").contentWindow';
  let index=0,previous=null;
  for(const item of picks){
    const {id,camera}=item;
    if(item.adapter && !tables.adapter.types[item.adapter])out.missingSchema.push(id);
    if(item.fx && !tables.fx.types[item.fx])out.missingSchema.push(id);
    const data={...item};
    try{
      const fresh=index%5===0 || camera!==previous || id==='dollyZoom';
      if(fresh)await reload();
      await size(620,414);
      if(camera) {
        await click('[data-page=camera]');
        await until(cam+'?.DovePanelInfo?.()?.connected && '+cam+'.document.querySelectorAll(".studio-item").length===17');
        await wait(140);
      } else if(await js('DovePanelInfo().page!=="library"')) {
        await click('[data-page=library]');await wait(110);
      }
      const root=camera?cam:'window';
      const field=root+'.document.getElementById("cardSearch")';
      await js('(()=>{const f='+field+';f.value='+JSON.stringify(id)+';f.dispatchEvent(new Event("input",{bubbles:true}));'+root+'.document.getElementById("page-library").scrollTop=0;})()');
      await wait(60);
      const sel='[data-card="'+id+'"]';
      if (camera)await cameraClick(sel);else await click(sel);
      await wait(110);
      if(camera && id==='dollyZoom' && await js('!!'+cam+'.document.querySelector("#lensFlat")')) {
        await cameraClick('#lensFlat');data.lensChoice='explicit flat choice';
      }
      const bound=camera?cam+'.DovePanelInfo().preset':'DoveStudioState().bound?.preset';
      await until('('+bound+'==='+JSON.stringify(id)+' && !'+root+'.DovePanelInfo().progress) || !'+root+'.document.getElementById("errorBar")?.hidden && !!'+root+'.document.getElementById("errorBar")',5000);
      data.bound=await js(bound);
      if(data.bound!==id)throw Error(await js(root+'.document.getElementById("errorBar")?.innerText')||'not bound');
      if (await js(root+'.DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
      await wait(120);
      data.normal=await js('('+scan.toString()+')('+!!camera+')');
      if(!camera && data.normal.primary.length+data.normal.sections<3)out.issues.push({id,insufficientControls:data.normal});
      if(data.normal.bad.length)out.issues.push({id,bad:data.normal.bad,width:620});
      const snap=['timeslice','bright','fx-glow','roto-0','fx-rgb_prism_tear','fx-leak','fx-blur','handheld','dollyZoom','zoom','rgb'].includes(id);
      if(snap)await wait(1850);
      if(snap || data.normal.bad.length)await shot('card-'+id+'-620');
      await size(330,660);
      data.narrow=await js('('+scan.toString()+')('+!!camera+')');
      if(data.narrow.bad.length)out.issues.push({id,bad:data.narrow.bad,width:330});
      if(snap || data.narrow.bad.length)await shot('card-'+id+'-330');
    }catch(e){
      const details=await js('({page:window.DovePanelInfo?.().page,error:document.getElementById("errorText")?.innerText,progress:window.DovePanelInfo?.().progress,bound:window.DoveStudioState?.().bound?.preset})');
      out.issues.push({id,error:e.message,details});
      await shot('failed-'+id);
      console.log('failed',id,e.message.slice(0,140),details);
    }
    out.cards.push(data);index++;previous=camera;save();
    if(index%10===0||index===picks.length)console.log('checked',index,'/',picks.length,'issues',out.issues.length);
  }
  out.errors=p.errors;save();
  console.log('schema missing',out.missingSchema,'issue samples',out.issues.slice(0,4));
  assert.equal(out.issues.length,0);
  assert.equal(out.cards.length,picks.length);
}).catch(e=>{console.error(e);process.exitCode=1;});
