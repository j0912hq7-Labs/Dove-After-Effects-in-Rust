'use strict';
// One lab instance, its displayed pixels and the matching original. Includes
// every host readback. A partial folder belongs to its old test forever.
const {id,cfg,fs,path:p,js,enter,main,until,wait,val,signature,details,ready,assert:a}=require('./controls.cjs'),crypto=require('node:crypto');
const [tag,mode='read']=process.argv.slice(3);
a.match(tag,/^[a-z0-9-]{2,26}$/);a.ok(['read','measure','short','screen'].includes(mode));a.equal(id,'ae501');
const folder=p.join(cfg.proof,'flash-draft',cfg.content,tag),file=(k,v)=>fs.writeFileSync(p.join(folder,k+'.json'),JSON.stringify(v,null,1),{flag:'wx'});
const sha=buf=>crypto.createHash('sha256').update(buf).digest('hex');
const steady='!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().uncertain&&!DoveStudioState().locked&&!DoveRust.details().pending&&!DoveTransport.unsettled().length&&document.getElementById("peakFrame").complete&&!document.getElementById("peakFrame").hidden&&!document.getElementById("peakFrame").parentElement.classList.contains("is-waiting")&&document.getElementById("proofNav").dataset.frame==="155"';
const read=()=>js('({s:DoveStudioState(),p:DovePanelInfo().params,tx:DoveRust.details().timings.filter(x=>x.action==="update"||x.action==="previewPeak"),time:performance.now()})');
function pic(k,str){
 a.ok(str.startsWith('data:image/png;base64,'));const b=Buffer.from(str.slice(22),'base64'),r={w:b.readUInt32BE(16),h:b.readUInt32BE(20),sha:sha(b)};
 a.ok(r.w>100&&r.w<=540&&r.h>170&&r.h<=960);fs.writeFileSync(p.join(folder,k+'.png'),b,{flag:'wx'});return r;
}
main(async()=>{
 const root=await ready(),init=await details(),source=await signature();a.equal(root.ae,'27.0x78');a.equal(root.comp,2);a.equal(root.frame,155);a.equal(root.layers,48);a.equal(root.instances.length,1);a.equal(init.live.preset,'flash');
 const check=(q)=>{a.equal(q.s.bound.uid,init.live.uid);a.equal(q.s.bound.targetId,init.live.id);a.equal(q.s.frame,155);a.ok(q.s.bound.active);a.equal(q.s.bound.cue.peak,155);a.equal(q.s.displayProfile.bpc,8);};
 await until(steady,60000);const start=await read();check(start);
 const values=({master,flash,bloom,highlightSafe})=>[master,flash,bloom,highlightSafe];
 const state=values(start.p);a.deepEqual(state,values(init.live.params));
 if(mode==='read'){console.log(state,source,init.live.uid);return;}
 a.deepEqual(state,mode==='screen'?[100,90,0,1]:[100,55,30,0]);a.equal(start.p.shakeOn,0);
 fs.mkdirSync(p.dirname(folder),{recursive:true});fs.mkdirSync(folder);file('start',{root,init,source,start,tag,mode,utc:new Date()});
 const orig=await js('(async()=>{let s=DoveStudioState(),b=s.bound,raw=await DoveProofSource.read({id:"sweep-'+tag+'",frame:155,original:true,revision:s.revision,session:s.session,projectKey:s.projectKey,compId:s.compId,uid:b.uid,targetId:b.targetId});if(s.revision!==DoveStudioState().revision)throw Error("changed");return [raw.src,document.getElementById("peakFrame").src]})()');
 const raw=pic('raw',orig[0]),base=pic('baseline',orig[1]),observed=[];
 a.equal(raw.w,base.w);a.equal(raw.h,base.h);file('seed',{raw,base});
 let prior=start;
 const set=mode==='short'?[0,1,5,17,55,73,100]:[0,1,2,3,5,6,10,15,17,20,25,33,40,50,55,60,67,73,75,80,90,95,99,100];
 for(const [key,idx] of [['master',0],['flash',1],['bloom',2]]){
  for(const n of set.filter(x=>x!==state[idx]).concat(state[idx])){
   const g=key+'-'+String(n).padStart(3,'0'),exp=state.slice();exp[idx]=n;
   const pre=await read();check(pre);a.deepEqual(values(pre.p),values(prior.p));a.equal(pre.s.bound.sig,prior.s.bound.sig);
   file('intent-'+g,{utc:new Date(),key,n,base:pre.s.bound.sig,uid:init.live.uid});
   const tm=performance.now();
   await enter(val(key),n);
   await until('DovePanelInfo().params.'+key+'==='+n+'&&DoveStudioState().revision>'+pre.s.revision+'&&'+steady,65000);
   const ms=performance.now()-tm,post=await read();check(post);a.deepEqual(values(post.p),exp);
   const view=pic(g,await js('document.getElementById("peakFrame").src'));
   const native=await details(),events=post.tx.filter(t=>!pre.tx.some(x=>x.id===t.id));
   const event=events.filter(t=>t.action==='update'),preview=events.filter(t=>t.action==='previewPeak');
   const entry={g,key,n,ms,values:exp,view,events,uid:post.s.bound.uid,sig:post.s.bound.sig,revision:post.s.revision,host:values(native.live.params)};
   file(g,entry);
   a.equal(event.length,1);a.equal(event[0].uid,init.live.uid);a.equal(event[0].code,'');a.equal(preview.length,1);a.equal(preview[0].code,'');a.equal(preview[0].uid,init.live.uid);
   a.equal(native.live.uid,init.live.uid);a.equal(native.live.id,init.live.id);a.deepEqual(entry.host,exp);
   a.equal(view.w,raw.w);a.equal(view.h,raw.h);
   if(key==='master'&&n===0)a.equal(view.sha,raw.sha);
   if(n===state[idx])a.equal(view.sha,base.sha);
   observed.push(entry);prior=post;
  }
  console.log(key,observed.length,'samples so far');
 }
 a.equal(await signature(),source);file('complete',{raw,base,source,content:cfg.content,observed});console.log('done',tag);
});
