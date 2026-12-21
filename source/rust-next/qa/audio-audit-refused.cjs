'use strict';
// Deliberately bound to one observed AUDIO_RANGE refusal. Never retries an analysis or submits renders.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {guard}=require('./audio-audit-plan.cjs'),{sha,digest}=require('./audio-audit-predict.cjs');
const {caseInfo,fragment,healthy,stable,valid,panelExpr}=require('./audio-audit-live.cjs');
const now=()=>new Date().toISOString(),hash=x=>sha(Buffer.from(JSON.stringify(x)));
const load=f=>{guard(f);return JSON.parse(fs.readFileSync(f));};
const save=(p,x)=>fs.writeFileSync(p,JSON.stringify(x,null,2)+'\n',{flag:'wx'});
function original(dir){
 const id='ae501',content='3cba135b',which='tail',s=caseInfo(dir,id,content,which);
 const folder=path.join(dir,'live',id,content);assert.equal(fs.realpathSync(folder),folder);
 const key=name=>path.join(folder,'tail.'+name+'.json');
 const anchor=(name,hex)=>{const x=load(key(name));assert.equal(digest(key(name)),hex);return x;};
 const b=anchor('create.intent','93dc7f8ecc52855c46744a8b0fdb610161753e508fd68f71c9b031235797a292');
 const c=anchor('create.receipt','945118afe20072b23da6a518529c13d41d2ad40cac471cc50d218ceb87903809');
 const i=anchor('analyze.intent','dbb852373326e695c94bfdcf03be171d2a85f7f5dc00bad3e54003c0bb94256a');
 const stamp='b65cd37928744802304cb90c6021d5518d23305f84cfd3b2deba2ca01d1a56f3';
 const a=anchor('analyze.observed-1797719524705',stamp);
 const temp=anchor('analyze.temp','9fb9c21efa56fc78bcc02d4617d3c4b61f54f370d308ad5ae460b6ed621a278a');
 assert(!fs.existsSync(key('analyze.receipt')));assert.equal(c.intent,hash(b));assert.equal(a.intent,hash(i));
 assert.deepEqual(a.temp,temp);assert.deepEqual(temp.remaining,[]);assert.deepEqual(temp.warnings,[]);
 assert.equal(a.host.id,15798);assert.equal(a.host.active,15798);assert.equal(a.host.frame,900);assert.equal(b.host.active,2);
 assert.equal(b.panel.beat,false);assert.equal(a.panel.beat,true);assert.equal(a.panel.cue,null);
 const journal=a.panel.journal,last=journal.at(-1);
 assert.deepEqual(journal.slice(0,i.panel.journal.length),i.panel.journal);
 assert.equal(last.action,'audioRender');assert.equal(last.code,'AUDIO_RANGE');assert.equal(last.ms,478);
 assert.equal(journal.at(-2).action,'audioInspect');assert.equal(journal.at(-2).code,'ok');
 assert.equal(a.script,digest(require.resolve('./audio-audit-live.cjs')));
 const guardState=(v,p,restored=false)=>{
   stable(b.host,v);valid(s,v);healthy(s,v,p);
   for(const k of ['content','session','project','scope','source','offset'])assert.equal(p[k],b.panel[k],k);
   for(const k of ['id','source','layer','frame','duration','fd','items','win'])assert.deepEqual(v[k],a.host[k],k);
   assert.equal(p.cue,null);assert.equal(v.active,restored?2:a.host.id);assert.equal(p.frame,restored?b.panel.frame:s.spec.pointer);
   const actions=z=>z.journal.filter(x=>['audioRender','prepare','build'].includes(x.action));
   // The transport keeps only its last 50 events. Live retained renders must be an exact suffix of the sealed journal.
   const retained=actions(p),original=actions(a.panel);
   if(retained.length)assert.deepEqual(retained,original.slice(-retained.length),'new dispatch');
   if(restored)assert.equal(p.beat,b.panel.beat);
 };
 guardState(a.host,a.panel);
 const failure={passed:false,operation:'analyze',code:last.code,ms:last.ms,observed:stamp,comp:a.host.id,frame:a.host.frame};
 return {s,key,b,c,i,a,guardState,failure,code:fragment(s)};
}
function bind(dir){
 const lab='C:\\DoveLab\\RN20261219',out=path.join(lab,'ae501');
 assert.equal(process.env.DOVE_LAB,lab);assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
 assert.equal(fs.realpathSync(out),out);
 const cfg=load(path.join(out,'cep-stage.json'));
 assert.equal(cfg.output,out);assert.equal(cfg.run,'ae501');assert.equal(cfg.content,'3cba135b');
 assert.equal(cfg.fixture,path.join(out,'fixture.aep'));guard(cfg.fixture);
 assert.equal(cfg.temp,path.join(out,'tmp'));assert.equal(fs.realpathSync(cfg.temp),cfg.temp);
 assert.equal(cfg.sourceSha,'165e3d871b1f844bd6c80f405718e6583d6be4a2b6eca6a736f66dce12626abd');
 assert.equal(dir,path.join(path.dirname(cfg.proof),'audio-audit'));
 const t=original(dir);
 for(const n of t.a.temp.observed){assert(/^DoveAudio-[0-9a-f]{32}$/.test(n));assert(!fs.existsSync(path.join(cfg.temp,n)));}
 return t;
}
function controller(t){
 const C=require('./controls.cjs');
 const idle=async(restored=false)=>{
   await C.until('!DoveStudioState().busy&&!DovePanelInfo().progress',15000);
   const panel=await C.js(panelExpr),host=await C.probe(t.code.read,{quiet:true});
   host.baseHash=hash(host.baseLayers);delete host.baseLayers;
   t.guardState(host,panel,restored);return {host,panel};
 };
 return {C,idle};
}
function main(){
 const [id,action,which,arg,...extra]=process.argv.slice(2);
 assert.equal(id,'ae501');assert.equal(which,'tail');assert.equal(extra.length,0);
 assert(['check','restore','recover','verify'].includes(action));
 const dir=path.resolve(arg),t=action==='check'||action==='verify'?original(dir):bind(dir);
 const {key,guardState,b,s,failure}=t;
 const intent=key('restore.intent'),receipt=key('restore.receipt'),script=digest(__filename);
 const validate=x=>{assert.equal(x.script,script);assert.deepEqual(x.failure,failure);assert.equal(x.stage,'restore');guardState(x.host,x.panel);};
 if(action==='check'){
  assert.throws(()=>guardState(t.a.host,{...t.a.panel,cue:{}}));assert.throws(()=>guardState(t.a.host,{...t.a.panel,uncertain:true}));
  guardState(t.a.host,{...t.a.panel,journal:[]});assert.throws(()=>guardState(t.a.host,{...t.a.panel,journal:[{action:'audioRender',code:'ok'}]}));assert.throws(()=>guardState({...t.a.host,queue:[[]]},t.a.panel));
  assert.throws(()=>guardState({...t.a.host,active:2},t.a.panel));assert.throws(()=>guardState(t.a.host,{...t.a.panel,project:'x'}));
  assert(!require.cache[require.resolve('./controls.cjs')]);console.log('recorded failure',failure,'restore intent',fs.existsSync(intent),'receipt',fs.existsSync(receipt));return;
 }
 if(action==='verify'){
  const x=load(intent),r=load(receipt);validate(x);assert.equal(r.intent,hash(x));assert.equal(r.script,script);assert.deepEqual(r.failure,failure);guardState(r.host,r.panel,true);
  console.log({restored:true,active:r.host.active,frame:r.panel.frame,beat:r.panel.beat,failure});return;
 }
 assert(!fs.existsSync(receipt));assert.equal(fs.existsSync(intent),action==='recover','no re-dispatch');
 const {C,idle}=controller(t);
 C.main(async()=>{
  const meta={id,content:s.content,which,asset:s.sha256,script,stage:'restore',plan:t.a.plan,failure};
  if(action==='restore'){
    const v=await idle();assert.equal(v.panel.beat,true);assert.equal(digest(s.wav),s.sha256);
    save(intent,{...meta,...v,utc:now()});
    await C.click('#beatSwitch');await C.until('!DoveStudioState().beat&&!DoveStudioState().busy',12000);
    const w=await idle();assert.equal(w.panel.beat,b.panel.beat);
    const x=await C.probe(t.code.restore(w.host),{quiet:true});assert.equal(x.id,2);save(key('restore.reply'),x);
    await C.focus();await C.until('DoveStudioState().compId===2&&!DoveStudioState().busy',20000);
  }
  const before=load(intent);validate(before);const after=await idle(true);
  save(receipt,{...meta,...after,utc:now(),intent:hash(before),recovered:action==='recover'});
  console.log({restored:true,active:after.host.active,frame:after.panel.frame,beat:after.panel.beat,failure});
 });
}
module.exports={original,bind,controller,save,load,hash};
if(require.main===module)main();