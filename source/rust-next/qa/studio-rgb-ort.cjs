'use strict';
// A local CPU-only integration probe for the two Windows models. Stage first,
// then run with the copied node.exe. No mount of the host or user project.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const disk=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
const {expand}=require('./studio-rgb-model.cjs');
const home=path.resolve(process.env.DOVE_LAB),lab=path.join(home,'studio-ort');
const stageDir=path.join(lab,'bin'),models={segment:'isnet-general-use.onnx',depth:'depth-anything-v2-small.onnx'};
const entries=['node/node.exe','node/LICENSE','model/'+models.segment,'model/'+models.depth];
const control=path.join(lab,'runtime.json');
function digest(name){
  disk.regular(name);
  const file=fs.openSync(name,'r'),hash=crypto.createHash('sha256'),chunk=Buffer.alloc(512*1024);
  try{for(;;){const n=fs.readSync(file,chunk,0,chunk.length,null);if(!n)break;hash.update(chunk.subarray(0,n));}}
  finally{fs.closeSync(file);}
  return hash.digest('hex');
}
function stage(){
  const installed=disk.child(process.env.APPDATA,['Adobe','CEP','extensions','DoveRustLab_ae501','bin','win']);
  assert(!fs.existsSync(lab));
  disk.child(home,['studio-ort','bin'],true);
  const seen={};
  function copy(key){
    const parts=key.split('/'),leaf=parts.pop();
    assert.match(leaf,/^[a-zA-Z0-9_.-]+$/);assert(!leaf.includes('..'));
    const src=path.join(disk.child(installed,parts),leaf);
    const dst=path.join(disk.child(stageDir,parts,true),leaf);
    const sha=digest(src);
    fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);
    assert.equal(digest(dst),sha);
    seen[key]=sha;
  }
  function tree(parts){
    const folder=disk.child(installed,parts);
    for(const item of fs.readdirSync(folder,{withFileTypes:true})){
      if(item.isDirectory())tree(parts.concat(item.name));
      else{
        assert(item.isFile());assert.match(item.name,/\.(?:md|node|js|ts|dll|json)$/i);
        copy(parts.concat(item.name).join('/'));
      }
    }
  }
  for(const key of entries)copy(key);
  for(const name of ['onnxruntime-common','onnxruntime-node'])tree(['ort','node_modules',name]);
  disk.save(control,seen);
  console.log('Read-only source → isolated runtime, verified',Object.keys(seen).length,'files');
}
function files(root,keys=[]){
  const result=[];
  for(const item of fs.readdirSync(disk.child(root,keys),{withFileTypes:true})){
    if(item.isDirectory())result.push(...files(root,keys.concat(item.name)));
    else{assert(item.isFile());result.push(keys.concat(item.name).join('/'));}
  }
  return result;
}
function inputs(dir){
  const frames=disk.source(),list=[];
  for(const shot of ['A','B']){
    const row=frames.find(v=>v.shot===shot&&v.frame===18);
    assert.equal(row.file,shot+'/'+shot+'_0018.png');
    const src=disk.inspect(path.join(disk.base,row.file),row);
    for(const bytes of [src,expand(src)]){
      const i=list.length,filename='a_000'+i+'.png',name=path.join(dir,filename);
      const d=png.decode(bytes);
      assert.deepEqual([d.width,d.height,d.channels,d.depth],[640,360,3,i%2?16:8]);
      fs.writeFileSync(name,bytes,{flag:'wx'});
      list.push({filename,shot,frame:row.frame,source:row.sha256,depth:d.depth,sha256:digest(name)});
    }
  }
  return list;
}
function vector(tensor){
  const v=tensor.data,bytes=Buffer.from(v.buffer,v.byteOffset,v.byteLength);
  let min=Infinity,max=-Infinity;
  for(let i=0;i<v.length;i++){const n=v[i];assert(Number.isFinite(n));if(n<min)min=n;if(n>max)max=n;}
  return {sha:disk.sha(bytes),min,max,count:v.length,dims:Array.from(tensor.dims)};
}

