'use strict';
// One operator, one request. No test modifies rendering, preferences, CTI,
// resolution or project files. Observe and remove one new panel instance.
// The operator uses qa/branch.cjs separately to archive and reopen the fixture.
const {fs,path,A,sha,read,write,child,current}=require('./legacy-plan.cjs');
const assets=require('./studio-assets.cjs'),clock=require('./studio-rig-peak.cjs');
const token=()=>require('node:crypto').randomBytes(16).toString('hex');
const time=()=>new Date().toISOString(),hash=file=>sha(fs.readFileSync(file));
const baseSHA='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const rootSHA='8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2';
function args([run,tag,mode,card='pip',...rest]){
 A.equal(run,'ae501');A.match(tag,/^sl[a-z0-9]{2,10}$/);
 A(['run','check','status'].includes(mode)&&['pip','smart'].includes(card)&&!rest.length);
 return {run,tag,mode,card};
}
function locations(a){
 A.equal(process.env.DOVE_WRITE_LOCAL,'1');
 A.equal(path.resolve(process.env.DOVE_LAB),String.raw`C:\DoveLab\RN20261219`);
 const cfg=assets.config(a.run);A(Number.isInteger(cfg.hot)&&cfg.hot>=18);
 A.equal(cfg.extension,path.join(process.env.APPDATA,'Adobe','CEP','extensions','DoveRustLab_ae501'));
 const frozen=read(child(current,'ae501/hot-'+cfg.hot+'/frozen.json'));
 A.equal(frozen.content,cfg.content);A.match(cfg.content,/^[a-f0-9]{8}$/);
 const root=assets.child(cfg.output,['pending','silk-clock'],true),dir=assets.child(root,[cfg.content],true);
 const folder=child(dir,a.tag),lock=child(root,'operator.lock'),pause=child(root,'pause.txt');
 const hashes={};
 for(const key of ['index.html','js/panel.js','js/vision-client.cjs','js/vision-worker.cjs','js/roto-runner.js',
  'js/roto-seg-onnx.js','js/depth-onnx.js','js/smooth33.js','js/frame-view.js','wasm/vision.wasm']){
  A.equal(frozen.snap[key],cfg.installed[key]);hashes[key]=frozen.snap[key];
 }
 return {cfg,root,folder,lock,pause,hashes};
}
function verifyDisk(x){
 const {cfg,hashes}=x;
 assets.regular(cfg.fixture);A.equal(hash(cfg.fixture),baseSHA,'not the controlled scratch project');
 A.equal(fs.readFileSync(child(cfg.output,'layer-signature.txt'),'utf8'),rootSHA);
 for(const [key,v] of Object.entries(hashes))A.equal(hash(child(cfg.extension,key)),v,'frozen component changed');
}
function readPanel(){
 const s=DoveStudioState(),p=DovePanelInfo(),w=DoveVisionStatus(),r=DoveRust.details(),el=id=>document.getElementById(id);
 return {session:s.session,epoch:s.projectKey,comp:s.compId,frame:s.frame,frames:p.frames0,cut:s.cut,
  busy:s.busy||s.editing||!!p.progress||!!DoveTransport.unsettled().length||!!r.pending||DoveTransport.observationPending()||w.busy,
  locked:s.locked||s.uncertain,alive:p.connected&&r.alive&&!!s.session,visible:!document.hidden,
  error:!!el('errorBar')&&!el('errorBar').hidden,content:r.content,pid:w.pid||null,rust:r.sha,rustPid:r.pid,
  last:r.timings.length?r.timings.at(-1).seq:0,page:p.page,mode:el('smoothSwitch').getAttribute('aria-checked'),
  silk:s.silk,beat:s.beat,scope:s.scope,stack:s.stack,shake:el('shakeSwitch').getAttribute('aria-checked'),
  target:p.bound,uid:s.bound&&s.bound.uid,id:s.bound&&s.bound.targetId,card:s.bound&&s.bound.preset,
  sig:s.bound&&s.bound.sig,master:p.params&&p.params.master,viewport:[innerWidth,innerHeight,devicePixelRatio],
  dpr:devicePixelRatio,oldClock:!!window.__DoveSilkQA,scroll:el('adjustBody').scrollTop};
}
function inspect(){
 return 'var z={active:p.activeItem?p.activeItem.id:null,epoch:g.DoveRustHost.epoch(),content:g.DoveContent,dirty:p.dirty,'+
  'items:p.numItems,layers:c.numLayers,bpc:p.bitsPerChannel,space:p.workingSpace,linear:!!p.linearizeWorkingSpace,fd:fd,'+
  'cti:Math.round(c.time/fd),factor:c.resolutionFactor,disabled:app.disableRendering,rendering:p.renderQueue.rendering,'+
  'queue:p.renderQueue.numItems,hook:!!g.__measureLive,instances:[]},k,items,asset,it,shapes;'+
  'for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(g.DoveStack.isFx(l))throw Error("alien effect");if(!g.DoveBridge.isBridge(l))continue;'+
  'm=g.DoveBridge.metadata(l);if(!m||!m.assets||!m.assets.data||!m.data)throw Error("missing sequence");'+
  'items=m.assets.data;shapes={};for(k in items)if(items.hasOwnProperty(k)){asset=items[k];it=p.itemByID(asset);'+
  'shapes[k]=[it.width,it.height,Math.round(it.duration*it.frameRate),!!it.mainSource.isStill];}'+
  'z.instances.push({uid:m.uid,id:l.id,card:m.preset,enabled:l.enabled,master:m.params.master,frames:m.params.durationFrames,'+
  'picture:m.picture,inputs:m.data.inputs,analysis:m.data.frames,inputSha:m.data.inputSha,outputSha:m.data.content,'+
  'reused:m.data.reused,manifest:m.data.verifiedManifest,verified:m.data.verifiedManifest===m.data.sha.manifest,shapes:shapes});}return z;';
}
function checkPanel(p,cfg,base){
 A(p.alive&&p.visible&&!p.error&&!p.locked&&!p.busy&&!p.oldClock,'panel unavailable or unresolved');
 A.equal(p.content,cfg.content);A.equal(p.comp,2);A.equal(p.frame,61);
 A(!p.beat&&p.stack&&p.scope==='full'&&p.shake==='false');
 A.equal(p.mode,String(!!p.silk));
 if(base){A.equal(p.session,base.session);A.equal(p.epoch,base.epoch);A.equal(p.rust,base.rust);
  A.deepEqual(p.viewport,base.viewport,'viewport changed');}
}
function checkGraph(z,p,target=null){
 A.equal(z.active,2);A.equal(z.epoch,p.epoch);A.equal(z.content,p.content);
 A.equal(z.cti,61);A.deepEqual(z.factor,[18,18]);A.equal(z.bpc,8);
 A(!z.disabled&&!z.rendering&&!z.hook);
 if(!target){A(!p.target&&!p.uid);A.equal(z.instances.length,0);A.equal(z.items,85);A.equal(z.layers,47);return;}
 A.equal(z.instances.length,1);const x=z.instances[0];A(x.enabled&&x.verified&&p.silk);
 A(p.id===p.target&&x.id===p.target&&x.uid===p.uid&&x.card===p.card&&p.sig===target.sig);
 A.equal(x.uid,target.uid);A.equal(x.id,target.id);A.equal(x.card,target.card);
 A.equal(x.master,100);A.equal(p.master,100);A.equal(x.frames,12);A.equal(x.inputs,12);
 A.deepEqual(x.analysis,[55,66]);A.equal(x.picture,'sequence');
 for(const k of ['inputSha','outputSha','manifest'])A.match(x[k],/^[a-f0-9]{64}$/);
 for(const k of ['mask','depth','dist','motion'])A.deepEqual(x.shapes[k],k==='motion'?[144,256,12,false]:[576,1024,12,false]);
}
function analysis(w,mark,state,was){
 A(!w.busy);const stats=w.stats.filter(x=>x.jobId===mark.uid);
 const sequence=stats.filter(x=>x.kind==='sequence');A.equal(sequence.length,1);
 const q=sequence[0];A.equal(q.reused,state.reused);A(q.ms>0);
 A(stats.some(x=>x.kind==='stills'));const loads=[];
 for(const [i,x] of q.stages.entries()){
  A(x.startMs>=0&&x.startMs<=q.ms&&(!i||x.startMs>=q.stages[i-1].startMs));
  if(x.stage==='load')loads.push([x.startMs,q.stages[i+1]?.startMs||null,q.stages[i+1]?.stage||null]);
 }
 if(q.reused)A(!q.models);
 const executed=!!(q.models&&q.models.mask&&q.models.depth);
 const pids=[...new Set(mark.workers.map(x=>x[1]).filter(Boolean))];
 const worker=was!==mark.pidBefore||!w.pid||pids.length!==1||pids[0]!==w.pid?'unknown':was===w.pid?'already-running':!was?'started-during-trial':'replaced';
 return {host:'running-before-click',hostCold:'unmeasured',worker,workerPid:w.pid,workerAtClick:was,
  models:q.reused?'bypassed':executed?'new-onnx-sessions':'unverified',diskCache:'unmeasured',loadStageBrackets:loads,
  cache:q.reused?'verified-hit':'miss',stats};
}
function activity(events,start){
 const lines=events.filter(x=>x.seq>start&&!['selected','status'].includes(x.action));
 for(const key of ['prepare','build','previewPeak']){
  const q=lines.filter(x=>x.action===key);A.equal(q.length,1,key+' must run exactly once');
  A(!q[0].code&&!q[0].query&&q[0].totalMs>0,key+' must be confirmed');
 }
 const order=lines.filter(x=>['prepare','build','previewPeak'].includes(x.action)).map(x=>x.action);
 A.deepEqual(order,['prepare','build','previewPeak']);
 return lines;
}
function status(x){
 const {folder,lock}=x,exists=fs.existsSync(folder);
 if(!exists)return {exists,locked:fs.existsSync(lock)};
 const names=fs.readdirSync(folder),pending=names.filter(n=>n.endsWith('.intent.json')&&!names.includes(n.replace('.intent.','.receipt.')));
 return {exists,locked:fs.existsSync(lock),pending,done:names.includes('result.json'),error:names.includes('stopped.json')};
}
async function drive(h,a,x){
 const {cfg,folder,lock,pause}=x,{js,probe,wait,click,until,signature}=h;
 A.equal(h.id,a.run);A.equal(h.cfg.output,cfg.output);A.equal(h.cfg.content,cfg.content);
 const saved=(name,v)=>write(child(folder,name+'.json'),v);
 const panel=()=>js('('+readPanel.toString()+')()');
 const graph=()=>probe(inspect(),{quiet:true}),settings=()=>js('localStorage.getItem("dove.settings.next")');
 let base=null,stopped=false,n=0,open=null;
 const idle=async()=>{
  const deadline=Date.now()+40000;
  do{
   const q=await panel();
   if(q.error||q.locked||!q.alive||!q.visible)throw Error('blocked panel');
   if(!q.busy){checkPanel(q,cfg,base);return q;}
   await wait(80);
  }while(Date.now()<deadline);
  throw Error('pending receipt');
 };
 const verify=async(target=null)=>{
  const q=await idle(),z=await graph();checkGraph(z,q,target);
  A.equal(await signature(),rootSHA);
  return {q,z};
 };
 const guard=()=>{
  A(!stopped&&!fs.existsSync(pause),'stop before next command');
  const st=fs.statfsSync(cfg.output);A(st.bavail*st.bsize>=9*1024**3,'less than 9 GiB free');
  A.equal(assets.config(a.run).content,cfg.content);
 };
 const action=async(name,intent,fn)=>{
  guard();A(!open);const key=String(++n).padStart(2,'0')+'-'+name;
  const req={at:time(),key,intent,token:owner.token};saved(key+'.intent',req);open=key;
  const v=await fn();saved(key+'.receipt',{at:time(),intent:sha(JSON.stringify(req)),result:v});
  open=null;return v;
 };
 const owner={at:time(),pid:process.pid,token:token(),tag:a.tag,card:a.card,content:cfg.content};
 write(lock,owner);const stop=()=>{stopped=true;};process.on('SIGINT',stop);
 let began=false;
 try{
  guard();verifyDisk(x);
  const z=await graph();A.equal(z.active,2);
  if(a.mode==='check'){
   const q=await panel();console.log(JSON.stringify({content:cfg.content,active:z.active,dirty:z.dirty,epoch:z.epoch,
    instances:z.instances.map(x=>[x.uid,x.id,x.card]),layers:z.layers,items:z.items,cti:z.cti,depth:z.bpc,factor:z.factor,
    comp:q.comp,frame:q.frame,busy:q.busy,visible:q.visible,clock:q.oldClock,page:q.page,target:q.target,
    frames:q.frames,silk:q.silk,worker:q.pid,error:q.error}));return;
  }
  A.equal(a.mode,'run');A(!fs.existsSync(folder),'fresh tag required');A(!z.dirty,'clean fixture required');
  await until('DoveStudioState().compId===2&&DoveStudioState().frame===61&&DoveStudioState().projectKey==='+JSON.stringify(z.epoch),20000);
  const entered=await verify();base=entered.q;
  A(!base.silk&&!entered.z.dirty);A.equal(base.frames,12);A.equal(entered.z.epoch,z.epoch);
  const old=await settings();A(old&&JSON.parse(old).enhanced===false,'explicit ordinary settings required');
  fs.mkdirSync(folder);began=true;
  const begin={...owner,entered,rootSHA,baseSHA,hashes:x.hashes,clock:hash(require.resolve('./studio-rig-peak.cjs')),
   driver:hash(__filename),settings:sha(old)};
  saved('begin',begin);
  if(base.page!=='library')await action('library',{epoch:z.epoch},async()=>{
   await click('[data-page="library"]');await until('DovePanelInfo().page==="library"');return idle();
  });
  let smooth;
  await action('silk-on',{before:sha(old)},async()=>{
   const q=await idle();A(!q.target&&!q.silk&&q.frames===12&&q.page==='library');
   await click('#smoothSwitch');await until('DoveStudioState().silk===true');
   smooth=await settings();A(JSON.parse(smooth).enhanced===true);return {hash:sha(smooth)};
  });
  const pre=await verify();A(!pre.z.dirty&&pre.q.silk&&pre.q.frames===12);A.equal(pre.q.page,'library');
  const crops=[],marks=[];
  const gesture=async(selector,frame,target)=>{
   const q=await idle(),k=token();A(q.silk);
   if(target)A(target.id===q.target&&target.uid===q.uid&&target.sig===q.sig&&q.page==='adjust');
   else A(q.page==='library'&&!q.target&&q.frames===12);
   await clock.arm(h,{token:k,selector,frame,card:a.card,epoch:q.epoch,...target});
   const start=performance.now();await click(selector);
   let next;
   do{
    next=await js('(()=>{const x=window.__DoveSilkQA;if(!x||x.token!=='+JSON.stringify(k)+')throw Error("observer lost");'+
     'const q=x.rec,err=document.getElementById("errorBar");return q.error||err&&!err.hidden?"error":q.ready&&q.editable!==undefined?"done":"wait"})()');
    if(next!=='wait')break;
    await wait(46);
   }while(performance.now()-start<420000);
   const mark=await js(clock.command(k,'rec'));
   if(next!=='done')throw Error('unconfirmed clock '+(mark.error||next));
   clock.assertFrame(mark,frame,!target);
   const sample=await clock.capture(h,k);
   await js(clock.command(k,'remove()'));
   const wrapped={mark,screen:sample.result};
   crops.push(sample);marks.push(wrapped);
   console.log(a.card,'F'+frame,'editable ms',Math.round(mark.editable),'decode',Math.round(mark.decode),'rAF',Math.round(mark.ready),
    'surface verified by',sample.result.ok?Math.ceil(sample.result.upper):sample.result.reason||'not proven');
   return wrapped;
  };
  const initial=await action('apply',{card:a.card,epoch:z.epoch,source:rootSHA},()=>gesture('[data-card="'+a.card+'"]',61,null));
  const mark=initial.mark,target={card:a.card,uid:mark.uid,id:mark.id,sig:mark.sig};
  const built=await verify(target),worker=analysis(await js('DoveVisionStatus()'),mark,built.z.instances[0],pre.q.pid);
  const tickets=activity(await js('DoveRust.details().timings'),pre.q.last);
  const metadata=await h.details();
  A.equal(metadata.live.uid,target.uid);A.equal(metadata.live.preset,target.card);A.equal(metadata.frame,61);
  const proof={built,worker,tickets,paramsSHA:sha(JSON.stringify(metadata.live.params))};saved('applied',proof);
  for(const [label,selector,frame] of [['prev','#proofPrev',60],['home','#proofHome',61]]){
   await action(label,target,()=>gesture(selector,frame,target));
   const after=await verify(target);A.deepEqual(after.z,built.z);
  }
  const surface=clock.roundtrip(crops);crops.length=0;
  saved('surface',surface);
  const active=(await verify(target)).q;
  A(active.uid===target.uid&&active.sig===target.sig);
  const normalize=s=>{const o=JSON.parse(s);delete o.stillMs;delete o.enhanced;return o;};
  A.deepEqual(normalize(await settings()),normalize(smooth),'concurrent preference update');
  await action('remove',target,async()=>{
   A(await js('!document.getElementById("removeBtn").classList.contains("is-danger")'));
   await click('#removeBtn');
   const ok=await js('(()=>{const b=DoveStudioState().bound;return b&&b.uid==='+JSON.stringify(target.uid)+
    '&&b.targetId==='+target.id+'&&b.sig==='+JSON.stringify(target.sig)+'&&document.getElementById("removeBtn").classList.contains("is-danger")})()');
   A(ok,'refusing removal without matching first click');
   await click('#removeBtn');await until('!DovePanelInfo().bound&&!DoveStudioState().busy',100000);
   return verify();
  });
  await action('silk-off',{settings:sha(old)},async()=>{
   await click('[data-page="library"]');await until('DovePanelInfo().page==="library"');
   const q=await idle();A(q.silk&&!q.target);
   await click('#smoothSwitch');await until('DoveStudioState().silk===false');
   const after=await settings();
   A(JSON.parse(after).enhanced===false);A.deepEqual(normalize(after),normalize(smooth));
   if(old!==after){
    const ok=await js('(()=>{const key="dove.settings.next";if(localStorage.getItem(key)!=='+JSON.stringify(after)+')return false;'+
      'localStorage.setItem(key,'+JSON.stringify(old)+');return true})()');
    A(ok);
   }
   const restored=await settings();A.equal(restored,old);return {hash:sha(restored)};
  });
  const clean=await verify();A(!clean.q.silk&&!clean.q.target&&clean.q.frames===12);
  A.equal(clean.z.queue,z.queue);A.equal(clean.z.space,z.space);verifyDisk(x);A(!status(x).pending.length);
  const branch=clean.z.dirty?'node qa/branch.cjs ae501 st-'+a.tag+' 2 '+baseSHA+' save':null;
  const result={begin,pre,proof,marks,surface,clean,branch,end:time(),notes:[
   'Site is #2 of a validation copy, using the normal AE preview script. No full-resolution save or render.',
   'Times use the CEP performance clock from a trusted click. Upper bound includes PNG screenshot completion.',
   'A compositor crop does not measure photons, playback, export or a cold host. Worker and model states are separate.']};
  saved('result',result);
  console.log(JSON.stringify({tag:a.tag,worker:worker.worker,models:worker.models,cache:worker.cache,confirmedChange:surface.ok,branch}));
 }catch(e){
  if(began)saved('stopped',{at:time(),step:open,message:String(e.message).slice(0,180),status:status(x)});
  throw e;
 }finally{
  process.removeListener('SIGINT',stop);assets.regular(lock);A.equal(read(lock).token,owner.token);fs.unlinkSync(lock);
 }
}
function launch(argv){
 const a=args(argv),x=locations(a);
 if(a.mode==='status'){console.log(JSON.stringify(status(x)));return;}
 A(!fs.existsSync(x.lock),'operator active');if(a.mode==='run')A(!fs.existsSync(x.folder),'fresh tag required');
 const h=require('./controls.cjs');h.main(()=>drive(h,a,x));
}
module.exports={args,locations,checkGraph,checkPanel,analysis,activity,status,drive,readPanel,inspect};
if(require.main===module)launch(process.argv.slice(2));
