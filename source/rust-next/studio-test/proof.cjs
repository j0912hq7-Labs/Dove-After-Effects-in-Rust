/* Deliberately synthetic. No AE, no files from users, no CEP operations.
   Exercise the studio component's read-only frame-source contract, including
   invalid identities and out-of-order responses; the native reader has to be
   checked separately in the host application. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function fixture(pivot=61,fps=30) {
  const $=id=>document.getElementById(id);
  const nav=$('proofNav'), peak=$('peakFrame'), screen=peak.parentElement;
  const state=DoveStudioState;
  const config = window.studioProofExperiment = {
    portrait:true,revision:1,uid:'demo-1',project:'sample',pending:false,identity:'synthetic',sig:'test-sig-1',head:pivot,
    original:false,replies:[],cancelled:[],writes:[],readCount:0,inflight:0,maxInflight:0,
    start:pivot-6,end:pivot+5,delay:8,wrong:null,active:true,seekClicks:[],markers:false
  };
  const request=DoveDemoHost.request;
  DoveDemoHost.request=function(action,payload) {
    if(!['read','status'].includes(action)) config.writes.push(action);
    return request.apply(this,arguments);
  };
  function chart(frame,original) {
    const canvas=document.createElement('canvas');
    const width=canvas.width=config.portrait?216:384,height=canvas.height=config.portrait?384:216;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle=original?'#2f646e':'#36405d';
    ctx.fillRect(0,0,width,height);
    const swatches=original?['#68c5b4','#5da598','#348977','#275d53']:['#b0afe8','#878cca','#777db6','#5b609c'];
    swatches.forEach((color,i)=>{
      ctx.fillStyle=color;ctx.fillRect(0,i*height/8,width,height/8);
    });
    ctx.fillStyle='#f3f4ff';ctx.font='600 21px sans-serif';ctx.textAlign='center';
    ctx.fillText('TEST ONLY',width/2,height*.66);
    ctx.font='600 26px sans-serif';ctx.fillText((original?'A':'B')+' / '+frame,width/2,height*.84);
    return canvas.toDataURL('image/png');
  }
  window.DoveStudioState=()=>{
    const s=state();
    if(!s.bound)return s;
    s.projectKey=config.project;s.session=config.identity;s.revision=config.revision;
    s.origin=108000;s.frame=config.head;s.cut=pivot;s.busy=config.pending;s.compName='13';s.bound.sig=config.sig;
    s.bound.uid=config.uid;s.bound.window=[config.start/fps,config.end/fps];s.bound.fps=fps;s.bound.active=config.active;
    s.bound.cue={anchor:pivot,cut:pivot,peak:pivot,beat:null,startFrame:108000};
    if(config.markers)Object.assign(s.bound.cue,{candidate:pivot+1,lockedBeat:pivot+1,measured:pivot-1});
    return s;
  };
  window.DoveProofSource={
    read(q) {
      config.readCount++;
      config.inflight++;
      config.maxInflight=Math.max(config.maxInflight,config.inflight);
      const wrong=config.wrong;
      config.replies.push({...q});
      return new Promise((resolve,reject)=>setTimeout(()=>{
        config.inflight--;
        let r={...q,src:chart(q.frame,q.original)};
        if (wrong) {
          if(wrong==='throw') {reject(Error('synthetic source failed'));return;}
          if(wrong.startsWith('omit-')) delete r[wrong.slice(5)];
          else if(wrong==='src') r.src='untrusted:invalid';
          else if(wrong==='decode') r.src='data:image/png;base64,aW52YWxpZA==';
          else r[wrong]=typeof r[wrong]==='number'?r[wrong]+1:'not-expected';
        }
        resolve(r);
      },config.delay));
    },
    cancel(id) { config.cancelled.push(id); }
  };
  config.install=function(portrait=true,k=pivot) {
    config.portrait=portrait;
    screen.classList.add('is-proof');
    screen.classList.toggle('is-portrait',portrait);
    screen.classList.remove('is-waiting');
    nav.hidden=false;
    nav.dataset.frame=String(k);nav.dataset.peak=String(pivot);
    $('proofPrev').disabled=$('proofNext').disabled=false;
    $('proofHome').disabled=false;
    $('proofHome').textContent=k===pivot?'峰值':'峰后 '+Math.abs(k-pivot)+' 帧';
    $('viewPeak').disabled=false;
    $('viewPeak').textContent='实帧 '+(k+108000)+'\n返回示意';
    peak.hidden=false;peak.src=chart(k,false);
    $('cutCue').hidden=false;$('cutCue').textContent='时间线 '+(108000+pivot)+' · 切口 '+pivot+' · 峰 '+pivot+' · 普通 · 双侧镜内变速';
    for (const id of ['proofPrev','proofHome','proofNext']) if (!$(id).dataset.observed) {
      $(id).dataset.observed='yes';
      $(id).addEventListener('click',()=>config.seekClicks.push(id));
    }
    DoveStudio.refresh();
  };
  config.waiting=function(retain=false) {
    config.pending=true;screen.classList.add('is-waiting');
    if(retain) $('viewPeak').textContent='上一帧 · 更新中';
    else { peak.hidden=true;peak.removeAttribute('src'); }
    DoveStudio.refresh();
  };
  config.confirm=async function(k,invalid=''){
    await peak.decode();
    const s=DoveStudioState(),b=s.bound;
    const meta={compId:b.compId,targetId:b.targetId,active:true,peak:pivot,frame:k,display:108000+k,
      minFrame:config.start,maxFrame:config.end,token:'1'.repeat(32),group:'2'.repeat(32)};
    const picture={src:peak.src,w:peak.naturalWidth,h:peak.naturalHeight};
    if(invalid==='token')meta.token=meta.group;
    if(invalid==='target')meta.targetId++;
    if(invalid==='comp')meta.compId++;
    if(invalid==='frame')meta.frame++;
    if(invalid==='peak')meta.peak++;
    if(invalid==='active')meta.active=false;
    if(invalid==='width')picture.w++;
    if(invalid==='image')picture.src=chart(k+1,false);
    if(invalid==='revision')s.revision++;
    if(invalid==='signature')b.sig+='unrelated';
    return DoveStudioProof.confirm(meta,s.revision,b.sig,picture);
  };
  config.install();
}
function geometry() {
  const $=s=>document.querySelector(s), rect=e=>e.getBoundingClientRect();
  const controls=['#studioOriginal','#studioLoop','#viewPeak','#proofPrev','#proofHome','#proofNext','#peakFrame',
    '#refreshBtn','#adaptBtn','#toggleBtn','#removeBtn','#trackL','#trackCut','#trackR'].filter(sel=>!$(sel).hidden);
  const all=controls.map(sel=>{
    const e=$(sel),r=rect(e),p=rect($('#page-adjust'));
    const x=r.left+r.width/2,y=r.top+r.height/2;
    // The three timing handles intentionally extend their transparent hit
    // targets beyond the painted line. Check both wings instead of reading
    // scrollWidth as text overflow for these elements with no text.
    const handle=e.parentElement.id==='track';
    const wings=!handle || [-1,1].every(side=>e.contains(document.elementFromPoint(x+side*(r.width/2+1),y)));
    return {sel,w:Math.round(r.width),h:Math.round(r.height),x:Math.round(x),y:Math.round(y),
      visible:r.width>0 && r.height>0 && r.left>=0 && r.right<=innerWidth+1 && r.top>=p.top-1 && r.bottom<=p.bottom+1,
      clipped:!handle && e.clientWidth>0 && e.scrollWidth>e.clientWidth+1,
      hit:wings && e.contains(document.elementFromPoint(x,y))};
  });
  const issues=[];
  all.forEach((a,i)=>{
    if(a.clipped||!a.w||!a.h)issues.push('size:'+a.sel);
    if(a.visible && !a.hit)issues.push('blocked:'+a.sel);
    for (const b of all.slice(i+1)) if(Math.abs(a.x-b.x)+1<(a.w+b.w)/2 && Math.abs(a.y-b.y)+1<(a.h+b.h)/2)
      issues.push('overlap:'+a.sel+','+b.sel);
  });
  const bar=rect($('#studioCutClock .studio-duration')),pin=rect($('#studioCutClock .mark-goal'));
  return {controls:all,issues,centerErrorPx:Math.abs(bar.x+bar.width/2-(pin.x+pin.width/2)),
    legendDelta:rect($('.track-legend')).bottom-rect($('#page-adjust')).bottom,
    ruler:$('#studioCutClock').innerText,compact:$('.screen').classList.contains('dock-actions')};
}
module.exports={fixture};
if(require.main===module)require('./edge.cjs').run(async p=>{
  const {click,key,size,shot,rect,mouse,call,js,until,wait}=p;
  const out={browser:p.browserVersion,source:'Synthetic color charts, manually mounted proof DOM & scripted responses on top of the production studio controller; no host or real video',layouts:[],checks:[],issues:[]};
  const stat='studioProofExperiment',overlay='document.querySelector(".studio-overlay")';
  const check=async(name,exp,want=true)=>{
    const got=await js(exp);
    assert.deepEqual(got,want,name+': '+JSON.stringify(got));
    out.checks.push(name); save();
  };
  function save() {fs.writeFileSync(path.join(p.evidence,'proof.json'),JSON.stringify(out,null,2)+'\n');}
  async function hold(){
    const pos=await rect('#studioOriginal');
    await mouse('mouseMoved',pos,{button:'none',buttons:0});await mouse('mousePressed',pos);
    return ()=>mouse('mouseReleased',pos);
  }
  await size(620,414);
  await js('DoveDemoHost.comp.time=5; window.dispatchEvent(new Event("focus"));');
  await until('DoveStudioState().frame===120');
  await click('#frames');
  await js('document.activeElement.select()');
  await p.type('12');await key('Enter');
  await until('DovePanelInfo().frames0===12');
  await click('[data-card=flash]');
  await until('DovePanelInfo().bound && !DovePanelInfo().progress && !DoveStudioState().busy');
  if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
  await wait(1900);
  await check('turning 12 frames into 6 before + peak + 5 after', '(()=>{const i=DovePanelInfo(),z=DoveParameter.frameCounts(i.params,{...DoveStudioState().bound,params:i.params});return [z.n,z.pre,z.post]})()',[12,6,5]);
  await js('('+fixture.toString()+')()');
  await until('!document.getElementById("studioOriginal").disabled && !document.querySelector(".studio-proof-actions").hidden');
  for (const portrait of [true,false]) {
    await js(stat+'.install('+portrait+')'); await wait(160);
    for(const [w,h,dpr] of [[330,660,1],[420,720,1],[520,640,1],[620,414,1],[620,610,1],[900,800,1],[620,414,1.25],[420,750,2]]) {
      await size(w,h,dpr);
      const name='proof-'+(portrait?'portrait':'wide')+'-'+w+'x'+h+'-'+String(dpr).replace('.','_');
      await js('document.querySelector("#page-adjust").scrollTop=0');
      await wait(60);
      const g=await js('('+geometry.toString()+')()');
      out.layouts.push({name,...g});
      if (g.issues.length || g.centerErrorPx>1 || g.legendDelta>1 || g.controls.some(a=>!a.visible))
        out.issues.push({name,issues:g.issues,center:g.centerErrorPx,legend:g.legendDelta,missing:g.controls.filter(a=>!a.visible).map(a=>a.sel)});
      if(dpr===1)await shot(name);
      save();
    }
  }
  console.log('geometry',out.issues);
  await size(620,414);
  await js(stat+'.install(true)');await wait(125);
  await check('target not reported as measured','!document.querySelector(".studio-cues .mark-actual")');
  await js(stat+'.markers=true;DoveStudio.refresh()');await wait(85);
  await check('six independent markers','document.querySelectorAll("#studioCutClock .studio-cues span").length',6);
  await check('measured value','document.querySelector("#studioCutClock .studio-cues .mark-actual").innerText','实测峰 60');
  await shot('proof-markers');
  await js(stat+'.markers=false;DoveStudio.refresh()');await wait(70);
  await js('document.querySelector("#proofNext").focus()');
  await key('ArrowLeft');await key('ArrowRight');await key('Home');
  await check('transport keyboard dispatch',stat+'.seekClicks',['proofPrev','proofNext','proofHome']);
  let release=await hold();
  await until('!'+overlay+'.hidden');
  await check('same-frame original',stat+'.replies.at(-1).original && '+stat+'.replies.at(-1).frame===61');
  await check('original label matches picture','document.querySelector("#studioFrameLabel").innerText','原片 · 61 帧');
  await check('original never shows stationary number','getComputedStyle(document.querySelector("#viewPeak")).visibility==="hidden" && getComputedStyle(document.querySelector("#proofNav")).visibility==="hidden"');
  await shot('proof-before');
  await release();await wait(40);
  await check('immediate release returns effect',overlay+'.hidden');
  await js(stat+'.delay=130');
  release=await hold(); await wait(25);
  await release(); await wait(160);
  await check('release cancels pending read',stat+'.cancelled.at(-1)==='+stat+'.replies.at(-1).id && '+overlay+'.hidden');
  for(const field of ['uid','revision','project']) {
    release=await hold();await wait(25);
    await js(stat+'.'+field+'+=1; DoveStudio.refresh()');
    await wait(160);
    await check('late reply ignored after '+field,overlay+'.hidden && !document.querySelector("#studioLoop").disabled');
    await release();
  }
  await js(stat+'.delay=8');
  for (const bad of ['frame','uid','revision','original','id','session','projectKey','compId','targetId',
    'omit-id','omit-session','omit-projectKey','omit-compId','omit-targetId','src','decode','throw']) {
    await js(stat+'.wrong='+JSON.stringify(bad));
    release=await hold();
    await wait(75);
    await check('reject '+bad,overlay+'.hidden && document.querySelector("#studioOriginal").getAttribute("aria-pressed")==="false"');
    await release();
  }
  await js(stat+'.wrong=null;'+stat+'.delay=15');
  const ix=await js(stat+'.readCount');
  await click('#studioLoop');
  await until('document.querySelector("#studioLoop").innerText.startsWith("停止")');
  assert.deepEqual(await js(stat+'.replies.slice('+ix+').map(q=>q.frame)'),Array.from({length:12},(_,i)=>55+i));
  await check('serial reads',stat+'.maxInflight',1);
  await until('document.querySelector("#studioFrameLabel").innerText.startsWith("循环")');
  await check('loop never shows stationary number','getComputedStyle(document.querySelector("#viewPeak")).visibility==="hidden" && getComputedStyle(document.querySelector("#proofNav")).visibility==="hidden"');
  await check('loop label follows exact displayed frame','(()=>{let e=document.querySelector("#studioFrameLabel");return +e.dataset.frame>=55 && +e.dataset.frame<=66 && e.title.includes(String(108000+Number(e.dataset.frame)))})()');
  await shot('proof-loop');
  release=await hold();
  await until('document.getElementById("studioFrameLabel").innerText.startsWith("原片")');
  await check('running loop original matches paused frame','Number(document.querySelector("#studioFrameLabel").dataset.frame)==='+stat+'.replies.at(-1).frame');
  await release();await wait(85);
  await check('release resumes playback','!'+overlay+'.hidden && !document.querySelector("#studioLoop").disabled');
  await key('Home');await wait(90);
  await check('Home pauses cached loop at peak','document.querySelector("#studioFrameLabel").innerText','逐帧 · 61 帧');
  await key('ArrowRight');await wait(70);
  await check('arrow advances local frame','document.querySelector("#studioFrameLabel").innerText','逐帧 · 62 帧');
  await check('loop step has correct peak offset','document.querySelector("#studioPeak").innerText','峰后 1 帧');
  await js(stat+'.wrong="throw"');
  release=await hold();await wait(100);
  await check('unavailable original preserves paused frame','document.querySelector("#studioFrameLabel").innerText','逐帧 · 62 帧');
  await check('transport ready after original failure','!document.querySelector("#studioLoop").disabled && !document.querySelector("#studioBack").disabled');
  await release(); await js(stat+'.wrong=null');
  await click('#studioBack');
  await check('mouse returns to cached peak','document.querySelector("#studioFrameLabel").innerText','逐帧 · 61 帧');
  await shot('proof-scrub');
  release=await hold();
  await until('document.getElementById("studioFrameLabel").innerText.startsWith("原片")');
  await release();await wait(120);
  await check('release on paused image stays paused','document.querySelector("#studioFrameLabel").innerText','逐帧 · 61 帧');
  await click('#studioLoop');
  await until('document.querySelector("#studioFrameLabel").innerText.startsWith("循环")');
  await key('Escape');await wait(50);
  await check('Escape stops loop',overlay+'.hidden && document.querySelector("#studioLoop").getAttribute("aria-pressed")==="false"');
  await check('original host controls restored','getComputedStyle(document.querySelector("#viewPeak")).visibility==="visible" && getComputedStyle(document.querySelector("#proofNav")).visibility==="visible" && document.querySelector("#studioFrameLabel").hidden');
  await js(stat+'.delay=140');await click('#studioLoop');await wait(20);
  await click('#studioLoop');await wait(180);
  await check('cancel while loading',overlay+'.hidden && '+stat+'.cancelled.at(-1)==='+stat+'.replies.at(-1).id');
  await js(stat+'.delay=6;'+stat+'.start=0;'+stat+'.end=180');
  const start=await js(stat+'.readCount');
  await click('#studioLoop');await until('document.querySelector("#studioLoop").innerText.startsWith("停止")');
  await check('long edit loop capped only in playback',stat+'.readCount-'+start,48);
  await js(stat+'.active=false;DoveStudio.refresh()');await wait(80);
  await check('target disabled stops loop',overlay+'.hidden');
  await check('inactive target cannot restart','document.querySelector("#studioOriginal").disabled && document.querySelector("#studioLoop").disabled');
  await js(stat+'.active=true;'+stat+'.install(true);DoveStudio.refresh()');await wait(100);
  await js(stat+'.waiting(true)');await wait(80);
  await check('retained host frame has no duplicate overlay',overlay+'.hidden && !document.querySelector("#peakFrame").hidden && document.querySelector(".screen").classList.contains("is-retained") && document.querySelector("#studioLoop").disabled');
  await shot('proof-retained');
  await js(stat+'.waiting()');await wait(80);
  await check('last confirmed frame retained during wait','!'+overlay+'.hidden && document.querySelector(".studio-proof-state").innerText.includes("上次实帧 61") && document.querySelector("#studioLoop").disabled');
  await shot('proof-pending');
  await js(stat+'.uid="new";DoveStudio.refresh()');await wait(80);
  await check('new target cannot inherit previous picture',overlay+'.hidden');
  await js(stat+'.pending=false;'+stat+'.install(true);DoveStudio.refresh()');await wait(100);
  await js('document.querySelector("#peakFrame").classList.add("enlarged")');await wait(100);
  await check('expanded image does not cover attribution','document.querySelector("#peakFrame").getBoundingClientRect().bottom <= document.querySelector(".footer").getBoundingClientRect().top+1');
  await shot('proof-expanded');
  await key('Escape');await wait(80);
  await check('user can exit enlarged image','!document.querySelector("#peakFrame").classList.contains("enlarged")');
  await js('Object.assign('+stat+',{start:55,end:66,active:true,pending:false,delay:7,wrong:null});'+stat+'.install(true,61)');
  await wait(140);
  for(const bad of ['token','target','comp','frame','peak','active','width','image','revision','signature']){
    await check('reject visible frame with wrong '+bad,stat+'.confirm(61,'+JSON.stringify(bad)+')',false);
  }
  out.reuse=[];
  for(const field of ['confirmed','offset','forget','identity','project','uid','revision','sig','head','picture']){
    const k=field==='offset'?62:61;
    await js(stat+'.install(true,'+k+')');
    await wait(75);
    await check('accept confirmed picture before '+field,stat+'.confirm('+k+')');
    if(field==='forget')await js('DoveStudioProof.forget()');
    if(field==='picture')await js(stat+'.install(false,61)');
    if(['identity','project','uid','revision','sig','head'].includes(field))await js(stat+'.'+field+'+=1;DoveStudio.refresh()');
    await wait(80);
    const index=await js(stat+'.readCount');
    await click('#studioLoop');
    await until('document.getElementById("studioLoop").innerText.startsWith("停止")');
    const got=await js(stat+'.replies.slice('+index+').map(q=>q.frame)');
    const expected=Array.from({length:12},(_,i)=>55+i).filter(f=>!['confirmed','offset'].includes(field)||f!==k);
    assert.deepEqual(got,expected,field);
    out.reuse.push({field,frame:k,requests:got});
    if(field==='confirmed'){
      await key('Home');await wait(50);
      await check('reused peak is correct',overlay+'.firstChild.src===document.getElementById("peakFrame").src');
      const end=await hold();
      await until('document.getElementById("studioFrameLabel").innerText.startsWith("原片")');
      await check('original bypasses visible effect',stat+'.replies.at(-1).original&&'+stat+'.replies.at(-1).frame===61');
      await end();
    }
    await key('Escape');await wait(70);
  }
  await js(stat+'.install(true,61)');await wait(70);
  await check('confirmed before interruption',stat+'.confirm(61)');
  await js(stat+'.delay=100');await click('#studioLoop');await wait(31);
  await js('DoveStudioProof.forget()');await wait(130);
  await check('invalidation cancels loop in progress',overlay+'.hidden&&'+stat+'.cancelled.at(-1)==='+stat+'.replies.at(-1).id');
  await check('read-only controls never write',stat+'.writes',[]);
  await check('guard unlocked','!DoveKernel.locked()');
  out.experiment=await js('JSON.parse(JSON.stringify('+stat+'))');out.errors=p.errors;save();
  console.log(out.checks.length,'proof checks');
  assert.equal(out.issues.length,0);
}).catch(e=>{console.error(e);process.exitCode=1;});
