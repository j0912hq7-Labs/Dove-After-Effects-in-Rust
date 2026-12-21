'use strict';
const fs=require('fs'),p=require('path'),assert=require('assert').strict,cp=require('child_process'),crypto=require('crypto');
const [file,native,output]=process.argv.slice(2);
const wasm=require('../Dove/js/rust-kernel.cjs').open();
const d=JSON.parse(fs.readFileSync(file,'utf8'));
const queries=d.input.map(line=>{
 const [mode,...v]=line.split(' '),[dt,start,cut,end,time,current,peak]=v.map(Number);
 return {op:'clock',mode,dt,start,cut,end,time,current,peak};
});
const nativeOut=cp.spawnSync(native,[],{input:queries.map(q=>JSON.stringify(q)).join('\n')+'\n',encoding:'utf8',maxBuffer:8*1024*1024,windowsHide:true});
assert.equal(nativeOut.status,0,nativeOut.stderr);
const nativeRows=nativeOut.stdout.trim().split(/\r?\n/).map(l=>{const o=JSON.parse(l);assert.ok(o.ok);return o.data});
const actual=queries.map(q=>wasm.call(q));
assert.deepEqual(actual,nativeRows);
const delta=(a,b)=>{assert.equal(a.length,b.length);const e=a.map((v,i)=>Math.abs(v-b[i]));assert(e.every(Number.isFinite));return {n:a.length,max:Math.max(...e),bad:e.filter(x=>x>1e-8).length}};
const metrics={timestamp:new Date().toISOString(),shaWasm:wasm.sha,shaExe:crypto.createHash('sha256').update(fs.readFileSync(native)).digest('hex'),reference:d.stamp.id,unique:queries.length,
 clocks:delta(actual.flat(),d.result.flat()),
 comp:delta(d.rows.flatMap(r=>actual[r.n].slice(0,2)),d.rows.flatMap(r=>[r.ta,r.tb])),
 sourceDefault:delta(d.rows.flatMap(r=>r.observed.map(v=>d.evaluated[r.n][v[0]==='A'?0:1])),d.rows.flatMap(r=>r.observed.map(v=>v[2]))),
 sourceAdjusted:delta(d.trace.flatMap(r=>d.evaluated[r.n]),d.trace.flatMap(r=>r.observed)),
 mix:delta(d.mix.map(r=>actual[r.n][3]*100),d.mix.map(r=>r.observed)),
 nativeEqualsWasm:true,sourceBasis:'Recorded AE remap and observed source values. Live re-sampling is a separate test.'};
assert.equal(metrics.unique,1108);
for(const k of ['comp','clocks','sourceDefault','sourceAdjusted','mix'])assert.equal(metrics[k].bad,0,k);
const grid=wasm.call({op:'grid',width:2160,height:3840,minWidth:120,minHeight:214,bpp:16,budget:2097152});
assert.deepEqual([grid.width,grid.height],[135,240]);metrics.grid=grid;
const step=0.03336670003337;
for(const anchor of [37,61,153,155,417]){
 const win=wasm.call({op:'window',dt:step,time:anchor*step,cut:(anchor===417?410:anchor)*step,pair:true,frames:18});
 assert.equal(win.head,anchor);assert.equal(win.target,anchor);assert.equal(win.conflict,false);
}
assert.throws(()=>wasm.call({op:'window',dt:step,time:step*61,frames:3}));
const issue=(id,uid,revision)=>{const identity={uid,revision};return {id,identity,...wasm.call({op:'issue',mutation:true,id,identity,params:{master:27},card:'flash'})}};
const tickets=['a','b','c'].map((k,i)=>issue('test-'+k,k,i));
assert.throws(()=>wasm.call({...tickets[0],identity:tickets[1].identity,op:'settle'}));
const late=wasm.call({...tickets[0],op:'settle',unknown:true});assert(late.queryHost&&!late.publish);
wasm.call({op:'cancel',id:tickets[1].id});
assert(wasm.call({...tickets[2],op:'settle'}).publish);
assert(!wasm.call({...tickets[1],op:'settle'}).publish);
assert(!wasm.call({...tickets[0],op:'settle',stale:true}).publish);
assert.throws(()=>issue('test-c','c',3));
assert.equal(wasm.call({op:'hello'}).pending,0);
metrics.receipts=true;metrics.clockInputs=queries.length;
fs.writeFileSync(output,JSON.stringify(metrics,null,2));console.log(JSON.stringify(metrics));
