'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const trace={scope:'Unmodified demo UI. Temporary local browser profile. No AE, CEP, OS scaling, or user footage.',checks:[]};
function hook(w) {
 const host=w.DoveDemoHost, send=host.request;
 w.motionWrites=[];w.motionReject=false;
 host.request=function(action,payload){
  if(action==='update'){
   w.motionWrites.push({id:payload.targetId,sent:{...payload.params}});
   if(w.motionReject){w.motionReject=false;return Promise.reject(Object.assign(Error('camera projection failed'),{code:'CAMERA_PLANE'}));}
  }
  return send.apply(this,arguments);
 };
}
function snapshot(w){
 const doc=w.document, s=w.DovePanelInfo(),l=w.DoveDemoHost.comp.layers.find(l=>l.id===s.bound);
 const keys=['shakeX','shakeY','shakeZ','shakeRx','shakeRy','shakeRz','shakeIso','shakeLoop',
  'camRev','camLoop','camPitch','camYaw','camRoll','roll'];
 function pick(p){return Object.fromEntries(keys.filter(k=>Object.hasOwn(p||{},k)).map(k=>[k,p[k]]));}
 return {id:s.bound,mode:s.mode,params:pick(s.params),host:pick(l?.params),count:w.motionWrites.length,
   active:doc.activeElement.id,pressed:Array.from(doc.querySelectorAll('.dove-motion-line [aria-pressed=true]'),el=>el.id),
   values:doc.querySelector('.dove-pose-values')?.textContent,overflow:doc.body.scrollWidth-doc.documentElement.clientWidth};
}
function geometry(w,sel){
 const doc=w.document,el=doc.querySelector(sel);if(!el)return null;
 el.scrollIntoView({block:'center'});const q=el.getBoundingClientRect(),f=w.frameElement?.getBoundingClientRect();
 const x=q.left+q.width/2,y=q.top+q.height/2;
 return {x:x+(f?.left||0),y:y+(f?.top||0),w:q.width,h:q.height,hit:el.contains(doc.elementFromPoint(x,y)),
  onScreen:q.left>=0&&q.right<=w.innerWidth&&q.top>=0&&q.bottom<=w.innerHeight};
}
async function run(p){
 const {js,wait,size,until,click,cameraClick,key,type,mouse,shot,call}=p;
 const cam='document.getElementById("module-camera").contentWindow';
 let w='window';trace.browser=p.browserVersion;
 const save=()=>fs.writeFileSync(path.join(p.evidence,'motion.json'),JSON.stringify(trace,null,2)+'\n');
 const snap=()=>js('('+snapshot.toString()+')('+w+')');
 const at=sel=>js('('+geometry.toString()+')('+w+','+JSON.stringify(sel)+')');
 const pass=(name,test,data)=>{trace.checks.push({name,test:!!test,data});save();a(test,name+' '+JSON.stringify(data));};
 const check=async(name,count,fn)=>{await wait(230);const s=await snap();pass(name,s.count===count&&s.overflow<=0&&fn(s),s);return s;};
 async function layout(name,selectors){
  for(const [width,height,dpr]of [[330,620,1],[420,620,1.25],[520,620,1],[900,680,1],[620,414,2]]){
   await size(width,height,dpr);await wait(125);
   for(const sel of selectors){const r=await at(sel);pass(name+' '+sel+' '+width,r&&r.hit&&r.onScreen&&r.w>16&&r.h>16,r);}
   if(width===330||width===620){await wait(60);await shot(name+'-'+width);}
  }
 }
 await size(620,414);await js('('+hook.toString()+')(window)');
 if(await js('document.getElementById("shakeSwitch").getAttribute("aria-checked")!=="true"'))await click('#shakeSwitch');
 await click('[data-card=flash]');await until('DovePanelInfo().bound&&!DoveStudioState().busy');
 if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
 await until('document.getElementById("sh-loop")');
 const baseline=await check('old shake has no new fields',0,s=>!('shakeLoop'in s.params)&&!('shakeIso'in s.host));
 await layout('shake',['#sh-iso-0','#sh-iso-1','#sh-iso-2','#sh-iso-3','#sh-loop']);
 await click('#sh-loop');
 await check('one periodic change',1,s=>s.host.shakeLoop===1&&s.pressed.includes('sh-loop'));
 for(const [i,axis]of [1,2,3,0].entries()){
  await click('#sh-iso-'+axis);
  await check('output axis '+axis,i+2,s=>s.host.shakeIso===axis&&s.pressed.includes('sh-iso-'+axis)&&
   Object.entries(baseline.params).every(([k,v])=>s.params[k]===v&&s.host[k]===v));
 }
 await click('#sh-iso-0');await check('same axis no-op',5,s=>s.host.shakeIso===0);
 await click('#sh-loop');await check('stop shake loop',6,s=>!s.host.shakeLoop);
 await click('[data-page=camera]');w=cam;
 await until(cam+'?.DovePanelInfo?.()?.connected && '+cam+'.DoveStudio && '+cam+'.document.querySelectorAll(".studio-item").length===17');
 await wait(250);await js('('+hook.toString()+')('+cam+')');
 await cameraClick('#cardSearch');await type('handheld');await wait(130);
 await cameraClick('[data-card="handheld"]');await until(cam+'.DovePanelInfo().bound && !'+cam+'.DovePanelInfo().progress');
 await click('[data-page=adjust]');await until(cam+'.DovePanelInfo().page==="adjust"');
 await wait(950);
 await check('old camera has no new fields',0,s=>!('camLoop'in s.host)&&!('camRev'in s.host)&&!('camYaw'in s.params));
 await layout('camera',['#cam-loop','#cam-rev','[data-param=camYaw] input.val','[data-param=camPitch] input.val','[data-param=camRoll] input.val','#camPose']);
 await cameraClick('#cam-loop');await check('periodic handheld',1,s=>s.host.camLoop===1&&s.pressed.includes('cam-loop'));
 await cameraClick('#cam-rev');await check('reverse move',2,s=>s.host.camRev===1&&s.host.camLoop===1);
 const field=async(k,v)=>{
  await cameraClick('[data-param='+k+'] .val');await js(cam+'.document.activeElement.select()');
  await type(String(v));await key('Enter');
 };
 await field('camRoll',-11.5);await check('roll stays independent',3,s=>s.host.camRoll===-11.5&&s.params.roll!==-11.5);
 const ball='#camPose';
 async function drag(mode,shift=0){
  const pos=await at(ball),dest={x:pos.x+17,y:pos.y-10};
  await mouse('mouseMoved',pos,{button:'none',buttons:0});await mouse('mousePressed',pos);
  await mouse('mouseMoved',dest,{modifiers:shift});await wait(30);const draft=await snap();
  if(mode==='return')await mouse('mouseMoved',pos);
  if(mode==='escape')await key('Escape');
  await mouse('mouseReleased',mode==='return'?pos:dest);return draft;
 }
 for(const mode of ['return','escape']){
  const draft=await drag(mode);pass(mode+' live feedback',draft.count===3&&draft.params.camYaw>20&&draft.params.camPitch>10,draft);
  await check(mode+' zero writes',3,s=>!s.params.camPitch&&!s.params.camYaw&&s.params.camRoll===-11.5);
 }
 const draft=await drag('release',8);
 await check('fine pose commits once',4,s=>s.params.camYaw===draft.params.camYaw&&s.host.camYaw>0&&s.host.camYaw<3&&s.host.camPitch>0&&s.host.camPitch<2);
 const axis=async(kind,repeat=false)=>call('Input.dispatchKeyEvent',{key:'ArrowRight',code:'ArrowRight',type:kind,windowsVirtualKeyCode:39,autoRepeat:repeat});
 for(let i=0;i<9;i++){await axis('keyDown',i!==0);await wait(25);}
 await check('hold arrow previews only',4,s=>s.params.camYaw===draft.params.camYaw+9&&s.active==='camPose');
 await axis('keyUp');await check('hold arrow commits once',5,s=>s.params.camYaw===s.host.camYaw);
 await axis('keyDown');await key('Escape');await axis('keyUp');await check('arrow Esc',5,s=>s.params.camYaw===s.host.camYaw);
 await cameraClick('#cam-pose-reset');
 await check('pose reset',6,s=>s.host.camYaw===0&&s.host.camPitch===0&&s.host.camRoll===0&&s.host.camLoop===1&&s.host.camRev===1);
 await js(cam+'.motionReject=true');await field('camYaw',45);
 await check('known rejection returns to acknowledged value',7,s=>s.params.camYaw===0&&s.host.camYaw===0);
 await wait(2250);await field('camPitch',9.5);await check('editable after rejection',8,s=>s.params.camPitch===9.5&&s.host.camPitch===9.5);
 await at(ball);await shot('camera-updated');
 trace.errors=p.errors;save();console.log('motion checks',trace.checks.length,'errors',trace.errors.length);
}
require('./edge.cjs').run(run).catch(e=>{console.error(e);process.exitCode=1;});
