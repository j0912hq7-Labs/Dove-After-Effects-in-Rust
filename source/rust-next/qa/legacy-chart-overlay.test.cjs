'use strict';
const A=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const {source}=require('./legacy-chart-host.cjs'),metric=require('./legacy-chart-metric.cjs');
const {options}=require('./legacy-chart.cjs'),{run,fields}=require('./legacy-chart-overlay.cjs');
const {fixture}=require('../inventory/overlay-harness.cjs');
const {sha}=require('./legacy-plan.cjs');
test('three chart sizes, immutable baseline and operator-only guarded host',()=>{
 A.equal(options('overlay').cards.length,5);A.equal(options('overlay-all').intensity.length,201);
 A.equal(options('overlay-all').blur.length,301);
 for(const op of ['status','activate','check','create','frame','reopen','undo','redo','restore']){
  const s=source({op,charts:options('overlay').charts});
  new vm.Script(s);A.ok(!/[^\x20-\x7e\r\n\t]/.test(s));
  A.ok(s.includes('!file.exists')&&s.includes('is(trial)')&&s.includes('x.expected'));
 }
});
test('chart expectations agree with five actual JSX expression graphs at both midpoints, peak, and visible boundaries',()=>{
 for(const t of metric.base){
  const x=fixture(t,{w:640,h:360});
  for(const i of [0,17,100,125,199,200]){
   const p=x.put({...fields(t),intensity50:i}).params;
   const expected=metric.expected(t,p,18);
   for(const f of [10,14,18,22,25]){
    const e=metric.expected(t,p,f),real={};
    for(const k of Object.keys(expected)){
     if(k==='opacity')real[k]=x.valueAt(0,f-10);
     else if(k.startsWith('ADBE Tile'))real[k]=x.parade.property('Dove 镜像扩边').property(k).value;
     else {const j=+k.slice(-4),q=x.prop(j);real[k]=q.expression?x.valueAt(j,f-10):q.value;}
     [].concat(e[k]).forEach((v,j)=>A.ok(Math.abs(v-[].concat(real[k])[j])<.001,JSON.stringify({t,f,k,v,real:real[k]})));
    }
   }
  }
 }
});
test('pilot completion, undo/redo, reopen, and original chapter restoration use one identity',async()=>{
 const plan=options('overlay-pilot'),env={epoch:'e1',content:'12345678',session:'s',target:null},report={items:[]};
 let current={durationFrames:16,peak:50,sustain:0,amount:60,style:0},old,next,serial=0;
 const snap=()=>({params:{...current},sig:'sig'+serial,mode:'fx',fx:'blur',preset:'fx-blur',targetId:9,instanceUid:'u',
  state:'ready',window:[10/30,25/30],cut:.6,scope:{mode:'full'},active:true,compId:8});
 env.ids={shot:8};
 const command=async(op,arg)=>{
  if(op==='update'){old=current;current={...arg.params};serial++;}
  if(op==='remove')return {removed:true,targetId:9};
  return snap();
 };
 const invoke=async(op)=>{
  if(op==='undo'){next=current;current=old;}
  if(op==='redo')current=next;
  return {session:'s',id:8,epoch:op==='reopen'?'e2':'e1',content:'12345678'};
 };
 const frame=async(file,f)=>{
  const data=Buffer.alloc(metric.W*metric.H*4);
  const val=env.target?(current.response50?metric.expected('blur',current,f)['ADBE Gaussian Blur 2-0001']:5):0;
  data[0]=Math.round(val*2);
  return {data,meta:{file,sha:sha(data),rgba:sha(data),alpha:0,black:17,lit:12,read:{values:metric.expected('blur',current,f),
   masks:[],effects:[['ADBE Tile'],['ADBE Gaussian Blur 2']],errors:[]}}};
 };
 const noop=async()=>{};
 await run({env,plan,command,frame,report,invoke,record:noop,stable:noop,check:noop,delay:noop,flag:(id,s)=>A.fail(id+s)});
 A.equal(report.items.length,1);A.equal(env.target,null);A.equal(env.epoch,'e2');
});

