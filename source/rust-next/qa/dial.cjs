'use strict';
const {fs,id,cfg,path,out,call,js,log,wait,ensure,shot,info,status,probe,fixture,main,val,assert,click,enter,until,focus,signature,sample,journal,ready,details,literal,bigOutput}=require('./controls.cjs');
const [card,mark='scan',field='master',values='101',frame='61']=process.argv.slice(3);
const file=path.join(cfg.proof,'history',cfg.content,ensure(mark)+'-'+ensure(card)+'-'+ensure(field)+'.json');
fs.mkdirSync(path.dirname(file),{recursive:true});
const order=values==='101'?[...Array.from({length:101},(_,i)=>i),1,99,5,15,50,83,0,3,6,0,3,25,100]:values.split(',').map(Number);
assert(order.length&&order.every(Number.isFinite));
const rec={id,content:cfg.content,card,field,order,entries:[],start:new Date().toISOString()};
const write=()=>fs.writeFileSync(file,JSON.stringify(rec,null,1));
const stable=()=>until('!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().uncertain&&!DovePanelInfo().progress',50000);
const tick=()=>js('DoveRust.details().timings.filter(e=>e.action==="update").slice(-1)[0]');
main(async()=>{
 assert(!fs.existsSync(file),'read checkpoint first');
 const b=await ready();await stable();const init=await details();rec.before=init;
 assert.equal(b.instances.length,1);assert.equal(init.live.preset,card);assert.equal(init.frame,+frame);
 assert.equal(init.live.id,await js(info+'.bound'));assert.equal(init.live.params[field],await js(info+'.params.'+field));
 rec.sources=await signature();fs.writeFileSync(file,JSON.stringify(rec),{flag:'wx'});
 try {
  await click('[data-page="adjust"]');await stable();
  const start=performance.now(),seen=new Map(),counts=new Map();let last=init.live.params[field];
  for(const [index,n] of order.entries()){
   const idx=counts.get(n)||0;
   const name=mark+'-'+card+'-'+field+'-'+String(n).replace('.','p')+(idx?'-repeat'+idx:'');
   assert(!fs.existsSync(path.join(bigOutput,name+'-'+frame+'.png')));
   const prev=await tick(),t=performance.now();rec.issuing={index,n,name};write();
   if(n!==last){
    await enter(val(field),n);
    await until(info+'.params.'+field+'==='+Number(n)+'&&!DoveStudioState().busy',40000);await stable();
   }
   const done=performance.now();const receipt=await tick();
   const evidence=await details();assert.equal(evidence.live.uid,init.live.uid);assert.equal(evidence.live.id,init.live.id);assert.equal(evidence.frame,+frame);assert.equal(evidence.live.params[field],n);
   if(last!==n){assert.ok(receipt);assert.equal(receipt.code,'');assert.notEqual(receipt.id,prev&&prev.id);assert.equal(receipt.uid,init.live.uid);}
   const verified=performance.now(),r=await sample(name+'-'+frame,true,+frame);
   assert.deepEqual([r.width,r.height,r.frame],[2160,3840,+frame]);
   const same=idx?r.sha===seen.get(n):null;if(!idx)seen.set(n,r.sha);counts.set(n,idx+1);
   rec.entries.push({index,n,idx,same,receipt:n!==last?receipt:null,settledMs:done-t,verifiedMs:verified-t,totalMs:performance.now()-t,image:r});
   delete rec.issuing;last=n;write();if(index%10===0)console.log(card,index,n,r.ms,same);
  }
  rec.after=await details();rec.totalMs=performance.now()-start;rec.endSources=await signature();
  rec.bad=rec.entries.filter(x=>x.same===false).map(x=>x.index);rec.done=seen.size;
  rec.end=new Date().toISOString();write();console.log('done',card,rec.entries.length,rec.done,rec.bad,Math.round(rec.totalMs));assert.equal(rec.bad.length,0);
 }catch(e){rec.error=e.message;write();throw e;}
});