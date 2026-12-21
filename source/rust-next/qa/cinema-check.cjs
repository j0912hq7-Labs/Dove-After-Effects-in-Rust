'use strict';
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),{pathToFileURL}=require('url');
const {chromium}=require(p.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core'));
const [file,out,count]=process.argv.slice(2);
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const b=await chromium.launch({executablePath:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true,args:["--mute-audio","--disable-background-networking","--disable-sync","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--autoplay-policy=no-user-gesture-required"]});
 try{
  const data=[],errors=[],page=await b.newPage({viewport:{width:1280,height:840},acceptDownloads:true});
  page.setDefaultTimeout(12500);await page.route(/^https?:/,r=>r.abort());page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(pathToFileURL(file).href);const snap=async name=>page.screenshot({path:p.join(out,name+'.jpg'),quality:89});
  a.equal(await page.locator('#list button').count(),+count);
  for(let i=0;i<+count;i++){
   if(i)await page.click('#advance');
   await page.waitForFunction(()=>v.readyState>=3&&!v.seeking&&v.videoWidth===2*c.width);
   a.ok(await page.isHidden('#key'));
   const play=await page.evaluate(async()=>{
     v.loop=false;const wall=performance.now(),samples=[];
     let cb;function capture(t,m){samples.push([m.mediaTime,m.presentedFrames,t-wall]);cb=v.requestVideoFrameCallback(capture)}
     cb=v.requestVideoFrameCallback(capture);
     const wait=new Promise((res,rej)=>{v.addEventListener('ended',res,{once:true});setTimeout(()=>rej(Error('playback timeout')),10000)});
     document.getElementById('play').click();await wait;v.cancelVideoFrameCallback(cb);
     const st=v.getVideoPlaybackQuality();
     return {rate:v.playbackRate,time:performance.now()-wall,total:st.totalVideoFrames,drop:st.droppedVideoFrames,duration:v.duration,n:card.last-card.first+1,samples};
   });
   a.equal(play.rate,1);a.ok(play.total>=play.n-1);a.ok(play.time>play.duration*810);
   await page.keyboard.press('p');await page.waitForFunction(()=>!v.seeking&&frame===card.peak);
   await page.keyboard.press('ArrowLeft');await page.waitForFunction(()=>!v.seeking&&frame===card.peak-1);
   await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>!v.seeking&&frame===card.peak);
   const state=()=>page.evaluate(()=>[mode,frame,v.currentTime]);const t=await state();a.equal(t[0],'a');
   await page.keyboard.press('2');const u=await state();a.deepEqual(u,['b',t[1],t[2]]);
   await page.keyboard.down('a');a.deepEqual(await state(),t);await page.keyboard.up('a');a.deepEqual(await state(),u);
   await page.keyboard.press('3');a.deepEqual(await state(),['ab',t[1],t[2]]);
   await page.click('#votes [data-vote="same"]');await page.click('#reveal');a.ok(await page.isVisible('#key'));
   const key=await page.evaluate(()=>card.key);await snap(key);
   data.push({key,play,state:u,labels:await page.locator('#map').innerText()});
   fs.writeFileSync(p.join(out,'report.json'),JSON.stringify({testOnly:true,errors,data},null,1));
   console.log(key,play.total,play.drop,Math.round(play.time));
  }
  await page.selectOption('#rate','0.5');a.equal(await page.evaluate(()=>v.playbackRate),.5);
  await page.selectOption('#rate','0.25');a.equal(await page.evaluate(()=>v.playbackRate),.25);
  const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#export')]);
  const record=JSON.parse(fs.readFileSync(await dl.path()));a.equal(record.entries.length,+count);
  a.ok(record.entries.every(x=>x.blind&&x.vote==='same'&&x.versions.length===2));
  await page.click('#shuffle');a.ok(await page.isHidden('#key'));
  await page.setViewportSize({width:355,height:729});a.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=355));
  await snap('small');a.deepEqual(errors,[]);console.log('playback transport ok, all votes synthetic');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
