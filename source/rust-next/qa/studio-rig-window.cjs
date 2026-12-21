'use strict';
// Only the synthetic, hash-locked labels-v1 movie. An independently created
// headless browser serves one fixture URL. Never opens a normal window, reads
// the desktop, changes the system display or contacts the host.
const {fs,path,A,sha,read,write,child,current}=require('./legacy-plan.cjs');
const {stats}=require('./studio-rig-latency.cjs'),cp=require('node:child_process');
const labelSHA='a3e34456369af2d6392494a7b9123118ae470b49f01f78b4fb4796867d70483c';
const movieSHA='1f31adcd8b1ba7834342f2cd43464e6a451e5e9485c087a450e89a5c4af16a4e';
const source=child(current,'gop-audit/labels-v1');
const browser='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const hash=f=>sha(fs.readFileSync(f)),round=x=>Math.round(x*1000)/1000;
function page(){
 const src=document.querySelector('#source'),img=document.querySelector('#peakFrame'),action=document.querySelector('#play');
 const surface=document.createElement('canvas');surface.width=640;surface.height=360;
 const ctx=surface.getContext('2d',{alpha:false});
 let serial=0;
 const two=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const once=(el,type)=>new Promise(done=>el.addEventListener(type,done,{once:true}));
 function box(){
  const q=img.getBoundingClientRect(),s=getComputedStyle(img),r=Math.min(q.width/img.naturalWidth,q.height/img.naturalHeight);
  const iw=img.naturalWidth*r,ih=img.naturalHeight*r,x=q.x+(q.width-iw)/2,y=q.y+(q.height-ih)/2;
  const hits=[];
  for(const f of [.08,.5,.92])for(const g of [.08,.5,.92])hits.push(document.elementFromPoint(x+iw*f,y+ih*g)===img);
  return {natural:[img.naturalWidth,img.naturalHeight],box:[q.x,q.y,q.width,q.height],content:[x,y,iw,ih],
   fit:s.objectFit,objectPosition:s.objectPosition,dpr:devicePixelRatio,viewport:[innerWidth,innerHeight],scale:visualViewport.scale,
   hits:hits.filter(Boolean).length,visible:!document.hidden&&s.visibility==='visible'&&s.display!=='none'&&Number(s.opacity)===1,
   contained:x>=0&&y>=0&&x+iw<=innerWidth&&y+ih<=innerHeight};
 }
 window.probeRect=box;
 window.changeOcclusion=async kind=>{
  document.querySelector('#veil').style.display=kind==='veil'?'block':'none';
  img.style.visibility=kind==='hidden'?'hidden':'visible';
  await two();return box();
 };
 window.done=false;
 window.movieReady=new Promise((ok,fail)=>{
  if(src.readyState>=2)ok();
  else{
   src.addEventListener('loadeddata',ok,{once:true});
   src.addEventListener('error',()=>fail(Error('Synthetic movie not supported '+src.error?.code)),{once:true});
  }
 });
 action.addEventListener('click',e=>{
  const t=performance.now(),record={id:++serial,target:window.probeTarget,t,trusted:e.isTrusted,stamp:e.timeStamp,hidden:document.hidden};
  const now=()=>performance.now()-t;
  window.done=false;window.last=record;
  window.waiting=(async()=>{
   if(!Number.isSafeInteger(record.target)||record.target<0||record.target>959)throw Error('target range');
   action.textContent='Seeking '+record.target;
   requestAnimationFrame(()=>{record.feedback=now();});
   const seek=once(src,'seeked');src.currentTime=(record.target+.25)/30;
   await seek;
   record.seeked=now();record.videoTime=src.currentTime;
   ctx.drawImage(src,0,0);
   const url=surface.toDataURL('image/png');record.raster=now();
   if(serial!==record.id)throw Error('stale seek');
   const ready=once(img,'load');img.src=url;img.dataset.frame=String(record.target);
   await ready;record.load=now();await img.decode();record.decode=now();
   await two();record.afterRAF=now();record.rect=box();
   action.textContent='Seek';window.done=true;return record;
  })();
 });
}
function documentBytes(movie){
 return Buffer.from('<!doctype html><html><head><meta charset="utf-8"><link href="/css/dove.css" rel="stylesheet"><link href="/css/studio.css" rel="stylesheet">'+
  '<style>html,body{margin:0;overflow:hidden}#sample{position:absolute;left:7.5px;right:8px;top:43.25px}#play{position:fixed;left:16px;bottom:16px;width:132px;height:31px;background:#97622c;color:white}'+
  '#veil{position:fixed;pointer-events:none;background:#252931;z-index:9999;inset:0;display:none}#source{display:none}</style></head>'+
  '<body class="studio"><div id="sample"><div id="adjustBody"><div class="screen is-proof"><img alt="QA" id="peakFrame"></div></div></div>'+
  '<button id="play">Seek</button><div id="veil"></div><video id="source" muted preload="auto" src="data:video/mp4;base64,'+
  movie.toString('base64')+'"></video><script>('+page.toString()+')();</script></body></html>');
}
function roi(rect,w,h){
 const [x,y,a,b]=rect.content,[vw,vh]=rect.viewport,s=rect.dpr;
 A(rect.fit==='contain'&&rect.objectPosition==='50% 50%');A.deepEqual(rect.natural,[640,360]);
 A(rect.scale===1&&rect.contained&&[x,y,a,b].every(Number.isFinite)&&x>=0&&y>=0);
 A(Math.abs(w-vw*s)<=.6&&Math.abs(h-vh*s)<=.6,'screenshot size differs from stated device scale');
 const x1=Math.round(x*s),y1=Math.round(y*s),x2=Math.round((x+a)*s),y2=Math.round((y+b)*s);
 A(x2<=w&&y2<=h&&x2-x1>=128&&y2-y1>=72);
 return [x1,y1,x2-x1,y2-y1];
}
function gate(r){
 const m=r.mark,b=r.rect;
 return m.trusted&&!m.hidden&&b.visible&&b.hits===9&&b.contained&&r.decode.code==='ok'&&
  r.claim===r.decode.index&&r.claim===m.target&&m.id===r.observed&&m.afterRAF<=r.upper&&r.lower<=r.upper;
}
const targets=[959,721,720,719,481,480,479,241,240,239,0,1,619,136,803,447,300,541,858,67];
function plan(mode){
 A(['pilot','full'].includes(mode));const entries=[];
 const screens=mode==='pilot'?[[620,414]]:[[620,414],[330,414]];
 const ds=mode==='pilot'?[1.25]:[1,1.25,1.5,1.75,2];
 for(const [w,h]of screens){
  for(const dpr of (w===620?ds:ds.slice().reverse())){
   const seq=(mode==='pilot'?targets.slice(0,4):targets.slice());
   if(entries.length%2===1)seq.reverse();
   if(entries.length&&entries.at(-1).seq.at(-1)===seq[0])seq.push(seq.shift());
   entries.push({w,h,dpr,seq});
  }
 }
 return entries;
}

