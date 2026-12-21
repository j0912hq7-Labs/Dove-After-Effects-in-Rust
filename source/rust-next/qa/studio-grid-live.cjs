'use strict';
// Only the designated operator can run this on an already verified scratch
// AEP. No synthetic UI host, direct graph calls, save, open, or item removal.
//   node qa/studio-grid-live.cjs ae501 status q1
//   node qa/studio-grid-live.cjs ae501 run q1 pip pilot   (18,16,1 only)
//   node qa/studio-grid-live.cjs ae501 run q2 all full    (fresh branch)
//   node qa/studio-grid-live.cjs ae501 recover q2         (observe only)
// pause-<batch>.txt in DOVE_LAB/<run> stops BEFORE the next operation.
process.env.DOVE_WRITE_LOCAL='1';
const C=require('./controls.cjs');
const {fs,path,id,cfg,out,main,probe,js,click,enter,val,until,focus,assert:a,signature,wait,log}=C;
const disk=require('./studio-assets.cjs'),G=require('./studio-grid-host.cjs');
const verify=require('./studio-grid-files.cjs');
const [op,tag,token='all',mode='full']=process.argv.slice(3);
const selected=token==='all'?G.all:token.split(',');
a(['run','status','recover'].includes(op));a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
a(['pilot','full'].includes(mode));a.equal(new Set(selected).size,selected.length);
for(const card of selected)a(G.all.includes(card));
const base=disk.config(id);a.equal(base.output,out);a.equal(base.content,cfg.content);
const folder=disk.child(out,['pending','studio-grid',cfg.content,tag],true);
const context=path.join(folder,'context.json'),lockFile=path.join(out,'studio-operation.lock');
const pause=path.join(out,'pause-'+tag+'.txt');
let ctx=fs.existsSync(context)?disk.read(context):null,book=ctx?G.journal(folder,ctx):null;
const sourceSha=()=>{disk.regular(base.fixture);return disk.sha(fs.readFileSync(base.fixture));};
const digest=value=>disk.sha(JSON.stringify(value));
const script=card=>G.spec(base,tag,card);
let stop=false;
process.on('SIGINT',()=>{stop=true;console.log('Pause requested after the current operation');});
function proceed(){
 a(!stop&&!fs.existsSync(pause),'paused before next operation');
 const free=fs.statfsSync(out);a(free.bavail*free.bsize>10*1024**3,'less than 10 GiB available');
}
function panel(){
 return js('('+function(){
  const s=DoveStudioState(),p=DovePanelInfo(),r=DoveRust.details(),t=DoveTransport;
  return {connected:p.connected,alive:r.alive,content:r.content,engine:r.sha,comp:s.compId,frame:s.frame,epoch:s.projectKey,session:t.session(),
    fields:p.frames0,scope:s.scope,stack:s.stack,enhanced:s.silk,beat:s.beat,shake:document.getElementById('shakeSwitch').getAttribute('aria-checked'),
    page:p.page,camera:document.body.classList.contains('module-open'),busy:s.busy,editing:s.editing,progress:p.progress,locked:s.locked,uncertain:s.uncertain,
    reads:t.observationPending(),unsettled:t.unsettled().length,rust:r.pending,proof:window.DoveRawView?DoveRawView.state().pending:0,
    instance:s.bound&&{id:s.bound.targetId,uid:s.bound.uid,preset:s.bound.preset,peak:s.bound.cue?.peak,master:p.params?.master},
    update:r.timings.filter(x=>x.action==='update').slice(-1)[0]||null};
 }.toString()+')()');
}
async function idle(){
 const limit=Date.now()+90000;
 do{
  const p=await panel();
  a(p.alive&&p.connected&&!p.uncertain&&!p.locked&&!p.camera&&p.content===cfg.content,'host or panel unavailable');
  if(ctx){
   a.equal(p.session,ctx.session);a.equal(p.engine,ctx.engine);
  }
  if(!p.busy&&!p.progress&&!p.editing&&!p.rust&&!p.proof&&!p.reads&&!p.unsettled)return p;
  await wait(85);
 }while(Date.now()<limit);
 throw Error('panel still busy or host has an unknown outcome');
}
function setup(p){
 a.equal(p.frame,61);a.equal(p.fields,12);a.equal(p.scope,'full');a(p.stack);
 a(!p.enhanced&&!p.beat&&p.shake==='false');
 if(ctx)a.equal(p.epoch,ctx.epoch);
}
async function observe(card){
 const state=await probe(script(card).code('read'),{quiet:true});
 if(ctx){
  a.equal(state.epoch,ctx.epoch);
  a.equal(digest(state.root),ctx.rootSignature,'original comp, selection, time or queue changed');
 }
 return state;
}
function matched(card,state,p,level=null){
 setup(p);const shot=state.shot;
 a(shot&&shot.id!==2&&shot.id===state.active&&shot.id===p.comp);
 a.equal(shot.mark,script(card).mark);a.equal(shot.frame,61);a.deepEqual(shot.factor,ctx.baseFactor);
 if(level===null){
  a.equal(shot.layers,47);a(!shot.live&&!p.instance);
 }else{
  const m=shot.live;
  a(m&&m.uid&&m.id&&m.preset===card&&!m.enhanced);
  a.equal(m.master,level);a.equal(m.peak,61);a.equal(m.last-m.first+1,12);
  a.deepEqual(p.instance,{id:m.id,uid:m.uid,preset:card,peak:61,master:level});
 }
 return shot;
}
async function readShot(card,level){
 const p=await idle();return matched(card,await observe(card),p,level);
}
async function showLibrary(){
 const p=await idle();
 if(p.page!=='library'){await click('[data-page="library"]');await until('DovePanelInfo().page==="library"');}
 await idle();
}
async function create(card){
 const spec=script(card);
 await showLibrary();const before=await observe(card);
 a(!before.shot&&(before.active===2||before.previous),'unexpected composition');
 if(before.active!==2){
  const owned=G.all.find(k=>script(k).mark===before.previous);
  a(owned&&book.result(owned,'finish')?.id===before.active,'previous card not confirmed');
 }
 proceed();
 const entry=book.begin(card,'create',{active:before.active,previous:before.previous,epoch:ctx.epoch,
  baseTime:ctx.baseTime,baseFactor:ctx.baseFactor});
 const result=await probe(spec.code('create',entry.details),{quiet:true});
 a.equal(result.epoch,ctx.epoch);a.equal(result.mark,spec.mark);a.equal(result.frame,61);a.notEqual(result.id,2);
 await focus();
 await until('DoveStudioState().compId==='+result.id+'&&!DoveStudioState().bound&&DoveStudioState().frame===61',45000);
 const shot=await readShot(card,null);a.equal(shot.id,result.id);
 return book.finish(entry,shot);
}
async function change(card,prev,step,level){
 const applying=step==='apply';
 if(applying){
  await showLibrary();
  const css='[data-card="'+card+'"]';
  await js('(()=>{const e=document.getElementById("cardSearch");e.value='+JSON.stringify(card)+';e.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
  const selector='document.querySelector('+JSON.stringify(css)+')';
  await until(selector+'&&'+selector+'.getClientRects().length&&!'+selector+'.disabled');
 }else{
  if((await idle()).page!=='adjust')await click('[data-page="adjust"]');
  await until('DovePanelInfo().page==="adjust"');
 }
 const p=await idle(),before=matched(card,await observe(card),p,prev.live?prev.live.master:null);
 a.deepEqual(G.guard(before),G.guard(prev),'actor changed before click');
 proceed();
 const entry=book.begin(card,step,{level,before:G.summary(before),tx:p.update?.id||null});
 if(applying)await click('[data-card="'+card+'"]');else await enter(val('master'),level);
 await until('DoveStudioState().bound&&DovePanelInfo().params.master==='+level+'&&!DoveStudioState().busy&&!DovePanelInfo().progress',220000);
 const ui=await idle(),shot=matched(card,await observe(card),ui,level);
 verifyChange(entry,shot,ui);
 return book.finish(entry,shot);
}
function verifyChange(entry,shot,p){
 const d=entry.details;
 a.equal(shot.id,d.before.comp);a.equal(shot.live.master,d.level);
 if(entry.step==='apply')return;
 a.equal(shot.live.uid,d.before.uid);a.equal(shot.live.id,d.before.target);
 const tx=p.update;
 a(tx&&tx.id!==d.tx&&tx.uid===shot.live.uid&&!tx.query&&!tx.code,'missing matching update receipt');
}
async function confirmImage(entry,reply,observed=false){
 const {card,step,details:d}=entry;
 const file=path.join(folder,card,step+'.png');
 const limit=Date.now()+(observed?0:120000);
 let info;
 do{
  try{info=verify.inspect(file,d.k);break;}
  catch(err){if(Date.now()>=limit)throw err;}
  await wait(65);
 }while(!observed);
 a(info,'unknown frame state');
 if(reply){
  a.equal(reply.frame,d.f);a.equal(reply.factor,d.k);a.equal(reply.epoch,ctx.epoch);
  a.deepEqual(reply.restored,d.shot.factor);
  for(const k of ['comp','uid','target','master'])a.equal(reply[k],d.shot[k]);
 }
 const record={info,reply,ms:Date.now()-Date.parse(entry.at),observed};
 if(d.label==='n0'||(d.label==='n100'&&d.k===1&&d.f===61)){
  const before=d.label==='n0'?'raw':'initial';
  const prior=book.result(card,G.key(before,d.k,d.f));
  a(prior);
  record.equal=verify.same(path.join(folder,card,prior.info.file),file,prior.info,info);
 }
 book.finish(entry,record,observed);
}
async function image(card,shot,label,k,f){
 const step=G.key(label,k,f),file=path.join(folder,card,step+'.png');
 if(book.result(card,step))return;
 proceed();a(!fs.existsSync(file),'unexpected output');
 const ui=await idle();
 setup(ui);a.equal(ui.comp,shot.id);
 if(shot.live)a(ui.instance&&ui.instance.uid===shot.live.uid&&ui.instance.master===shot.live.master);
 else a(!ui.instance);
 const entry=book.begin(card,step,{label,k,f,shot:G.summary(shot)});
 const reply=await probe(script(card).code('frame',{epoch:ctx.epoch,guard:G.guard(shot),factor:k,frame:f,file:file.replace(/\\/g,'/')}),{quiet:true});
 await confirmImage(entry,reply);
}
async function series(card,shot,label){
 const factors=label==='initial'?[1]:ctx.scales,times=label==='initial'?[61]:G.frames;
 for(const k of factors)for(const f of times)await image(card,shot,label,k,f);
}
async function handle(card){
 const done=book.result(card,'finish');
 if(done){
  verify.complete(folder,ctx,book,card);
  console.log('verified',card,done.id);return;
 }
 const clean=book.result(card,'create')||await create(card);
 await series(card,clean,'raw');
 let shot=book.result(card,'apply')||await change(card,clean,'apply',100);
 await series(card,shot,'initial');
 for(const n of [0,1,100]){
  const step='master-'+n;
  shot=book.result(card,step)||await change(card,shot,step,n);
  await series(card,shot,'n'+n);
 }
 const end=await readShot(card,100);
 a.deepEqual(G.guard(end),G.guard(shot));a.equal(sourceSha(),ctx.originalSha);
 const report=verify.complete(folder,ctx,book,card);
 const entry=book.begin(card,'finish',{id:shot.id,uid:shot.live.uid});
 book.finish(entry,{id:shot.id,...report});
 console.log('captured',card,shot.id,report);log('studio-grid',{card,tag,id:shot.id,...report});
 a.equal(report.issues.length,0,'pixel mismatch, inspect evidence before continuing');
}
async function recover(entry){
 const {card,step,details:d}=entry;
 const p=await idle(),state=await observe(card);
 if(step==='create'){
  const shot=matched(card,state,p);book.finish(entry,shot,true);
 }else if(step==='apply'||step.startsWith('master-')){
  const shot=matched(card,state,p,d.level);verifyChange(entry,shot,p);
  book.finish(entry,shot,true);
 }else if(step==='finish'){
  const shot=matched(card,state,p,100);a.equal(shot.id,d.id);a.equal(shot.live.uid,d.uid);
  book.finish(entry,{id:d.id,...verify.complete(folder,ctx,book,card)},true);
 }else{
  const shot=matched(card,state,p,d.shot.master);
  a.deepEqual(G.summary(shot),d.shot);
  await confirmImage(entry,null,true);
 }
 console.log('verified existing state without replay',card,step);
}
main(async()=>{
 if(op==='status'){
  const ui=await panel(),state=await observe(selected[0]);
  console.log(JSON.stringify({tag,ui,ctx,active:state.active,mark:state.previous,shot:state.shot?G.summary(state.shot):null,
   pending:book?book.pending().map(e=>[e.card,e.step]):[],lock:fs.existsSync(lockFile)}));
  return;
 }
 const lock={at:new Date().toISOString(),pid:process.pid,tag,run:id,op};
 disk.save(lockFile,lock);
 try{
  const p=await idle(),s=await observe(selected[0]);
  setup(p);a.equal(p.epoch,s.epoch);a.equal(s.root.bitDepth,8);
  const fields={run:id,tag,content:cfg.content,engine:p.engine,session:p.session,epoch:s.epoch,
   rootSignature:digest(s.root),baseTime:s.root.time,baseFactor:s.root.resolution,originalSha:sourceSha()};
  if(!ctx){
   proceed();a.equal(op,'run');a.equal(p.comp,2);a.equal(s.active,2);a(!p.instance&&!s.shot);
   a.equal(fs.readdirSync(folder).length,0);
   if(fs.existsSync(path.join(out,'layer-signature.txt')))await signature();
   ctx={...fields,scales:mode==='pilot'?G.pilot:G.scales};
   disk.save(context,ctx);book=G.journal(folder,ctx);
  }
  for(const [k,v]of Object.entries(fields))a.deepEqual(ctx[k],v,k);
  const pending=book.pending();
  if(op==='recover'){
   a.equal(pending.length,1,'recover only a single known intent');
   await recover(pending[0]);return;
  }
  a.deepEqual(ctx.scales,mode==='pilot'?G.pilot:G.scales);
  a(!pending.length,'an outcome is unconfirmed. Inspect status, never resend.');
  for(const card of selected){
   if(stop||fs.existsSync(pause))break;
   await handle(card);
  }
  const end=await observe(selected[0]);
  a.equal(sourceSha(),ctx.originalSha);a.equal(book.pending().length,0);
  console.log(JSON.stringify({tag,active:end.active,mark:end.previous,originalSha:ctx.originalSha,folder,scales:ctx.scales}));
 }finally{
  if(fs.existsSync(lockFile)&&digest(disk.read(lockFile))===digest(lock))fs.unlinkSync(lockFile);
 }
});
