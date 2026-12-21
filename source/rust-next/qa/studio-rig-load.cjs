'use strict';
const {A,sha}=require('./legacy-plan.cjs');
const host=require('./studio-rig-load-host.cjs');
const modes={loadPilot:1,loadCross:2,load20:20};
const measures=['empty','four','clear','slot','copy','early','late'];
const tags=['empty','plain','rich'];
const round=n=>Math.round(n*1000)/1000;
function plan(mode){
 A(Object.hasOwn(modes,mode));const jobs=[],blocks=modes[mode];
 function enqueue(data){jobs.push({disable:false,...data,index:jobs.length+1});}
 function batch(variant,from,to,kind){
  for(let n=from;n<to;n+=5)enqueue({variant,from:n,to:Math.min(n+5,to),kind});
 }
 function compare(count,kind,viewer,sets,series,group=measures){
  for(let block=0;block<sets;block++){
   const pivot=Math.floor(block/2)%group.length;
   const order=group.slice(pivot).concat(group.slice(0,pivot));
   if((block+count+kind)%2)order.reverse();
   for(const method of order)enqueue({variant:'probe',method,viewer,count,kind,series,block:block+1});
  }
 }
 const quick=mode==='loadPilot';
 batch('grow',0,1,2);compare(1,2,'active',blocks,'initial');
 batch('grow',1,10,2);compare(10,2,'active',blocks,'ten',quick?['empty','four','clear']:measures);
 batch('grow',10,29,2);compare(29,2,'active',blocks,'loaded');
 compare(29,2,'hidden',quick?1:blocks,'hidden',quick?['empty','four']:measures);
 if(!quick){
  batch('change',0,29,1);compare(29,1,'active',blocks,'plain');
 }
 batch('change',0,29,0);compare(29,0,'active',blocks,'empty',quick?['empty','four','clear']:measures);
 batch('change',0,29,2);compare(29,2,'active',quick?1:blocks,'return',quick?['empty','four']:measures);
 return {mode,blocks,jobs};
}
const shape=[640,360,4,14];
function verifyShell(z,base){
 const s=z.shell,ids=[s.empty,s.bare,s.rich,s.hidden,...s.slots,s.sentinel];
 A.equal(s.slots.length,2);A(s.rows.length<=29);
 const src=[s.empty,s.bare,s.rich,s.hidden],ln=[...s.slots,s.sentinel];
 for(const r of s.rows){
  A.equal(r.sources.length,3);A.equal(r.links.length,2);A([0,1,2].includes(r.kind));
  src.push(...r.sources);ln.push(...r.links);
 }
 A(src.concat(ln).every(n=>Number.isSafeInteger(n)&&n>0));
 A.equal(new Set(src).size,src.length);A.equal(new Set(ln).size,ln.length);
 if(Number.isFinite(base))A.equal(z.doc.items,base+4+3*s.rows.length);
 return sha(JSON.stringify(s));
}
function transition(prev,job,z,base){
 verifyShell(z,base);
 const next=z.shell;
 if(!prev){A(!next.rows.length&&next.rich===z.id);return;}
 const root={...prev,rows:[]};A.deepEqual({...next,rows:[]},root);
 if(job.variant==='grow'){
  A.equal(prev.rows.length,job.from);A.equal(next.rows.length,job.to);A.deepEqual(next.rows.slice(0,job.from),prev.rows);
  A(next.rows.slice(job.from).every(r=>r.kind===2));
 }else if(job.variant==='change'){
  A.deepEqual(next.rows,prev.rows.map((r,i)=>i>=job.from&&i<job.to?{...r,kind:job.kind}:r));
 }else{
  A.deepEqual(next,prev);A.equal(next.rows.length,job.count);A(next.rows.every(r=>r.kind===job.kind));
 }
}
function sample(job,z,template){
 A.equal(job.variant,z.variant);A(!z.disable&&!job.disable&&!z.doc.disabled&&!z.doc.rendering);
 A.deepEqual(template,shape);A.deepEqual(z.shape,shape);A(z.id>0);
 const fingerprint=verifyShell(z),stages={},keys=[];
 for(const [k,us] of z.steps){
  A.match(k,/^[A-Za-z]+$/);A(Number.isFinite(us)&&us>=0);
  stages[k]=(stages[k]||0)+us;keys.push(k);
 }
 A.equal(z.us,z.steps.reduce((t,v)=>t+v[1],0));
 const expect=[],m=job.method;
 if(!job.index)expect.push('templates','plainLayers','richLayers','reserveActive','reserveHidden');
 else if(job.variant==='grow'||job.variant==='change'){
  A(job.to>job.from&&job.to-job.from<=5);
  for(let i=job.from;i<job.to;i++){
   if(job.variant==='grow')expect.push('sources','addActive','setupActive','addHidden','setupHidden');
   else expect.push('replaceActive','replaceHidden');
  }
 }else{
  A.equal(job.variant,'probe');A(measures.includes(m));
  if(m==='clear')expect.push('deselect');
  if(m!=='empty'&&m!=='late')expect.push('decorate');
  if(m==='copy')expect.push('duplicate');
  expect.push(['copy','slot'].includes(m)?'replaceSource':'addHost');
  if(m==='late')expect.push('decorate');
  expect.push('hostFlags');
  A.equal(z.beforeSelection,1);A.equal(z.atStartSelection,m==='clear'?0:1);
  A(Number.isFinite(z.cleanupUs)&&z.cleanupUs>=0);
  A(z.indexInParent>=1&&z.indexInParent<=job.count+2);
  A(Math.abs(z.wallMs-(z.us-(stages.deselect||0))/1000)<=Math.max(120,z.wallMs*.12),'clock mismatch');
 }
 A.deepEqual(keys,expect);
 const ms=round(z.us/1000),parts=Object.fromEntries(Object.entries(stages).map(([k,v])=>[k,round(v/1000)]));
 const work=round(ms-(parts.decorate||0)),attachment=round((parts.addHost||0)+(parts.replaceSource||0)+(parts.duplicate||0));
 const result={...job,ms,work,attachment,parts,elapsed:z.elapsedMs,signature:fingerprint,items:z.doc.items,priors:z.shell.rows.length};
 if(job.variant==='probe')Object.assign(result,{indexInParent:z.indexInParent,beforeSelection:z.beforeSelection,
   atStartSelection:z.atStartSelection,afterSelection:z.afterSelection,cleanupMs:round(z.cleanupUs/1000)});
 return result;
}
function summarize(rows,seed,stats){
 A(rows.length&&seed.variant==='loadSeed');
 const groups={},growth=[],map=new Map(),pairs=[];
 for(const x of rows){
  if(x.variant==='grow'){
   growth.push({from:x.from,to:x.to,addActive:x.parts.addActive,addHidden:x.parts.addHidden,total:x.ms});continue;
  }
  if(x.variant!=='probe')continue;
  const key=x.series+'-'+x.method;
  if(!map.has(key))map.set(key,[]);
  map.get(key).push(x);
 }
 for(const [key,v] of map){
  const x=v[0],obj={n:v.length,prior:tags[x.kind],count:x.count,viewer:x.viewer,method:x.method};
  for(const field of ['attachment','ms','work','cleanupMs','hostMs'])obj[field]=stats(v.map(r=>r[field]));
  obj.phases=Object.fromEntries(Object.keys(x.parts).map(k=>[k,stats(v.map(r=>r.parts[k]))]));
  groups[key]=obj;
 }
 const deltas=[
  ['four','clear'],['four','slot'],['four','copy'],['early','late'],['four','empty']
 ];
 const bySeries=new Set(rows.filter(x=>x.variant==='probe').map(x=>x.series));
 function compare(l,r){
  const left=map.get(l),right=map.get(r);
  if(!left||!right||left.length!==right.length)return;
  const gaps=left.map((x,i)=>{const y=right[i];A(x.block===y.block);
   return {attachment:round(x.attachment-y.attachment),ms:round(x.ms-y.ms),work:round(x.work-y.work)};});
  const p={left:l,right:r};
  for(const field of ['attachment','ms','work'])p[field]=stats(gaps.map(z=>z[field]));
  pairs.push(p);
 }
 for(const s of bySeries)for(const [l,r] of deltas)compare(s+'-'+l,s+'-'+r);
 for(const m of measures)for(const [l,r]of [['loaded','initial'],['loaded','ten'],['loaded','hidden'],['loaded','plain'],['loaded','empty'],['return','empty']])
  compare(l+'-'+m,r+'-'+m);
 return {groups,pairs,growth,probes:[...map.values()].reduce((n,q)=>n+q.length,0),notes:[
  '640x360 at 30 fps, no screenshots, no frame or effect equivalence claim. Each rich prior uses a private precomp with four layers and fourteen native effects.',
  'Existing priors exclude one sentinel and a permanent neutral slot present in every arm. Slot replacement produces no additional layer. Its original reserve cost is separate.',
  'Parent index differs between duplicate of the reserved slot and add-at-top. Hosts are not moved to equalize order.',
  'attachment = addHost or duplicate + replaceSource. work also includes host flags and optional deselection. ms also includes building source layers and effects. Cleanup and verification are separate.',
  'Source crossover retains all active and hidden host layer IDs and all independent source items. Empty, plain and rich sources are pre-allocated equally.']};
}
module.exports={modes,plan,host,sample,summarize,transition,verifyShell};
