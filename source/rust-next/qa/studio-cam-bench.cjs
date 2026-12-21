'use strict';
// A private branch driver, never imported by the CEP. The parent is the sole operator.
// Mutations are serialized, filed before dispatch and blocked permanently on an unknown result.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),{make,fixtureTask}=require('./studio-fixture.cjs');
const {ledger,rootSignature,checkShot,tick,pngInfo}=require('./studio-ledger.cjs');
const cw='document.getElementById("module-camera").contentWindow';
const ascii=v=>JSON.stringify(v).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function descriptor(cfg,tag,card,inputs,twins){
 const original=make(cfg,tag,card,inputs);
 if(!twins)return original;
 a.equal(card.kind,'roto');a.equal(twins.base,inputs.inputDigest);
 a.equal(twins.pairDigest,'569e582915cc0cf4e1aaf8fc734661b13ed0d71878c0d474dceae185b8060732');
 const {mark,name}=original,label=mark.slice(0,-('card-'+card.id).length),prefix=name.slice(0,-8);
 for(const side of ['A','B'])a.equal(path.resolve(twins.files[side]),path.join(cfg.output,'studio-twins-v1',side,side+'_0000.png'));
 return {mark,name,code(action,extra={}){
  a(['read','create','frame','raw'].includes(action));
  if(action!=='read')a(extra.epoch);
  return 'return ('+fixtureTask.toString()+')('+ascii({...extra,action,name,prefix,mark,label,card:card.id,files:twins.files,content:cfg.content})+');';
 }};
}
function scopedTask(x,task) {
 var comp=p.activeItem,found=null,fx=null,k,layer,m,dt=1/30;
 if(g.DoveContent!==x.content||!g.DoveRustHost||g.DoveRustHost.epoch()!==x.epoch||
    app.version!=='27.0x78'||p.renderQueue.rendering)throw Error('not the expected idle build');
 if(!comp||!(comp instanceof CompItem)||comp.id===2||comp.id!==x.comp||comp.comment!==x.mark||
    comp.width!==640||comp.height!==360||Math.abs(comp.frameDuration-dt)>1e-6||
    Math.abs(comp.time-(x.vintage&&x.preset.indexOf('roto-')===0?2:.6))>1e-5||comp.resolutionFactor[0]!==1||comp.resolutionFactor[1]!==1)
  throw Error('wrong active exercise');
 for(k=1;k<=comp.numLayers;k++){
  layer=comp.layer(k);
  if(g.DoveRoto.isReveal(layer))m=g.DoveRoto.metadata(layer);
  else if(g.DoveCamera.isMove(layer))m=g.DoveCamera.metadata(layer);
  else continue;
  if(found||layer.id!==x.id||!layer.enabled||m.uid!==x.uid||m.preset!==x.preset||
     g.DoveJSON.stringify(m.params)!==x.proof)throw Error('unexpected effect');
  found=layer;fx=m;
 }
 if(!found)throw Error('missing effect');
 return task(x,comp,found,fx);
}
function targetOf(card,shot,prepared,duration=12) {
 a.equal(shot.id,prepared.id);a.equal(shot.effects.length,1);
 const m=shot.effects[0];a.equal(m.preset,card.id);a.equal(m.kind,card.kind);
 a(m.active&&Number.isSafeInteger(m.id)&&m.id>0&&!prepared.source.some(s=>s.id===m.id));
 a(Number.isSafeInteger(m.first)&&m.first>=0&&Number.isSafeInteger(m.last)&&m.last<36);
 a.equal(m.last-m.first+1,duration);a(m.uid&&typeof m.proof==='string');
 if(m.kind==='camera')a.equal(m.first,18);
 else {a.equal(m.peak,18);a.equal(m.params.durationFrames,duration);}
 return {comp:shot.id,id:m.id,uid:m.uid,first:m.first,last:m.last,peak:m.peak,proof:m.proof};
}
function scopedCode(task,ctx,shot,card,target,extra={}) {
 a.equal(shot.id,target.comp);a.notEqual(shot.id,2);a.equal(shot.effects.length,1);
 a.equal(shot.effects[0].id,target.id);a.equal(shot.effects[0].uid,target.uid);
 const x={...extra,...target,preset:card.id,mark:shot.mark,epoch:ctx.epoch,content:ctx.content,vintage:ctx.vintage===true};
 if(x.vintage){
  a(/^Dove Vintage QA ae501 /.test(x.mark));a.notEqual(task,historyTask,'a ruler never changes history');
 }
 return 'return ('+scopedTask.toString()+')('+ascii(x)+','+task.toString()+');';
}
function historyTask(x,comp,layer,m) {
 if(x.cmd!==16&&x.cmd!==2035)throw Error('unsupported history request');
 if(m.kind!=='roto'||m.frames!==x.frames||comp.numLayers!==x.layers)throw Error('history marker changed');
 var v=comp.openInViewer();if(!v||v.setActive()===false)throw Error('viewer unavailable');
 app.executeCommand(x.cmd);
 return {cmd:x.cmd};
}
async function drive(h,options,exercise) {
 const {id,out,cfg,js,call,log,wait,click,enter,focus,until,probe}=h;
 const {op,tag,group,cards,twins,defaults}=options;
 a.equal(id,'ae501');a.equal(cfg.run,id);a.equal(cfg.fixture,path.join(out,'fixture.aep'));
 a.equal(cfg.proof,path.join(out,'pending'));a.equal(path.basename(cfg.extension),'DoveRustLab_'+id);
 a(['status','run'].includes(op));a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);a(cards.length);
 const base=disk.config(id);a.equal(base.content,cfg.content);a.equal(base.output,out);
 const legacy=options.vintage===true?require('./studio-cam-vintage-fixture.cjs'):null;
 const inputs=legacy?legacy.manifest(base,tag,group,options):disk.stage(out,false);
 const inspect=legacy?legacy.checkShot:checkShot,expected=legacy?legacy.targetOf:targetOf;
 const anchor=card=>legacy?card.reference.cti:18;
 const makeBook=(dir,ctx)=>ledger(dir,legacy?{...ctx,tag:ctx.tag+'-'+ctx.input}:ctx);
 const pair=twins?require('./studio-roto-pair.cjs').paired(out,false):null;
 const location=path.join(out,'pending','studio',cfg.content,tag);
 const folder=legacy?legacy.location(base,tag,op==='run'):(op==='status'&&!fs.existsSync(location)?location:disk.locations(base,tag,op==='run'));
 const contextFile=path.join(folder,'exercise.json');
 const stopFile=path.join(folder,'pause.txt'),lockFile=path.join(out,'studio-operation.lock');
 const fixtureSha=()=>{disk.regular(base.fixture);return disk.sha(fs.readFileSync(base.fixture));};
 const shotOf=card=>legacy?legacy.descriptor(base,tag,card):descriptor(base,tag,card,inputs,pair);
 let context=null,book=null,stop=false;
 const interrupt=()=>{stop=true;};process.on('SIGINT',interrupt);
 function assertRunning(){
  a(!stop&&!fs.existsSync(stopFile),'paused before next action');
  // Even the full 17-camera matrix (cm06) wrote 184 MB of PNGs. These
  // smaller single-rig cases check before every further host operation.
  // Single-card twin captures contain 14-17 low-resolution frames.
  // Keep the original floors for all other cases and large batches.
  const smallTwin=twins && cards.length===1 && /^rp[0-9]{2}$/.test(tag);
  // Up to 72 low-resolution frames from the known wheel fixture.
  const tinyWheel=/^wh[0-9]{2}$/.test(tag)&&/^wheel-(?:all|portal|match|matchleak)$/.test(group)&&
   cards.length<=3&&cards.every(c=>['portal','match','matchleak'].includes(c.id));
  const free=fs.statfsSync(out),reserve=(smallTwin||tinyWheel)?6:(/^ds[0-9]{2}$|^cm[0-9]{2}$|^rp[0-9]{2}$/.test(tag)?7:9);
  a(free.bavail*free.bsize>=reserve*1024**3,'less than '+reserve+' GiB free');
 }
