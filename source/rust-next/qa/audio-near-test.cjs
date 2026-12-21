'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {wave}=require('../audio-core/qa/common.cjs');
const Audio=require('../Dove/js/audio-analysis.js');
const {chromium}=require(process.env.DOVE_PLAYWRIGHT||path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core'));
const executablePath=process.env.DOVE_CHROMIUM||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const root=path.resolve(__dirname,'../Dove'),out=path.resolve(process.argv[2]);
const tag=process.argv[3]||'near';
assert.match(tag,/^[a-zA-Z0-9_-]+$/);
const save=(name,b)=>fs.writeFileSync(path.join(out,tag+'-'+name),b,{flag:'wx'});
const fingerprint=name=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex');
const raw=wave(48000,8,[.85,1.2,1.30,1.362,1.52,2.5]);
const f=Audio.analyze(raw,{frameDuration:1/30});
const at=s=>f.candidates.find(x=>Math.abs(x.time-s)<.00005);
assert(at(1.2)&&at(1.3)&&at(1.362)&&at(1.52)&&at(.85));
// UI-only confidence fixture. Do not use this sample for detection metrics.
at(1.2).confidence=.51;
const ctx={cut:37/30,frameDuration:1/30,firstFrame:0,lastFrame:240};
const timing=Audio.plan(ctx,f.candidates,{frames:12,lengthMode:'manual'});
assert.equal(timing.candidateFrame,39);
const channels=Audio.decode(raw).channels;
const pcm=channels.map(v=>Buffer.from(v.buffer,v.byteOffset,v.byteLength).toString('base64'));
async function run(){
 const browser=await chromium.launch({executablePath,headless:true,args:['--mute-audio','--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']});
 const issues=[],layouts=[],checks=[];
 try{
  const p=await browser.newPage({viewport:{width:736,height:650}});
  p.on('pageerror',e=>issues.push(e.message));
  await p.route(/^https?:/,r=>{issues.push(r.request().url());r.abort();});
  await p.setContent('<body class="studio dove-unified"><div class="beat-box" id="beatBox" style="width:350px;margin:12px"><div class="beat-line"><button class="chip-btn" id="bMinus">−</button><input id="beatOffset" value="0" size="2"><button class="chip-btn" id="bPlus">+</button><button class="chip-btn" id="beatAuto">默认</button></div><canvas id="beatWave" width="600" height="56"></canvas><p class="hint" id="beatSummary"></p></div></body>');
  for(const c of ['dove','studio','audio-near'])await p.addStyleTag({path:path.join(root,'css',c+'.css')});
  await p.evaluate(()=>{
   window.state={session:'offline',projectKey:'qa',compId:1,frame:37,frameDuration:1/30,beat:true,audioSource:'mix'};
   window.DoveStudioState=()=>state;
   const d=window.d=id=>document.getElementById(id);
   d('bPlus').onclick=()=>d('beatOffset').value=+d('beatOffset').value+1;
   d('bMinus').onclick=()=>d('beatOffset').value=+d('beatOffset').value-1;
   d('beatAuto').onclick=()=>d('beatOffset').value=0;
   window.records=[];window.gestures=[];
   document.addEventListener('click',e=>{if(/^audioNear[123]$|^audioHear/.test(e.target.id))gestures.push({id:e.target.id,trusted:e.isTrusted});},true);
   const create=AudioContext.prototype.createBufferSource;
   AudioContext.prototype.createBufferSource=function(){
    const source=create.call(this),start=source.start;
    source.start=function(when,at,span){
     const i=Math.round(at*this.buffer.sampleRate);
     records.push({at,span,i,channels:this.buffer.numberOfChannels,attack:this.buffer.getChannelData(0)[i+2880]});
     return start.call(this,when,at,span);
    };return source;
   };
  });
  await p.addScriptTag({path:path.join(root,'js/audio-ui.js')});
  await p.evaluate(({f,pcm,timing,ctx})=>{
   const channels=pcm.map(b=>new Float32Array(Uint8Array.from(atob(b),x=>x.charCodeAt(0)).buffer));
   window.load=(shift=0,n=6,duplicate=false,weakOnly=false)=>{
    DoveAudioUI.clear();state.frame=37+shift;d('beatWave').hidden=false;d('beatOffset').value='0';
    const samples=f.candidates.filter(b=>Math.abs(b.time-ctx.cut)<=.55).sort((a,b)=>Math.abs(a.time-ctx.cut)-Math.abs(b.time-ctx.cut)).slice(0,n);
    if(duplicate&&samples.length>1)samples[1]={...samples[1],time:samples[0].time+.01,sample:samples[0].sample+480};
    const features={...f,timeOrigin:shift/30,candidates:samples.map(b=>({...b,time:b.time+shift/30,confidence:weakOnly?.4:b.confidence})).sort((a,b)=>a.time-b.time),
     envelope:f.envelope.map(v=>({...v,time:v.time+shift/30}))};
    const scope=DoveAudioUI.snapshot({compId:1,projectKey:'qa'},'mix');
    const info={context:{...ctx,cut:state.frame/30},sourceId:'mix',signature:'qa',windowStart:shift/30,windowEnd:shift/30+8};
    const audition={sampleRate:48000,frameCount:channels[0].length,timeOrigin:shift/30,decode:()=>({sampleRate:48000,channels,frameCount:channels[0].length})};
    window.latest={scope,info,features,timing:weakOnly?{synced:false}:timing,audition};
    DoveAudioUI.render(latest);d('beatSummary').textContent='重音可信度 99% · 12 帧 · 效果峰值 0:01:09';
   };
   window.capture=()=>{
    const cue=DoveAudioUI.cue(state),scope=DoveAudioUI.snapshot({compId:1,projectKey:'qa'},'mix');
    return {cue,pending:DoveAudioUI.selection(scope,latest.info,latest.features),lock:d('audioLock').textContent,
     near:[1,2,3].map(i=>d('audioNear'+i)).filter(b=>!b.hidden).map(b=>({text:b.textContent,sample:+b.dataset.sample,weak:b.classList.contains('is-weak'),disabled:b.disabled})),
     total:d('audioPick').options.length,heard:records.length};
   };
   window.geom=()=>{
    const row=d('audioHearRow'),left=row.getBoundingClientRect().left,right=row.getBoundingClientRect().right;
    const bs=Array.from(row.querySelectorAll('button')).filter(x=>!x.hidden&&x.getClientRects().length);
    const buttons=bs.map(x=>{const r=x.getBoundingClientRect();return {id:x.id,x:r.left,y:r.top,w:r.width,h:r.height,right:r.right,
      spill:x.scrollWidth-x.clientWidth,inside:r.left>=left-.1&&r.right<=right+.1};});
    return {w:row.clientWidth,h:row.offsetHeight,mode:row.dataset.room,spill:row.scrollWidth-row.clientWidth,
     buttonCount:buttons.length,inside:buttons.every(b=>b.inside),tall:buttons.some(b=>b.h>28),
     overflow:buttons.filter(b=>b.spill>1||!b.inside),top:new Set(buttons.map(b=>b.y)).size,
     smallest:Math.min(...buttons.map(x=>x.w)),total:d('audioFine').offsetHeight,frame:state.frame};
   };
   load();
  },{f,pcm,timing,ctx});
  const capture=async(label)=>{const v=await p.evaluate(()=>capture());checks.push({label,...v});return v;};
  const click=async(id)=>p.locator('#'+id).click({timeout:2200});
  const initial=await capture('initial');
  assert.equal(initial.total,7);assert.equal(initial.heard,0);
  assert.deepEqual(initial.near.map(b=>b.text),['36','39','41']);assert(initial.near[0].weak);
  await click('audioLock');await click('audioNear1');
  const preview=await capture('old lock');
  assert.equal(preview.pending.lockedSample,at(1.3).sample);
  assert.equal(preview.cue.target,39);assert.equal(preview.cue.candidate,36);
  assert.equal(preview.lock,'改锁');assert.equal(preview.heard,1);
  await p.keyboard.press('Escape');const restored=await capture('escape');
  assert.equal(restored.cue.locked,39);assert.equal(restored.cue.candidate,39);
  await click('audioNear3');await click('bPlus');const plus=await capture('preview and nudge');
  assert.equal(plus.cue.target,40);assert.equal(plus.cue.candidate,41);
  await click('audioLock');const locked=await capture('explicit replacement');
  assert.equal(locked.cue.target,42);assert.equal(locked.pending.lockedSample,at(1.362).sample);
  await click('audioNear3');assert.equal((await capture('same lock')).cue.target,42);
  await click('beatAuto');assert.equal((await capture('reset offset')).cue.target,41);
  await click('audioLock');await click('audioNear1');const weak=await capture('unlocked weak');
  assert.equal(weak.pending.lockedSample,undefined);assert.equal(weak.cue.target,null);
  await click('audioLock');assert.equal((await capture('weak lock')).pending.lockedSample,at(1.2).sample);
  const heard=await p.evaluate(()=>({records,gestures}));
  assert.deepEqual(heard.records.map(v=>v.i),[1.2,1.362,1.362,1.2].map(t=>Math.round((t-.06)*48000)));
  assert(heard.records.every(v=>v.channels===2&&v.attack>.5));assert(heard.gestures.every(x=>x.trusted));
  await p.selectOption('#audioPick',String(at(1.52).sample));
  assert.equal((await capture('full picker')).cue.candidate,46);
  await p.selectOption('#audioPick','strongest');
  await click('audioNear2');const strong=await capture('preserve strongest');
  assert.equal(strong.pending.rule,'strongest');
  await p.selectOption('#audioPick','nearest');
  const widths=[165,182,202,213,214,220,230,240,251,264,274,275,287,313,340,408,526];
  for(const shift of [0,1300,140000,2000000]){
   await p.evaluate(s=>load(s),shift);
   for(const width of widths){
    const rec=await p.evaluate(async n=>{
     d('beatBox').style.width=(n+20)+'px';await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
     return geom();
    },width);
    layouts.push(rec);
    if(width===264&&shift===0)save('narrow.png',await p.locator('#beatBox').screenshot());
    if(width===408&&shift===140000)save('wide.png',await p.locator('#beatBox').screenshot());
   }
  }
  for(const n of [1,2,3]){
   await p.evaluate(n=>load(0,n,false,true),n);
   assert.equal((await capture('weak only '+n)).near.length,n);
   await click('audioNear1');await click('audioLock');assert.equal((await capture('manual '+n)).cue.locked,36);
  }
  await p.evaluate(()=>load(0,3,true,true));
  const dup=await capture('frame tie');assert.deepEqual(dup.near.slice(0,2).map(x=>x.text),['36A','36B']);
  await click('audioNear2');await click('audioLock');
  assert.equal((await capture('frame tie pick')).pending.lockedSample,dup.near[1].sample);
  await p.evaluate(()=>load(2000000,3,true,true));
  const long=await capture('long frame relative');
  assert.deepEqual(long.near.map(v=>v.text),['-1A','-1B','+4']);
  await p.evaluate(()=>{latest.audition.expired=()=>true;DoveAudioUI.render(latest);});
  const expired=await capture('expired');
  assert(expired.near.every(v=>v.disabled));assert.equal(expired.total,5);
  await p.evaluate(()=>{
   load(0,3,false,true);
   latest.audition.expired=()=>false;
   DoveAudioUI.render(latest);
   latest.audition.onrelease();
  });
  assert((await capture('released during display')).near.every(v=>v.disabled));
  for(const [label,lead,tail] of [['clip start',.005,.7],['clip end',.12,.001]]){
   await p.evaluate(({lead,tail})=>{
    load(0,1,false,true);
    const a=latest.audition,b=latest.features.candidates[0],sr=a.sampleRate;
    const tracks=a.decode().channels.map(x=>x.slice(Math.round((b.time-lead)*sr),Math.round((b.time+tail)*sr)));
    a.frameCount=tracks[0].length;a.timeOrigin=b.time-lead;
    a.decode=()=>({sampleRate:sr,frameCount:tracks[0].length,channels:tracks});
    DoveAudioUI.render(latest);
   },{lead,tail});
   await click('audioNear1');await capture(label);
   const actual=await p.evaluate(()=>records[records.length-1]);
   assert.equal(actual.i,Math.round(Math.max(0,lead-.06)*48000));
   assert(Math.abs(actual.span-Math.min(.42,Math.min(lead,.06)+tail))<.00001);
  }
  const stale=await p.evaluate(()=>{state.frame++;return {cue:DoveAudioUI.cue(),hidden:d('audioNear').hidden,stamp:d('audioStamp').textContent};});
  assert.deepEqual(stale,{cue:null,hidden:true,stamp:''});
  const failed=layouts.filter(g=>g.spill>1||!g.inside||g.tall||g.top!==1||g.overflow.length||g.buttonCount!==6);
  const report={ui:fingerprint('js/audio-ui.js'),css:fingerprint('css/audio-near.css'),browser:browser.version(),
   noAE:true,muted:true,synthetic:true,checks,heard,layouts,failed,issues};
  save('checks.json',Buffer.from(JSON.stringify(report,null,2)));
  console.log(JSON.stringify({checks:checks.length,layouts:layouts.length,failed:failed.length,example:failed.slice(0,2),issues}));
  assert.equal(failed.length,0);assert.deepEqual(issues,[]);
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
