'use strict';
// Exercise a project that already contains the 71519ccc expressions. All
// pre-upgrade graph writers are read from the sealed, local archive. Loading
// another writer in our in-memory AE host never loads it in the user's AE.
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),A=require('node:assert/strict');
const {read,sha,out,dir}=require('./legacy-data.cjs');
const {init}=require('./motion-harness.cjs');
const archive=path.join(path.dirname(out),'ae501'),before='71519ccc',after='cef97d98';
const snapshots=[6,7].map(n=>JSON.parse(read(path.join(archive,'hot-'+n,'frozen.json'))));
const items=['motion_datamosh','pixel_sort_drip','gl-pixel-corrupt','gl-arcade-8bit'];
const writers=['js/heritage.js','jsx/heritage.jsx','jsx/stack.jsx'];
const hash=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fx='ADBE Effect Parade';
function source(key,pathName){
 const snap=snapshots[key].snap[pathName];
 const candidates=[path.join(archive,'hot-'+(7+key),'old',pathName),
  path.join(out,'旧版写入器-cef97d98',path.basename(pathName)+'.txt'),path.join(dir('RN'),pathName)];
 const f=candidates.find(file=>fs.existsSync(file)&&sha(file)===snap);
 A.ok(f,'找不到源快照 '+snap+' '+pathName);return read(f);
}
function load(h,version){
 for(const name of writers)vm.runInContext(source(version,name),h.context,{filename:name,timeout:1400});
 h.load('host.jsx');
}
function graph(l) {
 function walk(p){
  return [p.name,p.matchName,p.expression,p.value,p.numKeys,p.enabled,p.children.map(walk)];
 }
 return hash([l.id,l.inPoint,l.outPoint,l.adjustmentLayer,l.blendingMode,walk(l.property(fx)),walk(l.property('ADBE Transform Group'))]);
}
const good=r=>{A.equal(r.ok,true,r.error||r.code);return r.data;};
function single(type){
 const h=init();load(h,0);const baseline=h.c._layers.map(l=>l.id);
 function create(){
  const r=good(h.dispatch('stack',{atCti:true,fx:type,params:{},compId:h.c.id,frames:12,scope:'full'}));
  const l=h.c._layers.find(l=>l.id===r.targetId);A.ok(l);
  return l;
 }
 const l=create(),old=h.g.DoveStack.metadata(l),original=graph(l),count=l.property(fx).numProperties;
 const change=params=>h.dispatch('update',{compId:h.c.id,targetId:l.id,params});
 A.equal(old.heritageBackend,'channel');
 const plan=type.startsWith('gl-')?{blockTear:37,posterize:44}:{pixel_sort:48,time_stutter:64,slice_displace:87,block_corrupt:70};
 const restore=Object.fromEntries(Object.keys(plan).map(k=>[k,old.params[k]]));
 const previous=good(change(plan)),reference=graph(l);A.notEqual(reference,original);
 good(change(restore));A.equal(graph(l),original);
 load(h,1);A.equal(graph(l),original);
 const current=good(change(plan));A.equal(graph(l),reference);
 A.equal(current.targetId,previous.targetId);A.equal(h.g.DoveStack.metadata(l).uid,old.uid);
 for(const key in plan)A.equal(current.params[key],previous.params[key]);
 good(change(restore));A.equal(graph(l),original);
 A.equal(l.property(fx).numProperties,count);
 const dial=l.property(fx).children.find(p=>p.name==='德芙 · 随机种子').children[0];
 dial.expression='value + 2;';const held=graph(l);
 const refusal=change({signalSeed:678});A.equal(refusal.code,'CUSTOM_CURVE');A.equal(graph(l),held);
 good(change({amount:6}));A.equal(dial.expression,'value + 2;');
 good(h.dispatch('remove',{compId:h.c.id,targetId:l.id}));A.deepEqual(h.c._layers.map(l=>l.id),baseline);
 const fresh=create(),rev=h.g.DoveStack.metadata(fresh);
 A.equal(rev.heritageBackend,'channel/2');
 const later=fresh.property(fx).numProperties;
 good(h.dispatch('remove',{compId:h.c.id,targetId:fresh.id}));A.deepEqual(h.c._layers.map(l=>l.id),baseline);
 return {type,parameters:plan,oldBackend:old.heritageBackend,freshBackend:rev.heritageBackend,effects:[count,later],
  original,edited:reference,restored:true,protected:true,sameIdentityDuringUpdates:true,sourceLayersUnchanged:true};
}
function main(){
 A.deepEqual(snapshots.map(s=>s.content),[before,after]);
 const report={scope:'旧版写入器与新版修订的离线内存宿主对照，使用相同的模拟对象。无 AE 实机回执或渲染。',before,after,
  sources:snapshots.map(s=>Object.fromEntries(writers.map(k=>[k,s.snap[k]]))),rows:items.map(single)};
 const file=path.join(out,'叠加层升级-'+before+'-'+after+'.json'),data=JSON.stringify(report,null,2)+'\n';
 if(fs.existsSync(file)||process.argv.includes('--check'))A.equal(read(file),data,'已归档结果不同，请另存新版本');
 else fs.writeFileSync(file,data,{flag:'wx'});
 console.log(report.rows.map(x=>[x.type,x.effects,x.protected,x.restored]));
}
if(require.main===module)main();
module.exports={single,load,source};

