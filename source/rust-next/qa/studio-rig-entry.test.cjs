'use strict';
// Exercise only the CLI assembly. The connection entry point is replaced before
// any driver can call it. There is no real project, filesystem mutation or CEP.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),a=require('node:assert/strict');
const read=file=>fs.readFileSync(path.resolve(__dirname,file),'utf8');
const envModules=new Set(['./native-lib.cjs','./controls.cjs','./studio-cam-bench.cjs','./studio-cam-native.cjs']);
const localModules=new Set(['./studio-assets.cjs','./studio-fixture.cjs','./studio-ledger.cjs','./studio-cam-graph.cjs',
 '../Dove/js/cam-math.js','../Dove/js/png.js','node:assert/strict','node:path','node:url','node:crypto']);
const groups={
 'studio-cam-native':{plain:17,once:1,depth:1,depthonly:1,dollyZoom:1,handheld:1},
 'studio-motion-native':{handheld:1,push:1,history:1},
 'studio-roto-native':{cards:4,pick:1,history:1,'roto-2':1}
};
function trial(entry,args){
 const filename='./'+entry+'.cjs',root=path.resolve(__dirname,'memory-only'),out=path.join(root,'ae501');
 const proc={argv:['node',filename,'ae501',...args],env:{DOVE_LAB:root,DOVE_WRITE_LOCAL:'1'}};
 const stage={run:'ae501',output:out,content:'aabbccdd',proof:path.join(root,'official')};
 const dirs=[],cache=new Map(),seen=[],calls=[],attempts=[];
 let options=null;
 const fakeFs={readFileSync(name){a.equal(name,path.join(out,'cep-stage.json'));return JSON.stringify(stage);},
  mkdirSync(name,opt){a.equal(opt.recursive,true);a(path.relative(out,name).startsWith('pending'));dirs.push(name);}};
 function load(k,root=false){
  if(k==='node:fs')return fakeFs;
  if(localModules.has(k))return require(k);
  if(/^\.\/legacy-(?:plan|proof|run|keyframes-run|chart-host)\.cjs$/.test(k)){
   if(k==='./legacy-plan.cjs')return {fs:fakeFs,A:a,path};return {};
  }
  if(/^\.\/studio-rig-(?:latency|copy-host|read-host|read)\.cjs$/.test(k)&&!root)return {};
  if(cache.has(k))return cache.get(k);
  a(root||envModules.has(k),'unapproved import '+k);
  const mod={exports:{}},requireHere=id=>load(id);
  requireHere.main=root?mod:null;
  const blocked=()=>{attempts.push('transport');throw Error('no external transport allowed');};
  const sandbox=vm.createContext({require:requireHere,module:mod,process:proc,fetch:blocked,WebSocket:blocked});
  vm.runInContext(read(k),sandbox,{filename:k,timeout:1300});
  const e=mod.exports;seen.push(k);
  if(k==='./native-lib.cjs'){
   a.equal(typeof e.main,'function');
   e.main=cb=>{a.equal(typeof cb,'function');calls.push(k);};
  }else if(k==='./studio-cam-bench.cjs'){
   const launch=e.launch;e.launch=(o,fn)=>{a.equal(typeof fn,'function');options=o;launch(o,fn);};
  }
  cache.set(k,e);return e;
 }
 load(filename,true);
 a.deepEqual(attempts,[]);a.equal(calls.length,1);
 const h=cache.get('./controls.cjs'),n=cache.get('./native-lib.cjs');
 a(h&&n&&h!==n,'driver must expose both the transport and the higher-level helpers');
 a.equal(h.cfg.proof,path.join(out,'pending'));a.equal(dirs.length,2);
 for(const key of ['id','out','cfg'])a.equal(h[key],n[key]);
 for(const key of ['js','call','log','wait','probe','host','main','click','enter','focus','until','signature'])a.equal(typeof h[key],'function',key);
 a(!n.until&&h.until,'switching to native-only would drop until');
 return {options,seen};
}
for(const [driver,cases]of Object.entries(groups))test(driver+' routes select the real controls export set before connection',()=>{
 for(const [group,count]of Object.entries(cases)){
  const x=trial(driver,['run','bench01',group]),o=x.options;
  a.equal(o.cards.length,count);
  a.equal(o.op,'run');a.equal(o.tag,'bench01');
  const roto=driver==='studio-roto-native';
  for(const c of o.cards)a.equal(c.kind,roto?'roto':'camera');
  a.equal(o.twins,roto&&['pick','history'].includes(group));
  if(o.twins)a.equal(o.cards[0].id,'roto-2');
  if(driver==='studio-motion-native')a.equal(o.cards[0].id,group==='history'?'handheld':group);
  if(driver==='studio-cam-native'&&['once','depth'].includes(group))a.equal(o.cards[0].id,'dollyZoom');
 }
 a.throws(()=>trial(driver,['run','wrong','unknown']));
});
test('read and duplicate drivers import controls with until, not the bare transport',()=>{
 for(const [driver,args]of [['studio-rig-read',['rgrd02','run']],['studio-rig-copy',['rgcp04','run','pilot']],['studio-rig-copy',['rgcp05','run','loaded']]]){
  const x=trial(driver,args);a(x.seen.includes('./controls.cjs'));
 }
});
test('real panel, generated camera controls, and library cards still expose the hook names',()=>{
 const page=read('../Dove/index.html'),camera=read('../Dove/camera.html'),cam=read('../Dove/js/camera-panel.js');
 for(const id of ['frames','beatSwitch','smoothSwitch','shakeSwitch','scopeSeg','errorText','errorBar','errorCode','cardSearch'])a(page.includes('id="'+id+'"'),id);
 for(const route of ['library','camera','adjust','settings'])a(page.includes('data-page="'+route+'"'));
 for(const id of ['frames','cameraChoice'])a(camera.includes('id="'+id+'"'),id);
 a(read('../Dove/js/studio.js').includes("search.id = 'cardSearch'"));
 a(read('../Dove/js/shell.js').includes("'module-' + id"));
 a(cam.includes("add('lensCancel'"));a(cam.includes('frames0:settings.frames'));
 const d=require('./studio-assets.cjs');
 a.equal(d.pick('camera').length,17);a.equal(d.pick('roto').length,4);
});
