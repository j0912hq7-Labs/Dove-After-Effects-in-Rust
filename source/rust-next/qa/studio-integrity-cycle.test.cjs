'use strict';
const a=require('node:assert/strict'),test=require('node:test'),{coverage,archived,checkPair}=require('./studio-integrity-cycle.cjs');
const good=Array.from({length:13},(_,i)=>i%12);
test('recognizes complete loops with a static poster, excludes skipped/duplicated/interleaved cells',()=>{
 a.deepEqual(coverage([6,...good]),{full:1,wraps:1});
 a.deepEqual(coverage([...good,...good.slice(1)]),{full:2,wraps:2});
 for(let k=0;k<good.length;k++){
  a.equal(coverage(good.filter((v,n)=>n!==k)).full,0);
 }
 a.deepEqual(coverage([6,0,1,2,3,4,5,6,7,9,10,11,0,1,2,3,4,5,6,7,8]),{wraps:1,full:0});
 a.deepEqual(coverage([6,0,1,2,3,4,5,6,7,8,9,10,0,1,2,3,4,5,6,7,8,9,10,11]),{wraps:0,full:0});
 a.equal(coverage([...good.slice(0,7),...good.slice(6)]).full,0);
 a.throws(()=>coverage([-1]));a.throws(()=>coverage([12]));a.throws(()=>coverage([1.1]));a.throws(()=>archived('../other'));
});
test('replay selection fails closed for source changes or an omitted row',()=>{
 const all=Array.from({length:124},(_,i)=>String(i));
 const keys={tag:'local',traceHash:'trace',reader:'reader',served:'payload',modified:'studio',css:'css',adapter:'adapter',origin:'Dove',review:true};
 const rec={...keys,op:'loops',completed:true,checked:all,play:all.map(id=>({id,frames:good}))};
 a.equal(checkPair(rec,keys,true).full,124);
 for(const k of Object.keys(keys))a.throws(()=>checkPair(rec,{...keys,[k]:'invalid'},true));
 a.throws(()=>checkPair({...rec,play:rec.play.slice(1)},keys,true));
 a.throws(()=>checkPair({...rec,play:[rec.play[1],...rec.play.slice(1)]},keys,true));
});
test('historical image record. All three missed continuous loops independently replayed', {skip:process.env.DOVE_STUDIO_LAYOUT!=='review'},()=>{
 const old=archived('ig09'),after=archived('gap01');
 const s=checkPair(old.value,after.value);
 a.equal(after.value.repeat,old.hash);
 a.deepEqual(s,{cards:124,direct:123,full:121,gaps:['bright','datamosh','pixelstretch']});
 a.deepEqual(s,after.value.coverage);
 a.notEqual(old.value.source,after.value.source);
});
