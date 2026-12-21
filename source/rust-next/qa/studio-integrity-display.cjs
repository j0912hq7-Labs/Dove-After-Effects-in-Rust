'use strict';
// Offline Edge validation of the installed design or an isolated trial. Not a CEP run.
// Only the disposable QA tab gets a catalog-limited adapter and a reply to its own
// bounded request. No path, generic Node require, filesystem handle or host API
// is passed into a page. CDP byte copying overhead excludes timing comparisons.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs'),ov=require('./studio-overlay.cjs');
const audit=require('./studio-gallery-audit.cjs'),edge=require('../studio-test/edge.cjs');
const [op,tag='hist1',...extra]=process.argv.slice(2);a(['offline','corrupt','catalog','loops','cycle','strict','gaps'].includes(op));a.equal(extra.length,op==='gaps'?1:0);
const ready=op!=='offline',key=op==='corrupt'?'timeslice':'';
const output=path.resolve(process.env.DOVE_STUDIO_EVIDENCE);
a.equal(path.dirname(output),path.dirname(d.base));a.match(path.basename(output),/^gallery-[a-z0-9-]+$/);a(!fs.existsSync(output));
const src=path.resolve(__dirname,'../Dove'),media=ov.tree(src),snap=imp.snapshot();a.deepEqual(ov.hashes(media),snap.files);
const {trace,status,traceHash}=ov.getImport('ae501',tag);
if(status.review)a(!status.eligible);else a(status.eligible&&status.captureMatchesProduct);
const report={op,tag,faults:false,started:new Date().toISOString(),scope:'Isolated Edge. Node VM uses the local catalog review root. The new preview block references a test runtime. Not native CEP.',
 source:snap.identity,traceHash,audit:d.sha(fs.readFileSync(__filename)),adapter:d.sha(fs.readFileSync(require.resolve('./studio-integrity-adapter.cjs'))),
 snapshots:[],play:[],checked:[],requests:[],connectionErrors:[],review:status.review,applied:status.applied};
