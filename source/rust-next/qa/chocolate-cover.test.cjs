'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {choose,check,offsets}=require('./chocolate-cover.cjs');
const original={id:'fx-glow',peak:18,first:12,last:23,frames:Array.from({length:12},(_,i)=>({i:i+12}))};
test('cover is a sample of the observed 12 without affecting peak, loop or click',()=>{
 const c=structuredClone(original);
 a.equal(choose(c),4);a.equal(check({...c,cover:4}),4);
 a.deepEqual(c,original);a.equal(choose({...c,id:'bright'}),6);a.equal(choose({...c,id:'constructor'}),6);
 for(const [id,delta] of Object.entries(offsets))a.equal(choose({...c,id}),6+delta);
});
test('cover outside range, stale, missing or from a different time is refused',()=>{
 for(const edit of [{cover:6},{cover:-1},{cover:12},{peak:24},{peak:12},{last:24},{cover:undefined},{peak:18.2}]){
  a.throws(()=>check({...original,cover:4,...edit}));
 }
 const c=structuredClone(original);c.frames[4].i++;a.throws(()=>check({...c,cover:4}));
});