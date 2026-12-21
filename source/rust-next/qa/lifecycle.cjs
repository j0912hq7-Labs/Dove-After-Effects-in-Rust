
'use strict';
const {fs,id,cfg,path,out,js,log,wait,ensure,shot,info,status,probe,fixture,main,val,assert,click,enter,until,focus,signature,sample,journal,ready,details,literal,bigOutput}=require('./controls.cjs');
const [op,key,expected,after,frameArg]=process.argv.slice(3);
const batch=path.join(cfg.proof,'history',cfg.content);
const seen=path.join(batch,ensure(key)+'-'+ensure(op)+'.json');
const sha=f=>require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const time=()=>new Date().toISOString();
const state=()=>js('({panel:DoveStudioState(),info:DovePanelInfo(),rust:(()=>{var d=DoveRust.details();return Object.assign({},d,{timings:d.timings.slice(-9)})})()})');
const stable=async()=>{await until('DovePanelInfo().connected&&!DoveStudioState().busy&&!DoveStudioState().uncertain&&!DoveStudioState().locked&&!DoveStudioState().editing',18000);};
const sampleMap={bright:[59,60,61],flash:[153,155,157],pip:[59,61,62],timeslice:[59,61,63],slices:[59,61,63]};
const savePath=path.join(batch,key+'.aep');
fs.mkdirSync(batch,{recursive:true});
let data={op,key,id,content:cfg.content,start:time()};
function record(stage,value){data[stage]=value;fs.writeFileSync(seen,JSON.stringify(data,null,2));}
async function readMeta(){
 const x=await probe('var q=[];for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(g.DoveBridge.isBridge(l)||g.DoveStack.isFx(l)){m=g.DoveBridge.metadata(l)||g.DoveStack.metadata(l);q.push({id:l.id,uid:m.uid,preset:m.preset,fx:m.fx||m.type,active:l.enabled,params:m.params,window:m.window,output:m.assets&&m.assets.output});}}return {instances:q,project:g.DoveRustHost.epoch(),dirty:p.dirty,queued:p.renderQueue.rendering,frame:Math.round(c.time/fd)};',{quiet:true});
 assert(!x.queued);return x;
}
async function frames(label){
 let f=frameArg?frameArg.split(',').map(Number):sampleMap[key]||[data.before.frame];
 const values=[];for(const t of f){assert(Number.isInteger(t)&&t>=0&&t<=1015);const r=await sample(key+'-'+label+'-'+t,true,t);assert.deepEqual([r.width,r.height],[2160,3840]);values.push(r);record('samples',values);}
 return values;
}
main(async()=>{
 assert.match(id,/^ae5\d\d$/);
 assert.equal(path.resolve(cfg.fixture),path.join(out,'fixture.aep'));assert(!fs.lstatSync(cfg.fixture).isSymbolicLink());
 await stable();const b=await ready(),st=await state(),meta=await readMeta();
 assert(st.rust.alive&&st.rust.content===cfg.content);assert.equal(st.panel.frame,b.frame);
 assert.equal(st.panel.compId,b.comp);assert.equal(b.ae,'27.0x78');assert.equal(b.layers,47+b.instances.length);
 assert.equal(b.instances.length,meta.instances.length);
 fs.writeFileSync(seen,JSON.stringify(data),{flag:'wx'});
 record('before',b);record('meta',meta);record('panel',st);
 const i=b.instances.find(x=>x.id===st.info.bound);
 if(!i)throw Error('not bound');
 const m=meta.instances.find(x=>x.id===i.id);assert.equal(m.uid,i.uid);
 const guard='if(!p.activeItem||p.activeItem.id!==2||c.numLayers!=='+b.layers+'||p.renderQueue.rendering||Math.round(c.time/fd)!=='+b.frame+'||g.DoveContent!=='+literal(cfg.content)+'||app.version!=="27.0x78")throw Error("stale instance");var held=null;for(i=1;i<=c.numLayers;i++){if(c.layer(i).id==='+i.id+')held=c.layer(i);}if(!held||(!g.DoveBridge.isBridge(held)&&!g.DoveStack.isFx(held))||(g.DoveBridge.metadata(held)||g.DoveStack.metadata(held)).uid!=='+literal(i.uid)+')throw Error("uid changed");';
 try{
  if(op==='undo'||op==='redo'){
   const cmd=op==='undo'?16:2035,k=(frameArg||'master');
   assert.equal(m.params[k],Number(expected));assert.equal(st.info.params[k],Number(expected));
   record('issuedAt',time());
   const r=await probe(guard+'var u=app.findMenuCommandId(String.fromCharCode(26080,27861,25764,28040)),r=app.findMenuCommandId(String.fromCharCode(26080,27861,37325,20570));if((u&&u!==16)||(r&&r!==2035))throw Error("commands");var v=c.openInViewer();v.setActive();app.executeCommand('+cmd+');return {u:u,r:r,cmd:'+cmd+'};');
   record('command',r);assert.equal(r.cmd,cmd);await wait(240);const a=await readMeta();record('after',a);
   assert.equal(a.instances.find(e=>e.uid===i.uid).params[k],Number(after));
   await focus();await until(info+'.bound==='+i.id+'&&'+info+'.params.'+ensure(k)+'==='+Number(after)+'&&!DoveStudioState().busy',10500);
   assert.equal((await state()).panel.bound.uid,i.uid);
  }else if(op==='save'){
   assert.equal(m.preset,expected);assert.equal(m.params.master,+after);assert.equal(b.instances.length,1);
   assert(!fs.existsSync(savePath));record('prior',sha(cfg.fixture));
   await frames('save');
   const h=await readMeta();assert.deepEqual(h.instances,meta.instances);
   assert.equal(sha(cfg.fixture),data.prior);
   const start=Date.now();record('issuedAt',time());
   const r=await probe(guard+'p.save(file);if(!p.file||p.file.fsName!==file.fsName||p.dirty) throw Error("save not confirmed");return {file:p.file.fsName,dirty:p.dirty,uid:g.DoveBridge.metadata(held).uid};');
   record('host',{r,ms:Date.now()-start});assert.equal(r.uid,i.uid);
   fs.copyFileSync(cfg.fixture,savePath,fs.constants.COPYFILE_EXCL);assert.equal(sha(cfg.fixture),sha(savePath));record('sha',sha(savePath));
  }else if(op==='open'){
   const saved=JSON.parse(fs.readFileSync(path.join(batch,key+'-save.json')));
   assert(saved.pass&&saved.sha===sha(savePath)&&saved.sha===sha(cfg.fixture));assert(!meta.dirty);
   assert.deepEqual(meta.instances,saved.meta.instances);
   const start=Date.now();record('issuedAt',time());
   const r=await probe(guard+'if(p.dirty||!p.close(CloseOptions.DO_NOT_SAVE_CHANGES))throw Error("cannot close");if(!app.project||app.project.file||app.project.numItems||app.project.dirty)throw Error("not blank");app.beginSuppressDialogs();try{p=app.open(file);}finally{app.endSuppressDialogs(false);}if(!p.file||p.file.fsName!==file.fsName)throw Error("wrong fixture");c=p.itemByID(2);if(!c||c.numLayers!=='+b.layers+')throw Error("incorrect layers");c.openInViewer();c.time='+b.frame+'*c.frameDuration;held=null;for(i=1;i<=c.numLayers;i++){l=c.layer(i);l.selected=l.id==='+i.id+';if(l.selected)held=l;}if(!held)throw Error("missing reopened instance");m=g.DoveBridge.metadata(held);return {uid:m.uid,preset:m.preset,key:g.DoveRustHost.epoch(),frame:Math.round(c.time/c.frameDuration)};');
   record('host',{r,ms:Date.now()-start});assert.equal(r.uid,i.uid);assert.notEqual(r.key,meta.project);
   await focus();await until('DoveStudioState().projectKey==='+JSON.stringify(r.key)+'&&DoveStudioState().bound&&DoveStudioState().bound.uid==='+JSON.stringify(i.uid),19000);
   await stable();const a=await readMeta();record('after',a);assert.deepEqual(a.instances,meta.instances);
   const seq=await frames('open');record('same',seq.map((e,j)=>e.sha===saved.samples[j].sha));assert(data.same.every(Boolean));
  }else if(op==='remove'){
   const expectCount=Number(after);
   if(expected)assert.equal(m.preset||m.fx,expected);assert.equal(b.instances.length,expectCount+1);
   await click('[data-page="adjust"]');await until(info+'.page==="adjust"');await wait(160);assert.equal(await js(info+'.bound'),i.id);
   record('issuedAt',time());await click('#removeBtn');
   const confirm=await js('({text:document.querySelector("#removeBtn").title,live:DovePanelInfo().bound})');
   record('confirm',confirm);assert.equal(confirm.live,i.id);
   await click('#removeBtn');await until(info+'.bound!=='+i.id+'&&!DoveStudioState().busy',48000);
   const a=await ready();record('after',a);assert.equal(a.instances.length,expectCount);assert(!a.instances.some(q=>q.uid===i.uid));
   if(!expectCount){assert.equal(a.layers,47);await signature();}
  }else throw Error('unsupported operation');
  record('end',await state());record('pass',true);
  console.log(key,op,'ok',data.host?.ms||'',data.same||'',data.after?.instances?.length);
 }catch(e){record('failure',e.stack);throw e;}
});
