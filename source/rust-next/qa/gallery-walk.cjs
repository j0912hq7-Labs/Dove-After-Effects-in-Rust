'use strict';
// Actual CEF scroll + synthetic hover events, no evalScript, clicks or parameter writes.
// node qa/gallery-walk.cjs ae501 <hash> <key> final1 library|camera
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs'),ov=require('./studio-overlay.cjs');
const check=require('./studio-gallery-audit.cjs');
async function hover(w,id,poster,width=192,height=108) {
 const doc=w.document,page=doc.getElementById('page-library');
 if(doc.hidden||!page||w.DovePanelInfo().page!=='library')throw Error('library not visible');
 const card=Array.from(page.querySelectorAll('.studio-item [data-card]')).find(b=>b.dataset.card===id);
 if(!card||card.offsetWidth===0)throw Error(id+' not in the displayed set');
 const reduced=doc.documentElement.classList.contains('reduce-motion')||w.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const wait=ms=>new Promise(resolve=>w.setTimeout(resolve,ms));
 const enter=t=>card.dispatchEvent(new w.MouseEvent(t,{bubbles:false,view:w}));
 const started=w.performance.now();
 card.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});
 const sheet=()=>card.querySelector('canvas.studio-sheet');
 let canvas;
 while(w.performance.now()-started<5500){
  canvas=sheet();
  if(canvas&&card.dataset.example==='AE 样片'){
   const r=canvas.getBoundingClientRect();
   if(card.contains(doc.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)))break;
   canvas=null;
  }
  await wait(35);
 }
 if(!canvas||canvas.width!==width||canvas.height!==height)throw Error(id+' no unobstructed poster '+card.dataset.sheetError);
 const badge=card.querySelector('.studio-alpha-badge'),rb=badge&&badge.getBoundingClientRect(),frame=canvas.getBoundingClientRect();
 const checker=badge&&{text:badge.textContent,inside:rb.left>=frame.left-.1&&rb.right<=frame.right+.1&&rb.top>=frame.top-.1&&rb.bottom<=frame.bottom+.1};
 const cells=[],timeline=[],still=[];
 let next=-1,full=0,last=-1;
 const placed={width:frame.width,height:frame.height,dpr:w.devicePixelRatio,viewport:[w.innerWidth,w.innerHeight]};
 function capture(phase){
  const el=sheet();
  if(!el||!el.isConnected||doc.hidden||el.width!==width||el.height!==height)throw Error('missing sheet '+id);
  const index=Number(el.dataset.frame);
  if(!Number.isInteger(index)||index<0||index>=12)throw Error('bad frame '+id);
  if(!phase){
   if(index===last)return;
   timeline.push([index,Math.round(w.performance.now()-started)]);
   if(index===0){if(next===12)full++;next=1;}
   else next=index===next?next+1:-1;
   last=index;
   if(cells.some(v=>v.frame===index))return;
  }
  const bytes=el.getContext('2d').getImageData(0,0,width,height).data;
  let rgb='';
  const packed=new Uint8Array(width*height*3);
  for(let i=0,j=0;i<bytes.length;i+=4){
   if(bytes[i+3]!==255)throw Error(id+' not opaque');
   packed[j++]=bytes[i];packed[j++]=bytes[i+1];packed[j++]=bytes[i+2];
  }
  for(let i=0;i<packed.length;i+=16384)rgb+=String.fromCharCode.apply(null,packed.subarray(i,i+16384));
  if(phase){still.push({id,frame:index,phase,rgb:w.btoa(rgb)});return;}
  cells.push({id,frame:index,rgb:w.btoa(rgb)});
 }
 const shown=Math.round(w.performance.now()-started),before=Number(canvas.dataset.frame);
 capture('arrival');
 try{
  enter('mouseenter');
  const t=w.performance.now();
  while(w.performance.now()-t<(reduced?210:1800)){
   await wait(12);
   capture();
   if(cells.length===12&&full)break;
  }
 }finally{enter('mouseleave');}
 await wait(50);
 capture('reset');
 return {id,shown,before,after:Number(sheet().dataset.frame),poster,reduced,cards:cells,checker,timeline,still,placed,full};
}
function verifyFrames(result,c){
 const poster=(c.cover??(c.peak-c.first));
 a.equal(result.id,c.id);a.equal(result.poster,poster);
 check.decode({cards:result.still});
 a.deepEqual(result.still.map(s=>[s.phase,s.frame]),[['arrival',result.before],['reset',poster]]);
 for(const cell of [...result.still,...result.cards]){
  a.equal(cell.id,c.id);a(Number.isInteger(cell.frame)&&cell.frame>=0&&cell.frame<12);
  a.equal(cell.hash,c.frames[cell.frame].cell,c.id+'@'+cell.frame);
 }
 a.equal(result.after,poster,c.id+' did not reset to its poster');
 a.equal(result.cards.length,new Set(result.cards.map(t=>t.frame)).size,'repeated cell index');
 if(result.reduced)a.deepEqual(result.cards.map(t=>t.frame),[poster]);
 return result;
}
function code(w,s){return '(function(w){return '+s+';})('+w+')';}
function main([id,content,key,tag,kind,...extra]){
 a.equal(extra.length,0);a.equal(id,'ae501');a.match(content,/^[a-f0-9]{8}$/);
 a.match(key,/^[a-z][a-z0-9-]{0,17}$/);a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
 a(['library','camera'].includes(kind));a.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const {status,trace,traceHash}=ov.getImport(id,tag),cfg=d.config(id);a.equal(cfg.content,content);
 if(cfg.zip)require('./zip-host.cjs').confirm(content,cfg.zip,'check');
 const ext=cfg.zip?'DoveRust':'DoveRustLab_'+id;
 a.equal(path.resolve(cfg.extension),path.resolve(process.env.APPDATA,'Adobe','CEP','extensions',ext));
 const frozen=imp.sourceOf(cfg,content,imp.snapshot());a.deepEqual(frozen.diff,[]);
 const root=d.child(d.resultRoot(cfg,true),['pending','studio-gallery',content],true);
 a(!fs.existsSync(path.join(root,key)),'choose a new evidence key');
 const folder=d.child(root,[key],true);
 const rows=trace.cards.filter(c=>(c.kind==='camera')===(kind==='camera'));
 const expected=new Map(rows.map(c=>[c.id,c]));a.equal(expected.size,kind==='camera'?17:107);
 const h=require('./native-lib.cjs'),w=kind==='camera'?'document.getElementById("module-camera").contentWindow':'window';
 const journal=()=>h.js(code(w,'({page:w.DovePanelInfo().page,details:w.DoveRust.details()})'));
 const reads=[];
 let last;
 return h.main(async()=>{
  const before=await journal(),view=await h.js(check.script(kind,false));
  check.runtime(view,cfg,status);a(view.connected&&!view.locked&&view.active&&!view.hidden);
  last=before.details.timings.at(-1)?.seq||0;
  async function observeReads(){
   let current=await journal();
   for(let i=0;i<20&&current.details.pending;i++){await h.wait(25);current=await journal();}
   const {details:r}=current;
   a.equal(current.page,'library');a.equal(r.content,content);a.equal(r.pending,0);
   a.equal(r.pid,before.details.pid);a.equal(r.alive,true);
   last=readOnlyRange(last,r.timings,reads,kind);
  }
  const snapshot=await h.js(code(w,'({scroll:w.document.getElementById("page-library").scrollTop,visible:Array.from(w.document.querySelectorAll(".studio-item [data-card]")).filter(b=>b.offsetWidth>0).map(b=>b.dataset.card)})'));
  const left=[...expected.keys()].filter(x=>!snapshot.visible.includes(x));
  d.save(path.join(folder,'intent.json'),{kind,tag,traceHash,content,snapshot,left,at:new Date().toISOString()});
  a.equal(snapshot.visible.length,new Set(snapshot.visible).size);
  const summary=[];
  try{
   for(const name of snapshot.visible){
    const c=expected.get(name);a(c,name);
    const result=check.decode(await h.js('('+hover.toString()+')('+w+','+JSON.stringify(name)+','+Number((c.cover??(c.peak-c.first)))+','+d.profile.cell.join(',')+')'));
    verifyFrames(result,c);
    if(c.background==='checker'){
     a.equal(result.checker?.text,'透明背景');a(result.checker.inside);
    }else a(!result.checker);
    a(result.cards.length,name);
    const matches=result.cards.length===(result.reduced?1:12);
    const cadence=require('./studio-integrity-cycle.cjs').coverage(result.timeline.map(t=>t[0]));
    a.equal(result.full,cadence.full);a(result.placed.width>0&&result.placed.height>0);
    const proof=path.join(folder,name+'.json');d.save(proof,result);
    const sha=d.sha(fs.readFileSync(proof));
    summary.push({id:name,shown:result.shown,arrival:result.before,poster:result.poster,frames:result.cards.length,reduced:result.reduced,matches,sha,cadence,placed:result.placed});
    await observeReads();
    if(summary.length%10===0)console.log(summary.length,name);
   }
  }finally{await h.js(code(w,'(w.document.getElementById("page-library").scrollTop='+Number(snapshot.scroll)+')'));}
  await observeReads();
  a.deepEqual(h.errors,[]);a.equal(d.config(id).content,content);a.deepEqual(imp.sourceOf(cfg,content,imp.snapshot()),frozen);
  const missing=summary.filter(v=>!v.matches).map(v=>v.id),frames=summary.reduce((n,r)=>n+r.frames,0);
  const gaps=summary.filter(v=>!v.reduced&&!v.cadence.full).map(v=>v.id);
  d.save(path.join(folder,'result.json'),{kind,tag,traceHash,content,expected:expected.size,left,missing,gaps,frames,summary,
   at:new Date().toISOString(),firstSequence:before.details.timings.at(-1)?.seq||0,lastSequence:last,reads,syntheticHover:true,script:d.sha(fs.readFileSync(__filename))});
  console.log({key,kind,inspected:summary.length,frames,left,missing,gaps});
 });
}
if(require.main===module)main(process.argv.slice(2));
// Auto-follow polls the active layer about every 1.5 seconds. Only accept
// successful, contiguous selection/status reads while the panel stays idle.
function readOnlyRange(last,timings,reads,kind='library'){
 const allowed=kind==='camera'?['camStatus']:['selected','status'];
 a(Number.isSafeInteger(last)&&last>=0);
 for(const t of timings){
  if(t.seq<=last)continue;
  a.equal(t.seq,last+1,'lost panel history');
  a(allowed.includes(t.action),'unexpected action '+t.action);
  a.equal(t.code,'',t.code);
  reads.push({seq:t.seq,id:t.id,action:t.action,frame:t.frame});
  last=t.seq;
 }
 a.equal(timings.at(-1)?.seq||0,last,'history reset');
 return last;
}
module.exports={hover,code,readOnlyRange,verifyFrames};
