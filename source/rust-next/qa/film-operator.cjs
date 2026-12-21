'use strict';
// Only one operator. Staged at <DOVE_LAB>/<session>/films. No automatic retry
// of ambiguous requests. Diagnose the recorded intent with "status" first.
process.env.DOVE_WRITE_LOCAL='1';
const {fs,id,cfg,path:p,out,js,log,wait,probe,main,assert:a,click,enter,until,focus,signature,ready,info,host,literal}=require('./controls.cjs');
const {sha,make,source,read}=require('./film-scene.cjs'),crypto=require('node:crypto');
const [kind,tag,op,arg,limit]=process.argv.slice(3);
a.ok(['turn','night','ruler'].includes(kind));a.match(tag,/^[a-z][a-z0-9-]{1,19}$/);a.match(cfg.content,/^[a-f0-9]{8}$/);
const root=require('./film-home.cjs')(cfg,out,kind,tag),planFile=p.join(root,'request.json'),manifest=p.join(root,'scene.json'),prior=p.resolve(cfg.officialProof,'../../20261218-rewrite');
a.equal(cfg.fixture,p.resolve(out,'fixture.aep'));a.equal(p.basename(prior),'20261218-rewrite');
const saved=(name,value)=>fs.writeFileSync(p.join(root,name+'.json'),JSON.stringify(value,null,1),{flag:'wx'});
const intent=(name,fields={})=>saved(name+'.intent',{at:new Date().toISOString(),name,...fields});
const stop=()=>{a.ok(!fs.existsSync(p.join(root,'pause.txt')),'Pause at frame boundary')};
const exists=name=>fs.existsSync(p.join(root,name+'.json'));
const load=name=>read(p.join(root,name+'.json'));
const filepath=s=>s.replace(/\\/g,'/');
const expr='DoveStudioState()';
async function idle(){
 await until('DovePanelInfo().connected&&!DovePanelInfo().progress&&!DoveStudioState().busy&&!DoveStudioState().locked&&!DoveStudioState().uncertain&&!DoveStudioState().editing&&!DoveTransport.unsettled().length&&!DoveTransport.observationPending()&&!DoveRust.details().pending',32000);
 const s=await js(expr);a.equal(await js('DoveRust.details().content'),cfg.content);return s;
}
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clock=()=>new Date().toISOString();
const auditMeta=(stamp,pair)=>({time:clock(),stage:stamp,receipt:pair});
let run,scene,plan;
const drive=(op,extra={})=>probe(make({op,content:cfg.content,kind,token:run.token,baseline:run.active.items,
 width:plan.width,height:plan.height,length:plan.length,comp:scene?.id,epoch:scene?.epoch,queue:scene?.queue,...extra}),{quiet:true});
