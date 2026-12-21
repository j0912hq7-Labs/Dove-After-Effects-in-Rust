'use strict';
// Read only. Booting a recovered fixture and observing a new panel binding
// are distinct events. No focus dispatch, reload or replay on timeout.
const {id,cfg,main,ready,probe,assert:a,until,js,signature,fs,path}=require('./controls.cjs');
a.equal(id,'ae501');a.equal(process.argv[3],cfg.content);
main(async()=>{
 const x=await ready();a.equal(x.layers,47);a.equal(x.items,85);a.equal(x.instances.length,0);
 const sig=fs.readFileSync(path.join(cfg.output,'layer-signature.txt'),'utf8');a.equal(await signature(),sig);
 const before=await probe('return {epoch:g.DoveRustHost.epoch(),id:p.activeItem.id,dirty:p.dirty,renders:p.renderQueue.numItems,time:c.time};',{quiet:true});
 a.equal(before.dirty,false);a.equal(before.renders,0);a.equal(before.id,2);
 await until('(()=>{const s=DoveStudioState();return s.compId===2&&s.projectKey==='+JSON.stringify(before.epoch)+'&&s.frame==='+x.frame+'&&!s.busy&&!s.locked&&!s.bound&&!s.uncertain&&!s.editing&&!DoveTransport.observationPending()&&!DoveTransport.unsettled().length&&!DoveRust.details().pending;})()',25000);
 const after=await probe('return {epoch:g.DoveRustHost.epoch(),id:p.activeItem.id,dirty:p.dirty,renders:p.renderQueue.numItems,time:c.time};',{quiet:true});
 a.deepEqual(after,before);a.equal((await js('DoveRust.details()')).content,cfg.content);
 console.log('confirmed',before.epoch,before.id,x.layers,x.frame);
});
