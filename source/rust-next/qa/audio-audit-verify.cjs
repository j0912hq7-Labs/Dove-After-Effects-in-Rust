'use strict';
// Offline only. No audio decoding, fitting, rescoring, CEP or network.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const from=(dir,name)=>{
 const file=path.resolve(dir,name);
 assert(file.startsWith(dir+path.sep)&&fs.realpathSync(file)===file&&fs.lstatSync(file).isFile(),'not a local ordinary file '+name);
 return fs.readFileSync(file);
};
const hash=(dir,name)=>sha(from(dir,name));
const json=(dir,name)=>JSON.parse(from(dir,name).toString('utf8').replace(/^\ufeff/,''));
const entries=(dir,re)=>fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&re.test(e.name)).map(e=>e.name).sort();
const folder=p=>{assert.equal(fs.realpathSync(p),p);assert(fs.lstatSync(p).isDirectory());return p;};
const verified=(dir,name,obj)=>{
 const b=from(dir,name);assert.equal(sha(b),obj.sha256,name+' digest');
 if(obj.bytes!==undefined)assert.equal(b.length,obj.bytes,name+' size');return b.length;
};
const unique=(set,k)=>{assert(!set.has(k),'duplicate '+k);set.add(k);};
function check(base){
 const dev=folder(path.resolve(__dirname,'..')),old=folder(path.resolve(base,'../audio/weak-v1')),shadow=folder(path.join(base,'shadow'));
 const credits=from(base,'HINTS-CREDITS.txt').toString('utf8');
 const metadata=json(base,'sources.json'),model=json(shadow,'model.json'),earlier=json(old,'assets.json');
 const names=new Set(),content=new Set(),authors=[];
 assert.equal(hash(base,'sources.json'),'b678d0528c7dca5c695a2ba0467972482ebab87a86459f290bb12d1f2a50a3ab');
 assert.deepEqual(metadata,json(shadow,'sources.json'));
 assert.deepEqual(Object.keys(metadata),['BRID','GuitarSet']);
 for(const [corpus,src] of Object.entries(metadata)){
   const match=earlier.sources[src.doi.split('.').at(-1)];
   assert.equal(match.license,'cc-by-4.0');assert.equal(src.license,match.license);assert.equal(src.doi,match.doi);
   assert.equal(src.title,match.title);assert.equal(src.version??null,match.version??null);
   assert.deepEqual(src.creators,match.creator.map(v=>v.name));
   for(const value of [src.title,src.record,src.doi,src.licenseURL,'CC BY 4.0',...src.creators])assert(credits.includes(value),value+' absent');
   authors.push({corpus,creators:src.creators,doi:src.doi,record:src.record,license:src.license,metadata:src.metadataSHA256});
 }
 assert.equal(model.training,'weak-v1');assert.equal(model.tracks.length,24);assert.equal(model.parameter.length,97);
 assert.equal(model.wasm,hash(shadow,'shadow.wasm'));
 const rust=from(dev,'audio-core/hints/model.rs').toString('utf8');
 assert(rust.includes(hash(shadow,'model.json')));
 const coef=rust.match(/=\s*\[([^\]]+)\];\s*$/)[1].split(',').map(x=>x.trim()).filter(Boolean).map(Number);
 assert.deepEqual(coef,model.parameter);
 for(const [track] of model.tracks){
   unique(names,track);
   const files=Object.keys(earlier.files).filter(name=>name.startsWith(track+'.'));
   assert.equal(files.length,2,track);
   for(const name of files){
    verified(old,'inputs/'+name,earlier.files[name]);
    if(name.endsWith('.wav'))unique(content,earlier.files[name].sha256);
   }
 }
 assert.equal(content.size,24);assert.equal(Array.from(names).filter(x=>x.startsWith('BRID-')).length,12);
 const raw=[],groups=[],trainDigest=hash(old,'assets.json');
 let reserved=0;
 for(const [dir,expected] of [[base,20],[shadow,14]]){
   const frozen=json(dir,'freeze.json'),freeze=hash(dir,'freeze.json');
   for(const [k,v] of Object.entries(frozen.frozen))assert.equal(hash(dir,k),v);
   const stamps=['inputs','predictions','labels'].map(k=>{
     const stamp=json(dir,k+'.sha256.json');assert.equal(hash(dir,k+'.json'),stamp.sha256,k);return stamp;
   });
   const [ins,pred,labels]=stamps;
   assert.equal(pred.inputs,ins.sha256);
   const time=[frozen,...stamps].map(s=>Date.parse(s.utc));
   assert(time.every((t,i)=>Number.isFinite(t)&&(!i||t>time[i-1])));
   const inputs=json(dir,'inputs.json'),truth=json(dir,'labels.json');
   assert.equal(inputs.freeze,freeze);assert.equal(truth.freeze,freeze);assert.equal(truth.predictions,pred.sha256);
   assert.equal(Object.keys(inputs.tracks).length,expected);
   assert.deepEqual(Object.keys(inputs.tracks).sort(),Object.keys(truth.tracks).sort());
   for(const k of Object.keys(inputs.tracks)) {unique(names,k);unique(content,inputs.tracks[k].sha256);}
   for(const [type,d,s] of [['inputs',inputs,ins],['labels',truth,labels]]){
     let bytes=0;
     for(const [id,item] of Object.entries(d.tracks)){
       assert(item.local.startsWith(type+'/'+id+'.'));assert(metadata[item.corpus].archives[item.archive]);
       bytes+=verified(dir,item.local,item);
     }
     assert.equal(bytes,s.bytes);raw.push(bytes);
   }
   const fetchTimes={audio:[],annotations:[]};
   for(const line of from(dir,'network.jsonl').toString('utf8').trim().split(/\r?\n/)){
    const e=JSON.parse(line);
    assert(/^https:\/\/zenodo.org\/(api\/)?records\/(?:3371780|14051323)(?:\/|$)/.test(e.source));
    assert(Number.isSafeInteger(e.reserved)&&e.reserved>=0);
    const utc=Date.parse(e.utc);assert(Number.isFinite(utc));
    if(e.source.includes('/files/')){
     const type=/\/annotations?\.zip$/.test(e.source)?'annotations':'audio';
     if(type==='audio')assert(/\/audio(?:_mono-mic)?\.zip$/.test(e.source));
     const bounds=type==='audio'?[time[0],time[1]]:[time[2],time[3]];
     assert(utc>bounds[0]&&utc<=bounds[1],'archive transfer outside registered interval');
     fetchTimes[type].push(utc);
    } else assert(e.source.includes('/api/records/'));
    reserved+=e.reserved;
   }
   assert(fetchTimes.audio.length&&fetchTimes.annotations.length);
   const firstAnnotationRequest=new Date(Math.min(...fetchTimes.annotations)).toISOString();
   groups.push({firstAnnotationRequest,classification:dir===base?'initial blind, subsequently known challenge':'reserved blind challenge',
    count:expected,freeze,order:[frozen,...stamps].map(s=>s.utc),inputs:ins.sha256,predictions:pred.sha256,labels:labels.sha256});
 }
 assert.equal(names.size,58);assert.equal(content.size,58);
 const extracted=raw.reduce((a,b)=>a+b);
 assert(reserved<300000000&&extracted<300000000&&reserved+extracted<300000000);

 const pick=(dir,files)=>Object.fromEntries(files.sort().map(k=>[k,hash(dir,k)]));
 const product=pick(dev,['Dove/js/audio-ui.js','Dove/js/audio-hints.js','Dove/js/audio-runner.js','Dove/js/audio-worker.js',
  'Dove/js/audio-analysis.js','Dove/js/timing-plan.js','Dove/js/generate.js','Dove/wasm/audio-hints.wasm','Dove/wasm/audio.wasm',
  'audio-core/hints/lib.rs','audio-core/hints/model.rs','audio-core/qa/build-hints.ps1','audio-core/qa/build.ps1']);
 const qa=pick(dev,entries(path.join(dev,'qa'),/^audio-audit-.+\.cjs$/).map(k=>'qa/'+k));
 const review=pick(base,entries(base,/\.(?:md|log|json|jsonl|py|txt)$/).filter(k=>k!=='audit-manifest.json')
  .concat(entries(shadow,/\.(?:md|json|jsonl|py|cjs|rs|wasm)$/).map(k=>'shadow/'+k)));
 const controls=json(base,'control-audit.json'),parity=json(base,'hints-parity.json');
 for(const [k,v] of Object.entries(controls.artifact))assert.equal(product['Dove/'+k],v);
 assert.equal(qa['qa/audio-audit-controls.cjs'],controls.script);
 for(const [k,v] of [['ui','js/audio-ui.js'],['loader','js/audio-hints.js'],['artifact','wasm/audio-hints.wasm']])
  assert.equal(product['Dove/'+v],parity[k]);
 assert.equal(parity.reference,groups[1].predictions);
 const fixture=json(base,'fixture-hints.json');
 assert.equal(fixture.script,qa['qa/audio-audit-hints-plan.cjs']);
 assert.equal(fixture.loader,parity.loader);assert.equal(fixture.wasm,parity.artifact);
 assert.equal(fixture.prior,hash(base,'fixture-plan.json'));
 const weak=json(base,'fixture-weak.json');
 assert.equal(weak.script,qa['qa/audio-audit-hints-weak.cjs']);assert.equal(weak.prior,fixture.prior);
 assert.equal(weak.sourceSha,earlier.files[weak.source+'.wav'].sha256);
 assert.equal(weak.labelSha,earlier.files[weak.source+'.jams'].sha256);
 assert.equal(product['Dove/js/audio-runner.js'],'32a9f89a35905ce3b0f426863e7754081d151f1b27e77a35f60cf46e5b1d8036');
 assert.equal(product['Dove/js/audio-worker.js'],'37c0acee150f9c2905d4f099bbe9cfd16f0ffd2e5fac1f56f06f79b1bf1a141a');
 for(const [file,total] of [['controls-retest-ntfs.log',113],['preview-exfat-second.log',20],['preview-ntfs-second.log',20],['preview-exfat-original-suite.log',4]]){
   const s=from(base,file).toString('utf8').replace(/\r\n/g,'\n');
   assert(s.includes('# pass '+total+'\n')&&s.includes('# fail 0\n')&&s.includes('# skipped 0\n'),file);
 }
 const baseStamp=json(base,'freeze.json').stamp;
 assert.equal(baseStamp.predict,qa['qa/audio-audit-predict.cjs']);assert.equal(baseStamp.judge,qa['qa/audio-audit-judge.cjs']);
 return {version:1,scope:'offline evidence only; excludes native live receipts, intermediate files and archives. Does not establish platform acceptance.',
  authors,trainDigest,trainingCount:24,coefficients:coef.length,uniqueWav:content.size,reserved,extracted,groups,product,qa,review};
}
function main(){
 os.setPriority(0,10);
 const [dir,mode='check',extra]=process.argv.slice(2);
 assert(['dry','seal','check'].includes(mode)&&dir&&!extra);
 const base=folder(path.resolve(dir));assert.equal(path.basename(base),'audio-audit');
 const report=check(base),bytes=Buffer.from(JSON.stringify(report,null,2)+'\n');
 const key='audit-manifest.json';
 if(mode==='seal')fs.writeFileSync(path.join(base,key),bytes,{flag:'wx'});
 if(mode==='check')assert.equal(hash(base,key),sha(bytes),'manifest or source changed');
 console.log({mode,sha256:sha(bytes),training:report.trainingCount,uniqueWav:report.uniqueWav,
  coefficients:report.coefficients,reserved:report.reserved,extracted:report.extracted,
  product:Object.keys(report.product).length,qa:Object.keys(report.qa).length,review:Object.keys(report.review).length});
}
module.exports={check};
if(require.main===module)main();
