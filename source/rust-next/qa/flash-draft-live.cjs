'use strict';
// Real CEP input on a temporary lab layer. Do not send host requests while
// a thumb is held. No setup, host preview or update can be auto-replayed.
const {fs,id,cfg,path:p,call,js,click,enter,main,until,ready,details,signature,probe,wait,ensure,shot,assert:a}=require('./controls.cjs');
const [tag,key='master',kind='state',frame='155']=process.argv.slice(3);
a.match(tag,/^[a-z0-9-]{1,32}$/);a.equal(id,'ae501');a.ok(['master','flash','bloom'].includes(key));
a.ok(['state','quick','escape','scrub','repeat','keyboard','keyesc','return'].includes(kind));a.ok(+frame>=0&&+frame<=468&&Number.isInteger(+frame));
const root=p.join(cfg.proof,'flash-live',cfg.content,tag),sel='#groups [data-param="'+key+'"] input[type=range]';
const store=(k,v)=>fs.writeFileSync(p.join(root,k+'.json'),JSON.stringify(v,null,1),{flag:'wx'});
const at=()=>new Date().toISOString();
const stable='DovePanelInfo().page==="adjust"&&!DoveStudioState().editing&&!DoveStudioState().busy&&!DoveStudioState().uncertain&&!DoveStudioState().locked&&!DoveTransport.unsettled().length&&!DoveTransport.observationPending()&&!DoveRust.details().pending&&!document.getElementById("peakFrame").hidden&&!document.getElementById("peakFrame").parentElement.classList.contains("is-waiting")';
const idle=()=>until(stable,65000);
const press=(key,code,repeat=false,up=false)=>call('Input.dispatchKeyEvent',{type:up?'keyUp':'rawKeyDown',key,code:key,windowsVirtualKeyCode:code,autoRepeat:repeat});
const esc=async()=>{await press('Escape',27);await press('Escape',27,false,true);};
const input=(type,pos,hold=true)=>call('Input.dispatchMouseEvent',{type,...pos,button:hold?'left':'none',buttons:hold&&type!=='mouseReleased'?1:0,clickCount:hold?1:0});
function snapshot(sel,k){
 const q=document.querySelector(sel),s=DoveStudioState(),d=DovePanelInfo(),h=document.getElementById('peakFrame'),r=q.getBoundingClientRect(),b=h.getBoundingClientRect();
 return {s,monitor:DoveFlashMonitor.info(),controls:{disabled:q.disabled,min:+q.min,max:+q.max,step:+q.step,w:r.width,x:r.left,y:r.top+r.height/2,preview:[b.left,b.top,b.width,b.height],inner:[innerWidth,innerHeight]},
  value:d.params[k],visible:!document.hidden&&!h.hidden&&!h.parentElement.classList.contains('is-waiting'),tx:DoveRust.details().timings.filter(e=>e.action==='update'||e.action==='previewPeak'),now:performance.now(),err:document.getElementById('errorBar').hidden?null:document.getElementById('errorBar').innerText};
}
const query=()=>js('('+snapshot.toString()+')('+JSON.stringify(sel)+','+JSON.stringify(key)+')');
function attach(selector,field){
 const q=document.querySelector(selector),img=document.getElementById('peakFrame');
 if(!q||window.__doveDraftTrial)throw Error('occupied');
 let inputs=[],decoded=[],ups=[],starts=[],changes=[],bg=img.src,closed=false;
 const now=()=>performance.now();
 function value(){return DovePanelInfo().params[field];}
 function start(e){if(!e.repeat)starts.push({trusted:e.isTrusted,type:e.type,t:now()});}
 function release(e){ups.push({trusted:e.isTrusted,type:e.type,t:now(),key:e.key||null});}
 function change(e){changes.push({t:now(),v:value(),trusted:e.isTrusted});}
 function load(){const item={t:now(),v:value(),rev:DoveStudioState().revision,w:img.naturalWidth,h:img.naturalHeight};decoded.push(item);
   requestAnimationFrame(()=>{item.rAF=now();item.visible=!img.hidden&&!document.querySelector('.flash-monitor:not([hidden]),.flash-retained:not([hidden])');});}
 function input(e){
  const sample={t:now(),trusted:e.isTrusted};
  if(!e.isTrusted){sample.stack=String(new Error().stack);sample.restored=+q.value;}
  inputs.push(sample);const last=inputs.length;sample.attempts=0;
  requestAnimationFrame(function check(){
    sample.attempts++;
    if(closed)return;
    if(last!==inputs.length){
      if(!sample.raf0)sample.raf0={kind:'superseded',t:now()};
      sample.superseded=true;return;
    }
    const rect=v=>{const r=v.getBoundingClientRect();return [r.left,r.top,r.width,r.height];};
    const box=document.querySelector('.flash-monitor:not([hidden])'),s=DoveStudioState();
    sample.first=now();sample.v=value();sample.rev=s.revision;sample.held=s.editing;sample.visible=!!box;
    if(!sample.raf0){
      // Preserve the FIRST observation even if a later callback finds
      // the new result. An older canvas is intentionally never a hit.
      const old=document.querySelector('.flash-retained:not([hidden])');
      const kind=old&&box?'collision':old?'previous':box?'current':img.hidden?'hidden':'base';
      const first=sample.raf0={kind,t:sample.first,rev:s.revision,held:s.editing,same:img.src===bg};
      const surface=box||old;
      if(surface){
        const pane=surface.querySelector('canvas'),meta=surface.dataset,a=rect(pane),b=rect(img);
        first.seq=+meta.revision;first.field=meta.parameter;first.draw=+meta.value;
        first.aligned=!!a[2]&&!!a[3]&&a.every((v,i)=>Math.abs(v-b[i])<1.2)&&
          getComputedStyle(pane).visibility==='visible'&&getComputedStyle(surface).visibility==='visible';
        if(old){
          const info=DoveFlashMonitor.info();
          first.pending=+meta.pending;first.staleBadge=surface.querySelector('span').textContent==='上一快览';
          first.owned=!!info.retained&&!info.visible&&info.displayed===first.seq;
        }
      }
    }
    if(box) {
      const cv=box.querySelector('canvas');
      sample.draw=+box.dataset.value;sample.field=box.dataset.parameter;sample.sequence=+box.dataset.revision;
      sample.rect=rect(cv);sample.grid=rect(img);sample.shape=[cv.width,cv.height];sample.same=img.src===bg;
      requestAnimationFrame(()=>{sample.paint=now();});
    }else if(sample.held&&sample.attempts<10){requestAnimationFrame(check); }
  });
 }
 const rows=[[q,'input',input],[q,'change',change],[q,'mousedown',start],[q,'keydown',start],[document,'mouseup',release],[document,'keyup',release],[img,'load',load]];
 rows.forEach(r=>r[0].addEventListener(r[1],r[2],false));
 window.__doveDraftTrial={read:()=>({inputs,decoded,ups,starts,changes,now:now()}),close:()=>{closed=true;rows.forEach(r=>r[0].removeEventListener(r[1],r[2],false));delete window.__doveDraftTrial;}};
 return now();
}
const stats=xs=>{const v=xs.slice().sort((x,y)=>x-y),n=v.length;if(!n)return null;return {n,min:v[0],median:(v[(n-1)>>1]+v[n>>1])/2,p95:n>=20?v[Math.ceil(.95*n)-1]:null,max:v[n-1]};};
const recordPng=(name,s)=>{
 a.match(s,/^data:image\/png;base64,/);const b=Buffer.from(s.split(',')[1],'base64');
 fs.writeFileSync(p.join(root,name+'.png'),b,{flag:'wx'});return [b.readUInt32BE(16),b.readUInt32BE(20)];
};
main(async()=>{
 const old=await ready(),ui=await query();
 if(kind==='state'){console.log(JSON.stringify({monitor:ui.monitor,v:ui.value,screen:ui.controls,frame:ui.s.frame,err:ui.err,bound:ui.s.bound&&ui.s.bound.uid,trial:await js('!!window.__doveDraftTrial')}));return;}
 a.equal(old.instances.length,1);a.equal(old.frame,+frame);a.equal(old.layers,48);
 const original=await details(),src=await signature();a.ok(original.live.active&&original.live.light);a.equal(original.live.preset,'flash');
 await idle();await until('DoveFlashMonitor.info().ready',15000);
 await js('document.querySelector('+JSON.stringify(sel)+').scrollIntoView({block:"nearest"}); true');
 const init=await query(),b=init.s.bound,q=init.controls;
 a.equal(b.uid,original.live.uid);a.equal(b.cue.peak,+frame);a.ok(init.visible&&init.monitor.ready&&!q.disabled&&q.w>=64);
 a.equal(init.err,null);a.equal(b.preset,'flash');
 fs.mkdirSync(p.dirname(root),{recursive:true});fs.mkdirSync(root);
 const seq=await js('('+attach.toString()+')('+JSON.stringify(sel)+','+JSON.stringify(key)+')');
 store('request',{at:at(),src,seq,init,original,kind,key,frame,tag,content:cfg.content});
 let pointer=null,held=null,beforeRelease=null,trace,finalState,after,pair=false,failed=null;
 const point=(v)=>({x:q.x+6+(v-q.min)/(q.max-q.min)*(q.w-12),y:q.y});
 try{
  const keyboard=/^key/.test(kind),cancel=kind==='escape'||kind==='keyesc'||kind==='return';
  if(keyboard){
   await js('document.querySelector('+JSON.stringify(sel)+').focus();true');
   for(let j=0;j<8;j++){await press('ArrowLeft',37,j>0);await wait(45);}
  }else{
   const start=point(init.value);
   await input('mouseMoved',start,false);
   a.equal(await js('document.elementFromPoint('+start.x+','+start.y+')===document.querySelector('+JSON.stringify(sel)+')'),true);
   await input('mousePressed',start);pointer=start;
   const first=performance.now(),span=kind==='scrub'?30000:kind==='repeat'?1400:380;
   for(let i=0;i<1600;i++){
    const t=performance.now()-first;
    const ratio=Math.min(1,t/span);
    const n=kind==='scrub'?Math.round(5+85*(.5+Math.cos(ratio*Math.PI*20)*.5)):Math.round(95-90*ratio);
    pointer=kind==='return'&&t>=span?start:point(Math.min(q.max,n));
    await input('mouseMoved',pointer);
    if(t>=span)break;await wait(kind==='scrub'?20:kind==='repeat'?14:28);
   }
  }
  await wait(70);held=await query();store('held',held);
  beforeRelease=await js('__doveDraftTrial.read()');store('pending',beforeRelease);
  if(held.monitor.visible){
    const draft=await js('document.querySelector(".flash-monitor canvas").toDataURL("image/png")');
    recordPng('held',draft);pair=true;
    await shot(ensure('draft-'+tag+'-held'));
  }
  store('release-intent',{utc:at(),kind,pointer});
  if(cancel&&kind!=='return')await esc();
  if(keyboard)await press('ArrowLeft',37,false,true);
  else {const pos=pointer;pointer=null;await input('mouseReleased',pos);}
  await idle();await wait(160);
  trace=await js('__doveDraftTrial.read()');finalState=await query();after=await details();
  store('trace',{held,trace,finalState,after});
  recordPng('final',await js('document.getElementById("peakFrame").src'));
  a.equal(await signature(),src);a.equal(original.live.uid,after.live.uid);a.equal(finalState.s.bound.uid,b.uid);a.equal(finalState.err,null);
  const changes=u=>u.tx.filter(t=>t.action==='update'&&!init.tx.some(v=>t.id===v.id));
  a.equal(changes(held).length,0);a.ok(held.s.editing);a.equal(held.s.bound.uid,b.uid);a.ok(!held.s.busy);a.ok(beforeRelease.inputs.length>0);
  a.equal(changes(finalState).length,cancel?0:1);
  if(!cancel){a.equal(changes(finalState)[0].code,'');a.equal(changes(finalState)[0].uid,b.uid);}
  a.equal(Math.fround(after.live.params[key]),Math.fround(cancel?init.value:held.value));a.equal(Math.fround(finalState.value),Math.fround(after.live.params[key]));
  const seen=trace.inputs.filter(x=>x.visible&&x.held);a.ok(seen.length>0,'no visible monitor');
  const firstStates={previous:0,current:0,base:0,hidden:0,superseded:0,missing:0};
  const firstTimes=[],baseAfterDraft=[];
  let earlier=false;
  for(const h of trace.inputs){
    const c=h.raf0;
    if(!c){firstStates.missing++;continue;}
    a.ok(Object.prototype.hasOwnProperty.call(firstStates,c.kind),'invalid or overlapping first rAF states');
    firstStates[c.kind]++;firstTimes.push(c.t-h.t);
    if(c.held&&c.kind==='base'&&earlier)baseAfterDraft.push({rev:c.rev,delay:c.t-h.t});
    if(c.kind==='previous'){
      a.ok(c.held&&c.owned&&c.staleBadge&&c.aligned&&c.same);
      a.ok(Number.isSafeInteger(c.seq)&&Number.isFinite(c.draw)&&c.seq<c.rev&&c.pending===c.rev);
      a.equal(c.field,key);
      if(h.visible){a.ok(h.attempts>1);a.equal(c.rev,h.sequence);}
    }
    if(c.kind==='current'){
      a.ok(c.aligned&&c.same);a.equal(c.seq,c.rev);a.equal(c.field,key);a.equal(h.attempts,1);
    }
    if(h.visible&&h.held)earlier=true;
  }
  for(const h of seen){
    a.ok(h.same);
    if(!h.trusted){
      // A pinned move through the initial pixel restores the precise value.
      // Unrelated synthetic events or restored values must still fail.
      a.ok(trace.starts[0].trusted&&trace.starts[0].type==='mousedown');
      a.match(h.stack,/emit [^\n]*studio-input\.js/);a.match(h.stack,/move [^\n]*studio-input\.js/);
      a.equal(Math.fround(h.restored),Math.fround(init.value));a.equal(h.restored,h.draw);
    }a.equal(h.rev,h.sequence);a.equal(h.field,key);a.equal(h.v,h.draw);
    a.ok(h.rect.every((x,i)=>Math.abs(x-h.grid[i])<1.2),'alignment');
    a.ok(h.rect[2]>0&&h.rect[3]>0);
  }
  a.ok(!finalState.monitor.visible&&finalState.visible);
  const actual=trace.decoded.at(-1),up=trace.ups.at(-1);
  a.ok(actual&&actual.visible&&up&&up.trusted&&actual.rAF>=up.t);
  a.ok(seen.some(h=>h.trusted));
  const metrics={trace:trace.inputs.length,visible:seen.length,trusted:seen.filter(h=>h.trusted).length,pinned:seen.filter(h=>!h.trusted).length,superseded:trace.inputs.filter(x=>x.superseded).length,atFirstRaf:seen.filter(x=>x.attempts===1).length,started:trace.starts[0],released:up,firstMs:seen[0].first-trace.starts[0].t,
   renderSlot:stats(seen.map(x=>x.first-x.t)),nextSlot:stats(seen.filter(x=>x.paint).map(x=>x.paint-x.t)),
   gaps:stats(seen.slice(1).map((x,i)=>x.first-seen[i].first)),confirmedSlotMs:actual.rAF-up.t,decodedMs:actual.t-up.t,host:changes(finalState)[0]?.totalMs,verifiedPair:pair&&!cancel,
    firstStates,firstTimes:stats(firstTimes),baseAfterDraft,
    note:'CEF rAF callbacks, retained frames and decoded-frame observations. Hardware scan-out time remains unmeasured.'};
  store('complete',{at:at(),metrics});console.log(tag,JSON.stringify(metrics));
 }catch(e){failed=e;store('interrupted',{at:at(),error:String(e.stack||e),pointer});throw e;}
 finally{
   if(pointer){await esc();await input('mouseReleased',pointer);}
   await js('if(window.__doveDraftTrial){window.__doveDraftTrial.close();}true');
 }
});
