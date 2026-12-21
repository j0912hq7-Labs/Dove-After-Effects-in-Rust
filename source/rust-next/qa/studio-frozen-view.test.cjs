'use strict';
// Read only. Explicit review mode requires ae501's archived files and proof log.
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const tool=require('./studio-frozen-view.cjs'),d=require('./studio-assets.cjs'),{build}=require('./studio-frozen-probe.cjs');
const review=process.env.DOVE_STUDIO_LAYOUT==='review'?test:test.skip;
const root=path.dirname(d.base),locate=(tag,f='layout.json')=>path.join(root,'frozen-'+tag,f);
const report=tag=>d.read(locate(tag));
const src=tool.inspect.toString();
const points=[[620,414],[330,620],[420,620],[520,620],[900,680]];
const original=['adjust01','plain01','mask01','glitch01','chain01','keys02'],later=['fix01','iso02','mapped01'];
const hash=key=>d.sha(fs.readFileSync(key));
function loadDemo(override={}){
 const source=tool.frozen('ae501','3cba135b');
 const mapped=build(source.media,source.identity,tool.schemas(source.media));
 const win={location:{hostname:'127.0.0.1',search:'?preview=1'},...override};
 vm.runInNewContext(mapped.data.toString(),{window:win,setTimeout:f=>f()},{timeout:1800});
 return win.DoveDemoHost;
}
test('inspection reads layout without host calls or document writes',()=>{
 a.doesNotMatch(src,/\b(?:setAttribute|dispatchEvent|evalScript|exec|callHost|postMessage|addEventListener|scrollIntoView|setTimeout|setInterval|alert|focus|click|request|remove|appendChild|nudge|confirm)\s*\(/);
 a.doesNotMatch(src,/\.value\s*=(?!=)|\.style\s*[.=]|\.classList\.(?:add|remove|toggle)|document\.write/);
 a.match(src,/elementFromPoint/);a.match(src,/getBoundingClientRect/);
 const qa=fs.readFileSync(require.resolve('./studio-frozen-view.cjs'),'utf8');
 a.match(qa,/a\.equal\(before,after/);a.match(qa,/a\.equal\(view\.pending,0\)/);
 a.match(qa,/a\.equal\(view\.content,content\)/);a.match(qa,/a\.equal\(cfg\.installed\[k\],sha,k\)/);
});
test('inspection accepts an empty library without creating a layer or focus',()=>{
 const page=Object.freeze({getBoundingClientRect(){return {top:53,bottom:525};},scrollTop:0,clientHeight:472,scrollHeight:700,scrollWidth:330,clientWidth:330});
 const doc=Object.freeze({hidden:false,activeElement:null,documentElement:{scrollWidth:330},
  querySelector:()=>null,querySelectorAll:()=>[],getElementById:k=>k==='page-library'?page:null});
 const r=vm.runInNewContext('('+src+')()',{document:doc,window:{matchMedia:()=>({matches:true})},
  innerWidth:330,innerHeight:620,devicePixelRatio:2,DovePanelInfo:()=>({page:'library',stack:[]}),DoveStudioState:()=>({})});
 a.equal(r.focus,null);a.equal(r.fields.length,0);a.equal(r.viewport.height,472);a.equal(r.viewport.max,228);a.equal(r.roll,true);
});
test('demo modification is blocked on unexpected builds',()=>{
 a.throws(()=>build(new Map(),{content:'00000000'},{}));
 a.throws(()=>build(new Map(),{content:'3cba135b'},{}));
});
review('reconstructs exact 102 files with one frozen source ID and no extra browser scripts',()=>{
 const {identity,media}=tool.frozen('ae501','3cba135b');
 a.equal(identity.seal,'ac20f8257d57925ab989182e7441fff90d006f79e3ff4c145aaacc533cd6415e');
 a.equal(media.size,102);for(const [k,b]of media)a.equal(d.sha(b),identity.snap[k]);
 for(const tag of [...original,...later]){
  const r=report(tag),browser=d.read(locate(tag,'studio-frozen-suite-assets.json'));
  a.deepEqual(r.frozen.snap,identity.snap);a.equal(r.profile.unchanged,true);
  a.equal(r.errors.length,0);a.equal(r.frozen.seal,identity.seal);
  const checks={...identity.snap};
  if(original.includes(tag)){a(!r.delta&&!r.mapping);}else{
   a.equal(r.delta.key,'js/heritage.js');checks[r.delta.key]=r.delta.sha;
   if(tag==='mapped01'){
    a.equal(r.mapping.key,'js/demo-host.js');checks[r.mapping.key]=r.mapping.sha;
   }else a(!r.mapping);
  }
  a.equal(Object.keys(browser.assets).length,39);
  for(const [key,item]of Object.entries(browser.assets))a.equal(item.sha256,checks[key],tag+' '+key);
 }
});
review('exact mounted 5.1 and adapter data. Protect appears only for a masked fixture',()=>{
 const src=tool.frozen('ae501','3cba135b'),reg=tool.schemas(src.media);
 a.equal(reg.fxOrder.length,37);a.equal(reg.adapters.order.length,40);
 a.deepEqual(reg.plain.defs.map(x=>x[0]),['count','frames','axis','bandPace']);
 a.deepEqual(reg.mask.defs.map(x=>x[0]),['count','frames','axis','bandPace','bandProtect']);
 a.deepEqual(reg.mask.params,{count:8,frames:3,axis:0,bandPace:0,bandProtect:85});
 a.equal(reg.fxOrder.filter(x=>/^gl-/.test(x)).length,12);
 const info=build(src.media,src.identity,reg);a.deepEqual(info.delta,report('mapped01').mapping);
});
review('probe rejects any active CEP, Rust, remote host or non-preview tab',()=>{
 for(const patch of [{__adobe_cep__:{}},{DoveRust:{}},{location:{hostname:'localhost',search:'?preview=1'}},{location:{hostname:'127.0.0.1',search:''}}])a.throws(()=>loadDemo(patch),/isolated layout demo/);
});
review('selected bridge only, stale explicit ID rejected, correct per-layer adapter readback',async()=>{
 const host=loadDemo(),send=host.request;
 const create=(id,stack=true,extra={})=>send('apply',{preset:{id,name:id},stack,params:{},...extra});
 const first=await create('flash'),second=await create('pip');
 await send('select',{targetId:first.targetId});
 await a.rejects(create('timeslice',false,{replaceSelected:true,targetId:999}),/演示层已变化/);
 const next=await create('timeslice',false);
 a.equal(next.targetId,first.targetId);a.equal(next.adapter.params.bandPace,0);
 a.equal(next.params.frames,3);a.equal(next.params.count,8);a.equal(next.params.bandProtect,undefined);
 const edit=await send('update',{targetId:first.targetId,params:{bandPace:-42}});
 a.equal(edit.params.bandPace,-42);a.equal(edit.adapter.params.bandPace,-42);
 const top=await send('select',{targetId:second.targetId});
 a.equal(top.preset,'pip');a.equal(top.adapter,undefined);a.equal(top.params.bandPace,undefined);
 const fx=await send('stack',{fx:'gl-vhs-tracking'});a.equal(fx.fx,'gl-vhs-tracking');a.equal(fx.params.signalLocks,0);
});
review('browser fixture. Five layouts retain the first controls, picture, track and precise number',()=>{
 for(const [tag,id,keys] of [
  ['adjust01','flash',['master','flash','bloom']],
  ['adjust01','pip',['master','winSize','winHold','winZoom','softness']],
  ['plain01','timeslice',['master','frames','bandPace','count']],
  ['mask01','timeslice',['master','frames','bandPace','bandProtect','count']]]){
  const r=report(tag);a.equal(r.failures.length,0);
  const v=r.views.filter(x=>x.id===id);
  a.deepEqual(v.map(x=>x.state.size.slice(0,2)),points);
  for(const row of v){
   a.deepEqual(row.summary.first,keys);a.equal(row.state.controls['#live'].full,true);a.equal(row.state.controls['.track'].full,true);
   a.equal(row.state.viewport.overflow,0);a.equal(row.summary.scroll,0);
   a(fs.statSync(locate(tag,row.name+'.png')).size>2000);
  }
  const edit=r.interaction.find(x=>x.id===id&&x.key);
  a.equal(edit.after,'73.125');a(edit.steps.every(x=>x.same&&x.focus.rect.full&&x.focus.rect.hit));
  a.deepEqual(edit.steps.slice(-3).map(x=>x.screen[2]),[1.5,2,1]);
 }
});
review('all twelve signal cards expose every expanded channel control at each size',()=>{
 const r=report('glitch01');a.equal(r.failures.length,0);
 const ids=r.views.filter(x=>x.kind==='closed').map(x=>x.id);
 a.equal(new Set(ids).size,12);
 for (const id of ids){
  const v=r.views.filter(x=>x.id===id&&x.kind==='signal');
  a.deepEqual(v.map(x=>x.state.size.slice(0,2)),points);
  for(const x of v){const s=x.summary.signal;a(s.open);a.equal(s.buttons,17);a.equal(s.visible,17);a.equal(s.clipped,0);}
 }
});
review('separates stock demo wrong target from corrected demo and does not count host renders',()=>{
 const old=report('chain01'),probe=report('mapped01');
 a.equal(old.failures.length,1);a.equal(probe.failures.length,0);
 a.deepEqual(old.demoReplacement,{wanted:100,actual:[101],g2:101,limitedToDemo:true});
 a.deepEqual(probe.demoReplacement,{wanted:100,actual:[100],g2:101,limitedToDemo:true});
 for(const r of [old,probe])a(r.scope.includes('demo host only'));
});
review('five reproducible keyboard failures resolved, retired same-type instances remain inert',()=>{
 const bad=report('keys02'),fixed=report('fix01'),isolation=report('iso02');
 a.equal(bad.failures.length,5);a.equal(fixed.failures.length,0);a.equal(isolation.failures.length,0);
 for(const r of [bad,fixed]){
  const actions=r.interaction.filter(x=>x.start);a.equal(actions.length,5);
  for(const x of actions){
   a.equal(x.path.length,20);a.equal(x.before.focus,true);a.equal(x.after.locked,'true');
   a.equal(x.after.tag,r===bad?'BODY':'BUTTON');a.equal(x.next.param,r===bad?'amount':'scanlines');
  }
 }
 a.equal(isolation.checks.length,32);a.equal(isolation.checks.filter(x=>x.key.includes('stale instance inert')).length,2);
 const base=path.join(root,'atlas-review','focus01'),e=d.read(path.join(base,'identity.json'));
 a.equal(hash(path.join(base,'before-runtime.js')),e.hashes[1]);a.equal(hash(path.join(base,'runtime.js')),e.after[1]);
 a.equal(fixed.delta.sha,e.after[1]);a.equal(isolation.delta.sha,e.after[1]);a.equal(fixed.delta.otherBytes,e.base);
});
