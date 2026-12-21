'use strict';
// Reproduce the R26 36-frame contract. All paths are in the lab or proof
// tree. Each run is one-way. A half-written ticket needs manual inspection.
//   node qa/reopen36.cjs ae501 r01 pip 133c51b7
//   node qa/reopen36.cjs ae501 r01 pip 133c51b7 cold c01
// Do not set DOVE_WRITE_LOCAL. The 4K film is captured directly on E.
const {id,cfg,out,fs,path,js,probe,ready,assert:a,main,literal,details,signature,
 bigOutput,until,click,sample,enter,focus,info,val,wait}=require('./controls.cjs');
const crypto=require('node:crypto');
const [label,preset,version,kind='warm',stamp,...rest]=process.argv.slice(3);
const strength={pip:1,timeslice:25,slices:50},frames=[59,61,63];
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const now=()=>new Date().toISOString();
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const digest=f=>{const s=fs.lstatSync(f);a(s.isFile()&&!s.isSymbolicLink());return hash(fs.readFileSync(f));};
const slash=f=>literal(f.replaceAll('\\','/'));
const base=path.join(out,'fixture.aep');
const original='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const root='E:\\德芙开发\\3.3开发记录\\2026-10-29-dove33-implementation\\continuation\\20261219-rust\\ae501';
a.equal(id,'ae501');a.equal(out,'C:\\DoveLab\\RN20261219\\ae501');a.equal(cfg.fixture,base);
a.equal(cfg.content,version);a.match(version,/^[0-9a-f]{8}$/);a.equal(cfg.proof,root);
a.equal(bigOutput,path.join(root,'images',version));a.equal(process.env.DOVE_WRITE_LOCAL,'0');
a.match(label,/^r[0-9]{2}$/);a(Object.hasOwn(strength,preset));a.equal(rest.length,0);
const cold=kind==='cold',adopt=kind==='adopt',level=strength[preset];if(adopt)a.match(stamp,/^Dove_[a-z0-9]+$/);else if(cold)a.match(stamp,/^c\d{2}$/);else{a.equal(kind,'warm');a(!stamp);}
const tag=label+'-'+preset,run=cold?tag+'-'+stamp:tag;
const aep=part=>path.join(out,'owned-reopen-'+part+'-'+version+'.aep');
const draft=aep(tag),end=aep(run+'-end');
// Removed from the new-card UI. Check an existing, byte-pinned layer from
// the preceding candidate, using only an exclusive disposable lab copy.
const inherited=preset==='pip'&&Number(label.slice(1))>=7;
const older=path.join(root,'reopen','bf3735c0','r06-pip');
const bridgeFile=aep(tag+'-legacy');
const dir=path.join(root,'reopen',version,run),control=path.join(out,run+'-pause.txt');
const owner=read(path.join(out,'owner.json')),begin=now();
const prior=path.join(root,'images','71519ccc');
const previous=(k,f)=>path.join(prior,k==='source'?'raw-'+f+'.png':'cards35-'+preset+'-sweep'+level+'-'+f+'.png');
const priorHashes=Object.fromEntries(['source','effect'].map(k=>[k,frames.map(f=>digest(previous(k,f)))]));
const dest=(name)=>path.join(dir,name+'.json');
function write(name,data){fs.writeFileSync(dest(name),JSON.stringify(data,null,2),{flag:'wx'});}
function guard(){
 a(!fs.existsSync(control),'operator pause');a.equal(digest(base),original);
 a.deepEqual(read(path.join(out,'owner.json')),owner);
 // The ZIP replay writes 4K output directly to the evidence volume. Local space is for two closed copies per card.
 const reserve=cfg.zip&&/^[a-f0-9]{64}$/.test(cfg.zip)?4.25:6;
 for(const [d,min] of [[out,reserve],[dir,30]]){const q=fs.statfsSync(d);a(q.bsize*q.bavail>min*1024**3,'disk reserve');}
}
async function step(name,input,action){
 guard();const at=performance.now(),request=crypto.randomUUID();
 write(name+'-intent',{at:now(),request,input});let result;
 try{result=await action();}catch(e){write(name+'-error',{at:now(),request,error:e.stack});throw e;}
 write(name+'-receipt',{at:now(),request,ms:performance.now()-at,result});return result;
}
const idle=()=>until('(()=>{const s=DoveStudioState(),r=DoveRust.details();return s.connected!==false&&DovePanelInfo().connected&&r.alive&&r.content==='+literal(version)+'&&!r.pending&&!s.busy&&!s.editing&&!s.locked&&!s.uncertain&&!DovePanelInfo().progress&&!DoveTransport.unsettled().length&&!DoveTransport.observationPending()})()',60000);
const state=()=>js('({panel:DoveStudioState(),bound:DovePanelInfo().bound,level:DovePanelInfo().params&&DovePanelInfo().params.master,frames:DovePanelInfo().frames0,worker:DoveRust.details().session})');
const protect='if(!p.activeItem||p.activeItem.id!==2||p.renderQueue.rendering||p.renderQueue.numItems||Math.round(c.time/fd)!==61||p.bitsPerChannel!==8||g.DoveContent!=='+literal(version)+'||app.version!=="27.0x78")throw Error("stale lab");';
const head=async()=>probe(protect+'return {dirty:p.dirty,layers:c.numLayers,items:p.numItems,epoch:g.DoveRustHost.epoch(),file:p.file.fsName};',{quiet:true});
async function clean(){
 await idle();const b=await ready(),doc=await head(),s=await state();
 a.equal(doc.file,base);a(!doc.dirty);a.equal(doc.layers,47);a.equal(doc.items,85);a.equal(b.instances.length,0);
 a.equal(s.panel.projectKey,doc.epoch);a.equal(s.panel.compId,2);a.equal(s.panel.frame,61);a(!s.bound&&!s.panel.bound);
 a.equal(b.frame,61);a.deepEqual(b.factor,[18,18]);return {doc,signature:await signature(),s};
}
let target=null;
async function bound(v){
 await idle();const h=await head(),b=await details(),s=await state(),m=b.live;
 a.equal(s.panel.projectKey,h.epoch);a.equal(s.panel.frame,61);a.equal(h.layers,48);
 a(m&&m.active&&m.preset===preset);a.equal(s.frames,12);a(Math.abs(m.anchor-61)<0.00001);a.deepEqual([m.inF,m.outF],[56,66]);a.equal(m.params.master,v);
 a.equal(m.uid,s.panel.bound.uid);a.equal(m.id,s.bound);a.equal(s.level,v);
 if(!target)target={id:m.id,uid:m.uid};a.deepEqual(target,{id:m.id,uid:m.uid});await signature();
 return {h,m,scope:s.panel.scope};
}
function match(v){
 return protect+'if(c.numLayers!==48)throw Error("layer count");var held=null;for(i=1;i<=c.numLayers;i++)if(c.layer(i).id==='+target.id+')held=c.layer(i);if(!held||!held.enabled||!g.DoveBridge.isBridge(held))throw Error("missing layer");m=g.DoveBridge.metadata(held);if(!m||m.uid!=='+literal(target.uid)+'||m.preset!=='+literal(preset)+'||m.params.master!=='+v+')throw Error("binding changed");';
}
async function slide(v,from){
 const before=await bound(from);
 return step((from===0?'restore-value-':'value-')+v,{from,v,target,epoch:before.h.epoch},async()=>{
  await click('[data-page="adjust"]');await until(info+'.page==="adjust"');await wait(160);
  await bound(from);await enter(val('master'),v);
  await until(info+'.params.master==='+v+'&&!DoveStudioState().busy',60000);
  const b=await bound(v);a.equal(b.h.epoch,before.h.epoch);return b;
 });
}
const images={};
async function burst(stage,v){
 const snaps=images[stage]=[];
 for(const f of frames){
  const key='open36-'+run+'-'+stage+'-'+f,file=path.join(bigOutput,key+'.png');
  const snap=await step('frame-'+stage+'-'+f,{key,v,f,target},async()=>{
   if(v===null){await idle();const h=await head();a.equal(h.file,draft);a.equal(h.layers,47);await signature();}else await bound(v);
   a(!fs.existsSync(file));const q=await sample(key,true,f);
   a.deepEqual([q.width,q.height,q.frame,q.layers],[2160,3840,f,v===null?47:48]);
   a.deepEqual(q.was,[18,18]);a.equal(q.sha,digest(file));return q;
  });
  snaps.push(snap);
 }
 console.log('4K',preset,stage,snaps.map(x=>x.sha.slice(0,8)).join(' '));
}
async function saveAs(file,name,withEffect){
 const before=await head();a.equal(before.file,withEffect?(inherited?bridgeFile:base):draft);a(!fs.existsSync(file));a(before.dirty);
 const lock=withEffect?match(level):protect+'if(c.numLayers!==47)throw Error("not empty");';
 return step(name,{file,before},async()=>{
  const q=await probe(lock+'if(!p.dirty||g.DoveRustHost.epoch()!=='+literal(before.epoch)+')throw Error("changed epoch");var other=new File('+slash(file)+');if(other.exists)throw Error("exists");p.save(other);if(!p.file||p.file.fsName!==other.fsName||p.dirty)throw Error("save not confirmed");return {epoch:g.DoveRustHost.epoch(),file:p.file.fsName,dirty:p.dirty};');
  a.equal(q.file,file);cfg.fixture=file;
  const sha=digest(file),copy=path.join(dir,name+'.aep');
  fs.copyFileSync(file,copy,fs.constants.COPYFILE_EXCL);a.equal(digest(copy),sha);
  return {...q,sha};
 });
}
async function switchDoc(name,file,sha,withEffect){
 const before=await head();a(!before.dirty);a.equal(digest(file),sha);
 const lock=before.layers===48?match(level):protect+'if(c.numLayers!==47)throw Error("expected 47");';
 const setup=withEffect?
 'if(c.numLayers!==48||Math.round(c.time/c.frameDuration)!==61)throw Error("wrong saved time");var t=null;for(i=1;i<=c.numLayers;i++)if(c.layer(i).id==='+target.id+')t=c.layer(i);if(!t||!g.DoveBridge.isBridge(t))throw Error("wrong layer");var r=g.DoveBridge.metadata(t);if(!r||r.uid!=='+literal(target.uid)+'||r.preset!=='+literal(preset)+'||r.params.master!=='+level+')throw Error("saved values");for(i=1;i<=c.numLayers;i++)c.layer(i).selected=c.layer(i).id===t.id;':
 'if(c.numLayers!==47||p.numItems!==85||Math.round(c.time/c.frameDuration)!==61)throw Error("wrong initial project");';
 return step(name,{file,sha,before},async()=>{
  const r=await probe(lock+'var other=new File('+slash(file)+');if(!other.exists||p.dirty||g.DoveRustHost.epoch()!=='+literal(before.epoch)+'||!p.close(CloseOptions.DO_NOT_SAVE_CHANGES))throw Error("cannot close");if(!app.project||app.project.file||app.project.numItems||app.project.dirty)throw Error("not blank");app.beginSuppressDialogs();try{p=app.open(other);}finally{app.endSuppressDialogs(false);}if(!p||!p.file||p.file.fsName!==other.fsName)throw Error("wrong file");c=p.itemByID(2);if(!c||c.width!==2160||c.height!==3840)throw Error("unexpected footage");if(!p.activeItem||p.activeItem.id!==2){var vv=c.openInViewer();vv.setActive();}'+setup+'return {file:p.file.fsName,epoch:g.DoveRustHost.epoch(),dirty:p.dirty,active:p.activeItem.id};');
  a.equal(r.file,file);cfg.fixture=file;a.equal(r.active,2);a.notEqual(r.epoch,before.epoch);
  a.equal(digest(file),sha);await wait(380);await focus();
  await until('DoveStudioState().projectKey==='+literal(r.epoch)+'&&DoveStudioState().compId===2&&'+(withEffect?'DoveStudioState().bound&&DoveStudioState().bound.uid==='+literal(target.uid):'!DoveStudioState().bound'),38000);
  return {r,loaded:withEffect?await bound(level):await clean()};
 });
}
const compare=(x,y)=>x.map((r,i)=>r.sha===y[i]);
main(async()=>{
 a(!fs.existsSync(dir));a(!fs.existsSync(end));a(!fs.lstatSync(out).isSymbolicLink());
 let before;
 if(adopt){
  const last=path.join(root,'reopen',version,'r'+String(Number(label.slice(1))-1).padStart(2,'0')+'-'+preset);
  const prev=read(path.join(last,'start.json')),err=read(path.join(last,'create-error.json'));
  a.equal(prev.version,version);a.deepEqual(prev.owner,owner);a.equal(prev.preset,preset);
  a.equal(err.request,read(path.join(last,'create-intent.json')).request);
  a(!fs.existsSync(path.join(last,'create-receipt.json')));a(!fs.existsSync(path.join(last,'value-'+level+'-intent.json')));
  const checked=await bound(100);a.equal(checked.m.uid,stamp);a.equal(checked.h.epoch,prev.before.doc.epoch);
  a.equal(checked.h.file,base);a(checked.h.dirty);before=prev.before;
 }else before=await clean();
 a(before.s.panel.scope==='full'&&!before.s.panel.silk&&!before.s.panel.beat);
 a.equal(await js('document.getElementById("shakeSwitch").getAttribute("aria-checked")'),'false');
 fs.mkdirSync(dir,{recursive:true});guard();
 const plan={id,version,kind,stamp,tag,level,frames,preset,owner,priorHashes,before,begin,source:digest(__filename)};
 write('start',plan);
 let saved,initial,first,src;
 if(cold){
  const warm=read(path.join(root,'reopen',version,tag,'complete.json'));
  a(warm.restored&&warm.pass);a.equal(warm.level,level);a.equal(warm.version,version);a.equal(warm.tag,tag);
  a.notEqual(owner.started,warm.owner.started);a.notEqual(owner.id,warm.owner.id);a.equal(warm.source,plan.source);
  target=warm.target;saved=warm.saved;initial=warm.initial;first=warm.first;src=warm.src;
  a.equal(saved.file,draft);a.equal(digest(draft),saved.sha);
 }else{
  a(!fs.existsSync(draft));
  if(inherited){
   a(!adopt);a.equal(await js('!!document.querySelector("[data-card=pip]")'),false);
   const book=path.join(older,'complete.json'),old=read(book);
   a.equal(digest(book),'79ce77417815489ad48bd93ef9c60f87e7d00780b43e5b6ad2b507fbfa0f047b');
   a(old.restored&&old.pass);a.equal(old.preset,preset);a.equal(old.version,'bf3735c0');a.equal(old.level,level);
   a.equal(old.saved.sha,'2512cff36a52d2aaefb774724f61fb90909f178f4e00831fa5f0d0ec64541062');
   a.equal(old.saved.file,path.join(out,'owned-reopen-r06-pip-bf3735c0.aep'));
   a.equal(digest(old.saved.file),old.saved.sha);a.equal(digest(path.join(older,'saved.aep')),old.saved.sha);
   a(!fs.existsSync(bridgeFile));fs.copyFileSync(old.saved.file,bridgeFile,fs.constants.COPYFILE_EXCL);
   a.equal(digest(bridgeFile),old.saved.sha);target=old.target;
   const existing=await switchDoc('inherit',bridgeFile,old.saved.sha,true);
   a.deepEqual(existing.loaded.m,old.initial);a.equal(digest(old.saved.file),old.saved.sha);
   await slide(100,level);
  }else if(adopt)write('matched-created',{target,stamp,observed:await bound(100)});
  else await step('create',{preset,epoch:before.doc.epoch},async()=>{
   await click('[data-page="library"]');await until(info+'.page==="library"');await idle();
   a.equal(await js(info+'.frames0'),12);a.equal((await clean()).doc.epoch,before.doc.epoch);
   await until('!!document.querySelector(\'[data-card="'+preset+'"]\').getClientRects().length');
   await click('[data-card="'+preset+'"]');await until(info+'.bound&&!'+info+'.progress&&!DoveStudioState().busy&&DoveStudioState().bound',210000);
   return bound(100);
  });
  await slide(level,100);await burst('first',level);
  initial=(await bound(level)).m;first=images.first.map(x=>x.sha);
  if(inherited){
   const prev=read(path.join(older,'complete.json'));
   a.equal(digest(bridgeFile),prev.saved.sha);a.deepEqual(first,prev.first);a.deepEqual(initial,prev.initial);
  }
  saved=await saveAs(draft,'saved',true);
 }
 const reopened=await switchDoc('reopen',draft,saved.sha,true),meta=reopened.loaded.m;
 const sameRecipe=require('node:util').isDeepStrictEqual(initial,meta);
 await burst('opened',level);await slide(0,level);await burst('zero',0);
 await slide(level,0);await burst('restored',level);
 await step('remove',{target},async()=>{
  await bound(level);await click('#removeBtn');a.equal(await js(info+'.bound'),target.id);
  await click('#removeBtn');await until('!DoveStudioState().busy&&!DovePanelInfo().bound',64000);await idle();
  const no=await ready();a.equal(no.instances.length,0);a.equal(no.layers,47);a.equal(await signature(),before.signature);return no;
 });
 await burst('source',null);
 const fresh=images.source.map(x=>x.sha);
 if(!cold)src=fresh;
 a.equal(digest(draft),saved.sha);a.equal(digest(base),original);
 await saveAs(end,'removed',false);await switchDoc('return',base,original,false);
 const after=await clean();a.equal(after.signature,before.signature);a.equal(digest(draft),saved.sha);
 const checks={open:compare(images.opened,first),zero:compare(images.zero,fresh),restore:compare(images.restored,first),source:compare(images.source,src),sameRecipe:[sameRecipe]};
 const history={source:compare(images.source,priorHashes.source),first:compare(images.opened,priorHashes.effect)};
 const pass=Object.values(checks).flat().every(Boolean);
 const result={...plan,end:now(),saved,target,initial,first,src,images,checks,history,pass,restored:true,after};
 write('complete',result);console.log('return',after.doc.epoch,JSON.stringify({pass,checks,history}));a(pass,'see complete.json');
});
