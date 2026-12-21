'use strict';
const t=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const source=require('./studio-assets.cjs'),q=require('./studio-gallery-blind.cjs'),html=require('./studio-gallery-viewer.cjs');
const ids=Array.from(source.cards).filter(x=>['camera','roto'].includes(x.kind));
t('21 known cards have separate observation criteria and deterministic random permutations',()=>{
 a.equal(ids.length,21);a.deepEqual(Object.keys(q.fields).sort(),ids.map(x=>x.id).sort());
 const one=q.order(ids,'a'.repeat(24)),again=q.order(ids,'a'.repeat(24)),other=q.order(ids,'b'.repeat(24));
 a.deepEqual(one,again);a.notDeepEqual(one,other);a.deepEqual(new Set(one),new Set(ids));
 a.throws(()=>q.order([ids[0],ids[0]],'a'.repeat(24)));
});
t('maximal image difference ties break towards nominal and never alter source frame numbers',()=>{
 const v=Array(12).fill(0);a.equal(q.differenceFrame(v,6),6);v[1]=v[9]=1;a.equal(q.differenceFrame(v,6),9);a.equal(q.differenceFrame(v,0),1);v[7]=NaN;a.throws(()=>q.differenceFrame(v,0));
});
const deck={digest:'a'.repeat(64),cards:[{id:'one',first:54,source:'a'},{id:'two',first:18,source:'b'}]};
function answers(){
 const first=Array.from({length:2},(_,i)=>({index:i,note:'physical observation',rating:'看清了',mode:'once',attempts:i+1,ticks:Array.from({length:12},(_,j)=>[j,Math.round(j*1000/30)])}));
 const second=first.map(({index})=>({index,note:'observation',frame:6,played:1,rating:'画面符合',coverage:12}));
 return {schema:'dove-look-v2',digest:deck.digest,first,second};
}
t('one-pass, manual and retried viewing remain separate from review outcome',()=>{
 const log=answers(),stats=q.score(deck,log);
 a(stats.closed);a.equal(stats.states['看清了'],1);a.equal(stats.counts.retry,1);a.equal(stats.followup[0].frame,24);
 log.first[1].mode='manual';log.first[1].ticks=[];a.equal(q.score(deck,log).counts.manual,1);
 log.second=[];log.first.pop();const s=q.score(deck,log);a.equal(s.closed,false);a.deepEqual(s.followup,[]);
});
for(const [name,bad]of Object.entries({
 'content mismatch':s=>s.digest='b'.repeat(64),'test entry':s=>s.second[0].note='UI_TEST_ONLY',
 'early answer':s=>s.first.pop(),'duplicate order':s=>s.first[1].index=0,'no evidence':s=>s.first[0].note=' ',
 'missing first frame':s=>s.first[0].ticks.shift(),'wrong frame order':s=>s.first[0].ticks.reverse(),
 'outside reference':s=>s.second[0].frame=12,'incomplete review':s=>s.second[0].coverage=11
}))t('reject '+name,()=>{const log=answers();bad(log);a.throws(()=>q.score(deck,log));});
t('rendered page contains no network endpoint and only hash-pinned inline script',()=>{
 const content=html({...deck,title:'safe</script><script>'});
 const tags=[...content.matchAll(/<script>([\s\S]*?)<\/script>/g)];a.equal(tags.length,1);
 const sum=crypto.createHash('sha256').update(tags[0][1]).digest('base64');
 a(content.includes("script-src 'sha256-"+sum+"'"));a(content.includes("connect-src 'none'"));
 a(!/https?:\/\//.test(content));a(!content.includes('safe</script>'));
});
if(process.env.DOVE_STUDIO_BLIND==='review')t('all three existing offline pages and all attached PNG digests',()=>{
 for(const [tag,count]of [['ruler02',21],['motion02',21],['all02',124]]){
  const x=q.verify(tag);a.equal(x.deck.cards.length,count);a.deepEqual(Buffer.from(html(x.deck)),x.page);
 }
});
