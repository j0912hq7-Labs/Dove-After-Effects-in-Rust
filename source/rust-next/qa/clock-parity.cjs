'use strict';
// Offline only. Expressions are emitted from fixed Rust templates in this tree.
// Data from the recording must stay numeric and is never passed to Function().
const assert=require('node:assert/strict'),fs=require('fs'),p=require('path'),vm=require('vm'),hash=require('crypto');
const [source,target]=process.argv.slice(2);
const rec=JSON.parse(fs.readFileSync(source)),kernel=require('../Dove/js/rust-kernel.cjs').open();
const scope={$:{global:{}}},root=p.join(__dirname,'../Dove/'),binder=fs.readFileSync(p.join(root,'jsx/rust-clock.jsx'),'utf8');
vm.runInNewContext(binder,scope,{timeout:120});
const clock=scope.$.global.DoveClock,num=v=>String(Math.round(v*1e9)/1e9);
const inputs=rec.input.map(row=>{const [mode,...parts]=row.split(' '),[dt,start,cut,end,time,current,peak]=parts.map(Number);return {mode,dt,start,cut,end,time,current,peak};});
const counts={},rows=[],seen=new Map();let maxTime=0,maxGain=0;
for(const [index,q] of inputs.entries()){
 assert(['full','squared'].includes(q.mode));counts[q.mode]=(counts[q.mode]||0)+1;
 const s=kernel.call({...q,op:'shot'}),plan=s.program;
 assert.deepEqual(s.clock,kernel.call({...q,op:'clock'}));
 assert(clock.accept(plan,q.start,q.cut,q.end,q.dt));
 assert(!clock.accept({...plan,times:[...plan.times.slice(0,6),'N/A']},q.start,q.cut,q.end,q.dt));
 const m={window:[q.start,q.end],cut:q.cut,envelope:{plan:{peak:q.cut}},rustProgram:plan};
 const expr=clock.bind(m,q.dt,q.mode==='squared',num);
 const master={valueOf:()=>q.current,valueAtTime:t=>{assert(Math.abs(t-q.cut)<1e-8);return q.peak;}};
 const comp={layer:n=>{assert.equal(n,'Dove Control');return {effect:k=>{assert.equal(k,'M');return i=>{assert.equal(i,1);return master;};}};}};
 const calc=code=>{let f=seen.get(code);if(!f){f=new Function('time','thisComp','thisProperty',code);seen.set(code,f);}return f(q.time,comp,{valueAtTime:t=>t});};
 const times=[expr.a,expr.b].map(text=>calc(text+'return '+clock.end(1e7,num)));
 const errors=times.map((v,i)=>Math.abs(v-s.clock[i]));
 const gain=calc('return '+clock.gain(q.cut,q.mode==='squared',num)+';');
 const gainErr=Math.abs(gain-s.clock[2]);
 assert(errors.every(n=>n<1e-8));assert(gainErr<1e-12);
 maxTime=Math.max(maxTime,...errors);maxGain=Math.max(maxGain,gainErr);
 rows.push({index,times,errors,gain,gainErr});
}
assert.equal(rows.length,1108);
const stats={counts,maxTime,maxGain,n:rows.length,functions:seen.size,wasm:kernel.sha,jsx:hash.createHash('sha256').update(binder).digest('hex'),scope:'Numeric replay. AE source remapping requires host comparison.'};
fs.writeFileSync(target,JSON.stringify({stats,rows},null,1),{flag:'wx'});console.log(stats);