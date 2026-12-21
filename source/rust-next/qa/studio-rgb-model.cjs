'use strict';
// Test the exact RGB→model handoff without loading models or writing outputs.
// The ORT double observes real production tensors. Its all-zero masks are
// placeholders for shape checks only and are never evidence of image quality.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),z=require('node:zlib');
const a=require('node:assert/strict'),png=require('../Dove/js/png.js');
const {crc,sha,safeFile}=require('./studio-rgb-codec.cjs');
const {source,receipts}=require('./studio-rgb.cjs');
function chunk(key,data){
  const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(key,4);
  data.copy(b,8);b.writeUInt32BE(crc(b,4,b.length-4),b.length-4);return b;
}
function expand(bytes){
  const d=png.decode(bytes);a.equal(d.depth,8);a([3,4].includes(d.channels));
  const head=Buffer.alloc(13),stride=d.width*d.channels,raw=Buffer.alloc((stride*2+1)*d.height);
  head.writeUInt32BE(d.width);head.writeUInt32BE(d.height,4);head[8]=16;head[9]=d.channels===3?2:6;
  for(let y=0;y<d.height;y++)for(let x=0;x<stride;x++){
    raw.writeUInt16BE(257*d.data[y*stride+x],y*(stride*2+1)+1+x*2);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',z.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function synthetic(kind){
  const w=24,h=16,c=kind==='rgb'?3:4,b=Buffer.alloc(w*h*c);
  for(let i=0;i<w*h;i++){
    const x=i%w,y=Math.floor(i/w);
    let r=x<6?255:x*13%256,g=(15-y)*17,b0=(i*19)%193;
    const alpha=kind==='opaque'?255:[0,128,255,64][Math.floor(x/2)%4];
    if(kind==='boundary'){r=g=b0=x===0&&y===0?255:0;}
    const k=kind==='black'?alpha/255:1;
    b[c*i]=Math.round(k*r);b[c*i+1]=Math.round(k*g);b[c*i+2]=Math.round(k*b0);
    if(c===4)b[c*i+3]=alpha;
  }
  return png.encode(w,h,c===3?'rgb':'rgba',b);
}
function stats(plane){
  const hash=sha(Buffer.from(plane.buffer,plane.byteOffset,plane.byteLength));
  let min=Infinity,max=-Infinity,invalid=0;
  for(let i=0;i<plane.length;i++){
    const x=plane[i];if(!Number.isFinite(x)){invalid++;continue;}
    if(x>max)max=x;if(x<min)min=x;
  }
  return {sha:hash,min,max,invalid,count:plane.length};
}
function lab(observer){
  const folder=path.resolve(__dirname,'../Dove/js'),hashes={};
  const files=new Map();
  const store={
    existsSync:()=>true,
    readFileSync:key=>{a(files.has(key),key);return files.get(key);},
    writeFileSync:(key,bytes)=>files.set(key,bytes)
  };
  // Restrict this synthetic process to in-memory paths and inert model calls.
  const engine={infer:async(buf,w,h,f)=>f(),upsample:(t,n,w,h)=>new Float32Array(w*h),
    depth:(raw,prev,w,h)=>({plane:raw,gray:new Uint16Array(w*h)}),stats:()=>({}),reset:()=>{}};
  let tensor=null,releases=0,current=null;
  const ort={InferenceSession:{create:async()=>({
      inputNames:['x'],outputNames:['y'],run:async e=>{a(e.x);return {y:{data:null}};},
      release:async()=>{releases++;}})},
    Tensor:class{constructor(type,v,shape){
      a.equal(type,'float32');a.equal(shape[0],1);a.equal(shape[1],3);
      a.equal(v.length,shape[1]*shape[2]*shape[3]);tensor=stats(v);
      if(observer)observer(current,v,shape[2]);
    }}};
  function load(name){
    const source=safeFile(folder,name),module={exports:{}};hashes[name]=sha(source);
    let script=source.toString('utf8');
    if(name==='roto-fields.js'){
      // Only expose private conversion functions on the test-local copy.
      const anchor='return {run:run, distance:distance,';
      a(script.includes(anchor));script=script.replace(anchor,'return {gray:gray,preview:preview,readMask:readMask,run:run, distance:distance,');
    }
    const allowed={'fs':store,'path':path.posix,'./png.js':png,'./vision-engine.cjs':{open:()=>engine},'test-ort':ort};
    vm.runInNewContext(script,{Math,module,process:{platform:'win32'},require:key=>{a(Object.hasOwn(allowed,key),key);return allowed[key];}},
      {filename:name,timeout:1000});
    return module.exports;
  }
  const segment=load('roto-seg-onnx.js'),depth=load('depth-onnx.js'),fields=load('roto-fields.js');
  async function inspect(bytes){
    if(observer)current=png.decode(bytes);
    files.clear();files.set('in/a_0000.png',bytes);
    const cfg={ortDir:'test-ort',cpu:true,inDir:'in',outDir:'out',count:1,sides:'a'};
    releases=0;tensor=null;
    await segment.run(cfg);const seg=tensor;a(seg);tensor=null;
    const info=await depth.run(cfg),dep=tensor;a(dep);a.equal(releases,2);
    const mask=png.decode(files.get('out/amask_0000.png')),plane=png.decode(files.get('out/depth_0000.png'));
    a.equal(mask.channels,1);a.equal(mask.depth,8);a.equal(plane.channels,1);a.equal(plane.depth,16);
    const decoded=png.decode(bytes),w=decoded.width,h=decoded.height;
    const gray=stats(fields.gray(decoded,w,h));
    const mockMask={w:4,h:1,data:[1,0,.5,.25]};
    fields.preview('in/a_0000.png',mockMask,'out/preview.png');
    const thumb=png.decode(files.get('out/preview.png'));
    a.equal(thumb.depth,8);a.equal(thumb.channels,3);
    return {input:sha(bytes),depth:decoded.depth,channels:decoded.channels,width:w,height:h,
      seg,dep,mean:Array.from(info.mean),gray,preview:stats(thumb.data)};
  }
  function masks(){
    const pixels=Uint8Array.from([0,20,127,128,218,255]);
    const rows=[png.encode(3,2,'gray8',pixels),png.encode(3,2,'gray16',Uint16Array.from(pixels,x=>x*257))];
    return rows.map((b,i)=>{
      const file='out/mask'+i;files.set(file,b);const m=fields.readMask(file);
      a.deepEqual([m.w,m.h],[3,2]);return stats(m.data);
    });
  }
  return {inspect,hashes,masks};
}

function compare(a,b){
  const same=key=>a[key].sha===b[key].sha;
  return {seg:same('seg'),dep:same('dep'),gray:same('gray'),preview:same('preview'),mean:JSON.stringify(a.mean)===JSON.stringify(b.mean)};
}
async function audit(run,content,label){
  const r=lab(),pairs=[];
  for(const name of ['rgb','opaque','straight','black','boundary']){
    const bytes=synthetic(name),lo=await r.inspect(bytes),hi=await r.inspect(expand(bytes));
    pairs.push({name,lo,hi,equal:compare(lo,hi)});
  }
  const ae=[];
  if(run){
    const dir=source(run,content,label),sum=JSON.parse(safeFile(dir,'summary.json',16<<20));
    a.equal(sum.run,run);a.equal(sum.content,content);a.equal(sum.label,label);
    const {frames,space}=receipts(dir,sum);
    for(const item of sum.base){
      for(const f of item.frames.filter(f=>f.key==='peak'||f.key==='half')){
        const b=safeFile(dir,f.file);a.equal(sha(b),f.sha);a.equal(frames.get(f.file).bpc,item.bits);
        ae.push({content,label,space,mode:f.key,bpc:item.bits,data:await r.inspect(b)});
      }
    }
  }
  const masks=r.masks(),ok=pairs.every(p=>Object.values(p.equal).every(Boolean))&&masks[0].sha===masks[1].sha;
  return {schema:'dove-model-input/v1',note:'Real preprocessing, inert ORT and no neural inference. hp4 is a raw chart without the separate Roto exposure step.',
    node:process.version,sources:r.hashes,pairs,ae,masks,ok};
}
if(require.main===module)audit(...process.argv.slice(2)).then(v=>{
  process.stdout.write(JSON.stringify(v,null,2)+'\n');if(!v.ok)process.exitCode=1;
}).catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={audit,lab,synthetic,expand,compare};
