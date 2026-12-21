'use strict';
// This verifies the warning and cancellation only. It never presses "confirm".
const {fs,path:p,id,cfg,main,js,probe,ready,signature,until,click,shot,assert:a,ensure}=require('./controls.cjs');
const mark=ensure(process.argv[3]),dest=p.join(cfg.proof,'history',cfg.content);
fs.mkdirSync(dest,{recursive:true});
const tag='mem-'+mark+'-'+cfg.content;
const store=(key,data)=>fs.writeFileSync(p.join(dest,tag+'-'+key+'.json'),JSON.stringify(data,null,1),{flag:'wx'});
const all='DoveRust.details().timings.filter(t=>t.action==="purge")';
const observe=()=>probe('var i=g.DoveCEP21;return {host:String(app.version),image:String(PurgeTarget.IMAGE_CACHES),ram:String(PurgeTarget.ALL_MEMORY_CACHES),all:String(PurgeTarget.ALL_CACHES),known:i.mutations.purge,read:!!i.reads.purge,key:g.DoveRustHost.epoch(),dirty:p.dirty};');
const shown='document.getElementById("cancelMemory").parentElement';
main(async()=>{
 const x=await ready();a.equal(x.instances.length,0);a.equal(x.layers,47);const sig=await signature(),native=await observe();
 const initial=await js(all);a.equal(native.read,false);a.equal(native.known,1);a.notEqual(native.ram,native.all);
 a.equal(await js('DoveRust.details().content'),cfg.content);
 store('input',{at:Date.now(),native,x,initial,sig});
 await click('[data-page="settings"]');await until('DovePanelInfo().page==="settings"');
 await click('#purgeMemory');await until('!'+shown+'.hidden && document.activeElement.id==="cancelMemory"');
 const text=await js(shown+'.textContent');a.match(text,/撤销记录/);a.match(text,/磁盘缓存/);
 await shot(tag);await click('#cancelMemory');await until(shown+'.hidden && !document.getElementById("purgeMemory").disabled');
 await click('#purgeMemory');await until('!'+shown+'.hidden');
 await click('[data-page="library"]');await until('DovePanelInfo().page==="library" && '+shown+'.hidden');
 await click('[data-page="settings"]');await until('DovePanelInfo().page==="settings" && '+shown+'.hidden');
 const previous=await js('DoveRust.details().pid');await click('#releaseVision');
 const toast=await js('document.getElementById("toast").textContent');a.match(toast,/释放空闲/);
 await click('[data-page="library"]');await until('DovePanelInfo().page==="library"');
 const ensured=await observe(),after=await js(all);a.deepEqual(ensured,native);a.deepEqual(after,initial);
 a.equal(await js('DoveRust.details().pid'),previous);a.equal(await signature(),sig);
 const reply={at:Date.now(),text,toast,after,ensured};store('pass',reply);console.log(reply);
});