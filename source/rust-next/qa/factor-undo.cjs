'use strict';
const {fs,id,cfg,path,out,js,probe,ensure,literal,until,focus,assert,signature,main,wait}=require('./controls.cjs');
const [tag,start,arg]=process.argv.slice(3);ensure(tag);assert(Number.isSafeInteger(+start)&&+start>2);
const key='Dove QA factor '+id+' '+cfg.content+' '+tag;
const root=path.join(cfg.proof,'factor',cfg.content,tag);fs.mkdirSync(root,{recursive:true});
const event=(name,data)=>fs.writeFileSync(path.join(root,name+'.json'),JSON.stringify({at:new Date().toISOString(),data},null,2),{flag:'wx'});
const panel=()=>js('({s:DoveStudioState(),left:DoveTransport.unsettled(),reads:DoveTransport.readPending()})');
const idle=()=>until('!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().locked&&!DoveStudioState().uncertain&&!DoveTransport.unsettled().length&&!DoveTransport.readPending()',24000);
main(async()=>{
 await idle();const s=await panel(),mainSha=await signature();
 const pre=await probe('var a=p.activeItem;return {file:p.file.fsName,id:a.id,tag:a.comment,render:p.renderQueue.rendering,epoch:g.DoveRustHost.epoch(),items:p.numItems};');
 if(arg==='status'){console.log(JSON.stringify(pre));return;}
 assert.equal(s.s.compId,+start);assert.equal(pre.id,+start);assert.equal(pre.file,cfg.fixture);assert.equal(pre.epoch,s.s.projectKey);assert(!pre.render);
 assert(pre.tag.includes(id+' '+cfg.content)&&pre.tag.startsWith('Dove Studio QA '));
 assert(!fs.readdirSync(root).length);event('intent',{mainSha,pre,key});
 const base='if(g.DoveContent!=='+literal(cfg.content)+'||g.DoveRustHost.epoch()!=='+literal(pre.epoch)+'||p.renderQueue.rendering||!p.activeItem)throw Error("trial changed");';
 const made=await probe(base+'if(p.activeItem.id!=='+pre.id+'||p.activeItem.comment!=='+literal(pre.tag)+')throw Error("starting composition changed");var z;app.beginUndoGroup("QA isolated factor");try{z=p.items.addComp('+literal(key)+',2160,3840,1,1,30);z.comment='+literal(key)+';z.resolutionFactor=[18,18];z.bgColor=[0.3,0.6,0.9];z.openInViewer().setActive();}finally{app.endUndoGroup();}return {id:z.id,name:z.name,tag:z.comment,size:z.resolutionFactor};');
 event('created',made);assert.equal(made.tag,key);assert.deepEqual(made.size,[18,18]);await focus();await until('DoveStudioState().compId==='+made.id,28000);
 const guard=base+'var z=p.activeItem;if(z.id!=='+made.id+'||z.comment!=='+literal(key)+'||z.numLayers!==0)throw Error("wrong probe composition");';
 const read=async()=>probe(guard+'return {id:z.id,name:z.name,tag:z.comment,size:z.resolutionFactor,dirty:p.dirty,time:z.time};');
 event('edit-intent',{key});const name=key+' renamed';
 await probe(guard+'app.beginUndoGroup("QA name");try{z.name='+literal(name)+';}finally{app.endUndoGroup();}return {id:z.id};');
 const edit=await read();event('edit',edit);assert.equal(edit.name,name);
 for(const n of [16,4,1]){
   const png=path.join(root,'factor-'+n+'.png');assert(!fs.existsSync(png));event('intent-'+n,{n,png});
   const value=await probe(guard+'var f=new File('+literal(png.replace(/\\/g,'/'))+'),v=z.resolutionFactor.slice(0);if(f.exists||v[0]!==18||v[1]!==18||z.name!=='+literal(name)+')throw Error("resolution or target changed");try{z.resolutionFactor=['+n+','+n+'];z.saveFrameToPng(0,f);}finally{z.resolutionFactor=v;}return {name:z.name,factor:z.resolutionFactor};');
   assert.deepEqual(value.factor,[18,18]);
   const limit=Date.now()+35000;let b;
   do {try{b=fs.readFileSync(png);}catch{}if(b&&b.length>32&&b.toString('hex',b.length-8)==='49454e44ae426082')break;await wait(50);}while(Date.now()<limit);
   assert(b&&b.toString('hex',b.length-8)==='49454e44ae426082');
   const dims=[b.readUInt32BE(16),b.readUInt32BE(20)];assert.deepEqual(dims,[2160/n,3840/n]);event('read-'+n,{value,dims});
 }
 const invoke=async(cmd,want)=>{
   await idle();const current=await read();assert.equal(current.name,want);assert.deepEqual(current.size,[18,18]);
   event('command-'+cmd,{cmd,want});
   await probe(guard+'if(z.name!=='+literal(want)+')throw Error("name changed");z.openInViewer().setActive();app.executeCommand('+cmd+');return {done:true};');
   await wait(300);const r=await read();event('result-'+cmd,r);return r;
 };
 const undo=await invoke(16,name);assert.equal(undo.name,key,'changing preview factor added an undo point');
 const redo=await invoke(2035,key);assert.equal(redo.name,name);assert.deepEqual(redo.size,[18,18]);
 assert.equal(mainSha,await signature());console.log('restored',JSON.stringify(redo));
});