'use strict';
// Preserve a finished fixture branch, return to the designated scratch project.
// Both paths must be under DOVE_LAB/<session>. No write or close may be retried.
const {fs,id,cfg,path,out,js,probe,host,ensure,literal,until,focus,assert,signature,main,wait}=require('./controls.cjs');
const [key,comp,originalSha,from='save']=process.argv.slice(3);
const kind=process.argv[7],film=process.argv[8];
const tag=ensure(key),folder=path.join(cfg.proof,'history',cfg.content);
fs.mkdirSync(folder,{recursive:true});
const side=path.join(out,'owned-'+tag+'-'+cfg.content+'.aep'),base=cfg.fixture;
const save=(name,v)=>fs.writeFileSync(path.join(folder,'branch-'+tag+'-'+name+'.json'),JSON.stringify(v,null,2),{flag:'wx'});
const sha=f=>require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const win=file=>literal(file.replace(/\\/g,'/'));
assert.equal(path.resolve(out,'fixture.aep'),base);assert.equal(path.dirname(side),out);
assert(/^[a-f0-9]{64}$/.test(originalSha));assert(Number.isSafeInteger(+comp)&&+comp>0);
assert(!fs.lstatSync(out).isSymbolicLink()&&!fs.lstatSync(base).isSymbolicLink());
const panel=()=>js('({d:DoveStudioState(),active:DoveTransport.unsettled(),rust:DoveRust.details().pending})');
main(async()=>{
 // An idle selection read sometimes overlaps opening the journal. Wait
 // for its receipt before checking the owner. Never retry a save/open.
 await until('!DoveTransport.observationPending()&&!DoveRust.details().pending',3600);
 const state=await panel();
 assert(!state.d.busy&&!state.d.uncertain&&!state.d.editing&&!state.d.locked&&!state.active.length&&!state.rust);
 assert.equal(sha(base),originalSha);
 if(from==='save'){
   assert(!fs.existsSync(side));
   const before=await signature();
   const info=await probe('return {dirty:p.dirty,rendering:p.renderQueue.rendering,epoch:g.DoveRustHost.epoch(),items:p.numItems,active:p.activeItem.id,tag:p.activeItem.comment};');
   assert(info.dirty&&!info.rendering);assert.equal(info.active,+comp);
   assert.equal(state.d.compId,+comp);assert.equal(state.d.projectKey,info.epoch);
   let layers=47,guard='';
   if(kind==='interrupted-card'){
    assert.equal(+comp,2);assert.match(film,/^Dove_[A-Za-z0-9_]+$/);
    const [layer,value,epoch,items]=process.argv.slice(9);
    assert.equal(info.epoch,epoch);assert.equal(info.items,+items);
    assert.equal(state.d.bound.uid,film);
    assert.ok(Number.isSafeInteger(+layer)&&+layer>0&&Number.isFinite(+value));
    layers++;
    guard='var n=0,j,m,l;for(j=1;j<=c.numLayers;j++){l=c.layer(j);m=g.DoveBridge.metadata(l);if(m){n++;if(m.uid!=='+literal(film)+'||l.id!=='+Number(layer)+'||m.params.master!=='+Number(value)+')throw Error("changed selection");}}if(n!==1)throw Error("card count");';
   }else if(kind){
    assert.ok(['turn','night','ruler'].includes(kind));assert.match(film,/^[a-z][a-z0-9-]{1,19}$/);
    const folder=require('./film-home.cjs')(cfg,out,kind,film),load=k=>JSON.parse(fs.readFileSync(path.join(folder,k+'.json'))),req=load('request'),scene=load('scene');
    assert.equal(req.kind,kind);assert.equal(req.content,cfg.content);assert.equal(req.projectSha,originalSha);assert.equal(req.input,before);
    assert.equal(scene.id,+comp);assert.equal(scene.epoch,info.epoch);
    if(kind==='turn'){assert.equal(+comp,2);layers+=req.plan.settings.length;}
    else assert.equal(info.tag,'Dove Film Lab '+req.token);
    const keys=req.plan.settings.map(s=>load('card-'+s.frame).uid).sort();
    guard='var uu=[],j,v,y=p.activeItem;if(y.numLayers!=='+(scene.layers.length+keys.length)+'||y.comment!=='+literal(info.tag)+')throw Error("film changed");for(j=1;j<=y.numLayers;j++){v=g.DoveBridge.metadata(y.layer(j));if(v)uu.push(v.uid);}if(uu.sort().join("|")!=='+literal(keys.join('|'))+')throw Error("film scope");';
   }else if(+comp!==2)assert(info.tag.includes(id)&&info.tag.includes(cfg.content));
   save('intent',{at:Date.now(),before,info,base,side,originalSha});
   const res=await probe('var other=new File('+win(side)+');if(other.exists||!p.dirty||p.activeItem.id!=='+Number(comp)+'||c.numLayers!=='+layers+'||p.numItems!=='+info.items+'||g.DoveContent!=='+literal(cfg.content)+'||p.renderQueue.rendering||g.DoveRustHost.epoch()!=='+literal(info.epoch)+')throw Error("already saved or target changed");'+guard+'p.save(other);return {dirty:p.dirty,file:p.file.fsName,epoch:g.DoveRustHost.epoch()};');
   assert(!res.dirty&&res.file===side);save('receipt',{res,sha:sha(side),at:Date.now()});
 }
 assert(from==='save'||from==='open');assert.equal(sha(base),originalSha);
 const old=JSON.parse(fs.readFileSync(path.join(folder,'branch-'+tag+'-receipt.json')));
 assert.equal(sha(side),old.sha);
 save('openIntent',{at:Date.now(),side,sha:old.sha,base,originalSha});
 const result=await host('(function(){var p=app.project, active=new File('+win(side)+'),dest=new File('+win(base)+'),g=$.global.__DoveBuilds["com.local.dove.rust/3.4.0"];if(!dest.exists||!p||!p.file||p.file.fsName!==active.fsName||p.dirty||p.renderQueue.rendering||p.activeItem.id!=='+Number(comp)+'||g.DoveContent!=='+literal(cfg.content)+'||g.DoveRustHost.epoch()!=='+literal(old.res.epoch)+')return "unconfirmed branch";if(!p.close(CloseOptions.DO_NOT_SAVE_CHANGES))return "not closed";if(app.project.file||app.project.numItems||app.project.dirty)return "not blank";app.beginSuppressDialogs();try{p=app.open(dest);}finally{app.endSuppressDialogs(false);}if(!p||!p.file||p.file.fsName!==dest.fsName)return "wrong target";return "ready";})()');
 assert.equal(result,'ready');
 // AE may reactivate a different tab stored in the project, including a
 // negative-time precomposition. Restore our test viewer, never rewrite time.
 await probe('if(p.renderQueue.rendering||c.numLayers!==47||g.DoveContent!=='+literal(cfg.content)+')throw Error("wrong fixture");if(!p.activeItem||p.activeItem.id!==2){var vv=c.openInViewer();vv.setActive();}return {id:p.activeItem.id,frame:Math.round(c.time/fd)};');
 await focus();await until('DoveStudioState().compId===2&&!DoveStudioState().busy&&!DoveStudioState().bound',65000);
 const after=await probe('return {base:p.file.fsName,dirty:p.dirty,active:p.activeItem.id,items:p.numItems,layerCount:c.numLayers,epoch:g.DoveRustHost.epoch()};');
 assert.equal(after.active,2);assert.equal(after.layerCount,47);assert.equal(sha(base),originalSha);
 const signed=await signature();save('restored',{after,signed,sha:sha(base),at:Date.now()});console.log('restored',after);
});