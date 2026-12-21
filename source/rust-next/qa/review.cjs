"use strict";
const fs=require("fs"),p=require("path"),{pathToFileURL}=require("url");
const {chromium}=require(p.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core'));
const [prev,out]=process.argv.slice(2),dir=p.join(prev,"review-local"),file=f=>pathToFileURL(f).href;
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const b=await chromium.launch({executablePath:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true,args:["--mute-audio","--disable-background-networking","--disable-sync","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--autoplay-policy=no-user-gesture-required"]});
 try{
 const data=[],page=await b.newPage({viewport:{width:1280,height:840}});
 await page.route(/^https?:/,r=>r.abort());
 const snap=async name=>page.screenshot({path:p.join(out,name+'.jpg'),quality:88});
 await page.goto(file(p.resolve("德芙-接手与画面对照.html")),{waitUntil:'domcontentloaded'});
 for(const [n,sel] of [['shots',null],['theater','[data-pane=theater]'],['roof','#openGhost'],['dial','#openGain']]){
  try{if(sel)await page.locator(sel).first().evaluate(e=>e.click());await page.waitForTimeout(720);await snap(n);}catch(e){console.warn(e.message)}
 }
 await page.evaluate(()=>{const el=Array.from(document.querySelectorAll('button')).find(x=>x.textContent==='同光看运动');if(el)el.click()});
 await page.waitForTimeout(390);await snap('retime');
 async function play(name,sel){
  const r=await page.evaluate(async ({name,sel})=>{
   const v=document.querySelector(sel);if(!v)throw Error("no video "+sel);
   v.muted=true;v.loop=false;v.playbackRate=1;v.currentTime=0;
   const t=performance.now(),d=[];let k;
   if(v.requestVideoFrameCallback){function got(now,m){d.push([now-t,m.mediaTime,m.presentedFrames]);k=v.requestVideoFrameCallback(got)}k=v.requestVideoFrameCallback(got)}
   const done=new Promise((ok,no)=>{v.addEventListener('ended',ok,{once:true});v.addEventListener('error',()=>no(Error(v.error.message)),{once:true});setTimeout(()=>no(Error("video timeout "+v.currentTime)),70000)});
   await v.play();await done;if(k)v.cancelVideoFrameCallback(k);
   const st=v.getVideoPlaybackQuality();
   return {name,rate:v.playbackRate,duration:v.duration,took:(performance.now()-t)/1000,width:v.videoWidth,height:v.videoHeight,total:st.totalVideoFrames,dropped:st.droppedVideoFrames,callbacks:d};
  },{name,sel});data.push(r);console.log(name,r.total,r.dropped,r.took);fs.writeFileSync(p.join(out,'play.json'),JSON.stringify(data));
 }
 await page.goto(file(p.join(dir,'motion-469-score.mp4')),{waitUntil:"domcontentloaded"});await play("过弯","video");
 await page.goto(file(p.join(dir,'夜行-按需对照.html')),{waitUntil:"domcontentloaded",timeout:90000});
 await page.waitForFunction(()=>document.querySelector('#nightMovie')?.readyState>=2,null,{timeout:30000});await snap('night');await play("夜行","#nightMovie");
 }finally{await b.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
