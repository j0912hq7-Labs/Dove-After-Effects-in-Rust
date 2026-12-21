'use strict';
// Only on the restored baseline. Reset settings left by an acknowledged case.
const C=require('./controls.cjs'),{fs,id,cfg,path,assert:a,js,click,until,main,ready,signature,probe}=C;
const expr=require('./audio-audit-gesture.cjs').panel;
const label=process.argv[3];
a.equal(id,'ae501');a.match(label,/^mu\d{2,3}$/);a.equal(process.env.DOVE_WRITE_LOCAL,'1');
const dir=path.join(cfg.proof,'audio-blind',cfg.content,label),hist=path.join(cfg.proof,'history',cfg.content);
const read=n=>JSON.parse(fs.readFileSync(n)),restore=read(path.join(hist,'branch-'+label+'-restored.json'));
const command=read(path.join(dir,'measurement.json'));a.equal(command.content,cfg.content);
a.equal(restore.after.base,cfg.fixture);a.equal(restore.after.dirty,false);a.equal(restore.after.active,2);
const save=(key,data)=>fs.writeFileSync(path.join(dir,'reset-'+key+'.json'),JSON.stringify({at:new Date(),data},null,2),{flag:'wx'});
main(async()=>{
 const r=await ready(),v=await js(expr);a.equal(r.frame,61);a.equal(r.layers,47);a.equal(r.items,85);
 a.equal(v.content,cfg.content);a.equal(v.comp,2);a.equal(v.project,restore.after.epoch);
 a(!v.cue&&!v.uncertain&&!v.locked&&!v.busy&&!v.editing&&!v.progress&&v.saved.frames===12&&!v.saved.auto);
 a.equal(v.offset,command.offset);a.equal(await signature(),restore.signed);
 const base=await probe('return {dirty:p.dirty,renders:p.renderQueue.numItems,active:p.activeItem.id};',{quiet:true});a.deepEqual(base,{dirty:false,renders:0,active:2});
 save('intent',v);
 if(v.page!=='library'){await click('[data-page="library"]');await until('DovePanelInfo().page==="library"');}
 if(v.offset!==0){a(v.beat);await click('#beatAuto');await until('Number(document.getElementById("beatOffset").value)===0&&!DoveStudioState().busy');}
 if(v.beat){await click('#beatSwitch');await until('!DoveStudioState().beat&&!DoveStudioState().busy');}
 const q=await js(expr);save('receipt',q);a.equal(q.project,v.project);a.equal(q.comp,2);a.equal(q.frame,61);
 a(q.page==='library'&&!q.beat&&!q.cue&&q.offset===0&&q.saved.offset===null);
 const stat=fs.statfsSync(cfg.output);let free=Math.floor(stat.bavail*stat.bsize/1048576);
 console.log('restored true',label,free,'MiB');a.ok(free>5400,'allow room for further captures');
});
