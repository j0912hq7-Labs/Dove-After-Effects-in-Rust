'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function timing() {
  const info=DovePanelInfo(),s=DoveStudioState(),b=s.bound,$=id=>document.getElementById(id);
  const f=DoveParameter.frameCounts(info.params,{...b,params:info.params});
  const handles=['trackL','trackCut','trackR'].map(id=>{
    const el=$(id),r=el.getBoundingClientRect();
    return {id,x:r.x+r.width/2,y:r.y+r.height/2,left:parseFloat(el.style.left),
      min:+el.getAttribute('aria-valuemin'),value:+el.getAttribute('aria-valuenow'),max:+el.getAttribute('aria-valuemax'),
      name:el.getAttribute('aria-label'),text:el.getAttribute('aria-valuetext'),role:el.getAttribute('role')};
  });
  return {f,peak:info.params.peak,model:info.params.durationFrames,window:b.window,w:$('track').clientWidth,
    handles,editing:s.editing,busy:s.busy,target:b.targetId,calls:window.edits.length,frame:s.frame};
}
require('./edge.cjs').run(async p=>{
  const {js,size,wait,key,call,mouse,rect,click,until,shot}=p;
  const out={browser:p.browserVersion,source:'DoveDemoHost at its own cut (5 s). Timing track gestures via CDP.',checks:[]};
  const read=()=>js('('+timing.toString()+')()');
  async function save(){
    out.edits=await js('window.edits');
    fs.writeFileSync(path.join(p.evidence,'track.json'),JSON.stringify(out,null,2)+'\n');
  }
  async function verify(name,check) {
    await wait(130);await until('!DoveStudioState().busy');
    const z=await read();
    out.checks.push({name,...z});await save();
    assert.ok(!z.editing && !z.busy,name+' still editing');
    assert.ok(z.f.pre+z.f.post+1===z.model,name+' half-open length');
    const [l,c,r]=z.handles;
    assert.ok(l.left>6 && r.left<z.w-6 && c.left>l.left && c.left<r.left,name+' within bounds');
    assert.ok(Math.abs((c.left-l.left)/(r.left-l.left)-z.f.pre/z.f.n)<.005,name+' center aligned');
    for(const h of z.handles) {
      assert.ok(h.role==='slider' && h.name && h.text && h.min<=h.value && h.max>=h.value,JSON.stringify(h));
    }
    console.log(name,'pre',z.f.pre,'post',z.f.post,'peak',z.peak,'calls',z.calls);
    assert.ok(check(z),name+' '+JSON.stringify(z));
    return z;
  }
  async function focus(id){await js('document.getElementById('+JSON.stringify(id)+').focus({preventScroll:true})');}
  async function drag(id,dx,shift=false) {
    const pos=await rect('#'+id), modifiers=shift?8:0;
    await mouse('mouseMoved',pos,{button:'none',buttons:0,modifiers});
    await mouse('mousePressed',pos,{modifiers});
    const end={x:pos.x+dx,y:pos.y};
    await mouse('mouseMoved',end,{modifiers});
    return {back:()=>mouse('mouseMoved',pos,{modifiers}),release:()=>mouse('mouseReleased',end,{modifiers})};
  }
  await size(620,414);
  await js('DoveDemoHost.comp.time=5; window.dispatchEvent(new Event("focus"));');
  await until('DoveStudioState().frame===120');
  await click('[data-card=flash]');
  await until('DovePanelInfo().bound && !DovePanelInfo().progress && !DoveStudioState().busy');
  if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
  await wait(400);
  await js('window.edits=[];window.requestBeforeTrack=DoveDemoHost.request;DoveDemoHost.request=function(a,q){if(a==="update")edits.push({params:q.params,target:q.targetId,editing:DoveStudioState().editing});return requestBeforeTrack.call(this,a,q)}');
  let z=await verify('initial',s=>s.frame===120 && s.calls===0);
  const first=z;
  await focus('trackL');await key('ArrowLeft');
  z=await verify('extend left only',s=>s.f.pre===z.f.pre+1 && s.f.post===z.f.post && s.calls===1);
  await focus('trackR');await key('ArrowRight');
  z=await verify('extend right only',s=>s.f.post===z.f.post+1 && s.f.pre===z.f.pre && s.calls===2);
  await focus('trackCut');await key('ArrowLeft');
  z=await verify('one step toward head',s=>s.f.pre===z.f.pre-1 && s.f.post===z.f.post+1 && s.calls===3);
  const hold={key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39};
  await call('Input.dispatchKeyEvent',{...hold,type:'keyDown'});
  await call('Input.dispatchKeyEvent',{...hold,type:'keyDown',autoRepeat:true});
  await wait(80);
  assert.equal((await read()).calls,3);
  await key('Escape');
  await call('Input.dispatchKeyEvent',{...hold,type:'keyUp'});
  z=await verify('cancel repeated key',s=>s.peak===z.peak && s.calls===3);
  let g=await drag('trackCut',29);
  await wait(75);
  assert.ok((await read()).editing && (await read()).calls===3);
  await key('Escape');await g.release();
  z=await verify('cancel native drag',s=>s.peak===z.peak && s.calls===3);
  g=await drag('trackR',35);
  await g.back();await g.release();
  z=await verify('out and back leaves exact value',s=>s.peak===z.peak && s.calls===3);
  g=await drag('trackL',-24);
  await js('window.dispatchEvent(new Event("blur"))');
  await g.release();await js('window.dispatchEvent(new Event("focus"))');
  z=await verify('loss of focus',s=>s.peak===z.peak && s.calls===3);
  g=await drag('trackCut',118,true);
  await wait(60);await shot('track-precision');
  assert.ok((await read()).editing && (await read()).calls===3);
  await g.release();
  z=await verify('fine temporal drag',s=>s.f.pre===z.f.pre+1 && s.model===z.model && s.calls===4);
  g=await drag('trackR',20);await g.release();
  z=await verify('native edge drag',s=>s.f.pre===z.f.pre && s.f.post>z.f.post && s.calls===5);
  await focus('trackL');await key('Home');
  z=await verify('start limit',s=>s.handles[0].value===s.handles[0].min && s.f.post===z.f.post && s.calls===6);
  await key('Home');
  z=await verify('no write at limit',s=>s.calls===6);
  await focus('trackR');await key('End');
  z=await verify('end limit',s=>s.handles[2].value===s.handles[2].max && s.f.pre===z.f.pre && s.calls===7);
  await focus('trackCut');await key('End');
  z=await verify('longest legal end position',s=>s.handles[1].value===s.handles[1].max && s.model===z.model);
  await shot('track-end');
  await key('Home');
  z=await verify('longest legal start position',s=>s.handles[1].value===s.handles[1].min && s.model===z.model);
  await shot('track-start');
  for(const [w,h,dr] of [[330,660,1.5],[520,680,1],[620,414,1],[900,800,2]]){
    await size(w,h,dr);
    z=await verify('resize track '+w,s=>s.peak===z.peak && s.calls===z.calls && s.target===first.target);
  }
  out.errors=p.errors;
  out.locked=await js('DoveKernel.locked()');
  await save();
  assert.ok(out.edits.every(item=>item.target===first.target && !item.editing));
  assert.ok(!out.locked);
}).catch(e=>{console.error(e);process.exitCode=1;});
