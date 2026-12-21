'use strict';
// Selected after observing the labels. Isolated, muted, no tracks or
// personal files are uploaded, and the simulated panel has no AE connection.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {openTestSpace}=require('../audio-core/qa/common.cjs');
const audio=require('../Dove/js/audio-analysis.js'),timing=require('../Dove/js/timing-plan.js');
const {chromium}=require(process.env.DOVE_PLAYWRIGHT||path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core'));
const executablePath=process.env.DOVE_CHROMIUM||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const base=path.resolve(process.argv[2]),input=path.join(base,'choice-retrospective.json');
const dest=path.join(base,process.argv[3]||'choice-ui-near-final.json');
assert.equal(path.dirname(dest),base);assert.ok(!fs.existsSync(dest));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>fs.readFileSync(f);
const source=JSON.parse(read(input)),fps=30,fd=1/30;
assert.equal(source.scriptSha,sha(read(path.join(__dirname,'audio-choice.cjs'))));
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

function choose(){
 const rows=[];
 const groups=[...new Set(source.cases.map(x=>x.kind))];
 for(const group of groups){
  const selected=new Set();
  for(const criterion of ['weak','other','early','late']){
   const item=source.cases.filter(z=>z.kind===group).flatMap(c=>
    c.rows.filter(v=>!v.automatic.match&&v.choices.length&&v.head>=10&&v.b-v.head>=10&&
       !selected.has(c.name+'-'+v.label)).map(v=>({c,v})))
    .find(({v})=>criterion==='weak'?v.choices.every(x=>x.weak):
      criterion==='other'?v.choices.some(x=>x.offset===0&&x.sample!==v.automatic.sample):
      v.choices.every(x=>x.offset===(criterion==='early'?-1:1)));
   if(!item)continue;
   const {c,v}=item;
   const choice=v.choices.find(x=>criterion==='other'?x.offset===0:true);
   selected.add(c.name+'-'+v.label);
   rows.push({criterion,c,v,choice});
  }
 }
 // Include every tested position for which even the second-nearest
 // audition cannot reach the annotated frame with a +/-1 offset.
 for(const c of source.cases)for(const v of c.rows){
  const third=v.choices.find(x=>x.rank===3);
  if(third&&v.choices.every(x=>x.rank>=3))rows.push({criterion:'third',c,v,choice:third});
 }
 return rows;
}
async function run(){
 const scratch=openTestSpace();
 let browser;
 try{
  const selected=choose(),results=[],issues=[];
  assert(selected.length>=5);
  browser=await chromium.launch({executablePath,headless:true,args:['--mute-audio','--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']});
  const page=await browser.newPage({viewport:{width:350,height:620}});
  await page.route(/^https?:/,r=>r.abort());
  page.on('pageerror',e=>issues.push(e.message));
  await page.setContent('<body class="studio"><div class="beat-box" id="beatBox"><button id="bMinus">-</button><input id="beatOffset" value="0"><button id="bPlus">+</button><button id="beatAuto">默认</button><canvas id="beatWave" width="600" height="56"></canvas><p id="beatSummary"></p></div></body>');
  for(const name of ['dove','studio','audio-near'])await page.addStyleTag({path:path.resolve(__dirname,'../Dove/css/'+name+'.css')});
  await page.evaluate(()=>{
   window.state={session:'study',projectKey:'retrospective',compId:1,frame:0,frameDuration:1/30,beat:true,audioSource:'mix'};
   window.DoveStudioState=()=>state;
   const d=id=>document.getElementById(id);
   d('bPlus').onclick=()=>d('beatOffset').value=1;
   d('bMinus').onclick=()=>d('beatOffset').value=-1;
   const build=AudioContext.prototype.createBufferSource;
   window.records=[];window.gestures=[];
   document.addEventListener('click',e=>{if(/^audioNear[123]$|^audioHear/.test(e.target.id))gestures.push(e.isTrusted);},true);
   AudioContext.prototype.createBufferSource=function(){
    const src=build.call(this),start=src.start;
    src.start=function(when,at,span){
     const sample=Math.round(at*this.buffer.sampleRate);
     records.push({sample,at,span,channels:this.buffer.numberOfChannels,sr:this.buffer.sampleRate,
      first:this.buffer.getChannelData(0)[sample]});
     return start.call(this,when,at,span);
    };
    return src;
   };
  });
  await page.addScriptTag({path:path.resolve(__dirname,'../Dove/js/audio-ui.js')});
  for(const [index,{criterion,c,v,choice}] of selected.entries()){
   const full=read(path.join(base,c.kind==='BRID'||c.kind==='GuitarSet'?'weak-v1/inputs':'public-evaluation',c.name+'.wav'));
   assert.equal(sha(full),c.sha.toLowerCase());
   const h=audio.header(full,true),wav=view(full,h,v.a,v.b);
   const context={frameDuration:fd,cut:v.head*fd,firstFrame:0,lastFrame:Math.ceil(h.frames*fps/h.rate),
    trimmedStart:v.a>0,trimmedEnd:v.b<Math.ceil(h.frames*fps/h.rate)};
   const f=timing.forWindow(audio.analyze(wav,{timeOrigin:v.a*fd,frameDuration:fd}),context);
   const initial=audio.plan(context,f.candidates,source.manual);
   const clipFile=path.join(scratch.folder,'view-'+index+'.wav');
   fs.writeFileSync(clipFile,wav,{flag:'wx'});
   const handle=fs.openSync(clipFile,'r');
   let clip;
   try{clip=audio.excerpt(handle,wav.length,f.timeOrigin,context.cut);}finally{fs.closeSync(handle);}
   const pcm=clip.decode().channels;
   const channels=pcm.map(x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength).toString('base64'));
   const info={context,sourceId:'mix',signature:sha(wav),windowStart:v.a*fd,windowEnd:v.b*fd};
   await page.evaluate(({f,initial,info,origin,channels,index,head})=>{
    DoveAudioUI.clear();records.length=gestures.length=0;
    state.compId=index+1;state.frame=head;
    document.getElementById('beatOffset').value=0;
    const scope=DoveAudioUI.snapshot({compId:state.compId,projectKey:state.projectKey},'mix');
    const tracks=channels.map(b=>new Float32Array(Uint8Array.from(atob(b),q=>q.charCodeAt(0)).buffer));
    const audition={sampleRate:f.sampleRate,timeOrigin:origin,frameCount:tracks[0].length,
     decode:()=>({sampleRate:f.sampleRate,frameCount:tracks[0].length,channels:tracks})};
    window.data={scope,info,features:f,timing:initial,audition};
    DoveAudioUI.render(data);
   },{f,initial,info,origin:clip.timeOrigin,channels,index,head:v.head});
   assert(choice.rank>0&&choice.rank<=3);
   const nearId='#audioNear'+choice.rank;
   assert.equal(await page.getAttribute(nearId,'data-sample'),String(choice.sample));
   await page.click(nearId,{timeout:2500});
   const preview=await page.evaluate(()=>{
    const scope=DoveAudioUI.snapshot({compId:state.compId,projectKey:state.projectKey},'mix');
    return {cue:DoveAudioUI.cue(state),plan:DoveAudioUI.selection(scope,data.info,data.features)};
   });
   assert.equal(preview.plan.lockedSample,undefined);
   assert.equal(preview.plan.rule,'nearest');
   const b=f.candidates.concat(f.details||[]).find(v=>v.sample===choice.sample);
   assert.equal(preview.cue.candidate,Math.round(b.time/fd));
   assert.equal(preview.cue.target,initial.sample===choice.sample?preview.cue.candidate:null);
   await page.click('#audioLock',{timeout:2000});
   if(choice.offset)await page.click(choice.offset<0?'#bMinus':'#bPlus',{timeout:2000});
   for(const button of ['audioHearBefore','audioHear','audioHearAfter'])await page.click('#'+button,{timeout:2500});
   const result=await page.evaluate(()=>{
    const scope=DoveAudioUI.snapshot({compId:state.compId,projectKey:state.projectKey},'mix');
    return {cue:DoveAudioUI.cue(state),records,gestures,
     plan:DoveAudioUI.selection(scope,data.info,data.features),
     offset:Number(document.getElementById('beatOffset').value)};
   });
   assert.equal(result.cue.target,v.label);assert.equal(result.plan.lockedSample,choice.sample);
   assert.equal(result.offset,choice.offset);
   assert.equal(result.records.length,4);assert.deepEqual(result.gestures,[true,true,true,true]);
   const raw=result.records[0],from=Math.max(0,Math.round((b.time-clip.timeOrigin)*h.rate)-Math.round(h.rate*.06));
   assert.equal(raw.sample,from);assert.equal(raw.sr,h.rate);
   assert.equal(raw.first,pcm[0][from]);assert(raw.span>0&&raw.span<=.42);
   result.records.slice(1).forEach((x,k)=>{
    const sample=Math.round(((v.label+k-1)*fd-clip.timeOrigin)*h.rate);
    assert.equal(x.sr,h.rate);assert.equal(x.sample,sample);
    assert.equal(x.first,pcm[0][sample]);
    assert(x.span>0&&x.span<=.42);
   });
   const options={...source.manual,...result.plan,offsetFrames:result.offset};
   const final=audio.plan(context,timing.eligible(f,options),options);
   assert.equal(Math.round(final.peak/fd),v.label);
   const moved=await page.evaluate(()=>{state.frame++;return {cue:DoveAudioUI.cue(state),stamp:document.getElementById('audioStamp').textContent};});
   assert.deepEqual(moved,{cue:null,stamp:''});
   results.push({name:c.name,criterion,head:v.head,expected:v.label,previous:v.automatic,choice,
    preview,selected:result.cue,sourceWindowStart:v.a,clipOrigin:clip.timeOrigin,records:result.records,verified:final});
  }
  assert.deepEqual(issues,[]);
  const out={inputSha:sha(read(input)),testSha:sha(read(__filename)),uiSha:sha(read(path.resolve(__dirname,'../Dove/js/audio-ui.js'))),
   browser:browser.version(),offline:true,muted:true,selectedAfterLabels:true,host:'none',
   cases:results.length,auditions:results.length*4,issues,results};
  fs.writeFileSync(dest,JSON.stringify(out,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({...out,results:undefined}));
 }finally{
  if(browser)await browser.close();
  await scratch.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
