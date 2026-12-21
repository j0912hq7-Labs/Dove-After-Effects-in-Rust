'use strict';
// This driver reads a pre-registered selection, never the annotations. Each
// run consumes a new isolated shot and one flash. No write intent is replayed.
const C=require('./controls.cjs'),{fs,id,out,cfg,path,assert:a,probe,js,focus,until,click,wait,main,literal}=C;
const crypto=require('node:crypto'),png=require('../Dove/js/png.js'),template=require('./audio-fixture.cjs'),gesture=require('./audio-audit-gesture.cjs');
const [op,label,key,offsetString]=process.argv.slice(3);
const home=String.raw`C:\DoveLab\RN20261219`,content=cfg.content,
 original='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f',
 seal='43cf0560b5f5ab45ebd67bdb4ba361dec83e2655186ec2d407c84f60d4a03719';
a.equal(process.env.DOVE_WRITE_LOCAL,'1');a.equal(process.env.DOVE_LAB,home);a.equal(id,'ae501');
a.match(content,/^[a-f0-9]{8}$/);a.equal(out,path.join(home,id));a.equal(cfg.fixture,path.join(out,'fixture.aep'));
a(['status','run','preflight'].includes(op));a.match(label,/^mu[0-9]{2,3}$/);a.match(key,/^C0[1-8]$/);a.match(offsetString,/^(-1|0|1)$/);
const offset=Number(offsetString),data=path.join(path.dirname(cfg.officialProof),'audio-audit','blind-03b9e0b5');
const dir=path.join(cfg.proof,'audio-blind',content,label);
function folder(d){const s=fs.lstatSync(d);a(s.isDirectory()&&!s.isSymbolicLink());a.equal(fs.realpathSync.native(d).toLowerCase(),d.toLowerCase());}
function file(f){const s=fs.lstatSync(f);a(s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<80*1024*1024);return fs.readFileSync(f);}
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),digest=f=>sha(file(f)),now=()=>new Date().toISOString();
const read=f=>JSON.parse(file(f));
function save(stage,value){a.match(stage,/^[a-z0-9-]+$/);folder(dir);fs.writeFileSync(path.join(dir,stage+'.json'),JSON.stringify({at:now(),content,label,key,offset,value},null,1),{flag:'wx'});}
a.equal(digest(cfg.fixture),original);
for(const d of [home,out,cfg.proof,cfg.temp,data,path.join(data,'ae')])folder(d);
const sealPath=path.join(data,'forecast-seal.json');a.equal(digest(sealPath),seal);
const sealed=read(sealPath).files,forecast=path.join(data,'ae-expected.json');a.equal(digest(forecast),sealed['ae-expected.json']);
const forecastData=read(forecast);a.deepEqual([forecastData.pointer,forecastData.fps,forecastData.frames,forecastData.sampleRate],[120,30,240,44100]);
const s=forecastData.clips.find(v=>v.tag===key);a(s&&s.clip==='ae/'+key+'.wav'&&s.sha256===sealed[s.clip]);
const wav=path.join(data,s.clip),bytes=file(wav);a.equal(sha(bytes),s.sha256);a.equal(bytes.length,44100*8*2*2+44);
a.equal(bytes.toString('ascii',0,4),'RIFF');a.deepEqual([20,22,24,34].map(n=>n===24?bytes.readUInt32LE(n):bytes.readUInt16LE(n)),[1,2,44100,16]);
const audio=Object.fromEntries(Object.entries(cfg.installed).filter(([f])=>/audio[.\-]/.test(f)));
for(const [k,want]of Object.entries(audio)){
 a.equal(digest(path.join(home,'backup','03b9e0b5','Dove',k)),want,k);
 a.equal(digest(path.join(cfg.extension,k)),want,k);
}
a.equal(Object.keys(audio).length,9);
const name='__DoveAudioQA_'+id+'_'+content+'_'+label+'_'+key,mark=name+' @ '+content;
const old=template.make(id,'v2-anti-exact',content,()=>wav);
const change=(code,x,y,count=1)=>{a.equal(code.split(x).length,count+1,x);return code.split(x).join(y);};
let create=old.create.split(old.name).join(name);
for(const [from,to,n]of [
 ['"tag":"anti"','"tag":"'+key+'"'],['cut=37/30','cut=120/30'],['f.length!==4032044','f.alias||f.length!=='+bytes.length],
 ['640,360,1,21,30)','640,360,1,8,30)',3],['qa.displayStartTime=3603.6;','qa.displayStartTime=0;cut=120*qa.frameDuration;'],
 [',640,360,1,21);',',640,360,1,8);',2],[',40,28,1,21);',',40,28,1,8);',2],['for(j=0;j<=21;j++)','for(j=0;j<=8;j++)'],
 ['b.outPoint=21;','b.outPoint=qa.duration;'],['l.outPoint=21;','l.outPoint=qa.duration;']
])create=change(create,from,to,n);
const need=change(old.requireCase.split(old.name).join(name),'!==630','!==240');
const readCode=old.read.split(old.name).join(name);
const baseMark='if(g.DoveContent!=='+literal(content)+'||c.numLayers!==47||p.renderQueue.rendering||p.renderQueue.numItems||Math.round(c.time/fd)!==61)throw Error("wrong base");';
a(create.includes(mark));a(need.includes(mark));
const panelExpr='(()=>{const p='+gesture.panel+',s=DoveStudioState(),d=DovePanelInfo();p.silk=s.silk;p.shake=document.getElementById("shakeSwitch").getAttribute("aria-checked")==="true";p.bound=s.bound&&s.bound.targetId;p.unsettled=DoveTransport.unsettled().length;p.pending=DoveRust.details().pending;p.err=d.err||"";return p;})()';
const screen=()=>js(panelExpr);
const get=()=>probe(baseMark+readCode,{quiet:true});
const settle=async()=>{await until('!DoveStudioState().busy&&!DoveStudioState().uncertain&&!DovePanelInfo().progress&&!DoveTransport.unsettled().length&&!DoveRust.details().pending',40000);
 const p=await screen();a(p.connected&&p.alive&&!p.busy&&!p.progress&&!p.editing&&!p.uncertain&&!p.locked&&!p.err&&!p.unsettled&&!p.pending);a.equal(p.content,content);return p;};
