'use strict';
// Two real CEP builds of the same standard cut. D constructs every group;
// E runs the unmodified Rust receipt. Only the owned AE fixture is eligible.
// Never replay an interrupted edit. Reconcile from status and the last intent.
const C=require('./controls.cjs');
const {fs,id,cfg,path:p,out,js,probe,ensure,assert:a,click,enter,until,focus,signature,sample,ready,details,literal,main,wait,val}=C;
const {arm,release}=require('./phase-group-support.cjs'),crypto=require('node:crypto');
const [tag,op,type,level='three']=process.argv.slice(3);
a.equal(id,'ae501');a.ok(['status','run'].includes(op));a.ok(['D','E'].includes(type));a.ok(['peak','three'].includes(level));
const root=p.join(cfg.proof,'dormant',cfg.content,ensure(tag));
const now=()=>new Date().toISOString();
const save=(k,v)=>fs.writeFileSync(p.join(root,k+'.json'),JSON.stringify(v,null,1),{flag:'wx'});
const info='DovePanelInfo()',state='DoveStudioState()';
const settle=async()=>{await until('!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().locked&&!DoveStudioState().uncertain&&!DoveTransport.unsettled().length&&!DoveRust.details().pending&&!DoveTransport.observationPending()&&!DovePanelInfo().progress',160000);};
const readUI=()=>js('({state:DoveStudioState(),master:DovePanelInfo().params&&DovePanelInfo().params.master,updates:DoveRust.details().timings.filter(x=>x.action==="update"),error:document.getElementById("errorBar").hidden?null:document.getElementById("errorBar").innerText})');
function rig(p,c,g,x){
 if(g.DoveContent!==x.content||g.DoveRustHost.epoch()!==x.epoch||c.id!==2||c.numLayers!==48||p.renderQueue.rendering||!p.activeItem||p.activeItem.id!==2||p.bitsPerChannel!==8||app.disableRendering!==false)throw Error('invalid fixture');
 var i,j,l,m,t,rows=[],props,fx,n=0,w;
 for(i=1;i<=c.numLayers;i++)if(c.layer(i).id===x.id)l=c.layer(i);
 if(!l||!l.enabled||l.locked)throw Error('stale');
 m=g.DoveBridge.metadata(l);
 if(!m||m.uid!==x.uid||m.preset!=='bright'||m.assets.output!==l.source.id)throw Error('stale binding');
 t=l.source;
 for(i=1;i<=t.numLayers;i++){
  l=t.layer(i);props=l.property('ADBE Effect Parade');fx=[];
  for(j=1;j<=props.numProperties;j++){w=props.property(j);fx.push([w.name,w.matchName,!!w.enabled]);n++;}
  rows.push([l.name,!!l.enabled,fx]);
 }
 return {id:t.id,count:n,rows:rows,params:m.params,mask:m.dormantFx||0,version:m.dormantVersion||0,slots:m.textureSlots||null,items:p.numItems};
}
const inspect=target=>probe('return ('+rig.toString()+')(p,c,g,'+literal(target)+');',{quiet:true});
async function reveal(field) {
 let selector=val(field);
 if(field==='reveal') {
  const q=await js('(()=>{const items=Array.from(document.querySelectorAll("#groups button")).filter(b=>b.textContent.trim()==="开窗");if(items.length!==1)return null;items[0].dataset.qaWindow="once";return true})()');
  a.ok(q,'expected a window mode selector');selector='#groups button[data-qa-window=once]';
 }
 const unfold=await js('(()=>{const el=document.querySelector('+literal(selector)+');if(!el||el.disabled)throw Error("missing parameter");const g=el.closest(".group"),btn=g.querySelector(".studio-disclosure");if(!btn||btn.getAttribute("aria-expanded")!=="false")return false;btn.dataset.qaUnfold="once";return true})()');
 if(unfold){await click('#groups [data-qa-unfold=once]');await js('document.querySelector("[data-qa-unfold=once]").removeAttribute("data-qa-unfold");true');await wait(125);}
 return selector;
}
let native=false;
async function testResolution(target,from,to){
  await settle();const before=await ready();a.deepEqual(before.factor,[from,from]);a.equal(before.instances.length,1);a.equal(before.instances[0].uid,target.uid);
  const t='res-'+to;
  save(t+'-intent',{utc:now(),target,from,to});
  const q=await probe('var meta=('+rig.toString()+')(p,c,g,'+literal(target)+');var x=c.resolutionFactor;if(x[0]!=='+from+'||x[1]!=='+from+')throw Error("resolution changed");c.resolutionFactor=['+to+','+to+'];return {id:meta.id,res:c.resolutionFactor};');
  save(t+'-ack',q);a.deepEqual(q.res,[to,to]);native=to===1;
}
const capture=async(name,shots=level==='peak'?[61]:[59,61,63])=>{
 const frames=[];
 for(const f of shots){
  const r=await sample('dg-'+tag+'-'+name+'-'+f,native?'keep':true,f);if(native)a.deepEqual(r.was,[1,1]);a.equal(r.frame,f);a.equal(r.width,2160);a.equal(r.height,3840);
  frames.push(r);save(name+'-png-'+f,r);
 }
 return frames;
};
main(async()=>{
 if(op==='status'){console.log(JSON.stringify({ui:await readUI(),fixture:await ready(),last:fs.existsSync(root)?fs.readdirSync(root).sort().slice(-5):[]}));return;}
 await settle();
 const initial=await ready(),source=await signature(),u=await readUI();
 a.equal(initial.frame,61);a.equal(initial.comp,2);a.equal(initial.layers,47);a.deepEqual(initial.instances,[]);a.equal(initial.content,cfg.content);a.equal(initial.ae,'27.0x78');
 a.equal(u.error,null);a.ok(u.state.stack&&!u.state.silk&&!u.state.beat&&!u.state.bound&&u.state.scope==='full');
 a.equal(await js(info+'.frames0'),12);
 const available=fs.statfsSync(out);a.ok(available.bavail*available.bsize>=9.45*1024**3);
 const epoch=u.state.projectKey,token=crypto.randomBytes(10).toString('hex'),results=[];
 fs.mkdirSync(p.dirname(root),{recursive:true});fs.mkdirSync(root);save('request',{tag,id,content:cfg.content,type,level,initial,source,u,token,at:now()});
 await click('[data-page=library]');await until(info+'.page==="library"');await settle();
 const hook=await probe('return ('+arm.toString()+')(g,'+literal(token)+','+literal(type)+','+literal(epoch)+','+literal(cfg.content)+');');a.ok(hook.set);
 const clickAt=performance.now();await click('[data-card=bright]');await until('!DoveStudioState().busy&&DoveStudioState().bound&&DoveStudioState().bound.preset==="bright"&&!DovePanelInfo().progress',150000);await settle();
 const buildMs=performance.now()-clickAt,rec=await probe('return ('+release.toString()+')(g,'+literal(token)+');');save('hook',rec);
 a.ok(rec.used===1&&rec.active&&!rec.closed);a.ok(rec.planned>0);
 const before=await details(),target={id:before.live.id,uid:before.live.uid,epoch,content:cfg.content};
 a.equal(before.live.params.keepMotion,1);a.equal(before.live.params.reflect,undefined);a.equal(before.live.params.reflection,1);
 let previous=await inspect(target);const first={stage:'base',target,buildMs,rec,before,rig:previous,frames:await capture('base')};
 results.push(first);save('base',first);a.equal(previous.mask,type==='D'?0:15);
 const edits=[['flow',31,1],['master',35,0],['master',100,0],['silhouette',36,4],['match',58,8],['reveal',1,2]];
 for(const [i,[field,value,bit]] of edits.entries()){
  const k='s'+(i+1)+'-'+field,b=await readUI();a.equal(b.state.bound.uid,target.uid);a.equal(b.state.projectKey,target.epoch);a.equal(b.error,null);
  if(field==='reveal')await testResolution(target,18,1);
  const selector=await reveal(field);
  await settle();save(k+'-intent',{k,field,value,bit,at:now(),target,prior:previous.id});const t=performance.now();
  if(field==='reveal')await click(selector);else await enter(selector,value);
  await until(info+'.params.'+field+'==='+value+'&&!DoveStudioState().busy&&!DoveStudioState().editing',150000);
  await settle();const elapsed=performance.now()-t;
  const ui=await readUI(),doc=await details(),r=await inspect(target),changes=ui.updates.filter(x=>!b.updates.some(q=>x.id===q.id));
  const row={stage:k,field,value,elapsed,doc,rig:r,changes,ui,at:now()};save(k+'-reply',row);
  a.equal(changes.length,1);a.equal(changes[0].uid,target.uid);a.equal(changes[0].code,'');a.equal(ui.error,null);
  a.equal(doc.live.params[field],value);a.equal(doc.live.uid,target.uid);a.equal(doc.live.id,target.id);a.equal(ui.state.bound.uid,target.uid);
  a.equal(r.mask,previous.mask&~bit);
  if(previous.mask&bit){a.notEqual(r.id,previous.id);a.ok(r.count>previous.count);}else a.equal(r.id,previous.id);
  a.equal(await signature(),source);row.frames=await capture(k);save(k,row);results.push(row);previous=r;
  console.log(k,field,value,'mask',r.mask,'fx',r.count,'ms',Math.round(elapsed));
 }
 a.equal(previous.mask,0);a.deepEqual(results[1].frames.map(x=>x.sha),results[3].frames.map(x=>x.sha));
 for(const [cmd,name,ref] of [[16,'undo',results.at(-2)],[2035,'redo',results.at(-1)]]){
  await settle();a.equal((await inspect(target)).id,previous.id);save(name+'-intent',{at:now(),cmd,id:previous.id});
  const r=await probe('var q=('+rig.toString()+')(p,c,g,'+literal(target)+');if(q.id!=='+previous.id+')throw Error("changed");var viewer=c.openInViewer();if(!viewer||viewer.setActive()===false)throw Error("viewer");app.executeCommand('+cmd+');return {cmd:'+cmd+'};');a.equal(r.cmd,cmd);
  await wait(250);const next=await inspect(target);save(name+'-ack',next);a.deepEqual(next,ref.rig);await focus();
  await until(info+'.bound==='+target.id+'&&'+info+'.params.reveal==='+next.params.reveal,36000);await settle();
  const frames=await capture(name);a.deepEqual(frames.map(x=>x.sha),ref.frames.map(x=>x.sha));save(name,{target,frames});previous=next;
 }
 await testResolution(target,1,18);
 await settle();const beforeRemove=await readUI();a.equal(beforeRemove.state.bound.uid,target.uid);a.equal(beforeRemove.error,null);
 save('remove-intent',{at:now(),target});await click('#removeBtn');await wait(200);a.equal(await js('document.getElementById("removeBtn").title'),'再点一次删除');await click('#removeBtn');
 await until('!DoveStudioState().busy&&!DoveStudioState().bound',64000);
 const final=await ready();a.equal(final.items,initial.items);a.equal(final.layers,47);a.equal(final.instances.length,0);a.equal(await signature(),source);
 save('complete',{at:now(),target,results,final});console.log('finished',type,tag,final.items);
});