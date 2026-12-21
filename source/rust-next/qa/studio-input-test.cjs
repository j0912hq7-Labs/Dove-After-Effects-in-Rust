/* Local test of the real input driver against a fresh headless preview.
   The layer identities, Rust receipt list, AE history and timing are
   simulated. This file never loads controls.cjs or connects to CEP. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const suite=require('./studio-input.cjs');
function install(content,uid) {
  const real=DoveDemoHost.request,seen=[];
  window.inputTestOwner=function(){
    const s=DoveStudioState();
    return {...s,session:'isolated',projectKey:'copy',frame:155,compId:2,bound:{...s.bound,uid,compId:2}};
  };
  window.inputTestRust={details:()=>({content,alive:true,pending:0,timings:seen.slice()})};
  DoveDemoHost.request=function(action,payload){
    if(action==='update')seen.push({id:'u'+seen.length,action,uid,code:'',query:false,value:payload.params.master});
    return real.apply(this,arguments);
  };
}
require('../studio-test/edge.cjs').run(async p=>{
  const folder=path.join(p.evidence,'offline-input'),content='0b0c0d0e',uid='fixture-only';
  fs.mkdirSync(folder,{recursive:false});
  fs.writeFileSync(path.join(folder,'layer-signature.txt'),'isolated',{flag:'wx'});
  await p.size(620,414);await p.click('[data-card=flash]');
  await p.until('DovePanelInfo().bound&&!DoveStudioState().busy&&!DovePanelInfo().progress');
  if(await p.js('DovePanelInfo().page!=="adjust"'))await p.click('[data-page=adjust]');
  await p.until('!!document.querySelector(".focus-controls [data-param=master] input.val")');
  await p.js('('+install.toString()+')('+JSON.stringify(content)+','+JSON.stringify(uid)+')');
  const target=await p.js('DoveStudioState().bound.targetId');
  const cfg={run:'ae501',output:folder,fixture:path.join(folder,'fixture.aep'),proof:path.join(folder,'pending'),extension:'DoveRustLab_ae501',content};
  const wrap=expr=>'((DoveRust,DoveStudioState)=>('+expr+'))(window.inputTestRust,window.inputTestOwner)';
  const values=[100],commands=[];
  let cursor=0;
  const details=async()=>{
    const seen=await p.js('inputTestRust.details().timings');
    while(values.length<=seen.length){values.push(seen[values.length-1].value);cursor++;}
    return {frame:155,live:{id:target,uid,active:true,preset:'flash',params:{master:values[cursor]}}};
  };
  const at={id:'ae501',cfg,out:folder,literal:JSON.stringify,errors:[],wait:p.wait,call:p.call,
    js:expr=>p.js(wrap(expr)),until:(expr,t)=>p.until(wrap(expr),t),details,signature:async()=>'originals',focus:async()=>{},
    ready:async()=>({ae:'27.0x78',instances:[{id:target,uid}],frame:155,comp:2,layers:48}),
    async probe(code){
      const context={
        fd:1,c:{numLayers:48,time:155,layer:i=>({id:i===1?target:-i,enabled:true}),openInViewer:()=>({setActive:()=>true})},
        p:{activeItem:{id:2},renderQueue:{rendering:false}},
        g:{DoveContent:content,DoveBridge:{isBridge:l=>l.id===target,metadata:()=>({uid,preset:'flash',params:{master:values[cursor]}})}},
        app:{version:'27.0x78',executeCommand:k=>{assert.ok(k===16||k===2035);cursor+=k===16?-1:1;commands.push(k);}}
      };
      return vm.runInNewContext('(function(){'+code+'})()',context,{timeout:1500});
    }
  };
  const result=await suite.run(at,'offline','history');
  assert.ok(result.pass);assert.equal(result.steps.length,12);
  assert.equal(result.history.length,8);
  assert.deepEqual(commands,[16,16,16,16,2035,2035,2035,2035]);
  assert.deepEqual(values,result.values);
  assert.equal(values[0],100);assert.equal(values[4],100);
  assert.notEqual(values[1],values[2]);assert.notEqual(values[2],values[3]);
  assert.equal(cursor,4);
  const first=result.steps[0];
  assert.throws(()=>suite.assess('return',first.before,{...first.live,updates:[{id:'extra'}]},first.after,first.read),/premature/);
  assert.throws(()=>suite.sameInstance({frame:155,live:{...result.before.live,uid:'other'}},result.before));
  await assert.rejects(suite.run(at,'offline','history'),/EEXIST/);
  await assert.rejects(suite.run({...at,cfg:{...cfg,fixture:'unrelated.aep'}},'foreign','history'));
  let sent=0;
  await assert.rejects(suite.run({...at,call:async()=>{sent++;throw Error('missing reply');}},'timeout','history'),/missing reply/);
  assert.equal(sent,1);
  const stopped=JSON.parse(fs.readFileSync(path.join(cfg.proof,'history',content,'studio-input-timeout.json'),'utf8'));
  assert.equal(stopped.issuing.index,0);assert.equal(stopped.pass,false);
  assert.equal(commands.length,8);
  console.log('Local preview',result.steps.length,'steps',values,'simulated history',commands.length,'unknown reply attempts',sent);
}).catch(e=>{console.error(e.stack);process.exitCode=1;});
