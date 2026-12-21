/* Synthetic measurements for layout only. This suite does not play sound,
   export any audio, or measure the detector. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function install() {
  const original=DoveStudioState;
  let position=37;
  window.testPosition=n=>{position=n;};
  window.DoveStudioState=()=>{
    const s=original();
    return {...s,beat:true,frame:position,cut:37,frameDuration:1/30,fps:30,audioSource:'mix'};
  };
  document.getElementById('beatOffset').value='0';
  const s=DoveStudioState();
  const scope=DoveAudioUI.snapshot({compId:s.compId,projectKey:s.projectKey},s.audioSource);
  const k={sample:62400,time:1.3,frame:39,kind:'beat',confidence:.86,strength:.77,nearBoundary:true};
  const b={...k,sample:68640,time:1.43,frame:43,nearBoundary:false};
  const envelope=Array.from({length:600},(_,i)=>.65*Math.abs(Math.cos(i*.14))+.25*Math.abs(Math.cos(i*.09))+.1*Math.abs(Math.sin(i*.6)));
  const info={signature:'fixture-only',sourceId:s.audioSource,windowStart:0,windowEnd:8,context:{cut:37/30,frameDuration:1/30}};
  DoveAudioUI.render({scope,features:{timeOrigin:0,duration:8,sampleRate:48000,sampleCount:384000,candidates:[k,b],details:[],envelope:[],frameStep:.01},
    sweep:{windows:2,events:[k,b],checked:true,envelope,duration:8,frameCount:240},
    info,timing:{synced:true,sample:k.sample}});
  DoveStudio.refresh();
}
function geometry() {
  const box=document.getElementById('beatBox'),p=document.getElementById('page-library');
  const controls=Array.from(box.querySelectorAll('input,canvas,button,select,.studio-cues span,.audio-fine-row,.hint')).filter(e=>e.getClientRects().length);
  const overflow=controls.filter(e=>{
    const r=e.getBoundingClientRect(),parent=box.getBoundingClientRect();
    return r.left<parent.left-1||r.right>parent.right+1||e.scrollWidth>e.clientWidth+2;
  }).map(e=>[e.id||e.className,e.scrollWidth,e.clientWidth]);
  return {height:box.offsetHeight,width:box.offsetWidth,overflow,extra:Math.max(0,box.scrollWidth-box.clientWidth,p.scrollWidth-p.clientWidth),
    markers:document.querySelector('.studio-cues')?.innerText,stamp:document.getElementById('audioStamp')?.innerText};
}
require('./edge.cjs').run(async p=>{
  const {js,click,key,wait,size,shot,until}=p;
  const out={browser:p.browserVersion,source:'Synthetic audio measurement set; no sound or host',checks:[],layouts:[],issues:[]};
  function save(){fs.writeFileSync(path.join(p.evidence,'audio-layout.json'),JSON.stringify(out,null,2)+'\n');}
  async function check(name,expr,want=true) {
    const got=await js(expr);
    assert.deepEqual(got,want,name+' '+JSON.stringify(got));
    out.checks.push({name,got});save();
  }
  await js('localStorage.setItem("dove.settings.next",JSON.stringify({beat:true,beatOffset:0,tipDismissed:true}))');
  await p.reload();
  await until('window.DoveStudio && window.DovePanelInfo && DovePanelInfo().connected && DoveStudioState().beat && !document.getElementById("beatBox").hidden');
  await wait(650);
  await js('('+install.toString()+')()');
  await until('document.getElementById("audioFine") && !document.getElementById("audioFine").hidden');
  await check('candidate','DoveAudioUI.cue().candidate',39);
  await check('not locked','DoveAudioUI.cue().locked',null);
  await click('#audioLock');
  await check('lock','DoveAudioUI.cue().locked',39);
  await check('locked marker','document.querySelector("#studioBeatClock .studio-cues .mark-locked").innerText','锁拍 39');
  for(const [w,h,dpr] of [[330,660,1],[420,720,1],[520,640,1],[620,414,1],[620,660,1],[900,800,1],[420,720,2],[620,414,1.25]]) {
    await size(w,h,dpr);
    await js('document.getElementById("beatBox").scrollIntoView({block:"center"})');
    await wait(85);
    const name='audio-'+w+'x'+h+'-'+String(dpr).replace('.','_');
    const g=await js('('+geometry.toString()+')()');
    out.layouts.push({name,...g});
    if(!g.height || !g.width || g.extra || g.overflow.length)out.issues.push({name,...g});
    if(dpr===1) await shot(name);save();
  }
  console.log('geometry',out.issues.slice(0,2));
  await size(330,660);
  await click('#studioAudioFold');
  await check('lock retained when folded','DoveAudioUI.cue().locked',39);
  await check('compact summary','document.querySelector(".studio-beat-brief").innerText','锁拍 39 · 目标峰 39');
  await check('compact row height','document.getElementById("beatBox").offsetHeight<52 && !!document.getElementById("audioLock").offsetHeight');
  await js('document.getElementById("page-library").scrollTop=0');
  await shot('audio-compact');
  await click('#studioAudioFold');
  await check('unfold retains lock','DoveAudioUI.cue().locked',39);
  await click('#audioLock');
  await check('unlock','DoveAudioUI.cue().locked',null);
  await js('document.getElementById("audioPick").focus()');
  await key('End');await key('Enter');await wait(120);
  await check('keyboard candidate','DoveAudioUI.cue().candidate',43);
  await check('preview uncommitted','DoveAudioUI.cue().target',null);
  await click('#audioLock');
  await check('new locked position','DoveAudioUI.cue().locked',43);
  await check('quantization visible','/量化/.test(document.getElementById("audioStamp").innerText)');
  await shot('audio-quantization');
  await js('testPosition(138);DoveStudio.refresh()'); await wait(130);
  await check('stale audio request invalidated','DoveAudioUI.cue()',null);
  await check('ruler cleared','document.getElementById("studioBeatClock").hidden');
  await check('attribution','!DoveKernel.locked()');
  out.errors=p.errors;save();
  assert.equal(out.issues.length,0);
  console.log('audio',out.checks.length,'checks');
}).catch(e=>{console.error(e);process.exitCode=1;});
