'use strict';
// One trusted click per trial in an owned clean fixture. Two treatments use the
// exact same wrapper. Hold off intermediate display only inside live.build,
// never while a frame, sampleImage grid or another task is being requested.
const C=require('./controls.cjs');
const {fs,id,cfg,path:p,out,js,probe,ensure,assert:a,click,enter,until,focus,signature,sample,ready,details,literal,bigOutput,main,wait}=C;
const cp=require('node:crypto'),sha=b=>cp.createHash('sha256').update(b).digest('hex');
const [tag,order='AB',cards='bright',cycles='1',which='0',capture='peak']=process.argv.slice(3);
const home=p.join(cfg.proof,'phase',cfg.content,ensure(tag));
a.match(order,/^[ABCDE]{1,10}$/);a.match(cycles,/^(?:[1-9]|[12]\d)$/);a.match(which,/^\d{1,3}$/);
const names=cards.split(',');names.forEach(v=>a.ok(['flash','smart','bright','pip','timeslice'].includes(v)));
a.ok(['view','peak','three','all'].includes(capture));
fs.mkdirSync(home,{recursive:true});
const saved=(k,v)=>fs.writeFileSync(p.join(home,ensure(k)+'.json'),JSON.stringify(v,null,1),{flag:'wx'});
const load=k=>JSON.parse(fs.readFileSync(p.join(home,ensure(k)+'.json'),'utf8'));
const info='DovePanelInfo()',state='DoveStudioState()',time=()=>new Date().toISOString();
const idle=()=>until('DovePanelInfo().connected&&!DovePanelInfo().progress&&!DoveStudioState().busy&&!DoveStudioState().uncertain&&!DoveStudioState().locked&&!DoveStudioState().editing&&!DoveTransport.unsettled().length&&!DoveTransport.observationPending()&&!DoveRust.details().pending',65000);
const pause=()=>fs.existsSync(p.join(home,'pause.txt'));
async function clean(){
 await idle();const q=await ready();a.equal(q.layers,47);a.equal(q.instances.length,0);a.equal(q.frame,61);a.deepEqual(q.factor,[18,18]);
 const s=await js(state);a.ok(!s.silk&&!s.beat&&!s.bound&&s.stack&&s.scope==='full');a.equal(s.compId,2);a.equal(s.frame,61);
 a.equal(await js(info+'.frames0'),12);a.equal(await js('document.getElementById("shakeSwitch").getAttribute("aria-checked")'),'false');
 const app=await probe('return {rendering:app.disableRendering,queue:p.renderQueue.rendering,items:p.renderQueue.numItems,dirty:p.dirty,epoch:g.DoveRustHost.epoch(),test:!!g.__measureLive,depth:p.bitsPerChannel};');
 a.ok(!app.test&&!app.queue);a.equal(app.rendering,false);a.equal(app.epoch,s.projectKey);a.equal(app.depth,8);
 return {q,app,s,sha:await signature(),rust:await js('DoveRust.details().sha')};
}
// The test hook is removed before executing the first instruction under test.
// The prior boolean is restored in finally, including exceptions.
function arm(g,token,mode,epoch,content){
 var quiet=mode==="B";
 if(g.__measureLive||g.DoveContent!==content||g.DoveRustHost.epoch()!==epoch||app.disableRendering!==false||app.project.renderQueue.rendering)throw Error('busy');
 var real=g.DoveLive.build;
 var receipt={token:token,used:0,quiet:quiet,started:null,release:null};
 var held={source:real,record:receipt};
 held.hook=function(){
  var old=app.disableRendering,run=new Date().getTime(),can=!!(app.project.activeItem&&app.project.activeItem.id===2&&arguments[0]&&arguments[0].id===2&&g.DoveContent===content&&g.DoveRustHost.epoch()===epoch&&!app.project.renderQueue.rendering);
  g.DoveLive.build=real;receipt.used++;receipt.active=can;receipt.started=run;receipt.before=old;
  try{
   // D holds the same accepted shot and frozen recipe but constructs every
   // optional control. E records the production request without changing it.
   if(can&&(mode==='D'||mode==='E')){
    var job=arguments[1];
    if(!job||!job.dormantFx||job.refresh||job.replaceId||job.directLight)throw Error('wrong optional comparison');
    receipt.planned=job.dormantFx;
    if(mode==='D')job.dormantFx=0;
    receipt.realized=job.dormantFx;
   }
   if(quiet&&can&&old===false)app.disableRendering=true;
   receipt.actual=app.disableRendering;
   return real.apply(this,arguments);
  } finally {
   receipt.body=new Date().getTime()-run;
   if(mode==="D"&&job&&receipt.planned)job.dormantFx=receipt.planned;
   if(quiet&&can&&old===false&&app.disableRendering===true)app.disableRendering=old;
   receipt.after=app.disableRendering;receipt.release=new Date().getTime()-run;
  }
 };
 g.__measureLive=held;g.DoveLive.build=held.hook;
 return {token:token,quiet:quiet,set:g.__measureLive.hook===g.DoveLive.build};
}
function release(g,t){
 var h=g.__measureLive,rv;
 if(!h||h.record.token!==t)throw Error('not the scoped test');
 if(g.DoveLive.build===h.hook)g.DoveLive.build=h.source;
 if(g.DoveLive.build!==h.source)throw Error('engine hook changed');
 rv=h.record;rv.closed=app.disableRendering;delete g.__measureLive;
 return rv;
}
async function instrument(sel){
 await js('('+((selector)=>{
  const button=document.querySelector(selector),img=document.querySelector('#peakFrame'),nav=document.querySelector('#proofNav');
  if(!button||!img||!nav)throw Error('missing UI');
  const m={patches:[],pending:true,hidden:document.hidden},v=window.__doveTrial=m;
  button.addEventListener('click',function start(e){
   const now=()=>performance.now()-m.t;m.t=performance.now();m.trusted=e.isTrusted;
   requestAnimationFrame(()=>{m.feedback=now();m.visible=!!DovePanelInfo().progress;});
   function decoded(){
    if(v!==window.__doveTrial||m.render)return;
    m.load=now();requestAnimationFrame(()=>{
     if(v!==window.__doveTrial||img.hidden||!img.complete||!img.naturalWidth||!DoveStudioState().bound)return;
     m.firstReady=now();m.size=[img.naturalWidth,img.naturalHeight];m.displayed=+nav.getAttribute('data-frame');
     requestAnimationFrame(()=>{m.render=now();m.pending=false;img.removeEventListener('load',decoded);});
    });
   }
   img.addEventListener('load',decoded);
   function watch(){
    if(m.pending&&v===window.__doveTrial&&now()<180000){
     const u=DoveStudioState(),info=DovePanelInfo(),text=String(info.progress||'');
     if(!m.patches.length||m.patches[m.patches.length-1][1]!==text)m.patches.push([now(),text.slice(0,90)]);
     if(!m.bound&&u.bound&&!u.busy&&!info.progress)m.bound=now();
     requestAnimationFrame(watch);
    }
   }
   requestAnimationFrame(watch);
  },{capture:true,once:true});
 }).toString()+')('+JSON.stringify(sel)+');true');
}
const viewPng=async()=>{
 const src=await js('document.getElementById("peakFrame").src');
 a.match(src,/^data:image\/png;base64,/);return Buffer.from(src.slice(src.indexOf(',')+1),'base64');
};
async function trial(config,i,s){
 const n=String(i).padStart(3,'0'),before=await clean(),folder=home;
 a.ok(!fs.existsSync(p.join(folder,n+'-intent.json'))&&!fs.existsSync(p.join(folder,n+'.json')),'unconfirmed previous operation');
 a.equal(before.sha,config.clean.sha);a.equal(before.app.epoch,config.clean.app.epoch);a.equal(before.q.items,config.clean.q.items);
 const sel='[data-card="'+s.name+'"]',token=cp.randomBytes(10).toString('hex');
 await click('[data-page="library"]');await until(info+'.page==="library"');await idle();
 await instrument(sel);saved(n+'-intent',{at:time(),s,before,token});
 if(s.type!=='C'){
  const opt=await probe('return ('+arm.toString()+')(g,'+literal(token)+','+literal(s.type)+','+literal(before.app.epoch)+','+literal(cfg.content)+');');
  a.ok(opt.set&&opt.token===token);
 }
 const go=performance.now();await click(sel);await until('!__doveTrial.pending&&DoveStudioState().bound&&!DoveStudioState().busy&&!DovePanelInfo().progress',210000);
 const viewport=performance.now()-go;
 await idle();
 const mark=await js('__doveTrial'),stateNow=await js(state),rust=await js('DoveRust.details().timings.slice(-21)');
 const hook=s.type==='C'?null:await probe('return ('+release.toString()+')(g,'+literal(token)+');');
 const snap=await details(),png=await viewPng(),probeImage={sha:sha(png),w:png.readUInt32BE(16),h:png.readUInt32BE(20)};
 saved(n+'-built',{at:time(),s,hook,mark,viewport,stateNow,rust,snap,probeImage});
 fs.writeFileSync(p.join(folder,n+'-view.png'),png,{flag:'wx'});
 if(hook){a.equal(hook.used,1);a.ok(hook.active);a.equal(hook.actual,s.type==='B');a.equal(hook.closed,false);a.equal(hook.after,false);a.equal(hook.before,false);}
 a.equal(mark.hidden,false);a.ok(mark.trusted&&mark.feedback&&mark.render);a.equal(mark.displayed,61);
 a.equal(stateNow.compId,2);a.equal(stateNow.projectKey,before.app.epoch);a.equal(snap.frame,61);a.equal(snap.live.uid,stateNow.bound.uid);
 a.ok(snap.live.active);a.equal(snap.live.preset,s.name);a.equal(snap.live.params.master,100);
 const builder=rust.findLast(x=>x.action==='build'),prep=rust.findLast(x=>x.action==='prepare'),peak=rust.findLast(x=>x.action==='previewPeak');
 a.ok(builder&&!builder.code&&!builder.query&&prep&&!prep.code&&!prep.query&&peak&&!peak.code&&!peak.query);
 const images=[];
 const seq=capture==='peak'?[61]:capture==='three'?[59,61,63]:capture==='view'?[]:[61,60,62,59,63,58,64,57,65,56];
 for(const f of seq){
  const key='phase-'+tag+'-'+n+'-'+f;
  const hit=await sample(key,true,f); a.equal(hit.width,2160);a.equal(hit.height,3840);a.equal(hit.frame,f);images.push(hit);
  fs.appendFileSync(p.join(folder,n+'-png.jsonl'),JSON.stringify(hit)+'\n');
 }
 await idle();const w=await js(state);a.equal(w.bound.uid,snap.live.uid);a.equal(w.bound.targetId,snap.live.id);a.ok(!w.uncertain);
 saved(n+'-remove',{at:time(),id:snap.live.id,uid:snap.live.uid,epoch:w.projectKey});
 await click('#removeBtn');a.equal(await js('DoveStudioState().bound.uid'),snap.live.uid);
 await click('#removeBtn');await until('!DoveStudioState().busy&&!DovePanelInfo().bound',90000);
 const after=await clean();a.equal(after.sha,before.sha);a.equal(after.q.items,before.q.items);a.equal(after.app.epoch,before.app.epoch);
 const total={index:i,...s,begin:go,end:time(),token,hostId:snap.live.id,uid:snap.live.uid,builder,prep,peak,mark,hook,probeImage,viewport,images,after};
 saved(n,total);
 console.log(n,s.name,s.type,'host',Math.round(builder.totalMs),'body',hook?.body??'-','visible',Math.round(mark.feedback),'editable',Math.round(mark.bound||0),'paint',Math.round(mark.render),probeImage.sha.slice(0,8));
}
main(async()=>{
 const batch=[];
 for(let r=0;r<+cycles;r++){
  const series=r%2?[...order].reverse():[...order];
  for(const type of series)for(const name of r%2?names.slice().reverse():names)batch.push({r,type,name});
 }
 const index=Number(which);a.ok(index<batch.length);
 if(index===0)saved('config',{id,tag,content:cfg.content,created:time(),order,cards,cycles,capture,batch,clean:await clean(),script:sha(fs.readFileSync(__filename))});
 const cfg0=load('config');a.deepEqual(cfg0.batch,batch);a.equal(cfg0.content,cfg.content);a.equal(capture,cfg0.capture);
 for(let i=0;i<index;i++)a.equal(load(String(i).padStart(3,'0')).index,i);
 for(let i=index;i<batch.length;i++){
  if(pause()){console.log('pause',i);break;}
  if(process.env.DOVE_TRACE){
   a.match(process.env.DOVE_TRACE,/^[\w-]+$/);
   const tsv=fs.readFileSync(p.join(out,'perf-'+process.env.DOVE_TRACE+'.tsv'),'utf8').split('\n').slice(0,-1);
   const tail=tsv.at(-1).trim().split('\t');
   a.ok(tail[2]===cfg.content && Date.now()-Date.parse(tail[0])<24000,'stale timing');
   const direct=process.env.DOVE_WRITE_LOCAL==='0'&&/^[a-f0-9]{64}$/.test(cfg.zip||'')&&p.parse(bigOutput).root.toUpperCase()==='E:\\';
   const free=+tail[4],margin=+tail[6]-tail[5];a.ok(free>3500 && margin>10500 && +tail[11]>(direct?4352:9400) && +tail[12]>12000 && (!direct||+tail[13]>30720),'resource floor at trial '+i+' '+tail.slice(0,14));
   fs.appendFileSync(p.join(home,'pressure.jsonl'),JSON.stringify({i,at:time(),tail})+'\n');
  }
  await trial(cfg0,i,batch[i]);
 }
});