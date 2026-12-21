'use strict';
// Only the designated AE operator invokes this driver. One script, one
// owned QA shot, one completed native PNG at a time. No save/open/remove.
//   node qa/studio-assets.cjs stage ae501
//   node qa/studio-native.cjs ae501 status b1
//   node qa/studio-native.cjs ae501 run b1 four 1     (one new card)
//   node qa/studio-native.cjs ae501 run b1 normal     (resume, skip completed)
//   node qa/studio-native.cjs ae501 recover b1        (observe only, no resend)
const disk=require('./studio-assets.cjs');
const {make}=require('./studio-fixture.cjs');
const {ledger,rootSignature,checkShot,checkEffect,tick,pngInfo}=require('./studio-ledger.cjs');
process.env.DOVE_WRITE_LOCAL='1'; // controls.cjs must never stage these frames in the release tree.
const {fs,path,id,out,cfg,assert:a,js,call,log,wait,click,enter,focus,until,probe,main}=require('./controls.cjs');
const [op,tag,group='four',limitText='121']=process.argv.slice(3);
a(['status','recover','run'].includes(op));a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
const limit=Number(limitText);a(Number.isSafeInteger(limit)&&limit>0&&limit<=121);
const base=disk.config(id);a.equal(base.content,cfg.content);a.equal(base.output,out);
const inputs=disk.stage(out,false);
const folder=disk.locations(base,tag,true),contextFile=path.join(folder,'context.json');
const stopFile=path.join(folder,'pause.txt'),lockFile=path.join(out,'studio-operation.lock');
const selected=disk.pick(group);
const cw='document.getElementById("module-camera").contentWindow';
const fixtureSha=()=>{disk.regular(base.fixture);return disk.sha(fs.readFileSync(base.fixture));};
let context=null,book=null,stop=false;
process.on('SIGINT',()=>{stop=true;console.log('Pause requested after this operation.');});
function held(){return stop||fs.existsSync(stopFile);}
function assertRunning(){
 a(!held(),'paused before next operation');
 const free=fs.statfsSync(out);
 // The complete dry-run atlas in cef97d98 wrote 433 MB over 1,524 frames.
 // A 640x360 probe of up to 8 cards uses 132 RGBA frames including reference.
 // Check before each step, including on resumed shots.
 const external=path.parse(folder).root.toLowerCase()!==path.parse(out).root.toLowerCase();
 if(external){
  const target=fs.statfsSync(folder);
  a(target.bavail*target.bsize>=8*1024**3,'check the proof volume before capture');
 }
 // The final batch and its thumbnails go directly to the evidence disk.
 // Keep space on the host disk for AE's two reference plates per ordinary
 // card, Roto, and the separately saved copy even at the last operation.
 // b3 actually used 112 MiB for the closed AEP before NTFS compression.
 // Only allow the smaller host budget if the complete frame stream is on E.
 const floor=external && path.parse(folder).root.toUpperCase()==='E:\\' ? 5 : external ? 5.5 : selected.length<=8 ? 6 : 7;
 a(free.bavail*free.bsize>=floor*1024**3,'less than '+floor+' GiB free, archive before the next operation');
}
function shotOf(card){return make(base,tag,card,inputs);}
const frameName=(type,i)=>type+'-'+tick(i);
const file=(name,stage)=>path.join(folder,name,stage+'.png');
async function panel(){
 return js('('+function(){
   const s=DoveStudioState(),r=DoveRust.details(),u=DovePanelInfo(),t=DoveTransport;
   const cam=document.body.classList.contains('module-open')&&document.getElementById('module-camera').contentWindow;
   const move=cam&&cam.DovePanelInfo?cam.DovePanelInfo():null;
   return {connected:u.connected,content:r.content,alive:r.alive,session:t.session(),epoch:s.projectKey,comp:s.compId,
     frame:s.frame,cut:s.cut,page:u.page,locked:s.locked,uncertain:s.uncertain,busy:s.busy,editing:s.editing,scope:s.scope,
     silk:s.silk,beat:s.beat,shake:document.getElementById('shakeSwitch').getAttribute('aria-checked')==='true',
     frames:u.frames0,observing:t.observationPending(),unsettled:t.unsettled().length,
     pending:r.pending,proof:window.DoveRawView?DoveRawView.state().pending:0,
     moving:!!cam,progress:u.progress||(move&&move.progress),camera:move&&{page:move.page,bound:move.bound,preset:move.preset,edgeDefault:move.edgeDefault,gate:move.gate,edge:move.rigParams&&move.rigParams.edge},
     bound:s.bound&&{id:s.bound.targetId,uid:s.bound.uid,preset:s.bound.preset},journal:t.journal().slice(-5).map(x=>[x.action,x.code])};
 }.toString()+')()');
}
async function idle(timeout=25000){
 const start=Date.now();
 do{
  const d=await panel();
  a(d.alive&&d.connected&&d.session&&d.content===cfg.content&&!d.locked&&!d.uncertain,'panel unavailable or outcome unresolved');
  if(context)a.equal(d.session,context.session,'changed CEP session');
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
 await until('DoveStudioState().compId==='+prepared.id+'&&DoveStudioState().frame===18&&!DoveStudioState().bound&&!DoveStudioState().busy',35000);
 const start=await idle();
 a.equal(start.epoch,context.epoch);
 if(start.scope!=='full'){await click('#scopeSeg [data-v=full]');await until('DoveStudioState().scope==="full"');}
 await toggle('beatSwitch',false);await toggle('smoothSwitch',false);await toggle('shakeSwitch',false);
 if(start.frames!==12){await enter('#frames',12);await until('DovePanelInfo().frames0===12');}
 const cam=card.kind==='camera',w=cam?cw:'window',d=w+'.document',press=cam?cameraClick:click;
 if(cam){
  await click('[data-page="camera"]');await until(cw+'&&'+cw+'.DovePanelInfo&&'+cw+'.DovePanelInfo().connected',35000);
  await js(cw+'.dispatchEvent(new Event("focus"))');
  const b=prepared.source.find(s=>s.label==='B');
  await until(cw+'.DovePanelInfo().target&&'+cw+'.DovePanelInfo().target.id==='+b.id+'&&!'+cw+'.DovePanelInfo().bound',30000);
  await cameraClick('#frames');
  await js(d+'.activeElement.select()');await call('Input.insertText',{text:'12'});
  for(const type of ['rawKeyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await until(cw+'.DovePanelInfo().frames0===12');
  if(disk.chocolate)a.equal(await js(cw+'.DovePanelInfo().edgeDefault'),2,'camera settings must use available source pixels');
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
 a.equal(p.comp,prepared.id);a.equal(p.frame,18);a.equal(p.frames,12);
 a(!p.shake&&!p.silk&&!p.beat&&p.scope==='full'&&!p.bound&&p.moving===cam);
 const before=checkShot(await observe(card),context,shotOf(card).mark,true);
 a.deepEqual(before,prepared);
 if(cam)a.equal(p.camera?.page,'library');
 return {selector,cam,camera:cam?p.camera:null,frame:p.frame,frames:p.frames,scope:p.scope,shake:p.shake,beat:p.beat,silk:p.silk};
}
async function apply(card,details){
 if(details.cam)await cameraClick(details.selector);else await click(details.selector);
 if(details.cam&&card.type==='dollyZoom'){
  const lens=cw+'.document.querySelector("#cameraChoice:not([hidden]) #lensPrimary")';
  if(await js('!!'+lens))await cameraClick('#lensPrimary');
 }
 const expr=details.cam?cw+'.DovePanelInfo().bound&&!'+cw+'.DovePanelInfo().progress':
  'DoveStudioState().bound&&!DoveStudioState().busy&&!DovePanelInfo().progress';
 await until(expr,210000);
 await wait(310);await idle(120000);
}
function verifyActor(p,shot,card){
 const effect=shot.effects[0];
 a.equal(p.comp,shot.id);a.equal(p.frame,18);
 a.equal((card.kind==='camera'?p.camera?.bound:p.bound?.id),effect.id,'panel and host differ');
 if(disk.chocolate&&card.kind==='camera'){
  a.equal(p.camera.edgeDefault,2);a.equal(p.camera.edge,2,'unexpected mirror fallback');
  a.deepEqual(p.camera.gate,{width:960,height:540},'missing native source overscan');
 }
 if(card.kind!=='camera'&&p.bound?.uid)a.equal(p.bound.uid,effect.uid);
}
async function completeFrame(entry,recovered=false,reply=null){
 const {card:id,step,details}=entry;
 const name=file(id,step);const deadline=Date.now()+(recovered?0:120000);
 let info;
 do{
  if(fs.existsSync(name)){
   try {info=pngInfo(name);break;}
   catch(err){
    if(Date.now()>=deadline)throw err;
   }
  }
  if(recovered)break;
  await wait(50);
 }while(Date.now()<deadline);
 a(info,'frame absent or still being written. Inspect host state, never replay this intent.');
 return book.finish(entry,{frame:details.frame,origin:details.target.comp,target:details.target.id||null,reply,info},recovered);
}
async function capture(card,target,frame,raw=false){
 const type=raw?'raw':'frame',step=frameName(type,frame),name=file(card.id,step),prev=book.receipt(card.id,step);
 if(prev){
  a.deepEqual(pngInfo(name),prev.info);a.equal(prev.origin,target.comp);a.equal(prev.target,target.id||null);
  return prev;
 }
 assertRunning();a(!fs.existsSync(name),'occupied output');await idle();
 const entry=book.begin(card.id,step,{target,frame,raw});
 const reply=await probe(shotOf(card).code(type,{epoch:context.epoch,target,frame,file:name.replace(/\\/g,'/')}),{quiet:true});
 a.equal(reply.comp,target.comp);a.equal(reply.frame,frame);a.equal(reply.target,target.id||null);
 if(!raw){a.equal(reply.uid,target.uid);a.equal(reply.preset,card.id);}
 return completeFrame(entry,false,reply);
}
async function runCard(card){
 let prepared=book.receipt(card.id,'create'),applied=book.receipt(card.id,'apply');
 if(applied){
  a(prepared);a.deepEqual(checkEffect(applied.shot,card,prepared),applied.target);
  const target=applied.target;let done=true;
  for(let i=target.first;i<=target.last;i++){
   const receipt=book.receipt(card.id,frameName('frame',i));
   if(!receipt){done=false;continue;}
   a.deepEqual(pngInfo(file(card.id,frameName('frame',i))),receipt.info);
  }
  if(done)return false;
 }
 await backToLibrary();
 const code=shotOf(card),before=await observe(card);
 if(!prepared){
  a(!before.shot&&(before.active===2||before.activeOwned),'a different composition is active');
  assertRunning();
  const entry=book.begin(card.id,'create',{active:before.active,epoch:before.epoch});
  const made=await probe(code.code('create',entry.details),{quiet:true});
  a.equal(made.frame,18);a.equal(made.mark,code.mark);
  await focus();
  await until('DoveStudioState().compId==='+made.comp+'&&DoveStudioState().frame===18&&!DoveStudioState().busy',35000);
  await idle();
  const shot=checkShot(await observe(card),context,code.mark,true);
  a.equal(shot.id,made.comp);
  prepared=book.finish(entry,shot);
 }else{
  const shot=checkShot(before,context,code.mark,!applied);a.equal(shot.id,prepared.id);
 }
 if(context.raw===card.id&&!applied){
  for(let i=0;i<36;i++)await capture(card,{comp:prepared.id},i,true);
 }
 if(!applied){
  const setup=await configure(card,prepared);assertRunning();
  const entry=book.begin(card.id,'apply',setup);
  await apply(card,setup);
  const p=await idle(),shot=checkShot(await observe(card),context,code.mark);
  const target=checkEffect(shot,card,prepared);verifyActor(p,shot,card);
  applied=book.finish(entry,{shot,target,journal:p.journal});
  await backToLibrary();
 }
 const target=applied.target;
 for(let i=target.first;i<=target.last;i++)await capture(card,target,i);
 const final=checkShot(await observe(card),context,code.mark);
 a.deepEqual(checkEffect(final,card,prepared),target);
 log('studio-card',{tag,id:card.id,comp:final.id,first:target.first,last:target.last,peak:target.peak});
 console.log('captured',card.id,final.id,target.first,target.last);
 return true;
}
async function recover(entry){
 const card=disk.pick(entry.card)[0],p=await idle(),raw=await observe(card);
 const shot=checkShot(raw,context,shotOf(card).mark,entry.step==='create'||entry.details.raw);
 if(entry.step==='create'){
  a.equal(p.comp,shot.id);book.finish(entry,shot,true);
 }else if(entry.step==='apply'){
  const target=checkEffect(shot,card,book.receipt(card.id,'create'));
  verifyActor(p,shot,card);book.finish(entry,{shot,target,journal:p.journal},true);
 }else{
  a.equal(shot.id,entry.details.target.comp);
  if(!entry.details.raw)a.deepEqual(checkEffect(shot,card,book.receipt(card.id,'create')),entry.details.target);
  await completeFrame(entry,true);
 }
 console.log('verified existing outcome without dispatch',entry.card,entry.step);
}
main(async()=>{
 const p=await panel(),first=selected[0];
 if(op==='status'){
  if(fs.existsSync(contextFile)){context=disk.read(contextFile);book=ledger(folder,context);}
  const state=await observe(first);
  console.log(JSON.stringify({p,tag,active:state.active,activeMark:state.activeMark,rootTime:state.rootTime,
    epoch:state.epoch,dirty:state.dirty,layers:state.root.length,items:state.items,context,hold:book?book.outstanding().map(i=>[i.card,i.step]):[]}));
  return;
 }
 const lock={pid:process.pid,tag,content:cfg.content,at:new Date().toISOString()};
 disk.save(lockFile,lock);
 try{
  const start=await idle(),root=await observe(first);
  if(!fs.existsSync(contextFile)){
   a.equal(op,'run');a.equal(root.active,2);a.equal(root.rootId,2);a.equal(root.root.length,47);a.equal(start.comp,2);
   a.equal(start.epoch,root.epoch);a(!start.bound&&!root.shot&&!start.moving);
   if(disk.chocolate)a.equal(root.dirty,false,'a fresh chocolate batch requires a clean fixture');
   a.equal(fs.readdirSync(folder).length,0);
   const originalSha=fixtureSha();
   context={tag,run:id,content:cfg.content,session:start.session,epoch:root.epoch,originalSha,raw:first.id,
     input:inputs.inputDigest,rootSignature:rootSignature(root),rootTime:root.rootTime};
   disk.save(contextFile,context);
  }else context=disk.read(contextFile);
  for(const [key,want]of Object.entries({tag,run:id,content:cfg.content,session:start.session,epoch:root.epoch,input:disk.inputDigest,
    originalSha:fixtureSha(),rootSignature:rootSignature(root)}))a.equal(context[key],want,key);
  book=ledger(folder,context);
  const missing=book.outstanding();
  if(op==='recover'){
   a.equal(missing.length,1,'recovery needs exactly one unresolved intent');
   await recover(missing[0]);return;
  }
  a(!missing.length,'unresolved intent, inspect status before recovery');
  if(!book.receipt(context.raw,'apply'))a.equal(selected[0].id,context.raw,'finish the raw reference before changing groups');
  let count=0;
  for(const card of selected){
   if(count===limit||held())break;
   if(await runCard(card))count++;
  }
  await idle();
  const end=await observe(first);
  a.equal(fixtureSha(),context.originalSha);a(!book.outstanding().length);
  console.log(JSON.stringify({tag,captured:count,active:end.active,originalSha:context.originalSha,folder,epoch:end.epoch}));
 }finally{
  if(fs.existsSync(lockFile)&&JSON.stringify(disk.read(lockFile))===JSON.stringify(lock))fs.unlinkSync(lockFile);
 }
});
