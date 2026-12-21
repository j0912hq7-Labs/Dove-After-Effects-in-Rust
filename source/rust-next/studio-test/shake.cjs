'use strict';
/* Only the isolated demo host receives synthetic timing on demand. No CEP or AE. */
const path=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict'),os=require('node:os');
const cp=require('node:child_process'),{sha}=require('../qa/studio-assets.cjs');
const summary={scope:'Isolated localhost browser demo; all gestures go through the real editor. A separate synthetic timing fixture exercises live beat labels. No After Effects, CEP or OS IME.',checks:[],diagnostics:[],hashes:{}};
for(const file of ['index.html','js/panel.js','js/shake-ball.js','js/shake-env-view.js','js/shake-math.js','js/peak-time.js','js/demo-host.js'])summary.hashes[file]=sha(fs.readFileSync(path.resolve(__dirname,'../Dove',file)));
const profileRoot=fs.realpathSync(os.tmpdir());let scratch='';
function edgeMetadata(){
 return ['Local State','Default/Preferences'].map(key=>{
  try{const st=fs.statSync(path.join(process.env.LOCALAPPDATA,'Microsoft/Edge/User Data',key));return [key,st.size,st.mtimeMs];}
  catch(e){if(e.code==='ENOENT')return [key,'absent'];throw e;}
 });
}
const before=edgeMetadata(),spawn=cp.spawn;
cp.spawn=function(exe,args,opts){
 a.equal(path.basename(exe).toLowerCase(),'msedge.exe');
 const folder=args.find(s=>s.startsWith('--user-data-dir=')).slice('--user-data-dir='.length);
 a.equal(fs.realpathSync(folder),folder);a.equal(path.dirname(folder),profileRoot);a.match(path.basename(folder),/^dove-studio-profile-[\w-]+$/);
 a(args.includes('--disable-sync')&&args.includes('--disable-extensions')&&args.includes('--headless=new'));
 a.equal(scratch,'');scratch=folder;
 const flags=args.slice();flags.splice(-1,0,'--disable-gpu','--disable-default-apps');
 summary.isolation={temporaryProfile:path.basename(folder),headless:true,sync:false,extensions:false,hardwareGPU:false};
 return spawn.call(cp,exe,flags,opts);
};

