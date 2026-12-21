'use strict';
// Offline. Existing product WASM, no native process creation, no CEP, no network.
// Usage: node --v8-pool-size=1 qa/audio-audit-predict.cjs EVIDENCE_DIR freeze|predict|replay
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),os=require('node:os');
const root=path.resolve(__dirname,'..'),version=path.join(root,'Dove/js/audio-analysis.js');
const previous=path.join(root,'../quality-v26/Dove/js/audio-analysis.js'),binary=path.join(root,'Dove/wasm/audio.wasm');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const digest=p=>sha(fs.readFileSync(p));
function init(protocol){
 const f=protocol.fingerprints;
 assert.equal(digest(binary),f.wasm);assert.equal(digest(version),f.binding);assert.equal(digest(previous),f.previous);
 const Audio=require(version),Legacy=require(previous);assert.equal(Audio.ABI,f.abi);
 return {Audio,Legacy};
}
function clip(wav,h,start,end){
 const stride=h.channels*h.bits/8,n=(end-start)*stride,b=Buffer.alloc(44+n+(n&1));
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(h.float?3:1,20);b.writeUInt16LE(h.channels,22);b.writeUInt32LE(h.rate,24);
 b.writeUInt32LE(h.rate*stride,28);b.writeUInt16LE(stride,32);b.writeUInt16LE(h.bits,34);
 b.write('data',36);b.writeUInt32LE(n,40);
 assert.equal(wav.copy(b,44,h.start+start*stride,h.start+end*stride),n);
 return b;
}
function spansOf(n,sr){
 const spans=[];
 for(let start=0;start<n;){
  const end=Math.min(n,start+8*sr),prev=spans.at(-1),left=prev?Math.floor((prev.end+start)/2):0;
  if(prev)prev.right=left;
  spans.push({start,end,left,right:end});
  if(end===n)break;
  start=Math.min(n-8*sr,start+6*sr);
 }
 return spans;
}
function measure({Audio,Legacy},file,hash){
 const b=fs.readFileSync(file);assert.equal(sha(b),hash);
 const h=Audio.header(b,true),sr=h.rate,n=h.frames;
 assert(h.format==='WAV'&&h.little&&h.channels>=1&&h.channels<=2&&[16,24,32].includes(h.bits));
 const fps=30,fd=1/fps,total=Math.ceil(n*fps/sr);
 const spans=spansOf(n,sr),heads=[],legacy=[],rust=[],dropped={legacy:0,rust:0};
 const store=(target,rows,s)=>{
  for(const e of rows){
   const sample=Math.round(e.time*sr);assert(Number.isInteger(sample));
   if(sample<s.left||sample>=s.right)continue;
   if(target.length&&sample-target.at(-1)[0]<sr*.025){dropped[target===rust?'rust':'legacy']++;continue;}
   target.push([sample,e.confidence,e.kind||'R26']);
  }
 };
 const productSpans=[];
 const product=Audio.analyzeFile(file,{frameDuration:fd,onWindow:w=>productSpans.push(w)});
 assert.equal(product.sampleRate,sr);assert.equal(product.sampleCount,n);
 for(const span of spans){
  const data=clip(b,h,span.start,span.end),opt={frameDuration:fd,timeOrigin:span.start/sr};
  const old=Legacy.analyze(data,opt),current=Audio.analyze(data,opt);
  assert(current.candidates.every(e=>Math.round(e.time*sr)===span.start+e.sample));
  store(legacy,old.candidates,span);store(rust,current.candidates,span);
  const end=span.right===n?total:Math.ceil(span.right*fps/sr);
  while(heads.length<end){
   const pointer=heads.length*fd;
   try{
    const t=Audio.plan({cut:pointer,pointer,frameDuration:fd,firstFrame:0,lastFrame:total},current.candidates,
        {enabled:true,frames:12,lengthMode:'manual',rule:'nearest',offsetFrames:0});
    if(t.synced){
     assert(t.confidence>=.6);assert.equal(t.candidateFrame,Audio.eventFrame(t.sampleTime,fd));
     assert.equal(t.candidateFrame,Audio.eventFrame(t.peak,fd));
     assert.equal(span.start+t.sample,Math.round(t.sampleTime*sr));
     heads.push(span.start+t.sample);
    }else heads.push(t.warning==='LOW_CONFIDENCE'?-3:-1);
   }catch(e){if(e.code!=='TIMING_CONFLICT')throw e; heads.push(-2);}
  }
 }
 assert.equal(heads.length,total);assert.equal(digest(file),hash);
 return {sr,n,channels:h.channels,seconds:n/sr,spans,productSpans,dropped,
  legacy,rust,continuous:product.candidates.map(e=>[e.sample,e.confidence,e.kind]),
  details:product.details.map(e=>[e.sample,e.confidence,e.kind]),heads};
}
function main(){
 os.setPriority(0,10);
 const [arg,action]=process.argv.slice(2),dir=path.resolve(arg);
 assert.equal(fs.realpathSync(dir),dir);assert.equal(path.basename(dir),'audio-audit');
 const local=p=>path.join(dir,p),hash=p=>digest(local(p)),json=p=>JSON.parse(fs.readFileSync(local(p),'utf8'));
 const protocol=json('protocol.json'),engines=init(protocol);
 const write=(name,x)=>fs.writeFileSync(local(name),JSON.stringify(x)+'\n',{flag:'wx'});
 const frozen=Object.fromEntries(['protocol.json','sources.json','public.py'].map(k=>[k,hash(k)]));
 const stamp={frozen,predict:digest(__filename),judge:digest(path.join(__dirname,'audio-audit-judge.cjs')),node:digest(process.execPath),version:process.version};
 if(action==='freeze'){
  for(const s of ['inputs','inputs.json','labels','labels.json','predictions.json'])assert(!fs.existsSync(local(s)));
  write('freeze.json',{utc:new Date().toISOString(),stamp,frozen});
  console.log('freeze',hash('freeze.json'));return;
 }
 assert(['predict','replay'].includes(action));assert.deepEqual(json('freeze.json').stamp,stamp);
 if(action==='predict')for(const s of ['labels','labels.json','predictions.json'])assert(!fs.existsSync(local(s)));
 const inputs=json('inputs.json');assert.equal(inputs.freeze,hash('freeze.json'));
 assert.equal(json('inputs.sha256.json').sha256,hash('inputs.json'));
 assert.equal(Object.keys(inputs.tracks).length,20);
 const tracks={};
 for(const [name,track] of Object.entries(inputs.tracks)){
  assert.match(name,/^[A-Za-z0-9_#-]+$/);assert.equal(track.local,'inputs/'+name+'.wav');
  const file=local(track.local);assert.equal(fs.realpathSync(file),file);
  tracks[name]={corpus:track.corpus,...measure(engines,file,track.sha256)};
  const r=tracks[name];console.log(name,r.sr,r.n,r.heads.length,r.legacy.length,r.rust.length,r.continuous.length);
 }
 const sealed={inputs:hash('inputs.json'),freeze:hash('freeze.json'),labelInputs:[],fields:['sample','confidence','kind'],heads:'30 fps nearest absolute sample, -1 no event, -2 timing conflict, -3 low confidence',tracks};
 const expected=sha(Buffer.from(JSON.stringify(sealed)+'\n'));
 if(action==='predict'){
  write('predictions.json',sealed);assert.equal(hash('predictions.json'),expected);
  write('predictions.sha256.json',{utc:new Date().toISOString(),sha256:expected,inputs:sealed.inputs});
 }else{
  assert.equal(json('predictions.sha256.json').sha256,expected);
  assert.equal(hash('predictions.json'),expected);
 }
 console.log('all decisions',expected);
}
module.exports={sha,digest,init,measure,clip,spansOf};
if(require.main===module)main();