async function infer(kind,ort,inDir,outDir,count=4){
  const js=kind==='segment'?'roto-seg-onnx.js':'depth-onnx.js';
  const script=path.resolve(__dirname,'../Dove/js',js),model=path.join(stageDir,'model',models[kind]);
  const source=fs.readFileSync(script,'utf8'),nodeModule={exports:{}},calls=[];
  const data={mode:kind,script:disk.sha(source),model:digest(model),calls};
  // Keep the production model logic, ordering, CPU backend and Wasm
  // postprocessing. Restrict the thread budget at the ORT boundary only.
  const bridge={Tensor:ort.Tensor,InferenceSession:{
    create:async(file,options)=>{
      assert.equal(file,model);assert.deepEqual(options.executionProviders,['cpu']);
      data.options={...options,intraOpNumThreads:1,interOpNumThreads:1,executionMode:'sequential'};
      const session=await ort.InferenceSession.create(file,data.options);
      const [inp]=session.inputNames,[out]=session.outputNames;
      return {inputNames:[inp],outputNames:[out],
        run:async q=>{
          const input=vector(q[inp]),values=await session.run(q);
          calls.push({input,output:vector(values[out])});return values;
        },
        release:async()=>{await session.release();data.released=true;}
      };
    }
  }};
  const deps={'fs':fs,'path':path,'./png.js':png,'./vision-engine.cjs':require('../Dove/js/vision-engine.cjs'),'qa-ort':bridge};
  vm.compileFunction(source,['module','require'],{filename:script})(nodeModule,k=>{
    assert(Object.hasOwn(deps,k),k);return deps[k];
  });
  const opts={inDir,outDir,modelPath:model,ortDir:'qa-ort',count,sides:'a',cpu:true};
  const start=performance.now();
  const result=await nodeModule.exports.run(opts);
  data.wallMs=Math.round(performance.now()-start);
  data.backend=result.backend;data.vision=result.vision;
  assert.equal(data.backend,'onnx-cpu');assert(data.released);assert.equal(calls.length,count);
  if(count===4)for(const key of ['input','output']){
    assert.equal(calls[0][key].sha,calls[1][key].sha);
    assert.equal(calls[2][key].sha,calls[3][key].sha);
    assert.notEqual(calls[0][key].sha,calls[2][key].sha);
  }
  data.files=[];
  for(let i=0;i<count;i++){
    const key=(kind==='segment'?'amask_':'depth_')+'000'+i+'.png',file=path.join(outDir,key);
    const decoded=png.decode(fs.readFileSync(file)),expected=kind==='segment'?8:16;
    assert.deepEqual([decoded.width,decoded.height,decoded.depth,decoded.channels],[640,360,expected,1]);
    const px=decoded.data;
    let active=0,total=0,peak=0;
    for(let j=0;j<px.length;j++){
      total+=px[j];peak=Math.max(peak,px[j]);if(px[j]>(expected===16?32767:127))active++;
    }
    data.files.push({key,sha256:digest(file),coverage:active/px.length,mean:total/px.length,peak});
  }
  if(count===4)data.equalSaved=[data.files[0].sha256===data.files[1].sha256,data.files[2].sha256===data.files[3].sha256];
  assert.equal(digest(script),data.script);return data;
}
async function run(tag){
  assert.match(tag,/^run-[a-z0-9-]{1,24}$/);
  assert.equal(path.resolve(process.execPath).toLowerCase(),path.join(stageDir,'node/node.exe').toLowerCase());
  disk.regular(control);const seen=disk.read(control);
  assert.deepEqual(files(stageDir).sort(),Object.keys(seen).sort());
  for(const [file,hash] of Object.entries(seen))assert.equal(digest(path.join(stageDir,file)),hash);
  const trial=path.join(lab,tag);assert(!fs.existsSync(trial));fs.mkdirSync(trial);
  const inDir=disk.child(trial,['images'],true);
  const config={schema:'dove-ort-quantization/v1',node:process.version,platform:process.platform,arch:process.arch,
    priority:os.getPriority(),runtime:disk.sha(fs.readFileSync(control)),capture:disk.inputDigest,inputs:inputs(inDir),
    note:'Two self-rendered vehicle frames, each as native 8-bit and equivalent 16-bit. Compare raw model results before temporal smoothing.',results:[]};
  const ort=require(path.join(stageDir,'ort/node_modules/onnxruntime-node'));
  config.ort=ort.env.versions;
  if(tag==='run-paired'){
    for(const n of [0,1]){
      const pair=disk.child(trial,['pair'+n],true),out=disk.child(trial,['out'+n],true);
      for(const i of [0,1]){
        fs.copyFileSync(path.join(inDir,'a_000'+(2*i+n)+'.png'),path.join(pair,'a_000'+i+'.png'),fs.constants.COPYFILE_EXCL);
      }
      config.results.push(await infer('depth',ort,pair,out,2));
    }
    const [lo,hi]=config.results;
    assert.deepEqual(lo.calls,hi.calls);assert.deepEqual(lo.files,hi.files);
    config.sameHistory=true;
    disk.save(path.join(trial,'result.json'),config);
    console.log('same history',lo.wallMs,hi.wallMs,'identical files');
    return;
  }
  for(const mode of ['segment','depth']){
    const out=disk.child(trial,[mode],true);
    const data=await infer(mode,ort,inDir,out);
    disk.save(path.join(trial,mode+'.json'),data);
    config.results.push(data);
    console.log(mode,data.backend,data.wallMs,data.equalSaved,data.files.map(f=>f.coverage.toFixed(4)));
  }
  disk.save(path.join(trial,'result.json'),config);
}
if(require.main===module){
  assert.equal(process.platform,'win32');
  assert.equal(path.basename(home),'RN20261219');
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  if(process.argv[2]==='stage')stage();
  else if(process.argv[2]==='run')run(process.argv[3]).catch(e=>{console.error(e.stack);process.exitCode=1;});
  else throw Error('Expected stage or run');
}
