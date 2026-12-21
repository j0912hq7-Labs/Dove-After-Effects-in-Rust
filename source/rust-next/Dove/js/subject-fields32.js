/* Derived geometry for continuous Roto. Run after subject-temporal32 has drained.
   No model is started here; no color is exported, resized or time-remapped. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),PNG=require('./png.js');
const fail=(code,message)=>Object.assign(new Error(message||code),{code});
function sha(file){const hash=crypto.createHash('sha256'),buf=Buffer.alloc(1024*1024);let fd;try{fd=fs.openSync(file,'r');let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)hash.update(buf.subarray(0,n));return hash.digest('hex');}finally{if(fd!==undefined)fs.closeSync(fd);}}
function check(o){if(o.stopped&&o.stopped())throw fail('CANCELLED','Subject geometry cancelled before publication.');}
function verify(e){let stat;try{stat=fs.statSync(e.path);}catch(err){throw fail('SUBJECT_RESOURCE_MISSING',e.path);}if(!stat.isFile()||stat.size!==e.bytes||sha(e.path)!==e.sha256)throw fail('SUBJECT_RESOURCE_CHANGED',e.path);}
function validate(m,kinds,budget){
 if(!m||m.schema!==32||!m.generation||!m.sourceRevision||!Array.isArray(m.entries)||!Array.isArray(kinds)||new Set(kinds).size!==kinds.length||kinds.some(k=>!['distance','trail'].includes(k)))throw fail('SUBJECT_FIELDS_INPUT');
 const a=m.analysisSpec||{},t=m.timePlan||{},p=m.samplePolicy||{},start=t.startTime===undefined?t.firstFrame*t.frameDuration:t.startTime;
 if(!Number.isInteger(a.width)||!Number.isInteger(a.height)||a.width<1||a.height<1||!Number.isInteger(t.firstFrame)||t.firstFrame<0||!Number.isInteger(t.lastFrame)||!Number.isInteger(t.effectiveFrames)||t.effectiveFrames!==t.lastFrame-t.firstFrame+1||!Number.isFinite(t.frameDuration)||t.frameDuration<=0||!Number.isFinite(start))throw fail('SUBJECT_FIELDS_TIME');
 if(p.sourceColor!=='nativeContinuous'||p.continuous!==true||p.holdPolicy!=='none'||p.mode!=='frameGrid')throw fail('SUBJECT_FIELDS_SAMPLING');
 if(!Number.isSafeInteger(budget.maxPixels)||!Number.isSafeInteger(budget.maxBytes)||!Number.isSafeInteger(budget.maxFrames)||budget.maxPixels<1||budget.maxBytes<1||budget.maxFrames<1||a.width*a.height>budget.maxPixels||t.effectiveFrames>budget.maxFrames)throw fail('SUBJECT_FIELDS_BUDGET','Budget exceeded; no resolution or time sampling was reduced.');
 const masks=m.entries.filter(e=>e.kind==='mask').sort((x,y)=>x.frame-y.frame),paths=new Set();
 if(masks.length!==t.effectiveFrames)throw fail('SUBJECT_FIELDS_FRAME_SET');
 masks.forEach((e,i)=>{const c=e.colorSpec||{};if(e.generation!==m.generation||e.sourceRevision!==m.sourceRevision||!/^[a-f0-9]{64}$/.test(e.sha256||'')||!/^[a-f0-9]{64}$/.test(e.inputSha256||'')||!Number.isSafeInteger(e.bytes)||e.bytes<=0||typeof e.path!=='string'||c.width!==a.width||c.height!==a.height||c.bitDepth!==16||c.colorType!==0)throw fail('SUBJECT_FIELDS_IDENTITY');const key=path.resolve(e.path);if(paths.has(key)||e.frame!==t.firstFrame+i||e.sampleIndex!==i||!Number.isFinite(e.time)||Math.abs(e.time-start-i*t.frameDuration)>1e-9)throw fail('SUBJECT_FIELDS_FRAME_SET');paths.add(key);verify(e);});
 if(!Array.isArray(m.segments)||!m.segments.length)throw fail('SUBJECT_FIELDS_SEGMENTS','Cut segmentation must be explicitly provided.');let next=0;
 for(const s of m.segments){if(s.first!==next||!Number.isInteger(s.last)||s.last<s.first||s.last>=masks.length)throw fail('SUBJECT_FIELDS_SEGMENTS');next=s.last+1;}if(next!==masks.length)throw fail('SUBJECT_FIELDS_SEGMENTS');
 return masks;
}
function read(e,w,h){verify(e);const b=fs.readFileSync(e.path);if(!PNG.complete(b)||b.length<33||b.readUInt32BE(16)!==w||b.readUInt32BE(20)!==h||b[24]!==16||b[25]!==0)throw fail('SUBJECT_FIELDS_FORMAT');const image=PNG.decode(b);if(image.channels!==1||image.depth!==16||image.data.length!==w*h)throw fail('SUBJECT_FIELDS_FORMAT');return image.data;}
// Squared Euclidean distance via lower envelopes of 1D parabolas, two axes.
// Infinity is represented by a finite bound larger than the entire image metric.
function transformLine(f,n,out,sites,cuts){let k=0;sites[0]=0;cuts[0]=-Infinity;cuts[1]=Infinity;for(let q=1;q<n;q++){let split;while(true){const v=sites[k];split=((f[q]+q*q)-(f[v]+v*v))/(2*(q-v));if(split>cuts[k]||k===0)break;k--;}if(split<=cuts[k]){sites[0]=q;cuts[1]=Infinity;continue;}k++;sites[k]=q;cuts[k]=split;cuts[k+1]=Infinity;}k=0;for(let q=0;q<n;q++){while(cuts[k+1]<q)k++;const d=q-sites[k];out[q]=d*d+f[sites[k]];}}
function distances(mask,w,h,inside){const total=w*h,huge=(w*w+h*h)*4+1,plane=new Float64Array(total),length=Math.max(w,h),line=new Float64Array(length),out=new Float64Array(length),sites=new Int32Array(length),cuts=new Float64Array(length+1);for(let i=0;i<total;i++)plane[i]=(mask[i]>=32768)===inside?0:huge;
 for(let y=0;y<h;y++){for(let x=0;x<w;x++)line[x]=plane[y*w+x];transformLine(line,w,out,sites,cuts);for(let x=0;x<w;x++)plane[y*w+x]=out[x];}
 for(let x=0;x<w;x++){for(let y=0;y<h;y++)line[y]=plane[y*w+x];transformLine(line,h,out,sites,cuts);for(let y=0;y<h;y++)plane[y*w+x]=out[y];}return plane;
}
function distanceField(mask,w,h){const a=distances(mask,w,h,true),b=distances(mask,w,h,false),diagonal=Math.sqrt(w*w+h*h),out=new Uint16Array(w*h);for(let i=0;i<out.length;i++){let d;if(mask[i]>0&&mask[i]<65535)d=.5-mask[i]/65535;else d=mask[i]>=32768?-(Math.sqrt(b[i])-.5):(Math.sqrt(a[i])-.5);out[i]=Math.round(Math.max(0,Math.min(1,.5+d/(2*diagonal)))*65535);}return out;}
function alphaPNG(w,h,plane){
 function chunk(name,data){const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(name,4);data.copy(b,8);let crc=0xffffffff;for(let i=4;i<b.length-4;i++){crc^=b[i];for(let j=0;j<8;j++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}b.writeUInt32BE((crc^0xffffffff)>>>0,b.length-4);return b;}
 const head=Buffer.alloc(13);head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=16;head[9]=6;
 const raw=Buffer.alloc((w*8+1)*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const at=y*(w*8+1)+1+x*8;raw.fill(255,at,at+6);raw.writeUInt16BE(plane[y*w+x],at+6);}
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',require('zlib').deflateSync(raw,{level:6})),chunk('IEND',Buffer.alloc(0))]);
}
async function prepare(input,options){
 const o=options||{},m=JSON.parse(JSON.stringify(input)),kinds=o.kinds||['distance'],budget=o.budget||{maxPixels:16777216,maxFrames:4096,maxBytes:8589934592},masks=validate(m,kinds,budget),w=m.analysisSpec.width,h=m.analysisSpec.height;
 if(typeof o.outDir!=='string'||!o.outDir)throw fail('SUBJECT_FIELDS_OUTPUT');const outDir=path.resolve(o.outDir);check(o);
 if(fs.existsSync(outDir)){if(fs.readdirSync(outDir).length)throw fail('SUBJECT_FIELDS_GENERATION','Derived output directory is not empty.');}else fs.mkdirSync(outDir,{recursive:true});
 const entries=[],trail=new Uint16Array(w*h),reset=new Set(m.segments.map(s=>s.first));let bytes=0;
 for(let i=0;i<masks.length;i++){
  check(o);const mask=read(masks[i],w,h);if(reset.has(i))trail.fill(0);for(let j=0;j<mask.length;j++)trail[j]=Math.max(trail[j],mask[j]);
  let encodedMaskSha;for(const kind of ['mask'].concat(kinds)){check(o);const data=kind==='mask'?mask:kind==='distance'?distanceField(mask,w,h):trail,file=path.join(outDir,kind+'_'+String(i).padStart(6,'0')+'.png'),encoded=alphaPNG(w,h,data);if(bytes+encoded.length>budget.maxBytes)throw fail('SUBJECT_FIELDS_BUDGET','Disk budget exceeded; no samples were omitted.');fs.writeFileSync(file,encoded,{flag:'wx'});bytes+=encoded.length;const digest=sha(file);if(kind==='mask')encodedMaskSha=digest;entries.push({kind,frame:masks[i].frame,time:masks[i].time,sampleIndex:i,generation:m.generation,sourceRevision:m.sourceRevision,inputSha256:masks[i].inputSha256,analysisMaskSha256:masks[i].sha256,maskSha256:encodedMaskSha,path:file,bytes:encoded.length,sha256:digest,colorSpec:{format:'png',width:w,height:h,bitDepth:16,colorType:6,dataChannel:'alpha',alpha:'straight'}});}
  if(o.progress)o.progress({stage:'subject-geometry',done:i+1,total:masks.length,kinds:kinds.slice()});await new Promise(resolve=>setImmediate(resolve));
 }
 check(o);masks.forEach(verify);entries.forEach(verify);
 const fieldManifestPath=path.join(outDir,'subject-fields32.json'),result=Object.assign({},m,{entries:m.entries.filter(e=>!['mask','distance','trail'].includes(e.kind)).concat(entries),analysisMaskEntries:masks,fieldManifestPath,fieldSpec:{schema:32,kinds:kinds.slice(),encoding:'rgba16-alpha-data',distanceEncoding:'0.5 + signed-distance-pixels / (2 * analysis-diagonal)',distanceSign:'negative-inside',distanceMetric:'euclidean-pixel-centers-with-half-pixel-boundary',distanceQuantizationMaxPixels:Math.sqrt(w*w+h*h)/65535,trailOrder:'composition-time; reset-at-cut',membershipOwnsSourceAlpha:false},fieldBudget:budget});
 const pending=fieldManifestPath+'.tmp';fs.writeFileSync(pending,JSON.stringify(result,null,1),{flag:'wx'});check(o);fs.renameSync(pending,fieldManifestPath);return result;
}
module.exports={prepare,distances};
