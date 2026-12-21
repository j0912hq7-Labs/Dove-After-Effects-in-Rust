'use strict';
// Position each cursor using only the duration and a fixed step. This
// program never reads music annotations. See audio-cursor-score.cjs.
// Score *after* committing selections, against the nearest annotated
// event within 200 ms. Keep outside positions separate. Require
// same-frame peaks and report 50 ms proximity independently.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const audio=require('../Dove/js/audio-analysis.js'),timing=require('../Dove/js/timing-plan.js');
const base=path.resolve(process.argv[2]),name=process.argv[3]||'cursor-fixed';
assert.match(name,/^[a-z0-9_-]+$/);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),read=f=>fs.readFileSync(f),file=n=>path.join(base,n);
const dest=file(name+'.json');
assert(!fs.existsSync(dest));
const {chromium}=require(process.env.DOVE_PLAYWRIGHT||path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core'));
const executablePath=process.env.DOVE_CHROMIUM||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const fps=30,fd=1/fps;
function view(source,h,a,b){
 assert(h.little&&h.format==='WAV'&&h.rate%fps===0);
 const stride=h.channels*h.bits/8,start=a*(h.rate/fps),end=Math.min(h.frames,b*(h.rate/fps)),n=(end-start)*stride;
 assert(start>=0&&end>start&&end-start<=h.rate*8);
 const bytes=Buffer.alloc(44+n+(n&1));
 bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);
 bytes.writeUInt16LE(h.float?3:1,20);bytes.writeUInt16LE(h.channels,22);bytes.writeUInt32LE(h.rate,24);
 bytes.writeUInt32LE(h.rate*stride,28);bytes.writeUInt16LE(stride,32);bytes.writeUInt16LE(h.bits,34);
 bytes.write('data',36);bytes.writeUInt32LE(n,40);source.copy(bytes,44,h.start+start*stride,h.start+end*stride);
 return bytes;
}

const panel=read(path.join(__dirname,'../Dove/js/audio-ui.js'));
async function events(page,samples,h,head){
 const lastFrame=Math.ceil(h.frames*fps/h.rate),a=Math.max(0,head-120),b=Math.min(lastFrame,head+120);
 const ctx={firstFrame:0,lastFrame,cut:head*fd,frameDuration:fd,trimmedStart:a>0,trimmedEnd:b<lastFrame};
 const f=timing.forWindow(audio.analyze(view(samples,h,a,b),{frameDuration:fd,timeOrigin:a*fd}),ctx);
 function run(o){
  const opts={frames:12,lengthMode:'manual',offsetFrames:0,...o};
  try{return audio.plan(ctx,timing.eligible(f,opts),opts);}
  catch(e){if(e.code!=='TIMING_CONFLICT')throw e;return {synced:false,warning:'TIMING_CONFLICT'};}
 }
 function pack(t){
  return t.synced?{status:'selected',actual:Math.round(t.peak/fd),sample:t.sample,seconds:t.sampleTime,confidence:t.confidence}:
   {status:t.warning};
 }
 const nearest=run({rule:'nearest'}),strongest=run({rule:'strongest'});
 const picks=await page.evaluate(({ctx,f,t,head})=>{
  DoveAudioUI.clear();state.frame=head;
  const scope=DoveAudioUI.snapshot({compId:1,projectKey:'study'},'mix');
  DoveAudioUI.render({scope,features:f,timing:t,
   info:{sourceId:'mix',context:ctx,signature:'q',windowStart:f.timeOrigin,windowEnd:f.timeOrigin+f.duration}});
  const pick=[1,2,3].map(i=>document.getElementById('audioNear'+i)).filter(x=>!x.hidden);
  return pick.map(x=>Number(x.getAttribute('data-sample')));
 },{ctx,f:{...f,envelope:[]},t:nearest,head});
 const shortList=picks.map(sample=>pack(run({lockedSample:sample})));
 return {head,nearest:pack(nearest),strongest:pack(strongest),shortList};
}
async function run(){
 const started=performance.now(),cases=[],issues=[];
 const browser=await chromium.launch({executablePath,headless:true,args:['--mute-audio','--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
  const page=await browser.newPage({viewport:{width:330,height:625}});
  page.on('pageerror',e=>issues.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  await page.setContent('<body class="studio"><div id="beatBox" class="beat-box"><input id="beatOffset" value="0"><p id="beatSummary"></p><canvas id="beatWave" width="600" height="56"></canvas></div></body>');
  for(const css of ['dove','studio','audio-near'])await page.addStyleTag({path:path.resolve(__dirname,'../Dove/css/'+css+'.css')});
  await page.evaluate(()=>{
   window.state={projectKey:'study',session:'local',beat:true,compId:1,frame:0,frameDuration:1/30,audioSource:'mix'};
   window.DoveStudioState=()=>state;
  });
  await page.addScriptTag({content:panel.toString()});
  for(const folder of ['public-evaluation','weak-v1']){
   const files=JSON.parse(read(file(folder+'/assets.json'))).files;
   const prefix=folder==='weak-v1'?'weak-v1/inputs/':'public-evaluation/';
   for(const wav of Object.keys(files).filter(v=>v.endsWith('.wav')).sort()){
    assert.equal(wav,path.basename(wav));
    const samples=read(file(prefix+wav)),sha=hash(samples);assert.equal(sha,files[wav].sha256.toLowerCase());
    const h=audio.header(samples,true);
    const total=Math.ceil(h.frames*fps/h.rate),rows=[];
    for(let head=0;head<total;head+=17)rows.push(await events(page,samples,h,head));
    cases.push({name:wav.slice(0,-4),sha,total,rate:h.rate,rows});
    console.log(wav,rows.length);
   }
  }
  assert.equal(cases.length,51);assert.deepEqual(issues,[]);
  const report={protocol:'No annotation input to selection. 30fps, every 17th frame from zero to end, manual 12, offset zero. Browser renders rank; playback disabled and no AE call.',
   script:hash(read(__filename)),ui:hash(panel),node:process.version,browser:browser.version(),issues,
   elapsed:performance.now()-started,n:cases.reduce((a,v)=>a+v.rows.length,0),cases};
  fs.writeFileSync(dest,JSON.stringify(report)+'\n',{flag:'wx'});
  console.log(JSON.stringify({...report,cases:undefined}));
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});