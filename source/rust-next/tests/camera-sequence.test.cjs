'use strict';
const fs=require('node:fs'),p=require('node:path'),vm=require('node:vm'),a=require('node:assert/strict'),test=require('node:test');
const source=fs.readFileSync(p.join(__dirname,'../Dove/jsx/camera.jsx'),'utf8');
function sample(opts={}){
 let made=[],dir={exists:true,alias:false,getFiles:()=>files},files=[],first='/clip/depth_0000.png';
 function File(path){this.name=path.split('/').pop();this.parent=dir;this.fsName=path;this.alias=false;this.length=260;this.exists=true;}
 for(let i=0;i<18;i++)for(let k of ['depth_','amask_'])files.push(new File('/clip/'+k+String(i).padStart(4,'0')+'.png'));
 files.push(new File('/clip/depth_preview.png'),new File('/clip/depth.json'));
 const item={id:17,file:files[0],frameDuration:1/30,duration:18/30,mainSource:{isStill:false},usedIn:[],
  remove(){this.removed=true},...opts};
 let ctx={MAXF:600,app:{project:{numItems:1,item:()=>({id:7}),importFile(io){made.push(io);return item;}}},
  File,ImportOptions:function(f){this.file=f;this.canImportAs=()=>true},ImportAsType:{FOOTAGE:'fs'},
  pad:v=>String(v).padStart(4,'0'),refusal:(message,code)=>Object.assign(Error(message),{code}),builtItem:x=>x,buildTxn:null};
 vm.runInNewContext(source.slice(source.indexOf('    function sequenceError('),source.indexOf('    function footageLayer(')),ctx);
 return {ctx,files,item,first,dir,made,run:(count=18,src=first,fps=30)=>ctx.importSequence(src,{},fps,'depth',count)};
}
test('depth and masks may share a directory with a preview, requesting a numeric sequence only',()=>{
 const d=sample();a.equal(d.run(),d.item);a.equal(d.made.length,1);a.equal(d.made[0].forceAlphabetical,false);a.equal(d.made[0].sequence,true);
 a.equal(d.item.mainSource.conformFrameRate,30);
 const m=sample();m.item.file=m.files[1];a.equal(m.run(18,'/clip/amask_0000.png'),m.item);
 a.equal(m.made[0].file.fsName,m.item.file.fsName);
});
test('missing, duplicate, extra, linked, empty or misnumbered frames are blocked before import',()=>{
 const failures=[d=>d.files.splice(2,1),d=>d.files.push(d.files[0]),d=>d.files[2].name='depth_0018.png',
  d=>d.files[2].name='depth_01.png',d=>d.files[2].name='DEPTH_0001.png',d=>d.files[2].alias=true,
  d=>d.files[2].length=0,d=>d.dir.alias=true,d=>d.files[2]={...d.files[2]}];
 for(const mutate of failures){const d=sample();mutate(d);a.throws(()=>d.run(),{code:'CAMERA_SEQUENCE_INVALID'});a.equal(d.made.length,0);}
 for(const c of [null,0,1,1.4,17,19,601,'18',Infinity,NaN]){const d=sample();a.throws(()=>d.run(c),{code:'CAMERA_SEQUENCE_INVALID'});a.equal(d.made.length,0);}
});
test('the measured 19-for-18 failure and a wrong rate fail with no assignment',()=>{
 for(const opts of [{duration:19/30},{duration:17/30},{duration:0.75,frameDuration:1/24},{footageMissing:true},{file:{fsName:'/other/depth_0000.png'}},{mainSource:{isStill:true}}]){
  const d=sample(opts);a.throws(()=>d.run(),{code:'CAMERA_SEQUENCE_INVALID'});a.equal(d.item.removed,true);a.equal(d.item.parentFolder,undefined);
 }
});
test('pre-existing or attached items survive, the build transaction owns its own cleanup',()=>{
 for(const opts of [{id:7},{duration:19/30,usedIn:[1]},{duration:19/30,transaction:true}]){
   let d=sample(opts);if(opts.transaction)d.ctx.buildTxn={before:{}};a.throws(()=>d.run(),{code:'CAMERA_SEQUENCE_INVALID'});a.equal(d.item.removed,undefined);
 }
});
test('all camera sequence loads are bounded by the authoring job, depth is checked before detaching',()=>{
 a.equal((source.match(/attachDepth\(c, host, job.outDir, job.stride, job.frames\)/g)||[]).length,2);
 a.match(source,/masks = importSequence\([^\n]+stamp, job\.frames\)/);
 a.match(source,/var depthFt = importSequence\([^\n]+stamp, expected\)[^\n]*\r?\n *if \(m.depth\) detachDepth/);
});