const connect=require('./studio-integrity-adapter.cjs')({media,trace,status,ready,key,report});
if(media.has('js/card-previews.js')){
 a(status.applied&&status.captureMatchesProduct&&!status.review);
 a.equal(d.sha(media.get('js/card-previews.js')),trace.script);
 for(const c of trace.cards){a.equal(d.sha(media.get(c.file)),c.sha256);media.delete(c.file);}
 for(const page of ['index.html','camera.html'])a.deepEqual(imp.patchHTML(media.get(page)),media.get(page));
}else{
 for(const page of ['index.html','camera.html'])media.set(page,imp.patchHTML(media.get(page)));
 media.set('js/card-previews.js',imp.scriptFor(trace.cards));
}
a([...media.keys()].every(k=>!/^img\/studio\//.test(k)));
const repeat=require('./studio-integrity-cycle.cjs');
let subset=null,base=null;
if(op==='gaps'){
 const entry=repeat.archived(extra[0]);base=entry.value;
 subset=repeat.checkPair(base,report,true).gaps;report.repeat=entry.hash;
 a(subset.length>0,'no missing continuous loop');
}
const complete=(op==='cycle'||op==='gaps')?3:op==='strict'?1:0;
const invoke=(fn,c)=>'('+fn.toString()+')('+JSON.stringify(c.id)+','+String(c.kind==='camera')+','+complete+')';
function center(id,isCamera){
 const w=isCamera?document.querySelector('#module-camera').contentWindow:window;
 const input=w.document.getElementById('cardSearch');
 input.value=id;input.dispatchEvent(new w.Event('input',{bubbles:true}));
 const card=w.document.querySelector('[data-card="'+id+'"]');
 if(!card)return false;
 card.scrollIntoView({block:'center',behavior:'instant'});
 return card.clientWidth>0;
}
function pointer(id,isCamera){
 const iframe=isCamera&&document.querySelector('#module-camera');
 const w=isCamera?iframe.contentWindow:window;
 const button=w.document.querySelector('[data-card="'+id+'"]');
 const box=button.querySelector('.studio-sheet').getBoundingClientRect();
 const x=box.left+box.width/2,y=box.top+box.height/2;
 const parent=iframe&&iframe.getBoundingClientRect();
 return {x:x+(parent?parent.left:0),y:y+(parent?parent.top:0),hit:button.contains(w.document.elementFromPoint(x,y))};
}
async function collect(id,isCamera,required){
 const w=isCamera?document.querySelector('#module-camera').contentWindow:window;
 const button=w.document.querySelector('[data-card="'+id+'"]'),el=button.querySelector('.studio-sheet');
 const start=performance.now(),index=[],frames=new Map();
 const context=el.getContext('2d');
 let last=-1,wrapped=false,run=false,cycles=0,direct=0,startAt=-1;
 const elapsed=[],breaks=[],lengths=[];
 while(performance.now()-start<(required>1?6200:3600)){
  await new Promise(done=>w.requestAnimationFrame(done));
  const frame=Number(el.dataset.frame);
  if(frame===last)continue;
  if(last>=9&&frame<=2)wrapped=true;
  const time=Math.round((performance.now()-start)*10)/10;
  if(required){
   if(frame===0&&last===11)direct++;
   if(run&&frame!==(last+1)%12){breaks.push({from:last,to:frame,time});run=false;}
   if(frame===0){
    if(run){cycles++;lengths.push(Math.round((time-startAt)*10)/10);}
    startAt=time;run=true;
   }
   elapsed.push(time);
  }
  last=frame;index.push(frame);
  if(!frames.has(frame)){
   const rgba=context.getImageData(0,0,192,108).data,bytes=new Uint8Array(192*108*3);
   for(let i=0,j=0;i<rgba.length;i+=4){bytes[j++]=rgba[i];bytes[j++]=rgba[i+1];bytes[j++]=rgba[i+2];}
   frames.set(frame,bytes);
  }
  if(frames.size===12&&wrapped&&cycles>=required)break;
 }
 const hashes=[];
 for(const [frame,bytes]of frames){
  hashes[frame]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 }
 return {id,wrapped,index,hashes,cycles,direct,elapsed,breaks,lengths,ms:Math.round(performance.now()-start),bound:w.DovePanelInfo().bound};
}


async function clean(p,kind){
 const camera=kind==='camera',w=camera?'document.getElementById("module-camera").contentWindow':'window';
 const stats=w+'.__testCounters';
 await p.wait(90);
 await p.until('('+stats+'.pending===0&&'+stats+'.inFlight===0&&'+stats+'.opened==='+stats+'.closed)',12000);
 const v=await p.js(stats);
 a.equal(v.opened,v.closed,'images not released after poster');a(v.peak<=2);a.equal(v.failed,0);a(v.received>=v.opened);
 return v;
}
async function verify(p,kind,label){
 const counts=await clean(p,kind),view=audit.decode(await p.js(audit.script(kind)));
 a(view.cards?.length);a.equal(view.timing.filter(t=>t.key.endsWith('.png')).length,0,'unexpected direct image URL');
 const good=view.cards.filter(x=>ready&&x.id!==key),declined=view.cards.filter(x=>!good.includes(x));
 if(good.length)audit.validate({...view,cards:good},trace);
 for(const tile of declined){
  a.equal(tile.label,'示意');a.equal(tile.frame,null);a(!tile.hash);
  const w=kind==='camera'?'document.getElementById("module-camera").contentWindow':'window';
  const badge=await p.js('(()=>{const w='+w+',b=w.document.querySelector(\'[data-card="'+tile.id+'"]\');return [b.dataset.sheetError,w.getComputedStyle(b,"::before").content]})()');
  a.equal(badge[0],ready?'file':'local');a.equal(badge[1],'"示意"');
  a.match(tile.title,ready?/样片校验或读取失败/:/无法在本地校验样片/);
 }
 report.snapshots.push({kind,label,counts,good:good.map(x=>x.id),declined:declined.map(x=>x.id)});
 return view;
}
async function loop(p,c){
 const at=await p.js(invoke(pointer,c));a(at.hit);
 await p.mouse('mouseMoved',at,{button:'none',buttons:0});
 const result=await p.js(invoke(collect,c));
 a.deepEqual(result.hashes,c.frames.map(f=>f.cell));a(result.wrapped);
 await p.mouse('mouseMoved',{x:1,y:1},{button:'none',buttons:0});
 await clean(p,c.kind==='camera'?'camera':'library');
 const playback={id:c.id,frames:result.index};
 if(complete)Object.assign(playback,{fullLoops:result.cycles,direct:result.direct,elapsed:result.elapsed,breaks:result.breaks,lengths:result.lengths,ms:result.ms});
 report.play.push(playback);
 if(complete){a(result.cycles>=complete,c.id+' incomplete continuous loops');a(result.direct>=complete);}
}
async function main(){
 try{
  await edge.run(async p=>{
   report.browser=p.browserVersion;await p.wait(650);
   await verify(p,'library','initial');await p.shot('initial');
   const cards=subset?trace.cards.filter(c=>subset.includes(c.id)):['catalog','loops','strict'].includes(op)?trace.cards:trace.cards.filter(c=>(op==='cycle'?['datamosh','bright','fx-gl-vhs-tracking','roto-cutout','whipR']:['smart','bright','timeslice','roto-cutout','whipR']).includes(c.id));
   if(op==='cycle')a.equal(cards.length,5);
   let camera=false;
   for(const c of cards.slice().sort((a,b)=>(a.kind==='camera')-(b.kind==='camera'))){
    if(!camera&&c.kind==='camera'){
     camera=true;await p.click('[data-page="camera"]');
     await p.until('document.getElementById("module-camera")?.contentWindow?.DovePanelInfo?.()?.connected&&document.getElementById("module-camera").contentDocument.querySelectorAll(".studio-item").length===17');
     await p.wait(460);await verify(p,'camera','opened');
    }
    const kind=camera?'camera':'library';a(await p.js(invoke(center,c)),c.id);
    const view=await verify(p,kind,c.id),tile=view.cards.find(x=>x.id===c.id);a(tile,c.id);
    if(c.id===key)await p.shot('rejected');
    if(ready&&c.id!==key){
     a.equal(tile.frame,(c.cover??(c.peak-c.first)));a.equal(tile.hash,c.frames[tile.frame].cell);
     if(complete||op==='loops'||['bright','roto-cutout','whipR'].includes(c.id))await loop(p,c);
    }
    report.checked.push(c.id);
   }
   if(camera){await p.click('[data-page="library"]');await p.wait(250);await verify(p,'library','returned');}
   const rejected=report.requests.filter(x=>!x.verified);
   if(op==='corrupt'){
    a.equal(rejected.length,1);a.equal(rejected[0].id,key);a.match(rejected[0].error,/wrong SHA/);
    const first=report.snapshots[0];a(first.declined.includes(key));a(first.good.length>=4);
   }else a.equal(rejected.length,0);
   a.equal(report.checked.length,cards.length);a.deepEqual(report.connectionErrors,[]);
   if(!ready)a.equal(report.requests.length,0);
  },{kind:'QA only, verified local review, '+report.origin,media,initialSize:[330,620],beforeNavigate:connect});
  report.completed=true;
  if(base)report.coverage=repeat.checkPair(base,report);
 }catch(e){report.completed=false;report.error=e.stack;throw e;}
 finally{
  report.finished=new Date().toISOString();
  fs.mkdirSync(output,{recursive:true});d.save(path.join(output,'integrity.json'),report);
  console.log({op,completed:report.completed,checked:report.checked.length,read:report.requests.length,rejected:report.requests.filter(x=>!x.verified).map(x=>x.id),loops:report.play.length,errors:report.connectionErrors});
 }
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