function install(){
 const current=DoveDemoHost.request;
 const info=window.qaShake={records:[],busy:0,errors:[],step:'init',fixture:false};
 window.addEventListener('error',e=>info.errors.push(String(e.message)));
 DoveDemoHost.request=function(action,payload){
  const response=current.apply(this,arguments);
  let rec=null;
  if(action==='update'){
   rec={step:info.step,id:payload.targetId,env:payload.params.shakeEnv,x:payload.params.shakeX,y:payload.params.shakeY,z:payload.params.shakeZ};
   info.records.push(rec);info.busy++;
  }
  return response.then(r=>{
   if(rec)rec.reply=r.params.shakeEnv;
   if(info.fixture&&r?.targetId&&r?.params&&r?.window){
    const off=info.fixture==='beat'?0:2;
    Object.assign(r,{width:640,height:360,fps:30,engine:'live',window:[(149+off)/30,(160+off)/30],cut:153/30,peak:(155+off)/30,shakePeak:(155+off)/30,timing:{synced:true,offsetFrames:off}});
   }
   return r;
  }).finally(()=>{if(rec)info.busy--;});
 };
 info.snapshot=()=>{
  const p=DovePanelInfo(),layer=DoveDemoHost.comp.layers.find(l=>l.id===p.bound),s=p.params||{},q=sel=>document.querySelector(sel);
  const fields=Array.from(document.querySelectorAll('.shake-env-point input'),x=>x.value);
  return {id:p.bound,env:s.shakeEnv,host:layer?.params?.shakeEnv,field:q('.shake-env input')?.value,fields,point:!q('.shake-env-point')?.hidden,
   views:q('.shake-views .is-active')?.textContent,p:[s.shakeX,s.shakeY,s.shakeZ],r:[s.shakeRx,s.shakeRy,s.shakeRz],amp:s.shakeAmp,
   pos:s.shakePos,rot:s.shakeRot,align:q('.shake-content > .curve-chips:last-child button')?.textContent,commits:info.records.length,errors:info.errors.slice(),drag:document.body.classList.contains('is-dragging')};
 };
}
async function execute(p){
 const {js,call,key,type,wait,until,click,mouse,rect,size,shot}=p;
 summary.browser=p.browserVersion;
 const cv='.shake-env-canvas',field='.shake-env input',when='.shake-env-point input:first-of-type',amp='.shake-env-point input:last-of-type',ball='.shake-ball';
 const snap=()=>js('qaShake.snapshot()');
 const phase=async text=>{await js('qaShake.step='+JSON.stringify(text));return snap();};
 const settle=async(ms=85)=>{await wait(ms);await until('!DoveStudioState().busy&&!DovePanelInfo().progress&&!qaShake.busy');};
 const write=async(sel,value,commit='Enter')=>{
  await click(sel);await key('a',{windowsVirtualKeyCode:65,code:'KeyA',modifiers:2});
  if(value!=='')await type(String(value));else await key('Backspace',{windowsVirtualKeyCode:8});
  if(commit)await key(commit);await settle();
 };
 const check=async(name,fn,diagnostic=false)=>{
  const state=await snap(),pass=!!fn(state);summary.checks.push({name,state,pass,diagnostic});
  if(!pass&&diagnostic)summary.diagnostics.push({name,state});
  return state;
 };
 const coord=async(u,v)=>{
  const a=await rect(cv);return {x:a.x-a.w/2+10+u*(a.w-20),y:a.y+a.h/2-8-v*(a.h-20)/100};
 };
 const down=async(at,more={})=>{
  await mouse('mouseMoved',at,{button:'none',buttons:0,...more});await mouse('mousePressed',at,more);
 };
 const pick=async(u,v)=>{const at=await coord(u,v);await down(at);await mouse('mouseReleased',at);await settle();};
 const drag=async(from,to,cancel=false,modifiers=0)=>{
  await down(from,{modifiers});await mouse('mouseMoved',to,{modifiers});
  if(cancel==='Escape')await key('Escape');
  if(cancel==='return')await mouse('mouseMoved',from,{modifiers});
  await mouse('mouseReleased',cancel==='return'?from:to,{modifiers});await settle();
 };
 const unchanged=(s,o)=>s.env===o.env&&s.env===s.host&&s.field===o.field&&s.commits===o.commits;
 const input='0:0,0.2:20,0.5:48,0.8:8,1:0';
 await size(620,414);await js('('+install.toString()+')()');
 if(await js('document.getElementById("shakeSwitch").getAttribute("aria-checked")!=="true"'))await click('#shakeSwitch');
 await click('[data-card=flash]');await until('DovePanelInfo().bound&&!DoveStudioState().busy');
 if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
 await until('document.querySelector(".shake-env-canvas")');
 try{
  const start=await phase('typed full envelope');
  await write(field,input);
  await check('explicit envelope accepted',s=>s.env===input&&s.host===input&&s.commits===start.commits+1);
  await pick(.5,48);await check('select point',s=>s.point&&s.fields.join(',')==='50,48');
  let last=await phase('point cancelled');await write(amp,'31','Escape');
  await check('Esc cancels point',s=>unchanged(s,last)&&s.fields[1]==='48');
  await write(field,input);await pick(.5,48);last=await phase('empty time');await write(when,'');
  await check('empty point time cancels',s=>unchanged(s,last)&&s.fields[0]==='50');
  await write(field,input);await pick(.5,48);last=await phase('empty amplitude');await write(amp,'');
  await check('empty point amp cancels',s=>unchanged(s,last)&&s.fields[1]==='48');
  await write(field,input);await pick(.5,48);last=await phase('keyboard hold');
  const send=(kind,repeat=false)=>call('Input.dispatchKeyEvent',{type:kind,key:'ArrowUp',code:'ArrowUp',windowsVirtualKeyCode:38,autoRepeat:repeat});
  for(let j=0;j<6;j++)await send('keyDown',j>0);
  await check('no request while holding',s=>s.commits===last.commits);
  await send('keyUp');await settle();
  await check('keyboard hold commits once',s=>s.env===input.replace(':48',':54')&&s.env===s.host&&s.commits===last.commits+1);
  await write(field,input);await pick(.5,48);last=await phase('keyboard cancel');
  await send('keyDown');await send('keyDown',true);await key('Escape');await send('keyUp');await settle();
  await check('keyboard Esc reverts',s=>unchanged(s,last));
  for(const end of ['Escape','return']){
   await write(field,input);await pick(.5,48);last=await phase('canvas '+end);
   await drag(await coord(.5,48),await coord(.655,63),end);
   await check('canvas '+end+' cancels without write',s=>unchanged(s,last)&&!s.drag);
  }
  await write(field,input);
  await pick(.8,8);last=await phase('replace shorter text');
  await write(field,'0,20,0');await key('Tab');
  await check('shorter text clears invalid selection',s=>!s.point&&s.env==='0,20,0'&&s.host===s.env&&s.commits===last.commits+1&&s.errors.length===0);
  await write(field,input);last=await phase('invalid text');
  await write(field,'0:0,0.4:,1:0');await check('invalid blank item preserves text',s=>unchanged(s,last));
  await write(field,input);last=await phase('wide numeric forms');await write(field,'０：０，０．４：６１，１：０');
  await check('full width punctuation',s=>s.env==='0:0,0.4:61,1:0'&&s.env===s.host&&s.commits===last.commits+1);
  await write(field,input);
  await js('qaShake.fixture="beat"');await write(field,'0:0,0.2:20,0.5:49,0.8:8,1:0');
  await check('beat retime label',s=>s.align==='峰值对齐节拍');
  await rect(cv);await shot('beat');
  last=await phase('align to beat');await click('.shake-content > .curve-chips:last-child button');await settle();
  await check('align button at F155',s=>s.env.includes('0.545:49')&&s.host===s.env&&s.commits===last.commits+1);
  await write(field,input);last=await phase('slide to beat');await drag(await coord(.5,48),await coord(.535,39));
  await check('snap beat F155',s=>s.env.includes('0.545:')&&s.host===s.env&&s.commits===last.commits+1);
  await js('qaShake.fixture="shift"');await write(field,input);
  await check('offset marker is not the beat',s=>s.align==='峰值对齐落点');
  await js('qaShake.fixture=false');await write(field,'0,0,2,15,3,0,0');
  await check('restore cut marker',s=>s.align==='峰值对齐切点');
  await rect(ball);await shot('ball');
  for(const [view,label] of [['xy','正面'],['xz','俯视'],['yz','侧视'],['3d','立体']]){
   last=await phase('view '+view);await click('.shake-views [data-v="'+view+'"]');await settle();
   await check('show '+label,s=>s.views===label&&s.commits===last.commits);
  }
  await click('.shake-views [data-v=xy]');
  const b=await rect(ball),to={x:b.x+35,y:b.y-20};
  last=await phase('ball cancel');await drag(b,to,'Escape');
  await check('ball Esc restores axes',s=>s.commits===last.commits&&s.p.join()===last.p.join());
  const actions=require('../qa/studio-shake-actions.cjs'),ui=actions.controls({js,call,click,enter:write});
  async function step(label,expected,fn){
   const before=await phase('action-'+label);await fn();await settle();
   const after=await check('action '+label,s=>s.commits===before.commits+expected&&s.env===s.host);
   const more=await js('(()=>{let p=DovePanelInfo().params;return {axes:Object.fromEntries(Array.from(document.querySelectorAll(".shake-content .row[data-param] input.val"),x=>[x.closest(".row").dataset.param,x.value])),params:p,flash:p.flash,bloom:p.bloom};})()');
   return {...after,...more,points:after.point?after.fields:null,view:after.views};
  }
  await actions.axes({step,ui,capture:async()=>{}});
  await js('qaShake.fixture="beat"');await actions.envelope({step,ui});
  await js('qaShake.fixture=false');await actions.undo({step,ui,history:async()=>{}});
  await check('no script errors',s=>s.errors.length===0);
 }finally{
  summary.log=await js('({calls:qaShake.records,errors:qaShake.errors})');summary.failures=summary.checks.filter(c=>!c.pass&&!c.diagnostic);
 }
}
const home=path.resolve(process.env.DOVE_STUDIO_EVIDENCE);
a(!fs.existsSync(home),'require a fresh evidence folder');
require('./edge.cjs').run(execute).catch(e=>{summary.exception=e.stack;process.exitCode=1;}).finally(()=>{
 cp.spawn=spawn;
 summary.profileRestored=!!scratch&&!fs.existsSync(scratch);
 summary.defaultPreferencesMetadataUnchanged=JSON.stringify(edgeMetadata())===JSON.stringify(before);
 summary.sampledPreferences='Existing Local State and Default/Preferences size and last-write metadata only';
 fs.writeFileSync(path.join(home,'shake.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({checked:summary.checks.length,profileRestored:summary.profileRestored,
  unmodifiedMetadata:summary.defaultPreferencesMetadataUnchanged,diagnostics:summary.diagnostics.map(q=>q.name),
  failures:summary.failures?.map(q=>q.name),exception:summary.exception}));
 if(summary.failures?.length||!summary.profileRestored)process.exitCode=1;
});
