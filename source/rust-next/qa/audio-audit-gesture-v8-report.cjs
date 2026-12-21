'use strict';
// Offline audit of the v8 host record. A mismatch must remain visible even
// when the composition and the user settings were successfully restored.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const G=require('./audio-audit-gesture.cjs'),V=require('./audio-audit-gesture-v8.cjs'),F=require('./audio-audit-gesture-v8-cases.cjs');
const M=require('./audio-audit-gesture-mix.cjs'),{digest,sha}=require('./audio-audit-predict.cjs');
const {guard}=require('./audio-audit-plan.cjs');
const content='ecb82ae2';
function read(f){guard(f);return JSON.parse(fs.readFileSync(f));}
function review(arg){
 const z=M.setup(arg),{d}=z;
 const report={content,plan:V.PLAN,product:z.products,scripts:{},cases:{},mix:{},observations:{}};
 for(const k of ['audio-audit-gesture-v8.cjs','audio-audit-gesture-mix.cjs','audio-audit-gesture-v8-report.cjs',...Object.keys(V.pinned)])
  report.scripts[k]=digest(path.join(__dirname,k));
 const mixDir=path.join(d.out,'origin-mix-'+content);
 if(fs.existsSync(mixDir)){
  report.mix=M.review(z);
  for(const rec of fs.readdirSync(F.folder(mixDir))){
   const file=F.checked(mixDir,rec);report.observations[rec]=digest(file);
  }
 }
 for(const k of Object.keys(F.locks)){
  const s=V.fixture(arg,k,content),book=V.ledger(d.out,s);
  const item=report.cases[k]={asset:s.sha256,status:'absent',stages:[],pending:book.pending(),trace:{}};
  for(const stage of G.order){
   const witness=t=>{const f=book.record(stage,t),a=read(f);item.trace[path.basename(f)]=digest(f);return a;};
   if(!book.exists(stage,'intent')){assert(!book.exists(stage)&&!book.exists(stage,'declined'));continue;}
   const intent=book.read(stage,'intent');assert.deepEqual(intent,witness('intent'));
   if(book.exists(stage,'declined')){assert.equal(witness('declined').passed,false);item.status='declined';continue;}
   if(!book.exists(stage)){item.status='pending';continue;}
   const row=book.read(stage);assert.deepEqual(row,witness('receipt'));
   V.priorState(stage,s,book,intent);
   assert.deepEqual(G.validate(s,book,stage,intent,row),row.measurement);
   for(const [t,r] of [['keys','events'],['temp','temp'],['interim','interim']])if(row[r])assert.deepEqual(witness(t),row[r]);
   if(book.exists(stage,'reply'))witness('reply');
   item.stages.push(stage);
   if(stage==='create'){item.frame=s.spec.pointer;item.id=row.host.id;item.status='opened';}
   if(stage==='analyze'){
    assert.deepEqual(row.strict,V.strict(s,row.panel));item.strict=row.strict;
    item.automatic=row.measurement.actual;item.stamp=row.panel.stamp;item.status='observed';
    if(k==='origin'){
     const old=read(F.checked(d.old,'live/ae501/bca35d06/weak.analyze.receipt.json','e471c95e3bc3797d9586e746397508d5014b4e02cd450347286bdd766a40738b'));
     item.priorVersionSame=JSON.stringify(row.strict.seen)===JSON.stringify(V.strict(s,old.panel).seen);
     if(report.mix.pointer)item.pointerEvent=report.mix.pointer.event;
    }
   }
   if(stage==='show')item.hints=row.measurement.labels;
   if(stage==='manual')item.manual={selected:row.panel.pick,stamp:row.panel.stamp};
   if(stage==='nearest')item.ruleExit=row.panel.pick;
   if(stage==='restore')item.exit=row.measurement;
  }
  if(book.exists('restore')&&book.exists('analyze')&&item.status!=='declined'){
   const full=V.finalReview(s,book);item.status=full.status;
   if(full.checks?.minus){
    const q=full.checks;
    item.offsetTargets=[q.minus.target,q.center.target,q.plus.target];
    item.listen=[q.P1?.playFrame??null,q.P2?.playFrame??null,q.P3?.playFrame??null];
    item.kept=q.P4?.target??null;item.changed=q.P5?.target??null;
   }
  }
 }
 assert(!require.cache[require.resolve('./native-lib.cjs')]);return report;
}
if(require.main===module){
 os.setPriority(0,10);const [arg,op,extra]=process.argv.slice(2);assert(!extra&&(op===undefined||op==='--record'));
 const out=review(arg);
 for(const [k,v]of Object.entries(out.cases))console.log(k,v.status,v.pending,v.automatic,v.strict?.differences,v.offsetTargets);
 for(const [k,v]of Object.entries(out.mix))console.log(k,v.at,v.expected,v.endExcess,v.endMissing,v.ms);
 if(op==='--record'){
  const results=Object.values(out.cases);
  assert(results.every(v=>!v.pending.length&&['matched','mismatch','declined','absent'].includes(v.status)));
  assert(results.some(v=>v.exit));
  const b=Buffer.from(JSON.stringify(out,null,2)+'\n'),dir=F.space(arg).out,name='review-'+content+'-'+sha(b).slice(0,8)+'.json';
  if(fs.existsSync(path.join(dir,name)))F.checked(dir,name,sha(b));else fs.writeFileSync(path.join(dir,name),b,{flag:'wx'});
  console.log(name,sha(b));
 }
}
module.exports={review};