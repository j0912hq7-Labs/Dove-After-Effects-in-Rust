'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {edit}=require('./host-harness.cjs');
const root=path.resolve(__dirname,'../Dove');
const win={};
for(const f of ['presets','camera-presets','generate'])vm.runInNewContext(fs.readFileSync(path.join(root,'js',f+'.js'),'utf8'),{window:win});
const preset=id=>win.DovePresets.find(id);
function build(id,at=1,frames=12,options={}) {
 const e=edit(); e.c.time=at;
 const ps=preset(id), req={compId:e.c.id,preset:{id,name:ps.name},pair:!!ps.pair,atCti:true,frames,expect:{time:at},params:{...ps.params,shakeOn:0},...options};
 const r=e.card(req); assert.equal(r.ok,true,r.error||r.code);
 const layer=e.transitions()[0],meta=()=>e.g.DoveBridge.metadata(layer),out=e.project.itemByID(meta().assets.output);
 const update=patch=>{const res=e.dispatch('update',{targetId:layer.id,compId:e.c.id,params:{...meta().params,...patch}});assert.equal(res.ok,true,res.error);return res.data};
 return {e,req,layer,out,meta,update};
}
function renderQueue(e) {
  const rq = {rendering:false, list:[], rendered:[], get numItems() { return this.list.length; }, item(i) { return this.list[i - 1]; }};
  rq.items = {add(c) {
    const om = {templates:['AIFF 48kHz'], file:null, postRenderAction:null, applyTemplate() {}, getSettings() { return {Format:'AIFF', 'Video Output':false, 'Audio Output':true}; }};
    const it = {comp:c, render:false, status:'QUEUED', om, setSettings() {}, outputModule() { return om; }, remove() { rq.list.splice(rq.list.indexOf(it), 1); },
      getSettings() { return {'Proxy Use':'Current Settings', Effects:'Current Settings', 'Solo Switches':'Current Settings'}; }};
    rq.list.push(it); return it;
  }};
  rq.render = () => {
    for (const it of rq.list) if (it.render) { rq.rendered.push(e.c._layers.map(l => [l.name, l.audioEnabled, l.solo].join(':'))); e.writeFile(it.om.file.fsName, 'FORM' + ' '.repeat(80)); it.status = 'DONE'; }
  };
  Object.assign(e.context, {GetSettingsFormat:{STRING:'STRING'}, PostRenderAction:{NONE:'NONE'}, RQItemStatus:{DONE:'DONE'}});
  e.project.renderQueue = rq;
  return rq;
}

