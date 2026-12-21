'use strict';
// Read-only verification, except for --record writing new summary evidence.
// Never contacts the panel, opens the lab, launches a child or plays anything.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const G=require('./audio-audit-gesture.cjs'),F=require('./audio-audit-gesture-cases.cjs');
const {digest,sha}=require('./audio-audit-predict.cjs'),{guard}=require('./audio-audit-plan.cjs');
const here=__dirname,nodeSame=(a,b)=>assert.deepEqual(a,b);
function asset(s,d){
 const p=path.join(d.out,'Gesture-v7-'+s.key+'-crop.wav');
 guard(p);assert.equal(digest(p),s.slice);
 const bytes=fs.readFileSync(s.wav),x=s.spec;
 const segment=(n,count)=>bytes.subarray(44+4*n,44+4*(n+count));
 assert.equal(sha(segment(x.clip.start,x.clip.frames)),x.clip.sha256);
 const spans=x.choices.map(c=>c.preview);
 for(const t of x.targets){
  assert.equal(t.target,x.selected+t.offset);
  for(const [i,a] of t.starts.entries()){
   assert.equal(a.frame,t.target+i-1);assert.equal(a.at,Math.round(a.frame*48000*x.fd));spans.push(a);
  }
 }
 for(const a of spans){
  assert.equal(a.local+x.clip.start,a.at);assert.equal(a.length,20160);
  assert.equal(sha(segment(a.at,a.length)),a.sha256);
 }
 return {checked:spans.length,duration:20160/48000,dbFS:s.dbFS,source:s.sha256,crop:s.slice,excerpt:x.clip.sha256};
}
function examine(arg,content){
 assert.match(content,/^[a-f0-9]{8}$/);
 const d=F.space(arg),summary={content,plan:G.PLAN,programs:{},cases:{}};
 for(const file of ['audio-audit-gesture.cjs','audio-audit-gesture-cases.cjs','audio-audit-gesture-report.cjs','audio-audit-live.cjs','audio-audit-hints-native.cjs'])
  summary.programs[file]=digest(path.join(here,file));
 for(const key of Object.keys(F.locks)){
  const s=G.fixture(d.root,key,content),L=G.ledger(d.out,s);
  const r=summary.cases[key]={asset:asset(s,d),pending:L.pending(),completed:[],declined:[],witness:{},status:'absent',playback:[],acoustic:'not observed'};
  for(const k of G.order){
   const record=(type)=>{const file=L.record(k,type);guard(file);r.witness[path.basename(file)]=digest(file);return JSON.parse(fs.readFileSync(file));};
   if(!L.exists(k,'intent')){assert(!L.exists(k)&&!L.exists(k,'declined'));continue;}
   const intent=record('intent');nodeSame(intent,L.read(k,'intent'));
   if(L.exists(k,'declined')){const rejected=record('declined');assert.equal(rejected.passed,false);r.declined.push(k);assert(!L.exists(k));continue;}
   if(!L.exists(k))continue;
   const tx=L.read(k);nodeSame(tx,record('receipt'));
   G.priorState(k,s,L,intent);
   assert.deepEqual(G.validate(s,L,k,intent,tx),tx.measurement);
   for(const [f,type] of [['events','keys'],['temp','temp'],['interim','interim']])if(tx[f])nodeSame(tx[f],record(type));
   if(['create','restore'].includes(k)&&L.exists(k,'reply'))record('reply');
   if(k==='analyze'){
    r.appliedRule=tx.panel.pick;
    r.reference=s.spec.selected;r.choice=tx.measurement.actual;
    r.measurementMatched=tx.measurement.matched;r.measured=s.spec.measured;
    r.referenceLabels=s.spec.choices.map(v=>[v.sample,v.frame]);
    r.observedLabels=tx.panel.picker.options.filter(v=>/^\d+$/.test(v[0])).map(v=>[Number(v[0]),Number(v[1].split(' ')[0])]);
    r.appliedStamp=tx.panel.stamp;
    if(tx.measurement.history){
     r.recovery=tx.measurement.history;
     for(const first of ['observed-1797723639578','observed-1797723859467','observed-1797724002307'])record(first);
    }
   }
   if(k==='nearest')r.ruleExit=tx.measurement.selected;
   r.completed.push(k);
   if(G.playback.includes(k))r.playback.push(k);
  }
  if(r.pending.length)r.status='pending';
  else if(r.declined.length)r.status='failed';
  else if(r.completed.length){
   r.status='partial';
   if(r.measurementMatched===false&&L.exists('restore'))r.status='preserved-mismatch';

   if(G.order.filter(k=>!G.playback.includes(k)&&k!=='nearest').every(k=>r.completed.includes(k))){
    const full=G.finalReview(s,L),z=full.checks;
    r.status='confirmed-controls';r.composition=z.create.fixture;r.frame=s.spec.pointer;
    r.choice=z.analyze.actual;r.reference=s.spec.selected;r.sampleMs=z.analyze.ms;
    r.choices=z.show.labels;r.targets=[z.minus.target,z.center.target,z.plus.target];
    assert.deepEqual(r.targets,[s.spec.selected-1,s.spec.selected,s.spec.selected+1]);
    const p=L.read('manual').panel;
    r.selectedRawMs=Number(p.stamp.match(/采样\s+([\d.]+)\s*ms/)[1]);
    r.selectedQuantizationMs=Number(p.stamp.match(/量化\s+([+-]?[\d.]+)\s*ms/)[1]);
    r.critical=p.stamp.includes('临界拍');
    r.startFrames=[z.P1?.playFrame??null,z.P2?.playFrame??null,z.P3?.playFrame??null];
    r.retained=z.P4?.target??null;r.reassigned=z.P5?.target??null;
    r.restored=z.restore;
   }
  }
  if(L.exists('restore'))r.exit=L.read('restore').measurement;
 }
 assert(!require.cache[require.resolve('./native-lib.cjs')]);
 return summary;
}
function main(){
 os.setPriority(0,10);const [arg,content,mode,extra]=process.argv.slice(2);
 assert(!extra&&(mode===undefined||mode==='--record'));
 const z=examine(arg,content);
 console.log(JSON.stringify(Object.fromEntries(Object.entries(z.cases).map(([k,c])=>[k,{...c,witness:undefined,asset:undefined}]))));
 const list=Object.values(z.cases);
 if(mode==='--record'){
  assert(list.some(c=>c.status==='confirmed-controls'||c.status==='failed'),'no completed case');
  assert(list.every(c=>!['partial','pending'].includes(c.status)),'wait for eventual recovery');
  const body=Buffer.from(JSON.stringify(z,null,2)+'\n');
  const dest=path.join(F.space(arg).out,'review-'+content+'-'+sha(body).slice(0,8)+'.json');
  if(fs.existsSync(dest))assert.equal(digest(dest),sha(body));else fs.writeFileSync(dest,body,{flag:'wx'});
  console.log(path.basename(dest),sha(body));
 }
}
module.exports={asset,examine};
if(require.main===module)main();