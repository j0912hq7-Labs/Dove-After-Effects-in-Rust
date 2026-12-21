'use strict';
// Direct light is intentionally a simple non-commuting pair (ADD, SCREEN).
// Each step belongs to a dedicated fake project copy. The tester may not
// create, remove or edit anything that was not checked in this process.
const C=require('./controls.cjs');
const {id,cfg,fs,path:p,probe,ready,js,signature,main,click,enter,val,until,focus,sample,wait,assert:a}=C;
const [name,cmd]=process.argv.slice(3);
a.equal(id,'ae501');a.match(name,/^[a-z0-9-]{2,16}$/);a.ok(['run','state'].includes(cmd));
const root=p.join(cfg.proof,'stack-chain',cfg.content,name),events=[],shots={},flags=[];
const time=()=>new Date().toISOString(),write=(k,v)=>fs.writeFileSync(p.join(root,k+'.json'),JSON.stringify(v,null,1),{flag:'wx'});
const inspect=()=>probe('var r=[],m,b;for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(!g.DoveBridge.isBridge(l))continue;m=g.DoveBridge.metadata(l);b=g.DoveBridge.status(l);r.push({id:l.id,slot:i,uid:m.uid,selected:l.selected,locked:l.locked,enabled:l.enabled,preset:m.preset,light:!!m.directLight,params:m.params,scope:m.scope,input:m.input,peak:m.peak,window:m.window,cut:m.cut,anchor:m.anchor,stale:m.pictureStale||null,status:b,output:l.source&&l.source.id});}return {content:g.DoveContent,epoch:g.DoveRustHost.epoch(),items:p.numItems,comp:p.activeItem.id,frame:Math.round(c.time/fd),rf:c.resolutionFactor,count:c.numLayers,bpc:p.bitsPerChannel,renders:p.renderQueue.rendering,layers:r};');
const panel=()=>js('({d:DoveStudioState(),params:DovePanelInfo().params,error:document.getElementById("errorBar").hidden?null:document.getElementById("errorBar").innerText,events:DoveRust.details().timings.filter(x=>x.action==="build"||x.action==="prepare"||x.action==="update"||x.action==="remove").slice(-4)})');
const stable='!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().uncertain&&!DoveStudioState().locked&&!DoveRust.details().pending&&!DoveTransport.unsettled().length&&!DovePanelInfo().progress&&!DoveTransport.observationPending()';
const idle=async()=>{await until(stable,120000);await wait(140);await until(stable,120000);};
let origin;const ids=new Map();
function valid(row){
 a.equal(row.epoch,origin.epoch);a.equal(row.content,cfg.content);a.equal(row.frame,155);a.equal(row.comp,2);a.equal(row.bpc,8);a.ok(!row.renders);a.equal(row.count,47+row.layers.length);a.deepEqual(row.rf,[18,18]);
 for(const l of row.layers){a.equal(l.preset,'flash');a.ok(l.uid);a.ok(l.enabled&&!l.locked&&l.light);a.equal(l.scope.mode,'full');}
 a.equal(new Set(row.layers.map(l=>l.uid)).size,row.layers.length);
}
async function before(label,owner){
 await idle();const state=await inspect(),ui=await panel();valid(state);a.equal(ui.error,null);
 a.equal(ui.d.compId,2);a.equal(ui.d.projectKey,origin.epoch);a.equal(ui.d.frame,155);a.equal(ui.d.scope,'full');
 a.equal(state.layers.length,ids.size);for(const l of state.layers)a.equal(ids.get(l.id),l.uid);
 if(owner){a.equal(ui.d.bound.targetId,owner);a.equal(ui.d.bound.uid,ids.get(owner));}
 write('intent-'+label,{time:time(),state,ui});return state;
}
async function after(label){
 await idle();const state=await inspect(),ui=await panel();valid(state);
 const entry={label,time:time(),state,ui};write(label,entry);events.push(entry);a.equal(ui.error,null);
 return entry;
}
async function frame(label){
 const scene=await inspect();valid(scene);
 const k='chain-'+name+'-'+label,view=await sample(k,true,155);
 a.equal(view.width,2160);a.equal(view.height,3840);a.equal(view.frame,155);
 const r={view,scene};shots[label]=r;write('view-'+label,r);
}
async function apply(label,mod=0,selected=null){
 const initial=await before(label,selected);await click('[data-page=library]');await until('DovePanelInfo().page==="library"');await idle();
 const b=await panel();a.ok(b.d.stack&&!b.d.beat&&!b.d.silk);a.equal(await js('DovePanelInfo().frames0'),12);
 await js('(()=>{const el=document.querySelector("[data-card=flash]");window.__doveChainClick=null;el.addEventListener("click",e=>{window.__doveChainClick={isTrusted:e.isTrusted,shift:e.shiftKey};},{once:true});return true;})()');
 await click('[data-card=flash]',mod);
 await until('DovePanelInfo().page==="adjust"&&DoveStudioState().bound&&DoveStudioState().bound.preset==="flash"&&'+stable,140000);
 const q=await after(label),hit=await js('window.__doveChainClick');write('hit-'+label,hit);
 a.ok(hit.isTrusted&&hit.shift===(mod===8));
 const target=q.state.layers.find(l=>l.id===q.ui.d.bound.targetId);a.equal(target.uid,q.ui.d.bound.uid);
 if(!mod){
  a.equal(q.state.layers.length,initial.layers.length+1);a.equal(target.slot,1);a.ok(!ids.has(target.id));
  a.deepEqual(q.state.layers.slice(1).map(l=>l.uid),initial.layers.map(l=>l.uid));
  const observed=target.input?.predecessor||null,expected=initial.layers[0]?.uid||null;
  if(observed!==expected)flags.push({type:'predecessor',label,observed,expected});
  ids.set(target.id,target.uid);
 }else{
  a.equal(q.state.layers.length,initial.layers.length);
  if(target.id!==selected)flags.push({type:'selected-replaced-wrong',label,expected:selected,actual:target.id});
  for(const old of initial.layers){
   const current=q.state.layers.find(l=>l.id===old.id);a.ok(current);a.equal(current.uid,ids.get(old.id));
   if(old.id!==selected&&JSON.stringify(old.params)!==JSON.stringify(current.params))flags.push({type:'other-params-changed',id:old.id,label});
  }
 }
 return target.id;
}
async function tune(label,owner,prop,n){
 const start=await before(label,owner);
 if(prop==='highlightSafe')await click('[data-flash=screen]');
 else await enter(val(prop),n);
 await until('DovePanelInfo().params.'+prop+'==='+n+'&&'+stable,60000);
 const q=await after(label);a.equal(q.state.layers.length,start.layers.length);a.equal(q.ui.d.bound.targetId,owner);
 for(const l of q.state.layers){a.equal(ids.get(l.id),l.uid);if(l.id===owner)a.equal(l.params[prop],n);else a.deepEqual(l.params,start.layers.find(z=>z.id===l.id).params);}
}
async function select(label,owner){
 const start=await before(label);a.ok(ids.has(owner));
 if(start.layers.some(x=>x.id===owner&&x.selected)){
   const ack=await probe('if(c.numLayers!=='+(47+ids.size)+'||p.activeItem.id!==2||p.renderQueue.rendering)throw Error("owner");for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(l.id==='+owner+')l.selected=false;}return {selected:c.selectedLayers.length};');
   write(label+'-clear',ack);a.equal(ack.selected,0);await focus();await until('!DoveStudioState().selection');await wait(300);await idle();
 }
 const state=await probe('var q=p.layerByID('+owner+'),mm=q&&g.DoveBridge.metadata(q);if(!q||q.containingComp.id!==2||!mm||mm.uid!=='+JSON.stringify(ids.get(owner))+'||p.renderQueue.rendering||c.numLayers!=='+(47+ids.size)+')throw Error("changed");for(i=1;i<=c.numLayers;i++){l=c.layer(i);l.selected=l.id==='+owner+';}return {picked:c.selectedLayers.length};');
 a.equal(state.picked,1);await focus();await until('DovePanelInfo().bound==='+owner,26000);const s=await after(label);a.equal(s.ui.d.bound.uid,ids.get(owner));a.equal(s.state.layers.find(q=>q.selected).id,owner);
}
async function remove(label,owner){
 const prev=await before(label,owner);a.ok(ids.has(owner));
 await wait(460);
 const prevAck=await js('(()=>{const b=document.querySelector("#removeBtn"),r=b.getBoundingClientRect();return [b.title,b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),DovePanelInfo().bound];})()');
 a.deepEqual(prevAck,['删除这个转场',true,owner]);
 await click('#removeBtn');
 a.equal(await js('document.getElementById("removeBtn").title'),'再点一次删除');
 await click('#removeBtn');await until('DovePanelInfo().bound!=='+owner+'&&'+stable,80000);
 const q=await after(label);a.equal(q.state.layers.length,prev.layers.length-1);a.ok(q.state.layers.every(l=>l.id!==owner));ids.delete(owner);
}
main(async()=>{
 if(cmd==='state'){console.log(JSON.stringify({s:await inspect(),p:await panel()}));return;}
 await idle();const first=await ready();a.equal(first.layers,47);a.deepEqual(first.instances,[]);a.equal(first.frame,155);a.equal(first.comp,2);
 const source=await signature();origin=await inspect();valid(origin);a.equal(origin.layers.length,0);
 a.ok(fs.statfsSync(cfg.proof).bavail*fs.statfsSync(cfg.proof).bsize>9.5*1024**3);
 fs.mkdirSync(p.dirname(root),{recursive:true});fs.mkdirSync(root);write('request',{id,name,origin,source,content:cfg.content,time:time()});
 await frame('root');
 const x=await apply('first');await tune('first-no-bloom',x,'bloom',0);await tune('first-42',x,'flash',42);await frame('first');
 const y=await apply('second');await tune('screen',y,'highlightSafe',1);await tune('second-55',y,'flash',55);await frame('second');
 await select('choose-first',x);await tune('first-17',x,'flash',17);await frame('change');
 const z=await apply('third');await tune('third-no-bloom',z,'bloom',0);await tune('third-27',z,'flash',27);
 await select('again-first',x);await tune('first-84',x,'flash',84);await frame('three');
 await apply('replace',8,x);await frame('result');
 const changed=await inspect(),beforeRemoval=changed.layers.map(v=>[v.id,v.uid,v.params.flash,v.params.bloom]);
 if(changed.layers.find(l=>l.id===z).params.flash!==27)flags.push({type:'third-clobbered',values:beforeRemoval});
 write('active',{x,y,z,changed,beforeRemoval,flags,shots});
 for(const [i,owner] of [z,y,x].entries()){await select('remove-select-'+i,owner);await remove('remove-'+i,owner);}
 await frame('empty');const last=await ready();a.equal(last.layers,47);a.equal(last.items,first.items);a.equal(await signature(),source);a.equal(shots.empty.view.sha,shots.root.view.sha);
 write('complete',{first,last,x,y,z,beforeRemoval,source,flags,shots,events:events.map(x=>x.label),time:time()});
 console.log(JSON.stringify({x,y,z,beforeRemoval,flags,items:last.items}));
 if(flags.length)process.exitCode=2;
});
