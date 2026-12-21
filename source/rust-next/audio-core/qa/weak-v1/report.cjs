'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {analyze,sets,score,summarize,digest,save,read,verify,sha,exe}=require('./study.cjs');
const base=path.resolve(process.argv[2]),lock=verify(base);
const files=read(base,'assets.json'),sources=path.join(base,'inputs');
assert.equal(files.protocol,digest(path.join(base,'lock.json')));
const results=[],notes=[],raw=[];
function input(name){
 const item=files.files[name];
 assert(item&&path.basename(name)===name);
 const data=fs.readFileSync(path.join(sources,name));
 assert.equal(sha(data),item.sha256);
 return data;
}
function parseJams(bytes){
 const data=JSON.parse(bytes.toString('utf8')),fields=data.annotations;
 const marks=(ns)=>fields.filter(x=>x.namespace===ns).flatMap(x=>Array.isArray(x.data)
  ? x.data.map(note=>Number(note.time)):x.data.time.map(Number));
 const beat=marks('beat'),positions=beat.length?beat:marks('beat_position');
 const notes=marks('note_midi');
 assert.ok(positions.length&&notes.length,fields.map(x=>x.namespace).join(','));
 // Treat simultaneous strings as a single onset only at identical times.
 // Retain arpeggios and slightly staggered chords exactly as supplied.
 return {beat:positions.sort((a,b)=>a-b),notes:[...new Set(notes)].sort((a,b)=>a-b)};
}
const names=Object.keys(files.files).filter(n=>n.endsWith('.wav')).sort();
assert.equal(names.length,24);
for(const filename of names){
 const stem=filename.slice(0,-4);
 const b=stem.startsWith('BRID-');
 const bytes=input(filename);
 const labels=b ? {beat:input(stem+'.beats').toString('utf8').trim().split(/\r?\n/).map(x=>Number(x.trim().split(/[\t ,;]+/)[0]))}:parseJams(input(stem+'.jams'));
 const f=analyze(bytes);
 const r=score(stem,f,labels.beat);results.push(r);
 raw.push({name:stem,original:filename,sr:f.sr,windows:f.windows,extraCostUs:f.cost,sets:Object.fromEntries(Object.entries(sets(f)).map(([key,x])=>[key,x.map(y=>y.sample)]))});
 if(labels.notes)notes.push(score(stem,f,labels.notes));
 console.log(stem,labels.beat.length,r.scores.release.pairs.filter(x=>!x.miss).length,r.scores.optional.pairs.filter(x=>!x.miss).length);
}
const brid=results.filter(x=>x.name.startsWith('BRID-')),guitar=results.filter(x=>x.name.startsWith('GuitarSet-'));
assert.equal(brid.length,12);assert.equal(guitar.length,12);assert.equal(notes.length,12);
const summary={BRID:summarize(brid),GuitarSet:summarize(guitar),IndividualNoteStarts:summarize(notes)};
const gates={};
for(const key of ['optional','supported','focused']){
 gates[key]=Object.fromEntries(['BRID','GuitarSet'].map(k=>{
  const base=summary[k].release,variant=summary[k][key];
  return [k,variant.sameFrame.every((x,i)=>x>base.sameFrame[i])&&variant.extras<=base.extras&&variant.within50>=base.within50];
 }));
}
const stamp={protocol:files.protocol,assets:digest(path.join(base,'assets.json')),binary:digest(exe()),sameBinary:lock.exe===digest(exe()),node:process.version};
const prefix=process.argv[3]||'held-out';
assert.match(prefix,/^[A-Za-z0-9_-]+$/);
save(base,prefix+'-summary.json',{stamp,summary,gates});
save(base,prefix+'-samples.json',{stamp,raw});
save(base,prefix+'-matches.json',{stamp,results,notes});
console.log(JSON.stringify({summary,gates}));
