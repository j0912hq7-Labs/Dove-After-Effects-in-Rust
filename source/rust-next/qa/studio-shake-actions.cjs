'use strict';
// Shared action sequence for the isolated browser demo and the real CEP operator.
// The caller owns every write, its journal/receipt, and the host assertions.
const a=require('node:assert/strict');
const ball='.shake-ball',env='.shake-env-canvas',field='.shake-env input',time='.shake-env-point input:first-of-type',value='.shake-env-point input:last-of-type';
const inp=k=>'.shake-content [data-param="'+k+'"] input.val';
const view=k=>'.shake-views [data-v="'+k+'"]';
const channel=(n,kind)=>'.shake-tabs .shake-tab:nth-child('+n+') '+kind;
const button=n=>'.shake-content > .curve-chips:last-child button:nth-child('+n+')';
function controls({js,call,click,enter}){
 async function point(sel,x,y){
  const result=await js('('+function(sel,x,y,env){
   const el=document.querySelector(sel);if(!el)throw Error('missing '+sel);
   el.scrollIntoView({block:'center',inline:'nearest'});
   const r=el.getBoundingClientRect(),cx=r.left+(env?10+x*(r.width-20):x*r.width),cy=r.top+(env?r.height-8-y*(r.height-20)/100:y*r.height);
   return {x:cx,y:cy,w:r.width,h:r.height,hit:document.elementFromPoint(cx,cy)===el};
  }.toString()+')('+JSON.stringify(sel)+','+x+','+y+','+(sel===env)+')');
  a(result.hit&&result.w>0&&result.h>0,'obscured '+sel+' '+JSON.stringify(result));
  return {x:result.x,y:result.y};
 }
 const key=(key,code,type,repeat=false)=>call('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:code,autoRepeat:repeat});
 const hit=async(k,c)=>{await key(k,c,'rawKeyDown');await key(k,c,'keyUp');};
 const mouse=(type,p,button='left',modifiers=0)=>call('Input.dispatchMouseEvent',{type,...p,clickCount:1,button,modifiers,buttons:button==='none'||type==='mouseReleased'?0:button==='right'?2:1});
 async function gesture(sel,from,to,end,modifiers=0){
  const x=await point(sel,...from),y=to?await point(sel,...to):null,button=end==='right'?'right':'left';
  await mouse('mouseMoved',x,'none',modifiers);await mouse('mousePressed',x,button,modifiers);
  try{
   if(y){
    for(const ratio of [.33,.65,1])await mouse('mouseMoved',{x:x.x+(y.x-x.x)*ratio,y:x.y+(y.y-x.y)*ratio},button,modifiers);
   }
   if(end==='cancel')await hit('Escape',27);
   if(end==='return')await mouse('mouseMoved',x,button,modifiers);
  }finally{await mouse('mouseReleased',end==='return'?x:y||x,button,modifiers);}
 }
 async function cancelField(sel,text){
  await click(sel);await js('document.activeElement.select();true');await call('Input.insertText',{text});
  await hit('Escape',27);
 }
 async function arrows(count,cancel=false){
  try{
   for(let i=0;i<count;i++)await key('ArrowUp',38,'rawKeyDown',i>0);
   if(cancel)await hit('Escape',27);
  }finally{await key('ArrowUp',38,'keyUp');}
 }
 return {click,enter,gesture,cancelField,arrows};
}
function vectors(p,mode){
 const keys=mode===1?['shakeX','shakeY','shakeZ']:['shakeRx','shakeRy','shakeRz'];
 return keys.map(k=>{const v=p.params[k];a(Number.isFinite(v));a.equal(parseFloat(p.axes[k]),v,'numeric sync '+k);return v;});
}
async function axes({ui,step,capture}){
 const {click,enter,gesture}=ui;
 const set=async(k,v)=>{const p=await step(k+'-'+String(v).replace('-','neg'),1,()=>enter(inp(k),v));a.equal(p.params[k],v);return p;};
 const press=(tag,selector,writes=0)=>step(tag,writes,()=>click(selector));
 let p=await press('pos',channel(1,'.tab-name'));
 for(const name of ['flash','bloom']){
  a(Number.isFinite(p[name]),'parameter absent '+name);
  if(p[name]!==0){p=await step('neutral-'+name,1,()=>enter('#groups [data-param="'+name+'"] input.val',0));a.equal(p[name],0);}
 }
 const points='0:0,0.5:45,1:0';
 p=await step('amplitude-curve',1,()=>enter(field,points));a.equal(p.params.shakeEnv,points);
 p=await press('x-only','.shake-chips button:nth-child(2)',1);a(vectors(p,1)[0]>0&&p.params.shakeY===0&&p.params.shakeZ===0);
 await set('shakeX',8);
 for(const [key,v]of [['off',0],['half',50],['full',100]]){p=await set('shakeAmp',v);await capture(key);}
 p=await press('z-only','.shake-chips button:nth-child(3)',1);a.deepEqual(vectors(p,1),[0,0,8]);
 p=await press('y-only','.shake-chips button:nth-child(1)',1);a.deepEqual(vectors(p,1),[0,8,0]);
 for(const [k,label,hidden]of [['xy','正面',2],['xz','俯视',1],['yz','侧视',0],['3d','立体',2]]){
  p=await press('view-'+k,view(k));a.equal(p.view,label);const before=vectors(p,1);
  p=await step('drag-'+k,1,()=>gesture(ball,[.45,.47],[.62,.35]));const after=vectors(p,1);
  a.notDeepEqual(after,before);a.equal(after[hidden],before[hidden],'hidden axis changed');
  if(k==='xy'){
   p=await step('hidden-z',1,()=>gesture(ball,[.45,.5],[.45,.36],null,8));const moved=vectors(p,1);
   a(moved[2]>after[2]);a.deepEqual(moved.slice(0,2),after.slice(0,2));
  }
 }
 const original=vectors(p,1);
 for(const end of ['cancel','return']){
  p=await step('ball-'+end,0,()=>gesture(ball,[.45,.44],[.32,.61],end));a.deepEqual(vectors(p,1),original);
 }
 p=await press('rot',channel(2,'.tab-name'));a.deepEqual(vectors(p,2),[0,0,0]);
 p=await step('turn-ball',1,()=>gesture(ball,[.43,.51],[.54,.42]));const turn=vectors(p,2);a(turn[0]||turn[1]);
 for(const [name,i]of [['roll',2],['pitch',0],['yaw',1]]){
  p=await press(name+'-only','.shake-chips button:nth-child('+(i+1)+')',1);
  const r=vectors(p,2);a(r[i]>0&&r.filter(Boolean).length===1,'isolate '+name);
 }
 await set('shakeRx',-4);await set('shakeRz',7);p=await set('shakeRy',-3);a.deepEqual(vectors(p,2),[-4,-3,7]);
 p=await press('mute-position',channel(1,'.switch'),1);a.equal(p.params.shakePos,0);a.equal(p.params.shakeRot,1);
 p=await press('mute-all',channel(2,'.switch'),1);a.equal(p.params.shakeRot,0);a.deepEqual(vectors(p,2),[-4,-3,7]);
 await press('restore-pos',channel(1,'.switch'),1);p=await press('restore-rot',channel(2,'.switch'),1);
 a.deepEqual(vectors(p,2),[-4,-3,7]);a.deepEqual([p.params.shakeX,p.params.shakeY,p.params.shakeZ],original);
 p=await set('shakeFreq',6);const seed=p.params.shakeSeed;
 p=await press('seed',button(2),1);a.equal(p.params.shakeSeed,(seed*7919+13)%1000000);
}
async function envelope({ui,step}){
 const {click,enter,gesture,cancelField,arrows}=ui;
 const explicit='0:0,0.2:20,0.5:48,0.8:8,1:0';
 let p=await step('typed',1,()=>enter(field,explicit));
 a.equal(p.env,explicit);a.equal(p.align,'峰值对齐节拍');
 p=await step('select',0,()=>gesture(env,[.5,48]));a.deepEqual(p.points,['50','48']);
 p=await step('keyboard-cancel',0,()=>arrows(4,true));a.equal(p.env,explicit);
 p=await step('keyboard-hold',1,()=>arrows(6));a.equal(p.env,explicit.replace('48','54'));
 p=await step('value-cancel',0,()=>cancelField(value,'26'));a.equal(p.points[1],'54');
 p=await step('value',1,()=>enter(value,'２６．５'));a.equal(p.points[1],'26.5');a(p.env.includes('0.5:26.5'));
 p=await step('time',1,()=>enter(time,'43.2'));a.equal(p.points[0],'43.2');a(p.env.includes('0.432:26.5'));
 for(const end of ['cancel','return']){
  const before=p.env;p=await step('canvas-'+end,0,()=>gesture(env,[.432,26.5],[.62,59],end));a.equal(p.env,before);
 }
 p=await step('snap',1,()=>gesture(env,[.432,26.5],[.535,42]));a(p.env.includes('0.545:'));
 p=await step('add',1,()=>gesture(env,[.68,25]));a.equal(p.env.split(',').length,6);
 p=await step('remove',1,()=>gesture(env,[.68,25],null,'right'));a.equal(p.env.split(',').length,5);
 p=await step('shorter',1,()=>enter(field,'０，２７，０'));a.equal(p.env,'0,27,0');a.equal(p.points,null);
 p=await step('invalid',0,()=>enter(field,'0:0,0.4:,1:0'));a.equal(p.env,'0,27,0');
 p=await step('round-trip',1,()=>enter(field,explicit));a.equal(p.env,explicit);
 p=await step('align',1,()=>click(button(1)));a(p.env.includes('0.545:48'));a.equal(p.env,p.params.shakeEnv);
 await step('same-text',0,()=>enter(field,p.env));
}
async function undo({ui,step,history}){
 const before=await step('sentinel',1,()=>ui.enter(field,'0:0,0.3:17,0.6:49,1:0'));
 const changed=await step('single-drag',1,()=>ui.gesture(env,[.6,49],[.72,34]));
 a.notEqual(before.env,changed.env);
 await history('undo',before);await history('redo',changed);
}
async function motion5({ui,step,capture}){
 const press=(tag,id,writes=1)=>step(tag,writes,()=>ui.click(id));
 let p=await press('position',channel(1,'.tab-name'),0);
 a(!p.params.shakeLoop&&!p.params.shakeIso);
 for(const name of ['flash','bloom']){
  a(Number.isFinite(p[name]));if(p[name]!==0){
   p=await step('neutral-'+name,1,()=>ui.enter('#groups [data-param="'+name+'"] input.val',0));a.equal(p[name],0);
  }
 }
 if(p.params.shakeEnv!=='0,0,4,48,8,0,0')p=await step('motion-curve',1,()=>ui.enter(field,'0,0,4,48,8,0,0'));
 const keys=['shakeX','shakeY','shakeZ','shakeRx','shakeRy','shakeRz'],v=[8,-7,8,5,-4,7];
 for(const [i,key]of keys.entries()){
  if(i===3)p=await press('rotation',channel(2,'.tab-name'),0);
  if(p.params[key]!==v[i])p=await step('motion-'+key,1,()=>ui.enter(inp(key),v[i]));
  a.equal(p.params[key],v[i]);
 }
 await capture('reference');
 p=await press('periodic-on','#sh-loop');a.equal(p.params.shakeLoop,1);
 await capture('loop');
 for(const [i,axis]of ['x','y','z','restore'].entries()){
  const n=(i+1)%4;
  p=await press('pair-'+axis,'#sh-iso-'+n);a.equal(p.params.shakeIso,n);
  a.deepEqual(keys.map(k=>p.params[k]),v,'isolation overwrote a channel');a.equal(p.params.shakeLoop,1);
  await capture(axis);
 }
 await press('same-pair','#sh-iso-0',0);
 p=await press('periodic-off','#sh-loop');a.equal(p.params.shakeLoop,0);
 a.deepEqual(keys.map(k=>p.params[k]),v);
}
function compareMotion(rows){
 a.equal(rows.length,6);
 const [reference,loop,x,y,z,restore]=rows;
 for(const [i,r]of rows.entries()){
  a.equal(r.formula.expected,155);
  a.equal(r.reply.frame,155);
  a.equal(r.formula.shakeLoop,i?1:0);
  a.equal(r.formula.shakeIso,[0,0,1,2,3,0][i]);
  a.equal(r.formula.strongest,155);
  a.deepEqual(r.formula.axes,[8,-7,8,5,-4,7]);
  a(r.marker.minAlpha>.995,'unexpected alpha in '+r.image.file);
 }
 a.deepEqual(loop.formula.peakValue,restore.formula.peakValue);
 a.equal(loop.image.sha256,restore.image.sha256,'all-axis restore mismatch');
 a.equal(new Set([reference,loop,x,y,z].map(r=>r.image.sha256)).size,5,'invisible output mode');
 const [xp,,xr]=x.formula.peakValue,[yp,,yr]=y.formula.peakValue,[zp,zs,zr]=z.formula.peakValue;
 a(xp[0]>320.5&&Math.abs(xp[1]-180)<.02&&Math.abs(xr)<.02&&x.formula.peakValue.length===7);
 a(yp[1]<179.5&&Math.abs(yp[0]-320)<.02&&Math.abs(yr)<.02&&y.formula.peakValue.length===7);
 a(Math.hypot(zp[0]-320,zp[1]-180)<.02&&zs>100&&zr>0&&z.formula.peakValue.length===3);
 return {clock:155,variants:5,restored:true,axis:[xp,yp,[zs,zr]]};
}
async function motionundo({ui,step,history}){
 const before=await step('periodic-on',1,()=>ui.click('#sh-loop'));
 a.equal(before.params.shakeLoop,1);a(!before.params.shakeIso);
 const changed=await step('y-only',1,()=>ui.click('#sh-iso-2'));
 a.equal(changed.params.shakeIso,2);a.equal(changed.params.shakeLoop,1);
 await history('undo',before);await history('redo',changed);
}
module.exports={controls,axes,envelope,undo,vectors,motion5,motionundo,compareMotion};
