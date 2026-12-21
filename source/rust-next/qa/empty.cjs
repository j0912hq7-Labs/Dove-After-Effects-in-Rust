'use strict';
const {js,probe,ready,signature,ensure,assert,literal,fs,path,cfg,main}=require('./controls.cjs');
const digest=f=>require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const tag=ensure(process.argv[3]),dst=path.join(cfg.proof,'history',cfg.content);
fs.mkdirSync(dst,{recursive:true});
const base=path.join(dst,'empty-'+tag);
const current=()=>js('({d:DoveStudioState(),active:DoveTransport.unsettled(),rust:DoveRust.details().pending})');
const clear=s=>{assert(!s.d.busy&&!s.d.uncertain&&!s.d.editing&&!s.d.locked&&!s.d.bound&&!s.active.length&&!s.rust)};
main(async()=>{
 const state=await current();clear(state);
 const before=await ready();assert.equal(before.layers,47);assert.equal(before.instances.length,0);
 assert.equal(path.basename(cfg.fixture),'fixture.aep');assert.equal(path.dirname(cfg.fixture),cfg.output);
 assert(!fs.lstatSync(cfg.fixture).isSymbolicLink());
 const source=await signature(),old=digest(cfg.fixture);
 const info=await probe('return {file:p.file.fsName,dirty:p.dirty,rendering:p.renderQueue.rendering,root:g.DoveRustHost.epoch(),count:p.numItems};');
 assert(!info.rendering);assert.equal(info.file,cfg.fixture);
 assert.equal(state.d.projectKey,info.root);
 if(info.dirty){
  const guard='if(!p.activeItem||p.activeItem.id!==2||c.numLayers!==47||p.numItems!=='+info.count+'||g.DoveContent!=='+literal(cfg.content)+'||g.DoveRustHost.epoch()!=='+literal(info.root)+'||p.renderQueue.rendering||!p.dirty)throw Error("work copy changed");';
  fs.writeFileSync(base+'.intent.json',JSON.stringify({at:Date.now(),old,before,source,info}),{flag:'wx'});
  const data=await probe(guard+'p.save(); return {dirty:p.dirty,at:p.file.fsName,frame:Math.round(c.time/fd)};');
  assert(!data.dirty);assert.equal(data.at,cfg.fixture);assert.equal(data.frame,before.frame);
  fs.writeFileSync(base+'.receipt.json',JSON.stringify(data),{flag:'wx'});
 }
 const sha=digest(cfg.fixture);fs.copyFileSync(cfg.fixture,base+'.aep',fs.constants.COPYFILE_EXCL);assert.equal(digest(base+'.aep'),sha);
 fs.writeFileSync(base+'.json',JSON.stringify({at:Date.now(),old,sha,before,source,info}),{flag:'wx'});
 console.log('base',tag,sha,before.frame,info.count);
});