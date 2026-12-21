'use strict';
// Direct 11 -> 0 alone misses jumps inside a loop. Check all adjacent indices.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const d=require('./studio-assets.cjs');
function coverage(frames) {
 a(Array.isArray(frames));let full=0,wraps=0,last=-1,next=-1;
 for(const value of frames){
  a(Number.isInteger(value)&&value>=0&&value<12,'invalid frame');
  if(value===0){
   if(last===11)wraps++;
   if(next===12)full++;
   next=1;
  }else if(value===next)next++;else next=-1;
  last=value;
 }
 return {full,wraps};
}
function checkPair(base,extra,allowPartial=false){
 const size=base.review?124:121;
 a(base.completed&&base.op==='loops'&&base.play.length===size&&base.checked.length===base.play.length);
 if(!allowPartial)a(extra.completed&&extra.op==='gaps');
 // The later adapter gained two optional fault injections. This path never sets faults.
 // Verify the exact three-line difference and the browser-side bytes before accepting it.
 if(extra.adapter!==base.adapter){
  const raw=fs.readFileSync(require.resolve('./studio-integrity-adapter.cjs'));
  a.equal(d.sha(raw),extra.adapter);a.equal(extra.op,'gaps');a.equal(extra.faults,false);
  const body=raw.toString('utf8'),lines=body.match(/^ +if\(faults&&.*\r?\n/gm);
  a.equal(lines.length,2);
  const old=body.replace('faults=false,','').replace(/^ +if\(faults&&.*\r?\n/gm,'');
  a.equal(d.sha(Buffer.from(old)),base.adapter,'unknown historical adapter');
 }
 for(const key of ['tag','traceHash','reader','modified','served','css','origin','review']){
  a(base[key]!==undefined);a.equal(extra[key],base[key],'unmatched '+key);
 }
 const seen=new Set(base.checked);a.equal(seen.size,size);
 const gaps=[];
 let direct=0,full=0;
 for(const row of base.play){
  a(seen.delete(row.id));a.equal(new Set(row.frames).size,12);
  const m=coverage(row.frames);
  if(m.wraps)direct++;
  if(m.full)full++;else gaps.push(row.id);
 }
 a.equal(seen.size,0);
 if(!allowPartial){
  a.equal(base.browser,extra.browser);
  a.deepEqual([...extra.checked].sort(),[...gaps].sort());
  const req=new Set(gaps);
  for(const row of extra.play){
   a(req.delete(row.id));
   const n=coverage(row.frames);
   a(n.full>=3&&n.full===row.fullLoops);a.equal(n.wraps,row.direct);
   a.equal(row.lengths.length,n.full);a.equal(row.elapsed.length,row.frames.length);
  }
  a.equal(req.size,0);
 }
 return {cards:base.play.length,direct,full,gaps};
}
function archived(label){
 a.match(label,/^[a-z0-9-]{1,27}$/);
 const dir=d.child(path.dirname(d.base),['gallery-'+label]),file=path.join(dir,'integrity.json');d.regular(file);
 const data=fs.readFileSync(file);return {hash:d.sha(data),value:JSON.parse(data)};
}
module.exports={coverage,checkPair,archived};
if(require.main===module){
 const [initial,second,...extra]=process.argv.slice(2);a.equal(extra.length,0);
 const b=archived(initial),r=archived(second),result=checkPair(b.value,r.value);
 a.equal(r.value.repeat,b.hash);
 console.log(JSON.stringify({initial:b.hash,repeat:r.hash,initialSource:b.value.source,repeatSource:r.value.source,...result,
  completeRepeats:r.value.play.map(row=>({id:row.id,lengths:row.lengths,jumps:row.breaks.length}))},null,2));
}