const decoder=String.raw`
import sys,importlib.util,re,json,subprocess,hashlib
from pathlib import Path
f=Path(sys.argv[1]).resolve(strict=True)
assert f.name=='gop-display.py'
spec=importlib.util.spec_from_file_location('window_check',f)
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
kit=d.kit;np=kit.np
root=Path(sys.argv[2]).resolve(strict=True)
assert root.parent==(kit.LEDGER/'studio/rig').resolve(strict=True)
assert re.fullmatch(r'screen-[a-z][a-z0-9-]{1,20}',root.name)
ff=kit.DEFAULT
assert kit.digest(d.MEDIA/'manifest.json')==d.MEDIA_SHA
manifest=json.loads((d.MEDIA/'manifest.json').read_bytes())
assert kit.digest(ff)==manifest['ffmpegSHA256']
groups=json.load(sys.stdin);res={}
for group in groups:
    data=bytearray()
    for pic in group['rows']:
        assert re.fullmatch(r'[a-z0-9-]{3,44}\.png',pic['file'])
        img=root/pic['file']
        assert img.resolve(strict=True).parent==root and not img.is_symlink()
        chunk=img.read_bytes()
        assert len(chunk)<=1024*1024 and hashlib.sha256(chunk).hexdigest()==pic['sha']
        data.extend(chunk)
    x,y,w,h=d.bounds(','.join(map(str,group['roi'])),*group['size'])
    vf=f'crop={w}:{h}:{x}:{y}:exact=1,scale={d.W}:{d.H}:flags=bilinear,format=rgb24'
    cli=[*kit.common(ff),'-protocol_whitelist','pipe','-f','image2pipe','-vcodec','png','-i','pipe:0','-map','0:v:0',
         '-vf',vf,'-fps_mode','passthrough','-threads','1','-f','rawvideo','pipe:1']
    proc=subprocess.run(cli,input=data,capture_output=True,timeout=65,check=True)
    raw=np.frombuffer(proc.stdout,dtype='uint8').reshape(len(group['rows']),d.H,d.W,3)
    for pic,pixels in zip(group['rows'],raw):
        idx,reason,contrast,balance=d.readcode(pixels)
        res[pic['key']]=dict(index=idx,code=reason,minContrast=contrast,balance=balance)
print(json.dumps(res))
`;
function decode(root,rows){
 const groups=new Map();
 for(const r of rows){
  const key=r.size.join('x')+'x'+r.roi.join('x');
  if(!groups.has(key))groups.set(key,{roi:r.roi,size:r.size,rows:[]});
  groups.get(key).rows.push({key:r.key,file:r.file,sha:r.sha});
 }
 const q=cp.spawnSync('python',['-B','-I','-c',decoder,child(__dirname,'gop-display.py'),root],{
  windowsHide:true,timeout:180000,encoding:'utf8',input:JSON.stringify([...groups.values()]),
  env:{...process.env,OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1'}});
 if(q.error)throw q.error;
 A.equal(q.status,0,q.stderr.slice(-860));
 const results=JSON.parse(q.stdout);A.equal(Object.keys(results).length,rows.length);
 return rows.map(r=>{A(results[r.key]);const z={...r,decode:results[r.key]};return {...z,accepted:gate(z)};});
}
function aggregate(rows){
 const groups=new Map();
 for(const r of rows)if(r.kind==='target'){
  const key=r.rect.viewport.join('x')+'-'+r.rect.dpr;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);
 }
 return [...groups.entries()].map(([key,a])=>{
  const metric=f=>stats(a.map(f));const physical=a[0].roi;
  const timing=Object.fromEntries(['feedback','seeked','raster','load','decode','afterRAF'].map(k=>[k,metric(r=>r.mark[k])]));
  return {key,physical,n:a.length,accepted:a.filter(x=>x.accepted).length,wrong:a.filter(x=>x.decode.index!=null&&x.decode.index!==x.claim).length,
    unavailable:a.filter(x=>x.decode.index==null).length,first:a[0].mark.seeked,timing,sampledByMs:metric(r=>r.upper)};
 });
}
async function capture(root,record,fixture){
 const {run}=require('../studio-test/edge.cjs'),rows=record.rows=[];
 await run(async p=>{
  record.browser=p.browserVersion;
  const timeout=ms=>'new Promise((_,fail)=>setTimeout(()=>fail(Error("loading timeout")),'+ms+'))';
  await p.js('Promise.race([movieReady,'+timeout(12000)+']).then(()=>true)');
  record.source=await p.js('(()=>{const v=document.querySelector("#source");return [v.videoWidth,v.videoHeight,v.duration]})()');
  A.deepEqual(record.source,[640,360,32]);
  let previous=0;
  for(const [k,job] of plan(record.mode).entries()){
   await p.size(job.w,job.h,job.dpr);
   for(const [idx,target] of job.seq.entries()){
    await p.js('window.probeTarget='+target+';true');await p.click('#play');
    const mark=await p.js('Promise.race([waiting,'+timeout(12000)+'])');
    A.equal(mark.id,previous+1);previous=mark.id;A.equal(mark.target,target);A(mark.trusted&&!mark.hidden);
    async function shot(kind,claim,rect){
     const key='s'+k+'-'+idx+'-'+kind;
     const lower=await p.js('performance.now()-last.t');
     const snap=await p.call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
     const [upper,observed]=await p.js('[performance.now()-last.t,last.id]');
     const data=Buffer.from(snap.data,'base64'),size=[data.readUInt32BE(16),data.readUInt32BE(20)],physical=roi(rect,...size);
     const file=key+'.png';fs.writeFileSync(child(root,file),data,{flag:'wx'});
     A.equal(rect.dpr,job.dpr);A.deepEqual(rect.viewport,[job.w,job.h]);
     rows.push({key,kind,claim,mark,rect,size,roi:physical,lower,upper,observed,file,sha:sha(data)});
    }
    await shot('target',target,mark.rect);
    if(idx===0){
     const correct=rows.at(-1);
     rows.push({...correct,kind:'stale',key:correct.key+'-stale',claim:(target+1)%960,mark:{...mark,target:(target+1)%960}});
     if(job.dpr!==1){
      const bad=mark.rect.content.map(Math.round);
      rows.push({...correct,key:correct.key+'-css',kind:'wrong-units',roi:bad});
     }
     for(const kind of ['veil','hidden']){
      const rc=await p.js('changeOcclusion('+JSON.stringify(kind)+')');await shot(kind,target,rc);
     }
     await p.js('changeOcclusion("off")');
    }
   }
  }
 },fixture);
}
function verifyRows(record,root){
 const rows=decode(root,record.rows),result=aggregate(rows);
 const misses=rows.filter(x=>x.kind==='target'?!x.accepted:x.accepted),negative=rows.filter(x=>x.kind!=='target');
 return {schema:'dove-rig-window-1',time:new Date().toISOString(),mode:record.mode,marks:record.marks,
  browser:record.browser,synthetic:true,rows,result,source:record.source,
  notes:['Headless CDP emulated device scale, a private movie URL and existing Dove CSS. No AE, actual display change or desktop recording.',
   'Browser seek to synthetic PNG to img.decode() to two rAF callbacks. Neither rAF callback proves visible pixels.',
   'The compositor screenshot was requested between lower and upper milliseconds after this single trusted click. Neither is a hardware presentation timestamp.',
   'Every synthetic negative is preserved. Stale means a deliberately wrong frame claim. An opaque pointer-events:none veil defeats hit testing alone.'],
  failures:misses.map(x=>x.key),controls:negative.length,acceptedControls:negative.filter(x=>x.accepted).length};
}
async function main([mode,tag,...rest]){
 A(!rest.length&&['pilot','full','verify'].includes(mode));A.match(tag,/^[a-z][a-z0-9-]{1,20}$/);
 const parent=child(current,'studio/rig',true),root=child(parent,'screen-'+tag);
 const f=child(root,'capture.json'),summary=child(root,'summary.json');
 const file=child(source,'long-gop.mp4'),manifest=child(source,'manifest.json');
 A.equal(hash(manifest),labelSHA);A.equal(hash(file),movieSHA);A.equal(read(manifest).files['long-gop.mp4'],movieSHA);
 const js=child(__dirname,'gop-display.py'),css=path.resolve(__dirname,'../Dove/css');
 const marks={movie:movieSHA,manifest:labelSHA,display:hash(js),driver:hash(__filename),fixture:hash(child(__dirname,'gop-fixture.py')),
  base:hash(child(css,'dove.css')),studio:hash(child(css,'studio.css'))};
 if(mode!=='verify'){
  A(!fs.existsSync(root),'fresh evidence name required');fs.mkdirSync(root);
  const temp=child(root,'temp',true),record={mode,marks,path:'synthetic HTML video only',started:new Date().toISOString()};
  Object.assign(process.env,{TEMP:temp,TMP:temp,DOVE_STUDIO_EVIDENCE:root,STUDIO_BROWSER:browser,STUDIO_SAMPLE:'1'});
  const media=new Map([['img/qa/index.html',documentBytes(fs.readFileSync(file))]]);
  try{await capture(root,record,{standalone:true,initialSize:[620,414],kind:'synthetic-window',media});}
  catch(error){write(child(root,'interrupted.json'),{...record,reason:error.message.slice(0,350)});throw error;}
  record.ended=new Date().toISOString();write(f,record);
 }
 const record=read(f);A.equal(record.marks.display,marks.display);A.equal(record.marks.movie,marks.movie);
 const out=verifyRows(record,root);
 if(mode==='verify'){
  const prior=read(summary);A.deepEqual(out.rows,prior.rows);A.deepEqual(out.result,prior.result);
 }else write(summary,out);
 for(const q of out.result)console.log(q.key,q.physical.join(','),q.accepted+'/'+q.n,'wrong',q.wrong,'seek',q.timing.seeked.median,'capture by',q.sampledByMs.median);
 console.log(out.browser,'negative accepted',out.acceptedControls+'/'+out.controls,'disagreements',out.failures.length,hash(summary));
 if(out.failures.length)process.exitCode=2;
}
module.exports={roi,gate,aggregate,plan,verifyRows};
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(String(e.stack).slice(0,720));process.exitCode=1;});
