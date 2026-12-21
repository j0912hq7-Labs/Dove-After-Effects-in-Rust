/* Verify the original multi-channel inspector remains interactive on a
   narrow panel, including retained lock bits, history and native updates. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {definitions,install}=require('./catalog-tables.cjs');
function instrument() {
  const send=DoveDemoHost.request;
  window.channelUpdates=[];
  DoveDemoHost.request=function(action,payload){
    if(action==='update')channelUpdates.push({id:payload.targetId,params:{...payload.params}});
    return send.apply(this,arguments);
  };
}
function sample(){
  const $=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s));
  const rows=all('.studio-channel');
  const group=rows[0].closest('.group'), params=DovePanelInfo().params;
  const channels={};const issues=[];
  for(const r of rows){
    const id=r.dataset.param, value=params[id], label=r.querySelector('label'), range=r.querySelector('input[type=range]');
    const lock=r.querySelector('[aria-pressed]'), number=r.querySelector('input.val');
    channels[id]={value,display:number.value,lock:lock.getAttribute('aria-pressed'),name:range.getAttribute('aria-label')};
    if (Number(range.value)!==value || !channels[id].name)issues.push('value / label '+id);
    if (lock.getBoundingClientRect().right>range.getBoundingClientRect().left+1 || range.getBoundingClientRect().right>number.getBoundingClientRect().left+1)
      issues.push('overlap '+id);
    if(label.clientWidth<label.scrollWidth-1 || range.getBoundingClientRect().width<36)issues.push('layout '+id);
    if(!lock.getAttribute('aria-label')||!lock.title)issues.push('lock '+id);
  }
  return {channels,seed:params.signalSeed,locks:params.signalLocks,rate:params.signalRate,
    target:DoveStudioState().bound.targetId,updates:channelUpdates.length,
    undo:!group.querySelector('.curve-chips button:nth-child(1)').disabled,
    redo:!group.querySelector('.curve-chips button:nth-child(2)').disabled,
    reset:!group.querySelector('.studio-reset').disabled,issues};
}
require('./edge.cjs').run(async p=>{
  const {js,size,wait,shot,click,until,key,type}=p;
  const out={browser:p.browserVersion,source:'DoveDemoHost with real JSX stack definitions. No native video or render.',checks:[]};
  function save(){
    fs.writeFileSync(path.join(p.evidence,'channels.json'),JSON.stringify(out,null,2)+'\n');
  }
  const field=async(sel,text)=>{
    await click(sel+' input.val');await js('document.activeElement.select()');await type(text);await key('Enter');
  };
  async function check(name,fn) {
    await wait(135);await until('!DoveStudioState().busy && !DoveStudioState().editing');
    const state=await js('('+sample.toString()+')()');
    console.log(name,state.updates,state.issues);
    const ok=!!fn(state);
    out.checks.push({name,...state,ok});save();
    assert.deepEqual(state.issues,[],name);
    assert.ok(ok,name+': '+JSON.stringify(state));
    return state;
  }
  const group='.group:has(.studio-channel)', lock='[data-param="rgb_split"] [aria-pressed]';
  const tools=group+' .curve-chips';
  const scroll=()=>js('document.querySelector('+JSON.stringify(group)+').scrollIntoView({block:"start"})');
  await size(330,660);
  await js('('+install.toString()+')('+JSON.stringify(definitions())+')');
  await js('('+instrument.toString()+')()');
  await click('#cardSearch'); await type('rgb_prism_tear');
  await until('document.querySelector("[data-card=fx-rgb_prism_tear]")?.getClientRects().length');
  await click('[data-card=fx-rgb_prism_tear]');
  await until('DoveStudioState().bound?.preset==="fx-rgb_prism_tear" && !DoveStudioState().busy');
  if(await js('DovePanelInfo().page!=="adjust"'))await click('[data-page=adjust]');
  await wait(2200);await scroll();
  await shot('channels-initial');
  const initial=await check('eight channel rows',s=>Object.keys(s.channels).length===8 && !s.locks && !s.updates && !s.undo);
  await click(lock);
  const locked=await check('lock first channel',s=>s.channels.rgb_split.lock==='true' && s.locks===1 && s.updates===1 && s.undo);
  await click(tools+' button:nth-child(3)');
  const random=await check('random preserves lock and value',s=>s.locks===1 && s.seed!==initial.seed && s.channels.rgb_split.value===locked.channels.rgb_split.value && s.updates===2);
  await click(tools+' button:nth-child(1)');
  await check('undo random only',s=>s.seed===initial.seed && s.locks===1 && s.redo && s.updates===3);
  await click(tools+' button:nth-child(2)');
  const replay=await check('redo same mix',s=>s.seed===random.seed && s.locks===1 && !s.redo && s.updates===4);
  assert.deepEqual(replay.channels,random.channels);
  await click(lock);
  await check('unlock and retain controls',s=>!s.locks && s.updates===5 && s.channels.rgb_split.lock==='false');
  await field('[data-param="rgb_split"]','67');
  const edited=await check('manual channel',s=>s.channels.rgb_split.value===67 && s.reset && s.updates===6);
  await scroll(); await shot('channels-edit');
  await click(group+' .studio-reset');
  const restored=await check('one reset for visible channels',s=>!s.reset && !s.locks && s.seed===edited.seed && s.updates===7);
  assert.deepEqual(restored.channels,initial.channels);
  for(const [w,h,ratio] of [[420,720,2],[520,640,1],[620,414,1],[900,800,1.5]]) {
    await size(w,h,ratio);await scroll();
    await check('channels fit '+w,s=>s.target===initial.target && s.updates===7);
  }
  out.writes=await js('channelUpdates');
  assert.ok(out.writes.every(w=>w.id===initial.target));
  save();
}).catch(e=>{console.error(e);process.exitCode=1;});
