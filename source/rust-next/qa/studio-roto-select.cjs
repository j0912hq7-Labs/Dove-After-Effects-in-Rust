'use strict';
// node qa/studio-roto-select.cjs <isolated-wasm> <fresh-folder> synthetic|model [old-wasm]
// Everything is copied into a fresh folder. No panel, Adobe app or project is used.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const vm=require('node:vm'),{PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const disk=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
const sha=file=>disk.sha(fs.readFileSync(file)),pad=i=>String(i).padStart(4,'0');
function stage(folder,wasm){
  const src=path.join(__dirname,'../Dove/js');
  fs.mkdirSync(path.join(folder,'js'),{recursive:true});
  fs.mkdirSync(path.join(folder,'wasm'));
  const digests={};
  for(const name of ['roto-runner.js','roto-seg-onnx.js','roto-win.js','roto-fields.js','vision-engine.cjs','png.js']){
    const srcFile=path.join(src,name),dest=path.join(folder,'js',name);
    fs.copyFileSync(srcFile,dest,fs.constants.COPYFILE_EXCL);
    digests[name]=sha(srcFile);assert.equal(digests[name],sha(dest));
  }
  const binary=path.join(folder,'wasm','vision.wasm');
  fs.copyFileSync(wasm,binary,fs.constants.COPYFILE_EXCL);
  digests.wasm=sha(binary);assert.equal(sha(wasm),digests.wasm);
  return digests;
}
function runtime(real){
  const mock=path.join(__dirname,'studio-roto-select-ort.cjs');
  if(!real)return {node:process.execPath,ortDir:mock,model:mock};
  const kit=path.join(process.env.DOVE_LAB,'studio-ort'),dir=path.join(kit,'bin'),list=disk.read(path.join(kit,'runtime.json'));
  for(const [name,expected]of Object.entries(list)){
    if(!/^(model\/isnet-general-use\.onnx|node\/node\.exe|ort\/.*)$/.test(name))continue;
    const file=path.resolve(dir,name);
    assert.ok(file.startsWith(dir+path.sep));disk.regular(file);assert.equal(sha(file),expected);
  }
  return {node:path.join(dir,'node','node.exe'),ortDir:mock,model:path.join(dir,'model','isnet-general-use.onnx')};
}
function pair(shot,frame){
  const record=disk.source().find(f=>f.shot===shot&&f.frame===frame);
  const src=png.decode(disk.inspect(path.join(disk.base,record.file),record)),rgb=new Uint8Array(640*360*3);
  // Two uncropped copies of the authored car, reflected horizontally.
  for(let y=90;y<270;y++)for(let x=0;x<640;x++){
    const a=(2*(y-90)*640+2*Math.min(x,639-x))*3,b=(y*640+x)*3;
    for(let k=0;k<3;k++)rgb[b+k]=Math.round((src.data[a+k]+src.data[a+3+k]+src.data[a+1920+k]+src.data[a+1923+k])/4);
  }
  return png.encode(640,360,'rgb',rgb);
}
function stageInput(directory,real,lost=false){
  fs.mkdirSync(directory);
  for(let k=0;k<6;k++){
    const b=real?pair('A',16+k):png.encode(128,80,'rgb',new Uint8Array(128*80*3).fill(lost&&k===2?200:k));
    for(const side of ['a','b'])fs.writeFileSync(path.join(directory,side+'_'+pad(k)+'.png'),b,{flag:'wx'});
  }
}
function metric(file){
  const {width:w,height:h,channels:c,data}=png.decode(fs.readFileSync(file));
  let on=0,sum=0,other=0;
  for(let i=0;i<w*h;i++)if(data[i*c]>=128){on++;sum+=(i%w)+.5;if((i%w)>=w/2)other++;}
  return {pixels:on,center:sum/(w*on||1),right:other/(on||1),sha:sha(file)};
}
function readMasks(out){
  const list={};
  for(const side of ['a','b'])list[side]=Array.from({length:6},(_,i)=>metric(path.join(out,side+'mask_'+pad(i)+'.png')));
  return list;
}
function appleMock(root){
  const args=[];
  const fake={spawn(exe,list){
    args.push(list);
    const c=new EventEmitter();
    c.stdout=new PassThrough();c.stderr=new PassThrough();
    setImmediate(()=>{c.stdout.end('{"done":true}\n');c.stderr.end();c.emit('close',0);});
    return c;
  }};
  const module={exports:{}};
  const mapping={fs,path,os:require('node:os'),child_process:fake,'./png.js':png,'./roto-fields.js':require(path.join(root,'js','roto-fields.js'))};
  vm.runInNewContext(fs.readFileSync(path.join(root,'js','roto-runner.js'),'utf8'),{
    module,require:k=>{assert.ok(mapping[k]);return mapping[k];},process:{platform:'darwin'},Buffer,clearTimeout,setTimeout
  });
  return {runner:module.exports,args};
}
async function audit(wasm,folder,real,oldWasm){
  fs.mkdirSync(folder,{recursive:false});
  const root=path.join(folder,'now'),legacy=path.join(folder,'old'),dir=path.join(folder,'in');
  const report={scope:real?'Windows CPU ISNet on two mirrored copies of a procedural car':'deterministic saliency planes; no model',code:stage(root,wasm),runs:{},ok:false};
  const save=()=>fs.writeFileSync(path.join(folder,'report.json'),JSON.stringify(report,null,2));
  if(oldWasm)report.legacy=stage(legacy,oldWasm);
  stageInput(dir,real);
  const exe=runtime(real);
  report.model=sha(exe.model);report.node=sha(exe.node);
  const runner=require(path.join(root,'js','roto-runner.js'));
  const engine=require(path.join(root,'js','vision-engine.cjs')).open();assert.ok(engine.canPick);
  const options=(key,picks,which,inputs)=>{
    const outDir=path.join(folder,key);fs.mkdirSync(outDir);
    return {root:which,platform:'win32',cpu:true,exe,picks,fields:true,sides:'ab',
      job:{frames:6,job:key,inDir:inputs,outDir,dir:outDir}};
  };
  const run=async(name,picks,expect,which=root,inputs=dir)=>{
    const entry=report.runs[name]={picks},o=options(name,picks,which,inputs);
    const start=performance.now();
    try{
      const r=await runner.run(o);
      entry.ms=performance.now()-start;entry.result=r;entry.masks=readMasks(o.job.outDir);
      if(expect)throw Error('unexpectedly accepted '+name);
      assert.equal(r.seg.vision.inferences,6);assert.equal(r.seg.vision.hits,6);
      for(const side of ['a','b'])if(picks?.[side]){
        assert.deepEqual(r.seg[side].selection.point,picks[side]);assert.equal(r.seg[side].selection.reference,side==='a'?0:5);
        assert.ok(r.seg[side].instances>=2,name+' '+side+' count '+r.seg[side].instances);
        for(const m of entry.masks[side]){
          assert.ok(m.pixels>30,name+' empty '+side);
          assert.ok(picks[side][0]>.5?m.right>.98:m.right<.02,name+' wrong half '+side+' '+m.center);
        }
      }
    }catch(e){
      entry.ms=performance.now()-start;entry.error=e.message;entry.code=e.code;
      if(!expect||e.code!==expect)throw e;
    }finally{save();}
    return o;
  };
  try{
    const left=real?[.225,.53]:[.23,.5],right=real?[.774,.53]:[.825,.5];
    await run('auto',null);
    const previous=await run('target',{a:left,b:right});
    if(!real){
      await run('opposite',{a:[.61,.48],b:left});
      await run('oldest',{a:[.003,.002]},'ROTO_PICK_MISS');
      const missing=path.join(folder,'missing');stageInput(missing,false,true);
      await run('lost',{a:[.61,.48]},'ROTO_PICK_LOST',root,missing);
      assert.throws(()=>engine.selectSubject(new Float32Array(8),4,2,[.1,1.1],null),{code:'ROTO_PICK_COORDINATE'});
      await assert.rejects(async()=>runner.run(options('nan',{a:[NaN,0]},root,dir)),{code:'ROTO_PICK_COORDINATE'});
    }else await run('empty',{a:[.003,.002]},'ROTO_PICK_MISS');
    if(oldWasm){
      await run('legacy',null,undefined,legacy);
      assert.deepEqual(report.runs.auto.masks,report.runs.legacy.masks,'automatic mask compatibility');
      if(!real)await run('legacy-picked',{a:left},'ROTO_PICK_UNAVAILABLE',legacy);
    }
    const {runner:mac,args}=appleMock(root);
    const alt={...previous,platform:'darwin',fields:false,exe:{helper:exe.node}};
    await mac.run(alt);
    await assert.rejects(mac.run({...alt,picks:{a:[.01,.01]}}),{code:'ROTO_PICK_MISS'});
    assert.ok(args[0].includes('--pick-a')&&args[0].includes(left.join(',')));
    assert.ok(args[0].includes('--pick-b')&&args[0].includes(right.join(',')));
    report.apple={simulated:true,validPoint:true,emptyPointRejected:true};
    assert.deepEqual(readMasks(previous.job.outDir),report.runs.target.masks);
    report.ok=true;save();
    console.log(report.scope, Object.entries(report.runs).map(([k,v])=>[k,v.code||'ok',Math.round(v.ms)]), 'Apple helper stub checks OK');
  }catch(e){report.failure=e.stack;save();throw e;}
  finally{engine.reset();}
}
module.exports={audit,pair,metric,stage,runtime,appleMock};
if(require.main===module){
 const [wasm,folder,mode,legacy]=process.argv.slice(2);
 assert.ok(mode==='synthetic'||mode==='model');
 audit(path.resolve(wasm),path.resolve(folder),mode==='model',legacy&&path.resolve(legacy)).catch(e=>{console.error(e.stack);process.exitCode=1;});
}
