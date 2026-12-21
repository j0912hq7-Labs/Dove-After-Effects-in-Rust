'use strict';
// Re-take all reference frames on the installed build. A stale file or a
// missing acknowledgement is an inspection point, never a reason to retry.
const {fs,id,cfg,path,out,bigOutput,main,ready,sample,signature,assert:a}=require('./controls.cjs');
const C=require('node:crypto'),[content,zip,...rest]=process.argv.slice(3);
a.equal(rest.length,0);a.equal(id,'ae501');a.equal(cfg.content,content);
a.equal(process.env.DOVE_WRITE_LOCAL,'0');a.match(zip,/^[a-f0-9]{64}$/);a.equal(cfg.zip,zip);
a.equal(cfg.proof,path.resolve(__dirname,'../../../../3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust/ae501'));
const sha=f=>C.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const prior=path.join(cfg.proof,'images','71519ccc'),base=path.join(cfg.proof,'zip-'+content,'plates');
const old='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const record=(name,v)=>fs.writeFileSync(path.join(base,name+'.json'),JSON.stringify({...v,at:new Date()},null,2),{flag:'wx',flush:true});
async function state(){
 const r=await ready();a.equal(r.comp,2);a.equal(r.frame,61);a.equal(r.items,85);a.equal(r.layers,47);a.equal(r.instances.length,0);
 a.equal(sha(cfg.fixture),old);a.equal(await signature(),fs.readFileSync(path.join(out,'layer-signature.txt'),'utf8'));return r;
}
main(async()=>{
 const before=await state(),plates=[];fs.mkdirSync(base);
 record('start',{content,zip,before});
 for(let frame=54;frame<=67;frame++){
  const key='raw-'+frame,reference=sha(path.join(prior,key+'.png')),free=fs.statfsSync(bigOutput);
  a(free.bavail*free.bsize>30*1024**3);a(!fs.existsSync(path.join(bigOutput,key+'.png')));
  record(key+'-intent',{content,zip,key,frame,reference});
  const r=await sample(key,true,frame);
  const match=r.sha===reference;record(key+'-receipt',{r,match,reference});
  a.deepEqual([r.width,r.height,r.layers,r.frame],[2160,3840,47,frame]);a.deepEqual(r.was,[18,18]);
  plates.push({r,reference,match});
 }
 const after=await state();const matched=plates.filter(p=>p.match).length;
 record('summary',{content,zip,after,plates,matched});console.log({content,matched,frames:plates.length});a.equal(matched,14);
});