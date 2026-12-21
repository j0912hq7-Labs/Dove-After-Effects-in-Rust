'use strict';
// Isolated AE ownership, one physical action per numbered intent. No auto retry.
// Compares G2's actual imported frame files to independently rendered G1.
const C=require('./controls.cjs'),os=require('node:os'),crypto=require('node:crypto');
const {id,cfg,fs,path:p,probe,ready,js,signature,main,click,enter,val,until,focus,sample,wait,literal,assert:a}=C;
const [name,cmd]=process.argv.slice(3);
a.equal(id,'ae501');a.match(name,/^[a-z0-9-]{2,15}$/);
const root=p.join(cfg.proof,'sequence-chain',cfg.content,name),mode='full';
const write=(k,v)=>fs.writeFileSync(p.join(root,k+'.json'),JSON.stringify(v,null,1),{flag:'wx'});
const at=()=>new Date().toISOString(),read=(key)=>JSON.parse(fs.readFileSync(p.join(root,key+'.json'),'utf8'));
function space(){
 // wa01: 51 PNGs = 254 MB plus 12 raw frames. Check per request and
 // leave at least 7.5 GiB available for Windows/AE during this small test.
 if(cmd==='edge'){const home=fs.statfsSync(C.out);a.ok(home.bavail*home.bsize>7*1024**3,'AE local space');}
 const q=fs.statfsSync(cfg.proof);a.ok(q.bavail*q.bsize>(cmd==='edge'?7.5:9.3)*1024**3&&os.freemem()>3600*1024**2,'space');
 a.ok(!fs.existsSync(p.join(root,'pause.txt')));
}
function collect(p,g,c,fd){
 var list=[],i,l,m,status,k,layer,raw,n,v,r,q,expr=[],names=['A · 定格','B · 定格','B · 剪影','B · 开窗'];
 for(i=1;i<=c.numLayers;i++){
   l=c.layer(i);if(!g.DoveBridge.isBridge(l))continue;
   m=g.DoveBridge.metadata(l);status=g.DoveBridge.status(l);k=g.DoveLive.comps(m);expr=[];raw=null;
   if(m.running&&m.running.mode==='captured'){
     v=p.itemByID(m.assets.seq);
     raw={id:v.id,first:m.stills.first,last:m.stills.last,file:v.file.fsName,
       size:[v.width,v.height],fd:v.frameDuration,duration:v.duration,proxy:v.useProxy,base:m.running.first};
     for(n=0;n<names.length;n++){
       layer=k.out.layer(names[n]);r=layer.property('ADBE Time Remapping');
       var times=[],j;for(j=0;j<=44;j++)times.push(r.valueAtTime(m.window[0]+fd*j/4,false));
       expr.push({name:names[n],active:layer.enabled,source:layer.source.id,audio:!!layer.audioEnabled,
        expr:r.expression,ok:!!r.expressionEnabled,error:r.expressionError,times:times});
     }
   }
   list.push({id:l.id,slot:i,uid:m.uid,selected:l.selected,locked:l.locked,enabled:l.enabled,preset:m.preset,
     params:m.params,scope:m.scope,input:m.input,peak:m.peak,window:m.window,cut:m.cut,anchor:m.anchor,stale:m.pictureStale||null,status:status,
     coverage:{shared:m.sharedAperture||0,window:m.windowCoverage||0,mix:m.coverageMix||0,solid:m.solidPair||0,
       stack:m.stackCoverage||0,proof:m.stackProof||null,stackWindow:m.stackWindow||0,single:m.stackSingle||0,
       gate:m.stackCoverage===1?!!k.out.layer('Dove · 后期').property('ADBE Effect Parade').property('Dove Preserve Coverage').enabled:false,
       maskA:m.sharedAperture===1&&k.out.layer(names[0]).trackMatteLayer?k.out.layer(names[0]).trackMatteLayer.id:null,
       maskW:m.sharedAperture===1&&k.out.layer(names[3]).trackMatteLayer?k.out.layer(names[3]).trackMatteLayer.id:null},
     output:l.source&&l.source.id,light:m.currentLight||0,raw:raw,sides:expr,clock:m.sideClock||null,running:m.running||null});
 }
 return {content:g.DoveContent,epoch:g.DoveRustHost.epoch(),items:p.numItems,comp:p.activeItem.id,frame:Math.round(c.time/fd),
   fd:fd,rf:c.resolutionFactor,count:c.numLayers,bpc:p.bitsPerChannel,renders:p.renderQueue.rendering,layers:list};
}
const inspect=()=>probe('return ('+collect.toString()+')(p,g,c,fd);',{quiet:true});
const panel=()=>js('({d:DoveStudioState(),params:DovePanelInfo().params,error:document.getElementById("errorBar").hidden?null:document.getElementById("errorBar").innerText,events:DoveRust.details().timings.filter(x=>["build","prepare","update","remove","previewPeak","outcome"].includes(x.action)).slice(-14)})');
const stable='!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().uncertain&&!DoveStudioState().locked&&!DoveRust.details().pending&&!DoveTransport.unsettled().length&&!DovePanelInfo().progress&&!DoveTransport.observationPending()';
const idle=async()=>{await until(stable,160000);await wait(140);await until(stable,160000);};
const issues=[],ids=new Map(),events=[];let origin=null,source=null;
const ring=Array.from({length:12},(_,i)=>i+55),critical=[58,59,60,61,62,63,64];
const flag=(ok,kind,x)=>{if(!ok){issues.push({kind,x});console.log('flag',kind);}};
function valid(row,own=true) {
 a.equal(row.epoch,origin.epoch);a.equal(row.content,cfg.content);a.equal(row.frame,61);a.equal(row.comp,2);
 a.equal(row.bpc,8);a.ok(!row.renders);a.equal(row.count,47+row.layers.length);a.deepEqual(row.rf,[18,18]);
 if(own)a.equal(row.layers.length,ids.size);
 for(const l of row.layers){
   a.ok(l.uid&&l.enabled&&!l.locked);a.equal(l.scope.mode,mode);if(own)a.equal(ids.get(l.id),l.uid);
   a.equal(Math.round(l.cut/row.fd),61);a.deepEqual(l.window.map(t=>Math.round(t/row.fd)),[55,66]);
 }
 a.equal(new Set(row.layers.map(l=>l.uid)).size,row.layers.length);
}
async function context(key,owner,own=true) {
 space();await idle();const state=await inspect(),ui=await panel();write(key,{at:at(),state,ui});valid(state,own);
 a.equal(ui.error,null);a.equal(ui.d.compId,2);a.equal(ui.d.projectKey,origin.epoch);a.equal(ui.d.frame,61);a.equal(ui.d.scope,mode);
 if(owner){a.equal(ui.d.bound.targetId,owner);a.equal(ui.d.bound.uid,ids.get(owner));}
 return {state,ui};
}
async function issue(k,op,owner,structural=false) {
 const start=await context(k+'-intent',owner);const t=performance.now();await op(start);
 const result=await context(k+'-reply',null,!structural);events.push([k,performance.now()-t]);console.log(k,events.at(-1)[1]|0,result.state.layers.map(l=>[l.id,l.preset,l.status.state]));return result;
}
async function photos(key,frames) {
 await context(key+'-begin');let record={};
 for(const f of frames){
   space();write(key+'-'+f+'-intent',{frame:f,at:at()});
   const view=await sample('sq-'+name+'-'+key+'-'+f,true,f);
   write(key+'-'+f+'-reply',view);a.deepEqual([view.width,view.height,view.frame],[2160,3840,f]);record[f]=view;
 }
 write(key+'-shots',record);return record;
}
function compareRaw(key,L,reference,lower) {
 const d=L.raw;a.ok(d);a.equal(L.input.predecessor,ids.get(lower));a.equal(L.status.state,'ready');
 a.deepEqual([d.first,d.last,d.proxy],[55,66,false]);a.deepEqual(d.size,[2160,3840]);
 a.ok(Math.abs(d.fd-origin.fd)<.00001&&Math.round(d.duration/d.fd)===12);
 const parent=p.dirname(d.file),out={};
 a.ok(!fs.lstatSync(parent).isSymbolicLink()&&p.resolve(parent).toLowerCase().startsWith((p.dirname(cfg.fixture)+p.sep).toLowerCase()));
 for(const n of ring){
   const file=p.join(parent,'f_'+String(n).padStart(6,'0')+'.png');
   const stat=fs.lstatSync(file);a.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<135000000);
   const b=fs.readFileSync(file);a.deepEqual([b.readUInt32BE(16),b.readUInt32BE(20)],d.size);
   const sha=crypto.createHash('sha256').update(b).digest('hex');
   out[n]={expected:reference[n].sha,actual:sha};flag(sha===reference[n].sha,'input-'+n,key);
 }
 a.equal(L.sides.length,4);for(const [index,side] of L.sides.entries()){
   a.equal(side.source,d.id);a.ok(!side.audio);a.ok(side.ok&&!side.error,side.error);a.equal(side.expr,L.clock[index?1:0]);
   const ts=side.times.map(t=>(t+d.base)/origin.fd);
   flag(ts.every((t,i)=>t>=(index?61:55)-.001&&t<=(index?66:60)+.001&&(!i||t>=ts[i-1])),'range-'+side.name,ts);
   flag(new Set(ts.map(t=>Math.round(t*10000))).size>=40,'sampled-'+side.name,ts);
 }
 write(key+'-captured',{at:at(),out,issues});
}
function comparePhotos(key,photos,reference,shouldEqual) {
 for(const [f,s] of Object.entries(photos))flag((s.sha===reference[f].sha)===shouldEqual,key+'-'+f,{sha:s.sha,expected:reference[f].sha});
}
async function apply(label,preset,owner=null,refresh=false){
 const old=new Map(ids);
 const {state,ui}=await issue(label,async()=>{
  if(refresh)await click('#refreshBtn');
  else {
   await click('[data-page=library]');await until('DovePanelInfo().page==="library"');await idle();
   const b=await panel();a.ok(b.d.stack&&!b.d.beat&&!b.d.silk);a.equal(await js('DovePanelInfo().frames0'),12);
   await click('[data-card="'+preset+'"]',owner?8:0);
  }
  await until('DovePanelInfo().page==="adjust"&&DoveStudioState().bound&&DoveStudioState().bound.preset==="'+preset+'"&&'+stable,180000);
 },owner,true);
 const target=state.layers.find(l=>l.id===ui.d.bound.targetId);a.ok(target&&target.uid===ui.d.bound.uid);
 a.equal(target.preset,preset);if(owner)old.delete(owner);
 a.equal(state.layers.length,old.size+1);for(const [lid,uid] of old)a.ok(state.layers.some(r=>r.id===lid&&r.uid===uid));
 if(owner)ids.delete(owner);else a.equal(target.slot,1);
 ids.set(target.id,target.uid);valid(state);
 return {target,state};
}
async function tune(label,owner,field,n){
 const {state}=await issue(label,async()=>{
  await enter(val(field),n);await until('DovePanelInfo().params.'+field+'==='+n+'&&'+stable,120000);
 },owner);
 const act=state.layers.find(l=>l.id===owner);if(field==='matchRot'&&n===0&&act.params.matchRot===undefined){
  a.equal(act.params._matchRot,undefined);a.equal(read(label+'-reply').ui.params.matchRot,0);
 }else a.equal(act.params[field],n);
 const before=read(label+'-intent').state.layers;for(const v of before)if(v.id!==owner)a.deepEqual(v.params,state.layers.find(l=>l.id===v.id).params);
 return state;
}
async function choose(label,owner){
 const current=await panel();if(current.d.bound&&current.d.bound.targetId===owner){await context(label+'-current',owner);return;}
 const {ui}=await issue(label,async()=>{
  const body='var q=p.layerByID('+owner+'),mm=q&&g.DoveBridge.metadata(q);if(!q||q.containingComp.id!==2||!mm||mm.uid!=='+literal(ids.get(owner))+'||p.renderQueue.rendering||c.numLayers!=='+(47+ids.size)+'||g.DoveRustHost.epoch()!=='+literal(origin.epoch)+')throw Error("changed");for(i=1;i<=c.numLayers;i++){l=c.layer(i);l.selected=l.id==='+owner+';}return {picked:c.selectedLayers.length};';
  a.equal((await probe(body)).picked,1);await focus();await until('DovePanelInfo().bound==='+owner,30000);
 });
 a.equal(ui.d.bound.uid,ids.get(owner));
}
async function remove(label,owner) {
 await choose(label+'-focus',owner);
 const {state}=await issue(label,async()=>{
   await wait(550);a.equal(await js('document.getElementById("removeBtn").title'),'删除这个转场');
   await click('#removeBtn');a.equal(await js('document.getElementById("removeBtn").title'),'再点一次删除');
   await click('#removeBtn');await until('DovePanelInfo().bound!=='+owner+'&&'+stable,120000);
 },owner,true);
 ids.delete(owner);valid(state);a.ok(!state.layers.some(l=>l.id===owner));
}
async function exercise(){
 // Don’t toggle or silence an existing layer to get the independent reference.
 const rootViews=await photos('root',critical);
 const first=await apply('g1','flash');let lower=first.target.id;
 a.equal(first.target.light,1);a.equal(first.target.slot,1);a.equal(first.target.input.predecessor,null);
 await tune('intensity',lower,'flash',17);const g1=await photos('first',ring);
 comparePhotos('flash-vs-root',g1Subset(g1),rootViews,false);
 const second=await apply('g2','pip');let upper=second.target.id;
 compareRaw('first-pass',second.target,g1,lower);
 const opened=await photos('open',critical);
 await tune('zero',upper,'master',0);
 const neutral=await photos('neutral',critical);comparePhotos('zero',neutral,g1,true);
 await tune('restore',upper,'master',100);
 const rested=await photos('restored',critical);comparePhotos('recovery',rested,opened,true);
 await choose('lower-select',lower);
 const changed=await tune('lower-change',lower,'flash',42);
 flag(changed.layers[0].status.state==='stale','notice-on-dial',changed.layers[0].status);
 const repl=await apply('replace','flash',lower);lower=repl.target.id;
 a.equal(repl.target.slot,2);a.equal(repl.state.layers[0].id,upper);
 flag(repl.state.layers[0].status.state==='stale','notice-on-replace',repl.state.layers[0].status);
 await choose('upper-select',upper);
 const next=await apply('refresh','pip',upper,true);upper=next.target.id;
 a.equal(next.target.slot,1);a.ok(next.target.raw);
 a.equal(next.target.input.predecessor,ids.get(lower));a.equal(next.target.status.state,'ready');
 await tune('second-zero',upper,'master',0);
 const ref=await photos('after',ring);
 compareRaw('second-pass',next.target,ref,lower);
 const shifts=ring.filter(f=>ref[f].sha!==g1[f].sha);flag(shifts.length>1,'different-predecessor',shifts);
 await remove('g2-remove',upper);
 const alone=await photos('alone',critical);comparePhotos('only-g1',alone,ref,true);
 await remove('g1-remove',lower);
 const clean=await photos('clean',critical);comparePhotos('source-restored',clean,rootViews,true);
 const last=await ready();a.equal(last.layers,47);a.deepEqual(last.instances,[]);
 flag(last.items===origin.items,'items',{before:origin.items,after:last.items});a.equal(await signature(),source);
 const summary={at:at(),events,lower,upper,shifts,issues,last};write('complete',summary);console.log('complete',issues.length,shifts.length,last.items);
 if(issues.length)process.exitCode=2;
}
function g1Subset(views){return Object.fromEntries(critical.map(n=>[n,views[n]]));}
if(cmd==='status'){
 let files=fs.existsSync(root)?fs.readdirSync(root):[];
 const unfinished=files.filter(x=>x.endsWith('-intent.json')&&!files.includes(x.replace('-intent','-reply')));
 const last=files.map(file=>({file,t:fs.statSync(p.join(root,file)).mtimeMs})).sort((x,y)=>x.t-y.t).slice(-4);
 console.log({files:files.length,unfinished,last,done:files.includes('complete.json')});
}else main(async()=>{
 a.ok(['run','peek','lens','edge','lens-tail'].includes(cmd));
 if(cmd==='peek'){console.log(JSON.stringify({ui:await panel(),state:await inspect(),source:await signature()}));return;}
 if(cmd==='lens-tail'){
  // The sole interrupted lm01 run had a zero omitted by the compact
  // serializer after a confirmed UI update. Never replay the adjustment.
  a.equal(name,'lm01');a.equal(cfg.content,'ecb82ae2');a.ok(fs.existsSync(p.join(root,'tail-begin.json')));a.ok(!fs.existsSync(p.join(root,'tail-observed.json')));
  const req=read('request'),past=read('interrupted'),r=read('straight-reply');
  origin=req.origin;source=req.source;a.equal(origin.epoch,'smxujsf6kjaf.365');a.equal(origin.count,47);
  a.equal(req.engine,await js('DoveRust.details().sha'));a.deepEqual(past.issues,[]);
  a.match(past.error,/undefined !== 0/);a.equal(past.events.at(-1)[0],'straight');
  const [[owner,uid]]=past.ids;a.equal(owner,15914);a.equal(uid,'Dove_mxv3y4iilm');ids.set(owner,uid);
  a.deepEqual(r.state.layers[0].params,read('match-reply').state.layers[0].params);a.equal(r.ui.params.matchRot,0);
  events.push(...past.events);await idle();a.equal(await signature(),source);
  const current=await inspect();valid(current);a.deepEqual(current,r.state);
  const d=await panel();a.equal(d.d.bound.targetId,owner);a.equal(d.d.bound.uid,uid);a.equal(d.params.matchRot,0);
  a.equal(d.d.bound.sig,r.ui.d.bound.sig);a.equal(d.error,null);
  a.deepEqual(read('tail-begin').current,current);
  const v=await probe('return ('+require('./lens-native.cjs').fields.toString()+')(p,g,c,fd,'+owner+','+literal(uid)+','+literal(origin.epoch)+');',{quiet:true});
  a.deepEqual(read('straight-fields'),v);a.equal(v.angle,0);a.equal(v.mode,0);a.deepEqual(v.recipe,[null,null]);
  const old=read('initial-fields'),delta=[];
  function walk(l,t,path){
   if(l&&typeof l==='object'){a.deepEqual(Object.keys(l),Object.keys(t));for(let k of Object.keys(l))walk(l[k],t[k],path+'.'+k);}
   else if(l!==t)delta.push({path,initial:l,reset:t});
  }
  walk(old,v,'root');
  write('tail-observed',{at:at(),delta});
  if(delta.length)flag(false,'native-fields-not-bit-exact',delta);
  const reset=await photos('reset',[59,60,61,62]);comparePhotos('straight',reset,read('basic-shots'),true);
  await remove('delete',owner);
  const end=await inspect();a.equal(end.count,47);a.equal(end.frame,61);a.equal(end.items,origin.items);a.equal(await signature(),source);
  write('complete',{at:at(),events,issues,origin,end,owner,uid,result:read('suggestion'),resume:'tail-begin.json'});
  console.log('restored lens',issues.length,end.count,end.items);if(issues.length)process.exitCode=2;return;
 }
 a.ok(!fs.existsSync(root));await idle();
 const first=await ready();a.equal(first.layers,47);a.deepEqual(first.instances,[]);a.equal(first.frame,61);a.equal(first.items,85);
 origin=await inspect();valid(origin);source=await signature();
 fs.mkdirSync(p.dirname(root),{recursive:true});fs.mkdirSync(root);
 write('request',{first,at:at(),origin,source,engine:await js('DoveRust.details().sha')});
 try{
  if(cmd==='lens'||cmd==='edge')await require(cmd==='lens'?'./lens-native.cjs':'./window-sides-native.cjs').run({C,origin,issue,context,inspect,photos,apply,tune,remove,flag,write,stable,idle,events,issues,source,at,comparePhotos});
  else await exercise();
 }catch(e){write('interrupted',{at:at(),events,error:e.stack,ids:[...ids],issues});throw e;}
});