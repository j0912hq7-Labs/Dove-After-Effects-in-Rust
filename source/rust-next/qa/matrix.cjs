'use strict';
// One AE operator. Never resume an unacknowledged mutation.
// Phases are partitioned by content even when a session hot reloads.
const C=require('./controls.cjs');
const {fs,id,cfg,path,out,js,log,wait,ensure,shot,info,status,probe,fixture,main,val,assert,click,enter,until,focus,signature,sample,journal,ready,details,literal,bigOutput}=C;
const [mode,tags,mark='grid']=process.argv.slice(3);
const ordinary='smart similar bright dark color edges mist ink portal slit pip supercar burn flash leak silhouette liquid wriggle rgb slices lens glow match matchleak timeslice datamosh lumasplit pixelstretch whip zoom cardflip gradientwipe cells fracture weather'.split(' ');
assert.equal(ordinary.length,35);ensure(mark);
const current=ordinary.filter(id=>!['pip','portal','slit'].includes(id));
assert.equal(current.length,32);
if(tags==='32'||mark==='cards32'){
 assert.equal(mark,'cards32');const library=new Set(require('./studio-assets.cjs').cards.map(c=>c.id));
 current.forEach(id=>assert(library.has(id),'missing '+id));
 for(const old of ['pip','portal','slit'])assert(!library.has(old));
}
const tokens=tags==='32'?current:tags==='35'?ordinary:tags.split(',');if(mark==='cards32')tokens.forEach(id=>assert(current.includes(id)));tokens.forEach(ensure);assert.equal(tokens.length,new Set(tokens).size);
assert(['strength','onoff','grid','quick'].includes(mode));
const base=path.join(cfg.proof,'matrix',cfg.content,mark);
fs.mkdirSync(base,{recursive:true});
const control=path.join(out,'pause-'+mark+'.txt');
const sha=f=>require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const raw=f=>path.join(bigOutput,'raw-'+f+'.png');
const fp=Object.fromEntries(Array.from({length:14},(_,j)=>[j+54,sha(raw(j+54))]));
const peak=61,frames=Array.from({length:10},(_,j)=>j+56),levels=[0,1,5,15,25,50,75,99,100],keyframes=[59,61,63];
const now=()=>new Date().toISOString(),pnow=()=>performance.now();
const idle=()=>until('DovePanelInfo().connected&&!DovePanelInfo().progress&&!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().locked&&!DoveStudioState().uncertain&&!DoveTransport.unsettled().length',45000);
const ui=()=>js('({info:DovePanelInfo(),state:DoveStudioState(),rust:(()=>{let d=DoveRust.details();d.timings=d.timings.slice(-14);return d})()})');
async function blank(){
 await idle();const f=await ready(),s=await ui();assert.equal(f.frame,peak);assert.equal(f.layers,47);assert.equal(f.instances.length,0);
 assert(s.info.connected&&s.rust.alive&&!s.state.bound&&!s.info.bound);assert.equal(s.info.frames0,12);
 assert.equal(f.content,cfg.content);assert.equal(s.rust.content,cfg.content);assert.equal(s.state.compId,2);
 assert.equal(s.state.frame,61);assert.equal(s.state.scope,'full');assert(!s.state.silk&&!s.state.beat);assert(s.state.stack);
 assert.equal(await js('document.getElementById("shakeSwitch").getAttribute("aria-checked")'),'false');
 return {host:f,state:s.state,wasm:s.rust.sha,layers:await signature()};
}
function put(f,r){fs.writeFileSync(f,JSON.stringify(r,null,1),{flag:'wx'})}
async function clickcard(card){
 const sel='[data-card="'+card+'"]';
 await click('[data-page="library"]');await until(info+'.page==="library"&&!DoveStudioState().busy');
 await js('(()=>{let e=document.querySelector('+JSON.stringify(sel)+');if(!e)throw Error("missing card");window.__qaclick=[];e.addEventListener("click",function(e){let t=performance.now();window.__qaclick.push({trusted:e.isTrusted,clock:t});requestAnimationFrame(function(){window.__qaclick.push({ms:performance.now()-t,visible:!!DovePanelInfo().progress})})},{once:true,capture:true})})()');
 const t=pnow();await click(sel);await until(info+'.bound&&!'+info+'.progress&&!DoveStudioState().busy&&DoveStudioState().bound',220000);await idle();
 const x=await ui();x.time=pnow()-t;x.click=await js('window.__qaclick');assert(x.click[0].trusted);return x;
}
const shotInfo=async(d)=>probe('var l=null;for(i=1;i<=c.numLayers;i++)if(c.layer(i).id==='+d.id+')l=c.layer(i);if(!l||g.DoveContent!=='+literal(cfg.content)+'||!p.activeItem||p.activeItem.id!==2)throw Error("lost host");var m=g.DoveBridge.metadata(l);if(!m||m.uid!=='+literal(d.uid)+')throw Error("wrong instance");var o=m.assets&&p.itemByID(m.assets.output),j,t,k,z=[],errs=[];if(o)for(i=1;i<=o.numLayers;i++){t=o.layer(i);if(t.timeRemapEnabled){k=t.property("ADBE Time Remapping");var rr=[t.id,t.name,!!t.audioEnabled,!!t.hasAudio,!!k.expressionEnabled,String(k.expressionError||""),[]];if(k.expressionError)errs.push([t.name,k.expressionError]);for(j=54;j<68;j++)rr[6].push([j,k.valueAtTime(j*fd,false),k.valueAtTime((j+.5)*fd,false)]);z.push(rr);}}return {preset:m.preset,window:m.window,anchor:m.anchor,cut:m.cut,peak:m.peak,master:m.params.master,src:[m.aId,m.bId],adapter:m.adapter?{type:m.adapter.type,key:m.adapter.key,stream:m.adapter.stream,params:m.adapter.params}:null,program:m.rustProgram,raw:!!m.rawSequence,output:m.assets.output,timing:m.timing,enhanced:!!m.enhanced,seed:m.params.seed,times:z,errors:errs};',{quiet:true});
async function capture(card){
 const file=path.join(base,card+'.json'),intent=path.join(base,card+'.intent.json'),parts=path.join(base,card+'.jsonl');
 if(fs.existsSync(file)){const q=JSON.parse(fs.readFileSync(file));assert(q.complete&&q.content===cfg.content&&q.mode===mode);for(const shot of q.images)assert.equal(sha(path.join(bigOutput,shot.key+'.png')),shot.sha);console.log('checked prior complete',card);return;}
 assert(!fs.existsSync(intent)&&!fs.existsSync(parts),'inspect unfinished card '+card+' before any further change');
 const b=await blank(),r={id,mode,card,mark,content:cfg.content,source:fp,start:now(),before:b,steps:[],images:[],issues:[]};
 const emit=(type,value)=>fs.appendFileSync(parts,JSON.stringify({at:now(),type,value})+'\n');
 const fsFree=fs.statfsSync(bigOutput);assert(fsFree.bavail*fsFree.bsize>10*1024**3,'low space at checkpoint');
 put(intent,{id,mode,card,content:cfg.content,before:b,at:r.start});
 try{
  r.panel=await clickcard(card);emit('panel',r.panel);
  const d=(await details()).live;r.live=d;r.timing=await shotInfo(d);emit('layer',{d,meta:r.timing});
  assert.equal(d.id,r.panel.state.bound.targetId);assert.equal(d.preset,card);assert.equal(d.params.master,100);assert.equal(d.uid,r.panel.state.bound.uid);
  assert.equal(r.panel.state.bound.cue.peak,61);assert.equal(r.timing.errors.length,0);
  if(r.timing.times.some(t=>t[2]&&t[3]))r.issues.push('generated audio');
  await click('[data-page="adjust"]');await until(info+'.page==="adjust"');
  let last=100;const of=async(key,list)=>{
   for(const f of list){
    const result=await sample(mark+'-'+card+'-'+key+'-'+f,true,f);
    assert.equal(result.width,2160);assert.equal(result.height,3840);assert.equal(result.frame,f);
    const obj={phase:key,value:last,...result};emit('frame',obj);r.images.push(obj);
    if(!last&&fp[f]!==obj.sha)r.issues.push('zero SHA '+f);
    if(last===100&&f===61&&r.images[0].phase==='on'&&r.images.find(q=>q.phase==='on'&&q.frame===61).sha!==obj.sha)r.issues.push('restore SHA '+f);
   }
  };
  const set=async n=>{
   const s=await js('DoveStudioState()');assert(s.bound&&s.bound.uid===d.uid&&s.compId===2&&s.projectKey===b.state.projectKey&&!s.uncertain);
   const t=pnow();
   emit('intent',{n,uid:d.uid});await enter(val('master'),n);await until(info+'.params.master==='+n+'&&!DoveStudioState().busy',54000);await idle();
   const rr=await details();assert.equal(rr.live.uid,d.uid);assert.equal(rr.frame,61);assert.equal(rr.live.params.master,n);
   const tx=await js('DoveRust.details().timings.filter(x=>x.action==="update").slice(-1)[0]');
   assert(tx&&tx.uid===d.uid&&!tx.query&&!tx.code);assert(!r.steps.some(q=>q.tx.id===tx.id));
   const u={n,ms:pnow()-t,uid:d.uid,tx};r.steps.push(u);emit('write',u);last=n;
  };
  if(mode!=='strength'){
   await of('on',mode==='quick'?keyframes:frames);
   await set(0);await of('zero',mode==='quick'?keyframes:frames);
   await set(100);await of('back',[61]);
  }
  if(mode==='strength'||mode==='grid')for(const n of levels){await set(n);await of('sweep'+n,keyframes);}
  assert.equal(last,100);const current=await details();assert.equal(current.live.uid,d.uid);assert.equal(current.live.id,d.id);
  await idle();assert.equal(await js(info+'.bound'),d.id);
  emit('removing',{uid:d.uid,id:d.id});await click('#removeBtn');assert.equal(await js(info+'.bound'),d.id);
  await click('#removeBtn');await until('!DoveStudioState().busy&&!DovePanelInfo().bound',45000);
  r.after=await blank();assert.equal(r.after.layers,b.layers);assert.equal(r.after.host.items,b.host.items);
  r.complete=true;r.end=now();put(file,r);console.log(card,r.images.length,r.steps.length,'bound',Math.round(r.panel.time),r.issues);
 }catch(err){emit('error',{message:err.message,stack:err.stack});throw err;}
}
main(async()=>{for(const k of tokens){if(fs.existsSync(control)){console.log('stopped at',k);break;}await capture(k);}});
