'use strict';
// Usage: node qa/score.cjs <R26 proof root> <new json> [replay.exe]
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const Audio=require('../../Dove/js/audio-analysis.js');
const [base,report,replay]=process.argv.slice(2),root=path.join(base,'rust');
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name+'.json'),'utf8').replace(/^\uFEFF/,''));
function sha(file){return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
const wasm=path.resolve(__dirname,'../../Dove/wasm/audio.wasm');
const totals={},cases=[],differences=[],native=[];
function nativeCheck(tag,filename,r,opts,h){
 const b=fs.readFileSync(filename),stride=h.channels*h.bits/8,slots=[];
 for(const w of opts.windows){
  const {first,last,start,end}=w,pcm=b.subarray(h.start+start*stride,h.start+end*stride);
  const bin=cp.execFileSync(replay,[h.rate,h.channels,h.bits,+h.little+2*h.float].map(String),{windowsHide:true,input:pcm});
  const values=Array.from({length:bin.length/8},(_,i)=>bin.readDoubleLE(i*8));
  assert.equal(values[0],Audio.ABI);
  assert.equal(values[2],end-start);
  for(let j=8+values[4]*3;j<values.length;j+=6){
   const sample=start+values[j];if(sample<first-Math.ceil(h.rate*.012)||sample>=last+Math.ceil(h.rate*.012))continue;
   const kind=values[j+5],list=kind===3?'echo':kind===2?'detail':'main';
   const row={sample,kind:['beat','pair','detail','echo'][kind],list,confidence:values[j+1]};
   const index=slots.findLastIndex(s=>s.list===list);
   if(index>=0&&sample-slots[index].sample<Math.ceil(h.rate*.025)){
    if(row.confidence>slots[index].confidence)slots[index]=row;
   }else slots.push(row);
  }
 }
 const observed=[...r.candidates,...r.details,...r.echoes].sort((a,b)=>a.sample-b.sample).map(x=>[x.sample,x.kind]);
 const same=JSON.stringify(slots.sort((a,b)=>a.sample-b.sample).map(x=>[x.sample,x.kind]))===JSON.stringify(observed);
 native.push({tag,same,windows:opts.windows.length,events:slots.length,delta:same?undefined:{observed,slots}});
}
function check(tag,file,ref,group){
 const fname=path.resolve(root,file);assert.equal(sha(fname),ref.sha,tag);
 const windows=[],fd=ref.fd||1/30;
 const r=Audio.analyzeFile(fname,{frameDuration:fd,onWindow:w=>windows.push(w)});
 const events=ref.events||ref.times.map(t=>({at:Math.round(t*r.sampleRate),frame:Math.round(t/fd)}));
 const markers=r.candidates.slice();
 const pairs=[];
 for(const e of events){
  let min=Infinity,best=-1;
  for(let i=0;i<markers.length;i++){const delta=Math.abs(markers[i].sample-e.at);if(delta<min){best=i;min=delta;}}
  const b=min<=r.sampleRate*.050?markers.splice(best,1)[0]:null;
  const hit=b&&b.frame===e.frame;
  const d={expected:e.at,expectedFrame:e.frame,sample:b&&b.sample,frame:b&&b.frame,
   delta:b?b.sample-e.at:null,deltaMs:b?(b.sample-e.at)*1000/r.sampleRate:null,confidence:b&&b.confidence,kind:b&&b.kind,quantizationMs:b&&b.quantizationMs};
  pairs.push(d);
  if(!hit)differences.push({...d,tag});
 }
 if(replay)nativeCheck(tag,fname,r,{windows},Audio.header(fs.readFileSync(fname),true));
 const row={cases:1,expected:events.length,matched:pairs.filter(b=>b.sample!==null).length,
  frame:pairs.filter(b=>b.expectedFrame===b.frame).length,extra:markers.length,reliable:pairs.filter(b=>b.confidence>=.6).length,
  windows:windows.length,echoes:r.echoes.length,details:r.details.length,pairs:r.candidates.filter(b=>b.kind==='pair').length};
 const total=totals[group]??={};
 for(const k in row)total[k]=(total[k]||0)+row[k];
 cases.push({group,tag,sha:ref.sha,rate:r.sampleRate,fd,summary:row,windows,pairs,extra:markers,details:r.details,echoes:r.echoes,
  anchors:ref.anchors?.map(frame=>({frame,found:r.candidates.find(b=>b.frame===frame)}))});
}
for(const [group,data] of [['holdout',read('holdout')],['pulse',read('fixed').audio]]){
 for(const [tag,ref] of Object.entries(data))check(tag,tag==='hostMix'?'../ae42/mix.aif':tag==='hostSilent'?'../ae43/mix.aif':tag+'.wav',ref,group);
}
for(const tag of ['turn','night'])check(tag,tag+'.wav',read(tag),tag);
for(const group of ['double','room','swap','dry'])for(let i=0;i<8;i++){
 const p='night-cases/'+group+'-'+i;
 check(group+'-'+i,p+'.wav',read(p),group);
}
const evidence={sha256:sha(wasm),node:process.version,nativeReplay:replay?sha(replay):undefined,
 totals,differences,cases,native};
fs.writeFileSync(report,JSON.stringify(evidence,null,2),{flag:'wx'});
console.log(JSON.stringify({totals,native:native.length,nativeMismatches:native.filter(n=>!n.same).length}));
if(native.some(n=>!n.same))process.exitCode=1;

