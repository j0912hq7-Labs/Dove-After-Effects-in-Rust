'use strict';
const {fs,id,cfg,path,out,js,log,wait,ensure,shot,info,status,probe,fixture,main,val,assert,click,enter,until,focus,signature,sample,journal,ready,details,literal,bigOutput}=require('./controls.cjs');
const [tag,field='flash',speed='normal']=process.argv.slice(3);
const stable=()=>until('!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().uncertain&&!DovePanelInfo().progress',30000);
const panel=()=>js('({d:DoveStudioState(),f:DovePanelInfo().params.'+ensure(field)+',last:DoveRust.details().timings.filter(x=>x.action==="update").map(x=>x.id)})');
const file=path.join(cfg.proof,'history',cfg.content,'gestures-'+ensure(tag)+'.json');
fs.mkdirSync(path.dirname(file),{recursive:true});
const r={tag,field,speed,steps:[],id,content:cfg.content,start:new Date().toISOString()};const save=()=>fs.writeFileSync(file,JSON.stringify(r,null,2));
main(async()=>{
 await stable();const b=await ready();assert.equal(b.instances.length,1);
 const init=await details();r.before=init;assert.equal(init.live.preset,'flash');assert.equal(init.frame,155);
 const v=init.live.params[field],values=[v,27,84,55,26,5,3,6,0,3,7,21,91,11,45,29,41,80,9,67,v];assert(values.every((x,i)=>x!==values[i-1]));
 const k=init.live.id;
 assert.equal(k,await js(info+'.bound'));
 assert(!fs.existsSync(file));fs.writeFileSync(file,JSON.stringify(r),{flag:'wx'});
 const initial=await panel();
 const verify=async(want,strict)=>{
  const check=await details();assert.equal(check.live.uid,init.live.uid);assert.equal(check.frame,155);
  if(strict)assert.equal(check.live.params[field],want);
  return check.live.params[field];
 };
 try{
  await click('[data-page="adjust"]');await stable();
  const startRun=performance.now();for(const [j,n]of values.entries()){
   if(!j)continue;
   const start=performance.now();await enter(val(field),n);
   if(speed==='normal'){await stable();await until(info+'.params.'+field+'==='+n);await verify(n,true);}
   r.steps.push({action:'set',n,ms:+(performance.now()-start).toFixed(3),at:performance.now()-startRun});if(speed==='normal')save();
  }
  r.burstMs=performance.now()-startRun;save();await wait(100);await stable();r.sent=(await panel()).last.filter(x=>!initial.last.includes(x));r.endValue=await verify(v,true);save();
  assert.equal(r.sent.length,20);
  const guard='if(!p.activeItem||p.activeItem.id!==2||c.numLayers!==48||p.renderQueue.rendering||app.version!=="27.0x78"||g.DoveContent!=='+literal(cfg.content)+'||Math.round(c.time/fd)!==155)throw Error("wrong fixture");var h=null;for(i=1;i<=c.numLayers;i++){if(c.layer(i).id==='+k+')h=c.layer(i);}if(!h||g.DoveBridge.metadata(h).uid!=='+literal(init.live.uid)+')throw Error("stale target");var v=c.openInViewer();v.setActive();';
  for(const [action,cmd,list] of [['undo',16,values.slice(0,-1).reverse()],['redo',2035,values.slice(1)]]){
   for(const n of list){
    const start=performance.now();r.issuing={action,cmd,n};save();
    await probe(guard+'app.executeCommand('+cmd+');return {cmd:'+cmd+'};');
    const actual=await verify(n,false);
    r.steps.push({action,n,actual,ms:+(performance.now()-start).toFixed(3)});
    delete r.issuing;save();assert.equal(actual,n);
   }
   await focus();await until(info+'.params.'+field+'==='+v+'&&!DoveStudioState().busy');
  }
  await stable();r.end=await details();assert.deepEqual(r.end,init);r.pass=true;save();
  console.log('inputMs',r.burstMs,'gestures',r.sent.length,'undo/redo',r.steps.length-20,'ok');
 }catch(e){r.error=e.stack;save();console.error('confirmed',r.sent?.length,'last',r.steps.at(-1));throw e;}
});