/* Explicitly controlled isolated AE 27.0x78 QA only. One existing flash.
   DOVE_WRITE_LOCAL=1 node qa/studio-input.cjs ae501 <new-tag> inspect|cancel|exercise|history [frame]
   inspect  checks the isolated fixture and active inspector.
   cancel   attempts only no-op gestures. A regression might write.
   exercise also commits four edits, returning the scalar to its initial value.
   history  adds four native undos followed by four native redos.
   Never restart an interrupted run before checking its checkpoint and host. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const rangeSelector='.focus-controls [data-param="master"] input[type="range"]';
const baseCases=['return','fine-return','drag-esc','drag-blur','tap-esc','double-default'];
const edits=['tap','return','native','fine','double','return'];
const changes=['tap','native','fine','double'];
const stable='!DoveStudioState().editing&&!DoveStudioState().busy&&!DoveStudioState().locked&&!DoveStudioState().uncertain&&!DovePanelInfo().progress&&DoveRust.details().pending===0';
function readPanel(selector) {
  const s=DoveStudioState(),b=s.bound||{},p=DovePanelInfo(),d=DoveRust.details(),q=document.querySelector(selector);
  if(!q||q.disabled||!q.isConnected)throw Error('Missing enabled master control');
  const r=q.getBoundingClientRect(),v=q.parentElement.querySelector('input.val');
  return {owner:[s.session,s.projectKey,s.compId,b.compId,b.targetId,b.uid,b.preset],
   frame:s.frame,mode:p.page,enabled:p.connected&&!p.locked&&!s.uncertain&&!s.locked&&!document.hidden&&
    !document.body.classList.contains('module-open')&&document.getElementById('errorBar').hidden,
   master:p.params.master,display:v.value,value:Number(q.value),min:Number(q.min),max:Number(q.max),step:Number(q.step),
   clipped:v.scrollWidth>v.clientWidth+1,box:[v.scrollWidth,v.clientWidth],left:r.left,width:r.width,y:r.top+r.height/2,editing:s.editing,busy:s.busy,now:performance.now(),
   content:d.content,alive:d.alive,updates:d.timings.filter(t=>t.action==='update')};
}
const readExpr='('+readPanel.toString()+')('+JSON.stringify(rangeSelector)+')';
function grid(x){
  assert.equal(typeof x,'number');assert.ok(Number.isFinite(x)&&x>=0&&x<=200);
  // The AE scalar is binary32. The displayed value is the exact 0.001
  // grid point representing it. Reject even one adjacent binary32.
  const nominal=Math.round(x*1000)/1000;
  assert.equal(Math.fround(x),Math.fround(nominal));
  return nominal;
}
function comparePeak(actual,expected){assert.equal(grid(actual),grid(expected));}
function validatePanel(p,init,cfg,owner) {
  assert.equal(p.mode,'adjust');assert.ok(p.enabled&&p.alive);assert.equal(p.content,cfg.content);
  assert.equal(p.frame,init.frame);
  assert.deepEqual(p.owner.slice(2),[2,2,init.live.id,init.live.uid,'flash']);
  assert.ok(p.owner[0]&&p.owner[1]);if(owner)assert.deepEqual(p.owner,owner);
  assert.equal(grid(p.master),p.value);assert.equal(parseFloat(p.display),grid(p.master));assert.ok(!p.clipped,'inspector text clipped');
  assert.equal(p.min,0);assert.equal(p.max,200);assert.equal(p.step,0.001);assert.ok(p.width>=58);
}
function plan(name,p) {
  const span=p.width-12,start=p.left+6+(p.master-p.min)/(p.max-p.min)*span;
  const track=name.startsWith('tap')||name.startsWith('double');
  const fine=name.startsWith('fine'),back=name.endsWith('return');
  const pos=x=>({x,y:p.y});
  const down=pos(track?p.left+6+span*(p.master>112 ? .24 : .72):start+(back?4:0));
  const move=track?null:pos(down.x+(name==='fine' ? .21 : -.12)*span);
  return {down,move,fine,back};
}
async function drive(driver,name,p) {
  const {down,move,fine,back}=plan(name,p),modifiers=fine?8:0;
  const mouse=(type,at,n=1,held=true)=>driver.call('Input.dispatchMouseEvent',
    {type,x:at.x,y:at.y,modifiers,button:held?'left':'none',buttons:held&&type!=='mouseReleased'?1:0,clickCount:n});
  const escape=async()=>{for(const type of ['rawKeyDown','keyUp'])await driver.call('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});};
  await mouse('mouseMoved',down,0,false);
  const hit=await driver.js('document.elementFromPoint('+down.x+','+down.y+')===document.querySelector('+JSON.stringify(rangeSelector)+')');
  assert.equal(hit,true,'obscured range');
  const t=performance.now();
  await mouse('mousePressed',down);
  if(move)await mouse('mouseMoved',move);
  // Do not call ExtendScript with the pointer held. This is a local DOM
  // read at the next paint opportunity, not the time to an AE proof frame.
  const live=await driver.js('new Promise(function(resolve){requestAnimationFrame(function(){resolve('+readExpr+');});})');
  const paintMs=performance.now()-t;
  if(back)await mouse('mouseMoved',down);
  if(name==='drag-esc')await escape();
  if(name==='drag-blur')await driver.js('document.activeElement.blur()');
  const tRelease=performance.now();
  await mouse('mouseReleased',back||!move?down:move);
  if(name==='tap-esc')await escape();
  if(name.startsWith('double')){
    await driver.wait(36);
    await mouse('mousePressed',down,2);await mouse('mouseReleased',down,2);
  }
  return {name,live,paintMs,releaseCost:performance.now()-tRelease,down,move};
}
function assess(name,before,live,after,read) {
  const intended=changes.includes(name);
  const expected=name==='double'?100:intended?live.master:before.master;
  assert.ok(!before.editing&&!after.editing);
  assert.ok(live.editing&&live.master!==before.master,'no live motion '+name);
  const recent=p=>p.updates.filter(t=>!before.updates.some(old=>old.id===t.id));
  assert.equal(recent(live).length,0,'premature write');
  comparePeak(after.master,expected);comparePeak(read.live.params.master,expected);
  const sent=recent(after);
  assert.equal(sent.length,Number(intended),'unexpected update count');
  for(const t of sent){assert.equal(t.code,'');assert.equal(t.uid,before.owner[5]);assert.ok(!t.query);}
  if(name==='fine')assert.ok(Math.abs(live.master-before.master)<=6);
  return {value:expected,updates:sent};
}
function sameInstance(v,init) {
  assert.equal(v.frame,init.frame);assert.ok(v.live&&v.live.active);
  for(const key of ['uid','id','preset','inF','outF','a','b','anchor','frames','enhanced'])assert.deepEqual(v.live[key],init.live[key],key);
}
function commandGuard(h,init,value,cmd) {
  assert.ok([16,2035].includes(cmd));assert.ok(Number.isSafeInteger(init.live.id));
  assert.ok(Number.isSafeInteger(init.frame));grid(value);
  const q=h.literal;
  return 'if(!p.activeItem||p.activeItem.id!==2||c.numLayers!==48||p.renderQueue.rendering||app.version!=="27.0x78"||g.DoveContent!=='+q(h.cfg.content)+'||Math.round(c.time/fd)!=='+init.frame+')throw Error("wrong fixture");'+
   'var hit=null;for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(l.id==='+init.live.id+'&&g.DoveBridge.isBridge(l)&&l.enabled)hit=g.DoveBridge.metadata(l);}'+
   'if(!hit||hit.uid!=='+q(init.live.uid)+'||hit.preset!=="flash"||hit.params.master!=='+value+')throw Error("stale target");'+
   'var v=c.openInViewer();if(!v||v.setActive()===false)throw Error("viewer unavailable");app.executeCommand('+cmd+');return {cmd:'+cmd+'};';
}
async function run(h,tag,mode='inspect',frame=155) {
  assert.match(tag,/^[a-zA-Z0-9_-]{1,42}$/);assert.ok(['inspect','cancel','exercise','history'].includes(mode));
  assert.ok(Number.isSafeInteger(frame)&&frame>=0&&frame<1016);
  const {out,cfg,id}=h;
  assert.equal(id,'ae501');assert.equal(cfg.run,id);assert.equal(cfg.output,out);
  assert.equal(cfg.fixture,path.join(out,'fixture.aep'));assert.equal(cfg.proof,path.join(out,'pending'));
  assert.equal(path.basename(cfg.extension),'DoveRustLab_'+id);assert.match(cfg.content,/^[a-f0-9]{8,64}$/i);
  assert.ok(fs.existsSync(path.join(out,'layer-signature.txt')),'requires original layer baseline');
  const dir=path.join(cfg.proof,'history',cfg.content),file=path.join(dir,'studio-input-'+tag+'.json');
  fs.mkdirSync(dir,{recursive:true});
  const r={id,content:cfg.content,tag,mode,frame,start:new Date().toISOString(),steps:[],history:[],pass:false};
  const write=()=>fs.writeFileSync(file,JSON.stringify(r,null,2)+'\n');
  fs.writeFileSync(file,JSON.stringify(r),{flag:'wx'});
  const settle=()=>h.until(stable,90000);
  async function inspect() {await settle();return h.js(readExpr);}
  try {
    await settle();
    const state=await h.ready();
    assert.equal(state.ae,'27.0x78');assert.equal(state.instances.length,1);
    assert.equal(state.frame,frame);assert.equal(state.layers,48);assert.equal(state.comp,2);
    const init=r.before=await h.details();
    assert.equal(init.frame,frame);assert.ok(init.live&&init.live.active&&init.live.uid);
    assert.equal(init.live.preset,'flash');assert.equal(init.live.params.master,100);
    assert.equal(state.instances[0].id,init.live.id);assert.equal(state.instances[0].uid,init.live.uid);
    r.source=await h.signature();
    await h.js('document.querySelector('+JSON.stringify(rangeSelector)+').scrollIntoView({block:"nearest"})');
    const start=r.panel=await inspect();
    validatePanel(start,init,cfg);assert.equal(start.master,100);
    const values=[100],owner=start.owner;
    write();
    const sequence=mode==='inspect'?[]:mode==='cancel'?baseCases:baseCases.concat(edits);
    for(const name of sequence){
      const before=await inspect();validatePanel(before,init,cfg,owner);
      const current=await h.details();sameInstance(current,init);
      comparePeak(before.master,values.at(-1));comparePeak(current.live.params.master,before.master);
      r.issuing={name,index:r.steps.length,master:before.master};
      write();
      const trace=await drive(h,name,before);
      const step={...trace,before};r.steps.push(step);write();
      await h.wait(300);
      const after=step.after=await inspect();
      const read=step.read=await h.details();
      write();sameInstance(read,init);
      validatePanel(trace.live,init,cfg,owner);validatePanel(after,init,cfg,owner);
      const checked=step.result=assess(name,before,trace.live,after,read);
      if(checked.updates.length)values.push(checked.value);
      delete r.issuing;write();
    }
    r.values=values;
    if(mode==='history') {
      assert.equal(values.length,5);assert.equal(values.at(-1),100);
      let value=100;
      for(const [cmd,list] of [[16,values.slice(0,-1).reverse()],[2035,values.slice(1)]]){
        for(const want of list){
          const previous=await h.details();sameInstance(previous,init);comparePeak(previous.live.params.master,value);
          r.issuing={cmd,value,want};write();
          const receipt=await h.probe(commandGuard(h,init,previous.live.params.master,cmd));
          assert.equal(receipt.cmd,cmd);
          const after=await h.details();
          r.history.push({cmd,value,want,actual:after.live&&after.live.params.master});write();
          sameInstance(after,init);comparePeak(after.live.params.master,want);
          value=want;delete r.issuing;write();
        }
        await h.focus();
        await h.until('Math.fround(DovePanelInfo().params.master)===Math.fround('+value+')&&'+stable,90000);
      }
    }
    await settle();
    const end=r.after=await h.details();
    assert.deepEqual(end,init);assert.equal(await h.signature(),r.source);
    const p=await inspect();validatePanel(p,init,cfg,owner);assert.equal(p.master,100);
    assert.deepEqual(h.errors,[]);
    r.pass=true;r.finished=new Date().toISOString();write();
    return r;
  }catch(e){r.error=e.stack;write();throw e;}
}
module.exports={run,plan,drive,assess,validatePanel,sameInstance,commandGuard,baseCases,edits,changes,readPanel};
if(require.main===module){
  assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
  assert.equal(process.argv[2],'ae501');
  const h=require('./controls.cjs');
  h.main(async()=>{
    const result=await run(h,process.argv[3],process.argv[4],Number(process.argv[5]||155));
    console.log('Verified',result.tag,result.mode,'gestures',result.steps.length,'values',result.values,'history',result.history.length);
  });
}
