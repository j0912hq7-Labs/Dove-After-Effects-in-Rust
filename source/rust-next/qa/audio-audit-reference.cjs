'use strict';
// Replay the historical one-to-one criterion on the archived pair-engine detections.
// No old application code or binaries are executed. The current product is run on each double clip.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const {init,digest}=require('./audio-audit-predict.cjs');
os.setPriority(0,10);
const [src,out,action]=process.argv.slice(2),p=path.resolve(src,'rust'),dir=path.resolve(out);
assert.equal(path.basename(dir),'audio-audit');assert.equal(fs.realpathSync(dir),dir);
assert(['record','check'].includes(action));
const json=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,''));
const {Audio}=init(json(path.join(dir,'protocol.json')));
const old=path.join(p,'pair-cases.json'),current=path.join(dir,'wasm-score.json');
assert.equal(digest(old),'ff42c44b1c898253f7456fed1178cc692b9076d2b47eb1c13e27eba71ea336ff');
const data=json(old),product=json(current);
assert.equal(digest(path.join(p,'pair-engine.exe')),data.engine);
assert.equal(product.sha256,json(path.join(dir,'protocol.json')).fingerprints.wasm);
assert.equal(product.nativeReplay,'2af933d43e2079f3caa236bcc1cc4d46c9ef5cf739dd4a4194e2f5c858d58752');
assert(product.native.length===54&&product.native.every(x=>x.same));
const cases=[],direct=[],recovered=[],weak=[],historical={},probes={};
let precision={},samples={};
for(const rec of data.groups){
 const row=product.cases.find(v=>v.tag===rec.tag);assert.equal(row.sha,rec.sha);
 const original=path.join(p,'night-cases',rec.tag);
 const ref=json(original+'.json');assert.equal(rec.sha,ref.sha);
 const a=rec.markers.slice(),oldLabels=[];
 for(const e of ref.events){
  let k=-1,err=Infinity;
  for(const [i,s] of a.entries())if(Math.abs(s-e.at)<err){err=Math.abs(s-e.at);k=i;}
  const sample=err<=.05*ref.sr?a.splice(k,1)[0]:null;
  oldLabels.push({sample,frame:sample===null?null:Math.round(sample/ref.sr/ref.fd)});
 }
 const frame=oldLabels.filter((t,i)=>t.frame===ref.events[i].frame).length;
 assert.equal(frame,rec.new.frame);assert.equal(a.length,rec.new.extra);assert.equal(rec.markers.length-a.length,rec.new.matched);
 const g=historical[ref.type]??={n:0,labels:0,matched:0,frame:0,extra:0};
 g.n++;g.labels+=ref.events.length;g.matched+=rec.new.matched;g.frame+=frame;g.extra+=a.length;
 const compared={tag:rec.tag,hash:ref.sha,legacyFrame:frame,currentFrame:row.summary.frame,gained:0,lost:0,unchangedMiss:0};
 for(const [i,o] of oldLabels.entries()){
  const e=ref.events[i],x=row.pairs[i];
  assert.equal(x.expected,e.at);assert.equal(x.expectedFrame,e.frame);
  if(o.frame!==e.frame&&x.frame===e.frame)compared.gained++;
  if(o.frame===e.frame&&x.frame!==e.frame)compared.lost++;
  if(o.frame!==e.frame&&x.frame!==e.frame)compared.unchangedMiss++;
  if(ref.type!=='double')continue;
  const entry={tag:ref.tag,index:i,expected:e.at,frame:e.frame,oldSample:o.sample,oldFrame:o.frame,oldDelta:o.sample-e.at,
     sample:x.sample,delta:x.delta,detected:x.frame,confidence:x.confidence,kind:x.kind};
  if(o.frame!==e.frame)recovered.push(entry);
  if(x.confidence<.60)weak.push(entry);
  for(const [key,d] of [['old',entry.oldDelta],['current',entry.delta]]){
   const b=precision[key]??={exactSample:0,abs1:0,abs2:0,abs3:0,absMax:0};
   b.exactSample+=Number(d===0);b.abs1+=Number(Math.abs(d)<=1);b.abs2+=Number(Math.abs(d)<=2);b.abs3+=Number(Math.abs(d)<=3);b.absMax=Math.max(b.absMax,Math.abs(d));
  }
 }
 cases.push(compared);
 if(ref.type!=='double')continue;
 assert.equal(digest(original+'.wav'),ref.sha);
 const f=Audio.analyzeFile(original+'.wav',{frameDuration:ref.fd});
 assert.deepEqual(f.candidates.map(x=>x.sample),row.pairs.map(x=>x.sample));
 const total=Math.ceil(ref.n/ref.sr/ref.fd);
 for(const [i,e] of ref.events.entries())for(const delta of [-2,0,2]){
  const k=probes[delta]??={expected:0,selected:0,sameFrame:0,otherFrame:0,noEvent:0,conflict:0};
  const pointer=e.frame+delta,cut=pointer*ref.fd;
  const ctx={cut,pointer:cut,frameDuration:ref.fd,firstFrame:0,lastFrame:total};
  k.expected++;
  let actual;
  try{
    const t=Audio.plan(ctx,f.candidates,{enabled:true,rule:'nearest',offsetFrames:0,lengthMode:'manual',frames:12});
    if(t.synced){k.selected++;actual=t.candidateFrame;if(actual===e.frame)k.sameFrame++;else k.otherFrame++;}
    else{k.noEvent++;actual=t.warning;}
  }catch(t){if(t.code!=='TIMING_CONFLICT')throw t;k.conflict++;actual=t.code;}
  if(delta===0&&actual!==e.frame)direct.push({tag:ref.tag,i,pointer,actual,marked:e.frame});
 }
}
for(const [group,g] of Object.entries(historical))assert.equal(data.totals[group].sameFrame,g.frame);
const cross=product.differences.map(x=>{
 const r=product.cases.find(v=>v.tag===x.tag);
 return {...x,detail:r.details.find(n=>n.frame===x.expectedFrame)??null};
});
const output={method:'Old archived detector markers rematched with original greedy ±50ms rule, current native/wasm comparison from score.cjs. Probe uses the complete current continuous list, no host render.',
 oldEngine:data.engine,oldReport:digest(old),currentReport:digest(current),currentWasm:product.sha256,native:product.nativeReplay,
 historical,current:product.totals,cases,recovered,weak,precision,probes,direct,cross};
const target=path.join(dir,'historical.json'),text=JSON.stringify(output,null,2)+'\n';
if(action==='record')fs.writeFileSync(target,text,{flag:'wx'});else assert.equal(fs.readFileSync(target,'utf8'),text);
console.log(JSON.stringify({old:historical.double,updated:product.totals.double,recovered:recovered.length,withinTwo:recovered.filter(x=>Math.abs(x.oldDelta)<=2).length,weak:weak.length,precision,probes,direct}));
