'use strict';
const test=require('node:test'),A=require('node:assert/strict'),vm=require('node:vm');
const {options,source,run}=require('./legacy-chart-floatgw.cjs');
const cli=require('./legacy-chart.cjs');
const base={beforeBits:32,epoch:'s.1',ids:{shot:1,plate:2,chart:3,view:4},session:'session',content:'123bad45',target:null};
const pair={plain:true,contrast:false,mode:'edge',depth:32,source:3,shot:1,left:2,right:4};
const target={mode:'bridge',type:'gradientwipe',id:5,uid:'test'};
const point={...base,prismPair:pair,op:'prismPoint',stamp:'0123456789ab',frame:18,testFrame:17,points:[240,336]};
const groups=['floatgw','floatgw-analysis','floatgw-before','floatgw-contrast'];
test('four strict modes, separate metering layer, source guards and parseable ExtendScript',()=>{
 for(const group of groups)A.deepEqual(cli.options(group),options(group));
 for(const group of ['floatgw-pilot','floatgw0','floatgw-after','floatgw-analysis-before'])A.throws(()=>cli.options(group));
 for(const p of [point,{...point,target},{...point,target,op:'prismReopen'},{...point,op:'prismEnd'},
  {...point,target,op:'check'},{...point,target,op:'status'},{...point,target,op:'restore'},
  {...base,op:'prismJoin',plain:true,surface:'edge',contrast:true},
  {...base,op:'create',bits:32},{...base,op:'status'},{...base,op:'check'}]){
  const js=source(p);new vm.Script(js);
  if(process.execArgv.includes('--expose-internals'))require('internal/deps/acorn/acorn/dist/acorn').parse(js,{ecmaVersion:3,allowReserved:'never'});
  A.doesNotMatch(js,/ADBE Set Channels|function carrier\(|selfChannel|executeCommand\(/);
  if(p.op==='prismPoint'){
   A.match(js,/t\.valueAtTime\(x\.testFrame\*fd,false\)/);
   A.match(js,/thisComp\.layer\(2\)/);A.match(js,/prismPoint.*x\.points\[1\]===336/);
   A.match(js,/!cfg&&pair\.plain/);A.match(js,/l\.source\.id===raw\.source\.id/);
  }
 }
});
test('unknown graphs, unsafe diagnostic switches and expanded sample ranges are rejected',()=>{
 for(const patch of [{beforeBits:16},{testFrame:14},{points:[1,2]},{target:{...target,type:'match'}},{pack:true},
  {transfer:'self'},{bypass:true},{stamp:'0123'},{op:'prismPhoto'},{op:'create',bits:32},{prismPair:null},
  {op:'prismReopen'},{op:'prismEnd',target},{prismPair:{...pair,contrast:null}}])A.throws(()=>source({...point,...patch}));
});
function trial(group,edit=()=>{}){
 const plan=options(group),held={value:false},env={...base},report={items:[],issues:[]},records={},calls=[];
 let master=100,exists=false;
 const match={...pair,contrast:plan.contrast},first=plan.analysis?12:17,last=plan.analysis?23:18;
 const job={first,last,gain:10,rawSequence:false,stillFrames:plan.analysis?[17,18]:null,id:'demo'};
 const window=[12/30,23/30];
 const graph=f=>{
  const plate=plan.baseline?null:6;
  const clip=[0,1].map(i=>({id:i+20,src:pair.source,opacity:!i&&plan.contrast?50:100,start:-first/30,
   inTime:((i?first:18)-first)/30,outTime:((i?18:last+1)-first)/30}));
  const layer=i=>({id:i+10,source:plate||i+25,on:true,audio:false,fx:0,gain:null,expression:'time;',
   clock:((i===0||i===4?(plan.analysis&&i===4?Math.min(f,17):17):(plan.analysis&&i===5?Math.max(f,18):18))-first+.25)/30});
  return {plate,graph:plate?'graph':null,master,proxy:plate?9:null,seq:plan.analysis?9:null,
   kind:plan.analysis?'sequence':'stills',sides:[0,1,2,3].map(layer),links:[4,5].map(layer),clip:plate?clip:[],
   fx:{on:true,opacity:master},first:first/30,end:(last+1)/30,staticBase:true};
 };
 const api={env,plan,report,records,calls,flag:(id,reason)=>report.issues.push({id,reason}),check:async()=>{},held:()=>held.value,
  record:(id,row)=>{A.ok(!Object.hasOwn(records,id));records[id]=row;},cancelJob:async id=>{calls.push('cancel');A.equal(id,job.id);},
  invoke:async(op,x={})=>{
   calls.push(op);source({...env,...x,op});
   if(op==='prismJoin')return match;
   if(op==='prismPoint'){
    const f=x.testFrame,k=plan.contrast&&f>=18 ? .5 : 1,alpha=exists&&plan.contrast&&f===18?k+.25*master/100:k;
    const row={target:env.target,epoch:env.epoch,pair:match,color:exists?graph(f):null,spots:{bpc:32,frame:f,points:x.points,
     text:x.stamp+'|'+[3,2.48,1.84,alpha,-.25,-.205,-.15,k*.28279114].join(',')}};
    edit(op,row,held);return row;
   }
   if(op==='prismReopen')return {before:env.epoch,doc:{id:1,bpc:32,session:env.session,content:env.content,epoch:'s.2'}};
   if(op==='prismEnd')return {closed:true};
   A.fail(op);
  },
  waitShot:async prep=>{
   calls.push('waitShot');A.equal(prep.gradientAnalysis,plan.analysis);
   const q={shot:{a:2,b:4,job:job.id,window},analysis:plan.analysis?{verifiedManifest:'yes'}:null,written:last-first+1};
   edit('waitShot',q,held);return q;
  },
  command:async(op,x)=>{
   calls.push(op);
   if(op==='prepare'){
    A.equal(x.adapter,'gradientwipe');A.equal(x.picture,plan.analysis?'sequence':'stills');
    return {done:false,data:{job,aId:2,bId:4,cut:.6,window}};
   }
   if(op==='build'){
    A.equal(!!x.data,plan.analysis);exists=true;
    return {instanceUid:target.uid,targetId:target.id};
   }
   A.equal(x.targetId,target.id);
   if(op==='read')return {targetId:target.id,instanceUid:target.uid,mode:'bridge',preset:target.type,engine:'live',
    sig:env.epoch+'-'+master,state:'ready',active:true,adapter:{type:target.type},params:{master},window};
   A.equal(x.expectSig,env.epoch+'-'+master);
   if(op==='update'){master=x.params.master;return {instanceUid:target.uid};}
   if(op==='remove'){exists=false;return {removed:true};}
   A.fail(op);
  }
 };
 return api;
}
for(const group of groups)test('full signed trial, masters, reopen and remove '+group,async()=>{
 const api=trial(group);await run(api);
 A.equal(api.env.epoch,'s.2');A.equal(api.env.target,null);A.ok(!api.env.prismPair);
 A.equal(api.report.items.length,40);A.equal(Object.keys(api.records).length,40);A.deepEqual(api.report.issues,[]);
 A.equal(api.calls.filter(x=>x==='update').length,6);A.equal(api.calls.at(-1),'prismEnd');
});
test('an unknown wait reply is never resent or cancelled',async()=>{
 for(const unknown of [true,false]){
  const a=trial('floatgw',(op,q,h)=>{if(op==='waitShot'){h.value=unknown;throw Error('simulated wait');}});
  await A.rejects(()=>run(a),/simulated wait/);
  A.equal(a.calls.filter(x=>x==='waitShot').length,1);A.equal(a.calls.includes('cancel'),!unknown);
  A.ok(!a.calls.includes('build'));
 }
});
test('wrong links, invalid stamp, wrong sequence clock, doubled gain and silent HDR clamp are detected',async()=>{
 for(const damage of [q=>q.color.links[0].source=8,q=>q.spots.text='missing stamp',
  q=>q.color.links[1].clock=0,q=>q.color.sides[2].gain=true,q=>q.color.clip[0].opacity=40,
  q=>q.color.fx.opacity=0,q=>q.color.plate=0]){
  const a=trial('floatgw-analysis',(op,q)=>{if(op==='prismPoint'&&q.color)damage(q);});
  await A.rejects(()=>run(a));A.ok(!a.calls.includes('update'));
 }
 const a=trial('floatgw',(op,q)=>{if(op==='prismPoint'&&q.color&&q.color.master===50)q.spots.text=q.spots.text.replace('|3,','|1,');});
 await run(a);A.equal(a.report.issues.length,4);
});