const token='2'.repeat(32);
function configure(e,folder,env){
 const {Folder,$}=e.context;
 Folder.temp=new Folder(folder);$.getenv=k=>env[k];
 if(folder)new Folder(folder).create();
}
function shot(folder,env,where,existing=false){
 const {e,layer}=build('bright',2),c=e.context;
 const req={compId:e.c.id,targetId:layer.id,token,expectSig:e.dispatch('read',{targetId:layer.id,compId:e.c.id}).data.sig};
 configure(e,folder,env);
 const s=where+'/DoveView-'+token;
 new c.Folder(s).create();
 if(existing)e.writeFile(s+'/peak.png','user content');
 let files=[];e.c.saveFrameToPng=(_,f)=>files.push(f.fsName);
 const r=e.dispatch('previewPeak',req);return {r,files,s};
}
for(const [label,folder,env,base] of [
 ['session TMP despite empty Folder.temp','',{TMP:'/tmp/中文 路径',TEMP:'/second'},'/tmp/中文 路径'],
 ['missing first candidate','/old',{TMP:'/not-there',TEMP:'/new'},'/new'],
 ['macOS TMPDIR without final slash','',{TMPDIR:'/tmp/com.apple.tmp/'},'/tmp/com.apple.tmp'],
 ['same name as local process temp','/folder',{TEMP:'/else'},'/folder'],
 ['drive letter and separator normalization','',{TMP:'E:\\jobs\\中文 long\\'},'E:/jobs/中文 long']
])test('preview looks up only the created ticket in '+label,()=>{
 const {r,s,files}=shot(folder,env,base);
 assert.ok(r.ok,r.error);assert.deepEqual(files,[s+'/peak.png']);
});
test('invalid root, traversal and relative paths cannot cause a preview write',()=>{
 for(const root of ['', 'relative','C:relative','/tmp/../home','/','D:/']){
  const {r,files}=shot('',{TMP:root},root.replace(/\/$/,''));
  assert.equal(r.ok,false,JSON.stringify(root));assert.equal(r.code,'PREVIEW_IO');assert.equal(files.length,0);
 }
});
test('a previously populated ticket is never overwritten',()=>{
 const {r,files}=shot('',{TMP:'/fixture'},'/fixture',true);
 assert.equal(r.ok,false);assert.equal(r.code,'PREVIEW_IO');assert.deepEqual(files,[]);
});
function sound(path,env){
 const e=edit(),rq=renderQueue(e);for(const l of [e.A,e.B,e.C,e.D])l.hasAudio=true;
 e.select(e.B);configure(e,path,env);return {e,rq,render:()=>e.dispatch('audioRender',{compId:e.c.id,audio:{sourceId:'mix'}})};
}
test('audio uses the same actual process temp when Folder.temp is blank',()=>{
 const {e,rq,render}=sound('',{TMP:'/dev test/音频临时'});new e.context.Folder('/dev test/音频临时').create();
 const r=render();assert.ok(r.ok,r.error);assert.ok(r.data.file.startsWith('/dev test/音频临时/DoveAudio/'));assert.equal(rq.numItems,0);
});
test('missing audio temp fails without creating a root-level file or leaving a render job',()=>{
 const {e,rq,render}=sound('',{}),r=render();assert.equal(r.code,'AUDIO_IO');assert.equal(rq.numItems,0);
 assert.equal(rq.rendered.length,0);assert.equal(new e.context.Folder('/DoveAudio').exists,false);
});
test('a name collision cannot remove an existing sound file during error cleanup',()=>{
 const {e,render,rq}=sound('/virtual/Temp',{}),ctx=e.context;const Old=ctx.File;
 let collision;
 ctx.File=function(x){if(/\/dove-audio-/i.test(x)){collision=x;e.writeFile(x,'my audio')}return new Old(x)};
 const r=render();assert.equal(r.code,'AUDIO_IO');assert.ok(collision);assert.equal(new Old(collision).exists,true);assert.equal(rq.rendered.length,0);assert.equal(rq.numItems,0);
});