const guard=h=>baseMark+need+'if(!p.activeItem||p.activeItem.id!==qa.id||qa.id!=='+h.id+'||qa.comment!=='+literal(mark)+'||Math.round(qa.time/qa.frameDuration)!==120)throw Error("wrong live target");';
function eqRoot(before,after){a.deepEqual(after.original,before.original);a.equal(after.originalTime,before.originalTime);a.deepEqual(after.queue,before.queue);a(!after.rendering);}
function shot(b,h){
 eqRoot(b,h);a(h.id>2&&h.active===h.id&&h.name===name&&h.activeComment===mark&&h.frame===120&&Math.abs(h.fd-1/30)<1e-10&&h.origin===0);
 a.equal(h.source.length,3);a.equal(h.source.filter(v=>v.shot&&v.precomp).length,2);
 const a1=h.source.find(v=>v.name===name+'_A'),b1=h.source.find(v=>v.name===name+'_B'),m=h.source.find(v=>v.name===name+'_'+key);
 a(a1&&b1&&a1.source!==b1.source&&Math.round(a1.to/h.fd)===120&&Math.round(b1.from/h.fd)===120);
 a(m&&m.heard&&m.locked&&m.hasAudio&&!m.remapped&&m.start===0&&m.from===0&&Math.abs(m.to-8)<.00001&&m.stretch===100);
 a.equal(h.source.filter(v=>v.hasAudio&&v.heard).length,1);
}
function watch() {
 const seen=new Set(),headers=new Map(),warnings=[];
 function readOne(n) {
  let fd;
  try{
   if(!n||headers.has(n)||!/^DoveAudio-[a-f0-9]{32}$/.test(n))return;
   seen.add(n);const d=path.join(cfg.temp,n);folder(d);
   for(const k of fs.readdirSync(d)){
    if(!/^[\w.-]+\.(wav|aiff?)$/i.test(k))continue;
    const f=path.join(d,k),st=fs.lstatSync(f);if(!st.isFile()||st.isSymbolicLink()||st.size<44)continue;
    const b=Buffer.alloc(1024);fd=fs.openSync(f,'r');const bytes=fs.readSync(fd,b,0,b.length,0);fs.closeSync(fd);fd=undefined;
    const buf=b.subarray(0,bytes);let rate=null;
    if(buf.toString('ascii',0,4)==='RIFF'){
     let i=buf.indexOf('fmt ');if(i>0&&i+16<bytes)rate=buf.readUInt32LE(i+12);
    } else if(buf.toString('ascii',0,4)==='FORM'){
     let i=buf.indexOf('COMM');if(i>0&&i+26<bytes)rate=(buf.readUInt32BE(i+18)+buf.readUInt32BE(i+22)/4294967296)*2**(buf.readUInt16BE(i+16)-16383-31);
    }
    if(Number.isInteger(rate)&&rate>=8000&&rate<=96000)headers.set(n,{k,rate});
   }
  }catch(e){if(!['ENOENT','EBUSY','EPERM','EACCES'].includes(e.code)&&warnings.length<3)warnings.push(e.message);}
  finally{if(fd!==undefined)fs.closeSync(fd);}
 }
 const watcher=fs.watch(cfg.temp,(ev,name)=>{if(name)readOne(name.split(/[\\/]/)[0]);});
 watcher.on('error',e=>warnings.push(e.message));
 const tick=setInterval(()=>{for(const n of seen)readOne(n);},24);
 return ()=>{clearInterval(tick);watcher.close();return {seen:[...seen],remaining:[...seen].filter(n=>fs.existsSync(path.join(cfg.temp,n))),headers:[...headers],warnings};};
}
async function hint(on) {
 const result=await js('(()=>{const p=document.getElementById("audioPick");if(!p||p.options[p.options.length-1].value!=="hints")return false;p.focus({preventScroll:true});return document.activeElement===p;})()');
 if(!result)return null;
 for(const type of ['rawKeyDown','keyUp'])await C.call('Input.dispatchKeyEvent',{type,key:'End',code:'End',nativeVirtualKeyCode:35,windowsVirtualKeyCode:35,modifiers:0});
 await until('(()=>{const u=document.getElementById("audioPick");return u.options[u.options.length-1].textContent==='+literal(on?'隐藏节拍提示':'查看节拍提示')+'})()',15000);
 return settle();
}
async function frames(stage,target,h) {
 const rows=[];
 for(let i=target-2;i<=target+2;i++){
  a.ok(Number.isSafeInteger(i)&&i>0&&i<239);
  const id=stage+'-'+i,f=path.join(dir,id+'.png');
  a(!fs.existsSync(f));save(id+'-intent',{file:f,frame:i,scene:h.id,live:h.live});
  const result=await probe(guard(h)+'var dest=new File('+literal(f.replace(/\\/g,'/'))+');if(dest.exists)throw Error("prior shot");qa.saveFrameToPng('+i+'*qa.frameDuration,dest);return {frame:'+i+',id:qa.id};',{quiet:true});
  a.deepEqual(result,{frame:i,id:h.id});
  let img=null,b,time=Date.now()+50000;
  while(Date.now()<time){
   try{if(fs.existsSync(f)&&fs.statSync(f).size>64){b=file(f);if(png.complete(b)){img=png.decode(b);break;}}}
   catch(e){if(!['EBUSY','ENOENT','EPERM','EACCES'].includes(e.code))throw e;}
   await wait(65);
  }
  a(img,'PNG not ready, preserve the original intent');
  a.deepEqual([img.width,img.height,img.channels,img.depth],[640,360,4,8]);let sum=0,alpha=0;
  const d=img.data;
  for(let x=0;x<d.length;x+=4){sum+=.2126*d[x]+.7152*d[x+1]+.0722*d[x+2];if(d[x+3]!==255)alpha++;}
  const metric={frame:i,file:path.basename(f),sha:sha(b),luma:sum/(d.length/4),alpha};
  save(id+'-ack',{result,metric});rows.push(metric);
 }
 return rows;
}
async function go(){
 const beg=await settle(),base=await get();
 if(op==='status'){
  console.log(JSON.stringify({content,label,active:base.active,qa:base.id,source:base.source,live:base.live,frame:beg.frame,settings:beg.saved,cue:beg.cue,pick:beg.pick,progress:beg.progress,dir:fs.existsSync(dir)?fs.readdirSync(dir):null}));return;
 }
 const start=await C.ready();
 a.equal(start.items,85);a.equal(start.layers,47);a.equal(start.frame,61);a.equal(start.instances.length,0);
 a.equal(await C.signature(),file(path.join(out,'layer-signature.txt')).toString('utf8'));
 a(!base.id&&base.active===2&&beg.comp===2&&beg.frame===61&&!base.rendering&&!base.queue.length);
 a(!beg.bound&&!beg.cue&&!beg.beat&&!beg.shake&&!beg.silk&&!beg.saved.auto&&beg.saved.frames===12&&beg.page==='library'&&beg.offset===0&&beg.source==='mix');
 a.equal(beg.temp,cfg.temp);a.equal(beg.scope,'full');
 for(const d of [path.dirname(path.dirname(dir)),path.dirname(dir)]){if(!fs.existsSync(d))fs.mkdirSync(d);folder(d);}
 fs.mkdirSync(dir);folder(dir);
 const epoch=beg.project;
 save('create-intent',{script:digest(__filename),template:digest(require.resolve('./audio-fixture.cjs')),base,beg,seal,forecast:sealed['ae-expected.json'],audio,wav,hash:s.sha256,create:sha(create),original});
 const r=await probe(baseMark+'if(p.dirty||p.numItems!==85||!p.activeItem||p.activeItem.id!==2||g.DoveRustHost.epoch()!=='+literal(epoch)+')throw Error("not a clean base");'+create,{quiet:true});
 save('create-ack',r);a(r.id>2&&r.layers===3&&r.frame===120&&r.name===name);
 await focus();await until('DoveStudioState().compId==='+r.id+'&&DoveStudioState().frame===120&&!DoveStudioState().busy',30000);
 const clean=await get(),p=await settle();shot(base,clean);a.equal(clean.id,r.id);a(!clean.live.length&&!p.cue&&!p.bound);a.equal(epoch,p.project);
 save('analyze-intent',{clean,p});
 const finish=watch();let temp;
 try{
  await click('#beatSwitch');await until('DoveStudioState().beat&&!DoveStudioState().busy',13000);
  await click('#audioReload');await until('Array.from(document.getElementById("audioSource").options).some(t=>t.value==="mix")&&!DoveStudioState().busy',15000);
  const ready=await settle();a.equal(ready.source,'mix');a(!ready.cue);a.equal(ready.offset,0);
  await click('#audioAnalyze');await until('!!DoveAudioUI.cue(DoveStudioState())&&!DovePanelInfo().progress&&!DoveStudioState().busy',150000);
 }finally{await wait(150);temp=finish();save('analysis-temp',temp);}
 let view=await settle();
 save('analysis-ack',{panel:view,shot:await get()});
 a(!temp.remaining.length&&temp.seen.length===1);a.equal(view.project,epoch);a.equal(view.comp,r.id);a.equal(view.pick,'nearest');
 a(view.beat&&!view.saved.auto&&view.saved.frames===12&&view.offset===0&&view.frame===120);
 a(view.cue&&view.cue.locked===null&&view.cue.windowStart===0&&view.cue.windowEnd===239&&view.cue.candidate===view.cue.target);
 const candidate=view.cue.candidate;a(Number.isInteger(candidate)&&Math.abs(candidate-120)<=6);
 if(key==='C06'&&offset===0){
  save('hints-intent',view);const shown=await hint(true);save('hints-shown',shown);
  if(shown){a.deepEqual(shown.cue,view.cue);const hidden=await hint(false);save('hints-hidden',hidden);a.deepEqual(hidden.cue,view.cue);}
 }
 const target=candidate+offset;
 if(offset!==0){
  save('offset-intent',{offset,target});await click(offset<0?'#bMinus':'#bPlus');
  await until('Number(document.getElementById("beatOffset").value)==='+offset+'&&!DoveStudioState().busy',13000);
  const moved=await settle();save('offset-ack',moved);a.equal(moved.cue.target,target);a.equal(moved.cue.candidate,candidate);
 }
 const before=await get();a.deepEqual(before,clean);
 const raw=await frames('before',target,clean);
 const poised=await settle();a.equal(poised.cue.target,target);a(!poised.bound);
 save('flash-intent',{target,poised,raw});const release=watch();let touched;
 try{
  await click('[data-card="flash"]');
  await until('DoveStudioState().bound&&!DovePanelInfo().progress&&!DoveStudioState().busy',165000);
 }finally{await wait(130);touched=release();save('flash-temp',touched);}
 const done=await settle(),after=await get();save('flash-ack',{panel:done,after});
 shot(base,after);a.equal(after.id,r.id);a.equal(after.live.length,1);
 const m=after.live[0],t=m.timing;a(m.active&&m.preset==='flash'&&t&&t.synced);
 a.equal(t.candidateFrame,candidate);a.equal(t.offsetFrames,offset);a.equal(t.rule,'nearest');a.equal(t.lockedFrame,null);
 a.equal(t.frames,12);a.equal(m.peakFrame,target);a.equal(Math.round(t.peak/after.fd),target);a.equal(Math.round(t.cut/after.fd),120);
 a.equal(t.basis,'manual');a.equal(touched.remaining.length,0);
 const rate=Math.round(t.sample/t.sampleTime);a.ok(rate>=8000&&rate<=96000&&Math.abs(t.sample/rate-t.sampleTime)<.000001);
 for(const [,h] of [...temp.headers,...touched.headers])a.equal(h.rate,rate);
 const live=await frames('after',target,after);
 const gain=live.map((q,i)=>({i:q.frame,lift:q.luma-raw[i].luma,alpha:q.alpha,rawAlpha:raw[i].alpha}));
 const max=gain.reduce((v,u)=>u.lift>v.lift?u:v);
 const result={id:after.id,rate,content,key,offset,reference:s.decision.frame,sample:t.sample,seconds:t.sampleTime,quantizationMs:t.quantizationMs,
  candidate,target,peak:m.peakFrame,visual:max.i,gain,aligned:max.i===target,bright:max.lift,frameDelta:candidate-s.decision.frame};
 save('measurement',result);
 const check=await get();a.deepEqual(check,after);a.equal(digest(cfg.fixture),original);a.equal(digest(wav),s.sha256);
 console.log(JSON.stringify({...result,gain:undefined}));console.log('node qa/branch.cjs ae501 '+label+' '+r.id+' '+original+' save');
}
if(op==='preflight')console.log(JSON.stringify([key,bytes.length,s.decision.frame,mark,sha(create)]));
else main(go);
