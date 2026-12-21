'use strict';
// Offline only. No host API or browser imports. Replays a recorded value and
// callback order under a deliberately delayed worker, not physical display time.
const vm=require('node:vm'),{A,sha,child,current,fs,path,write}=require('./legacy-plan.cjs');
const {inputs,stats,verifyInput,probe,W,H}=require('./studio-flash-run.cjs');
const root=child(current,'studio/rig/flash-handoff');
const pinned={
 'Dove/js/flash-monitor.js':['070fb278f9ba5a73379158d64bc36fca1e2284e4977adc3bdaa144e15980e62e','16aeec2d658a243e9a83e0f23557eef9ba64bb0325ded96d303d2074b67b38df'],
 'Dove/css/studio.css':['bfc36e59ccd2fdcff4174efbfedeee7f06d06ec9eb4640f3de5d08c67c103428','b9f76a73c58977419f40f44569e5002863c3c6c4f23fa0530849bb2719dc4124'],
 'qa/flash-draft-live.cjs':['7a3a27e4e61521d0123566e8309f70aa6b0fca86cb648d5842ee7e4807ebcc30','715b44cacbb312af98ead00cc077b1f7efcf07873932b57b956eb0fa7377ebd2']
};
function snapshot(name,candidate=true){
 A(Object.hasOwn(pinned,name));
 const bytes=fs.readFileSync(child(candidate?root:child(root,'baseline'),name));
 A.equal(sha(bytes),pinned[name][+candidate]);return bytes.toString('utf8');
}
const fixture=candidate=>snapshot('Dove/js/flash-monitor.js',candidate);
function collector(candidate=true){
 const text=snapshot('qa/flash-draft-live.cjs',candidate),start=text.indexOf('function attach('),end=text.indexOf('const stats=',start);
 A(start>0&&end>start);
 const spec=text.slice(start,end);
 A(!/require\(|\bcall\(|\bshot\(|await\b/.test(spec));return spec;
}
function defaults(){
 return {master:100,flash:55,bloom:30,highlightSafe:0,lightColor:[1,.95,.88,1],shakeOn:0,glow:0,leak:0,lensCA:0,edgeGlow:0,
   sliceShift:0,flow:0,blur:0,wriggle:0,rgb:0};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function rig({version=true,recorder=true,seed=defaults(),field='master'}={}){
 let time=0,ticket=0,disposals=0,painted=0,lastPixel,settings={...seed};
 const frames=new Map(),timers=new Map(),queue=[],calls=[];
 function events(el){
  const map={};return Object.assign(el,{
   addEventListener(k,f){(map[k]??=[]).push(f);},
   removeEventListener(k,f){map[k]=(map[k]??[]).filter(c=>c!==f);},
   emit(type,data={}){for(const f of [...(map[type]||[])])f({type,isTrusted:true,...data});}
  });
 }
 function element(tag){
  const o=events({tag,dataset:{},className:'',hidden:false,children:[],rect:{left:12,top:140,width:128.46875,height:207.734375},
   setAttribute(k,v){this[k]=v;},appendChild(q){q.remove();this.children.push(q);q.parentElement=this;},
   remove(){if(this.parentElement){const p=this.parentElement.children;p.splice(p.indexOf(this),1);this.parentElement=null;}},
   getBoundingClientRect(){return this.rect;},querySelector(k){return this.children.find(c=>c.tag===k)||null;},
   getContext(){return {createImageData:()=>({data:[]}),putImageData(v){painted++;lastPixel=v.data[0];}};}
  });
  o.classList={contains:k=>o.className.split(' ').includes(k)};return o;
 }
 const pane=element('section'),img=Object.assign(element('img'),{src:'proof',complete:true,naturalWidth:W,naturalHeight:H});
 pane.appendChild(img);
 const input=element('input'),nodes={'page-adjust':Object.assign(element('section'),{className:'is-active'}),peakFrame:img,
  proofNav:{dataset:{frame:'155'}},viewPeak:{}};
 const doc=events({hidden:false,body:element('body'),getElementById:k=>nodes[k],createElement:element,
  querySelector(k){
   if(k==='#slider')return input;
   return pane.children.find(el=>!el.hidden&&k.split(',').some(x=>x.includes('flash-')&&el.classList.contains(x.split(':')[0].slice(1))))||null;
  }});
 const engine={digest:'hash',clear(){disposals++;},attach(){return true;},paint(data,m,f,b){
  calls.push([m,f,b]);return new Promise((ok,fail)=>queue.push({data,ok,fail,value:{master:m,flash:f,bloom:b}[field]}));
 }};
 const s={session:'one',projectKey:'trial',revision:5,compId:2,frame:155,displayProfile:{source:'saveFrameToPng',bpc:8,gain:1,
   space:'None',linear:false,blendGamma:false,ocio:false},
  bound:{targetId:6,uid:'u',preset:'flash',compId:2,sig:'old',cue:{peak:155},scope:{mode:'full'},window:[4,6],active:true,
   dataState:'none',engine:'live',picture:'stills'}};
 const display={profileKey:'fixed',clipped:false,partialAlpha:false,converted:false};
 const w=events({cep_node:{},DoveStudioState:()=>s,DovePanelInfo:()=>({params:settings}),performance:{now:()=>time},
  getComputedStyle:n=>({visibility:n.hidden||n.covered?'hidden':'visible'}),document:doc,
  requestAnimationFrame:f=>{frames.set(++ticket,f);return ticket;},cancelAnimationFrame:k=>frames.delete(k),
  setTimeout:(f,t)=>{timers.set(++ticket,{f,t:time+t});return ticket;},clearTimeout:k=>timers.delete(k),
  DoveProofSource:{read:q=>Promise.resolve({...q,src:'raw',width:W,height:H,display})},
  DoveRust:{monitor:()=>engine,details:()=>({alive:true,sha:'hash'})}
 });
 w.window=w;w.parent=w;w.Date={now:()=>time};
 const ctx=vm.createContext(w);
 vm.runInContext(fixture(version),ctx,{timeout:800});
 vm.runInContext(collector(recorder)+'\nattach("#slider",'+JSON.stringify(field)+');',ctx,{timeout:800});
 const api=w.DoveFlashMonitor;
 const prime=async()=>{
  api.prime({frame:155,active:true,peak:155},{w:W,h:H,src:img.src,display},seed);
  await flush();
 };
 await prime();A(api.info().ready);
 function elapsed(ms){
  time+=ms;
  for(const [key,{f,t}]of [...timers])if(t<=time){timers.delete(key);f();}
 }
 const surface=()=>pane.children.find(el=>el.tag==='div');
 return {api,w,s,doc,input,img,nodes,queue,calls,pane,surface,prime,
  get timers(){return timers.size;},get frames(){return frames.size;},get count(){return painted;},
  get value(){return lastPixel;},get disposals(){return disposals;},
  get samples(){return w.__doveDraftTrial.read().inputs;},
  step(ms=1){elapsed(ms);const rows=[...frames.values()];frames.clear();for(const f of rows)f();},
  move(v,patch={}){
   s.editing=true;s.revision++;settings={...seed,[field]:v,...patch};
   input.value=String(v);api.change(field,settings);input.emit('input');
  },
  async answer(result=true){
   const t=queue.shift();A(t,'no outstanding draw');t.data[0]=t.value;
   if(result==='reject')t.fail(Error('fault'));else t.ok(result);
   await flush();
  },
  async paint(v){this.move(v);await flush();this.step();await this.answer();this.step(12);this.step(12);},
  close(){w.__doveDraftTrial.close();api.clear();}
 };
}
function mae(a,b){
 A.equal(a.length,W*H*4);A.equal(b.length,W*H*4);
 let sum=0;for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);
 return sum/(W*H*3);
}
async function replay(){
 const ctx=inputs('08bc943c'),seed=ctx.seed('add1'),engine=probe(ctx,seed,0),results=[];
 for(const rec of ctx.audit.samples){
  const {r,t,seq}=verifyInput(ctx,seed,rec.key);
  const opts={field:r.key,seed:seed.seed},original=await rig({...opts,version:false}),candidate=await rig(opts);
  const initial=seed.baseline.rgba,exposure=[],adjacent=[];
  let before=null;
  engine.attach();
  for(const [j,args]of seq.entries()){
   const event=t.trace.inputs[j],value=event.v;
   A.equal(event.attempts,2);A(event.held&&event.visible&&event.same&&!event.superseded);
   const next=Buffer.from(engine.draw(args));
   if(before){exposure.push(mae(before,initial));adjacent.push(mae(before,next));}
   for(const [k,z]of [original,candidate].entries()){
    await z.paint(value);
    const recorded=z.samples.at(-1);
    A.equal(recorded.attempts,2);A.equal(recorded.v,value);A.equal(z.value,value);
    A.equal(recorded.raf0.kind,k===1&&j?'previous':'base');
    if(k===1&&j){
     A(recorded.raf0.aligned&&recorded.raf0.staleBadge&&recorded.raf0.owned&&recorded.raf0.same);
     A.equal(recorded.raf0.draw,t.trace.inputs[j-1].v);
     A.equal(recorded.raf0.seq,recorded.rev-1);A.equal(recorded.raf0.pending,recorded.rev);
    }
   }
   before=next;
  }
  const x=ctx.pic(ctx.live,rec.key+'/held',rec.pair.held).rgba;A(before.equals(x));
  for(const z of [original,candidate]){A.equal(z.count,seq.length);A.equal(z.calls.length,seq.length);z.close();}
  engine.close();
  results.push({key:rec.key,n:seq.length,observedFirstUnavailable:seq.length,
    simulated:{beforeBase:seq.length,afterBase:1,afterPrevious:seq.length-1,afterCurrentAtSecond:seq.length},
    oldToInitial:stats(exposure),oldToNext:stats(adjacent),possibleJumpOver32:exposure.filter(t=>t>32).length});
 }
 return {at:new Date().toISOString(),meta:ctx.meta,pinned,results,
   note:'1355 inputs with two checks before current. Baseline exposure and continuity are conditional RGB differences, not screen observations. Mock uses the archived value sequence with one delayed worker response between the first and second rAF checks, independent of the historical cadence. No panel, application, compositor or scan-out claim.'};
}
async function main(argv){
 const z=await replay();
 for(const r of z.results.slice(0,5))console.log(r.key,r.n,r.simulated,...[r.oldToInitial.p50,r.oldToNext.p50].map(x=>x.toFixed(3)));
 if(argv.length){A.deepEqual(argv,['--record']);const file=child(root,'handoff.json');write(file,z);console.log(sha(fs.readFileSync(file)));}
}
module.exports={rig,fixture,snapshot,collector,flush,root};
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
