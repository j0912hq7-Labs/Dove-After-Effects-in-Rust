'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {linear,restored,parseReceipt,zip}=require('./ownership-report.cjs');
function snapshot(peak){
 const values=[.5,peak,.19230879843235];
 const keys=values.map((v,i)=>({v,bits:i===1?[12582912,peak===3?-22:-21]:[3,-10],t:.5+i*.1,
   ie:[[0,16.666666667]],oe:[[0,16.666666667]],lin:'6612',lout:'6612',label:0,continuous:false,auto:false}));
 const l=peak===3?25:55,r=peak===3?-28.0769120156765:-58.0769120156765;
 keys[0].oe[0][0]=keys[1].ie[0][0]=l;keys[1].oe[0][0]=keys[2].ie[0][0]=r;
 return {peak:2,env:{linked:true},control:{keys,enabled:true,expr:'value'},host:{comment:'intact'},left:{position:[23,72]},right:{scale:93}};
}
test('G02 只认可从线性两端重新算得的斜率，保护肩键、类型和表达式',()=>{
 const a=snapshot(3),b=snapshot(6),ok=linear(a,b);A.equal(ok.rejected.length,5);
 A.deepEqual(ok.rates.map(v=>Math.round(v*1000000)/1000000),[25,-28.076912,55,-58.076912]);
 for(const apply of [s=>s.control.expr='other',s=>s.control.enabled=false,s=>s.control.keys[2].ie[0][0]=0,
  s=>s.host.comment+='!',s=>s.left.position[0]=13,s=>s.control.keys[0].t=.45]){
  const bad=snapshot(6);apply(bad);A.throws(()=>linear(a,bad));
 }
});
test('归档拒绝缺回执、同令牌重放、失败回执和逆时序',()=>{
 const s={type:'start',token:'one',at:'2026-12-19T19:34:44Z'},e={type:'ack',token:'one',ok:true,at:'2026-12-19T19:34:45Z'};
 const parse=(...events)=>parseReceipt(Buffer.from(events.map(v=>JSON.stringify(v)).join('\n')));
 A.deepEqual(parse(s,e),[s]);
 for(const v of [[s],[s,e,s,e],[s,{...e,token:'two'}],[s,{...e,ok:false}],[s,{...e,at:'2026-12-19T19:34:40Z'}]])
  A.throws(()=>parse(...v));
});
test('恢复核查拒绝路径、图层、选择、保存状态和工程代次错误',()=>{
 const before={count:47,dirty:false,epoch:'A',main:'fixture.aep',sha:'1'.repeat(64),layers:'2'.repeat(64),bytes:17,selection:[263]};
 const after={...before,epoch:'B'};restored(before,after);
 for(const changes of [{dirty:true},{epoch:'A'},{count:46},{layers:'3'.repeat(64)},{selection:[262]},{main:'trial.aep'}])
  A.throws(()=>restored(before,{...after,...changes}));
});
test('归档仅允许本次平面文件，不能包含工程或上级路径',()=>{
 for(const f of ['../summary.json','a/b.json','trial.aep','a.png.js','C:\\evidence.json','operator.lock'])
  A.throws(()=>zip({[f]:Buffer.from('{}')}));
});