function audioTicket({bad=false,missing=false,clips=false}={}){
 const {e,render,rq}=sound('',{TMP:'/测试/音频'}),p='/测试/音频/DoveAudio-'+token;
 if(!missing)new e.context.Folder(p).create();
 if(clips)e.writeFile(p+'/sound.aif','owned');
 const r=e.dispatch('audioRender',{compId:e.c.id,audio:{sourceId:'mix',ticket:bad?'../invalid':token}});
 return {r,dir:p,rq,e};
}
test('a panel request can write only in its matching pre-created private audio directory',()=>{
 const {r,dir,rq}=audioTicket();assert.ok(r.ok,r.error);assert.equal(r.data.file,dir+'/sound.aif');
 assert.ok(r.data.temporary);assert.equal(rq.numItems,0);
});
test('a missing, occupied or invalid audio ticket cannot silently fall back to shared audio',()=>{
 for(const opt of [{bad:true},{missing:true},{clips:true}]){
  const {r,e,rq,dir}=audioTicket(opt);assert.equal(r.ok,false);
  assert.equal(r.code,'AUDIO_IO');assert.equal(rq.numItems,0);assert.equal(rq.rendered.length,0);
  if(opt.clips)assert.equal(new e.context.File(dir+'/sound.aif').length,5);
 }
});
const runner=require('../Dove/js/audio-runner.js'),os=require('node:os');
const session=t=>{
 const j=runner.reserveAudio(); assert.match(j.token,/^[0-9a-f]{32}$/);
 const dir=path.join(os.tmpdir(),'DoveAudio-'+j.token);
 const f=path.join(dir,'sound.aif');
 t.after(()=>{j.release();if(fs.existsSync(f))fs.unlinkSync(f);if(fs.existsSync(dir))fs.rmdirSync(dir)});
 return {j,dir,f};
};
test('Node validates and disposes only the audio it received for the current request',t=>{
 const {j,dir,f}=session(t);
 const other=session(t); for(const file of [f,other.f])fs.writeFileSync(file,'FORM'+' '.repeat(80),{flag:'wx'});
 assert.throws(()=>j.accept({file:other.f,temporary:true}),e=>e.code==='AUDIO_IO');
 assert.throws(()=>j.accept({file:f,temporary:false}),e=>e.code==='AUDIO_IO');
 assert.equal(j.accept({file:f,temporary:true}),f);
 assert.throws(()=>j.accept({file:f,temporary:true}),e=>e.code==='AUDIO_IO');
 j.release();j.release();assert.equal(fs.existsSync(dir),false);assert.ok(fs.existsSync(other.f));
});
test('a later file cannot be deleted using the identity of the previous one',t=>{
 const {j,f}=session(t);
 fs.writeFileSync(f,'FORM'+' '.repeat(80),{flag:'wx'});j.accept({file:f,temporary:true});
 fs.appendFileSync(f,'new data');j.release();assert.equal(fs.statSync(f).size,92);
});
test('failed validation, zero audio and cancellation before issue never delete an unrelated file',t=>{
 const {j,dir,f}=session(t);fs.writeFileSync(f,'',{flag:'wx'});
 assert.throws(()=>j.accept({file:f,temporary:true}),e=>e.code==='AUDIO_IO');
 j.release();assert.equal(fs.statSync(f).size,0);
 const b=session(t);b.j.release();assert.equal(fs.existsSync(b.dir),false);
});
test('the old cleanup API cannot remove a matching filename it did not reserve',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dove-test-')),folder=path.join(dir,'DoveAudio'),f=path.join(folder,'dove-audio-not-ours.aif');
 fs.mkdirSync(folder);fs.writeFileSync(f,'user',{flag:'wx'});
 t.after(()=>{if(fs.existsSync(f))fs.unlinkSync(f);fs.rmdirSync(folder);fs.rmdirSync(dir)});
 const w={cep_node:{require}};vm.runInNewContext(fs.readFileSync(path.join(root,'js/generate.js'),'utf8'),{window:w});
 w.DoveGenerate.removeAudio(f);assert.equal(fs.existsSync(f),true);
});

for(const mode of ['ok','stopped','read-fails','host-refused','other-job'])test('CEP audio lifetime '+mode, async t=>{
 let stopped=false,calls=[],owned,other,analysed=0;
 const fake={reserveAudio:runner.reserveAudio,analyze:async cfg=>{
   analysed++;assert.equal(cfg.file,owned);assert.ok(fs.existsSync(owned));
   if(mode==='read-fails')throw Error('decode failed');return {known:true};
 }};
 const app={cep_node:{require:x=>x.endsWith('audio-runner.js')?fake:require(x)},DoveTimingPlan:{resolve:(ctx,f)=>({synced:f.known})}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'js/generate.js'),'utf8'),{window:app});
 async function request(action,p){
  calls.push(action);
  if(action==='audioInspect')return {available:true,cacheable:false,context:{cut:2},windowStart:0,sourceId:'mix',signature:'identity'};
  assert.equal(action,'audioRender');assert.match(p.audio.ticket,/^[a-f0-9]{32}$/);
  const dir=path.join(os.tmpdir(),'DoveAudio-'+p.audio.ticket);assert.ok(fs.existsSync(dir));
  owned=path.join(dir,'sound.wav');
  if(mode==='host-refused')throw Error('not written');
  if(mode==='other-job'){
    other=session(t);fs.writeFileSync(other.f,'FORM'+' '.repeat(80),{flag:'wx'});
    return {temporary:true,file:other.f};
  }
  fs.writeFileSync(owned,'RIFF'+' '.repeat(80),{flag:'wx'});if(mode==='stopped')stopped=true;
  return {temporary:true,file:owned};
 }
 const result=app.DoveGenerate.beat({sourceId:'mix',target:{compId:2},root,request,plan:{frames:12},stopped:()=>stopped});
 if(mode==='ok')assert.equal((await result).timing.synced,true);
 else if(mode==='read-fails')await assert.rejects(result,/decode failed/);
 else if(mode==='host-refused')await assert.rejects(result,/not written/);
 else await assert.rejects(result,e=>e.code===(mode==='other-job'?'AUDIO_IO':'CANCELLED'));
 assert.deepEqual(calls,['audioInspect','audioRender']);assert.equal(analysed,['read-fails','ok'].includes(mode)?1:0);
 assert.equal(fs.existsSync(path.dirname(owned)),false);if(other)assert.ok(fs.existsSync(other.f));
});
test('an ambiguous preview ticket requires a new request',()=>{
 const {e,layer}=build('bright',2);configure(e,'/virtual/Temp',{TMP:'/tmp'});
 for(const root of ['/virtual/Temp','/tmp'])new e.context.Folder(root+'/DoveView-'+token).create();
 const req={compId:e.c.id,targetId:layer.id,token,expectSig:e.dispatch('read',{targetId:layer.id,compId:e.c.id}).data.sig};
 let count=0;e.c.saveFrameToPng=()=>count++;
 assert.equal(e.dispatch('previewPeak',req).code,'PREVIEW_IO');assert.equal(count,0);
});


