/* Compile the standalone Rust scene generator, stream raw RGB through the
   local PNG codec and index frames for import as separate AE sequences. */
'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path');
const os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const codec=require.resolve('../../Dove/js/png.js'),png=require(codec);
const dir=__dirname, temp=fs.realpathSync(os.tmpdir()), tmp=fs.mkdtempSync(path.join(temp,'dove-studio-3d-'));
const exe=path.join(tmp,process.platform==='win32'?'coupe.exe':'coupe');
const out=path.resolve(process.argv[2]||path.join(process.env.DOVE_STUDIO_EVIDENCE||path.join(dir,'../evidence'),'coupe-640'));
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const source=Object.fromEntries(['main.rs','geom.rs','coupe.rs','site.rs','render.cjs',codec].map(file=>[path.basename(file),sha(fs.readFileSync(path.resolve(dir,file)))]));
const width=640,height=360,samples=16,threads=2,bytes=width*height*3;
const metadata={origin:'Original procedurally generated 3D coupé, two architectural sets. No imported footage, textures, models, brands or sound.',
  renderer:'Rust CPU triangle ray tracing, rolling wheels, tracking cameras, thin lens and subframe exposure',
  compiler:cp.execFileSync('rustc',['--version'],{encoding:'utf8',windowsHide:true}).trim(),source,
  width,height,samples,threads,frameRate:[30,1],framesPerShot:36,pixelAspect:1,encoding:'sRGB RGB8',
  shots:{A:'Warm arcade / three-quarter front',B:'Cool glazed gallery / three-quarter rear'}};
const manifest=path.join(out,'manifest.json');
function writeManifest() {
  const encoded=JSON.stringify({metadata,frames},null,2)+'\n';
  fs.writeFileSync(manifest+'.part',encoded);fs.renameSync(manifest+'.part',manifest);
}
const frames=[];
async function run(id){
  const dest=path.join(out,id);
  fs.mkdirSync(dest,{recursive:true});
  const seen=frames.filter(a=>a.shot===id);
  for(let i=0;i<seen.length;i++){
    assert.equal(seen[i].frame,i);
    const file=path.join(dest,id+'_'+String(i).padStart(4,'0')+'.png');
    assert.equal(sha(fs.readFileSync(file)),seen[i].sha256);
  }
  if(seen.length===36)return;
  let index=seen.length;
  const child=cp.spawn(exe,[id,width,samples,index,35,threads],{windowsHide:true,stdio:['ignore','pipe','inherit']});
  const done=new Promise((ok,fail)=>{child.once('error',fail);child.once('close',code=>ok(code));});
  try{
    os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);
    let pending=Buffer.alloc(0);
    for await(const chunk of child.stdout){
      pending=Buffer.concat([pending,chunk]);
      while(pending.length>=bytes){
        const image=png.encode(width,height,'rgb',pending.subarray(0,bytes));
        pending=pending.subarray(bytes);
        const name=id+'_'+String(index).padStart(4,'0')+'.png';
        const file=path.join(dest,name);
        if(fs.existsSync(file))assert.equal(sha(fs.readFileSync(file)),sha(image),'different data at '+name);
        else fs.writeFileSync(file,image,{flag:'wx'});
        frames.push({shot:id,frame:index,file:id+'/'+name,bytes:image.length,sha256:sha(image)});
        index++;writeManifest();
      }
    }
    assert.equal(await done,0);assert.equal(index,36);assert.equal(pending.length,0);
  } finally {
    if(child.exitCode===null)child.kill();
    await done;
  }
}
async function render(){
  fs.mkdirSync(out,{recursive:true});
  if(fs.existsSync(manifest)){
    const prior=JSON.parse(fs.readFileSync(manifest,'utf8'));
    assert.deepEqual(prior.metadata,metadata,'The existing scene was generated with another configuration. Choose an empty directory.');
    frames.push(...prior.frames);
  }
  cp.execFileSync('rustc',['--edition=2021','-C','opt-level=3','-C','codegen-units=1','main.rs','-o',exe],
    {cwd:dir,stdio:'inherit',windowsHide:true});
  for(const id of ['A','B'])await run(id);
  assert.equal(new Set(frames.map(a=>a.sha256)).size,72);
  console.log('Verified',frames.length,'unique RGB frames at',manifest);
}
render().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
  if(fs.existsSync(exe))fs.unlinkSync(exe);
  if(fs.realpathSync(tmp)===tmp && path.dirname(tmp)===temp)fs.rmdirSync(tmp);
});