const count=()=>plan.settings.filter(s=>exists('card-'+s.frame)).length;
function stable(r,n,active=true){
 a.equal(r.id,scene.id);if(active)a.equal(r.active,scene.id);a.equal(r.start,108000);
 a.equal(r.depth,8);a.equal(r.queue,scene.queue);a.equal(r.width,plan.width);a.equal(r.height,plan.height);
 a.equal(r.epoch,scene.epoch);a.deepEqual(r.factor,[1,1]);a.equal(r.frames,plan.length);
 a.ok(Math.abs(r.fd-100/2997)<1e-9);a.equal(digest(r.layers),digest(scene.layers),'source timing changed');
 a.equal(r.instances.length,n);a.equal(new Set(r.instances.map(v=>v.uid)).size,n);
 for(const h of r.instances){a.ok(h.enabled&&h.silenced);a.ok(!h.locked)}
}
async function init(){
 a.ok(!fs.existsSync(root));await idle();const active=await ready();a.equal(active.layers,47);a.equal(active.instances.length,0);
 const q=await probe('return {dirty:p.dirty,queue:p.renderQueue.numItems,rendering:p.renderQueue.rendering,depth:p.bitsPerChannel};');a.ok(!q.dirty&&!q.rendering);a.equal(q.depth,8);
 const profile=source(prior,kind);fs.mkdirSync(root,{recursive:true});
 plan=profile;
 run={id,content:cfg.content,kind,tag,active,projectSha:sha(cfg.fixture),input:await signature(),created:clock(),token:crypto.randomBytes(10).toString('hex'),plan,orig:q};
 saved('request',run);
 let music=null;
 if(kind==='night'){
  music=p.join(root,'score.wav');fs.copyFileSync(plan.music,music,fs.constants.COPYFILE_EXCL);a.equal(sha(music),plan.musicSha);
 }
 intent('create',{baseline:active,token:run.token});
 scene=await drive('init',{music:music&&filepath(music),takes:plan.takes});
 saved('scene',scene);stable(scene,0);a.equal(scene.queue,q.queue);a.equal(scene.layers.length,kind==='night'?18:kind==='ruler'?1:47);
 if(kind==='night')for(const [i,x] of scene.takes.entries())for(const key of ['source','start','end','first','last','duration','width','height','stretch','remap','scale'])a.equal(x[key],plan.proofTakes[i][key],key+' '+i);
 await focus();await until(expr+'.compId==='+scene.id+'&&'+expr+'.frame===0&&!'+info+'.bound',35000);
 a.equal(await signature(),run.input);
 const view=await idle();saved('created',{view,layers:scene.layers.length,epoch:scene.epoch});console.log('prepared',kind,scene.id,scene.frames,scene.layers.length,run.projectSha);
}
function loadRun(){
 run=read(planFile);plan=run.plan;a.equal(run.content,cfg.content);a.equal(run.id,id);a.equal(run.tag,tag);a.equal(sha(cfg.fixture),run.projectSha);
 if(fs.existsSync(manifest))scene=read(manifest);
}
async function req(action,params){
 if(action==='read')return js('(async function(){const deadline=Date.now()+35000;while(Date.now()<deadline){if(!DoveTransport.readPending()){try{return await DoveTransport.request("read",'+JSON.stringify(params)+')}catch(e){if(e.code!=="BUSY")throw e;}}await new Promise(r=>setTimeout(r,51));}throw Error("Observation busy");})()');
 return js('DoveTransport.request('+JSON.stringify(action)+','+JSON.stringify(params)+')');
}
async function switchTo(selector,enabled){
 const state='document.querySelector('+JSON.stringify(selector)+').getAttribute("aria-checked")==="true"';
 if((await js(state))!==enabled){await click(selector);await until('('+state+')==='+enabled);}
}
async function controls(){
 const d=await idle();a.equal(d.compId,scene.id);a.equal(d.scope,'full');a.equal(d.stack,true);
 await click('[data-page="library"]');await until(info+'.page==="library"&&!'+expr+'.busy');
 await switchTo('#smoothSwitch',false);await switchTo('#shakeSwitch',false);await switchTo('#beatSwitch',kind==='night');
 const v=await js(info+'.frames0');if(v!==plan.duration){await enter('#frames',plan.duration);await until(info+'.frames0==='+plan.duration)}
 const state=await idle();a.equal(state.silk,false);a.equal(state.beat,kind==='night');
 a.ok(!await js('document.getElementById("cardSearch").value'));
 return state;
}
const same=(x,y)=>typeof x==='number'&&typeof y==='number'?Math.abs(x-y)<2e-6:Array.isArray(x)&&Array.isArray(y)?(x.length===y.length&&x.every((s,i)=>same(s,y[i]))):JSON.stringify(x)===JSON.stringify(y);
function delta(got,s){
 return Object.fromEntries(Object.entries(s.patch).filter(([k,v])=>!same(got[k],v)));
}
async function build(s,i){
 stop();const name='card-'+s.frame,prev=await drive('status');stable(prev,i);
 a.ok(!exists(name+'.intent')&&!exists(name),'unresolved card or duplicate '+name);
 const input=await controls();if(prev.frame!==s.frame)stable(await drive('aim',{frame:s.frame,layers:prev.layers.length+i}),i);
 await focus();await until(expr+'.compId==='+scene.id+'&&'+expr+'.frame==='+s.frame+'&&!'+expr+'.busy',30000);
 const state=await idle();a.equal(state.scope,'full');a.ok(state.stack);a.equal(state.frame,s.frame);
 if(state.bound)a.ok(prev.instances.some(v=>v.id===state.bound.targetId&&v.uid===state.bound.uid),'unowned prior binding');
 const sel='[data-card="'+s.id+'"]';
 await js('(()=>{window.__filmClick=[];const el=document.querySelector('+JSON.stringify(sel)+');el.addEventListener("click",e=>{const start=performance.now();window.__filmClick.push({trusted:e.isTrusted,t:start});requestAnimationFrame(()=>{window.__filmClick.push({elapsed:performance.now()-start,visible:!!DovePanelInfo().progress})});},{capture:true,once:true});})()');
 intent(name,{s,input,state,scene:scene.id,layerCount:prev.layers.length+i,epoch:scene.epoch});
 const ts=performance.now();await click(sel);
 await until(info+'.bound&&!'+info+'.progress&&!'+expr+'.busy&&'+expr+'.bound&&'+expr+'.bound.uid!=='+JSON.stringify(state.bound?state.bound.uid:''),240000);
 const elapsed=performance.now()-ts;
 const ui=await idle();a.equal(ui.compId,scene.id);a.equal(ui.frame,s.frame);a.ok(ui.bound);
 const base={compId:scene.id,targetId:ui.bound.targetId};
 const receipt=await req('read',base);const after=await drive('status');
 const data={ts:clock(),s,elapsed,ui,receipt,after,events:await js('window.__filmClick'),rust:await js('DoveRust.details().timings.slice(-16)')};
 saved(name+'.new',data);
 stable(after,i+1);const active=after.instances.find(v=>v.id===base.targetId);a.ok(active);
 a.equal(receipt.instanceUid,active.uid);a.equal(active.uid,ui.bound.uid);a.ok(!prev.instances.some(x=>x.uid===active.uid||x.id===active.id));a.equal(active.preset,s.id);
 a.ok(data.events[0].trusted&&receipt.sig);a.equal(receipt.params.durationFrames,plan.duration);
 a.equal(Math.round(active.anchor),s.frame);a.equal(Math.round(active.peak===null?active.anchor:active.peak),s.frame);
 if(kind==='night')a.ok(active.info&&active.info.synced&&Math.round(active.info.peak/scene.fd)===s.frame,'audio lock absent or wrong peak');
 await calibrate(s,i,data);
}
async function calibrate(s,i,data){
 const name='card-'+s.frame,base={compId:scene.id,targetId:data.ui.bound.targetId},r=data.receipt,apply={};
 a.ok(!exists(name)&&!exists(name+'.adjust.intent'),'stop at unknown adjustment');
 a.equal(r.targetId,base.targetId);const current=await req('read',base);a.equal(current.sig,r.sig);
 let changes=delta(r.params,s);
 a.ok(!Object.hasOwn(changes,'durationFrames'),'wrong duration');
 if(Object.keys(changes).length){
  for(const key of Object.keys(changes))a.ok(Object.hasOwn(r.params,key),'missing parameter '+key);
  intent(name+'.adjust',{base,changes,expectSig:r.sig});const t=performance.now();
  apply.reply=await req('update',{...base,params:changes,expectSig:r.sig});apply.ms=performance.now()-t;
  saved(name+'.adjust.receipt',apply);
 }
 const next=await req('read',base);const host=await drive('status');
 saved(name+'.check',{changes,next,host});stable(host,i+1);a.deepEqual(delta(next.params,s),{});
 const active=host.instances.find(v=>v.id===base.targetId);a.equal(active.uid,data.ui.bound.uid);
 a.equal(Math.round(active.anchor),s.frame);a.equal(next.params.durationFrames,plan.duration);
 a.equal(await signature(),run.input);a.ok(active.silenced);
 if(kind==='night')a.ok(active.info.synced&&Math.round(active.info.peak/scene.fd)===s.frame);
 saved(name,{frame:s.frame,preset:s.id,uid:active.uid,elapsed:data.elapsed,changes,active,applied:next.params,ts:clock()});
 console.log('effect',kind,s.id,s.frame,active.uid,'changes',Object.keys(changes).join(','));
}
async function finishControls(){
 await idle();await click('[data-page="library"]');await until(info+'.page==="library"');
 if(kind==='night')await switchTo('#beatSwitch',false);
 if(plan.duration!==12){await enter('#frames',12);await until(info+'.frames0===12')}
}
async function scan(name,frames){
 const r=await drive('scan',{scan:frames});stable(r,count());saved(name,r);
}
async function renderGroup(side,home,n,from,to,rows,log,sent) {
 const page=rows.slice(from,to),fractional=side==='rawsub'||side==='sub';
 const list=page.map((frame,i)=>{const index=from+i,name='frame-'+String(index).padStart(4,'0')+'.png',file=p.join(home,name);
  if(fractional)a.ok(Number.isInteger(frame*4)&&frame>=0&&frame<scene.frames);else a.equal(frame,index);a.ok(!sent.has(index)&&!fs.existsSync(file));return {index,name,frame,file:filepath(file)};});
 const id=crypto.randomBytes(7).toString('hex'),ts=performance.now(),pending=new Set(list.map(z=>z.index)),done=new Map();
 log('batchIntent',{batchId:id,side,from,to,layers:scene.layers.length+n,list});
 for(const row of list)log('sent',{...row,epoch:scene.epoch,batchId:id});
 const result=await drive('series',{list,fractional,layers:scene.layers.length+n});
 const ack=performance.now()-ts;
 a.equal(result.scope,scene.epoch);a.equal(result.comp,scene.id);a.equal(result.ack.length,to-from);
 log('batchAck',{batchId:id,ack,reply:result});
 for(const [i,row] of list.entries()){
  const rec=result.ack[i];a.equal(rec.index,row.index);a.equal(p.resolve(rec.file),p.resolve(row.file));a.ok(Math.abs(rec.time-row.frame*scene.fd)<1e-8);
 }
 while(pending.size){
  a.ok(performance.now()-ts<360000,'inspect completed files only');
  for(const index of [...pending]) {
   const row=list[index-from],rec=result.ack[index-from];
   let b=null;
   try{
    const s=fs.lstatSync(row.file);a.ok(s.isFile()&&s.nlink===1&&s.size<128*1024*1024);
    if(s.size<80)continue;
    const fp=fs.openSync(row.file,'r');
    const last=Buffer.alloc(8);
    try{ if(fs.readSync(fp,last,0,8,s.size-8)!==8||last.toString('hex')!=='49454e44ae426082')continue; }
    finally{fs.closeSync(fp)}
    b=fs.readFileSync(row.file);a.equal(b.length,s.size);
   }catch(e){if(['EBUSY','EPERM','EACCES','ENOENT'].includes(e.code))continue;throw e;}
   const ready=performance.now()-ts;
   a.equal(b.toString('hex',0,8),'89504e470d0a1a0a');a.equal(b.toString('hex',b.length-8),'49454e44ae426082');
   a.equal(b.readUInt32BE(16),scene.width);a.equal(b.readUInt32BE(20),scene.height);a.equal(b[24],8);a.equal(b[25],6);
   const value={index,name:row.name,frame:row.frame,ref:null,time:rec.time,host:rec.ms,ack,ms:ready,bytes:b.length,depth:b[24],channels:b[25],
    sha:crypto.createHash('sha256').update(b).digest('hex'),batchId:id,available:clock(),batchCount:to-from};
   done.set(index,value);pending.delete(index);
   log('fileAck',value);
  }
  if(pending.size)await wait(23);
 }
 const ms=performance.now()-ts;
 for(const row of list)log('ready',{...done.get(row.index),groupMs:ms});
 log('batchComplete',{batchId:id,from,to,ms,available:[...done.keys()]});
 if(to%20===0||from===43||to===plan.count)console.log('group',from,to,Math.round(ms),[...done.keys()].join(','));
}
// Stop only between verified batches. The owner watches this resource trace
// separately; never force a process exit or clear a global AE cache.
function capacity(){
 const latest=process.env.DOVE_TRACE;
 if(!latest)return;
 a.match(latest,/^[a-z][a-z0-9-]{0,32}$/);const file=p.join(out,'perf-'+latest+'.tsv');
 const fd=fs.openSync(file,'r');let rows;
 try{
   const end=fs.fstatSync(fd).size,buf=Buffer.alloc(Math.min(end,3072));
   fs.readSync(fd,buf,0,buf.length,end-buf.length);
   rows=buf.toString('utf8').split(/\r?\n/).slice(0,-1).map(x=>x.split('\t')).filter(x=>x.length>=14);
 }finally{fs.closeSync(fd)}
 const data=rows.at(-1);a.ok(data&&data[2]===cfg.content&&Date.now()-Date.parse(data[0])<25000,'stale instrumentation');
 const spare=Number(data[4]),margin=Number(data[6])-Number(data[5]);
 const direct=/^[a-f0-9]{64}$/.test(cfg.zip||'')&&
   p.parse(root).root.toLowerCase()==='e:\\'&&p.parse(out).root.toLowerCase()==='c:\\'&&
   root===p.join(cfg.officialProof,'films',cfg.content,kind+'-'+tag);
 a.ok(spare>=3500&&margin>=10500&&Number(data[11])>=(direct?4352:6500)&&Number(data[12])>=12000&&
   (!direct||Number(data[13])>=30720),'resource boundary: '+data.slice(0,14).join(','));
}
async function exportFrames(side,from,to){
 const baseline=side==='raw'||side==='rawsub';a.ok(baseline||side==='live'||side==='sub'||(side==='ref'&&kind==='ruler'));const n=count();
 a.equal(n,baseline?0:plan.settings.length);
 const home=p.join(root,side);fs.mkdirSync(home,{recursive:true});
 const logFile=p.join(root,side+'.jsonl'),log=(type,data)=>fs.appendFileSync(logFile,JSON.stringify({at:clock(),type,...data})+'\n');
 const before=await drive('status');stable(before,n);a.equal(await signature(),run.input);
 const frames=(side==='sub'||side==='rawsub'||side==='ref')?plan.settings.flatMap(s=>[-1.5,-.75,-.5,-.25,0,.25,.5,.75,1.5].map(d=>s.frame+d)):
    Array.from({length:plan.count},(_,i)=>i);
 a.ok(Number.isInteger(from)&&Number.isInteger(to)&&from>=0&&to<=frames.length&&to>from);
 const past=fs.existsSync(logFile)?fs.readFileSync(logFile,'utf8').trim().split(/\r?\n/).map(JSON.parse):[];
 const sent=new Set(past.filter(x=>x.type==='sent').map(x=>x.index)),ok=past.filter(x=>x.type==='ready');
 a.equal(sent.size,ok.length,'unconfirmed render, inspect first');a.equal(ok.length,from,'explicit resume only');
 for(let i=0;i<from;i++){a.equal(ok[i].index,i);a.equal(ok[i].frame,frames[i]);const full=p.join(home,ok[i].name);a.ok(fs.lstatSync(full).isFile());a.equal(fs.statSync(full).size,ok[i].bytes)}
 if(from)a.equal(sha(p.join(home,ok.at(-1).name)),ok.at(-1).sha);
 const cap=Number(process.env.DOVE_FRAME_BATCH||1);a.ok(Number.isInteger(cap)&&cap>=1&&cap<=12);if(cap>1)a.ok(kind!=='ruler'&&['raw','rawsub','live','sub'].includes(side));
 const started=performance.now();log('batch',{side,from,to,n,epoch:scene.epoch,startFrame:before.frame,source:run.input});
 for(let index=from;index<to;index++){
  stop();capacity();const frame=frames[index],name='frame-'+String(index).padStart(4,'0')+'.png',file=p.join(home,name);
  a.ok(!sent.has(index)&&!fs.existsSync(file),'already requested');
  const disk=fs.statfsSync(home);a.ok(disk.bavail*disk.bsize>8*1024**3,'disk space threshold');
  if(index%50<cap||index===from){stable(await drive('status'),n);a.equal(await signature(),run.input)}
  if(cap>1){const end=Math.min(index+cap,to);await renderGroup(side,home,n,index,end,frames,log,sent);index=end-1;continue;}
  const ts=performance.now();log('sent',{index,frame,name,epoch:scene.epoch});
  const ack=await drive('export',{frame,file:filepath(file),layers:scene.layers.length+n,ref:side==='ref'?scene.layers[0]:null});a.equal(ack.epoch,scene.epoch);a.equal(ack.frame,frame);
  a.equal(ack.id,scene.id);a.equal(p.resolve(ack.file),file);const seen=performance.now();
  let buf=null;
  while(performance.now()-seen<120000){
   try{
    const st=fs.lstatSync(file);a.ok(st.isFile()&&st.nlink===1);
    if(st.size>64){
     const b=fs.readFileSync(file);if(b.length===st.size&&b.toString('hex',b.length-8)==='49454e44ae426082'){buf=b;break}
    }
   }catch(e){if(!['EBUSY','EPERM','EACCES','ENOENT'].includes(e.code))throw e}
   await wait(22);
  }
  a.ok(buf,'no IEND, check only');a.equal(buf.toString('hex',0,8),'89504e470d0a1a0a');a.equal(buf.readUInt32BE(16),scene.width);a.equal(buf.readUInt32BE(20),scene.height);
  const finished=performance.now();
  log('ready',{index,name,frame,ref:ack.ref,time:ack.time,host:ack.ms,ack:seen-ts,ms:finished-ts,bytes:buf.length,depth:buf[24],channels:buf[25],sha:crypto.createHash('sha256').update(buf).digest('hex')});
  if(index%100===99||index===to-1)console.log(side,index+1,'/',frames.length,Math.round(performance.now()-started));
 }
 const after=await drive('status');stable(after,n);a.equal(await signature(),run.input);
 a.equal(after.frame,before.frame);log('end',{from,to,n,ms:performance.now()-started,after});
}
main(async()=>{
 if(op==='init')return init();
 loadRun();
 if(op==='status'){const snap=scene?await drive('status'):null,ui=await js(expr);console.log(JSON.stringify({scene:snap&&{...snap,layers:snap.layers.length},ui:{comp:ui.compId,frame:ui.frame,project:ui.projectKey,editing:ui.editing,locked:ui.locked,busy:ui.busy,unknown:ui.uncertain,target:ui.bound&&ui.bound.targetId,uid:ui.bound&&ui.bound.uid}}));return}
 a.ok(scene&&exists('created'));
 if(op==='build'){
  const i=count(),n=arg?Number(arg):plan.settings.length-i;a.ok(i+n<=plan.settings.length&&n>0);
  for(let k=i;k<i+n;k++)await build(plan.settings[k],k);
  if(count()===plan.settings.length)await finishControls();
 }else if(op==='confirm'){
  // Read back the only outstanding creation. Never re-send a create or adjustment.
  const i=count(),s=plan.settings[i],name='card-'+s.frame;
  const ui=await idle(),q=await drive('status');stable(q,i+1);
  a.deepEqual(load(name+'.intent').s,s);a.ok(!exists(name)&&!exists(name+'.adjust.intent'));a.equal(Number(arg),s.frame);
  const actual=q.instances.find(v=>v.id===ui.bound.targetId);a.ok(actual&&actual.preset===s.id&&actual.uid===ui.bound.uid);
  a.equal(Math.round(actual.anchor),s.frame);a.equal(ui.compId,scene.id);a.equal(ui.frame,s.frame);
  const r=await req('read',{compId:scene.id,targetId:actual.id});a.equal(r.instanceUid,actual.uid);a.equal(r.params.durationFrames,plan.duration);
  if(kind==='night')a.ok(actual.info&&actual.info.synced&&Math.round(actual.info.peak/scene.fd)===s.frame);
  const hist=exists(name+'.new')?load(name+'.new'):null;
  if(hist)a.equal(hist.receipt.sig,r.sig);
  const data={ts:clock(),s,elapsed:hist?hist.elapsed:null,ui,receipt:r,after:q,events:hist?hist.events:await js('window.__filmClick')};
  a.ok(data.events[0].trusted&&r.sig);saved(name+'.recovered',data);
  await calibrate(s,i,data);
  if(count()===plan.settings.length)await finishControls();
 }else if(op==='check'){
  const q=await drive('status');stable(q,count());console.log(q.frame,q.instances);await scan('trace-'+arg,plan.settings.flatMap(s=>Array.from({length:33},(_,i)=>s.frame-8+i/2)));
 }else if(['raw','live','rawsub','sub','ref'].includes(op)){
  const last=(op==='rawsub'||op==='sub'||op==='ref')?plan.settings.length*9:plan.count;
  await exportFrames(op,Number(arg||0),Number(limit||last));
 }else throw Error('require explicit command');
});