test('a shared empty directory carries only unique PNG names and echoes both identities',()=>{
 const {e,layer}=build('bright',2),group='b'.repeat(32),base='/virtual/Temp',dir=base+'/DoveView-'+group;
 configure(e,base,{});new e.context.Folder(dir).create();
 const req={compId:e.c.id,targetId:layer.id,token:'1'.repeat(32),group,expectSig:e.dispatch('read',{targetId:layer.id,compId:e.c.id}).data.sig};
 const saved=[];e.c.saveFrameToPng=(_,f)=>{saved.push(f.fsName);e.writeFile(f.fsName,'captured by test')};
 for(const bad of [req.token,null,{},false,'',1,'../a','d'.repeat(33),'e'.repeat(31)])assert.equal(e.dispatch('previewPeak',{...req,group:bad}).code,'BAD_REQUEST');
 const r=e.dispatch('previewPeak',req);assert.ok(r.ok,r.error);assert.equal(r.data.token,req.token);assert.equal(r.data.group,group);
 assert.deepEqual(saved,[dir+'/peak-'+req.token+'.png']);
 assert.equal(e.dispatch('previewPeak',req).code,'PREVIEW_IO');assert.equal(saved.length,1);
});


test('frame inspector steps through the real rendered interval without changing the playhead',()=>{
 const {e,layer}=build('bright',2),base='/virtual/Temp',group='d'.repeat(32);
 configure(e,base,{});new e.context.Folder(base+'/DoveView-'+group).create();
 const sig=e.dispatch('read',{targetId:layer.id,compId:e.c.id}).data.sig;
 const req={compId:e.c.id,targetId:layer.id,expectSig:sig,token:'e'.repeat(32),group};
 const fd=e.c.frameDuration,initial=e.c.time,peak=Math.round(2/fd),seen=[];
 // The physical layer wins over the requested duration, including a shortened transition at the cut.
 const first=Math.round(layer.inPoint/fd),last=Math.round(layer.outPoint/fd)-1;
 assert.deepEqual([first,last],[43,52]);
 e.c.saveFrameToPng=(time,file)=>seen.push(Math.round(time/fd));
 for(const n of [null,'1',1.2,[],false,{},99999]){
  const reply=e.dispatch('previewPeak',{...req,step:n});
  assert.equal(reply.code,'BAD_REQUEST',String(n));
 }
 assert.equal(seen.length,0);
 for(const [step,expect] of [[-1,peak-1],[0,peak],[1,peak+1],[-2400,first],[2400,last]]){
  const r=e.dispatch('previewPeak',{...req,step});assert.ok(r.ok,r.error);
  assert.equal(r.data.peak,peak);assert.equal(r.data.frame,expect);assert.equal(r.data.minFrame,first);
  assert.equal(r.data.maxFrame,last);assert.equal(seen.at(-1),expect);
  assert.equal(e.c.time,initial);
 }
 const recheck=e.dispatch('read',{targetId:layer.id,compId:e.c.id});assert.equal(recheck.data.sig,sig);
});
