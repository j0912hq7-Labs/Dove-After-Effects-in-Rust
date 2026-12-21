'use strict';
const {edit}=require('../tests/host-harness.cjs');
const {forCapture}=require('../tests/smooth-fixture.cjs');
const schema=require('./heritage-schema.cjs');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
function init(templates=false){
  const h=edit();
  if(templates){
    const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
    const panel=read('heritage-ui.js').replace('/*__DATA__*/{}',()=>JSON.stringify(schema))
      .replace('/*__GUIDE__*/',()=>read('gradient-controls.js'))
      .replace('/*__LAYOUT__*/',()=>read('heritage-layout.js'));
    vm.runInContext(panel,h.context,{filename:'ui'});
    for(const file of ['heritage-writer.jsx','heritage-moves.jsx'])vm.runInContext(read(file),h.context,{filename:file});
  }else{
    h.load('../js/heritage.js'); h.load('heritage.jsx');
  }
  h.load('stack.jsx');h.load('adapter33.jsx');h.load('host.jsx');
  h.select();h.c.time=2;h.context.AutoOrientType={NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};
  return h;
}
function make(h,id,extra={},options={}){
  const d=h.g.DoveHeritage.data.transitions[id],values=h.g.DoveHeritage.defaults(d);
  const request={compId:h.c.id,atCti:true,frames:12,scope:'full',stack:true,preset:{id,name:d.name},params:values,pair:!!d.pair,adapter:id,picture:d.requiresAnalysis?'sequence':'stills',...extra};
  const prep=h.dispatch('prepare',request);
  if(!prep.ok||prep.data.done)return {req:request,prep,result:prep};
  const job=prep.data.data.job;
  h.flushFrames();h.panelStills(job,{depth:false});
  const data=job.rawSequence?undefined:forCapture(h,job);
  if(options.alterData)options.alterData(data,h,job);
  const result=h.dispatch('build',{job:job.id,compId:h.c.id,params:request.params,preset:request.preset,adapter:id,data});
  const session={req:request,prep,result,job};
  if(result.ok){
    const layer=h.c._layers.find(x=>x.id===result.data.targetId);
    const m=h.g.DoveBridge.metadata(layer);
    Object.assign(session,{layer,meta:m,fx:h.project.itemByID(m.adapter.assets.fx),out:h.project.itemByID(m.adapter.out)});
  }
  return session;
}
module.exports={init,make,schema};
if(require.main===module) {
  for(const d of Object.values(schema.transitions)){
    const h=init(process.argv.includes('--templates'));
    const trial=make(h,d.id,process.argv.includes('--layer')?{scope:'layer'}:{});
    if(!trial.result.ok){console.error('FAIL',d.id,trial.result);process.exitCode=1;break;}
    const {result:r,meta:m,job:j,layer,fx}=trial;
    const f=d.defs.find(a=>a[0]!=='facetCount'&&a[0]!=='facetSeed');
    const change=h.dispatch('update',{compId:h.c.id,targetId:r.data.targetId,params:{[f[0]]:f[2]===f[4]?f[3]:f[2]}});
    if(!change.ok){console.error('FAIL',d.id,'update',change);process.exitCode=1;break;}
    const del=h.dispatch('remove',{compId:h.c.id,targetId:r.data.targetId});
    if(!del.ok){console.error('FAIL',d.id,'remove',del);process.exitCode=1;break;}
    console.log('PASS',d.id,m.adapter.stream?.kind||j.picture,j.rawSequence?'normal':'',fx.numLayers);
  }
}
