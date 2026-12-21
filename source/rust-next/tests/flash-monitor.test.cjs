'use strict';
const vm=require('node:vm'),fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto');
const a=require('node:assert/strict'),{test}=require('node:test');
const fixture=fs.readFileSync(p.join(__dirname,'../Dove/js/flash-monitor.js'),'utf8');
const flush=()=>new Promise(done=>setImmediate(done));
function create({reject=false,fail=false,noAlpha=false,badHash=false,defer=false}={}){
 let draws=[],accept=0,disposed=0,tick=0,req,complete,callbacks=new Map(),holds=new Map();
 const page={classList:{contains(k){return k==='is-active'}}};
 const s={session:'s',projectKey:'p',revision:7,compId:2,frame:155,displayProfile:{source:'saveFrameToPng',bpc:8,gain:1,linear:false,blendGamma:false,ocio:false,space:'None'},
  bound:{targetId:1,uid:'a',preset:'flash',compId:2,sig:'abc',cue:{peak:155},scope:{mode:'full'},window:[1,2],active:true,dataState:'none',engine:'live',picture:'stills'}};
 const params={master:100,flash:55,bloom:30,highlightSafe:0,lightColor:[1,.95,.88,1],shakeOn:0,glow:0,leak:0,lensCA:0,edgeGlow:0,sliceShift:0,flow:0,blur:0,wriggle:0,rgb:0};
 const frame={active:true,frame:155,peak:155},display={profileKey:'profile',clipped:false,converted:false,partialAlpha:noAlpha};
 const picture={w:120,h:214,src:'confirmed',display};
 function element(){return {dataset:{},children:[],classList:{contains:()=>false},setAttribute(){},
    appendChild(q){this.children.push(q);q.parentElement=this;},remove(){const e=this.parentElement.children;e.splice(e.indexOf(this),1);},
    getContext:()=>({createImageData:()=>({data:[]}),putImageData:()=>{}})};}
 const img=Object.assign(element(),{src:picture.src,complete:true,parentElement:element()});
 const nodes={'page-adjust':page,peakFrame:img,proofNav:{dataset:{frame:'155'}},viewPeak:{}};
 const doc={hidden:false,body:element(),getElementById:k=>nodes[k],createElement:element,addEventListener(){}};
 const engine={digest:'hash',clear(){disposed++;},attach(){accept++;return !reject;},
   async paint(data,m,f,b){draws.push([m,f,b]);return !fail;}};
 const w={DoveRust:{monitor:()=>engine,details:()=>({alive:true,sha:badHash?'wrong':'hash'})},DoveTransport:{root:()=>'/root'},
  cep_node:{require:()=>({load:()=>Promise.resolve(engine)})},DoveStudioState:()=>s,
  DoveProofSource:{read(q){req=q;const resp={...q,src:'raw',width:120,height:214,display};
   return defer?new Promise(res=>{complete=v=>res({...resp,...v})}):Promise.resolve(resp);}},
  requestAnimationFrame:f=>{callbacks.set(++tick,f);return tick;},cancelAnimationFrame:k=>callbacks.delete(k),
  setTimeout:f=>{holds.set(++tick,f);return tick;},clearTimeout:k=>holds.delete(k),addEventListener(){}};
 w.parent=w;
 vm.runInNewContext(fixture,{window:w,document:doc});
 const api=w.DoveFlashMonitor;
 return {api,doc,s,params,picture,frame,img,draws,nodes,
   get req(){return req;},get accept(){return accept;},get disposed(){return disposed;},
   get size(){return img.parentElement.children.length;},complete(v){complete(v);},
   prime:async()=>{api.prime(frame,picture,params);await flush();},
   move(n,key='master',patch={}){s.revision++;s.editing=true;api.change(key,{...params,[key]:n,...patch});},
   raf(){let list=[...callbacks.values()];callbacks.clear();for(const q of list)q();},
   time(){let list=[...holds.values()];holds.clear();for(const q of list)q();}
 };
}
test('draft uses just the matching AE before frame and draws the latest value once',async()=>{
 const q=create();await q.prime();a.equal(q.req.original,true);a.equal(q.accept,1);a.equal(q.api.info().ready,true);
 for(let n=99;n>=5;n--)q.move(n);
 a.equal(q.size,0);q.raf();await flush();a.equal(q.size,1);a.deepEqual(q.draws,[[5,55,30]]);a.equal(q.img.src,'confirmed');
 q.s.editing=false;q.api.release();a.equal(q.api.info().visible,true);
 q.api.clear();q.time();a.equal(q.size,0);a.equal(q.disposed,1);a.equal(q.img.src,'confirmed');
});
test('late decode, empty cache and foreign identities cannot retag a draft',async()=>{
 for(const patch of [{id:'unknown'},{session:'b'},{width:42},{projectKey:'elsewhere'},{uid:'b'},{frame:100},{revision:2},{targetId:9},{compId:10}]){
   const q=create({defer:true});await q.prime();q.complete(patch);await flush();a.equal(q.accept,0);a.equal(q.api.info().ready,false);
 }
 const q=create({defer:true});await q.prime();q.api.clear();q.complete({});await flush();a.equal(q.accept,0);
});
test('mismatch, hidden, an overlay, unsupported profile or side frame stays on the last confirmed view',async()=>{
 const cases=[q=>q.s.displayProfile.bpc=16,q=>q.s.displayProfile.linear=true,q=>q.s.displayProfile.space='sRGB',q=>q.s.displayProfile.ocio=true,
   q=>q.params.shakeOn=1,q=>q.s.locked=true,q=>q.s.bound.scope.mode='below',q=>q.s.bound.picture='sequence',q=>q.s.bound.dataState='ready',
   q=>q.s.bound.active=false,q=>q.s.bound.engine='roto',q=>q.s.bound.preset='bright',q=>q.frame.frame++,q=>q.doc.hidden=true,q=>q.img.hidden=true];
 for(const prep of cases){const q=create();prep(q);await q.prime();a.equal(q.accept,0);a.equal(q.api.info().ready,false);a.equal(q.img.src,'confirmed');}
 for(const flags of [{reject:true},{noAlpha:true},{badHash:true}]){const q=create(flags);await q.prime();a.equal(q.api.info().ready,false);}
});
test('lost owners, stale signatures and changed source state stop scheduled presentation',async()=>{
 for(const change of [q=>q.s.bound.uid='new',q=>q.s.bound.sig='moved',q=>q.s.bound.targetId++,q=>q.s.frame--,q=>q.s.projectKey='q',
      q=>q.s.session='new',q=>q.s.revision++,q=>q.s.busy=true,q=>q.s.uncertain=true,q=>q.s.editing=false,q=>q.img.src='new',q=>q.doc.hidden=true]){
  const q=create();await q.prime();q.move(1);change(q);q.raf();await flush();a.equal(q.size,0);a.deepEqual(q.draws,[]);
 }
});
test('new input never borrows the preceding canvas and never waits for host I/O',async()=>{
 const q=create();await q.prime();q.move(81);q.raf();await flush();a.equal(q.api.info().visible,true);
 q.move(80);a.equal(q.api.info().visible,false);q.s.editing=false;q.api.release();q.raf();await flush();a.equal(q.size,0);
 const z=create();await z.prime();z.move(90,'bloom');z.raf();await flush();z.s.editing=false;z.api.release();z.time();a.equal(z.size,0);a.equal(z.api.info().ready,false);
 const f=create({fail:true});await f.prime();f.move(100,'bloom');f.raf();await flush();a.equal(f.size,0);a.equal(f.api.info().declined,1);
});
test('structural and multi-field changes decline motion estimates',async()=>{
 for(const [key,patch] of [['flash',{bloom:2}],['master',{lightColor:[0,0,0,1]}],['peak',{}],['blur',{}]]){
  const q=create();await q.prime();q.move(17,key,patch);q.raf();await flush();a.deepEqual(q.draws,[]);
 }
});
test('the optional renderer pins its engine and declines malformed images',async()=>{
 const m=require('../Dove/js/monitor-wasm.cjs'),wasm=fs.readFileSync(p.join(__dirname,'../Dove/wasm/engine.wasm')),sha=crypto.createHash('sha256').update(wasm).digest('hex');
 await a.rejects(m.load('x'));await a.rejects(m.load('0'.repeat(64)));
 const loaded=await m.load(sha);a.equal(loaded.digest,sha);
 a.equal(loaded.attach(2160,3840,'','',{}),0);a.equal(loaded.paint(new Uint8ClampedArray(24),1,55,30),false);
 a.throws(()=>loaded.attach(100,100,'data:image/png;base64,aaaa','',''));
 loaded.clear();
});

test('the AE photograph remains visible if the layout hides the draft or gives it the wrong bounds',async()=>{
 for(const rect of [{left:0,top:0,width:0,height:0},{left:9,top:0,width:120,height:214}]){
  const q=create(),make=q.doc.createElement;
  q.img.getBoundingClientRect=()=>({left:0,top:0,width:120,height:214});
  q.doc.createElement=function(kind){const el=make();if(kind==='canvas')el.getBoundingClientRect=()=>rect;return el;};
  await q.prime();q.move(33);await flush();a.equal(q.size,0);a.equal(q.api.info().reason,'layout');
  a.equal(q.img.src,'confirmed');a(!q.img.hidden);
 }
});
