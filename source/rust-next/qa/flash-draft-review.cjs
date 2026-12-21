'use strict';
// Post-process held CEF drafts and the user's actual AE-confirmed PNG.
// Inputs are strictly read-only. Same-named reports cannot be replaced.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const [source,content,trace='deep01',prefix='fast',n='20']=process.argv.slice(2);
a.ok(/^[a-f0-9]{8}$/.test(content)&&/^[a-z0-9-]*$/.test(prefix)&&/^[a-z0-9-]+$/.test(trace));
const png=require(p.resolve(source,'Dove/js/png.js')),session=p.join(process.env.DOVE_LAB,'ae501');
const base=p.join(session,'pending','flash-live',content),path=f=>p.join(base,f);
const raw=f=>fs.readFileSync(path(f)),read=f=>JSON.parse(raw(f+'.json'));
const stats=x=>{x=x.filter(Number.isFinite).sort((a,b)=>a-b);const n=x.length;if(!n)return null;return {n,min:x[0],p50:(x[(n-1)>>1]+x[n>>1])/2,p95:n>=20?x[Math.ceil(n*.95)-1]:null,p99:n>=100?x[Math.ceil(n*.99)-1]:null,max:x[n-1]};};
const same=(a,b)=>Math.fround(a)===Math.fround(b);
const sha=f=>crypto.createHash('sha256').update(f).digest('hex');
function compare(key){
 const held=raw(key+'/held.png'),final=raw(key+'/final.png'),a0=png.decode(held),a1=png.decode(final);
 a.deepEqual([a0.width,a0.height],[a1.width,a1.height]);
 a.ok(a0.channels>=3&&a1.channels>=3);
 let sum=0,n=0,big=0,peak=0,alpha=0,h=new Array(256).fill(0);
 for(let i=0;i<a0.width*a0.height;i++){
  const x=i*a0.channels,y=i*a1.channels;
  const at0=a0.channels===4?a0.data[x+3]:255,at1=a1.channels===4?a1.data[y+3]:255;
  if(at0!==at1)alpha++;
  for(let j=0;j<3;j++){
   const d=Math.abs(a0.data[x+j]-a1.data[y+j]);sum+=d;n++;peak=Math.max(peak,d);h[d]++;if(d>8)big++;
  }
 }
 let acc=0;return {shape:[a0.width,a0.height],held:sha(held),confirmed:sha(final),pixelRgbMae:sum/n,max:peak,fracOver8:big/n,alphaMismatch:alpha,p99:h.findIndex(x=>(acc+=x)>=n*.99)};
}
function check(key) {
 const r=read(key+'/request'),t=read(key+'/trace'),q=read(key+'/complete'),g=t.trace;
 const cancel=['escape','keyesc','return'].includes(r.kind);
 a.equal(r.content,content);a.equal(r.frame,'155');a.equal(t.finalState.s.bound.uid,r.init.s.bound.uid);
 a.equal(t.after.live.uid,r.init.s.bound.uid);
 const updates=u=>u.tx.filter(x=>x.action==='update'&&!r.init.tx.some(x0=>x.id===x0.id));
 const writes=updates(t.finalState);
 a.equal(updates(t.held).length,0);a.equal(writes.length,+!cancel);a.ok(!t.finalState.err&&!t.finalState.s.uncertain);
 const value=t.after.live.params[r.key];a.ok(same(value,cancel?r.init.value:t.held.value)&&same(value,t.finalState.value));
 const seen=g.inputs.filter(x=>x.visible&&x.held);
 for(const h of seen){
  a.ok(h.same&&h.v===h.draw&&h.rev===h.sequence&&h.field===r.key);
  a.ok(h.rect[2]>0&&h.rect[3]>0&&h.rect.every((v,i)=>Math.abs(v-h.grid[i])<1.2));
  if(!h.trusted){a.match(h.stack,/move [^\n]*studio-input\.js/);a.ok(same(h.v,r.init.value));}
 }
 a.equal(q.metrics.visible,seen.length);
 const ending=g.ups.at(-1).t,actual=g.decoded.at(-1);
 a.ok(ending<actual.rAF&&actual.visible&&same(value,actual.v));
 return {key,at:r.at,end:q.at,kind:r.kind,field:r.key,from:r.init.value,draft:t.held.value,to:value,updates:writes.length,
   trusted:seen.filter(h=>h.trusted).length,internal:seen.filter(h=>!h.trusted).length,rendered:seen.length,
   superseded:g.inputs.filter(h=>h.superseded).length,
   startToFirst:seen[0].first-g.starts[0].t,inputToRaf:stats(seen.map(h=>h.first-h.t)),next:stats(seen.map(h=>h.paint-h.t)),
   gaps:stats(seen.slice(1).map((h,i)=>h.first-seen[i].first)),duration:ending-g.starts[0].t,
   host:writes[0]?.totalMs,decode:actual.t-ending,confirmed:actual.rAF-ending,
   pair:cancel?null:compare(key)};
}
const keys=fs.readdirSync(base,{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name).sort();
const attempted=keys.filter(x=>fs.existsSync(path(x+'/request.json'))),interruptions=attempted.filter(k=>!fs.existsSync(path(k+'/complete.json'))).map(k=>({label:k,error:read(k+'/interrupted').error}));
const samples=attempted.filter(x=>fs.existsSync(path(x+'/complete.json'))).map(check);
const group=samples.filter(s=>s.key.startsWith(prefix));
a.equal(group.length,+n);
for(const s of group){a.equal(s.kind,'quick');a.equal(s.field,'master');a.equal(s.from,100);a.ok(same(s.to,4.979));}
const summary={};for(const k of ['startToFirst','host','decode','confirmed'])summary[k]=stats(group.map(s=>s[k]));
summary.allInputs=stats(group.flatMap(s=>read(s.key+'/trace').trace.inputs.filter(x=>x.trusted&&x.visible&&x.held).map(x=>x.first-x.t)));
summary.rgb=stats(group.map(s=>s.pair.pixelRgbMae));summary.alpha=stats(group.map(s=>s.pair.alphaMismatch));
summary.distinctRestoredImages=new Set(group.map(s=>s.pair.confirmed)).size;
const perf=fs.readFileSync(p.join(session,'perf-'+trace+'.tsv'),'utf8').trim().split(/\r?\n/).map(x=>x.split('\t'));
const h=perf.shift();const marks=perf.filter(r=>r[2]===content&&Date.parse(r[0])>=Date.parse(group[0].at)&&Date.parse(r[0])<=Date.parse(group.at(-1).end));
summary.resources=Object.fromEntries(h.slice(4).map((k,i)=>[k,stats(marks.map(r=>+r[i+4]))]));
const record={content,attempted:attempted.length,completed:samples.length,interruptions,prefix,summary,samples,
 caveat:'CEF callbacks and decoded AE images on the monitor grid. This is neither monitor scanout nor a full-resolution output test. The load log covers resets between separate gestures.'};
fs.writeFileSync(path('audit-'+prefix+'.json'),JSON.stringify(record,null,2),{flag:'wx'});
console.log({attempted:attempted.length,completed:samples.length,interruptions:interruptions.map(x=>x.label),start:summary.startToFirst,input:summary.allInputs,host:summary.host,confirmed:summary.confirmed,rgb:summary.rgb,alpha:summary.alpha,distinct:summary.distinctRestoredImages});
console.log(samples.filter(s=>s.pair&&!s.key.startsWith(prefix)).map(s=>[s.key,s.pair.pixelRgbMae,s.pair.max,s.pair.alphaMismatch]));