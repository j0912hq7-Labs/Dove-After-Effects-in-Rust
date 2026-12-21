'use strict';
// Use AE's own activation command once in a verified laboratory session.
// No key events, project edit, save or preference change.
const {id,cfg,fs,path,out,literal,main,host,ready,assert:a}=require('./controls.cjs');
const [key,epoch,version]=process.argv.slice(3);
a.equal(id,'ae501');a.match(key,/^[a-z0-9-]+$/);a.match(epoch,/^[a-z0-9]+\.[0-9]+$/);
a.equal(version,cfg.content);a.equal(cfg.fixture,path.join(out,'fixture.aep'));
const f=path.join(cfg.proof,'history',version,'focus-'+key);
function record(s,q){fs.writeFileSync(f+'-'+s+'.json',JSON.stringify(q),{flag:'wx'});}
main(async()=>{
 const v=await ready();a.equal(v.frame,61);a.equal(v.layers,47);a.equal(v.items,85);a.ok(!v.instances.length);
 const body='(function(){var p=app.project,g=$.global.__DoveBuilds["com.local.dove.rust/3.4.0"];'+
 'if(!g||g.DoveContent!=='+literal(version)+'||g.DoveRustHost.epoch()!=='+literal(epoch)+
 '||!p||p.dirty||!p.file||p.file.fsName!==new File('+literal(cfg.fixture.replace(/\\/g,'/'))+').fsName||!p.activeItem||p.activeItem.id!==2||p.numItems!==85||p.renderQueue.rendering)return "stop";'+
 'app.activate();return "activated";})()';
 record('intent',{epoch,version,v,at:Date.now()});
 const raw=await host(body);record('reply',{raw,at:Date.now()});a.equal(raw,'activated');console.log(raw);
});
