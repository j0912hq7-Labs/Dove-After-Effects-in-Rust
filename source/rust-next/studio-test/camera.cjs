/* Real camera controls and demo transport. Replay their requests through
   host.jsx with a simulated app and camera object to count undo boundaries.
   This does not exercise the physical After Effects undo stack. */
'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {edit}=require('../tests/host-harness.cjs');
function replay(record) {
  const host=edit(), layer=host.A;
  let model=structuredClone(record.before);
  const trace=[], undo=[];
  Object.assign(host.g.DoveCamera,{
    isCam:l=>l===layer, isRig:()=>record.kind==='cam-rig',
    transaction(l,body){assert.equal(l,layer);trace.push('transaction');return body();},
    update(l,params){assert.equal(l,layer);trace.push('update');model=JSON.parse(JSON.stringify(params));return l;},
    info:l=>({compId:host.c.id,targetId:l.id,params:model,mode:record.kind})
  });
  Object.assign(host.context.app,{
    beginUndoGroup(label){trace.push('begin');undo.push({label,model:structuredClone(model)});},
    endUndoGroup(){trace.push('end');}
  });
  const reply=host.dispatch('update',{targetId:layer.id,compId:host.c.id,params:record.sent});
  assert.equal(reply.ok,true,JSON.stringify(reply));
  assert.deepEqual(trace,['transaction','begin','update','end']);
  assert.deepEqual(model,record.sent);
  assert.equal(undo.length,1);
  const previous=undo.pop();model=previous.model;
  assert.deepEqual(model,record.before);
  return {label:previous.label,trace,restored:true,scope:record.kind};
}
function instrument(w) {
  const host=w.DoveDemoHost, request=host.request;
  w.cameraEdits=[];
  host.request=function(action,payload){
    if(action==='update'){
      const l=host.comp.layers.find(layer=>layer.id===payload.targetId);
      w.cameraEdits.push({id:l.id,kind:l.kind,before:{...l.params},sent:{...payload.params}});
    }
    return request.apply(this,arguments);
  };
}
function snapshot(w) {
  const doc=w.document, info=w.DovePanelInfo(), $=s=>doc.querySelector(s);
  const group=a=>a && a.closest('.group').querySelector('.studio-reset');
  return {bound:info.bound,mode:info.mode,move:info.params,rig:info.rigParams,
    resetMove:!!group($('[data-param=amount]')) && !group($('[data-param=amount]')).disabled,
    resetLens:!!group($('[data-param=focal]')) && !group($('[data-param=focal]')).disabled,
    timeBtn:!!group($('[data-param=durationFrames]')),writes:w.cameraEdits.length,
    parentReset:typeof window.DoveResetGroup==='function' && window.DoveResetGroup===window.originalTransitionReset,
    iframeReset:typeof w.DoveCameraResetGroup==='function' && !w.DoveResetGroup};
}
require('./edge.cjs').run(async p=>{
  const {js,size,wait,shot,type,key,click,cameraClick,until}=p;
  const cam='document.getElementById("module-camera").contentWindow', doc=cam+'.document';
  const out={browser:p.browserVersion,source:'DoveDemoHost camera. Real host.jsx dispatch with stub camera, app, synthetic undo snapshots. No physical AE.',checks:[]};
  function save(){fs.writeFileSync(path.join(p.evidence,'camera.json'),JSON.stringify(out,null,2)+'\n');}
  async function check(name,expected,fn=()=>true) {
    await wait(205);
    const view=await js('('+snapshot.toString()+')('+cam+')');
    const ok=fn(view) && view.parentReset && view.iframeReset && !view.timeBtn && view.writes===expected;
    out.checks.push({name,...view,ok});save();
    console.log(name,view.writes,ok);
    assert.ok(ok,JSON.stringify(view));
    return view;
  }
  async function field(k,v){
    await cameraClick('[data-param="'+k+'"] .val');
    await js(doc+'.activeElement.select()');
    await type(String(v));await key('Enter');
  }
  await size(620,620);
  await js('window.originalTransitionReset=window.DoveResetGroup');
  await click('[data-page="camera"]');
  await until(cam+'?.DovePanelInfo?.()?.connected && '+cam+'.DoveStudio && '+doc+'.querySelectorAll(".studio-item").length===17');
  await wait(220);
  await js('('+instrument.toString()+')('+cam+')');
  await cameraClick('#cardSearch');await type('handheld');await wait(140);
  await cameraClick('[data-card="handheld"]');
  await until(cam+'.DovePanelInfo().bound && !'+cam+'.DovePanelInfo().progress');
  await click('[data-page="adjust"]');await until(cam+'.DovePanelInfo().page==="adjust"');
  await wait(1750);
  const initial=await check('camera defaults',0,s=>!s.resetMove && !s.resetLens && s.mode==='cam-move');
  await field('durationFrames',37);
  await check('independent duration',1,s=>s.move.durationFrames===37);
  await field('amount',65);
  await check('isolated move amount',2,s=>s.move.amount===65 && s.resetMove && !s.resetLens);
  await field('freq',3.5);
  await check('second move field',3,s=>s.move.freq===3.5 && s.resetMove);
  await field('focal',72);
  await check('lens writes to rig',4,s=>s.rig.focal===72 && s.resetLens && s.resetMove);
  await field('parallax',20);
  await check('second lens field',5,s=>s.rig.parallax===20 && s.rig.focal===72);
  await size(330,660);
  await js(cam+'.oldInspector='+doc+'.querySelector(".focus-controls");'+doc+'.querySelector("#page-adjust").scrollTop=0');
  await shot('camera-move-edited');
  await cameraClick('.focus-controls .studio-reset');
  const move=await check('one move reset',6,s=>s.move.amount===initial.move.amount && s.move.freq===initial.move.freq &&
    s.move.durationFrames===37 && !s.resetMove && s.resetLens && s.rig.focal===72 && s.rig.parallax===20);
  assert.equal(await js(cam+'.DoveCameraResetGroup('+cam+'.oldInspector)'),false);
  await check('reject stale move group',6);
  await js(doc+'.querySelector("[data-param=focal]").closest(".group").scrollIntoView({block:"start"})');
  await shot('camera-lens-edited');
  await cameraClick('.group:has([data-param=focal]) .studio-reset');
  const lens=await check('one rig reset from move',7,s=>s.rig.focal===initial.rig.focal && s.rig.parallax===initial.rig.parallax &&
    !s.resetLens && !s.resetMove && s.bound===initial.bound);
  assert.deepEqual(lens.move,move.move);
  await js(doc+'.querySelector("#page-adjust").scrollTop=0');
  await cameraClick('#layers .layer-chip:last-child');
  await until(cam+'.DovePanelInfo().mode==="cam-rig"');
  await field('focal',51);await check('direct rig focal',8,s=>s.rig.focal===51);
  await field('parallax',84);await check('direct rig parallax',9,s=>s.rig.parallax===84);
  await cameraClick('.group:has([data-param=focal]) .studio-reset');
  await check('one direct rig reset',10,s=>s.rig.focal===initial.rig.focal && s.rig.parallax===initial.rig.parallax && !s.resetLens);
  out.actions=await js(cam+'.cameraEdits');save();
  const resets=out.actions.filter((a,i)=>[5,6,9].includes(i));
  assert.deepEqual(resets.map(r=>r.kind),['cam-move','cam-rig','cam-rig']);
  assert.equal(resets[0].id,initial.bound);
  assert.notEqual(resets[1].id,resets[0].id);
  assert.equal(resets[1].id,resets[2].id);
  const delta=({before,sent})=>Object.keys(sent).filter(k=>JSON.stringify(sent[k])!==JSON.stringify(before[k])).sort();
  assert.deepEqual(resets.map(delta),[['amount','freq'],['focal','parallax'],['focal','parallax']]);
  out.undoSimulation=resets.map(replay);save();
  console.log('undo boundaries',out.undoSimulation);
}).catch(e=>{console.error(e);process.exitCode=1;});
