/* Exercise the shipping markup, styles and event handlers with Dove's demo
   host. This is a Chromium layout/input check, never a native-host signoff. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const sizes = [[330,660],[420,720],[520,640],[620,414],[620,720],[900,800]];
const scales = [1,1.25,1.5,2];
function snapshot(cam) {
  const w = cam ? document.querySelector('#module-camera').contentWindow : window, doc = w.document;
  const $ = s=>doc.querySelector(s), state = w.DovePanelInfo();
  const root = $('#page-'+state.page), grid = $('#grid');
  const visible = el=>el && !!el.getClientRects().length;
  const all = s=>Array.from(doc.querySelectorAll(s)).filter(visible);
  const left = el=>Math.round(el.getBoundingClientRect().left);
  const top = el=>Math.round(el.getBoundingClientRect().top);
  const container = ['.app','.stage','#page-'+state.page,'#adjustBody','#groups',
    '#grid','.studio-filters','.studio-camera-search','.brandbar','.topbar','.rail','.quickbar',
    '.studio-setup','.card-search','#beatBox','.kf-canvas','.focus-controls > .body'];
  const overflow = all(container.join(',')).filter(el=>el.clientWidth>0 && el.scrollWidth > el.clientWidth+1)
    .map(el=>(el.id||el.className)+': '+ el.scrollWidth +'/'+el.clientWidth);
  const controls = all('button,input[type=range],input.val,select,.studio-cues span,.group h2,.card .name,.studio-context');
  const outside = controls.filter(el=>{
    const r=el.getBoundingClientRect();
    return r.left < -1 || r.right>w.innerWidth+1;
  }).map(el=>[el.id||el.className,el.innerText.slice(0,20),left(el),el.offsetWidth]);
  const truncated=controls.filter(el=>el.tagName==='BUTTON' && el.clientWidth && el.scrollWidth>el.clientWidth+1)
    .map(el=>[el.id||el.className,el.innerText.slice(0,16),el.scrollWidth,el.clientWidth]);
  const unlabeled = all('button,input[type=range],input.val,select').filter(el=>!el.title && !el.getAttribute('aria-label') &&
    !el.getAttribute('aria-labelledby') && !el.innerText.trim() && !el.labels?.length)
    .map(el=>el.id||el.className);
  const active = all('.studio-item .card').sort((a,b)=>top(a)-top(b)||left(a)-left(b));
  const first = active.slice(0,4).map(el=>el.dataset.card);
  const cols = visible(grid) ? w.getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0;
  const visibleRows = all('.focus-controls [data-param]').filter(el=>{
    const r = el.getBoundingClientRect(), a = root.getBoundingClientRect();
    return r.top>=a.top - 1 && r.bottom<=a.bottom+1;
  }).map(el=>el.dataset.param);
  const a = $('#adjustBody .screen'), b = $('.focus-controls');
  const layout = visible(a) && visible(b) ? (left(a)<left(b)?'parallel':(top(b)<top(a)?'controls-first':'image-first')) : '';
  const seal = document.querySelector('#seal'), r = seal.getBoundingClientRect();
  return {page:state.page,cols,cards:active.length,first,visibleRows,layout,overflow,outside,truncated,unlabeled,
    shell:document.querySelector('.topbar').innerText.replace(/\n/g,' '),height:root.clientHeight,
    scroll:root.scrollHeight,locked:w.DoveKernel.locked()||DoveKernel.locked(),
    sealVisible:r.width>=120 && r.height>=15 && seal.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};
}
require('./edge.cjs').run(async p=>{
  const {js,size,shot,wait,click,key,type,until,call,cameraClick}=p;
  const out={browser:p.browserVersion,source:'index.html?preview=1 · integrated demo host, virtual device scales',layouts:[],checks:[],issues:[]};
  function save() { fs.writeFileSync(path.join(p.evidence,'layout.json'), JSON.stringify(out,null,2)+'\n'); }
  const cs = 'document.getElementById("module-camera").contentWindow';
  const count = (camera=false)=>js('(('+ snapshot.toString() +')('+camera+')).cards');
  const check=async (name,expr,expected=true)=>{
    const got=await js(expr);
    assert.deepEqual(got,expected,name+' '+JSON.stringify(got));
    out.checks.push(name); save();
  };
  async function sweep(section,cam=false,factors=scales) {
    for (const ratio of factors) for (const [width,height] of sizes) {
      await size(width,height,ratio);
      const state=await js('('+snapshot.toString()+')('+cam+')');
      const key=section+'-'+width+'x'+height+'-'+ratio;
      out.layouts.push({key,width,height,scale:ratio,...state});
      for (const k of ['outside','overflow','truncated','unlabeled']) if (state[k].length) out.issues.push({key,k,value:state[k]});
      const isLibrary=section==='library', isAdjust=section==='flash', isCam=section==='camera';
      if (isLibrary) {
        assert.deepEqual(state.first,['bright','flash','rgb','timeslice']);
        assert.equal(state.cards,out.presets,key);
      }
      if (isCam) assert.equal(state.cards,17,key);
      if (isAdjust || section==='camera-adjust') {
        assert.equal(state.layout,width<520?'controls-first':'parallel',key);
        if (isAdjust) assert.ok(state.visibleRows.includes('master'),key);
      }
      assert.ok(!state.locked && state.sealVisible,'attribution '+key);
      if (ratio===1 && (isLibrary||isAdjust||isCam||[330,620,900].includes(width)) ||
          ratio===2 && width===420 && (isLibrary||isAdjust)) await shot(key.replaceAll('.','_'));
      save();
    }
    console.log(section, out.layouts.length, 'layouts, issues',out.issues.length);
  }
  await wait(1800);
  out.presets=await js('DovePanelInfo().presets');
  await check('tip','document.querySelector("#firstCutTip p").innerText','指针对准发力点，点卡看片。');
  await check('normal','DoveStudioState().silk===false&&document.querySelector("#smoothSwitch").getAttribute("aria-checked")==="false"');
  await check('scope','DoveStudioState().scope','full');
  await sweep('library');
  await size(420,720);
  await click('#dismissTip');
  await check('collapse hint','document.getElementById("firstCutTip").hidden');
  await click('#smoothSwitch'); await wait(75);
  await check('smooth','DoveStudioState().silk&&document.querySelector(".studio-mode").innerText==="丝滑"');
  await click('#smoothSwitch');
  await click('#scopeSeg [data-v="layer"]');
  await check('layer scope','DoveStudioState().scope','layer');
  await key('ArrowLeft');
  await check('scope keyboard','DoveStudioState().scope','full');
  await click('[data-collection="common"]');
  out.common=await count();
  assert.ok(out.common>=4 && out.common<out.presets);
  for(const k of ['live','stack','roto']) {
    await click('[data-collection="'+k+'"]');out[k]=await count();
    assert.ok(out[k]>0);
  }
  assert.equal(out.live+out.stack+out.roto,out.presets);
  await click('[data-collection="recent"]');
  assert.equal(await count(),0);
  await key('/',{code:'Slash'});
  await check('shortcut search','document.activeElement.id','cardSearch');
  await type('闪白');
  await check('exact search','!!document.querySelector(".studio-item:not([hidden]) [data-card=flash]")');
  await key('ArrowDown');
  await check('focus search result','document.activeElement.dataset.card','flash');
  await key('f',{code:'KeyF'});
  await check('favorite keyboard','document.activeElement.nextElementSibling.getAttribute("aria-pressed")','true');
  await key('/',{code:'Slash'}); await key('Escape');
  assert.equal(await count(),out.presets);
  await key('ArrowDown');
  await check('first keyboard selection','document.activeElement.dataset.card','bright');
  await key('ArrowRight');
  await check('visual order','document.activeElement.dataset.card','flash');
  await key('End'); await wait(100);
  await key('Home'); await wait(100);
  await check('arrow navigation across screen','document.activeElement.dataset.card','bright');
  await click('[data-collection="favorite"]');
  assert.equal(await count(),1);
  await check('favorite element','document.querySelector(".studio-item:not([hidden]) .card").dataset.card','flash');
  await click('[data-collection="all"]');
  await click('#cardSearch'); await type('柔光');
  await check('glow searchable','!!document.querySelector(".studio-item:not([hidden]) [data-card=fx-glow]") || !document.querySelector("#showClassic").hidden');
  await key('Escape');
  await type('柔焦');
  await check('blur searchable','!!document.querySelector(".studio-item:not([hidden]) [data-card=fx-blur]") || !document.querySelector("#showClassic").hidden');
  await key('Escape'); await type('Dove-not-a-card');
  assert.equal(await count(),0);
  await check('no result hint','!document.querySelector(".studio-no-results").hidden');
  await key('Escape');
  await check('no changes from filters or favorites','DovePanelInfo().bound===null');
  await p.reload();
  await until('window.DoveStudio && window.DovePanelInfo && DovePanelInfo().connected && document.querySelector(".studio-item")');
  await wait(300);
  await check('favorite persists','document.querySelector("[data-card=flash]").nextElementSibling.getAttribute("aria-pressed")','true');
  await check('collapsed hint persists','document.querySelector("#firstCutTip").hidden');
  await click('[data-collection="favorite"]');
  await click('.studio-item:not([hidden]) .studio-star');
  await check('empty favorite keyboard focus','document.activeElement.dataset.collection','favorite');
  await click('[data-collection="all"]');
  await size(620,414);
  await click('[data-card="flash"]');
  await until('DovePanelInfo().bound && !DovePanelInfo().progress && !DoveStudioState().busy');
  await wait(450);
  await check('bound flash','DoveStudioState().bound.preset','flash');
  if (await js('DovePanelInfo().page==="library"')) {
    await click('[data-collection="recent"]'); assert.equal(await count(),1);
    await click('[data-collection="all"]');
    await click('.quickbar [data-goto="adjust"]');
  }
  await until('DovePanelInfo().page==="adjust" && document.querySelector(".focus-controls")');
  await wait(350);
  await sweep('flash');
  await click('[data-page="curves"]'); await wait(300);
  await sweep('curves',false,[1]);
  await click('[data-page="settings"]'); await wait(300);
  await sweep('settings',false,[1]);
  await click('[data-page="camera"]');
  await until(cs+'?.DovePanelInfo?.()?.connected && '+cs+'.DoveStudio && '+cs+'.document.querySelectorAll(".studio-item").length===17');
  await wait(650);
  await sweep('camera',true);
  await size(330,660);
  await cameraClick('#cats .cat:nth-child(3)');
  await wait(200); assert.equal(await count(true),6);
  await cameraClick('#cardSearch'); await type('希区柯克'); await wait(180);
  assert.equal(await count(true),1);
  await check('global search from restricted camera category',cs+'.document.querySelector(".studio-item:not([hidden]) [data-card]").dataset.card','dollyZoom');
  await key('Escape'); await wait(200);
  assert.equal(await count(true),17);
  await cameraClick('[data-collection="common"]');
  assert.equal(await count(true),8);
  await cameraClick('[data-collection="all"]');
  await cameraClick('[data-card="push"]');
  await until(cs+'.DovePanelInfo().bound && !'+cs+'.DovePanelInfo().progress');
  await wait(350);
  await click('[data-page="adjust"]');
  await until(cs+'.DovePanelInfo().page==="adjust"'); await wait(300);
  await sweep('camera-adjust',true,[1]);
  await click('[data-page="library"]'); await wait(150);
  await check('transition binding preserved','DoveStudioState().bound.preset','flash');
  await check('no guard lock','!DoveKernel.locked()');
  out.errors=p.errors; save();
  console.log('completed',out.checks.length,'functional checks');
  console.log('issue samples',JSON.stringify(out.issues.slice(0,4)));
  assert.equal(out.issues.length,0);
}).catch(e=>{console.error(e);process.exitCode=1;});
