'use strict';
// Execution is reserved for the single AE operator. status is disk-only.
// A run always uses a fresh tag. Never replay a write to investigate a timeout.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),f=require('./studio-shake-fixture.cjs'),m=require('./studio-shake-measure.cjs');
const {ledger,rootSignature}=require('./studio-ledger.cjs');
function panelRead(){
 const s=DoveStudioState(),p=DovePanelInfo(),r=DoveRust.details(),t=DoveTransport,q=x=>document.querySelector(x),by=x=>document.getElementById(x);
 const axes={},params={};
 for(const input of document.querySelectorAll('.shake-content .row[data-param] input.val'))axes[input.closest('.row').dataset.param]=input.value;
 for(const k in p.params)if(/^shake/.test(k))params[k]=p.params[k];
 return {alive:p.connected&&r.alive,content:r.content,session:t.session(),epoch:s.projectKey,comp:s.compId,frame:s.frame,page:p.page,scope:s.scope,
  busy:!!(s.busy||p.progress||t.observationPending()||t.unsettled().length||r.pending||s.editing||(window.DoveRawView&&DoveRawView.state().pending)),
  locked:s.locked,uncertain:s.uncertain,error:by('errorBar').hidden?'':by('errorText').textContent,moving:document.body.classList.contains('module-open'),
  frames:p.frames0,beat:s.beat,shake:by('shakeSwitch').getAttribute('aria-checked')==='true',silk:s.silk,source:s.audioSource,offset:Number(by('beatOffset').value),
  cue:s.beat&&window.DoveAudioUI?DoveAudioUI.cue(s):null,params:params,axes:axes,flash:p.params&&p.params.flash,bloom:p.params&&p.params.bloom,
  target:p.bound,uid:s.bound&&s.bound.uid,view:q('.shake-views .is-active')&&q('.shake-views .is-active').textContent,
  env:q('.shake-env input')&&q('.shake-env input').value,points:q('.shake-env-point')&&!q('.shake-env-point').hidden?Array.from(document.querySelectorAll('.shake-env-point input'),e=>e.value):null,
  align:q('.shake-content > .curve-chips:last-child button')&&q('.shake-content > .curve-chips:last-child button').textContent,
  journal:t.journal()};
}
function updates(previous,next){
 let n=Math.min(previous.length,next.length);
 while(n>0&&JSON.stringify(previous.slice(-n))!==JSON.stringify(next.slice(0,n)))n--;
 if(previous.length&&n===0)throw Error('journal overlap lost');
 const added=next.slice(n).filter(e=>e.action==='update');
 a(added.every(x=>x.code==='ok'),'failed update');return added.length;
}
function status(cfg,opt,home) {
 const open=fs.existsSync(home.context)?d.read(home.context):null;
 if(open){a.equal(open.tag,opt.tag);a.equal(open.group,opt.group);a.equal(open.content,cfg.content);}
 const pending=open?ledger(home.folder,open).outstanding().map(x=>x.card):[];
 return {tag:opt.tag,group:opt.group,content:cfg.content,folder:home.folder,pending,
  lock:fs.existsSync(home.lock),complete:fs.existsSync(home.report),fixture:open?.fixture,opened:open?.created};
}
function compare(q,t,allowSync=false){
 a.equal(q.target,t.id);a.equal(q.uid,t.uid);a.equal(q.frame,153);
 if(!allowSync)for(const k of f.fields.concat('shakeIso','shakeLoop'))a.equal(q.params[k],t.measurement.params[k],'readback '+k);
}
function localSources(cfg) {
 const hashes={};
 for(const key of ['js/shake-math.js','js/peak-time.js','js/curve-model.js']){
  const expected=d.sha(fs.readFileSync(path.join(__dirname,'../Dove',key)));
  const actual=d.sha(fs.readFileSync(path.join(cfg.extension,key)));
  a.equal(expected,actual,'installed math changed '+key);hashes[key]=actual;
 }
 for(const key of ['index.html','js/panel.js','js/shake-ball.js','js/shake-env-view.js'])hashes[key]=d.sha(fs.readFileSync(path.join(cfg.extension,key)));
 return hashes;
}
async function drive(h,opt){
 const {cfg,probe,js,until,click,enter,focus,wait,call}=h;
 const home=f.paths(cfg,opt,false),base=d.config(opt.run);
 a.equal(cfg.output,base.output);a.equal(cfg.content,base.content);a.equal(h.id,opt.run);
 const fixtureHash=()=>{d.regular(cfg.fixture);return d.sha(fs.readFileSync(cfg.fixture));};
 const pscript='('+panelRead.toString()+')()',panel=()=>js(pscript);
 const pause=()=>{a(!stopped&&!fs.existsSync(home.pause),'paused before next action');const space=fs.statfsSync(cfg.output);a(space.bavail*space.bsize>=9*1024**3,'less than 9 GiB free');};
 let context=null,book=null,stopped=false;
 async function idle(timeout=30000){
  const start=Date.now();
  do{
   const p=await panel();
   a(p.alive&&p.content===cfg.content&&p.session&&p.epoch&&!p.uncertain&&!p.locked,'panel unavailable or unresolved');
   a(!p.error,p.error||'panel fault');
   if(context){a.equal(p.epoch,context.epoch);a.equal(p.session,context.session);}
   if(!p.busy)return p;await wait(95);
  }while(Date.now()-start<timeout);
  throw Error('host, panel, proof or write pending');
 }
 const read=fixture=>probe(fixture.read,{quiet:true});
 if(opt.op==='peek'){
  const report=status(cfg,opt,home);a(!report.lock,'another operation owns AE');
  const view=await idle();
  const checks=[];
  for(const card of opt.cards){
   const raw=await read(f.fixture(cfg,opt,card,home));
   checks.push({name:raw.name,id:raw.id,active:raw.active,epoch:raw.epoch,live:raw.live.map(t=>({id:t.id,preset:t.preset,uid:t.uid,params:t.measurement.params}))});
  }
  console.log(JSON.stringify({report,checks,panel:view}));return;
 }
 a.equal(opt.op,'run');a(!fs.existsSync(home.folder),'fresh tag required');
 const lock={pid:process.pid,group:opt.group,tag:opt.tag,run:opt.run,content:cfg.content,at:new Date().toISOString()};
 const stop=()=>{stopped=true;};
 d.save(home.lock,lock);process.on('SIGINT',stop);
 try{
  pause();
  const start=await idle(),first=await read(f.fixture(cfg,opt,opt.cards[0],home));
  a.equal(start.comp,2);a(!start.target&&!first.id&&!first.dirty,'need clean unbound fixture');a.equal(first.active,2);
  a.equal(first.epoch,start.epoch);a.equal(first.root.length,47);
  a.equal(await h.signature(),fs.readFileSync(path.join(cfg.output,'layer-signature.txt'),'utf8'));
  const hashes=localSources(cfg);
  f.paths(cfg,opt,true);
  const digests=f.stage(home);
  context={...lock,created:lock.at,fixture:fixtureHash(),epoch:first.epoch,session:start.session,
    rootSignature:rootSignature(first),hashes,digests,bpc:first.bpc,space:first.space,initialPanel:start};
  d.save(home.context,context);book=ledger(home.folder,context);
  const report={group:opt.group,tag:opt.tag,content:cfg.content,folder:home.folder,fixture:context.fixture,results:[]};
  let previous=first;
  for(const card of opt.cards){
   const fixture=f.fixture(cfg,opt,card,home);
   const result={key:card.key,steps:[]};report.results.push(result);
   let prepared=null,target=null;
   async function observe(){
    const p=await idle(),state=m.check(await read(fixture),context,fixture,prepared,target);
    a.equal(p.comp,state.id);a.equal(p.frame,153);
    return {p,state};
   }
   async function action(label,details,fn){
    pause();a.equal(book.outstanding().length,0,'unknown result');
    const entry=book.begin(card.key+'--'+label,'apply',details);
    const r=await fn();book.finish(entry,r);return r;
   }
   async function activate(){
    const p=await idle();
    if(p.moving||p.page!=='library'){await click('[data-page="library"]');await until('DovePanelInfo().page==="library"&&!document.body.classList.contains("module-open")');}
    await idle();
   }
   async function toggle(id,on){
    const expr='document.getElementById('+JSON.stringify(id)+').getAttribute("aria-checked")==="true"';
    if(await js(expr)!==on){await click('#'+id);await until('('+expr+')==='+String(on));}
   }
   await activate();
   const old=await read(fixture);
   a(!old.id);a.equal(old.active,previous.active);a.equal(rootSignature(old),context.rootSignature);a.equal(old.epoch,context.epoch);
   f.verifyInputs(home,digests);
   const made=await action('create',{name:fixture.name,from:old.active},async()=>({
    reply:await probe(fixture.create(context.epoch,previous.active,previous.activeComment),{quiet:true})
   }));
   a(made.reply.id>2&&made.reply.frame===153&&made.reply.layers===4&&made.reply.name===fixture.name);
   await focus();await until('DoveStudioState().compId==='+made.reply.id+'&&DoveStudioState().frame===153&&!DoveStudioState().bound&&!DoveStudioState().busy',40000);
   prepared=(await observe()).state;
   a.equal(prepared.id,made.reply.id);a(!prepared.live.length);
   const configured=await action('configure',{id:prepared.id,card},async()=>{
    if((await idle()).scope!=='full'){await click('#scopeSeg [data-v=full]');await until('DoveStudioState().scope==="full"');}
    await toggle('smoothSwitch',false);await toggle('shakeSwitch',card.shake);await toggle('beatSwitch',card.beat);
    if((await idle()).frames!==12){await enter('#frames',12);await until('DovePanelInfo().frames0===12');}
    if(card.beat){
     await click('#audioReload');
     await until('Array.from(document.getElementById("audioSource").options).some(x=>x.value==="mix")&&!DoveStudioState().busy');
     if(String((await idle()).source)!=='mix'){
      await js('(()=>{const el=document.getElementById("audioSource");el.value="mix";el.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
     }
     await click('#beatAuto');await until('Number(document.getElementById("beatOffset").value)===0&&!DoveStudioState().busy');
     const old=(await idle()).journal.filter(e=>e.action==='audioInspect');
     await click('#audioAnalyze');
     await until('JSON.stringify(DoveTransport.journal().filter(x=>x.action==="audioInspect"))!== '+JSON.stringify(JSON.stringify(old))+'&&!DovePanelInfo().progress&&!DoveStudioState().busy',150000);
    }
    if(await js('!!document.querySelector("[data-collection=all]:not([aria-pressed=true])")'))await click('[data-collection=all]');
    await js('(()=>{const f=document.getElementById("cardSearch");f.value="flash";f.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
    await until('document.querySelector("[data-card=flash]")');
    return await observe();
   });
   const cp=configured.p;
   a.equal(cp.scope,'full');a.equal(cp.frames,12);a.equal(cp.shake,card.shake);a.equal(cp.beat,card.beat);
   a(!cp.silk&&!cp.target&&!configured.state.live.length&&cp.page==='library');
   if(card.beat){a.equal(cp.cue?.candidate,155);a.equal(cp.cue?.target,155);a.equal(cp.offset,0);a.equal(cp.source,'mix');}
   const applied=await action('apply',{id:prepared.id,shake:card.shake,beat:card.beat},async()=>{
    const current=await observe();a.equal(current.p.target,null);a(!current.state.live.length);
    await click('[data-card="flash"]');
    await until('DoveStudioState().bound&&!DovePanelInfo().progress&&!DoveStudioState().busy',150000);
    if((await idle()).page!=='adjust'){await click('[data-page="adjust"]');await until('DovePanelInfo().page==="adjust"');}
    return observe();
   });
   const firstMeasure=m.verify(applied.state,card,{initial:true});
   target=applied.state.live[0];compare(applied.p,target);result.applied=firstMeasure;result.comp=prepared.id;
   console.log('applied',card.key,prepared.id,firstMeasure.expected,firstMeasure.strongest,firstMeasure.delta);
   const actions=require('./studio-shake-actions.cjs'),ui=actions.controls(h),captures=[];
   let observed=applied;
   async function step(label,count,fn){
    const before=await idle();compare(before,target);a.equal(before.comp,prepared.id);
    const prior=target;
    const recorded=await action(label,{uid:target.uid,expectedUpdates:count},async()=>{
     await fn();await wait(100);
     return await observe();
    });
    const after=recorded.state.live[0],p=recorded.p;
    const writes=updates(before.journal,p.journal);a.equal(writes,count,label+' update count');
    a.equal(p.comp,prepared.id);compare(p,after);a.equal(p.shake,card.shake);a.equal(p.beat,card.beat);a(!p.silk);
    a.deepEqual(after.window,prior.window);a.equal(after.timing?.sample,prior.timing?.sample);
    if(!count)a.deepEqual(after.measurement,prior.measurement,'unexpected change from '+label);
    if(!label.startsWith('neutral-')){
     for(const k of ['flash','bloom','master'])a.equal(after.measurement[k],prior.measurement[k],'unrelated '+k+' changed');
    }
    const summary=m.verify(recorded.state,card);
    result.steps.push({label,writes,...summary});target=after;observed=recorded;
    console.log(label,writes,summary.delta);
    return {...p,confirmed:after.measurement.params};
   }
   async function capture(key){
    const file=path.join(home.folder,'axis-'+key+'.png');
    const frame=opt.group==='motion5'?155:153;
     const result=await action('capture-'+key,{uid:target.uid,frame},async()=>{
     const p=await idle();compare(p,target);
     const reply=await probe(fixture.local(observed.state,'png',file,frame),{quiet:true});
     a.equal(reply.frame,frame);a.equal(reply.id,prepared.id);a.equal(reply.uid,target.uid);
     const until=Date.now()+90000;
     do{
      if(fs.existsSync(file)){
       try{return {reply,...m.measured(file)};}catch(err){if(Date.now()>=until)throw err;}
      }
      await wait(65);
     }while(Date.now()<until);
     throw Error('no complete PNG, do not retry');
    });
    captures.push({...result,formula:m.verify(observed.state,card)});
   }
   async function history(label,expected){
    // History is a separate, deliberately tiny branch. The previous confirmed
    // edit and current target must still be at the top before each command.
    const before=await observe();a.deepEqual(before.state.live[0].measurement,target.measurement);
    const after=await action(label,{uid:target.uid,from:target.measurement.params,to:expected.params},async()=>{
     const reply=await probe(fixture.local(before.state,label),{quiet:true});
     await focus();await wait(340);
     const state=await read(fixture);
     return {reply,state,p:await idle()};
    });
    m.check(after.state,context,fixture,prepared,target);
    const t=after.state.live[0];a.deepEqual(t.measurement.params,expected.confirmed||expected.params,label+' host parameter mismatch');
    const summary=m.verify(after.state,card);
    const checkSync=()=>until('DovePanelInfo().bound==='+t.id+'&&DovePanelInfo().params.shakeEnv==='+JSON.stringify(expected.env),15000);
    if(after.p.params.shakeEnv!==expected.env)await checkSync();
     if(opt.group==='motionundo')await until('DovePanelInfo().bound==='+t.id+'&&DovePanelInfo().params.shakeLoop===1&&(DovePanelInfo().params.shakeIso||0)==='+(expected.params.shakeIso||0),15000);
    const final=await idle();compare(final,t);a.equal(final.env,expected.env);
    result.steps.push({label,command:after.reply.command,readback:final.env,...summary});target=t;observed=after;
   }
   if(opt.group!=='switches'){
    await until('!!document.querySelector(".shake-env-canvas")');
    if(await js('document.querySelector(".shake-content").closest(".body").hidden')){
     const id=await js('document.querySelector(".shake-content").closest(".body").id');
     a.match(id,/^studioGroup-\d+$/);await click('.studio-disclosure[aria-controls="'+id+'"]');
    }
    await actions[opt.group]({ui,step,capture,history});
    if(opt.group==='axes'){result.captures=captures;result.motion=m.compareMarkers(captures);}
    if(opt.group==='motion5'){result.captures=captures;result.motion=actions.compareMotion(captures);}
   }
   previous=(await observe()).state;compare(await idle(),previous.live[0]);
   a.equal(book.outstanding().length,0);a.equal(fixtureHash(),context.fixture);
  }
  await idle();a.equal(await h.signature(),fs.readFileSync(path.join(cfg.output,'layer-signature.txt'),'utf8'));
  a.deepEqual(localSources(cfg),context.hashes);
  report.active=previous.id;report.activeMark=previous.activeComment;report.finished=new Date().toISOString();
  report.branch='node qa/branch.cjs ae501 sk-'+opt.tag+' '+report.active+' '+report.fixture+' save';
  d.save(home.report,report);
  console.log(JSON.stringify({folder:home.folder,group:opt.group,verified:report.results.map(x=>x.key),active:report.active,branch:report.branch}));
 }finally{
  process.off('SIGINT',stop);
  if(fs.existsSync(home.lock)&&JSON.stringify(d.read(home.lock))===JSON.stringify(lock))fs.unlinkSync(home.lock);
 }
}
function launch(argv){
 const opt=f.args(argv);
 if(opt.op==='status'){
  const cfg=d.config(opt.run);cfg.proof=path.join(cfg.output,'pending');
  const home=f.paths(cfg,opt,false);console.log(JSON.stringify(status(cfg,opt,home)));return;
 }
 process.env.DOVE_WRITE_LOCAL='1';
 const h=require('./controls.cjs');h.main(()=>drive(h,opt));
}
module.exports={drive,status,updates,panelRead};
if(require.main===module)launch(process.argv.slice(2));