async function panel(){
 return js('('+function(){
   const s=DoveStudioState(),r=DoveRust.details(),u=DovePanelInfo(),t=DoveTransport;
   const cam=document.body.classList.contains('module-open')&&document.getElementById('module-camera').contentWindow;
   const move=cam&&cam.DovePanelInfo?cam.DovePanelInfo():null;
   return {connected:u.connected,content:r.content,alive:r.alive,session:t.session(),epoch:s.projectKey,comp:s.compId,
     frame:s.frame,cut:s.cut,page:u.page,locked:s.locked,uncertain:s.uncertain,busy:s.busy,editing:s.editing,scope:s.scope,
     silk:s.silk,beat:s.beat,shake:document.getElementById('shakeSwitch').getAttribute('aria-checked')==='true',
     frames:u.frames0,observing:t.observationPending()||!!(move&&move.watching),unsettled:t.unsettled().length,
     pending:r.pending,proof:window.DoveRawView?DoveRawView.state().pending:0,
     moving:!!cam,progress:u.progress||(move&&move.progress),camera:move&&{page:move.page,bound:move.bound,preset:move.preset,mode:move.mode,params:move.params,rigParams:move.rigParams,
       locked:move.locked,alert:cam.document.getElementById('errorBar')&&!cam.document.getElementById('errorBar').hidden?cam.document.getElementById('errorBar').textContent:null},
     roto:u.roto,error:document.getElementById('errorBar').hidden?'':document.getElementById('errorCode').textContent,
     errorText:document.getElementById('errorBar').hidden?'':document.getElementById('errorText').textContent,
     bound:s.bound&&{id:s.bound.targetId,uid:s.bound.uid,preset:s.bound.preset},journal:t.journal().slice(-5).map(x=>[x.action,x.code])};
 }.toString()+')()');
}
async function idle(timeout=25000){
 const start=Date.now();
 do{
  const d=await panel();
  a(d.alive&&d.connected&&d.session&&d.content===cfg.content&&!d.locked&&!d.uncertain,'panel unavailable or outcome unresolved');
  if(context){a.equal(d.session,context.session,'changed CEP session');a.equal(d.epoch,context.epoch,'different project');}
  a(!d.camera?.locked&&!d.camera?.alert,'camera panel unavailable '+d.camera?.alert);
  if(!d.busy&&!d.observing&&!d.progress&&!d.pending&&!d.proof&&!d.editing&&!d.unsettled)return d;
  await wait(85);
 }while(Date.now()-start<timeout);
 throw Error('panel or receipt still pending');
}
async function observe(card){
 const host=await probe(shotOf(card).code('read'),{quiet:true});
 if(context){
  a.equal(context.epoch,host.epoch);
  a.equal(rootSignature(host),context.rootSignature,'original composition or queue changed');
 }
 return host;
}
async function backToLibrary(){
 const d=await idle();
 if(d.moving||d.page!=='library'){
  await click('[data-page="library"]');
  await until('!document.body.classList.contains("module-open")&&DovePanelInfo().page==="library"');
 }
 await idle();
}
async function toggle(id,on){
 const state='document.getElementById('+JSON.stringify(id)+').getAttribute("aria-checked")==="true"';
 if((await js(state))!==on){await click('#'+id);await until('('+state+')==='+String(on));}
}
async function cameraClick(selector) {
 const p=await js('('+function(sel){
   const frame=document.getElementById('module-camera'),d=frame.contentDocument,e=d.querySelector(sel);
   if(!e)throw Error('camera control missing '+sel);
   e.scrollIntoView({block:'center'});
   const area=frame.getBoundingClientRect(),r=e.getBoundingClientRect();
   const x=r.left+r.width/2,y=r.top+r.height/2;
   return {x:area.left+x,y:area.top+y,ok:e.contains(d.elementFromPoint(x,y))&&document.elementFromPoint(area.left+x,area.top+y)===frame};
 }.toString()+')('+JSON.stringify(selector)+')');
 a(p.ok,'camera control covered');
 for(const type of ['mouseMoved','mousePressed','mouseReleased']){
  await call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:type==='mouseMoved'?'none':'left',clickCount:1});
 }
}
async function configure(card,prepared){
 await backToLibrary();
 await focus();
  await until('DoveStudioState().compId==='+prepared.id+'&&DoveStudioState().frame==='+anchor(card)+'&&!DoveStudioState().bound&&!DoveStudioState().busy',35000);
 const start=await idle();
 a.equal(start.epoch,context.epoch);
 if(start.scope!=='full'){await click('#scopeSeg [data-v=full]');await until('DoveStudioState().scope==="full"');}
 await toggle('beatSwitch',false);await toggle('smoothSwitch',false);await toggle('shakeSwitch',false);
 if(start.frames!==12){await enter('#frames',12);await until('DovePanelInfo().frames0===12');}
 const cam=card.kind==='camera',w=cam?cw:'window',d=w+'.document',press=cam?cameraClick:click;
 if(cam){
  await click('[data-page="camera"]');await until(cw+'&&'+cw+'.DovePanelInfo&&'+cw+'.DovePanelInfo().connected',35000);
  await js(cw+'.dispatchEvent(new Event("focus"))');
   const b=prepared.source.find(s=>s.label===(legacy?'A':'B'));
  await until(cw+'.DovePanelInfo().target&&'+cw+'.DovePanelInfo().target.id==='+b.id+'&&!'+cw+'.DovePanelInfo().bound',30000);
  if(defaults)await defaults({h,card,cameraClick,cw});
  await cameraClick('#frames');
  await js(d+'.activeElement.select()');await call('Input.insertText',{text:'12'});
  for(const type of ['rawKeyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await until(cw+'.DovePanelInfo().frames0===12');
 }
 if(await js('!!'+d+'.querySelector("[data-collection=all]:not([aria-pressed=true])")'))await press('[data-collection=all]');
 const search='(()=>{const f='+d+'.getElementById("cardSearch");f.value='+JSON.stringify(card.id)+';f.dispatchEvent(new Event("input",{bubbles:true}));return true;})()';
 await js(search);
 const selector='[data-card="'+card.id+'"]',button=d+'.querySelector('+JSON.stringify(selector)+')';
 if(!cam&&['fx-glow','fx-blur'].includes(card.id)&&!await js('!!'+button)){
  await click('#showClassic');await js(search);
 }
 await until(button+'&&'+button+'.getClientRects().length&&!'+button+'.disabled',9000);
 const p=await idle();
  a.equal(p.comp,prepared.id);a.equal(p.frame,anchor(card));a.equal(p.frames,12);
 a(!p.shake&&!p.silk&&!p.beat&&p.scope==='full'&&!p.bound&&p.moving===cam);
  const before=inspect(await observe(card),context,shotOf(card).mark,true);
 a.deepEqual(before,prepared);
 if(cam)a.equal(p.camera?.page,'library');
 return {selector,cam,camera:cam?p.camera:null,frame:p.frame,frames:p.frames,scope:p.scope,shake:p.shake,beat:p.beat,silk:p.silk};
}
 const lock={pid:process.pid,tag,group,content:cfg.content,at:new Date().toISOString()};
 if(op==='run')disk.save(lockFile,lock);
 try{
  const first=cards[0],root=await observe(first);
  if(op==='status'){
   if(fs.existsSync(contextFile)){context=disk.read(contextFile);book=makeBook(folder,context);}
   const report={active:root.active,epoch:root.epoch,activeMark:root.activeMark,panel:await panel(),
     baseMatches:context?rootSignature(root)===context.rootSignature:null,
     missing:book?book.outstanding().map(r=>[r.card,r.step]):[]};
   if(legacy)Object.assign(report,{depth:root.depth,space:root.space,linear:root.linear,folder,fixture:fixtureSha(),
    content:cfg.content,recorded:context?.cards||[],lock:fs.existsSync(lockFile)});
   console.log(JSON.stringify(report));return report;
  }
  const start=await idle();
  const fixed={run:id,tag,group,content:cfg.content,session:start.session,epoch:root.epoch,rootSignature:rootSignature(root),
   fixture:fixtureSha(),input:inputs.inputDigest,twins:pair?.pairDigest||null,cards:cards.map(c=>c.id)};
  if(legacy){
   a.equal(await h.signature(),fs.readFileSync(path.join(out,'layer-signature.txt'),'utf8'));
   Object.assign(fixed,{vintage:true,color:legacy.profile(root),tool:options.tool,expected:options.content});
  }
  if(fs.existsSync(contextFile)){context=disk.read(contextFile);a.deepEqual(context,fixed);}
  else{
   a.equal(root.active,2);a.equal(root.rootId,2);a.equal(root.root.length,47);a.equal(start.comp,2);
   a.equal(start.epoch,root.epoch);a(!start.bound&&!root.shot&&!start.moving&&!start.errorText);
   a.equal(fs.readdirSync(folder).length,0);context=fixed;disk.save(contextFile,context);
  }
  book=makeBook(folder,context);
  a(!book.outstanding().length,'unresolved operation, inspect status, never resend');
  for(const card of cards){
   const code=shotOf(card),part=key=>card.id+'--'+key;
   const prior=key=>book.receipt(part(key),'apply');
   const once=async(key,data,fn)=>{
    const done=prior(key);if(done)return done;
    assertRunning();a.equal(book.outstanding().length,0);
    const entry=book.begin(part(key),'apply',data),receipt=await fn();
    a(receipt&&Object.keys(receipt).length);return book.finish(entry,receipt);
   };
   const current=async clean=>inspect(await observe(card),context,code.mark,clean);
   if(prior('complete'))continue;
   const prepared=await once('create',{mark:code.mark},async()=>{
     await backToLibrary();const root=await observe(card);
     a(!root.shot&&(root.active===2||root.activeOwned),'unexpected active branch');
     const made=await probe(code.code('create',{epoch:context.epoch,active:root.active}),{quiet:true});
     a.equal(made.mark,code.mark);a.equal(made.frame,anchor(card));
     await focus();await until('DoveStudioState().compId==='+made.comp+'&&DoveStudioState().frame==='+anchor(card)+'&&!DoveStudioState().busy',40000);
     await idle();const s=await current(true);a.equal(s.id,made.comp);return s;
   });
   const state=async(duration=12)=>{
    const p=await idle(120000),s=await current(false),target=expected(card,s,prepared,duration);
    a.equal(p.comp,s.id);a.equal(p.frame,anchor(card));a.equal(p.moving,card.kind==='camera');
    a.equal(card.kind==='camera'?p.camera?.bound:p.bound?.id,target.id,'panel and host targets differ');
    if(card.kind==='roto'&&p.bound?.uid)a.equal(p.bound.uid,target.uid);
    return {p,s,target};
   };
   const local=async(task,snapshot,extra)=>probe(scopedCode(task,context,snapshot.s,card,snapshot.target,extra),{quiet:true});
   async function snapshot(key,frame,snapshot){
    const target=snapshot?snapshot.target:{comp:prepared.id},action=snapshot?'frame':'raw';
    const ref='png-'+key+'-'+tick(frame),sub=disk.child(folder,[card.id],true),file=path.join(sub,ref+'.png');
    const saved=await once(ref,{frame,target,action},async()=>{
     await idle();a(!fs.existsSync(file));
     const s=await current(!snapshot);a.equal(s.id,target.comp);
     if(snapshot)a.deepEqual(expected(card,s,prepared,target.last-target.first+1),target);
     const reply=await probe(code.code(action,{epoch:context.epoch,target,frame,file:file.replace(/\\/g,'/')}),{quiet:true});
     a.equal(reply.comp,target.comp);a.equal(reply.frame,frame);a.equal(reply.target,target.id||null);
     if(snapshot){a.equal(reply.uid,target.uid);a.equal(reply.preset,card.id);}
     const end=Date.now()+120000;
     do{
      if(fs.existsSync(file)){
       try{return {frame,target,info:pngInfo(file),reply};}
       catch(e){if(Date.now()>=end)throw e;}
      }
      await wait(55);
     }while(Date.now()<end);
     throw Error('no complete frame; do not repeat');
    });
    a.deepEqual(saved.target,target);a.deepEqual(pngInfo(file),saved.info);return file;
   }
   await exercise({h,card,context,prepared,state,once,prior,local,current,snapshot,folder,panel,idle,cameraClick,cw,
                    configure:()=>configure(card,prepared)});
   await once('complete',{id:prepared.id},async()=>{
     await idle();const final=await current(false);
     a.equal(final.id,prepared.id);a.equal(book.outstanding().length,1);
     return {shot:final,at:new Date().toISOString()};
   });
   log('studio-exercise',{tag,group,card:card.id,comp:prepared.id});
   console.log('verified',card.id,prepared.id);
  }
  await idle();const end=await observe(first);a.equal(fixtureSha(),context.fixture);
  a.equal(book.outstanding().length,0);
  const result={tag,group,folder,active:end.active,epoch:end.epoch};
  if(legacy){
   const last=cards[cards.length-1],lastReceipt=book.receipt(last.id+'--complete','apply');
   a(lastReceipt);a.equal(end.active,lastReceipt.shot.id);
   a.equal(end.activeMark,lastReceipt.shot.mark);a.equal((await idle()).comp,end.active);
   a.equal(await h.signature(),fs.readFileSync(path.join(out,'layer-signature.txt'),'utf8'));
   result.fixture=context.fixture;result.content=context.content;
  }
  console.log(JSON.stringify(result));
 }finally{
  process.off('SIGINT',interrupt);
  if(op==='run'&&fs.existsSync(lockFile)&&JSON.stringify(disk.read(lockFile))===JSON.stringify(lock))fs.unlinkSync(lockFile);
 }
}
function launch(options,exercise){
 a.equal(process.argv[2],'ae501');a(['status','run'].includes(options.op));a.match(options.tag,/^[a-z][a-z0-9-]{0,17}$/);
 process.env.DOVE_WRITE_LOCAL='1';
 const h=require('./controls.cjs');h.main(()=>drive(h,options,exercise));
}
module.exports={drive,launch,descriptor,historyTask,scopedTask,scopedCode,targetOf};
