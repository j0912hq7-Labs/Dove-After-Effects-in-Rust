'use strict';
// Headless, isolated audio-only integration check. No user's browser profile,
// AE, system volume or personal recording is involved.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {wave,openTestSpace}=require('./common.cjs');
const Audio=require('../../Dove/js/audio-analysis.js');
const {chromium}=require(process.env.DOVE_PLAYWRIGHT || path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core'));
const executablePath=process.env.DOVE_CHROMIUM || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const dest=path.resolve(process.argv[2]);
const scratch=openTestSpace();
async function run(){
 const bytes=wave(48000,8,[1.3,1.362,2.5]);
 const f=Audio.analyze(bytes,{frameDuration:1/30});
 const ctx={cut:37/30,frameDuration:1/30,firstFrame:0,lastFrame:240};
 const timing=Audio.plan(ctx,f.candidates,{lengthMode:'manual',frames:16});
 const file=path.join(scratch.folder,'listen.wav');fs.writeFileSync(file,bytes,{flag:'wx'});
 const fd=fs.openSync(file,'r');let clip;
 try{clip=Audio.excerpt(fd,bytes.length,0,ctx.cut);}finally{fs.closeSync(fd);}
 const decoded=clip.decode();
 const pcm=decoded.channels.map(v=>Buffer.from(v.buffer,v.byteOffset,v.byteLength).toString('base64'));
 const browser=await chromium.launch({executablePath,headless:true,args:['--mute-audio','--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 try{
  const page=await browser.newPage({viewport:{width:340,height:620}});
  await page.route(/^https?:/,r=>r.abort());
  const issues=[];page.on('pageerror',e=>issues.push(e.message));
  await page.setContent('<div id="beatBox"><button id="bMinus">-</button><input id="beatOffset" value="0"><button id="bPlus">+</button><button id="beatAuto">reset</button><canvas id="beatWave" width="600" height="56"></canvas><p id="beatSummary"></p></div>');
  await page.addStyleTag({path:path.resolve(__dirname,'../../Dove/css/dove.css')});
  await page.addStyleTag({path:path.resolve(__dirname,'../../Dove/css/studio.css')});
  await page.evaluate(()=>{
   document.body.className='studio';
   document.getElementById('beatBox').className='beat-box';
   const s=window.state={session:'offline',projectKey:'test',compId:1,frame:37,frameDuration:1/30,beat:true,audioSource:'mix'};
   window.DoveStudioState=()=>s;
   window.records=[];window.gestures=[];
   document.addEventListener('click',e=>{if(/^audioHear/.test(e.target.id))gestures.push({id:e.target.id,trusted:e.isTrusted});},true);
   const old=AudioContext.prototype.createBufferSource;
   AudioContext.prototype.createBufferSource=function(){
    const node=old.call(this),start=node.start;
    node.start=function(when,at,span){
     const i=Math.round(at*this.buffer.sampleRate);
     records.push({state:this.context.state,at,span,rate:this.buffer.sampleRate,channels:this.buffer.numberOfChannels,l:this.buffer.getChannelData(0)[i],r:this.buffer.getChannelData(1)[i]});
     return start.call(this,when,at,span);
    };
    return node;
   };
   document.getElementById('bPlus').onclick=()=>{document.getElementById('beatOffset').value='+1';};
   document.getElementById('beatAuto').onclick=()=>{document.getElementById('beatOffset').value='0';};
  });
  await page.addScriptTag({path:path.resolve(__dirname,'../../Dove/js/audio-ui.js')});
  await page.evaluate(({features,timing,ctx,pcm,timeOrigin})=>{
   const info={context:ctx,sourceId:'mix',signature:'a',windowStart:0,windowEnd:8};
   const channels=pcm.map(base64=>new Float32Array(Uint8Array.from(atob(base64),ch=>ch.charCodeAt(0)).buffer));
   const audition={sampleRate:48000,frameCount:channels[0].length,timeOrigin,decode:()=>({sampleRate:48000,channels,frameCount:channels[0].length})};
   window.testRender=()=>{
    const scope=DoveAudioUI.snapshot({compId:state.compId,projectKey:state.projectKey},'mix');
    const sweep={windows:3,checked:true,events:features.candidates,envelope:[.1,.2,.03],duration:8,frameCount:240};
    DoveAudioUI.render({features,timing,scope,info,audition,sweep});
   };
   testRender();
  },{features:f,timing,ctx,pcm,timeOrigin:clip.timeOrigin});
  assert.equal(await page.evaluate(()=>records.length),0);
  for(const id of ['audioHearBefore','audioHear','audioHearAfter'])await page.click('#'+id,{timeout:3000});
  const actual=await page.evaluate(()=>records);
  assert.equal(actual.length,3);
  assert.ok(actual.every(x=>x.channels===2&&x.rate===48000&&x.span>0));
  assert.equal(actual[1].l,-actual[1].r);
  assert.ok(actual[1].l>.5);
  for(let i=1;i<3;i++)assert.ok(Math.abs(actual[i].at-actual[i-1].at-1/30)<1e-8);
  await page.selectOption('#audioPick',String(f.candidates[1].sample));
  const cue=()=>page.evaluate(()=>DoveAudioUI.cue(state));
  const preview=await cue();
  assert.equal(preview.target,null);
  await page.click('#audioLock');await page.click('#bPlus');
  const locked=await cue();assert.equal(locked.target,42);
  await page.click('#beatAuto');const reset=await cue();assert.equal(reset.target,41);
  await page.evaluate(()=>{state.frame+=1;});
  assert.equal(await cue(),null);assert(await page.locator('#audioFine').isHidden());
  const states=await page.evaluate(()=>{
   const d=id=>document.getElementById(id);
   function check(){
    const cue=DoveAudioUI.cue(state);
    const label=d('audioStamp'),panel=d('audioFine');
    return {cue,hidden:panel.hidden,display:getComputedStyle(panel).display,rects:label.getClientRects().length,
     stamp:label.textContent,beat:d('beatSummary').textContent,sweep:d('audioSweepStatus').textContent,
     title:d('audioSweepStatus').title,options:d('audioPick').options.length,lock:d('audioLock').getAttribute('aria-pressed'),
     audition:d('audioHear').title,disabled:d('audioHear').disabled};
   }
   const moved=check();state.frame=37;testRender();
   const again=check();state.compId=2;const changed=check();testRender();
   state.audioSource=42;const track=check();
   return {moved,again,changed,track};
  });
  assert.ok(!states.again.hidden&&states.again.rects>0&&states.again.stamp.includes('量化'));
  for(const key of ['moved','changed','track']){
   const row=states[key];
   assert.equal(row.cue,null);assert(row.hidden&&row.display==='none'&&row.rects===0);
   assert.equal(row.stamp,'');assert.equal(row.title,'');assert.equal(row.audition,'');
   assert.equal(row.options,0);assert.equal(row.lock,'false');assert.equal(row.disabled,true);
  }
  assert.deepEqual(issues,[]);
  const clicks=await page.evaluate(()=>gestures);assert.equal(clicks.length,3);assert.ok(clicks.every(x=>x.trusted));
  const data={engine:browser.version(),mode:'headless-muted',clicks,syntheticOnly:true,states,actual,preview,locked,reset,errors:issues};
  console.log(JSON.stringify(data));fs.writeFileSync(dest,JSON.stringify(data,null,2),{flag:'wx'});
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>scratch.close());

