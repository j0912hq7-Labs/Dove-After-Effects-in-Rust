'use strict';
// Reproduce the old defects and measure the new behavior with the same data.
// Run with a single new label. Read/writes are limited to the repo and its QA inventory.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {scene,good,digest,mutate,ulp,failOnce,captureChange}=require('./ownership-fixture.cjs');
const l=require('../inventory/legacy-data.cjs');
const amounts=[7,7.1,40,.001,99.99,6];
const files=['Dove/jsx/bridge.jsx','Dove/jsx/live.jsx','Dove/jsx/host.jsx','Dove/jsx/rust-host.jsx','Dove/jsx/roto.jsx','Dove/js/envelope-math.js','qa/ownership-fixture.cjs','qa/ownership-offline.cjs'];
function amplitudes(){
 const s=scene(),r=[];
 for(const a of amounts){
  const v=good(s.update(s.read().sig,a)),peak=s.k.keyValue(s.peak);
  const managed=s.m().envelope.managedKeys;
  const exact=managed.every((k,i)=>k.role==='peak'||(k.rawBinary&&k.rawBinary.mantissa*2**k.rawBinary.exponent===s.k.keyValue(i+1)));
  r.push({a,peak,expected:Math.fround(a),state:v.envelope.state,pendingSync:v.envelope.pendingSync,exact,
   pass:exact&&peak===Math.fround(a)&&v.envelope.peak===peak&&!v.envelope.pendingSync&&v.envelope.state==='linked'});
 }
 return r;
}
function shoulder(direction){
 const s=scene();
 // Bypass any panel-side rounding. The original probe also measured the stored float via AE.
 s.k.setValueAtKey(s.peak,.001);good(s.action('syncEnvelope',s.read().sig));
 const b=s.read(),v=s.k.keyValue(s.mirror),want=ulp(v,direction);s.k.setValueAtKey(s.mirror,want);
 const x=s.read(),after=s.take(),rejected=s.update(b.sig,6),veto=s.update(x.sig,6);
 return {direction,v,want,stored:s.k.keyValue(s.mirror),state:x.envelope.state,code:rejected.code,refused:veto.code,
  pass:!b.envelope.pendingSync&&b.envelope.state==='linked'&&x.envelope.state==='custom'&&v!==want&&s.k.keyValue(s.mirror)===want&&
   x.sig!==b.sig&&rejected.code==='TARGET_CHANGED'&&veto.code==='CUSTOM_CURVE'&&digest(after)===digest(s.take())};
}
function identities(){
 const s=scene(),h=s.h,host=h.g.DoveRustHost,b=s.read(),one=host.epoch();
 h.project.file=new h.File('/virtual/own-B.aep');
 const moved=s.read(),two=host.epoch();
 mutate(s,'root');const after=s.read(),three=host.epoch(),before=s.take(),old=s.update(moved.sig,19);
 return {sig:[b.sig,moved.sig,after.sig],resourceEpoch:[one,two,three],code:old.code,
   pass:b.sig===moved.sig&&after.sig!==moved.sig&&new Set([one,two,three]).size===3&&old.code==='TARGET_CHANGED'&&digest(before)===digest(s.take())};
}
function conflict(kind){
 const s=scene();
 if(kind==='ease')mutate(s,'type');
 const b=s.read(),layer=mutate(s,kind),before=s.take(),sig=kind==='lock'?b.sig:
   good(s.h.dispatch('read',{targetId:layer.id,compId:s.h.c.id})).sig;
 const q=s.h.dispatch('update',{compId:s.h.c.id,targetId:layer.id,expectSig:b.sig,params:{flow:73}});
 return {kind,changed:sig!==b.sig,ok:q.ok,code:q.code||'',same:digest(before)===digest(s.take()),
  pass:!q.ok&&q.code===(kind==='lock'?'LOCKED_LAYER':'TARGET_CHANGED')&&digest(before)===digest(s.take())};
}
function stale(){
 const s=scene(),sig=s.read().sig,before=s.take(),original=s.k.keyValue;
 s.k.keyValue=function(){throw new Error('unreadable native property')};
 let signature,req;
 try{
   try{signature=s.h.g.DoveLive.envelopeText(s.l)}catch(e){signature='failed'}
   req=s.update(sig,6);
 }finally{s.k.keyValue=original}
 return {value:signature,code:req.code,pass:signature==='failed'&&!req.ok&&req.code==='TARGET_UNREADABLE'&&digest(before)===digest(s.take())};
}
function motions(){
 const s=scene(),before=digest(s.animation()),record=[];
 for(const [kind,n] of [['panel',3],['native',6],['panel',0],['native',3]]){
   if(kind==='panel')good(s.update(s.read().sig,n));else s.k.setValueAtKey(s.peak,n);
   const frozen=digest(s.take()),x=s.read(),y=s.read(),unchanged=frozen===digest(s.take());
   const linked=kind==='native'?good(s.action('syncEnvelope',y.sig)).envelope:y.envelope;
   record.push({kind,n,peak:x.envelope.peak,pending:x.envelope.pendingSync,linked:linked.state,unchanged,
    pass:x.envelope.peak===n&&x.envelope.pendingSync===(kind==='native')&&linked.state==='linked'&&!linked.pendingSync&&unchanged&&before===digest(s.animation())});
 }
 return record;
}
function report(){
 const rows={G01:amplitudes(),G02:[shoulder(-1),shoulder(1)],G03:[],G04:[],G05:[stale()],G06:[identities()],G07:[],
  A05:motions(),A08:['value','time','delete','text','enabled','type','ease','label','lock','copy','name'].map(conflict)};
 for(const k of ['mid','disabled','comment','mismatch']){
  const v=failOnce(scene(),k);v.pass=v.thrown&&!v.ok&&v.comment&&v.sameAnimation&&v.enabled&&
   (k==='mismatch'?!v.rolledBack&&v.unknown:v.rolledBack&&!v.unknown&&v.keys&&v.label===9);
  rows[k==='mid'||k==='disabled'?'G03':'G04'].push(v);
 }
 for(const k of ['clean','start','stretch','switch','remap','content','transform']){
  const v=captureChange(k),expected=k==='content'||k==='transform'?'SOURCE_CHANGED':'SHOT_CHANGED';
  v.pass=v.stage==='commit'&&(k==='clean'?v.reached:!v.reached&&!v.ok&&v.code===expected);
  rows.G07.push(v);
 }
 const totals=Object.fromEntries(Object.entries(rows).map(([k,r])=>[k,{all:r.length,pass:r.filter(t=>t.pass).length}]));
 return {mode:'offline fixture',sources:Object.fromEntries(files.map(n=>[n,l.sha(path.resolve(__dirname,'..',n))])),rows,totals};
}
function write(label){
 A.match(label,/^[a-z][a-z0-9_-]{0,36}$/);
 const dest=path.join(l.out,'ownership'),r=report(),file=path.join(dest,label+'-'+digest(r).slice(0,12)+'.json');
 fs.mkdirSync(dest,{recursive:true});const str=JSON.stringify(r,null,2)+'\n';
 if(fs.existsSync(file))A.equal(l.read(file),str);else fs.writeFileSync(file,str,{flag:'wx'});
 console.log(JSON.stringify({file,totals:r.totals}));
}
module.exports={amplitudes,shoulder,identities,conflict,stale,motions,report};
if(require.main===module)write(process.argv[2]);

